import type { Pose } from './avatar';
import type { RailNet } from './railnet';
import { BEYOND, cleanName, LIT, MAX_EDITS, MAX_LIT, mayBlast, mayChange, mayWrite, ownerAfter, PROTOCOL, type NewParty, type Person, type Place, type Sign, type ToClient, type ToServer, type Why } from './rules';
import { local, type Room, type SavedChunk } from './storage';
import { CS, idx } from './terrain';
import type { Explosives } from './tnt';
import { chunkKey, mod, type BlockEdit, type World } from './world';

/** Adresse du serveur des parties (voir README.md). Vide : le jeu à plusieurs est masqué. */
const BASE = (import.meta.env.VITE_PARTIES_URL ?? '').replace(/\/+$/, '');
export const partyReady = __PWA__ && !!BASE;
/** Messages tout prêts. Seul leur numéro voyage : ajouter à la fin, 32 au plus, sans changer l'ordre. */
export const SAYS = ['👋 Salut !', '👀 Viens voir !', '⚠️ Attention !', '🙏 Merci !', '👏 Bravo !', '👍 Oui', '👎 Non', '✋ Attends-moi !', '🏃 J\'arrive !', '🔨 On construit ?', '😂', '❤️'];

const LETTERS = /^[0-9A-HJKMNP-TV-Z]{8}$/;
export const readParty = (s: string): string | null => {
  const c = (s.match(/partie=([^&\s]+)/)?.[1] ?? s).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return LETTERS.test(c) ? `${c.slice(0, 4)}-${c.slice(4)}` : null;
};
export const partyLink = (code: string): string => `${location.origin}${location.pathname}#partie=${code}`;
export const pseudo = { get: (): string => cleanName(local.get('pseudo')), set: (s: string): void => local.set('pseudo', cleanName(s)) };

export type Snapshot = Extract<ToClient, { t: 'world' }>;
export class PartyError extends Error { constructor(readonly why: Why | 'réseau') { super(({
  inconnu: 'Aucune partie n\'a ce code. Vérifie-le, ou demande-le à nouveau.', pleine: 'La partie est complète : 4 joueurs au plus, dont une place gardée pour l\'hôte. Réessaie plus tard.',
  sorti: 'L\'hôte t\'a fait sortir de cette partie.', ailleurs: 'Tu joues maintenant dans cette partie sur un autre appareil.', fini: 'L\'hôte a arrêté cette partie.',
  version: 'La partie vient d\'une autre version du jeu. Recharge la page pour mettre à jour.', réseau: 'Pas de connexion à la partie. Vérifie internet, puis réessaie.',
} as const)[why]); } }

/** Un autre joueur présent. Ses positions arrivent huit fois par seconde : on le montre avec un léger retard, sans saccade. */
export class Mate {
  private path: { t: number; p: Place }[] = [];
  say = ''; sayEnd = 0;
  /** `seat` : place dans une voiture, si ce joueur est à bord d'un train. */
  constructor(public person: Person, private seat: (car: number, id: number) => { x: number; y: number; z: number } | null) {}
  get car(): number { return this.path.at(-1)?.p[8] ?? 0; }
  get here(): boolean { return this.path.length > 0; }
  get held(): number { return this.path.at(-1)?.p[6] ?? 0; }
  get swings(): number { return this.path.at(-1)?.p[7] ?? 0; }
  get sat(): boolean { return ((this.path.at(-1)?.p[5] ?? 0) & 8) > 0; }
  get paused(): boolean { return ((this.path.at(-1)?.p[5] ?? 0) & 4) > 0; }
  move(p: Place, now: number): void {
    const last = this.path.at(-1);
    // Après un arrêt, ou une téléportation, on ne glisse pas depuis l'ancienne place.
    if (last && Math.hypot(p[0] - last.p[0], p[1] - last.p[1], p[2] - last.p[2]) > 12) this.path = [];
    else if (last && now - last.t > 250) this.path.push({ t: now - 125, p: last.p });
    this.path.push({ t: now, p });
    while (this.path.length > 12) this.path.shift();
  }
  pose(now: number): Pose {
    const t = now - 180, k = this.path.findIndex(s => s.t > t), b = this.path[k < 0 ? this.path.length - 1 : k], a = k > 0 ? this.path[k - 1] : b, span = b.t - a.t, f = span ? (t - a.t) / span : 0;
    const mix = (i: number) => a.p[i] + (b.p[i] - a.p[i]) * f, v = (i: number) => (k > 0 && span ? ((b.p[i] - a.p[i]) / span) * 1000 : 0), turn = Math.atan2(Math.sin(b.p[3] - a.p[3]), Math.cos(b.p[3] - a.p[3]));
    const yaw = a.p[3] + turn * f, seat = this.car ? this.seat(this.car, this.person.id) : null;
    if (seat) return { ...seat, yaw, pitch: mix(4), vx: 0, vy: 0, vz: 0, grounded: true, flying: false };
    return { x: mix(0), y: mix(1), z: mix(2), yaw, pitch: mix(4), vx: v(0), vy: v(1), vz: v(2), grounded: (b.p[5] & 1) > 0, flying: (b.p[5] & 2) > 0 };
  }
}

