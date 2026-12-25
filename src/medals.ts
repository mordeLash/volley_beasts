import type { GameEvent, World } from './sim/world.ts';
import { BALL, COURT } from './sim/constants.ts';

export interface Medal {
  id: string;
  name: string;
  how: string;
}
/** One medal per classic play, then a few for whole matches. */
export const MEDALS: Medal[] = [
  { id: 'jumpace', name: 'Thunder', how: 'Ace with a jump serve' },
  { id: 'floatace', name: 'Knuckleball', how: 'Ace with a float serve' },
  { id: 'skyace', name: 'Rainmaker', how: 'Ace with the underhand sky ball' },
  { id: 'tip', name: 'Soft touch', how: 'Score with a tip' },
  { id: 'dump', name: 'On two', how: 'Score with a dump on the second touch' },
  { id: 'roll', name: 'Over the top', how: 'Score with a roll shot' },
  { id: 'fake', name: 'Fooled you', how: 'Jump as if to spike, set instead, and your partner scores' },
  { id: 'block', name: 'Not today', how: 'Score with a block' },
  { id: 'tool', name: 'Off the hands', how: 'Hit the ball off the block and out' },
  { id: 'pancake', name: 'Pancake', how: 'Dig a ball a hand above the sand' },
  { id: 'chain', name: 'In tune', how: 'Perfect pass, perfect set, then spike' },
  { id: 'line', name: 'Paint the line', how: 'Score within 6 cm of being out' },
  { id: 'joust', name: 'Arm wrestler', how: 'Win a joust above the net' },
  { id: 'joust3', name: 'Iron paws', how: 'Win three jousts in one match' },
  { id: 'corner', name: 'Corner pocket', how: 'Score within a metre of a back corner' },
  { id: 'fire', name: 'On fire', how: 'Score five points in a row' },
  { id: 'super', name: 'Beast mode', how: 'Score with your special move' },
  { id: 'long', name: 'Never drop', how: 'Win a rally of 20 touches or more' },
  { id: 'clean', name: 'Spotless', how: 'Win a match without an error of your own' },
  { id: 'comeback', name: 'Tide turner', how: 'Win a set after trailing by 4' },
  { id: 'every', name: 'All beasts', how: 'Win a match with each of the four animals' },
  { id: 'coconut', name: 'Hard head', how: 'Win a match with the coconut' },
  { id: 'gale', name: 'Weatherproof', how: 'Win a match in strong wind' },
  { id: 'pro', name: 'Giant slayer', how: 'Win a match against Pro opponents' },
  { id: 'king', name: 'Court is mine', how: 'King of the Court: 5 in a row' },
  { id: 'king10', name: 'Dynasty', how: 'King of the Court: 10 in a row' },
  { id: 'forts', name: 'Storm the castle', how: 'Score 40 in Sandcastles' },
  { id: 'beaches', name: 'Low tide', how: 'Reach the fourth beach in Sandcastles' },
  { id: 'tour', name: 'Champions', how: 'Win the Beach Tour' },
  { id: 'wild', name: 'Gone wild', how: 'Win the Wild Cup' },
];
/** Medals needed for the Superstar outfit. */
export const STAR = 12;

/** Watches a match and reports medals the people in it have just earned. */
export class Medals {
  have: Set<string>;
  wonWith: Set<string>;
  onWin: (m: Medal) => void = () => {};
  private hit: { player: number; kind: string; special: boolean; serve?: string } | null = null;
  private wins = [0, 0, 0, 0];
  private run = { team: -1, n: 0 };
  private before: { player: number; kind: string } | null = null;
  private down = [0, 0];
  constructor(have: string[] = [], wonWith: string[] = []) {
    this.have = new Set(have.filter((h) => MEDALS.some((m) => m.id === h)));
    this.wonWith = new Set(wonWith);
  }
  give(id: string): void {
    const m = MEDALS.find((q) => q.id === id);
    if (!m || this.have.has(id)) return;
    this.have.add(id);
    this.onWin(m);
  }
  reset(): void {
    this.wins = [0, 0, 0, 0];
    this.run = { team: -1, n: 0 };
    this.hit = this.before = null;
    this.down = [0, 0];
  }
  see(e: GameEvent, w: World): void {
    if (w.drill) return;
    const human = (i: number): boolean => (w.players[i]?.human ?? -1) >= 0;
    if (e.t === 'contact') {
      this.before = this.hit;
      this.hit = { player: e.player, kind: e.kind, special: e.special, serve: e.serve };
      if (human(e.player)) {
        if (e.note === 'pancake') this.give('pancake');
        if (e.note === 'chain') this.give('chain');
      }
    } else if (e.t === 'jousted') {
      this.before = this.hit;
      this.hit = { player: e.player, kind: 'joust', special: false };
      if (!e.even && human(e.player)) {
        this.give('joust');
        if (++this.wins[w.players[e.player].team] >= 3) this.give('joust3');
      }
    } else if (e.t === 'point') {
      this.run = this.run.team === e.team ? { team: e.team, n: this.run.n + 1 } : { team: e.team, n: 1 };
      if (this.run.n >= 5 && w.players.some((q) => q.team === e.team && q.human >= 0)) this.give('fire');
      const p = w.players[e.player],
        h = this.hit,
        ours = !!p && p.team === e.team;
      if (ours && human(p.id)) {
        if (e.why === 'block') this.give('block');
        if (e.why === 'tool') this.give('tool');
        if (e.why === 'dump') this.give('dump');
        if (h && h.player === p.id) {
          if (e.why === 'ace' && h.serve) this.give(h.serve === 'jump' ? 'jumpace' : h.serve === 'under' ? 'skyace' : 'floatace');
          if (h.kind === 'tip' && e.why !== 'dump') this.give('tip');
          if (h.kind === 'roll') this.give('roll');
          if (h.special) this.give('super');
          if (e.inside && Math.abs(e.p.x) > COURT.halfL - 1 && Math.abs(e.p.z) > COURT.halfW - 1) this.give('corner');
          if (
            e.inside &&
            e.why !== 'block' &&
            Math.min(COURT.halfL + BALL.r * 0.6 - Math.abs(e.p.x), COURT.halfW + BALL.r * 0.6 - Math.abs(e.p.z)) < 0.06
          )
            this.give('line');
        }
      }
      if (ours && h && h.player === p.id && this.before?.kind === 'jumpset' && this.before.player === (p.id ^ 1) && human(p.id ^ 1))
        this.give('fake');
      if (w.rally >= 20 && w.players.some((q) => q.team === e.team && q.human >= 0)) this.give('long');
      this.down[0] = Math.max(this.down[0], w.score[1] - w.score[0]);
      this.down[1] = Math.max(this.down[1], w.score[0] - w.score[1]);
      this.hit = this.before = null;
    } else if (e.t === 'set' || e.t === 'match') {
      const us = w.players.filter((q) => q.team === e.team && q.human >= 0);
      if (us.length && this.down[e.team] >= 4) this.give('comeback');
      this.down = [0, 0];
      if (e.t === 'match' && us.length) {
        if (us.some((q) => !q.stats.errors)) this.give('clean');
        // Winning with a head start is no feat.
        if (!w.drill && w.fresh()[e.team] === 0) {
          if (w.cfg.ball === 'coconut') this.give('coconut');
          if ((w.cfg.wind ?? 0) > 7 && !w.cfg.indoor) this.give('gale');
          if (w.cfg.difficulty === 'pro') this.give('pro');
        }
        for (const q of us) this.wonWith.add(q.c.id);
        if (this.wonWith.size > 3) this.give('every');
      }
    }
  }
}
