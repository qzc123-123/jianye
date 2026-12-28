import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  ChevronDown,
  Ellipsis,
  FilePlus2,
  History,
  Info,
  LibraryBig,
  List,
  Loader2,
  PanelsTopLeft,
  Images,
  SquareMousePointer,
  Volume2,
  VolumeX,
  Scan,
  Minimize,
  Search,
  X,
} from 'lucide-react';
import type { CanvasHandle, ExcerptFragment } from './Canvas';
import { Reader, releaseBookImages, type ReaderHandle } from './Reader';
import { importEPUB, exportEPUB } from './lib/epub.js';
import { lastDocument, readDocument, recoverDocument, writeDocument, writeReading } from './storage';
import { activeRuns, findBlock, initialDocument, makeId, makeAnchor, textOf, toggleEdit } from './model';
import { validateDocument } from './documentValidation';
import { invalidateChapter } from './pagination';
import type { Anchor, Book, DocumentData, Drawing, Edit, Reading, SelectionInfo, Settings } from './model';
import { themeVariables, themeFor } from './themes';
import {
  Help,
  BookSearch,
  Navigation,
  HistoryPanel,
  MoreMenu,
  SettingsMenu,
  panelNames,
  highlightPassage,
  type Panel,
} from './Panels';
import { Welcome, Library } from './Library';
import { RoomView, ScenicPause, SceneMenu, roomStyle, useReadingScene } from './Scene';
import { useAmbience } from './ambience';
import { Progress } from './Progress';
import { useDocumentSave } from './useDocumentSave';

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const native = new URLSearchParams(location.search).has('native');
const personal = import.meta.env.DEV || import.meta.env.VITE_JIANYE_PERSONAL === 'true';
const loadCanvas = () => import('./Canvas');
type PendingQuote = { args: Parameters<CanvasHandle['addExcerpt']>; resolve: () => void };

