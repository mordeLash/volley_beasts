import { type V3, v3, clamp, lerp, distXZ } from '../core/math.ts';
import { COURT } from './constants.ts';
import { CROUCH, tUp, spikeY, noInput, type Player, type PInput, type ServeKind } from './player.ts';
import type { World } from './world.ts';
import type { CharId } from './characters.ts';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'pro';
/** The AI presses the same buttons a person does; levels only change how well it sees, times and chooses. */
/** Shot habits: how much each animal likes a full swing, a tip, a roll shot and a sharp angle, and how often it dumps. */
const TASTE: Record<CharId, { hit: number; touch: number; dive: number; sharp: number; dump: number }> = {
  panda: { hit: 0.9, touch: -0.7, dive: -0.5, sharp: -0.3, dump: 0.4 },
  platypus: { hit: -0.1, touch: 0.5, dive: 0, sharp: 0.3, dump: 1.2 },
  capybara: { hit: 0, touch: 0, dive: 1.1, sharp: -0.2, dump: 0.7 },
  penguin: { hit: 0.1, touch: 0.1, dive: -0.2, sharp: 1, dump: 0.7 },
};
export interface Level {
  react: number;
  jit: number;
  iq: number;
  block: number;
  pace: number;
  dump: number;
}
const LEVELS: Record<Difficulty, Level> = {
  easy: { react: 0.42, jit: 0.1, iq: 0.18, block: 0.22, pace: 0.8, dump: 0.03 },
  normal: { react: 0.29, jit: 0.07, iq: 0.42, block: 0.42, pace: 0.89, dump: 0.07 },
  hard: { react: 0.235, jit: 0.052, iq: 0.58, block: 0.58, pace: 0.95, dump: 0.1 },
  pro: { react: 0.12, jit: 0.016, iq: 1, block: 1, pace: 1, dump: 0.16 },
};
type Shot = 'hit' | 'touch' | 'dive';
interface Brain {
  cid: number;
  jit: number;
  r: number;
  r2: number;
  leave: number;
  dump: boolean;
  quick: boolean;
  fake: boolean;
  shot: { b: Shot; x: number; z: number } | null;
  fired: boolean;
  jumped: boolean;
  /** Committed to going over on the second touch. */ going: boolean;
  serveAt: number;
  serveKind: ServeKind;
  sx: number;
  sz: number;
}
const BTN: Record<ServeKind, 'hit' | 'set' | 'jump' | 'touch'> = { jump: 'hit', jumpfloat: 'set', float: 'jump', under: 'touch' };

export class AI {
  w: World;
  level: Difficulty;
  brains: Brain[];
  blocker: [number, number] = [0, 2];
  private seenOwn = -1;
  private custom?: Level;
  /** Where each player's attacks have been going: across the court (+ is down their line) and how deep, with the spread. */
  knew = [-9, -9, -9, -9]; // when each defender last committed to a guess
  habits = [0, 1, 2, 3].map(() => ({ n: 0, z: 0, d: 0, v: 0 }));
  constructor(w: World, level: Difficulty, custom?: Level) {
    this.w = w;
    this.level = level;
    this.custom = custom;
    this.brains = [0, 1, 2, 3].map(() => ({
      cid: -1,
      jit: 0,
      r: 0,
      r2: 0,
      leave: 0,
      dump: false,
      quick: false,
      fake: false,
      shot: null,
      fired: false,
      jumped: false,
      going: false,
      serveAt: 0,
      serveKind: 'float',
      sx: 0,
      sz: 0,
    }));
  }
  private lv(p: Player): Level {
    if (this.custom) return this.custom;
    // A human's partner is always dependable, whatever the opponents are set to.
    const mateHuman = this.w.players[p.id ^ 1].human >= 0;
    return LEVELS[mateHuman && (this.level === 'easy' || this.level === 'normal') ? 'hard' : this.level];
  }

