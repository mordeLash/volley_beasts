import { type V3, v3, copy, clamp } from '../core/math.ts';
import { G, BALL } from './constants.ts';
import { AIR, READ, flight, stepBall, makeBall, type Ball, type BallHit } from './ball.ts';

export interface Landing {
  x: number;
  z: number;
  t: number;
  netY: number;
  netZ: number;
  apex: number;
}

/** Flies a shot through clean air down to height y and reports where it comes down and how it crossed the net. */
export function fly(p0: V3, v0: V3, w0: V3, y: number = BALL.r): Landing {
  const p = copy(p0),
    v = copy(v0),
    w = copy(w0),
    h = 1 / 90;
  let netY = NaN,
    netZ = NaN,
    apex = p.y,
    t = 0;
  for (let i = 0; i < 540; i++) {
    const px = p.x,
      py = p.y,
      pz = p.z;
    flight(p, v, w, h);
    t += h;
    if (p.y > apex) apex = p.y;
    if (Number.isNaN(netY) && px * p.x <= 0 && px !== p.x) {
      const k = px / (px - p.x);
      netY = py + (p.y - py) * k;
      netZ = pz + (p.z - pz) * k;
    }
    if (p.y <= y && v.y < 0) {
      const k = clamp((py - y) / (py - p.y || 1), 0, 1);
      return { x: px + (p.x - px) * k, z: pz + (p.z - pz) * k, t: t - h * (1 - k), netY, netZ, apex };
    }
  }
  return { x: p.x, z: p.z, t, netY, netZ, apex };
}

/** Spin vector for topspin (forward roll) plus sidespin, for a shot heading along (dx, dz). */
export function spin(dx: number, dz: number, top: number, side = 0): V3 {
  const l = Math.hypot(dx, dz) || 1;
  return v3((dz / l) * top, side, (-dx / l) * top);
}

/** A lofted ball that peaks at apexY and comes down through target. */
/** Runs a solver as a player sees it: allowing for most of the wind, never all of it. */
function reading<T>(f: () => T): T {
  AIR.k = READ;
  try {
    return f();
  } finally {
    AIR.k = 1;
  }
}
export const solveArc = (p0: V3, target: V3, apexY: number, w: V3 = v3()): V3 => reading(() => arc(p0, target, apexY, w));
function arc(p0: V3, target: V3, apexY: number, w: V3): V3 {
  const top = Math.max(apexY, p0.y + 0.15, target.y + 0.15);
  let vy = Math.sqrt(2 * G * (top - p0.y));
  const t0 = vy / G + Math.sqrt((2 * (top - target.y)) / G);
  let vx = (target.x - p0.x) / t0,
    vz = (target.z - p0.z) / t0;
  for (let i = 0; i < 6; i++) {
    const l = fly(p0, v3(vx, vy, vz), w, target.y);
    vx += (target.x - l.x) / l.t;
    vz += (target.z - l.z) / l.t;
    vy *= Math.sqrt((top - p0.y) / Math.max(0.05, l.apex - p0.y));
  }
  return v3(vx, vy, vz);
}

/** A poke: the quickest flight to the target that still passes over the net at height clear. slow above 1 lets it hang. */
export const solvePoke = (p0: V3, target: V3, clear: number, slow = 1): V3 =>
  reading(() => {
    const at = (T: number): { v: V3; netY: number } => {
      let vx = (target.x - p0.x) / T,
        vz = (target.z - p0.z) / T,
        l: Landing;
      const vy = (target.y - p0.y) / T + (G * T) / 2;
      for (let i = 0; ; i++) {
        l = fly(p0, v3(vx, vy, vz), v3(), target.y);
        if (i === 3) break;
        vx += (target.x - l.x) / l.t;
        vz += (target.z - l.z) / l.t;
      }
      return { v: v3(vx, vy, vz), netY: l.netY };
    };
    let lo = 0.45,
      hi = 1.5;
    for (let i = 0; i < 9; i++) {
      const m = (lo + hi) / 2;
      if (at(m).netY >= clear) hi = m;
      else lo = m;
    }
    return at(hi * slow).v;
  });