export function App() {
  const [doc, setDoc] = useState<DocumentData | null>(null),
    docRef = useRef<DocumentData | null>(null);
  const [revision, setRevision] = useState(0),
    [loading, setLoading] = useState('正在打开简页'),
    [error, setError] = useState('');
  const [documentEpoch, setDocumentEpoch] = useState(0),
    documentEpochRef = useRef(0);
  const [panel, setPanel] = useState<Panel | null>(null),
    [popover, setPopover] = useState<'settings' | 'more' | 'scene' | null>(null),
    [notes, setNotes] = useState<string[]>([]),
    [query, setQuery] = useState('');
  const [pages, setPages] = useState({ first: 1, total: 0 }),
    [toast, setToast] = useState('');
  const [dragPreview, setDragPreview] = useState(false),
    [chromeVisible, setChromeVisible] = useState(true);
  const [fileDrag, setFileDrag] = useState(false);
  const [returnTo, setReturnTo] = useState<Anchor | null>(null);
  const [currentMark, setCurrentMark] = useState<string>();
  const redoStack = useRef<Edit[]>([]);
  const readerRef = useRef<ReaderHandle>(null),
    canvasRef = useRef<CanvasHandle>(null),
    inputRef = useRef<HTMLInputElement>(null),
    backupRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const startup = useRef(Promise.resolve()),
    opening = useRef(false);
  const [canvasModule, setCanvasModule] = useState<Awaited<ReturnType<typeof loadCanvas>>>();
  const [mountCanvas, setMountCanvas] = useState(false);
  const preparingCanvas = useRef(false);
  const pendingQuotes = useRef<PendingQuote[]>([]);
  const quotesDone = useRef(Promise.resolve());
  const notify = useCallback((message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2900);
  }, []);
  const commit = useCallback(() => readerRef.current?.commitDraft(), []);
  const { saveState, save, flush: saveNow, resetSave, persist } = useDocumentSave(docRef, commit, notify);
  const flush = useCallback(async () => {
    if (pendingQuotes.current.length) await quotesDone.current;
    await saveNow();
  }, [saveNow]);
  const prepareCanvas = useCallback(() => {
    if (preparingCanvas.current) return;
    preparingCanvas.current = true;
    loadCanvas()
      .then(setCanvasModule)
      .catch(() => {
        preparingCanvas.current = false;
        for (const task of pendingQuotes.current.splice(0)) task.resolve();
        notify('画布未能打开，请返回书页重试。');
      });
  }, [notify]);
  const canvasReady = useCallback(() => {
    if (documentEpoch !== documentEpochRef.current) return;
    for (const task of pendingQuotes.current.splice(0)) {
      try {
        canvasRef.current!.addExcerpt(...task.args);
      } finally {
        task.resolve();
      }
    }
  }, [documentEpoch]);
  const isCanvas = doc?.reading.mode === 'canvas' || dragPreview;
  const [room, setRoom] = useReadingScene(personal);
  const scene = room.scene;
  const sound = useAmbience(scene, room.volume, !!doc && !isCanvas && !loading, notify);
  function chooseRoom(patch: Partial<typeof room>) {
    if (
      (patch.scene && patch.scene !== scene && (patch.scene === 'plain' || scene === 'plain')) ||
      'near' in patch
    ) {
      // Keep the same location across a sequence of view changes. Replacing
      // it with the first glyph after every reflow creeps backwards by a page.
      const anchor = docRef.current?.reading.anchor;
      if (anchor && readerRef.current?.isVisible(anchor)) commit();
      else updateSettings({});
    }
    setRoom(patch);
  }
  useLayoutEffect(() => {
    if (isCanvas || mountCanvas) {
      prepareCanvas();
      setMountCanvas(true);
    }
  }, [isCanvas, mountCanvas, prepareCanvas]);
  const close = useCallback(() => {
    setPanel(null);
    setPopover(null);
  }, []);
  const show = useCallback((next: Panel) => {
    setPanel(next);
    setPopover(null);
  }, []);
  const toggle = (next: Panel) => {
    if (panel === next) close();
    else show(next);
  };
  const menu = (next: 'settings' | 'more' | 'scene') => {
    setPanel(null);
    setPopover(popover === next ? null : next);
  };
  const pick = () => {
    close();
    inputRef.current?.click();
  };
  const recover = () => {
    close();
    backupRef.current?.click();
  };
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  const updateReading = useCallback(
    (patch: Partial<Reading>) => {
      const current = docRef.current;
      if (!current) return;
      current.reading = { ...current.reading, ...patch };
      if ('chapter' in patch || 'mode' in patch) refresh();
      save();
    },
    [save, refresh],
  );
  const changeMode = useCallback(
    (mode: 'book' | 'canvas') => {
      const current = docRef.current;
      if (!current) return;
      commit();
      if (current.reading.mode === 'book')
        current.reading.anchor = readerRef.current?.getAnchor() || current.reading.anchor;
      readerRef.current?.clearSelection();
      close();
      updateReading({ mode });
      if (mode === 'canvas') requestAnimationFrame(() => canvasRef.current?.refresh());
    },
    [close, commit, updateReading],
  );
  const rememberPlace = useCallback(() => {
    const current = docRef.current;
    if (current)
      setReturnTo(
        current.reading.mode === 'book'
          ? readerRef.current?.getAnchor() || current.reading.anchor
          : current.reading.anchor,
      );
  }, []);
  const goTo = useCallback(
    (anchor: Anchor, remember = true) => {
      const current = docRef.current;
      if (!current || !current.book.chapters[anchor.chapter]?.blocks.some((b) => b.id === anchor.blockId)) return;
      if (remember) rememberPlace();
      const stable = anchor.source
        ? anchor
        : makeAnchor(current.book, anchor.chapter, anchor.blockId, anchor.offset);
      commit();
      readerRef.current?.clearSelection();
      close();
      updateReading({ chapter: stable.chapter, spread: 0, anchor: stable, mode: 'book' });
      setChromeVisible(true);
    },
    [close, commit, rememberPlace, updateReading],
  );
  const onPages = useCallback((first: number, total: number) => setPages({ first, total }), []);
  const jumpPage = (page: number) => {
    if (page === pages.first || page < 1 || page > pages.total) return;
    rememberPlace();
    commit();
    readerRef.current?.goToPage(page);
  };
  const changed = useCallback(
    (edit: Edit) => {
      invalidateChapter(docRef.current!.book.chapters[edit.chapter]);
      refresh();
      save(true);
    },
    [save, refresh],
  );
  const onEdit = useCallback(
    (edit: Edit) => {
      const history = docRef.current!.history,
        index = history.findIndex((e) => e.id === edit.id);
      if (index < 0) history.push(edit);
      else history[index] = edit;
      redoStack.current = [];
      changed(edit);
    },
    [changed],
  );
  const onCurrentDrawing = useCallback(
    (drawing: Drawing, contentChanged: boolean) => {
      if (documentEpoch === documentEpochRef.current && docRef.current) {
        docRef.current.drawing = drawing;
        save(contentChanged);
      }
    },
    [documentEpoch, save],
  );
  const excerpt = useCallback(
    async (selection: SelectionInfo, point?: { x: number; y: number }, stay = false) => {
      const current = docRef.current;
      if (!current) return;
      const start = selection.ranges[0],
        source = {
          ...makeAnchor(current.book, current.reading.chapter, start.blockId, start.start),
          title: current.book.chapters[current.reading.chapter].title,
        };
      const kinds: string[] = [],
        fragments: ExcerptFragment[] = [],
        theme = themeFor(current.settings.paper);
      let lastBlock: string | undefined;
      for (const p of selection.ranges) {
        let offset = 0;
        for (const r of activeRuns(findBlock(current.book, p.blockId)!)) {
          const start = offset;
          offset += r.text.length;
          if (offset <= p.start || start >= p.end) continue;
          const from = Math.max(start, p.start),
            text = r.text.slice(from - start, Math.min(offset, p.end) - start);
          const kind = r.deletedBy.length ? 'faded' : r.kind === 'thought' ? 'thought' : 'original';
          if (text.trim()) kinds.push(kind);
          const color = r.deletedBy.length
              ? theme.faded
              : r.color || (r.kind === 'thought' ? theme.accent : theme.ink),
            preserveColor = !r.deletedBy.length && (!!r.color || r.kind === 'thought');
          const previous = fragments.at(-1);
          if (previous?.color === color && previous.preserveColor === preserveColor && previous.role === kind)
            previous.text += (lastBlock !== p.blockId ? '\n' : '') + text;
          else
            fragments.push({
              text,
              color,
              preserveColor,
              role: kind,
              source: {
                ...makeAnchor(current.book, current.reading.chapter, p.blockId, from),
                title: source.title,
              },
            });
          lastBlock = p.blockId;
        }
      }
      const role =
        kinds.length && kinds.every((k) => k === 'thought')
          ? 'thought'
          : kinds.length && kinds.every((k) => k === 'faded')
            ? 'faded'
            : 'original';
      if (fragments.length) {
        fragments[0].text = fragments[0].text.trimStart();
        fragments[fragments.length - 1].text = fragments.at(-1)!.text.trimEnd();
      }
      if (stay) setMountCanvas(true);
      else changeMode('canvas');
      const args: Parameters<CanvasHandle['addExcerpt']> = [
        selection.text.trim(),
        source,
        point,
        role,
        fragments.filter((p) => p.text.length),
      ];
      if (canvasRef.current?.getAPI()) canvasRef.current.addExcerpt(...args);
      else {
        const item = { args, resolve: () => {} };
        const next = new Promise<void>((resolve) => {
          item.resolve = resolve;
        });
        pendingQuotes.current.push(item);
        quotesDone.current = next;
        await next;
      }
      if (stay && canvasRef.current?.getAPI() && docRef.current === current) notify('已摘到画布');
    },
    [changeMode, notify],
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      const current = docRef.current;
      if (!current || current.reading.mode !== 'book') return;
      commit();
      current.reading.anchor = readerRef.current?.getAnchor() || current.reading.anchor;
      current.settings = { ...current.settings, ...patch };
      refresh();
      save();
    },
    [commit, refresh, save],
  );
  const resize = useCallback(
    (step: number) => {
      const current = docRef.current;
      if (!current) return;
      updateSettings({ fontSize: step ? Math.min(32, Math.max(15, current.settings.fontSize + step)) : 20 });
    },
    [updateSettings],
  );
  useLayoutEffect(() => {
    const visible = doc?.reading.bookmarks?.find((m) => readerRef.current?.isVisible(m.anchor));
    setCurrentMark(visible?.id);
  }, [doc, pages, revision]);
  const removeMark = useCallback(
    (id: string) => {
      const current = docRef.current;
      if (!current) return;
      updateReading({ bookmarks: current.reading.bookmarks?.filter((m) => m.id !== id) });
      refresh();
    },
    [updateReading, refresh],
  );
  const bookmark = useCallback(() => {
    const current = docRef.current;
    if (!current || current.reading.mode !== 'book') return;
    if (currentMark) {
      removeMark(currentMark);
      notify('已移除书签');
      return;
    }
    commit();
    const anchor = readerRef.current?.getAnchor();
    if (!anchor) return;
    const block = findBlock(current.book, anchor.blockId);
    const text =
      (block &&
        textOf(block)
          .slice(anchor.offset, anchor.offset + 62)
          .trim()) ||
      current.book.chapters[anchor.chapter].title;
    updateReading({ bookmarks: [...(current.reading.bookmarks || []), { anchor, text, id: makeId() }] });
    refresh();
    notify('已添加书签，可在目录中查看');
  }, [commit, currentMark, notify, refresh, removeMark, updateReading]);
  useEffect(() => {
    const book = doc?.book;
    return () => {
      if (book) releaseBookImages(book);
    };
  }, [doc?.book]);
  useEffect(() => {
    document.title = doc?.book.title ? `${doc.book.title} · 简页` : '简页';
  }, [doc?.book.title]);
  useEffect(() => {
    const paper = doc?.settings.paper || 'white';
    window.webkit?.messageHandlers?.appearance?.postMessage({
      dark: paper === 'dark',
      background: themeFor(paper).paper,
      mode: doc?.reading.mode || 'welcome',
    });
  }, [doc?.settings.paper, doc?.reading.mode]);
  useEffect(() => {
    const history = (e: Event) => {
      const current = docRef.current;
      if (!current || current.reading.mode !== 'book') return;
      const redo = (e as CustomEvent).detail?.redo;
      const edit = redo ? redoStack.current.pop() : [...current.history].reverse().find((e) => e.active);
      if (edit) {
        toggleEdit(current.book, edit, !!redo);
        if (!redo) redoStack.current.push(edit);
        changed(edit);
      }
    };
    document.addEventListener('jianye-history', history);
    return () => document.removeEventListener('jianye-history', history);
  }, [changed]);
  useEffect(() => {
    if (!doc) return;
    setChromeVisible(true);
    let timer = setTimeout(() => setChromeVisible(false), 3800);
    const move = (e: PointerEvent) => {
      clearTimeout(timer);
      if (e.clientY < 64 || e.clientY > innerHeight - 48) setChromeVisible(true);
      else {
        const focused = document.activeElement;
        if (
          e.pointerType === 'mouse' &&
          focused instanceof HTMLButtonElement &&
          focused.closest('.window-toolbar,.room-tools,.canvas-tab')
        )
          focused.blur();
        timer = setTimeout(() => setChromeVisible(false), 1800);
      }
    };
    const tap = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !(e.target as Element).closest('.reader-view')) return;
      clearTimeout(timer);
      setChromeVisible(true);
      timer = setTimeout(() => setChromeVisible(false), 2600);
    };
    document.addEventListener('pointerdown', tap);
    document.addEventListener('pointermove', move);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', tap);
      document.removeEventListener('pointermove', move);
    };
  }, [doc, returnTo]);
  useEffect(() => {
    let mounted = true;
    startup.current = (async () => {
      try {
        let saved: DocumentData | undefined;
        try {
          saved = await lastDocument();
        } catch {}
        if (saved) {
          const recovered = recoverDocument(saved);
          if (recovered !== saved) {
            validateDocument(recovered);
            saved = recovered;
            try {
              await writeDocument(saved);
            } catch {
              save(true);
              notify('本机保存尚未完成，请用 ⌘S 保存阅读副本。');
            }
          }
          validateDocument(saved);
          if (personal && saved.book.formatRevision !== 2 && saved.book.title === '世界的逻辑') {
            try {
              const response = await fetch('/books/world-logic.epub');
              const source = (await importEPUB(new File([await response.blob()], '世界的逻辑.epub'))) as Book;
              if (source.id === saved.book.id) {
                if (saved.history.length === 0) saved.book = source;
                else {
                  const types = new Map(source.chapters.flatMap((c) => c.blocks).map((b) => [b.id, b.type]));
                  for (const c of saved.book.chapters)
                    for (const b of c.blocks) if (types.has(b.id)) b.type = types.get(b.id)!;
                  saved.book.formatRevision = 2;
                }
                await writeDocument(saved);
              }
            } catch {}
          }
          if (mounted) {
            docRef.current = saved;
            setDoc(saved);
            setLoading('');
          }
          return;
        }
        if (!personal) {
          if (mounted) setLoading('');
          return;
        }
        const response = await fetch('/books/world-logic.epub');
        if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) {
          if (mounted) setLoading('');
          return;
        }
        const file = new File([await response.blob()], '世界的逻辑.epub', { type: 'application/epub+zip' });
        const book = (await importEPUB(file, (text: string) => mounted && setLoading(text))) as Book;
        const data = validateDocument(recoverDocument(initialDocument(book)));
        try {
          await writeDocument(data);
        } catch {
          save(true);
          notify('本机存储暂不可用。可以继续阅读，请用 ⌘S 保存阅读副本。');
        }
        if (mounted) {
          docRef.current = data;
          setDoc(data);
          setLoading('');
        }
      } catch (e) {
        if (mounted) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading('');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);
  useLayoutEffect(() => {
    const book = document.querySelector<HTMLElement>('.book-space'),
      canvas = document.querySelector<HTMLElement>('.drawing-space'),
      work = document.querySelector<HTMLElement>('.work-area,.reader-welcome,.load-error');
    // Keep the book interactive during a drag preview so its pointer capture
    // survives until release. Hidden workspaces never receive Tab or typing.
    if (book) book.inert = doc?.reading.mode === 'canvas' && !dragPreview;
    if (canvas) canvas.inert = doc?.reading.mode !== 'canvas' && !dragPreview;
    if (work) work.inert = !!panel || !!popover || !!loading;
  }, [doc?.reading.mode, dragPreview, panel, popover, loading, documentEpoch]);
  useLayoutEffect(() => {
    const scope = document.querySelector<HTMLElement>(
      '.navigation-panel,.settings-popover,.more-popover,.scene-menu',
    );
    if (!scope) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      [...scope.querySelectorAll<HTMLElement>('button:not(:disabled),input,[tabindex="0"]')].filter(
        (node) => node.getClientRects().length > 0,
      );
    (
      scope.querySelector<HTMLElement>(
        '.scene-option[aria-pressed=true],.navigation-panel input,.settings-popover input',
      ) ||
      focusables()[0] ||
      scope
    ).focus({ preventScroll: true });
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const nodes = focusables();
      if (!nodes.length) return;
      e.preventDefault();
      const current = nodes.indexOf(document.activeElement as HTMLElement),
        next = (current + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
      nodes[next].focus({ preventScroll: true });
    };
    document.addEventListener('keydown', trap, true);
    return () => {
      document.removeEventListener('keydown', trap, true);
      if (previous?.isConnected && !previous.closest('[inert]')) previous.focus({ preventScroll: true });
    };
  }, [panel, popover]);

  useEffect(() => {
    const help = () => show('help'),
      library = () => show('library');
    const search = () => {
      if (!docRef.current) return;
      show('search');
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#book-search')?.select());
    };
    const quickClip = () => {
      if (panel || popover || docRef.current?.reading.mode !== 'book') return;
      if (!readerRef.current?.clipSelection()) notify('请先选中想摘录的文字');
    };
    const font = (e: Event) => resize((e as CustomEvent<number>).detail);
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || loading || document.querySelector('.room-rest[open]')) return;
      const target = e.target as HTMLElement;
      const editable = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      const current = docRef.current,
        key = e.key.toLowerCase();
      if (e.key === 'Escape' && (panel || popover)) {
        e.preventDefault();
        close();
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (key === 'o') {
          e.preventDefault();
          if (e.shiftKey) library();
          else pick();
          return;
        }
        if (!current) return;
        if (key === 's') {
          e.preventDefault();
          void backup();
          return;
        }
        if (key === 'f') {
          e.preventDefault();
          search();
          return;
        }
        if (current.reading.mode !== 'book') return;
        if (key === 'e' && !panel && !popover) {
          e.preventDefault();
          quickClip();
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          bookmark();
          return;
        }
        if (['+', '=', '-', '0'].includes(key)) {
          e.preventDefault();
          resize(key === '0' ? 0 : key === '-' ? -1 : 1);
          return;
        }
        if (key === 'z' && !editable && !panel && !popover) {
          e.preventDefault();
          document.dispatchEvent(new CustomEvent('jianye-history', { detail: { redo: e.shiftKey } }));
        }
        return;
      }
      if (editable || !current || current.reading.mode !== 'book' || panel || popover) return;
      if (key === 'escape') readerRef.current?.clearSelection();
      const space = key === ' ' && !target.closest('button:focus-visible');
      if (space || ['arrowright', 'arrowleft', 'pageup', 'pagedown'].includes(key)) {
        e.preventDefault();
        readerRef.current?.turn((space ? e.shiftKey : key === 'arrowleft' || key === 'pageup') ? -1 : 1);
      }
      if (
        (key === 'backspace' || key === 'delete') &&
        !getSelection()?.isCollapsed &&
        document.querySelector('.book-flow')?.contains(getSelection()?.anchorNode || null)
      ) {
        e.preventDefault();
        readerRef.current?.deleteSelected();
      }
    };
    document.addEventListener('jianye-help', help);
    document.addEventListener('jianye-library', library);
    document.addEventListener('jianye-search', search);
    document.addEventListener('jianye-font', font);
    document.addEventListener('jianye-excerpt', quickClip);
    document.addEventListener('jianye-bookmark', bookmark);
    window.addEventListener('keydown', down);
    return () => {
      document.removeEventListener('jianye-help', help);
      document.removeEventListener('jianye-library', library);
      document.removeEventListener('jianye-search', search);
      document.removeEventListener('jianye-font', font);
      document.removeEventListener('jianye-excerpt', quickClip);
      document.removeEventListener('jianye-bookmark', bookmark);
      window.removeEventListener('keydown', down);
    };
  }, [panel, popover, loading, show, close, resize, bookmark, flush]);

  async function backup() {
    await flush().catch(() => {});
    const current = docRef.current;
    if (!current) return;
    download(
      new Blob([JSON.stringify({ format: 'jianye-application', version: 2, document: current })], {
        type: 'application/json',
      }),
      `${current.book.title}.jianye.json`,
    );
    close();
  }
  async function exportBook() {
    if (!doc) return;
    commit();
    close();
    setLoading('正在导出编辑后的 EPUB');
    try {
      await new Promise((r) => setTimeout(r, 25));
      download(exportEPUB(doc.book), `${doc.book.title}（编辑版）.epub`);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading('');
    }
  }

  async function openBook(load: () => Promise<{ data: DocumentData; existing?: boolean }>) {
    if (opening.current) {
      notify('正在打开书籍，请稍候再试。');
      return;
    }
    opening.current = true;
    try {
      await startup.current;
      close();
      setLoading('正在打开书籍');
      await flush();
      const { data, existing } = await load();
      const next = validateDocument(existing ? recoverDocument(data) : data);
      if (existing && data === next) await writeReading(next);
      else await writeDocument(next);
      resetSave();
      documentEpochRef.current++;
      setDocumentEpoch(documentEpochRef.current);
      docRef.current = next;
      redoStack.current = [];
      setMountCanvas(false);
      setDragPreview(false);
      setReturnTo(null);
      setQuery('');
      setError('');
      setToast('');
      setDoc(next);
      refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      opening.current = false;
      setLoading('');
      if (inputRef.current) inputRef.current.value = '';
      if (backupRef.current) backupRef.current.value = '';
    }
  }
  function reopen(id: string) {
    if (id === docRef.current?.id) {
      close();
      return;
    }
    return openBook(async () => {
      const data = await readDocument(id);
      if (!data) throw new Error('这本书已不在本机，请重新打开 EPUB。');
      return { data, existing: true };
    });
  }
  async function parseFile(file: File) {
    if (/\.json$/i.test(file.name)) {
      if (file.size > 150 * 1024 * 1024) throw new Error('阅读副本超过 150 MB，请选择较小的副本。');
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('阅读副本无法读取，请重新选择完整的 .jianye.json 文件。');
      }
      if (data?.format !== 'jianye-application' || data.version !== 2) throw new Error('请选择新版简页阅读副本。');
      return { data: data.document as DocumentData };
    }
    if (!/\.epub$/i.test(file.name))
      throw new Error('请打开可重排的文字版 EPUB，或简页阅读副本（.jianye.json）。');
    const book = (await importEPUB(file, (message: string) => setLoading(message))) as Book;
    const saved = await readDocument(book.id);
    return saved ? { data: saved, existing: true } : { data: recoverDocument(initialDocument(book)) };
  }
  function openFile(file?: File) {
    if (file) return openBook(() => parseFile(file));
  }
  function openSample() {
    return openBook(async () => {
      const response = await fetch(import.meta.env.BASE_URL + 'books/jianye-sample.epub');
      if (!response.ok || response.headers.get('Content-Type')?.includes('text/html'))
        throw new Error('暂时无法打开试读。你可以选择自己的 EPUB。');
      return parseFile(new File([await response.blob()], '简页试读.epub', { type: 'application/epub+zip' }));
    });
  }
  useEffect(() => {
    window.jianye = {
      get document() {
        return docRef.current;
      },
      get canvas() {
        if (docRef.current && !canvasRef.current) setMountCanvas(true);
        return canvasRef.current?.getAPI();
      },
      get reader() {
        return readerRef.current;
      },
      save: () => persist(),
      flush,
      goTo,
      changeMode,
      openFile,
    };
  }, [doc, persist, flush, goTo, changeMode]);

  const chapter = doc?.book.chapters[doc.reading.chapter];
  const paper = doc?.settings.paper || 'white';
  const Canvas = canvasModule?.Canvas;
  const actions = { pick, recover, sample: openSample };
  const inContents = panel === 'contents' || panel === 'bookmarks';
  return (
    <div
      className={`application ${native ? 'native-shell' : ''} ${isCanvas ? 'show-canvas' : ''} ${chromeVisible || panel || popover || isCanvas ? 'chrome-visible' : 'immersed'} ${dragPreview ? 'excerpt-in-flight' : ''}`}
      data-paper={paper}
      data-spacing={doc?.settings.spacing}
      data-columns={doc?.settings.columns}
      data-scene={doc && scene !== 'plain' ? scene : undefined}
      data-near={room.near}
      data-overhead={room.overhead && !room.near}
      data-motion={room.motion}
      data-marked={!!currentMark}
      style={{ ...themeVariables(paper), ...roomStyle(room) }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setFileDrag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDrag(false);
      }}
      onDrop={(e) => {
        setFileDrag(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          openFile(e.dataTransfer.files[0]);
        }
      }}
    >
      {doc ? (
        <>
          <header className="window-toolbar">
            <div className="toolbar-leading">
              <button
                className="library-button"
                aria-label="最近阅读"
                title="最近阅读 · ⇧⌘O"
                aria-expanded={panel === 'library'}
                onClick={() => toggle('library')}
              >
                <LibraryBig size={18} />
                <span>书架</span>
              </button>
              <i />
              <button
                aria-label="目录"
                title="目录与书签"
                aria-expanded={inContents}
                onClick={() => (inContents ? close() : show('contents'))}
              >
                <List size={19} />
              </button>
              <button
                aria-label="搜索书籍"
                title="搜索 · ⌘F"
                aria-expanded={panel === 'search'}
                onClick={() => toggle('search')}
              >
                <Search size={17} />
              </button>
            </div>
            <button
              className="document-title"
              title={chapter?.title || '打开目录'}
              onClick={() => toggle('contents')}
            >
              <strong>{doc.book.title}</strong>
              {isCanvas ? (
                <span>画布</span>
              ) : chapter?.title !== doc.book.title ? (
                <span>{chapter?.title}</span>
              ) : null}
              <ChevronDown size={12} />
            </button>
            <div className="toolbar-trailing">
              {saveState === '请保存副本' && (
                <button className="save-warning" title="保存阅读副本" onClick={backup}>
                  {saveState}
                </button>
              )}
              {!isCanvas && (
                <>
                  <button
                    className="scene-button"
                    aria-label="阅读场景"
                    title="阅读场景"
                    aria-expanded={popover === 'scene'}
                    onClick={() => menu('scene')}
                  >
                    <Images size={17} />
                    <span>场景</span>
                  </button>
                  <button
                    className="bookmark-button"
                    aria-pressed={!!currentMark}
                    aria-label={currentMark ? '移除本页书签' : '添加书签'}
                    title={(currentMark ? '移除书签' : '添加书签') + ' · ⌘D'}
                    onClick={bookmark}
                  >
                    <Bookmark size={18} fill={currentMark ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    aria-label="排版设置"
                    title="排版设置"
                    aria-expanded={popover === 'settings'}
                    onClick={() => menu('settings')}
                    className="type-button"
                  >
                    Aa
                  </button>
                </>
              )}
              <button
                aria-label="编辑记录"
                title="编辑记录"
                aria-expanded={panel === 'history'}
                onClick={() => toggle('history')}
              >
                <History size={18} />
              </button>
              <button
                aria-label="更多"
                title="更多"
                aria-expanded={popover === 'more'}
                onClick={() => menu('more')}
              >
                <Ellipsis size={20} />
              </button>
            </div>
          </header>
          <main className="work-area">
            <div className="book-space" data-book-title={doc.book.title} aria-hidden={!!isCanvas}>
              {scene !== 'plain' && (
                <RoomView
                  key={'room-' + documentEpoch}
                  room={scene}
                  near={room.near}
                  overhead={room.overhead}
                  light={room.light}
                  lit={room.lit}
                  motion={room.motion}
                  active={!isCanvas && !loading}
                  onLamp={() => chooseRoom({ lit: !room.lit })}
                />
              )}
              <Reader
                framed={scene !== 'plain'}
                key={documentEpoch}
                ref={readerRef}
                book={doc.book}
                reading={doc.reading}
                settings={doc.settings}
                revision={revision}
                onEdit={onEdit}
                onReading={updateReading}
                onPages={onPages}
                onExcerpt={excerpt}
                onSelect={prepareCanvas}
                onDragPreview={setDragPreview}
                onNotes={(values) => {
                  setNotes(values);
                  show('notes');
                }}
              />
              {scene !== 'plain' && (
                <div className="room-tools">
                  <ScenicPause />
                  <button
                    aria-label={room.overhead && !room.near ? '桌边视角' : '俯视书桌'}
                    title={room.overhead && !room.near ? '桌边视角' : '俯视书桌'}
                    aria-pressed={room.overhead && !room.near}
                    onClick={() => chooseRoom({ near: false, overhead: !room.overhead || room.near })}
                  >
                    <SquareMousePointer size={16} />
                  </button>
                  <button
                    aria-label={sound.enabled ? '关闭环境声' : '开启环境声'}
                    title={sound.enabled ? '关闭环境声' : '开启环境声'}
                    aria-pressed={sound.enabled}
                    onClick={sound.toggle}
                  >
                    {sound.enabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
                  </button>
                  <button
                    aria-label={room.near ? '退回桌边' : '近距离阅读'}
                    title={room.near ? '退回桌边' : '近距离阅读'}
                    onClick={() => chooseRoom({ near: !room.near, overhead: false })}
                  >
                    {room.near ? <Minimize size={16} /> : <Scan size={16} />}
                  </button>
                </div>
              )}
              <Progress
                first={pages.first}
                total={pages.total}
                jump={jumpPage}
                back={
                  returnTo
                    ? () => {
                        goTo(returnTo, false);
                        setReturnTo(null);
                      }
                    : undefined
                }
              />
              <button
                className="canvas-tab"
                aria-label="打开画布"
                title="画布"
                onPointerEnter={prepareCanvas}
                onClick={() => changeMode('canvas')}
              >
                <PanelsTopLeft size={17} />
                <span>画布</span>
              </button>
            </div>
            <div className="drawing-space" aria-hidden={!isCanvas}>
              {Canvas && (mountCanvas || isCanvas) ? (
                <Canvas
                  key={documentEpoch}
                  ref={canvasRef}
                  drawing={doc.drawing}
                  paper={doc.settings.paper}
                  active={!!isCanvas}
                  onChange={onCurrentDrawing}
                  onSource={goTo}
                  onReady={canvasReady}
                />
              ) : isCanvas ? (
                <Loader2 className="loading-spin canvas-loading" size={20} />
              ) : null}
              <button
                className="return-book-tab"
                aria-label="回到阅读"
                title="回到阅读"
                onClick={() => changeMode('book')}
              >
                <div className="page-edge" />
                <BookOpen size={18} />
                <span>回到阅读</span>
              </button>
            </div>
          </main>
        </>
      ) : !loading && !error ? (
        <Welcome {...actions} />
      ) : null}

      {panel && (
        <>
          <button className="panel-backdrop" aria-label="关闭侧栏" tabIndex={-1} onClick={close} />
          <aside className="navigation-panel" role="dialog" aria-modal="true" aria-label={panelNames[panel]}>
            <header>
              <h2>{inContents ? '本书' : panelNames[panel]}</h2>
              <button aria-label="关闭侧栏" onClick={close}>
                <X size={17} />
              </button>
            </header>
            <div className="panel-body" key={panel}>
              {panel === 'library' && <Library {...actions} doc={doc} reopen={reopen} />}
              {panel === 'help' && <Help />}
              {doc && inContents && (
                <Navigation doc={doc} tab={panel} goTo={goTo} remove={removeMark} changeTab={show} />
              )}
              {doc && panel === 'search' && (
                <BookSearch
                  doc={doc}
                  query={query}
                  onQuery={setQuery}
                  jump={(r) => {
                    goTo(r);
                    requestAnimationFrame(() => highlightPassage(r, r.end));
                  }}
                />
              )}
              {doc && panel === 'history' && (
                <HistoryPanel
                  doc={doc}
                  jump={goTo}
                  toggle={(edit) => {
                    doc.reading.anchor = readerRef.current?.getAnchor() || doc.reading.anchor;
                    toggleEdit(doc.book, edit, !edit.active);
                    redoStack.current = [];
                    changed(edit);
                  }}
                />
              )}
              {panel === 'notes' &&
                notes.map((note, i) => (
                  <p className="book-note" key={i}>
                    {note}
                  </p>
                ))}
            </div>
          </aside>
        </>
      )}
      {doc && popover && (
        <>
          <button className="popover-backdrop" tabIndex={-1} aria-label="关闭菜单" onClick={close} />
          {popover === 'scene' ? (
            <SceneMenu prefs={room} change={chooseRoom} close={close} sound={sound} />
          ) : popover === 'settings' ? (
            <SettingsMenu settings={doc.settings} update={updateSettings} resize={resize} />
          ) : (
            <MoreMenu
              saveState={saveState}
              pick={pick}
              recover={recover}
              backup={backup}
              exportBook={exportBook}
              open={show}
            />
          )}
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".epub,.json"
        aria-label="导入 EPUB"
        className="file-input"
        onChange={(e) => openFile(e.target.files?.[0])}
      />
      <input
        ref={backupRef}
        type="file"
        accept=".json"
        aria-label="恢复阅读副本"
        className="file-input"
        onChange={(e) => openFile(e.target.files?.[0])}
      />
      {fileDrag && (
        <div className="file-drop">
          <FilePlus2 size={34} />
          松开即可打开
        </div>
      )}
      {loading && (
        <div className={`loading-screen ${doc ? 'over-book' : ''}`} role="status" aria-live="polite">
          <span>
            <Loader2 size={17} className="loading-spin" />
            {loading}
          </span>
        </div>
      )}
      {error && (
        <div className="load-error" role="alert">
          <h1>暂时没能打开书籍</h1>
          <p>{error}</p>
          <button onClick={pick}>选择 EPUB</button>
          <button onClick={() => show('library')}>最近阅读</button>
        </div>
      )}
      {toast && (
        <div className="application-toast" role="status">
          <Info size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}
