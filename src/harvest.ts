import { AIR, AND, APPLE, APPLES, BARRIER, BED, BEDROCK, BEDS, BELL, BLOCKS, BRAZIER, BRICKS, BRIDGE, BUTTON, CABLE, CAMPFIRE, CANDLE, CARROT, CHAIR, COAL, COAL_ORE, COBBLE, CONCRETE, COW, CROPS, CROSS, CRYSTAL, CRYSTAL_ORE, DETECTOR, DIRT, DOOR, DRILL, EGG, FENCE, FLOWER, FLOWERS, FLUE, GARLAND, GATE, GLASS, GOLD, GOLD_ORE, GRASS, HANGING_LAMP, HEARTH, HUES, IRON, IRON_ORE, IS_WATER, itemOf, KEG, LADDER, LANTERN, LEAVES, LEVER, LIBRARY, LIFT, LIGHT, LOG, MATERIALS, MEGA, MILK, OR, PAINTING, PLACE, PLANKS, PLATE, POST, RAIL, SAND, SAPLING, SHELF, SIGN, SIGNAL, SLAB, SNOW, SOFA, SOFAS, SOIL, STAINED, STAIRS, STONE, SUPER, SWITCH, TABLE, TABLE_LAMP, TIMER, TNT, TORCH, TRAIN, TRAPDOOR, TURBO, VILLAGER, WAGON, WATER, WOOL, WORKBENCH, type Tab } from './blocks';
import type { Step } from './history';
import { isCrop, isRipe } from './home';
import type { World } from './world';

/** Monde « Récolte » : ce que donne et ce que coûte chaque bloc, le sac, et les recettes de l'établi. Aucun affichage ici (voir craft.ts et hotbar.ts). */
type Lot = [id: number, n: number];

const within = (id: number, from: number, n: number) => id >= from && id < from + n;
/** Combien d'objets compte cette case. Une porte, un lit ou un pont n'en font qu'un, rangé dans leur première case. */
function units(id: number): number {
  if (id === AIR || id === BEDROCK || IS_WATER[id]) return 0;
  if (within(id, DOOR, 32)) return (id - DOOR) & 8 ? 0 : 1;
  if (within(id, BED, 8 * BEDS.length)) return (id - BED) & 4 ? 0 : 1;
  if (within(id, POST, 6)) return (id - POST) % 3 ? 0 : 1;
  if (within(id, CANDLE, 8)) return ((id - CANDLE) & 3) + 1;
  if (within(id, BRIDGE, 24)) return id - BRIDGE < 8 ? 1 : 0;
  if (within(id, BARRIER, 16)) return id - BARRIER < 8 ? 1 : 0;
  return 1;
}
const ORE: Record<number, Lot[]> = { [COAL_ORE]: [[COAL, 2]], [IRON_ORE]: [[IRON, 2]], [GOLD_ORE]: [[GOLD, 2]], [CRYSTAL_ORE]: [[CRYSTAL, 2]], [APPLES]: [[LEAVES, 1], [APPLE, 2]] };
const gives = (id: number): Lot[] => ORE[id] ?? (isRipe(id) ? [[itemOf(id), 3]] : units(id) ? [[itemOf(id), units(id)]] : []);
const costs = (id: number): Lot[] => (units(id) ? [[itemOf(id), units(id)]] : []);
/** Ce que le sac gagne (ou perd, en négatif) quand une case change. */
export function trade(before: number, after: number): Map<number, number> {
  const out = new Map<number, number>(), add = (id: number, n: number) => { const v = (out.get(id) ?? 0) + n; if (v) out.set(id, v); else out.delete(id); };
  // Planter retourne la terre ; un second demi-bloc complète le premier.
  if (after === SOIL && (before === GRASS || before === DIRT)) return out;
  if (within(before, SLAB, 2 * MATERIALS.length) && after === MATERIALS[(before - SLAB) >> 1]) { add(itemOf(before), -1); return out; }
  for (const [id, n] of gives(before)) add(id, n);
  for (const [id, n] of costs(after)) add(id, -n);
  return out;
}

/** Ne se compte pas : l'eau coule de partout, et le câble est un outil. */
export const isEndless = (id: number): boolean => id === WATER || id === CABLE;

export interface Recipe { makes: number; from: Lot[]; /** Possible sans établi. */ hand?: true }
export const RECIPES = new Map<number, Recipe>();
const make = (id: number, makes: number, ...from: Lot[]) => { RECIPES.set(id, { makes, from }); };
const byHand = (id: number, makes: number, ...from: Lot[]) => { RECIPES.set(id, { makes, from, hand: true }); };
const [ROSE, TULIP, SUNFLOWER, DAISY, LAVENDER, CORNFLOWER] = FLOWERS.map((_, i) => FLOWER + i), [CARROTS, TOMATO, WHEAT, PUMPKIN] = CROPS.map((_, i) => CARROT + 4 * i);
/** Ce qui donne sa couleur à chaque teinte de HUES. */
const DYES: Lot[][] = [[[DAISY, 1]], [[STONE, 1]], [[COAL, 1]], [[LOG, 1]], [[ROSE, 1]], [[CARROTS, 1]], [[SUNFLOWER, 1]], [[LEAVES, 2]], [[CORNFLOWER, 1], [LEAVES, 1]], [[CORNFLOWER, 1]], [[LAVENDER, 1]], [[TULIP, 1]]];

