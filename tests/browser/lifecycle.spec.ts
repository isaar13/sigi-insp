import {test,expect,type Page} from './fixtures';

async function signIn(page:Page,email:string,password:string,temporary=false){
 await page.goto('/entrar');
 await page.getByLabel('E-mail institucional',{exact:true}).fill(email);
 await page.getByLabel('Palavra-passe',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Entrar na plataforma'}).click();
 if(!temporary)await page.locator('a[href="/transportes"].module-card').click();
 await expect(page.getByRole('heading',{name:temporary?'Escolha a sua palavra-passe':'Gestão de viaturas do INSP',exact:true})).toBeVisible();
}

for(const width of [375,1280]){
 test(`criar acesso temporário, exigir troca, redefinir e eliminar registos em ${width}px`,async({browser})=>{
  const adminContext=await browser.newContext({viewport:{width,height:950}});
  const employeeContext=await browser.newContext({viewport:{width,height:950}});
  const admin=await adminContext.newPage(),employee=await employeeContext.newPage();
  const email=`temporario-${width}@insp.test`,name=`Utilizador Temporário ${width}`;
  await signIn(admin,'admin@insp.test','INSP-Teste-2026!');
  await admin.goto('/administracao');
  await expect(admin.locator('.user-row').filter({hasText:'admin@insp.test'}).getByRole('button',{name:'Eliminar utilizador'})).toBeDisabled();
  await admin.getByRole('button',{name:'Utilizador',exact:true}).click();
  await admin.getByLabel('Nome completo',{exact:true}).fill(name);
  await admin.getByLabel('E-mail',{exact:true}).fill(email);
  await admin.getByRole('button',{name:'Gerar palavra-passe',exact:true}).click();
  const temporary=await admin.locator('input[name=password]').inputValue();
  expect(temporary.length).toBeGreaterThanOrEqual(12);
  await expect(admin.locator('input[name=password]')).toHaveAttribute('type','text');
  await admin.getByRole('button',{name:'Guardar utilizador',exact:true}).click();
  await expect(admin.getByRole('dialog')).not.toBeVisible();
  const row=admin.locator('.user-row').filter({hasText:email});
  await expect(row.getByText('Troca de palavra-passe pendente')).toBeVisible();

  await signIn(employee,email,temporary,true);
  await employee.goto('/viaturas');
  await expect(employee.getByRole('heading',{name:'Escolha a sua palavra-passe'})).toBeVisible();
  await expect(employee.getByRole('link',{name:'Viaturas',exact:true})).toHaveCount(0);
  expect(await employee.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await employee.locator('input[name=current]').fill(temporary);
  await employee.locator('input[name=password]').fill('Definitiva-Teste-2026!');
  await employee.locator('input[name=confirmation]').fill('Outra-Confirmacao-2026!');
  await employee.getByRole('button',{name:'Guardar e entrar',exact:true}).click();
  await expect(employee.getByRole('alert')).toContainText('As novas palavras-passe não coincidem.');
  await employee.locator('input[name=confirmation]').fill('Definitiva-Teste-2026!');
  await employee.screenshot({path:`artifacts/primeiro-acesso-${width}.png`});
  await employee.getByRole('button',{name:'Guardar e entrar',exact:true}).click();
  await expect(employee.locator('.first-access')).toHaveCount(0);
  await expect(employee.getByRole('heading',{name:'A nossa frota',exact:true})).toBeVisible();

  await admin.getByRole('button',{name:'Atualizar dados',exact:true}).click();
  await expect(row.getByText('Troca de palavra-passe pendente')).toHaveCount(0);
  await row.getByRole('button',{name:'Palavra-passe temporária',exact:true}).click();
  await admin.locator('input[name=password]').fill('Segunda-Temporaria-2026!');
  await admin.getByRole('button',{name:'Guardar palavra-passe temporária',exact:true}).click();
  await expect(admin.getByRole('dialog')).not.toBeVisible();
  await employee.reload();
  await expect(employee.getByRole('button',{name:'Entrar na plataforma'})).toBeVisible();
  await signIn(employee,email,'Segunda-Temporaria-2026!',true);
  await row.getByRole('button',{name:'Eliminar utilizador',exact:true}).click();
  await expect(admin.getByText('O registo será removido das listas. O histórico de viagens, custos e auditoria será preservado.')).toBeVisible();
  await admin.getByRole('button',{name:'Confirmar eliminação',exact:true}).click();
  await expect(row).toHaveCount(0);
  await employee.reload();
  await expect(employee.getByRole('button',{name:'Entrar na plataforma'})).toBeVisible();

  await admin.goto('/viaturas');
  await admin.getByRole('button',{name:'Nova viatura',exact:true}).click();
  const plate=`TT-${width}-TEST`;
  await admin.getByLabel('Matrícula',{exact:true}).fill(plate);
  await admin.getByLabel('Marca',{exact:true}).fill('Marca Teste');
  await admin.getByLabel('Modelo',{exact:true}).fill('Modelo Teste');
  // Um cadastro sem quilometragem só pode ser guardado como inativo.
  await admin.getByRole('dialog').locator('select[name=status]').selectOption('inactive');
  await admin.getByRole('button',{name:'Guardar viatura',exact:true}).click();
  await expect(admin.getByRole('dialog')).not.toBeVisible();
  const vehicle=admin.locator('.vehicle').filter({hasText:plate});
  await vehicle.getByRole('button',{name:'Eliminar viatura',exact:true}).click();
  await admin.getByRole('button',{name:'Voltar',exact:true}).click();
  await expect(vehicle).toBeVisible();
  await vehicle.getByRole('button',{name:'Eliminar viatura',exact:true}).click();
  await admin.getByRole('button',{name:'Confirmar eliminação',exact:true}).click();
  await expect(vehicle).toHaveCount(0);
  await expect(admin.locator('.vehicle')).toHaveCount(6);
  expect(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await adminContext.close();await employeeContext.close();
 });
}
