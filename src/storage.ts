import type { Book, DocumentData, Reading, Settings } from './model';

export type RecentBook = {
  id: string;
  title: string;
  author: string;
  chapterTitle: string;
  progress: number;
  updated: number;
  cover?: string;
};

// Keep the original database and its string book IDs. IndexedDB sorts array
// keys after strings, so we can scan just the small records in one key range.
// The old reader still sees a normal document at each string key.
const readingKey = (id: string) => ['reading', id];
type ReadingRecord = {
  id: string[];
  summary: RecentBook;
  reading: Reading;
  settings: Settings;
  canvasState?: DocumentData['drawing']['appState'];
};

function coverURL(book: Book & { coverPath?: string }) {
  const first = book.chapters[0], block = first.blocks[0];
  const marked = block.type === 'image' && /封面|\bcover\b/i.test([first.title, block.alt, block.src].join(' '));
  const path = typeof book.coverPath === 'string' ? book.coverPath : (marked && block.src);
  const image = path && book.resources[path];
  // Avoid copying large illustrations or active image formats into every save.
  if (image && /^image\/(jpeg|png|webp)$/.test(image.type) && image.data.length <= 32 * 1024) {
    return `data:${image.type};base64,${image.data}`;
  }
}

export function recentBook(doc: DocumentData): RecentBook {
  const { book, reading } = doc;
  const chapter = book.chapters[reading.chapter], anchor = reading.anchor;
  // Approximate by the first visible block, independent of window or font size.
  let before = 0, total = 0;
  book.chapters.forEach((c, i) => {
    if (i < reading.chapter) before += c.blocks.length;
    total += c.blocks.length;
  });
  if (anchor) {
    const index = chapter.blocks.findIndex(b => b.id === anchor.blockId);
    if (index >= 0) {
      const length = chapter.blocks[index].runs.reduce((sum, r) => sum + r.text.length, 0);
      before += index + Math.min(1, anchor.offset / Math.max(1, length));
    }
  }
  return {
    id: doc.id, title: book.title, author: book.author, chapterTitle: chapter.title,
    progress: before / total, updated: doc.updated, cover: coverURL(book)
  };
}

function readingRecord(doc: DocumentData): ReadingRecord {
  return { id: readingKey(doc.id), summary: recentBook(doc), reading: doc.reading, settings: doc.settings, canvasState: doc.drawing?.appState };
}

let database: Promise<IDBDatabase> | null = null;
const recoveryKey = 'jianye-reading-recovery';
const currentKey = 'jianye-current-document';

// IndexedDB transactions may be stopped by an immediate reload. A position
// change alone need not serialize the whole book synchronously on pagehide.
export function checkpointDocument(doc: DocumentData, readingOnly = false) {
  try {
    const content = readingOnly ? {} : { chapters: doc.book.chapters, history: doc.history, drawing: doc.drawing };
    localStorage.setItem(recoveryKey, JSON.stringify({
      id: doc.id, reading: doc.reading, settings: doc.settings, canvasState: doc.drawing?.appState, readingOnly, ...content
    }));
  } catch {}
}

export function recoverDocument(doc: DocumentData): DocumentData {
  try {
    const text = localStorage.getItem(recoveryKey);
    if (text) {
      const r = JSON.parse(text);
      if (r.id !== doc.id) return doc;
      const recovered = { ...doc, reading: r.reading, settings: r.settings };
      if (r.readingOnly) {
        if (r.canvasState && doc.drawing) recovered.drawing = { ...doc.drawing, appState: r.canvasState };
        return recovered;
      }
      if (Array.isArray(r.chapters)) {
        return { ...recovered, book: { ...doc.book, chapters: r.chapters }, history: r.history, drawing: r.drawing };
      }
    }
  } catch {}
  return doc;
}

function open() {
  if (database) return database;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('jianye-application', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('documents', { keyPath: 'id' });
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  database = pending;
  pending.catch(() => { if (database === pending) database = null; });
  return pending;
}

export async function readDocument(id: string): Promise<DocumentData | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents'), store = tx.objectStore('documents');
    const content = store.get(id), position = store.get(readingKey(id));
    tx.oncomplete = () => {
      const doc: DocumentData | undefined = content.result;
      const entry: ReadingRecord | undefined = position.result;
      // An earlier app version might have written a newer full document.
      if (doc && entry && entry.summary.updated >= doc.updated) {
        doc.reading = entry.reading;
        doc.settings = entry.settings;
        if (entry.canvasState && doc.drawing) doc.drawing.appState = entry.canvasState;
        doc.updated = entry.summary.updated;
      }
      resolve(doc);
    };
    tx.onabort = () => reject(tx.error);
  });
}

async function persist(doc: DocumentData, readingOnly: boolean) {
  const db = await open();
  doc.updated = Date.now();
  const entry = readingRecord(doc);
  let recovery: string | null = null;
  try { recovery = localStorage.getItem(recoveryKey); } catch {}
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('documents', 'readwrite'), store = tx.objectStore('documents');
    tx.onabort = () => reject(tx.error || new Error('本机保存未完成'));
    tx.oncomplete = () => {
      try { localStorage.setItem(currentKey, doc.id); } catch {}
      try {
        if (recovery && localStorage.getItem(recoveryKey) === recovery) {
          const saved = JSON.parse(recovery);
          if (saved.id === doc.id && (!readingOnly || saved.readingOnly)) localStorage.removeItem(recoveryKey);
        }
      } catch {}
      resolve();
    };
    try {
      if (readingOnly) {
        // Count the exact string key without deserializing the contents.
        const exists = store.count(doc.id);
        exists.onsuccess = () => { if (!exists.result) tx.abort(); };
      } else {
        store.put(doc);
      }
      store.put(entry);
    } catch (error) {
      // A synchronous DataCloneError leaves the transaction active.
      tx.abort();
      reject(error);
    }
  });
}

export function writeDocument(doc: DocumentData) { return persist(doc, false); }
export function writeReading(doc: DocumentData) { return persist(doc, true); }

export async function listRecentBooks(): Promise<RecentBook[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', 'readwrite'), store = tx.objectStore('documents');
    const summaries = new Map<string, RecentBook>();
    const entries = store.getAll(IDBKeyRange.bound(['reading'], ['reading', []]));
    const ids = store.getAllKeys(IDBKeyRange.upperBound([], true));
    ids.onsuccess = () => {
      const existing = new Set(ids.result);
      for (const { summary } of entries.result as ReadingRecord[]) {
        if (existing.has(summary.id)) summaries.set(summary.id, summary);
      }
      const missing = ids.result.filter((id): id is string => typeof id === 'string' && !summaries.has(id));
      // Read older books one at a time, only the first time the shelf opens.
      function backfill() {
        const id = missing.pop();
        if (!id) return;
        const req = store.get(id);
        req.onsuccess = () => {
          let entry: ReadingRecord;
          try { entry = readingRecord(req.result); }
          catch { backfill(); return; } // A damaged older book should not hide the rest.
          store.put(entry);
          summaries.set(id, entry.summary);
          backfill();
        };
      }
      backfill();
    };
    tx.oncomplete = () => resolve([...summaries.values()].sort((a, b) => b.updated - a.updated));
    tx.onabort = () => reject(tx.error);
  });
}

export async function lastDocument() {
  let id: string | null = null;
  try { id = localStorage.getItem(currentKey); } catch {}
  if (id) {
    const saved = await readDocument(id);
    if (saved) return saved;
  }
  // The database remains usable if the localStorage pointer is blocked.
  const [latest] = await listRecentBooks();
  return latest && readDocument(latest.id);
}
