import { AIR, BLOCKS, DOOR, FENCE, GATE, IS_FLOOR, IS_OPAQUE, IS_SHAPED, LADDER, MATERIALS, SLAB, STAIRS, T, TRAPDOOR } from './blocks';
import { DX, DZ } from './rails';
import type { World } from './world';

/**
 * Formes des blocs qui ne remplissent pas leur case. Tout part d'une liste de boîtes, en seizièmes de case :
 * le dessin (mesher.ts), l'icône, l'objet en main, les collisions, la visée et le contour s'en servent.
 * Pour un nouvel objet : ses identifiants et son nom dans blocks.ts (`shaped`), puis une ligne dans `register` ci-dessous.
 */
export interface Part {
  /** x0, y0, z0, x1, y1, z1. */
  b: readonly [number, number, number, number, number, number];
  /** Couche de texture ; par défaut celle du bloc. */
  tex?: number;
  /** 1 = toujours en pleine lumière (ampoule, braise), 2 = flamme animée. */
  glow?: 1 | 2;
  /** Étire l'image entière sur la face, au lieu de suivre la grille. */
  fit?: boolean;
}
/** Bloc voisin : 0 = +x, 1 = -x, 2 = +z, 3 = -z, 4 = au-dessus, 5 = en dessous. */
export type Near = (d: number) => number;
export interface Shape { draw(near: Near): readonly Part[]; /** Collisions, si elles diffèrent du dessin. */ solid?(near: Near): readonly Part[]; /** Visée et contour. */ aim?(near: Near): readonly Part[] }

const SHAPES: Shape[] = [];
/** Une seule épaisseur : la face n'existe pas sur la tranche. `a` = axe de la normale. */
export const isFlat = (b: Part['b'], a: number) => [0, 1, 2].some(e => e !== a && b[e] === b[e + 3]);
const FULL: readonly Part[] = [{ b: [0, 0, 0, 16, 16, 16] }];
const NONE: readonly Part[] = [];
export const drawParts = (id: number, near: Near): readonly Part[] => SHAPES[id]?.draw(near) ?? FULL;
export const solidParts = (id: number, near: Near): readonly Part[] => (!BLOCKS[id].solid ? NONE : SHAPES[id] ? (SHAPES[id].solid ?? SHAPES[id].draw)(near) : FULL);
export const aimParts = (id: number, near: Near): readonly Part[] => (SHAPES[id] ? (SHAPES[id].aim ?? SHAPES[id].draw)(near) : FULL);

export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tex?: number): Part => ({ b: [x0, y0, z0, x1, y1, z1], tex });
/** Tourne une forme dessinée vers +x pour qu'elle regarde vers `d`. */
export const turned = (parts: readonly Part[], d: number): Part[] => parts.map(p => {
  const [x0, y0, z0, x1, y1, z1] = p.b;
  return { ...p, b: d === 0 ? p.b : d === 1 ? [16 - x1, y0, 16 - z1, 16 - x0, y1, 16 - z0] : d === 2 ? [16 - z1, y0, x0, 16 - z0, y1, x1] : [z0, y0, 16 - x1, z1, y1, 16 - x0] };
});
/** Forme qui ne dépend pas des voisins : calculée une seule fois. */
export const fixed = (draw: readonly Part[], solid?: readonly Part[], aim?: readonly Part[]): Shape => ({ draw: () => draw, solid: solid && (() => solid), aim: aim && (() => aim) });
export const register = (id: number, s: Shape) => { SHAPES[id] = s; };

