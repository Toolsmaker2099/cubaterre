import { AIR, CARROT, CHAIR, CROPS, DIRT, FLOWER, FLOWERS, GRASS, IS_OPAQUE, PAINTING, PAINTINGS, SAPLING, SAPLINGS, SHELF, SNOW, SOFA, SOFAS, SOIL, T, TABLE } from './blocks';
import { DX, DZ } from './rails';
import { box, facing, fixed, register, registerItem, turned, type Part, type Placed, type Target } from './shapes';
import type { World } from './world';

/** Meubles, fleurs, potager et jeunes arbres : formes, pose et chute. Ce qui pousse est dans garden.ts. */
const within = (id: number, from: number, n: number) => id >= from && id < from + n;
const NONE: readonly Part[] = [], LEFT = [2, 3, 1, 0];

// ---- Table : des tables voisines n'en font qu'une, avec des pieds aux coins seulement. ----
const TOP = box(0, 13, 0, 16, 16, 16, T.planks), leg = (sx: number, sz: number) => box(sx ? 13 : 1, 0, sz ? 13 : 1, sx ? 15 : 3, 13, sz ? 15 : 3);
register(TABLE, {
  draw: near => [TOP, ...[0, 1].flatMap(sx => [0, 1].filter(sz => near(sx ? 0 : 1) !== TABLE && near(sz ? 2 : 3) !== TABLE).map(sz => leg(sx, sz)))],
  solid: () => [box(0, 0, 0, 16, 16, 16)], aim: () => [box(0, 0, 0, 16, 16, 16)],
});

// ---- Chaise et canapé, tournés vers +x. ----
const chair = [...[3, 11].flatMap(x => [3, 11].map(z => box(x, 0, z, x + 2, 7, z + 2))), box(3, 7, 3, 13, 9, 13, T.planks), box(3, 9, 3, 4.5, 16, 5), box(3, 9, 11, 4.5, 16, 13), box(3, 13, 5, 4.5, 16, 11), box(3.4, 10, 5, 4.1, 11.5, 11)];
const CHAIR_BOX = [box(3, 0, 3, 13, 9, 13), box(3, 9, 3, 4.5, 16, 13)];
for (let d = 0; d < 4; d++) register(CHAIR + d, fixed(turned(chair, d), turned(CHAIR_BOX, d), turned(CHAIR_BOX, d)));
registerItem(CHAIR, turned(chair, 2));
/** `plus`, `minus` : le canapé continue de ce côté, sans accoudoir. */
const sofa = (hue: number, plus: boolean, minus: boolean): Part[] => {
  const cloth = T.wool + hue, z0 = minus ? 0 : 3, z1 = plus ? 16 : 13;
  return [box(1, 2, 0, 15, 6, 16, cloth), box(1, 6, 0, 5, 16, 16, cloth), box(5, 6, z0 + 0.3, 15, 10, z1 - 0.3, cloth), ...[2, 12].flatMap(x => [...(minus ? [] : [box(x, 0, 1, x + 2, 2, 3, T.timber)]), ...(plus ? [] : [box(x, 0, 13, x + 2, 2, 15, T.timber)])]),
    ...(minus ? [] : [box(5, 6, 0, 15, 12.5, 3, cloth)]), ...(plus ? [] : [box(5, 6, 13, 15, 12.5, 16, cloth)])];
};
const SOFA_BOX = [box(1, 0, 0, 15, 10, 16), box(1, 10, 0, 5, 16, 16)];
SOFAS.forEach((hue, k) => {
  const all = [0, 1, 2, 3].map(m => [0, 1, 2, 3].map(d => turned(sofa(hue, !!(m & 1), !!(m & 2)), d)));
  for (let d = 0; d < 4; d++) {
    const same = (id: number) => within(id, SOFA, 4 * SOFAS.length) && ((id - SOFA) & 3) === d, solid = turned(SOFA_BOX, d);
    register(SOFA + 4 * k + d, { draw: near => all[(same(near(LEFT[d])) ? 1 : 0) | (same(near(LEFT[d] ^ 1)) ? 2 : 0)][d], solid: () => solid, aim: () => solid });
  }
  registerItem(SOFA + 4 * k, all[0][2]);
});
export const isSeat = (id: number) => within(id, CHAIR, 4) || within(id, SOFA, 4 * SOFAS.length);
/** Hauteur de l'assise, direction du siège, et lacet de quelqu'un qui y est assis. */
export const seatOf = (id: number): { up: number; d: number; yaw: number } => { const d = (id - (id < SOFA ? CHAIR : SOFA)) & 3; return { up: (id < SOFA ? 9 : 10) / 16, d, yaw: [-Math.PI / 2, Math.PI / 2, Math.PI, 0][d] }; };

