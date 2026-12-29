import { type Behind, toCourt } from '../core/math.ts';
import { type PInput, noInput } from '../sim/player.ts';

export type Device = { kind: 'kb'; set: 0 | 1 } | { kind: 'pad'; index: number };
export type Family = 'xbox' | 'ps' | 'switch' | 'kb1' | 'kb2';
export type Action = 'jump' | 'hit' | 'touch' | 'set' | 'dive' | 'special' | 'callL' | 'callR';
export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start' | 'alt';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | Action, string[]>;
export const ACTIONS: Action[] = ['jump', 'hit', 'touch', 'set', 'dive', 'special', 'callL', 'callR'];
const KEYS: KeyMap[] = [
  {
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    jump: ['Space'],
    hit: ['KeyJ'],
    touch: ['KeyK'],
    set: ['KeyL'],
    dive: ['ShiftLeft', 'KeyI'],
    special: ['KeyU', 'KeyE'],
    callL: ['KeyQ'],
    callR: ['KeyR'],
  },
  {
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    jump: ['Numpad0', 'ControlRight'],
    hit: ['Numpad1'],
    touch: ['Numpad2'],
    set: ['Numpad3'],
    dive: ['Numpad5', 'ShiftRight'],
    special: ['Numpad4', 'NumpadEnter'],
    callL: ['Numpad7'],
    callR: ['Numpad9'],
  },
];
const PAD: Record<Action, number[]> = { jump: [0], touch: [1], hit: [2], set: [3], dive: [5], special: [4], callL: [6], callR: [7] };
/** The live bindings: defaults until the player changes them. */
export const MAP = { pad: structuredClone(PAD), keys: structuredClone(KEYS) };
export type Binds = typeof MAP;
export function resetBinds(): void {
  MAP.pad = structuredClone(PAD);
  MAP.keys = structuredClone(KEYS);
}
/** Buttons saved before there were calls: the triggers now call, and what was on them moves to a free button. */
function addCalls(b: Binds): void {
  const give = <T>(m: Record<string, T[]>, l: T, r: T, spare: T[]): void => {
    if (m.callL && m.callR) return;
    m.callL = [l];
    m.callR = [r];
    for (const a of ACTIONS.slice(0, 6)) {
      const left = m[a].filter((c) => c !== l && c !== r),
        free = spare.find((c) => !Object.values(m).some((v) => v.includes(c)));
      m[a] = left.length || free === undefined ? left : [free];
    }
  };
  give(b.pad, 6, 7, [4, 5, 10, 11]);
  give(b.keys[0], 'KeyQ', 'KeyR', ['KeyF', 'KeyG', 'KeyH']);
  give(b.keys[1], 'Numpad7', 'Numpad9', ['Numpad6', 'Numpad8', 'NumpadAdd']);
}
export function loadBinds(b: Binds | null | undefined): void {
  const old = ACTIONS.slice(0, 6);
  if (b?.pad && b.keys?.length === 2 && [b.pad, ...b.keys].every((m) => old.every((a) => Array.isArray(m[a]) && m[a].length))) addCalls(b);
  if (b?.pad && ACTIONS.every((a) => Array.isArray(b.pad[a]) && b.pad[a].length) && b.keys?.length === 2) {
    MAP.pad = b.pad;
    MAP.keys = b.keys;
  }
}
const DEAD = 0.2;
type Btn = { pressed: boolean; value: number };
const off: Btn = { pressed: false, value: 0 };
/**
 * Browsers put known controllers in one standard order. Others arrive raw, mostly in the order old Windows pads use:
 * left, bottom, right, top face buttons, the D-pad as one eight-way axis, and the right stick on axes 2 and 5.
 */
