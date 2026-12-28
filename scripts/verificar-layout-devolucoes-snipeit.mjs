import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[],diagnostics=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')diagnostics.push(m.text())});page.on('requestfailed',r=>diagnostics.push(r.url()+': '+r.failure()?.errorText));
 const html=await readFile('/tmp/insp-returns-review/index.html','utf8');
 await page.route('**/*',async route=>{if(route.request().resourceType()==='document')return route.fulfill({contentType:'text/html',body:html});if(route.request().method()==='GET'&&['stylesheet','image','font','script'].includes(route.request().resourceType()))return route.fulfill({response:await route.fetch()});return route.abort();});
 await page.goto('http://10.72.48.52:8000/hardware/insp-devolucoes?insp-review=1',{waitUntil:'networkidle'});
 assert.equal(await page.evaluate(()=>typeof SignaturePad),'function',JSON.stringify({errors,diagnostics}));
 assert.deepEqual(errors,[]);
 const rows=page.locator('[data-return-row]');assert(await rows.count()>0);
 await page.getByRole('button',{name:'Selecionar todos desta página'}).click();
 assert.equal(await page.locator('.insp-return-check:checked').count(),await rows.count());
 await page.getByRole('button',{name:'Limpar seleção',exact:true}).click();assert.equal(await page.locator('.insp-return-check:checked').count(),0);
 const tablet=rows.filter({has:page.getByText('TAB-INSP-25',{exact:true})}).filter({has:page.locator('.insp-return-status')});
 assert.equal(await tablet.count(),1);await tablet.locator('.insp-return-check').check();
 const condition=tablet.locator('.insp-return-condition'),status=tablet.locator('.insp-return-status');await condition.selectOption('damaged');
 assert.equal(await status.locator('option[data-deployable="1"]:enabled').count(),0);
 assert(await status.locator('option[data-deployable="0"]:enabled').count()>0);
 await condition.selectOption('good');assert.equal(await status.locator('option[data-deployable="0"]:enabled').count(),0);
 await page.getByRole('button',{name:'Limpar seleção',exact:true}).click();
 const canvas=page.locator('#insp-return-canvas');await canvas.scrollIntoViewIfNeeded();assert(await canvas.isVisible());
 const box=await canvas.boundingBox();assert(box.width>250&&box.height>=140);
 // Exercise only the demonstration canvas in this detached snapshot; no POST is permitted.
 await page.mouse.move(box.x+30,box.y+60);await page.mouse.down();await page.mouse.move(box.x+170,box.y+95,{steps:14});await page.mouse.up();
 assert(await page.evaluate(()=>document.querySelector('#insp-return-canvas').toDataURL().startsWith('data:image/png;base64,')));
 await page.getByRole('button',{name:'Limpar assinatura',exact:true}).click();
 await page.screenshot({path:'/tmp/insp-returns-review/signature-desktop.png'});
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/tmp/insp-returns-review/index-desktop.png'});
 await page.setViewportSize({width:390,height:844});await canvas.scrollIntoViewIfNeeded();const mobile=await canvas.boundingBox();assert(mobile.width>150&&mobile.x>=0&&mobile.x+mobile.width<=390);
 await page.screenshot({path:'/tmp/insp-returns-review/signature-mobile.png'});
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({selectionAndClear:true,conditionStatusRules:true,signatureCanvas:true,mobileSignatureVisible:true,noSubmissions:true}));
}finally{await browser.close();}
