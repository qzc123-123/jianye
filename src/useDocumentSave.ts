import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { DocumentData } from './model';
import { checkpointDocument, writeDocument, writeReading } from './storage';

export function useDocumentSave(
  doc: RefObject<DocumentData>,
  commit: () => void,
  notify: (message: string) => void,
) {
  const [saveState, setSaveState] = useState('已保存');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const pending = useRef(Promise.resolve());
  const sequence = useRef(0);
  // An edit may arrive during a write or be followed immediately by a page turn.
  // A position write must never clear an outstanding edit.
  const changes = useRef(0),
    written = useRef(0);
  const resetSave = useCallback(() => {
    clearTimeout(timer.current);
    sequence.current++;
    written.current = changes.current;
    setSaveState('已保存');
  }, []);
  const persist = useCallback(() => {
    clearTimeout(timer.current);
    const current = doc.current;
    if (!current) return Promise.resolve();
    const request = ++sequence.current;
    const job = pending.current.then(async () => {
      if (current !== doc.current) return;
      const target = changes.current;
      if (target !== written.current) {
        await writeDocument(current);
        written.current = target;
      } else await writeReading(current);
      if (sequence.current === request) setSaveState('已保存');
    });
    pending.current = job.catch(() => {
      if (sequence.current !== request) return;
      setSaveState('请保存副本');
      notify('本机保存未完成，请按 ⌘S 保存阅读副本。');
    });
    return job;
  }, [doc, notify]);
  const save = useCallback(
    (content = false) => {
      if (content) changes.current++;
      sequence.current++;
      setSaveState('正在保存');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void persist();
      }, 400);
    },
    [persist],
  );
  const flush = useCallback(async () => {
    commit();
    (document.activeElement as HTMLElement)?.blur();
    // Give the canvas editor time to deliver its last input on blur.
    if (doc.current?.reading.mode === 'canvas') await new Promise((r) => setTimeout(r, 45));
    await persist();
  }, [doc, commit, persist]);
  useEffect(() => {
    const leave = () => {
      commit();
      if (!doc.current) return;
      checkpointDocument(doc.current, changes.current === written.current);
      void persist();
    };
    const hide = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', leave);
      clearTimeout(timer.current);
    };
  }, [doc, commit, persist]);
  return { saveState, save, flush, resetSave, persist };
}
