import { type V3, v3, copy, clamp, lerp, damp, Rng, distXZ } from '../core/math.ts';
import { COURT, BALL, DT, useBall, type BallKind } from './constants.ts';
import { AIR, makeBall, stepBall, type Ball, type BallHit, type Plate, type Capsule } from './ball.ts';
import { solveArc, solvePoke, solveDrive, fly, predict, spin, type PathPoint } from './ballistics.ts';
import { CHARS, type CharId } from './characters.ts';
import { Player, PG, CROUCH, jumpV, tUp, spikeY, noInput, type PInput, type Intent, type ServeKind } from './player.ts';
import { AI, type Difficulty } from './ai.ts';
import { DRILLS, type Drill, type DrillId } from './drills.ts';
import { Siege } from './castles.ts';

export type Phase = 'ready' | 'serve' | 'rally' | 'point' | 'over';
export type Grade = 'perfect' | 'good' | 'ok' | 'poor';
export type PointWhy = 'kill' | 'ace' | 'block' | 'out' | 'net' | 'tool' | 'tip' | 'dump' | 'fault' | 'antenna' | 'floor' | 'joust';
/** Why a touch fell short: pressed too soon, too late, too far from the ball, or standing too far forward for it. */
export type Fault = 'early' | 'late' | 'far' | 'deep';
export type GameEvent =
  | {
      t: 'contact';
      player: number;
      kind: Intent | 'serve';
      grade: Grade;
      speed: number;
      p: V3;
      special: boolean;
      serve?: ServeKind;
      note?: 'pancake' | 'chain' | 'overhand';
      /** What cost the most, when a touch was not perfect. */
      why?: Fault;
    }
  | { t: 'block'; player: number; p: V3; edge: number; speed: number }
  | { t: 'body'; player: number; p: V3; speed: number }
  | { t: 'ball'; kind: BallHit['kind']; p: V3; n: V3; speed: number }
  | { t: 'point'; team: 0 | 1; why: PointWhy; player: number; p: V3; inside: boolean }
  | { t: 'jump' | 'land' | 'dive' | 'toss' | 'whiff' | 'swing' | 'stun' | 'ready' | 'read'; player: number; p: V3 }
  | { t: 'joust' | 'jousted'; player: number; rival: number; p: V3; even: boolean }
  | { t: 'five'; p: V3 }
  | { t: 'emote'; player: number; kind: number }
  | { t: 'change' }
  | { t: 'call'; player: number; shot: 'line' | 'angle' | 'cut' | 'tip' | 'free' | 'left' | 'right' | 'middle'; x: number; z: number }
  | { t: 'whistle' | 'serveReady' | 'timeSlow' | 'drill' }
  | { t: 'crash'; p: V3; pts: number; size: number }
  | { t: 'wave'; n: number }
  | { t: 'siege'; score: number }
  | { t: 'set' | 'match'; team: 0 | 1 };

/** Left, middle or right of your own court, facing the net. */
export type Side = -1 | 0 | 1;
/** Two buttons pressed this close together count as both. */
const CALL_WAIT = 0.09;

export interface MatchConfig {
  chars: [[CharId, CharId], [CharId, CharId]];
  humans?: number[]; // control slot per player id, -1 for AI
  difficulty?: Difficulty;
  points?: number;
  sets?: number;
  seed?: number;
  lead?: number; // head start in points: above zero for team 0, below for team 1
  change?: boolean; // teams change ends every seven points (sets to 11 or more)
  assist?: boolean; // wider timing windows for human players
  follow?: boolean; // a lone human always controls whoever plays the ball
  drill?: DrillId; // training mode: no score
  names?: string[];
  styles?: number[]; // rivals can have their own names and outfits, per player id
  ball?: BallKind;
  wind?: number; // top wind speed, m/s
  snow?: boolean; // slippery: everyone but the penguin takes longer to start and stop
  indoor?: boolean; // wooden floor: the ball bounces
}
/** Cost of a contact: 0 is the ideal ball position for that move, above 1 is out of reach. */
interface Zone {
  hd: number;
  hs: number;
  y: number;
  ys: number;
  ttl: number;
}

export class World {
  cfg: MatchConfig;
  rng: Rng;
  ball: Ball = makeBall();
  ballPrev: V3 = v3();
  players: Player[] = [];
  phase: Phase = 'ready';
  pt = 0;
  time = 0;
  score: [number, number] = [0, 0];
  sets: [number, number] = [0, 0];
  setScores: [number, number][] = [];
  /** Where every point of the match came down, seen with team 0 on the left, and who won it. */
  marks: { x: number; z: number; team: 0 | 1 }[] = [];
  serving: 0 | 1 = 0;
  order: [number, number] = [0, 0];
  /** Seconds of doubt for the computer's defenders: after a Zen Drop they braced for a full swing, after a Banana Curve they set off the wrong way. */ feint = 0;
  /** Set by a curving or icy spike: hard to dig cleanly. */ sting = 0;
  touches = 0;
  lastTeam: 0 | 1 | -1 = -1;
  lastPlayer = -1;
  lastKind: Intent | 'serve' | 'none' = 'none';
  lastBlock = false;
  attacker = -1;
  heavy = 0;
  rally = 0;
  contactId = 0;
  contactT = 0;
  winner: 0 | 1 | -1 = -1;
  path: PathPoint[] = [];
  pathT = 0;
  land: V3 = v3();
  landT = 0;
  private called = -1;
  /** Where each team's blocker has sent the partner behind them, until the ball is theirs again. */
  orders: [Side | null, Side | null] = [null, null];
  /** Who a call has just sent somewhere, and where along the net they stood: the hitter, eyes on the ball, half misses the move. */
  sent: [{ id: number; z: number } | null, { id: number; z: number } | null] = [null, null];
  /** Per player: call buttons pressed a moment ago, waiting to see whether the other one follows. */
  private saying: ({ l: boolean; r: boolean; t: number } | null)[] = [null, null, null, null];
  toPlay: 0 | 1 = 0;
  chaser: [number, number] = [0, 2];
  events: GameEvent[] = [];
  ai: AI;
  holder = -1;
  crossed = false;
  /** Perfect touches in a row on this side of the net. Two of them make the third one count for more. */
  chain = 0;
  longest = 0;
  private fived = false;
  /** Two rivals pushing the ball at each other above the tape. push runs from -1 to 1; above 0 the left pair is winning. */
  joust: {
    a: number;
    b: number;
    t: number;
    push: number;
    y: number;
    z: number;
    /** How each side feels today: chance, for the computer only. */ form: [number, number];
  } | null = null;
  private jousted = -1;
  /** The Sandcastles game, when that is what is being played. */ siege: Siege | null = null;
  drill: Drill | null = null;
  drillOk = 0;
  private drillHit = false;

  constructor(cfg: MatchConfig) {
    this.cfg = cfg;
    this.rng = new Rng(cfg.seed ?? 1);
    for (let i = 0; i < 4; i++) {
      const p = new Player(i, i < 2 ? 0 : 1, (i % 2) as 0 | 1, {
        ...CHARS[cfg.chars[i < 2 ? 0 : 1][i % 2]],
        ...(cfg.names?.[i] ? { name: cfg.names[i] } : {}),
      });
      p.human = cfg.humans?.[i] ?? -1;
      this.players.push(p);
      p.p = this.home(p);
      p.p.x *= 1.25;
      p.prev = copy(p.p);
    }
    if (cfg.indoor) this.ball.floor = 0.72;
    this.ai = new AI(this, cfg.difficulty ?? 'normal');
    this.drill = cfg.drill ? DRILLS[cfg.drill] : null;
    this.serving = this.rng.chance(0.5) ? 0 : 1;
    this.score = this.fresh();
    if (this.drill) {
      const m = this.me();
      this.serving = m.team;
      this.order[m.team] = m.slot;
    }
    if (cfg.drill === 'castles') this.siege = new Siege(this);
    this.beginServe();
  }
  mate(p: Player): Player {
    return this.players[p.id ^ 1];
  }
  server(): Player {
    return this.players[this.serving * 2 + this.order[this.serving]];
  }
  /** The first human: the pupil in training drills. */
  me(): Player {
    return this.players.find((p) => p.human >= 0) ?? this.players[0];
  }
  home(p: Player): V3 {
    if (this.drill) return this.drill.home(p, this.me(), this);
    return v3(p.side * (p.slot ? 5.4 : 4.6), 0, p.slot ? 1.9 : -1.9);
  }
  emit(e: GameEvent): void {
    this.events.push(e);
  }
  /** Which team plays the half on that side of the net. */
  teamOn(x: number): 0 | 1 {
    return x < 0 === this.players[0].side < 0 ? 0 : 1;
  }
  /** Who still has to get round the post to their new end. */
  crossing = [false, false, false, false];
  private changeEnds(): void {
    for (const p of this.players) {
      p.side = -p.side;
      this.crossing[p.id] = true;
    }
    this.emit({ t: 'change' });
  }

