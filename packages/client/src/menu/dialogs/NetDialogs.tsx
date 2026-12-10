// ONLINE: Metropolis' one dialog for a match over the internet (the owner's
// decision of 2026-12-10, docs/specs/ui.md §3). It stands where the original
// has two, "Host Network Game" (template 0xa8, host_dialog.c 0x00404210) and
// "Join Network Game" (0xa7, join_dialog.c 0x00404910), and keeps their
// frame, their Player Name and their Connection Status line.
//
// A player gives a name, then either makes a game -- which shows a
// 5-character code to pass on, and waits -- or types the code of somebody
// else's. Both open the lobby the server brokers (WebRTC, hosting.spec.md §5),
// private and without a password: the code is the invitation. The dialog
// stays up until both are linked and the match is agreed, and the loading
// screen with its READY follows at once (menu/index.ts): there is no
// networked screen between. The arena and the rules are those of the player
// whose code it is, the weapons each player's own.
//
// The Player Name is the lobby's name for this side, 15 characters, and is
// needed before either button works. Names are other players' text: JSX
// children only (docs/specs/ui.md §1).

import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../i18n/locale";
import { storeP2pBootstrap } from "../../net/p2pSession";
import { FE_DIALOGS } from "../frontend/frontendData.generated";
import { loadPlayerName, NAME_LIMIT, type NetLobby, storePlayerName } from "../frontend/netLobby";
import { apiBase, type MenuChoice, normalizeRoomCode, randomRoomCode } from "../routing";
import { dialogLayout, W9Button, W9Edit, W9Group, W9Window } from "../win9x/Win9x";

export interface NetDialogResult {
  choice: MenuChoice;
  /** The session's lobby, started: it holds the agreed config. */
  lobby: NetLobby;
}

export interface NetDialogProps {
  /** Opens the session; the lobby reports its progress. */
  onConnect(choice: MenuChoice, name: string): NetLobby;
  onDone(r: NetDialogResult | null): void;
}

/** The dialog's client area, in its own units (the host template's width). */
const HEIGHT = 163;
const CODE_LENGTH = 5;

export function OnlineDialog(props: NetDialogProps) {
  const L = dialogLayout(FE_DIALOGS.host);
  const [player, setPlayer] = useState(loadPlayerName);
  const [code, setCode] = useState("");
  /** The code of the game this side made, while it waits. */
  const [own, setOwn] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [soldOut, setSoldOut] = useState(false);
  const lobby = useRef<NetLobby | null>(null);
  const shrink = L.at([0, 0, 0, FE_DIALOGS.host.dlu[3] - HEIGHT]).height;
  const named = player.trim() !== "";

  useEffect(() => {
    // hosting.spec.md §6: no capacity left, no new game (joining still works).
    let live = true;
    fetch(`${apiBase()}/api/budget`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { available: boolean } | null) => {
        if (!live || !b) return;
        setSoldOut(!b.available);
        if (!b.available) setStatus(t("net.soldOut"));
      })
      .catch(() => {});
    return () => {
      live = false;
      lobby.current?.close();
      lobby.current = null;
    };
  }, []);

  const drop = (): void => {
    lobby.current?.close();
    lobby.current = null;
  };

  const open = (choice: MenuChoice, hosted: string): void => {
    drop();
    const name = player.trim();
    storePlayerName(name);
    setBusy(true);
    setOwn(hosted);
    const l = props.onConnect(choice, name);
    lobby.current = l;
    const follow = (): void => {
      if (lobby.current !== l) return;
      if (l.phase === "started") {
        lobby.current = null;
        props.onDone({ choice, lobby: l });
        return;
      }
      if (l.phase === "failed" || l.phase === "gone") {
        lobby.current = null;
        setBusy(false);
        setOwn("");
        setStatus(l.phase === "gone" ? t("box.peerGone") : l.status);
        return;
      }
      setStatus(l.phase === "linked" ? t("net.connectingOpponent") : l.status);
    };
    l.onChange = follow;
    follow();
  };

  const create = (): void => {
    const c = randomRoomCode();
    storeP2pBootstrap(c, { role: "host", name: `Lobby ${c}`, visibility: "private" });
    open({ mode: "p2p", code: c }, c);
  };

  const join = (): void => {
    const c = normalizeRoomCode(code);
    if (!c) {
      setStatus(t("net.enterCode"));
      return;
    }
    if (!named) {
      setStatus(t("net.enterName"));
      return;
    }
    storeP2pBootstrap(c, { role: "join" });
    open({ mode: "p2p", code: c }, "");
  };

  const copy = (): void => {
    navigator.clipboard?.writeText(own).catch(() => {});
  };

  const cancel = (): void => {
    drop();
    props.onDone(null);
  };

  const hint = named ? "" : t("net.enterName");
  return (
    <W9Window
      layout={L}
      caption={t("net.online")}
      onClose={cancel}
      extraHeight={-shrink}
      label={t("net.online")}
    >
      <W9Group rect={L.at([7, 7, 167, 31])} text={L.text(1152)} />
      <W9Edit
        rect={L.at([14, 19, 153, 14])}
        label={L.text(1152)}
        value={player}
        maxLength={NAME_LIMIT}
        disabled={busy}
        onInput={setPlayer}
      />
      <W9Group rect={L.at([7, 42, 167, 31])} text={t("net.yourCode")} />
      <W9Edit rect={L.at([14, 54, 60, 14])} label={t("net.yourCode")} value={own} readOnly />
      <W9Button
        id="online-create"
        rect={L.at([80, 54, 87, 14])}
        text={t(own ? "net.copy" : "net.create")}
        disabled={own ? false : !named || busy || soldOut}
        onClick={own ? copy : create}
      />
      <W9Group rect={L.at([7, 77, 167, 31])} text={t("net.joinCode")} />
      <W9Edit
        rect={L.at([14, 89, 60, 14])}
        label={t("net.joinCode")}
        value={code}
        maxLength={CODE_LENGTH}
        disabled={busy && own === ""}
        onInput={(v) => setCode(v.toUpperCase())}
        onEnter={join}
      />
      <W9Button
        id="online-join"
        rect={L.at([80, 89, 87, 14])}
        text={t("net.join")}
        disabled={!named || code.trim() === "" || (busy && own === "")}
        onClick={join}
      />
      <W9Group rect={L.at([7, 112, 167, 31])} text={L.text(1143)} />
      <W9Edit
        rect={L.at([14, 124, 153, 14])}
        label={L.text(1143)}
        value={status || hint}
        readOnly
      />
      <W9Button rect={L.at([124, 146, 50, 14])} text={L.text(1147)} onClick={cancel} />
    </W9Window>
  );
}
