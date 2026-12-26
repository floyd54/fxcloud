/*
 * i18n.js - the whole translation layer, no framework, no fetch.
 *
 * Every dictionary lives in this one file, so a language switch costs zero
 * round trips and the pages can never render half-translated while a second
 * asset loads. Non-ASCII letters are spelled with \uXXXX escapes (German
 * umlauts; see the cheat sheet below) so this file stays pure ASCII; the
 * browser decodes them and the UI renders proper text. See TRANSLATING.md
 * for what a new language needs.
 *
 * English stays the default: without a stored choice the UI starts on
 * English. German is the first flag in the switcher (and the first
 * language this file translates), Klingon the last - the order is CODES.
 * Anyone who wants another language picks it once and the choice sticks.
 * English is also the source text in the HTML and the safety net for a
 * key no dictionary has covered yet.
 *
 *   t(key, params)   translate; falls back to English, then to the key itself
 *   setLang(code)    switch, persist in localStorage, re-apply, notify
 *   apply(root)      re-stamp every [data-i18n*] node under root
 *   init()           detect the language, stamp the document, draw the
 *                    language dropdown (current flag opens the menu)
 *
 * Static HTML keeps its English text as the fallback (and for no-JS readers);
 * every translated element carries a data-i18n* attribute naming its key:
 *
 *   data-i18n="key"          textContent
 *   data-i18n-ph="key"       placeholder
 *   data-i18n-title="key"    title
 *   data-i18n-aria="key"     aria-label
 *
 * Dynamic strings call t() directly and re-render themselves when the
 * "fxcloud:langchange" event fires on document.
 */
