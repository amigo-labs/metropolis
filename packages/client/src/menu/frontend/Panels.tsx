// The front end's three pickers as HTML (ui.md "The pickers"): the arena list,
// each player's loadout and difficulty, and the Sky Captain's level. The
// original draws them as bitmaps -- a map of Los Angeles with six regions,
// arrows beside weapon pictures, chevrons beside a number; by the owner's
// decision of 2026-12-06 Metropolis shows the same choices as text and real
// buttons, in the dialogs' colours (win9x.css), so they read at any size and
// take the keyboard.
//
// Nothing here decides anything: every button fires the panel the original's
// picture sat on (model.ts `activate`), so the gates, the sounds, the lobby's
// messages and the saved config are the model's as before. Hook-free, a pure
// function of the screen, like Screen.tsx.

import { GUNS, HEAVIES, SPECIALS, type WeaponDef } from "@metropolis/sim";
import { FE_PA_MAPS, FE_PORTRAITS } from "./frontendData.generated";
import {
  entryWeapon,
  type FeScreen,
  FLAG_DISABLED,
  FLAG_HIDDEN,
  type GroupRole,
  LEVELS,
  menuSelection,
  panelFlags,
  simIndexOf,
} from "./model";
import type { FeGroup } from "./types";

const PICTURE_BASE = "/ui/frontend/";

/** Fires panel `index` of the group in `role` (index.ts hands it to the model). */
export type Activate = (role: GroupRole, index: number) => void;

/** The groups Panels.tsx draws instead of their bitmaps. */
export function isHtmlGroup(key: string): boolean {
  return (
    key === "column_left" || key === "column_right" || key === "sky_captain" || key === "radio_pa"
  );
}

const SIM_LISTS: readonly (readonly WeaponDef[])[] = [GUNS, HEAVIES, SPECIALS];
const SLOT_NAMES: readonly string[] = ["Gun", "Heavy", "Special"];
const DIFFICULTY_NAMES: readonly string[] = ["Hard", "Normal", "Easy"];

/** A 0..100 bar length for `value` against the largest in the catalogue, on a log scale. */
export function barPercent(value: number, max: number): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.round(Math.max(4, Math.min(100, (Math.log1p(value) / Math.log1p(max)) * 100)));
}

let maxRate = 0;
let maxDamage = 0;
for (const list of SIM_LISTS) {
  for (const w of list) {
    if (w.cooldownTicks > 0) maxRate = Math.max(maxRate, 1 / w.cooldownTicks);
    maxDamage = Math.max(maxDamage, w.damage);
  }
}

/** The sim's weapon behind a column's entry, or null when the sim lacks it. */
function weaponOf(slot: number, entry: number): WeaponDef | null {
  const i = simIndexOf(slot, entry);
  return i >= 0 ? SIM_LISTS[slot][i] : null;
}

function Step(props: { label: string; glyph: string; disabled: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      class="fp-step"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      {props.glyph}
    </button>
  );
}

function Bar(props: { label: string; percent: number; kind: string }) {
  return (
    <div class="fp-stat">
      <span class="fp-stat-name">{props.label}</span>
      <span class="fp-bar" role="img" aria-label={`${props.label} ${props.percent} of 100`}>
        <span class={`fp-bar-fill fp-bar-fill--${props.kind}`} style={`width:${props.percent}%`} />
      </span>
    </div>
  );
}

/**
 * One player's column: the three weapon slots and the difficulty. The other
 * side's column in a lobby is read-only (its panels are hidden, 0x0040c430).
 */
export function LoadoutPanel(props: {
  screen: FeScreen;
  role: "left" | "right";
  group: FeGroup;
  onActivate: Activate;
}) {
  const { screen, role, group } = props;
  const which = role === "left" ? 0 : 1;
  const locked = (panelFlags(screen, group, 0) & (FLAG_HIDDEN | FLAG_DISABLED)) !== 0;
  const waiting = menuSelection(screen, group, 10) >= 0;
  const difficulty = menuSelection(screen, group, 6);
  const portrait = which === 0 ? FE_PORTRAITS.left.pa : FE_PORTRAITS.right.pa;
  const rows = [];
  for (let slot = 0; slot < 3; slot++) {
    const entry = menuSelection(screen, group, slot);
    const icon = group.menus[slot].entries[entry];
    const w = weaponOf(slot, entry);
    const name = entryWeapon(slot, entry);
    rows.push(
      <div class="fp-weapon" key={slot} data-fe={`${group.key}:slot${slot}`}>
        {icon ? (
          <img
            class="fp-weapon-icon"
            src={`${PICTURE_BASE}${icon.file}`}
            alt=""
            width={icon.w}
            height={icon.h}
            draggable={false}
          />
        ) : null}
        <div class="fp-weapon-body">
          <div class="fp-weapon-head">
            <span class="fp-slot">{SLOT_NAMES[slot]}</span>
            <span class="fp-weapon-name" title={w?.blurb}>
              {name}
            </span>
          </div>
          <Bar
            label="Firing rate"
            kind="rate"
            percent={w && w.cooldownTicks > 0 ? barPercent(1 / w.cooldownTicks, maxRate) : 0}
          />
          <Bar label="Damage" kind="damage" percent={w ? barPercent(w.damage, maxDamage) : 0} />
        </div>
        <div class="fp-weapon-steps">
          <Step
            label={`Previous ${SLOT_NAMES[slot].toLowerCase()} weapon`}
            glyph="◀"
            disabled={locked}
            onPress={() => props.onActivate(role, slot + 3)}
          />
          <Step
            label={`Next ${SLOT_NAMES[slot].toLowerCase()} weapon`}
            glyph="▶"
            disabled={locked}
            onPress={() => props.onActivate(role, slot)}
          />
        </div>
      </div>,
    );
  }
  return (
    <section
      class={`w9 fp fp-loadout${locked ? " is-locked" : ""}`}
      aria-label={`Player ${which + 1} loadout`}
      data-fe={group.key}
      style={`left:${group.origin[0]}px;top:${group.origin[1]}px`}
    >
      <div class="fp-side">
        <div class="fp-title">
          Player {which + 1}
          {waiting ? <span class="fp-waiting"> · Waiting</span> : null}
        </div>
        <img
          class="fp-portrait"
          src={`${PICTURE_BASE}${portrait.file}`}
          alt=""
          width={portrait.w}
          height={portrait.h}
          draggable={false}
        />
        <div class="fp-pick">
          <Step
            label="Previous difficulty"
            glyph="◀"
            disabled={locked}
            onPress={() => props.onActivate(role, 7)}
          />
          <span class="fp-pick-value" data-fe={`${group.key}:difficulty`}>
            {DIFFICULTY_NAMES[difficulty] ?? ""}
          </span>
          <Step
            label="Next difficulty"
            glyph="▶"
            disabled={locked}
            onPress={() => props.onActivate(role, 6)}
          />
        </div>
      </div>
      <div class="fp-weapons">{rows}</div>
    </section>
  );
}

