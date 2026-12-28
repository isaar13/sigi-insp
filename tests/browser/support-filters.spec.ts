import {test,expect} from './fixtures';
const tickets=[
 {id:1,number:'INSP-000003',subject:'Reparação do tablet',status:'Resolved',created:'2026-10-30 23:59:59',updated:'2026-10-30 23:59:59',requester:'João Gomes',url:''},
 {id:2,number:'577661',subject:'Manutenção',status:'Open',created:'2026-10-26 00:00:00',updated:'2026-10-30 00:00:00',requester:'Isaac Rosário',url:''},
 {id:3,number:'594537',subject:'Computador com problemas',status:'Closed',created:'2026-10-26 12:00:00',updated:'2026-10-26 12:00:00',requester:'João Gomes',url:''},
];
test.beforeEach(async({request})=>{
 const pre=await(await request.get('/api/state')).json();await request.post('/api/auth/login',{headers:{'X-CSRF-Token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}});
 const state=await(await request.get('/api/state')).json(),u=state.users.find((u:any)=>u.email==='admin@insp.test');
 const response=await request.patch(`/api/users/${u.id}`,{headers:{'X-CSRF-Token':state.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,integration_role:'it_admin',modules:[...new Set([...u.modules,'suporte'])]}});expect(response.ok()).toBeTruthy();
});
for(const width of [390,1440])test(`filtros de suporte combinados e acessíveis em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage(),errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/integrations/tickets',route=>{expect(route.request().method()).toBe('GET');return route.fulfill({json:{status:'ready',scope:'inventory',message:'Pedidos fictícios.',total:3,tickets}});});
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();await page.goto('/suporte');await page.getByRole('button',{name:'Vista de cartões dos pedidos',exact:true}).click();
 const filters=page.getByRole('search',{name:'Filtrar pedidos de assistência'}),cards=page.locator('.equipment-card');
 await expect(filters).toBeVisible();await expect(cards).toHaveCount(3);
 await filters.getByLabel('Pesquisar pedidos').fill('reparacao');await expect(cards).toHaveCount(1);await expect(cards.first()).toContainText('Resolvido');
 await filters.getByLabel('Pesquisar pedidos').fill('577661');await expect(cards).toHaveCount(1);await expect(cards.first()).toContainText('Aberto');
 await filters.getByRole('button',{name:'Limpar filtros dos pedidos'}).click();
 await filters.getByLabel('Estado do pedido').selectOption({label:'Fechado'});await filters.getByRole('combobox',{name:'Solicitante',exact:true}).selectOption('João Gomes');await expect(cards).toHaveCount(1);
 await filters.getByLabel('Pesquisar pedidos').fill('inexistente');await expect(page.getByRole('heading',{name:'Nenhum pedido corresponde aos filtros'})).toBeVisible();await expect(page.getByRole('status').filter({hasText:'0 de 3 pedidos'})).toBeVisible();
 await filters.getByRole('button',{name:'Limpar filtros dos pedidos'}).click();await expect(cards).toHaveCount(3);
 await filters.getByLabel('Criado desde',{exact:true}).fill('30/10/2026');await filters.getByLabel('Criado até',{exact:true}).fill('30/10/2026');await expect(cards).toHaveCount(1);await expect(cards.first()).toContainText('INSP-000003');
 await page.getByRole('button',{name:'Atualizar pedidos',exact:true}).click();await expect(cards).toHaveCount(1);await expect(filters.getByLabel('Criado desde',{exact:true})).toHaveValue('30/10/2026');
 await filters.getByLabel('Criado até',{exact:true}).fill('26/10/2026');await expect(page.getByRole('alert')).toContainText('A data final deve ser igual ou posterior');
 await filters.getByRole('button',{name:'Limpar filtros dos pedidos'}).click();await expect(cards).toHaveCount(3);
 const toggle=page.getByRole('group',{name:'Modo de visualização dos pedidos'});
 await expect(toggle.getByRole('button',{name:'Vista de cartões dos pedidos'})).toHaveAttribute('aria-pressed','true');
 const colors=await page.locator('.support-status').evaluateAll(elements=>elements.map(el=>getComputedStyle(el).backgroundColor));
 expect(new Set(colors).size).toBe(3);
 await expect(page.locator('.support-status-open')).toHaveText('Aberto');await expect(page.locator('.support-status-resolved')).toHaveText('Resolvido');await expect(page.locator('.support-status-closed')).toHaveText('Fechado');
 await toggle.getByRole('button',{name:'Vista de lista dos pedidos'}).click();await expect(toggle.getByRole('button',{name:'Vista de lista dos pedidos'})).toHaveAttribute('aria-pressed','true');await expect(cards).toHaveCount(0);
 const table=page.getByRole('region',{name:'Lista de pedidos de assistência'});await expect(table.locator('tbody tr')).toHaveCount(3);
 await expect(table.locator('.support-status-open')).toHaveText('Aberto');
 await filters.getByRole('combobox',{name:'Estado do pedido',exact:true}).selectOption({label:'Fechado'});await expect(table.locator('tbody tr')).toHaveCount(1);await expect(table).toContainText('594537');
 await page.getByRole('button',{name:'Atualizar pedidos',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(1);await expect(toggle.getByRole('button',{name:'Vista de lista dos pedidos'})).toHaveAttribute('aria-pressed','true');
 await filters.getByRole('button',{name:'Limpar filtros dos pedidos'}).click();await expect(table.locator('tbody tr')).toHaveCount(3);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/suporte-lista-${width}.png`,fullPage:true});
 await toggle.getByRole('button',{name:'Vista de cartões dos pedidos'}).click();await expect(cards).toHaveCount(3);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/suporte-filtros-${width}.png`,fullPage:true});
 expect(errors).toEqual([]);await context.close();
});
