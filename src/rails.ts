import { AIR, CROSS, DETECTOR, IS_FLOOR, IS_RAIL, IS_TURBO, RAIL, SWITCH, TURBO } from './blocks';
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

// ---- Aiguillages et croisements : des cases qui offrent deux voies au lieu d'une. ----
/** Direction à droite de quelqu'un qui avance vers d. */
export const RIGHT = [2, 3, 1, 0];
export const isSwitch = (id: number) => id >= SWITCH && id < SWITCH + 16;
export const isJunction = (id: number) => isSwitch(id) || id === CROSS;
/** Côté de l'entrée, côté de la voie déviée, et si celle-ci est choisie. */
export const switchState = (id: number) => { const s = id - SWITCH, trunk = s & 3, right = !!(s & 4); return { trunk, right, side: RIGHT[trunk ^ 1] ^ (right ? 0 : 1), turned: !!(s & 8) }; };
/** Le même aiguillage, réglé sur l'autre voie. */
export const flipped = (id: number) => SWITCH + ((id - SWITCH) ^ 8);
/** Forme à plat qui relie deux côtés. */
const flat = (a: number, b: number) => SHAPES.findIndex(s => s.every(q => !q.up && (q.d === a || q.d === b)));
const NO_ROUTE: readonly number[] = [];
const ROUTES: (readonly number[])[] = [];
SHAPES.forEach((_, s) => { ROUTES[RAIL + s] = ROUTES[TURBO + s] = ROUTES[DETECTOR + s] = ROUTES[DETECTOR + 10 + s] = [s]; });
for (let i = 0; i < 16; i++) {
  const { trunk, side, turned } = switchState(SWITCH + i), both = [flat(trunk, trunk ^ 1), flat(trunk, side)];
  ROUTES[SWITCH + i] = turned ? both.reverse() : both;
}
ROUTES[CROSS] = [0, 1];
/** Voies offertes par ce bloc, celle qui est choisie en premier ; vide si ce n'est pas un rail. */
export const routesOf = (id: number): readonly number[] => ROUTES[id] ?? NO_ROUTE;
/** Premier identifiant de cette sorte de rail, dans son état : ordinaire, turbo, détecteur libre ou occupé. */
export const railKind = (id: number): number => (IS_TURBO[id] ? TURBO : id >= DETECTOR + 10 ? DETECTOR + 10 : id >= DETECTOR ? DETECTOR : RAIL);
/** Forme (principale) du rail dans cette case, ou -1. */
export const railAt = (w: World, x: number, y: number, z: number): number => routesOf(w.get(x, y, z))[0] ?? -1;
/** Lanterne de l'aiguillage : poteau au bord, côté entrée, à l'opposé de la voie déviée, en seizièmes. Elle dépasse au-dessus de la case. */
export function signalBoxes(id: number): [number, number, number, number, number, number][] {
  const { trunk, side } = switchState(id);
  const box = (deep: number, wide: number, y0: number, y1: number, near: number): [number, number, number, number, number, number] => {
    // `near` : distance au bord de l'entrée.
    const span = (d: number, from: number, to: number) => (DX[d] + DZ[d] > 0 ? [16 - to, 16 - from] : [from, to]);
    const a = span(trunk, near, near + deep), b = span(side ^ 1, 0, wide), [x, z] = DX[trunk] ? [a, b] : [b, a];
    return [x[0], y0, z[0], x[1], y1, z[1]];
  };
  return [box(1, 1, 0, 17, 2.5), box(4, 4, 17, 21, 1)];
}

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
    const ny = up ? h - 1 : h;
    // Par l'entrée d'un aiguillage, on prend la voie choisie ; par une autre branche, celle qui en part.
    for (const shape of routesOf(w.get(nx, ny, nz))) {
      const i = SHAPES[shape].findIndex(q => q.d === (end.d ^ 1) && q.up === up);
      if (i >= 0) return { x: nx, y: ny, z: nz, shape, end: i };
    }
  }
  return null;
}
const fit = (need: End[]) => (need.length > 2 ? -1 : SHAPES.findIndex(s => need.every(n => s.some(q => q.d === n.d && q.up === n.up))));

