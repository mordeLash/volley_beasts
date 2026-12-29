import * as THREE from 'three';
import { Rng } from '../core/math.ts';
import { mountain, palm, parasol, pine } from './plants.ts';
import { blob, ink, merge, paint, place, toon } from './toon.ts';

/** A little gabled house with its door towards the court (-z) and a window towards the net (-s along x). */
function hut(x: number, z: number, s: number, w: number, h: number, wall: string, trim: string, roof: string): THREE.BufferGeometry[] {
  const d = w * 1.1,
    gable = new THREE.CylinderGeometry(w * 0.72, w * 0.72, d * 1.12, 3).toNonIndexed(),
    out: THREE.BufferGeometry[] = [];
  // A three-sided cylinder on its side is a gable roof; squashed so the eaves hang low.
  gable.rotateX(Math.PI / 2);
  gable.rotateZ(Math.PI);
  gable.scale(1, 0.8, 1);
  gable.computeVertexNormals();
  const p = gable.attributes.position;
  let lo = 9;
  for (let i = 0; i < p.count; i++) lo = Math.min(lo, p.getY(i));
  gable.translate(x, 0.35 + h - lo, z);
  out.push(paint(gable, roof), place(new THREE.BoxGeometry(w, h, d), wall, [x, 0.35 + h / 2, z]));
  for (let k = 0; k < 4; k++)
    out.push(place(new THREE.BoxGeometry(w * 0.125, h * 0.98, d + 0.03), trim, [x + w * (-0.375 + k * 0.25), 0.35 + h / 2, z]));
  for (let k = 0; k < 4; k++)
    out.push(place(new THREE.BoxGeometry(w + 0.03, h * 0.98, d * 0.125), trim, [x, 0.35 + h / 2, z + d * (-0.375 + k * 0.25)]));
  out.push(
    place(new THREE.BoxGeometry(w * 1.12, 0.35, d * 1.12), '#a9794f', [x, 0.175, z]),
    place(new THREE.BoxGeometry(w * 0.4, h * 0.78, 0.08), '#fffaf0', [x, 0.35 + h * 0.39, z - d / 2 - 0.03]),
    place(new THREE.BoxGeometry(w * 0.3, h * 0.7, 0.1), roof, [x, 0.35 + h * 0.36, z - d / 2 - 0.04]),
    place(new THREE.BoxGeometry(0.08, h * 0.4, d * 0.4), '#fffaf0', [x - s * (w / 2 + 0.03), 0.35 + h * 0.58, z]),
    place(new THREE.BoxGeometry(0.1, h * 0.3, d * 0.31), '#7fc4e8', [x - s * (w / 2 + 0.04), 0.35 + h * 0.58, z]),
  );
  return out;
}
/** The same window with a lamp on behind it. */
const lit = (x: number, z: number, s: number, w: number, h: number): THREE.BufferGeometry =>
  place(new THREE.BoxGeometry(0.12, h * 0.3, w * 0.34), '#ffd98a', [x - s * (w / 2 + 0.05), 0.35 + h * 0.58, z]);

