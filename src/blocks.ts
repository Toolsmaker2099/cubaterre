/** Registre des blocs. Les identifiants sont enregistrés dans les sauvegardes : ne jamais les renuméroter. */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, COBBLE = 4, SAND = 5, SNOW = 6, LOG = 7,
  PLANKS = 8, LEAVES = 9, BRICKS = 10, GLASS = 11, LANTERN = 12, WATER = 13, BEDROCK = 14, TNT = 15,
  /** Eau courante : FLOW = niveau 7 (la plus haute), FLOW + 6 = niveau 1. */
  FLOW = 16,
  /** Rails : dix formes à la suite (voir rails.ts), de 23 à 32. */
  RAIL = 23,
  /** Objets de la barre qui ne sont pas des blocs : ils ne vont jamais dans la grille. */
  TRAIN = 33, WAGON = 34,
  /**
   * Formes (voir shapes.ts), à partir de 80. L'identifiant contient l'orientation d (0 = +x, 1 = -x, 2 = +z, 3 = -z) et l'état.
   * Escaliers : + 8 × matière + d + 4 si à l'envers. Demi-blocs : + 2 × matière + 1 si en haut.
   */
  STAIRS = 80, SLAB = 112, FENCE = 120,
  /** + d + 4 si ouvert. */
  GATE = 121,
  /** + d + 4 si ouverte + 8 pour la moitié haute + 16 si les gonds sont à droite. */
  DOOR = 129,
  /** + d (côté des gonds) + 4 si en haut de la case + 8 si ouverte. */
  TRAPDOOR = 161,
  /** + d (côté du mur). */
  LADDER = 177;
  // Prochain identifiant libre : 181. Les morceaux sont en 16 bits, donc rien n'oblige à s'arrêter à 255.

/** Couches de la texture (voir textures.ts). */
export const T = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, snow: 6, logSide: 7, logTop: 8,
  planks: 9, leaves: 10, bricks: 11, glass: 12, lantern: 13, water: 14, bedrock: 15, tntSide: 16, tntTop: 17,
  railStraight: 18, railCurve: 19, railMetal: 20,
  timber: 21, door: 22, trapdoor: 23,
} as const;
export const LAYERS = 24;

