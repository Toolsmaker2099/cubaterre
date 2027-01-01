import { DurableObject } from 'cloudflare:workers';
import { IS_RAIL, TRAIN, WAGON } from '../src/blocks';
import { CS, H } from '../src/terrain';
import { BEYOND, cleanName, LIT, MAX_CARS, MAX_EDITS, MAX_LIT, MAX_PLAYERS, MAX_TEXT, mayBlast, mayChange, mayWrite, ownerAfter, PROTOCOL, sameThing, type NewParty, type Person, type Sign, type ToClient, type ToServer, type WireCar, type WireTrain, type Why } from '../src/rules';

/**
 * Serveur des parties à plusieurs de Cubaterre : un Worker et un Durable Object par partie.
 * Il garde les blocs changés et leur auteur, vérifie les autorisations et transmet le reste sans le comprendre.
 * Offre gratuite : 100 000 lignes écrites par jour, donc un morceau de monde = une ligne, écrite au plus toutes les 2 secondes.
 */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', CODE = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/, KEY = /^[0-9a-f-]{32,40}$/;
const MAX_WORLD = 24e6, MAX_KNOWN = 60, SAVE = 2000, SAVE_TRAINS = 10_000, PER_SECOND = 60;
const ORIGIN = /^(https:\/\/toolsmaker2099\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
interface Env { PARTIES: { getByName(name: string): { fetch(r: Request): Promise<Response> } } }

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? '', path = new URL(req.url).pathname.split('/');
    if (!ORIGIN.test(origin)) return new Response('Origine refusée', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, X-Cle', 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (path[1] !== 'v1' || path[2] !== 'parties' || path.length > 4) return new Response(null, { status: 404, headers: cors });
    if (req.method === 'POST' && !path[3]) {
      // 40 bits de hasard : deviner le code d'une partie n'est pas réaliste.
      const code = [...crypto.getRandomValues(new Uint8Array(8))].map(x => LETTERS[x & 31]).join('').replace(/^.{4}/, '$&-');
      const r = await env.PARTIES.getByName(code).fetch(req);
      return new Response(r.ok ? JSON.stringify({ code }) : null, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    if (!CODE.test(path[3] ?? '')) return new Response(null, { status: 404, headers: cors });
    const party = env.PARTIES.getByName(path[3]);
    if (req.method === 'GET' && req.headers.get('Upgrade') === 'websocket') return party.fetch(req);
    if (req.method === 'DELETE') return new Response(null, { status: (await party.fetch(req)).status, headers: cors });
    return new Response(null, { status: 405, headers: cors });
  },
};

interface Row extends Omit<Person, 'on'> { key: string; out: boolean }
interface Meta { world: string; seed: number; kind: string; trains: unknown }
type Cells = Map<number, [id: number, owner: number]>;
const whole = (...n: unknown[]): boolean => n.every(Number.isInteger);
const finite = (...n: unknown[]): boolean => n.every(Number.isFinite);
const lookOf = (v: unknown): unknown => (v && typeof v === 'object' && JSON.stringify(v).length < 600 ? v : null);

export class Partie extends DurableObject<Env> {
  private sql: SqlStorage;
  private meta: Meta | null = null;
  private rows = new Map<number, Row>();
  /** Morceaux déjà lus ; `dirty` : à enregistrer. */
  private chunks = new Map<string, Cells>(); private dirty = new Set<string>();
  private texts = new Map<string, Sign>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private trains = new Map<number, WireTrain>(); private trainTimer: ReturnType<typeof setTimeout> | null = null;
  private pace = new Map<WebSocket, { t: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Réponse automatique : elle ne réveille pas la partie.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    // Une partie inconnue ne doit rien écrire : la base n'est créée qu'à l'ouverture d'un monde.
    if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'joueurs'").toArray().length) return;
    this.meta = JSON.parse(this.sql.exec<{ v: string }>('SELECT v FROM monde').one().v);
    for (const r of this.sql.exec<{ id: number; v: string }>('SELECT id, v FROM joueurs')) this.rows.set(r.id, JSON.parse(r.v));
    for (const r of this.sql.exec<{ k: string; v: string }>('SELECT k, v FROM textes')) this.texts.set(r.k, JSON.parse(r.v));
    // Une partie ouverte avant le partage des trains n'a pas encore cette table.
    this.sql.exec('CREATE TABLE IF NOT EXISTS trains (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
    const kept = this.sql.exec<{ v: string }>('SELECT v FROM trains').toArray()[0];
    if (kept) for (const t of JSON.parse(kept.v) as WireTrain[]) this.trains.set(t.id, t); else this.park(this.meta!.trains);
  }

  async fetch(req: Request): Promise<Response> {
    if (req.method === 'POST') return this.create(req);
    if (req.method === 'DELETE') {
      if (!this.meta) return new Response(null, { status: 404 });
      if (req.headers.get('X-Cle') !== this.rows.get(1)?.key) return new Response(null, { status: 403 });
      await this.end();
      return new Response(null, { status: 204 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.meta) this.refuse(server, 'inconnu');
    else if (this.ctx.getWebSockets().length > MAX_PLAYERS * 4) this.refuse(server, 'pleine');
    return new Response(null, { status: 101, webSocket: client });
  }

  private async create(req: Request): Promise<Response> {
    if (this.meta) return new Response(null, { status: 409 });
    if (Number(req.headers.get('Content-Length') ?? 0) > MAX_WORLD) return new Response(null, { status: 413 });
    const text = await req.text();
    if (text.length > MAX_WORLD) return new Response(null, { status: 413 });
    let p: NewParty;
    try { p = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
    if (!p || p.v !== PROTOCOL || !KEY.test(p.key) || !cleanName(p.name) || !whole(p.seed) || typeof p.kind !== 'string' || p.kind.length > 20 || !Array.isArray(p.chunks) || !Array.isArray(p.signs)) return new Response(null, { status: 400 });
    if (!p.chunks.every(c => Array.isArray(c) && /^-?\d{1,6},-?\d{1,6}$/.test(c[0]) && Array.isArray(c[1]) && whole(...c[1].slice(0, 2)) && c[1].length % 2 === 0 && c[1].length <= 2 * CS * CS * H && c[1].every(Number.isInteger))) return new Response(null, { status: 400 });
    if (this.meta) return new Response(null, { status: 409 });
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('CREATE TABLE monde (v TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE joueurs (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE morceaux (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID');
      this.sql.exec('CREATE TABLE textes (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID');
      this.sql.exec('CREATE TABLE trains (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
      this.meta = { world: String(p.world).slice(0, 40), seed: p.seed, kind: p.kind, trains: p.trains };
      this.sql.exec('INSERT INTO monde VALUES (?)', JSON.stringify(this.meta));
      this.park(p.trains); this.saveTrains();
      this.keep({ id: 1, key: p.key, name: cleanName(p.name), look: lookOf(p.look), host: true, build: true, brk: true, out: false });
      for (const [k, b] of p.chunks) {
        const cells: number[] = [];
        // Ce que l'hôte avait construit est à lui.
        for (let i = 0; i < b.length; i += 2) cells.push(b[i], b[i + 1], ownerAfter(1, -1, b[i + 1], 0));
        if (cells.length) this.sql.exec('INSERT OR REPLACE INTO morceaux VALUES (?, ?)', k, JSON.stringify(cells));
      }
      for (const s of p.signs) if (Array.isArray(s) && whole(s[0], s[1], s[2])) this.write(s);
    });
    return new Response(null, { status: 201 });
  }
  private async end(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    if (this.trainTimer) clearTimeout(this.trainTimer);
    this.trainTimer = null; this.trains.clear();
    this.timer = null; this.dirty.clear(); this.chunks.clear(); this.rows.clear(); this.texts.clear(); this.meta = null;
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'fini');
    await this.ctx.storage.deleteAll();
  }

  // ---- Connexions ----
  private who(ws: WebSocket): Row | undefined { const id = ws.deserializeAttachment() as number | null; return id ? this.rows.get(id) : undefined; }
  private sockets(): WebSocket[] { return this.ctx.getWebSockets().filter(w => w.readyState === 1 && this.who(w)); }
  private send(ws: WebSocket, m: ToClient | string): void { try { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* déjà parti */ } }
  private others(ws: WebSocket, m: ToClient): void { const text = JSON.stringify(m); for (const w of this.sockets()) if (w !== ws) this.send(w, text); }
  private refuse(ws: WebSocket, why: Why): void {
    this.send(ws, { t: 'no', why }); ws.serializeAttachment(null);
    try { ws.close(4000, why); } catch { /* déjà fermée */ }
  }
  private keep(r: Row): void { this.rows.set(r.id, r); this.sql.exec('INSERT OR REPLACE INTO joueurs VALUES (?, ?)', r.id, JSON.stringify(r)); }
  private people(): Person[] {
    const on = new Set(this.sockets().map(w => this.who(w)!.id));
    return [...this.rows.values()].filter(r => !r.out).map(({ key: _k, out: _o, ...r }) => ({ ...r, on: on.has(r.id) }));
  }
  private tell(): void { const m = JSON.stringify({ t: 'people', people: this.people() } satisfies ToClient); for (const w of this.sockets()) this.send(w, m); }

  private hello(ws: WebSocket, m: Extract<ToServer, { t: 'hello' }>): void {
    if (!this.meta) return this.refuse(ws, 'inconnu');
    if (m.v !== PROTOCOL) return this.refuse(ws, 'version');
    const name = cleanName(m.name);
    if (!KEY.test(m.key) || !name) return this.refuse(ws, 'inconnu');
    let row = [...this.rows.values()].find(r => r.key === m.key);
    if (row?.out) return this.refuse(ws, 'sorti');
    const here = this.sockets(), mine = here.filter(w => this.who(w) === row && row);
    // Une place reste toujours libre pour l'hôte.
    const taken = here.filter(w => !mine.includes(w) && !this.who(w)!.host).length;
    if (!row?.host && taken >= MAX_PLAYERS - 1) return this.refuse(ws, 'pleine');
    if (!row) {
      if (this.rows.size >= MAX_KNOWN) {
        // On oublie d'abord un ancien visiteur qui n'a jamais rien pu construire.
        const on = new Set(here.map(w => this.who(w)!.id)), old = [...this.rows.values()].find(r => !r.build && !r.brk && !r.out && !on.has(r.id));
        if (!old) return this.refuse(ws, 'pleine');
        this.rows.delete(old.id); this.sql.exec('DELETE FROM joueurs WHERE id = ?', old.id);
      }
      row = { id: Math.max(...this.rows.keys()) + 1, key: m.key, name, look: lookOf(m.look), host: false, build: false, brk: false, out: false };
      this.keep(row);
    } else if (row.name !== name || JSON.stringify(row.look) !== JSON.stringify(lookOf(m.look))) this.keep(Object.assign(row, { name, look: lookOf(m.look) }));
    for (const w of mine) this.refuse(w, 'ailleurs');
    ws.serializeAttachment(row.id);
    this.save();
    // Les morceaux sont déjà en JSON : on les met bout à bout sans les relire.
    const chunks = this.sql.exec<{ k: string; v: string }>('SELECT k, v FROM morceaux').toArray().map(c => `["${c.k}",${c.v}]`).join();
    const { world, seed, kind } = this.meta, trains = [...this.trains.values()];
    const head = JSON.stringify({ t: 'world', you: row.id, name: world, seed, kind, trains, signs: [...this.texts.values()], people: this.people() });
    this.send(ws, `${head.slice(0, -1)},"chunks":[${chunks}]}`);
    this.tell();
  }

  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): void {
    if (typeof data !== 'string') return;
    const now = Date.now(), pace = this.pace.get(ws);
    if (!pace || now - pace.t > 1000) this.pace.set(ws, { t: now, n: 1 }); else if (++pace.n > PER_SECOND) return void ws.close(4001, 'trop');
    let list: unknown;
    try { list = JSON.parse(data); } catch { return; }
    // Un envoi peut regrouper plusieurs messages : l'offre gratuite compte les envois.
    for (const m of Array.isArray(list) ? list.slice(0, 20) : [list]) this.handle(ws, m);
  }
  private handle(ws: WebSocket, m: ToServer): void {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { if (!ws.deserializeAttachment()) this.hello(ws, m); return; }
    const me = this.who(ws);
    if (!me) return;
    switch (m.t) {
      case 'pos': if (Array.isArray(m.p) && m.p.length === 9 && finite(...m.p)) this.others(ws, { t: 'pos', id: me.id, p: m.p }); return;
      case 'say': if (whole(m.i) && m.i >= 0 && m.i < 32) this.others(ws, { t: 'say', id: me.id, i: m.i }); return;
      case 'look': { const name = cleanName(m.name); if (name) { this.keep(Object.assign(me, { name, look: lookOf(m.look) })); this.tell(); } return; }
      case 'set': return this.set(ws, me, m);
      case 'rail': return this.rail(ws, me, m);
      case 'lit': if (mayBlast(me) && Array.isArray(m.c) && m.c.length % LIT === 0 && m.c.length <= MAX_LIT * LIT && finite(...m.c)) this.others(ws, { t: 'lit', by: me.id, c: m.c }); return;
    }
    if (!me.host) return;
    if (m.t === 'end') { void this.end(); return; }
    const other = this.rows.get(m.id);
    if (!other || other.host) return;
    if (m.t === 'grant') this.keep(Object.assign(other, { build: !!m.build, brk: !!m.build && !!m.brk }));
    else if (m.t === 'kick') {
      this.keep(Object.assign(other, { out: true, build: false, brk: false }));
      for (const w of this.sockets()) if (this.who(w) === other) this.refuse(w, 'sorti');
    }
    this.tell();
  }
  webSocketClose(ws: WebSocket): void { this.gone(ws); }
  webSocketError(ws: WebSocket): void { this.gone(ws); }
  private gone(ws: WebSocket): void {
    this.pace.delete(ws);
    if (!this.who(ws)) return;
    ws.serializeAttachment(null);
    try { ws.close(); } catch { /* déjà fermée */ }
    this.save(); this.saveTrains(); this.tell();
  }

  // ---- Trains ----
  /** Range les trains d'une sauvegarde : ils sont à l'hôte. */
  private park(list: unknown): void {
    let id = 0, cars = 0;
    for (const c of Array.isArray(list) ? list : []) {
      const row = (Array.isArray(c) ? c : []).map((k): WireCar => [++id, 1, ...(Array.isArray(k) ? k : [])] as unknown as WireCar).filter(k => this.isCar(k));
      if (row.length && (cars += row.length) <= MAX_CARS) this.trains.set(++id, { id, by: 1, drv: 0, v: 0, d: 0, cars: row });
    }
  }
  private isCar(k: unknown): k is WireCar {
    return Array.isArray(k) && k.length === 10 && whole(...k.slice(0, 8), k[9]) && (k[2] === TRAIN || k[2] === WAGON) && Math.abs(k[3]) <= 5e5 && k[4] > 0 && k[4] < H && Math.abs(k[5]) <= 5e5 && k[6] >= 0 && k[6] < 4 && k[7] >= 0 && k[7] < 4 && finite(k[8]) && k[8] >= 0 && k[8] < 2;
  }
  /**
   * Un changement de trains est accepté en entier ou pas du tout. Aucune voiture ne peut se perdre ni se dédoubler :
   * celles des convois touchés doivent toutes se retrouver, ou être retirées exprès. Un convoi conduit par un autre est intouchable.
   */
  private rail(ws: WebSocket, me: Row, m: Extract<ToServer, { t: 'rail' }>): void {
    if (!whole(m.n) || ![m.set, m.del, m.gone, m.born].every(l => Array.isArray(l) && l.length <= MAX_CARS) || !whole(...m.del, ...m.gone, ...m.born)) return;
    if (!m.set.every(t => t && whole(t.id) && finite(t.v, t.d) && Array.isArray(t.cars) && t.cars.length > 0 && t.cars.length <= MAX_CARS && t.cars.every(k => this.isCar(k)))) return;
    const ids = [...m.set.map(t => t.id), ...m.del], on = new Set(this.sockets().map(w => this.who(w)!.id)), gone = new Set(m.gone), born = new Set(m.born);
    const all = new Set([...this.trains.values()].flatMap(t => t.cars.map(k => k[0]))), old = ids.flatMap(i => this.trains.get(i) ?? []), had = new Map(old.flatMap(t => t.cars.map(k => [k[0], k] as const)));
    const cars = m.set.flatMap(t => t.cars), has = new Set(cars.map(k => k[0]));
    const railless = (k: WireCar) => !IS_RAIL[this.cells(`${k[3] >> 4},${k[5] >> 4}`).get((k[3] & 15) + (k[5] & 15) * CS + k[4] * CS * CS)?.[0] ?? 0];
    const ok = new Set(ids).size === ids.length && has.size === cars.length && all.size + born.size - gone.size <= MAX_CARS
      && old.every(t => t.by === me.id || !t.drv || !on.has(t.by))
      && cars.every(k => (born.has(k[0]) ? !all.has(k[0]) : had.has(k[0]))) && [...had.keys()].every(i => has.has(i) !== gone.has(i))
      && (!born.size || me.host || me.build) && [...gone].every(i => { const k = had.get(i); return !!k && (mayWrite(me, me.id, k[1]) || railless(k)); });
    if (!ok) return this.send(ws, { t: 'rail', n: m.n, set: old, del: ids.filter(i => !this.trains.has(i)) });
    const set = m.set.map((t): WireTrain => ({ id: t.id, by: me.id, drv: t.drv ? 1 : 0, v: t.v, d: t.d, cars: t.cars.map(k => { const was = had.get(k[0]), n = [...k] as WireCar; n[1] = was ? was[1] : me.id; if (was) n[2] = was[2]; return n; }) }));
    for (const i of m.del) this.trains.delete(i);
    for (const t of set) this.trains.set(t.id, t);
    this.others(ws, { t: 'rail', set, del: m.del });
    this.send(ws, { t: 'rail', n: m.n, set: [], del: [] });
    this.trainTimer ??= setTimeout(() => this.saveTrains(), SAVE_TRAINS);
  }
  private saveTrains(): void {
    if (this.trainTimer) clearTimeout(this.trainTimer);
    this.trainTimer = null;
    if (this.meta) this.sql.exec('INSERT OR REPLACE INTO trains VALUES (1, ?)', JSON.stringify([...this.trains.values()]));
  }

  // ---- Blocs ----
  private cells(key: string): Cells {
    let c = this.chunks.get(key);
    if (!c) {
      c = new Map();
      const v = this.sql.exec<{ v: string }>('SELECT v FROM morceaux WHERE k = ?', key).toArray()[0]?.v, list: number[] = v ? JSON.parse(v) : [];
      for (let i = 0; i < list.length; i += 3) c.set(list[i], [list[i + 1], list[i + 2]]);
      this.chunks.set(key, c);
    }
    return c;
  }
  private set(ws: WebSocket, me: Row, m: Extract<ToServer, { t: 'set' }>): void {
    if (!whole(m.n) || !Array.isArray(m.e) || m.e.length % 4 || m.e.length > MAX_EDITS * 4) return;
    const done: number[] = [], no: number[] = [], texts: Sign[] = [], back: Sign[] = [];
    for (let i = 0; i < m.e.length; i += 4) {
      const [x, y, z, id] = m.e.slice(i, i + 4);
      if (!whole(x, y, z, id) || y < 1 || y >= H || id < 0 || id > 65535 || Math.abs(x) > 5e5 || Math.abs(z) > 5e5) continue;
      const key = `${x >> 4},${z >> 4}`, cells = this.cells(key), at = (x & 15) + (z & 15) * CS + y * CS * CS, [before, owner] = cells.get(at) ?? [-1, 0];
      if (!mayChange(me, me.id, before, id, owner)) { no.push(x, y, z, before, owner); continue; }
      const to = ownerAfter(me.id, before, id, owner);
      // Le texte part avec son panneau, sauf si c'est le même objet qui change d'état.
      if (this.texts.has(`${x},${y},${z}`) && !sameThing(before, id)) this.write([x, y, z, '']);
      cells.set(at, [id, to]); this.dirty.add(key); done.push(x, y, z, id, to);
    }
    for (const s of Array.isArray(m.s) ? m.s.slice(0, 200) : []) {
      if (!Array.isArray(s) || !whole(s[0], s[1], s[2]) || typeof s[3] !== 'string') continue;
      const owner = s[1] >= BEYOND ? s[2] : this.cells(`${s[0] >> 4},${s[2] >> 4}`).get((s[0] & 15) + (s[2] & 15) * CS + s[1] * CS * CS)?.[1] ?? 0;
      if (mayWrite(me, me.id, owner)) texts.push(this.write(s)); else back.push([s[0], s[1], s[2], this.texts.get(s.slice(0, 3).join())?.[3] ?? '']);
    }
    if (done.length || texts.length) this.others(ws, { t: 'set', by: me.id, e: done, ...(texts.length ? { s: texts } : {}) });
    this.send(ws, { t: 'ok', n: m.n, ...(no.length ? { no } : {}), ...(back.length ? { s: back } : {}) });
    if (this.dirty.size) this.timer ??= setTimeout(() => this.save(), SAVE);
  }
  private write([x, y, z, text]: Sign): Sign {
    const s: Sign = [x, y, z, String(text).slice(0, MAX_TEXT)], k = `${x},${y},${z}`;
    if (s[3]) this.texts.set(k, s); else this.texts.delete(k);
    if (s[3]) this.sql.exec('INSERT OR REPLACE INTO textes VALUES (?, ?)', k, JSON.stringify(s)); else this.sql.exec('DELETE FROM textes WHERE k = ?', k);
    return s;
  }
  private save(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const k of this.dirty) {
      const list: number[] = [];
      this.chunks.get(k)?.forEach(([id, owner], i) => list.push(i, id, owner));
      if (list.length) this.sql.exec('INSERT OR REPLACE INTO morceaux VALUES (?, ?)', k, JSON.stringify(list));
    }
    this.dirty.clear();
    // Garder peu de morceaux en mémoire : ils se relisent vite.
    if (this.chunks.size > 200) this.chunks.clear();
  }
}
