import { AIR, BED, BEDS, BRAZIER, IS_SOURCE, CAMPFIRE, CANDLE, FENCE, FLUE, GARLAND, HANGING_LAMP, HEARTH, IS_FLOOR, IS_OPAQUE, IS_SHAPED, IS_SOLID, LIGHT, PLACE, POST, SIGN, SLAB, STAIRS, TOGGLE, T, TABLE_LAMP, TORCH } from './blocks';
import { DX, DZ } from './rails';
import { box, facing, fixed, register, registerItem, turned, type Near, type Part, type Placed, type Target } from './shapes';
import type { World } from './world';

/** Lumières, lits et panneaux : formes, pose, allumage et chute. Les identifiants sont décrits dans blocks.ts. */

const between = (id: number, from: number, n: number) => id >= from && id < from + n;
export const isBed = (id: number) => between(id, BED, 8 * BEDS.length);
export const isSign = (id: number) => between(id, SIGN, 8);
/** Blocs qui portent un texte dans `World.signs`. */
export const hasText = (id: number) => isSign(id) || id === PLACE;
/** Blocs qui gardent quelque chose dans `World.signs` : un texte, ou les câbles d'une commande. */
export const keepsNote = (id: number) => hasText(id) || IS_SOURCE[id] === 1;
/** Nom d'un lieu : il tient sur deux lignes de panneau, mais se lit sur une seule. */
export const placeName = (text: string | undefined) => text?.replace(/\n/g, ' ') || 'Lieu sans nom';
const isPost = (id: number) => between(id, POST, 6), isHearth = (id: number) => between(id, HEARTH, 8), isCandle = (id: number) => between(id, CANDLE, 8);
/** Allumé, parmi ce qui peut s'éteindre. */
export const isLit = (id: number) => TOGGLE[id] > id;
/** Feux qui crépitent. */
export const isFire = (id: number) => id === CAMPFIRE || id === BRAZIER || between(id, HEARTH, 4);

const lit = (p: Part): Part => ({ ...p, glow: 1 });
/** Flamme : deux plans croisés, animés par le shader. */
const flame = (x: number, y: number, z: number, w: number, h: number): Part[] => [box(x - w / 2, y, z, x + w / 2, y + h, z), box(x, y, z - w / 2, x, y + h, z + w / 2)].map(p => ({ ...p, tex: T.flame, glow: 2, fit: true }));
const NONE: readonly Part[] = [];

// ---- Torche : debout, ou tenue par une patte en fer contre le mur d. ----
const torch = (x: number, y: number, on: boolean): Part[] => [box(x - 1, y, 7, x + 1, y + 9, 9), box(x - 1.5, y + 9, 6.5, x + 1.5, y + 11, 9.5, on ? T.ember : T.ash), ...(on ? flame(x, y + 10, 8, 6, 7) : [])]
  .map((p, i) => (i === 1 && on ? lit(p) : p));
for (const on of [true, false]) {
  const k = TORCH + (on ? 0 : 5);
  register(k, fixed(torch(8, 0, on), NONE, [box(6, 0, 6, 10, 14, 10)]));
  for (let d = 0; d < 4; d++) register(k + 1 + d, fixed(turned([box(12.5, 5, 7, 16, 7, 9, T.iron), box(15, 3, 6, 16, 9, 10, T.iron), ...torch(11.5, 1, on)], d), NONE, turned([box(9, 1, 6, 16, 15, 10)], d)));
}

// ---- Bougies : une à quatre par case. ----
const SPOTS = [[[8, 8, 8]], [[5.5, 7, 8], [10.5, 9, 7]], [[5, 7, 6], [11, 9, 7], [7.5, 6, 11]], [[5, 7, 5], [11, 9, 6], [5.5, 8, 11], [11, 6, 11.5]]];
for (let i = 0; i < 8; i++) {
  const on = i < 4, spots = SPOTS[i & 3], w = (i & 3) ? 4 : 2.5;
  register(CANDLE + i, fixed(spots.flatMap(([x, h, z]) => [box(x - 1.25, 0, z - 1.25, x + 1.25, h, z + 1.25), box(x - 0.25, h, z - 0.25, x + 0.25, h + 1, z + 0.25, T.soot), ...(on ? flame(x, h + 0.6, z, 3, 4) : [])]), NONE,
    [box(8 - w - 1, 0, 8 - w - 1, 8 + w + 1, 11, 8 + w + 1)]));
}

