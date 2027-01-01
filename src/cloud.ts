import { local, type Room, type SavedChunk, type SavedPlayer, type Store, type WorldRow } from './storage';
import { isKind, type Kind } from './terrain';
import type { SavedCar } from './trains';
import type { SavedSign } from './world';

/** Adresse publique du Worker (voir README.md). Vide : la sauvegarde en ligne est masquée. */
const URL_BASE = (import.meta.env.VITE_SAUVEGARDE_URL ?? '').replace(/\/+$/, '');
export const cloudReady = __PWA__ && !!URL_BASE;

/**
 * Contenu d'un monde en ligne. `v` augmente si ce format change.
 * v2 : monde d'un autre type que « varie ». Une ancienne version du jeu le refuse, au lieu d'afficher le mauvais relief.
 * v3 : monde avec des panneaux écrits, pour qu'une ancienne version ne renvoie pas le monde sans leurs textes.
 * v4 : monde ouvert à d'autres joueurs, pour qu'une ancienne version n'y construise pas chacun de son côté.
 */
interface Packed { v: 1 | 2 | 3 | 4; room?: Room; signs?: SavedSign[]; kind?: Kind; name: string; seed: number; player: SavedPlayer | null; trains: SavedCar[][]; created: number; updated: number; chunks: SavedChunk[] }
/** Sommaire d'un joueur, rangé sous son code : dernière version de chaque monde, ou version au moment de sa suppression. */
interface Index { v: 1; worlds: Record<string, { v: string; deleted?: true }> }
export interface Hooks {
  /** Écrit d'abord sur l'appareil ce qui est encore en mémoire. */
  flush(): Promise<void>;
  /** Le monde va être remplacé ou supprimé : refuser s'il est en train d'être joué, sinon bloquer le bouton Jouer. */
  hold(id: string): boolean;
  release(id: string, what: 'replaced' | 'removed' | 'same'): Promise<void>;
  forked(id: string, to: string, name: string): void;
  changed(): void;
}
class CloudError extends Error {}

const HDR = 'X-Sauvegarde-Version';
/** Le Worker commence ses versions par l'heure en base 36 : on peut donc dire laquelle est la plus récente. */
const age = (v: string) => parseInt(v.slice(0, 8), 36) || 0;

// Sans I, L, O ni U : impossible de confondre des caractères en recopiant. 16 caractères = 80 bits de hasard.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const letters = (b: Uint8Array) => [...b].map(x => LETTERS[x & 31]).join('').match(/.{4}/g)!.join('-');
const newCode = () => letters(crypto.getRandomValues(new Uint8Array(16)));
export const readCode = (s: string) => {
  const c = s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(c) ? c.match(/.{4}/g)!.join('-') : null;
};
/** Le Worker range un texte par code. Chaque monde a donc le sien, calculé à partir du code du joueur. */
const worldCode = async (code: string, id: string) => letters(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`cubaterre/${code}/${id}`))));

