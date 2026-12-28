import { chromium, expect } from '@playwright/test';

const url = process.env.JIANYE_TEST_ORIGIN || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1380, height: 865 } });
page.setDefaultTimeout(16000);
const errors = [],
  clips = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => {
  if (/\.mp3$/.test(r.url())) clips.push([r.url().split('/').pop().split('-')[0], r.status()]);
});
const button = (name) => page.getByRole('button', { name, exact: true });
const click = (name) => button(name).click();
const chrome = async (top = false) => {
  await page.mouse.move(220, top ? 6 : 859);
  await page.locator('.chrome-visible').waitFor();
};
const settled = async () => {
  await page.waitForFunction(
    () =>
      document.querySelector('.page-surfaces')?.dataset.numberingReady === 'true' &&
      document.querySelector('.book-space[data-space=ready]:not([data-flight])'),
  );
};
const spread = () => page.evaluate(() => window.jianye.document.reading.spread);
const checkAnchor = async (anchor) => {
  await settled();
  expect(await page.evaluate((a) => window.jianye.reader.isVisible(a), anchor)).toBe(true);
};
const pull = async (pixels) => {
  const { x, y, width, height } = await page.locator('.reading-plane').boundingBox();
  const start = pixels > 0 ? x + width - 9 : x + 9;
  await page.mouse.move(start, y + height - 14);
  await page.mouse.down();
  await page.mouse.move(start - pixels, y + height - 35, { steps: 6 });
  await page.locator('[data-flight]').waitFor();
  await page.mouse.up();
  await settled();
};
try {
  await page.goto(url);
  await click('试读一本');
  await page.locator('.book-space[data-space=ready][data-flight]').waitFor();
  await page.keyboard.press('ArrowRight');
  await settled();
  expect(await spread()).toBe(1);
  await pull(-265);
  expect(await spread()).toBe(0);
  await pull(36);
  expect(await spread()).toBe(0);
  await pull(290);
  expect(await spread()).toBe(1);
  const anchor = await page.evaluate(() => window.jianye.reader.getAnchor());
  expect(clips).toEqual([]);
  await chrome();
  await click('开启环境声');
  await expect.poll(() => clips.map((c) => c[0])).toContain('library');
  await click('看风景');
  await page.locator('.room-rest[open]').waitFor();
  await page.locator('[data-flight]').waitFor();
  await page.mouse.move(820, 360);
  await page.mouse.down();
  await page.mouse.move(260, 255, { steps: 9 });
  await page.mouse.up();
  await page.mouse.wheel(0, -175);
  await expect(page.locator('.room-rest')).toBeVisible();
  await page.keyboard.press('Escape');
  await checkAnchor(anchor);
  await chrome(true);
  await click('阅读场景');
  for (const [label, code] of [
    ['雪夜暖灯', 'winter'],
    ['夏日海边', 'beach'],
    ['图书馆', 'library'],
  ]) {
    await click(label);
    await page.locator('.application[data-scene=' + code + ']').waitFor();
    await expect.poll(() => clips.map((c) => c[0])).toContain(code);
    await checkAnchor(anchor);
    if (code === 'winter') {
      await click('台灯');
      await expect(button('台灯')).toHaveAttribute('aria-pressed', 'false');
      await click('台灯');
    }
  }
  await expect.poll(() => clips.map((c) => c[0])).toContain('gulls');
  expect(clips.every((c) => c[1] === 200)).toBe(true);
  for (const angle of ['俯视', '近距离阅读', '桌边']) {
    await page.locator('.desk-angles').getByRole('button', { name: angle, exact: true }).click();
    await page.locator('[data-flight]').waitFor();
    await checkAnchor(anchor);
  }
  await click('环境动态');
  await click('关闭场景设置');
  await page.keyboard.press('ArrowRight');
  await settled();
  await expect(page.locator('[data-flight]')).toHaveCount(0);
  await chrome(true);
  await click('阅读场景');
  await click('纯净书页');
  await expect(page.locator('.space-canvas')).toHaveCount(0);
  await click('雪夜暖灯');
  await settled();
  await expect(button('环境声')).toHaveAttribute('aria-pressed', 'false');
  await click('环境动态');
  await click('关闭场景设置');
  await page.evaluate(() => window.jianye.flush());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await settled();
  await expect(page.locator('.application')).toHaveAttribute('data-scene', 'winter');
  await expect(page.locator('.reading-plane')).toHaveAttribute('data-pair', 'false');
  for (const width of [320, 390, 510, 685]) {
    await page.setViewportSize({ width, height: 844 });
    await settled();
    expect(
      await page.evaluate(() => {
        const [tab, progress, tools] = ['.canvas-tab', '.book-progress', '.room-tools'].map((s) =>
          document.querySelector(s).getBoundingClientRect(),
        );
        return tab.right <= progress.left && progress.right <= tools.left && tools.right <= innerWidth;
      }),
      'controls overlap at ' + width,
    ).toBe(true);
  }
  await page.evaluate(() =>
    document.querySelector('.space-canvas').getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext(),
  );
  await page.locator('.room-ready').waitFor();
  await expect(page.locator('.reading-plane')).toHaveCSS('opacity', '1');
  expect(errors).toEqual([]);
  console.log('开书中断、拖页与回弹、场景声、环顾、视角定位、减少动态、窄窗和图形降级通过');
} finally {
  await browser.close();
}
