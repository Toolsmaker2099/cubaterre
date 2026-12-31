/** Registre des blocs. Les identifiants sont enregistrés dans les sauvegardes : ne jamais les renuméroter. */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, COBBLE = 4, SAND = 5, SNOW = 6, LOG = 7,
  PLANKS = 8, LEAVES = 9, BRICKS = 10, GLASS = 11, LANTERN = 12, WATER = 13, BEDROCK = 14, TNT = 15,
  /** Eau courante : FLOW = niveau 7 (la plus haute), FLOW + 6 = niveau 1. */
  FLOW = 16,
  /** Rails : dix formes à la suite (voir rails.ts), de 23 à 32. */
  RAIL = 23,
  /** Objets de la barre qui ne sont pas des blocs : ils ne vont jamais dans la grille. */
  TRAIN = 33, WAGON = 34,
  /** Blocs de couleur : douze teintes à la suite pour chaque matière, dans l'ordre de HUES (35 à 70). */
  WOOL = 35, CONCRETE = 47, STAINED = 59;

/** Les douze teintes : nom, accord au masculin et au féminin, couleur. L'ordre est enregistré dans les sauvegardes. */
export const HUES: { m: string; f: string; color: number }[] = [
  { m: 'blanc', f: 'blanche', color: 0xeeece4 }, { m: 'gris', f: 'grise', color: 0x8b9097 },
  { m: 'noir', f: 'noire', color: 0x2b2a31 }, { m: 'marron', f: 'marron', color: 0x7b4d30 },
  { m: 'rouge', f: 'rouge', color: 0xc23a36 }, { m: 'orange', f: 'orange', color: 0xee8130 },
  { m: 'jaune', f: 'jaune', color: 0xf4c93c }, { m: 'vert', f: 'verte', color: 0x4f9d45 },
  { m: 'turquoise', f: 'turquoise', color: 0x2fb0a8 }, { m: 'bleu', f: 'bleue', color: 0x3a62bd },
  { m: 'violet', f: 'violette', color: 0x8549ae }, { m: 'rose', f: 'rose', color: 0xef8fb2 },
];

/** Couches de la texture (voir textures.ts), 64 au plus. Elles ne sont pas enregistrées : on peut les renuméroter. */
export const T = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, snow: 6, logSide: 7, logTop: 8,
  planks: 9, leaves: 10, bricks: 11, glass: 12, lantern: 13, water: 14, bedrock: 15, tntSide: 16, tntTop: 17,
  railStraight: 18, railCurve: 19, railMetal: 20,
  /** Douze couches chacune, dans l'ordre de HUES. */
  wool: 21, concrete: 33, stained: 45,
} as const;
export const LAYERS = 57;

export type Pass = 'opaque' | 'cutout' | 'glass' | 'water';
export interface BlockDef {
  name: string; top: number; side: number; bottom: number; pass: Pass;
  /** Arrête les déplacements du joueur. */
  solid: boolean;
  /** Cache entièrement la face du voisin et fait de l'ombre. */
  opaque: boolean;
  /** Couleur des éclats quand on casse le bloc. */
  color: number;
}
const def = (name: string, top: number, side: number, bottom: number, color: number, pass: Pass = 'opaque'): BlockDef =>
  ({ name, top, side, bottom, color, pass, solid: pass !== 'water', opaque: pass === 'opaque' });

