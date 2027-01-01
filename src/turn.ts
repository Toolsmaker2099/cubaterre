import { AIR, BED, BEDS, CHAIR, DOOR, GATE, HEARTH, IS_FREE, itemOf, SHELF, SIGN, SIGNAL, SOFA, SOFAS, STAIRS } from './blocks';
import { bedPair, isBed } from './objects';
import { QUARTER, turnId } from './pattern';
import { DX, DZ } from './rails';
import type { Placed } from './shapes';
import type { World } from './world';

/** Objets que le bouton « Tourner » fait pivoter avant de les poser. Les autres suivent un mur, une voie ou un fossé. */
const AHEAD: [from: number, n: number][] = [[BED, 8 * BEDS.length], [CHAIR, 4], [SOFA, 4 * SOFAS.length], [SHELF, 4], [STAIRS, 32], [HEARTH, 8], [SIGNAL, 8], [DOOR, 32], [GATE, 8], [SIGN, 8]];
const among = (list: typeof AHEAD, id: number) => list.some(([from, n]) => id >= from && id < from + n);
export const turnsAhead = (item: number): boolean => among(AHEAD, item);
/** Déjà posés, une porte garde le sens de son mur et un panneau mural aussi. */
export const turnsPlaced = (id: number): boolean => among(AHEAD.slice(0, 7), id);
/** Blocs à écrire pour tourner cet objet d'un quart de tour, ou null sans la place. Un lit pivote autour de ses pieds. */
export function quarter(w: World, x: number, y: number, z: number): Placed[] | null {
  const id = w.get(x, y, z);
  if (!isBed(id)) return [{ x, y, z, id: turnId(id, QUARTER) }];
  const other = bedPair(w, x, y, z), s = id - BED, item = itemOf(id);
  if (!other) return null;
  const [foot, head] = s & 4 ? [other, { x, z }] : [{ x, z }, other];
  let d = s & 3;
  for (let n = 0; n < 3; n++) {
    d = QUARTER.m[d];
    const hx = foot.x + DX[d], hz = foot.z + DZ[d];
    if (!IS_FREE[w.get(hx, y, hz)] || !w.solid(hx, y - 1, hz)) continue;
    return [{ x: foot.x, y, z: foot.z, id: item + d }, { x: hx, y, z: hz, id: item + d + 4 }, { x: head.x, y, z: head.z, id: AIR }];
  }
  return null;
}
