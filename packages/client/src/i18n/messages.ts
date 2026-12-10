// The game's text in English and German.
//
// Two tables, because the text has two sources:
//
//   - MESSAGES: Metropolis' own strings, by key. Both languages must hold
//     every key (the type enforces it, test/i18n.test.ts checks it again along
//     with the {placeholders}).
//   - ORIGINAL_DE: German for the strings the ORIGINAL ships in English and
//     the generators import as data — dialog templates, front-end captions,
//     action and camera names. Keyed by the English text; `original()` in
//     locale.ts falls back to that text.
//
// What stays untranslated on purpose: the original's proper nouns (Precinct
// Assault, Sky Captain, the weapons, the arenas, the Sky Captain's lines, the
// gamepad products) and key names in a binding ("Keyboard: NumPad8" — the
// original's formatter). The debug
// text HUD, the sandbox bench and the verification pins are tooling and stay
// English (docs/specs/ui.md §2: the text HUD's format is a contract).

import type { Dictionary, Locale } from "./i18n";

const EN = {
  // --- the page's corners (menu/App.tsx) ------------------------------------
  "app.platform": "Platform",
  "app.install": "Install",

  // --- the front end's pickers (menu/frontend/Panels.tsx) -------------------
  "panel.slot.0": "Gun",
  "panel.slot.1": "Heavy",
  "panel.slot.2": "Special",
  "panel.difficulty.0": "Hard",
  "panel.difficulty.1": "Normal",
  "panel.difficulty.2": "Easy",
  "panel.firingRate": "Firing rate",
  "panel.damage": "Damage",
  "panel.barValue": "{label} {percent} of 100",
  "panel.prevWeapon.0": "Previous gun weapon",
  "panel.prevWeapon.1": "Previous heavy weapon",
  "panel.prevWeapon.2": "Previous special weapon",
  "panel.nextWeapon.0": "Next gun weapon",
  "panel.nextWeapon.1": "Next heavy weapon",
  "panel.nextWeapon.2": "Next special weapon",
  "panel.loadout": "Player {n} loadout",
  "panel.player": "Player {n}",
  "panel.waiting": " · Waiting",
  "panel.prevDifficulty": "Previous difficulty",
  "panel.nextDifficulty": "Next difficulty",
  "panel.opponent": "Opponent",
  "panel.opponentTitle": "Opponent · Sky Captain",
  "panel.level": "Level",
  "panel.lowerLevel": "Lower level",
  "panel.higherLevel": "Higher level",
  "panel.allOpen": "Arena completed: every level is open.",
  "panel.winToOpen": "Win at level {n} to open the next one.",
  "panel.locked": "Locked",
  "panel.lockedHint": "Complete the other arenas",
  "panel.completed": "Completed",
  "panel.levelN": "Level {n}",
  "panel.arena": "Arena",
  "panel.hostPicks": " · The host picks",
  "panel.replayTitle": "Replay this arena's closing movie",
  "panel.movie": "▶ Movie",

  // --- PREFERENCES (menu/dialogs/OptionsDialog.tsx) -------------------------
  "options.label": "Preferences",
  "options.display": "Display",
  "options.hdTextures": "HD textures",
  "options.bloom": "Bloom (glow on weapon effects)",
  "options.rules": "Game rules: extra weapons",
  "menu.language": "Language",
  "map.title": "Map",
  "map.centre": "Centre on me",
  "map.close": "Back to the game",
  "map.hint": "Pan with the movement keys",
  "results.again": "Play again",
  "results.next": "Next level",
  "results.quit": "Back to menu",

  // --- the other dialogs ----------------------------------------------------
  "ingame.label": "Game Menu",
  "profile.preset": "Preset",
  "save.title": "Save Game",
  "load.title": "Load Game",
  "save.slots": "Saved games",
  "save.done": "Game Saved Successfully.",
  "save.nameRequired": "Must enter a name.",
  "load.done": "Game Loaded Successfully",
  "load.invalid": "Not a valid save.",
  "w9.close": "Close",
  "w9.open": "Open {label}",

  // --- message boxes (menu/index.ts) ----------------------------------------
  "box.network": "Network",
  "box.peerGone": "The other player has dissconnected.",
  "box.arena": "Arena",
  "arena.loadFailed": "The arena could not be loaded. Check your connection and try again.",

  // --- HOST GAME / JOIN GAME (menu/dialogs/NetDialogs.tsx) ------------------
  "net.type.lobby": "Internet Lobby",
  "net.type.room": "Internet Room Code",
  "net.soldOut": "Sold out for today (midnight UTC)",
  "net.shareCode": "Share the room code {code}",
  "net.lobbyGroup": "Lobby",
  "net.password": "Password",
  "net.passwordOptional": "Lobby password (optional)",
  "net.public": "Public",
  "net.looking": "Looking for games...",
  "net.none": "No games available",
  "net.listUnavailable": "Lobby list unavailable",
  "net.enterCode": "Enter a 5-character room code",
  "net.roomCode": "Room Code",
  "net.roomCodeLabel": "Room code",
  "net.lobbyPassword": "Lobby password",

  // --- the session's status, in the dialogs and over a match (main.ts,
  // net/p2pSession.ts) --------------------------------------------------------
  "net.waitingJoin": "Waiting for someone to join",
  "net.waitingConfirm": "Waiting for confirmation...",
  "net.denied": "Connection Denied!",
  "net.roomConnecting": "Room {code} — connecting…",
  "net.lobbyConnecting": "Lobby {code} — connecting…",
  "net.connectingOpponent": "Connecting to opponent…",
  "net.lobbyOpen": "Lobby open — waiting for an opponent…",
  "net.opponentLeft": "Opponent left — waiting for another…",
  "net.lost": "Connection lost",
  "net.waitingOpponent": "Waiting for opponent…",
  "net.opponentDisconnected": "Opponent disconnected — waiting to reconnect…",
  "net.desync": "Desync detected at tick {tick} — match ended. Replay downloaded.",
  "net.lostRoom": "Connection lost — reload to rejoin room {code}.",
  "net.lostOpponent": "Connection to opponent lost — match over. Return to the menu to rematch.",
  "net.cannotJoinRoom": "Cannot join room {code}: {reason}",
  "net.cannotJoinLobby": "Cannot join lobby {code}: {reason}",
  "net.error.1": "version mismatch — update the game",
  "net.error.2": "room is full",
  "net.error.3": "cannot reconnect to that slot",
  "net.error.4": "protocol error",
  "net.error.unknown": "unknown error",
  "net.lobbyFailed": "Lobby {code}: {reason}",
  "p2p.error.protocol": "protocol error",
  "p2p.error.closed": "lobby not found or already closed",
  "p2p.error.full": "lobby is full",
  "p2p.error.versionMismatch": "version mismatch — update the game",
  "p2p.error.badPassword": "wrong password",
  "p2p.error.noPeer": "peer left during signaling",
  "p2p.error.soldOut": "sold out for today — free capacity resets at midnight UTC",
  "p2p.error.unknown": "lobby error",
  "p2p.close.ttl": "lobby timed out",
  "p2p.close.hostLeft": "the host left",
  "p2p.close.unknown": "lobby closed",
  "p2p.connectionFailed": "connection failed",
  "p2p.lobbyLost": "lobby connection lost",
  "p2p.lobbyFailed": "lobby connection failed",

  // --- the animated screens (menu/frontend/Scenes.tsx) -----------------------
  "intro.tagline": "Precinct Assault",
  "intro.skip": "Any key to skip",
  "load.deploying": "Deploying to",
  "load.progress": "Loading",
  "load.tip": "Tip:",
  "load.tip.0": "Only a tank or a Dreadnought wins the match: get one into the enemy's base.",
  "load.tip.1": "Capture the neutral turrets early. Each one pays a point and then fights for you.",
  "load.tip.2": "Going down costs you 10 points and pays the enemy 10.",
  "load.tip.3": "A tank costs 1 point at your base. Stand on its console and press the action key.",
  "load.tip.4": "An outpost costs 30 points to claim and then builds closer to the enemy.",
  "load.tip.5": "With 50 points your base offers a Dreadnought and a Flying Fortress.",
  "help.caption": "How to play",
  "help.page": "{n} / {of}",
  "help.back": "Back",
  "help.next": "Next",
  "help.close": "Close",
  "help.scene.breach": "Base taken",
  "help.goal.title": "Get a tank into the enemy's base",
  "help.goal.text":
    "Red's base is on one side of the arena, blue's on the other. The match is won the moment one of your tanks, or your Dreadnought, drives through the enemy's gate. You cannot do that yourself, and neither can a jet.",
  "help.points.title": "Earn points",
  "help.points.text":
    "You start with 10 points and there is no income over time. Walk up to a neutral turret and press the action key to capture it: that pays 1, and so does every enemy tank, jet or turret that is destroyed. Taking the enemy's walker down pays 10; going down yourself costs you 10.",
  "help.buy.title": "Buy your army",
  "help.buy.text":
    "Units are not built for free. Walk onto the tank or the jet console in your base and press the action key: 1 point, one unit a press. Tanks drive to the enemy's gate on their own; jets from your base guard it.",
  "help.outpost.title": "Outposts and heavy units",
  "help.outpost.text":
    "A neutral outpost is claimed with the action key for 30 points. It builds tanks for 2 points each, much closer to the enemy, and its jets fly out to attack. Once you hold 50 points your base also offers a Dreadnought and a Flying Fortress, one of each at a time.",
  "help.defend.title": "Hold your own gate",
  "help.defend.text":
    "The enemy is doing the same. Stop its tanks before they reach your gate. The turrets you captured and the ones in your base shoot at whatever comes past, so keep them alive.",
  "help.controls.title": "Your walker",
  "help.controls.text":
    "You move, aim with the lock-on and fire three weapons: a gun, a heavy weapon and a special. The action key captures, claims and buys. The keys and the gamepad are set under Preferences, Controller Configuration.",
  "help.key.move": "Move",
  "help.key.gun": "Gun",
  "help.key.heavy": "Heavy",
  "help.key.special": "Special",
  "help.key.action": "Action",
} as const;

