import * as THREE from 'three';
import { KINDS, type Animals, type Beast } from './animals';
import { boxes, type Box } from './avatar';
import { ANIMALS } from './blocks';
import { boxIcon } from './trainview';

/** Morceau d'un animal. Il tourne autour de (y, z) ; le côté dit quelle patte avance la première. */
enum Limb { Body, Fore, Hind, Head, Tail, Wing }
interface Piece { limb: Limb; y: number; z: number; side: number; boxes: Box[] }
const piece = (limb: Limb, y: number, z: number, side: number, ...list: Box[]): Piece => ({ limb, y, z, side, boxes: list });
const INK = 0x23222c, WHITE = 0xf7f3ea, PINK = 0xf0a8a0;
const eyes = (x: number, y: number, z: number, s = 0.07): Box[] => [[-x, y, z, 0.03, s, s, INK], [x, y, z, 0.03, s, s, INK]];
/** Quatre pattes : `x`, avant, arrière, épaisseur, hauteur ; bas de la patte d'une autre couleur. */
const legs = (x: number, fore: number, hind: number, w: number, h: number, c: number, foot: number): Piece[] =>
  [[-1, fore], [1, fore], [-1, hind], [1, hind]].map(([s, z]) => piece(z === fore ? Limb.Fore : Limb.Hind, h, z, z === fore ? s : -s, [s * x, h / 2 + 0.04, z, w, h - 0.08, w, c], [s * x, 0.05, z, w * 1.02, 0.1, w * 1.02, foot]));

