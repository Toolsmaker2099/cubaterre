import { IS_WATER, waterHeight } from './blocks';
import { H } from './terrain';
import type { World } from './world';

/** Ce que le joueur demande, quelle que soit la source (clavier, tactile, et plus tard manette). */
export interface Intent { x: number; z: number; up: boolean; down: boolean; fast: boolean }
const R = 0.3, TALL = 1.8, EPS = 1e-4;
export const EYE = 1.62;

export class Player {
  x = 0; y = 60; z = 0; vx = 0; vy = 0; vz = 0; yaw = 0; pitch = 0;
  flying = false; grounded = false; autoJump = false;
  constructor(public world: World) {}

  private free(x: number, y: number, z: number): boolean {
    for (let a = Math.floor(x - R); a <= Math.floor(x + R); a++) for (let c = Math.floor(z - R); c <= Math.floor(z + R); c++)
      for (let b = Math.floor(y); b <= Math.floor(y + TALL); b++) if (this.world.solid(a, b, c)) return false;
    return true;
  }
  fits(x: number, y: number, z: number): boolean { return this.free(x, y, z); }
  /** Le bloc (x, y, z) chevaucherait-il le joueur ? */
  overlaps(x: number, y: number, z: number): boolean {
    return x < this.x + R && x + 1 > this.x - R && z < this.z + R && z + 1 > this.z - R && y < this.y + TALL && y + 1 > this.y + EPS;
  }
  unstick(): void { while (this.y < H && !this.free(this.x, this.y, this.z)) this.y = Math.floor(this.y) + 1 + EPS; }
  submerged(y: number, px = this.x, pz = this.z): boolean {
    const x = Math.floor(px), z = Math.floor(pz), b = Math.floor(y), id = this.world.get(x, b, z);
    return IS_WATER[id] === 1 && (y - b < waterHeight(id) || IS_WATER[this.world.get(x, b + 1, z)] === 1);
  }

  update(dt: number, i: Intent): void {
    const wet = this.submerged(this.y + 0.4);
    const speed = this.flying ? (i.fast ? 22 : 11) : wet ? 3.2 : i.fast ? 7 : 4.6;
    const len = Math.max(1, Math.hypot(i.x, i.z)), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const tx = ((i.x * c + i.z * s) / len) * speed, tz = ((-i.x * s + i.z * c) / len) * speed;
    const k = 1 - Math.exp(-dt * (this.flying ? 8 : this.grounded ? 16 : 6));
    this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k;
    if (this.flying) this.vy += (((i.up ? 1 : 0) - (i.down ? 1 : 0)) * (i.fast ? 14 : 9) - this.vy) * k;
    else if (wet) this.vy += ((i.up ? 4.2 : i.down ? -4 : -1.2) - this.vy) * (1 - Math.exp(-dt * 5));
    else {
      this.vy = Math.max(-48, this.vy - 27 * dt);
      if (i.up && this.grounded) this.vy = 8.6;
    }
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(this.vx), Math.abs(this.vy), Math.abs(this.vz)) * dt) / 0.35)), h = dt / steps;
    this.grounded = false;
    let bumped = false;
    for (let n = 0; n < steps; n++) {
      const nx = this.x + this.vx * h;
      if (this.free(nx, this.y, this.z)) this.x = nx; else { bumped = true; if (!this.slack(nx, this.z)) this.vx = 0; }
      const nz = this.z + this.vz * h;
      if (this.free(this.x, this.y, nz)) this.z = nz; else { bumped = true; if (!this.slack(this.x, nz)) this.vz = 0; }
      const ny = this.y + this.vy * h;
      if (this.free(this.x, ny, this.z)) this.y = ny;
      else {
        if (this.vy < 0) { this.y = Math.min(this.y, Math.floor(ny) + 1 + EPS); this.grounded = true; if (this.flying) this.flying = false; }
        this.vy = 0;
      }
    }
    // Contre une marche d'un bloc : petit saut automatique (tactile), ou sortie de l'eau en nageant.
    if (bumped && !this.flying && (i.x || i.z)) {
      const ax = this.x + (tx / speed) * 0.35, az = this.z + (tz / speed) * 0.35;
      if (this.free(ax, Math.floor(this.y) + 1.01, az) && this.free(this.x, this.y + 1, this.z)) {
        if (this.grounded && this.autoJump) this.vy = 8.6;
        else if (wet && i.up) this.vy = 8;
      }
    }
  }
  /** Souffle d'une explosion (pas de dégâts en mode créatif). */
  blast(x: number, y: number, z: number): void {
    const dx = this.x - x, dy = this.y + 0.9 - y, dz = this.z - z, d = Math.hypot(dx, dy, dz);
    if (d > 9) return;
    const k = (13 * (1 - d / 9)) / Math.max(0.5, d);
    this.vx += dx * k; this.vz += dz * k; this.vy += this.flying ? dy * k : Math.max(3, dy * k + 4) * (1 - d / 9);
  }
  /** Garde l'élan pendant un saut contre une marche. */
  private slack(x: number, z: number): boolean { return this.vy > 0 && this.free(x, this.y + 1, z); }
}
