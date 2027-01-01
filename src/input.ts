import type { Intent } from './player';

export interface Actions {
  look(dx: number, dy: number): void;
  /** Point visé en pixels, ou null pour le centre de l'écran. */
  act(kind: 'break' | 'place' | 'pick' | 'light', at: { x: number; y: number } | null): void;
  toggleFly(): void;
  /** Aiguillage devant le train : voie de gauche (-1) ou de droite (1). */
  steer(side: -1 | 1): void;
  changeView(): void;
  library(): void;
  /** Outils « Construire ». */
  build(): void;
  /** Molette : vrai si elle vient de servir à l'outil en cours. */
  adjust(d: number): boolean;
  /** Joueurs et messages, dans une partie à plusieurs. */
  party(): void;
  /** Tourne d'un quart de tour l'objet visé, ou celui qu'on va poser. */
  turn(): void;
  map(): void;
  /** Annule le dernier coup, ou rétablit le dernier coup annulé. */
  undo(): void;
  redo(): void;
  /** Rapproche (> 1) ou éloigne (< 1) la vue. */
  zoom(ratio: number): void;
  slot(n: number): void;
  slotBy(d: number): void;
  pause(): void;
  /** La capture de la souris est refusée : prévenir le joueur que les gestes changent. */
  dragMode(): void;
}
const $ = (id: string) => document.getElementById(id)!;
const REPEAT = 230, HOLD = 380, SLOP = 9;

/** Transforme clavier, souris et doigts en intentions et en actions. Ne connaît rien au monde. */
export class Input {
  active = false;
  touch = matchMedia('(pointer: coarse)').matches;
  /** Vrai si le navigateur refuse de capturer la souris : on tourne alors la vue en glissant. */
  dragLook = false;
  private keys = new Set<string>();
  private stick = { x: 0, z: 0 };
  private held = { up: false, down: false };
  private cursor: { x: number; y: number } | null = null;
  private wasLocked = false;
  private lastSpace = 0;
  private timers = new Set<number>();
  private stops = new Set<() => void>();

  constructor(private canvas: HTMLCanvasElement, private on: Actions) {
    this.keyboard(); this.mouse(); this.touchView(); this.joystick(); this.buttons();
    // Dans un champ du menu, l'appui long doit pouvoir proposer « Coller ».
    addEventListener('contextmenu', e => { if (!(e.target instanceof Element && e.target.closest('input, textarea, .code'))) e.preventDefault(); });
    addEventListener('blur', () => this.release());
  }

  intent(): Intent {
    const k = (...c: string[]) => (c.some(x => this.keys.has(x)) ? 1 : 0);
    if (!this.active) return { x: 0, z: 0, up: false, down: false, fast: false };
    return {
      x: this.stick.x + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
      z: this.stick.z + k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp'),
      up: this.held.up || this.keys.has('Space'),
      down: this.held.down || k('ShiftLeft', 'ShiftRight', 'KeyC') > 0,
      fast: this.keys.has('KeyR') || Math.hypot(this.stick.x, this.stick.z) > 0.97,
    };
  }
  /** Zoom demandé au clavier : 1 pour se rapprocher, -1 pour s'éloigner. */
  zoomKeys(): number {
    const k = (...c: string[]) => (c.some(x => this.keys.has(x)) ? 1 : 0);
    return this.active ? k('KeyT', 'NumpadAdd') - k('KeyG', 'NumpadSubtract') : 0;
  }
  start(): void { this.active = true; if (!this.touch && !this.dragLook) void this.lock(); }
  stop(): void { this.active = false; this.release(); if (document.pointerLockElement) document.exitPointerLock(); }

  private release(): void {
    this.keys.clear(); this.held.up = this.held.down = false;
    this.timers.forEach(clearInterval); this.timers.clear();
    this.stops.forEach(f => f()); this.stops.clear();
  }
  private async lock(): Promise<void> {
    const attempt = async () => {
      const got = new Promise<void>((ok, no) => {
        const end = (f: () => void) => { document.removeEventListener('pointerlockchange', yes); document.removeEventListener('pointerlockerror', bad); f(); };
        const yes = () => end(ok), bad = () => end(() => no(new Error('refus')));
        document.addEventListener('pointerlockchange', yes); document.addEventListener('pointerlockerror', bad);
        setTimeout(bad, 1500);
      });
      try { await (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined); } catch { /* le refus passe aussi par l'événement */ }
      await got;
    };
    try { await attempt(); }
    catch {
      // Après Échap, le navigateur impose une courte attente avant de recapturer la souris.
      if (this.wasLocked) { await new Promise(r => setTimeout(r, 900)); if (!this.active) return; try { await attempt(); return; } catch { /* mode glisser */ } }
      if (this.active) { this.dragLook = true; document.body.classList.add('drag'); this.on.dragMode(); }
    }
  }

