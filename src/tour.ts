import type { Difficulty } from './sim/ai.ts';
import type { CharId } from './sim/characters.ts';
import type { VenueId } from './render/stage.ts';

/** The Beach Tour: four rounds, four courts, four pairs of rivals. style is an index into STYLES in animals.ts. */
export interface Round { /** Top wind speed, m/s. */ wind?: number; venue: VenueId; place: string; round: string; diff: Difficulty; points: number; chars: [CharId, CharId]; names: [string, string]; styles: [number, number]; team: string; line: string }
export const TOUR: Round[] = [
  { venue: 'beach', place: 'Sunny Cove', round: 'Round 1', diff: 'easy', points: 7, chars: ['capybara', 'penguin'], names: ['Coco', 'Waddle'], styles: [2, 4], team: 'The Sunday Swimmers', line: 'They brought snacks. They may also have brought skills.' },
  { venue: 'gym', place: 'School Gym', round: 'Quarter-final', diff: 'normal', points: 9, chars: ['platypus', 'penguin'], names: ['Bill', 'Dash'], styles: [3, 3], team: 'Paw High First Team', line: 'Five hundred receives before breakfast. Every day.' },
  { wind: 4, venue: 'sunset', place: 'Sunset Bay', round: 'Semi-final', diff: 'hard', points: 11, chars: ['panda', 'capybara'], names: ['Boulder', 'Mellow'], styles: [1, 1], team: 'The Shady Bunch', line: 'Nobody has seen their eyes. Everybody has seen their block.' },
  { venue: 'night', place: 'Moonlight Arena', round: 'Final', diff: 'pro', points: 11, chars: ['panda', 'platypus'], names: ['Kuma', 'Ace'], styles: [6, 6], team: 'The Champions', line: 'Unbeaten for three summers. Tonight is number four.' },
];
