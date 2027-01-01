import { AIR, BARRIER, CHAIR, PAINTING, PAINTINGS, SHELF, SOFA, SOFAS, BED, BEDS, BEDROCK, BLOCKS, BRIDGE, BUTTON, DOOR, FENCE, FLOW, GARLAND, GATE, GLASS, HEARTH, IS_FREE, IS_ITEM, IS_RAIL, IS_SHAPED, IS_WATER, itemOf, LADDER, LEVER, MATERIALS, SIGN, SIGNAL, SLAB, STAIRS, SWITCH, TORCH, TRAPDOOR, WATER } from './blocks';
import { WIRED } from './objects';
import { isJunction, isSwitch, railKind, routesOf, SHAPES } from './rails';
import { H, idx } from './terrain';
import { chunkKey, mod, type SavedSign, type Vec, type World } from './world';

/** Formes, transformations et morceaux de monde pour les outils « Construire ». Rien ici ne modifie le monde. */
export interface Cell extends Vec { id: number }
/** Construction copiée ou enregistrée : dimensions, puis x, y, z, bloc à la suite. */
export interface Clip { name: string; w: number; h: number; d: number; cells: number[]; notes: SavedSign[]; /** Étages enterrés : cette rangée-là se pose sur le sol. */ base?: number }
/** Au-delà, on demande une zone plus petite. */
export const MOST = 24_000, LONG = 96;

class Set3 {
  readonly map = new Map<string, Cell>();
  put(x: number, y: number, z: number, id: number): void { if (y > 0 && y < H) this.map.set(`${x},${y},${z}`, { x, y, z, id }); }
  get list(): Cell[] { return [...this.map.values()]; }
}
export type Fill = 'plein' | 'creux' | 'murs';

