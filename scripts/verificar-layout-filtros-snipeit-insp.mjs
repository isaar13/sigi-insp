import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
try {
 const page = await browser.newPage({viewport:{width:1440,height:1050}});
 await page.route('**/*',route => {
  const r=route.request();
  return r.method()==='GET' && ['stylesheet','image','font'].includes(r.resourceType()) ? route.continue() : route.abort();
 });
 for (const group of ['computers','undeployable']) {
  await page.setContent(await readFile(`/tmp/insp-asset-group-review/${group}.html`,'utf8'),{waitUntil:'networkidle'});
  await page.evaluate(()=>document.body.classList.remove('sidebar-collapse'));
  // The native tree menu is expanded by JS in the live application.
  await page.locator('.sidebar-menu .treeview.active > .treeview-menu').evaluate(el=>el.style.display='block');
  for (const width of [1440,390]) {
   await page.setViewportSize({width,height:1050});
   const links=page.locator('.insp-asset-groups a');
   assert.equal(await links.count(),4);
   for (const link of await links.all()) {
    await link.scrollIntoViewIfNeeded();
    const result=await link.evaluate(el=>{
     const b=el.getBoundingClientRect(),s=getComputedStyle(el);
     const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
     return {label:el.textContent.trim(),width:b.width,height:b.height,uncovered:!!top&&el.contains(top),color:s.color,left:b.left,right:b.right};
    });
    assert(result.width>100 && result.height>35,JSON.stringify(result));
    assert(result.uncovered,'Filter is covered: '+JSON.stringify(result));
    assert(result.left>=0 && result.right<=width,JSON.stringify(result));
   }
   await page.evaluate(()=>scrollTo(0,0));
   if(width===1440)for(const key of ['tablets','computers','laptops']){
    const link=page.locator(`#insp-${key}-sidenav a`);
    assert(await link.isVisible());
    assert.equal(new URL(await link.getAttribute('href')).searchParams.get('insp_group'),key);
    assert(!new URL(await link.getAttribute('href')).searchParams.has('status_type'));
   }
   await page.screenshot({path:`artifacts/snipeit-filtros-${group}-${width}.png`,fullPage:true});
   console.log(JSON.stringify({group,width,visibleUncoveredFilters:4}));
  }
 }
} finally {await browser.close();}