const COATS: Record<string, number[][]> = {
  vache: [[0x7a4e34, WHITE], [0x2c2a33, WHITE], [0xc08a58, WHITE], [WHITE, 0x2c2a33]],
  mouton: [[0xf4f0e4], [0xf4f0e4], [0xd9d2c4], [0x8d7764], [0x4a454c]],
  poule: [[0xfbfaf4], [0xb9683a], [0xfbfaf4], [0x4b3a34]],
  poisson: [[0xff8a3c, WHITE], [0x4aa8e0, 0xf6dc6a], [0xf4c93c, WHITE], [0xe0594a, 0xffd0a8], [0x8c9cb0, 0xe4ebf2]],
  chien: [[0xc98a4a, WHITE], [0x4a3830, 0xc98a4a], [0xf0e4cc, 0xc98a4a], [0x8a8c96, WHITE]],
  chat: [[0xe09a4a, WHITE], [0x35333d, 0x35333d], [0x9a9ca6, WHITE], [WHITE, 0xe09a4a]],
};
/** Dessine un animal. L'avant est vers -z, l'origine entre ses pattes. */
function shape(word: string, coat: number[]): Piece[] {
  const [a, b = a] = coat;
  switch (word) {
    case 'vache': return [
      piece(Limb.Body, 0, 0, 0, [0, 0.84, 0.04, 0.62, 0.58, 1.1, a], [-0.3, 0.92, 0.22, 0.05, 0.3, 0.4, b], [0.3, 0.86, -0.18, 0.05, 0.34, 0.34, b], [0.08, 1.12, 0.1, 0.36, 0.04, 0.44, b], [0, 0.52, 0.34, 0.26, 0.1, 0.26, PINK]),
      piece(Limb.Head, 1.02, -0.5, 0, [0, 1.12, -0.7, 0.42, 0.42, 0.36, a], [0, 1.16, -0.87, 0.16, 0.34, 0.05, b], [0, 0.99, -0.9, 0.34, 0.16, 0.1, PINK], [-0.08, 1, -0.955, 0.05, 0.05, 0.02, 0x9c5a56], [0.08, 1, -0.955, 0.05, 0.05, 0.02, 0x9c5a56],
        [-0.27, 1.22, -0.6, 0.14, 0.1, 0.08, a], [0.27, 1.22, -0.6, 0.14, 0.1, 0.08, a], [-0.17, 1.38, -0.66, 0.07, 0.12, 0.07, 0xe6dcc4], [0.17, 1.38, -0.66, 0.07, 0.12, 0.07, 0xe6dcc4], ...eyes(0.205, 1.17, -0.78, 0.08)),
      ...legs(0.2, -0.38, 0.44, 0.18, 0.58, a, 0x4b4048),
      piece(Limb.Tail, 1.06, 0.6, 0, [0, 0.84, 0.63, 0.06, 0.46, 0.06, a], [0, 0.58, 0.63, 0.1, 0.14, 0.1, b]),
    ];
    case 'mouton': return [
      piece(Limb.Body, 0, 0, 0, [0, 0.72, 0.04, 0.66, 0.56, 0.9, a], [0, 0.74, 0.04, 0.72, 0.38, 0.76, a], [0, 1, 0.04, 0.46, 0.1, 0.66, a], [0, 0.72, 0.52, 0.16, 0.18, 0.1, a]),
      piece(Limb.Head, 0.86, -0.4, 0, [0, 0.94, -0.56, 0.3, 0.34, 0.32, 0xd8b79a], [0, 1.1, -0.5, 0.36, 0.16, 0.3, a], [-0.21, 0.98, -0.5, 0.14, 0.08, 0.1, 0xd8b79a], [0.21, 0.98, -0.5, 0.14, 0.08, 0.1, 0xd8b79a], [0, 0.84, -0.73, 0.12, 0.06, 0.03, PINK], ...eyes(0.145, 0.98, -0.64)),
      ...legs(0.19, -0.26, 0.34, 0.14, 0.46, 0xd8b79a, 0x4b4048),
    ];
    case 'poule': return [
      piece(Limb.Body, 0, 0, 0, [0, 0.34, 0.03, 0.28, 0.26, 0.38, a]),
      piece(Limb.Head, 0.42, -0.12, 0, [0, 0.55, -0.16, 0.17, 0.26, 0.16, a], [0, 0.55, -0.28, 0.09, 0.05, 0.1, 0xf0a030], [0, 0.48, -0.26, 0.06, 0.08, 0.05, 0xd83c34], [0, 0.71, -0.15, 0.05, 0.08, 0.14, 0xd83c34], ...eyes(0.085, 0.59, -0.2, 0.045)),
      piece(Limb.Wing, 0.44, 0, -1, [-0.16, 0.36, 0.05, 0.05, 0.18, 0.28, a]), piece(Limb.Wing, 0.44, 0, 1, [0.16, 0.36, 0.05, 0.05, 0.18, 0.28, a]),
      piece(Limb.Fore, 0.22, 0.02, -1, [-0.07, 0.11, 0.02, 0.04, 0.22, 0.04, 0xf0a030], [-0.07, 0.015, -0.02, 0.1, 0.03, 0.13, 0xf0a030]), piece(Limb.Fore, 0.22, 0.02, 1, [0.07, 0.11, 0.02, 0.04, 0.22, 0.04, 0xf0a030], [0.07, 0.015, -0.02, 0.1, 0.03, 0.13, 0xf0a030]),
      piece(Limb.Tail, 0.4, 0.2, 0, [0, 0.47, 0.25, 0.14, 0.2, 0.1, a]),
    ];
    case 'poisson': return [
      piece(Limb.Body, 0, 0, 0, [0, 0.15, -0.04, 0.13, 0.24, 0.36, a], [0, 0.15, -0.24, 0.1, 0.17, 0.08, a], [0, 0.15, -0.06, 0.14, 0.25, 0.07, b], [0, 0.31, 0, 0.03, 0.1, 0.18, b], ...eyes(0.065, 0.19, -0.2, 0.05)),
      piece(Limb.Tail, 0.15, 0.12, 0, [0, 0.15, 0.17, 0.08, 0.14, 0.12, a], [0, 0.15, 0.27, 0.04, 0.26, 0.12, b]),
    ];
    case 'chien': return [
      piece(Limb.Body, 0, 0, 0, [0, 0.46, 0.04, 0.3, 0.3, 0.64, a], [0, 0.44, -0.24, 0.32, 0.28, 0.14, b], [0, 0.58, -0.25, 0.33, 0.06, 0.12, 0xd8413c]),
      piece(Limb.Head, 0.6, -0.26, 0, [0, 0.74, -0.38, 0.32, 0.3, 0.28, a], [0, 0.67, -0.57, 0.16, 0.14, 0.16, b], [0, 0.72, -0.66, 0.08, 0.06, 0.04, INK], [0, 0.59, -0.6, 0.07, 0.03, 0.12, 0xe8747c], [-0.18, 0.78, -0.34, 0.07, 0.22, 0.14, b === WHITE ? a : b], [0.18, 0.78, -0.34, 0.07, 0.22, 0.14, b === WHITE ? a : b], [-0.08, 0.79, -0.525, 0.05, 0.07, 0.02, INK], [0.08, 0.79, -0.525, 0.05, 0.07, 0.02, INK]),
      ...legs(0.1, -0.2, 0.28, 0.1, 0.34, a, b),
      piece(Limb.Tail, 0.56, 0.34, 0, [0, 0.66, 0.4, 0.08, 0.26, 0.09, a], [0, 0.81, 0.4, 0.08, 0.06, 0.09, b]),
    ];
    default: return [
      piece(Limb.Body, 0, 0, 0, [0, 0.34, 0.02, 0.2, 0.22, 0.48, a], [0, 0.3, -0.18, 0.21, 0.18, 0.1, b], [0, 0.455, 0.02, 0.12, 0.02, 0.3, a]),
      piece(Limb.Head, 0.42, -0.2, 0, [0, 0.52, -0.3, 0.26, 0.22, 0.2, a], [0, 0.46, -0.41, 0.12, 0.08, 0.04, b], [0, 0.49, -0.435, 0.04, 0.03, 0.02, PINK], [-0.09, 0.66, -0.28, 0.07, 0.09, 0.05, a], [0.09, 0.66, -0.28, 0.07, 0.09, 0.05, a], [-0.07, 0.54, -0.405, 0.05, 0.06, 0.02, 0x4fae5a], [0.07, 0.54, -0.405, 0.05, 0.06, 0.02, 0x4fae5a]),
      ...legs(0.065, -0.15, 0.2, 0.075, 0.25, a, b),
      piece(Limb.Tail, 0.42, 0.25, 0, [0, 0.5, 0.27, 0.06, 0.24, 0.06, a], [0, 0.66, 0.29, 0.06, 0.12, 0.06, b]),
    ];
  }
}
const coatOf = (word: string, seed: number): number[] => COATS[word][Math.floor(seed / 7) % COATS[word].length];

