import { TRAIN, WAGON } from './blocks';
import { DX, DZ, isSlope, link, railAt, railLength, railPoint, SHAPES, type End } from './rails';
import { chunkKey, type Vec, type World } from './world';

/** Position d'une voiture sur la voie. `head` et `tail` sont les côtés de la case vers l'avant et l'arrière du convoi. */
interface Spot { x: number; y: number; z: number; head: number; tail: number; s: number }
export interface Car extends Spot { kind: number; /** Tournée dans l'autre sens que le convoi. */ rev: boolean }
export interface Pose3 { x: number; y: number; z: number; yaw: number; pitch: number }
interface Convoy { cars: Car[]; v: number }
export type SavedCar = [kind: number, x: number, y: number, z: number, head: number, tail: number, s: number, rev: number];

/** Distance entre deux voitures, demi-longueur gardée libre en bout de voie, hauteur du dessus du rail. */
const SPACING = 1.32, HALF = 0.5, TOP = 0.11, AXLE = 0.36;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const isCar = (id: number) => id === TRAIN || id === WAGON;

/**
 * Trains : ils circulent d'une case de rail à la suivante, sans passer par les blocs.
 * Toutes les voitures d'un convoi avancent de la même distance le long de la voie, donc leur écart reste constant.
 */
export class Trains {
  private convoys: Convoy[] = [];
  /** Distance parcourue par chaque voiture, pour les roues. */
  readonly rolled = new WeakMap<Car, number>();
  constructor(private world: World, private on: { lost(at: Pose3, kind: number): void; coupled(): void; bump(speed: number): void }) {}

  get cars(): Car[] { return this.convoys.flatMap(c => c.cars); }
  private of(car: Car): Convoy | undefined { return this.convoys.find(c => c.cars.includes(car)); }
  has(car: Car): boolean { return !!this.of(car); }
  speed(car: Car): number { return this.of(car)?.v ?? 0; }
  pulled(car: Car): boolean { return !!this.of(car)?.cars.some(c => c.kind === TRAIN); }

  // ---- Déplacement sur la voie ----
  private ends(p: Spot): { shape: number; tail: End; head: End } | null {
    const shape = railAt(this.world, p.x, p.y, p.z);
    if (shape < 0) return null;
    const [a, b] = SHAPES[shape];
    // Si le rail a changé de forme sous la voiture, on garde le côté qui existe encore.
    const ahead = b.d === p.head || (a.d !== p.head && a.d === p.tail);
    return ahead ? { shape, tail: a, head: b } : { shape, tail: b, head: a };
  }
  /** Avance (ou recule) de `ds`. Renvoie la distance réellement parcourue. */
  private advance(p: Spot, ds: number): number {
    let left = Math.abs(ds), done = 0;
    const fwd = ds > 0;
    for (let guard = 0; guard < 64; guard++) {
      const q = this.ends(p);
      if (!q) return done;
      const len = railLength(q.shape);
      p.head = q.head.d; p.tail = q.tail.d; p.s = Math.min(len, Math.max(0, p.s));
      const room = fwd ? len - p.s : p.s, go = Math.min(room, left);
      p.s += fwd ? go : -go; left -= go; done += go;
      if (left <= 1e-9) return done;
      const n = link(this.world, p.x, p.y, p.z, fwd ? q.head : q.tail);
      // Il faut deux blocs de haut pour passer.
      if (!n || this.world.solid(n.x, n.y + 1, n.z) || (isSlope(n.shape) && this.world.solid(n.x, n.y + 2, n.z))) return done;
      const into = SHAPES[n.shape][n.end].d, out = SHAPES[n.shape][1 - n.end].d;
      p.x = n.x; p.y = n.y; p.z = n.z;
      p.head = fwd ? out : into; p.tail = fwd ? into : out; p.s = fwd ? 0 : railLength(n.shape);
    }
    return done;
  }
  private point(p: Spot): [number, number, number] {
    const q = this.ends(p);
    if (!q) return [p.x + 0.5, p.y + TOP, p.z + 0.5];
    const [x, y, z] = railPoint(q.tail, q.head, Math.min(1, Math.max(0, p.s / railLength(q.shape))));
    return [p.x + x, p.y + y + TOP, p.z + z];
  }
  private moved(p: Spot, ds: number): [Spot, number] { const c = { x: p.x, y: p.y, z: p.z, head: p.head, tail: p.tail, s: p.s }; return [c, this.advance(c, ds)]; }

