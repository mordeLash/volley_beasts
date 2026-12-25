// A contact sheet of the moves: each row is one move, from just before the touch to just after. Usage: node tools/moves.ts <out.jpg> [seed] [query]
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { World } from '../src/sim/world.ts';
import { CHAR_IDS } from '../src/sim/characters.ts';
const [out = '.cache/moves.jpg', seed = '7', extra = ''] = process.argv.slice(2),
  OFF = [-0.2, -0.1, -0.03, 0.03, 0.1, 0.22],
  want = ['jump serve', 'jumpfloat serve', 'bump', 'dig', 'set', 'spike', 'roll', 'tip', 'jumpset', 'block'];
// The same seed plays the same match without graphics, so the moments can be looked up first.
const o = [...CHAR_IDS],
  w = new World({
    chars: [
      [o[0], o[1]],
      [o[2], o[3]],
    ],
    difficulty: 'pro',
    points: 11,
    seed: +seed,
  }),
  at: Record<string, { step: number; player: number }> = {};
let step = 0;
while (w.phase !== 'over' && Object.keys(at).length < want.length && w.time < 240) {
  w.step();
  step++;
  for (const e of w.events) {
    const k = e.t === 'contact' ? (e.kind === 'serve' ? `${e.serve} serve` : e.kind) : e.t === 'block' ? 'block' : '';
    if (want.includes(k) && !at[k]) at[k] = { step, player: (e as { player: number }).player };
  }
  w.events.length = 0;
}
const rows = want.filter((k) => at[k]),
  shots = rows
    .flatMap((k, r) => OFF.map((d, c) => ({ k, r, c, p: at[k].player, s: at[k].step + Math.round(d * 120) })))
    .sort((a, b) => a.s - b.s);
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage({ viewport: { width: 640, height: 640 } });
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + `?capture=1&noreplay=1&demo=1&seed=${seed}&${extra}`);
await pg.waitForFunction('window.__cap');
const url: string = await pg.evaluate(
  ({ shots, rows, n }) => {
    const c = (window as any).__cap,
      W = 230,
      sheet = document.createElement('canvas'),
      g = sheet.getContext('2d')!;
    sheet.width = W * n;
    sheet.height = W * rows.length;
    let s = 0;
    const step = (draw: boolean): void => {
      c.view.fx.time;
      (draw ? c.advance : c.skip)(1 / 120);
      s = Math.round(c.world.time * 120); /* the page freezes and slows down at times, so go by its own clock */
    };
    for (const q of shots) {
      while (s < q.s) step(q.s - s < 26);
      const v = c.view,
        p = c.world.players[q.p],
        f = -p.side,
        y = p.p.y + 1.15;
      v.cam.position.set(p.p.x + f * 1.2, y + 0.45, p.p.z + 6.4);
      v.cam.lookAt(p.p.x + f * 0.25, y, p.p.z);
      v.cam.updateMatrixWorld();
      v.draw();
      g.drawImage(v.gl.domElement, q.c * W, q.r * W, W, W);
      if (!q.c) {
        g.fillStyle = '#17305c';
        g.font = '700 17px Segoe UI';
        g.fillText(q.k, 8, q.r * W + 20);
      }
    }
    return sheet.toDataURL('image/jpeg', 0.85);
  },
  { shots, rows, n: OFF.length },
);
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
console.log('moves found:', rows.join(', '));
await br.close();
