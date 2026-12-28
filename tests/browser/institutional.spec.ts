import {test,expect} from './fixtures';
import {pool} from '../../packages/database/index.js';

for(const width of [375,1280])test(`estrutura institucional, vínculo e navegação em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'}),page=await context.newPage();
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await pool.query("UPDATE users SET modules=array_append(modules,'stocks') WHERE email='admin@insp.test' AND NOT 'stocks'=ANY(modules)");
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();
 await page.goto('/administracao/estrutura');await expect(page.getByRole('heading',{name:'Estrutura institucional',exact:true,level:1})).toBeVisible();
 await page.getByRole('button',{name:'Preparar todas as áreas do organograma',exact:true}).click();await expect(page.getByRole('status')).toContainText('Todas as áreas do organograma');
 const state=await(await page.request.get('/api/state')).json(),config=await(await page.request.get('/api/institutional/configuration')).json();
 const lab=config.workspaces.find((w:any)=>w.code==='laboratorios');
 await page.getByRole('combobox',{name:'Utilizador',exact:true}).selectOption(String(state.user.id));await page.getByRole('combobox',{name:'Unidade',exact:true}).selectOption(String(lab.unit_id));
 await page.getByLabel('Responsabilidade',{exact:true}).fill('Colaborador de teste');await page.getByLabel('Fundamento da atribuição',{exact:true}).fill('Atribuição de teste funcional da navegação');
 await page.getByRole('button',{name:'Registar vínculo',exact:true}).click();await expect(page.getByRole('status')).toContainText('Vínculo registado');
 if(width<768)await page.getByRole('button',{name:'Abrir menu',exact:true}).click();
 const areasToggle=page.locator('.sidebar').getByRole('button',{name:'Áreas institucionais',exact:true}),areaLinks=page.locator('#nav-group-areas');
 await expect(areasToggle).toHaveAttribute('aria-expanded','true');await expect(areaLinks.getByRole('link',{name:'Serviço Laboratório de Saúde Pública',exact:true})).toBeVisible();
 await areasToggle.click();await expect(areasToggle).toHaveAttribute('aria-expanded','false');await expect(areaLinks).toBeHidden();
 await areasToggle.focus();await page.keyboard.press('Space');await expect(areasToggle).toHaveAttribute('aria-expanded','true');await expect(areaLinks).toBeVisible();
 const link=page.locator('.sidebar').getByRole('link',{name:'Serviço Laboratório de Saúde Pública',exact:true});await link.click();
 await expect(page).toHaveURL(/\/areas\/laboratorios$/);await expect(page.getByRole('heading',{name:'Serviços partilhados autorizados',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Registos da área',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Serviços partilhados autorizados',exact:true})).toBeVisible();
 await expect(page.getByText('Pedidos de transporte próprios em aberto nesta área',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`artifacts/insp-area-laboratorios-${width}.png`,fullPage:true});
 await page.goto('/meu-trabalho');await expect(page.locator('h1')).toHaveText('O meu trabalho');
 await expect(page.getByRole('button',{name:'Stocks autorizados',exact:true})).toBeVisible();
 await page.goto('/administracao/estrutura');
 const membershipRow=page.locator('tbody tr').filter({hasText:state.user.name}).filter({hasText:config.units.find((u:any)=>u.id===lab.unit_id).name}).filter({has:page.getByRole('button',{name:'Revogar vínculo',exact:true})}).last();
 await membershipRow.getByRole('button',{name:'Revogar vínculo',exact:true}).click();await page.getByLabel('Fundamento da revogação',{exact:true}).fill('Fim do vínculo de teste após verificação institucional');await page.getByRole('button',{name:'Registar revogação do vínculo',exact:true}).click();await expect(page.getByRole('status')).toContainText('Vínculo revogado');
 const remaining=await(await page.request.get('/api/institutional/workspaces')).json();expect(remaining.some((w:any)=>w.code==='laboratorios')).toBe(false);
 expect(errors).toEqual([]);await context.close();
});