export interface Drive {
  v: V3;
  w: V3;
  land: Landing;
  speed: number;
  clears: boolean;
}

/**
 * A driven ball (spike, serve, roll shot) at a chosen speed. Finds the angle that lands on target, and if that
 * line is under the tape, lifts it; if lifting sends it long, takes pace off. So a low or late contact really
 * does cost you power and angle, without any special rules.
 */
export const solveDrive = (
  p0: V3,
  target: V3,
  speed: number,
  top: number,
  side: number,
  clear: number,
  maxX = 7.7,
  minScale = 0.6,
): Drive => reading(() => drive(p0, target, speed, top, side, clear, maxX, minScale));
function drive(p0: V3, target: V3, speed: number, top: number, side: number, clear: number, maxX: number, minScale: number): Drive {
  let best: Drive | null = null;
  for (let sc = 1; sc >= minScale - 1e-6; sc -= 0.1) {
    const sp = speed * sc;
    let yaw = Math.atan2(target.z - p0.z, target.x - p0.x),
      drive: Drive | null = null;
    for (let k = 0; k < (side ? 4 : 1); k++) {
      const cx = Math.cos(yaw),
        cz = Math.sin(yaw),
        w = spin(cx, cz, top, side);
      const shoot = (a: number): V3 => v3(cx * Math.cos(a) * sp, Math.sin(a) * sp, cz * Math.cos(a) * sp);
      const D = Math.hypot(target.x - p0.x, target.z - p0.z);
      let lo = -1.45,
        hi = 0.75;
      for (let i = 0; i < 15; i++) {
        const m = (lo + hi) / 2,
          l = fly(p0, shoot(m), w);
        if (Math.hypot(l.x - p0.x, l.z - p0.z) < D) lo = m;
        else hi = m;
      }
      let a = (lo + hi) / 2,
        l = fly(p0, shoot(a), w);
      const crosses = p0.x * target.x < 0;
      if (crosses && !(l.netY >= clear)) {
        let q0 = a,
          q1 = 0.95;
        for (let i = 0; i < 14; i++) {
          const m = (q0 + q1) / 2;
          if (fly(p0, shoot(m), w).netY >= clear) q1 = m;
          else q0 = m;
        }
        a = q1;
        l = fly(p0, shoot(a), w);
      }
      drive = { v: shoot(a), w, land: l, speed: sp, clears: !crosses || l.netY >= clear - 1e-3 };
      if (side) yaw += Math.atan2(target.z - p0.z, target.x - p0.x) - Math.atan2(l.z - p0.z, l.x - p0.x);
    }
    const d = drive!;
    if (!best || (d.clears && (!best.clears || Math.abs(d.land.x) < Math.abs(best.land.x)))) best = d;
    if (d.clears && Math.abs(d.land.x) <= Math.max(maxX, Math.abs(target.x) + 0.05)) return d;
  }
  return best!;
}

export interface PathPoint {
  t: number;
  p: V3;
  v: V3;
}
/** Where the ball is going, bounces off the net included, up to its first touch of the sand. Float wobble is left out. */
export function predict(b: Ball, maxT = 5): PathPoint[] {
  const c: Ball = { ...makeBall(), p: copy(b.p), v: copy(b.v), w: copy(b.w), side: b.side, live: b.live };
  const out: PathPoint[] = [],
    hits: BallHit[] = [],
    h = 1 / 60;
  for (let t = 0; t < maxT; t += h) {
    out.push({ t, p: copy(c.p), v: copy(c.v) });
    stepBall(c, h, hits);
    const down = hits.find((q) => q.kind === 'ground');
    if (down) {
      const p = copy(c.p);
      p.x = down.side! * Math.abs(p.x);
      out.push({ t: t + h, p, v: copy(c.v) });
      break;
    }
    // Under the net it is over: the ball has to be saved before that, on the side it is leaving.
    const u = hits.find((q) => q.kind === 'under');
    if (u) {
      out.push({ t: t + h, p: { ...copy(c.p), x: -u.n.x * BALL.r }, v: copy(c.v) });
      break;
    }
    hits.length = 0;
  }
  return out;
}
