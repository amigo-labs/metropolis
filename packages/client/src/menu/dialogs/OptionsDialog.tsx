// PREFERENCES. The original's options dialog (template 0x65,
// options_dialog.c 0x00402030) lists Display Mode, FullScreen, Texture
// Coloring, Processor Select and the 3DFX options beside Controller
// Configuration and Audio. In a browser only FullScreen, the controls and the
// audio mean anything, and until 2026-12-06 Metropolis drew the rest greyed
// (fcop-fidelity.md F12). By the owner's decision of that day the dead
// controls are gone and the dialog is laid out for what it does: a Display
// group (Fullscreen, HD textures, Bloom), the two sub-dialogs' buttons, and
// the "Game rules" group with the owner's five extra-weapon switches (F23;
// all off by default, the original's Precinct Assault; in the networked lobby
// only the host may change them). The template still gives the dialog's size,
// font and the Ok / Cancel row. Under the two buttons sits Metropolis' Language
// list (Automatic / English / Deutsch, i18n/locale.ts).
//
// As the original's: Ok writes the pending choices, Cancel and Escape leave.

import { useState } from "preact/hooks";
import type { AudioEngine } from "../../audio/engine";
import type { LocalePreference } from "../../i18n/i18n";
import { loadLocalePref, localeOfPref, saveLocalePref, setLocale, t } from "../../i18n/locale";
import type { Binding } from "../../input/bindings";
import {
  loadBloomPref,
  loadTexPref,
  saveBloomPref,
  saveTexPref,
  type TexPref,
} from "../../render/texVariants";
import { FE_DIALOGS } from "../frontend/frontendData.generated";
import { EXTRA_WEAPONS } from "../frontend/model";
import {
  dialogLayout,
  W9Button,
  W9Check,
  W9Combo,
  W9Group,
  W9Static,
  W9Window,
} from "../win9x/Win9x";
import { AudioDialog } from "./AudioDialog";
import { ControlsDialog } from "./ControlsDialog";

const D = FE_DIALOGS.options;

/** The Display group and its three switches, in the dialog's units. */
export const DISPLAY_GROUP_DLU: readonly number[] = [7, 7, 125, 56];
export const FULLSCREEN_DLU: readonly number[] = [14, 20, 112, 10];
export const HD_TEXTURES_DLU: readonly number[] = [14, 33, 112, 10];
export const BLOOM_DLU: readonly number[] = [14, 46, 112, 10];
/** Controller Configuration and Audio, beside the group. */
export const CONTROLS_BUTTON_DLU: readonly number[] = [146, 12, 123, 14];
export const AUDIO_BUTTON_DLU: readonly number[] = [146, 32, 123, 14];
/** The language: its label and its list, under the two buttons. */
export const LANGUAGE_LABEL_DLU: readonly number[] = [146, 54, 40, 8];
export const LANGUAGE_LIST_DLU: readonly number[] = [188, 51, 81, 48];
/** The list's rows in order; the two languages are named in themselves. */
export const LANGUAGE_PREFS: readonly LocalePreference[] = ["auto", "en", "de"];
export function languageNames(): readonly string[] {
  return [t("options.language.auto"), "English", "Deutsch"];
}
/** The game rules: a group over Ok / Cancel, three switches a row. */
export const RULES_GROUP_DLU: readonly number[] = [7, 70, 262, 40];
/** Where switch `i` (EXTRA_WEAPONS order) sits, in the dialog's units. */
export function extraSwitchDlu(i: number): readonly number[] {
  return [14 + (i % 3) * 86, 83 + Math.floor(i / 3) * 13, 80, 10];
}

export interface GameRules {
  /** The extra-weapons mask (EXTRA_*). */
  readonly extraWeapons: number;
}

