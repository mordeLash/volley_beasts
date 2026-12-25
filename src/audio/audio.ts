import { Rng } from '../core/math.ts';
import type { CharId } from '../sim/characters.ts';
import { SONGS, noteAt } from './songs.ts';
/** Every sound is synthesised: no audio files. */
export class Audio {
  ctx: AudioContext | null = null;
  private out!: GainNode;
  private sfx!: GainNode;
  private mus!: GainNode;
  private noise!: AudioBuffer;
  private crowd!: GainNode;
  vol = { music: 0.5, sfx: 0.8 };
  private next = 0;
  private beat = 0;
  private r = new Rng(5);
  private plucks = new Map<number, AudioBuffer>();
  intensity = 0;
  private gull = 6;
  private surf!: GainNode;
  private wet!: GainNode;
  private chirp = 1;
  private hall = false;
  private night = false;
  /** Browsers only allow sound after a key or button press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.start(new AudioContext());
    } catch {
      /* no sound device */
    }
  }
  private last: AudioNode | null = null;
  private tapped: MediaStreamAudioDestinationNode | null = null;
  /** Everything that is heard, as a stream that can be recorded. */
  tap(): MediaStream | null {
    if (!this.last || !this.ctx?.createMediaStreamDestination) return null;
    if (!this.tapped) {
      this.tapped = this.ctx.createMediaStreamDestination();
      this.last.connect(this.tapped);
    }
    return this.tapped.stream;
  }
  private start(c: BaseAudioContext): void {
    this.ctx = c as AudioContext;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 10;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    this.out = c.createGain();
    this.out.connect(comp).connect(c.destination);
    this.last = comp;
    this.sfx = c.createGain();
    this.mus = c.createGain();
    this.sfx.connect(this.out);
    this.mus.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Surf: filtered noise that swells and falls
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 520;
    const g = c.createGain();
    g.gain.value = 0.05;
    const l = c.createOscillator(),
      lg = c.createGain();
    l.frequency.value = 0.11;
    lg.gain.value = 0.03;
    l.connect(lg).connect(g.gain);
    const l2 = c.createGain();
    l2.gain.value = 260;
    l.connect(l2).connect(f.frequency);
    this.surf = c.createGain();
    s.connect(f).connect(g).connect(this.surf).connect(this.sfx);
    s.start();
    l.start();
    // A gym-sized echo, silent outdoors
    const ir = c.createBuffer(2, (c.sampleRate * 1.1) | 0, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const q = ir.getChannelData(k);
      for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.exp((-i / c.sampleRate) * 5.2) * 0.35;
    }
    const cv = c.createConvolver();
    cv.buffer = ir;
    this.wet = c.createGain();
    this.wet.gain.value = 0;
    if (!(c instanceof OfflineAudioContext)) this.sfx.connect(cv).connect(this.wet).connect(this.out);
    // Crowd murmur
    const m = c.createBufferSource();
    m.buffer = this.noise;
    m.loop = true;
    m.playbackRate.value = 0.6;
    const mf = c.createBiquadFilter();
    mf.type = 'bandpass';
    mf.frequency.value = 620;
    mf.Q.value = 0.8;
    this.crowd = c.createGain();
    this.crowd.gain.value = 0.006;
    m.connect(mf).connect(this.crowd).connect(this.sfx);
    m.start();
    this.next = c.currentTime + 0.15;
    this.setVol();
    this.place(this.hall ? 'gym' : this.night ? 'night' : '', '');
  }
  /** Indoors: no surf, shoes squeak, and everything rings a little. */
  place(v: string, song = v): void {
    this.hall = v === 'gym';
    this.night = v === 'night';
    const S = SONGS[song];
    if (S && S !== this.song) {
      this.song = S;
      this.beat = 0;
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.surf.gain.setTargetAtTime(this.hall ? 0 : 1, t, 0.3);
    this.wet.gain.setTargetAtTime(this.hall ? 0.42 : 0, t, 0.2);
  }
  /** Quiet while the page is out of sight. */
  sleep(on: boolean): void {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }
  setVol(): void {
    if (!this.ctx) return;
    this.sfx.gain.value = this.vol.sfx;
    this.mus.gain.value = this.vol.music * 1.15;
  }
  private n(
    t: number,
    dur: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q: number,
    vol: number,
    atk = 0.002,
    to?: AudioNode,
  ): void {
    const c = this.ctx!,
      s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f)
      .connect(g)
      .connect(to ?? this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur + 0.02);
  }
  private o(t: number, dur: number, type: OscillatorType, f0: number, f1: number, vol: number, atk = 0.002, to?: AudioNode): void {
    const c = this.ctx!,
      s = c.createOscillator();
    s.type = type;
    s.frequency.setValueAtTime(f0, t);
    s.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g).connect(to ?? this.sfx);
    s.start(t);
    s.stop(t + dur + 0.02);
  }
  ball = 'match';
  private song = SONGS.beach;
  /** Which song is on. */
  get playing(): string {
    return this.song.id;
  }
  /** Two short syllables, higher or lower by animal. Rising to claim a ball or call a shot, falling to leave it. */
  voice(id: CharId, up = true, v = 1): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.005,
      f = { capybara: 370, platypus: 280, penguin: 560, panda: 205 }[id] * (0.96 + Math.random() * 0.08),
      k = up ? 1.32 : 0.78;
    for (const [d, a, b] of [
      [0, f, f * 1.06],
      [0.11, f * k, f * k * (up ? 1.12 : 0.86)],
    ]) {
      this.o(t + d, 0.1, 'triangle', a, b, 0.12 * v, 0.012);
      this.o(t + d, 0.085, 'sine', a * 2, b * 2, 0.045 * v, 0.012);
      this.o(t + d, 0.05, 'sawtooth', a, b, 0.018 * v, 0.008);
    }
  }
  play(
    k:
      | 'spike'
      | 'bump'
      | 'set'
      | 'tip'
      | 'block'
      | 'net'
      | 'tape'
      | 'sand'
      | 'whistle'
      | 'whistle2'
      | 'cheer'
      | 'aww'
      | 'move'
      | 'ok'
      | 'back'
      | 'jump'
      | 'dive'
      | 'special'
      | 'perfect'
      | 'whoosh'
      | 'strain'
      | 'post'
      | 'clap'
      | 'rocket',
    p = 1,
    at = -1,
  ): void {
    if (!this.ctx) return;
    const t = at >= 0 ? at : this.ctx.currentTime,
      v = Math.min(1.2, p),
      j = 0.94 + Math.random() * 0.12;
    // A coconut knocks, a beach ball booms.
    if (this.ball !== 'match' && ['spike', 'bump', 'set', 'tip', 'block'].includes(k)) {
      if (this.ball === 'coconut') {
        this.o(t, 0.07, 'triangle', 760 * j, 520, 0.6);
        this.o(t + 0.004, 0.05, 'sine', 1480 * j, 1100, 0.25);
      } else this.o(t, 0.2, 'sine', 330 * j, 170, 0.5, 0.004);
    }
    switch (k) {
      case 'spike':
        this.o(t, 0.16, 'sine', 210 * j, 58, 0.95 * v);
        this.n(t, 0.07, 'bandpass', 2100 * j, 900, 0.9, 1.1 * v);
        this.n(t, 0.2, 'lowpass', 900, 160, 0.5, 0.5 * v);
        break;
      case 'bump':
        this.o(t, 0.12, 'sine', 170 * j, 82, 0.8 * v);
        this.n(t, 0.055, 'bandpass', 900 * j, 500, 1, 0.62 * v);
        break;
      case 'set':
        this.o(t, 0.07, 'sine', 320 * j, 190, 0.55);
        this.n(t, 0.04, 'bandpass', 1700, 1200, 1.2, 0.5);
        this.n(t + 0.03, 0.05, 'bandpass', 1300 * j, 900, 1.2, 0.34);
        this.o(t + 0.03, 0.08, 'sine', 260 * j, 170, 0.3);
        break;
      case 'tip':
        this.o(t, 0.06, 'sine', 380 * j, 240, 0.5);
        this.n(t, 0.04, 'bandpass', 2300, 1700, 1, 0.42);
        break;
      case 'block':
        this.o(t, 0.18, 'sine', 150 * j, 52, 1 * v);
        this.n(t, 0.09, 'bandpass', 1300, 600, 0.8, 1 * v);
        this.n(t + 0.022, 0.07, 'bandpass', 1900, 800, 0.8, 0.7 * v);
        break;
      case 'net':
        this.n(t, 0.32, 'bandpass', 3200, 900, 0.7, 0.35 * v, 0.01);
        break;
      case 'tape':
        this.o(t, 0.09, 'triangle', 240, 120, 0.4 * v);
        this.n(t, 0.12, 'bandpass', 2600, 1200, 1, 0.35 * v);
        break;
      case 'post':
        this.o(t, 0.35, 'triangle', 480, 440, 0.4 * v);
        break;
      case 'sand':
        if (this.hall) {
          this.o(t, 0.14, 'sine', 128 * j, 62, 0.9 * v);
          this.n(t, 0.05, 'bandpass', 700, 400, 0.8, 0.55 * v);
          break;
        }
        this.n(t, 0.24, 'lowpass', 1500, 220, 0.6, 0.75 * v);
        this.o(t, 0.12, 'sine', 95, 45, 0.5 * v);
        break;
      case 'whistle':
      case 'whistle2':
        for (const [s, d] of k === 'whistle'
          ? [[0, 0.22]]
          : [
              [0, 0.14],
              [0.2, 0.42],
            ]) {
          const c = this.ctx,
            a = c.createOscillator(),
            b = c.createOscillator(),
            g = c.createGain(),
            m = c.createOscillator(),
            mg = c.createGain();
          a.type = 'square';
          a.frequency.value = 2450;
          b.frequency.value = 2520;
          m.frequency.value = 32;
          mg.gain.value = 0.03;
          g.gain.setValueAtTime(0, t + s);
          g.gain.linearRampToValueAtTime(0.064, t + s + 0.015);
          g.gain.setValueAtTime(0.064, t + s + d);
          g.gain.linearRampToValueAtTime(0, t + s + d + 0.05);
          m.connect(mg).connect(g.gain);
          a.connect(g);
          b.connect(g);
          g.connect(this.sfx);
          for (const q of [a, b, m]) {
            q.start(t + s);
            q.stop(t + s + d + 0.08);
          }
        }
        break;
      case 'cheer':
        this.n(t, 1.9, 'bandpass', 900, 1300, 0.6, 0.85 * v, 0.18);
        this.n(t, 1.5, 'bandpass', 2300, 1900, 1, 0.34 * v, 0.12);
        for (let i = 0; i < 26; i++) this.n(t + 0.1 + Math.random() * 1.4, 0.03, 'bandpass', 1100 + Math.random() * 900, 900, 1.5, 0.3 * v);
        for (let i = 0; i < 4; i++) {
          const f = 480 + Math.random() * 420;
          this.o(t + Math.random() * 0.4, 0.5, 'triangle', f, f * 1.5, 0.028 * v, 0.1);
        }
        break;
      case 'aww':
        this.n(t, 1.1, 'bandpass', 760, 380, 1, 0.85 * v, 0.14);
        break;
      case 'move':
        this.o(t, 0.05, 'triangle', 620, 700, 0.14);
        break;
      case 'ok':
        this.o(t, 0.09, 'triangle', 660, 680, 0.2);
        this.o(t + 0.07, 0.16, 'triangle', 990, 1000, 0.2);
        break;
      case 'back':
        this.o(t, 0.12, 'triangle', 520, 330, 0.18);
        break;
      case 'jump':
        if (this.hall) {
          this.o(t, 0.09, 'triangle', 1750 * j, 2500 * j, 0.05, 0.01);
          this.o(t, 0.1, 'sine', 110, 60, 0.35);
          break;
        }
        this.n(t, 0.13, 'lowpass', 900, 300, 0.5, 0.34);
        break;
      case 'dive':
        this.n(t, 0.42, 'bandpass', 1500, 420, 0.6, 0.4, 0.03);
        break;
      case 'strain':
        this.o(t, 1.15, 'sawtooth', 62, 168, 0.16 * v, 0.1);
        this.o(t, 1.15, 'triangle', 124, 340, 0.2 * v, 0.1);
        for (let i = 0; i < 15; i++) this.n(t + i * 0.075, 0.05, 'bandpass', 500 + i * 70, 400, 2, (0.2 + i * 0.022) * v);
        break;
      case 'whoosh':
        this.n(t, 0.16, 'bandpass', 700, 2200, 1.1, 0.36, 0.05);
        break;
      case 'clap':
        this.n(t, 0.06, 'bandpass', 1500 * j, 1100, 1, 0.9 * v);
        this.n(t + 0.012, 0.09, 'bandpass', 2300, 1500, 0.8, 0.5 * v);
        break;
      case 'rocket':
        this.o(t, 0.5, 'sine', 90, 34, 0.5 * v);
        this.n(t, 0.5, 'lowpass', 700, 120, 0.5, 0.5 * v);
        for (let i = 0; i < 14; i++) this.n(t + 0.25 + Math.random() * 0.8, 0.03, 'highpass', 3500, 3000, 1, 0.06 * v);
        break;
      case 'perfect':
        [1320, 1760, 2640].forEach((f, i) => this.o(t + i * 0.035, 0.22, 'sine', f, f, 0.1));
        break;
      case 'special':
        [392, 523, 659, 784, 1046].forEach((f, i) => this.o(t + i * 0.045, 0.5, 'triangle', f, f * 1.01, 0.13));
        this.n(t, 0.6, 'bandpass', 500, 5200, 1.4, 0.35, 0.3);
        break;
    }
  }
  setTension(x: number): void {
    if (this.ctx) {
      this.intensity = x;
      this.crowd.gain.setTargetAtTime(0.006 + x * 0.03, this.ctx.currentTime, 0.4);
    }
  }
  private pluck(m: number, t: number, vol: number, bright = 0.5): void {
    const c = this.ctx!,
      key = m * 2 + (bright > 0.6 ? 1 : 0);
    let b = this.plucks.get(key);
    if (!b) {
      const f = 440 * 2 ** ((m - 69) / 12),
        sr = c.sampleRate,
        P = Math.round(sr / f),
        n = (sr * 1.1) | 0;
      b = c.createBuffer(1, n, sr);
      const d = b.getChannelData(0);
      for (let i = 0; i < P; i++) d[i] = (Math.random() * 2 - 1) * bright + Math.sin((i / P) * 6.283) * (1 - bright);
      for (let i = P; i < n; i++) d[i] = (d[i - P] * 0.5 + d[i - P + (i > P ? -1 : 0)] * 0.5) * 0.994;
      this.plucks.set(key, b);
    }
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1);
    s.connect(g).connect(this.mus);
    s.start(t);
    s.stop(t + 1.05);
  }
  /** A small band for each court; see songs.ts for what it plays. */
  update(dt: number): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    this.gull -= dt;
    if (this.gull < 0 && !this.hall && !this.night) {
      this.gull = 7 + Math.random() * 12;
      const t = c.currentTime,
        n = 2 + ((Math.random() * 3) | 0),
        f = 1500 + Math.random() * 500;
      for (let i = 0; i < n; i++) this.o(t + i * 0.24, 0.17, 'triangle', f * 1.25, f * 0.8, 0.012, 0.03);
    }
    if (this.night && (this.chirp -= dt) < 0) {
      this.chirp = 0.9 + Math.random() * 1.8;
      const t = c.currentTime,
        f = 4100 + Math.random() * 500;
      for (let i = 0; i < 3; i++) this.o(t + i * 0.055, 0.04, 'sine', f, f * 1.02, 0.014, 0.008);
    }
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) this.band();
  }
  private f(m: number): number {
    return 440 * 2 ** ((m - 69) / 12);
  }
  /** Schedules one sixteenth note of the band. Every place has its own tune, and long rallies add percussion. */
  private band(): void {
    const S = this.song,
      spb = 60 / S.bpm / 4,
      i = this.beat++,
      s = i % 16,
      bar = ((i / 16) | 0) % 8,
      t = this.next + (s % 2 ? spb * S.swing : 0),
      M = this.mus,
      hot = this.intensity > 0.55;
    this.next += spb;
    const sec = ((i / 128) | 0) % 4,
      mid = sec === 2,
      ch = mid ? S.ch2[bar % S.ch2.length] : S.ch[bar % S.ch.length],
      root = mid ? S.root2[bar % S.root2.length] : S.root[bar % S.root.length],
      line = sec === 1 || s % 2 ? 0 : noteAt(S, mid ? S.middle : S.tune, bar * 8 + s / 2),
      f = (m: number): number => this.f(m),
      hat = (v: number): void => this.n(t, 0.045, 'highpass', 6500, 7000, 0.7, v, 0.008, M),
      kick = (v: number): void => this.o(t, 0.13, 'sine', 120, 46, v, 0.002, M),
      snare = (v: number): void => this.n(t, 0.09, 'bandpass', 1700, 1500, 1.4, v, 0.002, M),
      bass = (m: number, d: number, v: number): void => this.o(t, d, 'triangle', f(m), f(m), v, 0.006, M);
    const lead = (hi: number, p: [number, number, number], wave: OscillatorType, v: number): void => {
      if (line) {
        this.o(t, 0.4, wave, f(line), f(line), v * 1.1, 0.004, M);
        this.o(t, 0.06, 'sine', f(line) * 4, f(line) * 4, v * 0.25, 0.002, M);
      }
      if (sec === 1 && this.r.chance(s % 4 === 0 ? p[0] : s % 2 === 0 ? p[1] : p[2])) {
        const m = this.r.chance(0.6) ? ch[(this.r.next() * ch.length) | 0] + hi : S.scale[(this.r.next() * S.scale.length) | 0];
        this.o(t, 0.28, wave, f(m), f(m), v, 0.003, M);
        this.o(t, 0.06, 'sine', f(m) * 4, f(m) * 4, v * 0.25, 0.002, M);
      }
    };
    if (S.id === 'beach') {
      if ([0, 4, 6, 10, 12, 14].includes(s))
        (s % 4 === 2 ? [...ch].reverse() : ch).forEach((m, k) => this.pluck(m + 7, t + k * 0.012, s % 8 === 0 ? 0.17 : 0.1, 0.55));
      if (s === 0 || s === 6 || s === 10) bass(root + (s === 10 ? 7 : 0) + 7, 0.3, 0.34);
      if (s % 2 === 0) hat(s % 4 === 0 ? 0.05 : 0.085);
      if (s % 8 === 0) kick(0.42);
      if (s % 8 === 4) snare(0.16);
      lead(19, [0.62, 0.36, 0.05], 'sine', 0.11);
    } else if (S.id === 'sunset') {
      // Slow and warm: held chords, a soft bossa click and a lazy tune
      if (s === 0)
        ch.forEach((m) => {
          this.o(t, 1.9, 'triangle', f(m), f(m), 0.055, 0.25, M);
          this.o(t, 1.9, 'sine', f(m) * 1.004, f(m) * 1.004, 0.05, 0.3, M);
        });
      if ([0, 3, 6, 10, 12].includes(s)) this.pluck(ch[((s / 3) % ch.length) | 0] + 12, t, 0.13, 0.4);
      if (s === 0 || s === 7 || s === 8) bass(root + (s === 7 ? 7 : 0), 0.42, 0.32);
      if ([0, 3, 6, 10, 12].includes(s)) this.o(t, 0.03, 'triangle', 1500, 1300, 0.05, 0.001, M);
      if (s % 4 === 2) hat(0.045);
      lead(12, [0.5, 0.2, 0.02], 'sine', 0.13);
    } else if (S.id === 'snow') {
      // Sleigh bells, a music box and a soft bass
      if (s % 2 === 0) {
        this.n(t, 0.06, 'highpass', 7800, 8200, 1, s % 4 === 0 ? 0.07 : 0.042, 0.004, M);
        this.o(t, 0.05, 'triangle', 4200, 4150, s % 4 === 0 ? 0.012 : 0.007, 0.002, M);
      }
      const bell = (m: number, v: number): void => {
        this.o(t, 0.9, 'sine', f(m), f(m), v, 0.002, M);
        this.o(t, 0.35, 'sine', f(m) * 3.01, f(m) * 3.01, v * 0.28, 0.002, M);
      };
      if ([0, 3, 6, 8, 11, 14].includes(s)) bell(ch[[0, 2, 1, 3, 2, 1][[0, 3, 6, 8, 11, 14].indexOf(s)] % ch.length] + 12, 0.07);
      if (s === 0) ch.forEach((m) => this.o(t, 2.1, 'triangle', f(m), f(m), 0.032, 0.35, M));
      if (s === 0 || s === 8) bass(root + (s === 8 ? 7 : 0), 0.4, 0.28);
      if (s === 0) kick(0.26);
      if (s === 8) this.n(t, 0.12, 'bandpass', 2400, 1800, 0.8, 0.07, 0.01, M);
      if (line) bell(line + 12, 0.095);
      if (sec === 1 && this.r.chance(s % 4 === 0 ? 0.6 : s % 2 === 0 ? 0.25 : 0.03))
        bell(S.scale[(this.r.next() * S.scale.length) | 0], 0.085);
    } else if (S.id === 'night') {
      // Four on the floor under a running arpeggio
      if (s % 4 === 0) kick(0.55);
      if (s % 4 === 2) hat(0.11);
      if (s % 8 === 4) {
        snare(0.2);
        this.n(t + 0.015, 0.08, 'bandpass', 1250, 1100, 1.2, 0.12, 0.002, M);
      }
      if (s % 2 === 0) bass(root + (s % 4 === 2 ? 12 : 0), 0.14, 0.3);
      this.o(
        t,
        0.1,
        'sawtooth',
        f(ch[[0, 1, 2, 3, 2, 1][i % 6] % ch.length] + 12),
        f(ch[[0, 1, 2, 3, 2, 1][i % 6] % ch.length] + 12),
        0.028 + 0.012 * Math.sin(i * 0.05),
        0.004,
        M,
      );
      lead(24, [0.35, 0.3, 0.06], 'triangle', 0.075);
    } else if (S.id === 'castles') {
      // Steel pans over a quick calypso, with a shaker that never sits down
      const pan = (m: number, v: number, d = 0.42): void => {
        this.o(t, d, 'sine', f(m) * 1.012, f(m), v, 0.003, M);
        this.o(t, d * 0.6, 'sine', f(m) * 2.005, f(m) * 2, v * 0.45, 0.003, M);
        this.o(t, 0.09, 'triangle', f(m) * 3.02, f(m) * 3, v * 0.22, 0.002, M);
      };
      if ([0, 3, 6, 8, 11, 14].includes(s)) pan(ch[[0, 2, 1, 3, 2, 1][[0, 3, 6, 8, 11, 14].indexOf(s)] % ch.length] + 12, 0.065, 0.24);
      if (s === 2 || s === 6 || s === 10 || s === 14) ch.slice(1).forEach((m, k) => this.pluck(m, t + k * 0.008, 0.1, 0.55));
      if (s === 0 || s === 6 || s === 8 || s === 14) bass(root + (s === 8 ? 7 : s === 14 ? 12 : 0), 0.22, 0.34);
      if (s === 0 || s === 8) kick(0.42);
      if (s === 6 || s === 12) this.n(t, 0.07, 'bandpass', 1900, 1500, 1.6, 0.15, 0.002, M);
      if ([3, 6, 11].includes(s)) this.o(t, 0.05, 'triangle', 860, 820, 0.07, 0.001, M);
      hat(s % 4 === 2 ? 0.085 : 0.035);
      if (line) pan(line, 0.15);
      if (sec === 1 && this.r.chance(s % 4 === 0 ? 0.75 : s % 2 === 0 ? 0.5 : 0.12))
        pan(this.r.chance(0.6) ? ch[(this.r.next() * ch.length) | 0] + 24 : S.scale[(this.r.next() * S.scale.length) | 0], 0.12);
    } else if (S.id === 'training') {
      // Lazy drums and an electric piano: something to practise to
      const keys = (m: number, v: number, d: number): void => {
        this.o(t, d, 'sine', f(m), f(m), v, 0.006, M);
        this.o(t, d * 0.8, 'triangle', f(m) * 1.003, f(m) * 1.003, v * 0.4, 0.006, M);
        this.o(t, 0.12, 'sine', f(m) * 4, f(m) * 4, v * 0.16, 0.002, M);
      };
      if (s === 0) ch.forEach((m) => keys(m, 0.058, 1.5));
      if (s === 7 || s === 10) ch.slice(1).forEach((m) => keys(m, 0.038, 0.4));
      if (s === 0 || s === 10) bass(root, s === 0 ? 0.6 : 0.3, 0.27);
      if (s === 7) bass(root + 7, 0.26, 0.2);
      if (s === 0 || s === 7 || s === 10) kick(s === 7 ? 0.24 : 0.4);
      if (s === 4 || s === 12) snare(0.15);
      if (s % 2 === 0) hat(s % 4 === 2 ? 0.055 : 0.033);
      if (bar % 2 === 1 && s === 15) hat(0.035);
      if (line) keys(line, 0.105, 0.75);
      if (sec === 1 && this.r.chance(s % 4 === 0 ? 0.5 : s % 2 === 0 ? 0.28 : 0.04))
        keys(this.r.chance(0.6) ? ch[(this.r.next() * ch.length) | 0] + 12 : S.scale[(this.r.next() * S.scale.length) | 0], 0.09, 0.6);
    } else if (S.id === 'showdown') {
      // Surf guitar at high noon: galloping bass, tom rolls and a twangy lead picked twice
      const twang = (m: number, v: number, at = 0, d = 0.32): void => {
        this.o(t + at, d, 'sawtooth', f(m) * 1.015, f(m), v * 0.5, 0.002, M);
        this.o(t + at, d, 'triangle', f(m) * 1.015, f(m), v, 0.002, M);
      };
      if (s % 4 !== 1) bass(root + (s === 14 ? 7 : 0), 0.1, s % 4 === 0 ? 0.32 : 0.21);
      if (s === 0 || s === 6 || s === 8) kick(0.46);
      if (s === 4 || s === 12) snare(0.24);
      if (s % 2 === 0) hat(s % 4 === 2 ? 0.09 : 0.05);
      if (s === 4 || s === 12) ch.forEach((m, k) => this.pluck(m + 12, t + k * 0.01, 0.12, 0.65));
      if (bar % 4 === 3 && s > 7) this.o(t, 0.12, 'sine', 230 - (s - 8) * 14, 90, 0.2, 0.002, M);
      if (bar % 4 === 0 && s === 0) this.n(t, 0.9, 'highpass', 5200, 7000, 0.6, 0.085, 0.004, M);
      if (line) {
        twang(line - 12, 0.13);
        twang(line - 12, 0.08, spb, 0.24);
        this.o(t, 0.3, 'triangle', f(line), f(line), 0.045, 0.004, M);
      }
      if (sec === 1 && this.r.chance(s % 4 === 0 ? 0.7 : s % 2 === 0 ? 0.5 : 0.1))
        twang(this.r.chance(0.6) ? ch[(this.r.next() * ch.length) | 0] + 12 : S.scale[(this.r.next() * S.scale.length) | 0] - 12, 0.12);
    } else {
      // Stomp, stomp, clap: the school band is here
      if (s === 0 || s === 4 || s === 8 || s === 10) kick(0.6);
      if (s === 6 || s === 14) {
        this.n(t, 0.07, 'bandpass', 1500, 1100, 1, 0.36, 0.002, M);
        this.n(t + 0.014, 0.08, 'bandpass', 2200, 1500, 1, 0.2, 0.002, M);
      }
      if (bar % 4 === 3 && s > 9) snare(0.07 + (s - 9) * 0.018);
      if (s === 0 || s === 6 || s === 12) bass(root, 0.24, 0.34);
      if (s === 2 || s === 8 || s === 11)
        ch.forEach((m) => {
          this.o(t, 0.16, 'sawtooth', f(m), f(m), 0.035, 0.012, M);
          this.o(t, 0.16, 'square', f(m) * 1.003, f(m) * 1.003, 0.014, 0.012, M);
        });
      lead(12, [0.6, 0.45, 0.08], 'square', 0.042);
    }
    if (hot) {
      if (s % 2 === 0) this.n(t, 0.05, 'bandpass', 380 + (s % 4) * 60, 220, 2, 0.32, 0.002, M);
      if (s % 4 === 3) hat(0.08);
    }
  }
  /** Renders music plus timed effects to samples, for the timelapse film. */
  async film(secs: number, fx: { t: number; k: string; p: number }[]): Promise<AudioBuffer> {
    // In pieces, each with a run-up so that ringing notes carry over: one long render gets slower with every note in it.
    const rate = 44100,
      piece = 12,
      lead = 2.5,
      all = new AudioBuffer({ length: Math.ceil(secs * rate), numberOfChannels: 2, sampleRate: rate }),
      past: { next: number; beat: number }[] = [{ next: 0.05, beat: 0 }];
    for (let from = 0; from < secs; from += piece) {
      const zero = Math.max(0, from - lead),
        end = Math.min(secs, from + piece),
        c = new OfflineAudioContext(2, Math.ceil((end - zero) * rate), rate);
      this.start(c);
      this.vol = { music: 0.8, sfx: 0.5 };
      this.setVol();
      const st = past.find((q) => q.next >= zero) ?? past[past.length - 1];
      this.next = st.next - zero;
      this.beat = st.beat;
      while (this.next < end - zero) {
        this.band();
        const next = this.next + zero;
        if (next > past[past.length - 1].next + 1e-6) past.push({ next, beat: this.beat });
      }
      for (const e of fx) if (e.t >= zero && e.t < end) this.play(e.k as 'ok', e.p, e.t - zero);
      if (end > secs - 2.5) {
        this.out.gain.setValueAtTime(1, Math.max(0, secs - 2.5 - zero));
        this.out.gain.linearRampToValueAtTime(0, secs - 0.1 - zero);
      }
      const b = await c.startRendering(),
        skip = Math.round((from - zero) * rate);
      for (const ch of [0, 1]) all.copyToChannel(b.getChannelData(ch).subarray(skip), ch, Math.round(from * rate));
    }
    return all;
  }
}
