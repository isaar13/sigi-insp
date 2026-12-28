import {test,expect,type Page} from './fixtures';
async function login(page:Page,alias:string){await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill(`${alias}@insp.test`);await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();}
const equipment=[{id:1,tag:'TAB-TESTE-01',name:'Tablet',model:'Samsung',category:'Tablets',categoryId:3,status:'Em uso / Atribuído',allocated:true,assignedTo:'Lúcia',location:'Praia',url:''},{id:2,tag:'PC-TESTE-01',name:'Computador',model:'Dell',category:'PC DESKTOP',categoryId:2,status:'Ready to Deploy',allocated:false,assignedTo:'',location:'Praia',url:''}];
test.beforeEach(async({request})=>{
 const pre=await(await request.get('/api/state')).json();await request.post('/api/auth/login',{headers:{'X-CSRF-Token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}});
 let state=await(await request.get('/api/state')).json();
 for(const [email,role] of [['lucia@insp.test','viewer'],['admin@insp.test','it_admin']]){
  const u=state.users.find((u:any)=>u.email===email);const response=await request.patch(`/api/users/${u.id}`,{headers:{'X-CSRF-Token':state.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,integration_role:role,modules:[...new Set([...u.modules,'patrimonio','suporte'])]}});expect(response.ok()).toBeTruthy();
 }
});
for(const width of [390,1440])test(`consulta INSP, históricos e envio de assistência em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage();let created=0;
 await page.route('**/api/integrations/equipment',route=>route.fulfill({json:{status:'ready',scope:'inventory',equipment,total:2,message:''}}));
 await page.route('**/api/integrations/equipment/1/history*',route=>route.fulfill({json:{status:'ready',offset:0,total:1,entries:[{id:1,date:'2026-11-02 10:00:00',action:'Alocação',actor:'Equipa TI',target:'Lúcia'}],message:''}}));
 await page.route('**/api/integrations/tickets/11/history*',route=>route.fulfill({json:{status:'ready',offset:0,total:2,entries:[{id:1,date:'2026-11-02 10:00:00',action:'Mensagem',actor:'Lúcia',body:'O tablet não liga.'},{id:2,date:'2026-11-02 11:00:00',action:'Resposta de TI',actor:'TI',body:'Vamos verificar o carregador.'}],message:''}}));
 await page.route('**/api/integrations/tickets',async route=>{
  if(route.request().method()==='POST'){
   expect(route.request().postDataJSON()).toEqual({subject:'Tablet não liga',message:'O tablet não liga mesmo ligado ao carregador.'});created++;return route.fulfill({status:201,json:{number:'INSP-TESTE-001',message:'Pedido de assistência criado com sucesso.'}});
  }
  return route.fulfill({json:{status:'ready',scope:'mine',total:1,tickets:[{id:11,number:'INSP-TESTE-001',subject:'Tablet não liga',status:'Open',requester:'Lúcia',created:'2026-11-02 10:00:00',updated:'2026-11-02 11:00:00',url:''}],message:''}});
 });
 await login(page,'lucia');await page.goto('/patrimonio');
 await expect(page.getByRole('link',{name:'Abrir Património',exact:true})).toHaveCount(0);await expect(page.getByRole('link',{name:'Ver no património',exact:true})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Inventário do INSP',exact:true})).toBeVisible();
 await expect(page.locator('.equipment-status-badges').first()).toContainText('Alocado');await expect(page.locator('.equipment-status-badges').last()).toContainText('Não alocado');
 await page.getByRole('button',{name:'Ver histórico',exact:true}).first().click();let dialog=page.getByRole('dialog');await expect(dialog).toContainText('Equipa TI');await expect(dialog).toContainText('Alocação');await expect(dialog).toHaveCSS('opacity','1');await page.screenshot({path:`artifacts/patrimonio-historico-${width}.png`});await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.goto('/suporte');await expect(page.getByRole('link',{name:'Abrir Suporte Técnico',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Ver histórico do pedido',exact:true}).click();dialog=page.getByRole('dialog');await expect(dialog).toContainText('Vamos verificar o carregador.');await expect(dialog).not.toContainText('Nota interna');await expect(dialog).toHaveCSS('opacity','1');await page.screenshot({path:`artifacts/suporte-historico-${width}.png`});await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.getByLabel('Assunto',{exact:true}).fill('Tablet não liga');await page.getByLabel('Descrição',{exact:true}).fill('O tablet não liga mesmo ligado ao carregador.');await page.getByRole('button',{name:'Enviar pedido',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Número: INSP-TESTE-001'})).toBeVisible();await expect(page.getByLabel('Assunto',{exact:true})).toHaveValue('');expect(created).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await context.close();
});
test('somente TI tem atalhos diretos, mesmo que a consulta pertença a um administrador do portal',async({page})=>{
 await login(page,'admin');await page.goto('/patrimonio');await expect(page.getByRole('link',{name:'Abrir Património',exact:true})).toBeVisible();
 await page.goto('/suporte');await expect(page.getByRole('link',{name:'Abrir Suporte Técnico',exact:true})).toBeVisible();
});