  /** This rally's wind. It wanders from point to point, so nobody is stuck with the bad side. */
  wind = { x: 0, z: 0 };
  private windA = 0;
  private blow(): void {
    const W = this.cfg.wind ?? 0;
    if (!W || this.cfg.indoor || this.drill) return;
    const r = this.rng;
    this.windA = this.windA ? this.windA + r.gauss() * 0.9 : r.range(0.1, 6.28);
    const s = W * r.range(0.45, 1);
    this.wind = { x: Math.cos(this.windA) * s, z: Math.sin(this.windA) * s };
  }
  beginServe(): void {
    this.blow();
    this.phase = 'ready';
    this.pt = 0;
    this.touches = 0;
    this.lastTeam = -1;
    this.lastPlayer = -1;
    this.lastKind = 'none';
    this.lastBlock = false;
    this.attacker = -1;
    this.heavy = this.feint = this.sting = 0;
    this.rally = 0;
    this.crossed = false;
    this.chain = 0;
    this.fived = false;
    this.orders = [null, null];
    this.sent = [null, null];
    this.saying = [null, null, null, null];
    const s = this.server();
    this.holder = s.id;
    s.serveTries = 0;
    this.drillHit = false;
    if (this.drill?.feed) {
      this.holder = -1;
      this.ball.p = v3(0, -3, 0);
      this.ball.v = v3();
      this.ballPrev = copy(this.ball.p);
    }
    this.ball.live = false;
    this.ball.float = 0;
    this.toPlay = this.serving === 0 ? 1 : 0;
    if (this.cfg.follow && s.human < 0 && this.mate(s).human >= 0) this.swap(this.mate(s), s);
    this.joust = null;
    this.jousted = -1;
    for (const p of this.players) {
      p.joust = false;
      p.emoteT = 9;
      p.mood = 0;
      p.disarm();
      p.serve = null;
      p.dropAim();
      if (p.state !== 'ground') p.go('ground');
      p.p.y = 0;
      p.v = v3();
    }
  }

  /** Advances one fixed step. inputs is indexed by control slot (one per human). */
  step(inputs: PInput[] = []): void {
    AIR.x = this.wind.x;
    AIR.z = this.wind.z;
    useBall(this.cfg.ball ?? 'match');
    const dt = DT;
    this.time += dt;
    this.pt += dt;
    this.ballPrev = copy(this.ball.p);
    const seen = this.events.length;
    for (const p of this.players) {
      p.prev = copy(p.p);
      p.old = p.inp;
      p.inp =
        p.human >= 0
          ? { ...(inputs[p.human] ?? noInput()) }
          : this.drill?.frozen(p, this.me())
            ? { ...noInput(), jump: !!this.drill.spar?.(this, p, this.me()) }
            : this.ai.think(p, dt);
      if (p.human >= 0 && p.inp.twin) p.splitStick(p.inp.callL && !this.directs(p));
      p.trackAim(dt);
      if (p.human >= 0) this.listen(p, dt);
    }
    if (this.phase === 'ready') this.readyStep(dt);
    for (const p of this.players) if (!p.joust) this.stepPlayer(p, dt);
    this.separate();
    if (this.joust) this.stepJoust(dt);
    else if (this.ball.live) this.stepLive(dt);
    else if (this.holder >= 0) this.carry(this.players[this.holder]);
    if (this.cfg.assist && !this.drill) this.shout();
    if (this.drill && !this.drillHit)
      for (let k = seen; k < this.events.length; k++)
        if (this.drill.ok(this.events[k], this, this.me())) {
          this.drillHit = true;
          this.drillOk++;
          this.emit({ t: 'drill' });
          break;
        }
    this.siege?.step(dt);
    if (this.phase === 'point' && this.pt > (this.siege ? 0.75 : this.drill ? 1.1 : 2.6)) this.nextPoint();
  }

  // ---------------------------------------------------------------- players
  private readyStep(dt: number): void {
    // Players stroll to their places; the server takes the ball behind the line.
    let there = true;
    for (const p of this.players) {
      const s = p.id === this.holder,
        q = s ? v3(p.side * 9.2, 0, 0.8) : this.home(p);
      if (s) q.z = clamp(p.p.z, -3, 3);
      let hurry = false;
      if (this.crossing[p.id]) {
        // Round the near post, one lane per team, at a run.
        const lane = (p.side < 0 ? 5.5 : 6.6) + p.slot * 0.35;
        if (p.p.x * p.side > 0.9) this.crossing[p.id] = false;
        else {
          hurry = true;
          q.x = (p.p.z > lane - 0.6 ? 1.4 : -0.9) * p.side;
          q.z = lane;
        }
      }
      const d = distXZ(p.p, q),
        sp = hurry ? p.c.speed * 1.15 : Math.min(p.c.speed * 0.85, d * 6);
      if (d > (this.drill ? 0.4 : 0.15)) there = there && !s && !this.drill;
      p.v.x = d > 0.02 ? ((q.x - p.p.x) / d) * sp : 0;
      p.v.z = d > 0.02 ? ((q.z - p.p.z) / d) * sp : 0;
      p.turn(d > 0.4 ? Math.atan2(p.v.z, p.v.x) : p.side < 0 ? 0 : Math.PI, dt, 9);
    }
    if (this.drill?.feed) {
      if (there && this.pt > (this.siege ? 0.35 : 0.8) && !this.siege?.done) {
        for (const p of this.players) p.v = v3();
        this.drill.feed(this, this.me());
      }
      return;
    }
    if (there && this.pt > 0.7) {
      this.phase = 'serve';
      this.pt = 0;
      const s = this.server();
      s.go('serve');
      s.v = v3();
      this.emit({ t: 'whistle' });
      this.emit({ t: 'serveReady' });
    }
  }
  private carry(p: Player): void {
    const b = this.ball,
      f = v3(Math.cos(p.yaw), 0, Math.sin(p.yaw));
    b.p = v3(p.p.x + f.x * (p.c.radius + 0.22), p.p.y + p.c.height * 0.56, p.p.z + f.z * (p.c.radius + 0.22));
    b.v = v3();
    b.w = v3();
    b.side = p.side;
  }
  canTouch(p: Player): boolean {
    if (this.phase !== 'rally' || p.cool > 0 || p.state === 'stun') return false;
    // Over the tape a hand may reach a little way across. Under it or through it, never.
    if (this.ball.p.y < COURT.netH ? this.ball.side !== p.side : this.ball.p.x * p.side < -0.12) return false;
    if (this.lastTeam !== p.team) return true;
    return this.touches < 3 && (this.lastPlayer !== p.id || this.lastBlock);
  }

  /** A person at the net while the other side has the ball: the jump button bends the knees, and letting go jumps. */
  private windsUp(p: Player): boolean {
    return p.human >= 0 && this.toPlay !== p.team && Math.abs(p.p.x) < 2.2;
  }
  private windUp(p: Player, dt: number): void {
    const i = p.inp,
      b = this.ball,
      sp1 = i.special && p.hype >= 100;
    // The ball came over some other way, or the rally ended: stand up again.
    if (this.phase !== 'rally' || (this.toPlay === p.team && b.p.x * p.side > 0.4)) return p.go('ground');
    if (p.pressed('dive')) return this.startDive(p, sp1);
    if (p.pressed('touch') || p.pressed('set')) {
      p.go('ground');
      return p.arm(p.pressed('touch') ? 'bump' : 'set', sp1);
    }
    if (!i.jump) {
      // Let go. A quick tap still bends the knees for a moment first, exactly as any other jump does.
      const bent = p.st;
      p.go('crouch');
      p.st = bent;
      if (bent >= CROUCH) this.takeOff(p);
      return;
    }
    // Knees bent, feet still shuffling along the net to stay in front of the hitter.
    const sp = p.c.speed * 0.5,
      k = damp(12, dt),
      far = Math.abs(p.p.x) > 1.2 ? -p.side * 1.6 : 0;
    p.v.x += (clamp(i.mx * sp + far, -sp, sp) - p.v.x) * k;
    p.v.z += (i.mz * sp - p.v.z) * k;
    p.turn(p.side < 0 ? 0 : Math.PI, dt, 18);
  }
  private takeOff(p: Player): void {
    const c = p.c,
      run = clamp(Math.hypot(p.v.x, p.v.z) / c.speed, 0, 1);
    p.v.y = jumpV(c) * (0.965 + 0.05 * run);
    p.v.x *= 0.5;
    p.v.z *= 0.5;
    p.go('air');
    p.handsDown = false;
    p.push = 0;
    p.lean = 0;
    this.emit({ t: 'jump', player: p.id, p: copy(p.p) });
    if (Math.abs(p.p.x) < 1.5 && (this.toPlay !== p.team || this.ball.p.x * p.side < 0)) p.arm('block', false);
  }

