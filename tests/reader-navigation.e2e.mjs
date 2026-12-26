import { chromium, expect } from '@playwright/test';

const origin = process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1320, height: 840 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));

const ready = () => page.waitForFunction(() =>
  document.querySelector('.page-surfaces')?.dataset.numberingReady === 'true');
const folio = () => page.locator('.page-number-left');
const current = () => page.evaluate(() => {
  const { document: doc, reader } = window.jianye;
  const anchor = reader.getAnchor();
  return {
    chapter: doc.reading.chapter, spread: doc.reading.spread, anchor,
    visible: reader.isVisible(anchor), saved: doc.reading.anchor,
    total: Number(document.querySelector('.page-surfaces').ariaLabel.match(/\d+/)[0]),
  };
});

try {
  await page.goto(origin);
  await page.waitForFunction(() => window.jianye && !document.querySelector('.loading-screen'));
  // Synthetic chapters exercise a paragraph spanning many columns, many
  // short blocks, and the odd page at the end of a chapter. No private EPUB.
  await page.evaluate(async () => {
    const id = 'navigation-fixture';
    const chapters = [1, 220, 1].map((length, ci) => ({
      id: 'c' + ci, title: '章节' + ci,
      blocks: Array.from({length}, (_, bi) => {
        const source = 'c' + ci + '-b' + bi;
        const text = '这个段落可以跨越多个书页。'.repeat([900, 7, 2][ci]);
        return { id: source, type: 'p', runs: [{ source, start: 0, kind: 'original', text, deletedBy: [] }] };
      }),
    }));
    const doc = {
      version: 2, id, updated: Date.now(), history: [],
      book: {id, title: '翻页检查', author: '简页', chapters, resources: {}},
      reading: {chapter: 0, spread: 0, anchor: null, mode: 'book'},
      settings: {fontSize: 20, font: 'serif', layout: 'original', paper: 'white'},
      drawing: {elements: [], files: {}, appState: {}},
    };
    const data = JSON.stringify({format: 'jianye-application', version: 2, document: doc});
    await window.jianye.openFile(new File([data], '翻页检查.jianye.json'));
  });
  await page.waitForFunction(() => window.jianye.document?.id === 'navigation-fixture');
  await ready();
  const initial = await current();
  expect(initial.total).toBeGreaterThan(20);
  await page.evaluate(() => {
    window.measurements = 0;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes)
        if (node.classList?.contains('book-pagination-measure')) window.measurements++;
    }).observe(document.body, { childList: true, subtree: true });
    for (let i = 0; i < 3; i++) window.jianye.reader.turn(1);
  });
  await expect(folio()).toHaveText('7');
  const seventh = await current();
  expect(seventh.visible).toBe(true);
  expect(seventh.anchor.offset).toBeGreaterThan(0);
  expect(seventh.saved).toEqual(seventh.anchor);
  expect(await page.evaluate(anchor => window.jianye.reader.isVisible(anchor), initial.anchor)).toBe(false);
  await expect(page.locator('.turning-sheet,.spread-track')).toHaveCount(0);

  await page.evaluate(total => window.jianye.reader.goToPage(total), initial.total);
  await expect(folio()).toHaveText(String(initial.total - 1));
  expect((await current()).chapter).toBe(2);
  await page.evaluate(() => window.jianye.reader.turn(-1));
  await expect(folio()).toHaveText(String(initial.total - 3));
  const previous = await current();
  expect(previous.chapter).toBe(1);
  expect(previous.spread).toBeGreaterThan(0);
  expect(previous.saved).toEqual(previous.anchor);
  expect(previous.visible).toBe(true);
  await page.evaluate(() => window.jianye.reader.goToPage(8));
  await expect(folio()).toHaveText('7');
  expect((await current()).anchor).toEqual(seventh.anchor);
  await page.waitForTimeout(210);
  expect(await page.evaluate(() => window.measurements)).toBe(0);

  await page.setViewportSize({ width: 690, height: 790 });
  await expect(page.locator('.paper-page')).toHaveCount(1);
  await ready();
  expect(await page.evaluate(anchor => window.jianye.reader.isVisible(anchor), seventh.anchor)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.jianye.reader.goToPage(5));
  await expect(folio()).toHaveText('5');
  expect(await page.locator('.text-window').evaluate(node => node.getAnimations().length)).toBe(0);
  const fifth = await current();
  expect(fifth.spread).toBe(4);
  expect(fifth.visible).toBe(true);
  expect(fifth.saved).toEqual(fifth.anchor);
  await page.evaluate(() => window.jianye.flush());
  await page.reload();
  await ready();
  await expect(folio()).toHaveText('5');
  expect((await current()).anchor).toEqual(fifth.anchor);

  await page.evaluate(() => {
    window.measuredChapters = 0;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes)
        if (node.classList?.contains('page-text-snapshot')) window.measuredChapters++;
    }).observe(document.body, { childList: true, subtree: true });
    const flow = document.querySelector('.book-flow');
    const {offset} = window.jianye.reader.getAnchor();
    const text = flow.querySelector('.book-run').firstChild;
    flow.focus({preventScroll: true});
    getSelection().setBaseAndExtent(text, offset + 2, text, offset + 5);
  });
  await page.getByRole('button', {name: '删去', exact: true}).click();
  await expect(page.locator('.faded-text')).toHaveCount(1);
  expect(await page.evaluate(() => window.jianye.document.history.at(-1).blockId)).toBe('c0-b0');
  await page.waitForFunction(() => window.measuredChapters > 0);
  expect(await page.evaluate(() => window.measuredChapters)).toBe(1);
  await page.locator('.faded-text').evaluate(span => {
    const text = span.firstChild;
    getSelection().setBaseAndExtent(text, 0, text, text.length);
  });
  await page.getByRole('button', {name: '恢复', exact: true}).click();
  await expect(page.locator('.faded-text')).toHaveCount(0);
  expect(await page.evaluate(() => window.jianye.document.history.at(-1).blockId)).toBe('c0-b0');
  await expect(folio()).toHaveText('5');
  expect(errors).toEqual([]);
  console.log('长段落翻页、跨章定位、回翻、单页重排、减少动态效果、刷新恢复和编辑后单章重排均通过。');
} finally {
  await browser.close();
}