// ---- Feu de camp et brasero ----
const LOGS = [box(1, 0, 3, 15, 3, 6, T.logSide), box(1, 0, 10, 15, 3, 13, T.logSide), box(3, 3, 1, 6, 6, 15, T.logSide), box(10, 3, 1, 13, 6, 15, T.logSide)];
register(CAMPFIRE, fixed([...LOGS, lit(box(6, 0, 6, 10, 2, 10, T.ember)), ...flame(8, 2, 8, 13, 15), ...flame(5, 4, 6, 6, 8), ...flame(11, 4, 10, 6, 7)], [box(1, 0, 1, 15, 6, 15)], [box(1, 0, 1, 15, 8, 15)]));
register(CAMPFIRE + 1, fixed([...LOGS, box(6, 0, 6, 10, 2, 10, T.ash)], [box(1, 0, 1, 15, 6, 15)], [box(1, 0, 1, 15, 6, 15)]));
const BOWL = [...[2, 12].flatMap(x => [2, 12].map(z => box(x, 0, z, x + 2, 8, z + 2))), box(3, 6, 3, 13, 8, 13),
  box(1, 8, 1, 15, 12, 3), box(1, 8, 13, 15, 12, 15), box(1, 8, 3, 3, 12, 13), box(13, 8, 3, 15, 12, 13)];
register(BRAZIER, fixed([...BOWL, lit(box(3, 8, 3, 13, 11, 13, T.ember)), ...flame(8, 11, 8, 11, 12), ...flame(5.5, 11, 6, 5, 7)], [box(1, 0, 1, 15, 12, 15)], [box(1, 0, 1, 15, 14, 15)]));
register(BRAZIER + 1, fixed([...BOWL, box(3, 8, 3, 13, 11, 13, T.ash)], [box(1, 0, 1, 15, 12, 15)], [box(1, 0, 1, 15, 14, 15)]));

// ---- Cheminée, ouverte vers d. Deux cheminées voisines tournées pareil n'en font qu'une. ----
/** Direction du monde qui correspond au +z d'une forme tournée vers d. */
const LEFT = [2, 3, 1, 0];
const hearths = Array.from({ length: 32 }, (_, k) => {
  const d = k & 3, on = !(k & 4), plus = k & 8, minus = k & 16, z0 = minus ? 0 : 3, z1 = plus ? 16 : 13;
  return turned([
    box(0, 0, 0, 16, 2, 16), box(0, 12, 0, 16, 16, 16), box(0, 2, 0, 2, 12, 16), box(2, 2, z0, 3, 12, z1, T.soot),
    ...(minus ? [] : [box(2, 2, 0, 16, 12, 3)]), ...(plus ? [] : [box(2, 2, 13, 16, 12, 16)]),
    box(5, 2, minus ? 0 : 4, 7.5, 4.5, plus ? 16 : 12, T.logSide), box(9.5, 2, minus ? 0 : 4, 12, 4.5, plus ? 16 : 12, T.logSide),
    ...(on ? [lit(box(7.5, 2, z0 + 1, 9.5, 3, z1 - 1, T.ember)), ...flame(8.5, 3, 8, 8, 9), ...flame(8, 3, minus ? 2 : 5.5, 5, 6), ...flame(9, 3, plus ? 14 : 10.5, 5, 7)] : [box(7.5, 2, z0 + 1, 9.5, 3, z1 - 1, T.ash)]),
  ], d);
});
const HEARTH_BOX = [box(0, 0, 0, 16, 16, 16)];
for (let i = 0; i < 8; i++) {
  const d = i & 3, same = (id: number) => isHearth(id) && ((id - HEARTH) & 3) === d;
  register(HEARTH + i, { draw: near => hearths[i | (same(near(LEFT[d])) ? 8 : 0) | (same(near(LEFT[d] ^ 1)) ? 16 : 0)], solid: () => HEARTH_BOX, aim: () => HEARTH_BOX });
}
// Conduit : creux, avec un rebord en haut de la pile.
const ring = (a: number, w: number, y0: number, y1: number, tex?: number): Part[] => { const b = 16 - a; return [box(a, y0, a, b, y1, a + w, tex), box(a, y0, b - w, b, y1, b, tex), box(a, y0, a + w, a + w, y1, b - w, tex), box(b - w, y0, a + w, b, y1, b - w, tex)]; };
const PIPE = ring(3, 2, 0, 16), CAP = [...ring(3, 2, 0, 12), ...ring(2, 3, 12, 16, T.stone)], PIPE_BOX = [box(2, 0, 2, 14, 16, 14)];
register(FLUE, { draw: near => (near(4) === FLUE ? PIPE : CAP), solid: () => PIPE_BOX, aim: () => PIPE_BOX });

