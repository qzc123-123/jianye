import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Excalidraw,
  getCommonBounds,
  CaptureUpdateAction,
  convertToExcalidrawElements,
  newElementWith,
} from '@excalidraw/excalidraw';
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement, ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types';
import {
  ArrowUpRight,
  Hand,
  MousePointer2,
  Type,
  Pencil,
  Minus,
  Plus,
  Undo2,
  Redo2,
  BookOpen,
  Trash2,
} from 'lucide-react';
import '@excalidraw/excalidraw/index.css';
import { canvasAppState, makeId } from './model';
import { placeExcerpt, writingArea } from './excerptPlacement';
import { hand, clean, layoutText } from './canvasText';
import type { Anchor, Drawing, Settings } from './model';
import { canvasBackground, canvasColor, themeFor } from './themes';

export type ExcerptFragment = {
  text: string;
  color: string;
  source: Anchor & { title: string };
  role?: 'original' | 'thought' | 'faded';
  preserveColor?: boolean;
};
export type CanvasHandle = {
  addExcerpt: (
    text: string,
    source: Anchor & { title: string },
    point?: { x: number; y: number },
    role?: 'original' | 'thought' | 'faded',
    fragments?: ExcerptFragment[],
  ) => void;
  getAPI: () => ExcalidrawImperativeAPI | null;
  refresh: () => void;
};
type Props = {
  drawing: Drawing;
  paper: Settings['paper'];
  active: boolean;
  onChange: (drawing: Drawing, contentChanged: boolean) => void;
  onSource: (anchor: Anchor) => void;
  onReady?: () => void;
};
const tools = [
  { type: 'selection', Icon: MousePointer2, label: '选择 V' },
  { type: 'hand', Icon: Hand, label: '移动 H' },
  { type: 'text', Icon: Type, label: '文字 T' },
  { type: 'arrow', Icon: ArrowUpRight, label: '连接 A' },
  { type: 'freedraw', Icon: Pencil, label: '手写 P' },
] as const;
const uiOptions = {
  canvasActions: {
    changeViewBackgroundColor: false,
    clearCanvas: false,
    export: false,
    loadScene: false,
    saveToActiveFile: false,
    toggleTheme: false,
    saveAsImage: false,
  },
  tools: { image: false },
  welcomeScreen: false,
} as const;