  learn(h: Player, from: number, land: V3): void {
    if (land.x * h.side > -0.4) return;
    const m = this.habits[h.id],
      z = land.z * Math.sign(from || 1),
      d = Math.min(8, Math.abs(land.x)),
      k = 1 / (Math.min(m.n, 3) + 1);
    if (m.n) m.v += k * ((z - m.z) ** 2 + (d - m.d) ** 2 - m.v);
    m.z += k * (z - m.z);
    m.d += k * (d - m.d);
    m.n++;
  }
  /** How sure the defence is of what is coming: nothing after one ball, a lot after three to the same spot. */
  sure(h: Player): number {
    const m = this.habits[h.id];
    return m.n < 2 ? 0 : (1 - 0.7 / m.n) * clamp(1.5 - Math.sqrt(m.v) / 1.5, 0, 1);
  }

  /** Whether this blocker means to jump. A quick set leaves little time to read it: the block is often still on the sand. */
  goesUp(p: Player, t: number): boolean {
    if (p.human >= 0) return true;
    const w = this.w,
      rushed = clamp((1.35 - (t + w.time - w.contactT)) / 0.35, 0, 1);
    return this.brains[p.id].r2 < (0.35 + 0.65 * this.lv(p).block) * (1 - 0.6 * rushed);
  }
  /** The fingers behind the blocker's back: usually the block takes the line and the defender the angle, but on some plays they swap. */
  signal(): boolean {
    const k = Math.sin(this.w.contactId * 12.9898 + this.w.players[0].c.height * 7) * 43758.5453;
    return k - Math.floor(k) < 0.4;
  }
  /** Which side of the court (the sign of z) the block leaves to the defender; 0 when the hitter is central and it could be either. */
  open(team: 0 | 1, z: number): number {
    if (Math.abs(z) < 0.6 && this.w.players[team * 2].human + this.w.players[team * 2 + 1].human > -2) return 0;
    return Math.sign(z || 1) * (this.signal() ? 1 : -1);
  }
  private trust(h: Player, L: Level): number {
    return this.sure(h) * (0.1 + 0.86 * Math.sqrt(L.iq));
  }

