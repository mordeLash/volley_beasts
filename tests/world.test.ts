import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BALL, BALLS } from '../src/sim/constants.ts';
import { AIR } from '../src/sim/ball.ts';
import { fly } from '../src/sim/ballistics.ts';
import { v3 } from '../src/core/math.ts';
import { World, type GameEvent } from '../src/sim/world.ts';
import { noInput, type PInput } from '../src/sim/player.ts';
import { DRILL_ORDER } from '../src/sim/drills.ts';
import { COURT } from '../src/sim/constants.ts';
const chars: any = [
  ['capybara', 'platypus'],
  ['penguin', 'panda'],
];
test('a match is deterministic for a seed and finishes with a legal score', () => {
  const play = (): string => {
    const w = new World({ chars, seed: 9, points: 7, difficulty: 'hard' });
    while (w.phase !== 'over' && w.time < 900) {
      w.step();
      w.events.length = 0;
    }
    assert.equal(w.phase, 'over');
    const [a, b] = w.setScores[0];
    assert.ok(Math.max(a, b) >= 7 && Math.abs(a - b) >= 2);
    return w.setScores.join() + w.time.toFixed(3);
  };
  assert.equal(play(), play());
});
test('rules hold through long play: three touches, no double touch, players stay on their side', () => {
  const w = new World({ chars, seed: 4, points: 15, difficulty: 'pro' });
  let team = -1,
    n = 0,
    last = -1,
    block = false;
  while (w.phase !== 'over' && w.time < 700) {
    w.step();
    for (const e of w.events) {
      if (e.t === 'contact' || e.t === 'block' || e.t === 'body') {
        const t = w.players[e.player].team;
        if (e.t === 'contact' && e.kind === 'serve') {
          team = -1;
          n = 0;
        }
        if (t !== team) {
          team = t;
          n = 0;
          last = -1;
        }
        n++;
        if (!(e.t === 'contact' && e.kind === 'serve')) {
          assert.ok(n <= 3, 'too many touches');
          assert.ok(last !== e.player || block, 'double touch');
        }
        last = e.player;
        block = e.t === 'block';
      }
      if (e.t === 'point') {
        team = -1;
        n = 0;
        last = -1;
      }
    }
    w.events.length = 0;
    for (const p of w.players) {
      assert.ok(p.p.x * p.side > 0.3);
      assert.ok(Number.isFinite(p.p.x + p.p.y + p.p.z));
    }
    assert.ok((Number.isFinite(w.ball.p.x) && w.ball.p.y > -0.1) || w.phase === 'ready');
  }
});
test('all serve kinds can be played by a person and land in with good timing', () => {
  for (const [btn, kind] of [
    ['hit', 'jump'],
    ['set', 'jumpfloat'],
    ['jump', 'float'],
    ['touch', 'under'],
  ] as const) {
    let good = 0;
    for (let s = 0; s < 6; s++) {
      const w = new World({ chars, humans: [0, 1, -1, -1], seed: 50 + s });
      w.serving = 0;
      w.order = [0, 0];
      w.beginServe();
      const me = w.server();
      assert.ok(me.human >= 0);
      let ev: GameEvent[] = [];
      for (let i = 0; i < 120 * 9; i++) {
        const a: PInput[] = [noInput(), noInput()],
          inp = a[me.human];
        if (w.phase === 'serve' && !me.serve && w.pt > 0.4 && i % 2) inp[btn] = true;
        if (me.serve && !me.serve.done && me.serve.t >= me.serve.tc) inp.hit = true;
        w.step(a);
        ev.push(...w.events.splice(0));
        if (ev.some((e) => e.t === 'contact' && e.player > 1) || ev.some((e) => e.t === 'point')) break;
      }
      const c = ev.find((e) => e.t === 'contact') as any;
      assert.equal(c?.serve, kind);
      if (Math.abs(w.land.x) < COURT.halfL + 1 && !ev.some((e) => e.t === 'point' && e.why !== 'ace')) good++;
    }
    assert.ok(good >= 5, `${kind}: ${good}/6 good`);
  }
});
test('every drill can be completed', () => {
  for (const id of DRILL_ORDER) {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      humans: [0, -1, -1, -1],
      seed: 3,
      drill: id,
      assist: true,
    });
    let old = noInput();
    // Stand in for a player with the AI's button presses.
    while (w.drillOk < w.drill!.need && w.time < 150) {
      if (id === 'dump' || id === 'fake') (w.ai as unknown as { brains: Record<string, boolean>[] }).brains[0][id] = true;
      const a = w.ai.think(w.players[0], 1 / 120);
      if (id === 'shots' && w.players[0].state === 'air' && a.hit) {
        a.hit = false;
        a.touch = true;
      }
      if (w.joust) a.hit = Math.floor(w.time * 14) % 2 === 0;
      w.step([a]);
      w.events.length = 0;
      old = a;
    }
    void old;
    assert.ok(w.drillOk >= w.drill!.need, `${id}: ${w.drillOk}/${w.drill!.need} after ${w.time.toFixed(0)} s`);
  }
});