  /** Place et orientation à l'écran, à partir des deux essieux. L'avant d'une voiture est vers -z. */
  pose(car: Car): Pose3 {
    const f = this.point(this.moved(car, AXLE)[0]), r = this.point(this.moved(car, -AXLE)[0]);
    const k = car.rev ? -1 : 1, dx = (f[0] - r[0]) * k, dy = (f[1] - r[1]) * k, dz = (f[2] - r[2]) * k;
    return { x: (f[0] + r[0]) / 2, y: (f[1] + r[1]) / 2, z: (f[2] + r[2]) / 2, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }
  loaded(car: Spot): boolean { return this.world.chunks.has(chunkKey(car.x >> 4, car.z >> 4)); }

  // ---- Convois ----
  private flip(c: Convoy): void {
    c.cars.reverse(); c.v = -c.v;
    for (const k of c.cars) { const q = this.ends(k); if (q) k.s = railLength(q.shape) - k.s; [k.head, k.tail] = [k.tail, k.head]; k.rev = !k.rev; }
  }
  /** Répartit les voitures à intervalle régulier autour de l'une d'elles. Ne change rien si la place manque. */
  private layout(cars: Car[]): boolean {
    const others = this.cars.filter(c => !cars.includes(c)).map(c => this.point(c));
    for (let a = cars.length - 1; a >= 0; a--) {
      const spots: Spot[] = [];
      let ok = true;
      cars.forEach((_, i) => { const d = (a - i) * SPACING, [p, got] = this.moved(cars[a], d); if (got < Math.abs(d) - 1e-6) ok = false; spots.push(p); });
      if (!ok) continue;
      const pts = spots.map(p => this.point(p)), near = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.7;
      if (pts.some((p, i) => others.some(q => near(p, q)) || pts.some((q, j) => j > i && near(p, q)))) continue;
      cars.forEach((c, i) => Object.assign(c, spots[i]));
      return true;
    }
    return false;
  }
  /** Accroche le convoi que la tête de `c` touche, s'il est sur la même voie. */
  private couple(c: Convoy): boolean {
    const probe = this.moved(c.cars[0], 0)[0];
    for (let d = 0; d < SPACING; d += 0.06) {
      if (this.advance(probe, 0.06) < 0.059) return false;
      for (const o of this.convoys) {
        if (o === c) continue;
        const hit = o.cars.find(k => k.x === probe.x && k.y === probe.y && k.z === probe.z && Math.hypot(...this.point(k).map((v, i) => v - this.point(probe)[i])) < 0.07);
        if (!hit) continue;
        const flipped = hit.head !== probe.head;
        if (flipped) this.flip(o);
        if (o.cars[o.cars.length - 1] !== hit || !this.layout([...o.cars, ...c.cars])) { if (flipped) this.flip(o); return false; }
        const n = o.cars.length, m = c.cars.length;
        c.v = (c.v * m + o.v * n) / (n + m); c.cars = [...o.cars, ...c.cars];
        this.convoys.splice(this.convoys.indexOf(o), 1);
        return true;
      }
    }
    return false;
  }
  private coupleBothEnds(c: Convoy): boolean {
    let any = false;
    for (let i = 0; i < 2; i++) { while (this.couple(c)) any = true; this.flip(c); }
    return any;
  }

  /** Pose une voiture sur un rail, tournée comme le joueur. Elle s'accroche toute seule à un train tout proche. */
  place(kind: number, x: number, y: number, z: number, yaw: number): 'ok' | 'coupled' | 'full' {
    const shape = railAt(this.world, x, y, z);
    if (shape < 0) return 'full';
    const [a, b] = SHAPES[shape], dot = (e: End) => -Math.sin(yaw) * DX[e.d] - Math.cos(yaw) * DZ[e.d];
    const [head, tail] = dot(a) > dot(b) ? [a, b] : [b, a];
    const car: Car = { kind, x, y, z, head: head.d, tail: tail.d, s: railLength(shape) / 2, rev: false }, p = this.point(car);
    if (this.cars.some(c => { const q = this.point(c); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.7; })) return 'full';
    const c: Convoy = { cars: [car], v: 0 };
    this.convoys.push(c); this.note(car, true);
    if (this.coupleBothEnds(c)) return 'coupled';
    return 'ok';
  }
  /** Ajoute une voiture au bout du convoi, du côté de la voiture visée si possible. */
  append(kind: number, near: Car): boolean {
    const c = this.of(near);
    if (!c) return false;
    const front = c.cars.length > 1 && c.cars.indexOf(near) < c.cars.length / 2 && near.kind !== TRAIN;
    for (const atFront of [front, !front]) {
      const end = atFront ? c.cars[0] : c.cars[c.cars.length - 1], [spot, got] = this.moved(end, atFront ? SPACING : -SPACING);
      if (got < SPACING - 1e-6) continue;
      const car: Car = { ...spot, kind, rev: end.rev && end.kind === kind }, cars = atFront ? [car, ...c.cars] : [...c.cars, car];
      if (this.layout(cars)) { c.cars = cars; this.note(car, true); return true; }
    }
    return false;
  }
  /** Retire une voiture ; un convoi coupé en son milieu en forme deux. */
  remove(car: Car): void { if (this.has(car)) { this.detach(car); this.note(car, false); } }
  /** Pour l'annulation : une voiture posée se retire, une voiture retirée revient où elle était. */
  private note(car: Car, added: boolean): void {
    const out = () => this.detach(car), back = () => this.restore(car);
    this.world.history.also(added ? { undo: out, redo: back } : { undo: back, redo: out });
  }
  private restore(car: Car): void {
    if (this.has(car) || railAt(this.world, car.x, car.y, car.z) < 0) return;
    const p = this.point(car);
    // Un autre train a pris la place entre-temps.
    if (this.cars.some(c => { const q = this.point(c); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.7; })) return;
    const c: Convoy = { cars: [car], v: 0 };
    this.convoys.push(c); this.coupleBothEnds(c);
  }
  private detach(car: Car): void {
    const c = this.of(car);
    if (!c) return;
    const i = c.cars.indexOf(car), parts = [c.cars.slice(0, i), c.cars.slice(i + 1)].filter(p => p.length);
    this.convoys.splice(this.convoys.indexOf(c), 1, ...parts.map(cars => ({ cars, v: c.v })));
  }

  // ---- Simulation ----
  /** `drive` : -1 à 1 dans le sens de la locomotive, demandé par le passager de `rider`. */
  update(dt: number, rider: Car | null, drive: number, fast: boolean): void {
    for (const car of this.cars) if (this.loaded(car) && railAt(this.world, car.x, car.y, car.z) < 0) {
      const at = { x: car.x + 0.5, y: car.y, z: car.z + 0.5, yaw: 0, pitch: 0 };
      const h = this.world.history;
      h.within(h.culprit(car.x, car.y, car.z), () => this.remove(car)); this.on.lost(at, car.kind);
    }
    for (const c of [...this.convoys]) {
      if (!this.convoys.includes(c)) continue;
      if (!c.cars.every(k => this.loaded(k))) { c.v = 0; continue; }
      const loco = rider && c.cars.includes(rider) ? (rider.kind === TRAIN ? rider : c.cars.find(k => k.kind === TRAIN)) : undefined;
      let slope = 0;
      for (const k of c.cars) { const q = this.ends(k)!; slope += q.head.up ? -1 : q.tail.up ? 1 : 0; }
      const pull = (slope / c.cars.length) * 5, powered = c.cars.some(k => k.kind === TRAIN);
      if (loco && Math.abs(drive) > 0.1) {
        const want = drive * (loco.rev ? -1 : 1) * (fast ? 13 : 8), braking = want * c.v < 0;
        c.v += Math.max(-1, Math.min(1, (want - c.v) * 2)) * (braking ? 11 : 4.5) * dt;
      } else {
        // Sans conducteur, la locomotive serre les freins ; un wagon seul peut descendre une pente.
        if (!powered) c.v += pull * dt;
        const drag = (powered ? (loco ? 1.6 : 5) : 0.7) * dt;
        c.v = Math.abs(c.v) <= drag && (powered || !pull) ? 0 : c.v - Math.sign(c.v) * Math.min(Math.abs(c.v), drag);
        c.v = Math.max(-13, Math.min(13, c.v));
      }
      if (c.v) this.roll(c, c.v * dt);
    }
  }
  private roll(c: Convoy, ds: number): void {
    const back = ds < 0, want = Math.abs(ds), sign = back ? -1 : 1;
    const lead = back ? c.cars[c.cars.length - 1] : c.cars[0];
    const go = Math.max(0, Math.min(want, this.moved(lead, sign * (want + HALF))[1] - HALF));
    const next = c.cars.map(k => this.moved(k, sign * go));
    if (go < 1e-6 || next.some(([, got]) => got < go - 1e-6)) { this.stop(c); return; }
    c.cars.forEach((k, i) => { Object.assign(k, next[i][0]); this.rolled.set(k, (this.rolled.get(k) ?? 0) + sign * go * (k.rev ? -1 : 1)); });
    if (back) this.flip(c);
    if (this.couple(c)) this.on.coupled();
    if (back) this.flip(c);
    if (go < want - 1e-6) this.stop(c);
  }
  private stop(c: Convoy): void { if (Math.abs(c.v) > 1.5) this.on.bump(Math.abs(c.v)); c.v = 0; }

  // ---- Visée, sauvegarde ----
  /** Première voiture touchée par un rayon. */
  pick(o: Vec, d: Vec, max: number, skip: Car | null): { car: Car; t: number } | null {
    let best: { car: Car; t: number } | null = null;
    for (const car of this.cars) {
      if (car === skip || Math.hypot(car.x - o.x, car.y - o.y, car.z - o.z) > max + 2) continue;
      const p = this.pose(car), c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = o.x - p.x, z = o.z - p.z;
      const from = [x * c - z * s, o.y - p.y, x * s + z * c], dir = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
      const lo = [-0.43, 0, -0.62], hi = [0.43, 1.05, 0.62];
      let a = 0, b = max;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(dir[i]) < 1e-9) { if (from[i] < lo[i] || from[i] > hi[i]) b = -1; continue; }
        const t0 = (lo[i] - from[i]) / dir[i], t1 = (hi[i] - from[i]) / dir[i];
        a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1));
      }
      if (a <= b && (!best || a < best.t)) best = { car, t: a };
    }
    return best;
  }
  save(): SavedCar[][] { return this.convoys.map(c => c.cars.map(k => [k.kind, k.x, k.y, k.z, k.head, k.tail, Math.round(k.s * 1e4) / 1e4, k.rev ? 1 : 0])); }
  load(list: SavedCar[][]): void {
    this.convoys = list.map(cars => ({ v: 0, cars: cars.filter(k => isCar(k[0])).map(([kind, x, y, z, head, tail, s, rev]) => ({ kind, x, y, z, head, tail, s, rev: !!rev })) })).filter(c => c.cars.length);
  }
}
export { wrap as wrapAngle };
