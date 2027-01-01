import * as THREE from 'three';
import { AIR, BLOCKS, DIRT, GLOWS, GRASS, IS_RAIL, IS_SHAPED, IS_WATER, LAYERS, LEAVES, LOG, PLACE, SAND, SNOW, STONE, WATER } from './blocks';
import { Caves, type Hollow } from './caves';
import { meshChunk } from './mesher';
import { hash2 } from './noise';
import { placeName } from './objects';
import type { Player } from './player';
import { CS, H, SEA } from './terrain';
import { PIXELS } from './textures';
import type { WorldView } from './view';
import { chunkKey, mod, World } from './world';

/**
 * Carte en relief. Le monde est sans limite : on dessine un disque autour du point regardé, en carrés de plus en plus
 * grands avec la distance (16 cases de côté chacun, une case valant 1 à 16 blocs). Près de la caméra, les morceaux du jeu
 * et ceux où le joueur a construit sont montrés tels quels ; plus loin, ses constructions gardent leur hauteur et leur couleur.
 */
const N = 16, ROOT = 256, SPLIT = 4, TRUE_REACH = 260, NEAR = 14, FAR = 900;
type RGB = readonly [number, number, number];
const SIDES = [[1, 0, 0.8], [-1, 0, 0.74], [0, 1, 0.88], [0, -1, 0.66]] as const;

