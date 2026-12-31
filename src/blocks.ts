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
  WOOL = 35, CONCRETE = 47, STAINED = 59,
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
  LADDER = 177,
  /** Explosifs plus forts que la TNT, puis la foreuse (un outil, jamais dans la grille). 200 à 209 leur sont réservés. */
  KEG = 200, SUPER = 201, MEGA = 202, DRILL = 203,
  /** Aiguillage, 16 identifiants : + d (côté de l'entrée) + 4 si la voie déviée part à droite + 8 si elle est choisie. */
  SWITCH = 300,
  /** Croisement : deux voies droites qui se coupent. */
  CROSS = 316;
  // Prochains identifiants libres : 181 à 199, puis dès 210 (200 à 209 réservés aux explosifs et à la foreuse). Les morceaux sont en 16 bits, donc rien n'oblige à s'arrêter à 255.

/** Les douze teintes : nom, accord au masculin et au féminin, couleur. L'ordre est enregistré dans les sauvegardes. */
export const HUES: { m: string; f: string; color: number }[] = [
  { m: 'blanc', f: 'blanche', color: 0xeeece4 }, { m: 'gris', f: 'grise', color: 0x8b9097 },
  { m: 'noir', f: 'noire', color: 0x2b2a31 }, { m: 'marron', f: 'marron', color: 0x7b4d30 },
  { m: 'rouge', f: 'rouge', color: 0xc23a36 }, { m: 'orange', f: 'orange', color: 0xee8130 },
  { m: 'jaune', f: 'jaune', color: 0xf4c93c }, { m: 'vert', f: 'verte', color: 0x4f9d45 },
  { m: 'turquoise', f: 'turquoise', color: 0x2fb0a8 }, { m: 'bleu', f: 'bleue', color: 0x3a62bd },
  { m: 'violet', f: 'violette', color: 0x8549ae }, { m: 'rose', f: 'rose', color: 0xef8fb2 },
];

/** Couches de la texture (voir textures.ts), 256 au plus. Elles ne sont pas enregistrées : on peut les renuméroter. */
export const T = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, snow: 6, logSide: 7, logTop: 8,
  planks: 9, leaves: 10, bricks: 11, glass: 12, lantern: 13, water: 14, bedrock: 15, tntSide: 16, tntTop: 17,
  railStraight: 18, railCurve: 19, railMetal: 20,
  /** Douze couches chacune, dans l'ordre de HUES. */
  wool: 21, concrete: 33, stained: 45,
  timber: 57, door: 58, trapdoor: 59,
  kegSide: 60, superSide: 61, megaSide: 62,
  switchBed: 63, crossBed: 64, signalGo: 65, signalTurn: 66,
} as const;
export const LAYERS = 67;

export type Pass = 'opaque' | 'cutout' | 'glass' | 'water';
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
  /** Voie ferrée, à plat ou en pente (voir rails.ts). */
  rail?: boolean;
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
BLOCKS[KEG] = def('Baril de poudre', T.planks, T.kegSide, T.planks, 0x9a6238);
BLOCKS[SUPER] = def('Super TNT', T.tntTop, T.superSide, T.tntTop, 0x7a3fa0);
BLOCKS[MEGA] = def('Mégabombe', T.concrete + 2, T.megaSide, T.concrete + 2, 0x3a3d4c);
BLOCKS[DRILL] = { ...def('Foreuse', 0, 0, 0, 0xf4b63f), solid: false, opaque: false };
for (let i = 0; i < 7; i++) BLOCKS[FLOW + i] = BLOCKS[WATER];
const rail: BlockDef = { ...def('Rail', T.railStraight, T.railMetal, T.railMetal, 0x9a8f82, 'cutout'), solid: false, rail: true, item: RAIL };
for (let i = 0; i < 10; i++) BLOCKS[RAIL + i] = rail;
for (let i = 0; i < 16; i++) BLOCKS[SWITCH + i] = { ...rail, name: 'Aiguillage', top: T.switchBed, item: SWITCH };
BLOCKS[CROSS] = { ...rail, name: 'Croisement', top: T.crossBed, item: CROSS };
BLOCKS[TRAIN] = { ...def('Locomotive', 0, 0, 0, 0x2c5f8a), solid: false, opaque: false };
BLOCKS[WAGON] = { ...def('Wagon', 0, 0, 0, 0xb67a4c), solid: false, opaque: false };
HUES.forEach(({ m, f, color }, i) => {
  const all = (name: string, layer: number, pass?: Pass) => def(name, layer + i, layer + i, layer + i, color, pass);
  BLOCKS[WOOL + i] = all(`Laine ${f}`, T.wool);
  BLOCKS[CONCRETE + i] = all(`Béton ${m}`, T.concrete);
  BLOCKS[STAINED + i] = all(`Verre ${m}`, T.stained, 'glass');
});

/** Matières des escaliers et des demi-blocs. L'ordre fait partie des identifiants : ajouter seulement à la fin, avec d'autres numéros. */
export const MATERIALS = [PLANKS, STONE, COBBLE, BRICKS];
const MATTER = ['Planches', 'Pierre', 'Pavés', 'Briques'], OF = ['en planches', 'en pierre', 'en pavés', 'en briques'];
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