// ---- Escaliers : ils montent vers d, et forment un angle avec l'escalier de devant ou de derrière. ----
const isStairs = (id: number) => id >= STAIRS && id < SLAB;
const sideways = (a: number, b: number) => a >> 1 !== b >> 1;
/** Quart de case du côté des directions a et b (perpendiculaires). */
const quarter = (a: number, b: number, y: number): Part => {
  const x = DX[a] + DX[b], z = DZ[a] + DZ[b];
  return box(x > 0 ? 8 : 0, y, z > 0 ? 8 : 0, x > 0 ? 16 : 8, y + 8, z > 0 ? 16 : 8);
};
const STAIR_CACHE = new Map<number, Part[]>();
function stairs(state: number, near: Near): Part[] {
  const d = state & 3, top = state & 4;
  /** Orientation de l'escalier voisin s'il est dans le même sens (à l'endroit ou à l'envers), sinon -1. */
  const at = (e: number) => { const id = near(e), s = (id - STAIRS) & 7; return isStairs(id) && (s & 4) === top ? s & 3 : -1; };
  let kind = 0, e = 0;
  const front = at(d), back = at(d ^ 1);
  if (front >= 0 && sideways(front, d) && at(front ^ 1) !== d) { kind = 1; e = front; }
  else if (back >= 0 && sideways(back, d) && at(back) !== d) { kind = 2; e = back; }
  const key = state | (kind << 3) | (e << 5);
  let parts = STAIR_CACHE.get(key);
  if (!parts) {
    const y = top ? 0 : 8, half = turned([box(8, y, 0, 16, y + 8, 16)], d);
    parts = [box(0, 8 - y, 0, 16, 16 - y, 16), ...(kind === 1 ? [quarter(d, e, y)] : kind === 2 ? [...half, quarter(d ^ 1, e, y)] : half)];
    STAIR_CACHE.set(key, parts);
  }
  return parts;
}
for (let id = STAIRS; id < SLAB; id++) register(id, { draw: near => stairs((id - STAIRS) & 7, near) });
for (let id = SLAB; id < FENCE; id++) register(id, fixed([(id - SLAB) & 1 ? box(0, 8, 0, 16, 16, 16) : box(0, 0, 0, 16, 8, 16)]));

// ---- Barrière : un poteau, et deux lisses vers chaque voisin auquel elle se raccorde. ----
const joins = (id: number, d: number) => id === FENCE || IS_OPAQUE[id] === 1 || (id >= GATE && id < DOOR && sideways((id - GATE) & 3, d));
const fences = Array.from({ length: 16 }, (_, mask) => {
  const arms = [0, 1, 2, 3].filter(d => mask & (1 << d));
  return {
    draw: [box(6, 0, 6, 10, 16, 10), ...arms.flatMap(d => turned([box(10, 6, 7, 16, 9, 9), box(10, 12, 7, 16, 15, 9)], d))],
    // Trop haute pour être sautée.
    solid: [box(6, 0, 6, 10, 24, 10), ...arms.flatMap(d => turned([box(10, 0, 6, 16, 24, 10)], d))],
    aim: [box(6, 0, 6, 10, 16, 10), ...arms.flatMap(d => turned([box(10, 5, 6, 16, 16, 10)], d))],
  };
});
const fence = (near: Near) => fences[[0, 1, 2, 3].reduce((m, d) => m | (joins(near(d), d) ? 1 << d : 0), 0)];
register(FENCE, { draw: n => fence(n).draw, solid: n => fence(n).solid, aim: n => fence(n).aim });

// ---- Portillon : en travers de d ; ouvert, ses battants partent vers d. ----
const POSTS = [box(6.5, 4, 0, 9.5, 16, 2), box(6.5, 4, 14, 9.5, 16, 16)];
const SHUT = [...POSTS, box(7, 6, 2, 9, 9, 14), box(7, 12, 2, 9, 15, 14), box(7, 9, 6, 9, 12, 10)];
const OPEN = [...POSTS, ...[0, 14].flatMap(z => [box(9.5, 6, z, 16, 9, z + 2), box(9.5, 12, z, 16, 15, z + 2), box(13, 9, z, 16, 12, z + 2)])];
for (let i = 0; i < 8; i++) register(GATE + i, fixed(turned(i & 4 ? OPEN : SHUT, i & 3), turned([box(6, 0, 0, 10, 24, 16)], i & 3), turned([i & 4 ? box(6, 4, 0, 16, 16, 16) : box(6, 4, 0, 10, 16, 16)], i & 3)));

