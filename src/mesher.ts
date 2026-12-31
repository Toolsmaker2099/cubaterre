import * as THREE from 'three';
import { AIR, BLOCKS, DETECTOR, GLOWS, IS_OPAQUE, IS_RAIL, IS_SHAPED, IS_WATER, IS_TURBO, LIGHT, T, waterHeight, type Pass } from './blocks';
import { DX, DZ, isCurve, isJunction, isSlope, isSwitch, railPoint, routesOf, SHAPES, signalBoxes, switchState } from './rails';
import { drawParts, isFlat, type Part } from './shapes';
import { CS, H, idx } from './terrain';
import { chunkKey, type Chunk, type Lamp, type World } from './world';

/** Faces d'un cube : normale, origine, axes u et v (u × v = normale), luminosité de l'orientation. */
const FACES = [
  { n: [1, 0, 0], o: [1, 0, 1], u: [0, 0, -1], v: [0, 1, 0], s: 0.8 },
  { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], s: 0.74 },
  { n: [0, 1, 0], o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1], s: 1 },
  { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], s: 0.55 },
  { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], s: 0.88 },
  { n: [0, 0, -1], o: [1, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], s: 0.66 },
];
const P = CS + 2, PP = P * P;
const pad = new Uint16Array(PP * (H + 2)), tops = new Uint8Array(PP);
const AO = [0.48, 0.66, 0.83, 1];
export const LAMP_REACH = 9;
const FAR = LAMP_REACH * LAMP_REACH;
/** Lumière d'une lampe au carré de distance `q` (1 = contre elle, 0 = hors de portée). Une lampe faible compte comme plus lointaine. */
export const lampAt = (q: number, dim: number): number => Math.max(0, 1 - Math.sqrt(q + dim) / LAMP_REACH);

/**
 * Lumière des lampes à chaque coin de case du morceau. C'est une transformée en distance, axe après axe :
 * le coût ne dépend presque pas du nombre de lampes, donc un mur entier de blocs lumineux reste fluide.
 */
const L = CS + 1, LL = L * L, Z = CS + 2 * LAMP_REACH;
const rowQ = new Float32Array(L * Z * H), rowT = new Uint8Array(L * Z * H), planeQ = new Float32Array(LL * H), planeT = new Uint8Array(LL * H);
const lampQ = new Float32Array(LL * (H + 2)), lampT = new Uint8Array(LL * (H + 2)), lampV = new Float32Array(LL * (H + 2));
function lightField(lamps: Lamp[], ox: number, oz: number, ny: number): boolean {
  const levels: number[] = [], seen = new Uint8Array(H);
  for (const [wx, wy, wz, tint, dim] of lamps) {
    const x = wx - ox, y = Math.floor(wy), z = Math.floor(wz - oz) + LAMP_REACH;
    if (z < 0 || z >= Z || x < -LAMP_REACH || x > CS + LAMP_REACH) continue;
    if (!seen[y]) { seen[y] = 1; levels.push(y); rowQ.fill(FAR, y * L * Z, (y + 1) * L * Z); }
    for (let i = 0, o = (y * Z + z) * L; i < L; i++, o++) { const q = (i - x) * (i - x) + dim; if (q < rowQ[o]) { rowQ[o] = q; rowT[o] = tint; } }
  }
  if (!levels.length) return false;
  for (const y of levels) for (let z = 0; z < L; z++) for (let x = 0; x < L; x++) {
    let best = FAR, tint = 0;
    for (let k = 0; k < 2 * LAMP_REACH; k++) {
      const o = (y * Z + z + k) * L + x, d = k + 0.5 - LAMP_REACH, q = rowQ[o] + d * d;
      if (q < best) { best = q; tint = rowT[o]; }
    }
    planeQ[y * LL + z * L + x] = best; planeT[y * LL + z * L + x] = tint;
  }
  lampQ.fill(FAR, 0, ny * LL); lampT.fill(0, 0, ny * LL);
  for (const l of levels) for (let y = Math.max(0, l - LAMP_REACH + 1); y < Math.min(ny, l + LAMP_REACH + 1); y++) {
    const d = (y - l - 0.5) ** 2;
    for (let i = 0, a = l * LL, b = y * LL; i < LL; i++, a++, b++) { const q = planeQ[a] + d; if (q < lampQ[b]) { lampQ[b] = q; lampT[b] = planeT[a]; } }
  }
  for (let i = 0; i < ny * LL; i++) lampV[i] = lampAt(lampQ[i], 0);
  return true;
}

