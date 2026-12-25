import type { World } from './sim/world.ts';

/** Everything the people at this computer have done in finished matches. */
export interface Career {
  played: number;
  won: number;
  points: number;
  kills: number;
  aces: number;
  blocks: number;
  digs: number;
  rally: number;
  /** Hardest hit, in metres a second. */ top: number;
  with: Record<string, number>;
}
export const newCareer = (): Career => ({
  played: 0,
  won: 0,
  points: 0,
  kills: 0,
  aces: 0,
  blocks: 0,
  digs: 0,
  rally: 0,
  top: 0,
  with: {},
});
/** Adds a finished match. What was saved may be older or damaged, so every number is checked. */
export function addMatch(was: Partial<Career> | undefined, w: World): Career {
  const c = newCareer();
  for (const k of ['played', 'won', 'points', 'kills', 'aces', 'blocks', 'digs', 'rally', 'top'] as const) {
    const v = was?.[k];
    if (typeof v === 'number' && v >= 0) c[k] = v;
  }
  for (const [k, v] of Object.entries(was?.with ?? {})) if (typeof v === 'number') c.with[k] = v;
  const us = w.players.filter((p) => p.human >= 0);
  if (!us.length || w.phase !== 'over') return c;
  c.played++;
  if (us.some((p) => p.team === w.winner)) c.won++;
  c.rally = Math.max(c.rally, w.longest);
  for (const t of new Set(us.map((p) => p.team))) c.points += w.setScores.reduce((n, s) => n + s[t], 0);
  for (const p of us) {
    c.kills += p.stats.kills;
    c.aces += p.stats.aces;
    c.blocks += p.stats.blocks;
    c.digs += p.stats.digs;
    c.top = Math.max(c.top, p.stats.top);
    c.with[p.c.id] = (c.with[p.c.id] ?? 0) + 1;
  }
  return c;
}
/** The beast played most often, if any. */
export const favourite = (c: Partial<Career> | undefined): string =>
  Object.entries(c?.with ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
