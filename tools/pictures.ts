// Takes each version's picture for the gallery from its own film scene, so the picture shows what was new. Usage: node tools/pictures.ts [version ...]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
interface Scene {
  query: string;
  /** What an earlier visit saved. */ store?: object;
  skip: number;
  dur: number;
  speed?: number;
  js?: string;
  /** Seconds into the scene, when the middle is not its best moment. */ pic?: number;
}
const all: Record<string, Scene[]> = JSON.parse(readFileSync('tools/timelapse-scenes.json', 'utf8')),
  want = process.argv.slice(2);
const list = (want.length ? want : (JSON.parse(readFileSync('versions/versions.json', 'utf8')) as { v: string }[]).map((r) => r.v)).filter(
  (v) => all[v]?.length && existsSync(`versions/${v}/index.html`),
);
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0;
const one = async (v: string): Promise<void> => {
  const s = all[v].find((q) => q.pic !== undefined) ?? all[v][0],
    pg = await br.newPage({ viewport: { width: 800, height: 450 } }),
    errs: string[] = [];
  pg.on('pageerror', (e) => errs.push('' + e));
  if (s.store) await pg.addInitScript((o) => localStorage.setItem('beach-beasts', o), JSON.stringify(s.store));
  await pg.goto(pathToFileURL(resolve(`versions/${v}/index.html`)).href + '?capture=1&' + s.query);
  await pg.waitForFunction('window.__cap');
  if (s.js) await pg.evaluate(s.js);
  await pg.evaluate(
    (n) => {
      const c = (window as any).__cap;
      for (let k = 0; k < n; k++) c.advance(1 / 30);
      /* bubbles fade in real time, faster than a picture is taken: swap them for still copies */ document
        .querySelectorAll('.pop')
        .forEach((e) => {
          const k = e.cloneNode(true) as HTMLElement;
          k.style.animation = 'none';
          k.style.marginTop = '-.4em';
          e.replaceWith(k);
        });
    },
    Math.round((s.skip + (s.pic ?? s.dur * 0.5) * (s.speed ?? 1)) * 30),
  );
  await pg.screenshot({ path: `versions/${v}/shot.jpg`, type: 'jpeg', quality: 82 });
  await pg.close();
  if (errs.length) {
    bad++;
    console.log(v, 'ERROR', errs[0].slice(0, 160));
  }
};
for (let i = 0; i < list.length; i += 2) await Promise.all(list.slice(i, i + 2).map(one));
await br.close();
console.log(`${list.length} pictures taken`);
if (bad) process.exit(1);