/** Position d'une texture : 128 = une case entière. */
export const UV = 128;
/** aData = couche, ombre, ciel, lampe ; aTex = u, v, couleur de la lampe (TINTS), éclat (1 = pleine lumière, 2 = flamme animée). */
class Buf {
  pos = new Float32Array(4096 * 3); dat = new Uint8Array(4096 * 4); tex = new Uint8Array(4096 * 4); ind = new Uint32Array(6144); v = 0; i = 0;
  reset() { this.v = 0; this.i = 0; }
  room() {
    if ((this.v + 4) * 3 > this.pos.length) {
      const p = new Float32Array(this.pos.length * 2); p.set(this.pos); this.pos = p;
      const d = new Uint8Array(this.dat.length * 2); d.set(this.dat); this.dat = d;
      const t = new Uint8Array(this.tex.length * 2); t.set(this.tex); this.tex = t;
      const n = new Uint32Array(this.ind.length * 2); n.set(this.ind); this.ind = n;
    }
  }
}
const bufs: Record<Pass, Buf> = { opaque: new Buf(), cutout: new Buf(), glass: new Buf(), water: new Buf() };

/** Construit la géométrie d'un morceau. Les huit voisins doivent déjà être générés. */
export function meshChunk(world: World, c: Chunk): Record<Pass, THREE.BufferGeometry | null> {
  let maxY = 0;
  const lamps: Lamp[] = [], ox = c.cx * CS, oz = c.cz * CS;
  pad.fill(AIR);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const n = world.chunks.get(chunkKey(c.cx + dx, c.cz + dz))!;
    lamps.push(...n.lamps);
    const x0 = dx < 0 ? CS - 1 : 0, x1 = dx > 0 ? 0 : CS - 1, z0 = dz < 0 ? CS - 1 : 0, z1 = dz > 0 ? 0 : CS - 1;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const q = x + dx * CS + 1 + (z + dz * CS + 1) * P;
      tops[q] = n.top[x + z * CS];
      for (let y = 0; y < H; y++) {
        const b = n.data[idx(x, y, z)];
        if (b) { pad[q + (y + 1) * PP] = b; if (y > maxY) maxY = y; }
      }
    }
  }
  for (const k in bufs) bufs[k as Pass].reset();
  const ny = Math.min(H, maxY + 1) + 1, bright = lightField(lamps, ox, oz, ny);
  /** Lumière et couleur des lampes en un point du morceau ; entre deux coins de case, on fait la moyenne. */
  let tone = 0;
  const lampOf = (px: number, py: number, pz: number): number => {
    if (!bright) { tone = 0; return 0; }
    const x = Math.max(0, Math.min(CS, px)), y = Math.max(0, Math.min(ny - 1, py)), z = Math.max(0, Math.min(CS, pz));
    const a = Math.min(CS - 1, Math.floor(x)), b = Math.min(ny - 2, Math.floor(y)), c = Math.min(CS - 1, Math.floor(z)), u = x - a, v = y - b, w = z - c, o = (b * L + c) * L + a;
    tone = lampT[o + (u > 0.5 ? 1 : 0) + (w > 0.5 ? L : 0) + (v > 0.5 ? LL : 0)];
    const row = (q: number) => lampV[q] * (1 - u) + lampV[q + 1] * u, side = (q: number) => row(q) * (1 - w) + row(q + L) * w;
    return side(o) * (1 - v) + side(o + LL) * v;
  };

  const sky = (i: number): number => {
    const y = Math.floor(i / PP) - 1, t = tops[i % PP];
    return y >= t ? 1 : Math.max(0.16, 0.6 - (t - y) * 0.022);
  };
  /** Hauteur de l'eau à un coin, commune aux quatre cases qui s'y touchent : la surface reste continue. */
  const corner = (i: number, sx: number, sz: number): number => {
    let sum = 0, n = 0, still = false;
    for (const q of [i, i + sx, i + sz * P, i + sx + sz * P]) {
      const b = pad[q];
      if (IS_WATER[b]) {
        if (IS_WATER[pad[q + PP]]) return 1;
        const h = waterHeight(b);
        sum += h; n++; if (h > 0.87) still = true;
      } else if (b === AIR) n++;
    }
    // Le bord d'une source garde sa pleine hauteur : c'est ce que le shader fait onduler.
    return still ? 0.88 : Math.max(0.06, sum / n);
  };
  /** Quatre coins dans le sens direct ; `turn` fait tourner la texture par quarts de tour, ou donne u et v (0 ou 1) de chaque coin. */
  const quad = (p: [number, number, number][], layer: number, shade: number, light: number, turn: number | [number, number][] = 0, glow = 0) => {
    const buf = bufs.cutout, base = buf.v;
    buf.room();
    p.forEach(([px, py, pz], k) => {
      const lamp = lampOf(px, py, pz);
      buf.pos.set([px, py, pz], buf.v * 3);
      const c = typeof turn === 'number' ? (k + turn) & 3 : 0, [u, v] = typeof turn === 'number' ? [c === 1 || c === 2 ? 1 : 0, c >= 2 ? 1 : 0] : turn[k];
      buf.dat.set([layer, shade * 255, light * 255, lamp * 255], buf.v * 4);
      buf.tex.set([u * UV, v * UV, tone, glow], buf.v * 4);
      buf.v++;
    });
    for (const q of [0, 1, 2, 0, 2, 3]) buf.ind[buf.i++] = base + q;
  };
  /** Formes faites de boîtes. La texture suit la grille : les motifs continuent d'un bloc à l'autre. */
  const shape = (x: number, y: number, z: number, i: number, parts: readonly Part[]) => {
    const def = BLOCKS[pad[i]], buf = bufs[def.pass];
    for (const { b, tex, glow = 0, fit } of parts) for (let f = 0; f < 6; f++) {
      const F = FACES[f], a = F.n[0] ? 0 : F.n[1] ? 1 : 2, up = F.n[a] > 0, side = b[up ? a + 3 : a], ni = i + F.n[0] + F.n[2] * P + F.n[1] * PP;
      if (isFlat(b, a)) continue;
      if (side === (up ? 16 : 0) && (IS_OPAQUE[pad[ni]] || (f === 3 && y === 0))) continue;
      // Le haut d'une colonne est en plein ciel même si le bloc qui s'y trouve fait de l'ombre.
      const light = sky(Math.min(pad.length - 1, (f === 2 ? i : ni) + PP));
      buf.room();
      const base = buf.v;
      for (let k = 0; k < 4; k++) {
        const cu = k === 1 || k === 2, cv = k >= 2;
        /** Coordonnée du coin sur chaque axe, en seizièmes. */
        const q = [0, 1, 2].map(e => (e === a ? side : (F.u[e] ? (F.u[e] > 0) === cu : (F.v[e] > 0) === cv) ? b[e + 3] : b[e]));
        const px = x + q[0] / 16, py = y + q[1] / 16, pz = z + q[2] / 16;
        const lamp = glow ? 1 : lampOf(px, py, pz);
        // Position dans la face, depuis son origine et le long de ses axes.
        const uv = (axis: number[]) => axis.reduce((s, w, e) => s + w * (q[e] - F.o[e] * 16), 0) * (UV / 16);
        buf.pos.set([px, py, pz], buf.v * 3);
        buf.dat.set([tex ?? (f === 2 ? def.top : f === 3 ? def.bottom : def.side), F.s * 255, light * 255, lamp * 255], buf.v * 4);
        buf.tex.set([fit ? (cu ? UV : 0) : Math.max(0, Math.min(UV, uv(F.u))), fit ? (cv ? UV : 0) : Math.max(0, Math.min(UV, uv(F.v))), tone, glow], buf.v * 4);
        buf.v++;
      }
      for (const q of [0, 1, 2, 0, 2, 3]) buf.ind[buf.i++] = base + q;
    }
  };
  /** Deux files de rail en relief, de t0 à t1 le long de la voie. `lift` : hauteur du dessus. */
  const metal = (x: number, y: number, z: number, shape: number, light: number, from = 0, to = 1, lift = 0.11, bright = 1, tex: number = T.railMetal) => {
    const [a, b] = SHAPES[shape], n = isCurve(shape) ? 5 : 1;
    // Point décalé sur le côté de la voie, à la hauteur voulue.
    const at = (t: number, off: number, up: number): [number, number, number] => {
      const p = railPoint(a, b, t), q = railPoint(a, b, Math.min(1, t + 0.01)), r = railPoint(a, b, Math.max(0, t - 0.01));
      // Aux deux bouts, la direction exacte évite un jour entre deux cases.
      let dx = q[0] - r[0], dz = q[2] - r[2];
      if (t === 0) { dx = -DX[a.d]; dz = -DZ[a.d]; } else if (t === 1) { dx = DX[b.d]; dz = DZ[b.d]; }
      const l = Math.hypot(dx, dz);
      return [x + p[0] - (dz / l) * off, y + p[1] + up, z + p[2] + (dx / l) * off];
    };
    for (const c of [-0.33, 0.33]) for (let k = 0; k < n; k++) {
      const t0 = from + ((to - from) * k) / n, t1 = from + ((to - from) * (k + 1)) / n, l = c - 0.04, r = c + 0.04;
      quad([at(t0, l, lift), at(t0, r, lift), at(t1, r, lift), at(t1, l, lift)], tex, bright, light);
      quad([at(t0, r, 0.02), at(t1, r, 0.02), at(t1, r, lift), at(t0, r, lift)], tex, 0.62 * bright, light);
      quad([at(t1, l, 0.02), at(t0, l, 0.02), at(t0, l, lift), at(t1, l, lift)], tex, 0.62 * bright, light);
    }
  };
  const CORNERS = [[0, 1], [1, 1], [1, 0], [0, 0]];
  /** Aiguillage ou croisement : deux voies dans la même case. */
  const junction = (x: number, y: number, z: number, i: number, id: number) => {
    const light = sky(i), bed = CORNERS.map(([cx, cz]): [number, number, number] => [x + cx, y + 0.03, z + cz]), [first, second] = routesOf(id);
    metal(x, y, z, first, light);
    if (!isSwitch(id)) { quad(bed, T.crossBed, 1, light); metal(x, y, z, second, light, 0, 1, 0.104); return; }
    const { trunk, side, turned } = switchState(id);
    // Dans la texture, l'entrée est en bas et la voie déviée part à gauche.
    quad(bed, T.switchBed, 1, light, CORNERS.map(([cx, cz]) => [0.5 - (cx - 0.5) * DX[side] - (cz - 0.5) * DZ[side], 0.5 - (cx - 0.5) * DX[trunk] - (cz - 0.5) * DZ[trunk]]));
    // La voie qui n'est pas choisie est coupée du côté de l'entrée.
    const cut = SHAPES[second][0].d === trunk ? [0.42, 1] : [0, 0.58];
    metal(x, y, z, second, light, cut[0], cut[1], 0.095, 0.72);
    const [post, lamp] = signalBoxes(id);
    shape(x, y, z, i, [{ b: post, tex: T.railMetal }, { b: lamp, tex: turned ? T.signalTurn : T.signalGo, glow: 1 }]);
  };
  /** Ballast et traverses en texture, puis les rails. */
  const rail = (x: number, y: number, z: number, i: number, shape: number, turbo: boolean) => {
    const [a] = SHAPES[shape], light = sky(i), h = (cx: number, cz: number) => {
      const up = a.up ? a : null;
      return y + 0.03 + (up ? (DX[up.d] ? (DX[up.d] > 0 ? cx : 1 - cx) : DZ[up.d] > 0 ? cz : 1 - cz) : 0);
    };
    const bed = CORNERS.map(([cx, cz]): [number, number, number] => [x + cx, h(cx, cz), z + cz]);
    // Virage : la texture tourne autour du coin (u = 0, v = 0), c'est-à-dire -x +z.
    const turn = isCurve(shape) ? [3, 2, 0, 1][shape - 6] : DX[a.d] ? 1 : 0;
    quad(bed, isCurve(shape) ? T.railCurve : T.railStraight, 1, light, turn);
    if (isSlope(shape)) quad([bed[3], bed[2], bed[1], bed[0]], T.railStraight, 0.55, light, turn);
    // Losanges lumineux entre les rails, un peu au-dessus des traverses.
    if (turbo) quad(bed.map(([px, py, pz]): [number, number, number] => [px, py + 0.02, pz]), isCurve(shape) ? T.turboCurve : T.turboStraight, 1, light, turn, 1);
    metal(x, y, z, shape, light, 0, 1, 0.11, 1, turbo ? T.turboMetal : T.railMetal);
    // Détecteur : une plaque rouge entre les rails, allumée quand un train passe.
    const id = pad[i];
    if (id >= DETECTOR && id < DETECTOR + 20) {
      const on = id >= DETECTOR + 10, tex = on ? T.signalTurn : T.concrete + 4, lift = 0.07;
      quad(bed.map(([px, py, pz]): [number, number, number] => [x + 0.5 + (px - x - 0.5) * 0.46, y + (py - y) * 0.46 + (bed.reduce((s, q) => s + q[1] - y, 0) / 4) * 0.54 + lift, z + 0.5 + (pz - z - 0.5) * 0.46]), tex, 1, light, 0, on ? 1 : 0);
    }
  };
  const ao = [0, 0, 0, 0];
  for (let y = 0; y <= maxY; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const i = x + 1 + (z + 1) * P + (y + 1) * PP, id = pad[i];
    if (!id) continue;
    if (isJunction(id)) { junction(x, y, z, i, id); continue; }
    if (IS_RAIL[id]) { rail(x, y, z, i, routesOf(id)[0], IS_TURBO[id] === 1); continue; }
    if (IS_SHAPED[id]) { shape(x, y, z, i, drawParts(id, d => pad[i + (d < 4 ? DX[d] + DZ[d] * P : d === 4 ? PP : -PP)])); continue; }
    const def = BLOCKS[id], buf = bufs[def.pass];
    const wet = IS_WATER[id] === 1, low = wet && !IS_WATER[pad[i + PP]];
    for (let f = 0; f < 6; f++) {
      if (f === 3 && y === 0) continue;
      const F = FACES[f], ni = i + F.n[0] + F.n[2] * P + F.n[1] * PP, nb = pad[ni];
      if (IS_OPAQUE[nb] || (def.pass !== 'opaque' && (nb === id || (wet && IS_WATER[nb])))) { if (!(low && f === 2)) continue; }
      if (wet && nb !== AIR && !IS_RAIL[nb] && !IS_SHAPED[nb] && f !== 2) continue;
      const du = F.u[0] + F.u[2] * P + F.u[1] * PP, dv = F.v[0] + F.v[2] * P + F.v[1] * PP;
      const layer = f === 2 ? def.top : f === 3 ? def.bottom : def.side;
      buf.room();
      const base = buf.v;
      for (let k = 0; k < 4; k++) {
        const cu = k === 1 || k === 2 ? 1 : 0, cv = k >= 2 ? 1 : 0;
        const a = ni + (cu ? du : -du), b = ni + (cv ? dv : -dv), d = a + (cv ? dv : -dv);
        const oa = IS_OPAQUE[pad[a]], ob = IS_OPAQUE[pad[b]], od = IS_OPAQUE[pad[d]];
        ao[k] = GLOWS[id] || wet ? 3 : oa && ob ? 0 : 3 - oa - ob - od;
        let light = sky(ni), n = 1;
        if (!oa) { light += sky(a); n++; }
        if (!ob) { light += sky(b); n++; }
        if (!od && !(oa && ob)) { light += sky(d); n++; }
        const px = x + F.o[0] + F.u[0] * cu + F.v[0] * cv, pz = z + F.o[2] + F.u[2] * cu + F.v[2] * cv;
        let py = y + F.o[1] + F.u[1] * cu + F.v[1] * cv;
        if (low && py > y) py = y + corner(i, px > x ? 1 : -1, pz > z ? 1 : -1);
        const lamp = GLOWS[id] ? 1 : lampOf(px, py, pz);
        const p3 = buf.v * 3, p4 = buf.v * 4;
        buf.pos[p3] = px; buf.pos[p3 + 1] = py; buf.pos[p3 + 2] = pz;
        buf.dat[p4] = layer; buf.tex[p4] = cu * UV; buf.tex[p4 + 1] = cv * UV; buf.tex[p4 + 2] = GLOWS[id] ? 0 : tone; buf.tex[p4 + 3] = id >= LIGHT && id < LIGHT + 12 ? 1 : 0;
        buf.dat[p4 + 1] = AO[ao[k]] * F.s * 255;
        buf.dat[p4 + 2] = (light / n) * 255;
        buf.dat[p4 + 3] = lamp * 255;
        buf.v++;
      }
      const q = ao[0] + ao[2] >= ao[1] + ao[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
      for (const e of q) buf.ind[buf.i++] = base + e;
    }
  }
  const sphere = new THREE.Sphere(new THREE.Vector3(CS / 2, (maxY + 1) / 2, CS / 2), Math.hypot(CS / 2, CS / 2, (maxY + 1) / 2));
  const make = (b: Buf) => {
    if (!b.v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, b.v * 3), 3));
    g.setAttribute('aData', new THREE.BufferAttribute(b.dat.slice(0, b.v * 4), 4));
    g.setAttribute('aTex', new THREE.BufferAttribute(b.tex.slice(0, b.v * 4), 4));
    g.setIndex(new THREE.BufferAttribute(b.v < 65536 ? Uint16Array.from(b.ind.subarray(0, b.i)) : b.ind.slice(0, b.i), 1));
    g.boundingSphere = sphere;
    return g;
  };
  return { opaque: make(bufs.opaque), cutout: make(bufs.cutout), glass: make(bufs.glass), water: make(bufs.water) };
}
