// The original draws its front end in a 640 x 480 mode; Metropolis draws that
// screen on a 640 x 480 stage scaled to fill the viewport, letterboxed on the
// axis that is left over, with the bitmaps pixelated. Pure, for `bun test`.

export const SCREEN_W = 640;
export const SCREEN_H = 480;

/**
 * The largest scale that fits: the screen fills the viewport's height or its
 * width, whichever it meets first (owner's decision 2026-12-09; until then a
 * whole-number scale was preferred, which left a border all round at 1080p).
 */
export function stageScale(viewW: number, viewH: number): number {
  const fit = Math.min(viewW / SCREEN_W, viewH / SCREEN_H);
  return fit > 0 ? fit : 1;
}

/** A client point to the screen's pixel, whole numbers as WM_MOUSEMOVE gives them. */
export function toScreen(
  clientX: number,
  clientY: number,
  stageLeft: number,
  stageTop: number,
  scale: number,
): [number, number] {
  return [Math.floor((clientX - stageLeft) / scale), Math.floor((clientY - stageTop) / scale)];
}

/** The stage's CSS: centred, scaled from its centre. */
export function stageStyle(scale: number): string {
  return `width:${SCREEN_W}px;height:${SCREEN_H}px;transform:translate(-50%,-50%) scale(${scale})`;
}
