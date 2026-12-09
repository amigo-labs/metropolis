// The front end as a page of HTML that fills the viewport (ui.md "The screen",
// owner's decision 2026-12-09): the original's 640 x 480 screen is 4:3 and
// left black bars on every other shape, so Metropolis lays the same groups out
// again -- the main group's buttons, the mode read-outs, the arena list and
// START in a dossier on top, the two bottom groups under it -- in a grid that
// takes whatever room the window has, and in one scrolling column on a
// portrait screen. Nothing is placed by the original's pixel any more and its
// backdrops are not drawn.
//
// What is drawn is still the model's: which group a set shows, which panels
// are disabled or hidden, what a menu reads, and every button fires the panel
// it stands for (model.ts `activate`). Hook-free: a pure function of the
// screen.

import type { JSX } from "preact";
import { original } from "../../i18n/locale";
import { FE_CONNECTED_TO, FE_LOADING_SCREEN } from "./frontendData.generated";
import {
  type FeScreen,
  FLAG_DISABLED,
  FLAG_HIDDEN,
  type GroupRole,
  groupOf,
  menuSelection,
  panelFlags,
} from "./model";
import { type Activate, LevelPanel, LoadoutPanel, MapPanel } from "./Panels";
import type { FeGroup, FePicture } from "./types";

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
 * The networked top's extra (0x00409e70): "Connected To:" in light blue and
 * the peer two spaces in, grey, one line lower, in a fixed-pitch face.
 */
function ConnectedTo(props: { peer: string }) {
  const c = FE_CONNECTED_TO;
  const rgb = (v: readonly number[]): string => `rgb(${v[0]},${v[1]},${v[2]})`;
  return (
    <div class="fe-connected">
      <span class="fe-gdi" style={`color:${rgb(c.caption.rgb)}`}>
        {original(c.caption.text)}
      </span>
      <span class="fe-gdi" data-fe="peer" style={`color:${rgb(c.peer.rgb)}`}>
        {`  ${props.peer}`}
      </span>
    </div>
  );
}

/** A panel's caption: its picture's label up to the first bracket. */
function panelName(label: string | undefined): string {
  return (label ?? "").replace(/\s*\(.*$/, "").trim();
}

const NO_ACTIVATE: Activate = () => {};

/** The callbacks of the two buttons beside the read-outs, by the read-out's menu. */
const MODE_BUTTONS = ["frontend_panel_game_mode", "frontend_panel_players"] as const;
/** The buttons under the arena list. */
const ACTIONS: readonly string[] = ["frontend_panel_briefing", "frontend_panel_start"];

/** The bottom group of a side: a player's column or the Sky Captain. */
function Side(props: { screen: FeScreen; side: "left" | "right"; fire: Activate }) {
  const g = groupOf(props.screen, props.side);
  if (g.key === "sky_captain") {
    return <LevelPanel screen={props.screen} group={g} onActivate={props.fire} />;
  }
  return <LoadoutPanel screen={props.screen} role={props.side} group={g} onActivate={props.fire} />;
}

export function FrontScreen({ screen, onActivate }: { screen: FeScreen; onActivate?: Activate }) {
  const fire = onActivate ?? NO_ACTIVATE;
  const role: GroupRole = "main";
  const g: FeGroup = groupOf(screen, role);

  /** Panel `i` as a button, or null where the model keeps it off the screen. */
  const button = (i: number): JSX.Element | null => {
    const f = panelFlags(screen, g, i);
    // 0x0040aa87: only the disabled bit keeps a panel off the screen; a
    // hidden one is drawn and refuses the click.
    if (f & FLAG_DISABLED) return null;
    const name = panelName(g.panels[i].plain?.label);
    if (name === "") return null;
    return (
      <button
        type="button"
        key={i}
        class="fe-btn"
        disabled={(f & FLAG_HIDDEN) !== 0}
        data-fe={`${g.key}:${i}`}
        data-hit={`${g.key}:${i}`}
        onClick={() => fire(role, i)}
      >
        {original(name)}
      </button>
    );
  };

  // The main buttons, in the blocks the original spaces them in: a new block
  // wherever the next button does not sit right under the last one.
  const blocks: JSX.Element[] = [];
  let block: JSX.Element[] = [];
  let lastY = -1;
  const actions: JSX.Element[] = [];
  for (let i = 0; i < g.panels.length; i++) {
    const p = g.panels[i];
    if ((MODE_BUTTONS as readonly string[]).includes(p.callback)) continue;
    const b = button(i);
    if (!b) continue;
    if (ACTIONS.includes(p.callback)) {
      actions.push(b);
      continue;
    }
    if (block.length > 0 && p.y - lastY > p.h) {
      blocks.push(
        <div class="fe-nav-block" key={blocks.length}>
          {block}
        </div>,
      );
      block = [];
    }
    block.push(b);
    lastY = p.y;
  }
  if (block.length > 0) {
    blocks.push(
      <div class="fe-nav-block" key={blocks.length}>
        {block}
      </div>,
    );
  }

  // The read-outs (PRECINCT ASSAULT, 1 PLAYER), each with the button the
  // original puts beside it where the set has one.
  const modes: JSX.Element[] = [];
  for (let i = 0; i < g.menus.length; i++) {
    const sel = menuSelection(screen, g, i);
    const e = sel >= 0 ? g.menus[i].entries[sel] : undefined;
    if (!e) continue;
    const at = g.panels.findIndex((p) => p.callback === MODE_BUTTONS[i]);
    modes.push(
      <div class="fe-mode-row" key={i}>
        <span class="fe-field" data-fe={`${g.key}:m${i}`}>
          {original(e.label)}
        </span>
        {at >= 0 ? button(at) : null}
      </div>,
    );
  }

  const net = g.extra?.name === "frontend_group_extra_409e70";
  return (
    <div class={`fe-screen${screen.net ? " is-net" : ""}`} data-fe="screen">
      <div class="fe-dossier">
        <nav class="fe-nav">
          {net ? <ConnectedTo peer={screen.net?.peer ?? ""} /> : null}
          {blocks}
        </nav>
        <div class="fe-picks">
          <div class="fe-mode">{modes}</div>
          <MapPanel screen={screen} group={groupOf(screen, "radio")} onActivate={fire} />
          <div class="fe-actions">{actions}</div>
        </div>
      </div>
      <Side screen={screen} side="left" fire={fire} />
      <Side screen={screen} side="right" fire={fire} />
    </div>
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
