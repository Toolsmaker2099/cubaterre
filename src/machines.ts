import { AIR, AND, BARRIER, BELL, BLOCKS, BOMBS, BRIDGE, BUTTON, CABLE, DELAYS, DETECTOR, IS_ACTIVE, IS_OPAQUE, IS_SOURCE, LEVER, LIFT, PLATE, POST, SIGNAL, T, TIMER, TOGGLE, DOOR } from './blocks';
import { carries, flip, isLit } from './objects';
import { DX, DZ, flipped, isSwitch, switchState } from './rails';
import { box, canOpen, facing, fixed, isOpen, register, registerItem, toggle, turned, type Near, type Part, type Placed, type Target } from './shapes';
import type { Vec, World } from './world';

/**
 * Mécanismes : formes, pose, chute et mouvements. Ce qui les relie est dans circuit.ts.
 * Le pont-levis, la barrière et l'ascenseur occupent toutes leurs cases dès la pose, même là où ils ne sont pas : bouger ne fait que
 * changer l'état de ces cases. Rien ne peut donc leur barrer la route, et un visiteur peut les actionner comme une porte.
 */
const between = (id: number, from: number, n: number) => id >= from && id < from + n;
export const isLever = (id: number) => between(id, LEVER, 16), isButton = (id: number) => between(id, BUTTON, 10), isPlate = (id: number) => between(id, PLATE, 2);
export const isBell = (id: number) => between(id, BELL, 2), isSignal = (id: number) => between(id, SIGNAL, 8), isTimer = (id: number) => between(id, TIMER, 12);
export const isLogic = (id: number) => between(id, AND, DETECTOR - AND), isDetector = (id: number) => between(id, DETECTOR, 20);
export const isLift = (id: number) => between(id, LIFT, 3), isBridge = (id: number) => between(id, BRIDGE, 24), isBarrier = (id: number) => between(id, BARRIER, 16);
/** Une commande ou un bloc logique, dans l'autre état. */
export const switchedOn = (id: number, on: boolean): number => {
  if ((IS_ACTIVE[id] === 1) === on) return id;
  const step = isLever(id) ? 8 : isButton(id) ? 5 : isTimer(id) ? 6 : isDetector(id) ? 10 : 1;
  return id + (on ? step : -step);
};
export const delayOf = (id: number) => DELAYS[(id - TIMER) % 6];

const NONE: readonly Part[] = [], RED = T.concrete + 4, WHITE = T.concrete, YELLOW = T.concrete + 6, BLACK = T.concrete + 2;
const lit = (p: Part): Part => ({ ...p, glow: 1 });

