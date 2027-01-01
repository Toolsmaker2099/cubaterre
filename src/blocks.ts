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
  /** Lumières et objets (voir objects.ts). Torche : + 0 au sol, ou + 1 + d (côté du mur) ; + 5 si éteinte. */
  TORCH = 181,
  /** + nombre de bougies - 1 ; + 4 si éteintes. */
  CANDLE = 191,
  /** + 8 × couleur (voir BEDS) + d (des pieds vers la tête) + 4 pour la moitié de la tête. */
  BED = 210,
  /** + d (vers où il est tourné) + 4 s'il est au mur. Le texte est rangé à part : `World.signs`. */
  SIGN = 250,
  /** + 1 si éteint. */
  CAMPFIRE = 258,
  /** + d (côté ouvert) + 4 si éteinte. */
  HEARTH = 260, FLUE = 268,
  /** + 1 si éteint. */
  BRAZIER = 269, TABLE_LAMP = 271, HANGING_LAMP = 273,
  /** + 0 pied, 1 milieu, 2 lampe ; + 3 si éteint. */
  POST = 275,
  /** + d (côté du mur). */
  GARLAND = 281,
  /** Douze teintes, dans l'ordre de HUES. */
  LIGHT = 285,
  /** Explosifs plus forts que la TNT, puis la foreuse (un outil, jamais dans la grille). 200 à 209 leur sont réservés. */
  KEG = 200, SUPER = 201, MEGA = 202, DRILL = 203,
  /** Aiguillage, 16 identifiants : + d (côté de l'entrée) + 4 si la voie déviée part à droite + 8 si elle est choisie. */
  SWITCH = 300,
  /** Croisement : deux voies droites qui se coupent. */
  CROSS = 316,
  /** Rails turbo : les dix mêmes formes que RAIL, dans le même ordre (340 à 349). */
  TURBO = 340,
  /** Lieu remarquable : son nom est rangé avec les textes des panneaux et s'affiche sur la carte. */
  PLACE = 360,
  /**
   * Mécanismes (voir machines.ts et circuit.ts), de 361 à 478. Les commandes d'abord.
   * Levier : + d (au sol, il penche vers d) ou + 4 + d (contre le mur d) ; + 8 s'il est actif.
   */
  LEVER = 361,
  /** + 0 au sol, ou + 1 + d (côté du mur) ; + 5 si enfoncé. */
  BUTTON = 377,
  /** + 1 si enfoncée, ou si elle sonne. */
  PLATE = 387, BELL = 389,
  /** + d (vers où il est tourné) + 4 si rouge. */
  SIGNAL = 391,
  /** Logique : + 1 si actif. Minuterie : + numéro du délai (DELAYS) + 6 si active. */
  AND = 399, OR = 401, TIMER = 403,
  /** Rail détecteur : les dix formes de RAIL, + 10 si un train est dessus. */
  DETECTOR = 415,
  /** Ascenseur : + 0 case vide de la cage, + 1 plateforme en bas de la case, + 2 à mi-hauteur. */
  LIFT = 435,
  /** Pont-levis : + d + 4 si abaissé (ou présent) ; + 8 pour le tablier couché, + 16 pour le tablier dressé. */
  BRIDGE = 438,
  /** Barrière de passage : + d (vers le bout du bras) + 4 si fermée + 8 pour le bras. */
  BARRIER = 462,
  /** Outil qui relie une commande à un objet : jamais dans la grille. */
  CABLE = 478,
  /** Animaux, dans l'ordre de ANIMALS : jamais dans la grille (voir animals.ts). */
  COW = 479,
  /** Meubles (home.ts). Chaise, canapé (4 par couleur de SOFAS) et étagère : + d, vers où ils sont tournés. Tableau : + 4 * image + d, côté du mur. */
  TABLE = 485, CHAIR = 486, SOFA = 490, SHELF = 510, PAINTING = 514,
  /** Jardin : six fleurs, terre labourée, quatre légumes de quatre étapes, trois pousses, feuillage à pommes. */
  FLOWER = 538, SOIL = 544, CARROT = 545, SAPLING = 561, APPLES = 564,
  /** Habitants, dans l'ordre de ROLES : jamais dans la grille (voir villagers.ts). */
  VILLAGER = 565,
  /** Monde « Récolte » seulement (voir harvest.ts) : quatre minerais, l'établi, puis ce qui va dans le sac mais jamais dans la grille. */
  COAL_ORE = 571, IRON_ORE = 572, GOLD_ORE = 573, CRYSTAL_ORE = 574, WORKBENCH = 575,
  COAL = 576, IRON = 577, GOLD = 578, CRYSTAL = 579, APPLE = 580, MILK = 581, EGG = 582;