// ---- Porte : fermée, contre le bord d'où venait le joueur ; ouverte, contre le côté des gonds. ----
for (let i = 0; i < 32; i++) {
  const open = i & 4, top = i & 8, right = i & 16, flip = (p: Part): Part => (right ? { ...p, b: [p.b[0], p.b[1], 16 - p.b[5], p.b[3], p.b[4], 16 - p.b[2]] } : p);
  const panel = open ? box(0, 0, 1, 16, 16, 4) : box(1, 0, 0, 4, 16, 16);
  // La poignée est à cheval sur les deux moitiés, du côté opposé aux gonds.
  const y = top ? 0 : 14, knob = open ? box(12.5, y, 0, 14, y + 2, 5, T.railMetal) : box(0, y, 12.5, 5, y + 2, 14, T.railMetal);
  // Ouverte, elle gêne un peu moins qu'on ne la voit : on passe aussi en marchant pile au milieu.
  // La couche `door` contient les carreaux du haut ; le bas est en bois plein.
  register(DOOR + i, fixed(turned([flip(top ? panel : { ...panel, tex: T.trapdoor }), flip(knob)], i & 3), turned([flip(open ? box(0, 0, 1, 16, 16, 3) : panel)], i & 3), turned([flip(panel)], i & 3)));
}

// ---- Trappe et échelle : contre le côté d. ----
for (let i = 0; i < 16; i++) register(TRAPDOOR + i, fixed(turned([i & 8 ? box(13, 0, 0, 16, 16, 16) : i & 4 ? box(0, 13, 0, 16, 16, 16) : box(0, 0, 0, 16, 3, 16)], i & 3)));
const RUNGS = [box(13.5, 0, 2, 15.5, 16, 4), box(13.5, 0, 12, 15.5, 16, 14), ...[1.5, 5.5, 9.5, 13.5].map(y => box(14, y, 4, 15, y + 1.5, 12))];
for (let d = 0; d < 4; d++) register(LADDER + d, fixed(turned(RUNGS, d), NONE, turned([box(13, 0, 1, 16, 16, 15)], d)));

// ---- Icône et objet en main ----
const ALONE: Near = () => AIR, ROW: Near = d => (d < 2 ? FENCE : AIR);
/** Boîtes à montrer dans la barre et dans la main, dans l'orientation la plus lisible. */
const ITEMS = new Map<number, readonly Part[]>();
export const registerItem = (id: number, parts: readonly Part[]) => { ITEMS.set(id, parts); };
export function itemParts(id: number): readonly Part[] {
  if (!IS_SHAPED[id]) return FULL;
  if (ITEMS.has(id)) return ITEMS.get(id)!;
  if (isStairs(id)) return drawParts(id + 1, ALONE);
  if (id === FENCE) return drawParts(id, ROW);
  if (id === GATE) return drawParts(GATE + 3, ALONE);
  if (id === LADDER) return drawParts(LADDER + 3, ALONE);
  if (id === DOOR) return [...drawParts(DOOR + 2, ALONE), ...drawParts(DOOR + 10, ALONE).map(p => ({ ...p, b: [p.b[0], p.b[1] + 16, p.b[2], p.b[3], p.b[4] + 16, p.b[5]] as const }))];
  return drawParts(id, ALONE);
}

// ---- Pose, ouverture et chute ----
/** Direction du regard, parmi les quatre. */
export function facing(yaw: number): number {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.abs(s) > Math.abs(c) ? (s > 0 ? 1 : 0) : c > 0 ? 3 : 2;
}
export interface Target { x: number; y: number; z: number; id: number; nx: number; ny: number; nz: number; h: number }
export interface Placed { x: number; y: number; z: number; id: number }
export const isDoor = (id: number) => id >= DOOR && id < TRAPDOOR;
export const canOpen = (id: number) => id >= GATE && id < LADDER;
export const isOpen = (id: number) => (id >= TRAPDOOR ? (id - TRAPDOOR) & 8 : isDoor(id) ? (id - DOOR) & 4 : (id - GATE) & 4) !== 0;