const HUTS: [number, number, string, string, string][] = [
  [15.5, 11.6, '#ff8a7a', '#fff3e6', '#d9434f'],
  [20.4, 12.2, '#6fd0d6', '#f4fdff', '#1f8fa6'],
  [25.4, 11.4, '#ffd166', '#fff8e4', '#f08a2c'],
  [30.6, 12.4, '#a7dd8c', '#fbfff2', '#3f9a5c'],
];
/** What a camera behind the court sees past the far end of a warm beach (s: 1 right, -1 left): huts, palms, bushes, a headland and clouds. */
export function warmEnd(
  s: number,
  leaf: THREE.Material,
  far: THREE.Material,
  cloud: THREE.Texture[],
  tinted: THREE.MeshBasicMaterial[],
): { root: THREE.Group; glow: THREE.Object3D } {
  const root = new THREE.Group(),
    r = new Rng(s > 0 ? 41 : 57),
    G = ['#4fb873', '#58c07c', '#3f9d6a', '#6cc96f'];
  // The headland that closes the bay, with a strip of beach at its foot
  const hills: THREE.BufferGeometry[] = [blob([16, 0.6, 62], [s * 100, 0, 26], '#f3e2b5')];
  const slopes = [
    [116, -30, 14, 10, 24],
    [112, 0, 14, 14, 24],
    [108, 34, 16, 19, 26],
    [96, 58, 18, 17, 20],
    [74, 52, 20, 13, 14],
    [48, 50, 18, 9, 11],
  ];
  for (const [x, z, rx, h, rz] of slopes) hills.push(blob([rx, h, rz], [s * x, -1, z], '#3f9d6a', [0, 0, 0], 18));
  // Woods on the slopes that face the court
  for (let i = 0; i < 90; i++) {
    const [x, z, rx, h, rz] = slopes[2 + (i % 4)],
      a = r.range(-2.9, -0.9),
      u = r.range(0.1, 1.35),
      k = r.range(1.5, 3) * (x > 90 ? 1.5 : 1);
    hills.push(
      blob(
        [k * 1.1, k * 0.8, k],
        [s * (x + Math.cos(u) * rx * Math.cos(a) * 0.96), Math.sin(u) * h * 0.96 - 1, z + Math.cos(u) * rz * Math.sin(a) * 0.96],
        G[(r.next() * 4) | 0],
        [0, 0, 0],
        8,
      ),
    );
  }
  for (let i = 0; i < 46; i++) {
    const z = r.range(-42, 60),
      k = r.range(3, 5.5);
    hills.push(
      blob([k, k * 0.8, k], [s * (100 - Math.max(0, z - 34) * 0.7), r.range(0.5, 6) + Math.max(0, z) * 0.05, z], G[i % 4], [0, 0, 0], 8),
    );
  }
  root.add(new THREE.Mesh(merge(hills), far));
  // Bushes along the back of the beach
  const near: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 64; i++) {
    const x = 11 + i * 1.15 + r.range(-0.6, 0.6),
      k = r.range(1, 2) * (1 + x * 0.008);
    near.push(blob([k * 1.25, k * 0.85, k], [s * x, 0.2, 18.5 + r.range(-1, 2.6) + x * 0.06], G[(r.next() * 4) | 0], [0, 0, 0], 9));
  }
  for (const [x, z, a, t, c] of HUTS) near.push(...hut(s * x, z, s, 2.7, 2.2, a, t, c));
  // A boardwalk past the doors
  for (let k = 0; k < 44; k++)
    near.push(place(new THREE.BoxGeometry(0.42, 0.1, 1.5), k % 3 ? '#c99a68' : '#b98755', [s * (13.2 + k * 0.46), 0.05, 9]));
  // The lifeguard's tower, further down the beach
  const T = [s * 36, 5.5];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) near.push(place(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 6), '#f4f4f4', [T[0] + a, 1.3, T[1] + b]));
  near.push(
    place(new THREE.BoxGeometry(2.8, 0.16, 2.8), '#c99a68', [T[0], 2.6, T[1]]),
    place(new THREE.BoxGeometry(1.9, 1.5, 1.9), '#ff6b5e', [T[0], 3.4, T[1]]),
    place(new THREE.BoxGeometry(1.94, 0.35, 1.94), '#ffffff', [T[0], 3.5, T[1]]),
    place(new THREE.ConeGeometry(1.9, 0.9, 4), '#ffffff', [T[0], 4.6, T[1]], [0, Math.PI / 4, 0]),
  );
  near.push(...parasol(s * 13.2, 7.2, '#8f6be0', '#fff6ea'), ...parasol(s * 23, 7, '#ff5f6d', '#fff6ea'));
  for (const [x, c, t] of [
    [12.3, '#ff8a3c', '#ffe9a8'],
    [17.9, '#39c0b0', '#ffffff'],
    [18.5, '#f25c8a', '#ffe0ee'],
  ] as [number, string, string][])
    near.push(blob([0.06, 1.25, 0.3], [s * x, 1.2, 10.3], c), blob([0.066, 1.18, 0.05], [s * x, 1.2, 10.3], t));
  const wood: THREE.BufferGeometry[] = [],
    fronds: THREE.BufferGeometry[] = [];
  for (const [x, z, h, bend, sc] of [
    [18, 14.8, 7.4, -1.2, 1.1],
    [28, 14.6, 8.2, 1, 1.2],
    [35, 13.5, 7, -1, 1.1],
    [43, 11, 8, 1.2, 1.2],
    [52, 15, 7.6, -0.8, 1.2],
    [47, -7.4, 7.6, 1, 1.2],
    [60, 9, 8.4, 0.9, 1.3],
  ]) {
    const p = palm(s * x, z, h, bend * s, sc, r);
    wood.push(p.trunk);
    fronds.push(p.leaves);
  }
  const g = merge([...near, ...wood]);
  root.add(
    new THREE.Mesh(g, toon({ side: THREE.DoubleSide })),
    new THREE.Mesh(merge(wood), ink('#4b3324')),
    new THREE.Mesh(merge(fronds), leaf),
  );
  for (const [k, y, z, w, h] of [
    [0, 13, 26, 52, 32],
    [1, 9, -14, 60, 21],
    [2, 13, -58, 56, 28],
    [1, 10, 66, 62, 22],
  ]) {
    const m = new THREE.MeshBasicMaterial({ map: cloud[k], transparent: true, depthWrite: false }),
      c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    tinted.push(m);
    c.position.set(s * 136, y, z);
    c.rotation.y = (-s * Math.PI) / 2;
    c.renderOrder = -9;
    root.add(c);
  }
  // For the evening: lamps in the huts and a string of bulbs between them
  const bulbs = HUTS.map(([x, z]) => lit(s * x, z, s, 2.7, 2.2));
  for (let k = 0; k <= 30; k++) {
    const u = (k % 10) / 10;
    bulbs.push(
      blob([0.08, 0.1, 0.08], [s * (13 + k * 0.62), 3.5 - 2.2 * u * (1 - u), 9.9], ['#ffe9a8', '#ffd07a', '#ffb0a0'][k % 3], [0, 0, 0], 6),
    );
  }
  const glow = new THREE.Mesh(merge(bulbs), new THREE.MeshBasicMaterial({ vertexColors: true }));
  root.add(glow);
  return { root, glow };
}
/** The same for Frosty Bay: log cabins with a light on, pines, drifts and mountains. */
export function coldEnd(s: number): THREE.Group {
  const root = new THREE.Group(),
    r = new Rng(s > 0 ? 43 : 59),
    W = '#f6faff';
  const hills: THREE.BufferGeometry[] = [blob([20, 1.1, 110], [s * 106, 0, 20], '#e9f1ff')];
  for (const [z, w, h] of [
    [-84, 30, 25],
    [-50, 24, 17],
    [-18, 22, 14],
    [12, 24, 17],
    [42, 28, 24],
    [76, 32, 28],
  ])
    hills.push(
      mountain(z, w, h)
        .rotateY((-s * Math.PI) / 2)
        .translate(s * 120, h / 2 - 1, z),
    );
  for (const [x, w, h] of [
    [84, 26, 17],
    [50, 22, 12],
  ])
    hills.push(
      mountain(x, w, h)
        .rotateY(Math.PI)
        .translate(s * x, h / 2 - 1, 54),
    );
  root.add(new THREE.Mesh(merge(hills), toon({ soft: 0.12, side: THREE.DoubleSide })));
  const wood: THREE.BufferGeometry[] = [],
    bulbs: THREE.BufferGeometry[][] = [[], []],
    glow: THREE.BufferGeometry[] = [];
  for (const [x, z, h, dressed] of [
    [13.4, 14, 5.4, 1],
    [21.8, 15.4, 7, 0],
    [24.6, 13.6, 4.6, 0],
    [32, 14.6, 7.6, 0],
    [36.5, 11.8, 5.6, 0],
    [41, 15.6, 7.4, 0],
    [46, 10.6, 6.4, 0],
    [52, 14, 8, 0],
    [60, 9, 7.4, 0],
    [66, 16, 8.4, 0],
    [38, -7.8, 6.4, 0],
    [48, -8, 7.4, 0],
    [16, 19, 7.6, 0],
    [27, 20, 8.2, 0],
  ])
    wood.push(...pine(s * x, z, h, dressed ? bulbs : null));
  for (const [x, z, w] of [
    [17.6, 11.8, 3.4],
    [28.4, 11.6, 3],
  ]) {
    wood.push(
      ...hut(s * x, z, s, w, 2.1, '#9a6a45', '#865a39', W),
      place(new THREE.BoxGeometry(0.6, 1.5, 0.6), '#8f93a8', [s * x + 0.6, 3.9, z + 0.7]),
    );
    wood.push(place(new THREE.BoxGeometry(0.72, 0.2, 0.72), W, [s * x + 0.6, 4.72, z + 0.7]));
    glow.push(lit(s * x, z, s, w, 2.1));
  }
  for (let i = 0; i < 40; i++) {
    const x = 11 + i * 1.9 + r.range(-1, 1),
      k = r.range(0.9, 2);
    wood.push(blob([k * 1.9, k * 0.42, k], [s * x, 0, 15.5 + r.range(-1, 5) + x * 0.05], r.chance(0.5) ? W : '#e3eeff', [0, 0, 0], 10));
  }
  root.add(
    new THREE.Mesh(merge(wood), toon({ side: THREE.DoubleSide })),
    new THREE.Mesh(merge([...bulbs.flat(), ...glow]), new THREE.MeshBasicMaterial({ vertexColors: true })),
  );
  return root;
}