test('every tour round can be played to the end, with rival names and the right floor', async () => {
  const { TOUR, WILD, challenger } = await import('../src/tour.ts');
  assert.deepEqual(challenger(3, 9), challenger(3, 9));
  assert.notDeepEqual(challenger(3, 9), challenger(3, 10));
  for (const [i, r] of [...TOUR, ...WILD, ...Array.from({ length: 12 }, (_, k) => challenger(k + 1, 5))].entries()) {
    const w = new World({
      chars: [['capybara', 'platypus'], r.chars],
      names: ['', '', ...r.names],
      styles: [0, 0, ...r.styles],
      difficulty: r.diff,
      points: 5,
      seed: 40 + i,
      indoor: r.venue === 'gym',
      wind: r.wind,
      ball: r.ball,
    });
    assert.equal(w.players[2].c.name, r.names[0]);
    assert.equal(w.players[0].c.name, 'Capy');
    let fives = 0;
    while (w.phase !== 'over' && w.time < 900) {
      w.step();
      fives += w.events.filter((e) => e.t === 'five').length;
      w.events.length = 0;
    }
    assert.equal(w.phase, 'over');
    assert.ok(fives > 0, 'winners celebrate together');
  }
});
test('three perfect touches in a row make a harder spike', () => {
  const by: Record<string, number[]> = { chain: [], plain: [] };
  for (let s = 0; s < 40; s++) {
    const w = new World({
      chars: [
        ['platypus', 'panda'],
        ['platypus', 'panda'],
      ],
      difficulty: 'pro',
      points: 11,
      seed: 70 + s,
    });
    while (w.phase !== 'over' && w.time < 900) {
      w.step();
      for (const e of w.events)
        if (
          e.t === 'contact' &&
          e.kind === 'spike' &&
          e.grade === 'perfect' &&
          !e.special &&
          w.players[e.player].c.id === 'panda' &&
          Math.abs(w.land.x) > 4.8
        )
          by[e.note === 'chain' ? 'chain' : 'plain'].push(e.speed);
      w.events.length = 0;
    }
  }
  const avg = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(by.chain.length > 5 && by.plain.length > 5, `${by.chain.length} ${by.plain.length}`);
  assert.ok(avg(by.chain) > avg(by.plain) + 0.4, `${avg(by.chain)} vs ${avg(by.plain)}`);
});

test('party balls: every ball can be played to the end, and the next match gets its own ball back', () => {
  const speed: Record<string, number> = {};
  for (const ball of ['beach', 'coconut', 'match'] as const) {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['penguin', 'panda'],
      ],
      difficulty: 'normal',
      points: 5,
      seed: 11,
      ball,
      wind: 4,
    });
    while (w.phase !== 'over' && w.time < 600) {
      w.step();
      w.events.length = 0;
    }
    assert.equal(w.phase, 'over', ball);
    assert.equal(BALL.r, BALLS[ball].r);
    AIR.x = AIR.z = 0;
    const l = fly(v3(0, 2, 0), v3(15, 4, 0), v3());
    speed[ball] = l.x;
  }
  assert.ok(speed.beach < speed.match - 1 && speed.coconut > speed.match + 0.5, JSON.stringify(speed));
});

