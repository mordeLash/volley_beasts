import { type V3, v3, copy, clamp } from '../core/math.ts';
import { COURT, G, BALL } from './constants.ts';

/**
 * Ball physics. Gravity, quadratic drag, Magnus lift from spin and a "knuckle" force for float serves,
 * then collisions with the sand, a springy net, the tape, antennas, posts and any plates or capsules
 * (hands, arms, bodies) that the world passes in. All forces are per unit mass.
 */
export interface Ball {
  p: V3;
  v: V3;
  w: V3;
  /** Strength (m/s^2) of the float wobble, and the phase that makes each float serve different. */
  float: number;
  phase: number;
  /** Seconds since the last hit; drives the wobble. */
  age: number;
  /**
   * Which side of the net the ball is on: -1 or +1. Above the tape its middle decides. A ball sunk into the net, or passing
   * below it, stays on its old side until all of it is across, as in the rules.
   */
  side: number;
  live: boolean;
  /** Bounciness of the ground: sand kills the ball, a wooden floor does not. */
  floor: number;
}
export type HitKind = 'net' | 'tape' | 'antenna' | 'post' | 'ground' | 'plate' | 'capsule' | 'under';
export interface BallHit {
  kind: HitKind;
  p: V3;
  n: V3;
  speed: number;
  tag?: number;
  edge?: number;
  /** Ground: which side of the net it came down on. */
  side?: number;
}

/** An oriented rectangle: a blocker's palm. The rounded ball meeting its rim is what makes tool shots work. */
/** An open hand. `give` is how far, in radians, the fingertips bend back: zero is a stiff board. */
export interface Plate {
  c: V3;
  n: V3;
  u: V3;
  t: V3;
  hu: number;
  ht: number;
  v: V3;
  e: number;
  mu: number;
  tag: number;
  give?: number;
}
export interface Capsule {
  a: V3;
  b: V3;
  r: number;
  v: V3;
  e: number;
  mu: number;
  tag: number;
}

export const makeBall = (): Ball => ({ p: v3(0, 3, 0), v: v3(), w: v3(), float: 0, phase: 0, age: 0, side: -1, live: true, floor: 0.35 });

/** Moving air. `k` is the share of it being counted: players aim with only part of the wind in mind, so floaty balls drift. */
export const AIR = { x: 0, z: 0, k: 1 };
export const READ = 0.55;
/** Free flight only. The shot solver and the real ball share this, so aimed shots land where they were aimed. */
export function flight(p: V3, v: V3, w: V3, dt: number): void {
  const rx = v.x - AIR.x * AIR.k,
    rz = v.z - AIR.z * AIR.k,
    s = Math.hypot(rx, v.y, rz),
    d = BALL.drag * s,
    m = BALL.magnus;
  const ax = -d * rx + m * (w.y * v.z - w.z * v.y);
  const ay = -d * v.y + m * (w.z * v.x - w.x * v.z) - G;
  const az = -d * rz + m * (w.x * v.y - w.y * v.x);
  p.x += v.x * dt + 0.5 * ax * dt * dt;
  p.y += v.y * dt + 0.5 * ay * dt * dt;
  p.z += v.z * dt + 0.5 * az * dt * dt;
  v.x += ax * dt;
  v.y += ay * dt;
  v.z += az * dt;
  const k = 1 - BALL.spinDecay * dt;
  w.x *= k;
  w.y *= k;
  w.z *= k;
}

/** Impulse contact with friction, so spin turns into bounce direction and the other way round. */
export function bounce(b: Ball, n: V3, e: number, mu: number, sv?: V3): number {
  const R = BALL.r,
    { v, w } = b;
  const rx = v.x - (sv?.x ?? 0),
    ry = v.y - (sv?.y ?? 0),
    rz = v.z - (sv?.z ?? 0);
  const vn = rx * n.x + ry * n.y + rz * n.z;
  if (vn >= 0) return 0;
  const jn = -(1 + e) * vn;
  // Velocity of the ball surface at the contact point: r + w x (-R n)
  const cx = rx - vn * n.x - R * (w.y * n.z - w.z * n.y);
  const cy = ry - vn * n.y - R * (w.z * n.x - w.x * n.z);
  const cz = rz - vn * n.z - R * (w.x * n.y - w.y * n.x);
  const ct = Math.hypot(cx, cy, cz);
  v.x += n.x * jn;
  v.y += n.y * jn;
  v.z += n.z * jn;
  if (ct > 1e-6) {
    const jt = Math.min(mu * jn, ct * 0.4),
      tx = cx / ct,
      ty = cy / ct,
      tz = cz / ct;
    v.x -= tx * jt;
    v.y -= ty * jt;
    v.z -= tz * jt;
    const q = (1.5 * jt) / R;
    w.x += q * (n.y * tz - n.z * ty);
    w.y += q * (n.z * tx - n.x * tz);
    w.z += q * (n.x * ty - n.y * tx);
  }
  return -vn;
}

