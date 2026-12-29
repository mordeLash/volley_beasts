import { Castles } from './castles.ts';
import * as THREE from 'three';
import { replayEye } from '../replaycam.ts';
import type { World, GameEvent } from '../sim/world.ts';
import { COURT, BALL, BALLS, type BallKind } from '../sim/constants.ts';
import { CHARS, CHAR_IDS } from '../sim/characters.ts';
import { CROUCH, tUp, spikeY } from '../sim/player.ts';
import { type Behind, type V3, clamp, damp, lerp, toScreen } from '../core/math.ts';
import { Beach } from './env.ts';
import { GYM, Gym } from './gym.ts';
import { Lamp, Net, type VenueId } from './stage.ts';
import { Fx } from './fx.ts';
import { Crowd, Prints } from './crowd.ts';
import { Rig } from './rig.ts';
import { Trophy } from './trophy.ts';
import { canvasTex, ink, INKS, paint, toon } from './toon.ts';

/** Title shots: where the camera stands and how much it follows the ball. Null is the wide view. */
const SHOTS: ([number, number, number, number] | null)[] = [
  null,
  [-5.4, 1.2, 9.6, 0.6],
  [5.6, 1.6, 9.2, 0.6],
  [-8.6, 2.4, 7.4, 0.45],
  [1.6, 0.8, 9.9, 0.65],
];
/** How far round photo mode may swing: the painted scenery stops behind the players. */
const PHOTO_YAW = 1.55;
/** How tall the picture is, in degrees: a wider lens behind the court keeps the nearest player and a high ball both in view. */
const LENS = 31,
  LENS_BEHIND = 40;
export type CamMode = 'photo' | 'line' | 'replay' | 'match' | 'title' | 'select' | 'win';
export const SLOT_COLORS = ['#ff4d5e', '#2f8bff', '#ffb000', '#1fc77a'];

type Rgb = [number, number, number];
/** Paints a ball from a function of the point on its surface. */
const skin = (f: (x: number, y: number, z: number, lo: number) => Rgb): THREE.CanvasTexture =>
  canvasTex(256, 128, (c, w, h) => {
    const im = c.createImageData(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const la = (0.5 - j / h) * Math.PI,
          lo = (i / w) * Math.PI * 2;
        im.data.set([...f(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo), lo), 255], (j * w + i) * 4);
      }
    c.putImageData(im, 0, 0);
  });

export class View {
  gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(LENS, 16 / 9, 0.5, 400);
  beach = new Beach();
  gym: Gym | null = null;
  net = new Net();
  lamp: Lamp;
  venue: VenueId = 'beach';
  fx = new Fx();
  crowd = new Crowd();
  prints: Prints;
  private foot = 1;
  rigs: Rig[] = [];
  private rigFor: World | null = null;
  ball: THREE.Mesh;
  private ballO: THREE.Mesh;
  private dot: THREE.Mesh;
  private land: THREE.Mesh;
  private cueIn: THREE.Mesh;
  private mark: THREE.Mesh;
  private cueOut: THREE.Mesh;
  private aim: THREE.Mesh;
  private feet: THREE.Mesh[] = [];
  mode: CamMode = 'match';
  shake = 0;
  zoom = 0;
  private grit = 0;
  /** No screen shake, by choice. */ still = false;
  private at = new THREE.Vector3(0, 2.3, 0);
  private pos = new THREE.Vector3(-3.4, 5.2, 17.4);
  private t = 0;
  private stage: Rig[] = [];
  private stageG = new THREE.Group();
  picks: (number | null)[] = [];
  hot: number[] = [0, 0, 0, 0];
  private step: number[] = [0, 0, 0, 0];
  private spinQ = new THREE.Quaternion();
  private squash = 0;
  w = 1280;
  h = 720;

