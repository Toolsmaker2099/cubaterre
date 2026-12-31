import { DETECTOR, LIFT, IS_RAIL, IS_TURBO, TRAIN, WAGON } from './blocks';
import { DX, DZ, flipped, isJunction, isSlope, isSwitch, link, railAt, railLength, railPoint, routesOf, SHAPES, switchState, type End } from './rails';
import { chunkKey, type Vec, type World } from './world';

/** Position d'une voiture sur la voie. `head` et `tail` sont les côtés de la case vers l'avant et l'arrière du convoi. */
interface Spot { x: number; y: number; z: number; head: number; tail: number; s: number }
export interface Car extends Spot { id: number; /** Joueur qui l'a posée (parties à plusieurs). */ own: number; kind: number; /** Tournée dans l'autre sens que le convoi. */ rev: boolean }
export interface Pose3 { x: number; y: number; z: number; yaw: number; pitch: number }
export interface Convoy { id: number; cars: Car[]; v: number;
  /** À plusieurs : joueur dont l'appareil le fait rouler, et s'il est aux commandes. Distance parcourue. */
  by: number; drv: boolean; d: number;
  /** Convoi d'un autre joueur : ses dernières positions reçues, rejouées avec un léger retard. */
  path: Sample[];
  /** Lancé par un rail turbo : au-dessus de son allure normale, il ne ralentit que doucement. */ boost?: boolean }
export interface Sample { t: number; d: number; v: number; cars: Spot[] }
/** Ce que les trains doivent savoir d'une partie à plusieurs. `me` : 0 sans connexion. */
export interface Crew { me(): number; here(id: number): boolean; first(): boolean }
/** Case occupée par un convoi, et voie qu'il y suit. */
interface Lock { x: number; y: number; z: number; shape: number; c: Convoy }
const cell = (p: { x: number; y: number; z: number }) => `${p.x},${p.y},${p.z}`;
/** Aiguillage que le conducteur va prendre par l'entrée. */
export interface Ahead { x: number; y: number; z: number; id: number; /** La voie déviée part à droite. */ right: boolean; turned: boolean }
export type SavedCar = [kind: number, x: number, y: number, z: number, head: number, tail: number, s: number, rev: number];

/** Distance entre deux voitures, demi-longueur gardée libre en bout de voie, hauteur du dessus du rail. */
/** `REACH` : longueur du train devant et derrière le centre des voitures de bout ; plus petit que HALF, pour qu'un train arrêté devant une jonction la laisse libre. */
const REACH = 0.49;
const SPACING = 1.32, HALF = 0.5, TOP = 0.11, AXLE = 0.36;
/** Allures en blocs par seconde (normale, rapide, la plus haute en turbo) et freins. */
const CRUISE = 8, FAST = 13, TURBO_MAX = 24, BRAKE = 11;
/** Élan donné par un bloc de rail turbo, ajouté au carré de la vitesse : un seul se sent, une dizaine à la suite lance à fond. */
const KICK = 70, COAST = 1.6;
/** Plus long trajet fait d'un coup : jamais assez pour sauter par-dessus un autre train. */
const STRIDE = 0.5;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const newId = () => 1e6 + Math.floor(Math.random() * 2e9);
const spotOf = (p: Spot): Spot => ({ x: p.x, y: p.y, z: p.z, head: p.head, tail: p.tail, s: p.s });
export const isCar = (id: number) => id === TRAIN || id === WAGON;

/**
 * Trains : ils circulent d'une case de rail à la suivante, sans passer par les blocs.
 * Toutes les voitures d'un convoi avancent de la même distance le long de la voie, donc leur écart reste constant.
 */
export class Trains {
  convoys: Convoy[] = [];
  /** Partie à plusieurs, ou null : tous les trains sont alors à nous. */
  crew: Crew | null = null;
  /** Rails que le joueur vient d'enlever : la voiture posée dessus est à retirer, même si un autre joueur la faisait rouler. */
  private broken = new Set<string>();
  /** Distance parcourue par chaque voiture, pour les roues. */
  readonly rolled = new WeakMap<Car, number>();
  constructor(private world: World, private on: { lost(at: Pose3, kind: number): void; coupled(): void; bump(speed: number): void; /** Un train arrive sur un rail turbo. */ turbo(at: Pose3): void; /** Ce morceau du monde est-il affiché ? */ shown(cx: number, cz: number): boolean; /** Un train venu de l'autre branche a basculé l'aiguillage. */ switched(at: Vec): void; /** Un train est sur un rail détecteur. */ sensed(at: Vec): void }) {
    world.onEdit((e, before, origin) => { if (origin === 'local' && IS_RAIL[before] && !IS_RAIL[e.id]) this.broken.add(cell(e)); });
  }
  /** Cases sous les trains, refaites à chaque image : un aiguillage occupé est verrouillé. */
  private locks = new Map<string, Lock>();

