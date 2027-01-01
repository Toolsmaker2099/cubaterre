import * as THREE from 'three';
import { Avatar, type Pose } from './avatar';
import { AnimalView, animalModel } from './animalview';
import { AIR, BLOCKS, BOMBS, CABLE, DRILL, GLOWS, IS_RAIL, IS_SHAPED, isAnimal, TINTS, type Pass } from './blocks';
import { lampAt, meshChunk, UV } from './mesher';
import { isSign } from './objects';
import { aimParts, isFlat, itemParts, type Part } from './shapes';
import { CS } from './terrain';
import type { Slice } from './drill';
import { cableModel, CableView } from './cableview';
import { Ghost } from './ghost';
import { drillModel } from './drillview';
import { isSlope, routesOf } from './rails';
import { makeTexture } from './textures';
import { carModel, TrainView } from './trainview';
import { isCar } from './trains';
import { MateView } from './mateview';
import { SignView } from './signview';
import { rain, thunder } from './sound';
import { Weather } from './weather';
import { FolkView, folkModel } from './folkview';
import { isVillager } from './villagers';
import type { Charge } from './tnt';
import { chunkKey, mod, toChunk, type World } from './world';

export type TimeOfDay = 'jour' | 'soir' | 'nuit';
const C = (h: number) => { const c = new THREE.Color(); c.setHex(h, THREE.LinearSRGBColorSpace); return c; };
const GREY = C(0x9aa6b2);
const TIMES: Record<TimeOfDay, { zenith: THREE.Color; horizon: THREE.Color; light: THREE.Color; sun: THREE.Vector3; disc: THREE.Color; cloud: THREE.Color; stars: number }> = {
  jour: { zenith: C(0x3f8fd8), horizon: C(0xc4e6f2), light: C(0xfffaf0), sun: new THREE.Vector3(0.5, 0.72, 0.36), disc: C(0xfff6d0), cloud: C(0xffffff), stars: 0 },
  soir: { zenith: C(0x4a4f9c), horizon: C(0xffb27a), light: C(0xf0b48c), sun: new THREE.Vector3(0.93, 0.16, 0.32), disc: C(0xffe0a0), cloud: C(0xffc9b0), stars: 0.15 },
  nuit: { zenith: C(0x0b1236), horizon: C(0x27396a), light: C(0x4a5c92), sun: new THREE.Vector3(-0.5, 0.62, 0.45), disc: C(0xe8efff), cloud: C(0x3a4a7c), stars: 1 },
};

