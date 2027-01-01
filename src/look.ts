import type { Box } from './avatar';

/** Apparence du personnage. Tout se combine librement ; un personnage tout prêt n'est qu'un ensemble de ces choix. */
export interface Look {
  skin: number; hair: Hair; hairColor: number;
  outfit: Outfit; top: number; pants: number; shoes: number; accent: number;
  hat: Hat; hatColor: number; eyes: Eyewear; back: Back;
}
export const HAIRS = { aucun: 'Sans', courts: 'Courts', longs: 'Longs', queue: 'Queue de cheval', couettes: 'Couettes', boucles: 'Bouclés', chignon: 'Chignon', crete: 'Crête' };
export const OUTFITS = { simple: 'T-shirt', explorateur: 'Manteau', salopette: 'Salopette', armure: 'Armure', spatiale: 'Combinaison', robot: 'Robot', pirate: 'Gilet' };
export const HATS = { aucun: 'Sans', chapeau: 'Chapeau', casquette: 'Casquette', couronne: 'Couronne', kepi: 'Képi', heaume: 'Heaume', spatial: 'Casque spatial', tricorne: 'Tricorne', antenne: 'Antenne' };
export const EYEWEAR = { aucun: 'Sans', lunettes: 'Lunettes', soleil: 'Lunettes de soleil', bandeau: 'Cache-œil' };
export const BACKS = { aucun: 'Sans', sac: 'Sac à dos', cape: 'Cape', reservoirs: 'Réservoirs' };
export type Hair = keyof typeof HAIRS; export type Outfit = keyof typeof OUTFITS; export type Hat = keyof typeof HATS;
export type Eyewear = keyof typeof EYEWEAR; export type Back = keyof typeof BACKS;

type Swatch = [color: number, name: string];
export const SKINS: Swatch[] = [[0xffdfc4, 'très claire'], [0xf0bd94, 'claire'], [0xd99a6c, 'dorée'], [0xb87a4e, 'mate'], [0x8d5836, 'brune'], [0x5b3825, 'foncée'], [0xaebbc6, 'métal'], [0x8fc978, 'verte'], [0x86b6ea, 'bleue'], [0xd7a3e0, 'violette']];
export const HAIR_COLORS: Swatch[] = [[0x23202e, 'noir'], [0x4a2b3d, 'prune'], [0x5f3a24, 'brun'], [0x96602f, 'châtain'], [0xe6b84f, 'blond'], [0xc9552a, 'roux'], [0xd9d9df, 'gris'], [0xf07fae, 'rose'], [0x3f8fd8, 'bleu'], [0x4faa5b, 'vert']];
export const COLORS: Swatch[] = [[0xfffdf4, 'blanc'], [0xaebbc6, 'gris'], [0x2b303c, 'noir'], [0x5a3a2e, 'marron'], [0xb8323a, 'rouge'], [0xff7a3d, 'orange'], [0xf4b63f, 'jaune'], [0x5b9a52, 'vert'], [0x2f8f83, 'turquoise'], [0x3f8fd8, 'bleu'], [0x39466b, 'bleu nuit'], [0x8656b3, 'violet'], [0xf07fae, 'rose']];

export const EXPLORER: Look = { skin: 0xd99a6c, hair: 'courts', hairColor: 0x4a2b3d, outfit: 'explorateur', top: 0x2f8f83, pants: 0x39466b, shoes: 0x5a3a2e, accent: 0xff7a3d, hat: 'chapeau', hatColor: 0xf4b63f, eyes: 'aucun', back: 'sac' };
export const PRESETS: { name: string; look: Look }[] = [
  { name: 'Explorateur', look: EXPLORER },
  { name: 'Conductrice de train', look: { skin: 0xb87a4e, hair: 'queue', hairColor: 0xc9552a, outfit: 'salopette', top: 0xb8323a, pants: 0x3f8fd8, shoes: 0x2b303c, accent: 0xf4b63f, hat: 'kepi', hatColor: 0x39466b, eyes: 'aucun', back: 'aucun' } },
  { name: 'Chevalier', look: { skin: 0xf0bd94, hair: 'courts', hairColor: 0x96602f, outfit: 'armure', top: 0xaebbc6, pants: 0xaebbc6, shoes: 0x2b303c, accent: 0xb8323a, hat: 'heaume', hatColor: 0xaebbc6, eyes: 'aucun', back: 'cape' } },
  { name: 'Astronaute', look: { skin: 0x8d5836, hair: 'boucles', hairColor: 0x23202e, outfit: 'spatiale', top: 0xfffdf4, pants: 0xfffdf4, shoes: 0xaebbc6, accent: 0xff7a3d, hat: 'spatial', hatColor: 0xfffdf4, eyes: 'aucun', back: 'reservoirs' } },
  { name: 'Robot', look: { skin: 0xaebbc6, hair: 'aucun', hairColor: 0x23202e, outfit: 'robot', top: 0xf4b63f, pants: 0x2b303c, shoes: 0xf4b63f, accent: 0xb8323a, hat: 'antenne', hatColor: 0xaebbc6, eyes: 'aucun', back: 'aucun' } },
  { name: 'Pirate', look: { skin: 0xffdfc4, hair: 'longs', hairColor: 0x23202e, outfit: 'pirate', top: 0xb8323a, pants: 0x2b303c, shoes: 0x5a3a2e, accent: 0xf4b63f, hat: 'tricorne', hatColor: 0x2b303c, eyes: 'bandeau', back: 'aucun' } },
];