  /** How hard the computer pushes in a joust. */
  shove(p: Player): number {
    return 0.24 + 0.52 * this.lv(p).iq ** 0.8;
  }
  think(p: Player, _dt: number): PInput {
    const w = this.w,
      i = noInput(),
      L = this.lv(p),
      b = this.brains[p.id],
      r = w.rng;
    if (w.phase === 'serve' && w.server() === p) {
      this.serve(p, i, b, L);
      return i;
    }
    if (w.phase === 'point' || w.phase === 'ready') {
      b.cid = -1;
      b.serveAt = 0;
      // Winners run in for a high five.
      if (w.phase === 'point' && p.mood > 0 && w.pt > 0.3 && w.pt < 2 && !w.drill) {
        const m = w.mate(p),
          d = distXZ(m.p, p.p);
        if (d > 0.95) {
          i.mx = (m.p.x - p.p.x) / d;
          i.mz = (m.p.z - p.p.z) / d;
        }
      }
      return i;
    }
    if (w.phase !== 'rally') return i;
    // Cover behind a partner who is jousting: the ball will drop short.
    if (w.joust) {
      if (!p.joust && p.state === 'ground') this.go(p, i, p.side * 3.5, w.joust.z * 0.5);
      return i;
    }
    if (b.cid !== w.contactId) {
      b.cid = w.contactId;
      b.jit = r.gauss() * L.jit;
      b.r = r.next();
      b.r2 = r.next();
      b.leave = r.gauss() * (0.5 - 0.4 * L.iq) + 0.12;
      b.dump = r.chance(w.mate(p).human >= 0 ? 0.03 : L.dump * TASTE[p.c.id].dump);
      b.quick = r.chance(0.3 * L.iq);
      b.fake = r.chance(0.3 * L.iq * (0.5 + p.c.set * 0.6));
      b.shot = null;
      b.fired = false;
      b.jumped = b.going = false;
    }
    if (this.seenOwn !== w.contactId) {
      this.seenOwn = w.contactId;
      if (w.lastTeam >= 0) this.pickBlocker(w.lastTeam as 0 | 1);
    }
    const used = w.lastTeam === p.team ? w.touches : 0;
    // Good defenders read the hitter's shoulders: the better the level, the more often they are already moving.
    // Nobody expects the second touch to come over, so that takes longer to see.
    const early =
        w.touches === 2 &&
        (w.lastKind === 'tip' || w.lastKind === 'spike' || w.lastKind === 'roll') &&
        this.sure(w.players[w.lastPlayer]) < 0.45, // a dump surprises, unless it always comes
      read = !early && b.r2 < 0.25 + 0.55 * L.iq * (0.6 + 0.4 * p.c.dig),
      blind = w.lastTeam !== p.team && w.time - w.contactT < (L.react + (early ? 0.12 : 0)) * (read ? 0.35 : 1) + w.feint;
    if (blind && p.state === 'ground') {
      if (w.toPlay === p.team && w.chaser[p.team] === p.id) this.go(p, i, p.p.x + (p.side * 5.2 - p.p.x) * 0.3, p.p.z * 0.85);
      return i;
    }
    if (w.toPlay === p.team && used < 3) {
      if (w.chaser[p.team] === p.id) this.playBall(p, i, b, L, used);
      else this.support(p, i, used);
    } else this.defend(p, i, b, L);
    if (!p.intent || p.intent === 'block') {
      i.mx *= L.pace;
      i.mz *= L.pace;
    }
    return i;
  }
  private pickBlocker(t: 0 | 1): void {
    const w = this.w,
      a = w.players[t * 2],
      b = w.players[t * 2 + 1];
    const cost = (p: Player): number => Math.abs(p.p.x) * 0.45 - p.c.block * 2.6 + (p.human >= 0 ? 0.6 : 0);
    this.blocker[t] = cost(a) <= cost(b) ? a.id : b.id;
    // When a person is up at the net, their partner covers the back, and the other way round.
    for (const [h, m] of [
      [a, b],
      [b, a],
    ])
      if (h.human >= 0 && m.human < 0) this.blocker[t] = Math.abs(h.p.x) < (w.orders[t] === null ? 2.4 : 3) ? h.id : m.id;
  }
  private go(p: Player, i: PInput, x: number, z: number, sharp = 0.4): number {
    const dx = x - p.p.x,
      dz = z - p.p.z,
      d = Math.hypot(dx, dz);
    if (d > 0.07) {
      const m = Math.min(1, d / sharp);
      i.mx = (dx / d) * m;
      i.mz = (dz / d) * m;
    }
    return d;
  }
  /** When and where the ball next comes down through height y on this player's side. */
  when(p: Player, y: number): { t: number; p: V3; top: number } | null {
    const w = this.w,
      e = w.time - w.pathT;
    let top = 0,
      last: { t: number; p: V3 } | null = null;
    for (const q of w.path) {
      if (q.t < e || q.p.x * p.side < 0.02) continue;
      if (q.p.y > top) top = q.p.y;
      last = { t: q.t - e, p: q.p };
      if (q.v.y < 0 && q.p.y <= y) break;
    }
    return last && { ...last, top };
  }