  private stepPlayer(p: Player, dt: number): void {
    const c = p.c,
      i = p.inp;
    p.st += dt;
    p.it += dt;
    p.swingT += dt;
    if (p.cool > 0) p.cool -= dt;
    if (this.phase === 'ready') {
      p.p.x += p.v.x * dt;
      p.p.z += p.v.z * dt;
      return;
    }
    const toNet = p.side < 0 ? 0 : Math.PI,
      b = this.ball;
    const ballYaw = Math.atan2(b.p.z - p.p.z, b.p.x - p.p.x);
    switch (p.state) {
      case 'serve':
        this.stepServe(p, dt);
        return;
      case 'ground': {
        const sp = c.speed;
        let tx = i.mx * sp,
          tz = i.mz * sp;
        const m = Math.hypot(i.mx, i.mz);
        if (m > 1) {
          tx /= m;
          tz /= m;
        }
        if (this.phase === 'point') {
          tx *= 0.4;
          tz *= 0.4;
        }
        if (this.phase === 'over') {
          // Winners come together centre stage; the others hang back.
          const w = p.team === this.winner,
            x = p.side * (w ? 3.6 : 5) + (p.slot ? 0.85 : -0.85),
            z = w ? 1.4 : -2.6,
            d = Math.hypot(x - p.p.x, z - p.p.z),
            q = Math.min(sp * 0.6, d * 3);
          tx = d > 0.05 ? ((x - p.p.x) / d) * q : 0;
          tz = d > 0.05 ? ((z - p.p.z) / d) * q : 0;
        }
        if (p.intent && p.intent !== 'block') {
          // Committed to a touch: the feet shuffle under the ball. On a keyboard the move keys now aim; a controller has
          // a button for that, so its stick still moves: it steers the shuffle, and walks away if pulled away.
          const spot = this.meet(p);
          if (!i.twin) tx = tz = 0;
          if (spot) {
            const dx = spot.x - p.p.x,
              dz = spot.z - p.p.z,
              d = Math.hypot(dx, dz),
              leaving = d > 0.5 && tx * dx + tz * dz < -0.35 * sp * d;
            if (d > 0.03 && d < 2.2 && !leaving) {
              const q = Math.min(sp * 0.72, d * 11);
              tx = tx * 0.5 + (dx / d) * q;
              tz = tz * 0.5 + (dz / d) * q;
              const v = Math.hypot(tx, tz);
              if (v > sp) {
                tx *= sp / v;
                tz *= sp / v;
              }
            }
          }
        }
        const dv = Math.hypot(tx - p.v.x, tz - p.v.z),
          a = c.accel * (this.cfg.snow && c.id !== 'penguin' ? 0.6 : 1) * dt,
          k = dv > a ? a / dv : 1;
        p.v.x += (tx - p.v.x) * k;
        p.v.z += (tz - p.v.z) * k;
        const vs = Math.hypot(p.v.x, p.v.z);
        const m2 = this.mate(p),
          dm = distXZ(p.p, m2.p),
          five = this.phase === 'point' && p.mood > 0 && this.pt > 0.45 && this.pt < 2.2 && dm < 1.7;
        if (five && !this.fived && dm < 1.2 && p.id < m2.id) {
          this.fived = true;
          this.emit({ t: 'five', p: v3((p.p.x + m2.p.x) / 2, (p.c.reach + m2.c.reach) / 2 - 0.25, (p.p.z + m2.p.z) / 2) });
        }
        const face = five
          ? Math.atan2(m2.p.z - p.p.z, m2.p.x - p.p.x)
          : this.phase === 'point' || this.phase === 'over'
            ? vs > 0.5
              ? Math.atan2(p.v.z, p.v.x)
              : Math.PI / 2
            : p.intent
              ? ballYaw
              : vs > c.speed * 0.6 && !this.near(p, 2)
                ? Math.atan2(p.v.z, p.v.x)
                : this.toPlay === p.team
                  ? ballYaw
                  : toNet;
        p.turn(face, dt, 13);
        // Between points the buttons are for showing off.
        p.emoteT += dt;
        if (this.phase === 'point' && this.pt > 0.5) {
          const k =
            p.human >= 0
              ? p.pressed('special')
                ? 5
                : p.pressed('jump')
                  ? 4
                  : p.pressed('hit')
                    ? 1
                    : p.pressed('set')
                      ? 2
                      : p.pressed('touch')
                        ? 3
                        : 0
              : p.mood > 0 && this.fived && this.pt > 1.5 && p.emoteT > 3
                ? Math.min(5, 1 + ((this.contactId + p.id) % 6))
                : 0;
          if (k && p.emoteT > 0.5) {
            p.emote = k;
            p.emoteT = 0;
            if (p.human >= 0) this.emit({ t: 'emote', player: p.id, kind: k });
          }
        }
        if (this.phase !== 'rally') break;
        const sp1 = i.special && p.hype >= 100;
        if (p.pressed('jump')) {
          p.disarm();
          p.go(this.windsUp(p) ? 'load' : 'crouch');
        } else if (p.pressed('dive')) this.startDive(p, sp1);
        else if (p.pressed('touch')) p.arm('bump', sp1);
        else if (p.pressed('set')) p.arm('set', sp1);
        else if (p.pressed('hit')) p.arm('stand', sp1);
        else if (p.intent) {
          const held = p.intent === 'bump' ? i.touch : p.intent === 'set' ? i.set : i.hit;
          if (p.it > 0.4 && (!held || p.it > 1.1)) p.disarm();
        }
        break;
      }
      case 'load':
        this.windUp(p, dt);
        break;
      case 'crouch':
        p.v.x *= 1 - 5 * dt;
        p.v.z *= 1 - 5 * dt;
        p.turn(toNet, dt, 18);
        if (p.st >= CROUCH) this.takeOff(p);
        break;
      case 'air': {
        p.v.y -= PG * dt;
        const sp1 = i.special && p.hype >= 100;
        if (p.intent === 'block') {
          const a = p.hands();
          p.lean += (a.z - p.lean) * damp(14, dt);
          p.push += (clamp(a.x * -p.side, 0, 1) - p.push) * damp(10, dt);
          p.v.z += (a.z * 1.3 - p.v.z) * damp(3, dt);
          if (p.pressed('dive')) p.handsDown = !p.handsDown;
        } else if (this.phase === 'rally' && this.canTouch(p) && this.near(p, 1.7)) {
          // A little mid-air drift towards the ball keeps a good approach from being wasted.
          const dx = b.p.x + p.side * 0.28 - p.p.x,
            dz = b.p.z - p.p.z;
          p.v.x += clamp(dx * 9, -7, 7) * dt;
          p.v.z += clamp(dz * 9, -7, 7) * dt;
        }
        if (i.twin && p.intent !== 'block') this.steer(p, dt);
        p.turn(toNet, dt, 10);
        const kind: Intent | null = p.pressed('hit')
          ? 'spike'
          : p.pressed('touch')
            ? 'tip'
            : p.pressed('set')
              ? 'jumpset'
              : p.pressed('dive') && p.intent !== 'block'
                ? 'roll'
                : null;
        if (kind && (p.intent !== 'block' || this.canTouch(p)) && !(p.intent && p.intent !== 'block' && p.it < 0.2)) {
          p.arm(kind, sp1);
          if (kind !== 'jumpset') this.emit({ t: 'swing', player: p.id, p: copy(p.p) });
        }
        if (p.intent && p.intent !== 'block' && p.it > this.zone(p, p.intent).ttl) {
          p.disarm();
          this.emit({ t: 'whiff', player: p.id, p: copy(p.p) });
        }
        if (p.p.y + p.v.y * dt <= 0) {
          p.p.y = 0;
          p.v.y = 0;
          p.v.x *= 0.4;
          p.v.z *= 0.4;
          p.disarm();
          p.go('land');
          this.emit({ t: 'land', player: p.id, p: copy(p.p) });
        }
        break;
      }
      case 'land':
        p.v.x *= 1 - 9 * dt;
        p.v.z *= 1 - 9 * dt;
        if (p.st > 0.13) p.go('ground');
        break;
      case 'dive': {
        const T = 0.52,
          k = clamp(p.st / T, 0, 1),
          d = p.diveLen;
        const s = (d / T) * 1.7 * (1 - k) * (1 - k * 0.3) + 0.3;
        p.v.x = p.diveDir.x * s;
        p.v.z = p.diveDir.z * s;
        p.p.y = Math.max(0, Math.sin(Math.min(1, p.st / 0.24) * Math.PI) * 0.16);
        if (p.st > T) {
          p.disarm();
          p.p.y = 0;
          p.go('getup');
        }
        break;
      }
      case 'getup':
        p.v.x *= 1 - 10 * dt;
        p.v.z *= 1 - 10 * dt;
        if (p.st > 0.3) p.go('ground');
        break;
      case 'stun':
        p.v.x *= 1 - 5 * dt;
        p.v.z *= 1 - 5 * dt;
        if (p.st > 0.75) p.go('ground');
        break;
    }
    // Only a jump may carry vertical speed. Anyone knocked out of one still falls to the sand, and nobody goes through it.
    if (p.state !== 'air') p.v.y = p.p.y > 0 && p.state !== 'dive' ? p.v.y - PG * dt : 0;
    p.p.x += p.v.x * dt;
    p.p.y = Math.max(0, p.p.y + p.v.y * dt);
    p.p.z += p.v.z * dt;
    // Stay on your own side and inside the arena.
    const nx = p.side * p.p.x;
    if (nx < 0.34) {
      p.p.x = p.side * 0.34;
      if (p.v.x * p.side < 0) p.v.x = 0;
    }
    if (nx > 12) p.p.x = p.side * 12;
    p.p.z = clamp(p.p.z, -6.4, 6.2);
  }
  /** The move stick in mid-air: a gentle push, firmer towards the ball than away from it. */
  private steer(p: Player, dt: number): void {
    const { mx, mz } = p.inp,
      m = Math.hypot(mx, mz);
    if (m < 0.1) return;
    const x = mx / m,
      z = mz / m,
      to = x * (this.ball.p.x + p.side * 0.28 - p.p.x) + z * (this.ball.p.z - p.p.z),
      room = 2.4 - (p.v.x * x + p.v.z * z);
    if (room <= 0) return;
    const dv = Math.min(room, Math.min(1, m) * (to > 0.1 ? 10 : 4) * dt);
    p.v.x += x * dv;
    p.v.z += z * dv;
  }
  private near(p: Player, r: number): boolean {
    return distXZ(p.p, this.ball.p) < r;
  }
  private separate(): void {
    for (const t of [0, 2]) {
      const a = this.players[t],
        b = this.players[t + 1],
        d = distXZ(a.p, b.p),
        m = a.c.radius + b.c.radius + 0.12;
      if (d < m && d > 1e-4 && Math.abs(a.p.y - b.p.y) < 1) {
        const k = (m - d) / d / 2,
          x = (b.p.x - a.p.x) * k,
          z = (b.p.z - a.p.z) * k;
        a.p.x -= x;
        a.p.z -= z;
        b.p.x += x;
        b.p.z += z;
      }
    }
  }
  private startDive(p: Player, special: boolean): void {
    const i = p.inp;
    let x = i.mx,
      z = i.mz;
    const q = this.meetAt(p, 0.35),
      tx = (q?.x ?? this.ball.p.x) - p.p.x,
      tz = (q?.z ?? this.ball.p.z) - p.p.z,
      l = Math.hypot(tx, tz) || 1,
      m = Math.hypot(x, z);
    // The dive bends towards the ball when you are roughly pointing at it, or not pointing at all.
    if (m < 0.3) {
      x = tx / l;
      z = tz / l;
    } else {
      x /= m;
      z /= m;
      if ((x * tx) / l + (z * tz) / l > 0.45) {
        x = x * 0.25 + (tx / l) * 0.75;
        z = z * 0.25 + (tz / l) * 0.75;
      }
    }
    const n = Math.hypot(x, z) || 1;
    p.diveDir = v3(x / n, 0, z / n);
    p.yaw = Math.atan2(z, x);
    // Stretch only as far as it takes for the hands to meet the ball.
    const far = p.c.dive * (special ? 1.75 : 1) + 0.4,
      ahead = (x / n) * (tx / l) + (z / n) * (tz / l);
    p.diveLen = ahead > 0.85 ? clamp((l * ahead - this.arms(p) - 0.1) / 0.765, 0.35, far) : far;
    p.go('dive');
    p.arm('dig', special);
    if (special) this.spend(p);
    this.emit({ t: 'dive', player: p.id, p: copy(p.p) });
  }

