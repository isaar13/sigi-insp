import {test,expect,type Page} from './fixtures';
async function login(page:Page,alias='admin'){
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill(`${alias}@insp.test`);await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();
}
test.beforeEach(async({request})=>{
 // This context belongs to the isolated Playwright database. Grant only its synthetic admin.
 const pre=await(await request.get('/api/state')).json();
 await request.post('/api/auth/login',{headers:{'X-CSRF-Token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}});
 const state=await(await request.get('/api/state')).json(),user=state.users.find((u:any)=>u.email==='admin@insp.test');
 const result=await request.patch(`/api/users/${user.id}`,{headers:{'X-CSRF-Token':state.csrf},data:{name:user.name,email:user.email,department_id:user.department_id,roles:user.roles,active:true,integration_role:'it_admin',modules:[...new Set([...user.modules,'patrimonio','suporte'])]}});
 expect(result.ok()).toBeTruthy();
});
for(const width of [390,1440])test(`integrações locais, consulta e acessos externos em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();const errors:string[]=[],externalRequests:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 // Never navigate to production, including by mistake during these tests.
 await context.route('http://10.72.48.52:**/*',route=>{externalRequests.push(route.request().url());return route.abort();});
 await login(page);await expect(page.getByRole('heading',{name:'Património',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Suporte Técnico',exact:true})).toBeVisible();
 await page.getByRole('link',{name:/Consulta e acesso à plataforma.*Abrir Património/}).click();
 await expect(page).toHaveURL(/\/patrimonio$/);await expect(page.getByRole('heading',{name:'Consulta por ativar',exact:true})).toBeVisible();
 const external=page.getByRole('link',{name:'Abrir Património',exact:true});await expect(external).toHaveAttribute('href','http://10.72.48.52:8000');await expect(external).toHaveAttribute('target','_blank');await expect(external).toHaveAttribute('rel','noopener noreferrer');
 await page.screenshot({path:`artifacts/portal-patrimonio-${width}.png`,fullPage:true});
 await page.route('**/api/integrations/equipment',route=>route.fulfill({json:{status:'ready',message:'Equipamentos fictícios de teste.',total:1,equipment:[{id:1,tag:'TAB-TESTE-01',name:'Tablet de teste',model:'Samsung Android',category:'Tablets',status:'Atribuído',url:'http://10.72.48.52:8000/hardware/1'}]}}));
 await page.getByRole('button',{name:'Atualizar equipamentos',exact:true}).click();await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();await expect(page.getByRole('heading',{name:'TAB-TESTE-01',exact:true})).toBeVisible();await expect(page.getByRole('link',{name:'Ver no património',exact:false})).toHaveAttribute('href','http://10.72.48.52:8000/hardware/1');
 await page.screenshot({path:`artifacts/portal-patrimonio-exemplo-${width}.png`,fullPage:true});
 await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.app-launcher-tile-grid').getByRole('button',{name:/Suporte TIC/}).click();await expect(page).toHaveURL(/\/suporte$/);await expect(page.getByRole('link',{name:'Abrir Suporte Técnico',exact:true})).toHaveAttribute('href','http://10.72.48.52:8080');await expect(page.getByRole('button',{name:'Enviar pedido',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Assistência técnica do INSP',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/portal-suporte-${width}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(externalRequests).toEqual([]);await context.close();
});
test('conta sem autorização não vê módulos nem consulta o património',async({page})=>{
 await login(page,'ana');await expect(page.getByRole('heading',{name:'Património',exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Suporte Técnico',exact:true})).toHaveCount(0);
 expect((await page.request.get('/api/integrations/equipment?email=admin@insp.test')).status()).toBe(403);
 await page.goto('/patrimonio');await expect(page.getByRole('alert')).toContainText('não tem acesso a Património');await expect(page.getByRole('heading',{name:'Os meus equipamentos',exact:true})).toHaveCount(0);
});