function applyPaper(api: ExcalidrawImperativeAPI, paper: Settings['paper']) {
  const background = canvasBackground(paper),
    t = themeFor(paper);
  let changed = api.getAppState().viewBackgroundColor !== background;
  const elements = api.getSceneElementsIncludingDeleted().map((e) => {
    const role = e.customData?.readingColorRole,
      fixed = e.customData?.sourceColor;
    if (!fixed && !role) return e;
    const color = canvasColor(
      fixed || (role === 'thought' ? t.accent : role === 'faded' ? t.faded : t.ink),
      paper,
    );
    if (color === e.strokeColor) return e;
    changed = true;
    return newElementWith(e, { strokeColor: color });
  });
  if (changed)
    api.updateScene({
      elements,
      appState: { viewBackgroundColor: background },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
}

export const Canvas = memo(
  forwardRef<CanvasHandle, Props>(function Canvas({ drawing, paper, active, onChange, onSource, onReady }, ref) {
    const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
    const initialized = useRef(false);
    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;
    const paperRef = useRef(paper);
    paperRef.current = paper;
    const hostRef = useRef<HTMLDivElement>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onSourceRef = useRef(onSource);
    onSourceRef.current = onSource;
    const initialData = useRef({
      elements: drawing.elements,
      appState: {
        ...drawing.appState,
        viewBackgroundColor: canvasBackground(paper),
        currentItemFontFamily:
          drawing.appState.canvasTextVersion === 1 ? drawing.appState.currentItemFontFamily : hand,
        currentItemRoughness: 1,
        currentItemFontSize: drawing.appState.currentItemFontSize ?? 20,
      },
      files: drawing.files,
    });
    const pending = useRef<(() => void)[]>([]);
    const [tool, setTool] = useState('selection'),
      [zoom, setZoom] = useState(100);
    const [selection, setSelection] = useState<readonly ExcalidrawElement[]>([]);
    const [empty, setEmpty] = useState(!drawing.elements.some((e) => !e.isDeleted));
    const ui = useRef({ tool: 'selection', zoom: 100, selected: '', empty });
    const lastScene = useRef<{
      versions: Pick<ExcalidrawElement, 'id' | 'version' | 'versionNonce'>[];
      state: ReturnType<typeof canvasAppState>;
      files: BinaryFiles;
      elements: ExcalidrawElement[];
    }>();
    // A viewport move only changes appState. Keep element identities and skip
    // allocating a second scene or re-rendering toolbars on every pointer move.
    const record = useCallback(
      (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
        const previous = lastScene.current;
        const stored = canvasAppState(appState);
        let changed = !previous || previous.versions.length !== elements.length;
        let empty = true,
          signature = '';
        const selected: ExcalidrawElement[] = [];
        for (let i = 0; i < elements.length; i++) {
          const e = elements[i];
          if (!changed) {
            const prev = previous!.versions[i];
            changed = prev.id !== e.id || prev.version !== e.version || prev.versionNonce !== e.versionNonce;
          }
          if (e.isDeleted) continue;
          empty = false;
          if (appState.selectedElementIds[e.id]) {
            selected.push(e);
            signature += e.id + ':' + (e.type === 'text' ? e.fontFamily + '-' + e.fontSize : '') + ';';
          }
        }
        const last = ui.current,
          percent = Math.round(appState.zoom.value * 100);
        if (last.zoom !== percent) {
          last.zoom = percent;
          setZoom(percent);
        }
        if (last.tool !== appState.activeTool.type) {
          last.tool = appState.activeTool.type;
          setTool(last.tool);
        }
        if (last.empty !== empty) {
          last.empty = empty;
          setEmpty(empty);
        }
        if (last.selected !== signature) {
          last.selected = signature;
          setSelection(selected);
        }
        if (
          !changed &&
          previous &&
          previous.files === files &&
          Object.keys(stored).every((k) =>
            k === 'zoom' ? previous.state.zoom?.value === appState.zoom.value : previous.state[k] === stored[k],
          )
        )
          return;
        const snapshot = changed ? [...elements] : previous!.elements;
        const versions = changed
          ? elements.map(({ id, version, versionNonce }) => ({ id, version, versionNonce }))
          : previous!.versions;
        lastScene.current = { versions, state: stored, files, elements: snapshot };
        if (previous)
          onChangeRef.current(
            { elements: snapshot, appState: { ...stored, canvasTextVersion: 1 }, files },
            changed || files !== previous.files,
          );
      },
      [],
    );
    const callback = useCallback(
      (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
        const api = apiRef.current;
        if (!api || appState.isLoading) return;
        record(elements, appState, files);
        if (!initialized.current) {
          initialized.current = true;
          applyPaper(api, paperRef.current);
          for (const add of pending.current.splice(0)) add();
          onReadyRef.current?.();
        }
      },
      [record],
    );
    const ready = useCallback((api: ExcalidrawImperativeAPI) => {
      apiRef.current = api;
    }, []);
    useEffect(() => {
      if (initialized.current && apiRef.current) applyPaper(apiRef.current, paper);
    }, [paper]);
    const openLink = useCallback((element: any, event: any) => {
      const anchor = element.customData?.source;
      if (anchor) {
        event.preventDefault();
        onSourceRef.current(anchor);
      }
    }, []);
    const addExcerpt = useCallback(
      (
        text: string,
        source: Anchor & { title: string },
        point?: { x: number; y: number },
        role: 'original' | 'thought' | 'faded' = 'original',
        fragments?: ExcerptFragment[],
      ) => {
        const add = () => {
          const api = apiRef.current!;
          const s = api.getAppState();
          const z = s.zoom.value;
          const bounds = hostRef.current!.closest('.work-area')!.getBoundingClientRect();
          let x = ((point?.x ?? innerWidth * 0.3) - bounds.left) / z - s.scrollX,
            y = ((point?.y ?? innerHeight * 0.3) - bounds.top) / z - s.scrollY;
          const existing = api.getSceneElementsIncludingDeleted();
          const fontFamily = s.currentItemFontFamily,
            fontSize = s.currentItemFontSize;
          const area = writingArea(bounds.width, bounds.height);
          // Let a long selection use the room in a wide window before zooming out.
          const line = Math.max(
            22,
            Math.min(52, Math.ceil(Math.sqrt((text.length * 1.4 * area.width) / area.height))),
          );
          const width = Math.min(line * fontSize, Math.max(12 * fontSize, area.width / z));
          const pieces: ExcerptFragment[] = fragments?.length
            ? fragments
            : [
                {
                  text,
                  source,
                  color: themeFor(paperRef.current)[
                    role === 'thought' ? 'accent' : role === 'faded' ? 'faded' : 'ink'
                  ],
                  role,
                  preserveColor: role === 'thought',
                },
              ];
          const group = pieces.length > 1 ? makeId() : null;
          let nextY = y;
          let quotes = pieces
            .filter((p) => p.text.length)
            .map((piece) => {
              const base = convertToExcalidrawElements([
                {
                  type: 'text',
                  x,
                  y: nextY,
                  text: piece.text,
                  originalText: piece.text,
                  fontSize,
                  fontFamily,
                  lineHeight: (fontFamily === hand ? 1.35 : 1.4) as ExcalidrawTextElement['lineHeight'],
                  strokeColor: canvasColor(piece.color, paperRef.current),
                  roughness: 0,
                  customData: {
                    source: piece.source,
                    originalQuote: piece.text,
                    readingColorRole: piece.role || role,
                    ...(piece.preserveColor ? { sourceColor: piece.color } : {}),
                    ...(group ? { excerptGroup: group } : {}),
                  },
                },
              ])[0] as ExcalidrawTextElement;
              const quote = base.width > width ? layoutText(base, fontFamily, fontSize, width) : base;
              nextY += quote.height + fontSize * 0.18;
              return group ? newElementWith(quote, { groupIds: [group] }) : quote;
            });
          if (!quotes.length) return;
          if (!point) {
            const w = Math.max(...quotes.map((e) => e.width)),
              h = nextY - y;
            const gap = 20 / z;
            // Fit a new quote below the actual bounding boxes, never move old notes.
            const column = existing
              .filter((e) => !e.isDeleted && e.x < x + w + gap && e.x + e.width > x - gap)
              .sort((a, b) => a.y - b.y);
            let top = y;
            for (const e of column) {
              if (e.y >= top + h + gap) break;
              top = Math.max(top, e.y + e.height + gap);
            }
            if (top !== y) quotes = quotes.map((e) => newElementWith(e, { y: e.y + top - y }));
          }
          const [left, top, right, bottom] = getCommonBounds(quotes);
          const requested = { x: (left + s.scrollX) * z, y: (top + s.scrollY) * z };
          const fit = placeExcerpt(area, requested, right - left, bottom - top, z, 0.1);
          // Keep a manual drop under the pointer where possible. For automatic
          // placement preserve the collision-free position and move the view.
          if (point) {
            const dx = (fit.x - requested.x) / z,
              dy = (fit.y - requested.y) / z;
            if (dx || dy) quotes = quotes.map((e) => newElementWith(e, { x: e.x + dx, y: e.y + dy }));
          }
          const anchor = quotes[0];
          api.updateScene({
            elements: [...existing, ...quotes],
            appState: {
              selectedElementIds: Object.fromEntries(quotes.map((e) => [e.id, true])),
              zoom: { value: fit.scale as AppState['zoom']['value'] },
              scrollX: fit.x / fit.scale - anchor.x,
              scrollY: fit.y / fit.scale - anchor.y,
            },
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
          });
          api.setActiveTool({ type: 'selection' });
          // A close or book switch can flush before React commits the next frame.
          record(api.getSceneElementsIncludingDeleted(), api.getAppState(), api.getFiles());
        };
        if (initialized.current) add();
        else pending.current.push(add);
      },
      [record],
    );
    useImperativeHandle(
      ref,
      () => ({
        addExcerpt,
        getAPI: () => (initialized.current ? apiRef.current : null),
        refresh: () => apiRef.current?.refresh(),
      }),
      [addExcerpt],
    );
    function focusCanvas() {
      hostRef.current?.querySelector<HTMLElement>('.excalidraw')?.focus({ preventScroll: true });
    }
    useEffect(() => {
      if (active) {
        const frame = requestAnimationFrame(() => {
          apiRef.current?.refresh();
          if (!hostRef.current?.contains(document.activeElement)) focusCanvas();
        });
        const parent = hostRef.current?.closest('.drawing-space');
        const refresh = (e: Event) => {
          if ((e as TransitionEvent).propertyName === 'transform') apiRef.current?.refresh();
        };
        parent?.addEventListener('transitionend', refresh);

        return () => {
          cancelAnimationFrame(frame);
          parent?.removeEventListener('transitionend', refresh);
        };
      } else {
        const root = hostRef.current?.querySelector<HTMLElement>('.excalidraw');
        if (root?.contains(document.activeElement)) root.blur();
      }
    }, [active]);
    function changeTool(type: string) {
      apiRef.current?.setActiveTool({ type } as any);
      setTool(type);
      focusCanvas();
    }
    function undo(redo = false) {
      const root = hostRef.current?.querySelector<HTMLElement>('.excalidraw');
      root?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          code: 'KeyZ',
          metaKey: true,
          shiftKey: redo,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    function fitAll() {
      const api = apiRef.current;
      if (!api || !api.getSceneElements().length) return;
      const { width, height } = api.getAppState();
      const rect = writingArea(width, height);
      api.scrollToContent(undefined, {
        fitToViewport: true,
        canvasOffsets: {
          top: rect.top,
          left: rect.left,
          right: width - rect.width - rect.left,
          bottom: height - rect.height - rect.top,
        },
        maxZoom: 1,
        animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        duration: 220,
      });
      focusCanvas();
    }
    function zoomBy(factor: number) {
      focusCanvas();
      const api = apiRef.current;
      if (!api) return;
      const app = api.getAppState();
      const old = app.zoom.value,
        next = Math.min(30, Math.max(0.1, old * factor));
      const width = app.width,
        height = app.height;
      api.updateScene({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          zoom: { value: next as any },
          scrollX: app.scrollX + width / next / 2 - width / old / 2,
          scrollY: app.scrollY + height / next / 2 - height / old / 2,
        },
      });
    }
    function editSelected(patch: any) {
      const api = apiRef.current;
      if (!api) return;
      const ids = api.getAppState().selectedElementIds;
      api.updateScene({
        elements: api.getSceneElementsIncludingDeleted().map((element) =>
          ids[element.id]
            ? newElementWith(element, {
                ...patch,
                ...(patch.strokeColor
                  ? {
                      strokeColor: canvasColor(patch.strokeColor, paperRef.current),
                      customData: {
                        ...element.customData,
                        readingColorRole: null,
                        sourceColor: patch.strokeColor,
                      },
                    }
                  : {}),
              })
            : element,
        ),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    }
    const editableText = selection.find((e): e is ExcalidrawTextElement => e.type === 'text' && !e.containerId);
    function changeText(fontFamily: number, fontSize: number) {
      const api = apiRef.current;
      if (!api) return;
      const { selectedElementIds: ids } = api.getAppState();
      const offsets = new Map<string, number>();
      const elements = api.getSceneElementsIncludingDeleted().map((e) => {
        if (!ids[e.id] || e.type !== 'text' || e.isDeleted || e.containerId) return e;
        const updated = layoutText(e, fontFamily, fontSize);
        const group = e.customData?.excerptGroup;
        if (!group) return updated;
        const delta = offsets.get(group) || 0;
        offsets.set(group, delta + updated.height - e.height);
        return delta ? newElementWith(updated, { y: e.y + delta }) : updated;
      });
      api.updateScene({
        elements,
        appState: { currentItemFontFamily: fontFamily, currentItemFontSize: fontSize },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      focusCanvas();
    }
    const source = selection.find((element) => element.customData?.source)?.customData?.source;
    return (
      <div
        ref={hostRef}
        className="canvas-host"
        data-engine="excalidraw"
        aria-label="自由画布"
        onPointerDownCapture={(e) => {
          if (e.target instanceof HTMLCanvasElement && !hostRef.current?.contains(document.activeElement))
            focusCanvas();
        }}
      >
        <Excalidraw
          excalidrawAPI={ready}
          initialData={initialData.current}
          onChange={callback}
          zenModeEnabled
          gridModeEnabled={false}
          theme={paper === 'dark' ? 'dark' : 'light'}
          langCode="zh-CN"
          handleKeyboardGlobally={false}
          autoFocus={false}
          UIOptions={uiOptions}
          onLinkOpen={openLink}
        />
        {active && empty ? <div className="canvas-empty-hint">从书里拖入一句话，或按 T 写下想法。</div> : null}
        {selection.length > 0 ? (
          <div className="canvas-context" role="toolbar" aria-label="选中内容">
            {source ? (
              <button onClick={() => onSource(source)}>
                <BookOpen size={15} />
                回到原文
              </button>
            ) : null}
            {editableText && (
              <div className="text-format">
                <button
                  title="切换手写或简洁字体"
                  aria-label="切换画布字体"
                  onClick={() =>
                    changeText(editableText.fontFamily === hand ? clean : hand, editableText.fontSize)
                  }
                >
                  {editableText.fontFamily === hand ? '手写' : '简洁'}
                </button>
                <button
                  aria-label="缩小文字"
                  disabled={editableText.fontSize <= 12}
                  onClick={() => changeText(editableText.fontFamily, Math.max(12, editableText.fontSize - 2))}
                >
                  <Minus size={13} />
                </button>
                <span>{Math.round(editableText.fontSize)}</span>
                <button
                  aria-label="放大文字"
                  disabled={editableText.fontSize >= 96}
                  onClick={() => changeText(editableText.fontFamily, Math.min(96, editableText.fontSize + 2))}
                >
                  <Plus size={13} />
                </button>
              </div>
            )}
            <div className="ink-colors">
              {['#353535', '#637b9e', '#aa7653'].map((color) => (
                <button
                  key={color}
                  style={{ background: color }}
                  aria-label={`文字颜色 ${color}`}
                  onClick={() => {
                    editSelected({ strokeColor: color });
                    focusCanvas();
                  }}
                />
              ))}
            </div>
            <button
              aria-label="删除选中内容"
              onClick={() => {
                editSelected({ isDeleted: true });
                focusCanvas();
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ) : null}
        <div className="drawing-tools" role="toolbar" aria-label="画布工具">
          {tools.map(({ type, Icon, label }) => (
            <button
              key={type}
              data-tool={type}
              aria-label={label}
              title={label}
              className={tool === type ? 'selected' : ''}
              onClick={() => changeTool(type)}
            >
              <Icon size={19} strokeWidth={1.6} />
            </button>
          ))}
        </div>
        <div className="drawing-navigation">
          <button title="缩小" aria-label="缩小画布" disabled={zoom <= 10} onClick={() => zoomBy(1 / 1.2)}>
            <Minus size={15} />
          </button>
          <button className="zoom-value" aria-label="显示全部画布内容" title="显示全部内容" onClick={fitAll}>
            {zoom}%
          </button>
          <button title="放大" aria-label="放大画布" disabled={zoom >= 3000} onClick={() => zoomBy(1.2)}>
            <Plus size={15} />
          </button>
          <i />
          <button title="撤销" aria-label="撤销画布操作" onClick={() => undo()}>
            <Undo2 size={17} />
          </button>
          <button title="重做" aria-label="重做画布操作" onClick={() => undo(true)}>
            <Redo2 size={17} />
          </button>
        </div>
      </div>
    );
  }),
);