/** Blocs à écrire pour poser cet objet sur la face visée, ou la raison pour laquelle c'est impossible. */
export function plan(w: World, item: number, hit: Target, yaw: number, free: (x: number, y: number, z: number) => boolean): Placed[] | string {
  const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz, d = facing(yaw), at = { x, y, z };
  /** Côté du bloc visé, vu de la nouvelle case (-1 si on vise un dessus ou un dessous). */
  const wall = hit.nx ? (hit.nx > 0 ? 1 : 0) : hit.nz ? (hit.nz > 0 ? 3 : 2) : -1;
  const high = hit.ny < 0 || (hit.ny === 0 && hit.h > 0.5);
  if (item >= SLAB && item < FENCE) {
    const whole = MATERIALS[(item - SLAB) >> 1], other = w.get(x, y, z);
    if ((hit.id === item && hit.ny > 0) || (hit.id === item + 1 && hit.ny < 0)) return [{ x: hit.x, y: hit.y, z: hit.z, id: whole }];
    if (other === item || other === item + 1) return [{ ...at, id: whole }];
  }
  if (!free(x, y, z)) return [];
  if (isStairs(item)) return [{ ...at, id: item + d + (high ? 4 : 0) }];
  if (item >= SLAB && item < FENCE) return [{ ...at, id: item + (high ? 1 : 0) }];
  if (item === GATE) return [{ ...at, id: GATE + d }];
  if (item === TRAPDOOR) return [{ ...at, id: TRAPDOOR + (wall >= 0 ? wall : d) + (high ? 4 : 0) }];
  if (item === LADDER) {
    const holds = (e: number) => IS_OPAQUE[w.near(x, y, z)(e)] === 1, e = [wall, d, 0, 1, 2, 3].find(q => q >= 0 && holds(q));
    return e === undefined ? 'Une échelle s\'accroche à un mur.' : [{ ...at, id: LADDER + e }];
  }
  if (item === DOOR) {
    if (!IS_FLOOR[w.get(x, y - 1, z)]) return 'Une porte se pose sur un bloc solide.';
    if (!free(x, y + 1, z)) return 'Il faut deux blocs de haut pour une porte.';
    // Quand on regarde vers d, la droite est la direction r.
    const r = [2, 3, 1, 0][d], near = w.near(x, y, z), pair = (e: number, hinge: number) => { const s = near(e) - DOOR; return isDoor(near(e)) && (s & 3) === d && (s & 16) === hinge; };
    const right = pair(r ^ 1, 0) || (!pair(r, 16) && IS_OPAQUE[near(r)] && !IS_OPAQUE[near(r ^ 1)]);
    const id = DOOR + d + (right ? 16 : 0);
    return [{ ...at, id }, { x, y: y + 1, z, id: id + 8 }];
  }
  return [{ ...at, id: item }];
}

/** Blocs à écrire pour ouvrir ou fermer. Les deux battants d'une double porte bougent ensemble. */
export function toggle(w: World, x: number, y: number, z: number, yaw: number): Placed[] {
  const id = w.get(x, y, z);
  if (id >= TRAPDOOR) return [{ x, y, z, id: TRAPDOOR + ((id - TRAPDOOR) ^ 8) }];
  if (!isDoor(id)) {
    const s = id - GATE, d = facing(yaw);
    // Un portillon s'ouvre toujours en s'éloignant du joueur.
    return [{ x, y, z, id: GATE + (s & 4 ? s & 3 : (sideways(d, s & 3) ? s & 3 : d) | 4) }];
  }
  const s = id - DOOR, d = s & 3, low = s & 8 ? y - 1 : y, out: Placed[] = [];
  const leaf = (a: number, c: number) => { for (const b of [low, low + 1]) { const q = w.get(a, b, c); if (isDoor(q)) out.push({ x: a, y: b, z: c, id: DOOR + ((q - DOOR) ^ 4) }); } };
  leaf(x, z);
  const r = [2, 3, 1, 0][d], e = s & 16 ? r ^ 1 : r, other = w.get(x + DX[e], y, z + DZ[e]) - DOOR;
  if (isDoor(other + DOOR) && other === (s ^ 16)) leaf(x + DX[e], z + DZ[e]);
  return out;
}

/** Une porte sans sol, une demi-porte ou une échelle sans mur s'enlève. */
export function watchShapes(w: World): void {
  w.onEdit((edit, before, origin) => {
    if (origin !== 'local') return;
    const { x, y, z, id } = edit, clear = (a: number, b: number, c: number) => w.apply({ x: a, y: b, z: c, id: AIR });
    if (isDoor(before) && !isDoor(id)) { const b = (before - DOOR) & 8 ? y - 1 : y + 1; if (isDoor(w.get(x, b, z))) clear(x, b, z); }
    const up = w.get(x, y + 1, z);
    if (!IS_FLOOR[id] && isDoor(up) && !((up - DOOR) & 8)) clear(x, y + 1, z);
    if (!IS_OPAQUE[id]) for (let d = 0; d < 4; d++) if (w.get(x - DX[d], y, z - DZ[d]) === LADDER + d) clear(x - DX[d], y, z - DZ[d]);
  });
}
