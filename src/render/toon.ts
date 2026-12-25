import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const SUN = new THREE.Vector3(-0.55, 0.78, 0.42).normalize();
/** Colours every cel-shaded surface shares, so a venue can change the time of day at once. */
export const LIGHT = {
  light: { value: new THREE.Color(1.06, 1.02, 0.95) },
  shade: { value: new THREE.Color(0.5, 0.5, 0.72) },
  rim: { value: new THREE.Color(1, 0.93, 0.78) },
};
const shared = { sun: { value: SUN }, lightC: LIGHT.light, shadeC: LIGHT.shade, rimC: LIGHT.rim };

/** Two-tone cel shading with a cool shadow tint and a warm rim, driven by vertex colours and an optional pattern map. */
export function toon(opts: { map?: THREE.Texture; side?: THREE.Side; soft?: number } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: opts.side ?? THREE.FrontSide,
    vertexColors: true,
    uniforms: {
      ...shared,
      map: { value: opts.map ?? null },
      flash: { value: 0 },
      tint: { value: new THREE.Color(1, 1, 1) },
      soft: { value: opts.soft ?? 0.035 },
    },
    defines: opts.map ? { USE_PAT: 1 } : {},
    vertexShader: `varying vec3 vN; varying vec3 vC; varying vec3 vV; varying vec2 vU;
      void main(){ vC=color; vU=uv; mat4 M=modelMatrix;
      #ifdef USE_INSTANCING
      M=M*instanceMatrix;
      #endif
      vec4 w=M*vec4(position,1.); vN=normalize(mat3(M)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 sun; uniform vec3 lightC; uniform vec3 shadeC; uniform vec3 rimC; uniform float flash; uniform vec3 tint; uniform float soft; varying vec3 vN; varying vec3 vC; varying vec3 vV; varying vec2 vU;
      #ifdef USE_PAT
      uniform sampler2D map;
      #endif
      void main(){ vec3 n=normalize(vN); vec3 c=vC*tint;
      #ifdef USE_PAT
      c*=texture2D(map,vU).rgb;
      #endif
      float d=dot(n,sun)*.5+.5; float lit=smoothstep(.5-soft,.5+soft,d);
      vec3 shade=c*shadeC+shadeC*.03; vec3 light=c*lightC;
      vec3 o=mix(shade,light,lit); o+=c*lightC*.10*smoothstep(.80,.84,d);
      o+=c*shadeC*vec3(.4,.6,.6)*(1.-lit)*smoothstep(.35,.0,n.y+.45);
      float rim=pow(1.-max(dot(n,vV),0.),3.); o+=rimC*smoothstep(.42,.55,rim)*.28*lit;
      gl_FragColor=vec4(mix(o,vec3(1.),flash),1.);
      #include <colorspace_fragment>
      }`,
  });
}
/** Inked outline: the same mesh, inside out, pushed along its normals by a constant width on screen. */
/** Every outline material in use, so a pass that does not need outlines can leave them out. */
export const INKS = new Set<THREE.ShaderMaterial>();
export const ink = (color = '#3a2318', px = 1): THREE.ShaderMaterial => {
  const m = inkMat(color, px);
  INKS.add(m);
  m.addEventListener('dispose', () => INKS.delete(m));
  return m;
};
const inkMat = (color: string, px: number): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { col: { value: new THREE.Color(color) }, k: { value: 0.00115 * px } },
    vertexShader: `uniform float k; void main(){ mat4 M=modelViewMatrix;
      #ifdef USE_INSTANCING
      M=M*instanceMatrix;
      #endif
      vec4 p=M*vec4(position,1.); vec3 n=normalize(mat3(M)*normal); p.xyz+=n*k*-p.z; gl_Position=projectionMatrix*p; }`,
    fragmentShader: `uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      }`,
  });

export function paint(g: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => string)): THREE.BufferGeometry {
  const p = g.attributes.position,
    a = new Float32Array(p.count * 3),
    c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.set(typeof color === 'string' ? color : color(p.getX(i), p.getY(i), p.getZ(i)));
    a.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export type P3 = [number, number, number];
export function blob(r: P3, at: P3, color: string, rot: P3 = [0, 0, 0], seg = 14): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, (seg * 0.7) | 0));
  g.scale(...r);
  g.rotateX(rot[0]);
  g.rotateY(rot[1]);
  g.rotateZ(rot[2]);
  g.translate(...at);
  return paint(g, color);
}
export function place(g: THREE.BufferGeometry, color: string, at: P3 = [0, 0, 0], rot: P3 = [0, 0, 0]): THREE.BufferGeometry {
  g.rotateX(rot[0]);
  g.rotateY(rot[1]);
  g.rotateZ(rot[2]);
  g.translate(...at);
  return paint(g, color);
}
export const merge = (gs: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const g = mergeGeometries(gs.map((q) => (q.index ? q.toNonIndexed() : q)))!;
  if (gs[0].userData.sdf) g.userData.sdf = gs[0].userData.sdf;
  return g;
};

export interface Prim {
  at: P3;
  r: P3;
  rot?: number;
}
/**
 * One smooth skin over several ellipsoids: every vertex of a sphere is pushed out until it meets the blended
 * surface. This gives rounded, seamless heads and bodies without any modelled assets.
 */
export function organic(
  center: P3,
  prims: Prim[],
  k: number,
  color: (x: number, y: number, z: number) => string,
  seg = 44,
): THREE.BufferGeometry {
  const f = (x: number, y: number, z: number): number => {
    let e = 0;
    for (const p of prims) {
      let dx = x - p.at[0],
        dy = y - p.at[1];
      const dz = z - p.at[2];
      if (p.rot) {
        const c = Math.cos(-p.rot),
          s = Math.sin(-p.rot);
        [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
      }
      const a = Math.hypot(dx / p.r[0], dy / p.r[1], dz / p.r[2]),
        m = Math.min(...p.r);
      e += Math.exp(-((a - 1) * m) / k);
    }
    return -k * Math.log(Math.max(e, 1e-30));
  };
  const g = new THREE.SphereGeometry(1, seg, (seg * 0.75) | 0),
    p = g.attributes.position,
    n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    let lo = 0,
      hi = 2.2;
    for (let s = 0; s < 22; s++) {
      const m = (lo + hi) / 2;
      if (f(center[0] + x * m, center[1] + y * m, center[2] + z * m) < 0) lo = m;
      else hi = m;
    }
    const X = center[0] + x * lo,
      Y = center[1] + y * lo,
      Z = center[2] + z * lo,
      e = 0.004;
    p.setXYZ(i, X, Y, Z);
    const nx = f(X + e, Y, Z) - f(X - e, Y, Z),
      ny = f(X, Y + e, Z) - f(X, Y - e, Z),
      nz = f(X, Y, Z + e) - f(X, Y, Z - e),
      l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / l, ny / l, nz / l);
  }
  g.userData.sdf = f;
  return paint(g, color);
}
/** Distance from the vertical axis at x0 to an organic surface, looking along angle a at height y. */
export function reachTo(f: (x: number, y: number, z: number) => number, x0: number, y: number, a: number): number {
  let lo = 0,
    hi = 0.9;
  const c = Math.cos(a),
    s = Math.sin(a);
  for (let k = 0; k < 20; k++) {
    const m = (lo + hi) / 2;
    if (f(x0 + c * m, y, s * m) < 0) lo = m;
    else hi = m;
  }
  return lo;
}
export function canvasTex(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