/** The Sky Captain's line for a level: the picture's caption without its speaker. */
function taunt(group: FeGroup, level: number): string {
  const label = group.menus[1]?.entries[level]?.label ?? "";
  return label.replace(/^Sky Captain:\s*/, "");
}

/** The solo opponent: the Sky Captain's level on the picked arena. */
export function LevelPanel(props: { screen: FeScreen; group: FeGroup; onActivate: Activate }) {
  const { screen, group } = props;
  const c = screen.config;
  const level = c.subpick[c.pick0];
  const reached = Math.min(LEVELS - 1, c.paLevel[c.pick0]);
  const pips = [];
  for (let i = 0; i < LEVELS; i++) {
    const cls = i === level ? " is-picked" : i <= reached ? " is-open" : "";
    pips.push(<span key={i} class={`fp-pip${cls}`} />);
  }
  return (
    <section
      class="w9 fp fp-level"
      aria-label="Opponent"
      data-fe={group.key}
      style={`left:${group.origin[0]}px;top:${group.origin[1]}px`}
    >
      <div class="fp-title">Opponent · Sky Captain</div>
      <p class="fp-taunt">“{taunt(group, level)}”</p>
      <div class="fp-level-row">
        <span class="fp-label">Level</span>
        <div class="fp-pick">
          <Step
            label="Lower level"
            glyph="◀"
            disabled={level <= 0}
            onPress={() => props.onActivate("right", 1)}
          />
          <span class="fp-pick-value fp-pick-value--num" data-fe="sky_captain:level">
            {level + 1}
          </span>
          <Step
            label="Higher level"
            glyph="▶"
            disabled={level >= c.paLevel[c.pick0]}
            onPress={() => props.onActivate("right", 0)}
          />
        </div>
        <span class="fp-pips" aria-hidden="true">
          {pips}
        </span>
      </div>
      <p class="fp-hint">
        {c.paLevel[c.pick0] > 9
          ? "Arena completed: every level is open."
          : `Win at level ${reached + 1} to open the next one.`}
      </p>
    </section>
  );
}

/** The arena list: one button per Precinct Assault map, the pick lit. */
export function MapPanel(props: { screen: FeScreen; group: FeGroup; onActivate: Activate }) {
  const { screen, group } = props;
  const c = screen.config;
  const joiner = screen.net !== null && !screen.net.hosting;
  const rows = [];
  let replay = -1;
  for (let i = 0; i < group.panels.length; i++) {
    const p = group.panels[i];
    const f = panelFlags(screen, group, i);
    if (p.callback === "frontend_panel_replay") {
      if (!(f & FLAG_DISABLED)) replay = i;
      continue;
    }
    if (p.callback !== "frontend_panel_radio") continue;
    const row = FE_PA_MAPS[p.ordinal];
    if (!row) continue;
    const hidden = (f & FLAG_HIDDEN) !== 0;
    const picked = p.ordinal === c.pick0;
    const done = c.paLevel[p.ordinal] > 9;
    rows.push(
      <button
        type="button"
        key={p.ordinal}
        class={`fp-map${picked ? " is-picked" : ""}`}
        aria-pressed={picked}
        disabled={hidden}
        data-fe={`${group.key}:${i}`}
        onClick={() => props.onActivate("radio", i)}
      >
        <span class="fp-map-name">{hidden ? "Locked" : row.name}</span>
        <span class="fp-map-state">
          {hidden
            ? "Complete the other arenas"
            : done
              ? "Completed"
              : `Level ${Math.min(LEVELS, c.paLevel[p.ordinal] + 1)}`}
        </span>
      </button>,
    );
  }
  return (
    <section
      class="w9 fp fp-maps"
      aria-label="Arena"
      data-fe={group.key}
      style={`left:${group.origin[0]}px;top:${group.origin[1]}px`}
    >
      <div class="fp-title">
        Arena
        {joiner ? <span class="fp-waiting"> · The host picks</span> : null}
        {replay >= 0 ? (
          <button
            type="button"
            class="fp-replay"
            onClick={() => props.onActivate("radio", replay)}
            title="Replay this arena's closing movie"
          >
            ▶ Movie
          </button>
        ) : null}
      </div>
      <div class="fp-map-list">{rows}</div>
    </section>
  );
}
