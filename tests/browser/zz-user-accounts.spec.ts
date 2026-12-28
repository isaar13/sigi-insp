import {test, expect} from './fixtures';

for (const width of [375, 768, 1280]) test(`contas: pesquisa, filtros, paginação e vistas em ${width}px`, async ({browser}) => {
  const context = await browser.newContext({viewport: {width, height: 1000}, reducedMotion: 'reduce'});
  const pre = await (await context.request.get('/api/state')).json();
  expect((await context.request.post('/api/auth/login', {headers: {'x-csrf-token': pre.csrf}, data: {email: 'admin@insp.test', password: 'INSP-Teste-2026!'}})).ok()).toBe(true);
  const state = await (await context.request.get('/api/state')).json(), headers = {'x-csrf-token': state.csrf};
  for (let i = 0; i < 13; i++) {
    const body = {name: `Pesquisa ${width} Ágata ${String(i).padStart(2, '0')}`, email: `pesquisa-${width}-${i}@insp.test`, password: 'Inicial-Pesquisa-2026!',
      department_id: i === 12 ? null : state.departments[i % 2].id, roles: i === 0 ? ['admin'] : ['employee'],
      modules: i % 2 === 0 ? ['transport'] : ['tasks'], task_profile: i === 1 ? 'board' : 'collaborator'};
    const response = await context.request.post('/api/users', {headers, data: body});
    expect(response.ok(), await response.text()).toBe(true);
    if (i === 2) {
      const current = await (await context.request.get('/api/state')).json(), user = current.users.find((u: any) => u.email === body.email);
      expect((await context.request.patch(`/api/users/${user.id}`, {headers, data: {...body, active: false}})).ok()).toBe(true);
    }
  }
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/administracao');
  const panel = page.getByRole('region', {name: 'Contas e perfis', exact: true}), rows = panel.locator('.user-row');
  const search = panel.getByRole('searchbox', {name: 'Pesquisar utilizadores', exact: true});
  const clear = panel.getByRole('button', {name: 'Limpar filtros', exact: true});
  const pager = panel.getByRole('navigation', {name: 'Paginação de utilizadores', exact: true});
  await search.fill(`${width} AGATA`);
  await expect(rows).toHaveCount(12);
  await expect(panel.locator('.collection-count')).toHaveText('A mostrar 1–12 de 13 utilizadores');
  await pager.getByRole('button', {name: 'Página seguinte', exact: true}).click();
  await expect(rows).toHaveCount(1); await expect(pager).toContainText('Página 2 de 2');
  await panel.getByRole('button', {name: 'Vista de cartões', exact: true}).click();
  await expect(panel.locator('.user-collection')).toHaveAttribute('data-view', 'cards');
  await expect(rows).toHaveCount(1); await expect(pager).toContainText('Página 2 de 2');
  await pager.getByRole('button', {name: 'Página anterior', exact: true}).click(); await expect(rows).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await panel.getByRole('combobox', {name: 'Módulo autorizado', exact: true}).selectOption('tasks');
  await expect(rows).toHaveCount(6); await expect(pager).toContainText('Página 1 de 1');
  await panel.getByRole('combobox', {name: 'Perfil de acesso', exact: true}).selectOption('Conselho Diretivo');
  await expect(rows).toHaveCount(1); await expect(rows).toContainText(`pesquisa-${width}-1@insp.test`);
  await expect(panel.locator('.collection-count')).toHaveText('A mostrar 1–1 de 1 utilizador');
  await panel.getByRole('combobox', {name: 'Serviço / unidade', exact: true}).selectOption(String(state.departments[1].id));
  await expect(rows).toHaveCount(1);
  await panel.getByRole('button', {name: 'Vista de lista', exact: true}).click();
  await expect(search).toHaveValue(`${width} AGATA`); await expect(rows).toHaveCount(1);
  await rows.getByRole('button', {name: 'Editar', exact: true}).click();
  await expect(page.getByRole('dialog', {name: 'Editar utilizador', exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Fechar', exact: true}).click(); await expect(rows).toHaveCount(1);
  await panel.getByRole('combobox', {name: 'Estado da conta', exact: true}).selectOption('inactive');
  await expect(rows).toHaveCount(0); await expect(panel.getByText('Sem utilizadores para estes filtros', {exact: true})).toBeVisible();
  await clear.click(); await expect(search).toHaveValue(''); await expect(clear).toBeDisabled();
  await search.fill(`${width} agata`);
  await panel.getByRole('combobox', {name: 'Estado da conta', exact: true}).selectOption('inactive');
  await expect(rows).toHaveCount(1); await expect(rows.getByRole('button', {name: 'Palavra-passe temporária', exact: true})).toBeDisabled();
  await panel.getByRole('combobox', {name: 'Estado da conta', exact: true}).selectOption('');
  await panel.getByRole('combobox', {name: 'Serviço / unidade', exact: true}).selectOption('none');
  await expect(rows).toHaveCount(1); await expect(rows).toContainText(`pesquisa-${width}-12@insp.test`);
  await clear.click(); await search.fill(`${width} agata`);
  await panel.getByRole('combobox', {name: 'Resultados por página: utilizadores', exact: true}).selectOption('24');
  await expect(rows).toHaveCount(13); await expect(pager).toContainText('Página 1 de 1');
  await panel.getByRole('combobox', {name: 'Estado da conta', exact: true}).selectOption('pending'); await expect(rows).toHaveCount(13);
  await page.screenshot({path: `artifacts/utilizadores-lista-${width}.png`, fullPage: true});
  await panel.getByRole('button', {name: 'Vista de cartões', exact: true}).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  for (const control of await panel.locator('.users-filters input,.users-filters select').all()) {
    const bounds = (await control.boundingBox())!; expect(bounds.width).toBeGreaterThan(150);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
  }
  await page.screenshot({path: `artifacts/utilizadores-cartoes-${width}.png`, fullPage: true});
  await clear.click(); await search.fill('admin@insp.test');
  await expect(rows).toHaveCount(1); await expect(rows.getByRole('button', {name: 'Eliminar utilizador', exact: true})).toBeDisabled();
  expect(errors).toEqual([]); await context.close();
});
