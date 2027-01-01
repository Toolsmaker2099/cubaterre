import { AIR, BEDROCK, CARROT, COAL_ORE, CROPS, CRYSTAL_ORE, DIRT, FLOWER, FLOWERS, GOLD_ORE, GRASS, IRON_ORE, LEAVES, LOG, SAND, SNOW, SOIL, STONE, WATER } from './blocks';
import { hash2, Noise, rng } from './noise';

export const CS = 16, H = 96, SEA = 30;
export const VOL = CS * CS * H;
export const idx = (x: number, y: number, z: number) => x + z * CS + y * CS * CS;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Types de monde. L'identifiant est sauvegardé et la lettre sert dans les numéros partagés : ne jamais les changer.
 * Changer le relief d'un type déjà publié déplacerait le sol sous les constructions des joueurs.
 */
export const KINDS = [
  { id: 'varie', letter: 'V', name: 'Varié', about: 'Collines, mer, forêts, neige et sable.' },
  { id: 'plat', letter: 'P', name: 'Plat', about: 'De l\'herbe à perte de vue, sans arbres ni eau. Idéal pour une ville ou des trains.' },
  { id: 'iles', letter: 'I', name: 'Îles', about: 'Des îles boisées, petites et grandes, au milieu de la mer.' },
  { id: 'montagnes', letter: 'M', name: 'Montagnes', about: 'De hauts sommets enneigés et des vallées vertes.' },
  { id: 'desert', letter: 'D', name: 'Désert', about: 'Des dunes de sable et quelques oasis.' },
  { id: 'neige', letter: 'N', name: 'Neige', about: 'Un pays tout blanc, avec des sapins et des lacs.' },
  { id: 'recolte', letter: 'R', name: 'Récolte', about: 'Ramasse tout à la main, creuse pour trouver du charbon, du fer, de l\'or et des cristaux, puis fabrique le reste à l\'établi. Seul, sans faim ni danger.' },
] as const;
export type Kind = (typeof KINDS)[number]['id'];
export const isKind = (k: unknown): k is Kind => KINDS.some(d => d.id === k);
/** Le même terrain demande la même graine ET le même type : le numéro partagé contient les deux, par exemple D482913. */
export const worldNumber = (seed: number, kind: Kind = 'varie'): string => KINDS.find(k => k.id === kind)!.letter + seed;
/** Lit un numéro, avec ou sans sa lettre. `null` s'il est mal écrit. */
export function readNumber(text: string): { seed: number; kind?: Kind } | null {
  const m = /^([A-Z]?)(\d{1,10})$/.exec(text.toUpperCase().replace(/[\s.-]/g, '')), kind = KINDS.find(k => k.letter === m?.[1])?.id;
  return m && (!m[1] || kind) ? { seed: Number(m[2]), kind } : null;
}

/** Génère le relief d'un morceau de monde, uniquement à partir de la graine, du type et des coordonnées. */
export class Terrain {
  private a: Noise; private b: Noise; private c: Noise;
  constructor(readonly seed: number, readonly kind: Kind = 'varie') { this.a = new Noise(seed); this.b = new Noise(seed + 101); this.c = new Noise(seed + 202); }

  height(x: number, z: number): number {
    const clamp = (h: number) => Math.max(6, Math.min(H - 14, Math.floor(h)));
    switch (this.kind) {
      case 'plat': return SEA + 4;
      case 'iles': {
        const isle = this.a.fbm(x / 74, z / 74, 3) + this.b.n2(x / 210, z / 210) * 0.25;
        return clamp(16 + smooth(-0.12, 0.2, isle) * 18 + smooth(0.14, 0.5, isle) * 22 + this.b.fbm(x / 30, z / 30, 2) * 4);
      }
      case 'montagnes': {
        const ridge = Math.max(0, 1 - Math.abs(this.a.fbm(x / 120 + 70, z / 120 + 31, 4)) * 3), mass = smooth(-0.3, 0.25, this.b.n2(x / 170, z / 170));
        return clamp(35 + this.c.fbm(x / 60, z / 60, 3) * 8 + ridge * ridge * (14 + mass * 38));
      }
      case 'desert': {
        // Crêtes de dunes, creusées par endroits jusqu'à l'eau pour former une oasis.
        const dune = 1 - Math.abs(this.b.fbm(x / 64, z / 40, 2)) * 2.4, oasis = smooth(0.36, 0.58, this.a.n2(x / 90, z / 90));
        return clamp(36 + this.a.fbm(x / 180 + 9, z / 180, 2) * 10 * (1 - oasis) + Math.max(0, dune) * 8 * (1 - oasis) - oasis * 10);
      }
      case 'neige': {
        const peak = smooth(0.1, 0.45, this.b.n2(x / 200 + 40, z / 200 - 12));
        return clamp(35 + this.a.fbm(x / 190, z / 190, 3) * 22 + this.b.fbm(x / 58, z / 58, 3) * 9 + peak * 24);
      }
    }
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
    switch (this.kind) {
      case 'plat': return GRASS;
      case 'montagnes': if (h > SEA + 1) return h > 60 ? SNOW : h > 52 ? STONE : GRASS; break;
      case 'iles': return h <= SEA + 1 ? SAND : GRASS;
      case 'desert': return h > SEA && h <= SEA + 3 ? GRASS : SAND;
      case 'neige': return h >= SEA ? SNOW : SAND;
    }
    if (h <= SEA + 1) return SAND;
    if (h > 60 || t < -0.24) return SNOW;
    return t > 0.26 ? SAND : GRASS;
  }