export const ANIMALS = [COW, COW + 1, COW + 2, COW + 3, COW + 4, COW + 5];
  // Prochains identifiants libres : 199, 297 à 299, 350 à 359 pour les rails, puis dès 583 (200 à 209 réservés aux explosifs, 300 à 339 aux aiguillages). Les morceaux sont en 16 bits.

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
  /** Quatre images de flamme à la suite : c'est le shader qui les fait défiler. */
  flame: 60, ember: 64, ash: 65, iron: 66, shade: 67, lampGlass: 68, soot: 69,
  /** Douze couches, dans l'ordre de HUES. */
  light: 70,
  kegSide: 82, superSide: 83, megaSide: 84,
  switchBed: 85, crossBed: 86, signalGo: 87, signalTurn: 88,
  turboStraight: 89, turboCurve: 90, turboMetal: 91,
  place: 92,
  /** Éteint puis allumé. */
  and: 93, or: 95,
  /** Six délais éteints, puis allumés. */
  timer: 97,
  painting: 109, flower: 115,
  /** Deux couches par légume : en train de pousser, puis mûr. */
  crop: 121, soil: 129, sapling: 130, apples: 133,
  /** Quatre minerais, dessus et côté de l'établi, sept matières du sac. */
  ore: 134, benchTop: 138, benchSide: 139, goods: 140,
} as const;
export const LAYERS = 147;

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
  /** Couleur de sa lumière dans TINTS ; par défaut 0, la lumière chaude. */
  tint?: number;
  /** Rend la lumière plus faible : de 0 (portée entière) à 60. */
  dim?: number;
  /** Voie ferrée, à plat ou en pente (voir rails.ts). */
  rail?: boolean;
}
/** Couleurs de lumière : 0 = feu et lampes, puis une par teinte de HUES. */
export const TINTS: [number, number, number][] = [[1, 0.74, 0.42], ...HUES.map(({ color, m }): [number, number, number] => {
  if (m === 'noir') return [0.42, 0.34, 0.62];
  const c = [color >> 16, (color >> 8) & 255, color & 255], top = Math.max(...c), low = m === 'blanc' || m === 'gris' ? 0 : Math.min(...c) * 0.6;
  return c.map(v => (v - low) / (top - low)) as [number, number, number];
})];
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
BLOCKS[PLACE] = def('Lieu remarquable', T.place, T.place, T.place, 0x2f6bff);
BLOCKS[DRILL] = { ...def('Foreuse', 0, 0, 0, 0xf4b63f), solid: false, opaque: false };
for (let i = 0; i < 7; i++) BLOCKS[FLOW + i] = BLOCKS[WATER];
const rail: BlockDef = { ...def('Rail', T.railStraight, T.railMetal, T.railMetal, 0x9a8f82, 'cutout'), solid: false, rail: true, item: RAIL };
for (let i = 0; i < 10; i++) BLOCKS[RAIL + i] = rail;
for (let i = 0; i < 16; i++) BLOCKS[SWITCH + i] = { ...rail, name: 'Aiguillage', top: T.switchBed, item: SWITCH };
BLOCKS[CROSS] = { ...rail, name: 'Croisement', top: T.crossBed, item: CROSS };
for (let i = 0; i < 10; i++) BLOCKS[TURBO + i] = { ...rail, name: 'Rail turbo', side: T.turboMetal, bottom: T.turboMetal, color: 0x46d8f4, item: TURBO };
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