// ---- Lampes ----
for (const on of [true, false]) {
  const k = on ? 0 : 1, glow = (p: Part) => (on ? lit(p) : p);
  register(TABLE_LAMP + k, fixed([box(5, 0, 5, 11, 1.5, 11, T.timber), box(7.25, 1.5, 7.25, 8.75, 6, 8.75, T.iron), glow(box(4, 6, 4, 12, 12, 12)), glow(box(5, 12, 5, 11, 14, 11))], NONE, [box(4, 0, 4, 12, 14, 12)]));
  register(HANGING_LAMP + k, fixed([box(7.5, 11, 7.5, 8.5, 16, 8.5), box(6, 10, 6, 10, 11, 10), box(4, 9, 4, 12, 10, 12), glow(box(5, 3, 5, 11, 9, 11, T.lampGlass))], NONE, [box(4, 3, 4, 12, 16, 12)]));
  const s = POST + (on ? 0 : 3), pole = [box(6, 0, 6, 10, 16, 10)];
  register(s, fixed([box(4, 0, 4, 12, 2, 12), box(5, 2, 5, 11, 4, 11), box(7, 4, 7, 9, 16, 9)], pole, [box(5, 0, 5, 11, 16, 11)]));
  register(s + 1, fixed([box(7, 0, 7, 9, 16, 9)], pole, pole));
  register(s + 2, fixed([box(7, 0, 7, 9, 2, 9), box(4, 2, 4, 12, 3, 12), glow(box(5, 3, 5, 11, 11, 11, T.lampGlass)), ...[4.5, 10.5].flatMap(x => [4.5, 10.5].map(z => box(x, 3, z, x + 1, 11, z + 1))), box(3.5, 11, 3.5, 12.5, 13, 12.5), box(6, 13, 6, 10, 15, 10)],
    [box(4, 0, 4, 12, 15, 12)]));
}

// ---- Guirlande contre le mur d : le fil retombe un peu, les ampoules changent de couleur. ----
const WIRE = [13, 12, 11.5, 11.5, 11.5, 11.5, 12, 13], BULBS = [4, 6, 7, 9];
const garland = [...WIRE.map((y, i) => box(15.2, y, 2 * i, 15.7, y + 1, 2 * i + 2, T.concrete + 7)), ...BULBS.map((hue, i) => lit(box(14.4, WIRE[2 * i] - 2, 4 * i + 1, 16, WIRE[2 * i], 4 * i + 2.6, T.concrete + hue)))];
for (let d = 0; d < 4; d++) register(GARLAND + d, fixed(turned(garland, d), NONE, turned([box(14, 9, 0, 16, 14, 16)], d)));

