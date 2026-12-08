// The current language, and the player's setting for it.
//
// One module-level language, English until initLocale() runs at boot
// (main.ts). `bun test` never calls it, so every pure render in the tests is
// English whatever the machine's language is.
//
// Two UI worlds use it differently (docs/specs/ui.md §1):
//
//   - the menu (Preact) calls t() / original() while it renders; a language
//     change re-renders it (menu/index.ts).
//   - the frame-loop world resolves its strings ONCE, when an element is
//     built or a status changes — never per frame. The language can only
//     change in the menu's Preferences, while no match is drawn, so what a
//     HUD resolved at its construction stays right for its whole life.
//
// Persisted client-local like the graphics and audio settings
// (render/texVariants.ts "metropolis.gfx.v1"): a versioned key, a pure parser,
// try/catch around storage (private mode / quota).

import {
  fill,
  type Locale,
  type LocalePreference,
  parseLocalePref,
  resolveLocale,
  type Vars,
} from "./i18n";
import { MESSAGES, type MessageKey, ORIGINAL_DE } from "./messages";

const PREF_KEY = "metropolis.locale.v1";

let current: Locale = "en";

export function getLocale(): Locale {
  return current;
}

/** Switches the language; the caller re-renders whatever is on screen. */
export function setLocale(locale: Locale): void {
  current = locale;
  if (typeof document !== "undefined") document.documentElement.lang = locale;
}

/** The stored setting; "auto" (follow the browser) for a player who never chose. */
export function loadLocalePref(): LocalePreference {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}");
    return parseLocalePref((parsed as { locale?: unknown }).locale) ?? "auto";
  } catch {
    return "auto";
  }
}

export function saveLocalePref(pref: LocalePreference): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ locale: pref }));
  } catch {
    // Private mode / quota: the choice still holds for this page.
  }
}

/** The language a setting means on this browser. */
export function localeOfPref(pref: LocalePreference): Locale {
  const languages = typeof navigator !== "undefined" ? (navigator.languages ?? []) : [];
  return resolveLocale(pref, languages);
}

/** Boot: `?lang=en|de` for this page, else the stored setting, else the browser's. */
export function initLocale(params?: URLSearchParams): Locale {
  const forced = parseLocalePref(params?.get("lang"));
  setLocale(localeOfPref(forced ?? loadLocalePref()));
  return current;
}

/** One of Metropolis' own strings in the current language. */
export function t(key: MessageKey, vars?: Vars): string {
  return fill(MESSAGES[current][key], vars);
}

/**
 * One of the ORIGINAL's strings — a dialog template's control text, a
 * front-end caption, an action's or a camera's name — in the current
 * language. The generated data holds them in English, so English is the text
 * itself; German looks the trimmed text up and falls back to it, which is
 * what keeps the original's proper nouns (weapons, arenas, PRECINCT ASSAULT)
 * as they are.
 */
export function original(text: string): string {
  if (current === "en") return text;
  return ORIGINAL_DE[text.trim()] ?? text;
}
