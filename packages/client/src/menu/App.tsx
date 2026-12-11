// Menu root: the original's front end (docs/specs/ui.md). A pure function of
// (state, props) -- runMenu in index.ts owns the state, the pointer and the
// dialogs, so this has no hooks and `bun test` renders it to a string.
//
// The front end is a page over the whole viewport (frontend/Screen.tsx), and so
// are the loading screen and the boot's intro (frontend/Scenes.tsx); the
// dialogs keep the original's 640 x 480 shape on a stage scaled to fit and
// centred over it. In the corner, the platform's own
// small links: Install (the PWA) and, on localhost only, the Fly and Sandbox
// debug modes.

import type { ComponentChildren } from "preact";
import type { Locale } from "../i18n/i18n";
import { t } from "../i18n/locale";
import type { MenuTab } from "./frontend/online";
import type { Activate, OnlineHandlers } from "./frontend/Panels";
import { Intro, LoadScene } from "./frontend/Scenes";
import { FrontScreen } from "./frontend/Screen";
import {
  pageLayout,
  TALL_MIN_H,
  TALL_MIN_H_NET,
  pageStyle,
  SCREEN_H,
  SCREEN_W,
  SHORT_SCROLL_STYLE,
  stageStyle,
} from "./frontend/stage";
import type { MenuState } from "./state";

export interface AppProps {
  state: MenuState;
  /** Reveals Install once beforeinstallprompt has fired. */
  installPrompt?: () => void;
  /** Localhost-only Fly / Sandbox links, passed in so this stays pure. */
  showDebugModes?: boolean;
  onDebug?(mode: "fly" | "sandbox"): void;
  /** The dialogs over the screen (stateful; index.ts renders them). */
  overlay?: ComponentChildren;
  /** A panel fired by the keyboard or by an HTML picker (model.ts `activate`). */
  onActivate?: Activate;
  /** The loading screen's CONTINUE (solo) or READY (networked). */
  onContinue?: () => void;
  /** A tab was pressed. */
  onTab?: (tab: MenuTab) => void;
  /** The online panel's controls. */
  onlineHandlers?: OnlineHandlers;
  /** The front end's language switch. */
  onLocale?: (locale: Locale) => void;
}

/** A short page (a phone held sideways) lies in a scroller of the viewport's size. */
function scrolled(short: boolean, page: ComponentChildren): ComponentChildren {
  return short ? (
    <div data-scroll style={SHORT_SCROLL_STYLE}>
      {page}
    </div>
  ) : (
    page
  );
}

export function App(props: AppProps) {
  const { state } = props;
  const page = pageLayout(
    state.view ? state.view[0] : SCREEN_W * state.scale,
    state.view ? state.view[1] : SCREEN_H * state.scale,
    state.screen.net ? TALL_MIN_H_NET : TALL_MIN_H,
  );
  const help = state.dialog?.kind === "help";
  return (
    <div class={`fe-root${page.tall ? " is-tall" : ""}`} style={`--fe-s:${page.scale}`}>
      {state.loading ? (
        <LoadScene
          name={state.loading.name}
          peer={state.loading.peer}
          fill={state.loading.fill}
          tip={state.loading.tip}
          keys={state.loading.keys}
          ready={state.loading.ready}
          net={!!state.netStart}
          onContinue={props.onContinue}
        />
      ) : (
        scrolled(
          page.short,
          <div
            class={`fe-page${state.dialog ? " is-under" : ""}`}
            data-page
            style={pageStyle(page)}
          >
            <FrontScreen
              screen={state.screen}
              onActivate={props.onActivate}
              onLocale={props.onLocale}
              tab={state.tab}
              online={state.online}
              onTab={props.onTab}
              onlineHandlers={props.onlineHandlers}
            />
          </div>,
        )
      )}
      {help ? (
        // The briefing is laid out on the page, not the stage: it has to stay
        // readable on a portrait screen, where the stage is very small.
        <div class="fe-page fe-page--over" style={pageStyle(page)}>
          {props.overlay}
        </div>
      ) : (
        <div class="fe-stage" data-stage style={stageStyle(state.scale)}>
          {props.overlay}
        </div>
      )}
      {state.intro && !state.loading ? <Intro /> : null}
      {!state.loading && (props.installPrompt || props.showDebugModes) ? (
        <nav class="fe-platform" aria-label={t("app.platform")}>
          {props.installPrompt ? (
            <button type="button" class="fe-link" onClick={props.installPrompt}>
              {t("app.install")}
            </button>
          ) : null}
          {props.showDebugModes ? (
            <>
              <button
                type="button"
                class="fe-link fe-link--debug"
                onClick={() => props.onDebug?.("fly")}
              >
                Fly
              </button>
              <button
                type="button"
                class="fe-link fe-link--debug"
                onClick={() => props.onDebug?.("sandbox")}
              >
                Sandbox
              </button>
            </>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
