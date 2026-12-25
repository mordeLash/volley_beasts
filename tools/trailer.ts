// Films the 30-second trailer: real play, cut to the beat of the beach song (112 beats a minute, so 14 bars are exactly 30 seconds).
// Usage: node tools/trailer.ts            1080p at 60 frames a second, into trailer/
//        node tools/trailer.ts preview    small and rough, into .cache/trailer
//        node tools/trailer.ts shot 3 5   films only these shots again, then cuts everything
import { chromium, type Browser, type Page } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const args = process.argv.slice(2),
  small = args.includes('preview'),
  again = args.includes('shot') ? args.filter((a) => /^\d+$/.test(a)).map(Number) : null,
  FPS = small ? 15 : 60,
  W = small ? 640 : 1920,
  H = small ? 360 : 1080,
  C = small ? '.cache/trailer/preview' : '.cache/trailer/full',
  OUT = small ? `${C}/trailer.mp4` : 'trailer/beach-beasts-trailer.mp4',
  BEAT = 60 / 112;
mkdirSync(C, { recursive: true });
if (!small) mkdirSync('trailer', { recursive: true });

interface Cut {
  beats: number;
  query: string;
  /** What has to happen, as the page's log words it, who does it, and what must follow within a second and a half. */
  ev: string;
  who?: string;
  then?: string;
  serve?: string;
  /** On which beat of the shot it happens. */
  hit: number;
  /** Speed before and after it. */
  speed: [number, number];
  /** The game's own camera, or one that follows whoever does it: distance, height it looks at, turn (+ is from behind them), and how far right of centre they stand. */
  cam: 'match' | 'select' | { on: 'who' | 'net'; dist: number; y: number; yaw: number; right?: number };
  html: string;
  /** Titles that wait for a beat. */
  late?: number;
  castles?: boolean;
}
const beast = (name: string, title: string, special: string, color: string): string =>
    `<div class="slab" style="background:${color}"></div><div class="who"><b>${name}</b><span>${title}</span></div><div class="spc">${special}</div>`,
  line = (t: string): string => `<div class="line">${t}</div>`,
  move = (t: string): string => `<div class="move">${t}</div>`;
