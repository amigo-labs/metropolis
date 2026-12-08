// The original's front-end screen as images on the 640 x 480 stage, composed
// the way frontend_first_frame draws it (screen_draw.c): per group of the set,
// in the order main, left, right, radio -- the backdrop at its origin, the
// group's extra (a portrait, the "Connected To:" caption), every panel, then
// its menus. Hook-free: a pure function of the screen.
//
// Two things are Metropolis' own (owner's decision 2026-12-06, ui.md "The
// pickers"): the arena, loadout and level groups are drawn as HTML panels
// (Panels.tsx) instead of their bitmaps, and every button of the main group
// is a real <button> with its caption as text, and the two read-outs beside
// them are text too: the 640 x 480 bitmaps blur at a modern window's size.

import type { JSX } from "preact";
import { original } from "../../i18n/locale";
import { FE_CONNECTED_TO, FE_LOADING_SCREEN, FE_PORTRAITS } from "./frontendData.generated";
import {
  type FeScreen,
  FLAG_DISABLED,
  FLAG_HELD,
  FLAG_HIDDEN,
  FLAG_OVER,
  groupOf,
  menuSelection,
  panelFlags,
  panelPicture,
  ROLES,
} from "./model";
import { type Activate, isHtmlGroup, LevelPanel, LoadoutPanel, MapPanel } from "./Panels";
import type { FePicture } from "./types";

export const PICTURE_BASE = "/ui/frontend/";

function Pic(props: { p: FePicture; x: number; y: number; tag?: string }) {
  return (
    <img
      class="fe-pic"
      src={`${PICTURE_BASE}${props.p.file}`}
      alt=""
      width={props.p.w}
      height={props.p.h}
      draggable={false}
      data-fe={props.tag}
      style={`left:${props.x}px;top:${props.y}px`}
    />
  );
}

/**
 * The networked top's extra (0x00409e70): "Connected To:" in light blue at
 * (72, 64) and the peer two spaces in, grey, one line lower, in GDI's 16 x 12
 * fixed-pitch font.
 */
function ConnectedTo(props: { peer: string }) {
  const c = FE_CONNECTED_TO;
  const rgb = (v: readonly number[]): string => `rgb(${v[0]},${v[1]},${v[2]})`;
  return (
    <>
      <span
        class="fe-gdi"
        style={`left:${c.caption.at[0]}px;top:${c.caption.at[1]}px;color:${rgb(c.caption.rgb)}`}
      >
        {original(c.caption.text)}
      </span>
      <span
        class="fe-gdi"
        data-fe="peer"
        style={`left:${c.peer.at[0]}px;top:${c.peer.at[1] + 16}px;color:${rgb(c.peer.rgb)}`}
      >
        {`  ${props.peer}`}
      </span>
    </>
  );
}

