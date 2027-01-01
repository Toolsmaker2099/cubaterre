import * as THREE from 'three';
import { AIR, BLOCKS } from './blocks';
import { hash2 } from './noise';
import { NOTE } from './animals';
import { SKY } from './rules';
import { CS, H, SEA } from './terrain';
import { chunkKey, mod, type World } from './world';

/** Temps qu'il fait. Le réglage appartient au monde et se range comme les animaux : case (0, SKY, 0). */
export const SKIES = ['auto', 'soleil', 'pluie', 'neige', 'orage'] as const;
export type Sky = (typeof SKIES)[number];
export const skyOf = (w: World): Sky => { const s = w.signs.get(`0,${SKY},0`)?.[3].slice(1); return SKIES.find(k => k === s) ?? 'auto'; };
export const setSky = (w: World, s: Sky): void => w.write(0, SKY, 0, s === 'auto' ? '' : NOTE + s);

/** Une tranche de temps dure cinq minutes : tous les joueurs d'un monde ont la même, sans rien s'envoyer. */
const SPELL = 300;
export function spell(seed: number, seconds: number): Exclude<Sky, 'auto' | 'neige'> {
  const r = hash2(seed + 31, Math.floor(seconds / SPELL) % 1e6, 5);
  return r < 0.64 ? 'soleil' : r < 0.9 ? 'pluie' : 'orage';
}
/** Ici, la pluie tombe en neige, pas du tout (désert), ou normalement. */
export function fallAt(w: World, x: number, z: number): 'pluie' | 'neige' | 'rien' {
  const t = w.terrain, h = t.height(Math.floor(x), Math.floor(z));
  if (t.kind === 'neige') return 'neige';
  if (t.kind === 'desert') return 'rien';
  if (t.kind === 'montagnes' || t.kind === 'varie') {
    if (h > 60) return 'neige';
    if (t.kind === 'varie') { const c = t.climate(x, z); if (c < -0.24) return 'neige'; if (c > 0.26 && h > SEA + 1) return 'rien'; }
  }
  return 'pluie';
}

const BOX = 15, UP = 13, DOWN = 11;
interface Drop { x: number; y: number; z: number; roof: number; k: number }
export interface SkyHooks { thunder(distance: number): void; rain(volume: number): void }

