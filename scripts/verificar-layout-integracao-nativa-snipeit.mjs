import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const fixtures=JSON.parse(await readFile('/tmp/insp-native-review/previews.json','utf8'));
const browser=await chromium.launch();
try{
 for(const [name,preview] of [['single_checkin',fixtures.single],['selected_bulk_checkin',fixtures.selected_bulk],['bulk_checkin',[]],['bulk_checkout',null]]){
  const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  const html=await readFile(`/tmp/insp-native-review/${name}.html`,'utf8');
  await page.route('**/*',async route=>{
   const request=route.request();if(request.method()!=='GET'){posts.push(request.method()+' '+request.url());return route.abort();}
   if(request.resourceType()==='document')return route.fulfill({contentType:'text/html',body:html});
   if(new URL(request.url()).pathname==='/hardware/insp-return-preview')return route.fulfill({json:{rows:preview??[]}});
   if(['stylesheet','image','font','script'].includes(request.resourceType()))return route.fulfill({response:await route.fetch()});
   return route.fulfill({json:{results:[],pagination:{more:false},rows:[],total:0}});
  });
  await page.goto('http://10.72.48.52:8000/'+(name==='bulk_checkout'?'hardware/bulkcheckout':'hardware/bulkcheckin')+'?insp-review=1',{waitUntil:'networkidle'});
  assert.deepEqual(errors,[]);
  if(name==='bulk_checkout'){
   const checkbox=page.locator('#insp-group-receipt');assert(await checkbox.isChecked());assert(await checkbox.isEnabled());
   assert(await page.locator('[name="selected_assets[]"],[name="selected_assets"]').count()>0);
   assert(await page.locator('[name="expected_checkin"]').count()>0);
   const radio=page.locator('[name="checkout_to_type"][value="asset"]');await radio.check({force:true});assert(await checkbox.isDisabled());
   await page.locator('[name="checkout_to_type"][value="user"]').check({force:true});assert(await checkbox.isEnabled());
   await page.screenshot({path:'/tmp/insp-native-review/bulk-checkout-desktop.png',fullPage:true});
  }else if(name==='bulk_checkin'){
   await page.waitForFunction(()=>document.getElementById('insp-native-return-status').textContent.includes('Selecione os artigos'));
   assert.equal(await page.locator('#insp-native-return-rows tr').count(),0);
  }else{
   await page.waitForFunction(n=>document.querySelectorAll('#insp-native-return-rows tr').length===n,preview.length);
   const form=page.locator('#insp-native-return').locator('..').locator('xpath=ancestor::form[1]');
   const toggle=page.locator('#insp-native-signed');await toggle.uncheck();assert(!(await page.locator('#insp-native-return-fields').isVisible()));
   assert(await page.locator('#insp-native-signer').isDisabled());await toggle.check();
   const accessory=page.locator('#insp-native-return-rows input[type="checkbox"]');if(await accessory.count())await accessory.first().check();
   await page.locator('#insp-native-signer').fill('DEMONSTRAÇÃO — teste do navegador');
   await page.locator('[name="status_id"]').selectOption('2');
   await page.locator('[name="insp_return_confirmed"]').check();
   const canvas=page.locator('#insp-native-signature-canvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();assert(box.width>200&&box.height>=125);
   await page.mouse.move(box.x+25,box.y+45);await page.mouse.down();await page.mouse.move(box.x+170,box.y+75,{steps:15});await page.mouse.up();
   await canvas.evaluate(el=>{const c=el.getContext('2d');c.font='12px sans-serif';c.fillText('DEMONSTRAÇÃO — NÃO É ASSINATURA REAL',20,110);});
   const captured=await page.evaluate(()=>{const form=document.querySelector('#insp-native-return').closest('form');let result=null;form.addEventListener('submit',event=>{event.preventDefault();const data=new FormData(form);result={hasSignature:String(data.get('insp_return_signature')??'').startsWith('data:image/png;base64,'),hasOperation:!!data.get('insp_return_operation'),hasStatus:data.get('status_id')==='2',signed:data.get('insp_signed_return')==='1',hasMainRows:[...data.keys()].some(k=>k.startsWith('insp_return_rows[asset-'))};});form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return result;});
   assert(captured?.hasSignature&&captured.hasOperation&&captured.hasStatus&&captured.signed&&captured.hasMainRows,JSON.stringify(captured));
   await page.locator('#insp-native-clear-signature').click();await page.screenshot({path:`/tmp/insp-native-review/${name}-desktop.png`});
   await page.setViewportSize({width:390,height:844});await canvas.scrollIntoViewIfNeeded();const mobile=await canvas.boundingBox();assert(mobile.x>=0&&mobile.x+mobile.width<=390&&mobile.width>150);await page.screenshot({path:`/tmp/insp-native-review/${name}-mobile.png`});
  }
  assert.deepEqual(errors,[]);assert.equal(posts.length,0,'A detached test attempted a server mutation');console.log(JSON.stringify({page:name,nativeFormPreserved:true,proofControlsWork:true,noServerSubmissions:true}));await page.close();
 }
}finally{await browser.close();}
