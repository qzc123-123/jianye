import { useState, useRef } from 'react';
import { Undo2 } from 'lucide-react';

export function Progress({
  first,
  total,
  jump,
  back,
}: {
  first: number;
  total: number;
  jump: (page: number) => void;
  back?: () => void;
}) {
  const [preview, setPreview] = useState<number>();
  const dragging = useRef(false);
  const page = preview ?? first;
  const progress = ((page - 1) / Math.max(1, total - 1)) * 100;
  return (
    <div className="book-progress">
      {back && (
        <button className="jump-back" onClick={back} title="回到跳转前的位置" aria-label="回到跳转前的位置">
          <Undo2 size={14} />
          返回
        </button>
      )}
      {total > 0 && (
        <>
          <input
            type="range"
            aria-label="阅读进度"
            aria-valuetext={`第 ${page} 页，共 ${total} 页`}
            min={1}
            max={total}
            value={page}
            style={{
              background: `linear-gradient(to right, var(--accent) ${progress}%, var(--separator) ${progress}%) center / 100% 3px no-repeat`,
            }}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (dragging.current) setPreview(next);
              else jump(next);
            }}
            onPointerUp={(e) => {
              if (dragging.current) jump(Number(e.currentTarget.value));
              dragging.current = false;
              setPreview(undefined);
              e.currentTarget.blur();
            }}
            onPointerCancel={() => {
              dragging.current = false;
              setPreview(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                jump(
                  first +
                    (e.key === 'ArrowRight' ? 1 : -1) *
                      (window.getComputedStyle(document.querySelector('.book-flow')!).columnCount === '1' ? 1 : 2),
                );
              }
            }}
          />
          <span>
            {page} / {total}
          </span>
        </>
      )}
    </div>
  );
}
