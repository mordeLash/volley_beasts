export type CharId = 'capybara' | 'panda' | 'penguin' | 'platypus';
export interface CharDef {
  id: CharId;
  name: string;
  title: string;
  blurb: string;
  height: number; // standing height, m
  reach: number; // standing reach of the hitting hand, m
  radius: number; // body radius, m
  speed: number;
  accel: number;
  jump: number; // jump height, m
  /** 0..1 skills */
  power: number;
  control: number;
  set: number;
  dig: number;
  block: number;
  dive: number; // dive distance, m
  special: string;
  specialText: string;
}
export const CHARS: Record<CharId, CharDef> = {
  capybara: {
    id: 'capybara',
    name: 'Capy',
    title: 'The Unbothered',
    blurb: 'Nothing rattles Capy. The steadiest passer on the beach.',
    height: 1.75,
    reach: 2.17,
    radius: 0.36,
    speed: 5.75,
    accel: 33,
    jump: 1.05,
    power: 0.8,
    control: 0.84,
    set: 0.76,
    dig: 1,
    block: 0.72,
    dive: 2.1,
    special: 'Zen Drop',
    specialText: 'A full swing that dies just over the net. On defence: a perfect, weightless dig.',
  },
  panda: {
    id: 'panda',
    name: 'Bao',
    title: 'The Wall',
    blurb: 'Slow to start, impossible to stop. Biggest block, hardest hit.',
    height: 1.95,
    reach: 2.32,
    radius: 0.44,
    speed: 4.6,
    accel: 21.5,
    jump: 0.84,
    power: 1,
    control: 0.54,
    set: 0.5,
    dig: 0.5,
    block: 1,
    dive: 1.6,
    special: 'Bamboo Cannon',
    specialText: 'A spike so heavy it blows through blocks and knocks diggers over.',
  },
  penguin: {
    id: 'penguin',
    name: 'Pip',
    title: 'The Slider',
    blurb: 'Quick feet and a belly made for sand. No ball is out of range.',
    height: 1.45,
    reach: 1.97,
    radius: 0.3,
    speed: 6.3,
    accel: 38,
    jump: 1.16,
    power: 0.55,
    control: 0.76,
    set: 0.7,
    dig: 0.85,
    block: 0.45,
    dive: 3.4,
    special: 'Torpedo Slide',
    specialText: 'A belly slide across half the court. In the air: an icy spike that wobbles.',
  },
  platypus: {
    id: 'platypus',
    name: 'Plato',
    title: 'The Trickster',
    blurb: 'Hands of a genius, tail of a mystery. Sets and spin are pure art.',
    height: 1.55,
    reach: 2.04,
    radius: 0.32,
    speed: 5.9,
    accel: 34,
    jump: 1.15,
    power: 0.7,
    control: 0.95,
    set: 1,
    dig: 0.8,
    block: 0.6,
    dive: 2.3,
    special: 'Banana Curve',
    specialText: 'A tail-spun spike that bends around the block and still lands in.',
  },
};
export const CHAR_IDS: CharId[] = ['capybara', 'platypus', 'penguin', 'panda'];
/** 1-10 bars for the select screen, derived from the real numbers so they cannot lie. */
export const statBars = (c: CharDef): [string, number][] => [
  ['Speed', ((c.speed - 4.2) / 2.2) * 9 + 1],
  ['Jump', ((c.reach + c.jump - 3.0) / 0.28) * 8 + 2],
  ['Power', c.power * 10],
  ['Control', ((c.control + c.set) / 2) * 10],
  ['Defence', c.dig * 7 + c.dive * 0.85],
  ['Block', c.block * 10],
];
