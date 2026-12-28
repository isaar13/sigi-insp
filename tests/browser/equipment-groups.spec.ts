import {test,expect} from './fixtures';
const equipment=Array.from({length:84},(_,i)=>({id:i+1,tag:`EQ-TESTE-${String(i+1).padStart(3,'0')}`,name:'Equipamento fictício',model:'Modelo de teste',category:i<30?'Tablets':i<76?'Computadores — tipo por confirmar':i===76?'PC DESKTOP':'Rede',categoryId:i<30?3:i<76?8:i===76?2:9,status:'Pronto para implementar',url:'http://inventory.test/hardware/'+(i+1),assignedTo:'',location:'Praia'}));
test.beforeEach(async({request})=>{
 const pre=await(await request.get('/api/state')).json();await request.post('/api/auth/login',{headers:{'X-CSRF-Token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}});
 const state=await(await request.get('/api/state')).json(),u=state.users.find((u:any)=>u.email==='admin@insp.test');
 const response=await request.patch(`/api/users/${u.id}`,{headers:{'X-CSRF-Token':state.csrf},data:{name:u.name,email:u.email,department_id:u.department_id,roles:u.roles,active:true,integration_role:'it_admin',modules:[...new Set([...u.modules,'patrimonio'])]}});expect(response.ok()).toBeTruthy();
});
for(const width of [390,1440])test(`contagens e grupos de património em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage();
 await page.route('**/api/integrations/equipment',route=>route.fulfill({json:{status:'ready',scope:'inventory',message:'Dados fictícios.',total:84,equipment}}));
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();await page.goto('/patrimonio');await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 const groups=page.getByRole('group',{name:'Equipamentos por tipo'}),cards=page.locator('.equipment-card');
 await expect(groups).toBeVisible();await expect(groups.locator('.equipment-group-count')).toHaveText(['84','30','47','0']);await expect(cards).toHaveCount(12);
 await groups.getByRole('button',{name:/Tablets/}).click();await expect(cards).toHaveCount(12);await expect(groups.getByRole('button',{name:/Tablets/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('status').filter({hasText:'30 de 84 equipamentos'})).toBeVisible();
 // Summary counts describe the authorized inventory and stay stable under filters.
 await page.getByRole('searchbox',{name:'Pesquisar',exact:true}).fill('EQ-TESTE-001');await expect(cards).toHaveCount(1);await expect(groups.locator('.equipment-group-count')).toHaveText(['84','30','47','0']);
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await expect(cards).toHaveCount(12);await expect(groups.getByRole('button',{name:/Todos os equipamentos/})).toHaveAttribute('aria-pressed','true');
 await groups.getByRole('button',{name:/Computadores/}).click();await expect(cards).toHaveCount(12);
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();await expect(page.locator('.equipment-table tbody tr')).toHaveCount(12);
 await page.getByRole('button',{name:'Atualizar equipamentos',exact:true}).click();await expect(page.locator('.equipment-table tbody tr')).toHaveCount(12);
 await groups.getByRole('button',{name:/Portáteis/}).click();await expect(page.getByRole('heading',{name:'Nenhum equipamento encontrado'})).toBeVisible();await expect(groups.locator('.equipment-group-count')).toHaveText(['84','30','47','0']);
 await groups.getByRole('button',{name:/Tablets/}).click();await page.getByRole('combobox',{name:'Categoria',exact:true}).selectOption('PC DESKTOP');await expect(groups.getByRole('button',{name:/Todos os equipamentos/})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.equipment-table tbody tr')).toHaveCount(1);
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await expect(page.locator('.equipment-table tbody tr')).toHaveCount(12);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`artifacts/patrimonio-contagens-${width}.png`});await context.close();
});
