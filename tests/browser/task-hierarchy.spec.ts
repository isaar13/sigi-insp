import {test,expect,type Browser} from './fixtures';

async function session(browser:Browser,alias:string,width:number){
 const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'}),request=context.request;
 const initial=await(await request.get('/api/state')).json();
 expect((await request.post('/api/auth/login',{headers:{'x-csrf-token':initial.csrf},data:{email:`${alias}@insp.test`,password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 const state=await(await request.get('/api/state')).json();
 return {context,request,headers:{'x-csrf-token':state.csrf},page:await context.newPage(),state};
}

for(const width of [375,768,1280])test(`diretor atribui a coordenador e este delega na própria unidade em ${width}px`,async({browser})=>{
 const admin=await session(browser,'admin',width);
 expect((await admin.request.post('/api/task-units/insp-structure',{headers:admin.headers,data:{}})).ok()).toBe(true);
 const state=await(await admin.request.get('/api/state')).json();
 const root=state.organization_units.find((u:any)=>u.name==='Serviço de Laboratórios de Saúde Pública'),child=state.organization_units.find((u:any)=>u.name==='Laboratório de Virologia');
 const users=Object.fromEntries(['rui','gestor','ana','joao'].map(alias=>[alias,state.users.find((u:any)=>u.email===`${alias}@insp.test`)]));
 for(const [alias,profile,department] of [['rui','service_manager',root.department_id],['gestor','unit_manager',child.department_id],['ana','collaborator',child.department_id],['joao','board',null]] as const){
  const u=users[alias];expect((await admin.request.patch(`/api/users/${u.id}`,{headers:admin.headers,data:{name:u.name,email:u.email,department_id:department,active:true,roles:u.roles,modules:['transport','tasks'],task_profile:profile}})).ok()).toBe(true);
 }
 const director=await session(browser,'rui',width);await director.page.goto('/tarefas');
 await director.page.getByRole('button',{name:'Nova tarefa',exact:true}).click();
 const create=director.page.getByRole('dialog',{name:'Nova tarefa',exact:true});
 await create.getByRole('combobox',{name:'Serviço / unidade',exact:true}).selectOption(String(root.id));
 const executors=create.getByRole('combobox',{name:'Responsável pela execução',exact:true});
 await expect(executors.locator(`option[value="${users.gestor.id}"]`)).toContainText('Coordenador de serviço');
 await expect(executors.locator(`option[value="${users.ana.id}"]`)).toContainText('Colaborador');
 await expect(executors.locator(`option[value="${users.joao.id}"]`)).toHaveCount(0);
 await create.getByRole('button',{name:'Fechar',exact:true}).click();
 const title=`Delegação hierárquica ${width}`;
 const response=await director.request.post('/api/tasks',{headers:director.headers,data:{title,description:'Trabalho recebido no serviço superior',expected_result:'Relatório do laboratório',unit_id:root.id,assignee_id:users.gestor.id,supervisor_id:null,board_id:null,priority:'medium',due_date:'2027-06-20'}});
 expect(response.ok()).toBe(true);const {id}=await response.json();
 const coordinator=await session(browser,'gestor',width);await coordinator.page.goto('/tarefas');
 await coordinator.page.getByRole('button',{name:new RegExp(`Abrir tarefa .*${title}`)}).click();
 await coordinator.page.getByRole('button',{name:'Editar planeamento',exact:true}).click();
 const edit=coordinator.page.getByRole('dialog',{name:'Editar tarefa',exact:true});
 await expect(edit.getByText(/Para delegar esta tarefa/)).toBeVisible();
 const unit=edit.getByRole('combobox',{name:'Serviço / unidade',exact:true});await expect(unit).toHaveValue(String(child.id));await expect(unit.locator('option')).toHaveCount(1);
 const assigned=edit.getByRole('combobox',{name:'Responsável pela execução',exact:true});
 await expect(assigned.locator(`option[value="${users.rui.id}"]`)).toHaveCount(0);await expect(assigned.locator(`option[value="${users.joao.id}"]`)).toHaveCount(0);
 await assigned.selectOption(String(users.ana.id));expect(await coordinator.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await coordinator.page.screenshot({path:`artifacts/delegacao-hierarquia-${width}.png`,fullPage:true});
 await edit.getByRole('button',{name:'Guardar alterações',exact:true}).click();await expect(edit).not.toBeVisible();
 const detail=await(await coordinator.request.get(`/api/tasks/${id}`)).json();expect(detail.task.unit_id).toBe(child.id);expect(detail.task.assignee_id).toBe(users.ana.id);expect(detail.events.some((e:any)=>e.action==='update'&&e.detail.before.unit_id===root.id&&e.detail.after.unit_id===child.id)).toBe(true);
 await admin.context.close();await director.context.close();await coordinator.context.close();
});
