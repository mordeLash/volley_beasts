// Plays AI matches without graphics, to balance the game and catch broken rallies.
// Usage: node tools/simulate.ts [difficulty] [matches] [seed]
import { World, type PointWhy } from '../src/sim/world.ts';
import type { Difficulty } from '../src/sim/ai.ts';
import type { CharId } from '../src/sim/characters.ts';
const [diff = 'normal', n = '6', seed = '1'] = process.argv.slice(2);
const pairs: [CharId, CharId][] = [
  ['capybara', 'platypus'],
  ['penguin', 'panda'],
  ['capybara', 'panda'],
  ['penguin', 'platypus'],
  ['capybara', 'penguin'],
  ['panda', 'platypus'],
];
const why: Partial<Record<PointWhy, number>> = {},
  kinds: Record<string, number> = {},
  grades: Record<string, number> = {},
  wins: Record<string, number[]> = {};
let points = 0,
  touches = 0,
  longest = 0,
  secs = 0,
  stuck = 0,
  blocks = 0,
  serveErr = 0;
for (let m = 0; m < +n; m++) {
  const a = pairs[m % 6],
    b = pairs[(m + 1 + (((m / 6) | 0) % 5)) % 6];
  const w = new World({ chars: [a, b], difficulty: diff as Difficulty, points: 11, seed: +seed * 1000 + m });
  let rally = 0,
    dead = 0;
  while (w.phase !== 'over' && w.time < 1500) {
    w.step();
    dead = w.phase === 'rally' ? dead + 1 : 0;
    if (dead === 120 * 60) {
      stuck++;
      break;
    }
    for (const e of w.events) {
      if (e.t === 'contact') {
        rally++;
        kinds[e.serve ?? e.kind] = (kinds[e.serve ?? e.kind] ?? 0) + 1;
        grades[e.grade] = (grades[e.grade] ?? 0) + 1;
      }
      if (e.t === 'block') {
        blocks++;
        rally++;
      }
      if (e.t === 'point') {
        points++;
        why[e.why] = (why[e.why] ?? 0) + 1;
        if (rally <= 1 && e.why !== 'ace') serveErr++;
        touches += rally;
        longest = Math.max(longest, rally);
        rally = 0;
      }
    }
    w.events.length = 0;
  }
  secs += w.time;
  for (const [t, pr] of [
    [0, a],
    [1, b],
  ] as const)
    for (const c of pr) (wins[c] ??= [0, 0])[w.winner === t ? 0 : 1]++;
}
const pct = (o: Record<string, number>): string => {
  const s = Object.values(o).reduce((x, y) => x + y, 0);
  return Object.entries(o)
    .sort((x, y) => y[1] - x[1])
    .map(([k, v]) => `${k} ${((v / s) * 100).toFixed(0)}%`)
    .join('  ');
};
console.log(
  `${diff}: ${points} points, ${(touches / points).toFixed(1)} touches/rally, longest ${longest}, ${(secs / +n / 60).toFixed(1)} min/match, blocks/pt ${(blocks / points).toFixed(2)}, serve errors ${((serveErr / points) * 100).toFixed(0)}%, stuck ${stuck}`,
);
console.log(' ends:', pct(why));
console.log(' moves:', pct(kinds));
console.log(' grades:', pct(grades));
console.log(
  ' wins:',
  Object.entries(wins)
    .map(([k, v]) => `${k} ${v[0]}-${v[1]}`)
    .join('  '),
);
