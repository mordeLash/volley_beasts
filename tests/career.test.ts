import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { addMatch, favourite, newCareer } from '../src/career.ts';

test('the career adds up finished matches of real players only', () => {
  const play = (humans: number[], seed: number): World => {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      humans,
      points: 5,
      seed,
    });
    while (w.phase !== 'over' && w.time < 900) {
      w.step([w.ai.think(w.players[0], 1 / 120)]);
      w.events.length = 0;
    }
    return w;
  };
  const a = play([0, -1, -1, -1], 2),
    b = play([0, -1, -1, -1], 3);
  let c = addMatch(undefined, a);
  c = addMatch(c, b);
  assert.equal(c.played, 2);
  assert.equal(c.won, +(a.winner === 0) + +(b.winner === 0));
  assert.equal(c.points, a.setScores[0][0] + b.setScores[0][0]);
  assert.equal(c.kills, a.players[0].stats.kills + b.players[0].stats.kills);
  assert.equal(c.rally, Math.max(a.longest, b.longest));
  assert.equal(favourite(c), 'capybara');
  assert.ok(c.top > 8 && c.top < 32, `hardest hit ${c.top} m/s`);
  assert.equal(c.top, Math.max(a.players[0].stats.top, b.players[0].stats.top));
  assert.deepEqual(addMatch(newCareer(), play([-1, -1, -1, -1], 2)), newCareer(), 'watching the computer play counts for nothing');
  assert.equal(addMatch({ played: 'x', kills: -4 } as never, a).played, 1, 'damaged saves are ignored');
});