  // ---------------------------------------------------------------- touching the ball
  zone(p: Player, k: Intent): Zone {
    const c = p.c,
      wide = p.human >= 0 && this.cfg.assist ? 1.18 : 1;
    switch (k) {
      case 'bump':
        return { hd: 0.42, hs: (0.66 + 0.18 * c.dig) * wide, y: c.height * 0.44, ys: 0.68, ttl: 9 };
      case 'dig':
        return { hd: 0.38, hs: 0.8 * wide, y: 0.3, ys: 0.85, ttl: 9 };
      case 'set':
        return { hd: 0.12, hs: 0.72 * wide, y: c.height + 0.28, ys: 0.5, ttl: 9 };
      case 'stand':
        return { hd: 0.22, hs: 0.75 * wide, y: c.reach + 0.02, ys: 0.6, ttl: 9 };
      case 'jumpset':
        return { hd: 0.15, hs: 0.8 * wide, y: c.height + 0.32, ys: 0.6, ttl: 0.5 };
      case 'tip':
        return { hd: 0.3, hs: 0.85 * wide, y: c.reach + 0.03, ys: 0.62, ttl: 0.34 * wide };
      default:
        return { hd: 0.3, hs: 0.8 * wide, y: c.reach + 0.02, ys: 0.6, ttl: 0.26 * wide };
    }
  }
  private arms(p: Player): number {
    return 0.15 + 0.35 * p.c.height;
  }
  private cost(p: Player, z: Zone): number {
    // In a dive the hands are out in front, so that is where the ball has to be.
    const b = this.ball.p,
      r = p.state === 'dive' ? this.arms(p) : 0,
      hd = Math.hypot(b.x - p.p.x - p.diveDir.x * r, b.z - p.p.z - p.diveDir.z * r),
      dh = Math.max(0, hd - z.hd) / z.hs,
      dy = (b.y - p.p.y - z.y) / z.ys;
    return dh * dh + dy * dy;
  }
  /** Where the feet should be for the touch this player has committed to. */
  private meet(p: Player): V3 | null {
    return this.meetAt(p, this.zone(p, p.intent ?? 'bump').y);
  }
  meetAt(p: Player, y: number): V3 | null {
    const e = this.time - this.pathT;
    let last: V3 | null = null;
    for (const q of this.path) {
      if (q.t < e || q.p.x * p.side < 0) continue;
      last = q.p;
      if (q.v.y < 0 && q.p.y <= y) break;
    }
    return last && v3(last.x + p.side * 0.3, 0, last.z);
  }
  private grade(q: number): Grade {
    return q > 0.86 ? 'perfect' : q > 0.62 ? 'good' : q > 0.35 ? 'ok' : 'poor';
  }
  private gain(p: Player, n: number): void {
    p.hype = Math.min(100, p.hype + n);
  }
  private spend(p: Player): void {
    p.hype = 0;
  }

  /**
   * A hard ball about to fly past at head height, too high for the forearms: fists together over the forehead.
   * Returns how well it is met, from 0 to 1, or -1 if this is not such a ball or not yet the moment.
   */
  private overhead(p: Player): number {
    const b = this.ball,
      top = p.c.height,
      dx = b.p.x - p.p.x,
      dz = b.p.z - p.p.z,
      hd = Math.hypot(dx, dz),
      reach = p.human >= 0 && this.cfg.assist ? 0.62 : 0.52;
    if (this.lastTeam === p.team || p.state !== 'ground' || Math.hypot(b.v.x, b.v.z) < 8) return -1;
    if (hd > reach || b.p.y < top * 0.82 || b.p.y > top + 0.42) return -1;
    if (dx * b.v.x + dz * b.v.z < 0) return -1; // still coming
    // It is there to save a point, so it never reaches up for a ball that is sailing out.
    if (this.land && (Math.abs(this.land.x) > COURT.halfL + BALL.r || Math.abs(this.land.z) > COURT.halfW + BALL.r)) return -1;
    const low = this.zone(p, 'bump'),
      e = this.time - this.pathT,
      later = this.path.find((q) => q.t >= e && q.p.y < low.y + low.ys * 0.7);
    if (later && Math.hypot(later.p.x - p.p.x, later.p.z - p.p.z) < low.hd + low.hs) return -1; // the arms will get it
    return 1 - 0.55 * (hd / reach) - 0.3 * clamp(Math.abs(b.p.y - top) / 0.42, 0, 1);
  }

  private tryContact(p: Player): void {
    const k = p.intent;
    if (!k || k === 'block' || !this.canTouch(p)) return;
    const high = k === 'bump' ? this.overhead(p) : -1;
    if (high >= 0) return this.contact(p, k, high, true);
    const c = this.cost(p, this.zone(p, k)),
      was = p.lastCost;
    p.lastCost = c;
    if (c > 1 && was > 1) return;
    // Take the ball at its best moment: as soon as it stops getting closer to ideal.
    if (c < was - 1e-5 && c > 0.012) return;
    const rival = this.handsInTheWay(p, k);
    if (rival) this.startJoust(p, rival);
    else this.contact(p, k, 1 - Math.sqrt(Math.min(1, Math.min(c, was))));
  }

  /** Whether this player is up at the net while the other side has the ball, and so directs the partner behind. */
  directs(p: Player): boolean {
    return (this.phase === 'rally' || this.phase === 'serve') && this.toPlay !== p.team && Math.abs(p.p.x) < 2.8 && !p.joust;
  }
  /** The call buttons: left, right, or both for the middle. */
  private listen(p: Player, dt: number): void {
    const i = p.inp;
    let s = this.saying[p.id];
    if ((p.pressed('callL') || p.pressed('callR')) && this.directs(p)) s = this.saying[p.id] ??= { l: false, r: false, t: 0 };
    if (!s) return;
    s.l ||= i.callL;
    s.r ||= i.callR;
    s.t += dt;
    if (!(s.l && s.r) && s.t < CALL_WAIT) return;
    this.saying[p.id] = null;
    if (!this.directs(p)) return;
    const to: Side = s.l && s.r ? 0 : s.l ? -1 : 1;
    this.orders[p.team] = to;
    if (this.mate(p).human < 0) this.ai.blocker[p.team] = p.id;
    this.say(p, to);
  }
  private say(p: Player, to: Side): void {
    const m = this.mate(p);
    this.sent[p.team] ??= { id: m.id, z: m.p.z };
    this.emit({ t: 'call', player: p.id, shot: to ? (to < 0 ? 'left' : 'right') : 'middle', x: 0, z: this.sideZ(p.team, to) });
  }
  /** Which way along the net that is on the court: -1, 0 or 1. */
  sideZ(team: 0 | 1, to: Side): number {
    return to ? -to * this.players[team * 2].side : 0;
  }

  /** Just before a person goes up to hit, the computer partner who set them calls the open shot, as beach players do. */
  private shout(): void {
    if (
      this.phase !== 'rally' ||
      this.touches !== 2 ||
      this.called === this.contactId ||
      this.lastTeam !== this.toPlay ||
      this.lastPlayer < 0
    )
      return;
    // The other way round: a computer blocker tells the person behind where to stand.
    const d = (1 - this.toPlay) as 0 | 1,
      bl = this.players[this.ai.blocker[d]];
    if (bl.human < 0 && this.mate(bl).human >= 0) {
      const f = this.players[this.lastPlayer ^ 1],
        g = this.ai.when(f, spikeY(f.c));
      if (!g || g.t > 1.05 || Math.abs(g.p.x) > 3) return;
      this.called = this.contactId;
      // The side the block leaves open, or the middle when there is no block or it stands in the middle itself.
      const open = Math.abs(bl.p.x) < 2.2 && this.ai.goesUp(bl, g.t) ? this.ai.open(d, g.p.z) : 0;
      this.say(bl, (open * -bl.side || 0) as Side);
      return;
    }
    const m = this.players[this.lastPlayer],
      h = this.mate(m);
    if (m.human >= 0 || h.human < 0) return;
    const q = this.ai.when(h, spikeY(h.c));
    if (!q || q.t > 0.62 || q.t < 0.2 || Math.abs(q.p.x) > 3.4 || Math.hypot(q.p.x - h.p.x, q.p.z - h.p.z) > 3) return;
    this.called = this.contactId;
    const c = this.ai.read(h, q.p, q.t),
      fwd = c.x * -h.side;
    this.emit({
      t: 'call',
      player: m.id,
      shot: c.b === 'touch' ? 'tip' : c.free ? 'free' : fwd < 0 ? 'cut' : Math.abs(q.p.z) > 0.5 && q.p.z * c.z > 0 ? 'line' : 'angle',
      x: c.b === 'touch' ? -h.side * 0.35 : c.x,
      z: c.z,
    });
  }

