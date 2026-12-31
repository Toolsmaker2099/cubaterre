import { IS_WATER, LADDER, TRAPDOOR, waterHeight } from './blocks';
import { CS, H } from './terrain';
import type { Part } from './shapes';
import type { World } from './world';

/** Ce que le joueur demande, quelle que soit la source (clavier, tactile, et plus tard manette). */
export interface Intent { x: number; z: number; up: boolean; down: boolean; fast: boolean }
const R = 0.3, TALL = 1.8, EPS = 1e-4, STEP = 0.6;
export const EYE = 1.62;

export class Player {
  x = 0; y = 60; z = 0; vx = 0; vy = 0; vz = 0; yaw = 0; pitch = 0;
  flying = false; grounded = false; autoJump = false;
  /** Écart entre la hauteur affichée et la vraie : une marche se monte en douceur. */
  sink = 0;
  constructor(public world: World) {}

  private free(x: number, y: number, z: number): boolean {
    return !this.world.blocked(x - R, y, z - R, x + R, y + TALL, z + R);
  }
  fits(x: number, y: number, z: number): boolean { return this.free(x, y, z); }
  /** Ces boîtes, dans la case (x, y, z), chevaucheraient-elles le joueur ? */
  overlaps(x: number, y: number, z: number, parts: readonly Part[]): boolean {
    return parts.some(({ b }) => x + b[0] / 16 < this.x + R && x + b[3] / 16 > this.x - R && z + b[2] / 16 < this.z + R && z + b[5] / 16 > this.z - R && y + b[1] / 16 < this.y + TALL && y + b[4] / 16 > this.y + EPS);
  }
  /** Se décale un peu si une porte vient de bouger sur le joueur. Renvoie faux s'il n'y a pas la place. */
  makeRoom(): boolean {
    for (let r = 0; r <= 0.8; r += 0.1) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.free(this.x + a * r, this.y, this.z + b * r)) { this.x += a * r; this.z += b * r; return true; }
    return false;
  }
  /** Sur une échelle, ou dans l'ouverture d'une trappe posée au-dessus d'une échelle. */
  private climbable(): boolean {
    const x = Math.floor(this.x), y = Math.floor(this.y), z = Math.floor(this.z), id = this.world.get(x, y, z), ladder = (b: number) => b >= LADDER && b < LADDER + 4;
    return ladder(id) || (id >= TRAPDOOR + 8 && id < TRAPDOOR + 16 && ladder(this.world.get(x, y - 1, z)));
  }
  /** Monte une marche basse (demi-bloc, escalier) sans sauter. */
  private stepUp(nx: number, nz: number): boolean {
    if (!this.free(this.x, this.y + STEP, this.z) || !this.free(nx, this.y + STEP, nz)) return false;
    const f = this.world.floorUnder(nx - R, nz - R, nx + R, nz + R, this.y + STEP, STEP);
    if (f === null) return false;
    this.x = nx; this.z = nz; this.settle(f);
    return true;
  }
  private settle(floor: number): void { const y = floor + EPS; this.sink += y - this.y; this.y = y; }
  /**
   * Place libre la plus proche où tenir debout, atteinte sans traverser de mur : dans un tunnel, on y reste.
   * `busy` écarte des cases, par exemple celles d'un train.
   */
  refuge(busy: (x: number, y: number, z: number) => boolean = () => false): { x: number; y: number; z: number } | null {
    const at = [[Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)]], seen = new Set([at[0].join()]), w = this.world;
    for (let i = 0; i < at.length && i < 500; i++) {
      const [x, y, z] = at[i];
      if (!busy(x, y, z) && w.solid(x, y - 1, z) && this.free(x + 0.5, y + EPS, z + 0.5)) return { x: x + 0.5, y: y + EPS, z: z + 0.5 };
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
        const n = [x + a, y + b, z + c], k = n.join();
        if (seen.has(k) || w.solid(n[0], n[1], n[2])) continue;
        seen.add(k); at.push(n);
      }
    }
    return null;
  }
  /** Monte avec une plateforme dont le dessus vient d'arriver à `floor`. */
  carry(floor: number): void { if (this.free(this.x, floor + EPS, this.z)) { this.settle(floor); this.vy = 0; this.grounded = true; } }
  /** Sort d'un bloc : à côté si possible, sinon tout en haut. */
  unstick(): void {
    if (this.free(this.x, this.y, this.z)) return;
    const to = this.refuge();
    if (to) Object.assign(this, to); else this.rise();
  }
  private rise(): void { while (this.y < H && !this.free(this.x, this.y, this.z)) this.y = Math.floor(this.y) + 1 + EPS; }
  /**
   * Se pose dans cette colonne : à `y` ou au-dessus s'il n'y a pas la place, puis sur le sol le plus proche en dessous.
   * Au-dessus de l'eau, il plane. Renvoie vrai dans ce cas.
   */
  teleport(x: number, y: number, z: number): boolean {
    const px = Math.floor(x), pz = Math.floor(z), w = this.world;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) w.ensure(Math.floor(px / CS) + i, Math.floor(pz / CS) + j);
    Object.assign(this, { x: px + 0.5, y: y + EPS, z: pz + 0.5, vx: 0, vy: 0, vz: 0, sink: 0, flying: false, grounded: false });
    this.rise();
    const floor = w.floorUnder(this.x - R, this.z - R, this.x + R, this.z + R, this.y, H + 2) ?? 1;
    for (let b = Math.floor(this.y); b >= floor; b--) if (IS_WATER[w.get(px, b, pz)]) { this.y = b + 1 + EPS; this.flying = true; return true; }
    this.y = floor + EPS; this.grounded = true;
    return false;
  }
  submerged(y: number, px = this.x, pz = this.z): boolean {
    const x = Math.floor(px), z = Math.floor(pz), b = Math.floor(y), id = this.world.get(x, b, z);
    return IS_WATER[id] === 1 && (y - b < waterHeight(id) || IS_WATER[this.world.get(x, b + 1, z)] === 1);
  }

  update(dt: number, i: Intent): void {
    const wet = this.submerged(this.y + 0.4), climb = !this.flying && !wet && this.climbable(), stood = this.grounded && !this.flying && !i.up;
    this.sink *= Math.exp(-dt * 14);
    const speed = this.flying ? (i.fast ? 22 : 11) : wet ? 3.2 : i.fast ? 7 : 4.6;
    const len = Math.max(1, Math.hypot(i.x, i.z)), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const tx = ((i.x * c + i.z * s) / len) * speed, tz = ((-i.x * s + i.z * c) / len) * speed;
    const k = 1 - Math.exp(-dt * (this.flying ? 8 : this.grounded ? 16 : 6));
    this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k;
    if (this.flying) this.vy += (((i.up ? 1 : 0) - (i.down ? 1 : 0)) * (i.fast ? 14 : 9) - this.vy) * k;
    else if (wet) this.vy += ((i.up ? 4.2 : i.down ? -4 : -1.2) - this.vy) * (1 - Math.exp(-dt * 5));
    else if (climb && !this.grounded) this.vy = i.up ? 3.4 : i.down ? -3.4 : Math.max(this.vy - 27 * dt, -2.2);
    else {
      this.vy = Math.max(-48, this.vy - 27 * dt);
      if (i.up && this.grounded) this.vy = 8.6;
    }
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(this.vx), Math.abs(this.vy), Math.abs(this.vz)) * dt) / 0.35)), h = dt / steps;
    this.grounded = false;
    let bumped = false;
    for (let n = 0; n < steps; n++) {
      const nx = this.x + this.vx * h;
      if (this.free(nx, this.y, this.z)) this.x = nx; else if (!(stood && this.stepUp(nx, this.z))) { bumped = true; if (!this.slack(nx, this.z)) this.vx = 0; }
      const nz = this.z + this.vz * h;
      if (this.free(this.x, this.y, nz)) this.z = nz; else if (!(stood && this.stepUp(this.x, nz))) { bumped = true; if (!this.slack(this.x, nz)) this.vz = 0; }
      const ny = this.y + this.vy * h;
      if (this.free(this.x, ny, this.z)) this.y = ny;
      else {
        if (this.vy < 0) { this.y = Math.min(this.y, (this.world.floorUnder(this.x - R, this.z - R, this.x + R, this.z + R, this.y, this.y - ny + EPS) ?? this.y - EPS) + EPS); this.grounded = true; if (this.flying) this.flying = false; }
        this.vy = 0;
      }
    }
    // En descendant un escalier, les pieds restent sur les marches.
    if (stood && !this.grounded && !wet && !climb && this.vy <= 0) {
      const f = this.world.floorUnder(this.x - R, this.z - R, this.x + R, this.z + R, this.y, STEP);
      if (f !== null) { this.settle(f); this.vy = 0; this.grounded = true; }
    }
    // Sur une échelle, avancer contre le mur fait monter.
    if (climb && bumped && (i.x || i.z)) { this.vy = 3.4; return; }
    // Contre une marche d'un bloc : petit saut automatique (tactile), ou sortie de l'eau en nageant.
    if (bumped && !this.flying && (i.x || i.z)) {
      const ax = this.x + (tx / speed) * 0.35, az = this.z + (tz / speed) * 0.35;
      if (this.free(ax, this.y + 1.01, az) && this.free(this.x, this.y + 1, this.z)) {
        if (this.grounded && this.autoJump) this.vy = 8.6;
        else if (wet && i.up) this.vy = 8;
      }
    }
  }
  /** Souffle d'une explosion (pas de dégâts en mode créatif), ressenti jusqu'à `reach` blocs. */
  blast(x: number, y: number, z: number, reach = 9): void {
    const dx = this.x - x, dy = this.y + 0.9 - y, dz = this.z - z, d = Math.hypot(dx, dy, dz);
    if (d > reach) return;
    const k = (13 * Math.sqrt(reach / 9) * (1 - d / reach)) / Math.max(0.5, d);
    this.vx += dx * k; this.vz += dz * k; this.vy += this.flying ? dy * k : Math.max(3, dy * k + 4) * (1 - d / reach);
  }
  /** Garde l'élan pendant un saut contre une marche. */
  private slack(x: number, z: number): boolean { return this.vy > 0 && this.free(x, this.y + 1, z); }
}
