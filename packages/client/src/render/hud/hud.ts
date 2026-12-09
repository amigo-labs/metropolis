// The in-match HUD on the original's layout (RE hud.json; src/game/frame/draw.c
// 1340-1542, hud_weapons.c): the armour gauge with its colour ramp and blink,
// the badge, the three weapon icons with their magazine counts, the
// score plate ("%03ld", flashing while an outpost is affordable), the tanks/jets
// counts ("%02ld/%02ld"), the opponent's row and gauge, the Sky Captain's level
// ("L%02d"), the lock reticle (its beam is drawn in the scene, render/lockBeam.ts).
// The radar is render/hud/radar.ts; the camera caption render/hud/caption.ts.
//
// Laid out in the original's 640 x 480 space (hudLayout.ts: the 4:3 box,
// left/right halves anchored to the edges) and built from HTML (hudDom.ts), so
// it is rasterised at the display's own pixels at any window size: the numbers
// are text in the cockpit face in the original's text colours, the plates and
// gauges are boxes, the badge is Metropolis' own shield in the FUTURE COP
// badge's place. The weapon icons stay the original's atlas page 11 and the
// reticle its page 9. Every element is written only when the value it shows
// changes (blinks change on the 300 Hz frame clock's bits 6 and 7, so at most
// every 64 ticks). Raw DOM, no allocation per frame: every colour and class
// string is built once, numbers are written digit by digit (docs/specs/ui.md
// §1, AGENTS.md renderer rule 1).
//
// It reads the snapshots and nothing else (renderer rule 4).

import "../../ui/cockpit.css";
import "./hud.css";
import {
  MATCH_SLOT_AMMO_GUN,
  MATCH_SLOT_AMMO_HEAVY,
  MATCH_SLOT_AMMO_SPECIAL,
  MATCH_SLOT_HP_FRAC,
  MATCH_SLOT_INVULN,
  MATCH_SLOT_ISSUED_GUN,
  MATCH_SLOT_ISSUED_HEAVY,
  MATCH_SLOT_ISSUED_SPECIAL,
  MATCH_SLOT_OUTPOSTS,
  MATCH_SLOT_POINTS,
  MATCH_SLOT_POWER,
  MATCH_SLOT_RESPAWN_TICKS,
  MATCH_WARDEN_DIFFICULTY,
  matchSlotOffset,
} from "@metropolis/sim";
import type * as THREE from "three";
import type { FxFlash } from "../../effects/records";
import { ARENA_PRESENTATION, HUD } from "../fcopPresentation.generated";
import { sideOfTeam, sideTextColour } from "../sides";
import { hudReticles } from "./hudArt";
import {
  type HudGroup,
  type HudNumber,
  hudBadge,
  hudBox,
  hudColour,
  hudGauge,
  hudGroup,
  hudNumber,
  TEXT_CSS,
} from "./hudDom";
import { hudScale } from "./hudLayout";
import {
  countTanksJets,
  gaugeDimmed,
  gaugeInvulnerable,
  gaugeValue,
  iconLit,
  scoreColour,
  upperCount,
  upperCountColour,
} from "./hudRules";
import { createMapOverlay, type MapOverlay, type MapOverlayOptions } from "./mapOverlay";
import { createRadar, type Radar } from "./radar";
import { armScreenFlash, createScreenFlash, stepScreenFlash } from "./screenFlash";

export interface MatchHudOptions {
  /** The arena: its sides, its reticle, its radar markers. */
  readonly mapId: string;
  /**
   * Whether the opponent is a second player over the network (the original's
   * two-player game): then the other player's gauge stands where the Sky
   * Captain's would, and no level caption is drawn.
   */
  readonly online: boolean;
  /** The map screen's bar: what its two buttons do. */
  readonly map?: MapOverlayOptions;
}

export interface MatchHud {
  /**
   * Draws what changed. `clock` is the 300 Hz frame clock (sim tick x 10); the
   * radar takes the local X1-Alpha's interpolated pose (sim frame, radians)
   * and `prev`, the snapshot the last tick began from (its registry).
   */
  refresh(
    match: Float32Array,
    snapshot: Float32Array,
    count: number,
    prev: Float32Array,
    prevCount: number,
    clock: number,
    selfX: number,
    selfY: number,
    facing: number,
  ): void;
  /**
   * The lock's reticle (hud_draw_lock_beam): the arena's 32 px reticle centred
   * on the target's projected point, half alpha. The beam is drawn in the scene
   * (render/lockBeam.ts). Three frame, metres. `active` false clears it.
   */
  drawLock(
    camera: THREE.PerspectiveCamera,
    active: boolean,
    tx: number,
    ty: number,
    tz: number,
  ): void;
  /**
   * `mission_flash_near` for this viewport (screenFlash.ts): an install with a
   * `flash` at `distWu` world units (octagonal) from this view's player.
   */
  flash(flash: FxFlash, distWu: number): void;
  /** The radar; the map screen writes its overview state (radar.ts). */
  readonly radar: Radar;
  /** The map screen's arrows and rings over the top-down window (mapOverlay.ts). */
  readonly map: MapOverlay;
  /** Re-places every element for a viewport (CSS px). */
  layout(vw: number, vh: number): void;
  destroy(): void;
}

