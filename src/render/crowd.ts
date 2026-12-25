import * as THREE from 'three';
import type { V3 } from '../core/math.ts';
import { Rng, clamp, damp } from '../core/math.ts';
import { type P3, blob as fine, ink, merge, place, toon } from './toon.ts';

const blob = (r: P3, at: P3, c: string, rot: P3 = [0, 0, 0], seg = 11): THREE.BufferGeometry =>
  fine(r, at, c, rot, Math.max(...r) > 0.15 ? 16 : Math.max(5, seg - 2));

const K = '#241c1a';
const eyes = (x: number, y: number, z: number, r: number): THREE.BufferGeometry[] =>
  [-1, 1].flatMap((s) => [
    blob([r, r * 1.25, r], [x * s, y, z], K, [0, 0, 0], 8),
    blob([r * 0.4, r * 0.4, r * 0.4], [x * s + r * 0.3, y + r * 0.5, z + r * 0.75], '#ffffff', [0, 0, 0], 6),
  ]);
/** Little beach locals. They face +z and stand on y = 0. */
const KINDS: (() => THREE.BufferGeometry)[] = [
  // Duckling
  () =>
    merge([
      blob([0.24, 0.22, 0.26], [0, 0.24, -0.02], '#ffd84a'),
      blob([0.18, 0.17, 0.17], [0, 0.53, 0.03], '#ffe063'),
      blob([0.09, 0.03, 0.09], [0, 0.5, 0.2], '#ff8f3a', [0, 0, 0], 8),
      blob([0.07, 0.13, 0.15], [0.23, 0.26, -0.03], '#f7c531', [0.2, 0, 0.3], 8),
      blob([0.07, 0.13, 0.15], [-0.23, 0.26, -0.03], '#f7c531', [0.2, 0, -0.3], 8),
      blob([0.08, 0.02, 0.1], [0.1, 0.02, 0.1], '#ff8f3a', [0, 0, 0], 8),
      blob([0.08, 0.02, 0.1], [-0.1, 0.02, 0.1], '#ff8f3a', [0, 0, 0], 8),
      ...eyes(0.075, 0.57, 0.18, 0.026),
    ]),
  // Crab, claws in the air
  () =>
    merge([
      blob([0.33, 0.2, 0.24], [0, 0.25, 0], '#f0523f'),
      ...[-1, 1].flatMap((s) => [
        blob([0.05, 0.15, 0.05], [s * 0.36, 0.38, 0.05], '#e0432f', [0, 0, -s * 0.5], 8),
        blob([0.12, 0.15, 0.08], [s * 0.45, 0.6, 0.06], '#ff6a55', [0, 0, -s * 0.2], 10),
        blob([0.045, 0.1, 0.05], [s * 0.38, 0.71, 0.07], '#ff6a55', [0, 0, s * 0.5], 8),
        blob([0.022, 0.09, 0.022], [s * 0.1, 0.46, 0.1], '#e0432f', [0, 0, 0], 6),
        ...[0, 1, 2].map((k) => blob([0.13, 0.03, 0.03], [s * 0.33, 0.1, -0.12 + k * 0.12], '#d63c2a', [0, 0, -s * 0.5], 6)),
      ]),
      ...eyes(0.1, 0.56, 0.12, 0.045),
    ]),
  // Turtle, standing up for a better view
  () =>
    merge([
      blob([0.27, 0.32, 0.2], [0, 0.36, -0.09], '#2f8f5b'),
      blob([0.22, 0.27, 0.15], [0, 0.35, 0.05], '#f1dfa0'),
      blob([0.16, 0.16, 0.17], [0, 0.76, 0.05], '#7ccf6a'),
      ...[-1, 1].flatMap((s) => [
        blob([0.07, 0.15, 0.06], [s * 0.27, 0.45, 0.06], '#7ccf6a', [0, 0, s * 0.8], 8),
        blob([0.09, 0.08, 0.11], [s * 0.13, 0.06, 0.05], '#7ccf6a', [0, 0, 0], 8),
      ]),
      blob([0.05, 0.012, 0.02], [0, 0.7, 0.21], K, [0, 0, 0], 6),
      ...eyes(0.075, 0.81, 0.19, 0.028),
    ]),
  // Seal pup with a party hat
  () =>
    merge([
      blob([0.26, 0.4, 0.24], [0, 0.4, 0], '#b9c8d8'),
      blob([0.18, 0.28, 0.12], [0, 0.34, 0.15], '#e8f0f6'),
      blob([0.21, 0.19, 0.2], [0, 0.82, 0.04], '#c6d3e0'),
      blob([0.11, 0.07, 0.07], [0, 0.76, 0.22], '#eef4f9', [0, 0, 0], 8),
      blob([0.035, 0.026, 0.026], [0, 0.8, 0.285], K, [0, 0, 0], 6),
      ...[-1, 1].map((s) => blob([0.06, 0.18, 0.05], [s * 0.28, 0.42, 0.05], '#a5b6c8', [0, 0, s * 0.55], 8)),
      place(new THREE.ConeGeometry(0.1, 0.24, 10), '#ff5a8a', [0, 1.1, 0.02]),
      blob([0.04, 0.04, 0.04], [0, 1.23, 0.02], '#fff2a8', [0, 0, 0], 6),
      ...eyes(0.09, 0.87, 0.21, 0.032),
    ]),
];

