import { AIR, BED, BRICKS, COBBLE, CONCRETE, DOOR, FENCE, FLUE, GLASS, HANGING_LAMP, HEARTH, LADDER, LANTERN, LOG, PLANKS, POST, RAIL, SIGN, SIGNAL, SLAB, STAIRS, STONE, TABLE_LAMP, TORCH, TRAPDOOR, WOOL } from './blocks';
import { roof, type Clip } from './pattern';

/** Modèles tout prêts, inventés pour Cubaterre. Ils sont dessinés pour un joueur qui regarde vers +z et entre par z = 0. */
export interface Model { name: string; /** Longueurs proposées, en blocs, s'il y a le choix. */ sizes?: number[]; /** Posé dans le sol, le plancher sous les pieds du joueur. */ sunk?: true; make(size: number): Clip }

class Draft {
  private map = new Map<string, number>();
  private notes: Clip['notes'] = [];
  set(x: number, y: number, z: number, id: number): this { this.map.set(`${x},${y},${z}`, id); return this; }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): this { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id); return this; }
  door(x: number, y: number, z: number, right = false): this { const id = DOOR + 2 + (right ? 16 : 0); return this.set(x, y, z, id).set(x, y + 1, z, id + 8); }
  write(x: number, y: number, z: number, text: string): this { this.notes.push([x, y, z, text]); return this; }
  post(x: number, y: number, z: number): this { return this.set(x, y, z, POST).set(x, y + 1, z, POST + 1).set(x, y + 2, z, POST + 2); }
  roof(x0: number, z0: number, x1: number, z1: number, y: number, matter: number, four = false): this { for (const c of roof({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, matter, four)) this.set(c.x, c.y, c.z, c.id); return this; }
  done(name: string): Clip {
    const all = [...this.map].map(([k, id]) => [...k.split(',').map(Number), id]), lo = [0, 1, 2].map(a => Math.min(...all.map(c => c[a]))), hi = [0, 1, 2].map(a => Math.max(...all.map(c => c[a])));
    return { name, base: -lo[1], w: hi[0] - lo[0] + 1, h: hi[1] - lo[1] + 1, d: hi[2] - lo[2] + 1, cells: all.flatMap(([x, y, z, id]) => [x - lo[0], y - lo[1], z - lo[2], id]), notes: this.notes.map(([x, y, z, t]) => [x - lo[0], y - lo[1], z - lo[2], t]) };
  }
}
const slab = (m: number) => SLAB + 2 * m, stair = (m: number, d: number, top = false) => STAIRS + 8 * m + d + (top ? 4 : 0);

