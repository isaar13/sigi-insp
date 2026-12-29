import {test,expect,type BrowserContext,type Page} from './fixtures';

async function login(context:BrowserContext,email='admin@insp.test'){
 const page=await context.newPage();
 await page.goto('/entrar');
 await page.getByLabel('E-mail institucional',{exact:true}).fill(email);
 await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');
 await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true}).first()).toBeVisible();
 const pre=await (await context.request.get('/api/state')).json();
 return {page,csrf:pre.csrf,user:pre.user};
}

async function prepareArea(context:BrowserContext){
 const admin=await login(context);
 expect((await context.request.post('/api/institutional/initialize',{headers:{'x-csrf-token':admin.csrf},data:{}})).ok()).toBe(true);
 const config=await(await context.request.get('/api/institutional/configuration')).json();
 const laboratorios=config.workspaces.find((w:any)=>w.code==='laboratorios');
 expect((await context.request.post('/api/institutional/memberships',{headers:{'x-csrf-token':admin.csrf},data:{user_id:admin.user.id,unit_id:laboratorios.unit_id,responsibility:'Responsável administrativo laboratorial',justification:'Vínculo de ensaio para validar o painel específico',valid_from:'2026-11-18',valid_until:null}})).ok()).toBe(true);
 return admin;
}
const recordsPath='/api/institutional/workspaces/laboratorios/records';
const recordCard=(page:Page,title:string)=>page.getByRole('article').filter({has:page.getByText(title,{exact:true})});
const indicator=(page:Page,label:string)=>page.getByRole('article').filter({has:page.getByText(label,{exact:true})}).locator('strong');

