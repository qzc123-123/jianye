/** Make an ink texture for a moving book. The resting reader stays native DOM
 * text. Only visible glyphs are sampled, even in a single very long paragraph. */
export function printSpread(plane: HTMLElement, neighbor = 0) {
  const box = plane.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  const d = Math.min(3, Math.max(2, devicePixelRatio * 1.25), 4096 / box.width);
  canvas.width = Math.round(box.width * d);
  canvas.height = Math.round(box.height * d);
  const c = canvas.getContext('2d')!;
  c.scale(d, d);
  c.fillStyle = getComputedStyle(plane).getPropertyValue('--paper').trim() || '#fff';
  c.fillRect(0, 0, box.width, box.height);
  c.textBaseline = 'middle';
  const range = document.createRange();
  const bounds = plane.querySelector<HTMLElement>('.text-window')!.getBoundingClientRect();
  const flow = plane.querySelector<HTMLElement>('.book-flow')!;
  const stride = bounds.width + (parseFloat(getComputedStyle(flow).columnGap) || 0);
  const shift = neighbor * stride;
  const viewport = new DOMRect(bounds.x + shift, bounds.y, bounds.width, bounds.height);
  const blocks = flow.children;
  const styleText = (el: HTMLElement) => {
    const s = getComputedStyle(el);
    c.font = s.fontStyle + ' ' + s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily;
    c.fillStyle = s.color;
    c.globalAlpha = Number(s.opacity);
  };
  let lo = 0,
    hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].getBoundingClientRect().right <= viewport.left) lo = mid + 1;
    else hi = mid;
  }
  c.save();
  c.translate(-shift, 0);
  c.beginPath();
  c.rect(viewport.left - box.left, viewport.top - box.top, viewport.width, viewport.height);
  c.clip();
  for (let i = lo; i < blocks.length; i++) {
    const block = blocks[i] as HTMLElement;
    const rect = block.getBoundingClientRect();
    if (rect.left >= viewport.right) break;
    if (rect.right <= viewport.left) continue;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      const el = text.parentElement!;
      if (el.closest('.image-marker') || !text.length) continue;
      const char = (n: number) => {
        range.setStart(text, n);
        range.setEnd(text, n + 1);
        // WebKit can also return the zero-width caret from the previous
        // line. Its union with the glyph shifts the last character left.
        const rects = range.getClientRects();
        for (let i = 0; i < rects.length; i++) if (rects[i].width > 0.1) return rects[i];
        return rects[0] || range.getBoundingClientRect();
      };
      let start = 0,
        end = text.length;
      if (char(0).right < viewport.left - 1)
        while (start < end) {
          const mid = (start + end) >> 1;
          if (char(mid).right < viewport.left - 1) start = mid + 1;
          else end = mid;
        }
      styleText(el);
      const s = text.data;
      for (let j = start; j < s.length; j++) {
        const r = char(j);
        if (r.x >= viewport.right) break;
        if (!r.width || r.right < viewport.left) continue;
        const glyph = String.fromCodePoint(s.codePointAt(j)!);
        if (glyph.length === 2) j++;
        if (glyph.trim()) c.fillText(glyph, r.x - box.x, r.y - box.y + r.height * 0.51);
      }
    }
    c.globalAlpha = 1;
    for (const img of block.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (img.complete && img.naturalWidth) c.drawImage(img, r.x - box.x, r.y - box.y, r.width, r.height);
    }
  }
  c.restore();
  if (!neighbor)
    for (const el of plane.querySelectorAll<HTMLElement>('.running-head span,.page-number')) {
      const r = el.getBoundingClientRect();
      styleText(el);
      c.textAlign = 'center';
      c.fillText(el.textContent || '✦', r.x - box.x + r.width / 2, r.y - box.y + r.height / 2, r.width * 0.83);
    }
  return canvas;
}
