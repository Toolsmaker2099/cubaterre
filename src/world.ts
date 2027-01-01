import { AIR, BEDROCK, BLOCKS, CASTS_SHADE, DIM, GLOWS, IS_ITEM, IS_RAIL, IS_SHAPED, IS_SOLID, IS_WATER, TINT, WATER } from './blocks';
import { History } from './history';
import { DX, DZ, isSwitch, routesOf, signalBoxes } from './rails';
import { BEYOND } from './rules';
import { keepsNote, tidy } from './objects';
import { aimParts, solidParts, type Part } from './shapes';
import { CS, H, idx, Terrain, type Kind } from './terrain';

/** Une modification de bloc. C'est l'unité qui sera échangée sur le réseau quand le multijoueur arrivera. */
export interface BlockEdit { x: number; y: number; z: number; id: number }
export type EditOrigin = 'local' | 'remote';
export type EditListener = (edit: BlockEdit, before: number, origin: EditOrigin) => void;

export interface Chunk {
  cx: number; cz: number; data: Uint16Array;
  /** Pour chaque colonne : hauteur au-dessus de laquelle le ciel est visible. */
  top: Uint8Array;
  /** Blocs qui éclairent. */
  lamps: Lamp[];
}
/** Milieu du bloc en coordonnées du monde, couleur (TINTS), affaiblissement (DIM), identifiant. */
export type Lamp = [x: number, y: number, z: number, tint: number, dim: number, id: number];
/** Texte d'un panneau, tel qu'il est sauvegardé. */
export type SavedSign = [x: number, y: number, z: number, text: string];
export type SignListener = (x: number, y: number, z: number, text: string, origin: EditOrigin) => void;
export const chunkKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
export const mod = (n: number) => n & (CS - 1);
export const toChunk = (n: number) => Math.floor(n) >> 4;

export class World {
  readonly terrain: Terrain;
  readonly chunks = new Map<number, Chunk>();
  /** Ce que les joueurs ont changé par rapport au relief d'origine : seule partie à sauvegarder. */
  readonly edits: Map<number, Map<number, number>>;
  /** Textes des panneaux, par « x,y,z ». Passer par write() pour les changer. */
  readonly signs = new Map<string, SavedSign>();
  /** Coups du joueur, pour annuler et rétablir. */
  readonly history = new History(this);
  /** À plusieurs : dit si le joueur a le droit de faire ce changement. */
  guard: ((edit: BlockEdit, before: number) => boolean) | null = null;
  /** Ce qui change en ce moment se fait tout seul (une plante pousse, une mèche brûle) : le sac ne compte pas. */
  free = false;
  freely<T>(fn: () => T): T { const was = this.free; this.free = true; try { return fn(); } finally { this.free = was; } }
  private listeners: EditListener[] = [];
  private writers: SignListener[] = [];
  private loaders: ((c: Chunk) => void)[] = [];

  constructor(readonly seed: number, edits = new Map<number, Map<number, number>>(), kind?: Kind) { this.terrain = new Terrain(seed, kind); this.edits = edits; }

  onEdit(fn: EditListener): void { this.listeners.push(fn); }
  onWrite(fn: SignListener): void { this.writers.push(fn); }
  onLoad(fn: (c: Chunk) => void): void { this.loaders.push(fn); }

