import { useDeferredValue, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Download,
  FileUp,
  FolderOpen,
  LibraryBig,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { readingThemes } from './themes';
import {
  searchBook,
  type Anchor,
  type Bookmark as Mark,
  type DocumentData,
  type Edit,
  type Settings,
} from './model';
import { recentBook } from './storage';
import { Cover } from './Library';

export const panelNames = {
  library: '最近阅读',
  contents: '目录',
  bookmarks: '书签',
  search: '搜索',
  history: '编辑记录',
  help: '使用方法',
  notes: '注释',
};
export type Panel = keyof typeof panelNames;

export function Navigation({
  doc,
  tab,
  goTo,
  remove,
  changeTab,
}: {
  doc: DocumentData;
  tab: 'contents' | 'bookmarks';
  goTo: (anchor: Anchor) => void;
  remove: (id: string) => void;
  changeTab: (tab: Panel) => void;
}) {
  const { book, reading } = doc;
  const marks = reading.bookmarks || [];
  const current = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [tab]);
  return (
    <>
      <div className="current-book">
        <Cover book={recentBook(doc)} />
        <div className="book-detail">
          <strong>{book.title}</strong>
          {book.author && <span>{book.author}</span>}
          <small>{book.chapters.length} 个章节</small>
        </div>
      </div>
      <div className="segments nav-switch">
        <button aria-pressed={tab === 'contents'} onClick={() => changeTab('contents')}>
          目录
        </button>
        <button aria-pressed={tab === 'bookmarks'} onClick={() => changeTab('bookmarks')}>
          书签{marks.length ? '  ' + marks.length : ''}
        </button>
      </div>
      <nav className="chapter-list">
        {tab === 'contents' ? (
          book.chapters.map((chapter, i) => (
            <button
              ref={i === reading.chapter ? current : null}
              key={chapter.id}
              className={`chapter-row ${i === reading.chapter ? 'current' : ''}`}
              aria-current={i === reading.chapter}
              onClick={() => goTo({ chapter: i, blockId: chapter.blocks[0].id, offset: 0 })}
            >
              <span>{chapter.title}</span>
              {i === reading.chapter && <Check size={15} />}
            </button>
          ))
        ) : marks.length ? (
          [...marks]
            .reverse()
            .map((m) => (
              <BookMarkRow
                key={m.id}
                mark={m}
                chapter={book.chapters[m.anchor.chapter].title}
                goTo={goTo}
                remove={remove}
              />
            ))
        ) : (
          <p className="empty-panel">点击书页右上角的书签，或按 ⌘D 记下当前位置。</p>
        )}
      </nav>
    </>
  );
}

function BookMarkRow({
  mark,
  chapter,
  goTo,
  remove,
}: {
  mark: Mark;
  chapter: string;
  goTo: (a: Anchor) => void;
  remove: (id: string) => void;
}) {
  return (
    <div className="bookmark-row">
      <button className="search-result" onClick={() => goTo(mark.anchor)}>
        <small>
          <Bookmark size={12} fill="currentColor" />
          {chapter}
        </small>
        <p>{mark.text}</p>
      </button>
      <button aria-label="移除书签" title="移除书签" onClick={() => remove(mark.id)}>
        <X size={15} />
      </button>
    </div>
  );
}

