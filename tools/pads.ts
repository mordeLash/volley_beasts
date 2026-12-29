// Four controllers at once, then one is unplugged and plugged back in mid-match. Usage: node tools/pads.ts <outPrefix>
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2] ?? '.cache/pads',
  br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage({ viewport: { width: 1280, height: 720 } }),
  errs: string[] = [];
pg.on('pageerror', (e) => errs.push('' + e));
pg.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text());
});
await pg.addInitScript(() => {
  const mk = (index: number, id: string) => ({
    index,
    id,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    timestamp: 0,
  });
  (window as any).__pads = [
    mk(0, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'),
    mk(1, 'DualSense Wireless Controller (Vendor: 054c)'),
    mk(2, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'),
    mk(3, 'Generic USB Gamepad'),
  ];
  navigator.getGamepads = () => (window as any).__pads;
});
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1');
await pg.waitForFunction('window.__cap');
const run = (js: string): Promise<any> => pg.evaluate(js),
  adv = (s: number): Promise<any> => run(`for(let i=0;i<${Math.round(s * 60)};i++)__cap.advance(1/60)`),
  shot = (n: string): Promise<any> => pg.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 80 }),
  ok = (n: string, v: unknown): void => console.log(v ? 'ok     ' : 'PROBLEM', n, v ? '' : JSON.stringify(v));
const btn = async (b: number, pad = 0): Promise<void> => {
  await run(`__pads[${pad}].buttons[${b}]={pressed:true,value:1}`);
  await adv(0.05);
  await run(`__pads[${pad}].buttons[${b}]={pressed:false,value:0}`);
  await adv(0.05);
};
await adv(1);
await btn(0);
await adv(0.3);
await btn(0);
await adv(0.5);
await btn(0, 1);
await adv(0.2);
await btn(0, 2);
await adv(0.2);
await btn(0, 3);
await adv(0.3);
await shot('join');
for (let p = 0; p < 4; p++) {
  for (let k = 0; k < 3; k++) if ((await run('__cap.mode')) === 'select') await btn(0, p);
}
await adv(0.5);
await shot('setup');
for (let k = 0; k < 3 && (await run('__cap.mode')) !== 'match'; k++) {
  await btn(0);
  await adv(0.4);
}
ok('match started', (await run('__cap.mode')) === 'match');
ok('four people play', (await run('__cap.world.players.filter(p=>p.human>=0).length')) === 4);
await adv(1);
await run('__pads[2].axes[0]=1;__pads[3].axes[0]=-1');
const x0 = await run('__cap.world.players.map(p=>p.p.x)');
await adv(0.6);
const x1 = await run('__cap.world.players.map(p=>p.p.x)');
await run('__pads[2].axes[0]=0;__pads[3].axes[0]=0');
ok('controllers 3 and 4 move somebody', x1.filter((x: number, i: number) => Math.abs(x - x0[i]) > 0.3).length >= 2);
await shot('four');
// Photo mode from the second pad: pause, pick it, swing, tilt, zoom, slide, save, and back to the match.
await btn(9, 1);
const at = await run("__cap.ui.items.findIndex(q=>q.label==='Photo mode')");
for (let k = 0; k < at; k++) await btn(13, 1);
await btn(0, 1);
ok('photo mode opens from a controller', (await run('__cap.mode')) === 'photo');
const ph = (): Promise<any> => run('({...__cap.view.ph})'),
  hold = async (js: string, off: string): Promise<[any, any]> => {
    const a = await ph();
    await run(js);
    await adv(0.5);
    await run(off);
    return [a, await ph()];
  };
{
  let [a, b] = await hold('__pads[1].axes[0]=__cap.view.ph.yaw>0?-1:1', '__pads[1].axes[0]=0');
  const turned = Math.abs(a.yaw - b.yaw) > 0.4;
  [a, b] = await hold('__pads[1].axes[1]=-1', '__pads[1].axes[1]=0');
  const up = b.pitch > a.pitch + 0.2;
  [a, b] = await hold('__pads[1].axes[2]=1', '__pads[1].axes[2]=0');
  const slid = Math.hypot(a.x - b.x, a.z - b.z) > 0.8;
  [a, b] = await hold('__pads[1].buttons[5]={pressed:true,value:1}', '__pads[1].buttons[5]={pressed:false,value:0}');
  const near = b.dist < a.dist * 0.75;
  [a, b] = await hold('__pads[1].buttons[4]={pressed:true,value:1}', '__pads[1].buttons[4]={pressed:false,value:0}');
  ok('sticks turn, tilt and slide, shoulder buttons zoom', turned && up && slid && near && b.dist > a.dist * 1.3);
}
await shot('photo');
{
  const dl = pg.waitForEvent('download', { timeout: 8000 });
  await btn(0, 1);
  ok('the A button saves a picture', /^beach-beasts-.*\.png$/.test((await dl).suggestedFilename()));
}
await btn(1, 1);
const paused = await run('__cap.mode');
await btn(9, 1);
ok('B goes back, Start resumes', paused === 'pause' && (await run('__cap.mode')) === 'match');
await run('window.__p1=__pads[1];__pads[1]=null');
await adv(0.6);
await shot('unplugged');
ok('unplugging pauses the match', (await run('__cap.mode')) === 'pause');
await run('window.__p1.index=4;__pads[1]=null;__pads[4]=window.__p1');
await adv(0.3);
await btn(0);
await adv(0.4);
ok('plugging back in, even as a new number, resumes', (await run('__cap.mode')) === 'match');
await run('__p1.axes[1]=1');
const z0 = await run('__cap.world.players.map(p=>p.p.z)');
await adv(0.6);
const z1 = await run('__cap.world.players.map(p=>p.p.z)');
ok(
  'controller 2 works again',
  z1.some((z: number, i: number) => Math.abs(z - z0[i]) > 0.3),
);
// Sandcastles for two: the second pad joins, then both are worked by the computer's judgement, but only through sticks and buttons.
await pg.reload();
await pg.waitForFunction('window.__cap');
await adv(0.5);
await btn(0);
await adv(0.4);
{
  const row = await run("__cap.ui.items.findIndex(q=>q.label==='Sandcastles')");
  for (let k = 0; k < row; k++) await btn(13);
  await btn(0);
  await adv(1);
  await btn(0, 1);
  await adv(0.3);
  ok('a second controller joins Sandcastles', (await run('__cap.world.players.filter(p=>p.human>=0).length')) === 2);
  await run(`(()=>{const c=__cap,map={jump:0,touch:1,hit:2,set:3,dive:5,special:4};
    for(let f=0;f<9000&&c.mode==='match';f++){
      for(const d of [0,1]){
        const q=c.world.players.find(x=>x.human===d),i=c.world.ai.think(q,1/60),g=__pads[d];
        g.axes=[i.mx,i.mz,0,0];
        {const h=q.state==='air';g.buttons[6]={pressed:h,value:+h}}
        for(const k in map)g.buttons[map[k]]={pressed:!!i[k],value:+!!i[k]};
      }
      c.advance(1/60);
    }
    for(const g of __pads){g.axes=[0,0,0,0];g.buttons=g.buttons.map(()=>({pressed:false,value:0}))}})()`);
  await adv(1);
  await shot('castles');
  const [best, mine, theirs] = await run(
    "[JSON.parse(localStorage.getItem('beach-beasts')).pairForts,...__cap.world.players.map(p=>p.stats.touches)]",
  );
  ok('the two of them knock castles down together', best > 0 && mine > 3 && theirs > 3);
}
console.log('errors', errs);
await br.close();
