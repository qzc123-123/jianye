import { useCallback, useEffect, useRef, useState } from 'react';

const tracks = {
  library: new URL('../assets/scenes/library.mp3', import.meta.url).href,
  winter: new URL('../assets/scenes/winter.mp3', import.meta.url).href,
  beach: new URL('../assets/scenes/beach.mp3', import.meta.url).href,
};
const leaf = new URL('../assets/scenes/leaf.mp3', import.meta.url).href;
const gulls = new URL('../assets/scenes/gulls.mp3', import.meta.url).href;
export type Scene = keyof typeof tracks | 'plain';

function makeBus(level: number) {
  const ctx = new AudioContext();
  const volume = ctx.createGain();
  volume.connect(ctx.destination);
  volume.gain.value = level / 100;
  const cache = new Map<string, Promise<AudioBuffer>>();
  const abort = new AbortController();
  function load(src: string) {
    let data = cache.get(src);
    if (!data) {
      data = fetch(src, { signal: abort.signal })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.arrayBuffer();
        })
        .then((b) => ctx.decodeAudioData(b))
        .catch((e) => {
          cache.delete(src);
          throw e;
        });
      cache.set(src, data);
    }
    return data;
  }
  return {
    ctx,
    volume,
    load,
    close() {
      abort.abort();
      void ctx.close();
    },
  };
}

// Nothing is downloaded or played until the reader asks for sound. Keep one
// decoded copy per room. Camera motion changes the listening position without
// restarting the loop, and paper rustle only plays for a successful turn.
export function useAmbience(scene: Scene, level: number, visible: boolean, notify: (message: string) => void) {
  const [enabled, setEnabled] = useState(false);
  const bus = useRef<ReturnType<typeof makeBus>>();
  const toggle = useCallback(() => {
    if (enabled) {
      setEnabled(false);
      return;
    }
    try {
      bus.current ??= makeBus(level);
      void bus.current.ctx.resume().catch(() => {
        setEnabled(false);
        notify('请重新开启环境声');
      });
      setEnabled(true);
    } catch {
      notify('此设备暂时无法播放环境声');
    }
  }, [enabled, level, notify]);
  useEffect(() => {
    const out = bus.current;
    if (out) out.volume.gain.setTargetAtTime(level / 100, out.ctx.currentTime, 0.06);
  }, [level, enabled]);
  useEffect(() => {
    if (scene === 'plain') setEnabled(false);
    if (!enabled || !visible || scene === 'plain' || !bus.current) return;
    const { ctx, volume, load } = bus.current;
    const mix = ctx.createGain(),
      bed = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = scene === 'library' ? 3350 : 11500;
    bed.gain.value = 0.8;
    mix.gain.value = 0;
    pan.connect(filter).connect(bed).connect(mix).connect(volume);
    const active = new Set<AudioBufferSourceNode>();
    let live = true,
      turn: AudioBuffer | undefined,
      calls: AudioBuffer | undefined;
    const play = (buffer: AudioBuffer, destination: AudioNode, loop = false, rate = 1) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.playbackRate.value = rate;
      source.connect(destination);
      active.add(source);
      source.onended = () => {
        active.delete(source);
        source.disconnect();
      };
      source.start();
    };
    const position = (event: Event) => {
      const { yaw, rest } = (event as CustomEvent).detail;
      pan.pan.setTargetAtTime(-yaw * 0.48, ctx.currentTime, 0.14);
      bed.gain.setTargetAtTime(0.8 + 0.2 * rest, ctx.currentTime, 0.28);
      filter.frequency.setTargetAtTime((scene === 'library' ? 3350 : 11500) + 2200 * rest, ctx.currentTime, 0.24);
    };
    const rustle = ctx.createGain();
    rustle.gain.value = 0.82;
    rustle.connect(mix);
    let last = -1;
    const page = () => {
      if (turn && ctx.state === 'running' && ctx.currentTime - last > 0.19) {
        play(turn, rustle, false, 0.95 + Math.random() * 0.17);
        last = ctx.currentTime;
      }
    };
    const birds = () => {
      if (!calls || ctx.state !== 'running') return;
      const bird = ctx.createStereoPanner(),
        distance = ctx.createGain();
      distance.gain.value = 0.26;
      bird.pan.setValueAtTime(-0.66, ctx.currentTime);
      bird.pan.linearRampToValueAtTime(0.62, ctx.currentTime + 3.39);
      bird.connect(distance).connect(mix);
      play(calls, bird, false, 0.92 + 0.1 * Math.random());
    };
    const sync = () => {
      void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => setEnabled(false));
    };
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('jianye-view', position);
    document.addEventListener('jianye-leaf', page);
    document.addEventListener('jianye-gulls', birds);
    void load(leaf)
      .then((b) => (turn = b))
      .catch(() => {});
    if (scene === 'beach')
      void load(gulls)
        .then((b) => (calls = b))
        .catch(() => {});
    void load(tracks[scene])
      .then((data) => {
        if (!live) return;
        play(data, pan, true);
        mix.gain.setTargetAtTime(1, ctx.currentTime, 0.32);
      })
      .catch(() => {
        if (live) {
          setEnabled(false);
          notify('环境声未能载入，请重新开启');
        }
      });
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', sync);
      document.removeEventListener('jianye-view', position);
      document.removeEventListener('jianye-leaf', page);
      document.removeEventListener('jianye-gulls', birds);
      mix.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      for (const source of active) source.stop(ctx.currentTime + 0.43);
      setTimeout(() => mix.disconnect(), 550);
    };
  }, [scene, visible, enabled, notify]);
  useEffect(
    () => () => {
      bus.current?.close();
      bus.current = undefined;
    },
    [],
  );
  return { enabled, toggle };
}
