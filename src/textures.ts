import * as THREE from 'three';
import { BLOCKS, CROSS, DELAYS, DETECTOR, HUES, IS_RAIL, IS_TURBO, isGood, LAYERS, SWITCH, T, TORCH } from './blocks';
import { rng } from './noise';
import { itemParts } from './shapes';

/** Textures originales, dessinées par le code : aucune image à télécharger. Ligne 0 = bas du bloc. */
export const S = 32;
export const PIXELS = new Uint8Array(S * S * 4 * LAYERS);
type RGB = [number, number, number];
type Px = [number, number, number, number?];

/** Bruit doux qui se raccorde d'un bloc à l'autre. */
function tileNoise(seed: number, cells: number): (x: number, y: number) => number {
  const r = rng(seed), g = Array.from({ length: cells * cells }, r);
  return (x, y) => {
    const u = (x / S) * cells, v = (y / S) * cells, a = Math.floor(u), b = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t);
    const at = (i: number, j: number) => g[(((i % cells) + cells) % cells) + (((j % cells) + cells) % cells) * cells];
    const p = s(u - a), q = s(v - b);
    return (at(a, b) * (1 - p) + at(a + 1, b) * p) * (1 - q) + (at(a, b + 1) * (1 - p) + at(a + 1, b + 1) * p) * q;
  };
}
/** Cellules irrégulières raccordables : distance au bord et numéro de cellule. */
function cells(seed: number, n: number): (x: number, y: number) => { edge: number; id: number; near: number } {
  const r = rng(seed), k = S / n;
  const pts = Array.from({ length: n * n }, (_, i) => [((i % n) + 0.18 + r() * 0.64) * k, (Math.floor(i / n) + 0.18 + r() * 0.64) * k]);
  return (x, y) => {
    let a = 1e9, b = 1e9, id = 0;
    pts.forEach(([px, py], i) => {
      let dx = Math.abs(x + 0.5 - px), dy = Math.abs(y + 0.5 - py);
      dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      const q = Math.hypot(dx, dy);
      if (q < a) { b = a; a = q; id = i; } else if (q < b) b = q;
    });
    return { edge: b - a, id, near: a };
  };
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const step = (v: number, n: number) => Math.round(v * n) / n;

function paint(layer: number, fn: (x: number, y: number) => Px): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const c = fn(x, y), i = (layer * S * S + y * S + x) * 4;
    for (let k = 0; k < 3; k++) PIXELS[i + k] = Math.max(0, Math.min(255, c[k]!));
    PIXELS[i + 3] = c[3] ?? 255;
  }
}

