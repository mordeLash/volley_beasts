// Four controllers at once, then one is unplugged and plugged back in mid-match. Usage: node tools/pads.ts <outPrefix>
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2] ?? 'pads', br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), pg = await br.newPage({ viewport: { width: 1280, height: 720 } }), errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await pg.addInitScript(() => {
  const mk = (index: number, id: string) => ({ index, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), timestamp: 0 });
  (window as any).__pads = [mk(0, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'), mk(1, 'DualSense Wireless Controller (Vendor: 054c)'), mk(2, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), mk(3, 'Generic USB Gamepad')]; navigator.getGamepads = () => (window as any).__pads;
});
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1'); await pg.waitForFunction('window.__cap');
const run = (js: string): Promise<any> => pg.evaluate(js), adv = (s: number): Promise<any> => run(`for(let i=0;i<${Math.round(s * 60)};i++)__cap.advance(1/60)`), shot = (n: string): Promise<any> => pg.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 80 }), ok = (n: string, v: unknown): void => console.log(v ? 'ok     ' : 'PROBLEM', n, v ? '' : JSON.stringify(v));
const btn = async (b: number, pad = 0): Promise<void> => { await run(`__pads[${pad}].buttons[${b}]={pressed:true,value:1}`); await adv(0.05); await run(`__pads[${pad}].buttons[${b}]={pressed:false,value:0}`); await adv(0.05); };
await adv(1); await btn(0); await adv(0.3); await btn(0); await adv(0.5); await btn(0, 1); await adv(0.2); await btn(0, 2); await adv(0.2); await btn(0, 3); await adv(0.3); await shot('join');
for (let p = 0; p < 4; p++) { for (let k = 0; k < 3; k++) if ((await run('__cap.mode')) === 'select') await btn(0, p); } await adv(0.5); await shot('setup'); for (let k = 0; k < 3 && (await run('__cap.mode')) !== 'match'; k++) { await btn(0); await adv(0.4); }
ok('match started', (await run('__cap.mode')) === 'match'); ok('four people play', (await run('__cap.world.players.filter(p=>p.human>=0).length')) === 4);
await adv(1); await run('__pads[2].axes[0]=1;__pads[3].axes[0]=-1'); const x0 = await run('__cap.world.players.map(p=>p.p.x)'); await adv(0.6); const x1 = await run('__cap.world.players.map(p=>p.p.x)'); await run('__pads[2].axes[0]=0;__pads[3].axes[0]=0');
ok('controllers 3 and 4 move somebody', x1.filter((x: number, i: number) => Math.abs(x - x0[i]) > 0.3).length >= 2); await shot('four');
await run('window.__p1=__pads[1];__pads[1]=null'); await adv(0.6); await shot('unplugged'); ok('unplugging pauses the match', (await run('__cap.mode')) === 'pause'); await run('window.__p1.index=4;__pads[1]=null;__pads[4]=window.__p1'); await adv(0.3); await btn(0); await adv(0.4); ok('plugging back in, even as a new number, resumes', (await run('__cap.mode')) === 'match');
await run('__p1.axes[1]=1'); const z0 = await run('__cap.world.players.map(p=>p.p.z)'); await adv(0.6); const z1 = await run('__cap.world.players.map(p=>p.p.z)'); ok('controller 2 works again', z1.some((z: number, i: number) => Math.abs(z - z0[i]) > 0.3)); console.log('errors', errs); await br.close();
