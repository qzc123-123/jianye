import { deskOf } from './space/connect';

export function animatePageTurn(viewport: HTMLElement, direction: number) {
  if (!direction || document.hidden) return null;
  document.dispatchEvent(new Event('jianye-leaf'));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const desk = deskOf(viewport);
  if (desk) return desk.turn(direction);
  if (viewport.closest('[data-scene][data-motion=false]')) return null;
  return viewport.animate(
    [{ transform: `translateX(${Math.sign(direction) * 6}px)` }, { transform: 'translateX(0)' }],
    { duration: 165, easing: 'cubic-bezier(.16,.75,.26,1)' },
  );
}
