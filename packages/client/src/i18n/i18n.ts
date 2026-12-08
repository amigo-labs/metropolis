// Minimal localisation: English and German, flat key → text tables
// (messages.ts). Pure — no DOM, no storage — so `bun test` covers it; the
// current language and its persistence live in locale.ts.

export const LOCALES = ["en", "de"] as const;
export type Locale = (typeof LOCALES)[number];

/** The language setting: fixed, or derived from the browser's languages. */
export type LocalePreference = Locale | "auto";

export function isLocale(raw: unknown): raw is Locale {
  return LOCALES.includes(raw as Locale);
}

/** Pure parser so stored JSON and URL params share one validation path. */
export function parseLocalePref(raw: unknown): LocalePreference | null {
  return raw === "auto" || isLocale(raw) ? raw : null;
}

/**
 * The first browser language (`navigator.languages`) the game speaks, else
 * English. A fixed setting always wins.
 */
export function resolveLocale(pref: LocalePreference, languages: readonly string[]): Locale {
  if (pref !== "auto") return pref;
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return "en";
}

export type Dictionary<K extends string> = Readonly<Record<K, string>>;

export type Vars = Readonly<Record<string, string | number>>;

/** `{name}` in `text` is replaced from `vars`; an unknown name stays as written. */
export function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in vars ? String(vars[name]) : all,
  );
}