/** Sphere against a point: pushes the ball out and bounces it. Returns impact speed, or 0 for no contact. */
function hitPoint(b: Ball, q: V3, r: number, e: number, mu: number, sv: V3 | undefined, out: V3, t?: V3, bend = 0): number {
  let dx = b.p.x - q.x,
    dy = b.p.y - q.y,
    dz = b.p.z - q.z;
  const d = Math.hypot(dx, dy, dz),
    min = BALL.r + r;
  if (d >= min) return 0;
  if (d < 1e-6) {
    dx = -b.v.x;
    dy = -b.v.y;
    dz = -b.v.z;
  }
  const l = Math.hypot(dx, dy, dz) || 1;
  out.x = dx / l;
  out.y = dy / l;
  out.z = dz / l;
  b.p.x = q.x + out.x * min;
  b.p.y = q.y + out.y * min;
  b.p.z = q.z + out.z * min;
  if (t && bend > 0) {
    const c = Math.cos(bend),
      s = Math.sin(bend);
    out.x = out.x * c + t.x * s;
    out.y = out.y * c + t.y * s;
    out.z = out.z * c + t.z * s;
    const m = Math.hypot(out.x, out.y, out.z) || 1;
    out.x /= m;
    out.y /= m;
    out.z /= m;
  }
  return bounce(b, out, e, mu, sv);
}
const segClosest = (a: V3, c: V3, p: V3): V3 => {
  const x = c.x - a.x,
    y = c.y - a.y,
    z = c.z - a.z,
    l = x * x + y * y + z * z || 1;
  const t = clamp(((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / l, 0, 1);
  return { x: a.x + x * t, y: a.y + y * t, z: a.z + z * t };
};

export function stepBall(b: Ball, dt: number, hits: BallHit[], plates: Plate[] = [], caps: Capsule[] = []): void {
  const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
  const n = clamp(Math.ceil((speed * dt) / 0.03), 1, 12),
    h = dt / n;
  for (let i = 0; i < n; i++) sub(b, h, hits, plates, caps);
}

function sub(b: Ball, h: number, hits: BallHit[], plates: Plate[], caps: Capsule[]): void {
  const { p, v } = b,
    R = BALL.r,
    nrm = v3();
  b.age += h;
  if (b.float > 0) {
    // Knuckling: slow, uneven sideways and vertical pushes that fade once the ball slows down.
    const s = Math.hypot(v.x, v.z),
      g = b.float * clamp((s - 5) / 6, 0, 1) * clamp(b.age * 3, 0, 1),
      t = b.age,
      f = b.phase;
    const nz = Math.sin(t * 5.1 + f) + 0.6 * Math.sin(t * 8.7 + f * 2.3),
      ny = Math.sin(t * 6.3 + f * 1.7);
    const l = s || 1;
    v.x += (-v.z / l) * nz * g * h;
    v.z += (v.x / l) * nz * g * h;
    v.y += ny * g * 0.55 * h;
  }
  flight(p, v, b.w, h);

  // Sand
  if (p.y < R) {
    p.y = R;
    const s = bounce(b, v3(0, 1, 0), b.floor, b.floor > 0.5 ? 0.35 : 0.75);
    if (s > 0.25) hits.push({ kind: 'ground', p: v3(p.x, 0, p.z), n: v3(0, 1, 0), speed: s, side: b.side });
    const k = Math.exp((b.floor > 0.5 ? -0.5 : -2.4) * h);
    v.x *= k;
    v.z *= k;
    b.w.x *= k;
    b.w.y *= k;
    b.w.z *= k;
    if (Math.abs(v.y) < 0.35) v.y = 0;
  }

  // Net: a sheet of springs. The ball sinks in, loses its speed and drops or trickles out.
  const inZ = Math.abs(p.z) < COURT.postZ;
  const beside = p.y < COURT.netH && p.y > COURT.netBottom - R * 0.5 && inZ;
  if (!beside) {
    const below = inZ && p.y < COURT.netH;
    if (b.side * p.x < (below ? -R : -1e-4)) {
      b.side = -b.side;
      if (below) hits.push({ kind: 'under', p: copy(p), n: v3(b.side, 0, 0), speed: Math.abs(v.x) });
    }
  } else {
    const pen = R - b.side * p.x;
    if (pen > 0) {
      const out = b.side * v.x;
      if (out < -1.2 && pen < 0.08) hits.push({ kind: 'net', p: v3(0, p.y, p.z), n: v3(b.side, 0, 0), speed: -out });
      const a = Math.max(0, 900 * pen - 42 * out);
      v.x += b.side * a * h;
      const k = Math.exp(-5 * h);
      v.y *= v.y > 0 ? Math.exp(-9 * h) : k;
      v.z *= k;
    }
  }
  if (inZ && Math.abs(p.x) < 0.6) {
    const q = v3(0, COURT.netH, p.z),
      s = hitPoint(b, q, COURT.tapeR, 0.5, 0.35, undefined, nrm);
    if (s > 0.3) hits.push({ kind: 'tape', p: q, n: copy(nrm), speed: s });
    for (const sz of [-1, 1]) {
      const az = sz * COURT.antennaZ;
      if (Math.abs(p.z - az) < 0.5 && p.y > COURT.netBottom && p.y < COURT.antennaTop + R) {
        const a = v3(0, clamp(p.y, COURT.netBottom, COURT.antennaTop), az);
        const sa = hitPoint(b, a, COURT.antennaR, 0.4, 0.2, undefined, nrm);
        if (sa > 0) hits.push({ kind: 'antenna', p: a, n: copy(nrm), speed: sa });
      }
    }
  }
  if (Math.abs(p.x) < 0.6 && Math.abs(Math.abs(p.z) - COURT.postZ) < 0.6) {
    const a = v3(0, clamp(p.y, 0, COURT.netH + 0.1), Math.sign(p.z) * COURT.postZ);
    const s = hitPoint(b, a, COURT.postR, 0.6, 0.2, undefined, nrm);
    if (s > 0.2) hits.push({ kind: 'post', p: a, n: copy(nrm), speed: s });
  }

  for (const q of plates) {
    const dx = p.x - q.c.x,
      dy = p.y - q.c.y,
      dz = p.z - q.c.z;
    if (dx * dx + dy * dy + dz * dz > 0.6) continue;
    const du = dx * q.u.x + dy * q.u.y + dz * q.u.z,
      dv = dx * q.t.x + dy * q.t.y + dz * q.t.z;
    const cu = clamp(du, -q.hu, q.hu),
      cv = clamp(dv, -q.ht, q.ht);
    const a = v3(q.c.x + q.u.x * cu + q.t.x * cv, q.c.y + q.u.y * cu + q.t.y * cv, q.c.z + q.u.z * cu + q.t.z * cv);
    // The palm is firm. Fingers give: the higher up the hand, the more the ball is slowed and lifted over instead of sent back.
    const f = q.give ? clamp((cv / q.ht - 0.5) / 0.5, 0, 1) : 0,
      s = hitPoint(b, a, 0.02, q.e * (1 - f * 0.75), q.mu, q.v, nrm, q.t, f * (q.give ?? 0));
    // edge = how far the bounce direction is from the palm's own facing: 0 is a clean stuff, 1 is a pure rim touch.
    if (s > 0)
      hits.push({
        kind: 'plate',
        p: a,
        n: copy(nrm),
        speed: s,
        tag: q.tag,
        edge: 1 - Math.abs(nrm.x * q.n.x + nrm.y * q.n.y + nrm.z * q.n.z),
      });
  }
  for (const c of caps) {
    const a = segClosest(c.a, c.b, p),
      s = hitPoint(b, a, c.r, c.e, c.mu, c.v, nrm);
    if (s > 0) hits.push({ kind: 'capsule', p: a, n: copy(nrm), speed: s, tag: c.tag });
  }
}
