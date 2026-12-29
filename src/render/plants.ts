import * as THREE from 'three';
import type { Rng } from '../core/math.ts';
import { blob, merge, paint, place } from './toon.ts';

const TAU = Math.PI * 2;
/** A thin painted mountain, white from the shoulders up. Its foot is half its height below the middle. */
export function mountain(x: number, w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(w, h, 11, 9, true).toNonIndexed(),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) / h + 0.5,
      a = Math.atan2(p.getZ(i), p.getX(i)),
      k = 1 + 0.2 * Math.sin(a * 5 + x) * (1 - u) + 0.08 * Math.sin(u * 17 + a * 3);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * 0.2 * k);
  }
  g.computeVertexNormals();
  return paint(g, (px, py) => (py / h + 0.5 + 0.12 * Math.sin(px * 0.9 + x) + 0.07 * Math.sin(px * 2.3) > 0.45 ? '#f1f5ff' : '#8b9fd4'));
}
/** A snowy pine. Give it two lists of bulbs and it is dressed for the season. */
export function pine(x: number, z: number, h: number, bulbs: THREE.BufferGeometry[][] | null): THREE.BufferGeometry[] {
  const wood = [place(new THREE.CylinderGeometry(0.14, 0.2, h * 0.24, 8), '#7a4f35', [x, h * 0.1, z])],
    C = ['#ff4d5e', '#ffd23c', '#4fc3ff', '#7ae582', '#ff9a3c'];
  for (let k = 0; k < 4; k++) {
    const u = k / 4,
      R0 = h * (0.3 - u * 0.19),
      H0 = h * 0.36,
      y = h * (0.17 + u * 0.66),
      g = new THREE.ConeGeometry(R0, H0, 14, 4),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i) / H0 + 0.5,
        a = Math.atan2(p.getZ(i), p.getX(i));
      if (v < 0.02) p.setY(i, p.getY(i) + (Math.round((a / TAU) * 14) % 2 ? 0.16 : -0.06) * R0);
    }
    g.computeVertexNormals();
    paint(g, (px, py, pz) =>
      py / H0 + 0.5 + 0.13 * Math.sin(Math.atan2(pz, px) * 5 + k * 2 + x) > 0.4 ? '#f6faff' : k % 2 ? '#2f8a63' : '#277a58',
    );
    g.translate(x, y + H0 / 2, z);
    wood.push(g);
    if (bulbs)
      for (let q = 0; q < 9; q++) {
        const a = (q / 9) * TAU + k,
          v = 0.1 + 0.07 * Math.sin(q * 2.1),
          rr = R0 * (1 - v) + 0.05;
        bulbs[q % 2].push(
          blob([0.085, 0.1, 0.085], [x + Math.cos(a) * rr, y + H0 * v, z + Math.sin(a) * rr], C[(q + k) % 5], [0, 0, 0], 8),
        );
      }
  }
  if (bulbs)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + Math.PI / 2;
      bulbs[0].push(blob([0.26, 0.09, 0.07], [x + Math.cos(a) * 0.16, h * 1.045 + Math.sin(a) * 0.16, z], '#ffe27a', [0, 0, a], 8));
    }
  return wood;
}
/** A palm tree leaning by `bend`: the trunk with its nuts, and the fronds, which want the leaf texture. */
export function palm(
  x: number,
  z: number,
  h: number,
  bend: number,
  sc: number,
  r: Rng,
): { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const tr = new THREE.CatmullRomCurve3(
      [
        [0, 0],
        [0.12, 0.3],
        [0.45, 0.65],
        [1, 1],
      ].map(([b, y]) => new THREE.Vector3(x + bend * b, y * h, z)),
    ),
    tg = new THREE.TubeGeometry(tr, 22, 0.2 * sc, 9),
    p = tg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ring = (i / 10) | 0,
      u = ring / 22,
      cx = tr.getPoint(u),
      k = (1.25 - u * 0.55 + (ring % 2 ? 0.07 : 0)) * (u < 0.06 ? 1.25 : 1);
    p.setXYZ(i, cx.x + (p.getX(i) - cx.x) * k, p.getY(i), cx.z + (p.getZ(i) - cx.z) * k);
  }
  paint(tg, (_x, y) => (Math.floor((y / h) * 22) % 2 ? '#b98d62' : '#a67a52'));
  const top = tr.getPoint(1),
    nuts = [0, 2.1, 4.2].map((a) =>
      blob([0.17, 0.19, 0.17], [top.x + Math.cos(a) * 0.24, top.y - 0.2, top.z + Math.sin(a) * 0.24], '#7a5132', [0, 0, 0], 8),
    ),
    trunk = merge([tg, ...nuts]);
  const fr: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 13; k++) {
    const g = new THREE.PlaneGeometry(1, 1, 9, 2),
      q = g.attributes.position,
      a = (k / 13) * TAU + r.range(-0.2, 0.2),
      l = r.range(2.5, 3.3) * sc,
      up = k % 3 === 0 ? 1.15 : k % 3 === 1 ? 0.65 : 0.2,
      uv = g.attributes.uv,
      cs = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i) - 0.5,
        d = l * u * (1 - 0.18 * u),
        w = v * 1.25 * sc;
      q.setXYZ(
        i,
        top.x + Math.cos(a) * d - Math.sin(a) * w,
        top.y + l * (up * u - (0.55 + up * 0.75) * u * u) - Math.abs(v) * 0.5,
        top.z + Math.sin(a) * d + Math.cos(a) * w,
      );
      const b = 0.62 + 0.38 * Math.min(1, up + 0.25) + u * 0.12;
      cs.set([b, b, b * 0.92], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    fr.push(g);
  }
  return { trunk, leaves: merge(fr) };
}
/** A beach umbrella with a towel beside it. */
export function parasol(x: number, z: number, a: string, b: string): THREE.BufferGeometry[] {
  const cone = new THREE.ConeGeometry(1.5, 0.75, 16, 1, true).toNonIndexed(),
    n = cone.attributes.position.count,
    cs = new Float32Array(n * 3),
    c1 = new THREE.Color(a),
    c2 = new THREE.Color(b);
  for (let i = 0; i < n; i++) {
    const p = cone.attributes.position,
      t = Math.floor(i / 3) * 3,
      cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3,
      cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3,
      c = Math.floor(((Math.atan2(cz, cx) + TAU) / TAU) * 8) % 2 ? c1 : c2;
    cs.set([c.r, c.g, c.b], i * 3);
  }
  cone.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  cone.rotateZ(0.16);
  cone.translate(x, 2.35, z);
  return [
    cone,
    place(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), '#f4f4f4', [x + 0.1, 1.3, z], [0, 0, 0]),
    blob([0.07, 0.09, 0.07], [x - 0.06, 2.78, z], a, [0, 0, 0], 8),
    place(new THREE.BoxGeometry(1.9, 0.03, 0.9), a, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]),
    place(new THREE.BoxGeometry(1.9, 0.034, 0.16), b, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]),
  ];
}