/** Toutes les boîtes d'une sorte, ramenées à la taille d'une case : dessin de la barre et modèle tenu en main. */
function small(id: number, size: number): Box[] {
  const kind = KINDS[ANIMALS.indexOf(id)], list = shape(kind.word, COATS[kind.word][0]).flatMap(p => p.boxes), most = (a: number, s: number) => Math.max(...list.map(b => s * b[a] + b[a + 3] / 2));
  const long = most(2, 1) + most(2, -1), tall = most(1, 1), k = size / Math.max(long, tall * 1.15), mid = (most(2, 1) - most(2, -1)) / 2;
  return list.map(([x, y, z, w, h, d, c]) => [x * k, (y - tall / 2) * k + 0.4, (z - mid) * k, w * k, h * k, d * k, c]);
}
export const animalIcon = (id: number): HTMLCanvasElement => boxIcon(small(id, 1.15));
export const animalModel = (id: number): THREE.BufferGeometry => boxes(small(id, 0.42)).rotateY(Math.PI / 2).translate(0, -0.42, 0);

const VERT = /* glsl */ `
in vec3 color; in vec4 aLimb; out vec3 vC; out float vD;
uniform float uLeg, uHead, uTail, uSit, uWing; uniform vec3 uRump;
vec3 turnX(vec3 p, vec2 at, float a) { float s = sin(a), c = cos(a); vec2 q = p.yz - at; return vec3(p.x, at + vec2(q.x * c - q.y * s, q.x * s + q.y * c)); }
void main() {
  vec3 p = position; int m = int(aLimb.x + .5); vec2 at = aLimb.yz;
  if (m == 1 || m == 2) p = turnX(p, at, aLimb.w * uLeg);
  if (m == 3) p = turnX(p, at, uHead - uRump.x * uSit * .9);
  if (m == 4) { float s = sin(uTail), c = cos(uTail), z = p.z - at.y; p = vec3(p.x * c + z * s, p.y, at.y + z * c - p.x * s); }
  if (m == 5) { float a = aLimb.w * uWing, s = sin(a), c = cos(a), x = p.x - aLimb.w * .14, y = p.y - at.x; p = vec3(aLimb.w * .14 + x * c - y * s, at.x + x * s + y * c, p.z); }
  // Assis : l'arrière-train descend, les pattes avant restent droites.
  if (uSit > 0.) {
    if (m == 2) { p.y *= 1. - .6 * uSit; p.z -= .05 * uSit; }
    else if (m != 1) { p = turnX(p, uRump.yz, uRump.x * uSit); p.y -= uRump.y * .62 * uSit; }
  }
  vC = color; vec4 v = modelViewMatrix * vec4(p, 1.); vD = length(v.xyz); gl_Position = projectionMatrix * v;
}`;
const FRAG = /* glsl */ `
precision highp float; in vec3 vC; in float vD; out vec4 outColor; uniform vec3 uTone, uFog; uniform vec2 uFogRange;
void main() { outColor = vec4(mix(vC * uTone, uFog, smoothstep(uFogRange.x, uFogRange.y, vD)), 1.); }`;

