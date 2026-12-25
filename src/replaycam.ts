import type { V3 } from './core/math.ts';

const TAN = Math.tan(((31 / 2) * Math.PI) / 180),
  dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Where the replay camera stands and looks for a ball at b. Side is 1 or -1 along the court; far goes from 0 (close) to 1 (wide). */
export function replayEye(b: V3, side: number, far: number, wide = 1): { pos: V3; at: V3 } {
  return {
    at: { x: b.x * (0.75 - 0.3 * far), y: 1.1 + b.y * (0.42 - 0.24 * far), z: b.z * (0.5 - 0.3 * far) },
    pos: {
      x: b.x * (0.55 - 0.25 * far) + side * (4.6 + 0.8 * far),
      y: 1.25 + b.y * 0.12 + 1.1 * far,
      z: b.z * 0.3 + (8.4 + 4.2 * far) * wide,
    },
  };
}

export interface Shot {
  ball: V3;
  far: number;
  bodies: { p: V3; h: number; r: number }[];
}

/** How much gets in the way from one side: frames with a body in front of the ball count double, frames with a body filling half the picture once. */
export function inTheWay(shots: Shot[], side: number): number {
  let cost = 0;
  for (const s of shots) {
    const { pos, at } = replayEye(s.ball, side, s.far),
      d = { x: at.x - pos.x, y: at.y - pos.y, z: at.z - pos.z },
      L = Math.hypot(d.x, d.y, d.z),
      fw = { x: d.x / L, y: d.y / L, z: d.z / L },
      f = Math.hypot(fw.x, fw.z),
      right = { x: -fw.z / f, y: 0, z: fw.x / f };
    const b = { x: s.ball.x - pos.x, y: s.ball.y - pos.y, z: s.ball.z - pos.z },
      bz = dot(b, fw);
    let hidden = false,
      big = false;
    for (const q of s.bodies) {
      const c = { x: q.p.x - pos.x, y: q.p.y + q.h / 2 - pos.y, z: q.p.z - pos.z },
        z = dot(c, fw);
      if (z < 0.3) continue;
      if (q.h / 2 / z / TAN > 0.5 && Math.abs(dot(c, right)) / z / TAN / 1.78 < 0.8) big = true;
      if (z < bz) {
        const u = z / bz,
          y = pos.y + b.y * u;
        if (Math.hypot(b.x * u - c.x, b.z * u - c.z) < q.r + 0.05 && y > q.p.y && y < q.p.y + q.h) hidden = true;
      }
    }
    cost += (hidden ? 2 : 0) + (big ? 1 : 0);
  }
  return cost;
}
