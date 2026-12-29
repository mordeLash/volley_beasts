import * as THREE from 'three';
import { COURT } from '../sim/constants.ts';
import { Rng } from '../core/math.ts';
import type { Mood } from './stage.ts';
import { blob, canvasTex, ink, merge, paint, place, toon } from './toon.ts';

const TAU = Math.PI * 2;
export const GYM: Mood = {
  sun: [-0.5, 0.82, 0.4],
  light: [1.05, 1.0, 0.93],
  shade: [0.6, 0.53, 0.66],
  rim: [1, 0.96, 0.85],
  shadow: '#4a2618',
  dark: 0.36,
};
/** Pixels per metre on the painted walls. */
const M = 70;
interface Brush {
  c: CanvasRenderingContext2D;
  X: (m: number) => number;
  Y: (m: number) => number;
  box: (x0: number, y0: number, x1: number, y1: number, col: string | CanvasGradient) => void;
}
/** Paints a wall in metres: x from the middle, y from the floor. */
function brush(c: CanvasRenderingContext2D, wide: number, high: number): Brush {
  const X = (m: number): number => (m + wide / 2) * M,
    Y = (m: number): number => (high - m) * M;
  return {
    c,
    X,
    Y,
    box: (x0, y0, x1, y1, col) => {
      c.fillStyle = col;
      c.fillRect(X(x0), Y(y1), (x1 - x0) * M, (y1 - y0) * M);
    },
  };
}
/** A tall window with a bright summer sky behind it. */
function pane({ c, X, Y, box }: Brush, r: Rng, x0: number, x1: number, y0: number, y1: number): void {
  box(x0 - 0.12, y0 - 0.12, x1 + 0.12, y1 + 0.12, '#8d99ab');
  let s = c.createLinearGradient(0, Y(y1), 0, Y(y0));
  s.addColorStop(0, '#5cb8f5');
  s.addColorStop(0.6, '#b9e5ff');
  s.addColorStop(1, '#eafaff');
  box(x0, y0, x1, y1, s);
  c.save();
  c.beginPath();
  c.rect(X(x0), Y(y1), (x1 - x0) * M, (y1 - y0) * M);
  c.clip();
  for (let k = 0; k < 7; k++) {
    const cx = r.range(x0, x1),
      cy = y0 + r.range(0.9, 2.2),
      q = r.range(0.35, 0.8);
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.beginPath();
    c.arc(X(cx), Y(cy), q * M, 0, TAU);
    c.fill();
  }
  for (let k = 0; k < 10; k++) {
    const cx = r.range(x0 - 0.3, x1 + 0.3),
      q = r.range(0.35, 0.75);
    c.fillStyle = ['#4fae5d', '#64c06a', '#3c9a55', '#83d37c'][k % 4];
    c.beginPath();
    c.arc(X(cx), Y(y0 + r.range(-0.1, 0.55)), q * M, 0, TAU);
    c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,.3)';
  for (const o of [0.15, 0.62]) {
    c.beginPath();
    const a = x0 + (x1 - x0) * o;
    c.moveTo(X(a), Y(y0));
    c.lineTo(X(a + 0.45), Y(y0));
    c.lineTo(X(a + 1.25), Y(y1));
    c.lineTo(X(a + 0.8), Y(y1));
    c.fill();
  }
  c.restore();
  const n = Math.round((x1 - x0) / 0.95);
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    box(x - 0.035, y0, x + 0.035, y1, '#eef2f7');
  }
  for (const u of [0, 0.36, 0.7, 1]) {
    const y = y0 + (y1 - y0) * u;
    box(x0, y - 0.035, x1, y + 0.035, '#eef2f7');
  }
}
/**
 * The wall behind either end of the court, 26 m wide. `mid` is where the middle of the court is on it: the wall reaches
 * further past the near sideline than past the far one. Left on the picture is the stage side for the right-hand wall.
 */
