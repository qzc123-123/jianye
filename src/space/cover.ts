import { paint, seeded } from './studio';

// A cloth case stamped locally with the title of the open document.
export function binding(title: string, cloth: number) {
  return paint(1024, 1408, (c) => {
    const rand = seeded(873);
    c.fillStyle = '#' + cloth.toString(16).padStart(6, '0');
    c.fillRect(0, 0, 1024, 1408);
    for (let i = 0; i < 340000; i++) {
      c.fillStyle = i % 2 ? '#fff6d10c' : '#06080418';
      c.fillRect(rand() * 1024, rand() * 1408, 1, 1 + rand() * 3);
    }
    const spine = c.createLinearGradient(0, 0, 88, 0);
    for (const [x, tone] of [
      [0, '#080703c7'],
      [0.32, '#fffce81c'],
      [0.66, '#0008'],
      [0.78, '#fff5d520'],
      [1, '#0000'],
    ] as const)
      spine.addColorStop(x, tone);
    c.fillStyle = spine;
    c.fillRect(0, 0, 88, 1408);
    const gold = c.createLinearGradient(205, 50, 780, 1408);
    ['#aa7b37', '#fffacc', '#e7b867', '#ffefb3', '#926134'].forEach((v, i) => gold.addColorStop(i / 4, v));
    c.strokeStyle = c.fillStyle = gold;
    c.shadowColor = '#0d0a05';
    c.shadowOffsetY = 2;
    c.shadowBlur = 1;
    for (const j of [0, 9, 29]) {
      c.lineWidth = j === 9 ? 5 : 2;
      c.strokeRect(116 + j, 68 + j, 840 - 2 * j, 1272 - 2 * j);
    }
    c.translate(536, 704);
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        c.save();
        c.scale(x, y);
        c.translate(391, 607);
        for (let i = 1; i <= 5; i++) {
          c.beginPath();
          c.ellipse(-17 * i, -17 * i, 17 * i, 17 * i, 0, 0, Math.PI * 0.5);
          c.stroke();
        }
        c.rotate(-Math.PI / 4);
        c.beginPath();
        c.ellipse(0, -52, 7, 23, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    const letters = Array.from(title.trim().slice(0, 120));
    const n = letters.length > 11 ? Math.ceil(letters.length / 2) : letters.length;
    c.font = '600 ' + Math.max(38, Math.min(116, 700 / Math.max(1, n))) + 'px "Songti SC",serif';
    if (n < letters.length) {
      c.fillText(letters.slice(0, n).join(''), 0, -246, 689);
      c.fillText(letters.slice(n).join(''), 0, -139, 689);
    } else c.fillText(title, 0, -166, 683);
    c.font = '500 31px "Songti SC",serif';
    c.fillText('简    页', 0, 491);
    c.translate(0, 124);
    for (let i = 0; i < 64; i++) {
      c.rotate(Math.PI / 32);
      c.lineWidth = i % 4 ? 1.8 : 3;
      c.beginPath();
      c.moveTo(0, 64);
      c.lineTo(0, i % 8 === 0 ? 159 : i % 4 === 0 ? 134 : 101);
      c.stroke();
      if (i % 4 === 0) {
        c.beginPath();
        c.ellipse(0, 31, 4, 23, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
}
