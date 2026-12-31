import * as THREE from 'three';
import { Avatar, boxes, type Pose } from './avatar';
import { BACKS, COLORS, EYEWEAR, HAIR_COLORS, HAIRS, HATS, hidesHair, OUTFITS, PRESETS, readLook, sameLook, SKINS, type Look } from './look';
import { local } from './storage';

const KEY = 'personnage', THUMB = 144, DAY = new THREE.Color(1, 1, 1), STAND: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true, flying: false };
type Shot = 'corps' | 'tete' | 'dos';
/** Cadrage des vignettes : hauteur visée, distance, rotation du personnage. */
const SHOTS: Record<Shot, [y: number, dist: number, yaw: number]> = { corps: [0.92, 4.1, Math.PI + 0.45], tete: [1.4, 2.4, Math.PI + 0.5], dos: [0.95, 3.8, 0.55] };

/** Petite scène 3D à part, ouverte seulement avec l'écran : un téléphone n'aime pas garder deux scènes en mémoire. */
class Preview {
  readonly canvas = document.createElement('canvas');
  private gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
  private cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  private stage = new THREE.Scene(); private booth = new THREE.Scene();
  private mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private avatar = new Avatar(); private model = new Avatar();
  private shot = new THREE.WebGLRenderTarget(THUMB, THUMB, { samples: 4 }); private pixels = new Uint8Array(THUMB * THUMB * 4);
  private yaw = Math.PI + 0.45; private hold = 0; private goal: number | null = null; private raf = 0; private last = performance.now();
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private watch = new ResizeObserver(() => this.fit());

  constructor(box: HTMLElement) {
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace; this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.stage.add(this.avatar.root, new THREE.Mesh(boxes([[0, -0.06, 0, 1.3, 0.12, 1.3, 0x6fb559], [0, -0.22, 0, 1.24, 0.2, 1.24, 0x8a5b3c]]), this.mat));
    this.booth.add(this.model.root);
    box.replaceChildren(this.canvas); this.watch.observe(box); this.fit();
    this.canvas.addEventListener('pointerdown', e => { this.canvas.setPointerCapture(e.pointerId); this.hold = 2.5; this.goal = null; });
    this.canvas.addEventListener('pointermove', e => { if (e.buttons) { this.yaw += e.movementX * 0.012; this.hold = 2.5; } });
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      if (this.goal !== null) this.yaw += (this.goal - this.yaw) * (1 - Math.exp(-dt * (this.calm ? 60 : 9)));
      if (this.hold > 0) this.hold -= dt; else { this.goal = null; if (!this.calm) this.yaw += dt * 0.6; }
      this.avatar.update(dt, { ...STAND, yaw: this.yaw }, DAY, null);
      this.look(0.86, 4.6); this.gl.render(this.stage, this.cam);
    };
    this.raf = requestAnimationFrame(frame);
  }
  private aspect = 1;
  private fit(): void {
    const b = this.canvas.parentElement!, w = b.clientWidth, h = b.clientHeight;
    if (w && h) { this.gl.setSize(w, h, false); this.aspect = w / h; }
  }
  private look(y: number, dist: number, aspect = this.aspect): void {
    // Cadre étroit : on recule pour que les bras ne sortent pas de l'image.
    this.cam.aspect = aspect; this.cam.updateProjectionMatrix();
    this.cam.position.set(0, y + dist * 0.16, dist / Math.min(1, aspect * 1.35)); this.cam.lookAt(0, y, 0);
  }
  dress(l: Look): void { this.avatar.dress(l); }
  /** Montre un moment le côté qui vient de changer, par le plus court chemin. */
  turn(shot: Shot): void {
    const to = SHOTS[shot][2]; this.hold = 3;
    this.goal = to + Math.round((this.yaw - to) / (2 * Math.PI)) * 2 * Math.PI;
  }
  draw(to: HTMLCanvasElement, l: Look, shot: Shot): void {
    const [y, dist, yaw] = SHOTS[shot];
    this.model.dress(l); this.model.update(0, { ...STAND, yaw }, DAY, null); this.look(y, dist, 1);
    this.gl.setRenderTarget(this.shot); this.gl.clear(); this.gl.render(this.booth, this.cam);
    this.gl.readRenderTargetPixels(this.shot, 0, 0, THUMB, THUMB, this.pixels); this.gl.setRenderTarget(null);
    const c = to.getContext('2d')!, img = c.createImageData(THUMB, THUMB), row = THUMB * 4;
    for (let i = 0; i < THUMB; i++) img.data.set(this.pixels.subarray((THUMB - 1 - i) * row, (THUMB - i) * row), i * row);
    c.putImageData(img, 0, 0);
  }
  close(): void {
    cancelAnimationFrame(this.raf); this.watch.disconnect(); this.shot.dispose();
    this.gl.dispose(); this.gl.forceContextLoss(); this.canvas.remove();
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e;
}
const TABS = ['Personnages', 'Visage', 'Tenue', 'Accessoires'] as const;
interface Choice { button: HTMLButtonElement; make(): Look; on(): boolean; picture?: HTMLCanvasElement; shot: Shot; shown(): Look }
type ColorKey = 'skin' | 'hairColor' | 'top' | 'pants' | 'shoes' | 'accent' | 'hatColor';

