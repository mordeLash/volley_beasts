import * as THREE from 'three';
import { COURT } from '../sim/constants.ts';
import { Rng } from '../core/math.ts';
import { toon, ink, merge, place, blob, paint, canvasTex } from './toon.ts';
import type { Mood } from './stage.ts';

const TAU = Math.PI * 2;
type C3 = [number, number, number];
export type Hour = 'beach' | 'sunset' | 'night' | 'snow';
interface Palette extends Mood {
  sky: [C3, C3, C3];
  band: [number, number];
  orb: C3;
  orbC: C3;
  disc: number;
  glow: number;
  sea: [C3, C3, C3, C3];
  foam: C3;
  path: [number, number, number, number, number];
  pathC: C3;
  sand: C3;
  cloud: C3;
  far: C3;
  leaf: C3;
  rays: number;
  rayC: C3;
  stars: number;
  lamps: number;
  /** Strength of the northern lights. */ aurora?: number;
  /** Colour of puffs and footprints, where the ground is not sand. */ dust?: C3;
}
/** Colours are linear, not sRGB. path is where the sun glitters on the water: x, slope, width, spread, strength. */
export const HOURS: Record<Hour, Palette> = {
  beach: {
    sun: [-0.55, 0.78, 0.42],
    light: [1.06, 1.02, 0.95],
    shade: [0.5, 0.5, 0.72],
    rim: [1, 0.93, 0.78],
    shadow: '#3f57a6',
    dark: 0.42,
    sky: [
      [0.58, 0.86, 1],
      [0.16, 0.52, 0.93],
      [0.035, 0.2, 0.68],
    ],
    band: [0.13, 0.42],
    orb: [-0.62, 0.42, -1],
    orbC: [1, 0.9, 0.7],
    disc: 0,
    glow: 1,
    sea: [
      [0.42, 0.93, 0.86],
      [0.05, 0.72, 0.82],
      [0.02, 0.42, 0.78],
      [0.03, 0.27, 0.66],
    ],
    foam: [1, 1, 1],
    path: [-16, 0.25, 9, 0.35, 1.1],
    pathC: [1, 0.98, 0.9],
    sand: [1, 1, 1],
    cloud: [1, 1, 1],
    far: [1, 1, 1],
    leaf: [1, 1, 1],
    rays: 1,
    rayC: [1, 1, 1],
    stars: 0,
    lamps: 0,
  },
  sunset: {
    sun: [-0.8, 0.52, 0.42],
    light: [1.12, 0.8, 0.6],
    shade: [0.46, 0.3, 0.5],
    rim: [1.5, 0.7, 0.3],
    shadow: '#5d2a72',
    dark: 0.42,
    sky: [
      [1, 0.66, 0.2],
      [0.93, 0.25, 0.17],
      [0.2, 0.085, 0.36],
    ],
    band: [0.1, 0.2],
    orb: [-0.2, 0.055, -1],
    orbC: [1, 0.62, 0.25],
    disc: 0.99915,
    glow: 1.5,
    sea: [
      [0.95, 0.5, 0.33],
      [0.55, 0.25, 0.3],
      [0.27, 0.12, 0.3],
      [0.5, 0.16, 0.2],
    ],
    foam: [1, 0.78, 0.62],
    path: [-8.2, -0.2, 2.4, 0.075, 2.1],
    pathC: [1, 0.66, 0.25],
    sand: [1, 0.6, 0.4],
    cloud: [1, 0.46, 0.4],
    far: [0.7, 0.42, 0.5],
    leaf: [0.62, 0.42, 0.42],
    rays: 0,
    rayC: [1, 0.6, 0.35],
    stars: 0.25,
    lamps: 0.13,
  },
  night: {
    sun: [-0.5, 0.8, 0.45],
    light: [0.8, 0.74, 0.8],
    shade: [0.24, 0.25, 0.46],
    rim: [0.7, 0.8, 1.2],
    shadow: '#070b2c',
    dark: 0.5,
    sky: [
      [0.045, 0.15, 0.33],
      [0.014, 0.045, 0.16],
      [0.004, 0.012, 0.06],
    ],
    band: [0.12, 0.34],
    orb: [0.24, 0.1, -1],
    orbC: [0.85, 0.92, 1],
    disc: 0.9989,
    glow: 0.35,
    sea: [
      [0.09, 0.27, 0.36],
      [0.03, 0.13, 0.25],
      [0.01, 0.055, 0.16],
      [0.008, 0.04, 0.12],
    ],
    foam: [0.42, 0.56, 0.8],
    path: [3.3, 0.24, 2.6, 0.08, 0.9],
    pathC: [0.8, 0.9, 1],
    sand: [0.3, 0.3, 0.46],
    cloud: [0.1, 0.15, 0.3],
    far: [0.16, 0.2, 0.36],
    leaf: [0.24, 0.32, 0.4],
    rays: 0,
    rayC: [1, 1, 1],
    stars: 1,
    lamps: 0.46,
  },
  snow: {
    sun: [-0.62, 0.62, 0.48],
    light: [0.98, 0.95, 1.04],
    shade: [0.42, 0.45, 0.78],
    rim: [1, 0.86, 1.05],
    shadow: '#3b4fae',
    dark: 0.34,
    sky: [
      [0.98, 0.62, 0.55],
      [0.36, 0.33, 0.72],
      [0.05, 0.08, 0.34],
    ],
    band: [0.11, 0.36],
    orb: [-0.45, 0.03, -1],
    orbC: [1, 0.66, 0.5],
    disc: 0,
    glow: 1,
    sea: [
      [0.4, 0.7, 0.86],
      [0.13, 0.36, 0.64],
      [0.1, 0.2, 0.5],
      [0.24, 0.2, 0.48],
    ],
    foam: [0.95, 0.98, 1],
    path: [-12, 0.1, 5, 0.15, 1],
    pathC: [1, 0.78, 0.8],
    sand: [0.66, 0.74, 0.97],
    dust: [1.02, 1.32, 2.3],
    cloud: [0.78, 0.56, 0.78],
    far: [1, 1, 1],
    leaf: [1, 1, 1],
    rays: 0,
    rayC: [1, 1, 1],
    stars: 0.55,
    lamps: 0.13,
    aurora: 1,
  },
};
/** The beach: sky, painted clouds, sea, sand, palms and court, at any time of day. */
export class Beach {
  root = new THREE.Group();
  pal: Palette = HOURS.beach;
  private sky: THREE.ShaderMaterial;
  private sea: THREE.ShaderMaterial;
  private lampG = new THREE.Group();
  private pool!: THREE.MeshBasicMaterial;
  private flames: THREE.Mesh[] = [];
  private tint: Record<'sand' | 'cloud' | 'leaf', THREE.MeshBasicMaterial[]> = { sand: [], cloud: [], leaf: [] };
  private far: THREE.ShaderMaterial[] = [];
  private sway: { value: number }[] = [];
  private clouds: THREE.Mesh[] = [];
  /** What belongs to warm beaches only, and what only comes out in winter. */ private tropics = new THREE.Group();
  private winter: THREE.Group | null = null;
  private ground!: THREE.MeshBasicMaterial;
  private wet!: THREE.Mesh;
  private sandMap!: THREE.Texture;
  private snowMap: THREE.Texture | null = null;
  private flakes: { value: number } = { value: 0 };
  private twinkle: THREE.Mesh[] = [];
  private boat: THREE.Object3D;
  private palmShade!: THREE.Mesh;
  private rays!: THREE.Mesh;
  private gulls: THREE.Group[] = [];
  private t = 0;

