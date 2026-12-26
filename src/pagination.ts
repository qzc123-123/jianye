import type { Book, Chapter, Settings } from './model';
import { paragraphParts } from './model';

export type BookPagination = { offsets: number[]; total: number; columns: number };
const cache = new WeakMap<Chapter, { key: string; count: number }>();
const versions = new WeakMap<Chapter, number>();
let revision = 0;

// Edits mutate runs in place. Invalidate the touched chapter, including when
// history changes a chapter other than the one currently on screen.
export function invalidateChapter(chapter: Chapter) {
  cache.delete(chapter);
  versions.set(chapter, ++revision);
}
export const paginationRevision = () => revision;
export const chapterRevision = (chapter: Chapter) => versions.get(chapter) ?? 0;

export function locatePage(map: BookPagination, page: number) {
  const offset = Math.max(0, Math.min(map.total - 1, Math.floor(page) - 1));
  let lo = 0, hi = map.offsets.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (map.offsets[mid] <= offset) lo = mid;
    else hi = mid;
  }
  return { chapter: lo, spread: Math.floor((offset - map.offsets[lo]) / map.columns) };
}

/** Reading and measurement must agree even when a narrow window forces one page. */
export function pageMetrics(flow: HTMLElement, win: HTMLElement) {
  const style = getComputedStyle(flow);
  // clientWidth rounds fractional CSS sizes. Even a third of a pixel per
  // spread can clip an entire character near the end of a long chapter.
  const { width, height } = win.getBoundingClientRect();
  const pages = style.columnCount === '1' ? 1 : 2;
  const gap = parseFloat(style.columnGap) || 0;
  return { width, height, pages, gap, stride: (width + gap) / pages };
}

function renderChapter(article: HTMLElement, chapter: Chapter, settings: Settings, imageURL: (path?: string) => string) {
  chapter.blocks.forEach((b, bi) => {
    if (b.type === 'image') {
      const figure = document.createElement('figure');
      figure.className = 'book-figure';
      const img = new Image();
      img.alt = b.alt || '';
      img.src = imageURL(b.src);
      figure.append(img);
      if (b.alt && b.alt.length < 80) {
        const caption = document.createElement('figcaption');
        caption.textContent = b.alt;
        figure.append(caption);
      }
      article.append(figure);
      return;
    }
    const parts = paragraphParts(b, settings.layout === 'comfortable');
    parts.forEach((part, i) => {
      const tag = b.type === 'h1' || b.type === 'h2' && bi === 0 ? 'h1' : b.type === 'h2' ? 'h2' : b.type === 'quote' ? 'blockquote' : 'p';
      const node = document.createElement(tag);
      if (b.type === 'li') node.classList.add('list-paragraph');
      if (bi === 1 && b.type === 'h2') node.classList.add('chapter-subtitle');
      for (const r of part.runs) {
        const span = document.createElement('span');
        span.className = 'book-run';
        if (r.kind === 'break') span.classList.add('manual-delimiter');
        if (r.kind === 'image') {
          const marker = document.createElement('span');
          marker.className = 'image-marker';
          marker.textContent = '\ufffc';
          const img = new Image();
          img.className = 'inline-formula';
          img.alt = r.alt || '';
          img.src = imageURL(r.src);
          span.append(marker, img);
        } else span.textContent = r.text;
        node.append(span);
      }
      if (i === parts.length - 1 && b.notes?.length) {
        const note = document.createElement('button');
        note.className = 'note-marker';
        note.textContent = '注';
        node.append(note);
      }
      article.append(node);
    });
  });
}

/** Measure using the same columns and typography, without changing the visible book. */
export async function paginateBook(
  book: Book, settings: Settings, flow: HTMLElement, win: HTMLElement,
  imageURL: (path?: string) => string, cancelled: () => boolean,
): Promise<BookPagination | null> {
  await document.fonts.ready;
  if (cancelled()) return null;
  const { width, height, pages, gap, stride } = pageMetrics(flow, win);
  if (!width || !height || !stride) return null;
  const style = getComputedStyle(flow);
  const key = [width, height, settings.fontSize, settings.font, settings.layout, settings.spacing, style.lineHeight,
    style.letterSpacing, gap, pages, innerHeight].join('|');
  const host = document.createElement('div');
  host.className = 'book-pagination-measure';
  host.dataset.columns = pages === 1 ? 'single' : 'double';
  Object.assign(host.style, {
    position: 'fixed', left: '-100000px', top: '0', width: `${width}px`, height: `${height}px`,
    visibility: 'hidden', pointerEvents: 'none', overflow: 'hidden', contain: 'strict',
  });
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  (flow.closest('.application') || document.body).append(host);
  const offsets: number[] = [];
  let total = 0, sliceStart = performance.now();
  try {
    for (const chapter of book.chapters) {
      if (cancelled()) return null;
      offsets.push(total);
      const entry = cache.get(chapter);
      let count = entry?.key === key ? entry.count : 0;
      if (!count) {
        const version = chapterRevision(chapter);
        const article = document.createElement('article');
        article.className = `page-text-snapshot font-${settings.font}`;
        Object.assign(article.style, {
          width: `${width}px`, height: `${height}px`, fontSize: `${settings.fontSize}px`,
          columnCount: String(pages), columnGap: `${gap}px`,
        });
        renderChapter(article, chapter, settings, imageURL);
        host.replaceChildren(article);
        const images = [...article.querySelectorAll('img')];
        if (images.length) await Promise.all(images.map(img => img.decode().catch(() => {})));
        if (cancelled() || version !== chapterRevision(chapter)) return null;
        count = Math.max(pages, Math.round((article.scrollWidth + gap) / stride));
        cache.set(chapter, { key, count });
        // Batch short chapters, but leave time for input and painting on long books.
        if (performance.now() - sliceStart >= 7) {
          await new Promise(resolve => setTimeout(resolve, 0));
          sliceStart = performance.now();
        }
      }
      total += Math.ceil(count / pages) * pages;
    }
    return { offsets, total, columns: pages };
  } finally {
    host.remove();
  }
}