test('a mistimed jump serve is caught and tried again, and the server stays on top of the sand', () => {
  const w = new World({
      chars: [
        ['panda', 'capybara'],
        ['platypus', 'penguin'],
      ],
      humans: [0, 1, -1, -1],
      points: 15,
      seed: 3,
    }),
    a = noInput(),
    b = noInput();
  let served = 0,
    low = 0,
    high = 0,
    tosses = 0;
  w.serving = 0;
  w.beginServe();
  while (w.phase !== 'over' && w.time < 150) {
    // Toss a jump serve and never swing at it; on the second try, serve standing up.
    const p = w.server(),
      me = p.human === 0 ? a : b;
    a.hit = b.hit = a.jump = b.jump = false;
    if (p.human >= 0 && p.state === 'serve' && w.pt > 0.8) {
      const again = p.serveTries > 0;
      if (!p.serve) {
        if (Math.round(w.time * 120) % 2) {
          me[again ? 'jump' : 'hit'] = true;
          tosses++;
        }
      } else if (again && p.serve.t > p.serve.tc) me.jump = Math.round(w.time * 120) % 2 > 0;
    }
    w.step([a, b]);
    for (const e of w.events) if (e.t === 'contact' && e.kind === 'serve' && w.players[e.player].human >= 0) served++;
    w.events.length = 0;
    for (const q of w.players) {
      low = Math.min(low, q.p.y);
      if (!['air', 'serve', 'dive'].includes(q.state)) high = Math.max(high, q.p.y);
    }
  }
  assert.ok(tosses >= 2 && served > 0, `${tosses} tosses, ${served} serves`);
  assert.ok(low >= 0, 'lowest ' + low);
  assert.ok(high < 0.6, 'highest while not jumping ' + high);
});

/** Two rivals at the tape with a tight ball between them; the left one swings (or tips) at it. */
function atTheTape(hit: 'hit' | 'touch', rate: number, seed: number): { w: World; events: GameEvent[] } {
  const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['penguin', 'capybara'],
      ],
      humans: [0, -1, 1, -1],
      seed,
    }),
    all: GameEvent[] = [];
  w.phase = 'rally';
  w.ball.live = true;
  w.lastTeam = 0;
  w.touches = 2;
  w.lastPlayer = 1;
  const p = w.players[0],
    q = w.players[2];
  p.go('air');
  q.go('air');
  q.arm('block', false);
  q.st = 0.2;
  for (const h of [p, q]) {
    h.p = { x: h.side * 0.75, y: h === p ? 0.62 : 0.85, z: 0 };
    h.prev = { ...h.p };
    h.v = { x: 0, y: 1, z: 0 };
  }
  w.ball.p = { x: -0.5, y: 2.78, z: 0 };
  w.ball.v = { x: 0, y: -0.5, z: 0 };
  w.repath();
  for (let i = 0; i < 220; i++) {
    const a = noInput(),
      b = noInput(),
      per = 120 / rate;
    if (i < 4) a[hit] = true;
    else a.jump = i % per < per / 2;
    b.jump = i % 60 < 30;
    w.step([a, b]);
    all.push(...w.events);
    w.events.length = 0;
    if (all.some((e) => e.t === 'jousted')) break;
  }
  return { w, events: all };
}
test('a full swing into the hands at the tape is a joust, and pushing harder wins it', () => {
  let won = 0;
  for (let s = 0; s < 10; s++) {
    const { w, events } = atTheTape('hit', 8, s);
    const a = events.find((e) => e.t === 'joust'),
      z = events.find((e) => e.t === 'jousted');
    assert.ok(a && z, 'no joust');
    assert.equal(w.joust, null);
    assert.ok(w.players.every((p) => !p.joust));
    if (z.t === 'jousted' && z.player === 0) {
      won++;
      assert.ok(w.land.x > 0, "the ball drops on the loser's side");
    }
  }
  assert.equal(won, 10);
});
test('a tip goes over the hands instead of jousting', () => {
  for (let s = 0; s < 6; s++) assert.ok(!atTheTape('touch', 8, s).events.some((e) => e.t === 'joust'));
});
test('snow is slippery for everyone but the penguin', () => {
  const run = (id: string, snow: boolean): number => {
    const w = new World({
        chars: [
          [id, 'capybara'],
          ['capybara', 'capybara'],
        ],
        humans: [0, -1, -1, -1],
        snow,
      } as never),
      p = w.players[0];
    w.phase = 'rally';
    w.ball.live = true;
    w.ball.p = { x: 5, y: 9, z: 0 };
    w.ball.v = { x: 0, y: 6, z: 0 };
    w.lastTeam = 1;
    w.repath();
    p.p = { x: -6, y: 0, z: 0 };
    p.v = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 18; i++) w.step([{ ...noInput(), mx: 1 }]);
    return p.v.x;
  };
  assert.ok(run('capybara', true) < run('capybara', false) * 0.75);
  assert.equal(run('penguin', true), run('penguin', false));
});