// ---- Formes ----
export function line(a: Vec, b: Vec, id: number): Cell[] {
  const s = new Set3(), n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z), 1);
  for (let i = 0; i <= n; i++) s.put(Math.round(a.x + ((b.x - a.x) * i) / n), Math.round(a.y + ((b.y - a.y) * i) / n), Math.round(a.z + ((b.z - a.z) * i) / n), id);
  return s.list;
}
/** Mur debout entre deux points ; en biais, il n'a pas de trou dans les angles. */
export function wall(a: Vec, b: Vec, h: number, id: number): Cell[] {
  const s = new Set3(), nx = Math.abs(b.x - a.x), nz = Math.abs(b.z - a.z), sx = Math.sign(b.x - a.x), sz = Math.sign(b.z - a.z);
  const col = (x: number, z: number) => { for (let k = 0; k < h; k++) s.put(x, a.y + k, z, id); };
  let x = a.x, z = a.z;
  col(x, z);
  for (let i = 0, j = 0; i < nx || j < nz;) { if ((i + 0.5) * nz < (j + 0.5) * nx) { x += sx; i++; } else { z += sz; j++; } col(x, z); }
  return s.list;
}
const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
/** Pavé : `h` compte depuis le premier point. */
export function cuboid(a: Vec, b: Vec, h: number, id: number, fill: Fill = 'plein'): Cell[] {
  const s = new Set3(), [x0, x1] = span(a.x, b.x), [z0, z1] = span(a.z, b.z), y0 = a.y, y1 = a.y + h - 1;
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const side = x === x0 || x === x1 || z === z0 || z === z1;
    if (fill === 'plein' || side || (fill === 'creux' && (y === y0 || y === y1))) s.put(x, y, z, id);
  }
  return s.list;
}
const radius = (a: Vec, b: Vec) => Math.round(Math.hypot(b.x - a.x, b.z - a.z));
/** Rond (h = 1) ou tour autour du premier point. */
export function cylinder(a: Vec, b: Vec, h: number, id: number, full: boolean): Cell[] {
  const s = new Set3(), r = radius(a, b), inside = (x: number, z: number) => Math.hypot(x, z) <= r + 0.35;
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
    if (!inside(x, z) || !(full || !inside(x + 1, z) || !inside(x - 1, z) || !inside(x, z + 1) || !inside(x, z - 1))) continue;
    for (let k = 0; k < h; k++) s.put(a.x + x, a.y + k, a.z + z, id);
  }
  return s.list;
}
export function dome(a: Vec, b: Vec, id: number, full: boolean): Cell[] {
  const s = new Set3(), r = radius(a, b), inside = (x: number, y: number, z: number) => Math.hypot(x, y, z) <= r + 0.35;
  for (let y = 0; y <= r; y++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++)
    if (inside(x, y, z) && (full || [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].some(([i, j, k]) => !inside(x + i, y + j, z + k)))) s.put(a.x + x, a.y + y, a.z + z, id);
  return s.list;
}
/** Matière du toit : celle du bloc tenu si elle existe en escalier, sinon des planches. */
export const roofMatter = (held: number): number => { const s = held >= STAIRS && held < SLAB ? (held - STAIRS) >> 3 : held >= SLAB && held < FENCE ? (held - SLAB) >> 1 : MATERIALS.indexOf(held); return Math.max(0, s); };
/** Toit d'escaliers, à deux pentes avec ses pignons, ou à quatre pentes. */
export function roof(a: Vec, b: Vec, held: number, four: boolean): Cell[] {
  const s = new Set3(), m = roofMatter(held), up = STAIRS + 8 * m, slab = SLAB + 2 * m, [x0, x1] = span(a.x, b.x), [z0, z1] = span(a.z, b.z);
  // Le faîtage suit le grand côté.
  const along = x1 - x0 >= z1 - z0, wide = along ? z1 - z0 : x1 - x0;
  for (let i = 0; i <= wide / 2; i++) {
    const y = a.y + i, X0 = along && !four ? x0 : x0 + i, X1 = along && !four ? x1 : x1 - i, Z0 = !along && !four ? z0 : z0 + i, Z1 = !along && !four ? z1 : z1 - i;
    const top = along ? Z0 === Z1 : X0 === X1;
    for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
      const w = x === X0, e = x === X1, n = z === Z0, o = z === Z1;
      if (top) s.put(x, y, z, slab);
      else if (four ? n : along && n) s.put(x, y, z, up + 2);
      else if (four ? o : along && o) s.put(x, y, z, up + 3);
      else if (four ? w : !along && w) s.put(x, y, z, up);
      else if (four ? e : !along && e) s.put(x, y, z, up + 1);
      else if (!four && (along ? w || e : n || o)) s.put(x, y, z, MATERIALS[m]);
    }
  }
  return s.list;
}

// ---- Modifier ----
/** Peut-on remplir une forme avec ce bloc ? Les objets qui se posent d'une certaine façon n'en font pas partie. */
export const fills = (id: number): boolean => id !== AIR && !IS_ITEM[id] && !IS_RAIL[id] && (!IS_SHAPED[id] || id === FENCE || (id >= SLAB && id < FENCE)) && (BLOCKS[id].item === undefined || IS_SHAPED[id] === 1);
/** Bloc `id` refait dans la matière tenue ; -1 si ça n'a pas de sens. Un escalier reste tourné pareil. */
export function remade(id: number, held: number): number {
  if (id >= STAIRS && id < SLAB && held >= STAIRS && held < SLAB) return held + ((id - STAIRS) & 7);
  if (id >= SLAB && id < FENCE && held >= SLAB && held < FENCE) return held + ((id - SLAB) & 1);
  return fills(held) ? held : -1;
}
/** Tous les blocs de la même sorte qui se touchent, à partir de celui-ci. */
export function touching(w: World, from: Vec, most = 6000): Vec[] {
  const kind = itemOf(w.get(from.x, from.y, from.z)), out: Vec[] = [{ x: from.x, y: from.y, z: from.z }], seen = new Set([`${from.x},${from.y},${from.z}`]);
  for (let i = 0; i < out.length && out.length < most; i++) for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const p = { x: out[i].x + a, y: out[i].y + b, z: out[i].z + c }, k = `${p.x},${p.y},${p.z}`;
    if (seen.has(k) || Math.abs(p.x - from.x) > 48 || Math.abs(p.z - from.z) > 48) continue;
    seen.add(k);
    if (itemOf(w.get(p.x, p.y, p.z)) === kind) out.push(p);
  }
  return out;
}
/** Aplanit au niveau du premier bloc touché : enlève ce qui dépasse, bouche les creux avec le même bloc. */
export function level(w: World, a: Vec, b: Vec): Cell[] {
  const s = new Set3(), [x0, x1] = span(a.x, b.x), [z0, z1] = span(a.z, b.z), top = w.get(a.x, a.y, a.z), id = fills(top) && top !== WATER ? top : 2, under = id === 1 ? 2 : id;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    let y = H - 1;
    while (y > a.y && w.get(x, y, z) === AIR) y--;
    for (; y > a.y; y--) if (w.get(x, y, z) !== AIR) s.put(x, y, z, AIR);
    const hole = IS_FREE[w.get(x, a.y, z)];
    if (w.get(x, a.y, z) !== id) s.put(x, a.y, z, id);
    // Un tunnel sous un sol déjà plein n'est pas un creux : on n'y touche pas.
    if (hole) for (let k = a.y - 1; k > 0 && k > a.y - 24 && IS_FREE[w.get(x, k, z)]; k--) s.put(x, k, z, under);
  }
  return s.list;
}

