import './fonts.css';
import './style.css';
import * as THREE from 'three';
import { KINDS, MOST_KEPT, Animals, type Beast } from './animals';
import { AIR, ANIMALS, VILLAGERS, CARROT, CHAIR, CROPS, FLOWER, FLOWERS, PAINTING, SAPLING, SAPLINGS, SOFA, SOFAS, TABLE, BED, BEDROCK, BEDS, BLOCKS, BOMBS, AND, BARRIER, BELL, BRIDGE, BRAZIER, BUTTON, CABLE, CAMPFIRE, CANDLE, craterWidth, CROSS, DELAYS, DETECTOR, DOOR, DRILL, FLUE, GATE, HEARTH, IS_ACTIVE, IS_FREE, IS_RAIL, IS_SOURCE, IS_WATER, isAnimal, itemOf, KEG, LADDER, LEVER, LIFT, MEGA, OR, PLACE, PLATE, POST, RAIL, SIGN, SIGNAL, SUPER, SWITCH, TABLE_LAMP, TIMER, TNT, TOGGLE, TORCH, TRAIN, TRAPDOOR, TURBO, WAGON, WATER, APPLES, LEAVES, LOG, PLANKS, WORKBENCH } from './blocks';
import { Bag, Can, Farm } from './harvest';
import { Builder } from './builder';
import { BuildPanel } from './buildpanel';
import { Circuit } from './circuit';
import { Drill, WAYS } from './drill';
import { Fluid } from './fluid';
import { Garden } from './garden';
import { isCrop, isPainting, isPlant, isRipe, isSapling, isSeat, nextPainting, planHome, seatOf as seatAt, watchHome } from './home';
import { Hotbar } from './hotbar';
import { Input, type Actions } from './input';
import { bedPair, flip, flueTop, hasText, isBed, isFire, isLit, isSign, placeName, planObject, touchLight, watchObjects } from './objects';
import { anchor, isBarrier, isBell, isBridge, isButton, isCommand, isDown, isLever, isLift, isLogic, isSignal, isTarget, isTimer, planMachine, reserved, watchMachines } from './machines';
import { WorldMap } from './map';
import { EYE, Player } from './player';
import { keepStorage, setupPwa } from './pwa';
import { convertRail, flipped, isSwitch, placeJunction, placeRail, watchRails } from './rails';
import { canOpen, isOpen, plan, solidParts, toggle, watchShapes, type Placed, type Target } from './shapes';
import { boom, cry, chuff, clack, click, crackle, ding, lullaby, rumble, sound, thud, unlockSound, whistle, whoosh } from './sound';
import { SignEditor } from './signeditor';
import { CharacterScreen } from './character';
import { Cloud } from './cloud';
import { chunksOf, Party, PartyError, partyReady, pseudo, readParty } from './party';
import { reflect, type Cell } from './pattern';
import { PartyPanel } from './partypanel';
import { RailNet } from './railnet';
import { BEYOND, SKY } from './rules';
import { loadPrefs, local, savePrefs, Store, toEdits, type Room, type SavedPlayer, type WorldRow } from './storage';
import { CS, H, isKind, type Kind } from './terrain';
import { Explosives } from './tnt';
import { isCar, Trains, wrapAngle, type Ahead, type Car } from './trains';
import { WorldView, type Eyes, type TimeOfDay } from './view';
import { chunkKey, World, type Vec } from './world';
import { setSky, SKIES, skyOf, type Sky } from './weather';
import { quarter, turnsAhead, turnsPlaced } from './turn';
import { isVillager, MOST_FOLKS, phrase, Villagers, type Folk } from './villagers';
import { WorldsMenu } from './worldsmenu';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const FISH = ANIMALS[3];
const FIRST_SEED = 2107, REACH = 7;

