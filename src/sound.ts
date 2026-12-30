/** Petits bruits fabriqués par le code, sans fichier audio. */
let ctx: AudioContext | null = null;
export const sound = { on: true };
export function unlockSound(): void { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { ctx = null; } }
export function boom(distance: number): void {
  if (!sound.on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, len = 1.3, vol = 0.7 / (1 + distance / 10);
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-5 * i) / d.length);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(70, t + len); g.gain.value = vol;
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