// ---- Levier : un manche qui penche d'un côté ou de l'autre. ----
for (let i = 0; i < 16; i++) {
  const on = i & 8, s = on ? 1 : -1;
  const across = (a: number, b: number) => (s > 0 ? [8 + a, 8 + b] : [8 - b, 8 - a]);
  const parts = i & 4
    ? [box(13.5, 4, 5, 16, 12, 11), ...[0, 1, 2].map(k => { const [lo, hi] = across(-1 + k * 1.8, 1 + k * 1.8); return box(11.8 - k * 1.8, 16 - hi, 7.2, 13.6 - k * 1.8, 16 - lo, 8.8, T.timber); }), (([lo, hi]) => box(6, 16 - hi, 6.7, 8.6, 16 - lo, 9.3, RED))(across(3.4, 6))]
    : [box(4, 0, 5, 12, 2.5, 11), ...[0, 1, 2, 3].map(k => { const [lo, hi] = across(-1 + k * 1.5, 1 + k * 1.5); return box(lo, 2.5 + k * 2, 7.2, hi, 4.5 + k * 2, 8.8, T.timber); }), (([lo, hi]) => box(lo, 9.8, 6.7, hi, 12.4, 9.3, RED))(across(4, 6.6))];
  register(LEVER + i, fixed(turned(parts, i & 3), NONE, turned([i & 4 ? box(6, 1, 4, 16, 15, 12) : box(1, 0, 4, 15, 13, 12)], i & 3)));
}
// ---- Bouton et plaque ----
for (let i = 0; i < 10; i++) {
  const down = i >= 5, m = i % 5, cap = (p: Part) => (down ? lit(p) : p);
  register(BUTTON + i, m ? fixed(turned([box(15, 4.5, 4.5, 16, 11.5, 11.5), cap(box(down ? 14.4 : 13, 6, 6, 15, 10, 10, RED))], m - 1), NONE, turned([box(12, 3, 3, 16, 13, 13)], m - 1))
    : fixed([box(4.5, 0, 4.5, 11.5, 1, 11.5), cap(box(6, 1, 6, 10, down ? 1.6 : 3, 10, RED))], NONE, [box(3, 0, 3, 13, 4, 13)]));
}
for (let i = 0; i < 2; i++) register(PLATE + i, fixed([box(1, 0, 1, 15, i ? 0.5 : 1, 15, T.iron), box(2.5, 0, 2.5, 13.5, i ? 0.8 : 2, 13.5)], NONE, [box(1, 0, 1, 15, 2, 15)]));
// ---- Sonnette et feu ----
for (let i = 0; i < 2; i++) {
  const dome = [box(4.5, 2, 4.5, 11.5, 4, 11.5), box(5, 4, 5, 11, 8, 11), box(6, 8, 6, 10, 9.5, 10)];
  register(BELL + i, fixed([box(3.5, 0, 3.5, 12.5, 2, 12.5, T.timber), ...dome.map(p => (i ? lit(p) : p)), box(7.2, 9.5, 7.2, 8.8, 11, 8.8, T.iron)], NONE, [box(3.5, 0, 3.5, 12.5, 11, 12.5)]));
}
for (let i = 0; i < 8; i++) {
  const red = i & 4, lamp = (y: number, on: boolean, tex: number) => [[5.2, 6], [9.5, 10.3]].map(([a, b]) => (on ? lit(box(a, y, 6, b, y + 3.6, 10, tex)) : box(a, y, 6, b, y + 3.6, 10, T.soot)));
  register(SIGNAL + i, fixed(turned([box(5, 0, 5, 11, 1.5, 11), box(7, 1.5, 7, 9, 6, 9), box(6, 5.5, 4.5, 9.5, 16, 11.5, BLACK), ...lamp(11.2, !!red, RED), ...lamp(6.6, !red, T.signalGo)], i & 3), [box(5, 0, 5, 11, 16, 11)]));
}
// ---- Ascenseur : quatre montants, et la plateforme dans une seule case de la cage. ----
const GUIDES = [0, 14.6].flatMap(x => [0, 14.6].map(z => box(x, 0, z, x + 1.4, 16, z + 1.4))), CELL = [box(0, 0, 0, 16, 16, 16)];
/** Hauteur du dessus de la plateforme dans sa case. */
export const liftTop = (id: number) => (id === LIFT + 2 ? 11 : 3) / 16;
register(LIFT, fixed(GUIDES, NONE, CELL));
for (const [i, h] of [[1, 0], [2, 8]]) { const floor = [box(0.7, h, 0.7, 15.3, h + 2, 15.3, YELLOW), box(1.4, h + 2, 1.4, 14.6, h + 3, 14.6, T.planks)]; register(LIFT + i, fixed([...GUIDES, ...floor], [box(0, h, 0, 16, h + 3, 16)], CELL)); }
registerItem(LIFT, [...GUIDES, box(0.7, 0, 0.7, 15.3, 2, 15.3, YELLOW), box(1.4, 2, 1.4, 14.6, 3, 14.6, T.planks)]);
// ---- Pont-levis ----
const DECK = [box(0, 13, 0, 16, 16, 16), box(0, 11.5, 1, 16, 13, 3, T.timber), box(0, 11.5, 13, 16, 13, 15, T.timber)], STAND = [box(0, 0, 0, 3, 16, 16), box(3, 0, 1, 4.5, 16, 3, T.timber), box(3, 0, 13, 4.5, 16, 15, T.timber)];
for (let i = 0; i < 24; i++) {
  const here = i & 4, kind = i >> 3, parts = kind === 0 ? [...(here ? DECK : STAND), box(0, 12, 0, 1.5, 14, 16, T.iron)] : !here ? NONE : kind === 1 ? DECK : STAND;
  register(BRIDGE + i, fixed(turned(parts, i & 3)));
}
registerItem(BRIDGE, turned([box(0, 0, 0, 3, 16, 16), box(3, 0, 1, 4.5, 16, 3, T.timber), box(3, 0, 13, 4.5, 16, 15, T.timber), box(0, 0, 0, 16, 2, 16)], 2));
// ---- Barrière de passage : un bras rayé. ----
const stripes = (n: number, at: (k: number) => Part) => Array.from({ length: n }, (_, k) => ({ ...at(k), tex: k % 2 ? WHITE : RED }));
const FOOT = [box(4, 0, 4, 12, 2, 12), box(6, 2, 6, 10, 14, 10)], ARM = stripes(4, k => box(4 * k, 10, 7, 4 * k + 4, 13, 9));
for (let i = 0; i < 16; i++) {
  const shut = i & 4;
  // Levé, le bras dépasse au-dessus du pied : un simple dessin, que l'on traverse.
  const parts = i & 8 ? (shut ? ARM : NONE) : [...FOOT, ...(shut ? [box(3, 9, 6, 6, 14, 10), ...ARM.slice(2)] : [box(6, 5, 10, 10, 9, 11.5), ...stripes(6, k => box(7, 9 + 5 * k, 10, 9, 14 + 5 * k, 12))])];
  register(BARRIER + i, fixed(turned(parts, i & 3), i & 8 ? turned([box(0, 0, 6, 16, 24, 10)], i & 3) : [box(5, 0, 5, 11, 24, 11)], i & 8 ? undefined : [box(4, 0, 4, 12, 16, 12)]));
}
registerItem(BARRIER, turned([...FOOT, box(3, 9, 6, 6, 14, 10), ...ARM.slice(2), ...ARM.map(p => ({ ...p, b: [p.b[0] + 16, p.b[1], p.b[2], p.b[3] + 16, p.b[4], p.b[5]] as const }))], 0));

