import './fonts.css';
import './style.css';
import * as THREE from 'three';
import { AIR, BEDROCK, BLOCKS, IS_SOLID, PALETTE, TNT, WATER } from './blocks';
import { Fluid } from './fluid';
import { Input } from './input';
import { EYE, Player } from './player';
import { keepStorage, setupPwa } from './pwa';
import { boom, sound, thud, unlockSound } from './sound';
import { loadPrefs, savePrefs, Store, type SavedPlayer } from './storage';
import { CS, H, SEA } from './terrain';
import { blockIcon } from './textures';
import { Explosives } from './tnt';
import { WorldView, type Eyes, type TimeOfDay } from './view';
import { chunkKey, World } from './world';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const FIRST_SEED = 2107, REACH = 7;

async function boot(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('view');
  let view: WorldView;
  try { view = new WorldView(canvas); }
  catch (e) { console.error(e); $('status').textContent = "Ce navigateur n'arrive pas à afficher la 3D (WebGL 2). Essaie avec une version récente de Chrome, Firefox, Edge ou Safari."; return; }

  const store = await Store.open(), prefs = loadPrefs();
  const saved = await store.load().catch(e => { console.warn(e); return null; });
  let world = new World(saved?.seed ?? FIRST_SEED, saved?.edits);
  let hasGame = !!saved?.player;
  if (!saved) await store.reset(world.seed).catch(console.warn);
  const player = new Player(world);
  let slot = saved?.player?.slot ?? 0, playing = false, ready = false, target: ReturnType<World['raycast']> = null;

  // ---- Sauvegarde automatique ----
  const dirty = new Set<number>();
  let timer = 0, lastSaved = '';
  const snapshot = (): SavedPlayer => ({ x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch, flying: player.flying, slot });
  const save = async () => {
    clearTimeout(timer); timer = 0;
    const p = snapshot(), sig = JSON.stringify(p);
    if (!hasGame || (!dirty.size && sig === lastSaved)) return;
    const keys = [...dirty]; dirty.clear();
    const rows = keys.map(k => ({ cx: Math.floor(k / 65536) - 32768, cz: (k % 65536) - 32768, edits: world.edits.get(k)! }));
    try { await store.save(p, rows); lastSaved = sig; }
    catch (e) { console.warn(e); keys.forEach(k => dirty.add(k)); toast("La sauvegarde n'a pas fonctionné. L'espace de l'appareil est peut-être plein."); }
  };
  const watch = (w: World) => w.onEdit((e, _before, origin) => {
    dirty.add(chunkKey(e.x >> 4, e.z >> 4));
    if (!timer) timer = setTimeout(save, 400);
    if (origin === 'local') hasGame = true;
  });
  setInterval(save, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { void save(); if (playing) pause(); } });
  addEventListener('pagehide', () => void save());

  // ---- Monde et point de départ ----
  const spawn = () => {
    const t = world.terrain;
    for (let i = 0; i < 4000; i++) {
      const r = 3 * Math.sqrt(i), a = i * 2.4, x = Math.round(r * Math.cos(a)), z = Math.round(r * Math.sin(a)), h = t.height(x, z);
      if (h > SEA + 2 && h < 48 && Math.abs(t.climate(x, z)) < 0.2) {
        const c = world.ensure(x >> 4, z >> 4);
        const top = c.top[(x & 15) + (z & 15) * CS];
        if (top === h + 1) { Object.assign(player, { x: x + 0.5, y: top + 0.01, z: z + 0.5, vx: 0, vy: 0, vz: 0, yaw: 0.6, pitch: -0.08, flying: false }); return; }
      }
    }
    Object.assign(player, { x: 0.5, y: H, z: 0.5, vx: 0, vy: 0, vz: 0 });
  };
  let fluid!: Fluid, tnt!: Explosives, shake = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enter = (w: World) => {
    world = w; player.world = w; view.setWorld(w); watch(w); fluid = new Fluid(w);
    tnt = new Explosives(w, (at, debris) => {
      const d = Math.hypot(at.x - player.x, at.y - player.y - 1, at.z - player.z);
      view.blast(at.x, at.y, at.z, debris); boom(d); player.blast(at.x, at.y, at.z);
      if (!calm) shake = Math.max(shake, Math.min(1, 6 / (d + 3)));
    });
  };
  enter(world);
  if (saved?.player) { const { slot: _s, ...p } = saved.player; Object.assign(player, p); } else spawn();

  // ---- Actions ----
  const ray = new THREE.Raycaster();
  /** Eau en main, on peut viser une source pour la retirer. */
  const aim = (at: { x: number; y: number } | null, water = false) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(at ? new THREE.Vector2(((at.x - r.left) / r.width) * 2 - 1, 1 - ((at.y - r.top) / r.height) * 2) : new THREE.Vector2(), view.camera);
    const { origin, direction } = ray.ray, eye = new THREE.Vector3(player.x, player.y + EYE, player.z);
    // De face, le centre de l'écran montre le personnage : on vise alors ce que lui regarde.
    if (prefs.eyes === 'face' && !at) return world.raycast(eye, new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')), REACH, water);
    // En vue extérieure, le rayon part de la hauteur du personnage, pas des blocs situés entre lui et la caméra.
    return world.raycast(origin.addScaledVector(direction, Math.max(0, eye.sub(origin).dot(direction))), direction, REACH, water);
  };
  const placeCamera = () => view.follow(player, EYE, prefs.eyes);
  const setEyes = (e: Eyes) => { prefs.eyes = e; document.body.classList.toggle('front', e === 'face'); };
  setEyes(prefs.eyes);
  const input = new Input(canvas, {
    look(dx, dy) {
      const k = 0.0023 * prefs.sensitivity;
      player.yaw -= dx * k; player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - dy * k));
    },
    act(kind, at) {
      if (!playing) return;
      placeCamera(); if (kind !== 'pick') view.avatar.swing();
      const held = PALETTE[slot], hit = aim(at, kind === 'break' && held === WATER);
      if (!hit) return;
      if (kind === 'light' || (kind === 'place' && hit.id === TNT && held !== TNT)) { if (hit.id === TNT) { tnt.light(hit.x, hit.y, hit.z); thud('place'); } return; }
      if (kind === 'pick') { const n = PALETTE.indexOf(hit.id); if (n >= 0) select(n); return; }
      if (kind === 'break') {
        if (hit.id === BEDROCK) { toast('Le socle ne se casse pas.'); return; }
        if (world.apply({ x: hit.x, y: hit.y, z: hit.z, id: AIR })) { view.burst(hit.x, hit.y, hit.z, BLOCKS[hit.id].color); thud('break'); }
        return;
      }
      const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
      if (y >= H) { toast('Limite de hauteur atteinte.'); return; }
      if (IS_SOLID[world.get(x, y, z)] || (held !== WATER && player.overlaps(x, y, z))) return;
      if (world.apply({ x, y, z, id: held })) thud('place');
    },
    toggleFly() { player.flying = !player.flying; if (player.flying) player.vy = 3; },
    changeView() {
      const next: Record<Eyes, Eyes> = { dos: 'face', face: 'yeux', yeux: 'dos' };
      setEyes(next[prefs.eyes]); savePrefs(prefs);
      toast({ dos: 'Vue de derrière', face: 'Vue de face', yeux: 'Vue par ses yeux' }[prefs.eyes]);
    },
    slot: n => { if (n < PALETTE.length) select(n); },
    slotBy: d => select((slot + d + PALETTE.length) % PALETTE.length),
    pause: () => pause(),
    dragMode: () => toast('Glisse la souris pour regarder. Clique sur un bloc pour casser, clic droit pour poser.'),
  });
  player.autoJump = input.touch;
  document.body.classList.toggle('touch', input.touch);

  // ---- Barre de blocs ----
  const bar = $('bar'), label = $('label');
  let labelTimer = 0, toastTimer = 0;
  const cells = PALETTE.map((id, n) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-label', BLOCKS[id].name); b.append(blockIcon(id));
    b.addEventListener('pointerdown', e => { e.preventDefault(); select(n); });
    bar.append(b); return b;
  });
  bar.style.setProperty('--n', String(PALETTE.length));
  const told = new Set<number>();
  /** Explique une seule fois par partie les blocs qui ont un usage particulier. */
  const explain = (id: number) => {
    if (!playing || told.has(id) || (id !== TNT && id !== WATER)) return;
    told.add(id);
    toast(id === WATER ? "L'eau s'écoule toute seule. Pour la retirer, casse le bloc où tu l'as posée en gardant l'eau en main."
      : input.touch ? 'Pose la TNT, vise-la, puis touche Allumer. Recule !' : 'Pose la TNT, vise-la, puis appuie sur E pour allumer la mèche. Recule !');
  };
  function select(n: number): void {
    slot = n; view.hold(PALETTE[n]); explain(PALETTE[n]);
    cells.forEach((c, i) => c.setAttribute('aria-pressed', String(i === n)));
    label.textContent = BLOCKS[PALETTE[n]].name; label.classList.add('show');
    clearTimeout(labelTimer); labelTimer = setTimeout(() => label.classList.remove('show'), 1400);
  }
  select(slot < PALETTE.length ? slot : 0);

  // ---- Menu ----
  function toast(t: string): void { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('show'), 1800 + t.length * 38); }
  const play = $<HTMLButtonElement>('play');
  const refreshMenu = () => { play.textContent = hasGame ? 'Reprendre' : 'Jouer'; };
  function pause(): void {
    if (!playing) return;
    playing = false; input.stop(); document.body.classList.remove('playing'); refreshMenu(); disarm(); void save();
  }
  play.addEventListener('click', () => {
    if (!ready) return;
    unlockSound(); keepStorage(); hasGame = true; playing = true; document.body.classList.add('playing'); play.blur(); input.start();
    if (input.touch) player.autoJump = true;
    if (!store.available) toast("Ce navigateur bloque la sauvegarde : tes constructions seront perdues à la fermeture.");
  });

  // Distance d'affichage : adaptée à l'appareil, puis réduite si l'image saccade.
  const small = Math.min(screen.width, screen.height) < 600;
  const auto = { distance: input.touch ? (small ? 5 : 6) : 9, ratio: Math.min(devicePixelRatio || 1, input.touch ? 1.5 : 2) };
  const dist = $<HTMLInputElement>('distance'), distOut = $('distance-v'), sens = $<HTMLInputElement>('sensitivity');
  const radius = () => prefs.distance ?? auto.distance;
  const applyRadius = () => { view.setRadius(radius()); dist.value = String(radius()); distOut.textContent = `${radius() * CS} blocs${prefs.distance === null ? ' (auto)' : ''}`; };
  dist.addEventListener('input', () => { prefs.distance = Number(dist.value); applyRadius(); savePrefs(prefs); });
  sens.value = String(prefs.sensitivity);
  sens.addEventListener('input', () => { prefs.sensitivity = Number(sens.value); savePrefs(prefs); });
  const times = [...document.querySelectorAll<HTMLButtonElement>('[data-time]')];
  const setTime = (t: TimeOfDay) => { prefs.time = t; view.setTime(t); times.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.time === t))); };
  times.forEach(b => b.addEventListener('click', () => { setTime(b.dataset.time as TimeOfDay); savePrefs(prefs); }));
  setTime(prefs.time);
  const snd = $<HTMLInputElement>('sound');
  snd.checked = sound.on = prefs.sound;
  snd.addEventListener('change', () => { prefs.sound = sound.on = snd.checked; savePrefs(prefs); });
  const full = $('full');
  if (!document.fullscreenEnabled) full.hidden = true;
  full.addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { full.hidden = true; }); });
  const fresh = $<HTMLButtonElement>('fresh');
  let armed = false;
  function disarm(): void { armed = false; fresh.textContent = 'Nouveau monde'; fresh.classList.remove('danger'); }
  fresh.addEventListener('click', async () => {
    if (!armed) { armed = true; fresh.textContent = 'Effacer ce monde et en créer un autre ?'; fresh.classList.add('danger'); return; }
    disarm();
    ready = false; dirty.clear(); clearTimeout(timer); timer = 0; hasGame = false;
    const w = new World(Math.floor(Math.random() * 1e9));
    try { await store.reset(w.seed); } catch (e) { console.warn(e); }
    enter(w); spawn(); refreshMenu();
  });
  setupPwa($<HTMLButtonElement>('install'), $('install-help'));
  refreshMenu(); applyRadius();

  // ---- Boucle de jeu ----
  const resize = () => view.resize(innerWidth, innerHeight, auto.ratio);
  addEventListener('resize', resize); resize();
  let last = performance.now(), slow = { t: 0, n: 0 }, drift = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
    view.stream(player.x, player.z, ready ? (input.touch ? 5 : 7) : 24);
    if (!ready) {
      const p = view.progress(player.x, player.z);
      $('status').textContent = `Création du monde ${Math.round(p * 100)} %`;
      if (p >= 1) { ready = true; player.unstick(); $('status').textContent = ''; }
      play.disabled = !ready;
    }
    if (playing) {
      player.update(dt, input.intent()); fluid.update(dt); tnt.update(dt); placeCamera();
      shake = Math.max(0, shake - dt * 2);
      if (shake) { view.camera.rotation.x += Math.sin(now / 17) * shake * 0.03; view.camera.rotation.z = Math.sin(now / 23) * shake * 0.03; }
      target = input.dragLook ? null : aim(null, PALETTE[slot] === WATER);
      drift = 0;
      if (raw < 0.5) { slow.t += raw; slow.n++; }
      if (slow.t > 4) {
        if (slow.n / slow.t < 38) {
          if (auto.ratio > 1) { auto.ratio = Math.max(1, auto.ratio - 0.5); resize(); }
          else if (prefs.distance === null && auto.distance > 4) { auto.distance--; applyRadius(); }
        }
        slow = { t: 0, n: 0 };
      }
    } else {
      target = null; drift += dt;
      placeCamera();
      if (!hasGame) { view.camera.position.set(player.x, player.y + EYE + 9, player.z); view.camera.rotation.set(-0.2, player.yaw + drift * 0.03, 0); }
    }
    view.highlight(target); view.showCharges(tnt.charges);
    document.body.classList.toggle('on-tnt', target?.id === TNT);
    document.body.classList.toggle('flying', player.flying);
    view.animate(playing ? dt : 0, player);
    const eye = view.camera.position;
    view.render(dt, playing && player.submerged(eye.y, eye.x, eye.z));
  };
  requestAnimationFrame(frame);
  Object.assign(window, { cubaterre: { get fluid() { return fluid; }, get tnt() { return tnt; }, player, view, input, get world() { return world; }, get ready() { return ready; } } });
}
void boot();
