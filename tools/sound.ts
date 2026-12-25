// Renders every song and sound effect offline and prints how loud each one is. Usage: node tools/sound.ts [outFolder: also keeps the songs as .wav]
import { chromium } from 'playwright-core';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2],
  C = '.cache/sound';
mkdirSync(C, { recursive: true });
if (out) mkdirSync(out, { recursive: true });
const br = await chromium.launch({ channel: 'chrome' }),
  pg = await br.newPage();
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1');
await pg.waitForFunction('window.__cap');
const render = async (song: string, fx: { t: number; k: string; p: number }[], secs: number, tension = 0): Promise<Buffer> =>
  Buffer.from(
    await pg.evaluate(
      async ([song, fx, secs, tension]) => {
        const a = new (window as any).__cap.Audio();
        if (song) a.place(song);
        else
          a.band = () => {
            a.next += 1;
          };
        a.intensity = tension;
        const b: AudioBuffer = await a.film(secs, fx),
          n = b.length,
          o = new Int16Array(n * 2),
          l = b.getChannelData(0),
          r = b.getChannelData(1);
        for (let i = 0; i < n; i++) {
          o[i * 2] = Math.max(-1, Math.min(1, l[i])) * 32767;
          o[i * 2 + 1] = Math.max(-1, Math.min(1, r[i])) * 32767;
        }
        const u = new Uint8Array(o.buffer);
        let s = '';
        for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
        return btoa(s);
      },
      [song, fx, secs, tension] as const,
    ),
    'base64',
  );
const loud = (b: Buffer): { lufs: number; max: number; peak: number } => {
  writeFileSync(`${C}/a.raw`, b);
  const e = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', `${C}/a.raw`, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8' },
  ).stderr;
  const M = [...e.matchAll(/M:\s*(-?[\d.]+)/g)].map((m) => +m[1]);
  return {
    lufs: +(e.match(/I:\s+(-?[\d.]+) LUFS\s+Threshold/)?.[1] ?? NaN),
    max: Math.max(...M),
    peak: +(e.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1] ?? NaN),
  };
};
console.log('songs (loudness, loudest moment, peak), calm then in a long rally');
for (const s of ['beach', 'sunset', 'night', 'snow', 'gym', 'castles', 'training', 'showdown']) {
  const a = await render(s, [], 18),
    b = await render(s, [], 18, 0.9),
    A = loud(a),
    B = loud(b);
  console.log(s.padEnd(8), A.lufs, A.max, A.peak, '|', B.lufs, B.max, B.peak);
  if (out) {
    writeFileSync(`${C}/a.raw`, a);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', `${C}/a.raw`, `${out}/${s}.wav`]);
  }
}
console.log('effects (loudest moment, peak)');
const rows: [string, number, number][] = [];
for (const k of [
  'spike',
  'bump',
  'set',
  'tip',
  'block',
  'net',
  'tape',
  'sand',
  'whistle',
  'whistle2',
  'cheer',
  'aww',
  'move',
  'ok',
  'back',
  'jump',
  'dive',
  'special',
  'perfect',
  'whoosh',
  'post',
  'clap',
  'rocket',
]) {
  const L = loud(await render('', [{ t: 0.6, k, p: 0.8 }], 5));
  rows.push([k, L.max, L.peak]);
}
rows.sort((a, b) => b[1] - a[1]);
console.log(rows.map((r) => `${r[0]} ${r[1]} ${r[2]}`).join('\n'));
await br.close();
