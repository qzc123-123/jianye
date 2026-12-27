import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Run the real storage module in a fresh, offline browser context.
const source = await readFile(new URL('../src/storage.ts', import.meta.url), 'utf8');
const compiled = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const browser = await chromium.launch({ channel: process.env.JIANYE_CHROME_CHANNEL || undefined });
try {
  const page = await browser.newPage();
  await page.route('http://jianye.test/**', route => route.fulfill(route.request().url().endsWith('storage.js')
    ? { contentType: 'text/javascript', body: compiled }
    : { contentType: 'text/html', body: '<title>Storage test</title>' }));
  await page.goto('http://jianye.test');
  const result = await page.evaluate(async () => {
    const api = await import('/storage.js');
    const sample = (id, updated) => ({
      id, updated, version: 2,
      book: {
        id, title: '书' + id, author: '作者', resources: {},
        chapters: ['上', '下'].map((title, i) => ({
          id: String(i), title, blocks: [{ id: 'b' + i, type: 'p', runs: [{ text: '一二三四' }] }]
        }))
      },
      reading: { chapter: 0, spread: 0, anchor: null, mode: 'book' },
      settings: { fontSize: 20 }, history: [{ text: '批注' }], drawing: { elements: [{ text: '摘录' }] }
    });
    const request = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const open = indexedDB.open('jianye-application', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('documents', { keyPath: 'id' });
    const db = await request(open);
    const legacySave = book => request(db.transaction('documents', 'readwrite').objectStore('documents').put(book));
    await legacySave(sample('甲', 1));
    await legacySave(sample('乙', 2));
    const first = await api.listRecentBooks();

    // After migration, neither saving progress nor listing books should load or write the full book.
    const store = IDBObjectStore.prototype, { get, put } = store;
    let bookReads = 0, bookWrites = 0;
    store.get = function (key) { if (typeof key === 'string') bookReads++; return get.call(this, key); };
    store.put = function (value) { if (typeof value.id === 'string') bookWrites++; return put.call(this, value); };
    const doc = sample('甲', 1);
    doc.reading = { chapter: 1, spread: 2, anchor: { chapter: 1, blockId: 'b1', offset: 2 }, mode: 'canvas' };
    doc.settings.fontSize = 23;
    doc.book.chapters[1].blocks[0].runs[0].text = '改过正文';
    doc.history = [];
    doc.drawing.elements = [];
    doc.drawing.appState = { scrollX: -120, scrollY: 80, zoom: { value: 1.25 } };
    await api.writeReading(doc);
    const second = await api.listRecentBooks();
    Object.assign(store, { get, put });

    // Reproduce the old reader's fallback in IndexedDB key order.
    const raw = await request(db.transaction('documents').objectStore('documents').getAll());
    const legacy = raw.reduce((last, value) => value.updated > last.updated ? value : last);
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    const current = await api.lastDocument();
    Storage.prototype.getItem = getItem;

    const edited = await api.readDocument('甲');
    edited.history.push({ text: '想法' });
    api.checkpointDocument(edited);
    await api.writeDocument(api.recoverDocument(await api.readDocument('甲')));
    edited.reading = sample('甲', 1).reading;
    api.checkpointDocument(edited, true);
    const small = JSON.parse(localStorage.getItem('jianye-reading-recovery'));
    await api.writeReading(api.recoverDocument(await api.readDocument('甲')));
    const saved = await api.readDocument('甲');
    const cleared = localStorage.getItem('jianye-reading-recovery') === null;
    await legacySave(sample('甲', Date.now() + 1000));
    const legacyEdited = await api.readDocument('甲');
    const missing = sample('丙', 3);
    const rejected = await api.writeReading(missing).then(() => false, () => true);
    api.checkpointDocument(missing);
    missing.drawing.uncloneable = () => {};
    await api.writeDocument(missing).catch(() => {});
    const ids = (await api.listRecentBooks()).map(r => r.id);
    return {
      first, second, bookReads, bookWrites, legacy, current, small, saved, cleared, legacyEdited, rejected, ids,
      pointer: localStorage.getItem('jianye-current-document'),
      checkpoint: JSON.parse(localStorage.getItem('jianye-reading-recovery')).id
    };
  });
  expect(result.first.map(r => r.id)).toEqual(['乙', '甲']);
  expect(result.second.map(r => r.id)).toEqual(['甲', '乙']);
  expect(result.second[0]).toMatchObject({ chapterTitle: '下', progress: .75 });
  expect(result).toMatchObject({ bookReads: 0, bookWrites: 0, legacy: { id: '乙' } });
  expect(result.current).toMatchObject({
    id: '甲', reading: { chapter: 1, spread: 2, mode: 'canvas' }, settings: { fontSize: 23 },
    history: [{ text: '批注' }], drawing: { elements: [{ text: '摘录' }] }
  });
  expect(result.current.book.chapters[1].blocks[0].runs[0].text).toBe('一二三四');
  expect(result.saved.drawing.appState).toEqual({ scrollX: -120, scrollY: 80, zoom: {value:1.25} });
  expect(result.small.chapters).toBeUndefined();
  expect(result.saved.history).toHaveLength(2);
  expect(result.saved.reading.chapter).toBe(0);
  expect(result.legacyEdited.settings.fontSize).toBe(20);
  expect(result).toMatchObject({ cleared: true, rejected: true, ids: ['甲', '乙'], pointer: '甲', checkpoint: '丙' });
  console.log('旧书迁移、最近阅读、轻量保存、断点恢复与旧版本读取通过。');
} finally {
  await browser.close();
}
