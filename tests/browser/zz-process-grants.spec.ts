import {test,expect,type BrowserContext} from './fixtures';

async function login(context:BrowserContext){
 const pre=await(await context.request.get('/api/state')).json();
 expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 return(await context.request.get('/api/state')).json();
}
for(const width of [375,768,1280])test(`edita função, âmbito e validade sem remover a atribuição em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});let state=await login(context);
 if(!state.user.modules.includes('processes')){
  const u=state.user;expect((await context.request.patch(`/api/users/${u.id}`,{headers:{'x-csrf-token':state.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,modules:[...u.modules,'processes'],active:true}})).ok()).toBe(true);state=await login(context);
 }
 const target=state.users.find((u:any)=>u.email===`${width===375?'gestor':width===768?'gestor2':'rui'}@insp.test`),headers={'x-csrf-token':state.csrf};
 if(!target.modules.includes('processes'))expect((await context.request.patch(`/api/users/${target.id}`,{headers,data:{name:target.name,email:target.email,department_id:target.department_id,roles:target.roles,modules:[...target.modules,'processes'],active:true}})).ok()).toBe(true);
 const w=await(await context.request.get('/api/processes/workspace')).json(),general=w.types.find((t:any)=>t.key==='general'),medical=w.types.find((t:any)=>t.key==='medical_certificate');
 expect((await context.request.post('/api/processes/grants',{headers,data:{user_id:target.id,role:'protocol',type_id:general.id,justification:`Atribuição inicial de teste ${width}`,expires_at:'2099-02-10T13:45:00.000Z'}})).ok()).toBe(true);
 const before=await(await context.request.get('/api/processes/workspace')).json(),grant=before.grants.find((g:any)=>g.user_id===target.id&&g.role==='protocol');
 const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/processos');
 await page.getByRole('button',{name:'Funções e acessos',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Funções e acessos',exact:true}),card=dialog.locator('.process-grants article').filter({hasText:`Atribuição inicial de teste ${width}`});
 await card.getByRole('button',{name:'Editar função',exact:true}).click();await expect(dialog.getByRole('heading',{name:`Editar função — ${target.name}`,exact:true})).toBeVisible();
 await expect(dialog.getByLabel('Utilizador',{exact:true})).toBeDisabled();await expect(dialog.getByLabel('Função',{exact:true})).toHaveValue('protocol');await expect(dialog.getByLabel('Âmbito do tipo',{exact:true})).toHaveValue(String(general.id));
 await dialog.getByLabel('Função',{exact:true}).selectOption('hr');await dialog.getByRole('button',{name:'Cancelar edição',exact:true}).click();
 expect((await(await context.request.get('/api/processes/workspace')).json()).grants.find((g:any)=>g.id===grant.id).role).toBe('protocol');
 await card.getByRole('button',{name:'Editar função',exact:true}).click();
 await dialog.getByLabel('Função',{exact:true}).selectOption('hr');await dialog.getByLabel('Âmbito do tipo',{exact:true}).selectOption(String(medical.id));
 await dialog.getByLabel('Âmbito do serviço',{exact:true}).selectOption(String(state.departments[0].id));
 await dialog.getByLabel('Justificação da autorização',{exact:true}).fill(`Conferência administrativa autorizada de teste ${width}`);
 await dialog.getByRole('button',{name:'Guardar alterações',exact:true}).click();await expect(dialog.getByText('Alterações guardadas.',{exact:true})).toBeVisible();
 const updated=await(await context.request.get('/api/processes/workspace')).json(),saved=updated.grants.find((g:any)=>g.id===grant.id);
 expect(updated.grants.length).toBe(before.grants.length);expect(saved.role).toBe('hr');expect(saved.type_id).toBe(medical.id);expect(saved.department_id).toBe(state.departments[0].id);expect(saved.expires_at).toBe(grant.expires_at);
 const currentCard=dialog.locator('.process-grants article').filter({hasText:`Conferência administrativa autorizada de teste ${width}`});
 await currentCard.getByRole('button',{name:'Editar função',exact:true}).click();await dialog.getByLabel('Acesso até',{exact:true}).fill('15/02/2099');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/editar-funcao-${width}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Guardar alterações',exact:true}).click();await expect(dialog.getByText('Alterações guardadas.',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Fechar',exact:true}).click();await page.reload();await page.getByRole('button',{name:'Funções e acessos',exact:true}).click();
 await currentCard.getByRole('button',{name:'Editar função',exact:true}).click();await expect(dialog.getByLabel('Função',{exact:true})).toHaveValue('hr');await expect(dialog.getByLabel('Acesso até',{exact:true})).toHaveValue('15/02/2099');
 await dialog.getByRole('button',{name:'Cancelar edição',exact:true}).click();await currentCard.getByRole('button',{name:'Remover função',exact:true}).click();await expect(currentCard).toHaveCount(0);await expect(dialog).toBeVisible();
 expect(errors).toEqual([]);await context.close();
});
