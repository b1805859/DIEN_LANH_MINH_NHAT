import { chromium } from 'playwright';
const b=await chromium.launch();
const p=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
await p.goto('http://localhost:3000',{waitUntil:'domcontentloaded'});
await p.locator('[data-home-three-scene][data-state=ready]').waitFor({timeout:90000});
for(const width of [320,390,430,680]) {
 await p.setViewportSize({width,height:844});
 await p.evaluate(()=>{
  const root=document.querySelector('[data-home-three-scene]');const w=root.querySelector('.heroCanvasWrap');
  const f=Math.max(.9,1.18/(w.clientWidth/w.clientHeight));
  const target=[.32,1.22,-.05];const pos=[.42,2.04,10.6].map((v,i)=>target[i]+(v-target[i])*f);
  root.hero3d.inspectView(pos,target);
 });
 await p.locator('.heroCanvasWrap').screenshot({path:`output/home-3d-mobile-zoom/preview-${width}.png`});
}
await b.close();
