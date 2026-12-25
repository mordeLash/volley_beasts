// Why do attacks score? Usage: node tools/kills.ts [difficulty] [matches]
import { World } from '../src/sim/world.ts';
import { distXZ } from '../src/core/math.ts';
const [d = 'hard', n = '6'] = process.argv.slice(2),
  S: any = { spikes: 0, blocked: 0, dug: 0, killUntouched: 0, killShank: 0, t: 0, startD: 0, endD: 0, dived: 0, back: 0 };
const sp: Record<string, number[]> = {};
for (let m = 0; m < +n; m++) {
  const w = new World({
    chars: [
      ['capybara', 'platypus'],
      ['penguin', 'panda'],
    ],
    difficulty: d as any,
    points: 11,
    seed: 77 + m,
  });
  let a: any = null;
  while (w.phase !== 'over' && w.time < 1500) {
    w.step();
    for (const e of w.events) {
      if (e.t === 'contact') {
        if (a && w.players[e.player].team !== a.team) {
          S.dug++;
          a = null;
        }
        if (['spike', 'roll', 'tip'].includes(e.kind)) {
          S.spikes++;
          const p = w.players[e.player],
            c = w.players[w.chaser[1 - p.team]];
          a = { team: p.team, t: w.time, d: distXZ(c.p, w.land), fly: w.landT - w.time, k: e.kind };
          (sp[p.c.id] ??= []).push(e.speed);
          S.t += a.fly;
        }
      }
      if (e.t === 'block') {
        if (a) S.blocked++;
        a = null;
      }
      if (e.t === 'point') {
        if (a && ['kill', 'tip', 'dump'].includes(e.why)) {
          const c = w.players[w.chaser[1 - a.team]];
          S.killUntouched++;
          S.startD += a.d;
          S.endD += distXZ(c.p, e.p);
          if (c.state === 'dive' || c.state === 'getup') S.dived++;
          if (Math.abs(e.p.x) > 5) S.back++;
        } else if (e.why === 'kill') S.killShank++;
        a = null;
      }
    }
    w.events.length = 0;
  }
}
const k = S.killUntouched;
console.log(
  d,
  { ...S, t: +(S.t / S.spikes).toFixed(2), startD: +(S.startD / k).toFixed(2), endD: +(S.endD / k).toFixed(2) },
  Object.entries(sp)
    .map(([c, v]) => c + ' ' + (v.reduce((x, y) => x + y, 0) / v.length).toFixed(1))
    .join(' '),
);