  // ---------------------------------------------------------------- jousts
  /** A full swing at a tight ball, straight into a rival's hands. A tip or a roll goes over them instead. */
  private handsInTheWay(p: Player, k: Intent): Player | null {
    const b = this.ball.p;
    if (k !== 'spike' || p.armedSpecial || (this.drill && this.drill.id !== 'joust') || Math.abs(b.x) > 0.9 || b.y < COURT.netH + 0.05)
      return null;
    return (
      this.players.find(
        (q) =>
          q.team !== p.team &&
          q.blocking() &&
          q.cool <= 0 &&
          Math.abs(q.p.x) < 0.95 &&
          Math.abs(q.p.z + q.lean * 0.34 - b.z) < 0.4 &&
          q.p.y + q.c.reach > b.y - (this.drill ? 0.45 : 0.12),
      ) ?? null
    );
  }
  private startJoust(p: Player, q: Player): void {
    const b = this.ball;
    this.heavy = this.feint = this.sting = 0;
    b.float = 0;
    for (const h of [p, q]) {
      if (this.cfg.follow && h.human < 0 && this.mate(h).human >= 0) this.swap(this.mate(h), h);
      h.disarm();
      h.arm('block', false);
      h.handsDown = false;
      h.lean = 0;
      h.push = 0.4;
      h.v = v3();
      h.joust = true;
      h.effort = 0.4;
    }
    this.joust = {
      a: p.side < 0 ? p.id : q.id,
      b: p.side < 0 ? q.id : p.id,
      t: 0,
      push: -p.side * 0.08,
      y: clamp(b.p.y, COURT.netH + 0.24, COURT.netH + 0.42),
      z: (b.p.z + q.p.z) / 2,
      form: [this.rng.range(0.68, 1.32), this.rng.range(0.68, 1.32)],
    };
    this.emit({ t: 'joust', player: p.id, rival: q.id, p: copy(b.p), even: false });
  }
  /** Both hang in the air while they push: people by hammering any hit button, the computer as hard as its level allows. */
  private stepJoust(dt: number): void {
    const j = this.joust!,
      b = this.ball;
    j.t += dt;
    let force = 0;
    for (const id of [j.a, j.b]) {
      const p = this.players[id],
        i = p.inp;
      p.st += dt;
      p.it = 0.1;
      p.swingT += dt;
      if (p.human >= 0) {
        if (p.pressed('jump') || p.pressed('hit') || p.pressed('touch') || p.pressed('set'))
          p.effort = Math.min(1, p.effort + (this.cfg.assist ? 0.28 : 0.24));
        p.effort = Math.max(p.effort * Math.exp(-2.2 * dt), clamp(i.mx * -p.side, 0, 1) * 0.35);
      } else p.effort = clamp(p.effort + (this.ai.shove(p) * j.form[p.team] - p.effort) * damp(6, dt) + this.rng.gauss() * 0.03, 0, 1);
      force -= p.side * p.effort * (0.85 + 0.3 * (p.c.power - 0.5));
      const k = damp(11, dt),
        x = p.side * Math.max(0.36, 0.5 + p.side * j.push * 0.16),
        y = clamp(j.y - p.c.reach, 0.05, p.c.jump);
      p.v = v3();
      p.p.x += (x - p.p.x) * k;
      p.p.y += (y - p.p.y) * k;
      p.p.z += (j.z - p.p.z) * k;
      p.turn(p.side < 0 ? 0 : Math.PI, dt, 14);
    }
    j.push = clamp(j.push + force * 3.4 * dt, -1, 1);
    const k = damp(24, dt);
    b.p.x += (j.push * 0.2 - b.p.x) * k;
    b.p.y += (j.y - b.p.y) * k;
    b.p.z += (j.z - b.p.z) * k;
    b.v = v3();
    b.w = v3(0, 0, -j.push * 6);
    if (Math.abs(j.push) >= 1 || j.t > 1.15) this.endJoust();
  }
  private endJoust(): void {
    const j = this.joust!,
      b = this.ball,
      r = this.rng,
      lead = Math.abs(j.push),
      even = lead < 0.07;
    const w = this.players[j.push >= 0 ? j.a : j.b],
      l = this.players[j.push >= 0 ? j.b : j.a],
      s = w.side,
      hide = this.mate(l).p.z > j.z ? -1 : 1;
    const a = w.human >= 0 ? w.aim() : { x: 0, z: r.chance(0.6) ? hide * r.range(0.3, 0.9) : r.range(-0.6, 0.6) };
    const depth = even ? r.range(0.9, 1.9) : 1.5 + lead * 1.3 + clamp(a.x * -s, -1, 1) * 0.7,
      t = v3(-s * depth, BALL.r, clamp(j.z + (even ? r.gauss() * 0.8 : a.z * 1.9), -3.5, 3.5));
    this.joust = null;
    for (const p of [w, l]) {
      p.joust = false;
      p.disarm();
      p.cool = p === l ? 0.55 : 0.35;
      p.swing = 'block';
      p.swingT = 0;
      p.v = v3(p.side * (p === l ? 1.8 : 0.5), even ? 0 : p === w ? 0.8 : -0.6, 0);
    }
    this.registerTouch(w, 'block');
    this.jousted = w.id;
    this.attacker = w.id;
    this.chain = 0;
    this.gain(w, 10);
    // A clear win is slammed down. A narrow one only drops over, and a dead heat pops up for anyone to chase.
    if (even) b.v = solveArc(b.p, t, b.p.y + 1.7);
    else if (lead < 0.35) b.v = solveArc(b.p, t, b.p.y + 0.2);
    else {
      const d = Math.hypot(t.x - b.p.x, t.y - b.p.y, t.z - b.p.z),
        v = 8 + lead * 3.5;
      b.v = v3(((t.x - b.p.x) / d) * v, ((t.y - b.p.y) / d) * v, ((t.z - b.p.z) / d) * v);
    }
    b.w = spin(b.v.x, b.v.z, 8);
    b.age = 0;
    b.side = s;
    this.emit({ t: 'jousted', player: w.id, rival: l.id, p: copy(b.p), even });
    this.repath();
  }

  private registerTouch(p: Player, kind: Intent | 'serve', block = false): void {
    p.dropAim();
    if (!block && kind !== 'serve') this.orders[p.team] = this.sent[p.team] = null;
    if (this.lastTeam !== p.team) {
      this.touches = 0;
    }
    this.jousted = -1;
    this.touches++;
    this.lastTeam = p.team;
    this.lastPlayer = p.id;
    this.lastKind = kind;
    this.lastBlock = block;
    this.contactId++;
    this.contactT = this.time;
    this.rally++;
    p.stats.touches++;
  }

