import type { Clip } from './pattern';
import type { Kind } from './terrain';
import type { SavedCar } from './trains';
import { chunkKey, type SavedSign } from './world';

export interface SavedPlayer { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean; slot: number;
  /** Blocs de la barre. Absent avant la 0.7 : `slot` désigne alors une case de OLD_BAR. */
  bar?: number[];
  /** Monde « Récolte » : ce que contient le sac, [objet, nombre]. */
  bag?: [number, number][] }
/** `key` : secret qui prouve qui on est dans cette partie. `guest` : monde d'un autre joueur, dont les blocs ne sont pas gardés ici. */
export interface Room { code: string; key: string; guest?: true; host?: string }
/** Fiche d'un monde. Les blocs modifiés sont rangés à part, morceau par morceau. */
export interface WorldRow {
  id: string; name: string; seed: number; player: SavedPlayer | null; trains: SavedCar[][];
  created: number; updated: number;
  /** Textes des panneaux. Absent s'il n'y en a pas. */
  signs?: SavedSign[];
  /** Type de monde. Absent des mondes créés avant ce choix : « varie ». */
  kind?: Kind;
  /** Partie à plusieurs à laquelle ce monde est relié. */
  room?: Room;
  /** Dernière version en ligne connue de cet appareil (vide = jamais envoyé). */
  version: string;
  /** Empreinte des constructions à la dernière version commune avec la copie en ligne. */
  synced?: string;
  /** À envoyer : 0 = rien, 1 = seulement la position, 2 = constructions, trains ou nom. */
  changed: 0 | 1 | 2;
  /** Augmente à chaque écriture, pour repérer ce qui change pendant un envoi. */
  stamp: number;
  /** Monde supprimé : on garde la fiche pour qu'il ne revienne pas depuis la sauvegarde en ligne. */
  deleted?: boolean;
}
export type SavedChunk = [key: string, blocks: number[]];
export type Edits = Map<number, Map<number, number>>;
interface ChunkRow { key: string; blocks: number[] }

const DB = 'cubaterre-mondes', OLD = 'cubaterre', META = 'meta', WORLDS = 'mondes', CHUNKS = 'morceaux';
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
const result = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const range = (id: string) => IDBKeyRange.bound(id + '/', id + '/\uffff');
const bare = (id: string, rows: ChunkRow[]): SavedChunk[] => rows.map(r => [r.key.slice(id.length + 1), r.blocks]);

export function toEdits(chunks: SavedChunk[]): Edits {
  const edits: Edits = new Map();
  for (const [key, blocks] of chunks) {
    const [cx, cz] = key.split(',').map(Number), m = new Map<number, number>();
    for (let i = 0; i < blocks.length; i += 2) m.set(blocks[i], blocks[i + 1]);
    edits.set(chunkKey(cx, cz), m);
  }
  return edits;
}

/** Sauvegarde dans le navigateur (IndexedDB) : pour chaque monde, la graine, le joueur et les seuls blocs modifiés. */
export class Store {
  private constructor(private db: IDBDatabase | null) {}
  get available(): boolean { return !!this.db; }