  get cars(): Car[] { return this.convoys.flatMap(c => c.cars); }
  // ---- À plusieurs : chaque convoi roule sur l'appareil d'un seul joueur ----
  /** Ce convoi avance-t-il ici ? Si son joueur est parti, le plus ancien présent s'en occupe. */
  mine(c: Convoy): boolean { const w = this.crew; if (!w) return true; const me = w.me(); return !!me && (c.by === me || (!w.here(c.by) && w.first())); }
  /** Numéro de l'autre joueur aux commandes de ce convoi, ou 0. */
  driver(car: Car): number { const c = this.of(car); return c && this.driven(c) ? c.by : 0; }
  private driven(c: Convoy): boolean { const w = this.crew; return !!w && c.drv && c.by !== w.me() && w.here(c.by); }
  /** Prend le convoi en charge ici, là où on le voit. */
  private take(c: Convoy): void { c.by = this.crew?.me() ?? 0; c.drv = false; c.path = []; }
  /** Prend les commandes, si personne ne les tient. */
  claim(car: Car): void { const c = this.of(car); if (c && this.crew?.me() && !this.driven(c)) { this.take(c); c.drv = true; } }
  /** Lâche les commandes : quelqu'un d'autre à bord peut conduire. */
  release(): void { for (const c of this.convoys) if (this.mine(c)) c.drv = false; }
  private make(cars: Car[], v = 0): Convoy { return { id: newId(), cars, v, by: this.crew?.me() ?? 0, drv: false, d: 0, path: [] }; }
  /** Rejoue le trajet d'un convoi conduit ailleurs, en suivant la voie entre deux positions reçues. */
  private follow(c: Convoy, now: number): void {
    if (!c.path.length) { c.v = 0; return; }
    const t = now - 180, k = c.path.findIndex(s => s.t > t), last = c.path[c.path.length - 1], a = k > 0 ? c.path[k - 1] : k < 0 ? last : c.path[0], b = k > 0 ? c.path[k] : a;
    const d = a.d + (b.d - a.d) * (b === a ? 0 : (t - a.t) / (b.t - a.t)), step = d - c.d;
    c.cars.forEach((car, i) => {
      Object.assign(car, d === a.d ? a.cars[i] : this.moved(a.cars[i], d - a.d)[0]);
      this.rolled.set(car, (this.rolled.get(car) ?? 0) + step * (car.rev ? -1 : 1));
    });
    c.d = d; c.v = k < 0 && t - last.t > 300 ? 0 : b.v;
  }
  /** Reçoit la position d'un convoi conduit ailleurs. `same` : mêmes voitures, dans le même ordre. */
  hear(c: Convoy, s: Sample, same: boolean): void {
    if (!same) { c.path = [s]; c.d = s.d; c.cars.forEach((k, i) => Object.assign(k, s.cars[i])); return; }
    const last = c.path[c.path.length - 1];
    if (!last) c.path.push({ t: s.t - 125, d: c.d, v: 0, cars: c.cars.map(spotOf) }); else if (s.t - last.t > 250) c.path.push({ ...last, t: s.t - 125 });
    c.path.push(s);
    while (c.path.length > 12) c.path.shift();
  }

  private of(car: Car): Convoy | undefined { return this.convoys.find(c => c.cars.includes(car)); }
  has(car: Car): boolean { return !!this.of(car); }
  speed(car: Car): number { return this.of(car)?.v ?? 0; }
  pulled(car: Car): boolean { return !!this.of(car)?.cars.some(c => c.kind === TRAIN); }

