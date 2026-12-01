# Guida utente fxcloud

Questa guida è per chi *usa* una istanza di fxcloud: come iscriversi,
lavorare con i propri file, condividerli, cifrarli e accedere con una
passkey. Accompagna anche un amministratore nell'unico passaggio di
distribuzione che interessa le passkey (HTTPS dietro un reverse proxy
con `FXCLOUD_ORIGIN`).

Documenti destinati agli sviluppatori:

- [README.md](../README.md) - l'elenco delle funzionalità e la mappa di questa documentazione
- [INSTALL.md](../INSTALL.md) - installazione, tabella di configurazione, unità systemd
- [API.md](../concepts/API.md) - endpoint HTTP e dettagli del protocollo
- [ENCRYPTION.md](../concepts/ENCRYPTION.md) - la progettazione crittografica completa
- [ARCHITECTURE.md](../concepts/ARCHITECTURE.md) - struttura del codice, archiviazione, quote

## Indice

1. [Installazione](#1-installazione)
2. [Il primo account](#2-il-primo-account)
3. [Accesso](#3-accesso)
4. [I tuoi file](#4-i-tuoi-file)
5. [Condivisione](#5-condivisione)
6. [Cartelle di gruppo](#6-cartelle-di-gruppo)
7. [Cestino](#7-cestino)
8. [Quote](#8-quote)
9. [Amministrazione degli utenti](#9-amministrazione-degli-utenti)
10. [Impostazioni del tuo account](#10-impostazioni-del-tuo-account)
11. [Crittografia](#11-crittografia)
12. [Passkey](#12-passkey)
13. [HTTPS dietro un reverse proxy (esempio completo)](#13-https-dietro-un-reverse-proxy-esempio-completo)
14. [WebDAV](#14-webdav)
15. [Risoluzione dei problemi](#15-risoluzione-dei-problemi)

## 1. Installazione

fxcloud è un singolo binario: SQLite e l'interfaccia web sono integrati,
non c'è né un server di database né una dipendenza di runtime.

**Una riga** - installa fxcloud come servente systemd su qualsiasi Linux
con `curl` (come root); rieseguire la stessa riga lo aggiorna:

```bash
curl -fsSL https://raw.githubusercontent.com/floyd54/fxcloud/main/install.sh | sh
```

**Binario precompilato** - ogni versione pubblicata su [GitHub
Releases](https://github.com/floyd54/fxcloud/releases) offre una
compilazione Linux x86_64 completamente statica (~6 MB):

```bash
chmod +x fxcloud-<tag>-x86_64-unknown-linux-musl
FXCLOUD_DATA=/srv/fxcloud ./fxcloud-<tag>-x86_64-unknown-linux-musl
```

**Dai sorgenti**:

```bash
cargo build --release
./target/release/fxcloud      # crea ./data con il database e i blob
```

Apri <http://127.0.0.1:8080>. Per eseguirlo come servente su Linux,
usa l'unità rinforzata di [`deploy/fxcloud.service`](deploy/fxcloud.service) -
il [INSTALL.md](../INSTALL.md#deployment) contiene la procedura passo
passo. Tutti i parametri sono variabili d'ambiente (indirizzo di
binding, porta, cartella dati, limiti legati alle quote, ...); la
tabella completa è nel [INSTALL.md](../INSTALL.md#configuration).

## 2. Il primo account

Su un'istanza nuova, apri l'**Create account**, scegli un nome utente
(3 caratteri o più), un nome visualizzato facoltativo e una password
(8 caratteri o più).

Il **primo account** creato su un'istanza viene attivato subito e ne
diventa l'amministratore. Ogni account creato dopo parte inattivo:
l'iscrizione riesce, ma l'accesso viene rifiutato con l'invito a
contattare l'amministratore fino a quando un account attivo lo attiva
(vedi [Amministrazione degli utenti](#9-amministrazione-degli-utenti)).

## 3. Accesso

La pagina di accesso ha tre schede:

- **Sign in** - nome utente e password.
- **Passkey** - solo il nome utente; l'apparecchio chiede poi un PIN o
  dati biometrici (vedi [Passkey](#12-passkey)).
- **Create account** - l'iscrizione, come sopra.

Le sessioni durano 7 giorni di default (`FXCLOUD_SESSION_TTL`,
scorrevoli durante l'uso).

### Installazione come app

fxcloud si installa come qualsiasi altra app web: in Chrome/Edge usa
**Installa app** nella barra degli indirizzi, su iPhone/iPad Safari
**Condividi > Aggiungi a schermata Home**, su Chrome Android il
**menu > Aggiungi a schermata Home**. L'app si apre poi dalla propria
icona in una finestra senza chrome del browser - stesso account,
stessa sessione, niente da configurare.

Due note oneste: l'installazione è solo un lanciatore (non esiste una
modalità offline - fxcloud è un client del tuo server), e il service
worker che rende possibile l'installazione **non memorizza nulla in
cache** per progetto, così un'app installata mostra sempre esattamente
ciò che il server serve ([ENCRYPTION.md](../concepts/ENCRYPTION.md),
sezione 11).

Subito dopo l'installazione, controlla che JavaScript sia attivo per
l'app: su alcuni apparecchi le app web appena installate partono con
JavaScript **spento** e la finestra di installazione non offre
l'interruttore (segnalato su un Google Pixel). Il sintomo è una pagina
di accesso morta - vedi
[Risoluzione dei problemi](#15-risoluzione-dei-problemi); una pressione
lunga sull'icona > Impostazioni > Java Script risolve.

## 4. I tuoi file

L'esploratore funziona come un gestore di file da scrivania, nel
browser:

- **New file** / **New folder** creano voci nella cartella corrente;
  un nuovo file di testo si apre subito nell'editor integrato (con un
  anteprima Markdown e **Save**).
- **Upload file** / **Upload folder**, oppure trascina e rilascia sulla
  zona di deposito, caricano file o interi alberi di cartelle (sotto-
  cartelle vuote comprese).
- **Show hidden** alterna le voci il cui nome inizia con un punto; la
  scelta è ricordata nel browser.
- Clicca un file per l'anteprima: immagini, video, audio, PDF, HTML e
  testo si aprono in una visuale; i file di testo si aprono
  nell'editor.
- Chiudere l'editor con modifiche non salvate - o passare a un altro
  file con le frecce della galleria - chiede prima, con **Save** come
  predefinito focalizzato (Invio), **Discard** e **Cancel**. Se il
  salvataggio fallisce la visuale resta aperta e la riga di stato
  riporta l'errore: il testo non viene mai chiuso sopra.
- Le caselle di selezione (Maiusc+clic estende su un intervallo)
  aprono la barra di massa: **Download** (tutta la selezione in un
  ZIP), **Move to...**, **Copy to...**, **Share**, **Delete** e
  **Clear**.
- Ogni riga ha anche un menu (Download, Share, Move, Copy, Rename,
  Delete).
- Le righe di cartella mostrano la dimensione ricorsiva; il
  breadcrumb fa scendere nell'albero.

Gli ZIP vengono assemblati alla richiesta con un limite di 1 GiB non
compresso; prendi meno elementi se l'errore lo suggerisce.

### Cronologia delle versioni

Ogni sostituzione di contenuto - il **Save** dell'editor, un `PUT`
WebDAV - conserva i byte sostituiti come versione ripristinabile: un
cattivo salvataggio non è mai la fine di un file. Il menu di riga
**Version history** apre la cronologia del file, dalla più recente,
con ora e dimensione per versione:

- **Download** recupera i byte esatti di quella versione, intervalli
  compresi (un lettore può scorrere una versione come il file attuale).
- **Restore** scambia: la versione scelta diventa il contenuto del file
  e ciò che era attuale diventa la versione più recente - un
  ripristino è esso stesso annullabile.
- **Delete** rimuove una versione con i suoi byte.

Una condivisione in sola lettura vede la cronologia e può scaricare
versioni; modificarla richiede il permesso di scrittura. Le versioni
conservate contano nella quota, e il cestino conserva la cronologia di
un file fino alla sua pulizia. Due limiti in **Impostazioni**
(«Version history») tengono la cronologia sotto controllo: quante
versioni conservare per file, e un'età in giorni - `0` disattiva
l'uno o l'altro. Un controllo in background applica il limite d'età
alla stessa cadenza della pulizia del cestino; il limite di numero si
applica a ogni salvataggio di versione.

### Documenti Office

Se la tua istanza fa girare un motore Office (vedi
[INSTALL.md](../INSTALL.md#office-integration-optional)), i file
office - docx, xlsx, pptx, odt, ods, odp - si aprono in un editor del
browser invece di restare inerti: clicca il file (o **Open in office
editor** nel menu di riga), modifica, chiudi. Il salvataggio rientra
dalle stesse porte di qualsiasi altra scrittura: conta nella quota,
compare nella cronologia delle versioni sopra, ed è rifiutato per i
file cifrati (l'editor integrato se ne occupa). Senza un motore
configurato nulla cambia - le righe si comportano esattamente come
prima.

## 5. Condivisione

Condividi file o cartelle con altri account della stessa istanza:

1. Seleziona uno o più elementi e premi **Share**.
2. Scegli l'utente dal menu a tendina.
3. Spunta i permessi da concedere: **Read**, **Write**, **Create**,
   **Delete** (una quinta casella, Share, è riservata al
   ricondivisione e non ha ancora effetto).
4. Premi **Share**.

Una condivisione compare nell'albero di file dell'altra persona,
contrassegnata con il tuo nome; se il nome è già preso lì, riceve un
suffisso (`Progetti` diventa `Progetti (alice) 2`). Tutto ciò che
creano dentro una cartella condivisa atterra nel *tuo* albero e conta
nella *tua* quota.

Per revocare, riapri la finestra **Share** per l'elemento e premi
**Remove** accanto alla persona.

Quando la [crittografia](#11-crittografia) è attiva da entrambe le
parti, la condivisione trasporta anche una busta di chiave sigillata
alla chiave pubblica dell'altra persona - la sua impronta di chiave è
mostrata nella finestra per poterla confrontare fuori banda prima di
fidarsi dello scambio.

### Link pubblici

Un link pubblico consegna una cartella o un singolo file a chiunque
abbia l'URL - nessun account, nessun accesso. Vive nella propria
sezione **Public link** della finestra di
[Condivisione](#5-condivisione):

1. Scegli cosa possono fare i visitatori: **Read - view and
   download**, **Add - upload only** o **Full - upload, download and
   delete**.
2. Scegli quando scade il link: **30/90 days after last use**
   (scorrevole, il predefinito), **30/90 days after creation** (fisso)
   o **Never**.
3. Facoltativamente digita un'**etichetta** per distinguere i tuoi
   link più tardi.
4. Premi **Create link**. L'URL è mostrato una sola volta, con un
   pulsante **Copy link** - copialo ora. Il server conserva solo un
   hash del gettone e non potrà mai mostrare di nuovo l'URL.

Chi apre il link vede una pagina semplice con il contenuto della
cartella (le cartelle un livello alla volta, i download come allegati)
- nessun accesso, nessun referencer, nessuna indicizzazione. Il link
raggiunge esattamente l'elemento per cui è stato creato e ciò che sta
sotto; nient'altro nel tuo account è esposto.

La sezione elenca anche ogni link che hai creato: etichetta,
preimpostazione, scadenza, ultima visita e contatore di download, con
**Remove** per revocarne uno. La revoca ha effetto immediato - l'URL
risponde *not found* dalla richiesta successiva.

Cose da sapere:

- **Scorrevole vs fisso:** un link scorrevole muore solo dopo il
  numero scelto di giorni *senza* visita, e ogni visita spinge la
  scadenza a una finestra intera. Un link fisso scade esattamente N
  giorni dopo la creazione, per quanto venga aperto. Un link scaduto
  risponde prima "gone" e poi scompare per sempre - non è mai
  riportato in vita da qualcuno che lo riapre.
- **Add e Full sono link di posta scrivibili:** chiunque abbia
  l'URL può mettere file nel *tuo* albero (contano nella *tua* quota).
  Un visitatore **Add** riceve la casella di caricamento e nient'altro
  - non può né elencare né scaricare ciò che c'è dentro, nemmeno i nomi
  dei file. Con **Full** può anche sfogliare ed eliminare nella
  cartella condivisa - le eliminazioni atterrino nel *tuo* cestino, e la
  cartella condivisa stessa non può mai essere eliminata attraverso il
  proprio link. Usa **Read** quando vuoi solo consegnare qualcosa.
- **Solo in chiaro:** un file o cartella cifrato non può essere
  collegato (la section lo spiega in loco), e i file cifrati dentro una
  cartella collegata restano invisibili ai visitatori.
- **Le cartelle di gruppo non possono essere collegate** - è
  l'appartenenza a concedere l'accesso lì.

## 6. Cartelle di gruppo

Una cartella di gruppo appartiene a un *gruppo*, non a una persona: un
lavoro condiviso con la propria quota, un'adesione gestita, e lo
stesso albero per ogni membro. Le cartelle di gruppo portano il nome
del gruppo come distintivo nella tua radice, per restare
distinguibili da una cartella personale dello stesso nome.

**Crearne una.** Un amministratore crea il gruppo stesso (vedi
[Amministrazione degli utenti](#9-amministrazione-degli-utenti): nome,
quota in MiB, e i membri con i loro ruoli - il creatore diventa il suo
primo responsabile). Tu crei poi la radice del gruppo con il pulsante
**New group folder...** in cima alla tua lista di file - proposto solo
nella vista radice, e solo mentre appartieni a un gruppo. Da allora
ogni membro vede quella cartella nella propria radice e lavora tutto
l'albero - caricamento, ridenominazione, spostamento, cestino - senza
condivisioni individuali. Una cartella di gruppo non può essere
condivisa a una persona: è l'appartenenza a concedere l'accesso.

**Quota.** Lo stoccaggio del gruppo è il proprio budget, fissato
dall'amministratore. Le scritture in una cartella di gruppo contano
per il gruppo, mai per la tua quota personale; un gruppo pieno rifiuta
i caricamenti successivi con `507 Insufficient Storage` finché il
budget è alzato o qualcuno libera spazio. I file nel cestino
continuano a contare fino alla loro pulizia.

**Chiavi.** Con la crittografia attiva, un responsabile distribuisce
le chiavi di cartella: apri il menu di riga della radice del gruppo
(la colonna «...») e scegli **Distribute folder keys**, poi avvolgi e
invia a un membro alla volta. Un membro senza chiave vede i nomi dei
file ma non può decifrarne il contenuto, e un membro che non ha
configurato il cifraggio dei file non può ancora riceverne (il
pulsante lo dice). Le chiavi seguono l'appartenenza: rimuovere un
membro rimuove anche le sue buste per quel gruppo.

**Cestino ed eliminazione.** I file di gruppo vanno nel cestino come
ogni altro, e ogni membro vede le righe eliminate del gruppo nel
proprio cestino - ripristino e pulizia sono aperti a ogni membro. Il
gruppo stesso è eliminato da un amministratore una volta vuoto: né
membri, né cartelle.

## 7. Cestino

Nulla viene eliminato immediatamente: **Delete** sposta le voci nel
tuo cestino personale, dove possono essere **Restore**d o **Delete
permanently**. **Empty trash** svuota tutto in una volta.

Un controllo in background rimuove definitivamente le voci cestinate
dopo 30 giorni (`FXCLOUD_TRASH_DAYS`); la lista del cestino mostra la
scadenza di ogni voce, e il contenuto cestinato conta ancora nella tua
quota mentre vi resta.

## 8. Quote

Ogni account ha una quota di stoccaggio - 1 GiB di default, fissata
per account da un amministratore. Ciò che conta è tutto ciò che *tu
possiedi*: i file che hai caricato, le copie che hai fatto, e il
contenuto che altri hanno condiviso *verso te* conta per il
proprietario originale. Superarla produce un chiaro errore `507
Insufficient Storage` nell'interfaccia web e in WebDAV; il tuo
utilizzo attuale è mostrato in **Impostazioni** («Storage: used of
quota»).

## 9. Amministrazione degli utenti

Gli amministratori hanno una voce **User administration** nel menu
dietro il loro nome nella barra superiore. La finestra si apre sulla
scheda **Users**; la scheda **Group folders** accanto contiene
l'amministrazione dei gruppi della
[sezione 6](#6-cartelle-di-gruppo). Sulla scheda Users possono:

- **attivare / disattivare** account (effetto immediato: sessioni e
  WebDAV compresi; un amministratore non può disattivare sé stesso),
- **concedere / revocare il ruolo di amministratore** (l'ultimo
  amministratore attivo non può essere né disattivato né degradato),
- **fissare la quota** per account,
- **reimpostare una password**, il che restituisce una password
  temporanea generata a uso unico per il prossimo accesso
  dell'utente.

Gli account disattivati non possono né accedere né usare WebDAV e
ricevono un 403 con l'invito a contattare l'amministratore. Nome
visualizzato, tema e password *non* sono in questa lista: ogni utente
li cambia da solo in **Impostazioni**.

Gli stessi interruttori restano disponibili direttamente nel database
(nessun riavvio necessario). Su una distribuzione systemd il file è
`/home/fxcloud/data/fxcloud.db`, in sviluppo `./data/fxcloud.db`:

```bash
DB=/home/fxcloud/data/fxcloud.db

# panoramica
sqlite3 "$DB" "SELECT id, username, is_active, is_admin, quota_bytes FROM users ORDER BY id;"

# attivare / disattivare (effetto immediato: sessioni + WebDAV compresi)
sqlite3 "$DB" "UPDATE users SET is_active = 1 WHERE username = 'max';"
sqlite3 "$DB" "UPDATE users SET is_active = 0 WHERE username = 'max';"

# ruolo di amministratore
sqlite3 "$DB" "UPDATE users SET is_admin = 1 WHERE username = 'max';"

# quota (byte; 1073741824 = 1 GiB, il predefinito di ogni account)
sqlite3 "$DB" "UPDATE users SET quota_bytes = 2147483648 WHERE username = 'alice';"
```

## 10. Impostazioni del tuo account

Il menu dietro il tuo nome nella barra superiore apre **Impostazioni**:

- **Account** - nome utente, membro dal, spazio usato sulla quota.
- **Nome visualizzato** - modificabile da te, mostrato agli altri.
- **Tema** - Chiaro o Scuro.
- **Password** - cambiala; la password attuale viene chiesta prima.
- **Passkey** - gestisci i tuoi apparecchi di accesso (vedi sotto).

## 11. Crittografia

fxcloud può cifrare i file **nel tuo browser** prima che lascino il
tuo apparecchio: il server memorizza testo cifrato e una chiave
avvolta, e può comunque vedere nomi, dimensioni e condivisioni - è ciò
di cui un servizio di stoccaggio ha bisogno. La progettazione completa
(modello di minaccia, gerarchia delle chiavi, le DECISIONI) è in
[ENCRYPTION.md](../concepts/ENCRYPTION.md); questa è la vista
dell'utente:

- Il distintivo nella barra superiore mostra lo stato: **Encrypt
  uploads** (non ancora configurato), **Unencrypted** o **Encrypted**.
- Attivandolo, scegli tra **Use my fxcloud login password** (il
  predefinito) e **Choose a separate passphrase**.
- Ti viene mostrata allora una **chiave di recupero** (64 cifre
  esadecimali). Salvala: è l'unico modo per rientrare nei tuoi file se
  la passphrase viene dimenticata.
- Le chiavi vivono solo nella memoria della scheda corrente - un
  ricaricamento ti riporta a **Unencrypted**, e il pannello di
  sblocco richiede di nuovo la passphrase.
- Con la crittografia attiva, i caricamenti sono cifrati, gli scarica-
  menti e le anteprime sono decifrati nel browser, e la condivisione
  trasporta la busta di chiave descritta sopra. I client desktop WebDAV
  non cifrano: i file cifrati ci appaiono come testo cifrato e non
  possono essere scritti attraverso di essi.

### Sblocco automatico: aprire senza la passphrase

**Impostazioni > Account > Auto-unlock** è un interruttore che viaggia
con il tuo account: una volta che un apparecchio ha sbloccato una
volta, quel browser conserva una chiave di apparecchio casuale con la
tua chiave di account avvolta (`localStorage`, mai la tua password) e
ogni apertura successiva - ricaricamento, nuova scheda, accesso con
password **o passkey** - parte sbloccata. La passphrase è chiesta solo
una volta in più per apparecchio, nell'unico momento deliberato: tu
che passi il distintivo da **Unencrypted** a **Encrypted** dentro una
scheda viva. Un apparecchio nuovo chiede una volta, poi anche lui è
silenzioso. **Off** elimina lo sblocco memorizzato e torna al
comportamento stretto: le chiavi vivono solo nella scheda corrente. Il
compromesso, apertamente: chiunque possa leggere questo profilo di
browser per intero ottiene le chiavi di questo account su questo
apparecchio - ed è perché l'interruttore è spento di default
(ENCRYPTION.md 5.7, DECISION 7).

### Cifrare i file esistenti

**Impostazioni > Account > Encrypt existing files** percorre tutto
l'albero in questo browser, cifra ogni file in chiaro che trova e butta
la cronologia delle versioni di ogni file - quella cronologia *è* il
chiaro. La finestra mostra `i of n`, può essere annullata in qualsiasi
momento, e riprende da dove si è fermata: rieseguire salta tutto ciò
che è già cifrato. Quando la quota si riempie va in pausa con il
messaggio di quota e offre **Continue after freeing space**. Il menu di
riga di una cartella ha la stessa azione per quel solo sottoalbero
(**Encrypt folder now...**).

### Zone di crittografia

Il menu di riga di una cartella (**Encryption zone: on/off**) la
segna come zona: i nuovi file e i salvataggi sotto di essa pretendono
la passphrase anche quando il distintivo dice **Unencrypted**, così
quella cartella resta cifrata mentre il resto dell'account resta
compatibile WebDAV. Solo il proprietario (o il responsabile di un
gruppo) può cambiare il contrassegno, i discendenti lo ereditano
automaticamente, e copiare una cartella non lo trasporta - rimettetelo
sulla copia.

### Chiave di recupero: mostrarla di nuovo o emetterne una nuova

**Impostazioni > Account** ha una sezione **Recovery key**: inserisci
la passphrase di stoccaggio e **Show recovery key** la mostra di nuovo
(64 cifre esadecimali, con **Download**), oppure **Issue a new one**
genera una chiave nuova dietro una conferma - la vecchia chiave smette
di funzionare nel momento in cui la nuova è memorizzata. Una passphrase
sbagliata non arriva mai fin lì. Gli account configurati prima di
questa versione non hanno una copia memorizzata e rispondono "issue
one here"; la loro prima riemissione attiva anche la visualizzazione.

## 12. Passkey

Una passkey ti fa accedere con un PIN o dati biometrici invece di una
password. fxcloud usa FIDO2/WebAuthn username-first con ES256 e
richiede la verifica utente (un gesto PIN o biometrico, non solo un
tocco).

**Aggiungerne una:** apri **Impostazioni**, **Passkey**, premi **Add
passkey**, dagli un nome (per esempio "telefono", "chiave di
sicurezza") e conferma con il tuo apparecchio. L'elenco mostra i tuoi
apparecchi con il loro ultimo uso; ognuno può essere **Rename**d o
**Remove**d. Rimuovere l'ultimo è permesso - la tua password continua a
funzionare, e un apparecchio perso può essere tagliato fuori
immediatamente.

**Accedere:** passa alla scheda **Passkey** sulla pagina di accesso,
inserisci il tuo nome utente e conferma con il PIN o la biometria
dell'apparecchio. Un nome utente sconosciuto e un account senza
passkey ricevono la stessa risposta: la finestra non rivela chi ha un
account.

Requisiti:

- Un **contesto sicuro**: i browser espongono le passkey solo su HTTPS
  o su `localhost`. Su HTTP semplice a un indirizzo LAN l'interfaccia
  dice che il browser le blocca.
- La passkey è legata all'origine e al nome host sotto cui è stata
  creata. Se la tua istanza è servita sotto un URL, quell'URL deve
  essere annunciato a fxcloud con `FXCLOUD_ORIGIN` - la sezione
  successiva mostra come, e com'è l'errore quando manca.

### Dentro un'app Android nativa: il muro "questa app non supporta le passkey"

L'accesso **sul web** funziona con ogni browser e gestore di password -
WebAuthn puro, nulla di ciò che segue si applica. L'app fxcloud **non**
offre l'accesso con passkey (è stata costruita e poi rimossa - la
ragione è esattamente la botola qui sotto); qualsiasi app nativa che
ci provi passa dal Credential Manager della piattaforma, e quel
sentiero ha una botola su cui tutta l'industria inciampa da novembre
2025:

1. L'app chiede al gestore di credenziali dell'apparecchio (Bitwarden
   contro il tuo Vaultwarden, Google Password Manager, ...) una
   passkey.
2. Prima di rilasciarla, il gestore deve provare che l'*app* ha il
   diritto di usare le passkey di questo dominio. L'app Android di
   Bitwarden lo fa tramite la **Digital Asset Links API di Google** -
   il controllo raccomandato dalla stessa documentazione del gestore
   di credenziali di Google. È una ricerca su un file *pubblico*:
   nessuna chiave, nessuna password, nessun materiale di passkey lascia
   mai il tuo gestore di password, self-hosted o no.
3. Quella API recupera `https://<host>/.well-known/assetlinks.json`
   **senza seguire le ridirezioni** e in pratica con la forma
   DNS-radice dell'host (`https://<host>.`).
4. Rispondi a una delle due richieste con una ridirezione o un 404 -
   un vhost che semplicemente non conosce il nome con il punto finale
   basta - e il gestore rifiuta con un messaggio generico:

   > "Diese App unterstützt keine Passkeys" / "Passkeys are not
   > supported for this app"

Tutto il resto può essere perfetto - file presente, JSON valido,
impronte dei certificati corrette - il controllo fallisce comunque.

**Questo non è un tuo errore e non è di fxcloud.** Revolut ha vissuto
con esattamente questo errore per mesi (bitwarden/android#6164,
novembre 2025 - luglio 2026), il tracker di Google porta ancora il bug
(issue 460172858), e Bitwarden ha pubblicato un contorno poi lo ha
ritirato perché la corrispondenza stretta è ciò che dice la
specifica. Nessuno dovrebbe spiegare una stranezza di un'API Google ai
propri utenti - questa sezione esiste perché tu possa inoltrarla invece
di scriverla tu stesso.

**Operatori - la lista che accontenta ogni gestore:**

- `/.well-known/assetlinks.json` risponde **direttamente** con `200` e
  `Content-Type: application/json` - nessuna ridirezione da nessuna
  parte sull'URL **https** (l'API DAL rifiuta di seguirne una).
- Lo stesso URL risponde con il **punto finale** nell'host:
  `https://your.domain./.well-known/assetlinks.json`. Con nginx, una
  riga nello stesso blocco server:
  `server_name your.domain your.domain.;` - in una configurazione
  proxy è quasi sempre il proxy davanti a fxcloud, non fxcloud stesso.
- Il file elenca **ogni certificato che può firmare una compilazione
  installata**: chiave di debug locale, chiave dell'APK di release, e
  sotto Play App Signing sia la chiave classica di Google sia quella
  post-quantistica. Una dichiarazione per impronta: alcuni
  verificatori leggono solo la prima voce.

**Utenti arrivati qui dall'errore:** nulla sul tuo telefono può
riparare questo - l'operatore della tua istanza applica la lista qui
sopra. L'interfaccia web nel frattempo ti connette con la stessa
passkey. Dopo la correzione dell'operatore, lascia un momento al
verdetto memorizzato nella cache di Google (dieci minuti a un giorno)
prima di riprovare nell'app.

**Passkey legate all'apparecchio («This device»)** sono create e usate
dal browser ma non sono sempre proposte alle app native dal gestore -
osservato con Google Password Manager, dove tali chiavi non appaiono
mai nella lista delle passkey e all'app viene detto "no sign-in
available". Se il foglio di creazione non offre nemmeno lo stoccaggio
account (solo "this device", "altro apparecchio", NFC/USB), le passkey
di app native sono semplicemente indisponibili su quell'apparecchio:
usa l'interfaccia web, che gestisce ogni passkey che l'apparecchio può
contenere.

**Sul girare senza Google:** il sentiero Bitwarden/Vaultwarden invia a
Google solo la ricerca di file pubblico descritta sopra - le tue chiavi
restano sul tuo server. I gestori che recuperano il file da soli
(Google Password Manager lo fa) funzionano anche senza il punto
finale, ma allora le passkey vivono nel magazzino di quel gestore. Se
il tuo principio è "i miei dati restano con me" - e se leggi fxcloud,
lo è - correggi invece la riga del proxy: una riga, e tutto il resto
resta tuo.

## 13. HTTPS dietro un reverse proxy (esempio completo)

fxcloud parla HTTP semplice, è un reverse proxy a terminare il TLS
davanti a lui. Le passkey sono la ragione per cui serve un'impostazione
in più: WebAuthn lega ogni passkey al `scheme://host[:port]` esatto
sotto cui è stata creata, e il browser invia il suo `Origin` a ogni
richiesta di passkey. fxcloud confronta quell'header con l'origine che
deduce dallo scheme inoltrato e da `Host` - e, dietro un proxy che
riscrive `Host` o non inoltra lo scheme, i due discordano.

Il sintomo è questo errore, nell'aggiungere o usare una passkey:

```
bad request: Origin does not match this server's address - set
FXCLOUD_ORIGIN to the URL users open it under
```

La correzione è una sola variabile d'ambiente: di' a fxcloud l'URL
sotto cui gli utenti lo aprono davvero. Esempio completo con nginx su
`cloud.example.com` e fxcloud sullo stesso host, porta 8080:

**1. fxcloud** (unità systemd, o la shell per un test rapido):

```bash
FXCLOUD_BIND=127.0.0.1 FXCLOUD_PORT=8080 \
FXCLOUD_SECURE_COOKIE=1 \
FXCLOUD_ORIGIN=https://cloud.example.com \
./fxcloud
```

Nel file di unità fornito (`deploy/fxcloud.service`) le stesse due
righe, commentate, attendono nella sezione environment:

```ini
# Attivare quando si serve in HTTPS dietro un reverse proxy che termina il TLS:
# Environment=FXCLOUD_SECURE_COOKIE=1
# L'URL esatto sotto cui gli utenti aprono fxcloud - richiesto per le passkey
# quando un proxy riscrive Host o termina il TLS (p. es. https://cloud.example.com):
# Environment=FXCLOUD_ORIGIN=https://cloud.example.com
```

**2. nginx** termina il TLS e inoltra:

```nginx
server {
    listen 443 ssl;
    server_name cloud.example.com;

    client_max_body_size 10G;   # da mantenere in linea con FXCLOUD_MAX_UPLOAD_MB

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
        proxy_buffering off;
    }
}
```

**3. Riavvia fxcloud** (dopo aver modificato l'unità:
`sudo systemctl daemon-reload && sudo systemctl restart fxcloud`).

Regole per il valore di `FXCLOUD_ORIGIN`:

- Deve eguagliare ciò che la barra degli indirizzi mostra come origine:
  scheme, host, e porta se non è quella di default dello scheme (443
  per https, 80 per http) - e **nessuna barra obliqua finale**, nessun
  percorso.
- Se gli utenti raggiungono l'istanza con più nomi, le passkey
  funzionano sotto quello configurato qui; scegli l'URL canonico.
- Riguarda solo WebAuthn. Tutto il resto continua a funzionare con gli
  header di proxy del blocco nginx sopra, e impostarlo è innocuo quando
  nessun proxy è in gioco.

Senza `FXCLOUD_ORIGIN`, fxcloud deduce l'origine per richiesta da
`X-Forwarded-Proto` (o `FXCLOUD_SECURE_COOKIE`) più `Host`, il che è
corretto quando il proxy li trasmette entrambi invariati - e sbagliato
nel momento in cui non lo fa.

## 14. WebDAV

fxcloud parla WebDAV a **`/dav/`** con autenticazione HTTP Basic (il
tuo nome utente fxcloud + password; le passkey sono riservate al web).
Il percorso dopo `/dav/` è relativo alla tua cartella personale:

```bash
rclone config    # tipo: webdav, url: https://tuo-host/dav/, user/pass
rclone lsd remote:

# Windows "Connetti unità di rete" / macOS Finder "Connetti al server" -> /dav/
```

Gli account disattivati ricevono 403, le violazioni di quota 507. I
file cifrati appaiono come testo cifrato e non possono essere scritti
da un client desktop (vedi
[Crittografia](#11-crittografia)); l'interfaccess web è la porta di
entrata e di uscita per quelli.

## 15. Risoluzione dei problemi

**«Diese App unterstützt keine Passkeys» / «Passkeys are not supported
for this app»** accedendo dall'app Android: il gestore di credenziali
dell'apparecchio non ha potuto verificare l'app contro il file
assetlinks del tuo dominio (l'API DAL di Google, le ridirezioni e i
punti finali - la [sezione 12](#12-passkey) ha tutta la storia e la
lista per l'operatore). In attesa della correzione, l'interfaccia web
ti connette con la stessa passkey.

**«Origin does not match this server's address - set FXCLOUD_ORIGIN
...»** aggiungendo o usando una passkey: l'URL sotto cui gli utenti
aprono fxcloud differisce da ciò che fxcloud deduce dagli header di
proxy. Imposta `FXCLOUD_ORIGIN` come nella
[sezione 13](#13-https-dietro-un-reverse-proxy-esempio-completo) e
riavvia.

**L'interfaccia delle passkey dice che il browser blocca le passkey**:
sei su HTTP semplice (o su un indirizzo IP) invece di HTTPS o
localhost - i browser espongono le passkey solo in un contesto sicuro.
Servi fxcloud in HTTPS.

**«Account created. It has to be activated before you can sign in»**:
previsto per ogni account dopo il primo - un amministratore lo attiva
in **User administration**.

**«account is not activated yet - ask an administrator to activate
it»** accedendo o via WebDAV: stessa causa, questa volta su un account
esistente.

**507 «storage quota exceeded: X of Y used»**: la tua quota è piena -
svuota il cestino (continua a contare), elimina file, o chiedi a un
amministratore di alzare la quota.

**I file cifrati non si aprono**: la passphrase di stoccaggio non è
sbloccata in questa scheda (le chiavi vivono solo nella memoria della
scheda) - usa il pannello di sblocco; se la passphrase è dimenticata,
la chiave di recupero della configurazione la recupera.

**Le scritture dei client di sincronizzazione falliscono sui file
cifrati**: i client desktop non cifrano; WebDAV serve quei file come
testo cifrato, in sola lettura. Usa l'interfaccia web per il contenuto
cifrato.

**La pagina di accesso è morta: le schede Passkey / Create account non
reagiscono, la pagina mostra l'inglese malgrado il tuo browser sia in
italiano, e l'invio restituisce semplicemente il modulo senza alcun
errore**: JavaScript è spento per fxcloud. Su alcuni apparecchi questo
è il predefinito per le app web appena installate e la finestra di
installazione non offre l'interruttore (segnalato su un Google Pixel;
un Samsung non offriva affatto l'impostazione) - lo script della pagina
è ciò che collega le schede e intercetta il modulo, senza di esso il
browser ricade su un semplice ricaricamento. Correzione: pressione lunga
sull'icona fxcloud, apri **Impostazioni**, attiva **JavaScript** (o
Chrome > Impostazioni > Impostazioni dei siti > JavaScript), riapri
l'app. Una causa diversa con sovrapposizione parziale: se le schede
reagiscono e la pagina è nella tua lingua ma l'accesso continua a
tornare al modulo,, è il cookie di sessione a essere scartato -
controlla che la barra degli indirizzi dica `https://` e cancella i
dati del sito nelle impostazioni del browser.