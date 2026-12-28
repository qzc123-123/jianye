import { useEffect, useState, useRef, memo, type CSSProperties } from 'react';
import { Check, X, Volume2, VolumeX, Sun, BookOpen, Wind, Coffee } from 'lucide-react';
import { type Scene } from './ambience';
import type { Desk, DeskState } from './space/connect';
import { startWeather } from './weather';
import library from '../assets/scenes/library.webp';
import winter from '../assets/scenes/winter.webp';
import beach from '../assets/scenes/beach.webp';
import libraryThumb from '../assets/scenes/library-thumb.webp';
import winterThumb from '../assets/scenes/winter-thumb.webp';
import beachThumb from '../assets/scenes/beach-thumb.webp';

const environments = {
  library: { label: '图书馆', sound: '雨落书窗', image: library, thumb: libraryThumb },
  winter: { label: '雪夜暖灯', sound: '炉火与风', image: winter, thumb: winterThumb },
  beach: { label: '夏日海边', sound: '海浪与海鸟', image: beach, thumb: beachThumb },
  plain: { label: '纯净书页', sound: '', image: '', thumb: '' },
};
const choices = Object.keys(environments) as Scene[];
export type Room = Exclude<Scene, 'plain'>;
type Prefs = {
  scene: Scene;
  near: boolean;
  overhead: boolean;
  lit: boolean;
  light: number;
  volume: number;
  motion: boolean;
};
const key = 'jianye-reading-scene-v1';
export function useReadingScene(personal: boolean) {
  const [prefs, set] = useState<Prefs>(() => {
    let old: Partial<Prefs> = {};
    try {
      old = JSON.parse(localStorage.getItem(key) || '{}') || {};
    } catch {}
    return {
      scene: old.scene && choices.includes(old.scene) ? old.scene : personal ? 'winter' : 'library',
      near: old.near === true,
      overhead: old.overhead === true,
      lit: old.lit !== false,
      motion: old.motion !== false,
      light: typeof old.light === 'number' ? Math.max(20, Math.min(100, old.light)) : 83,
      volume: typeof old.volume === 'number' ? Math.max(0, Math.min(100, old.volume)) : 45,
    };
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);
  return [prefs, (patch: Partial<Prefs>) => set((p) => ({ ...p, ...patch }))] as const;
}

type Sound = { enabled: boolean; toggle: () => void };
export function SceneMenu({
  prefs,
  change,
  close,
  sound,
}: {
  prefs: Prefs;
  change: (update: Partial<Prefs>) => void;
  close: () => void;
  sound: Sound;
}) {
  const { scene, light, motion, near, volume } = prefs;
  return (
    <section className="scene-menu" role="dialog" aria-modal="true" aria-label="阅读场景">
      <div className="scene-heading">
        <strong>阅读场景</strong>
        <button aria-label="关闭场景设置" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="scene-grid">
        {choices.map((id) => (
          <button
            key={id}
            className={'scene-option option-' + id}
            aria-pressed={id === scene}
            onClick={() => change({ scene: id })}
          >
            {id !== 'plain' ? (
              <img src={environments[id].thumb} alt="" draggable={false} />
            ) : (
              <BookOpen size={26} strokeWidth={1.25} />
            )}
            <span>{environments[id].label}</span>
            {id === scene && (
              <i>
                <Check size={12} strokeWidth={3} />
              </i>
            )}
          </button>
        ))}
      </div>
      {scene !== 'plain' && (
        <>
          <label className="scene-level">
            <Sun size={17} />
            光线
            <input
              aria-label="场景光线"
              type="range"
              min={20}
              max={100}
              value={light}
              onChange={(e) => change({ light: e.currentTarget.valueAsNumber })}
            />
          </label>
          <div className="scene-level">
            <button
              className="sound-switch"
              aria-label="环境声"
              aria-pressed={sound.enabled}
              onClick={sound.toggle}
            >
              {sound.enabled ? <Volume2 size={17} /> : <VolumeX size={17} />} {environments[scene].sound}
            </button>
            <input
              type="range"
              aria-label="环境声音量"
              min={0}
              max={100}
              value={sound.enabled ? volume : 0}
              onChange={(e) => {
                const next = e.currentTarget.valueAsNumber;
                if (next > 0) change({ volume: next });
                if (!!next !== sound.enabled) sound.toggle();
              }}
            />
          </div>
          <div className="scene-checks">
            {scene !== 'beach' && (
              <button aria-pressed={prefs.lit} onClick={() => change({ lit: !prefs.lit })}>
                <Sun size={15} />
                {scene === 'winter' ? '台灯' : '灯火'}
              </button>
            )}
            <button aria-pressed={motion} onClick={() => change({ motion: !motion })}>
              <Wind size={15} />
              环境动态
            </button>
          </div>
          <div className="desk-angles" role="group" aria-label="阅读视角">
            <button
              aria-pressed={!near && !prefs.overhead}
              onClick={() => change({ near: false, overhead: false })}
            >
              桌边
            </button>
            <button aria-pressed={!near && prefs.overhead} onClick={() => change({ near: false, overhead: true })}>
              俯视
            </button>
            <button aria-pressed={near} onClick={() => change({ near: true, overhead: false })}>
              近距离阅读
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function roomStyle(prefs: Prefs) {
  return {
    '--room-shade': (100 - prefs.light) / 145,
    '--page-shade': (100 - prefs.light) / 365,
  } as CSSProperties;
}

export function ScenicPause() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="look-around"
        aria-label="看风景"
        title="抬头环顾 · 可拖动视角"
        onClick={() => dialog.current?.showModal()}
      >
        <Coffee size={17} />
        <span>环顾</span>
      </button>
      <dialog className="room-rest" aria-label="看风景" ref={dialog} onClick={() => dialog.current?.close()}>
        <aside>拖动环顾 · 滚动拉近</aside>
        <button>
          <BookOpen size={16} />
          继续阅读
        </button>
      </dialog>
    </>
  );
}

function Fallback({ scene, motion, active }: { scene: Room; motion: boolean; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<Room>();
  useEffect(() => {
    if (motion && active && canvas.current && loaded === scene) return startWeather(canvas.current, scene);
  }, [scene, motion, active, loaded]);

  return (
    <div className="room" aria-hidden="true">
      {choices.map(
        (id) =>
          id !== 'plain' &&
          (id === scene || id === loaded) && (
            <div key={id} className={'room-picture view-' + id}>
              <img
                alt=""
                src={environments[id].image}
                className={id === loaded ? 'room-ready' : ''}
                onLoad={() => {
                  if (id === scene) setLoaded(id);
                }}
                draggable={false}
              />
            </div>
          ),
      )}
      <div className={'room-picture view-' + scene}>
        <canvas ref={canvas} />
        {scene === 'winter' && (
          <div className="steam">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </div>
  );
}

export const RoomView = memo(function RoomView({ onLamp, ...props }: DeskState & { onLamp: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  const lamp = useRef(onLamp);
  current.current = props;
  lamp.current = onLamp;
  const desk = useRef<Desk>();
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    if (fallback) return;
    let live = true;
    const target = canvas.current!;
    const unavailable = () => {
      if (live) setFallback(true);
    };
    // Once the GPU is lost the reader must remain usable immediately.
    target.addEventListener('webglcontextlost', unavailable, { once: true });
    void import('./space/engine')
      .then(({ createDesk }) => {
        if (!live || !canvas.current) return;
        desk.current = createDesk(canvas.current, current.current, () => lamp.current());
      })
      .catch((error) => {
        console.warn('3D 书桌暂不可用', error);
        if (live) setFallback(true);
      });
    return () => {
      live = false;
      target.removeEventListener('webglcontextlost', unavailable);
      desk.current?.dispose();
      desk.current = undefined;
    };
  }, [fallback]);
  useEffect(
    () => desk.current?.update(current.current),
    [props.room, props.active, props.motion, props.near, props.overhead, props.light, props.lit],
  );
  if (fallback) return <Fallback scene={props.room} motion={props.motion} active={props.active} />;
  return (
    <div className="room physical" aria-hidden="true">
      <canvas className="space-canvas" ref={canvas} />
    </div>
  );
});
