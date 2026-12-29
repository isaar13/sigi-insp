import {test,expect,type Page} from './fixtures';

async function login(page:Page,alias='admin'){
 await page.goto('/entrar');
 await page.getByLabel('E-mail institucional',{exact:true}).fill(`${alias}@insp.test`);
 await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');
 await page.getByRole('button',{name:'Entrar na plataforma'}).click();
 await page.locator('a[href="/transportes"].module-card').click();await expect(page.getByRole('heading',{name:'Gestão de viaturas do INSP',exact:true})).toBeVisible();await expect(page.locator('.dashboard-stats .stat').first()).toBeVisible();
}
const localInput=(hours:number)=>{const [date,time]=new Date(Date.now()+hours*3600000-3600000).toISOString().slice(0,16).split('T');return `${date.split('-').reverse().join('/')} · ${time}`;};

for(const width of [375,768,1280]){
 test(`contraste, cartões, filtros e menu em ${width}px`,async({browser})=>{
  const context=await browser.newContext({viewport:{width,height:950}});
  const page=await context.newPage();const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await login(page);
  await expect(page.locator('.workspace')).toHaveCSS('background-color','rgb(248, 250, 252)');
  await expect(page.locator('.content')).toHaveCSS('opacity','1');
  await expect(page.locator('.content')).toHaveCSS('filter','none');
  await expect(page.locator('.menu-scrim')).not.toBeVisible();
  if(width<1024)await expect(page.getByRole('button',{name:'Menu',exact:true})).toBeVisible();
  else await expect(page.getByRole('button',{name:'Menu',exact:true})).not.toBeVisible();
  const contrast=await page.locator('.stat p,.stat-top,.muted,.fleet-hint,.vehicle-details dt,.status,.count,footer').evaluateAll(nodes=>{
   const rgb=(value:string)=>value.match(/[\d.]+/g)!.map(Number);
   const luminance=(color:number[])=>color.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
   return nodes.filter(node=>(node as HTMLElement).offsetWidth>0).map(node=>{
    let parent:Element|null=node;let background=[255,255,255];
    while(parent){const value=rgb(getComputedStyle(parent).backgroundColor);if(value.length===3||value[3]===1){background=value;break;}parent=parent.parentElement;}
    const foreground=luminance(rgb(getComputedStyle(node).color)),back=luminance(background);
    return {text:node.textContent,ratio:(Math.max(foreground,back)+.05)/(Math.min(foreground,back)+.05),size:parseFloat(getComputedStyle(node).fontSize)};
   });
  });
  expect(contrast.every(item=>item.ratio>=4.5),JSON.stringify(contrast.filter(item=>item.ratio<4.5))).toBeTruthy();
  expect(contrast.every(item=>item.size>=13),JSON.stringify(contrast.filter(item=>item.size<13))).toBeTruthy();
  const overflow=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('.content *')].filter(node=>node.getBoundingClientRect().right>innerWidth+1&&!node.closest('.table-scroll,.calendar-scroll')).map(node=>({tag:node.tagName,class:node.className,right:node.getBoundingClientRect().right,width:node.getBoundingClientRect().width}))}));
  expect(overflow.scrollWidth<=overflow.width+1,JSON.stringify(overflow)).toBeTruthy();
  if(width<768){
   const cards=await page.locator('.dashboard-stats .stat').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().x));
   expect(new Set(cards).size).toBe(1);
   const heights=await page.locator('.topbar button,.page-heading>.button,.fleet-filters select,.vehicle-request').evaluateAll(nodes=>nodes.filter(node=>(node as HTMLElement).offsetWidth>0).map(node=>({text:node.textContent,height:node.getBoundingClientRect().height})));
   expect(heights.every(item=>item.height>=44),JSON.stringify(heights)).toBeTruthy();
  }
  await page.screenshot({path:`artifacts/usabilidade-${width}.png`,fullPage:true});
  await page.getByRole('link',{name:/Disponíveis agora:/}).click();
  await expect(page).toHaveURL(/\/viaturas\?estado=available$/);
  await expect(page.getByRole('combobox',{name:'Estado da viatura',exact:true})).toHaveValue('available');
  await expect(page.locator('.vehicle').first()).toBeVisible();
  expect((await page.locator('.vehicle .status').allTextContents()).every(value=>value==='Disponível')).toBeTruthy();
  await page.getByRole('combobox',{name:'Tipo de viatura',exact:true}).selectOption('Pick-up');
  await expect(page.locator('.vehicle')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Pedir esta viatura'})).toHaveCount(0);
  await page.getByRole('button',{name:'Novo pedido',exact:true}).click();
  await expect(page.locator('select[name=preferred_vehicle_id]')).toHaveCount(0);
  await expect(page.locator('select[name=needs_driver]')).toHaveCount(0);
  await expect(page.getByText('O gestor atribui a viatura e o motorista ao aprovar o pedido.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.goto('/transportes');
  await page.getByRole('link',{name:/Pedidos pendentes:/}).click();
  await expect(page).toHaveURL(/\/pedidos\?estado=pending$/);
  await expect(page.getByRole('button',{name:'Pendente',exact:true})).toHaveAttribute('aria-pressed','true');
  expect((await page.locator('tbody .status').allTextContents()).every(value=>value==='Pendente')).toBeTruthy();
  await page.goto('/transportes');
  await page.getByRole('link',{name:/Viagens em curso:/}).click();
  await expect(page).toHaveURL(/\/operacoes\?estado=in_progress$/);
  await expect(page.getByRole('button',{name:'Em curso',exact:true})).toHaveAttribute('aria-pressed','true');
  if(width<1024){await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('link',{name:'Calendário',exact:true}).click();}
  else await page.getByRole('link',{name:'Calendário',exact:true}).click();
  await expect(page.getByRole('group',{name:'Calendário de reservas'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  for(const [path,title] of [['/motoristas','Motoristas'],['/relatorios','Relatórios da frota'],['/administracao','Administração'],['/auditoria','Auditoria']]){
   await page.goto(path);
   await expect(page.getByRole('heading',{name:title,exact:true,level:1})).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Página ${path} em ${width}px`).toBeTruthy();
  }
  expect(errors).toEqual([]);
  await context.close();
 });
}

test('alertas mostram dias, urgência, ordenação e ligação à viatura',async({page})=>{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await page.route('**/api/state',async route=>{const response=await route.fetch();const data=await response.json();if(data.user)data.documents=[31,16,-3,15,7,8,30].map((days,index)=>{const vehicle=data.vehicles[index%data.vehicles.length];return{id:900+index,vehicle_id:vehicle.id,kind:['Seguro','Inspeção','Livrete'][index%3],plate:vehicle.plate,expiry:new Date(Date.parse(today+'T12:00:00Z')+days*86400000).toISOString().slice(0,10)};});await route.fulfill({response,json:data});});
 await login(page);
 const alerts=page.getByRole('region',{name:'Alertas de documentos da frota'});
 await expect(alerts.locator('.document-alert')).toHaveCount(6);
 expect(await alerts.locator('.document-alert').evaluateAll(nodes=>nodes.map(node=>Number(node.getAttribute('data-days'))))).toEqual([-3,7,8,15,16,30]);
 await expect(alerts.getByText('Expirou há 3 dias',{exact:true})).toBeVisible();
 await expect(alerts.getByText('Expira em 15 dias',{exact:true})).toBeVisible();
 await expect(alerts.locator('.critical')).toHaveCount(2);await expect(alerts.locator('.warning')).toHaveCount(2);await expect(alerts.locator('.attention')).toHaveCount(2);
 await alerts.getByRole('link',{name:'Ver viatura'}).first().click();
 await expect(page).toHaveURL(/\/viaturas\?viatura=\d+$/);
 await expect(page.locator('.vehicle')).toHaveCount(1);
});

test('funcionário consulta estados da frota sem escolher uma viatura',async({page})=>{
 await login(page,'ana');
 await expect(page.getByRole('link',{name:/Meus pedidos:/})).toBeVisible();
 await expect(page.getByRole('link',{name:/Pedidos pendentes:/})).toHaveCount(0);
 const trip=page.locator('.vehicle-in_progress');
 await expect(trip.getByText('Indisponível — Em viagem',{exact:true})).toBeVisible();
 await expect(trip.getByRole('status',{name:/Indisponibilidade de/})).toContainText(/De \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2} até \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/);
 await expect(trip.getByText('A viatura e o motorista são atribuídos pelo gestor.',{exact:true})).toBeVisible();
 const maintenance=page.locator('.vehicle-maintenance');
 await expect(maintenance.getByText('Indisponível — Manutenção',{exact:true})).toBeVisible();
 await expect(maintenance.getByRole('status',{name:/Indisponibilidade de/})).toContainText(/De \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2} até \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/);
 await expect(maintenance.getByText('A viatura e o motorista são atribuídos pelo gestor.',{exact:true})).toBeVisible();
 await expect(page.locator('.vehicle-request')).toHaveCount(0);
 await page.getByRole('link',{name:/Meus pedidos:/}).click();
 await expect(page.getByRole('heading',{name:'Os meus pedidos',exact:true})).toBeVisible();
});

test('avisos surgem logo após aprovação e agendamento, sem bloquear todo o tempo',async({page})=>{
 await login(page);
 const state=await (await page.request.get('/api/state')).json();
 const headers={'x-csrf-token':state.csrf};
 const at=(hours:number)=>new Date(Date.now()+hours*3600000).toISOString();
 const created=await page.request.post('/api/requests',{headers,data:{start:at(200),end:at(203),destination:'Aviso de reserva no navegador',purpose:'Verificar o aviso logo após a aprovação.',passengers:2}});
 expect(created.ok()).toBe(true);const id=(await created.json()).id;
 await page.goto('/viaturas');
 const card=page.locator('#viatura-5');
 await expect(card.getByText('Reservada — Viagem aprovada',{exact:true})).toHaveCount(0);
 expect((await page.request.post(`/api/requests/${id}/approve`,{headers,data:{vehicle_id:5,driver_id:4}})).ok()).toBe(true);
 await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
 await expect(card.getByText('Reservada — Viagem aprovada',{exact:true})).toBeVisible();
 await expect(card.locator('.status')).toHaveText('Disponível');
 await expect(card.getByRole('status',{name:/Indisponibilidade de/})).toContainText(/De \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2} até \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/);
 expect((await page.request.post(`/api/requests/${id}/cancel`,{headers,data:{}})).ok()).toBe(true);
 await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
 await expect(card.getByText('Reservada — Viagem aprovada',{exact:true})).toHaveCount(0);
 const planned=await page.request.post('/api/maintenance',{headers,data:{vehicle_id:5,date:at(300).slice(0,10),type:'Manutenção futura no navegador',workshop:'Oficina',block_start:at(300),block_end:at(330)}});
 expect(planned.ok()).toBe(true);
 await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
 await expect(card.getByText('Reservada — Manutenção agendada',{exact:true})).toBeVisible();
 const updated=await (await page.request.get('/api/state')).json();
 const record=updated.maintenance.find((m:any)=>m.type==='Manutenção futura no navegador');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 expect((await page.request.post(`/api/maintenance/${record.id}/complete`,{headers,data:{completed_on:today}})).ok()).toBe(true);
 await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
 await expect(card.getByText('Reservada — Manutenção agendada',{exact:true})).toHaveCount(0);
});

test('estados vazios e skeletons não removem a navegação',async({page})=>{
 await page.route('**/api/state',async route=>{await new Promise(resolve=>setTimeout(resolve,700));const response=await route.fetch();const data=await response.json();if(data.user){data.documents=[];data.alerts=[];}await route.fulfill({response,json:data});});
 await page.goto('/entrar');
 await expect(page.getByRole('status',{name:'A carregar Plataforma Integrada de Gestão Institucional do INSP…'})).toBeVisible();
 await page.getByLabel('E-mail institucional',{exact:true}).fill('admin@insp.test');await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma'}).click();
 await page.locator('a[href="/transportes"].module-card').click();await expect(page.getByRole('heading',{name:'Gestão de viaturas do INSP'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Sem alertas',exact:true})).toBeVisible();
 await page.getByRole('link',{name:/Disponíveis agora:/}).click();
 await expect(page.locator('.page-skeleton')).toBeVisible();
 await expect(page.locator('.vehicle').first()).toBeVisible();
 await page.getByRole('combobox',{name:'Tipo de viatura',exact:true}).selectOption('Ambulância');
 await page.getByRole('combobox',{name:'Estado da viatura',exact:true}).selectOption('inactive');
 await expect(page.getByRole('heading',{name:'Sem viaturas para estes filtros'})).toBeVisible();
 await page.getByRole('button',{name:'Limpar filtros'}).click();
 await expect(page.locator('.vehicle')).toHaveCount(6);
});

test('administração alterna bloqueio e aviso e o pedido fora do prazo continua sujeito a aprovação',async({page})=>{
 await login(page);
 await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.ephem-grid').getByRole('button',{name:'Administração',exact:true}).click();
 const checkbox=page.getByRole('checkbox',{name:/Bloquear pedidos fora do prazo/});
 await expect(checkbox).toBeChecked();await checkbox.uncheck();
 await page.getByRole('button',{name:'Guardar configurações'}).click();
 await expect(page.getByRole('status')).toContainText('Configurações atualizadas.');
 await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.ephem-grid').getByRole('button',{name:/Transportes/}).click();
 await page.getByRole('button',{name:'Novo pedido',exact:true}).click();
 await page.getByLabel('Saída prevista',{exact:true}).fill(localInput(2));
 await page.getByLabel('Regresso previsto',{exact:true}).fill(localInput(4));
 await expect(page.getByRole('alert')).toContainText('Pode enviar o pedido');
 await page.getByLabel('Destino',{exact:true}).fill('Pedido com aviso de antecedência');
 await page.getByLabel('Motivo / finalidade',{exact:true}).fill('Verificar a configuração do aviso e a aprovação posterior.');
 await expect(page.locator('.availability-result')).toContainText(/viaturas? dispon/);
 await page.getByRole('button',{name:'Enviar pedido',exact:true}).click();
 await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.getByRole('link',{name:'Pedidos de viatura',exact:true}).click();
 await expect(page.getByRole('row').filter({hasText:'Pedido com aviso de antecedência'}).locator('.status')).toHaveText('Pendente');
 await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.ephem-grid').getByRole('button',{name:'Administração',exact:true}).click();await checkbox.check();await page.getByRole('button',{name:'Guardar configurações'}).click();
 await expect(page.getByRole('status')).toContainText('Configurações atualizadas.');
});
