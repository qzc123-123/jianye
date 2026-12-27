import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 740 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => {
    if (r.url().includes('woff')) errors.push(r.url());
  });
  page.setDefaultTimeout(9000);
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const elements = () => page.evaluate(() => window.jianye.canvas.getSceneElements());
  const view = () =>
    page.evaluate(() => {
      const { scrollX, scrollY, zoom } = window.jianye.canvas.getAppState();
      return [scrollX, scrollY, zoom.value];
    });
  await page.goto(process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173/');
  await btn('试读一本').click();
  await page.locator('.book-flow p .book-run').first().waitFor();
  for (const n of [9, 75]) {
    await page.evaluate((n) => {
      const run = [...document.querySelectorAll('.book-flow p .book-run')].sort(
        (a, b) => b.textContent.length - a.textContent.length,
      )[0].firstChild;
      getSelection().setBaseAndExtent(run, 0, run, Math.min(n, run.length));
    }, n);
    await btn('放到画布').waitFor();
    await page.keyboard.press('Meta+e');
    await page.evaluate(() => window.jianye.flush());
  }
  await btn('打开画布').click();
  await btn('切换画布字体').waitFor();
  await page.waitForTimeout(550);
  await page.evaluate(() => document.fonts.ready);
  const [a, b] = await elements();
  console.log(
    '摘录布局',
    [a, b].map((e) => [e.fontFamily, e.width, e.height, e.text.length, e.originalText.length, e.autoResize]),
    await page.evaluate(
      () => [...document.fonts].filter((f) => f.family === 'Xiaolai' && f.status === 'loaded').length,
    ),
  );
  if (process.env.JIANYE_SHOTS) await page.screenshot({ path: process.env.JIANYE_SHOTS + '/canvas.png' });
  expect(
    await page.evaluate(() => [...document.fonts].some((f) => f.family === 'Xiaolai' && f.status === 'loaded')),
  ).toBe(true);
  expect(a.width).toBeLessThan(220);
  expect(a.fontFamily).toBe(5);
  expect(a.autoResize).toBe(true);
  expect(b.autoResize).toBe(false);
  expect(b.text).toContain('\n');
  expect(b.originalText).toBe(b.customData.originalQuote);
  expect(b.y).toBeGreaterThan(a.y + a.height);
  await btn('切换画布字体').click();
  await expect.poll(async () => (await elements())[1].fontFamily).toBe(2);
  await btn('放大文字').click();
  await expect.poll(async () => (await elements())[1].fontSize).toBe(b.fontSize + 2);
  expect((await elements())[1].customData.source).toEqual(b.customData.source);
  await btn('切换画布字体').click();
  const x = a.x + 20,
    y = a.y + 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 122, y + 180, { steps: 18 });
  await page.mouse.up();
  await expect.poll(async () => (await elements())[0].x).toBeGreaterThan(a.x + 100);
  await page.evaluate(async () => {
    await window.jianye.flush();
    const put = IDBObjectStore.prototype.put;
    window.bookWrites = 0;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === 'documents' && typeof value.id === 'string') window.bookWrites++;
      return put.call(this, value, ...args);
    };
  });
  const start = await view();
  await page.mouse.move(420, 520);
  await page.mouse.wheel(65, 40);
  await expect.poll(view).not.toEqual(start);
  await btn('放大画布').click();
  await expect.poll(async () => (await view())[2]).toBeGreaterThan(start[2]);
  await page.evaluate(() => window.jianye.flush());
  expect(await page.evaluate(() => window.bookWrites)).toEqual(0);
  const saved = await elements(),
    pos = await view();
  await page.reload();
  await page.waitForFunction(() => window.jianye?.canvas?.getSceneElements().length === 2);
  expect((await elements()).map((e) => [e.x, e.y, e.fontFamily, e.fontSize, e.originalText])).toEqual(
    saved.map((e) => [e.x, e.y, e.fontFamily, e.fontSize, e.originalText]),
  );
  expect(await view()).toEqual(pos);
  await page.waitForTimeout(400);
  await page.mouse.dblclick(800, 510);
  await page.locator('textarea').first().waitFor();
  await page.keyboard.insertText('写在画布上，先不急着整理。');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () =>
      (await elements()).some((e) => e.originalText === '写在画布上，先不急着整理。' && e.fontFamily === 5),
    )
    .toBe(true);
  expect(errors).toEqual([]);
  console.log('摘录、软换行、字体、拖动、平移、缩放与重开通过');
} finally {
  await browser.close();
}