  // ---- Déplacement sur la voie ----
  private ends(p: Spot): { shape: number; tail: End; head: End } | null {
    const routes = routesOf(this.world.get(p.x, p.y, p.z));
    if (!routes.length) return null;
    // Sur une jonction, la voiture reste sur la voie par laquelle elle est entrée.
    let shape = routes[0];
    if (routes.length > 1) {
      const has = (s: number, d: number) => SHAPES[s].some(q => q.d === d);
      shape = routes.find(s => has(s, p.head) && has(s, p.tail)) ?? routes.find(s => has(s, p.head) || has(s, p.tail)) ?? shape;
    }
    const [a, b] = SHAPES[shape];
    // Si le rail a changé de forme sous la voiture, on garde le côté qui existe encore.
    const ahead = b.d === p.head || (a.d !== p.head && a.d === p.tail);
    return ahead ? { shape, tail: a, head: b } : { shape, tail: b, head: a };
  }
  /**
   * Avance (ou recule) de `ds`. Renvoie la distance réellement parcourue.
   * `by` : convoi qui avance, arrêté devant une jonction où un autre passe en travers. `enter` : appelé dans chaque nouvelle case, renvoie vrai pour arrêter.
   * `meter` : additionne la distance parcourue sur des rails turbo.
   */
  private advance(p: Spot, ds: number, by?: Convoy, enter?: (p: Spot) => boolean | void, meter?: { turbo: number }): number {
    let left = Math.abs(ds), done = 0;
    const fwd = ds > 0;
    for (let guard = 0; guard < 64; guard++) {
      const q = this.ends(p);
      if (!q) return done;
      const len = railLength(q.shape);
      p.head = q.head.d; p.tail = q.tail.d; p.s = Math.min(len, Math.max(0, p.s));
      const room = fwd ? len - p.s : p.s, go = Math.min(room, left);
      p.s += fwd ? go : -go; left -= go; done += go;
      if (meter && IS_TURBO[this.world.get(p.x, p.y, p.z)]) meter.turbo += go;
      if (left <= 1e-9) return done;
      const n = link(this.world, p.x, p.y, p.z, fwd ? q.head : q.tail);
      // Il faut deux blocs de haut pour passer.
      if (!n || this.world.solid(n.x, n.y + 1, n.z) || (isSlope(n.shape) && this.world.solid(n.x, n.y + 2, n.z))) return done;
      if (by && this.crossed(n, n.shape, by)) return done;
      const into = SHAPES[n.shape][n.end].d, out = SHAPES[n.shape][1 - n.end].d;
      p.x = n.x; p.y = n.y; p.z = n.z;
      p.head = fwd ? out : into; p.tail = fwd ? into : out; p.s = fwd ? 0 : railLength(n.shape);
      if (enter?.(p)) return done;
    }
    return done;
  }
  private point(p: Spot): [number, number, number] {
    const q = this.ends(p);
    if (!q) return [p.x + 0.5, p.y + TOP, p.z + 0.5];
    const [x, y, z] = railPoint(q.tail, q.head, Math.min(1, Math.max(0, p.s / railLength(q.shape))));
    return [p.x + x, p.y + y + TOP, p.z + z];
  }
  private moved(p: Spot, ds: number, by?: Convoy, enter?: (p: Spot) => boolean | void, meter?: { turbo: number }): [Spot, number] { const c = spotOf(p); return [c, this.advance(c, ds, by, enter, meter)]; }

