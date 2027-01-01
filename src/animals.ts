import { ANIMALS, GRASS, IS_SOLID, IS_WATER, SNOW } from './blocks';
import { hash2 } from './noise';
import { BEYOND } from './rules';
import { CS, H, SEA } from './terrain';
import { chunkKey, type SavedSign, type Vec, type World } from './world';

/**
 * Animaux. Rien ne circule sur le réseau pour leurs déplacements : chacun se choisit un but d'après l'heure et son numéro,
 * donc tous les appareils les voient aller au même endroit. Les animaux sauvages se déduisent de la graine du monde ;
 * ceux que les joueurs posent sont rangés avec les textes (`World.signs`), à une hauteur où il n'y a pas de bloc :
 * case (numéro, BEYOND, auteur), texte « \u0002sorte|x|y|z|assis|nom ».
 */
export const NOTE = '\u0002', MOST_KEPT = 120;
export interface Kind { id: number; word: string; the: string; r: number; tall: number; speed: number; roam: number; pet?: true; fish?: true }
const [COW, SHEEP, HEN, FISH, DOG, CAT] = ANIMALS;
export const KINDS: Kind[] = [
  { id: COW, word: 'vache', the: 'La vache', r: 0.42, tall: 1.35, speed: 1.1, roam: 7 },
  { id: SHEEP, word: 'mouton', the: 'Le mouton', r: 0.36, tall: 1.1, speed: 1.1, roam: 6 },
  { id: HEN, word: 'poule', the: 'La poule', r: 0.2, tall: 0.7, speed: 1.3, roam: 5 },
  { id: FISH, word: 'poisson', the: 'Le poisson', r: 0.16, tall: 0.3, speed: 1.2, roam: 5, fish: true },
  { id: DOG, word: 'chien', the: 'Le chien', r: 0.24, tall: 0.8, speed: 1.8, roam: 5, pet: true },
  { id: CAT, word: 'chat', the: 'Le chat', r: 0.2, tall: 0.6, speed: 1.6, roam: 5, pet: true },
];
export interface Beast {
  key: string; kind: Kind; seed: number; home: Vec; note: SavedSign | null;
  own: number; sit: boolean; name: string;
  x: number; y: number; z: number; yaw: number; pitch: number; vy: number;
  /** Vitesse affichée et pas parcourus : font bouger les pattes. */
  v: number; step: number;
  /** Hauteur encore à rattraper à l'affichage, comme pour le joueur. */
  sink: number;
  act: 'marche' | 'debout' | 'broute' | 'assis';
  /** Content (caresse) ou en fuite, en secondes restantes. */
  joy: number; fear: number; from: Vec;
  /** Tranche de temps où il a renoncé à son but ; immobile depuis ; coincé depuis. */
  quit: number; still: number; stuck: number; hidden: boolean;
}
/** Joueur à suivre. */
export interface Master extends Vec { ground: boolean }

export function readNote(s: SavedSign): { kind: Kind; home: Vec; sit: boolean; name: string } | null {
  if (s[1] !== BEYOND || s[3][0] !== NOTE) return null;
  const [word, x, y, z, sit, name] = s[3].slice(1).split('|'), kind = KINDS.find(k => k.word === word), home = { x: Number(x), y: Number(y), z: Number(z) };
  return kind && [home.x, home.y, home.z].every(Number.isInteger) && home.y > 0 && home.y <= H ? { kind, home, sit: sit === '1', name: name ?? '' } : null;
}
const noteOf = (kind: Kind, p: Vec, sit: boolean, name: string) => `${NOTE}${kind.word}|${Math.floor(p.x)}|${Math.floor(p.y + 0.01)}|${Math.floor(p.z)}|${sit ? 1 : 0}|${name.replace(/[|\n\u0000-\u001f]/g, ' ').trim().slice(0, 20)}`;

