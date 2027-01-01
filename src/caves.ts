import { AIR, IS_OPAQUE, IS_WATER, LEAVES } from './blocks';
import { CS, H, idx } from './terrain';
import { chunkKey, mod, World, type Vec } from './world';

/** Distance, autour du joueur, où les grottes naturelles sont montrées, et nombre de cases au plus. */
const ROAM = 88, NEARBY = 40, MOST_CAVE = 26_000, MOST_DUG = 90_000;
export interface Hollow extends Vec { id: number; /** Creusé ou aménagé par un joueur, et non une grotte d'origine. */ dug: boolean }

/** Cherche les souterrains pour la carte : tout ce que les joueurs ont creusé, et la grotte où se trouve le joueur. Ne change rien au monde. */
export class Caves {
  /** Souterrains trouvés, rangés par morceau. */
  readonly found = new Map<number, Hollow[]>();
  private seen = new Set<string>();
  private total = 0;
  constructor(private world: World) {}

  at(x: number, y: number, z: number): number { return y < 0 || y >= H ? AIR : this.world.ensure(x >> 4, z >> 4).data[idx(mod(x), y, mod(z))]; }
  /** Peut-on s'y tenir ? L'eau ne compte pas comme un passage. */
  open(id: number): boolean { return !IS_OPAQUE[id] && !IS_WATER[id] && id !== LEAVES; }
  /** Sous le niveau d'origine du sol, avec un plafond au-dessus. */
  under(x: number, y: number, z: number): boolean {
    if (y > this.world.terrain.height(x, z)) return false;
    for (let b = y + 1; b < H; b++) if (IS_OPAQUE[this.at(x, b, z)]) return true;
    return false;
  }
  private keep(x: number, y: number, z: number, dug: boolean): boolean {
    const k = `${x},${y},${z}`;
    if (y < 1 || this.seen.has(k)) return false;
    this.seen.add(k);
    const id = this.at(x, y, z);
    if (!this.open(id) || !this.under(x, y, z)) return false;
    const c = chunkKey(x >> 4, z >> 4), l = this.found.get(c);
    if (l) l.push({ x, y, z, id, dug }); else this.found.set(c, [{ x, y, z, id, dug }]);
    this.total++;
    return true;
  }
  /** Avance un peu à chaque appel, pour ne pas figer l'image. */
  *search(me: Vec): Generator<void> {
    const w = this.world, far = (k: number) => Math.hypot((Math.floor(k / 65536) - 32768) * CS + 8 - me.x, ((k % 65536) - 32768) * CS + 8 - me.z);
    for (const key of [...w.edits.keys()].sort((a, b) => far(a) - far(b))) {
      if (this.total > MOST_DUG) break;
      const x0 = (Math.floor(key / 65536) - 32768) * CS, z0 = ((key % 65536) - 32768) * CS;
      for (const [i, id] of w.edits.get(key)!) {
        const x = x0 + (i % CS), y = Math.floor(i / (CS * CS)), z = z0 + (Math.floor(i / CS) % CS);
        if (this.open(id) && y <= w.terrain.height(x, z)) this.keep(x, y, z, true);
      }
      yield;
    }
    const p = { x: Math.floor(me.x), y: Math.floor(me.y + 0.1), z: Math.floor(me.z) }, top = this.total + MOST_CAVE;
    if (this.under(p.x, p.y, p.z) || this.under(p.x, p.y + 1, p.z)) {
      // La grotte où l'on est, de proche en proche. Les tunnels déjà notés sont traversés aussi.
      const list: Vec[] = [p], gone = new Set([`${p.x},${p.y},${p.z}`]);
      for (let i = 0; i < list.length && this.total < top; i++) {
        const c = list[i];
        for (const [a, b, d] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
          const x = c.x + a, y = c.y + b, z = c.z + d, k = `${x},${y},${z}`;
          if (gone.has(k) || y < 1 || Math.hypot(x - p.x, z - p.z) > ROAM) continue;
          gone.add(k);
          if (this.keep(x, y, z, false) || (this.open(this.at(x, y, z)) && this.under(x, y, z))) list.push({ x, y, z });
        }
        if (!(i & 63)) yield;
      }
      this.keep(p.x, p.y, p.z, false);
      return;
    }
    // Vu d'en haut : les grottes qui passent tout près.
    const cols: [number, number, number][] = [];
    for (let a = -NEARBY; a <= NEARBY; a++) for (let b = -NEARBY; b <= NEARBY; b++) { const d = Math.hypot(a, b); if (d <= NEARBY) cols.push([d, p.x + a, p.z + b]); }
    cols.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < cols.length && this.total < top; i++) {
      const [, x, z] = cols[i];
      let roof = false;
      for (let y = w.terrain.height(x, z); y > 0; y--) { const id = this.at(x, y, z); if (IS_OPAQUE[id]) roof = true; else if (roof && this.open(id)) this.keep(x, y, z, false); }
      if (!(i & 31)) yield;
    }
  }
}
