import { Rng } from '../core/math.ts';
/** Every sound is synthesised: no audio files. */
export class Audio {
  ctx: AudioContext | null = null; private out!: GainNode; private sfx!: GainNode; private mus!: GainNode; private noise!: AudioBuffer; private crowd!: GainNode; vol = { music: 0.5, sfx: 0.8 }; private next = 0; private beat = 0; private r = new Rng(5); private plucks = new Map<number, AudioBuffer>(); intensity = 0; private gull = 6; private surf!: GainNode; private wet!: GainNode; private chirp = 1; private hall = false; private night = false;
  /** Browsers only allow sound after a key or button press. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.start(new AudioContext()); } catch { /* no sound device */ }
  }
  private start(c: BaseAudioContext): void {
    this.ctx = c as AudioContext;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 10; comp.attack.value = 0.002; comp.release.value = 0.12; this.out = c.createGain(); this.out.connect(comp).connect(c.destination); this.sfx = c.createGain(); this.mus = c.createGain(); this.sfx.connect(this.out); this.mus.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Surf: filtered noise that swells and falls
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; const g = c.createGain(); g.gain.value = 0.05; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.11; lg.gain.value = 0.03; l.connect(lg).connect(g.gain); const l2 = c.createGain(); l2.gain.value = 260; l.connect(l2).connect(f.frequency); this.surf = c.createGain(); s.connect(f).connect(g).connect(this.surf).connect(this.sfx); s.start(); l.start();
    // A gym-sized echo, silent outdoors
    const ir = c.createBuffer(2, (c.sampleRate * 1.1) | 0, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.exp((-i / c.sampleRate) * 5.2) * 0.35; } const cv = c.createConvolver(); cv.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0; this.sfx.connect(cv).connect(this.wet).connect(this.out);
    // Crowd murmur
    const m = c.createBufferSource(); m.buffer = this.noise; m.loop = true; m.playbackRate.value = 0.6; const mf = c.createBiquadFilter(); mf.type = 'bandpass'; mf.frequency.value = 620; mf.Q.value = 0.8; this.crowd = c.createGain(); this.crowd.gain.value = 0.006; m.connect(mf).connect(this.crowd).connect(this.sfx); m.start();
    this.next = c.currentTime + 0.15; this.setVol(); this.place(this.hall ? 'gym' : this.night ? 'night' : '');
  }
  /** Indoors: no surf, shoes squeak, and everything rings a little. */
  place(v: string): void { this.hall = v === 'gym'; this.night = v === 'night'; if (!this.ctx) return; const t = this.ctx.currentTime; this.surf.gain.setTargetAtTime(this.hall ? 0 : 1, t, 0.3); this.wet.gain.setTargetAtTime(this.hall ? 0.42 : 0, t, 0.2); }
  setVol(): void { if (!this.ctx) return; this.sfx.gain.value = this.vol.sfx; this.mus.gain.value = this.vol.music * 1.15; }
  private n(t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, vol: number, atk = 0.002, to?: AudioNode): void {
    const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(to ?? this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  private o(t: number, dur: number, type: OscillatorType, f0: number, f1: number, vol: number, atk = 0.002, to?: AudioNode): void {
    const c = this.ctx!, s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g).connect(to ?? this.sfx); s.start(t); s.stop(t + dur + 0.02);
  }
  play(k: 'spike' | 'bump' | 'set' | 'tip' | 'block' | 'net' | 'tape' | 'sand' | 'whistle' | 'whistle2' | 'cheer' | 'aww' | 'move' | 'ok' | 'back' | 'jump' | 'dive' | 'special' | 'perfect' | 'whoosh' | 'post', p = 1, at = -1): void {
    if (!this.ctx) return; const t = at >= 0 ? at : this.ctx.currentTime, v = Math.min(1.2, p), j = 0.94 + Math.random() * 0.12;
    switch (k) {
      case 'spike': this.o(t, 0.16, 'sine', 210 * j, 58, 0.95 * v); this.n(t, 0.07, 'bandpass', 2100 * j, 900, 0.9, 1.1 * v); this.n(t, 0.2, 'lowpass', 900, 160, 0.5, 0.5 * v); break;
      case 'bump': this.o(t, 0.12, 'sine', 170 * j, 82, 0.55 * v); this.n(t, 0.05, 'bandpass', 900 * j, 500, 1, 0.4 * v); break;
      case 'set': this.o(t, 0.07, 'sine', 320 * j, 190, 0.28); this.n(t, 0.035, 'bandpass', 1700, 1200, 1.2, 0.2); break;
      case 'tip': this.o(t, 0.06, 'sine', 380 * j, 260, 0.22); this.n(t, 0.03, 'highpass', 2500, 2000, 1, 0.1); break;
      case 'block': this.o(t, 0.18, 'sine', 150 * j, 52, 1 * v); this.n(t, 0.09, 'bandpass', 1300, 600, 0.8, 1 * v); this.n(t + 0.022, 0.07, 'bandpass', 1900, 800, 0.8, 0.7 * v); break;
      case 'net': this.n(t, 0.32, 'bandpass', 3200, 900, 0.7, 0.35 * v, 0.01); break;
      case 'tape': this.o(t, 0.09, 'triangle', 240, 120, 0.4 * v); this.n(t, 0.12, 'bandpass', 2600, 1200, 1, 0.35 * v); break;
      case 'post': this.o(t, 0.35, 'triangle', 480, 440, 0.4 * v); break;
      case 'sand': if (this.hall) { this.o(t, 0.14, 'sine', 128 * j, 62, 0.9 * v); this.n(t, 0.05, 'bandpass', 700, 400, 0.8, 0.55 * v); break; } this.n(t, 0.24, 'lowpass', 1500, 220, 0.6, 0.75 * v); this.o(t, 0.12, 'sine', 95, 45, 0.5 * v); break;
      case 'whistle': case 'whistle2': for (const [s, d] of k === 'whistle' ? [[0, 0.22]] : [[0, 0.14], [0.2, 0.42]]) { const c = this.ctx, a = c.createOscillator(), b = c.createOscillator(), g = c.createGain(), m = c.createOscillator(), mg = c.createGain(); a.type = 'square'; a.frequency.value = 2450; b.frequency.value = 2520; m.frequency.value = 32; mg.gain.value = 0.05; g.gain.setValueAtTime(0, t + s); g.gain.linearRampToValueAtTime(0.11, t + s + 0.015); g.gain.setValueAtTime(0.11, t + s + d); g.gain.linearRampToValueAtTime(0, t + s + d + 0.05); m.connect(mg).connect(g.gain); a.connect(g); b.connect(g); g.connect(this.sfx); for (const q of [a, b, m]) { q.start(t + s); q.stop(t + s + d + 0.08); } } break;
      case 'cheer': this.n(t, 1.9, 'bandpass', 900, 1300, 0.6, 0.85 * v, 0.18); this.n(t, 1.5, 'bandpass', 2300, 1900, 1, 0.34 * v, 0.12); for (let i = 0; i < 26; i++) this.n(t + 0.1 + Math.random() * 1.4, 0.03, 'bandpass', 1100 + Math.random() * 900, 900, 1.5, 0.3 * v); for (let i = 0; i < 4; i++) { const f = 480 + Math.random() * 420; this.o(t + Math.random() * 0.4, 0.5, 'triangle', f, f * 1.5, 0.028 * v, 0.1); } break;
      case 'aww': this.n(t, 1.1, 'bandpass', 760, 380, 1, 0.55 * v, 0.14); break;
      case 'move': this.o(t, 0.05, 'triangle', 620, 700, 0.14); break;
      case 'ok': this.o(t, 0.09, 'triangle', 660, 680, 0.2); this.o(t + 0.07, 0.16, 'triangle', 990, 1000, 0.2); break;
      case 'back': this.o(t, 0.12, 'triangle', 520, 330, 0.18); break;
      case 'jump': if (this.hall) { this.o(t, 0.09, 'triangle', 1750 * j, 2500 * j, 0.05, 0.01); this.o(t, 0.1, 'sine', 110, 60, 0.35); break; } this.n(t, 0.13, 'lowpass', 900, 300, 0.5, 0.18); break;
      case 'dive': this.n(t, 0.42, 'bandpass', 1500, 420, 0.6, 0.4, 0.03); break;
      case 'whoosh': this.n(t, 0.16, 'bandpass', 700, 2200, 1.1, 0.2, 0.05); break;
      case 'perfect': [1320, 1760, 2640].forEach((f, i) => this.o(t + i * 0.035, 0.22, 'sine', f, f, 0.075)); break;
      case 'special': [392, 523, 659, 784, 1046].forEach((f, i) => this.o(t + i * 0.045, 0.5, 'triangle', f, f * 1.01, 0.13)); this.n(t, 0.6, 'bandpass', 500, 5200, 1.4, 0.35, 0.3); break;
    }
  }
  setTension(x: number): void { if (this.ctx) { this.intensity = x; this.crowd.gain.setTargetAtTime(0.006 + x * 0.03, this.ctx.currentTime, 0.4); } }
  private pluck(m: number, t: number, vol: number, bright = 0.5): void {
    const c = this.ctx!, key = m * 2 + (bright > 0.6 ? 1 : 0); let b = this.plucks.get(key);
    if (!b) { const f = 440 * 2 ** ((m - 69) / 12), sr = c.sampleRate, P = Math.round(sr / f), n = (sr * 1.1) | 0; b = c.createBuffer(1, n, sr); const d = b.getChannelData(0); for (let i = 0; i < P; i++) d[i] = (Math.random() * 2 - 1) * bright + Math.sin((i / P) * 6.283) * (1 - bright); for (let i = P; i < n; i++) d[i] = (d[i - P] * 0.5 + d[i - P + (i > P ? -1 : 0)] * 0.5) * 0.994; this.plucks.set(key, b); }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1); s.connect(g).connect(this.mus); s.start(t); s.stop(t + 1.05);
  }
  /** A small beach band: ukulele strums, bass, shaker and a wandering marimba line over four chords. */
  update(dt: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    this.gull -= dt; if (this.gull < 0 && !this.hall && !this.night) { this.gull = 7 + Math.random() * 12; const t = c.currentTime, n = 2 + ((Math.random() * 3) | 0), f = 1500 + Math.random() * 500; for (let i = 0; i < n; i++) this.o(t + i * 0.24, 0.17, 'triangle', f * 1.25, f * 0.8, 0.012, 0.03); }
    if (this.night && (this.chirp -= dt) < 0) { this.chirp = 0.9 + Math.random() * 1.8; const t = c.currentTime, f = 4100 + Math.random() * 500; for (let i = 0; i < 3; i++) this.o(t + i * 0.055, 0.04, 'sine', f, f * 1.02, 0.014, 0.008); }
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) this.band();
  }
  /** Schedules one sixteenth note of the band. */
  private band(): void {
      const c = this.ctx!, spb = 60 / 112 / 4;
      const i = this.beat++, s = i % 16, bar = ((i / 16) | 0) % 8, t = this.next + (s % 2 ? spb * 0.14 : 0); this.next += spb;
      const ch = [[60, 64, 67, 72], [55, 62, 67, 71], [57, 64, 69, 72], [53, 60, 65, 69]][(bar % 4)], root = [36, 43, 45, 41][bar % 4];
      if ([0, 4, 6, 10, 12, 14].includes(s)) (s % 4 === 2 ? [...ch].reverse() : ch).forEach((m, k) => this.pluck(m + 7, t + k * 0.012, s % 8 === 0 ? 0.17 : 0.1, 0.55));
      if (s === 0 || s === 6 || s === 10) this.o(t, 0.3, 'triangle', 440 * 2 ** ((root + (s === 10 ? 7 : 0) + 7 - 69) / 12), 440 * 2 ** ((root + (s === 10 ? 7 : 0) + 7 - 69) / 12), 0.34, 0.006, this.mus);
      if (s % 2 === 0) this.n(t, 0.045, 'highpass', 6500, 7000, 0.7, s % 4 === 0 ? 0.05 : 0.085, 0.008, this.mus); if (s % 8 === 0) this.o(t, 0.13, 'sine', 120, 46, 0.42, 0.002, this.mus); if (s % 8 === 4) this.n(t, 0.09, 'bandpass', 1700, 1500, 1.4, 0.16, 0.002, this.mus);
      if (bar >= 2 && this.r.chance(s % 4 === 0 ? 0.62 : s % 2 === 0 ? 0.36 : 0.05)) { const sc = [79, 81, 84, 86, 88, 91], m = this.r.chance(0.6) ? ch[(this.r.next() * 4) | 0] + 19 : sc[(this.r.next() * 6) | 0], f = 440 * 2 ** ((m - 69) / 12); this.o(t, 0.28, 'sine', f, f, 0.11, 0.003, this.mus); this.o(t, 0.06, 'sine', f * 4, f * 4, 0.028, 0.002, this.mus); }
  }
  /** Renders music plus timed effects to samples, for the timelapse film. */
  async film(secs: number, fx: { t: number; k: string; p: number }[]): Promise<AudioBuffer> {
    const c = new OfflineAudioContext(2, Math.ceil(secs * 44100), 44100); this.start(c); this.beat = 0; this.next = 0.05; this.vol = { music: 0.8, sfx: 0.5 }; this.setVol();
    while (this.next < secs) this.band(); for (const e of fx) this.play(e.k as 'ok', e.p, e.t); this.out.gain.setValueAtTime(1, secs - 2.5); this.out.gain.linearRampToValueAtTime(0, secs - 0.1); return c.startRendering();
  }
}