test('defenders learn a hitter who keeps going to the same spot but not a varied one', () => {
  const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['penguin', 'panda'],
      ],
      seed: 5,
    }),
    h = w.players[0],
    at = (x: number, z: number): void => w.ai.learn(h, 2, v3(x, 0, z));
  at(3.6, 3);
  assert.equal(w.ai.sure(h), 0, 'one ball proves nothing');
  at(3.7, 3.1);
  at(3.5, 2.9);
  assert.ok(w.ai.sure(h) > 0.7, `${w.ai.sure(h)}`);
  at(7, -3);
  at(2, 3);
  at(7.4, 2);
  at(3.5, -3);
  assert.ok(w.ai.sure(h) < 0.35, `${w.ai.sure(h)}`);
});

test('a computer partner calls the open shot in time, and only for a person with assist on', () => {
  const run = (assist: boolean, human: boolean): number => {
    let n = 0,
      mine = 0;
    for (const seed of [4, 5, 6, 7]) {
      const w = new World({
        chars: [
          ['capybara', 'platypus'],
          ['penguin', 'panda'],
        ],
        humans: [human ? 0 : -1, -1, -1, -1],
        assist,
        points: 5,
        seed,
      });
      while (w.phase !== 'over' && w.time < 400) {
        w.step(human ? [w.ai.think(w.players[0], 1 / 120)] : []);
        for (const e of w.events)
          if (e.t === 'call') {
            if (['left', 'right', 'middle'].includes(e.shot)) {
              mine++;
              continue;
            }
            n++;
            assert.equal(e.player, 1);
            assert.ok(Math.abs(e.z) <= 1 && Math.abs(e.x) <= 1);
          }
        w.events.length = 0;
      }
    }
    assert.ok(assist && human ? mine > 0 : mine === 0, `${mine} block calls`);
    return n;
  };
  assert.ok(run(true, true) > 0);
  assert.equal(run(false, true), 0);
  assert.equal(run(true, false), 0);
});

test('teams change ends every seven points, by way of the post, and the rules follow them', () => {
  let changes = 0,
    longest = 0,
    jousts = 0;
  const sideWins = [0, 0];
  for (let seed = 1; seed <= 12; seed++) {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['penguin', 'panda'],
      ],
      difficulty: 'pro',
      points: 11,
      seed,
      change: true,
    });
    let t0 = -1;
    while (w.phase !== 'over' && w.time < 900) {
      const was = w.players.map((p) => p.p.x),
        total = w.score[0] + w.score[1];
      w.step();
      for (const e of w.events) {
        if (e.t === 'change') {
          changes++;
          t0 = w.time;
          assert.equal(total % 7, 0);
          assert.ok(total > 0);
        }
        if (e.t === 'serveReady') {
          if (t0 >= 0) {
            longest = Math.max(longest, w.time - t0);
            t0 = -1;
          }
          for (const p of w.players) assert.ok(p.p.x * p.side > 0, 'everyone is on their own side');
          assert.equal(w.players[0].side, Math.floor(total / 7) % 2 ? 1 : -1);
        }
        if (e.t === 'point') {
          sideWins[w.players[e.team * 2].side < 0 ? 0 : 1]++;
          if (e.why === 'kill' || e.why === 'ace') assert.notEqual(w.teamOn(e.p.x), e.team, 'a kill lands on the other side');
        }
      }
      if (w.joust) {
        jousts++;
        assert.ok(w.players[w.joust.a].side < 0 && w.players[w.joust.b].side > 0, 'the joust knows who pushes from where');
      }
      w.events.length = 0;
      w.players.forEach((p, i) => {
        if (was[i] * p.p.x < 0) assert.ok(p.p.z > 4.6, `went through the net at z ${p.p.z}`);
      });
    }
    assert.equal(w.phase, 'over');
  }
  assert.ok(changes >= 18, `${changes} changes`);
  assert.ok(longest < 6, `${longest} s`);
  assert.ok(jousts > 0);
  assert.ok(Math.min(...sideWins) > 80);
});

