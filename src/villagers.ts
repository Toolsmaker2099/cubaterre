import { BED, IS_RAIL, IS_WATER, SHELF, TABLE, VILLAGER, VILLAGERS } from './blocks';
import { NOTE } from './animals';
import { isCrop, isSapling, isSeat, seatOf } from './home';
import { COLORS, EXPLORER, HAIR_COLORS, SKINS, type Look } from './look';
import { hash2 } from './noise';
import { bedPair, isBed, isFire } from './objects';
import { BEYOND } from './rules';
import { isDoor, isOpen, toggle } from './shapes';
import { CS, H } from './terrain';
import { chunkKey, type SavedSign, type Vec, type World } from './world';

/**
 * Habitants. Rangés comme les animaux posés : case (numéro, BEYOND, auteur), texte « \u0002habitant|x|y|z|métier|nom ».
 * Leurs trajets ne passent pas par le réseau : le but dépend de l'heure et du numéro de l'habitant, donc tous les appareils
 * les envoient au même endroit. Seules les portes sont de vrais changements de blocs, faits par un seul appareil (`opens`).
 */
export const MOST_FOLKS = 40;
const WORD = 'habitant', NEAR = 46, ROAM = 15, LONG = 1100, SLOT = 13, TURN = Math.PI * 2;
/** Demi-largeur du corps, et de ce qui cherche le sol : plus étroit qu'une porte ouverte sur le côté. */
const R = 0.24, FOOT = 0.14, UP = 1.05, DOWN = 1.15;
export interface Role { word: string; the: string; tall: number; names: string[]; look: Partial<Look>; keep: (keyof Look)[] }
export const ROLES: Role[] = [
  { word: 'Habitant', the: 'L\'habitant', tall: 1, names: ['Hugo', 'Karim', 'Paul', 'Léon', 'Marius', 'Samir', 'Victor', 'Basile'], look: { hair: 'courts', outfit: 'simple' }, keep: [] },
  { word: 'Habitante', the: 'L\'habitante', tall: 0.97, names: ['Jeanne', 'Inès', 'Lucie', 'Awa', 'Rose', 'Nina', 'Clara', 'Margot'], look: { hair: 'longs', outfit: 'simple' }, keep: [] },
  { word: 'Fermier', the: 'Le fermier', tall: 1, names: ['Marcel', 'Gaston', 'Émile', 'Tiago', 'Firmin', 'Noé'], look: { hair: 'courts', outfit: 'salopette', pants: 0x3f8fd8, hat: 'chapeau', hatColor: 0xf4b63f, shoes: 0x5a3a2e }, keep: ['pants', 'shoes'] },
  { word: 'Cheffe de gare', the: 'La cheffe de gare', tall: 0.98, names: ['Solène', 'Maya', 'Odette', 'Fatou', 'Agathe', 'Louise'], look: { hair: 'queue', outfit: 'pirate', top: 0x39466b, pants: 0x2b303c, hat: 'kepi', hatColor: 0x39466b }, keep: ['top', 'pants'] },
  { word: 'Enfant', the: 'L\'enfant', tall: 0.68, names: ['Zoé', 'Léo', 'Mila', 'Théo', 'Lou', 'Nino', 'Alma', 'Sacha'], look: { hair: 'couettes', outfit: 'simple', hat: 'aucun' }, keep: [] },
  { word: 'Grand-mère', the: 'La grand-mère', tall: 0.92, names: ['Simone', 'Yvette', 'Huguette', 'Colette', 'Denise', 'Paulette'], look: { hair: 'chignon', hairColor: 0xd9d9df, outfit: 'explorateur', eyes: 'lunettes' }, keep: ['hairColor'] },
];
const pick = <T>(list: readonly T[], seed: number, n: number): T => list[Math.floor(hash2(seed, n, 5) * list.length)];
/** Même métier, mais chacun sa peau, ses cheveux et ses couleurs. */
export function lookOf(role: Role, seed: number): Look {
  const r = (n: number) => hash2(seed, n, 9), colour = (n: number) => pick(COLORS.slice(3), seed, n)[0];
  const own: Partial<Look> = { skin: pick(SKINS.slice(0, 6), seed, 1)[0], hairColor: pick(HAIR_COLORS.slice(0, 6), seed, 2)[0], top: colour(3), pants: pick([0x39466b, 0x5a3a2e, 0x2b303c, 0x3f8fd8, 0x5b9a52], seed, 4), accent: colour(5), shoes: pick([0x2b303c, 0x5a3a2e, 0xfffdf4], seed, 6) };
  const look: Look = { ...EXPLORER, hat: 'aucun', eyes: 'aucun', back: 'aucun', ...role.look, ...own, ...Object.fromEntries(role.keep.map(k => [k, role.look[k]])) };
  if (role === ROLES[0]) look.hair = (['courts', 'boucles', 'crete', 'courts'] as const)[Math.floor(r(7) * 4)];
  if (role === ROLES[1]) look.hair = (['longs', 'queue', 'boucles', 'chignon'] as const)[Math.floor(r(7) * 4)];
  if (role === ROLES[4]) look.hair = (['couettes', 'courts', 'boucles'] as const)[Math.floor(r(7) * 3)];
  return look;
}
export const nameFor = (role: number): string => ROLES[role].names[Math.floor(Math.random() * ROLES[role].names.length)];
const noteOf = (role: number, p: Vec, name: string) => `${NOTE}${WORD}|${Math.floor(p.x)}|${Math.floor(p.y + 0.01)}|${Math.floor(p.z)}|${role}|${name.replace(/[|\n\u0000-\u001f]/g, ' ').trim().slice(0, 20)}`;
function readNote(s: SavedSign): { home: Vec; role: number; name: string } | null {
  if (s[1] !== BEYOND || !s[3].startsWith(NOTE + WORD + '|')) return null;
  const [, x, y, z, role, name] = s[3].split('|'), home = { x: Number(x), y: Number(y), z: Number(z) };
  return [home.x, home.y, home.z].every(Number.isInteger) && home.y > 0 && home.y <= H && ROLES[Number(role)] ? { home, role: Number(role), name: name ?? '' } : null;
}