/** Écran « Mon personnage » du menu. Chaque choix est appliqué et enregistré tout de suite. */
export class CharacterScreen {
  private look: Look;
  /** Dernière apparence composée à la main : essayer un personnage tout prêt ne la fait pas perdre. */
  private mine: Look | null;
  private tab: (typeof TABS)[number] = 'Personnages';
  private choices: Choice[] = [];
  private preview: Preview | null = null;
  private dialog = el('dialog', { id: 'me' });
  private stage = el('div', { className: 'stage' }); private tabs = el('div', { className: 'tabs' }); private panel = el('div', { className: 'panel' });
  private note = el('p', { className: 'note' });
  private redraw = 0;

  constructor(opener: HTMLElement, private apply: (l: Look) => void) {
    let saved: { look?: unknown; mine?: unknown } = {};
    try { saved = JSON.parse(local.get(KEY) ?? '{}') ?? {}; } catch { /* donnée abîmée : explorateur */ }
    this.look = readLook(saved.look); this.mine = saved.mine ? readLook(saved.mine) : null;
    apply(this.look);
    const done = el('button', { type: 'button', className: 'done' }, 'Terminé'), title = el('h2', { id: 'me-title' }, 'Mon personnage');
    done.addEventListener('click', () => this.dialog.close());
    this.dialog.setAttribute('aria-labelledby', 'me-title');
    this.tabs.append(...TABS.map(t => { const b = el('button', { type: 'button' }, t); b.addEventListener('click', () => this.show(t)); return b; }));
    this.dialog.append(el('header', {}, title, done), this.stage, el('div', { className: 'choices' }, this.tabs, this.panel));
    document.body.append(this.dialog);
    opener.addEventListener('click', () => this.start());
    this.dialog.addEventListener('close', () => { cancelAnimationFrame(this.redraw); this.preview?.close(); this.preview = null; this.panel.replaceChildren(); this.choices = []; });
  }
  get open(): boolean { return this.dialog.open; }
  get current(): Look { return this.look; }

  private start(): void {
    this.dialog.showModal();
    try { this.preview = new Preview(this.stage); this.preview.dress(this.look); }
    catch (e) { console.warn(e); this.stage.replaceChildren(el('p', {}, "L'aperçu ne s'affiche pas sur cet appareil. Tes choix marchent quand même dans le jeu.")); }
    this.show(this.tab);
  }
  private set(l: Look, custom: boolean): void {
    this.look = l; if (custom) this.mine = l;
    local.set(KEY, JSON.stringify({ look: l, mine: this.mine }));
    this.apply(l); this.preview?.dress(l); this.sync();
  }