  /** Bon endroit pour commencer : au sec, pas trop haut et, en montagne, sur un sol à peu près plat. */
  start(x: number, z: number): boolean {
    const h = this.height(x, z);
    if (h <= SEA + 2 || h >= 48) return false;
    // Le bois est la première chose à ramasser : on commence près d'une forêt.
    if (this.kind === 'recolte') return Math.abs(this.climate(x, z)) < 0.2 && this.density(x, z) > 0.02;
    if (this.kind === 'varie') return Math.abs(this.climate(x, z)) < 0.2;
    return [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([a, b]) => { const n = this.height(x + a, z + b); return n > SEA && Math.abs(n - h) <= 3; });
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
        const under = top === SAND ? SAND : this.kind === 'montagnes' && h > 48 ? STONE : DIRT;
        for (let y = 0; y <= h; y++) {
          let b = y === 0 ? BEDROCK : y === h ? top : y > h - 4 ? under : STONE;
          if (h > 66 && y > h - 4 && y < h) b = STONE;
          // Pas de galerie juste sous l'eau, sinon la mer flotterait au-dessus du vide.
          if (y > 2 && ((h > SEA + 3 && this.kind !== 'plat') || y < h - 5) && Math.abs(tri(f1, x, y, z)) < 0.075 && Math.abs(tri(f2, x, y, z)) < 0.085) b = AIR;
          d[idx(x, y, z)] = b;
        }
        for (let y = h + 1; y <= SEA; y++) d[idx(x, y, z)] = WATER;
      }
      if (this.wooded(h, top)) this.tree(d, x, h, z, wx, wz, top === SNOW);
    }
    if (this.kind === 'recolte') this.riches(d, cx, cz);
    return d;
  }

  /** Monde « Récolte » : filons dans la pierre, fleurs et légumes sauvages dans l'herbe. */
  private riches(d: Uint16Array, cx: number, cz: number): void {
    const r = rng(Math.floor(hash2(this.seed + 55, cx, cz) * 2 ** 31)), n = (k: number) => Math.floor(r() * k);
    for (const [ore, veins, size, low, high] of [[COAL_ORE, 9, 8, 6, 52], [IRON_ORE, 7, 6, 4, 40], [GOLD_ORE, 4, 4, 2, 24], [CRYSTAL_ORE, 3, 3, 2, 15]]) for (let v = 0; v < veins; v++) {
      let x = n(CS), y = low + n(high - low), z = n(CS);
      for (let k = 0; k < size; k++) {
        if (d[idx(x, y, z)] === STONE) d[idx(x, y, z)] = ore;
        const way = n(6), go = way & 1 ? 1 : -1;
        if (way < 2) x = Math.max(0, Math.min(CS - 1, x + go)); else if (way < 4) z = Math.max(0, Math.min(CS - 1, z + go)); else y = Math.max(1, y + go);
      }
    }
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = cx * CS + x, wz = cz * CS + z, k = hash2(this.seed + 31, wx, wz);
      if (k > 0.026) continue;
      const h = this.height(wx, wz), i = idx(x, h, z), up = i + CS * CS;
      if (d[i] !== GRASS || d[up] !== AIR) continue;
      if (k < 0.021) d[up] = FLOWER + Math.floor(hash2(this.seed + 32, wx >> 3, wz >> 3) * FLOWERS.length);
      else { d[i] = SOIL; d[up] = CARROT + 4 * Math.floor(hash2(this.seed + 33, wx, wz) * CROPS.length) + 3; }
    }
  }

  /** Des arbres peuvent-ils pousser sur ce sol ? */
  wooded(h: number, top: number): boolean { return h > SEA + 1 && this.kind !== 'plat' && (top === GRASS || (top === SNOW && h < 64)); }
  /** Part des colonnes qui portent un arbre à cet endroit. */
  density(wx: number, wz: number): number {
    return this.kind === 'desert' || this.kind === 'iles' ? 0.03 : this.c.n2(wx / 40 - 8, wz / 40 + 3) > 0.12 ? 0.022 : 0.004;
  }
  /** Un arbre pousse-t-il dans cette colonne, si le sol s'y prête ? */
  sprouts(wx: number, wz: number): boolean { const k = hash2(this.seed, wx, wz); return k <= 0.03 && k <= this.density(wx, wz); }
  trunk(wx: number, wz: number, conifer: boolean): number { return (conifer ? 7 : 4) + Math.floor(hash2(this.seed + 7, wx, wz) * 3); }

  private tree(d: Uint16Array, x: number, h: number, z: number, wx: number, wz: number, conifer: boolean): void {
    if (!this.sprouts(wx, wz)) return;
    const put = (px: number, y: number, pz: number, b: number) => {
      if (px < 0 || pz < 0 || px >= CS || pz >= CS || y >= H) return;
      const i = idx(px, y, pz);
      if (d[i] === AIR || (b === LOG && d[i] === LEAVES)) d[i] = b;
    };
    const trunk = this.trunk(wx, wz, conifer);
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
