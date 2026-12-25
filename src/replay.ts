import { World, type GameEvent } from './sim/world.ts';
import { Player } from './sim/player.ts';
import { copy, lerp } from './core/math.ts';
import type { Ball } from './sim/ball.ts';
import { BALL, COURT } from './sim/constants.ts';
import { inTheWay, type Shot } from './replaycam.ts';

interface Snap {
  t: number;
  ball: Ball;
  pl: Player[];
  w: Pick<
    World,
    'phase' | 'pt' | 'toPlay' | 'chaser' | 'lastTeam' | 'touches' | 'winner' | 'land' | 'landT' | 'time' | 'contactT' | 'serving' | 'rally'
  >;
}
const KEYS = [
  'state',
  'st',
  'intent',
  'it',
  'yaw',
  'swing',
  'swingT',
  'lean',
  'push',
  'handsDown',
  'mood',
  'armedSpecial',
  'joust',
] as const;

/** Keeps the last few seconds of play and shows them again as a "ghost" world the normal view can draw. */
export class Replay {
  private buf: Snap[] = [];
  private n = 0;
  playing = false;
  private at = 0;
  private end = 0;
  private i = 0;
  ghost: World | null = null;
  private events: { t: number; e: GameEvent }[] = [];
  private quiet = 0;
  rate = 0.42;
  hold = 0;
  /** The best point of the match so far, kept for the results screen. */
  best: { score: number; buf: Snap[]; events: { t: number; e: GameEvent }[]; end: number } | null = null;
  after: (() => void) | null = null;
  private slowAt = Infinity;
  reset(): void {
    this.buf.length = 0;
    this.events.length = 0;
    this.best = null;
    this.after = null;
    this.playing = false;
    this.ghost = null;
    this.quiet = 0;
  }
  record(w: World, events: GameEvent[]): void {
    for (const e of events)
      if (
        e.t === 'contact' ||
        e.t === 'block' ||
        e.t === 'joust' ||
        e.t === 'jousted' ||
        e.t === 'ball' ||
        e.t === 'land' ||
        e.t === 'jump' ||
        e.t === 'dive'
      )
        this.events.push({ t: w.time, e });
    if (this.n++ % 2) return;
    const b = w.ball;
    const pl = w.players.map((p) => {
      const q = Object.create(Player.prototype) as Player;
      q.id = p.id;
      q.team = p.team;
      q.slot = p.slot;
      q.c = p.c;
      q.side = p.side;
      q.human = -1;
      q.p = copy(p.p);
      q.v = copy(p.v);
      q.prev = q.p;
      for (const k of KEYS) (q as unknown as Record<string, unknown>)[k] = p[k];
      q.serve = p.serve ? { ...p.serve } : null;
      q.hype = 0;
      return q;
    });
    this.buf.push({
      t: w.time,
      ball: { ...b, p: copy(b.p), v: copy(b.v), w: copy(b.w) },
      pl,
      w: {
        phase: w.phase,
        pt: w.pt,
        toPlay: w.toPlay,
        chaser: [...w.chaser],
        lastTeam: w.lastTeam,
        touches: w.touches,
        winner: w.winner,
        land: w.land,
        landT: w.landT,
        time: w.time,
        contactT: w.contactT,
        serving: w.serving,
        rally: w.rally,
      },
    });
    if (this.buf.length > 60 * 5) {
      this.buf.shift();
      while (this.events.length && this.events[0].t < this.buf[0].t) this.events.shift();
    }
  }
  /** Called a moment after each point: long rallies, digs, blocks, jousts and special moves make a play worth keeping. */
  keep(w: World, why: string, special: boolean, ago: number): void {
    const end = w.time - ago,
      digs = this.events.filter((q) => q.e.t === 'contact' && q.e.kind === 'dig').length,
      WORTH: Record<string, number> = { block: 2.5, joust: 2.5, tool: 1.8, kill: 1, dump: 1.6, tip: 1, ace: 1.2, floor: 0.3 };
    const score = Math.min(9, w.rally * 0.6) + (special ? 2.5 : 0) + digs * 0.8 + (WORTH[why] ?? -2);
    if (score < 3 || score <= (this.best?.score ?? 0) || this.buf.length < 60) return;
    this.best = { score, buf: this.buf.slice(), events: this.events.slice(), end: end + 0.3 };
  }
  get leading(): boolean {
    return this.at < this.slowAt && this.slowAt < Infinity;
  }
  startBest(w: World): boolean {
    const b = this.best;
    if (!b) return false;
    this.buf = b.buf.slice();
    this.events = b.events.slice();
    this.i = 0;
    this.at = this.buf[0].t;
    this.end = Math.min(b.end, this.buf[this.buf.length - 1].t - 0.02);
    this.slowAt = this.end - 1.5;
    this.rate = 0.85;
    this.hold = 0.5;
    this.haunt(w);
    return true;
  }
  private haunt(w: World): void {
    this.playing = true;
    const g = Object.create(World.prototype) as World;
    Object.assign(g, {
      events: [],
      cfg: w.cfg,
      drill: null,
      score: w.score,
      sets: w.sets,
      ai: w.ai,
      serving: w.serving,
      wind: w.wind,
      order: w.order,
      longest: w.longest,
      crossing: [],
    });
    (g as unknown as { ghostOf: World }).ghostOf = w;
    this.ghost = g;
  }
  /** Decides whether the point that just ended deserves another look. */
  wants(w: World, why: string, special: boolean): boolean {
    this.quiet++;
    const s =
      (special ? 3 : 0) +
      (why === 'block' || why === 'joust' ? 2 : why === 'tool' ? 2 : why === 'ace' ? 1 : 0) +
      (w.rally >= 9 ? 2 : w.rally >= 6 ? 1 : 0) +
      (why === 'kill' || why === 'dump' ? 0.6 : 0) +
      this.quiet * 0.3;
    if (s < 2.6 || this.quiet < 2) return false;
    this.quiet = 0;
    return true;
  }
  /** How far a landing was from the nearest line that mattered, in centimetres. Negative is in. Null when it was not close. */
  static margin(p: { x: number; z: number }): { cm: number; end: boolean } | null {
    const ex = Math.abs(p.x) - COURT.halfL - BALL.r * 0.6,
      ez = Math.abs(p.z) - COURT.halfW - BALL.r * 0.6,
      end = ex > 0 === ez > 0 ? ex > ez : ex > 0,
      d = end ? ex : ez;
    if (Math.abs(d) > 0.2) return null;
    return { cm: Math.round(d * 100), end };
  }
  start(w: World, before: number, after: number, rate = 0.42, hold = 0): boolean {
    this.rate = rate;
    this.hold = hold;
    this.slowAt = Infinity;
    const end = w.time - w.pt + after;
    this.i = this.buf.findIndex((s) => s.t >= end - after - before);
    if (this.i < 0 || this.buf.length < 30) return false;
    this.at = this.buf[this.i].t;
    this.end = Math.min(end, this.buf[this.buf.length - 1].t - 0.02);
    this.haunt(w);
    return true;
  }
  /** Which end of the net to film from: the one with fewer bodies in the way, and across from the landing when they are equal. */
  side(): number {
    const shots: Shot[] = this.buf
      .filter((s, k) => k % 3 === 0 && s.t >= this.at && s.t <= this.end)
      .map((s) => ({
        ball: s.ball.p,
        far: s.t < this.slowAt && this.slowAt < Infinity ? 1 : 0,
        bodies: s.pl.map((q) => ({ p: q.p, h: q.c.height, r: q.c.radius })),
      }));
    const s = (shots[shots.length - 1]?.ball.x ?? 0) > 0 ? -1 : 1;
    return inTheWay(shots, s) <= inTheWay(shots, -s) ? s : -s;
  }
  /** Advances playback; returns the events passed, for effects and sound. */
  step(dt: number): { a: number; events: GameEvent[] } {
    if (this.at > this.slowAt) this.rate = 0.42;
    const t0 = this.at;
    this.at += dt * this.rate;
    while (this.i < this.buf.length - 2 && this.buf[this.i + 1].t <= this.at) this.i++;
    const A = this.buf[this.i],
      B = this.buf[this.i + 1] ?? A,
      a = B.t > A.t ? Math.min(1, (this.at - A.t) / (B.t - A.t)) : 0,
      g = this.ghost!;
    B.pl.forEach((q, k) => {
      q.prev = A.pl[k].p;
    });
    Object.assign(g, B.w, { players: B.pl, ball: B.ball, ballPrev: A.ball.p, time: lerp(A.t, B.t, a) });
    if (this.at >= this.end) {
      this.at = this.end;
      this.hold -= dt;
      if (this.hold <= 0) this.playing = false;
    }
    return { a, events: this.events.filter((e) => e.t > t0 && e.t <= this.at).map((e) => e.e) };
  }
}
