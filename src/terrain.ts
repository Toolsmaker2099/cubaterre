import { AIR, BEDROCK, DIRT, GRASS, LEAVES, LOG, SAND, SNOW, STONE, WATER } from './blocks';
import { hash2, Noise } from './noise';

export const CS = 16, H = 96, SEA = 30;
export const VOL = CS * CS * H;
export const idx = (x: number, y: number, z: number) => x + z * CS + y * CS * CS;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Génère le relief d'un morceau de monde, uniquement à partir de la graine et des coordonnées. */
export class Terrain {
  private a: Noise; private b: Noise; private c: Noise;
  constructor(readonly seed: number) { this.a = new Noise(seed); this.b = new Noise(seed + 101); this.c = new Noise(seed + 202); }

  height(x: number, z: number): number {
    const land = this.a.fbm(x / 210, z / 210, 3);
    const hills = this.b.fbm(x / 58, z / 58, 3);
    const mount = smooth(0.08, 0.42, this.b.n2(x / 260 + 40, z / 260 - 12));
    const ridge = 1 - Math.abs(this.a.fbm(x / 92 + 70, z / 92 + 31, 3)) * 2.2;
    const h = 34 + land * 26 + hills * 9 + mount * Math.max(0, ridge) * 40;
    return Math.max(6, Math.min(H - 14, Math.floor(h)));
  }
  /** Négatif : froid. Positif : chaud et sec. */
  climate(x: number, z: number): number { return this.c.fbm(x / 330 + 5, z / 330 + 5, 2) + this.c.n2(x / 24, z / 24) * 0.03; }

  surface(h: number, t: number): number {
    if (h <= SEA + 1) return SAND;
    if (h > 60 || t < -0.24) return SNOW;
    return t > 0.26 ? SAND : GRASS;
  }

  generate(cx: number, cz: number): Uint16Array {
    const d = new Uint16Array(VOL), ox = cx * CS, oz = cz * CS;
    // Bruit 3D calculé tous les 4 blocs puis interpolé, pour rester léger sur téléphone.
    const G = 5, GY = H / 4 + 1, f1 = new Float32Array(G * G * GY), f2 = new Float32Array(G * G * GY);
    for (let y = 0; y < GY; y++) for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
      const i = x + z * G + y * G * G, wx = ox + x * 4, wy = y * 4, wz = oz + z * 4;
      f1[i] = this.a.n3(wx / 30, wy / 20, wz / 30); f2[i] = this.b.n3(wx / 30, wy / 20, wz / 30);
    }
    const tri = (f: Float32Array, x: number, y: number, z: number) => {
      const X = x >> 2, Y = y >> 2, Z = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4, i = X + Z * G + Y * G * G, q = G * G;
      const m = (j: number) => (f[j] * (1 - u) + f[j + 1] * u) * (1 - w) + (f[j + G] * (1 - u) + f[j + G + 1] * u) * w;
      return m(i) * (1 - v) + m(i + q) * v;
    };
    for (let z = -2; z < CS + 2; z++) for (let x = -2; x < CS + 2; x++) {
      const wx = ox + x, wz = oz + z, h = this.height(wx, wz), t = this.climate(wx, wz), top = this.surface(h, t);
      if (x >= 0 && z >= 0 && x < CS && z < CS) {
        const under = top === SAND ? SAND : DIRT;
        for (let y = 0; y <= h; y++) {
          let b = y === 0 ? BEDROCK : y === h ? top : y > h - 4 ? under : STONE;
          if (h > 66 && y > h - 4 && y < h) b = STONE;
          // Pas de galerie juste sous l'eau, sinon la mer flotterait au-dessus du vide.
          if (y > 2 && (h > SEA + 3 || y < h - 5) && Math.abs(tri(f1, x, y, z)) < 0.075 && Math.abs(tri(f2, x, y, z)) < 0.085) b = AIR;
          d[idx(x, y, z)] = b;
        }
        for (let y = h + 1; y <= SEA; y++) d[idx(x, y, z)] = WATER;
      }
      if (h > SEA + 1 && (top === GRASS || (top === SNOW && h < 64))) this.tree(d, x, h, z, wx, wz, top === SNOW);
    }
    return d;
  }

  private tree(d: Uint16Array, x: number, h: number, z: number, wx: number, wz: number, conifer: boolean): void {
    const grove = this.c.n2(wx / 40 - 8, wz / 40 + 3);
    if (hash2(this.seed, wx, wz) > (grove > 0.12 ? 0.022 : 0.004)) return;
    const r = hash2(this.seed + 7, wx, wz);
    const put = (px: number, y: number, pz: number, b: number) => {
      if (px < 0 || pz < 0 || px >= CS || pz >= CS || y >= H) return;
      const i = idx(px, y, pz);
      if (d[i] === AIR || (b === LOG && d[i] === LEAVES)) d[i] = b;
    };
    const trunk = conifer ? 7 + Math.floor(r * 3) : 4 + Math.floor(r * 3);
    if (conifer) {
      for (let y = 2; y <= trunk + 1; y++) {
        const w = y > trunk ? 0 : y >= trunk - 1 ? 1 : (trunk - y) % 2 === 0 ? 2 : 1;
        for (let a = -w; a <= w; a++) for (let c = -w; c <= w; c++) if (Math.abs(a) + Math.abs(c) <= w + (w === 2 ? 0.5 : 0)) put(x + a, h + y, z + c, LEAVES);
      }
    } else {
      for (let y = -2; y <= 2; y++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++)
        if (a * a + c * c + y * y * 1.5 <= 5.4 + hash2(wx + a, wz + c, y) * 1.4) put(x + a, h + trunk + 1 + y, z + c, LEAVES);
    }
    for (let y = 1; y <= trunk; y++) put(x, h + y, z, LOG);
  }
}
