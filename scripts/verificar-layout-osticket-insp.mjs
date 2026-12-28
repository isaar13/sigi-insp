import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Native header/settings templates rendered read-only through PHP CLI.
// Block scripts and application endpoints: this check only loads static assets.
const html = await readFile('/tmp/osticket-settings-render.html', 'utf8');
const css = await readFile('assets/osticket-insp/tema-insp.css', 'utf8');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  await page.route('**/*', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== 'GET' || !['stylesheet', 'image', 'font'].includes(request.resourceType()) || (pathname.endsWith('.php') && !pathname.endsWith('/logo.php'))) {
      return route.abort();
    }
    return route.continue();
  });
  await page.setContent(html.replace('<head>', '<head><base href="http://10.72.48.52:8080/scp/">'), { waitUntil: 'networkidle' });
  if (process.argv.includes('--published')) {
    const response = await page.request.get('http://10.72.48.52:8080/css/insp-theme.css');
    assert.equal(response.status(), 200, 'Published CSS responds successfully');
    assert.equal(await response.text(), css, 'Published CSS matches the reviewed correction');
  } else {
    await page.addStyleTag({ content: css });
  }
  const nav = await page.locator('#nav > li > a').evaluateAll(elements => elements.map(element => ({
    text: element.textContent.trim(), color: getComputedStyle(element).color,
    height: element.getBoundingClientRect().height,
    containerHeight: element.parentElement.getBoundingClientRect().height,
  })));
  assert(nav.length >= 5, 'Native main navigation is present');
  assert(nav.every(item => item.color === 'rgb(255, 255, 255)'), 'All main menu labels are white');
  assert(nav.every(item => item.containerHeight >= item.height), 'Menu labels fit their containers');
  const selects = await page.locator('select:not([multiple]):not([size]), select[size="1"]').evaluateAll(elements => elements.map(element => {
    const style = getComputedStyle(element);
    return { name: element.name, visible: !!element.getClientRects().length, height: element.clientHeight,
      available: element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      fontSize: parseFloat(style.fontSize), text: element.selectedOptions[0]?.textContent.trim() };
  }));
  assert(selects.filter(item => item.visible).length >= 10, 'Native settings selects are present');
  assert(selects.filter(item => item.visible).every(item => item.height >= 32 && item.available >= item.fontSize), 'Selected text fits vertically');
  const submenu = page.locator('#nav > li.inactive').filter({ has: page.locator('ul') }).first();
  if (await submenu.count()) {
    await submenu.hover();
    const colors = await submenu.locator('ul a').evaluateAll(elements => elements.map(element => getComputedStyle(element).color));
    assert(colors.every(color => color === 'rgb(21, 63, 96)'), 'Submenu labels stay dark on their light background');
    await page.mouse.move(1400, 1000);
  }
  await page.screenshot({ path: 'assets/osticket-insp/definicoes-corrigidas-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No horizontal page overflow on mobile');
  await page.screenshot({ path: 'assets/osticket-insp/definicoes-corrigidas-mobile.png', fullPage: true });
  console.log(JSON.stringify({ menuLabels: nav, visibleSelects: selects.filter(item => item.visible), mobileOverflow: false }));
} finally {
  await browser.close();
}