/** Tableaux, fleurs, légumes et pousses. Ligne 0 = bas de l'image ; transparence = 0. */
function garden(leaf: ReturnType<typeof cells>, dirt: (x: number, y: number) => RGB, n8: (x: number, y: number) => number): void {
  const NO: Px = [80, 140, 60, 0], STEM: RGB = [74, 138, 62], DARK: RGB = [46, 104, 52];
  const disc = (x: number, y: number, a: number, b: number, r: number) => Math.hypot(x - a, y - b) < r;
  // ---- Tableaux ----
  const scene: ((x: number, y: number) => RGB)[] = [
    // Montagne au soleil couchant.
    (x, y) => { const h = 20 - Math.abs(x - 12) * 1.1, g = 14 - Math.abs(x - 24) * 0.9; return y < 6 ? (y % 2 ? [52, 92, 130] : [72, 120, 158]) : y < h ? (y > h - 5 ? [246, 244, 250] : [92, 84, 122]) : y < g ? [124, 104, 140] : disc(x, y, 23, 22, 4) ? [255, 226, 120] : mix([255, 168, 96], [246, 110, 110], y / 31); },
    // Voilier.
    (x, y) => (y < 9 ? (Math.sin(x * 0.9 + y * 2) > 0.5 ? [120, 190, 220] : [48, 128, 180]) : y < 12 && x > 8 && x < 24 && x - 8 > 12 - y && 24 - x > 12 - y ? [150, 84, 50] : x === 16 && y < 27 ? [90, 60, 44] : x > 16 && y > 12 && x - 16 < (27 - y) * 0.55 ? [250, 246, 236] : x < 16 && y > 12 && 16 - x < (24 - y) * 0.55 ? [226, 74, 60] : mix([206, 236, 248], [126, 192, 234], y / 31)),
    // Tournesol dans un vase.
    (x, y) => { const r = Math.hypot(x - 16, y - 21), a = Math.atan2(y - 21, x - 16); return r < 3.6 ? [104, 62, 34] : r < 7.5 + 1.6 * Math.cos(a * 8) ? [255, 200, 52] : y < 11 && Math.abs(x - 16) < 3 + y * 0.35 ? [66, 120, 190] : Math.abs(x - 16) < 1 && y < 15 ? STEM : y < 5 ? [176, 122, 78] : [250, 232, 196]; },
    // Chat.
    (x, y) => { const ear = (c: number) => y > 20 && y < 27 && Math.abs(x - c) < (27 - y) * 0.6; return disc(x, y, 12, 16, 1.7) || disc(x, y, 20, 16, 1.7) ? [60, 170, 90] : disc(x, y, 16, 12.5, 1.1) ? [240, 130, 140] : y < 12 && y > 9 && Math.abs(Math.abs(x - 16) - 3) < 0.7 ? [70, 50, 50] : disc(x, y, 16, 14, 9) || ear(10) || ear(22) ? (x % 7 === 0 && y > 17 ? [200, 120, 50] : [238, 160, 80]) : [92, 126, 170]; },
    // Locomotive.
    (x, y) => (disc(x, y, 9, 8, 3) || disc(x, y, 17, 8, 3) || disc(x, y, 25, 8, 3) ? (disc(x, y, 9, 8, 1.2) || disc(x, y, 17, 8, 1.2) || disc(x, y, 25, 8, 1.2) ? [244, 182, 63] : [44, 44, 56]) : y > 9 && y < 17 && x > 5 && x < 28 ? [44, 110, 168] : x > 18 && x < 28 && y > 16 && y < 23 ? (x > 20 && x < 26 && y > 17 && y < 22 ? [206, 236, 248] : [44, 110, 168]) : x > 7 && x < 11 && y > 16 && y < 21 ? [44, 44, 56] : disc(x, y, 11, 25, 2.6) || disc(x, y, 16, 27, 2) ? [255, 255, 255] : y < 5 ? [136, 110, 84] : y === 5 ? [90, 90, 104] : [255, 226, 168]),
    // Formes de couleur.
    (x, y) => (disc(x, y, 11, 20, 6) ? [224, 72, 60] : x > 15 && x < 27 && y > 5 && y < 16 ? [50, 104, 196] : y > 15 && x > 17 && x < 30 && y - 15 < 12 - Math.abs(x - 23.5) * 1.8 ? [250, 204, 60] : x > 3 && x < 12 && y > 4 && y < 9 ? [60, 160, 120] : [248, 242, 226]),
  ];
  scene.forEach((fn, k) => paint(T.painting + k, fn));
  // ---- Fleurs ----
  const stem = (x: number, y: number, top: number): Px | null => (Math.abs(x - 15.5) < 1.2 && y < top ? STEM : (Math.abs(x - 15.5 - (y - 4) * 0.9) < 1.6 || Math.abs(x - 15.5 + (y - 7) * 0.9) < 1.6) && y > 3 && y < 13 ? DARK : null);
  const head = (x: number, y: number, cx: number, cy: number, r: number, n: number, petal: RGB, heart: RGB, core: number): Px | null => { const d = Math.hypot(x - cx, y - cy), a = Math.atan2(y - cy, x - cx); return d < core ? heart : d < r * (0.78 + 0.26 * Math.cos(a * n)) ? mul(petal, 0.86 + 0.18 * (d / r)) : null; };
  const petals: ((x: number, y: number) => Px)[] = [
    (x, y) => { const d = Math.hypot(x - 15.5, y - 22); return d < 7 ? (Math.sin(d * 1.9 + Math.atan2(y - 22, x - 15.5) * 2) > 0.45 ? [164, 26, 40] : [226, 52, 60]) : stem(x, y, 18) ?? NO; },
    (x, y) => { const u = Math.abs(x - 15.5); return y > 14 && y < 26 - (u < 2 ? 0 : Math.abs(u - 4) * 1.4) && u < 6.4 - Math.max(0, 18 - y) * 1.1 ? mul([244, 108, 164], u < 1.6 ? 1.1 : u > 4.6 ? 0.84 : 0.96) : stem(x, y, 16) ?? NO; },
    (x, y) => head(x, y, 15.5, 22.5, 9, 12, [255, 206, 46], [108, 66, 36], 4.2) ?? stem(x, y, 20) ?? NO,
    (x, y) => head(x, y, 15.5, 21, 7.6, 9, [255, 255, 255], [250, 198, 50], 2.6) ?? stem(x, y, 17) ?? NO,
    (x, y) => { for (const [c, t] of [[9, 24], [15.5, 30], [22, 26]]) { if (Math.abs(x - c) < 2.4 && y > 12 && y < t) return (x + y * 2) % 5 < 3 ? [158, 110, 216] : [122, 78, 184]; if (Math.abs(x - c) < 0.8 && y <= 12) return STEM; } return NO; },
    (x, y) => head(x, y, 15.5, 21, 7.4, 7, [74, 120, 232], [44, 60, 150], 2.2) ?? stem(x, y, 17) ?? NO,
  ];
  petals.forEach((fn, k) => paint(T.flower + k, fn));
  // ---- Légumes : une touffe, puis la même avec ses fruits. ----
  const tuft = (x: number, y: number, c: RGB, n: number): Px => { for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) / n, top = 30 - Math.abs(t) * 14; if (y < top && Math.abs(x - 15.5 - t * y * 1.15 - t * 8) < 1.9 - y * 0.03) return mul(c, 0.82 + ((i * 7) % 5) * 0.07); } return NO; };
  const bush = (x: number, y: number): Px => { const q = leaf(x, y); return Math.hypot((x - 15.5) / 13, (y - 15) / 15.5) < 1 && !(q.edge < 1.4 && q.id % 2) ? mul([72, 148, 66], q.edge < 2 ? 0.78 : 1.02) : Math.abs(x - 15.5) < 1.2 && y < 8 ? STEM : NO; };
  paint(T.crop, (x, y) => tuft(x, y, [92, 174, 74], 7));
  paint(T.crop + 1, (x, y) => (y < 9 && (Math.abs(x - 9) < 3 || Math.abs(x - 22) < 3) ? (y % 4 === 0 ? [212, 102, 30] : [244, 138, 46]) : tuft(x, y, [92, 174, 74], 7)));
  paint(T.crop + 2, bush);
  paint(T.crop + 3, (x, y) => { for (const [a, b] of [[9, 9], [21, 13], [13, 20], [22, 23]]) { const d = Math.hypot(x - a, y - b); if (d < 3.6) return d < 1.4 && x < a ? [255, 150, 130] : [222, 50, 42]; } return bush(x, y); });
  paint(T.crop + 4, (x, y) => tuft(x, y, [122, 188, 80], 8));
  paint(T.crop + 5, (x, y) => { const p = tuft(x, y, [226, 184, 84], 8); return p[3] !== 0 && y > 17 ? ((x + y) % 3 ? [246, 206, 98] : [196, 146, 52]) : p; });
  for (const k of [6, 7]) paint(T.crop + k, (x, y) => { for (const [a, b, r] of [[8, 9, 7], [23, 11, 7.4], [15, 20, 7]]) if (disc(x, y, a, b, r)) return mul([82, 150, 66], Math.abs(x - a) < 0.8 || Math.abs(y - b) < 0.8 ? 1.22 : 0.94); return Math.abs(x - 15.5) < 1.2 && y < 16 ? STEM : NO; });
  paint(T.soil, (x, y) => mul(mix(dirt(x, y), [86, 54, 36], 0.6), x % 8 < 2 ? 0.66 : x % 8 === 4 ? 1.12 : 0.94 + n8(x, y) * 0.1));
  // ---- Pousses ----
  const trunk = (x: number, y: number, top: number): Px => (Math.abs(x - 15.5) < 1.6 && y < top ? [124, 82, 54] : NO);
  const crown = (x: number, y: number): RGB => { const q = leaf(x, y); return mul([78, 156, 74], q.edge < 2 ? 0.76 : 1.04); };
  const round = (x: number, y: number) => disc(x, y, 15.5, 21, 8.6) || disc(x, y, 9.5, 16, 5) || disc(x, y, 22, 17, 5);
  paint(T.sapling, (x, y) => (round(x, y) ? crown(x, y) : trunk(x, y, 15)));
  paint(T.sapling + 1, (x, y) => (y > 6 && y < 31 && Math.abs(x - 15.5) < ((31 - y) % 9) * 0.55 + (31 - y) * 0.26 ? mul([46, 112, 74], (x * 3 + y) % 5 === 0 ? 1.25 : 1) : trunk(x, y, 9)));
  const apple = (x: number, y: number, list: number[][]): Px | null => { for (const [a, b] of list) { const d = Math.hypot(x - a, y - b); if (d < 2.9) return d < 1.2 && x < a ? [255, 160, 140] : [216, 44, 46]; } return null; };
  paint(T.sapling + 2, (x, y) => (round(x, y) ? apple(x, y, [[11, 17], [19, 23], [20, 15.5]]) ?? crown(x, y) : trunk(x, y, 15)));
  paint(T.apples, (x, y) => { const q = leaf(x, y); return apple(x, y, [[7, 8], [22, 12], [13, 23], [27, 26]]) ?? (q.edge < 0.9 && q.id % 5 === 0 ? [40, 98, 58, 0] : mul(mix([44, 118, 66], [112, 180, 84], (q.id * 0.41) % 1), q.edge < 2 ? 0.78 : 1)); });
}