export function OptionsDialog(props: {
  audio: AudioEngine;
  onClose(): void;
  onTexPref(pref: TexPref): void;
  /** Ok with a changed Bloom switch (persisted already). */
  onBloom?(enabled: boolean): void;
  onControls?(tables: Binding[][]): void;
  /** The game rules as they stand; absent hides the group. */
  rules?: GameRules;
  /** The joiner's lobby: shown, not changed (the host sets the rules). */
  rulesLocked?: boolean;
  /** Ok with changed rules. */
  onRules?(rules: GameRules): void;
}) {
  const L = dialogLayout(D);
  const [extra, setExtra] = useState<number>(() => props.rules?.extraWeapons ?? 0);
  const [full, setFull] = useState<boolean>(() => !!document.fullscreenElement);
  const [hd, setHd] = useState<boolean>(() => loadTexPref() === "hd");
  const [bloom, setBloom] = useState<boolean>(loadBloomPref);
  const [sub, setSub] = useState<"controls" | "audio" | null>(null);
  const [lang, setLang] = useState<LocalePreference>(loadLocalePref);
  const [langOpen, setLangOpen] = useState(false);

  const ok = (): void => {
    // Ok writes the pending pair; the browser can apply full screen at once,
    // inside the click that asked for it.
    if (full && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (!full && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    const pref: TexPref = hd ? "hd" : "original";
    if (pref !== loadTexPref()) {
      saveTexPref(pref);
      props.onTexPref(pref);
    }
    if (bloom !== loadBloomPref()) {
      saveBloomPref(bloom);
      props.onBloom?.(bloom);
    }
    if (props.rules && !props.rulesLocked && extra !== props.rules.extraWeapons) {
      props.onRules?.({ extraWeapons: extra });
    }
    if (lang !== loadLocalePref()) {
      // Before onClose: closing re-renders the menu, now in the new language.
      saveLocalePref(lang);
      setLocale(localeOfPref(lang));
    }
    props.onClose();
  };

  return (
    <>
      <W9Window
        layout={L}
        label={t("options.label")}
        onKeyDown={(e) => {
          if (e.key === "Escape") props.onClose();
        }}
      >
        <W9Group rect={L.at(DISPLAY_GROUP_DLU)} text={t("options.display")} />
        <W9Check
          rect={L.at(FULLSCREEN_DLU)}
          text={L.text(1012)}
          checked={full}
          onChange={setFull}
        />
        <W9Check
          rect={L.at(HD_TEXTURES_DLU)}
          text={t("options.hdTextures")}
          checked={hd}
          onChange={setHd}
        />
        <W9Check
          rect={L.at(BLOOM_DLU)}
          text={t("options.bloom")}
          checked={bloom}
          onChange={setBloom}
        />
        <W9Button
          rect={L.at(CONTROLS_BUTTON_DLU)}
          text={L.text(1099)}
          onClick={() => setSub("controls")}
        />
        <W9Button
          rect={L.at(AUDIO_BUTTON_DLU)}
          text={L.text(1100)}
          onClick={() => setSub("audio")}
        />
        {props.rules ? (
          <>
            <W9Group rect={L.at(RULES_GROUP_DLU)} text={t("options.rules")} />
            {EXTRA_WEAPONS.map((x, i) => {
              const mask = props.rulesLocked ? (props.rules?.extraWeapons ?? 0) : extra;
              return (
                <W9Check
                  key={x.bit}
                  rect={L.at(extraSwitchDlu(i))}
                  text={x.name}
                  checked={(mask & x.bit) !== 0}
                  disabled={props.rulesLocked}
                  onChange={(on) => setExtra(on ? extra | x.bit : extra & ~x.bit)}
                />
              );
            })}
          </>
        ) : null}
        <W9Button rect={L.rect(1001)} text={L.text(1001)} isDefault autoFocus onClick={ok} />
        <W9Button rect={L.rect(1002)} text={L.text(1002)} onClick={props.onClose} />
        {/* Last, so its open list lies over the controls below it. */}
        <W9Static rect={L.at(LANGUAGE_LABEL_DLU)} text={t("options.language")} />
        <W9Combo
          rect={L.at(LANGUAGE_LIST_DLU)}
          items={languageNames()}
          selected={LANGUAGE_PREFS.indexOf(lang)}
          open={langOpen}
          label={t("options.language")}
          lineHeight={13}
          onToggle={() => setLangOpen(!langOpen)}
          onPick={(i) => {
            setLang(LANGUAGE_PREFS[i] ?? "auto");
            setLangOpen(false);
          }}
        />
      </W9Window>
      {sub === "controls" ? (
        <ControlsDialog onClose={() => setSub(null)} onControls={props.onControls} />
      ) : null}
      {sub === "audio" ? <AudioDialog audio={props.audio} onClose={() => setSub(null)} /> : null}
    </>
  );
}
