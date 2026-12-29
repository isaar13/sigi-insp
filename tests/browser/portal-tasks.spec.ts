import {test,expect,type Page} from './fixtures';

async function login(page:Page,alias='admin'){
 await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill(`${alias}@insp.test`);await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();
}
for(const width of [375,768,1280])test(`portal e mudança de módulo com ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'}),page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page,'ana');await expect(page.locator('a[href="/transportes"].module-card')).toBeVisible();await expect(page.locator('a[href="/tarefas"].module-card')).toBeVisible();await page.screenshot({path:`artifacts/portal-insp-${width}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.locator('a[href="/tarefas"].module-card').click();await expect(page.getByRole('heading',{name:'Gestão de Tarefas',exact:true})).toBeVisible();await expect(page.locator('.tasks-area .task-stats')).toBeVisible();
 await expect(page.getByRole('button',{name:'Nova tarefa',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Nova tarefa',exact:true})).toBeDisabled();
 if(width<1024)await page.getByRole('button',{name:'Menu',exact:true}).click();
 await page.getByRole('link',{name:'Minhas tarefas',exact:true}).click();await expect(page).toHaveURL(/\/tarefas\/minhas$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`artifacts/tarefas-insp-${width}.png`,fullPage:true});
 await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.ephem-grid').getByRole('button',{name:/Transportes/}).click();await expect(page.getByRole('heading',{name:'Gestão de viaturas do INSP',exact:true})).toBeVisible();
 await page.goBack();await expect(page.getByRole('heading',{name:'Minhas tarefas',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Minhas tarefas',exact:true})).toBeVisible();
 expect(errors).toEqual([]);await context.close();
});
for(const width of [375,1280])test(`chefia atribui e colaborador executa tarefa com histórico e anexos em ${width}px`,async({browser})=>{
 const adminContext=await browser.newContext({viewport:{width,height:950}}),managerContext=await browser.newContext({viewport:{width,height:950}}),employeeContext=await browser.newContext({viewport:{width,height:950}});
 const admin=await adminContext.newPage(),manager=await managerContext.newPage(),employee=await employeeContext.newPage();const errors:string[]=[];for(const page of [admin,manager,employee])page.on('pageerror',e=>errors.push(e.message));
 await login(admin);await admin.goto('/tarefas/configuracao');await expect(admin.getByRole('heading',{name:'Perfis de Gestão de Tarefas',exact:true})).toBeVisible();
 const state=await (await admin.request.get('/api/state')).json(),workspace=await(await admin.request.get('/api/tasks/workspace')).json();
 const ana=state.users.find((u:any)=>u.email==='ana@insp.test'),gestor=state.users.find((u:any)=>u.email==='gestor@insp.test'),unit=workspace.units.find((u:any)=>u.department_id===ana.department_id);
 await admin.getByRole('button',{name:'Gerir utilizadores e perfis',exact:true}).click();const managerRow=admin.locator('.user-row').filter({hasText:'gestor@insp.test'});await managerRow.getByRole('button',{name:'Editar',exact:true}).click();await admin.getByRole('combobox',{name:'Serviço / departamento',exact:true}).selectOption(`unit:${unit.id}`);await admin.getByRole('combobox',{name:'Perfil em Gestão de Tarefas',exact:true}).selectOption('service_manager');await admin.getByRole('button',{name:'Guardar utilizador',exact:true}).click();await expect(admin.getByRole('dialog')).not.toBeVisible();await expect(managerRow).toContainText('Diretor de serviço');
 await login(manager,'gestor');await manager.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await manager.locator('.ephem-grid').getByRole('button',{name:/Tarefas/}).click();await manager.getByRole('button',{name:'Nova tarefa',exact:true}).click();
 const title=`Tarefa de verificação ${width}`;
 await manager.getByLabel('Título',{exact:true}).fill(title);await manager.getByLabel('Descrição',{exact:true}).fill('Coordenar a preparação do relatório do serviço.');await manager.getByLabel('Resultado esperado',{exact:true}).fill('Relatório de acompanhamento entregue.');
 await manager.getByRole('combobox',{name:'Serviço / unidade',exact:true}).last().selectOption(String(unit.id));await manager.getByRole('combobox',{name:'Responsável pela execução',exact:true}).selectOption(String(ana.id));await manager.getByRole('combobox',{name:'Supervisor (opcional)',exact:true}).selectOption(String(gestor.id));await manager.getByLabel('Prazo da tarefa',{exact:true}).fill('21/12/2026');await manager.getByRole('button',{name:'Registar tarefa',exact:true}).click();await expect(manager.getByRole('dialog')).not.toBeVisible();await expect(manager.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)})).toBeVisible();
 await login(employee,'ana');await employee.goto('/tarefas/minhas');await employee.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)}).click();await expect(employee.getByRole('button',{name:'Editar planeamento',exact:true})).toHaveCount(0);
 await employee.getByLabel('Novo comentário',{exact:true}).fill('Recolha de informação concluída.');await employee.getByRole('button',{name:'Adicionar comentário',exact:true}).click();await expect(employee.locator('.task-comment')).toContainText('Recolha de informação concluída.');
 await employee.locator('input[type=file]').setInputFiles({name:'relatorio.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nRelatório de teste')});await employee.getByRole('button',{name:'Enviar anexo',exact:true}).click();await expect(employee.getByRole('link',{name:/relatorio.pdf/})).toBeVisible();
 await employee.getByRole('combobox',{name:'Estado da tarefa',exact:true}).selectOption('done');await employee.getByLabel('Nota de atualização / conclusão',{exact:true}).fill('Relatório entregue ao serviço.');await employee.getByRole('button',{name:'Guardar estado',exact:true}).click();await expect(employee.getByText('Relatório entregue ao serviço.',{exact:false}).first()).toBeVisible();await expect(employee.getByRole('button',{name:'Reabrir com justificação',exact:true})).toHaveCount(0);
 expect(await employee.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await employee.screenshot({path:`artifacts/tarefa-detalhe-${width}.png`,fullPage:true});await employee.getByRole('button',{name:'Fechar',exact:true}).click();
 await employee.goto('/tarefas/executadas');await expect(employee.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)})).toBeVisible();
 await manager.reload();await manager.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)}).click();await manager.getByLabel('Motivo da reabertura',{exact:true}).fill('Completar os indicadores de execução.');await manager.getByRole('button',{name:'Reabrir com justificação',exact:true}).click();await expect(manager.getByRole('heading',{name:'Atualizar estado',exact:true})).toBeVisible();await expect(manager.getByText('Tarefa reaberta',{exact:false})).toBeVisible();
 await manager.getByRole('button',{name:'Fechar',exact:true}).click();await manager.goto('/tarefas/relatorios');await expect(manager.getByRole('heading',{name:'Relatório de tarefas',exact:true})).toBeVisible();
 await admin.goto('/tarefas/todas');await expect(admin.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)})).toHaveCount(0);expect(errors).toEqual([]);
 await adminContext.close();await managerContext.close();await employeeContext.close();
});
