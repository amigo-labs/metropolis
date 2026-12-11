// One state object for the whole menu: the original front end's screen
// (frontend/model.ts), the dialog on top of it and the loading screen.
// runMenu (index.ts) owns it and re-renders on change; App is a pure function
// of it, which is what lets `bun test` render the screen to a string.

import type { MatchConfig } from "@metropolis/sim";
import type { Binding } from "../input/bindings";
import type { FeScreen } from "./frontend/model";
import type { NetLobby } from "./frontend/netLobby";
import type { MenuTab, OnlineState } from "./frontend/online";
import type { MenuChoice } from "./routing";
import type { W9Box } from "./win9x/Win9x";

/** A MessageBoxA on top of the screen, and what its answer does. */
export interface MenuBox extends W9Box {
  readonly kind: "box";
  readonly after?: (answer: string) => void;
}

export type MenuDialog =
  | { readonly kind: "options" }
  | { readonly kind: "save" }
  | { readonly kind: "load" }
  /** HELP: the animated briefing (frontend/Scenes.tsx), on page `step`. */
  | { readonly kind: "help"; readonly step: number }
  | MenuBox;

export interface MenuLoading {
  /** The arena's name, as the arena list reads it. */
  readonly name: string;
  /** The other player's name, on a networked start. */
  readonly peer?: string;
  /** Which of the tips is shown (frontend/Scenes.tsx LOAD_TIPS). */
  readonly tip: number;
  /** The bar's fill, 0..200 as the original's. */
  readonly fill: number;
  /** Player 1's bindings as they are stored, for the key legend. */
  readonly keys: readonly Binding[];
  /**
   * The bar is full and the match waits for CONTINUE (solo) or READY
   * (networked, each peer its own).
   */
  readonly ready: boolean;
}

export interface MenuState {
  screen: FeScreen;
  /** The 640 x 480 screen's scale on this viewport (frontend/stage.ts). */
  scale: number;
  /** The viewport, CSS pixels; 640 x 480 at `scale` where it is not given. */
  view?: readonly [number, number];
  dialog: MenuDialog | null;
  loading: MenuLoading | null;
  /** The boot's intro is running over the front end (frontend/Scenes.tsx). */
  intro?: boolean;
  /** The selected tab: Single Player or Multiplayer (menu-mode-tabs.md). */
  tab: MenuTab;
  /** The Multiplayer tab's online panel (frontend/online.ts). */
  online: OnlineState;
  /** The networked start: the session the online panel set up. */
  netChoice: MenuChoice | null;
  /** The networked lobby's exchange (netLobby.ts), while the networked set is up. */
  lobby: NetLobby | null;
  /** The agreed config the loading screen is on its way to (online). */
  netStart: MatchConfig | null;
}
