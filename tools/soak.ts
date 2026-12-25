// Plays many matches on every court in one sitting and watches for leaks. Usage: node tools/soak.ts [rounds]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const t0 = Date.now(),
  rounds = +(process.argv[2] ?? 3),
  br = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'],
  }),
  pg = await br.newPage({ viewport: { width: 640, height: 360 } }),
  errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e));
await pg.goto(pathToFileURL(resolve(process.argv[3] ?? 'dist/index.html')).href + '?capture=1&seed=5');
await pg.waitForFunction('window.__cap');
const seen: { geo: number; tex: number; dom: number; heap: number }[] = [];
for (let k = 0; k < rounds; k++) {
  for (let v = 0; v < 4; v++)
    await pg.evaluate((v) => {
      const c = (window as any).__cap;
      c.board(v);
      c.ui.items[0].act();
      let n = 0;
      for (let i = 0; i < 90; i++) c.advance(1 / 30);
      while (c.world.phase !== 'over' && n++ < 40000) {
        c.skip(1 / 30);
        if (n % 90 === 0) for (let i = 0; i < 5; i++) c.advance(1 / 30);
      }
      for (let i = 0; i < 90; i++) c.advance(1 / 30);
    }, v);
  const m = await pg.evaluate(async () => {
    const c = (window as any).__cap;
    (window as any).gc?.();
    await new Promise((r) => setTimeout(r, 3000));
    (window as any).gc?.();
    const i = c.view.gl.info.memory;
    return {
      geo: i.geometries,
      tex: i.textures,
      dom: document.querySelectorAll('*').length,
      heap: Math.round((performance as any).memory.usedJSHeapSize / 1e6),
    };
  });
  seen.push(m);
  console.log(`after ${(k + 1) * 4} matches, ${Math.round((Date.now() - t0) / 1000)} s`, JSON.stringify(m));
}
const a = seen[1] ?? seen[0],
  b = seen[seen.length - 1];
console.log(
  b.geo > a.geo + 4 || b.tex > a.tex + 4 || b.dom > a.dom + 30 || b.heap > a.heap * 1.35 + 5
    ? 'PROBLEM: something keeps growing'
    : 'steady',
  errs,
);
await br.close();