/** Minerais, établi et matières du sac. */
function harvest(): void {
  const at = (layer: number, x: number, y: number): RGB => { const i = (layer * S * S + y * S + x) * 4; return [PIXELS[i], PIXELS[i + 1], PIXELS[i + 2]]; };
  const NO: Px = [200, 200, 200, 0];
  const hues: [RGB, RGB, RGB][] = [[[34, 34, 42], [62, 62, 74], [20, 20, 26]], [[214, 154, 118], [240, 194, 160], [156, 100, 74]], [[248, 200, 58], [255, 236, 150], [190, 136, 24]], [[120, 226, 236], [226, 255, 255], [52, 150, 186]]];
  hues.forEach(([mid, high, low], k) => paint(T.ore + k, (x, y) => {
    for (const [a, b, r] of [[7, 8, 4.4], [20, 6, 3.2], [25, 17, 4.2], [12, 20, 4.6], [22, 27, 3.4], [4, 28, 2.6]]) {
      const u = x - a, v = y - b, d = k === 3 ? Math.abs(u) + Math.abs(v) * 0.7 : Math.max(Math.abs(u), Math.abs(v)) * 0.72 + Math.hypot(u, v) * 0.36;
      if (d < r) return d > r - 1.1 ? low : u < 0 && v > 0 ? high : mid;
    }
    return at(T.stone, x, y);
  }));
  paint(T.benchTop, (x, y) => (x < 2 || y < 2 || x > 29 || y > 29 ? [96, 62, 40] : x > 6 && x < 25 && y > 6 && y < 25 && (x % 9 === 7 || y % 9 === 7) ? [116, 76, 48] : mul(at(T.planks, x, y), 0.92)));
  paint(T.benchSide, (x, y) => {
    if (y > 25) return y === 26 ? [96, 62, 40] : mul(at(T.planks, x, y), 0.9);
    if (x < 4 || x > 27) return [118, 78, 50];
    // Un marteau et une scie pendus.
    if (Math.abs(x - 10) < 1.2 && y > 6 && y < 20) return [176, 122, 74];
    if (x > 5 && x < 15 && y > 17 && y < 23) return y > 21 ? [176, 184, 196] : [128, 136, 150];
    if (x > 17 && x < 26 && y > 17 && y < 23) return [196, 74, 60];
    if (x > 18 && x < 24 - (18 - y) * 0.12 && y > 6 && y < 18) return x < 20 && y % 2 ? [120, 128, 142] : [204, 212, 222];
    return mul(at(T.planks, x, y), 0.62);
  });
  const lump = (x: number, y: number, [mid, high, low]: [RGB, RGB, RGB]): Px => { const d = Math.hypot((x - 15.5) / 12, (y - 14) / 10) + 0.1 * Math.sin(Math.atan2(y - 14, x - 15.5) * 5); return d > 1 ? NO : d > 0.86 ? low : (x * 0.6 + y) % 9 < 2.4 || (x < 14 && y > 17) ? high : mid; };
  const ingot = (x: number, y: number, [mid, high, low]: [RGB, RGB, RGB]): Px => { const w = 13 - (y - 8) * 0.28; return y < 8 || y > 22 || Math.abs(x - 15.5) > w ? NO : y < 10 || Math.abs(x - 15.5) > w - 1.4 ? low : y > 17 ? high : mid; };
  paint(T.goods, (x, y) => lump(x, y, [[46, 46, 56], [86, 88, 102], [24, 24, 30]]));
  paint(T.goods + 1, (x, y) => ingot(x, y, [[190, 198, 210], [236, 240, 246], [122, 132, 148]]));
  paint(T.goods + 2, (x, y) => ingot(x, y, [[246, 196, 54], [255, 236, 150], [180, 126, 20]]));
  paint(T.goods + 3, (x, y) => { for (const [a, b, r, t] of [[16, 15, 5, 14], [8, 10, 3.4, 8], [24, 11, 3.4, 9]]) { const u = Math.abs(x - a) / r + Math.max(0, Math.abs(y - b) - t * 0.45) / (t * 0.55); if (u < 1) return u > 0.82 ? [52, 150, 186] : x < a ? [206, 252, 255] : [112, 214, 230]; } return NO; });
  paint(T.goods + 4, (x, y) => (Math.abs(x - 16 - (y - 24) * 0.3) < 1.1 && y > 22 && y < 30 ? [104, 70, 44] : Math.hypot((x - 21) / 4, (y - 26) / 2) < 1 ? [96, 170, 78] : Math.hypot(x - 11.5, y - 13.5) < 9 || Math.hypot(x - 19.5, y - 13.5) < 9 ? (Math.hypot(x - 9, y - 18) < 2.6 ? [255, 176, 160] : x > 22 || y < 7 ? [176, 30, 38] : [220, 48, 50]) : NO));
  paint(T.goods + 5, (x, y) => { const w = y < 20 ? 8 : y < 25 ? 8 - (y - 20) * 0.9 : 3.6; return y < 3 || y > 29 || Math.abs(x - 15.5) > w ? NO : y > 26 ? [72, 130, 206] : Math.abs(x - 15.5) > w - 1.2 || y < 4 ? [168, 196, 212] : y > 9 && y < 15 ? [72, 130, 206] : [252, 252, 248]; });
  paint(T.goods + 6, (x, y) => { const d = Math.hypot((x - 15.5) / (y > 14 ? 9 - (y - 14) * 0.12 : 9), (y - 14) / (y > 14 ? 13 : 10)); return d > 1 ? NO : d > 0.88 ? [206, 168, 128] : x < 13 && y > 15 && d < 0.6 ? [255, 246, 230] : [244, 218, 184]; });
}