// ---- Lit, des pieds vers la tête (+x). ----
const LOW = [box(0, 0, 0, 16, 9, 16)];
const foot = (hue: number) => [box(0, 0, 1, 2, 3, 3, T.timber), box(0, 0, 13, 2, 3, 15, T.timber), box(0, 3, 0, 16, 5, 16, T.planks), box(0, 5, 0, 1, 10, 16, T.planks), box(1, 5, 0.5, 16, 9, 15.5, T.wool + hue)];
const head = (hue: number) => [box(14, 0, 1, 16, 3, 3, T.timber), box(14, 0, 13, 16, 3, 15, T.timber), box(0, 3, 0, 16, 5, 16, T.planks), box(15, 5, 0, 16, 14, 16, T.planks), box(0, 5, 0.5, 5, 9, 15.5, T.wool + hue), box(5, 5, 1, 15, 8, 15, T.concrete), box(9, 8, 3, 14, 10, 13, T.wool)];
BEDS.forEach((hue, k) => {
  for (let i = 0; i < 8; i++) register(BED + 8 * k + i, fixed(turned(i & 4 ? head(hue) : foot(hue), i & 3), LOW, LOW));
  // En icône et en main : le lit entier, réduit pour tenir dans une case.
  const small = (at: number) => (p: Part): Part => ({ ...p, b: [at + p.b[0] / 2, p.b[1] / 2, 4 + p.b[2] / 2, at + p.b[3] / 2, p.b[4] / 2, 4 + p.b[5] / 2] });
  registerItem(BED + 8 * k, turned([...foot(hue).map(small(0)), ...head(hue).map(small(8))], 1));
});

// ---- Panneau tourné vers d ; view.ts écrit le texte devant la planche. ----
const STAND = [box(7.25, 0, 7.25, 8.75, 7, 8.75, T.timber), box(7, 7, 0, 9, 16, 16)], PLATE = [box(0, 4, 0, 2, 13, 16)];
for (let d = 0; d < 4; d++) { register(SIGN + d, fixed(turned(STAND, d))); register(SIGN + 4 + d, fixed(turned(PLATE, d))); }
registerItem(SIGN, turned(STAND, 2));
/** Milieu du texte dans la case, et direction vers laquelle il est tourné. */
export function signFace(id: number): { x: number; y: number; z: number; d: number } {
  const d = (id - SIGN) & 3, wall = id >= SIGN + 4, off = (wall ? 2.1 : 9.1) / 16 - 0.5;
  return { x: 0.5 + DX[d] * off, y: (wall ? 8.5 : 11.5) / 16, z: 0.5 + DZ[d] * off, d };
}
export const SIGN_LINES = 4, SIGN_CHARS = 16;
/** Les câbles d'une commande s'écrivent comme un texte que personne ne peut taper : ce signe, puis « x,y,z; » pour chaque objet relié. */
export const WIRED = '\u0001';
/** Garde au plus quatre lignes courtes. Les câbles et les notes hors du monde (\u0002, voir rules.ts) ont leur propre forme. */
export const tidy = (t: string) => t[0] === '\u0002' ? t.slice(0, 200) : t[0] === WIRED ? (/^\u0001(-?\d{1,3},-?\d{1,3},-?\d{1,3};)+$/.test(t) && t.length <= 200 ? t : '') : t.replace(/\r/g, '').split('\n').slice(0, SIGN_LINES).map(l => [...l].slice(0, SIGN_CHARS).join('').trimEnd()).join('\n').trimEnd();

registerItem(POST, [0, 1, 2].flatMap(k => ({ 0: [box(4, 0, 4, 12, 2, 12), box(5, 2, 5, 11, 4, 11), box(7, 4, 7, 9, 16, 9)], 1: [box(7, 0, 7, 9, 16, 9)], 2: [box(7, 0, 7, 9, 2, 9), box(4, 2, 4, 12, 3, 12), lit(box(5, 3, 5, 11, 11, 11, T.lampGlass)), box(3.5, 11, 3.5, 12.5, 13, 12.5), box(6, 13, 6, 10, 15, 10)] } as Record<number, Part[]>)[k]
  .map((p): Part => ({ ...p, b: [p.b[0], p.b[1] + 16 * k, p.b[2], p.b[3], p.b[4] + 16 * k, p.b[5]] }))));
