// The last check before a release: draws real play on every court until a replay has started and ended. Fails on any page error. Usage: node tools/smoke.ts [html]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const html = process.argv[2] ?? 'dist/index.html',
  br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0;
const one = async (query: string): Promise<void> => {
  const pg = await br.newPage({ viewport: { width: 480, height: 270 } }),
    errs: string[] = [];
  pg.on('pageerror', (e) => errs.push('' + e));
  pg.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await pg.goto(pathToFileURL(resolve(html)).href + '?capture=1&' + query);
  await pg.waitForFunction('window.__cap');
  let seen = '';
  try {
    seen = await pg.evaluate(() => {
      const c = (window as any).__cap,
        m = new Set<string>();
      let back = false;
      for (let i = 0; i < 1500 && !(back && m.size); i++) {
        c.advance(1 / 15);
        const v = c.view.mode;
        if (v === 'replay' || v === 'line') m.add(v);
        else if (m.size) back = true;
      }
      return back ? [...m].join('+') : '';
    });
  } catch (e) {
    errs.push(('' + e).split('\n')[0]);
  }
  if (!seen || errs.length) bad++;
  console.log(seen && !errs.length ? 'ok     ' : 'PROBLEM', query, seen || 'no replay seen', errs.slice(0, 2).join(' | '));
  await pg.close();
};
/** Wins the last round of a cup, checks that the winners lift it, then opens what comes after. */
const cup = async (wild: boolean): Promise<void> => {
  const pg = await br.newPage({ viewport: { width: 480, height: 270 } }),
    errs: string[] = [];
  pg.on('pageerror', (e) => errs.push('' + e));
  await pg.goto(pathToFileURL(resolve(html)).href + '?capture=1&seed=5');
  await pg.waitForFunction('window.__cap');
  let got = '';
  try {
    got = await pg.evaluate((wild) => {
      const c = (window as any).__cap;
      c.board(3, wild);
      c.ui.items[0].act();
      c.advance(1 / 30);
      c.world.serving = 1;
      c.world.beginServe();
      for (let i = 0; i < 9000 && c.world.phase !== 'over'; i++) {
        const w = c.world;
        if (w.phase === 'rally') {
          w.score[0] = 10;
          w.score[1] = 3;
          w.award(0, 'out', 2, { x: 9, y: 0, z: 0 }, false);
        }
        c.skip(1 / 30);
      }
      for (let i = 0; i < 40; i++) c.advance(1 / 15);
      const s = c.mode + ' cup ' + c.view.trophy;
      c.ui.items[0].act();
      for (let i = 0; i < 10; i++) c.advance(1 / 30);
      return s + ' then ' + c.mode;
    }, wild);
  } catch (e) {
    errs.push(('' + e).split('\n')[0]);
  }
  const ok = got === `results cup ${wild ? 2 : 1} then menu` && !errs.length;
  if (!ok) bad++;
  console.log(ok ? 'ok     ' : 'PROBLEM', wild ? 'Wild Cup won' : 'Beach Tour won', got, errs.slice(0, 2).join(' | '));
  await pg.close();
};
/** King of the Court: win once, defend, then lose. */
const court = async (): Promise<void> => {
  const pg = await br.newPage({ viewport: { width: 480, height: 270 } }),
    errs: string[] = [];
  pg.on('pageerror', (e) => errs.push('' + e));
  await pg.goto(pathToFileURL(resolve(html)).href + '?capture=1&seed=5');
  await pg.waitForFunction('window.__cap');
  let got = '';
  try {
    got = await pg.evaluate(() => {
      const c = (window as any).__cap,
        out: string[] = [];
      const play = (t: number): void => {
        c.ui.items[0].act();
        c.advance(1 / 30);
        c.world.serving = 1;
        c.world.beginServe();
        for (let i = 0; i < 9000 && c.world.phase !== 'over'; i++) {
          const w = c.world;
          if (w.phase === 'rally') {
            w.score[t] = 4;
            w.score[1 - t] = 1;
            w.award(t, 'out', t ? 0 : 2, { x: 9, y: 0, z: 0 }, false);
          }
          c.skip(1 / 30);
        }
        for (let i = 0; i < 40; i++) c.advance(1 / 15);
        out.push(document.querySelector('.res .h')!.textContent!);
        c.ui.items[0].act();
        c.advance(1 / 30);
      };
      c.king(1);
      play(0);
      play(0);
      play(1);
      return out.join(', ');
    });
  } catch (e) {
    errs.push(('' + e).split('\n')[0]);
  }
  const ok = got === 'The court is yours!, 2 in a row!, Dethroned after 2' && !errs.length;
  if (!ok) bad++;
  console.log(ok ? 'ok     ' : 'PROBLEM', 'King of the Court', got, errs.slice(0, 2).join(' | '));
  await pg.close();
};
await Promise.all([
  (async () => {
    await one('demo=1&seed=15&wind=7.5');
    await one('demo=1&seed=9&venue=gym');
    await one('demo=1&seed=9&venue=snow&wind=7.5');
    await cup(false);
    await court();
  })(),
  (async () => {
    await one('demo=1&seed=9&venue=sunset&wind=4&styles=2,3,1,4');
    await one('demo=1&seed=15&venue=night');
    await cup(true);
  })(),
]);
await br.close();
if (bad) process.exit(1);
