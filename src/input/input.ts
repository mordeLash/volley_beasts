import { type PInput, noInput } from '../sim/player.ts';

export type Device = { kind: 'kb'; set: 0 | 1 } | { kind: 'pad'; index: number };
export type Family = 'xbox' | 'ps' | 'switch' | 'kb1' | 'kb2';
export type Action = 'jump' | 'hit' | 'touch' | 'set' | 'dive' | 'special';
export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start' | 'alt';

const KEYS: Record<'up' | 'down' | 'left' | 'right' | Action, string[]>[] = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['Space'], hit: ['KeyJ'], touch: ['KeyK'], set: ['KeyL'], dive: ['ShiftLeft', 'KeyI'], special: ['KeyU', 'KeyE'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['Numpad0', 'ControlRight'], hit: ['Numpad1'], touch: ['Numpad2'], set: ['Numpad3'], dive: ['Numpad5', 'ShiftRight'], special: ['Numpad4', 'NumpadEnter'] },
];
const PAD: Record<Action, number[]> = { jump: [0], touch: [1], hit: [2], set: [3], dive: [5, 7], special: [4, 6] };
const DEAD = 0.2;

export class Input {
  keys = new Set<string>(); taps = new Set<string>();
  last: Device = { kind: 'kb', set: 0 };
  rumble = true;
  private navPrev = new Map<string, boolean>(); private navRep = new Map<string, number>();
  private queue: { nav: Nav; dev: Device }[] = [];
  onPads: () => void = () => {};

  constructor() {
    addEventListener('keydown', (e) => {
      if (/^(Arrow|Space|Tab|Numpad)/.test(e.code)) e.preventDefault();
      if (!e.repeat) { this.keys.add(e.code); this.taps.add(e.code); }
      const n = this.keyNav(e.code); if (n) { const dev: Device = { kind: 'kb', set: e.code.startsWith('Arrow') || e.code.startsWith('Numpad') ? 1 : 0 }; this.last = { kind: 'kb', set: 0 }; this.queue.push({ nav: n, dev }); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    for (const n of ['gamepadconnected', 'gamepaddisconnected']) addEventListener(n, () => this.onPads());
  }
  private keyNav(c: string): Nav | null {
    switch (c) {
      case 'ArrowUp': case 'KeyW': return 'up'; case 'ArrowDown': case 'KeyS': return 'down';
      case 'ArrowLeft': case 'KeyA': return 'left'; case 'ArrowRight': case 'KeyD': return 'right';
      case 'Enter': case 'Space': case 'KeyJ': case 'Numpad0': case 'Numpad1': case 'NumpadEnter': return 'ok';
      case 'Escape': return 'start'; case 'Backspace': case 'KeyK': case 'Numpad2': return 'back'; case 'KeyL': case 'Numpad3': return 'alt';
      default: return null;
    }
  }
  pads(): Gamepad[] { return navigator.getGamepads ? [...navigator.getGamepads()].filter((g): g is Gamepad => !!g && g.connected) : []; }
  family(d: Device): Family {
    if (d.kind === 'kb') return d.set ? 'kb2' : 'kb1';
    const id = (this.pads().find((g) => g.index === d.index)?.id ?? '').toLowerCase();
    return /054c|dualshock|dualsense|playstation|wireless controller/.test(id) ? 'ps' : /057e|nintendo|switch|joy-con/.test(id) ? 'switch' : 'xbox';
  }

  /** Called once per frame before reading; collects menu presses from controllers, with key-repeat on directions. */
  poll(now: number): void {
    for (const g of this.pads()) {
      const b = (i: number): boolean => !!g.buttons[i]?.pressed, x = g.axes[0] ?? 0, y = g.axes[1] ?? 0;
      const st: Record<Nav, boolean> = { up: b(12) || y < -0.6, down: b(13) || y > 0.6, left: b(14) || x < -0.6, right: b(15) || x > 0.6, ok: b(0), back: b(1), alt: b(3), start: b(9) };
      for (const n of Object.keys(st) as Nav[]) {
        const k = g.index + n, was = this.navPrev.get(k) ?? false, dir = n === 'up' || n === 'down' || n === 'left' || n === 'right';
        if (st[n] && (!was || (dir && now > (this.navRep.get(k) ?? 0)))) {
          this.queue.push({ nav: n, dev: { kind: 'pad', index: g.index } }); this.navRep.set(k, now + (was ? 0.12 : 0.38));
        }
        if (st[n]) this.last = { kind: 'pad', index: g.index };
        this.navPrev.set(k, st[n]);
      }
    }
  }
  takeNav(): { nav: Nav; dev: Device }[] { const q = this.queue; this.queue = []; return q; }
  endFrame(): void { this.taps.clear(); }

  read(d: Device): PInput {
    const o = noInput();
    if (d.kind === 'kb') {
      const m = KEYS[d.set], on = (a: string[]): boolean => a.some((k) => this.keys.has(k) || this.taps.has(k));
      o.mx = +on(m.right) - +on(m.left); o.mz = +on(m.down) - +on(m.up);
      const l = Math.hypot(o.mx, o.mz); if (l > 1) { o.mx /= l; o.mz /= l; }
      for (const a of Object.keys(PAD) as Action[]) o[a] = on(m[a]);
      return o;
    }
    const g = this.pads().find((q) => q.index === d.index); if (!g) return o;
    const b = (i: number): boolean => (g.buttons[i]?.value ?? 0) > 0.35 || !!g.buttons[i]?.pressed;
    const stick = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y); if (l < DEAD) return [0, 0]; const k = Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l; return [x * k, y * k]; };
    [o.mx, o.mz] = stick(g.axes[0] ?? 0, g.axes[1] ?? 0); [o.ax, o.az] = stick(g.axes[2] ?? 0, g.axes[3] ?? 0);
    if (b(14)) o.mx = -1; if (b(15)) o.mx = 1; if (b(12)) o.mz = -1; if (b(13)) o.mz = 1;
    for (const a of Object.keys(PAD) as Action[]) o[a] = PAD[a].some(b);
    return o;
  }
  shake(d: Device, strong: number, weak: number, ms: number): void {
    if (!this.rumble || d.kind !== 'pad') return;
    const g = this.pads().find((q) => q.index === d.index) as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | undefined;
    g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {});
  }
}
