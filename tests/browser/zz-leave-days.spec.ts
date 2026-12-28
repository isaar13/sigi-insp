import {test,expect,type BrowserContext} from './fixtures';
async function login(context:BrowserContext,email='admin@insp.test'){
 const pre=await(await context.request.get('/api/state')).json();expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email,password:'INSP-Teste-2026!'}})).ok()).toBe(true);return(await context.request.get('/api/state')).json();
}
for(const width of [375,768,1280])test(`calcula dias de férias ao selecionar datas em ${width}px`,async({browser})=>{
 const adminContext=await browser.newContext(),staffContext=await browser.newContext({viewport:{width,height:1100},reducedMotion:'reduce'});let admin=await login(adminContext);
 if(!admin.user.modules.includes('processes')){const u=admin.user;expect((await adminContext.request.patch(`/api/users/${u.id}`,{headers:{'x-csrf-token':admin.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,modules:[...u.modules,'processes']}})).ok()).toBe(true);admin=await login(adminContext);}
 const headers={'x-csrf-token':admin.csrf},alias=width===375?'ana':width===768?'lucia':'pedro',target=admin.users.find((u:any)=>u.email===`${alias}@insp.test`);
 if(!target.modules.includes('processes'))expect((await adminContext.request.patch(`/api/users/${target.id}`,{headers,data:{name:target.name,email:target.email,department_id:target.department_id,roles:target.roles,active:true,modules:[...target.modules,'processes']}})).ok()).toBe(true);
 let w=await(await adminContext.request.get('/api/processes/workspace')).json();
 if(!w.my_grants.some((g:any)=>g.role==='hr'&&g.type_id===null&&g.department_id===null))expect((await adminContext.request.post('/api/processes/grants',{headers,data:{user_id:admin.user.id,role:'hr',justification:'Configuração de saldos no ambiente isolado de teste'}})).ok()).toBe(true);
 await login(staffContext,`${alias}@insp.test`);const page=await staffContext.newPage(),errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/processes/workspace',async route=>{const response=await route.fetch(),body=await response.json();await route.fulfill({response,json:{...body,today:'2026-10-29'}});});
 const open=async()=>{await page.goto('/processos/ferias');await page.getByRole('button',{name:'Pedir férias',exact:true}).click();};
 await open();const dialog=page.getByRole('dialog',{name:'Novo pedido de férias',exact:true}),days=dialog.getByLabel('Número de dias',{exact:true});
 const range=async(start='30/10/2026',end='08/11/2026')=>{await dialog.getByLabel('Data início',{exact:true}).fill(start);await dialog.getByLabel('Data fim',{exact:true}).fill(end);};
 await range();await expect(days).toHaveValue(w.holidays.some((h:any)=>h.date==='2026-11-02')?'5':'6');await expect(dialog.getByRole('status')).toContainText('dias de férias a descontar');await expect(dialog.getByRole('alert')).toHaveCount(0);await expect(dialog.getByRole('button',{name:'Guardar rascunho',exact:true})).toBeEnabled();
 const configure=async(year:number,counting:string)=>{w=await(await adminContext.request.get('/api/processes/workspace')).json();const old=w.accounts.find((a:any)=>a.user_id===target.id&&a.year===year);const response=await adminContext.request.put('/api/processes/leave-accounts',{headers,data:{user_id:target.id,year,entitlement:22,counting,workdays:[1,2,3,4,5],reference:'Regra fictícia para verificar a contagem de dias',version:old?.version??0}});expect(response.ok(),await response.text()).toBe(true);};
 await configure(2026,'calendar');await open();await range();await expect(days).toHaveValue('10');await expect(dialog.getByRole('status')).toContainText('10 dias de férias a descontar');
 await configure(2026,'working');await open();await range();await expect(days).toHaveValue(w.holidays.some((h:any)=>h.date==='2026-11-02')?'5':'6');
 await dialog.getByRole('button',{name:'29/10/2026',exact:true}).click();await dialog.getByRole('button',{name:'30/10/2026',exact:true}).click();await expect(days).toHaveValue('2');
 await range('30/10/2026','30/10/2026');await expect(days).toHaveValue('1');await expect(dialog.getByRole('status')).toContainText('1 dia de férias');
 await range('31/10/2026','01/11/2026');await expect(days).toHaveValue('0');await expect(dialog.getByRole('button',{name:'Guardar rascunho',exact:true})).toBeDisabled();
 await range('31/12/2026','04/01/2027');await expect(days).toHaveValue('2');await expect(dialog.getByRole('alert')).toHaveCount(0);
 await configure(2027,'calendar');await open();await range('31/12/2026','04/01/2027');await expect(days).toHaveValue('5');await expect(dialog.getByRole('status')).toContainText('2026: 1 dia');await expect(dialog.getByRole('status')).toContainText('2027: 4 dias');
 expect((await adminContext.request.put('/api/processes/holidays',{headers,data:{date:'2026-11-02',name:'Dia não trabalhado fictício para o teste'}})).ok()).toBe(true);
 await open();await range();await expect(days).toHaveValue('5');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/contagem-ferias-${width}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Guardar rascunho',exact:true}).click();await expect(dialog).not.toBeVisible();
 const saved=(await(await staffContext.request.get('/api/processes/workspace')).json()).processes.find((p:any)=>p.start_date==='2026-10-30'&&p.end_date==='2026-11-08');expect(saved.leave_days['2026']).toBe(5);
 expect(errors).toEqual([]);await staffContext.close();await adminContext.close();
});