/** Couleurs des lits, en numéros de HUES. L'ordre fait partie des identifiants. */
export const BEDS = [4, 6, 7, 9, 11];
const CUT = { pass: 'cutout' as const }, THIN = { ...CUT, solid: false };
shaped(TORCH, 10, 'Torche', T.timber, 0xa8733f, i => ({ ...THIN, glow: i < 5, dim: 4 }));
shaped(CANDLE, 8, 'Bougie', T.concrete, 0xeeece4, i => ({ ...THIN, glow: i < 4, dim: [38, 28, 20, 14][i & 3] }));
BEDS.forEach((h, i) => shaped(BED + 8 * i, 8, `Lit ${HUES[h].m}`, T.wool + h, HUES[h].color));
shaped(SIGN, 8, 'Panneau', T.planks, 0xd09a5c, () => ({ solid: false }));
shaped(CAMPFIRE, 2, 'Feu de camp', T.logSide, 0x6e4a34, i => ({ ...CUT, glow: !i }));
shaped(HEARTH, 8, 'Cheminée', T.bricks, 0xc65f44, i => ({ ...CUT, glow: i < 4, floor: true, shade: true }));
shaped(FLUE, 1, 'Conduit de cheminée', T.bricks, 0xc65f44, () => ({ shade: true }));
shaped(BRAZIER, 2, 'Brasero', T.iron, 0x4a4d57, i => ({ ...CUT, glow: !i }));
shaped(TABLE_LAMP, 2, 'Lampe à poser', T.shade, 0xf0dfb8, i => ({ solid: false, glow: !i, dim: 6 }));
shaped(HANGING_LAMP, 2, 'Lampe suspendue', T.iron, 0x4a4d57, i => ({ solid: false, glow: !i }));
shaped(POST, 6, 'Lampadaire', T.iron, 0x4a4d57, i => ({ glow: i === 2 }));
shaped(GARLAND, 4, 'Guirlande', T.timber, 0x4f9d45, () => ({ solid: false, glow: true, dim: 24 }));
HUES.forEach(({ m, color }, i) => { BLOCKS[LIGHT + i] = { ...def(`Bloc lumineux ${m}`, T.light + i, T.light + i, T.light + i, color), glow: true, tint: i + 1 }; });

// ---- Mécanismes ----
const RED = HUES[4].color;
shaped(LEVER, 16, 'Levier', T.stone, 0x8490a0, () => ({ solid: false }));
shaped(BUTTON, 10, 'Bouton', T.stone, RED, () => ({ solid: false }));
shaped(PLATE, 2, 'Plaque au sol', T.stone, 0x8490a0, () => ({ solid: false }));
shaped(BELL, 2, 'Sonnette', T.concrete + 6, 0xf4c93c, () => ({ solid: false }));
shaped(SIGNAL, 8, 'Feu de signalisation', T.iron, 0x4a4d57, i => ({ glow: true, tint: i & 4 ? 5 : 8, dim: 36 }));
for (let i = 0; i < 2; i++) {
  BLOCKS[AND + i] = { ...def('Bloc ET', T.and + i, T.and + i, T.and + i, 0x35506e), item: AND };
  BLOCKS[OR + i] = { ...def('Bloc OU', T.or + i, T.or + i, T.or + i, 0x35506e), item: OR };
}
/** Délais de la minuterie, en secondes. L'ordre fait partie des identifiants. */
export const DELAYS = [1, 2, 3, 5, 10, 30];
for (let i = 0; i < 12; i++) BLOCKS[TIMER + i] = { ...def('Minuterie', T.timer + i, T.timer + i, T.timer + i, 0x35506e), item: TIMER };
for (let i = 0; i < 20; i++) BLOCKS[DETECTOR + i] = { ...rail, name: 'Rail détecteur', side: T.concrete + 4, bottom: T.concrete + 4, color: RED, item: DETECTOR };
shaped(LIFT, 3, 'Ascenseur', T.iron, 0x4a4d57, i => ({ solid: i > 0 }));
shaped(BRIDGE, 24, 'Pont-levis', T.planks, 0xd09a5c, i => ({ solid: i < 8 || (i & 4) > 0, shade: i < 16 && (i & 4) > 0 }));
shaped(BARRIER, 16, 'Barrière de passage', T.iron, RED, i => ({ solid: i < 8 || (i & 4) > 0 }));
BLOCKS[CABLE] = { ...def('Câble', 0, 0, 0, 0xee8130), solid: false, opaque: false };

['Vache', 'Mouton', 'Poule', 'Poisson', 'Chien', 'Chat'].forEach((name, i) => { BLOCKS[COW + i] = { ...def(name, 0, 0, 0, [0x6b4630, 0xf2ede0, 0xffffff, 0xff8a3c, 0xc98a4a, 0xe09a4a][i]), solid: false, opaque: false }; });