  private playBall(p: Player, i: PInput, b: Brain, L: Level, used: number): void {
    const w = this.w;
    if (p.state === 'dive' || p.state === 'getup' || p.state === 'land') return;
    if (used === 2) return this.attack(p, i, b, L);
    if (used === 1 && (b.dump || b.jumped)) {
      if (b.going) return this.attack(p, i, b, L, true);
      const q = this.when(p, spikeY(p.c));
      if (
        b.jumped ||
        (q && Math.abs(q.p.x) < 2.9 && q.top > spikeY(p.c) - 0.15 && q.t > 0.5 && distXZ(q.p, p.p) < p.c.speed * L.pace * (q.t - 0.4))
      ) {
        b.going = true;
        return this.attack(p, i, b, L, true);
      }
    }
    // An overpass: the other side has put it right above the net, so hit it straight away.
    if (used === 0 && !w.lastBlock && (b.jumped || b.r2 < 0.3 + 0.7 * L.iq)) {
      const q = this.when(p, spikeY(p.c));
      if (
        b.jumped ||
        (q && Math.abs(q.p.x) < 1.9 && q.top > spikeY(p.c) + 0.1 && q.t > 0.35 && q.t < 1.6 && Math.hypot(w.ball.v.x, w.ball.v.z) < 8)
      )
        return this.attack(p, i, b, L);
    }
    // Leave the ground as if to hit, then set: the block has to guess.
    if (used === 1 && b.fake) {
      const y = p.c.height + 0.32 + p.c.jump * 0.85,
        q = this.when(p, y);
      if (p.state === 'air') {
        i.jump = true;
        if (q && q.t < 0.1 && !p.intent) i.set = true;
        return;
      }
      if (q && Math.abs(q.p.x) < 2.4 && q.top > y + 0.25) {
        const jx = q.p.x + p.side * 0.15,
          tj = q.t - tUp(p.c) * 0.85 - CROUCH,
          d = Math.hypot(jx - p.p.x, q.p.z - p.p.z);
        if (tj > -0.1 && d < p.c.speed * Math.max(0, tj) + 0.5) {
          if (tj <= 0.01 && d < 0.6) i.jump = true;
          else this.go(p, i, jx, q.p.z, 0.2);
          return;
        }
      }
    }
    if (p.state === 'air') {
      if (this.cost(p) < 1 && !p.intent) {
        i.set = true;
      }
      return;
    }
    const c = p.c,
      setQ = this.when(p, c.height + 0.28),
      q = this.when(p, c.height * 0.46);
    if (!q) return;
    if (used === 0 && !w.lastBlock) {
      const l = w.land,
        out = Math.max(Math.abs(l.x) - COURT.halfL, Math.abs(l.z) - COURT.halfW);
      if (out > 0.1 + b.leave && w.lastTeam !== p.team) return;
    }
    const hot = Math.hypot(w.ball.v.x, w.ball.v.z) > 8,
      useSet = used === 1 && !!setQ && setQ.top > c.height + 0.45 && distXZ(setQ.p, p.p) < c.speed * setQ.t + 0.35 && !hot;
    const m = useSet ? setQ! : q,
      d = distXZ(v3(m.p.x + p.side * 0.3, 0, m.p.z), p.p);
    if (!p.intent) {
      // Safe players press early. Better ones more often wait for the perfect moment.
      if (m.t < (b.r2 < 0.12 + 0.5 * L.iq ? 0.095 : 0.14) + b.jit * 0.6 && distXZ(m.p, p.p) < 1.25) {
        if (useSet) i.set = true;
        else i.touch = true;
      } else if (
        !useSet &&
        q.t < 0.46 &&
        d > c.speed * q.t * 0.85 + 0.6 &&
        d < c.dive + 1.05 + c.speed * q.t * 0.4 &&
        b.r < 0.5 + 0.5 * L.iq
      ) {
        i.dive = true;
        i.mx = (q.p.x - p.p.x) / d;
        i.mz = (q.p.z - p.p.z) / d;
        return;
      } else {
        this.go(p, i, m.p.x + p.side * 0.3, m.p.z);
        return;
      }
    } else {
      if (p.intent === 'set') i.set = true;
      else i.touch = true;
    }
    // Armed: the stick is the aim now.
    i.mx = 0;
    i.mz = 0;
    if (used === 1 && b.quick && p.intent === 'set') i.mx = -p.side * 0.7;
  }
  private cost(p: Player): number {
    return distXZ(p.p, this.w.ball.p);
  }

