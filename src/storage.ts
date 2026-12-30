import type { SavedCar } from './trains';
import { chunkKey } from './world';

export interface SavedPlayer { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean; slot: number }
export interface SavedWorld { seed: number; player: SavedPlayer | null; edits: Map<number, Map<number, number>>; trains: SavedCar[][] }
interface ChunkRow { key: string; blocks: number[] }

const DB = 'cubaterre', META = 'meta', CHUNKS = 'chunks';
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
const result = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Sauvegarde dans le navigateur (IndexedDB) : la graine, le joueur et les seuls blocs modifiés. */
export class Store {
  private constructor(private db: IDBDatabase | null) {}
  get available(): boolean { return !!this.db; }

  static async open(): Promise<Store> {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore(META); r.result.createObjectStore(CHUNKS, { keyPath: 'key' }); };
      const wait = new Promise<never>((_, no) => setTimeout(() => no(new Error('IndexedDB ne répond pas')), 4000));
      return new Store(await Promise.race([result(r), wait]));
    } catch (e) { console.warn('Sauvegarde indisponible', e); return new Store(null); }
  }
  async load(): Promise<SavedWorld | null> {
    if (!this.db) return null;
    const t = this.db.transaction([META, CHUNKS]);
    const [seed, player, rows, trains] = await Promise.all([
      result<number | undefined>(t.objectStore(META).get('seed')),
      result<SavedPlayer | undefined>(t.objectStore(META).get('player')),
      result<ChunkRow[]>(t.objectStore(CHUNKS).getAll()),
      result<SavedCar[][] | undefined>(t.objectStore(META).get('trains')),
    ]);
    if (seed === undefined) return null;
    const edits = new Map<number, Map<number, number>>();
    for (const { key, blocks } of rows) {
      const [cx, cz] = key.split(',').map(Number), m = new Map<number, number>();
      for (let i = 0; i < blocks.length; i += 2) m.set(blocks[i], blocks[i + 1]);
      edits.set(chunkKey(cx, cz), m);
    }
    return { seed, player: player ?? null, edits, trains: trains ?? [] };
  }
  async reset(seed: number): Promise<void> {
    if (!this.db) return;
    const t = this.db.transaction([META, CHUNKS], 'readwrite');
    t.objectStore(CHUNKS).clear(); t.objectStore(META).clear(); t.objectStore(META).put(seed, 'seed');
    await done(t);
  }
  async save(player: SavedPlayer, trains: SavedCar[][], chunks: { cx: number; cz: number; edits: Map<number, number> }[]): Promise<void> {
    if (!this.db) return;
    const t = this.db.transaction([META, CHUNKS], 'readwrite');
    t.objectStore(META).put(player, 'player'); t.objectStore(META).put(trains, 'trains');
    for (const c of chunks) t.objectStore(CHUNKS).put({ key: c.cx + ',' + c.cz, blocks: [...c.edits].flat() } satisfies ChunkRow);
    await done(t);
  }
}

export interface Prefs { distance: number | null; sensitivity: number; time: 'jour' | 'soir' | 'nuit'; sound: boolean; eyes: 'yeux' | 'dos' | 'face' }
const PREFS = 'cubaterre.reglages';
export function loadPrefs(): Prefs {
  const base: Prefs = { distance: null, sensitivity: 1, time: 'jour', sound: true, eyes: 'dos' };
  try { return { ...base, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') }; } catch { return base; }
}
export function savePrefs(p: Prefs): void { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { /* réglages non conservés */ } }