  private keyboard(): void {
    // event.code désigne la position de la touche : ZQSD sur AZERTY, WASD sur QWERTY.
    const row = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
    addEventListener('keydown', e => {
      if (!this.active) return;
      if (e.ctrlKey || e.metaKey) {
        // Ici la lettre compte, pas la position : Ctrl+Z est au même endroit que dans les autres logiciels, en AZERTY aussi.
        const k = e.key.toLowerCase();
        if (e.altKey || (k !== 'z' && k !== 'y')) return;
        e.preventDefault();
        if (k === 'y' || e.shiftKey) this.on.redo(); else this.on.undo();
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') { this.on.pause(); return; }
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.on.act('light', this.dragLook ? this.cursor : null);
      // La lettre compte, pas la position : M n'est pas au même endroit en AZERTY et en QWERTY.
      if (e.key.toLowerCase() === 'm') { e.stopImmediatePropagation(); this.on.map(); return; }
      if (e.key.toLowerCase() === 'o') { this.on.turn(); return; }
      if (e.key.toLowerCase() === 'j') { this.on.party(); return; }
      if (e.code === 'KeyX') { e.stopImmediatePropagation(); this.on.build(); return; }
      if (e.code === 'KeyB') { this.on.library(); return; }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.on.steer(-1);
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.on.steer(1);
      if (e.code === 'KeyV') this.on.changeView();
      if (e.code === 'KeyF') this.on.toggleFly();
      if (e.code === 'Space') { const t = performance.now(); if (t - this.lastSpace < 280) { this.on.toggleFly(); this.lastSpace = 0; } else this.lastSpace = t; }
      const n = row.indexOf(e.code);
      if (n >= 0) this.on.slot(n);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
  }

  private mouse(): void {
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) { this.wasLocked = true; if (!this.active) document.exitPointerLock(); }
      else if (this.active && !this.dragLook) this.on.pause();
    });
    const kinds = ['break', 'pick', 'place'] as const;
    addEventListener('mousemove', e => { this.cursor = { x: e.clientX, y: e.clientY }; });
    addEventListener('mousemove', e => { if (this.active && document.pointerLockElement && Math.abs(e.movementX) < 400) this.on.look(e.movementX, e.movementY); });
    addEventListener('mousedown', e => {
      if (!this.active || !document.pointerLockElement || e.button > 2) return;
      e.preventDefault();
      const kind = kinds[e.button];
      // La répétition d'abord : si l'action ouvre une fenêtre, stop() doit pouvoir l'arrêter.
      if (kind !== 'pick') { const t = setInterval(() => this.on.act(kind, null), REPEAT); this.timers.add(t); }
      this.on.act(kind, null);
    });
    addEventListener('mouseup', () => { this.timers.forEach(clearInterval); this.timers.clear(); });
    addEventListener('wheel', e => {
      if (!this.active || !e.deltaY) return;
      if (!e.ctrlKey) { if (!this.on.adjust(-Math.sign(e.deltaY))) this.on.slotBy(Math.sign(e.deltaY)); return; }
      // Ctrl + molette, ou pincement sur un pavé tactile : zoom du jeu au lieu de celui de la page.
      e.preventDefault();
      this.on.zoom(Math.exp(-Math.max(-20, Math.min(20, e.deltaY * (e.deltaMode ? 8 : 1))) * 0.01));
    }, { passive: false });
    // Mode de secours sans capture : glisser pour regarder, cliquer pour agir sous le curseur.
    let from: { x: number; y: number; moved: boolean } | null = null;
    this.canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || !this.active || !this.dragLook) return;
      from = { x: e.clientX, y: e.clientY, moved: false }; this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!from || e.pointerType !== 'mouse') return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) from.moved = true;
      if (from.moved) this.on.look(e.movementX * 1.6, e.movementY * 1.6);
    });
    this.canvas.addEventListener('pointerup', e => {
      if (from && e.pointerType === 'mouse' && !from.moved && e.button <= 2) this.on.act(kinds[e.button], { x: e.clientX, y: e.clientY });
      from = null;
    });
  }

  /** Doigt sur la vue : glisser = regarder, toucher = poser, appui long = casser. Deux doigts : zoomer. */
  private touchView(): void {
    const c = this.canvas;
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !this.touch) { this.touch = true; document.body.classList.add('touch'); } }, true);
    let id = -1, x = 0, y = 0, moved = false, broke = false, hold = 0;
    // Doigts posés sur la vue. Dès le deuxième, plus rien ne se pose ni ne se casse avant de les avoir tous levés.
    const fingers = new Map<number, { x: number; y: number }>();
    let gap = 0, pinching = false;
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); };
    const end = () => { clearTimeout(hold); clearInterval(hold); id = -1; };
    const lift = (e: PointerEvent) => { if (fingers.delete(e.pointerId)) { pinching = false; if (fingers.size >= 2) gap = spread(); } };
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || !this.active) return;
      this.stops.add(() => fingers.clear());
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) { c.setPointerCapture(e.pointerId); end(); gap = spread(); pinching = false; return; }
      id = e.pointerId; x = e.clientX; y = e.clientY; moved = broke = false; c.setPointerCapture(id);
      this.stops.add(end);
      hold = setTimeout(() => {
        broke = true; this.on.act('break', { x, y });
        hold = setInterval(() => this.on.act('break', { x, y }), REPEAT + 60);
      }, HOLD);
    });
    c.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId);
      if (f) { f.x = e.clientX; f.y = e.clientY; }
      if (f && fingers.size >= 2) {
        const now = spread();
        if (!pinching && Math.abs(now - gap) < SLOP) return;
        if (pinching) this.on.zoom(now / gap);
        pinching = true; gap = now;
        return;
      }
      if (e.pointerId !== id) return;
      const dx = e.clientX - x, dy = e.clientY - y;
      if (!moved && Math.hypot(dx, dy) < SLOP) return;
      if (!moved && !broke) clearTimeout(hold);
      moved = true; x = e.clientX; y = e.clientY;
      this.on.look(dx * 2.1, dy * 2.1);
    });
    c.addEventListener('pointerup', e => { lift(e); if (e.pointerId !== id) return; if (!moved && !broke && this.active) this.on.act('place', { x, y }); end(); });
    c.addEventListener('pointercancel', e => { lift(e); if (e.pointerId === id) end(); });
    // Safari iOS : empêche le zoom et le défilement pendant le jeu.
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (this.active) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', e => e.preventDefault());
  }

  private joystick(): void {
    const base = $('stick'), knob = $('knob');
    let id = -1;
    const move = (e: PointerEvent) => {
      const r = base.getBoundingClientRect(), max = r.width * 0.36;
      let dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
      const d = Math.hypot(dx, dy), k = d > max ? max / d : 1;
      dx *= k; dy *= k;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const dead = d < 7 ? 0 : 1;
      this.stick.x = (dx / max) * dead; this.stick.z = (dy / max) * dead;
    };
    const end = () => { id = -1; knob.style.transform = ''; this.stick.x = this.stick.z = 0; };
    base.addEventListener('pointerdown', e => { if (id !== -1) return; id = e.pointerId; base.setPointerCapture(id); this.stops.add(end); move(e); });
    base.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    for (const t of ['pointerup', 'pointercancel'] as const) base.addEventListener(t, e => { if (e.pointerId === id) end(); });
  }

  private buttons(): void {
    const hold = (el: HTMLElement, down: () => void, up: () => void) => {
      let id = -1, x = 0, y = 0;
      const end = () => { if (id === -1) return; id = -1; el.classList.remove('on'); up(); };
      el.addEventListener('pointerdown', e => { if (id !== -1 || !this.active) return; e.preventDefault(); id = e.pointerId; x = e.clientX; y = e.clientY; el.setPointerCapture(id); el.classList.add('on'); this.stops.add(end); down(); });
      // Le même doigt peut continuer à tourner la vue.
      el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; this.on.look((e.clientX - x) * 2.1, (e.clientY - y) * 2.1); x = e.clientX; y = e.clientY; });
      for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, e => { if (e.pointerId === id) end(); });
    };
    for (const kind of ['break', 'place'] as const) {
      let t = 0;
      hold($('b-' + kind), () => { t = setInterval(() => this.on.act(kind, null), REPEAT + 60); this.on.act(kind, null); }, () => clearInterval(t));
    }
    // Un toucher : un coup. Garder le doigt appuyé : les coups défilent.
    for (const kind of ['undo', 'redo'] as const) {
      let t = 0;
      hold($('b-' + kind), () => { this.on[kind](); t = setTimeout(() => { t = setInterval(() => this.on[kind](), 170); }, 480); }, () => { clearTimeout(t); clearInterval(t); });
    }
    hold($('b-up'), () => { this.held.up = true; }, () => { this.held.up = false; });
    hold($('b-down'), () => { this.held.down = true; }, () => { this.held.down = false; });
    // Dès que le doigt touche : en roulant, l'aiguillage arrive vite.
    for (const [id, side] of [['b-left', -1], ['b-right', 1]] as const) $(id).addEventListener('pointerdown', e => { e.preventDefault(); if (this.active) this.on.steer(side); });
    $('b-fire').addEventListener('click', () => this.on.act('light', null));
    $('b-turn').addEventListener('click', () => { if (this.active) this.on.turn(); });
    $('b-fly').addEventListener('click', () => { if (this.active) this.on.toggleFly(); });
    $('b-view').addEventListener('click', () => { if (this.active) this.on.changeView(); });
    $('b-map').addEventListener('click', () => { if (this.active) this.on.map(); });
    $('b-party').addEventListener('click', () => { if (this.active) this.on.party(); });
    $('b-pause').addEventListener('click', () => this.on.pause());
  }
}