export interface Folk {
  key: string; note: SavedSign; seed: number; role: Role; id: number; home: Vec; name: string;
  /** Pieds, direction du corps, et tête par rapport au corps. */
  x: number; y: number; z: number; yaw: number; head: number; sink: number; v: number; step: number;
  act: 'debout' | 'marche' | 'assis' | 'dort';
  /** Siège ou lit utilisé ; `d` : direction de la tête dans le lit. */
  on: (Vec & { d: number }) | null;
  path: Vec[]; then: (Vec & { bed: boolean }) | null; slot: number; held: number; fear: number; from: Vec;
  say: string; sayEnd: number; hidden: boolean;
}
export interface FolkHooks {
  /** Cet appareil s'occupe-t-il des portes ici ? */
  opens(p: Vec): boolean;
  /** Un joueur est déjà assis ou couché là. */
  taken(x: number, y: number, z: number): boolean;
  night(): boolean;
  /** Un train arrive tout près. */
  train(p: Vec): boolean;
  /** Joueur au milieu d'une porte. */
  inWay(p: Vec): boolean;
  door(p: Vec): void;
}
const between = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
/** Ce sur quoi on ne monte pas. */
const furniture = (id: number) => id === TABLE || isSeat(id) || isBed(id) || (id >= SHELF && id < SHELF + 4);
interface Step { x: number; y: number; z: number; from: number; n: number }

