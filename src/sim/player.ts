import { type V3, v3, clamp, damp } from '../core/math.ts';
import { COURT } from './constants.ts';
import type { CharDef } from './characters.ts';
import type { Plate, Capsule } from './ball.ts';

export interface PInput {
  mx: number;
  mz: number; // move stick, screen directions
  ax: number;
  az: number; // where the stick aims while the aim button is held; on a real controller this starts out as the right stick, for photo mode
  /** A controller: the stick moves, and aims only while the aim button is held. Without it (keyboards, the computer) moving aims too. */
  twin: boolean;
  jump: boolean;
  hit: boolean;
  touch: boolean;
  set: boolean;
  dive: boolean;
  special: boolean;
  /** At the net: send your partner left, right, or with both to the middle. Anywhere else the left one is the aim button. */
  callL: boolean;
  callR: boolean;
}
export const noInput = (): PInput => ({
  mx: 0,
  mz: 0,
  ax: 0,
  az: 0,
  twin: false,
  jump: false,
  hit: false,
  touch: false,
  set: false,
  dive: false,
  special: false,
  callL: false,
  callR: false,
});

/** How long an aim stays after the aim button is let go, so you can aim first and then run or jump to the ball. */
const AIM_KEEP = 1.6;
/** A stick springing back passes through every smaller aim; this long at a smaller one means it. */
const AIM_EASE = 0.1;

/** 'load' is a person winding up a block: knees bent for as long as the jump button is held. */
export type PState = 'ground' | 'load' | 'crouch' | 'air' | 'land' | 'dive' | 'getup' | 'serve' | 'stun';
export type Intent = 'bump' | 'set' | 'stand' | 'spike' | 'roll' | 'tip' | 'jumpset' | 'block' | 'dig';
export type ServeKind = 'under' | 'float' | 'jumpfloat' | 'jump';

export const PG = 12; // player gravity: a little stronger than real, for a crisp jump
export const CROUCH = 0.07;
export const jumpV = (c: CharDef): number => Math.sqrt(2 * PG * c.jump);
export const tUp = (c: CharDef): number => jumpV(c) / PG;
/** Height of the hand when it meets the ball near the top of a jump. */
export const spikeY = (c: CharDef): number => c.reach + c.jump * 0.94;

export class Player {
  id: number;
  team: 0 | 1;
  slot: 0 | 1;
  c: CharDef;
  /** -1 for the left team, +1 for the right team. */
  side: number;
  human = -1;
  p: V3 = v3();
  prev: V3 = v3();
  v: V3 = v3();
  yaw = 0; // facing: 0 looks along +x
  state: PState = 'ground';
  st = 0;
  intent: Intent | null = null;
  it = 0;
  lastCost = 9;
  armedSpecial = false;
  /** Last completed arm action, for animation. */
  swing: Intent | 'serve' | 'toss' | 'overhand' | null = null;
  swingT = 9;
  lean = 0;
  push = 0; // block: hands sideways / over the net
  handsDown = false;
  hype = 0;
  cool = 0; // no ball contact while > 0
  inp: PInput = noInput();
  old: PInput = noInput();
  /** The last aim of the stick, how long ago it was let go, and how long it has been eased off. */
  held = { x: 0, z: 0, age: 9, ease: 0 };
  serve: { kind: ServeKind; t: number; tc: number; x0: number; x1: number; jumped: boolean; done: boolean } | null = null;
  serveTries = 0;
  diveDir: V3 = v3(1, 0, 0);
  diveLen = 2;
  /** Showing off after a point: 1 flex, 2 dance, 3 bow, 4 spin. */
  emote = 0;
  emoteT = 9;
  mood = 0; // after a point: 1 happy, -1 sad
  stats = { kills: 0, aces: 0, blocks: 0, digs: 0, errors: 0, touches: 0, /** Hardest spike or serve, in metres a second. */ top: 0 };

