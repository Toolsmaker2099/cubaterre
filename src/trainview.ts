import * as THREE from 'three';
import { boxes, type Box } from './avatar';
import { TRAIN } from './blocks';
import type { Ahead, Car, Pose3, Trains } from './trains';

const BODY = 0x2c5f8a, BODY_D = 0x1f4767, TRIM = 0xf4b63f, IRON = 0x3a3d4c, IRON_L = 0x5d6275, ROOF = 0xe8dcc0, RED = 0xe0593a, WOOD = 0xb67a4c, WOOD_D = 0x8a5638, WHEEL_R = 0.14;
/** Petite locomotive à cabine ouverte ; l'avant est vers -z, l'origine sur le dessus du rail. */
const LOCO: Box[] = [
  [0, 0.21, 0, 0.62, 0.08, 1.2, IRON], [0, 0.2, -0.62, 0.74, 0.12, 0.06, RED], [0, 0.2, 0.62, 0.74, 0.12, 0.06, RED],
  [0, 0.48, -0.26, 0.46, 0.46, 0.66, BODY], [0, 0.48, -0.26, 0.54, 0.32, 0.64, BODY], [0, 0.48, -0.6, 0.4, 0.4, 0.05, IRON_L], [0, 0.48, -0.635, 0.16, 0.16, 0.04, TRIM],
  [0, 0.48, -0.42, 0.56, 0.48, 0.05, TRIM], [0, 0.48, -0.12, 0.56, 0.48, 0.05, TRIM],
  [0, 0.82, -0.44, 0.17, 0.26, 0.17, IRON], [0, 0.98, -0.44, 0.27, 0.09, 0.27, RED], [0, 0.76, -0.14, 0.2, 0.13, 0.2, TRIM],
  [0, 0.27, 0.34, 0.8, 0.05, 0.56, WOOD_D], [0, 0.5, 0.08, 0.8, 0.44, 0.05, BODY_D],
  [-0.4, 0.46, 0.34, 0.05, 0.4, 0.56, BODY], [0.4, 0.46, 0.34, 0.05, 0.4, 0.56, BODY], [0, 0.46, 0.6, 0.8, 0.4, 0.05, BODY],
  [-0.4, 0.68, 0.34, 0.08, 0.05, 0.6, TRIM], [0.4, 0.68, 0.34, 0.08, 0.05, 0.6, TRIM], [0, 0.68, 0.6, 0.84, 0.05, 0.08, TRIM],
];
/** Wagon ouvert en bois : on peut y monter. */
const CART: Box[] = [
  [0, 0.21, 0, 0.62, 0.08, 1.16, IRON], [0, 0.2, -0.6, 0.3, 0.1, 0.08, IRON_L], [0, 0.2, 0.6, 0.3, 0.1, 0.08, IRON_L],
  [0, 0.27, 0, 0.8, 0.05, 1.1, WOOD_D],
  [-0.4, 0.44, 0, 0.06, 0.34, 1.12, WOOD], [0.4, 0.44, 0, 0.06, 0.34, 1.12, WOOD], [0, 0.44, -0.55, 0.8, 0.34, 0.06, WOOD], [0, 0.44, 0.55, 0.8, 0.34, 0.06, WOOD],
  [-0.4, 0.63, 0, 0.09, 0.05, 1.18, ROOF], [0.4, 0.63, 0, 0.09, 0.05, 1.18, ROOF], [0, 0.63, -0.55, 0.88, 0.05, 0.09, ROOF], [0, 0.63, 0.55, 0.88, 0.05, 0.09, ROOF],
  [-0.41, 0.44, -0.28, 0.07, 0.32, 0.07, RED], [-0.41, 0.44, 0.28, 0.07, 0.32, 0.07, RED], [0.41, 0.44, -0.28, 0.07, 0.32, 0.07, RED], [0.41, 0.44, 0.28, 0.07, 0.32, 0.07, RED],
];
const WHEELS: Box[] = [-0.36, 0.36].flatMap(z => [-0.33, 0.33].map((x): Box => [x, 0.16, z, 0.08, 0.3, 0.3, TRIM]));
const partsOf = (kind: number) => (kind === TRAIN ? LOCO : CART);

/** Modèle réduit tenu en main. */
export function carModel(kind: number): THREE.BufferGeometry { return boxes([...partsOf(kind), ...WHEELS]).scale(0.34, 0.34, 0.34).rotateY(Math.PI / 2).translate(0, -0.12, 0); }

