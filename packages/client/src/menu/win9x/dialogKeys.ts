// What a modal Win32 dialog does with the keyboard, which HTML does not do by
// itself: it takes the focus when it opens (its first control, as the dialog
// manager picks it), keeps Tab among its own controls, answers Escape with
// IDCANCEL where it has a cancel, and gives the focus back to the window under
// it when it closes. Hook-free: W9Window hands `dialogMounted` to `ref`.

/** The controls Tab stops at, in document order. */
export function tabStops(root: ParentNode): HTMLElement[] {
  const all = root.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]");
  const stops: HTMLElement[] = [];
  for (const el of all) {
    if ((el as HTMLButtonElement).disabled || el.tabIndex < 0) continue;
    stops.push(el);
  }
  return stops;
}

/** The control an opening dialog focuses: its marked one, else its first. */
export function firstFocus(root: ParentNode & HTMLElement): HTMLElement {
  return root.querySelector<HTMLElement>("[autofocus]:not(:disabled)") ?? tabStops(root)[0] ?? root;
}

/**
 * Where Tab goes from `from`, or null for the browser's own step: a modal
 * dialog wraps from its last control to its first, and takes back a focus that
 * has left it.
 */
export function tabTarget(
  stops: readonly HTMLElement[],
  from: Element | null,
  backwards: boolean,
): HTMLElement | null {
  if (stops.length === 0) return null;
  const at = stops.indexOf(from as HTMLElement);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (at < 0) return backwards ? last : first;
  if (backwards) return at === 0 ? last : null;
  return at === stops.length - 1 ? first : null;
}

/** A dialog window's key: Tab stays inside, Escape cancels. */
export function dialogKeyDown(e: KeyboardEvent, onCancel: (() => void) | undefined): void {
  const root = e.currentTarget as HTMLElement;
  if (e.key === "Escape") {
    if (!onCancel) return;
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  } else if (e.key === "Tab") {
    const stops = tabStops(root);
    const to = tabTarget(stops, root.ownerDocument.activeElement, e.shiftKey);
    if (to) to.focus();
    if (to || stops.length === 0) e.preventDefault();
  }
}

// The open dialogs, the topmost last, and what had the focus when each opened.
const dialogs: HTMLElement[] = [];
const opened: (Element | null)[] = [];

// A press beside the dialog leaves the focus on the page under it. The topmost
// dialog is modal all the same: Tab goes back into it, Escape is its Escape.
function strayKey(e: KeyboardEvent): void {
  const top = dialogs[dialogs.length - 1];
  if (!top || (e.key !== "Tab" && e.key !== "Escape")) return;
  if (top.contains(top.ownerDocument.activeElement)) return;
  if (e.key === "Tab") {
    e.preventDefault();
    (tabTarget(tabStops(top), null, e.shiftKey) ?? top).focus();
    return;
  }
  firstFocus(top).focus();
  top.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}

/** `ref` of a dialog window: focus it on mount, give the focus back on unmount. */
export function dialogMounted(el: HTMLElement | null): void {
  if (el) {
    if (dialogs.length === 0) el.ownerDocument.addEventListener("keydown", strayKey, true);
    dialogs.push(el);
    opened.push(el.ownerDocument.activeElement);
    firstFocus(el).focus();
    return;
  }
  const gone = dialogs.pop();
  const back = opened.pop();
  if (dialogs.length === 0) gone?.ownerDocument.removeEventListener("keydown", strayKey, true);
  if (back instanceof HTMLElement && back.isConnected) back.focus();
}

/** A press on the layer under a dialog: it must not take the focus away. */
export function keepFocus(e: MouseEvent): void {
  if (e.target === e.currentTarget) e.preventDefault();
}