  /**
   * SEUL point d'entrée pour modifier un bloc. Affichage et sauvegarde sont prévenus d'ici.
   * party.ts envoie aux autres joueurs les modifications « local » et applique les leurs en « remote », même loin d'ici.
   */
  apply(edit: BlockEdit, origin: EditOrigin = 'local'): boolean {
    const { x, y, z, id } = edit;
    if (y < 1 || y >= H || !BLOCKS[id] || IS_ITEM[id]) return false;
    const key = chunkKey(x >> 4, z >> 4), i = idx(mod(x), y, mod(z)), far = origin === 'remote' && !this.chunks.has(key);
    const before = far ? this.edits.get(key)?.get(i) ?? AIR : this.get(x, y, z);
    if ((far ? this.edits.get(key)?.get(i) : before) === id || before === BEDROCK) return false;
    if (origin === 'local' && this.guard && !this.guard(edit, before)) return false;
    let m = this.edits.get(key);
    if (!m) this.edits.set(key, (m = new Map()));
    m.set(i, id);
    const c = this.chunks.get(key);
    if (c) { c.data[i] = id; this.column(c, i % (CS * CS)); if (GLOWS[id] || GLOWS[before]) this.lamps(c); }
    if (origin === 'local') this.history.record(x, y, z, before, id); else this.history.release(x, y, z);
    const at = `${x},${y},${z}`, text = keepsNote(before) && !keepsNote(id) ? this.signs.get(at)?.[3] : undefined;
    if (text) {
      this.signs.delete(at);
      // Annuler remet le panneau, puis son texte.
      if (origin === 'local') this.history.also({ undo: () => this.write(x, y, z, text), redo: () => undefined });
    }
    for (const fn of this.listeners) fn(edit, before, origin);
    return true;
  }
  /** Seul point d'entrée pour le texte d'un panneau, comme apply() pour les blocs. */
  write(x: number, y: number, z: number, text: string, origin: EditOrigin = 'local'): void {
    const t = tidy(text), key = `${x},${y},${z}`;
    // Une note hors du monde (animal, météo) ne tient à aucun bloc.
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4)), id = c || y >= H ? this.get(x, y, z) : this.edits.get(chunkKey(x >> 4, z >> 4))?.get(idx(mod(x), y, mod(z))) ?? AIR;
    if ((y < BEYOND && !keepsNote(id)) || (this.signs.get(key)?.[3] ?? '') === t) return;
    const was = this.signs.get(key)?.[3] ?? '';
    if (t) this.signs.set(key, [x, y, z, t]); else this.signs.delete(key);
    if (origin === 'local') this.history.also({ undo: () => this.write(x, y, z, was), redo: () => this.write(x, y, z, t) });
    for (const fn of this.writers) fn(x, y, z, t, origin);
  }
  /** Reprend les textes d'une sauvegarde. */
  loadSigns(list: SavedSign[] | undefined): void {
    for (const q of Array.isArray(list) ? list : []) if (Array.isArray(q) && typeof q[3] === 'string' && q.slice(0, 3).every(Number.isInteger)) this.signs.set(`${q[0]},${q[1]},${q[2]}`, [q[0], q[1], q[2], tidy(q[3])]);
  }
  saveSigns(): SavedSign[] { return [...this.signs.values()]; }

  /** Bloc de cette case, même si son morceau n'est pas chargé : dans ce cas, seuls les changements des joueurs sont connus. */
  peek(x: number, y: number, z: number): number { const k = chunkKey(x >> 4, z >> 4); return this.chunks.has(k) ? this.get(x, y, z) : this.edits.get(k)?.get(idx(mod(x), y, mod(z))) ?? AIR; }
  /** Bloc du terrain d'origine, avant tout changement. */
  original(x: number, y: number, z: number): number {
    const key = chunkKey(x >> 4, z >> 4);
    if (this.fresh?.key !== key) this.fresh = { key, data: this.terrain.generate(x >> 4, z >> 4) };
    return this.fresh.data[idx(mod(x), y, mod(z))];
  }
  private fresh: { key: number; data: Uint16Array } | null = null;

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

  /** Voisin d'une case : 0 à 3 comme les rails, 4 au-dessus, 5 en dessous. */
  near(x: number, y: number, z: number): (d: number) => number {
    return d => (d < 4 ? this.get(x + DX[d], y, z + DZ[d]) : this.get(x, d === 4 ? y + 1 : y - 1, z));
  }
  /** Passe en revue les boîtes solides qui touchent ce volume (bornes en coordonnées du monde) ; `fn` renvoie vrai pour arrêter. */
  private collide(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (bottom: number, top: number) => boolean): boolean {
    // Une barrière dépasse de sa case : on regarde aussi la rangée du dessous.
    for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
      if (!this.solid(x, y, z)) continue;
      const id = this.get(x, y, z);
      if (!IS_SHAPED[id]) { if (y + 1 >= y0 && fn(y, y + 1)) return true; continue; }
      for (const { b } of solidParts(id, this.near(x, y, z)))
        if (x + b[0] / 16 <= x1 && x + b[3] / 16 >= x0 && z + b[2] / 16 <= z1 && z + b[5] / 16 >= z0 && y + b[1] / 16 <= y1 && y + b[4] / 16 >= y0 && fn(y + b[1] / 16, y + b[4] / 16)) return true;
    }
    return false;
  }
  /** Ce volume touche-t-il quelque chose de solide ? */
  blocked(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean { return this.collide(x0, y0, z0, x1, y1, z1, () => true); }
  /** Hauteur du sol le plus haut sous `y`, au plus `depth` plus bas, ou null. */
  floorUnder(x0: number, z0: number, x1: number, z1: number, y: number, depth: number): number | null {
    let best: number | null = null;
    this.collide(x0, y - depth, z0, x1, y, z1, (_, top) => { if (top <= y && (best === null || top > best)) best = top; return false; });
    return best;
  }

  ensure(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      const data = this.terrain.generate(cx, cz);
      this.edits.get(key)?.forEach((id, i) => { data[i] = BLOCKS[id] ? id : AIR; /* bloc d'une version plus récente du jeu : gardé dans la sauvegarde */ });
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
    // Les lumières ne viennent que des joueurs : inutile de parcourir tout le morceau.
    this.edits.get(chunkKey(c.cx, c.cz))?.forEach((id, i) => {
      if (GLOWS[id]) c.lamps.push([c.cx * CS + (i % CS) + 0.5, Math.floor(i / (CS * CS)) + 0.5, c.cz * CS + (Math.floor(i / CS) % CS) + 0.5, TINT[id], DIM[id], id]);
    });
  }

  private nearRail(o: Vec, d: Vec, shape: number, x: number, y: number, z: number, t0: number, t1: number): boolean {
    const over = (t: number) => {
      const u = o.x + d.x * t - x, w = o.z + d.z * t - z;
      return o.y + d.y * t - y - (shape === 2 ? u : shape === 3 ? 1 - u : shape === 4 ? w : shape === 5 ? 1 - w : 0);
    };
    return Math.min(over(t0), over(t1)) < 0.14;
  }

  /** Premier bloc touché par un rayon (parcours de grille). n = face touchée. `water` vise aussi les sources d'eau. h = hauteur du point touché dans la case. */
  raycast(o: Vec, d: Vec, max: number, water: boolean | 'toute' = false): { x: number; y: number; z: number; id: number; nx: number; ny: number; nz: number; t: number; h: number } | null {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z), nx = 0, ny = 0, nz = 0, t = 0;
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const dx = Math.abs(1 / d.x), dy = Math.abs(1 / d.y), dz = Math.abs(1 / d.z);
    let tx = sx ? (sx > 0 ? x + 1 - o.x : o.x - x) * dx : Infinity;
    let ty = sy ? (sy > 0 ? y + 1 - o.y : o.y - y) * dy : Infinity;
    let tz = sz ? (sz > 0 ? z + 1 - o.z : o.z - z) * dz : Infinity;
    while (t <= max) {
      const id = this.get(x, y, z);
      if (IS_SHAPED[id]) {
        const hit = hitParts(aimParts(id, this.near(x, y, z)), o, d, x, y, z);
        if (hit && hit.t <= max) return { x, y, z, id, ...hit, h: o.y + d.y * hit.t - y };
      } else if (IS_SOLID[id] || (water && id === WATER) || (water === 'toute' && IS_WATER[id])) return { x, y, z, id, nx, ny, nz, t, h: o.y + d.y * t - y };
      // Un rail est tout plat : le rayon doit passer près de sa surface.
      if (IS_RAIL[id] && this.nearRail(o, d, routesOf(id)[0], x, y, z, t, Math.min(tx, ty, tz))) return { x, y, z, id, nx, ny, nz, t, h: 0 };
      // La lanterne d'un aiguillage est dans la case du dessus : la viser, c'est viser l'aiguillage.
      const under = id === AIR ? this.get(x, y - 1, z) : AIR;
      if (isSwitch(under)) {
        const hit = hitParts(signalBoxes(under).map(b => ({ b })), o, d, x, y - 1, z);
        if (hit && hit.t <= max) return { x, y: y - 1, z, id: under, ...hit, h: 1 };
      }
      nx = ny = nz = 0;
      if (tx <= ty && tx <= tz) { t = tx; tx += dx; x += sx; nx = -sx; }
      else if (ty <= tz) { t = ty; ty += dy; y += sy; ny = -sy; }
      else { t = tz; tz += dz; z += sz; nz = -sz; }
    }
    return null;
  }
}
/** Première boîte traversée par le rayon. Une boîte qui contient l'œil est ignorée. */
function hitParts(parts: readonly Part[], o: Vec, d: Vec, x: number, y: number, z: number): { t: number; nx: number; ny: number; nz: number } | null {
  let best: { t: number; nx: number; ny: number; nz: number } | null = null;
  const from = [o.x - x, o.y - y, o.z - z], dir = [d.x, d.y, d.z];
  for (const { b } of parts) {
    let t0 = -Infinity, t1 = Infinity, axis = 0;
    for (let a = 0; a < 3; a++) {
      const lo = b[a] / 16, hi = b[a + 3] / 16;
      if (!dir[a]) { if (from[a] < lo || from[a] > hi) t1 = -Infinity; continue; }
      const p = (lo - from[a]) / dir[a], q = (hi - from[a]) / dir[a];
      if (Math.min(p, q) > t0) { t0 = Math.min(p, q); axis = a; }
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 < 0 || t0 > t1 || (best && best.t <= t0)) continue;
    const n = [0, 0, 0]; n[axis] = -Math.sign(dir[axis]);
    best = { t: t0, nx: n[0], ny: n[1], nz: n[2] };
  }
  return best;
}
export interface Vec { x: number; y: number; z: number }
