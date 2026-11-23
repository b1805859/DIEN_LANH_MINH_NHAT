import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const out = 'output/mobile-service-priority-review/implementation';
const browser = await chromium.launch();
const results = [];
const page = await browser.newPage({ viewport: { width:390,height:844 }, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://localhost:3000', {waitUntil:'domcontentloaded'});
await page.locator('[data-home-three-scene][data-state="ready"]').waitFor({timeout:90000});
await page.evaluate(()=>document.fonts.ready);
const stage=page.locator('[data-home-three-scene]');
for(const width of [320,375,390,430,680]){
 await page.setViewportSize({width,height:844});await page.waitForTimeout(250);
 await page.evaluate(()=>scrollTo(0,0));
 const metrics=await page.evaluate(()=>{
  const get = part => document.querySelector(`[class*="${part}"]`);
  const rect = el => ({x:Math.round(el.getBoundingClientRect().left),y:Math.round(el.getBoundingClientRect().top+scrollY),w:Math.round(el.getBoundingClientRect().width),h:Math.round(el.getBoundingClientRect().height)});
  const reviews=[...document.querySelectorAll('[class*="mobileReviewCard"]')];
  return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,scene:rect(document.querySelector('.heroCanvasWrap')),chooserHidden:getComputedStyle(get('chooserSection')).display==='none',servicesHidden:getComputedStyle(get('servicesSection')).display==='none',steps:document.querySelectorAll('[class*="mobileProcessGrid"] > li').length,reviewCount:reviews.length,avatars:reviews.every(r=>{const i=r.querySelector('img');return i.complete&&i.naturalWidth>0}),reviewOrder:reviews.every(r=>{const ns=[r.querySelector('[class*="mobileReviewPerson"]'),r.querySelector('[class*="mobileReviewRating"]'),r.querySelector('blockquote')];return ns[0].getBoundingClientRect().bottom<=ns[1].getBoundingClientRect().top+1&&ns[1].getBoundingClientRect().bottom<=ns[2].getBoundingClientRect().top+1;}),process:rect(get('mobileProcess')),reviews:rect(get('mobileReviews'))};
 });
 assert.equal(metrics.overflow,false);assert.equal(metrics.chooserHidden,true);assert.equal(metrics.servicesHidden,true);assert.equal(metrics.steps,4);assert.equal(metrics.reviewCount,4);assert.equal(metrics.avatars,true);assert.equal(metrics.reviewOrder,true);assert(metrics.scene.y<150);assert.equal(metrics.scene.h,290);
 const details=page.locator('.mobileServiceActions a').last();
 assert(await details.evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a')===e;}),'Service details must not be covered');
 // Real screenshot retains the contact controls; clean crops below isolate the approved sections.
 if([320,390,430].includes(width))await page.screenshot({path:`${out}/${width}-top.png`});
 if(width===390){
  await page.addStyleTag({content:'[class*="floating-actions_zalo"],[class*="floating-actions_launcher"]{visibility:hidden!important}'});
  await page.locator('[class*="mobileProcess"]').first().screenshot({path:`${out}/390-process.png`});
  await page.locator('[class*="mobileReviews"]').first().screenshot({path:`${out}/390-reviews.png`});
 }
 results.push(metrics);
}
await page.setViewportSize({width:390,height:844});
await stage.getByRole('button',{name:'Vệ sinh máy giặt',exact:true}).click();
await page.waitForTimeout(100);
assert.equal(await stage.locator('.mobileServiceSummary h2').textContent(),'Vệ sinh máy giặt');
assert.equal(await stage.locator('.mobileServiceActions a').first().getAttribute('href'),'/contact?service=ve-sinh-may-giat#tu-van');
assert.equal(await stage.evaluate(e=>e.hero3d.getStats().mode),'washer-clean');
await stage.getByRole('button',{name:'Dịch vụ khác',exact:true}).click();
await stage.getByRole('button',{name:'Máy nước nóng',exact:true}).click();
assert.equal(await stage.locator('.mobileServiceSummary h2').textContent(),'Máy nước nóng');
assert.equal(await stage.locator('.mobileServiceActions a').last().getAttribute('href'),'/services/sua-lap-may-nuoc-nong-lanh-tam');
await stage.getByRole('button',{name:'Điện nước',exact:true}).click();
assert.equal(await stage.locator('.mobileServiceSummary h2').textContent(),'Sửa chữa điện nước');
await stage.getByRole('button',{name:'Sửa máy lạnh',exact:true}).click();
await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForTimeout(300);
await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`${out}/390-normal.png`});
await page.setViewportSize({width:1440,height:1000});await page.waitForTimeout(300);await page.evaluate(()=>scrollTo(0,0));
assert.equal(await page.locator('[class*="mobileHeroIntro"]').isVisible(),false);
assert.equal(await page.locator('[class*="mobileProcess"]').first().isVisible(),false);
assert.equal(await page.locator('[class*="mobileReviews"]').first().isVisible(),false);
assert.equal(await page.locator('[class*="chooserSection"]').isVisible(),true);
assert.equal(await page.locator('[class*="processPanel"]').isVisible(),true);
assert.equal(await page.locator('[class*="reviewsLayout"]').isVisible(),true);
await page.screenshot({path:`${out}/1440-top.png`});
assert.deepEqual(errors,[]);
const fallback=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await fallback.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=function(){return null;};});
await fallback.goto('http://localhost:3000',{waitUntil:'domcontentloaded'});
await fallback.locator('[data-home-three-scene][data-state="error"]').waitFor({timeout:60000});
await fallback.getByRole('button',{name:'Sửa tủ lạnh',exact:true}).click();
assert.equal(await fallback.locator('.mobileServiceSummary h2').textContent(),'Sửa chữa tủ lạnh');
assert.equal(await fallback.locator('.mobileServiceActions a').last().getAttribute('href'),'/services/sua-tu-lanh');
await fallback.close();
await fs.writeFile(`${out}/verification.json`,JSON.stringify({results,desktop:'passed',interactions:'passed',pageErrors:errors},null,2));
console.log(JSON.stringify({widths:results.map(r=>r.width),desktop:'passed',interactions:'passed',avatars:'4 loaded',pageErrors:errors}));
await browser.close();
