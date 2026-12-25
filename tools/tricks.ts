// Can a player win by doing only one thing all match? Plays whole matches with each trick. Usage: node tools/tricks.ts [matches] [part of a trick's name]
import { World } from '../src/sim/world.ts';
import { spikeY } from '../src/sim/player.ts';
type B = Record<string, unknown>;
const N = +(process.argv[2] ?? 24);
const S: Record<string, (w: World, b: B, h: World['players'][0]) => void> = {
  'plays normally': () => {},
  'dumps on two, always': (_w, b) => {
    b.dump = true;
    b.fake = false;
    b.quick = false;
  },
  'fakes and sets, always': (_w, b) => {
    b.fake = true;
    b.dump = false;
  },
  'only tips': (w, b, h) => shot(w, b, h, 'touch', 0, 0.7),
  'only rolls deep': (w, b, h) => shot(w, b, h, 'dive', 0.7, 0.8),
  'only line smashes': (w, b, h) => shot(w, b, h, 'hit', 0.6, 0.88),
  'only cuts': (w, b, h) => shot(w, b, h, 'hit', -0.6, 0.88),
  'mix: four corners and tips': (w, b, h) => {
    const v = [
      [0.6, 0.88],
      [0.6, -0.88],
      [-0.6, 0.88],
      [-0.6, -0.88],
      [0, 0.6],
    ][(w.contactId * 7 + (w.score[0] + w.score[1]) * 3) % 5];
    shot(w, b, h, v[0] ? 'hit' : 'touch', v[0], v[1]);
  },
  'mix: follows the calls': (w, b, h) => {
    if (w.phase !== 'rally' || w.toPlay !== h.team || cid === w.contactId || w.touches !== 2) return;
    const q = w.ai.when(h, spikeY(h.c));
    if (q && q.t < 0.55) {
      cid = w.contactId;
      b.shot = w.ai.read(h, q.p, q.t);
    }
  },
  'only corner jump serves': (_w, b) => {
    if (b.serveAt) {
      b.serveKind = 'jump';
      b.sz = 0.85;
      b.sx = 0.6;
    }
  },
  'only sky balls': (_w, b) => {
    if (b.serveAt) b.serveKind = 'under';
  },
  'only jump floats': (_w, b) => {
    if (b.serveAt) {
      b.serveKind = 'jumpfloat';
      b.sz = 0.8;
    }
  },
};
let cid = -1;
function shot(w: World, b: B, h: World['players'][0], k: string, x: number, z: number): void {
  if (w.phase !== 'rally' || w.toPlay !== h.team || cid === w.contactId) return;
  const q = w.ai.when(h, spikeY(h.c));
  if (q && q.t < 0.4) {
    cid = w.contactId;
    b.shot = { b: k, x: x * -h.side, z: z * Math.sign(q.p.z || 1) };
  }
}
for (const [name, f] of Object.entries(S)) {
  if (process.argv[3] && !name.includes(process.argv[3])) continue;
  const row: string[] = [];
  for (const d of ['normal', 'hard']) {
    let win = 0,
      us = 0,
      them = 0;
    for (let s = 1; s <= N; s++) {
      cid = -1;
      const w = new World({
        chars: [
          ['capybara', 'platypus'],
          ['penguin', 'panda'],
        ],
        humans: [0, -1, -1, -1],
        difficulty: d,
        assist: true,
        points: 11,
        seed: s,
      } as never);
      while (w.phase !== 'over' && w.time < 700) {
        const h = w.players[0],
          b = (w.ai as never as { brains: B[] }).brains[0];
        f(w, b, h);
        const a = w.ai.think(h, 1 / 120);
        f(w, b, h);
        w.step([a]);
        w.events.length = 0;
      }
      if (w.winner === 0) win++;
      us += w.setScores[0]?.[0] ?? w.score[0];
      them += w.setScores[0]?.[1] ?? w.score[1];
    }
    row.push(`${d} ${win}/${N} (${(us / N).toFixed(1)}-${(them / N).toFixed(1)})`);
  }
  console.log(name.padEnd(26), row.join('   '));
}
