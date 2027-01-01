import { chunkKey, type World } from './world';

const MAX_STEPS = 100, MAX_CELLS = 80_000, OFFSET = 1 << 20, SPAN = 1 << 21;
const pack = (x: number, y: number, z: number) => ((x + OFFSET) * SPAN + z + OFFSET) * 128 + y;
const unpack = (k: number) => { const c = Math.floor(k / 128); return { x: Math.floor(c / SPAN) - OFFSET, y: k % 128, z: (c % SPAN) - OFFSET }; };

/** Partie d'un coup qui n'est pas un bloc (voiture d'un train, texte...). */
export interface Extra { undo(): void; redo(): void }
/** Un coup du joueur et toutes ses suites : explosion en chaîne, eau qui coule, rail qui tombe. */
export interface Step {
  /** Ce qu'il faut réécrire pour changer d'état : l'avant si le coup est fait, l'après s'il est annulé. */
  cells: Map<number, number>;
  extras: Extra[];
  /** Pile où se trouve le coup. null : pas encore commencé, ou oublié. */
  stack: Step[] | null;
  gone: boolean;
}

/**
 * Historique des coups, en mémoire seulement. World.apply() y note chaque bloc changé, dans le coup en cours (`step`).
 * Ce qui agit plus tard (mèche, eau) garde ce coup et le remet en place avec `within` au moment d'écrire.
 */
export class History {
  step: Step | null = null;
  /** Arrête ce qui est encore en route pour ce coup (mèches allumées). Vrai s'il y avait quelque chose. */
  cancel: (s: Step) => boolean = () => false;
  private done: Step[] = [];
  private undone: Step[] = [];
  private total = 0;
  private flipping: Step | null = null;
  constructor(private world: World) {}

  /** Coup que le prochain « annuler » ou « rétablir » va changer. */
  next(back: boolean): Step | null { return (back ? this.done : this.undone).at(-1) ?? null; }
  get canUndo(): boolean { return this.done.length > 0; }
  get canRedo(): boolean { return this.undone.length > 0; }
  /** Un coup est en train d'être annulé ou rétabli : ses suites sont déjà notées, elles ne doivent pas se rejouer. */
  get replaying(): boolean { return !!this.flipping; }
  get size(): number { return this.total; }

  /** Tout ce que `fn` change forme un seul coup. Un coup sans effet n'est pas gardé. */
  run<T>(fn: () => T): T {
    const s: Step = { cells: new Map(), extras: [], stack: null, gone: false };
    try { return this.within(s, fn); }
    finally {
      if (s.stack && !s.extras.length && s.cells.size < 16 && [...s.cells].every(([k, id]) => { const c = unpack(k); return this.world.get(c.x, c.y, c.z) === id; })) this.forget(s);
    }
  }
  /** Rattache au coup `s` ce que `fn` change. */
  within<T>(s: Step | null, fn: () => T): T {
    const before = this.step;
    this.step = s;
    try { return fn(); } finally { this.step = before; }
  }
  /** Ajoute au coup en cours une partie qui n'est pas un bloc. */
  also(e: Extra): void { const s = this.step; if (s && !this.flipping && this.open(s)) s.extras.push(e); }
  /** Dernier coup qui a changé cette case. */
  culprit(x: number, y: number, z: number): Step | null { const k = pack(x, y, z); return [...this.done].reverse().find(s => s.cells.has(k)) ?? null; }

  /** Appelé par World.apply(). */
  record(x: number, y: number, z: number, before: number, after: number): void {
    const s = this.step;
    if (!s || !this.open(s)) return;
    const k = pack(x, y, z);
    let was = before;
    // Un coup ancien qui agit après d'autres (mèche lente, eau) : on fait comme s'il était passé avant eux.
    if (s.stack && s.stack[s.stack.length - 1] !== s) {
      let first = true;
      for (let i = s.stack.indexOf(s) + 1; i < s.stack.length; i++) {
        const later = s.stack[i].cells, v = later.get(k);
        if (v === undefined) continue;
        if (first) was = v;
        first = false; later.set(k, after);
      }
    }
    if (!s.cells.has(k)) { s.cells.set(k, was); this.total++; this.trim(); }
  }

  /** Un autre joueur vient de changer cette case : annuler ne doit plus y toucher. */
  release(x: number, y: number, z: number): void {
    const k = pack(x, y, z);
    for (const s of [...this.done, ...this.undone]) if (s.cells.delete(k)) this.total--;
  }

  undo(): { x: number; y: number; z: number }[] | null { return this.flip(this.done, this.undone, true); }
  redo(): { x: number; y: number; z: number }[] | null { return this.flip(this.undone, this.done, false); }

  /** Remet les cases du coup dans l'autre état, en notant l'état quitté. Renvoie les cases concernées. */
  private flip(from: Step[], to: Step[], back: boolean): { x: number; y: number; z: number }[] | null {
    const s = from.pop();
    if (!s) return null;
    // Une explosion arrêtée en route ne se rejoue pas.
    const stopped = this.cancel(s), list = [...s.cells].map(([k, id]) => ({ ...unpack(k), id }));
    this.total -= s.cells.size;
    s.cells = new Map(); s.stack = null; this.flipping = s;
    // Le lieu peut être loin du joueur : ses morceaux doivent être chargés pour être lus et modifiés.
    for (const c of list) if (!this.world.chunks.has(chunkKey(c.x >> 4, c.z >> 4))) this.world.ensure(c.x >> 4, c.z >> 4);
    try {
      this.within(s, () => {
        // Second passage : un rail ou une porte a pu tomber pendant que son support n'était pas encore remis.
        for (let n = 0; n < 2; n++) for (const c of list) this.world.apply(c);
        if (back) for (const e of [...s.extras].reverse()) e.undo(); else for (const e of s.extras) e.redo();
      });
    } finally { this.flipping = null; }
    to.push(s); s.stack = to;
    if (stopped) while (this.undone.length) this.forget(this.undone[0]);
    this.trim();
    return list;
  }

  /** Range le coup dans l'historique à son premier effet. Faux s'il a été oublié. */
  private open(s: Step): boolean {
    if (s.gone) return false;
    if (s.stack || s === this.flipping) return true;
    while (this.undone.length) this.forget(this.undone[0]);
    this.done.push(s); s.stack = this.done;
    this.trim();
    return true;
  }
  private forget(s: Step): void {
    if (s.stack) s.stack.splice(s.stack.indexOf(s), 1);
    this.total -= s.cells.size;
    s.cells = new Map(); s.extras = []; s.stack = null; s.gone = true;
  }
  /** Garde l'historique léger : les coups les plus anciens sont oubliés, jamais le dernier. */
  private trim(): void { while (this.done.length > MAX_STEPS || (this.total > MAX_CELLS && this.done.length > 1)) this.forget(this.done[0]); }
}