  constructor() {
    const R = this.root,
      r = new Rng(12);
    // Sky
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        lo: { value: new THREE.Vector3() },
        mid: { value: new THREE.Vector3() },
        hi: { value: new THREE.Vector3() },
        band: { value: new THREE.Vector2() },
        orb: { value: new THREE.Vector3() },
        orbC: { value: new THREE.Vector3() },
        k: { value: new THREE.Vector3() },
        au: { value: 0 },
        t: { value: 0 },
      },
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 lo; uniform vec3 mid; uniform vec3 hi; uniform vec2 band; uniform vec3 orb; uniform vec3 orbC; uniform vec3 k; uniform float t; uniform float au;
        float hs(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
        void main(){ vec3 q=normalize(d); float h=max(q.y,0.); vec3 c=mix(lo,mid,smoothstep(0.,band.x,h)); c=mix(c,hi,smoothstep(band.x*.62,band.y,h));
        float s=max(dot(q,orb),0.); c+=orbC*(pow(s,60.)*.5+pow(s,7.)*.16)*k.y; if(k.x>0.) c=mix(c,orbC*1.5+vec3(.2),smoothstep(k.x-.00012,k.x+.00012,s)*step(.0001,k.x));
        if(k.z>0.){ vec2 g=vec2(atan(q.x,-q.z)*70.,q.y*75.); vec2 i=floor(g),f=fract(g)-.5; float r=hs(i); if(r>.8){ float w=.5+.5*sin(t*(1.+r*3.)+r*90.); c+=vec3(.9,.95,1.)*smoothstep(.14*(r-.4),.0,length(f-vec2(hs(i+7.)-.5,hs(i+3.)-.5)*.6))*k.z*(.35+.65*w)*smoothstep(.02,.1,h); } }
        if(au>0.&&q.z<0.){ float x=q.x/-q.z; for(int i=0;i<2;i++){ float j=float(i); float y0=.2+j*.1+.045*sin(x*(2.1+j)+t*.13+j*2.)+.02*sin(x*6.+t*.22+j); float f=max(h-y0,0.); float a=smoothstep(0.,.012,h-y0)*exp(-f*(11.-j*3.))*(.55+.45*sin(x*(19.+j*8.)+sin(x*7.-t*.3)*2.+t*.35))*(.6+.4*sin(x*2.3+t*.17+j*3.)); c+=mix(vec3(.12,.95,.55),vec3(.55,.25,.95),clamp(f*5.,0.,1.))*a*au*.5; } }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 16), this.sky);
    sky.renderOrder = 5;
    R.add(sky);
    // Clouds
    const cloud = (seed: number, w: number, h: number, tall: number): THREE.CanvasTexture =>
      canvasTex(w, h, (c) => {
        const q = new Rng(seed),
          cs: [number, number, number][] = [],
          base = h * 0.93;
        const humps = Array.from({ length: 4 + ((q.next() * 3) | 0) }, () => ({
          x: q.range(0.2, 0.8) * w,
          s: q.range(0.09, 0.2) * w,
          h: q.range(0.35, 1) * tall * h,
        }));
        humps[0].h = tall * h;
        humps[0].x = q.range(0.38, 0.62) * w;
        for (let i = 0; i < 330; i++) {
          const x = q.range(0.07, 0.93) * w,
            env =
              Math.max(h * 0.1, ...humps.map((m) => m.h * Math.exp(-(((x - m.x) / m.s) ** 2)))) *
              Math.min(1, Math.min(x, w - x) / (w * 0.16));
          const u = Math.pow(q.next(), 0.6),
            y = base - u * env,
            rr = (0.024 + 0.05 * q.next() * (1.15 - u * 0.65)) * w;
          cs.push([x, Math.min(y, base - rr * 0.25), rr]);
        }
        cs.sort((a, b) => a[1] - b[1]);
        const pass = (col: string, k: number, o: number, keep = 1): void => {
          c.fillStyle = col;
          cs.forEach(([x, y, s], i) => {
            if ((i * 7919) % 100 > keep * 100) return;
            c.beginPath();
            c.arc(x - s * o, y - s * o * 1.15, s * k, 0, TAU);
            c.fill();
          });
        };
        pass('#a9cdf0', 1, 0);
        c.globalCompositeOperation = 'source-atop';
        // Painter's order from the top down, so every puff overlaps the one behind it with its own lit edge.
        for (const [x, y, s] of cs) {
          c.fillStyle = '#b9d8f4';
          c.beginPath();
          c.arc(x, y, s, 0, TAU);
          c.fill();
          c.fillStyle = '#e3f1fd';
          c.beginPath();
          c.arc(x - s * 0.1, y - s * 0.13, s * 0.92, 0, TAU);
          c.fill();
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(x - s * 0.2, y - s * 0.24, s * 0.76, 0, TAU);
          c.fill();
        }
        let g = c.createLinearGradient(0, h * 0.35, 0, h);
        g.addColorStop(0, 'rgba(120,180,235,0)');
        g.addColorStop(1, 'rgba(125,190,240,.75)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'destination-out';
        g = c.createLinearGradient(0, h * 0.72, 0, h * 0.97);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      });
    const T = [cloud(3, 1024, 640, 0.86), cloud(8, 1024, 420, 0.62), cloud(21, 1024, 512, 0.75)];
    for (const [k, x, y, z, w, h] of [
      [0, 30, 14, -130, 56, 35],
      [2, -42, 11, -134, 54, 27],
      [1, -8, 7, -140, 60, 20],
      [1, 78, 8, -138, 62, 21],
      [2, 112, 14, -128, 60, 30],
      [1, -96, 8, -138, 70, 22],
      [0, -112, 15, -132, 60, 38],
    ] as number[][]) {
      const cm = new THREE.MeshBasicMaterial({ map: T[k], transparent: true, depthWrite: false }),
        m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), cm);
      this.tint.cloud.push(cm);
      m.position.set(x, y - 2, z);
      m.renderOrder = -9;
      R.add(m);
      this.clouds.push(m);
    }
    // Sun glare and rays from the top left
    const ray = canvasTex(512, 512, (c) => {
      c.translate(200, 200);
      c.scale(0.62, 0.62);
      let g = c.createRadialGradient(0, 0, 0, 0, 0, 230);
      g.addColorStop(0, 'rgba(255,250,230,.95)');
      g.addColorStop(0.18, 'rgba(255,240,200,.42)');
      g.addColorStop(1, 'rgba(255,235,190,0)');
      c.fillStyle = g;
      c.fillRect(-300, -300, 700, 700);
      for (const [a, w, l, o] of [
        [0.35, 0.05, 420, 0.3],
        [0.62, 0.09, 470, 0.22],
        [0.9, 0.035, 440, 0.34],
        [1.12, 0.07, 400, 0.2],
        [0.12, 0.03, 360, 0.2],
        [1.4, 0.04, 330, 0.2],
      ]) {
        g = c.createRadialGradient(0, 0, 20, 0, 0, l);
        g.addColorStop(0, `rgba(255,248,220,${o})`);
        g.addColorStop(1, 'rgba(255,248,220,0)');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, l, a - w, a + w);
        c.fill();
      }
    });
    this.rays = new THREE.Mesh(
      new THREE.PlaneGeometry(74, 74),
      new THREE.MeshBasicMaterial({
        map: ray,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.8,
      }),
    );
    this.rays.position.set(-22, 15.8, -58);
    this.rays.renderOrder = 4;
    R.add(this.rays);
    // Sea
    const nd = new Uint8Array(64 * 64);
    for (let i = 0; i < nd.length; i++) nd[i] = (r.next() * 256) | 0;
    const nz = new THREE.DataTexture(nd, 64, 64, THREE.RedFormat);
    nz.wrapS = nz.wrapT = THREE.RepeatWrapping;
    nz.magFilter = nz.minFilter = THREE.LinearFilter;
    nz.needsUpdate = true;
    this.sea = new THREE.ShaderMaterial({
      uniforms: {
        t: { value: 0 },
        nz: { value: nz },
        a: { value: new THREE.Vector3() },
        b: { value: new THREE.Vector3() },
        g: { value: new THREE.Vector3() },
        h: { value: new THREE.Vector3() },
        foamC: { value: new THREE.Vector3() },
        path: { value: new THREE.Vector4() },
        pathC: { value: new THREE.Vector3() },
        pk: { value: 1 },
      },
      vertexShader:
        'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: `uniform float t; varying vec3 p; uniform vec3 a; uniform vec3 b; uniform vec3 g; uniform vec3 h; uniform vec3 foamC; uniform vec4 path; uniform vec3 pathC; uniform float pk;
        uniform sampler2D nz; float n(vec2 q){ vec2 i=floor(q),f=q-i; f=f*f*(3.-2.*f); return texture2D(nz,(i+f+.5)/64.).r; }
        void main(){ float d=-p.z-10.5; float sh=n(vec2(p.x*.12,1.))*1.8+sin(p.x*.22+t*.35)*.5+sin(t*.7)*.55; float e=d-sh;
          vec3 c=mix(a,b,smoothstep(0.,9.,e)); c=mix(c,g,smoothstep(6.,45.,e)); c=mix(c,h,smoothstep(40.,130.,e));
          float s=1./(1.+e*.045); float w=n(vec2(p.x*.55*s+t*.25,p.z*2.4*s-t*.5)); c=mix(c,c*1.28+.03,smoothstep(.58,.64,w)*.55); c=mix(c,c*.84,smoothstep(.36,.30,w)*.4);
          float gl=(p.x-path.x-e*path.y)/(path.z+e*path.w); float sp=n(vec2(p.x*1.7*s-t*.6,p.z*7.*s+t)); c+=pathC*smoothstep(.86-.2*max(pk-1.2,0.),.9-.2*max(pk-1.2,0.),sp)*exp(-gl*gl)*pk;
          float f=n(vec2(p.x*1.2,p.z*1.7+t*.4)); float foam=smoothstep(.75,.2,e)+smoothstep(.55,.62,f)*smoothstep(2.6,.8,e)+smoothstep(.10,.0,abs(e-3.6-f*1.4-sin(t*.7+1.)*.5))*.7; c=mix(c,foamC,clamp(foam,0.,1.)*.93);
          if(e<.04) discard; gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
          }`,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(420, 160, 60, 40), this.sea);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, 0.012, -88.5);
    sea.renderOrder = -7;
    R.add(sea);
    // Sand
    const sandTex = canvasTex(
      512,
      512,
      (c, w, h) => {
        c.fillStyle = '#f7e8c6';
        c.fillRect(0, 0, w, h);
        const q = new Rng(4);
        for (let i = 0; i < 70; i++) {
          const x = q.range(0, w),
            y = q.range(0, h),
            s = q.range(14, 60);
          c.fillStyle = q.chance(0.5) ? 'rgba(236,212,166,.28)' : 'rgba(255,248,226,.42)';
          for (const dx of [-w, 0, w])
            for (const dy of [-h, 0, h]) {
              c.beginPath();
              c.ellipse(x + dx, y + dy, s * 1.6, s * 0.42, 0, 0, TAU);
              c.fill();
            }
        }
        for (let i = 0; i < 2600; i++) {
          c.fillStyle = q.chance(0.6) ? 'rgba(206,172,118,.4)' : 'rgba(255,255,255,.75)';
          c.fillRect(q.range(0, w), q.range(0, h), q.range(1, 2.4), 1.2);
        }
      },
      [26, 12],
    );
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(180, 60), new THREE.MeshBasicMaterial({ map: sandTex }));
    this.tint.sand.push(sand.material);
    this.ground = sand.material;
    this.sandMap = sandTex;
    sand.rotation.x = -Math.PI / 2;
    sand.position.z = 14;
    sand.renderOrder = -8;
    R.add(sand);
    const wet = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 4),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: canvasTex(4, 64, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 64);
          g.addColorStop(0, 'rgba(176,140,96,.62)');
          g.addColorStop(1, 'rgba(200,165,115,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, 4, 64);
        }),
      }),
    );
    this.tint.sand.push(wet.material);
    this.wet = wet;
    wet.rotation.x = -Math.PI / 2;
    wet.position.set(0, 0.006, -9.6);
    wet.renderOrder = -8;
    R.add(wet);
    // Court lines: blue webbing pinned to the sand
    const L = COURT.halfL,
      W = COURT.halfW,
      ln = (w: number, h: number, x: number, z: number): THREE.BufferGeometry =>
        place(new THREE.PlaneGeometry(w, h), '#1c62d6', [x, 0.014, z], [-Math.PI / 2, 0, 0]);
    const lines = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.tint.sand.push(lines);
    R.add(
      new THREE.Mesh(
        merge([ln(L * 2 + 0.1, 0.09, 0, W), ln(L * 2 + 0.1, 0.07, 0, -W), ln(0.09, W * 2, L, 0), ln(0.09, W * 2, -L, 0)]),
        lines,
      ),
    );
    // Palm shadows reaching in from the front corner
    const shade = canvasTex(512, 256, (c) => {
      c.strokeStyle = c.fillStyle = 'rgba(70,96,160,.42)';
      for (const [ox, oy, a0] of [
        [500, 235, 3.35],
        [505, 120, 3.0],
        [470, 262, 3.9],
      ]) {
        for (let k = 0; k < 34; k++) {
          const u = k / 34,
            x = ox + Math.cos(a0) * u * 420,
            y = oy + Math.sin(a0) * u * 420 + u * u * 60,
            l = 92 * Math.sin(Math.PI * (0.12 + u * 0.85));
          for (const s of [-1, 1]) {
            c.beginPath();
            c.moveTo(x, y);
            c.quadraticCurveTo(x - l * 0.5, y + s * l * 0.32, x - l * 0.95, y + s * l * 0.46);
            c.quadraticCurveTo(x - l * 0.4, y + s * l * 0.12, x - 7, y);
            c.fill();
          }
        }
      }
    });
    const ps = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 4.4),
      new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }),
    );
    ps.rotation.x = -Math.PI / 2;
    ps.position.set(8.6, 0.018, 7.2);
    R.add(ps);

    this.palmShade = ps;
    this.props(r);
    this.lights();

    // Sail boat and gulls
    const sail = new THREE.Shape();
    sail.moveTo(0, 0);
    sail.lineTo(0, 6);
    sail.quadraticCurveTo(3.4, 2.4, 3.6, 0);
    const jib = new THREE.Shape();
    jib.moveTo(-0.3, 0.2);
    jib.lineTo(-0.3, 5);
    jib.quadraticCurveTo(-2, 1.6, -2.4, 0.2);
    const bg = merge([
      place(new THREE.ShapeGeometry(sail), '#ffffff', [0, 1, 0]),
      place(new THREE.ShapeGeometry(jib), '#ff6b5e', [0, 1, 0]),
      blob([3.2, 0.7, 0.8], [0.4, 0.5, 0], '#e84f4f'),
    ]);
    const bm = toon({ side: THREE.DoubleSide });
    this.far.push(bm);
    this.boat = new THREE.Mesh(bg, bm);
    this.boat.position.set(-26, 0, -82);
    R.add(this.boat);
    const wing = (s: number): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      g.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [0, 0, 0.14, 0, 0, -0.16, s * 0.6, 0.12, -0.04, s * 0.6, 0.12, -0.04, 0, 0, -0.16, s * 1.15, 0, -0.2],
          3,
        ),
      );
      g.computeVertexNormals();
      return paint(g, '#ffffff');
    };
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(),
        m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      g.add(
        new THREE.Mesh(wing(1), m),
        new THREE.Mesh(wing(-1), m),
        new THREE.Mesh(blob([0.09, 0.08, 0.3], [0, 0, 0], '#f4f7fb', [0, 0, 0], 8), m),
      );
      R.add(g);
      this.gulls.push(g);
    }
  }

  /** Frosty Bay: snow, pines with lights on them, mountains, ice, an igloo, two snowmen and falling flakes. Built the first time it is needed. */
  private frost(): void {
    const G = (this.winter = new THREE.Group()),
      r = new Rng(31),
      W = '#f6faff',
      B = '#c9dcf6';
    this.root.add(G);
    this.snowMap = canvasTex(
      512,
      512,
      (c, w, h) => {
        c.fillStyle = '#f7faff';
        c.fillRect(0, 0, w, h);
        const q = new Rng(9);
        for (let i = 0; i < 80; i++) {
          const x = q.range(0, w),
            y = q.range(0, h),
            s = q.range(14, 60);
          c.fillStyle = q.chance(0.55) ? 'rgba(196,214,246,.34)' : 'rgba(255,255,255,.6)';
          for (const dx of [-w, 0, w])
            for (const dy of [-h, 0, h]) {
              c.beginPath();
              c.ellipse(x + dx, y + dy, s * 1.6, s * 0.42, 0, 0, TAU);
              c.fill();
            }
        }
        for (let i = 0; i < 900; i++) {
          c.fillStyle = q.chance(0.5) ? 'rgba(168,192,238,.55)' : 'rgba(255,255,255,1)';
          c.fillRect(q.range(0, w), q.range(0, h), q.range(1, 2.2), 1.2);
        }
      },
      [26, 12],
    );
    // Mountains across the water, white from the shoulders up
    const hills: THREE.BufferGeometry[] = [];
    for (const [x, w, h] of [
      [-96, 34, 26],
      [-66, 26, 17],
      [-40, 20, 10],
      [34, 22, 12],
      [60, 30, 21],
      [88, 26, 28],
      [116, 34, 20],
      [-122, 30, 18],
    ]) {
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
      hills.push(
        place(
          paint(g, () => '#fff'),
          '#fff',
          [0, 0, 0],
        ),
      );
      const q = hills[hills.length - 1];
      paint(q, (px, py) => (py / h + 0.5 + 0.12 * Math.sin(px * 0.9 + x) + 0.07 * Math.sin(px * 2.3) > 0.45 ? '#f1f5ff' : '#8b9fd4'));
      q.translate(x, h / 2 - 1, -122);
    }
    hills.push(blob([150, 1.1, 6], [0, 0, -116], '#e9f1ff'));
    G.add(new THREE.Mesh(merge(hills), toon({ soft: 0.12 })));
    // Pines, the two nearest dressed for the season
    const wood: THREE.BufferGeometry[] = [],
      bulbs: THREE.BufferGeometry[][] = [[], []],
      C = ['#ff4d5e', '#ffd23c', '#4fc3ff', '#7ae582', '#ff9a3c'];
    for (const [x, z, h, lit] of [
      [-11.6, -7, 7.2, 1],
      [12.6, -6.8, 7.8, 1],
      [15.8, -8.8, 5.6, 0],
      [-15.6, -8.6, 6, 0],
      [19.4, -7.8, 7, 0],
      [-20.4, -7.6, 7.4, 0],
      [24.6, -9.4, 6.4, 0],
      [-25.6, -9.4, 6.8, 0],
      [9, -9, 4, 0],
      [-8.2, -9.2, 3.6, 0],
    ]) {
      wood.push(place(new THREE.CylinderGeometry(0.14, 0.2, h * 0.24, 8), '#7a4f35', [x, h * 0.1, z]));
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
          py / H0 + 0.5 + 0.13 * Math.sin(Math.atan2(pz, px) * 5 + k * 2 + x) > 0.4 ? W : k % 2 ? '#2f8a63' : '#277a58',
        );
        g.translate(x, y + H0 / 2, z);
        wood.push(g);
        if (lit)
          for (let q = 0; q < 9; q++) {
            const a = (q / 9) * TAU + k,
              v = 0.1 + 0.07 * Math.sin(q * 2.1),
              rr = R0 * (1 - v) + 0.05;
            bulbs[q % 2].push(
              blob([0.085, 0.1, 0.085], [x + Math.cos(a) * rr, y + H0 * v, z + Math.sin(a) * rr], C[(q + k) % 5], [0, 0, 0], 8),
            );
          }
      }
      if (lit)
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU + Math.PI / 2;
          bulbs[0].push(blob([0.26, 0.09, 0.07], [x + Math.cos(a) * 0.16, h * 1.045 + Math.sin(a) * 0.16, z], '#ffe27a', [0, 0, a], 8));
        }
    }
    // Igloo, snowmen and drifts where the umbrellas stand in summer
    const ig = new THREE.SphereGeometry(1.5, 104, 40, 0, TAU, 0, Math.PI / 2);
    paint(ig, (px, py, pz) => {
      const row = Math.floor(py / 0.3),
        a = Math.atan2(pz, px) / TAU;
      return py % 0.3 < 0.035 || Math.abs((((a * 13 + (row % 2) * 0.5) % 1) + 1) % 1) < 0.07 ? '#9dbbe8' : W;
    });
    ig.translate(5.6, 0, -8.4);
    wood.push(
      ig,
      place(new THREE.TorusGeometry(0.52, 0.17, 8, 18, Math.PI), '#dfeafc', [5.45, 0, -6.95]),
      place(new THREE.CircleGeometry(0.5, 18, 0, Math.PI), '#2b3f7a', [5.45, 0, -6.88]),
    );
    for (const [x, z, s, c] of [
      [-5.2, -7.8, 1, '#e8394d'],
      [9.7, -7.4, 0.8, '#2f7bff'],
    ] as [number, number, number, string][])
      wood.push(
        blob([0.52 * s, 0.48 * s, 0.52 * s], [x, 0.4 * s, z], W),
        blob([0.38 * s, 0.36 * s, 0.38 * s], [x, 1.05 * s, z], W),
        blob([0.28 * s, 0.27 * s, 0.28 * s], [x, 1.55 * s, z], W),
        place(new THREE.TorusGeometry(0.27 * s, 0.075 * s, 8, 18), c, [x, 1.33 * s, z], [Math.PI / 2, 0, 0]),
        blob([0.07 * s, 0.24 * s, 0.05 * s], [x + 0.17 * s, 1.14 * s, z + 0.32 * s], c, [0.15, 0, 0.1], 8),
        place(new THREE.ConeGeometry(0.05 * s, 0.3 * s, 8), '#ff8a2e', [x, 1.55 * s, z + 0.38 * s], [Math.PI / 2, 0, 0]),
        ...[-1, 1].map((k) => blob([0.035 * s, 0.045 * s, 0.03 * s], [x + k * 0.1 * s, 1.63 * s, z + 0.25 * s], '#1d2238', [0, 0, 0], 8)),
        ...[0, 1, 2].map((k) =>
          blob([0.035 * s, 0.035 * s, 0.03 * s], [x, (1.2 - k * 0.15) * s, z + (0.35 + k * 0.03) * s], '#1d2238', [0, 0, 0], 8),
        ),
        place(new THREE.CylinderGeometry(0.19 * s, 0.21 * s, 0.26 * s, 14), '#2b3358', [x, 1.92 * s, z]),
        place(new THREE.CylinderGeometry(0.32 * s, 0.32 * s, 0.035 * s, 16), '#2b3358', [x, 1.79 * s, z]),
        ...[-1, 1].map((k) =>
          place(new THREE.CylinderGeometry(0.018 * s, 0.026 * s, 0.6 * s, 6), '#6b4630', [x + k * 0.55 * s, 1.2 * s, z], [0, 0, -k * 1.05]),
        ),
      );
    for (let i = 0; i < 15; i++) {
      const s = r.range(0.6, 1.7);
      wood.push(
        blob([s * 1.5, s * 0.3, s * 0.7], [r.range(-27, 27), 0, r.range(-9.6, -8.9)], r.chance(0.5) ? W : '#e3eeff', [0, 0, 0], 12),
      );
    }
    const wm = new THREE.Mesh(merge(wood), toon({ side: THREE.DoubleSide }));
    wm.castShadow = true;
    G.add(wm);
    this.twinkle = bulbs.map((b) => {
      const m = new THREE.Mesh(merge(b), new THREE.MeshBasicMaterial({ vertexColors: true }));
      G.add(m);
      return m;
    });
    // Ice on the water
    const ice: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const z = -15 - Math.pow(r.next(), 1.6) * 62,
        s = r.range(0.8, 2.6) * (1 + -z * 0.012),
        x = r.range(-42, 42);
      ice.push(
        place(new THREE.CylinderGeometry(s, s * 0.94, 0.26, 7 + ((r.next() * 3) | 0)), W, [x, 0.1, z], [0, r.range(0, 3), 0]),
        place(new THREE.CylinderGeometry(s * 0.95, s * 0.85, 0.2, 8), B, [x, -0.04, z], [0, r.range(0, 3), 0]),
      );
    }
    G.add(new THREE.Mesh(merge(ice), toon()));
    // Snowfall: points that wrap around in the shader, so nothing is moved from here
    const n = 420,
      pos = new Float32Array(n * 3),
      sz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([r.range(-17, 17), r.range(0, 11), r.range(-13, 9)], i * 3);
      sz[i] = r.range(0.045, 0.12);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
    const sm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: this.flakes, vh: this.flakeH },
      vertexShader:
        'attribute float sz; uniform float t; uniform float vh; void main(){ vec3 p=position; float s=sz*9.; p.y=mod(p.y-t*(.55+s*.5),11.); p.x=mod(p.x+17.+t*.35+sin(t*.8+position.z*3.)*.35,34.)-17.; p.z+=sin(t*.6+position.x*2.)*.3; vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(sz*vh*projectionMatrix[1][1]/-q.z*.5,1.5,14.); }',
      fragmentShader:
        'void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.28,d); if(a<.02) discard; gl_FragColor=vec4(1.,1.,1.,a*.9); }',
    });
    const sp = new THREE.Points(sg, sm);
    sp.frustumCulled = false;
    sp.renderOrder = 8;
    G.add(sp);
  }
  /** Screen height in pixels, for the size of the snowflakes. */
  flakeH = { value: 720 };
  private props(r: Rng): void {
    const R = this.tropics;
    this.root.add(R);
    // Islands on the horizon
    const isl: THREE.BufferGeometry[] = [];
    for (const [x, w, h] of [
      [62, 24, 4.6],
      [84, 30, 7],
      [-74, 26, 5],
      [-98, 30, 8],
    ]) {
      isl.push(blob([w, h, 4], [x, -0.4, -118], '#3f9d6a'));
      for (let i = 0; i < 9; i++)
        isl.push(
          blob(
            [r.range(2, 4.6), r.range(1.2, 2.6), 2],
            [x + r.range(-w, w) * 0.7, h * r.range(0.35, 0.8), -115],
            r.chance(0.5) ? '#4fb873' : '#58c07c',
            [0, 0, 0],
            8,
          ),
        );
      isl.push(blob([w * 1.04, 0.5, 5], [x, 0, -114], '#f3e2b5'));
    }
    const im = toon({ soft: 0.12 });
    this.far.push(im);
    R.add(new THREE.Mesh(merge(isl), im));
    // Palms
    const frondTex = canvasTex(256, 128, (c) => {
      for (let k = 0; k < 40; k++) {
        const u = k / 40,
          x = 4 + u * 240,
          l = 60 * Math.pow(Math.sin(Math.PI * (0.1 + u * 0.86)), 0.7);
        for (const s of [-1, 1]) {
          c.fillStyle = s < 0 ? (k % 2 ? '#4fb648' : '#5cc452') : k % 2 ? '#2f8f42' : '#379a47';
          c.beginPath();
          c.moveTo(x, 64);
          c.quadraticCurveTo(x + l * 0.35, 64 + s * l * 0.75, x + l * 0.62, 64 + s * l);
          c.quadraticCurveTo(x + l * 0.1, 64 + s * l * 0.5, x - 5, 64);
          c.fill();
        }
      }
      c.strokeStyle = '#a9d96a';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 64);
      c.lineTo(250, 64);
      c.stroke();
    });
    const uT = { value: 0 };
    this.sway.push(uT);
    const leafM = new THREE.MeshBasicMaterial({ map: frondTex, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true });
    this.tint.leaf.push(leafM);
    leafM.onBeforeCompile = (s) => {
      s.uniforms.uT = uT;
      s.vertexShader =
        'uniform float uT;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n float q=uv.x*uv.x; transformed.y+=sin(uT*1.6+position.x*.7+position.z)*.16*q; transformed.x+=sin(uT*1.1+position.z*.5)*.14*q;`,
        );
    };
    for (const [x, z, h, bend, sc] of [
      [-11.4, -6.6, 7.6, 0.9, 1.15],
      [12.4, -6.2, 8.4, -1.6, 1.2],
      [15.6, -8.4, 6, -1.1, 1],
      [-15.8, -8.2, 6.4, 1.4, 1],
      [19.5, -7.2, 7.4, 0.8, 1.1],
      [-20.5, -7, 8, -0.8, 1.15],
      [25, -9, 7, 1, 1.1],
      [-26, -9, 7.4, 1, 1.1],
    ]) {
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
        tm = new THREE.Mesh(merge([tg, ...nuts]), toon());
      tm.castShadow = true;
      R.add(tm, new THREE.Mesh(tm.geometry, ink('#4b3324')));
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
      const lm = new THREE.Mesh(merge(fr), leafM);
      R.add(lm);
    }
    // Beach umbrellas, towels, boards and a cool box
    const g: THREE.BufferGeometry[] = [];
    for (const [x, z, a, b] of [
      [-9.6, -7.2, '#ff5f6d', '#fff6ea'],
      [9.2, -7.6, '#2bb6c9', '#fff6ea'],
      [4.6, -8.3, '#ffb42e', '#fff6ea'],
    ] as [number, number, string, string][]) {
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
      g.push(
        cone,
        place(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), '#f4f4f4', [x + 0.1, 1.3, z], [0, 0, 0]),
        blob([0.07, 0.09, 0.07], [x - 0.06, 2.78, z], a, [0, 0, 0], 8),
        place(new THREE.BoxGeometry(1.9, 0.03, 0.9), a, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]),
        place(new THREE.BoxGeometry(1.9, 0.034, 0.16), b, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]),
      );
    }
    for (const [x, z, c, s] of [
      [-12.9, -7.2, '#ff8a3c', '#ffe9a8'],
      [-12.2, -7.4, '#39c0b0', '#ffffff'],
      [11.2, -7.6, '#f25c8a', '#ffe0ee'],
    ] as [number, number, string, string][])
      g.push(
        blob([0.3, 1.25, 0.05], [x, 1.2, z], c, [-0.12, 0, 0.06]),
        blob([0.05, 1.18, 0.056], [x, 1.2, z + 0.005], s, [-0.12, 0, 0.06]),
      );
    g.push(
      place(new THREE.BoxGeometry(0.8, 0.45, 0.5), '#e8494f', [6.4, 0.24, -7.4]),
      place(new THREE.BoxGeometry(0.84, 0.12, 0.54), '#ffffff', [6.4, 0.52, -7.4]),
    );
    const pm = new THREE.Mesh(merge(g), toon({ side: THREE.DoubleSide }));
    pm.castShadow = true;
    R.add(pm);
  }

  /** String lights behind the court and torches at the corners, for the evening and the night. */
  private lights(): void {
    const G = this.lampG,
      wood: THREE.BufferGeometry[] = [],
      bulbs: THREE.BufferGeometry[] = [],
      at: [number, number, number, number][] = [],
      glow = canvasTex(64, 64, (c) => {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,214,140,.95)');
        g.addColorStop(0.25, 'rgba(255,170,80,.42)');
        g.addColorStop(1, 'rgba(255,140,60,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
      });
    const xs = [-13.5, -4.6, 4.6, 13.5];
    for (const x of xs) wood.push(place(new THREE.CylinderGeometry(0.05, 0.07, 4.9, 8), '#7a5333', [x, 2.45, -8.5]));
    for (let k = 0; k < 3; k++)
      for (const [y0, sag] of [
        [4.8, 1],
        [4.8, 1.75],
      ]) {
        const a = xs[k],
          b = xs[k + 1],
          pt = (u: number): [number, number, number] => [a + (b - a) * u, y0 - sag * 4 * u * (1 - u), -8.5];
        wood.push(
          paint(
            new THREE.TubeGeometry(
              new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map((u) => new THREE.Vector3(...pt(u)))),
              16,
              0.014,
              4,
            ),
            '#3a2a22',
          ),
        );
        for (let i = 1; i < 9; i++) {
          const q = pt(i / 9);
          q[1] -= 0.09;
          bulbs.push(blob([0.075, 0.095, 0.075], q, ['#ffe9a8', '#ffd07a', '#ffb0a0'][i % 3], [0, 0, 0], 8));
          at.push([...q, 0.95]);
        }
      }
    for (const [x, z] of [
      [-9.5, -5.3],
      [9.5, -5.3],
      [-11.2, 2.2],
      [11.2, 2.2],
    ]) {
      wood.push(
        place(new THREE.CylinderGeometry(0.05, 0.035, 2, 8), '#8a5a35', [x, 1, z]),
        place(new THREE.CylinderGeometry(0.15, 0.08, 0.34, 10), '#5b3a22', [x, 2.1, z]),
      );
      const f = new THREE.Mesh(
        merge([
          blob([0.12, 0.28, 0.12], [0, 0.18, 0], '#ff9a2e', [0, 0, 0], 10),
          blob([0.07, 0.18, 0.07], [0, 0.12, 0.07], '#fff1a0', [0, 0, 0], 8),
        ]),
        new THREE.MeshBasicMaterial({ vertexColors: true }),
      );
      f.position.set(x, 2.26, z);
      this.flames.push(f);
      G.add(f);
      at.push([x, 2.45, z, 3.4]);
    }
    const wm = new THREE.Mesh(merge(wood), toon());
    wm.castShadow = true;
    G.add(wm, new THREE.Mesh(merge(bulbs), new THREE.MeshBasicMaterial({ vertexColors: true })));
    const add = { map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const,
      gm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(add), at.length),
      d = new THREE.Object3D();
    at.forEach(([x, y, z, s], i) => {
      d.position.set(x, y, z + 0.1);
      d.scale.setScalar(s);
      d.updateMatrix();
      gm.setMatrixAt(i, d.matrix);
    });
    gm.renderOrder = 7;
    gm.frustumCulled = false;
    G.add(gm);
    // Warm pools of light on the sand
    this.pool = new THREE.MeshBasicMaterial(add);
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.pool, 7);
    [
      [-9.5, -5, 9],
      [9.5, -5, 9],
      [-11.2, 2.4, 9],
      [11.2, 2.4, 9],
      [-4, -1, 17],
      [4, -1, 17],
      [0, 2, 16],
    ].forEach(([x, z, s], i) => {
      d.position.set(x, 0.021 + i * 0.0004, z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.set(s, s * 0.75, 1);
      d.updateMatrix();
      pool.setMatrixAt(i, d.matrix);
    });
    pool.renderOrder = 1;
    G.add(pool);
    this.root.add(G);
  }
  hour(h: Hour): void {
    const P = (this.pal = HOURS[h]),
      k = this.sky.uniforms,
      s = this.sea.uniforms,
      v = (u: { value: THREE.Vector3 }, c: C3): void => {
        u.value.set(...c);
      };
    v(k.lo, P.sky[0]);
    v(k.mid, P.sky[1]);
    v(k.hi, P.sky[2]);
    k.band.value.set(...P.band);
    v(k.orb, P.orb);
    k.orb.value.normalize();
    v(k.orbC, P.orbC);
    k.k.value.set(P.disc, P.glow, P.stars);
    v(s.a, P.sea[0]);
    v(s.b, P.sea[1]);
    v(s.g, P.sea[2]);
    v(s.h, P.sea[3]);
    v(s.foamC, P.foam);
    s.path.value.set(P.path[0], P.path[1], P.path[2], P.path[3]);
    s.pk.value = P.path[4];
    v(s.pathC, P.pathC);
    for (const n of ['sand', 'cloud', 'leaf'] as const) for (const m of this.tint[n]) m.color.setRGB(...P[n]);
    for (const m of this.far) m.uniforms.tint.value.setRGB(...P.far);
    this.rays.visible = P.rays > 0;
    this.lampG.visible = P.lamps > 0;
    this.pool.opacity = P.lamps;
    this.gulls.forEach((g) => {
      g.visible = h !== 'night';
    });
    this.palmShade.visible = h === 'beach';
    k.au.value = P.aurora ?? 0;
    const cold = h === 'snow';
    if (cold && !this.winter) this.frost();
    if (this.winter) this.winter.visible = cold;
    this.tropics.visible = this.wet.visible = this.boat.visible = !cold;
    const map = cold ? this.snowMap! : this.sandMap;
    if (this.ground.map !== map) {
      this.ground.map = map;
      this.ground.needsUpdate = true;
    }
  }
  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    if (this.winter?.visible) {
      this.flakes.value = t;
      this.twinkle.forEach((m, i) => {
        const on = Math.sin(t * 2.4 + i * Math.PI) > -0.2;
        (m.material as THREE.MeshBasicMaterial).color.setScalar(on ? 1.25 : 0.42);
      });
    }
    this.sea.uniforms.t.value = t;
    this.sky.uniforms.t.value = t;
    if (this.lampG.visible)
      this.flames.forEach((f, i) => {
        const q = t * 9 + i * 2;
        f.scale.set(1 + 0.1 * Math.sin(q * 1.3), 1 + 0.18 * Math.sin(q) + 0.1 * Math.sin(q * 2.3), 1);
        f.rotation.z = 0.12 * Math.sin(q * 0.7);
      });
    for (const s of this.sway) s.value = t;
    this.clouds.forEach((c, i) => {
      c.position.x += dt * (0.1 + (i % 3) * 0.04);
      if (c.position.x > 150) c.position.x = -150;
    });
    (this.rays.material as THREE.MeshBasicMaterial).opacity = 0.62 + 0.14 * Math.sin(t * 0.5);
    this.boat.position.x += dt * 0.35;
    this.boat.rotation.z = Math.sin(t * 0.8) * 0.04;
    if (this.boat.position.x > 80) this.boat.position.x = -80;
    this.gulls.forEach((g, i) => {
      const a = t * 0.12 + i * 0.5,
        f = Math.sin(t * 7 + i * 2) * (Math.sin(t * 0.7 + i) > 0 ? 0.5 : 0.08);
      g.position.set(-14 + i * 3 + Math.sin(a) * 22, 9.5 + i * 0.8 + Math.sin(a * 2.3), -26 - i * 3);
      g.rotation.y = Math.cos(a) > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.children[0].rotation.z = f;
      g.children[1].rotation.z = -f;
      g.scale.setScalar(0.8);
    });
  }
}
