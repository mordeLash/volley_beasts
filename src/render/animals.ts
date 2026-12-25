import * as THREE from 'three';
import type { CharId } from '../sim/characters.ts';
import { type P3, blob, canvasTex, merge, organic, paint, place, reachTo } from './toon.ts';
import { Rng } from '../core/math.ts';

/** Everything that differs between the animals. The rig faces +x, y is up, +z is its right-hand side. Sizes in metres. */
export interface Look {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  shut: THREE.BufferGeometry;
  mouth: THREE.BufferGeometry;
  fierce: THREE.BufferGeometry;
  worry: THREE.BufferGeometry;
  hand: THREE.BufferGeometry | null;
  foot: THREE.BufferGeometry;
  shorts: THREE.BufferGeometry;
  pattern: THREE.Texture;
  hip: number;
  neck: P3;
  head0: P3;
  shoulder: P3;
  hipZ: number;
  mouthAt: P3;
  mouthR: P3;
  arm: { r: number[]; flat: number; color: string; tip: string };
  leg: { r: number[]; color: string };
  shortsR: number;
  tail: null | { from: P3; len: number; r: number[]; flat: number; color: string };
  ink: string;
  accent: string;
}
const eyesOpen = (x: number, y: number, z: number, r: number, patch?: string): THREE.BufferGeometry =>
  merge(
    [-1, 1].flatMap((s) => [
      ...(patch ? [blob([r * 1.3, r * 2.25, r * 1.7], [x - r * 1.0, y - r * 0.35, s * (z + r * 0.25)], patch, [s * 0.5, 0, 0], 14)] : []),
      blob([r * 0.7, r * 1.12, r * 0.86], [x, y, s * z], '#1d1512', [0, 0, 0], 12),
      blob([r * 0.3, r * 0.4, r * 0.34], [x + r * 0.52, y + r * 0.42, s * z + r * 0.24], '#ffffff', [0, 0, 0], 8),
      blob([r * 0.2, r * 0.2, r * 0.2], [x + r * 0.55, y - r * 0.4, s * z - r * 0.25], '#ffffff', [0, 0, 0], 6),
    ]),
  );
const eyesShut = (x: number, y: number, z: number, r: number, patch?: string): THREE.BufferGeometry =>
  merge(
    [-1, 1].flatMap((s) => [
      ...(patch ? [blob([r * 1.3, r * 2.25, r * 1.7], [x - r * 1.0, y - r * 0.35, s * (z + r * 0.25)], patch, [s * 0.5, 0, 0], 14)] : []),
      place(
        new THREE.TorusGeometry(r * 1.05, r * 0.2, 6, 12, Math.PI),
        patch ? '#f3ede4' : '#1d1512',
        [x + r * 0.2, y - r * 0.3, s * z],
        [0, Math.PI / 2 - s * 0.35, 0],
      ),
    ]),
  );

/** Eyebrows: tilt down towards the nose for effort, up for trouble. */
const brows = (x: number, y: number, z: number, r: number, tilt: number, col: string): THREE.BufferGeometry =>
  merge([-1, 1].map((s) => blob([r * 0.28, r * 0.3, r * 1.15], [x, y, s * z], col, [s * tilt, -s * 0.35, 0], 8)));
