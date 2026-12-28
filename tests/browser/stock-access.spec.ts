import {test,expect,type BrowserContext} from './fixtures';

async function login(context:BrowserContext,email='admin@insp.test'){
 const pre=await(await context.request.get('/api/state')).json();
 expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email,password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 return(await context.request.get('/api/state')).json();
}
async function prepare(context:BrowserContext){
 let state=await login(context);const user=state.user;
 if(!user.modules.includes('stocks')){
  expect((await context.request.patch(`/api/users/${user.id}`,{headers:{'x-csrf-token':state.csrf},data:{name:user.name,email:user.email,department_id:user.department_id,active:true,roles:user.roles,modules:[...user.modules,'stocks']}})).ok()).toBe(true);
  state=await login(context);
 }
 return state;
}
for(const width of [375,768,1280])test(`Stocks por locais: atribuição, gestão, consulta, revogação e migração em ${width}px`,async({browser})=>{
 const adminContext=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),state=await prepare(adminContext),admin=await adminContext.newPage();
 const headers={'x-csrf-token':state.csrf};
 const user=state.users.find((item:any)=>item.email==='rui@insp.test');
 expect((await adminContext.request.patch(`/api/users/${user.id}`,{headers,data:{name:user.name,email:user.email,department_id:user.department_id,active:true,roles:user.roles,modules:['stocks'],stock_role:'viewer'}})).ok()).toBe(true);
 const w=await(await adminContext.request.get('/api/stocks/workspace')).json();
 const response=await adminContext.request.post('/api/stocks/items',{headers,data:{code:`ESC-${width}`,name:'Material do ensaio por locais',category_id:w.categories[0].id,unit:'unidade',minimum:0,track_lots:false,expiry_required:false,notes:'',active:true}});
 expect(response.ok()).toBe(true);const material=await response.json();
 const locations:any[]=[];
 for(const [name,quantity] of [['Local de gestão',5],['Local de consulta',8],['Local reservado',50]] as const){
  const created=await adminContext.request.post('/api/stocks/locations',{headers,data:{name,department_id:null,active:true}});expect(created.ok()).toBe(true);
  const location=await created.json();locations.push({...location,name});
  expect((await adminContext.request.post('/api/stocks/movements',{headers,data:{kind:'entry',item_id:material.id,location_id:location.id,lot_number:'',expiry:null,quantity,reason:'Receção para ensaio de âmbito'}})).ok()).toBe(true);
 }
 await admin.goto('/stocks/locais');
 const panel=admin.locator('.stock-location-grants');await expect(panel.getByRole('heading',{name:'Acessos por local',exact:true})).toBeVisible();
 for(const [location,role] of [[locations[0],'manager'],[locations[1],'viewer']] as const){
  await panel.getByRole('combobox',{name:'Conta do acesso',exact:true}).selectOption(String(user.id));
  await panel.getByRole('combobox',{name:'Local do acesso',exact:true}).selectOption(String(location.id));
  await panel.getByRole('combobox',{name:'Perfil do acesso',exact:true}).selectOption(role);
  await panel.getByRole('textbox',{name:'Fundamento do acesso',exact:true}).fill('Autorização funcional de ensaio por local');
  await panel.getByRole('button',{name:'Registar acesso ao local',exact:true}).click();
  await expect(panel.getByRole('row').filter({hasText:user.name}).filter({hasText:location.name})).toContainText('Vigente');
  await expect(panel.getByRole('button',{name:'Registar acesso ao local',exact:true})).toBeEnabled();
 }
 const readerContext=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});await login(readerContext,user.email);
 const reader=await readerContext.newPage();await reader.goto('/stocks/inventario');
 const managed=reader.locator('.stock-batch').filter({hasText:locations[0].name}),viewed=reader.locator('.stock-batch').filter({hasText:locations[1].name});
 await expect(managed.getByRole('button',{name:'Saída',exact:true})).toBeVisible();
 await expect(viewed).toBeVisible();await expect(viewed.getByRole('button',{name:'Saída',exact:true})).toHaveCount(0);
 await expect(reader.getByText('Local reservado',{exact:false})).toHaveCount(0);
 await expect(reader.getByRole('button',{name:'Novo material',exact:true})).toHaveCount(0);
 const current=await(await readerContext.request.get('/api/stocks/workspace')).json();
 expect(current.items[0].quantity).toBe(13);expect(current.can_manage).toBe(true);expect(current.can_manage_catalog).toBe(false);
 const csv=await readerContext.request.get('/api/stocks/export?view=inventory');expect(csv.ok()).toBe(true);expect(await csv.text()).not.toContain('Local reservado');
 await managed.getByRole('button',{name:'Saída',exact:true}).click();
 const dialog=reader.getByRole('dialog',{name:'Saída',exact:true});
 await dialog.locator('input[name=quantity]').fill('1');await dialog.getByLabel('Nome completo de quem recebe',{exact:true}).fill('Destinatário do ensaio');
 await dialog.getByRole('textbox',{name:'Motivo / observações',exact:true}).fill('Entrega no local de gestão atribuído');
 await dialog.getByRole('button',{name:'Registar saída',exact:true}).click();await expect(dialog).not.toBeVisible();
 expect((await(await readerContext.request.get('/api/stocks/workspace')).json()).items[0].quantity).toBe(12);
 for(const location of locations.slice(0,2)){
  const row=panel.getByRole('row').filter({hasText:user.name}).filter({hasText:location.name});
  admin.once('dialog',dialog=>dialog.accept('Fim fundamentado do acesso de ensaio'));
  await row.getByRole('button',{name:'Revogar acesso',exact:true}).click();await expect(row).toContainText('Revogado');
 }
 await reader.reload();await expect(reader.getByRole('button',{name:'Registar entrada',exact:true})).toHaveCount(0);
 await expect(reader.locator('.stock-batch')).toHaveCount(0);
 const revoked=await(await readerContext.request.get('/api/stocks/workspace')).json();expect(revoked.scope.restricted).toBe(true);expect(revoked.locations).toEqual([]);
 await panel.getByRole('combobox',{name:'Conta para configurar',exact:true}).selectOption(String(user.id));
 await panel.getByRole('combobox',{name:'Modo de acesso',exact:true}).selectOption('legacy');
 await panel.getByRole('textbox',{name:'Fundamento da alteração de modo',exact:true}).fill('Reposição expressa do perfil histórico no ensaio');
 await panel.getByRole('button',{name:'Aplicar modo de acesso',exact:true}).click();
 await expect(panel.getByRole('status')).toContainText('Modo de acesso de Stocks atualizado');
 await reader.reload();await expect(reader.locator('.stock-batch').filter({hasText:'Local reservado'})).toBeVisible();
 expect((await(await readerContext.request.get('/api/stocks/workspace')).json()).scope.restricted).toBe(false);
 expect(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await readerContext.close();await adminContext.close();
});