/** Au-delà, un trou se comble en plusieurs fois : tout doit tenir dans un seul coup à annuler. */
export const MOST_FILL = 60_000;
/**
 * Cases vidées par les joueurs, à remettre comme dans le terrain d'origine. Un seul point : le trou qui touche cette case.
 * Deux points : les trous ouverts vers le haut entre ces deux coins. Ce qui est construit n'est jamais remplacé, et une voie garde son passage.
 */
export function hollow(w: World, a: Vec, b?: Vec): Cell[] {
  const born = new Map<number, Uint16Array | null>(), out: Cell[] = [], seen = new Set<number>(), [x0, x1] = b ? span(a.x, b.x) : [a.x - LONG, a.x + LONG], [z0, z1] = b ? span(a.z, b.z) : [a.z - LONG, a.z + LONG];
  const free = (id: number) => id === AIR || (id >= FLOW && id < FLOW + 7), W = x1 - x0 + 1, D = z1 - z0 + 1;
  const rails = (x: number, y: number, z: number) => { for (let k = 0; k <= 3; k++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (IS_RAIL[w.get(x + i, y - k, z + j)]) return true; return false; };
  /** Bloc d'origine qui manque ici, ou AIR s'il ne manque rien. */
  const lost = (x: number, y: number, z: number): number => {
    if (y < 1 || y >= H || x < x0 || x > x1 || z < z0 || z > z1) return AIR;
    const key = chunkKey(x >> 4, z >> 4), i = idx(mod(x), y, mod(z)), e = w.edits.get(key);
    if (!e?.has(i) || !w.chunks.has(key) || !free(w.get(x, y, z))) return AIR;
    let d = born.get(key);
    if (!d) born.set(key, (d = w.terrain.generate(x >> 4, z >> 4)));
    return d[i] !== AIR && !rails(x, y, z) ? d[i] : AIR;
  };
  const add = (x: number, y: number, z: number): void => {
    const k = ((x - x0) * D + z - z0) * H + y;
    if (x < x0 || x > x1 || z < z0 || z > z1 || seen.has(k) || seen.size > MOST_FILL * 8) return;
    seen.add(k);
    const id = lost(x, y, z);
    if (id !== AIR && out.length < MOST_FILL) out.push({ x, y, z, id });
  };
  if (b) for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
    // On descend depuis le ciel jusqu'à la première case occupée.
    for (let y = H - 1; y > 0 && free(w.get(x0 + i, y, z0 + j)); y--) if (lost(x0 + i, y, z0 + j) !== AIR) { add(x0 + i, y, z0 + j); break; }
  } else {
    // Le doigt touche souvent le bord, juste à côté du trou.
    let best = Infinity, at: Vec | null = null;
    for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) for (let z = -4; z <= 4; z++) { const d = x * x + y * y + z * z; if (d < best && lost(a.x + x, a.y + y, a.z + z) !== AIR) { best = d; at = { x: a.x + x, y: a.y + y, z: a.z + z }; } }
    if (at) add(at.x, at.y, at.z);
  }
  for (let i = 0; i < out.length; i++) { const { x, y, z } = out[i]; for (let q = 0; q < 27; q++) add(x + (q % 3) - 1, y + (Math.floor(q / 3) % 3) - 1, z + Math.floor(q / 9) - 1); }
  return out;
}

