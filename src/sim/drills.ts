import { type V3, v3, clamp } from '../core/math.ts';
import { solveArc, solveDrive } from './ballistics.ts';
import type { World, GameEvent } from './world.ts';
import type { Player } from './player.ts';

export type DrillId = 'pass' | 'set' | 'spike' | 'shots' | 'dump' | 'fake' | 'serve' | 'block' | 'joust' | 'dive' | 'castles';
/** Practice feeds: each drill puts the ball in play from the moment it wants to teach. */
export interface Drill {
  id: DrillId;
  need: number;
  home: (p: Player, me: Player, w: World) => V3;
  frozen: (p: Player, me: Player) => boolean;
  feed: ((w: World, me: Player) => void) | null;
  ok: (e: GameEvent, w: World, me: Player) => boolean;
  /** When a frozen rival should jump. */ spar?: (w: World, p: Player, me: Player) => boolean;
}

const foe = (p: Player, me: Player): boolean => p.team !== me.team;
function launch(w: World, from: V3, to: V3, apex: number, team: 0 | 1, last: number, touches: number): void {
  const b = w.ball;
  b.p = { ...from };
  b.v = solveArc(from, to, apex);
  b.w = v3(0, 0, 0);
  b.live = true;
  b.age = 0;
  b.float = 0;
  b.side = Math.sign(from.x) || -1;
  w.lastTeam = team;
  w.lastPlayer = last;
  w.lastKind = touches === 2 ? 'set' : 'bump';
  w.lastBlock = false;
  w.touches = touches;
  w.contactId++;
  w.contactT = w.time;
  w.phase = 'rally';
  w.pt = 0;
  w.holder = -1;
  w.repath();
}
const back = (p: Player): V3 => v3(p.side * 7, 0, p.slot ? 2 : -2);
export const DRILLS: Record<DrillId, Drill> = {
  pass: {
    id: 'pass',
    need: 3,
    frozen: foe,
    home: (p, me) => (p === me ? v3(p.side * 5, 0, 0.4) : p.team === me.team ? v3(p.side * 1.7, 0, -1.6) : back(p)),
    feed: (w, me) =>
      launch(
        w,
        v3(-me.side * 7, 2.2, 0),
        v3(me.side * (5 + w.rng.range(-0.8, 0.8)), 0.8, me.p.z + w.rng.range(-1.2, 1.2)),
        5.2,
        (1 - me.team) as 0 | 1,
        me.team ? 0 : 2,
        3,
      ),
    ok: (e, _w, me) => e.t === 'contact' && e.player === me.id && e.kind === 'bump' && e.grade !== 'poor',
  },
  set: {
    id: 'set',
    need: 3,
    frozen: foe,
    home: (p, me) => (p === me ? v3(p.side * 2.4, 0, 0) : p.team === me.team ? v3(p.side * 5, 0, 1.6) : back(p)),
    feed: (w, me) => {
      const m = w.mate(me);
      launch(w, v3(m.p.x, 1, m.p.z), v3(me.side * 1.6, 1.9, w.rng.range(-0.9, 0.6)), 5, me.team, m.id, 1);
    },
    ok: (e, _w, me) => e.t === 'contact' && e.player === me.id && (e.kind === 'set' || e.kind === 'jumpset') && e.grade !== 'poor',
  },
  spike: {
    id: 'spike',
    need: 3,
    frozen: foe,
    home: (p, me) => (p === me ? v3(p.side * 3.7, 0, 0.8) : p.team === me.team ? v3(p.side * 1.1, 0, -2.2) : back(p)),
    feed: (w, me) => {
      const m = w.mate(me);
      launch(w, v3(m.p.x, 2, m.p.z), v3(me.side * 1, 2.6, 0.8), 5.4, me.team, m.id, 2);
    },
    ok: (e, w, me) => e.t === 'point' && e.team === me.team && w.lastPlayer === me.id && (w.lastKind === 'spike' || w.lastKind === 'roll'),
  },
  shots: {
    id: 'shots',
    need: 3,
    frozen: foe,
    home: (p, me) =>
      p === me
        ? v3(p.side * 3.7, 0, 0.8)
        : p.team === me.team
          ? v3(p.side * 1.1, 0, -2.2)
          : p.slot
            ? v3(p.side * 5.5, 0, 0)
            : v3(p.side * 0.7, 0, 0.8),
    feed: (w, me) => DRILLS.spike.feed!(w, me),
    ok: (e, w, me) => e.t === 'point' && e.team === me.team && w.lastPlayer === me.id && (w.lastKind === 'tip' || w.lastKind === 'roll'),
  },
  // The second touch, close to the net: over it yourself, or up as if to hit and set your partner instead.
  dump: {
    id: 'dump',
    need: 2,
    frozen: foe,
    home: (p, me) =>
      p === me
        ? v3(p.side * 2.6, 0, 0)
        : p.team === me.team
          ? v3(p.side * 5, 0, 1.6)
          : p.slot
            ? v3(p.side * 6.4, 0, 1.4)
            : v3(p.side * 0.8, 0, -1.6),
    feed: (w, me) => {
      const m = w.mate(me);
      launch(w, v3(m.p.x, 1, m.p.z), v3(me.side * 1.2, 2.6, w.rng.range(-0.5, 0.4)), 5.4, me.team, m.id, 1);
    },
    ok: (e, w, me) => e.t === 'point' && e.team === me.team && w.lastPlayer === me.id && w.touches === 2,
  },
  fake: {
    id: 'fake',
    need: 2,
    frozen: foe,
    home: (p, me, w) => DRILLS.dump.home(p, me, w),
    feed: (w, me) => DRILLS.dump.feed!(w, me),
    ok: (e, _w, me) => e.t === 'contact' && e.player === me.id && e.kind === 'jumpset' && e.grade !== 'poor',
  },
  serve: {
    id: 'serve',
    need: 3,
    frozen: foe,
    home: (p, me) => (p === me ? v3(p.side * 9.2, 0, 0.8) : p.team === me.team ? v3(p.side * 4, 0, -2) : back(p)),
    feed: null,
    ok: (e, _w, me) => e.t === 'point' && e.team === me.team,
  },
  block: {
    id: 'block',
    need: 2,
    frozen: () => false,
    home: (p, me) =>
      p === me
        ? v3(p.side * 0.9, 0, 0.3)
        : p.team === me.team
          ? v3(p.side * 5, 0, -0.5)
          : p.slot
            ? v3(p.side * 1.1, 0, -2)
            : v3(p.side * 3.4, 0, 0.4),
    feed: (w, me) => {
      const h = w.players[me.team ? 0 : 2],
        m = w.mate(h);
      launch(w, v3(m.p.x, 2, m.p.z), v3(h.side * 0.85, 2.6, 0.3), 5.6, h.team, m.id, 2);
    },
    ok: (e, _w, me) => e.t === 'block' && e.player === me.id,
  },
  // A set right on top of the net, and a rival who always goes up with you.
  joust: {
    id: 'joust',
    need: 2,
    frozen: foe,
    home: (p, me) =>
      p === me
        ? v3(p.side * 3.4, 0, 0)
        : p.team === me.team
          ? v3(p.side * 1.3, 0, -2.4)
          : p.slot
            ? v3(p.side * 5.6, 0, 1.2)
            : v3(p.side * 0.62, 0, 0),
    feed: (w, me) => {
      const m = w.mate(me);
      launch(w, v3(m.p.x, 2, m.p.z), v3(me.side * 0.5, 2.6, 0), 5.4, me.team, m.id, 2);
    },
    spar: (_w, p, me) => p.slot === 0 && me.state === 'air' && me.p.y > 0.12 && Math.abs(me.p.x) < 2.2,
    ok: (e, _w, me) => e.t === 'jousted' && e.player === me.id && !e.even,
  },
  dive: {
    id: 'dive',
    need: 2,
    frozen: foe,
    home: (p, me, w) => DRILLS.pass.home(p, me, w),
    feed: (w, me) => {
      // A driven ball just out of running range, to one side or the other.
      const z = me.p.z + (me.p.z > 0.6 ? -1 : me.p.z < -0.6 ? 1 : w.rng.chance(0.5) ? 1 : -1) * w.rng.range(2.7, 3.2),
        from = v3(-me.side * 1.4, 3, 0),
        d = solveDrive(from, v3(me.side * w.rng.range(4, 5.6), 0.2, z), 11, 14, 0, 2.62);
      launch(w, from, v3(me.side * 5, 0.3, z), 4, (1 - me.team) as 0 | 1, me.team ? 0 : 2, 3);
      w.ball.v = d.v;
      w.ball.w = d.w;
      w.repath();
    },
    ok: (e, _w, me) => e.t === 'contact' && e.player === me.id && e.kind === 'dig',
  },
  // Not a lesson but a game: see castles.ts. From the third beach on, one rival comes to the net.
  castles: {
    id: 'castles',
    need: 1e9,
    frozen: foe,
    home: (p, me, w) =>
      p === me
        ? v3(p.side * 3.7, 0, 0.6)
        : p.team === me.team
          ? v3(p.side * 1.1, 0, -2.4)
          : p.slot === 0 && (w.siege?.wave ?? 1) > 2
            ? v3(p.side * 0.7, 0, 0.4)
            : v3(p.side * (p.slot ? 5.4 : 3.6), 0, -5.2),
    feed: (w, me) => {
      const m = w.mate(me),
        s = w.siege!;
      s.next();
      // With a second player the ball is only passed: setting it is their job.
      if (m.human >= 0) {
        const to = v3(me.side * clamp(Math.abs(m.p.x), 1, 2.4), 2.3, clamp(m.p.z, -2.8, 2.8));
        return launch(w, v3(me.p.x, 1, me.p.z), to, 4.6, me.team, me.id, 1);
      }
      launch(w, v3(m.p.x, 2, m.p.z), v3(me.side * 1, 2.6, s.balls < 3 ? 0.6 : w.rng.range(-1.2, 1.8)), 5.1, me.team, m.id, 2);
    },
    spar: (w, p, me) => p.slot === 0 && w.siege!.wave > 2 && me.state === 'air' && me.p.y > 0.25 && Math.abs(me.p.z - p.p.z) < 1.6,
    ok: () => false,
  },
};
export const DRILL_NAMES: Record<DrillId, string> = {
  pass: 'Pass',
  set: 'Set',
  spike: 'Spike',
  shots: 'Tip and roll',
  dump: 'On two',
  fake: 'The fake',
  serve: 'Serve',
  block: 'Block',
  joust: 'Joust',
  dive: 'Dive',
  castles: 'Sandcastles',
};
export const DRILL_ORDER: DrillId[] = ['pass', 'set', 'spike', 'shots', 'dump', 'fake', 'serve', 'block', 'joust', 'dive'];
