// Metropolis' own animated screens (ui.md "Animations", owner's decision
// 2026-12-09): the boot intro, the loading screen and the HELP briefing. The
// original has a movie or a bitmap in each place -- intro.mpg, the Ld*.bmp
// loading pictures, multibrf.mpg -- which are 4:3, coarse at a modern window's
// size and, for the briefing, spoken in English only. These are HTML and CSS
// (scenes.css): they fill the viewport, stay sharp, and every word is a
// message key in both languages.
//
// Hook-free: pure functions of their props, like Screen.tsx. The keyframes run
// in CSS; nothing here keeps time.

import type { JSX } from "preact";
import { t } from "../../i18n/locale";
import type { MessageKey } from "../../i18n/messages";
import type { Binding } from "../../input/bindings";
import { KeyLegend } from "./KeyLegend";

/** The gold shield of the HUD's badge, at the size its box gives it. */
function Badge() {
  return (
    <div class="sc-badge" aria-hidden="true">
      <span class="sc-badge-top">METRO</span>
      <span class="sc-badge-mid">POLIS</span>
      <span class="sc-badge-low">★</span>
    </div>
  );
}

// --- the intro -------------------------------------------------------------------

/** How long the intro runs before the front end takes over, ms (scenes.css). */
export const INTRO_MS = 3800;

const TITLE = "METROPOLIS";

/**
 * The boot's intro: the city's grid draws itself in, a red and a blue force
 * close on each other across it, the badge lands between them and the title
 * is spelled out; then it lifts off the front end. Any key or press skips it.
 */
export function Intro() {
  const letters: JSX.Element[] = [];
  for (let i = 0; i < TITLE.length; i++) {
    letters.push(
      <span key={i} style={`animation-delay:${1500 + i * 70}ms`}>
        {TITLE[i]}
      </span>,
    );
  }
  return (
    <div class="sc-intro" data-fe="intro" role="img" aria-label="Metropolis">
      <div class="sc-intro-grid" />
      <div class="sc-intro-force sc-intro-force--red" />
      <div class="sc-intro-force sc-intro-force--blue" />
      <div class="sc-intro-mark">
        <Badge />
        <div class="sc-intro-title" aria-hidden="true">
          {letters}
        </div>
        <div class="sc-intro-sub">{t("intro.tagline")}</div>
      </div>
      <div class="sc-intro-skip">{t("intro.skip")}</div>
    </div>
  );
}

// --- the loading screen ----------------------------------------------------------

export const LOAD_TIPS: readonly MessageKey[] = [
  "load.tip.0",
  "load.tip.1",
  "load.tip.2",
  "load.tip.3",
  "load.tip.4",
  "load.tip.5",
];

/** The radar's blips: where on the disc (percent) and when in the sweep (ms). */
const BLIPS: readonly (readonly [number, number, number, string])[] = [
  [30, 34, 250, "red"],
  [38, 60, 900, "red"],
  [68, 30, 1500, "blue"],
  [62, 66, 600, "blue"],
  [50, 22, 1900, "grey"],
  [22, 52, 1200, "grey"],
];

/**
 * The loading screen: the arena's name over a sweeping radar of the match to
 * come, the bar (`fill` of 200, as the original's fills) and one tip.
 */
/** `ref` of CONTINUE once it is live: Enter and Space press it. */
function focusIt(el: HTMLButtonElement | null): void {
  el?.focus();
}

export function LoadScene(props: {
  name: string;
  /** The other player's name, on a networked start. */
  peer?: string;
  fill: number;
  tip: number;
  /** Player 1's bindings, for the key legend. */
  keys?: readonly Binding[];
  /** The bar is full: CONTINUE starts the match. */
  ready?: boolean;
  /** A networked start: the button reads READY, and both peers press theirs. */
  net?: boolean;
  onContinue?: () => void;
}) {
  const percent = Math.max(0, Math.min(100, Math.round(props.fill / 2)));
  const tip = LOAD_TIPS[((props.tip % LOAD_TIPS.length) + LOAD_TIPS.length) % LOAD_TIPS.length];
  return (
    <div class="sc-load" data-fe="loading">
      <div class="sc-load-body">
        <div class="sc-load-label">
          {props.peer ? (
            <span data-fe="loading:peer">{t("load.versus", { name: props.peer })} — </span>
          ) : null}
          {t("load.deploying")}
        </div>
        <div class="sc-load-name">{props.name}</div>
        <div class="sc-radar" aria-hidden="true">
          <div class="sc-radar-sweep" />
          <div class="sc-radar-ring sc-radar-ring--1" />
          <div class="sc-radar-ring sc-radar-ring--2" />
          {BLIPS.map(([x, y, at, side], i) => (
            <span
              key={i}
              class={`sc-blip sc-blip--${side}`}
              style={`left:${x}%;top:${y}%;animation-delay:${at}ms`}
            />
          ))}
        </div>
        <div
          class="sc-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={t("load.progress")}
        >
          <div class="sc-bar-fill" data-fe="loading:fill" style={`width:${percent}%`} />
        </div>
        <div class="sc-load-percent">{percent}%</div>
        <p class="sc-load-tip">
          <span class="sc-load-tip-head">{t("load.tip")}</span> {t(tip)}
        </p>
        {props.onContinue ? (
          <button
            type="button"
            class="sc-load-go"
            data-fe="loading:go"
            ref={props.ready ? focusIt : undefined}
            disabled={!props.ready}
            onClick={props.onContinue}
          >
            {t(props.net ? "load.ready" : "load.continue")}
          </button>
        ) : null}
        {props.keys ? <KeyLegend table={props.keys} /> : null}
      </div>
    </div>
  );
}

