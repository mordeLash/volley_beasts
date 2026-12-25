// How hard is the game for a person? An imperfect player (slow to react, sloppy timing, sees half the options) teams up
// with the usual AI partner and plays every difficulty. Usage: node tools/human.ts [matches] [newcomer|casual|skilled] [difficulty]
import { World } from '../src/sim/world.ts';
import { AI, type Difficulty, type Level } from '../src/sim/ai.ts';
import { CHAR_IDS } from '../src/sim/characters.ts';
import { noInput, type PInput } from '../src/sim/player.ts';
const [n = '8', who = '', only = ''] = process.argv.slice(2);
/** Button presses a second in a joust. */
const MASH = [3.5, 5, 7.5];
const MODELS: Record<string, Level> = {
  newcomer: { react: 0.42, jit: 0.105, iq: 0.15, block: 0.2, pace: 0.85, dump: 0.02 },
  casual: { react: 0.3, jit: 0.07, iq: 0.4, block: 0.4, pace: 0.93, dump: 0.05 },
  skilled: { react: 0.2, jit: 0.035, iq: 0.85, block: 0.8, pace: 1, dump: 0.12 },
};
for (const [name, lv] of Object.entries(MODELS)) {
  if (who && who !== name) continue;
  for (const d of ['easy', 'normal', 'hard', 'pro'] as Difficulty[]) {
    if (only && only !== d) continue;
    let won = 0,
      pf = 0,
      pa = 0,
      touch = 0,
      kills = 0,
      err = 0,
      rally = 0,
      pts = 0,
      secs = 0,
      mine = 0;
    for (let m = 0; m < +n; m++) {
      const ids = [...CHAR_IDS.slice(m % 4), ...CHAR_IDS.slice(0, m % 4)];
      if (m & 4) [ids[1], ids[2]] = [ids[2], ids[1]];
      const w = new World({
          chars: [
            [ids[0], ids[1]],
            [ids[2], ids[3]],
          ],
          humans: [0, -1, -1, -1],
          difficulty: d,
          points: 11,
          seed: 900 + m,
          assist: true,
        }),
        me = w.players[0],
        brain = new AI(w, 'normal', lv),
        q: PInput[] = Array.from({ length: 3 }, noInput);
      while (w.phase !== 'over' && w.time < 1500) {
        const want = brain.think(me, 1 / 120);
        if (me.joust) want.hit = (w.time * MASH[lv === MODELS.newcomer ? 0 : lv === MODELS.casual ? 1 : 2]) % 1 < 0.5;
        q.push(want);
        w.step([q.shift()!]);
        for (const e of w.events) {
          if (e.t === 'contact') {
            rally++;
            if (e.player === 0) touch++;
          }
          if (e.t === 'point') {
            pts++;
            if (e.team === 1 && e.player === 0) mine++;
          }
        }
        w.events.length = 0;
      }
      if (w.winner === 0) won++;
      pf += w.score[0];
      pa += w.score[1];
      kills += me.stats.kills + me.stats.aces;
      err += me.stats.errors;
      secs += w.time;
    }
    console.log(
      `${name.padEnd(9)} ${d.padEnd(6)} wins ${won}/${n}  avg score ${(pf / +n).toFixed(1)}-${(pa / +n).toFixed(1)}  touches/match ${(touch / +n).toFixed(0)}  kills ${(kills / +n).toFixed(1)}  errors ${(err / +n).toFixed(1)}  rally ${(rally / pts).toFixed(1)}  ${(secs / +n / 60).toFixed(1)} min`,
    );
  }
}
