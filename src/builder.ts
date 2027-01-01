import { AIR, BEDROCK, BLOCKS, IS_FREE, itemOf, PLANKS } from './blocks';
import type { Step } from './history';
import { MODELS } from './models';
import { hasText } from './objects';
import { copy, cuboid, cylinder, dome, drain, fills, hollow, level, line, LONG, mirrored, MOST, MOST_FILL, ordered, placed, reflect, remade, roof, rotated, touching, wall, type Cell, type Clip, type Fill, type Mirror } from './pattern';
import { facing } from './shapes';
import type { Vec, World } from './world';

export type ToolId = 'ligne' | 'mur' | 'sol' | 'boite' | 'rond' | 'tour' | 'dome' | 'toit' | 'remplacer' | 'vider' | 'aplanir' | 'combler' | 'assecher' | 'pipette' | 'copier' | 'coller' | 'miroir';
interface ToolInfo { name: string; /** Points à toucher. */ points: 1 | 2; /** On vise le bloc lui-même, pas la case devant lui. */ into?: true; help: [string, string?]; tall?: true; fill?: Fill[] }
export const TOOLS: Record<ToolId, ToolInfo> = {
  ligne: { name: 'Ligne', points: 2, help: ['Touche le début', 'Touche la fin'] },
  mur: { name: 'Mur', points: 2, tall: true, help: ['Touche le début du mur', 'Touche la fin du mur'] },
  sol: { name: 'Sol', points: 2, help: ['Touche un coin', 'Touche le coin opposé'] },
  boite: { name: 'Boîte', points: 2, tall: true, fill: ['murs', 'creux', 'plein'], help: ['Touche un coin', 'Touche le coin opposé'] },
  rond: { name: 'Rond', points: 2, fill: ['plein', 'creux'], help: ['Touche le centre', 'Touche le bord'] },
  tour: { name: 'Tour', points: 2, tall: true, fill: ['creux', 'plein'], help: ['Touche le centre', 'Touche le bord'] },
  dome: { name: 'Dôme', points: 2, fill: ['creux', 'plein'], help: ['Touche le centre', 'Touche le bord'] },
  toit: { name: 'Toit', points: 2, help: ['Touche un coin, en haut du mur', 'Touche le coin opposé'] },
  remplacer: { name: 'Remplacer', points: 1, into: true, help: ['Touche le mur à changer', 'Touche le coin opposé'] },
  vider: { name: 'Vider', points: 2, into: true, tall: true, help: ['Touche un coin de la zone', 'Touche le coin opposé'] },
  aplanir: { name: 'Aplanir', points: 2, into: true, help: ['Touche un coin, à la bonne hauteur', 'Touche le coin opposé'] },
  combler: { name: 'Combler', points: 1, into: true, help: ['Touche le fond ou le bord du trou'] },
  assecher: { name: 'Assécher', points: 1, into: true, help: ['Touche l\'eau à retirer'] },
  pipette: { name: 'Pipette', points: 1, into: true, help: ['Touche un bloc pour le prendre en main'] },
  copier: { name: 'Copier', points: 2, into: true, tall: true, help: ['Touche un coin, tout en bas', 'Touche le coin opposé'] },
  coller: { name: 'Coller', points: 1, help: ['Touche l\'endroit où la poser'] },
  miroir: { name: 'Miroir', points: 1, into: true, help: ['Touche le bloc du milieu'] },
};
const FILLS: Record<Fill, string> = { plein: 'Pleine', creux: 'Creuse', murs: 'Murs seuls' };
export interface Aimed extends Vec { id: number; nx: number; ny: number; nz: number }
/** Bouton de la barre d'outil. */
export interface Chip { id: string; text: string; on?: boolean; label?: string }

/**
 * Outils « Construire ». Garde les points touchés et les réglages, et dit quelles cases seraient écrites (`cells`).
 * Rien n'est écrit avant `commit()` ; la pose s'étale ensuite sur plusieurs images, en un seul coup à annuler.
 */
