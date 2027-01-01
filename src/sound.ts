/** Petits bruits fabriqués par le code, sans fichier audio. */
let ctx: AudioContext | null = null;
export const sound = { on: true };
export function unlockSound(): void { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { ctx = null; } }
/** `power` : 1 pour la TNT, davantage pour un bruit plus long et plus grave. */
export function boom(distance: number, power = 1): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, len = 1.3 * Math.sqrt(power), vol = Math.min(1, 0.7 * Math.sqrt(power)) / (1 + distance / (10 * power));
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-5 * i) / d.length);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(1400 / Math.sqrt(power), t); f.frequency.exponentialRampToValueAtTime(70, t + len); g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination); s.start(t);
}
export function thud(kind: 'break' | 'place'): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, len = kind === 'break' ? 0.16 : 0.09;
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), o = ctx.createOscillator(), og = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = (kind === 'break' ? 1500 : 900) * (0.85 + Math.random() * 0.3); g.gain.value = 0.35;
  o.frequency.setValueAtTime(kind === 'break' ? 150 : 210, t); o.frequency.exponentialRampToValueAtTime(70, t + len);
  og.gain.setValueAtTime(0.2, t); og.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(ctx.destination); o.connect(og).connect(ctx.destination);
  s.start(t); o.start(t); o.stop(t + len);
}
/** Le « clac » d'un aiguillage : deux chocs de métal. */
export function clack(distance = 0): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 40) return;
  const t = ctx.currentTime, vol = 0.22 / (1 + distance / 6);
  for (const [at, hz, k] of [[0, 1900, 0.6], [0.07, 1250, 1]]) for (const m of [1, 1.51]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(hz * m, t + at); o.frequency.exponentialRampToValueAtTime(hz * m * 0.6, t + at + 0.05);
    g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(vol * k * 0.5, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.06);
    o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + 0.07);
  }
}
/** Un souffle de vapeur. */
export function chuff(distance: number, speed: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 40) return;
  const t = ctx.currentTime, len = 0.13;
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 1.5;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = 500 + speed * 45; f.Q.value = 0.8; g.gain.value = 0.2 / (1 + distance / 6);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t);
}
/** Le « vouf » d'un rail turbo : un souffle qui monte. */
export function whoosh(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 40) return;
  const t = ctx.currentTime, len = 0.6, vol = 0.3 / (1 + distance / 6);
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(320, t); f.frequency.exponentialRampToValueAtTime(2200, t + len); g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination); s.start(t);
}
/** Deux notes de sifflet au départ. */
export function whistle(): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  for (const [at, len] of [[0, 0.16], [0.24, 0.42]]) for (const hz of [587, 740]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(hz * 0.94, t + at); o.frequency.linearRampToValueAtTime(hz, t + at + 0.06);
    g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(0.07, t + at + 0.04); g.gain.setValueAtTime(0.07, t + at + len - 0.06); g.gain.linearRampToValueAtTime(0.0001, t + at + len);
    o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + len);
  }
}
/** Crépitement d'un feu proche : quelques claquements secs. À appeler régulièrement. */
export function crackle(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const vol = 0.13 / (1 + distance / 3);
  for (let n = 1 + Math.floor(Math.random() * 3); n > 0; n--) {
    const t = ctx.currentTime + Math.random() * 0.25, len = 0.012 + Math.random() * 0.03;
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 2600; f.Q.value = 1.2; g.gain.value = vol * (0.4 + Math.random());
    s.connect(f).connect(g).connect(ctx.destination); s.start(t);
  }
}
/** Petit bruit d'allumage (note montante) ou d'extinction (note descendante). */
export function click(on: boolean): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(on ? 420 : 560, t); o.frequency.exponentialRampToValueAtTime(on ? 760 : 280, t + 0.07);
  g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.1);
}
/** Trois notes douces au réveil. */
export function lullaby(): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  [392, 494, 587].forEach((hz, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), at = t + i * 0.28;
    o.type = 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.1, at + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    o.connect(g).connect(ctx!.destination); o.start(at); o.stop(at + 0.9);
  });
}
/** Le « ding dong » d'une sonnette. */
export function ding(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 48) return;
  const t = ctx.currentTime, vol = 0.2 / (1 + distance / 8);
  for (const [at, hz] of [[0, 880], [0.34, 660]]) for (const [m, k] of [[1, 1], [2.76, 0.35]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = hz * m;
    g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(vol * k, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.9 / m);
    o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + 1);
  }
}
/** Un mécanisme lourd qui bouge : pont-levis, barrière. */
export function rumble(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 40) return;
  const t = ctx.currentTime, len = 0.5, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(48, t + len); f.type = 'lowpass'; f.frequency.value = 420;
  g.gain.setValueAtTime(0.22 / (1 + distance / 6), t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(f).connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
}
/** Cris des animaux, tout doux. */
export function cry(word: string, distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running' || distance > 26) return;
  const at = ctx.currentTime, vol = 1 / (1 + distance / 5), pitch = 0.92 + Math.random() * 0.16;
  /** Une note : départ, durée, hauteurs successives, force, filtre. */
  const note = (t: number, len: number, hz: number[], v: number, filter: number, type: OscillatorType = 'sawtooth', shake = 0) => {
    const o = ctx!.createOscillator(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
    o.type = type; f.type = 'lowpass'; f.frequency.value = filter; f.Q.value = 2;
    o.frequency.setValueAtTime(hz[0] * pitch, at + t); hz.slice(1).forEach((h, i) => o.frequency.linearRampToValueAtTime(h * pitch, at + t + (len * (i + 1)) / (hz.length - 1)));
    g.gain.setValueAtTime(0.0001, at); g.gain.setValueAtTime(0.0001, at + t); g.gain.linearRampToValueAtTime(v * vol, at + t + len * 0.2); g.gain.linearRampToValueAtTime(v * vol * 0.8, at + t + len * 0.7); g.gain.linearRampToValueAtTime(0.0001, at + t + len);
    o.connect(f).connect(g).connect(ctx!.destination); o.start(at + t); o.stop(at + t + len + 0.02);
    if (shake) { const l = ctx!.createOscillator(), d = ctx!.createGain(); l.frequency.value = shake; d.gain.value = hz[0] * 0.07; l.connect(d).connect(o.frequency); l.start(at + t); l.stop(at + t + len); }
  };
  if (word === 'vache') note(0, 1.1, [105, 150, 140, 98], 0.2, 480);
  else if (word === 'mouton') note(0, 0.65, [330, 350, 300], 0.11, 1500, 'sawtooth', 11);
  else if (word === 'poule') for (const [t, h] of [[0, 620], [0.16, 600], [0.34, 880]]) note(t, 0.1, [h, h * 1.25, h * 0.8], 0.06, 2200, 'square');
  else if (word === 'chien') for (const t of [0, 0.24]) note(t, 0.13, [300, 420, 170], 0.17, 1100);
  else if (word === 'chat') note(0, 0.6, [520, 820, 760, 480], 0.08, 1900);
  else note(0, 0.09, [320, 760], 0.09, 1400, 'sine');
}
let drizzle: GainNode | null = null;
/** Bruit continu de la pluie, de 0 (rien) à 1. */
export function rain(volume: number): void {
  const v = sound.on ? volume * 0.1 : 0;
  if (!ctx || ctx.state !== 'running' || (!drizzle && !v)) return;
  if (!drizzle) {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 1.6 : 0.7);
    drizzle = ctx.createGain(); drizzle.gain.value = 0; s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.4;
    s.connect(f).connect(drizzle).connect(ctx.destination); s.start();
  }
  drizzle.gain.setTargetAtTime(v, ctx.currentTime, 0.4);
}
/** Tonnerre : il arrive après l'éclair, et roule. */
export function thunder(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + distance / 60, len = 2.6, b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const q = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.exp(-3.2 * q) * (0.55 + 0.45 * Math.sin(q * 31 + Math.sin(q * 17) * 3)) * Math.min(1, q * 30); }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(90, t + len); g.gain.value = 0.55 / (1 + distance / 70);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t);
}
