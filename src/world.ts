import { AIR, BEDROCK, BLOCKS, CASTS_SHADE, IS_ITEM, IS_RAIL, IS_SOLID, LANTERN, RAIL, WATER } from './blocks';
import { CS, H, idx, Terrain, type Kind } from './terrain';

/** Une modification de bloc. C'est l'unité qui sera échangée sur le réseau quand le multijoueur arrivera. */
export interface BlockEdit { x: number; y: number; z: number; id: number }
export type EditOrigin = 'local' | 'remote';
export type EditListener = (edit: BlockEdit, before: number, origin: EditOrigin) => void;

export interface Chunk {
  cx: number; cz: number; data: Uint8Array;
  /** Pour chaque colonne : hauteur au-dessus de laquelle le ciel est visible. */
  top: Uint8Array;
  /** Positions des lanternes, en coordonnées du monde. */
  lamps: [number, number, number][];
}
export const chunkKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
export const mod = (n: number) => n & (CS - 1);
export const toChunk = (n: number) => Math.floor(n) >> 4;

export class World {
  readonly terrain: Terrain;
  readonly chunks = new Map<number, Chunk>();
  /** Ce que les joueurs ont changé par rapport au relief d'origine : seule partie à sauvegarder. */
  readonly edits: Map<number, Map<number, number>>;
  private listeners: EditListener[] = [];
  private loaders: ((c: Chunk) => void)[] = [];

  constructor(readonly seed: number, edits = new Map<number, Map<number, number>>(), kind?: Kind) { this.terrain = new Terrain(seed, kind); this.edits = edits; }

  onEdit(fn: EditListener): void { this.listeners.push(fn); }
  onLoad(fn: (c: Chunk) => void): void { this.loaders.push(fn); }

  /**
   * SEUL point d'entrée pour modifier un bloc. Affichage et sauvegarde sont prévenus d'ici ;
   * un futur module réseau écoutera les modifications « local » et appellera apply(edit, 'remote').
   */
  apply(edit: BlockEdit, origin: EditOrigin = 'local'): boolean {
    const { x, y, z, id } = edit;
    if (y < 1 || y >= H || !BLOCKS[id] || IS_ITEM[id]) return false;
    const before = this.get(x, y, z);
    if (before === id || before === BEDROCK) return false;
    const key = chunkKey(x >> 4, z >> 4), i = idx(mod(x), y, mod(z));
    let m = this.edits.get(key);
    if (!m) this.edits.set(key, (m = new Map()));
    m.set(i, id);
    const c = this.chunks.get(key);
    if (c) { c.data[i] = id; this.column(c, i % (CS * CS)); if (id === LANTERN || before === LANTERN) this.lamps(c); }
    for (const fn of this.listeners) fn(edit, before, origin);
    return true;
  }

  get(x: number, y: number, z: number): number {
    if (y < 0) return BEDROCK;
    if (y >= H) return AIR;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    return c ? c.data[idx(mod(x), y, mod(z))] : AIR;
  }
  /** Un morceau pas encore chargé est considéré comme plein, pour ne pas tomber à travers. */
  solid(x: number, y: number, z: number): boolean {
    if (y >= H) return false;
    if (y < 0) return true;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    return !c || IS_SOLID[c.data[idx(mod(x), y, mod(z))]] === 1;
  }

  ensure(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      const data = this.terrain.generate(cx, cz);
      this.edits.get(key)?.forEach((id, i) => { data[i] = id; });
      c = { cx, cz, data, top: new Uint8Array(CS * CS), lamps: [] };
      for (let i = 0; i < CS * CS; i++) this.column(c, i);
      this.lamps(c);
      this.chunks.set(key, c);
      for (const fn of this.loaders) fn(c);
    }
    return c;
  }

  private column(c: Chunk, i: number): void {
    let y = H - 1;
    while (y > 0 && !CASTS_SHADE[c.data[i + y * CS * CS]]) y--;
    c.top[i] = y + 1;
  }
  private lamps(c: Chunk): void {
    c.lamps = [];
    // Les lanternes ne viennent que des joueurs : inutile de parcourir tout le morceau.
    this.edits.get(chunkKey(c.cx, c.cz))?.forEach((id, i) => {
      if (id === LANTERN) c.lamps.push([c.cx * CS + (i % CS) + 0.5, Math.floor(i / (CS * CS)) + 0.5, c.cz * CS + (Math.floor(i / CS) % CS) + 0.5]);
    });
  }

  private nearRail(o: Vec, d: Vec, shape: number, x: number, y: number, z: number, t0: number, t1: number): boolean {
    const over = (t: number) => {
      const u = o.x + d.x * t - x, w = o.z + d.z * t - z;
      return o.y + d.y * t - y - (shape === 2 ? u : shape === 3 ? 1 - u : shape === 4 ? w : shape === 5 ? 1 - w : 0);
    };
    return Math.min(over(t0), over(t1)) < 0.14;
  }

  /** Premier bloc touché par un rayon (parcours de grille). n = face touchée. `water` vise aussi les sources d'eau. */
  raycast(o: Vec, d: Vec, max: number, water = false): { x: number; y: number; z: number; id: number; nx: number; ny: number; nz: number; t: number } | null {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z), nx = 0, ny = 0, nz = 0, t = 0;
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const dx = Math.abs(1 / d.x), dy = Math.abs(1 / d.y), dz = Math.abs(1 / d.z);
    let tx = sx ? (sx > 0 ? x + 1 - o.x : o.x - x) * dx : Infinity;
    let ty = sy ? (sy > 0 ? y + 1 - o.y : o.y - y) * dy : Infinity;
    let tz = sz ? (sz > 0 ? z + 1 - o.z : o.z - z) * dz : Infinity;
    while (t <= max) {
      const id = this.get(x, y, z);
      if (IS_SOLID[id] || (water && id === WATER)) return { x, y, z, id, nx, ny, nz, t };
      // Un rail est tout plat : le rayon doit passer près de sa surface.
      if (IS_RAIL[id] && this.nearRail(o, d, id - RAIL, x, y, z, t, Math.min(tx, ty, tz))) return { x, y, z, id, nx, ny, nz, t };
      nx = ny = nz = 0;
      if (tx <= ty && tx <= tz) { t = tx; tx += dx; x += sx; nx = -sx; }
      else if (ty <= tz) { t = ty; ty += dy; y += sy; ny = -sy; }
      else { t = tz; tz += dz; z += sz; nz = -sz; }
    }
    return null;
  }
}
export interface Vec { x: number; y: number; z: number }