  private attack(p: Player, i: PInput, b: Brain, L: Level, dump = false): void {
    const c = p.c,
      yc = spikeY(c),
      q = this.when(p, yc);
    if (p.state === 'air') {
      if (!q) return;
      if (!b.shot && q.t < 0.2) b.shot = this.choose(p, L, dump);
      if (b.shot) {
        i.mx = b.shot.x;
        i.mz = b.shot.z;
      }
      if (b.shot && !b.fired && q.t < 0.1 + b.jit) {
        i[b.shot.b] = true;
        b.fired = true;
      }
      if (p.hype >= 100 && b.r < 0.75) i.special = true;
      return;
    }
    if (p.state !== 'ground') return;
    const low = !q || q.top < yc - 0.3 || Math.abs(q.p.x) > 5.4;
    if (!low) {
      const jx = q.p.x + p.side * 0.32,
        jz = q.p.z,
        tj = q.t - tUp(c) * 0.97 - CROUCH,
        d = Math.hypot(jx - p.p.x, jz - p.p.z),
        run = d / (c.speed * L.pace) + 0.1;
      if (tj <= b.jit * 0.5 && d < 1.0 && tj > -0.22) {
        i.jump = true;
        b.jumped = true;
        i.mx = -p.side * 0.6;
        return;
      }
      if (tj > -0.2 && run < tj + 0.32) {
        // Hold off a couple of steps, then run in so there is speed to jump with.
        if (tj > run + 0.05) this.go(p, i, clamp(Math.abs(jx) + 2.1, 0, 7) * p.side, jz * 0.92);
        else this.go(p, i, jx, jz, 0.15);
        return;
      }
    }
    // Too low, too far or too late to jump: keep it alive over the net.
    const s = this.when(p, c.reach),
      n = this.when(p, c.height * 0.46);
    if (!n) return;
    const stand = !!s && s.top > c.reach && s.t > 0.05 && distXZ(s.p, p.p) < c.speed * s.t + 0.3,
      m = stand ? s! : n;
    const d = distXZ(m.p, p.p);
    if (p.intent) {
      if (p.intent === 'stand') i.hit = true;
      else i.touch = true;
      i.mz = b.r2 * 1.6 - 0.8;
      i.mx = -p.side * 0.5;
      return;
    }
    if (m.t < 0.14 && d < 1.25) {
      if (stand) i.hit = true;
      else i.touch = true;
    } else if (n.t < 0.4 && d > c.speed * n.t + 0.65 && d < c.dive + 1.2) {
      i.dive = true;
      i.mx = (n.p.x - p.p.x) / d;
      i.mz = (n.p.z - p.p.z) / d;
    } else this.go(p, i, m.p.x + p.side * 0.3, m.p.z);
  }

