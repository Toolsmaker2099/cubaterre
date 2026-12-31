import { local, type SavedChunk, type SavedPlayer, type Store, type WorldRow } from './storage';
import type { SavedCar } from './trains';

/** Adresse publique du Worker (voir cloudflare/README.md). Vide : la sauvegarde en ligne est masquée. */
const URL_BASE = (import.meta.env.VITE_SAUVEGARDE_URL ?? '').replace(/\/+$/, '');
export const cloudReady = __PWA__ && !!URL_BASE;

/** Contenu envoyé pour un monde. `v` augmentera si ce format change. */
interface Packed { v: 1; name: string; seed: number; player: SavedPlayer | null; trains: SavedCar[][]; created: number; updated: number; chunks: SavedChunk[] }
interface Remote { id: string; version: number; deleted: boolean }
export interface Hooks {
  /** Écrit d'abord sur l'appareil ce qui est encore en mémoire. */
  flush(): Promise<void>;
  /** Le monde va être remplacé ou supprimé : refuser s'il est en train d'être joué, sinon bloquer le bouton Jouer. */
  hold(id: string): boolean;
  release(id: string, what: 'replaced' | 'removed' | 'same'): void;
  forked(id: string, to: string, name: string): void;
  changed(): void;
}
class CloudError extends Error {}

// Sans I, L, O ni U : impossible de confondre des caractères en recopiant. 20 caractères = 100 bits de hasard.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(20))].map(b => LETTERS[b & 31]).join('');
export const showCode = (c: string) => c.match(/.{1,5}/g)!.join('-');
export const readCode = (s: string) => {
  const c = s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(c) ? c : null;
};

const pipe = (data: BlobPart, through: CompressionStream | DecompressionStream) => new Response(new Blob([data]).stream().pipeThrough(through)).arrayBuffer();
async function pack(p: Packed): Promise<ArrayBuffer> {
  const raw = new TextEncoder().encode(JSON.stringify(p));
  return 'CompressionStream' in window ? pipe(raw, new CompressionStream('gzip')) : raw.buffer;
}
async function unpack(data: ArrayBuffer): Promise<Packed> {
  const b = new Uint8Array(data), zipped = b[0] === 0x1f && b[1] === 0x8b;
  const p = JSON.parse(new TextDecoder().decode(zipped ? await pipe(data, new DecompressionStream('gzip')) : data)) as Packed;
  if (p.v !== 1) throw new CloudError('Un monde vient d\'une version plus récente du jeu. Recharge la page pour mettre à jour.');
  if (!Number.isFinite(p.seed) || !Array.isArray(p.chunks) || !Array.isArray(p.trains)) throw new CloudError('Un monde en ligne est illisible.');
  return p;
}
const same = (a: { seed: number; name: string; trains: SavedCar[][]; chunks: SavedChunk[] }, b: typeof a) => {
  const sig = (w: typeof a) => JSON.stringify([w.seed, w.name, w.trains, [...w.chunks].sort((x, y) => (x[0] < y[0] ? -1 : 1))]);
  return sig(a) === sig(b);
};

/**
 * Copie en ligne des mondes. Le jeu lit et écrit toujours sur l'appareil ; ici on ne fait que rapprocher les deux.
 * Le KV gratuit accepte 1 000 écritures par jour : on envoie en pause, puis au plus toutes les 3 minutes en jeu.
 */
export class Cloud {
  busy = false; message = ''; failed = false;
  private running: Promise<void> | null = null;
  private again: 'no' | 'push' | 'full' = 'no';
  private timer = 0; private lastPush = 0; private lastFull = 0;
  constructor(private store: Store, private hooks: Hooks) {
    if (cloudReady) addEventListener('online', () => { if (this.code) void this.sync(); });
  }
  get code(): string | null { return cloudReady && this.store.available ? local.get('code') : null; }

  async activate(): Promise<void> { await this.store.forgetVersions(); local.set('code', newCode()); await this.sync(); }
  /** Utilise le code d'un autre appareil. Renvoie un message en cas de refus. */
  async join(code: string): Promise<string | null> {
    try {
      const { worlds } = await (await this.call('GET', '', code)).json() as { worlds: Remote[] };
      if (!worlds.length) return 'Aucun monde trouvé avec ce code. Vérifie-le, ou attends une minute si tu viens de l\'activer.';
    } catch (e) { return this.explain(e); }
    await this.store.forgetVersions(); local.set('code', code); await this.sync();
    return null;
  }
  leave(): void { clearTimeout(this.timer); this.timer = 0; local.set('code', null); this.message = ''; this.failed = false; this.hooks.changed(); }

  /** Des constructions ont changé : envoi groupé un peu plus tard. */
  touch(): void { if (this.code && !this.timer) this.timer = setTimeout(() => void this.run('push'), 180_000); }
  /** Pause ou page cachée : envoi tout de suite, sauf si le précédent date de moins de 20 secondes. */
  push(): void {
    if (!this.code) return;
    const wait = this.lastPush + 20_000 - Date.now();
    if (wait <= 0) void this.run('push');
    else { clearTimeout(this.timer); this.timer = setTimeout(() => void this.run('push'), wait); }
  }
  sync(): Promise<void> { return this.run('full'); }
  /** De retour sur le jeu après un moment : un autre appareil a pu enregistrer. */
  refresh(): void { if (this.code && Date.now() - this.lastFull > 300_000) void this.sync(); }

