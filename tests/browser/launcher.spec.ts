import {test,expect} from './fixtures';

for (const viewport of [{width:1366,height:900},{width:390,height:844}]) {
  test(`lançador organograma, breadcrumbs e barra superior em ${viewport.width}px`, async ({browser}) => {
    const context = await browser.newContext({viewport});
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));

    await page.goto('/entrar');
    await page.getByLabel('E-mail institucional', {exact:true}).fill('admin@insp.test');
    await page.getByLabel('Palavra-passe', {exact:true}).fill('INSP-Teste-2026!');
    await page.getByRole('button', {name:'Entrar na plataforma', exact:true}).click();
    await expect(page.getByRole('heading', {name:'Plataforma Integrada de Gestão Institucional do INSP', exact:true})).toBeVisible();

    // No horizontal overflow on portal home
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    // Open full-screen launcher
    const trigger = page.getByRole('button', {name:'Aplicações e departamentos', exact:true});
    await trigger.click();
    const dialog = page.getByRole('dialog', {name:'Lançador de aplicações do INSP', exact:true});
    await expect(dialog).toBeVisible();

    // Verify new organogram sections and removal of loose "Aplicações"
    await expect(dialog.getByRole('heading', {name:'O meu trabalho', exact:true})).toBeVisible();
    await expect(dialog.getByRole('heading', {name:'Administração', exact:true})).toBeVisible();
    await expect(dialog.getByRole('heading', {name:'Aplicações', exact:true})).toHaveCount(0);

    // Search input focused and accent-insensitive
    const search = dialog.getByRole('searchbox', {name:'Pesquisar aplicações e menus', exact:true});
    await expect(search).toBeFocused();
    await search.fill('notificacoes');
    await expect(dialog.locator('.ephem-tile').filter({hasText:'Notificações'})).toBeVisible();
    await search.fill('');

    // Verify grid columns match viewport requirement (8 cols on >=1200px, 3 cols on <768px)
    const cols = await dialog.locator('.ephem-grid').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
    if (viewport.width >= 1200) expect(cols).toBe(8);
    else expect(cols).toBe(3);

    // Keyboard navigation from search -> tile -> ArrowRight
    await search.press('ArrowDown');
    await expect(dialog.locator('.ephem-tile').first()).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(dialog.locator('.ephem-tile').nth(1)).toBeFocused();

    await page.screenshot({path:`artifacts/launcher-${viewport.width}.png`, fullPage:false});

    // Escape closes launcher and returns focus to trigger
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();

    // Navigate via hierarchical organogram route and verify breadcrumbs
    await page.goto('/saf/safgp/transportes');
    await expect(page.getByRole('heading', {name:'Gestão de viaturas do INSP', exact:true})).toBeVisible();
    const breadcrumbs = page.getByRole('navigation', {name:'Localização', exact:true});
    await expect(breadcrumbs).toBeVisible();
    await expect(breadcrumbs).toContainText('SAF · Adm. e Finanças');
    await expect(breadcrumbs).toContainText('SAFGP');
    await expect(breadcrumbs).toContainText('Transportes');

    if (viewport.width >= 1024) {
      await expect(page.locator('.topbar-subnav')).toBeVisible();
      await expect(page.getByRole('button', {name:'Menu', exact:true})).not.toBeVisible();
    } else {
      await expect(page.getByRole('button', {name:'Menu', exact:true})).toBeVisible();
      await page.getByRole('button', {name:'Menu', exact:true}).click();
      await expect(page.locator('#topbar-mobile-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#topbar-mobile-menu')).not.toBeVisible();
    }

    // No horizontal overflow on Transportes
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({path:`artifacts/topbar-transportes-${viewport.width}.png`, fullPage:false});

    expect(errors).toEqual([]);
    await context.close();
  });
}
