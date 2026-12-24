import * as THREE from 'three';
import { COURT } from '../sim/constants.ts';
import { Rng } from '../core/math.ts';
import { toon, ink, merge, place, blob, paint, canvasTex, SUN } from './toon.ts';

const TAU = Math.PI * 2;
/** The beach: sky, painted clouds, sea, sand, palms, court and net. */
export class Beach {
  root = new THREE.Group(); netG = new THREE.Group(); private sea: THREE.ShaderMaterial; private sway: { value: number }[] = [];
  private clouds: THREE.Mesh[] = []; private net: THREE.PlaneGeometry; private bump = { y: 0, z: 0, a: 0, v: 0 }; private tape: THREE.Mesh; private bottom: THREE.Mesh;
  private boat: THREE.Object3D; private rays!: THREE.Mesh; private gulls: THREE.Group[] = []; sunLight: THREE.DirectionalLight; private catcher!: THREE.Mesh; private t = 0;

  constructor(shadows: boolean) {
    const R = this.root, r = new Rng(12);
    // Sky
    const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; void main(){ float h=max(normalize(d).y,0.); vec3 c=mix(vec3(.58,.86,1.),vec3(.16,.52,.93),smoothstep(0.,.13,h)); c=mix(c,vec3(.035,.20,.68),smoothstep(.08,.42,h));
        float s=max(dot(normalize(d),normalize(vec3(-.62,.42,-1.))),0.); c+=vec3(1.,.9,.7)*(pow(s,60.)*.5+pow(s,7.)*.16); gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }` })); sky.renderOrder = 5; R.add(sky);
    // Clouds
    const cloud = (seed: number, w: number, h: number, tall: number): THREE.CanvasTexture => canvasTex(w, h, (c) => {
      const q = new Rng(seed), cs: [number, number, number][] = [], base = h * 0.93;
      const humps = Array.from({ length: 4 + ((q.next() * 3) | 0) }, () => ({ x: q.range(0.2, 0.8) * w, s: q.range(0.09, 0.2) * w, h: q.range(0.35, 1) * tall * h })); humps[0].h = tall * h; humps[0].x = q.range(0.38, 0.62) * w;
      for (let i = 0; i < 330; i++) {
        const x = q.range(0.07, 0.93) * w, env = Math.max(h * 0.1, ...humps.map((m) => m.h * Math.exp(-(((x - m.x) / m.s) ** 2)))) * Math.min(1, Math.min(x, w - x) / (w * 0.16));
        const u = Math.pow(q.next(), 0.6), y = base - u * env, rr = (0.024 + 0.05 * q.next() * (1.15 - u * 0.65)) * w; cs.push([x, Math.min(y, base - rr * 0.25), rr]);
      }
      cs.sort((a, b) => a[1] - b[1]);
      const pass = (col: string, k: number, o: number, keep = 1): void => { c.fillStyle = col; cs.forEach(([x, y, s], i) => { if ((i * 7919) % 100 > keep * 100) return; c.beginPath(); c.arc(x - s * o, y - s * o * 1.15, s * k, 0, TAU); c.fill(); }); };
      pass('#a9cdf0', 1, 0); c.globalCompositeOperation = 'source-atop';
      // Painter's order from the top down, so every puff overlaps the one behind it with its own lit edge.
      for (const [x, y, s] of cs) {
        c.fillStyle = '#b9d8f4'; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
        c.fillStyle = '#e3f1fd'; c.beginPath(); c.arc(x - s * 0.1, y - s * 0.13, s * 0.92, 0, TAU); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x - s * 0.2, y - s * 0.24, s * 0.76, 0, TAU); c.fill();
      }
      let g = c.createLinearGradient(0, h * 0.35, 0, h); g.addColorStop(0, 'rgba(120,180,235,0)'); g.addColorStop(1, 'rgba(125,190,240,.75)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'destination-out'; g = c.createLinearGradient(0, h * 0.72, 0, h * 0.97); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    const T = [cloud(3, 1024, 640, 0.86), cloud(8, 1024, 420, 0.62), cloud(21, 1024, 512, 0.75)];
    for (const [k, x, y, z, w, h] of [[0, 30, 14, -130, 56, 35], [2, -42, 11, -134, 54, 27], [1, -8, 7, -140, 60, 20], [1, 78, 8, -138, 62, 21], [2, 112, 14, -128, 60, 30], [1, -96, 8, -138, 70, 22], [0, -112, 15, -132, 60, 38]] as number[][]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: T[k], transparent: true, depthWrite: false })); m.position.set(x, y - 2, z); m.renderOrder = -9; R.add(m); this.clouds.push(m);
    }
    // Sun glare and rays from the top left
    const ray = canvasTex(512, 512, (c) => { c.translate(110, 90); let g = c.createRadialGradient(0, 0, 0, 0, 0, 230); g.addColorStop(0, 'rgba(255,250,230,.95)'); g.addColorStop(0.18, 'rgba(255,240,200,.42)'); g.addColorStop(1, 'rgba(255,235,190,0)'); c.fillStyle = g; c.fillRect(-110, -90, 512, 512); for (const [a, w, l, o] of [[0.35, 0.05, 420, 0.3], [0.62, 0.09, 470, 0.22], [0.9, 0.035, 440, 0.34], [1.12, 0.07, 400, 0.2], [0.12, 0.03, 360, 0.2], [1.4, 0.04, 330, 0.2]]) { g = c.createRadialGradient(0, 0, 20, 0, 0, l); g.addColorStop(0, `rgba(255,248,220,${o})`); g.addColorStop(1, 'rgba(255,248,220,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, l, a - w, a + w); c.fill(); } });
    this.rays = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), new THREE.MeshBasicMaterial({ map: ray, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.8 })); this.rays.position.set(-17, 9, -58); this.rays.renderOrder = 4; R.add(this.rays);
    // Sea
    const nd = new Uint8Array(64 * 64); for (let i = 0; i < nd.length; i++) nd[i] = (r.next() * 256) | 0;
    const nz = new THREE.DataTexture(nd, 64, 64, THREE.RedFormat); nz.wrapS = nz.wrapT = THREE.RepeatWrapping; nz.magFilter = nz.minFilter = THREE.LinearFilter; nz.needsUpdate = true;
    this.sea = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, nz: { value: nz } }, vertexShader: 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: `uniform float t; varying vec3 p;
        uniform sampler2D nz; float n(vec2 q){ vec2 i=floor(q),f=q-i; f=f*f*(3.-2.*f); return texture2D(nz,(i+f+.5)/64.).r; }
        void main(){ float d=-p.z-10.5; float sh=n(vec2(p.x*.12,1.))*1.8+sin(p.x*.22+t*.35)*.5+sin(t*.7)*.55; float e=d-sh;
          vec3 c=mix(vec3(.42,.93,.86),vec3(.05,.72,.82),smoothstep(0.,9.,e)); c=mix(c,vec3(.02,.42,.78),smoothstep(6.,45.,e)); c=mix(c,vec3(.03,.27,.66),smoothstep(40.,130.,e));
          float s=1./(1.+e*.045); float w=n(vec2(p.x*.55*s+t*.25,p.z*2.4*s-t*.5)); c=mix(c,c*1.28+.03,smoothstep(.58,.64,w)*.55); c=mix(c,c*.84,smoothstep(.36,.30,w)*.4);
          float gl=(p.x+16.-e*.25)/(9.+e*.35); float sp=n(vec2(p.x*1.7*s-t*.6,p.z*7.*s+t)); c+=vec3(1.,.98,.9)*smoothstep(.86,.9,sp)*exp(-gl*gl)*1.1;
          float f=n(vec2(p.x*1.2,p.z*1.7+t*.4)); float foam=smoothstep(.75,.2,e)+smoothstep(.55,.62,f)*smoothstep(2.6,.8,e)+smoothstep(.10,.0,abs(e-3.6-f*1.4-sin(t*.7+1.)*.5))*.7; c=mix(c,vec3(1.),clamp(foam,0.,1.)*.93);
          if(e<.04) discard; gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
          }` });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(420, 160, 60, 40), this.sea); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.012, -88.5); sea.renderOrder = -7; R.add(sea);
    // Sand
    const sandTex = canvasTex(512, 512, (c, w, h) => {
      c.fillStyle = '#f7e8c6'; c.fillRect(0, 0, w, h); const q = new Rng(4);
      for (let i = 0; i < 70; i++) { const x = q.range(0, w), y = q.range(0, h), s = q.range(14, 60); c.fillStyle = q.chance(0.5) ? 'rgba(236,212,166,.28)' : 'rgba(255,248,226,.42)'; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { c.beginPath(); c.ellipse(x + dx, y + dy, s * 1.6, s * 0.42, 0, 0, TAU); c.fill(); } }
      for (let i = 0; i < 2600; i++) { c.fillStyle = q.chance(0.6) ? 'rgba(206,172,118,.4)' : 'rgba(255,255,255,.75)'; c.fillRect(q.range(0, w), q.range(0, h), q.range(1, 2.4), 1.2); }
    }, [26, 12]);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(180, 60), new THREE.MeshBasicMaterial({ map: sandTex })); sand.rotation.x = -Math.PI / 2; sand.position.z = 14; sand.renderOrder = -8; R.add(sand);
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(180, 4), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(4, 64, (c) => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(176,140,96,.62)'); g.addColorStop(1, 'rgba(200,165,115,0)'); c.fillStyle = g; c.fillRect(0, 0, 4, 64); }) })); wet.rotation.x = -Math.PI / 2; wet.position.set(0, 0.006, -9.6); wet.renderOrder = -8; R.add(wet);
    // Court lines: blue webbing pinned to the sand
    const L = COURT.halfL, W = COURT.halfW, ln = (w: number, h: number, x: number, z: number): THREE.BufferGeometry => place(new THREE.PlaneGeometry(w, h), '#1c62d6', [x, 0.014, z], [-Math.PI / 2, 0, 0]);
    R.add(new THREE.Mesh(merge([ln(L * 2 + 0.1, 0.09, 0, W), ln(L * 2 + 0.1, 0.07, 0, -W), ln(0.09, W * 2, L, 0), ln(0.09, W * 2, -L, 0)]), new THREE.MeshBasicMaterial({ vertexColors: true })));
    // Palm shadows reaching in from the front corner
    const shade = canvasTex(512, 256, (c) => { c.strokeStyle = c.fillStyle = 'rgba(70,96,160,.42)'; for (const [ox, oy, a0] of [[500, 235, 3.35], [505, 120, 3.0], [470, 262, 3.9]]) { for (let k = 0; k < 34; k++) { const u = k / 34, x = ox + Math.cos(a0) * u * 420, y = oy + Math.sin(a0) * u * 420 + u * u * 60, l = 92 * Math.sin(Math.PI * (0.12 + u * 0.85)); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - l * 0.5, y + s * l * 0.32, x - l * 0.95, y + s * l * 0.46); c.quadraticCurveTo(x - l * 0.4, y + s * l * 0.12, x - 7, y); c.fill(); } } } });
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.4), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); ps.rotation.x = -Math.PI / 2; ps.position.set(8.6, 0.018, 7.2); R.add(ps);

    this.props(r);

    // Net
    const N = this.netG; R.add(N);
    const netTex = canvasTex(64, 64, (c) => { c.strokeStyle = '#2b3350'; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64); }, [COURT.postZ * 2 * 7, 7]);
    this.net = new THREE.PlaneGeometry(COURT.postZ * 2, COURT.netH - COURT.netBottom, 40, 8); this.net.rotateY(Math.PI / 2); this.net.translate(0, (COURT.netH + COURT.netBottom) / 2, 0); this.net.userData.base = (this.net.attributes.position.array as Float32Array).slice();
    const netM = new THREE.Mesh(this.net, new THREE.MeshBasicMaterial({ map: netTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide })); N.add(netM);
    const band = (h: number, c: string, y: number): THREE.Mesh => { const m = new THREE.Mesh(paint(new THREE.BoxGeometry(0.03, h, COURT.postZ * 2, 1, 1, 40), c), toon()); m.position.y = y; m.castShadow = true; m.geometry.userData.base = (m.geometry.attributes.position.array as Float32Array).slice(); N.add(m); return m; };
    this.tape = band(0.085, '#ffffff', COURT.netH - 0.02); this.bottom = band(0.06, '#2f6fdf', COURT.netBottom);
    const posts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      posts.push(place(new THREE.CylinderGeometry(0.07, 0.08, COURT.netH + 0.12, 12), '#e9eef5', [0, (COURT.netH + 0.12) / 2, s * COURT.postZ]), place(new THREE.CylinderGeometry(0.125, 0.125, 1.3, 14), '#ffb52e', [0, 0.68, s * COURT.postZ]), blob([0.1, 0.07, 0.1], [0, COURT.netH + 0.13, s * COURT.postZ], '#ffb52e'));
      for (let k = 0; k < 8; k++) posts.push(place(new THREE.CylinderGeometry(0.018, 0.018, 0.235, 6), k % 2 ? '#ffffff' : '#f0364a', [0, COURT.netBottom + 0.118 + k * 0.235, s * COURT.antennaZ]));
    }
    const pg = merge(posts), pm = new THREE.Mesh(pg, toon()); pm.castShadow = true; N.add(pm, new THREE.Mesh(pg, ink('#4a3a3a')));

    // Sun shadow, caught by one transparent sheet
    this.sunLight = new THREE.DirectionalLight('#fff', 1); const l = this.sunLight; l.position.copy(SUN).multiplyScalar(24); R.add(l, l.target);
    {
      l.castShadow = shadows; l.shadow.mapSize.set(1536, 1024); const c = l.shadow.camera; c.left = -13; c.right = 13; c.top = 9; c.bottom = -8; c.near = 4; c.far = 46; l.shadow.radius = 1.5;
      const catcher = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), new THREE.ShadowMaterial({ color: '#3f57a6', opacity: 0.42, depthWrite: false })); catcher.rotation.x = -Math.PI / 2; catcher.position.set(0, 0.02, 0); catcher.receiveShadow = true; R.add(catcher); this.catcher = catcher; catcher.visible = shadows;
    }
    // Sail boat and gulls
    const sail = new THREE.Shape(); sail.moveTo(0, 0); sail.lineTo(0, 6); sail.quadraticCurveTo(3.4, 2.4, 3.6, 0); const jib = new THREE.Shape(); jib.moveTo(-0.3, 0.2); jib.lineTo(-0.3, 5); jib.quadraticCurveTo(-2, 1.6, -2.4, 0.2);
    const bg = merge([place(new THREE.ShapeGeometry(sail), '#ffffff', [0, 1, 0]), place(new THREE.ShapeGeometry(jib), '#ff6b5e', [0, 1, 0]), blob([3.2, 0.7, 0.8], [0.4, 0.5, 0], '#e84f4f')]);
    this.boat = new THREE.Mesh(bg, toon({ side: THREE.DoubleSide })); this.boat.position.set(-26, 0, -82); R.add(this.boat);
    const wing = (s: number): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.14, 0, 0, -0.16, s * 0.6, 0.12, -0.04, s * 0.6, 0.12, -0.04, 0, 0, -0.16, s * 1.15, 0, -0.2], 3)); g.computeVertexNormals(); return paint(g, '#ffffff'); };
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); g.add(new THREE.Mesh(wing(1), m), new THREE.Mesh(wing(-1), m), new THREE.Mesh(blob([0.09, 0.08, 0.3], [0, 0, 0], '#f4f7fb', [0, 0, 0], 8), m)); R.add(g); this.gulls.push(g); }
  }

  private props(r: Rng): void {
    const R = this.root;
    // Islands on the horizon
    const isl: THREE.BufferGeometry[] = []; for (const [x, w, h] of [[62, 24, 4.6], [84, 30, 7], [-74, 26, 5], [-98, 30, 8]]) { isl.push(blob([w, h, 4], [x, -0.4, -118], '#3f9d6a')); for (let i = 0; i < 9; i++) isl.push(blob([r.range(2, 4.6), r.range(1.2, 2.6), 2], [x + r.range(-w, w) * 0.7, h * r.range(0.35, 0.8), -115], r.chance(0.5) ? '#4fb873' : '#58c07c', [0, 0, 0], 8)); isl.push(blob([w * 1.04, 0.5, 5], [x, 0, -114], '#f3e2b5')); }
    R.add(new THREE.Mesh(merge(isl), toon({ soft: 0.12 })));
    // Palms
    const frondTex = canvasTex(256, 128, (c) => { for (let k = 0; k < 40; k++) { const u = k / 40, x = 4 + u * 240, l = 60 * Math.pow(Math.sin(Math.PI * (0.1 + u * 0.86)), 0.7); for (const s of [-1, 1]) { c.fillStyle = s < 0 ? (k % 2 ? '#4fb648' : '#5cc452') : k % 2 ? '#2f8f42' : '#379a47'; c.beginPath(); c.moveTo(x, 64); c.quadraticCurveTo(x + l * 0.35, 64 + s * l * 0.75, x + l * 0.62, 64 + s * l); c.quadraticCurveTo(x + l * 0.1, 64 + s * l * 0.5, x - 5, 64); c.fill(); } } c.strokeStyle = '#a9d96a'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 64); c.lineTo(250, 64); c.stroke(); });
    const uT = { value: 0 }; this.sway.push(uT);
    const leafM = new THREE.MeshBasicMaterial({ map: frondTex, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true });
    leafM.onBeforeCompile = (s) => { s.uniforms.uT = uT; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n float q=uv.x*uv.x; transformed.y+=sin(uT*1.6+position.x*.7+position.z)*.16*q; transformed.x+=sin(uT*1.1+position.z*.5)*.14*q;`); };
    for (const [x, z, h, bend, sc] of [[-11.4, -6.6, 7.6, 0.9, 1.15], [12.4, -6.2, 8.4, -1.6, 1.2], [15.6, -8.4, 6, -1.1, 1], [-15.8, -8.2, 6.4, 1.4, 1], [19.5, -7.2, 7.4, 0.8, 1.1], [-20.5, -7, 8, -0.8, 1.15], [25, -9, 7, 1, 1.1], [-26, -9, 7.4, 1, 1.1]]) {
      const tr = new THREE.CatmullRomCurve3([[0, 0], [0.12, 0.3], [0.45, 0.65], [1, 1]].map(([b, y]) => new THREE.Vector3(x + bend * b, y * h, z))), tg = new THREE.TubeGeometry(tr, 22, 0.2 * sc, 9), p = tg.attributes.position;
      for (let i = 0; i < p.count; i++) { const ring = (i / 10) | 0, u = ring / 22, cx = tr.getPoint(u), k = (1.25 - u * 0.55 + (ring % 2 ? 0.07 : 0)) * (u < 0.06 ? 1.25 : 1); p.setXYZ(i, cx.x + (p.getX(i) - cx.x) * k, p.getY(i), cx.z + (p.getZ(i) - cx.z) * k); }
      paint(tg, (_x, y) => (Math.floor((y / h) * 22) % 2 ? '#b98d62' : '#a67a52'));
      const top = tr.getPoint(1), nuts = [0, 2.1, 4.2].map((a) => blob([0.17, 0.19, 0.17], [top.x + Math.cos(a) * 0.24, top.y - 0.2, top.z + Math.sin(a) * 0.24], '#7a5132', [0, 0, 0], 8)), tm = new THREE.Mesh(merge([tg, ...nuts]), toon()); tm.castShadow = true; R.add(tm, new THREE.Mesh(tm.geometry, ink('#4b3324')));
      const fr: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 13; k++) {
        const g = new THREE.PlaneGeometry(1, 1, 9, 2), q = g.attributes.position, a = (k / 13) * TAU + r.range(-0.2, 0.2), l = r.range(2.5, 3.3) * sc, up = k % 3 === 0 ? 1.15 : k % 3 === 1 ? 0.65 : 0.2, uv = g.attributes.uv, cs = new Float32Array(q.count * 3);
        for (let i = 0; i < q.count; i++) { const u = uv.getX(i), v = uv.getY(i) - 0.5, d = l * u * (1 - 0.18 * u), w = v * 1.25 * sc; q.setXYZ(i, top.x + Math.cos(a) * d - Math.sin(a) * w, top.y + l * (up * u - (0.55 + up * 0.75) * u * u) - Math.abs(v) * 0.5, top.z + Math.sin(a) * d + Math.cos(a) * w); const b = 0.62 + 0.38 * Math.min(1, up + 0.25) + u * 0.12; cs.set([b, b, b * 0.92], i * 3); }
        g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); fr.push(g);
      }
      const lm = new THREE.Mesh(merge(fr), leafM); R.add(lm);
    }
    // Beach umbrellas, towels, boards and a cool box
    const g: THREE.BufferGeometry[] = [];
    for (const [x, z, a, b] of [[-9.6, -7.2, '#ff5f6d', '#fff6ea'], [9.2, -7.6, '#2bb6c9', '#fff6ea'], [4.6, -8.3, '#ffb42e', '#fff6ea']] as [number, number, string, string][]) {
      const cone = new THREE.ConeGeometry(1.5, 0.75, 16, 1, true).toNonIndexed(), n = cone.attributes.position.count, cs = new Float32Array(n * 3), c1 = new THREE.Color(a), c2 = new THREE.Color(b);
      for (let i = 0; i < n; i++) { const p = cone.attributes.position, t = Math.floor(i / 3) * 3, cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3, c = Math.floor(((Math.atan2(cz, cx) + TAU) / TAU) * 8) % 2 ? c1 : c2; cs.set([c.r, c.g, c.b], i * 3); }
      cone.setAttribute('color', new THREE.BufferAttribute(cs, 3)); cone.rotateZ(0.16); cone.translate(x, 2.35, z);
      g.push(cone, place(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), '#f4f4f4', [x + 0.1, 1.3, z], [0, 0, 0]), blob([0.07, 0.09, 0.07], [x - 0.06, 2.78, z], a, [0, 0, 0], 8), place(new THREE.BoxGeometry(1.9, 0.03, 0.9), a, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]), place(new THREE.BoxGeometry(1.9, 0.034, 0.16), b, [x + 0.5, 0.02, z + 0.5], [0, 0.25, 0]));
    }
    for (const [x, z, c, s] of [[-12.9, -7.2, '#ff8a3c', '#ffe9a8'], [-12.2, -7.4, '#39c0b0', '#ffffff'], [11.2, -7.6, '#f25c8a', '#ffe0ee']] as [number, number, string, string][]) g.push(blob([0.3, 1.25, 0.05], [x, 1.2, z], c, [-0.12, 0, 0.06]), blob([0.05, 1.18, 0.056], [x, 1.2, z + 0.005], s, [-0.12, 0, 0.06]));
    g.push(place(new THREE.BoxGeometry(0.8, 0.45, 0.5), '#e8494f', [6.4, 0.24, -7.4]), place(new THREE.BoxGeometry(0.84, 0.12, 0.54), '#ffffff', [6.4, 0.52, -7.4]));
    const pm = new THREE.Mesh(merge(g), toon({ side: THREE.DoubleSide })); pm.castShadow = true; R.add(pm);
  }

  setShadows(on: boolean): void { this.sunLight.castShadow = on; this.catcher.visible = on; }
  /** The net gives where the ball pushes into it and wobbles back. */
  poke(y: number, z: number, vx: number): void { this.bump.y = y; this.bump.z = z; this.bump.v += vx; }
  update(dt: number, ball: { x: number; y: number; z: number }, touching: number): void {
    this.t += dt; const t = this.t; this.sea.uniforms.t.value = t; for (const s of this.sway) s.value = t;
    this.clouds.forEach((c, i) => { c.position.x += dt * (0.1 + (i % 3) * 0.04); if (c.position.x > 150) c.position.x = -150; });
    (this.rays.material as THREE.MeshBasicMaterial).opacity = 0.62 + 0.14 * Math.sin(t * 0.5); this.boat.position.x += dt * 0.35; this.boat.rotation.z = Math.sin(t * 0.8) * 0.04; if (this.boat.position.x > 80) this.boat.position.x = -80;
    this.gulls.forEach((g, i) => { const a = t * 0.12 + i * 0.5, f = Math.sin(t * 7 + i * 2) * (Math.sin(t * 0.7 + i) > 0 ? 0.5 : 0.08); g.position.set(-14 + i * 3 + Math.sin(a) * 22, 9.5 + i * 0.8 + Math.sin(a * 2.3), -26 - i * 3); g.rotation.y = Math.cos(a) > 0 ? Math.PI / 2 : -Math.PI / 2; g.children[0].rotation.z = f; g.children[1].rotation.z = -f; g.scale.setScalar(0.8); });
    const b = this.bump;
    if (touching) { b.a = touching; b.v = 0; b.y += (ball.y - b.y) * 0.5; b.z += (ball.z - b.z) * 0.5; } else { b.v += (-190 * b.a - 7 * b.v) * dt; b.a += b.v * dt; }
    if (Math.abs(b.a) > 0.002 || Math.abs(b.v) > 0.05 || this.net.userData.moved) {
      this.net.userData.moved = Math.abs(b.a) > 0.002 || Math.abs(b.v) > 0.05;
      for (const g of [this.net, this.tape.geometry, this.bottom.geometry] as THREE.BufferGeometry[]) {
        const p = g.attributes.position as THREE.BufferAttribute, o = g.userData.base as Float32Array, dy = g === this.net ? 0 : g === this.tape.geometry ? COURT.netH - 0.02 : COURT.netBottom;
        for (let i = 0; i < p.count; i++) { const y = o[i * 3 + 1] + dy, z = o[i * 3 + 2], e = Math.exp(-((z - b.z) ** 2) / 0.9 - ((y - b.y) ** 2) / 0.35) * (y > COURT.netH - 0.1 ? 0.35 : 1) * Math.max(0, 1 - Math.abs(z / COURT.postZ) ** 6); p.setX(i, o[i * 3] + b.a * e); }
        p.needsUpdate = true;
      }
    }
  }
}