// ---- Pose ----
const wallOf = (id: number) => (isLever(id) && (id - LEVER) & 4 ? (id - LEVER) & 3 : isButton(id) ? ((id - BUTTON) % 5) - 1 : -1);
function held(id: number, near: Near): boolean {
  const wall = wallOf(id);
  if (wall >= 0) return IS_OPAQUE[near(wall)] === 1;
  return !(isLever(id) || isButton(id) || isPlate(id) || isBell(id) || isSignal(id) || (isBarrier(id) && id < BARRIER + 8)) || carries(near(5));
}
const LONGEST = 8;
/** Blocs à écrire pour poser ce mécanisme, la raison d'un refus, ou null si ce n'en est pas un. Un rail détecteur se pose comme un rail. */
export function planMachine(w: World, item: number, hit: Target, yaw: number, free: (x: number, y: number, z: number) => boolean): Placed[] | string | null {
  if (item < LEVER || item >= CABLE || isDetector(item)) return null;
  const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz, d = facing(yaw), at = { x, y, z }, near = w.near(x, y, z);
  if (item === LIFT) {
    // Toucher la cage avec un ascenseur en main l'agrandit d'un étage.
    if (isLift(hit.id)) { const top = shaft(w, hit).top + 1; return free(hit.x, top, hit.z) && !isLift(w.get(hit.x, top + 1, hit.z)) ? [{ x: hit.x, y: top, z: hit.z, id: LIFT }] : 'Pas de place au-dessus de la cage.'; }
    const up = isLift(near(4)), down = isLift(near(5));
    return !free(x, y, z) ? [] : up && down ? 'Laisse un bloc entre deux ascenseurs.' : [{ ...at, id: up || down ? LIFT : LIFT + 1 }];
  }
  if (item === BRIDGE) {
    // On vise le bord du fossé : le dessus du dernier bloc, ou son côté.
    const side = hit.nx || hit.nz, e = hit.nx ? (hit.nx > 0 ? 0 : 1) : hit.nz ? (hit.nz > 0 ? 2 : 3) : d, o = side ? at : { x: hit.x + DX[d], y: hit.y, z: hit.z + DZ[d] };
    const open = (k: number) => free(o.x + DX[e] * k, o.y, o.z + DZ[e] * k);
    let n = 0, up = 1;
    while (n <= LONGEST && open(n)) n++;
    if (n > LONGEST) n = 5;
    if (n < 2) return 'Un pont-levis se pose au bord du vide : vise le bord, face au fossé.';
    while (up < n && free(o.x, o.y + up, o.z)) up++;
    if (up < n) return `Il faut ${n} blocs de haut libres pour relever ce pont.`;
    return [{ ...o, id: BRIDGE + e }, ...Array.from({ length: n - 1 }, (_, k) => k + 1).flatMap(k => [{ x: o.x + DX[e] * k, y: o.y, z: o.z + DZ[e] * k, id: BRIDGE + 8 + e }, { x: o.x, y: o.y + k, z: o.z, id: BRIDGE + 20 + e }])];
  }
  if (!free(x, y, z)) return [];
  if (item === BARRIER) {
    if (!held(item, near)) return 'Il faut un bloc solide en dessous.';
    let n = 1;
    while (n <= 6 && free(x + DX[d] * n, y, z + DZ[d] * n)) n++;
    // Sans rien au bout, le bras fait trois blocs.
    n = n > 6 ? 4 : n;
    return n < 2 ? 'Il faut de la place devant toi pour le bras.' : [{ ...at, id: BARRIER + d }, ...Array.from({ length: n - 1 }, (_, k) => ({ x: x + DX[d] * (k + 1), y, z: z + DZ[d] * (k + 1), id: BARRIER + 8 + d }))];
  }
  if (item === SIGNAL) return held(item, near) ? [{ ...at, id: SIGNAL + (d ^ 1) }] : 'Il faut un bloc solide en dessous.';
  const wall = hit.nx ? (hit.nx > 0 ? 1 : 0) : hit.nz ? (hit.nz > 0 ? 3 : 2) : -1;
  if (item === LEVER || item === BUTTON) {
    const on = (e: number) => (item === LEVER ? LEVER + 4 + e : BUTTON + 1 + e), flat = item === LEVER ? LEVER + d : BUTTON;
    const id = [...(wall >= 0 ? [on(wall)] : []), flat, ...[d, 0, 1, 2, 3].map(on)].find(q => held(q, near));
    return id === undefined ? `${BLOCKS[item].name} : à poser sur un bloc solide ou contre un mur.` : [{ ...at, id }];
  }
  return held(item, near) ? [{ ...at, id: item }] : 'Il faut un bloc solide en dessous.';
}