test('a head start counts from the first point of every set, and never wins by itself', () => {
  const w = new World({
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ],
    points: 11,
    sets: 3,
    lead: -3,
    change: true,
    seed: 5,
  });
  assert.deepEqual(w.score, [0, 3]);
  const at: number[] = [],
    sets: number[][] = [];
  while (w.phase !== 'over' && w.time < 3000) {
    w.step();
    for (const e of w.events) {
      if (e.t === 'change') at.push(w.score[0] + w.score[1] - 3);
      if (e.t === 'set') sets.push([...w.score]);
    }
    w.events.length = 0;
  }
  assert.equal(w.phase, 'over');
  assert.ok(at.length > 0 && at.every((n) => n % 7 === 0), 'ends change every seven points played');
  assert.ok(sets.length > 0 && sets.every((s) => s[0] === 0 && s[1] === 3));
  assert.deepEqual(
    new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      points: 5,
      lead: 7,
    }).score,
    [2, 0],
  );
});

test('the shot chart has one mark for every point, on the right side of the net after changing ends', () => {
  const w = new World({
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ],
    points: 21,
    change: true,
    seed: 9,
  });
  let n = 0,
    kills = 0,
    right = 0;
  while (w.phase !== 'over' && w.time < 3000) {
    w.step();
    for (const e of w.events)
      if (e.t === 'point') {
        n++;
        const m = w.marks[w.marks.length - 1];
        assert.equal(m.team, e.team);
        if (e.why === 'kill' || e.why === 'ace') {
          kills++;
          if (m.x < 0 === (e.team === 1)) right++;
        }
      }
    w.events.length = 0;
  }
  assert.equal(w.marks.length, n);
  assert.equal(n, w.setScores[0][0] + w.setScores[0][1]);
  assert.ok(kills > 10);
  assert.equal(right, kills, 'team 0 scores on the right, team 1 on the left');
});

test('exactly one point decides a match, whatever its length', () => {
  for (const [points, sets, lead] of [
    [5, 1, 0],
    [7, 3, 0],
    [11, 1, -3],
  ]) {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      points,
      sets,
      lead,
      seed: 31,
    });
    let last = -1,
      n = 0,
      later = 0;
    while (w.phase !== 'over' && w.time < 3000) {
      w.step();
      for (const e of w.events)
        if (e.t === 'point') {
          if (n) later++;
          if (w.decided() >= 0) {
            n++;
            last = w.decided();
          }
        }
      w.events.length = 0;
    }
    assert.deepEqual([n, later, last], [1, 0, w.winner]);
  }
});

test('a touch says why it fell short', () => {
  const setup = {
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ] as [['capybara', 'platypus'], ['panda', 'penguin']],
    humans: [0, -1, -1, -1],
    seed: 3,
  };
  const first = (w: World, input: () => PInput): string => {
    for (let k = 0; k < 4800; k++) {
      w.step([input()]);
      for (const e of w.events) if (e.t === 'contact' && e.player === 0) return `${e.grade} ${e.why}`;
      w.events.length = 0;
    }
    return 'none';
  };
  // The computer does the running, but the button goes down as soon as the ball starts to fall.
  const pass = new World({ ...setup, drill: 'pass' });
  let down = false;
  assert.match(
    first(pass, () => {
      const i = pass.ai.think(pass.players[0], 1 / 120);
      down = pass.phase === 'rally' && (down || pass.ball.v.y < -1);
      return { ...noInput(), mx: i.mx, mz: i.mz, touch: down };
    }),
    /(good|ok|poor) early$/,
  );
  const serve = (off: number): string => {
    const w = new World({ ...setup, drill: 'serve' }),
      p = w.players[0];
    let k = 0;
    return first(w, () => ({
      ...noInput(),
      hit: p.serve ? !p.serve.done && p.serve.t > p.serve.tc + off : w.phase === 'serve' && ++k % 20 < 3,
    }));
  };
  assert.match(serve(-0.14), / early$/);
  assert.match(serve(0.12), / late$/);
});

