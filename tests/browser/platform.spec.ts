import {test,expect,type Page} from './fixtures';
async function login(page:Page,alias='admin'){await page.goto('/entrar');await page.getByLabel('E-mail institucional',{exact:true}).fill(`${alias}@insp.test`);await page.getByLabel('Palavra-passe',{exact:true}).fill('INSP-Teste-2026!');await page.getByRole('button',{name:'Entrar na plataforma'}).click();await page.locator('a[href="/transportes"].module-card').click();await expect(page.getByRole('heading',{name:'Gestão de viaturas do INSP'})).toBeVisible();}
const localInput=(hours:number)=>{const [date,time]=new Date(Date.now()+hours*3600000-3600000).toISOString().slice(0,16).split('T');return `${date.split('-').reverse().join('/')} · ${time}`;};
test('funcionário pede, gestor aprova e funcionário cancela',async({page,browser})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await login(page,'ana');await expect(page.locator('.topbar-brand .logo')).toBeVisible();await page.getByRole('button',{name:'Novo pedido',exact:true}).click();
 await page.getByLabel('Saída prevista',{exact:true}).fill(localInput(200));await page.getByLabel('Regresso previsto',{exact:true}).fill(localInput(203));await page.getByLabel('Destino',{exact:true}).fill('Missão de verificação no navegador');await page.getByLabel('Motivo / finalidade',{exact:true}).fill('Verificar o percurso completo da reserva institucional.');await expect(page.locator('.availability-result').filter({hasText:/viaturas? dispon/})).toBeVisible();await page.getByRole('button',{name:'Enviar pedido',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await page.getByRole('link',{name:'Os meus pedidos',exact:true}).click();await expect(page.getByText(/Missão de verificação no navegador/)).toBeVisible();
 const manager=await browser.newPage();await login(manager,'gestor');await manager.getByRole('link',{name:'Pedidos de viatura',exact:true}).click();await manager.getByRole('textbox',{name:'Pesquisar pedidos'}).fill('Missão de verificação no navegador');await manager.getByRole('button',{name:'Aprovar',exact:true}).click();await manager.locator('select[name="vehicle_id"]').selectOption('5');await manager.locator('select[name="driver_id"]').selectOption('4');await manager.getByRole('button',{name:'Aprovar e atribuir',exact:true}).click();await expect(manager.getByRole('dialog')).not.toBeVisible();await expect(manager.locator('tbody .status')).toHaveText('Aprovado');
 await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();const row=page.getByRole('row').filter({hasText:'Missão de verificação no navegador'});await expect(row.locator('.status')).toHaveText('Aprovado');await row.getByRole('button',{name:'Detalhes e histórico'}).click();await expect(page.getByRole('heading',{name:'Histórico do pedido'})).toBeVisible();await page.getByRole('button',{name:'Fechar',exact:true}).click();await row.getByRole('button',{name:'Cancelar',exact:true}).click();await page.getByRole('button',{name:'Confirmar cancelamento'}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect(row.locator('.status')).toHaveText('Cancelado');expect(errors).toEqual([]);await manager.close();
});
test('administrador consulta calendário e relatórios',async({page})=>{await login(page);await page.getByRole('link',{name:'Calendário',exact:true}).click();await expect(page.getByRole('group',{name:'Calendário de reservas'})).toBeVisible();for(const name of ['Semana','Dia','Mês'])await page.getByRole('button',{name,exact:true}).click();await page.screenshot({path:'artifacts/calendario-desktop.png',fullPage:true});await page.getByRole('link',{name:'Relatórios',exact:true}).click();await expect(page.getByRole('heading',{name:'Indicadores por viatura'})).toBeVisible();await expect(page.getByRole('link',{name:'Excel',exact:true})).toBeVisible();await page.getByRole('button',{name:'Aplicações e departamentos',exact:true}).click();await page.locator('.ephem-grid').getByRole('button',{name:'Administração',exact:true}).click();await expect(page.getByRole('heading',{name:'Contas e perfis'})).toBeVisible();await expect(page.getByText('admin@insp.test',{exact:false})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();});
test('interface funciona em telemóvel e respeita movimento reduzido',async({browser})=>{const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,reducedMotion:'reduce'});const page=await context.newPage();await login(page,'ana');await page.screenshot({path:'artifacts/painel-mobile.png',fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('link',{name:'Calendário',exact:true}).click();await expect(page.getByRole('group',{name:'Calendário de reservas'})).toBeVisible();expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.content')!).animationName)).toBe('none');await page.getByRole('button',{name:'Novo pedido',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();await context.close();});
test('recuperação de acesso apresenta confirmação sem revelar contas',async({page})=>{await page.goto('/entrar');await page.getByRole('button',{name:'Esqueci-me da palavra-passe'}).click();await page.getByLabel('E-mail institucional').fill('nao-existe@insp.test');await page.getByRole('button',{name:'Enviar ligação'}).click();await expect(page.getByRole('status')).toContainText('Se o e-mail estiver registado');});

for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
 test(`seletor de data português funciona com ${viewport.width}px e mantém a validação`, async({browser}) => {
  const context=await browser.newContext({viewport,locale:'en-US'});
  const page=await context.newPage();
  await login(page,'ana');
  await page.getByRole('button',{name:'Novo pedido',exact:true}).click();
  await page.getByRole('button',{name:'Escolher data e hora: Saída prevista',exact:true}).click();
  const popup=page.getByRole('dialog',{name:'Calendário: Saída prevista',exact:true});
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('columnheader',{name:'Seg',exact:true})).toBeVisible();
  await expect(popup.getByRole('columnheader',{name:'Dom',exact:true})).toBeVisible();
  await expect(popup.locator('.date-picker-grid button:disabled').first()).toBeVisible();
  const date=new Date(Date.now()+48*3600000-3600000).toISOString().slice(0,10);
  if (!await popup.locator(`[data-date="${date}"]`).count()) await popup.getByRole('button',{name:'Mês seguinte'}).click();
  await popup.locator(`[data-date="${date}"]`).click();
  await popup.getByLabel('Hora: Saída prevista',{exact:true}).selectOption('14');
  await popup.getByLabel('Minutos: Saída prevista',{exact:true}).selectOption('30');
  const box=await popup.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(viewport.width);
  await page.screenshot({path:`artifacts/seletor-data-${viewport.width}.png`});
  await popup.getByRole('button',{name:'Confirmar',exact:true}).click();
  const input=page.getByLabel('Saída prevista',{exact:true});
  await expect(input).toHaveValue(`${date.split('-').reverse().join('/')} · 14:30`);
  await page.getByRole('button',{name:'Escolher data e hora: Saída prevista',exact:true}).click();
  await popup.locator(`[data-date="${date}"]`).focus();
  await page.keyboard.press('ArrowRight');
  const next=new Date(`${date}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);
  await expect(popup.locator(`[data-date="${next.toISOString().slice(0,10)}"]`)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popup).not.toBeVisible();
  await expect(page.getByRole('dialog',{name:'Pedir uma viatura',exact:true})).toBeVisible();
  await expect(input).toBeFocused();
  await input.fill('31/02/2026 14:30');
  await input.blur();
  expect(await input.evaluate((node:HTMLInputElement)=>node.checkValidity())).toBe(false);
  await expect(page.getByText('Use o formato dd/mm/aaaa · hh:mm, com uma data válida.')).toBeVisible();
  await context.close();
 });
}