/** Relit une apparence enregistrée. Un choix inconnu (version plus récente, donnée abîmée) reprend celui de l'explorateur. */
export function readLook(raw: unknown): Look {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: Record<string, unknown> = { ...EXPLORER };
  const lists: Record<string, object> = { hair: HAIRS, outfit: OUTFITS, hat: HATS, eyes: EYEWEAR, back: BACKS };
  for (const k in EXPLORER) {
    const v = r[k];
    if (k in lists ? typeof v === 'string' && Object.hasOwn(lists[k], v) : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffff) out[k] = v;
  }
  return out as unknown as Look;
}
export const sameLook = (a: Look, b: Look) => (Object.keys(EXPLORER) as (keyof Look)[]).every(k => a[k] === b[k]);

const OPEN_HATS: Hat[] = ['aucun', 'couronne', 'antenne'], HELMETS: Hat[] = ['heaume', 'spatial'];
/** Le chapeau empêche-t-il de voir la coiffure ? */
export const hidesHair = (l: Look) => l.hair !== 'aucun' && (HELMETS.includes(l.hat) || (!OPEN_HATS.includes(l.hat) && (l.hair === 'crete' || l.hair === 'chignon')));

const WHITE = 0xfffdf4, INK = 0x23202e, STEEL = 0xaebbc6, GOLD = 0xf4b63f, PACK = 0x8a5638, PACK_L = 0xb67a4c, GLOW = 0x7df3ff;
const dark = (c: number, k = 0.78) => (Math.round((c >> 16) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
/** La même boîte à gauche et à droite. */
const both = (x: number, y: number, z: number, w: number, h: number, d: number, c: number): Box[] => [[-x, y, z, w, h, d, c], [x, y, z, w, h, d, c]];

function hair(l: Look): Box[] {
  const c = l.hairColor, s = l.hair, bare = OPEN_HATS.includes(l.hat);
  if (s === 'aucun' || HELMETS.includes(l.hat)) return s === 'aucun' && !HELMETS.includes(l.hat) && l.outfit !== 'robot' ? both(0.245, 0.2, 0, 0.04, 0.1, 0.08, dark(l.skin, 0.92)) : [];
  const ears = both(0.245, 0.2, 0, 0.04, 0.1, 0.08, dark(l.skin, 0.92));
  if (s === 'crete') return bare ? [...ears, [0, 0.5, 0.02, 0.1, 0.2, 0.48, c], [0, 0.3, 0.23, 0.1, 0.3, 0.07, c]] : ears;
  const sides: Box[] = [[0, 0.24, 0.05, 0.5, 0.36, 0.38, c]], top: Box[] = bare ? [[0, 0.45, 0.01, 0.5, 0.07, 0.47, c], [0, 0.385, -0.215, 0.5, 0.08, 0.04, c]] : [];
  const tie = l.accent;
  switch (s) {
    case 'longs': return [...sides, ...top, [0, 0.06, 0.22, 0.5, 0.46, 0.1, c], ...both(0.245, 0.1, -0.1, 0.06, 0.4, 0.18, c)];
    case 'queue': return [...sides, ...top, [0, 0.3, 0.27, 0.1, 0.1, 0.08, tie], [0, 0.29, 0.35, 0.16, 0.16, 0.12, c], [0, 0.11, 0.37, 0.12, 0.28, 0.1, c]];
    case 'couettes': return [...sides, ...top, ...both(0.28, 0.27, 0.05, 0.08, 0.09, 0.09, tie), ...both(0.37, 0.22, 0.05, 0.13, 0.2, 0.16, c), ...both(0.37, 0.05, 0.05, 0.1, 0.18, 0.12, c)];
    case 'boucles': return [[0, 0.22, 0.07, 0.6, 0.36, 0.42, c], ...both(0.28, 0.3, -0.02, 0.12, 0.14, 0.2, c), ...both(0.27, 0.08, 0.1, 0.12, 0.14, 0.24, c), [0, 0.12, 0.27, 0.4, 0.2, 0.1, c],
      ...(bare ? [[0, 0.47, 0.03, 0.58, 0.16, 0.5, c], [0, 0.56, 0.03, 0.38, 0.08, 0.34, c], ...both(0.13, 0.4, -0.22, 0.2, 0.1, 0.07, c)] as Box[] : [])];
    case 'chignon': return [...sides, ...top, ...(bare ? [[0, 0.5, 0.1, 0.18, 0.05, 0.18, tie], [0, 0.6, 0.1, 0.24, 0.17, 0.24, c]] as Box[] : [])];
    default: return [...sides, ...top];
  }
}
function hat(l: Look): Box[] {
  const c = l.hatColor, d = dark(c), a = l.accent;
  switch (l.hat) {
    case 'chapeau': return [[0, 0.42, 0, 0.76, 0.05, 0.74, c], [0, 0.47, 0, 0.5, 0.06, 0.48, a], [0, 0.56, 0, 0.46, 0.14, 0.44, c], [0, 0.64, 0, 0.3, 0.04, 0.28, d]];
    case 'casquette': return [[0, 0.45, 0.02, 0.53, 0.1, 0.5, c], [0, 0.53, 0.03, 0.45, 0.08, 0.42, c], [0, 0.42, -0.33, 0.44, 0.04, 0.24, d], [0, 0.585, 0.03, 0.08, 0.03, 0.08, a], [0, 0.48, -0.235, 0.14, 0.08, 0.02, a]];
    case 'couronne': {
      const y = l.hair === 'aucun' || l.hair === 'crete' ? 0.46 : l.hair === 'boucles' ? 0.57 : 0.51, r = l.hair === 'boucles' ? 0.29 : 0.255, w = r * 2 + 0.04;
      const ring: Box[] = [[0, y, -r, w, 0.09, 0.04, c], [0, y, r, w, 0.09, 0.04, c], ...both(r, y, 0, 0.04, 0.09, r * 2 - 0.04, c)];
      for (const x of [-r, 0, r]) for (const z of [-r, 0, r]) if (x || z) ring.push([x, y + 0.085, z, 0.07, 0.08, 0.05, x && z ? c : d]);
      return [...ring, [0, y, -r - 0.025, 0.08, 0.06, 0.02, a]];
    }
    case 'kepi': return [[0, 0.49, 0, 0.52, 0.16, 0.5, c], [0, 0.43, 0, 0.54, 0.05, 0.52, a], [0, 0.58, 0.01, 0.58, 0.05, 0.54, c], [0, 0.405, -0.33, 0.42, 0.03, 0.18, INK], [0, 0.5, -0.255, 0.11, 0.09, 0.02, GOLD]];
    case 'heaume': return [[0, 0.24, 0.06, 0.54, 0.46, 0.4, c], [0, 0.46, 0, 0.55, 0.1, 0.53, c], [0, 0.375, -0.235, 0.56, 0.08, 0.06, d], [0, 0.24, -0.255, 0.05, 0.22, 0.05, d], ...both(0.225, 0.13, -0.19, 0.1, 0.26, 0.12, c), [0, 0.57, 0, 0.09, 0.14, 0.46, a], [0, 0.42, 0.29, 0.09, 0.4, 0.1, a]];
    case 'spatial': return [[0, 0.24, 0.1, 0.66, 0.58, 0.44, c], [0, 0.52, -0.03, 0.66, 0.12, 0.62, c], ...both(0.3, 0.24, -0.21, 0.06, 0.5, 0.2, c), [0, -0.02, -0.21, 0.66, 0.1, 0.2, c],
      [0, 0.475, -0.33, 0.56, 0.04, 0.03, a], [0, 0.04, -0.32, 0.56, 0.04, 0.03, a], ...both(0.27, 0.257, -0.32, 0.04, 0.4, 0.03, a), ...both(0.35, 0.24, 0.05, 0.06, 0.18, 0.18, d), [0.35, 0.44, 0.05, 0.025, 0.3, 0.025, STEEL], [0.35, 0.61, 0.05, 0.06, 0.06, 0.06, a]];
    case 'tricorne': return [[0, 0.43, 0, 0.7, 0.04, 0.64, c], [0, 0.51, 0.02, 0.46, 0.16, 0.44, d], ...both(0.35, 0.5, 0.05, 0.05, 0.16, 0.54, c), [0, 0.5, 0.31, 0.7, 0.16, 0.05, c], [0, 0.52, -0.31, 0.52, 0.2, 0.05, c],
      ...both(0.35, 0.59, 0.05, 0.06, 0.03, 0.55, a), [0, 0.59, 0.31, 0.72, 0.03, 0.06, a], [0, 0.63, -0.31, 0.53, 0.03, 0.06, a], [0, 0.52, -0.34, 0.1, 0.1, 0.02, WHITE], [0, 0.52, -0.345, 0.18, 0.035, 0.02, WHITE]];
    case 'antenne': return [[0, 0.45, 0, 0.18, 0.05, 0.18, d], [0, 0.55, 0, 0.035, 0.22, 0.035, c], [0, 0.68, 0, 0.1, 0.1, 0.1, a], ...both(0.27, 0.24, 0, 0.07, 0.15, 0.15, d), ...both(0.31, 0.24, 0, 0.03, 0.08, 0.08, a)];
    default: return [];
  }
}
function eyewear(l: Look): Box[] {
  const stems = both(0.26, 0.26, -0.09, 0.02, 0.03, 0.29, INK);
  switch (l.eyes) {
    case 'lunettes': return [...both(0.12, 0.315, -0.235, 0.17, 0.02, 0.03, INK), ...both(0.12, 0.165, -0.235, 0.17, 0.02, 0.03, INK), ...both(0.045, 0.24, -0.235, 0.02, 0.15, 0.03, INK), ...both(0.2, 0.24, -0.235, 0.02, 0.15, 0.03, INK), ...both(0.23, 0.26, -0.235, 0.06, 0.025, 0.02, INK), [0, 0.26, -0.235, 0.08, 0.02, 0.03, INK], ...stems];
    case 'soleil': return [...both(0.12, 0.24, -0.235, 0.18, 0.13, 0.03, INK), ...both(0.15, 0.275, -0.252, 0.06, 0.025, 0.006, 0x6f7f9c), [0, 0.27, -0.235, 0.48, 0.03, 0.028, INK], ...stems];
    case 'bandeau': return [[0.12, 0.24, -0.23, 0.14, 0.14, 0.02, INK], [0, 0.325, -0.222, 0.51, 0.03, 0.02, INK], ...both(0.256, 0.325, 0.01, 0.012, 0.03, 0.46, INK), [0, 0.325, 0.235, 0.52, 0.03, 0.012, INK]];
    default: return [];
  }
}
function face(l: Look): Box[] {
  if (l.outfit === 'robot') return [[0, 0.22, 0, 0.46, 0.42, 0.42, l.skin], [0, 0.24, -0.212, 0.38, 0.15, 0.012, INK], ...both(0.11, 0.24, -0.222, 0.08, 0.08, 0.012, GLOW), [0, 0.09, -0.212, 0.22, 0.06, 0.012, INK], ...both(0.05, 0.09, -0.22, 0.02, 0.06, 0.012, l.skin)];
  return [[0, 0.22, 0, 0.46, 0.42, 0.42, l.skin], [0, 0.17, -0.235, 0.09, 0.08, 0.06, dark(l.skin, 0.9)], ...both(0.12, 0.24, -0.212, 0.09, 0.12, 0.012, WHITE), ...both(0.105, 0.23, -0.22, 0.05, 0.09, 0.012, INK), [0, 0.075, -0.212, 0.14, 0.03, 0.012, dark(l.skin, 0.62)]];
}
function torso(l: Look): Box[] {
  const c = l.top, d = dark(c), a = l.accent, p = l.pants, plain: Box = [0, 0.24, 0, 0.44, 0.5, 0.26, c], hips: Box = [0, -0.01, 0, 0.46, 0.08, 0.28, dark(p, 0.85)];
  switch (l.outfit) {
    case 'explorateur': return [plain, [0, -0.01, 0, 0.46, 0.08, 0.28, d], [0, 0.22, -0.135, 0.05, 0.4, 0.02, d], [0, 0.09, -0.14, 0.12, 0.09, 0.03, GOLD], [0, 0.5, 0, 0.36, 0.12, 0.34, a]];
    case 'salopette': return [plain, [0, 0.07, 0, 0.46, 0.22, 0.28, p], [0, 0.25, -0.135, 0.28, 0.18, 0.02, p], [0, 0.25, 0.135, 0.28, 0.18, 0.02, p], ...both(0.12, 0.41, 0, 0.06, 0.18, 0.29, p), ...both(0.12, 0.31, -0.15, 0.05, 0.05, 0.02, a), [0, 0.2, -0.15, 0.14, 0.08, 0.015, dark(p)]];
    case 'armure': return [plain, [0, 0.36, -0.14, 0.36, 0.2, 0.03, dark(c, 0.92)], [0, 0.13, -0.14, 0.24, 0.28, 0.03, a], [0, 0.17, -0.158, 0.05, 0.16, 0.012, GOLD], [0, 0.18, -0.158, 0.13, 0.04, 0.012, GOLD], [0, 0.02, 0, 0.47, 0.07, 0.29, PACK], [0, 0.49, 0, 0.32, 0.06, 0.28, d]];
    case 'spatiale': return [[0, 0.24, 0, 0.47, 0.5, 0.29, c], [0, 0.02, 0, 0.48, 0.06, 0.3, a], [0, 0.29, -0.155, 0.26, 0.16, 0.03, STEEL], [-0.07, 0.32, -0.172, 0.06, 0.05, 0.012, 0xb8323a], [0.02, 0.32, -0.172, 0.06, 0.05, 0.012, 0x5b9a52], [0, 0.25, -0.172, 0.18, 0.03, 0.012, INK], [0, 0.5, 0, 0.36, 0.06, 0.3, STEEL]];
    case 'robot': return [[0, 0.24, 0, 0.46, 0.46, 0.3, c], [0, -0.01, 0, 0.36, 0.08, 0.24, INK], [0, 0.29, -0.155, 0.32, 0.22, 0.02, INK], [-0.09, 0.33, -0.17, 0.08, 0.08, 0.012, a], [0.06, 0.33, -0.17, 0.14, 0.03, 0.012, GLOW], [0.06, 0.27, -0.17, 0.14, 0.03, 0.012, 0x7ee08a], [0, 0.09, -0.155, 0.3, 0.03, 0.012, d]];
    case 'pirate': return [[0, 0.24, 0, 0.42, 0.5, 0.25, WHITE], ...[0.12, 0.24, 0.36].map((y): Box => [0, y, -0.128, 0.2, 0.05, 0.012, 0x39466b]), ...both(0.155, 0.24, 0, 0.15, 0.51, 0.29, c), [0, 0.24, 0.11, 0.44, 0.51, 0.07, c], ...both(0.09, 0.24, -0.148, 0.025, 0.5, 0.012, a), [0, 0.03, 0, 0.47, 0.09, 0.3, PACK], [0, 0.03, -0.155, 0.11, 0.1, 0.02, GOLD]];
    default: return [plain, hips, [0, 0.27, 0, 0.45, 0.08, 0.27, a], [0, 0.485, 0, 0.26, 0.03, 0.27, d]];
  }
}
function arm(l: Look): Box[] {
  const c = l.top, d = dark(c), a = l.accent, hand: Box = [0, -0.43, 0, 0.13, 0.12, 0.15, l.skin], sleeve: Box = [0, -0.16, 0, 0.15, 0.36, 0.18, c];
  switch (l.outfit) {
    case 'explorateur': return [sleeve, [0, -0.35, 0, 0.17, 0.06, 0.2, d], hand];
    case 'armure': return [sleeve, [0, 0, 0, 0.21, 0.14, 0.25, d], [0, 0.045, 0, 0.22, 0.03, 0.26, a], [0, -0.32, 0, 0.18, 0.14, 0.21, d], [0, -0.43, 0, 0.14, 0.11, 0.16, INK]];
    case 'spatiale': return [[0, -0.16, 0, 0.17, 0.38, 0.2, c], [0, -0.1, 0, 0.18, 0.04, 0.21, a], [0, -0.35, 0, 0.19, 0.05, 0.22, STEEL], [0, -0.43, 0, 0.16, 0.12, 0.18, STEEL]];
    case 'robot': return [[0, 0, 0, 0.17, 0.14, 0.2, c], [0, -0.14, 0, 0.09, 0.2, 0.11, INK], [0, -0.3, 0, 0.16, 0.16, 0.19, c], [0, -0.4, 0, 0.12, 0.05, 0.14, INK], ...both(0.05, -0.46, 0, 0.035, 0.09, 0.14, l.skin)];
    case 'pirate': return [[0, -0.16, 0, 0.16, 0.36, 0.19, WHITE], [0, -0.33, 0, 0.18, 0.06, 0.21, 0xdedacb], hand];
    default: return [[0, -0.07, 0, 0.16, 0.18, 0.19, c], [0, -0.25, 0, 0.13, 0.26, 0.15, l.skin], hand];
  }
}
function leg(l: Look): Box[] {
  const p = l.pants, s = l.shoes, thigh: Box = [0, -0.18, 0, 0.19, 0.38, 0.22, p], boot: Box = [0, -0.46, -0.02, 0.21, 0.2, 0.28, s];
  switch (l.outfit) {
    case 'explorateur': return [thigh, boot, [0, -0.36, 0, 0.22, 0.05, 0.25, PACK_L]];
    case 'armure': return [thigh, boot, [0, -0.24, -0.1, 0.17, 0.1, 0.06, dark(p)], [0, -0.36, 0, 0.215, 0.05, 0.25, dark(p)]];
    case 'spatiale': return [[0, -0.18, 0, 0.21, 0.38, 0.24, p], [0, -0.34, 0, 0.22, 0.04, 0.25, l.accent], boot, [0, -0.54, -0.02, 0.22, 0.04, 0.29, INK]];
    case 'robot': return [[0, -0.05, 0, 0.18, 0.14, 0.2, p], [0, -0.22, 0, 0.1, 0.24, 0.12, STEEL], boot];
    case 'pirate': return [thigh, boot, [0, -0.34, 0, 0.225, 0.07, 0.27, dark(s, 1.25)]];
    default: return [[0, -0.21, 0, 0.19, 0.44, 0.22, p], [0, -0.49, -0.02, 0.21, 0.14, 0.28, s], [0, -0.545, -0.02, 0.215, 0.03, 0.29, WHITE]];
  }
}
function back(l: Look): Box[] {
  switch (l.back) {
    case 'sac': return [[0, 0.24, 0.22, 0.36, 0.4, 0.18, PACK], [0, 0.13, 0.32, 0.24, 0.16, 0.05, PACK_L], [0, 0.48, 0.21, 0.42, 0.11, 0.14, 0xe8dcc0]];
    case 'reservoirs': return [[0, 0.27, 0.16, 0.3, 0.3, 0.08, 0x7b8b96], ...both(0.11, 0.26, 0.25, 0.18, 0.42, 0.18, WHITE), ...both(0.11, 0.36, 0.25, 0.19, 0.05, 0.19, l.accent), ...both(0.11, 0.02, 0.25, 0.1, 0.07, 0.1, 0x54626c)];
    case 'cape': return l.outfit === 'explorateur' ? [] : [[0, 0.485, 0.03, 0.42, 0.05, 0.3, dark(l.accent)]];
    default: return [];
  }
}
/** Les boîtes de chaque partie du corps, dans le repère de son articulation. */
export function bodyParts(l: Look): Record<'torso' | 'head' | 'arm' | 'leg' | 'tail' | 'cape', Box[]> {
  const a = l.accent;
  return {
    torso: [[0, 0.52, 0, 0.22, 0.14, 0.2, l.outfit === 'robot' ? INK : dark(l.skin, 0.9)], ...torso(l), ...back(l)], head: [...face(l), ...hair(l), ...hat(l), ...eyewear(l)], arm: arm(l), leg: leg(l),
    // Le bout de l'écharpe passe sous la cape : on ne montre que l'un des deux.
    tail: l.outfit === 'explorateur' && l.back !== 'cape' ? [[0, -0.14, 0.02, 0.12, 0.28, 0.04, a], [0, -0.3, 0.02, 0.12, 0.05, 0.04, WHITE]] : [],
    cape: l.back === 'cape' ? [[0, -0.4, 0.02, 0.5, 0.8, 0.035, a], [0, -0.78, 0.02, 0.51, 0.05, 0.045, dark(a)]] : [],
  };
}
