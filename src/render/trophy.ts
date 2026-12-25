import * as THREE from 'three';
import { toon, ink, paint, blob, place, merge } from './toon.ts';

/** The two cups. Beach Tour: a gold cup with a ball on its lid. Wild Cup: half a coconut on a gold stem. */
function shape(wild: boolean): THREE.BufferGeometry {
  const G = '#ffc928',
    D = '#d99a12',
    turn = (pts: [number, number][], c: string): THREE.BufferGeometry =>
      paint(
        new THREE.LatheGeometry(
          pts.map(([x, y]) => new THREE.Vector2(x, y)),
          26,
        ),
        c,
      );
  const parts = [
    place(new THREE.CylinderGeometry(0.13, 0.15, 0.09, 24), '#33406e', [0, 0.045, 0]),
    place(new THREE.CylinderGeometry(0.133, 0.133, 0.02, 24), G, [0, 0.098, 0]),
    turn(
      [
        [0.1, 0.105],
        [0.05, 0.13],
        [0.03, 0.18],
        [0.05, 0.2],
        [0.03, 0.22],
        [0.05, 0.25],
      ],
      G,
    ),
  ];
  for (const s of [-1, 1])
    parts.push(
      place(
        new THREE.TorusGeometry(0.085, 0.017, 8, 18, Math.PI * 1.15),
        wild ? D : G,
        [0, 0.41, s * 0.185],
        [0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0],
      ),
    );
  if (wild)
    parts.push(
      turn(
        [
          [0.02, 0.24],
          [0.13, 0.28],
          [0.2, 0.36],
          [0.215, 0.46],
          [0.2, 0.52],
        ],
        '#a8703f',
      ),
      turn(
        [
          [0.2, 0.52],
          [0.17, 0.522],
          [0.15, 0.47],
          [0.08, 0.42],
          [0.001, 0.41],
        ],
        '#fffaf0',
      ),
      ...[0, 1, 2].map((k) =>
        blob(
          [0.03, 0.03, 0.012],
          [0.213 * Math.cos(k * 0.36 - 0.36), 0.42 - (k === 1 ? 0.06 : 0), 0.213 * Math.sin(k * 0.36 - 0.36)],
          '#54321c',
          [0, Math.PI / 2 - (k * 0.36 - 0.36), 0],
          8,
        ),
      ),
    );
  else
    parts.push(
      turn(
        [
          [0.03, 0.24],
          [0.12, 0.28],
          [0.17, 0.36],
          [0.185, 0.48],
          [0.2, 0.53],
          [0.186, 0.54],
        ],
        G,
      ),
      turn(
        [
          [0.186, 0.54],
          [0.17, 0.52],
          [0.001, 0.5],
        ],
        D,
      ),
      blob([0.1, 0.1, 0.1], [0, 0.58, 0], '#ffffff', [0, 0, 0], 16),
      blob([0.035, 0.05, 0.05], [0.172, 0.42, 0], '#ff4d5e', [0, 0, 0], 10),
    );
  return merge(parts);
}
export class Trophy {
  root = new THREE.Group();
  private kinds: THREE.Group[];
  constructor() {
    this.kinds = [false, true].map((w) => {
      const g = shape(w),
        k = new THREE.Group(),
        m = new THREE.Mesh(g, toon({ side: THREE.DoubleSide }));
      m.castShadow = true;
      k.add(m, new THREE.Mesh(g, ink('#4a2c08', 1)));
      this.root.add(k);
      return k;
    });
    this.root.visible = false;
  }
  /** Shows cup 1 or 2 (0 hides both) at a spot, turned to face yaw. */
  show(which: number, at?: THREE.Vector3, yaw = 0, tilt = 0): void {
    this.root.visible = which > 0;
    this.kinds.forEach((k, i) => (k.visible = i === which - 1));
    if (at) this.root.position.copy(at);
    this.root.rotation.set(0, yaw, tilt, 'YXZ');
  }
}