/** Matière à choisir avant sa variante. `short` : nom de chaque variante sous sa case. */
export interface Family { name: string; ids: number[]; short: string[] }
/** Onglet de la bibliothèque : des blocs simples, puis des familles s'il y en a. */
export interface Tab { name: string; ids: number[]; families?: Family[] }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const hues = (name: string, first: number, g: 'm' | 'f'): Family => ({ name, ids: HUES.map((_, i) => first + i), short: HUES.map(h => cap(h[g])) });
/** Bibliothèque de blocs. Pour proposer un nouveau bloc au joueur, il suffit d'ajouter son identifiant ici. */
export const LIBRARY: Tab[] = [
  { name: 'Nature', ids: [GRASS, DIRT, STONE, SAND, SNOW, LOG, LEAVES, WATER] },
  { name: 'Construction', ids: [], families: [
    { name: 'Blocs', ids: [COBBLE, PLANKS, BRICKS, GLASS], short: ['Pavés', 'Planches', 'Briques', 'Verre'] },
    { name: 'Escaliers', ids: MATERIALS.map((_, k) => STAIRS + 8 * k), short: MATTER },
    { name: 'Demi-blocs', ids: MATERIALS.map((_, k) => SLAB + 2 * k), short: MATTER },
    { name: 'Portes', ids: [DOOR, TRAPDOOR, GATE, FENCE, LADDER], short: ['Porte', 'Trappe', 'Portillon', 'Barrière', 'Échelle'] },
  ] },
  { name: 'Couleurs', ids: [], families: [hues('Laine', WOOL, 'f'), hues('Béton', CONCRETE, 'm'), hues('Verre coloré', STAINED, 'm')] },
  { name: 'Objets', ids: [LANTERN, RAIL, SWITCH, CROSS, TRAIN, WAGON, DRILL, TNT, KEG, SUPER, MEGA] },
];
/** Tout ce que le joueur peut mettre dans sa barre. */
export const OFFERED = new Set(LIBRARY.flatMap(t => [...t.ids, ...(t.families ?? []).flatMap(f => f.ids)]));
/** Barre d'un nouveau monde. Sa longueur est celle de toutes les barres. */
export const BAR = [GRASS, STONE, PLANKS, BRICKS, GLASS, LOG, LANTERN, WATER, RAIL];
/** Ordre de l'ancienne barre (jusqu'à la 0.6), pour retrouver le bloc que le joueur tenait. */
export const OLD_BAR = [GRASS, DIRT, STONE, COBBLE, SAND, SNOW, LOG, PLANKS, LEAVES, BRICKS, GLASS, LANTERN, WATER, TNT, RAIL, TRAIN, WAGON];


/** Bloc de la barre qui correspond à un bloc du monde. */
export const itemOf = (id: number): number => BLOCKS[id]?.item ?? id;

/** Un oui ou non par identifiant ; les numéros non utilisés valent 0. */
const table = (fn: (b: BlockDef, id: number) => boolean | undefined) => Uint8Array.from({ length: BLOCKS.length }, (_, i) => (BLOCKS[i] && fn(BLOCKS[i], i) ? 1 : 0));
/** Objets qui ne vont jamais dans la grille. */
export const IS_ITEM = table((_, id) => id === TRAIN || id === WAGON || id === DRILL);
export const IS_OPAQUE = table(b => b.opaque);
export const IS_SOLID = table(b => b.solid);
export const IS_WATER = table(b => b.pass === 'water');
export const IS_RAIL = table(b => b.rail);
export const IS_SHAPED = table(b => b.shaped);
export const IS_FLOOR = table(b => b.floor ?? (b.solid && !b.shaped));
export const GLOWS = table(b => b.glow);
/** Case libre pour un nouveau bloc. */
export const IS_FREE = table((b, id) => id === AIR || b.pass === 'water');

/** Explosifs : rayon du cratère en blocs et durée de la mèche en secondes. */
export const BOMBS: Record<number, { radius: number; fuse: number }> = {
  [TNT]: { radius: 3.9, fuse: 3 }, [KEG]: { radius: 6, fuse: 4 }, [SUPER]: { radius: 9, fuse: 5 }, [MEGA]: { radius: 14, fuse: 7 },
};
/** Largeur approximative du cratère, à annoncer au joueur. */
export const craterWidth = (id: number): number => Math.round(BOMBS[id].radius * 2);
/** 8 pour une source, 7 à 1 pour l'eau courante, 0 sinon. */
export const waterLevel = (id: number): number => (id === WATER ? 8 : id >= FLOW && id < FLOW + 7 ? 7 - (id - FLOW) : 0);
/** Hauteur de la surface dans la case. */
export const waterHeight = (id: number): number => (waterLevel(id) / 8) * 0.88;
/** Projette une ombre vers le bas (le verre et l'eau laissent passer la lumière). */
export const CASTS_SHADE = table((b, id) => b.shade ?? (b.opaque || id === LEAVES));
