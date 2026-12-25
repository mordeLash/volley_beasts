import * as THREE from 'three';
import { type V3, clamp, damp, lerp, smooth } from '../core/math.ts';
import { COURT } from '../sim/constants.ts';
import { tUp, type Player } from '../sim/player.ts';
import type { World } from '../sim/world.ts';
import { KIT, hatFor, scarfFor, jerseyFor, lookOf, shortsFor, type Look } from './animals.ts';

export interface Outfit {
  style?: number;
  indoor?: boolean;
  scarf?: boolean;
  team?: 0 | 1;
  name?: string;
}
import { ink, toon } from './toon.ts';

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const RS = 9,
  SEG = 10; // points around a limb, rings along it

/** Soft tubes that bend like rubber hose: arms, legs, trouser legs and tail share one mesh rebuilt each frame. */
class Tubes {
  geo = new THREE.BufferGeometry();
  private n = 0;
  private pos: Float32Array;
  private nor: Float32Array;
  private uv: Float32Array;
  private col: Float32Array;
  private T = V();
  private N = V();
  private B = V();
  private P = V();
  private D = V();
  constructor(count: number, colors: [string, string][]) {
    const v = count * (SEG + 1) * RS;
    this.pos = new Float32Array(v * 3);
    this.nor = new Float32Array(v * 3);
    this.uv = new Float32Array(v * 2);
    this.col = new Float32Array(v * 3);
    const idx: number[] = [],
      a = new THREE.Color(),
      b = new THREE.Color();
    for (let t = 0; t < count; t++)
      for (let i = 0; i <= SEG; i++)
        for (let k = 0; k < RS; k++) {
          const o = t * (SEG + 1) * RS + i * RS + k;
          a.set(colors[t][0]);
          b.set(colors[t][1]);
          const c = i / SEG > 0.86 ? b : a;
          this.col.set([c.r, c.g, c.b], o * 3);
          this.uv.set([(k / (RS - 1)) * 1, (i / SEG) * 0.5 + t * 0.3], o * 2);
          if (i < SEG && k < RS - 1) idx.push(o, o + RS, o + 1, o + 1, o + RS, o + RS + 1);
        }
    for (const [n, arr, s] of [
      ['position', this.pos, 3],
      ['normal', this.nor, 3],
      ['uv', this.uv, 2],
      ['color', this.col, 3],
    ] as [string, Float32Array, number][])
      this.geo.setAttribute(n, new THREE.BufferAttribute(arr, s));
    this.geo.setIndex(idx);
    this.geo.boundingSphere = new THREE.Sphere(V(0, 1, 0), 4);
  }
  begin(): void {
    this.n = 0;
  }
  /** Quadratic curve a-c-b. rad is sampled along the length; flat squashes across the bend plane; u0..u1 draws part of it. */
  add(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, rad: number[], flat = 1, ref = V(0, 0, 1), u1 = 1, open = false): void {
    const { P, T, N, B, D } = this,
      base = this.n++ * (SEG + 1) * RS;
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG,
        t = s * u1,
        m = 1 - t;
      P.set(0, 0, 0)
        .addScaledVector(a, m * m)
        .addScaledVector(c, 2 * m * t)
        .addScaledVector(b, t * t);
      T.set(0, 0, 0).addScaledVector(D.subVectors(c, a), m).addScaledVector(D.subVectors(b, c), t).normalize();
      B.copy(ref).addScaledVector(T, -ref.dot(T));
      if (B.lengthSq() < 1e-4) B.set(1, 0, 0).addScaledVector(T, -T.x);
      B.normalize();
      N.crossVectors(B, T);
      const f = s * (rad.length - 1),
        j = Math.min(rad.length - 2, f | 0);
      let r = lerp(rad[j], rad[j + 1], f - j);
      if (!open && (i === 0 || i === SEG)) r *= 0.05;
      for (let k = 0; k < RS; k++) {
        const q = (k / (RS - 1)) * Math.PI * 2,
          x = Math.cos(q),
          y = Math.sin(q) * flat,
          o = (base + i * RS + k) * 3,
          nx = Math.cos(q) * flat,
          ny = Math.sin(q),
          l = Math.hypot(nx, ny) || 1,
          e = i === SEG && !open ? 1 : 0;
        this.pos[o] = P.x + (B.x * x + N.x * y) * r;
        this.pos[o + 1] = P.y + (B.y * x + N.y * y) * r;
        this.pos[o + 2] = P.z + (B.z * x + N.z * y) * r;
        this.nor[o] = e ? T.x : (B.x * nx + N.x * ny) / l;
        this.nor[o + 1] = e ? T.y : (B.y * nx + N.y * ny) / l;
        this.nor[o + 2] = e ? T.z : (B.z * nx + N.z * ny) / l;
      }
    }
  }
  end(): void {
    for (const k of ['position', 'normal']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Pose {
  y: number;
  pitch: number;
  roll: number;
  twist: number;
  hl: THREE.Vector3;
  hr: THREE.Vector3;
  fl: THREE.Vector3;
  fr: THREE.Vector3;
  hy: number;
  hp: number;
  mouth: number;
  shut: number;
  rate: number;
  hand: number;
  brow?: number;
}

export class Rig {
  root = new THREE.Group();
  look: Look;
  private body = new THREE.Group();
  private head = new THREE.Group();
  private hands: THREE.Object3D[] = [];
  private feet: THREE.Object3D[] = [];
  private limbs: Tubes;
  private legs: Tubes;
  private sleeves: Tubes | null = null;
  private eyes: THREE.Mesh;
  private shut: THREE.Mesh;
  private mouth: THREE.Mesh;
  private fierce: THREE.Mesh;
  private worry: THREE.Mesh;
  mats: THREE.ShaderMaterial[] = [];
  private s = { y: 0, pitch: 0, roll: 0, twist: 0, hy: 0, hp: 0, mouth: 0, squash: 0, sv: 0, tail: 0, tv: 0 };
  private hl = V(0.3, 0.8, -0.2);
  private hr = V(0.3, 0.8, 0.2);
  private fl = V(0, 0, -0.15);
  private fr = V(0, 0, 0.15);
  private phase = 0;
  private t = Math.random() * 9;
  private blink = 2;
  private prevYaw = 0;
  H: number;
  reach: number;
  /** Set on the winner who lifts the trophy. */ cup = false;
  /** Where the two hands meet, in the world. */
  grip(): THREE.Vector3 {
    this.root.updateMatrixWorld();
    return this.root.localToWorld(this.hl.clone().add(this.hr).multiplyScalar(0.5));
  }

  constructor(id: Player['c']['id'], H: number, reach: number, fit: Outfit = {}) {
    this.H = H;
    this.reach = reach;
    const L = (this.look = lookOf(id)),
      m = toon(),
      line = ink(L.ink),
      kit = fit.indoor ? jerseyFor(id, fit.team ?? 0, fit.name ?? '') : null,
      pat = toon({ map: kit ? kit.shorts : shortsFor(id, fit.style ?? 0) }),
      hat = hatFor(id, fit.style ?? 0);
    this.mats = [m, pat];
    pat.side = THREE.DoubleSide; // trouser legs and sleeves are open, so the cloth needs an inside

    const add = (g: THREE.BufferGeometry, to: THREE.Object3D, mat: THREE.Material = m, out = true): THREE.Mesh => {
      const q = new THREE.Mesh(g, mat);
      q.castShadow = out;
      to.add(q);
      if (out) {
        const o = new THREE.Mesh(g, line);
        o.frustumCulled = false;
        q.frustumCulled = false;
        to.add(o);
      }
      return q;
    };
    this.root.add(this.body);
    this.body.add(this.head);
    add(L.torso, this.body);
    add(L.shorts, this.body, pat);
    add(L.head, this.head);
    if (hat) {
      add(hat, this.head);
      this.own.push(hat);
    }
    if (fit.scarf) {
      const s = scarfFor(id, fit.team ?? 0);
      this.own.push(s);
      add(s, this.body);
    }
    if (kit) {
      this.own.push(kit.geo);
      add(kit.geo, this.body, toon({ map: kit.tex }));
      const k = KIT[fit.team ?? 0];
      this.sleeves = new Tubes(2, [
        [k.body, k.trim],
        [k.body, k.trim],
      ]);
      const cloth = toon();
      cloth.side = THREE.DoubleSide;
      this.mats.push(cloth);
      add(this.sleeves.geo, this.root, cloth);
    }
    {
      const p = L.head.getAttribute('position'),
        k = this.skull;
      k.w = k.t = k.d = 0.12;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = Math.abs(p.getZ(i));
        if (Math.abs(x) < 0.14 && Math.abs(y) < 0.08) k.w = Math.max(k.w, z);
        if (Math.abs(x) < 0.12 && z < 0.08) {
          k.t = Math.max(k.t, y);
          k.d = Math.max(k.d, -y);
        }
      }
    }
    this.eyes = add(L.eyes, this.head, m, false);
    this.shut = add(L.shut, this.head, m, false);
    this.mouth = add(L.mouth, this.head, m, false);
    this.mouth.position.set(...L.mouthAt);
    this.fierce = add(L.fierce, this.head, m, false);
    this.worry = add(L.worry, this.head, m, false);
    for (let i = 0; i < 2; i++) {
      const h = new THREE.Group(),
        f = new THREE.Group();
      if (L.hand) add(L.hand, h);
      add(L.foot, f);
      this.root.add(h, f);
      this.hands.push(h);
      this.feet.push(f);
    }
    const tail: [string, string][] = L.tail ? [[L.tail.color, L.tail.color]] : [];
    this.limbs = new Tubes(4 + tail.length, [
      [L.arm.color, L.arm.tip],
      [L.arm.color, L.arm.tip],
      [L.leg.color, L.leg.color],
      [L.leg.color, L.leg.color],
      ...tail,
    ]);
    this.legs = new Tubes(2, [
      ['#ffffff', '#ffffff'],
      ['#ffffff', '#ffffff'],
    ]);
    add(this.limbs.geo, this.root);
    add(this.legs.geo, this.root, pat);
  }

  /** Frees what this one player owned. Body shapes and cloth patterns are shared between matches and stay. */
  dispose(): void {
    this.limbs.geo.dispose();
    this.legs.geo.dispose();
    this.sleeves?.geo.dispose();
    this.own.forEach((g) => g.dispose());
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      m?.dispose();
    });
  }
  private own: THREE.BufferGeometry[] = [];
  /** Works out this frame's pose from what the player is doing, then eases towards it. */
  update(p: Player, w: World, a: number, dt: number): void {
    const L = this.look,
      H = this.H,
      c = p.c,
      x = lerp(p.prev.x, p.p.x, a),
      y = lerp(p.prev.y, p.p.y, a),
      z = lerp(p.prev.z, p.p.z, a);
    this.t += dt;
    const t = this.t;
    this.root.position.set(x, y, z);
    this.root.rotation.y = -p.yaw;
    const cs = Math.cos(p.yaw),
      sn = Math.sin(p.yaw),
      loc = (q: V3): THREE.Vector3 => {
        const dx = q.x - x,
          dz = q.z - z;
        return V(dx * cs + dz * sn, q.y - y, -dx * sn + dz * cs);
      };
    const ball = loc(w.ball.p),
      vx = p.v.x * cs + p.v.z * sn,
      vz = -p.v.x * sn + p.v.z * cs,
      sp = Math.hypot(p.v.x, p.v.z),
      run = clamp(sp / c.speed, 0, 1),
      air = p.state === 'air' || (p.state === 'serve' && p.p.y > 0);
    const q: Pose = {
      y: -0.05 * H * (1 - run * 0.4) + Math.sin(t * 3.1) * 0.012,
      pitch: 0.16 + run * 0.12 * Math.sign(vx + 0.01),
      roll: clamp(vz * 0.02, -0.15, 0.15),
      twist: 0,
      hl: V(0.3 * H * 0.6, 0.5 * H, -0.17 * H),
      hr: V(0.3 * H * 0.6, 0.5 * H, 0.17 * H),
      fl: V(0.02, 0, -L.hipZ * 1.25),
      fr: V(0.02, 0, L.hipZ * 1.25),
      hy: 0,
      hp: 0,
      mouth: 0,
      shut: 0,
      rate: 16,
      hand: 0,
    };
    // Look at the ball
    q.hy = clamp(Math.atan2(ball.z, Math.max(0.05, ball.x + 0.2)), -1.1, 1.1);
    q.hp = clamp(Math.atan2(ball.y - H * 0.85, Math.hypot(ball.x, ball.z) + 0.3), -0.5, 0.95);
    // Feet: a run cycle driven by distance covered, so they do not skate
    if (sp > 0.35 && !air) {
      this.phase += ((sp * dt) / (0.24 + 0.17 * H * 0.6)) * (0.75 + 0.25 * run);
      const st = (0.1 + 0.2 * run) * H * 0.75,
        ux = vx / sp,
        uz = vz / sp;
      for (const [f, h, o] of [
        [q.fl, q.hr, 0],
        [q.fr, q.hl, Math.PI],
      ] as [THREE.Vector3, THREE.Vector3, number][]) {
        const k = this.phase + o,
          s = Math.cos(k) * st;
        f.x += ux * s;
        f.z += uz * s;
        f.y = Math.max(0, Math.sin(k)) * (0.07 + 0.13 * run) * H * 0.6;
        h.x += Math.cos(k) * 0.16 * H * run;
        h.y += Math.cos(k) * 0.07 * H * run;
      }
      q.y += Math.abs(Math.sin(this.phase)) * 0.045 * run;
    }
    const R = this.reach,
      it = p.intent,
      sw = p.swingT,
      ready = w.phase === 'rally' && w.toPlay === p.team && w.chaser[p.team] === p.id;
    if (p.state === 'crouch') {
      q.y = -0.17 * H;
      q.pitch = 0.4;
      q.hl.set(-0.25 * H, 0.42 * H, -0.24 * H);
      q.hr.set(-0.25 * H, 0.42 * H, 0.24 * H);
      q.rate = 40;
    } else if (p.state === 'load') {
      // Winding up a block: sinking lower the longer it is held, hands ready in front of the shoulders.
      const k = Math.min(1, p.st / 0.3);
      q.y = -(0.09 + 0.1 * k) * H;
      q.pitch = 0.16 + 0.1 * k;
      q.hl.set(0.2 * H, 0.66 * H, -0.2 * H);
      q.hr.set(0.2 * H, 0.66 * H, 0.2 * H);
      q.rate = 26;
    } else if (p.state === 'land') {
      q.y = -0.15 * H * (1 - p.st / 0.14);
      q.pitch = 0.3;
      q.rate = 30;
    } else if (air) {
      const up = p.v.y > 0;
      q.fl.set(up ? -0.1 : 0.02, up ? 0.02 : 0.1, -L.hipZ);
      q.fr.set(up ? 0.12 : -0.12, up ? 0.12 : 0.05, L.hipZ);
      q.y = 0.02;
      if (p.joust) {
        // Both palms on the ball, whole body behind it, legs kicking for something to push against.
        const kick = Math.sin(t * 23 + p.id * 2) * 0.07 * H;
        q.hl.set(ball.x - 0.09, ball.y + 0.02, ball.z - 0.1);
        q.hr.set(ball.x - 0.09, ball.y + 0.02, ball.z + 0.1);
        q.pitch = 0.26 + Math.sin(t * 47) * 0.02;
        q.roll = Math.sin(t * 39 + p.id) * 0.03;
        q.rate = 40;
        q.hand = 1;
        q.shut = p.effort < 0.75 ? 1 : 0;
        q.mouth = 0.9;
        q.fl.set(-0.2 * H + kick, 0.2, -L.hipZ);
        q.fr.set(-0.2 * H - kick, 0.1, L.hipZ);
      } else if (it === 'block' || (p.swing === 'block' && sw < 0.4)) {
        const b = p
          .blockShape()
          .plates.map((k) => loc(k.c))
          .sort((m, n) => m.z - n.z);
        q.hl.copy(b[0]);
        q.hr.copy(b[1]);
        if (p.handsDown) {
          q.hl.set(0.1, 0.5 * H, -0.3 * H);
          q.hr.set(0.1, 0.5 * H, 0.3 * H);
        }
        q.pitch = 0.1;
        q.rate = 34;
        q.hand = 1;
      } else {
        q.hl.set(0.32 * H * 0.6, R * 0.94, -0.16 * H);
        q.hr.set(-0.3 * H * 0.7, R * 0.84, 0.3 * H * 0.7);
        q.pitch = -0.2;
        q.twist = 0.5;
        q.rate = 24;
        // Heels kick back while the arm is drawn, then both legs whip through with the swing.
        const hit = ['spike', 'serve', 'roll'].includes(p.swing ?? '') && sw < 0.6,
          k = smooth(Math.min(1, p.st / 0.2)),
          fall = clamp((0.45 - p.p.y) / 0.35, 0, 1) * (up ? 0 : 1);
        if (hit) {
          q.fl.set(0.15 * H, 0.05, -L.hipZ * 1.1);
          q.fr.set(0.09 * H, 0.03, L.hipZ * 1.1);
        } else {
          q.fl.set(-0.17 * H * k, 0.62 * L.hip * k, -L.hipZ);
          q.fr.set(-0.21 * H * k, 0.4 * L.hip * k, L.hipZ);
        }
        if (fall) {
          q.fl.lerp(V(0.03, 0, -L.hipZ * 1.2), fall);
          q.fr.lerp(V(-0.03, 0, L.hipZ * 1.2), fall);
        }
      }
    }
    if (p.state === 'serve') {
      if (!p.serve) {
        q.hl.set(ball.x - 0.04, ball.y - 0.02, ball.z - 0.13);
        q.hr.set(ball.x, ball.y + 0.02 + Math.max(0, Math.sin(t * 2.3)) * 0.12, ball.z + 0.13);
        q.rate = 30;
        q.pitch = 0.05;
        q.hp = -0.15;
        q.hy = 0;
      } else if (!p.serve.done && p.serve.kind !== 'under') {
        const k = smooth(p.serve.t / 0.3);
        q.hl.set(0.3 * H * 0.7, lerp(0.5 * H, R * 0.96, k), -0.1 * H);
        if (!air || p.serve.kind !== 'jump') q.hr.set(-0.28 * H * 0.7, lerp(0.5 * H, R * 0.86, k), 0.26 * H * 0.7);
        q.twist = 0.4;
        q.pitch = -0.08;
      } else if (p.serve.kind === 'under' && !p.serve.done) {
        q.hr.set(-0.3 * H, 0.42 * H, 0.2 * H);
        q.hl.set(0.3 * H, 0.52 * H, -0.05);
      }
      // The hitting hand comes through to meet the ball, which also shows when to press.
      if (p.serve && !p.serve.done && p.serve.t > p.serve.tc - 0.1 && p.serve.t < p.serve.tc + 0.14 && Math.hypot(ball.x, ball.z) < 1.3) {
        const u = p.serve.kind === 'under';
        q.hr.set(ball.x - 0.13, ball.y + (u ? -0.1 : 0.05), ball.z + 0.03);
        q.rate = 46;
        if (u) q.hl.set(0.3 * H, 0.45 * H, -0.2 * H);
        else {
          q.hl.set(0.12 * H, lerp(R * 0.9, 0.6 * H, smooth((p.serve.t - p.serve.tc + 0.1) / 0.1)), -0.22 * H);
          q.twist = -0.15;
          q.pitch = 0.1;
        }
      }
    }
    // Reaching for the ball, then following through
    const near = Math.hypot(ball.x, ball.z) < 1.25;
    if (it === 'bump' && p.state !== 'dive') {
      q.hl.set(0.37 * H * 0.75, 0.46 * H, -0.05);
      q.hr.set(0.37 * H * 0.75, 0.46 * H, 0.05);
      if (near && ball.y < H) {
        q.hl.lerp(V(ball.x, ball.y - 0.18, ball.z - 0.05), 0.5);
        q.hr.lerp(V(ball.x, ball.y - 0.18, ball.z + 0.05), 0.5);
      }
      q.y = -0.12 * H;
      q.pitch = 0.32;
      q.rate = 26;
    } else if (it === 'set' || it === 'jumpset') {
      q.hl.set(0.12 * H, R * 0.93, -0.13);
      q.hr.set(0.12 * H, R * 0.93, 0.13);
      q.pitch = 0;
      q.y = air ? 0 : -0.07 * H;
      q.rate = 28;
      q.hp = 0.9;
    } else if ((it === 'spike' || it === 'roll' || it === 'tip' || it === 'stand') && near && p.it > 0.02) {
      q.hr.copy(ball).add(V(-0.1, it === 'tip' ? -0.06 : 0.05, 0.02));
      q.hl.set(0.1, 0.6 * H, -0.24 * H);
      q.twist = -0.25;
      q.pitch = 0.12;
      q.rate = 42;
      q.hand = 1;
    } else if (it === 'stand') {
      q.hr.set(-0.15 * H, R * 0.92, 0.2 * H);
      q.hl.set(0.2 * H, R * 0.85, -0.15 * H);
    }
    if (sw < 0.36 && p.state !== 'dive' && p.state !== 'stun') {
      const k = smooth(sw / 0.12),
        sws = p.swing;
      if (sws === 'bump' || sws === 'dig') {
        q.hl.set(0.4 * H * 0.75, (0.48 + 0.2 * k) * H, -0.05);
        q.hr.set(0.4 * H * 0.75, (0.48 + 0.2 * k) * H, 0.05);
        q.y = 0.02;
        q.pitch = 0.1;
        q.rate = 30;
      } else if (sws === 'overhand') {
        // Fists together above the forehead, leaning back under the ball.
        q.hl.set(0.16 * H, (0.98 + 0.12 * k) * H, -0.05);
        q.hr.set(0.16 * H, (0.98 + 0.12 * k) * H, 0.05);
        q.y = -0.03 * H;
        q.pitch = -0.16;
        q.rate = 40;
        q.hp = 0.4;
        q.mouth = 0.5;
      } else if (sws === 'set' || sws === 'jumpset') {
        q.hl.set(0.22 * H * 0.8, R * 1.02, -0.17);
        q.hr.set(0.22 * H * 0.8, R * 1.02, 0.17);
        q.y = 0.05;
        q.pitch = -0.04;
        q.rate = 30;
        q.hp = 0.9;
        q.hand = 0.5;
      } else if (sws === 'spike' || sws === 'serve' || sws === 'stand' || sws === 'roll') {
        q.hr.set(lerp(0.32, 0.36, k) * H * 0.9, lerp(R, 0.36 * H, k), lerp(0.1, -0.12, k) * H);
        q.hl.set(-0.12 * H, 0.45 * H, -0.24 * H);
        q.twist = -0.6;
        q.pitch = 0.42;
        q.rate = 34;
        q.mouth = 0.8;
        if (air && sws !== 'serve') {
          const c = clamp((Math.abs(p.p.x) - 0.45) / 0.9, 0, 1);
          q.pitch = lerp(0.04, 0.42, c);
          q.hr.x = lerp(Math.min(q.hr.x, 0.16 * H), q.hr.x, c);
        }
      } else if (sws === 'tip') {
        q.hr.set(0.34 * H * 0.8, R * 0.98, 0.05);
        q.rate = 20;
      }
    }
    if (p.state === 'dive') {
      const k = smooth(p.st / 0.14);
      q.pitch = 1.42 * k;
      q.y = lerp(0, -L.hip * 0.62, k);
      q.hl.set(0.98 * H * 0.8, 0.16, -0.12);
      q.hr.set(0.98 * H * 0.8, 0.16, 0.12);
      if (w.phase === 'rally' && ball.x > 0.3 && Math.hypot(ball.x - 0.7 * H, ball.z) < 0.7 && ball.y < 0.9) {
        const g = V(ball.x - 0.05, Math.max(0.08, ball.y - 0.14), ball.z);
        q.hl.lerp(g, 0.7);
        q.hr.lerp(g, 0.7);
      }
      q.fl.set(-0.62 * H * 0.7, 0.16, -L.hipZ);
      q.fr.set(-0.62 * H * 0.7, 0.24, L.hipZ);
      q.hp = 0.9;
      q.hy = 0;
      q.rate = 40;
      q.mouth = 0.6;
    } else if (p.state === 'getup') {
      const k = 1 - smooth(p.st / 0.3);
      q.pitch = 1.3 * k;
      q.y = -L.hip * 0.55 * k - 0.05;
      q.hl.set(0.5 * H * 0.7, 0.12 + 0.3 * (1 - k), -0.2);
      q.hr.set(0.5 * H * 0.7, 0.12 + 0.3 * (1 - k), 0.2);
      q.fl.x = -0.35 * k;
      q.fr.x = -0.2 * k;
      q.rate = 24;
    } else if (p.state === 'stun') {
      q.pitch = -0.5;
      q.y = -L.hip * 0.6;
      q.hl.set(-0.25 * H, 0.2, -0.3 * H);
      q.hr.set(-0.25 * H, 0.2, 0.3 * H);
      q.fl.set(0.42, 0.08, -L.hipZ * 1.3);
      q.fr.set(0.42, 0.08, L.hipZ * 1.3);
      q.hy = Math.sin(t * 9) * 0.35;
      q.hp = 0.15;
      q.shut = 1;
    }
    // Between rallies
    if ((w.phase === 'point' || w.phase === 'over') && p.state === 'ground' && p.mood && (w.phase === 'over' || w.pt > 0.35)) {
      q.hy = 0;
      q.hp = 0;
      if (p.mood > 0) {
        const k = t * 8.5 + p.id * 1.7,
          j = Math.max(0, Math.sin(k));
        this.root.position.y += j * 0.24;
        q.shut = 1;
        q.mouth = 1;
        q.pitch = -0.06;
        q.y = 0;
        q.fl.y = q.fr.y = j * 0.06;
        q.fl.z *= 1.15;
        q.fr.z *= 1.15;
        const v = p.id % 2;
        q.hl.set(0.1, R * (0.9 + 0.08 * j), -0.3 * H * 0.8);
        q.hr.set(0.1, v ? 0.52 * H : R * (0.9 + 0.08 * j), v ? 0.22 * H : 0.3 * H * 0.8);
        q.roll = Math.sin(k * 0.5) * 0.12;
        q.rate = 18;
        if (this.cup) {
          this.root.position.y -= j * 0.16;
          const up = R * (0.86 + 0.06 * j);
          q.hl.set(0.14, up, -0.15);
          q.hr.set(0.14, up, 0.15);
          q.roll = Math.sin(t * 2.6) * 0.1;
          q.pitch = -0.12;
        }
      } else {
        q.pitch = 0.42;
        q.y = -0.03;
        q.hl.set(0.12, 0.28 * H, -0.17 * H);
        q.hr.set(0.12, 0.28 * H, 0.17 * H);
        q.hp = -0.55;
        q.shut = Math.sin(t * 1.3 + p.id) > 0 ? 1 : 0;
      }
    }
    const mt = w.players[p.id ^ 1],
      dm = Math.hypot(mt.p.x - p.p.x, mt.p.z - p.p.z);
    if (w.phase === 'point' && p.mood > 0 && p.state === 'ground' && w.pt > 0.45 && dm < 1.7) {
      const k = loc({ x: (p.p.x + mt.p.x) / 2, y: (this.reach + mt.c.reach) / 2 - 0.25, z: (p.p.z + mt.p.z) / 2 }),
        on = dm < 1.35 ? 1 : 0;
      q.hl.set(lerp(0.1, k.x, on), lerp(this.reach * 0.9, k.y, on), k.z - 0.12);
      q.hr.set(lerp(0.1, k.x, on), lerp(this.reach * 0.9, k.y, on), k.z + 0.12);
      q.hand = 1;
      q.rate = 24;
      q.roll = 0;
      q.pitch = 0.08;
    }
    if (p.emoteT < (p.emote === 5 ? 1.9 : 1.3) && p.state === 'ground' && w.phase === 'point') {
      const u = p.emoteT,
        b = Math.sin(u * 14);
      q.hy = q.hp = 0;
      q.rate = 22;
      q.roll = 0;
      q.shut = 0;
      q.fl.set(0.02, 0, -L.hipZ * 1.5);
      q.fr.set(0.02, 0, L.hipZ * 1.5);
      this.root.position.y = y;
      if (p.emote === 1) {
        const k = 0.04 * b;
        q.pitch = -0.12;
        q.y = -0.03;
        q.hl.set(0.06, (0.8 + k) * H, -0.33 * H);
        q.hr.set(0.06, (0.8 + k) * H, 0.33 * H);
        q.mouth = 1;
        q.brow = 1;
      } else if (p.emote === 2) {
        const k = Math.sign(Math.sin(u * 9));
        q.shut = 1;
        q.mouth = 0.8;
        q.roll = 0.16 * k;
        q.y = -0.05 + Math.abs(b) * 0.05;
        q.hl.set(0.12, (k > 0 ? 0.95 : 0.45) * H, -0.28 * H);
        q.hr.set(0.12, (k > 0 ? 0.45 : 0.95) * H, 0.28 * H);
        (k > 0 ? q.fl : q.fr).y = 0.14;
      } else if (p.emote === 3) {
        const k = smooth(Math.min(u, 1.3 - u) / 0.25);
        q.pitch = 0.95 * k;
        q.hl.set(0.1, 0.3 * H, -0.16 * H);
        q.hr.set(0.3 * k * H, 0.34 * H, 0.05);
        q.shut = 1;
        q.hp = -0.3 * k;
      } else if (p.emote === 5) {
        // Each animal's own: Capy floats in meditation, Bao drums on the chest, Pip almost flies, Plato moonwalks.
        const k = smooth(clamp(Math.min(u, 1.9 - u) / 0.35, 0, 1)),
          id = p.c.id;
        if (id === 'capybara') {
          this.root.position.y = y + k * (0.42 + 0.05 * Math.sin(u * 5));
          q.shut = 1;
          q.mouth = 0;
          q.y = -0.03;
          q.hl.set(0.2 * H * k + 0.08, 0.36 * H, -0.26 * H);
          q.hr.set(0.2 * H * k + 0.08, 0.36 * H, 0.26 * H);
          q.fl.set(0.16 * k, 0.12 * k, 0.1 * k - 0.06);
          q.fr.set(0.16 * k, 0.12 * k, 0.06 - 0.1 * k);
          q.hp = 0.12;
        } else if (id === 'panda') {
          const s = Math.sin(u * 22);
          q.pitch = -0.22 * k;
          q.mouth = 1;
          q.brow = 1;
          q.hp = 0.35 * k;
          q.hl.set((0.26 + 0.1 * Math.max(0, s)) * H, 0.6 * H, -0.1 * H - 0.1 * Math.max(0, s));
          q.hr.set((0.26 + 0.1 * Math.max(0, -s)) * H, 0.6 * H, 0.1 * H + 0.1 * Math.max(0, -s));
          q.roll = 0.06 * s;
          q.rate = 40;
        } else if (id === 'penguin') {
          const f = Math.sin(u * 34);
          this.root.position.y = y + k * (0.3 + 0.1 * Math.sin(u * 7));
          q.pitch = 0.25 * k;
          q.hp = 0.3;
          q.mouth = 1;
          q.hl.set(-0.02, (0.55 + 0.24 * f) * H, -0.5 * H);
          q.hr.set(-0.02, (0.55 + 0.24 * f) * H, 0.5 * H);
          q.fl.set(-0.08, 0.05 + 0.05 * f, -L.hipZ * 1.2);
          q.fr.set(-0.08, 0.05 - 0.05 * f, L.hipZ * 1.2);
          q.rate = 45;
        } else {
          const g = Math.sin(clamp(u / 1.9, 0, 1) * Math.PI * 2) * 0.5,
            st = Math.sin(u * 10) * 0.16;
          this.root.position.x = x - Math.cos(p.yaw) * g;
          this.root.position.z = z - Math.sin(p.yaw) * g;
          q.pitch = 0.1;
          q.y = -0.05;
          q.fl.set(st, st < 0 ? 0 : 0.03, -L.hipZ * 1.1);
          q.fr.set(-st, st > 0 ? 0 : 0.03, L.hipZ * 1.1);
          q.hl.set(0.14 + st, 0.42 * H, -0.2 * H);
          q.hr.set(0.14, 0.98 * H, 0.12 * H);
          q.shut = 1;
          q.mouth = 0.4;
          q.hp = -0.25;
        }
      } else {
        const k = clamp(u / 0.75, 0, 1);
        this.root.position.y = y + Math.sin(k * Math.PI) * 0.85;
        this.root.rotation.y = -p.yaw + smooth(k) * Math.PI * 4;
        q.hl.set(0.05, R * 0.95, -0.12);
        q.hr.set(0.05, R * 0.95, 0.12);
        q.fl.y = q.fr.y = Math.sin(k * Math.PI) * 0.16;
        q.mouth = 1;
        q.shut = 1;
      }
    }
    this.stance(q, p, w, sp, ready, dt);
    q.brow =
      p.state === 'stun' || p.state === 'dive' || (p.mood < 0 && w.phase !== 'rally')
        ? -1
        : (air && w.phase === 'rally') ||
            p.state === 'crouch' ||
            p.state === 'load' ||
            (w.touches === 2 && ready) ||
            (p.state === 'serve' && p.serve)
          ? 1
          : 0;
    this.apply(q, dt, p, ball);
  }
  /** How a beach player waits: low and wide in defence, hands up at the net, a signal behind the back for the server. */
  private stance(q: Pose, p: Player, w: World, sp: number, ready: boolean, dt: number): void {
    const on = (w.phase === 'rally' || w.phase === 'serve') && p.state === 'ground' && !p.intent && p.swingT > 0.4 && p.emoteT > 1.9,
      H = this.H,
      L = this.look,
      t = this.t;
    const theirs = w.phase === 'serve' ? w.serving !== p.team : w.toPlay !== p.team,
      net = Math.abs(p.p.x) < 1.7,
      still = 1 - clamp((sp - 0.4) / 1.6, 0, 1);
    this.low += ((on ? 1 : 0) - this.low) * damp(7, dt);
    if (!on) return;
    const k = this.low * still,
      sway = Math.sin(t * 4.4 + p.id * 1.9);
    if (w.phase === 'serve' && !theirs) {
      q.y -= 0.12 * L.hip * k;
      q.hr.lerp(V(-0.24 * H, (0.44 + 0.012 * Math.sin(t * 6)) * H, 0.05 * H), k);
      q.fl.z = lerp(q.fl.z, -L.hipZ * 1.5, k);
      q.fr.z = lerp(q.fr.z, L.hipZ * 1.5, k);
      return;
    }
    const deep = theirs ? 1 : ready ? 0.75 : 0.45;
    q.y -= (0.35 + 0.04 * sway) * deep * L.hip * k;
    q.fl.z = lerp(q.fl.z, -L.hipZ * 1.75, k * deep);
    q.fr.z = lerp(q.fr.z, L.hipZ * 1.75, k * deep);
    q.roll += 0.045 * sway * k * deep;
    if (net && theirs && w.phase === 'rally') {
      q.pitch = lerp(q.pitch, 0.08, k);
      q.hl.lerp(V(0.2 * H, 0.86 * H, -0.24 * H), k);
      q.hr.lerp(V(0.2 * H, 0.86 * H, 0.24 * H), k);
    } else {
      q.pitch += 0.22 * k * deep;
      const y = (0.36 + 0.015 * sway) * H;
      q.hl.lerp(V(0.3 * H, y, -0.27 * H), k * deep);
      q.hr.lerp(V(0.3 * H, y, 0.27 * H), k * deep);
    }
    // The split step: a small hop as the other side hits, so the feet are free to go either way.
    const u = (w.time - w.contactT) / 0.24;
    if (w.phase === 'rally' && !net && w.lastTeam !== p.team && u >= 0 && u < 1) {
      const j = Math.sin(u * Math.PI) * k;
      this.root.position.y += 0.11 * j;
      q.y += 0.12 * L.hip * j;
    }
  }
  private low = 0;
  /** Relaxed standing pose for menus. */
  idle(dt: number, mood: number, yaw: number): void {
    this.t += dt;
    const H = this.H,
      t = this.t,
      L = this.look,
      k = Math.max(0, Math.sin(t * 8)) * mood;
    this.root.rotation.y = -yaw;
    this.apply(
      {
        y: Math.sin(t * 2.4) * 0.012 + k * 0.1,
        pitch: 0.02,
        roll: Math.sin(t * 1.2) * 0.03 + mood * Math.sin(t * 4) * 0.1,
        twist: 0,
        hl: mood ? V(0.1, this.reach * 0.92, -0.3 * H * 0.8) : V(0.1, 0.36 * H, -0.24 * H),
        hr: mood ? V(0.1, this.reach * 0.92, 0.3 * H * 0.8) : V(0.13, 0.52 * H + Math.sin(t * 5) * 0.0, 0.2 * H),
        fl: V(0.02, k * 0.08, -L.hipZ * 1.2),
        fr: V(0.02, k * 0.08, L.hipZ * 1.2),
        hy: Math.sin(t * 0.7) * 0.18,
        hp: 0,
        mouth: mood ? 1 : 0.55,
        shut: mood,
        rate: 14,
        hand: 0,
      },
      dt,
      null,
      null,
    );
  }

  /** Bends an arm outwards where it would otherwise cut through the head. */
  private around(a: THREE.Vector3, mid: THREE.Vector3, h: THREE.Vector3, sd: number, r: number, m: THREE.Matrix4): void {
    const c = this.head.position.clone().applyMatrix4(m),
      { w, t, d } = this.skull;
    let push = 0;
    for (const u of [0.3, 0.45, 0.6, 0.75]) {
      const v = 1 - u,
        y = a.y * v * v + mid.y * 2 * u * v + h.y * u * u - c.y,
        k = 1 - (y / (y > 0 ? t : d)) ** 2;
      if (k <= 0) continue;
      const x = a.x * v * v + mid.x * 2 * u * v + h.x * u * u - c.x,
        z = (a.z * v * v + mid.z * 2 * u * v + h.z * u * u - c.z) * sd,
        need = Math.sqrt(Math.max(0, w * w * k - x * x));
      if (need > 0) push = Math.max(push, (need + r * 0.8 - z) / (2 * u * v));
    }
    mid.z += sd * Math.min(push, 0.7);
  }
  private skull = { w: 0.25, t: 0.25, d: 0.2 };

  private apply(q: Pose, dt: number, p: Player | null, ball: THREE.Vector3 | null): void {
    const s = this.s,
      L = this.look,
      k = damp(q.rate, dt),
      ks = damp(13, dt);
    for (const n of ['y', 'pitch', 'roll', 'twist'] as const) s[n] += (q[n] - s[n]) * k;
    s.hy += (q.hy - s.hy) * ks;
    s.hp += (q.hp - s.hp) * ks;
    s.mouth += (q.mouth - s.mouth) * ks;
    // Squash and stretch on a spring, fed by vertical speed changes
    if (p) {
      const tgt =
        p.state === 'crouch' || p.state === 'load' ? -0.13 : p.state === 'land' ? -0.12 : p.state === 'air' && p.v.y > 1.5 ? 0.07 : 0;
      for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        s.sv += ((tgt - s.squash) * 320 - s.sv * 22) * h;
        s.squash += s.sv * h;
      }
    }
    const sq = clamp(s.squash, -0.2, 0.16);
    this.hl.lerp(q.hl, k);
    this.hr.lerp(q.hr, k);
    const kf = damp(Math.max(q.rate, 26), dt);
    this.fl.lerp(q.fl, kf);
    this.fr.lerp(q.fr, kf);
    this.body.position.set(0, L.hip + s.y, 0);
    this.body.rotation.set(s.roll, s.twist * 0.6, -s.pitch, 'YZX');
    this.body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.body.updateMatrix();
    this.head.position.set(L.neck[0] + L.head0[0], L.neck[1] + L.head0[1], 0);
    this.head.rotation.set(0, -s.hy - s.twist * 0.5, s.hp + s.pitch * 0.85, 'YZX');
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.5 + Math.random() * 3.5;
    const shut = q.shut > 0.5 || this.blink < 0;
    this.fierce.visible = q.brow === 1;
    this.worry.visible = q.brow === -1;
    this.eyes.visible = !shut;
    this.shut.visible = shut;
    const mo = 0.12 + s.mouth * 0.88;
    this.mouth.scale.set(L.mouthR[0], L.mouthR[1] * mo, L.mouthR[2]);
    this.mouth.position.y = L.mouthAt[1] - L.mouthR[1] * mo * 0.35;
    const T = this.limbs,
      U = this.legs,
      m = this.body.matrix;
    T.begin();
    U.begin();
    const Q = this.sleeves;
    Q?.begin();
    for (const [i, h] of [this.hl, this.hr].entries()) {
      const sd = i ? 1 : -1,
        a = V(L.shoulder[0], L.shoulder[1], sd * L.shoulder[2]).applyMatrix4(m),
        d = a.distanceTo(h),
        len = this.H * 0.46,
        mid = a.clone().add(h).multiplyScalar(0.5),
        bend = Math.sqrt(Math.max(0, len * len - d * d)) * 0.62;
      const dir = V(-0.55, -0.6, sd * 0.75);
      if (h.y > a.y + 0.1) dir.set(-0.2, 0, sd * 1.1);
      const ax = h.clone().sub(a).normalize();
      dir.addScaledVector(ax, -dir.dot(ax)).normalize();
      mid.addScaledVector(dir, bend + 0.02);
      this.around(a, mid, h, sd, L.arm.r[2], m);
      T.add(a, mid, h, L.arm.r, L.arm.flat, L.arm.flat < 1 ? V(1, 0, 0) : V(0, 0, 1));
      if (Q) {
        const r = L.arm.r[1] * 1.22;
        Q.add(a, mid, h, [r * 1.05, r * 1.08, r * 1.14], L.arm.flat < 1 ? 0.5 : 1, L.arm.flat < 1 ? V(1, 0, 0) : V(0, 0, 1), 0.4, true);
      }
      const hd = this.hands[i];
      hd.position.copy(h);
      const f = h.clone().sub(mid).normalize();
      if (q.hand > 0.4) f.lerp(V(0.25, 1, 0), 0.7).normalize();
      hd.quaternion.setFromUnitVectors(V(1, 0, 0), f);
    }
    for (const [i, f] of [this.fl, this.fr].entries()) {
      const sd = i ? 1 : -1,
        a = V(0, 0.02, sd * L.hipZ).applyMatrix4(m),
        b = V(f.x, f.y + 0.09, f.z),
        d = a.distanceTo(b),
        len = L.hip * 1.06,
        mid = a.clone().add(b).multiplyScalar(0.5);
      {
        const k = Math.sqrt(Math.max(0, len * len - d * d)) * 0.7 + 0.015;
        mid.x += k * Math.cos(s.pitch);
        mid.y = Math.max(0.1, mid.y - k * 0.5 * Math.sin(s.pitch));
      }
      T.add(a, mid, b, L.leg.r, 1);
      U.add(a, mid, b, [L.shortsR * 0.96, L.shortsR, L.shortsR * 1.04], 1, V(0, 0, 1), 0.5, true);
      const g = this.feet[i];
      g.position.copy(f);
      const tilt = clamp(f.y * 2.2, 0, 1.1) + (p?.state === 'dive' ? 1.2 : 0);
      g.rotation.set(0, -sd * 0.22, -tilt, 'YZX');
    }
    if (L.tail) {
      const tl = L.tail,
        yaw = p ? p.yaw : 0;
      let dy = yaw - this.prevYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.prevYaw = yaw;
      const td = Math.min(dt, 1 / 30);
      s.tv += (-s.tail * 90 - s.tv * 8 + clamp(dy / Math.max(dt, 1e-3), -20, 20) * 6 + Math.sin(this.t * 3) * 3) * td;
      s.tail = clamp(s.tail + s.tv * td, -1, 1);
      const a = V(...tl.from).applyMatrix4(m),
        lift = (p ? clamp(-p.v.y * 0.07, -0.25, 0.3) : 0) + 0.05,
        b = a.clone().add(V(-tl.len * 0.95, -tl.len * 0.32 + lift, s.tail * tl.len * 0.7));
      b.y = Math.max(b.y, 0.05 - this.root.position.y * 0);
      T.add(a, a.clone().add(V(-tl.len * 0.55, -tl.len * 0.3, s.tail * 0.1)), b, tl.r, tl.flat);
    }
    T.end();
    U.end();
    Q?.end();
    void ball;
    void COURT;
    void tUp;
  }
}
