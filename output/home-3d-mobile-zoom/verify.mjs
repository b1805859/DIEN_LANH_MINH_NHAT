import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://localhost:3000/?t=0',{waitUntil:'domcontentloaded'});
await page.locator('[data-home-three-scene][data-state=ready]').waitFor({timeout:90000});
const results=[];
for(const width of [320,375,390,430,680,768,1440]){
 await page.setViewportSize({width,height:900});
 await page.waitForTimeout(150);
 await page.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.renderAt(0));
 const result=await page.evaluate(()=>({width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,canvasWidth:document.querySelector('.heroCanvasWrap').clientWidth,pins:[...document.querySelectorAll('.calloutPin')].map(e=>({label:e.textContent.trim(),visible:getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'})),stats:document.querySelector('[data-home-three-scene]').hero3d.getStats()}));
 assert.equal(result.overflow,false);assert.equal(result.pins.length,3);assert(result.pins.every(p=>p.visible));assert(result.stats.render.triangles>0);
 await page.locator('.heroCanvasWrap').screenshot({path:`output/home-3d-mobile-zoom/after-${width}.png`});
 results.push(result);console.log(`Verified ${width}px`);
}
await page.setViewportSize({width:390,height:844});
for(const name of ['Sửa máy lạnh','Sửa máy giặt','Sửa tủ lạnh']){
 await page.getByRole('button',{name,exact:true}).click();
 await page.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.renderAt(0));
 assert.notEqual(await page.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.getStats().mode),'overview');
}
assert.deepEqual(errors,[]);
await fs.writeFile('output/home-3d-mobile-zoom/verification.json',JSON.stringify({results,interactions:'passed',errors},null,2));
await browser.close();
