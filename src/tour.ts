import type { Difficulty } from './sim/ai.ts';
import { CHAR_IDS as IDS, type CharId } from './sim/characters.ts';
import { Rng } from './core/math.ts';
import type { VenueId } from './render/stage.ts';
import type { BallKind } from './sim/constants.ts';

/** The Beach Tour: four rounds, four courts, four pairs of rivals. style is an index into STYLES in animals.ts. */
export interface Round {
  /** Top wind speed, m/s. */ wind?: number;
  ball?: BallKind;
  venue: VenueId;
  place: string;
  round: string;
  diff: Difficulty;
  points: number;
  chars: [CharId, CharId];
  names: [string, string];
  styles: [number, number];
  team: string;
  line: string;
}
export const TOUR: Round[] = [
  {
    venue: 'beach',
    place: 'Sunny Cove',
    round: 'Round 1',
    diff: 'easy',
    points: 7,
    chars: ['capybara', 'penguin'],
    names: ['Coco', 'Waddle'],
    styles: [2, 4],
    team: 'The Sunday Swimmers',
    line: 'They brought snacks. They may also have brought skills.',
  },
  {
    venue: 'gym',
    place: 'School Gym',
    round: 'Quarter-final',
    diff: 'normal',
    points: 9,
    chars: ['platypus', 'penguin'],
    names: ['Bill', 'Dash'],
    styles: [3, 3],
    team: 'Paw High First Team',
    line: 'Five hundred receives before breakfast. Every day.',
  },
  {
    wind: 4,
    venue: 'sunset',
    place: 'Sunset Bay',
    round: 'Semi-final',
    diff: 'hard',
    points: 11,
    chars: ['panda', 'capybara'],
    names: ['Boulder', 'Mellow'],
    styles: [1, 1],
    team: 'The Shady Bunch',
    line: 'Nobody has seen their eyes. Everybody has seen their block.',
  },
  {
    venue: 'night',
    place: 'Moonlight Arena',
    round: 'Final',
    diff: 'pro',
    points: 11,
    chars: ['panda', 'platypus'],
    names: ['Kuma', 'Ace'],
    styles: [6, 6],
    team: 'The Champions',
    line: 'Unbeaten for three summers. Tonight is number four.',
  },
];

/** The Wild Cup opens to tour champions: odd balls, big wind and nobody easy. */
export const WILD: Round[] = [
  {
    wind: 4,
    ball: 'beach',
    venue: 'beach',
    place: 'Sunny Cove',
    round: 'Beach ball round',
    diff: 'normal',
    points: 7,
    chars: ['penguin', 'platypus'],
    names: ['Splash', 'Noodle'],
    styles: [4, 1],
    team: 'The Pool Party',
    line: 'The ball is mostly air. So is our plan.',
  },
  {
    ball: 'coconut',
    venue: 'gym',
    place: 'School Gym',
    round: 'Coconut round',
    diff: 'hard',
    points: 9,
    chars: ['panda', 'panda'],
    names: ['Knock', 'Nock'],
    styles: [3, 3],
    team: 'The Nutcrackers',
    line: 'Please do not head the ball.',
  },
  {
    wind: 7.5,
    venue: 'snow',
    place: 'Frosty Bay',
    round: 'Blizzard round',
    diff: 'hard',
    points: 11,
    chars: ['capybara', 'capybara'],
    names: ['Mo', 'Bo'],
    styles: [2, 2],
    team: 'The Unmoved',
    line: 'Wind? What wind?',
  },
  {
    wind: 4,
    venue: 'night',
    place: 'Moonlight Arena',
    round: 'Wild final',
    diff: 'pro',
    points: 11,
    chars: ['penguin', 'panda'],
    names: ['Nami', 'Titan'],
    styles: [7, 7],
    team: 'The Old Guard',
    line: 'We taught the champions everything they know. Almost.',
  },
];

const NAMES = [
  'Coco',
  'Biscuit',
  'Mango',
  'Pepper',
  'Tofu',
  'Juno',
  'Bubbles',
  'Olive',
  'Rocket',
  'Peanut',
  'Waffle',
  'Kiwi',
  'Pickle',
  'Sunny',
  'Maple',
  'Ziggy',
  'Miso',
  'Domino',
  'Clover',
  'Taco',
];
const FIRST = [
    'The Salty',
    'The Sleepy',
    'The Flying',
    'The Soggy',
    'The Mighty',
    'The Sandy',
    'The Sneaky',
    'The Sunburnt',
    'The Barefoot',
    'The Midnight',
  ],
  LAST = ['Flippers', 'Paddlers', 'Snorkels', 'Seashells', 'Tides', 'Umbrellas', 'Pineapples', 'Hammocks', 'Lifeguards', 'Sandals'];
const LINES = [
  'We were next in line.',
  'Nice court. We will take it.',
  'We watched you play. We took notes.',
  'One of us is good. Guess which.',
  'We came for the ice cream and stayed for this.',
  'Our coach is a seagull.',
  'Do you ever get tired? Asking for a friend.',
  'Somebody has to stop you.',
  'We have never lost. This is our first match.',
  'Winner stays on, right?',
];
/** King of the Court: winner stays on. Challenger n (from 1) of a run; the same run number always sends the same pairs. */
export function challenger(n: number, run: number): Round {
  const r = new Rng(run * 977 + n * 131 + 7),
    pick = <T>(a: readonly T[]): T => a[Math.floor(r.next() * a.length) % a.length],
    V: [VenueId, string][] = [
      ['beach', 'Sunny Cove'],
      ['sunset', 'Sunset Bay'],
      ['gym', 'School Gym'],
      ['night', 'Moonlight Arena'],
      ['snow', 'Frosty Bay'],
    ];
  for (let i = 0; i < 4; i++) r.next();
  const [venue, place] = V[Math.floor((n - 1) / 2) % 5],
    a = pick(NAMES);
  let b = pick(NAMES);
  while (b === a) b = pick(NAMES);
  const style = 1 + Math.floor(r.next() * 5);
  return {
    venue,
    place,
    round: 'Challengers ' + n,
    diff: n < 4 ? 'easy' : n < 7 ? 'normal' : n < 10 ? 'hard' : 'pro',
    points: 5,
    chars: [pick(IDS), pick(IDS)],
    names: [a, b],
    styles: [style, style],
    team: pick(FIRST) + ' ' + pick(LAST),
    line: pick(LINES),
    wind: venue === 'gym' ? undefined : n > 2 ? pick([undefined, 4, n > 5 ? 7.5 : 4]) : undefined,
    ball: n % 5 === 4 ? pick(['beach', 'coconut'] as const) : undefined,
  };
}