/** Class names, built once: a weapon icon lit and unlit, a text plate. */
const ICON_LIT = "mhud-icon";
const ICON_UNLIT = "mhud-icon is-unlit";
const PLATE = "mhud-t mhud-plate";

/** The magazine each slot fires from: block B while powered, else block A. */
const AMMO_FIELDS = [MATCH_SLOT_AMMO_GUN, MATCH_SLOT_AMMO_HEAVY, MATCH_SLOT_AMMO_SPECIAL];
/** The issued magazine, block A, whether or not the slot is powered. */
const ISSUED_FIELDS = [MATCH_SLOT_ISSUED_GUN, MATCH_SLOT_ISSUED_HEAVY, MATCH_SLOT_ISSUED_SPECIAL];

/** Builds the HUD for one player slot. */
export function createMatchHud(
  slot: number,
  opts: MatchHudOptions,
  parent: HTMLElement = document.body,
): MatchHud {
  // The screen flash's strip: a sibling under the HUD, so its additive blend
  // reaches the frame (a child of the HUD's stacking context would blend with
  // the HUD's own transparent layer only).
  const screenFlash = createScreenFlash(parent);
  const root = document.createElement("div");
  root.className = "mhud";
  parent.appendChild(root);
  // First, so the HUD draws over the map screen's marks, as the original's does.
  const map = createMapOverlay(opts.mapId, root, opts.map);
  const reticles = hudReticles();
  const other = slot === 0 ? 1 : 0;
  const ownColour = sideTextColour(sideOfTeam(opts.mapId, slot));
  const otherColour = sideTextColour(sideOfTeam(opts.mapId, other));
  const reticleCol = ARENA_PRESENTATION[opts.mapId]?.reticle ?? 0;

  // Bottom-left: gauge, badge, weapons. Bottom-right: opponent gauge, badge,
  // level. Top-right: the score and counts rows. (640 units.)
  const left = hudGroup(root, 0, 336, 304, 144);
  const right = hudGroup(root, 560, 336, 80, 144);
  const top = hudGroup(root, 552, 0, 88, 100);
  const groups: HudGroup[] = [left, right, top];
  const radar = createRadar(root, opts.mapId, slot, opts.online);

  // --- bottom left -------------------------------------------------------------
  const g = HUD.gauge;
  const ownGauge = hudGauge(left, g.own.backing, g.own.ticks, g.invulnerable.backing[0]);
  hudBadge(left, HUD.badge.own[0], HUD.badge.own[1]);
  const icons: HTMLDivElement[] = [];
  const lower: HudNumber[] = [];
  const upper: HudNumber[] = [];
  const upperEl: HTMLDivElement[] = [];
  const upperColour: ((colour: number) => void)[] = [];
  const iconLitNow = [false, false, false];
  const upperShown = [false, false, false];
  for (let w = 0; w < 3; w++) {
    const s = HUD.weapons[w];
    const icon = hudBox(left, ICON_UNLIT, s.box[0], s.box[1], s.box[2], s.box[3]);
    icon.style.backgroundPosition = `${-s.icon[0]}px ${-s.icon[1]}px`;
    icons.push(icon);
    const lo = hudBox(left, "mhud-t", s.lower[0], s.lower[1]);
    lo.style.color = TEXT_CSS[HUD.lowerCountColour];
    lower.push(hudNumber(lo, 4));
    const up = hudBox(left, "mhud-t", s.upper[0], s.upper[1]);
    up.style.visibility = "hidden";
    upper.push(hudNumber(up, 4));
    upperEl.push(up);
    upperColour.push(hudColour(up));
  }

  // --- bottom right ------------------------------------------------------------
  const theirGauge = hudGauge(right, g.opponent.backing, g.opponent.ticks);
  hudBadge(right, HUD.badge.opponent[0], HUD.badge.opponent[1]);
  const levelEl = hudBox(right, "mhud-t", HUD.level.text[0], HUD.level.text[1]);
  levelEl.style.color = TEXT_CSS[HUD.level.colour];
  levelEl.style.visibility = "hidden";
  levelEl.appendChild(document.createTextNode("L"));
  const levelNo = hudNumber(levelEl, 2);
  let levelShown = false;

  // --- top right ---------------------------------------------------------------
  // The four-digit plate grows to the left (hud.json score plate4): the plates
  // hang on their right edge.
  const scoreRow = (plate: readonly number[]): HTMLDivElement =>
    hudBox(top, PLATE, plate[0], plate[1], plate[2], plate[3]);
  const wideDx = `${HUD.score.plate4[0] - top.x}px`;
  const wideW = `${HUD.score.plate4[2]}px`;
  const narrowDx = `${HUD.score.plate[0] - top.x}px`;
  const narrowW = `${HUD.score.plate[2]}px`;
  const countsRow = (plate: readonly number[]): [HTMLDivElement, HudNumber, HudNumber] => {
    const el = hudBox(top, PLATE, plate[0], plate[1], plate[2], plate[3]);
    const tanks = hudNumber(el, 2);
    el.appendChild(document.createTextNode("/"));
    return [el, tanks, hudNumber(el, 2)];
  };
  const ownScoreEl = scoreRow(HUD.score.plate);
  const ownScoreNo = hudNumber(ownScoreEl, 5);
  const ownScoreColour = hudColour(ownScoreEl);
  const [ownCountsEl, ownTanks, ownJets] = countsRow(HUD.counts.plate);
  ownCountsEl.style.color = TEXT_CSS[ownColour];
  const theirScoreEl = scoreRow(HUD.opponent.scorePlate);
  const theirScoreNo = hudNumber(theirScoreEl, 5);
  theirScoreEl.style.color = TEXT_CSS[otherColour];
  const [theirCountsEl, theirTanks, theirJets] = countsRow(HUD.opponent.countsPlate);
  theirCountsEl.style.color = TEXT_CSS[otherColour];
  const scoreWide = [false, false];
  const widen = (el: HTMLDivElement, i: number, wide: boolean): void => {
    if (scoreWide[i] === wide) return;
    scoreWide[i] = wide;
    el.style.left = wide ? wideDx : narrowDx;
    el.style.width = wide ? wideW : narrowW;
  };

  // The lock: a full-viewport overlay at the display's pixels, cleared and
  // drawn per frame while a lock stands (the target moves every frame).
  const lockEl = document.createElement("canvas");
  lockEl.className = "mhud-lock";
  root.appendChild(lockEl);
  const lockCtx = lockEl.getContext("2d") as CanvasRenderingContext2D;
  let lockDrawn = false;
  let viewW = 1;
  let viewH = 1;
  let dpr = 1;
  const counts = new Int32Array(2);

  return {
    radar,
    map,
    flash(flash, distWu) {
      armScreenFlash(screenFlash, flash, distWu);
    },
    refresh(match, snapshot, count, prev, prevCount, clock, selfX, selfY, facing) {
      const mine = matchSlotOffset(slot);
      const theirs = matchSlotOffset(other);
      const respawn = match[mine + MATCH_SLOT_RESPAWN_TICKS] | 0;
      const down = respawn > 0;
      // mission_draw_hud's flash arm: frozen while the down timer runs.
      stepScreenFlash(screenFlash, clock, down);
      const hp = down ? 0 : match[mine + MATCH_SLOT_HP_FRAC];
      const power = match[mine + MATCH_SLOT_POWER] | 0;

      // --- bottom left -----------------------------------------------------
      const blue = !down && gaugeInvulnerable(match[mine + MATCH_SLOT_INVULN], clock);
      ownGauge.shift(blue);
      ownGauge.set(gaugeValue(hp), gaugeDimmed(hp, clock), blue, true);
      const blink = upperCountColour(clock);
      for (let w = 0; w < 3; w++) {
        const powered = (power & (1 << w)) !== 0;
        // Lower: the issued magazine, block A; upper: block B while it holds
        // rounds (hud.json weapons.lower_count / upper_count).
        lower[w].set(match[mine + ISSUED_FIELDS[w]] | 0, 0);
        const b = upperCount(powered, match[mine + AMMO_FIELDS[w]] | 0);
        if (b > 0 !== upperShown[w]) {
          upperShown[w] = b > 0;
          upperEl[w].style.visibility = b > 0 ? "visible" : "hidden";
        }
        if (b > 0) {
          upper[w].set(b, 0);
          upperColour[w](blink);
        }
        const lit = iconLit(powered, clock);
        if (lit !== iconLitNow[w]) {
          iconLitNow[w] = lit;
          icons[w].className = lit ? ICON_LIT : ICON_UNLIT;
        }
      }

      // --- bottom right ----------------------------------------------------
      const level = opts.online ? 0 : match[MATCH_WARDEN_DIFFICULTY] | 0;
      const theirDown = (match[theirs + MATCH_SLOT_RESPAWN_TICKS] | 0) > 0;
      const theirHp = theirDown ? 0 : match[theirs + MATCH_SLOT_HP_FRAC];
      // Not drawn while its X1 (or the Sky Captain) is down: hp <= 0.
      theirGauge.set(gaugeValue(theirHp), gaugeDimmed(theirHp, clock), false, theirHp > 0);
      if (level > 0 !== levelShown) {
        levelShown = level > 0;
        levelEl.style.visibility = levelShown ? "visible" : "hidden";
      }
      if (levelShown) levelNo.set(level, 2);

      // --- top right -------------------------------------------------------
      const ownScore = match[mine + MATCH_SLOT_POINTS] | 0;
      const theirScore = match[theirs + MATCH_SLOT_POINTS] | 0;
      const claimed =
        (match[mine + MATCH_SLOT_OUTPOSTS] | 0) + (match[theirs + MATCH_SLOT_OUTPOSTS] | 0);
      widen(ownScoreEl, 0, ownScore >= 1000);
      ownScoreNo.set(ownScore, 3);
      ownScoreColour(scoreColour(ownScore, ownColour, claimed, clock));
      countTanksJets(snapshot, count, slot, counts);
      ownTanks.set(counts[0], 2);
      ownJets.set(counts[1], 2);
      // The opponent's row, one viewport always (draw.c:1460): its score is in
      // its own colour and never flashes.
      widen(theirScoreEl, 1, theirScore >= 1000);
      theirScoreNo.set(theirScore, 3);
      countTanksJets(snapshot, count, other, counts);
      theirTanks.set(counts[0], 2);
      theirJets.set(counts[1], 2);

      radar.refresh(match, snapshot, count, prev, prevCount, clock, selfX, selfY, facing, down);
    },

    drawLock(camera, active, tx, ty, tz) {
      if (lockDrawn) {
        lockCtx.setTransform(1, 0, 0, 1, 0, 0);
        lockCtx.clearRect(0, 0, lockEl.width, lockEl.height);
        lockDrawn = false;
      }
      if (!active) return;
      // The target's point projected; behind the camera nothing is drawn.
      if (!project(camera, tx, ty, tz, viewW, viewH, scratchPx)) return;
      // The reticle: 16 x 16 texels drawn 32 x 32 (640 units), half alpha, each
      // texel a whole number of the display's pixels so its blocks stay even.
      if (reticles.ready) {
        const t = HUD.reticle.texels;
        const size =
          Math.max(1, Math.round((HUD.reticle.size * hudScale(viewW, viewH) * dpr) / t)) * t;
        lockCtx.imageSmoothingEnabled = false;
        lockCtx.globalAlpha = 0.5;
        lockCtx.drawImage(
          reticles.image,
          reticleCol * t,
          0,
          t,
          t,
          Math.round(scratchPx[0] * dpr - size / 2),
          Math.round(scratchPx[1] * dpr - size / 2),
          size,
          size,
        );
        lockCtx.globalAlpha = 1;
      }
      lockDrawn = true;
    },

    layout(vw, vh) {
      viewW = vw;
      viewH = vh;
      dpr = globalThis.devicePixelRatio || 1;
      for (let i = 0; i < groups.length; i++) groups[i].place(vw, vh);
      radar.layout(vw, vh);
      map.layout(vw, vh);
      lockEl.width = Math.max(1, Math.round(vw * dpr));
      lockEl.height = Math.max(1, Math.round(vh * dpr));
      lockEl.style.width = `${vw}px`;
      lockEl.style.height = `${vh}px`;
      lockDrawn = false;
    },

    destroy() {
      root.remove();
      screenFlash.el?.remove();
    },
  };
}

// Projection scratch (renderer rule 1).
const scratchPx = new Float64Array(2);
const ndc = { x: 0, y: 0, z: 0 };

/** World point -> CSS px of a `vw` x `vh` view; false behind the camera. */
function project(
  camera: THREE.PerspectiveCamera,
  x: number,
  y: number,
  z: number,
  vw: number,
  vh: number,
  out: Float64Array,
): boolean {
  // view = inverse(world) * p, then the projection; by hand to stay allocation-free.
  const m = camera.matrixWorldInverse.elements;
  const vx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const vy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const vz = m[2] * x + m[6] * y + m[10] * z + m[14];
  if (vz > -camera.near) return false;
  const p = camera.projectionMatrix.elements;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15];
  ndc.x = (p[0] * vx + p[4] * vy + p[8] * vz + p[12]) / cw;
  ndc.y = (p[1] * vx + p[5] * vy + p[9] * vz + p[13]) / cw;
  out[0] = ((ndc.x + 1) / 2) * vw;
  out[1] = ((1 - ndc.y) / 2) * vh;
  return true;
}
