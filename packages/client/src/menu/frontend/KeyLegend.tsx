// The loading screen's key legend (ui.md "Animations"): player 1's bindings as
// the keys sit on the keyboard, and the joystick's as a list. Hook-free; the
// layout is input/keyLegend.ts.

import { t } from "../../i18n/locale";
import type { MessageKey } from "../../i18n/messages";
import type { Binding } from "../../input/bindings";
import { keyLegend, type LegendKey, type LegendRow } from "../../input/keyLegend";
import { onPad, PadLegend } from "./PadLegend";

const what = (k: LegendKey): string =>
  k.actions.map((a) => t(`keys.${a}` as MessageKey)).join(" · ");

function Key(props: { k: LegendKey }) {
  const { k } = props;
  if (k.blank) return <span class="kl-gap" style={`--w:${k.width}`} />;
  const on = k.actions.length > 0;
  return (
    <span
      class={`kl-key${on ? "" : " is-off"}${k.fire ? " is-fire" : ""}`}
      style={`--w:${k.width}`}
    >
      <b>{k.label}</b>
      {on ? <i>{what(k)}</i> : null}
    </span>
  );
}

function Block(props: { rows: readonly LegendRow[] }) {
  if (props.rows.length === 0) return null;
  return (
    <div class="kl-block">
      {props.rows.map((r, i) => (
        <div key={i} class="kl-row" style={`--in:${r.indent}`}>
          {r.keys.map((k, j) => (
            <Key key={j} k={k} />
          ))}
        </div>
      ))}
    </div>
  );
}

function List(props: { head: string; keys: readonly LegendKey[] }) {
  if (props.keys.length === 0) return null;
  return (
    <div class="kl-list">
      <span class="kl-head">{props.head}</span>
      {props.keys.map((k, i) => (
        <Key key={i} k={{ ...k, width: 2 }} />
      ))}
    </div>
  );
}

export function KeyLegend(props: { table: readonly Binding[] }) {
  const l = keyLegend(props.table);
  return (
    <div class="kl" data-fe="loading:keys" aria-label={t("keys.label")}>
      <div class="kl-boards">
        <Block rows={l.main} />
        <Block rows={l.arrows} />
        <Block rows={l.keypad} />
      </div>
      <List head={t("keys.other")} keys={l.others} />
      <PadLegend keys={l.pad} what={what} />
      <List head={t("keys.pad")} keys={l.pad.filter((k) => !onPad(k))} />
    </div>
  );
}