const face = (
  x: number,
  y: number,
  z: number,
  r: number,
  col = '#2b1a12',
): { fierce: THREE.BufferGeometry; worry: THREE.BufferGeometry } => ({
  fierce: brows(x, y, z, r, -0.5, col),
  worry: brows(x, y + r * 0.35, z, r, 0.55, col),
});
/** Hibiscus board shorts, as in the holiday photo everyone has. */
function shortsTex(base: string, petals: string[], leaf: string, seed: number): THREE.CanvasTexture {
  return canvasTex(
    512,
    256,
    (c, w, h) => {
      const r = new Rng(seed);
      c.fillStyle = base;
      c.fillRect(0, 0, w, h);
      const flower = (x: number, y: number, s: number, col: string, a0: number): void => {
        c.save();
        c.translate(x, y);
        c.rotate(a0);
        c.fillStyle = leaf;
        for (let k = 0; k < 3; k++) {
          c.rotate(2.1);
          c.beginPath();
          c.ellipse(s * 1.15, 0, s * 0.62, s * 0.22, 0.2, 0, 7);
          c.fill();
        }
        c.fillStyle = col;
        for (let k = 0; k < 5; k++) {
          c.rotate((Math.PI * 2) / 5);
          c.beginPath();
          c.moveTo(0, 0);
          c.bezierCurveTo(s * 0.35, -s * 0.75, s * 1.15, -s * 0.55, s, 0);
          c.bezierCurveTo(s * 1.15, s * 0.55, s * 0.35, s * 0.75, 0, 0);
          c.fill();
        }
        c.fillStyle = 'rgba(255,255,255,.55)';
        c.beginPath();
        c.arc(0, 0, s * 0.2, 0, 7);
        c.fill();
        c.restore();
      };
      for (let i = 0; i < 10; i++) {
        const col = i % 5,
          row = (i / 5) | 0,
          x = ((col + (row % 2) * 0.5 + r.range(-0.1, 0.1)) / 5) * w,
          y = ((row + 0.5 + r.range(-0.08, 0.08)) / 2) * h,
          s = r.range(34, 43),
          k = petals[i % petals.length],
          a = r.range(0, 6);
        for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) flower(x + dx, y + dy, s, k, a);
      }
    },
    [1, 1],
  );
}
/** A lathe band around the hips: the waist part of the shorts. */
function waist(ry: [number, number][], sx: number, x0: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    [...ry].reverse().map(([r, y]) => new THREE.Vector2(r, y)),
    28,
  );
  g.scale(sx, 1, 1);
  g.translate(x0, 0, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 0.95);
  g.computeVertexNormals();
  return paint(g, '#ffffff');
}
const paw = (r: number, color: string, tips: string, n = 3): THREE.BufferGeometry =>
  merge([
    blob([r * 1.05, r * 0.72, r], [r * 0.45, 0, 0], color, [0, 0, 0], 12),
    ...Array.from({ length: n }, (_, k) =>
      blob([r * 0.62, r * 0.36, r * 0.3], [r * 1.3, 0, (k - (n - 1) / 2) * r * 0.62], color, [0, 0, 0], 8),
    ),
    ...Array.from({ length: n }, (_, k) =>
      blob([r * 0.2, r * 0.15, r * 0.14], [r * 1.86, 0.004, (k - (n - 1) / 2) * r * 0.64], tips, [0, 0, 0], 6),
    ),
  ]);
const webFoot = (l: number, w: number, color: string): THREE.BufferGeometry =>
  merge([
    blob([l * 0.42, 0.05, w * 0.42], [l * 0.18, 0.045, 0], color, [0, 0, 0], 12),
    ...[-1, 0, 1].map((k) => blob([l * 0.4, 0.032, w * 0.2], [l * 0.55, 0.03, k * w * 0.36], color, [0, -k * 0.32, 0], 10)),
  ]);
const footPaw = (l: number, w: number, color: string, tips: string): THREE.BufferGeometry =>
  merge([
    blob([l * 0.56, 0.075, w * 0.5], [l * 0.22, 0.065, 0], color, [0, 0, 0], 12),
    ...[-1, 0, 1].map((k) => blob([0.03, 0.022, 0.02], [l * 0.74, 0.045, k * w * 0.27], tips, [0, 0, 0], 6)),
  ]);

