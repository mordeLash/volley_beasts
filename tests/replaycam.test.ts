import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { Replay } from '../src/replay.ts';
import { inTheWay, replayEye, type Shot } from '../src/replaycam.ts';

test('a body on the line of sight counts, one beside it does not', () => {
  const ball = { x: 2, y: 1.5, z: 0 },
    { pos } = replayEye(ball, 1, 0),
    mid = { x: (pos.x + ball.x) / 2, y: 0, z: (pos.z + ball.z) / 2 },
    at = (x: number): Shot[] => [{ ball, far: 0, bodies: [{ p: { ...mid, x: mid.x + x }, h: 1.9, r: 0.4 }] }];
  assert.ok(inTheWay(at(0), 1) >= 2);
  assert.ok(inTheWay(at(8), 1) === 0);
  assert.ok(inTheWay(at(0), -1) < inTheWay(at(0), 1));
});

test('replays are filmed from the clearer side', () => {
  let n = 0,
    old = 0,
    now = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const w = new World({
        chars: [
          ['capybara', 'platypus'],
          ['penguin', 'panda'],
        ],
        difficulty: 'pro',
        points: 11,
        seed,
      }),
      r = new Replay();
    let go = false,
      sp = false;
    while (w.phase !== 'over' && w.time < 500) {
      w.step();
      r.record(w, w.events);
      for (const e of w.events) {
        if (e.t === 'contact') sp = e.special;
        if (e.t === 'point') go = r.wants(w, e.why, sp);
      }
      w.events.length = 0;
      if (go && w.phase === 'point' && w.pt > 1.25) {
        go = false;
        if (!r.start(w, 1.55, 0.3)) continue;
        const s = r.side(),
          was = w.ball.p.x > 0 ? -1 : 1;
        assert.ok(Math.abs(s) === 1);
        const shots: Shot[] = [];
        while (r.playing && shots.length < 900) {
          r.step(1 / 60);
          const g = r.ghost!;
          shots.push({ ball: g.ball.p, far: 0, bodies: g.players.map((p) => ({ p: p.p, h: p.c.height, r: p.c.radius })) });
        }
        r.playing = false;
        n++;
        old += inTheWay(shots, was);
        now += inTheWay(shots, s);
      }
    }
  }
  assert.ok(n > 10, `${n} replays`);
  assert.ok(now < old * 0.8, `${now} against ${old}`);
});