export class Builder {
  tool: ToolId | null = null;
  points: Vec[] = [];
  /** Case visée en ce moment, pour l'aperçu avant de toucher. */
  hover: Vec | null = null;
  /** Construction à coller : copie, modèle à soi ou modèle tout prêt. */
  clip: Clip | null = null;
  mirror: Mirror | null = null;
  /** Trop de cases : l'aperçu est vide et on le dit. */
  tooBig = false;
  private model: { i: number; size: number; turns: number; flip: boolean } | null = null;
  private tall = 4;
  private fill: Partial<Record<ToolId, Fill>> = {};
  private four = false;
  private zone = false;
  private inGround = false;
  private air = false;
  private lift = 0;
  private yaw = 0;
  private feet = 0;
  private source = AIR;
  private key = ''; private cache: Cell[] = [];
  private jobs: { list: Cell[]; i: number; pass: number; step: Step | null; notes: [number, number, number, string][]; count: number; dry: boolean }[] = [];
  private middle: Vec | null = null;
  constructor(private world: World, private held: () => number) {}
  /** Change de monde. La copie en cours est gardée : on peut la coller ailleurs. */
  attach(w: World): void { this.world = w; this.stop(); this.mirror = this.middle = null; this.jobs = []; }
  /** Le monde a changé sous l'aperçu. */
  refresh(): void { this.key = ''; }

  /** Assèche l'eau visée : premier point déjà touché, il reste à valider. */
  dry(hit: Aimed): void { this.start('assecher'); this.zone = false; this.touch(hit); }
  start(tool: ToolId): void { this.tool = tool; this.points = []; this.hover = null; this.lift = 0; this.key = ''; }
  stop(): void { this.tool = null; this.points = []; this.hover = null; this.key = ''; }
  paste(clip: Clip): void { this.clip = clip; this.model = null; this.start('coller'); }
  /** Modèle tout prêt : il se tourne tout seul face au joueur. */
  useModel(i: number): void { const m = MODELS[i]; this.model = { i, size: m.sizes?.[1] ?? 0, turns: 0, flip: false }; this.clip = m.make(this.model.size); this.start('coller'); }