// --- the HELP briefing -----------------------------------------------------------

/** One page of the briefing: its animated diagram and its two message keys. */
interface HelpPage {
  readonly scene: string;
  readonly title: MessageKey;
  readonly text: MessageKey;
}

export const HELP_PAGES: readonly HelpPage[] = [
  { scene: "goal", title: "help.goal.title", text: "help.goal.text" },
  { scene: "points", title: "help.points.title", text: "help.points.text" },
  { scene: "buy", title: "help.buy.title", text: "help.buy.text" },
  { scene: "outpost", title: "help.outpost.title", text: "help.outpost.text" },
  { scene: "defend", title: "help.defend.title", text: "help.defend.text" },
  { scene: "controls", title: "help.controls.title", text: "help.controls.text" },
];

const CONTROL_KEYS: readonly MessageKey[] = [
  "help.key.move",
  "help.key.gun",
  "help.key.heavy",
  "help.key.special",
  "help.key.action",
];

/** A page's diagram: a top-down sketch of the arena, moved by scenes.css. */
function HelpScene(props: { scene: string }) {
  const s = props.scene;
  if (s === "controls") {
    return (
      <div class="sc-board sc-board--controls" aria-hidden="true">
        {CONTROL_KEYS.map((k, i) => (
          <span key={k} class="sc-cap" style={`animation-delay:${i * 600}ms`}>
            {t(k)}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div class={`sc-board sc-board--${s}`} aria-hidden="true">
      <div class="sc-lane" />
      <div class="sc-base sc-base--red" />
      <div class="sc-base sc-base--blue" />
      {s === "goal" ? (
        <>
          <div class="sc-tank sc-tank--red sc-tank--a" />
          <div class="sc-tank sc-tank--red sc-tank--b" />
          <div class="sc-win">{t("help.scene.breach")}</div>
        </>
      ) : null}
      {s === "points" ? (
        <>
          <div class="sc-turret" />
          <div class="sc-mech" />
          <div class="sc-pop sc-pop--turret">+1</div>
          <div class="sc-tank sc-tank--blue sc-tank--dies" />
          <div class="sc-pop sc-pop--kill">+1</div>
        </>
      ) : null}
      {s === "buy" ? (
        <>
          <div class="sc-pad" />
          <div class="sc-mech sc-mech--buyer" />
          <div class="sc-count">
            <span>10</span>
            <span>9</span>
            <span>8</span>
          </div>
          <div class="sc-tank sc-tank--red sc-tank--out1" />
          <div class="sc-tank sc-tank--red sc-tank--out2" />
        </>
      ) : null}
      {s === "outpost" ? (
        <>
          <div class="sc-outpost" />
          <div class="sc-mech sc-mech--claimer" />
          <div class="sc-pop sc-pop--claim">−30</div>
          <div class="sc-tank sc-tank--red sc-tank--short" />
        </>
      ) : null}
      {s === "defend" ? (
        <>
          <div class="sc-turret sc-turret--own" />
          <div class="sc-shot" />
          <div class="sc-tank sc-tank--blue sc-tank--raid" />
          <div class="sc-mech sc-mech--guard" />
        </>
      ) : null}
    </div>
  );
}

/**
 * HELP: the rules of Precinct Assault, a page at a time, each with a moving
 * diagram. `step` is the page; the buttons and the arrow keys turn it.
 */
export function HelpPanel(props: {
  step: number;
  onStep: (step: number) => void;
  onClose: () => void;
}) {
  const last = HELP_PAGES.length - 1;
  const step = Math.max(0, Math.min(last, props.step));
  const page = HELP_PAGES[step];
  return (
    <div class="w9-modal sc-help-modal">
      <section
        class="w9 w9-window sc-help"
        role="dialog"
        aria-label={t("help.caption")}
        data-fe="help"
      >
        <header class="sc-help-head">
          <span class="sc-help-caption">{t("help.caption")}</span>
          <span class="sc-help-count">{t("help.page", { n: step + 1, of: last + 1 })}</span>
        </header>
        <HelpScene key={page.scene} scene={page.scene} />
        <h2 class="sc-help-title">{t(page.title)}</h2>
        <p class="sc-help-text">{t(page.text)}</p>
        <footer class="sc-help-foot">
          <button
            type="button"
            class="fe-btn sc-help-btn"
            disabled={step === 0}
            onClick={() => props.onStep(step - 1)}
          >
            {t("help.back")}
          </button>
          <span class="sc-help-dots" aria-hidden="true">
            {HELP_PAGES.map((p, i) => (
              <span key={p.scene} class={`sc-help-dot${i === step ? " is-on" : ""}`} />
            ))}
          </span>
          {step < last ? (
            <button
              type="button"
              class="fe-btn sc-help-btn sc-help-btn--go"
              onClick={() => props.onStep(step + 1)}
            >
              {t("help.next")}
            </button>
          ) : (
            <button
              type="button"
              class="fe-btn sc-help-btn sc-help-btn--go"
              onClick={props.onClose}
            >
              {t("help.close")}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
