// The original draws its front end in a 640 x 480 mode. Metropolis keeps a
// 640 x 480 stage, scaled to fit and centred, for what stays in that shape --
// the dialogs, the loading screen, the movies -- and lays the front end itself
// out on a page that covers the viewport (pageLayout). Pure, for `bun test`.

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

/** The stage's CSS: centred, scaled from its centre. */
export function stageStyle(scale: number): string {
  return `width:${SCREEN_W}px;height:${SCREEN_H}px;transform:translate(-50%,-50%) scale(${scale})`;
}

/** The narrowest the page is laid out: a portrait screen's design width. */
export const TALL_W = 320;
/** A viewport narrower than this (width / height) gets the one-column page. */
export const TALL_ASPECT = 0.8;
/**
 * The least height the one column needs at any width (menu.css `.is-tall`):
 * a portrait viewport squatter than TALL_W : TALL_MIN_H is fitted by its
 * height instead, the column wider, so the page never scrolls.
 */
export const TALL_MIN_H = 510;
/** The same for the networked set, whose column holds two loadouts. */
export const TALL_MIN_H_NET = 580;

/** A viewport lower than this (and not portrait) is a phone held sideways. */
export const SHORT_H = SCREEN_H;
/** The most a short page is magnified: beyond it the controls only grow. */
export const SHORT_MAX_SCALE = 1.5;

/**
 * The page the front end is laid out on (ui.md "The screen"): the whole
 * viewport, in the 640 x 480 screen's pixels -- at least 640 x 480 of them,
 * more along whichever axis the viewport has left over, so nothing is
 * letterboxed. A portrait viewport is TALL_W wide and as tall as it comes,
 * the page one column that fills it without scrolling (owner, 2026-12-11);
 * where that leaves fewer than TALL_MIN_H pixels of height, the page is
 * TALL_MIN_H high and as wide as that scale makes it. A viewport lower than the screen itself (a
 * phone held sideways) is fitted by its width instead of shrunk to its
 * height: the page keeps the screen's 480 pixels and scrolls.
 */
export interface PageLayout {
  readonly scale: number;
  readonly w: number;
  readonly h: number;
  readonly tall: boolean;
  /** The page is higher than the viewport and scrolls under it. */
  readonly short: boolean;
}

export function pageLayout(viewW: number, viewH: number, tallMinH = TALL_MIN_H): PageLayout {
  if (!(viewW > 0) || !(viewH > 0)) {
    return { scale: 1, w: SCREEN_W, h: SCREEN_H, tall: false, short: false };
  }
  const tall = viewW / viewH < TALL_ASPECT;
  if (!tall && viewH < SHORT_H) {
    const scale = Math.min(viewW / SCREEN_W, SHORT_MAX_SCALE);
    return { scale, w: viewW / scale, h: SCREEN_H, tall, short: true };
  }
  const scale = tall ? Math.min(viewW / TALL_W, viewH / tallMinH) : stageScale(viewW, viewH);
  return { scale, w: viewW / scale, h: viewH / scale, tall, short: false };
}

/** The scroller a short page lies in: the viewport, moved by a finger. */
export const SHORT_SCROLL_STYLE =
  "position:absolute;inset:0;overflow:hidden auto;touch-action:pan-y";

/** The page's CSS: from the viewport's corner, scaled. */
export function pageStyle(l: PageLayout): string {
  return `width:${l.w}px;height:${l.h}px;transform:scale(${l.scale})`;
}