test('a hard ball at head height is stopped overhand only when the arms cannot have it', () => {
  // Real spikes that land seven to eight metres back, with somebody standing on their line and holding pass.
  const meet = (x: number): { arms: number; overhand: number; clean: number } => {
    const n = { arms: 0, overhand: 0, clean: 0 };
    for (let seed = 0; seed < 16; seed++) {
      const w = new World({
          chars: [
            ['capybara', 'platypus'],
            ['panda', 'penguin'],
          ],
          humans: [0, -1, -1, -1],
          seed,
        }),
        p = w.players[0];
      let left = -1;
      for (let k = 0; k < 40000 && left !== 0 && w.phase !== 'over'; k++) {
        w.events.length = 0;
        w.step([left > 0 ? { ...noInput(), touch: true } : w.ai.think(p, 1 / 120)]);
        if (left > 0) left--;
        for (const e of w.events) {
          if (e.t !== 'contact') continue;
          if (left > 0) {
            if (e.player === 0) n[e.note === 'overhand' ? 'overhand' : 'arms']++;
            if (e.note === 'overhand') assert.equal(e.why, 'deep');
            if (e.note === 'overhand' && (e.grade === 'perfect' || e.grade === 'good')) n.clean++;
            left = 0;
          } else if (e.player >= 2 && e.kind === 'spike' && w.land && Math.abs(w.land.x * p.side - 7.5) < 0.5) {
            const b = w.ball.p;
            p.go('ground');
            p.p = v3(x * p.side, 0, b.z + ((w.land.z - b.z) * (x * p.side - b.x)) / (w.land.x - b.x));
            p.v = v3();
            left = 200;
          }
        }
      }
    }
    return n;
  };
  const near = meet(4),
    back = meet(6.5);
  assert.ok(near.overhand >= 5 && near.clean === 0, JSON.stringify(near));
  assert.ok(back.arms >= 5 && back.overhand === 0, JSON.stringify(back));
});

test('nobody reaches up for a ball that is going out', () => {
  let digs = 0;
  for (let seed = 0; seed < 24; seed++) {
    const w = new World({
        chars: [
          ['capybara', 'platypus'],
          ['panda', 'penguin'],
        ],
        humans: [0, -1, -1, -1],
        seed,
      }),
      p = w.players[0];
    let land = w.land;
    while (w.phase !== 'over' && w.time < 900) {
      // Holds pass from the middle of the court whenever the ball comes over.
      const theirs = w.lastTeam === 1 && w.phase === 'rally' && w.ball.v.x * p.side > 0 && Math.abs(p.p.x) < 6,
        i = w.ai.think(p, 1 / 120);
      if (w.land) land = v3(w.land.x, 0, w.land.z);
      w.step([theirs ? { ...noInput(), mz: i.mz, touch: true } : i]);
      for (const e of w.events) {
        if (e.t !== 'contact' || e.note !== 'overhand') continue;
        digs++;
        assert.ok(land && Math.abs(land.x) < COURT.halfL + 0.2 && Math.abs(land.z) < COURT.halfW + 0.2, `${land?.x} ${land?.z}`);
      }
      w.events.length = 0;
    }
  }
  assert.ok(digs > 0);
});

test('a person winds up a block while the button is down and jumps on letting go', () => {
  const start = (): World => {
    const w = new World({
      chars: [
        ['capybara', 'platypus'],
        ['panda', 'penguin'],
      ],
      humans: [0, -1, -1, -1],
      drill: 'block',
      seed: 5,
    });
    for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
    return w;
  };
  const down = { ...noInput(), jump: true };
  let w = start(),
    p = w.players[0];
  for (let k = 0; k < 60; k++) {
    w.step([{ ...down, mz: 1 }]);
    assert.equal(p.state, 'load');
  }
  assert.ok(p.p.z > 0.6, 'shuffles along the net: ' + p.p.z);
  assert.equal(p.p.y, 0);
  w.step([noInput()]);
  assert.equal(p.state, 'air');
  assert.equal(p.intent, 'block');
  // A tap still jumps, after the usual short bend of the knees.
  w = start();
  p = w.players[0];
  w.step([down]);
  for (let k = 0; k < 12; k++) w.step([noInput()]);
  assert.equal(p.state, 'air');
  // Held for ever: nobody stays crouched once the rally is over.
  w = start();
  p = w.players[0];
  for (let k = 0; k < 1200 && w.phase === 'rally'; k++) w.step([down]);
  for (let k = 0; k < 3; k++) w.step([down]);
  assert.notEqual(p.state, 'load');
  // Going up to spike is still on the press.
  w = new World({ ...w.cfg, drill: 'spike' });
  p = w.players[0];
  for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
  w.step([down]);
  assert.equal(p.state, 'crouch');
});