  /** Looks at the other side of the net and scores a handful of shots. */
  private choose(p: Player, L: Level, dump: boolean): { b: Shot; x: number; z: number } {
    const w = this.w,
      r = w.rng,
      f = -p.side,
      L0 = w.drill?.id === 'block' ? w.players.find((q) => q.human >= 0) : undefined;
    // The blocking lesson: always a full swing, straight at the learner.
    if (L0 && L0.team !== p.team) return { b: 'hit', x: 0.4 * f, z: clamp(w.ball.p.z / 3.6 + r.gauss() * 0.03, -0.9, 0.9) };
    if (w.drill?.id === 'joust') return { b: 'hit', x: 0.4 * f, z: 0 };
    if (w.siege) {
      // Sandcastles: whatever is worth most, or another one after a miss. The closest need a tip.
      const up = w.siege.list.filter((k) => !k.down).sort((m, n) => n.worth * n.r - m.worth * m.r),
        c = up[w.siege.streak ? 0 : w.siege.balls % up.length];
      if (c) {
        const d = Math.abs(c.x) + r.gauss() * 0.3,
          z = clamp(c.z / 3.6 + r.gauss() * 0.08, -1, 1);
        return d < 2.35 ? { b: 'touch', x: 0, z } : { b: 'hit', x: clamp(d > 5.4 ? (d - 5.4) / 2 : (d - 5.4) / 2.9, -1, 1) * f, z };
      }
    }
    const foes = w.players.filter((q) => q.team !== p.team),
      ball = w.ball.p;
    let best = { b: 'hit' as Shot, x: 0.3 * f, z: 0 },
      top = -1e9;
    for (const s of [
      ['hit', 0.7, -0.85],
      ['hit', 0.7, 0.85],
      ['hit', 0.4, 0],
      ['hit', -0.5, -0.9],
      ['hit', -0.5, 0.9],
      ['touch', 0, -0.7],
      ['touch', 0, 0.7],
      ['touch', 0, 0],
      ['touch', 0.7, -0.8],
      ['touch', 0.7, 0.8],
      ['dive', 0.6, -0.8],
      ['dive', 0.6, 0.8],
    ] as [Shot, number, number][]) {
      const depth =
          s[0] === 'hit' ? 5.4 + (s[1] > 0 ? s[1] * 2 : s[1] * 2.9) : s[0] === 'touch' ? (s[1] > 0.4 ? 5.6 : 2.1) : 4.6 + s[1] * 2.2,
        tx = f * depth,
        tz = s[2] * 3.6;
      let v = 0,
        open = 9;
      for (const q of foes) {
        const reach = q.p.y > 0.1 || q.state === 'crouch' ? 2 : 0;
        const from = w.sent[q.team],
          qz = from?.id === q.id ? lerp(from.z, q.p.z, 0.5 * L.iq) : q.p.z;
        open = Math.min(open, Math.hypot(tx - q.p.x, tz - qz) + reach);
        // Would the ball run straight into this player's hands?
        if (Math.abs(q.p.x) < 1.4) {
          const k = Math.abs(ball.x) / (Math.abs(ball.x) + depth),
            z = lerp(ball.z, tz, k);
          if (Math.abs(z - q.p.z) < 0.62) v -= s[0] === 'hit' ? 2.6 * q.c.block + (q.p.y > 0.1 ? 1.2 : 0) : 0.2;
        }
      }
      v +=
        open * (s[0] === 'hit' ? 1 : s[0] === 'touch' ? 0.72 : 0.7) +
        (s[0] === 'hit' ? 1.5 + p.c.power : p.c.control * 0.7) +
        TASTE[p.c.id][s[0] as 'hit' | 'touch' | 'dive'] +
        (s[0] === 'hit' && s[1] < 0 ? TASTE[p.c.id].sharp : 0);
      if (dump && s[0] === 'touch') v += 2.5;
      v = v * L.iq + r.gauss() * (2.3 - 1.5 * L.iq);
      if (v > top) {
        top = v;
        best = { b: s[0], x: s[1] * f, z: s[2] };
      }
    }
    best.x += r.gauss() * 0.08;
    best.z = clamp(best.z + r.gauss() * 0.1, -0.97, 0.97);
    return best;
  }

