// Só login e leitura: interceta todas as restantes escritas no browser.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
const require=createRequire(process.env.INSP_REPO_PACKAGE ?? path.resolve('package.json'));
const {chromium}=require('playwright');
const fixture=JSON.parse(await readFile(process.argv[2],'utf8'));
const browser=await chromium.launch({headless:true});
const results=[];
try {
  for (const account of fixture.accounts) {
    const ti=account.role==='Administrador TI', auditor=account.role==='Auditor';
    const context=await browser.newContext({acceptDownloads:true});
    let backgroundBlocked=0;
    const writes=[];
    try {
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if (['GET','HEAD'].includes(req.method()) || (req.method()==='POST'&&url.origin===fixture.base&&url.pathname==='/login')) return route.continue();
        if(url.pathname==='/livewire/update') backgroundBlocked++;
        else writes.push({method:req.method(),path:url.pathname});
        return route.abort();
      });
      const page=await context.newPage();
      await page.goto(fixture.base+'/login');
      await page.locator('[name="username"]').fill(account.username);
      await page.locator('[name="password"]').fill(account.password);
      await Promise.all([page.waitForURL(url=>url.pathname!=='/login'),page.locator('button[type="submit"]').click()]);
      await page.goto(fixture.base+'/hardware');
      await page.waitForFunction(()=>window.jQuery?.('#assetsListingTable').bootstrapTable('getData').length>0);
      const data=await page.evaluate(()=>window.jQuery('#assetsListingTable').bootstrapTable('getData'));
      for (const row of data) for (const action of ['checkout','checkin','clone','update','delete']) if(!ti) assert.equal(row.available_actions[action],false,account.role+': '+action);
      const controls=await page.locator('#assetsListingTable tbody a').evaluateAll(nodes=>nodes.filter(el=>{
        const href=el.getAttribute('href')??'';
        return /\/(checkout|checkin|edit|clone)(\?|$)/.test(href)||el.classList.contains('delete-asset');
      }).map(el=>({href:el.getAttribute('href'),disabled:el.classList.contains('disabled')||el.getAttribute('aria-disabled')==='true',visible:el.getClientRects().length>0})));
      const enabled=controls.filter(el=>el.visible&&!el.disabled&&el.href);
      if(!ti) assert.equal(enabled.length,0,account.role+': ações ativas');
      else assert(enabled.length>0);
      const csrf=await page.locator('meta[name="csrf-token"]').getAttribute('content');
      const statuses={};
      for(const [name,url,expected] of [
        ['detail',`/hardware/${fixture.asset_id}`,[200]],
        ['history',`/api/v1/hardware/${fixture.asset_id}/history`,[200]],
        ['reports','/reports/custom',ti||auditor?[200]:[403]],
        ['edit',`/hardware/${fixture.asset_id}/edit`,ti?[200]:[403]],
        ['checkout',`/hardware/${fixture.asset_id}/checkout`,ti?[200,302]:[403]],
        ['checkin',`/hardware/${fixture.asset_id}/checkin`,ti?[200,302]:[403]],
        ['audit',`/hardware/${fixture.asset_id}/audit`,ti||auditor?[200]:[403]],
        ['groups','/admin/groups',[403]],
      ]) {
        const response=await context.request.get(fixture.base+url,{maxRedirects:0,headers:{'X-Requested-With':'XMLHttpRequest','X-CSRF-TOKEN':csrf,Accept:url.startsWith('/api/')?'application/json':'text/html'}});
        statuses[name]=response.status();
        assert(expected.includes(response.status()),account.role+' '+name+': '+response.status());
      }
      const exportButton=page.locator('.fixed-table-toolbar .export > button');
      assert(await exportButton.count()>0);
      await exportButton.click();
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.export [data-type="csv"]').click()]);
      const stream=await download.createReadStream(), chunks=[];
      for await(const chunk of stream)chunks.push(chunk);
      const csv=Buffer.concat(chunks);assert(csv.length>0);
      assert.equal(writes.length,0,JSON.stringify(writes));
      results.push({role:account.role,account_id:account.id,login:true,rows_checked:data.length,enabled_mutating_controls:enabled.length,disabled_native_controls:controls.filter(x=>x.disabled).length,readonly_action_flags_verified:!ti,statuses,local_csv:{downloaded:true,bytes:csv.length,sha256:createHash('sha256').update(csv).digest('hex')},blocked_background_requests:backgroundBlocked,inventory_writes:0});
    } finally {await context.close();}
  }
  console.log(JSON.stringify({roles:results,real_movements_submitted:false}));
} finally {await browser.close();}