const crew = (over: object = {}): World =>
  new World({
    chars: [
      ['capybara', 'platypus'],
      ['panda', 'penguin'],
    ],
    humans: [0, -1, -1, -1],
    seed: 5,
    ...over,
  });

test('the stick moves, and aims only while the aim button is held, on the sand and in the air', () => {
  const run = (drill: 'pass' | 'spike', go: object, air: boolean): { p: World['players'][0]; z: number } => {
    const w = crew({ drill }),
      p = w.players[0];
    for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
    const z = p.p.z;
    if (air) for (let k = 0; k < 12; k++) w.step([{ ...noInput(), twin: true, jump: k < 2 }]);
    else p.p.x = p.side * 9; // far from the ball: here the feet used to stop dead
    for (let k = 0; k < 24; k++) w.step([{ ...noInput(), twin: true, touch: !air, ...go }]);
    if (air) assert.equal(p.state, 'air');
    return { p, z };
  };
  const ground = run('pass', { mz: 1 }, false);
  assert.equal(ground.p.intent, 'bump');
  assert.ok(ground.p.p.z > ground.z + 0.4, 'moves with a hit pressed: ' + (ground.p.p.z - ground.z));
  assert.deepEqual(ground.p.aim(), { x: 0, z: 0 });
  const up = run('spike', { mz: 1 }, true),
    down = run('spike', { mz: -1 }, true);
  assert.ok(up.p.p.z > down.p.p.z + 0.15, 'steers in the air: ' + (up.p.p.z - down.p.p.z));
  assert.deepEqual(up.p.aim(), { x: 0, z: 0 });
  // Held, the same stick aims and leaves the feet alone. The right stick does nothing.
  const hold = run('spike', { mz: -1, callL: true }, true),
    still = run('spike', {}, true);
  assert.equal(hold.p.aim().z, -1);
  assert.ok(Math.abs(hold.p.p.z - still.p.p.z) < 0.01, 'aiming does not push: ' + (hold.p.p.z - still.p.p.z));
  assert.deepEqual(run('spike', { az: -1 }, true).p.aim(), { x: 0, z: 0 });
});

test('at the net with the ball over there, the aim button is a partner call and the stick keeps moving', () => {
  const w = crew({ drill: 'block' }),
    p = w.players[0];
  for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
  assert.ok(w.directs(p));
  const z = p.p.z;
  for (let k = 0; k < 30; k++) w.step([{ ...noInput(), twin: true, callL: true, mz: 1 }]);
  assert.ok(p.p.z > z + 0.3, 'still walks: ' + (p.p.z - z));
  assert.equal(p.aiming, false);
  assert.equal(w.orders[0], -1);
});

test('an aim outlives the stick springing back, but not for long', () => {
  const p = crew().players[0],
    hold = (az: number, s: number): number => {
      for (let t = 0; t < s; t += 1 / 120) {
        p.inp = { ...noInput(), twin: true, az };
        p.trackAim(1 / 120);
      }
      return p.aim().z;
    };
  assert.equal(hold(1, 0.2), 1);
  hold(0.7, 0.02);
  hold(0.4, 0.02);
  assert.equal(hold(0, 0.8), 1);
  assert.equal(hold(0, 1), 0);
  hold(1, 0.2);
  assert.ok(Math.abs(hold(0.5, 0.2) - 0.5) < 1e-9, 'easing off on purpose counts');
});

test('the triggers send a computer partner left, right or, together, to the middle', () => {
  for (const human of [0, 2])
    for (const [l, r, shot] of [
      [1, 0, 'left'],
      [0, 1, 'right'],
      [1, 1, 'middle'],
    ] as const) {
      const w = crew({ drill: 'block', humans: [0, 1, 2, 3].map((k) => (k === human ? 0 : -1)) }),
        me = w.players[human],
        mate = w.mate(me);
      for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
      w.events.length = 0;
      const calls: string[] = [],
        z0 = mate.p.z;
      // The second trigger comes down a moment after the first, as it does with real fingers.
      for (let k = 0; k < 90; k++) {
        w.step([{ ...noInput(), callL: !!l && k < 20, callR: !!r && k > (l ? 5 : 0) && k < 20 }]);
        for (const e of w.events) if (e.t === 'call' && e.player === me.id) calls.push(e.shot);
        w.events.length = 0;
      }
      assert.deepEqual(calls, [shot]);
      // Left is your own left, facing the net.
      const want = shot === 'middle' ? 0 : (shot === 'left' ? 1 : -1) * me.side * 2;
      assert.ok(Math.abs(mate.p.z - want) < Math.max(0.3, Math.abs(z0 - want) * 0.5), `${human} ${shot}: ${z0} to ${mate.p.z}`);
    }
  // Not at the net, or with the ball on your own side, they do nothing.
  const w = crew({ drill: 'pass' });
  for (let k = 0; k < 2000 && w.phase !== 'rally'; k++) w.step([noInput()]);
  for (let k = 0; k < 40; k++) w.step([{ ...noInput(), callL: true }]);
  assert.ok(!w.events.some((e) => e.t === 'call'));
});

