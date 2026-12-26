import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1160, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const counter = page.locator('.page-number-left');
const capture = async (name) => {
  if (!process.env.JIANYE_SHOTS) return;
  await page.waitForTimeout(280);
  await page.screenshot({ path: process.env.JIANYE_SHOTS + '/' + name + '.png' });
};
const read = () => page.evaluate(() => window.jianye.document.reading);
const shelf = page.locator('.shelf-item');

try {
  await page.goto(process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173');
  await button('试读一本').click();
  await expect(counter).toHaveText('1');
  await page.keyboard.press('Space');
  await expect(counter).toHaveText('3');
  await page.keyboard.press('Shift+Space');
  await expect(counter).toHaveText('1');
  await page.keyboard.press('Meta+d');
  await expect(button('移除本页书签')).toBeVisible();
  const original = (await read()).bookmarks[0].anchor;
  const slider = page.getByRole('slider', { name: '阅读进度' });
  const r = await slider.boundingBox();
  await page.mouse.move(r.x + 4, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width - 3, r.y + r.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(counter).not.toHaveText('1');
  await button('回到跳转前的位置').click();
  await expect(counter).toHaveText('1');
  await button('排版设置').click();
  await button('单页').click();
  await button('宽松').click();
  await button('夜蓝纸张').click();
  await expect(page.locator('.paper-page')).toHaveCount(1);
  await capture('settings');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+f');
  await page.getByLabel('搜索正文').fill('洗衣店');
  await page.locator('.search-result').last().click();
  await expect.poll(() => page.evaluate(() => CSS.highlights.get('passage')?.size || 0)).toBeGreaterThan(0);
  await capture('search');
  await button('目录').click();
  await page.locator('.nav-switch button').last().click();
  await page.locator('.bookmark-row .search-result').click();
  expect(await page.evaluate((a) => window.jianye.reader.isVisible(a), original)).toBe(true);
  const scripts = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name));
  expect(scripts.filter((s) => s.includes('/Canvas-'))).toEqual([]);
  await page.evaluate(() => {
    const text = document.querySelector('.book-flow p .book-run').firstChild;
    getSelection().setBaseAndExtent(text, 0, text, 6);
  });
  await expect(button('放到画布')).toBeVisible();
  await page.keyboard.press('Meta+e');
  await page.evaluate(() => window.jianye.flush());
  expect((await read()).mode).toBe('book');
  expect(await page.evaluate(() => window.jianye.document.drawing.elements.length)).toBe(1);
  // A second, independently keyed book in an isolated context.
  await page.evaluate(async () => {
    const data = structuredClone(window.jianye.document);
    data.book.title = '小城日记';
    data.book.id = data.id = 'test-2';
    data.reading.bookmarks = [];
    data.settings.paper = 'white';
    const copy = JSON.stringify({ format: 'jianye-application', version: 2, document: data });
    await window.jianye.openFile(new File([copy], '小城日记.jianye.json'));
  });
  await page.keyboard.press('Meta+Shift+o');
  await expect(shelf).toHaveCount(2);
  await capture('shelf');
  await shelf.last().click();
  await expect(page.locator('.document-title strong')).toHaveText('雨停以后');
  await page.evaluate(() => window.jianye.flush());
  await page.reload();
  await expect(page.locator('.application')).toHaveAttribute('data-paper', 'dark');
  await expect(button('移除本页书签')).toBeVisible();
  expect((await read()).bookmarks).toHaveLength(1);
  await page.setViewportSize({ width: 560, height: 600 });
  await capture('night');
  await button('移除本页书签').click();
  await expect(button('添加书签')).toBeVisible();
  const path = fileURLToPath(new URL('../public/books/jianye-sample.epub', import.meta.url));
  await page.getByLabel('导入 EPUB', { exact: true }).setInputFiles(path);
  await expect(page.locator('.loading-screen')).toHaveCount(0);
  await expect(page.locator('.application')).toHaveAttribute('data-paper', 'dark');
  expect((await read()).bookmarks).toHaveLength(0);
  expect(errors).toEqual([]);
  console.log('空格翻页、进度拖动、返回、搜索高亮、书签和排版、延迟加载画布、换书与刷新恢复均通过。');
} finally {
  await browser.close();
}
