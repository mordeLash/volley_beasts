/**
 * One song for each court, and one each for Sandcastles, training and the showdowns (cup finals and King of the Court). Each is 32 bars long: the tune, a loose solo, a middle part over other chords, and the tune again.
 * Melodies are written in eighth notes, a bar at a time: c to b is the octave above middle C's, C to B the next one up, - is a rest.
 */
export interface Song {
  id: string;
  bpm: number;
  swing: number;
  ch: number[][];
  root: number[];
  ch2: number[][];
  root2: number[];
  scale: number[];
  tune: string;
  middle: string;
  /** Notes played sharp. */ sharp?: string;
}
export const SONGS: Record<string, Song> = {
  beach: {
    id: 'beach',
    bpm: 112,
    swing: 0.14,
    ch: [
      [60, 64, 67, 72],
      [55, 62, 67, 71],
      [57, 64, 69, 72],
      [53, 60, 65, 69],
    ],
    root: [36, 43, 45, 41],
    ch2: [
      [53, 60, 65, 69],
      [55, 62, 67, 71],
      [52, 59, 64, 67],
      [57, 64, 69, 72],
      [53, 60, 65, 69],
      [55, 62, 67, 71],
      [60, 64, 67, 72],
      [60, 64, 67, 72],
    ],
    root2: [41, 43, 40, 45, 41, 43, 36, 36],
    scale: [79, 81, 84, 86, 88, 91],
    tune: 'e-gage-c d-g-b-ag a-Cbae-- f-agf-d- e-gage-c d-g-b-D- C-bag-e- f-d-c---',
    middle: 'a--C--a- b--D--b- g--b--g- a-e-a--- a-C-DCa- b-D-EDb- E--DC-g- C-------',
  },
  sunset: {
    id: 'sunset',
    bpm: 88,
    swing: 0.1,
    ch: [
      [65, 69, 72, 76],
      [64, 67, 71, 74],
      [62, 65, 69, 72],
      [60, 64, 67, 71],
    ],
    root: [41, 40, 38, 36],
    ch2: [
      [62, 65, 69, 72],
      [59, 65, 67, 71],
      [60, 64, 67, 71],
      [57, 60, 64, 67],
    ],
    root2: [38, 43, 36, 45],
    scale: [77, 79, 81, 84, 86],
    tune: '--a-C--a g---b--- --f-a--f e-----g- --a-C-DC b--g---- --a-f-d- e-------',
    middle: '-fa-C-a- -gb-D-b- E-D-b-g- a------- f-a-C--- b-a-g-f- e---g--- c-------',
  },
  night: {
    id: 'night',
    bpm: 122,
    swing: 0,
    ch: [
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [60, 64, 67, 72],
      [55, 59, 62, 67],
    ],
    root: [45, 41, 36, 43],
    ch2: [
      [62, 65, 69, 74],
      [64, 67, 71, 76],
      [65, 69, 72, 77],
      [67, 71, 74, 79],
    ],
    root2: [38, 40, 41, 43],
    scale: [81, 84, 86, 88, 91],
    tune: 'a--a-g-e f--f-e-c g--g-e-c d--d-e-g a--a-C-b a--f---- g--C-b-g d-------',
    middle: 'f-a-D--- g-b-E--- a-C-F--- b-D-G--- D-a-F-a- g-b-E-b- aC-a-C-a b-------',
  },
  snow: {
    id: 'snow',
    bpm: 100,
    swing: 0.12,
    ch: [
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [65, 69, 72, 76],
      [55, 59, 62, 65],
    ],
    root: [36, 33, 41, 43],
    ch2: [
      [65, 69, 72, 76],
      [55, 59, 62, 67],
      [64, 67, 71, 74],
      [57, 60, 64, 69],
      [62, 65, 69, 72],
      [55, 59, 62, 65],
      [60, 64, 67, 71],
      [60, 64, 67, 71],
    ],
    root2: [41, 43, 40, 45, 38, 43, 36, 36],
    scale: [84, 86, 88, 91, 93, 96],
    tune: 'g-e-g-C- b-a-e--- a-f-a-C- b-g-d--- g-e-g-E- D-C-a--- f-a-C-a- g-------',
    middle: 'a-C-F-E- D-b-g--- g-b-E-D- C-a-e--- f-a-D-C- b-g-f--- e-g-C--- c-------',
  },
  gym: {
    id: 'gym',
    bpm: 126,
    swing: 0.04,
    sharp: 'fc',
    ch: [
      [62, 66, 69],
      [57, 61, 64],
      [59, 62, 66],
      [55, 59, 62],
    ],
    root: [38, 45, 47, 43],
    ch2: [
      [64, 67, 71],
      [66, 69, 73],
      [67, 71, 74],
      [69, 73, 76],
    ],
    root2: [40, 42, 43, 45],
    scale: [74, 76, 78, 81, 83, 86],
    tune: 'd-fa-a-f e--a--e- d-fb-b-a g--b-ag- D-af-a-D C--a--e- b-Db-a-f g-a-b---',
    middle: 'g-g-b-g- a-a-C-a- b-b-D-b- C---E--- g-g-b-g- a-a-C-a- b-D-b-g- a-------',
  },
  castles: {
    id: 'castles',
    bpm: 132,
    swing: 0.1,
    sharp: 'f',
    ch: [
      [55, 59, 62, 67],
      [55, 60, 64, 67],
      [57, 62, 66, 69],
      [55, 59, 62, 67],
    ],
    root: [43, 36, 38, 43],
    ch2: [
      [55, 59, 64, 67],
      [55, 60, 64, 67],
      [57, 60, 64, 69],
      [57, 62, 66, 69],
    ],
    root2: [40, 36, 45, 38],
    scale: [79, 81, 83, 86, 88, 91],
    tune: 'g-b-D-b- C-bagae- f-a-D-a- bag-d--- g-b-D-bD E-DCg-e- a-gfd-f- g-------',
    middle: 'e-g-b-g- C-g-e-g- a-C-E-C- D-a-f-a- b-bag-e- g-C-E--- E-DCa--- d-f-a---',
  },
  training: {
    id: 'training',
    bpm: 84,
    swing: 0.28,
    sharp: 'fcg',
    ch: [
      [57, 61, 64, 68],
      [54, 57, 61, 64],
      [59, 62, 66, 69],
      [56, 59, 62, 64],
    ],
    root: [45, 42, 47, 40],
    ch2: [
      [62, 66, 69, 73],
      [56, 59, 64, 68],
      [56, 59, 61, 64],
      [54, 57, 61, 64],
    ],
    root2: [38, 40, 37, 42],
    scale: [76, 78, 81, 83, 85, 88],
    tune: 'e---a-b- C-a-f--- d-f-a-f- g---e--- e-a-C-b- a-f-e--- f-a-b-a- g-b-----',
    middle: 'f-a-C-a- b-g-e--- e-g-b-g- a-f-C-a- D-C-a-f- b---g-b- C-b-g-e- f-------',
  },
  showdown: {
    id: 'showdown',
    bpm: 144,
    swing: 0,
    sharp: 'f',
    ch: [
      [52, 59, 64, 67],
      [55, 60, 64, 67],
      [57, 62, 66, 69],
      [54, 59, 63, 66],
    ],
    root: [40, 36, 38, 35],
    ch2: [
      [57, 60, 64, 69],
      [52, 59, 64, 67],
      [57, 62, 66, 69],
      [55, 59, 62, 67],
      [57, 60, 64, 69],
      [52, 59, 64, 67],
      [55, 60, 64, 67],
      [54, 59, 63, 66],
    ],
    root2: [45, 40, 38, 43, 45, 40, 36, 35],
    scale: [76, 79, 81, 83, 86, 88],
    tune: 'e-eeg-b- C-b-g-e- f-ffa-D- b-a-f--- E-EDb-g- C-g-e-g- D-C-a-f- b-------',
    middle: 'a-C-E--- b-g-e--- a-f-a-D- b---g-b- E-C-a-C- b-E-g-b- C-E-G--- F---b---',
  },
};
const STEP: Record<string, number> = { c: 72, d: 74, e: 76, f: 77, g: 79, a: 81, b: 83 };
/** The melody note at eighth k (0 to 63) of a part, or 0 for a rest. */
export function noteAt(s: Song, part: string, k: number): number {
  const c = part[k + (k >> 3)];
  if (!c || c === '-' || c === ' ') return 0;
  const l = c.toLowerCase();
  return STEP[l] + (c === l ? 0 : 12) + (s.sharp?.includes(l) ? 1 : 0);
}