/** Gouttes, flocons et éclairs autour de la caméra, et assombrissement du ciel. Ne change aucun bloc. */
export class Weather {
  /** Couverture du ciel, de 0 (bleu) à 1, et lueur d'un éclair. */
  grey = 0; flash = 0;
  now: Sky = 'soleil';
  /** Force de la pluie ici, de 0 à 1. */
  wet = 0;
  private white = 0;
  private drops: Drop[] = [];
  private mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xf4f0ff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  private struck = -1; private look = 0; private fall: ReturnType<typeof fallAt> = 'pluie';
  constructor(private scene: THREE.Scene, private on: SkyHooks, private count: number, private calm: boolean) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), count);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.bolt.visible = false; this.bolt.frustumCulled = false;
    this.scene.add(this.mesh, this.bolt);
  }
  hide(): void { this.mesh.visible = this.bolt.visible = false; this.on.rain(0); }
  /** Première case occupée en partant du ciel : rien ne tombe en dessous, même sous une verrière. */
  private roof(w: World, x: number, z: number): number {
    const X = Math.floor(x), Z = Math.floor(z), c = w.chunks.get(chunkKey(X >> 4, Z >> 4));
    if (!c) return H;
    for (let y = H - 1, i = mod(X) + mod(Z) * CS + y * CS * CS; y >= 0; y--, i -= CS * CS) { const id = c.data[i]; if (id !== AIR && (BLOCKS[id].solid || BLOCKS[id].pass === 'water')) return y + 1; }
    return 0;
  }
  private start(w: World, d: Drop, eye: THREE.Vector3, high: boolean): void {
    d.x = eye.x + (Math.random() - 0.5) * 2 * BOX; d.z = eye.z + (Math.random() - 0.5) * 2 * BOX; d.y = eye.y + (high ? UP : Math.random() * (UP + DOWN) - DOWN); d.k = Math.random(); d.roof = this.roof(w, d.x, d.z);
  }
  /** `move` : faux quand le jeu est en pause. */
  update(dt: number, w: World, eye: THREE.Vector3, light: THREE.Color, move: boolean): void {
    const sky = skyOf(w), sec = Date.now() / 1000;
    this.now = sky === 'auto' ? spell(w.seed, sec) : sky;
    if ((this.look -= dt) <= 0) { this.look = 1; this.fall = fallAt(w, eye.x, eye.z); }
    const rains = this.now === 'pluie' || this.now === 'orage', here = sky === 'auto' ? this.fall : 'pluie', k = 1 - Math.exp(-dt / 2.5);
    const to = (now: number, goal: number) => { const v = now + (goal - now) * k; return Math.abs(v - goal) < 0.004 ? goal : v; };
    this.grey = to(this.grey, this.now === 'orage' ? 1 : this.now === 'soleil' ? 0 : 0.72);
    this.wet = to(this.wet, rains && here === 'pluie' ? 1 : 0); this.white = to(this.white, this.now === 'neige' || (rains && here === 'neige') ? 1 : 0);
    this.storm(w, eye, sec, dt);
    const snow = this.white > this.wet, much = Math.max(this.wet, this.white), n = Math.round(this.count * much);
    this.mesh.visible = n > 0;
    if (!n) { this.on.rain(0); return; }
    while (this.drops.length < n) { const d: Drop = { x: 0, y: 0, z: 0, roof: H, k: 0 }; this.start(w, d, eye, false); this.drops.push(d); }
    const e = this.mesh.instanceMatrix.array as Float32Array, thick = snow ? 0.065 : 0.022, tall = snow ? 0.065 : 0.75, t = sec % 1000;
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      if (move) { d.y -= (snow ? 1.7 + d.k * 0.9 : 19 + d.k * 5) * dt; if (snow) { d.x += Math.sin(t + d.k * 40) * 0.5 * dt; d.z += Math.cos(t * 0.8 + d.k * 50) * 0.5 * dt; } }
      const out = Math.abs(d.x - eye.x) > BOX || Math.abs(d.z - eye.z) > BOX || d.y > eye.y + UP + 2;
      if (out || d.y < eye.y - DOWN || (d.y < d.roof && d.roof < eye.y + UP)) this.start(w, d, eye, !out);
      const s = d.y > d.roof ? 1 : 0, o = i * 16;
      e.fill(0, o, o + 16); e[o] = e[o + 10] = thick * s; e[o + 5] = tall * s; e[o + 12] = d.x; e[o + 13] = d.y + tall / 2; e[o + 14] = d.z; e[o + 15] = 1;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.material.opacity = snow ? 0.92 : 0.5; this.mesh.material.color.setRGB(snow ? 1 : 0.72, snow ? 1 : 0.84, 1).multiplyScalar(0.25 + 0.8 * light.g);
    this.on.rain(move ? this.wet * (this.roof(w, eye.x, eye.z) > eye.y ? 0.35 : 1) : 0);
  }
  /** Éclairs : mêmes instants et mêmes endroits pour tous. Ils ne touchent à rien. */
  private storm(w: World, eye: THREE.Vector3, sec: number, dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.bolt.material.opacity = Math.min(1, this.flash * 2); this.bolt.visible = this.flash > 0.02;
    if (this.now !== 'orage') { this.struck = -1; return; }
    const slot = Math.floor(sec / 7), r = (n: number) => hash2(w.seed + 77 + n, slot % 1e6, 3);
    if (this.struck < 0) this.struck = slot;
    if (slot === this.struck || sec % 7 < r(1) * 5) return;
    this.struck = slot;
    if (r(2) < 0.35 || this.grey < 0.6) return;
    const a = r(3) * 6.28, far = 45 + r(4) * 60, x = eye.x + Math.cos(a) * far, z = eye.z + Math.sin(a) * far, pos: number[] = [];
    // Une ligne brisée, tournée vers le joueur.
    let px = 0, side = [-Math.sin(a), Math.cos(a)];
    for (let y = H + 16, i = 0; y > 30; y -= 8, i++) {
      const nx = px + (r(10 + i) - 0.5) * 9, q = 0.35, v = (o: number, h: number) => pos.push(x + side[0] * o, h, z + side[1] * o);
      v(px - q, y); v(px + q, y); v(nx + q, y - 8); v(px - q, y); v(nx + q, y - 8); v(nx - q, y - 8); px = nx;
    }
    this.bolt.geometry.dispose(); this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.flash = this.calm ? 0.35 : 1;
    this.on.thunder(far);
  }
}