export function standard(g: Gamepad): Gamepad {
  if (g.mapping === 'standard' || g.mapping === undefined || g.buttons.length < 4) return g;
  const at = (i: number): Btn => g.buttons[i] ?? off,
    buttons: Btn[] = [at(1), at(2), at(0), at(3), ...[4, 5, 6, 7, 8, 9, 10, 11].map(at)],
    hat = g.axes[9];
  // The hat reads -1 for up and climbs by 2/7 clockwise; at rest it sits outside -1 to 1, or at exactly 0 before it is first touched.
  const h = hat === undefined || Math.abs(hat) > 1.01 || hat === 0 ? -1 : Math.round((hat + 1) * 3.5),
    dir = (...k: number[]): Btn => (k.includes(h) ? { pressed: true, value: 1 } : off);
  buttons.push(
    hat === undefined ? at(12) : dir(7, 0, 1),
    hat === undefined ? at(13) : dir(3, 4, 5),
    hat === undefined ? at(14) : dir(5, 6, 7),
    hat === undefined ? at(15) : dir(1, 2, 3),
  );
  const axes = [g.axes[0] ?? 0, g.axes[1] ?? 0, g.axes[2] ?? 0, (g.axes.length > 5 ? g.axes[5] : g.axes[3]) ?? 0];
  return {
    index: g.index,
    id: g.id,
    connected: g.connected,
    mapping: g.mapping,
    timestamp: g.timestamp,
    buttons,
    axes,
    vibrationActuator: g.vibrationActuator,
  } as unknown as Gamepad;
}

export class Input {
  keys = new Set<string>();
  taps = new Set<string>();
  last: Device = { kind: 'kb', set: 0 };
  rumble = true;
  private navPrev = new Map<string, boolean>();
  private navRep = new Map<string, number>();
  private queue: { nav: Nav; dev: Device }[] = [];
  onPads: () => void = () => {};
  private wait: { dev: Device; a: Action; done: () => void } | null = null;
  private held = new Set<string>();
  /** Waits for the next button or key and gives it to this action; whoever had it gets the old one. */
  rebind(dev: Device, a: Action, done: () => void): void {
    this.wait = { dev, a, done };
    this.held.clear();
    for (const g of this.pads())
      g.buttons.forEach((b, i) => {
        if (b.pressed) this.held.add(g.index + '.' + i);
      });
  }
  get waiting(): Action | null {
    return this.wait?.a ?? null;
  }
  private give(code: number | string): void {
    const { dev, a, done } = this.wait!,
      m = (dev.kind === 'pad' ? MAP.pad : MAP.keys[dev.set]) as Record<string, (number | string)[]>,
      old = m[a][0];
    for (const k of Object.keys(m))
      if (k !== a && m[k].includes(code)) {
        m[k] = m[k].map((c) => (c === code ? old : c));
      }
    m[a] = [code];
    this.wait = null;
    this.queue = [];
    done();
  }