// ---- Parties d'un même objet ----
/** Bas et haut de la cage d'ascenseur qui contient cette case. */
export function shaft(w: World, p: Vec): { low: number; top: number } {
  let low = p.y, top = p.y;
  while (isLift(w.get(p.x, low - 1, p.z))) low--;
  while (isLift(w.get(p.x, top + 1, p.z))) top++;
  return { low, top };
}
const same = (a: Vec, b: Vec) => a.x === b.x && a.y === b.y && a.z === b.z;
/** Case qui représente l'objet entier : c'est elle que désigne un câble. */
export function anchor(w: World, p: Vec): Vec {
  const id = w.get(p.x, p.y, p.z);
  let { x, y, z } = p;
  if (between(id, DOOR, 32) && (id - DOOR) & 8) y--;
  else if (between(id, POST, 6)) y -= (id - POST) % 3;
  else if (isLift(id)) y = shaft(w, p).low;
  else if (isBridge(id) || isBarrier(id)) {
    const [from, n] = isBridge(id) ? [BRIDGE, 24] : [BARRIER, 16], d = (id - from) & 3, kind = (id - from) >> 3;
    for (let k = 0; k < 10 && kind; k++) {
      const q = w.get(x, y, z);
      if (!between(q, from, n) || (q - from) >> 3 === 0) break;
      if (kind === 2) y--; else { x -= DX[d]; z -= DZ[d]; }
    }
  }
  return { x, y, z };
}
/** Toutes les cases d'un pont-levis ou d'une barrière, à partir de son pied. */
function pieces(w: World, a: Vec, id = w.get(a.x, a.y, a.z)): Placed[] {
  const bridge = isBridge(id), from = bridge ? BRIDGE : BARRIER, d = (id - from) & 3, out: Placed[] = [{ ...a, id }];
  const walk = (kind: number, dx: number, dy: number, dz: number) => { for (let k = 1; k < 10; k++) { const p = { x: a.x + dx * k, y: a.y + dy * k, z: a.z + dz * k }, q = w.get(p.x, p.y, p.z); if ((q - from) >> 3 !== kind || ((q - from) & 3) !== d) break; out.push({ ...p, id: q }); } };
  walk(1, DX[d], 0, DZ[d]);
  if (bridge) walk(2, 0, 1, 0);
  return out;
}