registerItem(HEARTH, hearths[2]);
registerItem(GARLAND, turned(garland, 3));

// ---- Pose ----
/** Ce qui peut porter un objet posé, retenir une lampe suspendue, ou tenir une torche au mur. */
export const carries = (id: number) => IS_FLOOR[id] === 1 || id === FENCE;
const hangs = (id: number) => (IS_SOLID[id] === 1 && !IS_SHAPED[id]) || id === FENCE || (between(id, STAIRS, 32) && !((id - STAIRS) & 4)) || (between(id, SLAB, 8) && !((id - SLAB) & 1));
const wallOf = (id: number) => (between(id, TORCH, 10) ? ((id - TORCH) % 5) - 1 : between(id, GARLAND, 4) ? id - GARLAND : between(id, SIGN + 4, 4) ? (id - SIGN - 4) ^ 1 : -1);
/** L'objet tient-il encore à sa place ? */
function held(id: number, near: Near): boolean {
  const wall = wallOf(id);
  if (wall >= 0) return IS_OPAQUE[near(wall)] === 1;
  if (between(id, HANGING_LAMP, 2)) return hangs(near(4));
  if (isPost(id)) return (id - POST) % 3 > 0 || carries(near(5));
  if (between(id, TORCH, 10) || isCandle(id) || isSign(id) || isBed(id) || between(id, CAMPFIRE, 2) || between(id, BRAZIER, 2) || between(id, TABLE_LAMP, 2)) return carries(near(5));
  return true;
}
const HELP: [from: number, n: number, text: string][] = [
  [TORCH, 10, 'Une torche se pose sur un bloc solide ou contre un mur.'], [SIGN, 8, 'Un panneau se pose sur un bloc solide ou contre un mur.'],
  [GARLAND, 4, 'Une guirlande s\'accroche à un mur.'], [HANGING_LAMP, 2, 'Cette lampe s\'accroche sous un bloc.'],
];
/** Blocs à écrire pour poser cet objet, la raison d'un refus, ou null si ce n'est pas un objet d'ici. */
export function planObject(w: World, item: number, hit: Target, yaw: number, free: (x: number, y: number, z: number) => boolean): Placed[] | string | null {
  if (item < TORCH || item >= LIGHT || (item > CANDLE + 7 && item < BED)) return null;
  // Une bougie de plus sur celles qui sont déjà là.
  if (item === CANDLE && isCandle(hit.id) && (hit.id - CANDLE) % 4 < 3) return [{ x: hit.x, y: hit.y, z: hit.z, id: hit.id + 1 }];
  const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz, d = facing(yaw), at = { x, y, z }, near = w.near(x, y, z);
  if (!free(x, y, z)) return [];
  const wall = hit.nx ? (hit.nx > 0 ? 1 : 0) : hit.nz ? (hit.nz > 0 ? 3 : 2) : -1, sides = [wall, d, 0, 1, 2, 3].filter(e => e >= 0);
  const first = (ids: number[]) => { const id = ids.find(q => held(q, near)); return id === undefined ? HELP.find(([from, n]) => between(item, from, n))?.[2] ?? 'Il faut un bloc solide en dessous.' : [{ ...at, id }]; };
  if (item === TORCH) return first([...(wall >= 0 ? [TORCH + 1 + wall] : []), TORCH, ...sides.map(e => TORCH + 1 + e)]);
  if (item === SIGN) return first([...(wall >= 0 ? [SIGN + 4 + (wall ^ 1)] : []), SIGN + (d ^ 1), ...sides.map(e => SIGN + 4 + (e ^ 1))]);
  if (item === GARLAND) return first(sides.map(e => GARLAND + e));
  if (item === HEARTH) return [{ ...at, id: HEARTH + (d ^ 1) }];
  if (item === POST) {
    if (!held(POST, near)) return 'Il faut un bloc solide en dessous.';
    if (!free(x, y + 1, z) || !free(x, y + 2, z)) return 'Il faut trois blocs de haut pour un lampadaire.';
    return [0, 1, 2].map(k => ({ x, y: y + k, z, id: POST + k }));
  }
  if (isBed(item)) {
    const hx = x + DX[d], hz = z + DZ[d];
    if (!free(hx, y, hz)) return 'Il faut deux blocs de long pour un lit.';
    if (!held(item, near) || !held(item, w.near(hx, y, hz))) return 'Un lit se pose sur deux blocs solides.';
    return [{ ...at, id: item + d }, { x: hx, y, z: hz, id: item + d + 4 }];
  }
  return first([item]);
}