export type MessageKey = keyof typeof EN;

const DE: Dictionary<MessageKey> = {
  "app.platform": "Plattform",
  "app.install": "Installieren",

  "panel.slot.0": "Kanone",
  "panel.slot.1": "Schwer",
  "panel.slot.2": "Spezial",
  "panel.difficulty.0": "Schwer",
  "panel.difficulty.1": "Normal",
  "panel.difficulty.2": "Leicht",
  "panel.firingRate": "Feuerrate",
  "panel.damage": "Schaden",
  "panel.barValue": "{label} {percent} von 100",
  "panel.prevWeapon.0": "Vorherige Kanone",
  "panel.prevWeapon.1": "Vorherige schwere Waffe",
  "panel.prevWeapon.2": "Vorherige Spezialwaffe",
  "panel.nextWeapon.0": "Nächste Kanone",
  "panel.nextWeapon.1": "Nächste schwere Waffe",
  "panel.nextWeapon.2": "Nächste Spezialwaffe",
  "panel.loadout": "Ausrüstung von Spieler {n}",
  "panel.player": "Spieler {n}",
  "panel.waiting": " · Wartet",
  "panel.prevDifficulty": "Vorheriger Schwierigkeitsgrad",
  "panel.nextDifficulty": "Nächster Schwierigkeitsgrad",
  "panel.opponent": "Gegner",
  "panel.opponentTitle": "Gegner · Sky Captain",
  "panel.level": "Level",
  "panel.lowerLevel": "Niedrigeres Level",
  "panel.higherLevel": "Höheres Level",
  "panel.allOpen": "Arena abgeschlossen: Alle Level sind offen.",
  "panel.winToOpen": "Gewinne auf Level {n}, um das nächste zu öffnen.",
  "panel.locked": "Gesperrt",
  "panel.lockedHint": "Schließe die anderen Arenen ab",
  "panel.completed": "Abgeschlossen",
  "panel.levelN": "Level {n}",
  "panel.arena": "Arena",
  "panel.hostPicks": " · Der Host wählt",
  "panel.replayTitle": "Den Abschlussfilm dieser Arena noch einmal zeigen",
  "panel.movie": "▶ Film",

  "options.label": "Einstellungen",
  "options.display": "Anzeige",
  "options.hdTextures": "HD-Texturen",
  "options.bloom": "Bloom (Waffenleuchten)",
  "options.rules": "Spielregeln: Zusatzwaffen",
  "menu.language": "Sprache",
  "map.title": "Karte",
  "map.centre": "Auf mich zentrieren",
  "map.close": "Zurück zum Spiel",
  "map.hint": "Mit den Bewegungstasten verschieben",
  "results.again": "Nochmal spielen",
  "results.next": "Nächstes Level",
  "results.quit": "Zum Menü",

  "ingame.label": "Spielmenü",
  "profile.preset": "Vorlage",
  "save.title": "Spiel speichern",
  "load.title": "Spiel laden",
  "save.slots": "Spielstände",
  "save.done": "Spiel erfolgreich gespeichert.",
  "save.nameRequired": "Bitte einen Namen eingeben.",
  "load.done": "Spiel erfolgreich geladen",
  "load.invalid": "Kein gültiger Spielstand.",
  "w9.close": "Schließen",
  "w9.open": "{label} öffnen",

  "box.network": "Netzwerk",
  "box.peerGone": "Der andere Spieler hat die Verbindung getrennt.",
  "box.arena": "Arena",
  "arena.loadFailed":
    "Die Arena konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.",

  "net.type.lobby": "Internet-Lobby",
  "net.type.room": "Internet-Raumcode",
  "net.soldOut": "Für heute ausgebucht (bis Mitternacht UTC)",
  "net.shareCode": "Teile den Raumcode {code}",
  "net.lobbyGroup": "Lobby",
  "net.password": "Passwort",
  "net.passwordOptional": "Lobby-Passwort (optional)",
  "net.public": "Öffentlich",
  "net.looking": "Suche nach Spielen...",
  "net.none": "Keine Spiele verfügbar",
  "net.listUnavailable": "Lobby-Liste nicht verfügbar",
  "net.enterCode": "Gib einen Raumcode mit 5 Zeichen ein",
  "net.roomCode": "Raumcode",
  "net.roomCodeLabel": "Raumcode",
  "net.lobbyPassword": "Lobby-Passwort",

  "net.waitingJoin": "Warte auf einen Mitspieler",
  "net.waitingConfirm": "Warte auf Bestätigung...",
  "net.denied": "Verbindung abgelehnt!",
  "net.roomConnecting": "Raum {code} — verbinde…",
  "net.lobbyConnecting": "Lobby {code} — verbinde…",
  "net.connectingOpponent": "Verbinde mit dem Gegner…",
  "net.lobbyOpen": "Lobby offen — warte auf einen Gegner…",
  "net.opponentLeft": "Gegner ist gegangen — warte auf den nächsten…",
  "net.lost": "Verbindung verloren",
  "net.waitingOpponent": "Warte auf den Gegner…",
  "net.opponentDisconnected": "Gegner getrennt — warte auf die Wiederverbindung…",
  "net.desync": "Desync bei Tick {tick} erkannt — Match beendet. Replay heruntergeladen.",
  "net.lostRoom": "Verbindung verloren — lade die Seite neu, um Raum {code} wieder beizutreten.",
  "net.lostOpponent":
    "Verbindung zum Gegner verloren — Match vorbei. Für eine Revanche zurück ins Menü.",
  "net.cannotJoinRoom": "Beitritt zu Raum {code} nicht möglich: {reason}",
  "net.cannotJoinLobby": "Beitritt zu Lobby {code} nicht möglich: {reason}",
  "net.error.1": "Versionen passen nicht — aktualisiere das Spiel",
  "net.error.2": "Raum ist voll",
  "net.error.3": "Wiederverbindung mit diesem Platz nicht möglich",
  "net.error.4": "Protokollfehler",
  "net.error.unknown": "unbekannter Fehler",
  "net.lobbyFailed": "Lobby {code}: {reason}",
  "p2p.error.protocol": "Protokollfehler",
  "p2p.error.closed": "Lobby nicht gefunden oder schon geschlossen",
  "p2p.error.full": "Lobby ist voll",
  "p2p.error.versionMismatch": "Versionen passen nicht — aktualisiere das Spiel",
  "p2p.error.badPassword": "falsches Passwort",
  "p2p.error.noPeer": "Gegenstelle ging während des Verbindungsaufbaus",
  "p2p.error.soldOut": "für heute ausgebucht — freie Kapazität gibt es wieder ab Mitternacht UTC",
  "p2p.error.unknown": "Lobby-Fehler",
  "p2p.close.ttl": "Zeitlimit der Lobby abgelaufen",
  "p2p.close.hostLeft": "der Host ist gegangen",
  "p2p.close.unknown": "Lobby geschlossen",
  "p2p.connectionFailed": "Verbindung fehlgeschlagen",
  "p2p.lobbyLost": "Verbindung zur Lobby verloren",
  "p2p.lobbyFailed": "Verbindung zur Lobby fehlgeschlagen",

  "intro.tagline": "Precinct Assault",
  "intro.skip": "Beliebige Taste zum Überspringen",
  "load.deploying": "Einsatz in",
  "load.progress": "Lädt",
  "load.tip": "Tipp:",
  "load.tip.0":
    "Nur ein Panzer oder ein Dreadnought gewinnt das Match: Bring einen in die gegnerische Basis.",
  "load.tip.1":
    "Erobere früh die neutralen Geschütze. Jedes bringt einen Punkt und kämpft danach für dich.",
  "load.tip.2": "Wirst du ausgeschaltet, kostet dich das 10 Punkte und bringt dem Gegner 10.",
  "load.tip.3":
    "Ein Panzer kostet 1 Punkt in deiner Basis. Stell dich auf seine Konsole und drück die Aktionstaste.",
  "load.tip.4": "Ein Außenposten kostet 30 Punkte und baut danach näher am Gegner.",
  "load.tip.5": "Ab 50 Punkten bietet deine Basis einen Dreadnought und eine Flying Fortress an.",
  "help.caption": "So wird gespielt",
  "help.page": "{n} / {of}",
  "help.back": "Zurück",
  "help.next": "Weiter",
  "help.close": "Schließen",
  "help.scene.breach": "Basis erobert",
  "help.goal.title": "Bring einen Panzer in die gegnerische Basis",
  "help.goal.text":
    "Die rote Basis liegt auf der einen Seite der Arena, die blaue auf der anderen. Das Match ist gewonnen, sobald einer deiner Panzer oder dein Dreadnought durch das gegnerische Tor fährt. Du selbst kannst das nicht, und ein Jet auch nicht.",
  "help.points.title": "Punkte verdienen",
  "help.points.text":
    "Du startest mit 10 Punkten, ein laufendes Einkommen gibt es nicht. Geh zu einem neutralen Geschütz und drück die Aktionstaste, um es zu erobern: Das bringt 1 Punkt, ebenso jeder zerstörte gegnerische Panzer, Jet oder Geschützturm. Den gegnerischen Läufer auszuschalten bringt 10; wirst du selbst ausgeschaltet, kostet dich das 10.",
  "help.buy.title": "Kauf dir deine Armee",
  "help.buy.text":
    "Einheiten gibt es nicht umsonst. Geh in deiner Basis auf die Panzer- oder die Jet-Konsole und drück die Aktionstaste: 1 Punkt, eine Einheit pro Druck. Panzer fahren von selbst zum gegnerischen Tor; Jets aus deiner Basis bewachen sie.",
  "help.outpost.title": "Außenposten und schwere Einheiten",
  "help.outpost.text":
    "Einen neutralen Außenposten übernimmst du mit der Aktionstaste für 30 Punkte. Er baut Panzer für je 2 Punkte, viel näher am Gegner, und seine Jets fliegen zum Angriff. Sobald du 50 Punkte hast, bietet deine Basis außerdem einen Dreadnought und eine Flying Fortress an, von jedem immer nur einen.",
  "help.defend.title": "Halte dein eigenes Tor",
  "help.defend.text":
    "Der Gegner macht dasselbe. Stoppe seine Panzer, bevor sie dein Tor erreichen. Die Geschütze, die du erobert hast, und die in deiner Basis schießen auf alles, was vorbeikommt. Halte sie also am Leben.",
  "help.controls.title": "Dein Läufer",
  "help.controls.text":
    "Du bewegst dich, zielst mit der Zielerfassung und feuerst drei Waffen: eine Kanone, eine schwere Waffe und eine Spezialwaffe. Die Aktionstaste erobert, übernimmt und kauft. Tasten und Gamepad stellst du unter Einstellungen, Steuerung konfigurieren ein.",
  "help.key.move": "Bewegen",
  "help.key.gun": "Kanone",
  "help.key.heavy": "Schwer",
  "help.key.special": "Spezial",
  "help.key.action": "Aktion",
};