export interface PartyHooks {
  me(): { name: string; look: unknown };
  /** Joueurs, droits ou connexion : l'affichage est à refaire. */
  changed(): void;
  tell(text: string): void;
  said(from: Person, text: string): void;
  /** Des blocs ont changé sans que le joueur y soit pour rien. */
  touched(): void;
  seat(car: number, id: number): { x: number; y: number; z: number } | null;
  /** La partie est finie pour nous ; rien ne sera réessayé. */
  over(e: PartyError): void;
}

/**
 * Lien avec une partie à plusieurs. Chacun voit ses propres gestes tout de suite ; le serveur tranche ensuite.
 * L'ordre des blocs est celui du serveur : tant qu'un de nos changements n'est pas confirmé, il cache ceux des autres sur la même case.
 */
export class Party {
  room: Room | null = null;
  on = false;
  people: Person[] = [];
  readonly mates = new Map<number, Mate>();
  /** Place du joueur à transmettre, mise à jour à chaque image. */
  place: Place | null = null;
  private id = 0;
  private world: World | null = null;
  private socket: WebSocket | null = null;
  private snapshot: Snapshot | null = null;
  private owners = new Map<number, Map<number, number>>();
  /** Cases changées ici, avec l'envoi qui les contient ; Infinity : pas encore parti. */
  private pending = new Map<string, number>();
  private queue: number[] = []; private texts: Sign[] = [];
  private seq = 0; private tries = 0; private again = 0; private heard = 0; private sent = ''; private beat = 0; private told = 0;
  /** Messages du même instant, envoyés ensemble. */
  private batch: ToServer[] | null = null;
  private trains: RailNet | null = null; private tnt: Explosives | null = null;
  private wait: { ok(s: Snapshot): void; no(e: PartyError): void } | null = null;

  constructor(private hooks: PartyHooks) {
    if (!partyReady) return;
    setInterval(() => this.tick(), 125);
    const back = () => { if (this.room && !this.socket && !document.hidden) this.connect(); };
    addEventListener('online', back); document.addEventListener('visibilitychange', back);
  }
  get mine(): Person | undefined { return this.people.find(p => p.id === this.id); }
  get host(): Person | undefined { return this.people.find(p => p.host); }
  get me(): number { return this.on ? this.id : 0; }
  /** Joueur présent, et le plus ancien d'entre eux. */
  here(id: number): boolean { return this.people.some(p => p.id === id && p.on); }
  get first(): boolean { return !this.people.some(p => p.on && p.id < this.id); }
  get mayBuild(): boolean { const m = this.mine; return this.on && !!m && (m.host || m.build); }

  /** Ouvre un monde aux autres joueurs. */
  static async create(p: Omit<NewParty, 'v' | 'key'>): Promise<Room> {
    const key = crypto.randomUUID();
    let r: Response;
    try { r = await fetch(`${BASE}/v1/parties`, { method: 'POST', body: JSON.stringify({ v: PROTOCOL, key, ...p } satisfies NewParty), signal: AbortSignal.timeout(60_000) }); } catch { throw new PartyError('réseau'); }
    if (r.status === 413) throw new Error('Ce monde est trop gros pour être ouvert à plusieurs.');
    if (!r.ok) throw new PartyError('réseau');
    return { code: (await r.json()).code, key };
  }
  /** Arrête la partie pour tout le monde. */
  static async close(room: Room): Promise<void> {
    let r: Response;
    try { r = await fetch(`${BASE}/v1/parties/${room.code}`, { method: 'DELETE', headers: { 'X-Cle': room.key }, signal: AbortSignal.timeout(15_000) }); } catch { throw new PartyError('réseau'); }
    if (!r.ok && r.status !== 404) throw new PartyError('réseau');
  }