interface Shown { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; shade: THREE.Mesh; tag: THREE.Sprite | null; name: string; sit: number; bow: number }
/** Affiche les animaux. Chacun est un seul objet : ses pattes bougent dans le shader. */
export class AnimalView {
  private shown = new Map<Beast, Shown>();
  private geo = new Map<string, THREE.BufferGeometry>();
  private disc = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  private dark = new THREE.MeshBasicMaterial({ color: 0x0c1a24, transparent: true, opacity: 0.28, depthWrite: false });
  constructor(private scene: THREE.Scene, private fog: { uFog: THREE.IUniform; uFogRange: THREE.IUniform }, private light: (x: number, y: number, z: number) => THREE.Color, private love: (x: number, y: number, z: number) => void) {}

  clear(): void { for (const b of [...this.shown.keys()]) this.drop(b); }
  hide(): void { for (const s of this.shown.values()) { s.mesh.visible = s.shade.visible = false; if (s.tag) s.tag.visible = false; } }
  private drop(b: Beast): void {
    const s = this.shown.get(b)!;
    this.scene.remove(s.mesh, s.shade); s.mesh.material.dispose(); this.untag(s); this.shown.delete(b);
  }
  private untag(s: Shown): void { if (s.tag) { this.scene.remove(s.tag); s.tag.material.map!.dispose(); s.tag.material.dispose(); s.tag = null; } }
  private model(b: Beast): THREE.BufferGeometry {
    const coat = coatOf(b.kind.word, b.seed), key = b.kind.word + coat.join();
    let g = this.geo.get(key);
    if (!g) {
      const parts = shape(b.kind.word, coat);
      g = boxes(parts.flatMap(p => p.boxes));
      g.setAttribute('aLimb', new THREE.Float32BufferAttribute(parts.flatMap(p => Array.from({ length: p.boxes.length * 24 }, () => [p.limb, p.y, p.z, p.side]).flat()), 4));
      this.geo.set(key, g);
    }
    return g;
  }
  private make(b: Beast): Shown {
    const u = (v: unknown) => ({ value: v });
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.fog, uTone: u(new THREE.Color()), uLeg: u(0), uHead: u(0), uTail: u(0), uSit: u(0), uWing: u(0),
      uRump: u(b.kind.word === 'chien' ? new THREE.Vector3(0.5, 0.3, 0.3) : new THREE.Vector3(0.5, 0.22, 0.22)) } });
    const mesh = new THREE.Mesh(this.model(b), mat), shade = new THREE.Mesh(this.disc, this.dark);
    mesh.rotation.order = 'YXZ'; shade.scale.setScalar(b.kind.r * 1.15); this.scene.add(mesh, shade);
    return { mesh, shade, tag: null, name: '', sit: b.act === 'assis' ? 1 : 0, bow: 0 };
  }
  update(dt: number, animals: Animals, eye: THREE.Vector3, time: number): void {
    const live = new Set(animals.list.values());
    for (const b of [...this.shown.keys()]) if (!live.has(b)) this.drop(b);
    for (const b of live) {
      let s = this.shown.get(b);
      if (!s) this.shown.set(b, (s = this.make(b)));
      s.mesh.visible = !b.hidden; s.shade.visible = !b.hidden && !b.kind.fish;
      if (b.hidden) { if (s.tag) s.tag.visible = false; continue; }
      const u = s.mesh.material.uniforms, k = 1 - Math.exp(-dt * 8), y = b.y - b.sink, pace = Math.min(1, b.v / b.kind.speed), quick = b.kind.r < 0.3 ? 9 : 5.5;
      s.sit += ((b.act === 'assis' ? 1 : 0) - s.sit) * k; s.bow += ((b.act === 'broute' ? 1 : 0) - s.bow) * k * 0.5;
      s.mesh.position.set(b.x, y + (b.joy > 0 ? Math.abs(Math.sin(b.joy * 9)) * 0.12 : 0), b.z); s.mesh.rotation.set(b.kind.fish ? b.pitch : 0, b.yaw, 0);
      s.shade.position.set(b.x, y + 0.015, b.z);
      u.uTone.value.copy(this.light(b.x, b.y + 0.5, b.z));
      u.uLeg.value = Math.sin(b.step * quick) * 0.6 * pace;
      u.uHead.value = s.bow * (b.kind.word === 'poule' ? -1.1 + Math.sin(time * 9) * 0.35 : -0.95 + Math.sin(time * 5 + b.seed) * 0.06) + (pace ? Math.sin(b.step * quick * 2) * 0.05 : Math.sin(time * 0.8 + b.seed) * 0.06);
      u.uTail.value = b.kind.fish ? Math.sin(b.step * 7) * 0.5 : Math.sin(time * (b.joy > 0 || (b.kind.word === 'chien' && b.note) ? 13 : 1.6) + b.seed) * (b.kind.pet ? 0.45 : 0.25);
      u.uWing.value = b.fear > 0 || b.sink < -0.1 ? Math.abs(Math.sin(time * 22)) * 1.1 : 0.04;
      u.uSit.value = s.sit;
      if (b.joy > 0 && Math.random() < dt * 7) this.love(b.x, y + b.kind.tall, b.z);
      if (b.name !== s.name) { this.untag(s); s.name = b.name; if (b.name) s.tag = this.label(b.name); }
      if (s.tag) {
        const d = eye.distanceTo(s.mesh.position), size = s.tag.material.map!.image as HTMLCanvasElement, q = 0.0052 * Math.max(1, d / 9);
        s.tag.visible = d < 22; s.tag.scale.set(size.width * q, size.height * q, 1); s.tag.position.set(b.x, y + b.kind.tall + 0.16, b.z);
      }
    }
  }
  private label(name: string): THREE.Sprite {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, font = `800 34px 'Nunito Variable', system-ui, sans-serif`;
    g.font = font; c.width = Math.ceil(g.measureText(name).width + 30); c.height = 48;
    g.fillStyle = 'rgb(16 40 60 / .72)'; g.beginPath(); g.roundRect(0, 0, c.width, 48, 16); g.fill();
    g.font = font; g.fillStyle = '#fffdf4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, c.width / 2, 26);
    const map = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    map.anisotropy = 4; s.center.set(0.5, 0); this.scene.add(s);
    return s;
  }
}
