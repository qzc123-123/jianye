import { useEffect, useState } from 'react';
import { BookOpen, Check, ChevronRight, FileUp, FolderOpen, Search, X } from 'lucide-react';
import { listRecentBooks, recentBook, type RecentBook } from './storage';
import type { DocumentData } from './model';
import welcomeArt from '../assets/welcome.png';

type OpenActions = { pick: () => void; sample: () => void; recover: () => void };
export function Welcome({ pick, sample, recover }: OpenActions) {
  return (
    <main className="reader-welcome" aria-labelledby="welcome-title">
      <img alt="" className="welcome-art" draggable={false} src={welcomeArt} />
      <h1 id="welcome-title">简页</h1>
      <p>拖入一本 EPUB，开始阅读</p>
      <div className="welcome-actions">
        <button className="welcome-primary" aria-label="打开 EPUB" onClick={pick}>
          <FolderOpen size={17} />
          打开 EPUB<kbd>⌘O</kbd>
        </button>
        <button onClick={sample}>
          <BookOpen size={17} />
          试读一本
        </button>
      </div>
      <button className="welcome-restore" onClick={recover}>
        恢复阅读副本
      </button>
    </main>
  );
}

const covers = ['#527366', '#ad6340', '#43627a', '#947349', '#87525a'];
export function Cover({ book }: { book: RecentBook }) {
  const color = covers[Array.from(book.title).reduce((sum, c) => sum + c.charCodeAt(0), 0) % covers.length];
  return (
    <div className="cover-thumb" style={{ backgroundColor: color }} aria-hidden="true">
      {book.cover ? <img alt="" src={book.cover} /> : <span>{Array.from(book.title).slice(0, 6).join('')}</span>}
    </div>
  );
}

export function Library({
  doc,
  pick,
  sample,
  recover,
  reopen,
}: OpenActions & { doc: DocumentData | null; reopen: (id: string) => void }) {
  const [entries, setEntries] = useState<RecentBook[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let active = true;
    listRecentBooks()
      .then((items) => {
        if (active) setEntries(items);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const books = doc ? [recentBook(doc), ...(entries || []).filter((e) => e.id !== doc.id)] : entries || [];
  const filtered = books.filter((item) =>
    (item.title + ' ' + item.author).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <button className="library-open" onClick={pick}>
        <FolderOpen size={17} />
        打开 EPUB <kbd>⌘O</kbd>
      </button>
      {books.length > 5 && (
        <div className="search-field">
          <Search size={16} />
          <input
            aria-label="搜索最近阅读"
            placeholder="搜索书名或作者"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="清空书名" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          )}
        </div>
      )}
      <div className="shelf-items">
        {filtered.map((b) => (
          <button key={b.id} className="shelf-item" aria-current={b.id === doc?.id} onClick={() => reopen(b.id)}>
            <Cover book={b} />
            <span className="book-detail">
              <strong>{b.title}</strong>
              {b.author && <span>{b.author}</span>}
              <small>
                {b.chapterTitle !== b.title ? b.chapterTitle + ' · ' : ''}
                {Math.round(b.progress * 100)}%
              </small>
            </span>
            {b.id === doc?.id ? <Check size={16} /> : <ChevronRight size={15} />}
          </button>
        ))}
        {failed ? (
          <p className="empty-panel">暂时无法读取本机书目。</p>
        ) : entries && !filtered.length ? (
          <p className="empty-panel">{query ? '没有找到这本书。' : '打开过的书会保存在这里。'}</p>
        ) : null}
      </div>
      <div className="shelf-actions">
        {!books.some((b) => b.title === '雨停以后' && b.author === '简页试读') && (
          <button onClick={sample}>
            <BookOpen size={16} />
            试读《雨停以后》
          </button>
        )}
        <button onClick={recover}>
          <FileUp size={16} />
          恢复阅读副本
        </button>
      </div>
    </>
  );
}
