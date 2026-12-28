import { memo } from 'react';

// The two sewn signatures bow away from the binding. Only the backs and page
// edges use perspective. The editable type stays on an untransformed plane.
const spread =
  'M 4 13 Q 9 11 20 11 C 172 6 350 -3 461 7 Q 489 10 500 17 Q 511 10 539 7 C 650 -3 828 6 980 11 Q 991 11 996 13 L 1000 693 Q 997 696 987 696 C 824 693 605 675 521 693 Q 503 697 500 700 Q 497 697 479 693 C 395 675 176 693 13 696 Q 3 696 0 693 Z';
const single =
  'M5 6 Q2 6 2 9 L0 694 Q0 698 7 698 Q495 691 991 698 Q1000 699 1000 694 L996 9 Q996 6 988 6 Q471 0 5 6 Z';
export const Binding = memo(function Binding({ pair }: { pair: boolean }) {
  const leaf = pair ? spread : single;
  return (
    <>
      <svg className="binding" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <path id="leaf-shape" d={leaf} />
          <linearGradient id="page-block" x2="100%" y2="0%">
            <stop stopColor="#6e4c2b" />
            <stop offset=".06" stopColor="#dbbf8c" />
            <stop offset=".37" stopColor="#ac9169" />
            <stop offset=".48" stopColor="#725336" />
            <stop offset=".5" stopColor="#543419" />
            <stop offset=".54" stopColor="#937656" />
            <stop offset=".9" stopColor="#d8bc91" />
            <stop offset="1" stopColor="#785437" />
          </linearGradient>
          <linearGradient id="cloth" x2="100%" y2="0%">
            <stop stopColor="#ffffff44" />
            <stop offset=".02" stopColor="#ffffff06" />
            <stop offset=".5" stopColor="#0008" />
            <stop offset=".95" stopColor="#0001" />
            <stop offset="1" stopColor="#fffa" />
          </linearGradient>
          <clipPath id="leaf-cut" clipPathUnits="objectBoundingBox">
            <path transform="scale(.001 .00142857)" d={leaf} />
          </clipPath>
        </defs>
        <g transform="translate(-10 4) scale(1.02 1.022)" strokeLinejoin="round">
          <use href="#leaf-shape" fill="var(--cloth)" stroke="#1a0e09" strokeWidth="6" />
          <use href="#leaf-shape" fill="url(#cloth)" stroke="var(--cloth)" strokeWidth="4" />
        </g>
        {Array.from({ length: 12 }, (_, i) => {
          const h = (12 - i) / 12;
          return (
            <use
              key={i}
              href="#leaf-shape"
              transform={`translate(${-h * 6} ${h * 4}) scale(${1 + h * 0.012} ${1 + h * 0.017})`}
              fill="url(#page-block)"
              stroke={i % 3 ? '#fce5b270' : '#56372188'}
              strokeWidth={i % 3 ? 0.83 : 1.15}
            />
          );
        })}
        <use href="#leaf-shape" fill="var(--paper)" stroke="#fff3d9" strokeWidth="1.1" />
      </svg>
      <div className="leaf-light" aria-hidden="true">
        <div className="leaf-grain" />
        <div className="leaf-sun" />
      </div>
    </>
  );
});
