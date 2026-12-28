import {test,expect,type BrowserContext} from './fixtures';
async function login(context:BrowserContext,alias='admin'){
 const pre=await(await context.request.get('/api/state')).json();
 expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email:`${alias}@insp.test`,password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 return(await context.request.get('/api/state')).json();
}
for(const width of [375,1280])test(`requisição com unidade de origem e devolução em ${width}px`,async({browser})=>{
 const adminContext=await browser.newContext(),employeeContext=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),chiefContext=await browser.newContext();
 let admin=await login(adminContext);
 for(const alias of ['ana','gestor','admin']){
  const u=admin.users.find((u:any)=>u.email===`${alias}@insp.test`);
  if(!u.modules.includes('procurement'))expect((await adminContext.request.patch(`/api/users/${u.id}`,{headers:{'x-csrf-token':admin.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,modules:[...u.modules,'procurement']}})).ok()).toBe(true);
 }
 admin=await login(adminContext);const headers={'x-csrf-token':admin.csrf};
 expect((await adminContext.request.post('/api/institutional/initialize',{headers,data:{}})).ok()).toBe(true);
 const config=await(await adminContext.request.get('/api/institutional/configuration')).json(),workspace=config.workspaces.find((w:any)=>w.code==='laboratorios'),lab=config.units.find((u:any)=>u.id===workspace.unit_id),department=admin.departments.find((d:any)=>d.name==='Laboratório Nacional');
 const saveUnit=async(unit:any,department_id:number|null)=>{expect((await adminContext.request.patch(`/api/institutional/units/${unit.id}`,{headers,data:{name:unit.name,kind:unit.kind,parent_id:unit.parent_id,active:unit.active,valid_from:unit.valid_from,valid_until:unit.valid_until,department_id}})).ok()).toBe(true);};
 const old=config.units.find((u:any)=>u.department_id===department.id);if(old&&old.id!==lab.id)await saveUnit(old,null);await saveUnit(lab,department.id);
 const employee=await login(employeeContext,'ana'),chief=await login(chiefContext,'gestor');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 expect((await adminContext.request.post('/api/institutional/memberships',{headers,data:{user_id:employee.user.id,unit_id:lab.id,responsibility:'Requisitante de teste',justification:'Atribuição de teste para requisição de laboratório',valid_from:today,valid_until:null}})).ok()).toBe(true);
 const grants=await(await adminContext.request.get('/api/procurement/workspace')).json();
 if(!grants.grants.some((g:any)=>g.user_id===chief.user.id&&g.role==='department_manager'&&g.department_id===department.id))expect((await adminContext.request.post('/api/procurement/grants',{headers,data:{user_id:chief.user.id,role:'department_manager',department_id:department.id,justification:'Atribuição funcional autorizada no ensaio'}})).ok()).toBe(true);
 const page=await employeeContext.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/requisicoes');await page.getByRole('button',{name:'Nova requisição',exact:true}).click();
 let dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'Unidade de origem',exact:true}).selectOption(String(lab.id));
 const title=`Reagentes do laboratório ${width}`;await dialog.getByLabel('Título da necessidade',{exact:true}).fill(title);await dialog.getByLabel('Descrição',{exact:true}).fill('Reagente para ensaio de interface');
 await dialog.getByRole('button',{name:'Guardar rascunho',exact:true}).click();dialog=page.getByRole('dialog');await expect(dialog).toContainText(lab.name);
 const listed=await(await employeeContext.request.get('/api/procurement/workspace')).json(),req=listed.requisitions.find((r:any)=>r.title===title);expect(req.origin_unit_id).toBe(lab.id);expect(req.department_id).toBe(department.id);
 await dialog.getByRole('button',{name:'Submeter para análise',exact:true}).click();await expect(dialog).toContainText('Em validação');
 const detail=await(await chiefContext.request.get(`/api/procurement/requisitions/${req.id}`)).json();
 expect((await chiefContext.request.post(`/api/procurement/requisitions/${req.id}/transition`,{headers:{'x-csrf-token':chief.csrf},data:{version:detail.requisition.version,decision:'return',note:'Completar a especificação técnica do reagente'}})).ok()).toBe(true);
 await page.reload();await page.locator('.procurement-card').filter({hasText:title}).click();dialog=page.getByRole('dialog');await expect(dialog).toContainText(req.code);await expect(dialog).toContainText('Devolvida para correção');
 await dialog.getByRole('button',{name:'Editar rascunho',exact:true}).click();dialog=page.getByRole('dialog');await expect(dialog.getByRole('combobox',{name:'Unidade de origem',exact:true})).toBeDisabled();await expect(dialog.getByRole('combobox',{name:'Unidade de origem',exact:true})).toHaveValue(String(lab.id));
 await dialog.getByLabel('Justificação',{exact:true}).fill('Especificação técnica corrigida no mesmo processo');await dialog.getByRole('button',{name:'Guardar rascunho',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'Reenviar após correção',exact:true}).click();await expect(dialog).toContainText(req.code);await expect(dialog).toContainText('Em validação');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/requisicao-origem-${width}.png`,fullPage:true});expect(errors).toEqual([]);
 await adminContext.close();await employeeContext.close();await chiefContext.close();
});
