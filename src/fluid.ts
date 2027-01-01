import type { Step } from './history';
import { AIR, FLOW, IS_SOLID, IS_WATER, WATER, waterLevel } from './blocks';
import { CS, H, SEA } from './terrain';
import { chunkKey, type Vec, type World } from './world';

const TICK = 0.22, MAX_PER_TICK = 500;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Écoulement de l'eau. Une source (niveau 8) reste en place, sauf celle d'une mer ou d'un lac percé par le fond,
 * qui se vide (voir `drains`) ; l'eau courante (7 à 1) dépend de ses voisines
 * et disparaît quand plus rien ne l'alimente. Seules les cases proches d'un changement sont recalculées.
 */
export class Fluid {
  /** Cases à recalculer, avec le coup du joueur qui en est la cause : l'eau s'annule avec lui. */
  private queue = new Map<string, [number, number, number, Step | null]>();
  /** Sources voisines d'une source qui vient de se vider : elles partent aussi, même restées seules. */
  private pulled = new Set<string>();
  private wait = 0;
  constructor(private world: World) {
    world.onEdit((e, before, origin) => {
      // À plusieurs, seul celui qui a provoqué l'écoulement le calcule ; les autres reçoivent le résultat.
      if (origin === 'remote') return;
      // À sec, rien à recalculer : une grosse explosion, ou son annulation, change des milliers de blocs d'un coup.
      if (!IS_WATER[e.id] && !IS_WATER[before] && !this.wet(e.x, e.y, e.z)) return;
      this.wake(e.x, e.y, e.z);
    });
    // Reprend un écoulement interrompu par la fermeture du jeu ou l'éloignement du joueur.
    world.onLoad(c => world.edits.get(chunkKey(c.cx, c.cz))?.forEach((id, i) => {
      const x = c.cx * CS + (i % CS), y = Math.floor(i / (CS * CS)), z = c.cz * CS + (Math.floor(i / CS) % CS);
      if (IS_WATER[id]) this.wake(x, y, z);
      // Lac percé avant que l'eau sache se vider : la source est restée au-dessus du trou.
      else if (id === AIR && y < SEA && world.get(x, y + 1, z) === WATER) this.add(x, y + 1, z);
    }));
  }
  /** L'eau d'une mer ou d'un lac reviendrait-elle aussitôt dans cette case ? */
  closes(x: number, y: number, z: number): boolean { return this.wanted(x, y, z) === WATER; }
  /** Source la plus proche d'où vient l'eau de cette case, ou null. */
  spring(x: number, y: number, z: number): Vec | null {
    const w = this.world, list: Vec[] = [{ x, y, z }], seen = new Set([`${x},${y},${z}`]);
    for (let i = 0; i < list.length && i < 4000; i++) {
      const c = list[i], id = w.get(c.x, c.y, c.z), level = waterLevel(id);
      if (id === WATER) return c;
      for (const [a, u, b] of [[0, 1, 0], ...SIDES.map(([p, q]) => [p, 0, q])]) {
        const p = { x: c.x + a, y: c.y + u, z: c.z + b }, k = `${p.x},${p.y},${p.z}`, l = waterLevel(w.get(p.x, p.y, p.z));
        if (!seen.has(k) && (u ? l > 0 : l > level)) { seen.add(k); list.push(p); }
      }
    }
    return null;
  }
  get pending(): number { return this.queue.size; }

  private add(x: number, y: number, z: number): void { if (y > 0 && y < H) this.queue.set(`${x},${y},${z}`, [x, y, z, this.world.history.step]); }
  /** De l'eau peut-elle réagir à un changement ici ? */
  private wet(x: number, y: number, z: number): boolean {
    const w = this.world;
    return !!(IS_WATER[w.get(x, y + 1, z)] || IS_WATER[w.get(x, y - 1, z)]) || SIDES.some(([a, b]) => IS_WATER[w.get(x + a, y, z + b)] || IS_WATER[w.get(x + a, y + 1, z + b)]);
  }
  private wake(x: number, y: number, z: number): void {
    this.add(x, y, z); this.add(x, y - 1, z); this.add(x, y + 1, z);
    for (const [a, b] of SIDES) this.add(x + a, y, z + b);
  }

  update(dt: number): void {
    this.wait += dt;
    if (this.wait < TICK) return;
    this.wait = 0;
    // Tout est calculé avant d'être appliqué, pour que l'eau avance d'une case par pas dans toutes les directions.
    const changes: [number, number, number, number, Step | null][] = [];
    for (const [key, [x, y, z, step]] of this.queue) {
      if (changes.length >= MAX_PER_TICK) break;
      this.queue.delete(key);
      if (!this.world.chunks.has(chunkKey(x >> 4, z >> 4))) continue;
      const now = this.world.get(x, y, z);
      const pulled = this.pulled.delete(key);
      if (now === WATER ? !this.drains(x, y, z, pulled) : now !== AIR && !IS_WATER[now]) continue;
      if (now === WATER) for (const [a, b] of SIDES) if (this.world.get(x + a, y, z + b) === WATER) this.pulled.add(`${x + a},${y},${z + b}`);
      const next = this.wanted(x, y, z);
      if (next !== now) changes.push([x, y, z, next, step]);
    }
    for (const [x, y, z, id, step] of changes) this.world.history.within(step, () => this.world.apply({ x, y, z, id }));
  }

  /**
   * Une source au-dessus du vide se vide-t-elle ? Oui dans une mer ou un lac.
   * Une source posée seule par un joueur reste, pour faire une cascade.
   */
  private drains(x: number, y: number, z: number, pulled: boolean): boolean {
    const w = this.world, under = w.get(x, y - 1, z);
    if (y > SEA || under === WATER || (under !== AIR && !IS_WATER[under])) return false;
    return pulled || w.get(x, y + 1, z) === WATER || SIDES.some(([a, b]) => w.get(x + a, y, z + b) === WATER) || w.terrain.height(x, z) < y;
  }

  private wanted(x: number, y: number, z: number): number {
    const w = this.world;
    if (IS_WATER[w.get(x, y + 1, z)]) return FLOW;
    let best = 0, sources = 0;
    for (const [a, b] of SIDES) {
      const id = w.get(x + a, y, z + b);
      if (!IS_WATER[id]) continue;
      if (id === WATER) sources++;
      const under = w.get(x + a, y - 1, z + b);
      // L'eau ne s'étale que si elle est posée sur quelque chose ; sinon elle tombe.
      if (IS_SOLID[under] || (id === WATER && under === WATER)) best = Math.max(best, waterLevel(id) - 1);
    }
    // Mers et lacs se referment ; plus haut, un bassin du joueur peut être vidé.
    const under = w.get(x, y - 1, z);
    if (sources >= 2 && y <= SEA && (IS_SOLID[under] || under === WATER)) return WATER;
    return best ? FLOW + 7 - best : AIR;
  }
}