  /** What a partner sees from below while the hitter goes up: the shot with the most room, or none that stands out. */
  read(h: Player, hit: V3, t = 0.5): { b: Shot; x: number; z: number; free: boolean } {
    const w = this.w,
      f = -h.side,
      foes = w.players.filter((q) => q.team !== h.team),
      up = foes.find((q) => Math.abs(q.p.x) < 2.4 && Math.abs(q.p.z - hit.z) < 2.9 && this.goesUp(q, t)) ?? null;
    let best = { b: 'hit' as Shot, x: 0.4 * f, z: 0, free: !up },
      top = -1e9;
    for (const [b, x, z] of [
      ['hit', 0.55, -0.85],
      ['hit', 0.55, 0.85],
      ['hit', -0.6, -0.9],
      ['hit', -0.6, 0.9],
      ['touch', 0, -0.6],
      ['touch', 0, 0.6],
    ] as [Shot, number, number][]) {
      const tx = f * (b === 'touch' ? 2.1 : 5.4 + (x > 0 ? x * 2.05 : x * 2.9)),
        tz = z * 3.65;
      let room = 9;
      for (const q of foes) if (q !== up) room = Math.min(room, Math.hypot(tx - q.p.x - q.v.x * 0.2, tz - q.p.z - q.v.z * 0.2));
      const cross = lerp(hit.z, tz, Math.abs(hit.x) / (Math.abs(hit.x) + Math.abs(tx))),
        wall = up ? clamp(1 - Math.abs(cross - up.p.z - up.v.z * 0.2) / 0.75, 0, 1) : 0;
      const v = room * (b === 'touch' ? 0.6 : 1) - (b === 'hit' && x < 0 ? 0.7 : 0) - wall * (b === 'touch' ? 0.4 : 3.2);
      if (v > top) {
        top = v;
        best = { b, x: x * f, z, free: !up };
      }
    }
    return best;
  }

  private support(p: Player, i: PInput, used: number): void {
    const w = this.w,
      m = w.mate(p),
      s = p.side;
    if (used === 0) this.go(p, i, s * 2.1, clamp(m.p.z * 0.3 + p.p.z * 0.35, -2, 2));
    else if (used === 1) {
      // Partner is setting: get off the net with room to run in.
      const z = Math.abs(p.p.z) < 0.7 ? (m.p.z > 0 ? -1.4 : 1.4) : p.p.z;
      this.go(p, i, s * 3.7, clamp(z, -2.7, 2.7));
    } else this.go(p, i, s * 2.9, clamp(m.p.z * 0.68 + Math.sign(p.p.z - m.p.z || 1) * 0.45, -2.8, 2.8)); // low and close, in case the block sends it straight back
  }

