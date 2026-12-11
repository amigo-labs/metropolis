// The front end as a page of HTML that fills the viewport (ui.md "The screen",
// owner's decision 2026-12-09): the original's 640 x 480 screen is 4:3 and
// left black bars on every other shape, so Metropolis lays the same groups out
// again -- the main group's buttons, the arena list and START in a dossier
// on top, the two bottom groups under it -- in a grid that
// takes whatever room the window has, and in one column that fits it on a
// portrait screen. Nothing is placed by the original's pixel any more and its
// backdrops are not drawn.
//
// Only what does something in a browser is on the page (owner's decision
// 2026-12-09, fcop-fidelity.md F8, F11, F21): NEW GAME, QUIT, the PRECINCT
// ASSAULT / CRIME WAR and 1 PLAYER / 2 PLAYER buttons and their two read-outs
// are not drawn. The model still knows them.
//
// What is drawn is still the model's: which group a set shows, which panels
// are disabled or hidden, what a menu reads, and every button fires the panel
// it stands for (model.ts `activate`). Hook-free: a pure function of the
// screen.

import type { JSX } from "preact";
import { LOCALES, type Locale } from "../../i18n/i18n";
import { getLocale, original, t } from "../../i18n/locale";
import { FE_CONNECTED_TO } from "./frontendData.generated";
import {
  type FeScreen,
  FLAG_DISABLED,
  FLAG_HIDDEN,
  type GroupRole,
  groupOf,
  panelFlags,
} from "./model";
import { type Activate, LevelPanel, LoadoutPanel, MapPanel } from "./Panels";
import type { FeGroup } from "./types";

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

/**
 * The language switch under the main buttons (ui.md §6, owner's decision
 * 2026-12-09): one button per language, the current one lit.
 */
function LanguageSwitch(props: { onLocale?: (locale: Locale) => void }) {
  const current = getLocale();
  return (
    <div class="fe-lang" role="group" aria-label={t("menu.language")}>
      {LOCALES.map((locale) => (
        <button
          type="button"
          key={locale}
          class={`fe-btn${locale === current ? " is-on" : ""}`}
          aria-pressed={locale === current}
          data-fe={`lang:${locale}`}
          onClick={() => props.onLocale?.(locale)}
        >
          {locale.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/**
 * The panels the page leaves out: a browser has nothing to quit to, the mode
 * and the player count have one value each, and NEW GAME only reset picks
 * that are one press away.
 */
const NOT_DRAWN: readonly string[] = [
  "frontend_panel_new_game",
  "frontend_panel_quit",
  "frontend_panel_game_mode",
  "frontend_panel_players",
  // Metropolis: HOST GAME's button reads ONLINE and does both (ui.md §3).
  "frontend_panel_join",
];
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

export function FrontScreen({
  screen,
  onActivate,
  onLocale,
}: {
  screen: FeScreen;
  onActivate?: Activate;
  /** The language switch was pressed (index.ts stores it and re-renders). */
  onLocale?: (locale: Locale) => void;
}) {
  const fire = onActivate ?? NO_ACTIVATE;
  const role: GroupRole = "main";
  const g: FeGroup = groupOf(screen, role);

  /** Panel `i` as a button, or null where the model keeps it off the screen. */
  const button = (i: number): JSX.Element | null => {
    const f = panelFlags(screen, g, i);
    // 0x0040aa87: only the disabled bit keeps a panel off the screen; a
    // hidden one is drawn and refuses the click.
    if (f & FLAG_DISABLED) return null;
    const online = g.panels[i].callback === "frontend_panel_host";
    const name = online ? t("panel.online") : panelName(g.panels[i].plain?.label);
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
        {online ? name : original(name)}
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
    if (NOT_DRAWN.includes(p.callback)) continue;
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

  const net = g.extra?.name === "frontend_group_extra_409e70";
  return (
    <div class={`fe-screen${screen.net ? " is-net" : ""}`} data-fe="screen">
      <div class="fe-dossier">
        <nav class="fe-nav">
          {net ? <ConnectedTo peer={screen.net?.peer ?? ""} /> : null}
          {blocks}
          <LanguageSwitch onLocale={onLocale} />
        </nav>
        <div class="fe-picks">
          <MapPanel screen={screen} group={groupOf(screen, "radio")} onActivate={fire} />
          <div class="fe-actions">{actions}</div>
        </div>
      </div>
      <Side screen={screen} side="left" fire={fire} />
      <Side screen={screen} side="right" fire={fire} />
    </div>
  );
}