const pipe = (data: BlobPart, through: CompressionStream | DecompressionStream) => new Response(new Blob([data]).stream().pipeThrough(through)).arrayBuffer();
const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
/** Le Worker n'accepte que du JSON : le monde compressé y est rangé en base 64. */
async function pack(p: Packed): Promise<string> {
  if (!('CompressionStream' in window)) return JSON.stringify(p);
  return JSON.stringify({ gzip: toBase64(new Uint8Array(await pipe(JSON.stringify(p), new CompressionStream('gzip')))) });
}
async function unpack(text: string): Promise<Packed> {
  let p = JSON.parse(text) as Packed & { gzip?: string };
  if (p.gzip) p = JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(p.gzip), c => c.charCodeAt(0)), new DecompressionStream('gzip')))) as Packed;
  if (p.v !== 1 && !(p.v === 2 && isKind(p.kind)) && !((p.v === 3 || (p.v === 4 && !!p.room?.code)) && (p.v === 4 || Array.isArray(p.signs)) && (p.kind === undefined || isKind(p.kind)))) throw new CloudError('Un monde vient d\'une version plus récente du jeu. Recharge la page pour mettre à jour.');
  if (!Number.isFinite(p.seed) || !Array.isArray(p.chunks) || !Array.isArray(p.trains)) throw new CloudError('Un monde en ligne est illisible.');
  return p;
}
const special = (k?: Kind) => (k && k !== 'varie' ? [k] : []);
/** Empreinte de ce qui est construit : tout sauf la position du joueur et les dates. */
async function built(w: { player?: SavedPlayer | null; room?: Room; kind?: Kind; seed: number; name: string; trains: SavedCar[][]; signs?: SavedSign[]; chunks: SavedChunk[] }): Promise<string> {
  // Le type n'entre en compte que s'il n'est pas « varie », et les panneaux que s'il y en a : les empreintes déjà enregistrées restent valables.
  const text = JSON.stringify([...special(w.kind), w.seed, w.name, w.trains, [...w.chunks].sort((x, y) => (x[0] < y[0] ? -1 : 1)), ...(w.signs?.length ? [[...w.signs].map(q => q.join()).sort()] : []), ...(w.room ? [w.room.code] : []), ...(w.player?.bag ? [w.player.bag] : [])]);
  return letters(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

/**
 * Copie en ligne des mondes, dans le Worker « sauvegarde » de Tom (partagé avec ses autres applis).
 * Le jeu lit et écrit toujours sur l'appareil ; ici on ne fait que rapprocher les deux.
 * Le KV gratuit accepte 1 000 écritures par jour pour toutes les applis, et un envoi en coûte 2 (monde et sommaire) :
 * on envoie en pause, puis au plus toutes les 5 minutes en jeu.
 * Une écriture peut mettre une minute à être visible partout : tout ce qui suit supporte une lecture un peu ancienne.
 */
export class Cloud {
  busy = false; message = ''; failed = false;
  private running: Promise<void> | null = null; private again = false;
  private timer = 0; private last = 0;
  constructor(private store: Store, private hooks: Hooks) {
    if (cloudReady) addEventListener('online', () => void this.sync());
  }
  get code(): string | null { return cloudReady && this.store.available ? local.get('code') : null; }

  async activate(): Promise<void> { await this.store.forgetVersions(); local.set('code', newCode()); await this.sync(); }
  /** Utilise le code d'un autre appareil. Renvoie un message en cas de refus. */
  async join(code: string): Promise<string | null> {
    try {
      if ((await this.call('GET', code)).status === 404) return 'Ce code est inconnu. Vérifie-le, ou attends une minute si tu viens de l\'activer.';
    } catch (e) { return this.explain(e); }
    await this.store.forgetVersions(); local.set('code', code); await this.sync();
    return null;
  }
  leave(): void { clearTimeout(this.timer); this.timer = 0; local.set('code', null); this.message = ''; this.failed = false; this.hooks.changed(); }

  /** Des constructions ont changé : envoi groupé un peu plus tard. */
  touch(): void { if (this.code && !this.timer) this.timer = setTimeout(() => void this.sync(), 300_000); }
  /** Pause ou page cachée : envoi tout de suite, sauf si le précédent date de moins d'une minute. */
  push(): void {
    if (!this.code) return;
    const wait = this.last + 60_000 - Date.now();
    if (wait <= 0) void this.sync();
    else { clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), wait); }
  }
  /** De retour sur le jeu après un moment : un autre appareil a pu enregistrer. */
  refresh(): void { if (Date.now() - this.last > 300_000) void this.sync(); }

  sync(): Promise<void> {
    if (!this.code) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    clearTimeout(this.timer); this.timer = 0;
    this.busy = true; this.hooks.changed();
    const work = async () => { do { this.again = false; await this.work(); } while (this.again && this.code); };
    // Un seul onglet à la fois.
    const locked = async () => { if (navigator.locks) await navigator.locks.request('cubaterre-sync', work); else await work(); };
    this.running = locked().then(() => { this.failed = false; this.message = `En ligne à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`; },
      e => { console.warn(e); this.failed = true; this.message = this.explain(e); })
      .finally(() => { this.running = null; this.busy = false; this.hooks.changed(); });
    return this.running;
  }

  private async work(): Promise<void> {
    const code = this.code;
    if (!code) return;
    await this.hooks.flush();
    this.last = Date.now();
    let { index, version } = await this.readIndex(code);
    const rows = new Map((await this.store.list(true)).map(r => [r.id, r]));
    // 1. Ce qui a changé ailleurs.
    for (const [id, w] of Object.entries(index.worlds)) {
      const row = rows.get(id);
      if (row?.deleted || (!row && w.deleted)) continue;
      if (w.deleted) await this.gone(row!, w.v);
      else if (!row || age(w.v) > age(row.version)) await this.pull(code, id);
    }
    // 2. Ce qui a changé ici.
    const erase: WorldRow[] = [];
    for (const row of await this.store.list(true)) {
      if (row.deleted) { if (row.changed) erase.push(row); }
      else if (row.changed && !index.worlds[row.id]?.deleted) await this.send(code, row.id);
    }
    // 3. Le sommaire se déduit des fiches : s'il a perdu une ligne, l'envoi suivant la remet.
    const mine = await this.store.list(true);
    for (let tries = 0; ; tries++) {
      let fresh = !version;
      for (const r of mine) {
        const w = index.worlds[r.id];
        if (!r.version || w?.deleted || (w && !r.deleted && age(w.v) >= age(r.version))) continue;
        index.worlds[r.id] = r.deleted ? { v: r.version, deleted: true } : { v: r.version }; fresh = true;
      }
      if (!fresh) break;
      const r = await this.put(code, JSON.stringify(index), version);
      if (r.status !== 409) break;
      if (tries === 2) throw new CloudError('Un autre appareil enregistre en même temps. Réessaie dans une minute.');
      ({ index, version } = await this.readIndex(code));
    }
    // 4. Les blocs des mondes supprimés partent en dernier, une fois la suppression annoncée.
    for (const r of erase) { await this.call('DELETE', await worldCode(code, r.id)); await this.store.sent(r.id, r.stamp, r.version); }
  }
  private async readIndex(code: string): Promise<{ index: Index; version: string }> {
    const r = await this.call('GET', code);
    if (r.status === 404) return { index: { v: 1, worlds: {} }, version: '' };
    const index = await r.json() as Index;
    if (index.v !== 1 || !index.worlds) throw new CloudError('Tes sauvegardes viennent d\'une version plus récente du jeu. Recharge la page pour mettre à jour.');
    return { index, version: r.headers.get(HDR) ?? '' };
  }
  /** Écrit seulement si rien de plus récent n'est en ligne (sinon 409). */
  private async put(code: string, body: string, base: string): Promise<Response> {
    const r = await this.call('PUT', code, body, base || 'new');
    // Le serveur a lu une version plus ancienne que la nôtre : simple retard, on confirme.
    const seen = r.status === 409 ? r.headers.get(HDR) ?? '' : '';
    return base && seen && age(seen) < age(base) ? this.call('PUT', code, body, seen) : r;
  }
  private async send(code: string, id: string, again = true): Promise<void> {
    const w = await this.store.load(id);
    if (!w || w.row.deleted) return;
    const { name, seed, kind, room, player, trains, signs, created, updated, stamp, version } = w.row;
    const r = await this.put(await worldCode(code, id), await pack({ ...(room ? { v: 4, room, ...(kind ? { kind } : {}), ...(signs?.length ? { signs } : {}) } : signs?.length ? { v: 3, signs, ...(special(kind).length ? { kind } : {}) } : special(kind).length ? { v: 2, kind } : { v: 1 }), name, seed, player, trains, created, updated, chunks: w.chunks }), version);
    if (r.status === 409) { if (await this.pull(code, id) && again) await this.send(code, id, false); }
    else await this.store.sent(id, stamp, r.headers.get(HDR) ?? '', await built({ name, seed, kind, room, player, trains, signs, chunks: w.chunks }));
  }
  /** Reprend la version en ligne. Si les deux côtés ont construit, celle de l'appareil devient un monde à part.
   * Renvoie vrai si c'est la version d'ici qu'il faut envoyer. */
  private async pull(code: string, id: string): Promise<boolean> {
    const r = await this.call('GET', await worldCode(code, id));
    if (r.status === 404) return false; // pas encore visible partout : ce sera pour la prochaine fois
    const version = r.headers.get(HDR) ?? '', p = await unpack(await r.text()), theirs = await built(p);
    let mine = await this.store.load(id);
    if (mine && (mine.row.deleted || age(version) <= age(mine.row.version))) return false;
    if (mine?.row.changed === 2) {
      if (await built({ ...mine.row, chunks: mine.chunks }) === theirs) { await this.store.sent(id, mine.row.stamp, version, theirs); return false; }
      // Ailleurs, le joueur s'est seulement déplacé : nos constructions passent devant, sans copie.
      // Monde ouvert à plusieurs : la vraie version est celle de la partie, jamais deux copies.
      if (mine.row.synced === theirs || (p.room && p.room.code === mine.row.room?.code)) { await this.store.sent(id, -1, version, theirs); return true; }
      await this.fork(mine.row); mine = null;
    }
    if (mine && !this.hooks.hold(id)) return false;
    let ok = false;
    try {
      ok = await this.store.replace({ id, name: String(p.name).slice(0, 40), seed: p.seed, kind: p.kind, room: p.room, player: p.player, trains: p.trains, signs: p.signs, created: p.created, updated: p.updated, version, synced: theirs, changed: 0, stamp: 0 }, p.chunks, mine?.row.stamp ?? null);
    } finally { if (mine) await this.hooks.release(id, ok ? 'replaced' : 'same'); }
    return false;
  }
  /** Monde supprimé sur un autre appareil, qui en connaissait la version `v`. Ce qui a été construit depuis est gardé à part. */
  private async gone(row: WorldRow, v: string): Promise<void> {
    if (row.changed === 2 || age(row.version) > age(v)) { await this.fork(row); return; }
    if (!this.hooks.hold(row.id)) return;
    let ok = false;
    try { ok = await this.store.remove(row.id, v); } finally { await this.hooks.release(row.id, ok ? 'removed' : 'same'); }
  }
  private async fork(row: WorldRow): Promise<void> {
    const to = crypto.randomUUID(), name = `${row.name.slice(0, 32)} (copie)`, forking = this.store.fork(row.id, to, name);
    this.hooks.forked(row.id, to, name);
    await forking;
  }

  private async call(method: string, code: string, body?: string, base?: string): Promise<Response> {
    const r = await fetch(`${URL_BASE}/v1/cubaterre/${code}`, {
      method, body, headers: body === undefined ? {} : { 'Content-Type': 'application/json', [HDR]: base! },
      // La page se ferme peut-être : le navigateur termine alors les petits envois.
      keepalive: document.hidden && !!body && body.length < 60_000, signal: AbortSignal.timeout(30_000),
    });
    if (r.ok || r.status === 409 || (r.status === 404 && method === 'GET')) return r;
    throw new CloudError(({
      400: 'Le code de sauvegarde est refusé.', 413: 'Un monde est trop gros pour la sauvegarde en ligne. Il reste sur cet appareil.', 429: 'Trop d\'essais en peu de temps. Réessaie dans dix minutes.',
    } as Record<number, string>)[r.status] ?? 'La sauvegarde en ligne ne répond pas ou sa limite du jour est atteinte. Tes mondes restent sur cet appareil.');
  }
  private explain(e: unknown): string {
    return e instanceof CloudError ? e.message : 'Pas de connexion à la sauvegarde en ligne. Tes mondes restent sur cet appareil.';
  }
}
