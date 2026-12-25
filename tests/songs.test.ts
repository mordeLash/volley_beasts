import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, noteAt } from '../src/audio/songs.ts';

test('every melody is eight full bars, and sits on its chords', () => {
  for (const s of Object.values(SONGS))
    for (const [name, part, chords] of [
      ['tune', s.tune, s.ch],
      ['middle', s.middle, s.ch2],
    ] as [string, string, number[][]][]) {
      const bars = part.split(' ');
      assert.equal(bars.length, 8, `${s.id} ${name}`);
      bars.forEach((b, i) => assert.equal(b.length, 8, `${s.id} ${name} bar ${i + 1}: ${b}`));
      let on = 0,
        all = 0,
        last = 0;
      for (let k = 0; k < 64; k++) {
        const m = noteAt(s, part, k);
        if (!m) continue;
        const ch = chords[(k >> 3) % chords.length].map((c) => c % 12);
        assert.ok(m >= 72 && m <= 96);
        if (last) assert.ok(Math.abs(m - last) <= 12, `${s.id} ${name}: a leap at ${k}`);
        last = m;
        if (k % 4 === 0) {
          all++;
          if (ch.includes(m % 12)) on++;
        }
        // Nothing held against its chord: a long note a half step above a chord tone is the one thing that always sounds wrong.
        if (k % 8 === 0 && part[k + (k >> 3) + 1] === '-')
          assert.ok(ch.includes(m % 12) || !ch.includes((m + 11) % 12), `${s.id} ${name} bar ${(k >> 3) + 1} clashes`);
      }
      assert.ok(on / all >= 0.75, `${s.id} ${name}: only ${on} of ${all} strong notes fit the chord`);
    }
});
