// Saves a playable copy of the game and commits and tags it.
// Usage: node tools/release.ts v0.1 "Title" "What changed; separated; by semicolons"
import { execFileSync as run } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const [v, title, notes = ''] = process.argv.slice(2);
if (!v || !title) throw new Error('usage: release.ts <version> <title> <notes>');
const sh = (c: string, a: string[]): string => run(c, a, { encoding: 'utf8' }).trim(),
  npx = (a: string): string => run(`npx ${a}`, { encoding: 'utf8', shell: true } as never) as unknown as string;
sh('git', ['add', '-A']);
npx('tsc --noEmit');
run('node --test "tests/*.test.ts"', { shell: true } as never);
npx('vite build');
run('node', ['tools/smoke.ts'], { stdio: 'inherit' });
mkdirSync(`versions/${v}`, { recursive: true });
copyFileSync('dist/index.html', `versions/${v}/index.html`);
const list = existsSync('versions/versions.json') ? JSON.parse(readFileSync('versions/versions.json', 'utf8')) : [];
const items = notes
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean),
  at = new Date();
const stamp = new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ');
const loc = +sh('git', ['ls-files', 'src', 'tests', 'tools'])
  .split('\n')
  .reduce((n, f) => n + readFileSync(f, 'utf8').split('\n').length, 0);
list.push({ v, title, at: stamp, loc, notes: items });
writeFileSync('versions/versions.json', JSON.stringify(list, null, 1) + '\n');
writeFileSync(
  'CHANGELOG.md',
  '# Changelog\n\nEvery version is playable: open `versions/<version>/index.html`.\n' +
    [...list]
      .reverse()
      .map((r) => `\n## ${r.v}: ${r.title}\n_${r.at}_\n\n${r.notes.map((n: string) => `- ${n}`).join('\n')}\n`)
      .join(''),
);
run('node', ['tools/gallery.ts'], { stdio: 'inherit' });
sh('git', ['add', '-A']);
sh('git', [
  'commit',
  '-qm',
  `${v}: ${title}\n\n${items.map((n) => `- ${n}`).join('\n')}\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`,
]);
sh('git', ['tag', v]);
console.log('released', v, `${loc} lines`);
