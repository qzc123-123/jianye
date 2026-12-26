/**
 * Move the clipped viewport a few points, keeping the paper, fold and folios
 * still. The flow keeps its final transform throughout, so hit testing and
 * saved character positions are independent of the animation. No DOM copies.
 */
export function animatePageTurn(viewport: HTMLElement, direction: number) {
  if (!direction || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return viewport.animate(
    [{ transform: `translateX(${Math.sign(direction) * 6}px)` }, { transform: 'translateX(0)' }],
    { duration: 165, easing: 'cubic-bezier(.16,.75,.26,1)' },
  );
}