(function () {
  "use strict";

  // Umlaut cheat sheet: a=\u00e4 o=\u00f6 u=\u00fc s=\u00df
  //                     A=\u00c4 O=\u00d6 U=\u00dc
  var DE = {
    // topbar
    "nav.settings": "Einstellungen",
    "nav.admin": "Benutzerverwaltung",
    "decrypt.menu": "Entschl\u00fcsseln",
    "decrypt.confirm": "Die Versionen werden beim Entschl\u00fcsseln verworfen - wie beim Verschl\u00fcsseln. Fortfahren?",
    "nav.help": "Hilfe",
    "nav.about": "\u00dcber fxcloud",
    "about.title": "\u00dcber fxcloud",
    "about.tagline": "Eine pers\u00f6nliche Cloud in einem einzigen Binary.",
    "about.guide": "Benutzerhandbuch",
    "nav.signout": "Abmelden",
    "storage.title": "Belegter Speicher vom Kontingent",
    "storage.of": "{used} von {quota}",
    "lang.aria": "Sprache",

    // toolbar
    "files.new": "Neue Datei",
    "files.newFolder": "Neuer Ordner",
    "files.upload": "Datei hochladen",
    "files.uploadFolder": "Ordner hochladen",
    "files.trash": "Papierkorb",
    "files.emptyTrash": "Papierkorb leeren",
    "files.showHidden": "Versteckte anzeigen",
    "files.showHiddenHint":
      "Dateien und Ordner anzeigen, deren Name mit einem Punkt beginnt",
    "files.selectAll": "Alle Eintr\u00e4ge in diesem Ordner ausw\u00e4hlen",
    "files.loading": "L\u00e4dt\u2026",
    "crumb.home": "Start",
    "view.grid": "Raster",
    "view.list": "Liste",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Zeitleiste",
    "files.view": "Ansicht",
    "search.placeholder": "Suchen",
    "search.empty": "Keine Treffer",
    "search.regex": "Regex",
    "search.indexPartial": "Der Index ist unvollst\u00e4ndig - zu viel Text zum Indexieren.",
    "search.lockedHint": "Entsperren, um verschl\u00fcselte Inhalte zu durchsuchen.",
    "search.indexFailed": "Der Index konnte nicht aufgebaut werden - Klartext wird trotzdem durchsucht.",
    "search.inName": "Dateiname",
    "search.inText": "Inhalt",
    "search.truncated": "Nur ein Teil der Treffer passt - die Anfrage verfeinern.",
    "search.failed": "Suche fehlgeschlagen - erneut versuchen.",
    "timeline.newest": "Neueste zuerst",
    "timeline.oldest": "\u00c4lteste zuerst",
    "drop.a": "Dateien",
    "drop.b": "oder ganze Ordner",
    "drop.c": "hierher ziehen zum Hochladen - oder oben die Schaltfl\u00e4chen benutzen.",

    // table headers
    "table.name": "Name",
    "table.size": "Gr\u00f6\u00dfe",
    "table.modified": "Ge\u00e4ndert",

    // bulk action bar
    "bulk.one": "1 Eintrag ausgew\u00e4hlt",
    "bulk.n": "{n} Eintr\u00e4ge ausgew\u00e4hlt",
    "bulk.download": "Herunterladen",
    "bulk.move": "Verschieben nach\u2026",
    "bulk.copy": "Kopieren nach\u2026",
    "bulk.share": "Freigeben",
    "bulk.delete": "L\u00f6schen",
    "bulk.restore": "\u267d Wiederherstellen",
    "bulk.purge": "Endg\u00fcltig l\u00f6schen",
    "bulk.clear": "Auswahl aufheben",

    // shared verbs (row menu and dialogs)
    "act.open": "\u00d6ffnen",
    "act.edit": "Bearbeiten",
    "act.preview": "Vorschau",
    "act.rename": "Umbenennen",
    "act.close": "Schlie\u00dfen",
    // office editor overlay (concepts/office.md)
    "office.open": "Im Office-Editor \u00f6ffnen",
    "office.close": "Editor schlie\u00dfen",
    "office.failed": "Office-Editor konnte nicht ge\u00f6ffnet werden",
    "act.cancel": "Abbrechen",
    "act.save": "Speichern",
    "act.discard": "Verwerfen",
    "act.remove": "Entfernen",
    "act.restore": "Wiederherstellen",
    "act.items": "{n} Eintr\u00e4ge",
    "act.itemsP": "{n} Eintr\u00e4ge",

    // rows
    "row.select": "Ausw\u00e4hlen",
    "row.actions": "Aktionen",
    "row.folder": "Ordner",
    "row.damaged": "Besch\u00e4digter Inhalt (Pr\u00fcfsumme fehlgeschlagen)",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "Email (optional, f\u00fcr die Passwort-Wiederherstellung)",
    "settings.emailTitle": "Email (Passwort-Wiederherstellung)",
    "settings.emailHint":
      "Eine best\u00e4tigte Adresse kann ein vergessenes Passwort wiederherstellen; eine unbest\u00e4tigte stellt nichts wieder her.",
    "settings.emailLabel": "Adresse",
    "settings.emailStatus": "Status",
    "settings.emailPassword": "Aktuelles Passwort",
    "settings.emailResend": "Best\u00e4tigungsmail erneut senden",
    "settings.emailNone": "keine hinterlegt",
    "settings.emailVerified": "best\u00e4tigt",
    "settings.emailPending": "unbest\u00e4tigt - den Link in der Mail \u00f6ffnen",
    "settings.emailSaved": "Eine Best\u00e4tigungsmail ist unterwegs.",
    "settings.emailFailed": "Speichern fehlgeschlagen - Adresse und Passwort pr\u00fcfen.",
    "nudge.email":
      "Hinterlege in den Einstellungen eine Wiederherstellungs-Email - ohne sie kann nur ein Administrator ein vergessenes Passwort zur\u00fccksetzen.",
    "nudge.dismiss": "Sp\u00e4ter",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "Feedback",
    "feedback.title": "Feedback senden",
    "feedback.hint": "Was funktioniert, was nicht? Ein Satz gen\u00fcgt. Die Notiz geht an den Admin der Instanz.",
    "feedback.tried": "Was hast du schon ausprobiert?",
    "feedback.tryVideos": "Videos (auch gro\u00dfe)",
    "feedback.tryShare": "Teilen in fxcloud aus anderen Apps",
    "feedback.tryReset": "Das Zur\u00fccksetzen des Passworts",
    "feedback.tryOffice": "Office-Dokumente",
    "feedback.note": "Deine Notiz",
    "feedback.send": "Senden",
    "feedback.sent": "Danke - die Notiz ist unterwegs.",
    "feedback.failed": "Senden fehlgeschlagen - in einer Minute nochmal.",
    "preview.codec": "Dieser Videocodec kann in diesem Browser nicht decodiert werden - die App spielt ihn ab.",
    // the password reset (the mailed link's page)
    "login.forgot": "Passwort vergessen?",
    "reset.title": "Passwort zur\u00fccksetzen - fxcloud",
    "reset.tagline": "Setze ein neues Passwort f\u00fcr dein Konto.",
    "reset.user": "Benutzername",
    "reset.send": "Link senden",
    "reset.sent": "Existiert das Konto mit best\u00e4tigter Adresse, ist der Link unterwegs.",
    "reset.new": "Neues Passwort",
    "reset.repeat": "Passwort wiederholen",
    "reset.recovery": "Wiederherstellungsschl\u00fcssel (optional)",
    "reset.e2e":
      "Verschl\u00fcsselte Dateien sind mit dem ALTEN Passwort gesperrt: nur der Wiederherstellungsschl\u00fcssel \u00f6ffnet sie nach dem Zur\u00fccksetzen. Ohne ihn bleiben sie gesperrt.",
    "reset.save": "Neues Passwort speichern",
    "reset.check": "Passwort pr\u00fcfen: mindestens 8 Zeichen und beide Felder gleich.",
    "reset.rcvBad": "Dieser Wiederherstellungsschl\u00fcssel \u00f6ffnet dieses Konto nicht.",
    "reset.failed": "Der Link ist ung\u00fcltig oder abgelaufen - bitte einen neuen anfordern.",
    "reset.doneKeys": "Passwort ge\u00e4ndert und deine Dateien sind lesbar. Melde dich an.",
    "reset.doneLocked": "Passwort ge\u00e4ndert. Verschl\u00fcsselte Dateien bleiben gesperrt bis zum Wiederherstellungsschl\u00fcssel (Einstellungen).",
    "reset.back": "Zur\u00fcck zur Anmeldung",
    "row.purgeOn": "Wird am {date} automatisch gel\u00f6scht",
    "row.encTitle":
      "im Browser verschl\u00fcsselt - der Server speichert nur Chiffretext",

    // empty states
    "empty.hidden1": "Hier sind nur versteckte Dateien.",
    "empty.hidden2":
      "Schalte <b>Versteckte anzeigen</b> in der Werkzeugleiste ein, um sie zu sehen.",
    "empty.trash": "Der Papierkorb ist leer.",
    "empty.folder1": "Dieser Ordner ist leer.",
    "empty.folder2": "Lade eine Datei hoch oder erstelle einen Ordner, um zu beginnen.",

    // share dialog
    "share.title1": "Freigabe f\u00fcr \"{name}\"",
    "share.titleN": "{n} Eintr\u00e4ge freigeben",
    "share.userAria": "Benutzer f\u00fcr die Freigabe",
    "share.perm.read": "Lesen",
    "share.perm.write": "Schreiben",
    "share.perm.create": "Erstellen",
    "share.perm.delete": "L\u00f6schen",
    "share.perm.share": "Weitergeben",
    "share.add": "Freigeben",
    "share.cannotLoad": "Benutzer k\u00f6nnen nicht geladen werden",
    "share.everySelected":
      "Jeder ausgew\u00e4hlte Eintrag erh\u00e4lt dieselbe Freigabe und dieselben Rechte.",
    "share.none": "Noch mit niemandem freigegeben.",
    "share.noUsers": "Noch keine weiteren Benutzer",
    "share.inactive": " \u2014 inaktiv",
    "share.fp": "Schl\u00fcsselfingerabdruck von {user}: ",
    "share.noEnc":
      "{user} hat keine Verschl\u00fcsselung eingerichtet - verschl\u00fcsselte Eintr\u00e4ge bleiben f\u00fcr sie unlesbar.",
    "share.changedShort": "Schl\u00fcssel ge\u00e4ndert: {new} (vorher {old})",
    "share.confirmChanged":
      "Der Schl\u00fcsselfingerabdruck von {user} hat sich GE\u00c4NDERT.\n\n" +
      "Vorher: {before}\nJetzt:  {now}\n\n" +
      "Eine \u00c4nderung ist nach einer Wiederherstellung oder einem neuen Ger\u00e4t normal - " +
      "und genau so w\u00fcrde ein Server in der Mitte jemandem anderen seinen eigenen " +
      "Schl\u00fcssel aush\u00e4ndigen. Vergleiche den neuen Fingerabdruck au\u00dferhalb von fxcloud, " +
      "bevor du etwas Verschl\u00fcsseltes freigibst. Fortfahren?",
    "share.confirmNew":
      "Schl\u00fcsselfingerabdruck von {user}:\n\n    {fp}\n\n" +
      "Vergleiche ihn mit dem, was die Person in ihrem eigenen fxcloud sieht " +
      "(Abzeichen, dann \"Schl\u00fcsselinfo anzeigen\"), wenn du sicher sein willst, " +
      "dass niemand dazwischen sitzt. Ab jetzt wird er gemerkt, damit eine " +
      "sp\u00e4tere \u00c4nderung auff\u00e4llt. Fortfahren?",
    "share.noKeyConfirm":
      "{user} hat keine Verschl\u00fcsselung eingerichtet, verschl\u00fcsselte Eintr\u00e4ge " +
      "k\u00f6nnen von dieser Seite nicht ge\u00f6ffnet werden.\n\nTrotzdem freigeben?",
    "share.cancelled":
      "Freigabe abgebrochen: mit gesperrten Schl\u00fcsseln kann kein Umschlag versiegelt werden.",
    "share.result": "{n} von {m} Eintr\u00e4gen mit {user} freigegeben.",
    "share.nothing": "Es wurde nichts freigegeben.",

    // version history dialog
    "versions.history": "Versionsverlauf",
    "versions.title1": "Versionsverlauf von \"{name}\"",
    "versions.empty": "Noch keine fr\u00fcheren Versionen.",
    "versions.current": "Aktuell",
    "versions.restoreConfirm":
      "Diese Version wiederherstellen? Der aktuelle Inhalt wird die neueste Version.",
    "versions.deleteConfirm": "Diese Version und ihre Bytes l\u00f6schen?",

    // move / copy dialog
    "transfer.moveTitle": "{what} verschieben nach\u2026",
    "transfer.copyTitle": "{what} kopieren nach\u2026",
    "transfer.moveHere": "Hierher verschieben",
    "transfer.copyHere": "Hierher kopieren",
    "transfer.noSub": "Keine Unterordner hier.",
    "transfer.noKeyMove":
      "Ein verschl\u00fcsselter Eintrag kann nicht verschoben werden, solange dieser Tab keine Schl\u00fcssel h\u00e4lt.",
    "transfer.ownerMoveOnly":
      "Ein verschl\u00fcsselter Eintrag kann nur von seinem Eigent\u00fcmer verschoben werden: sein Schl\u00fcsselrecord muss an das Ziel neu gebunden werden.",
    "transfer.noneMove": "Keiner der ausgew\u00e4hlten Eintr\u00e4ge darf verschoben werden.",
    "transfer.noneCopy": "Keiner der ausgew\u00e4hlten Eintr\u00e4ge darf kopiert werden.",
    "transfer.copyBlocked":
      "{what} kann nicht kopiert werden.\n\nEine Kopie erh\u00e4lt eine neue Zeilen-ID, " +
      "und das Neuverpacken eines Schl\u00fcsselsatzes f\u00fcr eine neue Zeile ist im Kopieren " +
      "noch nicht vorgesehen. Verschiebe die Eintr\u00e4ge stattdessen oder lade sie herunter " +
      "und wieder hoch.",
    "transfer.rollback":
      "\"{name}\" konnte nicht verschoben werden ({msg}), und sein Schl\u00fcsselsatz " +
      "konnte auch nicht zur\u00fcckgesetzt werden.\n\nSein Satz nennt jetzt den Zielordner - " +
      "verschiebe ihn dorthin, sobald die Verschiebung erlaubt ist, und er \u00f6ffnet sich wieder.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "Name des neuen Ordners:",
    "prompt.newFile": "Name der neuen Datei:",
    "prompt.rename": "Umbenennen in:",
    "file.textOnly":
      "Hier k\u00f6nnen nur Textdateien erstellt werden (.txt, .md, .csv, Code, ...).\n" +
      "Lade andere Dateitypen stattdessen hoch.",
    "file.encFail":
      "Die neue Datei konnte nicht verschl\u00fcsselt werden und wurde deshalb entfernt: {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "Diesen Eintrag endg\u00fcltig l\u00f6schen? Das kann nicht r\u00fcckg\u00e4ngig gemacht werden.",
    "confirm.purgeN":
      "{n} Eintr\u00e4ge endg\u00fcltig l\u00f6schen? Das kann nicht r\u00fcckg\u00e4ngig gemacht werden.",
    "confirm.emptyTrash":
      "Papierkorb leeren? Jeder darin enthaltene Eintrag wird endg\u00fcltig gel\u00f6scht.",
    "confirm.moveFolder":
      "Ordner \"{name}\" und alles darin in den Papierkorb verschieben?",
    "confirm.moveFile": "Datei \"{name}\" in den Papierkorb verschieben?",
    "confirm.bulkDelete":
      "{n} von {m} ausgew\u00e4hlten Eintr\u00e4gen in den Papierkorb verschieben?",
    "batch.files": "{k} Datei(en) \u00b7 {size}",
    "batch.folders": "{k} Ordner(en) \u00b7 mit allem darin",
    "batch.skipped":
      "{missing} von {total} ausgew\u00e4hlten Eintr\u00e4gen \u00fcbersprungen \u2014 fehlende Berechtigung.",
    "batch.failed": "{failed} von {n} Eintr\u00e4gen fehlgeschlagen:",

    // upload, preview, editor
    "upload.at": "Lade {i}/{n} hoch \u2014 {path}",
    "upload.encrypted": " (verschl\u00fcsselt)",
    "upload.failed": "{n} von {m} Eintr\u00e4gen konnten nicht hochgeladen werden:",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy": "Vorschau fehlgeschlagen: {why} - stattdessen herunterladen.",
    "preview.failed":
      "Vorschau fehlgeschlagen - die Datei ist m\u00f6glicherweise nicht verf\u00fcgbar. Stattdessen herunterladen.",
    "preview.decrypting": "Vorschau wird entschl\u00fcsselt...",
    "preview.encHint":
      "diese Datei ist verschl\u00fcsselt - Verschl\u00fcsselung \u00fcber das Abzeichen aktivieren, um sie anzuzeigen",
    "preview.encEditHint":
      "diese Datei ist verschl\u00fcsselt - Verschl\u00fcsselung \u00fcber das Abzeichen aktivieren, um sie zu bearbeiten",
    "preview.newTab": "In neuem Tab \u00f6ffnen",
    "preview.pdfNoEmbed": "Dieser Browser kann PDFs nicht in der Seite anzeigen - in einem neuen Tab \u00f6ffnen.",
    "preview.prev": "Vorheriges",
    "preview.next": "N\u00e4chstes",
    "editor.loading": "l\u00e4dt...",
    "editor.saving": "speichert...",
    "editor.saved": "gespeichert",
    "editor.loadFailed": "Laden fehlgeschlagen: {msg}",
    "editor.saveFailed": "Speichern fehlgeschlagen: {msg}",
    "editor.unsaved": "* ungespeichert",
    "editor.unsaved.title": "Ungespeicherte \u00c4nderungen",
    "editor.unsaved.body": "In \"{name}\" gibt es ungespeicherte \u00c4nderungen.",
    "editor.meta": "{lines} Zeilen, {chars} Zeichen",
    "editor.markdown": "Markdown",

    // folder README banner
    "readme.more": "Mehr anzeigen",
    "readme.less": "Weniger anzeigen",

    // settings dialog
    "settings.title": "Einstellungen",
    "settings.account": "Konto",
    "settings.appearance": "Darstellung",
    "settings.username": "Benutzername",
    "settings.since": "Mitglied seit",
    "settings.storage": "Speicher",
    "settings.displayName": "Anzeigename",
    "settings.theme": "Farbschema",
    "settings.light": "Hell",
    "settings.dark": "Dunkel",
    "settings.password": "Passwort",
    "settings.passCurrent": "Aktuelles Passwort",
    "settings.passNew": "Neues Passwort (mindestens 8 Zeichen)",
    "settings.passChange": "Passwort \u00e4ndern",
    "settings.passkeys": "Passkeys",
    "settings.passkeysHint":
      "Ein Passkey meldet dich mit PIN oder Biometrie statt mit einem Passwort an. " +
      "Der private Teil bleibt auf deinem Ger\u00e4t; der Server speichert nur den " +
      "\u00f6ffentlichen Schl\u00fcssel, sodass ein verlorenes Ger\u00e4t hier entfernt werden kann.",
    "settings.addPasskey": "Passkey hinzuf\u00fcgen",
    "settings.sessions": "Sitzungen",
    "settings.sessionsHint":
      "Jede Anmeldung ist eine eigene Sitzung, mit dem Ger\u00e4t, auf dem " +
      "sie entstanden ist. Beende diejenigen, die du nicht erkennst - " +
      "dieses Ger\u00e4t ist dann sofort abgemeldet.",
    "settings.sessionCurrent": "{device} (dieses Ger\u00e4t)",
    "settings.sessionUnknown": "unbekanntes Ger\u00e4t",
    "settings.sessionCreated": "angemeldet am {date}",
    "settings.sessionLastUsed": "zuletzt genutzt {date}",
    "settings.sessionExpires": "g\u00fcltig bis {date}",
    "settings.sessionEndConfirm":
      "Diese Sitzung beenden? {device} ist dann sofort abgemeldet.",
    "settings.sessionRevokeOthersConfirm":
      "\u00dcberall anders abmelden? Jedes andere Ger\u00e4t muss sich neu anmelden.",
    "settings.sessionEnded": "Sitzungen abgemeldet: {n}.",
    "settings.sessionsRevokeOthers": "\u00fcberall anders abmelden",
    "settings.lang": "Sprache",
    "settings.langHint": "Wird sofort \u00fcbernommen und in diesem Browser gemerkt.",
    "settings.nameEmpty": "Der Anzeigename darf nicht leer sein.",
    "settings.nameSaved": "Anzeigename gespeichert.",
    "settings.themeSaved": "Farbschema gespeichert.",
    "settings.passShort":
      "Das neue Passwort muss mindestens 8 Zeichen lang sein.",
    "settings.passChanged":
      "Passwort ge\u00e4ndert. Andere Sitzungen dieses Kontos wurden abgemeldet.",
    "settings.versioning": "Versionsverlauf",
    "settings.versioningHint":
      "Wie viele Versionen pro Datei behalten werden. 0 hebt die jeweilige Grenze auf.",
    "settings.keepN": "Versionen pro Datei",
    "settings.keepDays": "Aufbewahrung in Tagen",
    "settings.versioningSaved": "Aufbewahrung gespeichert.",

    // passkeys
    "passkey.added": "hinzugef\u00fcgt {date}",
    "passkey.lastUsed": "zuletzt verwendet {date}",
    "passkey.empty": "Noch keine Passkeys registriert.",
    "passkey.nameEmpty": "Der Passkey-Name darf nicht leer sein.",
    "passkey.renamed": "Passkey umbenannt.",
    "passkey.removed": "Passkey entfernt.",
    "passkey.cancelled": "Die Passkey-Erstellung wurde abgebrochen.",
    "passkey.addedStatus": "Passkey hinzugef\u00fcgt.",
    "passkey.https":
      "Passkeys ben\u00f6tigen HTTPS (oder localhost) - dieser Browser blockiert sie hier.",
    "passkey.namePrompt":
      "Name f\u00fcr den neuen Passkey (zum Beispiel: \"Telefon\", \"Sicherheitsschl\u00fcssel\"):",
    "passkey.renamePrompt": "Neuer Name f\u00fcr diesen Passkey:",
    "passkey.deviceRefused":
      "Die Passkey-Erstellung wurde abgebrochen oder vom Ger\u00e4t abgelehnt.",
    "passkey.removeConfirm":
      "Passkey \"{label}\" entfernen? Dieses Ger\u00e4t kann sich damit nicht mehr anmelden.",

    // admin table + reset dialog
    "admin.title": "Benutzerverwaltung",
    "admin.user": "Benutzer",
    "admin.email": "Email",
    "admin.verified": "best\u00e4tigt",
    "admin.unverified": "unbest\u00e4tigt",
    "admin.status": "Status",
    "admin.role": "Rolle",
    "admin.quota": "Kontingent",
    "admin.active": "Aktiv",
    "admin.inactive": "Inaktiv",
    "admin.pendingCount": "{n} inaktiv",
    "admin.admin": "Admin",
    "admin.member": "Mitglied",
    "admin.quotaMiB": "Kontingent in MiB",
    "admin.used": "{size} belegt",
    "admin.deactivate": "Deaktivieren",
    "admin.activate": "Aktivieren",
    "admin.revoke": "Admin entziehen",
    "admin.make": "Zum Admin machen",
    "admin.resetPw": "Passwort zur\u00fccksetzen",
    "admin.deleteUser": "Konto endg\u00fctig l\u00f6schen",
    "admin.deleteUserConfirm":
      "Dieses Konto und alle seine Daten (Dateien, Schl\u00fcssel, Sitzungen, Freigaben) werden unwiederbringlich gel\u00f6scht. Fortfahren?",
    "admin.quotaBad": "Das Kontingent muss eine nicht negative Zahl in MiB sein.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "Gruppenordner",
    "admin.tabUsers": "Benutzer",
    "group.empty": "Noch keine Gruppenordner.",
    "group.newName": "Name der neuen Gruppe",
    "group.newQuota": "Kontingent in MiB",
    "group.create": "Gruppe anlegen",
    "group.created": "Gruppe \"{name}\" ist bereit.",
    "group.delete": "Gruppe l\u00f6schen",
    "group.deleteConfirm":
      "Gruppe \"{name}\" l\u00f6schen? Sie muss zuerst leer sein: keine Mitglieder, keine Ordner.",
    "group.rename": "Gruppe umbenennen",
    "group.members": "Mitglieder",
    "group.addMember": "Mitglied hinzuf\u00fcgen",
    "group.addUsername": "Benutzername",
    "group.pickUser": "Benutzer ausw\u00e4hlen",
    "group.makeManager": "Zum Manager machen",
    "group.makeMember": "Zum Mitglied machen",
    "group.manager": "Manager",
    "group.member": "Mitglied",
    "group.newFolder": "Neuer Gruppenordner",
    "group.pick": "Gruppe",
    "group.folderName": "Ordnername",
    "group.bootstrap": "Ordner anlegen",
    "group.noGroups": "Du geh\u00f6rst noch zu keinem Gruppenordner.",
    "group.badge": "Gruppenordner",
    "group.distribute": "Ordner-Schl\u00fcssel verteilen",
    "group.distributeFolder": "Ordner: {name}",
    "group.allSet": "Jedes Mitglied hat einen Schl\u00fcssel f\u00fcr diesen Ordner.",
    "group.wrap": "Verschl\u00fcsseln und senden",
    "group.noPublicKey":
      "Noch kein \u00f6ffentlicher Schl\u00fcssel -- dieses Mitglied muss zuerst die Verschl\u00fcsselung einrichten.",
    "group.plainFolder":
      "Dieser Ordner enth\u00e4lt noch keine verschl\u00fcsselten Dateien -- \u00f6ffne ihn und speichere zuerst eine verschl\u00fcsselte Datei.",
    "group.needUnlock":
      "Entsperre die Dateiverschl\u00fcsselung, um Ordner-Schl\u00fcssel zu verteilen.",
    "reset.title": "Tempor\u00e4res Passwort",
    "reset.user": "F\u00fcr {user}:",
    "reset.hint":
      "Gib dieses Passwort an die Person weiter. Es gilt nur f\u00fcr die n\u00e4chste Anmeldung -- " +
      "das Passwort sollte sofort in den Einstellungen ge\u00e4ndert werden.",
    "reset.copy": "Kopieren",
    "reset.done": "Fertig",

    // encryption panes (static HTML)
    "enc.setup.title": "Dateiverschl\u00fcsselung aktivieren",
    "enc.setup.lead1": "Hochgeladene Dateien werden",
    "enc.setup.lead2": "in diesem Browser",
    "enc.setup.lead3":
      "verschl\u00fcsselt, bevor sie dein Ger\u00e4t verlassen. Der Server erh\u00e4lt Chiffretext, " +
      "einen verpackten Schl\u00fcssel und keinen lesbaren Inhalt - er kann weiterhin Dateinamen, " +
      "Gr\u00f6\u00dfe und Freigaben sehen, denn die braucht der Speicherdienst.",
    "enc.setup.useLogin": "Mein fxcloud-Anmeldepasswort verwenden",
    "enc.setup.usePass": "Eine eigene Passphrase w\u00e4hlen",
    "enc.setup.passLabel": "Dein fxcloud-Anmeldepasswort",
    "enc.passphrase": "Speicher-Passphrase",
    "enc.repeatPass": "Passphrase wiederholen",
    "enc.setup.go": "Weiter",
    "enc.setup.hintLogin":
      "Die Anmeldung l\u00e4sst den Server ohnehin einen 64-MiB-Argon2id-Hash berechnen, " +
      "sodass ein starkes Passwort f\u00fcr beides reicht. Dein Browser kann das Feld aus " +
      "deinem Anmeldepasswort ausf\u00fcllen, und es wird vor der Schl\u00fcsselerstellung " +
      "gegen dein Konto gepr\u00fcft.",
    "enc.setup.hintSep":
      "Eine eigene Passphrase wird nie irgendwohin gesendet; hier l\u00e4uft nur die " +
      "64-MiB-Argon2id-Ableitung. Es ist ein weiteres Geheimnis zum Aufbewahren: " +
      "ohne sie k\u00f6nnen deine Dateien nicht wieder ge\u00f6ffnet werden.",
    "enc.saved.title": "Wiederherstellungsschl\u00fcssel speichern",
    "enc.saved.lead":
      "Das ist der einzige Weg zur\u00fcck zu deinen verschl\u00fcsselten Dateien, falls die " +
      "Passphrase vergessen wird. Du kannst ihn in den Einstellungen jederzeit " +
      "wieder anzeigen, solange du das Passwort kennst - und dort neu ausstellen.",
    "enc.saved.dl": "Wiederherstellungsschl\u00fcssel herunterladen",
    "enc.saved.ack":
      "Ich habe diesen Wiederherstellungsschl\u00fcssel sicher und offline gespeichert.",
    "enc.saved.hint":
      "Wer diese Datei besitzt, kann deine Dateien entschl\u00fcsseln. Wenn du sie und die " +
      "Passphrase verlierst, kann niemand - auch wir nicht - sie wieder lesen.",
    "enc.saved.go": "Verschl\u00fcsselung aktivieren",
    "enc.unlock.title": "Dieser Tab ist unverschl\u00fcsselt",
    "enc.unlock.lead":
      "Gib deine Speicher-Passphrase ein, um die Verschl\u00fcsselung hier zu aktivieren: " +
      "neue Dateien und Uploads werden dann in diesem Browser verschl\u00fcsselt, und die " +
      "verschl\u00fcsselten Dateien dieses Kontos \u00f6ffnen sich. Die Schl\u00fcssel bleiben nur " +
      "im Speicher dieses Tabs - ein Neuladen bringt dich wieder auf Unverschl\u00fcsselt.",
    "enc.unlock.recover": "Wiederherstellungsschl\u00fcssel verwenden",
    "enc.unlock.go": "Entsperren",
    "enc.recover.title": "Mit Wiederherstellungsschl\u00fcssel wiederherstellen",
    "enc.recover.lead":
      "F\u00fcge die 64 Hex-Ziffern ein und w\u00e4hle dann eine neue Speicher-Passphrase. " +
      "Alle bestehenden verschl\u00fcsselten Dateien funktionieren weiter: Nur die " +
      "\u00e4u\u00dfere H\u00fclle wird ersetzt.",
    "enc.recover.keyLabel": "Wiederherstellungsschl\u00fcssel",
    "enc.recover.passLabel": "Neue Speicher-Passphrase",
    "enc.recover.back": "Zur\u00fcck",
    "enc.recover.go": "Wiederherstellen",
    "enc.info.title": "Verschl\u00fcsselung ist aktiv",
    "enc.info.lead":
      "Uploads werden in diesem Browser verschl\u00fcsselt. Vergleiche den Fingerabdruck " +
      "unten mit dem, was die andere Person angezeigt bekommt, bevor du einem " +
      "Schl\u00fcsseltaustausch vertraust (DECISION 6).",
    "enc.info.fpLabel": "Schl\u00fcsselfingerabdruck",
    "enc.info.lock": "F\u00fcr diesen Tab ausschalten",

    // fxenc runtime strings
    "enc.badge.setup": "Uploads verschl\u00fcsseln",
    "enc.badge.locked": "\uD83D\uDD13 Unverschl\u00fcsselt",
    "enc.badge.unlocked": "\uD83D\uDD12 Verschl\u00fcsselt",
    "enc.badge.unlocking": "Wird entsperrt\u2026",
    "enc.title.setup":
      "Die clientseitige Verschl\u00fcsselung ist noch nicht eingerichtet. Hochgeladene " +
      "Dateien werden so gespeichert, bis du sie aktivierst. Klicke, um sie einzurichten.",
    "enc.title.locked":
      "Neue Dateien und Uploads in diesem Tab werden unver\u00e4ndert gespeichert. Klicke, " +
      "um die Verschl\u00fcsselung hier zu aktivieren - dann \u00f6ffnen sich auch die " +
      "verschl\u00fcsselten Dateien dieses Kontos.",
    "enc.title.unlocked":
      "Uploads werden in diesem Browser verschl\u00fcsselt, bevor sie das Ger\u00e4t verlassen. " +
      "Klicke, um sie f\u00fcr diesen Tab abzuschalten oder den Schl\u00fcsselfingerabdruck " +
      "dieses Kontos zu sehen.",
    "enc.unsupported":
      "Dieser Browser hat kein WebCrypto, verschl\u00fcsselte Uploads sind daher nicht " +
      "verf\u00fcgbar. HTTPS (oder localhost) und ein aktueller Browser sind erforderlich.",
    "enc.checkLoginFail":
      "Das Anmeldepasswort konnte nicht gepr\u00fcft werden ({status})",
    "enc.enterLogin": "Gib dein fxcloud-Anmeldepasswort ein.",
    "enc.choosePass": "W\u00e4hle eine Speicher-Passphrase.",
    "enc.mismatch": "Die beiden Passphrasen stimmen nicht \u00fcberein.",
    "enc.checking": "Anmeldepasswort wird gepr\u00fcft\u2026",
    "enc.wrongLogin": "Das ist nicht dein fxcloud-Anmeldepasswort.",
    "enc.deriving": "Schl\u00fcssel werden abgeleitet (Argon2id, 64 MiB)\u2026",
    "enc.enterPass": "Gib deine Speicher-Passphrase ein.",
    "enc.pasteRcv":
      "F\u00fcge die 64 Hex-Ziffern deines Wiederherstellungsschl\u00fcssels ein.",
    "enc.chooseNew": "W\u00e4hle eine neue Speicher-Passphrase.",
    "enc.rcvLen": "Ein Wiederherstellungsschl\u00fcssel ist 32 Byte - 64 Hex-Ziffern.",
    "enc.openRoot": "Konten-Hauptchl\u00fcssel wird ge\u00f6ffnet\u2026",
    "enc.rewrapping": "Wird unter der neuen Passphrase neu verpackt\u2026",
    "enc.exists":
      "F\u00fcr dieses Konto gibt es bereits einen Schl\u00fcsselsatz; entsperre ihn mit seiner Passphrase.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "Verschl\u00fcsselung entsperren, um diese Datei zu \u00f6ffnen",
    "enc.err.download":
      "Verschl\u00fcsselung entsperren, um diese Datei herunterzuladen",
    "enc.err.preview":
      "Verschl\u00fcsselung entsperren, um diese Datei anzuzeigen",
    "enc.err.save": "Verschl\u00fcsselung entsperren, um diese Datei zu speichern",
    "enc.err.unkeyed":
      "Diese Datei hat keinen gespeicherten Schl\u00fcssel zum \u00d6ffnen",
    "enc.err.unwrapped":
      "Schl\u00fcssel konnte nicht entpackt werden - falsche Passphrase oder die Daten wurden ver\u00e4ndert",
    "enc.err.notFolder": "Das Ziel ist kein Ordner",
    "enc.err.uploadCancelled": "Verschl\u00fcsselter Upload abgebrochen",
    "enc.err.worker": "Krypto-Worker-Fehler",
    "enc.err.workerStopped": "Krypto-Worker wurde beendet",
    "recovery.title": "Recovery-Key",
    "recovery.hint": "Zeigt den Schl\u00fcssel erneut aus oder stellt einen neuen aus - beides braucht dein Speicher-Passwort.",
    "recovery.passLabel": "Speicher-Passwort",
    "recovery.show": "Recovery-Key anzeigen",
    "recovery.regen": "Neuen Schl\u00fcssel ausstellen",
    "recovery.download": "Herunterladen",
    "recovery.confirm": "Alten Recovery-Key ung\u00fcltig machen und einen neuen ausstellen? Der alte \u00f6ffnet das Konto dann nicht mehr.",
    "recovery.wrongPass": "Falsches Passwort - der Schl\u00fcssel konnte nicht ge\u00f6ffnet werden.",
    "recovery.absent": "F\u00fcr dieses Konto ist kein Recovery-Key hinterlegt - hier ausstellen.",
    "recovery.none": "F\u00fcr dieses Konto ist keine Verschl\u00fcsselung eingerichtet.",
    "recovery.shown": "Angezeigt. Offline sichern und nicht in der Cloud ablegen.",
    "recovery.rotated": "Neuer Schl\u00fcssel ausgestellt - der alte ist ung\u00fcltig. Jetzt herunterladen und sicher verwahren.",
    "settings.autoUnlockTitle": "Automatisch entsperren",
    "settings.autoUnlockLabel": "Konto nach dem Anmelden automatisch entsperren",
    "settings.autoUnlockHint": "Auf einem Ger\u00e4t, das sich einmal entsperrt hat, \u00f6ffnet fxcloud ohne Passworteingabe - auch nach Reload, und nach einem Passkey-Login. Das Speicher-Passwort wird dabei nie gespeichert; Aus l\u00f6scht die Freischaltung. Ein neues Ger\u00e4t fragt einmal.",

    "enc.migrate.title": "Vorhandene Dateien verschl\u00fcsseln",
    "enc.migrate.settingsHint": "Durchl\u00e4uft den Ordnerbaum und verschl\u00fcsselt jede Klartextdatei hier im Browser; die Versionshistorie der jeweiligen Datei f\u00e4llt damit weg. Abbruch und Fortsetzen sind jederzeit m\u00f6glich.",
    "enc.migrate.all": "Der gesamte Ordnerbaum",
    "enc.migrate.folder": "Ordner {name}",
    "enc.migrate.idle": "Bereit.",
    "enc.migrate.running": "Verschl\u00fcsselt ...",
    "enc.migrate.cancelled": "Abgebrochen - was bereits verschl\u00fcsselt ist, bleibt verschl\u00fcsselt.",
    "enc.migrate.done": "{enc} verschl\u00fcsselt, {already} bereits, {failed} fehlgeschlagen",
    "enc.migrate.failed": "Fehlgeschlagen: {names}",
    "enc.migrate.continue": "Weiter nach Platz schaffen",
    "enc.migrate.cancel": "Abbrechen",
    "enc.migrate.menu": "Ordner jetzt verschl\u00fcsseln\u2026",
    "enc.rekey.title": "Ordner neu schl\u00fcsseln",
    "enc.rekey.menu": "Ordner neu schl\u00fcsseln\u2026",
    "enc.rekey.running": "Wird neu schl\u00fcsselt ...",
    "enc.rekey.done": "{folders} Ordner neu schl\u00fcsselt, {grantees} Umsch\u00e4lge erneuert, {failed} fehlgeschlagen",
    "enc.rekey.nothing": "Nichts zu tun - darunter kein verschl\u00fcsselter Ordner.",
    "enc.rekey.afterRevoke": "Ordner jetzt neu schl\u00fcsseln? Das sch\u00fctzt alles, was k\u00fcnftig hineinkommt.",
    "enc.rotate.title": "Schl\u00fcssel rotieren",
    "enc.rotate.menu": "Datei-Schl\u00fcssel rotieren\u2026",
    "enc.rotate.confirm": "Schl\u00fcssel der Datei {name} rotieren? Der Inhalt wird neu verschl\u00fcsselt und die Versionshistorie wird verworfen - sie lag unter dem alten Schl\u00fcssel.",
    "enc.rotate.running": "Wird neu verschl\u00fcsselt ...",
    "enc.rotate.done": "{rotated} Datei neu verschl\u00fcsselt, {grantees} Umsch\u00e4lge erneuert, {failed} fehlgeschlagen",
    "names.menu": "Namen verschl\u00fcsseln: {state}",
    "names.title": "Namen verschl\u00fcsseln",
    "names.enc": "Namen werden verschl\u00fcsselt ...",
    "names.dec": "Namen werden entschl\u00fcsselt ...",
    "names.done": "{rows} Namen verarbeitet, {failed} fehlgeschlagen",
    "share.namesNoKey": "Diese Datei hat noch keinen Schl\u00fcssel - aus einem Ordner mit verschl\u00fcsselten Namen lassen sich nur verschl\u00fcsselte Dateien teilen. Erst speichern (verschl\u00fcsseln), dann teilen.",
    "zone.menu": "Verschl\u00fcsselungs-Zone: {state}",
    "zone.on": "ein",
    "zone.off": "aus",
    "zone.needUnlock": "Dieser Ordner ist eine Verschl\u00fcsselungs-Zone - entsperre die Verschl\u00fcsselung, um hier zu schreiben.",

    // login / register page
    "login.title": "Anmelden \u00b7 fxcloud",
    "login.tagline": "Deine Dateien, synchronisiert und an einem Ort.",
    "login.tab.signin": "Anmelden",
    "login.tab.passkey": "Passkey",
    "login.tab.register": "Konto erstellen",
    "login.username": "Benutzername",
    "login.display": "Anzeigename",
    "login.password": "Passwort",
    "login.wait": "Bitte warten\u2026",
    "login.waiting": "Warte auf dein Ger\u00e4t...",
    "login.passkeyHint":
      "Melde dich mit dem Passkey an, der f\u00fcr dieses Konto registriert ist - das " +
      "Ger\u00e4t fragt nach PIN oder Biometrie statt nach einem Passwort.",
    "login.passkeyBtn": "Mit Passkey anmelden",
    "login.err.generic": "Etwas ist schiefgelaufen.",
    "login.err.invalid": "Ung\u00fcltiger Benutzername oder ung\u00fcltiges Passwort.",
    "login.err.inactive":
      "Konto erstellt. Es muss aktiviert werden, bevor du dich anmelden kannst -- " +
      "wende dich an deinen Administrator.",
    "login.err.network": "Netzwerkfehler. L\u00e4uft der Server?",
    "login.err.https":
      "Dieser Browser kann hier keine Passkeys verwenden - \u00f6ffne die Seite " +
      "\u00fcber HTTPS (oder localhost).",
    "login.err.needUser": "Gib deinen Benutzernamen ein.",
    "login.err.startFail": "Passkey-Anmeldung konnte nicht gestartet werden.",
    "login.err.noPasskeyUsed":
      "Es wurde kein Passkey verwendet - die Abfrage wurde abgebrochen, ist abgelaufen " +
      "oder dieses Konto hat hier keinen.",
    "login.err.passkeyFail": "Passkey-Anmeldung fehlgeschlagen: {msg}",
    "login.err.noPasskey": "Es wurde kein Passkey verwendet.",
    "login.err.finishFail": "Passkey-Anmeldung fehlgeschlagen.",
    "login.err.unknown": "Unbekannter Benutzer oder kein passender Passkey.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "Nicht gefunden.",
    "err.unauthorized": "Anmeldung erforderlich.",
    "err.forbidden": "Nicht erlaubt.",
    "err.inactive_account": "Dieses Konto ist noch nicht aktiv.",
    "err.rate_limited": "Zu viele Versuche - bitte in {seconds} Sekunden erneut versuchen.",
    "err.quota_exceeded": "Kontingent erreicht: {used} von {quota} belegt.",
    "err.bad_request": "Ung\u00fcltige Anfrage.",
    "err.conflict": "Existiert bereits oder gleichzeitige \u00c4nderung.",
    "err.internal": "Interner Serverfehler.",
    "err.request_failed": "Anfrage fehlgeschlagen ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "lesen",
    "perm.update": "\u00e4ndern",
    "perm.create": "erstellen",
    "perm.delete": "l\u00f6schen",
    "perm.share": "weitergeben",
    // public links (concepts/public_links.md)
    "share.public.title": "\u00d6ffentlicher Link",
    "share.public.sub": "Jeder mit dem Link kann ihn \u00f6ffnen - kein Konto n\u00f6tig.",
    "share.public.presetRead": "Lesen - ansehen und herunterladen",
    "share.public.presetAdd": "Hinzuf\u00fcgen - nur hochladen",
    "share.public.presetFull": "Voll - hochladen, herunterladen und l\u00f6schen",
    "share.public.expiry": "L\u00e4uft ab",
    "share.public.rolling30": "30 Tage nach letzter Nutzung",
    "share.public.rolling90": "90 Tage nach letzter Nutzung",
    "share.public.fixed30": "30 Tage nach Erstellung",
    "share.public.fixed90": "90 Tage nach Erstellung",
    "share.public.never": "Nie",
    "share.public.label": "Bezeichnung (optional)",
    "share.public.create": "Link erstellen",
    "share.public.copy": "Link kopieren",
    "share.public.copied": "Kopiert",
    "share.public.once": "Jetzt kopieren - dieser Link wird nur einmalig angezeigt.",
    "share.public.none": "Noch keine \u00f6ffentlichen Links f\u00fcr diesen Eintrag.",
    "share.public.revoke": "Widerrufen",
    "share.public.downloads": "{n} Downloads",
    "share.public.used": "Zuletzt genutzt {when}",
    "share.public.usedNever": "Nie genutzt",
    "share.public.expires": "L\u00e4uft ab {when}",
    "share.public.encrypted": "Verschl\u00fcsselte Eintr\u00e4ge k\u00f6nnen noch keinen \u00f6ffentlichen Link tragen.",
    "share.public.linkLabel": "Adresse des \u00f6ffentlichen Links",

    // public-link visitor page
    "visitor.loading": "L\u00e4dt...",
    "visitor.notFound": "Dieser Link ist ung\u00fcltig oder wurde widerrufen.",
    "visitor.passwordHint": "Dieser Link ist passwortgesch\u00fctzt.",
    "visitor.unlock": "Entsperren",
    "visitor.wrongPassword": "Falsches Passwort.",
    "share.public.password": "Passwort (optional)",
    "share.public.locked": "passwortgesch\u00fctzt",
    "visitor.expired": "Dieser Link ist abgelaufen.",
    "visitor.upload": "Hochladen",
    "visitor.download": "Herunterladen",
    "visitor.delete": "L\u00f6schen",
    "visitor.empty": "Dieser Ordner ist leer.",
    "visitor.up": "Nach oben",
    "visitor.root": "Geteilt",
    "visitor.uploaded": "{name} hochgeladen.",
    "visitor.deleteConfirm": "\"{name}\" in den Papierkorb des Eigent\u00fcmers verschieben?",
  };


  var EN = {
    // topbar
    "nav.settings": "Settings",
    "nav.admin": "User administration",
    "decrypt.menu": "Decrypt",
    "decrypt.confirm": "The versions are discarded when decrypting - just as when encrypting. Continue?",
    "nav.help": "Help",
    "nav.about": "About",
    "about.title": "About fxcloud",
    "about.tagline": "A personal cloud in one binary.",
    "about.guide": "User guide",
    "nav.signout": "Sign out",
    "storage.title": "storage used of quota",
    "storage.of": "{used} of {quota}",
    "lang.aria": "Language",

    // toolbar
    "files.new": "New file",
    "files.newFolder": "New folder",
    "files.upload": "Upload file",
    "files.uploadFolder": "Upload folder",
    "files.trash": "Trash",
    "files.emptyTrash": "Empty trash",
    "files.showHidden": "Show hidden",
    "files.showHiddenHint":
      "Show files and folders whose name starts with a dot",
    "files.selectAll": "Select all items in this folder",
    "files.loading": "Loading\u2026",
    "crumb.home": "Home",
    "view.grid": "Grid",
    "view.list": "List",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Timeline",
    "files.view": "View",
    "search.placeholder": "Search",
    "search.empty": "No matches",
    "search.regex": "Regex",
    "search.indexPartial": "The index is incomplete - too much text to index.",
    "search.lockedHint": "Unlock to search encrypted content.",
    "search.indexFailed": "The index could not be built - plaintext is still searched.",
    "search.inName": "Filename",
    "search.inText": "Content",
    "search.truncated": "Only part of the results fits - refine the query.",
    "search.failed": "Search failed - try again.",
    "timeline.newest": "Newest first",
    "timeline.oldest": "Oldest first",
    "drop.a": "Drop files",
    "drop.b": "or whole folders",
    "drop.c": "here to upload, or use the upload buttons above.",

    // table headers
    "table.name": "Name",
    "table.size": "Size",
    "table.modified": "Modified",

    // bulk action bar
    "bulk.one": "1 item selected",
    "bulk.n": "{n} items selected",
    "bulk.download": "Download",
    "bulk.move": "Move to\u2026",
    "bulk.copy": "Copy to\u2026",
    "bulk.share": "Share",
    "bulk.delete": "Delete",
    "bulk.restore": "\u267d Restore",
    "bulk.purge": "Delete permanently",
    "bulk.clear": "Clear",

    // shared verbs (row menu and dialogs)
    "act.open": "Open",
    "act.edit": "Edit",
    "act.preview": "Preview",
    "act.rename": "Rename",
    "act.close": "Close",
    // office editor overlay (concepts/office.md)
    "office.open": "Open in office editor",
    "office.close": "Close editor",
    "office.failed": "Could not open the office editor",
    "act.cancel": "Cancel",
    "act.save": "Save",
    "act.discard": "Discard",
    "act.remove": "Remove",
    "act.restore": "Restore",
    "act.items": "{n} items",
    "act.itemsP": "{n} item(s)",

    // rows
    "row.select": "Select",
    "row.actions": "Actions",
    "row.folder": "Folder",
    "row.damaged": "Damaged content (checksum failed)",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "Email (optional, for password recovery)",
    "settings.emailTitle": "Email (password recovery)",
    "settings.emailHint":
      "A confirmed address can recover a forgotten password; an unconfirmed one recovers nothing.",
    "settings.emailLabel": "Address",
    "settings.emailStatus": "Status",
    "settings.emailPassword": "Current password",
    "settings.emailResend": "Resend confirmation mail",
    "settings.emailNone": "none on file",
    "settings.emailVerified": "confirmed",
    "settings.emailPending": "unconfirmed - open the link in the mail",
    "settings.emailSaved": "A confirmation mail is on its way.",
    "settings.emailFailed": "Could not save - check the address and the password.",
    "nudge.email":
      "Set a recovery email in Settings - without one, only an administrator can reset a forgotten password.",
    "nudge.dismiss": "Later",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "Feedback",
    "feedback.title": "Send feedback",
    "feedback.hint": "What works, what does not? One line is plenty. The note goes to the instance's admin.",
    "feedback.tried": "What have you tried?",
    "feedback.tryVideos": "Videos (large ones too)",
    "feedback.tryShare": "Sharing into fxcloud from other apps",
    "feedback.tryReset": "The password reset",
    "feedback.tryOffice": "Office documents",
    "feedback.note": "Your note",
    "feedback.send": "Send",
    "feedback.sent": "Thank you - the note is on its way.",
    "feedback.failed": "Could not send - try again in a minute.",
    "preview.codec": "This video's codec cannot be decoded in this browser - the app plays it.",
    // the password reset (the mailed link's page)
    "login.forgot": "Forgot your password?",
    "reset.title": "Reset password - fxcloud",
    "reset.tagline": "Set a new password for your account.",
    "reset.user": "Username",
    "reset.send": "Send the reset link",
    "reset.sent": "If the account exists with a confirmed address, the link is on its way.",
    "reset.new": "New password",
    "reset.repeat": "Repeat the password",
    "reset.recovery": "Recovery key (optional)",
    "reset.e2e":
      "Encrypted files are locked with the OLD password: only the recovery key opens them after a reset. Without it they stay locked.",
    "reset.save": "Save the new password",
    "reset.check": "Check the password: at least 8 characters and both fields equal.",
    "reset.rcvBad": "That recovery key does not open this account.",
    "reset.failed": "The link is invalid or has expired - ask for a new one.",
    "reset.doneKeys": "Password changed and your files are readable. Sign in.",
    "reset.doneLocked": "Password changed. Encrypted files stay locked until the recovery key (Settings).",
    "reset.back": "Back to sign in",
    "row.purgeOn": "Deleted automatically on {date}",
    "row.encTitle":
      "encrypted in the browser - the server only stores ciphertext",

    // empty states
    "empty.hidden1": "Only hidden files are here.",
    "empty.hidden2":
      "Turn on <b>Show hidden</b> in the toolbar to reveal them.",
    "empty.trash": "The trash is empty.",
    "empty.folder1": "This folder is empty.",
    "empty.folder2":
      "Upload a file or create a folder to get started.",

    // share dialog
    "share.title1": "Share \"{name}\"",
    "share.titleN": "Share {n} items",
    "share.userAria": "User to share with",
    "share.perm.read": "Read",
    "share.perm.write": "Write",
    "share.perm.create": "Create",
    "share.perm.delete": "Delete",
    "share.perm.share": "Share",
    "share.add": "Share",
    "share.cannotLoad": "Cannot load users",
    "share.everySelected":
      "Every selected item gets the same share and permissions.",
    "share.none": "Not shared with anyone yet.",
    "share.noUsers": "No other users yet",
    "share.inactive": " \u2014 inactive",
    "share.fp": "{user}'s key fingerprint: ",
    "share.noEnc":
      "{user} has no encryption set up - encrypted items stay unreadable for them.",
    "share.changedShort": "key changed: {new} (was {old})",
    "share.confirmChanged":
      "{user}'s key fingerprint CHANGED.\n\n" +
      "Before: {before}\nNow:    {now}\n\n" +
      "A change is normal after a recovery or a new device - and it is " +
      "also how a server in the middle would hand someone else its own " +
      "key. Compare the new fingerprint with them out of band before " +
      "sharing anything encrypted. Continue?",
    "share.confirmNew":
      "{user}'s key fingerprint:\n\n    {fp}\n\n" +
      "Compare it with what they see in their own fxcloud (badge, then " +
      "\"Show key info\") if you want to be sure nobody sits in the middle. " +
      "It is remembered from now on, so a later change will be flagged. Continue?",
    "share.noKeyConfirm":
      "{user} has no encryption set up, so encrypted items " +
      "cannot be opened from their side.\n\nShare anyway?",
    "share.cancelled":
      "Sharing was cancelled: with locked keys no envelope can be sealed.",
    "share.result": "{n} of {m} item(s) shared with {user}.",
    "share.nothing": "Nothing was shared.",

    // version history dialog
    "versions.history": "Version history",
    "versions.title1": "Version history of \"{name}\"",
    "versions.empty": "No previous versions yet.",
    "versions.current": "Current",
    "versions.restoreConfirm":
      "Restore this version? The current content becomes the newest version.",
    "versions.deleteConfirm": "Delete this version and its bytes?",

    // move / copy dialog
    "transfer.moveTitle": "Move {what} to\u2026",
    "transfer.copyTitle": "Copy {what} to\u2026",
    "transfer.moveHere": "Move here",
    "transfer.copyHere": "Copy here",
    "transfer.noSub": "No subfolders here.",
    "transfer.noKeyMove":
      "Cannot move an encrypted item while this tab holds no keys.",
    "transfer.ownerMoveOnly":
      "An encrypted item can only be moved by its owner: its key record has to be re-bound to the destination.",
    "transfer.noneMove":
      "None of the selected items may be moved.",
    "transfer.noneCopy":
      "None of the selected items may be copied.",
    "transfer.copyBlocked":
      "Cannot copy {what}.\n\n" +
      "A copy gets a new row id, and re-wrapping a key record for a " +
      "new row is not wired into copy yet. Move it instead, or " +
      "download it and upload it again.",
    "transfer.rollback":
      "\"{name}\" could not be moved ({msg}), and its key " +
      "record could not be put back either.\n\n" +
      "Its record now names the destination folder - move it there " +
      "once the move is allowed, and it opens again.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "New folder name:",
    "prompt.newFile": "New file name:",
    "prompt.rename": "Rename to:",
    "file.textOnly":
      "Only text files can be created here (.txt, .md, .csv, code, ...).\n" +
      "Upload other file types instead.",
    "file.encFail":
      "The new file could not be encrypted, so it was removed: {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "Delete this item permanently? This cannot be undone.",
    "confirm.purgeN":
      "Delete {n} item(s) permanently? This cannot be undone.",
    "confirm.emptyTrash":
      "Empty the trash? Every item in it is deleted permanently.",
    "confirm.moveFolder":
      "Move folder \"{name}\" and everything inside it to the trash?",
    "confirm.moveFile": "Move file \"{name}\" to the trash?",
    "confirm.bulkDelete":
      "Move {n} of {m} selected item(s) to the trash?",
    "batch.files": "{k} file(s) \u00b7 {size}",
    "batch.folders": "{k} folder(s) \u00b7 with everything inside them",
    "batch.skipped":
      "{missing} of {total} selected item(s) skipped \u2014 missing permission.",
    "batch.failed": "{failed} of {n} item(s) failed:",

    // upload, preview, editor
    "upload.at": "Uploading {i}/{n} \u2014 {path}",
    "upload.encrypted": " (encrypted)",
    "upload.failed": "{n} of {m} item(s) could not be uploaded:",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy":
      "Preview failed: {why} - use Download instead.",
    "preview.failed":
      "Preview failed - the file may be unavailable. Use Download instead.",
    "preview.decrypting": "Decrypting preview...",
    "preview.encHint":
      "this file is encrypted - turn encryption on from the badge to preview it",
    "preview.encEditHint":
      "this file is encrypted - turn encryption on from the badge to edit it",
    "preview.newTab": "Open in new tab",
    "preview.pdfNoEmbed": "This browser cannot show PDFs inside the page - open it in a new tab instead.",
    "preview.prev": "Previous",
    "preview.next": "Next",
    "editor.loading": "loading...",
    "editor.saving": "saving...",
    "editor.saved": "saved",
    "editor.loadFailed": "load failed: {msg}",
    "editor.saveFailed": "save failed: {msg}",
    "editor.unsaved": "* unsaved",
    "editor.unsaved.title": "Unsaved changes",
    "editor.unsaved.body": "\"{name}\" has unsaved changes.",
    "editor.meta": "{lines} lines, {chars} chars",
    "editor.markdown": "Markdown",

    // folder README banner
    "readme.more": "Show more",
    "readme.less": "Show less",

    // settings dialog
    "settings.title": "Settings",
    "settings.account": "Account",
    "settings.appearance": "Appearance",
    "settings.username": "Username",
    "settings.since": "Member since",
    "settings.storage": "Storage",
    "settings.displayName": "Display name",
    "settings.theme": "Theme",
    "settings.light": "Light",
    "settings.dark": "Dark",
    "settings.password": "Password",
    "settings.passCurrent": "Current password",
    "settings.passNew": "New password (min 8 characters)",
    "settings.passChange": "Change password",
    "settings.passkeys": "Passkeys",
    "settings.passkeysHint":
      "A passkey signs you in with a PIN or biometrics instead of a " +
      "password. The private half stays on your device; the server only " +
      "stores the public key, so a lost device can be removed here.",
    "settings.addPasskey": "Add passkey",
    "settings.sessions": "Sessions",
    "settings.sessionsHint":
      "Every sign-in is its own session, shown with the device it was " +
      "made on. End the ones you do not recognise - that device is " +
      "signed out at once.",
    "settings.sessionCurrent": "{device} (this device)",
    "settings.sessionUnknown": "unknown device",
    "settings.sessionCreated": "signed in {date}",
    "settings.sessionLastUsed": "last used {date}",
    "settings.sessionExpires": "expires {date}",
    "settings.sessionEndConfirm":
      "End this session? {device} is signed out at once.",
    "settings.sessionRevokeOthersConfirm":
      "Sign out everywhere else? Every other device has to sign in again.",
    "settings.sessionEnded": "Sessions signed out: {n}.",
    "settings.sessionsRevokeOthers": "Sign out everywhere else",
    "settings.lang": "Language",
    "settings.langHint":
      "Applies immediately and is remembered in this browser.",
    "settings.nameEmpty": "Display name cannot be empty.",
    "settings.nameSaved": "Display name saved.",
    "settings.themeSaved": "Theme saved.",
    "settings.passShort":
      "New password must be at least 8 characters.",
    "settings.passChanged":
      "Password changed. Other sessions of this account were signed out.",
    "settings.versioning": "Version history",
    "settings.versioningHint":
      "How many versions of each file are kept. 0 disables the respective bound.",
    "settings.keepN": "Versions per file",
    "settings.keepDays": "Keep for days",
    "settings.versioningSaved": "Versioning settings saved.",

    // passkeys
    "passkey.added": "added {date}",
    "passkey.lastUsed": "last used {date}",
    "passkey.empty": "No passkeys registered yet.",
    "passkey.nameEmpty": "Passkey name cannot be empty.",
    "passkey.renamed": "Passkey renamed.",
    "passkey.removed": "Passkey removed.",
    "passkey.cancelled": "Passkey creation was cancelled.",
    "passkey.addedStatus": "Passkey added.",
    "passkey.https":
      "Passkeys need HTTPS (or localhost) - this browser blocks them here.",
    "passkey.namePrompt":
      "Name for the new passkey (for example: \"phone\", \"security key\"):",
    "passkey.renamePrompt": "New name for this passkey:",
    "passkey.deviceRefused":
      "Passkey creation was cancelled or refused by the device.",
    "passkey.removeConfirm":
      "Remove the passkey \"{label}\"? This device can no longer sign in with it.",

    // admin table + reset dialog
    "admin.title": "User administration",
    "admin.user": "User",
    "admin.email": "Email",
    "admin.verified": "confirmed",
    "admin.unverified": "unconfirmed",
    "admin.status": "Status",
    "admin.role": "Role",
    "admin.quota": "Quota",
    "admin.active": "Active",
    "admin.inactive": "Inactive",
    "admin.pendingCount": "{n} inactive",
    "admin.admin": "Admin",
    "admin.member": "Member",
    "admin.quotaMiB": "Quota in MiB",
    "admin.used": "{size} used",
    "admin.deactivate": "Deactivate",
    "admin.activate": "Activate",
    "admin.revoke": "Revoke admin",
    "admin.make": "Make admin",
    "admin.resetPw": "Reset password",
    "admin.deleteUser": "Delete account permanently",
    "admin.deleteUserConfirm":
      "This account and all of its data (files, keys, sessions, shares) will be irrecoverably deleted. Continue?",
    "admin.quotaBad":
      "Quota must be a non-negative number of MiB.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "Group folders",
    "admin.tabUsers": "Users",
    "group.empty": "No group folders yet.",
    "group.newName": "New group name",
    "group.newQuota": "Quota in MiB",
    "group.create": "Create group",
    "group.created": "Group \"{name}\" is ready.",
    "group.delete": "Delete group",
    "group.deleteConfirm":
      "Delete the group \"{name}\"? It has to be empty first: no members, no folders.",
    "group.rename": "Rename group",
    "group.members": "Members",
    "group.addMember": "Add member",
    "group.addUsername": "Username",
    "group.pickUser": "Pick a user",
    "group.makeManager": "Make manager",
    "group.makeMember": "Make member",
    "group.manager": "Manager",
    "group.member": "Member",
    "group.newFolder": "New group folder",
    "group.pick": "Group",
    "group.folderName": "Folder name",
    "group.bootstrap": "Create folder",
    "group.noGroups": "You do not belong to a group folder yet.",
    "group.badge": "Group folder",
    "group.distribute": "Distribute folder keys",
    "group.distributeFolder": "Folder: {name}",
    "group.allSet": "Every member holds a key for this folder.",
    "group.wrap": "Wrap and send",
    "group.noPublicKey":
      "No public key yet - this member has to set up file encryption first.",
    "group.plainFolder":
      "This folder holds no encrypted content yet - open it and save an encrypted file first.",
    "group.needUnlock":
      "Unlock file encryption to wrap folder keys for members.",
    "reset.title": "Temporary password",
    "reset.user": "For {user}:",
    "reset.hint":
      "Give this password to the user. It works for the next sign-in only -- " +
      "the user should change it in Settings right away.",
    "reset.copy": "Copy",
    "reset.done": "Done",

    // encryption panes (static HTML)
    "enc.setup.title": "Enable file encryption",
    "enc.setup.lead1": "Files you upload are encrypted",
    "enc.setup.lead2": "in this browser",
    "enc.setup.lead3":
      "before they leave your device. The server receives ciphertext, a wrapped key " +
      "and no readable content for them - it can still see file names, " +
      "sizes and sharing, because those are what the storage service needs.",
    "enc.setup.useLogin": "Use my fxcloud login password",
    "enc.setup.usePass": "Choose a separate passphrase",
    "enc.setup.passLabel": "Your fxcloud login password",
    "enc.passphrase": "Storage passphrase",
    "enc.repeatPass": "Repeat passphrase",
    "enc.setup.go": "Continue",
    "enc.setup.hintLogin":
      "Signing in already makes the server spend a 64 MiB Argon2id hash, " +
      "so one strong password can cover both. Your browser can fill this " +
      "from the password you signed in with, and it is checked against " +
      "your account before any key is created.",
    "enc.setup.hintSep":
      "A separate passphrase is never sent anywhere; only the 64 MiB " +
      "Argon2id derivation runs here. It is one more secret to keep: " +
      "without it your files cannot be opened again.",
    "enc.saved.title": "Save your recovery key",
    "enc.saved.lead":
      "This is the only way back into your encrypted files if the " +
      "passphrase is forgotten. You can show it again from the settings " +
      "whenever you know that passphrase - and issue a new one there.",
    "enc.saved.dl": "Download recovery key",
    "enc.saved.ack":
      "I have saved this recovery key somewhere safe and offline.",
    "enc.saved.hint":
      "Anyone holding this file can decrypt your files. Losing both it and " +
      "the passphrase means nobody - including us - can read them again.",
    "enc.saved.go": "Enable encryption",
    "enc.unlock.title": "This tab is unencrypted",
    "enc.unlock.lead":
      "Enter your storage passphrase to turn encryption on here: new files " +
      "and uploads are then encrypted in this browser, and this account's " +
      "encrypted files open. The keys stay in this tab's memory only - a " +
      "reload puts you back to Unencrypted.",
    "enc.unlock.recover": "Use recovery key",
    "enc.unlock.go": "Unlock",
    "enc.recover.title": "Recover with your recovery key",
    "enc.recover.lead":
      "Paste the 64 hex digits, then pick a new storage passphrase. Every " +
      "existing encrypted file keeps working: only the outer wrapper " +
      "changes.",
    "enc.recover.keyLabel": "Recovery key",
    "enc.recover.passLabel": "New storage passphrase",
    "enc.recover.back": "Back",
    "enc.recover.go": "Recover",
    "enc.info.title": "Encryption is on",
    "enc.info.lead":
      "Uploads are encrypted in this browser. Compare the fingerprint below " +
      "with the one shown to the other person before you trust a key " +
      "exchange (DECISION 6).",
    "enc.info.fpLabel": "Key fingerprint",
    "enc.info.lock": "Turn off for this tab",

    // fxenc runtime strings
    "enc.badge.setup": "Encrypt uploads",
    "enc.badge.locked": "\uD83D\uDD13 Unencrypted",
    "enc.badge.unlocked": "\uD83D\uDD12 Encrypted",
    "enc.badge.unlocking": "Unlocking\u2026",
    "enc.title.setup":
      "Client-side encryption is not set up yet. Files you upload are stored " +
      "as-is until you turn it on. Click to set it up.",
    "enc.title.locked":
      "New files and uploads in this tab are stored as-is. Click to turn " +
      "encryption on here - that also opens this account's encrypted files.",
    "enc.title.unlocked":
      "Uploads are encrypted in this browser before they leave the device. " +
      "Click to turn it off for this tab or to see this account's key fingerprint.",
    "enc.unsupported":
      "This browser has no WebCrypto, so encrypted uploads are unavailable. " +
      "HTTPS (or localhost) and a current browser are required.",
    "enc.checkLoginFail":
      "Could not check the login password ({status})",
    "enc.enterLogin": "Enter your fxcloud login password.",
    "enc.choosePass": "Choose a storage passphrase.",
    "enc.mismatch": "The two passphrases do not match.",
    "enc.checking": "Checking your login password\u2026",
    "enc.wrongLogin": "That is not your fxcloud login password.",
    "enc.deriving": "Deriving keys (Argon2id, 64 MiB)\u2026",
    "enc.enterPass": "Enter your storage passphrase.",
    "enc.pasteRcv": "Paste the 64 hex digits from your recovery key.",
    "enc.chooseNew": "Choose a new storage passphrase.",
    "enc.rcvLen": "A recovery key is 32 bytes - 64 hex digits.",
    "enc.openRoot": "Opening the account root key\u2026",
    "enc.rewrapping": "Re-wrapping under the new passphrase\u2026",
    "enc.exists":
      "This account already has a key record; unlock with its passphrase instead.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "unlock encryption to open this file",
    "enc.err.download": "unlock encryption to download this file",
    "enc.err.preview": "unlock encryption to preview this file",
    "enc.err.save": "unlock encryption to save this file",
    "enc.err.unkeyed": "this file has no stored key to open it with",
    "enc.err.unwrapped":
      "could not unwrap this key - wrong passphrase, or the data was altered",
    "enc.err.notFolder": "destination is not a folder",
    "enc.err.uploadCancelled": "encrypted upload cancelled",
    "enc.err.worker": "crypto worker error",
    "enc.err.workerStopped": "crypto worker stopped",
    "settings.autoUnlockTitle": "Auto-unlock",
    "settings.autoUnlockLabel": "Unlock this account automatically after sign-in",
    "settings.autoUnlockHint": "On a device that unlocked once, fxcloud opens without the passphrase - after a reload, and after a passkey login too. The storage password itself is never stored; off deletes the unlock. A new device asks once.",
    "recovery.title": "Recovery key",
    "recovery.hint": "Show the key again or issue a new one - both need your storage passphrase.",
    "recovery.passLabel": "Storage passphrase",
    "recovery.show": "Show recovery key",
    "recovery.regen": "Issue a new one",
    "recovery.download": "Download",
    "recovery.confirm": "Make the old recovery key invalid and issue a new one? The old key will no longer open this account.",
    "recovery.wrongPass": "Wrong passphrase - the key could not be opened.",
    "recovery.absent": "No recovery key is stored for this account - issue one here.",
    "recovery.none": "Encryption is not set up for this account.",
    "recovery.shown": "Shown. Save it offline, not in the cloud folder.",
    "recovery.rotated": "New recovery key issued - the old one is dead. Download it now and store it safely.",

    "enc.migrate.title": "Encrypt existing files",
    "enc.migrate.settingsHint": "Walks the tree and encrypts every plaintext file here in the browser; each file's version history goes with it. Stop and continue at any time.",
    "enc.migrate.all": "The whole tree",
    "enc.migrate.folder": "Folder {name}",
    "enc.migrate.idle": "Ready.",
    "enc.migrate.running": "Encrypting ...",
    "enc.migrate.cancelled": "Cancelled - whatever was encrypted stays encrypted.",
    "enc.migrate.done": "{enc} encrypted, {already} already, {failed} failed",
    "enc.migrate.failed": "Failed: {names}",
    "enc.migrate.continue": "Continue after freeing space",
    "enc.migrate.cancel": "Cancel",
    "enc.migrate.menu": "Encrypt folder now\u2026",
    "enc.rekey.title": "Re-key folder",
    "enc.rekey.menu": "Re-key folder\u2026",
    "enc.rekey.running": "Re-keying ...",
    "enc.rekey.done": "{folders} folders re-keyed, {grantees} envelopes re-sealed, {failed} failed",
    "enc.rekey.nothing": "Nothing to do - no encrypted folder below here.",
    "enc.rekey.afterRevoke": "Re-key the folder now? That protects everything written into it from now on.",
    "enc.rotate.title": "Rotate key",
    "enc.rotate.menu": "Rotate file key\u2026",
    "enc.rotate.confirm": "Rotate the key of {name}? The content is re-encrypted and the version history is discarded - it was written under the old key.",
    "enc.rotate.running": "Re-encrypting ...",
    "enc.rotate.done": "{rotated} file re-encrypted, {grantees} envelopes re-sealed, {failed} failed",
    "names.menu": "Encrypt names: {state}",
    "names.title": "Encrypt names",
    "names.enc": "Encrypting names ...",
    "names.dec": "Decrypting names ...",
    "names.done": "{rows} names processed, {failed} failed",
    "share.namesNoKey": "This file has no key yet - from a folder with encrypted names only encrypted files can be shared. Save it (encrypted) first, then share.",
    "zone.menu": "Encryption zone: {state}",
    "zone.on": "on",
    "zone.off": "off",
    "zone.needUnlock": "This folder is an encryption zone - unlock encryption to write here.",

    // login / register page
    "login.title": "Sign in \u00b7 fxcloud",
    "login.tagline": "Your files, synced and in one place.",
    "login.tab.signin": "Sign in",
    "login.tab.passkey": "Passkey",
    "login.tab.register": "Create account",
    "login.username": "Username",
    "login.display": "Display name",
    "login.password": "Password",
    "login.wait": "Please wait\u2026",
    "login.waiting": "Waiting for your device...",
    "login.passkeyHint":
      "Sign in with the passkey registered for this account - the device " +
      "asks for a PIN or biometrics instead of a password.",
    "login.passkeyBtn": "Sign in with passkey",
    "login.err.generic": "Something went wrong.",
    "login.err.invalid": "Invalid username or password.",
    "login.err.inactive":
      "Account created. It has to be activated before you can sign in \u2013 " +
      "please contact your administrator.",
    "login.err.network": "Network error. Is the server running?",
    "login.err.https":
      "This browser cannot use passkeys here - open the site over HTTPS (or on localhost).",
    "login.err.needUser": "Enter your username.",
    "login.err.startFail": "Could not start the passkey sign-in.",
    "login.err.noPasskeyUsed":
      "No passkey was used - the prompt was cancelled, timed out, or this account has none on this device.",
    "login.err.passkeyFail": "Passkey sign-in failed: {msg}",
    "login.err.noPasskey": "No passkey was used.",
    "login.err.finishFail": "Passkey sign-in failed.",
    "login.err.unknown": "Unknown user or no matching passkey.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "Not found.",
    "err.unauthorized": "Sign in required.",
    "err.forbidden": "Not permitted.",
    "err.inactive_account": "This account is not active yet.",
    "err.rate_limited": "Too many attempts - try again in {seconds} seconds.",
    "err.quota_exceeded": "Quota exceeded: {used} of {quota} used.",
    "err.bad_request": "Invalid request.",
    "err.conflict": "Already exists or concurrent change.",
    "err.internal": "Internal server error.",
    "err.request_failed": "Request failed ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "read",
    "perm.update": "update",
    "perm.create": "create",
    "perm.delete": "delete",
    "perm.share": "share",

    // public links (concepts/public_links.md)
    "share.public.title": "Public link",
    "share.public.sub": "Anyone with the link can open it - no account needed.",
    "share.public.presetRead": "Read - view and download",
    "share.public.presetAdd": "Add - upload only",
    "share.public.presetFull": "Full - upload, download and delete",
    "share.public.expiry": "Expires",
    "share.public.rolling30": "30 days after last use",
    "share.public.rolling90": "90 days after last use",
    "share.public.fixed30": "30 days after creation",
    "share.public.fixed90": "90 days after creation",
    "share.public.never": "Never",
    "share.public.label": "Label (optional)",
    "share.public.create": "Create link",
    "share.public.copy": "Copy link",
    "share.public.copied": "Copied",
    "share.public.once": "Copy it now - this link is shown only once.",
    "share.public.none": "No public links for this item yet.",
    "share.public.revoke": "Revoke",
    "share.public.downloads": "{n} downloads",
    "share.public.used": "Last used {when}",
    "share.public.usedNever": "Never used",
    "share.public.expires": "Expires {when}",
    "share.public.encrypted": "Encrypted entries cannot back a public link yet.",
    "share.public.linkLabel": "Public link address",

    // public-link visitor page
    "visitor.loading": "Loading...",
    "visitor.notFound": "This link is invalid or has been revoked.",
    "visitor.passwordHint": "This link is password protected.",
    "visitor.unlock": "Unlock",
    "visitor.wrongPassword": "Wrong password.",
    "share.public.password": "Password (optional)",
    "share.public.locked": "password protected",
    "visitor.expired": "This link has expired.",
    "visitor.upload": "Upload",
    "visitor.download": "Download",
    "visitor.delete": "Delete",
    "visitor.empty": "This folder is empty.",
    "visitor.up": "Up",
    "visitor.root": "Shared",
    "visitor.uploaded": "Uploaded {name}.",
    "visitor.deleteConfirm": "Move \"{name}\" to the owner's trash?",
  };

  /*
   * French - the flag after English in the switcher, translated from the
   * English source (TRANSLATING.md): same keys, same section comments,
   * accents spelled like everywhere in this file.
   */
  var FR = {
    // topbar
    "nav.settings": "Param\u00e8tres",
    "nav.admin": "Administration des utilisateurs",
    "decrypt.menu": "D\u00e9chiffrer",
    "decrypt.confirm": "Les versions sont supprim\u00e9es lors du d\u00e9chiffrement - comme lors du chiffrement. Continuer ?",
    "nav.help": "Aide",
    "nav.about": "\u00c0 propos",
    "about.title": "\u00c0 propos de fxcloud",
    "about.tagline": "Un cloud personnel dans un seul binaire.",
    "about.guide": "Guide d'utilisation",
    "nav.signout": "Se d\u00e9connecter",
    "storage.title": "espace utilis\u00e9 sur le quota",
    "storage.of": "{used} sur {quota}",
    "lang.aria": "Langue",

    // toolbar
    "files.new": "Nouveau fichier",
    "files.newFolder": "Nouveau dossier",
    "files.upload": "Importer un fichier",
    "files.uploadFolder": "Importer un dossier",
    "files.trash": "Corbeille",
    "files.emptyTrash": "Vider la corbeille",
    "files.showHidden": "Afficher les fichiers cach\u00e9s",
    "files.showHiddenHint":
      "Afficher les fichiers et dossiers dont le nom commence par un point",
    "files.selectAll": "S\u00e9lectionner tous les \u00e9l\u00e9ments de ce dossier",
    "files.loading": "Chargement\u2026",
    "crumb.home": "Accueil",
    "view.grid": "Grille",
    "view.list": "Liste",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Chronologie",
    "files.view": "Affichage",
    "search.placeholder": "Rechercher",
    "search.empty": "Aucun r\u00e9sultat",
    "search.regex": "Regex",
    "search.indexPartial": "L'index est incomplet - trop de texte \u00e0 indexer.",
    "search.lockedHint": "D\u00e9verrouillez pour rechercher dans le contenu chiffr\u00e9.",
    "search.indexFailed": "L'index n'a pas pu \u00eatre construit - le texte clair est quand m\u00eame recherch\u00e9.",
    "search.inName": "Nom de fichier",
    "search.inText": "Contenu",
    "search.truncated": "Seuls une partie des r\u00e9sultats tient - affinez la requ\u00eate.",
    "search.failed": "La recherche a \u00e9chou\u00e9 - r\u00e9essayez.",
    "timeline.newest": "Les plus r\u00e9cents d'abord",
    "timeline.oldest": "Les plus anciens d'abord",
    "drop.a": "D\u00e9posez des fichiers",
    "drop.b": "ou des dossiers entiers",
    "drop.c": "ici pour les importer, ou utilisez les boutons ci-dessus.",

    // table headers
    "table.name": "Nom",
    "table.size": "Taille",
    "table.modified": "Modifi\u00e9",

    // bulk action bar
    "bulk.one": "1 \u00e9l\u00e9ment s\u00e9lectionn\u00e9",
    "bulk.n": "{n} \u00e9l\u00e9ments s\u00e9lectionn\u00e9s",
    "bulk.download": "T\u00e9l\u00e9charger",
    "bulk.move": "D\u00e9placer vers\u2026",
    "bulk.copy": "Copier vers\u2026",
    "bulk.share": "Partager",
    "bulk.delete": "Supprimer",
    "bulk.restore": "\u267b Restaurer",
    "bulk.purge": "Supprimer d\u00e9finitivement",
    "bulk.clear": "Effacer la s\u00e9lection",

    // shared verbs (row menu and dialogs)
    "act.open": "Ouvrir",
    "act.edit": "Modifier",
    "act.preview": "Aper\u00e7u",
    "act.rename": "Renommer",
    "act.close": "Fermer",
    // office editor overlay (concepts/office.md)
    "office.open": "Ouvrir dans l'\u00e9diteur Office",
    "office.close": "Fermer l'\u00e9diteur",
    "office.failed": "Impossible d'ouvrir l'\u00e9diteur Office",
    "act.cancel": "Annuler",
    "act.save": "Enregistrer",
    "act.discard": "Abandonner",
    "act.remove": "Retirer",
    "act.restore": "Restaurer",
    "act.items": "{n} \u00e9l\u00e9ments",
    "act.itemsP": "{n} \u00e9l\u00e9ment(s)",

    // rows
    "row.select": "S\u00e9lectionner",
    "row.actions": "Actions",
    "row.folder": "Dossier",
    "row.damaged": "Contenu endommag\u00e9 (somme de contr\u00f4le incorrecte)",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "Email (facultatif, pour la r\u00e9cup\u00e9ration du mot de passe)",
    "settings.emailTitle": "Email (r\u00e9cup\u00e9ration du mot de passe)",
    "settings.emailHint":
      "Une adresse confirm\u00e9e peut r\u00e9cup\u00e9rer un mot de passe oubli\u00e9 ; une adresse non confirm\u00e9e ne r\u00e9cup\u00e8re rien.",
    "settings.emailLabel": "Adresse",
    "settings.emailStatus": "\u00c9tat",
    "settings.emailPassword": "Mot de passe actuel",
    "settings.emailResend": "Renvoyer le mail de confirmation",
    "settings.emailNone": "aucune",
    "settings.emailVerified": "confirm\u00e9e",
    "settings.emailPending": "non confirm\u00e9e - ouvrez le lien du mail",
    "settings.emailSaved": "Un mail de confirmation est en route.",
    "settings.emailFailed": "\u00c9chec - v\u00e9rifiez l'adresse et le mot de passe.",
    "nudge.email":
      "D\u00e9finissez une email de r\u00e9cup\u00e9ration dans les r\u00e9glages - sans elle, seul un administrateur peut r\u00e9initialiser un mot de passe oubli\u00e9.",
    "nudge.dismiss": "Plus tard",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "Retour",
    "feedback.title": "Envoyer un retour",
    "feedback.hint": "Qu'est-ce qui marche, qu'est-ce qui ne marche pas ? Une ligne suffit. Le mot part \u00e0 l'admin de l'instance.",
    "feedback.tried": "Qu'avez-vous essay\u00e9 ?",
    "feedback.tryVideos": "Vid\u00e9os (y compris les grandes)",
    "feedback.tryShare": "Partager vers fxcloud depuis d'autres apps",
    "feedback.tryReset": "La r\u00e9initialisation du mot de passe",
    "feedback.tryOffice": "Documents Office",
    "feedback.note": "Votre mot",
    "feedback.send": "Envoyer",
    "feedback.sent": "Merci - le mot est en route.",
    "feedback.failed": "\u00c9chec - r\u00e9essayez dans une minute.",
    "preview.codec": "Le codec de cette vid\u00e9o ne peut pas \u00eatre d\u00e9cod\u00e9 dans ce navigateur - l'application le lit.",
    // the password reset (the mailed link's page)
    "login.forgot": "Mot de passe oubli\u00e9 ?",
    "reset.title": "R\u00e9initialiser le mot de passe - fxcloud",
    "reset.tagline": "D\u00e9finissez un nouveau mot de passe pour votre compte.",
    "reset.user": "Nom d'utilisateur",
    "reset.send": "Envoyer le lien",
    "reset.sent": "Si le compte existe avec une adresse confirm\u00e9e, le lien est en route.",
    "reset.new": "Nouveau mot de passe",
    "reset.repeat": "R\u00e9p\u00e9tez le mot de passe",
    "reset.recovery": "Cl\u00e9 de r\u00e9cup\u00e9ration (facultative)",
    "reset.e2e":
      "Les fichiers chiffr\u00e9s sont verrouill\u00e9s avec l'ANCIEN mot de passe : seule la cl\u00e9 de r\u00e9cup\u00e9ration les ouvre apr\u00e8s la r\u00e9initialisation. Sans elle, ils restent verrouill\u00e9s.",
    "reset.save": "Enregistrer le nouveau mot de passe",
    "reset.check": "V\u00e9rifiez le mot de passe : 8 caract\u00e8res minimum et les deux champs identiques.",
    "reset.rcvBad": "Cette cl\u00e9 de r\u00e9cup\u00e9ration n'ouvre pas ce compte.",
    "reset.failed": "Le lien est invalide ou expir\u00e9 - demandez-en un nouveau.",
    "reset.doneKeys": "Mot de passe chang\u00e9 et vos fichiers sont lisibles. Connectez-vous.",
    "reset.doneLocked": "Mot de passe chang\u00e9. Les fichiers chiffr\u00e9s restent verrouill\u00e9s jusqu'\u00e0 la cl\u00e9 de r\u00e9cup\u00e9ration (R\u00e9glages).",
    "reset.back": "Retour \u00e0 la connexion",
    "row.purgeOn": "Suppression automatique le {date}",
    "row.encTitle":
      "chiffr\u00e9 dans le navigateur - le serveur ne stocke que le texte chiffr\u00e9",

    // empty states
    "empty.hidden1": "Seuls les fichiers cach\u00e9s sont ici.",
    "empty.hidden2":
      "Activez <b>Afficher les fichiers cach\u00e9s</b> dans la barre d'outils pour les voir.",
    "empty.trash": "La corbeille est vide.",
    "empty.folder1": "Ce dossier est vide.",
    "empty.folder2":
      "Importez un fichier ou cr\u00e9ez un dossier pour commencer.",

    // share dialog
    "share.title1": "Partager \"{name}\"",
    "share.titleN": "Partager {n} \u00e9l\u00e9ments",
    "share.userAria": "Utilisateur avec qui partager",
    "share.perm.read": "Lecture",
    "share.perm.write": "\u00c9criture",
    "share.perm.create": "Cr\u00e9ation",
    "share.perm.delete": "Suppression",
    "share.perm.share": "Partage",
    "share.add": "Partager",
    "share.cannotLoad": "Impossible de charger les utilisateurs",
    "share.everySelected":
      "Chaque \u00e9l\u00e9ment s\u00e9lectionn\u00e9 re\u00e7oit le m\u00eame partage et les m\u00eames autorisations.",
    "share.none": "Pas encore partag\u00e9 avec quelqu'un.",
    "share.noUsers": "Pas encore d'autres utilisateurs",
    "share.inactive": " \u2014 inactif",
    "share.fp": "Empreinte de la cl\u00e9 de {user} : ",
    "share.noEnc":
      "{user} n'a pas configur\u00e9 le chiffrement - les \u00e9l\u00e9ments chiffr\u00e9s restent illisibles pour lui.",
    "share.changedShort": "cl\u00e9 modifi\u00e9e : {new} (\u00e9tait {old})",
    "share.confirmChanged":
      "L'empreinte de la cl\u00e9 de {user} A CHANG\u00c9.\n\n" +
      "Avant :     {before}\nMaintenant : {now}\n\n" +
      "Un changement est normal apr\u00e8s une r\u00e9cup\u00e9ration ou un nouvel appareil - " +
      "c'est aussi ainsi qu'un serveur interm\u00e9diaire remettra sa propre cl\u00e9 \u00e0 " +
      "quelqu'un d'autre. Comparez la nouvelle empreinte avec lui hors ligne " +
      "avant de partager quoi que ce soit de chiffr\u00e9. Continuer ?",
    "share.confirmNew":
      "Empreinte de la cl\u00e9 de {user} :\n\n    {fp}\n\n" +
      "Comparez-la avec ce qu'il voit dans son propre fxcloud (badge, puis " +
      "\"Afficher les infos de cl\u00e9\") si vous voulez \u00eatre s\u00fbr qu'aucun " +
      "interm\u00e9diaire ne s'interpose. Elle est m\u00e9moris\u00e9e \u00e0 partir de " +
      "maintenant, tout changement ult\u00e9rieur sera signal\u00e9. Continuer ?",
    "share.noKeyConfirm":
      "{user} n'a pas configur\u00e9 le chiffrement, les \u00e9l\u00e9ments chiffr\u00e9s " +
      "ne peuvent donc pas \u00eatre ouverts de son c\u00f4t\u00e9.\n\nPartager quand m\u00eame ?",
    "share.cancelled":
      "Le partage a \u00e9t\u00e9 annul\u00e9 : avec des cl\u00e9s verrouill\u00e9es, aucune enveloppe ne peut \u00eatre scell\u00e9e.",
    "share.result": "{n} \u00e9l\u00e9ment(s) sur {m} partag\u00e9(s) avec {user}.",
    "share.nothing": "Rien n'a \u00e9t\u00e9 partag\u00e9.",

    // version history dialog
    "versions.history": "Historique des versions",
    "versions.title1": "Historique des versions de \"{name}\"",
    "versions.empty": "Pas encore de versions pr\u00e9c\u00e9dentes.",
    "versions.current": "Actuelle",
    "versions.restoreConfirm":
      "Restaurer cette version ? Le contenu actuel devient la version la plus r\u00e9cente.",
    "versions.deleteConfirm": "Supprimer cette version et ses octets ?",

    // move / copy dialog
    "transfer.moveTitle": "D\u00e9placer {what} vers\u2026",
    "transfer.copyTitle": "Copier {what} vers\u2026",
    "transfer.moveHere": "D\u00e9placer ici",
    "transfer.copyHere": "Copier ici",
    "transfer.noSub": "Pas de sous-dossiers ici.",
    "transfer.noKeyMove":
      "Impossible de d\u00e9placer un \u00e9l\u00e9ment chiffr\u00e9 alors que cet onglet ne d\u00e9tient aucune cl\u00e9.",
    "transfer.ownerMoveOnly":
      "Un \u00e9l\u00e9ment chiffr\u00e9 ne peut \u00eatre d\u00e9plac\u00e9 que par son propri\u00e9taire : son enregistrement de cl\u00e9 doit \u00eatre r\u00e9associ\u00e9 \u00e0 la destination.",
    "transfer.noneMove":
      "Aucun des \u00e9l\u00e9ments s\u00e9lectionn\u00e9s ne peut \u00eatre d\u00e9plac\u00e9.",
    "transfer.noneCopy":
      "Aucun des \u00e9l\u00e9ments s\u00e9lectionn\u00e9s ne peut \u00eatre copi\u00e9.",
    "transfer.copyBlocked":
      "Impossible de copier {what}.\n\n" +
      "Une copie re\u00e7oit un nouvel identifiant de ligne, et le " +
      "r\u00e9enveloppement d'un enregistrement de cl\u00e9 pour une nouvelle " +
      "ligne n'est pas encore branch\u00e9 sur la copie. D\u00e9placez-le, ou " +
      "t\u00e9l\u00e9chargez-le et r\u00e9importez-le.",
    "transfer.rollback":
      "\"{name}\" n'a pas pu \u00eatre d\u00e9plac\u00e9 ({msg}), et son enregistrement " +
      "de cl\u00e9 n'a pas pu \u00eatre remis non plus.\n\n" +
      "Son enregistrement indique maintenant le dossier de destination - " +
      "d\u00e9placez-le l\u00e0 d\u00e8s que le d\u00e9placement est autoris\u00e9, et il " +
      "s'ouvrira \u00e0 nouveau.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "Nom du nouveau dossier :",
    "prompt.newFile": "Nom du nouveau fichier :",
    "prompt.rename": "Renommer en :",
    "file.textOnly":
      "Seuls des fichiers texte peuvent \u00eatre cr\u00e9\u00e9s ici (.txt, .md, .csv, code, ...).\n" +
      "Importez plut\u00f4t d'autres types de fichiers.",
    "file.encFail":
      "Le nouveau fichier n'a pas pu \u00eatre chiffr\u00e9, il a donc \u00e9t\u00e9 supprim\u00e9 : {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "Supprimer d\u00e9finitivement cet \u00e9l\u00e9ment ? Cette action est irr\u00e9versible.",
    "confirm.purgeN":
      "Supprimer d\u00e9finitivement {n} \u00e9l\u00e9ment(s) ? Cette action est irr\u00e9versible.",
    "confirm.emptyTrash":
      "Vider la corbeille ? Chaque \u00e9l\u00e9ment qu'elle contient est d\u00e9finitivement supprim\u00e9.",
    "confirm.moveFolder":
      "D\u00e9placer le dossier \"{name}\" et tout son contenu vers la corbeille ?",
    "confirm.moveFile": "D\u00e9placer le fichier \"{name}\" vers la corbeille ?",
    "confirm.bulkDelete":
      "D\u00e9placer {n} \u00e9l\u00e9ment(s) sur {m} s\u00e9lectionn\u00e9(s) vers la corbeille ?",
    "batch.files": "{k} fichier(s) \u00b7 {size}",
    "batch.folders": "{k} dossier(s) \u00b7 avec tout leur contenu",
    "batch.skipped":
      "{missing} \u00e9l\u00e9ment(s) sur {total} s\u00e9lectionn\u00e9(s) ignor\u00e9(s) \u2014 permission manquante.",
    "batch.failed": "{failed} \u00e9l\u00e9ment(s) sur {n} en \u00e9chec :",

    // upload, preview, editor
    "upload.at": "Import de {i}/{n} \u2014 {path}",
    "upload.encrypted": " (chiffr\u00e9)",
    "upload.failed": "{n} \u00e9l\u00e9ment(s) sur {m} n'ont pas pu \u00eatre import\u00e9s :",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy":
      "\u00c9chec de l'aper\u00e7u : {why} - utilisez le t\u00e9l\u00e9chargement \u00e0 la place.",
    "preview.failed":
      "\u00c9chec de l'aper\u00e7u - le fichier est peut-\u00eatre indisponible. Utilisez le t\u00e9l\u00e9chargement \u00e0 la place.",
    "preview.decrypting": "D\u00e9chiffrement de l'aper\u00e7u...",
    "preview.encHint":
      "ce fichier est chiffr\u00e9 - activez le chiffrement depuis le badge pour l'afficher en aper\u00e7u",
    "preview.encEditHint":
      "ce fichier est chiffr\u00e9 - activez le chiffrement depuis le badge pour le modifier",
    "preview.newTab": "Ouvrir dans un nouvel onglet",
    "preview.pdfNoEmbed": "Ce navigateur ne peut pas afficher les PDF dans la page - ouvrez-le dans un nouvel onglet.",
    "preview.prev": "Pr\u00e9c\u00e9dent",
    "preview.next": "Suivant",
    "editor.loading": "chargement...",
    "editor.saving": "enregistrement...",
    "editor.saved": "enregistr\u00e9",
    "editor.loadFailed": "\u00e9chec du chargement : {msg}",
    "editor.saveFailed": "\u00e9chec de l'enregistrement : {msg}",
    "editor.unsaved": "* non enregistr\u00e9",
    "editor.unsaved.title": "Modifications non enregistr\u00e9es",
    "editor.unsaved.body": "\"{name}\" comporte des modifications non enregistr\u00e9es.",
    "editor.meta": "{lines} lignes, {chars} caract\u00e8res",
    "editor.markdown": "Markdown",

    // folder README banner
    "readme.more": "Afficher plus",
    "readme.less": "Afficher moins",

    // settings dialog
    "settings.title": "Param\u00e8tres",
    "settings.account": "Compte",
    "settings.appearance": "Apparence",
    "settings.username": "Nom d'utilisateur",
    "settings.since": "Membre depuis",
    "settings.storage": "Stockage",
    "settings.displayName": "Nom affich\u00e9",
    "settings.theme": "Th\u00e8me",
    "settings.light": "Clair",
    "settings.dark": "Sombre",
    "settings.password": "Mot de passe",
    "settings.passCurrent": "Mot de passe actuel",
    "settings.passNew": "Nouveau mot de passe (8 caract\u00e8res minimum)",
    "settings.passChange": "Changer le mot de passe",
    "settings.passkeys": "Passkeys",
    "settings.passkeysHint":
      "Une passkey vous connecte avec un code PIN ou la biom\u00e9trie au lieu " +
      "d'un mot de passe. La cl\u00e9 priv\u00e9e reste sur votre appareil ; le " +
      "serveur ne stocke que la cl\u00e9 publique, donc un appareil perdu peut " +
      "\u00eatre retir\u00e9 ici.",
    "settings.addPasskey": "Ajouter une passkey",
    "settings.sessions": "Sessions",
    "settings.sessionsHint":
      "Chaque connexion est sa propre session, affich\u00e9e avec l'appareil " +
      "utilis\u00e9. Terminez celles que vous ne reconnaissez pas - cet appareil " +
      "est d\u00e9connect\u00e9 aussit\u00f4t.",
    "settings.sessionCurrent": "{device} (cet appareil)",
    "settings.sessionUnknown": "appareil inconnu",
    "settings.sessionCreated": "connect\u00e9 le {date}",
    "settings.sessionLastUsed": "derni\u00e8re utilisation {date}",
    "settings.sessionExpires": "expire le {date}",
    "settings.sessionEndConfirm":
      "Terminer cette session ? {device} sera d\u00e9connect\u00e9 aussit\u00f4t.",
    "settings.sessionRevokeOthersConfirm":
      "Se d\u00e9connecter partout ailleurs ? Chaque autre appareil devra se reconnecter.",
    "settings.sessionEnded": "Sessions termin\u00e9es : {n}.",
    "settings.sessionsRevokeOthers": "Se d\u00e9connecter partout ailleurs",
    "settings.lang": "Langue",
    "settings.langHint":
      "S'applique imm\u00e9diatement et est m\u00e9moris\u00e9e dans ce navigateur.",
    "settings.nameEmpty": "Le nom affich\u00e9 ne peut pas \u00eatre vide.",
    "settings.nameSaved": "Nom affich\u00e9 enregistr\u00e9.",
    "settings.themeSaved": "Th\u00e8me enregistr\u00e9.",
    "settings.passShort":
      "Le nouveau mot de passe doit comporter au moins 8 caract\u00e8res.",
    "settings.passChanged":
      "Mot de passe chang\u00e9. Les autres sessions de ce compte ont \u00e9t\u00e9 d\u00e9connect\u00e9es.",
    "settings.versioning": "Historique des versions",
    "settings.versioningHint":
      "Nombre de versions conserv\u00e9es pour chaque fichier. 0 d\u00e9sactive la limite respective.",
    "settings.keepN": "Versions par fichier",
    "settings.keepDays": "Conserver pendant (jours)",
    "settings.versioningSaved": "Param\u00e8tres d'historique enregistr\u00e9s.",

    // passkeys
    "passkey.added": "ajout\u00e9e le {date}",
    "passkey.lastUsed": "derni\u00e8re utilisation {date}",
    "passkey.empty": "Aucune passkey enregistr\u00e9e pour l'instant.",
    "passkey.nameEmpty": "Le nom de la passkey ne peut pas \u00eatre vide.",
    "passkey.renamed": "Passkey renomm\u00e9e.",
    "passkey.removed": "Passkey supprim\u00e9e.",
    "passkey.cancelled": "La cr\u00e9ation de la passkey a \u00e9t\u00e9 annul\u00e9e.",
    "passkey.addedStatus": "Passkey ajout\u00e9e.",
    "passkey.https":
      "Les passkeys n\u00e9cessitent HTTPS (ou localhost) - ce navigateur les bloque ici.",
    "passkey.namePrompt":
      "Nom de la nouvelle passkey (par exemple : \"t\u00e9l\u00e9phone\", \"cl\u00e9 de s\u00e9curit\u00e9\") :",
    "passkey.renamePrompt": "Nouveau nom pour cette passkey :",
    "passkey.deviceRefused":
      "La cr\u00e9ation de la passkey a \u00e9t\u00e9 annul\u00e9e ou refus\u00e9e par l'appareil.",
    "passkey.removeConfirm":
      "Retirer la passkey \"{label}\" ? Cet appareil ne pourra plus se connecter avec elle.",

    // admin table + reset dialog
    "admin.title": "Administration des utilisateurs",
    "admin.user": "Utilisateur",
    "admin.email": "Email",
    "admin.verified": "confirm\u00e9e",
    "admin.unverified": "non confirm\u00e9e",
    "admin.status": "Statut",
    "admin.role": "R\u00f4le",
    "admin.quota": "Quota",
    "admin.active": "Actif",
    "admin.inactive": "Inactif",
    "admin.pendingCount": "{n} inactif(s)",
    "admin.admin": "Admin",
    "admin.member": "Membre",
    "admin.quotaMiB": "Quota en Mio",
    "admin.used": "{size} utilis\u00e9s",
    "admin.deactivate": "D\u00e9sactiver",
    "admin.activate": "Activer",
    "admin.revoke": "R\u00e9voquer le statut d'admin",
    "admin.make": "Nommer admin",
    "admin.resetPw": "R\u00e9initialiser le mot de passe",
    "admin.deleteUser": "Supprimer le compte d\u00e9finitivement",
    "admin.deleteUserConfirm":
      "Ce compte et toutes ses donn\u00e9es (fichiers, cl\u00e9s, sessions, partages) seront irr\u00e9m\u00e9diablement supprim\u00e9s. Continuer ?",
    "admin.quotaBad":
      "Le quota doit \u00eatre un nombre non n\u00e9gatif de Mio.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "Dossiers de groupe",
    "admin.tabUsers": "Utilisateurs",
    "group.empty": "Pas encore de dossiers de groupe.",
    "group.newName": "Nom du nouveau groupe",
    "group.newQuota": "Quota en Mio",
    "group.create": "Cr\u00e9er le groupe",
    "group.created": "Le groupe \"{name}\" est pr\u00eat.",
    "group.delete": "Supprimer le groupe",
    "group.deleteConfirm":
      "Supprimer le groupe \"{name}\" ? Il doit d'abord \u00eatre vide : aucun membre, aucun dossier.",
    "group.rename": "Renommer le groupe",
    "group.members": "Membres",
    "group.addMember": "Ajouter un membre",
    "group.addUsername": "Nom d'utilisateur",
    "group.pickUser": "Choisir un utilisateur",
    "group.makeManager": "Nommer gestionnaire",
    "group.makeMember": "Nommer membre",
    "group.manager": "Gestionnaire",
    "group.member": "Membre",
    "group.newFolder": "Nouveau dossier de groupe",
    "group.pick": "Groupe",
    "group.folderName": "Nom du dossier",
    "group.bootstrap": "Cr\u00e9er le dossier",
    "group.noGroups": "Vous n'appartenez pas encore \u00e0 un dossier de groupe.",
    "group.badge": "Dossier de groupe",
    "group.distribute": "Distribuer les cl\u00e9s de dossier",
    "group.distributeFolder": "Dossier : {name}",
    "group.allSet": "Chaque membre d\u00e9tient une cl\u00e9 pour ce dossier.",
    "group.wrap": "Envelopper et envoyer",
    "group.noPublicKey":
      "Pas encore de cl\u00e9 publique - ce membre doit d'abord configurer le chiffrement des fichiers.",
    "group.plainFolder":
      "Ce dossier ne contient pas encore de contenu chiffr\u00e9 - ouvrez-le et enregistrez d'abord un fichier chiffr\u00e9.",
    "group.needUnlock":
      "D\u00e9verrouillez le chiffrement des fichiers pour envelopper les cl\u00e9s de dossier aux membres.",
    "reset.title": "Mot de passe temporaire",
    "reset.user": "Pour {user} :",
    "reset.hint":
      "Donnez ce mot de passe \u00e0 l'utilisateur. Il ne fonctionne que pour la prochaine connexion -- " +
      "l'utilisateur devrait le changer dans les Param\u00e8tres tout de suite.",
    "reset.copy": "Copier",
    "reset.done": "Termin\u00e9",

    // encryption panes (static HTML)
    "enc.setup.title": "Activer le chiffrement des fichiers",
    "enc.setup.lead1": "Les fichiers que vous importez sont chiffr\u00e9s",
    "enc.setup.lead2": "dans ce navigateur",
    "enc.setup.lead3":
      "avant de quitter votre appareil. Le serveur re\u00e7oit du texte chiffr\u00e9, une cl\u00e9 envelopp\u00e9e " +
      "et aucun contenu lisible - il peut quand m\u00eame voir les noms de fichiers, les tailles " +
      "et les partages, car c'est ce dont un service de stockage a besoin.",
    "enc.setup.useLogin": "Utiliser mon mot de passe de connexion fxcloud",
    "enc.setup.usePass": "Choisir une phrase secr\u00e8te s\u00e9par\u00e9e",
    "enc.setup.passLabel": "Votre mot de passe de connexion fxcloud",
    "enc.passphrase": "Phrase secr\u00e8te de stockage",
    "enc.repeatPass": "R\u00e9p\u00e9ter la phrase secr\u00e8te",
    "enc.setup.go": "Continuer",
    "enc.setup.hintLogin":
      "La connexion fait d\u00e9j\u00e0 d\u00e9penser au serveur un hash Argon2id de 64 Mio, " +
      "donc un seul mot de passe solide peut tout couvrir. Votre navigateur " +
      "peut le remplir \u00e0 partir du mot de passe avec lequel vous vous \u00eates " +
      "connect\u00e9, et il est v\u00e9rifi\u00e9 contre votre compte avant toute cr\u00e9ation de cl\u00e9.",
    "enc.setup.hintSep":
      "Une phrase secr\u00e8te s\u00e9par\u00e9e n'est jamais envoy\u00e9e nulle part ; seule la " +
      "d\u00e9rivation Argon2id de 64 Mio s'ex\u00e9cute ici. C'est un secret de plus " +
      "\u00e0 garder : sans lui vos fichiers ne pourront plus \u00eatre ouverts.",
    "enc.saved.title": "Enregistrez votre cl\u00e9 de r\u00e9cup\u00e9ration",
    "enc.saved.lead":
      "C'est le seul moyen de retrouver l'acc\u00e8s \u00e0 vos fichiers chiffr\u00e9s si la " +
      "phrase secr\u00e8te est oubli\u00e9e. Vous pouvez l'afficher \u00e0 nouveau depuis les " +
      "param\u00e8tres quand vous connaissez cette phrase secr\u00e8te - et en \u00e9mettre " +
      "une nouvelle \u00e0 cet endroit.",
    "enc.saved.dl": "T\u00e9l\u00e9charger la cl\u00e9 de r\u00e9cup\u00e9ration",
    "enc.saved.ack":
      "J'ai enregistr\u00e9 cette cl\u00e9 de r\u00e9cup\u00e9ration en lieu s\u00fbr et hors ligne.",
    "enc.saved.hint":
      "Quiconque d\u00e9tient ce fichier peut d\u00e9chiffrer vos fichiers. Perdre \u00e0 la " +
      "fois lui et la phrase secr\u00e8te signifie que personne - pas m\u00eame nous - " +
      "ne pourra plus les lire.",
    "enc.saved.go": "Activer le chiffrement",
    "enc.unlock.title": "Cet onglet est non chiffr\u00e9",
    "enc.unlock.lead":
      "Saisissez votre phrase secr\u00e8te de stockage pour activer le chiffrement " +
      "ici : les nouveaux fichiers et imports seront alors chiffr\u00e9s dans ce " +
      "navigateur, et les fichiers chiffr\u00e9s de ce compte s'ouvriront. Les cl\u00e9s " +
      "restent uniquement en m\u00e9moire dans cet onglet - un rechargement vous " +
      "ram\u00e8ne \u00e0 Non chiffr\u00e9.",
    "enc.unlock.recover": "Utiliser la cl\u00e9 de r\u00e9cup\u00e9ration",
    "enc.unlock.go": "D\u00e9verrouiller",
    "enc.recover.title": "R\u00e9cup\u00e9rer avec votre cl\u00e9 de r\u00e9cup\u00e9ration",
    "enc.recover.lead":
      "Collez les 64 chiffres hexad\u00e9cimaux, puis choisissez une nouvelle phrase " +
      "secr\u00e8te de stockage. Tous les fichiers chiffr\u00e9s existants continuent de " +
      "fonctionner : seule l'enveloppe ext\u00e9rieure change.",
    "enc.recover.keyLabel": "Cl\u00e9 de r\u00e9cup\u00e9ration",
    "enc.recover.passLabel": "Nouvelle phrase secr\u00e8te de stockage",
    "enc.recover.back": "Retour",
    "enc.recover.go": "R\u00e9cup\u00e9rer",
    "enc.info.title": "Le chiffrement est activ\u00e9",
    "enc.info.lead":
      "Les imports sont chiffr\u00e9s dans ce navigateur. Comparez l'empreinte " +
      "ci-dessous \u00e0 celle affich\u00e9e \u00e0 l'autre personne avant de faire confiance " +
      "\u00e0 un \u00e9change de cl\u00e9s (D\u00c9CISION 6).",
    "enc.info.fpLabel": "Empreinte de la cl\u00e9",
    "enc.info.lock": "D\u00e9sactiver pour cet onglet",

    // fxenc runtime strings
    "enc.badge.setup": "Chiffrer les imports",
    "enc.badge.locked": "\uD83D\uDD13 Non chiffr\u00e9",
    "enc.badge.unlocked": "\uD83D\uDD12 Chiffr\u00e9",
    "enc.badge.unlocking": "D\u00e9verrouillage\u2026",
    "enc.title.setup":
      "Le chiffrement c\u00f4t\u00e9 client n'est pas encore configur\u00e9. Les fichiers que " +
      "vous importez sont tels quels tant que vous ne l'activez pas. Cliquez " +
      "pour le configurer.",
    "enc.title.locked":
      "Les nouveaux fichiers et imports de cet onglet sont stock\u00e9s tels quels. " +
      "Cliquez pour activer le chiffrement ici - cela ouvre aussi les fichiers " +
      "chiffr\u00e9s de ce compte.",
    "enc.title.unlocked":
      "Les imports sont chiffr\u00e9s dans ce navigateur avant de quitter l'appareil. " +
      "Cliquez pour les d\u00e9sactiver pour cet onglet ou pour voir l'empreinte de " +
      "la cl\u00e9 de ce compte.",
    "enc.unsupported":
      "Ce navigateur n'a pas de WebCrypto, les imports chiffr\u00e9s sont donc " +
      "indisponibles. HTTPS (ou localhost) et un navigateur r\u00e9cent sont requis.",
    "enc.checkLoginFail":
      "Impossible de v\u00e9rifier le mot de passe de connexion ({status})",
    "enc.enterLogin": "Saisissez votre mot de passe de connexion fxcloud.",
    "enc.choosePass": "Choisissez une phrase secr\u00e8te de stockage.",
    "enc.mismatch": "Les deux phrases secr\u00e8tes ne correspondent pas.",
    "enc.checking": "V\u00e9rification de votre mot de passe de connexion\u2026",
    "enc.wrongLogin": "Ce n'est pas votre mot de passe de connexion fxcloud.",
    "enc.deriving": "D\u00e9rivation des cl\u00e9s (Argon2id, 64 Mio)\u2026",
    "enc.enterPass": "Saisissez votre phrase secr\u00e8te de stockage.",
    "enc.pasteRcv": "Collez les 64 chiffres hexad\u00e9cimaux de votre cl\u00e9 de r\u00e9cup\u00e9ration.",
    "enc.chooseNew": "Choisissez une nouvelle phrase secr\u00e8te de stockage.",
    "enc.rcvLen": "Une cl\u00e9 de r\u00e9cup\u00e9ration fait 32 octets - 64 chiffres hexad\u00e9cimaux.",
    "enc.openRoot": "Ouverture de la cl\u00e9 racine du compte\u2026",
    "enc.rewrapping": "R\u00e9enveloppement sous la nouvelle phrase secr\u00e8te\u2026",
    "enc.exists":
      "Ce compte a d\u00e9j\u00e0 un enregistrement de cl\u00e9 ; d\u00e9verrouillez-le avec sa phrase secr\u00e8te.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "d\u00e9verrouillez le chiffrement pour ouvrir ce fichier",
    "enc.err.download": "d\u00e9verrouillez le chiffrement pour t\u00e9l\u00e9charger ce fichier",
    "enc.err.preview": "d\u00e9verrouillez le chiffrement pour afficher ce fichier en aper\u00e7u",
    "enc.err.save": "d\u00e9verrouillez le chiffrement pour enregistrer ce fichier",
    "enc.err.unkeyed": "ce fichier n'a pas de cl\u00e9 enregistr\u00e9e pour l'ouvrir",
    "enc.err.unwrapped":
      "impossible de d\u00e9envelopper cette cl\u00e9 - mauvaise phrase secr\u00e8te, ou les donn\u00e9es ont \u00e9t\u00e9 alt\u00e9r\u00e9es",
    "enc.err.notFolder": "la destination n'est pas un dossier",
    "enc.err.uploadCancelled": "import chiffr\u00e9 annul\u00e9",
    "enc.err.worker": "erreur du worker de chiffrement",
    "enc.err.workerStopped": "worker de chiffrement arr\u00eat\u00e9",
    "settings.autoUnlockTitle": "D\u00e9verrouillage automatique",
    "settings.autoUnlockLabel": "D\u00e9verrouiller ce compte automatiquement apr\u00e8s la connexion",
    "settings.autoUnlockHint":
      "Sur un appareil qui a d\u00e9j\u00e0 d\u00e9verrouill\u00e9 une fois, fxcloud s'ouvre sans " +
      "la phrase secr\u00e8te - apr\u00e8s un rechargement, et aussi apr\u00e8s une connexion " +
      "par passkey. Le mot de passe de stockage lui-m\u00eame n'est jamais stock\u00e9 ; " +
      "le d\u00e9sactiver supprime le d\u00e9verrouillage. Un nouvel appareil demande " +
      "une seule fois.",
    "recovery.title": "Cl\u00e9 de r\u00e9cup\u00e9ration",
    "recovery.hint": "R\u00e9afficher la cl\u00e9 ou en \u00e9mettre une nouvelle - les deux exigent votre phrase secr\u00e8te de stockage.",
    "recovery.passLabel": "Phrase secr\u00e8te de stockage",
    "recovery.show": "Afficher la cl\u00e9 de r\u00e9cup\u00e9ration",
    "recovery.regen": "En \u00e9mettre une nouvelle",
    "recovery.download": "T\u00e9l\u00e9charger",
    "recovery.confirm": "Invalider l'ancienne cl\u00e9 de r\u00e9cup\u00e9ration et en \u00e9mettre une nouvelle ? L'ancienne cl\u00e9 n'ouvrira plus ce compte.",
    "recovery.wrongPass": "Phrase secr\u00e8te incorrecte - la cl\u00e9 n'a pas pu \u00eatre ouverte.",
    "recovery.absent": "Aucune cl\u00e9 de r\u00e9cup\u00e9ration n'est enregistr\u00e9e pour ce compte - \u00e9mettez-en une ici.",
    "recovery.none": "Le chiffrement n'est pas configur\u00e9 pour ce compte.",
    "recovery.shown": "Affich\u00e9e. Enregistrez-la hors ligne, pas dans le dossier cloud.",
    "recovery.rotated": "Nouvelle cl\u00e9 de r\u00e9cup\u00e9ration \u00e9mise - l'ancienne est morte. T\u00e9l\u00e9chargez-la maintenant et conservez-la pr\u00e9cieusement.",

    "enc.migrate.title": "Chiffrer les fichiers existants",
    "enc.migrate.settingsHint": "Parcourt l'arbre et chiffre chaque fichier en clair ici dans le navigateur ; l'historique des versions de chaque fichier suit. Arr\u00eatez et continuez \u00e0 tout moment.",
    "enc.migrate.all": "Tout l'arbre",
    "enc.migrate.folder": "Dossier {name}",
    "enc.migrate.idle": "Pr\u00eat.",
    "enc.migrate.running": "Chiffrement ...",
    "enc.migrate.cancelled": "Annul\u00e9 - ce qui a \u00e9t\u00e9 chiffr\u00e9 reste chiffr\u00e9.",
    "enc.migrate.done": "{enc} chiffr\u00e9(s), {already} d\u00e9j\u00e0, {failed} en \u00e9chec",
    "enc.migrate.failed": "\u00c9chec : {names}",
    "enc.migrate.continue": "Continuer apr\u00e8s avoir lib\u00e9r\u00e9 de l'espace",
    "enc.migrate.cancel": "Annuler",
    "enc.migrate.menu": "Chiffrer le dossier maintenant\u2026",
    "enc.rekey.title": "Recycler les cl\u00e9s du dossier",
    "enc.rekey.menu": "Recycler les cl\u00e9s du dossier\u2026",
    "enc.rekey.running": "Recyclage des cl\u00e9s ...",
    "enc.rekey.done": "{folders} dossiers recycl\u00e9s, {grantees} enveloppes rescell\u00e9es, {failed} en \u00e9chec",
    "enc.rekey.nothing": "Rien \u00e0 faire - aucun dossier chiffr\u00e9 en dessous.",
    "enc.rekey.afterRevoke": "Recycler les cl\u00e9s du dossier maintenant ? Cela prot\u00e8ge tout ce qui y sera \u00e9crit \u00e0 partir de maintenant.",
    "enc.rotate.title": "Faire tourner la cl\u00e9",
    "enc.rotate.menu": "Faire tourner la cl\u00e9 du fichier\u2026",
    "enc.rotate.confirm": "Faire tourner la cl\u00e9 de {name} ? Le contenu est rechiffr\u00e9 et l'historique des versions est jet\u00e9 - il \u00e9tait \u00e9crit sous l'ancienne cl\u00e9.",
    "enc.rotate.running": "Rechiffrement ...",
    "enc.rotate.done": "{rotated} fichier(s) rechiffr\u00e9(s), {grantees} enveloppes rescell\u00e9es, {failed} en \u00e9chec",
    "names.menu": "Chiffrer les noms : {state}",
    "names.title": "Chiffrer les noms",
    "names.enc": "Chiffrement des noms ...",
    "names.dec": "D\u00e9chiffrement des noms ...",
    "names.done": "{rows} noms trait\u00e9s, {failed} en \u00e9chec",
    "share.namesNoKey": "Ce fichier n'a pas encore de cl\u00e9 - depuis un dossier aux noms chiffr\u00e9s, seuls des fichiers chiffr\u00e9s peuvent \u00eatre partag\u00e9s. Enregistrez-le (chiffr\u00e9) d'abord, puis partagez.",
    "zone.menu": "Zone de chiffrement : {state}",
    "zone.on": "activ\u00e9e",
    "zone.off": "d\u00e9sactiv\u00e9e",
    "zone.needUnlock": "Ce dossier est une zone de chiffrement - d\u00e9verrouillez le chiffrement pour \u00e9crire ici.",

    // login / register page
    "login.title": "Connexion \u00b7 fxcloud",
    "login.tagline": "Vos fichiers, synchronis\u00e9s et au m\u00eame endroit.",
    "login.tab.signin": "Se connecter",
    "login.tab.passkey": "Passkey",
    "login.tab.register": "Cr\u00e9er un compte",
    "login.username": "Nom d'utilisateur",
    "login.display": "Nom affich\u00e9",
    "login.password": "Mot de passe",
    "login.wait": "Veuillez patienter\u2026",
    "login.waiting": "En attente de votre appareil...",
    "login.passkeyHint":
      "Connectez-vous avec la passkey enregistr\u00e9e pour ce compte - l'appareil " +
      "demande un code PIN ou la biom\u00e9trie au lieu d'un mot de passe.",
    "login.passkeyBtn": "Se connecter avec une passkey",
    "login.err.generic": "Une erreur est survenue.",
    "login.err.invalid": "Nom d'utilisateur ou mot de passe invalide.",
    "login.err.inactive":
      "Compte cr\u00e9\u00e9. Il doit \u00eatre activ\u00e9 avant de pouvoir se connecter \u2013 " +
      "veuillez contacter votre administrateur.",
    "login.err.network": "Erreur r\u00e9seau. Le serveur est-il en marche ?",
    "login.err.https":
      "Ce navigateur ne peut pas utiliser de passkeys ici - ouvrez le site en HTTPS (ou sur localhost).",
    "login.err.needUser": "Saisissez votre nom d'utilisateur.",
    "login.err.startFail": "Impossible de d\u00e9marrer la connexion par passkey.",
    "login.err.noPasskeyUsed":
      "Aucune passkey n'a \u00e9t\u00e9 utilis\u00e9e - l'invite a \u00e9t\u00e9 annul\u00e9e, expir\u00e9e, ou ce compte n'en a pas sur cet appareil.",
    "login.err.passkeyFail": "\u00c9chec de la connexion par passkey : {msg}",
    "login.err.noPasskey": "Aucune passkey n'a \u00e9t\u00e9 utilis\u00e9e.",
    "login.err.finishFail": "\u00c9chec de la connexion par passkey.",
    "login.err.unknown": "Utilisateur inconnu ou aucune passkey correspondante.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "Introuvable.",
    "err.unauthorized": "Connexion requise.",
    "err.forbidden": "Non autoris\u00e9.",
    "err.inactive_account": "Ce compte n'est pas encore actif.",
    "err.rate_limited": "Trop de tentatives - r\u00e9essayez dans {seconds} secondes.",
    "err.quota_exceeded": "Quota d\u00e9pass\u00e9 : {used} sur {quota} utilis\u00e9s.",
    "err.bad_request": "Requ\u00eate invalide.",
    "err.conflict": "Existe d\u00e9j\u00e0 ou modification concurrente.",
    "err.internal": "Erreur interne du serveur.",
    "err.request_failed": "La requ\u00eate a \u00e9chou\u00e9 ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "lecture",
    "perm.update": "modification",
    "perm.create": "cr\u00e9ation",
    "perm.delete": "suppression",
    "perm.share": "partage",

    // public links (concepts/public_links.md)
    "share.public.title": "Lien public",
    "share.public.sub": "Quiconque a le lien peut l'ouvrir - aucun compte n\u00e9cessaire.",
    "share.public.presetRead": "Lecture - afficher et t\u00e9l\u00e9charger",
    "share.public.presetAdd": "Ajout - importer seulement",
    "share.public.presetFull": "Complet - importer, t\u00e9l\u00e9charger et supprimer",
    "share.public.expiry": "Expiration",
    "share.public.rolling30": "30 jours apr\u00e8s la derni\u00e8re utilisation",
    "share.public.rolling90": "90 jours apr\u00e8s la derni\u00e8re utilisation",
    "share.public.fixed30": "30 jours apr\u00e8s la cr\u00e9ation",
    "share.public.fixed90": "90 jours apr\u00e8s la cr\u00e9ation",
    "share.public.never": "Jamais",
    "share.public.label": "\u00c9tiquette (facultatif)",
    "share.public.create": "Cr\u00e9er le lien",
    "share.public.copy": "Copier le lien",
    "share.public.copied": "Copi\u00e9",
    "share.public.once": "Copiez-le maintenant - ce lien n'est affich\u00e9 qu'une seule fois.",
    "share.public.none": "Pas encore de liens publics pour cet \u00e9l\u00e9ment.",
    "share.public.revoke": "R\u00e9voquer",
    "share.public.downloads": "{n} t\u00e9l\u00e9chargements",
    "share.public.used": "Derni\u00e8re utilisation {when}",
    "share.public.usedNever": "Jamais utilis\u00e9",
    "share.public.expires": "Expire {when}",
    "share.public.encrypted": "Les \u00e9l\u00e9ments chiffr\u00e9s ne peuvent pas encore servir de lien public.",
    "share.public.linkLabel": "Adresse du lien public",

    // public-link visitor page
    "visitor.loading": "Chargement...",
    "visitor.notFound": "Ce lien est invalide ou a \u00e9t\u00e9 r\u00e9voqu\u00e9.",
    "visitor.passwordHint": "Ce lien est prot\u00e9g\u00e9 par un mot de passe.",
    "visitor.unlock": "D\u00e9verrouiller",
    "visitor.wrongPassword": "Mot de passe incorrect.",
    "share.public.password": "Mot de passe (facultatif)",
    "share.public.locked": "prot\u00e9g\u00e9 par mot de passe",
    "visitor.expired": "Ce lien a expir\u00e9.",
    "visitor.upload": "Importer",
    "visitor.download": "T\u00e9l\u00e9charger",
    "visitor.delete": "Supprimer",
    "visitor.empty": "Ce dossier est vide.",
    "visitor.up": "Haut",
    "visitor.root": "Partag\u00e9",
    "visitor.uploaded": "{name} import\u00e9.",
    "visitor.deleteConfirm": "D\u00e9placer \"{name}\" vers la corbeille du propri\u00e9taire ?",
  };

  var IT = {
    // topbar
    "nav.settings": "Impostazioni",
    "nav.admin": "Amministrazione utenti",
    "decrypt.menu": "Decifra",
    "decrypt.confirm": "Le versioni vengono eliminate decifrando - come cifrando. Continuare?",
    "nav.help": "Aiuto",
    "nav.signout": "Esci",
    "storage.title": "spazio usato sulla quota",
    "storage.of": "{used} di {quota}",
    "lang.aria": "Lingua",

    // toolbar
    "files.new": "Nuovo file",
    "files.newFolder": "Nuova cartella",
    "files.upload": "Carica file",
    "files.uploadFolder": "Carica cartella",
    "files.trash": "Cestino",
    "files.emptyTrash": "Svuota cestino",
    "files.showHidden": "Mostra nascosti",
    "files.showHiddenHint":
      "Mostra file e cartelle il cui nome inizia con un punto",
    "files.selectAll": "Seleziona tutti gli elementi di questa cartella",
    "files.loading": "Caricamento\u2026",
    "crumb.home": "Home",
    "view.grid": "Griglia",
    "view.list": "Elenco",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Cronologia",
    "files.view": "Vista",
    "search.placeholder": "Cerca",
    "search.empty": "Nessun risultato",
    "search.regex": "Regex",
    "search.indexPartial": "L'indice \u00e8 incompleto - troppo testo da indicizzare.",
    "search.lockedHint": "Sblocca per cercare nel contenuto cifrato.",
    "search.indexFailed": "Impossibile costruire l'indice - il testo in chiaro viene comunque cercato.",
    "search.inName": "Nome file",
    "search.inText": "Contenuto",
    "search.truncated": "Solo una parte dei risultati \u00e8 inclusa - affina la ricerca.",
    "search.failed": "Ricerca non riuscita - riprova.",
    "timeline.newest": "I pi\u00f9 recenti prima",
    "timeline.oldest": "I pi\u00f9 vecchi prima",
    "drop.a": "Trascina qui i file",
    "drop.b": "o intere cartelle",
    "drop.c": "per caricarli, oppure usa i pulsanti qui sopra.",

    // table headers
    "table.name": "Nome",
    "table.size": "Dimensione",
    "table.modified": "Modificato",

    // bulk action bar
    "bulk.one": "1 elemento selezionato",
    "bulk.n": "{n} elementi selezionati",
    "bulk.download": "Scarica",
    "bulk.move": "Sposta in\u2026",
    "bulk.copy": "Copia in\u2026",
    "bulk.share": "Condividi",
    "bulk.delete": "Elimina",
    "bulk.restore": "\u267b Ripristina",
    "bulk.purge": "Elimina definitivamente",
    "bulk.clear": "Annulla selezione",

    // shared verbs (row menu and dialogs)
    "act.open": "Apri",
    "act.edit": "Modifica",
    "act.preview": "Anteprima",
    "act.rename": "Rinomina",
    "act.close": "Chiudi",
    // office editor overlay (concepts/office.md)
    "office.open": "Apri nell'editor Office",
    "office.close": "Chiudi editor",
    "office.failed": "Impossibile aprire l'editor Office",
    "act.cancel": "Annulla",
    "act.save": "Salva",
    "act.discard": "Scarta",
    "act.remove": "Rimuovi",
    "act.restore": "Ripristina",
    "act.items": "{n} elementi",
    "act.itemsP": "{n} elemento/i",

    // rows
    "row.select": "Seleziona",
    "row.actions": "Azioni",
    "row.folder": "Cartella",
    "row.damaged": "Contenuto danneggiato (checksum errato)",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "Email (facoltativa, per il recupero della password)",
    "settings.emailTitle": "Email (recupero della password)",
    "settings.emailHint":
      "Un indirizzo confermato pu\u00f2 recuperare una password dimenticata; uno non confermato non recupera nulla.",
    "settings.emailLabel": "Indirizzo",
    "settings.emailStatus": "Stato",
    "settings.emailPassword": "Password attuale",
    "settings.emailResend": "Reinvia la mail di conferma",
    "settings.emailNone": "nessuno",
    "settings.emailVerified": "confermato",
    "settings.emailPending": "non confermato - apri il link nella mail",
    "settings.emailSaved": "Una mail di conferma \u00e8 in arrivo.",
    "settings.emailFailed": "Salvataggio non riuscito - controlla indirizzo e password.",
    "nudge.email":
      "Imposta un'email di recupero nelle impostazioni - senza, solo un amministratore pu\u00f2 reimpostare una password dimenticata.",
    "nudge.dismiss": "Pi\u00f9 tardi",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "Feedback",
    "feedback.title": "Invia feedback",
    "feedback.hint": "Cosa funziona, cosa no? Una riga basta. Il messaggio va all'admin dell'istanza.",
    "feedback.tried": "Cosa hai provato?",
    "feedback.tryVideos": "Video (anche quelli grandi)",
    "feedback.tryShare": "Condividere in fxcloud da altre app",
    "feedback.tryReset": "Il ripristino della password",
    "feedback.tryOffice": "Documenti Office",
    "feedback.note": "Il tuo messaggio",
    "feedback.send": "Invia",
    "feedback.sent": "Grazie - il messaggio \u00e8 in arrivo.",
    "feedback.failed": "Invio non riuscito - riprova tra un minuto.",
    "preview.codec": "Il codec di questo video non pu\u00f2 essere decodificato in questo browser - l'app lo riproduce.",
    // the password reset (the mailed link's page)
    "login.forgot": "Password dimenticata?",
    "reset.title": "Reimposta la password - fxcloud",
    "reset.tagline": "Imposta una nuova password per il tuo account.",
    "reset.user": "Nome utente",
    "reset.send": "Invia il link",
    "reset.sent": "Se l'account esiste con un indirizzo confermato, il link \u00e8 in arrivo.",
    "reset.new": "Nuova password",
    "reset.repeat": "Ripeti la password",
    "reset.recovery": "Chiave di recupero (facoltativa)",
    "reset.e2e":
      "I file cifrati sono bloccati con la VECCHIA password: solo la chiave di recupero li apre dopo il ripristino. Senza restano bloccati.",
    "reset.save": "Salva la nuova password",
    "reset.check": "Controlla la password: almeno 8 caratteri e i due campi uguali.",
    "reset.rcvBad": "Questa chiave di recupero non apre questo account.",
    "reset.failed": "Il link non \u00e8 valido o \u00e8 scaduto - chiedine uno nuovo.",
    "reset.doneKeys": "Password cambiata e i tuoi file sono leggibili. Accedi.",
    "reset.doneLocked": "Password cambiata. I file cifrati restano bloccati fino alla chiave di recupero (Impostazioni).",
    "reset.back": "Torna all'accesso",
    "row.purgeOn": "Eliminazione automatica il {date}",
    "row.encTitle":
      "crittato nel browser - il server memorizza solo testo cifrato",

    // empty states
    "empty.hidden1": "Qui ci sono solo file nascosti.",
    "empty.hidden2":
      "Attiva <b>Mostra nascosti</b> nella barra degli strumenti per vederli.",
    "empty.trash": "Il cestino \u00e8 vuoto.",
    "empty.folder1": "Questa cartella \u00e8 vuota.",
    "empty.folder2":
      "Carica un file o crea una cartella per iniziare.",

    // share dialog
    "share.title1": "Condividi \"{name}\"",
    "share.titleN": "Condividi {n} elementi",
    "share.userAria": "Utente con cui condividere",
    "share.perm.read": "Lettura",
    "share.perm.write": "Scrittura",
    "share.perm.create": "Creazione",
    "share.perm.delete": "Eliminazione",
    "share.perm.share": "Condivisione",
    "share.add": "Condividi",
    "share.cannotLoad": "Impossibile caricare gli utenti",
    "share.everySelected":
      "Ogni elemento selezionato riceve la stessa condivisione e le stesse autorizzazioni.",
    "share.none": "Ancora non condiviso con nessuno.",
    "share.noUsers": "Ancora nessun altro utente",
    "share.inactive": " \u2014 inattivo",
    "share.fp": "Impronta della chiave di {user} : ",
    "share.noEnc":
      "{user} non ha configurato la crittografia - gli elementi cifrati restano illeggibili per lui.",
    "share.changedShort": "chiave cambiata: {new} (era {old})",
    "share.confirmChanged":
      "L'impronta della chiave di {user} \u00c8 CAMBIATA.\n\n" +
      "Prima:     {before}\nOra:       {now}\n\n" +
      "Un cambiamento \u00e8 normale dopo un recupero o un nuovo dispositivo - " +
      "\u00e8 anche cos\u00ec che un server intermediario consegnerebbe a qualcun " +
      "altro la propria chiave. Confronta la nuova impronta con lui fuori " +
      "banda prima di condividere qualcosa di cifrato. Continuare ?",
    "share.confirmNew":
      "Impronta della chiave di {user} :\n\n    {fp}\n\n" +
      "Confrontala con quella che vede nel suo fxcloud (badge, poi " +
      "\"Mostra info chiave\") se vuoi essere sicuro che nessuno si metta " +
      "in mezzo. Da ora viene ricordata, ogni cambiamento successivo sar\u00e0 " +
      "segnalato. Continuare ?",
    "share.noKeyConfirm":
      "{user} non ha configurato la crittografia, gli elementi cifrati " +
      "non possono quindi essere aperti dalla sua parte.\n\nCondividere " +
      "comunque ?",
    "share.cancelled":
      "La condivisione \u00e8 stata annullata: con chiavi bloccate nessuna busta pu\u00f2 essere sigillata.",
    "share.result": "{n} elemento/i su {m} condivisi con {user}.",
    "share.nothing": "Non \u00e8 stato condiviso nulla.",

    // version history dialog
    "versions.history": "Cronologia versioni",
    "versions.title1": "Cronologia versioni di \"{name}\"",
    "versions.empty": "Nessuna versione precedente.",
    "versions.current": "Corrente",
    "versions.restoreConfirm":
      "Ripristinare questa versione? Il contenuto attuale diventa la versione pi\u00f9 recente.",
    "versions.deleteConfirm": "Eliminare questa versione e i suoi byte?",

    // move / copy dialog
    "transfer.moveTitle": "Sposta {what} in\u2026",
    "transfer.copyTitle": "Copia {what} in\u2026",
    "transfer.moveHere": "Sposta qui",
    "transfer.copyHere": "Copia qui",
    "transfer.noSub": "Nessuna sottocartella qui.",
    "transfer.noKeyMove":
      "Impossibile spostare un elemento cifrato mentre questa scheda non detiene chiavi.",
    "transfer.ownerMoveOnly":
      "Un elemento cifrato pu\u00f2 essere spostato solo dal suo proprietario: il suo record di chiave deve essere riassociato alla destinazione.",
    "transfer.noneMove":
      "Nessuno degli elementi selezionati pu\u00f2 essere spostato.",
    "transfer.noneCopy":
      "Nessuno degli elementi selezionati pu\u00f2 essere copiato.",
    "transfer.copyBlocked":
      "Impossibile copiare {what}.\n\n" +
      "Una copia riceve un nuovo id di riga, e il riavvolgimento di un " +
      "record di chiave per una nuova riga non \u00e8 ancora collegato alla " +
      "copia. Spostalo, oppure scaricalo e ricaricalo.",
    "transfer.rollback":
      "\"{name}\" non \u00e8 stato spostato ({msg}), e il suo record di chiave " +
      "non \u00e8 stato rimesso.\n\n" +
      "Il suo record indica ora la cartella di destinazione - spostala " +
      "l\u00e0 quando lo spostamento sar\u00e0 permesso, e si aprir\u00e0 di nuovo.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "Nome della nuova cartella:",
    "prompt.newFile": "Nome del nuovo file:",
    "prompt.rename": "Rinomina in:",
    "file.textOnly":
      "Qui si possono creare solo file di testo (.txt, .md, .csv, codice, ...).\n" +
      "Carica invece altri tipi di file.",
    "file.encFail":
      "Il nuovo file non \u00e8 stato cifrato, \u00e8 stato quindi rimosso : {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "Eliminare definitivamente questo elemento? Non \u00e8 reversibile.",
    "confirm.purgeN":
      "Eliminare definitivamente {n} elemento/i? Non \u00e8 reversibile.",
    "confirm.emptyTrash":
      "Svuotare il cestino? Ogni elemento al suo interno viene eliminato definitivamente.",
    "confirm.moveFolder":
      "Spostare la cartella \"{name}\" e tutto il suo contenuto nel cestino?",
    "confirm.moveFile": "Spostare il file \"{name}\" nel cestino?",
    "confirm.bulkDelete":
      "Spostare {n} elemento/i su {m} selezionati nel cestino?",
    "batch.files": "{k} file \u00b7 {size}",
    "batch.folders": "{k} cartelle \u00b7 con tutto il loro contenuto",
    "batch.skipped":
      "{missing} elemento/i su {total} selezionati saltati \u2014 permesso mancante.",
    "batch.failed": "{failed} elemento/i su {n} non riusciti :",

    // upload, preview, editor
    "upload.at": "Caricamento {i}/{n} \u2014 {path}",
    "upload.encrypted": " (cifrato)",
    "upload.failed": "{n} elemento/i su {m} non sono stati caricati :",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy":
      "Anteprima non riuscita : {why} - usa invece il download.",
    "preview.failed":
      "Anteprima non riuscita - il file potrebbe non essere disponibile. Usa invece il download.",
    "preview.decrypting": "Decriptazione anteprima...",
    "preview.encHint":
      "questo file \u00e8 cifrato - attiva la crittografia dal badge per vederlo in anteprima",
    "preview.encEditHint":
      "questo file \u00e8 cifrato - attiva la crittografia dal badge per modificarlo",
    "preview.newTab": "Apri in nuova scheda",
    "preview.pdfNoEmbed": "Questo browser non pu\u00f2 mostrare i PDF nella pagina - aprilo in una nuova scheda.",
    "preview.prev": "Precedente",
    "preview.next": "Successivo",
    "editor.loading": "caricamento...",
    "editor.saving": "salvataggio...",
    "editor.saved": "salvato",
    "editor.loadFailed": "caricamento non riuscito : {msg}",
    "editor.saveFailed": "salvataggio non riuscito : {msg}",
    "editor.unsaved": "* non salvato",
    "editor.unsaved.title": "Modifiche non salvate",
    "editor.unsaved.body": "\"{name}\" ha modifiche non salvate.",
    "editor.meta": "{lines} righe, {chars} caratteri",
    "editor.markdown": "Markdown",

    // folder README banner and the About dialog
    "readme.more": "Mostra altro",
    "readme.less": "Mostra meno",
    "nav.about": "Informazioni",
    "about.title": "Informazioni su fxcloud",
    "about.tagline": "Un cloud personale in un unico binario.",
    "about.guide": "Guida dell'utente",

    // settings dialog
    "settings.title": "Impostazioni",
    "settings.account": "Account",
    "settings.appearance": "Aspetto",
    "settings.username": "Nome utente",
    "settings.since": "Membro dal",
    "settings.storage": "Archiviazione",
    "settings.displayName": "Nome visualizzato",
    "settings.theme": "Tema",
    "settings.light": "Chiaro",
    "settings.dark": "Scuro",
    "settings.password": "Password",
    "settings.passCurrent": "Password attuale",
    "settings.passNew": "Nuova password (min 8 caratteri)",
    "settings.passChange": "Cambia password",
    "settings.passkeys": "Passkey",
    "settings.passkeysHint":
      "Una passkey ti accede con un PIN o la biometria invece di una " +
      "password. La chiave privata rimane sul tuo dispositivo; il server " +
      "memorizza solo la chiave pubblica, cos\u00ec un dispositivo perso pu\u00f2 " +
      "essere rimosso qui.",
    "settings.addPasskey": "Aggiungi passkey",
    "settings.sessions": "Sessioni",
    "settings.sessionsHint":
      "Ogni accesso \u00e8 una sessione propria, mostrata con il dispositivo " +
      "su cui \u00e8 stata fatta. Termina quelle che non riconosci - quel " +
      "dispositivo viene subito disconnesso.",
    "settings.sessionCurrent": "{device} (questo dispositivo)",
    "settings.sessionUnknown": "dispositivo sconosciuto",
    "settings.sessionCreated": "accesso il {date}",
    "settings.sessionLastUsed": "ultimo uso {date}",
    "settings.sessionExpires": "scade il {date}",
    "settings.sessionEndConfirm":
      "Terminare questa sessione? {device} verr\u00e0 subito disconnesso.",
    "settings.sessionRevokeOthersConfirm":
      "Disconnetterti ovunque altrove? Ogni altro dispositivo dovr\u00e0 accedere di nuovo.",
    "settings.sessionEnded": "Sessioni disconnesse : {n}.",
    "settings.sessionsRevokeOthers": "Disconnetterti ovunque altrove",
    "settings.lang": "Lingua",
    "settings.langHint":
      "Si applica subito e viene ricordata in questo browser.",
    "settings.nameEmpty": "Il nome visualizzato non pu\u00f2 essere vuoto.",
    "settings.nameSaved": "Nome visualizzato salvato.",
    "settings.themeSaved": "Tema salvato.",
    "settings.passShort":
      "La nuova password deve avere almeno 8 caratteri.",
    "settings.passChanged":
      "Password cambiata. Le altre sessioni di questo account sono state disconnesse.",
    "settings.versioning": "Cronologia versioni",
    "settings.versioningHint":
      "Quante versioni mantenere per ogni file. 0 disabilita il limite rispettivo.",
    "settings.keepN": "Versioni per file",
    "settings.keepDays": "Conserva per giorni",
    "settings.versioningSaved": "Impostazioni della cronologia salvate.",

    // passkeys
    "passkey.added": "aggiunta il {date}",
    "passkey.lastUsed": "ultimo uso {date}",
    "passkey.empty": "Nessuna passkey registrata ancora.",
    "passkey.nameEmpty": "Il nome della passkey non pu\u00f2 essere vuoto.",
    "passkey.renamed": "Passkey rinominata.",
    "passkey.removed": "Passkey rimossa.",
    "passkey.cancelled": "La creazione della passkey \u00e8 stata annullata.",
    "passkey.addedStatus": "Passkey aggiunta.",
    "passkey.https":
      "Le passkey richiedono HTTPS (o localhost) - questo browser le blocca qui.",
    "passkey.namePrompt":
      "Nome per la nuova passkey (per esempio : \"telefono\", \"chiave di sicurezza\") :",
    "passkey.renamePrompt": "Nuovo nome per questa passkey:",
    "passkey.deviceRefused":
      "La creazione della passkey \u00e8 stata annullata o rifiutata dal dispositivo.",
    "passkey.removeConfirm":
      "Rimuovere la passkey \"{label}\"? Questo dispositivo non potr\u00e0 pi\u00f9 accedervi.",

    // admin table + reset dialog
    "admin.title": "Amministrazione utenti",
    "admin.user": "Utente",
    "admin.email": "Email",
    "admin.verified": "confermato",
    "admin.unverified": "non confermato",
    "admin.status": "Stato",
    "admin.role": "Ruolo",
    "admin.quota": "Quota",
    "admin.active": "Attivo",
    "admin.inactive": "Inattivo",
    "admin.pendingCount": "{n} inattivo/i",
    "admin.admin": "Admin",
    "admin.member": "Membro",
    "admin.quotaMiB": "Quota in MiB",
    "admin.used": "{size} usati",
    "admin.deactivate": "Disattiva",
    "admin.activate": "Attiva",
    "admin.revoke": "Revoca ruolo admin",
    "admin.make": "Nomina admin",
    "admin.resetPw": "Reimposta password",
    "admin.deleteUser": "Elimina account definitivamente",
    "admin.deleteUserConfirm":
      "Questo account e tutti i suoi dati (file, chiavi, sessioni, condivisioni) verranno eliminati irreversibilmente. Continuare?",
    "admin.quotaBad":
      "La quota deve essere un numero non negativo di MiB.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "Cartelle di gruppo",
    "admin.tabUsers": "Utenti",
    "group.empty": "Nessuna cartella di gruppo ancora.",
    "group.newName": "Nome del nuovo gruppo",
    "group.newQuota": "Quota in MiB",
    "group.create": "Crea gruppo",
    "group.created": "Il gruppo \"{name}\" \u00e8 pronto.",
    "group.delete": "Elimina gruppo",
    "group.deleteConfirm":
      "Eliminare il gruppo \"{name}\"? Deve prima essere vuoto : nessun membro, nessuna cartella.",
    "group.rename": "Rinomina gruppo",
    "group.members": "Membri",
    "group.addMember": "Aggiungi membro",
    "group.addUsername": "Nome utente",
    "group.pickUser": "Scegli un utente",
    "group.makeManager": "Nomina responsabile",
    "group.makeMember": "Nomina membro",
    "group.manager": "Responsabile",
    "group.member": "Membro",
    "group.newFolder": "Nuova cartella di gruppo",
    "group.pick": "Gruppo",
    "group.folderName": "Nome cartella",
    "group.bootstrap": "Crea cartella",
    "group.noGroups": "Non appartieni ancora a una cartella di gruppo.",
    "group.badge": "Cartella di gruppo",
    "group.distribute": "Distribuisci chiavi cartella",
    "group.distributeFolder": "Cartella : {name}",
    "group.allSet": "Ogni membro possiede una chiave per questa cartella.",
    "group.wrap": "Avvolpa e invia",
    "group.noPublicKey":
      "Ancora nessuna chiave pubblica - questo membro deve prima configurare la crittografia dei file.",
    "group.plainFolder":
      "Questa cartella non contiene ancora contenuto cifrato - aprila e salva prima un file cifrato.",
    "group.needUnlock":
      "Sblocca la crittografia dei file per avvolgere le chiavi della cartella ai membri.",
    "reset.title": "Password temporanea",
    "reset.user": "Per {user} :",
    "reset.hint":
      "Dai questa password all'utente. Funziona solo per il prossimo accesso -- " +
      "l'utente dovrebbe subito cambiarla nelle Impostazioni.",
    "reset.copy": "Copia",
    "reset.done": "Fatto",

    // encryption panes (static HTML)
    "enc.setup.title": "Attiva la crittografia dei file",
    "enc.setup.lead1": "I file che carichi vengono cifrati",
    "enc.setup.lead2": "in questo browser",
    "enc.setup.lead3":
      "prima di lasciare il tuo dispositivo. Il server riceve testo cifrato, una chiave avvolpata " +
      "e nessun contenuto leggibile - pu\u00f2 comunque vedere nomi di file, dimensioni " +
      "e condivisioni, perch\u00e9 \u00e8 ci\u00f2 di cui un servizio di archiviazione ha bisogno.",
    "enc.setup.useLogin": "Usa la mia password di accesso fxcloud",
    "enc.setup.usePass": "Scegli una passphrase separata",
    "enc.setup.passLabel": "La tua password di accesso fxcloud",
    "enc.passphrase": "Passphrase di archiviazione",
    "enc.repeatPass": "Ripeti la passphrase",
    "enc.setup.go": "Continua",
    "enc.setup.hintLogin":
      "L'accesso fa gi\u00e0 spendere al server un hash Argon2id di 64 MiB, " +
      "quindi una sola password forte pu\u00f2 coprire entrambe. Questo browser " +
      "pu\u00f2 riempirla dalla password con cui hai fatto l'accesso, e viene " +
      "verificata sul tuo account prima che venga creata alcuna chiave.",
    "enc.setup.hintSep":
      "Una passphrase separata non viene mai inviata da nessuna parte; solo " +
      "la derivazione Argon2id di 64 MiB viene eseguita qui. \u00c8 un segreto " +
      "in pi\u00f9 da custodire : senza di esso i tuoi file non potranno pi\u00f9 " +
      "essere aperti.",
    "enc.saved.title": "Salva la tua chiave di recupero",
    "enc.saved.lead":
      "\u00c8 l'unico modo per rientrare nei tuoi file cifrati se la passphrase " +
      "viene dimenticata. Puoi rivederla dalle impostazioni ogni volta che " +
      "conosci quella passphrase - e emetterne una nuova l\u00ec.",
    "enc.saved.dl": "Scarica chiave di recupero",
    "enc.saved.ack":
      "Ho salvato questa chiave di recupero in un posto sicuro e offline.",
    "enc.saved.hint":
      "Chiunque possieda questo file pu\u00f2 decriptare i tuoi file. Perdere " +
      "sia lui che la passphrase significa che nessuno - nemmeno noi - potr\u00e0 " +
      "pi\u00f9 leggerli.",
    "enc.saved.go": "Attiva crittografia",
    "enc.unlock.title": "Questa scheda non \u00e8 crittata",
    "enc.unlock.lead":
      "Inserisci la tua passphrase di archiviazione per attivare qui la " +
      "crittografia : i nuovi file e gli upload saranno quindi cifrati in " +
      "questo browser, e i file cifrati di questo account si apriranno. Le " +
      "chiavi restano solo in memoria in questa scheda - un ricaricamento " +
      "ti riporta a Non crittato.",
    "enc.unlock.recover": "Usa chiave di recupero",
    "enc.unlock.go": "Sblocca",
    "enc.recover.title": "Recupera con la tua chiave di recupero",
    "enc.recover.lead":
      "Incolla i 64 cifre esadecimali, poi scegli una nuova passphrase di " +
      "archiviazione. Tutti i file cifrati esistenti continuano a " +
      "funzionare : cambia solo l'involucro esterno.",
    "enc.recover.keyLabel": "Chiave di recupero",
    "enc.recover.passLabel": "Nuova passphrase di archiviazione",
    "enc.recover.back": "Indietro",
    "enc.recover.go": "Recupera",
    "enc.info.title": "La crittografia \u00e8 attiva",
    "enc.info.lead":
      "Gli upload vengono cifrati in questo browser. Confronta l'impronta " +
      "qui sotto con quella mostrata all'altra persona prima di fidarti di " +
      "uno scambio di chiavi (DECISIONE 6).",
    "enc.info.fpLabel": "Impronta della chiave",
    "enc.info.lock": "Disattiva per questa scheda",

    // fxenc runtime strings
    "enc.badge.setup": "Cifra upload",
    "enc.badge.locked": "\uD83D\uDD13 Non crittato",
    "enc.badge.unlocked": "\uD83D\uDD12 Crittato",
    "enc.badge.unlocking": "Sblocco\u2026",
    "enc.title.setup":
      "La crittografia lato client non \u00e8 ancora configurata. I file che " +
      "carichi restano cos\u00ec finch\u00e9 non la attivi. Clicca per configurarla.",
    "enc.title.locked":
      "I nuovi file e gli upload di questa scheda sono memorizzati cos\u00ec. " +
      "Clicca per attivare qui la crittografia - aprir\u00e0 anche i file " +
      "cifrati di questo account.",
    "enc.title.unlocked":
      "Gli upload vengono cifrati in questo browser prima di lasciare " +
      "l'apparecchio. Clicca per disattivarli per questa scheda o per " +
      "vedere l'impronta della chiave di questo account.",
    "enc.unsupported":
      "Questo browser non ha WebCrypto, gli upload cifrati sono quindi " +
      "indisponibili. Sono richiesti HTTPS (o localhost) e un browser " +
      "aggiornato.",
    "enc.checkLoginFail":
      "Impossibile verificare la password di accesso ({status})",
    "enc.enterLogin": "Inserisci la tua password di accesso fxcloud.",
    "enc.choosePass": "Scegli una passphrase di archiviazione.",
    "enc.mismatch": "Le due passphrase non corrispondono.",
    "enc.checking": "Verifica della password di accesso\u2026",
    "enc.wrongLogin": "Questa non \u00e8 la tua password di accesso fxcloud.",
    "enc.deriving": "Derivazione chiavi (Argon2id, 64 MiB)\u2026",
    "enc.enterPass": "Inserisci la passphrase di archiviazione.",
    "enc.pasteRcv": "Incolla le 64 cifre esadecimali della tua chiave di recupero.",
    "enc.chooseNew": "Scegli una nuova passphrase di archiviazione.",
    "enc.rcvLen": "Una chiave di recupero fa 32 byte - 64 cifre esadecimali.",
    "enc.openRoot": "Apertura della chiave radice dell'account\u2026",
    "enc.rewrapping": "Riavvolgimento sotto la nuova passphrase\u2026",
    "enc.exists":
      "Questo account ha gi\u00e0 un record di chiave ; sbloccalo con la sua passphrase.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "sblocca la crittografia per aprire questo file",
    "enc.err.download": "sblocca la crittografia per scaricare questo file",
    "enc.err.preview": "sblocca la crittografia per vedere questo file in anteprima",
    "enc.err.save": "sblocca la crittografia per salvare questo file",
    "enc.err.unkeyed": "questo file non ha una chiave memorizzata con cui aprirlo",
    "enc.err.unwrapped":
      "impossibile svolgere questa chiave - passphrase errata, o i dati sono stati alterati",
    "enc.err.notFolder": "la destinazione non \u00e8 una cartella",
    "enc.err.uploadCancelled": "upload cifrato annullato",
    "enc.err.worker": "errore del worker di crittografia",
    "enc.err.workerStopped": "worker di crittografia fermato",
    "settings.autoUnlockTitle": "Sblocco automatico",
    "settings.autoUnlockLabel": "Sblocca questo account automaticamente dopo l'accesso",
    "settings.autoUnlockHint":
      "Su un dispositivo che ha gi\u00e0 sbloccato una volta, fxcloud si apre " +
      "senza la passphrase - dopo un ricaricamento, e anche dopo un accesso " +
      "con passkey. La password di archiviazione stessa non viene mai " +
      "memorizzata ; disattivarla elimina lo sblocco. Un nuovo dispositivo " +
      "chiede una sola volta.",
    "recovery.title": "Chiave di recupero",
    "recovery.hint": "Rivedi la chiave o emettine una nuova - entrambe richiedono la tua passphrase di archiviazione.",
    "recovery.passLabel": "Passphrase di archiviazione",
    "recovery.show": "Mostra chiave di recupero",
    "recovery.regen": "Emettine una nuova",
    "recovery.download": "Scarica",
    "recovery.confirm": "Invalidare la vecchia chiave di recupero e emetterne una nuova? La vecchia chiave non aprir\u00e0 pi\u00f9 questo account.",
    "recovery.wrongPass": "Passphrase errata - la chiave non \u00e8 stata aperta.",
    "recovery.absent": "Nessuna chiave di recupero memorizzata per questo account - emettine una qui.",
    "recovery.none": "La crittografia non \u00e8 configurata per questo account.",
    "recovery.shown": "Mostrata. Salvala offline, non nella cartella cloud.",
    "recovery.rotated": "Nuova chiave di recupero emessa - la vecchia \u00e8 morta. Scaricala ora e conservalo in modo sicuro.",

    "enc.migrate.title": "Cifra i file esistenti",
    "enc.migrate.settingsHint": "Percorre l'albero e cifra ogni file in chiaro qui nel browser ; la cronologia delle versioni di ogni file la segue. Ferma e continua quando vuoi.",
    "enc.migrate.all": "Tutto l'albero",
    "enc.migrate.folder": "Cartella {name}",
    "enc.migrate.idle": "Pronto.",
    "enc.migrate.running": "Crittografia ...",
    "enc.migrate.cancelled": "Annullato - ci\u00f2 che \u00e8 stato cifrato resta cifrato.",
    "enc.migrate.done": "{enc} cifrati, {already} gi\u00e0, {failed} non riusciti",
    "enc.migrate.failed": "Non riusciti : {names}",
    "enc.migrate.continue": "Continua dopo aver liberato spazio",
    "enc.migrate.cancel": "Annulla",
    "enc.migrate.menu": "Cifra la cartella ora\u2026",
    "enc.rekey.title": "Rigenera chiavi cartella",
    "enc.rekey.menu": "Rigenera chiavi cartella\u2026",
    "enc.rekey.running": "Rigenerazione chiavi ...",
    "enc.rekey.done": "{folders} cartelle rigenerate, {grantees} buste rinviate, {failed} non riusciti",
    "enc.rekey.nothing": "Niente da fare - nessuna cartella cifrata qui sotto.",
    "enc.rekey.afterRevoke": "Rigenerare ora le chiavi della cartella? Protegge tutto ci\u00f2 che vi verr\u00e0 scritto da ora.",
    "enc.rotate.title": "Ruota chiave",
    "enc.rotate.menu": "Ruota chiave del file\u2026",
    "enc.rotate.confirm": "Ruotare la chiave di {name}? Il contenuto viene ricifrato e la cronologia delle versioni viene scartata - era scritta sotto la vecchia chiave.",
    "enc.rotate.running": "Ricrittografia ...",
    "enc.rotate.done": "{rotated} file ricifrati, {grantees} buste rinviate, {failed} non riusciti",
    "names.menu": "Cifra i nomi : {state}",
    "names.title": "Cifra i nomi",
    "names.enc": "Crittografia dei nomi ...",
    "names.dec": "Decrittografia dei nomi ...",
    "names.done": "{rows} nomi elaborati, {failed} non riusciti",
    "share.namesNoKey": "Questo file non ha ancora una chiave - da una cartella con nomi cifrati solo file cifrati possono essere condivisi. Salvalo (cifrato) prima, poi condividi.",
    "zone.menu": "Zona di crittografia : {state}",
    "zone.on": "attiva",
    "zone.off": "disattiva",
    "zone.needUnlock": "Questa cartella \u00e8 una zona di crittografia - sblocca la crittografia per scrivere qui.",

    // login / register page
    "login.title": "Accesso \u00b7 fxcloud",
    "login.tagline": "I tuoi file, sincronizzati e in un unico posto.",
    "login.tab.signin": "Accedi",
    "login.tab.passkey": "Passkey",
    "login.tab.register": "Crea account",
    "login.username": "Nome utente",
    "login.display": "Nome visualizzato",
    "login.password": "Password",
    "login.wait": "Attendi\u2026",
    "login.waiting": "In attesa del tuo dispositivo...",
    "login.passkeyHint":
      "Accedi con la passkey registrata per questo account - il dispositivo " +
      "chiede un PIN o la biometria invece di una password.",
    "login.passkeyBtn": "Accedi con passkey",
    "login.err.generic": "Qualcosa \u00e8 andato storto.",
    "login.err.invalid": "Nome utente o password non validi.",
    "login.err.inactive":
      "Account creato. Deve essere attivato prima di poter accedere \u2013 " +
      "contatta l'amministratore.",
    "login.err.network": "Errore di rete. Il server \u00e8 in esecuzione?",
    "login.err.https":
      "Questo browser non pu\u00f2 usare le passkey qui - apri il sito in HTTPS (o su localhost).",
    "login.err.needUser": "Inserisci il tuo nome utente.",
    "login.err.startFail": "Impossibile avviare l'accesso con passkey.",
    "login.err.noPasskeyUsed":
      "Nessuna passkey \u00e8 stata usata - l'invito \u00e8 stato annullato, \u00e8 scaduto, o questo account non ne ha su questo dispositivo.",
    "login.err.passkeyFail": "Accesso con passkey non riuscito : {msg}",
    "login.err.noPasskey": "Nessuna passkey \u00e8 stata usata.",
    "login.err.finishFail": "Accesso con passkey non riuscito.",
    "login.err.unknown": "Utente sconosciuto o nessuna passkey corrispondente.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "Non trovato.",
    "err.unauthorized": "Accesso richiesto.",
    "err.forbidden": "Non permesso.",
    "err.inactive_account": "Questo account non \u00e8 ancora attivo.",
    "err.rate_limited": "Troppi tentativi - riprova tra {seconds} secondi.",
    "err.quota_exceeded": "Quota superata : {used} su {quota} usati.",
    "err.bad_request": "Richiesta non valida.",
    "err.conflict": "Esiste gi\u00e0 o modifica concorrente.",
    "err.internal": "Errore interno del server.",
    "err.request_failed": "La richiesta \u00e8 fallita ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "lettura",
    "perm.update": "modifica",
    "perm.create": "creazione",
    "perm.delete": "eliminazione",
    "perm.share": "condivisione",

    // public links (concepts/public_links.md)
    "share.public.title": "Link pubblico",
    "share.public.sub": "Chiunque abbia il link pu\u00f2 aprirlo - nessun account necessario.",
    "share.public.presetRead": "Lettura - visualizza e scarica",
    "share.public.presetAdd": "Aggiunta - solo caricamento",
    "share.public.presetFull": "Completo - carica, scarica ed elimina",
    "share.public.expiry": "Scadenza",
    "share.public.rolling30": "30 giorni dopo l'ultimo uso",
    "share.public.rolling90": "90 giorni dopo l'ultimo uso",
    "share.public.fixed30": "30 giorni dalla creazione",
    "share.public.fixed90": "90 giorni dalla creazione",
    "share.public.never": "Mai",
    "share.public.label": "Etichetta (facoltativo)",
    "share.public.create": "Crea link",
    "share.public.copy": "Copia link",
    "share.public.copied": "Copiato",
    "share.public.once": "Copianlo ora - questo link viene mostrato solo una volta.",
    "share.public.none": "Nessun link pubblico per questo elemento ancora.",
    "share.public.revoke": "Revoca",
    "share.public.downloads": "{n} download",
    "share.public.used": "Ultimo uso {when}",
    "share.public.usedNever": "Mai usato",
    "share.public.expires": "Scade {when}",
    "share.public.encrypted": "Gli elementi cifrati non possono ancora fare da link pubblico.",
    "share.public.linkLabel": "Indirizzo del link pubblico",

    // public-link visitor page
    "visitor.loading": "Caricamento...",
    "visitor.notFound": "Questo link non \u00e8 valido o \u00e8 stato revocato.",
    "visitor.passwordHint": "Questo link \u00e8 protetto da password.",
    "visitor.unlock": "Sblocca",
    "visitor.wrongPassword": "Password errata.",
    "share.public.password": "Password (facoltativa)",
    "share.public.locked": "protetto da password",
    "visitor.expired": "Questo link \u00e8 scaduto.",
    "visitor.upload": "Carica",
    "visitor.download": "Scarica",
    "visitor.delete": "Elimina",
    "visitor.empty": "Questa cartella \u00e8 vuota.",
    "visitor.up": "Su",
    "visitor.root": "Condiviso",
    "visitor.uploaded": "{name} caricato.",
    "visitor.deleteConfirm": "Spostare \"{name}\" nel cestino del proprietario?",
  };

  var ES = {
    // topbar
    "nav.settings": "Ajustes",
    "nav.admin": "Administraci\u00f3n de usuarios",
    "decrypt.menu": "Descifrar",
    "decrypt.confirm": "Las versiones se descartan al descifrar - igual que al cifrar. Continuar?",
    "nav.help": "Ayuda",
    "nav.signout": "Cerrar sesi\u00f3n",
    "storage.title": "espacio usado de la cuota",
    "storage.of": "{used} de {quota}",
    "lang.aria": "Idioma",

    // toolbar
    "files.new": "Archivo nuevo",
    "files.newFolder": "Carpeta nueva",
    "files.upload": "Subir archivo",
    "files.uploadFolder": "Subir carpeta",
    "files.trash": "Papelera",
    "files.emptyTrash": "Vaciar papelera",
    "files.showHidden": "Mostrar ocultos",
    "files.showHiddenHint":
      "Mostrar archivos y carpetas cuyo nombre empieza por un punto",
    "files.selectAll": "Seleccionar todos los elementos de esta carpeta",
    "files.loading": "Cargando\u2026",
    "crumb.home": "Inicio",
    "view.grid": "Cuadr\u00edcula",
    "view.list": "Lista",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Cronolog\u00eda",
    "files.view": "Vista",
    "search.placeholder": "Buscar",
    "search.empty": "Sin resultados",
    "search.regex": "Regex",
    "search.indexPartial": "El \u00edndice est\u00e1 incompleto - demasiado texto para indexar.",
    "search.lockedHint": "Desbloquea para buscar en el contenido cifrado.",
    "search.indexFailed": "No se pudo crear el \u00edndice - el texto sin cifrar se busca igual.",
    "search.inName": "Nombre de archivo",
    "search.inText": "Contenido",
    "search.truncated": "Solo una parte de los resultados cabe - afina la b\u00fasqueda.",
    "search.failed": "La b\u00fasqueda fall\u00f3 - int\u00e9ntalo de nuevo.",
    "timeline.newest": "Los m\u00e1s recientes primero",
    "timeline.oldest": "Los m\u00e1s antiguos primero",
    "drop.a": "Arrastra aqu\u00ed archivos",
    "drop.b": "o carpetas enteras",
    "drop.c": "para subirlos, o usa los botones de arriba.",

    // table headers
    "table.name": "Nombre",
    "table.size": "Tama\u00f1o",
    "table.modified": "Modificado",

    // bulk action bar
    "bulk.one": "1 elemento seleccionado",
    "bulk.n": "{n} elementos seleccionados",
    "bulk.download": "Descargar",
    "bulk.move": "Mover a\u2026",
    "bulk.copy": "Copiar a\u2026",
    "bulk.share": "Compartir",
    "bulk.delete": "Eliminar",
    "bulk.restore": "\u267b Restaurar",
    "bulk.purge": "Eliminar definitivamente",
    "bulk.clear": "Quitar selecci\u00f3n",

    // shared verbs (row menu and dialogs)
    "act.open": "Abrir",
    "act.edit": "Editar",
    "act.preview": "Vista previa",
    "act.rename": "Renombrar",
    "act.close": "Cerrar",
    // office editor overlay (concepts/office.md)
    "office.open": "Abrir en el editor Office",
    "office.close": "Cerrar editor",
    "office.failed": "No se pudo abrir el editor Office",
    "act.cancel": "Cancelar",
    "act.save": "Guardar",
    "act.discard": "Descartar",
    "act.remove": "Quitar",
    "act.restore": "Restaurar",
    "act.items": "{n} elementos",
    "act.itemsP": "{n} elemento(s)",

    // rows
    "row.select": "Seleccionar",
    "row.actions": "Acciones",
    "row.folder": "Carpeta",
    "row.damaged": "Contenido da\u00f1ado (suma de verificaci\u00f3n incorrecta)",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "Email (opcional, para recuperar la contrase\u00f1a)",
    "settings.emailTitle": "Email (recuperaci\u00f3n de la contrase\u00f1a)",
    "settings.emailHint":
      "Una direcci\u00f3n confirmada puede recuperar una contrase\u00f1a olvidada; una sin confirmar no recupera nada.",
    "settings.emailLabel": "Direcci\u00f3n",
    "settings.emailStatus": "Estado",
    "settings.emailPassword": "Contrase\u00f1a actual",
    "settings.emailResend": "Reenviar el correo de confirmaci\u00f3n",
    "settings.emailNone": "ninguna",
    "settings.emailVerified": "confirmada",
    "settings.emailPending": "sin confirmar - abre el enlace del correo",
    "settings.emailSaved": "Un correo de confirmaci\u00f3n va en camino.",
    "settings.emailFailed": "No se pudo guardar - revisa la direcci\u00f3n y la contrase\u00f1a.",
    "nudge.email":
      "A\u00f1ade un email de recuperaci\u00f3n en Ajustes - sin \u00e9l, solo un administrador puede restablecer una contrase\u00f1a olvidada.",
    "nudge.dismiss": "M\u00e1s tarde",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "Comentarios",
    "feedback.title": "Enviar comentarios",
    "feedback.hint": "\u00bfQu\u00e9 funciona, qu\u00e9 no? Una l\u00ednea basta. El mensaje va al admin de la instancia.",
    "feedback.tried": "\u00bfQu\u00e9 has probado?",
    "feedback.tryVideos": "V\u00eddeos (tambi\u00e9n los grandes)",
    "feedback.tryShare": "Compartir a fxcloud desde otras apps",
    "feedback.tryReset": "El restablecimiento de la contrase\u00f1a",
    "feedback.tryOffice": "Documentos de Office",
    "feedback.note": "Tu mensaje",
    "feedback.send": "Enviar",
    "feedback.sent": "Gracias - el mensaje va en camino.",
    "feedback.failed": "No se pudo enviar - reintenta en un minuto.",
    "preview.codec": "El c\u00f3dec de este v\u00eddeo no se puede decodificar en este navegador - la app lo reproduce.",
    // the password reset (the mailed link's page)
    "login.forgot": "\u00bfHas olvidado la contrase\u00f1a?",
    "reset.title": "Restablecer la contrase\u00f1a - fxcloud",
    "reset.tagline": "Define una contrase\u00f1a nueva para tu cuenta.",
    "reset.user": "Nombre de usuario",
    "reset.send": "Enviar el enlace",
    "reset.sent": "Si la cuenta existe con una direcci\u00f3n confirmada, el enlace va en camino.",
    "reset.new": "Contrase\u00f1a nueva",
    "reset.repeat": "Repite la contrase\u00f1a",
    "reset.recovery": "Clave de recuperaci\u00f3n (opcional)",
    "reset.e2e":
      "Los archivos cifrados est\u00e1n bloqueados con la CONTRASE\u00d1A ANTIGUA: solo la clave de recuperaci\u00f3n los abre tras el restablecimiento. Sin ella quedan bloqueados.",
    "reset.save": "Guardar la contrase\u00f1a nueva",
    "reset.check": "Revisa la contrase\u00f1a: m\u00ednimo 8 caracteres y ambos campos iguales.",
    "reset.rcvBad": "Esa clave de recuperaci\u00f3n no abre esta cuenta.",
    "reset.failed": "El enlace no es v\u00e1lido o ha caducado - pide uno nuevo.",
    "reset.doneKeys": "Contrase\u00f1a cambiada y tus archivos son legibles. Inicia sesi\u00f3n.",
    "reset.doneLocked": "Contrase\u00f1a cambiada. Los archivos cifrados siguen bloqueados hasta la clave de recuperaci\u00f3n (Ajustes).",
    "reset.back": "Volver al inicio de sesi\u00f3n",
    "row.purgeOn": "Eliminaci\u00f3n autom\u00e1tica el {date}",
    "row.encTitle":
      "cifrado en el navegador - el servidor solo almacena texto cifrado",

    // empty states
    "empty.hidden1": "Aqu\u00ed solo hay archivos ocultos.",
    "empty.hidden2":
      "Activa <b>Mostrar ocultos</b> en la barra de herramientas para verlos.",
    "empty.trash": "La papelera est\u00e1 vac\u00eda.",
    "empty.folder1": "Esta carpeta est\u00e1 vac\u00eda.",
    "empty.folder2":
      "Sube un archivo o crea una carpeta para empezar.",

    // share dialog
    "share.title1": "Compartir \"{name}\"",
    "share.titleN": "Compartir {n} elementos",
    "share.userAria": "Usuario con quien compartir",
    "share.perm.read": "Lectura",
    "share.perm.write": "Escritura",
    "share.perm.create": "Creaci\u00f3n",
    "share.perm.delete": "Eliminaci\u00f3n",
    "share.perm.share": "Compartici\u00f3n",
    "share.add": "Compartir",
    "share.cannotLoad": "No se pueden cargar los usuarios",
    "share.everySelected":
      "Cada elemento seleccionado recibe el mismo compartir y los mismos permisos.",
    "share.none": "Todav\u00eda sin compartir con nadie.",
    "share.noUsers": "Todav\u00eda sin otros usuarios",
    "share.inactive": " \u2014 inactivo",
    "share.fp": "Huella de la clave de {user} : ",
    "share.noEnc":
      "{user} no tiene cifrado configurado - los elementos cifrados siguen ilegibles para \u00e9l.",
    "share.changedShort": "clave cambiada: {new} (era {old})",
    "share.confirmChanged":
      "\u00a1La huella de la clave de {user} HA CAMBIADO!\n\n" +
      "Antes:    {before}\nAhora:    {now}\n\n" +
      "Un cambio es normal tras una recuperaci\u00f3n o un dispositivo nuevo - " +
      "as\u00ed es tambi\u00e9n como un servidor intermediario entregar\u00eda a otra " +
      "persona su propia clave. Compara la nueva huella con ella por otro " +
      "canal antes de compartir algo cifrado. \u00bfContinuar?",
    "share.confirmNew":
      "Huella de la clave de {user} :\n\n    {fp}\n\n" +
      "Comp\u00e1rala con lo que ve en su propio fxcloud (badge, luego " +
      "\"Mostrar info de clave\") si quieres estar seguro de que nadie " +
      "est\u00e1 en medio. A partir de ahora se recuerda, cualquier cambio " +
      "posterior se se\u00f1alar\u00e1. \u00bfContinuar?",
    "share.noKeyConfirm":
      "{user} no tiene cifrado configurado, los elementos cifrados " +
      "no se pueden abrir desde su lado.\n\n\u00bfCompartir de todos modos?",
    "share.cancelled":
      "Se cancel\u00f3 el compartir: con claves bloqueadas ning\u00fan sobre se puede sellar.",
    "share.result": "{n} elemento(s) de {m} compartidos con {user}.",
    "share.nothing": "No se comparti\u00f3 nada.",

    // version history dialog
    "versions.history": "Historial de versiones",
    "versions.title1": "Historial de versiones de \"{name}\"",
    "versions.empty": "A\u00fan sin versiones anteriores.",
    "versions.current": "Actual",
    "versions.restoreConfirm":
      "\u00bfRestaurar esta versi\u00f3n? El contenido actual pasa a ser la versi\u00f3n m\u00e1s reciente.",
    "versions.deleteConfirm": "\u00bfEliminar esta versi\u00f3n y sus bytes?",

    // move / copy dialog
    "transfer.moveTitle": "Mover {what} a\u2026",
    "transfer.copyTitle": "Copiar {what} a\u2026",
    "transfer.moveHere": "Mover aqu\u00ed",
    "transfer.copyHere": "Copiar aqu\u00ed",
    "transfer.noSub": "Sin subcarpetas aqu\u00ed.",
    "transfer.noKeyMove":
      "No se puede mover un elemento cifrado mientras esta pesta\u00f1a no tiene claves.",
    "transfer.ownerMoveOnly":
      "Un elemento cifrado solo lo puede mover su propietario: su registro de clave debe reasociarse al destino.",
    "transfer.noneMove":
      "Ninguno de los elementos seleccionados se puede mover.",
    "transfer.noneCopy":
      "Ninguno de los elementos seleccionados se puede copiar.",
    "transfer.copyBlocked":
      "No se puede copiar {what}.\n\n" +
      "Una copia recibe un id de fila nuevo, y el reenvoltorio de un " +
      "registro de clave para una fila nueva a\u00fan no est\u00e1 conectado a la " +
      "copia. Mu\u00e9velo, o desc\u00e1rguelo y s\u00fabelo de nuevo.",
    "transfer.rollback":
      "No se pudo mover \"{name}\" ({msg}), y su registro de clave " +
      "tampoco se pudo devolver.\n\n" +
      "Su registro ahora nombra la carpeta de destino - mu\u00e9velo all\u00ed " +
      "cuando el movimiento est\u00e9 permitido, y se abrir\u00e1 de nuevo.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "Nombre de la carpeta nueva:",
    "prompt.newFile": "Nombre del archivo nuevo:",
    "prompt.rename": "Renombrar a:",
    "file.textOnly":
      "Aqu\u00ed solo se pueden crear archivos de texto (.txt, .md, .csv, c\u00f3digo, ...).\n" +
      "Sube en su lugar otros tipos de archivo.",
    "file.encFail":
      "El archivo nuevo no se pudo cifrar, as\u00ed que se elimin\u00f3 : {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "\u00bfEliminar definitivamente este elemento? Esto no se puede deshacer.",
    "confirm.purgeN":
      "\u00bfEliminar definitivamente {n} elemento(s)? Esto no se puede deshacer.",
    "confirm.emptyTrash":
      "\u00bfVaciar la papelera? Cada elemento que contiene se elimina definitivamente.",
    "confirm.moveFolder":
      "\u00bfMover la carpeta \"{name}\" y todo su contenido a la papelera?",
    "confirm.moveFile": "\u00bfMover el archivo \"{name}\" a la papelera?",
    "confirm.bulkDelete":
      "\u00bfMover {n} elemento(s) de {m} seleccionados a la papelera?",
    "batch.files": "{k} archivo(s) \u00b7 {size}",
    "batch.folders": "{k} carpeta(s) \u00b7 con todo su contenido",
    "batch.skipped":
      "{missing} elemento(s) de {total} seleccionados omitidos \u2014 permiso faltante.",
    "batch.failed": "{failed} elemento(s) de {n} fallaron:",

    // upload, preview, editor
    "upload.at": "Subiendo {i}/{n} \u2014 {path}",
    "upload.encrypted": " (cifrado)",
    "upload.failed": "{n} elemento(s) de {m} no se pudieron subir:",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy":
      "La vista previa fall\u00f3 : {why} - usa la descarga en su lugar.",
    "preview.failed":
      "La vista previa fall\u00f3 - el archivo puede no estar disponible. Usa la descarga en su lugar.",
    "preview.decrypting": "Descifrando vista previa...",
    "preview.encHint":
      "este archivo est\u00e1 cifrado - activa el cifrado desde el badge para verlo en vista previa",
    "preview.encEditHint":
      "este archivo est\u00e1 cifrado - activa el cifrado desde el badge para editarlo",
    "preview.newTab": "Abrir en pesta\u00f1a nueva",
    "preview.pdfNoEmbed": "Este navegador no puede mostrar PDF dentro de la p\u00e1gina - \u00e1brelo en una pesta\u00f1a nueva.",
    "preview.prev": "Anterior",
    "preview.next": "Siguiente",
    "editor.loading": "cargando...",
    "editor.saving": "guardando...",
    "editor.saved": "guardado",
    "editor.loadFailed": "error al cargar : {msg}",
    "editor.saveFailed": "error al guardar : {msg}",
    "editor.unsaved": "* sin guardar",
    "editor.unsaved.title": "Cambios sin guardar",
    "editor.unsaved.body": "\"{name}\" tiene cambios sin guardar.",
    "editor.meta": "{lines} l\u00edneas, {chars} caracteres",
    "editor.markdown": "Markdown",

    // folder README banner and the About dialog
    "readme.more": "Mostrar m\u00e1s",
    "readme.less": "Mostrar menos",
    "nav.about": "Acerca de",
    "about.title": "Acerca de fxcloud",
    "about.tagline": "Una nube personal en un solo binario.",
    "about.guide": "Gu\u00eda del usuario",

    // settings dialog
    "settings.title": "Ajustes",
    "settings.account": "Cuenta",
    "settings.appearance": "Apariencia",
    "settings.username": "Nombre de usuario",
    "settings.since": "Miembro desde",
    "settings.storage": "Almacenamiento",
    "settings.displayName": "Nombre visible",
    "settings.theme": "Tema",
    "settings.light": "Claro",
    "settings.dark": "Oscuro",
    "settings.password": "Contrase\u00f1a",
    "settings.passCurrent": "Contrase\u00f1a actual",
    "settings.passNew": "Contrase\u00f1a nueva (m\u00ednimo 8 caracteres)",
    "settings.passChange": "Cambiar contrase\u00f1a",
    "settings.passkeys": "Passkeys",
    "settings.passkeysHint":
      "Una passkey te entra con un PIN o la biom\u00e9trica en lugar de una " +
      "contrase\u00f1a. La clave privada se queda en tu dispositivo; el servidor " +
      "solo almacena la clave p\u00fablica, as\u00ed que un dispositivo perdido se " +
      "puede quitar aqu\u00ed.",
    "settings.addPasskey": "A\u00f1adir passkey",
    "settings.sessions": "Sesiones",
    "settings.sessionsHint":
      "Cada inicio de sesi\u00f3n es su propia sesi\u00f3n, mostrada con el " +
      "dispositivo desde el que se hizo. Termina las que no reconozcas - " +
      "ese dispositivo se desconecta al momento.",
    "settings.sessionCurrent": "{device} (este dispositivo)",
    "settings.sessionUnknown": "dispositivo desconocido",
    "settings.sessionCreated": "conectado el {date}",
    "settings.sessionLastUsed": "\u00faltimo uso {date}",
    "settings.sessionExpires": "caduca el {date}",
    "settings.sessionEndConfirm":
      "\u00bfTerminar esta sesi\u00f3n? {device} se desconectar\u00e1 al momento.",
    "settings.sessionRevokeOthersConfirm":
      "\u00bfDesconectarte en todas partes m\u00e1s? Cada otro dispositivo tendr\u00e1 que volver a entrar.",
    "settings.sessionEnded": "Sesiones desconectadas : {n}.",
    "settings.sessionsRevokeOthers": "Desconectarte en todas partes m\u00e1s",
    "settings.lang": "Idioma",
    "settings.langHint":
      "Se aplica al instante y se recuerda en este navegador.",
    "settings.nameEmpty": "El nombre visible no puede estar vac\u00edo.",
    "settings.nameSaved": "Nombre visible guardado.",
    "settings.themeSaved": "Tema guardado.",
    "settings.passShort":
      "La contrase\u00f1a nueva debe tener al menos 8 caracteres.",
    "settings.passChanged":
      "Contrase\u00f1a cambiada. Las otras sesiones de esta cuenta se desconectaron.",
    "settings.versioning": "Historial de versiones",
    "settings.versioningHint":
      "Cu\u00e1ntas versiones conservar por archivo. 0 desactiva el l\u00edmite respectivo.",
    "settings.keepN": "Versiones por archivo",
    "settings.keepDays": "Conservar durante d\u00edas",
    "settings.versioningSaved": "Ajustes del historial guardados.",

    // passkeys
    "passkey.added": "a\u00f1adida el {date}",
    "passkey.lastUsed": "\u00faltimo uso {date}",
    "passkey.empty": "A\u00fan sin passkeys registradas.",
    "passkey.nameEmpty": "El nombre de la passkey no puede estar vac\u00edo.",
    "passkey.renamed": "Passkey renombrada.",
    "passkey.removed": "Passkey eliminada.",
    "passkey.cancelled": "Se cancel\u00f3 la creaci\u00f3n de la passkey.",
    "passkey.addedStatus": "Passkey a\u00f1adida.",
    "passkey.https":
      "Las passkeys necesitan HTTPS (o localhost) - este navegador las bloquea aqu\u00ed.",
    "passkey.namePrompt":
      "Nombre para la passkey nueva (por ejemplo : \"tel\u00e9fono\", \"llave de seguridad\") :",
    "passkey.renamePrompt": "Nombre nuevo para esta passkey:",
    "passkey.deviceRefused":
      "Se cancel\u00f3 o el dispositivo rechaz\u00f3 la creaci\u00f3n de la passkey.",
    "passkey.removeConfirm":
      "\u00bfQuitar la passkey \"{label}\"? Este dispositivo ya no podr\u00e1 entrar con ella.",

    // admin table + reset dialog
    "admin.title": "Administraci\u00f3n de usuarios",
    "admin.user": "Usuario",
    "admin.email": "Email",
    "admin.verified": "confirmada",
    "admin.unverified": "sin confirmar",
    "admin.status": "Estado",
    "admin.role": "Rol",
    "admin.quota": "Cuota",
    "admin.active": "Activo",
    "admin.inactive": "Inactivo",
    "admin.pendingCount": "{n} inactivo(s)",
    "admin.admin": "Admin",
    "admin.member": "Miembro",
    "admin.quotaMiB": "Cuota en MiB",
    "admin.used": "{size} usados",
    "admin.deactivate": "Desactivar",
    "admin.activate": "Activar",
    "admin.revoke": "Revocar rol de admin",
    "admin.make": "Nombrar admin",
    "admin.resetPw": "Restablecer contrase\u00f1a",
    "admin.deleteUser": "Eliminar cuenta definitivamente",
    "admin.deleteUserConfirm":
      "Esta cuenta y todos sus datos (archivos, claves, sesiones, compartir) se eliminar\u00e1n de forma irreversible. \u00bfContinuar?",
    "admin.quotaBad":
      "La cuota debe ser un n\u00famero no negativo de MiB.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "Carpetas de grupo",
    "admin.tabUsers": "Usuarios",
    "group.empty": "A\u00fan sin carpetas de grupo.",
    "group.newName": "Nombre del grupo nuevo",
    "group.newQuota": "Cuota en MiB",
    "group.create": "Crear grupo",
    "group.created": "El grupo \"{name}\" est\u00e1 listo.",
    "group.delete": "Eliminar grupo",
    "group.deleteConfirm":
      "\u00bfEliminar el grupo \"{name}\"? Primero debe estar vac\u00edo : sin miembros, sin carpetas.",
    "group.rename": "Renombrar grupo",
    "group.members": "Miembros",
    "group.addMember": "A\u00f1adir miembro",
    "group.addUsername": "Nombre de usuario",
    "group.pickUser": "Elegir un usuario",
    "group.makeManager": "Nombrar responsable",
    "group.makeMember": "Nombrar miembro",
    "group.manager": "Responsable",
    "group.member": "Miembro",
    "group.newFolder": "Carpeta de grupo nueva",
    "group.pick": "Grupo",
    "group.folderName": "Nombre de la carpeta",
    "group.bootstrap": "Crear carpeta",
    "group.noGroups": "Todav\u00eda no perteneces a una carpeta de grupo.",
    "group.badge": "Carpeta de grupo",
    "group.distribute": "Distribuir claves de carpeta",
    "group.distributeFolder": "Carpeta : {name}",
    "group.allSet": "Cada miembro tiene una clave para esta carpeta.",
    "group.wrap": "Envolver y enviar",
    "group.noPublicKey":
      "A\u00fan sin clave p\u00fablica - este miembro debe primero configurar el cifrado de archivos.",
    "group.plainFolder":
      "Esta carpeta a\u00fan no contiene contenido cifrado - \u00e1brela y guarda primero un archivo cifrado.",
    "group.needUnlock":
      "Desbloquea el cifrado de archivos para envolver las claves de la carpeta a los miembros.",
    "reset.title": "Contrase\u00f1a temporal",
    "reset.user": "Para {user} :",
    "reset.hint":
      "Da esta contrase\u00f1a al usuario. Solo funciona para el pr\u00f3ximo inicio de sesi\u00f3n -- " +
      "el usuario deber\u00eda cambiarla en Ajustes enseguida.",
    "reset.copy": "Copiar",
    "reset.done": "Hecho",

    // encryption panes (static HTML)
    "enc.setup.title": "Activar el cifrado de archivos",
    "enc.setup.lead1": "Los archivos que subes se cifran",
    "enc.setup.lead2": "en este navegador",
    "enc.setup.lead3":
      "antes de salir de tu dispositivo. El servidor recibe texto cifrado, una clave envuelta " +
      "y ning\u00fan contenido legible - a\u00fan puede ver nombres de archivos, tama\u00f1os " +
      "y compartir, porque eso es lo que necesita un servicio de almacenamiento.",
    "enc.setup.useLogin": "Usar mi contrase\u00f1a de acceso de fxcloud",
    "enc.setup.usePass": "Elegir una frase de paso separada",
    "enc.setup.passLabel": "Tu contrase\u00f1a de acceso de fxcloud",
    "enc.passphrase": "Frase de paso de almacenamiento",
    "enc.repeatPass": "Repetir la frase de paso",
    "enc.setup.go": "Continuar",
    "enc.setup.hintLogin":
      "El acceso ya hace gastar al servidor un hash Argon2id de 64 MiB, " +
      "as\u00ed que una sola contrase\u00f1a fuerte puede cubrir ambas. Este navegador " +
      "puede rellenarla con la contrase\u00f1a con la que entraste, y se verifica " +
      "contra tu cuenta antes de crear ninguna clave.",
    "enc.setup.hintSep":
      "Una frase de paso separada nunca se env\u00eda a ninguna parte ; solo " +
      "corre aqu\u00ed la derivaci\u00f3n Argon2id de 64 MiB. Es un secreto m\u00e1s que " +
      "guardar : sin ella tus archivos no se podr\u00e1n abrir de nuevo.",
    "enc.saved.title": "Guarda tu clave de recuperaci\u00f3n",
    "enc.saved.lead":
      "Es la \u00fanica manera de volver a tus archivos cifrados si se olvida " +
      "la frase de paso. Puedes volver a mostrarla desde los ajustes " +
      "siempre que conozcas esa frase de paso - y emitir una nueva all\u00ed.",
    "enc.saved.dl": "Descargar clave de recuperaci\u00f3n",
    "enc.saved.ack":
      "He guardado esta clave de recuperaci\u00f3n en un lugar seguro y sin conexi\u00f3n.",
    "enc.saved.hint":
      "Cualquiera que tenga este archivo puede descifrar tus archivos. " +
      "Perderlo junto con la frase de paso significa que nadie - ni " +
      "siquiera nosotros - podr\u00e1 leerlos de nuevo.",
    "enc.saved.go": "Activar cifrado",
    "enc.unlock.title": "Esta pesta\u00f1a no est\u00e1 cifrada",
    "enc.unlock.lead":
      "Escribe tu frase de paso de almacenamiento para activar aqu\u00ed el " +
      "cifrado : los archivos nuevos y las subidas se cifrar\u00e1n entonces " +
      "en este navegador, y los archivos cifrados de esta cuenta se " +
      "abrir\u00e1n. Las claves solo viven en la memoria de esta pesta\u00f1a - " +
      "una recarga te devuelve a Sin cifrar.",
    "enc.unlock.recover": "Usar clave de recuperaci\u00f3n",
    "enc.unlock.go": "Desbloquear",
    "enc.recover.title": "Recuperar con tu clave de recuperaci\u00f3n",
    "enc.recover.lead":
      "Pega los 64 d\u00edgitos hexad\u00e9cimales, luego elige una nueva frase de " +
      "paso de almacenamiento. Todos los archivos cifrados existentes " +
      "siguen funcionando : solo cambia el envoltorio exterior.",
    "enc.recover.keyLabel": "Clave de recuperaci\u00f3n",
    "enc.recover.passLabel": "Nueva frase de paso de almacenamiento",
    "enc.recover.back": "Atr\u00e1s",
    "enc.recover.go": "Recuperar",
    "enc.info.title": "El cifrado est\u00e1 activado",
    "enc.info.lead":
      "Las subidas se cifran en este navegador. Compara la huella de " +
      "abajo con la que muestra la otra persona antes de confiar en un " +
      "intercambio de clases (DECISI\u00d3N 6).",
    "enc.info.fpLabel": "Huella de la clave",
    "enc.info.lock": "Desactivar en esta pesta\u00f1a",

    // fxenc runtime strings
    "enc.badge.setup": "Cifrar subidas",
    "enc.badge.locked": "\uD83D\uDD13 Sin cifrar",
    "enc.badge.unlocked": "\uD83D\uDD12 Cifrado",
    "enc.badge.unlocking": "Desbloqueando\u2026",
    "enc.title.setup":
      "El cifrado del lado cliente a\u00fan no est\u00e1 configurado. Los archivos " +
      "que subes quedan as\u00ed hasta que lo actives. Haz clic para configurarlo.",
    "enc.title.locked":
      "Los archivos nuevos y las subidas de esta pesta\u00f1a se guardan as\u00ed. " +
      "Haz clic para activar aqu\u00ed el cifrado - tambi\u00e9n abrir\u00e1 los archivos " +
      "cifrados de esta cuenta.",
    "enc.title.unlocked":
      "Las subidas se cifran en este navegador antes de salir del " +
      "dispositivo. Haz clic para desactivarlas en esta pesta\u00f1a o para ver " +
      "la huella de la clave de esta cuenta.",
    "enc.unsupported":
      "Este navegador no tiene WebCrypto, las subidas cifradas no est\u00e1n " +
      "disponibles. Se requieren HTTPS (o localhost) y un navegador actual.",
    "enc.checkLoginFail":
      "No se pudo verificar la contrase\u00f1a de acceso ({status})",
    "enc.enterLogin": "Escribe tu contrase\u00f1a de acceso de fxcloud.",
    "enc.choosePass": "Elige una frase de paso de almacenamiento.",
    "enc.mismatch": "Las dos frases de paso no coinciden.",
    "enc.checking": "Verificando tu contrase\u00f1a de acceso\u2026",
    "enc.wrongLogin": "Esa no es tu contrase\u00f1a de acceso de fxcloud.",
    "enc.deriving": "Derivando claves (Argon2id, 64 MiB)\u2026",
    "enc.enterPass": "Escribe tu frase de paso de almacenamiento.",
    "enc.pasteRcv": "Pega los 64 d\u00edgitos hexadecimales de tu clave de recuperaci\u00f3n.",
    "enc.chooseNew": "Elige una nueva frase de paso de almacenamiento.",
    "enc.rcvLen": "Una clave de recuperaci\u00f3n son32 bytes -64 d\u00edgitos hexadecimales.",
    "enc.openRoot": "Abriendo la clave ra\u00edz de la cuenta\u2026",
    "enc.rewrapping": "Reenvolviendo bajo la nueva frase de paso\u2026",
    "enc.exists":
      "Esta cuenta ya tiene un registro de clave ; desbloqu\u00e9ala con su frase de paso.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "desbloquea el cifrado para abrir este archivo",
    "enc.err.download": "desbloquea el cifrado para descargar este archivo",
    "enc.err.preview": "desbloquea el cifrado para ver este archivo en vista previa",
    "enc.err.save": "desbloquea el cifrado para guardar este archivo",
    "enc.err.unkeyed": "este archivo no tiene una clave almacenada con qu\u00e9 abrirlo",
    "enc.err.unwrapped":
      "no se pudo desenvolver esta clave - frase de paso err\u00f3nea, o los datos fueron alterados",
    "enc.err.notFolder": "el destino no es una carpeta",
    "enc.err.uploadCancelled": "subida cifrada cancelada",
    "enc.err.worker": "error del worker de cifrado",
    "enc.err.workerStopped": "worker de cifrado detenido",
    "settings.autoUnlockTitle": "Desbloqueo autom\u00e1tico",
    "settings.autoUnlockLabel": "Desbloquear esta cuenta autom\u00e1ticamente tras el acceso",
    "settings.autoUnlockHint":
      "En un dispositivo que ya desbloque\u00f3 una vez, fxcloud se abre sin la " +
      "frase de paso - tras una recarga, y tambi\u00e9n tras un acceso con " +
      "passkey. La contrase\u00f1a de almacenamiento en s\u00ed nunca se guarda ; " +
      "desactivarlo elimina el desbloqueo. Un dispositivo nuevo pregunta una " +
      "sola vez.",
    "recovery.title": "Clave de recuperaci\u00f3n",
    "recovery.hint": "Muestra la clave o emite una nueva - ambas requieren tu frase de paso de almacenamiento.",
    "recovery.passLabel": "Frase de paso de almacenamiento",
    "recovery.show": "Mostrar clave de recuperaci\u00f3n",
    "recovery.regen": "Emitir una nueva",
    "recovery.download": "Descargar",
    "recovery.confirm": "\u00bfInvalidar la clave de recuperaci\u00f3n antigua y emitir una nueva? La clave antigua ya no abrir\u00e1 esta cuenta.",
    "recovery.wrongPass": "Frase de paso err\u00f3nea - la clave no se pudo abrir.",
    "recovery.absent": "Esta cuenta no tiene clave de recuperaci\u00f3n almacenada - em\u00edtela aqu\u00ed.",
    "recovery.none": "El cifrado no est\u00e1 configurado para esta cuenta.",
    "recovery.shown": "Mostrada. Gu\u00e1rdala sin conexi\u00f3n, no en la carpeta de la nube.",
    "recovery.rotated": "Nueva clave de recuperaci\u00f3n emitida - la antigua est\u00e1 muerta. Desc\u00e1rgala ahora y gu\u00e1rdala en un lugar seguro.",

    "enc.migrate.title": "Cifrar archivos existentes",
    "enc.migrate.settingsHint": "Recorre el \u00e1rbol y cifra cada archivo en claro aqu\u00ed en el navegador ; el historial de versiones de cada archivo lo sigue. Det\u00e9n y contin\u00faa cuando quieras.",
    "enc.migrate.all": "Todo el \u00e1rbol",
    "enc.migrate.folder": "Carpeta {name}",
    "enc.migrate.idle": "Listo.",
    "enc.migrate.running": "Cifrando ...",
    "enc.migrate.cancelled": "Cancelado - lo que se cifr\u00f3 sigue cifrado.",
    "enc.migrate.done": "{enc} cifrados, {already} ya, {failed} fallidos",
    "enc.migrate.failed": "Fallidos : {names}",
    "enc.migrate.continue": "Continuar tras liberar espacio",
    "enc.migrate.cancel": "Cancelar",
    "enc.migrate.menu": "Cifrar la carpeta ahora\u2026",
    "enc.rekey.title": "Rotar claves de carpeta",
    "enc.rekey.menu": "Rotar claves de carpeta\u2026",
    "enc.rekey.running": "Rotando claves ...",
    "enc.rekey.done": "{folders} carpetas rotadas, {grantees} sobres re sellados, {failed} fallidos",
    "enc.rekey.nothing": "Nada que hacer - ninguna carpeta cifrada debajo.",
    "enc.rekey.afterRevoke": "\u00bfRotar ahora las claves de la carpeta? Protege todo lo que se escriba en ella a partir de ahora.",
    "enc.rotate.title": "Rotar clave",
    "enc.rotate.menu": "Rotar clave del archivo\u2026",
    "enc.rotate.confirm": "\u00bfRotar la clave de {name}? El contenido se recifra y el historial de versiones se descarta - estaba escrito bajo la clave antigua.",
    "enc.rotate.running": "Recifrando ...",
    "enc.rotate.done": "{rotated} archivo(s) recifrados, {grantees} sobres re sellados, {failed} fallidos",
    "names.menu": "Cifrar los nombres : {state}",
    "names.title": "Cifrar los nombres",
    "names.enc": "Cifrando los nombres ...",
    "names.dec": "Descifrando los nombres ...",
    "names.done": "{rows} nombres procesados, {failed} fallidos",
    "share.namesNoKey": "Este archivo a\u00fan no tiene una clave - desde una carpeta con nombres cifrados solo se pueden compartir archivos cifrados. Gu\u00e1rdalo (cifrado) primero, luego comparte.",
    "zone.menu": "Zona de cifrado : {state}",
    "zone.on": "activada",
    "zone.off": "desactivada",
    "zone.needUnlock": "Esta carpeta es una zona de cifrado - desbloquea el cifrado para escribir aqu\u00ed.",

    // login / register page
    "login.title": "Acceso \u00b7 fxcloud",
    "login.tagline": "Tus archivos, sincronizados y en un solo lugar.",
    "login.tab.signin": "Entrar",
    "login.tab.passkey": "Passkey",
    "login.tab.register": "Crear cuenta",
    "login.username": "Nombre de usuario",
    "login.display": "Nombre visible",
    "login.password": "Contrase\u00f1a",
    "login.wait": "Espera\u2026",
    "login.waiting": "Esperando a tu dispositivo...",
    "login.passkeyHint":
      "Entra con la passkey registrada para esta cuenta - el dispositivo " +
      "pide un PIN o la biom\u00e9trica en lugar de una contrase\u00f1a.",
    "login.passkeyBtn": "Entrar con passkey",
    "login.err.generic": "Algo sali\u00f3 mal.",
    "login.err.invalid": "Nombre de usuario o contrase\u00f1a no v\u00e1lidos.",
    "login.err.inactive":
      "Cuenta creada. Hay que activarla antes de poder entrar \u2013 " +
      "contacta a tu administrador.",
    "login.err.network": "Error de red. \u00bfEst\u00e1 el servidor en marcha?",
    "login.err.https":
      "Este navegador no puede usar passkeys aqu\u00ed - abre el sitio en HTTPS (o en localhost).",
    "login.err.needUser": "Escribe tu nombre de usuario.",
    "login.err.startFail": "No se pudo iniciar el acceso con passkey.",
    "login.err.noPasskeyUsed":
      "No se us\u00f3 ninguna passkey - el aviso se cancel\u00f3, expir\u00f3, o esta cuenta no tiene ninguna en este dispositivo.",
    "login.err.passkeyFail": "Fall\u00f3 el acceso con passkey : {msg}",
    "login.err.noPasskey": "No se us\u00f3 ninguna passkey.",
    "login.err.finishFail": "Fall\u00f3 el acceso con passkey.",
    "login.err.unknown": "Usuario desconocido o ninguna passkey coincidente.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "No encontrado.",
    "err.unauthorized": "Se requiere acceso.",
    "err.forbidden": "No permitido.",
    "err.inactive_account": "Esta cuenta a\u00fan no est\u00e1 activa.",
    "err.rate_limited": "Demasiados intentos - int\u00e9ntalo de nuevo en {seconds} segundos.",
    "err.quota_exceeded": "Cuota excedida : {used} de {quota} usados.",
    "err.bad_request": "Solicitud no v\u00e1lida.",
    "err.conflict": "Ya existe o cambio concurrente.",
    "err.internal": "Error interno del servidor.",
    "err.request_failed": "La solicitud fall\u00f3 ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "lectura",
    "perm.update": "modificaci\u00f3n",
    "perm.create": "creaci\u00f3n",
    "perm.delete": "eliminaci\u00f3n",
    "perm.share": "compartici\u00f3n",

    // public links (concepts/public_links.md)
    "share.public.title": "Enlace p\u00fablico",
    "share.public.sub": "Cualquiera con el enlace puede abrirlo - no hace falta cuenta.",
    "share.public.presetRead": "Lectura - ver y descargar",
    "share.public.presetAdd": "A\u00f1adir - solo subir",
    "share.public.presetFull": "Completo - subir, descargar y eliminar",
    "share.public.expiry": "Caducidad",
    "share.public.rolling30": "30 d\u00edas tras el \u00faltimo uso",
    "share.public.rolling90": "90 d\u00edas tras el \u00faltimo uso",
    "share.public.fixed30": "30 d\u00edas desde la creaci\u00f3n",
    "share.public.fixed90": "90 d\u00edas desde la creaci\u00f3n",
    "share.public.never": "Nunca",
    "share.public.label": "Etiqueta (opcional)",
    "share.public.create": "Crear enlace",
    "share.public.copy": "Copiar enlace",
    "share.public.copied": "Copiado",
    "share.public.once": "C\u00f3pialo ahora - este enlace se muestra solo una vez.",
    "share.public.none": "A\u00fan sin enlaces p\u00fablicos para este elemento.",
    "share.public.revoke": "Revocar",
    "share.public.downloads": "{n} descargas",
    "share.public.used": "\u00daltimo uso {when}",
    "share.public.usedNever": "Nunca usado",
    "share.public.expires": "Caduca {when}",
    "share.public.encrypted": "Los elementos cifrados a\u00fan no pueden ser enlace p\u00fablico.",
    "share.public.linkLabel": "Direcci\u00f3n del enlace p\u00fablico",

    // public-link visitor page
    "visitor.loading": "Cargando...",
    "visitor.notFound": "Este enlace no es v\u00e1lido o ha sido revocado.",
    "visitor.passwordHint": "Este enlace est\u00e1 protegido con contrase\u00f1a.",
    "visitor.unlock": "Desbloquear",
    "visitor.wrongPassword": "Contrase\u00f1a incorrecta.",
    "share.public.password": "Contrase\u00f1a (opcional)",
    "share.public.locked": "protegido con contrase\u00f1a",
    "visitor.expired": "Este enlace ha caducado.",
    "visitor.upload": "Subir",
    "visitor.download": "Descargar",
    "visitor.delete": "Eliminar",
    "visitor.empty": "Esta carpeta est\u00e1 vac\u00eda.",
    "visitor.up": "Arriba",
    "visitor.root": "Compartido",
    "visitor.uploaded": "{name} subido.",
    "visitor.deleteConfirm": "\u00bfMover \"{name}\" a la papelera del propietario?",
  };

  /*
   * Klingon (tlhIngan Hol) - the last flag, and the proof that the engine
   * carries no hard-coded pair anywhere. Canonical vocabulary where the
   * language has a word (juH home, poS open, qaw forget, yuD download,
   * laD load, quj key, Sa' wait), consistent KLI-style compounds where it
   * does not (bIQroq folder, quj pon fingerprint). No umlauts to escape,
   * so this dictionary is plain ASCII like the rest of the file.
   */
  var TLH = {
    // topbar
    "nav.settings": "choH",
    "nav.admin": "lo'wI' Qap",
    "decrypt.menu": "Decrypt",
    "decrypt.confirm": "The versions are discarded when decrypting - just as when encrypting. Continue?",
    "nav.help": "QaH",
    "nav.about": "chut",
    "about.title": "fxcloud chut",
    "about.tagline": "chut wa' - porgh wa'.",
    "about.guide": "QaH paq",
    "nav.signout": "nomta'",
    "storage.title": "nI' qan",
    "storage.of": "{used}/{quota} nI'",
    "lang.aria": "Hol",

    // toolbar
    "files.new": "che' chu'",
    "files.newFolder": "bIQroq chu'",
    "files.upload": "che' laD",
    "files.uploadFolder": "bIQroq laD",
    "files.trash": "bIQtIq",
    "files.emptyTrash": "bIQtIq yIQaw",
    "files.showHidden": "nogh yItu'",
    "files.showHiddenHint":
      "che' bIQroq nogh yItu' - pong -mo'",
    "files.selectAll": "bIQroqvam Hoch yIwIv",
    "files.loading": "laDtaH\u2026",
    "crumb.home": "juH",
    "view.grid": "Grid",
    "view.list": "List",

    // dropzone (three pieces around the <strong>)
    "view.timeline": "Timeline",
    "files.view": "View",
    "search.placeholder": "Search",
    "search.empty": "pagh",
    "search.regex": "Regex",
    "search.indexPartial": "The index is incomplete - too much text to index.",
    "search.lockedHint": "Unlock to search encrypted content.",
    "search.indexFailed": "The index could not be built - plaintext is still searched.",
    "search.inName": "pong",
    "search.inText": "Content",
    "search.truncated": "Only part of the results fits - refine the query.",
    "search.failed": "Search failed - try again.",
    "timeline.newest": "choH chu'",
    "timeline.oldest": "choH qab",
    "drop.a": "yIQong",
    "drop.b": "bIQroq",
    "drop.c": "chen - laDmeH qup yIlo'.",

    // table headers
    "table.name": "pong",
    "table.size": "nI'",
    "table.modified": "choH",

    // bulk action bar
    "bulk.one": "nat wa' wIv",
    "bulk.n": "{n} nat wIv",
    "bulk.download": "yuD",
    "bulk.move": "ghoS\u2026",
    "bulk.copy": "qon\u2026",
    "bulk.share": "boq",
    "bulk.delete": "qaw",
    "bulk.restore": "\u267d qa'",
    "bulk.purge": "qawmo'",
    "bulk.clear": "wIv yIchIm",

    // shared verbs (row menu and dialogs)
    "act.open": "poS",
    "act.edit": "choH",
    "act.preview": "legh",
    "act.rename": "pong chu'",
    "act.close": "rap",
    // office editor overlay (concepts/office.md)
    "office.open": "poS",
    "office.close": "rap",
    "office.failed": "poS vItlhbe'.",
    "act.cancel": "taHbe'",
    "act.save": "qan",
    "act.discard": "mej",
    "act.remove": "yu'",
    "act.restore": "qa'",
    "act.items": "{n} nat",
    "act.itemsP": "{n} nat",

    // rows
    "row.select": "wIv",
    "row.actions": "Qap",
    "row.folder": "bIQroq",
    "row.damaged": "De' Qal",
    // the recovery mailbox (settings + the login nudge)
    "login.email": "De' QonwI' (qab) - muvwI' choHmeH",
    "settings.emailTitle": "De' QonwI' - muvwI' choH",
    "settings.emailHint": "QonwI' wIvta' vItlhchugh, muvwI' choHlaH.",
    "settings.emailLabel": "De' QonwI'",
    "settings.emailStatus": "Dotlh",
    "settings.emailPassword": "muvwI' potlh",
    "settings.emailResend": "QonwI' yIqawchoH",
    "settings.emailNone": "pagh",
    "settings.emailVerified": "wIvta'",
    "settings.emailPending": "wIvta'be' - Qon meH yIghoS",
    "settings.emailSaved": "QonwI' yIghaj.",
    "settings.emailFailed": "lI'be' - De' QonwI' je muvwI' yIlo'.",
    "nudge.email": "muvwI' choHmeH QonwI' yIghuS.",
    "nudge.dismiss": "wa'logh",
    // the tester's channel (the checklist lives in the dialog)
    "nav.feedback": "QonwI'",
    "feedback.title": "QonwI' yIqem",
    "feedback.hint": "nuq Dalo'? wa' yIchu'.",
    "feedback.tried": "nuq Dalo'pu'?",
    "feedback.tryVideos": "marS ghogh (tIn je)",
    "feedback.tryShare": "fxcloud yIghoS",
    "feedback.tryReset": "muvwI' choH",
    "feedback.tryOffice": "ghItlh",
    "feedback.note": "QonwI'",
    "feedback.send": "yIqem",
    "feedback.sent": "QonwI' yIghaj.",
    "feedback.failed": "lI'be'.",
    "preview.codec": "VID Doch yIlo'laHbe' browser - app yIlo'.",
    // the password reset (the mailed link's page)
    "login.forgot": "muvwI' Dach'a'?",
    "reset.title": "muvwI' choH - fxcloud",
    "reset.tagline": "muvwI' chu' yIghuS.",
    "reset.user": "loDwI' pong",
    "reset.send": "QonwI' yIqem",
    "reset.sent": "yI'angQo'.",
    "reset.new": "muvwI' chu'",
    "reset.repeat": "muvwI' yIchaw'",
    "reset.recovery": "quj chu' (qab)",
    "reset.e2e": "muvwI' Qub yIlo'. yIchu'chugh, quj yIlo'.",
    "reset.save": "muvwI' yIchu'",
    "reset.check": "muvwI' yIlo': muv 8, chal je.",
    "reset.rcvBad": "qujvam yIlo'.",
    "reset.failed": "QonwI' lI'be'.",
    "reset.doneKeys": "muvwI' choHta'. yI'el.",
    "reset.doneLocked": "muvwI' choHta'. quj yIlo'.",
    "reset.back": "yIghoS",
    "row.purgeOn": "{date} chIj yIQaw",
    "row.encTitle":
      "buS yIchuSQang - qanwI' chay' puS",

    // empty states
    "empty.hidden1": "nogh che' tlhIj.",
    "empty.hidden2": "che' <b>nogh yItu'</b> yIlo'.",
    "empty.trash": "bIQtIq chIm.",
    "empty.folder1": "bIQroqvam chIm.",
    "empty.folder2": "che' laD pagh bIQroq chu'.",

    // share dialog
    "share.title1": "boq \"{name}\"",
    "share.titleN": "{n} nat boq",
    "share.userAria": "boq lo'wI'",
    "share.perm.read": "legh",
    "share.perm.write": "choH",
    "share.perm.create": "chu'",
    "share.perm.delete": "qaw",
    "share.perm.share": "boq",
    "share.add": "boq",
    "share.cannotLoad": "lo'wI' laDlaHbe'",
    "share.everySelected":
      "nat wIvpu' Hoch ram boq quv.",
    "share.none": "latlh boqbe'.",
    "share.noUsers": "latlh lo'wI' wa'be'",
    "share.inactive": " \u2014 nombe'",
    "share.fp": "{user} quj pon: ",
    "share.noEnc":
      "{user} chuSQang chIm - chuS chay' yIleghbe'.",
    "share.changedShort": "quj choH: {new} ({old} chu')",
    "share.confirmChanged":
      "{user} quj pon CHOHLU'.\n\n" +
      "chu': {before}\nDaH: {now}\n\n" +
      "choH chu' yIleghbe' - chuSQang yIlo' latlh yIpar bIqab. " +
      "chuSQang boq qel quj chu' latlh qab. chIk?",
    "share.confirmNew":
      "{user} quj pon:\n\n    {fp}\n\n" +
      "latlhvaD fxcloud chIm leghbogh qel - \"quj pon\" yIlegh. " +
      "DaHjaj mon - choH chIj yIpuj. chIk?",
    "share.noKeyConfirm":
      "{user} chuSQang chIm - chuS chay' poSbe'.\n\nchIk boq?",
    "share.cancelled":
      "boq qetlu' - quj chImchugh chuSbe'.",
    "share.result": "{user}vaD {n}/{m} nat boqlu'.",
    "share.nothing": "ram boqbe'.",

    // version history dialog
    "versions.history": "QeS",
    "versions.title1": "QeS \"{name}\"",
    "versions.empty": "QeS ghajbe'.",
    "versions.current": "DaH",
    "versions.restoreConfirm": "tupvam qa'? DaH ngoD chIp.",
    "versions.deleteConfirm": "tupvam qawmo'?",

    // move / copy dialog
    "transfer.moveTitle": "{what} ghoS\u2026",
    "transfer.copyTitle": "{what} qon\u2026",
    "transfer.moveHere": "ghoS",
    "transfer.copyHere": "qon",
    "transfer.noSub": "bIQroq chIm.",
    "transfer.noKeyMove":
      "quj chImchugh bIQroq vIghoSbe'.",
    "transfer.ownerMoveOnly":
      "quj chImchugh chavwI' neH bIQroq vIghoSbe'.",
    "transfer.noneMove": "wIvpu' nat wa' ghoSlaHbe'.",
    "transfer.noneCopy": "wIvpu' nat wa' qonlaHbe'.",
    "transfer.copyBlocked":
      "{what} qonlaHbe'.\n\n" +
      "qon nat chu' chu' - quj yIchu' qon rIntai'be'. " +
      "ghoS pagh yuD qon laD.",
    "transfer.rollback":
      "\"{name}\" ghoSlaHbe' ({msg}), quj yIchu'be'bogh quj chImbe'.\n\n" +
      "quj DaH bIQroqvam pong - ghoS chay' poS chIj.",

    // prompts (client-side, one line each) and inline file creation
    "prompt.newFolder": "bIQroq chu' pong:",
    "prompt.newFile": "che' chu' pong:",
    "prompt.rename": "pong chu':",
    "file.textOnly":
      "che' text qonlaHbe' - vIt.\n" +
      "che' laD.",
    "file.encFail":
      "che' chu' chuSQanglaHbe' - qawlu': {msg}",

    // confirms and batch reports
    "confirm.purgeOne":
      "natvam qawmo'? cha' yIQawbe'.",
    "confirm.purgeN":
      "{n} nat qawmo'? cha' yIQawbe'.",
    "confirm.emptyTrash":
      "bIQtIq yIQaw? Hoch yIQaw.",
    "confirm.moveFolder":
      "bIQroq \"{name}\" Hoch bIQtIq ghoS?",
    "confirm.moveFile": "che' \"{name}\" bIQtIq ghoS?",
    "confirm.bulkDelete":
      "wIvpu' {m} nat chIm {n} bIQtIq ghoS?",
    "batch.files": "{k} che' \u00b7 {size}",
    "batch.folders": "{k} bIQroq \u00b7 chuy Hoch",
    "batch.skipped":
      "wIvpu' {total} nat chIm {missing} - qawlaHbe'.",
    "batch.failed": "{n} nat chIm {failed}:",

    // upload, preview, editor
    "upload.at": "laDtaH {i}/{n} \u2014 {path}",
    "upload.encrypted": " (chuSQang)",
    "upload.failed": "{m} nat chIm {n}:",
    "upload.itemFail": "{path} \u2014 {msg}",
    "preview.failedWhy": "leghlaHbe': {why} - yuD yIlo'.",
    "preview.failed":
      "leghlaHbe' - che' rap. yuD yIlo'.",
    "preview.decrypting": "chuSlegh...",
    "preview.encHint":
      "che'vam chuS - leghmeH chuSQang yIchu'",
    "preview.encEditHint":
      "che'vam chuS - choHmeH chuSQang yIchu'",
    "preview.newTab": "tab chu' poS",
    "preview.pdfNoEmbed": "This browser cannot show PDFs inside the page - open it in a new tab instead.",
    "preview.prev": "Qav",
    "preview.next": "wav'",
    "editor.loading": "laD...",
    "editor.saving": "qan...",
    "editor.saved": "qanlu'",
    "editor.loadFailed": "laDlaHbe': {msg}",
    "editor.saveFailed": "qanlaHbe': {msg}",
    "editor.unsaved": "* qanbe'",
    "editor.unsaved.title": "chIm qanbe'",
    "editor.unsaved.body": "\"{name}\" chIm qanbe'.",
    "editor.meta": "{lines} gram, {chars} nat",
    "editor.markdown": "Markdown",

    // folder README banner
    "readme.more": "lop yItu'",
    "readme.less": "puS yItu'",

    // settings dialog
    "settings.title": "choH",
    "settings.account": "yuQ",
    "settings.appearance": "Dung 'ej Hol",
    "settings.username": "lo'wI' pong",
    "settings.since": "nom wa'Hu'",
    "settings.storage": "qan",
    "settings.displayName": "pong",
    "settings.theme": "Dung",
    "settings.light": "wov",
    "settings.dark": "yIv",
    "settings.password": "mu'mu'",
    "settings.passCurrent": "mu'mu' DaHjaj",
    "settings.passNew": "mu'mu' chu' (8 pong puS)",
    "settings.passChange": "mu'mu' yIchoH",
    "settings.passkeys": "quj mu'mu'",
    "settings.passkeysHint":
      "quj mu'mu' PIN biometric yIlo' - mu'mu' yIlo'be'. " +
      "qan nIteb device chIm; qanwI' quj yIqan - device qawchugh yIyu'.",
    "settings.addPasskey": "quj mu'mu' chu'",
    "settings.sessions": "nom pu'",
    "settings.sessionsHint":
      "nom wa'DI' chel nom wa'DI' yIqaw - devicevamvo' yIqon. " +
      "'oHbe'bogh nom yIqaw - devicevam nomta' DaHjaj.",
    "settings.sessionCurrent": "{device} (devicevam)",
    "settings.sessionUnknown": "device unknown",
    "settings.sessionCreated": "{date} nom",
    "settings.sessionLastUsed": "{date} lo'",
    "settings.sessionExpires": "{date} nomta'",
    "settings.sessionEndConfirm": "nom 'oHbe'bogh yIqaw? {device} nomta' DaHjaj.",
    "settings.sessionRevokeOthersConfirm": "nom pu' nomta'? device vIpu' nomta' yIqaw.",
    "settings.sessionEnded": "nomta'lu': {n}.",
    "settings.sessionsRevokeOthers": "nom pu' nomta'",
    "settings.lang": "Hol",
    "settings.langHint":
      "DaHjaj yIlo' - browser mon.",
    "settings.nameEmpty": "pong chImlaHbe'.",
    "settings.nameSaved": "pong qanlu'.",
    "settings.themeSaved": "Dung qanlu'.",
    "settings.passShort":
      "mu'mu' chu' 8 pong puS.",
    "settings.passChanged": "mu'mu' choHlu'. latlh mu' lu'SaHbe'.",
    "settings.versioning": "QeS",
    "settings.versioningHint": "tup chIp. 0 bItu'.",
    "settings.keepN": "tup chIp",
    "settings.keepDays": "poH chIp",
    "settings.versioningSaved": "QeS qan.",

    // passkeys
    "passkey.added": "{date} chu'",
    "passkey.lastUsed": "{date} lo'",
    "passkey.empty": "quj mu'mu' wa'be'.",
    "passkey.nameEmpty": "quj mu'mu' pong chImlaHbe'.",
    "passkey.renamed": "pong choHlu'.",
    "passkey.removed": "yu'lu'.",
    "passkey.cancelled": "quj mu'mu' qetlu'be'.",
    "passkey.addedStatus": "quj mu'mu' chu'lu'.",
    "passkey.https":
      "quj mu'mu' meH HTTPS - browser yIqaw.",
    "passkey.namePrompt":
      "quj mu'mu' chu' pong (juv: \"quj\"):",
    "passkey.renamePrompt": "quj mu'mu'vam pong chu':",
    "passkey.deviceRefused":
      "quj mu'mu' device yIchu'be'.",
    "passkey.removeConfirm":
      "quj mu'mu' \"{label}\" yIyu'? devicevam nomlaHbe'.",

    // admin table + reset dialog
    "admin.title": "lo'wI' Qap",
    "admin.user": "lo'wI'",
    "admin.email": "De' QonwI'",
    "admin.verified": "wIvta'",
    "admin.unverified": "wIvta'be'",
    "admin.status": "SaH",
    "admin.role": "Qap",
    "admin.quota": "nI'",
    "admin.active": "SaH",
    "admin.inactive": "SaHbe'",
    "admin.pendingCount": "{n} SaHbe'",
    "admin.admin": "QapwI'",
    "admin.member": "puq",
    "admin.quotaMiB": "nI' MiB",
    "admin.used": "{size} qan",
    "admin.deactivate": "SaHbe'",
    "admin.activate": "SaH",
    "admin.revoke": "QapwI' yIqaw",
    "admin.make": "QapwI' yIchoH",
    "admin.resetPw": "mu'mu' yIchoH",
    "admin.deleteUser": "puvwI' yIqaw",
    "admin.deleteUserConfirm": "puvwI' yIqaw? mIw je nom chaw'be'.",
    "admin.quotaBad":
      "nI' MiB ram - yIqawbe'.",

    // group folders: the admin dialog's section, the member's bootstrap,
    // and the manager's key distribution (concepts/groups.md sections 4-6)
    "admin.groups": "ghom bIQroq",
    "admin.tabUsers": "lo'wI'pu'",
    "group.empty": "ghach ghom bIQroq.",
    "group.newName": "ghom chu' pong",
    "group.newQuota": "nI' MiB",
    "group.create": "ghom yIchen",
    "group.created": "ghom \"{name}\" chu'.",
    "group.delete": "ghom yIqaw",
    "group.deleteConfirm":
      "ghom \"{name}\" yIqaw? chunoblu' neH: ghom puq, bIQroq je.",
    "group.rename": "ghom pong yIchoH",
    "group.members": "ghom puq",
    "group.addMember": "puq yItlh",
    "group.addUsername": "lo'wI' pong",
    "group.pickUser": "lo'wI' pong yIwIv",
    "group.makeManager": "ghomwI' yIchoH",
    "group.makeMember": "puq yIchoH",
    "group.manager": "ghomwI'",
    "group.member": "puq",
    "group.newFolder": "ghom bIQroq chu'",
    "group.pick": "ghom",
    "group.folderName": "bIQroq pong",
    "group.bootstrap": "bIQroq yIchen",
    "group.noGroups": "SoH ghom bIQroq ghach.",
    "group.badge": "ghom bIQroq",
    "group.distribute": "bIQroq pon yIpevn",
    "group.distributeFolder": "bIQroq: {name}",
    "group.allSet": "ghom puq bIQroq pon law'.",
    "group.wrap": "pon yIchegh",
    "group.noPublicKey":
      "pon ghach -- quj chenmoH lo'wI' neH.",
    "group.plainFolder":
      "bIQroq 'ay' pon ghach -- quj chu' yIchen.",
    "group.needUnlock":
      "quj yIchen -- bIQroq pon yIpevmeH.",
    "reset.title": "mu'mu' chu'",
    "reset.user": "{user}:",
    "reset.hint":
      "mu'mu'vam yInob - nom wa' lo'; Settings choH yIqan.",
    "reset.copy": "chel",
    "reset.done": "qawlu'",

    // encryption panes (static HTML)
    "enc.setup.title": "chuSQang yIchu'",
    "enc.setup.lead1": "che' laD chuSQanglu'",
    "enc.setup.lead2": "buS yIchuSQang",
    "enc.setup.lead3":
      "device yIchu'bogh che' chuSQanglu' buS. " +
      "qanwI' yIchu' nung yIchu'; yIchu'be'bogh che' yIlegh. " +
      "pong nI' boq je yIlegh - qanwI' meH raS.",
    "enc.setup.useLogin": "nom mu'mu' yIlo'",
    "enc.setup.usePass": "mu'mu' nIteb chu'",
    "enc.setup.passLabel": "nom mu'mu'",
    "enc.passphrase": "mu'mu' qan",
    "enc.repeatPass": "mu'mu' yIchu'",
    "enc.setup.go": "yIghoS",
    "enc.setup.hintLogin":
      "nomchugh qanwI' Argon2id 64 MiB yIlo' - mu'mu' wa' rap. " +
      "browser mu'mu' qon; nom yIchu'be'bogh yIqaw - yIchu'bogh mu'mu' " +
      "yuQ yIqel quj yIchu'be'bogh.",
    "enc.setup.hintSep":
      "mu'mu' nIteb ram yIchu'be' - buS Argon2id 64 MiB chIm. " +
      "mu'mu' chu' yIqan - qawchugh che' poSbe'.",
    "enc.saved.title": "quj yIqan",
    "enc.saved.lead":
      "mu'mu' qawchugh chuSQang che' poSmeH ram. " +
      "wa' legh yIchu'; yIchu'be'bogh.",
    "enc.saved.dl": "quj yIyuD",
    "enc.saved.ack":
      "qujvam offline qan rIntai'.",
    "enc.saved.hint":
      "qujvam tu'chugh latlh che' yIpoS. mu'mu' quj je qawchugh latlh yIleghbe'.",
    "enc.saved.go": "chuSQang yIchu'",
    "enc.unlock.title": "tabvam chuSQangbe'",
    "enc.unlock.lead":
      "mu'mu' qan yIpar - tabvam chuSQang yIchu'. che' chu' laD chuSQanglu'; " +
      "yuQ chuSQang che' poS. quj tab memo - reload chuSQangbe'.",
    "enc.unlock.recover": "quj yIlo'",
    "enc.unlock.go": "yIpar",
    "enc.recover.title": "quj yIlo'choH",
    "enc.recover.lead":
      "hex pong 64 yIpar, mu'mu' qan chu' yIwIv. chuSQang che' Hoch choHbe' - " +
      "qon ram.",
    "enc.recover.keyLabel": "quj",
    "enc.recover.passLabel": "mu'mu' qan chu'",
    "enc.recover.back": "qab",
    "enc.recover.go": "qa'",
    "enc.info.title": "chuSQang DaHjaj",
    "enc.info.lead":
      "buS chuSQang. quj ponvam latlh qab qel - boq quj chu' yIqelchugh.",
    "enc.info.fpLabel": "quj pon",
    "enc.info.lock": "tab yIrap",

    // fxenc runtime strings
    "enc.badge.setup": "chuSQang laD",
    "enc.badge.locked": "\uD83D\uDD13 chuSQangbe'",
    "enc.badge.unlocked": "\uD83D\uDD12 chuSQang",
    "enc.badge.unlocking": "par\u2026",
    "enc.title.setup":
      "buS chuSQang chIm. che' laD qanlu' - chuSQang yIchu'meH yIchu'.",
    "enc.title.locked":
      "che' chu' laD tabvam qanlu'. chuSQang yIchu' yIpoS - yuQ chuSQang che' je poS.",
    "enc.title.unlocked":
      "buS chuSQang device yIchu'bogh. tab yIrap pagh yuQ quj pon yIlegh.",
    "enc.unsupported":
      "browservam WebCrypto chIm - chuSQang laDlaHbe'. HTTPS pagh localhost 'ej browser chu'.",
    "enc.checkLoginFail":
      "nom mu'mu' qellaHbe' ({status})",
    "enc.enterLogin": "nom mu'mu' yIpar.",
    "enc.choosePass": "mu'mu' qan yIwIv.",
    "enc.mismatch": "mu'mu' ram.",
    "enc.checking": "nom mu'mu' yIqel\u2026",
    "enc.wrongLogin": "mu'mu'vam nombe'.",
    "enc.deriving": "quj Derive (Argon2id, 64 MiB)\u2026",
    "enc.enterPass": "mu'mu' qan yIpar.",
    "enc.pasteRcv": "quj hex pong 64 yIpar.",
    "enc.chooseNew": "mu'mu' qan chu' yIwIv.",
    "enc.rcvLen": "quj 32 byte - hex pong 64.",
    "enc.openRoot": "yuQ quj poS\u2026",
    "enc.rewrapping": "mu'mu' chu' yIchuSQang\u2026",
    "enc.exists":
      "yuQvam quj qan - mu'mu' yIpar.",

    // guards below surface as messages in alerts, previews and the editor
    "enc.err.open": "che'vam poSmeH chuSQang yIpar",
    "enc.err.download": "che'vam yuDmeH chuSQang yIpar",
    "enc.err.preview": "che'vam leghmeH chuSQang yIpar",
    "enc.err.save": "che'vam qanmeH chuSQang yIpar",
    "enc.err.unkeyed": "che'vam quj qanbe'",
    "enc.err.unwrapped":
      "quj chuSQanglaHbe' - mu'mu' ram pagh yIchu'",
    "enc.err.notFolder": "bIQroq ram",
    "enc.err.uploadCancelled": "chuSQang laD qetlu'be'",
    "enc.err.worker": "quj Qap ram",
    "enc.err.workerStopped": "quj Qap ta'",
    "settings.autoUnlockTitle": "Auto-unlock",
    "settings.autoUnlockLabel": "Unlock this account automatically after sign-in",
    "settings.autoUnlockHint": "On a device that unlocked once, fxcloud opens without the passphrase - after a reload, and after a passkey login too. The storage password itself is never stored; off deletes the unlock. A new device asks once.",
    "recovery.title": "Recovery key",
    "recovery.hint": "Show the key again or issue a new one - both need your storage passphrase.",
    "recovery.passLabel": "Storage passphrase",
    "recovery.show": "Show recovery key",
    "recovery.regen": "Issue a new one",
    "recovery.download": "Download",
    "recovery.confirm": "Make the old recovery key invalid and issue a new one? The old key will no longer open this account.",
    "recovery.wrongPass": "Wrong passphrase - the key could not be opened.",
    "recovery.absent": "No recovery key is stored for this account - issue one here.",
    "recovery.none": "Encryption is not set up for this account.",
    "recovery.shown": "Shown. Save it offline, not in the cloud folder.",
    "recovery.rotated": "New recovery key issued - the old one is dead. Download it now and store it safely.",

    "enc.migrate.title": "Encrypt existing files",
    "enc.migrate.settingsHint": "Walks the tree and encrypts every plaintext file here in the browser; each file's version history goes with it. Stop and continue at any time.",
    "enc.migrate.all": "The whole tree",
    "enc.migrate.folder": "Folder {name}",
    "enc.migrate.idle": "Ready.",
    "enc.migrate.running": "Encrypting ...",
    "enc.migrate.cancelled": "Cancelled - whatever was encrypted stays encrypted.",
    "enc.migrate.done": "{enc} encrypted, {already} already, {failed} failed",
    "enc.migrate.failed": "Failed: {names}",
    "enc.migrate.continue": "Continue after freeing space",
    "enc.migrate.cancel": "Cancel",
    "enc.migrate.menu": "Encrypt folder now\u2026",
    "enc.rekey.title": "Re-key folder",
    "enc.rekey.menu": "Re-key folder\u2026",
    "enc.rekey.running": "Re-keying ...",
    "enc.rekey.done": "{folders} folders re-keyed, {grantees} envelopes re-sealed, {failed} failed",
    "enc.rekey.nothing": "Nothing to do - no encrypted folder below here.",
    "enc.rekey.afterRevoke": "Re-key the folder now? That protects everything written into it from now on.",
    "enc.rotate.title": "Rotate key",
    "enc.rotate.menu": "Rotate file key\u2026",
    "enc.rotate.confirm": "Rotate the key of {name}? The content is re-encrypted and the version history is discarded - it was written under the old key.",
    "enc.rotate.running": "Re-encrypting ...",
    "enc.rotate.done": "{rotated} file re-encrypted, {grantees} envelopes re-sealed, {failed} failed",
    "names.menu": "Encrypt names: {state}",
    "names.title": "Encrypt names",
    "names.enc": "Encrypting names ...",
    "names.dec": "Decrypting names ...",
    "names.done": "{rows} names processed, {failed} failed",
    "share.namesNoKey": "This file has no key yet - from a folder with encrypted names only encrypted files can be shared. Save it (encrypted) first, then share.",
    "zone.menu": "Encryption zone: {state}",
    "zone.on": "on",
    "zone.off": "off",
    "zone.needUnlock": "This folder is an encryption zone - unlock encryption to write here.",

    // login / register page
    "login.title": "nom \u00b7 fxcloud",
    "login.tagline": "che'pu' - wa' chIm.",
    "login.tab.signin": "nom",
    "login.tab.passkey": "quj mu'mu'",
    "login.tab.register": "yuQ chu'",
    "login.username": "lo'wI' pong",
    "login.display": "pong",
    "login.password": "mu'mu'",
    "login.wait": "Sa'\u2026",
    "login.waiting": "device yIpar...",
    "login.passkeyHint":
      "yuQvam quj mu'mu' yIlo' - device PIN biometric yIpar mu'mu' yIlo'be'.",
    "login.passkeyBtn": "quj mu'mu' yIlo'",
    "login.err.generic": "ram.",
    "login.err.invalid": "lo'wI' pong mu'mu' ram.",
    "login.err.inactive":
      "yuQ chu'lu'. nommeH SaHbe' - QapwI' yIchu'legh.",
    "login.err.network": "net ram. qanwI' SaHbe'?",
    "login.err.https":
      "browser quj mu'mu' laDlaHbe' - HTTPS localhost je yIpoS.",
    "login.err.needUser": "lo'wI' pong yIpar.",
    "login.err.startFail": "quj nom qetlaHbe'.",
    "login.err.noPasskeyUsed":
      "quj wa'be' - yIqet, pagh DIS, pagh yuQvam device quj chIm.",
    "login.err.passkeyFail": "quj nom ram: {msg}",
    "login.err.noPasskey": "quj wa'be'.",
    "login.err.finishFail": "quj nom ram.",
    "login.err.unknown": "lo'wI' DatlhIjbe' pagh quj ram.",

    // server error codes (the server sends the code, this side translates)
    "err.not_found": "Tu'lu'be'.",
    "err.unauthorized": "nom.",
    "err.forbidden": "qawlu'be'.",
    "err.inactive_account": "yuQvam SaHbe' DaHjaj.",
    "err.rate_limited": "{seconds} poH yIntaH, nombe'.",
    "err.quota_exceeded": "nI' puS: {used}/{quota} qan.",
    "err.bad_request": "raS ram.",
    "err.conflict": "DaHjaj tu'lu' pagh choH ram.",
    "err.internal": "qanwI' ram.",
    "err.request_failed": "raS ram ({status})",

    // permission names as the server reports them in share rows
    "perm.read": "legh",
    "perm.update": "choH",
    "perm.create": "chu'",
    "perm.delete": "qaw",
    "perm.share": "boq",
    // public links (concepts/public_links.md)
    "share.public.title": "yuS",
    "share.public.sub": "yuS ghajbogh latlh chay' poS - lo'wI' neHbe'.",
    "share.public.presetRead": "legh - legh laD",
    "share.public.presetAdd": "chu' - laD neH",
    "share.public.presetFull": "tIv - laD, yuD, qaw",
    "share.public.expiry": "qaStaHvIS",
    "share.public.rolling30": "lo'be' 30 poH",
    "share.public.rolling90": "lo'be' 90 poH",
    "share.public.fixed30": "chenmo' 30 poH",
    "share.public.fixed90": "chenmo' 90 poH",
    "share.public.never": "wa'leS 'e' neHbe'",
    "share.public.label": "pong (nIteb)",
    "share.public.create": "yuS chen",
    "share.public.copy": "yuS chu'",
    "share.public.copied": "chu'",
    "share.public.once": "DaHjaj chu' - yuS wa'logh neH.",
    "share.public.none": "natvam yuS ghajbe'.",
    "share.public.revoke": "yuS Qaw",
    "share.public.downloads": "{n} laD",
    "share.public.used": "wa'Hu' lo' {when}",
    "share.public.usedNever": "lo'be'",
    "share.public.expires": "qaStaHvIS {when}",
    "share.public.encrypted": "chuSQang nat yuS chenlaHbe' chaH.",
    "share.public.linkLabel": "yuS chen pong",

    // public-link visitor page
    "visitor.loading": "laDtaH...",
    "visitor.notFound": "yuSvam qaStaHbe' loQ.",
    "visitor.passwordHint": "This link is password protected.",
    "visitor.unlock": "Unlock",
    "visitor.wrongPassword": "Wrong password.",
    "share.public.password": "Password (optional)",
    "share.public.locked": "password protected",
    "visitor.expired": "yuSvam puhta'.",
    "visitor.upload": "laD",
    "visitor.download": "yuD",
    "visitor.delete": "qaw",
    "visitor.empty": "bIQroqvam chIm.",
    "visitor.up": "wo'",
    "visitor.root": "nat",
    "visitor.uploaded": "{name} laD.",
    "visitor.deleteConfirm": "nat chavwI' bIQtIqDaH {name} yIchu'? ",
  };


  // The catalogue both the UI and tests/check-i18n.js read. German is
  // first wherever the languages are ordered (switcher, this map); English
  // is the default language and the fallback dictionary in t().
  var LANGS = { de: DE, en: EN, es: ES, fr: FR, it: IT, tlh: TLH };
  var CODES = ["de", "en", "es", "fr", "it", "tlh"];
  var STORAGE_KEY = "fxcloud.lang";
  var currentCode = "en";

  function dict(code) {
    return LANGS[code] || EN;
  }

  function lang() {
    return currentCode;
  }

  /** Locale tag for date/number formatting, or undefined for the browser's. */
  var LOCALES = { de: "de-DE", es: "es-ES", fr: "fr-FR", it: "it-IT" }; // tlh has no Intl locale: browser default
  function dateLocale() {
    return LOCALES[currentCode];
  }

  function t(key, params) {
    var s = dict(currentCode)[key];
    if (s === undefined) s = EN[key];
    if (s === undefined) s = key;
    if (params) {
      for (var k in params) {
        s = s.split("{" + k + "}").join(params[k]);
      }
    }
    return s;
  }

  function apply(root) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    var pairs = [
      ["[data-i18n]", "textContent", "data-i18n"],
      ["[data-i18n-ph]", "placeholder", "data-i18n-ph"],
      ["[data-i18n-title]", "title", "data-i18n-title"],
      ["[data-i18n-aria]", "aria-label", "data-i18n-aria"],
    ];
    for (var i = 0; i < pairs.length; i++) {
      var els = root.querySelectorAll(pairs[i][0]);
      for (var j = 0; j < els.length; j++) {
        els[j][pairs[i][1]] = t(els[j].getAttribute(pairs[i][2]));
      }
    }
  }

  function detect() {
    // ?lang=xx wins for this page load (a link someone was sent) and
    // is persisted like a switcher pick, then the stored choice, then
    // the cookie the server and /help write - the same chain
    // src/web/ui.rs resolve_lang walks, so a server-rendered banner
    // and the page around it agree. Never the browser language:
    // whoever wants another language sets it once and it sticks.
    var q = queryParamLang();
    if (q) {
      try {
        window.localStorage && window.localStorage.setItem(STORAGE_KEY, q);
      } catch (e) {
        /* private mode: the cookie synced below still carries it */
      }
      return q;
    }
    var stored = null;
    try {
      stored = window.localStorage && window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      /* private mode, Node harness: fall through to the default */
    }
    if (stored && LANGS[stored]) return stored;
    return cookieLang() || "en";
  }

  /** The whitelisted ?lang= of the URL, or null (no location in the
   *  Node harness). Validated against LANGS exactly like the server
   *  validates its query (src/web/ui.rs UI_LANGS). */
  function queryParamLang() {
    try {
      if (typeof location === "undefined" || !location.search) return null;
      var m = /[?&]lang=([a-z]+)/.exec(location.search);
      return m && LANGS[m[1]] ? m[1] : null;
    } catch (e) {
      return null;
    }
  }

  /** The fxcloud_lang cookie, or null (no document cookie in the harness). */
  function cookieLang() {
    try {
      if (typeof document === "undefined" || !document.cookie) return null;
      var m = /(?:^|;\s*)fxcloud_lang=([a-z]+)/.exec(document.cookie);
      return m && LANGS[m[1]] ? m[1] : null;
    } catch (e) {
      return null;
    }
  }

  /*
   * The flags, drawn as inline SVG: three stripes for Germany, the two
   * tricolores for French and Italian, red-yellow-red for Spanish, a
   * simplified Union Jack for English. Deliberately not emoji - Windows
   * renders regional-indicator pairs as the letters "DE"/"GB" instead of a
   * flag, and the point of a flag is that it reads at a glance everywhere.
   */
  function flag(code) {
    if (code === "de") {
      return '<svg viewBox="0 0 5 3" width="18" height="11" aria-hidden="true">' +
        '<rect width="5" height="1" y="0" fill="#000000"/>' +
        '<rect width="5" height="1" y="1" fill="#DD0000"/>' +
        '<rect width="5" height="1" y="2" fill="#FFCE00"/></svg>';
    }
    if (code === "fr") {
      // The tricolore: blue, white, red - vertical stripes, so it
      // cannot be read as the German horizontal ones at a glance.
      return '<svg viewBox="0 0 3 2" width="18" height="11" aria-hidden="true">' +
        '<rect width="1" height="2" x="0" fill="#002395"/>' +
        '<rect width="1" height="2" x="1" fill="#FFFFFF"/>' +
        '<rect width="1" height="2" x="2" fill="#ED2939"/></svg>';
    }
    if (code === "es") {
      // Spain: red-yellow-red, the yellow half as wide as both reds.
      return '<svg viewBox="0 0 4 2" width="18" height="11" aria-hidden="true">' +
        '<rect width="1" height="2" x="0" fill="#AA151B"/>' +
        '<rect width="2" height="2" x="1" fill="#F1BF00"/>' +
        '<rect width="1" height="2" x="3" fill="#AA151B"/></svg>';
    }
    if (code === "it") {
      // Italy: the other tricolore - green, white, red, vertical.
      return '<svg viewBox="0 0 3 2" width="18" height="11" aria-hidden="true">' +
        '<rect width="1" height="2" x="0" fill="#009246"/>' +
        '<rect width="1" height="2" x="1" fill="#FFFFFF"/>' +
        '<rect width="1" height="2" x="2" fill="#ED2937"/></svg>';
    }
    if (code === "tlh") {
      // The Empire's flag: red field, the black trefoil - three notched
      // blades 120 degrees apart, one path drawn three times.
      var blade =
        'M15 2.5c2.4 3.2 3 5.4 2.5 7.2L15 8.8 12.5 9.7C12 7.9 12.6 5.7 15 2.5z';
      return '<svg viewBox="0 0 30 18" width="18" height="11" aria-hidden="true">' +
        '<rect width="30" height="18" fill="#B22222"/>' +
        '<path fill="#111111" d="' + blade + '"/>' +
        '<path fill="#111111" d="' + blade + '" transform="rotate(120 15 9)"/>' +
        '<path fill="#111111" d="' + blade + '" transform="rotate(240 15 9)"/></svg>';
    }
    return '<svg viewBox="0 0 60 30" width="18" height="11" aria-hidden="true">' +
      '<clipPath id="i18n-union"><path d="M0,0 v30 h60 v-30 z"/></clipPath>' +
      '<path d="M0,0 v30 h60 v-30 z" fill="#012169"/>' +
      '<path d="M0,0 L60,30 M60,0 L0,30" stroke="#ffffff" stroke-width="6"/>' +
      '<path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#i18n-union)" stroke="#C8102E" stroke-width="4"/>' +
      '<path d="M30,0 v30 M0,15 h60" stroke="#ffffff" stroke-width="10"/>' +
      '<path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></svg>';
  }

  // The language's own name for itself, one per flag button.
  var ENDONYMS = { de: "Deutsch", en: "English", es: "Espa\u00f1ol", fr: "Fran\u00e7ais", it: "Italiano", tlh: "tlhIngan Hol" };

  function endonym(code) {
    return ENDONYMS[code] || ENDONYMS.en;
  }

  // The one open dropdown (or null): opening one closes the rest, and a
  // language switch redraws every copy closed.
  var openSwitch = null;

  function closeSwitch() {
    if (!openSwitch) return;
    var menu = openSwitch.querySelector(".lang-menu");
    var trigger = openSwitch.querySelector(".lang-current");
    if (menu) menu.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
    openSwitch = null;
  }

  // Outside click and Escape act on whichever dropdown is open, so they
  // are wired once against the document, not per redraw.
  var switchWired = false;
  function wireSwitch() {
    if (switchWired || typeof document === "undefined") return;
    switchWired = true;
    document.addEventListener("click", function (ev) {
      if (openSwitch && !openSwitch.contains(ev.target)) closeSwitch();
    });
    document.addEventListener("keydown", function (ev) {
      if (!openSwitch) return;
      if (ev.key !== "Escape" && ev.key !== "Esc") return;
      var trigger = openSwitch.querySelector(".lang-current");
      closeSwitch();
      if (trigger && typeof trigger.focus === "function") trigger.focus();
    });
  }

  /**
   * Draw the language dropdown into every .lang-switch container (topbar,
   * settings dialog, login/register card): a button with the current flag
   * opens a menu with one row per language - its flag plus the endonym, so
   * an unfamiliar flag still says what it is. The row stays one button
   * wide however many languages exist. One class, one code path; every
   * copy repaints together on setLang().
   */
  function renderSwitch() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
    openSwitch = null;
    wireSwitch();
    var boxes = document.querySelectorAll(".lang-switch");
    for (var b = 0; b < boxes.length; b++) {
      var box = boxes[b];
      if (!box || typeof box.appendChild !== "function") continue;
      while (box.firstChild) box.removeChild(box.firstChild);

      var trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "lang-current";
      trigger.setAttribute("aria-haspopup", "true");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-label", t("lang.aria"));
      trigger.title = t("lang.aria");
      trigger.innerHTML = flag(currentCode);

      var menu = document.createElement("div");
      menu.className = "lang-menu";
      menu.hidden = true;
      for (var i = 0; i < CODES.length; i++) {
        var code = CODES[i];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lang-btn" + (code === currentCode ? " active" : "");
        btn.setAttribute("data-lang", code);
        btn.setAttribute("aria-label", endonym(code));
        btn.title = endonym(code);
        btn.innerHTML = flag(code) + "<span>" + endonym(code) + "</span>";
        menu.appendChild(btn);
      }

      /* istanbul ignore next - the handlers are what the click test drives */
      (function (box, menu, trigger) {
        trigger.addEventListener("click", function (ev) {
          ev.stopPropagation();
          var wasOpen = !menu.hidden;
          closeSwitch();
          if (!wasOpen) {
            menu.hidden = false;
            trigger.setAttribute("aria-expanded", "true");
            openSwitch = box;
          }
        });
        // A click may land on the flag or the endonym <span> inside a row.
        menu.addEventListener("click", function (ev) {
          var el = ev.target;
          while (el && el !== menu && !el.getAttribute("data-lang")) {
            el = el.parentNode;
          }
          if (!el || el === menu) return;
          setLang(el.getAttribute("data-lang"));
        });
      })(box, menu, trigger);

      box.appendChild(trigger);
      box.appendChild(menu);
    }
  }

  function setLang(code) {
    if (!LANGS[code]) code = "en";
    currentCode = code;
    try {
      window.localStorage && window.localStorage.setItem(STORAGE_KEY, code);
    } catch (e) {
      /* private mode: the choice simply does not survive the session */
    }
    if (typeof document === "undefined") return;
    syncLangCookie(code);
    if (document.documentElement) document.documentElement.lang = code;
    apply(document);
    renderSwitch();
    if (typeof document.dispatchEvent === "function" &&
        typeof CustomEvent === "function") {
      document.dispatchEvent(new CustomEvent("fxcloud:langchange", {
        detail: code,
      }));
    }
  }

  function init() {
    currentCode = detect();
    if (typeof document === "undefined") return;
    syncLangCookie(currentCode);
    if (document.documentElement) document.documentElement.lang = currentCode;
    apply(document);
    renderSwitch();
  }

  /**
   * Mirror the effective language into a cookie the server can read -
   * `/help` serves the guide from it, so a page with no script still
   * opens in the language the reader is using. localStorage stays the
   * source of truth for the UI itself.
   */
  function syncLangCookie(code) {
    try {
      document.cookie =
        "fxcloud_lang=" + code + "; path=/; max-age=31536000; SameSite=Lax";
    } catch (e) {
      /* private mode: /help just falls back to English */
    }
  }

  // Only self-start in a real document: the Node crypto harness requires
  // this file for t() alone and its fake document has no readyState.
  if (typeof document !== "undefined" && document.readyState) init();

  globalThis.I18N = {
    t: t,
    lang: lang,
    setLang: setLang,
    apply: apply,
    init: init,
    dict: dict,
    flag: flag,
    dateLocale: dateLocale,
    STORAGE_KEY: STORAGE_KEY,
  };
})();