/**
 * Assèche. Sans `b`, toute l'eau reliée à celle touchée ; avec `b`, seulement entre les deux coins : une paroi de verre retient alors l'eau d'à côté.
 * null si l'eau est trop étendue, ou va plus loin que ce qui est chargé.
 */
export function drain(w: World, a: Vec, b?: Vec): Cell[] | null {
  const [x0, x1] = b ? span(a.x, b.x) : [a.x - LONG, a.x + LONG], [z0, z1] = b ? span(a.z, b.z) : [a.z - LONG, a.z + LONG], out: Cell[] = [], seen = new Set<number>();
  const add = (x: number, y: number, z: number): void => {
    const k = ((x - x0) * (z1 - z0 + 1) + z - z0) * H + y;
    if (x < x0 || x > x1 || z < z0 || z > z1 || y < 1 || y >= H || seen.has(k) || !IS_WATER[w.get(x, y, z)]) return;
    seen.add(k); out.push({ x, y, z, id: AIR });
  };
  if (b) { const [y0, y1] = span(a.y, b.y); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0 - 1; y <= y1 + 1; y++) add(x, y, z); }
  // Le doigt touche souvent le bord.
  else for (let r = 0; r <= 2 && !out.length; r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) add(a.x + x, a.y + y, a.z + z);
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    add(c.x, c.y + 1, c.z); add(c.x, c.y - 1, c.z);
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + u, z = c.z + v;
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) { if (!b && !w.chunks.has(chunkKey(x >> 4, z >> 4))) return null; add(x, c.y, z); }
      else if (!b) { if (IS_WATER[w.get(x, c.y, z)]) return null; } else if (IS_WATER[w.get(x, c.y, z)]) c.id = GLASS;
    }
    if (out.length > MOST_FILL) return null;
  }
  return out;
}

// ---- Tourner et retourner ----
/** `m` : nouvelle direction de chacune des quatre. `flip` : la droite devient la gauche. */
export interface Turn { m: readonly number[]; flip: boolean }
export const QUARTER: Turn = { m: [2, 3, 1, 0], flip: false }, FLIP_X: Turn = { m: [1, 0, 2, 3], flip: true }, FLIP_Z: Turn = { m: [0, 1, 3, 2], flip: true };
/** Objets dont les deux premiers bits sont une direction. */
const FACED: [from: number, n: number][] = [[STAIRS, 32], [GATE, 8], [DOOR, 32], [TRAPDOOR, 16], [LADDER, 4], [BED, 8 * BEDS.length], [SIGN, 8], [HEARTH, 8], [GARLAND, 4], [LEVER, 16], [SIGNAL, 8], [BRIDGE, 24], [BARRIER, 16], [SWITCH, 16], [CHAIR, 4], [SOFA, 4 * SOFAS.length], [SHELF, 4], [PAINTING, 4 * PAINTINGS]];
export function turnId(id: number, t: Turn): number {
  if (id >= TORCH && id < TORCH + 10) { const s = id - TORCH, k = s % 5; return k ? id - k + 1 + t.m[k - 1] : id; }
  if (id >= BUTTON && id < BUTTON + 10) { const s = id - BUTTON, k = s % 5; return k ? id - k + 1 + t.m[k - 1] : id; }
  if (IS_RAIL[id] && !isJunction(id)) {
    const [a, b] = SHAPES[routesOf(id)[0]], ends = [a, b].map(e => ({ d: t.m[e.d], up: e.up }));
    return railKind(id) + SHAPES.findIndex(q => ends.every(e => q.some(o => o.d === e.d && o.up === e.up)));
  }
  for (const [from, n] of FACED) if (id >= from && id < from + n) {
    const s = id - from, out = (s & ~3) | t.m[s & 3];
    return from + (t.flip && from === DOOR ? out ^ 16 : t.flip && isSwitch(id) ? out ^ 4 : out);
  }
  return id;
}
/** Câbles d'une commande, dont les positions sont relatives. */
const turnNote = (text: string, fn: (x: number, z: number) => [number, number]): string => (text[0] !== WIRED ? text : WIRED + text.slice(1).split(';').filter(Boolean).map(s => { const [x, y, z] = s.split(',').map(Number), [a, c] = fn(x, z); return `${a},${y},${c};`; }).join(''));
function changed(c: Clip, w: number, d: number, t: Turn, at: (x: number, z: number) => [number, number], rel: (x: number, z: number) => [number, number]): Clip {
  const cells: number[] = [];
  for (let i = 0; i < c.cells.length; i += 4) { const [x, z] = at(c.cells[i], c.cells[i + 2]); cells.push(x, c.cells[i + 1], z, turnId(c.cells[i + 3], t)); }
  return { ...c, w, d, cells, notes: c.notes.map(([x, y, z, text]) => { const [a, b] = at(x, z); return [a, y, b, turnNote(text, rel)]; }) };
}
export const rotated = (c: Clip): Clip => changed(c, c.d, c.w, QUARTER, (x, z) => [c.d - 1 - z, x], (x, z) => [-z, x]);
export const mirrored = (c: Clip): Clip => changed(c, c.w, c.d, FLIP_X, (x, z) => [c.w - 1 - x, z], (x, z) => [-x, z]);