for(const width of [375,1280])test(`painel específico da área cria, filtra e arquiva registos em ${width}px`,async({browser})=>{
 const adminContext=await browser.newContext({viewport:{width,height:950}});
 const admin=await prepareArea(adminContext);
 await admin.page.goto('/areas/laboratorios');
 await expect(admin.page.getByRole('heading',{name:'Serviço Laboratório de Saúde Pública',exact:true}).first()).toBeVisible();
 await admin.page.getByRole('button',{name:'Novo registo',exact:true}).click();
 await admin.page.getByRole('combobox',{name:'Tipo',exact:true}).selectOption('equipamento');
 await admin.page.getByLabel('Nome / designação',{exact:true}).fill('Analisador automatizado');
 await admin.page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Equipamento registado no painel institucional.');
 await admin.page.getByRole('combobox',{name:'Estado',exact:true}).selectOption('active');
 await admin.page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(admin.page.getByText('Analisador automatizado',{exact:true}).first()).toBeVisible();
 await admin.page.getByRole('combobox',{name:'Filtrar por tipo',exact:true}).selectOption('equipamento');
 await admin.page.getByLabel('Pesquisar registos',{exact:true}).fill('Analisador');
 await admin.page.getByRole('combobox',{name:'Filtrar por estado',exact:true}).selectOption('active');
 await expect(admin.page.getByText('Analisador automatizado',{exact:true}).first()).toBeVisible();
 await expect(admin.page.getByRole('link',{name:'Exportar CSV',exact:true})).toBeVisible();
 await expect(admin.page.getByRole('link',{name:'Exportar JSON',exact:true})).toBeVisible();
 await expect(admin.page.getByText(/A mostrar 1–1 de 1 registo/)).toBeVisible();
 await expect(admin.page.getByLabel(/Resultados por página/)).toBeVisible();
 await recordCard(admin.page,'Analisador automatizado').getByRole('button',{name:'Ver detalhe',exact:true}).click();
 await expect(admin.page.getByText('Detalhe e histórico — Analisador automatizado',{exact:true})).toBeVisible();
 await expect(admin.page.getByText('Histórico autorizado',{exact:true})).toBeVisible();
 await admin.page.getByRole('button',{name:'Fechar detalhe',exact:true}).click();
 await admin.page.getByRole('article').filter({hasText:'Analisador automatizado'}).getByRole('button',{name:'Editar',exact:true}).click();
 await admin.page.getByRole('combobox',{name:'Estado',exact:true}).selectOption('completed');
 await admin.page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(admin.page.getByRole('combobox',{name:'Filtrar por tipo',exact:true})).toHaveValue('equipamento');
 await expect(admin.page.getByLabel('Pesquisar registos',{exact:true})).toHaveValue('Analisador');
 await expect(admin.page.getByRole('combobox',{name:'Filtrar por estado',exact:true})).toHaveValue('active');
 await expect(admin.page.getByText('Sem resultados',{exact:true})).toBeVisible();
 await expect(indicator(admin.page,'Registos ativos')).toHaveText('0');
 await expect(indicator(admin.page,'Registos concluídos')).toHaveText('1');
 await admin.page.getByRole('button',{name:'Atualizar indicadores',exact:true}).click();
 await expect(admin.page.getByText('Sem resultados',{exact:true})).toBeVisible();
 await admin.page.getByRole('combobox',{name:'Filtrar por estado',exact:true}).selectOption('completed');
 await expect(recordCard(admin.page,'Analisador automatizado')).toContainText('Concluído');
 admin.page.once('dialog',dialog=>dialog.accept());
 await admin.page.getByRole('article').filter({hasText:'Analisador automatizado'}).getByRole('button',{name:'Arquivar',exact:true}).click();
 await expect(admin.page.getByText('Sem resultados',{exact:true})).toBeVisible();
 await expect(indicator(admin.page,'Registos da área')).toHaveText('0');
 await expect(indicator(admin.page,'Registos concluídos')).toHaveText('0');
 expect(await admin.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await adminContext.close();
});

test('edição preserva metadados e campos após falha, e muda corretamente entre registos',async({browser})=>{
 const context=await browser.newContext();
 const admin=await prepareArea(context),page=admin.page;
 const config=await(await context.request.get('/api/institutional/configuration')).json();
 const unit=config.workspaces.find((workspace:any)=>workspace.code==='laboratorios').unit_id;
 const metadata={referencia:'LAB-2026-123',detalhes:{fabricante:'Exemplo'}};
 for(const title of ['Analisador A','Analisador B']){
  const response=await context.request.post(recordsPath,{headers:{'x-csrf-token':admin.csrf},data:{record_type:'equipamento',title,metadata,responsible_id:admin.user.id,unit_id:unit}});
  expect(response.ok()).toBe(true);
 }
 await page.route('**/api/state',async route=>{
  const response=await route.fetch(),state=await response.json();
  state.users=state.users.filter((user:any)=>user.id!==admin.user.id);
  state.organization_units=state.organization_units.filter((item:any)=>item.id!==unit);
  await route.fulfill({response,json:state});
 });
 await page.goto('/areas/laboratorios');
 await recordCard(page,'Analisador A').getByRole('button',{name:'Editar',exact:true}).click();
 await expect(page.getByLabel('Nome / designação',{exact:true})).toHaveValue('Analisador A');
 await recordCard(page,'Analisador B').getByRole('button',{name:'Editar',exact:true}).click();
 await expect(page.getByLabel('Nome / designação',{exact:true})).toHaveValue('Analisador B');
 await expect(page.getByRole('combobox',{name:'Responsável',exact:true})).toHaveValue(String(admin.user.id));
 await expect(page.getByRole('combobox',{name:'Unidade',exact:true})).toHaveValue(String(unit));
 await page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Descrição conservada para nova tentativa.');
 await page.route('**/api/institutional/workspaces/laboratorios/records/*',async route=>{
  if(route.request().method()==='PATCH')await route.fulfill({status:400,json:{message:'Falha temporária de ensaio.'}});
  else await route.continue();
 },{times:1});
 await page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Falha temporária de ensaio.');
 await expect(page.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Descrição conservada para nova tentativa.');
 await expect(recordCard(page,'Analisador A')).toBeVisible();
 await page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Editar registo',exact:true})).toHaveCount(0);
 await expect(recordCard(page,'Analisador B')).toContainText('Descrição conservada');
 const saved=(await(await context.request.get(recordsPath)).json()).records.find((record:any)=>record.title==='Analisador B');
 expect(saved.metadata).toEqual(metadata);
 expect(saved.responsible_id).toBe(admin.user.id);
 expect(saved.unit_id).toBe(unit);
 await context.close();
});

for(const staleFailure of [false,true])test(`pesquisa ignora ${staleFailure?'falhas':'resultados'} de pedidos anteriores`,async({browser})=>{
 const context=await browser.newContext();
 const admin=await prepareArea(context),page=admin.page;
 for(const title of ['Analisador antigo','Microscópio atual']){
  expect((await context.request.post(recordsPath,{headers:{'x-csrf-token':admin.csrf},data:{record_type:'equipamento',title}})).ok()).toBe(true);
 }
 await page.goto('/areas/laboratorios');
 await expect(recordCard(page,'Analisador antigo')).toBeVisible();
 let release!:()=>void,started!:()=>void;
 const held=new Promise<void>(resolve=>release=resolve),intercepted=new Promise<void>(resolve=>started=resolve);
 await page.route('**/api/institutional/workspaces/laboratorios/records?**',async route=>{
  if(new URL(route.request().url()).searchParams.get('q')!=='Analisador'){await route.continue();return;}
  const response=await route.fetch();started();await held;
  if(staleFailure)await route.fulfill({status:500,json:{message:'Erro de pesquisa antiga.'}});
  else await route.fulfill({response});
 });
 try{
  await page.getByLabel('Pesquisar registos',{exact:true}).fill('Analisador');
  await intercepted;
  await page.getByLabel('Pesquisar registos',{exact:true}).fill('Microscópio');
  await expect(recordCard(page,'Microscópio atual')).toBeVisible();
  const response=page.waitForResponse(r=>new URL(r.url()).searchParams.get('q')==='Analisador');
  release();await response;
  // Give React the completed obsolete response before asserting the visible result.
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(recordCard(page,'Microscópio atual')).toBeVisible();
  await expect(recordCard(page,'Analisador antigo')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
 }finally{release();await context.close();}
});


for(const width of [375,1280])test(`acessibilidade por teclado do painel institucional em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:950}});
 const admin=await prepareArea(context),page=admin.page;
 await context.request.post(recordsPath,{headers:{'x-csrf-token':admin.csrf},data:{record_type:'equipamento',title:'Equipamento acessível'}});
 await page.goto('/areas/laboratorios');
 const skip=page.getByRole('link',{name:'Ir para o conteúdo principal',exact:true});
 await skip.focus();
 await expect(skip).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.locator('#main-content')).toBeFocused();
 if(width<768){
  await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();
  await expect(page.getByRole('searchbox',{name:'Pesquisar aplicações e menus',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Aplicações e departamentos',exact:true})).toBeFocused();
 }
 const detailButton=recordCard(page,'Equipamento acessível').getByRole('button',{name:'Ver detalhe',exact:true});
 await detailButton.focus();await page.keyboard.press('Enter');
 await expect(page.getByText('Detalhe e histórico — Equipamento acessível',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('Histórico autorizado',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Fechar detalhe',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(page.getByText('Detalhe e histórico — Equipamento acessível',{exact:true}).first()).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await context.close();
});

for(const width of [375,1280])test(`conflito de edição e arquivo conserva texto e permite recarregar em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:950}});
 const admin=await prepareArea(context),first=admin.page,second=await context.newPage();
 const response=await context.request.post(recordsPath,{headers:{'x-csrf-token':admin.csrf},data:{record_type:'equipamento',title:'Equipamento partilhado'}});
 expect(response.ok()).toBe(true);const record=await response.json();
 await first.goto('/areas/laboratorios');await second.goto('/areas/laboratorios');
 for(const page of [first,second]){await page.bringToFront();await recordCard(page,'Equipamento partilhado').getByRole('button',{name:'Editar',exact:true}).click();}
 await first.bringToFront();
 await first.getByRole('textbox',{name:'Descrição',exact:true}).fill('Texto local por conservar.');
 await second.bringToFront();
 await second.getByLabel('Nome / designação',{exact:true}).fill('Equipamento atualizado');
 await second.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(recordCard(second,'Equipamento atualizado')).toBeVisible();
 await first.bringToFront();
 await first.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(first.getByRole('alert')).toContainText('foi alterado entretanto');
 await expect(first.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Texto local por conservar.');
 // Refusing to discard keeps the local draft and stale version intact.
 first.once('dialog',dialog=>dialog.dismiss());
 await first.getByRole('button',{name:'Recarregar versão atual',exact:true}).click();
 await expect(first.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Texto local por conservar.');
 first.once('dialog',dialog=>dialog.accept());
 await first.getByRole('button',{name:'Recarregar versão atual',exact:true}).click();
 await expect(first.getByLabel('Nome / designação',{exact:true})).toHaveValue('Equipamento atualizado');
 await expect(first.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('');
 await first.getByRole('textbox',{name:'Descrição',exact:true}).fill('Descrição revista com a versão atual.');
 await first.bringToFront();
 await first.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(recordCard(first,'Equipamento atualizado')).toContainText('Descrição revista');
 await second.bringToFront();
 second.once('dialog',dialog=>dialog.accept());
 await recordCard(second,'Equipamento atualizado').getByRole('button',{name:'Arquivar',exact:true}).click();
 await expect(second.getByRole('alert')).toContainText('foi alterado entretanto');
 const current=(await(await context.request.get(recordsPath)).json()).records.find((item:any)=>item.id===record.id);
 expect(current.version).toBe(3);expect(current.description).toContain('Descrição revista');
 await second.getByRole('button',{name:'Recarregar versão atual',exact:true}).click();
 await expect(second.getByRole('alert')).toHaveCount(0);
 await expect(recordCard(second,'Equipamento atualizado')).toContainText('Descrição revista');
 await first.bringToFront();
 await recordCard(first,'Equipamento atualizado').getByRole('button',{name:'Editar',exact:true}).click();
 await expect(first.getByRole('heading',{name:'Editar registo',exact:true})).toBeVisible();
 await first.getByRole('textbox',{name:'Descrição',exact:true}).fill('Texto depois do arquivo concorrente.');
 await second.bringToFront();
 second.once('dialog',dialog=>dialog.accept());
 await recordCard(second,'Equipamento atualizado').getByRole('button',{name:'Arquivar',exact:true}).click();
 await expect(second.getByText('Sem registos',{exact:true})).toBeVisible();
 expect((await(await context.request.get(recordsPath)).json()).records).toHaveLength(0);
 await first.bringToFront();
 await first.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(first.getByRole('alert')).toContainText('foi arquivado entretanto');
 await expect(first.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Texto depois do arquivo concorrente.');
 first.once('dialog',dialog=>dialog.accept());
 await first.getByRole('button',{name:'Recarregar versão atual',exact:true}).click();
 await expect(first.getByRole('heading',{name:'Editar registo',exact:true})).toHaveCount(0);
 await expect(first.getByText('Sem registos',{exact:true})).toBeVisible();
 expect(await first.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await context.close();
});


test('recuperação de conflito encontra o registo fora da primeira página',async({browser})=>{
 const context=await browser.newContext(),admin=await prepareArea(context),page=admin.page;
 const headers={'x-csrf-token':admin.csrf};
 const create=async(title:string)=>{
  const response=await context.request.post(recordsPath,{headers,data:{record_type:'equipamento',title}});
  expect(response.ok()).toBe(true);return response.json();
 };
 const target=await create('Equipamento na segunda página');
 for(let index=0;index<12;index++)await create(`Equipamento posterior ${index}`);
 await page.goto('/areas/laboratorios');
 await page.getByRole('button',{name:'Página seguinte',exact:true}).click();
 await recordCard(page,'Equipamento na segunda página').getByRole('button',{name:'Editar',exact:true}).click();
 await page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Texto local conservado.');
 const update=await context.request.patch(`${recordsPath}/${target.id}`,{headers,data:{expected_version:1,title:'Equipamento revisto'}});
 expect(update.ok()).toBe(true);
 for(let index=0;index<12;index++)await create(`Novo equipamento posterior ${index}`);
 const firstPage=await(await context.request.get(recordsPath)).json();
 expect(firstPage.records.some((record:any)=>record.id===target.id)).toBe(false);
 await page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('foi alterado entretanto');
 await expect(page.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Texto local conservado.');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Recarregar versão atual',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Nome / designação',exact:true})).toHaveValue('Equipamento revisto');
 await expect(page.getByRole('alert')).toHaveCount(0);
 await page.getByRole('textbox',{name:'Descrição',exact:true}).fill('Alteração revista após o conflito.');
 await page.getByRole('button',{name:'Guardar registo',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Editar registo',exact:true})).toHaveCount(0);
 const detail=await(await context.request.get(`${recordsPath}/${target.id}`)).json();
 expect(detail.record.version).toBe(3);
 expect(detail.record.description).toBe('Alteração revista após o conflito.');
 expect(detail.record.deleted_at).toBeNull();
 await context.close();
});