export const carIcon = (kind: number): HTMLCanvasElement => boxIcon([...partsOf(kind), ...WHEELS]);
/** Dessin en volume pour la barre, vu de trois quarts avant. */
export function boxIcon(parts: Box[], size = 72): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const g = out.getContext('2d')!, k = size * 0.56, at = (x: number, y: number, z: number): [number, number] => [size * 0.5 + (x - z) * 0.8 * k, size * 0.64 + ((x + z) * 0.4 - y * 0.92) * k];
  const list = parts.map(([x, y, z, w, h, d, c]) => ({ x: -x, y, z: -z, w: w / 2, h: h / 2, d: d / 2, c }));
  list.sort((a, b) => a.x + a.z + a.y * 1.1 - b.x - b.z - b.y * 1.1);
  for (const b of list) {
    const face = (shade: number, p: [number, number][]) => {
      g.fillStyle = `rgb(${[16, 8, 0].map(s => Math.min(255, ((b.c >> s) & 255) * shade)).join(',')})`;
      g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    };
    const { x, y, z, w, h, d } = b;
    face(1.08, [at(x - w, y + h, z - d), at(x + w, y + h, z - d), at(x + w, y + h, z + d), at(x - w, y + h, z + d)]);
    face(0.9, [at(x - w, y + h, z + d), at(x + w, y + h, z + d), at(x + w, y - h, z + d), at(x - w, y - h, z + d)]);
    face(0.7, [at(x + w, y + h, z - d), at(x + w, y + h, z + d), at(x + w, y - h, z + d), at(x + w, y - h, z - d)]);
  }
  return out;
}

function wheelGeometry(): THREE.BufferGeometry {
  // Roue à dix pans : les rayons alternés rendent la rotation visible.
  const g = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.08, 10).toNonIndexed().rotateZ(Math.PI / 2), n = g.getAttribute('position').count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const tri = Math.floor(i / 3), side = tri < 20;
    c.setHex(side ? 0x4b4f60 : tri % 2 ? TRIM : 0xc98a22, THREE.LinearSRGBColorSpace);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

interface Model { root: THREE.Group; mat: THREE.MeshBasicMaterial; wheels: THREE.Mesh[] }
/** Affiche les voitures. Ne modifie jamais les trains. */
export class TrainView {
  private models = new Map<Car, Model>();
  private geo = new Map<number, THREE.BufferGeometry>();
  private wheel = wheelGeometry();
  private arrow = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
  private arrowKey = '';
  constructor(private scene: THREE.Scene, private lightAt: (x: number, y: number, z: number) => THREE.Color) { this.arrow.visible = false; this.arrow.frustumCulled = false; scene.add(this.arrow); }

  /** Flèche au sol le long de la voie choisie, verte tout droit et orange déviée. */
  showRoute(trains: Trains, next: Ahead | null): void {
    this.arrow.visible = !!next;
    const key = next ? `${next.x},${next.y},${next.z},${next.id}` : '';
    if (!next || key === this.arrowKey) { this.arrowKey = key; return; }
    this.arrowKey = key;
    // En bout de voie les points se répètent : on ne garde que ceux qui avancent.
    const pts = trains.route(next.x, next.y, next.z).filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[2] - all[i - 1][2]) > 0.02);
    const pos: number[] = [], ind: number[] = [], up = 0.05, n = pts.length;
    const side = (i: number, w: number) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, p = pts[i];
      pos.push(p[0] - (dz / l) * w, p[1] + up, p[2] + (dx / l) * w, p[0] + (dz / l) * w, p[1] + up, p[2] - (dx / l) * w);
    };
    const neck = Math.max(1, n - 6);
    for (let i = 0; i <= neck; i++) { side(i, 0.13); if (i) { const k = i * 2; ind.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    // La pointe suit elle aussi la voie, pour rester au-dessus d'une pente.
    for (let i = neck, m = pos.length / 3; i < n; i++, m += 2) { side(i, 0.4 * (1 - (i - neck) / Math.max(1, n - 1 - neck))); if (i > neck) ind.push(m - 2, m - 1, m, m - 1, m + 1, m); }
    this.arrow.geometry.dispose();
    this.arrow.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(ind);
    this.arrow.material.color.setHex(next.turned ? 0xff9a2e : 0x4df08a, THREE.LinearSRGBColorSpace);
  }

  clear(): void { for (const c of [...this.models.keys()]) this.drop(c); }
  private drop(c: Car): void { const m = this.models.get(c)!; this.scene.remove(m.root); m.mat.dispose(); this.models.delete(c); }
  private make(kind: number): Model {
    let g = this.geo.get(kind);
    if (!g) this.geo.set(kind, (g = boxes(partsOf(kind))));
    const root = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    root.rotation.order = 'YXZ'; root.add(new THREE.Mesh(g, mat));
    const wheels = [-0.36, 0.36].flatMap(z => [-0.33, 0.33].map(x => { const w = new THREE.Mesh(this.wheel, mat); w.position.set(x, WHEEL_R, z); root.add(w); return w; }));
    this.scene.add(root);
    return { root, mat, wheels };
  }
  sync(trains: Trains): void {
    const cars = trains.cars, live = new Set(cars);
    for (const c of [...this.models.keys()]) if (!live.has(c)) this.drop(c);
    for (const c of cars) {
      let m = this.models.get(c);
      if (!m) this.models.set(c, (m = this.make(c.kind)));
      if (!(m.root.visible = trains.loaded(c))) continue;
      const p: Pose3 = trains.pose(c), turn = -(trains.rolled.get(c) ?? 0) / WHEEL_R;
      m.root.position.set(p.x, p.y, p.z); m.root.rotation.set(p.pitch, p.yaw, 0);
      m.mat.color.copy(this.lightAt(p.x, p.y + 0.4, p.z));
      for (const w of m.wheels) w.rotation.x = turn;
    }
  }
}
