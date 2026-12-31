/** Registre des blocs. Les identifiants sont enregistrés dans les sauvegardes : ne jamais les renuméroter. */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, COBBLE = 4, SAND = 5, SNOW = 6, LOG = 7,
  PLANKS = 8, LEAVES = 9, BRICKS = 10, GLASS = 11, LANTERN = 12, WATER = 13, BEDROCK = 14, TNT = 15,
  /** Eau courante : FLOW = niveau 7 (la plus haute), FLOW + 6 = niveau 1. */
  FLOW = 16,
  /** Rails : dix formes à la suite (voir rails.ts), de 23 à 32. */
  RAIL = 23,
  /** Objets de la barre qui ne sont pas des blocs : ils ne vont jamais dans la grille. */
  TRAIN = 33, WAGON = 34;

/** Couches de la texture (voir textures.ts). */
export const T = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, snow: 6, logSide: 7, logTop: 8,
  planks: 9, leaves: 10, bricks: 11, glass: 12, lantern: 13, water: 14, bedrock: 15, tntSide: 16, tntTop: 17,
  railStraight: 18, railCurve: 19, railMetal: 20,
} as const;
export const LAYERS = 21;

export type Pass = 'opaque' | 'cutout' | 'water';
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

/** Blocs proposés au joueur, dans l'ordre de la barre. */
export const PALETTE = [GRASS, DIRT, STONE, COBBLE, SAND, SNOW, LOG, PLANKS, LEAVES, BRICKS, GLASS, LANTERN, WATER, TNT, RAIL, TRAIN, WAGON];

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
