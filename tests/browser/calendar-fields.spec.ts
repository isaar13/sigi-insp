import {test, expect, type Page} from './fixtures';

async function login(page: Page) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail institucional', {exact: true}).fill('admin@insp.test');
  await page.getByLabel('Palavra-passe', {exact: true}).fill('INSP-Teste-2026!');
  await page.getByRole('button', {name: 'Entrar na plataforma'}).click();
  await page.getByRole('link', {name: /Abrir Transportes/}).click();await expect(page.getByRole('heading', {name: 'Gestão de viaturas do INSP'})).toBeVisible();
}

async function openCalendar(page: Page, label: string, width: number) {
  await page.getByRole('button', {name: `Escolher data: ${label}`, exact: true}).click();
  const calendar = page.getByRole('dialog', {name: `Calendário: ${label}`, exact: true});
  await expect(calendar).toBeVisible();
  await expect(calendar.getByRole('columnheader', {name: 'Seg', exact: true})).toBeVisible();
  await expect(calendar.getByRole('columnheader', {name: 'Dom', exact: true})).toBeVisible();
  await expect(calendar.locator('.date-picker-time')).toHaveCount(0);
  await expect(page.locator('input[type=date],input[type=datetime-local]')).toHaveCount(0);
  const box = (await calendar.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(950);
  return calendar;
}

for (const width of [375, 768, 1280]) {
  test(`todos os campos de data partilham o seletor português em ${width}px`, async ({browser}) => {
    const context = await browser.newContext({viewport: {width, height: 950}, locale: 'en-US'});
    const page = await context.newPage();
    await login(page);
    await page.goto('/motoristas');
    await page.locator('.driver-card').first().getByRole('button', {name: 'Editar motorista'}).click();
    const expiry = page.getByLabel('Validade da carta', {exact: true});
    const original = (await page.locator('input[name=license_expiry]').inputValue());
    await expect(expiry).toHaveValue(original.split('-').reverse().join('/'));
    const scrollBefore = await page.locator('dialog[open]').evaluate(dialog => dialog.scrollTop);
    const calendar = await openCalendar(page, 'Validade da carta', width);
    expect(await page.locator('dialog[open]').evaluate(dialog => dialog.scrollTop)).toBe(scrollBefore);
    const selected = `${original.slice(0, 7)}-15`;
    await calendar.locator(`[data-date="${selected}"]`).click();
    await expect(calendar.locator('.chosen')).toHaveCSS('background-color', 'rgb(14, 118, 188)');
    await page.screenshot({path: `artifacts/calendario-motorista-${width}.png`});
    await calendar.getByRole('button', {name: 'Confirmar', exact: true}).click();
    await expect(expiry).toHaveValue(selected.split('-').reverse().join('/'));
    await expiry.fill('31/02/2027');
    await expiry.blur();
    expect(await expiry.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(false);
    await expect(page.getByText('Use o formato dd/mm/aaaa, com uma data válida.')).toBeVisible();
    await expiry.fill(selected.split('-').reverse().join('/'));
    const saved = page.waitForRequest(request => request.method() === 'PATCH' && /\/api\/drivers\/\d+$/.test(request.url()));
    await page.getByRole('button', {name: 'Guardar motorista'}).click();
    expect((await saved).postDataJSON().license_expiry).toBe(selected);
    await expect(page.getByRole('dialog')).not.toBeVisible();

    await page.goto('/operacoes');
    await page.locator('.operation-tools .actions').getByRole('button', {name: 'Manutenção', exact: true}).click();
    await expect(page.locator('input[name=cost]')).toHaveCount(0);
    await openCalendar(page, 'Data da manutenção realizada', width);
    await page.keyboard.press('Escape');
    await expect(page.locator('input[name=next_revision]')).toHaveCount(0);
    await page.getByRole('checkbox', {name: 'Bloquear a viatura durante a manutenção'}).check();
    await page.getByRole('button', {name: 'Escolher data e hora: Início do bloqueio', exact: true}).click();
    await expect(page.getByRole('dialog', {name: 'Calendário: Início do bloqueio'}).locator('.date-picker-time')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', {name: 'Fechar', exact: true}).click();
    await page.getByRole('button', {name: 'Abastecimento', exact: true}).click();
    await openCalendar(page, 'Data', width);
    await page.keyboard.press('Escape');
    await page.getByRole('button', {name: 'Fechar', exact: true}).click();

    await page.goto('/viaturas');
    await page.getByRole('button', {name: 'Documento', exact: true}).click();
    const document = await openCalendar(page, 'Validade', width);
    await document.getByRole('button', {name: 'Hoje', exact: true}).click();
    await document.getByRole('button', {name: 'Confirmar', exact: true}).click();
    await expect(page.getByLabel('Validade', {exact: true})).toHaveValue(/\d{2}\/\d{2}\/\d{4}/);
    await page.getByRole('button', {name: 'Fechar', exact: true}).click();

    await page.goto('/relatorios');
    await expect(page.getByRole('heading', {name: 'Indicadores por viatura'})).toBeVisible();
    const from = await page.locator('input[name=from]').inputValue();
    const reportDate = `${from.slice(0, 7)}-15`;
    const report = await openCalendar(page, 'De', width);
    await report.locator(`[data-date="${reportDate}"]`).click();
    const query = page.waitForRequest(request => request.url().includes(`/api/reports?from=${reportDate}`));
    await report.getByRole('button', {name: 'Confirmar', exact: true}).click();
    await query;
    await expect(page.getByRole('heading', {name: 'Indicadores por viatura'})).toBeVisible();
    await openCalendar(page, 'Até', width);
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await context.close();
  });
}
