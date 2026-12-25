import * as THREE from 'three';
import type { Siege } from '../sim/castles.ts';
import { clamp, damp, smooth } from '../core/math.ts';
import { ink, merge, place, toon, type P3 } from './toon.ts';

/** A castle of unit size: a keep, four towers, battlements and a flag. The flag says what it is worth. */
function castle(sand: string, dark: string, flag: string): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [],
    add = (q: THREE.BufferGeometry, c: string, at: P3, rot?: P3): void => {
      g.push(place(q, c, at, rot));
    };
  add(new THREE.CylinderGeometry(0.98, 1.12, 0.1, 18), dark, [0, 0.05, 0]);
  add(new THREE.CylinderGeometry(0.62, 0.72, 0.46, 14), sand, [0, 0.28, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    add(new THREE.BoxGeometry(0.17, 0.12, 0.17), sand, [Math.cos(a) * 0.52, 0.55, Math.sin(a) * 0.52], [0, -a, 0]);
  }
  add(new THREE.CylinderGeometry(0.29, 0.34, 0.42, 12), sand, [0, 0.66, 0]);
  add(new THREE.CylinderGeometry(0.02, 0.38, 0.26, 12), dark, [0, 0.98, 0]);
  for (let i = 0; i < 4; i++) {
    const a = 0.785 + i * 1.571,
      x = Math.cos(a) * 0.74,
      z = Math.sin(a) * 0.74;
    add(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 10), sand, [x, 0.3, z]);
    add(new THREE.CylinderGeometry(0.02, 0.28, 0.24, 10), dark, [x, 0.66, z]);
  }
  add(new THREE.BoxGeometry(0.22, 0.26, 0.06), '#7a4f2c', [0, 0.2, 0.7]);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), '#7a4f2c', [0, 1.42, 0]);
  const f = new THREE.BufferGeometry();
  f.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 1.78, 0, 0, 1.28, 0, 0.78, 1.53, 0, 0, 1.78, 0, 0.78, 1.53, 0, 0, 1.28, 0]), 3),
  );
  f.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
  f.setAttribute(
    'normal',
    new THREE.BufferAttribute(
      new Float32Array(18).map((_v, i) => [-0.12, 0.3, i < 9 ? 0.95 : -0.95][i % 3]),
      3,
    ),
  );
  add(f, flag, [0, 0, 0]);
  return merge(g);
}
const FLAGS = ['', '#ff5d6c', '#2f7dff', '#ffc21c'];

/** Draws the castles of a Sandcastles game: they rise with a bounce and slump when hit. */
export class Castles {
  root = new THREE.Group();
  private set: { g: THREE.Group; up: number; v: number; flat: number }[] = [];
  private wave = -1;
  private of: Siege | null = null;
  private look = '';
  private geo = new Map<string, THREE.BufferGeometry>();
  private mat = toon({ side: THREE.DoubleSide });
  private line = ink('#6b4524');
  update(s: Siege | null | undefined, snow: boolean, dt: number): void {
    this.root.visible = !!s;
    if (!s) return;
    if (this.of !== s || this.wave !== s.wave || this.look !== '' + snow) {
      this.of = s;
      this.wave = s.wave;
      this.look = '' + snow;
      this.root.clear();
      this.set = s.list.map((c, i) => {
        const k = `${c.worth}${snow}`;
        let q = this.geo.get(k);
        if (!q) this.geo.set(k, (q = castle(snow ? '#f1f8ff' : '#f0c67c', snow ? '#b9d3ee' : '#d39a52', FLAGS[c.worth])));
        const g = new THREE.Group(),
          m = new THREE.Mesh(q, this.mat);
        m.castShadow = true;
        g.add(m, new THREE.Mesh(q, this.line));
        g.position.set(c.x, 0, c.z);
        g.rotation.y = ((i * 0.37) % 0.8) - 0.4;
        this.root.add(g);
        return { g, up: -0.12 * i, v: 0, flat: 0 };
      });
    }
    this.set.forEach((o, i) => {
      const c = s.list[i];
      if (o.up < 0) o.up += dt;
      else {
        o.v += ((1 - o.up) * 210 - o.v * 15) * Math.min(dt, 1 / 40);
        o.up += o.v * Math.min(dt, 1 / 40);
      }
      if (c.down) o.flat += (1 - o.flat) * damp(16, dt);
      const u = Math.max(0.001, o.up),
        k = smooth(clamp(o.flat, 0, 1));
      o.g.scale.set(
        c.r * (1 + 0.3 * k) * Math.min(1, u * 1.5 + 0.2),
        c.h * u * (1 - 0.86 * k),
        c.r * (1 + 0.3 * k) * Math.min(1, u * 1.5 + 0.2),
      );
    });
  }
}