// ---- Étagère : dos contre le mur, ouverte vers +x. Les livres changent d'un rayon à l'autre. ----
const BOOKS: [hue: number, wide: number, tall: number][] = [[4, 2, 5], [9, 1.5, 5.6], [6, 2, 4.6], [7, 1.5, 5.2], [10, 2, 5.6], [0, 1.5, 4.4], [5, 2, 5.2]];
const row = (y: number, from: number) => { let z = 1.3; return BOOKS.map((_, i) => BOOKS[(i + from) % BOOKS.length]).map(([hue, w, h]) => { const b = box(1, y, z, 5.5, y + h, z + w - 0.1, T.wool + hue); z += w; return b; }); };
const shelf = [box(0, 0, 0, 1, 16, 16), box(1, 0, 0, 7, 16, 1, T.planks), box(1, 0, 15, 7, 16, 16, T.planks), ...[0, 7.5, 15].map(y => box(1, y, 1, 7, y + 1, 15, T.planks)), ...row(1, 0), ...row(8.5, 3)];
for (let d = 0; d < 4; d++) register(SHELF + d, fixed(turned(shelf, d), turned([box(0, 0, 0, 7, 16, 16)], d), turned([box(0, 0, 0, 7, 16, 16)], d)));
registerItem(SHELF, turned(shelf, 2));

// ---- Tableau contre le mur d. ----
const painting = (k: number) => [box(15, 1, 1, 16, 15, 15), { ...box(14.7, 2, 2, 15, 14, 14, T.painting + k), fit: true }];
for (let k = 0; k < PAINTINGS; k++) for (let d = 0; d < 4; d++) register(PAINTING + 4 * k + d, fixed(turned(painting(k), d), NONE, turned([box(14.5, 1, 1, 16, 15, 15)], d)));
registerItem(PAINTING, turned(painting(0), 3));
export const isPainting = (id: number) => within(id, PAINTING, 4 * PAINTINGS);
export const nextPainting = (id: number) => PAINTING + ((id - PAINTING + 4) % (4 * PAINTINGS));

