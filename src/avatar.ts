import * as THREE from 'three';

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
const SKIN = 0xd99a6c, HAIR = 0x4a2b3d, HAT = 0xf4b63f, HAT_D = 0xc98a22, COAT = 0x2f8f83, COAT_D = 0x23706a, SCARF = 0xff7a3d, PACK = 0x8a5638, PACK_L = 0xb67a4c, PANTS = 0x39466b, BOOT = 0x5a3a2e, WHITE = 0xfffdf4, EYE = 0x23202e;

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; grounded: boolean; flying: boolean }

/** Le personnage : un petit explorateur à grand chapeau, écharpe et sac à dos. Il regarde vers -z. */
export class Avatar {
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private body = new THREE.Group();
  private head: THREE.Mesh; private armL: THREE.Mesh; private armR: THREE.Mesh; private legL: THREE.Mesh; private legR: THREE.Mesh; private tail: THREE.Mesh;
  private held: THREE.Mesh;
  private phase = 0; private turn = 0; private swingT = 0; private air = 0; private fly = 0; private started = false;

  constructor(private blockMat: THREE.Material) {
    const part = (parent: THREE.Object3D, x: number, y: number, z: number, list: Box[]) => {
      const m = new THREE.Mesh(boxes(list), this.mat); m.position.set(x, y, z); parent.add(m); return m;
    };
    const b = this.body;
    part(b, 0, 0.56, 0, [
      [0, 0.24, 0, 0.44, 0.5, 0.26, COAT], [0, -0.01, 0, 0.46, 0.08, 0.28, COAT_D], [0, 0.22, -0.135, 0.05, 0.4, 0.02, COAT_D],
      [0, 0.09, -0.14, 0.12, 0.09, 0.03, HAT], [0, 0.5, 0, 0.36, 0.12, 0.34, SCARF],
      [0, 0.24, 0.22, 0.36, 0.4, 0.18, PACK], [0, 0.13, 0.32, 0.24, 0.16, 0.05, PACK_L], [0, 0.48, 0.21, 0.42, 0.11, 0.14, 0xe8dcc0],
    ]);
    this.tail = part(b, 0.12, 1.06, 0.17, [[0, -0.14, 0.02, 0.12, 0.28, 0.04, SCARF], [0, -0.3, 0.02, 0.12, 0.05, 0.04, WHITE]]);
    this.head = part(b, 0, 1.12, 0, [
      [0, 0.22, 0, 0.46, 0.42, 0.42, SKIN], [0, 0.24, 0.05, 0.5, 0.36, 0.38, HAIR], [0, 0.17, -0.235, 0.09, 0.08, 0.06, 0xc98558],
      [-0.12, 0.24, -0.212, 0.09, 0.12, 0.012, WHITE], [0.12, 0.24, -0.212, 0.09, 0.12, 0.012, WHITE],
      [-0.105, 0.23, -0.22, 0.05, 0.09, 0.012, EYE], [0.105, 0.23, -0.22, 0.05, 0.09, 0.012, EYE],
      [0, 0.075, -0.212, 0.14, 0.03, 0.012, 0x8e4a3c],
      [0, 0.42, 0, 0.76, 0.05, 0.74, HAT], [0, 0.47, 0, 0.5, 0.06, 0.48, SCARF], [0, 0.56, 0, 0.46, 0.14, 0.44, HAT], [0, 0.64, 0, 0.3, 0.04, 0.28, HAT_D],
    ]);
    const arm: Box[] = [[0, -0.16, 0, 0.15, 0.36, 0.18, COAT], [0, -0.35, 0, 0.17, 0.06, 0.2, COAT_D], [0, -0.43, 0, 0.13, 0.12, 0.15, SKIN]];
    this.armL = part(b, -0.3, 1.02, 0, arm); this.armR = part(b, 0.3, 1.02, 0, arm);
    const leg: Box[] = [[0, -0.18, 0, 0.19, 0.38, 0.22, PANTS], [0, -0.46, -0.02, 0.21, 0.2, 0.28, BOOT], [0, -0.36, 0, 0.22, 0.05, 0.25, PACK_L]];
    this.legL = part(b, -0.115, 0.56, 0, leg); this.legR = part(b, 0.115, 0.56, 0, leg);
    this.held = new THREE.Mesh(undefined, blockMat);
    this.held.position.set(0, -0.5, -0.17); this.armR.add(this.held);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c1a24, transparent: true, opacity: 0.35, depthWrite: false }));
    this.root.add(b);
  }
  /** `model` : objet coloré plutôt qu'un bloc texturé. */
  hold(g: THREE.BufferGeometry, model = false): void { this.held.geometry = g; this.held.material = model ? this.mat : this.blockMat; }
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
    this.tail.rotation.x = -0.15 - Math.min(1.2, speed * 0.14) - Math.max(0, -p.vy * 0.05) + idle * 2;
    this.shadow.visible = floor !== null;
    if (floor !== null) { const f = Math.max(0, 1 - (p.y - floor) / 7); this.shadow.position.set(p.x, floor + 0.015, p.z); this.shadow.scale.setScalar(0.5 + f * 0.5); this.shadow.material.opacity = 0.36 * f; }
  }
}
