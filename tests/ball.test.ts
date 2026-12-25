import { test } from 'node:test';
import assert from 'node:assert/strict';
import { v3, len, type V3 } from '../src/core/math.ts';
import { COURT, BALL, DT } from '../src/sim/constants.ts';
import { AIR, makeBall, stepBall, type BallHit, type Plate } from '../src/sim/ball.ts';
import { solveArc, solveDrive, fly, predict } from '../src/sim/ballistics.ts';
import { Player } from '../src/sim/player.ts';
import { CHARS } from '../src/sim/characters.ts';

function run(p: V3, v: V3, w = v3(), plates: Plate[] = [], maxT = 4) {
  const b = makeBall();
  b.p = { ...p };
  b.v = { ...v };
  b.w = { ...w };
  b.side = Math.sign(p.x);
  const hits: BallHit[] = [];
  for (let t = 0; t < maxT; t += DT) {
    stepBall(b, DT, hits, plates);
    if (hits.some((h) => h.kind === 'ground')) break;
  }
  return { b, hits, land: hits.find((h) => h.kind === 'ground')?.p };
}
/** A blocker's palm on the right side of the net, facing left. */
const palm = (z: number): Plate => ({
  c: v3(0.05, 2.75, z),
  n: v3(-0.94, -0.34, 0),
  u: v3(0, 0, 1),
  t: v3(-0.34, 0.94, 0),
  hu: 0.17,
  ht: 0.17,
  v: v3(-1, 0, 0),
  e: 0.45,
  mu: 0.4,
  tag: 1,
});

test('an arc peaks and lands where it was aimed', () => {
  const p = v3(-5, 0.8, 2),
    v = solveArc(p, v3(-1.2, 2.2, -1), 5),
    l = fly(p, v, v3(), 2.2);
  assert.ok(Math.abs(l.x + 1.2) < 0.05 && Math.abs(l.z + 1) < 0.05 && Math.abs(l.apex - 5) < 0.08, JSON.stringify(l));
});
test('a high spike clears the tape and lands in; the live ball follows the solver', () => {
  const p = v3(-0.9, 3.1, 0),
    d = solveDrive(p, v3(5.5, 0, 2), 20, 25, 0, COURT.netH + 0.22);
  assert.ok(d.clears);
  const r = run(p, d.v, d.w);
  assert.ok(Math.abs(r.land!.x - 5.5) < 0.35 && Math.abs(r.land!.z - 2) < 0.25, JSON.stringify(r.land));
});
test('a low contact costs pace or depth', () => {
  const hi = solveDrive(v3(-1, 3.1, 0), v3(4, 0, 0), 20, 25, 0, 2.54),
    lo = solveDrive(v3(-1, 2.45, 0), v3(4, 0, 0), 20, 25, 0, 2.54);
  assert.ok(lo.speed < hi.speed || lo.land.x > hi.land.x + 0.8);
});
test('topspin dips and sidespin curves', () => {
  const p = v3(-8, 3, 0),
    v = v3(18, 2, 0);
  assert.ok(fly(p, v, v3(0, 0, -45)).x < fly(p, v, v3()).x - 1.5);
  assert.ok(Math.abs(fly(p, v, v3(0, 40, 0)).z) > 0.8);
});
test('the net catches a hard ball softly and drops it on the same side', () => {
  const r = run(v3(-3, 2, 0), v3(20, 0.5, 0));
  assert.ok(r.hits.some((h) => h.kind === 'net'));
  assert.ok(r.land!.x < 0 && r.land!.x > -2.5, JSON.stringify(r.land));
});
test('a tape hit can fall on either side depending on height', () => {
  const sides = new Set<number>();
  for (let y = 2.2; y < 2.6; y += 0.02) {
    const r = run(v3(-2, y, 0), v3(9, 1.0, 0));
    if (r.hits.some((h) => h.kind === 'tape')) sides.add(Math.sign(r.land!.x));
  }
  assert.deepEqual([...sides].sort(), [-1, 1]);
});
test('block: a centred hit is stuffed back, an outside rim hit flies wide out of court', () => {
  const p = v3(-1, 3.0, 0),
    spike = (z: number) => {
      const d = v3(1.05, -0.25, z);
      const l = len(d);
      return v3((d.x / l) * 20, (d.y / l) * 20, (d.z / l) * 20);
    };
  const stuffed = run(p, spike(0), v3(), [palm(0)]);
  assert.ok(stuffed.land!.x < 0, 'stuffed ball should land on the hitter side ' + JSON.stringify(stuffed.land));
  let wide = false,
    through = false;
  for (let z = 0.17; z < 0.36; z += 0.01) {
    const r = run(v3(-1, 3.0, z), spike(0), v3(), [palm(0)]);
    const e = r.hits.find((h) => h.kind === 'plate');
    if (!e) through = true;
    else if (Math.abs(r.land!.z) > COURT.halfW) {
      wide = true;
      assert.ok(e.edge! > 0.1);
    }
  }
  assert.ok(wide, 'some rim contacts should go out sideways (tool)');
  assert.ok(through, 'a ball outside the hand should pass');
});
test('no tunnelling: even a 40 m/s ball meets the net', () => {
  for (let y = 1.4; y < 2.3; y += 0.05) assert.ok(run(v3(-6, y + 0.15, 0), v3(40, 0, 0)).land!.x < 0.0, 'y=' + y);
});
test('prediction matches the real flight', () => {
  const b = makeBall();
  b.p = v3(-5, 1, 1);
  b.v = solveArc(b.p, v3(4, 0.15, -2), 5);
  const path = predict(b),
    end = path[path.length - 1].p;
  assert.ok(Math.abs(end.x - 4) < 0.2 && Math.abs(end.z + 2) < 0.2 && BALL.r > 0);
});

