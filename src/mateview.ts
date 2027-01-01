import * as THREE from 'three';
import { Avatar } from './avatar';
import { isSeat, seatOf } from './home';
import { readLook } from './look';
import type { Mate } from './party';
import type { World } from './world';

interface Shown { avatar: Avatar; tag: THREE.Sprite; text: string; look: string; held: number; swings: number }
export interface MateScene {
  light(x: number, y: number, z: number): THREE.Color;
  hand(id: number): [THREE.BufferGeometry, THREE.Material | null];
  shows(cx: number, cz: number): boolean;
}

/** Les autres joueurs : personnage, bloc tenu, pseudo et message au-dessus de la tête. */
export class MateView {
  private shown = new Map<number, Shown>();
  constructor(private scene: THREE.Scene, private on: MateScene) {}

  hide(): void { for (const s of this.shown.values()) s.avatar.root.visible = s.avatar.shadow.visible = s.tag.visible = false; }
  update(dt: number, mates: ReadonlyMap<number, Mate>, w: World, eye: THREE.Vector3): void {
    const now = performance.now();
    for (const id of [...this.shown.keys()]) if (!mates.has(id)) this.drop(id);
    for (const [id, m] of mates) {
      if (!m.here) continue;
      let s = this.shown.get(id);
      if (!s) {
        s = { avatar: new Avatar(), tag: new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false })), text: '', look: '', held: 0, swings: m.swings };
        // Au-dessus de tout : on retrouve ses amis même derrière une colline.
        s.tag.renderOrder = 20; s.tag.center.set(0.5, 0);
        this.scene.add(s.avatar.root, s.avatar.shadow, s.tag); this.shown.set(id, s);
      }
      const p = m.pose(now), on = m.sat ? w.get(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z)) : 0;
      if (isSeat(on)) p.seat = seatOf(on).yaw;
      const near = this.on.shows(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4), look = JSON.stringify(m.person.look);
      if (look !== s.look) { s.look = look; s.avatar.dress(readLook(m.person.look)); }
      if (m.held !== s.held) { s.held = m.held; const [g, mat] = this.on.hand(m.held); s.avatar.hold(g, mat); }
      if (m.swings !== s.swings) { s.swings = m.swings; s.avatar.swing(); }
      s.avatar.root.visible = near;
      if (near) s.avatar.update(dt, p, this.on.light(p.x, p.y + 1, p.z), w.floorUnder(p.x, p.z, p.x, p.z, p.y + 0.01, 7)); else s.avatar.shadow.visible = false;
      const text = m.sayEnd > now ? `${m.person.name}\n${m.say}` : m.person.name + (m.paused ? ' (en pause)' : '');
      if (text !== s.text) this.write(s, text);
      const d = eye.distanceTo(s.avatar.root.position), k = 0.007 * Math.max(1, d / 9), size = s.tag.material.map!.image as HTMLCanvasElement;
      s.tag.visible = d > 0.8; s.tag.scale.set(size.width * k, size.height * k, 1); s.tag.position.set(p.x, p.y + 2.05, p.z);
    }
  }
  private drop(id: number): void {
    const { avatar, tag } = this.shown.get(id)!;
    this.scene.remove(avatar.root, avatar.shadow, tag); avatar.dispose(); tag.material.map?.dispose(); tag.material.dispose(); this.shown.delete(id);
  }
  /** Pseudo sur une étiquette sombre ; le message, plus gros, dans une bulle claire au-dessus. */
  private write(s: Shown, text: string): void {
    const [name, say] = text.split('\n'), c = document.createElement('canvas'), g = c.getContext('2d')!, font = (n: number) => `800 ${n}px 'Nunito Variable', system-ui, sans-serif`;
    g.font = font(38); const a = g.measureText(name).width + 36;
    g.font = font(52); const b = say ? g.measureText(say).width + 52 : 0, top = say ? 92 : 0;
    c.width = Math.ceil(Math.max(a, b)); c.height = top + 56;
    const label = (y: number, w: number, h: number, bg: string, ink: string, size: number, t: string) => {
      g.fillStyle = bg; g.beginPath(); g.roundRect((c.width - w) / 2, y, w, h, h * 0.36); g.fill();
      g.font = font(size); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, c.width / 2, y + h / 2 + size * 0.05);
    };
    if (say) label(0, b, 80, '#fffdf4', '#17324a', 52, say);
    label(top, a, 56, 'rgb(16 40 60 / .78)', '#fffdf4', 38, name);
    s.tag.material.map?.dispose();
    const map = new THREE.CanvasTexture(c); map.anisotropy = 4;
    s.tag.material.map = map; s.tag.material.needsUpdate = true; s.text = text;
  }
}
