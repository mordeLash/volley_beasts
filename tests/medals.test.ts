import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { Medals, MEDALS } from '../src/medals.ts';

/** Computer players throughout, with one team treated as people when medals are handed out. */
const seen = (cfg: object, medals: Medals): void => {
  const w = new World({
      chars: [
        ['platypus', 'capybara'],
        ['penguin', 'panda'],
      ],
      points: 15,
      ...cfg,
    } as never),
    as = Object.create(w) as World;
  medals.reset();
  Object.defineProperty(as, 'players', {
    get: () => w.players.map((p) => Object.assign(Object.create(p), { human: p.team === 0 ? p.id : -1 })),
  });
  while (w.phase !== 'over' && w.time < 1500) {
    w.step();
    for (const e of w.events) medals.see(e, as);
    w.events.length = 0;
  }
};
test('ordinary matches hand out the classic plays, and only to the team with people', () => {
  const m = new Medals();
  for (let i = 0; i < 24; i++)
    seen(
      {
        seed: 90 + i,
        difficulty: (['normal', 'hard', 'pro'] as const)[i % 3],
        ball: i === 3 ? 'coconut' : 'match',
        chars:
          i % 3
            ? [
                ['platypus', 'capybara'],
                ['penguin', 'panda'],
              ]
            : [
                ['panda', 'penguin'],
                ['platypus', 'capybara'],
              ],
      },
      m,
    );
  const miss = MEDALS.map((q) => q.id).filter((id) => !m.have.has(id));
  console.log('not earned in 24 matches:', miss.join(' ') || 'none');
  assert.ok(!m.have.has('tour') && !m.have.has('wild'));
  for (const id of ['tip', 'dump', 'roll', 'fake', 'block', 'tool', 'chain', 'super', 'jumpace'])
    assert.ok(m.have.has(id), 'never earned: ' + id);
  const none = new Medals(),
    w = new World({
      chars: [
        ['platypus', 'capybara'],
        ['penguin', 'panda'],
      ],
      points: 11,
      seed: 4,
    });
  while (w.phase !== 'over' && w.time < 900) {
    w.step();
    for (const e of w.events) none.see(e, w);
    w.events.length = 0;
  }
  assert.equal(none.have.size, 0);
});
test('whole-match medals: every animal, the coconut, a clean sheet and a comeback', () => {
  const m = new Medals(),
    win = (a: string, b: string, ball = 'match'): World => {
      const w = new World({
        chars: [
          [a, b],
          ['penguin', 'panda'],
        ],
        humans: [0, 1, -1, -1],
        ball,
      } as never);
      w.players[0].stats.errors = w.players[1].stats.errors = 1;
      m.reset();
      return w;
    },
    over = (w: World): void => m.see({ t: 'match', team: 0 }, w);
  over(win('panda', 'capybara'));
  over(win('panda', 'penguin'));
  assert.equal(m.have.size, 0);
  over(win('platypus', 'penguin'));
  assert.deepEqual([...m.have], ['every']);
  over(win('panda', 'penguin', 'coconut'));
  assert.ok(m.have.has('coconut') && !m.have.has('clean'));
  const w = win('panda', 'penguin');
  w.players[1].stats.errors = 0;
  w.score = [2, 5];
  m.see({ t: 'point', team: 1, why: 'kill', player: 2, p: { x: 0, y: 0, z: 0 }, inside: true }, w);
  over(w);
  assert.ok(m.have.has('clean') && !m.have.has('comeback'));
  const v = win('panda', 'penguin');
  v.score = [2, 6];
  m.see({ t: 'point', team: 1, why: 'kill', player: 2, p: { x: 0, y: 0, z: 0 }, inside: true }, v);
  over(v);
  assert.ok(m.have.has('comeback'));
  const lost = new Medals(),
    l = win('panda', 'penguin');
  lost.see({ t: 'match', team: 1 }, l);
  assert.equal(lost.have.size, 0);
});
test('a medal is announced once, and saved ones that no longer exist are dropped', () => {
  const m = new Medals(['tip', 'nonsense']);
  let n = 0;
  m.onWin = () => n++;
  m.give('tip');
  m.give('dump');
  m.give('dump');
  m.give('unknown');
  assert.equal(n, 1);
  assert.deepEqual([...m.have], ['tip', 'dump']);
});
test("a point needs to be your own: your partner's ace, or a ball the diggers put out, earns you nothing", () => {
  const m = new Medals(),
    w = new World({
      chars: [
        ['platypus', 'capybara'],
        ['penguin', 'panda'],
      ],
      humans: [0, -1, -1, -1],
    }),
    p = { x: 7.99, y: 0, z: 0 };
  m.see({ t: 'contact', player: 1, kind: 'serve', serve: 'jump', grade: 'good', speed: 20, p, special: false }, w);
  m.see({ t: 'point', team: 0, why: 'ace', player: 1, p, inside: true }, w);
  assert.equal(m.have.size, 0);
  m.see({ t: 'contact', player: 0, kind: 'spike', grade: 'good', speed: 20, p, special: false }, w);
  m.see({ t: 'contact', player: 2, kind: 'dig', grade: 'poor', speed: 5, p, special: false }, w);
  m.see({ t: 'point', team: 0, why: 'kill', player: 0, p, inside: true }, w);
  assert.equal(m.have.has('line'), false);
  m.see({ t: 'contact', player: 0, kind: 'jumpset', grade: 'good', speed: 5, p, special: false }, w);
  m.see({ t: 'contact', player: 1, kind: 'spike', grade: 'good', speed: 20, p, special: false }, w);
  m.see({ t: 'point', team: 0, why: 'kill', player: 1, p, inside: true }, w);
  assert.deepEqual([...m.have], ['fake']);
});
