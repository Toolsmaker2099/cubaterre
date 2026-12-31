import { AIR, BEDROCK, BLOCKS, BRICKS, COBBLE, IS_FREE, IS_WATER, STONE, TNT } from './blocks';
import type { Step } from './history';
import type { Vec, World } from './world';

export interface Charge { x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number;
  /** Coup du joueur qui a allumé la mèche, même par une réaction en chaîne. */
  step: Step | null }
const RADIUS = 3.9, FUSE = 3, HARD = new Set([STONE, COBBLE, BRICKS]);

/** TNT allumée : elle quitte la grille, tombe, clignote puis explose. Les dégâts passent par World.apply. */
export class Explosives {
  readonly charges: Charge[] = [];
  constructor(private world: World, private onBoom: (at: Vec, debris: number[]) => void) {}

  light(x: number, y: number, z: number, fuse = FUSE, push: Vec = { x: 0, y: 2.5, z: 0 }): void {
    if (this.world.get(x, y, z) !== TNT || !this.world.apply({ x, y, z, id: AIR })) return;
    this.charges.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, vx: push.x, vy: push.y, vz: push.z, fuse, step: this.world.history.step });
  }
  /** Éteint les mèches d'un coup annulé. Vrai s'il en restait. */
  cancel(step: Step): boolean {
    const n = this.charges.length;
    for (let i = n - 1; i >= 0; i--) if (this.charges[i].step === step) this.charges.splice(i, 1);
    return this.charges.length < n;
  }

  update(dt: number): void {
    const hit = (x: number, y: number, z: number) => this.world.blocked(x, y, z, x, y, z);
    for (const c of this.charges) {
      c.fuse -= dt;
      const wet = IS_WATER[this.world.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z))];
      c.vy = wet ? Math.max(-2, c.vy - 8 * dt) : Math.max(-30, c.vy - 22 * dt);
      const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt, ny = c.y + c.vy * dt;
      if (hit(nx + Math.sign(c.vx) * 0.45, c.y, c.z)) c.vx = 0; else c.x = nx;
      if (hit(c.x, c.y, nz + Math.sign(c.vz) * 0.45)) c.vz = 0; else c.z = nz;
      if (c.vy < 0 && hit(c.x, ny - 0.49, c.z)) { c.y = (this.world.floorUnder(c.x, c.z, c.x, c.z, ny + 0.51, 2) ?? ny - 0.49) + 0.49; c.vy = 0; c.vx *= 0.8; c.vz *= 0.8; }
      else if (c.vy > 0 && hit(c.x, ny + 0.49, c.z)) c.vy = 0;
      else c.y = ny;
    }
    // Deux explosions au plus par image : une grosse réaction en chaîne reste fluide.
    for (let n = 0; n < 2; n++) {
      const i = this.charges.findIndex(c => c.fuse <= 0);
      if (i < 0) return;
      const c = this.charges.splice(i, 1)[0];
      this.world.history.within(c.step, () => this.explode(c));
    }
  }

  private explode(c: Charge): void {
    const R = Math.ceil(RADIUS), bx = Math.floor(c.x), by = Math.floor(c.y), bz = Math.floor(c.z), debris: number[] = [];
    for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
      const X = bx + x, Y = by + y, Z = bz + z, id = this.world.get(X, Y, Z), d = Math.hypot(X + 0.5 - c.x, Y + 0.5 - c.y, Z + 0.5 - c.z);
      if (d > RADIUS || IS_FREE[id] || id === BEDROCK) continue;
      if (id === TNT) {
        const k = 4 / Math.max(1, d);
        this.light(X, Y, Z, 0.25 + Math.random() * 0.6, { x: (X + 0.5 - c.x) * k, y: 3 + Math.random() * 3, z: (Z + 0.5 - c.z) * k });
      } else if (d < RADIUS - Math.random() * 0.9 - (HARD.has(id) ? 0.8 : 0) && this.world.apply({ x: X, y: Y, z: Z, id: AIR })) debris.push(BLOCKS[id].color);
    }
    this.onBoom(c, debris);
  }
}