  constructor() {
    addEventListener('keydown', (e) => {
      if (/^(Arrow|Space|Tab|Numpad)/.test(e.code)) e.preventDefault();
      if (this.wait) {
        if (e.code === 'Escape') {
          const d = this.wait.done;
          this.wait = null;
          d();
        } else if (this.wait.dev.kind === 'kb' && !e.repeat && !/^(Arrow|Key[WASD]$|Enter$|Meta|Alt|F\d)/.test(e.code)) this.give(e.code);
        return;
      }
      if (!e.repeat) {
        this.keys.add(e.code);
        this.taps.add(e.code);
      }
      const n = this.keyNav(e.code);
      if (n) {
        const dev: Device = { kind: 'kb', set: e.code.startsWith('Arrow') || e.code.startsWith('Numpad') ? 1 : 0 };
        this.last = { kind: 'kb', set: 0 };
        this.queue.push({ nav: n, dev });
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    for (const n of ['gamepadconnected', 'gamepaddisconnected']) addEventListener(n, () => this.onPads());
  }
  private keyNav(c: string): Nav | null {
    switch (c) {
      case 'ArrowUp':
      case 'KeyW':
        return 'up';
      case 'ArrowDown':
      case 'KeyS':
        return 'down';
      case 'ArrowLeft':
      case 'KeyA':
        return 'left';
      case 'ArrowRight':
      case 'KeyD':
        return 'right';
      case 'Enter':
      case 'Space':
      case 'KeyJ':
      case 'Numpad0':
      case 'Numpad1':
      case 'NumpadEnter':
        return 'ok';
      case 'Escape':
        return 'start';
      case 'Backspace':
      case 'KeyK':
      case 'Numpad2':
        return 'back';
      case 'KeyL':
      case 'Numpad3':
        return 'alt';
      default:
        return null;
    }
  }
  pads(): Gamepad[] {
    return navigator.getGamepads ? [...navigator.getGamepads()].filter((g): g is Gamepad => !!g && g.connected).map(standard) : [];
  }
  family(d: Device): Family {
    if (d.kind === 'kb') return d.set ? 'kb2' : 'kb1';
    const id = (this.pads().find((g) => g.index === d.index)?.id ?? '').toLowerCase();
    return /045e|xbox|xinput/.test(id)
      ? 'xbox'
      : /054c|dualshock|dualsense|playstation|wireless controller/.test(id)
        ? 'ps'
        : /057e|nintendo|switch|joy-con/.test(id)
          ? 'switch'
          : 'xbox';
  }

  /** Called once per frame before reading; collects menu presses from controllers, with key-repeat on directions. */
  poll(now: number): void {
    if (this.wait) {
      for (const g of this.pads())
        for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]) {
          const k = g.index + '.' + i,
            on = !!g.buttons[i]?.pressed || (g.buttons[i]?.value ?? 0) > 0.5;
          if (!on) this.held.delete(k);
          else if (!this.held.has(k) && this.wait?.dev.kind === 'pad') {
            for (const n of ['ok', 'back', 'alt', 'start']) this.navPrev.set(g.index + n, true);
            this.give(i);
            return;
          }
        }
      return;
    }
    for (const g of this.pads()) {
      const b = (i: number): boolean => !!g.buttons[i]?.pressed,
        x = g.axes[0] ?? 0,
        y = g.axes[1] ?? 0;
      const st: Record<Nav, boolean> = {
        up: b(12) || y < -0.6,
        down: b(13) || y > 0.6,
        left: b(14) || x < -0.6,
        right: b(15) || x > 0.6,
        ok: b(0),
        back: b(1),
        alt: b(3),
        start: b(9),
      };
      for (const n of Object.keys(st) as Nav[]) {
        const k = g.index + n,
          was = this.navPrev.get(k) ?? false,
          dir = n === 'up' || n === 'down' || n === 'left' || n === 'right';
        if (st[n] && (!was || (dir && now > (this.navRep.get(k) ?? 0)))) {
          this.queue.push({ nav: n, dev: { kind: 'pad', index: g.index } });
          this.navRep.set(k, now + (was ? 0.12 : 0.38));
        }
        if (st[n]) this.last = { kind: 'pad', index: g.index };
        this.navPrev.set(k, st[n]);
      }
    }
  }
  takeNav(): { nav: Nav; dev: Device }[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }
  endFrame(): void {
    this.taps.clear();
  }

  /** What a player presses. The sticks are turned to match a camera behind the court, so up is always up the screen. */
  read(d: Device, behind: Behind = 0): PInput {
    const o = this.raw(d);
    if (behind) {
      ({ x: o.mx, z: o.mz } = toCourt(o.mx, o.mz, behind));
      ({ x: o.ax, z: o.az } = toCourt(o.ax, o.az, behind));
    }
    return o;
  }
  private raw(d: Device): PInput {
    const o = noInput();
    if (d.kind === 'kb') {
      const m = MAP.keys[d.set],
        on = (a: string[]): boolean => a.some((k) => this.keys.has(k) || this.taps.has(k));
      o.mx = +on(m.right) - +on(m.left);
      o.mz = +on(m.down) - +on(m.up);
      const l = Math.hypot(o.mx, o.mz);
      if (l > 1) {
        o.mx /= l;
        o.mz /= l;
      }
      for (const a of ACTIONS) o[a] = on(m[a]);
      return o;
    }
    const g = this.pads().find((q) => q.index === d.index);
    if (!g) return o;
    const b = (i: number): boolean => (g.buttons[i]?.value ?? 0) > 0.35 || !!g.buttons[i]?.pressed;
    const stick = (x: number, y: number): [number, number] => {
      const l = Math.hypot(x, y);
      if (l < DEAD) return [0, 0];
      const k = Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l;
      return [x * k, y * k];
    };
    o.twin = true;
    [o.mx, o.mz] = stick(g.axes[0] ?? 0, g.axes[1] ?? 0);
    [o.ax, o.az] = stick(g.axes[2] ?? 0, g.axes[3] ?? 0);
    if (b(14)) o.mx = -1;
    if (b(15)) o.mx = 1;
    if (b(12)) o.mz = -1;
    if (b(13)) o.mz = 1;
    for (const a of ACTIONS) o[a] = MAP.pad[a].some(b);
    return o;
  }
  shake(d: Device, strong: number, weak: number, ms: number): void {
    if (!this.rumble || d.kind !== 'pad') return;
    const g = this.pads().find((q) => q.index === d.index) as
      (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | undefined;
    g?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })
      ?.catch(() => {});
  }
}