  /** Entre dans une partie. En cas de coupure, les essais continuent tout seuls jusqu'à leave(). */
  join(room: Room): Promise<Snapshot> {
    this.leave(); this.room = room;
    return new Promise((ok, no) => {
      const late = setTimeout(() => { this.wait = null; no(new PartyError('réseau')); }, 8000);
      this.wait = { ok: s => { clearTimeout(late); ok(s); }, no: e => { clearTimeout(late); no(e); } };
      this.connect();
    });
  }
  leave(): void {
    if (!this.room) return;
    const s = this.socket;
    this.flush(); this.detach(); this.lost(); this.room = null; this.snapshot = null; this.tries = 0; clearTimeout(this.again);
    s?.close(1000);
    this.wait?.no(new PartyError('réseau')); this.wait = null;
    this.people = []; this.owners.clear(); this.id = 0;
    this.hooks.changed();
  }
  /** Contenu reçu et pas encore donné à un monde. */
  ready(room: Room): boolean { return this.room?.key === room.key && !!this.snapshot; }
  /** Relie le monde affiché à la partie. */
  attach(w: World, trains: RailNet, tnt: Explosives): void {
    this.detach(); this.world = w; this.trains = trains; this.tnt = tnt; trains.start(this); tnt.shared = true;
    w.guard = (e, before) => this.allowed(e, before);
    w.onEdit((e, before, origin) => {
      if (origin !== 'local' || this.world !== w) return;
      const at = `${e.x},${e.y},${e.z}`, owner = this.owner(e.x, e.y, e.z);
      this.own(e.x, e.y, e.z, ownerAfter(this.id, before, e.id, owner));
      this.pending.set(at, Infinity); this.queue.push(e.x, e.y, e.z, e.id);
    });
    w.onWrite((x, y, z, text, origin) => { if (origin === 'local' && this.world === w) this.texts.push([x, y, z, text]); });
    if (this.snapshot) this.settle(this.snapshot);
  }
  detach(): void { if (this.world) this.world.guard = null; this.trains?.stop(); if (this.tnt) this.tnt.shared = false; this.trains = this.tnt = null; this.world = null; this.queue = []; this.texts = []; this.pending.clear(); }

  say(i: number): void { this.send({ t: 'say', i }); }
  grant(id: number, build: boolean, brk: boolean): void { this.send({ t: 'grant', id, build, brk }); }
  kick(id: number): void { this.send({ t: 'kick', id }); }
  /** Pseudo ou apparence changés. */
  dress(): void { this.send({ t: 'look', ...this.hooks.me() }); }