export class Villagers {
  readonly list = new Map<string, Folk>();
  private wait = 0; private chat = 6; private turn = 0;
  private spots = new Map<number, { seats: Vec[]; beds: Vec[] }>();
  private ajar = new Map<string, Vec & { t: number }>();
  constructor(private world: World, private on: FolkHooks) {
    world.onWrite((_x, y) => { if (y === BEYOND) this.wait = 0; });
    world.onEdit((e, before) => { if (furniture(e.id) || furniture(before)) this.spots.delete(chunkKey(e.x >> 4, e.z >> 4)); });
  }
  get kept(): number { let n = 0; for (const s of this.world.signs.values()) if (readNote(s)) n++; return n; }
  add(role: number, p: Vec, own: number): string {
    let n: number;
    do n = 1 + Math.floor(Math.random() * 4e5); while (this.world.signs.has(keyOf(n, BEYOND, own)));
    this.world.write(n, BEYOND, own, noteOf(role, p, nameFor(role)));
    return keyOf(n, BEYOND, own);
  }
  name(key: string, name: string): void { const s = this.world.signs.get(key), q = s && readNote(s); if (s && q) this.world.write(s[0], s[1], s[2], noteOf(q.role, q.home, name)); }
  remove(f: Folk): void { this.world.write(f.note[0], f.note[1], f.note[2], ''); }
  speak(f: Folk, text: string): void { f.say = text; f.sayEnd = performance.now() + 3200 + text.length * 45; }
  scare(at: Vec, far: number): void { for (const f of this.list.values()) if (Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z) < far) { this.rise(f); f.fear = 4; f.from = { ...at }; f.path = []; f.slot = -1; this.speak(f, 'Oh là là !'); } }

  /** Habitant visé par un rayon. */
  aim(o: Vec, d: Vec, max: number): { folk: Folk; t: number } | null {
    let best: { folk: Folk; t: number } | null = null;
    for (const f of this.list.values()) {
      if (f.hidden) continue;
      const lying = f.act === 'dort', r = lying ? 0.8 : 0.34, tall = lying ? 1 : 1.75 * f.role.tall, lo = [f.x - r, f.y, f.z - r], hi = [f.x + r, f.y + tall, f.z + r], from = [o.x, o.y, o.z], dir = [d.x, d.y, d.z];
      let a = 0, c = max;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(dir[i]) < 1e-9) { if (from[i] < lo[i] || from[i] > hi[i]) c = -1; continue; }
        const p = (lo[i] - from[i]) / dir[i], q = (hi[i] - from[i]) / dir[i];
        a = Math.max(a, Math.min(p, q)); c = Math.min(c, Math.max(p, q));
      }
      if (a <= c && a > 0 && (!best || a < best.t)) best = { folk: f, t: a };
    }
    return best;
  }

  // ---- Terrain : où peut-on marcher ----
  /** Le corps tient-il debout ici ? Les portes ne comptent pas : il sait les ouvrir. */
  private free(x: number, y: number, z: number, tall: number): boolean {
    const w = this.world, a = [x - R, y + 0.02, z - R], b = [x + R, y + tall, z + R];
    if (!w.blocked(a[0], a[1], a[2], b[0], b[1], b[2])) return true;
    let door = false;
    const fl = Math.floor;
    for (let i = fl(a[0]); i <= fl(b[0]); i++) for (let j = fl(a[1]); j <= fl(b[1]); j++) for (let k = fl(a[2]); k <= fl(b[2]); k++) {
      if (isDoor(w.get(i, j, k))) { door = true; continue; }
      if (w.solid(i, j, k) && w.blocked(Math.max(a[0], i + 1e-4), Math.max(a[1], j + 1e-4), Math.max(a[2], k + 1e-4), Math.min(b[0], i + 1 - 1e-4), Math.min(b[1], j + 1 - 1e-4), Math.min(b[2], k + 1 - 1e-4))) return false;
    }
    return door;
  }
  /** Hauteur des pieds au milieu de cette case, en venant de `y`, ou null si on n'y va pas. */
  private stand(x: number, z: number, y: number, tall: number, down = DOWN): number | null {
    const w = this.world;
    if (!w.chunks.has(chunkKey(x >> 4, z >> 4))) return null;
    const cx = x + 0.5, cz = z + 0.5, f = w.floorUnder(cx - FOOT, cz - FOOT, cx + FOOT, cz + FOOT, y + UP, UP + down);
    if (f === null || f <= 0) return null;
    const under = w.get(x, Math.ceil(f - 0.001) - 1, z), here = w.get(x, Math.floor(f + 0.01), z);
    if (furniture(under) || isFire(under) || isFire(here) || isCrop(here) || isSapling(here) || IS_WATER[here] || IS_WATER[w.get(x, Math.floor(f + 1.01), z)]) return null;
    return this.free(cx, f, cz, tall) && (f >= y || this.free(cx, y, cz, tall)) ? f : null;
  }
  private tall(f: Folk): number { return 1.72 * f.role.tall; }
  /** Toutes les cases où il peut aller à pied depuis chez lui, de proche en proche. */
  private reach(f: Folk): Step[] {
    const x = Math.floor(f.x), z = Math.floor(f.z), tall = this.tall(f), y = this.stand(x, z, f.y, tall), out: Step[] = [], seen = new Set<string>();
    if (y === null) return out;
    const far = Math.max(ROAM + 6, Math.hypot(x - f.home.x, z - f.home.z) + 3), id = (a: number, b: number, c: number) => `${a},${Math.round(b * 2)},${c}`;
    out.push({ x, y, z, from: -1, n: 0 }); seen.add(id(x, y, z));
    for (let i = 0; i < out.length && out.length < LONG; i++) {
      const s = out[i];
      for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const nx = s.x + a, nz = s.z + b;
        if (Math.hypot(nx - f.home.x, nz - f.home.z) > far) continue;
        const ny = this.stand(nx, nz, s.y, tall);
        if (ny === null || seen.has(id(nx, ny, nz)) || (ny > s.y + 0.05 && !this.free(s.x + 0.5, ny, s.z + 0.5, tall))) continue;
        seen.add(id(nx, ny, nz)); out.push({ x: nx, y: ny, z: nz, from: i, n: s.n + 1 });
      }
    }
    return out;
  }
  /** Chemin jusqu'à cette case, en coupant droit dans les espaces libres. */
  private route(f: Folk, list: Step[], to: number): Vec[] {
    const cells: Step[] = [];
    for (let i = to; i >= 0; i = list[i].from) cells.push(list[i]);
    cells.reverse();
    const plain = (s: Step) => !isDoor(this.world.get(s.x, Math.floor(s.y + 0.01), s.z)) && !IS_RAIL[this.world.get(s.x, Math.floor(s.y + 0.01), s.z)];
    const out: Vec[] = [];
    for (let i = 0; i < cells.length - 1;) {
      let j = i + 1;
      if (plain(cells[i])) for (let k = i + 2; k < cells.length && k <= i + 9; k++) {
        if (Math.abs(cells[k].y - cells[i].y) > 0.01 || !plain(cells[k])) break;
        if (this.clear(cells[i], cells[k], this.tall(f))) j = k;
      }
      out.push({ x: cells[j].x + 0.5, y: cells[j].y, z: cells[j].z + 0.5 }); i = j;
    }
    return out;
  }
  private clear(a: Step, b: Step, tall: number): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2.5);
    for (let i = 1; i < n; i++) {
      const x = a.x + 0.5 + ((b.x - a.x) * i) / n, z = a.z + 0.5 + ((b.z - a.z) * i) / n, f = this.stand(Math.floor(x), Math.floor(z), a.y, tall);
      if (f === null || Math.abs(f - a.y) > 0.01 || this.world.blocked(x - R, a.y + 0.02, z - R, x + R, a.y + tall, z + R)) return false;
    }
    return true;
  }

  // ---- Sièges et lits ----
  private spotsNear(p: Vec, far: number): { seats: Vec[]; beds: Vec[] } {
    const out = { seats: [] as Vec[], beds: [] as Vec[] }, n = Math.ceil(far / CS), cx = p.x >> 4, cz = p.z >> 4;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const k = chunkKey(cx + i, cz + j), cells = this.world.edits.get(k);
      if (!cells) continue;
      let s = this.spots.get(k);
      if (!s) {
        this.spots.set(k, (s = { seats: [], beds: [] }));
        for (const [q, id] of cells) if (isSeat(id) || (isBed(id) && !((id - BED) & 4))) (isSeat(id) ? s.seats : s.beds).push({ x: (cx + i) * CS + (q % CS), y: Math.floor(q / (CS * CS)), z: (cz + j) * CS + (Math.floor(q / CS) % CS) });
      }
      const ok = (v: Vec) => Math.hypot(v.x - p.x, v.z - p.z) < far && Math.abs(v.y - p.y) < 9;
      out.seats.push(...s.seats.filter(ok)); out.beds.push(...s.beds.filter(ok));
    }
    return out;
  }
  private busy(f: Folk, p: Vec): boolean { return this.on.taken(p.x, p.y, p.z) || [...this.list.values()].some(o => o !== f && [o.on, o.then].some(q => q && q.x === p.x && q.y === p.y && q.z === p.z)); }
  /** Index de la case d'où l'on s'assoit ou se couche, ou -1. */
  private beside(list: Step[], cells: Vec[]): number { return list.findIndex(s => cells.some(c => Math.abs(s.x - c.x) + Math.abs(s.z - c.z) === 1 && Math.abs(s.y - c.y) < 0.6)); }
  private settle(f: Folk): void {
    const t = f.then;
    f.then = null;
    if (!t || this.busy(f, t)) return;
    const id = this.world.get(t.x, t.y, t.z);
    if (t.bed) {
      const head = isBed(id) ? bedPair(this.world, t.x, t.y, t.z) : null;
      if (!head) return;
      f.act = 'dort'; f.on = { x: t.x, y: t.y, z: t.z, d: (id - BED) & 3 }; f.from = { x: f.x, y: f.y, z: f.z };
      f.x = (t.x + head.x) / 2 + 0.5; f.z = (t.z + head.z) / 2 + 0.5; f.y = t.y; f.v = 0;
      return;
    }
    if (!isSeat(id)) return;
    const s = seatOf(id);
    f.from = { x: f.x, y: f.y, z: f.z }; f.act = 'assis'; f.on = { x: t.x, y: t.y, z: t.z, d: s.d }; f.yaw = s.yaw; f.v = 0;
    // Jambes pliées : plus il est petit, moins les hanches sont hautes.
    f.x = t.x + 0.5; f.z = t.z + 0.5; f.y = t.y + s.up - 0.47 * f.role.tall;
  }
  /** Se lève, là d'où il est venu. */
  private rise(f: Folk): void {
    if (!f.on) return;
    f.on = null; f.act = 'debout'; f.x = f.from.x; f.y = f.from.y; f.z = f.from.z;
    if (this.stand(Math.floor(f.x), Math.floor(f.z), f.y, this.tall(f)) === null) this.put(f, { x: Math.floor(f.x), y: f.y, z: Math.floor(f.z) });
  }

  // ---- Que faire ----
  private slotOf(f: Folk): number { return Math.floor(Date.now() / 1000 / SLOT + (f.seed % 101) / 101); }
  private plan(f: Folk, slot: number): void {
    const r = (n: number) => hash2(f.seed + n, slot % 1e6, 11), night = this.on.night() && f.fear <= 0;
    f.slot = slot;
    if (f.act === 'dort' && night) return;
    if (f.act === 'assis' && !night && f.fear <= 0 && r(1) < 0.55) return;
    const luck = r(2);
    if (!night && f.fear <= 0 && luck < 0.22) { this.rise(f); return; }
    this.rise(f); f.path = []; f.then = null;
    const list = this.reach(f);
    if (list.length < 2) return;
    const near = night || luck < 0.5 ? this.spotsNear(f.home, night ? 24 : ROAM) : null;
    if (night && near) {
      // Le lit le plus proche de chez lui que personne n'occupe.
      for (const b of near.beds.sort((p, q) => Math.hypot(p.x - f.home.x, p.y - f.home.y, p.z - f.home.z) - Math.hypot(q.x - f.home.x, q.y - f.home.y, q.z - f.home.z))) {
        const o = bedPair(this.world, b.x, b.y, b.z);
        if (!o || this.busy(f, b) || this.on.taken(o.x, b.y, o.z)) continue;
        const i = this.beside(list, [b, { x: o.x, y: b.y, z: o.z }]);
        if (i >= 0) { f.then = { ...b, bed: true }; f.path = this.route(f, list, i); return; }
      }
    } else if (near && f.fear <= 0) {
      const seats = near.seats.filter(s => !this.busy(f, s));
      for (let n = 0; n < Math.min(3, seats.length); n++) {
        const s = seats[Math.floor(r(20 + n) * seats.length)], i = this.beside(list, [s]);
        if (i >= 0) { f.then = { ...s, bed: false }; f.path = this.route(f, list, i); return; }
      }
    }
    // Sinon, une promenade ; la nuit sans lit, il rentre ; effrayé, il s'éloigne.
    const a = r(3) * TURN, far = night ? 0 : Math.sqrt(r(4)) * ROAM, away = Math.atan2(f.z - f.from.z, f.x - f.from.x), level = f.home.y + (!night && r(5) < 0.3 ? 4 : 0), to = f.fear > 0 ? { x: f.x + Math.cos(away) * 12, z: f.z + Math.sin(away) * 12 } : { x: f.home.x + Math.cos(a) * far, z: f.home.z + Math.sin(a) * far };
    let best = 0, d = Infinity;
    list.forEach((s, i) => { const q = Math.hypot(s.x - to.x, s.z - to.z) + Math.abs(s.y - level) * (night ? 3 : level > f.home.y ? 2 : 0.3); if (q < d && !IS_RAIL[this.world.get(s.x, Math.floor(s.y + 0.01), s.z)] && !isDoor(this.world.get(s.x, Math.floor(s.y + 0.01), s.z))) { d = q; best = i; } });
    f.path = this.route(f, list, best);
  }
  private put(f: Folk, at: Vec, reach = 4): boolean {
    for (let r = 0; r <= reach; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      for (const k of [0, 1, -1, 2, -2, 3, 4, 5]) {
        const y = this.stand(at.x + i, at.z + j, at.y + k, this.tall(f), 0.5);
        if (y !== null) { Object.assign(f, { x: at.x + i + 0.5, y, z: at.z + j + 0.5, sink: 0, path: [], then: null, hidden: false }); return true; }
      }
    }
    return false;
  }
  private gather(eye: Vec): void {
    const want = new Set<string>(), w = this.world, near = (p: Vec) => Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR && w.chunks.has(chunkKey(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4));
    for (const s of w.signs.values()) {
      const q = readNote(s);
      if (!q) continue;
      const key = s.slice(0, 3).join(), f = this.list.get(key);
      if (!near(f ?? q.home)) continue;
      want.add(key);
      if (f) { f.note = s; f.name = q.name; f.home = q.home; continue; }
      const seed = s[0], it: Folk = { key, note: s, seed, role: ROLES[q.role], id: VILLAGERS[q.role], home: q.home, name: q.name, x: q.home.x + 0.5, y: q.home.y, z: q.home.z + 0.5, yaw: hash2(seed, 1, 1) * TURN, head: 0, sink: 0, v: 0, step: 0, act: 'debout', on: null, path: [], then: null, slot: this.now(seed), held: 0, fear: 0, from: q.home, say: '', sayEnd: 0, hidden: false };
      it.hidden = !this.put(it, q.home); this.list.set(key, it);
    }
    for (const k of [...this.list.keys()]) if (!want.has(k)) this.list.delete(k);
  }
  /** Un nouveau venu attend un instant avant sa première sortie. */
  private now(seed: number): number { return Math.floor(Date.now() / 1000 / SLOT + (seed % 101) / 101); }

  // ---- Bouger ----
  update(dt: number, eye: Vec): void {
    if ((this.wait -= dt) <= 0) { this.wait = 0.5; this.gather(eye); }
    const all = [...this.list.values()], night = this.on.night();
    // Un seul trajet calculé par image, chacun son tour.
    for (let i = 0; i < all.length; i++) {
      const f = all[(this.turn + i) % all.length], slot = this.slotOf(f);
      if (f.hidden || f.path.length || (f.act === 'dort' ? night : f.slot === slot && !(night && this.evening(f)))) continue;
      this.turn = (this.turn + i + 1) % all.length; this.plan(f, slot); break;
    }
    for (const f of all) this.live(f, dt, eye);
    this.shut(dt);
    if ((this.chat -= dt) <= 0) {
      this.chat = 9 + Math.random() * 14;
      const close = all.filter(f => !f.hidden && f.act !== 'dort' && f.act !== 'marche' && Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z) < 9);
      if (close.length) this.speak(close[Math.floor(Math.random() * close.length)], ['Bonjour !', '🎵', 'Belle maison !', '😊'][Math.floor(Math.random() * 4)]);
    }
  }
  /** La nuit vient de tomber : il rentre sans attendre la fin de sa tranche. Une seule fois par nuit. */
  private late = new Set<string>();
  private evening(f: Folk): boolean { if (this.late.has(f.key)) return false; this.late.add(f.key); return true; }
  private live(f: Folk, dt: number, eye: Vec): void {
    const w = this.world;
    f.sink *= Math.exp(-dt * 11); f.fear = Math.max(0, f.fear - dt);
    if (!this.on.night()) this.late.delete(f.key);
    if (!w.chunks.has(chunkKey(Math.floor(f.x) >> 4, Math.floor(f.z) >> 4))) return;
    if (f.on) {
      const id = w.get(f.on.x, f.on.y, f.on.z);
      // Le siège a été tourné : il tourne avec.
      if (f.act === 'assis' && isSeat(id)) f.yaw = seatOf(id).yaw;
      if ((f.act === 'dort' ? !isBed(id) || ((id - BED) & 3) !== f.on.d : !isSeat(id)) || this.on.taken(f.on.x, f.on.y, f.on.z)) this.rise(f);
      else { f.head += ((f.act === 'assis' ? this.glance(f, eye) : 0) - f.head) * (1 - Math.exp(-dt * 5)); return; }
    }
    // Un bloc est arrivé sur lui, ou le sol a disparu.
    const cell = this.stand(Math.floor(f.x), Math.floor(f.z), f.y, this.tall(f), 40);
    if (cell === null) { if (!this.put(f, { x: Math.floor(f.x), y: Math.floor(f.y), z: Math.floor(f.z) }) && !this.put(f, f.home)) f.hidden = true; return; }
    f.hidden = false;
    if (cell < f.y - DOWN) { f.sink += cell - f.y; f.y = cell; f.path = []; f.then = null; }

    const next = f.path[0];
    if (!next) {
      f.v = 0; f.act = 'debout';
      if (f.then) { this.settle(f); return; }
      const d = Math.hypot(eye.x - f.x, eye.z - f.z);
      if (d < 4 && Math.abs(eye.y - f.y) < 2.5) { const t = between(Math.atan2(f.x - eye.x, f.z - eye.z) - f.yaw); if (Math.abs(t) > 1 || f.sayEnd > performance.now()) f.yaw += t * (1 - Math.exp(-dt * 4)); }
      f.head += (this.glance(f, eye) - f.head) * (1 - Math.exp(-dt * 5));
      return;
    }
    const dx = next.x - f.x, dz = next.z - f.z, far = Math.hypot(dx, dz), ahead = far > 0.01 ? { x: Math.floor(f.x + (dx / far) * 0.75), y: Math.floor(next.y + 0.01), z: Math.floor(f.z + (dz / far) * 0.75) } : { x: Math.floor(next.x), y: Math.floor(next.y + 0.01), z: Math.floor(next.z) };
    const stop = () => { f.v = 0; f.act = 'debout'; f.held += dt; };
    // Il parle au joueur : il finit sa phrase avant de repartir.
    if (f.sayEnd > performance.now() && f.fear <= 0 && Math.hypot(eye.x - f.x, eye.z - f.z) < 5) { stop(); f.held = 0; f.yaw += between(Math.atan2(f.x - eye.x, f.z - eye.z) - f.yaw) * (1 - Math.exp(-dt * 6)); f.head *= Math.exp(-dt * 5); return; }
    if (IS_RAIL[w.get(ahead.x, ahead.y, ahead.z)] && !IS_RAIL[w.get(Math.floor(f.x), Math.floor(f.y + 0.01), Math.floor(f.z))] && this.on.train(ahead)) { stop(); return; }
    for (const p of [ahead, { x: Math.floor(f.x), y: Math.floor(f.y + 0.01), z: Math.floor(f.z) }]) {
      const id = w.get(p.x, p.y, p.z);
      if (!isDoor(id) || isOpen(id)) { if (isDoor(id) && this.ajar.has(keyOf(p.x, p.y, p.z))) this.ajar.get(keyOf(p.x, p.y, p.z))!.t = 1; continue; }
      if (this.on.opens(p)) { this.swing(p); this.ajar.set(keyOf(p.x, p.y, p.z), { ...p, t: 1 }); } else if (f.held < 1) { stop(); return; }
    }
    // Le chemin a changé depuis le départ : il en cherchera un autre.
    if (this.stand(ahead.x, ahead.z, f.y, this.tall(f)) === null) { f.path = []; f.then = null; f.v = 0; f.act = 'debout'; if (f.held++ < 3) f.slot = -1; return; }
    f.act = 'marche';
    const turn = between(Math.atan2(-dx, -dz) - f.yaw), speed = (f.fear > 0 ? 4.2 : f.role.tall < 0.8 ? 1.9 : f.role.tall < 0.95 ? 1.1 : 1.5) * (Math.abs(turn) > 1.1 ? 0.25 : 1), go = Math.min(far, speed * dt);
    f.yaw += turn * (1 - Math.exp(-dt * 8)); f.head *= Math.exp(-dt * 5); f.v = speed; f.step += go;
    if (far > 1e-4) { f.x += (dx / far) * go; f.z += (dz / far) * go; }
    // À mi-chemin, il passe à la hauteur de la case suivante.
    if (Math.abs(next.y - f.y) > 0.001 && far - go < 0.55) { f.sink += next.y - f.y; f.y = next.y; }
    if (far - go < 0.02) { f.path.shift(); f.held = 0; }
  }
  private glance(f: Folk, eye: Vec): number { const d = Math.hypot(eye.x - f.x, eye.z - f.z), a = between(Math.atan2(f.x - eye.x, f.z - eye.z) - f.yaw); return d < 6 && d > 0.5 && Math.abs(a) < 1.9 ? Math.max(-1.1, Math.min(1.1, a)) : Math.sin(Date.now() / 2300 + f.seed) * 0.35; }
  // ---- Portes ----
  private swing(p: Vec): void { this.world.history.within(null, () => { for (const b of toggle(this.world, p.x, p.y, p.z, 0)) this.world.apply(b); }); this.on.door(p); }
  /** Referme derrière lui les portes qu'un habitant a ouvertes. */
  private shut(dt: number): void {
    for (const [k, p] of this.ajar) {
      const id = this.world.get(p.x, p.y, p.z);
      if (!isDoor(id) || !isOpen(id)) { this.ajar.delete(k); continue; }
      const c = { x: p.x + 0.5, y: p.y, z: p.z + 0.5 };
      if (this.on.inWay(c) || [...this.list.values()].some(f => Math.hypot(f.x - c.x, f.z - c.z) < 0.95 && Math.abs(f.y - c.y) < 1.5)) { p.t = Math.max(p.t, 0.5); continue; }
      if ((p.t -= dt) <= 0) { this.ajar.delete(k); this.swing(p); }
    }
  }
}
export const isVillager = (id: number) => id >= VILLAGER && id < VILLAGER + VILLAGERS.length;
/** Une phrase qui va avec le métier, l'heure et le temps qu'il fait. */
export function phrase(f: Folk, sky: string, night: boolean, n: number): string {
  const own: string[][] = [
    ['J\'aime bien ce village.', 'On construit quoi aujourd\'hui ?', 'Tu as vu la vue de là-haut ?'],
    ['Quelle belle journée !', 'Ta maison est magnifique.', 'Je vais faire un petit tour.'],
    ['Mes carottes poussent bien.', 'Un peu de pluie, et tout pousse !', 'Tu n\'as pas vu ma vache ?'],
    ['Attention au passage du train !', 'Le prochain train arrive bientôt.', 'En voiture !'],
    ['On joue à cache-cache ?', 'Regarde comme je cours vite !', 'Je veux conduire le train !'],
    ['De mon temps, il n\'y avait que de l\'herbe ici.', 'Viens goûter à la maison.', 'Une petite sieste, et ça repart.'],
  ];
  const list = ['Bonjour !', ...own[ROLES.indexOf(f.role)], ...own[ROLES.indexOf(f.role)], ...(night ? ['Il est tard, je vais me coucher.', 'Bonne nuit !'] : []), ...(sky === 'pluie' ? ['Il pleut, rentrons vite !'] : sky === 'orage' ? ['Tu as entendu le tonnerre ?'] : sky === 'neige' ? ['Brr, il fait froid !'] : [])];
  return list[n % list.length];
}
