/** Hasard et bruit reproductibles à partir d'une graine. */
export function hash2(seed: number, x: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const g2 = (h: number, x: number, y: number) =>
  ((h & 1) ? x : -x) * ((h & 4) ? 1 : 0.5) + ((h & 2) ? y : -y) * ((h & 4) ? 0.5 : 1);
const g3 = (h: number, x: number, y: number, z: number) => {
  h &= 15;
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
};
export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = rng(seed), a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }
  n2(x: number, y: number): number {
    const p = this.p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
    const u = fade(fx), A = p[X] + Y, B = p[X + 1] + Y;
    return lerp(lerp(g2(p[A], fx, fy), g2(p[B], fx - 1, fy), u),
      lerp(g2(p[A + 1], fx, fy - 1), g2(p[B + 1], fx - 1, fy - 1), u), fade(fy));
  }
  fbm(x: number, y: number, octaves: number): number {
    let s = 0, a = 1, n = 0;
    for (let i = 0; i < octaves; i++) { s += a * this.n2(x, y); n += a; a *= 0.5; x = x * 2 + 17.3; y = y * 2 - 9.1; }
    return s / n;
  }
  n3(x: number, y: number, z: number): number {
    const p = this.p, xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = x - xi, fy = y - yi, fz = z - zi, X = xi & 255, Y = yi & 255, Z = zi & 255;
    const u = fade(fx), v = fade(fy);
    const A = p[X] + Y, B = p[X + 1] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, BA = p[B] + Z, BB = p[B + 1] + Z;
    const l0 = lerp(lerp(g3(p[AA], fx, fy, fz), g3(p[BA], fx - 1, fy, fz), u), lerp(g3(p[AB], fx, fy - 1, fz), g3(p[BB], fx - 1, fy - 1, fz), u), v);
    const l1 = lerp(lerp(g3(p[AA + 1], fx, fy, fz - 1), g3(p[BA + 1], fx - 1, fy, fz - 1), u), lerp(g3(p[AB + 1], fx, fy - 1, fz - 1), g3(p[BB + 1], fx - 1, fy - 1, fz - 1), u), v);
    return lerp(l0, l1, fade(fz));
  }
}