export const MESSAGES: Readonly<Record<Locale, Dictionary<MessageKey>>> = { en: EN, de: DE };

/**
 * German for the original's own strings, by their English text (trimmed).
 * test/i18n.test.ts walks the generated data and fails on a shown string that
 * is neither here nor in ORIGINAL_KEPT.
 */
export const ORIGINAL_DE: Readonly<Record<string, string>> = {
  // Windows' own buttons.
  OK: "OK",
  Ok: "OK",
  Cancel: "Abbrechen",
  Yes: "Ja",
  No: "Nein",

  // The front end's buttons and read-outs (frontendData: panel labels).
  "NEW GAME": "NEUES SPIEL",
  "LOAD GAME": "SPIEL LADEN",
  "SAVE GAME": "SPIEL SPEICHERN",
  "HOST GAME": "SPIEL HOSTEN",
  "JOIN GAME": "SPIEL BEITRETEN",
  PREFERENCES: "EINSTELLUNGEN",
  HELP: "HILFE",
  QUIT: "BEENDEN",
  START: "START",
  CANCEL: "ABBRECHEN",
  BRIEFING: "BRIEFING",
  map: "Karte",
  mode: "Modus",
  "1 PLAYER": "1 SPIELER",
  "2 PLAYER": "2 SPIELER",
  "Connected To:": "Verbunden mit:",

  // PREFERENCES and its sub-dialogs (templates 0x65, 0x98, 0x71, 0xa5).
  Fullscreen: "Vollbild",
  "Controller Configuration": "Steuerung konfigurieren",
  Audio: "Audio",
  "Sound Effects Volume": "Lautstärke Effekte",
  "Music Volume": "Lautstärke Musik",
  "Movies Volume": "Lautstärke Filme",
  Off: "Aus",
  Max: "Max",
  "Player 1": "Spieler 1",
  "Player 2": "Spieler 2",
  "Select Default Profile": "Standardprofil wählen",
  "Choose Controller Profile": "Steuerungsprofil wählen",
  Keyboard: "Tastatur",
  "Keyboard (WASD)": "Tastatur (WASD)",

  // The fourteen actions (input/bindings.ts SLOT_NAMES, the controls template).
  "Move Forward": "Vorwärts",
  "Move Backward": "Rückwärts",
  "Turn Right": "Rechts drehen",
  "Turn Left": "Links drehen",
  "Gun Weapon": "Kanone",
  "Action Key": "Aktionstaste",
  "Special Weapon": "Spezialwaffe",
  Jump: "Springen",
  "Map Key": "Kartentaste",
  "Camera Key": "Kamerataste",
  "Jink Left": "Ausweichen links",
  "Jink Right": "Ausweichen rechts",
  "Heavy Weapon": "Schwere Waffe",
  "Change Target": "Ziel wechseln",

  // The in-game menu (template 0xa6).
  "Resume Game": "Weiterspielen",
  "Abort Game": "Spiel abbrechen",
  Controller: "Steuerung",

  // HOST GAME / JOIN GAME (templates 0xa8, 0xa7).
  "Host Network Game": "Netzwerkspiel hosten",
  "Join Network Game": "Netzwerkspiel beitreten",
  "Connection type": "Verbindungstyp",
  "Game Name": "Spielname",
  "Player Name": "Spielername",
  "Connection Status": "Verbindungsstatus",
  "Network Games Available": "Verfügbare Netzwerkspiele",
  Host: "Hosten",
  Join: "Beitreten",

  // The camera caption (fcopPresentation CAMERA_NAMES).
  "Standard Camera": "Standardkamera",
  "Close-Up Camera": "Nahkamera",
  "Standard Side Camera": "Standard-Seitenkamera",
  "Close-Up Side Camera": "Nah-Seitenkamera",
  "Sky Camera": "Himmelskamera",
  "Crowd Control Camera": "Crowd-Control-Kamera",
  "Crowd Control Side Camera": "Crowd-Control-Seitenkamera",

  // The results page (render/results/fcopResults.generated.ts).
  "W I N N E R": "S I E G E R",
  "L O S E R": "V E R L I E R E R",
  Created: "Gebaut",
  Destroyed: "Zerstört",
  Claimed: "Erobert",
  Deaths: "Tode",
  Kills: "Abschüsse",
  Tanks: "Panzer",
  Turrets: "Geschütze",
  "Outposts Claimed": "Eroberte Außenposten",
  "Current Points": "Aktuelle Punkte",
  "Points Scored": "Erzielte Punkte",
  "Total Time": "Gesamtzeit",
  "First Death": "Erster Tod",
  "First Outpost": "Erster Außenposten",
  "Time as Walker": "Zeit als Walker",
  "Time as Hovercraft": "Zeit als Hovercraft",
};

/**
 * The original's strings that are shown and deliberately NOT translated:
 * proper nouns and product names. Listed so the coverage test can tell "kept"
 * from "forgotten".
 */
export const ORIGINAL_KEPT: readonly string[] = [
  "PRECINCT ASSAULT",
  "CRIME WAR",
  // The results page: the original's unit names.
  "Jets",
  "Dreadnoughts",
  "Flying Fortresses",
  "Walkers",
  "Sidewinder Gamepad",
  "Gravis Gamepad",
];
