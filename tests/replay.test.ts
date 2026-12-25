import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { World } from '../src/sim/world.ts';
import { Replay } from '../src/replay.ts';

test('the play of the match is the best rally, plays to its end and is gone after a reset', () => {
  const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['penguin', 'panda'],
      ],
      difficulty: 'pro',
      points: 7,
      seed: 12,
    }),
    r = new Replay();
  let due = 0,
    why = '',
    top = 0,
    kept = 0,
    special = false;
  while (w.phase !== 'over' && w.time < 500) {
    w.step();
    r.record(w, w.events);
    for (const e of w.events) {
      if (e.t === 'contact') special = e.special;
      if (e.t === 'point') {
        due = 54;
        why = e.why;
      }
    }
    w.events.length = 0;
    if (due && !--due) {
      const had = r.best?.score ?? 0;
      r.keep(w, why, special, 0.45);
      const now = r.best?.score ?? 0;
      assert.ok(now >= had);
      if (now > had) kept++;
      top = Math.max(top, now);
    }
  }
  assert.ok(kept > 0 && r.best!.score === top);
  assert.ok(r.startBest(w));
  let n = 0,
    last = -1,
    contacts = 0;
  assert.ok(r.leading);
  while (r.playing && n++ < 3000) {
    const s = r.step(1 / 60),
      g = r.ghost!;
    assert.ok(s.a >= 0 && s.a <= 1 && g.time >= last && g.players.length === 4 && Number.isFinite(g.ball.p.x));
    last = g.time;
    contacts += s.events.filter((e) => e.t === 'contact').length;
  }
  assert.ok(n > 120 && n < 900, `${n} frames`);
  assert.ok(contacts >= 2);
  assert.ok(!r.leading);
  r.reset();
  assert.equal(r.best, null);
  assert.equal(r.startBest(w), false);
});

test('a replay has everything that drawing it needs', () => {
  const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      seed: 4,
    }),
    r = new Replay();
  while (!(w.phase === 'point' && w.pt > 1.2) && w.time < 120) {
    w.step();
    r.record(w, w.events);
    w.events.length = 0;
  }
  assert.ok(r.start(w, 1.5, 0.3));
  r.step(1 / 60);
  const real = w as unknown as Record<string, unknown>,
    ghost = r.ghost as unknown as Record<string, unknown>,
    missing = new Set<string>();
  for (const f of ['view', 'rig'])
    for (const [, k] of readFileSync(`src/render/${f}.ts`, 'utf8').matchAll(/\bw\.([a-zA-Z]+)/g))
      if (Object.hasOwn(w, k) && real[k] !== null && real[k] !== undefined && ghost[k] === undefined) missing.add(k);
  assert.deepEqual([...missing], []);
});