const VERT = /* glsl */ `
in vec4 aData; in vec4 aTex;
out vec2 vUv; out vec3 vTint; flat out float vGlow; flat out int vLayer;
uniform vec3 uTints[${TINTS.length}]; out float vShade; out float vSky; out float vLamp; out vec3 vW;
uniform float uTime; uniform float uWater;
void main() {
  vLayer = int(aData.x + 0.5); vTint = uTints[int(aTex.z + .5)]; vGlow = min(aTex.w, 1.);
  vUv = aTex.xy / ${UV}.;
  vShade = aData.y / 255.; vSky = aData.z / 255.; vLamp = aData.w / 255.;
  vec4 w = modelMatrix * vec4(position, 1.);
  if (uWater > .5 && abs(fract(position.y) - .88) < .004) w.y += (sin(w.x * .9 + uTime * 1.3) + sin(w.z * .7 + uTime)) * .035;
  if (aTex.w > 1.5) {
    // Flamme : quatre images qui défilent, décalées d'un bloc à l'autre, et la pointe qui ondule.
    float seed = dot(floor(w.xyz), vec3(1.7, 2.3, 3.1));
    vLayer += int(mod(floor(uTime * 9. + seed), 4.));
    if (aTex.y > 64.) w.xz += vec2(sin(uTime * 5. + seed), cos(uTime * 4.3 + seed)) * .025;
  }
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
precision highp float; precision highp sampler2DArray;
in vec2 vUv; in vec3 vTint; flat in float vGlow; flat in int vLayer; in float vShade; in float vSky; in float vLamp; in vec3 vW;
out vec4 outColor;
uniform sampler2DArray uTex; uniform float uTime; uniform float uWater; uniform float uCut; uniform float uGlass;
uniform vec3 uLight; uniform vec3 uFog; uniform vec2 uFogRange;
void main() {
  vec2 uv = uWater > .5 ? fract((vW.xz + vec2(uTime * .25, uTime * .12)) * .5) : vUv;
  vec4 t = uWater > .5 ? textureLod(uTex, vec3(uv, float(vLayer)), 0.) : texture(uTex, vec3(uv, float(vLayer)));
  if (uCut > .5 && t.a < .5) discard;
  vec3 l = uLight * vSky + vTint * smoothstep(0., 1., vLamp) * 1.05 * (1. - .75 * vSky * uLight.g) + vec3(.035, .04, .06);
  vec3 c = t.rgb * mix(l * vShade, vec3(1.), vGlow);
  float d = distance(vW, cameraPosition);
  float f = smoothstep(uFogRange.x, uFogRange.y, d);
  float a = uGlass > .5 ? t.a : 1.;
  if (uWater > .5) {
    vec3 v = normalize(cameraPosition - vW);
    float fr = pow(1. - abs(v.y), 3.);
    c = mix(c, uFog * (.4 + .6 * vSky), fr * .55);
    a = mix(.66, .93, fr);
  }
  outColor = vec4(mix(c, uFog, f), mix(a, 1., f));
}`;
const SKY_FRAG = /* glsl */ `
precision highp float;
in vec3 vD; out vec4 outColor;
uniform vec3 uZenith, uFog, uSun, uDisc, uCloud; uniform float uTime, uStars, uPlain;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 d = normalize(vD);
  vec3 c = mix(uFog, uZenith, pow(clamp(d.y * 1.25, 0., 1.), .65));
  // Astre carré, comme le reste du monde.
  vec3 s = normalize(uSun), r = normalize(cross(s, vec3(0, 1, 0))), u = cross(r, s);
  vec2 q = vec2(dot(d, r), dot(d, u));
  if (dot(d, s) > 0.) {
    float e = max(abs(q.x), abs(q.y));
    c = mix(c, uDisc, .45 * exp(-length(q) * 6.));
    c = mix(c, uDisc, step(e, .055));
  }
  if (d.y > .02) {
    if (uStars > 0.) { vec2 g = floor(d.xz / (d.y + .4) * 90.); c += step(.9965, h(g)) * uStars * .8 * smoothstep(.05, .3, d.y); }
    vec2 p = floor(d.xz / d.y * 14. + vec2(uTime * .12, 0.)) * .16;
    float k = n(p) * .65 + n(p * 2.3) * .35;
    c = mix(c, uCloud, smoothstep(.56, .6, k) * .8 * smoothstep(.05, .28, d.y));
  }
  outColor = vec4(mix(c, uFog, uPlain), 1.);
}`;

const BITS = 260;
interface View { meshes: THREE.Mesh[]; dirty: boolean }

export type Eyes = 'yeux' | 'dos' | 'face';
/** Bloc centré, au même format de sommets que les morceaux du monde. */
function blockGeometry(id: number, size: number): THREE.BufferGeometry {
  const def = BLOCKS[id], parts: readonly Part[] = itemParts(id), pos: number[] = [], dat: number[] = [], tex: number[] = [], ind: number[] = [];
  // Une porte est haute de deux cases : on la réduit pour qu'elle tienne dans la main.
  const top = Math.max(...parts.map(p => p.b[4])), k = size / Math.max(16, top);
  for (const { b, tex: layer, glow = 0, fit } of parts) {
    const g = new THREE.BoxGeometry(b[3] - b[0], b[4] - b[1], b[5] - b[2]).translate((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), base = pos.length / 3;
    for (let i = 0; i < 24; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i);
      const u = nx ? (nx > 0 ? 16 - z : z) : ny || n.getZ(i) > 0 ? x : 16 - x, v = ny ? (ny > 0 ? 16 - z : z) : y - 16 * Math.floor(b[1] / 16);
      pos.push((x - 8) * k, (y - top / 2) * k, (z - 8) * k);
      dat.push(layer ?? (ny > 0 ? def.top : ny < 0 ? def.bottom : def.side), (ny > 0 ? 1 : ny < 0 ? 0.55 : nx ? 0.77 : 0.88) * 255, 255, 0);
      const full = [nx ? (nx > 0 ? z < b[5] : z > b[2]) : ny || n.getZ(i) > 0 ? x > b[0] : x < b[3], y > b[1]];
      tex.push(...[u, v].map((q, e) => (fit ? (full[e] ? UV : 0) : Math.max(0, Math.min(16, q)) * (UV / 16))), 0, glow);
    }
    for (const i of g.index!.array) if (!isFlat(b, n.getX(i) ? 0 : n.getY(i) ? 1 : 2)) ind.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(Uint8Array.from(dat), 4));
  g.setAttribute('aTex', new THREE.BufferAttribute(Uint8Array.from(tex), 4));
  g.setIndex(ind);
  return g;
}