// ---- Allumage ----
/** Blocs à écrire pour allumer ou éteindre. Un lampadaire change en entier, des cheminées côte à côte ensemble. */
export function flip(w: World, x: number, y: number, z: number): Placed[] {
  const id = w.get(x, y, z), out: Placed[] = [{ x, y, z, id: TOGGLE[id] }];
  if (isPost(id)) {
    const low = y - ((id - POST) % 3);
    return [0, 1, 2].filter(k => isPost(w.get(x, low + k, z))).map(k => ({ x, y: low + k, z, id: TOGGLE[w.get(x, low + k, z)] }));
  }
  if (isHearth(id)) for (const e of [LEFT[(id - HEARTH) & 3], LEFT[(id - HEARTH) & 3] ^ 1])
    for (let k = 1; k < 32 && w.get(x + DX[e] * k, y, z + DZ[e] * k) === id; k++) out.push({ x: x + DX[e] * k, y, z: z + DZ[e] * k, id: TOGGLE[id] });
  return out;
}
/** Toucher cet objet l'allume ou l'éteint, au lieu de poser le bloc tenu. */
export function touchLight(hit: Target, holding: number): boolean {
  if (!TOGGLE[hit.id]) return false;
  if (holding === CANDLE && isCandle(hit.id) && (hit.id - CANDLE) % 4 < 3) return false;
  if (!isHearth(hit.id)) return true;
  // Une cheminée est aussi un mur : seule son ouverture s'allume, on construit sur les autres côtés.
  const d = (hit.id - HEARTH) & 3;
  return hit.nx === DX[d] && hit.nz === DZ[d];
}
/** Haut du conduit empilé sur une cheminée, là où sort la fumée ; null sans conduit ou s'il est bouché. */
export function flueTop(w: World, x: number, y: number, z: number): number | null {
  let top = y + 1;
  while (w.get(x, top, z) === FLUE) top++;
  return top > y + 1 && w.get(x, top, z) === AIR ? top : null;
}

/** Autre moitié du lit. */
export function bedPair(w: World, x: number, y: number, z: number, id = w.get(x, y, z)): { x: number; z: number; id: number } | null {
  const s = id - BED, d = (s & 3) ^ (s & 4 ? 1 : 0), ox = x + DX[d], oz = z + DZ[d];
  return w.get(ox, y, oz) === BED + (s ^ 4) ? { x: ox, z: oz, id: BED + (s ^ 4) } : null;
}

/** Un objet qui perd son appui, ou une partie de lui-même, s'enlève. */
export function watchObjects(w: World): void {
  w.onEdit((edit, before, origin) => {
    if (origin !== 'local') return;
    const { x, y, z, id } = edit, clear = (a: number, b: number, c: number) => w.apply({ x: a, y: b, z: c, id: AIR });
    if (isPost(before) && !isPost(id)) {
      const k = (before - POST) % 3;
      // Seulement les parties de ce lampadaire : un autre peut être posé juste au-dessus.
      for (const j of [0, 1, 2]) { const q = w.get(x, y - k + j, z); if (j !== k && isPost(q) && (q - POST) % 3 === j) clear(x, y - k + j, z); }
    }
    if (isBed(before) && !isBed(id)) { const o = bedPair(w, x, y, z, before); if (o) clear(o.x, y, o.z); }
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const q = w.get(x + a, y + b, z + c);
      if (q >= TORCH && q < LIGHT && !held(q, w.near(x + a, y + b, z + c))) clear(x + a, y + b, z + c);
    }
  });
}