  private contact(p: Player, k: Intent, pos: number, overhand = false): void {
    const b = this.ball,
      c = p.c,
      r = this.rng,
      s = p.side,
      inSpeed = Math.hypot(b.v.x, b.v.y, b.v.z);
    const second = this.lastTeam === p.team && this.touches === 1,
      third = this.lastTeam === p.team && this.touches === 2;
    const fresh = this.lastTeam !== p.team,
      special = p.armedSpecial,
      setter = third && (this.lastKind === 'set' || this.lastKind === 'jumpset') ? this.players[this.lastPlayer] : null;
    const held = p.it,
      tq = held <= 0.2 ? 1 : held < 0.38 ? 0.86 : 0.68;
    let q = clamp(0.2 + 0.62 * pos + 0.28 * tq, 0, 1);
    const a = p.aim(),
      fwd = a.x * -s; // fwd: +1 is towards the opponents
    const floats = b.float > 0;
    b.float = 0;
    let kind: Intent = k;
    const heavy = this.heavy,
      sting = this.sting;
    this.heavy = this.feint = this.sting = 0;
    if (fresh) this.chain = 0;
    let note: 'pancake' | 'chain' | 'overhand' | undefined = overhand
      ? 'overhand'
      : k === 'dig' && b.p.y < 0.21 && !special
        ? 'pancake'
        : undefined;
    const tx = (depth: number, z: number, y = BALL.r): V3 => v3(-s * depth, y, z);
    let v: V3,
      w = v3();
    const over = (depth: number, z: number, sloppy: number): V3 => tx(clamp(depth + r.gauss() * sloppy, 0.8, 9.5), z + r.gauss() * sloppy);

    if (k === 'bump' || k === 'dig' || k === 'set' || k === 'jumpset') {
      const setting = k === 'set' || k === 'jumpset';
      const skill = setting ? c.set : k === 'dig' ? c.dig * 0.92 : (c.dig + c.control) / 2;
      const hot = clamp((inSpeed - (setting ? 8 : 10)) / (setting ? 9 : 14), 0, 1);
      q *= 1 - hot * (setting ? 0.75 : 0.95 - 0.72 * c.dig);
      // A served ball with pace on it, or one that wobbles, is hard to pass cleanly. Good timing cuts through most of that.
      if (fresh && this.lastKind === 'serve' && !setting)
        q *=
          1 -
          (clamp((inSpeed - 10) / 8, 0, 1) * (0.5 - 0.3 * c.dig) + (floats ? 0.14 * (1 - 0.5 * c.control) : 0)) *
            lerp(1, 0.5, clamp((q - 0.78) / 0.12, 0, 1));
      if (sting && !special) q *= 0.5;
      if (heavy) q *= 0.45;
      if (special && k !== 'dig') {
        q = 1;
        this.spend(p);
        this.emit({ t: 'timeSlow' });
      }
      if (special && k === 'dig') q = Math.max(q, 0.9);
      if (overhand) q = Math.min(q, 0.6); // a save, never a perfect pass
      let err = (1 - q) * (2.5 - 1.1 * skill) + 0.12,
        shank = false;
      // A hard serve met badly comes off the arms at any angle.
      if (
        fresh &&
        (this.lastKind === 'serve' || sting) &&
        !setting &&
        !special &&
        r.next() <
          clamp((0.8 - q) * 1.2 + (q < 0.86 ? clamp((inSpeed - 13) / 5, 0, 1) * 0.22 : 0), 0, 0.55) *
            (p.human >= 0 && this.cfg.assist ? 0.5 : 1)
      ) {
        err = err * 1.6 + 1.2;
        q = Math.min(q, 0.3);
        shank = true;
      }
      if (third || (fresh && fwd > 0.75 && k !== 'dig' && p.human >= 0)) {
        // Over the net: a high, deep free ball unless aimed short.
        const t = over(5.2 + fwd * 2, a.z * 3.4, err * 0.8);
        v = solveArc(b.p, t, Math.max(b.p.y + 0.6, 4.3 + r.gauss() * 0.2));
      } else if (setting || second) {
        // A set to the partner. Stick forward: low and quick. Stick back: off the net. Up/down picks the spot along it.
        const m = this.mate(p),
          z0 = clamp(m.p.z * 0.75 + p.p.z * 0.1, -3, 3);
        const z = clamp(Math.abs(a.z) > 0.25 ? a.z * 3.4 : z0, -3.5, 3.5),
          off = fwd < -0.4 ? 2.6 : setting ? 0.95 : 1.4;
        const apex = (fwd > 0.45 ? 3.75 : 5.0) + (setting ? 0 : 0.3);
        v = solveArc(b.p, v3(s * clamp(off + r.gauss() * err * 0.5, 0.35, 7), 2.6, z + r.gauss() * err * 0.8), Math.max(apex, b.p.y + 0.7));
      } else {
        // First ball: up to the setting spot, high enough to run under.
        const z = clamp(Math.abs(a.z) > 0.25 ? a.z * 3 : this.mate(p).p.z * 0.55, -3.2, 3.2),
          e2 = err * 1.25;
        const dep = clamp(1.7 + (fwd < -0.3 ? 1.6 : 0) + (1 - q) * 1.4 + r.gauss() * e2, -1.4, 8.6);
        v = shank
          ? solveArc(b.p, v3(s * dep, 0.8, z + r.gauss() * e2), b.p.y + 0.45 + r.next() * 1.5)
          : solveArc(
              b.p,
              v3(s * dep, 1.9, z + r.gauss() * e2),
              Math.max(b.p.y + 1.2, 4.4 + q * 0.7 + (k === 'dig' ? -0.5 : 0) + r.gauss() * 0.3),
            );
      }
      if (
        fresh &&
        this.attacker >= 0 &&
        this.players[this.attacker].human >= 0 &&
        this.players[this.attacker].team !== p.team &&
        this.time - this.ai.knew[p.id] < 0.9
      )
        this.emit({ t: 'read', player: p.id, p: copy(p.p) });
      if (fresh && inSpeed > 13) {
        p.stats.digs++;
        this.gain(p, 14);
      }
      if (heavy && !special) {
        p.go('stun');
        p.v.x = s * 3.4;
        this.emit({ t: 'stun', player: p.id, p: copy(p.p) });
      }
      w = v3(r.gauss() * 3, r.gauss() * 3, r.gauss() * 3);
    } else {
      // Attacks. Neutral stick is deep-middle-ish straight ahead; the stick bends it to the corners.
      const h = b.p.y,
        tall = COURT.netH + BALL.r,
        miss = (1 - q) * (1.5 - c.control * 0.7) + 0.02 + 0.32 * (1 - c.control);
      const z = clamp(Math.abs(a.z) > 0.15 ? a.z * 3.65 : p.p.z * 0.45, -3.7, 3.7);
      if (k === 'tip') {
        kind = 'tip';
        const dep = fwd > 0.4 ? 5.6 : 2.0 - fwd * -0.6,
          t = over(dep, z * 0.92, miss * 0.45);
        // Over the tape, or over the hands of whoever is up at the net in front of it.
        const cz = lerp(b.p.z, t.z, Math.abs(b.p.x) / (Math.abs(b.p.x) + Math.abs(t.x)));
        let clear = tall + 0.14;
        for (const q of this.players)
          if (q.team !== p.team && Math.abs(q.p.x) < 1.2 && Math.abs(q.p.z - cz) < 0.75 && (q.state === 'air' || q.state === 'crouch'))
            clear = Math.max(clear, Math.min(h + 0.5, q.p.y + q.c.reach + 0.2));
        v = solvePoke(b.p, t, clear, 1.04 + (1 - q) * 0.45);
        w = spin(v.x, v.z, 6);
      } else if (k === 'roll') {
        const d = solveDrive(b.p, over(4.6 + fwd * 2.2, z, miss * 0.6), 10.8 + c.power, 48, 0, tall + 0.62, 7.6);
        v = d.v;
        w = d.w;
      } else {
        const stand = k === 'stand',
          run = clamp(Math.hypot(p.v.x, p.v.z) / 3, 0, 1);
        let sp = stand ? 11 + 3 * c.power : (13 + 6.6 * c.power) * (0.74 + 0.26 * q) * (0.97 + 0.04 * run);
        let side = 0,
          top = stand ? 22 : 26 + 8 * c.control,
          target = over(5.4 + (fwd > 0 ? fwd * 2.05 : fwd * 2.9), z, miss * (stand ? 0.8 : 1));
        // A ball placed just so lets the hitter swing right through it: the setter's skill shows in the partner's spike.
        if (setter) sp *= 1 + 0.2 * (setter.c.set - 0.7);
        // The sharper the angle, the softer the swing has to be: a cut shot trades pace for a short corner.
        if (fwd < 0) sp *= 1 + 0.55 * fwd;
        if (k === 'spike' && this.chain >= 2) {
          sp *= 1.06;
          note = 'chain';
          this.gain(p, 10);
        }
        let margin = 0.05 + 0.1 * r.next() - (1 - q) * 0.22 * r.next();
        if (special && !stand) {
          this.spend(p);
          q = Math.max(q, 0.9);
          margin = 0.12;
          if (c.id === 'panda') {
            sp *= 1.28;
            this.heavy = 1;
          } else if (c.id === 'platypus') {
            side = (Math.abs(a.z) > 0.15 ? Math.sign(a.z) : r.chance(0.5) ? 1 : -1) * -s * 115;
            top = 20;
            sp *= 1.1;
            this.sting = 1;
            this.feint = 0.16;
          } else if (c.id === 'penguin') {
            b.float = 26;
            top = 0;
            sp *= 1.1;
            this.sting = 1;
            target = tx(clamp(Math.abs(target.x), 3, 6.7), clamp(target.z, -2.9, 2.9));
          } else {
            sp = 0;
          }
        }
        if (sp === 0) {
          target = tx(1.7, z * 0.9);
          v = solvePoke(b.p, target, tall + 0.12, 1.02);
          w = spin(v.x, v.z, -30);
          this.feint = 0.3;
        } else {
          const d = solveDrive(b.p, target, sp, top, side, tall + margin, 7.75);
          v = d.v;
          w = d.w;
        }
      }
      this.attacker = p.id;
    }
    this.registerTouch(p, kind);
    b.v = v;
    b.w = w;
    b.age = 0;
    b.phase = r.range(0, 6.28);
    b.side = s;
    p.cool = 0.3;
    p.swing = overhand ? 'overhand' : k;
    p.swingT = 0;
    p.disarm();
    if (p.state === 'dive') p.arm('dig', special);
    // Perfect is a word to earn: the press has to come right before the ball does.
    const g = this.grade(q) === 'perfect' && !special && (held > (k === 'dig' ? 0.35 : 0.115) || q < 0.9) ? 'good' : this.grade(q);
    this.chain = g === 'perfect' ? this.chain + 1 : 0;
    const far = 0.62 * (1 - pos),
      soon = held > 0.2 ? 0.05 + 0.28 * (1 - tq) : held > 0.115 ? 0.045 : 0;
    const fault: Fault | undefined = overhand
      ? 'deep'
      : g === 'perfect' || k === 'dig' || Math.max(far, soon) < 0.04
        ? undefined
        : far > soon
          ? 'far'
          : 'early';
    this.gain(p, g === 'perfect' ? 9 : g === 'good' ? 5 : 2);
    if (kind === 'spike') p.stats.top = Math.max(p.stats.top, Math.hypot(v.x, v.y, v.z));
    this.emit({ t: 'contact', player: p.id, kind, grade: g, speed: Math.hypot(v.x, v.y, v.z), p: copy(b.p), special, note, why: fault });
    this.repath();
    if (kind === 'spike' || kind === 'tip' || kind === 'roll') this.ai.learn(p, b.p.z, this.land);
  }