interface Join { x: number; y: number; z: number; id: number; value: number }
/** Côtés reliés par une jonction. */
const sides = (id: number) => (id === CROSS ? [0, 1, 2, 3] : [switchState(id).trunk, switchState(id).trunk ^ 1, switchState(id).side]);
/** Identifiant de cette jonction une fois raccordée vers d : la voie déviée change de côté si elle ne menait nulle part. -1 si impossible. */
function openTo(w: World, x: number, y: number, z: number, id: number, d: number): number {
  if (sides(id).includes(d)) return id;
  return link(w, x, y, z, e(switchState(id).side)) ? -1 : SWITCH + ((id - SWITCH) ^ 4);
}
/** Le voisin de ce côté peut-il se raccorder, quitte à changer de forme sans perdre ses raccords ? */
function join(w: World, x: number, y: number, z: number, end: End): Join | null {
  const nx = x + DX[end.d], nz = z + DZ[end.d], h = y + (end.up ? 1 : 0);
  let best: Join | null = null;
  for (const up of [false, true]) {
    const ny = up ? h - 1 : h, id = w.get(nx, ny, nz), now = railAt(w, nx, ny, nz);
    if (now < 0) continue;
    if (isJunction(id)) {
      const next = up ? -1 : openTo(w, nx, ny, nz, id, end.d ^ 1), value = next === id ? 10 : 7;
      if (next >= 0 && (!best || value > best.value)) best = { x: nx, y: ny, z: nz, id: next, value };
      continue;
    }
    const want = { d: end.d ^ 1, up };
    const here = SHAPES[now].some(q => q.d === want.d && q.up === want.up);
    const kept = SHAPES[now].filter(q => q.d !== want.d && link(w, nx, ny, nz, q));
    const shape = here ? now : fit([...kept, want]);
    if (shape < 0) continue;
    // Tordre une voie déjà posée vaut un peu moins : deux voies parallèles restent séparées.
    const value = isCurve(shape) && !here ? 7 : 10;
    if (!best || value > best.value) best = { x: nx, y: ny, z: nz, id: railKind(id) + shape, value };
  }
  return best;
}

/** Pose un rail, ordinaire ou turbo (`kind`) : il choisit sa forme selon ses voisins, puis les voisins s'y raccordent. */
export function placeRail(w: World, x: number, y: number, z: number, yaw: number, kind = RAIL): boolean {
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
  if (!w.apply({ x, y, z, id: kind + shape })) return false;
  for (const j of joins) w.apply({ x: j.x, y: j.y, z: j.z, id: j.id });
  return true;
}

/** Change la sorte d'un rail (ordinaire, turbo, détecteur) sans toucher à sa forme. Faux s'il l'est déjà, ou si c'est une jonction. */
export function convertRail(w: World, x: number, y: number, z: number, kind: number): boolean {
  const id = w.get(x, y, z), from = railKind(id);
  if (!IS_RAIL[id] || isJunction(id) || from === kind || (kind === DETECTOR && from === DETECTOR + 10)) return false;
  return w.apply({ x, y, z, id: kind + id - from });
}

/**
 * Pose un aiguillage ou un croisement, dans une case libre ou à la place d'un rail plat.
 * L'aiguillage s'oriente selon les rails voisins et garde le trajet du rail remplacé ;
 * s'il reste un doute, l'entrée est du côté du joueur.
 */
export function placeJunction(w: World, x: number, y: number, z: number, yaw: number, kind: number): 'ok' | 'floor' | 'slope' {
  if (!IS_FLOOR[w.get(x, y - 1, z)]) return 'floor';
  const old = railAt(w, x, y, z);
  if (isSlope(old)) return 'slope';
  let top = -Infinity, id = kind, joins: Join[] = [];
  for (let i = 0; i < (kind === SWITCH ? 8 : 1); i++) {
    const found = sides(kind + i).map(d => join(w, x, y, z, e(d)));
    let score = found.reduce((n, j) => n + (j?.value ?? 0), 0), next = kind + i;
    if (kind === SWITCH) {
      const { trunk, right } = switchState(next), route = routesOf(next).indexOf(old);
      score += 2 * (Math.sin(yaw) * DX[trunk] + Math.cos(yaw) * DZ[trunk]) + (right ? 0.1 : 0) + (route >= 0 ? 5 : 0);
      if (route === 1) next = flipped(next);
    }
    if (score > top) { top = score; id = next; joins = found.filter(j => j !== null); }
  }
  w.apply({ x, y, z, id });
  for (const j of joins) w.apply({ x: j.x, y: j.y, z: j.z, id: j.id });
  return 'ok';
}

/** Un rail dont le sol disparaît s'enlève. */
export function watchRails(w: World): void {
  w.onEdit((edit, _before, origin) => {
    if (origin === 'local' && !IS_FLOOR[edit.id] && IS_RAIL[w.get(edit.x, edit.y + 1, edit.z)]) w.apply({ x: edit.x, y: edit.y + 1, z: edit.z, id: AIR });
  });
}
