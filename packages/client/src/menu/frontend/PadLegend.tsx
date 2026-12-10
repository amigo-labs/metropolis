// The key legend's gamepad (ui.md "Animations"): a pad of the common
// two-stick shape with each bound control named for what it does. The
// joystick codes are the browser's standard mapping (input/gamepad.ts): 0..3
// the face buttons, 4..7 the shoulders and triggers, 8 and 9 the two small
// buttons, 10 and 11 the sticks' clicks; the four directions are the left
// stick or the d-pad. Hook-free.

import { JOY_DOWN, JOY_LEFT, JOY_RIGHT, JOY_UP } from "../../input/bindings";
import type { LegendKey } from "../../input/keyLegend";

/** Where a control sits and where its label goes: [x, y, label x, label y]. */
const SPOT: Readonly<Record<number, readonly [number, number, number, number]>> = {
  0: [330, 121, 410, 140], // A
  1: [346, 105, 410, 122], // B
  2: [314, 105, 410, 104], // X
  3: [330, 89, 410, 86], // Y
  4: [190, 63, 110, 66], // left shoulder
  5: [330, 63, 410, 66], // right shoulder
  6: [190, 47, 110, 48], // left trigger
  7: [330, 47, 410, 48], // right trigger
  8: [245, 105, 236, 236], // the left small button
  9: [275, 105, 284, 236], // the right small button
  10: [190, 105, 110, 176], // the left stick's click
  11: [295, 145, 410, 176], // the right stick's click
  [JOY_UP]: [190, 105, 110, 92],
  [JOY_DOWN]: [190, 105, 110, 110],
  [JOY_LEFT]: [190, 105, 110, 128],
  [JOY_RIGHT]: [190, 105, 110, 146],
};
const ARROW: Readonly<Record<number, string>> = {
  [JOY_UP]: "↑ ",
  [JOY_DOWN]: "↓ ",
  [JOY_LEFT]: "← ",
  [JOY_RIGHT]: "→ ",
};

/** Whether the picture has a place for this control. */
export const onPad = (k: LegendKey): boolean => k.code in SPOT;

const LINE = "#2a63e0";
const GOLD = "#ffd166";

export function PadLegend(props: { keys: readonly LegendKey[]; what: (k: LegendKey) => string }) {
  const keys = props.keys.filter(onPad);
  if (keys.length === 0) return null;
  const lit = (code: number): string => {
    const k = keys.find((x) => x.code === code);
    return k ? (k.fire ? GOLD : "#6ea4ff") : "#0b1a5c";
  };
  return (
    <svg class="kl-pad" viewBox="0 0 520 250" data-fe="loading:pad" aria-hidden="true">
      <path
        d="M175 72Q260 58 345 72Q385 82 396 152Q401 203 375 207Q355 207 334 172H186Q165 207 145 207Q119 203 124 152Q135 82 175 72Z"
        fill="#050d38"
        stroke={LINE}
        stroke-width="1.5"
      />
      {/* triggers and shoulders */}
      <rect x="174" y="40" width="32" height="13" rx="4" fill={lit(6)} stroke={LINE} />
      <rect x="314" y="40" width="32" height="13" rx="4" fill={lit(7)} stroke={LINE} />
      <rect x="166" y="57" width="48" height="11" rx="5" fill={lit(4)} stroke={LINE} />
      <rect x="306" y="57" width="48" height="11" rx="5" fill={lit(5)} stroke={LINE} />
      {/* the left stick (the four directions), the d-pad, the right stick */}
      <circle cx="190" cy="105" r="15" fill={lit(JOY_UP)} stroke={LINE} />
      <circle cx="190" cy="105" r="8" fill={lit(10)} stroke={LINE} />
      <path d="M219 139h12v-12h12v12h12v12h-12v12h-12v-12h-12z" fill="#0b1a5c" stroke={LINE} />
      <circle cx="295" cy="145" r="15" fill="#0b1a5c" stroke={LINE} />
      <circle cx="295" cy="145" r="8" fill={lit(11)} stroke={LINE} />
      {/* the small buttons and the face buttons */}
      <circle cx="245" cy="105" r="5" fill={lit(8)} stroke={LINE} />
      <circle cx="275" cy="105" r="5" fill={lit(9)} stroke={LINE} />
      <circle cx="330" cy="89" r="8" fill={lit(3)} stroke={LINE} />
      <circle cx="314" cy="105" r="8" fill={lit(2)} stroke={LINE} />
      <circle cx="346" cy="105" r="8" fill={lit(1)} stroke={LINE} />
      <circle cx="330" cy="121" r="8" fill={lit(0)} stroke={LINE} />
      {keys.map((k) => {
        const [x, y, lx, ly] = SPOT[k.code];
        const below = ly > 200;
        const left = lx < 260;
        return (
          <g key={k.code}>
            <path
              d={below ? `M${x} ${y}V${ly - 12}` : `M${x} ${y}L${left ? lx + 6 : lx - 6} ${ly - 4}`}
              fill="none"
              stroke={k.fire ? GOLD : LINE}
              stroke-opacity="0.7"
            />
            <text
              x={lx}
              y={ly}
              fill={k.fire ? GOLD : "#dfe8ff"}
              text-anchor={below ? (left ? "end" : "start") : left ? "end" : "start"}
            >
              {(ARROW[k.code] ?? "") + props.what(k)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