/** A panel's name for the keyboard: its picture's label up to the first bracket. */
function panelName(label: string | undefined): string {
  return (label ?? "").replace(/\s*\(.*$/, "").trim();
}

const NO_ACTIVATE: Activate = () => {};

/** The pill sits this far inside the panel's rectangle, which held the bitmap's glow. */
const BTN_INSET = 6;

export function FrontScreen({ screen, onActivate }: { screen: FeScreen; onActivate?: Activate }) {
  const items: JSX.Element[] = [];
  const hits: JSX.Element[] = [];
  const fire = onActivate ?? NO_ACTIVATE;
  for (const role of ROLES) {
    const g = groupOf(screen, role);
    if (isHtmlGroup(g.key)) {
      if (g.key === "radio_pa") {
        items.push(<MapPanel key={g.key} screen={screen} group={g} onActivate={fire} />);
      } else if (g.key === "sky_captain") {
        items.push(<LevelPanel key={g.key} screen={screen} group={g} onActivate={fire} />);
      } else if (role === "left" || role === "right") {
        items.push(
          <LoadoutPanel key={g.key} screen={screen} role={role} group={g} onActivate={fire} />,
        );
      }
      continue;
    }
    if (g.backdrop) {
      items.push(<Pic key={`${g.key}:b`} p={g.backdrop} x={g.origin[0]} y={g.origin[1]} />);
    }
    if (g.extra?.name === "frontend_draw_col_portrait_l") {
      const pt = FE_PORTRAITS.left;
      items.push(<Pic key={`${g.key}:x`} p={pt.pa} x={pt.at[0]} y={pt.at[1]} tag="portrait" />);
    } else if (g.extra?.name === "frontend_draw_col_portrait_r") {
      const pt = FE_PORTRAITS.right;
      items.push(<Pic key={`${g.key}:x`} p={pt.pa} x={pt.at[0]} y={pt.at[1]} tag="portrait" />);
    } else if (g.extra?.name === "frontend_group_extra_409e70") {
      items.push(<ConnectedTo key={`${g.key}:x`} peer={screen.net?.peer ?? ""} />);
    }
    for (let i = 0; i < g.panels.length; i++) {
      const f = panelFlags(screen, g, i);
      // 0x0040aa87: only the disabled bit keeps a panel off the screen; a
      // hidden one is drawn and refuses the click (the peer's arrows online).
      if (f & FLAG_DISABLED) continue;
      const p = g.panels[i];
      const name = panelName(p.plain?.label);
      if (name === "") {
        const pic = panelPicture(p, f);
        if (pic)
          items.push(<Pic key={`${g.key}:p${i}`} p={pic} x={p.x} y={p.y} tag={`${g.key}:${i}`} />);
        continue;
      }
      // The button as text. The pointer still goes through the model's hit
      // test (pointer-events: none), which lights it; Enter and Space fire it.
      const cls = `fe-btn${f & FLAG_HELD ? " is-held" : ""}${f & FLAG_OVER ? " is-over" : ""}`;
      hits.push(
        <button
          type="button"
          key={`${g.key}:h${i}`}
          class={cls}
          disabled={(f & FLAG_HIDDEN) !== 0}
          data-fe={`${g.key}:${i}`}
          data-hit={`${g.key}:${i}`}
          style={`left:${p.x + BTN_INSET}px;top:${p.y + BTN_INSET}px;width:${p.w - 2 * BTN_INSET}px;height:${p.h - 2 * BTN_INSET}px`}
          onClick={() => fire(role, i)}
        >
          {original(name)}
        </button>,
      );
    }
    for (let i = 0; i < g.menus.length; i++) {
      const sel = menuSelection(screen, g, i);
      const m = g.menus[i];
      const e = sel >= 0 ? m.entries[sel] : undefined;
      if (e)
        items.push(
          <span
            key={`${g.key}:m${i}`}
            class="fe-field"
            data-fe={`${g.key}:m${i}`}
            style={`left:${m.x}px;top:${m.y}px;width:${e.w}px;height:${e.h}px`}
          >
            {original(e.label)}
          </span>,
        );
    }
  }
  return (
    <>
      {items}
      {hits}
    </>
  );
}

/**
 * The loading screen (launch.c:288-296): the row's loading bitmap over the
 * whole screen, the bar's plate at (216, 270) and its fill at (220, 274),
 * `fill` of its 200 pixels shown.
 */
export function LoadingScreen(props: { file: string; fill: number }) {
  const f = FE_LOADING_SCREEN;
  const w = Math.max(0, Math.min(f.barFill.w, Math.floor(props.fill)));
  return (
    <div class="fe-loading" data-fe="loading">
      <img
        class="fe-pic"
        src={`${PICTURE_BASE}loading/${props.file}`}
        alt=""
        width={640}
        height={480}
        draggable={false}
        style="left:0;top:0"
      />
      <Pic p={f.barFrame as FePicture} x={f.barFrame.at[0]} y={f.barFrame.at[1]} />
      <div
        class="fe-bar"
        style={`left:${f.barFill.at[0]}px;top:${f.barFill.at[1]}px;width:${w}px;height:${f.barFill.h}px`}
      >
        <Pic p={f.barFill as FePicture} x={0} y={0} />
      </div>
    </div>
  );
}