  constructor(canvas: HTMLCanvasElement, opts: { shadows: boolean; scale: number }) {
    this.scene.add(this.forts.root);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(opts.scale);
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    const S = this.scene;
    this.lamp = new Lamp(opts.shadows);
    S.add(this.cup.root, this.beach.root, this.net.root, this.lamp.root, this.fx.root, this.crowd.root);
    this.prints = new Prints(
      canvasTex(64, 64, (c) => {
        const g = c.createRadialGradient(32, 32, 4, 32, 32, 31);
        g.addColorStop(0, 'rgba(150,112,64,.95)');
        g.addColorStop(0.62, 'rgba(176,136,84,.7)');
        g.addColorStop(0.8, 'rgba(255,248,226,.75)');
        g.addColorStop(1, 'rgba(255,248,226,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
      }),
    );
    S.add(this.prints.mesh);
    const tex = canvasTex(256, 128, (c, w, h) => {
      const im = c.createImageData(w, h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const la = (0.5 - j / h) * Math.PI,
            lo = (i / w) * Math.PI * 2,
            x = Math.cos(la) * Math.cos(lo),
            y = Math.sin(la),
            z = Math.cos(la) * Math.sin(lo),
            u = Math.atan2(z, x) * 3 + Math.sin(y * 2.6) * 2.4,
            s = Math.sin(u),
            e = Math.abs(s),
            o = (j * w + i) * 4,
            k =
              e < 0.09
                ? [32, 44, 98]
                : s > 0
                  ? Math.abs(y) > 0.86
                    ? [255, 255, 255]
                    : [255, 207, 38]
                  : Math.sin(u * 0.5) > 0
                    ? [38, 92, 214]
                    : [250, 250, 255];
          im.data.set([...k, 255], o);
        }
      c.putImageData(im, 0, 0);
    });
    this.skins = {
      match: tex,
      beach: skin((_x, y, _z, lo) =>
        Math.abs(y) > 0.93
          ? [255, 255, 255]
          : (
              [
                [255, 93, 108],
                [255, 255, 255],
                [255, 207, 51],
                [255, 255, 255],
                [47, 125, 245],
                [255, 255, 255],
              ] as Rgb[]
            )[Math.floor((lo / 6.2832) * 6) % 6],
      ),
      coconut: skin((x, y, z) => {
        const n = Math.sin(y * 42 + Math.sin(x * 9) * 2 + z * 5) * 0.5 + 0.5;
        if (y > 0.55 && [0, 2.1, 4.2].some((a) => Math.hypot(x - Math.cos(a) * 0.36, z - Math.sin(a) * 0.36) < 0.15)) return [52, 30, 18];
        return [118 + n * 34, 76 + n * 26, 44 + n * 18];
      }),
    };
    const bg = paint(new THREE.SphereGeometry(BALLS.match.r * 1.06, 22, 16), '#ffffff');
    this.ball = new THREE.Mesh(bg, toon({ map: tex }));
    this.ball.castShadow = true;
    this.ballO = new THREE.Mesh(bg, ink('#1d2440', 1.1));
    S.add(this.ball, this.ballO);
    const pole = paint(new THREE.CylinderGeometry(0.035, 0.045, 3.7, 8), '#fffaf0'),
      pm = new THREE.Mesh(pole, toon());
    pm.position.y = 1.85;
    pm.castShadow = true;
    this.flag.position.y = 3.45;
    this.flag.frustumCulled = false;
    const pi = new THREE.Mesh(pole, ink());
    pi.position.y = 1.85;
    this.mast.add(pm, pi, this.flag);
    this.mast.position.set(2.5, 0, -5.6);
    S.add(this.mast);
    const disc = (r0: number, r1: number, c: string, o: number, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(
        r0 ? new THREE.RingGeometry(r0, r1, 40) : new THREE.CircleGeometry(r1, 24),
        new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.renderOrder = 2;
      m.visible = false;
      S.add(m);
      return m;
    };
    this.dot = disc(0, 0.15, '#26366e', 0.5, 0.03);
    this.land = disc(0.78, 1, '#ffffff', 0.9, 0.032);
    this.cueIn = disc(0.8, 1, '#ffffff', 0.95, 0.036);
    this.mark = disc(0, 0.09, '#5a3512', 0.85, 0.045);
    this.cueOut = disc(0.9, 1, '#ffffff', 0.95, 0.037);
    const sh = new THREE.Shape();
    sh.absarc(0, 0, 0.42, 0, Math.PI * 2, false);
    const ho = new THREE.Path();
    ho.absarc(0, 0, 0.33, 0, Math.PI * 2, true);
    sh.holes.push(ho);
    const cross = [sh];
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2,
        c = Math.cos(a),
        s = Math.sin(a),
        q = new THREE.Shape();
      q.moveTo(c * 0.2 - s * 0.045, s * 0.2 + c * 0.045);
      q.lineTo(c * 0.6 - s * 0.045, s * 0.6 + c * 0.045);
      q.lineTo(c * 0.6 + s * 0.045, s * 0.6 - c * 0.045);
      q.lineTo(c * 0.2 + s * 0.045, s * 0.2 - c * 0.045);
      cross.push(q);
    }
    this.aim = new THREE.Mesh(
      new THREE.ShapeGeometry(cross, 24),
      new THREE.MeshBasicMaterial({ color: '#ff3b4e', transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.position.y = 0.035;
    this.aim.renderOrder = 3;
    this.aim.visible = false;
    S.add(this.aim);
    for (let i = 0; i < 4; i++) this.feet.push(disc(0.4, 0.5, SLOT_COLORS[i], 0.95, 0.028));
    this.setVenue('beach');
    CHAR_IDS.forEach((id, i) => {
      const c = CHARS[id],
        r = new Rig(id, c.height, c.reach);
      r.root.position.set((i - 1.5) * 2.15, 0, 1.2);
      this.stage.push(r);
      this.stageG.add(r.root);
    });
    this.stageG.visible = false;
    S.add(this.stageG);
  }
  /** Swaps the surroundings, the light and the kit. The gym is built the first time it is needed. */
  setVenue(v: VenueId): void {
    this.venue = v;
    const hall = v === 'gym';
    if (hall && !this.gym) {
      this.gym = new Gym();
      this.scene.add(this.gym.root);
    }
    if (this.gym) this.gym.root.visible = hall;
    this.beach.root.visible = !hall;
    this.prints.mesh.visible = !hall;
    this.net.style(hall);
    this.fx.indoor = hall;
    if (hall) this.lamp.mood(GYM);
    else {
      this.beach.hour(v);
      this.lamp.mood(this.beach.pal);
      const dust = this.beach.pal.dust ?? this.beach.pal.sand;
      (this.prints.mesh.material as THREE.MeshBasicMaterial).color.setRGB(...dust);
      this.fx.tint.setRGB(...dust);
    }
    if (this.rigFor) this.rigFor = null;
  }
  /** Dresses one of the four animals on the select screen. */
  dress(i: number, style: number): void {
    const c = CHARS[CHAR_IDS[i]],
      old = this.stage[i],
      r = new Rig(CHAR_IDS[i], c.height, c.reach, { style });
    r.root.position.copy(old.root.position);
    this.stageG.remove(old.root);
    old.dispose();
    this.stage[i] = r;
    this.stageG.add(r.root);
  }
  setShadows(on: boolean): void {
    this.lamp.set(on);
    this.gl.shadowMap.needsUpdate = true;
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.lens(this.cam.fov);
  }
  /** Sets how wide the camera sees. Particles and snowflakes are sized for the usual lens, so they are told too. */
  private lens(deg: number): void {
    const h = (this.h * this.gl.getPixelRatio() * Math.tan((LENS * Math.PI) / 360)) / Math.tan((deg * Math.PI) / 360);
    this.fx.setHeight(h);
    this.beach.flakeH.value = h;
    this.cam.fov = deg;
    this.cam.updateProjectionMatrix();
  }
  /** World position to screen pixels, for labels drawn in HTML. */
  project(p: V3): { x: number; y: number } {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.cam);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }
  private setWorld(w: World): void {
    for (const r of this.rigs) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.rigs = w.players.map(
      (p, i) =>
        new Rig(p.c.id, p.c.height, p.c.reach, {
          style: w.cfg.styles?.[i] ?? 0,
          indoor: this.venue === 'gym',
          scarf: this.venue === 'snow',
          team: p.team,
          name: p.c.name,
        }),
    );
    for (const r of this.rigs) this.scene.add(r.root);
    this.rigFor = w;
    this.fx.resetTrail();
  }

  frame(w: World, a: number, dt: number): void {
    if (this.rigFor !== w && (w as unknown as { ghostOf?: World }).ghostOf !== this.rigFor) this.setWorld(w);
    this.t += dt;
    const t = this.t,
      sel = this.mode === 'select',
      B = w.ball,
      b = { x: lerp(w.ballPrev.x, B.p.x, a), y: lerp(w.ballPrev.y, B.p.y, a), z: lerp(w.ballPrev.z, B.p.z, a) };
    this.wear(w.cfg.ball ?? 'match');
    const pen = BALL.r - B.side * B.p.x,
      inNet = Math.abs(B.p.x) < 0.7 && B.p.y < COURT.netH && B.p.y > COURT.netBottom && pen > 0 && Math.abs(B.p.z) < COURT.postZ;
    if (this.venue === 'gym') this.gym!.update(dt);
    else this.beach.update(dt);
    this.net.update(dt, B.p, inNet ? -B.side * pen : 0);
    this.crowd.root.visible = !sel;
    if (!sel) this.crowd.update(dt, B.p, clamp(w.rally / 12, 0, 1));
    this.stageG.visible = sel;
    this.net.root.visible = !sel;
    w.players.forEach((p, i) => {
      this.rigs[i].root.visible = !sel;
      if (!sel) {
        this.rigs[i].update(p, w, a, dt);
        this.steps(i, p.state === 'ground' || p.state === 'load' ? Math.hypot(p.v.x, p.v.z) : 0, p.p, dt, Math.atan2(p.v.z, p.v.x));
        if (p.state === 'dive' && p.st > 0.16) {
          this.slide += dt;
          if (this.slide > 0.03) {
            this.slide = 0;
            this.prints.add(p.p.x, p.p.z, p.yaw, 0.7, 0.62);
          }
        }
      }
    });
    if (sel)
      this.stage.forEach((r, i) => {
        this.hot[i] += ((this.picks.some((k) => k === i) ? 1 : 0) - this.hot[i]) * damp(12, dt);
        r.idle(dt, this.hot[i] > 0.5 ? 1 : 0, Math.PI / 2 + (1.5 - i) * -0.1);
        r.root.scale.setScalar(1 + this.hot[i] * 0.08);
      });
    {
      const h = w.winner === 1 ? 2 : 0,
        on = !sel && w.phase === 'over' && this.trophy > 0,
        r = this.rigs[h];
      this.rigs.forEach((q, i) => {
        q.cup = on && i === h;
      });
      if (on) {
        const g = r.grip();
        g.y -= 0.03;
        this.cup.show(this.trophy, g, r.root.rotation.y, Math.sin(t * 2.6) * 0.08);
      } else this.cup.show(0);
    }
    this.forts.update(sel ? null : w.siege, this.venue === 'snow', dt);
    // Ball: spins with its real spin, stretches with speed
    const sp = Math.hypot(B.v.x, B.v.y, B.v.z),
      wl = Math.hypot(B.w.x, B.w.y, B.w.z);
    if (wl > 0.01 && B.live) {
      this.spinQ.setFromAxisAngle(new THREE.Vector3(B.w.x / wl, B.w.y / wl, B.w.z / wl), wl * dt);
      this.ball.quaternion.premultiply(this.spinQ);
    }
    if (w.players.some((p) => p.joust)) {
      this.zoom = Math.max(this.zoom, 0.2);
      this.shake = Math.max(this.shake, 0.2);
      this.squash = 0.2 + 0.06 * Math.sin(this.t * 60);
      this.grit -= dt;
      if (this.grit < 0) {
        this.grit = 0.07;
        this.fx.burst(w.ball.p, 2, ['#fff', '#ffd23c'], 3.6, 0.2, 0.05, 0.3, 3, 0, 0.2);
      }
    }
    this.squash *= Math.exp(-14 * dt);
    for (const m of [this.ball, this.ballO]) {
      m.visible = !sel;
      m.position.set(b.x, b.y, b.z);
      m.scale.setScalar(1 + this.squash);
    }
    this.ballO.quaternion.copy(this.ball.quaternion);
    this.fx.heat += ((B.live && sp > 11 ? clamp((sp - 9) / 9, 0.25, 1) : 0) - this.fx.heat) * damp(20, dt);
    if (this.party > 0) this.confetti(dt);
    this.gust(sel ? 0 : dt, w.wind);
    this.markers(w, b, t, sel);
    this.camera(w, b, dt, t);
    const past = this.mode === 'match' && this.behind ? this.pos.x : 0;
    this.gym?.clear(past);
    this.beach.clear(past);
    this.fx.update(sel ? 0 : dt, b, this.cam);
    this.draw();
  }
  /** On the polished gym floor the players are drawn once more, upside down, under a slightly see-through floor. */
  private draw(): void {
    const G = this.gl,
      S = this.scene;
    if (this.venue !== 'gym' || !this.shine) {
      G.autoClear = true;
      G.render(S, this.cam);
      return;
    }
    const keep = new Set<THREE.Object3D>([
        ...this.rigs.map((r) => r.root),
        this.ball,
        this.ballO,
        this.net.root,
        this.crowd.root,
        this.stageG,
        this.gym!.root,
      ]),
      was = S.children.map((c) => c.visible);
    S.children.forEach((c) => {
      if (!keep.has(c)) c.visible = false;
    });
    this.gym!.ground.visible = false;
    INKS.forEach((m) => {
      m.visible = false;
    });
    S.scale.y = -1;
    const au = G.shadowMap.autoUpdate;
    G.shadowMap.autoUpdate = false;
    G.autoClear = true;
    G.render(S, this.cam);
    G.shadowMap.autoUpdate = au;
    S.scale.y = 1;
    this.gym!.ground.visible = true;
    INKS.forEach((m) => {
      m.visible = true;
    });
    S.children.forEach((c, i) => {
      c.visible = was[i];
    });
    G.autoClear = false;
    G.clearDepth();
    G.render(S, this.cam);
    G.autoClear = true;
  }
  private skins!: Record<BallKind, THREE.Texture>;
  private kind: BallKind = 'match';
  /** Swaps the look and size of the ball. */
  private wear(k: BallKind): void {
    if (k === this.kind) return;
    this.kind = k;
    (this.ball.material as THREE.ShaderMaterial).uniforms.map.value = this.skins[k];
    const s = BALLS[k].r / BALLS.match.r;
    this.ball.scale.setScalar(s);
    this.ballO.scale.setScalar(s);
  }
  shine = true;
  private dent = { x: 99, z: 0 };
  /** Wind: dry sand streaming over the court, and a pennant on the far post. */
  private gust(dt: number, q: { x: number; z: number }): void {
    const s = Math.hypot(q.x, q.z),
      F = this.flag;
    this.mast.visible = s > 0.1 && this.venue !== 'gym';
    if (!this.mast.visible) return;
    const p = F.geometry.attributes.position,
      A = Math.atan2(-q.z, q.x);
    this.flagA += Math.atan2(Math.sin(A - this.flagA), Math.cos(A - this.flagA)) * damp(2.5, dt);
    F.rotation.y = this.flagA;
    for (let i = 0; i < p.count; i++) {
      const u = (i % 11) / 10,
        row = i < 11 ? 1 : -1;
      p.setXYZ(
        i,
        u * 0.95 * (0.8 + s * 0.03),
        row * 0.19 * (1 - u * 0.75) - u * u * Math.max(0, 0.75 - s * 0.13),
        Math.sin(this.t * (5 + s * 1.6) - u * 7) * 0.1 * u,
      );
    }
    p.needsUpdate = true;
    this.dustT -= dt * s;
    if (this.dustT < 0) {
      this.dustT = 1.1;
      const a = Math.random() * 12 - 6 - q.x * 0.5,
        b = Math.random() * 9 - 4.5 - q.z * 0.5;
      this.fx.add({ x: a, y: 0.08 + Math.random() * 0.5, z: b }, { x: q.x * 1.6, y: 0.15, z: q.z * 1.6 }, '#fff4d8', 0.05, 0.03, 1.1, 0, 0);
    }
  }
  private flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 10, 1),
    new THREE.MeshBasicMaterial({ color: '#ff5d6c', side: THREE.DoubleSide }),
  );
  private mast = new THREE.Group();
  private flagA = 0;
  private dustT = 0;
  private slide = 0;
  private steps(i: number, sp: number, p: V3, dt: number, yaw: number): void {
    this.step[i] += sp * dt;
    if (this.step[i] > 0.62) {
      this.step[i] = 0;
      this.foot = -this.foot;
      this.prints.add(p.x - Math.sin(yaw) * 0.15 * this.foot, p.z + Math.cos(yaw) * 0.15 * this.foot, yaw, 0.34, 0.2);
      if (this.foot > 0 && !this.fx.indoor)
        this.fx.add({ x: p.x, y: 0.08, z: p.z + 0.05 }, { x: 0, y: 0.5, z: 0 }, '#efd9ab', 0.12, 0.32, 0.4, 0, 1, 0.8);
    }
  }

  private markers(w: World, b: V3, t: number, sel: boolean): void {
    const show = !sel && this.mode === 'match',
      rally = show && w.phase === 'rally';
    this.dot.visible = show && w.ball.live;
    this.dot.position.set(b.x, 0.03, b.z);
    this.dot.scale.setScalar(clamp(1.5 - b.y * 0.1, 0.7, 1.5));
    const left = Math.max(0, w.landT - w.time),
      m = this.land.material as THREE.MeshBasicMaterial;
    this.land.visible = rally;
    this.land.position.set(w.land.x, 0.032, w.land.z);
    this.land.scale.setScalar(0.26 + clamp(left, 0, 1.6) * 0.34);
    m.color.set(w.toPlay === 0 ? '#2f7dff' : '#ff6a2b');
    m.opacity = 0.55 + 0.35 * Math.sin(t * 14);
    this.feet.forEach((f, i) => {
      const p = w.players[i];
      f.visible = show && p.human >= 0;
      if (f.visible) {
        const r = this.rigs[i].root.position;
        f.position.set(r.x, 0.028, r.z);
        (f.material as THREE.MeshBasicMaterial).color.set(SLOT_COLORS[p.human]);
        f.scale.setScalar(w.chaser[p.team] === i && w.toPlay === p.team && rally ? 1.12 + 0.1 * Math.sin(t * 12) : 0.95);
      }
    });
    // Jump cue: the outer ring closes on the take-off spot; jump when they meet
    let cue = false,
      aim = false;
    const h = w.players.find((p) => p.human >= 0 && ((w.toPlay === p.team && w.chaser[p.team] === p.id) || p.state === 'serve'));
    if (h && show) {
      if (
        rally &&
        w.lastTeam === h.team &&
        (w.touches === 2 || (w.touches === 1 && (w.cfg.drill === 'dump' || w.cfg.drill === 'fake'))) &&
        h.state !== 'air'
      ) {
        const q = w.ai.when(h, spikeY(h.c));
        if (q && q.top > spikeY(h.c) - 0.3 && Math.abs(q.p.x) < 5.4) {
          const tj = q.t - tUp(h.c) * 0.97 - CROUCH;
          if (tj > -0.12) {
            cue = true;
            this.cueIn.position.set(q.p.x + h.side * 0.32, 0.034, q.p.z);
            this.cueOut.position.copy(this.cueIn.position);
            this.cueIn.scale.setScalar(0.42);
            this.cueOut.scale.setScalar(0.42 + clamp(tj, 0, 1.4) * 1.5);
            const c = tj < 0.1 ? '#12c95c' : '#ff2e7e';
            (this.cueIn.material as THREE.MeshBasicMaterial).color.set(c);
            (this.cueOut.material as THREE.MeshBasicMaterial).color.set(c);
          }
        }
      }
      // On a controller the aim can be set before jumping, so it shows from then on.
      const early = h.aiming && rally && w.lastTeam === h.team && w.touches === 2 && h.state !== 'air';
      if ((h.state === 'air' && h.intent !== 'block' && w.canTouch(h)) || h.state === 'serve' || early) {
        const q = w.aimPoint(h);
        aim = true;
        this.aim.position.set(q.x, 0.035, q.z);
        this.aim.rotation.z = t * 1.5;
      }
    }
    this.mark.visible = this.mode === 'line' && this.lineT > 0.75;
    this.mark.position.set(this.spot.x, 0.045, this.spot.z);
    this.cueIn.visible = this.cueOut.visible = cue;
    this.aim.visible = aim;
  }
  private camera(w: World, b: V3, dt: number, t: number): void {
    const A = this.cam.aspect;
    let wide = Math.max(1, 1.72 / A);
    const at = new THREE.Vector3(),
      pos = new THREE.Vector3();
    let k = damp(4, dt);
    if (this.mode === 'match') {
      const sv = w.phase === 'serve' || w.phase === 'ready',
        wn = w.phase === 'point' && w.pt > 0.75 && !w.drill ? w.players.filter((p) => p.mood > 0) : [],
        f0 = wn.length ? (wn[0].p.x + wn[1].p.x) / 2 : clamp(b.x, -9, 9),
        fx = f0 * (sv ? 0.8 : 1);
      if (sv) wide *= 1.1;
      at.set(fx * 0.3 + 0.05 * w.players[0].side, 1.95 + clamp(b.y - 4.4, 0, 5) * 0.25, 0);
      if (w.crossing?.some((q) => q)) k = damp(1.3, dt);
      if (this.fly > 0) {
        this.fly -= dt;
        k = damp(1.1 + (1 - this.fly / 2.2) * 2.9, dt);
      }
      pos.set(2.9 * w.players[0].side + fx * 0.27, 4.9 + clamp(b.y - 5, 0, 5) * 0.12, 15.6 * wide);
      if (this.close) this.frameAll(w, b, wide, at, pos, dt);
      if (this.behind) {
        if (this.fly <= 0) k = damp(4, dt);
        this.frameBehind(w, b, wide, at, pos, dt);
      } else this.turn = 0;
      if (this.zoom > 0) {
        this.zoom -= dt;
        const near = w.joust ? 0.58 : 0.32;
        at.lerp(new THREE.Vector3(b.x, b.y, b.z), near + 0.08);
        pos.lerp(new THREE.Vector3(b.x + Math.sin(this.turn) * 9, b.y + 1.5, b.z + Math.cos(this.turn) * 9), near);
        k = damp(w.joust ? 6 : 9, dt);
      }
    } else if (this.mode === 'replay') {
      const e = replayEye(b, this.replaySide, this.far, wide);
      at.copy(e.at as THREE.Vector3);
      pos.copy(e.pos as THREE.Vector3);
      k = damp(5, dt);
    } else if (this.mode === 'line') {
      const q = this.spot,
        cl = clamp(1 - this.lineT / 0.7, 0, 1);
      this.lineT += dt;
      at.set(q.x + (b.x - q.x) * cl * 0.4, 0.1 + cl * b.y * 0.3, q.z);
      pos.set(q.x + (Math.abs(q.x) > COURT.halfL - 0.5 ? -Math.sign(q.x) * 0.5 : 0.7), 2.1 + cl * 1.6, q.z + 2.5 + cl * 2.4);
      k = damp(7, dt);
    } else if (this.mode === 'photo') {
      const q = this.ph,
        c = Math.cos(q.pitch);
      at.set(q.x, q.y, q.z);
      const lim = this.venue === 'gym' ? 16 : 19;
      pos.set(
        clamp(q.x + Math.sin(q.yaw) * c * q.dist, -lim, lim),
        clamp(q.y + Math.sin(q.pitch) * q.dist, 0.22, this.venue === 'gym' ? 8 : 16),
        clamp(q.z + Math.cos(q.yaw) * c * q.dist, -5.2, this.venue === 'gym' ? 14.6 : 17),
      );
      k = 1;
    } else if (this.mode === 'title' && this.cine && SHOTS[this.cut % SHOTS.length]) {
      const [x, y, z, follow] = SHOTS[this.cut % SHOTS.length]!;
      this.cutT += dt;
      const f = clamp(b.x, -6, 6) * follow;
      at.set(f, 1.85 + clamp(b.y - 2, 0, 4) * 0.22, clamp(b.z, -2, 2) * 0.3);
      pos.set(x + f * 0.35 + this.cutT * 0.05 * -Math.sign(x), y, z * Math.max(1, wide * 0.92));
      k = damp(2.6, dt);
      // The logo stands on the left, so the action goes on the right.
      if (A >= 1.4) {
        const dx = (at.x - pos.x) * 0.18,
          dz = (at.z - pos.z) * 0.18;
        at.x += dz;
        at.z -= dx;
      }
    } else if (this.mode === 'title') {
      const q = Math.sin(t * 0.13);
      at.set(0.4 + q, 2.7, 0);
      pos.set(-5 + q * 4, 2.6 + Math.sin(t * 0.2) * 0.5, 15.6 * wide);
    } else if (this.mode === 'select') {
      at.set(0, 0.98, 1.2);
      pos.set(0, 1.7, 1.2 + 9.3 * wide);
    } else {
      const p = w.players[w.winner === 1 ? 2 : 0].p,
        q = w.players[w.winner === 1 ? 3 : 1].p;
      const side = A >= 1.4;
      at.set((p.x + q.x) / 2 + (side ? 1.55 : 0), (side ? 1.02 : 1.25) + (this.trophy ? 0.42 : 0), (p.z + q.z) / 2);
      pos.set(at.x + Math.sin(t * 0.35) * 1.8, 1.8, at.z + ((side ? 7.4 : 8) + (this.trophy ? 1.5 : 0)) * wide);
      k = damp(2.4, dt);
    }
    if (this.cutNext) {
      k = 1;
      this.cutNext = false;
    }
    this.pos.lerp(pos, k);
    this.at.lerp(at, k);
    const lens = this.mode === 'match' && this.behind ? LENS_BEHIND : LENS;
    if (Math.abs(this.cam.fov - lens) > 0.01) this.lens(lerp(this.cam.fov, lens, k));
    this.shake *= Math.exp(-7 * dt);
    const s = this.still ? 0 : this.shake;
    this.cam.position.set(this.pos.x + Math.sin(t * 71) * s * 0.16, this.pos.y + Math.sin(t * 83 + 1) * s * 0.16, this.pos.z);
    this.cam.lookAt(this.at.x + Math.sin(t * 67) * s * 0.07, this.at.y + Math.cos(t * 59) * s * 0.07, this.at.z);
  }
  /** The title screen cuts between close shots, one per rally. */
  cine = false;
  private cut = 1;
  private cutT = 0;
  /** Opens a match at sand level by the net and rises to the playing view. */
  private fly = 0;
  flyIn(behind: Behind = 0): void {
    const s = behind || -1;
    this.fly = 2.2;
    this.pos.set(4.6 * s, 0.9, 7.4);
    this.at.set(-0.6 * s, 1.9, -1);
  }
  /** The camera behind the court: the side of the net it stands on, or 0 for the view from the side. */
  behind: Behind = 0;
  /** Where it is on its way round the court: 0 in front, a quarter turn either way behind a team. */
  private turn = 0;
  private back = 17;
  /** As near as it can be with the team in front, the ball at its highest and its landing spot in the picture. */
  private frameBehind(w: World, b: V3, wide: number, at: THREE.Vector3, pos: THREE.Vector3, dt: number): void {
    const s = this.behind,
      to = (s * Math.PI) / 2;
    // Teams changing ends: swing round the front, where nothing stands in the way.
    this.turn = this.cutNext || this.fly > 0 ? to : this.turn + (to - this.turn) * damp(1.7, dt);
    const V = Math.tan((LENS_BEHIND * Math.PI) / 360),
      T = V * this.cam.aspect * 0.96,
      coach = !!w.drill && !w.siege,
      up = Math.atan((coach ? 0.93 : 0.76) * V),
      // The server stands deepest, right above the button hints.
      down = Math.atan((coach ? 0.56 : w.phase === 'serve' || w.phase === 'ready' ? 0.72 : 0.87) * V),
      vy = w.ball.live ? Math.max(0, w.ball.v.y) : 0,
      top = Math.min(b.y + (vy * vy) / 19.6, 8.5),
      mid = clamp(b.z, -4, 4) * 0.22,
      low = w.players.filter((p) => p.side === s && !w.crossing[p.id]).map((p) => ({ x: p.p.x + p.v.x * 0.2, y: p.p.y, z: p.p.z, m: 0.8 }));
    if (w.phase === 'rally') low.push({ x: clamp(w.land.x, -8.6, 8.6), y: 0, z: clamp(w.land.z, -4.6, 4.6), m: 0.5 });
    const eye = (d: number): number => 0.4 * d;
    // How far down it looks: at least enough for the feet in front, at most enough for the top of the ball's flight.
    const tilt = (d: number): [number, number] => {
      let lo = -9;
      for (const q of low) lo = Math.max(lo, Math.atan((eye(d) - q.y) / (d - s * q.x)) - down);
      return [lo, Math.atan((eye(d) - top) / (d - s * b.x)) + up];
    };
    let d = 15.5 * wide;
    for (; d < 23 * wide; d += 0.3) {
      const [lo, hi] = tilt(d);
      if (lo <= hi && low.every((q) => Math.abs(q.z - mid) + q.m < (d - s * q.x) * T)) break;
    }
    this.back += (d - this.back) * (this.cutNext ? 1 : damp(d > this.back ? 4.2 : 1.3, dt));
    const D = this.back,
      [lo, hi] = tilt(D),
      h = eye(D);
    pos.set(Math.sin(this.turn) * D, h, Math.cos(this.turn) * D + mid);
    at.set(0, h - D * Math.tan(Math.max(Math.min(Math.atan((h - 1.7) / D), hi), lo)), mid * 0.7);
  }
  /** A direction on the court as it looks on the screen, for arrows drawn in HTML. */
  onScreen(x: number, z: number): { x: number; z: number } {
    return toScreen(x, z, this.behind);
  }
  /** The close camera: as near as it can be with all four players, the ball and its landing spot in the picture. */
  close = false;
  private near = 15.6;
  private mid = 0;
  private forts = new Castles();
  private frameAll(w: World, b: V3, wide: number, at: THREE.Vector3, pos: THREE.Vector3, dt: number): void {
    const T = Math.tan(((31 / 2) * Math.PI) / 180) * this.cam.aspect,
      rally = w.phase === 'rally',
      pts = w.players.map((p) => [p.p.x + p.v.x * 0.25, p.p.z, p.state === 'serve' ? 1.15 : 0.75]);
    pts.push([b.x, b.z, 0.5]);
    if (rally) pts.push([clamp(w.land.x, -8.6, 8.6), clamp(w.land.z, -4.6, 4.6), 0.4]);
    if (w.siege) for (const c of w.siege.list) if (!c.down) pts.push([c.x, c.z, c.r]);
    const coach = !!w.drill && !w.siege;
    // Upwards the ball's highest point has to stay under the scoreboard, downwards nobody's feet may be cut off.
    const far = 15.6 * wide,
      V = Math.tan(((31 / 2) * Math.PI) / 180),
      up = Math.atan((coach ? 0.93 : 0.74) * V),
      down = Math.atan((coach ? 0.56 : 0.85) * V),
      ring = Math.atan((coach ? 0.44 : 0.79) * V),
      vy = w.ball.live ? Math.max(0, w.ball.v.y) : 0,
      top = Math.min(b.y + (vy * vy) / 19.6, 8.5),
      eye = (d: number): number => 4.9 - 1.1 * clamp((far - d) / (4 * wide), 0, 1);
    const tilt = (d: number): [number, number] => {
      const e = eye(d);
      let lo = -9;
      for (const p of w.players) lo = Math.max(lo, Math.atan((e - p.p.y) / (d - p.p.z)) - down);
      if (rally) lo = Math.max(lo, Math.atan(e / (d - clamp(w.land.z, -4.6, 4.6))) - ring);
      return [lo, Math.atan((e - top) / (d - b.z)) + up];
    };
    let z = far,
      x = at.x;
    for (let d = w.crossing?.some((q) => q) ? far : 11.6 * wide; d < far * 1.14; d += 0.35) {
      let lo = -99,
        hi = 99;
      for (const [px, pz, m] of pts) {
        const h = (d - pz) * T * 0.97 - m;
        lo = Math.max(lo, px - h);
        hi = Math.min(hi, px + h);
      }
      z = d;
      x = lo <= hi ? clamp(b.x * 0.4, lo, hi) : (lo + hi) / 2;
      const [dn, u] = tilt(d);
      if (lo <= hi && dn <= u) break;
    }
    this.near += (z - this.near) * damp(z > this.near ? 4.2 : 1.3, dt);
    this.mid += (x - this.mid) * damp(3, dt);
    const c = clamp((far - this.near) / (4 * wide), 0, 1),
      e = eye(this.near),
      [dn, u] = tilt(this.near);
    at.x = this.mid;
    pos.set(this.mid * 0.9 + (2.9 - 1.1 * c) * w.players[0].side, e, this.near);
    at.y = e - this.near * Math.tan(Math.min(Math.max(Math.atan((e - 1.85) / this.near), dn), u));
  }
  /** Photo mode: the camera hangs on a point and swings round it. */
  private ph = { x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0.2, dist: 9 };
  startPhoto(b: V3): void {
    const d = Math.hypot(this.pos.x - b.x * 0.6, this.pos.z - b.z * 0.6);
    this.ph = {
      x: b.x * 0.6,
      y: 1.5,
      z: b.z * 0.6,
      yaw: Math.atan2(this.pos.x - b.x * 0.6, this.pos.z - b.z * 0.6),
      pitch: 0.16,
      dist: clamp(d * 0.75, 6, 11),
    };
    this.mode = 'photo';
    this.shake = this.zoom = 0;
  }
  turnPhoto(turn: number, tilt: number, slide: number, lift: number, zoom: number, dt: number): void {
    const q = this.ph;
    q.yaw = clamp(q.yaw + turn * 1.5 * dt, -PHOTO_YAW, PHOTO_YAW);
    q.pitch = clamp(q.pitch + tilt * 0.9 * dt, -0.12, 1.25);
    q.dist = clamp(q.dist * Math.exp(-zoom * 1.1 * dt), 2.4, 15);
    q.x = clamp(q.x + Math.cos(q.yaw) * slide * 3.4 * dt, -9, 9);
    q.z = clamp(q.z - Math.sin(q.yaw) * slide * 3.4 * dt, -5, 6);
    q.y = clamp(q.y - lift * 2.4 * dt, 0.4, 5);
  }
  /** The picture on screen, drawn again at full size without any labels. */
  snapshot(done: (b: Blob | null) => void): void {
    const g = this.gl,
      r = g.getPixelRatio();
    g.setPixelRatio(Math.max(r, 1920 / this.w));
    this.resize(this.w, this.h);
    this.draw();
    g.domElement.toBlob(done, 'image/png');
    g.setPixelRatio(r);
    this.resize(this.w, this.h);
    this.draw();
  }
  /** Where a close ball came down, for the line camera. */
  spot = { x: 0, z: 0 };
  lineT = 0;
  far = 0;
  replaySide = 1;
  cutNext = false;
  party = 0;
  /** Which cup the winners lift: 0 none, 1 Beach Tour, 2 Wild Cup. */ trophy = 0;
  private cup = new Trophy();
  private pop = 0;
  /** Confetti for as long as party lasts. */
  private rocket = 0.4;
  onRocket: () => void = () => {};
  private confetti(dt: number): void {
    this.party -= dt;
    this.pop -= dt;
    // Fireworks over the sea once it is dark enough
    if ((this.venue === 'night' || this.venue === 'sunset' || this.venue === 'snow') && (this.rocket -= dt) < 0) {
      this.rocket = 0.55 + Math.random() * 0.6;
      const C = [
          ['#ff5f7a', '#ffd0d8'],
          ['#ffd23c', '#fff6cf'],
          ['#4fc3ff', '#dff4ff'],
          ['#7ae582', '#e4ffe6'],
          ['#b48cff', '#efe4ff'],
        ][(Math.random() * 5) | 0],
        c = { x: this.at.x + (Math.random() - 0.5) * 34, y: 9 + Math.random() * 6, z: -40 };
      for (let k = 0; k < 34; k++) {
        const a = (k / 34) * 6.28,
          e = Math.random() * 2 - 1,
          r = Math.sqrt(1 - e * e),
          s = 9 * (0.85 + Math.random() * 0.3);
        this.fx.add(c, { x: Math.cos(a) * r * s, y: e * s, z: Math.sin(a) * r * s }, C[k % 2], 0.55, 0.15, 1.5 + Math.random() * 0.5, 0, 3);
      }
      this.fx.add(c, { x: 0, y: 0, z: 0 }, '#ffffff', 3, 7, 0.25, 1);
      this.onRocket();
    }
    if (this.pop < 0) {
      this.pop = 0.16;
      const x = this.at.x + (Math.random() - 0.5) * 9;
      this.fx.burst(
        { x, y: 5.2, z: this.at.z + (Math.random() - 0.3) * 3 },
        5,
        ['#ff5f7a', '#ffd23c', '#4fc3ff', '#7ae582', '#b48cff'],
        1.6,
        0.15,
        0.13,
        3.4,
        4,
        1.6,
        0.2,
      );
    }
  }
  /** Fast-forward without drawing: only the camera keeps up. */
  settle(w: World): void {
    this.camera(w, w.ball.p, 1 / 30, this.t);
    this.fx.resetTrail();
    this.shake = 0;
    this.zoom = 0;
  }

  onEvent(e: GameEvent, w: World): void {
    if (e.t === 'serveReady' && this.mode === 'title' && this.cine) {
      this.cut++;
      this.cutT = 0;
      this.cutNext = true;
    }
    const F = this.fx;
    if (e.t === 'crash') {
      F.sand(e.p, 26, 1.5 + e.size * 1.6);
      F.burst(
        e.p,
        14,
        this.venue === 'snow' ? ['#ffffff', '#cfe4fa'] : ['#f0c67c', '#d39a52', '#ffe3a8'],
        4.2 + e.size * 2,
        0.34,
        0.08,
        0.7,
        0,
        9,
        1,
      );
      this.shake = Math.max(this.shake, 0.35 + e.size * 0.5);
    }
    if (e.t === 'contact') {
      const hard = e.kind === 'spike' || (e.kind === 'serve' && e.speed > 15),
        c = e.special ? '#b06cff' : hard ? (e.grade === 'perfect' ? '#ffd23c' : '#ffffff') : '#ffffff';
      F.trailColor.set(e.note === 'chain' ? '#ff9a3c' : e.special ? '#c58bff' : e.grade === 'perfect' && hard ? '#ffdf6b' : '#ffffff');
      this.squash = hard ? 0.34 : 0.18;
      F.add(e.p, { x: 0, y: 0, z: 0 }, c, 0.25, hard ? 1.5 : 0.8, hard ? 0.3 : 0.24, 2, 0, 0.9);
      if (hard) {
        F.add(e.p, { x: 0, y: 0, z: 0 }, c, 1.3, 0.3, 0.2, 1);
        F.burst(e.p, 9, [c, '#fff'], 6, 0.3, 0.05, 0.35, 3, 0, 0);
        this.shake = Math.max(this.shake, clamp((e.speed - 13) / 9, 0.2, 1) + (e.special ? 0.6 : 0));
      } else if (e.grade === 'perfect') F.burst(e.p, 5, ['#ffe27a', '#fff'], 2.4, 0.22, 0.05, 0.45, 1, 0, 0.4);
      if (e.note === 'chain') {
        F.burst(e.p, 16, ['#ff9a3c', '#ffd23c', '#fff'], 7, 0.32, 0.05, 0.5, 3, 0, 0.1);
        this.shake = 1.2;
      }
      if (e.special) F.burst(e.p, 18, ['#c58bff', '#7fe8ff', '#fff'], 5, 0.3, 0.05, 0.7, 1, 1, 0.4);
    } else if (e.t === 'joust') {
      this.shake = 0.6;
      this.squash = 0.4;
      F.add(e.p, { x: 0, y: 0, z: 0 }, '#ffd23c', 0.3, 1.8, 0.4, 2);
      F.burst(e.p, 12, ['#fff', '#ffd23c'], 5, 0.26, 0.05, 0.4, 3, 0, 0.2);
    } else if (e.t === 'jousted') {
      this.shake = e.even ? 0.3 : 1.1;
      this.squash = 0.36;
      F.add(e.p, { x: 0, y: 0, z: 0 }, e.even ? '#fff' : w.players[e.player].team ? '#ff6a2b' : '#2f7bff', 0.3, 2.2, 0.34, 2);
      F.burst(e.p, 14, ['#fff', '#ffd23c'], 6.5, 0.28, 0.05, 0.4, 3, 0, 0.2);
    } else if (e.t === 'block') {
      this.shake = 0.8;
      this.squash = 0.35;
      F.add(e.p, { x: 0, y: 0, z: 0 }, '#fff', 0.3, 1.4, 0.28, 2);
      F.burst(e.p, 8, ['#fff', '#8fd0ff'], 5, 0.26, 0.05, 0.35, 3, 0, 0.2);
    } else if (e.t === 'ball') {
      if (e.kind === 'ground') {
        if (e.speed > 2 && Math.hypot(e.p.x - this.dent.x, e.p.z - this.dent.z) > 0.6) {
          this.dent = { x: e.p.x, z: e.p.z };
          this.prints.add(e.p.x, e.p.z, 0, 0.55, 0.45);
        }
        if (this.mode === 'line') F.burst({ x: e.p.x, y: 0.05, z: e.p.z }, 9, ['#c9a56a', '#e6cd97'], 1.6, 0.05, 0.03, 0.5, 1, -5, 1.2);
        else F.sand(e.p, clamp(4 + e.speed * 1.1, 4, 18) | 0, clamp(e.speed * 0.3, 1, 4.5));
        this.shake = Math.max(this.shake, clamp((e.speed - 8) / 14, 0, 0.7));
      } else if (e.kind === 'net') this.net.poke(e.p.y, e.p.z, 0);
      else if (e.kind === 'tape') {
        this.net.poke(e.p.y, e.p.z, -e.n.x * e.speed * 0.5);
        F.burst(e.p, 5, '#fff', 2, 0.14, 0.05, 0.3, 3);
      }
    } else if (e.t === 'five') {
      F.add(e.p, { x: 0, y: 0, z: 0 }, '#ffe27a', 0.3, 1.1, 0.3, 1);
      F.burst(e.p, 6, ['#ffe27a', '#fff'], 3, 0.18, 0.05, 0.4, 3, 0, 0.2);
    } else if (e.t === 'jump') F.sand(e.p, 4, 1.7);
    else if (e.t === 'land') {
      F.sand(e.p, 6, 2);
      this.prints.add(e.p.x, e.p.z - 0.16, 0, 0.42, 0.26);
      this.prints.add(e.p.x, e.p.z + 0.16, 0, 0.42, 0.26);
      if (w.players[e.player].c.id === 'panda') this.shake = Math.max(this.shake, 0.16);
    } else if (e.t === 'dive') {
      F.sand(e.p, 7, 2.4);
    } else if (e.t === 'stun') {
      const p = w.players[e.player];
      F.burst({ x: p.p.x, y: p.p.y + p.c.height, z: p.p.z }, 6, ['#ffe27a', '#fff'], 1.8, 0.3, 0.12, 0.9, 1, 0, 0.6);
    } else if (e.t === 'point') {
      this.crowd.cheer(w.decided() >= 0 ? 2.4 : w.rally > 7 ? 1.5 : 1, e.team === w.teamOn(-1) ? 0 : 1);
      if (w.decided() >= 0) this.zoom = 1.3;
      else if (e.why === 'kill' || e.why === 'ace' || e.why === 'block' || e.why === 'joust') this.zoom = 0.75;
      const h = w.players[e.team * 2].p;
      for (let k = 0; k < 2; k++)
        F.burst({ x: h.x + k, y: 2.4, z: h.z }, 8, ['#ff5f7a', '#ffd23c', '#4fc3ff', '#7ae582'], 3.4, 0.16, 0.14, 1.5, 4, 3, 1);
    }
  }
}
