import {test,expect} from './fixtures';
const equipment=Array.from({length:29},(_,i)=>({id:i+1,tag:`TAB-TESTE-${String(i+1).padStart(2,'0')}`,name:'Tablet de teste',model:'Samsung',category:'Tablets',categoryId:3,status:'Disponível',allocated:false,url:''}));
const tickets=equipment.map((item,i)=>({id:item.id,number:`INSP-TESTE-${String(i+1).padStart(2,'0')}`,subject:`Assistência ${i+1}`,status:'Open',requester:'Pessoa de teste',created:'2026-11-02 10:00:00',updated:'2026-11-02 10:00:00',url:''}));
test.beforeEach(async({request})=>{
 const pre=await(await request.get('/api/state')).json();await request.post('/api/auth/login',{headers:{'X-CSRF-Token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}});
 const state=await(await request.get('/api/state')).json(),u=state.users.find((u:any)=>u.email==='admin@insp.test');
 expect((await request.patch(`/api/users/${u.id}`,{headers:{'X-CSRF-Token':state.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,integration_role:'it_admin',modules:[...new Set([...u.modules,'patrimonio','suporte'])]}})).ok()).toBeTruthy();
});
for(const width of [390,1440])for(const area of ['patrimonio','suporte'] as const)test(`paginação de ${area} em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage();let remaining=29;
 await page.route('**/api/integrations/equipment',route=>route.fulfill({json:{status:'ready',scope:'inventory',total:remaining,equipment:equipment.slice(0,remaining),message:''}}));
 await page.route('**/api/integrations/tickets',route=>{expect(route.request().method()).toBe('GET');return route.fulfill({json:{status:'ready',scope:'inventory',total:remaining,tickets:tickets.slice(0,remaining),message:''}});});
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();await page.goto('/'+area);
 const cards=page.locator('.equipment-card'),controls=page.locator('.collection-controls'),size=controls.getByRole('combobox'),next=controls.getByRole('button',{name:'Página seguinte',exact:true}),previous=controls.getByRole('button',{name:'Página anterior',exact:true});
 await expect(page.getByRole('button',{name:area==='patrimonio'?'Vista de lista':'Vista de lista dos pedidos',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.equipment-table tbody tr')).toHaveCount(12);await page.getByRole('button',{name:area==='patrimonio'?'Vista de cartões':'Vista de cartões dos pedidos',exact:true}).click();
 await expect(cards).toHaveCount(12);await expect(controls).toContainText('1–12 de 29');await expect(previous).toBeDisabled();
 await next.click();await expect(cards.first()).toContainText(area==='patrimonio'?'TAB-TESTE-13':'INSP-TESTE-13');await expect(controls).toContainText('13–24 de 29');
 await page.getByRole('button',{name:area==='patrimonio'?'Vista de lista':'Vista de lista dos pedidos',exact:true}).click();const rows=page.locator('.equipment-table tbody tr');await expect(rows).toHaveCount(12);await expect(rows.first()).toContainText(area==='patrimonio'?'TAB-TESTE-13':'INSP-TESTE-13');
 await next.click();await expect(rows).toHaveCount(5);await expect(next).toBeDisabled();await expect(controls).toContainText('25–29 de 29');
 const search=page.getByRole('searchbox',{name:area==='patrimonio'?'Pesquisar':'Pesquisar pedidos',exact:true});await search.fill(area==='patrimonio'?'TAB-TESTE-01':'INSP-TESTE-01');await expect(rows).toHaveCount(1);await expect(controls).toContainText('1–1 de 1');await expect(previous).toBeDisabled();
 await search.fill('sem correspondência');await expect(controls).toContainText(area==='patrimonio'?'0 equipamentos':'0 pedidos de assistência');await expect(next).toBeDisabled();
 await page.getByRole('button',{name:area==='patrimonio'?'Limpar filtros':'Limpar filtros dos pedidos',exact:true}).click();await expect(rows).toHaveCount(12);await size.selectOption('24');await expect(rows).toHaveCount(24);await next.click();await expect(rows).toHaveCount(5);
 // A refresh that shrinks the dataset clamps an invalid page instead of leaving an empty screen.
 remaining=2;await page.getByRole('button',{name:area==='patrimonio'?'Atualizar equipamentos':'Atualizar pedidos',exact:true}).click();await expect(rows).toHaveCount(2);await expect(controls).toContainText('1–2 de 2');await expect(previous).toBeDisabled();
 await size.selectOption('48');await expect(rows).toHaveCount(2);await page.getByRole('button',{name:area==='patrimonio'?'Vista de cartões':'Vista de cartões dos pedidos',exact:true}).click();await expect(cards).toHaveCount(2);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await controls.scrollIntoViewIfNeeded();await page.screenshot({path:`artifacts/${area}-paginacao-${width}.png`});await context.close();
});
