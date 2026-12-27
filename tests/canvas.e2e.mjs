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
  // A selection can fit on the book spread but overrun a drop near the edges.
  for (const [width, height, scale] of [
    [920, 640, 1],
    [510, 650, 1.8],
    [1350, 780, 0.75],
  ]) {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(8000);
    const click = (name) => p.getByRole('button', { name, exact: true }).click();
    await p.goto(process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173/');
    await click('试读一本');
    await p.waitForFunction(() => document.querySelector('.page-surfaces')?.dataset.numberingReady === 'true');
    if (scale !== 1) {
      await click('打开画布');
      await p.waitForFunction(() => !!window.jianye.canvas?.getAppState().width);
      await p.evaluate(
        (value) =>
          window.jianye.canvas.updateScene({
            appState: {
              scrollX: -142,
              scrollY: 220,
              zoom: { value },
            },
          }),
        scale,
      );
      await click('回到阅读');
      await p.waitForTimeout(300);
    }
    const range = await p.evaluate(() => {
      const runs = [...document.querySelectorAll('p.reading-part .book-run')];
      const start = runs[0].firstChild,
        end = runs[3].firstChild;
      const sel = getSelection();
      sel.setBaseAndExtent(start, 0, end, end.length);
      const r = sel.getRangeAt(0).getClientRects()[0];
      return { x: r.x + 10, y: r.y + r.height / 2, text: sel.toString() };
    });
    await p.getByRole('toolbar', { name: '选中文字' }).waitFor();
    await p.mouse.move(range.x, range.y);
    await p.mouse.down();
    await p.mouse.move(16, height / 2, { steps: 10 });
    await p.locator('.excerpt-in-flight').waitFor();
    await p.mouse.move(width - 6, height - 4, { steps: 8 });
    const preview = await p.locator('.excerpt-ghost').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.right <= innerWidth && r.bottom <= innerHeight && el.scrollHeight <= el.clientHeight + 1;
    });
    expect(preview).toBe(true);
    await p.mouse.up();
    await p.waitForFunction(() => !!window.jianye.canvas?.getSceneElements().length);
    const checkVisible = async () =>
      p.evaluate(() => {
        const api = window.jianye.canvas;
        const {
          scrollX,
          scrollY,
          zoom: { value: z },
        } = api.getAppState();
        const controls = [
          ...document.querySelectorAll('.drawing-tools,.drawing-navigation,.canvas-context,.return-book-tab'),
        ];
        return api.getSceneElements().every((e) => {
          const x = (e.x + scrollX) * z,
            y = (e.y + scrollY) * z;
          const right = x + e.width * z,
            bottom = y + e.height * z;
          return (
            x >= 0 &&
            y >= 0 &&
            right <= innerWidth &&
            bottom <= innerHeight &&
            controls.every((el) => {
              const b = el.getBoundingClientRect();
              return right <= b.left || bottom <= b.top || x >= b.right || y >= b.bottom;
            })
          );
        });
      });
    await p.locator('.canvas-context').waitFor();
    await expect.poll(checkVisible).toBe(true);
    const text = await p.evaluate(() =>
      window.jianye.canvas
        .getSceneElements()
        .map((e) => e.originalText)
        .join(''),
    );
    expect(text.replace(/\s/g, '')).toEqual(range.text.replace(/\s/g, ''));
    expect(text).toContain('\n');
    await p.mouse.move(width / 2, height / 2);
    await p.mouse.wheel(0, 850);
    await expect.poll(checkVisible).toBe(false);
    await click('显示全部画布内容');
    await p.waitForTimeout(350);
    expect(await checkVisible()).toBe(true);
    console.log('拖放预览和整段可见', width, height, scale, text.length);
    await p.close();
  }
} finally {
  await browser.close();
}
