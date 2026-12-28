import {test,expect} from './fixtures';

test('O meu trabalho agrega itens autorizados e documentos descarregáveis',async({page})=>{
 let userId=0;
 await page.route('**/api/state',async route=>{
  const response=await route.fetch(),state=await response.json();
  if(state.user){
   userId=state.user.id;
   state.user.modules=[...new Set([...state.user.modules,'tasks','processes','procurement','transport'])];
   state.requests=[
    {id:901,user_id:userId,destination:'Missão própria',status:'pending',start:'2026-11-25T10:00:00.000Z'},
    {id:902,user_id:999,destination:'Missão alheia',status:'pending',start:'2026-11-25T11:00:00.000Z'}
   ];
   state.notifications=[{id:903,title:'Aviso de teste',body:'Notificação fictícia',created_at:'2026-11-20T10:00:00.000Z',read_at:null,module:'tasks'}];
  }
  await route.fulfill({response,json:state});
 });
 await page.route('**/api/tasks/workspace',route=>route.fulfill({json:{tasks:[
  {id:101,code:'T-000101',title:'Tarefa própria',status:'todo',assignee_id:userId,created_by:userId,due_date:'2026-11-25'},
  {id:102,code:'T-000102',title:'Tarefa alheia',status:'todo',assignee_id:999,created_by:999,due_date:'2026-11-25'}
 ]}}));
 await page.route('**/api/tasks/101',route=>route.fulfill({json:{task:{id:101,title:'Tarefa própria'},attachments:[{id:201,original_name:'Anexo de tarefa.pdf',created_at:'2026-11-20T10:00:00.000Z'}]}}));
 await page.route('**/api/processes/workspace',route=>route.fulfill({json:{processes:[
  {id:301,code:'P-000301',subject:'Processo próprio',status:'submitted',owner_id:userId,can_act:false,created_at:'2026-11-20T09:00:00.000Z'},
  {id:302,code:'P-000302',subject:'Processo alheio',status:'submitted',owner_id:999,can_act:false,created_at:'2026-11-20T08:00:00.000Z'}
 ]}}));
 await page.route('**/api/processes/301',route=>route.fulfill({json:{process:{id:301,code:'P-000301'},documents:[
  {id:401,original_name:'Documento partilhado.pdf',created_at:'2026-11-20T10:00:00.000Z',can_download:true,deleted_at:null},
  {id:402,original_name:'Documento reservado.pdf',created_at:'2026-11-20T10:00:00.000Z',can_download:false,deleted_at:null}
 ]}}));
 await page.route('**/api/procurement/workspace',route=>route.fulfill({json:{requisitions:[
  {id:501,code:'R-000501',title:'Requisição própria',status:'validation',requester_id:userId,can_act:false,updated_at:'2026-11-20T10:00:00.000Z'},
  {id:502,code:'R-000502',title:'Requisição alheia',status:'validation',requester_id:999,can_act:false,updated_at:'2026-11-20T09:00:00.000Z'}
 ]}}));
 await page.route('**/api/procurement/requisitions/501',route=>route.fulfill({json:{requisition:{id:501,code:'R-000501'},attachments:[
  {id:601,original_name:'Anexo de requisição.pdf',created_at:'2026-11-20T10:00:00.000Z'}
 ]}}));

 await page.goto('/entrar');
 await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');
 await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');
 await page.getByRole('button',{name:'Entrar na plataforma',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Plataforma Integrada de Gestão Institucional do INSP',exact:true})).toBeVisible();
 await page.goto('/meu-trabalho');
 await expect(page.getByText('T-000101 · Tarefa própria',{exact:true})).toBeVisible();
 await expect(page.getByText('T-000102 · Tarefa alheia',{exact:true})).toHaveCount(0);
 await expect(page.getByText('#901 · Missão própria',{exact:true})).toBeVisible();
 await expect(page.getByText('#902 · Missão alheia',{exact:true})).toHaveCount(0);
 await expect(page.getByText('R-000501 · Requisição própria',{exact:true})).toBeVisible();
 await expect(page.getByText('R-000502 · Requisição alheia',{exact:true})).toHaveCount(0);
 await expect(page.getByText('P-000301 · Processo próprio',{exact:true})).toBeVisible();
 await expect(page.getByText('P-000302 · Processo alheio',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Anexo de tarefa.pdf'})).toHaveAttribute('href','/api/task-attachments/201');
 await expect(page.getByRole('link',{name:'Documento partilhado.pdf'})).toHaveAttribute('href','/api/processes/documents/401');
 await expect(page.getByRole('link',{name:'Anexo de requisição.pdf'})).toHaveAttribute('href','/api/procurement/attachments/601');
 await expect(page.getByText('Documento reservado.pdf',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Aviso de teste',{exact:true})).toBeVisible();
 await page.setViewportSize({width:375,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
