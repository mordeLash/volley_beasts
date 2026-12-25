// Writes PLAY.html (opens the newest version) and VERSIONS.html (every version with a picture, its notes and a play link).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
interface Ver {
  v: string;
  title: string;
  at: string;
  loc: number;
  notes: string[];
}
const list: Ver[] = JSON.parse(readFileSync('versions/versions.json', 'utf8')),
  last = list[list.length - 1],
  esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PIC: Record<string, string> = { 'v0.4': 'lesson=2', 'v0.7': 'demo=1&seed=7&venue=sunset' };
const scenes = JSON.parse(readFileSync('tools/timelapse-scenes.json', 'utf8'));
for (const r of list)
  if (!existsSync(`versions/${r.v}/shot.jpg`)) {
    if (scenes[r.v]?.length) {
      execFileSync('node', ['tools/pictures.ts', r.v], { stdio: 'inherit' });
      continue;
    }
    execFileSync(
      'node',
      ['tools/shot.ts', `versions/${r.v}/index.html`, `versions/${r.v}/shot`, PIC[r.v] ?? 'demo=1&seed=7', '4', '960x540'],
      { stdio: 'inherit' },
    );
    renameSync(`versions/${r.v}/shot-4.jpg`, `versions/${r.v}/shot.jpg`);
  }
writeFileSync(
  'PLAY.html',
  `<!doctype html><meta charset="utf-8"><title>Beach Beasts</title><meta http-equiv="refresh" content="0;url=versions/${last.v}/index.html"><p>Opening <a href="versions/${last.v}/index.html">Beach Beasts ${last.v}</a></p>\n`,
);
writeFileSync(
  'VERSIONS.html',
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Beach Beasts: every version</title>
<style>body{margin:0;font:600 16px/1.5 "Segoe UI",system-ui,sans-serif;color:#17305c;background:#bfe6fb}main{max-width:1100px;margin:auto;padding:32px 20px 60px}h1{font:900 44px/1 "Segoe UI Black","Segoe UI",sans-serif;margin:0 0 6px}article{display:grid;grid-template-columns:minmax(0,400px) 1fr;gap:22px;background:#fffdf6;border:3px solid #17305c;border-radius:18px;box-shadow:0 6px 0 #17305c;overflow:hidden;margin:24px 0}img{width:100%;height:100%;object-fit:cover;display:block;min-height:200px}.t{padding:16px 20px 18px 0}h2{margin:0;font-size:24px}small{opacity:.7}ul{margin:8px 0 14px;padding-left:20px;font-weight:500}a.p{display:inline-block;background:#ffcf33;color:#17305c;border:3px solid #17305c;border-radius:12px;padding:6px 18px;text-decoration:none;font-weight:800}a.p:hover,a.p:focus{background:#ffdf70}@media(max-width:700px){article{grid-template-columns:1fr}.t{padding:0 18px 18px}}video{display:block;box-sizing:border-box;width:100%;aspect-ratio:16/9;background:#1a2f5a;border:3px solid #1a2f5a;border-radius:18px;box-shadow:0 5px 0 #1a2f5a;margin:0 0 12px}.full{margin:0 0 30px}.full a{color:inherit;font-weight:700}</style>
<main><h1>Beach Beasts</h1><p>${list.length} versions, newest first. Each one is the whole game as it was at that moment.</p><video controls preload="metadata" src="timelapse/beach-beasts-in-a-minute.mp4#t=1" onerror="this.nextElementSibling.remove();this.remove()"></video><p class="full">The whole night in one minute. There is also <a href="timelapse/beach-beasts-timelapse.mp4">the full film</a>, with the code and a longer look at every version.</p>
${[...list]
  .reverse()
  .map(
    (r) =>
      `<article><img src="versions/${r.v}/shot.jpg" alt="Beach Beasts ${r.v}"><div class="t"><h2>${r.v} ${esc(r.title)}</h2><small>${r.at} · ${r.loc.toLocaleString('en')} lines of code</small><ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul><a class="p" href="versions/${r.v}/index.html">Play ${r.v}</a></div></article>`,
  )
  .join('\n')}
</main></html>\n`,
);
console.log('gallery', list.length);
