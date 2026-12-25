import { v3 } from '../core/math.ts';
import { BALL } from './constants.ts';
import type { World } from './world.ts';

/** One sandcastle: where it stands, how wide and tall it is, and what it is worth. */
export interface Castle {
  x: number;
  z: number;
  r: number;
  h: number;
  worth: number;
  down: boolean;
}
const SIZES = { big: { r: 0.72, h: 1.05, worth: 1 }, mid: { r: 0.54, h: 0.8, worth: 2 }, small: { r: 0.38, h: 0.56, worth: 3 } };
type Size = keyof typeof SIZES;
/** Castles only stand where a full push of the stick lands a ball, so arrow keys can reach every one. */
const SPOTS = [2.55, 5.3, 7.25].flatMap((x) => [-3.5, 0, 3.5].map((z): [number, number] => [x, z]));

/** Sandcastles: a minute on the clock, a set every few seconds, and a beach to flatten. */
export class Siege {
  list: Castle[] = [];
  score = 0;
  wave = 0;
  clock = 60;
  /** Balls in a row that brought something down. */ streak = 0;
  balls = 0;
  razed = 0;
  done = false;
  private hit = 0;
  private w: World;
  constructor(w: World) {
    this.w = w;
    this.build();
  }
  /** What each castle counts for right now: every second good ball in a row adds one, up to four times. */
  get mult(): number {
    return 1 + Math.min(3, this.streak >> 1);
  }
  private build(): void {
    this.wave++;
    const n = this.wave,
      r = this.w.rng,
      side = -this.w.me().side,
      kinds: Size[] =
        n === 1
          ? ['big', 'big', 'mid', 'mid', 'small']
          : n === 2
            ? ['big', 'mid', 'mid', 'small', 'small']
            : ['mid', 'mid', 'mid', 'small', 'small', 'small'];
    this.list = [];
    const spots = [...SPOTS];
    for (const k of kinds) {
      const [x, z] = spots.splice(Math.floor(r.next() * spots.length), 1)[0];
      this.list.push({ x: side * (x + r.range(-0.2, 0.2)), z: z + r.range(-0.18, 0.18), ...SIZES[k], down: false });
    }
  }
  /** Called as each ball is set: settles the streak from the last one, and rebuilds a flat beach. */
  next(): void {
    if (this.balls++) this.streak = this.hit ? this.streak + 1 : 0;
    this.hit = 0;
    if (this.list.every((c) => c.down)) {
      this.build();
      this.clock += 8;
      this.w.emit({ t: 'wave', n: this.wave });
    }
  }
  step(dt: number): void {
    const w = this.w,
      b = w.ball;
    if (this.done || !this.balls) return;
    this.clock = Math.max(0, this.clock - dt);
    if (b.live && (w.phase === 'rally' || w.phase === 'point'))
      for (const c of this.list) {
        if (c.down || b.p.y - BALL.r > c.h || Math.hypot(b.p.x - c.x, b.p.z - c.z) > c.r + BALL.r * 0.6) continue;
        // Sand gives way: the ball loses some speed and carries on, so a flat one can take two.
        c.down = true;
        this.hit++;
        this.razed++;
        const pts = c.worth * this.mult;
        this.score += pts;
        b.v.x *= 0.8;
        b.v.z *= 0.8;
        w.emit({ t: 'crash', p: v3(c.x, c.h * 0.5, c.z), pts, size: c.r });
      }
    // The last ball always gets to land.
    if (this.clock <= 0 && w.phase !== 'rally' && (w.phase !== 'point' || w.pt > 0.7)) {
      this.done = true;
      w.emit({ t: 'siege', score: this.score });
    }
  }
}
