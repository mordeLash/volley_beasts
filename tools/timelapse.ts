// Builds the "making of" film: for every saved version, the code that changed and then that version being played.
// Clips are cached in .cache/timelapse, so only new versions are recorded. Usage: node tools/timelapse.ts [v0.3 | reel | short]
import { inTheWay, type Shot } from '../src/replaycam.ts';
import { chromium, type Page } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
interface Scene {
  /** Commit to compare the code with, instead of the version before. */ from?: string;
  query: string;
  /** What an earlier visit saved. */ store?: object;
  /** Label at the top, when the bottom of the picture matters. */ top?: boolean;
  skip: number;
  dur: number;
  js?: string;
  speed?: number;
  /** Its best moment, in seconds. */ pic?: number;
}
interface Ver {
  v: string;
  title: string;
  at: string;
  loc: number;
  notes: string[];
}
const FPS = 30,
  W = 1280,
  H = 720,
  C = '.cache/timelapse';
mkdirSync(C, { recursive: true });
mkdirSync('timelapse', { recursive: true });
const list: Ver[] = JSON.parse(readFileSync('versions/versions.json', 'utf8')),
  only = process.argv[2]?.replace('only=', '');
const match = (skip = 3, dur = 6.5, seed = 7): Scene => ({ query: `demo=1&seed=${seed}`, skip, dur }),
  SCENES: Record<string, Scene[]> = {
    'v0.1': [match(3, 6)],
    'v0.2': [match(3, 6)],
    'v0.3': [
      { query: 'seed=5', skip: 1, dur: 2 },
      { query: 'demo=1&seed=7', skip: 0.5, dur: 2, js: "__cap.view.mode='select';__cap.view.picks=[0,2]" },
      match(3.4, 6),
    ],
    'v0.4': [{ query: 'lesson=2', skip: 1.6, dur: 2.2 }, match(3, 5.5, 11)],
  };
try {
  Object.assign(SCENES, JSON.parse(readFileSync('tools/timelapse-scenes.json', 'utf8')));
} catch {
  /* optional */
}
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const color = (l: string): string =>
  esc(l).replace(
    /(\/\/.*$|\/\*.*?\*\/)|('(?:[^'\\]|\\.)*'|`[^`]*`)|\b(const|let|function|return|if|else|for|while|class|export|import|from|new|this|private|interface|type|switch|case|break|of|in|void|number|string|boolean)\b|\b(\d+(?:\.\d+)?)\b/g,
    (m, c, s, k, n) =>
      c
        ? `<i style="color:#7f93b8">${m}</i>`
        : s
          ? `<i style="color:#ffd58a">${m}</i>`
          : k
            ? `<i style="color:#7fd6ff">${m}</i>`
            : n
              ? `<i style="color:#ff9fb0">${m}</i>`
              : m,
  );

// Versions with an empty scene list, such as small fixes, are left out of the film.
const total = list.length;
list.splice(0, list.length, ...list.filter((r) => !SCENES[r.v] || SCENES[r.v].length));
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
class Clip {
  ff;
  n = 0;
  fx: { t: number; k: string; p: number }[] = [];
  private file: string;
  constructor(file: string) {
    this.file = file;
    this.ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        '' + FPS,
        '-c:v',
        'mjpeg',
        '-i',
        '-',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-r',
        '' + FPS,
        file,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
  }
  async frame(pg: Page): Promise<void> {
    const b = await pg.screenshot({ type: 'jpeg', quality: 88 });
    if (!this.ff.stdin.write(b)) await new Promise((r) => this.ff.stdin.once('drain', r));
    this.n++;
  }
  async end(): Promise<void> {
    this.ff.stdin.end();
    await new Promise((r) => this.ff.on('close', r));
    writeFileSync(this.file.replace('.mp4', '.json'), JSON.stringify({ n: this.n, fx: this.fx }));
  }
}
const FX: Record<string, [string, number]> = {
  spike: ['spike', 1],
  serve: ['spike', 0.7],
  bump: ['bump', 0.7],
  joust: ['strain', 0.8],
  jousted: ['spike', 1],
  dig: ['bump', 0.9],
  set: ['set', 0.8],
  jumpset: ['set', 0.8],
  tip: ['tip', 0.8],
  roll: ['bump', 0.8],
  stand: ['spike', 0.5],
  block: ['block', 1],
  point: ['cheer', 0.8],
  dive: ['dive', 0.8],
};
const label = (r: Ver, i: number): string =>
  `<div style="position:fixed;left:28px;bottom:26px;z-index:99;font:800 19px 'Segoe UI',sans-serif;color:#fff;background:#13284fe8;border-radius:16px;padding:13px 22px 14px;box-shadow:0 5px 0 #0b1a38"><div style="font:900 34px/1.1 'Segoe UI Black','Segoe UI',sans-serif;color:#ffcf33">${r.v}<span style="color:#fff;margin-left:13px">${esc(r.title)}</span></div><div style="opacity:.85;margin-top:3px">${r.at.slice(11)} &nbsp;·&nbsp; ${r.loc.toLocaleString('en')} lines of code</div><div style="display:flex;gap:6px;margin-top:9px">${list.map((_, k) => `<span style="height:6px;flex:1;min-width:12px;border-radius:9px;background:${k <= i ? '#ffcf33' : '#ffffff40'}"></span>`).join('')}</div></div>`;