function build(): void {
  const n4 = tileNoise(1, 4), n8 = tileNoise(2, 8), n16 = tileNoise(3, 16), m4 = tileNoise(4, 4);
  const pebble = cells(5, 5);
  const dirt = (x: number, y: number): RGB => {
    const p = pebble(x, y), base = mix([122, 79, 52], [160, 110, 74], step(n8(x, y) * 0.7 + n4(x, y) * 0.3, 5));
    return p.id % 4 === 0 && p.near < 2.3 ? mix([176, 138, 104], [140, 104, 78], p.near / 2.3) : base;
  };
  const blades = cells(6, 8);
  const grass = (x: number, y: number): RGB => {
    const b = blades(x, y), base = mix([88, 156, 66], [142, 196, 82], step(n4(x, y) * 0.6 + n8(x, y) * 0.4, 6));
    return b.near < 1.3 ? mix(base, b.id % 3 ? [184, 220, 104] : [62, 128, 62], 0.55) : base;
  };
  paint(T.dirt, dirt);
  paint(T.grassTop, grass);
  paint(T.grassSide, (x, y) => {
    const fringe = S - 8 - 2.6 * Math.sin((x / S) * Math.PI * 8) - 3 * n16(x, 5);
    if (y > fringe) return mul(grass(x, y), y > S - 3 ? 1.08 : 0.94);
    return mul(dirt(x, y), y > fringe - 2 ? 0.72 : 1);
  });
  paint(T.stone, (x, y) => {
    const strata = Math.sin(((y + 5 * n4(x, y)) / S) * Math.PI * 6), base = mix([118, 128, 146], [156, 166, 180], step(n8(x, y) * 0.5 + m4(x, y) * 0.5, 5));
    return strata > 0.93 ? mul(base, 0.8) : strata < -0.95 ? mul(base, 1.1) : base;
  });
  const cob = cells(8, 4);
  paint(T.cobble, (x, y) => {
    const c = cob(x, y);
    if (c.edge < 1.5) return [84, 78, 84];
    const base = mix([140, 134, 132], [186, 178, 168], (c.id * 0.37) % 1);
    return mul(base, c.edge < 3 ? 0.88 : 1.02 + (n16(x, y) - 0.5) * 0.12);
  });
  paint(T.sand, (x, y) => {
    const w = Math.sin(((y + 3 * Math.sin((x / S) * Math.PI * 2)) / S) * Math.PI * 8);
    return mul(mix([230, 196, 126], [246, 220, 156], step(n8(x, y), 5)), w > 0.8 ? 0.93 : 1);
  });
  paint(T.snow, (x, y) => mix([214, 228, 244], [252, 254, 255], step(n4(x, y) * 0.5 + n8(x, y) * 0.5 + 0.12, 5)));
  paint(T.logSide, (x, y) => {
    const w = Math.sin(((x + 2.4 * n4(x, y) * Math.sin((y / S) * Math.PI * 2)) / S) * Math.PI * 12);
    return mix([84, 54, 40], [138, 94, 64], step(w * 0.35 + 0.4 + n16(x, y) * 0.3, 4));
  });
  paint(T.logTop, (x, y) => {
    const r = Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5)) * 0.5 + Math.hypot(x - 15.5, y - 15.5) * 0.5;
    if (r > 14.6) return [98, 66, 46];
    return Math.floor(r + n4(x, y) * 1.4) % 4 === 0 ? [184, 134, 84] : [222, 178, 118];
  });
  paint(T.planks, (x, y) => {
    const row = Math.floor(y / 8), joint = (x + row * 11) % 32;
    if (y % 8 === 0 || joint === 0) return [140, 92, 52];
    const g = Math.sin(((x + n4(x, row * 9) * 9) / S) * Math.PI * 4 + row * 2 + y * 1.7);
    const c = mix([204, 148, 86], [226, 176, 110], step(((row * 0.37) % 1) * 0.6 + g * 0.2 + 0.2, 5));
    return y % 8 === 7 ? mul(c, 1.07) : c;
  });
  const leaf = cells(9, 6);
  paint(T.leaves, (x, y) => {
    const c = leaf(x, y);
    if (c.edge < 0.9 && c.id % 5 === 0) return [40, 98, 58, 0];
    return mul(mix([44, 118, 66], [112, 180, 84], (c.id * 0.41) % 1), c.edge < 2 ? 0.78 : c.near < 1.6 ? 1.15 : 1);
  });
  paint(T.bricks, (x, y) => {
    const row = Math.floor(y / 8), bx = (x + (row % 2) * 8) % 32;
    if (y % 8 < 1 || bx % 16 < 1) return [226, 204, 180];
    const c = mix([176, 74, 54], [214, 110, 78], ((row * 3 + Math.floor(bx / 16) * 5) * 0.29) % 1);
    return mul(c, y % 8 === 7 ? 1.1 : y % 8 === 1 ? 0.86 : 0.96 + n16(x, y) * 0.1);
  });
  paint(T.glass, (x, y) => {
    const e = Math.min(x, y, S - 1 - x, S - 1 - y);
    if (e < 2) return e === 0 ? [150, 206, 214] : [214, 242, 244];
    const s = x - y;
    return (s > -3 && s < 0 && x > 6 && x < 22) || (s === 4 && x > 12 && x < 24) ? [240, 252, 252] : [200, 236, 240, 0];
  });
  paint(T.lantern, (x, y) => {
    const e = Math.min(x, y, S - 1 - x, S - 1 - y);
    if (e < 3 || x === 15 || x === 16) return e === 2 ? [122, 74, 44] : [92, 54, 40];
    return mix([255, 246, 196], [255, 176, 74], Math.min(1, Math.hypot(x - 15.5, y - 15.5) / 17));
  });
  paint(T.water, (x, y) => mix([44, 132, 184], [98, 190, 214], step(n4(x, y) * 0.6 + n8(x, y) * 0.4, 6)));
  const TNT_TEXT = ['###.#..#.###', '.#..##.#..#.', '.#..#.##..#.', '.#..#..#..#.', '.#..#..#..#.'];
  const stick = (x: number, y: number): RGB => {
    const u = x % 8, c = mix([196, 58, 44], [236, 104, 72], step(1 - Math.abs(u - 3) / 5, 4));
    return u === 7 ? [128, 34, 34] : y > 28 || y < 3 ? mul(c, 0.8) : c;
  };
  paint(T.tntSide, (x, y) => {
    if (y < 9 || y > 22) return stick(x, y);
    if (y === 9 || y === 22) return [255, 200, 87];
    const r = Math.floor((20 - y) / 2), k = Math.floor((x - 4) / 2);
    return r >= 0 && r < 5 && TNT_TEXT[r][k] === '#' ? [255, 246, 220] : [38, 52, 84];
  });
  paint(T.tntTop, (x, y) => {
    const u = (x % 8) - 3.5, v = (y % 8) - 3.5, d = Math.hypot(u, v), hub = Math.hypot(x - 15.5, y - 15.5);
    if (hub < 3.2) return hub < 1.6 ? [255, 214, 120] : [70, 60, 66];
    return d < 1.2 ? [255, 200, 87] : d < 3.7 ? mix([232, 100, 70], [188, 54, 44], d / 3.7) : [104, 30, 34];
  });
  // Baril : douves de bois, deux cercles de fer et une flamme.
  const FLAME = ['...##...', '..###...', '..####..', '.######.', '.##..##.', '.##..##.', '..####..'];
  paint(T.kegSide, (x, y) => {
    if ((y > 4 && y < 8) || (y > 23 && y < 27)) return y === 5 || y === 24 ? [58, 62, 76] : [104, 110, 128];
    const r = Math.floor((22 - y) / 2), c = Math.floor((x - 8) / 2);
    if (r >= 0 && r < 7 && FLAME[r][c] === '#') return r > 3 ? [255, 214, 120] : [255, 128, 52];
    return x % 8 === 7 ? [84, 48, 30] : mix([138, 84, 48], [176, 114, 68], step(n16(x, y) * 0.6 + ((x >> 3) % 2) * 0.4, 4));
  });
  // Super TNT : bâtons dorés, bande violette.
  paint(T.superSide, (x, y) => {
    if (y < 9 || y > 22) { const u = x % 8; return u === 7 ? [128, 74, 20] : mul(mix([222, 138, 34], [255, 206, 92], step(1 - Math.abs(u - 3) / 5, 4)), y > 28 || y < 3 ? 0.8 : 1); }
    if (y === 9 || y === 22) return [255, 246, 220];
    const r = Math.floor((20 - y) / 2), k = Math.floor((x - 4) / 2);
    return r >= 0 && r < 5 && TNT_TEXT[r][k] === '#' ? [255, 224, 110] : [98, 40, 138];
  });
  // Mégabombe : métal sombre entre deux bandes de danger.
  const MEGA_TEXT = ['#.#.###.###.###', '###.#...#...#.#', '###.##..#.#.###', '#.#.#...#.#.#.#', '#.#.###.###.#.#'];
  paint(T.megaSide, (x, y) => {
    if (y < 7 || y > 24) return (x + y) % 16 < 8 ? [250, 200, 50] : [34, 32, 40];
    const r = Math.floor((20 - y) / 2), k = Math.floor((x - 1) / 2);
    return r >= 0 && r < 5 && MEGA_TEXT[r][k] === '#' ? [255, 92, 66] : y === 7 || y === 24 ? [96, 102, 120] : mix([48, 50, 64], [66, 70, 88], step(n8(x, y), 3));
  });
  // Lieu remarquable : une étoile dorée sur fond bleu, cadre clair.
  paint(T.place, (x, y) => {
    const e = Math.min(x, y, S - 1 - x, S - 1 - y), u = x - 15.5, v = y - 15, r = Math.hypot(u, v), a = Math.abs(((Math.atan2(u, v) / (Math.PI * 2)) * 5 + 5.5) % 1 - 0.5) * 2;
    const edge = 4.7 + 6.3 * (1 - a) ** 1.25;
    return e < 2 ? [244, 238, 220] : e < 3 ? [30, 62, 160] : r < edge ? (r < edge - 1.6 ? [255, 214, 74] : [226, 150, 36]) : mix([42, 96, 232], [58, 118, 250], step(n8(x, y), 3));
  });
  // Blocs logiques : boîtier bleu, voyant dans un coin, et leur nom. Allumés, le nom et le voyant brillent.
  const DIGITS: Record<string, string> = { 0: '###|#.#|#.#|#.#|###', 1: '.#.|##.|.#.|.#.|###', 2: '###|..#|###|#..|###', 3: '###|..#|.##|..#|###', 5: '###|#..|###|..#|###', E: '###|#..|##.|#..|###', T: '###|.#.|.#.|.#.|.#.', O: '###|#.#|#.#|#.#|###', U: '#.#|#.#|#.#|#.#|###', S: '.##|#..|.#.|..#|##.' };
  const logic = (layer: number, word: string, on: boolean, hue: RGB) => {
    const rows = [0, 1, 2, 3, 4].map(r => [...word].map(c => DIGITS[c].split('|')[r]).join('.')), k = word.length > 2 ? 2 : 3, x0 = Math.floor((S - rows[0].length * k) / 2);
    paint(layer, (x, y) => {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y), r = Math.floor((13 + 2.5 * k - y) / k), c = Math.floor((x - x0) / k), dot = Math.hypot(x - 25.5, y - 26) < 2.6;
      if (e < 2) return e ? [54, 72, 98] : [32, 44, 62];
      if (dot) return on ? [120, 255, 140] : [64, 74, 84];
      if (y > 22 && y < 24) return [54, 72, 98];
      return rows[r]?.[c] === '#' ? (on ? [255, 246, 190] : hue) : on ? mul(hue, 0.62) : mix([44, 60, 84], [52, 70, 96], step(n8(x, y), 3));
    });
  };
  for (const on of [0, 1]) {
    logic(T.and + on, 'ET', !!on, [90, 190, 255]); logic(T.or + on, 'OU', !!on, [255, 170, 80]);
    DELAYS.forEach((s, i) => logic(T.timer + 6 * on + i, `${s}S`, !!on, [214, 150, 255]));
  }
  /** Bois plus foncé, à fil horizontal : barrières, portillons, échelles. */
  const timber = (x: number, y: number): RGB => mix([142, 94, 52], [182, 128, 76], step(n16(x * 0.25, y) * 0.6 + n4(x, y) * 0.4, 5));
  paint(T.timber, timber);
  const frame = (x: number, y: number) => Math.min(x, y, S - 1 - x, S - 1 - y);
  // Haut de porte : deux carreaux ajourés sous une traverse. Le bas reprend le panneau de la trappe.
  paint(T.door, (x, y) => {
    const e = Math.min(x, S - 1 - x, S - 1 - y), pane = y > 9 && y < 27 && Math.abs(x - 15.5) > 1.5 && e > 4;
    if (pane) return y === 10 || y === 26 || x === 5 || x === 26 || Math.abs(Math.abs(x - 15.5) - 2) < 0.6 ? [112, 70, 40] : [200, 236, 240, 0];
    if (e === 0) return [120, 76, 44];
    return mul(mix(timber(y, x), [214, 156, 96], 0.45), y === 27 || y === 9 ? 0.86 : 1);
  });
  paint(T.trapdoor, (x, y) => {
    const e = frame(x, y);
    if (e === 0 || e === 5) return [120, 76, 44];
    if (e < 5) return mix(timber(y, x), [214, 156, 96], 0.45);
    // Croisillon en relief sur des planches verticales.
    const cross = Math.abs(x - y) < 3 || Math.abs(x + y - 31) < 3;
    return cross ? mix(timber(x, y), [214, 156, 96], 0.45) : mul(timber(y, x), x % 5 === 0 ? 0.72 : 0.92);
  });
  const gravel = cells(12, 9);
  /** `across` : position en travers de la voie ; `along` : position le long, en traverses. */
  const track = (x: number, y: number, across: number, along: number): Px => {
    if (across < 2.5 || across > 29.5) return [130, 120, 112, 0];
    const f = along - Math.floor(along);
    if (f > 0.28 && f < 0.72 && across > 4 && across < 28) return mul(mix([112, 72, 48], [146, 98, 64], step(n16(x, y), 3)), f < 0.36 ? 0.8 : 1);
    const c = gravel(x, y);
    return c.edge < 1 ? [104, 98, 100] : mix([140, 132, 126], [184, 174, 160], (c.id * 0.41) % 1);
  };
  paint(T.railStraight, (x, y) => track(x, y, x + 0.5, y / 8));
  paint(T.railCurve, (x, y) => track(x, y, Math.hypot(x + 0.5, y + 0.5), (Math.atan2(y + 0.5, x + 0.5) / (Math.PI / 2)) * 3));
  // Flammes : une goutte qui danse, claire au cœur. Le bas de l'image est le bas de la flamme.
  for (let f = 0; f < 4; f++) paint(T.flame + f, (x, y) => {
    const a = (f / 4) * Math.PI * 2, h = y / (27 + 3 * Math.sin(a)), mid = 15.5 + Math.sin(a + y * 0.24) * 2.6 * h;
    const lick = (cx: number, w: number, top: number) => { const t = y / top; return t >= 1 ? 9 : Math.abs(x - cx) / (w * Math.sin(Math.PI * Math.min(1, 0.28 + t * 0.72))); };
    const q = Math.min(lick(mid, 10, 27 + 3 * Math.sin(a)), lick(mid - 7, 5.5, 14 + 4 * Math.sin(a + 2)), lick(mid + 7, 5.5, 15 + 4 * Math.sin(a + 4)));
    if (q > 1) return [255, 140, 40, 0];
    const core = Math.abs(x - mid) / 7 + h * 0.75;
    return core < 0.45 ? [255, 250, 206] : core < 0.8 ? [255, 218, 92] : q < 0.72 ? [255, 164, 48] : [240, 102, 36];
  });
  const coal = cells(13, 6);
  paint(T.ember, (x, y) => { const c = coal(x, y); return c.edge < 1.6 ? [255, 206, 92] : mix([236, 92, 30], [150, 44, 28], (c.id * 0.43) % 1); });
  paint(T.ash, (x, y) => { const c = coal(x, y); return c.edge < 1.2 ? [52, 48, 52] : mix([84, 80, 82], [122, 116, 114], (c.id * 0.43) % 1); });
  paint(T.iron, (x, y) => mul(mix([58, 62, 74], [84, 90, 104], step(n8(x, y) * 0.6 + n16(x, y) * 0.4, 4)), y % 16 === 0 ? 0.84 : 1));
  paint(T.shade, (x, y) => mul(mix([244, 222, 170], [255, 242, 206], step(n8(x, y), 3)), x % 4 === 0 ? 0.93 : 1));
  paint(T.lampGlass, (x, y) => mix([255, 250, 224], [255, 212, 128], Math.min(1, Math.hypot(x - 15.5, y - 14) / 13)));
  paint(T.soot, (x, y) => mix([36, 30, 32], [66, 54, 52], step(n8(x, y) * 0.5 + n4(x, y) * 0.5, 4)));
  /** Deux voies dans une case : les traverses de la première passent dessus, la seconde complète autour. */
  const both = (p: Px, q: Px): Px => (p[3] === 0 ? q : p);
  paint(T.switchBed, (x, y) => both(track(x, y, x + 0.5, y / 8), track(x, y, Math.hypot(x + 0.5, y + 0.5), (Math.atan2(y + 0.5, x + 0.5) / (Math.PI / 2)) * 3)));
  // Au croisement, un plancher de bois porte les quatre files de rail.
  paint(T.crossBed, (x, y) => {
    const u = Math.abs(x - 15.5), v = Math.abs(y - 15.5);
    if (u < 13 && v < 13) return mul(mix([112, 72, 48], [146, 98, 64], step(n16(x, y), 3)), (x + y) % 8 === 0 ? 0.78 : 1);
    return both(track(x, y, x + 0.5, y / 8), track(x, y, y + 0.5, x / 8));
  });
  const signal = (c: RGB) => (x: number, y: number): Px => (frame(x, y) < 1 ? mul(c, 0.7) : c);
  paint(T.signalGo, signal([52, 226, 104]));
  paint(T.signalTurn, signal([255, 142, 30]));
  paint(T.railMetal, (x, y) => mix([168, 178, 194], [208, 216, 226], step(n8(x, y), 3)));
  // Rail turbo : deux losanges lumineux par case, sans avant ni arrière puisqu'il marche dans les deux sens. Le reste est ajouré.
  const spark = (across: number, along: number): Px => {
    const d = Math.abs(across - 16) / 7.5 + Math.abs(along - Math.floor(along) - 0.5) / 0.46;
    return d > 1 ? [40, 190, 236, 0] : d > 0.5 ? [52, 208, 248] : [226, 252, 255];
  };
  paint(T.turboStraight, (x, y) => spark(x + 0.5, (y + 0.5) / 16));
  paint(T.turboCurve, (x, y) => spark(Math.hypot(x + 0.5, y + 0.5), (Math.atan2(y + 0.5, x + 0.5) / (Math.PI / 2)) * 2));
  paint(T.turboMetal, (x, y) => mix([238, 164, 34], [255, 208, 84], step(n8(x, y), 3)));
  HUES.forEach(({ color }, i) => {
    const base: RGB = [color >> 16, (color >> 8) & 255, color & 255];
    // Un peu de gris dans le noir, pour que le relief reste visible.
    const lit = (k: number): RGB => (k > 1 ? mix(base, [255, 255, 255], (k - 1) * 1.1) : mul(base, k));
    // Bloc lumineux : un cadre fin autour d'un panneau plus clair au centre.
    paint(T.light + i, (x, y) => {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y);
      return e < 1 ? lit(0.72) : e < 2 ? lit(1.25) : lit(1.42 - Math.min(0.42, Math.hypot(x - 15.5, y - 15.5) / 46));
    });
    // Laine : grosses mailles tricotées, en V.
    paint(T.wool + i, (x, y) => {
      const u = (x % 8) - 3.5, v = (((y - Math.abs(u) * 1.1) % 8) + 8) % 8, side = Math.abs(u);
      const k = side > 3 ? 0.8 : side < 1 ? 0.86 : v < 1.2 ? 0.83 : v > 3 && v < 6 ? 1.08 : 1;
      return lit(k + (n16(x, y) - 0.5) * 0.1);
    });
    // Béton : presque uni, pour de grands murs sans motif visible.
    paint(T.concrete + i, (x, y) => lit(1 + (step(n8(x, y) * 0.4 + n4(x, y) * 0.6, 4) - 0.5) * 0.05));
    // Verre : cadre plus dense, reflet en biais, centre transparent.
    paint(T.stained + i, (x, y) => {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y), s = x - y;
      if (e < 2) return [...lit(e ? 1.16 : 0.92), 225];
      const shine = (s > -3 && s < 0 && x > 6 && x < 22) || (s === 4 && x > 12 && x < 24);
      return shine ? [...lit(1.45), 170] : [...lit(1.04), 118];
    });
  });
  garden(leaf, dirt, n8);
  harvest();
  paint(T.bedrock, (x, y) => mix([40, 34, 50], [84, 74, 92], step(n8(x, y), 4)));
}
build();

