// PREFERENCES. The original's options dialog (template 0x65,
// options_dialog.c 0x00402030) lists Display Mode, FullScreen, Texture
// Coloring, Processor Select and the 3DFX options beside Controller
// Configuration and Audio. In a browser only FullScreen, the controls and the
// audio mean anything, and until 2026-12-06 Metropolis drew the rest greyed
// (fcop-fidelity.md F12). By the owner's decision of that day the dead
// controls are gone and the dialog is laid out for what it does: a Display
// group (Fullscreen, HD textures, Bloom, since 2026-12-12 the enhanced weapon
// effects of ADR-007, since 2026-12-22 the unit shadows of ADR-008), the two sub-dialogs' buttons, and the "Game rules" group with
// the owner's five extra-weapon switches (F23; all off by default, the
// original's Precinct Assault; in the networked lobby only the host may change
// them). The template still gives the dialog's size, font and the Ok / Cancel
// row. The language is not here: it is a switch on the front end itself
// (frontend/Screen.tsx).
//
// As the original's: Ok writes the pending choices, Cancel and Escape leave.

import { useState } from "preact/hooks";
import type { AudioEngine } from "../../audio/engine";
import { t } from "../../i18n/locale";
import type { Binding } from "../../input/bindings";
import {
  loadBloomPref,
  loadFxPlusPref,
  loadShadowsPref,
  loadTexPref,
  saveBloomPref,
  saveFxPlusPref,
  saveShadowsPref,
  saveTexPref,
  type TexPref,
} from "../../render/texVariants";
import { FE_DIALOGS } from "../frontend/frontendData.generated";
import { EXTRA_WEAPONS } from "../frontend/model";
import { dialogLayout, W9Button, W9Check, W9Group, W9Window } from "../win9x/Win9x";
import { AudioDialog } from "./AudioDialog";
import { ControlsDialog } from "./ControlsDialog";

const D = FE_DIALOGS.options;

/** The Display group and its switches in two columns, in the dialog's units. */
export const DISPLAY_GROUP_DLU: readonly number[] = [7, 7, 262, 55];
export const FULLSCREEN_DLU: readonly number[] = [14, 20, 112, 10];
export const HD_TEXTURES_DLU: readonly number[] = [14, 33, 112, 10];
export const BLOOM_DLU: readonly number[] = [14, 46, 112, 10];
export const FX_PLUS_DLU: readonly number[] = [140, 20, 122, 10];
export const SHADOWS_DLU: readonly number[] = [140, 33, 122, 10];
/** Controller Configuration and Audio, under the group. */
export const CONTROLS_BUTTON_DLU: readonly number[] = [7, 65, 128, 14];
export const AUDIO_BUTTON_DLU: readonly number[] = [141, 65, 128, 14];
/** The game rules: a group over Ok / Cancel, three switches a row. */
export const RULES_GROUP_DLU: readonly number[] = [7, 83, 262, 40];
/** Where switch `i` (EXTRA_WEAPONS order) sits, in the dialog's units. */
export function extraSwitchDlu(i: number): readonly number[] {
  return [14 + (i % 3) * 86, 96 + Math.floor(i / 3) * 13, 80, 10];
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
  /** Ok with a changed shadows switch (persisted already). */
  onShadows?(enabled: boolean): void;
  /** Ok with a changed enhanced-effects switch (persisted already). */
  onFxPlus?(enabled: boolean): void;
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
  const [shadows, setShadows] = useState<boolean>(loadShadowsPref);
  const [fxPlus, setFxPlus] = useState<boolean>(loadFxPlusPref);
  const [sub, setSub] = useState<"controls" | "audio" | null>(null);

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
    if (shadows !== loadShadowsPref()) {
      saveShadowsPref(shadows);
      props.onShadows?.(shadows);
    }
    if (fxPlus !== loadFxPlusPref()) {
      saveFxPlusPref(fxPlus);
      props.onFxPlus?.(fxPlus);
    }
    if (props.rules && !props.rulesLocked && extra !== props.rules.extraWeapons) {
      props.onRules?.({ extraWeapons: extra });
    }
    props.onClose();
  };

  return (
    <>
      <W9Window layout={L} label={t("options.label")} onCancel={props.onClose}>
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
        <W9Check
          rect={L.at(FX_PLUS_DLU)}
          text={t("options.fxPlus")}
          checked={fxPlus}
          onChange={setFxPlus}
        />
        <W9Check
          rect={L.at(SHADOWS_DLU)}
          text={t("options.shadows")}
          checked={shadows}
          onChange={setShadows}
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
      </W9Window>
      {sub === "controls" ? (
        <ControlsDialog onClose={() => setSub(null)} onControls={props.onControls} />
      ) : null}
      {sub === "audio" ? <AudioDialog audio={props.audio} onClose={() => setSub(null)} /> : null}
    </>
  );
}