// ---- Copier et coller ----
/** Copie une zone. `air` : garder aussi le vide. */
export function copy(w: World, a: Vec, b: Vec, h: number): Clip {
  const [x0, x1] = span(a.x, b.x), [z0, z1] = span(a.z, b.z), cells: number[] = [], notes: SavedSign[] = [], inside = (x: number, y: number, z: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && y >= a.y && y < a.y + h;
  for (let y = a.y; y < a.y + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    let id = w.get(x, y, z);
    if (id >= FLOW && id < FLOW + 7) id = AIR;
    if (id === BEDROCK) continue;
    cells.push(x - x0, y - a.y, z - z0, id);
    let text = w.signs.get(`${x},${y},${z}`)?.[3];
    // Un câble qui sort de la zone copiée n'est pas gardé.
    if (text?.[0] === WIRED) { const kept = text.slice(1).split(';').filter(s => { const [i, j, k] = s.split(',').map(Number); return s && inside(x + i, y + j, z + k); }); text = kept.length ? WIRED + kept.map(s => s + ';').join('') : undefined; }
    if (text) notes.push([x - x0, y - a.y, z - z0, text]);
  }
  return { name: '', w: x1 - x0 + 1, h, d: z1 - z0 + 1, cells, notes };
}
export function placed(c: Clip, at: Vec, air: boolean): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < c.cells.length; i += 4) { const y = at.y + c.cells[i + 1], id = c.cells[i + 3]; if ((id !== AIR || air) && y > 0 && y < H && BLOCKS[id]) out.push({ x: at.x + c.cells[i], y, z: at.z + c.cells[i + 2], id }); }
  return out;
}
/** Ordre de pose : on enlève d'abord, puis les blocs qui portent, puis ce qui s'y accroche. */
export function ordered(list: Cell[]): Cell[] {
  const rank = (c: Cell) => (c.id === AIR ? 0 : IS_SHAPED[c.id] || IS_RAIL[c.id] || c.id === WATER ? 2 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b) || (rank(a) ? a.y - b.y : b.y - a.y));
}

// ---- Miroir ----
export interface Mirror { axis: 'x' | 'z'; at: number }
export const reflect = (p: Cell, m: Mirror): Cell => (m.axis === 'x' ? { x: 2 * m.at - p.x, y: p.y, z: p.z, id: turnId(p.id, FLIP_X) } : { x: p.x, y: p.y, z: 2 * m.at - p.z, id: turnId(p.id, FLIP_Z) });