test('a wooden floor bounces the ball, sand kills it', () => {
  const top = (floor: number): number => {
    const b = makeBall();
    b.p = v3(3, 3, 0);
    b.v = v3();
    b.side = 1;
    b.floor = floor;
    let hit = false,
      hi = 0;
    for (let i = 0; i < 360; i++) {
      const h: BallHit[] = [];
      stepBall(b, 1 / 120, h);
      if (h.length) {
        if (hit) break;
        hit = true;
      }
      if (hit) hi = Math.max(hi, b.p.y);
    }
    return hi;
  };
  assert.ok(top(0.72) > 1.1, 'wood');
  assert.ok(top(0.35) < 0.6, 'sand');
});

test('block: the palm sends the ball back down, bending fingertips loop it up behind the block', () => {
  const p = new Player(2, 1, 0, CHARS.panda);
  p.state = 'air';
  p.p = v3(0.6, 0.75, 0);
  p.push = 0;
  p.lean = 0;
  const { plates } = p.blockShape(),
    q = plates[0],
    shot = (up: number): { v: V3; hit: boolean } => {
      const b = makeBall();
      b.p = v3(q.c.x - 0.5, q.c.y + up + 0.1, q.c.z);
      b.v = v3(18, -4, 0);
      let hit = false;
      for (let i = 0; i < 24 && !hit; i++) {
        const h: BallHit[] = [];
        stepBall(b, 1 / 240, h, plates);
        hit = h.some((x) => x.kind === 'plate');
      }
      return { v: b.v, hit };
    };
  const palm = shot(0),
    tip = shot(q.ht * 0.95);
  assert.ok(palm.hit && tip.hit);
  assert.ok(palm.v.x < -3 && palm.v.y < 0, 'palm ' + JSON.stringify(palm.v));
  assert.ok(tip.v.y > 3 && tip.v.x > 0 && tip.v.x < 14, 'fingertips ' + JSON.stringify(tip.v));
});

test('wind: a high set drifts far more than a hard spike, and calm air changes nothing', () => {
  const drift = (z: number, shot: () => { p: V3; v: V3; w: V3 }): number => {
    AIR.z = z;
    const s = shot(),
      l = fly(s.p, s.v, s.w);
    AIR.z = 0;
    return l.z;
  };
  const set = (): { p: V3; v: V3; w: V3 } => {
      const p = v3(-5, 1.2, 0);
      return { p, v: solveArc(p, v3(-1.2, 0.15, 0), 6.5), w: v3() };
    },
    spike = (): { p: V3; v: V3; w: V3 } => {
      const p = v3(-1, 3.1, 0),
        d = solveDrive(p, v3(6, 0.15, 0), 19, 28, 0, 2.6);
      return { p, v: d.v, w: d.w };
    };
  assert.ok(Math.abs(drift(0, set)) < 0.05);
  const a = drift(7, set),
    b = drift(7, spike);
  assert.ok(a > 0.35 && a < 2, 'set ' + a);
  assert.ok(b > 0 && b < a * 0.6, 'spike ' + b);
  assert.equal(AIR.k, 1);
});
