// Measures real frame cost on this machine's GPU. Usage: node tools/perf.ts [query] [WxH]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [query = 'demo=1&seed=7', size = '1366x768'] = process.argv.slice(2),
  [width, height] = size.split('x').map(Number);
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage({ viewport: { width, height } });
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1&' + query);
await pg.waitForFunction('window.__cap');
console.log(
  await pg.evaluate(
    `(()=>{const v=__cap.view,g=v.gl.getContext(),px=new Uint8Array(4),fin=()=>g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);const run=(n)=>{const a=[];let cpu=0;for(let i=0;i<n;i++){const t=performance.now();__cap.advance(1/60);cpu+=performance.now()-t;fin();a.push(performance.now()-t)}a.sort((x,y)=>x-y);return {median:+a[n>>1].toFixed(1),p95:+a[(n*.95)|0].toFixed(1),js:+(cpu/n).toFixed(1)}};run(60);const full=run(240),info={calls:v.gl.info.render.calls,tris:v.gl.info.render.triangles};v.setShadows(false);run(30);const noShadow=run(150);v.setShadows(true);v.gl.setPixelRatio(.7);v.resize(innerWidth,innerHeight);run(30);const lowRes=run(150);const e=g.getExtension('WEBGL_debug_renderer_info');return JSON.stringify({gpu:g.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0,60),full,noShadow,lowRes,info})})()`,
  ),
);
await br.close();