/** Puts a live ball somewhere in a rally, last touched by `last`, and plays on without anybody going for it. */
const loose = (last: 0 | 1, p: [number, number, number], v: [number, number, number], kind = 'spike', touches = 3): World => {
  const w = crew();
  for (let k = 0; k < 3000 && w.phase !== 'rally'; k++) w.step([{ ...noInput(), jump: k % 40 < 5 }]);
  assert.equal(w.phase, 'rally');
  for (const q of w.players) q.p.x = q.side * 7.5;
  Object.assign(w.ball, {
    p: { x: p[0], y: p[1], z: p[2] },
    v: { x: v[0], y: v[1], z: v[2] },
    w: { x: 0, y: 0, z: 0 },
    float: 0,
    live: true,
  });
  w.ball.side = Math.sign(p[0]);
  w.lastTeam = last;
  w.lastPlayer = last * 2;
  w.lastKind = kind as World['lastKind'];
  w.lastBlock = kind === 'block';
  w.touches = touches;
  w.attacker = -1;
  w.repath();
  w.events.length = 0;
  return w;
};
const winner = (w: World): 0 | 1 => {
  for (let k = 0; k < 600; k++) {
    w.step([noInput()]);
    const e = w.events.find((q) => q.t === 'point');
    if (e?.t === 'point') return e.team;
  }
  throw new Error('no point');
};

test('a ball that goes under the net is lost by the side it left, whoever touched it last', () => {
  for (const s of [-1, 1]) {
    const mine = s < 0 ? 0 : 1,
      theirs = (1 - mine) as 0 | 1;
    // Sent under by the team on that side
    assert.equal(winner(loose(mine, [s * 1, 0.9, 0], [-s * 9, 0, 0])), theirs);
    // Blocked down on that side, then rolling back under to the blockers: their point, not their fault
    assert.equal(winner(loose(theirs, [s * 1, 0.9, 0], [-s * 9, 0, 0], 'block', 0)), theirs);
  }
});

test('a ball that comes down partly under the net is still on its own side', () => {
  for (const s of [-1, 1])
    for (const over of [0.04, 0.08, 0.12]) {
      const w = loose(s < 0 ? 0 : 1, [-s * over, 0.3, 0.5], [0, -3, 0]);
      w.ball.side = s;
      assert.equal(winner(w), s < 0 ? 1 : 0);
    }
});

test('hard hits into the net drop back and never score for the hitter', () => {
  for (const s of [-1, 1])
    for (const v of [8, 13, 18, 24])
      for (const y of [1.35, 1.5, 1.8, 2.1]) {
        const w = loose(s < 0 ? 0 : 1, [s * 0.8, y, 0.7], [-s * v, 0, 0]);
        assert.equal(winner(w), s < 0 ? 1 : 0, `${v} m/s at ${y} m`);
      }
});

test('nobody plays a ball through or under the net, but over the tape a hand may reach across', () => {
  const w = loose(0, [-0.05, 0.6, 0], [0, 0, 0]),
    rival = w.players[2],
    mate = w.players[1];
  w.touches = 1;
  for (const p of w.players) p.cool = 0;
  assert.equal(w.canTouch(rival), false);
  assert.equal(w.canTouch(mate), true);
  // Partly across under the net it still belongs to the side it came from.
  w.ball.p.x = 0.1;
  assert.equal(w.canTouch(rival), false);
  assert.equal(w.canTouch(mate), true);
  w.ball.p = { x: -0.05, y: 2.6, z: 0 };
  assert.equal(w.canTouch(rival), true);
});