function endWall(c: CanvasRenderingContext2D, w: number, h: number, s: number, r: Rng): void {
  const B = brush(c, w / M, h / M),
    { X, Y, box } = B,
    W2 = w / M / 2,
    mid = -2.4 * s;
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#d2c09c');
  g.addColorStop(0.35, '#eadcbe');
  g.addColorStop(1, '#e4d0aa');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  g = c.createLinearGradient(0, Y(2.7), 0, Y(0));
  g.addColorStop(0, '#bd824c');
  g.addColorStop(1, '#9c6236');
  c.fillStyle = g;
  c.fillRect(0, Y(2.7), w, 2.7 * M);
  for (let x = -W2; x < W2; x += 0.5) {
    box(x, 0, x + 0.035, 2.7, 'rgba(94,52,24,.42)');
    box(x + 0.035, 0, x + 0.07, 2.7, 'rgba(255,224,176,.2)');
  }
  box(-W2, 2.7, W2, 2.84, '#8a5530');
  box(-W2, 2.84, W2, 2.9, '#e8b67e');
  box(-W2, 0, W2, 0.2, '#7d4c2b');
  for (const d of [-9.4, -5.6, 5.6, 9.4]) {
    if (Math.abs(mid + d) < W2 - 1.6) pane(B, r, mid + d - 1.45, mid + d + 1.45, 4.5, 7.6);
  }
  for (const d of [-11.4, -7.5, -3.6, 3.6, 7.5, 11.4]) {
    box(mid + d - 0.22, 2.9, mid + d + 0.22, 8.3, '#d8c49b');
    box(mid + d + 0.12, 2.9, mid + d + 0.22, 8.3, '#bda578');
  }
  box(-W2, 8.1, W2, 8.5, '#7f8a9c');
  box(-W2, 8.5, W2, 10.5, '#56606f');
  // Champions' pennants above the hoop
  ['#2f5fd0', '#d0293f', '#ff8f2d', '#1f8a5b', '#7a4fc0'].forEach((col, k) => {
    const x = mid + (k - 2) * 1.28;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(X(x - 0.5), Y(7.7));
    c.lineTo(X(x + 0.5), Y(7.7));
    c.lineTo(X(x + 0.5), Y(6.1));
    c.lineTo(X(x), Y(5.6));
    c.lineTo(X(x - 0.5), Y(6.1));
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.font = `400 ${0.62 * M}px "Lilita One", "Segoe UI Black", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('★', X(x), Y(7.05));
    c.font = `400 ${0.34 * M}px "Lilita One", "Segoe UI Black", sans-serif`;
    c.fillText("'" + (18 + k * 2 - (s > 0 ? 1 : 0)), X(x), Y(6.35));
  });
  // Climbing bars either side, a team-colour stripe, and the changing-room doors
  for (const d of [-7.4, 6.2])
    for (let q = 0; q < 2; q++) {
      const x = mid + d + q * 1.25;
      box(x, 0.2, x + 0.09, 2.62, '#f0cf9a');
      box(x + 1.16, 0.2, x + 1.25, 2.62, '#f0cf9a');
      for (let y = 0.4; y < 2.6; y += 0.24) {
        box(x + 0.05, y - 0.04, x + 1.2, y, 'rgba(70,36,14,.4)');
        box(x + 0.05, y, x + 1.2, y + 0.07, '#ffe2b0');
      }
    }
  box(-W2, 3.5, W2, 3.72, s > 0 ? '#ff8f2d' : '#2f5fd0');
  const door = mid + 10.6 * s < W2 - 1.2 && mid + 10.6 * s > -W2 + 1.2 ? mid + 10.6 * s : mid - 9.6 * s;
  box(door - 1.1, 0, door + 1.1, 2.5, '#5b7f9b');
  box(door - 1, 0, door - 0.03, 2.4, '#7fa6c3');
  box(door + 0.03, 0, door + 1, 2.4, '#7fa6c3');
  for (const d of [-0.52, 0.52]) box(door + d - 0.28, 1.35, door + d + 0.28, 2.1, '#d9f0ff');
}
/** A school gym on a summer afternoon: wooden floor, tall windows, a curtained stage and team banners. */
export class Gym {
  /** The basketball hoops, left and right. */
  private hoops: THREE.Group[] = [];
  /** Puts away the hoop a camera behind the court would look through. */
  clear(camX: number): void {
    this.hoops.forEach((h, i) => {
      h.visible = camX * (i ? 1 : -1) < 11;
    });
  }
  root = new THREE.Group();
  /** Everything lying on or glowing over the floor: left out of its own reflection. */ ground = new THREE.Group();
  private motes: THREE.Points;
  private t = 0;
  private shafts: THREE.Mesh;
  private flags: { m: THREE.Mesh; base: Float32Array }[] = [];
  constructor() {
    const R = this.root,
      r = new Rng(77),
      F = this.ground;
    R.add(F);
    // Floor: planks along the court, polished enough to mirror the windows
    const wood = canvasTex(
      1024,
      512,
      (c, w, h) => {
        const rows = 16,
          H = h / rows,
          cols = ['#e2ab6b', '#dda362', '#e8b578', '#d99c5a', '#e4b071'];
        for (let j = 0; j < rows; j++) {
          const x0 = -r.range(20, 200),
            end = x0 + w;
          let x = x0;
          const seg: [number, number][] = [];
          while (x < end) {
            let l = r.range(170, 330);
            if (end - x - l < 120) l = end - x;
            seg.push([x, l]);
            if (x < 0) seg.push([x + w, l]);
            x += l;
          }
          for (const [x, l] of seg) {
            c.fillStyle = cols[(r.next() * cols.length) | 0];
            c.fillRect(x, j * H, l, H);
            c.strokeStyle = 'rgba(150,92,42,.16)';
            c.lineWidth = 1;
            for (let k = 0; k < 4; k++) {
              const y = j * H + r.range(4, H - 4);
              c.beginPath();
              c.moveTo(x + 4, y);
              c.bezierCurveTo(x + l * 0.3, y + r.range(-4, 4), x + l * 0.6, y + r.range(-4, 4), x + l - 4, y);
              c.stroke();
            }
            c.fillStyle = 'rgba(120,70,30,.42)';
            c.fillRect(x + l - 1.5, j * H, 1.5, H);
          }
          c.fillStyle = 'rgba(120,70,30,.34)';
          c.fillRect(0, j * H, w, 1.4);
          c.fillStyle = 'rgba(255,240,210,.3)';
          c.fillRect(0, j * H + 1.6, w, 1.2);
        }
      },
      [6, 6],
    );
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 26),
      new THREE.MeshBasicMaterial({ map: wood, transparent: true, opacity: 0.86 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 2.3;
    floor.renderOrder = -8;
    F.add(floor);
    const flat = (g: THREE.BufferGeometry, c: string, x: number, z: number, y = 0.012): THREE.BufferGeometry =>
        place(g, c, [x, y, z], [-Math.PI / 2, 0, 0]),
      L = COURT.halfL,
      W = COURT.halfW,
      ln = (w: number, h: number, x: number, z: number, c = '#ffffff', y = 0.012): THREE.BufferGeometry =>
        flat(new THREE.PlaneGeometry(w, h), c, x, z, y);
    const arcs = (x: number, s: number): THREE.BufferGeometry[] => [
      ln(0.05, 7.6, x, 0, '#3aa66a', 0.008),
      ln(5.2, 0.05, x + s * 2.6, 2.2, '#3aa66a', 0.008),
      ln(5.2, 0.05, x + s * 2.6, -2.2, '#3aa66a', 0.008),
      flat(new THREE.RingGeometry(1.75, 1.8, 40), '#3aa66a', x, 0, 0.008),
      flat(new THREE.RingGeometry(6.2, 6.25, 60, 1, s > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), '#e0554a', x + s * 4, 0, 0.007),
    ];
    F.add(
      new THREE.Mesh(
        merge([place(new THREE.PlaneGeometry(L * 2, W * 2), '#f0b271', [0, 0.004, 0], [-Math.PI / 2, 0, 0])]),
        new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false }),
      ),
    );
    F.add(
      new THREE.Mesh(
        merge([
          ln(L * 2 + 0.06, 0.07, 0, W),
          ln(L * 2 + 0.06, 0.07, 0, -W),
          ln(0.07, W * 2, L, 0),
          ln(0.07, W * 2, -L, 0),
          ln(0.06, W * 2, 0, 0),
          ...arcs(-9, -1),
          ...arcs(9, 1),
          ln(40, 0.05, 0, 6.1, '#3f7be0', 0.007),
          ln(40, 0.05, 0, -5.4, '#3f7be0', 0.007),
        ]),
        new THREE.MeshBasicMaterial({ vertexColors: true }),
      ),
    );
    // Back wall, painted in one piece: 38 m wide, 11 m high
    const WW = 38,
      HH = 10.5,
      wall = canvasTex(WW * M, HH * M, (c, w, h) => {
        const B = brush(c, WW, HH),
          { X, Y, box } = B;
        let g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#d8c7a4');
        g.addColorStop(0.35, '#f4e8cd');
        g.addColorStop(1, '#efdcb8');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        // Panelling
        g = c.createLinearGradient(0, Y(2.7), 0, Y(0));
        g.addColorStop(0, '#c98d54');
        g.addColorStop(1, '#a86c3c');
        c.fillStyle = g;
        c.fillRect(0, Y(2.7), w, 2.7 * M);
        for (let x = -19; x < 19; x += 0.5) {
          box(x, 0, x + 0.035, 2.7, 'rgba(94,52,24,.42)');
          box(x + 0.035, 0, x + 0.07, 2.7, 'rgba(255,224,176,.24)');
        }
        box(-19, 2.7, 19, 2.84, '#8a5530');
        box(-19, 2.84, 19, 2.9, '#e8b67e');
        box(-19, 0, 19, 0.2, '#7d4c2b');
        // Windows with a bright summer sky behind them
        for (const [a, b] of [
          [-18.4, -14.6],
          [-13.9, -10.1],
          [-9.4, -6.5],
          [6.5, 9.4],
          [10.1, 13.9],
          [14.6, 18.4],
        ])
          pane(B, r, a, b, 4.3, 7.7);
        // Beams between the windows, and the roof line
        for (const x of [-14.25, -9.75, -5.95, 5.95, 9.75, 14.25]) {
          box(x - 0.24, 2.9, x + 0.24, 8.4, '#e2cfa6');
          box(x + 0.14, 2.9, x + 0.24, 8.4, '#c5ad80');
        }
        box(-19, 8.1, 19, 8.5, '#7f8a9c');
        box(-19, 8.5, 19, 10.5, '#56606f');
        for (let x = -19; x < 19; x += 1.6) {
          c.strokeStyle = '#8f9bad';
          c.lineWidth = 8;
          c.beginPath();
          c.moveTo(X(x), Y(8.5));
          c.lineTo(X(x + 0.8), Y(9.6));
          c.lineTo(X(x + 1.6), Y(8.5));
          c.stroke();
        }
        box(-19, 9.55, 19, 9.75, '#8f9bad');
        // Stage: dark inside, crimson curtain drawn to the sides, a valance and a crest
        box(-5.6, 0, 5.6, 6.7, '#8a5530');
        box(-5.35, 1.15, 5.35, 6.45, '#3a1420');
        box(-5.6, 0, 5.6, 1.15, '#b87a47');
        for (let x = -5.6; x < 5.6; x += 1.12) box(x, 0.12, x + 0.04, 1, '#8a5530');
        box(-5.7, 1.05, 5.7, 1.24, '#e7b57c');
        for (let k = 0; k < 44; k++) {
          const x = -5.35 + (k / 44) * 10.7,
            u = Math.sin(k * 1.9) * 0.5 + 0.5;
          box(x, 1.24, x + 0.2433, 6.45, ['#a81f35', '#c22a40', '#8f1a2e'][Math.floor(u * 2.99)]);
          box(x + 0.19, 1.24, x + 0.2433, 6.45, 'rgba(60,6,20,.42)');
          box(x + 0.02, 1.24, x + 0.06, 6.45, 'rgba(255,150,150,.28)');
        }
        box(-5.35, 1.24, 5.35, 1.42, '#f0c24a');
        for (let k = 0; k < 9; k++) {
          const x = -5.35 + (k / 9) * 10.7,
            ww = 10.7 / 9;
          c.fillStyle = k % 2 ? '#b3233a' : '#c92f46';
          c.beginPath();
          c.moveTo(X(x), Y(6.45));
          c.lineTo(X(x + ww), Y(6.45));
          c.lineTo(X(x + ww), Y(5.75));
          c.quadraticCurveTo(X(x + ww / 2), Y(5.0), X(x), Y(5.75));
          c.fill();
          c.strokeStyle = '#f0c24a';
          c.lineWidth = 9;
          c.beginPath();
          c.moveTo(X(x), Y(5.75));
          c.quadraticCurveTo(X(x + ww / 2), Y(5.0), X(x + ww), Y(5.75));
          c.stroke();
        }
        c.fillStyle = '#f0c24a';
        c.beginPath();
        c.arc(X(0), Y(3.55), 1.02 * M, 0, TAU);
        c.fill();
        c.fillStyle = '#fff4d8';
        c.beginPath();
        c.arc(X(0), Y(3.55), 0.9 * M, 0, TAU);
        c.fill();
        c.fillStyle = '#c22a40';
        c.beginPath();
        c.ellipse(X(0), Y(3.3), 0.4 * M, 0.33 * M, 0, 0, TAU);
        c.fill();
        for (const [dx, dy, q] of [
          [-0.44, 3.68, 0.15],
          [-0.17, 3.93, 0.17],
          [0.17, 3.93, 0.17],
          [0.44, 3.68, 0.15],
        ]) {
          c.beginPath();
          c.ellipse(X(dx), Y(dy), q * M * 0.85, q * M * 1.15, dx * 0.6, 0, TAU);
          c.fill();
        }
        // Clock and doors
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#3a4252';
        c.lineWidth = 9;
        c.beginPath();
        c.arc(X(0), Y(7.35), 0.42 * M, 0, TAU);
        c.fill();
        c.stroke();
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(X(0), Y(7.62));
        c.lineTo(X(0), Y(7.35));
        c.lineTo(X(0.18), Y(7.25));
        c.stroke();
        for (const x of [-16.8, 16.8]) {
          box(x - 1.1, 0, x + 1.1, 2.5, '#5b7f9b');
          box(x - 1, 0, x - 0.03, 2.4, '#7fa6c3');
          box(x + 0.03, 0, x + 1, 2.4, '#7fa6c3');
          for (const d of [-0.52, 0.52]) box(x + d - 0.28, 1.35, x + d + 0.28, 2.1, '#d9f0ff');
        }
      });
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(WW, HH), new THREE.MeshBasicMaterial({ map: wall }));
    wm.position.set(0, HH / 2, -10.4);
    R.add(wm);
    for (const s of [-1, 1]) {
      const q = new THREE.Mesh(
        new THREE.PlaneGeometry(26, HH),
        new THREE.MeshBasicMaterial({ map: canvasTex(26 * M, HH * M, (c, w, h) => endWall(c, w, h, s, new Rng(90 + s))) }),
      );
      q.rotation.y = (-s * Math.PI) / 2;
      q.position.set(s * 19, HH / 2, 2.4);
      R.add(q);
    }
    // The wall behind the camera shows only from inside, for photo mode.
    for (const [h, y, c, z] of [
      [HH, HH / 2, '#dcc79c', 15.2],
      [2.7, 1.35, '#a86f41', 15.18],
    ] as [number, number, string, number][]) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(WW, h), new THREE.MeshBasicMaterial({ color: c }));
      q.rotation.y = Math.PI;
      q.position.set(0, y, z);
      R.add(q);
    }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(40, 27), new THREE.MeshBasicMaterial({ color: '#4d5665' }));
    roof.rotation.x = Math.PI / 2;
    roof.position.set(0, HH - 0.02, 2.6);
    R.add(roof);
    // Balcony with railings on both sides of the stage, hoops, benches and a ball cart
    const g: THREE.BufferGeometry[] = [],
      rail = '#f3f6fa';
    for (const s of [-1, 1]) {
      g.push(
        place(new THREE.BoxGeometry(13.2, 0.2, 1.3), '#c9b184', [s * 12.5, 3.2, -9.75]),
        place(new THREE.BoxGeometry(13.2, 0.07, 0.07), rail, [s * 12.5, 4.25, -9.15]),
        place(new THREE.BoxGeometry(13.2, 0.05, 0.05), rail, [s * 12.5, 3.8, -9.15]),
      );
      for (let k = 0; k <= 22; k++) g.push(place(new THREE.BoxGeometry(0.04, 0.95, 0.04), rail, [s * (6 + k * 0.59), 3.77, -9.15]));
      const hoop = [
        place(new THREE.BoxGeometry(0.1, 1.1, 1.8), '#ffffff', [s * 14.2, 3.5, 0]),
        place(new THREE.BoxGeometry(0.11, 0.5, 0.65), '#ef5a4a', [s * 14.19, 3.35, 0]),
        place(new THREE.BoxGeometry(0.115, 0.42, 0.57), '#ffffff', [s * 14.18, 3.35, 0]),
        place(new THREE.TorusGeometry(0.23, 0.022, 6, 20), '#ff6a2b', [s * 13.86, 3.05, 0], [Math.PI / 2, 0, 0]),
        place(new THREE.CylinderGeometry(0.09, 0.09, 4.8, 8), '#7f8a9c', [s * 16.6, 3.4, 0], [0, 0, s * 1.45]),
      ];
      const hm = new THREE.Mesh(merge(hoop), toon({ side: THREE.DoubleSide }));
      hm.castShadow = true;
      const both = new THREE.Group();
      both.add(hm, new THREE.Mesh(hm.geometry, ink('#6b5138', 0.8)));
      this.hoops.push(both);
      R.add(both);
      g.push(
        place(new THREE.BoxGeometry(2.6, 0.08, 0.42), '#e7b57c', [s * 8.7, 0.45, -7.9]),
        ...[-1, 1].map((q) => place(new THREE.BoxGeometry(0.08, 0.45, 0.36), '#8d99ab', [s * 8.7 + q * 1.1, 0.22, -7.9])),
      );
    }
    const cart = [-11.6, -7.3];
    for (const x of [-0.5, 0.5])
      for (const z of [-0.3, 0.3])
        g.push(place(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), '#8d99ab', [cart[0] + x, 0.55, cart[1] + z]));
    g.push(place(new THREE.BoxGeometry(1.1, 0.42, 0.7), '#2f5fd0', [cart[0], 0.72, cart[1]]));
    for (let k = 0; k < 9; k++)
      g.push(
        blob(
          [0.16, 0.16, 0.16],
          [cart[0] - 0.36 + (k % 3) * 0.36, 1.0 + (k > 5 ? 0.18 : 0), cart[1] - 0.17 + ((k / 3) | (0 % 2)) * 0.17],
          ['#ffd23c', '#fafaff', '#2f5fd0'][k % 3],
          [0, 0, 0],
          10,
        ),
      );
    const pm = new THREE.Mesh(merge(g), toon({ side: THREE.DoubleSide }));
    pm.castShadow = true;
    R.add(pm, new THREE.Mesh(pm.geometry, ink('#6b5138', 0.8)));
    // Banners over the balcony rail; the cloth stirs a little
    const words: [string, string, string][] = [
      ['ONE BALL', '#2f5fd0', '#ffffff'],
      ['ONE SOUL', '#ffffff', '#d0293f'],
      ['FLY HIGH', '#ff8f2d', '#ffffff'],
      ['NEVER DROP', '#1f8a5b', '#ffe27a'],
    ];
    words.forEach(([txt, bg, fg], i) => {
      const w = 3.9,
        h = 1.15,
        tex = canvasTex(512, 151, (c) => {
          c.fillStyle = bg;
          c.fillRect(0, 0, 512, 151);
          c.strokeStyle = fg;
          c.lineWidth = 6;
          c.strokeRect(10, 10, 492, 131);
          c.fillStyle = fg;
          c.font = '400 84px "Lilita One", "Segoe UI Black", sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(txt, 256, 82, 460);
        });
      const geo = new THREE.PlaneGeometry(w, h, 12, 4);
      geo.translate(0, -h / 2, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set([-14.4, -8.6, 8.6, 14.4][i], 4.05, -8.99);
      R.add(m);
      this.flags.push({ m, base: (geo.attributes.position.array as Float32Array).slice() });
    });
    // Window light: soft shafts, and their reflection on the floor
    const shaft = canvasTex(256, 256, (c) => {
      const g2 = c.createLinearGradient(0, 0, 0, 256);
      g2.addColorStop(0, 'rgba(255,248,222,.85)');
      g2.addColorStop(1, 'rgba(255,248,222,0)');
      c.fillStyle = g2;
      for (const x of [6, 92, 178]) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 60, 0);
        c.lineTo(x + 76, 256);
        c.lineTo(x + 6, 256);
        c.fill();
      }
    });
    const am = new THREE.MeshBasicMaterial({
      map: shaft,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    this.shafts = new THREE.Mesh(
      merge(
        [-12, 12].flatMap((x) =>
          [0, 1].map((k) => {
            const q = new THREE.PlaneGeometry(11, 9);
            q.rotateX(-0.55);
            q.translate(x + k * 0.7, 4.2, -6.2 + k * 1.1);
            return q;
          }),
        ),
      ),
      am,
    );
    this.shafts.renderOrder = 6;
    F.add(this.shafts);
    const gloss = canvasTex(1024, 256, (c) => {
      for (const [x, w, col, o] of [
        [60, 190, '255,255,255', 0.5],
        [275, 120, '255,255,255', 0.5],
        [640, 120, '255,255,255', 0.5],
        [785, 190, '255,255,255', 0.5],
        [405, 215, '190,40,60', 0.34],
      ] as [number, number, string, number][]) {
        const g3 = c.createLinearGradient(0, 0, 0, 256);
        g3.addColorStop(0, `rgba(${col},${o})`);
        g3.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g3;
        for (let k = 0; k < 3; k++) c.fillRect(x + k * 5, 0, w - k * 10, 256 - k * 40);
      }
    });
    const gl = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 11),
      new THREE.MeshBasicMaterial({ map: gloss, transparent: true, depthWrite: false, opacity: 0.22 }),
    );
    gl.rotation.x = -Math.PI / 2;
    gl.position.set(0, 0.015, -4.9);
    gl.renderOrder = 1;
    F.add(gl);
    const mp = new Float32Array(120 * 3);
    for (let i = 0; i < 120; i++) mp.set([r.range(-14, 14), r.range(0.4, 7), r.range(-8, 2)], i * 3);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.motes = new THREE.Points(
      mg,
      new THREE.PointsMaterial({ color: '#fff3cf', size: 0.035, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    F.add(this.motes);
    void paint;
  }
  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    this.motes.position.set(Math.sin(t * 0.1) * 0.8, Math.sin(t * 0.17) * 0.4, 0);
    (this.shafts.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.03 * Math.sin(t * 0.6);
    this.flags.forEach(({ m, base }, k) => {
      const p = m.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++)
        p.setZ(i, base[i * 3 + 2] + Math.sin(base[i * 3] * 1.7 + t * 1.6 + k) * 0.05 * Math.min(1, -base[i * 3 + 1]));
      p.needsUpdate = true;
    });
  }
}
