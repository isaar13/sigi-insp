import {test,expect,type Page} from './fixtures';
async function login(page:Page){await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();}
for(const width of [375,768,1280])test(`organograma, titulares e associação explícita de contas em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page);await page.goto('/tarefas/configuracao');await expect(page.getByRole('heading',{name:'Organograma e responsáveis do INSP',exact:true})).toBeVisible();
 const before=await(await page.request.get('/api/tasks/workspace')).json();
 const load=page.getByRole('button',{name:'Carregar estrutura do documento',exact:true});
 if(await load.count()){await load.click();await expect(page.getByRole('status')).toContainText('Estrutura do documento carregada');}
 await expect(page.getByRole('button',{name:'Estrutura carregada',exact:true})).toBeDisabled();
 for(const name of ['Wilson Silvestre de Carvalho Correia','Catarina Varela Monteiro da Veiga','Ngibo Mubeta Fernandes','Silvânia da Veiga Leal','Regina Marise Fernandes Rodrigues'])await expect(page.getByText(name,{exact:true})).toBeVisible();
 await expect(page.locator('.task-org-services')).toContainText('Responsabilidade provisória');
 await expect(page.locator('.task-org-board')).toContainText('Sandra Brito');await expect(page.locator('.task-org-board')).toContainText('Presidente');await expect(page.locator('.task-org-board')).toContainText('Elisabete Lima');await expect(page.locator('.task-org-board')).toContainText('Jailson Lopes');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/organograma-insp-${width}.png`,fullPage:true});
 await expect(page.getByRole('heading',{name:'Perfis de Gestão de Tarefas',exact:true})).toBeVisible();await expect(page.locator('.task-profile-card')).toHaveCount(4);await expect(page.getByRole('combobox',{name:'Âmbito do acesso',exact:true})).toHaveCount(0);
 const service=page.locator('.task-org-service').filter({has:page.getByRole('heading',{name:'Serviço de Investigação, Ciência, Inovação e Formação',exact:true})});
 await service.getByRole('button',{name:'Gerir utilizadores',exact:true}).click();await expect(page).toHaveURL(/\/administracao$/);await expect(page.getByRole('heading',{name:'Contas e perfis',exact:true})).toBeVisible();
 expect((await(await page.request.get('/api/tasks/workspace')).json()).grants).toEqual(before.grants);expect(errors).toEqual([]);await context.close();
});
