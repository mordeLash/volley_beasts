// The last check before a release: draws real play on every court until a replay has started and ended. Fails on any page error. Usage: node tools/smoke.ts [html]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const html = process.argv[2] ?? 'dist/index.html', br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }); let bad = 0;
const one = async (query: string): Promise<void> => {
  const pg = await br.newPage({ viewport: { width: 480, height: 270 } }), errs: string[] = []; pg.on('pageerror', (e) => errs.push('' + e)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto(pathToFileURL(resolve(html)).href + '?capture=1&' + query); await pg.waitForFunction('window.__cap'); let seen = '';
  try { seen = await pg.evaluate(() => { const c = (window as any).__cap, m = new Set<string>(); let back = false; for (let i = 0; i < 1500 && !(back && m.size); i++) { c.advance(1 / 15); const v = c.view.mode; if (v === 'replay' || v === 'line') m.add(v); else if (m.size) back = true; } return back ? [...m].join('+') : ''; }); } catch (e) { errs.push(('' + e).split('\n')[0]); }
  if (!seen || errs.length) bad++; console.log(seen && !errs.length ? 'ok     ' : 'PROBLEM', query, seen || 'no replay seen', errs.slice(0, 2).join(' | ')); await pg.close();
};
await Promise.all([(async () => { await one('demo=1&seed=15&wind=7.5'); await one('demo=1&seed=9&venue=gym'); })(), (async () => { await one('demo=1&seed=9&venue=sunset&wind=4&styles=2,3,1,4'); await one('demo=1&seed=15&venue=night'); })()]); await br.close(); if (bad) process.exit(1);