/** Couleur moyenne d'une couche de texture. */
const layerColor = (layer: number): RGB => {
  const n = PIXELS.length / 4 / LAYERS, s = [0, 0, 0];
  let w = 0;
  for (let i = layer * n; i < (layer + 1) * n; i++) { const a = PIXELS[i * 4 + 3]; w += a; for (let k = 0; k < 3; k++) s[k] += PIXELS[i * 4 + k] * a; }
  return w ? [s[0] / w, s[1] / w, s[2] / w] : [128, 128, 128];
};
const tops: RGB[] = [], sides: RGB[] = [];
const hex = (c: number): RGB => [c >> 16, (c >> 8) & 255, c & 255];
const plain = (id: number) => IS_RAIL[id] || IS_SHAPED[id];
const topColor = (id: number): RGB => (tops[id] ??= plain(id) ? hex(BLOCKS[id].color) : layerColor(BLOCKS[id].top));
const sideColor = (id: number): RGB => (sides[id] ??= plain(id) ? hex(BLOCKS[id].color) : layerColor(BLOCKS[id].side));
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const VERT = /* glsl */ `
in vec4 aColor; out vec3 vC; out vec2 vP;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vC = aColor.rgb; vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** Le bord du disque se fond dans la brume. */
const FRAG = /* glsl */ `
precision highp float;
in vec3 vC; in vec2 vP; out vec4 outColor;
uniform vec2 uMid; uniform float uReach; uniform vec3 uMist; uniform float uAlpha;
void main() { outColor = vec4(mix(vC, uMist, smoothstep(uReach * .72, uReach * .97, distance(vP, uMid))), uAlpha); }`;
/** Fond de la carte du sous-sol. */
const DARK = new THREE.Color().setRGB(0.075, 0.13, 0.19);
/** Teinte des tunnels creusés, et des grottes d'origine. */
const DUG: RGB = [255, 206, 128], WILD: RGB = [126, 168, 206];

/** Vu du ciel, un morceau modifié par le joueur. */
interface Summary { /** Hauteur du dessus. */ y: Uint8Array; id: Uint16Array; /** Le dessus a été posé par le joueur. */ placed: Uint8Array; /** Un tronc d'origine est toujours là. */ trunk: Uint8Array }
/** Case de la carte. */
interface Cell { y: number; top: RGB; side: RGB; under: RGB; water: boolean }
interface Tile { meshes: THREE.Mesh[]; /** De quoi le refaire. */ want: Want; /** Morceaux modifiés pas encore résumés au moment du dessin. */ missing: number[]; used: number }
interface Want { s: number; x: number; z: number; d: number; real: boolean }

class Quads {
  pos: number[] = []; col: number[] = [];
  /** Quatre coins dans le sens direct. */
  add(p: number[], c: RGB, shade: number): void {
    this.pos.push(...p);
    const r = Math.min(255, c[0] * shade), g = Math.min(255, c[1] * shade), b = Math.min(255, c[2] * shade);
    for (let i = 0; i < 4; i++) this.col.push(r, g, b, 255);
  }
  top(x0: number, z0: number, x1: number, z1: number, y: number, c: RGB, shade = 1): void { this.add([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0], c, shade); }
  /** Paroi de la boîte x0..x1, z0..z1 du côté `side` de SIDES. */
  wall(side: number, x0: number, z0: number, x1: number, z1: number, lo: number, hi: number, c: RGB, k = 1): void {
    const [a, b] = side === 0 ? [[x1, z1], [x1, z0]] : side === 1 ? [[x0, z0], [x0, z1]] : side === 2 ? [[x0, z1], [x1, z1]] : [[x1, z0], [x0, z0]];
    this.add([a[0], lo, a[1], b[0], lo, b[1], b[0], hi, b[1], a[0], hi, a[1]], c, SIDES[side][2] * k);
  }
  box(x: number, z: number, r: number, lo: number, hi: number, c: RGB, lid = true): void {
    for (let s = 0; s < 4; s++) this.wall(s, x - r, z - r, x + r, z + r, lo, hi, c);
    if (lid) this.top(x - r, z - r, x + r, z + r, hi, c);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 12, ind = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) ind.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(Uint8Array.from(this.col), 4, true));
    g.setIndex(new THREE.BufferAttribute(ind, 1));
    return g;
  }
}

const $ = (id: string) => document.getElementById(id)!;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class WorldMap {
  open = false;
  private camera = new THREE.PerspectiveCamera(45, 1, 1, 4000);
  private mat: THREE.ShaderMaterial;
  /** Le sol vu en transparence, et les souterrains, dans la carte du sous-sol. */
  private veil: THREE.ShaderMaterial; private rock: THREE.ShaderMaterial;
  private sub = false; private caves!: Caves; private search: Generator<void> | null = null; private halls: THREE.Mesh[] = []; private empty = false;
  /** Hauteur du sol au-dessus du joueur s'il est sous terre. */
  private roof: number | null = null;
  private group = new THREE.Group();
  private marker = new THREE.Group();
  private arrow = new THREE.Group();
  private stem: THREE.Mesh;
  private pin = new THREE.Group(); private head = new THREE.Group(); private needlePin: THREE.Mesh;
  /** Endroit choisi pour se téléporter. */
  private spot: { x: number; y: number; z: number } | null = null;
  /** Copie du monde, en lecture seule : la carte peut préparer des morceaux lointains sans réveiller l'eau ni les trains du jeu. */
  private world!: World;
  private tiles = new Map<string, Tile>();
  private summaries = new Map<number, Summary>();
  /** Pour chaque taille de carré : ceux qui contiennent un morceau modifié. */
  private edited = new Map<number, Set<string>>();
  private at = { x: 0, y: 0, z: 0 };
  private dist = 130; private goal = 130; private pitch = 0.85; private yaw = 0;
  private turn = 0;
  private height = 1;
  /** Lieux remarquables ; `box` : étiquette à l'écran (gauche, haut, droite, bas), si elle s'y trouve. */
  private places: { x: number; y: number; z: number; name: string; tag: HTMLElement; wide: number; /** Sol au-dessus d'un lieu souterrain. */ roof: number | null; box: [number, number, number, number] | null }[] = [];
  /** Les autres joueurs, dans une partie à plusieurs. */
  mates: () => { id: number; name: string; x: number; y: number; z: number }[] = () => [];
  private friends = new Map<number, HTMLElement>();
  private dirty = true; private tick = 0;
  private keys = new Set<string>();
  private pane = $('map'); private label = $('map-me'); private needle = $('map-needle');

  constructor(private view: WorldView, private player: Player, private toggled: (open: boolean) => void, private go: (x: number, y: number, z: number) => void) {
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.FrontSide,
      // Les vrais morceaux passent devant là où les deux se touchent.
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
      uniforms: { uMid: { value: new THREE.Vector2() }, uReach: { value: 1 }, uMist: { value: new THREE.Color() }, uAlpha: { value: 1 } },
    });
    this.veil = this.mat.clone(); this.veil.transparent = true; this.veil.uniforms = { ...this.mat.uniforms, uAlpha: { value: 0.26 } };
    this.rock = this.mat.clone(); this.rock.uniforms = { ...this.mat.uniforms, uAlpha: { value: 1 } }; this.rock.polygonOffset = false;
    const flat = (color: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), transparent: true, depthTest: false, side: THREE.DoubleSide });
    const chevron = (k: number, color: number, order: number, y: number) => {
      const s = new THREE.Shape([[0, 1], [0.78, -0.8], [0, -0.38], [-0.78, -0.8]].map(([x, z]) => new THREE.Vector2(x * k, z * k - (k - 1) * 0.12)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), flat(color));
      m.position.y = y; m.renderOrder = order; return m;
    };
    this.arrow.add(chevron(1.42, 0x17324a, 11, 0), chevron(1.24, 0xfffdf4, 12, 0), chevron(0.9, 0xff5a1f, 13, 0));
    this.stem = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat(0xff5a1f)); this.stem.renderOrder = 10;
    this.marker.add(this.stem, this.arrow);
    // Épingle de l'endroit choisi.
    const ball = (r: number, color: number, order: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), flat(color)); m.renderOrder = order; return m; };
    this.head.add(ball(0.72, 0x17324a, 21), ball(0.62, 0xfffdf4, 22), ball(0.46, 0x2f6bff, 23));
    this.needlePin = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat(0x17324a)); this.needlePin.renderOrder = 20;
    this.pin.add(this.needlePin, this.head); this.pin.visible = false;
    this.group.add(this.marker, this.pin); this.group.visible = false; view.scene.add(this.group);
    this.camera.rotation.order = 'YXZ';
    this.gestures();
    $('map-close').addEventListener('click', () => this.close());
    $('map-find').addEventListener('click', () => this.find());
    $('map-go').addEventListener('click', () => { const s = this.spot; if (!s) return; this.close(); this.go(s.x, s.y, s.z); });
    $('map-north').addEventListener('click', () => { this.turn = Math.atan2(Math.sin(-this.yaw), Math.cos(-this.yaw)); });
    $('map-under').addEventListener('click', () => { this.dive(!this.sub); this.choose(null); });
    $('map-in').addEventListener('click', () => this.zoom(1.6));
    $('map-out').addEventListener('click', () => this.zoom(1 / 1.6));
    addEventListener('resize', () => { this.dirty = true; });
  }

  show(world: World): void {
    if (this.open) return;
    this.open = true; this.group.visible = true; this.pane.hidden = false;
    document.body.classList.add('mapping');
    this.world = new World(world.seed, world.edits, world.terrain.kind);
    this.caves = new Caves(new World(world.seed, world.edits, world.terrain.kind)); this.search = null; this.roof = this.cover(this.player);
    this.edited.clear(); this.places = [];
    for (const [key, blocks] of world.edits) {
      const x = (Math.floor(key / 65536) - 32768) * CS, z = ((key % 65536) - 32768) * CS;
      blocks.forEach((id, i) => {
        if (id !== PLACE) return;
        const px = x + (i % CS), py = Math.floor(i / (CS * CS)), pz = z + (Math.floor(i / CS) % CS), name = placeName(world.signs.get(`${px},${py},${pz}`)?.[3]), tag = document.createElement('div');
        const roof = this.cover({ x: px, y: py, z: pz });
        tag.textContent = name; tag.classList.toggle('deep', roof !== null); this.places.push({ x: px + 0.5, y: py + 1, z: pz + 0.5, name, tag, wide: 0, roof, box: null });
      });
      for (let s = CS; s <= ROOT; s *= 2) {
        let set = this.edited.get(s);
        if (!set) this.edited.set(s, (set = new Set()));
        set.add(`${Math.floor(x / s)},${Math.floor(z / s)}`);
      }
    }
    $('map-places').replaceChildren(...this.places.map(p => p.tag)); this.friends.clear();
    for (const p of this.places) p.wide = p.tag.offsetWidth;
    this.view.mapMode(true); this.dive(this.roof !== null); this.choose(null);
    this.find(); this.at = { x: this.player.x, y: this.sub ? this.player.y : this.roof ?? this.player.y, z: this.player.z };
    // Le haut de l'écran est la direction du regard ; la vue s'éloigne depuis le personnage.
    this.yaw = this.player.yaw; this.turn = 0;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.dist = Math.min(this.goal, 45);
    this.toggled(true);
  }
  close(): void {
    if (!this.open) return;
    this.open = false; this.group.visible = false; this.pane.hidden = true; this.keys.clear();
    document.body.classList.remove('mapping');
    for (const k of [...this.tiles.keys()]) this.drop(k);
    this.clearHalls(); this.search = null;
    this.summaries.clear(); this.world.chunks.clear();
    this.view.mapMode(false);
    this.toggled(false);
  }
  /** Hauteur du sol au-dessus de cet endroit s'il est bien sous terre, sinon null. */
  private cover(p: { x: number; y: number; z: number }): number | null {
    const x = Math.floor(p.x), y = Math.floor(p.y + 0.1), z = Math.floor(p.z), h = Math.max(SEA, this.world.terrain.height(x, z)) + 1;
    return h - y > 3 && this.caves.under(x, y, z) ? h : null;
  }
  /** Passe de la surface au sous-sol, ou l'inverse. */
  private dive(sub: boolean): void {
    this.sub = sub; this.dirty = true;
    for (const k of [...this.tiles.keys()]) this.drop(k);
    this.view.scene.background = sub ? DARK : this.view.mapSky;
    if (sub) this.goal = Math.min(this.goal, 90);
    if (sub && !this.search && !this.halls.length) { this.empty = false; this.search = this.dig(); }
    for (const m of this.halls) m.visible = sub;
    this.pane.classList.toggle('under', sub);
    $('map-under').textContent = sub ? 'Voir la surface' : 'Voir sous terre';
    this.hint();
  }
  private hint(): void { $('map-tip').textContent = this.sub ? (this.search ? 'Recherche des souterrains' : this.empty ? 'Aucun souterrain par ici' : 'Touche un souterrain pour t\'y téléporter') : 'Touche un endroit pour t\'y téléporter'; }
  private clearHalls(): void { for (const m of this.halls) { this.group.remove(m); m.geometry.dispose(); } this.halls = []; }
  /** Cherche les souterrains, puis les dessine, morceau par morceau. */
  private *dig(): Generator<void> {
    yield* this.caves.search(this.player);
    const at = new Set<string>();
    for (const l of this.caves.found.values()) for (const c of l) at.add(`${c.x},${c.y},${c.z}`);
    for (const [key, list] of this.caves.found) {
      const x = (Math.floor(key / 65536) - 32768) * CS, z = ((key % 65536) - 32768) * CS, m = new THREE.Mesh(this.hall(list, x, z, at), this.rock);
      m.position.set(x, 0, z); m.visible = this.sub; this.group.add(m); this.halls.push(m);
      yield;
    }
    this.empty = !this.halls.length;
  }
  /** Sol et parois des souterrains, vus de l'intérieur : sans plafond, on voit dedans d'en haut. */
  private hall(list: Hollow[], x0: number, z0: number, at: Set<string>): THREE.BufferGeometry {
    const q = new Quads(), caves = this.caves;
    for (const { x, y, z, id, dug } of list) {
      const a = x - x0, b = z - z0, paint = (c: RGB): RGB => mix(c, dug ? DUG : WILD, dug ? 0.5 : 0.42), grain = 1 + (hash2(y, x, z) - 0.5) * 0.1, low = caves.at(x, y - 1, z);
      if (!caves.open(low) && !at.has(`${x},${y - 1},${z}`)) q.top(a, b, a + 1, b + 1, y, paint(topColor(low)), grain * (dug ? 1.12 : 0.76));
      SIDES.forEach(([dx, dz], s) => {
        const n = caves.at(x + dx, y, z + dz);
        if (!caves.open(n)) q.wall(s ^ 1, a + dx, b + dz, a + dx + 1, b + dz + 1, y, y + 1, paint(sideColor(n)), grain * (dug ? 0.84 : 0.62));
      });
      if (IS_RAIL[id]) q.top(a + 0.12, b + 0.12, a + 0.88, b + 0.88, y + 0.1, [226, 92, 48]);
      else if (GLOWS[id]) q.box(a + 0.5, b + 0.5, 0.22, y, y + 0.7, [255, 240, 150]);
      else if (id !== AIR) q.box(a + 0.5, b + 0.5, 0.4, y, y + 0.8, topColor(id));
    }
    return q.geometry();
  }
  /** Revient sur le joueur. */
  private find(): void { this.seek = true; this.dirty = true; }
  private seek = false;
  private zoom(k: number): void { this.goal = clamp(this.goal / k, NEAR, FAR); this.dirty = true; }

  /** Pose l'épingle, ou l'enlève. */
  private choose(spot: { x: number; y: number; z: number } | null, name = ''): void {
    // Un lieu choisi : c'est son étiquette qui le montre.
    this.places.forEach(p => p.tag.classList.toggle('on', p === spot));
    this.spot = spot; this.pin.visible = !!spot && !name; this.dirty = true;
    if (spot) this.pin.position.set(Math.floor(spot.x) + 0.5, spot.y, Math.floor(spot.z) + 0.5);
    $('map-go').textContent = name ? `Aller à : ${name}` : 'Me téléporter ici';
    $('map-go').hidden = !spot; $('map-tip').hidden = !!spot;
  }
  /** Endroit de la carte sous le doigt. */
  private tap(px: number, py: number): void {
    const place = this.places.find(p => p.box && px > p.box[0] - 4 && px < p.box[2] + 4 && py > p.box[1] - 5 && py < p.box[3] + 8);
    if (place) { this.choose(place, place.name); return; }
    const r = this.pane.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2), this.camera);
    const mine = new Map<THREE.Object3D, Tile>();
    for (const t of this.tiles.values()) for (const m of t.meshes) if (m.visible) mine.set(m, t);
    const hit = ray.intersectObjects(this.sub ? this.halls : [...mine.keys(), ...this.view.shownMeshes()], false)[0];
    if (!hit || Math.hypot(hit.point.x - this.at.x, hit.point.z - this.at.z) > this.reach * 0.95) { this.choose(null); return; }
    // Une façade : on se pose devant, pas dedans.
    const p = hit.point.addScaledVector(hit.face!.normal, 0.02), x = Math.floor(p.x), z = Math.floor(p.z), tile = mine.get(hit.object);
    // Ce qui est dessiné au loin est approché : on repart du vrai sol, ou du toit là où le joueur a construit.
    const y = this.sub ? Math.floor(p.y) : !tile || tile.want.real ? p.y : this.world.edits.has(chunkKey(x >> 4, z >> 4)) ? H : Math.max(SEA, this.world.terrain.height(x, z)) + 1;
    this.choose({ x: p.x, y: Math.min(y, H), z: p.z });
    this.pin.position.y = p.y;
  }

  // ---- Gestes ----
  private rotate(dx: number, dy: number): void { this.turn = 0; this.yaw -= dx * 0.006; this.pitch = clamp(this.pitch + dy * 0.005, 0.3, 1.55); this.dirty = true; }
  /** Déplace la carte comme si le doigt la tenait. */
  private pan(dx: number, dy: number): void {
    const k = (2 * this.dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / innerHeight, a = -dx * k, b = (-dy * k) / Math.max(0.45, Math.sin(this.pitch));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.at.x += a * c + b * s; this.at.z += -a * s + b * c;
    this.seek = false; this.dirty = true;
  }
  private gestures(): void {
    const p = this.pane, down = new Map<number, { x: number; y: number }>();
    /** Un doigt posé, pas encore déplacé : c'est peut-être un simple toucher. */
    let still = false;
    p.addEventListener('pointerdown', e => {
      if (e.target instanceof Element && e.target.closest('button')) return;
      p.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      still = down.size === 1 && e.button === 0;
    });
    p.addEventListener('pointermove', e => {
      const f = down.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y, other = [...down].find(([id]) => id !== e.pointerId)?.[1];
      if (still && !other && Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 4 : 10)) return;
      still = false;
      if (other) {
        const ax = f.x - other.x, ay = f.y - other.y, bx = ax + dx, by = ay + dy, was = Math.max(20, Math.hypot(ax, ay)), now = Math.max(20, Math.hypot(bx, by));
        this.zoom(now / was); this.dist = this.goal;
        const a = Math.atan2(by, bx) - Math.atan2(ay, ax);
        this.turn = 0; this.yaw += Math.atan2(Math.sin(a), Math.cos(a));
        this.pan(dx / 2, dy / 2);
      } else if (e.pointerType === 'mouse' && (e.buttons & 6 || e.shiftKey)) this.pan(dx, dy);
      else this.rotate(dx, dy);
      f.x = e.clientX; f.y = e.clientY;
    });
    for (const t of ['pointerup', 'pointercancel'] as const) p.addEventListener(t, e => {
      const mine = down.delete(e.pointerId);
      if (mine && still && t === 'pointerup') this.tap(e.clientX, e.clientY);
      still = false;
    });
    p.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * 0.0025)); }, { passive: false });
    addEventListener('keydown', e => {
      if (!this.open || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape' || e.key.toLowerCase() === 'm') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.close(); return; }
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (e.code === 'Space') this.find();
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); down.clear(); });
  }

  // ---- Une image ----
  frame(dt: number): void {
    const k = (...c: string[]) => (c.some(x => this.keys.has(x)) ? 1 : 0), ease = 1 - Math.exp(-dt * 9);
    const right = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), ahead = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), near = k('KeyT', 'NumpadAdd') - k('KeyG', 'NumpadSubtract');
    if (right || ahead) this.pan(-right * dt * innerHeight * 0.7, ahead * dt * innerHeight * 0.7);
    if (near) this.zoom(Math.exp(near * dt * 1.8));
    const glide = (v: number, to: number, still: number) => { if (Math.abs(to - v) < still) return to; this.dirty = true; return v + (to - v) * ease; };
    this.dist = Math.exp(glide(Math.log(this.dist), Math.log(this.goal), 0.002));
    if (this.turn) { const t = Math.abs(this.turn) < 0.002 ? this.turn : this.turn * ease; this.yaw += t; this.turn -= t; this.dirty = true; }
    if (this.seek) { this.at.x = glide(this.at.x, this.player.x, 0.02); this.at.z = glide(this.at.z, this.player.z, 0.02); }
    const home = Math.hypot(this.at.x - this.player.x, this.at.z - this.player.z) < 4;
    this.at.y = glide(this.at.y, this.sub ? this.player.y + 1 : home ? (this.roof ?? this.player.y) + 1 : Math.max(SEA, this.world.terrain.height(Math.floor(this.at.x), Math.floor(this.at.z))) + 1, 0.02);
    if (this.sub && this.search) { const end = performance.now() + 7; this.dirty = true; do if (this.search.next().done) { this.search = null; this.hint(); } while (this.search && performance.now() < end); }
    if (!this.dirty) { this.tagMates(); return; }
    this.dirty = false;
    this.place();
    this.stream(8);
    this.view.renderMap(this.camera);
    this.tag(); this.tagPlaces(); this.tagMates();
  }
  private place(): void {
    const c = this.camera, w = this.view.camera.aspect;
    c.aspect = w; c.fov = w < 1 ? 62 : 45; c.near = Math.max(0.3, this.dist * 0.04); c.far = this.dist * 5 + 400; c.updateProjectionMatrix();
    this.height = innerHeight;
    // Un relief entre la caméra et le point regardé : on passe au-dessus.
    let p = this.pitch;
    for (; ; p += 0.05) {
      c.position.set(this.at.x + Math.sin(this.yaw) * Math.cos(p) * this.dist, this.at.y + Math.sin(p) * this.dist, this.at.z + Math.cos(this.yaw) * Math.cos(p) * this.dist);
      if (this.sub || p > 1.5 || c.position.y > Math.max(SEA, this.world.terrain.height(Math.floor(c.position.x), Math.floor(c.position.z))) + 4) break;
    }
    c.rotation.set(-p, this.yaw, 0); c.updateMatrixWorld();
    const u = this.mat.uniforms;
    u.uMid.value.set(this.at.x, this.at.z); u.uReach.value = this.reach; u.uMist.value.copy(this.view.scene.background as THREE.Color);
    // Repère du joueur : toujours de la même taille à l'écran, et visible à travers le relief.
    const { x, z, yaw } = this.player, y = this.sub ? this.player.y : this.roof ?? this.player.y, size = c.position.distanceTo(new THREE.Vector3(x, y, z)) * (w < 1 ? 0.042 : 0.034), up = 2.2 + size * 1.3;
    this.marker.position.set(x, y, z); this.stem.scale.set(size * 0.13, up, size * 0.13);
    this.arrow.position.y = up; this.arrow.rotation.y = yaw; this.arrow.scale.setScalar(size);
    const far = c.position.distanceTo(this.pin.position) * (w < 1 ? 0.034 : 0.027);
    this.head.position.y = far * 1.9; this.head.scale.setScalar(far); this.needlePin.scale.set(far * 0.14, far * 1.9, far * 0.14);
    this.needle.style.transform = `rotate(${this.yaw}rad)`;
  }
  private get reach(): number { return clamp(this.dist * 1.7, 180, 1100); }

  /** Étiquette du repère ; hors de l'écran, elle reste au bord, du bon côté. */
  private tag(): void {
    const v = new THREE.Vector3(this.player.x, this.marker.position.y + this.arrow.position.y, this.player.z).applyMatrix4(this.camera.matrixWorldInverse), behind = v.z > 0;
    v.applyMatrix4(this.camera.projectionMatrix);
    let x = v.x, y = v.y;
    if (behind) { const m = Math.max(Math.abs(x), Math.abs(y), 0.01); x = (-x / m) * 2; y = (-y / m) * 2; }
    const px = (x + 1) / 2 * innerWidth, py = (1 - y) / 2 * this.height - 30, qy = clamp(py, 70, this.height - 90), away = px < 10 || px > innerWidth - 10 || py < 30 || py > this.height - 50;
    const { x: wx, y: wy, z: wz } = this.player, deep = Math.round(this.world.terrain.height(Math.floor(wx), Math.floor(wz)) + 1 - wy);
    const text = away ? `Toi, à ${Math.round(Math.hypot(wx - this.at.x, wz - this.at.z))} blocs` : this.roof !== null ? `Toi, ${deep} blocs sous terre` : 'Toi';
    if (this.label.textContent !== text) this.label.textContent = text;
    const half = this.label.offsetWidth / 2 + 10, qx = clamp(px, half, innerWidth - half);
    this.label.style.transform = `translate(${qx}px, ${qy}px) translate(-50%, -100%)`;
  }

  /** Les autres bougent pendant qu'on regarde la carte : seule leur étiquette est déplacée, l'image n'est pas redessinée. */
  private tagMates(): void {
    const list = this.mates(), v = new THREE.Vector3();
    for (const [id, tag] of this.friends) if (!list.some(m => m.id === id)) { tag.remove(); this.friends.delete(id); }
    for (const m of list) {
      let tag = this.friends.get(m.id);
      if (!tag) { tag = document.createElement('div'); tag.className = 'mate'; this.friends.set(m.id, tag); $('map-places').append(tag); }
      if (tag.textContent !== m.name) tag.textContent = m.name;
      v.set(m.x, (this.sub ? m.y : this.cover(m) ?? m.y) + 2, m.z).project(this.camera);
      tag.hidden = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
      tag.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * this.height}px) translate(-50%, -100%)`;
    }
  }

  /** Étiquettes des lieux, les plus proches du centre d'abord ; quand deux se gênent, la suivante ne garde que son étoile. */
  private tagPlaces(): void {
    const v = new THREE.Vector3(), done: [number, number, number, number][] = [], far = (p: { x: number; z: number }) => Math.hypot(p.x - this.at.x, p.z - this.at.z);
    // Le repère du joueur reste dégagé : un lieu tout proche s'écrit en dessous.
    v.copy(this.marker.position).project(this.camera);
    const mx = ((v.x + 1) / 2) * innerWidth, my = ((1 - v.y) / 2) * this.height;
    v.copy(this.marker.position).setY(this.marker.position.y + this.arrow.position.y).project(this.camera);
    const top = ((1 - v.y) / 2) * this.height, me = [mx - 44, top - 58, mx + 44, Math.max(my, top + 26)];
    this.places.sort((a, b) => far(a) - far(b));
    this.places.forEach((p, i) => {
      v.set(p.x, this.sub ? p.y : p.roof ?? p.y, p.z).project(this.camera);
      const x = ((v.x + 1) / 2) * innerWidth;
      let y = ((1 - v.y) / 2) * this.height;
      p.box = null;
      const on = i < 80 && v.z < 1 && far(p) < this.reach * 0.95 && x > 0 && x < innerWidth && y > 20 && y < this.height + 20;
      p.tag.hidden = !on;
      if (!on) return;
      if (x + p.wide / 2 > me[0] && x - p.wide / 2 < me[2] && y - 6 > me[1] && y - 40 < me[3]) y = me[3] + 48;
      const fit = (w: number): [number, number, number, number] => [x - w / 2, y - 40, x + w / 2, y - 6], full = fit(p.wide);
      const small = done.some(d => d[0] < full[2] && d[2] > full[0] && d[1] < full[3] && d[3] > full[1]);
      p.box = small ? fit(34) : full; done.push(p.box);
      p.tag.classList.toggle('small', small);
      p.tag.style.transform = `translate(${x}px, ${y - 6}px) translate(-50%, -100%)`; p.tag.style.zIndex = String(80 - i);
    });
  }

  // ---- Choix des carrés ----
  private stream(budget: number): void {
    const end = performance.now() + budget, wants: Want[] = [], shown: string[] = [], games = new Set<number>(), R = this.reach;
    this.tick++;
    for (let z = Math.floor((this.at.z - R) / ROOT) * ROOT; z < this.at.z + R; z += ROOT) for (let x = Math.floor((this.at.x - R) / ROOT) * ROOT; x < this.at.x + R; x += ROOT)
      shown.push(...(this.visit(ROOT, x, z, wants) ?? []));
    for (const t of this.tiles.values()) t.meshes.forEach(m => { m.visible = false; });
    for (const k of shown) {
      if (k.startsWith('jeu')) { games.add(Number(k.slice(3))); continue; }
      this.tiles.get(k)!.meshes.forEach(m => { m.visible = true; });
    }
    this.view.showOnly(games);
    // Les grands carrés d'abord : la carte entière apparaît tout de suite, puis se précise.
    wants.sort((a, b) => b.s - a.s || a.d - b.d);
    for (const w of wants) { this.dirty = true; if (performance.now() > end) return; this.build(w); }
    for (const k of shown) for (const c of this.tiles.get(k)?.missing ?? []) {
      this.dirty = true;
      if (performance.now() > end) return;
      this.summarize(c);
    }
    // Tout est résumé : on refait ces carrés, sans jamais laisser de trou.
    for (const k of shown) {
      const t = this.tiles.get(k);
      if (!t?.missing.length) continue;
      this.dirty = true;
      if (performance.now() > end) return;
      this.drop(k); this.build(t.want); this.tiles.get(k)!.meshes.forEach(m => { m.visible = true; });
    }
    if (this.tiles.size > 900) for (const [k, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, 300)) if (t.used !== this.tick) this.drop(k);
  }
  /** Carrés à montrer dans cette zone, ou null s'il n'y a encore rien à montrer. */
  private visit(s: number, x: number, z: number, wants: Want[]): string[] | null {
    const gap = (v: number, a: number) => Math.max(a - v, 0, v - a - s);
    if (Math.hypot(gap(this.at.x, x), gap(this.at.z, z)) > this.reach) return [];
    const c = this.camera.position, d = Math.hypot(gap(c.x, x), gap(c.z, z), c.y - this.at.y);
    const chunk = s === CS ? chunkKey(x / CS, z / CS) : 0, made = this.edited.get(s)?.has(`${x / s},${z / s}`) ?? false;
    if (!this.sub && chunk && this.view.drawn(chunk)) return ['jeu' + chunk];
    const key = `${s},${x},${z}`, t = this.tiles.get(key);
    if (t) t.used = this.tick;
    if (s > CS && (d < SPLIT * s || (d < TRUE_REACH && (made || (!this.sub && this.playing(s, x, z)))))) {
      const h = s / 2, parts = [this.visit(h, x, z, wants), this.visit(h, x + h, z, wants), this.visit(h, x, z + h, wants), this.visit(h, x + h, z + h, wants)];
      if (parts.every(p => p)) return parts.flat() as string[];
    }
    if (!t) { wants.push({ s, x, z, d, real: !this.sub && s === CS && made }); return null; }
    return [key];
  }
  /** Le jeu a-t-il déjà dessiné un morceau de ce carré ? */
  private playing(s: number, x: number, z: number): boolean {
    for (let b = z / CS; b < (z + s) / CS; b++) for (let a = x / CS; a < (x + s) / CS; a++) if (this.view.drawn(chunkKey(a, b))) return true;
    return false;
  }
  private drop(key: string): void {
    this.tiles.get(key)?.meshes.forEach(m => { this.group.remove(m); m.geometry.dispose(); });
    this.tiles.delete(key);
  }

  // ---- Dessin d'un carré ----
  private build(want: Want): void {
    const { s, x, z, real } = want, missing: number[] = [], meshes = real ? this.real(x / CS, z / CS) : [new THREE.Mesh(this.draw(s, x, z, missing), this.sub ? this.veil : this.mat)];
    for (const m of meshes) { m.position.set(x, 0, z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); }
    this.tiles.set(`${s},${x},${z}`, { meshes, want, missing, used: this.tick });
  }
  private real(cx: number, cz: number): THREE.Mesh[] {
    // Les morceaux préparés servent aux voisins, mais on ne les garde pas tous.
    if (this.world.chunks.size > 160) this.world.chunks.clear();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.world.ensure(cx + i, cz + j);
    const geo = meshChunk(this.world, this.world.chunks.get(chunkKey(cx, cz))!);
    return (['opaque', 'cutout', 'water', 'glass'] as const).filter(p => geo[p]).map(p => { const m = new THREE.Mesh(geo[p]!, this.view.mats[p]); if (p === 'water') m.renderOrder = -0.5; return m; });
  }
  private summarize(key: number): void {
    if (this.summaries.has(key)) return;
    if (this.world.chunks.size > 160) this.world.chunks.clear();
    const { data } = this.world.ensure(Math.floor(key / 65536) - 32768, (key % 65536) - 32768), edits = this.world.edits.get(key)!, n = CS * CS;
    const s: Summary = { y: new Uint8Array(n), id: new Uint16Array(n), placed: new Uint8Array(n), trunk: new Uint8Array(n) };
    for (let i = 0; i < n; i++) {
      for (let y = H - 1; y >= 0; y--) {
        const id = data[i + y * n], mine = edits.get(i + y * n) === id;
        // Les arbres d'origine sont dessinés à part.
        if (id === AIR || ((id === LEAVES || id === LOG) && !mine)) { if (id === LOG) s.trunk[i] = 1; continue; }
        s.y[i] = y + 1; s.id[i] = id; s.placed[i] = mine && !IS_WATER[id] ? 1 : 0;
        break;
      }
    }
    this.summaries.set(key, s);
  }

  private natural(wx: number, wz: number, step: number): Cell {
    const t = this.world.terrain, h = t.height(wx, wz), id = t.surface(h, t.climate(wx, wz));
    if (h < SEA) return { y: SEA + 0.88, top: mix(mix(topColor(WATER), topColor(SAND), 0.18), topColor(SAND), 0.2 * Math.max(0, 1 - (SEA - h) / 8)), side: topColor(WATER), under: topColor(WATER), water: true };
    let top = topColor(id);
    // De très loin, les arbres ne sont plus dessinés un par un : la forêt teinte le sol.
    if (step > 4 && t.wooded(h, id)) top = mix(top, topColor(LEAVES), t.density(wx, wz) * (id === SNOW ? 9 : 22));
    return { y: h + 1, top, side: step > 1 && id === GRASS ? mix(sideColor(GRASS), topColor(GRASS), 0.45) : sideColor(id), under: topColor(id === GRASS ? DIRT : id === SNOW ? (h > 60 ? STONE : DIRT) : id), water: false };
  }
  /** Case de `step` blocs de côté dont le coin est en (x, z). */
  private cell(x: number, z: number, step: number, missing: Set<number>): Cell {
    const wx = x + (step >> 1), wz = z + (step >> 1), key = chunkKey(x >> 4, z >> 4);
    if (!this.world.edits.has(key)) return this.natural(wx, wz, step);
    const s = this.summaries.get(key);
    if (!s) { missing.add(key); return this.natural(wx, wz, step); }
    // Une construction assez large, ou une ligne de rails qui traverse la case, l'emporte sur le terrain.
    const count = new Map<number, number>();
    let n = 0, sum = 0;
    for (let c = 0; c < step; c++) for (let a = 0; a < step; a++) { const i = mod(x + a) + mod(z + c) * CS; if (s.placed[i]) { n++; sum += s.y[i]; count.set(s.id[i], (count.get(s.id[i]) ?? 0) + 1); } }
    if (n >= step) { const id = [...count].sort((a, b) => b[1] - a[1])[0][0]; return { y: sum / n, top: topColor(id), side: sideColor(id), under: sideColor(id), water: false }; }
    const i = mod(wx) + mod(wz) * CS, id = s.id[i], base = this.natural(wx, wz, step);
    // Sol d'origine intact : même dessin que partout ailleurs.
    if (IS_WATER[id] || (s.y[i] === base.y && !s.placed[i])) return IS_WATER[id] && !base.water ? { y: s.y[i] - 0.12, top: topColor(WATER), side: topColor(WATER), under: topColor(WATER), water: true } : base;
    return { y: s.y[i], top: topColor(id), side: sideColor(id), under: topColor(id === GRASS ? DIRT : id), water: false };
  }
  private draw(s: number, x: number, z: number, out: number[]): THREE.BufferGeometry {
    const q = new Quads(), step = s / N, W = N + 2, missing = new Set<number>(), cells: Cell[] = [];
    for (let b = -1; b <= N; b++) for (let a = -1; a <= N; a++) cells.push(this.cell(x + a * step, z + b * step, step, missing));
    const at = (a: number, b: number) => cells[a + 1 + (b + 1) * W];
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const c = at(a, b), x0 = a * step, z0 = b * step, x1 = x0 + step, z1 = z0 + step;
      const grain = c.water ? 1 : 1 + (hash2(5, x + x0, z + z0) - 0.5) * (step > 4 ? 0.04 : 0.08);
      let near = 0;
      SIDES.forEach(([dx, dz], side) => {
        const e = at(a + dx, b + dz), edge = a + dx < 0 || a + dx === N || b + dz < 0 || b + dz === N;
        if (e.y > c.y) near++;
        // Au bord, la paroi descend plus bas : le carré voisin peut être moins détaillé.
        const lo = Math.max(0, edge ? Math.min(c.y, e.y) - step * 2 - 1 : e.y);
        if (lo < c.y) {
          const cut = step === 1 ? Math.max(lo, c.y - 1) : lo;
          q.wall(side, x0, z0, x1, z1, cut, c.y, c.side, grain);
          if (cut > lo) q.wall(side, x0, z0, x1, z1, lo, cut, c.under, grain);
        }
        // À côté d'un morceau montré tel quel, plus haut que cette case : on ferme le jour entre les deux.
        if (edge && step > 1 && step <= 4) for (let i = 0; i < step; i++) {
          const wx = dx ? (dx > 0 ? x + x1 : x + x0 - 1) : x + x0 + i, wz = dz ? (dz > 0 ? z + z1 : z + z0 - 1) : z + z0 + i, n = this.cell(wx, wz, 1, missing);
          if (n.y > c.y) q.wall(side ^ 1, wx - x, wz - z, wx - x + 1, wz - z + 1, c.y, n.y, n.side, grain);
        }
      });
      if (c.water) {
        // L'eau est plate : une seule bande pour les cases qui se suivent.
        if (a && at(a - 1, b).water && at(a - 1, b).y === c.y && at(a - 1, b).top.every((v, i) => v === c.top[i])) continue;
        let end = a + 1;
        while (end < N && at(end, b).water && at(end, b).y === c.y && at(end, b).top.every((v, i) => v === c.top[i])) end++;
        // Un léger débord évite des points clairs entre deux bandes.
        q.top(x0, z0 - step * 0.02, end * step, z1 + step * 0.02, c.y, c.top);
      } else q.top(x0, z0, x1, z1, c.y, c.top, grain * (1 - near * 0.045));
    }
    // Sous terre, les arbres cacheraient les galeries.
    if (step <= 4 && !this.sub) this.trees(q, s, x, z, step);
    out.push(...missing);
    return q.geometry();
  }
  private trees(q: Quads, s: number, x: number, z: number, step: number): void {
    const t = this.world.terrain, leaves = topColor(LEAVES), bark = sideColor(LOG);
    if (t.kind === 'plat') return;
    for (let c = 0; c < s; c++) for (let a = 0; a < s; a++) {
      const wx = x + a, wz = z + c;
      if (!t.sprouts(wx, wz)) continue;
      const h = t.height(wx, wz), top = t.surface(h, t.climate(wx, wz));
      if (!t.wooded(h, top)) continue;
      const sum = this.summaries.get(chunkKey(wx >> 4, wz >> 4));
      if (sum && !sum.trunk[mod(wx) + mod(wz) * CS]) continue;
      const cold = top === SNOW, tall = t.trunk(wx, wz, cold), y = h + 1, u = a + 0.5, v = c + 0.5;
      if (step === 1) q.box(u, v, 0.5, y, y + (cold ? 2 : tall - 1), bark, false);
      if (cold) { q.box(u, v, 2.2, y + 1.5, y + tall - 2, leaves, true); q.box(u, v, 1.1, y + tall - 2, y + tall + 1, leaves); }
      else { q.box(u, v, 2.3, y + tall - 1, y + tall + 1.6, leaves); if (step < 4) q.box(u, v, 1.4, y + tall + 1.6, y + tall + 2.6, leaves); }
    }
  }
}