export const BLOCKS: BlockDef[] = [];
BLOCKS[AIR] = { ...def('Air', 0, 0, 0, 0), solid: false, opaque: false };
BLOCKS[GRASS] = def('Herbe', T.grassTop, T.grassSide, T.dirt, 0x74b04a);
BLOCKS[DIRT] = def('Terre', T.dirt, T.dirt, T.dirt, 0x8d5f3f);
BLOCKS[STONE] = def('Pierre', T.stone, T.stone, T.stone, 0x8490a0);
BLOCKS[COBBLE] = def('Pavés', T.cobble, T.cobble, T.cobble, 0x9a9490);
BLOCKS[SAND] = def('Sable', T.sand, T.sand, T.sand, 0xecce8a);
BLOCKS[SNOW] = def('Neige', T.snow, T.snow, T.snow, 0xf0f6fc);
BLOCKS[LOG] = def('Tronc', T.logTop, T.logSide, T.logTop, 0x6e4a34);
BLOCKS[PLANKS] = def('Planches', T.planks, T.planks, T.planks, 0xd09a5c);
BLOCKS[LEAVES] = def('Feuillage', T.leaves, T.leaves, T.leaves, 0x3f8f4a, 'cutout');
BLOCKS[BRICKS] = def('Briques', T.bricks, T.bricks, T.bricks, 0xc65f44);
BLOCKS[GLASS] = def('Verre', T.glass, T.glass, T.glass, 0xcdeef2, 'cutout');
BLOCKS[LANTERN] = def('Lanterne', T.lantern, T.lantern, T.lantern, 0xffd27a);
BLOCKS[WATER] = def('Eau', T.water, T.water, T.water, 0x3f9fc8, 'water');
BLOCKS[BEDROCK] = def('Socle', T.bedrock, T.bedrock, T.bedrock, 0x3a3444);
BLOCKS[TNT] = def('TNT', T.tntTop, T.tntSide, T.tntTop, 0xe2543a);
for (let i = 0; i < 7; i++) BLOCKS[FLOW + i] = BLOCKS[WATER];
const rail: BlockDef = { ...def('Rail', T.railStraight, T.railMetal, T.railMetal, 0x9a8f82, 'cutout'), solid: false };
for (let i = 0; i < 10; i++) BLOCKS[RAIL + i] = rail;
BLOCKS[TRAIN] = { ...def('Locomotive', 0, 0, 0, 0x2c5f8a), solid: false, opaque: false };
BLOCKS[WAGON] = { ...def('Wagon', 0, 0, 0, 0xb67a4c), solid: false, opaque: false };
HUES.forEach(({ m, f, color }, i) => {
  const all = (name: string, layer: number, pass?: Pass) => def(name, layer + i, layer + i, layer + i, color, pass);
  BLOCKS[WOOL + i] = all(`Laine ${f}`, T.wool);
  BLOCKS[CONCRETE + i] = all(`Béton ${m}`, T.concrete);
  BLOCKS[STAINED + i] = all(`Verre ${m}`, T.stained, 'glass');
});

/** Matière à choisir avant sa variante. `short` : nom de chaque variante sous sa case. */
export interface Family { name: string; ids: number[]; short: string[] }
/** Onglet de la bibliothèque : des blocs simples, puis des familles s'il y en a. */
export interface Tab { name: string; ids: number[]; families?: Family[] }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const hues = (name: string, first: number, g: 'm' | 'f'): Family => ({ name, ids: HUES.map((_, i) => first + i), short: HUES.map(h => cap(h[g])) });
/** Bibliothèque de blocs. Pour proposer un nouveau bloc au joueur, il suffit d'ajouter son identifiant ici. */
export const LIBRARY: Tab[] = [
  { name: 'Nature', ids: [GRASS, DIRT, STONE, SAND, SNOW, LOG, LEAVES, WATER] },
  { name: 'Construction', ids: [COBBLE, PLANKS, BRICKS, GLASS] },
  { name: 'Couleurs', ids: [], families: [hues('Laine', WOOL, 'f'), hues('Béton', CONCRETE, 'm'), hues('Verre coloré', STAINED, 'm')] },
  { name: 'Objets', ids: [LANTERN, TNT, RAIL, TRAIN, WAGON] },
];
/** Tout ce que le joueur peut mettre dans sa barre. */
export const OFFERED = new Set(LIBRARY.flatMap(t => [...t.ids, ...(t.families ?? []).flatMap(f => f.ids)]));
/** Barre d'un nouveau monde. Sa longueur est celle de toutes les barres. */
export const BAR = [GRASS, STONE, PLANKS, BRICKS, GLASS, LOG, LANTERN, WATER, RAIL];
/** Ordre de l'ancienne barre (jusqu'à la 0.6), pour retrouver le bloc que le joueur tenait. */
export const OLD_BAR = [GRASS, DIRT, STONE, COBBLE, SAND, SNOW, LOG, PLANKS, LEAVES, BRICKS, GLASS, LANTERN, WATER, TNT, RAIL, TRAIN, WAGON];

/** Objets qui ne vont jamais dans la grille. */
export const IS_ITEM = Uint8Array.from(BLOCKS, (_, i) => (i === TRAIN || i === WAGON ? 1 : 0));

export const IS_OPAQUE = Uint8Array.from(BLOCKS, b => (b.opaque ? 1 : 0));
export const IS_SOLID = Uint8Array.from(BLOCKS, b => (b.solid ? 1 : 0));
export const IS_WATER = Uint8Array.from(BLOCKS, b => (b.pass === 'water' ? 1 : 0));
export const IS_RAIL = Uint8Array.from(BLOCKS, b => (b === rail ? 1 : 0));
/** 8 pour une source, 7 à 1 pour l'eau courante, 0 sinon. */
export const waterLevel = (id: number): number => (id === WATER ? 8 : id >= FLOW && id < FLOW + 7 ? 7 - (id - FLOW) : 0);
/** Hauteur de la surface dans la case. */
export const waterHeight = (id: number): number => (waterLevel(id) / 8) * 0.88;
/** Projette une ombre vers le bas (le verre et l'eau laissent passer la lumière). */
export const CASTS_SHADE = Uint8Array.from(BLOCKS, (b, i) => (b.opaque || i === LEAVES ? 1 : 0));
