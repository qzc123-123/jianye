import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const url = process.env.JIANYE_SITE || 'http://127.0.0.1:48207/';
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL });
const errors = [];
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width, height:width === 390 ? 844 : 900}, reducedMotion:'reduce'});
    page.setDefaultTimeout(url.startsWith('https:') ? 60000 : 20000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text().slice(0,200)); });
    await page.goto(url, {waitUntil:'networkidle'});
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    const click = (sel) => page.locator(sel).first().click();
    await click('.version');
    assert(await page.locator('#news').isVisible());
    await page.keyboard.press('Escape');
    await click('#sound');
    await page.waitForFunction(() => document.querySelector('#sound').getAttribute('aria-pressed') === 'true');
    await click('.watch');
    await page.waitForFunction(() => document.querySelector('video').currentTime > .1);
    assert(Math.abs(await page.locator('video').evaluate(v => v.duration) - 36) < .1);
    await click('#screen .close');
    await page.waitForFunction(() => !document.querySelector('video').hasAttribute('src'));
    await click('#sound');
    if (width < 760) await click('.hamburger');
    await click('nav a');
    for (const [i, img] of ['canvas','night','reading'].entries()) {
      await page.locator('.choices button').nth((i+1)%3).click();
      await page.waitForFunction(name => {
        const pic=document.querySelector('.preview img:not([hidden])');
        return pic.src.includes(name) && pic.naturalWidth > 1000;
      },img);
    }
    await click('.preview');
    await click('#screen img');
    await click('#screen .close');
    await click('#sample');
    const frame = page.frameLocator('#reader iframe');
    await frame.locator('.book-flow .book-run').first().waitFor();
    assert((await frame.locator('body').innerText()).includes('雨停以后'));
    await click('#reader .close');
    await page.locator('#reader').waitFor({state:'hidden'});
    await page.locator('#upload input').setInputFiles('public/books/jianye-sample.epub');
    await frame.locator('.book-flow .book-run').first().waitFor();
    await click('#reader .close');
    await page.locator('#reader').waitFor({state:'hidden'});
    await click('summary');
    assert(await page.locator('details p').first().isVisible());
    if (width > 760) {
      const [result] = await Promise.all([page.waitForEvent('download'),click('.pill.small')]);
      const digest = createHash('sha256').update(await readFile(await result.path())).digest('hex');
      assert((await readFile('release/SHA256SUMS','utf8')).startsWith(digest));
      assert(await page.locator('#install').isVisible());
    }
    await page.close();
    console.log('通过',width);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
