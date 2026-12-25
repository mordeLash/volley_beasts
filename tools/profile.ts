// Frame cost by scene part. Usage: node tools/profile.ts [query]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }),
  pg = await br.newPage({ viewport: { width: 1366, height: 768 } });
await pg.goto(pathToFileURL(resolve('dist/index.html')).href + '?capture=1&' + (process.argv[2] ?? 'demo=1&seed=7'));
await pg.waitForFunction('window.__cap');
console.log(
  await pg.evaluate(`(()=>{const v=__cap.view,g=v.gl.getContext(),px=new Uint8Array(4);let cpu=0;const run=(n)=>{const a=[];cpu=0;for(let i=0;i<n;i++){const t=performance.now();__cap.advance(1/60);cpu+=performance.now()-t;g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);a.push(performance.now()-t)}a.sort((x,y)=>x-y);return a[n>>1]};run(260);const out={};const base=run(120);out.all=+base.toFixed(1);out.js=+(cpu/120).toFixed(1);
const hide=(name,objs)=>{objs.forEach(o=>o.__v=o.visible);const f=v.gl.render.bind(v.gl);v.gl.render=(s,c)=>{objs.forEach(o=>o.visible=false);f(s,c)};const t=run(60);delete v.gl.render;v.gl.render=f;objs.forEach(o=>o.visible=true);out['-'+name]=+(run(30)-t).toFixed(1)};
hide('crowd',[v.crowd.root]);hide('beasts',v.rigs.map(r=>r.root));v.beach.root.children.forEach((c,i)=>{const n=c.material?.type+':'+(c.geometry?.type??'')+':'+i;if(c.isMesh||c.isGroup)hide(n,[c])});v.setShadows(false);out.noShadow=+(base-run(60)).toFixed(1);return JSON.stringify(out)})()`),
);
await br.close();