  // ---- Aiguillages et croisements ----
  /** Un autre convoi occupe cette jonction sur l'autre voie. */
  private crossed(at: { x: number; y: number; z: number }, shape: number, ...mine: Convoy[]): boolean {
    const l = this.locks.get(cell(at));
    return !!l && !mine.includes(l.c) && l.shape !== shape && isJunction(this.world.get(at.x, at.y, at.z));
  }
  /** Un train est sur cette case, même entre deux voitures. */
  busy(x: number, y: number, z: number): boolean { return this.locks.has(cell({ x, y, z })); }
  /** Met l'aiguillage sur la voie que suit un train. */
  private align(x: number, y: number, z: number, shape: number): void {
    const id = this.world.get(x, y, z), routes = routesOf(id);
    if (isSwitch(id) && routes[1] === shape && this.world.apply({ x, y, z, id: flipped(id) })) this.on.switched({ x, y, z });
  }
  /** Note les cases sous le convoi, et y met les aiguillages dans le bon sens. */
  private occupy(c: Convoy): void {
    for (const [k, l] of this.locks) if (l.c === c) this.locks.delete(k);
    const seen: Omit<Lock, 'c'>[] = [], note = (list: Omit<Lock, 'c'>[]) => (p: Spot) => { const q = this.ends(p); if (q) list.push({ x: p.x, y: p.y, z: p.z, shape: q.shape }); };
    c.cars.forEach(note(seen));
    this.moved(c.cars[0], REACH, undefined, note(seen)); this.moved(c.cars[c.cars.length - 1], -REACH, undefined, note(seen));
    for (let i = 1; i < c.cars.length; i++) {
      let between: Omit<Lock, 'c'>[] = [];
      const at = this.point(this.moved(c.cars[i], SPACING, undefined, note(between))[0]), front = this.point(c.cars[i - 1]);
      // L'aiguillage a bougé sous le train : on retrouve la voie en partant de l'autre voiture.
      if (Math.hypot(at[0] - front[0], at[1] - front[1], at[2] - front[2]) > 0.1) { between = []; this.moved(c.cars[i - 1], -SPACING, undefined, note(between)); }
      seen.push(...between);
    }
    if (this.mine(c)) for (const s of seen) { const id = this.world.get(s.x, s.y, s.z); if (id >= DETECTOR && id < LIFT) this.on.sensed(s); }
    for (const s of seen) if (!this.locks.has(cell(s))) { this.locks.set(cell(s), { ...s, c }); if (this.mine(c)) this.align(s.x, s.y, s.z, s.shape); }
  }
  private occupyAll(): void { this.locks.clear(); for (const c of this.convoys) if (c.cars.every(k => this.loaded(k))) this.occupy(c); }
  /** Prochain aiguillage que le train de `rider` abordera par l'entrée et qui peut encore changer. */
  ahead(rider: Car): Ahead | null {
    const c = this.of(rider), loco = rider.kind === TRAIN ? rider : c?.cars.find(k => k.kind === TRAIN);
    if (!c || (!loco && Math.abs(c.v) < 0.2)) return null;
    const fwd = Math.abs(c.v) > 0.2 ? c.v > 0 : !loco!.rev;
    let found: Ahead | null = null;
    this.moved(fwd ? c.cars[0] : c.cars[c.cars.length - 1], (fwd ? 1 : -1) * Math.max(12, Math.abs(c.v) * 2.5), undefined, p => {
      const id = this.world.get(p.x, p.y, p.z);
      if (!isSwitch(id) || switchState(id).trunk !== (fwd ? p.tail : p.head)) return false;
      const lock = this.locks.get(cell(p));
      if (lock) return lock.c !== c;
      const { right, turned } = switchState(id);
      found = { x: p.x, y: p.y, z: p.z, id, right, turned };
      return true;
    });
    return found;
  }
  /** Points le long de la voie choisie, de l'approche de l'aiguillage jusqu'après lui. */
  route(x: number, y: number, z: number): [number, number, number][] {
    const id = this.world.get(x, y, z), { trunk, side, turned } = switchState(id), from: Spot = { x, y, z, head: turned ? side : trunk ^ 1, tail: trunk, s: 0 };
    return Array.from({ length: 25 }, (_, i) => this.point(this.moved(from, -1 + i * 0.14)[0]));
  }

