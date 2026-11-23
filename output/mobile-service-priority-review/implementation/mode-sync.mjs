import {chromium} from 'playwright';import assert from 'node:assert/strict';
const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
let release;const gate=new Promise(r=>release=r);await p.route('**/models/**',async route=>{await gate;await route.continue();});
await p.goto('http://localhost:3000',{waitUntil:'domcontentloaded'});
await p.locator('[data-home-three-scene][data-state="loading"]').waitFor();
const btn=p.getByRole('button',{name:'Vệ sinh máy giặt',exact:true});
// Retry the click until hydration is observable through the changed summary.
await btn.click();if(await p.locator('.mobileServiceSummary h2').textContent()!=='Vệ sinh máy giặt'){await p.waitForTimeout(1000);await btn.click();}
assert.equal(await p.locator('.mobileServiceSummary h2').textContent(),'Vệ sinh máy giặt');release();
await p.locator('[data-home-three-scene][data-state="ready"]').waitFor({timeout:90000});
assert.equal(await p.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.getStats().mode),'washer-clean');
await p.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.focus('overview'));
await p.waitForTimeout(400);
await p.getByRole('button',{name:'Xem Tủ lạnh trong không gian 3D',exact:true}).click();
assert.equal(await p.locator('.mobileServiceSummary h2').textContent(),'Sửa chữa tủ lạnh');
assert.equal(await p.locator('.mobileServiceActions a').last().getAttribute('href'),'/services/sua-tu-lanh');
await p.getByRole('button',{name:'Sửa máy lạnh',exact:true}).click();
await p.locator('[data-home-three-scene]').evaluate(e=>e.hero3d.focus('overview'));
await p.waitForTimeout(500);
const canvas=p.locator('[data-home-three-scene] canvas');
const rect=await canvas.boundingBox();
await p.mouse.move(rect.x+245,rect.y+145);await p.waitForTimeout(300);
await p.mouse.down();await p.mouse.up();
assert.equal(await p.locator('.mobileServiceSummary h2').textContent(),'Sửa chữa tủ lạnh');
console.log('Loading selection replay and appliance-summary synchronization: passed');await b.close();
