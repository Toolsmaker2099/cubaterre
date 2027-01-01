import * as THREE from 'three';
import { boxes, type Box } from './avatar';
import { VILLAGERS } from './blocks';
import { bodyParts, type Look } from './look';
import { paintTag } from './mateview';
import { boxIcon } from './trainview';
import { lookOf, ROLES, type Folk, type Villagers } from './villagers';

/** Morceaux du corps, avec leur articulation : mêmes mesures que `Avatar`. */
const JOINTS: [part: keyof ReturnType<typeof bodyParts>, limb: number, x: number, y: number, z: number][] = [
  ['torso', 0, 0, 0.56, 0], ['tail', 0, 0.12, 1.06, 0.17], ['cape', 0, 0, 1.06, 0.15], ['head', 1, 0, 1.12, 0],
  ['arm', 2, -0.3, 1.02, 0], ['arm', 3, 0.3, 1.02, 0], ['leg', 4, -0.115, 0.56, 0], ['leg', 5, 0.115, 0.56, 0],
];
const body = (l: Look): { limb: number; y: number; boxes: Box[] }[] => { const p = bodyParts(l); return JOINTS.map(([part, limb, x, y, z]) => ({ limb, y, boxes: p[part].map(([a, b, c, w, h, d, k]) => [a + x, b + y, c + z, w, h, d, k] as Box) })); };
const small = (id: number, size: number): Box[] => { const r = ROLES[VILLAGERS.indexOf(id)], k = (size / 1.8) * Math.max(0.8, r.tall); return body(lookOf(r, 11 + 37 * VILLAGERS.indexOf(id))).flatMap(p => p.boxes).map(([x, y, z, w, h, d, c]) => [x * k, y * k - size * 0.12, z * k, w * k, h * k, d * k, c]); };
export const folkIcon = (id: number): HTMLCanvasElement => boxIcon(small(id, 1.3));
export const folkModel = (id: number): THREE.BufferGeometry => boxes(small(id, 0.5)).translate(0, -0.12, 0);

const VERT = /* glsl */ `
in vec3 color; in vec2 aLimb; out vec3 vC; out float vD; uniform float uWalk, uSit, uHead, uIdle;
vec3 turnX(vec3 p, float y, float a) { float s = sin(a), c = cos(a), v = p.y - y; return vec3(p.x, y + v * c - p.z * s, v * s + p.z * c); }
void main() {
  vec3 p = position; int m = int(aLimb.x + .5); float y = aLimb.y;
  if (m == 1) { float s = sin(uHead), c = cos(uHead); p = vec3(p.x * c + p.z * s, p.y + uIdle * .15, p.z * c - p.x * s); }
  if (m == 2) p = turnX(p, y, mix(-uWalk * .8 + uIdle, .5, uSit));
  if (m == 3) p = turnX(p, y, mix(uWalk * .8 - uIdle, .5, uSit));
  if (m == 4) p = turnX(p, y, mix(uWalk, 1.5, uSit));
  if (m == 5) p = turnX(p, y, mix(-uWalk, 1.42, uSit));
  vC = color; vec4 v = modelViewMatrix * vec4(p, 1.); vD = length(v.xyz); gl_Position = projectionMatrix * v;
}`;
const FRAG = /* glsl */ `
precision highp float; in vec3 vC; in float vD; out vec4 outColor; uniform vec3 uTone, uFog; uniform vec2 uFogRange;
void main() { outColor = vec4(mix(vC * uTone, uFog, smoothstep(uFogRange.x, uFogRange.y, vD)), 1.); }`;