/** A page whose timers and animations run on the film's clock. Drawing a frame takes longer than the frame lasts, so on the real clock every word on screen would be gone in a blink. */
async function stage(): Promise<Page> {
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.addInitScript(() => {
    let now = 0,
      id = 1e6,
      due: { at: number; id: number; f: () => void }[] = [];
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
async function record(r: Ver, i: number): Promise<void> {
  const file = `${C}/${r.v}.mp4`;
  if (existsSync(file) && existsSync(file.replace('.mp4', '.json')) && only !== r.v) return;
  const t0 = Date.now(),
    clip = new Clip(file),
    prev = SCENES[r.v]?.[0]?.from ?? (i ? list[i - 1].v : '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
  // 1. The code
  const diff = execFileSync('git', ['diff', '--unified=0', prev, r.v, '--', 'src', 'tests', 'tools'], {
      encoding: 'utf8',
      maxBuffer: 1e8,
    }).split('\n'),
    rows: string[] = [];
  let files = 0,
    add = 0;
  for (const l of diff) {
    if (l.startsWith('+++ ')) {
      files++;
      rows.push(`<h4>${esc(l.slice(6))}</h4>`);
    } else if (l[0] === '+') {
      add++;
      if (l.length > 3) rows.push(`<div>${color(l.slice(1, 190))}</div>`);
    }
  }
  const keep = rows.length > 620 ? rows.filter((x, k) => x.startsWith('<h4') || k % Math.ceil(rows.length / 620) === 0) : rows;
  const cp = await br.newPage({ viewport: { width: W, height: H } });
  await cp.setContent(
    `<body style="margin:0;background:#0d1730;overflow:hidden"><style>div{font:14px/20px Consolas,monospace;color:#dfe8ff;white-space:pre;padding-left:46px;border-left:4px solid #2fbf71}h4{font:800 17px Consolas,monospace;color:#ffcf33;margin:18px 0 6px 28px}i{font-style:normal}</style><section id="s" style="padding:60px 0">${keep.join('')}</section><aside style="position:fixed;right:36px;top:30px;text-align:right;font:900 54px/1 'Segoe UI Black',sans-serif;color:#3ddc84;text-shadow:0 0 24px #0d1730,0 0 24px #0d1730">+${add.toLocaleString('en')}<p style="font:800 19px 'Segoe UI';color:#fff;margin:6px 0">lines in ${files} files</p></aside>${label(r, i)}</body>`,
  );
  const N = Math.round(FPS * Math.min(2.6, 1.2 + keep.length / 260)),
    hgt: number = await cp.evaluate('document.getElementById("s").scrollHeight');
  clip.fx.push({ t: 0, k: 'whoosh', p: 1 });
  for (let k = 0; k < N; k++) {
    const u = k / (N - 1),
      e = u * u * (3 - 2 * u);
    await cp.evaluate(
      (y) => {
        (document.getElementById('s') as HTMLElement).style.transform = `translateY(${-y}px)`;
      },
      Math.max(0, hgt - H) * e,
    );
    await clip.frame(cp);
  }
  await cp.close();
  // 2. The game at that version
  clip.fx.push({ t: clip.n / FPS, k: 'ok', p: 1 });
  for (const s of SCENES[r.v] ?? [match()]) {
    const pg = await stage();
    if (s.store) await pg.addInitScript((o) => localStorage.setItem('beach-beasts', o), JSON.stringify(s.store));
    await pg.goto(pathToFileURL(resolve(`versions/${r.v}/index.html`)).href + '?capture=1&' + s.query);
    await pg.waitForFunction('window.__cap');
    if (s.js) await pg.evaluate(s.js);
    await pg.evaluate(
      (n) => {
        const c = (window as any).__cap;
        for (let k = 0; k < n; k++) {
          c.advance(1 / 30);
          (window as any).__film(1000 / 30);
        }
      },
      Math.round(s.skip * 30),
    );
    await pg.evaluate(
      (h) => {
        const d = document.createElement('div');
        d.innerHTML = h;
        document.body.append(d);
      },
      s.query.includes('lesson') || s.top ? label(r, i).replace(/bottom:\s*\d+px/, 'top:26px') : label(r, i),
    );
    let seen: number = await pg.evaluate('__cap.log?.length ?? 0');
    for (let k = 0; k < s.dur * FPS; k++) {
      const ev: string[] = await pg.evaluate(
        ([dt, n]) => {
          const c = (window as any).__cap;
          c.advance(dt / 2);
          c.advance(dt / 2);
          (window as any).__film(dt * 1000);
          return c.log?.slice(n) ?? [];
        },
        [(s.speed ?? 1) / FPS, seen],
      );
      seen += ev.length;
      for (const e of ev) {
        const f = FX[e.replace('*', '').split(' ')[0]];
        if (f) clip.fx.push({ t: clip.n / FPS, k: f[0], p: f[1] });
      }
      await clip.frame(pg);
    }
    await pg.close();
  }
  await clip.end();
  console.log(r.v, clip.n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
async function card(name: string, html: string, secs: number): Promise<void> {
  const pg = await stage();
  await pg.goto(pathToFileURL(resolve(`versions/${list[list.length - 1].v}/index.html`)).href + '?capture=1&seed=5');
  await pg.waitForFunction('window.__cap');
  await pg.evaluate('for(let i=0;i<40;i++)__cap.advance(1/30)');
  await pg.evaluate((h) => {
    document.querySelector('#ui')!.innerHTML = h;
  }, html);
  const c = new Clip(`${C}/${name}.mp4`);
  for (let k = 0; k < secs * FPS; k++) {
    await pg.evaluate('__cap.advance(1/30);__film(1000/30)');
    await c.frame(pg);
  }
  await c.end();
  await pg.close();
}
/** The best of the finished game: plays seeded matches until something worth seeing happens, then films the moments around it. */
async function reel(): Promise<void> {
  const z = list[list.length - 1],
    clip = new Clip(`${C}/reel.mp4`),
    url = pathToFileURL(resolve(`versions/${z.v}/index.html`)).href + '?capture=1&noreplay=1&demo=1&';
  const CUTS: [string, string, number][] = [
    ['seed=33&venue=sunset&styles=1,0,4,0', 'spike*', 0],
    ['seed=12&venue=gym', 'block', 0],
    ['seed=21&venue=night&styles=6,6,7,7', 'spike*', 1],
    ['seed=5&styles=2,4,3,1', 'dig', 1],
    ['seed=8&venue=gym', 'spike*', 0],
    ['seed=40&venue=sunset&wind=4', 'jumpset', 0],
    ['seed=17&venue=snow', 'jousted', 0],
    ['seed=9&venue=snow&styles=5,5,5,5', 'spike*', 1],
    ['seed=3&styles=8,8,8,8', 'spike*', 2],
  ];
  for (const [cut, [query, ev, nth]] of CUTS.entries()) {
    const open = async (query: string): Promise<Page> => {
      const pg = await stage();
      await pg.goto(url + query);
      await pg.waitForFunction('window.__cap');
      if (!ev.startsWith('joust')) await pg.evaluate('__cap.world.players.forEach((p)=>{p.hype=100})');
      return pg;
    };
    // Balance changes between versions move the good moments about, so look through a few matches for this one.
    let at = -1,
      found = query,
      side = 1;
    for (let more = 0; more < 14 && at < 0; more++) {
      found = query.replace(/seed=(\d+)/, (_m, n) => 'seed=' + (+n + more));
      const look = await open(found),
        got: { at: number; shots: Shot[] } = await look.evaluate(
          ([ev, nth]) => {
            // Remembers where everyone was around the moment, to pick the side nobody blocks.
            const c = (window as any).__cap,
              shots: Shot[] = [];
            let seen = 0,
              n = 0,
              at = -1,
              left = 0;
            for (let i = 0; i < 5400; i++) {
              c.skip(1 / 60);
              const w = c.world;
              shots.push({
                ball: { ...w.ball.p },
                far: 0,
                bodies: w.players.map((p: any) => ({ p: { ...p.p }, h: p.c.height, r: p.c.radius })),
              });
              if (at < 0 && shots.length > 87) shots.shift();
              for (; at < 0 && seen < c.log.length; seen++)
                if (c.log[seen] === ev && n++ === nth) {
                  at = w.time;
                  left = 50;
                }
              if (at >= 0 && --left <= 0) break;
            }
            return { at, shots };
          },
          [ev, nth] as const,
        );
      at = got.at;
      side = inTheWay(got.shots, 1) <= inTheWay(got.shots, -1) ? 1 : -1;
      await look.close();
    }
    if (at < 0) {
      console.log('reel: no', ev, 'near', query);
      continue;
    }
    const pg = await open(found);
    await pg.evaluate(
      ([t, close, side]) => {
        const c = (window as any).__cap;
        while (c.world.time < t) c.skip(1 / 60);
        c.ui.endHud();
        if (close) {
          c.view.mode = 'replay';
          c.view.replaySide = side;
        }
        for (let i = 0; i < 20; i++) c.advance(1 / 60);
        document.querySelectorAll('.vsc,.ann,.pop,.rush').forEach((e) => e.remove());
      },
      [at - 1.45, cut % 4 !== 0, side] as const,
    );
    let seen: number = await pg.evaluate('__cap.log.length');
    for (let k = 0; k < 2.3 * FPS; k++) {
      const evs: string[] = await pg.evaluate(
        ([dt, n]) => {
          const c = (window as any).__cap;
          c.advance(dt / 2);
          c.advance(dt / 2);
          (window as any).__film(dt * 1000);
          return c.log.slice(n);
        },
        [1 / FPS, seen] as const,
      );
      seen += evs.length;
      for (const e of evs) {
        const f = FX[e.replace('*', '').split(' ')[0]];
        if (f) clip.fx.push({ t: clip.n / FPS, k: f[0], p: f[1] });
      }
      await clip.frame(pg);
    }
    await pg.close();
  }
  await clip.end();
  console.log('reel', clip.n, 'frames');
}
/** Soundtrack from the game's own synthesiser, then everything into one file. */
async function sound(secs: number, fx: { t: number; k: string; p: number }[], parts: string, out: string): Promise<void> {
  const pg = await br.newPage();
  await pg.goto(pathToFileURL(resolve(`versions/${list[list.length - 1].v}/index.html`)).href + '?capture=1');
  await pg.waitForFunction('window.__cap');
  const b64: string = await pg.evaluate(
    async ([secs, f]) => {
      const a = new (window as any).__cap.Audio(),
        b: AudioBuffer = await a.film(secs, f),
        n = b.length,
        o = new Int16Array(n * 2),
        l = b.getChannelData(0),
        r = b.getChannelData(1);
      for (let i = 0; i < n; i++) {
        o[i * 2] = Math.max(-1, Math.min(1, l[i])) * 32000;
        o[i * 2 + 1] = Math.max(-1, Math.min(1, r[i])) * 32000;
      }
      const u = new Uint8Array(o.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    },
    [secs, fx] as const,
  );
  await pg.close();
  writeFileSync(`${C}/sound.raw`, Buffer.from(b64, 'base64'));
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    parts,
    '-f',
    's16le',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-i',
    `${C}/sound.raw`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-ar',
    '44100',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-shortest',
    '-movflags',
    '+faststart',
    `${C}/film.mp4`,
  ]);
  copyFileSync(`${C}/film.mp4`, `timelapse/${out}`);
}
/** Every version in about a minute: a flash of its code and its best moment, cut on the beat of the music. */
async function short(): Promise<void> {
  const beat = 60 / 112,
    read = (p: string): { n: number; fx: { t: number; k: string; p: number }[] } => JSON.parse(readFileSync(`${C}/${p}.json`, 'utf8')),
    files: string[] = [],
    fx: { t: number; k: string; p: number }[] = [];
  let beats = 0,
    done = 0;
  mkdirSync(`${C}/short`, { recursive: true });
  // The first note sounds 0.05 s in.
  const cut = (seg: string, from: number, n: number): void => {
    const f = `short/${files.length}.mp4`;
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-ss',
      from.toFixed(3),
      '-i',
      `${C}/${seg}.mp4`,
      '-frames:v',
      '' + n,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '' + FPS,
      `${C}/${f}`,
    ]);
    for (const e of read(seg).fx)
      if (e.k !== 'whoosh' && e.k !== 'ok' && e.t >= from && e.t < from + n / FPS - 0.05)
        fx.push({ ...e, t: +(done / FPS + e.t - from).toFixed(3) });
    files.push(f);
    done += n;
  };
  const until = (b: number): number => {
    beats += b;
    return Math.round((beats * beat + 0.05) * FPS) - done;
  };
  cut('intro', 0.2, until(4));
  for (const r of list) {
    const j = read(r.v),
      code = j.fx.find((e) => e.k === 'ok')?.t ?? 0,
      S = SCENES[r.v] ?? [match()],
      best = S.findIndex((q) => q.pic !== undefined),
      k = best < 0 ? S.length - 1 : best,
      s = S[k],
      n = until(2),
      flash = 7,
      len = (n - flash) / FPS,
      before = S.slice(0, k).reduce((a, q) => a + q.dur, 0);
    cut(r.v, Math.max(0, code * 0.45), flash);
    cut(r.v, code + before + Math.max(0, Math.min((s.pic ?? s.dur * 0.5) - len * 0.6, s.dur - len - 0.05)), n - flash);
  }
  const reelLen = read('reel').n / FPS,
    shots = Math.round(reelLen / 2.3);
  for (const k of [0, 3, 6, shots - 1]) cut('reel', k * 2.3 + 0.75, until(2));
  cut('outro', 0.1, until(8));
  writeFileSync(`${C}/short.txt`, files.map((f) => `file '${f}'`).join('\n'));
  fx.push({ t: done / FPS - 4.2, k: 'cheer', p: 1 });
  await sound(done / FPS, fx, `${C}/short.txt`, 'beach-beasts-in-a-minute.mp4');
  console.log('short film:', (done / FPS).toFixed(1), 's');
}
if (only === 'reel') await reel();
for (const [i, r] of list.entries()) if (!only || only === r.v) await record(r, i);
if (!only) {
  const a = list[0],
    z = list[list.length - 1],
    span = Math.round((+new Date(z.at) - +new Date(a.at)) / 6e4),
    big = 'position:absolute;left:0;right:0;text-align:center;color:#fff;-webkit-text-stroke:.09em #17305c;paint-order:stroke fill';
  await card(
    'intro',
    `<div class="scr ttl"><div class="logo big">Beach<b>Beasts</b></div><div class="tag go" style="font-size:2em">The making of, version by version</div></div>`,
    2.6,
  );
  await card(
    'outro',
    `<div class="scr ttl"><div class="logo big">Beach<b>Beasts</b></div><div class="tag go" style="font-size:1.9em">${total} versions, ${z.loc.toLocaleString('en')} lines, ${Math.floor(span / 60)} h ${span % 60} min<br>Every animal, sound and wave is code</div></div>`,
    4.5,
  );
  void big;
  await reel();
  const parts = ['intro', ...list.map((r) => r.v), 'reel', 'outro'],
    fx: { t: number; k: string; p: number }[] = [];
  let t = 0;
  for (const p of parts) {
    const j = JSON.parse(readFileSync(`${C}/${p}.json`, 'utf8'));
    for (const e of j.fx) fx.push({ ...e, t: +(t + e.t).toFixed(3) });
    t += j.n / FPS;
  }
  fx.push({ t: t - 4.4, k: 'cheer', p: 1 });
  writeFileSync(`${C}/list.txt`, parts.map((p) => `file '${p}.mp4'`).join('\n'));
  await sound(t, fx, `${C}/list.txt`, 'beach-beasts-timelapse.mp4');
  console.log('film:', t.toFixed(1), 's');
}
if (!only || only === 'short') await short();
await br.close();