  /** Where the stick is currently aiming, for the on-court target. */
  aimPoint(p: Player): { x: number; z: number } {
    const a = p.aim(),
      f = a.x * -p.side;
    if (p.state === 'serve') return { x: -p.side * (5.7 + (f > 0 ? f * 1.9 : f * 2.2)), z: a.z * 3.5 };
    return { x: -p.side * (5.4 + (f > 0 ? f * 2.05 : f * 2.9)), z: clamp(Math.abs(a.z) > 0.15 ? a.z * 3.65 : p.p.z * 0.45, -3.7, 3.7) };
  }
  // ---------------------------------------------------------------- serving
  private stepServe(p: Player, dt: number): void {
    const c = p.c,
      i = p.inp,
      toNet = p.side < 0 ? 0 : Math.PI,
      b = this.ball;
    p.turn(toNet, dt);
    if (!p.serve) {
      const tz = i.mz * 3.2;
      p.v.z += (tz - p.v.z) * damp(12, dt);
      p.v.x = 0;
      p.p.z = clamp(p.p.z + p.v.z * dt, -3.8, 3.8);
      p.p.x += (p.side * 9.2 - p.p.x) * damp(8, dt);
      if (this.pt < 0.25) return;
      const kind: ServeKind | null = p.pressed('hit')
        ? 'jump'
        : p.pressed('set')
          ? 'jumpfloat'
          : p.pressed('jump')
            ? 'float'
            : p.pressed('touch')
              ? 'under'
              : null;
      if (kind) this.toss(p, kind);
      return;
    }
    const sv = p.serve;
    sv.t += dt;
    p.v.z = 0;
    const jumps = sv.kind === 'jump' || sv.kind === 'jumpfloat',
      up = tUp(c) * (sv.kind === 'jump' ? 0.97 : 0.85);
    if (!sv.jumped && p.p.y === 0) {
      const t1 = sv.tc - up,
        t0 = Math.max(0.1, t1 - 0.75),
        k = clamp((sv.t - t0) / (sv.tc - t0), 0, 1),
        old = p.p.x;
      if (p.st < 90) p.p.x = lerp(sv.x0, sv.x1, k);
      p.v.x = (p.p.x - old) / dt;
      if (jumps && sv.t >= t1) {
        sv.jumped = true;
        p.v.y = jumpV(c);
        this.emit({ t: 'jump', player: p.id, p: copy(p.p) });
      }
    } else if (sv.jumped) {
      p.v.y -= PG * dt;
      p.p.y += p.v.y * dt;
      p.p.x += (sv.done ? -p.side * 1.6 : (sv.x1 - p.p.x) * 3) * dt;
      if (p.p.y <= 0) {
        p.p.y = 0;
        p.v.y = 0;
        p.v.x = 0;
        if (sv.done) {
          p.serve = null;
          p.go('land');
          this.emit({ t: 'land', player: p.id, p: copy(p.p) });
          return;
        }
        sv.jumped = false;
        p.st = 99;
      }
    }
    if (sv.done) {
      if (!sv.jumped && sv.t > sv.tc + 0.3) {
        p.serve = null;
        p.go('ground');
      }
      return;
    }
    const err = sv.t - sv.tc,
      win = p.human >= 0 && this.cfg.assist ? 0.24 : 0.19;
    if ((p.pressed('hit') || p.pressed('touch') || p.pressed('set') || p.pressed('jump')) && err > -win - 0.08) {
      if (Math.abs(err) < win) this.serveHit(p, err, win);
      else this.emit({ t: 'whiff', player: p.id, p: copy(p.p) });
    } else if (b.p.y < (sv.kind === 'under' ? 0.5 : c.height * 0.62) && b.v.y < 0 && err > 0) {
      // Nobody swung: catch it and try again, once.
      if (++p.serveTries > 1) {
        p.serve = null;
        p.go('ground');
        this.phase = 'rally';
        this.lastTeam = p.team;
        return this.award(p.team === 0 ? 1 : 0, 'fault', p.id, copy(b.p), false);
      }
      p.serve = null;
      p.p.y = 0;
      p.v = v3();
      b.live = false;
      this.holder = p.id;
      this.pt = 0;
      p.go('serve');
    }
  }
  private toss(p: Player, kind: ServeKind): void {
    const c = p.c,
      s = p.side,
      b = this.ball,
      jump = kind === 'jump' || kind === 'jumpfloat';
    const x1 = s * (jump ? 7.95 : 8.35),
      y = kind === 'jump' ? spikeY(c) : kind === 'jumpfloat' ? c.reach + c.jump * 0.85 : kind === 'float' ? c.reach - 0.02 : 1.0;
    const apex = kind === 'jump' ? y + 1.5 : kind === 'jumpfloat' ? y + 0.75 : kind === 'float' ? y + 0.75 : 1.65;
    const from = v3(p.p.x - s * 0.35, c.height * 0.72, p.p.z),
      q = v3(x1 - s * 0.32, y, p.p.z);
    b.p = from;
    b.v = solveArc(from, q, apex);
    b.w = v3(0, 0, kind === 'jump' ? s * 14 : 0);
    b.live = true;
    b.float = 0;
    this.holder = -1;
    p.serve = { kind, t: 0, tc: fly(from, b.v, b.w, y).t, x0: p.p.x, x1, jumped: false, done: false };
    p.swing = 'toss';
    p.swingT = 0;
    p.st = 0;
    this.emit({ t: 'toss', player: p.id, p: copy(from) });
  }
  private serveHit(p: Player, err: number, win: number): void {
    const b = this.ball,
      c = p.c,
      s = p.side,
      r = this.rng,
      kind = p.serve!.kind,
      a = p.aim(),
      fwd = a.x * -s;
    const q = 1 - Math.pow(Math.abs(err) / win, 1.4),
      late = Math.max(0, err) / win,
      early = Math.max(0, -err) / win;
    const top = kind === 'jump',
      miss = (1 - q) * (top ? 1.5 : 1.1) + 0.16 * (1.4 - c.control) + (top ? 0.3 : kind === 'under' ? 0 : 0.08),
      special = p.inp.special && p.hype >= 100;
    // Early contact sails long, late contact drags it towards the tape.
    const t = v3(
      -s * clamp(5.7 + (fwd > 0 ? fwd * 1.9 : fwd * 2.2) + early * early * 2.2 + r.gauss() * miss * 0.7, 2.4, 10.5),
      BALL.r,
      a.z * 3.5 + r.gauss() * miss,
    );
    const clear = COURT.netH + BALL.r + (top ? 0.2 + r.gauss() * 0.09 : 0.24 + r.next() * 0.12) - late * late * 0.5;
    let v: V3,
      w = v3();
    b.float = 0;
    if (kind === 'under') {
      v = solveArc(b.p, t, special ? 12 : 7.2 + fwd * 0.6);
      w = spin(v.x, v.z, 10);
    } else {
      const sp =
        (kind === 'jump' ? 17.6 + 5.4 * c.power : kind === 'jumpfloat' ? 14 + 2.4 * c.power : 12.4 + 2 * c.power) *
        (0.86 + 0.14 * q) *
        (special ? 1.15 : 1);
      const d = solveDrive(
        b.p,
        t,
        sp,
        kind === 'jump' ? 34 : 1,
        special && c.id === 'platypus' ? 90 * (r.chance(0.5) ? 1 : -1) : 0,
        clear,
        Math.abs(t.x) + 0.1,
      );
      v = d.v;
      w = d.w;
      if (kind !== 'jump') b.float = (kind === 'float' ? 7.5 : 7) * (special && c.id === 'penguin' ? 2.2 : 1);
      if (special && c.id === 'panda') this.heavy = 1;
    }
    if (special) this.spend(p);
    this.phase = 'rally';
    this.pt = 0;
    p.serve!.done = true;
    this.registerTouch(p, 'serve');
    this.touches = 3;
    this.attacker = p.id;
    b.v = v;
    b.w = w;
    b.age = 0;
    b.phase = r.range(0, 6.28);
    b.side = s;
    p.cool = 0.4;
    p.swing = 'serve';
    p.swingT = 0;
    p.stats.top = Math.max(p.stats.top, Math.hypot(v.x, v.y, v.z));
    this.emit({
      t: 'contact',
      player: p.id,
      kind: 'serve',
      grade: this.grade(q),
      why: this.grade(q) === 'perfect' ? undefined : err < 0 ? 'early' : 'late',
      speed: Math.hypot(v.x, v.y, v.z),
      p: copy(b.p),
      special,
      serve: kind,
    });
    this.repath();
  }

