// Drives the real build with a fake controller, to test menus and human play. Usage: node tools/play.ts <outPrefix>
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2] ?? 'play', br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), pg = await br.newPage({ viewport: { width: 1280, height: 720 } }), errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await pg.addInitScript(() => {
  const mk = (index: number, id: string) => ({ index, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), timestamp: 0 });
  (window as any).__pads = [mk(0, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)')]; (window as any).__mk = mk; navigator.getGamepads = () => (window as any).__pads;
});
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1'); await pg.waitForFunction('window.__cap');
const run = (js: string): Promise<any> => pg.evaluate(js), adv = (s: number): Promise<any> => run(`for(let i=0;i<${Math.round(s * 60)};i++)__cap.advance(1/60)`), shot = (n: string): Promise<any> => pg.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 80 });
const btn = async (b: number, pad = 0): Promise<void> => { await run(`__pads[${pad}].buttons[${b}]={pressed:true,value:1}`); await adv(0.04); await run(`__pads[${pad}].buttons[${b}]={pressed:false,value:0}`); await adv(0.04); };
await adv(1); await shot('title'); await btn(0); await adv(0.3); await shot('menu'); await btn(0); await adv(0.6); await shot('select'); await btn(0); await adv(0.5); await shot('partner'); await btn(0); await adv(0.2); await shot('setup'); await btn(0); await adv(0.1);
// A simple scripted human: copies what the AI would press for this player, but through the controller.
const res = await run(`(()=>{const P=__pads[0],B={jump:0,touch:1,hit:2,set:3,dive:5,special:6};let n=0;const log={};const w0=__cap.world;const h=w0.players.find(p=>p.human>=0);
 window.__bot=(sec,fast)=>{for(let i=0;i<sec*120&&__cap.mode==='match';i++){const w=__cap.world,p=w.players.find(q=>q.human>=0);const a=w.ai.think(p,1/120);P.axes[0]=a.mx;P.axes[1]=a.mz;for(const k in B)P.buttons[B[k]]={pressed:a[k],value:+a[k]};(fast?__cap.skip:__cap.advance)(1/120);n++}return __cap.mode+' '+__cap.world.score+' stats '+JSON.stringify(p2())};const p2=()=>__cap.world.players.find(q=>q.human>=0).stats;return h.c.id})()`);
console.log('human is', res); await run('__bot(3,1)'); await run('__bot(1)'); await shot('match1'); await run('__bot(8,1)'); console.log(await run('__bot(1)')); await shot('match2'); await btn(9); await adv(0.3); await shot('pause'); await btn(9);
for (let i = 0; i < 6 && (await run('__cap.mode')) === 'match' && (await run('__cap.world.phase')) !== 'over'; i++) console.log(await run('__bot(150,1)')); await adv(3); await shot('results'); console.log('mode', await run('__cap.mode'), 'errors', errs.slice(0, 5)); await br.close();
