import { AIR, BEDROCK, IS_FREE, IS_RAIL } from './blocks';
import { H } from './terrain';
import type { BlockEdit, Vec, World } from './world';

export type Way = 'flat' | 'down' | 'up' | 'pit' | 'chimney';
export const WAYS: Record<Way, string> = { flat: 'Galerie droite', down: 'Pente qui descend', up: 'Pente qui monte', pit: 'Puits', chimney: 'Cheminée' };
/** Tranche à creuser, bornes comprises. */
export interface Slice { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; way: Way }
interface Digger extends Vec { yaw: number; pitch: number }

/** Portée en blocs, et durée pendant laquelle la galerie garde son axe après le dernier coup (ms). */
const REACH = 5, KEEP = 1500;
/** Inclinaison du regard (radians) à partir de laquelle on creuse en pente, puis à la verticale. */
const SLOPE = 0.45, SHEER = 1;

/**
 * Foreuse : ouvre devant le joueur une galerie de trois blocs sur trois, une tranche à la fois.
 * Le sol de la galerie est à ses pieds, donc on y marche et on y pose des rails.
 */
export class Drill {
  /** Axe de la galerie en cours : un petit écart de marche ne la décale pas. */
  private line: { way: Way; dx: number; dz: number; x: number; y: number; z: number; at: number } | null = null;

  /** Prochaine tranche à creuser, ou null s'il n'y a rien à portée. */
  aim(w: World, p: Digger, now: number): Slice | null {
    const o = this.origin(p, now), { way, dx, dz } = o;
    for (let k = 0; k <= REACH; k++) {
      let s: Slice;
      if (way === 'pit' || way === 'chimney') {
        const y = way === 'pit' ? o.y - 1 - k : o.y + k;
        s = { x0: o.x - 1, x1: o.x + 1, z0: o.z - 1, z1: o.z + 1, y0: y, y1: y, way };
      } else {
        const x = o.x + dx * k, z = o.z + dz * k, y = o.y + (way === 'up' ? k : way === 'down' ? -k : 0);
        s = { x0: x - Math.abs(dz), x1: x + Math.abs(dz), z0: z - Math.abs(dx), z1: z + Math.abs(dx), y0: y, y1: y + 2, way };
      }
      if (this.blocks(w, s).length) return s;
    }
    return null;
  }

  /** Creuse la tranche et renvoie les blocs retirés. */
  dig(w: World, p: Digger, s: Slice, now: number): BlockEdit[] {
    this.line = { ...this.origin(p, now), at: now };
    return this.blocks(w, s).filter(b => w.apply({ ...b, id: AIR }));
  }

  /** Case et direction de départ : celles du joueur, ramenées sur l'axe de la galerie en cours. */
  private origin(p: Digger, now: number) {
    const lean = Math.abs(p.pitch), sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw), alongX = Math.abs(sx) > Math.abs(sz);
    const way: Way = lean < SLOPE ? 'flat' : lean < SHEER ? (p.pitch < 0 ? 'down' : 'up') : p.pitch < 0 ? 'pit' : 'chimney';
    const o = { way, dx: alongX ? Math.sign(sx) : 0, dz: alongX ? 0 : Math.sign(sz), x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) }, l = this.line;
    if (!l || now - l.at > KEEP || l.way !== way) return o;
    if (way === 'pit' || way === 'chimney') return Math.abs(o.x - l.x) <= 1 && Math.abs(o.z - l.z) <= 1 ? { ...o, x: l.x, z: l.z } : o;
    if (l.dx !== o.dx || l.dz !== o.dz) return o;
    const far = (o.x - l.x) * o.dx + (o.z - l.z) * o.dz, y = l.y + (way === 'up' ? far : way === 'down' ? -far : 0);
    if (Math.abs(o.dx ? o.z - l.z : o.x - l.x) > 1 || Math.abs(o.y - y) > 2) return o;
    return { ...o, x: o.dx ? o.x : l.x, z: o.dx ? l.z : o.z, y };
  }

  private blocks(w: World, s: Slice): BlockEdit[] {
    const out: BlockEdit[] = [];
    for (let y = Math.max(1, s.y0); y <= Math.min(H - 1, s.y1); y++) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
      const id = w.get(x, y, z);
      if (!IS_FREE[id] && !IS_RAIL[id] && id !== BEDROCK) out.push({ x, y, z, id });
    }
    return out;
  }
}
