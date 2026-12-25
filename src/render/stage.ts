import * as THREE from 'three';
import { COURT } from '../sim/constants.ts';
import { LIGHT, SUN, blob, canvasTex, ink, merge, paint, place, toon } from './toon.ts';

export type VenueId = 'beach' | 'sunset' | 'night' | 'gym' | 'snow';
export const VENUES: { id: VenueId; name: string }[] = [
  { id: 'beach', name: 'Sunny Cove' },
  { id: 'sunset', name: 'Sunset Bay' },
  { id: 'night', name: 'Moonlight' },
  { id: 'gym', name: 'School Gym' },
  { id: 'snow', name: 'Frosty Bay' },
];

/** The net gives where the ball pushes into it and wobbles back. Posts change with the venue. */
export class Net {
  root = new THREE.Group();
  private bump = { y: 0, z: 0, a: 0, v: 0 };
  private moved = false;
  private cloth: { g: THREE.BufferGeometry; base: Float32Array; dy: number }[] = [];
  private sand: THREE.Mesh[];
  private hall: THREE.Mesh[];
  private band: THREE.Mesh;
  private bandG: THREE.Mesh;
  constructor() {
    const N = this.root,
      tex = canvasTex(
        64,
        64,
        (c) => {
          c.strokeStyle = '#2b3350';
          c.lineWidth = 5;
          c.strokeRect(0, 0, 64, 64);
        },
        [COURT.postZ * 2 * 7, 7],
      );
    const net = new THREE.PlaneGeometry(COURT.postZ * 2, COURT.netH - COURT.netBottom, 40, 8);
    net.rotateY(Math.PI / 2);
    net.translate(0, (COURT.netH + COURT.netBottom) / 2, 0);
    this.track(net, 0);
    N.add(new THREE.Mesh(net, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide })));
    const band = (h: number, c: string, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(paint(new THREE.BoxGeometry(0.03, h, COURT.postZ * 2, 1, 1, 40), c), toon());
      m.position.y = y;
      m.castShadow = true;
      this.track(m.geometry, y);
      N.add(m);
      return m;
    };
    band(0.085, '#ffffff', COURT.netH - 0.02);
    this.band = band(0.06, '#2f6fdf', COURT.netBottom);
    this.bandG = band(0.06, '#ffffff', COURT.netBottom);
    const post = (c: string, pad: string, r: number, h: number): THREE.Mesh[] => {
      const g: THREE.BufferGeometry[] = [];
      for (const s of [-1, 1]) {
        g.push(
          place(new THREE.CylinderGeometry(0.07, 0.08, COURT.netH + 0.12, 12), c, [0, (COURT.netH + 0.12) / 2, s * COURT.postZ]),
          place(new THREE.CylinderGeometry(r, r, h, 14), pad, [0, h / 2 + 0.03, s * COURT.postZ]),
          blob([0.1, 0.07, 0.1], [0, COURT.netH + 0.13, s * COURT.postZ], pad),
        );
        for (let k = 0; k < 8; k++)
          g.push(
            place(new THREE.CylinderGeometry(0.018, 0.018, 0.235, 6), k % 2 ? '#ffffff' : '#f0364a', [
              0,
              COURT.netBottom + 0.118 + k * 0.235,
              s * COURT.antennaZ,
            ]),
          );
      }
      const m = merge(g),
        a = new THREE.Mesh(m, toon()),
        b = new THREE.Mesh(m, ink('#3c3440'));
      a.castShadow = true;
      N.add(a, b);
      return [a, b];
    };
    this.sand = post('#e9eef5', '#ffb52e', 0.125, 1.3);
    this.hall = post('#c9d2de', '#2f5fd0', 0.17, 1.9);
    this.style(false);
  }
  private track(g: THREE.BufferGeometry, dy: number): void {
    this.cloth.push({ g, dy, base: (g.attributes.position.array as Float32Array).slice() });
  }
  style(gym: boolean): void {
    for (const m of this.sand) m.visible = !gym;
    for (const m of this.hall) m.visible = gym;
    this.band.visible = !gym;
    this.bandG.visible = gym;
  }
  poke(y: number, z: number, vx: number): void {
    this.bump.y = y;
    this.bump.z = z;
    this.bump.v += vx;
  }
  update(dt: number, ball: { x: number; y: number; z: number }, touching: number): void {
    const b = this.bump;
    if (touching) {
      b.a = touching;
      b.v = 0;
      b.y += (ball.y - b.y) * 0.5;
      b.z += (ball.z - b.z) * 0.5;
    } else {
      b.v += (-190 * b.a - 7 * b.v) * dt;
      b.a += b.v * dt;
    }
    const on = Math.abs(b.a) > 0.002 || Math.abs(b.v) > 0.05;
    if (!on && !this.moved) return;
    this.moved = on;
    for (const { g, base: o, dy } of this.cloth) {
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = o[i * 3 + 1] + dy,
          z = o[i * 3 + 2],
          e =
            Math.exp(-((z - b.z) ** 2) / 0.9 - (y - b.y) ** 2 / 0.35) *
            (y > COURT.netH - 0.1 ? 0.35 : 1) *
            Math.max(0, 1 - Math.abs(z / COURT.postZ) ** 6);
        p.setX(i, o[i * 3] + b.a * e);
      }
      p.needsUpdate = true;
    }
  }
}

export interface Mood {
  sun: [number, number, number];
  light: [number, number, number];
  shade: [number, number, number];
  rim: [number, number, number];
  shadow: string;
  dark: number;
}
/** One light for every venue: sets the cel shading colours and casts shadows onto one transparent sheet. */
export class Lamp {
  root = new THREE.Group();
  private l = new THREE.DirectionalLight('#fff', 1);
  private catcher: THREE.Mesh;
  private m = new THREE.ShadowMaterial({ color: '#3f57a6', opacity: 0.42, depthWrite: false });
  constructor(on: boolean) {
    const l = this.l;
    this.root.add(l, l.target);
    l.shadow.mapSize.set(1536, 1024);
    const c = l.shadow.camera;
    c.left = -13;
    c.right = 13;
    c.top = 9;
    c.bottom = -8;
    c.near = 4;
    c.far = 46;
    l.shadow.radius = 1.5;
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), this.m);
    this.catcher.rotation.x = -Math.PI / 2;
    this.catcher.position.y = 0.02;
    this.catcher.receiveShadow = true;
    this.root.add(this.catcher);
    this.set(on);
  }
  set(on: boolean): void {
    this.l.castShadow = on;
    this.catcher.visible = on;
  }
  mood(m: Mood): void {
    SUN.set(...m.sun).normalize();
    this.l.position.copy(SUN).multiplyScalar(24);
    LIGHT.light.value.setRGB(...m.light);
    LIGHT.shade.value.setRGB(...m.shade);
    LIGHT.rim.value.setRGB(...m.rim);
    this.m.color.set(m.shadow);
    this.m.opacity = m.dark;
  }
}