  // ---------------------------------------------------------------- ball in play
  private hits: BallHit[] = [];
  private stepLive(dt: number): void {
    const b = this.ball,
      px = b.p.x,
      py = b.p.y,
      pz = b.p.z,
      plates: Plate[] = [],
      caps: Capsule[] = [];
    if (this.phase === 'rally') {
      for (const p of this.players) if (!this.joust) this.tryContact(p);
      if (this.joust) return;
      const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
      for (const p of this.players) {
        // Nobody blocks or gets hit through the net either.
        if (p.cool > 0 || (b.side !== p.side && b.p.y < COURT.netH - BALL.r)) continue;
        if (p.blocking() && this.lastTeam !== p.team) {
          const s = p.blockShape();
          plates.push(...s.plates);
          caps.push(...s.caps);
        }
        // Driven balls also bounce off anyone who is simply in the way.
        else if (sp > 6 && this.lastTeam !== p.team && !p.intent && p.state !== 'dive') {
          const r = p.c.radius * 0.85;
          caps.push({
            a: v3(p.p.x, p.p.y + r, p.p.z),
            b: v3(p.p.x, p.p.y + p.c.height - r, p.p.z),
            r,
            v: p.v,
            e: 0.45,
            mu: 0.4,
            tag: p.id,
          });
        }
      }
      if (this.heavy)
        for (const q of plates) {
          q.e = 0;
          q.mu = 0.1;
          q.hu *= 0.45;
          q.ht *= 0.45;
        }
    }
    this.hits.length = 0;

    stepBall(b, dt, this.hits, plates, caps);
    let touched = false;
    for (const h of this.hits) {
      if (h.kind === 'plate' || h.kind === 'capsule') {
        const p = this.players[h.tag!];
        if (touched || p.cool > 0) continue;
        touched = true;
        if (p.blocking()) {
          this.registerTouch(p, 'block', true);
          p.cool = 0.22;
          b.float = 0;
          p.swing = 'block';
          p.swingT = 0;
          this.gain(p, 8);
          this.emit({ t: 'block', player: p.id, p: h.p, edge: h.edge ?? 1, speed: h.speed });
          if (this.heavy) {
            p.v.x = p.side * 2.5;
            this.emit({ t: 'stun', player: p.id, p: copy(p.p) });
          }
        } else {
          this.registerTouch(p, 'bump');
          p.cool = 0.35;
          b.float = 0;
          this.emit({ t: 'body', player: p.id, p: h.p, speed: h.speed });
        }
        this.repath();
      } else if (h.kind === 'under') {
        if (this.phase === 'rally') this.under(-h.n.x, h.p);
      } else {
        this.emit({ t: 'ball', kind: h.kind, p: h.p, n: h.n, speed: h.speed });
        if (h.kind !== 'ground') this.repath();
        if (this.phase === 'rally') {
          if (h.kind === 'ground') {
            this.floor(h.p, h.side!);
          } else if (h.kind === 'antenna') this.award(this.lastTeam === 0 ? 1 : 0, 'antenna', this.lastPlayer, h.p, false);
        }
      }
    }
    if (this.phase === 'rally' && px * b.p.x < 0) {
      const k = px / (px - b.p.x),
        y = lerp(py, b.p.y, k),
        z = Math.abs(lerp(pz, b.p.z, k));
      // Round the outside. Between the posts and below the tape the net itself decides, see under().
      if (y < 6 && z > (y < COURT.netH ? COURT.postZ : COURT.antennaZ))
        this.award(this.lastTeam === 0 ? 1 : 0, 'out', this.lastPlayer, copy(b.p), false);
    }
    if (this.phase === 'rally' && this.time - this.pathT > 0.2) this.repath();
  }
  /** All of the ball has gone under the net, away from side `from`. The team it left could not keep it up, whoever touched it last. */
  private under(from: number, p: V3): void {
    const team = this.teamOn(from);
    if (team === this.lastTeam) this.award(team === 0 ? 1 : 0, 'net', this.lastPlayer, copy(p), false);
    // It came over fairly, off a block or a trickling tape, and then rolled back underneath: as good as down on that side.
    else this.floor(v3(from * BALL.r, 0, clamp(p.z, -COURT.halfW, COURT.halfW)), from);
  }
  private floor(p: V3, side: number): void {
    const inside = Math.abs(p.x) <= COURT.halfL + BALL.r * 0.6 && Math.abs(p.z) <= COURT.halfW + BALL.r * 0.6;
    if (p.x * side < 0) p = { ...p, x: 0.01 * side };
    // Not simply where p is: right under the net, a ball that is not wholly across is still down on the side it came from.
    const team = this.teamOn(side),
      last = this.lastTeam as 0 | 1,
      other = (t: number): 0 | 1 => (t === 0 ? 1 : 0);
    if (inside && team !== last) {
      const k = this.lastKind;
      this.award(
        last,
        this.jousted >= 0
          ? 'joust'
          : k === 'serve'
            ? 'ace'
            : k === 'block'
              ? 'block'
              : k === 'tip'
                ? this.touches === 2
                  ? 'dump'
                  : 'tip'
                : 'kill',
        this.lastPlayer,
        p,
        true,
      );
    } else if (inside) {
      // Down on the side of whoever touched it last: a block stuffed them, or they failed to get it over.
      const att = this.attacker >= 0 && this.players[this.attacker].team !== last && this.touches <= 1;
      const own = this.lastKind !== 'bump' && this.lastKind !== 'set' && this.lastKind !== 'dig' && this.lastKind !== 'jumpset';
      this.award(
        other(last),
        att ? (this.rally <= 2 ? 'ace' : 'kill') : own ? 'net' : 'floor',
        att ? this.attacker : this.lastPlayer,
        p,
        true,
      );
    } else {
      const tool = this.lastBlock && this.attacker >= 0;
      this.award(other(last), tool ? 'tool' : 'out', tool ? this.attacker : this.lastPlayer, p, false);
    }
  }
  private award(team: 0 | 1, why: PointWhy, player: number, p: V3, inside: boolean): void {
    if (this.phase !== 'rally') return;
    this.phase = 'point';
    this.pt = 0;
    this.heavy = this.feint = this.sting = 0;
    this.ball.float = 0;
    if (!this.drill) this.score[team]++;
    this.longest = Math.max(this.longest, this.rally);
    const pl = this.players[player];
    if (pl) {
      if (pl.team === team) {
        if (why === 'ace') pl.stats.aces++;
        else if (why === 'block') pl.stats.blocks++;
        else pl.stats.kills++;
        this.gain(pl, 18);
      } else pl.stats.errors++;
    }
    for (const q of this.players) {
      q.mood = q.team === team ? 1 : -1;
      if (q.intent !== 'block') q.disarm();
      if (q.team !== team) this.gain(q, 5);
    }
    if (team !== this.serving && !this.drill) {
      this.serving = team;
      this.order[team] ^= 1;
    }
    if (!this.drill) this.marks.push({ x: p.x * -this.players[0].side, z: p.z * -this.players[0].side, team });
    this.emit({ t: 'whistle' });
    this.emit({ t: 'point', team, why, player, p: copy(p), inside });
  }
  private nextPoint(): void {
    if (this.drill) return this.beginServe();
    const target = this.target(),
      [a, b] = this.score;
    if (Math.max(a, b) >= target && Math.abs(a - b) >= 2) {
      const t = (a > b ? 0 : 1) as 0 | 1;
      this.sets[t]++;
      this.setScores.push([a, b]);
      if (this.sets[t] > (this.cfg.sets ?? 1) / 2) {
        this.phase = 'over';
        this.winner = t;
        this.pt = 0;
        for (const p of this.players) p.mood = p.team === t ? 1 : -1;
        this.emit({ t: 'match', team: t });
        return;
      }
      this.emit({ t: 'set', team: t });
      this.score = this.fresh();
    }
    const [f, g] = this.fresh(),
      played = this.score[0] + this.score[1] - f - g;
    if (this.cfg.change && target >= 11 && played && played % 7 === 0) this.changeEnds();
    this.beginServe();
  }
  target(): number {
    return this.cfg.points ?? 11;
  }
  /** The score a set starts from. However big the head start, there are at least three points left to win. */
  fresh(): [number, number] {
    const n = clamp(this.cfg.lead ?? 0, 3 - this.target(), this.target() - 3);
    return [Math.max(0, n), Math.max(0, -n)];
  }
  /** The side that has just won the match with the last point, or -1. */
  decided(): 0 | 1 | -1 {
    const [a, b] = this.score,
      t = a > b ? 0 : 1;
    return !this.drill && Math.max(a, b) >= this.target() && Math.abs(a - b) >= 2 && this.sets[t] + 1 > (this.cfg.sets ?? 1) / 2 ? t : -1;
  }
  matchPoint(): 0 | 1 | -1 {
    const [a, b] = this.score,
      t = this.target(),
      last = (n: number): boolean => this.sets[n] + 1 > (this.cfg.sets ?? 1) / 2;
    return a >= t - 1 && a > b && last(0) ? 0 : b >= t - 1 && b > a && last(1) ? 1 : -1;
  }

  /** Hands a person's control over to their partner, without turning held buttons into fresh presses. */
  private swap(from: Player, to: Player): void {
    to.human = from.human;
    from.human = -1;
    to.inp = { ...from.inp };
    to.held = { ...from.held };
    from.dropAim();
    from.inp = noInput();
    from.disarm();
    if (from.state === 'load') from.go('ground');
  }
  private swapId = -1;
  private followBall(): void {
    if (!this.cfg.follow || this.swapId === this.contactId || this.phase !== 'rally') return;
    this.swapId = this.contactId;
    const c = this.players[this.chaser[this.toPlay]],
      m = this.mate(c);
    if (c.human < 0 && m.human >= 0) this.swap(m, c);
  }
  /** Refreshes the predicted path, and with it which team and player should go for the ball. */
  repath(): void {
    this.path = predict(this.ball);
    this.pathT = this.time;
    const e = this.path[this.path.length - 1];
    this.land = e.p;
    this.landT = this.time + e.t;
    this.toPlay = this.teamOn(this.land.x);
    for (const t of [0, 1] as const) {
      const [a, b] = [this.players[t * 2], this.players[t * 2 + 1]];
      if (this.lastTeam === t && !this.lastBlock && this.lastPlayer >= 0) {
        this.chaser[t] = this.lastPlayer ^ 1;
        continue;
      }
      const cost = (p: Player): number => {
        const q = this.meetAt(p, 0.9) ?? this.land;
        return distXZ(p.p, q) / p.c.speed + (p.state === 'ground' ? 0 : 0.35) + (this.chaser[t] === p.id ? -0.08 : 0);
      };
      this.chaser[t] = cost(a) <= cost(b) ? a.id : b.id;
    }
    this.followBall();
  }
}