byHand(PLANKS, 4, [LOG, 1]); byHand(WORKBENCH, 1, [PLANKS, 4]); byHand(TORCH, 4, [PLANKS, 1], [COAL, 1]); byHand(CAMPFIRE, 1, [LOG, 2]); byHand(SOIL, 1, [DIRT, 1]);
byHand(SAPLING, 1, [LEAVES, 4]); byHand(SAPLING + 1, 1, [LEAVES, 4]); byHand(SAPLING + 2, 1, [LEAVES, 6]); byHand(APPLES, 1, [LEAVES, 1], [APPLE, 2]);
make(COBBLE, 4, [STONE, 4]); make(BRICKS, 8, [DIRT, 8], [COAL, 1]); make(GLASS, 8, [SAND, 8], [COAL, 1]);
MATERIALS.forEach((m, k) => { make(STAIRS + 8 * k, 4, [m, 4]); make(SLAB + 2 * k, 2, [m, 1]); });
make(FENCE, 4, [PLANKS, 2]); make(GATE, 1, [PLANKS, 2]); make(DOOR, 1, [PLANKS, 3]); make(TRAPDOOR, 1, [PLANKS, 2]); make(LADDER, 4, [PLANKS, 2]);
HUES.forEach((_, i) => {
  if (i) make(WOOL + i, 4, [WOOL, 4], ...DYES[i]);
  make(CONCRETE + i, 8, [SAND, 4], [STONE, 4], ...DYES[i]); make(STAINED + i, 8, [GLASS, 8], ...DYES[i]); make(LIGHT + i, 4, [GLASS, 4], [CRYSTAL, 1], ...DYES[i]);
});
make(RAIL, 8, [IRON, 1], [PLANKS, 2]); make(TURBO, 4, [RAIL, 4], [GOLD, 1]); make(SWITCH, 1, [RAIL, 3], [IRON, 1]); make(CROSS, 1, [RAIL, 2]); make(DETECTOR, 1, [RAIL, 1], [IRON, 1]);
make(TRAIN, 1, [IRON, 8], [COAL, 4]); make(WAGON, 1, [IRON, 4], [PLANKS, 4]); make(SIGN, 1, [PLANKS, 2]); make(PLACE, 1, [STONE, 2], [CRYSTAL, 1]);
make(TABLE, 1, [PLANKS, 3]); make(CHAIR, 1, [PLANKS, 2]); make(SHELF, 1, [PLANKS, 4]); make(PAINTING, 1, [PLANKS, 1], [WOOL, 1]);
SOFAS.forEach((h, i) => make(SOFA + 4 * i, 1, [PLANKS, 2], [WOOL + h, 2])); BEDS.forEach((h, i) => make(BED + 8 * i, 1, [PLANKS, 3], [WOOL + h, 3]));
make(LANTERN, 1, [IRON, 1], [COAL, 1]); make(CANDLE, 4, [WOOL, 1], [COAL, 1]); make(TABLE_LAMP, 1, [PLANKS, 1], [GLASS, 1], [COAL, 1]); make(HANGING_LAMP, 1, [IRON, 1], [GLASS, 1], [COAL, 1]); make(POST, 1, [IRON, 2], [GLASS, 1], [COAL, 1]); make(GARLAND, 4, [PLANKS, 1], [CRYSTAL, 1]);
make(HEARTH, 1, [BRICKS, 4], [LOG, 1]); make(FLUE, 2, [BRICKS, 2]); make(BRAZIER, 1, [IRON, 2], [COAL, 1]);
make(TNT, 2, [SAND, 2], [COAL, 2]); make(KEG, 1, [PLANKS, 4], [COAL, 4]); make(SUPER, 1, [TNT, 4], [IRON, 2]); make(MEGA, 1, [SUPER, 2], [GOLD, 2]);
// Un bon repas attire les animaux et les habitants.
make(COW, 1, [WHEAT, 4], [APPLE, 2]); make(COW + 1, 1, [WHEAT, 4]); make(COW + 2, 1, [WHEAT, 3]); make(COW + 3, 1, [WHEAT, 2]); make(COW + 4, 1, [EGG, 2], [MILK, 1]); make(COW + 5, 1, [MILK, 2]);
make(VILLAGER, 1, [WHEAT, 3], [APPLE, 2], [EGG, 1]); make(VILLAGER + 1, 1, [WHEAT, 3], [TOMATO, 2], [MILK, 1]); make(VILLAGER + 2, 1, [CARROTS, 3], [TOMATO, 3], [MILK, 1]); make(VILLAGER + 3, 1, [WHEAT, 3], [RAIL, 4], [MILK, 1]); make(VILLAGER + 4, 1, [APPLE, 3], [MILK, 2]); make(VILLAGER + 5, 1, [PUMPKIN, 1], [EGG, 2], [MILK, 1]);
make(LEVER, 1, [PLANKS, 1], [STONE, 1]); make(BUTTON, 1, [STONE, 1]); make(PLATE, 1, [STONE, 2]); make(AND, 1, [IRON, 1], [CRYSTAL, 1]); make(OR, 1, [IRON, 1], [CRYSTAL, 1]); make(TIMER, 1, [IRON, 1], [CRYSTAL, 1]);
make(BRIDGE, 1, [PLANKS, 6], [IRON, 2]); make(LIFT, 2, [PLANKS, 2], [IRON, 2]); make(BARRIER, 1, [PLANKS, 1], [IRON, 2]); make(SIGNAL, 1, [IRON, 2], [CRYSTAL, 1]); make(BELL, 1, [GOLD, 1]);