// ---- Mouvements ----
/** Ce qu'un câble peut commander. */
export const isTarget = (id: number) => canOpen(id) || TOGGLE[id] > 0 || isSwitch(id) || id in BOMBS || isBell(id) || isSignal(id) || isLogic(id) || isLift(id) || isBridge(id) || isBarrier(id);
export const isDown = (id: number) => (isBridge(id) || isBarrier(id)) && ((id - (isBridge(id) ? BRIDGE : BARRIER)) & 4) > 0;
/** Blocs à écrire pour mettre cet objet en marche ou à l'arrêt ; vide s'il y est déjà. L'ascenseur, les explosifs et la minuterie sont dans circuit.ts. */
export function move(w: World, a: Vec, on: boolean): Placed[] {
  const id = w.get(a.x, a.y, a.z);
  if (canOpen(id)) return isOpen(id) === on ? [] : toggle(w, a.x, a.y, a.z, [-Math.PI / 2, Math.PI / 2, Math.PI, 0][(id - DOOR) & 3]);
  if (TOGGLE[id]) return isLit(id) === on ? [] : flip(w, a.x, a.y, a.z);
  if (isSwitch(id)) return switchState(id).turned === on ? [] : [{ ...a, id: flipped(id) }];
  if (isBell(id)) return [{ ...a, id: BELL + (on ? 1 : 0) }].filter(p => p.id !== id);
  if (isSignal(id)) return [{ ...a, id: SIGNAL + ((id - SIGNAL) & 3) + (on ? 4 : 0) }].filter(p => p.id !== id);
  if (isLogic(id)) return switchedOn(id, on) === id ? [] : [{ ...a, id: switchedOn(id, on) }];
  if (isBarrier(id)) return isDown(id) === on ? [] : pieces(w, a).map(p => ({ ...p, id: BARRIER + ((p.id - BARRIER) ^ 4) }));
  if (isBridge(id)) {
    if (isDown(id) === on) return [];
    // Des ponts côte à côte n'en font qu'un, plus large.
    const d = (id - BRIDGE) & 3, e = d < 2 ? 2 : 0, all = [a];
    for (const s of [e, e ^ 1]) for (let k = 1; k < 16 && w.get(a.x + DX[s] * k, a.y, a.z + DZ[s] * k) === id; k++) all.push({ x: a.x + DX[s] * k, y: a.y, z: a.z + DZ[s] * k });
    return all.flatMap(q => pieces(w, q)).map(p => ({ ...p, id: BRIDGE + ((p.id - BRIDGE) ^ 4) }));
  }
  return [];
}
/** Cages d'ascenseur qui bougent ensemble : côte à côte, de même hauteur. */
export function lifts(w: World, a: Vec): Vec[] {
  const { low, top } = shaft(w, a), out = [{ x: a.x, y: low, z: a.z }], seen = new Set([`${a.x},${a.z}`]);
  for (let i = 0; i < out.length && out.length < 25; i++) for (let d = 0; d < 4; d++) {
    const n = { x: out[i].x + DX[d], y: low, z: out[i].z + DZ[d] }, k = `${n.x},${n.z}`;
    if (seen.has(k) || !isLift(w.get(n.x, low, n.z))) continue;
    seen.add(k);
    const s = shaft(w, n);
    if (s.low === low && s.top === top) out.push(n);
  }
  return out;
}
/** Position de la plateforme en demi-blocs depuis le bas de la cage, ou -1. */
export function platform(w: World, a: Vec, top: number): number { for (let y = a.y; y <= top; y++) { const s = w.get(a.x, y, a.z) - LIFT; if (s > 0) return (y - a.y) * 2 + s - 1; } return -1; }