const mk: Record<CharId, () => Look> = {
  capybara: () => {
    const F = '#c98d57',
      D = '#93613d',
      B = '#e0b07a';
    return {
      torso: organic(
        [0, 0.36, 0],
        [
          { at: [0.0, 0.18, 0], r: [0.33, 0.3, 0.35] },
          { at: [-0.03, 0.52, 0], r: [0.27, 0.32, 0.29] },
          { at: [0.04, 0.78, 0], r: [0.19, 0.2, 0.2] },
        ],
        0.07,
        (x, y, z) => (x > 0.12 && Math.abs(z) < 0.2 - (y - 0.4) * 0.1 && y > 0 ? B : F),
      ),
      head: merge([
        organic(
          [0.08, 0.02, 0],
          [
            { at: [-0.03, 0.03, 0], r: [0.23, 0.22, 0.2] },
            { at: [0.2, 0.0, 0], r: [0.2, 0.175, 0.155] },
            { at: [0.31, 0.02, 0], r: [0.11, 0.155, 0.135] },
            { at: [-0.1, -0.16, 0], r: [0.2, 0.2, 0.19] },
          ],
          0.045,
          (x, y, z) => (x > 0.345 + Math.abs(z) * 0.15 && y > -0.06 ? D : y < -0.1 && x > 0 ? B : F),
        ),
        ...[-1, 1].flatMap((s) => [
          blob([0.045, 0.07, 0.055], [-0.13, 0.25, s * 0.13], F, [s * 0.35, 0, 0.3]),
          blob([0.03, 0.045, 0.035], [-0.105, 0.253, s * 0.14], D, [s * 0.35, 0, 0.3], 8),
          blob([0.014, 0.024, 0.02], [0.415, 0.075, s * 0.055], '#4a2f20', [0, 0, 0], 8),
        ]),
      ]),
      eyes: eyesOpen(0.115, 0.125, 0.168, 0.041),
      shut: eyesShut(0.115, 0.125, 0.172, 0.034),
      ...face(0.12, 0.192, 0.165, 0.05),
      mouth: blob([1, 1, 1], [0, 0, 0], '#7c2430', [0, 0, 0], 12),
      hand: paw(0.075, D, '#4a2f20', 4),
      foot: footPaw(0.3, 0.17, D, '#4a2f20'),
      shorts: waist(
        [
          [0.315, 0.34],
          [0.362, 0.26],
          [0.378, 0.12],
          [0.36, -0.04],
          [0.24, -0.15],
          [0.02, -0.19],
        ],
        0.95,
        0.0,
      ),
      pattern: shortsTex('#ee4a7b', ['#ffd84a', '#ffe98a'], '#5fae57', 5),
      hip: 0.5,
      neck: [0.05, 0.86, 0],
      head0: [0.05, 0.14, 0],
      shoulder: [0.03, 0.66, 0.24],
      hipZ: 0.17,
      mouthAt: [0.27, -0.125, 0],
      mouthR: [0.11, 0.075, 0.085],
      arm: { r: [0.085, 0.09, 0.08, 0.07, 0.062], flat: 1, color: F, tip: D },
      leg: { r: [0.13, 0.12, 0.1, 0.085, 0.08], color: F },
      shortsR: 0.19,
      tail: null,
      ink: '#3f2515',
      accent: '#ee4a7b',
    };
  },
  panda: () => {
    const W = '#f7f4ee',
      K = '#33323d';
    return {
      torso: organic(
        [0, 0.4, 0],
        [
          { at: [0.05, 0.22, 0], r: [0.42, 0.36, 0.43] },
          { at: [-0.01, 0.6, 0], r: [0.33, 0.32, 0.38] },
          { at: [0.0, 0.86, 0], r: [0.2, 0.16, 0.22] },
        ],
        0.08,
        (x, y) => (y > 0.6 + x * 0.12 && y < 0.93 ? K : W),
      ),
      head: merge([
        organic(
          [0, 0, 0],
          [
            { at: [0, 0.02, 0], r: [0.28, 0.27, 0.31] },
            { at: [0.2, -0.08, 0], r: [0.14, 0.12, 0.15] },
            { at: [0.03, -0.12, 0], r: [0.24, 0.17, 0.3] },
          ],
          0.045,
          () => W,
        ),
        ...[-1, 1].map((s) => blob([0.05, 0.1, 0.095], [-0.05, 0.27, s * 0.225], K, [s * 0.4, 0, 0])),
        blob([0.045, 0.04, 0.06], [0.335, -0.035, 0], K, [0, 0, 0], 10),
      ]),
      eyes: eyesOpen(0.276, 0.055, 0.118, 0.04, K),
      shut: eyesShut(0.282, 0.055, 0.118, 0.036, K),
      ...face(0.245, 0.165, 0.12, 0.05, K),
      mouth: blob([1, 1, 1], [0, 0, 0], '#8d2a35', [0, 0, 0], 12),
      hand: paw(0.1, K, '#15151a', 4),
      foot: footPaw(0.34, 0.23, K, '#0f0f13'),
      shorts: waist(
        [
          [0.41, 0.4],
          [0.462, 0.3],
          [0.478, 0.14],
          [0.45, -0.04],
          [0.3, -0.17],
          [0.02, -0.21],
        ],
        0.97,
        0.04,
      ),
      pattern: shortsTex('#ff8f2d', ['#7ccf55', '#ffcb52'], '#3f9b4c', 9),
      hip: 0.54,
      neck: [0.04, 0.95, 0],
      head0: [0.03, 0.18, 0],
      shoulder: [0.02, 0.72, 0.33],
      hipZ: 0.22,
      mouthAt: [0.245, -0.165, 0],
      mouthR: [0.085, 0.07, 0.085],
      arm: { r: [0.125, 0.13, 0.115, 0.1, 0.09], flat: 1, color: K, tip: K },
      leg: { r: [0.17, 0.165, 0.145, 0.125, 0.115], color: K },
      shortsR: 0.24,
      tail: { from: [-0.4, 0.12, 0], len: 0.1, r: [0.06, 0.075, 0.05], flat: 1, color: W },
      ink: '#1c1a22',
      accent: '#ff8f2d',
    };
  },
  penguin: () => {
    const N = '#34466b',
      W = '#fbfaf4',
      Y = '#ffc93d',
      O = '#f5923a';
    const belly = (x: number, y: number, z: number): string => {
      const w = 0.225 - Math.max(0, y - 0.55) * 0.35;
      return x > 0.02 && Math.abs(z) < w ? (y > 0.74 ? Y : W) : N;
    };
    return {
      torso: organic(
        [0, 0.38, 0],
        [
          { at: [0.02, 0.2, 0], r: [0.27, 0.32, 0.29] },
          { at: [0.0, 0.55, 0], r: [0.23, 0.32, 0.245] },
          { at: [0, 0.8, 0], r: [0.16, 0.16, 0.165] },
        ],
        0.06,
        belly,
      ),
      head: merge([
        organic(
          [0, 0, 0],
          [
            { at: [0, 0.03, 0], r: [0.2, 0.19, 0.195] },
            { at: [0, -0.12, 0], r: [0.17, 0.14, 0.17] },
          ],
          0.04,
          (x, y, z) => (Math.abs(z) > 0.1 && x > -0.09 && x < 0.1 && y < 0.03 ? Y : x > 0.05 && y < -0.05 ? W : N),
        ),
        blob([0.15, 0.032, 0.05], [0.26, 0.015, 0], '#2a2630', [0, 0, -0.1], 12),
        blob([0.09, 0.02, 0.052], [0.23, -0.004, 0], O, [0, 0, -0.1], 10),
      ]),
      eyes: eyesOpen(0.147, 0.075, 0.112, 0.037),
      shut: eyesShut(0.15, 0.075, 0.115, 0.03),
      ...face(0.15, 0.138, 0.108, 0.046, '#ffc93d'),
      mouth: blob([1, 0.55, 0.6], [0, 0, 0], O, [0, 0, -0.35], 10),
      hand: null,
      foot: webFoot(0.28, 0.24, O),
      shorts: waist(
        [
          [0.275, 0.3],
          [0.31, 0.22],
          [0.322, 0.08],
          [0.3, -0.06],
          [0.2, -0.15],
          [0.02, -0.18],
        ],
        0.96,
        0.01,
      ),
      pattern: shortsTex('#52b9e6', ['#ff7fa8', '#ffb3cb'], '#2f8fb8', 2),
      hip: 0.31,
      neck: [0.02, 0.86, 0],
      head0: [0.02, 0.12, 0],
      shoulder: [0.0, 0.66, 0.2],
      hipZ: 0.13,
      mouthAt: [0.215, -0.045, 0],
      mouthR: [0.12, 0.05, 0.075],
      arm: { r: [0.07, 0.1, 0.115, 0.1, 0.075, 0.03], flat: 0.34, color: N, tip: N },
      leg: { r: [0.1, 0.09, 0.07, 0.055, 0.05], color: O },
      shortsR: 0.155,
      tail: { from: [-0.26, 0.05, 0], len: 0.17, r: [0.07, 0.06, 0.02], flat: 0.5, color: N },
      ink: '#171d2e',
      accent: '#52b9e6',
    };
  },
  platypus: () => {
    const F = '#a4683c',
      B = '#ecca9a',
      K = '#6d5b68',
      D = '#74492f';
    return {
      torso: organic(
        [0, 0.34, 0],
        [
          { at: [0.01, 0.18, 0], r: [0.29, 0.29, 0.31] },
          { at: [0, 0.5, 0], r: [0.24, 0.29, 0.26] },
          { at: [0.02, 0.72, 0], r: [0.17, 0.17, 0.18] },
        ],
        0.065,
        (x, y, z) => (x > 0.08 && ((y - 0.36) / 0.36) ** 2 + (z / 0.2) ** 2 < 1 ? B : F),
      ),
      head: merge([
        organic(
          [0, 0, 0],
          [
            { at: [0, 0.03, 0], r: [0.215, 0.2, 0.2] },
            { at: [-0.03, -0.12, 0], r: [0.18, 0.16, 0.18] },
            { at: [0.12, -0.0, 0], r: [0.12, 0.11, 0.13] },
          ],
          0.045,
          () => F,
        ),
        organic(
          [0.34, -0.012, 0],
          [
            { at: [0.24, -0.005, 0], r: [0.12, 0.04, 0.115] },
            { at: [0.41, 0.012, 0], r: [0.13, 0.036, 0.17] },
          ],
          0.025,
          () => K,
          28,
        ),
        ...[-1, 1].map((s) => blob([0.014, 0.01, 0.014], [0.45, 0.05, s * 0.04], '#2a2228', [0, 0, 0], 6)),
      ]),
      eyes: eyesOpen(0.115, 0.115, 0.142, 0.038),
      shut: eyesShut(0.12, 0.115, 0.145, 0.03),
      ...face(0.125, 0.178, 0.135, 0.047),
      mouth: blob([1, 0.7, 1], [0, 0, 0], '#d9606e', [0, 0, -0.25], 12),
      hand: paw(0.075, K, '#2a2228', 4),
      foot: webFoot(0.32, 0.27, D),
      shorts: waist(
        [
          [0.285, 0.3],
          [0.33, 0.22],
          [0.345, 0.09],
          [0.32, -0.05],
          [0.21, -0.15],
          [0.02, -0.18],
        ],
        0.96,
        0.0,
      ),
      pattern: shortsTex('#ffe14d', ['#39a9dc', '#6cc7ea'], '#58b368', 7),
      hip: 0.4,
      neck: [0.03, 0.78, 0],
      head0: [0.02, 0.13, 0],
      shoulder: [0.02, 0.58, 0.21],
      hipZ: 0.15,
      mouthAt: [0.31, -0.06, 0],
      mouthR: [0.16, 0.05, 0.11],
      arm: { r: [0.075, 0.08, 0.072, 0.062, 0.055], flat: 1, color: F, tip: K },
      leg: { r: [0.11, 0.105, 0.085, 0.07, 0.065], color: F },
      shortsR: 0.17,
      tail: { from: [-0.24, 0.06, 0], len: 0.62, r: [0.07, 0.11, 0.16, 0.175, 0.15, 0.06], flat: 0.32, color: D },
      ink: '#33200f',
      accent: '#ffd21f',
    };
  },
};
// ---------------------------------------------------------------- wardrobe
export const STYLES = ['Classic', 'Shades', 'Straw hat', 'Headband', 'Flower crown', 'Santa hat', 'Champion', 'Captain', 'Superstar'];
const CUTS: ([string, string[], string] | null)[] = [
  null,
  ['#26263a', ['#ff5f9a', '#ff8fb8'], '#5a5a86'],
  ['#fdf6e6', ['#3b9fe0', '#7cc4f0'], '#58b368'],
  ['#24427f', ['#ffffff', '#d4e4ff'], '#5f86cc'],
  ['#a67ae0', ['#ffe14d', '#fff0a0'], '#6fce7c'],
  ['#d8293c', ['#ffffff', '#f4fff4'], '#2f9b52'],
  ['#1b1b28', ['#ffcf33', '#ffe58a'], '#a8842a'],
  ['#1f2c55', ['#ffffff', '#ffcb2e'], '#8fb3ff'],
  ['#ffc21f', ['#ffffff', '#fff3b0'], '#e0891a'],
];
const HEAD: Record<CharId, { eye: [number, number, number, number]; top: [number, number, number]; band: number }> = {
  capybara: { eye: [0.115, 0.125, 0.168, 0.041], top: [-0.05, 0.24, 0.15], band: 0.19 },
  panda: { eye: [0.276, 0.055, 0.118, 0.04], top: [-0.02, 0.27, 0.19], band: 0.165 },
  penguin: { eye: [0.147, 0.075, 0.112, 0.037], top: [-0.01, 0.205, 0.14], band: 0.14 },
  platypus: { eye: [0.115, 0.115, 0.142, 0.038], top: [-0.01, 0.215, 0.15], band: 0.165 },
};
const cuts = new Map<string, THREE.Texture>();
export function shortsFor(id: CharId, style: number): THREE.Texture {
  const c = CUTS[style];
  if (!c) return lookOf(id).pattern;
  const k = '' + style;
  let t = cuts.get(k);
  if (!t) {
    t = shortsTex(c[0], c[1], c[2], 20 + style);
    cuts.set(k, t);
  }
  return t;
}
/** A strip that hugs the head at height y, dipping at the front by tilt. */
function strip(
  f: (x: number, y: number, z: number) => number,
  y: number,
  h: number,
  out: number,
  tilt: number,
  color: string,
): THREE.BufferGeometry {
  const n = 30,
    g = new THREE.PlaneGeometry(1, 1, n, 2),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = (-(i % (n + 1)) / n) * Math.PI * 2,
      row = (i / (n + 1)) | 0,
      yy = y + tilt * Math.cos(a) + h * (0.5 - row / 2),
      r = reachTo(f, 0, yy, a) + out * (row === 1 ? 1.35 : 0.8);
    p.setXYZ(i, Math.cos(a) * r, yy, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return paint(g, color);
}
/** A knitted scarf in the team colour, for the court in the snow. */
export function scarfFor(id: CharId, team: 0 | 1): THREE.BufferGeometry {
  const L = lookOf(id),
    f = L.torso.userData.sdf as (x: number, y: number, z: number) => number,
    A = team ? '#ff7a2f' : '#2f7bff',
    B = '#ffffff',
    y = SCARF[id],
    r = reachTo(f, 0, y, 0.55) + 0.07,
    x = Math.cos(0.55) * r,
    z = Math.sin(0.55) * r,
    g = [
      strip(f, y, 0.13, 0.085, 0.012, A),
      strip(f, y + 0.035, 0.028, 0.095, 0.012, B),
      strip(f, y - 0.035, 0.028, 0.095, 0.012, B),
      blob([0.065, 0.085, 0.08], [x, y, z], A, [0, 0, 0], 10),
    ];
  for (let k = 0; k < 5; k++)
    g.push(blob([0.036, 0.042, 0.066], [x + 0.016 - k * 0.003, y - 0.09 - k * 0.055, z + 0.012 * k], k % 2 ? B : A, [0, 0.4, 0.05], 8));
  return merge(g);
}
const SCARF: Record<CharId, number> = { capybara: 0.79, panda: 0.86, penguin: 0.79, platypus: 0.72 };
export function hatFor(id: CharId, style: number): THREE.BufferGeometry | null {
  const {
      eye: [ex, ey, ez, er],
      top: [tx, ty, tr],
      band,
    } = HEAD[id],
    f = lookOf(id).head.userData.sdf as (x: number, y: number, z: number) => number;
  if (style === 1 || style === 8) {
    const frame = style === 8 ? '#ffc21f' : '#ff4d7a',
      g: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const a = Math.atan2(ez, ex * (id === 'capybara' ? 0.75 : 1.6)),
        nx = Math.cos(a),
        nz = Math.sin(a) * s,
        put = (r: P3, c: string, o: number, dy = 0): THREE.BufferGeometry =>
          blob(r, [ex + nx * o, ey + dy, s * ez + nz * o], c, [0, -Math.atan2(nz, nx), 0], 14);
      g.push(
        put([er * 0.5, er * 1.5, er * 2.3], frame, er * 0.6, -er * 0.1),
        put([er * 0.55, er * 1.24, er * 2.02], '#12131d', er * 0.8, -er * 0.12),
        put([er * 0.5, er * 0.16, er * 1.35], '#5a6bb8', er * 0.96, er * 0.42),
      );
    }
    g.push(strip(f, ey + er * 0.75, 0.024, 0.012, 0, frame));
    return merge(g);
  }
  if (style === 2) {
    const C = '#f0cf86',
      D = '#d9b064';
    return merge([
      place(new THREE.CylinderGeometry(tr * 2.05, tr * 2.2, 0.022, 26), C, [tx, ty - 0.045, 0], [0, 0, 0.09]),
      place(new THREE.CylinderGeometry(tr * 0.86, tr * 1.08, 0.15, 22), C, [tx - 0.005, ty + 0.03, 0], [0, 0, 0.09]),
      blob([tr * 0.86, 0.045, tr * 0.86], [tx - 0.012, ty + 0.105, 0], D, [0, 0, 0.09]),
      place(new THREE.CylinderGeometry(tr * 1.06, tr * 1.1, 0.05, 22), '#ff5a6a', [tx, ty - 0.012, 0], [0, 0, 0.09]),
    ]);
  }
  if (style === 3)
    return merge([
      strip(f, band, 0.06, 0.014, 0.012, '#ffffff'),
      strip(f, band, 0.02, 0.018, 0.012, '#ff3b4e'),
      ...[-1, 1].map((s) =>
        blob([0.09, 0.018, 0.03], [-reachTo(f, 0, band, Math.PI) - 0.06, band - 0.05, s * 0.03], '#ffffff', [0, s * 0.4, 0.7], 8),
      ),
    ]);
  if (style === 4) {
    const g = [strip(f, band + 0.02, 0.028, 0.012, 0.01, '#5fae57')],
      P = ['#ff7fa8', '#ffd23c', '#ffffff', '#b48cff', '#ff9a5a'];
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2 + 0.2,
        y = band + 0.025 + 0.01 * Math.cos(a),
        r = reachTo(f, 0, y, a) + 0.02,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      for (let q = 0; q < 5; q++) {
        const b = (q / 5) * Math.PI * 2;
        g.push(
          blob(
            [0.014, 0.022, 0.022],
            [x - Math.sin(a) * Math.cos(b) * 0.024, y + Math.sin(b) * 0.024, z + Math.cos(a) * Math.cos(b) * 0.024],
            P[k % 5],
            [0, -a, 0],
            6,
          ),
        );
      }
      g.push(blob([0.016, 0.016, 0.016], [x + Math.cos(a) * 0.01, y, z + Math.sin(a) * 0.01], '#fff2a0', [0, 0, 0], 6));
    }
    return merge(g);
  }
  if (style === 5) {
    const R = '#e0263c',
      cv = new THREE.CatmullRomCurve3(
        [
          [tx, ty - 0.06, 0],
          [tx - 0.02, ty + 0.12, 0.01],
          [tx - 0.12, ty + 0.21, 0.03],
          [tx - 0.24, ty + 0.12, 0.06],
        ].map((p) => new THREE.Vector3(...(p as P3))),
      ),
      t = new THREE.TubeGeometry(cv, 14, 1, 14),
      p = t.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = ((i / 15) | 0) / 14,
        c = cv.getPoint(u),
        k = tr * 1.0 * (1 - u * 0.8);
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    t.computeVertexNormals();
    const ring = Array.from({ length: 13 }, (_, k) => {
      const a = (k / 13) * Math.PI * 2;
      return blob([0.05, 0.042, 0.05], [tx + Math.cos(a) * tr * 1.02, ty - 0.05, Math.sin(a) * tr * 1.02], '#fffdf8', [0, 0, 0], 8);
    });
    return merge([paint(t, R), ...ring, blob([0.055, 0.055, 0.055], [tx - 0.25, ty + 0.09, 0.065], '#fffdf8', [0, 0, 0], 10)]);
  }
  if (style === 6) {
    const G = '#ffcb2e',
      g = [place(new THREE.CylinderGeometry(tr * 0.95, tr * 0.86, 0.075, 20, 1, true), G, [tx, ty + 0.01, 0])];
    g[0] = merge([
      g[0],
      (() => {
        const q = new THREE.CylinderGeometry(tr * 0.93, tr * 0.84, 0.075, 20, 1, true);
        q.scale(-1, 1, 1);
        return place(q, '#c8921a', [tx, ty + 0.01, 0]);
      })(),
    ]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      g.push(
        place(new THREE.ConeGeometry(tr * 0.3, 0.1, 8), G, [tx + Math.cos(a) * tr * 0.9, ty + 0.09, Math.sin(a) * tr * 0.9]),
        blob([0.022, 0.022, 0.022], [tx + Math.cos(a) * tr * 0.92, ty + 0.145, Math.sin(a) * tr * 0.92], '#ff4d5e', [0, 0, 0], 7),
      );
    }
    return merge(g);
  }
  if (style === 7)
    return merge([
      place(new THREE.CylinderGeometry(tr, tr * 0.94, 0.065, 22), '#1f2c55', [tx, ty - 0.005, 0]),
      place(new THREE.CylinderGeometry(tr * 1.02, tr * 1.01, 0.014, 22), '#ffcb2e', [tx, ty - 0.022, 0]),
      blob([tr * 1.3, 0.05, tr * 1.3], [tx - 0.012, ty + 0.06, 0], '#ffffff', [0, 0, 0.1], 18),
      blob([tr * 0.6, 0.014, tr * 0.84], [tx + tr * 0.95, ty - 0.035, 0], '#15182a', [0, 0, -0.22], 14),
      blob([0.018, 0.03, 0.03], [tx + tr * 1.0, ty + 0.012, 0], '#ffcb2e', [0, 0, 0], 8),
    ]);
  return null;
}
/** Indoor kit: a numbered jersey fitted to each body, and plain shorts with a side stripe. */
export const KIT = [
  { body: '#2f6fe8', trim: '#ffffff', shorts: '#1c3a80' },
  { body: '#ff7a24', trim: '#23233a', shorts: '#23233a' },
];
const NUM: Record<CharId, number> = { capybara: 1, platypus: 7, penguin: 4, panda: 10 },
  shirts = new Map<string, { geo: THREE.BufferGeometry; tex: THREE.Texture; shorts: THREE.Texture }>();