const MEANS = new Map<number, number>();
/** Couleur moyenne d'une texture, sans ses parties vides. */
export function meanOf(layer: number): number {
  let c = MEANS.get(layer);
  if (c === undefined) {
    const sum = [0, 0, 0], from = layer * S * S * 4;
    let n = 0;
    for (let i = from; i < from + S * S * 4; i += 4) if (PIXELS[i + 3]) { n++; for (let k = 0; k < 3; k++) sum[k] += PIXELS[i + k]; }
    const [r, g, b] = sum.map(v => Math.round(v / Math.max(1, n)));
    MEANS.set(layer, (c = (r << 16) | (g << 8) | b));
  }
  return c;
}
export function makeTexture(renderer: THREE.WebGLRenderer): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(PIXELS, S, S, LAYERS);
  t.format = THREE.RGBAFormat;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}

/** Petite vue en volume d'un bloc, pour la barre de sélection. */
export function blockIcon(id: number, size = 72): HTMLCanvasElement {
  const b = BLOCKS[id], out = document.createElement('canvas');
  out.width = out.height = size;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const face = (layer: number, shade: number, clear = 90) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const q = c.getContext('2d')!, im = q.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (layer * S * S + (S - 1 - y) * S + x) * 4, o = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) im.data[o + k] = PIXELS[i + k] * shade;
      im.data[o + 3] = Math.max(PIXELS[i + 3], clear);
    }
    q.putImageData(im, 0, 0);
    return c;
  };
  if (isGood(id)) { g.drawImage(face(b.top, 1, 0), size * 0.1, size * 0.1, size * 0.8, size * 0.8); return out; }
  if (IS_RAIL[id]) {
    // Un tronçon de voie posé à plat, avec ses rails.
    const top = face(b.top, 1), q = top.getContext('2d')!;
    const bars = (color: string, wide: number) => { q.fillStyle = color; for (const x of [3, 25]) { q.fillRect(x, 0, wide, S); if (id === CROSS) q.fillRect(0, x, S, wide); } };
    if (IS_TURBO[id]) q.drawImage(face(T.turboStraight, 1, 0), 0, 0);
    bars('#5b6272', 4); bars(IS_TURBO[id] ? '#ffc23c' : '#dfe6ee', 2.5);
    if (id === DETECTOR) { q.fillStyle = '#c23a36'; q.fillRect(10, 6, 12, 20); q.fillStyle = '#e8746a'; q.fillRect(12, 8, 8, 4); }
    if (id === SWITCH) for (const [color, wide, r] of [['#5b6272', 4, 0], ['#ffb04a', 2.5, 0.7]] as const) for (const k of [5, 27]) { q.strokeStyle = color; q.lineWidth = wide; q.beginPath(); q.arc(0, S, k - r, -Math.PI / 2, 0); q.stroke(); }
    g.setTransform((size * 0.48) / S, (size * 0.27) / S, (-size * 0.48) / S, (size * 0.27) / S, size / 2, size * 0.23);
    g.drawImage(top, 0, 0);
    return out;
  }
  if (b.shaped) {
    const parts = [...itemParts(id)], tall = Math.max(16, ...parts.map(p => p.b[4])) / 16;
    let k = size * 0.44 / 16 / (tall > 1 ? 1.45 : 1), up = k * 1.09, mx = size / 2, my = size * 0.03;
    // Projection du haut vers le bas : x part à droite, z à gauche, comme les blocs pleins.
    const at = (x: number, y: number, z: number): [number, number] => [mx + (x - z) * k, my + (x + z) * k * 0.545 + (16 * tall - y) * up];
    if (id >= TORCH) {
      // Objet plus petit ou plus haut qu'un bloc : on le cadre au plus près, sans trop le grossir.
      const all = parts.flatMap(({ b: [x0, y0, z0, x1, y1, z1] }) => [at(x0, y0, z1), at(x1, y0, z1), at(x1, y0, z0), at(x0, y1, z0), at(x0, y1, z1), at(x1, y1, z0), at(x1, y1, z1)]);
      const [xs, ys] = [0, 1].map(e => { const v = all.map(q => q[e]); return [Math.min(...v), Math.max(...v)]; });
      const grow = Math.min(2.2, (size * 0.92) / Math.max(xs[1] - xs[0], ys[1] - ys[0]));
      mx = size / 2 + (mx - (xs[0] + xs[1]) / 2) * grow; my = size / 2 + (my - (ys[0] + ys[1]) / 2) * grow; k *= grow; up *= grow;
    }
    const images = new Map<string, HTMLCanvasElement>(), img = (layer: number, shade: number, clear: number) => { const q = layer + '/' + shade; if (!images.has(q)) images.set(q, face(layer, shade, clear)); return images.get(q)!; };
    // De la plus lointaine à la plus proche.
    parts.sort((p, q) => { const [a, c] = [p.b, q.b]; return a[3] <= c[0] || a[4] <= c[1] || a[5] <= c[2] ? -1 : c[3] <= a[0] || c[4] <= a[1] || c[5] <= a[2] ? 1 : a[0] + a[1] + a[2] - c[0] - c[1] - c[2]; });
    for (const { b: [x0, y0, z0, x1, y1, z1], tex, glow, fit } of parts) {
      /** Image, zone de texture (colonne, ligne, largeur, hauteur en seizièmes), coin de départ et axes. */
      const side = (layer: number, shade: number, u: number, v: number, w: number, h: number, o: [number, number], a: [number, number], c: [number, number]) => {
        if (w <= 0 || h <= 0) return;
        g.setTransform(a[0], a[1], c[0], c[1], o[0], o[1]);
        const im = img(layer, glow ? 1 : shade, fit ? 0 : 90);
        if (fit) g.drawImage(im, 0, 0, w, h); else g.drawImage(im, u * 2, v * 2, w * 2, h * 2, 0, 0, w, h);
      };
      const low = Math.floor(y0 / 16) * 16, row = 16 - Math.min(16, y1 - low), X: [number, number] = [k, k * 0.545], Z: [number, number] = [-k, k * 0.545], Y: [number, number] = [0, up];
      const zs = Math.max(0, z0), ze = Math.min(16, z1), xs = Math.max(0, x0), xe = Math.min(16, x1);
      side(tex ?? b.top, 1.05, xs, zs, xe - xs, ze - zs, at(xs, y1, zs), X, Z);
      side(tex ?? b.side, 0.86, xs, row, xe - xs, y1 - y0, at(xs, y1, ze), X, Y);
      side(tex ?? b.side, 0.68, 16 - ze, row, ze - zs, y1 - y0, at(xe, y1, ze), [k, -k * 0.545], Y);
    }
    return out;
  }
  const w = size * 0.44, h = size * 0.24, v = size * 0.48, cx = size / 2, y0 = size * 0.03;
  const draw = (img: HTMLCanvasElement, a: number, bb: number, c: number, d: number, e: number, f: number) => {
    g.setTransform(a / S, bb / S, c / S, d / S, e, f); g.drawImage(img, 0, 0);
  };
  draw(face(b.top, 1.05), w, h, -w, h, cx, y0);
  draw(face(b.side, 0.86), w, h, 0, v, cx - w, y0 + h);
  draw(face(b.side, 0.68), w, -h, 0, v, cx, y0 + 2 * h);
  return out;
}
