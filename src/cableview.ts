import * as THREE from 'three';
import { boxes, type Box } from './avatar';
import { BLOCKS, IS_ACTIVE } from './blocks';
import type { Circuit } from './circuit';
import { boxIcon } from './trainview';
import { aimParts } from './shapes';
import type { Vec, World } from './world';

const ORANGE = 0xee8130, DARK = 0x3a3d4c, STEEL = 0xaab2c2, YELLOW = 0xf4c93c;
/** Bobine de câble, avec une fiche au bout. */
const REEL: Box[] = [
  [0, 0.4, 0, 0.16, 0.8, 0.8, DARK], [0.44, 0.4, 0, 0.1, 0.8, 0.8, DARK], [0.22, 0.4, 0, 0.36, 0.58, 0.58, ORANGE], [0.22, 0.4, 0, 0.4, 0.4, 0.62, YELLOW],
  [0.22, 0.14, -0.44, 0.1, 0.1, 0.4, ORANGE], [0.22, 0.14, -0.7, 0.2, 0.2, 0.18, DARK], [0.16, 0.14, -0.84, 0.04, 0.06, 0.12, STEEL], [0.28, 0.14, -0.84, 0.04, 0.06, 0.12, STEEL],
];
export const cableModel = (): THREE.BufferGeometry => boxes(REEL).scale(0.4, 0.4, 0.4).translate(-0.06, -0.14, 0);
export const cableIcon = (): HTMLCanvasElement => boxIcon(REEL);

const MOST = 200, BITS = 8, FAR = 56;
/** Câbles, montrés seulement avec l'outil en main. Ils se voient à travers les murs. */
export class CableView {
  private mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false }), MOST * BITS);
  private ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1, 1.1, 1.1)), new THREE.LineBasicMaterial({ color: 0xffd257, depthTest: false }));
  private at = '';
  constructor(scene: THREE.Scene) {
    this.mesh.frustumCulled = this.ring.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = this.ring.visible = false; this.mesh.renderOrder = this.ring.renderOrder = 5;
    scene.add(this.mesh, this.ring);
  }
  /** `chosen` : commande choisie, dont on tire un câble. */
  update(show: boolean, w: World, c: Circuit, chosen: Vec | null, eye: Vec): void {
    this.mesh.visible = show; this.ring.visible = show && !!chosen;
    if (!show) { this.at = ''; return; }
    if (chosen) this.ring.position.set(chosen.x + 0.5, chosen.y + 0.5, chosen.z + 0.5);
    const at = [c.version, Math.round(eye.x / 8), Math.round(eye.z / 8)].join();
    if (at === this.at) return;
    this.at = at;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), color = new THREE.Color();
    let n = 0;
    for (const { from, to } of c.links().values()) {
      if (Math.hypot(from.x - eye.x, from.z - eye.z) > FAR) continue;
      const a = middle(w, from), on = IS_ACTIVE[w.peek(from.x, from.y, from.z)] === 1;
      for (const t of to) {
        if (n + BITS > MOST * BITS || !BLOCKS[w.peek(t.x, t.y, t.z)] || !c.linked(t)) continue;
        const b = middle(w, t), sag = Math.min(0.8, a.distanceTo(b) * 0.06), point = (k: number) => a.clone().lerp(b, k).add(new THREE.Vector3(0, -4 * sag * k * (1 - k), 0));
        for (let i = 0; i < BITS; i++) {
          const p = point(i / BITS), r = point((i + 1) / BITS), d = r.clone().sub(p), l = d.length();
          // Une perle plus grosse du côté de l'objet commandé montre le sens.
          const fat = i === BITS - 1 ? 0.13 : 0.055;
          m.compose(p.add(r).multiplyScalar(0.5), q.setFromUnitVectors(z, l ? d.divideScalar(l) : z), new THREE.Vector3(fat, fat, l * 1.02));
          this.mesh.setMatrixAt(n, m); this.mesh.setColorAt(n++, color.set(on ? 0x6dff7c : 0xff8a2a));
        }
      }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
/** Milieu de ce que l'on voit de l'objet. */
function middle(w: World, p: Vec): THREE.Vector3 {
  const all = aimParts(w.peek(p.x, p.y, p.z), w.near(p.x, p.y, p.z));
  if (!all.length) return new THREE.Vector3(p.x + 0.5, p.y + 0.5, p.z + 0.5);
  const e = (a: number) => (Math.min(...all.map(q => q.b[a])) + Math.max(...all.map(q => q.b[a + 3]))) / 32;
  return new THREE.Vector3(p.x + e(0), p.y + e(1), p.z + e(2));
}