// ---- Meubles et jardin ----
/** Couleurs des canapés, en numéros de HUES ; fleurs, légumes et arbres. L'ordre fait partie des identifiants. */
export const SOFAS = [4, 9, 7, 1, 11], PAINTINGS = 6;
export const FLOWERS = ['Rose', 'Tulipe', 'Tournesol', 'Marguerite', 'Lavande', 'Bleuet'], SAPLINGS = ['Petit chêne', 'Petit sapin', 'Petit pommier'];
export const CROPS: { name: string; the: string; tall: number; ball?: true }[] = [{ name: 'Carottes', the: 'Les carottes sont récoltées', tall: 9 }, { name: 'Tomates', the: 'Les tomates sont récoltées', tall: 14 }, { name: 'Blé', the: 'Le blé est récolté', tall: 14 }, { name: 'Citrouille', the: 'La citrouille est récoltée', tall: 8, ball: true }];
shaped(TABLE, 1, 'Table', T.timber, 0xa8733f, () => ({ floor: true, shade: true }));
shaped(CHAIR, 4, 'Chaise', T.timber, 0xa8733f);
SOFAS.forEach((h, i) => shaped(SOFA + 4 * i, 4, `Canapé ${HUES[h].m}`, T.wool + h, HUES[h].color));
shaped(SHELF, 4, 'Étagère', T.timber, 0xa8733f);
shaped(PAINTING, 4 * PAINTINGS, 'Tableau', T.timber, 0xa8733f, () => ({ solid: false }));
FLOWERS.forEach((name, i) => shaped(FLOWER + i, 1, name, T.flower + i, [0xd8343c, 0xf06aa0, 0xf6c22e, 0xffffff, 0x9a6ad0, 0x4a78e0][i], () => THIN));
BLOCKS[SOIL] = def('Terre labourée', T.soil, T.dirt, T.dirt, 0x6a4630);
CROPS.forEach(({ name }, i) => shaped(CARROT + 4 * i, 4, name, T.crop + 2 * i, [0xf08a30, 0xd8382e, 0xe6c04a, 0xee8130][i], () => THIN));
SAPLINGS.forEach((name, i) => shaped(SAPLING + i, 1, name, T.sapling + i, 0x3f8f4a, () => THIN));
BLOCKS[APPLES] = def('Feuillage à pommes', T.apples, T.apples, T.apples, 0x3f8f4a, 'cutout');

export const VILLAGERS = [0, 1, 2, 3, 4, 5].map(i => VILLAGER + i);
['Habitant', 'Habitante', 'Fermier', 'Cheffe de gare', 'Enfant', 'Grand-mère'].forEach((name, i) => { BLOCKS[VILLAGER + i] = { ...def(name, 0, 0, 0, 0xf0bd94), solid: false, opaque: false }; });

