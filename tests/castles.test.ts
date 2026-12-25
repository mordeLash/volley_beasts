import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';

const game = (seed: number): World =>
  new World({
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ],
    humans: [-1, -1, -1, -1],
    difficulty: 'hard',
    drill: 'castles',
    seed,
  });

test('Sandcastles: arrow keys alone can reach every castle', () => {
  const dirs = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [x, z]));
  for (let seed = 1; seed <= 6; seed++)
    for (let i = 0; i < 5; i++) {
      const got = dirs.some(([x, z]) => {
        const w = game(seed),
          g = w.siege!,
          c = { ...g.list[i], r: 0.38, h: 0.56 };
        g.list = [c];
        (w.ai as unknown as { choose: () => object }).choose = () => ({ b: 'hit', x, z });
        for (let k = 0; k < 1200 && g.balls < 2; k++) {
          w.step([]);
          if (g.razed) return true;
        }
        return false;
      });
      assert.ok(got, `seed ${seed}, castle ${i} cannot be hit`);
    }
});
test('Sandcastles: the clock ends the game, once, and the last ball may land', () => {
  const w = game(3),
    g = w.siege!;
  let over = 0,
    pts = 0;
  for (let k = 0; k < 120 * 200; k++) {
    w.step([]);
    for (const e of w.events) {
      if (e.t === 'siege') {
        over++;
        assert.equal(e.score, g.score);
        assert.notEqual(w.phase, 'rally');
      }
      if (e.t === 'crash') pts += e.pts;
    }
    w.events.length = 0;
  }
  assert.equal(over, 1);
  assert.equal(pts, g.score);
  assert.ok(g.score > 0);
  assert.equal(g.clock, 0);
  assert.deepEqual(w.score, [0, 0]);
});
test('Sandcastles: a miss ends the streak, a run of hits multiplies', () => {
  const w = game(1),
    g = w.siege!;
  g.balls = 1;
  const ball = (hit: number): void => {
    (g as unknown as { hit: number }).hit = hit;
    g.next();
  };
  for (const m of [1, 2, 2, 3, 3, 4, 4, 4]) {
    ball(1);
    assert.equal(g.mult, m);
  }
  ball(0);
  assert.equal(g.mult, 1);
});

test('Sandcastles for two: the second player gets the pass, and the pair can score', () => {
  let hits = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const w = new World({ ...game(seed).cfg, humans: [0, 1, -1, -1], seed }),
      touched = [0, 0];
    while (w.siege!.clock > 0 && w.time < 200) {
      w.step([w.ai.think(w.players[0], 1 / 120), w.ai.think(w.players[1], 1 / 120)]);
      for (const e of w.events) if (e.t === 'contact') touched[e.player]++;
      w.events.length = 0;
    }
    assert.ok(touched[1] >= 8, `the setter touched ${touched[1]} balls`);
    assert.ok(touched[0] >= 5, `the hitter touched ${touched[0]} balls`);
    hits += w.siege!.razed;
  }
  assert.ok(hits > 12, `${hits} castles in four games`);
  console.log(hits, 'castles in four games for two');
});
