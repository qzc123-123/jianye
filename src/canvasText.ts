import { FONT_FAMILY, newElementWith, restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types';

export const hand = FONT_FAMILY.Excalifont;
export const clean = FONT_FAMILY.Helvetica;

// Measure only the affected text with the same wrapping and metrics as the
// native editor. Keep the original string for future width changes and edits.
export function layoutText(
  element: ExcalidrawTextElement,
  fontFamily: number,
  fontSize: number,
  maxWidth?: number,
) {
  if (element.containerId) return element;
  const text = element.originalText ?? element.text;
  const width = maxWidth ?? element.width;
  const autoResize = maxWidth === undefined && element.autoResize;
  const [measured] = restoreElements(
    [
      {
        ...element,
        fontFamily,
        fontSize,
        text,
        width,
        autoResize,
        lineHeight: (fontFamily === hand ? 1.35 : 1.4) as ExcalidrawTextElement['lineHeight'],
        boundElements: null,
        frameId: null,
      },
    ],
    null,
    { repairBindings: true, refreshDimensions: true },
  );
  if (measured?.type !== 'text') return element;
  return newElementWith(element, {
    fontFamily,
    fontSize,
    autoResize,
    text: measured.text,
    width: measured.width,
    height: measured.height,
    lineHeight: measured.lineHeight,
  });
}