interface Shown { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; shade: THREE.Mesh; tag: THREE.Sprite; text: string; sit: number }
/** Affiche les habitants. Chacun est un seul objet : bras et jambes bougent dans le shader. */
export class FolkView {
  private shown = new Map<Folk, Shown>();
  private disc = new THREE.CircleGeometry(0.34, 16).rotateX(-Math.PI / 2);
  private dark = new THREE.MeshBasicMaterial({ color: 0x0c1a24, transparent: true, opacity: 0.3, depthWrite: false });
  constructor(private scene: THREE.Scene, private fog: { uFog: THREE.IUniform; uFogRange: THREE.IUniform }, private light: (x: number, y: number, z: number) => THREE.Color) {}
  clear(): void { for (const f of [...this.shown.keys()]) this.drop(f); }
  hide(): void { for (const s of this.shown.values()) s.mesh.visible = s.shade.visible = s.tag.visible = false; }
  private drop(f: Folk): void { const s = this.shown.get(f)!; this.scene.remove(s.mesh, s.shade, s.tag); s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.tag.material.map?.dispose(); s.tag.material.dispose(); this.shown.delete(f); }
  private make(f: Folk): Shown {
    const u = (v: unknown) => ({ value: v }), parts = body(lookOf(f.role, f.seed)), g = boxes(parts.flatMap(p => p.boxes));
    g.setAttribute('aLimb', new THREE.Float32BufferAttribute(parts.flatMap(p => Array.from({ length: p.boxes.length * 24 }, () => [p.limb, p.y]).flat()), 2));
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.fog, uTone: u(new THREE.Color()), uWalk: u(0), uSit: u(0), uHead: u(0), uIdle: u(0) } });
    const mesh = new THREE.Mesh(g, mat), shade = new THREE.Mesh(this.disc, this.dark), tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    mesh.scale.setScalar(f.role.tall); shade.scale.setScalar(f.role.tall); tag.center.set(0.5, 0); this.scene.add(mesh, shade, tag);
    return { mesh, shade, tag, text: '', sit: f.act === 'assis' ? 1 : 0 };
  }
  update(dt: number, folks: Villagers, eye: THREE.Vector3, now: number): void {
    const live = new Set(folks.list.values());
    for (const f of [...this.shown.keys()]) if (!live.has(f)) this.drop(f);
    for (const f of live) {
      let s = this.shown.get(f);
      if (!s) this.shown.set(f, (s = this.make(f)));
      s.mesh.visible = !f.hidden; s.shade.visible = !f.hidden && !f.on; s.tag.visible = false;
      if (f.hidden) continue;
      const u = s.mesh.material.uniforms, y = f.y - f.sink, k = 1 - Math.exp(-dt * 10), m = s.mesh;
      s.sit += ((f.act === 'assis' ? 1 : 0) - s.sit) * k;
      if (f.act === 'dort' && f.on) {
        const d = f.on.d, head = new THREE.Vector3([1, -1, 0, 0][d], 0, [0, 0, 1, -1][d]), down = new THREE.Vector3(0, -1, 0);
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(head.clone().cross(down), head, down));
        m.position.set(f.on.x + 0.5 - head.x * 0.2, f.on.y + 0.74, f.on.z + 0.5 - head.z * 0.2);
      } else { m.rotation.set(0, f.yaw, 0); m.position.set(f.x, y + Math.abs(Math.cos(f.step * 3.4)) * 0.03 * (f.act === 'marche' ? 1 : 0), f.z); }
      s.shade.position.set(f.x, y + 0.015, f.z);
      u.uTone.value.copy(this.light(f.x, f.y + 1, f.z));
      const pace = f.act === 'marche' ? Math.min(0.8, 0.45 + f.v * 0.1) : 0;
      u.uWalk.value += (Math.sin(f.step * 3.4 / f.role.tall) * pace - u.uWalk.value) * Math.min(1, dt * 20);
      u.uSit.value = s.sit; u.uHead.value = f.head; u.uIdle.value = f.act === 'dort' ? 0 : Math.sin(now / 700 + f.seed) * 0.04;
      const say = f.sayEnd > now ? f.say : f.act === 'dort' ? '💤' : '', text = say ? `${f.name || f.role.word}\n${say}` : f.name;
      if (text !== s.text) { s.text = text; if (text) paintTag(s.tag, text); }
      const d = eye.distanceTo(m.position);
      if (!text || d > (say ? 26 : 16) || !s.tag.material.map) continue;
      const size = s.tag.material.map.image as HTMLCanvasElement, q = 0.0052 * Math.max(1, d / 9);
      s.tag.visible = true; s.tag.scale.set(size.width * q, size.height * q, 1);
      if (f.act === 'dort') s.tag.position.set(f.x, f.y + 1.1, f.z); else s.tag.position.set(f.x, y + 1.95 * f.role.tall + 0.06, f.z);
    }
  }
}