  private show(tab: (typeof TABS)[number]): void {
    this.tab = tab; this.choices = [];
    [...this.tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(TABS[i] === tab)));
    const kids: HTMLElement[] = [];
    if (tab === 'Personnages') {
      const mine = this.mine && !PRESETS.some(p => sameLook(p.look, this.mine!)) ? [{ name: 'Le mien', look: this.mine }] : [];
      kids.push(el('div', { className: 'tiles big' }, ...[...mine, ...PRESETS].map(p => this.tile(p.name, 'corps', () => p.look, () => p.look, false))),
        el('p', { className: 'note' }, 'Choisis un personnage, puis change ce que tu veux dans les autres onglets.'));
    } else if (tab === 'Visage') kids.push(...this.colors('Couleur de peau', 'skin', SKINS), ...this.options('Coiffure', 'hair', HAIRS, 'tete'), this.note, ...this.colors('Couleur des cheveux', 'hairColor', HAIR_COLORS));
    else if (tab === 'Tenue') kids.push(...this.options('Style', 'outfit', OUTFITS, 'corps'), ...this.colors('Haut', 'top', COLORS), ...this.colors('Pantalon', 'pants', COLORS), ...this.colors('Chaussures', 'shoes', COLORS), ...this.colors('Détails', 'accent', COLORS));
    else kids.push(...this.options('Sur la tête', 'hat', HATS, 'tete'), ...this.colors('Couleur du chapeau', 'hatColor', COLORS), ...this.options('Sur les yeux', 'eyes', EYEWEAR, 'tete'), ...this.options('Dans le dos', 'back', BACKS, 'dos'), ...this.colors('Cape et détails', 'accent', COLORS));
    this.panel.replaceChildren(...kids); this.panel.scrollTop = 0; this.sync();
  }
  private choice(button: HTMLButtonElement, make: () => Look, shown: () => Look, shot: Shot, custom: boolean, picture?: HTMLCanvasElement): HTMLButtonElement {
    button.addEventListener('click', () => { this.set(make(), custom); this.preview?.turn(shot); });
    this.choices.push({ button, make, shown, shot, picture, on: () => sameLook(make(), this.look) });
    return button;
  }
  private tile(name: string, shot: Shot, make: () => Look, shown = make, custom = true): HTMLButtonElement {
    const picture = this.preview ? el('canvas', { width: THUMB, height: THUMB }) : undefined;
    return this.choice(el('button', { type: 'button', className: 'tile' }, ...(picture ? [picture] : []), el('span', {}, name)), make, shown, shot, custom, picture);
  }
  private options<K extends 'hair' | 'outfit' | 'hat' | 'eyes' | 'back'>(title: string, key: K, list: Record<Look[K], string>, shot: Shot): HTMLElement[] {
    return [el('h3', {}, title), el('div', { className: 'tiles' }, ...(Object.keys(list) as Look[K][]).map(v => {
      const make = (): Look => ({ ...this.look, [key]: v });
      // Une coiffure se choisit tête nue, sinon le chapeau la cacherait.
      return this.tile(list[v], shot, make, () => (key === 'hair' ? { ...make(), hat: 'aucun' } : make()));
    }))];
  }
  private colors(title: string, key: ColorKey, list: [number, string][]): HTMLElement[] {
    return [el('h3', {}, title), el('div', { className: 'swatches' }, ...list.map(([c, name]) => {
      const b = el('button', { type: 'button', title: name }), make = (): Look => ({ ...this.look, [key]: c });
      b.setAttribute('aria-label', `${title} : ${name}`); b.style.setProperty('--c', '#' + c.toString(16).padStart(6, '0'));
      return this.choice(b, make, make, 'corps', true);
    }))];
  }
  private sync(): void {
    for (const c of this.choices) c.button.setAttribute('aria-pressed', String(c.on()));
    this.note.textContent = hidesHair(this.look) ? `${HATS[this.look.hat]} : il cache cette coiffure. Enlève-le dans « Accessoires » pour la voir.` : ''; this.note.hidden = !this.note.textContent;
    cancelAnimationFrame(this.redraw);
    this.redraw = requestAnimationFrame(() => { for (const c of this.choices) if (c.picture) this.preview?.draw(c.picture, c.shown(), c.shot); });
  }
}