// ---- Plantes : deux images croisées ; au potager, quatre petites rangées. ----
const sheet = (x: number, z: number, w: number, h: number, tex: number): Part[] => [box(x - w / 2, 0, z, x + w / 2, h, z), box(x, 0, z - w / 2, x, h, z + w / 2)].map(p => ({ ...p, tex, fit: true }));
FLOWERS.forEach((_, k) => register(FLOWER + k, fixed(sheet(8, 8, 13, k === 2 ? 16 : 12, T.flower + k), NONE, [box(4, 0, 4, 12, k === 2 ? 15 : 11, 12)])));
SAPLINGS.forEach((_, k) => register(SAPLING + k, fixed(sheet(8, 8, 15, 15, T.sapling + k), NONE, [box(3, 0, 3, 13, 14, 13)])));
CROPS.forEach((c, k) => {
  for (let s = 0; s < 4; s++) {
    const tall = [3.5, 7, 10.5, c.tall][s], ripe = s === 3, rows = [4, 12].flatMap(a => [4, 12].flatMap(b => sheet(a, b, 7, tall, T.crop + 2 * k + (ripe ? 1 : 0))));
    const ball = T.concrete + 5, fruit = ripe && c.ball ? [box(4, 0, 4, 12, 7, 12, ball), box(3, 1, 5, 13, 6, 11, ball), box(5, 1, 3, 11, 6, 13, ball), box(7.3, 7, 7.3, 8.7, 9, 8.7, T.timber)] : [];
    register(CARROT + 4 * k + s, fixed([...rows, ...fruit], NONE, [box(1, 0, 1, 15, Math.max(4, tall), 15)]));
  }
  registerItem(CARROT + 4 * k, [...sheet(8, 8, 14, 14, T.crop + 2 * k + 1), ...(c.ball ? [box(3.5, 0, 3.5, 12.5, 8, 12.5, T.concrete + 5), box(7.3, 8, 7.3, 8.7, 10, 8.7, T.timber)] : [])]);
});
export const isCrop = (id: number) => within(id, CARROT, 4 * CROPS.length), isSapling = (id: number) => within(id, SAPLING, SAPLINGS.length), isFlower = (id: number) => within(id, FLOWER, FLOWERS.length);
export const isPlant = (id: number) => isCrop(id) || isSapling(id) || isFlower(id);
export const isRipe = (id: number) => isCrop(id) && (id - CARROT) % 4 === 3;
const feeds = (plant: number, ground: number) => ground === SOIL || (!isCrop(plant) && (ground === GRASS || ground === DIRT || ground === SNOW));
const stays = (id: number, w: World, x: number, y: number, z: number): boolean => (isPlant(id) ? feeds(id, w.get(x, y - 1, z)) : isPainting(id) ? IS_OPAQUE[w.near(x, y, z)((id - PAINTING) & 3)] === 1 : true);

/** Comme planObject : blocs à écrire, raison d'un refus, ou null si ce n'est pas un objet d'ici. */
export function planHome(w: World, item: number, hit: Target, yaw: number, free: (x: number, y: number, z: number) => boolean): Placed[] | string | null {
  if (item < TABLE || item === SOIL || item >= SAPLING + SAPLINGS.length) return null;
  const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz, d = facing(yaw), at = { x, y, z };
  if (!free(x, y, z)) return [];
  if (isPlant(item)) {
    const under = w.get(x, y - 1, z);
    if (feeds(item, under)) return [{ ...at, id: item }];
    // Un légume retourne lui-même la terre sous lui.
    if (isCrop(item) && (under === GRASS || under === DIRT)) return [{ x, y: y - 1, z, id: SOIL }, { ...at, id: item }];
    return isCrop(item) ? 'Un légume se plante dans la terre, l\'herbe ou la terre labourée.' : 'Cette plante a besoin de terre ou d\'herbe.';
  }
  if (isPainting(item)) {
    const wall = hit.nx ? (hit.nx > 0 ? 1 : 0) : hit.nz ? (hit.nz > 0 ? 3 : 2) : -1, e = [wall, d, 0, 1, 2, 3].find(q => q >= 0 && IS_OPAQUE[w.near(x, y, z)(q)]);
    return e === undefined ? 'Un tableau s\'accroche à un mur.' : [{ ...at, id: PAINTING + e }];
  }
  return [{ ...at, id: item === TABLE ? item : item + (d ^ 1) }];
}
/** Une plante sans terre ou un tableau sans mur s'enlève. */
export function watchHome(w: World): void {
  w.onEdit(({ x, y, z }, _before, origin) => {
    if (origin !== 'local') return;
    for (const [a, b, c] of [[0, 1, 0], ...[0, 1, 2, 3].map(d => [DX[d], 0, DZ[d]])]) {
      const q = w.get(x + a, y + b, z + c);
      if (q >= PAINTING && (isPlant(q) || isPainting(q)) && !stays(q, w, x + a, y + b, z + c)) w.apply({ x: x + a, y: y + b, z: z + c, id: AIR });
    }
  });
}
