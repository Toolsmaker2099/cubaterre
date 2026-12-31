import { AND, BARRIER, BELL, BRIDGE, BOMBS, IS_ACTIVE, IS_SOURCE, LIFT, TIMER } from './blocks';
import type { Step } from './history';
import { anchor, delayOf, isBarrier, isBell, isBridge, isButton, isDetector, isLever, isLift, isLogic, isPlate, isTarget, isTimer, lifts, liftTop, move, platform, shaft, switchedOn } from './machines';
import { WIRED } from './objects';
import { isSwitch } from './rails';
import { CS } from './terrain';
import { chunkKey, type Vec, type World } from './world';

/** Longueur d'un câble, en blocs, et nombre de caractères que le serveur accepte pour les câbles d'une commande. */
export const REACH = 64, ROOM = 200;
/** Durées en secondes : bouton enfoncé, sonnerie, plaque et détecteur après le dernier passage. */
const PRESS = 3, RING = 1.2, STEP_OFF = 0.35, PASSED = 2;
/** L'appareil d'un autre joueur s'occupe normalement de ce qu'il a déclenché : on attend un peu plus avant de le faire à sa place. */
const GRACE = 3;
/** Une demi-case d'ascenseur toutes les… */
const LIFT_PACE = 0.22;

const key = (p: Vec) => `${p.x},${p.y},${p.z}`;
export type Wires = { from: Vec; to: Vec[] };
export interface CircuitHooks {
  /** Un joueur, d'ici ou d'ailleurs, est-il sur cette case ? */
  stands(p: Vec): boolean;
  /** Un joueur a-t-il la tête au-dessus de cette hauteur et les pieds en dessous, dans cette colonne ? */
  under(x: number, z: number, y: number): boolean;
  /** Un train est-il sur ce rail ? */
  busy(p: Vec): boolean;
  light(p: Vec): void;
  /** Une plateforme vient d'arriver à cette hauteur. */
  carried(x: number, z: number, top: number): void;
  /** Un objet a bougé tout seul : le joueur est peut-être dedans. */
  moved(): void;
  noise(what: 'bell' | 'heavy' | 'click', p: Vec): void;
}
interface Live { p: Vec; t: number; mine: boolean; step: Step | null }
interface Due { at: number; key: string; p: Vec; on: boolean; step: Step | null }
interface Trip { a: Vec; goal: number; wait: number; stuck: number; step: Step | null }

/**
 * Ce qui relie les commandes aux objets. Les câbles d'une commande sont rangés avec les textes des panneaux, en positions relatives.
 * À plusieurs, celui qui actionne la commande calcule toutes ses suites, et les autres reçoivent les blocs : seul un changement « local » se propage.
 */
export class Circuit {
  private wires: Map<string, Wires> | null = null;
  /** Ce qui doit revenir tout seul à l'arrêt, et les minuteries. */
  private live = new Map<string, Live>();
  private due: Due[] = [];
  private trips = new Map<string, Trip>();
  private clock = 0;
  private sweep = 0;
  /** Numéro qui change quand l'affichage des câbles est à refaire. */
  version = 0;

  constructor(private world: World, private on: CircuitHooks) {
    world.onWrite(() => { this.wires = null; this.version++; });
    world.onLoad(c => {
      // Une partie quittée en plein mouvement : on surveille ce qui était enfoncé.
      world.edits.get(chunkKey(c.cx, c.cz))?.forEach((id, i) => { if (isTimer(id) || this.brief(id)) this.watch({ x: c.cx * CS + (i % CS), y: Math.floor(i / (CS * CS)), z: c.cz * CS + (Math.floor(i / CS) % CS) }, false); });
    });
    world.onEdit((e, before, origin) => {
      const p = { x: e.x, y: e.y, z: e.z }, id = e.id, source = IS_SOURCE[before] || IS_SOURCE[id], was = IS_ACTIVE[before] === 1, now = IS_ACTIVE[id] === 1;
      if (isTimer(id) || this.brief(id)) this.watch(p, origin === 'local'); else this.live.delete(key(p));
      if (isLift(id) && id > LIFT) on.carried(p.x, p.z, p.y + liftTop(id));
      if (origin === 'remote' && isLift(id)) for (const t of this.trips.values()) if (Math.abs(t.a.x - p.x) + Math.abs(t.a.z - p.z) < 6) t.wait = 0.6 + Math.random();
      if (!world.history.replaying) {
        if (id === BELL + 1 && before === BELL) on.noise('bell', p);
        else if (id === before) return;
        else if ((isBridge(id) && isBridge(before) && id < BRIDGE + 8) || (isBarrier(id) && isBarrier(before) && id < BARRIER + 8)) on.noise('heavy', p);
        else if ((isButton(id) || isPlate(id) || isLever(id)) && was !== now && IS_SOURCE[before]) on.noise('click', p);
      }
      if (!source) return;
      this.version++;
      // Les câbles d'une commande cassée sont déjà effacés : on se sert de la liste d'avant.
      const list = this.links(), old = list.get(key(p));
      if (!IS_SOURCE[id]) this.wires = null;
      if (origin === 'local' && !world.history.replaying && was !== now && old) for (const t of old.to) this.drive(this.real(t), p, IS_SOURCE[before] ? before : id, now);
    });
  }
  /** Revient tout seul à l'arrêt. */
  private brief(id: number): boolean { return id === BELL + 1 || (IS_ACTIVE[id] === 1 && (isButton(id) || isPlate(id) || isDetector(id))); }
  private watch(p: Vec, mine: boolean): void { this.live.set(key(p), { p, t: 0, mine, step: this.world.history.step }); }