  private get info(): ToolInfo { return TOOLS[this.tool!]; }
  get need(): number { return (this.tool === 'remplacer' || this.tool === 'combler' || this.tool === 'assecher') && this.zone ? 2 : this.info.points; }
  get complete(): boolean { return !!this.tool && this.points.length >= this.need; }
  /** L'outil agit dès qu'on touche : il n'y a rien à valider. */
  get direct(): boolean { return this.tool === 'pipette' || this.tool === 'miroir'; }
  get help(): string {
    const t = this.tool!;
    if (this.tooBig && t === 'assecher') return this.zone ? 'Trop d\'eau d\'un coup : rapproche les deux coins' : 'Cette eau est immense : touche « Une zone » pour en vider un morceau';
    if (this.tooBig) return 'Trop grand : rapproche les deux points';
    if (t === 'assecher') {
      if (this.complete) { const l = this.cells(); return !l.length ? 'Pas d\'eau ici : touche l\'eau elle-même' : l.some(c => c.id !== AIR) ? 'Une paroi de verre retiendra l\'eau autour. Touche Valider' : 'Toute cette eau s\'en va. Touche Valider'; }
      if (this.zone) return ['Touche un coin de la zone', 'Touche le coin opposé'][this.points.length];
    }
    if (t === 'combler') {
      const n = this.complete ? this.cells().length : 0;
      if (this.complete) return !n ? 'Rien à combler ici' : n >= MOST_FILL ? 'Trou immense : valide, puis recommence pour la suite' : 'Le terrain d\'origine revient. Touche Valider';
      if (this.zone) return ['Touche un coin, à côté du trou', 'Touche le coin opposé'][this.points.length];
    }
    if (this.complete) return t === 'copier' ? 'Règle la hauteur, puis touche Copier' : 'C\'est bon ? Touche Valider';
    if (!this.points.length && ['ligne', 'mur', 'sol', 'boite', 'rond', 'tour', 'dome'].includes(t) && !fills(this.held())) return `${BLOCKS[this.held()].name} : choisis plutôt un bloc plein`;
    return t === 'remplacer' && this.zone ? ['Touche un bloc à changer, dans un coin', 'Touche le coin opposé'][this.points.length] : this.info.help[this.points.length] ?? this.info.help[0];
  }
  get title(): string { return this.tool === 'coller' && this.clip?.name ? this.clip.name : this.info.name; }
  /** Dimensions de ce qui est montré. */
  get size(): string {
    const list = this.cells();
    if (!list.length || this.tool === 'remplacer' || this.tool === 'aplanir' || this.tool === 'combler' || this.tool === 'assecher') return list.length ? `${list.length} blocs` : '';
    const lo = { x: Infinity, y: Infinity, z: Infinity }, hi = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const c of list) for (const a of ['x', 'y', 'z'] as const) { lo[a] = Math.min(lo[a], c[a]); hi[a] = Math.max(hi[a], c[a]); }
    return `${hi.x - lo.x + 1} × ${hi.z - lo.z + 1}, haut de ${hi.y - lo.y + 1}`;
  }

  chips(): Chip[] {
    const t = this.tool, out: Chip[] = [];
    if (!t) return out;
    if (this.info.tall) out.push({ id: 'moins', text: '−', label: 'Moins haut' }, { id: 'plus', text: '+', label: 'Plus haut' });
    for (const f of this.info.fill ?? []) out.push({ id: 'f-' + f, text: t === 'rond' || t === 'dome' || t === 'tour' ? { plein: 'Plein', creux: 'Creux', murs: '' }[f] : FILLS[f], on: this.filled === f });
    if (t === 'toit') out.push({ id: 'deux', text: '2 pentes', on: !this.four }, { id: 'quatre', text: '4 pentes', on: this.four });
    if (['sol', 'boite', 'rond', 'mur', 'tour'].includes(t)) out.push({ id: 'sol', text: 'Dans le sol', on: this.inGround });
    if (t === 'remplacer') out.push({ id: 'touche', text: 'Tout le mur', on: !this.zone }, { id: 'zone', text: 'Une zone', on: this.zone });
    if (t === 'combler') out.push({ id: 'touche', text: 'Tout le trou', on: !this.zone }, { id: 'zone', text: 'Une zone', on: this.zone });
    if (t === 'assecher') out.push({ id: 'touche', text: 'Toute l\'eau', on: !this.zone }, { id: 'zone', text: 'Une zone', on: this.zone });
    if (t === 'coller') {
      out.push({ id: 'moins', text: '−', label: 'Descendre' }, { id: 'plus', text: '+', label: 'Monter' }, { id: 'tourne', text: 'Tourner' }, { id: 'retourne', text: 'Retourner' });
      if (this.model && MODELS[this.model.i].sizes) out.push({ id: 'court', text: 'Plus court' }, { id: 'long', text: 'Plus long' });
      if (!this.model) out.push({ id: 'air', text: 'Avec le vide', on: this.air }, { id: 'garder', text: 'Garder' });
    }
    if (t === 'miroir' && this.mirror) out.push({ id: 'axe', text: 'Autre sens' }, { id: 'arret', text: 'Arrêter le miroir' });
    return out;
  }
  private get filled(): Fill { return this.fill[this.tool!] ?? this.info.fill?.[0] ?? 'plein'; }
  /** Vrai si ce bouton a été compris ici. */
  press(id: string): boolean {
    const m = this.model;
    if (id === 'plus' || id === 'moins') { const k = id === 'plus' ? 1 : -1; if (this.tool === 'coller') this.lift = Math.max(-40, Math.min(60, this.lift + k)); else this.tall = Math.max(1, Math.min(80, this.tall + k)); }
    else if (id.startsWith('f-')) this.fill[this.tool!] = id.slice(2) as Fill;
    else if (id === 'deux' || id === 'quatre') this.four = id === 'quatre';
    else if (id === 'sol') { this.inGround = !this.inGround; this.points = []; }
    else if (id === 'touche' || id === 'zone') { this.zone = id === 'zone'; this.points = []; }
    else if (id === 'air') this.air = !this.air;
    else if (id === 'tourne' && this.clip) { if (m) m.turns++; else this.clip = rotated(this.clip); }
    else if (id === 'retourne' && this.clip) { if (m) m.flip = !m.flip; else this.clip = mirrored(this.clip); }
    else if ((id === 'court' || id === 'long') && m) { const s = MODELS[m.i].sizes!; m.size = s[Math.max(0, Math.min(s.length - 1, s.indexOf(m.size) + (id === 'long' ? 1 : -1)))]; this.clip = MODELS[m.i].make(m.size); }
    else if (id === 'axe' && this.mirror && this.middle) { const p = this.middle; this.mirror = this.mirror.axis === 'x' ? { axis: 'z', at: p.z } : { axis: 'x', at: p.x }; }
    else if (id === 'arret') { this.mirror = this.middle = null; this.points = []; }
    else return false;
    this.key = '';
    return true;
  }

  private spot(hit: Aimed): Vec {
    const into = this.info.into || (this.inGround && ['sol', 'boite', 'rond', 'mur', 'tour'].includes(this.tool!)) || (this.tool === 'coller' && this.model && MODELS[this.model.i].sunk);
    return into ? { x: hit.x, y: hit.y, z: hit.z } : { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
  }
  /** Regard du joueur, pour placer un modèle devant lui. */
  look(yaw: number, y: number): void { if (!this.points.length) { this.yaw = yaw; this.feet = Math.floor(y + 0.05); } }
  aim(hit: Aimed | null): void { this.hover = hit && this.spot(hit); }
  /** Ajoute un point ; une fois tous posés, le dernier se déplace. */
  touch(hit: Aimed): void {
    const p = this.spot(hit);
    if (this.points.length >= this.need) this.points.pop();
    if (!this.points.length) { this.source = this.world.get(p.x, p.y, p.z); if (this.tool === 'miroir') { this.middle = p; this.mirror = facing(this.yaw) > 1 ? { axis: 'x', at: p.x } : { axis: 'z', at: p.z }; } }
    this.points.push(p);
    // Le second point est plus haut ou plus bas : la hauteur suit.
    if (this.points.length === 2 && this.info.tall) { const dy = this.points[1].y - this.points[0].y; if (dy > 0) this.tall = dy + 1; }
  }
  /** Retire le dernier point. Faux s'il n'y en avait pas. */
  back(): boolean { this.key = ''; return !!this.points.pop(); }

  /** Cases à écrire, d'après les points touchés, puis la case visée. */
  cells(): Cell[] {
    if (!this.tool || this.direct) return [];
    // Chercher tout un mur à chaque mouvement coûterait trop : on attend qu'il soit touché.
    const p = this.points.length >= this.need || !this.hover || (this.tool === 'remplacer' && !this.zone) || this.tool === 'combler' || this.tool === 'assecher' ? this.points : [...this.points, this.hover], held = this.held();
    const key = [this.tool, held, p.map(q => `${q.x},${q.y},${q.z}`).join(';'), this.lift, this.mirror?.axis, this.mirror?.at, this.model ? `${facing(this.yaw)},${this.model.turns},${this.model.flip}` : '', this.points.length].join('|');
    if (key === this.key) return this.cache;
    this.key = key; this.tooBig = false;
    const far = p.length > 1 && Math.max(Math.abs(p[0].x - p[1].x), Math.abs(p[0].z - p[1].z)) > LONG;
    let list = p.length < this.need || far ? [] : this.shape(p, fills(held) ? held : PLANKS, held);
    if (this.mirror && this.tool !== 'copier' && this.tool !== 'combler' && this.tool !== 'assecher') { const all = new Map(list.map(c => [`${c.x},${c.y},${c.z}`, c])); for (const c of list) { const r = reflect(c, this.mirror), k = `${r.x},${r.y},${r.z}`; if (!all.has(k)) all.set(k, r); } list = [...all.values()]; }
    if (far || (list.length > MOST && this.tool !== 'combler' && this.tool !== 'assecher')) { this.tooBig = true; list = []; }
    return (this.cache = list);
  }
  private shape([a, b = a]: Vec[], id: number, held: number): Cell[] {
    const w = this.world, big = (Math.abs(a.x - b.x) + 1) * (Math.abs(a.z - b.z) + 1) * this.tall > MOST * 3;
    if ((big && this.info.tall) || (this.tool === 'dome' && Math.hypot(a.x - b.x, a.z - b.z) > 40)) { this.tooBig = true; return []; }
    switch (this.tool!) {
      case 'ligne': return line(a, b, id);
      case 'mur': return wall(a, b, this.tall, id);
      case 'sol': return cuboid(a, b, 1, id);
      case 'boite': return cuboid(a, b, this.tall, id, this.filled);
      case 'rond': return cylinder(a, b, 1, id, this.filled === 'plein');
      case 'tour': return cylinder(a, b, this.tall, id, this.filled === 'plein');
      case 'dome': return dome(a, b, id, this.filled === 'plein');
      case 'toit': return roof(a, b, held, this.four);
      case 'vider': return cuboid({ ...a, y: Math.min(a.y, b.y) }, b, this.tall, AIR).filter(c => w.get(c.x, c.y, c.z) !== AIR && w.get(c.x, c.y, c.z) !== BEDROCK);
      case 'copier': return cuboid({ ...a, y: Math.min(a.y, b.y) }, b, this.tall, AIR, 'murs');
      case 'combler': return hollow(w, a, this.points.length > 1 ? b : undefined);
      case 'assecher': { const l = drain(w, a, this.points.length > 1 ? b : undefined); if (!l) this.tooBig = true; return l ?? []; }
      case 'aplanir': return level(w, a, b);
      case 'remplacer': {
        const from = this.points.length ? this.source : w.get(a.x, a.y, a.z), kind = itemOf(from);
        if (from === AIR || from === BEDROCK) return [];
        const spots: Vec[] = this.zone ? cuboid({ ...a, y: Math.min(a.y, b.y) }, b, Math.abs(a.y - b.y) + 1, AIR).filter(c => itemOf(w.get(c.x, c.y, c.z)) === kind) : touching(w, a);
        return spots.flatMap(s => { const next = remade(w.get(s.x, s.y, s.z), held); return next < 0 || next === w.get(s.x, s.y, s.z) ? [] : [{ x: s.x, y: s.y, z: s.z, id: next }]; });
      }
      case 'coller': {
        const { clip, at } = this.landing(a);
        return clip ? placed(clip, at, this.air || !!this.model) : [];
      }
      default: return [];
    }
  }
  /** Construction tournée comme il faut, et case de son coin. */
  private landing(p: Vec): { clip: Clip | null; at: Vec } {
    let clip = this.clip;
    const y = p.y + this.lift;
    if (!clip) return { clip, at: p };
    if (!this.model) return { clip, at: { x: p.x - (clip.w >> 1), y, z: p.z - (clip.d >> 1) } };
    const { turns, flip, i } = this.model, d = facing(this.yaw), go = [2, 1, 3, 0];
    if (flip) clip = mirrored(clip);
    for (let k = go.indexOf(d) + turns; k > 0; k--) clip = rotated(clip);
    // Le devant du modèle est à l'endroit touché, le reste s'étend plus loin.
    const x0 = d === 0 ? p.x : d === 1 ? p.x - clip.w + 1 : p.x - (clip.w >> 1), z0 = d === 2 ? p.z : d === 3 ? p.z - clip.d + 1 : p.z - (clip.d >> 1);
    return { clip, at: { x: x0, y: (MODELS[i].sunk ? this.feet - 1 + this.lift : y) - (clip.base ?? 0), z: z0 } };
  }

  // ---- Valider ----
  /** Copie la zone choisie, et passe à l'outil Coller. */
  take(): Clip | null {
    if (this.tool !== 'copier' || !this.complete || this.tooBig) return null;
    const [a, b] = this.points, c = copy(this.world, { ...a, y: Math.min(a.y, b.y) }, b, this.tall);
    if (c.cells.length / 4 > MOST) return null;
    this.paste(c);
    return c;
  }
  /** Lance la pose. À appeler dans `history.run`. Renvoie le nombre de cases. */
  commit(): number {
    // L'eau a pu couler plus loin depuis l'aperçu.
    if (this.tool === 'assecher') this.key = '';
    const list = this.cells(), h = this.world.history;
    if (!this.complete || !list.length) return 0;
    const notes: [number, number, number, string][] = [];
    if (this.tool === 'coller') { const { clip, at } = this.landing(this.points[0]); for (const [x, y, z, t] of clip?.notes ?? []) notes.push([at.x + x, at.y + y, at.z + z, t]); }
    this.jobs.push({ list: ordered(list), i: 0, pass: 0, step: h.step, notes, count: 0, dry: this.tool === 'assecher' });
    this.points = []; this.key = '';
    return list.length;
  }
  /** De l'eau est en train d'être retirée : elle ne doit pas revenir pendant ce temps. */
  get drying(): boolean { return this.jobs.some(j => j.dry); }
  get busy(): boolean { return this.jobs.length > 0; }
  /** Pose pendant `budget` millisecondes. `done` : dernière case écrite. */
  update(budget: number, done: () => void): void {
    const end = performance.now() + budget, w = this.world, job = this.jobs[0];
    if (!job) return;
    w.history.within(job.step, () => {
      while (job.pass < 2) {
        while (job.i < job.list.length) {
          const c = job.list[job.i++];
          w.ensure(c.x >> 4, c.z >> 4);
          const now = w.get(c.x, c.y, c.z);
          // Enlever de l'eau ou poser dans une case occupée passe par le même chemin qu'un geste du joueur.
          if (now !== c.id && !(c.id === AIR && IS_FREE[now] && now === AIR)) w.apply(c);
          if (!(job.i & 31) && performance.now() > end) return;
        }
        // Second passage : une porte ou une torche a pu tomber avant que son appui soit là.
        job.pass++; job.i = 0;
      }
      for (const [x, y, z, t] of job.notes) if (hasText(w.get(x, y, z)) || t[0] === '\u0001') w.write(x, y, z, t);
      this.jobs.shift(); done();
    });
  }
  /** Arrête la pose d'un coup annulé. Vrai s'il restait des cases à écrire. */
  cancel(step: Step): boolean { const n = this.jobs.length; this.jobs = this.jobs.filter(j => j.step !== step); return this.jobs.length < n; }
}
