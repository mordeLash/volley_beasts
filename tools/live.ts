// Plays the real page in real time with real key presses, and reports the frame rate. Usage: node tools/live.ts [outPrefix] [court] [WxH]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [out = '.cache/live', court = 'beach', size = '1366x768'] = process.argv.slice(2),
  [width, height] = size.split('x').map(Number);
const br = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  }),
  pg = await br.newPage({ viewport: { width, height } }),
  errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e));
pg.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text());
});
await pg.addInitScript((court) => {
  localStorage.setItem('beach-beasts', JSON.stringify({ court, points: 5, music: 0, sfx: 0 }));
  const T: number[] = ((window as any).__T = []);
  let l = 0;
  requestAnimationFrame(function f(t) {
    if (l) T.push(t - l);
    l = t;
    requestAnimationFrame(f);
  });
}, court);
await pg.goto(pathToFileURL(resolve('dist/index.html')).href);
await pg.waitForTimeout(2500);
const tap = async (k: string, ms = 70): Promise<void> => {
  await pg.keyboard.down(k);
  await pg.waitForTimeout(ms);
  await pg.keyboard.up(k);
  await pg.waitForTimeout(120);
};
for (let i = 0; i < 6; i++) {
  await tap('Enter');
  await pg.waitForTimeout(700);
}
await pg.waitForTimeout(2600);
await pg.evaluate(() => {
  (window as any).__T.length = 0;
});
const report = async (n: string): Promise<void> => {
  console.log(
    n,
    await pg.evaluate(() => {
      const T = (window as any).__T.splice(0).sort((a: number, b: number) => a - b),
        q = (p: number): number => +T[Math.floor(T.length * p)].toFixed(1),
        c = document.querySelector('canvas')!;
      return JSON.stringify({ frames: T.length, median: q(0.5), p95: q(0.95), p99: q(0.99), drawn: `${c.width}x${c.height}` });
    }),
  );
};
for (let r = 0; r < 3; r++) {
  for (let k = 0; k < 9; k++) {
    await tap('j', 60);
    await tap(k % 2 ? 'd' : 'w', 260);
    await tap(k % 3 ? 'k' : 'l', 60);
    await tap('Space', 120);
  }
  await report(`part ${r + 1}`);
  if (r === 1) await pg.screenshot({ path: `${out}.jpg`, type: 'jpeg', quality: 80 });
}
console.log('errors', errs);
await br.close();
