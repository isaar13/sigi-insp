import {test,expect,type BrowserContext} from './fixtures';
async function login(context:BrowserContext,alias='admin'){
 const pre=await(await context.request.get('/api/state')).json();
 expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email:`${alias}@insp.test`,password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 return(await context.request.get('/api/state')).json();
}
const displayDate=(value:string)=>value.split('-').reverse().join('/');
for(const width of [375,1280])test(`vigência e revogação de funções de Requisições em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1100},reducedMotion:'reduce'}),staffContext=await browser.newContext();let admin=await login(context);
 const alias=width===375?'gestor':'gestor2',target=admin.users.find((u:any)=>u.email===`${alias}@insp.test`);
 for(const u of [target,admin.user])if(!u.modules.includes('procurement'))expect((await context.request.patch(`/api/users/${u.id}`,{headers:{'x-csrf-token':admin.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,modules:[...u.modules,'procurement']}})).ok()).toBe(true);
 admin=await login(context);await login(staffContext,alias);
 const workspace=await(await context.request.get('/api/procurement/workspace')).json(),today=workspace.today,future=new Date(`${today}T12:00:00Z`);future.setUTCDate(future.getUTCDate()+7);const until=future.toISOString().slice(0,10);
 const page=await context.newPage(),errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/requisicoes');await page.getByRole('button',{name:'Permissões',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Permissões do módulo',exact:true});
 await dialog.getByRole('combobox',{name:'Utilizador',exact:true}).selectOption(String(target.id));await dialog.getByRole('combobox',{name:'Função',exact:true}).selectOption('finance');
 await dialog.getByLabel('Fundamento da autorização',{exact:true}).fill('Referência de autorização funcional para ensaio de vigência');
 await dialog.getByLabel('Válida desde',{exact:true}).fill(displayDate(today));await dialog.getByLabel('Válida até',{exact:true}).fill(displayDate(until));
 await dialog.getByRole('button',{name:'Atribuir função',exact:true}).click();await expect(dialog.getByRole('status')).toContainText('Atribuição registada');
 let record=dialog.locator('.procurement-grant-record').filter({hasText:target.name}).filter({hasText:'Serviços Financeiros'});await expect(record).toHaveCount(1);await expect(record).toContainText('Vigente');
 let staff=await(await staffContext.request.get('/api/procurement/workspace')).json();expect(staff.my_grants.some((g:any)=>g.role==='finance')).toBe(true);
 await record.getByRole('button',{name:'Editar vigência',exact:true}).click();await expect(dialog.getByRole('combobox',{name:'Utilizador',exact:true})).toBeDisabled();await expect(dialog.getByRole('combobox',{name:'Função',exact:true})).toBeDisabled();
 await dialog.getByLabel('Válida desde',{exact:true}).fill(displayDate(until));await dialog.getByLabel('Fundamento da autorização',{exact:true}).fill('Início adiado para o período autorizado no ensaio');await dialog.getByRole('button',{name:'Guardar vigência',exact:true}).click();await expect(record).toContainText('Programada');
 staff=await(await staffContext.request.get('/api/procurement/workspace')).json();expect(staff.my_grants.some((g:any)=>g.role==='finance')).toBe(false);
 await record.getByRole('button',{name:'Editar vigência',exact:true}).click();await dialog.getByLabel('Válida desde',{exact:true}).fill(displayDate(today));await dialog.getByRole('button',{name:'Guardar vigência',exact:true}).click();await expect(record).toContainText('Vigente');
 await record.getByRole('button',{name:'Revogar atribuição',exact:true}).click();await record.getByLabel('Fundamento da revogação',{exact:true}).fill('Designação terminada no ensaio de revogação autorizada');await record.getByRole('button',{name:'Registar revogação',exact:true}).click();await expect(record).toContainText('Revogada');await expect(record.getByRole('button',{name:'Editar vigência',exact:true})).toHaveCount(0);
 staff=await(await staffContext.request.get('/api/procurement/workspace')).json();expect(staff.my_grants.some((g:any)=>g.role==='finance')).toBe(false);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/requisicoes-vigencia-${width}.png`,fullPage:true});expect(errors).toEqual([]);
 await context.close();await staffContext.close();
});
