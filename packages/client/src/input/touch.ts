// The on-screen controls of a phone or tablet (input.spec.md §7): a stick
// under the left thumb, the buttons under the right, drawn over a running
// match. Raw DOM, built once and written only from pointer events -- nothing
// here runs in the frame loop (ui.md §1). What is pressed is one button word,
// `buttons`, which player one's input source ORs into its own
// (input/keyboard.ts); map, camera and menu are the client's keys and go to
// their handlers.

import "./touch.css";
import { t } from "../i18n/locale";
import {
  stickButtons,
  TOUCH_BUTTONS,
  TOUCH_STICK,
  type TouchButtonSpec,
  type TouchTap,
} from "./touchMapping";

export interface TouchControls {
  /** The buttons held right now, as the original's button word. */
  buttons: number;
  /** Map, camera or menu was tapped. */
  onTap: ((tap: TouchTap) => void) | null;
  /** Shows the controls over a live match, hides them (and lets go) otherwise. */
  setActive(on: boolean): void;
}

/** A length of the layout's unit (touch.css --tu) as CSS. */
const u = (n: number): string => `calc(${n} * var(--tu))`;

export function createTouchControls(parent: HTMLElement): TouchControls {
  const root = document.createElement("div");
  root.className = "tc";
  root.hidden = true;

  const stick = document.createElement("div");
  stick.className = "tc-stick";
  stick.dataset.touch = "stick";
  stick.style.cssText = `left:${u(TOUCH_STICK.x)};bottom:${u(TOUCH_STICK.y)};width:${u(TOUCH_STICK.size)};height:${u(TOUCH_STICK.size)}`;
  const knob = document.createElement("div");
  knob.className = "tc-knob";
  stick.appendChild(knob);
  root.appendChild(stick);

  const els: HTMLButtonElement[] = [];
  for (const spec of TOUCH_BUTTONS) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = spec.tap ? "tc-b tc-b--tap" : "tc-b";
    el.dataset.touch = spec.id;
    const x =
      spec.side === "centre" ? `left:calc(50% + ${u(spec.x)})` : `${spec.side}:${u(spec.x)}`;
    el.style.cssText = `${x};${spec.from}:${u(spec.y)};width:${u(spec.size)};height:${u(spec.size)};font-size:${u(spec.size * 0.145)}`;
    root.appendChild(el);
    els.push(el);
  }
  parent.appendChild(root);

  /** Bits held by the stick and by each button; `buttons` is their union. */
  let stickBits = 0;
  let stickPointer = -1;
  const held = new Uint8Array(TOUCH_BUTTONS.length);
  let active = false;

  const self: TouchControls = {
    buttons: 0,
    onTap: null,
    setActive(on) {
      if (on === active) return;
      active = on;
      root.hidden = !on;
      if (on) {
        // The menu's language may have changed since the last match.
        for (let i = 0; i < els.length; i++) els[i].textContent = t(TOUCH_BUTTONS[i].label);
        return;
      }
      stickBits = 0;
      stickPointer = -1;
      knob.style.transform = "";
      held.fill(0);
      for (let i = 0; i < els.length; i++) els[i].classList.remove("is-down");
      self.buttons = 0;
    },
  };

  const publish = (): void => {
    let bits = stickBits;
    for (let i = 0; i < held.length; i++) if (held[i]) bits |= TOUCH_BUTTONS[i].bits;
    self.buttons = bits;
  };

  const own = (e: PointerEvent): void => {
    // The page under the controls gets none of it: no scroll, no selection,
    // no click on the canvas.
    e.preventDefault();
    e.stopPropagation();
  };

  /** Keeps a finger that slides off its control on it until it lifts. */
  const hold = (el: HTMLElement, e: PointerEvent): void => {
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // a scripted event has no live pointer to capture
    }
  };

  const moveStick = (e: PointerEvent): void => {
    const r = stick.getBoundingClientRect();
    const radius = r.width / 2;
    let dx = e.clientX - (r.left + radius);
    let dy = e.clientY - (r.top + radius);
    stickBits = stickButtons(dx, dy, radius);
    const len = Math.sqrt(dx * dx + dy * dy);
    const reach = radius * 0.6;
    if (len > reach) {
      dx = (dx / len) * reach;
      dy = (dy / len) * reach;
    }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    publish();
  };
  stick.addEventListener("pointerdown", (e) => {
    own(e);
    if (stickPointer !== -1) return;
    stickPointer = e.pointerId;
    hold(stick, e);
    moveStick(e);
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickPointer) return;
    own(e);
    moveStick(e);
  });
  const dropStick = (e: PointerEvent): void => {
    if (e.pointerId !== stickPointer) return;
    own(e);
    stickPointer = -1;
    stickBits = 0;
    knob.style.transform = "";
    publish();
  };
  stick.addEventListener("pointerup", dropStick);
  stick.addEventListener("pointercancel", dropStick);

  const wire = (el: HTMLButtonElement, i: number, spec: TouchButtonSpec): void => {
    el.addEventListener("pointerdown", (e) => {
      own(e);
      hold(el, e);
      el.classList.add("is-down");
      if (spec.tap) {
        self.onTap?.(spec.tap);
        return;
      }
      held[i] = 1;
      publish();
    });
    const up = (e: PointerEvent): void => {
      own(e);
      el.classList.remove("is-down");
      held[i] = 0;
      publish();
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    // A long press must not open the browser's menu over the match.
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  for (let i = 0; i < els.length; i++) wire(els[i], i, TOUCH_BUTTONS[i]);
  root.addEventListener("contextmenu", (e) => e.preventDefault());

  return self;
}