export function jerseyFor(id: CharId, team: 0 | 1, name: string): { geo: THREE.BufferGeometry; tex: THREE.Texture; shorts: THREE.Texture } {
  const key = id + team + name,
    had = shirts.get(key);
  if (had) return had;
  const L = lookOf(id),
    K = KIT[team],
    f = L.torso.userData.sdf as (x: number, y: number, z: number) => number;
  L.shorts.computeBoundingBox();
  const y0 = L.shorts.boundingBox!.max.y - 0.07,
    y1 = L.neck[1] - 0.03,
    cols = 32,
    rows = 9,
    g = new THREE.PlaneGeometry(1, 1, cols, rows),
    p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv,
    e = 0.004;
  for (let i = 0; i < p.count; i++) {
    const c = i % (cols + 1),
      v = ((i / (cols + 1)) | 0) / rows,
      a = (0.5 - c / cols) * Math.PI * 2,
      y = y1 + (y0 - y1) * v,
      r = reachTo(f, 0.02, y, a) + 0.014 + (v > 0.9 ? 0.016 : 0),
      x = 0.02 + Math.cos(a) * r,
      z = Math.sin(a) * r;
    p.setXYZ(i, x, y, z);
    const nx = f(x + e, y, z) - f(x - e, y, z),
      ny = f(x, y + e, z) - f(x, y - e, z),
      nz = f(x, y, z + e) - f(x, y, z - e),
      l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / l, ny / l, nz / l);
    uv.setXY(i, c / cols, 1 - v);
  }
  const tex = canvasTex(1024, 256, (c) => {
    c.fillStyle = K.body;
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = K.trim;
    c.fillRect(0, 0, 1024, 20);
    c.fillRect(0, 238, 1024, 18);
    for (const x of [256, 768]) {
      c.fillRect(x - 34, 0, 12, 256);
      c.fillRect(x + 22, 0, 12, 256);
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const f0 = '"Lilita One", "Segoe UI Black", sans-serif';
    for (const x of [512, 0, 1024]) {
      const back = x !== 512;
      c.font = `400 ${back ? 128 : 112}px ${f0}`;
      c.fillText('' + NUM[id], x, back ? 158 : 118);
      if (back) {
        c.font = `400 44px ${f0}`;
        c.fillText(name.toUpperCase(), x, 60, 200);
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  const shorts = canvasTex(128, 64, (c) => {
      c.fillStyle = K.shorts;
      c.fillRect(0, 0, 128, 64);
      c.fillStyle = team ? K.body : K.trim;
      for (const x of [26, 90]) c.fillRect(x, 0, 8, 64);
    }),
    out = { geo: paint(g, '#ffffff'), tex, shorts };
  shirts.set(key, out);
  return out;
}
const cache = new Map<CharId, Look>();
export const lookOf = (id: CharId): Look => {
  let l = cache.get(id);
  if (!l) {
    l = mk[id]();
    cache.set(id, l);
  }
  return l;
};
