// The two languages: every key in both, the same {placeholders}, every shown
// string of the original either translated or kept on purpose, and the menu
// actually rendering in German.

import { afterEach, describe, expect, test } from "bun:test";
import { render } from "preact-render-to-string";
import { fill, LOCALES, parseLocalePref, resolveLocale } from "../src/i18n/i18n";
import { getLocale, original, setLocale, t } from "../src/i18n/locale";
import { MESSAGES, ORIGINAL_DE, ORIGINAL_KEPT } from "../src/i18n/messages";
import { PRESET_NAMES, SLOT_NAMES } from "../src/input/bindings";
import { App } from "../src/menu/App";
import { connectionTypes } from "../src/menu/dialogs/NetDialogs";
import { profileLine } from "../src/menu/dialogs/ProfileDialog";
import { runSaveLoad } from "../src/menu/dialogs/SaveLoadDialog";
import {
  FE_CONNECTED_TO,
  FE_DIALOGS,
  FE_GROUPS,
} from "../src/menu/frontend/frontendData.generated";
import { createScreen, newGameConfig } from "../src/menu/frontend/model";
import { loadSaveFile } from "../src/menu/frontend/progress";
import type { MenuState } from "../src/menu/state";
import { CAMERA_NAMES } from "../src/render/fcopPresentation.generated";
import { RESULTS_TEXTS, TEXT_AGAIN } from "../src/render/results/fcopResults.generated";

afterEach(() => setLocale("en"));

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).toSorted();

describe("the dictionaries", () => {
  test("every key exists in both languages, with text", () => {
    const en = Object.keys(MESSAGES.en).toSorted();
    expect(en.length).toBeGreaterThan(80);
    for (const locale of LOCALES) {
      expect(Object.keys(MESSAGES[locale]).toSorted()).toEqual(en);
      for (const [key, text] of Object.entries(MESSAGES[locale])) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
      }
    }
  });

  test("a key's {placeholders} are the same in both languages", () => {
    for (const [key, text] of Object.entries(MESSAGES.en)) {
      const de = MESSAGES.de[key as keyof typeof MESSAGES.en];
      expect(placeholders(de), key).toEqual(placeholders(text));
    }
  });

  test("the retail typo stays in English and only there", () => {
    expect(MESSAGES.en["box.peerGone"]).toBe("The other player has dissconnected.");
  });
});

/** Template controls Metropolis does not draw (OptionsDialog.tsx, NetDialogs.tsx). */
const NOT_DRAWN = [
  "Display Mode",
  "* Only supported in a window",
  "Processor Select",
  "3DFX Options",
  "Filtering",
  "Slider1",
  "Gamma (Brightness)",
  "Min",
  "Texture Coloring",
  "Split Screen Mode",
];