  // ---- Câbles ----
  /** Tous les câbles du monde. */
  links(): Map<string, Wires> {
    if (this.wires) return this.wires;
    this.wires = new Map();
    for (const [x, y, z, text] of this.world.signs.values()) {
      if (text[0] !== WIRED) continue;
      this.wires.set(`${x},${y},${z}`, { from: { x, y, z }, to: text.slice(1).split(';').filter(Boolean).map(s => { const [a, b, c] = s.split(',').map(Number); return { x: x + a, y: y + b, z: z + c }; }) });
    }
    return this.wires;
  }
  /** Case qui représente l'objet relié ; ses morceaux du monde sont chargés au besoin. */
  private real(p: Vec): Vec {
    const w = this.world;
    for (const a of [-9, 0, 9]) for (const b of [-9, 0, 9]) w.ensure((p.x + a) >> 4, (p.z + b) >> 4);
    return anchor(w, p);
  }
  private save(from: Vec, to: Vec[]): boolean {
    const text = to.length ? WIRED + to.map(t => `${t.x - from.x},${t.y - from.y},${t.z - from.z};`).join('') : '';
    if (text.length > ROOM) return false;
    this.world.write(from.x, from.y, from.z, text);
    return true;
  }
  /** Relie une commande à un objet, ou enlève le câble s'il y est déjà. */
  connect(from: Vec, target: Vec): 'on' | 'off' | 'far' | 'full' | 'no' {
    const w = this.world, a = this.real(target), id = w.get(a.x, a.y, a.z), k = key(a);
    if (!isTarget(id) || !IS_SOURCE[w.get(from.x, from.y, from.z)] || key(from) === k) return 'no';
    if (Math.max(Math.abs(a.x - from.x), Math.abs(a.y - from.y), Math.abs(a.z - from.z)) > REACH) return 'far';
    // On oublie au passage les objets qui n'existent plus.
    const old = (this.links().get(key(from))?.to ?? []).filter(t => isTarget(w.peek(t.x, t.y, t.z))), kept = old.filter(t => key(this.real(t)) !== k), linked = kept.length < old.length;
    if (!this.save(from, linked ? kept : [...kept, a])) return 'full';
    this.drive(a, from, 0, IS_ACTIVE[w.get(from.x, from.y, from.z)] === 1, true);
    return linked ? 'off' : 'on';
  }
  /** Y a-t-il encore quelque chose à commander ici ? */
  linked(t: Vec): boolean { return isTarget(this.world.peek(t.x, t.y, t.z)); }
  /** Commandes reliées à cet objet. */
  sources(a: Vec): Vec[] {
    const k = key(a), lift = isLift(this.world.peek(a.x, a.y, a.z)), out: Vec[] = [];
    for (const { from, to } of this.links().values()) if (to.some(t => key(t) === k || (lift && t.x === a.x && t.z === a.z && key(anchor(this.world, t)) === k))) out.push(from);
    return out;
  }
  /** Enlève tous les câbles d'un objet ou d'une commande, parmi ceux que le joueur a le droit de changer. Renvoie leur nombre. */
  cut(p: Vec, may: (from: Vec) => boolean): number {
    const a = this.real(p), k = key(a), all = [...this.links().values()];
    let n = 0;
    for (const { from, to } of all) {
      const kept = key(from) === key(p) ? [] : to.filter(t => key(this.real(t)) !== k);
      if (kept.length === to.length || !may(from)) continue;
      n += to.length - kept.length; this.save(from, kept);
    }
    if (n && isLogic(this.world.get(a.x, a.y, a.z))) this.drive(a, a, 0, false, true);
    return n;
  }