  private defend(p: Player, i: PInput, b: Brain, L: Level): void {
    const w = this.w,
      foe = p.team === 0 ? 1 : 0,
      s = p.side,
      used = w.lastTeam === foe ? w.touches : 0,
      h = w.players[w.chaser[foe]];
    if (p.state === 'air') {
      if (p.intent === 'block') {
        const e = w.time - w.pathT,
          bz = w.ball.p.z + w.ball.v.z * 0.05;
        void e;
        i.mz = clamp((bz * 0.9 - p.p.z) * 2.2 * L.block, -1, 1);
        i.mx = -s * L.block;
        i.jump = true;
      }
      return;
    }
    if (p.state !== 'ground') return;
    const isB = this.blocker[p.team] === p.id,
      serving = w.lastKind === 'serve',
      q = used >= 1 && !serving ? this.when(h, spikeY(h.c)) : null;
    const threat = !!q && Math.abs(q.p.x) < 3 && q.top > COURT.netH + 0.45 && (used === 2 || b.r < 0.25 * L.iq);
    if (isB && !serving) {
      if (q && used === 2 && !threat) {
        this.go(p, i, s * 4.2, clamp(q.p.z * 0.5, -2, 2));
        return;
      }
      let z = q ? q.p.z * 0.93 + (b.r2 - 0.5) * (0.9 - 0.7 * L.iq) : clamp(w.ball.p.z * 0.4, -1.6, 1.6);
      if (q && this.signal() && this.open(p.team, q.p.z)) z -= Math.sign(q.p.z || 1) * 0.45;
      if (q) {
        const m = this.habits[h.id],
          x = Math.abs(q.p.x);
        z = lerp(z, lerp(q.p.z, m.z * Math.sign(q.p.z || 1), x / (x + Math.max(1, m.d))), this.trust(h, L));
      }
      const d = this.go(p, i, s * (threat ? 0.5 : 0.95), clamp(z, -3.4, 3.4), 0.25);
      if (threat && d < 1.2) {
        const lead = tUp(p.c) * 0.9 + CROUCH - 0.03 + b.jit;
        const going = h.state === 'air' || h.state === 'crouch' || b.r < 0.3 * (1 - L.iq);
        if (q!.t < lead && q!.t > 0.08 && going && this.goesUp(p, q!.t)) i.jump = true;
      }
      return;
    }
    const blk = w.players[this.blocker[p.team]],
      up = Math.abs(blk.p.x) < 1.8 && !serving,
      order = w.orders[p.team];
    // The person at the net has said where to stand: go there, and stay there.
    if (order !== null && blk.human >= 0) {
      this.go(p, i, s * 4.9, w.sideZ(p.team, order) * 2);
      return;
    }
    if (up) {
      // One up, one back: stand in the lane the block leaves open.
      const z = q
        ? this.signal()
          ? clamp(Math.sign(q.p.z || 1) * 1.5 + q.p.z * 0.35, -2.7, 2.7)
          : clamp(-Math.sign(blk.p.z - q.p.z * 0.6 || 1) * 0.9 - q.p.z * 0.35, -2.4, 2.4)
        : clamp(-blk.p.z * 0.4, -1.5, 1.5);
      // Seen this one before: go to where this hitter keeps putting it.
      const m = this.habits[h.id],
        sure = used >= 1 ? this.trust(h, L) : 0,
        k = q && used === 2 ? (b.r < sure ? 1 : 0) : sure * 0.5;
      if (k === 1) this.knew[p.id] = w.time; // like a goalkeeper: pick a side, never stand in between
      this.go(p, i, s * lerp(4.9, clamp(m.d + 0.45, 2.6, 6.4), k), lerp(z, clamp(m.z * Math.sign((q ? q.p.z : h.p.z) || 1), -3, 3), k));
    } else {
      const m = w.mate(p),
        up2 = p.p.z === m.p.z ? p.slot === 0 : p.p.z < m.p.z;
      this.go(p, i, s * (serving ? 5.4 : 5), up2 ? -1.9 : 1.9);
    }
  }

  private serve(p: Player, i: PInput, b: Brain, L: Level): void {
    const w = this.w,
      r = w.rng;
    if (!p.serve) {
      if (!b.serveAt) {
        b.serveAt = 0.6 + r.next() * 0.7;
        const k = r.next(),
          id = p.c.id;
        b.serveKind =
          id === 'panda'
            ? k < 0.75
              ? 'jump'
              : 'float'
            : id === 'penguin'
              ? k < 0.7
                ? 'jumpfloat'
                : 'jump'
              : id === 'platypus'
                ? k < 0.55
                  ? 'jumpfloat'
                  : k < 0.85
                    ? 'float'
                    : 'under'
                : k < 0.45
                  ? 'jump'
                  : 'float';
        b.sx = (r.next() * 1.1 - 0.2) * -p.side;
        b.sz = (r.chance(0.5) ? 1 : -1) * (0.25 + 0.6 * r.next()) * (r.chance(0.25) ? 0.1 : 1);
        b.jit = r.gauss() * L.jit * 0.95;
        b.r = r.next();
        b.fired = false;
        b.r2 = r.range(-2.4, 2.4);
      }
      i.mz = clamp(b.r2 - p.p.z, -1, 1);
      if (w.pt > b.serveAt) {
        i[BTN[b.serveKind]] = true;
        i.mz = 0;
      }
      return;
    }
    i.mx = b.sx;
    i.mz = b.sz;
    if (p.hype >= 100 && b.r < 0.3) i.special = true;
    if (!b.fired && p.serve.t - p.serve.tc >= b.jit) {
      i.hit = true;
      b.fired = true;
    }
  }
}