  static async open(): Promise<Store> {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore(META); r.result.createObjectStore(WORLDS, { keyPath: 'id' }); r.result.createObjectStore(CHUNKS, { keyPath: 'key' }); };
      const wait = new Promise<never>((_, no) => setTimeout(() => no(new Error('IndexedDB ne répond pas')), 4000));
      const s = new Store(await Promise.race([result(r), wait]));
      await s.adopt().catch(e => console.warn('Ancien monde pas encore repris', e));
      return s;
    } catch (e) { console.warn('Sauvegarde indisponible', e); return new Store(null); }
  }

  /** Reprend le monde unique des versions 0.4 et précédentes. L'ancienne base reste en place, comme copie de secours. */
  private async adopt(): Promise<void> {
    if (await result(this.db!.transaction(META).objectStore(META).get('repris'))) return;
    let none = false;
    const r = indexedDB.open(OLD, 1);
    r.onupgradeneeded = () => { none = true; r.transaction!.abort(); };
    let row: WorldRow | null = null, chunks: ChunkRow[] = [];
    try {
      const old = await result(r);
      const t = old.transaction(['meta', 'chunks']), get = <T>(k: string) => result<T | undefined>(t.objectStore('meta').get(k));
      const [seed, player, trains, rows] = await Promise.all([get<number>('seed'), get<SavedPlayer>('player'), get<SavedCar[][]>('trains'), result<ChunkRow[]>(t.objectStore('chunks').getAll())]);
      old.close();
      if (seed !== undefined && (player || rows.length)) {
        const id = crypto.randomUUID(), now = Date.now();
        row = { id, name: 'Mon monde', seed, player: player ?? null, trains: trains ?? [], created: now, updated: now, version: '', changed: 2, stamp: 1 };
        chunks = rows.map(c => ({ key: id + '/' + c.key, blocks: c.blocks }));
      }
    } catch (e) { if (!none) throw e; }
    const t = this.db!.transaction([META, WORLDS, CHUNKS], 'readwrite'), end = done(t);
    // Un autre onglet a pu le faire entre-temps.
    if (!(await result(t.objectStore(META).get('repris')))) {
      t.objectStore(META).put(true, 'repris');
      if (row) t.objectStore(WORLDS).put(row);
      for (const c of chunks) t.objectStore(CHUNKS).put(c);
    }
    await end;
  }

  // ---- Constructions gardées par le joueur, communes à tous ses mondes ----
  async models(): Promise<Clip[]> { return (this.db && (await result<Clip[] | undefined>(this.db.transaction(META).objectStore(META).get('modeles')))) || []; }
  async changeModels(fn: (list: Clip[]) => Clip[]): Promise<void> {
    if (!this.db) throw new Error('Sauvegarde indisponible');
    const t = this.db.transaction(META, 'readwrite'), end = done(t), s = t.objectStore(META);
    s.put(fn((await result<Clip[] | undefined>(s.get('modeles'))) ?? []), 'modeles');
    await end;
  }

  /** Les mondes, du plus récent au plus ancien. */
  async list(withDeleted = false): Promise<WorldRow[]> {
    if (!this.db) return [];
    const rows = await result<WorldRow[]>(this.db.transaction(WORLDS).objectStore(WORLDS).getAll());
    return rows.filter(r => withDeleted || !r.deleted).sort((a, b) => b.updated - a.updated);
  }
  async load(id: string): Promise<{ row: WorldRow; chunks: SavedChunk[] } | null> {
    if (!this.db) return null;
    const t = this.db.transaction([WORLDS, CHUNKS]);
    const [row, rows] = await Promise.all([result<WorldRow | undefined>(t.objectStore(WORLDS).get(id)), result<ChunkRow[]>(t.objectStore(CHUNKS).getAll(range(id)))]);
    return row ? { row, chunks: bare(id, rows) } : null;
  }
  /** Change une fiche en une seule opération. `fn` renvoie false pour ne rien faire. */
  private async edit(id: string, fn: (row: WorldRow | undefined, t: IDBTransaction) => WorldRow | false): Promise<boolean> {
    if (!this.db) return false;
    const t = this.db.transaction([WORLDS, CHUNKS], 'readwrite'), end = done(t);
    const row = fn(await result<WorldRow | undefined>(t.objectStore(WORLDS).get(id)), t);
    // Le monde d'un autre joueur ne va jamais dans la sauvegarde en ligne d'ici.
    if (row) t.objectStore(WORLDS).put(row.room?.guest ? { ...row, changed: 0 } : row);
    await end;
    return !!row;
  }
  /** `create` : première écriture de ce monde. `edited` : autre chose que la position du joueur a changé. */
  async save(w: { id: string; name: string; seed: number; kind: Kind; room?: Room }, create: boolean, edited: boolean, player: SavedPlayer, trains: SavedCar[][], signs: SavedSign[], chunks: { cx: number; cz: number; edits: Map<number, number> }[]): Promise<void> {
    if (!this.db) return;
    const now = Date.now(), rows = chunks.map((c): ChunkRow => ({ key: `${w.id}/${c.cx},${c.cz}`, blocks: [...c.edits].flat() }));
    const ok = await this.edit(w.id, (row, t) => {
      if (!row && !create) return false;
      if (row?.deleted) return false;
      for (const c of rows) t.objectStore(CHUNKS).put(c);
      const base = row ?? { ...w, created: now, version: '', changed: 0 as const, stamp: 0 };
      return { ...base, player, trains, signs: signs.length ? signs : undefined, updated: now, stamp: base.stamp + 1, changed: edited || base.changed === 2 ? 2 : 1 };
    });
    if (!ok) throw new Error('Ce monde a été supprimé dans un autre onglet');
  }
  /** Ajoute la fiche d'une partie rejointe. */
  add(row: WorldRow): Promise<boolean> { return this.edit(row.id, r => r ?? row); }
  /** Relie ce monde à une partie, ou le détache. */
  link(id: string, room: Room | undefined): Promise<boolean> {
    return this.edit(id, r => !!r && { ...r, room, stamp: r.stamp + 1, changed: 2 });
  }
  rename(id: string, name: string): Promise<boolean> {
    return this.edit(id, r => !!r && { ...r, name, stamp: r.stamp + 1, changed: 2 });
  }
  /** Efface les blocs et garde une fiche vide. `version` : la suppression est déjà connue en ligne. */
  remove(id: string, version?: string): Promise<boolean> {
    return this.edit(id, (r, t) => {
      if (!r) return false;
      t.objectStore(CHUNKS).delete(range(id));
      return { ...r, player: null, trains: [], signs: undefined, room: undefined, deleted: true, stamp: r.stamp + 1, version: version ?? r.version, changed: version === undefined && r.version ? 2 : 0 };
    });
  }
  /** Note qu'un envoi a réussi ; reste « à envoyer » si le monde a bougé pendant ce temps. */
  sent(id: string, stamp: number, version: string, synced?: string): Promise<boolean> {
    return this.edit(id, r => !!r && { ...r, version, synced: synced ?? r.synced, changed: r.stamp === stamp ? 0 : r.changed });
  }
  /** Remplace un monde par sa version en ligne, sauf s'il a changé ici depuis `stamp`. */
  replace(row: WorldRow, chunks: SavedChunk[], stamp: number | null): Promise<boolean> {
    return this.edit(row.id, (r, t) => {
      if ((r?.stamp ?? null) !== stamp) return false;
      t.objectStore(CHUNKS).delete(range(row.id));
      for (const [key, blocks] of chunks) t.objectStore(CHUNKS).put({ key: row.id + '/' + key, blocks } satisfies ChunkRow);
      return { ...row, stamp: (stamp ?? 0) + 1 };
    });
  }
  /** Détache la version de cet appareil sous un nouvel identifiant : l'ancien reste libre pour la version en ligne. */
  async fork(id: string, to: string, name: string): Promise<void> {
    if (!this.db) return;
    const t = this.db.transaction([WORLDS, CHUNKS], 'readwrite'), end = done(t), ws = t.objectStore(WORLDS), cs = t.objectStore(CHUNKS);
    const [row, rows] = await Promise.all([result<WorldRow | undefined>(ws.get(id)), result<ChunkRow[]>(cs.getAll(range(id)))]);
    if (row) {
      ws.put({ ...row, id: to, name, version: '', synced: undefined, changed: 2 } satisfies WorldRow); ws.delete(id);
      for (const [key, blocks] of bare(id, rows)) cs.put({ key: to + '/' + key, blocks } satisfies ChunkRow);
      cs.delete(range(id));
    }
    await end;
  }
  /** Nouveau code de sauvegarde : plus rien n'est connu en ligne, tout est à envoyer. */
  async forgetVersions(): Promise<void> {
    if (!this.db) return;
    const t = this.db.transaction(WORLDS, 'readwrite'), end = done(t), ws = t.objectStore(WORLDS);
    for (const r of await result<WorldRow[]>(ws.getAll())) if (r.deleted) ws.delete(r.id); else if (!r.room?.guest) ws.put({ ...r, version: '', synced: undefined, changed: 2 });
    await end;
  }
}

export interface Prefs { distance: number | null; sensitivity: number; time: 'jour' | 'soir' | 'nuit'; sound: boolean; eyes: 'yeux' | 'dos' | 'face'; zoom: number }
const PREFS = 'cubaterre.reglages';
export function loadPrefs(): Prefs {
  const base: Prefs = { distance: null, sensitivity: 1, time: 'jour', sound: true, eyes: 'dos', zoom: 1 };
  try { return { ...base, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') }; } catch { return base; }
}
export function savePrefs(p: Prefs): void { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { /* réglages non conservés */ } }

/** Petites valeurs propres à cet appareil (dernier monde ouvert, code de sauvegarde). */
export const local = {
  get(k: string): string | null { try { return localStorage.getItem('cubaterre.' + k); } catch { return null; } },
  set(k: string, v: string | null): void { try { if (v === null) localStorage.removeItem('cubaterre.' + k); else localStorage.setItem('cubaterre.' + k, v); } catch { /* non conservé */ } },
};
