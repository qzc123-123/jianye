import type { Room } from './Scene';

// Paint only the visible vista above and beside the book. The canvas is aligned
// with the photographic plate, independent of the reader's text coordinates.
export function startWeather(canvas: HTMLCanvasElement, scene: Room) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const w = (canvas.width = 1586);
  const h = (canvas.height = scene === 'winter' ? 398 : 488);
  canvas.style.height = (h / 992) * 100 + '%';
  const layers = Array.from({ length: scene === 'winter' ? 430 : 158 }, () => ({
    x: Math.random(),
    y: Math.random(),
    d: Math.random(),
    phase: Math.random() * Math.PI * 2,
  }));
  const mod = (v: number) => v - Math.floor(v);

  function snow(c: CanvasRenderingContext2D, t: number) {
    c.save();
    c.beginPath();
    c.rect(248, 0, 1254, 383);
    c.clip();
    c.fillStyle = '#f5faff';
    for (const p of layers) {
      const depth = p.d * p.d;
      const y = mod(p.y + (0.055 + 0.26 * depth) * t);
      const x = 246 + mod(p.x - t * (0.003 + 0.024 * depth) + Math.sin(t * 0.86 + p.phase) * 0.018) * 1262;
      const radius = 0.72 + depth * 2.65;
      c.globalAlpha = Math.min(1, (1 - y) * 11) * (0.2 + 0.57 * depth);
      c.beginPath();
      c.ellipse(x, y * 390, radius * 0.76, radius * 1.22, 0.42, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function dust(c: CanvasRenderingContext2D, t: number) {
    c.save();
    c.fillStyle = '#fff4cc';
    for (const p of layers) {
      const y = mod(p.y + t * 0.009) * 425;
      const x = mod(p.x + t * 0.006) * 575 + Math.sin(t * 0.92 + p.phase) * 7 + y * 0.38;
      const beam = Math.max(0, 1 - Math.abs(x - 0.7 * y - 157) / 258);
      const a = (0.5 + 0.49 * Math.cos(t * 1.8 + p.phase)) * beam * Math.min(1, (425 - y) / 65);
      if (a < 0.035) continue;
      c.globalAlpha = a * 0.84;
      c.beginPath();
      c.arc(x, y, 0.65 + p.d * 1.32, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function surf(c: CanvasRenderingContext2D, t: number) {
    c.save();
    // Shoreline is curved, with a few waves breaking at different times.
    c.beginPath();
    c.moveTo(226, 348);
    c.lineTo(233, 306);
    c.lineTo(563, 285);
    c.lineTo(571, 204);
    c.lineTo(1540, 204);
    c.lineTo(1441, 408);
    c.lineTo(1420, 486);
    c.lineTo(384, 449);
    c.closePath();
    c.clip();
    c.fillStyle = '#fff';
    for (const p of layers) {
      const k = Math.pow(Math.max(0, Math.cos(t * (1.7 + p.d * 1.2) + p.phase)), 7);
      if (k < 0.02) continue;
      const x = 205 + p.x * 1310,
        y = 207 + p.y * 171;
      c.globalAlpha = 0.84 * k;
      const drift = Math.sin(p.phase + t * 1.16);
      c.fillRect(x + drift * 5, y + drift * 1.9, (4 + p.y * 10) * k, 1 + p.d * 1.4);
      if (k > 0.9 && p.d > 0.55) c.fillRect(x + drift * 5 + 2, y + drift * 1.9 - 2, 1.1, 5.5);
    }
    for (let j = 0; j < 3; j++) {
      const phase = mod(t * 0.146 + j / 3);
      c.globalAlpha = 0.22 * Math.sin(phase * Math.PI);
      c.beginPath();
      for (let x = 222; x < 1460; x += 6) {
        const y =
          350 +
          (x - 250) * 0.063 +
          phase * 58 +
          4 * Math.sin(0.012 * x + t) +
          1.7 * Math.sin(x * 0.064 - t * 2) +
          Math.sin(x * 5 + t);
        c.lineTo(x, y);
      }
      c.lineWidth = 1.9 + phase * 2;
      c.strokeStyle = 'white';
      c.stroke();
    }
    c.restore();
  }

  const paint = scene === 'winter' ? snow : scene === 'library' ? dust : surf;
  let frame = 0,
    last = 0;
  function draw(ms: number) {
    if (ms - last >= 1000 / 25) {
      ctx!.clearRect(0, 0, w, h);
      paint(ctx!, ms / 1000);
      last = ms;
    }
    frame = requestAnimationFrame(draw);
  }
  function stop() {
    cancelAnimationFrame(frame);
    ctx!.clearRect(0, 0, w, h);
  }
  function refresh() {
    stop();
    if (!document.hidden && !media.matches) frame = requestAnimationFrame(draw);
  }
  refresh();
  media.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    stop();
    media.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
