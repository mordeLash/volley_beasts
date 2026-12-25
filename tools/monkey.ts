// Random button mashing, to find what nobody would think to test. Usage: node tools/monkey.ts [sim|ui] [seed] [amount]
import { World } from '../src/sim/world.ts';
import { noInput, type PInput } from '../src/sim/player.ts';
import { CHAR_IDS } from '../src/sim/characters.ts';
import { DRILL_ORDER } from '../src/sim/drills.ts';
import { Rng } from '../src/core/math.ts';
const [what = 'sim', seed = '1', amount = ''] = process.argv.slice(2),
  r = new Rng(+seed);
let bad = 0;
const fail = (m: string): void => {
  bad++;
  if (bad < 12) console.log('PROBLEM', m);
};
if (what === 'sim') {
  const N = +(amount || 60);
  let secs = 0,
    points = 0;
  for (let k = 0; k < N; k++) {
    const pick = <T>(a: readonly T[]): T => a[(r.next() * a.length) | 0],
      people = 1 + ((r.next() * 4) | 0),
      slots = [0, 1, 2, 3].sort(() => r.next() - 0.5).slice(0, people),
      humans = [-1, -1, -1, -1];
    slots.forEach((s, i) => {
      humans[s] = i;
    });
    const drill = r.chance(0.2) ? pick(DRILL_ORDER) : undefined,
      cfg = {
        chars: [
          [pick(CHAR_IDS), pick(CHAR_IDS)],
          [pick(CHAR_IDS), pick(CHAR_IDS)],
        ] as never,
        humans: drill ? [0, -1, -1, -1] : humans,
        difficulty: pick(['easy', 'normal', 'hard', 'pro'] as const),
        points: pick([5, 11]),
        change: r.chance(0.6),
        sets: pick([1, 3]),
        seed: k + +seed * 1000,
        follow: people === 1 && r.chance(0.4),
        assist: r.chance(0.5),
        wind: pick([0, 4, 7.5]),
        ball: pick(['match', 'beach', 'coconut'] as const),
        indoor: r.chance(0.3),
        snow: r.chance(0.3),
        drill,
      };
    const w = new World(cfg),
      inp: PInput[] = slots.map(() => noInput()),
      keys = ['jump', 'touch', 'hit', 'set', 'dive', 'special'] as const,
      tag = `match ${k} ${JSON.stringify(cfg)}`;
    let last = 0,
      score = '';
    try {
      while (w.phase !== 'over' && w.time < 150) {
        for (const i of inp) {
          if (r.chance(0.03)) {
            i.mx = r.range(-1, 1);
            i.mz = r.range(-1, 1);
          }
          for (const b of keys) if (r.chance(0.04)) i[b] = !i[b];
        }
        w.step(inp);
        w.events.length = 0;
        const b = w.ball.p;
        if (![b.x, b.y, b.z, ...w.players.flatMap((p) => [p.p.x, p.p.y, p.p.z, p.hype])].every(Number.isFinite)) {
          fail('not a number, ' + tag);
          break;
        }
        if (w.players.some((p) => Math.abs(p.p.x) > 16 || Math.abs(p.p.z) > 12 || p.p.y < -0.01 || p.p.y > 3)) {
          fail('player left the world, ' + tag + JSON.stringify(w.players.map((p) => p.p)));
          break;
        }
        const s = w.score.join() + w.setScores.length;
        if (s !== score) {
          score = s;
          last = w.time;
          points++;
        }
        if (!drill && w.time - last > 90) {
          fail(`no point for 90 s in phase ${w.phase}, ` + tag);
          break;
        }
      }
    } catch (e) {
      fail((e as Error).stack!.split('\n').slice(0, 3).join(' ') + ' ' + tag);
    }
    secs += w.time;
  }
  console.log(`${N} matches, ${(secs / 60).toFixed(0)} minutes of play, ${points} points`);
} else {
  const { chromium } = await import('playwright-core'),
    { pathToFileURL } = await import('node:url'),
    { resolve } = await import('node:path'),
    secs = +(amount || 45);
  const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
    pg = await br.newPage({ viewport: { width: 640, height: 360 } });
  pg.on('pageerror', (e) => fail('page: ' + e.stack?.split('\n').slice(0, 3).join(' ')));
  await pg.addInitScript((k: number) => {
    if (!localStorage.getItem('beach-beasts'))
      localStorage.setItem(
        'beach-beasts',
        JSON.stringify({
          court: ['beach', 'gym', 'sunset', 'night'][k % 4],
          tour: k % 4,
          wins: k % 3 ? 1 : 0,
          cup: k % 2,
          wild: (k + 1) % 4,
          points: 5,
          wind: k % 3,
          ball: ['match', 'beach', 'coconut'][k % 3],
          diff: 'pro',
        }),
      );
    const mk = (index: number): object => ({
      index,
      id: index ? 'DualSense Wireless Controller' : 'Xbox',
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    });
    (window as any).__pads = [mk(0), mk(1), null, null];
    (window as any).__all = [mk(0), mk(1)];
    navigator.getGamepads = () => (window as any).__pads;
  }, +seed);
  await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1&seed=' + seed);
  await pg.waitForFunction('window.__cap');
  const seen = new Set<string>(),
    t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < secs * 1000) {
    const out: { err: string; modes: string[]; n: number } = await pg.evaluate(
      (sd) => {
        let s = sd;
        const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647,
          c = (window as any).__cap,
          P = (window as any).__pads,
          modes = new Set<string>(),
          trail: string[] = [];
        let k = 0;
        try {
          for (; k < 60; k++) {
            const p = (window as any).__all[rnd() < 0.8 ? 0 : 1],
              b = [0, 0, 0, 1, 2, 3, 4, 5, 6, 9, 12, 13, 14, 15][(rnd() * 14) | 0];
            trail.push(c.mode + ':' + b);
            if (c.mode === 'menu' && rnd() < 0.03) c.castles();
            if (c.mode === 'pause' && rnd() < 0.12) c.ui.items.find((i: any) => i.label === 'Photo mode')?.act();
            if (rnd() < 0.01) P[1] = P[1] ? null : (window as any).__all[1];
            p.axes[0] = rnd() * 2 - 1;
            p.axes[1] = rnd() * 2 - 1;
            if (rnd() < 0.5) p.axes[0] = p.axes[1] = 0;
            p.buttons[b] = { pressed: true, value: 1 };
            c.advance(1 / 30);
            p.buttons[b] = { pressed: false, value: 0 };
            c.advance(1 / 30);
            if (rnd() < 0.15) for (let i = 0; i < 200; i++) c.skip(1 / 30);
            else if (rnd() < 0.04 && c.mode === 'match') for (let i = 0; i < 90 && c.mode === 'match'; i++) c.advance(1 / 15);
            modes.add(c.mode + (c.view.mode === 'replay' || c.view.mode === 'line' ? '+' + c.view.mode : '') + '/' + c.view.venue);
          }
          return { err: '', modes: [...modes], n: k };
        } catch (e) {
          return {
            err: (e as Error).stack!.split('\n').slice(0, 4).join(' ') + ' after ' + trail.slice(-6).join(' '),
            modes: [...modes],
            n: k,
          };
        }
      },
      1 + ((r.next() * 2e9) | 0),
    );
    n += out.n;
    out.modes.forEach((m) => seen.add(m));
    if (out.err) {
      fail(out.err);
      if (bad > 3) break;
    }
  }
  console.log(`${n} random presses; places reached: ${[...seen].sort().join(' ')}`);
  await br.close();
}
console.log(bad ? `${bad} problems` : 'nothing broke');
if (bad) process.exit(1);
