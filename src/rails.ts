import { AIR, IS_FLOOR, IS_RAIL, RAIL } from './blocks';
import type { World } from './world';

/** Directions : 0 = +x, 1 = -x, 2 = +z, 3 = -z. L'opposée de d est d ^ 1. */
export const DX = [1, -1, 0, 0], DZ = [0, 0, 1, -1];
export interface End { d: number; up: boolean }
const e = (d: number, up = false): End => ({ d, up });
/** Les dix formes, dans l'ordre des identifiants : 2 droites, 4 pentes (vers 0 à 3), 4 virages. Ne jamais les réordonner. */
export const SHAPES: readonly (readonly [End, End])[] = [
  [e(2), e(3)], [e(0), e(1)],
  [e(0, true), e(1)], [e(1, true), e(0)], [e(2, true), e(3)], [e(3, true), e(2)],
  [e(0), e(2)], [e(0), e(3)], [e(1), e(2)], [e(1), e(3)],
];
export const isSlope = (s: number) => s >= 2 && s < 6;
export const isCurve = (s: number) => s >= 6;
export const railLength = (s: number) => (isSlope(s) ? Math.SQRT2 : isCurve(s) ? Math.PI / 4 : 1);
/** Forme du rail dans cette case, ou -1. */
export const railAt = (w: World, x: number, y: number, z: number): number => { const id = w.get(x, y, z); return IS_RAIL[id] ? id - RAIL : -1; };

/** Point de la voie dans la case, de l'extrémité `a` (t = 0) à l'extrémité `b` (t = 1). */
export function railPoint(a: End, b: End, t: number): [number, number, number] {
  const y = (a.up ? 1 : 0) * (1 - t) + (b.up ? 1 : 0) * t;
  if ((a.d ^ 1) === b.d) return [0.5 + 0.5 * (DX[a.d] * (1 - t) + DX[b.d] * t), y, 0.5 + 0.5 * (DZ[a.d] * (1 - t) + DZ[b.d] * t)];
  const q = (t * Math.PI) / 2, c = (1 - Math.cos(q)) / 2, s = (1 - Math.sin(q)) / 2;
  return [0.5 + DX[b.d] * c + DX[a.d] * s, y, 0.5 + DZ[b.d] * c + DZ[a.d] * s];
}

export interface Link { x: number; y: number; z: number; shape: number; end: number }
/** Rail raccordé à cette extrémité : il doit arriver au même bord, à la même hauteur. */
export function link(w: World, x: number, y: number, z: number, end: End): Link | null {
  const nx = x + DX[end.d], nz = z + DZ[end.d], h = y + (end.up ? 1 : 0);
  for (const up of [false, true]) {
    const ny = up ? h - 1 : h, shape = railAt(w, nx, ny, nz);
    if (shape < 0) continue;
    const i = SHAPES[shape].findIndex(q => q.d === (end.d ^ 1) && q.up === up);
    if (i >= 0) return { x: nx, y: ny, z: nz, shape, end: i };
  }
  return null;
}
const fit = (need: End[]) => (need.length > 2 ? -1 : SHAPES.findIndex(s => need.every(n => s.some(q => q.d === n.d && q.up === n.up))));

interface Join { x: number; y: number; z: number; shape: number; value: number }
/** Le voisin de ce côté peut-il se raccorder, quitte à changer de forme sans perdre ses raccords ? */
function join(w: World, x: number, y: number, z: number, end: End): Join | null {
  const nx = x + DX[end.d], nz = z + DZ[end.d], h = y + (end.up ? 1 : 0);
  let best: Join | null = null;
  for (const up of [false, true]) {
    const ny = up ? h - 1 : h, now = railAt(w, nx, ny, nz);
    if (now < 0) continue;
    const want = { d: end.d ^ 1, up };
    const here = SHAPES[now].some(q => q.d === want.d && q.up === want.up);
    const kept = SHAPES[now].filter(q => q.d !== want.d && link(w, nx, ny, nz, q));
    const shape = here ? now : fit([...kept, want]);
    if (shape < 0) continue;
    // Tordre une voie déjà posée vaut un peu moins : deux voies parallèles restent séparées.
    const value = isCurve(shape) && !here ? 7 : 10;
    if (!best || value > best.value) best = { x: nx, y: ny, z: nz, shape, value };
  }
  return best;
}

/** Pose un rail : il choisit sa forme selon ses voisins, puis les voisins s'y raccordent. */
export function placeRail(w: World, x: number, y: number, z: number, yaw: number): boolean {
  if (!IS_FLOOR[w.get(x, y - 1, z)]) return false;
  const axis = Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)) ? 1 : 0;
  let top = -1, shape = 0, joins: Join[] = [];
  SHAPES.forEach((ends, s) => {
    const found = ends.map(q => join(w, x, y, z, q));
    if (ends.some((q, i) => q.up && !found[i])) return;
    const along = SHAPES[axis].some(q => q.d === ends[0].d);
    const score = found.reduce((n, j) => n + (j?.value ?? 0), 0) + (isCurve(s) ? 0 : 3 + (along ? 4 : 0))
      // Fermer une petite boucle entre deux bouts libres l'emporte sur continuer tout droit.
      + (found.every(j => j?.value === 7) ? 1 : 0);
    if (score > top) { top = score; shape = s; joins = found.filter(j => j !== null); }
  });
  if (!w.apply({ x, y, z, id: RAIL + shape })) return false;
  for (const j of joins) w.apply({ x: j.x, y: j.y, z: j.z, id: RAIL + j.shape });
  return true;
}

/** Un rail dont le sol disparaît s'enlève. */
export function watchRails(w: World): void {
  w.onEdit((edit, _before, origin) => {
    if (origin === 'local' && !IS_FLOOR[edit.id] && IS_RAIL[w.get(edit.x, edit.y + 1, edit.z)]) w.apply({ x: edit.x, y: edit.y + 1, z: edit.z, id: AIR });
  });
}