const CUTS: Cut[] = [
  {
    beats: 8,
    query: 'seed=33&venue=sunset&styles=1,0,4,0',
    ev: 'spike',
    who: 'capybara',
    then: 'point kill',
    hit: 4,
    speed: [0.5, 0.7],
    cam: { on: 'who', dist: 7.8, y: 1.75, yaw: 0.55 },
    late: 4,
    html: '<div class="logo big slam">Beach<b>Beasts</b></div>',
  },
  {
    beats: 4,
    query: 'seed=8&venue=beach',
    ev: 'spike*',
    who: 'capybara',
    then: 'point',
    hit: 1.5,
    speed: [0.62, 0.75],
    cam: { on: 'who', dist: 7.3, y: 1.12, yaw: 0.5, right: 1.45 },
    html: beast('Capy', 'The Unbothered', 'Zen Drop', '#ff8a3d'),
  },
  {
    beats: 4,
    query: 'seed=21&venue=night&styles=6,6,7,7',
    ev: 'spike*',
    who: 'platypus',
    then: 'point kill',
    hit: 1.5,
    speed: [0.62, 0.75],
    cam: { on: 'who', dist: 7.3, y: 1.12, yaw: 0.5, right: 1.45 },
    html: beast('Plato', 'The Trickster', 'Banana Curve', '#14a89a'),
  },
  {
    beats: 4,
    query: 'seed=9&venue=snow&styles=5,5,5,5',
    ev: 'spike*',
    who: 'penguin',
    then: 'point',
    hit: 1.5,
    speed: [0.8, 1],
    cam: { on: 'who', dist: 7.3, y: 1.12, yaw: 0.5, right: 1.45 },
    html: beast('Pip', 'The Slider', 'Icy Spike', '#3b7cf0'),
  },
  {
    beats: 4,
    query: 'seed=12&venue=gym',
    ev: 'spike*',
    who: 'panda',
    then: 'point kill',
    hit: 1.5,
    speed: [0.62, 0.75],
    cam: { on: 'who', dist: 7.3, y: 1.12, yaw: 0.5, right: 1.45 },
    html: beast('Bao', 'The Wall', 'Bamboo Cannon', '#58b045'),
  },
  {
    beats: 4,
    query: 'seed=50&venue=beach',
    ev: 'block',
    then: 'point block',
    hit: 2,
    speed: [0.7, 0.8],
    cam: { on: 'net', dist: 7.6, y: 1.75, yaw: -0.5 },
    html: line('Stuff it.'),
  },
  {
    beats: 4,
    query: 'seed=70&venue=sunset',
    ev: 'block',
    then: 'point tool',
    hit: 2,
    speed: [0.7, 0.8],
    cam: { on: 'net', dist: 7.6, y: 1.75, yaw: 0.5 },
    html: line('Or go off the hands.'),
  },
  {
    beats: 2,
    query: 'seed=90&venue=night',
    ev: 'serve',
    serve: 'jump',
    hit: 1,
    speed: [1, 1],
    cam: { on: 'who', dist: 6.8, y: 1.5, yaw: -0.5 },
    html: move('Jump serve'),
  },
  {
    beats: 2,
    query: 'seed=110&venue=beach&styles=2,4,3,1',
    ev: 'tip',
    then: 'point tip',
    hit: 1,
    speed: [1, 1],
    cam: { on: 'who', dist: 6.4, y: 1.4, yaw: 0.5 },
    html: move('Tip'),
  },
  {
    beats: 2,
    query: 'seed=40&venue=gym',
    ev: 'jumpset',
    hit: 1,
    speed: [1, 1],
    cam: { on: 'who', dist: 6.4, y: 1.4, yaw: 0.5 },
    html: move('Fake set'),
  },
  {
    beats: 2,
    query: 'seed=5&venue=snow',
    ev: 'dig',
    hit: 1,
    speed: [1, 1],
    cam: { on: 'who', dist: 6, y: 0.7, yaw: -0.3 },
    html: move('Dive'),
  },
  {
    beats: 4,
    query: 'seed=17&venue=sunset&styles=8,8,8,8',
    ev: 'jousted',
    hit: 2.5,
    speed: [1, 1],
    cam: { on: 'net', dist: 6.4, y: 1.7, yaw: 0.35 },
    html: line('Win it at the net.'),
  },
  { beats: 4, query: '', ev: 'crash', hit: 1, speed: [1, 1], cam: 'match', castles: true, html: line('Smash some castles.') },
  {
    beats: 8,
    query: 'seed=5',
    ev: '',
    hit: 0,
    speed: [1, 1],
    cam: 'select',
    html: '<div class="end"><div class="logo big slam">Beach<b>Beasts</b></div><div class="tags"><p>1 to 4 players</p><p>Controllers or keyboard</p><p>Plays in your browser</p></div></div>',
  },
];
const CSS = `
#ui{opacity:0!important}
#tr{position:fixed;inset:0;z-index:99;pointer-events:none;overflow:hidden;font-family:'Lilita One','Segoe UI Black',sans-serif;color:#fff;font-size:1vh;--ink:#17305c;--sun:#ffcf33}
#tr .logo{font-size:25em;line-height:.82;position:absolute;left:0;right:0;top:20vh}
#tr .slam{animation:slam .34s cubic-bezier(.2,.9,.3,1) both}
@keyframes slam{0%{transform:scale(2.6) rotate(-7deg);opacity:0}55%{transform:scale(.93) rotate(1deg);opacity:1}100%{transform:none}}
#tr .slab{position:absolute;left:-6vw;bottom:7vh;width:62vw;height:25vh;transform:skewX(-14deg);border:.8em solid var(--ink);animation:sl .3s cubic-bezier(.1,.9,.3,1) both}
@keyframes sl{from{transform:translateX(-70vw) skewX(-14deg)}}
#tr .who{position:absolute;left:5vw;bottom:9.8vh;animation:sl2 .36s .07s cubic-bezier(.1,.9,.3,1) both}
@keyframes sl2{from{transform:translateX(-60vw)}}
#tr .who b,#tr .line,#tr .move,#tr .spc{font-weight:400;-webkit-text-stroke:.12em var(--ink);paint-order:stroke fill}
#tr .who b{display:block;font-size:15em;line-height:.95}
#tr .who span{display:block;margin-top:.45em;font:800 4.4em/1.1 Nunito,'Segoe UI',sans-serif}
#tr .spc{position:absolute;left:31vw;bottom:16vh;font-size:7em;color:var(--sun);width:26vw;text-align:center;line-height:1;transform:rotate(-4deg);animation:pop .3s .8s cubic-bezier(.2,1.6,.4,1) both}
@keyframes pop{from{transform:scale(0) rotate(-4deg)}}
#tr .line{position:absolute;left:0;right:0;bottom:9vh;text-align:center;font-size:12.5em;line-height:1;animation:up .3s .1s cubic-bezier(.2,1.3,.4,1) both}
@keyframes up{from{transform:translateY(40vh)}}
#tr .move{position:absolute;left:5vw;bottom:8vh;font-size:14em;line-height:1;color:var(--sun);transform:rotate(-3deg);animation:mv .2s cubic-bezier(.1,.9,.3,1) both}
@keyframes mv{from{transform:translateX(-60vw) rotate(-3deg)}}
#tr .end .logo{top:4vh;font-size:15.5em;line-height:1}#tr .end .logo b{display:inline;font-size:1em;margin-left:.25em}
#tr .tags{position:absolute;left:0;right:0;bottom:5vh;display:flex;justify-content:center;gap:2.4em}
#tr .tags p{margin:0;font:800 4.6em/1 Nunito,'Segoe UI',sans-serif;background:#13284f;border-radius:.6em;padding:.55em .8em;animation:pop2 .3s cubic-bezier(.2,1.6,.4,1) both}
#tr .tags p:nth-child(1){animation-delay:1.07s}#tr .tags p:nth-child(2){animation-delay:1.61s}#tr .tags p:nth-child(3){animation-delay:2.14s}
@keyframes pop2{from{transform:scale(0)}}
#tr .flash{position:absolute;inset:0;background:#fff;animation:fl .22s both}
@keyframes fl{from{opacity:.55}to{opacity:0}}
`;
const FX: Record<string, [string, number]> = {
  spike: ['spike', 1.1],
  serve: ['spike', 0.8],
  bump: ['bump', 0.6],
  joust: ['strain', 0.8],
  jousted: ['spike', 1.1],
  dig: ['bump', 1],
  set: ['set', 0.7],
  jumpset: ['set', 1],
  tip: ['tip', 1],
  roll: ['bump', 0.8],
  block: ['block', 1.1],
  dive: ['dive', 0.8],
  crash: ['sand', 1],
};
type Fx = { t: number; k: string; p: number };
const URL0 = pathToFileURL(resolve('dist/index.html')).href + '?capture=1&noreplay=1';

