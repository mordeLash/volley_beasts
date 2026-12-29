// Drives the real build with a fake controller, to test menus and human play. Usage: node tools/play.ts <outPrefix> [quick|tour|follow|duo]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2] ?? 'play',
  kind = process.argv[3] ?? 'quick',
  br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage({ viewport: { width: 1280, height: 720 } }),
  errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e));
pg.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text());
});
await pg.addInitScript((k: string) => {
  if (k !== 'quick')
    localStorage.setItem(
      'beach-beasts',
      JSON.stringify({ follow: k === 'follow', points: k === 'follow' ? 11 : 5, court: k === 'duo' ? 'night' : 'beach' }),
    );
  const mk = (index: number, id: string) => ({
    index,
    id,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    timestamp: 0,
  });
  (window as any).__pads = [mk(0, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)')];
  (window as any).__mk = mk;
  if (k === 'duo') (window as any).__pads.push(mk(1, 'DualSense Wireless Controller (Vendor: 054c)'));
  navigator.getGamepads = () => (window as any).__pads;
}, kind);
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1');
await pg.waitForFunction('window.__cap');
const run = (js: string): Promise<any> => pg.evaluate(js),
  adv = (s: number): Promise<any> => run(`for(let i=0;i<${Math.round(s * 60)};i++)__cap.advance(1/60)`),
  shot = (n: string): Promise<any> => pg.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 80 });
const btn = async (b: number, pad = 0): Promise<void> => {
  await run(`__pads[${pad}].buttons[${b}]={pressed:true,value:1}`);
  await adv(0.04);
  await run(`__pads[${pad}].buttons[${b}]={pressed:false,value:0}`);
  await adv(0.04);
};
await adv(1);
await shot('title');
await btn(0);
await adv(0.3);
await shot('menu');
if (kind === 'tour') await btn(13);
await btn(0);
await adv(0.6);
await btn(12);
await adv(0.2);
await shot('select');
if (kind === 'duo') {
  await btn(0, 1);
  await btn(15, 1);
  await btn(15, 1);
  await adv(0.3);
  await shot('two');
  await btn(0, 1);
  await btn(0);
  await adv(0.3);
  await btn(0);
  await adv(0.4);
  await shot('setup');
} else {
  await btn(0);
  await adv(0.5);
  await shot('partner');
  await btn(0);
}
await adv(0.4);
if (kind !== 'duo') await shot('setup');
await btn(0);
await adv(0.1);
if ((await run('__cap.mode')) !== 'match') throw new Error('did not reach a match: ' + (await run('__cap.mode')) + ' ' + errs);
// Scripted people: each presses what the AI would press for that player, but through their controller.
await run(`(()=>{const B={jump:0,touch:1,hit:2,set:3,dive:5,special:4};let shown=0;
 window.__bot=(sec,fast)=>{for(let i=0;i<sec*120&&__cap.mode==='match'&&__cap.world.phase!=='over';i++){const w=__cap.world;for(const p of w.players){if(p.human<0)continue;const P=__pads[p.human],a=w.ai.think(p,1/120);P.axes=[a.mx,a.mz,0,0];{const h=p.state==='air'&&p.intent!=='block';P.buttons[6]={pressed:h,value:+h}}for(const k in B)P.buttons[B[k]]={pressed:a[k],value:+a[k]}}(fast?__cap.skip:__cap.advance)(1/120)}
 const w=__cap.world;return __cap.mode+' '+w.score+' '+w.players.filter(q=>q.human>=0).map(q=>q.c.name+' '+JSON.stringify(q.stats)).join(' | ')}})()`);
await run('__bot(3,1)');
await run('__bot(1)');
await shot('match1');
console.log(await run('__bot(9,1)'));
await run('__bot(1)');
await shot('match2');
await btn(9);
await adv(0.3);
await shot('pause');
await btn(9);
if ((await run('__cap.mode')) !== 'match') console.log('PROBLEM: pause did not resume');
// Skip a replay with a button: drawn frames only, so replays really start.
if (kind === 'quick' || kind === 'follow')
  console.log(
    'replay',
    await run(
      `(()=>{const R=document.querySelector('#ui').classList;let k=0;const clear=()=>{for(const b of __pads[0].buttons){b.pressed=false;b.value=0}};while(k++<60&&!R.contains('inrp')&&__cap.world.phase!=='over'){__bot(2,1);clear();for(let i=0;i<75&&!R.contains('inrp');i++)__cap.advance(1/15)}if(!R.contains('inrp'))return 'none came up';for(let i=0;i<20;i++)__cap.advance(1/60);const on=R.contains('inrp');__pads[0].buttons[0]={pressed:true,value:1};__cap.advance(1/60);__cap.advance(1/60);clear();return 'started '+on+', skipped '+!R.contains('inrp')})()`,
    ),
  );
for (let i = 0; i < 8 && (await run('__cap.mode')) === 'match' && (await run('__cap.world.phase')) !== 'over'; i++)
  console.log(await run('__bot(120,1)'));
await adv(3);
await shot('results');
console.log('mode', await run('__cap.mode'), 'court', await run('__cap.view.venue'));
await btn(0);
await adv(0.4);
await shot('after');
console.log('after', await run('__cap.mode'), await run("(document.querySelector('.h')||{}).textContent"), 'errors', errs.slice(0, 5));
await br.close();