  private run(what: 'push' | 'full'): Promise<void> {
    if (!this.code) return Promise.resolve();
    if (this.running) { if (this.again !== 'full') this.again = what; return this.running; }
    clearTimeout(this.timer); this.timer = 0;
    this.busy = true; this.hooks.changed();
    const work = async () => {
      let next: 'push' | 'full' | 'no' = what;
      while (next !== 'no') { this.again = 'no'; await this.work(next === 'full'); next = this.again; }
    };
    // Un seul onglet à la fois.
    const locked = async () => { if (navigator.locks) await navigator.locks.request('cubaterre-sync', work); else await work(); };
    this.running = locked().then(() => { this.failed = false; this.message = `En ligne à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`; },
      e => { console.warn(e); this.failed = true; this.message = this.explain(e); })
      .finally(() => { this.running = null; this.again = 'no'; this.busy = false; this.hooks.changed(); });
    return this.running;
  }
  private async work(full: boolean): Promise<void> {
    await this.hooks.flush();
    this.lastPush = Date.now();
    if (full) {
      const { worlds } = await (await this.call('GET', '')).json() as { worlds: Remote[] };
      const mine = new Map((await this.store.list(true)).map(r => [r.id, r]));
      for (const w of worlds) {
        const row = mine.get(w.id);
        if (row ? !row.deleted && w.version > row.version : !w.deleted) await this.pull(w.id);
      }
      this.lastFull = Date.now();
    }
    for (const row of await this.store.list(true)) {
      if (!row.changed) continue;
      if (row.deleted) {
        const { version } = await (await this.call('DELETE', '/' + row.id)).json() as { version: number };
        await this.store.sent(row.id, row.stamp, version);
      } else await this.send(row.id);
    }
  }
  private async send(id: string): Promise<void> {
    const w = await this.store.load(id);
    if (!w || w.row.deleted) return;
    const { name, seed, player, trains, created, updated, stamp, version } = w.row;
    const r = await this.call('PUT', `/${id}?base=${version}`, undefined, await pack({ v: 1, name, seed, player, trains, created, updated, chunks: w.chunks }));
    if (r.status === 409) { await this.pull(id); return; }
    await this.store.sent(id, stamp, (await r.json() as { version: number }).version);
  }
  /** Reprend la version en ligne. Si les deux côtés ont construit, celle de l'appareil devient un monde à part. */
  private async pull(id: string): Promise<void> {
    const r = await this.call('GET', '/' + id);
    if (r.status === 404) return; // pas encore visible partout : ce sera pour la prochaine fois
    const version = Number(r.headers.get('X-Version')), p = r.status === 410 ? null : await unpack(await r.arrayBuffer());
    let mine = await this.store.load(id);
    if (mine && (mine.row.deleted || version <= mine.row.version)) return;
    if (mine && p && same(mine.row.changed === 2 || mine.row.version === 0 ? { ...mine.row, chunks: mine.chunks } : { ...p, name: '' }, p)) { await this.store.sent(id, mine.row.stamp, version); return; }
    if (mine?.row.changed === 2) {
      const to = crypto.randomUUID(), name = `${mine.row.name.slice(0, 32)} (copie)`, forking = this.store.fork(id, to, name);
      this.hooks.forked(id, to, name);
      await forking; mine = null;
    }
    if (!p) { if (!mine) return; }
    if (mine && !this.hooks.hold(id)) return;
    let ok = false;
    try {
      if (p) ok = await this.store.replace({ id, name: String(p.name).slice(0, 40), seed: p.seed, player: p.player, trains: p.trains, created: p.created, updated: p.updated, version, changed: 0, stamp: 0 } satisfies WorldRow, p.chunks, mine?.row.stamp ?? null);
      else ok = await this.store.remove(id, version);
    } finally { if (mine) this.hooks.release(id, !ok ? 'same' : p ? 'replaced' : 'removed'); }
  }

  private async call(method: string, path: string, code = this.code, body?: ArrayBuffer): Promise<Response> {
    const r = await fetch(`${URL_BASE}/mondes${path}`, {
      method, body, headers: { Authorization: 'Bearer ' + code, ...(body && { 'Content-Type': 'application/octet-stream' }) },
      // La page se ferme peut-être : le navigateur termine alors les petits envois.
      keepalive: document.hidden && !!body && body.byteLength < 60_000, signal: AbortSignal.timeout(30_000),
    });
    if (r.ok || r.status === 409 || r.status === 410 || (r.status === 404 && method === 'GET' && path)) return r;
    throw new CloudError(({
      401: 'Le code de sauvegarde est refusé.', 403: 'Limite de 50 mondes en ligne atteinte.', 413: 'Un monde est trop gros pour la sauvegarde en ligne.',
    } as Record<number, string>)[r.status] ?? 'La sauvegarde en ligne ne répond pas ou sa limite du jour est atteinte. Tes mondes restent sur cet appareil.');
  }
  private explain(e: unknown): string {
    return e instanceof CloudError ? e.message : 'Pas de connexion à la sauvegarde en ligne. Tes mondes restent sur cet appareil.';
  }
}
