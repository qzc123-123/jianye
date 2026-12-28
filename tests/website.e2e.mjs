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
    const hero = await page.evaluate(() => performance.getEntriesByType('resource')
      .map(r => new URL(r.name).pathname.split('/').pop()).filter(n => n.startsWith('coast')));
    assert.deepEqual(hero, [width === 390 ? 'coast-small.avif' : 'coast-wide.avif']);
    const click = (sel) => page.locator(sel).first().click();
    await click('.version');
    assert.equal(new URL(page.url()).hash, '#updates');
    for (const img of ['winter', 'library', 'beach', 'excerpts', 'selection', 'marked', 'shelf', 'narrow']) {
      await click('.update[data-art="'+img+'"]');
      await page.waitForFunction(name => {
        const pic = document.querySelector('#screen img');
        return pic.src.endsWith('/'+name+'.webp') && pic.complete && pic.naturalWidth > 1000;
      },img);
      await click('#screen img');
      assert(await page.locator('#screen.zoomed').isVisible());
      await click('#screen .close');
      await page.waitForFunction(() => !document.querySelector('#screen img').hasAttribute('src'));
    }
    await click('#updates .watch');
    await page.waitForFunction(() => document.querySelector('video').currentTime > .1);
    assert(Math.abs(await page.locator('video').evaluate(v => v.duration) - 48) < .1);
    await click('#screen .close');
    await page.waitForFunction(() => !document.querySelector('video').hasAttribute('src'));
    if (width < 760) await click('.hamburger');
    await click('nav a');
    const scene = async i => {
      await page.locator('article').nth(i).evaluate((el, mobile) => {
        el.scrollIntoView({block:'center',behavior:'instant'});
        if (mobile) scrollBy({top:-innerHeight*.24,behavior:'instant'});
      }, width < 760);
      await page.locator('.stage[data-active="'+i+'"]').waitFor();
    };
    await scene(0);
    await click('#clip');
    await page.locator('.stage.saved .notice.on').waitFor();
    await scene(1);
    await click('#mark');
    await page.locator('.bookmark[aria-pressed=true]').waitFor();
    await scene(2);
    await click('.source');
    await page.locator('.folio:not([inert])').waitFor();
    await click('#sample');
    const frame = page.frameLocator('#reader iframe');
    await frame.locator('.book-flow .book-run').first().waitFor();
    assert.equal(await frame.locator('body').evaluate(() => window.jianye.document.book.title), '靠海的那一边');
    await frame.locator('.book-space[data-space=ready],.room-ready').first().waitFor();
    await click('#reader .close');
    await page.locator('#reader').waitFor({state:'hidden'});
    await page.locator('#upload input').setInputFiles('public/books/jianye-sample.epub');
    await frame.locator('.book-flow .book-run').first().waitFor();
    assert.equal(await frame.locator('body').evaluate(() => window.jianye.document.book.title), '雨停以后');
    await click('#reader .close');
    await page.locator('#reader').waitFor({state:'hidden'});
    await click('summary');
    assert(await page.locator('details p').first().isVisible());
    if (width > 760) {
      const [result] = await Promise.all([page.waitForEvent('download'),click('.pill.small')]);
      const digest = createHash('sha256').update(await readFile(await result.path())).digest('hex');
      assert((await readFile('release/SHA256SUMS','utf8')).startsWith(digest));
      await page.locator('#install').waitFor();
    }
    await page.close();
    console.log('通过',width);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