/** Un mécanisme qui perd son appui, ou une partie de lui-même, s'enlève. */
export function watchMachines(w: World): void {
  w.onEdit((edit, before, origin) => {
    if (origin !== 'local') return;
    const { x, y, z, id } = edit, clear = (p: Vec) => w.apply({ x: p.x, y: p.y, z: p.z, id: AIR });
    for (const [is, from] of [[isBridge, BRIDGE], [isBarrier, BARRIER]] as const) if (is(before) && !is(id)) {
      const d = (before - from) & 3, kind = (before - from) >> 3, base = { x, y, z };
      for (let k = 0; k < 10 && kind; k++) { if (kind === 2) base.y--; else { base.x -= DX[d]; base.z -= DZ[d]; } const q = w.get(base.x, base.y, base.z); if (!is(q) || (q - from) >> 3 === 0) break; }
      const foot = kind ? w.get(base.x, base.y, base.z) : before;
      if (is(foot) && (foot - from) >> 3 === 0) {
        // Le pied part en premier : plus rien ne cherche ensuite les morceaux un par un.
        const all = piecesAround(w, base, foot, { x, y, z });
        for (const p of all) if (!same(p, edit) && is(w.get(p.x, p.y, p.z))) clear(p);
      }
    }
    // Une cage coupée en deux garde une plateforme de chaque côté.
    if (isLift(before) && !isLift(id)) for (const dy of [1, -1]) if (isLift(w.get(x, y + dy, z))) {
      const { low, top } = shaft(w, { x, y: y + dy, z });
      if (platform(w, { x, y: low, z }, top) < 0) w.apply({ x, y: low, z, id: LIFT + 1 });
    }
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const q = w.get(x + a, y + b, z + c);
      if (q >= LEVER && q < CABLE && !held(q, w.near(x + a, y + b, z + c))) clear({ x: x + a, y: y + b, z: z + c });
    }
  });
}
/** Comme `pieces`, mais en sautant par-dessus la case `hole` qui vient d'être enlevée. */
function piecesAround(w: World, a: Vec, id: number, hole: Vec): Vec[] {
  const from = isBridge(id) ? BRIDGE : BARRIER, d = (id - from) & 3, out: Vec[] = [a];
  const walk = (kind: number, dx: number, dy: number, dz: number) => { for (let k = 1; k < 10; k++) { const p = { x: a.x + dx * k, y: a.y + dy * k, z: a.z + dz * k }, q = w.get(p.x, p.y, p.z); if (!same(p, hole) && ((q - from) >> 3 !== kind || ((q - from) & 3) !== d)) break; out.push(p); } };
  walk(1, DX[d], 0, DZ[d]);
  if (from === BRIDGE) walk(2, 0, 1, 0);
  return out;
}
export const isCommand = (id: number) => IS_SOURCE[id] === 1 && !isLogic(id);
/** Case prise par un mécanisme qui n'y est pas en ce moment : on n'y construit pas. */
export const reserved = (id: number) => (isBridge(id) || isBarrier(id)) && !BLOCKS[id].solid;