/** Où trouver ce qui ne se fabrique pas. */
const WHERE: Record<number, string> = {
  [GRASS]: 'Se ramasse sur le sol.', [DIRT]: 'Se ramasse juste sous l\'herbe.', [STONE]: 'Se ramasse en creusant sous la terre.', [SAND]: 'Se ramasse au bord de l\'eau et dans les déserts.', [SNOW]: 'Se ramasse dans les pays froids et sur les sommets.',
  [LOG]: 'Casse le tronc d\'un arbre.', [LEAVES]: 'Casse les feuilles d\'un arbre.', [WATER]: 'L\'eau ne se compte pas : prends-en autant que tu veux.', [CABLE]: 'Le câble ne s\'use jamais.', [WOOL]: 'Touche un mouton pour le tondre.',
  [COAL]: 'Cherche les taches noires dans la pierre, dès les premiers blocs sous la terre.', [IRON]: 'Cherche les taches orangées dans la pierre, un peu plus bas que le charbon.', [GOLD]: 'Cherche les taches jaunes, tout en bas.', [CRYSTAL]: 'Cherche les taches bleu clair, tout près du socle.',
  [APPLE]: 'Plante un petit pommier, puis touche son feuillage.', [MILK]: 'Touche une vache pour la traire.', [EGG]: 'Touche une poule pour ramasser son œuf.',
};
export const whereFrom = (id: number): string => WHERE[id] ?? (within(id, FLOWER, FLOWERS.length) ? 'Se cueille dans l\'herbe.' : isCrop(id) ? 'Pousse parfois dans l\'herbe. Plante-le pour en avoir d\'autres.' : '');
/** Objets qui demandent celui-ci. */
export const usesOf = (id: number): number[] => [...RECIPES].filter(([, r]) => r.from.some(([f]) => f === id)).map(([k]) => k);

/** Onglets du monde « Récolte » : le premier est rempli par le sac. La foreuse n'y est pas : ici, tout se ramasse à la main. */
export const HARVEST_TABS: Tab[] = [{ name: 'Mon sac', ids: [] }, ...LIBRARY.map(t => ({ ...t, families: t.families?.map(f => {
  const i = f.ids.indexOf(DRILL);
  return i < 0 ? f : { ...f, ids: [WORKBENCH, ...f.ids.filter((_, k) => k !== i)], short: ['Établi', ...f.short.filter((_, k) => k !== i)] };
}) }))];

const named = (lots: Iterable<Lot>): string => { const l = [...lots], t = l.slice(0, 3).map(([id, n]) => `${n} ${BLOCKS[id].name}`); return t.join(', ') + (l.length > 3 ? '…' : ''); };

