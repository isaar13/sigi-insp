import {test, expect} from './fixtures';

for (const viewport of [
  {width: 1366, height: 768},
  {width: 390, height: 844},
]) {
  test(`SPSCR Plano de Atividades, SICIF e Conselho Diretivo em ${viewport.width}px`, async ({browser}) => {
    const context = await browser.newContext({viewport});
    const page = await context.newPage();

    await page.goto('/entrar');
    await page.getByLabel('E-mail institucional', {exact: true}).fill('admin@insp.test');
    await page.getByLabel('Palavra-passe', {exact: true}).fill('INSP-Teste-2026!');
    await page.getByRole('button', {name: 'Entrar na plataforma', exact: true}).click();
    await expect(page.getByRole('heading', {name: 'Plataforma Integrada de Gestão Institucional do INSP', exact: true})).toBeVisible();

    // 1. Prepara a estrutura institucional (garante que promocao/investigacao/conselho existem no DB de teste)
    await page.goto('/administracao/estrutura');
    const prepBtn = page.getByRole('button', {name: 'Preparar todas as áreas do organograma'});
    await expect(prepBtn).toBeVisible();
    await prepBtn.click();
    await expect(page.getByText(/preparad|atualizad|pront/i).first()).toBeVisible({timeout: 5000});

    // 2. SPSCR Plano de Atividades
    await page.goto('/areas/promocao/plano-atividades');
    await expect(page.getByRole('heading', {level: 1, name: 'SPSCR · Promoção', exact: true})).toBeVisible();
    await expect(page.getByText('INSTITUTO NACIONAL DE SAÚDE PÚBLICA · CABO VERDE')).toHaveCount(0);
    await expect(page.getByRole('navigation', {name: 'Localização'})).toContainText('SPSCR · Promoção');

    // Keyboard navigation on UnderlineTabs
    const firstTab = page.getByRole('tab', {name: 'Plano de Atividades'});
    await firstTab.focus();
    await page.keyboard.press('ArrowRight');
    const secondTab = page.getByRole('tab', {name: 'Por responsável'});
    await expect(secondTab).toBeFocused();
    await expect(secondTab).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(firstTab).toBeFocused();
    await expect(firstTab).toHaveAttribute('aria-selected', 'true');

    // Iniciar Plano 2026 para validar os botões PDF desativados sem atividades
    const initBtn = page.getByRole('button', {name: /Iniciar Plano/});
    if (await initBtn.count()) {
      await initBtn.click();
      await expect(page.getByRole('button', {name: 'Ver / Imprimir Plano (PDF)'})).toBeDisabled();
      await expect(page.getByRole('button', {name: 'Ver / Imprimir Relatório (PDF)'})).toBeDisabled();
      await expect(page.getByText(/estão desativados porque ainda não existem atividades/i)).toBeVisible();
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // 2. SICIF (Plano de Atividades)
    await page.goto('/areas/investigacao/plano-atividades');
    await expect(page.getByRole('heading', {level: 1, name: 'SICIF · Investigação', exact: true})).toBeVisible();
    await expect(page.getByText('INSTITUTO NACIONAL DE SAÚDE PÚBLICA · CABO VERDE')).toHaveCount(0);
    await expect(page.getByRole('region', {name: /Indicadores do Plano/})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // 3. Conselho Diretivo (Painel Consolidado)
    await page.goto('/orgaos/conselho-diretivo/plano-atividades');
    await expect(page.getByRole('heading', {level: 1, name: 'Painel Consolidado de Planos de Atividades', exact: true})).toBeVisible();
    await expect(page.getByText('INSTITUTO NACIONAL DE SAÚDE PÚBLICA · CABO VERDE')).toHaveCount(0);
    await expect(page.getByRole('region', {name: /Resumo consolidado/})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    await context.close();
  });
}