export type Pass = 'opaque' | 'cutout' | 'water';
export interface BlockDef {
  name: string; top: number; side: number; bottom: number; pass: Pass;
  /** Arrête les déplacements du joueur. */
  solid: boolean;
  /** Cache entièrement la face du voisin et fait de l'ombre. */
  opaque: boolean;
  /** Couleur des éclats quand on casse le bloc. */
  color: number;
  /** Ne remplit pas toute la case : dessin, collisions et visée viennent de shapes.ts. */
  shaped?: boolean;
  /** Bloc à montrer dans la barre quand plusieurs identifiants sont le même objet. */
  item?: number;
  /** Le dessus porte un rail, une porte... Par défaut : tout bloc solide et plein. */
  floor?: boolean;
  /** Fait de l'ombre sous lui. Par défaut : les blocs opaques. */
  shade?: boolean;
  /** Éclaire autour de lui. */
  glow?: boolean;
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
BLOCKS[LANTERN] = { ...def('Lanterne', T.lantern, T.lantern, T.lantern, 0xffd27a), glow: true };
BLOCKS[WATER] = def('Eau', T.water, T.water, T.water, 0x3f9fc8, 'water');
BLOCKS[BEDROCK] = def('Socle', T.bedrock, T.bedrock, T.bedrock, 0x3a3444);
BLOCKS[TNT] = def('TNT', T.tntTop, T.tntSide, T.tntTop, 0xe2543a);
for (let i = 0; i < 7; i++) BLOCKS[FLOW + i] = BLOCKS[WATER];
const rail: BlockDef = { ...def('Rail', T.railStraight, T.railMetal, T.railMetal, 0x9a8f82, 'cutout'), solid: false };
for (let i = 0; i < 10; i++) BLOCKS[RAIL + i] = rail;
BLOCKS[TRAIN] = { ...def('Locomotive', 0, 0, 0, 0x2c5f8a), solid: false, opaque: false };
BLOCKS[WAGON] = { ...def('Wagon', 0, 0, 0, 0xb67a4c), solid: false, opaque: false };

/** Matières des escaliers et des demi-blocs. L'ordre fait partie des identifiants : ajouter seulement à la fin, avec d'autres numéros. */
export const MATERIALS = [PLANKS, STONE, COBBLE, BRICKS];
const OF = ['en planches', 'en pierre', 'en pavés', 'en briques'];
/** Bloc qui ne remplit pas sa case ; `n` identifiants à la suite. */
const shaped = (from: number, n: number, name: string, layer: number, color: number, more: (state: number) => Partial<BlockDef> = () => ({})) => {
  for (let i = 0; i < n; i++) BLOCKS[from + i] = { ...def(name, layer, layer, layer, color), opaque: false, shaped: true, item: from, ...more(i) };
};
MATERIALS.forEach((m, k) => {
  const { side, color } = BLOCKS[m];
  shaped(STAIRS + 8 * k, 8, 'Escalier ' + OF[k], side, color, i => ({ shade: true, floor: i >= 4 }));
  shaped(SLAB + 2 * k, 2, 'Demi-bloc ' + OF[k], side, color, i => ({ shade: true, floor: i === 1 }));
});
shaped(FENCE, 1, 'Barrière', T.timber, 0xa8733f);
shaped(GATE, 8, 'Portillon', T.timber, 0xa8733f, i => ({ solid: i < 4 }));
shaped(DOOR, 32, 'Porte', T.door, 0xb67a4c, () => ({ pass: 'cutout' }));
shaped(TRAPDOOR, 16, 'Trappe', T.trapdoor, 0xb67a4c, i => ({ pass: 'cutout', shade: i < 8, floor: (i & 12) === 4 }));
shaped(LADDER, 4, 'Échelle', T.timber, 0xa8733f, () => ({ solid: false }));

/** Blocs proposés au joueur, dans l'ordre de la barre. */
export const PALETTE = [GRASS, DIRT, STONE, COBBLE, SAND, SNOW, LOG, PLANKS, LEAVES, BRICKS, GLASS, LANTERN, WATER, TNT, RAIL, TRAIN, WAGON,
  ...MATERIALS.map((_, k) => STAIRS + 8 * k), ...MATERIALS.map((_, k) => SLAB + 2 * k), FENCE, GATE, DOOR, TRAPDOOR, LADDER];

/** Bloc de la barre qui correspond à un bloc du monde. */
export const itemOf = (id: number): number => BLOCKS[id]?.item ?? id;

/** Un oui ou non par identifiant ; les numéros non utilisés valent 0. */
const table = (fn: (b: BlockDef, id: number) => boolean | undefined) => Uint8Array.from({ length: BLOCKS.length }, (_, i) => (BLOCKS[i] && fn(BLOCKS[i], i) ? 1 : 0));
export const IS_OPAQUE = table(b => b.opaque);
export const IS_SOLID = table(b => b.solid);
export const IS_WATER = table(b => b.pass === 'water');
export const IS_RAIL = table(b => b === rail);
export const IS_SHAPED = table(b => b.shaped);
export const IS_FLOOR = table(b => b.floor ?? (b.solid && !b.shaped));
export const GLOWS = table(b => b.glow);
/** Case libre pour un nouveau bloc. */
export const IS_FREE = table((b, id) => id === AIR || b.pass === 'water');
/** 8 pour une source, 7 à 1 pour l'eau courante, 0 sinon. */
export const waterLevel = (id: number): number => (id === WATER ? 8 : id >= FLOW && id < FLOW + 7 ? 7 - (id - FLOW) : 0);
/** Hauteur de la surface dans la case. */
export const waterHeight = (id: number): number => (waterLevel(id) / 8) * 0.88;
/** Projette une ombre vers le bas (le verre et l'eau laissent passer la lumière). */
export const CASTS_SHADE = table((b, id) => b.shade ?? (b.opaque || id === LEAVES));
