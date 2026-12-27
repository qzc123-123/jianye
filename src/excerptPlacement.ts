// CSS pixels inside the drawing surface. Leave the contextual tools, return
// tab and bottom zoom bar accessible even when dropping against an edge.
export function writingArea(width: number, height: number) {
  const top = Math.min(width <= 1000 ? 184 : 138, height * 0.48);
  const bottom = Math.min(84, height * 0.21);
  return { left: 20, top, width: Math.max(1, width - 76), height: Math.max(1, height - top - bottom) };
}

export function placeExcerpt(
  area: ReturnType<typeof writingArea>,
  point: { x: number; y: number },
  width: number,
  height: number,
  zoom = 1,
  minZoom = 0,
) {
  const scale = Math.max(minZoom, Math.min(zoom, area.width / width, area.height / height));
  return {
    scale,
    x: Math.max(area.left, Math.min(point.x, area.left + area.width - width * scale)),
    y: Math.max(area.top, Math.min(point.y, area.top + area.height - height * scale)),
  };
}
