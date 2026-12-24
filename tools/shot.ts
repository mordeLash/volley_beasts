// Takes screenshots of a build in the installed Chrome, stepping the game by exact amounts.
// Usage: node tools/shot.ts <html> <outPrefix> <query> <t1,t2,...> [WxH] [js to run first]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [html = 'dist/index.html', out = 'shot', query = 'demo=1&seed=7', times = '3', size = '1280x720', js = ''] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await br.newPage({ viewport: { width, height } }); const errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await pg.goto(pathToFileURL(resolve(html)).href + '?capture=1&' + query); await pg.waitForFunction('window.__cap', undefined, { timeout: 20000 });
if (js) console.log(await pg.evaluate(js));
let t = 0;
for (const s of times.split(',')) {
  const to = +s; await pg.evaluate(([a, b]) => { const c = (window as any).__cap; for (let k = a; k < b - 1e-6; k += 1 / 30) (c.skip && k < b - 0.6 ? c.skip : c.advance)(1 / 30); }, [t, to]); t = to;
  await pg.screenshot({ path: `${out}-${s}.jpg`, type: 'jpeg', quality: 80 });
}
if (errs.length) console.log('PAGE ERRORS', errs.slice(0, 6)); await br.close();
