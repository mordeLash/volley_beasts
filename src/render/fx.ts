import * as THREE from 'three';
import type { V3 } from '../core/math.ts';

export type Shape = 0 | 1 | 2 | 3 | 4; // puff, star, ring, spark, feather
const N = 420;
/** All particles in one draw call; shapes are drawn in the fragment shader so they stay crisp. */
export class Fx {
  root = new THREE.Group();
  private geo = new THREE.BufferGeometry();
  private a = { p: new Float32Array(N * 3), c: new Float32Array(N * 4), s: new Float32Array(N * 3) };
  private v = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private max = new Float32Array(N);
  private g = new Float32Array(N);
  private sz = new Float32Array(N * 2);
  private al = new Float32Array(N);
  private i = 0;
  private mat: THREE.ShaderMaterial;
  private c = new THREE.Color();
  private tp: THREE.Vector3[] = [];
  private tw: number[] = [];
  private trail: THREE.Mesh;
  private tg = new THREE.BufferGeometry();
  indoor = false;
  tint = new THREE.Color(1, 1, 1);
  heat = 0;
  trailColor = new THREE.Color('#fff');
  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.a.p, 3));
    this.geo.setAttribute('col', new THREE.BufferAttribute(this.a.c, 4));
    this.geo.setAttribute('inf', new THREE.BufferAttribute(this.a.s, 3));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { h: { value: 720 } },
      vertexShader:
        'attribute vec4 col; attribute vec3 inf; uniform float h; varying vec4 c; varying vec2 k; void main(){ c=col; k=inf.yz; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(inf.x*h*1.7/-p.z,h*.6); }',
      fragmentShader: `varying vec4 c; varying vec2 k; void main(){ vec2 q=gl_PointCoord*2.-1.; float s=sin(k.y),o=cos(k.y); q=mat2(o,-s,s,o)*q; float r=length(q),a=0.; vec3 col=c.rgb;
        if(k.x<.5){ a=1.-smoothstep(.86,.94,r); col=mix(col,col*.86,smoothstep(.1,.5,q.y+q.x*.4)); }
        else if(k.x<1.5){ float t=abs(q.x*q.y); a=1.-smoothstep(.02,.05,t*(1.+r*2.)); a*=1.-smoothstep(.86,1.,r); }
        else if(k.x<2.5){ a=smoothstep(.70,.76,r)*(1.-smoothstep(.93,.99,r)); }
        else if(k.x<3.5){ a=(1.-smoothstep(.10,.2,abs(q.y)))*(1.-smoothstep(.5,1.,abs(q.x))); }
        else { a=1.-smoothstep(.85,.95,length(q*vec2(1.,2.6))); }
        if(a*c.a<.02) discard; gl_FragColor=vec4(col,a*c.a);
        #include <colorspace_fragment>
        }`,
    });
    const pts = new THREE.Points(this.geo, this.mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    this.root.add(pts);
    this.tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
    this.tg.setAttribute('al', new THREE.BufferAttribute(new Float32Array(48), 1));
    const ix: number[] = [];
    for (let i = 0; i < 23; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.tg.setIndex(ix);
    this.trail = new THREE.Mesh(
      this.tg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { c: { value: this.trailColor } },
        vertexShader:
          'attribute float al; varying float a; void main(){ a=al; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform vec3 c; varying float a; void main(){ gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
        }`,
      }),
    );
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 5;
    this.root.add(this.trail);
  }
  setHeight(h: number): void {
    this.mat.uniforms.h.value = h;
  }
  add(p: V3, v: V3, color: string, s0: number, s1: number, life: number, shape: Shape = 0, grav = 0, alpha = 1): void {
    const i = (this.i = (this.i + 1) % N);
    this.a.p.set([p.x, p.y, p.z], i * 3);
    this.v.set([v.x, v.y, v.z], i * 3);
    this.c.set(color);
    this.a.c.set([this.c.r, this.c.g, this.c.b, alpha], i * 4);
    this.a.s.set([s0, shape, Math.random() * 6.28 * (shape === 2 ? 0 : 1)], i * 3);
    this.sz.set([s0, s1], i * 2);
    this.life[i] = this.max[i] = life;
    this.g[i] = grav;
    this.al[i] = alpha;
  }
  burst(
    p: V3,
    n: number,
    color: string | string[],
    speed: number,
    s0: number,
    s1: number,
    life: number,
    shape: Shape = 0,
    grav = 0,
    up = 0.5,
  ): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28,
        e = Math.random() * 1.2 - 0.2 + up,
        s = speed * (0.35 + Math.random() * 0.75);
      this.add(
        p,
        { x: Math.cos(a) * s, y: e * s, z: Math.sin(a) * s * 0.8 },
        Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color,
        s0 * (0.7 + Math.random() * 0.6),
        s1,
        life * (0.6 + Math.random() * 0.6),
        shape,
        grav,
      );
    }
  }
  /** Sand outdoors; on a wooden floor just a little dust. */
  sand(p: V3, n: number, power: number): void {
    if (this.indoor) {
      this.burst({ x: p.x, y: 0.05, z: p.z }, (n / 3) | 0, ['#ffffff', '#fff1dc'], power * 0.9, 0.1, 0.26, 0.3, 0, 1, 0.3);
      return;
    }
    const T = (c: string): string => '#' + new THREE.Color(c).multiply(this.tint).getHexString();
    this.burst({ x: p.x, y: 0.06, z: p.z }, n, ['#f3dfb4', '#e9cf9c', '#fff3d6'].map(T), power, 0.16, 0.42, 0.55, 0, 6, 0.75);
    this.burst({ x: p.x, y: 0.05, z: p.z }, n, ['#d9b97e', '#f0d9a6'].map(T), power * 1.8, 0.05, 0.03, 0.6, 0, 11, 1);
  }
  resetTrail(): void {
    this.tp.length = 0;
    this.tw.length = 0;
  }
  /** Drops every particle in the air. */
  clear(): void {
    this.life.fill(0);
  }
  update(dt: number, ball: V3, cam: THREE.Camera): void {
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) {
        if (this.a.s[i * 3] !== 0) {
          this.a.s[i * 3] = 0;
          this.a.c[i * 4 + 3] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const u = 1 - Math.max(0, this.life[i]) / this.max[i],
        j = i * 3,
        dr = 1 - 2.2 * dt;
      this.v[j] *= dr;
      this.v[j + 1] = this.v[j + 1] * dr - this.g[i] * dt;
      this.v[j + 2] *= dr;
      for (let k = 0; k < 3; k++) this.a.p[j + k] += this.v[j + k] * dt;
      if (this.a.p[j + 1] < 0.02) {
        this.a.p[j + 1] = 0.02;
        this.v[j + 1] *= -0.2;
      }
      this.a.s[j] = this.sz[i * 2] + (this.sz[i * 2 + 1] - this.sz[i * 2]) * (1 - (1 - u) * (1 - u));
      this.a.c[i * 4 + 3] = this.al[i] * Math.min(1, (1 - u) * 2.2);
    }
    for (const k of ['position', 'col', 'inf']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
    if (dt > 0) {
      this.tp.unshift(new THREE.Vector3(ball.x, ball.y, ball.z));
      this.tw.unshift(this.heat);
      if (this.tp.length > 24) {
        this.tp.pop();
        this.tw.pop();
      }
    }
    const P = this.tg.attributes.position as THREE.BufferAttribute,
      A = this.tg.attributes.al as THREE.BufferAttribute,
      d = new THREE.Vector3(),
      s = new THREE.Vector3(),
      l = new THREE.Vector3();
    cam.getWorldDirection(l);
    for (let i = 0; i < 24; i++) {
      const a = this.tp[Math.min(i, this.tp.length - 1)] ?? d.set(0, -5, 0),
        b = this.tp[Math.min(i + 1, this.tp.length - 1)] ?? a;
      s.subVectors(a, b).cross(l);
      const w = s.length() < 1e-4 ? 0 : 0.14 * (1 - i / 24);
      s.normalize().multiplyScalar(w);
      P.setXYZ(i * 2, a.x + s.x, a.y + s.y, a.z + s.z);
      P.setXYZ(i * 2 + 1, a.x - s.x, a.y - s.y, a.z - s.z);
      const o = (1 - i / 24) ** 1.6 * 0.75 * (this.tw[i] ?? 0);
      A.setX(i * 2, o);
      A.setX(i * 2 + 1, o);
    }
    P.needsUpdate = true;
    A.needsUpdate = true;
  }
}
