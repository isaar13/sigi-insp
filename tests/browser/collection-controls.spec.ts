import {test,expect} from './fixtures';

async function login(context:import('@playwright/test').BrowserContext){
 const pre=await(await context.request.get('/api/state')).json();
 expect((await context.request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 return(await context.request.get('/api/state')).json();
}

test('catálogo e tarefas alternam entre cartões e lista e paginam os resultados filtrados',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
 let state=await login(context),headers={'x-csrf-token':state.csrf};
 if(!state.user.modules.includes('stocks')){
  const user=state.user;
  expect((await context.request.patch(`/api/users/${user.id}`,{headers,data:{name:user.name,email:user.email,department_id:user.department_id,active:true,roles:user.roles,modules:[...user.modules,'stocks']}})).ok()).toBe(true);
  state=await login(context);headers={'x-csrf-token':state.csrf};
 }
 const stockResponse=await context.request.get('/api/stocks/workspace');expect(stockResponse.ok(),await stockResponse.text()).toBe(true);const stockWorkspace=await stockResponse.json(),stockPrefix='PAG-UI-';expect(stockWorkspace.categories?.length,JSON.stringify(stockWorkspace)).toBeGreaterThan(0);
 for(let index=0;index<13;index++){
  const response=await context.request.post('/api/stocks/items',{headers,data:{code:`${stockPrefix}${String(index+1).padStart(2,'0')}`,name:`Produto paginado ${index+1}`,category_id:stockWorkspace.categories[0].id,unit:'unidade',minimum:0,track_lots:false,expiry_required:false,notes:'',active:true}});
  expect(response.ok(),await response.text()).toBe(true);
 }
 await page.goto('/stocks/materiais');
 const stockSearch=page.getByRole('searchbox',{name:'Pesquisar material',exact:true});await stockSearch.fill(stockPrefix);
 await expect(page.locator('.stock-item')).toHaveCount(12);
 await expect(page.locator('.collection-count')).toHaveText('A mostrar 1–12 de 13 materiais');
 await expect(page.getByRole('navigation',{name:'Paginação de materiais'})).toContainText('Página 1 de 2');
 await expect(page.locator('.stock-item-grid')).toHaveAttribute('data-view','cards');
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.stock-item-grid')).toHaveAttribute('data-view','list');
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.stock-item-grid')).toHaveAttribute('data-view','cards');
 await page.getByRole('button',{name:'Página seguinte'}).click();
 await expect(page.locator('.stock-item')).toHaveCount(1);
 await expect(page.locator('.collection-count')).toHaveText('A mostrar 13–13 de 13 materiais');
 await expect(page.getByRole('navigation',{name:'Paginação de materiais'})).toContainText('Página 2 de 2');

 await page.goto('/stocks');
 const alertCount=await page.locator('.collection-count').innerText(),alertTotal=Number(alertCount.match(/de (\d+) alertas/)?.[1]);
 expect(alertCount).toMatch(/A mostrar 1–12 de \d+ alertas/);
 expect(alertTotal).toBeGreaterThanOrEqual(13);
 const alertPages=Math.ceil(alertTotal/12);
 await expect(page.getByRole('navigation',{name:'Paginação de alertas'})).toContainText(`Página 1 de ${alertPages}`);
 await expect(page.locator('.stock-alert-list')).toHaveAttribute('data-view','cards');
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.stock-alert-list')).toHaveAttribute('data-view','list');
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.stock-alert-list')).toHaveAttribute('data-view','cards');
 await expect(page.locator('.stock-alert')).toHaveCount(12);
 await page.getByRole('button',{name:'Página seguinte'}).click();
 const alertPageEnd=Math.min(24,alertTotal);
 await expect(page.locator('.collection-count')).toHaveText(`A mostrar 13–${alertPageEnd} de ${alertTotal} alertas`);
 await expect(page.locator('.stock-alert')).toHaveCount(alertPageEnd-12);
 await expect(page.getByRole('navigation',{name:'Paginação de alertas'})).toContainText(`Página 2 de ${alertPages}`);
 await page.setViewportSize({width:375,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.setViewportSize({width:1280,height:900});

 const taskWorkspace=await(await context.request.get('/api/tasks/workspace')).json(),unit=taskWorkspace.units.find((entry:any)=>entry.department_id===state.user.department_id)||taskWorkspace.units.find((entry:any)=>entry.active);
 expect(unit).toBeTruthy();
 const grant=await context.request.post('/api/task-grants',{headers,data:{user_id:state.user.id,role:'service_manager',unit_id:unit.id}});
 expect(grant.ok(),await grant.text()).toBe(true);
 const dueDate=new Date(Date.now()+7*86400000).toISOString().slice(0,10),taskPrefix='Tarefa paginada UI';
 for(let index=0;index<13;index++){
  const response=await context.request.post('/api/tasks',{headers,data:{title:`${taskPrefix} ${index+1}`,description:'Teste de paginação da lista de tarefas.',expected_result:'Os controlos mostram a página e a contagem corretas.',unit_id:unit.id,assignee_id:state.user.id,supervisor_id:null,board_id:null,priority:'medium',due_date:dueDate}});
  expect(response.ok(),await response.text()).toBe(true);
 }
 await page.goto('/tarefas/todas');
 await page.getByRole('searchbox',{name:'Pesquisar tarefas',exact:true}).fill(taskPrefix);
 await expect(page.locator('.task-item')).toHaveCount(12);
 await expect(page.locator('.collection-count')).toHaveText('A mostrar 1–12 de 13 tarefas');
 await expect(page.locator('.task-items')).toHaveAttribute('data-view','cards');
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.task-items')).toHaveAttribute('data-view','list');
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.task-items')).toHaveAttribute('data-view','cards');
 await page.getByRole('button',{name:'Página seguinte'}).click();
 await expect(page.locator('.task-item')).toHaveCount(1);
 await expect(page.getByRole('navigation',{name:'Paginação de tarefas'})).toContainText('Página 2 de 2');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

 await page.setViewportSize({width:375,height:844});
 await page.goto('/viaturas');
 await expect(page.locator('.fleet[data-view=cards]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.fleet[data-view=list]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.fleet[data-view=cards]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.goto('/pedidos');
 await expect(page.locator('.request-list-view[data-view=cards]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.request-list-view[data-view=list]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.request-list-view[data-view=cards]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.goto('/motoristas');
 await expect(page.locator('.driver-grid[data-view=cards]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.driver-grid[data-view=list]')).toBeVisible();
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.driver-grid[data-view=cards]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

 const requestPrefix='Pedido dashboard paginado UI',requestStart=new Date(Date.now()+150*3600000).toISOString();
 for(let index=0;index<13;index++){
  const response=await context.request.post('/api/requests',{headers,data:{start:requestStart,end:new Date(Date.parse(requestStart)+3*3600000).toISOString(),destination:`${requestPrefix} ${index+1}`,purpose:'Validar paginação dos pedidos na visão geral.',passengers:1,needs_driver:true,vehicle_type:'',preferred_vehicle_id:null,notes:''}});
  expect(response.ok(),await response.text()).toBe(true);
 }
 await page.setViewportSize({width:1280,height:900});
 await page.goto('/transportes');
 await page.getByRole('textbox',{name:'Pesquisar pedidos',exact:true}).fill(requestPrefix);
 await expect(page.locator('.request-list-view tbody tr')).toHaveCount(12);
 await expect(page.locator('.collection-count')).toHaveText('A mostrar 1–12 de 13 pedidos');
 await expect(page.getByRole('navigation',{name:'Paginação de pedidos'})).toContainText('Página 1 de 2');
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(page.locator('.request-list-view[data-view=cards] tbody tr')).toHaveCount(12);
 await page.getByRole('button',{name:'Página seguinte'}).click();
 await expect(page.locator('.request-list-view[data-view=cards] tbody tr')).toHaveCount(1);
 await expect(page.getByRole('navigation',{name:'Paginação de pedidos'})).toContainText('Página 2 de 2');

 await page.goto('/auditoria');
 await expect(page.getByRole('heading',{name:'Registo técnico de auditoria',exact:true})).toBeVisible();
 await expect(page.getByText(/Eventos de controlo funcional e exportação funcional estão fechados/)).toBeVisible();
 const auditCards=page.locator('.audit-cards .audit-card');await expect(auditCards).not.toHaveCount(0);
 const auditTotal=await auditCards.count();
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.audit-list-view tbody tr')).toHaveCount(auditTotal);
 const auditCount=await page.locator('.collection-count').innerText();
 expect(auditCount).toBe(`A mostrar 1–${auditTotal} de ${auditTotal} eventos`);
 await expect(page.getByRole('navigation',{name:'Paginação de eventos'})).toContainText('Página 1 de 1');
 await page.getByRole('button',{name:'Vista de cartões',exact:true}).click();
 await expect(auditCards).toHaveCount(auditTotal);
 await page.getByRole('button',{name:'Vista de lista',exact:true}).click();
 await expect(page.locator('.audit-list-view tbody tr')).toHaveCount(auditTotal);
 await expect(page.locator('.audit-list-view')).not.toContainText('PAG-UI-');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await context.close();
});
