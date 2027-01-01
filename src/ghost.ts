import * as THREE from 'three';
import { AIR, BLOCKS, IS_SHAPED } from './blocks';
import type { Cell, Mirror } from './pattern';
import { drawParts, itemParts } from './shapes';
import { meanOf } from './textures';
import type { Vec } from './world';

const FULL = [0, 0, 0, 16, 16, 16];
/** Encombrement de chaque objet dans sa case, pour que l'aperçu d'une barrière ne soit pas un cube. */
const sizes = new Map<number, number[]>();
const bounds = (id: number): number[] => {
  if (!IS_SHAPED[id]) return BLOCKS[id].rail ? [0, 0, 0, 16, 2, 16] : FULL;
  let b = sizes.get(id);
  if (!b) { const all = itemParts(id); sizes.set(id, (b = all.length ? [0, 1, 2, 3, 4, 5].map(a => (a < 3 ? Math.max(0, Math.min(...all.map(p => p.b[a]))) : Math.min(16, Math.max(...all.map(p => p.b[a]))))) : FULL)); }
  return b;
};
/** Aperçu transparent de ce qui va être posé (sa couleur) ou enlevé (en rouge), et plan du miroir. */
export class Ghost {
  private mesh: THREE.InstancedMesh | null = null;
  private box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff }));
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(48, 40), new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  private dots: THREE.LineSegments[];
  private shown: Cell[] | null = null;
  private mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62 });
  constructor(private scene: THREE.Scene) {
    this.dots = [0x4df08a, 0xffb04a].map(color => new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.08, 1.08, 1.08)), new THREE.LineBasicMaterial({ color, depthTest: false })));
    this.box.visible = this.plane.visible = false; this.box.frustumCulled = false;
    for (const d of this.dots) { d.visible = false; d.renderOrder = 6; }
    scene.add(this.box, this.plane, ...this.dots);
  }
  /** `list` : même tableau tant que rien ne change. `erase` : montrer la zone sans la remplir. */
  update(list: Cell[], points: Vec[], mirror: Mirror | null, eye: Vec, zone: boolean, time: number, fine = false): void {
    this.dots.forEach((d, i) => { const p = points[i]; d.visible = !!p; if (p) d.position.set(p.x + 0.5, p.y + 0.5, p.z + 0.5); });
    this.plane.visible = !!mirror;
    if (mirror) { const x = mirror.axis === 'x'; this.plane.position.set(x ? mirror.at + 0.5 : eye.x, eye.y + 4, x ? eye.z : mirror.at + 0.5); this.plane.rotation.y = x ? Math.PI / 2 : 0; }
    this.mat.opacity = 0.58 + 0.1 * Math.sin(time / 260);
    if (list === this.shown) return;
    this.shown = list;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); this.mesh = null; }
    this.box.visible = list.length > 0;
    if (!list.length) return;
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity), at = new Map<string, number>();
    for (const c of list) { lo.min(new THREE.Vector3(c.x, c.y, c.z)); hi.max(new THREE.Vector3(c.x + 1, c.y + 1, c.z + 1)); at.set(`${c.x},${c.y},${c.z}`, c.id); }
    this.box.scale.copy(hi).sub(lo).addScalar(0.02); this.box.position.copy(lo).add(hi).multiplyScalar(0.5);
    if (zone) return;
    // Un objet qu'on va poser se dessine en détail : on voit de quel côté il est tourné.
    const parts = fine ? list.flatMap(c => drawParts(c.id, () => AIR).map(p => ({ x: c.x, y: c.y, z: c.z, id: c.id, b: p.b as readonly number[], tint: p.tex === undefined ? BLOCKS[c.id].color : meanOf(p.tex) }))) : null;
    // Seulement l'extérieur : l'intérieur d'un gros volume ne se verrait pas.
    const gone = list.every(c => c.id === AIR), full = (x: number, y: number, z: number) => { const id = at.get(`${x},${y},${z}`); return id !== undefined && (gone || (id !== AIR && !IS_SHAPED[id])); };
    const seen: { x: number; y: number; z: number; id: number; b?: readonly number[]; tint?: number }[] = parts ?? list.filter(c => (gone || c.id !== AIR) && !(full(c.x + 1, c.y, c.z) && full(c.x - 1, c.y, c.z) && full(c.x, c.y + 1, c.z) && full(c.x, c.y - 1, c.z) && full(c.x, c.y, c.z + 1) && full(c.x, c.y, c.z - 1)));
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat, Math.max(1, seen.length)), t = new THREE.Matrix4(), color = new THREE.Color();
    // Faces plus ou moins claires, pour lire le volume sans éclairage.
    const shade = [0.86, 0.8, 1.06, 0.6, 0.94, 0.72], n = m.geometry.getAttribute('position').count;
    m.geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => shade[Math.floor(i / 12)]), 3)); this.mat.vertexColors = true;
    m.count = seen.length; m.frustumCulled = false;
    seen.forEach((c, i) => {
      const b = c.b ?? (c.id === AIR ? FULL : bounds(c.id)), g = 0.012;
      t.makeScale((b[3] - b[0]) / 16 + g, (b[4] - b[1]) / 16 + g, (b[5] - b[2]) / 16 + g).setPosition(c.x + (b[0] + b[3]) / 32, c.y + (b[1] + b[4]) / 32, c.z + (b[2] + b[5]) / 32);
      m.setMatrixAt(i, t); m.setColorAt(i, color.setHex(c.id === AIR ? 0xff4a3a : c.tint ?? BLOCKS[c.id].color, THREE.LinearSRGBColorSpace).multiplyScalar((c.x + c.y + c.z) & 1 ? 1 : 0.94));
    });
    this.scene.add(m); this.mesh = m;
  }
  hide(): void { if (this.shown?.length || this.plane.visible || this.dots.some(d => d.visible)) this.update([], [], null, { x: 0, y: 0, z: 0 }, false, 0); }
}
