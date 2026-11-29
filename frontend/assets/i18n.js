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

    // dropzone (three pieces around the <strong>)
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

    // dropzone (three pieces around the <strong>)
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

    // dropzone (three pieces around the <strong>)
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

    // dropzone (three pieces around the <strong>)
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
  var LANGS = { de: DE, en: EN, fr: FR, tlh: TLH };
  var CODES = ["de", "en", "fr", "tlh"];
  var STORAGE_KEY = "fxcloud.lang";
  var currentCode = "en";

  function dict(code) {
    return LANGS[code] || EN;
  }

  function lang() {
    return currentCode;
  }

  /** Locale tag for date/number formatting, or undefined for the browser's. */
  var LOCALES = { de: "de-DE", fr: "fr-FR" }; // tlh has no Intl locale: browser default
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
   * The flags, drawn as inline SVG: three stripes for Germany, a
   * tricolore for French, a simplified Union Jack for English.
   * Deliberately not emoji - Windows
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
  var ENDONYMS = { de: "Deutsch", en: "English", fr: "Fran\u00e7ais", tlh: "tlhIngan Hol" };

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