test('administrador por locais não ganha consulta global e consegue configurar a própria migração',async({browser})=>{
 const context=await browser.newContext(),state=await prepare(context),page=await context.newPage();
 await page.goto('/stocks/locais');const panel=page.locator('.stock-location-grants');
 await panel.getByRole('combobox',{name:'Conta para configurar',exact:true}).selectOption(String(state.user.id));
 await panel.getByRole('combobox',{name:'Modo de acesso',exact:true}).selectOption('scoped');
 await panel.getByRole('textbox',{name:'Fundamento da alteração de modo',exact:true}).fill('Migração explícita de conta técnica sem âmbito operacional');
 await panel.getByRole('button',{name:'Aplicar modo de acesso',exact:true}).click();
 await expect(panel.getByRole('status')).toContainText('Modo de acesso de Stocks atualizado');
 await expect(page.getByRole('button',{name:'Novo local',exact:true})).toHaveCount(0);
 expect((await(await context.request.get('/api/stocks/workspace')).json()).scope.restricted).toBe(true);
 await panel.getByRole('combobox',{name:'Conta para configurar',exact:true}).selectOption(String(state.user.id));
 await panel.getByRole('combobox',{name:'Modo de acesso',exact:true}).selectOption('legacy');
 await panel.getByRole('textbox',{name:'Fundamento da alteração de modo',exact:true}).fill('Reposição expressa após o ensaio administrativo');
 await panel.getByRole('button',{name:'Aplicar modo de acesso',exact:true}).click();
 await expect(page.getByRole('button',{name:'Novo local',exact:true})).toBeVisible();
 expect((await(await context.request.get('/api/stocks/workspace')).json()).scope.restricted).toBe(false);
 await context.close();
});