const NEAR = 52, WILD = 3, TURN = Math.PI * 2;
/** Un troupeau quitte un morceau où l'on a déjà bien construit. */
const TAMED = 24;
const between = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Animals {
  readonly list = new Map<string, Beast>();
  /** Un animal pousse son cri. */
  voice: (b: Beast) => void = () => undefined;
  private wait = 0; private talk = 4;
  private herds = new Map<number, { key: string; kind: Kind; home: Vec; seed: number }[]>();
  /** `master` : joueur que suit l'animal de cet auteur, s'il est là. */
  constructor(private world: World, private master: (own: number) => Master | null) { world.onWrite((_x, y) => { if (y === BEYOND) this.wait = 0; }); }

  /** Nombre d'animaux posés dans ce monde. */
  get kept(): number { let n = 0; for (const s of this.world.signs.values()) if (s[1] === BEYOND) n++; return n; }

  // ---- Poser, retirer, appeler ----
  add(kind: Kind, p: Vec, own: number): string {
    let n: number;
    do n = 1 + Math.floor(Math.random() * 4e5); while (this.world.signs.has(`${n},${BEYOND},${own}`));
    this.world.write(n, BEYOND, own, noteOf(kind, p, false, ''));
    return `${n},${BEYOND},${own}`;
  }
  name(key: string, name: string): void {
    const s = this.world.signs.get(key), q = s && readNote(s);
    if (s && q) this.world.write(s[0], s[1], s[2], noteOf(q.kind, q.home, q.sit, name));
  }
  remove(b: Beast): void { if (b.note) this.world.write(b.note[0], b.note[1], b.note[2], ''); }
  /** Assis, il attend là où il est. Debout, il suit de nouveau son maître. */
  rest(b: Beast, sit: boolean): void { if (b.note) this.world.write(b.note[0], b.note[1], b.note[2], noteOf(b.kind, b, sit, b.name)); }
  pet(b: Beast): void { b.joy = 1.6; b.quit = this.slot(b); b.still = 0; this.voice(b); }
  /** Fait fuir ceux qui sont tout près. */
  scare(at: Vec, far: number): void { for (const b of this.list.values()) if (!b.sit && Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z) < far) this.flee(b, at); }
  flee(b: Beast, from: Vec): void { b.fear = 2.5 + (b.seed % 7) / 7; b.from = { x: from.x, y: from.y, z: from.z }; }

  /** Animal visé par un rayon. */
  pick(o: Vec, d: Vec, max: number): { beast: Beast; t: number } | null {
    let best: { beast: Beast; t: number } | null = null;
    for (const b of this.list.values()) {
      if (b.hidden) continue;
      const r = b.kind.r + 0.12, lo = [b.x - r, b.y - 0.05, b.z - r], hi = [b.x + r, b.y + b.kind.tall + 0.05, b.z + r], from = [o.x, o.y, o.z], dir = [d.x, d.y, d.z];
      let a = 0, c = max;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(dir[i]) < 1e-9) { if (from[i] < lo[i] || from[i] > hi[i]) c = -1; continue; }
        const p = (lo[i] - from[i]) / dir[i], q = (hi[i] - from[i]) / dir[i];
        a = Math.max(a, Math.min(p, q)); c = Math.min(c, Math.max(p, q));
      }
      if (a <= c && a > 0 && (!best || a < best.t)) best = { beast: b, t: a };
    }
    return best;
  }

  // ---- Qui est là ----
  /** Troupeau d'origine de ce morceau : toujours le même pour un monde donné. */
  private herd(cx: number, cz: number): { key: string; kind: Kind; home: Vec; seed: number }[] {
    const k = chunkKey(cx, cz);
    let list = this.herds.get(k);
    if (list) return list;
    list = []; if (this.herds.size > 2000) this.herds.clear();
    this.herds.set(k, list);
    const t = this.world.terrain, s = t.seed, x = cx * CS + 4 + Math.floor(hash2(s + 911, cx, cz) * 8), z = cz * CS + 4 + Math.floor(hash2(s + 912, cx, cz) * 8), h = t.height(x, z), luck = hash2(s + 913, cx, cz), which = hash2(s + 914, cx, cz);
    const deep = h <= SEA - 3;
    if (luck > (deep ? 0.3 : 0.11)) return list;
    const ground = t.surface(h, t.climate(x, z));
    if (!deep && (h <= SEA + 1 || h > 62 || (ground !== GRASS && ground !== SNOW))) return list;
    const kind = KINDS[deep ? 3 : ground === SNOW ? 1 : which < 0.38 ? 0 : which < 0.72 ? 1 : 2], n = 2 + Math.floor(hash2(s + 915, cx, cz) * 3);
    for (let i = 0; i < n; i++) {
      const hx = x + Math.floor(hash2(s + 920 + i, cx, cz) * 7) - 3, hz = z + Math.floor(hash2(s + 930 + i, cx, cz) * 7) - 3, top = t.height(hx, hz);
      if (deep && top > SEA - 2) continue;
      list.push({ key: `s${cx},${cz},${i}`, kind, home: { x: hx, y: deep ? Math.floor((top + SEA) / 2) + 1 : top + 1, z: hz }, seed: Math.floor(hash2(s + 940 + i, cx, cz) * 1e6) });
    }
    return list;
  }
  private gather(eye: Vec): void {
    const want = new Set<string>(), w = this.world, near = (p: Vec) => Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR && w.chunks.has(chunkKey(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4));
    const join = (key: string, kind: Kind, home: Vec, seed: number, note: SavedSign | null, own = 0, sit = false, name = '') => {
      let b = this.list.get(key);
      const moved = b && (b.home.x !== home.x || b.home.y !== home.y || b.home.z !== home.z);
      if (b && (b.note !== note || moved)) { Object.assign(b, { home, note, sit, name, still: 0 }); if (sit && Math.hypot(b.x - home.x - 0.5, b.y - home.y, b.z - home.z - 0.5) > 1.5) this.put(b, home); }
      const boss = kind.pet && !sit ? this.master(own) : null;
      // Un animal suivi reste là tant que son maître est dans les parages, même loin de chez lui.
      if (!near(b ?? { x: home.x + 0.5, y: home.y, z: home.z + 0.5 }) && !(boss && near(boss))) return;
      want.add(key);
      if (b) return;
      b = { key, kind, seed, home, note, own, sit, name, x: home.x + 0.5, y: home.y, z: home.z + 0.5, yaw: hash2(seed, 1, 1) * TURN, pitch: 0, vy: 0, v: 0, step: 0, sink: 0, act: sit ? 'assis' : 'debout', joy: 0, fear: 0, from: home, quit: -1, still: 0, stuck: 0, hidden: false };
      this.list.set(key, b);
      // Un animal sauvage est déjà là où les autres joueurs le voient. Un animal posé part de chez lui : il est peut-être dans un enclos.
      const goal = note ? null : this.goal(b, this.slot(b));
      if (!goal || !this.put(b, { x: Math.floor(goal.x), y: goal.y, z: Math.floor(goal.z) }, 3)) this.put(b, home);
    };
    for (const s of w.signs.values()) { const q = s[1] === BEYOND ? readNote(s) : null; if (q) join(s.slice(0, 3).join(), q.kind, q.home, s[0], s, s[2], q.sit, q.name); }
    const cx = Math.floor(eye.x) >> 4, cz = Math.floor(eye.z) >> 4;
    for (let j = -WILD; j <= WILD; j++) for (let i = -WILD; i <= WILD; i++) {
      const k = chunkKey(cx + i, cz + j);
      if (!w.chunks.has(k) || (w.edits.get(k)?.size ?? 0) > TAMED) continue;
      for (const m of this.herd(cx + i, cz + j)) join(m.key, m.kind, m.home, m.seed, null);
    }
    for (const k of [...this.list.keys()]) if (!want.has(k)) this.list.delete(k);
  }

  // ---- Où aller ----
  private slot(b: Beast): number { return Math.floor((Date.now() / 1000 + (b.seed % 97) / 7) / (b.kind.fish ? 5 : 9)); }
  private goal(b: Beast, slot: number): Vec | null {
    const r = (n: number) => hash2(b.seed + n, slot % 1e6, 7), far = Math.sqrt(r(2)) * b.kind.roam, a = r(3) * TURN;
    if (!b.kind.fish && r(1) < 0.45) return null;
    return { x: b.home.x + 0.5 + Math.cos(a) * far, y: b.kind.fish ? b.home.y + (r(4) - 0.5) * 3 : b.home.y, z: b.home.z + 0.5 + Math.sin(a) * far };
  }
  private wet(x: number, y: number, z: number): boolean { return IS_WATER[this.world.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1; }
  private free(b: Beast, x: number, y: number, z: number): boolean { const r = b.kind.r; return !this.world.blocked(x - r, y + 0.02, z - r, x + r, y + b.kind.tall, z + r); }
  private floor(b: Beast, x: number, y: number, z: number, deep: number): number | null { const r = b.kind.r * 0.8; return this.world.floorUnder(x - r, z - r, x + r, z + r, y, deep); }
  /** Le met dans la case voulue, ou dans la plus proche qui convient. Faux s'il n'y en a pas. */
  private put(b: Beast, at: Vec, reach = 5): boolean {
    for (let r = 0; r <= reach; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const x = at.x + i + 0.5, z = at.z + j + 0.5;
      if (!this.world.chunks.has(chunkKey(Math.floor(x) >> 4, Math.floor(z) >> 4))) continue;
      for (const k of [0, 1, -1, 2, -2, 3, 4, 5, 6]) {
        const y = Math.floor(at.y + k);
        if (b.kind.fish) { if (!this.wet(x, y + 0.5, z)) continue; Object.assign(b, { x, y: y + 0.3, z, vy: 0, sink: 0, hidden: false }); return true; }
        const f = this.floor(b, x, y + 0.5, z, 0.9);
        if (f === null || this.wet(x, f + 0.1, z) || !this.free(b, x, f, z)) continue;
        Object.assign(b, { x, y: f, z, vy: 0, sink: 0, hidden: false });
        return true;
      }
    }
    return false;
  }

  // ---- Bouger ----
  update(dt: number, eye: Vec): void {
    if ((this.wait -= dt) <= 0) { this.wait = 0.5; this.gather(eye); }
    for (const b of this.list.values()) {
      b.joy = Math.max(0, b.joy - dt); b.fear = Math.max(0, b.fear - dt); b.sink *= Math.exp(-dt * 12);
      if (!this.world.chunks.has(chunkKey(Math.floor(b.x) >> 4, Math.floor(b.z) >> 4))) { const m = b.kind.pet && !b.sit ? this.master(b.own) : null; if (m?.ground) this.put(b, { x: Math.floor(m.x), y: m.y, z: Math.floor(m.z) }, 3); continue; }
      if (b.kind.fish) this.swim(b, dt); else this.walk(b, dt);
    }
    if ((this.talk -= dt) <= 0) {
      this.talk = 4 + Math.random() * 7;
      const near = [...this.list.values()].filter(b => !b.hidden && !b.kind.fish && Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z) < 18);
      if (near.length) this.voice(near[Math.floor(Math.random() * near.length)]);
    }
  }
  private face(b: Beast, dx: number, dz: number, dt: number): number { const turn = between(Math.atan2(-dx, -dz) - b.yaw); b.yaw += turn * (1 - Math.exp(-dt * 7)); return Math.abs(turn); }
  private walk(b: Beast, dt: number): void {
    const slot = this.slot(b), boss = b.kind.pet && !b.sit ? this.master(b.own) : null;
    b.pitch = 0;
    // Un bloc est arrivé sur lui : il se range à côté.
    if (!this.free(b, b.x, b.y, b.z) && !this.put(b, { x: Math.floor(b.x), y: b.y, z: Math.floor(b.z) })) { b.hidden = true; return; }
    b.hidden = false;
    const ground = this.floor(b, b.x, b.y + 0.05, b.z, 0.12);
    if (this.wet(b.x, b.y + b.kind.tall * 0.5, b.z)) { b.vy = 0; b.y += dt * 1.4; }
    else if (ground === null && !this.wet(b.x, b.y, b.z)) {
      b.vy = Math.max(-18, b.vy - 22 * dt);
      const to = b.y + b.vy * dt, f = this.floor(b, b.x, b.y + 0.05, b.z, b.y - to + 0.1);
      if (f !== null && f >= to) { b.y = f; b.vy = 0; } else b.y = to;
      if (b.y < 0) this.put(b, b.home, 8);
    } else { b.vy = 0; if (ground !== null) b.y = ground; }

    let goal: Vec | null = null, speed = b.kind.speed, near = 0.25, heel = false;
    if (b.sit) { b.act = 'assis'; b.v = 0; if (b.joy > 0) b.still = 0; return; }
    if (b.fear > 0) { const a = Math.atan2(b.x - b.from.x, b.z - b.from.z) + Math.sin(b.seed) * 0.5; goal = { x: b.x + Math.sin(a) * 3, y: b.y, z: b.z + Math.cos(a) * 3 }; speed *= 2.6; }
    else if (boss) {
      const d = Math.hypot(boss.x - b.x, boss.z - b.z), up = Math.abs(boss.y - b.y);
      heel = true;
      if (boss.ground && (d > 18 || up > 7 || (b.stuck > 2.5 && d > 4)) && this.put(b, { x: Math.floor(boss.x) + (b.seed % 2 ? 1 : -1), y: boss.y, z: Math.floor(boss.z) + (b.seed % 3 - 1) }, 3)) { b.stuck = 0; b.still = 0; return; }
      if (d > (b.v > 0.1 ? 2 : 3.2)) { goal = boss; near = 1.9; speed = Math.min(7.5, 1.6 + d * 0.75); }
    } else if (b.quit !== slot) goal = this.goal(b, slot);

    const dx = goal ? goal.x - b.x : 0, dz = goal ? goal.z - b.z : 0, far = Math.hypot(dx, dz);
    if (!goal || far < near) {
      b.v = 0; b.still += dt; b.stuck = 0;
      // Content, ou près de son maître, il le regarde.
      const at = boss ?? (b.joy > 0 ? b.from : null);
      if (at && Math.hypot(at.x - b.x, at.z - b.z) > 0.4) this.face(b, at.x - b.x, at.z - b.z, dt * 0.5);
      b.act = b.kind.pet ? (b.still > 5 && b.joy <= 0 ? 'assis' : 'debout') : b.still > 1 && hash2(b.seed, slot % 1e6, 3) < 0.7 ? 'broute' : 'debout';
      return;
    }
    b.still = 0; b.act = 'marche';
    const off = this.face(b, dx, dz, dt), go = Math.min(far, speed * dt) * (off > 1.2 ? 0.15 : 1), nx = b.x + (dx / far) * go, nz = b.z + (dz / far) * go;
    if (!this.advance(b, nx, nz) && !(Math.abs(dx) > Math.abs(dz) ? this.advance(b, nx, b.z) || this.advance(b, b.x, nz) : this.advance(b, b.x, nz) || this.advance(b, nx, b.z))) {
      b.v = 0; b.stuck += dt;
      if (b.stuck > 0.5 && !heel && b.fear <= 0) { b.quit = slot; b.stuck = 0; }
      return;
    }
    b.stuck = Math.max(0, b.stuck - dt * 0.5); b.v = go / dt; b.step += go;
  }
  /** Avance d'un pas, en montant ou en descendant un bloc au plus. Jamais dans l'eau ni dans un trou. */
  private advance(b: Beast, x: number, z: number): boolean {
    if (x === b.x && z === b.z) return false;
    const f = this.floor(b, x, b.y + 1.05, z, b.kind.pet ? 3.1 : 2.2);
    if (f === null || !this.free(b, x, f, z) || (f > b.y + 0.05 && !this.free(b, b.x, f, b.z)) || this.wet(x, f + 0.1, z)) return false;
    // Une marche vers le bas : il descend une fois tout entier au-dessus.
    if (f < b.y - 0.05 && !this.free(b, x, b.y, z)) return false;
    b.x = x; b.z = z;
    if (Math.abs(f - b.y) > 0.01) { b.sink += f - b.y; b.y = f; }
    return true;
  }
  private swim(b: Beast, dt: number): void {
    const slot = this.slot(b);
    if (!this.wet(b.x, b.y + 0.1, b.z) && !this.put(b, { x: Math.floor(b.x), y: b.y, z: Math.floor(b.z) }, 2) && !this.put(b, b.home, 2)) { b.hidden = true; return; }
    b.hidden = false; b.act = 'marche';
    let goal = b.quit === slot ? null : this.goal(b, slot), speed = b.kind.speed;
    if (b.fear > 0) { goal = { x: b.x * 2 - b.from.x, y: b.y, z: b.z * 2 - b.from.z }; speed *= 2.5; }
    const d = goal ? Math.hypot(goal.x - b.x, goal.y - b.y, goal.z - b.z) : 0;
    b.step += dt * 1.2;
    if (!goal || d < 0.2) { b.v = 0.2; b.pitch *= 0.95; return; }
    const go = Math.min(d, speed * dt), x = b.x + ((goal.x - b.x) / d) * go, y = b.y + ((goal.y - b.y) / d) * go, z = b.z + ((goal.z - b.z) / d) * go, r = b.kind.r + 0.12;
    this.face(b, x - b.x, z - b.z, dt);
    if (![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([i, j]) => this.wet(x + i, y, z + j)) || !this.wet(x, y + 0.45, z) || IS_SOLID[this.world.get(Math.floor(x), Math.floor(y + 0.3), Math.floor(z))]) { if (b.fear <= 0) b.quit = slot; b.v = 0.2; return; }
    b.pitch = ((y - b.y) / Math.max(1e-4, go)) * 0.5; b.x = x; b.y = y; b.z = z; b.v = speed; b.step += go;
  }
}