  // ---- Signal ----
  private wants(a: Vec, id: number): boolean {
    const list = this.sources(a), on = (s: Vec) => IS_ACTIVE[this.world.peek(s.x, s.y, s.z)] === 1;
    return id === AND || id === AND + 1 ? list.length > 0 && list.every(on) : list.some(on);
  }
  /** Une commande vient de changer : l'objet relié suit. `quiet` : un câble vient d'être posé, rien n'explose ni ne démarre. */
  private drive(a: Vec, from: Vec, kind: number, rising: boolean, quiet = false): void {
    const w = this.world, id = w.get(a.x, a.y, a.z);
    if (!isTarget(id)) return;
    if (id in BOMBS) { if (rising && !quiet) this.on.light(a); return; }
    if (isLift(id)) {
      if (quiet) return;
      // Un bouton appelle la plateforme à son étage ; un levier ou un bloc logique la fait monter, puis descendre.
      if (kind && !isLever(kind) && !isLogic(kind)) { if (rising) this.call(a, this.floorOf(from)); } else this.lift(a, this.wants(a, id) ? Infinity : 0);
      return;
    }
    const want = this.wants(a, id);
    if (isTimer(id)) { this.delay(a, id, want); return; }
    if (isSwitch(id) && this.on.busy(a)) { this.due = this.due.filter(d => d.key !== key(a)); this.due.push({ at: this.clock + 0.4, key: key(a), p: a, on: want, step: w.history.step }); return; }
    this.put(a, want);
  }
  private put(a: Vec, on: boolean): void {
    let any = false;
    for (const b of move(this.world, a, on)) any = this.world.apply(b) || any;
    if (any) this.on.moved();
  }
  /** La minuterie recopie sa commande avec un retard. */
  private delay(a: Vec, id: number, want: boolean): void {
    const k = key(a), last = this.due.filter(d => d.key === k).at(-1);
    if ((last ? last.on : IS_ACTIVE[id] === 1) !== want) this.due.push({ at: this.clock + delayOf(id), key: k, p: a, on: want, step: this.world.history.step });
  }

  // ---- Ascenseur ----
  /** Hauteur du sol devant une commande posée au mur ou par terre. */
  private floorOf(p: Vec): number { for (let k = 0; k < 3; k++) if (this.world.solid(p.x, p.y - 1 - k, p.z)) return p.y - k; return p.y; }
  /** Fait venir la plateforme à cet étage ; si elle y est déjà, elle part à l'autre bout. */
  private call(a: Vec, floor: number): void {
    const { low, top } = shaft(this.world, a), at = platform(this.world, { ...a, y: low }, top), goal = (Math.max(low, Math.min(top, floor)) - low) * 2;
    this.lift(a, at === goal ? (at > top - low ? 0 : Infinity) : goal);
  }
  /** `goal` : en demi-blocs depuis le bas ; Infinity : tout en haut. */
  private lift(a: Vec, goal: number): void {
    const { low, top } = shaft(this.world, a);
    // Il faut deux blocs libres pour se tenir debout en haut.
    let max = top;
    while (max > low && [1, 2].some(k => this.world.solid(a.x, max + k, a.z) && !isLift(this.world.get(a.x, max + k, a.z)))) max--;
    this.trips.set(`${a.x},${a.z},${low}`, { a: { ...a, y: low }, goal: Math.min(goal, (max - low) * 2), wait: 0, stuck: 0, step: this.world.history.step });
  }
  private ride(k: string, t: Trip): void {
    const w = this.world;
    this.real(t.a);
    if (!isLift(w.get(t.a.x, t.a.y, t.a.z))) { this.trips.delete(k); return; }
    const { low, top } = shaft(w, t.a), cages = lifts(w, { ...t.a, y: low }), at = platform(w, { ...t.a, y: low }, top), goal = Math.min(t.goal, (top - low) * 2);
    if (at === goal) { this.trips.delete(k); return; }
    const next = at < 0 ? 0 : at + Math.sign(goal - at);
    // Quelqu'un est dessous : on attend qu'il s'en aille.
    if (next < at && cages.some(c => this.on.under(c.x, c.z, low + next / 2))) { t.wait = 0.5; if (++t.stuck > 20) this.trips.delete(k); return; }
    // Les anciennes cases d'abord : sinon la place de la nouvelle serait encore prise.
    for (const move of [false, true]) for (const c of cages) for (let y = low; y <= top; y++) {
      const here = y - low === next >> 1;
      if (here === move) w.apply({ x: c.x, y, z: c.z, id: here ? LIFT + 1 + (next & 1) : LIFT });
    }
    t.wait += LIFT_PACE;
  }

