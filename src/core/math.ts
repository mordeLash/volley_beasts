export interface V3 {
  x: number;
  y: number;
  z: number;
}
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const set = (o: V3, x: number, y: number, z: number): V3 => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const distXZ = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** The Behind camera looks over the shoulders of the team on `side` (-1 or 1); 0 is the usual view from the side. */
export type Behind = -1 | 0 | 1;
/** A push on the stick (x right, z down the screen) as a direction on the court. */
export const toCourt = (x: number, z: number, s: Behind): { x: number; z: number } => (s ? { x: s * z, z: -s * x } : { x, z });
/** A direction on the court as it looks on the screen (x right, z down). */
export const toScreen = (x: number, z: number, s: Behind): { x: number; z: number } => (s ? { x: -s * z, z: s * x } : { x, z });
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (x: number): number => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach factor. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
export const approach = (cur: number, target: number, step: number): number =>
  cur < target ? Math.min(cur + step, target) : Math.max(cur - step, target);

/** Small seeded generator (mulberry32), so a match can be replayed exactly. */
export class Rng {
  s: number;
  constructor(seed = 1) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  /** Roughly normal, sd = 1, limited to about +-2.4 so there are no absurd misses. */
  gauss(): number {
    return clamp((this.next() + this.next() + this.next() + this.next() - 2) * 1.73, -2.4, 2.4);
  }
}