  // ---- Droits ----
  private owner(x: number, y: number, z: number): number { return y >= BEYOND ? z : this.owners.get(chunkKey(x >> 4, z >> 4))?.get(idx(mod(x), y, mod(z))) ?? 0; }
  private own(x: number, y: number, z: number, owner: number): void {
    const k = chunkKey(x >> 4, z >> 4);
    let m = this.owners.get(k);
    if (!m) this.owners.set(k, (m = new Map()));
    m.set(idx(mod(x), y, mod(z)), owner);
  }
  private allowed(e: BlockEdit, before: number): boolean {
    const m = this.mine, owner = this.owner(e.x, e.y, e.z);
    if (this.on && m && mayChange(m, m.id, before, e.id, owner)) return true;
    this.refuse(!this.on || !m ? 'Connexion perdue : tu peux te promener, mais pas construire.' : !m.build ? this.askHost('de construire') : `C'est ${this.nameOf(owner)} qui l'a construit. ${this.askHost('de casser chez les autres')}`);
    return false;
  }
  /** Tourner un objet change la construction : il faut les mêmes droits que pour le casser. */
  mayTurn(x: number, y: number, z: number): boolean {
    const m = this.mine, owner = this.owner(x, y, z);
    if (this.on && m && (m.host || (m.build && (m.brk || owner === 0 || owner === m.id)))) return true;
    this.refuse(!this.on || !m ? 'Connexion perdue : tu peux te promener, mais pas construire.' : !m.build ? this.askHost('de construire') : `C'est ${this.nameOf(owner)} qui l'a construit. ${this.askHost('de casser chez les autres')}`);
    return false;
  }
  mayWrite(x: number, y: number, z: number): boolean {
    const m = this.mine;
    if (this.on && m && mayWrite(m, m.id, this.owner(x, y, z))) return true;
    this.refuse(!this.on || !m ? 'Connexion perdue : tu ne peux pas écrire pour le moment.' : !m.build ? this.askHost('de construire') : `Ce texte est à ${this.nameOf(this.owner(x, y, z))}.`);
    return false;
  }
  /**
   * Ce qui pousse : un seul appareil s'en occupe, sinon tout irait plus vite à plusieurs. Un légume n'est qu'un changement d'état,
   * permis à tous ; un arbre pose des blocs, donc c'est celui qui l'a planté, ou l'hôte.
   */
  tends(x: number, y: number, z: number, tree: boolean, me: { x: number; z: number }): boolean {
    if (!this.on || !this.mine) return false;
    const near = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) < 90, now = performance.now();
    const here = [...(near(me) ? [this.id] : []), ...[...this.mates].filter(([, m]) => m.here && near(m.pose(now))).map(([id]) => id)];
    const own = this.owner(x, y, z), who = tree ? here.find(id => id === own && this.people.some(p => p.id === id && (p.host || p.build))) ?? here.find(id => id === this.host?.id) : Math.min(...here);
    return who === this.id;
  }
  mayBlast(): boolean {
    const m = this.mine;
    if (this.on && m && mayBlast(m)) return true;
    this.refuse(!this.on || !m ? 'Connexion perdue : les explosifs attendront.' : `Un explosif abîme tout autour. ${this.askHost('de casser chez les autres')}`);
    return false;
  }
  /** Poser une voiture, ou en retirer une posée par `owner`. */
  mayRail(owner?: number): boolean {
    const m = this.mine;
    if (this.on && m && (m.host || (m.build && (owner === undefined || mayWrite(m, m.id, owner))))) return true;
    this.refuse(!this.on || !m ? 'Connexion perdue : les trains attendront.' : !m.build ? this.askHost('de construire') : `C'est ${this.nameOf(owner!)} qui l'a posée. ${this.askHost('de casser chez les autres')}`);
    return false;
  }
  private askHost(what: string): string { return `Demande à ${this.host?.name ?? 'l\'hôte'} l'autorisation ${what}.`; }
  nameOf(id: number): string { return this.people.find(p => p.id === id)?.name ?? 'un autre joueur'; }
  /** Un seul message, même si dix blocs sont refusés d'un coup. */
  private refuse(text: string): void { const now = performance.now(); if (now - this.told > 1500) { this.told = now; this.hooks.tell(text); } }

  // ---- Réseau ----
  private connect(): void {
    clearTimeout(this.again);
    if (!this.room || this.socket) return;
    const s = new WebSocket(`${BASE.replace(/^http/, 'ws')}/v1/parties/${this.room.code}`), key = this.room.key;
    this.socket = s; this.heard = performance.now();
    s.onopen = () => s.send(JSON.stringify({ t: 'hello', v: PROTOCOL, key, ...this.hooks.me() } satisfies ToServer));
    s.onmessage = e => {
      if (this.socket !== s) return;
      this.heard = performance.now();
      if (e.data !== 'pong') this.receive(JSON.parse(e.data));
    };
    s.onclose = () => { if (this.socket !== s) return; this.lost(); this.retry(); };
  }
  private retry(): void {
    if (!this.room) return;
    clearTimeout(this.again);
    this.again = setTimeout(() => this.connect(), Math.min(15_000, 1000 * 2 ** this.tries++) * (0.8 + Math.random() * 0.4));
  }
  private lost(): void {
    this.socket = null;
    const was = this.on;
    this.on = false; this.trains?.lost(); this.mates.clear(); this.queue = []; this.texts = []; this.pending.clear();
    if (was) this.hooks.changed();
  }
  private send(m: ToServer): void {
    if (!this.on || this.socket?.readyState !== 1) return;
    if (!this.batch) { this.socket.send(JSON.stringify(m)); return; }
    this.batch.push(m);
    // Des milliers de blocs : un envoi à part, pour rester sous la taille permise.
    if (m.t === 'set' && m.e.length > 4000) this.ship();
  }
  private ship(): void {
    const list = this.batch?.splice(0) ?? [];
    if (list.length && this.socket?.readyState === 1) this.socket.send(JSON.stringify(list.length > 1 ? list : list[0]));
  }

  private receive(m: ToClient): void {
    switch (m.t) {
      case 'world':
        this.id = m.you; this.on = true; this.tries = 0; this.sent = ''; this.mates.clear(); this.meet(m.people, false);
        this.snapshot = m;
        if (this.world) this.settle(m);
        this.wait?.ok(m); this.wait = null;
        return this.hooks.changed();
      case 'people': this.meet(m.people, true); return this.hooks.changed();
      case 'pos': this.mates.get(m.id)?.move(m.p, performance.now()); return;
      case 'say': {
        const mate = this.mates.get(m.id), text = SAYS[m.i];
        if (mate && text) { mate.say = text; mate.sayEnd = performance.now() + 6000; this.hooks.said(mate.person, text); }
        return;
      }
      case 'lit': this.tnt?.receive(m.by, m.c); return;
      case 'rail': this.trains?.receive(m); return;
      case 'set': return this.apply(m.e, m.s);
      case 'ok': {
        for (const [k, n] of this.pending) if (n <= m.n) this.pending.delete(k);
        if (m.no || m.s) this.apply(m.no ?? [], m.s);
        return;
      }
      case 'no': {
        const e = new PartyError(m.why), wait = this.wait, s = this.socket;
        this.wait = null; this.lost(); s?.close();
        // Pleine : une place peut se libérer, mais on ne réessaie que si la partie avait déjà commencé.
        if (m.why === 'pleine' && !wait) { this.tries = Math.max(this.tries, 3); return this.retry(); }
        this.room = null; this.snapshot = null; this.hooks.changed();
        if (wait) wait.no(e); else this.hooks.over(e);
      }
    }
  }
  private meet(people: Person[], news: boolean): void {
    const was = this.mine, before = new Set(this.mates.keys());
    this.people = people;
    for (const p of people) {
      const mate = this.mates.get(p.id);
      if (p.id === this.id || !p.on) { if (mate) { this.mates.delete(p.id); if (news) this.hooks.tell(`${p.name} a quitté la partie.`); } continue; }
      if (mate) mate.person = p; else this.mates.set(p.id, new Mate(p, this.hooks.seat));
      if (news && !before.has(p.id)) {
        // Le nouveau venu ne sait pas encore où nous sommes.
        this.sent = ''; this.trains?.greet();
        this.hooks.tell(this.mine?.host && !p.build ? `${p.name} visite ton monde. Pour l'autoriser à construire, touche Joueurs.` : `${p.name} a rejoint la partie.`);
      }
    }
    for (const id of this.mates.keys()) if (!people.some(p => p.id === id)) this.mates.delete(id);
    const m = this.mine;
    if (!news || !was || !m || m.host) return;
    if (m.build !== was.build) this.hooks.tell(m.build ? `${this.host?.name} t'autorise à construire${m.brk ? ', et à casser chez les autres' : ''}.` : 'Tu ne peux plus construire : tu visites ce monde.');
    else if (m.brk !== was.brk) this.hooks.tell(m.brk ? 'Tu peux maintenant casser ce que les autres ont construit.' : 'Tu ne peux plus casser ce que les autres ont construit.');
  }
  /** Changements venus du serveur. Bloc -1 : terrain d'origine. */
  private apply(e: number[], s: Sign[] | undefined): void {
    const w = this.world;
    if (!w) return;
    for (let i = 0; i < e.length; i += 5) {
      const [x, y, z, id, owner] = e.slice(i, i + 5);
      if (this.pending.has(`${x},${y},${z}`)) continue;
      this.own(x, y, z, owner); w.apply({ x, y, z, id: id < 0 ? w.original(x, y, z) : id }, 'remote');
    }
    for (const [x, y, z, text] of s ?? []) w.write(x, y, z, text, 'remote');
    if (e.length) this.hooks.touched();
  }
  /** Met le monde d'ici exactement comme celui de la partie, à l'entrée ou après une coupure. */
  private settle(m: Snapshot): void {
    const w = this.world!, seen = new Set<number>();
    this.snapshot = null; this.pending.clear(); this.queue = []; this.texts = []; this.owners.clear();
    for (const [key, list] of m.chunks) {
      const [cx, cz] = key.split(',').map(Number), k = chunkKey(cx, cz), mine = w.edits.get(k), extra = new Set(mine?.keys()), own = new Map<number, number>();
      seen.add(k); this.owners.set(k, own);
      for (let i = 0; i < list.length; i += 3) { const at = list[i]; extra.delete(at); if (list[i + 2]) own.set(at, list[i + 2]); if (mine?.get(at) !== list[i + 1]) this.put(w, cx, cz, at, list[i + 1]); }
      for (const at of extra) this.put(w, cx, cz, at, -1);
    }
    for (const [k, cells] of [...w.edits]) if (!seen.has(k)) for (const at of [...cells.keys()]) this.put(w, Math.floor(k / 65536) - 32768, (k % 65536) - 32768, at, -1);
    const texts = new Set(m.signs.map(q => q.slice(0, 3).join()));
    for (const q of w.saveSigns()) if (!texts.has(q.slice(0, 3).join())) w.write(q[0], q[1], q[2], '', 'remote');
    for (const [x, y, z, t] of m.signs) w.write(x, y, z, t, 'remote');
    this.trains?.reset(m.trains);
    this.hooks.touched();
  }
  private put(w: World, cx: number, cz: number, at: number, id: number): void {
    const x = cx * CS + (at % CS), y = Math.floor(at / (CS * CS)), z = cz * CS + (Math.floor(at / CS) % CS);
    w.apply({ x, y, z, id: id < 0 ? w.original(x, y, z) : id }, 'remote');
    if (id < 0) w.edits.get(chunkKey(cx, cz))?.delete(at);
  }

  private flush(): void {
    if (!this.on || (!this.queue.length && !this.texts.length)) return;
    const s = this.texts.splice(0);
    do {
      const e = this.queue.splice(0, MAX_EDITS * 4), n = ++this.seq;
      for (let i = 0; i < e.length; i += 4) this.pending.set(`${e[i]},${e[i + 1]},${e[i + 2]}`, n);
      // Une case reprise dans l'envoi suivant y sera de nouveau notée. Les textes partent avec le dernier.
      this.send({ t: 'set', n, e, ...(!this.queue.length && s.length ? { s } : {}) });
    } while (this.queue.length);
  }
  private tick(): void {
    if (!this.socket) return;
    const now = performance.now();
    // Plus rien reçu depuis longtemps : la connexion est morte sans prévenir.
    if (now - this.heard > (this.on ? 50_000 : 12_000)) { const s = this.socket; this.lost(); s.close(); this.retry(); return; }
    if (!this.on) return;
    this.batch = [];
    try { this.gather(now); this.ship(); } finally { this.batch = null; }
  }
  private gather(now: number): void {
    this.flush();
    // Après les blocs : une voiture arrive sur un rail déjà posé.
    const rail = this.trains?.collect(!this.mates.size);
    if (rail) this.send(rail);
    if (this.tnt?.news.length) { const c = this.tnt.news.splice(0, MAX_LIT * LIT); if (this.mates.size) this.send({ t: 'lit', c }); }
    if (now - this.beat > 20_000 && this.socket?.readyState === 1) { this.beat = now; this.socket!.send('ping'); }
    // Seul dans la partie, ou immobile : rien à envoyer, le temps de jeu gratuit dure plus longtemps.
    if (!this.mates.size || !this.place) return;
    const p = this.place.map(v => Math.round(v * 100) / 100), text = p.join();
    if (text !== this.sent) { this.sent = text; this.send({ t: 'pos', p }); }
  }
}
/** Blocs d'une partie, au format des sauvegardes. */
export const chunksOf = (s: Snapshot): SavedChunk[] => s.chunks.map(([k, l]) => [k, l.filter((_, i) => i % 3 < 2)]);