export class Crowd {
  root = new THREE.Group();
  wave = 0;
  joy = 0;
  side = 0;
  private who: { m: THREE.InstancedMesh; o: THREE.InstancedMesh; i: number; x: number; z: number; s: number; ph: number; yaw: number }[] =
    [];
  private t = 0;
  private d = new THREE.Object3D();
  private ref = new THREE.Group();
  private neck = new THREE.Group();
  private wings: THREE.Group[] = [];
  private call = 0;
  private callT = 0;
  constructor() {
    const r = new Rng(31),
      spots: [number, number][] = [];
    for (let k = 0; k < 26; k++) {
      const x = -10.4 + (k / 25) * 20.8 + r.range(-0.2, 0.2);
      if (Math.abs(x) > 0.95) spots.push([x, -6.85 - (k % 2) * 0.75 + r.range(-0.12, 0.12)]);
    }
    const m = toon(),
      line = ink('#3a2318', 0.8),
      per = KINDS.map(() => [] as number[]);
    spots.forEach((_, k) => per[(k * 7 + (k >> 2)) % 4].push(k));
    KINDS.forEach((mk, k) => {
      const g = mk(),
        im = new THREE.InstancedMesh(g, m, per[k].length),
        io = new THREE.InstancedMesh(g, line, per[k].length);
      im.castShadow = true;
      im.frustumCulled = io.frustumCulled = false;
      this.root.add(im, io);
      per[k].forEach((q, i) =>
        this.who.push({ m: im, o: io, i, x: spots[q][0], z: spots[q][1], s: r.range(0.85, 1.12), ph: r.range(0, 6), yaw: 0 }),
      );
    });
    // The referee: a flamingo on a tall chair by the far post
    const add = (g: THREE.BufferGeometry, to: THREE.Object3D): void => {
        const a = new THREE.Mesh(g, m);
        a.castShadow = true;
        to.add(a, new THREE.Mesh(g, line));
      },
      W = '#fdfdfb',
      P = '#ff8fb0',
      D = '#ff6f98';
    const chair: THREE.BufferGeometry[] = [
      place(new THREE.BoxGeometry(0.8, 0.08, 0.62), W, [0, 1.6, 0]),
      place(new THREE.BoxGeometry(0.8, 0.7, 0.07), '#3a8bf0', [0, 1.98, -0.3]),
    ];
    for (const s of [-1, 1]) {
      for (const z of [-0.26, 0.26]) chair.push(place(new THREE.BoxGeometry(0.075, 1.66, 0.075), W, [s * 0.4, 0.8, z], [0, 0, s * 0.06]));
      for (let k = 0; k < 4; k++) chair.push(place(new THREE.BoxGeometry(0.045, 0.045, 0.52), W, [s * 0.42, 0.3 + k * 0.34, 0]));
      chair.push(place(new THREE.BoxGeometry(0.07, 0.06, 0.5), W, [s * 0.4, 1.93, 0]));
    }
    const c = new THREE.Group();
    add(merge(chair), c);
    c.position.set(0, 0, -6.1);
    this.root.add(c);
    c.add(this.ref);
    this.ref.position.set(0, 1.62, 0);
    add(
      merge([
        blob([0.24, 0.25, 0.32], [0, 0.36, -0.02], P),
        blob([0.12, 0.1, 0.2], [0, 0.42, -0.33], D, [0.5, 0, 0]),
        ...[-1, 1].flatMap((s) => [
          blob([0.035, 0.035, 0.22], [s * 0.1, 0.12, 0.2], D, [0, 0, 0], 8),
          blob([0.032, 0.24, 0.032], [s * 0.1, -0.1, 0.4], D, [0, 0, 0], 8),
          blob([0.07, 0.025, 0.1], [s * 0.1, -0.33, 0.45], D, [0, 0, 0], 8),
        ]),
      ]),
      this.ref,
    );
    const curve = new THREE.CatmullRomCurve3(
      [
        [0, 0, 0],
        [0, 0.18, 0.13],
        [0, 0.4, 0.05],
        [0, 0.56, 0.07],
      ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
    );
    add(
      merge([
        place(new THREE.TubeGeometry(curve, 14, 0.062, 8), P),
        blob([0.115, 0.115, 0.135], [0, 0.63, 0.09], P),
        blob([0.05, 0.05, 0.1], [0, 0.6, 0.24], '#fff4ee', [0.3, 0, 0], 8),
        blob([0.045, 0.045, 0.075], [0, 0.545, 0.325], K, [0.8, 0, 0], 8),
        place(new THREE.CylinderGeometry(0.135, 0.15, 0.09, 14), W, [0, 0.74, 0.06]),
        place(new THREE.CylinderGeometry(0.12, 0.12, 0.015, 14, 1, false), '#ff5a6a', [0, 0.715, 0.15], [0.1, 0, 0]),
        ...eyes(0.085, 0.655, 0.165, 0.02),
      ]),
      this.neck,
    );
    this.neck.position.set(0, 0.5, 0.16);
    this.ref.add(this.neck);
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      add(
        merge([
          blob([0.27, 0.05, 0.13], [s * 0.24, 0, 0], D, [0, 0, 0], 10),
          blob([0.13, 0.035, 0.08], [s * 0.47, -0.01, 0], K, [0, 0, 0], 8),
        ]),
        w,
      );
      w.position.set(s * 0.2, 0.47, 0.02);
      this.ref.add(w);
      this.wings.push(w);
    }
  }
  /** Point scored: everyone jumps, and the referee signals the side that won it. */
  cheer(x: number, team: number): void {
    this.joy = Math.max(this.joy, x);
    if (team >= 0) {
      this.call = team === 0 ? -1 : 1;
      this.callT = 1.9;
    }
  }
  update(dt: number, ball: V3, tension: number): void {
    this.t += dt;
    this.wave += ((tension > 0.6 ? 1 : 0) - this.wave) * damp(tension > 0.6 ? 1.2 : 3, dt);
    this.joy = Math.max(0, this.joy - dt * 0.55);
    this.callT -= dt;
    const t = this.t,
      d = this.d,
      up = clamp(this.joy, 0, 1);
    for (const w of this.who) {
      // A long rally sets off a wave that runs along the beach.
      const f = 7 + (w.i % 3),
        wv = Math.max(0, Math.sin(t * 2.6 - w.x * 0.42)) ** 6 * this.wave,
        hop = Math.max(Math.abs(Math.sin(t * f * 0.62 + w.ph)) * 0.42 * up, wv * 0.5) * w.s,
        idle = Math.sin(t * 2 + w.ph) * 0.02 + tension * 0.03 * Math.abs(Math.sin(t * 9 + w.ph));
      w.yaw += (clamp((ball.x - w.x) * 0.12, -0.9, 0.9) - w.yaw) * damp(3, dt);
      d.position.set(w.x, hop, w.z);
      d.rotation.set(0, w.yaw, Math.sin(t * f * 0.62 + w.ph) * 0.16 * up);
      d.scale.set(w.s * (1 - idle * 0.6), w.s * (1 + idle + (hop < 0.06 && up > 0.2 ? -0.1 : 0) + wv * 0.12), w.s);
      d.updateMatrix();
      w.m.setMatrixAt(w.i, d.matrix);
      w.o.setMatrixAt(w.i, d.matrix);
      w.m.instanceMatrix.needsUpdate = w.o.instanceMatrix.needsUpdate = true;
    }
    const n = this.neck,
      dx = ball.x,
      dz = ball.z + 6;
    n.rotation.y += (clamp(Math.atan2(dx, dz), -1.2, 1.2) - n.rotation.y) * damp(9, dt);
    n.rotation.x = clamp((2.4 - ball.y) * 0.06, -0.3, 0.2);
    this.wings.forEach((w, i) => {
      const s = i ? 1 : -1,
        on = this.callT > 0 && this.call === s,
        z = on ? s * 0.12 : -s * 1.15;
      w.rotation.z += (z - w.rotation.z) * damp(12, dt);
    });
  }
}

/** Marks in the sand: footprints, slides and ball dents, recycled oldest first. */
export class Prints {
  mesh: THREE.InstancedMesh;
  private i = 0;
  private d = new THREE.Object3D();
  private n = 260;
  constructor(tex: THREE.Texture) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5 }),
      this.n,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.d.scale.setScalar(0);
    this.d.updateMatrix();
    for (let k = 0; k < this.n; k++) this.mesh.setMatrixAt(k, this.d.matrix);
  }
  add(x: number, z: number, yaw: number, l: number, w: number): void {
    const d = this.d;
    d.position.set(x, 0.016, z);
    d.rotation.set(-Math.PI / 2, 0, -yaw, 'XYZ');
    d.scale.set(l, w, 1);
    d.updateMatrix();
    this.mesh.setMatrixAt(this.i, d.matrix);
    this.i = (this.i + 1) % this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