async function boot(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('view');
  let view: WorldView;
  try { view = new WorldView(canvas); }
  catch (e) { console.error(e); $('status').textContent = "Ce navigateur n'arrive pas à afficher la 3D (WebGL 2). Essaie avec une version récente de Chrome, Firefox, Edge ou Safari."; return; }

  /** L'apparence appartient au joueur : la même dans tous ses mondes. */
  let dressing = 0;
  const character = new CharacterScreen($('character'), look => { view.avatar.dress(look); clearTimeout(dressing); dressing = setTimeout(() => party.dress(), 800); });

  const store = await Store.open(), prefs = loadPrefs();
  type Opened = NonNullable<Awaited<ReturnType<Store['load']>>>;
  const newest = async (): Promise<Opened | null> => {
    // La partie d'un autre joueur se rejoint depuis la liste : au démarrage, on montre un monde d'ici.
    const rows = (await store.list()).filter(r => !r.room?.guest), last = local.get('monde'), row = rows.find(r => r.id === last) ?? rows[0];
    return row ? store.load(row.id) : null;
  };
  const saved = await newest().catch(e => { console.warn(e); return null; });
  /** Monde ouvert. `stored` : il existe déjà sur l'appareil ; un monde jamais joué n'est pas enregistré. */
  let current = { id: saved?.row.id ?? crypto.randomUUID(), name: saved?.row.name ?? 'Mon monde', seed: saved?.row.seed ?? FIRST_SEED, kind: saved?.row.kind ?? 'varie' as Kind, room: saved?.row.room as Room | undefined, stored: !!saved };
  let world = new World(current.seed, saved ? toEdits(saved.chunks) : undefined, current.kind);
  let hasGame = !!saved?.row.player;
  const player = new Player(world);
  let playing = false, ready = false, waiting = '', target: { block: ReturnType<World['raycast']>; car: Car | null; beast?: Beast | null; folk?: Folk | null } = { block: null, car: null };
  const drill = new Drill(), builder: Builder = new Builder(world, () => hotbar.held);
  /** Changements du geste en cours, à refaire de l'autre côté du miroir. */
  let gesture: (Cell & { before: number })[] | null = null;

  // ---- Sauvegarde automatique ----
  const dirty = new Set<number>();
  let timer = 0, lastSaved = '', trainsEdited = false;
  const snapshot = (): SavedPlayer => ({ x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch, flying: player.flying, slot: hotbar.slot, bar: [...hotbar.ids], ...(bag ? { bag: bag.save() } : {}) });
  const signature = () => JSON.stringify([snapshot(), trains.save()]);
  const save = async () => {
    clearTimeout(timer); timer = 0;
    const w = current, sig = signature();
    if (!hasGame || (w.stored && !dirty.size && !trainsEdited && sig === lastSaved)) return;
    const keys = [...dirty], edited = keys.length > 0 || trainsEdited, create = !w.stored, before = lastSaved;
    const guest = !!w.room?.guest;
    dirty.clear(); trainsEdited = false; w.stored = true; lastSaved = sig;
    const rows = keys.map(k => ({ cx: Math.floor(k / 65536) - 32768, cz: (k % 65536) - 32768, edits: world.edits.get(k)! }));
    try {
      await store.save(w, create, edited, snapshot(), guest ? [] : trains.save(), guest ? [] : world.saveSigns(), guest ? [] : rows);
      if (create) { local.set('monde', w.id); void worlds.refresh(); }
      if (edited) cloud.touch();
    } catch (e) {
      console.warn(e);
      if (current === w) { keys.forEach(k => dirty.add(k)); trainsEdited ||= edited; lastSaved = before; if (create) w.stored = false; }
      toast("La sauvegarde n'a pas fonctionné. L'espace de l'appareil est peut-être plein.");
    }
  };
  /** Les trains ne sont pas des blocs : on programme leur sauvegarde à part. */
  const hasEdit = () => { hasGame = true; trainsEdited = true; if (!timer) timer = setTimeout(save, 400); };
  // ---- Partie à plusieurs (party.ts) ----
  /** Avant l'entrée dans une partie, le bouton Jouer attend. */
  let joining = '', swings = 0, panel: PartyPanel | null = null;
  const party: Party = new Party({
    me: () => ({ name: pseudo.get() || 'Joueur', look: character.current }),
    changed: () => panel?.refresh(),
    tell: t => tell(t),
    said: (p, t) => toast(`${p.name} : ${t}`),
    touched: () => { if (ready && !ride && !seat && !player.fits(player.x, player.y, player.z)) player.unstick(); },
    over: e => void ended(e),
    seat: (id, who) => { const car = trains.cars.find(c => c.id === id); return car && trains.loaded(car) ? seatOf(car, who) : null; },
  });
  /** La partie s'arrête pour nous : le monde de l'hôte lui reste, un invité retourne dans un monde à lui. */
  const ended = async (e: PartyError) => {
    pause();
    const { id, room } = current;
    if (e.why !== 'ailleurs' && e.why !== 'version') {
      if (room?.guest) { await store.remove(id); await openLatest(); }
      else if (e.why === 'fini' || e.why === 'inconnu') { current.room = undefined; await store.link(id, undefined); party.detach(); void worlds.refresh(); }
    } else if (room?.guest) await openLatest();
    tell(e.message);
  };
  /** Se connecte à la partie du monde affiché. Sans réseau, l'hôte peut s'y promener, et la connexion est réessayée. */
  const reach = (room: Room) => {
    joining = 'Connexion à la partie';
    party.join(room).catch(e => { if (e instanceof PartyError && e.why !== 'réseau') return ended(e); }).finally(() => { if (current.room?.key === room.key) joining = ''; });
  };
  const watch = (w: World) => w.onEdit((e, _before, origin) => {
    dirty.add(chunkKey(e.x >> 4, e.z >> 4));
    if (!timer) timer = setTimeout(save, 400);
    if (origin === 'local') hasGame = true;
  });
  setInterval(save, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { trains.release(); if (playing) pause(); else void save(); cloud.push(); } else if (!playing) cloud.refresh(); });
  addEventListener('pagehide', () => void save());

  // ---- Monde et point de départ ----
  const spawn = () => {
    const t = world.terrain;
    for (let i = 0; i < 4000; i++) {
      const r = 3 * Math.sqrt(i), a = i * 2.4, x = Math.round(r * Math.cos(a)), z = Math.round(r * Math.sin(a)), h = t.height(x, z);
      if (t.start(x, z)) {
        const c = world.ensure(x >> 4, z >> 4);
        const top = c.top[(x & 15) + (z & 15) * CS];
        if (top === h + 1) { Object.assign(player, { x: x + 0.5, y: top + 0.01, z: z + 0.5, vx: 0, vy: 0, vz: 0, yaw: 0.6, pitch: -0.08, flying: false }); return; }
      }
    }
    Object.assign(player, { x: 0.5, y: H, z: 0.5, vx: 0, vy: 0, vz: 0 });
  };
  /** Le joueur dort : temps écoulé, et place du personnage couché (pieds, direction de la tête). */
  /** Commande choisie avec l'outil Câble. */
  let wiring: Vec | null = null;
  /** Joueurs à pied, celui-ci et les autres. */
  const bodies = () => { const now = performance.now(); return [...(ride || seat ? [] : [{ x: player.x, y: player.y, z: player.z, ground: !player.flying }]), ...[...party.mates.values()].filter(m => m.here && !m.car).map(m => { const p = m.pose(now); return { x: p.x, y: p.y, z: p.z, ground: !p.flying }; })]; };
  let asleep: { t: number; x: number; y: number; z: number; d: number } | null = null;
  let fluid!: Fluid, circuit!: Circuit, tnt!: Explosives, trains!: Trains, railnet!: RailNet, animals!: Animals, garden!: Garden, folks!: Villagers, shake = 0;
  /** Voiture dans laquelle le joueur est monté, et rotation de la voie que la vue doit encore suivre. */
  let seat: Vec | null = null, ride: Car | null = null, rideYaw = 0, turnLeft = 0, puffAt = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enter = (w: World) => {
    builder.attach(w); w.onEdit((e, before, origin) => { if (gesture && origin === 'local') gesture.push({ ...e, before }); });
    world = w; player.world = w; view.setWorld(w); watch(w); fluid = new Fluid(w); watchRails(w); watchShapes(w); watchObjects(w); watchMachines(w); watchHome(w); ride = seat = null; wiring = null; asleep = null;
    w.onWrite((_x, y, _z, _t, origin) => { hasEdit(); if (y === SKY && origin === 'remote') showSky(); else view.signs.refresh(); });
    animals = new Animals(w, own => {
      // Seul dans ce monde, tous les chiens et les chats suivent le joueur ; à plusieurs, chacun a les siens.
      const who = current.room ? own || party.host?.id : 0;
      if (!who || who === party.me) return { x: player.x, y: player.y, z: player.z, ground: player.grounded && !ride && !player.flying };
      const m = party.mates.get(who), p = m?.here ? m.pose(performance.now()) : null;
      return p && { x: p.x, y: p.y, z: p.z, ground: p.grounded && !p.flying && !m!.car };
    });
    folks = new Villagers(w, {
      opens: p => !current.room || party.tends(p.x, p.y, p.z, false, player),
      taken: (x, y, z) => { const at = (p: Vec | null | undefined) => !!p && p.x === x && p.y === y && p.z === z, now = performance.now(); return at(seat) || at(asleep) || [...party.mates.values()].some(m => { if (!m.sat) return false; const p = m.pose(now); return Math.floor(p.x) === x && Math.floor(p.z) === z && Math.abs(p.y - y) < 1; }); },
      night: () => prefs.time === 'nuit',
      train: p => trains.cars.some(c => { if (Math.abs(trains.speed(c)) < 0.3) return false; const q = trains.pose(c); return Math.hypot(q.x - p.x - 0.5, q.z - p.z - 0.5) < 4 + Math.abs(trains.speed(c)) * 1.5 && Math.abs(q.y - p.y) < 3; }),
      inWay: p => bodies().some(b => Math.hypot(b.x - p.x, b.z - p.z) < 0.95 && Math.abs(b.y - p.y) < 1.9),
      door: p => { if (Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z) < 12) thud('place'); },
    });
    garden = new Garden(w, {
      tends: (p, tree) => (!current.room || party.tends(p.x, p.y, p.z, tree, player)) && !(tree && crowded(p)),
      rain: () => view.weather.wet > 0.3,
      grown: p => { thud('place'); if (ready && !ride && !player.fits(player.x, player.y, player.z) && !player.makeRoom()) player.unstick(); view.burst(p.x, p.y + 1, p.z, BLOCKS[SAPLING].color); },
    });
    animals.voice = b => cry(b.kind.word, Math.hypot(b.x - player.x, b.y - player.y, b.z - player.z));
    trains = new Trains(w, {
      lost: (at, kind) => { bag?.add(kind, 1, w.history.culprit(Math.floor(at.x), at.y, Math.floor(at.z))); view.burst(at.x - 0.5, at.y, at.z - 0.5, BLOCKS[kind].color); thud('break'); },
      coupled: () => thud('place'), bump: v => { if (v > 4) thud('break'); },
      turbo: at => { view.burst(at.x - 0.5, at.y, at.z - 0.5, BLOCKS[TURBO].color); whoosh(Math.hypot(at.x - player.x, at.y - player.y, at.z - player.z)); },
      shown: (cx, cz) => view.shows(cx, cz),
      sensed: at => circuit.press(at),
      switched: at => clack(Math.hypot(at.x - player.x, at.y - player.y, at.z - player.z)),
    });
    railnet = new RailNet(trains, { gone: (at, kind) => { view.burst(at.x - 0.5, at.y, at.z - 0.5, BLOCKS[kind].color); if (Math.hypot(at.x - player.x, at.y - player.y, at.z - player.z) < 20) thud('break'); } });
    tnt = new Explosives(w, (at, debris, id) => {
      const power = BOMBS[id].radius / BOMBS[TNT].radius, d = Math.hypot(at.x - player.x, at.y - player.y - 1, at.z - player.z);
      view.blast(at.x, at.y, at.z, debris, power); boom(d, power); animals.scare(at, 14 * power); folks.scare(at, 14 * power); if (!playing) return;
      player.blast(at.x, at.y, at.z, 9 * power);
      if (!calm) shake = Math.max(shake, Math.min(1.6, (6 * power) / (d + 3)));
    });
    circuit = new Circuit(w, {
      stands: p => bodies().some(b => (b.ground && Math.floor(b.x) === p.x && Math.floor(b.y + 0.05) === p.y && Math.floor(b.z) === p.z)),
      under: (x, z, y) => bodies().some(b => b.x > x - 0.3 && b.x < x + 1.3 && b.z > z - 0.3 && b.z < z + 1.3 && b.y < y - 0.05 && b.y + 1.8 > y),
      busy: p => trains.busy(p.x, p.y, p.z),
      light: p => { if (!current.room || party.mayBlast()) tnt.light(p.x, p.y, p.z); },
      carried: (x, z, top) => { if (!ride && !seat && !player.flying && player.x > x - 0.3 && player.x < x + 1.3 && player.z > z - 0.3 && player.z < z + 1.3 && Math.abs(player.y - top) < 0.62 && player.vy <= 0.1) player.carry(top); },
      moved: () => { if (ready && !ride && !seat && !player.fits(player.x, player.y, player.z) && !player.makeRoom()) player.unstick(); },
      noise: (what, p) => { const d = Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z); if (what === 'bell') ding(d); else if (what === 'heavy') rumble(d); else if (d < 16) click(IS_ACTIVE[w.get(p.x, p.y, p.z)] === 1); },
    });
    // Les deux doivent être arrêtés, même si le premier n'avait rien en cours.
    w.history.cancel = s => [tnt.cancel(s), circuit.cancel(s), builder.cancel(s)].some(Boolean);
  };
  /** Monde « Récolte » : le sac du joueur, la ferme et l'arrosoir. null ailleurs. */
  let bag: Bag | null = null, farm = new Farm(), can = new Can();
  const settle = (o: Opened | null) => {
    enter(world); joining = '';
    bag = current.kind === 'recolte' ? new Bag(world, o?.row.player?.bag) : null; farm = new Farm(); can = new Can();
    document.body.classList.toggle('harvest', !!bag);
    if (o) { if (!o.row.room?.guest) trains.load(o.row.trains); world.loadSigns(o.row.signs); }
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-sky]')) b.setAttribute('aria-pressed', String(b.dataset.sky === skyOf(world)));
    if (!current.room) party.leave();
    else { if (!party.ready(current.room)) reach(current.room); party.attach(world, railnet, tnt); }
    if (o?.row.player) { const { slot: _s, bar: _b, bag: _g, ...p } = o.row.player; Object.assign(player, { vx: 0, vy: 0, vz: 0 }, p); } else spawn();
  };
  settle(saved);
  /** Change de monde. L'ancien doit déjà être enregistré. Sans `o`, crée un monde neuf. */
  const show = (o: Opened | null, name = 'Mon monde', seed = Math.floor(Math.random() * 1e9), kind: Kind = 'varie') => {
    ready = false; dirty.clear(); trainsEdited = false; clearTimeout(timer); timer = 0;
    current = o ? { id: o.row.id, name: o.row.name, seed: o.row.seed, kind: o.row.kind ?? 'varie', room: o.row.room, stored: true } : { id: crypto.randomUUID(), name, seed, kind, room: undefined, stored: false };
    hasGame = !!o?.row.player;
    world = new World(current.seed, o ? toEdits(o.chunks) : undefined, current.kind);
    if (o) local.set('monde', current.id);
    settle(o); hotbar.carry(bag); hotbar.load(o?.row.player); refreshMenu(); void worlds.refresh();
  };
  const openLatest = async () => { local.set('monde', null); show(await newest()); };

  // ---- Actions ----
  const ray = new THREE.Raycaster();
  type Aim = { block: ReturnType<World['raycast']>; car: Car | null; beast?: Beast | null; folk?: Folk | null };
  /** Eau en main, on peut viser une source pour la retirer. */
  const aim = (at: { x: number; y: number } | null, water: boolean | 'toute' = false, far = REACH): Aim => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(at ? new THREE.Vector2(((at.x - r.left) / r.width) * 2 - 1, 1 - ((at.y - r.top) / r.height) * 2) : new THREE.Vector2(), view.camera);
    const { origin, direction } = ray.ray, eye = new THREE.Vector3(player.x, player.y - player.sink + EYE, player.z);
    let from = eye, dir = direction, reach = far;
    // De face, le centre de l'écran montre le personnage : on vise alors ce que lui regarde.
    if (prefs.eyes === 'face' && !at) dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
    // Un doigt vise ce qu'il touche, même si la caméra est loin et que le bloc est devant le personnage.
    else if (at) { from = origin; reach += Math.max(0, eye.sub(origin).dot(direction)); }
    // En vue extérieure, le rayon part de la hauteur du personnage, pas des blocs situés entre lui et la caméra.
    else from = origin.addScaledVector(direction, Math.max(0, eye.sub(origin).dot(direction)));
    const block = world.raycast(from, dir, reach, water), car = trains.pick(from, dir, reach, ride);
    const beast = animals.pick(from, dir, reach), folk = folks.aim(from, dir, reach);
    if (folk && (!block || folk.t < block.t) && (!car || folk.t < car.t) && (!beast || folk.t < beast.t)) return { block: null, car: null, folk: folk.folk };
    if (beast && (!block || beast.t < block.t) && (!car || beast.t < car.t)) return { block: null, car: null, beast: beast.beast };
    return car && (!block || car.t < block.t) ? { block: null, car: car.car } : { block, car: null };
  };
  /** Eau en main : on vise aussi l'eau, d'un peu plus loin, pour pouvoir la retirer depuis la rive ou en volant. */
  const aimWater = (at: { x: number; y: number } | null): Aim => { const a = aim(at, 'toute', 16); return a.block && IS_WATER[a.block.id] ? a : aim(at, 'toute'); };
  /** Joueurs à bord d'une voiture, `me` compris, dans un ordre identique chez tout le monde. */
  const aboard = (car: Car, me: number) => [...new Set([...[...party.mates.values()].filter(m => m.car === car.id).map(m => m.person.id), me])].sort((a, b) => a - b);
  /** Place debout sur le plancher : dans un wagon à deux, l'un devant et l'autre derrière. */
  const seatOf = (car: Car, who: number) => {
    const p = trains.pose(car), all = aboard(car, who);
    if (ride === car && party.me && !all.includes(party.me)) { all.push(party.me); all.sort((a, b) => a - b); }
    const back = car.kind === TRAIN ? 0.33 : all.length < 2 ? 0 : all.indexOf(who) ? 0.28 : -0.28;
    return { x: p.x + Math.sin(p.yaw) * back, y: p.y + 0.2 - Math.sin(p.pitch) * back, z: p.z + Math.cos(p.yaw) * back };
  };
  /** Un autre joueur tient les commandes de ce train : on ne le modifie pas. */
  const driven = (car: Car) => { const by = trains.driver(car); if (by) toast(`${party.nameOf(by)} conduit ce train.`); return !!by; };
  let toldDriver = 0;
  /** Prend les commandes si personne ne les tient. */
  const takeOver = (car: Car) => {
    const by = trains.driver(car), now = performance.now();
    if (!by) trains.claim(car); else if (now - toldDriver > 6000) { toldDriver = now; toast(`${party.nameOf(by)} conduit. Tu es passager.`); }
  };
  const board = (car: Car) => {
    stand();
    if (current.room && !party.on) { toast('Connexion perdue : les trains attendront.'); return; }
    if (current.room && aboard(car, party.me).length > (car.kind === TRAIN ? 1 : 2)) { toast(car.kind === TRAIN ? 'La locomotive est prise : monte dans un wagon.' : 'Ce wagon est plein.'); return; }
    ride = car; player.flying = false; turnLeft = 0;
    const p = trains.pose(car); rideYaw = p.yaw;
    // Dans la locomotive, on se tourne vers l'avant.
    if (car.kind === TRAIN) { turnLeft = wrapAngle(p.yaw - player.yaw); whistle(); }
    const by = trains.driver(car);
    if (current.room && car.kind === TRAIN && !by) trains.claim(car);
    toast(by ? `${party.nameOf(by)} conduit. Tu es passager.` : !trains.pulled(car) ? 'Ce wagon a besoin d\'une locomotive pour rouler.'
      : input.touch ? 'Joystick vers le haut pour avancer, vers le bas pour freiner et reculer.' : 'Z pour avancer, S pour freiner et reculer, R pour aller plus vite, E pour descendre.');
  };
  // ---- S'asseoir ----
  const sit = (x: number, y: number, z: number) => {
    const s = seatAt(world.get(x, y, z)), now = performance.now();
    if ([...party.mates.values()].some(m => { if (!m.sat) return false; const p = m.pose(now); return Math.floor(p.x) === x && Math.floor(p.z) === z && Math.abs(p.y - y) < 1; })) { toast('Cette place est prise.'); return; }
    // Assis, la tête arrive à 1,6 au-dessus du sol : il faut de la place au-dessus du siège.
    if (world.solid(x, y + 1, z)) { toast('Pas la place de s\'asseoir ici.'); return; }
    seat = { x, y, z }; player.flying = false; player.yaw = s.yaw; player.pitch = 0; settleSeat();
    toast(input.touch ? 'Bouge le joystick pour te lever.' : 'Avance ou appuie sur E pour te lever.');
  };
  /** Les hanches sont à un demi-bloc des pieds : assis, ceux-ci restent près du sol. */
  const settleSeat = () => { if (seat) Object.assign(player, { x: seat.x + 0.5, y: seat.y + seatAt(world.get(seat.x, seat.y, seat.z)).up - 0.47, z: seat.z + 0.5, vx: 0, vy: 0, vz: 0, sink: 0, grounded: true }); };
  /** Se lève devant le siège si possible, sinon à côté, sinon debout dessus. */
  const stand = () => {
    if (!seat) return;
    const { x, y, z } = seat, id = world.get(x, y, z), d = isSeat(id) ? seatAt(id).d : 0;
    seat = null;
    const to = (isSeat(id) ? [d, ...[0, 1, 2, 3].filter(q => q !== d && q !== (d ^ 1))] : []).flatMap(q => [0, 1, -1].map(u => ({ x: x + 0.5 + [0.85, -0.85, 0, 0][q], y: y + u + 0.01, z: z + 0.5 + [0, 0, 0.85, -0.85][q] }))).find(p => player.fits(p.x, p.y, p.z) && world.solid(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)))
      ?? [0.01, 0.64, 1.01].map(u => ({ x: x + 0.5, y: y + u, z: z + 0.5 })).find(p => player.fits(p.x, p.y, p.z));
    if (to) Object.assign(player, to); else player.unstick();
  };
  // ---- Jardin ----
  /** Quelqu'un d'autre est trop près pour qu'un arbre grandisse ici ; ce joueur-ci, lui, se décale. */
  const crowded = (p: Vec) => bodies().slice(ride || seat ? 0 : 1).some(b => Math.hypot(b.x - p.x - 0.5, b.z - p.z - 0.5) < 3.2 && b.y > p.y - 2 && b.y < p.y + 9);
  const tend = (p: Vec, id: number) => {
    if (bag && !isRipe(id) && !can.pour(p)) { toast('Déjà arrosé : laisse-lui un peu de temps.'); return; }
    if (isSapling(id)) {
      if (current.room && !party.mayWrite(p.x, p.y, p.z)) return;
      if (crowded(p)) { toast('Un joueur est trop près : l\'arbre attend.'); return; }
      splash(p); if (!garden.grow(p)) toast('Il n\'y a pas la place pour un arbre ici.');
    } else if (isRipe(id)) { if (garden.harvest(p)) { view.burst(p.x, p.y, p.z, BLOCKS[id].color); thud('break'); toast(`${CROPS[(id - CARROT) >> 2].the}. Ça repousse.`); } } else { splash(p); garden.grow(p); }
  };
  const splash = (p: Vec) => { view.burst(p.x, p.y + 0.5, p.z, 0x6ec3f0); thud('place'); };
  const leave = () => {
    if (!ride) return;
    const p = trains.has(ride) ? trains.pose(ride) : { x: player.x, y: player.y, z: player.z, yaw: rideYaw };
    const car = ride;
    player.vx = player.vy = player.vz = 0;
    const spots = [1, -1].flatMap(k => [0, 1, -1].map(dy => ({ x: p.x + Math.cos(p.yaw) * k, y: Math.floor(p.y) + dy + 0.01, z: p.z - Math.sin(p.yaw) * k }))).filter(q => player.fits(q.x, q.y, q.z));
    // De préférence là où il y a un sol.
    const to = spots.find(q => world.solid(Math.floor(q.x), Math.floor(q.y) - 1, Math.floor(q.z)))
      // Tunnel étroit : devant ou derrière le train, sinon à sa place.
      ?? player.refuge((x, y, z) => trains.cars.some(c => { const q = trains.pose(c); return Math.abs(q.y - y) < 1.5 && Math.hypot(q.x - x - 0.5, q.z - z - 0.5) < 1; })) ?? player.refuge() ?? spots[0];
    if (!to && trains.has(car)) { toast('Pas la place de descendre ici : avance un peu.'); return; }
    ride = null;
    if (to) Object.assign(player, to); else player.unstick();
  };
  /** Debout sur le plancher de la voiture ; la vue suit les virages en douceur. */
  const followRide = (dt: number) => {
    if (!ride) return;
    const p = trains.pose(ride), v = Math.abs(trains.speed(ride));
    turnLeft += wrapAngle(p.yaw - rideYaw); rideYaw = p.yaw;
    const k = turnLeft * (1 - Math.exp(-dt * 6)); player.yaw += k; turnLeft -= k;
    Object.assign(player, { ...seatOf(ride, party.me), vx: 0, vy: 0, vz: 0, grounded: true });
    puffAt += v * dt;
  };
  const steam = () => {
    // À grande vitesse, des bouffées plus espacées : pas plus d'une douzaine par seconde.
    if (puffAt < Math.max(1.1, ride ? Math.abs(trains.speed(ride)) * 0.085 : 0)) return;
    puffAt = 0;
    for (const c of trains.cars) if (c.kind === TRAIN && trains.loaded(c) && Math.abs(trains.speed(c)) > 0.3) {
      const p = trains.pose(c), f = 0.44;
      view.puff(p.x - Math.sin(p.yaw) * f, p.y + 1.05, p.z - Math.cos(p.yaw) * f);
      chuff(Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z), Math.abs(trains.speed(c)));
    }
  };
  /** Le joueur tel qu'on le montre : la hauteur est adoucie sur les marches. */
  const shown = () => ({ x: player.x, y: player.y - player.sink, z: player.z, yaw: player.yaw, pitch: player.pitch, vx: player.vx, vy: player.vy, vz: player.vz, grounded: player.grounded, flying: player.flying, ...(seat && isSeat(world.get(seat.x, seat.y, seat.z)) ? { seat: seatAt(world.get(seat.x, seat.y, seat.z)).yaw } : {}) });
  /** Écrit plusieurs blocs d'un coup (porte, double porte). */
  const applyAll = (list: Placed[]) => { let any = false; for (const b of list) any = world.apply(b) || any; return any; };
  const touches = (b: Placed) => player.overlaps(b.x, b.y, b.z, solidParts(b.id, world.near(b.x, b.y, b.z)));
  /** Ouvre ou ferme. Si le battant arrive sur le joueur, il se décale ; sans place pour lui, rien ne bouge. */
  const useDoor = (x: number, y: number, z: number) => {
    const next = toggle(world, x, y, z, player.yaw), before = next.map(b => ({ ...b, id: world.get(b.x, b.y, b.z) }));
    applyAll(next);
    if (next.some(touches) && !player.makeRoom()) { applyAll(before); toast('Il n\'y a pas la place : recule un peu.'); return; }
    thud('place');
  };
  /** Un autre joueur est-il dans cette case ? */
  const someone = (b: Placed) => { const now = performance.now(); return [...party.mates.values()].some(m => { if (!m.here) return false; const p = m.pose(now); return b.x < p.x + 0.3 && b.x + 1 > p.x - 0.3 && b.z < p.z + 0.3 && b.z + 1 > p.z - 0.3 && b.y < p.y + 1.8 && b.y + 1 > p.y; }); };
  const editSign = (x: number, y: number, z: number) => {
    if (current.room && !party.mayWrite(x, y, z)) return;
    const w = world;
    writer.edit(w.signs.get(`${x},${y},${z}`)?.[3] ?? '', text => { if (world === w) { w.history.run(() => w.write(x, y, z, text)); thud('place'); } }, w.get(x, y, z) === PLACE);
  };
  const SLEEP = 3.2, curtain = $('sleep');
  const lieDown = (x: number, y: number, z: number) => {
    if (prefs.time === 'jour') { toast('Il fait déjà jour. Reviens dormir le soir ou la nuit.'); return; }
    const other = bedPair(world, x, y, z);
    if (!other) return;
    const s = world.get(x, y, z) - BED, foot = s & 4 ? other : { x, z };
    asleep = { t: 0, x: foot.x, y, z: foot.z, d: s & 3 };
    document.body.classList.add('asleep'); lullaby();
  };
  const wake = () => { asleep = null; curtain.style.opacity = '0'; document.body.classList.remove('asleep'); };
  /** On s'endort, l'écran s'assombrit, le jour se lève, puis on se réveille. */
  const sleepOn = (dt: number) => {
    if (!asleep) return;
    const before = asleep.t; asleep.t += dt;
    if (before < SLEEP / 2 && asleep.t >= SLEEP / 2) { setTime('jour'); savePrefs(prefs); }
    curtain.style.opacity = String(Math.max(0, Math.min(1, 1.6 - Math.abs(asleep.t - SLEEP / 2) * 1.4)));
    if (asleep.t >= SLEEP) { wake(); toast('Bonjour ! Le soleil est levé.'); }
  };
  /** Fumée et crépitement des feux allumés autour du joueur. */
  let fireWait = 0;
  const tendFires = (dt: number) => {
    fireWait -= dt;
    if (fireWait > 0) return;
    fireWait = 0.15;
    const cx = Math.floor(player.x) >> 4, cz = Math.floor(player.z) >> 4, fires: { x: number; y: number; z: number; id: number; d: number }[] = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const [x, y, z, , , id] of world.chunks.get(chunkKey(cx + i, cz + j))?.lamps ?? [])
      if (isFire(id)) fires.push({ x, y, z, id, d: Math.hypot(x - player.x, y - player.y - 1, z - player.z) });
    fires.sort((a, b) => a.d - b.d);
    if (fires.length && fires[0].d < 14 && Math.random() < 0.28) crackle(fires[0].d);
    // Au plus douze feux fument à la fois : le nombre de particules reste limité.
    for (const f of fires.slice(0, 12)) {
      if (Math.random() > (f.id === BRAZIER ? 0.12 : 0.26)) continue;
      const open = f.id === CAMPFIRE || f.id === BRAZIER, top = open ? f.y + 0.8 : flueTop(world, Math.floor(f.x), Math.floor(f.y), Math.floor(f.z));
      if (top !== null) view.smoke(f.x, top, f.z);
    }
  };
  /** Change la voie d'un aiguillage, sauf si un train est dessus. */
  const flipSwitch = (x: number, y: number, z: number) => {
    if (trains.busy(x, y, z)) { toast('Un train passe sur l\'aiguillage : il est verrouillé.'); return; }
    if (world.apply({ x, y, z, id: flipped(world.get(x, y, z)) })) clack();
  };
  /** Aiguillage que le train du joueur va prendre, et boutons affichés. */
  let next: Ahead | null = null, waysShown = '';
  const showWays = () => {
    const key = next ? `${next.right}${next.turned}` : '';
    view.trains.showRoute(trains, next);
    if (key === waysShown) return;
    waysShown = key; $('ways').hidden = !next;
    if (!next) return;
    const { right, turned } = next;
    [$('b-left'), $('b-right')].forEach((b, i) => {
      const side = (i === 1) === right;
      b.classList.toggle('side', side); b.setAttribute('aria-pressed', String(side === turned));
      b.querySelector('span')!.textContent = side ? (right ? 'Droite' : 'Gauche') : 'Tout droit';
      b.querySelector('path')!.setAttribute('d', !side ? 'M12 21V4M5 11l7-7 7 7' : right ? 'M4 21v-6a6 6 0 0 1 6-6h9M14 3l6 6-6 6' : 'M20 21v-6a6 6 0 0 0-6-6H5M10 3 4 9l6 6');
    });
  };
  const travel = (back: boolean) => {
    if (!playing || asleep || writer.open) return;
    const step = world.history.next(back), owed = bag?.owes(step, back);
    if (owed) { toast(`Impossible : il te manque ${owed}.`); return; }
    const h = world.history, had = ride || seat || player.fits(player.x, player.y, player.z), list = back ? h.undo() : h.redo();
    if (!list) { toast(back ? 'Plus rien à annuler.' : 'Plus rien à rétablir.'); return; }
    if (step) bag?.replay(step, back);
    hasEdit(); builder.refresh(); thud(back ? 'break' : 'place');
    if (had && !ride && !seat && !player.fits(player.x, player.y, player.z) && !player.makeRoom()) { player.unstick(); player.vx = player.vy = player.vz = 0; toast('Un bloc est revenu à ta place : te voilà juste à côté.'); return; }
    let near = Infinity;
    for (const c of list) near = Math.min(near, Math.hypot(c.x - player.x, c.y - player.y, c.z - player.z));
    if (near > 24 && near < Infinity) toast(`Coup ${back ? 'annulé' : 'rétabli'} à ${Math.round(near)} blocs d'ici.`);
  };
  // ---- Outil Câble ----
  const nameAt = (p: Vec) => BLOCKS[world.get(p.x, p.y, p.z)].name;
  const mayWire = (p: Vec) => !current.room || party.mayWrite(p.x, p.y, p.z);
  /** Choisit une commande, ou relie la commande choisie à l'objet touché. */
  const wire = (hit: Vec & { id: number }) => {
    const p = { x: hit.x, y: hit.y, z: hit.z }, a = anchor(world, p), same = wiring && wiring.x === p.x && wiring.y === p.y && wiring.z === p.z;
    if (wiring && !IS_SOURCE[world.peek(wiring.x, wiring.y, wiring.z)]) wiring = null;
    if (same) { wiring = null; toast('Câble rangé. Touche une commande pour en tirer un autre.'); return; }
    if (isCommand(hit.id) || (!wiring && isLogic(hit.id))) {
      if (!mayWire(p)) return;
      wiring = p; click(true); toast(`${nameAt(p)} : touche maintenant l'objet à relier.`);
      return;
    }
    if (!isTarget(hit.id)) { toast(wiring ? 'Cet objet ne se commande pas.' : 'Touche d\'abord une commande : levier, bouton, plaque ou rail détecteur.'); return; }
    if (!wiring) { toast(`${nameAt(a)} : touche d'abord la commande, puis cet objet.`); return; }
    const from = nameAt(wiring), to = nameAt(a), done = circuit.connect(wiring, a);
    if (done === 'far') toast('Trop loin : un câble mesure 64 blocs au plus.');
    else if (done === 'full') toast('Cette commande a déjà trop de câbles. Passe par un bloc OU pour en relier d\'autres.');
    else if (done !== 'no') {
      thud(done === 'on' ? 'place' : 'break');
      // Un bloc logique relié devient la commande suivante ; un levier peut encore être relié à d'autres objets.
      const next = done === 'on' && isLogic(hit.id) && mayWire(p);
      if (next) wiring = p;
      toast(done === 'off' ? `Câble enlevé entre ${from} et ${to}.` : next ? `${from} relié à ${to}. Touche maintenant ce que ${to} doit commander, ou une autre commande.` : `${from} relié à ${to}. Touche un autre objet pour le relier aussi.`);
    }
  };
  // ---- Outils « Construire » (builder.ts) ----
  const FAR = 48;
  let lastTool: typeof builder.tool = null;
  /** Geste du joueur avec un outil en main. */
  const useTool = (kind: 'break' | 'place' | 'pick' | 'light', at: { x: number; y: number } | null) => {
    if (kind === 'break') { if (builder.back()) thud('break'); return; }
    if (kind === 'light') {
      if (!builder.complete) return;
      if (builder.tool === 'copier') { const c = builder.take(); if (c) { thud('place'); toast('Copié. Touche l\'endroit où poser la copie, ou Garder pour la mettre dans tes modèles.'); } else toast('Zone trop grande : copie-la en plusieurs fois.'); return; }
      if (current.room && !party.on) { toast('Connexion perdue : tu peux te promener, mais pas construire.'); return; }
      if (bag && hotbar.held === AIR && builder.tool !== 'coller' && builder.tool !== 'assecher') { toast('Prends d\'abord un bloc en main.'); return; }
      const lacks = bag?.lacks(builder.cells());
      if (lacks) { toast(`Il te manque ${lacks}.`); return; }
      const n = builder.commit();
      // Les premières cases tout de suite : annuler juste après retire bien cette construction.
      if (n) { thud('place'); builder.update(4, built); } else toast(builder.tooBig ? 'Trop grand : rapproche les deux points.' : 'Rien à changer ici.');
      return;
    }
    spent = true;
    const { block } = aim(at, builder.tool === 'assecher' && 'toute', FAR);
    if (!block) { toast(`Vise un bloc, à ${FAR} blocs au plus.`); return; }
    if (kind === 'pick' || builder.tool === 'pipette') {
      const id = itemOf(block.id);
      hotbar.take(id);
      if (hotbar.held === id) { click(true); toast(`${BLOCKS[id].name} en main.`); } else toast('Ce bloc ne se prend pas en main.');
      if (builder.tool === 'pipette') { if (lastTool && lastTool !== 'coller') builder.start(lastTool); else builder.stop(); }
      return;
    }
    builder.touch(block); click(true);
    if (builder.tool === 'miroir') { builder.stop(); toast('Miroir posé : construis d\'un côté, l\'autre se fait tout seul.'); }
  };
  /** Refait de l'autre côté du miroir ce que le geste vient de changer. */
  const mirrorGesture = (list: (Cell & { before: number })[]) => {
    if (bag?.lacks(list.map(e => reflect(e, builder.mirror!)))) { toast('Il n\'y a pas assez de blocs pour l\'autre côté du miroir.'); return; }
    for (const e of list) {
      const r = reflect(e, builder.mirror!), was = reflect({ ...e, id: e.before }, builder.mirror!).id, now = world.get(r.x, r.y, r.z);
      // Seulement si l'autre côté était pareil : on n'écrase rien de différent. Les mécanismes ne s'actionnent pas en double.
      if (!(now === was || (IS_FREE[now] && IS_FREE[was])) || now === r.id || (itemOf(e.before) === itemOf(e.id) && e.id >= LEVER)) continue;
      if (r.id !== AIR && (touches(r) || (BLOCKS[r.id].solid && someone(r)))) continue;
      world.apply(r);
    }
  };
  /** Actionne un mécanisme à la main. */
  const operate = (p: Vec, id: number) => {
    if (!circuit.use(p)) return;
    if (isTimer(id)) { click(true); toast(`Minuterie : ${DELAYS[(world.get(p.x, p.y, p.z) - TIMER) % 6]} s`); }
  };
  /** Zoom visé : gardé d'une partie à l'autre en vue extérieure, remis à 1 dans les yeux. `zoom` le rejoint en douceur. */
  let scope = 1, zoom = prefs.zoom, zoomTimer = 0;
  const zoomGoal = () => (prefs.eyes === 'yeux' ? scope : prefs.zoom);
  const zoomBy = (k: number) => {
    if (prefs.eyes === 'yeux') { scope = Math.max(1, Math.min(5, scope * k)); return; }
    prefs.zoom = Math.max(0.3, Math.min(2.2, prefs.zoom * k));
    clearTimeout(zoomTimer); zoomTimer = setTimeout(() => savePrefs(prefs), 400);
  };
  const placeCamera = () => view.follow(shown(), EYE, prefs.eyes, zoom);
  const setEyes = (e: Eyes) => { prefs.eyes = e; document.body.classList.toggle('front', e === 'face'); };
  setEyes(prefs.eyes);
  // Après être monté ou avoir posé une voiture, garder le bouton enfoncé ne doit plus rien poser.
  let lastPlace = 0, spent = false, lastCut = 0;
  /** La foreuse creuse devant le personnage, quel que soit le geste : clic, doigt ou bouton. */
  const dig = () => {
    const now = performance.now(), s = drill.aim(world, player, now);
    if (!s) return;
    const out = drill.dig(world, player, s, now);
    for (let i = 0; i < Math.min(3, out.length); i++) { const b = out[Math.floor(Math.random() * out.length)]; view.burst(b.x, b.y, b.z, BLOCKS[b.id].color); }
    thud('break');
  };
  // ---- Animaux ----
  const mayKeep = (b: Beast) => !current.room || (!!b.note && party.mayWrite(b.note[0], b.note[1], b.note[2]));
  /** Son maître est-il ce joueur ? Il est alors le seul à pouvoir le faire asseoir. */
  const isMine = (b: Beast) => !!b.note && (!current.room || (b.own || party.host?.id) === party.me);
  const beastUse = (b: Beast) => (b.kind.pet && isMine(b) ? (b.sit ? 'Viens' : 'Assis') : b.kind.fish ? '' : (bag && farm.ready(b)?.use) || 'Caresser');
  const onBeast = (b: Beast, kind: 'break' | 'place' | 'pick' | 'light') => {
    const me = { x: player.x, y: player.y, z: player.z };
    if (kind === 'pick') { hotbar.take(b.kind.id); return; }
    spent = true; lastBeast = performance.now();
    if (kind === 'break') {
      if (!b.note) { animals.flee(b, me); animals.voice(b); return; }
      if (!mayKeep(b)) return;
      animals.remove(b); bag?.add(b.kind.id, 1); view.burst(b.x - 0.5, b.y, b.z - 0.5, BLOCKS[b.kind.id].color); thud('break');
      toast(`${b.name || b.kind.the} est parti${b.name || !b.kind.the.startsWith('La') ? '' : 'e'}. Annuler le fait revenir.`.replace('le fait', b.kind.the.startsWith('La') ? 'la fait' : 'le fait'));
      return;
    }
    if (b.kind.fish) return;
    b.from = me; animals.pet(b);
    const gift = bag && farm.ready(b);
    if (bag && gift) { farm.done(b); bag.add(gift.id, gift.n, null); hasEdit(); toast(gift.text); }
    if (b.kind.pet && isMine(b)) { const sit = !b.sit; animals.rest(b, sit); toast(`${b.name || b.kind.the} ${sit ? 't\'attend ici.' : 'te suit.'}`); }
  };
  const release = (id: number, p: Vec) => {
    const kind = KINDS[ANIMALS.indexOf(id)], w = world;
    spent = true;
    if (current.room && !party.mayBuild) { party.mayRail(); return; }
    if (animals.kept >= MOST_KEPT) { toast(`Il y a déjà ${MOST_KEPT} animaux dans ce monde. Retires-en un pour en poser un autre.`); return; }
    const key = animals.add(kind, p, party.me); bag?.add(id, -1);
    thud('place'); cry(kind.word, 0);
    if (kind.pet) writer.edit('', name => { if (world === w && name.trim()) animals.name(key, name); toast(`${name.trim() || kind.the} te suit. ${input.touch ? 'Touche-le' : 'Vise-le et appuie sur E'} pour lui dire de s'asseoir.`); }, true, `Nom de ton ${kind.word}`);
  };
  // ---- Habitants ----
  let talk = Math.floor(Math.random() * 99);
  const onFolk = (f: Folk, kind: 'break' | 'place' | 'pick' | 'light') => {
    if (kind === 'pick') { hotbar.take(f.id); return; }
    spent = true; lastBeast = performance.now();
    if (kind === 'break') {
      if (current.room && !party.mayWrite(f.note[0], f.note[1], f.note[2])) return;
      folks.remove(f); bag?.add(f.id, 1); view.burst(f.x - 0.5, f.y + 0.5, f.z - 0.5, BLOCKS[f.id].color); thud('break');
      toast(`${f.name || f.role.the} quitte le village. Tu peux annuler pour changer d'avis.`);
      return;
    }
    folks.speak(f, f.act === 'dort' ? 'Zzz…' : phrase(f, view.weather.now, prefs.time === 'nuit', talk += 1 + Math.floor(Math.random() * 3))); click(true);
  };
  const welcome = (id: number, p: Vec) => {
    const w = world, role = VILLAGERS.indexOf(id);
    spent = true;
    if (current.room && !party.mayBuild) { party.mayRail(); return; }
    if (folks.kept >= MOST_FOLKS) { toast(`Il y a déjà ${MOST_FOLKS} habitants dans ce monde. Retires-en un pour en poser un autre.`); return; }
    bag?.add(id, -1);
    const key = folks.add(role, p, party.me), first = w.signs.get(key)![3].split('|')[5];
    thud('place');
    writer.edit(first, name => { if (world === w && name.trim() && name.trim() !== first) folks.name(key, name); toast(`${name.trim() || first} habite ici maintenant.`); }, true, 'Nom de l\'habitant');
  };
  let lastBeast = 0;
  // ---- Tourner ----
  const NO_CELLS: Cell[] = [];
  /** Quarts de tour ajoutés au regard pour le prochain objet posé. Revient à zéro quand on change d'objet. */
  let spin = 0;
  const free = (a: number, b: number, c: number) => b < H && IS_FREE[world.get(a, b, c)] === 1;
  const planned = (held: number, hit: Target): Placed[] | string => {
    const yaw = player.yaw + (turnsAhead(held) ? spin * Math.PI / 2 : 0);
    return planHome(world, held, hit, yaw, free) ?? planMachine(world, held, hit, yaw, free) ?? planObject(world, held, hit, yaw, free) ?? plan(world, held, hit, yaw, free);
  };
  /** Ce que le bouton « Tourner » ferait maintenant. */
  const turning = (): 'posé' | 'avant' | '' => (!playing || asleep || ride || seat || builder.tool || target.car || target.beast || target.folk ? '' : target.block && turnsPlaced(target.block.id) ? 'posé' : turnsAhead(hotbar.held) ? 'avant' : '');
  const turn = () => {
    if (writer.open) return;
    const what = turning(), hit = target.block;
    if (what === 'avant') { spin = (spin + 1) % 4; click(true); return; }
    if (what !== 'posé' || !hit) return;
    if (current.room && !party.mayTurn(hit.x, hit.y, hit.z)) return;
    const list = quarter(world, hit.x, hit.y, hit.z);
    if (!list) { toast('Pas la place de tourner ce lit : libère une case à côté de ses pieds.'); return; }
    if (list.some(b => b.id !== AIR && touches(b)) || list.some(b => b.id !== AIR && someone(b))) { toast('Il n\'y a pas la place : recule un peu.'); return; }
    // La case de l'ancienne tête se libère en dernier : si elle est refusée, le lit reste entier.
    world.history.run(() => { const was = list.map(b => ({ ...b, id: world.get(b.x, b.y, b.z) })); for (let i = 0; i < list.length; i++) if (!world.apply(list[i])) { for (const b of was.slice(0, i).reverse()) world.apply(b); return; } thud('place'); });
  };
  /** Aperçu de l'objet qu'on va poser, recalculé seulement quand quelque chose change. */
  let previewKey = '', preview: Cell[] = [];
  const previewOf = (): Cell[] => {
    const hit = target.block, held = hotbar.held;
    if (!hit || turning() !== 'avant' || useOf(hit.id)) return NO_CELLS;
    const list = planned(held, hit), ok = typeof list !== 'string' && !list.some(touches), key = ok ? list.map(b => `${b.x},${b.y},${b.z},${b.id}`).join() : '';
    if (key !== previewKey) { previewKey = key; preview = ok ? list : NO_CELLS; }
    return key ? preview : NO_CELLS;
  };
  /** Monde « Récolte » : n'en a-t-on plus ? Le dit alors au joueur. */
  const short = (id: number) => { if (!bag || bag.has(id)) return false; const n = BLOCKS[id].name.toLowerCase(); toast(`Tu n'as plus ${/^[aeiouhéèêœ]/.test(n) ? 'd\'' : 'de '}${n}. Ouvre ton sac pour voir comment en avoir.`); return true; };
  const act: Actions['act'] = (kind, at) => {
    if (!playing || asleep || writer.open) return;
    placeCamera(); if (kind !== 'pick') { view.avatar.swing(); swings++; }
    if (kind === 'place') {
      const now = performance.now(), again = now - lastPlace < 350;
      lastPlace = now;
      if (spent && again) return;
      spent = false;
    }
    if (kind === 'light' && ride) { leave(); return; }
    if (kind === 'light' && seat) { stand(); return; }
    if (builder.tool) { useTool(kind, at); return; }
    if (hotbar.held === DRILL && kind === 'break') { dig(); return; }
    const held = hotbar.held, { block: hit, car, beast, folk } = (kind === 'break' || kind === 'light') && held === WATER ? aimWater(at) : aim(at, (kind === 'place' && held === FISH));
    if (beast) { onBeast(beast, kind); return; }
    if (folk) { onFolk(folk, kind); return; }
    // Le bouton gardé enfoncé après un animal ne doit pas entamer le sol derrière lui.
    if (kind === 'break' && performance.now() - lastBeast < 450) { lastBeast = performance.now(); return; }
    if (car) {
      if (kind === 'break' && current.room && (driven(car) || !party.mayRail(car.own))) return;
      if (kind === 'break') { const p = trains.pose(car); trains.remove(car); bag?.add(car.kind, 1); view.burst(p.x - 0.5, p.y, p.z - 0.5, BLOCKS[car.kind].color); thud('break'); }
      else if (kind === 'pick') hotbar.take(car.kind);
      else if (kind === 'place' && isCar(held)) { spent = true; if (current.room && (driven(car) || !party.mayRail())) return; if (short(held)) return; if (trains.append(held, car)) { bag?.add(held, -1); thud('place'); } else toast('Pas assez de voie pour accrocher une voiture de plus.'); }
      else { spent = true; board(car); }
      hasEdit();
      return;
    }
    if (held === DRILL && kind === 'place') { dig(); return; }
    if (!hit) { if (held === CABLE && wiring && kind === 'break') { wiring = null; toast('Câble rangé.'); } return; }
    if (held === CABLE && kind !== 'pick') {
      spent = true;
      const now = performance.now(), again = now - lastCut < 400;
      if (kind !== 'break') { wire(hit); return; }
      lastCut = now;
      if (again) return;
      if (!isTarget(hit.id) && !IS_SOURCE[hit.id]) { wiring = null; return; }
      const n = circuit.cut(hit, mayWire);
      if (n) thud('break');
      toast(n ? `${n} câble${n > 1 ? 's' : ''} enlevé${n > 1 ? 's' : ''}.` : 'Aucun câble ici. Pour casser l\'objet, prends un bloc en main.');
      return;
    }
    // Eau en main : Casser retire la source qui alimente l'eau visée, Assécher prépare tout le reste.
    if (IS_WATER[hit.id] && held === WATER && kind !== 'place') {
      spent = true;
      if (kind === 'light') { builder.dry(hit); click(true); return; }
      const s = fluid.spring(hit.x, hit.y, hit.z) ?? hit;
      if (fluid.closes(s.x, s.y, s.z)) { toast(`Ici, l'eau revient toute seule. ${input.touch ? 'Touche Assécher' : 'Appuie sur E'} pour tout retirer.`); return; }
      if (world.apply({ x: s.x, y: s.y, z: s.z, id: AIR })) { view.burst(s.x, s.y, s.z, BLOCKS[WATER].color); thud('break'); }
      return;
    }
    // Toucher une TNT l'allume ; les explosifs plus forts attendent le bouton Allumer ou la touche E.
    if (hit.id in BOMBS && (kind === 'light' || (kind === 'place' && hit.id === TNT && held !== TNT))) { if (current.room && !party.mayBlast()) { spent = true; return; } tnt.light(hit.x, hit.y, hit.z); thud('place'); return; }
    if (bag && (kind === 'light' || kind === 'place') && (hit.id === APPLES || (hit.id === WORKBENCH && (kind === 'light' || held !== WORKBENCH)))) {
      spent = true;
      if (hit.id === WORKBENCH) hotbar.toggle(true); else if (world.apply({ x: hit.x, y: hit.y, z: hit.z, id: LEAVES })) { view.burst(hit.x, hit.y, hit.z, 0xd8302e); thud('break'); }
      return;
    }
    if ((kind === 'light' || kind === 'place') && canOpen(hit.id)) { spent = true; useDoor(hit.x, hit.y, hit.z); return; }
    if (kind === 'light' || kind === 'place') {
      if (isSeat(hit.id) && (kind === 'light' || !isSeat(held))) { spent = true; stand(); sit(hit.x, hit.y, hit.z); return; }
      if (isCrop(hit.id) || isSapling(hit.id)) { spent = true; tend(hit, hit.id); return; }
      if (isPainting(hit.id)) { spent = true; if (world.apply({ x: hit.x, y: hit.y, z: hit.z, id: nextPainting(hit.id) })) click(true); return; }
      if (isBed(hit.id)) { spent = true; stand(); lieDown(hit.x, hit.y, hit.z); return; }
      if (hasText(hit.id)) { spent = true; editSign(hit.x, hit.y, hit.z); return; }
      if (kind === 'light' ? TOGGLE[hit.id] : touchLight(hit, held)) { spent = true; if (applyAll(flip(world, hit.x, hit.y, hit.z))) click(!isLit(hit.id)); return; }
    }
    if (isSwitch(hit.id) && (kind === 'light' || (kind === 'place' && !isCar(held)))) { spent = true; flipSwitch(hit.x, hit.y, hit.z); return; }
    // Un pont, une barrière et un feu servent aussi d'appui pour construire : il faut le bouton ou la touche E.
    if ((kind === 'light' && (isBridge(hit.id) || isBarrier(hit.id) || isSignal(hit.id))) || ((kind === 'light' || kind === 'place') && held !== itemOf(hit.id) && (isLever(hit.id) || isButton(hit.id) || isBell(hit.id) || isTimer(hit.id) || isLift(hit.id)))) { spent = true; operate(hit, hit.id); return; }
    if (kind === 'light') return;
    if (kind === 'pick') { hotbar.take(itemOf(hit.id)); return; }
    if (kind === 'break') {
      if (hit.id === BEDROCK) { toast('Le socle ne se casse pas.'); return; }
      if (world.apply({ x: hit.x, y: hit.y, z: hit.z, id: AIR })) { view.burst(hit.x, hit.y, hit.z, BLOCKS[hit.id].color); thud('break'); }
      return;
    }
    if (held === AIR) return;
    if (short(held)) { spent = true; return; }
    const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    if (y >= H) { toast('Limite de hauteur atteinte.'); return; }
    if (isAnimal(held)) {
      const wet = held === FISH, p = wet && hit.id === WATER ? hit : { x, y, z };
      if (wet !== (IS_WATER[world.get(p.x, p.y, p.z)] === 1)) { spent = true; toast(wet ? 'Un poisson se pose dans l\'eau.' : 'Pose-le sur la terre ferme.'); return; }
      release(held, p);
      return;
    }
    if (isVillager(held)) { if (IS_WATER[world.get(x, y, z)]) { spent = true; toast('Pose-le sur la terre ferme.'); } else welcome(held, { x, y, z }); return; }
    if (isCar(held) && current.room && !party.mayRail()) { spent = true; return; }
    if (isCar(held)) {
      const on = IS_RAIL[hit.id] ? hit : IS_RAIL[world.get(x, y, z)] ? { x, y, z } : null;
      spent = true;
      if (!on) { toast(`${BLOCKS[held].name} : à poser sur un rail.`); return; }
      const done = trains.place(held, on.x, on.y, on.z, player.yaw);
      if (done === 'full') toast('Il y a déjà une voiture ici.'); else { bag?.add(held, -1); thud('place'); hasEdit(); }
      return;
    }
    if (held === SWITCH || held === CROSS) {
      // Se pose aussi à la place d'un rail.
      const on = IS_RAIL[hit.id] ? hit : { x, y, z }, was = world.get(on.x, on.y, on.z);
      if (was === held || isSwitch(was) || !(IS_RAIL[was] || IS_FREE[was])) return;
      spent = true;
      if (trains.busy(on.x, on.y, on.z)) { toast('Un train est sur ce rail.'); return; }
      const done = placeJunction(world, on.x, on.y, on.z, player.yaw, held);
      if (done === 'ok') thud('place'); else toast(`${BLOCKS[held].name} : à poser ${done === 'slope' ? 'à plat, pas dans une pente' : 'sur un bloc solide'}.`);
      return;
    }
    // Un rail turbo se pose aussi sur un rail déjà là, et un rail ordinaire l'enlève : la forme ne change pas.
    if ((held === RAIL || held === TURBO || held === DETECTOR) && convertRail(world, hit.x, hit.y, hit.z, held)) { thud('place'); return; }
    if (IS_RAIL[world.get(x, y, z)]) return;
    if (held === RAIL || held === TURBO || held === DETECTOR) {
      if (!IS_FREE[world.get(x, y, z)]) return;
      if (placeRail(world, x, y, z, player.yaw, held)) thud('place'); else toast('Un rail se pose sur un bloc solide.');
      return;
    }
    if (held === WATER) { if (IS_FREE[world.get(x, y, z)] && world.apply({ x, y, z, id: held })) thud('place'); return; }
    if (reserved(world.get(x, y, z))) { toast('Cette place est gardée pour le pont-levis ou la barrière.'); return; }
    const list = planned(held, hit);
    if (typeof list === 'string') { toast(list); return; }
    if (list.some(touches) || list.some(b => BLOCKS[b.id].solid && someone(b)) || !applyAll(list)) return;
    thud('place');
    // Garder le doigt appuyé ne doit pas ouvrir la porte qu'on vient de poser.
    if (canOpen(held) || isPainting(held) || isPlant(held) || TOGGLE[held] || isBed(held) || held >= LEVER) spent = true;
    if (hasText(held) && world.get(list[0].x, list[0].y, list[0].z) === list[0].id) { spent = true; editSign(list[0].x, list[0].y, list[0].z); }
  };
  const input = new Input(canvas, {
    look(dx, dy) {
      const k = 0.0023 * prefs.sensitivity / (prefs.eyes === 'yeux' ? zoom : 1);
      player.yaw -= dx * k; player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - dy * k));
    },
    // Un appel, un coup : tout ce qu'il change s'annule ensemble.
    act: (kind, at) => world.history.run(() => {
      const twice = !!builder.mirror && !builder.tool && (kind === 'break' || kind === 'place') && hotbar.held !== CABLE && !isCar(hotbar.held);
      if (twice) gesture = [];
      try { act(kind, at); } finally { const list = gesture; gesture = null; if (twice && list?.length && list.length < 200 && !(kind === 'place' && list[0].before in BOMBS)) mirrorGesture(list); }
    }),
    build: () => tools.toggle(true),
    adjust: d => { const t = builder.tool; return !!t && builder.chips().some(c => c.id === 'plus') && builder.press(d > 0 ? 'plus' : 'moins'); },
    steer(side) { if (next && ride && !trains.driver(ride) && next.turned !== ((side === 1) === next.right)) flipSwitch(next.x, next.y, next.z); },
    toggleFly() { if (asleep) return; stand(); leave(); if (ride) return; player.flying = !player.flying; if (player.flying) player.vy = 3; },
    turn,
    changeView() {
      const next: Record<Eyes, Eyes> = { dos: 'face', face: 'yeux', yeux: 'dos' };
      setEyes(next[prefs.eyes]); savePrefs(prefs); scope = 1; zoom = zoomGoal();
      toast({ dos: 'Vue de derrière', face: 'Vue de face', yeux: 'Vue par ses yeux' }[prefs.eyes]);
    },
    zoom: k => { if (playing) zoomBy(k); },
    library: () => hotbar.toggle(true),
    party: () => panel?.toggle(true),
    map: () => { if (!playing || asleep || writer.open || hotbar.open) return; $('toast').classList.remove('show'); view.stream(player.x + scoutX, player.z + scoutZ, 30); map.show(world); },
    undo: () => travel(true),
    redo: () => travel(false),
    slot: n => hotbar.select(n),
    slotBy: d => hotbar.select(hotbar.slot + d),
    pause: () => pause(),
    dragMode: () => toast('Glisse la souris pour regarder. Clique sur un bloc pour casser, clic droit pour poser.'),
  });
  const tools: BuildPanel = new BuildPanel(() => builder, {
    opened: open => { if (open) { hotbar.toggle(false); input.stop(); $('toast').classList.remove('show'); } else if (playing && !writer.open) input.start(); },
    allowed: () => playing && !writer.open && !asleep && !map.open && !panel?.open,
    start: t => { if (t === 'pipette') lastTool = builder.tool; builder.start(t); },
    model: i => builder.useModel(i), mine: c => builder.paste(c),
    mines: () => store.models().catch(() => []), remove: i => store.changeModels(l => l.filter((_, k) => k !== i)),
    quit: () => builder.stop(),
    press: id => {
      if (id !== 'garder') { builder.press(id); return; }
      const c = builder.clip;
      if (c) writer.edit(c.name, name => { store.changeModels(l => [...l, { ...c, name: name.replace(/\n/g, ' ').trim() || `Modèle ${l.length + 1}` }]).then(() => toast('Gardé dans Mes modèles, pour tous tes mondes.')).catch(() => toast('Le modèle n\'a pas pu être enregistré.')); }, true, 'Nom du modèle');
    },
  });
  /** La carte met le monde en pause : rien ne bouge derrière elle. */
  const map = new WorldMap(view, player, open => { if (open) input.stop(); else if (playing) input.start(); }, (x, y, z) => {
    ride = seat = null; next = null; scoutX = scoutZ = 0;
    const over = player.teleport(x, y, z);
    // On prépare le plus proche avant de montrer l'arrivée ; la suite se charge vite, sans figer l'image.
    const t = performance.now();
    while (view.progress(player.x, player.z, 1) < 1 && performance.now() - t < 400) view.stream(player.x, player.z, 40);
    arriving = true;
    if (over) toast('Te voilà au-dessus de l\'eau, en vol.');
  });
  map.mates = () => [...party.mates].filter(([, m]) => m.here).map(([id, m]) => ({ id, name: m.person.name, ...m.pose(performance.now()) }));
  panel = new PartyPanel(party, {
    opened: open => { if (open) { hotbar.toggle(false); input.stop(); $('toast').classList.remove('show'); } else if (playing) input.start(); },
    allowed: () => playing && !writer.open && !asleep && !map.open,
    said: t => toast(`Toi : ${t}`),
  });
  panel.refresh();
  player.autoJump = input.touch;
  document.body.classList.toggle('touch', input.touch);

  // ---- Barre de blocs ----
  let toastTimer = 0;
  const told = new Set<number>();
  const tips: Record<number, () => string> = {
    [WATER]: () => `L'eau s'écoule toute seule. Pour la retirer, garde l'eau en main, vise-la, puis ${input.touch ? 'touche Casser ou Assécher' : 'fais un clic gauche, ou appuie sur E pour tout assécher'}.`,
    [TNT]: () => (input.touch ? 'Pose la TNT, vise-la, puis touche Allumer. Recule !' : 'Pose la TNT, vise-la, puis appuie sur E pour allumer la mèche. Recule !'),
    ...Object.fromEntries([KEG, SUPER, MEGA].map(id => [id, () => `${BLOCKS[id].name} : cratère d'environ ${craterWidth(id)} blocs de large. ${input.touch ? 'Vise-la, touche Allumer' : 'Vise-la, appuie sur E'}, puis éloigne-toi : ${BOMBS[id].fuse} secondes.`.replaceAll('Vise-la', id === KEG ? 'Vise-le' : 'Vise-la')])),
    [DRILL]: () => (input.touch ? 'Garde Casser enfoncé et avance : la foreuse creuse une galerie de 3 sur 3. Regarde vers le bas ou le haut pour une pente.' : 'Garde le clic enfoncé et avance : la foreuse creuse une galerie de 3 sur 3. Regarde vers le bas ou le haut pour une pente.'),
    [RAIL]: () => 'Pose les rails les uns à côté des autres : virages et pentes se font tout seuls.',
    [TURBO]: () => 'Le rail turbo lance le train qui roule dessus. Pose-le comme un rail, ou sur un rail déjà là. Mets-en plusieurs à la suite pour aller plus vite.',
    [SWITCH]: () => `Pose l'aiguillage là où trois rails se rejoignent, ou sur un rail, en te plaçant côté entrée. ${input.touch ? 'Touche-le' : 'Clic droit ou E'} pour changer de voie.`,
    [CROSS]: () => 'Pose le croisement là où deux voies se coupent.',
    [TRAIN]: () => (input.touch ? 'Pose la locomotive sur un rail, puis touche-la avec un bloc en main pour monter, ou vise-la et touche Monter à bord.' : 'Pose la locomotive sur un rail, vise-la, puis appuie sur E pour monter.'),
    [WAGON]: () => 'Pose le wagon sur un rail, ou vise un train pour l\'accrocher au bout.',
  };
  const open = () => (input.touch ? 'Touche-la pour l\'ouvrir ou la fermer.' : 'Clic droit ou E pour ouvrir et fermer.');
  Object.assign(tips, { [DOOR]: open, [TRAPDOOR]: open, [GATE]: () => open().replace('Touche-la', 'Touche-le').replace('l\'ouvrir ou la fermer', 'l\'ouvrir ou le fermer'),
    [LADDER]: () => 'Pose l\'échelle contre un mur, puis avance vers le mur pour grimper.' });
  const link = 'Prends le Câble pour choisir ce qu\'il commande.', hand = () => (input.touch ? 'touche-le' : 'clic droit ou E');
  Object.assign(tips, {
    [CABLE]: () => `Touche une commande, puis l'objet à relier. Touche-le encore pour enlever le câble. ${input.touch ? 'Casser' : 'Clic gauche'} enlève tous les câbles d'un objet.`,
    [LEVER]: () => `Levier : ${hand()} pour l'activer ou l'arrêter. ${link}`,
    [BUTTON]: () => `Bouton : il agit trois secondes, puis revient. ${link}`,
    [PLATE]: () => 'Plaque : elle agit tant qu\'on est dessus. Prends le Câble pour choisir ce qu\'elle commande.',
    [DETECTOR]: () => 'Rail détecteur : il agit quand un train passe. Pose-le comme un rail, ou sur un rail déjà là.',
    [AND]: () => 'Bloc ET : il s\'active quand toutes les commandes reliées à lui sont actives.',
    [OR]: () => 'Bloc OU : il s\'active dès qu\'une commande reliée à lui est active.',
    [TIMER]: () => `Minuterie : elle transmet la commande plus tard. ${input.touch ? 'Touche-la' : 'Clic droit ou E'} pour changer le délai.`,
    [BRIDGE]: () => 'Vise le bord d\'un fossé de 2 à 8 blocs, face au vide. Pose plusieurs ponts côte à côte pour un pont plus large.',
    [LIFT]: () => 'Pose un ascenseur, puis touche-le avec un autre pour ajouter des étages. Relie un bouton à chaque étage pour l\'appeler.',
    [BARRIER]: () => 'Tourne-toi dans le sens du bras, puis pose : il va jusqu\'à l\'obstacle d\'en face, six blocs au plus.',
    [SIGNAL]: () => 'Feu de signalisation : vert au repos, rouge quand sa commande est active.',
    [BELL]: () => `Sonnette : ${hand().replace('le', 'la')} pour sonner, ou relie-la à un bouton.`,
  });
  ANIMALS.forEach((id, i) => { tips[id] = () => (KINDS[i].fish ? 'Pose le poisson dans l\'eau.' : KINDS[i].pet ? 'Pose-le, donne-lui un nom : il te suivra partout.' : `Pose-${i === 1 ? 'le' : 'la'} où tu veux, dans un enclos par exemple. ${input.touch ? 'Touche-' + (i === 1 ? 'le' : 'la') : 'Appuie sur E'} pour ${i === 1 ? 'le' : 'la'} caresser.`); });
  const lamp = (it: string) => () => (input.touch ? `Touche-${it} pour l'allumer ou l'éteindre.` : 'Clic droit ou E pour allumer et éteindre.');
  Object.assign(tips, {
    [TORCH]: lamp('la'), [TABLE_LAMP]: lamp('la'), [POST]: lamp('le'), [CAMPFIRE]: lamp('le'), [BRAZIER]: lamp('le'),
    [CANDLE]: () => 'Pose une bougie sur une autre pour en mettre jusqu\'à quatre au même endroit.',
    [HEARTH]: () => 'Pose plusieurs cheminées côte à côte pour l\'agrandir. Touche l\'ouverture pour allumer ou éteindre.',
    [FLUE]: () => 'Empile les conduits sur une cheminée allumée : la fumée sort en haut.',
    [PLACE]: () => 'Pose le bloc, puis donne un nom au lieu : il apparaîtra sur la carte.',
    [SIGN]: () => 'Pose le panneau, puis écris ton texte. Touche-le pour le changer.',
  });
  BEDS.forEach((_, i) => { tips[BED + 8 * i] = () => 'Couche-toi dans le lit le soir ou la nuit pour passer au matin.'; });
  VILLAGERS.forEach((id, i) => { tips[id] = () => (i === 4 ? 'Un enfant adore courir partout. Pose-le près d\'une maison.' : 'Pose-le près d\'une maison : il se promène, ouvre les portes, s\'assoit sur les chaises et dort dans un lit la nuit.'); });
  const sitTip = () => `${input.touch ? 'Touche l\'assise avec un autre bloc en main' : 'Clic droit ou E'} pour t'asseoir.`;
  Object.assign(tips, {
    [TABLE]: () => 'Pose plusieurs tables côte à côte pour en faire une grande.', [CHAIR]: sitTip,
    ...Object.fromEntries(SOFAS.map((_, i) => [SOFA + 4 * i, () => `Pose plusieurs canapés côte à côte pour l'allonger. ${sitTip()}`])),
    [PAINTING]: () => `Accroche le tableau à un mur. ${input.touch ? 'Touche-le' : 'Clic droit ou E'} pour changer d'image.`,
    ...Object.fromEntries(CROPS.map((_, i) => [CARROT + 4 * i, () => `Plante dans l'herbe ou la terre : ça pousse tout seul, plus vite sous la pluie. ${input.touch ? 'Touche' : 'Clic droit ou E'} pour arroser, puis récolter.`])),
    ...Object.fromEntries(SAPLINGS.map((_, i) => [SAPLING + i, () => `Laisse de la place autour : il deviendra grand en quelques minutes. ${input.touch ? 'Touche-le' : 'Clic droit ou E'} pour l'arroser et le faire grandir tout de suite.`])),
    ...Object.fromEntries(FLOWERS.map((_, i) => [FLOWER + i, () => 'Les fleurs se plantent dans l\'herbe ou la terre.'])),
  });
  /** Explique une seule fois par partie les blocs qui ont un usage particulier. */
  const explain = (id: number) => {
    if (!playing || hotbar.open || told.has(id) || !(id in tips)) return;
    told.add(id);
    toast(tips[id]());
  };
  const hotbar: Hotbar = new Hotbar({
    chosen: id => { spin = 0; view.hold(id); explain(id); },
    /** Le jeu continue derrière la bibliothèque, mais ne reçoit plus les commandes. */
    opened: open => { if (open) { input.stop(); local.set('blocs-vus', '1'); $('toast').classList.remove('show'); } else if (playing) { input.start(); explain(hotbar.held); } },
    allowed: () => playing && !writer.open && !asleep && !panel?.open && !tools.open,
    bench: () => !!bag?.benchNear(player),
    made: () => { hasEdit(); thud('place'); },
  });
  hotbar.carry(bag); hotbar.load(saved?.row.player);
  const writer = new SignEditor(open => { if (open) { hotbar.toggle(false); input.stop(); $('toast').classList.remove('show'); } else if (playing) input.start(); });

  // ---- Menu ----
  function toast(t: string): void { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('show'), 1800 + t.length * 38); }
  /** Dit quelque chose au joueur, qu'il soit dans le jeu ou dans le menu. */
  function tell(t: string): void { if (playing) toast(t); else if (ready) $('status').textContent = t; }
  const play = $<HTMLButtonElement>('play');
  const refreshMenu = () => { play.textContent = hasGame ? 'Reprendre' : 'Jouer'; };
  function pause(): void {
    if (!playing) return;
    playing = false; map.close(); panel?.toggle(false); tools.toggle(false); writer.close(true); hotbar.toggle(false); if (asleep) wake(); input.stop(); document.body.classList.remove('playing'); refreshMenu();
    void save().then(() => { void worlds.refresh(); cloud.push(); });
  }
  play.addEventListener('click', () => {
    if (!ready) return;
    // La partie a été quittée pour un autre appareil : on y revient.
    if (current.room && !party.room) { reach(current.room); party.attach(world, railnet, tnt); }
    $('status').textContent = '';
    unlockSound(); keepStorage(); hasGame = true; playing = true; document.body.classList.add('playing'); play.blur(); input.start();
    if (input.touch) player.autoJump = true;
    if (!local.get('blocs-vus') && !bag) toast(input.touch ? 'Nouveau : touche Blocs, au bout de la barre, pour choisir parmi tous les blocs et les couleurs.' : 'Nouveau : appuie sur B pour choisir parmi tous les blocs et les couleurs.');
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
  // La météo appartient au monde : à plusieurs, tous les joueurs ont la même.
  const skies = [...document.querySelectorAll<HTMLButtonElement>('[data-sky]')];
  const showSky = () => { const s = skyOf(world); skies.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sky === s))); };
  skies.forEach(b => b.addEventListener('click', () => {
    const s = b.dataset.sky as Sky;
    if (!SKIES.includes(s) || (current.room && !party.mayWrite(0, SKY, 0))) return;
    setSky(world, s); showSky();
  }));
  showSky();
  const snd = $<HTMLInputElement>('sound');
  snd.checked = sound.on = prefs.sound;
  snd.addEventListener('change', () => { prefs.sound = sound.on = snd.checked; savePrefs(prefs); });
  const full = $('full');
  if (!document.fullscreenEnabled) full.hidden = true;
  full.addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { full.hidden = true; }); });

  // ---- Mondes et copie en ligne ----
  const cloud: Cloud = new Cloud(store, {
    flush: save,
    hold: id => { if (id !== current.id) return true; if (playing) return false; ready = false; waiting = 'Mise à jour du monde'; return true; },
    release: async (id, what) => {
      if (id !== current.id) return;
      // `waiting` garde le bouton Jouer bloqué jusqu'à ce que le bon monde soit affiché.
      try { if (what === 'replaced') { const o = await store.load(id); if (o) show(o); } else if (what === 'removed') await openLatest(); }
      finally { waiting = ''; }
    },
    forked: (id, to, name) => {
      if (id !== current.id) return;
      current.id = to; current.name = name; local.set('monde', to);
      toast(`Ce monde a aussi changé sur un autre appareil. Ta version d'ici s'appelle maintenant « ${name} ».`);
    },
    changed: () => void worlds.refresh(),
  });
  const worlds: WorldsMenu = new WorldsMenu(store, cloud, {
    current: () => current.id,
    open: async id => {
      if (id === current.id) return;
      await save();
      const o = await store.load(id);
      if (!o) return;
      if (o.row.room?.guest) { const bad = await visit(o.row.room, o.row); if (bad) tell(bad); } else show(o);
    },
    share: async () => {
      if (bag) return 'Le monde « Récolte » se joue seul pour le moment.';
      hasGame = true; await save();
      const name = pseudo.get();
      try {
        const room = await Party.create({ name, look: character.current, world: current.name, seed: current.seed, kind: current.kind, trains: trains.save(), signs: world.saveSigns().map(s => (s[1] >= BEYOND ? [s[0], s[1], 0, s[3]] : s)), chunks: [...world.edits].map(([k, m]) => [`${Math.floor(k / 65536) - 32768},${(k % 65536) - 32768}`, [...m].flat()]) });
        room.host = name; current.room = room; await store.link(current.id, room);
        reach(room); party.attach(world, railnet, tnt);
        return null;
      } catch (e) { return e instanceof Error ? e.message : String(e); }
    },
    unshare: async () => {
      const room = current.room;
      if (!room) return null;
      try { await Party.close(room); } catch (e) { return (e as Error).message; }
      current.room = undefined; party.leave(); await store.link(current.id, undefined); await save(); cloud.push();
      return null;
    },
    enter: async code => {
      await save();
      const known = (await store.list()).find(r => r.room?.code === code);
      if (known && !known.room!.guest) { if (known.id !== current.id) { const o = await store.load(known.id); if (o) show(o); } return null; }
      return visit(known?.room ?? { code, key: crypto.randomUUID(), guest: true }, known);
    },
    create: async (name, kind, seed) => { await save(); show(null, name, seed, kind); hasGame = true; await save(); refreshMenu(); },
    rename: async (id, name) => { if (id === current.id) { current.name = name; if (!current.stored) return; } await store.rename(id, name); cloud.push(); },
    remove: async id => {
      if (id === current.id) await save();
      const room = (await store.list()).find(r => r.id === id)?.room;
      if (room && !room.guest) await Party.close(room).catch(e => console.warn(e));
      await store.remove(id); cloud.push(); if (id === current.id) await openLatest();
    },
  });
  /** Entre dans la partie d'un autre joueur. Renvoie un message en cas d'échec : on reste alors dans le monde affiché. */
  async function visit(room: Room, row?: WorldRow): Promise<string | null> {
    try {
      const s = await party.join(room), host = party.host;
      // Première visite : on arrive près de l'hôte s'il est là.
      const near = !row?.player && host ? party.mates.get(host.id) : undefined;
      for (let i = 0; i < 12 && near && !near.here; i++) await new Promise(r => setTimeout(r, 100));
      const at = near?.here ? near.pose(performance.now()) : null, now = Date.now();
      const next: WorldRow = { id: crypto.randomUUID(), seed: s.seed, trains: [], created: now, version: '', changed: 0, stamp: 0, ...row, player: row?.player ?? null, name: s.name, kind: isKind(s.kind) ? s.kind : 'varie', updated: now, room: { ...room, host: host?.name } };
      // Un pas à côté, pour ne pas arriver dans son dos ; sans place, on est décalé au chargement.
      const a = Math.random() * 6.28;
      if (at) next.player = { x: at.x + Math.cos(a) * 1.3, y: at.y, z: at.z + Math.sin(a) * 1.3, yaw: at.yaw, pitch: 0, flying: at.flying, slot: 0, bar: [...hotbar.ids] };
      if (!row) await store.add(next); else await store.link(row.id, next.room);
      show({ row: { ...next, signs: s.signs }, chunks: chunksOf(s) });
      hasGame = true; refreshMenu();
      return null;
    } catch (e) {
      if (!(e instanceof PartyError)) throw e;
      if (row && (e.why === 'inconnu' || e.why === 'fini' || e.why === 'sorti')) await store.remove(row.id);
      if (current.room) { reach(current.room); party.attach(world, railnet, tnt); } else party.leave();
      return e.message;
    }
  }
  void worlds.refresh();
  setupPwa($<HTMLButtonElement>('install'), $('install-help'));
  $('version').textContent = `Version ${__VERSION__}`;
  refreshMenu(); applyRadius();
  const invited = partyReady ? readParty(location.hash) : null;
  if (invited) { history.replaceState(null, '', location.pathname + location.search); worlds.invite(invited); }
  addEventListener('hashchange', () => { const c = partyReady ? readParty(location.hash) : null; if (c) { history.replaceState(null, '', location.pathname + location.search); pause(); worlds.invite(c); } });
  if (cloud.code) {
    // On laisse 5 secondes à la version en ligne avant de permettre de jouer, puis on continue sans l'attendre.
    const search = waiting = 'Recherche de tes mondes en ligne';
    void Promise.race([cloud.sync(), new Promise(r => setTimeout(r, 5000))]).then(() => { if (waiting === search) waiting = ''; });
  }

  // ---- Boucle de jeu ----
  const resize = () => view.resize(innerWidth, innerHeight, auto.ratio);
  addEventListener('resize', resize); resize();
  let last = performance.now(), slow = { t: 0, n: 0 }, drift = 0, scoutX = 0, scoutZ = 0, arriving = false;
  let useShown = '', turnShown = '';
  /** La dernière case d'une construction est posée. */
  const built = () => { thud('place'); builder.refresh(); if (!ride && !seat && !player.fits(player.x, player.y, player.z)) { player.unstick(); player.vx = player.vy = player.vz = 0; } };
  const useOf = (id: number) => (IS_WATER[id] && hotbar.held === WATER ? 'Assécher' : canOpen(id) ? (isOpen(id) ? 'Fermer' : 'Ouvrir') : isBed(id) ? 'Dormir' : isSign(id) ? 'Écrire' : id === PLACE ? 'Nommer' : isSwitch(id) ? 'Aiguiller' : TOGGLE[id] ? (isLit(id) ? 'Éteindre' : 'Allumer')
    : isLever(id) ? (IS_ACTIVE[id] ? 'Arrêter' : 'Activer') : isButton(id) ? 'Appuyer' : isBell(id) ? 'Sonner' : isTimer(id) ? 'Régler' : isLift(id) ? 'Monter ou descendre' : isBridge(id) || isBarrier(id) ? 'Actionner' : isSignal(id) || isPainting(id) ? 'Changer' : isSeat(id) ? 'S\'asseoir' : isRipe(id) || (bag && id === APPLES) ? 'Récolter' : bag && id === WORKBENCH ? 'Fabriquer' : isCrop(id) || isSapling(id) ? 'Arroser' : '');
  /** Ce que fera l'outil Câble sur ce bloc. */
  const wireOf = (id: number) => (isCommand(id) || (isLogic(id) && !wiring) ? 'Choisir' : wiring && isTarget(id) ? 'Relier' : '');
  const at3 = (p: Vec): [number, number, number] => [p.x, p.y, p.z];
  const undoButton = $('b-undo'), redoButton = $('b-redo');
  const dim = (b: HTMLElement, off: boolean) => { if (b.classList.toggle('off', off) !== (b.ariaDisabled === 'true')) b.ariaDisabled = String(off); };
  let gainsTimer = 0;
  const gained = new Map<number, number>();
  /** Affiche ce qui vient d'entrer dans le sac, et guide les premiers pas. */
  const tellBag = (b: Bag) => {
    b.dirty = false; hotbar.counts();
    if (!b.news.size) return;
    for (const [id, n] of b.news) gained.set(id, (gained.get(id) ?? 0) + n);
    b.news.clear();
    const e = $('gains');
    e.textContent = [...gained].slice(-3).map(([id, n]) => `+${n} ${BLOCKS[id].name}`).join('   '); e.classList.add('show');
    clearTimeout(gainsTimer); gainsTimer = setTimeout(() => { gained.clear(); e.classList.remove('show'); }, 1600);
    const at = Number(local.get('recolte') ?? 0), next = b.has(WORKBENCH) ? 2 : b.has(LOG) || b.has(PLANKS) ? 1 : 0;
    if (next <= at || hotbar.open && next === 1) return;
    local.set('recolte', String(next));
    toast(next === 1 ? 'Du bois ! Ouvre ton sac, onglet Construction : un tronc donne quatre planches.' : 'Pose ton établi, puis touche-le pour fabriquer des objets.');
  };
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (bag?.dirty && ready) tellBag(bag);
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
    party.place = [player.x, player.y, player.z, player.yaw, player.pitch, (player.grounded || ride ? 1 : 0) | (player.flying ? 2 : 0) | (playing ? 0 : 4) | (seat ? 8 : 0), hotbar.held, swings, ride?.id ?? 0];
    // À plusieurs, le monde continue pendant que ce joueur regarde le menu ou la carte.
    const idle = ready && !!current.room && (!playing || map.open || character.open);
    if (ready && !map.open && !character.open && (playing || current.room)) { animals.update(dt, player); folks.update(dt, player); }
    if (seat && !isSeat(world.get(seat.x, seat.y, seat.z))) stand();
    if (idle) { if (!current.room || party.on) garden.update(dt); trains.update(dt, null, 0, false); if (ride && trains.has(ride)) followRide(dt); if (party.mayBuild && !builder.drying) fluid.update(dt); tnt.update(dt); if (party.on) { circuit.update(dt); builder.update(6, built); } }
    // L'écran « Mon personnage » cache tout le monde : inutile de le dessiner derrière.
    if (ready && character.open) return;
    if (map.open) { map.frame(dt); return; }
    // Au-delà de l'allure normale, on charge d'abord le terrain vers lequel le train fonce.
    const rush = ride && playing ? Math.max(0, Math.min(1, (Math.abs(trains.speed(ride)) - 13) / 7)) * 28 : 0, way = rush && ride ? trains.heading(ride) : { x: 0, z: 0 }, ease = 1 - Math.exp(-dt * 2);
    scoutX += (way.x * rush - scoutX) * ease; scoutZ += (way.z * rush - scoutZ) * ease;
    view.stream(player.x + scoutX, player.z + scoutZ, ready && !arriving ? (input.touch ? 5 : 7) : 24, tnt.busy || builder.busy);
    if (arriving && view.progress(player.x, player.z) >= 1) arriving = false;
    if (!ready) {
      const p = view.progress(player.x, player.z);
      $('status').textContent = `Création du monde ${Math.round(p * 100)} %`;
      if (p >= 1 && (waiting || joining)) $('status').textContent = waiting || joining;
      else if (p >= 1) { ready = true; player.unstick(); lastSaved = signature(); $('status').textContent = ''; }
      play.disabled = !ready;
    }
    if (playing) {
      const go = asleep ? { x: 0, z: 0, up: false, down: false, fast: false } : input.intent();
      sleepOn(dt); tendFires(dt);
      if (ride && (go.up || go.down || !trains.has(ride))) leave();
      if (current.room && ride && Math.abs(go.z) > 0.1 && trains.pulled(ride)) takeOver(ride);
      trains.update(dt, ride, -go.z, go.fast);
      if (seat && (go.up || go.down || Math.hypot(go.x, go.z) > 0.25)) stand();
      garden.update(dt);
      if (ride) followRide(dt); else if (seat) settleSeat(); else { player.update(dt, go); puffAt += dt * 4; }
      const zk = input.zoomKeys();
      if (zk) zoomBy(Math.exp(zk * dt * 1.6));
      zoom += (zoomGoal() - zoom) * (1 - Math.exp(-dt * 16));
      steam(); if ((!current.room || party.mayBuild) && !builder.drying) fluid.update(dt); tnt.update(dt); if (!current.room || party.on) { if (!ride && !seat && player.grounded) circuit.press({ x: Math.floor(player.x), y: Math.floor(player.y + 0.05), z: Math.floor(player.z) }); circuit.update(dt); builder.update(8, built); } placeCamera();
      shake = Math.max(0, shake - dt * 2);
      if (shake) { view.camera.rotation.x += Math.sin(now / 17) * shake * 0.03; view.camera.rotation.z = Math.sin(now / 23) * shake * 0.03; }
      target = asleep || writer.open || panel?.open || (input.dragLook && !input.touch) ? { block: null, car: null } : builder.tool ? { block: aim(null, builder.tool === 'assecher' && 'toute', FAR).block, car: null } : hotbar.held === WATER ? aimWater(null) : aim(null);
      if (builder.tool) { builder.look(player.yaw, player.y); builder.aim(target.block); }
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
      target = { block: null, car: null }; drift += dt;
      placeCamera();
      if (!hasGame) { view.camera.position.set(player.x, player.y + EYE + 9, player.z); view.camera.rotation.set(-0.2, player.yaw + drift * 0.03, 0); }
    }
    next = playing && ride && trains.has(ride) && !trains.driver(ride) ? trains.ahead(ride) : null; showWays();
    tools.refresh();
    if (playing && (builder.tool || builder.mirror)) view.ghost.update(builder.tool ? builder.cells() : NO_CELLS, builder.points, builder.mirror, player, builder.tool === 'copier', now);
    else { const cells = previewOf(); if (cells.length) view.ghost.update(cells, NO_CELLS, null, player, false, now, true); else view.ghost.hide(); }
    const turns = turning(); if (turns !== turnShown) { turnShown = turns; document.body.classList.toggle('can-turn', !!turns); }
    const tooled = !!builder.tool, drilling = playing && !tooled && hotbar.held === DRILL && !target.car, slice = drilling ? drill.aim(world, player, now) : null, bomb = !tooled && target.block && target.block.id in BOMBS ? target.block : null;
    if (drilling) view.highlightSlice(slice); else view.highlight(target.block, target.car && trains.pose(target.car));
    const lit = tnt.charges.reduce<(typeof tnt.charges)[number] | null>((a, c) => (a && BOMBS[a.id].radius >= BOMBS[c.id].radius ? a : c), null);
    view.showRange(bomb ? { x: bomb.x + 0.5, y: bomb.y + 0.5, z: bomb.z + 0.5, id: bomb.id } : lit);
    view.cables.update(playing && hotbar.held === CABLE, world, circuit, wiring, player);
    view.trains.sync(trains); view.showCharges(tnt.charges);
    const use = ride ? 'Descendre' : seat ? 'Se lever' : tooled ? (builder.complete && !builder.direct && !builder.tooBig ? (builder.tool === 'copier' ? 'Copier' : 'Valider') : '') : target.beast ? beastUse(target.beast) : target.folk ? 'Parler' : target.car ? 'Monter à bord' : hotbar.held === CABLE && target.block ? wireOf(target.block.id) : bomb ? 'Allumer' : target.block ? (isBridge(target.block.id) ? (isDown(world.get(...at3(anchor(world, target.block)))) ? 'Relever' : 'Abaisser') : useOf(target.block.id)) : '';
    const info = bomb && !ride ? `${BLOCKS[bomb.id].name} : cratère de ${craterWidth(bomb.id)} blocs` : slice && !use ? WAYS[slice.way] : use === 'Nommer' && target.block ? placeName(world.signs.get(`${target.block.x},${target.block.y},${target.block.z}`)?.[3]) + (input.touch ? '' : ' (E : renommer)') : turns && !input.touch ? (use ? `E : ${use.toLowerCase()}, O : tourner` : 'O : tourner') : '';
    if (use + info !== useShown) {
      useShown = use + info; $('b-fire').textContent = use;
      $('hint').textContent = bomb ? (input.touch ? info : `E : allumer. ${info}`) : info || `E : ${use === 'Aiguiller' ? 'changer de voie' : use.toLowerCase()}`;
      document.body.classList.toggle('info', !!info);
      document.body.classList.toggle('can-use', !!use); document.body.classList.toggle('riding', use === 'Descendre' || use === 'Se lever');
    }
    dim(undoButton, !world.history.canUndo); dim(redoButton, !world.history.canRedo);
    document.body.classList.toggle('flying', player.flying);
    view.animate(playing ? dt : 0, asleep ? { ...shown(), yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true, flying: false } : shown(), !!ride || !!seat || !!asleep, asleep);
    view.mates.update(dt, party.mates, world, view.camera.position);
    view.animals.update(playing || current.room ? dt : 0, animals, view.camera.position, now / 1000);
    view.folks.update(playing || current.room ? dt : 0, folks, view.camera.position, now);
    view.signs.update(dt, world, player.x, player.y, player.z);
    const eye = view.camera.position;
    view.render(dt, playing && player.submerged(eye.y, eye.x, eye.z), playing || !!current.room || !hasGame);
  };
  requestAnimationFrame(frame);
  Object.assign(window, { cubaterre: { get bag() { return bag; }, get garden() { return garden; }, hotbar, builder, tools, map, board, party, panel, get fluid() { return fluid; }, get animals() { return animals; }, get folks() { return folks; }, get circuit() { return circuit; }, get tnt() { return tnt; }, get trains() { return trains; }, get ride() { return ride; }, rail: (x: number, y: number, z: number, yaw = 0, kind = RAIL) => placeRail(world, x, y, z, yaw, kind), player, view, input, writer, setTime, get asleep() { return asleep; }, get world() { return world; }, get ready() { return ready; }, get current() { return current; }, store, cloud, save } });
}
void boot();