/** Every string of the original the client can put on screen through original(). */
function shownOriginals(): string[] {
  const out = new Set<string>(["OK", "Yes", "No", FE_CONNECTED_TO.caption.text]);
  for (const d of Object.values(FE_DIALOGS)) {
    if (d.caption) out.add(d.caption.trim());
    for (const c of d.controls) if (c.text) out.add(c.text.trim());
  }
  for (const g of Object.values(FE_GROUPS)) {
    // Only the main groups go through original(); the pickers have keys.
    if (!g.key.startsWith("main_")) continue;
    for (const p of g.panels) {
      const name = (p.plain?.label ?? "").replace(/\s*\(.*$/, "").trim();
      if (name !== "") out.add(name);
    }
    for (const m of g.menus) for (const e of m.entries) if (e?.label) out.add(e.label);
  }
  for (const list of [SLOT_NAMES, PRESET_NAMES, CAMERA_NAMES]) for (const s of list) out.add(s);
  // The results page's heads and labels (not the level's format, not the
  // footer's key lines, which the page replaces with buttons).
  for (const s of RESULTS_TEXTS.slice(0, TEXT_AGAIN)) if (!s.includes("%")) out.add(s);
  return [...out].filter((s) => !NOT_DRAWN.includes(s));
}

describe("the original's strings", () => {
  test("each one shown is translated or kept on purpose", () => {
    const shown = shownOriginals();
    expect(shown.length).toBeGreaterThan(50);
    const missing = shown.filter((s) => !(s in ORIGINAL_DE) && !ORIGINAL_KEPT.includes(s));
    expect(missing).toEqual([]);
  });

  test("the table holds nothing the client no longer shows", () => {
    const shown = shownOriginals();
    expect(Object.keys(ORIGINAL_DE).filter((s) => !shown.includes(s))).toEqual([]);
    expect(ORIGINAL_KEPT.filter((s) => !shown.includes(s))).toEqual([]);
  });

  test("English is the text itself, German the table's, unknown text falls back", () => {
    expect(original("Abort Game ")).toBe("Abort Game ");
    setLocale("de");
    expect(original("Abort Game ")).toBe("Spiel abbrechen");
    expect(original("PRECINCT ASSAULT")).toBe("PRECINCT ASSAULT");
    expect(original("Hell Fire 2000")).toBe("Hell Fire 2000");
  });

  test("an action's name still fits the profile list's twenty columns", () => {
    setLocale("de");
    for (let slot = 0; slot < SLOT_NAMES.length; slot++) {
      expect(original(SLOT_NAMES[slot]).length, SLOT_NAMES[slot]).toBeLessThanOrEqual(20);
      expect(profileLine(slot, { device: 0, code: 0x20 }).indexOf(": ")).toBe(20);
    }
  });
});

describe("choosing the language", () => {
  test("a fixed setting wins; auto takes the first browser language the game speaks", () => {
    expect(resolveLocale("de", ["en-US"])).toBe("de");
    expect(resolveLocale("auto", ["fr-FR", "de-AT", "en"])).toBe("de");
    expect(resolveLocale("auto", ["en-GB", "de"])).toBe("en");
    expect(resolveLocale("auto", ["fr", "ja"])).toBe("en");
    expect(resolveLocale("auto", [])).toBe("en");
  });

  test("the stored value is validated", () => {
    expect(parseLocalePref("de")).toBe("de");
    expect(parseLocalePref("auto")).toBe("auto");
    expect(parseLocalePref("fr")).toBeNull();
    expect(parseLocalePref(null)).toBeNull();
    expect(parseLocalePref(7)).toBeNull();
  });

  test("placeholders are filled; an unknown one stays as written", () => {
    expect(fill("Room {code} — {state}", { code: "ABCDE" })).toBe("Room ABCDE — {state}");
    expect(t("net.shareCode", { code: "ABCDE" })).toBe("Share the room code ABCDE");
  });
});

describe("the menu in German", () => {
  function state(): MenuState {
    return {
      screen: createScreen(newGameConfig()),
      scale: 2,
      dialog: null,
      loading: null,
      netChoice: null,
      lobby: null,
      netStart: null,
    };
  }

  test("the front end's switch has a button per language, the current one pressed", () => {
    const menu = (): string => render(<App state={state()} />);
    expect(menu()).toMatch(/aria-pressed="true"[^>]*data-fe="lang:en"[^>]*>EN</);
    expect(menu()).toMatch(/aria-pressed="false"[^>]*data-fe="lang:de"[^>]*>DE</);
    setLocale("de");
    expect(menu()).toMatch(/aria-pressed="true"[^>]*data-fe="lang:de"/);
    expect(menu()).toMatch(/aria-label="Sprache"/);
  });

  test("the tests' default is English whatever the machine speaks", () => {
    expect(getLocale()).toBe("en");
    expect(render(<App state={state()} />)).toContain(">LOAD GAME<");
  });

  test("the front end's buttons, read-outs and pickers are German", () => {
    setLocale("de");
    const html = render(<App state={state()} installPrompt={() => {}} />);
    for (const text of [
      ">SPIEL LADEN<",
      ">EINSTELLUNGEN<",
      ">Installieren<",
      "Spieler 1",
      "Feuerrate",
      "Schaden",
      "Gegner · Sky Captain",
      "Gesperrt",
    ]) {
      expect(html, text).toContain(text);
    }
    // Proper nouns of the original stay.
    expect(html).toContain("Urban Jungle");
    for (const english of [">LOAD GAME<", "Firing rate", "Locked", ">Install<"]) {
      expect(html, english).not.toContain(english);
    }
  });

  test("the dialogs' own text follows", () => {
    setLocale("de");
    expect(connectionTypes()).toEqual(["Internet-Lobby", "Internet-Raumcode"]);
    // An empty slot: the load is refused, in German.
    const refused = runSaveLoad("load", loadSaveFile(), 0, "", newGameConfig());
    expect(refused.box?.text).toBe("Kein gültiger Spielstand.");
    expect(refused.box?.caption).toBe("Spiel laden");
    expect(t("save.nameRequired")).toBe("Bitte einen Namen eingeben.");
  });
});