  constructor(id: number, team: 0 | 1, slot: 0 | 1, c: CharDef) {
    this.id = id;
    this.team = team;
    this.slot = slot;
    this.c = c;
    this.side = team === 0 ? -1 : 1;
    this.yaw = team === 0 ? 0 : Math.PI;
  }
  get airborne(): boolean {
    return this.state === 'air';
  }
  /** Pushing against a rival over the tape, and how hard (0..1). */
  joust = false;
  effort = 0;
  pressed(k: 'jump' | 'hit' | 'touch' | 'set' | 'dive' | 'special' | 'callL' | 'callR'): boolean {
    return this.inp[k] && !this.old[k];
  }
  /** With the aim button held the stick aims and the feet get no orders; without it the stick only moves. */
  splitStick(aims: boolean): void {
    const i = this.inp;
    i.ax = aims ? i.mx : 0;
    i.az = aims ? i.mz : 0;
    if (aims) i.mx = i.mz = 0;
  }
  /** Remembers an aim for a moment after it is let go. */
  trackAim(dt: number): void {
    const { twin, ax, az } = this.inp,
      h = this.held,
      m = Math.hypot(ax, az);
    if (!twin || m <= 0.3) {
      h.age += dt;
      h.ease = 0;
      return;
    }
    const smaller = h.age < AIM_KEEP && m < Math.hypot(h.x, h.z) - 0.05;
    h.ease = smaller ? h.ease + dt : 0;
    h.age = 0;
    if (!smaller || h.ease > AIM_EASE) {
      h.x = ax;
      h.z = az;
    }
  }
  /** The stick is aiming, or was a moment ago. */
  get aiming(): boolean {
    return this.inp.twin && this.held.age < AIM_KEEP;
  }
  dropAim(): void {
    this.held = { x: 0, z: 0, age: 9, ease: 0 };
  }
  aim(): { x: number; z: number } {
    const i = this.inp,
      from = this.aiming ? this.held : { x: 0, z: 0 };
    let x = i.twin ? from.x : i.mx,
      z = i.twin ? from.z : i.mz;
    const l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    // Square the circle, so a corner of the stick is a corner of the court.
    const k = Math.max(Math.abs(x), Math.abs(z));
    if (k > 0.01) {
      const s = Math.min(1, Math.hypot(x, z)) / k;
      x = clamp(x * s, -1, 1);
      z = clamp(z * s, -1, 1);
    }
    return { x, z };
  }
  /** A block's hands follow the stick, whether or not the aim button is held. */
  hands(): { x: number; z: number } {
    const i = this.inp,
      second = i.twin && Math.hypot(i.ax, i.az) > 0.3;
    return second ? { x: i.ax, z: i.az } : { x: i.mx, z: i.mz };
  }
  go(s: PState): void {
    this.state = s;
    this.st = 0;
  }
  arm(k: Intent, special: boolean): void {
    this.intent = k;
    this.it = 0;
    this.lastCost = 9;
    this.armedSpecial = special;
  }
  disarm(): void {
    this.intent = null;
  }
  turn(target: number, dt: number, rate = 14): void {
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * damp(rate, dt);
  }
  blocking(): boolean {
    return this.state === 'air' && this.intent === 'block' && !this.handsDown && this.st > 0.06 && this.v.y > -3.6;
  }

  /** The two palms and forearms of a block, as real colliders. */
  blockShape(): { plates: Plate[]; caps: Capsule[] } {
    const s = this.side,
      k = 0.79 + this.c.block * 0.3,
      plates: Plate[] = [],
      caps: Capsule[] = [];
    const y = this.p.y + this.c.reach - 0.02,
      tilt = 0.4 + this.push * 0.2,
      nx = -s * Math.cos(tilt),
      ny = -Math.sin(tilt);
    // Hands reach over the tape only once they are above it.
    const over = clamp((y - 0.15 - COURT.netH) / 0.2, 0, 1),
      x = s * (0.24 - over * (0.2 + this.push * 0.16));
    const v = v3(this.v.x - s * (1.1 + this.push * 1.3) * over, this.v.y * 0.4, this.v.z);
    for (const h of [-1, 1]) {
      const z = this.p.z + this.lean * 0.34 + h * 0.215 * k,
        c = v3(x, y, z);
      plates.push({
        c,
        n: v3(nx, ny, 0),
        u: v3(0, 0, 1),
        t: v3(-ny * Math.sign(nx), Math.abs(nx), 0),
        hu: 0.15 * k,
        ht: 0.16 * k,
        v,
        e: 0.42,
        mu: 0.35,
        tag: this.id,
        give: 1.15,
      });
      caps.push({
        a: v3(this.p.x, this.p.y + this.c.height * 0.72, this.p.z + h * this.c.radius * 0.8),
        b: v3(x + s * 0.05, y - 0.2, z),
        r: 0.07,
        v,
        e: 0.35,
        mu: 0.4,
        tag: this.id,
      });
    }
    return { plates, caps };
  }
}