  // ---- Gestes du joueur ----
  /** Actionne à la main une commande, une sonnette, un ascenseur, un pont ou une barrière. Faux si ça ne s'actionne pas. */
  use(p: Vec): boolean {
    const w = this.world, id = w.get(p.x, p.y, p.z), a = anchor(w, p);
    if (isLever(id)) return w.apply({ ...p, id: switchedOn(id, !IS_ACTIVE[id]) });
    if (isButton(id)) { if (IS_ACTIVE[id]) this.watch(p, true); else w.apply({ ...p, id: switchedOn(id, true) }); return true; }
    if (isBell(id)) { if (id === BELL) w.apply({ ...p, id: BELL + 1 }); return true; }
    if (isTimer(id)) { const s = id - TIMER; this.due = this.due.filter(d => d.key !== key(p)); return w.apply({ ...p, id: TIMER + ((s % 6) + 1) % 6 + (s >= 6 ? 6 : 0) }); }
    if (isLift(id)) { this.call(a, shaft(w, a).low + (platform(w, a, shaft(w, a).top) >> 1)); return true; }
    const now = w.get(a.x, a.y, a.z), next = move(w, a, true);
    this.put(a, next.length > 0);
    return w.get(a.x, a.y, a.z) !== now;
  }
  private steps: Vec[] = [];
  /** Le joueur marche sur cette case, ou un train d'ici passe dessus. Traité à la prochaine image, une fois tous les trains en place. */
  press(p: Vec): void { this.steps.push({ x: p.x, y: p.y, z: p.z }); }
  private pressed(p: Vec): void {
    const id = this.world.get(p.x, p.y, p.z);
    if (!isPlate(id) && !isDetector(id)) return;
    if (!IS_ACTIVE[id]) this.world.history.within(null, () => this.world.apply({ x: p.x, y: p.y, z: p.z, id: switchedOn(id, true) }));
    const l = this.live.get(key(p));
    if (l) { l.t = 0; l.mine = true; }
  }

  // ---- Temps ----
  update(dt: number): void {
    const w = this.world;
    this.clock += dt;
    for (const p of this.steps.splice(0)) this.pressed(p);
    if (this.due.length) for (const d of this.due.filter(q => q.at <= this.clock)) {
      this.due.splice(this.due.indexOf(d), 1);
      w.history.within(d.step, () => {
        const a = this.real(d.p), id = w.get(a.x, a.y, a.z);
        if (isSwitch(id) && this.on.busy(a)) this.due.push({ ...d, at: this.clock + 0.4 }); else if (isTimer(id) || isSwitch(id)) this.put(a, d.on);
      });
    }
    for (const [k, t] of this.trips) { t.wait -= dt; if (t.wait <= 0) w.history.within(t.step, () => this.ride(k, t)); }
    this.sweep += dt;
    if (this.sweep < 0.15) return;
    const span = this.sweep; this.sweep = 0;
    for (const [k, l] of [...this.live]) {
      const { p } = l, id = w.peek(p.x, p.y, p.z), late = l.mine ? 0 : GRACE;
      if (isTimer(id)) {
        // Celui qui comptait est parti : la minuterie se remet d'accord avec sa commande.
        l.t = this.due.some(d => d.key === k) || this.wants(p, id) === (IS_ACTIVE[id] === 1) ? 0 : l.t + span;
        if (l.t > delayOf(id) + GRACE) { this.real(p); w.history.within(null, () => this.put(p, !IS_ACTIVE[id])); }
        continue;
      }
      if (!this.brief(id)) { this.live.delete(k); continue; }
      if (isPlate(id) ? this.on.stands(p) : isDetector(id) && this.on.busy(p)) { l.t = 0; continue; }
      l.t += span;
      if (l.t < (isBell(id) ? RING : isPlate(id) ? STEP_OFF : isDetector(id) ? PASSED : PRESS) + late) continue;
      this.real(p);
      // Une sonnette encore commandée reste allumée, sans sonner de nouveau.
      if (isBell(id) && this.wants(p, id)) continue;
      w.history.within(l.step, () => w.apply({ ...p, id: isBell(id) ? BELL : switchedOn(id, false) }));
    }
  }
  /** Arrête ce qui reste d'un coup annulé. Vrai s'il y avait quelque chose. */
  cancel(step: Step): boolean {
    const n = this.due.length + this.trips.size;
    this.due = this.due.filter(d => d.step !== step);
    for (const [k, t] of this.trips) if (t.step === step) this.trips.delete(k);
    return this.due.length + this.trips.size < n;
  }
}
