/** Court layout. x runs along the court (net at 0), y is up, z is depth (+z is towards the camera). Metres and seconds. */
export const COURT = {
  halfL: 8, halfW: 4,
  netH: 2.32, netBottom: 1.32,
  postZ: 4.75, postR: 0.07,
  tapeR: 0.035,
  antennaZ: 4.08, antennaTop: 3.2, antennaR: 0.02,
} as const;
export const G = 9.81;
export const DT = 1 / 120;
export const BALL = {
  r: 0.15,
  drag: 0.021,     // quadratic drag, 1/m
  magnus: 0.0072,  // lift per (rad/s * m/s)
  spinDecay: 0.18,
} as const;