/** Ce que le joueur a ramassé. Suit les changements du monde : casser remplit le sac, poser le vide. */
export class Bag {
  readonly items = new Map<number, number>();
  /** Le contenu a changé depuis le dernier affichage. */
  dirty = true;
  /** Ce qui vient d'arriver dans le sac, pour l'annoncer. */
  readonly news = new Map<number, number>();
  private ledger = new WeakMap<Step, Map<number, number>>();
  constructor(private world: World, saved?: unknown) {
    for (const q of Array.isArray(saved) ? saved : []) if (Array.isArray(q) && BLOCKS[q[0]] && Number.isInteger(q[1]) && q[1] > 0) this.items.set(q[0], q[1]);
    world.guard = ({ id }, before) => world.free || world.history.replaying || ![...trade(before, id)].some(([k, n]) => n < 0 && this.count(k) + n < 0);
    world.onEdit(({ id }, before, origin) => { if (origin === 'local' && !world.free && !world.history.replaying) for (const [k, n] of trade(before, id)) this.add(k, n); });
  }
  count(id: number): number { return isEndless(id) ? Infinity : this.items.get(id) ?? 0; }
  has(id: number): boolean { return this.count(id) > 0; }
  /** Ajoute ou retire. Le changement est noté dans le coup en cours : annuler le coup le défait aussi. */
  add(id: number, n: number, step = this.world.history.step): void {
    if (isEndless(id)) return;
    this.put(id, n);
    if (n > 0) this.news.set(id, (this.news.get(id) ?? 0) + n);
    if (!step || step.gone) return;
    let l = this.ledger.get(step);
    if (!l) this.ledger.set(step, (l = new Map()));
    l.set(id, (l.get(id) ?? 0) + n);
  }
  private put(id: number, n: number): void { const v = (this.items.get(id) ?? 0) + n; if (v > 0) this.items.set(id, v); else this.items.delete(id); this.dirty = true; }
  save(): Lot[] { return [...this.items].sort((a, b) => a[0] - b[0]); }

  /** Ce qui manque pour poser ces cases, ou '' s'il y a tout. */
  lacks(cells: Iterable<{ x: number; y: number; z: number; id: number }>): string {
    const need = new Map<number, number>();
    for (const c of cells) for (const [k, n] of trade(this.world.get(c.x, c.y, c.z), c.id)) if (n < 0) need.set(k, (need.get(k) ?? 0) - n);
    return named([...need].map(([k, n]): Lot => [k, n - this.count(k)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]));
  }
  /** Ce qui manque pour annuler ou rétablir ce coup : ce qu'il avait donné a déjà servi. */
  owes(step: Step | null, back: boolean): string {
    const l = step && this.ledger.get(step);
    return l ? named([...l].map(([k, n]): Lot => [k, (back ? n : -n) - this.count(k)]).filter(([, n]) => n > 0)) : '';
  }
  /** Le coup vient d'être annulé ou rétabli : le sac suit. */
  replay(step: Step, back: boolean): void { for (const [k, n] of this.ledger.get(step) ?? []) this.put(k, back ? -n : n); }

  /** Combien de fois cette recette est possible. */
  times(id: number): number { const r = RECIPES.get(id); return r ? Math.min(999, ...r.from.map(([k, n]) => Math.floor(this.count(k) / n))) : 0; }
  craft(id: number, times: number): number {
    const r = RECIPES.get(id), n = Math.min(times, this.times(id));
    if (!r || n < 1) return 0;
    for (const [k, q] of r.from) this.put(k, -q * n);
    this.put(id, r.makes * n); this.news.set(id, (this.news.get(id) ?? 0) + r.makes * n);
    return r.makes * n;
  }
  /** Y a-t-il un établi tout près ? */
  benchNear(p: { x: number; y: number; z: number }): boolean {
    const [a, b, c] = [p.x, p.y, p.z].map(Math.floor);
    for (let y = b - 3; y <= b + 4; y++) for (let x = a - 5; x <= a + 5; x++) for (let z = c - 5; z <= c + 5; z++) if (this.world.get(x, y, z) === WORKBENCH) return true;
    return false;
  }
}

/** Animaux qui donnent quelque chose quand on les touche, puis ont besoin d'un moment. */
const PRODUCE: Record<number, { id: number; n: number; use: string; text: string }> = {
  [COW]: { id: MILK, n: 1, use: 'Traire', text: 'Un pot de lait. Reviens dans un moment.' }, [COW + 1]: { id: WOOL, n: 3, use: 'Tondre', text: 'De la laine bien chaude. Elle va repousser.' }, [COW + 2]: { id: EGG, n: 1, use: 'Ramasser l\'œuf', text: 'Un œuf tout frais. Reviens dans un moment.' },
};
const REST = 60_000;
/** Lait, laine et œufs : retient qui a déjà donné. */
export class Farm {
  private last = new Map<string, number>();
  ready(b: { key: string; kind: { id: number } }, now = performance.now()): (typeof PRODUCE)[number] | null { const p = PRODUCE[b.kind.id]; return p && now - (this.last.get(b.key) ?? -Infinity) > REST ? p : null; }
  done(b: { key: string }): void { this.last.set(b.key, performance.now()); }
}
/** Une plante ne s'arrose qu'une fois de temps en temps : sinon tout pousserait d'un coup. */
export class Can {
  private last = new Map<string, number>();
  pour(p: { x: number; y: number; z: number }): boolean { const k = `${p.x},${p.y},${p.z}`, now = performance.now(); if (now - (this.last.get(k) ?? -Infinity) < 20_000) return false; this.last.set(k, now); return true; }
}