type Hit = ReturnType<typeof searchBook>['results'][number];
export function BookSearch({
  doc,
  query,
  onQuery,
  jump,
}: {
  doc: DocumentData;
  query: string;
  onQuery: (query: string) => void;
  jump: (result: Hit) => void;
}) {
  const needle = useDeferredValue(query.trim());
  const { results, more } = useMemo(() => searchBook(doc.book, needle), [doc.book, needle]);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="search-field">
        <Search size={16} />
        <input
          ref={field}
          id="book-search"
          aria-label="搜索正文"
          autoFocus
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && results.length && needle === query.trim()) jump(results[0]);
            if (e.key === 'ArrowDown' && results.length) {
              e.preventDefault();
              document.querySelector<HTMLButtonElement>('.search-result')?.focus();
            }
          }}
          placeholder="搜索这本书"
        />
        {query && (
          <button
            aria-label="清空搜索"
            onClick={() => {
              onQuery('');
              field.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {needle ? (
        <p className="result-count" role="status">
          {results.length ? (more ? '显示前 60 处结果' : `${results.length} 处结果`) : '没有找到相关内容'}
        </p>
      ) : null}
      {results.map((r, i) => (
        <button className="search-result" key={i} onClick={() => jump(r)}>
          <small>{r.title}</small>
          <p>
            {r.text.split(needle).map((part, index) => (
              <span key={index}>
                {index > 0 && <mark>{needle}</mark>}
                {part}
              </span>
            ))}
          </p>
        </button>
      ))}
    </>
  );
}

// Highlight without changing the editable DOM, which would shift its text offsets.
export function highlightPassage(hit: Anchor, end: number) {
  if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;
  const flow = document.querySelector('.book-flow');
  if (!flow) return;
  const spans: Range[] = [];
  for (const part of flow.querySelectorAll<HTMLElement>(`.reading-part[data-block="${CSS.escape(hit.blockId)}"]`)) {
    let at = Number(part.dataset.start);
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode as Text;
      if (!t.parentElement?.closest('.book-run')) continue;
      if (at < end && at + t.length > hit.offset && !t.parentElement.closest('.faded-text,.image-marker')) {
        const range = new Range();
        range.setStart(t, Math.max(0, hit.offset - at));
        range.setEnd(t, Math.min(t.length, end - at));
        spans.push(range);
      }
      at += t.length;
    }
  }
  const highlight = new Highlight(...spans);
  CSS.highlights.set('passage', highlight);
  setTimeout(() => {
    if (CSS.highlights.get('passage') === highlight) CSS.highlights.delete('passage');
  }, 4200);
}

export function HistoryPanel({
  doc,
  toggle,
  jump,
}: {
  doc: DocumentData;
  toggle: (edit: Edit) => void;
  jump: (anchor: Anchor) => void;
}) {
  if (!doc.history.length) return <p className="empty-panel">删减、分段和写下的想法会保存在这里。</p>;
  return (
    <>
      {[...doc.history].reverse().map((edit) => (
        <div key={edit.id} className={`history-row ${edit.active ? '' : 'restored'}`}>
          <div>
            <strong>{edit.label}</strong>
            <time>
              {new Date(edit.time).toLocaleString('zh-CN', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </div>
          <p>{edit.text}</p>
          <div>
            <button onClick={() => toggle(edit)}>
              {edit.active
                ? edit.type === 'delete'
                  ? edit.label === '删去想法'
                    ? '恢复文字'
                    : '恢复原文'
                  : '撤销这次修改'
                : '重新应用'}
            </button>
            {edit.blockId && (
              <button
                onClick={() =>
                  jump({
                    blockId: edit.blockId!,
                    chapter: edit.chapter,
                    offset: 0,
                    ...(edit.type === 'insert' ? { source: edit.id, sourceOffset: 0 } : {}),
                  })
                }
              >
                回到原文
                <ChevronRight size={13} />
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}

export function SettingsMenu({
  settings: s,
  update,
  resize,
}: {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  resize: (n: number) => void;
}) {
  return (
    <section className="settings-popover" role="dialog" aria-modal="true" aria-label="排版设置">
      <div className="font-size-control">
        <button aria-label="减小字号" title="减小字号 · ⌘−" disabled={s.fontSize <= 15} onClick={() => resize(-1)}>
          <Minus size={12} />A
        </button>
        <button className="size-reset" title="还原字号 · ⌘0" onClick={() => resize(0)}>
          {s.fontSize}
        </button>
        <button aria-label="增大字号" title="增大字号 · ⌘+" disabled={s.fontSize >= 32} onClick={() => resize(1)}>
          A<Plus size={13} />
        </button>
      </div>
      <div className="setting-row">
        <span>字体</span>
        <div className="segments font-switch">
          <button aria-pressed={s.font === 'serif'} onClick={() => update({ font: 'serif' })}>
            宋体
          </button>
          <button aria-pressed={s.font === 'sans'} onClick={() => update({ font: 'sans' })}>
            黑体
          </button>
        </div>
      </div>
      <div className="setting-row">
        <span>行距</span>
        <div className="segments">
          {(
            [
              ['compact', '紧凑'],
              ['regular', '标准'],
              ['relaxed', '宽松'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={(s.spacing || 'regular') === value}
              onClick={() => update({ spacing: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="setting-row column-switch">
        <span>页面</span>
        <div className="segments">
          <button aria-pressed={s.columns === 'single'} onClick={() => update({ columns: 'single' })}>
            单页
          </button>
          <button aria-pressed={s.columns !== 'single'} onClick={() => update({ columns: 'double' })}>
            双页
          </button>
        </div>
      </div>
      <div className="paper-switch" role="group" aria-label="阅读配色">
        {readingThemes.map((t) => (
          <button
            key={t.id}
            data-color={t.id}
            aria-label={`${t.label}纸张`}
            aria-pressed={s.paper === t.id}
            style={{ background: t.paper, color: t.ink }}
            onClick={() => update({ paper: t.id })}
          >
            <span>Aa</span>
            <small>{t.label}</small>
          </button>
        ))}
      </div>
      <div className="format-setting">
        <div>
          <strong>自动舒展段落</strong>
          <span>按语句停顿拆开长段落，保留原文</span>
        </div>
        <button
          role="switch"
          aria-checked={s.layout === 'comfortable'}
          aria-label="自动舒展段落"
          className="native-switch"
          onClick={() => update({ layout: s.layout === 'comfortable' ? 'original' : 'comfortable' })}
        >
          <span />
        </button>
      </div>
    </section>
  );
}

export function MoreMenu({
  saveState,
  pick,
  recover,
  backup,
  exportBook,
  open,
}: {
  saveState: string;
  pick: () => void;
  recover: () => void;
  backup: () => void;
  exportBook: () => void;
  open: (panel: Panel) => void;
}) {
  return (
    <section className="more-popover" role="dialog" aria-modal="true" aria-label="更多操作">
      <button onClick={pick}>
        <FolderOpen size={16} />
        打开电子书<kbd>⌘O</kbd>
      </button>
      <button onClick={() => open('library')}>
        <LibraryBig size={16} />
        最近阅读<kbd>⇧⌘O</kbd>
      </button>
      <hr />
      <button onClick={backup}>
        <Download size={16} />
        保存阅读副本<kbd>⌘S</kbd>
      </button>
      <button onClick={recover}>
        <FileUp size={16} />
        恢复阅读副本
      </button>
      <button onClick={exportBook}>
        <BookOpen size={16} />
        导出编辑后的 EPUB
      </button>
      <hr />
      <button onClick={() => open('help')}>
        <CircleHelp size={16} />
        使用方法
      </button>
      <small>{saveState === '已保存' ? '已保存在本机' : saveState}</small>
    </section>
  );
}

export function Help() {
  return (
    <div className="reading-help">
      <dl>
        <dt>打开和换书</dt>
        <dd>把 EPUB 拖进窗口，或按 ⌘O 打开。用 ⇧⌘O 从最近阅读切换到另一本书。</dd>
        <dt>阅读场景</dt>
        <dd>
          点右上角「场景」换地方、调光线或改成纯净书页。右下角可以开声音、俯视书桌或拉近书页。
          点咖啡杯抬头，拖动环顾，滚动拉近，按 Esc 回到原文。关闭「环境动态」可以跳过开书和翻页动画。
        </dd>
        <dt>翻页与定位</dt>
        <dd>
          点书页两侧、在触控板上横滑，或用方向键翻页。空格向后读，⇧ 空格往前翻。拖动下方进度条可跳页。按 ⌘F 搜索，按
          ⌘D 添加书签，从目录查看。
        </dd>
        <dt>排版</dt>
        <dd>在 Aa 中调整字号、行距、纸色和段落。窄窗自动单页。⌘＋、⌘－ 调整字号，⌘0 还原。</dd>
        <dt>在书里写</dt>
        <dd>
          点击正文就能输入，按回车分段。选中后可以写想法或删去文字。原文变浅并保留位置，选中删痕即可恢复。⌘Z
          撤销，Esc 退出光标。
        </dd>
        <dt>摘到画布</dt>
        <dd>
          选中文字后按 ⌘E
          摘录，留在当前书页。点「放到画布」可直接过去整理，也可以按住选区向左拖。双击摘录编辑，选中后点「回到原文」找出处。点右边的书页回到上次阅读的位置。
        </dd>
        <dt>保存与恢复</dt>
        <dd>
          书籍、书签、修改和画布自动保存在本机。按 ⌘S 备份，从「更多」恢复。导出的 EPUB 只包含整理后的正文与插图。
        </dd>
      </dl>
    </div>
  );
}
