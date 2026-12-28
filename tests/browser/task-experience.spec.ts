import {test,expect,type Page} from './fixtures';
async function login(page:Page){await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();}
const dueDate=()=>new Date(Date.now()+5*86400000).toISOString().slice(0,10);
test('administração configura explicitamente o serviço e cria uma tarefa pelo botão visível',async({page})=>{
 await login(page);await page.goto('/tarefas');
 const state=await(await page.request.get('/api/state')).json(),before=await(await page.request.get('/api/tasks/workspace')).json();
 const unit=before.units.find((u:any)=>u.department_id===state.user.department_id);
 const create=page.getByRole('button',{name:'Nova tarefa',exact:true});await expect(create).toBeVisible();await expect(create).toBeEnabled();
 if(!before.managed_units.length){
  await create.click();await expect(page.getByRole('dialog',{name:'Configurar a criação de tarefas',exact:true})).toBeVisible();
  expect((await(await page.request.get('/api/tasks/workspace')).json()).managed_units).toEqual([]);
  await page.getByRole('button',{name:'Fechar',exact:true}).click();expect((await(await page.request.get('/api/tasks/workspace')).json()).managed_units).toEqual([]);
  await create.click();await page.getByRole('combobox',{name:'Serviço de trabalho',exact:true}).selectOption(String(unit.id));await page.getByRole('button',{name:'Atribuir permissão e criar tarefa',exact:true}).click();
 }else await create.click();
 const form=page.getByRole('dialog',{name:'Nova tarefa',exact:true});await expect(form).toBeVisible();await expect(form.getByRole('combobox',{name:'Serviço / unidade',exact:true})).toHaveValue(String(unit.id));
 await page.getByLabel('Título',{exact:true}).fill('Primeira tarefa criada pela administração');await page.getByLabel('Descrição',{exact:true}).fill('Assunto pendente e observações para acompanhamento.');await page.getByLabel('Resultado esperado',{exact:true}).fill('Resposta institucional preparada.');await page.getByRole('combobox',{name:'Responsável pela execução',exact:true}).selectOption(String(state.user.id));await page.getByLabel('Prazo da tarefa',{exact:true}).fill(dueDate().split('-').reverse().join('/'));await page.getByRole('button',{name:'Registar tarefa',exact:true}).click();await expect(form).not.toBeVisible();await expect(page.getByRole('button',{name:/Abrir tarefa .*Primeira tarefa criada pela administração/})).toBeVisible();
 const workspace=await(await page.request.get('/api/tasks/workspace')).json();expect(workspace.managed_units).toContain(unit.id);const audit=await(await page.request.get('/api/state')).json();expect(audit.audit.some((e:any)=>e.entity==='task_grants'&&e.action==='grant'&&e.data.user_id===state.user.id)).toBe(true);
});
for(const width of [375,768,1280])test(`estados com cores e filtros legíveis por responsável e CD em ${width}px`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await login(page);
 const state=await(await page.request.get('/api/state')).json(),w=await(await page.request.get('/api/tasks/workspace')).json(),unit=w.units.find((u:any)=>u.department_id===state.user.department_id),joao=state.users.find((u:any)=>u.email==='joao@insp.test');const headers={'x-csrf-token':state.csrf};
 if(!joao.modules.includes('tasks')){const enabled=await page.request.patch(`/api/users/${joao.id}`,{headers,data:{name:joao.name,email:joao.email,department_id:joao.department_id,roles:joao.roles,active:true,modules:[...joao.modules,'tasks'],task_profile:'board'}});expect(enabled.ok(),await enabled.text()).toBe(true);}
 for(const grant of [{user_id:state.user.id,role:'service_manager',unit_id:unit.id},{user_id:joao.id,role:'board',unit_id:null}])expect((await page.request.post('/api/task-grants',{headers,data:grant})).ok()).toBe(true);
 const prefix=`Filtros ${width}`;
 const base={description:'Observações de teste',expected_result:'Resultado esperado confirmado',unit_id:unit.id,assignee_id:state.user.id,supervisor_id:null,board_id:null,due_date:dueDate()};
 for(const [index,status] of ['todo','in_progress','done'].entries()){
  const response=await page.request.post('/api/tasks',{headers,data:{...base,title:`${prefix} ${status}`,board_id:index<2?joao.id:null,priority:index===0?'high':index===1?'medium':'low'}});expect(response.ok()).toBe(true);const {id}=await response.json();
  if(status!=='todo')expect((await page.request.post(`/api/tasks/${id}/status`,{headers,data:{version:1,status,note:'Trabalho de teste concluído'}})).ok()).toBe(true);
 }
 await page.goto('/tarefas');await expect(page.getByRole('button',{name:'Nova tarefa',exact:true})).toBeVisible();
 const cardColors=await page.locator('.task-stat .stat-number').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color));expect(new Set(cardColors).size).toBe(4);
 await page.getByRole('searchbox',{name:'Pesquisar tarefas',exact:true}).fill(prefix);await expect(page.locator('.task-item')).toHaveCount(3);
 const badgeColors=await page.locator('.task-item .task-status').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color));expect(new Set(badgeColors).size).toBe(3);
 const stateFilters=page.getByRole('group',{name:'Filtrar por estado',exact:true});await stateFilters.getByRole('button',{name:/Em andamento/}).click();await expect(page.locator('.task-item')).toHaveCount(1);await expect(page.locator('.task-item .task-status')).toHaveText('Em andamento');await stateFilters.getByRole('button',{name:/Todos/}).click();await expect(page.locator('.task-item')).toHaveCount(3);
 await page.getByRole('button',{name:/^Filtros/}).click();await expect(page.getByRole('button',{name:/^Filtros/})).toHaveAttribute('aria-expanded','true');
 const panel=await page.locator('.task-filter-panel').boundingBox();expect(panel!.width).toBeGreaterThan(Math.min(300,width-110));
 for(const control of await page.locator('.task-advanced-filters select,.task-advanced-filters input:not([type=hidden])').all()){const box=(await control.boundingBox())!;expect(box.width).toBeGreaterThanOrEqual(160);expect(box.x).toBeGreaterThanOrEqual(panel!.x);expect(box.x+box.width).toBeLessThanOrEqual(panel!.x+panel!.width+1);}
 await page.getByRole('combobox',{name:'Filtrar por membro do Conselho Diretivo',exact:true}).selectOption(String(joao.id));await expect(page.locator('.task-item')).toHaveCount(2);await page.getByRole('combobox',{name:'Filtrar por prioridade',exact:true}).selectOption('high');await expect(page.locator('.task-item')).toHaveCount(1);
 await page.getByRole('combobox',{name:'Filtrar por responsável',exact:true}).selectOption(String(state.user.id));await page.getByRole('combobox',{name:'Filtrar por serviço / unidade',exact:true}).selectOption(String(unit.id));
 const href=await page.getByRole('link',{name:'Exportar CSV',exact:true}).getAttribute('href');expect(href).toContain(`board=${joao.id}`);const csv=await(await page.request.get(href!)).text();expect(csv).toContain(`${prefix} todo`);expect(csv).not.toContain(`${prefix} in_progress`);expect(csv).not.toContain(`${prefix} done`);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`artifacts/tarefas-filtros-cores-${width}.png`,fullPage:true});
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await page.getByRole('searchbox',{name:'Pesquisar tarefas',exact:true}).fill(prefix);await expect(page.locator('.task-item')).toHaveCount(3);await page.getByRole('combobox',{name:'Filtrar por membro do Conselho Diretivo',exact:true}).selectOption('none');await expect(page.locator('.task-item')).toHaveCount(1);await expect(page.locator('.task-item .task-status')).toHaveText('Executada');
 await page.getByRole('button',{name:new RegExp(`Abrir tarefa .*${prefix} done`)}).click();await expect(page.getByRole('heading',{name:'Histórico da tarefa',exact:true})).toBeVisible();await page.getByRole('button',{name:'Fechar',exact:true}).click();await page.goto('/tarefas/executadas');await expect(page.getByRole('button',{name:new RegExp(`Abrir tarefa .*${prefix} done`)})).toBeVisible();expect(errors).toEqual([]);await context.close();
});
