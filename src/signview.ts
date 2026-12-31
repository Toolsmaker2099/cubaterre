import * as THREE from 'three';
import { isSign, SIGN_CHARS, SIGN_LINES, signFace } from './objects';
import type { World } from './world';

const NEAR = 26, MOST = 32, W = 256, H = 144;
interface Shown { key: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> }

/** Texte des panneaux. Seuls les plus proches sont écrits, pour qu'un monde plein de panneaux reste fluide. */
export class SignView {
  private shown = new Map<string, Shown>();
  private geo = new THREE.PlaneGeometry(15 / 16, 8.4 / 16);
  private wait = 0;
  constructor(private scene: THREE.Scene, private light: (x: number, y: number, z: number) => THREE.Color) {}

  clear(): void { for (const k of [...this.shown.keys()]) this.drop(k); }
  /** Un texte ou un panneau vient de changer. */
  refresh(): void { this.wait = 0; }
  update(dt: number, w: World, x: number, y: number, z: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.3;
    const near = [...w.signs.values()].map(s => ({ s, d: Math.hypot(s[0] - x, s[1] - y, s[2] - z) })).filter(q => q.d < NEAR && isSign(w.get(q.s[0], q.s[1], q.s[2]))).sort((a, b) => a.d - b.d).slice(0, MOST);
    const want = new Set<string>();
    for (const { s: [sx, sy, sz, text] } of near) {
      const id = w.get(sx, sy, sz), key = `${sx},${sy},${sz},${id},${text}`;
      want.add(key);
      const f = signFace(id);
      let v = this.shown.get(key);
      if (!v) {
        const mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: this.write(text), transparent: true, depthWrite: false }));
        mesh.position.set(sx + f.x, sy + f.y, sz + f.z); mesh.rotation.y = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][f.d];
        this.scene.add(mesh); this.shown.set(key, (v = { key, mesh }));
      }
      v.mesh.material.color.copy(this.light(sx + 0.5 + (f.x - 0.5) * 2, sy + 0.5, sz + 0.5 + (f.z - 0.5) * 2));
    }
    for (const k of [...this.shown.keys()]) if (!want.has(k)) this.drop(k);
  }
  private drop(key: string): void {
    const v = this.shown.get(key)!;
    this.scene.remove(v.mesh); v.mesh.material.map!.dispose(); v.mesh.material.dispose(); this.shown.delete(key);
  }
  private write(text: string): THREE.CanvasTexture {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, lines = text.split('\n'), step = H / SIGN_LINES;
    c.width = W; c.height = H;
    // Encre sombre sur un voile clair : lisible quel que soit le fil du bois.
    g.fillStyle = 'rgb(255 246 222 / .72)'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2a180c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    // Peu de lignes ou des lignes courtes : on écrit plus gros.
    let size = Math.min(60, (H - 10) / lines.length);
    const font = () => { g.font = `800 ${size}px 'Nunito Variable', system-ui, sans-serif`; };
    font();
    size *= Math.min(1, (W - 20) / Math.max(1, ...lines.map(l => g.measureText(l).width))); font();
    const gap = Math.max(step * 0.9, size * 1.02);
    lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * Math.min(gap, H / lines.length), W - 12));
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
}
export const SIGN_HINT = `${SIGN_LINES} lignes de ${SIGN_CHARS} lettres au plus`;