// ---- Récolte ----
['Minerai de charbon', 'Minerai de fer', 'Minerai d\'or', 'Minerai de cristal'].forEach((name, i) => { BLOCKS[COAL_ORE + i] = def(name, T.ore + i, T.ore + i, T.ore + i, [0x3a3a44, 0xc98f6c, 0xf2c53c, 0x7fe0ea][i]); });
BLOCKS[WORKBENCH] = def('Établi', T.benchTop, T.benchSide, T.planks, 0xb67a4c);
['Charbon', 'Fer', 'Or', 'Cristal', 'Pomme', 'Lait', 'Œuf'].forEach((name, i) => { BLOCKS[COAL + i] = { ...def(name, T.goods + i, T.goods + i, T.goods + i, 0xffffff), solid: false, opaque: false }; });
/** Va dans le sac, mais ne se pose pas. */
export const isGood = (id: number): boolean => id >= COAL && id <= EGG;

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
  { name: 'Couleurs', ids: [], families: [hues('Laine', WOOL, 'f'), hues('Béton', CONCRETE, 'm'), hues('Verre coloré', STAINED, 'm'), hues('Lumineux', LIGHT, 'm')] },
  { name: 'Objets', ids: [], families: [
    { name: 'Divers', ids: [RAIL, TURBO, SWITCH, CROSS, TRAIN, WAGON, DRILL, SIGN, PLACE], short: ['Rail', BLOCKS[TURBO].name, BLOCKS[SWITCH].name, BLOCKS[CROSS].name, 'Locomotive', 'Wagon', BLOCKS[DRILL].name, 'Panneau', BLOCKS[PLACE].name] },
    { name: 'Meubles', ids: [TABLE, CHAIR, SHELF, PAINTING], short: ['Table', 'Chaise', 'Étagère', 'Tableau'] },
    { name: 'Canapés', ids: SOFAS.map((_, i) => SOFA + 4 * i), short: SOFAS.map(h => cap(HUES[h].m)) },
    { name: 'Lumières', ids: [TORCH, LANTERN, CANDLE, TABLE_LAMP, HANGING_LAMP, POST, GARLAND], short: ['Torche', 'Lanterne', 'Bougie', 'Lampe à poser', 'Lampe suspendue', 'Lampadaire', 'Guirlande'] },
    { name: 'Feux', ids: [CAMPFIRE, HEARTH, FLUE, BRAZIER], short: ['Feu de camp', 'Cheminée', 'Conduit', 'Brasero'] },
    { name: 'Lits', ids: BEDS.map((_, i) => BED + 8 * i), short: BEDS.map(h => cap(HUES[h].m)) },
    { name: 'Explosifs', ids: [TNT, KEG, SUPER, MEGA], short: [TNT, KEG, SUPER, MEGA].map(id => BLOCKS[id].name) },
  ] },
  { name: 'Jardin', ids: [], families: [
    { name: 'Fleurs', ids: FLOWERS.map((_, i) => FLOWER + i), short: FLOWERS },
    { name: 'Potager', ids: [...CROPS.map((_, i) => CARROT + 4 * i), SOIL], short: [...CROPS.map(c => c.name), 'Terre labourée'] },
    { name: 'Arbres', ids: [...SAPLINGS.map((_, i) => SAPLING + i), APPLES], short: [...SAPLINGS, 'Feuillage à pommes'] },
  ] },
  { name: 'Animaux', ids: [...ANIMALS] },
  { name: 'Habitants', ids: [...VILLAGERS] },
  { name: 'Mécanismes', ids: [], families: [
    { name: 'Commandes', ids: [LEVER, BUTTON, PLATE, DETECTOR, CABLE], short: ['Levier', 'Bouton', 'Plaque au sol', 'Rail détecteur', 'Câble'] },
    { name: 'Logique', ids: [AND, OR, TIMER, CABLE], short: ['Bloc ET', 'Bloc OU', 'Minuterie', 'Câble'] },
    { name: 'Machines', ids: [BRIDGE, LIFT, BARRIER, SIGNAL, BELL], short: ['Pont-levis', 'Ascenseur', 'Barrière de passage', 'Feu', 'Sonnette'] },
  ] },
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
export const isAnimal = (id: number): boolean => id >= COW && id < COW + ANIMALS.length;
/** Objets qui ne vont jamais dans la grille. */
export const IS_ITEM = table((_, id) => id === TRAIN || id === WAGON || id === DRILL || id === CABLE || isAnimal(id) || isGood(id) || (id >= VILLAGER && id < VILLAGER + VILLAGERS.length));
export const IS_OPAQUE = table(b => b.opaque);
export const IS_SOLID = table(b => b.solid);
export const IS_WATER = table(b => b.pass === 'water');
export const IS_RAIL = table(b => b.rail);
export const IS_TURBO = table((_, id) => id >= TURBO && id < TURBO + 10);
/** Commandes et logique : d'où part un câble. Il est rangé avec les textes des panneaux (`World.signs`). */
export const IS_SOURCE = table((_, id) => (id >= LEVER && id < BELL) || (id >= AND && id < LIFT));
/** Commande ou bloc logique en marche. */
export const IS_ACTIVE = table((_, id) => (id >= LEVER + 8 && id < BUTTON) || (id >= BUTTON + 5 && id < PLATE) || id === PLATE + 1 || id === AND + 1 || id === OR + 1 || (id >= TIMER + 6 && id < DETECTOR) || (id >= DETECTOR + 10 && id < LIFT));
export const IS_SHAPED = table(b => b.shaped);
export const IS_FLOOR = table(b => b.floor ?? (b.solid && !b.shaped));
export const GLOWS = table(b => b.glow);
/** Lumière chaude ou colorée, et affaiblissement (voir mesher.ts). */
export const TINT = Uint8Array.from(BLOCKS, b => b?.tint ?? 0), DIM = Uint8Array.from(BLOCKS, b => b?.dim ?? 0);
/** Le même objet allumé ou éteint ; 0 si on ne peut pas l'éteindre. */
export const TOGGLE = new Uint16Array(BLOCKS.length);
for (const [from, n] of [[TORCH, 5], [CANDLE, 4], [CAMPFIRE, 1], [HEARTH, 4], [BRAZIER, 1], [TABLE_LAMP, 1], [HANGING_LAMP, 1], [POST, 3]])
  for (let i = 0; i < n; i++) { TOGGLE[from + i] = from + i + n; TOGGLE[from + i + n] = from + i; }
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
export const CASTS_SHADE = table((b, id) => b.shade ?? (b.opaque || id === LEAVES || id === APPLES));
