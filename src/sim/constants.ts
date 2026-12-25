/** Court layout. x runs along the court (net at 0), y is up, z is depth (+z is towards the camera). Metres and seconds. */
export const COURT = {
  halfL: 8,
  halfW: 4,
  netH: 2.32,
  netBottom: 1.32,
  postZ: 4.75,
  postR: 0.07,
  tapeR: 0.035,
  antennaZ: 4.08,
  antennaTop: 3.2,
  antennaR: 0.02,
} as const;
export const G = 9.81;
export const DT = 1 / 120;
export type BallKind = 'match' | 'beach' | 'coconut';
/** r: radius, m. drag: quadratic drag, 1/m. magnus: lift per (rad/s * m/s). */
export const BALLS: Record<BallKind, { r: number; drag: number; magnus: number; spinDecay: number }> = {
  match: { r: 0.15, drag: 0.021, magnus: 0.0072, spinDecay: 0.18 },
  beach: { r: 0.23, drag: 0.055, magnus: 0.0085, spinDecay: 0.6 },
  coconut: { r: 0.125, drag: 0.005, magnus: 0.0016, spinDecay: 0.1 },
};
/** The ball in play right now. Flight, shot solver, computer players and collisions all read it. */
export const BALL = { ...BALLS.match };
let kind: BallKind = 'match';
export function useBall(k: BallKind): void {
  if (k !== kind) {
    kind = k;
    Object.assign(BALL, BALLS[k]);
  }
}