  /** Place et orientation à l'écran, à partir des deux essieux. L'avant d'une voiture est vers -z. */
  pose(car: Car): Pose3 {
    const f = this.point(this.moved(car, AXLE)[0]), r = this.point(this.moved(car, -AXLE)[0]);
    const k = car.rev ? -1 : 1, dx = (f[0] - r[0]) * k, dy = (f[1] - r[1]) * k, dz = (f[2] - r[2]) * k;
    return { x: (f[0] + r[0]) / 2, y: (f[1] + r[1]) / 2, z: (f[2] + r[2]) / 2, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }
  /** Direction dans laquelle le convoi de cette voiture avance, au sol. */
  heading(car: Car): { x: number; z: number } {
    const p = this.pose(car), k = (car.rev ? -1 : 1) * Math.sign(this.speed(car));
    return { x: -Math.sin(p.yaw) * k, z: -Math.cos(p.yaw) * k };
  }
  loaded(car: Spot): boolean { return this.world.chunks.has(chunkKey(car.x >> 4, car.z >> 4)); }

  // ---- Convois ----
  private flip(c: Convoy): void {
    c.cars.reverse(); c.v = -c.v;
    for (const k of c.cars) { const q = this.ends(k); if (q) k.s = railLength(q.shape) - k.s; [k.head, k.tail] = [k.tail, k.head]; k.rev = !k.rev; }
  }
  /** Répartit les voitures à intervalle régulier autour de l'une d'elles. Ne change rien si la place manque. */
  private layout(cars: Car[]): boolean {
    const others = this.cars.filter(c => !cars.includes(c)).map(c => this.point(c)), mine = this.convoys.filter(c => c.cars.some(k => cars.includes(k)));
    for (let a = cars.length - 1; a >= 0; a--) {
      const spots: Spot[] = [];
      let ok = true;
      cars.forEach((_, i) => { const d = (a - i) * SPACING, [p, got] = this.moved(cars[a], d); if (got < Math.abs(d) - 1e-6) ok = false; spots.push(p); });
      if (!ok || spots.some(p => { const q = this.ends(p); return q && this.crossed(p, q.shape, ...mine); })) continue;
      const pts = spots.map(p => this.point(p)), near = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.7;
      if (pts.some((p, i) => others.some(q => near(p, q)) || pts.some((q, j) => j > i && near(p, q)))) continue;
      cars.forEach((c, i) => Object.assign(c, spots[i]));
      return true;
    }
    return false;
  }
  /** Accroche le convoi que la tête de `c` touche, s'il est sur la même voie. */
  private couple(c: Convoy): boolean {
    const probe = this.moved(c.cars[0], 0)[0], way: Lock[] = [];
    for (let d = 0; d < SPACING; d += 0.06) {
      if (this.advance(probe, 0.06, c, p => { const q = this.ends(p); if (q) way.push({ x: p.x, y: p.y, z: p.z, shape: q.shape, c }); }) < 0.059) return false;
      for (const o of this.convoys) {
        if (o === c || this.driven(o)) continue;
        const hit = o.cars.find(k => k.x === probe.x && k.y === probe.y && k.z === probe.z && Math.hypot(...this.point(k).map((v, i) => v - this.point(probe)[i])) < 0.07);
        if (!hit) continue;
        // Les deux trains se touchent par-dessus un aiguillage : il doit suivre cette voie.
        for (const l of way) this.align(l.x, l.y, l.z, l.shape);
        const flipped = hit.head !== probe.head;
        if (flipped) this.flip(o);
        if (o.cars[o.cars.length - 1] !== hit || !this.layout([...o.cars, ...c.cars])) { if (flipped) this.flip(o); return false; }
        this.take(o);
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
    const routes = routesOf(this.world.get(x, y, z)), dot = (e: End) => -Math.sin(yaw) * DX[e.d] - Math.cos(yaw) * DZ[e.d];
    if (!routes.length) return 'full';
    // Sur un croisement, la voie dans laquelle le joueur regarde ; sur un aiguillage, celle qui est choisie.
    const shape = isSwitch(this.world.get(x, y, z)) ? routes[0] : [...routes].sort((p, q) => Math.max(...SHAPES[q].map(dot)) - Math.max(...SHAPES[p].map(dot)))[0];
    if (this.crossed({ x, y, z }, shape)) return 'full';
    const [a, b] = SHAPES[shape];
    const [head, tail] = dot(a) > dot(b) ? [a, b] : [b, a];
    const car: Car = { id: newId(), own: this.crew?.me() ?? 0, kind, x, y, z, head: head.d, tail: tail.d, s: railLength(shape) / 2, rev: false }, p = this.point(car);
    if (this.cars.some(c => { const q = this.point(c); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.7; })) return 'full';
    const c = this.make([car]);
    this.convoys.push(c); this.note(car, true);
    const coupled = this.coupleBothEnds(c);
    this.occupyAll();
    return coupled ? 'coupled' : 'ok';
  }
  /** Ajoute une voiture au bout du convoi, du côté de la voiture visée si possible. */
  append(kind: number, near: Car): boolean {
    const c = this.of(near);
    if (!c) return false;
    const front = c.cars.length > 1 && c.cars.indexOf(near) < c.cars.length / 2 && near.kind !== TRAIN;
    for (const atFront of [front, !front]) {
      const end = atFront ? c.cars[0] : c.cars[c.cars.length - 1], [spot, got] = this.moved(end, atFront ? SPACING : -SPACING);
      if (got < SPACING - 1e-6) continue;
      const car: Car = { ...spot, id: newId(), own: this.crew?.me() ?? 0, kind, rev: end.rev && end.kind === kind }, cars = atFront ? [car, ...c.cars] : [...c.cars, car];
      if (this.layout(cars)) { const drv = c.drv; this.take(c); c.drv = drv; c.cars = cars; this.note(car, true); this.occupyAll(); return true; }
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
    const c = this.make([car]);
    this.convoys.push(c); this.coupleBothEnds(c);
  }
  private detach(car: Car): void {
    const c = this.of(car);
    if (!c || this.driven(c)) return;
    const i = c.cars.indexOf(car), parts = [c.cars.slice(0, i), c.cars.slice(i + 1)].filter(p => p.length);
    this.convoys.splice(this.convoys.indexOf(c), 1, ...parts.map(cars => this.make(cars, c.v)));
    this.occupyAll();
  }

  // ---- Simulation ----
  /** `drive` : -1 à 1 dans le sens de la locomotive, demandé par le passager de `rider`. */
  update(dt: number, rider: Car | null, drive: number, fast: boolean): void {
    const now = performance.now();
    for (const c of this.convoys) {
      if (!this.mine(c)) { this.follow(c, now); continue; }
      if (c.path.length) { c.path[c.path.length - 1].cars.forEach((s, i) => Object.assign(c.cars[i], s)); c.path = []; }
      if (!this.crew) continue;
      // Dans la locomotive, on tient les commandes ; dans un wagon, dès qu'on les touche.
      const on = !!rider && c.cars.includes(rider);
      if (!on) c.drv = false; else if (rider.kind === TRAIN || Math.abs(drive) > 0.1) c.drv = true;
    }
    for (const car of this.cars) if (this.loaded(car) && railAt(this.world, car.x, car.y, car.z) < 0 && (this.broken.has(cell(car)) || this.mine(this.of(car)!)) && !this.driver(car)) {
      const at = { x: car.x + 0.5, y: car.y, z: car.z + 0.5, yaw: 0, pitch: 0 };
      const h = this.world.history;
      h.within(h.culprit(car.x, car.y, car.z), () => this.remove(car)); this.on.lost(at, car.kind);
    }
    this.broken.clear();
    this.occupyAll();
    for (const c of [...this.convoys]) {
      if (!this.convoys.includes(c) || !this.mine(c)) continue;
      if (!c.cars.every(k => this.loaded(k))) { c.v = 0; continue; }
      const loco = rider && c.cars.includes(rider) ? (rider.kind === TRAIN ? rider : c.cars.find(k => k.kind === TRAIN)) : undefined;
      let slope = 0;
      for (const k of c.cars) { const q = this.ends(k)!; slope += q.head.up ? -1 : q.tail.up ? 1 : 0; }
      const pull = (slope / c.cars.length) * 5, powered = c.cars.some(k => k.kind === TRAIN);
      if (loco && Math.abs(drive) > 0.1) {
        const want = drive * (loco.rev ? -1 : 1) * (fast ? FAST : CRUISE), braking = want * c.v < 0;
        if (braking || Math.abs(c.v) <= Math.abs(want)) c.boost = false;
        // Après un rail turbo, l'élan se perd doucement.
        if (c.boost) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v) - Math.abs(want), COAST * dt);
        else c.v += Math.max(-1, Math.min(1, (want - c.v) * 2)) * (braking ? BRAKE : 4.5) * dt;
      } else {
        // Sans conducteur, la locomotive serre les freins ; un wagon seul peut descendre une pente.
        const top = Math.max(FAST, Math.abs(c.v));
        if (!powered) c.v += pull * dt;
        const drag = (powered ? (loco ? COAST : 5) : 0.7) * dt;
        c.v = Math.abs(c.v) <= drag && (powered || !pull) ? 0 : c.v - Math.sign(c.v) * Math.min(Math.abs(c.v), drag);
        c.v = Math.max(-top, Math.min(top, c.v));
      }
      if (c.v) this.lookOut(c, !!loco);
      const way = c.v * dt, n = Math.ceil(Math.abs(way) / STRIDE), meter = { turbo: 0 };
      for (let i = 0; i < n && c.v && this.convoys.includes(c); i++) this.roll(c, way / n, meter);
      // Le turbo pousse dans le sens de la marche. Il n'agit ni contre les freins, ni sur une locomotive que personne ne conduit.
      const held = loco ? drive * (loco.rev ? -1 : 1) * c.v < 0 && Math.abs(drive) > 0.1 : powered;
      if (!meter.turbo || held || !c.v) { if (!meter.turbo) this.onTurbo.delete(c); continue; }
      if (!this.onTurbo.has(c)) { this.onTurbo.add(c); this.on.turbo(this.pose(c.v > 0 ? c.cars[0] : c.cars[c.cars.length - 1])); }
      if (Math.abs(c.v) < TURBO_MAX) c.v = Math.sign(c.v) * Math.min(TURBO_MAX, Math.sqrt(c.v * c.v + KICK * meter.turbo));
      c.boost = true;
    }
  }
  /** Convois dont la tête est sur un rail turbo. */
  private onTurbo = new WeakSet<Convoy>();
  /** Ralentit à temps si la voie continue là où le monde n'est pas encore chargé, ou pas encore affiché devant le joueur. */
  private lookOut(c: Convoy, ridden: boolean): void {
    const fwd = c.v > 0, v = Math.abs(c.v), from = fwd ? c.cars[0] : c.cars[c.cars.length - 1];
    const missing = (x: number, z: number) => !this.world.chunks.has(chunkKey(x >> 4, z >> 4)) || (ridden && !this.on.shown(x >> 4, z >> 4));
    let hidden = false;
    // On s'arrête à la première case du morceau qui manque.
    const [end, got] = this.moved(from, (fwd ? 1 : -1) * ((v * v) / (2 * BRAKE) + 3), undefined, p => (hidden = missing(p.x, p.z)));
    if (!hidden) { const d = fwd ? end.head : end.tail; hidden = missing(end.x + DX[d], end.z + DZ[d]); }
    if (hidden) c.v = Math.sign(c.v) * Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, got - 1)));
  }
  private roll(c: Convoy, ds: number, meter?: { turbo: number }): void {
    const back = ds < 0, want = Math.abs(ds), sign = back ? -1 : 1;
    const lead = back ? c.cars[c.cars.length - 1] : c.cars[0];
    if (this.crew && this.facing(lead, sign)) { this.stop(c); return; }
    const go = Math.max(0, Math.min(want, this.moved(lead, sign * (want + HALF), c)[1] - HALF));
    const next = c.cars.map(k => this.moved(k, sign * go, undefined, undefined, k === lead ? meter : undefined));
    if (go < 1e-6 || next.some(([, got]) => got < go - 1e-6)) { this.stop(c); return; }
    c.d += sign * go;
    c.cars.forEach((k, i) => { Object.assign(k, next[i][0]); this.rolled.set(k, (this.rolled.get(k) ?? 0) + sign * go * (k.rev ? -1 : 1)); });
    if (back) this.flip(c);
    const joined = this.couple(c);
    if (joined) this.on.coupled();
    if (back) this.flip(c);
    if (joined) this.occupyAll(); else this.occupy(c);
    if (go < want - 1e-6) this.stop(c);
  }
  /** Un train conduit par un autre joueur est juste devant : on s'arrête, sans s'accrocher à lui. */
  private facing(lead: Spot, sign: number): boolean {
    const cars = this.convoys.filter(o => this.driven(o)).flatMap(o => o.cars).filter(k => Math.abs(k.x - lead.x) + Math.abs(k.z - lead.z) < 5);
    if (!cars.length) return false;
    for (let i = 1; i <= 7; i++) {
      const p = this.moved(lead, sign * i * 0.2)[0], at = this.point(p);
      if (cars.some(k => k.x === p.x && k.y === p.y && k.z === p.z && Math.hypot(...this.point(k).map((v, j) => v - at[j])) < 0.25)) return true;
    }
    return false;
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
    this.convoys = list.map(cars => this.make(cars.filter(k => isCar(k[0])).map(([kind, x, y, z, head, tail, s, rev]) => ({ id: newId(), own: 0, kind, x, y, z, head, tail, s, rev: !!rev })))).filter(c => c.cars.length);
  }
}
export { wrap as wrapAngle };
