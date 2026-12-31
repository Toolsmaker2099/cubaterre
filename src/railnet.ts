import type { Party } from './party';
import type { ToClient, ToServer, WireCar, WireTrain } from './rules';
import type { Car, Convoy, Trains } from './trains';

const round = (v: number, k: number) => Math.round(v * k) / k;
/** Seul dans la partie, un train qui roule n'est noté que de temps en temps (ms). */
const ALONE = 3000;
interface Known { /** Voitures, dans l'ordre. */ make: string; /** Et leur position. */ all: string; cars: number[] }

/**
 * Trains d'une partie à plusieurs. Chaque convoi roule chez un seul joueur, qui envoie sa position ; les autres la rejouent.
 * On compare les trains d'ici à ce que le serveur connaît, et on envoie la différence : poser, accrocher, couper et rouler suivent le même chemin.
 * Le serveur accepte ou refuse chaque envoi en entier ; s'il refuse, il renvoie l'état des convois concernés.
 */
export class RailNet {
  private known = new Map<number, Known>();
  /** Convois envoyés et pas encore confirmés : ce qu'on reçoit d'eux entre-temps est déjà dépassé. */
  private pending = new Map<number, number>();
  private seq = 0; private last = 0;
  constructor(private trains: Trains, private on: { gone(at: ReturnType<Trains['pose']>, kind: number): void }) {}

  start(p: Party): void { this.trains.crew = { me: () => p.me, here: id => p.here(id), first: () => p.first }; }
  stop(): void { this.trains.crew = null; this.known.clear(); this.pending.clear(); }
  lost(): void { this.pending.clear(); }
  /** Quelqu'un arrive : lui envoyer tout de suite les trains qui roulent. */
  greet(): void { this.last = 0; }

  private wire(c: Convoy): WireTrain { return { id: c.id, by: c.by, drv: c.drv ? 1 : 0, v: round(c.v, 100), d: round(c.d, 1000), cars: c.cars.map((k): WireCar => [k.id, k.own, k.kind, k.x, k.y, k.z, k.head, k.tail, round(k.s, 1000), k.rev ? 1 : 0]) }; }
  private note(t: WireTrain): Known { return { make: t.cars.map(k => k[0] * (k[9] ? -1 : 1)).join(), all: JSON.stringify([t.by, t.drv, t.cars.map(k => k.slice(3))]), cars: t.cars.map(k => k[0]) }; }

  /** Ce qui a changé ici depuis le dernier envoi. */
  collect(alone: boolean): ToServer | null {
    const { convoys, crew } = this.trains, me = crew?.me() ?? 0, now = performance.now(), set: WireTrain[] = [], here = new Set<number>(), cars = new Set<number>();
    let formed = false;
    for (const c of convoys) {
      here.add(c.id); for (const k of c.cars) cars.add(k.id);
      const t = this.wire(c), n = this.note(t), old = this.known.get(c.id), changed = old?.make !== n.make;
      if (!changed && (!this.trains.mine(c) || old.all === n.all)) continue;
      if (!changed && alone && c.v && now - this.last < ALONE) continue;
      c.by = t.by = me; formed ||= changed; set.push(t);
    }
    const del = [...this.known.keys()].filter(id => !here.has(id));
    if (!set.length && !del.length) return null;
    const before = new Set([...this.known.values()].flatMap(k => k.cars)), gone = del.length || formed ? [...before].filter(id => !cars.has(id)) : [], born = formed ? [...cars].filter(id => !before.has(id)) : [];
    const n = ++this.seq;
    for (const id of del) { this.known.delete(id); this.pending.set(id, n); }
    for (const t of set) { this.known.set(t.id, this.note(t)); this.pending.set(t.id, n); }
    this.last = now;
    return { t: 'rail', n, set, del, gone, born };
  }

  receive(m: Extract<ToClient, { t: 'rail' }>): void {
    if (m.n !== undefined) for (const [id, n] of this.pending) if (n <= m.n) this.pending.delete(id);
    this.take(m.set.filter(t => !this.pending.has(t.id)), m.del.filter(id => !this.pending.has(id)), true);
  }
  /** Tous les trains de la partie, à l'entrée ou après une coupure. */
  reset(list: WireTrain[]): void {
    this.pending.clear(); this.known.clear();
    const keep = new Set(list.map(t => t.id));
    this.take(list, this.trains.convoys.map(c => c.id).filter(id => !keep.has(id)), false);
  }
  private take(set: WireTrain[], del: number[], news: boolean): void {
    if (!set.length && !del.length) return;
    const tr = this.trains, was = new Map<number, Car>(tr.cars.map(k => [k.id, k])), now = performance.now();
    const touched = new Set([...del, ...set.map(t => t.id)]), lost = tr.convoys.filter(c => touched.has(c.id)).flatMap(c => c.cars), moved = new Set(set.flatMap(t => t.cars.map(k => k[0])));
    // Une voiture n'est jamais dans deux trains : celles qui changent de convoi quittent d'abord l'ancien.
    for (const c of tr.convoys) if (!touched.has(c.id) && c.cars.some(k => moved.has(k.id))) c.cars = c.cars.filter(k => !moved.has(k.id));
    for (const id of del) this.known.delete(id);
    const old = new Map(tr.convoys.map(c => [c.id, c]));
    tr.convoys = tr.convoys.filter(c => c.cars.length && !touched.has(c.id));
    for (const t of set) {
      const note = this.note(t), before = old.get(t.id), same = !!before && this.note(this.wire(before)).make === note.make;
      const c: Convoy = before ?? { id: t.id, cars: [], v: 0, by: t.by, drv: false, d: t.d, path: [] };
      c.by = t.by; c.drv = !!t.drv;
      if (!same) c.cars = t.cars.map(([id, own, kind, x, y, z, head, tail, s, rev]) => Object.assign(was.get(id) ?? {} as Car, { id, own, kind, x, y, z, head, tail, s, rev: !!rev }));
      tr.hear(c, { t: now, d: t.d, v: t.v, cars: t.cars.map(k => ({ x: k[3], y: k[4], z: k[5], head: k[6], tail: k[7], s: k[8] })) }, same);
      tr.convoys.push(c); this.known.set(t.id, note);
    }
    if (news) for (const k of lost) if (!tr.has(k) && tr.loaded(k)) this.on.gone(tr.pose(k), k.kind);
  }
}
