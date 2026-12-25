// Plays Sandcastles with a computer hitter: node tools/castles.ts [runs]. Shows what a steady player scores.
import { World } from '../src/sim/world.ts';
import { CHAR_IDS } from '../src/sim/characters.ts';
const runs = +(process.argv[2] ?? 12);
for (const id of CHAR_IDS) {
  const out: number[][] = [];
  for (let s = 1; s <= runs; s++) {
    const w = new World({
        chars: [
          [id, id === 'platypus' ? 'penguin' : 'platypus'],
          ['panda', 'penguin'],
        ],
        humans: [-1, -1, -1, -1],
        difficulty: 'hard',
        drill: 'castles',
        seed: s,
      }),
      g = w.siege!;
    for (let i = 0; i < 120 * 200 && !g.done; i++) {
      w.step([]);
      w.events.length = 0;
    }
    out.push([g.score, g.balls, g.razed, g.wave, w.time, g.done ? 0 : 1]);
  }
  const avg = (k: number): string => (out.reduce((n, o) => n + o[k], 0) / runs).toFixed(1);
  console.log(
    id.padEnd(9),
    `score ${avg(0)} (${Math.min(...out.map((o) => o[0]))} to ${Math.max(...out.map((o) => o[0]))}), balls ${avg(1)}, castles ${avg(2)}, beaches ${avg(3)}, ${avg(4)} s, unfinished ${out.reduce((n, o) => n + o[5], 0)}`,
  );
}
