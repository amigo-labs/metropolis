// The camera caption: the chase camera's name, for 900 ticks after a Camera Key
// press and at the view's construct, pen at text (2, 60) — (4, 120) at 640 x 480
// — in text colour 8 (RE camera.json caption; draw.c:1396-1398). Raw DOM, one
// line of text (hudDom.ts), rewritten only when the name changes; shown and
// hidden by its visibility.

import { original } from "../../i18n/locale";
import "../../ui/cockpit.css";
import "./hud.css";
import { CAMERA_CAPTION, CAMERA_NAMES } from "../fcopPresentation.generated";
import { hudBox, hudGroup, TEXT_CSS } from "./hudDom";

export interface CameraCaption {
  /** Shows camera `name` while `visible`; writes only on a change. */
  update(name: number, visible: boolean): void;
  /** Re-places the caption for a viewport (CSS px). */
  layout(vw: number, vh: number): void;
  destroy(): void;
}

export function createCameraCaption(parent: HTMLElement = document.body): CameraCaption {
  const root = document.createElement("div");
  root.className = "mhud mhud-caption";
  parent.appendChild(root);
  const x = CAMERA_CAPTION.text320[0] * 2;
  const y = CAMERA_CAPTION.text320[1] * 2;
  const group = hudGroup(root, x, y, 300, 20);
  const el = hudBox(group, "mhud-t mhud-t--caption", x, y);
  el.style.color = TEXT_CSS[CAMERA_CAPTION.colour];
  el.style.visibility = "hidden";
  const text = document.createTextNode("");
  el.appendChild(text);
  // The names in the player's language, resolved once here: update() runs in
  // the frame loop and only indexes this (AGENTS.md renderer rule 1).
  const names = CAMERA_NAMES.map(original);
  let drawn = -1;
  let shown = false;
  return {
    update(name, visible) {
      if (visible !== shown) {
        shown = visible;
        el.style.visibility = visible ? "visible" : "hidden";
      }
      if (!visible || name === drawn) return;
      drawn = name;
      text.data = names[name] ?? "";
    },
    layout(vw, vh) {
      group.place(vw, vh);
    },
    destroy() {
      root.remove();
    },
  };
}
