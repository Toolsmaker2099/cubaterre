import { AIR, BEDROCK, BLOCKS, BOMBS, BRICKS, COBBLE, IS_FREE, IS_WATER, STONE, TNT } from './blocks';
import type { Step } from './history';
import { H } from './terrain';
import type { Vec, World } from './world';

export interface Charge { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number;
  /** Coup du joueur qui a allumé la mèche, même par une réaction en chaîne. */
  step: Step | null }
const HARD = new Set([STONE, COBBLE, BRICKS]);
/** Temps accordé par image pour creuser les cratères (ms). */
const BUDGET = 4;

/** Explosif allumé : il quitte la grille, tombe, clignote puis explose. Les dégâts passent par World.apply. */
export class Explosives {
  readonly charges: Charge[] = [];
  /** Cratères en cours, creusés colonne par colonne. */
  private craters: { step: Step | null; work: Generator<void> }[] = [];
  constructor(private world: World, private onBoom: (at: Vec, debris: number[], id: number) => void) {}
  get busy(): boolean { return this.craters.length > 0; }

  light(x: number, y: number, z: number, fuse?: number, push: Vec = { x: 0, y: 2.5, z: 0 }): void {
    const id = this.world.get(x, y, z), bomb = BOMBS[id];
    if (!bomb || !this.world.apply({ x, y, z, id: AIR })) return;
    this.charges.push({ id, x: x + 0.5, y: y + 0.5, z: z + 0.5, vx: push.x, vy: push.y, vz: push.z, fuse: fuse ?? bomb.fuse, step: this.world.history.step });
  }
  /** Arrête ce qui reste d'un coup annulé : mèches et cratères en cours. Vrai s'il y en avait. */
  cancel(step: Step): boolean {
    const n = this.charges.length + this.craters.length;
    for (const list of [this.charges, this.craters]) for (let i = list.length - 1; i >= 0; i--) if (list[i].step === step) list.splice(i, 1);
    return this.charges.length + this.craters.length < n;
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
      if (i < 0) break;
      const [c] = this.charges.splice(i, 1);
      this.onBoom(c, this.debris(c), c.id);
      this.craters.push({ step: c.step, work: this.dig(c) });
    }
    const end = performance.now() + BUDGET;
    while (this.craters.length && performance.now() < end) {
      const { step, work } = this.craters[0];
      if (this.world.history.within(step, () => work.next().done)) this.craters.shift();
    }
  }

  /** Couleurs de quelques blocs pris au hasard dans le futur cratère. */
  private debris(c: Charge): number[] {
    const r = BOMBS[c.id].radius, out: number[] = [], any = () => (Math.random() * 1.6 - 0.8) * r;
    for (let i = 0; i < 60; i++) {
      const id = this.world.get(Math.floor(c.x + any()), Math.floor(c.y + any()), Math.floor(c.z + any()));
      if (!IS_FREE[id] && id !== BEDROCK) out.push(BLOCKS[id].color);
    }
    return out;
  }

  /** Creuse un cratère, en rendant la main après chaque colonne de blocs. */
  private *dig(c: Charge): Generator<void> {
    const { radius } = BOMBS[c.id], rough = 0.9 * Math.sqrt(radius / BOMBS[TNT].radius), w = this.world;
    const x0 = Math.floor(c.x - radius), x1 = Math.floor(c.x + radius), z0 = Math.floor(c.z - radius), z1 = Math.floor(c.z + radius);
    const y0 = Math.max(1, Math.floor(c.y - radius)), y1 = Math.min(H - 1, Math.floor(c.y + radius));
    // De haut en bas : un rail part avant le bloc qui le porte.
    for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) {
      const flat = Math.hypot(X + 0.5 - c.x, Z + 0.5 - c.z);
      if (flat > radius) continue;
      for (let Y = y1; Y >= y0; Y--) {
        const id = w.get(X, Y, Z), d = Math.hypot(flat, Y + 0.5 - c.y);
        if (d > radius || IS_FREE[id] || id === BEDROCK) continue;
        if (id in BOMBS) {
          const k = 4 / Math.max(1, d);
          this.light(X, Y, Z, 0.25 + Math.random() * 0.6, { x: (X + 0.5 - c.x) * k, y: 3 + Math.random() * 3, z: (Z + 0.5 - c.z) * k });
        } else if (d < radius - Math.random() * rough - (HARD.has(id) ? 0.8 : 0)) w.apply({ x: X, y: Y, z: Z, id: AIR });
      }
      yield;
    }
  }
}
