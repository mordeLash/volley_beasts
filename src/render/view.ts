import * as THREE from 'three';
import type { World } from '../sim/world.ts';
import { COURT, BALL } from '../sim/constants.ts';
import { lerp } from '../core/math.ts';

/** Grey-box view: capsules, a box court and a ball, just enough to feel the physics. */
export class View {
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(33, 16 / 9, 0.1, 200);
  ball: THREE.Mesh; bodies: THREE.Mesh[] = []; hands: THREE.Mesh[] = []; ring: THREE.Mesh; shadow: THREE.Mesh;
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true }); this.gl.setPixelRatio(1);
    const S = this.scene; S.background = new THREE.Color('#9fb4c4');
    S.add(new THREE.HemisphereLight('#ffffff', '#887766', 2.2)); const sun = new THREE.DirectionalLight('#fff', 1.6); sun.position.set(-5, 10, 6); S.add(sun);
    const flat = (w: number, h: number, c: string, y: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ color: c })); m.rotation.x = -Math.PI / 2; m.position.y = y; S.add(m); return m; };
    flat(60, 40, '#8f9ba3', 0); flat(COURT.halfL * 2, COURT.halfW * 2, '#b9c2c8', 0.005);
    const grid = new THREE.GridHelper(16, 16, '#7d8890', '#a5afb6'); grid.position.y = 0.01; S.add(grid);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(COURT.postZ * 2, 1, 32, 6), new THREE.MeshBasicMaterial({ wireframe: true, color: '#445' })); net.rotation.y = Math.PI / 2; net.position.y = COURT.netH - 0.5; S.add(net);
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(BALL.r, 2), new THREE.MeshLambertMaterial({ color: '#f5f5f5', flatShading: true })); S.add(this.ball);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL.r, 20), new THREE.MeshBasicMaterial({ color: '#333', transparent: true, opacity: 0.5 })); this.shadow.rotation.x = -Math.PI / 2; S.add(this.shadow);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 28), new THREE.MeshBasicMaterial({ color: '#e44' })); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.02; S.add(this.ring);
  }
  resize(w: number, h: number): void { this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  frame(w: World, a: number, _dt: number): void {
    if (!this.bodies.length) for (const p of w.players) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(p.c.radius, p.c.height - p.c.radius * 2, 6, 14), new THREE.MeshLambertMaterial({ color: p.team ? '#d98a4a' : '#4a8fd9' })); this.scene.add(m); this.bodies.push(m);
      for (let k = 0; k < 2; k++) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.26), new THREE.MeshLambertMaterial({ color: '#fff' })); this.scene.add(h); this.hands.push(h); }
    }
    w.players.forEach((p, i) => {
      const m = this.bodies[i], x = lerp(p.prev.x, p.p.x, a), y = lerp(p.prev.y, p.p.y, a), z = lerp(p.prev.z, p.p.z, a), d = p.state === 'dive' || p.state === 'getup';
      m.position.set(x, y + (d ? p.c.radius : p.c.height / 2), z); m.rotation.set(0, -p.yaw, d ? -Math.PI / 2 : 0, 'YXZ');
      const s = p.blocking() ? p.blockShape().plates : null; for (const k of [0, 1]) { const h = this.hands[i * 2 + k]; h.visible = !!s; if (s) h.position.set(s[k].c.x, s[k].c.y, s[k].c.z); }
    });
    const b = w.ball.p; this.ball.position.set(lerp(w.ballPrev.x, b.x, a), lerp(w.ballPrev.y, b.y, a), lerp(w.ballPrev.z, b.z, a));
    this.shadow.position.set(b.x, 0.015, b.z); this.ring.visible = w.phase === 'rally'; this.ring.position.set(w.land.x, 0.02, w.land.z);
    this.cam.position.set(b.x * 0.12, 5.4, 17.5); this.cam.lookAt(b.x * 0.12, 2, 0); this.gl.render(this.scene, this.cam);
  }
}
