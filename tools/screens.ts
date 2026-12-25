// Opens every menu at several window sizes and reports anything that does not fit. Usage: node tools/screens.ts [outPrefix]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2],
  SIZES = [
    [1366, 768],
    [1280, 600],
    [1920, 1080],
    [1024, 768],
    [800, 600],
    [2560, 1080],
  ];
const SCREENS: Record<string, string> = {
  title: '',
  castles: "nav('ok');nav('down');nav('down');nav('down');nav('ok')",
  razed:
    '__cap.castles();__cap.world.siege.score=37;__cap.world.siege.balls=20;__cap.world.siege.razed=12;__cap.world.siege.clock=0;for(let i=0;i<40;i++)__cap.advance(1/60)',
  results:
    "__cap.world.players[0].human=0;__cap.world.cfg.difficulty='normal';__cap.replay.best={score:9,buf:[],events:[],end:0};__cap.world.winner=1;__cap.world.setScores=[[18,25]];__cap.finish()",
  menu: "nav('ok')",
  select: "nav('ok');nav('ok')",
  setup: "nav('ok');nav('ok');nav('ok');nav('ok')",
  tour: '__cap.board(1)',
  wild: '__cap.board(3, true)',
  medals:
    "['tip','dump','pancake','tool','fake'].forEach((k)=>__cap.medals.have.add(k));nav('ok');nav('down');nav('down');nav('down');nav('down');nav('down');nav('ok')",
  king: '__cap.king(4)',
  controls: "nav('ok');nav('down');nav('down');nav('down');nav('down');nav('down');nav('down');nav('ok')",
  buttons: "nav('ok');nav('down');nav('down');nav('down');nav('down');nav('down');nav('down');nav('ok');nav('ok')",
  options: "nav('ok');nav('up');nav('ok')",
  match: "nav('ok');nav('ok');nav('ok');nav('ok');nav('ok')",
  pause: "nav('ok');nav('ok');nav('ok');nav('ok');nav('ok');nav('start')",
  training: "nav('ok');nav('down');nav('down');nav('down');nav('down');nav('ok')",
  lesson: "nav('ok');nav('down');nav('down');nav('down');nav('down');nav('ok');for(let i=0;i<8;i++)nav('down');nav('ok')",
};
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage(),
  errs: string[] = [];
let bad = 0;
pg.on('pageerror', (e) => errs.push('' + e));
for (const [name, js] of Object.entries(SCREENS)) {
  await pg.addInitScript(() =>
    localStorage.setItem(
      'beach-beasts',
      JSON.stringify({
        life: {
          played: 128,
          won: 84,
          points: 1204,
          kills: 1021,
          aces: 203,
          blocks: 164,
          digs: 377,
          rally: 34,
          top: 25.6,
          with: { platypus: 9 },
        },
      }),
    ),
  );
  await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1&seed=5');
  await pg.waitForFunction('window.__cap');
  await pg.evaluate((code) => {
    const c = (window as any).__cap;
    (window as any).nav = (n: string) => {
      c.input.queue.push({ nav: n, dev: { kind: 'kb', set: 0 } });
      c.advance(1 / 60);
    };
    c.advance(1 / 60);
    (0, eval)(code);
    for (let i = 0; i < 3; i++) c.advance(1 / 30);
  }, js);
  for (const [w, h] of SIZES) {
    await pg.setViewportSize({ width: w, height: h });
    await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const res = await pg.evaluate(
      ([W, H]) => {
        (window as any).__cap.advance(1 / 60);
        document.getAnimations().forEach((a) => {
          try {
            a.finish();
          } catch {
            /* endless */
          }
        });
        const o: string[] = [];
        document.querySelectorAll('#ui *').forEach((e) => {
          const s = getComputedStyle(e),
            r = e.getBoundingClientRect();
          if (!r.width || !r.height || s.visibility === 'hidden' || e.closest('.tagp,.pop,.vsc,.rush,.ann')) return;
          if (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2)
            o.push(`${e.className || e.tagName} [${[r.left, r.top, r.right, r.bottom].map(Math.round)}]`);
        });
        return o;
      },
      [w, h] as const,
    );
    if (res.length) {
      bad++;
      console.log(`${w}x${h} ${name}: ${res.length} outside, e.g. ${res.slice(0, 2).join('  ')}`);
    }
    if (out) await pg.screenshot({ path: `${out}-${name}-${w}.jpg`, type: 'jpeg', quality: 70 });
  }
}
console.log(bad ? `${bad} screens do not fit` : 'every screen fits', errs.slice(0, 3));
await br.close();