/** Maison : soubassement en pavés, angles en rondins, toit de briques, cheminée et chambre. */
function house(): Clip {
  const m = new Draft();
  m.box(1, 0, 1, 9, 0, 8, COBBLE).box(2, 0, 2, 8, 0, 7, PLANKS).box(2, 1, 2, 8, 4, 7, AIR);
  for (const [x0, z0, x1, z1] of [[1, 1, 9, 1], [1, 8, 9, 8], [1, 1, 1, 8], [9, 1, 9, 8]]) m.box(x0, 1, z0, x1, 1, z1, COBBLE).box(x0, 2, z0, x1, 4, z1, PLANKS);
  for (const x of [1, 9]) for (const z of [1, 8]) m.box(x, 0, z, x, 4, z, LOG);
  m.roof(0, 0, 10, 9, 5, BRICKS);
  // Pignons en planches au-dessus des murs, avant-toit dehors.
  m.box(3, 2, 1, 3, 3, 1, GLASS).box(7, 2, 1, 7, 3, 1, GLASS).box(1, 2, 4, 1, 3, 5, GLASS).box(9, 2, 3, 9, 3, 4, GLASS).box(3, 2, 8, 4, 3, 8, GLASS);
  m.door(5, 1, 1).set(5, 0, 0, stair(1, 2)).set(4, 3, 0, TORCH + 1 + 2).set(6, 3, 0, TORCH + 1 + 2);
  // Cheminée contre le mur du fond, conduit au-dessus du toit.
  m.set(7, 1, 7, HEARTH + 3).box(7, 2, 7, 7, 9, 7, FLUE);
  m.set(2, 1, 6, BED + 2).set(2, 1, 7, BED + 6).set(3, 1, 7, FENCE).set(3, 2, 7, TABLE_LAMP);
  m.set(5, 1, 4, FENCE).set(5, 2, 4, slab(0)).set(4, 1, 4, stair(0, 1)).set(6, 1, 4, stair(0, 0)).box(4, 1, 5, 6, 1, 5, AIR);
  m.box(1, 5, 4, 9, 5, 4, PLANKS).set(5, 4, 4, HANGING_LAMP);
  return m.done('Maison');
}
/** Tour de guet ronde : trois étages reliés par une échelle, créneaux en haut. */
function tower(): Clip {
  const m = new Draft(), R = 4, inside = (x: number, z: number, r: number) => Math.hypot(x, z) <= r + 0.35, top = 13;
  for (let x = -R - 1; x <= R + 1; x++) for (let z = -R - 1; z <= R + 1; z++) {
    if (inside(x, z, R)) {
      const edge = !inside(x + 1, z, R) || !inside(x - 1, z, R) || !inside(x, z + 1, R) || !inside(x, z - 1, R);
      for (let y = 0; y < top; y++) m.set(x, y, z, edge ? (y % 4 === 0 ? COBBLE : STONE) : y % 4 === 0 ? PLANKS : AIR);
    }
    if (inside(x, z, R + 1)) { const rim = !inside(x + 1, z, R + 1) || !inside(x - 1, z, R + 1) || !inside(x, z + 1, R + 1) || !inside(x, z - 1, R + 1); m.set(x, top, z, rim ? COBBLE : PLANKS); if (rim) { m.set(x, top + 1, z, COBBLE); if ((x + z) & 1) m.set(x, top + 2, z, slab(2)); } }
  }
  for (let y = 1; y < top; y++) m.set(0, y, 3, LADDER + 2);
  m.set(0, top, 3, TRAPDOOR + 3 + 4);
  m.door(0, 1, -4).set(0, 0, -5, stair(2, 2));
  for (const y of [6, 10]) m.set(0, y, -4, GLASS).set(4, y, 0, GLASS).set(-4, y, 0, GLASS);
  for (const y of [3, 7, 11]) m.set(3, y, 0, TORCH + 1).set(-3, y, 0, TORCH + 2);
  m.set(0, top + 1, 0, FENCE).set(0, top + 2, 0, FENCE).set(0, top + 3, 0, WOOL + 4).set(1, top + 3, 0, WOOL + 4).set(1, top + 2, 0, WOOL + 5);
  return m.done('Tour de guet');
}
/** Pont en dos d'âne : tablier de planches, piles en pavés, garde-corps et lampadaires. */
function bridge(n: number): Clip {
  const m = new Draft(), up = 3;
  for (let z = 0; z < n; z++) {
    const k = Math.min(z, n - 1 - z), ramp = k < up, y = ramp ? k : up - 1;
    for (let x = 0; x < 5; x++) { m.set(x, y, z, ramp ? stair(0, z < n / 2 ? 2 : 3) : PLANKS); for (let q = 1; q <= 3; q++) m.set(x, y + q, z, AIR); if (ramp) for (let q = 0; q < y; q++) m.set(x, q, z, COBBLE); }
    for (const x of [0, 4]) {
      m.set(x, y, z, ramp ? COBBLE : LOG).set(x, y + 1, z, FENCE);
      if (!ramp && (k - up) % 6 === 0) for (let q = -4; q < y; q++) m.set(x, q, z, COBBLE);
    }
    if (!ramp && (k - up) % 6 === 3) for (const x of [0, 4]) m.post(x, y + 1, z);
  }
  return m.done('Pont');
}
/** Gare : une voie, un quai couvert, des bancs et le nom de la gare. */
function station(): Clip {
  const m = new Draft(), n = 17;
  m.box(0, 0, 0, n - 1, 0, 1, COBBLE).box(0, 1, 0, n - 1, 5, 7, AIR);
  for (let x = 0; x < n; x++) m.set(x, 1, 1, RAIL + 1);
  m.box(0, 0, 2, n - 1, 0, 7, STONE).box(0, 1, 2, n - 1, 1, 7, STONE).box(0, 1, 2, n - 1, 1, 2, CONCRETE + 6);
  // Salle d'attente au fond.
  m.box(4, 2, 5, 12, 4, 7, BRICKS).box(5, 2, 6, 11, 4, 6, AIR).box(6, 3, 5, 6, 3, 5, GLASS).box(10, 3, 5, 10, 3, 5, GLASS).box(5, 3, 7, 7, 3, 7, GLASS).box(9, 3, 7, 11, 3, 7, GLASS);
  m.door(8, 2, 5).set(8, 4, 4, SIGN + 4 + 3).write(8, 4, 4, 'Gare').set(6, 2, 6, TABLE_LAMP).set(10, 2, 6, TABLE_LAMP);
  for (const x of [1, 5, 11, 15]) m.box(x, 2, 3, x, 4, 3, FENCE);
  for (const x of [2, 3, 13, 14]) m.set(x, 2, 6, stair(0, 2));
  m.box(0, 5, 2, n - 1, 5, 7, slab(3));
  for (const x of [3, 13]) m.box(x, 5, 4, x, 5, 4, BRICKS).set(x, 4, 4, HANGING_LAMP);
  m.set(0, 1, 0, SIGNAL + 1).set(n - 1, 1, 0, SIGNAL);
  return m.done('Gare');
}
/** Tunnel : voûte de pierre, voie au milieu et une lanterne tous les cinq blocs. */
function tunnel(n: number): Clip {
  const m = new Draft();
  for (let z = 0; z < n; z++) {
    m.box(0, 0, z, 6, 0, z, STONE).box(0, 1, z, 6, 5, z, STONE).box(1, 1, z, 5, 3, z, AIR).box(2, 4, z, 4, 4, z, AIR).set(3, 0, z, COBBLE).set(3, 1, z, RAIL);
    m.set(1, 4, z, stair(1, 1, true)).set(5, 4, z, stair(1, 0, true));
    if (z % 5 === 2) m.set(3, 5, z, LANTERN);
    if (z === 0 || z === n - 1) for (const [x, y] of [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]) m.set(x, y, z, BRICKS);
  }
  return m.done('Tunnel de train');
}
export const MODELS: Model[] = [
  { name: 'Maison', make: house }, { name: 'Tour de guet', make: tower }, { name: 'Pont', sizes: [13, 19, 25, 31, 37, 43], make: bridge },
  { name: 'Gare', make: station }, { name: 'Tunnel de train', sizes: [10, 20, 30, 40, 60], sunk: true, make: tunnel },
];
