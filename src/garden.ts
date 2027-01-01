import { AIR, APPLES, CARROT, IS_FREE, LEAVES, LOG, SAPLING } from './blocks';
import { isCrop, isPlant, isRipe, isSapling } from './home';
import { hash2 } from './noise';
import { CS, H } from './terrain';
import { chunkKey, type Vec, type World } from './world';

/** Durée moyenne avant l'étape suivante d'un légume, et avant qu'un jeune arbre grandisse, en secondes. La pluie va deux fois plus vite. */
const CROP = 50, TREE = 150, TICK = 4;
export interface GardenHooks {
  /** À plusieurs, un seul appareil fait pousser chaque plante : le nôtre ? */
  tends(p: Vec, tree: boolean): boolean;
  rain(): boolean;
  /** Un arbre vient de grandir : il est peut-être sur le joueur. */
  grown(p: Vec): void;
}
/** Fait pousser le potager et les jeunes arbres, près des joueurs seulement. */
export class Garden {
  private plants = new Map<string, Vec>();
  private wait = TICK;
  constructor(private world: World, private on: GardenHooks) {
    world.onLoad(c => world.edits.get(chunkKey(c.cx, c.cz))?.forEach((id, i) => { if (isCrop(id) || isSapling(id)) this.keep(c.cx * CS + (i % CS), Math.floor(i / (CS * CS)), c.cz * CS + (Math.floor(i / CS) % CS)); }));
    world.onEdit(e => { if (isCrop(e.id) || isSapling(e.id)) this.keep(e.x, e.y, e.z); });
  }
  private keep(x: number, y: number, z: number): void { this.plants.set(`${x},${y},${z}`, { x, y, z }); }

  update(dt: number): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = TICK;
    const w = this.world, speed = TICK * (this.on.rain() ? 2 : 1);
    for (const [k, p] of this.plants) {
      const id = w.chunks.has(chunkKey(p.x >> 4, p.z >> 4)) ? w.get(p.x, p.y, p.z) : AIR;
      if (!isCrop(id) && !isSapling(id)) { this.plants.delete(k); continue; }
      if (isRipe(id) || Math.random() > speed / (isCrop(id) ? CROP : TREE) || !this.on.tends(p, isSapling(id))) continue;
      // Ce qui pousse fait partie du coup qui l'a planté : annuler enlève l'arbre entier.
      w.history.within(w.history.culprit(p.x, p.y, p.z), () => this.grow(p));
    }
  }
  /** Étape suivante, tout de suite. Faux s'il n'y a pas la place. */
  grow(p: Vec): boolean { return this.world.freely(() => this.growth(p)); }
  private growth(p: Vec): boolean {
    const id = this.world.get(p.x, p.y, p.z);
    if (isCrop(id)) return !isRipe(id) && this.world.apply({ ...p, id: id + 1 });
    if (!isSapling(id)) return false;
    const list = treeCells(this.world, p, id - SAPLING);
    if (!list || !this.world.apply(list[0])) return false;
    for (const c of list.slice(1)) this.world.apply(c);
    this.on.grown(p);
    return true;
  }
  /** Récolte un légume mûr : il repart du début. */
  harvest(p: Vec): boolean { const id = this.world.get(p.x, p.y, p.z); return isRipe(id) && this.world.apply({ ...p, id: id - ((id - CARROT) % 4) }); }
}
/** Arbre complet à la place d'une pousse, tronc d'abord, ou null sans la place. Même allure que les arbres du terrain. */
export function treeCells(w: World, p: Vec, kind: number): (Vec & { id: number })[] | null {
  const r = (n: number) => hash2(w.seed + n, p.x * 31 + p.y, p.z), tall = (kind === 1 ? 7 : 4) + Math.floor(r(1) * 3), out: (Vec & { id: number })[] = [];
  const open = (id: number) => IS_FREE[id] === 1 || isPlant(id);
  if (p.y + tall + 3 >= H) return null;
  for (let k = 0; k <= tall; k++) { const id = w.get(p.x, p.y + k, p.z); if (!open(id) && id !== LEAVES && id !== APPLES) return null; if (k < tall) out.push({ x: p.x, y: p.y + k, z: p.z, id: LOG }); }
  const leaf = (a: number, b: number, c: number) => {
    if (!a && !c && b < tall) return;
    const at = { x: p.x + a, y: p.y + b, z: p.z + c };
    // Les fleurs et les pousses du jardin restent là.
    if (IS_FREE[w.get(at.x, at.y, at.z)]) out.push({ ...at, id: kind === 2 && hash2(w.seed + 77 + b * 131, at.x, at.z) < 0.3 ? APPLES : LEAVES });
  };
  if (kind === 1) {
    for (let y = 2; y <= tall + 1; y++) {
      const q = y > tall ? 0 : y >= tall - 1 ? 1 : (tall - y) % 2 === 0 ? 2 : 1;
      for (let a = -q; a <= q; a++) for (let c = -q; c <= q; c++) if (Math.abs(a) + Math.abs(c) <= q + (q === 2 ? 0.5 : 0)) leaf(a, y - 1, c);
    }
    leaf(0, tall, 0);
  } else for (let y = -2; y <= 2; y++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (a * a + c * c + y * y * 1.5 <= 5.4 + r(a * 11 + y * 5 + c + 90) * 1.4) leaf(a, tall + y, c);
  return out;
}