/** A page on the film's own clock: timers and animations move only when a frame is drawn, and chance is the same every time. */
async function stage(br: Browser): Promise<Page> {
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await pg.addInitScript(() => {
    let now = 0,
      id = 1e6,
      s = 12345,
      due: { at: number; id: number; f: () => void }[] = [];
    Math.random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    Date.now = () => 1766600000000;
    const at = new WeakMap<Animation, number>(),
      w = window as any;
    w.setTimeout = (f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
      due.push({ at: now + ms, id: ++id, f: () => f(...a) });
      return id;
    };
    w.clearTimeout = (n: number) => {
      due = due.filter((d) => d.id !== n);
    };
    w.__film = (ms: number) => {
      now += ms;
      const go = due.filter((d) => d.at <= now);
      due = due.filter((d) => d.at > now);
      go.forEach((d) => d.f());
      for (const a of document.getAnimations()) {
        const t = (at.get(a) ?? 0) + ms,
          end = Number(a.effect?.getComputedTiming().endTime ?? 0);
        at.set(a, t);
        try {
          if (t >= end && end !== Infinity) a.finish();
          else {
            a.pause();
            a.currentTime = t;
          }
        } catch {
          /* already gone */
        }
      }
    };
  });
  return pg;
}
async function open(br: Browser, q: Cut, query: string): Promise<Page> {
  const pg = await stage(br);
  await pg.goto(URL0 + (query ? '&demo=1&' + query : ''));
  await pg.waitForFunction('window.__cap');
  await pg.evaluate(
    ([castles, hype]) => {
      const c = (window as any).__cap;
      if (castles) {
        c.castles();
        const w = c.world,
          st = w.step.bind(w);
        w.step = () => st([w.ai.think(w.players[0], 1 / 120)]);
      }
      if (hype) c.world.players.forEach((p: any) => (p.hype = 100));
    },
    [!!q.castles, q.ev.includes('*')] as const,
  );
  return pg;
}
/** Plays matches without drawing until the wanted moment turns up, and says when, and who did it. */
async function find(br: Browser, q: Cut): Promise<{ query: string; at: number; who: number }> {
  for (let more = 0; more < 40; more++) {
    const query = q.query.replace(/seed=(\d+)/, (_m, n) => 'seed=' + (+n + more)),
      pg = await open(br, q, query),
      got: { at: number; who: number } = await pg.evaluate(
        ([ev, who, then, serve]) => {
          const c = (window as any).__cap;
          let seen = 0,
            at = -1,
            id = 0,
            left = 0,
            ok = !then;
          for (let i = 0; i < 9000; i++) {
            c.skip(1 / 60);
            const w = c.world;
            for (; seen < c.log.length; seen++) {
              const e = c.log[seen],
                by = w.players[w.lastPlayer];
              if (at >= 0) ok ||= e.startsWith(then);
              else if (e === ev && w.time > 2.5 && (!who || by?.c.id === who) && (!serve || by?.serve?.kind === serve)) {
                at = w.time;
                id = w.lastPlayer;
                left = 95;
              }
            }
            if (at >= 0 && --left <= 0) {
              if (ok) return { at, who: id };
              at = -1;
            }
          }
          return { at: -1, who: 0 };
        },
        [q.ev, q.who ?? '', q.then ?? '', q.serve ?? ''] as const,
      );
    await pg.close();
    if (got.at >= 0) return { query, ...got };
  }
  throw new Error('never saw ' + q.ev + ' by ' + q.who);
}
async function film(br: Browser, i: number, n: number): Promise<void> {
  const q = CUTS[i],
    t0 = Date.now(),
    fx: Fx[] = [],
    head = Math.round(q.hit * BEAT * FPS);
  let pg: Page,
    run = 0,
    what = '',
    when = 0;
  if (q.ev) {
    const memo = `.cache/trailer/find-${i}.json`,
      key = JSON.stringify([q.query, q.ev, q.who, q.then, q.serve]);
    let f = existsSync(memo) ? JSON.parse(readFileSync(memo, 'utf8')) : null;
    if (f?.key !== key) {
      f = { key, ...(await find(br, q)) };
      writeFileSync(memo, JSON.stringify(f));
    }
    when = f.at;
    what = `${f.query} at ${f.at.toFixed(1)}s`;
    const ready = async (): Promise<Page> => {
      const p = await open(br, q, f.query);
      await p.evaluate(
        ([t, cam, who]) => {
          const w = window as any,
            c = w.__cap;
          while (c.world.time < t) c.skip(1 / 60);
          let x = NaN,
            z = 0,
            y = 0;
          // Set before every frame: glides after its subject and creeps in until the moment.
          w.__aim = (dt: number, left: number): void => {
            if (typeof cam === 'string') return;
            const p = c.world.players[who],
              s = p.side,
              yaw = cam.yaw * s,
              net = cam.on === 'net',
              k = isNaN(x) ? 1 : 1 - Math.exp(-(left > 0 ? 7 : 1.6) * dt),
              r = cam.right ?? 0,
              tx = (net ? s * 0.25 : p.p.x) - Math.cos(yaw) * r,
              tz = p.p.z * (net ? 0.9 : 1) + Math.sin(yaw) * r,
              ty = cam.y + p.p.y * (net ? 0.35 : 0.6);
            x = k === 1 ? tx : x + (tx - x) * k;
            z += (tz - z) * k;
            y += (ty - y) * k;
            c.view.mode = 'photo';
            c.view.zoom = 0;
            c.view.ph = { x, y, z, yaw, pitch: 0.07, dist: cam.dist * (1 + 0.16 * Math.max(0, Math.min(1, left / 1.2))) };
          };
        },
        [f.at - 3, q.cam, f.who] as const,
      );
      return p;
    };
    // Once without filming, to count the frames up to the moment; then again from the right one.
    const step = `(sp)=>{const c=__cap;for(let k=0;k<${60 / FPS};k++){__aim(1/60,${f.at}-c.world.time);c.advance(sp/60)}}`,
      dry = await ready();
    const frames: number = await dry.evaluate(
      `(()=>{const step=${step},c=__cap,from=c.world.time;let n=0;while(n<2000&&c.world.time<${f.at}-0.012){step(${q.speed[0]});n++}return n})()`,
    );
    await dry.close();
    pg = await ready();
    run = Math.max(0, frames - head);
    await pg.evaluate(`(()=>{const step=${step};for(let k=0;k<${run};k++){step(${q.speed[0]});__film(${1000 / FPS})}})()`);
  } else {
    // The end card: all four in a row, showing off.
    pg = await open(br, q, q.query);
    await pg.evaluate("__cap.view.mode='select';__cap.view.picks=[0,1,2,3];for(let i=0;i<90;i++)__cap.advance(1/60)");
  }
  await pg.addStyleTag({ content: CSS });
  await pg.evaluate(
    ([late]) => {
      const d = document.createElement('div');
      d.id = 'tr';
      d.innerHTML = late ? '' : '<div class="flash"></div>';
      document.body.append(d);
      (window as any).__seen = (window as any).__cap.log.length;
    },
    [!!q.late || i === 0],
  );
  if (!q.late) await pg.evaluate((h) => document.querySelector('#tr')!.insertAdjacentHTML('beforeend', h), q.html);
  await pg.evaluate('document.fonts.ready.then(()=>1)');
  const ff = spawn(
      'ffmpeg',
      `-y -loglevel error -f image2pipe -framerate ${FPS} -c:v mjpeg -i - -c:v libx264 -preset veryfast -crf 14 -pix_fmt yuv420p -r ${FPS} ${C}/${i}.mp4`.split(
        ' ',
      ),
      { stdio: ['pipe', 'inherit', 'inherit'] },
    ),
    done = new Promise((r) => ff.on('close', r));
  for (let k = 0; k < n; k++) {
    if (q.late && k === Math.round(q.late * BEAT * FPS))
      await pg.evaluate((h) => document.querySelector('#tr')!.insertAdjacentHTML('beforeend', '<div class="flash"></div>' + h), q.html);
    const evs: string[] = await pg.evaluate(
      ([sub, dt, ms, at]) => {
        const w = window as any;
        for (let j = 0; j < sub; j++) {
          w.__aim?.(1 / 60, at - w.__cap.world.time);
          w.__cap.advance(dt);
        }
        w.__film(ms);
        const out = w.__cap.log.slice(w.__seen);
        w.__seen = w.__cap.log.length;
        return out;
      },
      [60 / FPS, (q.ev ? q.speed[k < head ? 0 : 1] : 1) / 60, 1000 / FPS, when] as const,
    );
    for (const e of evs) {
      const f = FX[e.replace('*', '').split(' ')[0]];
      if (q.ev && f) fx.push({ t: k / FPS, k: f[0], p: f[1] });
      if (q.ev && e.startsWith('point')) fx.push({ t: k / FPS, k: 'cheer', p: 0.7 });
    }
    const shot = await pg.screenshot({ type: 'jpeg', quality: 93 });
    if (!ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  writeFileSync(`${C}/${i}.json`, JSON.stringify({ n, fx }));
  await pg.close();
  console.log(`shot ${i}`, `${q.ev} ${q.who ?? ''}`, what, `${n} frames ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
// Every cut falls on a beat, counted from the start so that rounding never adds up.
const edge = [0];
let beats = 0;
for (const q of CUTS) edge.push(Math.round((beats += q.beats) * BEAT * FPS));
const jobs = CUTS.map((_, i) => i).filter((i) => (again ? again.includes(i) : true)),
  launch = (): Promise<Browser> =>
    chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(
  [0, 1].map(async () => {
    const br = await launch();
    for (let i = jobs.shift(); i !== undefined; i = jobs.shift()) await film(br, i, edge[i + 1] - edge[i]);
    await br.close();
  }),
);
// The sound: the game's own band, its effects where they happen, and a thump under every title.
const fx: Fx[] = [];
CUTS.forEach((q, i) => {
  const t = edge[i] / FPS;
  for (const e of JSON.parse(readFileSync(`${C}/${i}.json`, 'utf8')).fx) fx.push({ ...e, t: t + e.t });
  if (i) fx.push({ t: Math.max(0, t - 0.12), k: 'whoosh', p: 0.7 });
  if (q.late) fx.push({ t: t + q.late * BEAT, k: 'block', p: 1 });
});
const last = edge[CUTS.length - 1] / FPS;
fx.push({ t: last, k: 'block', p: 1 }, { t: last + 0.1, k: 'cheer', p: 1.1 }, { t: last + 2.4, k: 'cheer', p: 1 });
const secs = edge[CUTS.length] / FPS,
  LEAD = 0.05, // the band's first note
  br = await launch(),
  pg = await br.newPage();
await pg.goto(URL0);
await pg.waitForFunction('window.__cap');
const b64: string = await pg.evaluate(
  async ([secs, f]) => {
    const a = new (window as any).__cap.Audio(),
      b: AudioBuffer = await a.film(secs, f),
      n = b.length,
      o = new Int16Array(n * 2);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) o[i * 2 + c] = Math.max(-1, Math.min(1, d[i])) * 32000;
    }
    const u = new Uint8Array(o.buffer);
    let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  },
  [secs + LEAD + 1.2, fx.map((e) => ({ ...e, t: e.t + LEAD }))] as const,
);
await br.close();
writeFileSync(`${C}/sound.raw`, Buffer.from(b64, 'base64'));
writeFileSync(`${C}/list.txt`, CUTS.map((_, i) => `file '${i}.mp4'`).join('\n'));
execFileSync('ffmpeg', [
  ...`-y -loglevel error -f concat -safe 0 -i ${C}/list.txt -ss ${LEAD} -f s16le -ar 44100 -ac 2 -i ${C}/sound.raw`.split(' '),
  ...`-c:v libx264 -preset ${small ? 'veryfast' : 'medium'} -crf 22 -pix_fmt yuv420p -r ${FPS}`.split(' '),
  '-af',
  `loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=out:st=${(secs - 0.9).toFixed(2)}:d=0.9`,
  ...`-ar 48000 -c:a aac -b:a 192k -t ${secs} -movflags +faststart ${OUT}`.split(' '),
]);
console.log('trailer', secs.toFixed(2), 's', OUT);
