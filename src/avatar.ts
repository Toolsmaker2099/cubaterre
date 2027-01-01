import * as THREE from 'three';
import { bodyParts, PRESETS, type Look } from './look';

export type Box = [x: number, y: number, z: number, w: number, h: number, d: number, color: number];
const SHADE = [0.8, 0.76, 1, 0.55, 0.7, 0.9]; // +x -x +y -y +z -z

/** Assemble des boîtes colorées en une seule géométrie, avec la même lumière par face que les blocs. */
export function boxes(list: Box[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], ind: number[] = [], c = new THREE.Color();
  for (const [x, y, z, w, h, d, color] of list) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), base = pos.length / 3, p = g.getAttribute('position');
    c.setHex(color, THREE.LinearSRGBColorSpace);
    for (let i = 0; i < 24; i++) { const s = SHADE[i >> 2]; pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r * s, c.g * s, c.b * s); }
    for (const i of g.index!.array) ind.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ind);
  return g;
}

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; grounded: boolean; flying: boolean; /** Assis : lacet du siège. */ seat?: number }

/** Le personnage, habillé selon une apparence (`look.ts`). Il regarde vers -z. */
export class Avatar {
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private body = new THREE.Group();
  private head: THREE.Mesh; private armL: THREE.Mesh; private armR: THREE.Mesh; private legL: THREE.Mesh; private legR: THREE.Mesh; private tail: THREE.Mesh; private cape: THREE.Mesh; private torso: THREE.Mesh;
  private held: THREE.Mesh;
  private phase = 0; private turn = 0; private swingT = 0; private air = 0; private fly = 0; private started = false;

  constructor() {
    const part = (x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); m.position.set(x, y, z); this.body.add(m); return m;
    };
    this.torso = part(0, 0.56, 0); this.tail = part(0.12, 1.06, 0.17); this.cape = part(0, 1.06, 0.15); this.head = part(0, 1.12, 0);
    this.armL = part(-0.3, 1.02, 0); this.armR = part(0.3, 1.02, 0);
    this.legL = part(-0.115, 0.56, 0); this.legR = part(0.115, 0.56, 0);
    this.dress(PRESETS[0].look);
    this.held = new THREE.Mesh(undefined, this.mat);
    this.held.position.set(0, -0.5, -0.17); this.armR.add(this.held);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c1a24, transparent: true, opacity: 0.35, depthWrite: false }));
    this.root.add(this.body);
  }
  /** Change l'apparence, sans toucher à la pose ni au bloc tenu. */
  dress(look: Look): void {
    const p = bodyParts(look), set = (list: Box[], ...to: THREE.Mesh[]) => {
      const g = boxes(list);
      for (const m of to) { m.geometry.dispose(); m.geometry = g; m.visible = list.length > 0; }
    };
    set(p.torso, this.torso); set(p.head, this.head); set(p.tail, this.tail); set(p.cape, this.cape);
    set(p.arm, this.armL, this.armR); set(p.leg, this.legL, this.legR);
  }
  /** Sans matière, c'est un objet coloré plutôt qu'un bloc texturé. */
  hold(g: THREE.BufferGeometry, mat: THREE.Material | null): void { this.held.geometry = g; this.held.material = mat ?? this.mat; }
  /** Couché sur le dos dans un lit, pieds dans la case (x, z) et tête vers d ; null pour se relever. */
  lie(bed: { x: number; y: number; z: number; d: number } | null): void {
    if (!bed) { this.root.quaternion.identity(); return; }
    const head = new THREE.Vector3([1, -1, 0, 0][bed.d], 0, [0, 0, 1, -1][bed.d]), down = new THREE.Vector3(0, -1, 0);
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(head.clone().cross(down), head, down));
    this.root.position.set(bed.x + 0.5 - head.x * 0.2, bed.y + 0.74, bed.z + 0.5 - head.z * 0.2);
  }
  dispose(): void { this.body.traverse(o => { if (o instanceof THREE.Mesh && o !== this.held) o.geometry.dispose(); }); this.shadow.geometry.dispose(); this.shadow.material.dispose(); this.mat.dispose(); }
  swing(): void { this.swingT = 1; }

  update(dt: number, p: Pose, light: THREE.Color, floor: number | null): void {
    this.mat.color.copy(light);
    this.root.position.set(p.x, p.y, p.z);
    const speed = Math.hypot(p.vx, p.vz), s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = 1 - Math.exp(-dt * 10);
    // Le corps pivote un peu vers la direction de marche ; la tête suit toujours le regard.
    const side = p.vx * c - p.vz * s, front = -(p.vx * s + p.vz * c);
    let want = speed > 0.6 ? -Math.atan2(side, Math.abs(front)) * 0.55 : 0;
    if (front < -0.3) want = -want;
    this.turn += (want - this.turn) * (this.started ? k : 1); this.started = true;
    this.fly += ((p.flying ? 1 : 0) - this.fly) * k; this.air += ((!p.grounded && !p.flying ? 1 : 0) - this.air) * k;
    this.phase = (this.phase + dt * Math.min(speed, 8) * 2.3 * (front < -0.3 ? -1 : 1)) % (Math.PI * 2);
    this.swingT = Math.max(0, this.swingT - dt * 4.5);
    const walk = Math.min(1, speed / 4) * (1 - this.fly) * (1 - this.air * 0.6), w = Math.sin(this.phase) * 0.85 * walk, idle = Math.sin(performance.now() / 700) * 0.035;
    this.body.rotation.y = p.yaw + this.turn;
    this.body.rotation.order = 'YXZ';
    this.body.rotation.x = -this.fly * Math.min(0.75, Math.max(-0.4, front * 0.05));
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.04 * walk + this.fly * Math.sin(performance.now() / 420) * 0.04;
    this.head.rotation.order = 'YXZ';
    this.head.rotation.set(Math.max(-0.9, Math.min(0.9, p.pitch)) - this.body.rotation.x, -this.turn, 0);
    this.legL.rotation.x = w - this.fly * 0.25 - this.air * 0.5; this.legR.rotation.x = -w - this.fly * 0.1 + this.air * 0.35;
    this.armL.rotation.set(-w * 0.9 + idle - this.fly * 0.3, 0, -0.06 - idle - this.fly * 0.7 - this.air * 0.9);
    const hit = Math.sin(this.swingT * Math.PI);
    this.armR.rotation.set(0.42 + w * 0.6 - idle + hit * 1.25, 0, 0.05 + idle + this.air * 0.3);
    if (p.seat !== undefined) {
      // Le corps reste dans l'axe du siège, jambes devant ; seule la tête suit le regard.
      const look = Math.atan2(Math.sin(p.yaw - p.seat), Math.cos(p.yaw - p.seat));
      this.body.rotation.y = p.seat; this.head.rotation.y = Math.max(-1.3, Math.min(1.3, look));
      this.legL.rotation.x = 1.5; this.legR.rotation.x = 1.42; this.armL.rotation.set(0.55 + idle, 0, -0.04);
    }
    this.tail.rotation.x = -0.15 - Math.min(1.2, speed * 0.14) - Math.max(0, -p.vy * 0.05) + idle * 2;
    this.cape.rotation.x = -0.1 - Math.min(0.75, speed * 0.09) - Math.max(0, Math.min(0.6, -p.vy * 0.04)) + idle;
    this.shadow.visible = floor !== null;
    if (floor !== null) { const f = Math.max(0, 1 - (p.y - floor) / 7); this.shadow.position.set(p.x, floor + 0.015, p.z); this.shadow.scale.setScalar(0.5 + f * 0.5); this.shadow.material.opacity = 0.36 * f; }
  }
}
