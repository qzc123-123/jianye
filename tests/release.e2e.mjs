import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const origin = process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 920 } });
const page = await context.newPage();
const pageErrors = [];
const requests = [];
page.on('pageerror', error => pageErrors.push(error.message));
page.on('request', request => requests.push(new URL(request.url())));

async function selectVisibleText(selector, start, end) {
  const point = await page.evaluate(({ selector, start, end }) => {
    const bounds = document.querySelector('.text-window').getBoundingClientRect();
    for (const element of document.querySelectorAll(selector)) {
      const node = element.firstChild;
      if (node?.nodeType !== Node.TEXT_NODE || node.length < end) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const rect = range.getClientRects()[0];
      if (!rect || rect.top < bounds.top + 10 || rect.bottom > bounds.bottom - 10 ||
          rect.left < bounds.left || rect.right > bounds.right) continue;
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return { x: rect.left + Math.min(12, rect.width / 2), y: rect.top + rect.height / 2, text: range.toString() };
    }
    throw Error('No selectable text on the current spread.');
  }, { selector, start, end });
  await expect(page.getByRole('toolbar', { name: '选中文字' })).toBeVisible();
  return point;
}

try {
  await page.goto(origin);
  await expect(page.getByRole('button', { name: '打开 EPUB' })).toBeVisible();
  expect(await page.evaluate(() => window.jianye.document)).toBeNull();
  await page.getByRole('button', { name: '试读一本' }).click();
  await page.waitForFunction(() => window.jianye.document?.book.title === '雨停以后');
  await expect(page.locator('.book-flow')).toBeVisible();
  await page.waitForFunction(() => document.querySelector('.page-surfaces')?.dataset.numberingReady === 'true');

  const quote = await selectVisibleText('p.reading-part .book-run', 1, 10);
  await page.getByRole('button', { name: '删去', exact: true }).click();
  await expect(page.locator('.faded-text')).toHaveText(quote.text);
  await selectVisibleText('.faded-text', 0, quote.text.length);
  await page.getByRole('button', { name: '恢复', exact: true }).click();
  await expect(page.locator('.faded-text')).toHaveCount(0);

  const selected = await selectVisibleText('p.reading-part .book-run', 1, 10);
  await page.mouse.move(selected.x, selected.y);
  await page.mouse.down();
  await page.mouse.move(90, 360, { steps: 16 });
  await page.mouse.up();
  await page.waitForFunction(text => window.jianye.canvas?.getSceneElements().some(
    element => element.customData?.originalQuote === text
  ), selected.text.trim());
  await page.getByRole('button', { name: '回到阅读' }).click();
  await expect(page.locator('.book-flow')).toBeVisible();
  await page.evaluate(() => window.jianye.flush());

  await page.reload();
  await page.waitForFunction(() => window.jianye.document?.book.title === '雨停以后');
  const importing = await browser.newPage();
  await importing.goto(origin);
  await expect(importing.getByRole('button', { name: '打开 EPUB' })).toBeVisible();
  const samplePath = fileURLToPath(new URL('../public/books/jianye-sample.epub', import.meta.url));
  await importing.getByLabel('导入 EPUB', { exact: true }).setInputFiles(samplePath);
  await importing.waitForFunction(() => window.jianye.document?.book.title === '雨停以后');
  expect(pageErrors).toEqual([]);
  expect(requests.filter(url => /^https?:$/.test(url.protocol) && url.origin !== new URL(origin).origin)).toEqual([]);
  console.log('首次打开、试读、删减和恢复、拖入画布、书页返回、阅读记录和从文件导入通过。');
} finally {
  await browser.close();
}
