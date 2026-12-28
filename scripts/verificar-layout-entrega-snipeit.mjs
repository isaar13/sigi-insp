import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 await page.route('**/*',route=>route.request().method()==='GET' && ['stylesheet','image','font'].includes(route.request().resourceType())?route.continue():route.abort());
 for(const name of ['show_html','html']){
  await page.setContent(await readFile(`/tmp/insp-delivery-review/${name}.html`,'utf8'),{waitUntil:'networkidle'});
  assert(await page.getByText('TAB-INSP-18',{exact:true}).isVisible());
  assert(await page.getByText('TAB-INSP-11',{exact:true}).isVisible());
  assert(await page.getByText('TAB-INSP-25',{exact:true}).isVisible());
  assert.equal(await page.getByText('1 · TAB-INSP-25',{exact:true}).count(),2);
  if(name==='html'){
   const canvas=page.locator('canvas');assert.equal(await canvas.count(),1);await canvas.scrollIntoViewIfNeeded();
   assert(await canvas.isVisible());const box=await canvas.boundingBox();assert(box.width>100&&box.height>50);
  }
  await page.screenshot({path:`/tmp/insp-delivery-review/${name}.png`,fullPage:true});
  console.log(JSON.stringify({page:name,tabletsVisible:true,singleSignature:name==='html'}));
 }
}finally{await browser.close();}