/** Affichage : traduit le monde en géométrie. Ne modifie jamais les blocs. */
export class WorldView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.08, 1000);
  readonly renderer: THREE.WebGLRenderer;
  readonly mats: Record<Pass, THREE.ShaderMaterial>;
  private shared: Record<string, THREE.IUniform>;
  private views = new Map<number, View>();
  private ring: [number, number][] = [];
  private radius = 0;
  private idle = false;
  private at = '';
  /** Morceaux modifiés depuis la dernière image : refaits une seule fois chacun, même après 200 blocs cassés. */
  private urgent = new Set<number>();
  private charges: THREE.Mesh[] = [];
  private chargeGeo = new Map(Object.keys(BOMBS).map(id => [Number(id), blockGeometry(Number(id), 0.98)]));
  private range: THREE.Group;
  private heldSince = 0;
  private flash = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private outline: THREE.LineSegments;
  private bits: { m: THREE.InstancedMesh; p: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; g?: number }[]; next: number };
  private time: TimeOfDay = 'jour';
  readonly avatar: Avatar;
  private handGeo = new Map<number, THREE.BufferGeometry>();
  readonly trains: TrainView;
  readonly signs: SignView;
  readonly mates: MateView;
  readonly cables: CableView;
  readonly ghost: Ghost;
  readonly animals: AnimalView;
  readonly folks: FolkView;
  readonly weather: Weather;
  /** Lumière du ciel en ce moment : l'heure, moins les nuages. */
  private sun = new THREE.Color();
  world!: World;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.shared = {
      uTex: { value: makeTexture(this.renderer) }, uTime: { value: 0 }, uLight: { value: new THREE.Color() },
      uFog: { value: new THREE.Color() }, uFogRange: { value: new THREE.Vector2(50, 80) },
      uZenith: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() }, uDisc: { value: new THREE.Color() },
      uCloud: { value: new THREE.Color() }, uTints: { value: TINTS.map(t => new THREE.Vector3(...t)) }, uStars: { value: 0 }, uPlain: { value: 0 },
    };
    const mat = (pass: Pass) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...this.shared, uWater: { value: pass === 'water' ? 1 : 0 }, uCut: { value: pass === 'cutout' ? 1 : 0 }, uGlass: { value: pass === 'glass' ? 1 : 0 } },
      transparent: pass === 'water' || pass === 'glass', depthWrite: pass !== 'water' && pass !== 'glass', side: pass === 'water' ? THREE.DoubleSide : THREE.FrontSide,
    });
    this.mats = { opaque: mat('opaque'), cutout: mat('cutout'), glass: mat('glass'), water: mat('water') };
    this.avatar = new Avatar();
    this.trains = new TrainView(this.scene, (x, y, z) => this.lightAt(x, y, z));
    this.ghost = new Ghost(this.scene);
    this.cables = new CableView(this.scene);
    this.signs = new SignView(this.scene, (x, y, z) => this.lightAt(x, y, z));
    this.mates = new MateView(this.scene, { light: (x, y, z) => this.lightAt(x, y, z), hand: id => this.hand(id), shows: (cx, cz) => this.shows(cx, cz) });
    this.animals = new AnimalView(this.scene, { uFog: this.shared.uFog, uFogRange: this.shared.uFogRange }, (x, y, z) => this.lightAt(x, y, z), (x, y, z) => this.heart(x, y, z));
    this.folks = new FolkView(this.scene, { uFog: this.shared.uFog, uFogRange: this.shared.uFogRange }, (x, y, z) => this.lightAt(x, y, z));
    const touch = matchMedia('(pointer: coarse)').matches;
    this.weather = new Weather(this.scene, { thunder, rain }, touch ? 480 : 850, matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.scene.add(this.avatar.root, this.avatar.shadow);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: this.shared, fragmentShader: SKY_FRAG,
      vertexShader: 'out vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false;
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)), new THREE.LineBasicMaterial({ color: 0x14202c, transparent: true, opacity: 0.75 }));
    this.outline.visible = false;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), new THREE.MeshBasicMaterial(), BITS);
    m.frustumCulled = false;
    const p = Array.from({ length: BITS }, (_, i) => { m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); m.setColorAt(i, C(0xffffff)); return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 1 }; });
    this.bits = { m, p, next: 0 };
    this.scene.add(this.sky, this.outline, m);
    // Portée d'un explosif : une bulle et trois cercles.
    this.range = new THREE.Group(); this.range.visible = false;
    this.range.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })));
    const ring = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 64 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 32), Math.sin(i * Math.PI / 32), 0)));
    for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) { const l = new THREE.LineLoop(ring, new THREE.LineBasicMaterial({ color: 0xffd257 })); l.rotation.set(rx, ry, 0); this.range.add(l); }
    this.scene.add(this.range);
    this.camera.rotation.order = 'YXZ';
    this.setTime('jour');
  }

  setWorld(w: World): void {
    for (const k of [...this.views.keys()]) this.drop(k);
    this.urgent.clear(); this.trains.clear(); this.signs.clear(); this.animals.clear(); this.folks.clear();
    this.world = w; this.idle = false;
    w.onEdit((e, before) => {
      if (isSign(e.id) || isSign(before)) this.signs.refresh();
      const cx = e.x >> 4, cz = e.z >> 4, lamp = GLOWS[e.id] || GLOWS[before], lx = e.x & 15, lz = e.z & 15;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const touches = (dx === 0 || lx === (dx < 0 ? 0 : 15)) && (dz === 0 || lz === (dz < 0 ? 0 : 15));
        const v = this.views.get(chunkKey(cx + dx, cz + dz));
        if (!v) continue;
        if (touches) this.urgent.add(chunkKey(cx + dx, cz + dz));
        else if (lamp) { v.dirty = true; this.idle = false; }
      }
    });
  }
  setTime(t: TimeOfDay): void {
    this.time = t; this.tint();
  }
  /** Couleurs du ciel : celles de l'heure, grisées par les nuages et éclairées par la foudre. */
  private tint(clear = false): void {
    const d = TIMES[this.time], s = this.shared, g = clear ? 0 : this.weather.grey, f = clear ? 0 : this.weather.flash * 0.55, cloud = GREY.clone().multiply(d.light), lit = C(0xd8dcff);
    this.sun.copy(d.light).multiplyScalar(1 - 0.34 * g).lerp(lit, f * 0.7);
    this.horizon.copy(d.horizon).lerp(cloud, g * 0.85).lerp(lit, f * 0.5);
    s.uZenith.value.copy(d.zenith).lerp(cloud.multiplyScalar(0.78), Math.min(0.96, g * 1.25)).lerp(lit, f * 0.4); s.uFog.value.copy(this.horizon); s.uLight.value.copy(this.sun);
    s.uSun.value.copy(d.sun); s.uDisc.value.copy(d.disc).lerp(s.uZenith.value, Math.min(1, g * 1.5)); s.uCloud.value.copy(d.cloud).lerp(cloud, g); s.uStars.value = d.stars * (1 - g);
  }
  private horizon = new THREE.Color();
  setRadius(r: number): void {
    if (r === this.radius) return;
    this.radius = r; this.ring = []; this.idle = false; this.at = '';
    for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (x * x + z * z <= (r + 0.5) ** 2) this.ring.push([x, z]);
    this.ring.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  }
  resize(w: number, h: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // En portrait, on élargit l'angle vertical pour garder une vue confortable.
    this.fov = w < h ? 84 : 72;
    this.lens(this.magnify);
  }

  private fov = 72;
  private magnify = 1;
  /** Hauteur dont la caméra se baisse sous un plafond. */
  private duck = 0;
  /** Grossit l'image comme une longue-vue, en resserrant l'angle de vue. */
  private lens(m: number): void {
    this.magnify = m;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.fov) / 2) / m));
    this.camera.updateProjectionMatrix();
  }

  /**
   * Charge les morceaux du plus proche au plus lointain, sans dépasser le temps accordé (ms).
   * `busy` : une explosion creuse encore, mieux vaut attendre un peu avant de refaire les morceaux touchés.
   */
  stream(x: number, z: number, budget: number, busy = false): void {
    const cx = toChunk(x), cz = toChunk(z), key = cx + ',' + cz;
    if (key !== this.at) {
      this.at = key; this.idle = false;
      const far = this.radius + 2;
      for (const k of [...this.views.keys()]) { const c = this.world.chunks.get(k); if (!c || Math.hypot(c.cx - cx, c.cz - cz) > far) this.drop(k); }
      for (const [k, c] of this.world.chunks) if (Math.max(Math.abs(c.cx - cx), Math.abs(c.cz - cz)) > far + 2) this.world.chunks.delete(k);
    }
    if (this.rebuild(cx, cz, budget, busy)) return;
    if (this.idle) return;
    const end = performance.now() + budget;
    for (const [dx, dz] of this.ring) {
      const v = this.views.get(chunkKey(cx + dx, cz + dz));
      if (v && !v.dirty) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (this.world.chunks.has(chunkKey(cx + dx + i, cz + dz + j))) continue;
        this.world.ensure(cx + dx + i, cz + dz + j);
        if (performance.now() > end) return;
      }
      this.build(cx + dx, cz + dz);
      if (performance.now() > end) return;
    }
    this.idle = true;
  }
  /** Refait les morceaux modifiés. Un geste du joueur (4 au plus) se voit tout de suite ; une grosse explosion s'étale. Vrai s'il en reste. */
  private rebuild(cx: number, cz: number, budget: number, busy: boolean): boolean {
    const now = performance.now(), many = this.urgent.size > 4;
    if (!busy) this.heldSince = 0;
    else if (many) { this.heldSince ||= now; if (now - this.heldSince < 300) return true; this.heldSince = now; }
    const far = (k: number) => { const c = this.world.chunks.get(k); return c ? Math.hypot(c.cx - cx, c.cz - cz) : 0; };
    for (const k of many ? [...this.urgent].sort((a, b) => far(a) - far(b)) : this.urgent) {
      this.urgent.delete(k);
      if (!this.views.has(k)) continue;
      const c = this.world.chunks.get(k)!;
      this.build(c.cx, c.cz);
      if (many && performance.now() - now > budget) return this.urgent.size > 0;
    }
    return false;
  }
  /** Ce morceau est-il affiché ? */
  shows(cx: number, cz: number): boolean { return this.views.has(chunkKey(cx, cz)); }
  /** Part (0 à 1) des morceaux affichés dans un petit rayon : sert à l'écran de chargement. */
  progress(x: number, z: number, r = 3): number {
    const near = this.ring.filter(([a, b]) => Math.hypot(a, b) <= r);
    return near.filter(([a, b]) => this.views.has(chunkKey(toChunk(x) + a, toChunk(z) + b))).length / near.length;
  }

  private build(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.world.ensure(cx + i, cz + j);
    this.drop(key);
    const geo = meshChunk(this.world, this.world.chunks.get(key)!), meshes: THREE.Mesh[] = [];
    for (const pass of ['opaque', 'cutout', 'water', 'glass'] as const) {
      const g = geo[pass];
      if (!g) continue;
      const m = new THREE.Mesh(g, this.mats[pass]);
      // L'eau d'un morceau d'abord : on la voit à travers ses vitres.
      if (pass === 'water') m.renderOrder = -0.5;
      m.position.set(cx * CS, 0, cz * CS); m.updateMatrixWorld(); m.matrixAutoUpdate = false;
      this.scene.add(m); meshes.push(m);
    }
    this.views.set(key, { meshes, dirty: false });
  }
  private drop(key: number): void {
    this.views.get(key)?.meshes.forEach(m => { this.scene.remove(m); m.geometry.dispose(); });
    this.views.delete(key);
  }

  highlight(b: { x: number; y: number; z: number; id: number } | null, car: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null): void {
    this.outline.visible = !!b || !!car;
    this.outline.rotation.set(0, 0, 0, 'YXZ'); this.outline.scale.setScalar(1);
    if (car) { this.outline.position.set(car.x, car.y + 0.5, car.z); this.outline.scale.set(0.92, 1.04, 1.32); this.outline.rotation.set(car.pitch, car.yaw, 0); return; }
    if (!b) return;
    const h = IS_RAIL[b.id] && !isSlope(routesOf(b.id)[0]) ? 0.13 : 1;
    if (IS_SHAPED[b.id]) {
      const all = aimParts(b.id, this.world.near(b.x, b.y, b.z)), lo = (a: number) => Math.min(...all.map(p => p.b[a])) / 16, hi = (a: number) => Math.max(...all.map(p => p.b[a + 3])) / 16;
      this.outline.scale.set(hi(0) - lo(0), hi(1) - lo(1), hi(2) - lo(2));
      this.outline.position.set(b.x + (lo(0) + hi(0)) / 2, b.y + (lo(1) + hi(1)) / 2, b.z + (lo(2) + hi(2)) / 2);
      return;
    }
    this.outline.scale.y = h; this.outline.position.set(b.x + 0.5, b.y + h / 2, b.z + 0.5);
  }
  /** Entoure la tranche que la foreuse va creuser. */
  highlightSlice(s: Slice | null): void {
    this.outline.visible = !!s;
    if (!s) return;
    this.outline.rotation.set(0, 0, 0); this.outline.scale.set(s.x1 - s.x0 + 1, s.y1 - s.y0 + 1, s.z1 - s.z0 + 1);
    this.outline.position.set((s.x0 + s.x1 + 1) / 2, (s.y0 + s.y1 + 1) / 2, (s.z0 + s.z1 + 1) / 2);
  }
  /** Montre jusqu'où un explosif va creuser. */
  showRange(at: { x: number; y: number; z: number; id: number } | null): void {
    this.range.visible = !!at;
    if (at) { this.range.position.set(at.x, at.y, at.z); this.range.scale.setScalar(BOMBS[at.id].radius); }
  }
  burst(x: number, y: number, z: number, color: number): void {
    const { m, p } = this.bits;
    for (let i = 0; i < 12; i++) {
      const k = this.bits.next = (this.bits.next + 1) % p.length;
      p[k] = { x: x + 0.15 + Math.random() * 0.7, y: y + 0.15 + Math.random() * 0.7, z: z + 0.15 + Math.random() * 0.7, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 3, life: 0.55, size: 1 };
      m.setColorAt(k, C(color).multiply(this.sun).multiplyScalar(0.8 + Math.random() * 0.25));
    }
    m.instanceColor!.needsUpdate = true;
  }

  /** Bouffée de fumée de la locomotive. */
  puff(x: number, y: number, z: number): void {
    const { m, p } = this.bits, k = this.bits.next = (this.bits.next + 1) % p.length;
    p[k] = { x, y, z, vx: (Math.random() - 0.5) * 0.5, vy: 1.4 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.5, life: 0.9, size: 1.3 + Math.random() * 1.2, g: 0.6 };
    m.setColorAt(k, C([0xf2f0ea, 0xdad8d6][Math.floor(Math.random() * 2)]).multiply(this.sun));
    m.instanceColor!.needsUpdate = true;
  }

  /** Petit cœur qui monte au-dessus d'un animal caressé. */
  private heart(x: number, y: number, z: number): void {
    const { m, p } = this.bits, a = this.camera.rotation.y, rx = Math.cos(a), rz = -Math.sin(a), ox = (Math.random() - 0.5) * 0.5, c = C([0xff5a72, 0xff8098][Math.floor(Math.random() * 2)]);
    for (const [u, v] of [[-1, 1], [1, 1], [-1, 0], [0, 0], [1, 0], [0, -1]]) {
      const k = this.bits.next = (this.bits.next + 1) % p.length, o = (ox + u * 0.055);
      p[k] = { x: x + rx * o, y: y + 0.1 + v * 0.055, z: z + rz * o, vx: 0, vy: 0.55, vz: 0, life: 0.9, size: 0.42, g: 0 }; m.setColorAt(k, c);
    }
    m.instanceColor!.needsUpdate = true;
  }
  /** Fumée d'un feu ou d'un conduit : elle monte lentement et se disperse. */
  smoke(x: number, y: number, z: number): void {
    const { m, p } = this.bits, k = this.bits.next = (this.bits.next + 1) % p.length;
    p[k] = { x: x + (Math.random() - 0.5) * 0.3, y, z: z + (Math.random() - 0.5) * 0.3, vx: 0.15 + (Math.random() - 0.5) * 0.25, vy: 0.75 + Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.25, life: 1.8 + Math.random(), size: 0.7 + Math.random() * 0.8, g: -0.05 };
    m.setColorAt(k, C([0x8b888c, 0xa9a6a8, 0x767379][Math.floor(Math.random() * 3)]).multiply(this.sun.clone().lerp(C(0xffd9b0), 0.35)));
    m.instanceColor!.needsUpdate = true;
  }

  /** Bloc tenu en main par le personnage. */
  hold(id: number): void { this.avatar.hold(...this.hand(id)); }
  private hand(id: number): [THREE.BufferGeometry, THREE.Material | null] {
    if (!BLOCKS[id]) id = AIR;
    let g = this.handGeo.get(id);
    if (!g) this.handGeo.set(id, (g = isCar(id) ? carModel(id) : isAnimal(id) ? animalModel(id) : isVillager(id) ? folkModel(id) : id === AIR ? new THREE.BufferGeometry() : id === DRILL ? drillModel() : id === CABLE ? cableModel() : IS_RAIL[id] ? blockGeometry(id, 0.3).scale(1, 0.12, 1) : blockGeometry(id, 0.24)));
    return [g, isCar(id) || isAnimal(id) || isVillager(id) || id === DRILL || id === CABLE ? null : BLOCKS[id].pass === 'glass' ? this.mats.glass : this.mats.cutout];
  }
  /**
   * Place la caméra : dans les yeux du personnage, derrière lui ou devant lui.
   * En vue extérieure, elle se rapproche s'il y a un mur derrière.
   * `zoom` change la distance en vue extérieure, et grossit l'image dans les yeux.
   */
  follow(p: Pose, eye: number, eyes: Eyes, zoom = 1): void {
    const m = eyes === 'yeux' ? zoom : 1;
    if (m !== this.magnify) this.lens(m);
    const clear = (v: { x: number; y: number; z: number }) => !this.world.blocked(v.x - 0.17, v.y - 0.17, v.z - 0.17, v.x + 0.17, v.y + 0.17, v.z + 0.17);
    // Plafond bas, par exemple debout dans un train : on baisse les yeux, sinon on verrait à travers la roche.
    let low = 0;
    while (low < 1.3 && !clear({ x: p.x, y: p.y + eye - low, z: p.z })) low += 0.05;
    if (low >= 1.3) low = 0;
    this.duck = low > this.duck ? low : this.duck + (low - this.duck) * 0.15;
    const cam = this.camera, y = p.y + eye - this.duck;
    cam.rotation.set(eyes === 'face' ? -p.pitch : p.pitch, p.yaw + (eyes === 'face' ? Math.PI : 0), 0);
    cam.position.set(p.x, y, p.z);
    let dist = 0;
    if (eyes !== 'yeux') {
      const back = new THREE.Vector3(0, 0, 1).applyEuler(cam.rotation), right = new THREE.Vector3(1, 0, 0).applyEuler(cam.rotation);
      const max = (eyes === 'dos' ? 4.4 : 3.4) / zoom, side = eyes === 'dos' ? 0.6 : 0, up = eyes === 'dos' ? 0.3 : -0.2;
      const at = (d: number) => { const k = d / max; return new THREE.Vector3(p.x + back.x * d + right.x * side * k, y + back.y * d + up * k, p.z + back.z * d + right.z * side * k); };
      while (dist < max && clear(at(dist + 0.1))) dist += 0.1;
      cam.position.copy(at(dist));
    }
    cam.updateMatrixWorld();
    this.avatar.root.visible = this.avatar.shadow.visible = eyes !== 'yeux' && dist > 1;
  }
  /** Lumière reçue par un personnage ou un train à cet endroit. */
  private lightAt(px: number, py: number, pz: number): THREE.Color {
    const x = Math.floor(px), z = Math.floor(pz), l = this.sun, c = this.world.chunks.get(chunkKey(x >> 4, z >> 4));
    let sky = 1, lamp = 0, tint = 0;
    if (c) { const top = c.top[mod(x) + mod(z) * CS]; if (py < top) sky = Math.max(0.2, 0.6 - (top - py + 1) * 0.022); }
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.world.chunks.get(chunkKey((x >> 4) + i, (z >> 4) + j))?.lamps.forEach(q => { const v = lampAt((q[0] - px) ** 2 + (q[1] - py) ** 2 + (q[2] - pz) ** 2, q[4]); if (v > lamp) { lamp = v; tint = q[3]; } });
    const w = lamp * lamp * (3 - 2 * lamp) * (1 - 0.75 * sky * l.g), t = TINTS[tint];
    return new THREE.Color(l.r * sky + w * t[0] + 0.04, l.g * sky + w * t[1] + 0.045, l.b * sky + w * t[2] + 0.06);
  }
  /** `aboard` : debout dans un train, donc sans ombre au sol. */
  animate(dt: number, p: Pose, aboard = false, bed: { x: number; y: number; z: number; d: number } | null = null): void {
    const shown = this.avatar.root.visible, x = Math.floor(p.x), z = Math.floor(p.z), c = this.world.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!shown || !c) return;
    let floor: number | null = null;
    if (!aboard) floor = this.world.floorUnder(p.x, p.z, p.x, p.z, p.y + 0.01, 7);
    this.avatar.update(dt, p, this.lightAt(p.x, p.y + 1, p.z), floor);
    this.avatar.lie(bed);
  }
  /** Boule de feu, fumée et débris. `power` : 1 pour la TNT. */
  blast(x: number, y: number, z: number, debris: number[], power = 1): void {
    const { m, p } = this.bits, wide = Math.sqrt(power), n = Math.min(180, Math.round(64 * wide));
    for (let q = 0; q < n; q++) {
      const i = (q * 64) / n;
      const k = this.bits.next = (this.bits.next + 1) % p.length, kind = i < 22 ? 'fire' : i < 38 ? 'smoke' : 'bit';
      const a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), v = kind === 'fire' ? 9 : kind === 'smoke' ? 4 : 11;
      p[k] = { x, y, z, vx: Math.cos(a) * s * v * wide, vy: u * v * wide + (kind === 'fire' ? 4 : 7), vz: Math.sin(a) * s * v * wide, life: 0.35 * wide + Math.random() * (kind === 'fire' ? 0.25 : 0.7), size: kind === 'bit' ? 1.6 * wide : (5 + Math.random() * 5) * power };
      const c = kind === 'fire' ? C([0xfff2b0, 0xffb347, 0xff7a3d][q % 3]) : kind === 'smoke' ? C([0x6d6a72, 0x9a969c][q % 2]) : C(debris.length ? debris[Math.floor(Math.random() * debris.length)] : 0x777777);
      m.setColorAt(k, kind === 'fire' ? c : c.multiply(this.sun));
    }
    m.instanceColor!.needsUpdate = true;
  }
  /** Affiche les explosifs allumés ; ils clignotent de plus en plus vite. */
  showCharges(list: readonly Charge[]): void {
    while (this.charges.length < list.length) {
      const m = new THREE.Mesh(this.chargeGeo.get(list[0].id), this.mats.opaque);
      m.add(new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), this.flash));
      this.scene.add(m); this.charges.push(m);
    }
    this.charges.forEach((m, i) => {
      const c = list[i];
      m.visible = !!c;
      if (!c) return;
      m.geometry = this.chargeGeo.get(c.id)!;
      m.position.set(c.x, c.y, c.z); m.scale.setScalar(1 + Math.max(0, 0.3 - c.fuse) * 0.5);
      m.children[0].visible = Math.sin(14 / (c.fuse + 0.35)) > 0.2;
    });
  }

  // ---- Carte (voir map.ts) : même scène, autre caméra ----
  private before: TimeOfDay = 'jour';
  /** La carte est toujours en plein jour, pour rester lisible. */
  mapMode(on: boolean): void {
    if (on) { this.before = this.time; this.setTime('jour'); this.outline.visible = this.range.visible = false; this.avatar.root.visible = true; this.avatar.shadow.visible = false; this.mates.hide(); this.ghost.hide(); this.animals.hide(); this.folks.hide(); this.weather.hide(); this.tint(true); }
    else { this.setTime(this.before); this.views.forEach(v => v.meshes.forEach(m => { m.visible = true; })); }
    this.sky.visible = this.bits.m.visible = !on;
    this.scene.background = on ? TIMES.jour.horizon : null;
  }
  get mapSky(): THREE.Color { return TIMES.jour.horizon; }
  /** Morceaux déjà dessinés pour le jeu : la carte les reprend tels quels. */
  drawn(key: number): boolean { return this.views.has(key); }
  showOnly(keys: Set<number>): void { this.views.forEach((v, k) => v.meshes.forEach(m => { m.visible = keys.has(k); })); }
  shownMeshes(): THREE.Mesh[] { return [...this.views.values()].flatMap(v => v.meshes.filter(m => m.visible)); }
  renderMap(camera: THREE.Camera): void {
    const s = this.shared;
    s.uPlain.value = 0; s.uFog.value.copy(TIMES.jour.horizon); s.uFogRange.value.set(1e6, 2e6);
    this.renderer.render(this.scene, camera);
  }

  render(dt: number, underwater: boolean, move = true): void {
    this.weather.update(dt, this.world, this.camera.position, TIMES[this.time].light, move); this.tint();
    const s = this.shared, R = this.radius * CS;
    s.uTime.value = (s.uTime.value + dt) % 3600;
    s.uPlain.value = underwater ? 1 : 0;
    if (underwater) { s.uFog.value.setRGB(0.1, 0.4, 0.56).multiply(this.sun); s.uFogRange.value.set(1, 22); }
    else { const g = this.weather.grey; s.uFogRange.value.set(R * (0.55 - 0.2 * g), R * 0.98); }
    const { m, p } = this.bits, mt = new THREE.Matrix4();
    p.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt; b.vy -= (b.g ?? 14) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const k = Math.max(0, Math.min(1, b.life * 3)) * b.size;
      m.setMatrixAt(i, mt.makeScale(k, k, k).setPosition(b.x, b.y, b.z)); m.instanceMatrix.needsUpdate = true;
    });
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }
}
