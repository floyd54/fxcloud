# Guide utilisateur fxcloud

Ce guide s'adresse aux personnes qui *utilisent* une instance fxcloud :
comment s'inscrire, travailler avec vos fichiers, les partager, les chiffrer
et se connecter avec une passkey. Il emmène aussi un administrateur à travers
l'étape de déploiement unique qui intéresse les passkeys (HTTPS derrière un
reverse proxy avec `FXCLOUD_ORIGIN`).

Documents destinés aux développeurs :

- [README.md](../README.md) - la liste des fonctionnalités et la carte de cette documentation
- [INSTALL.md](../INSTALL.md) - installation, tableau de configuration, unité systemd
- [API.md](../concepts/API.md) - points d'accès HTTP et détails du protocole
- [ENCRYPTION.md](../concepts/ENCRYPTION.md) - la conception cryptographique complète
- [ARCHITECTURE.md](../concepts/ARCHITECTURE.md) - structure du code, stockage, quotas

## Sommaire

1. [Installation](#1-installation)
2. [Premier compte](#2-premier-compte)
3. [Connexion](#3-connexion)
4. [Vos fichiers](#4-vos-fichiers)
5. [Partage](#5-partage)
6. [Dossiers de groupe](#6-dossiers-de-groupe)
7. [Corbeille](#7-corbeille)
8. [Quotas](#8-quotas)
9. [Administration des utilisateurs](#9-administration-des-utilisateurs)
10. [Paramètres du compte](#10-parametres-du-compte)
11. [Chiffrement](#11-chiffrement)
12. [Passkeys](#12-passkeys)
13. [HTTPS derrière un reverse proxy (exemple détaillé)](#13-https-derriere-un-reverse-proxy-exemple-detaille)
14. [WebDAV](#14-webdav)
15. [Dépannage](#15-depannage)

## 1. Installation

fxcloud est un binaire unique : SQLite et l'interface web sont intégrés, il n'y
a ni serveur de base de données ni dépendance d'exécution.

**Une ligne** - installe fxcloud en service systemd sur n'importe quel Linux
avec `curl` (en root) ; relancer la même ligne le met à jour :

```bash
curl -fsSL https://raw.githubusercontent.com/floyd54/fxcloud/main/install.sh | sh
```

**Binaire précompilé** - chaque version publiée sur [GitHub
Releases](https://github.com/floyd54/fxcloud/releases) fournit une compilation
Linux x86_64 entièrement statique (~6 Mo) :

```bash
chmod +x fxcloud-<tag>-x86_64-unknown-linux-musl
FXCLOUD_DATA=/srv/fxcloud ./fxcloud-<tag>-x86_64-unknown-linux-musl
```

**À partir des sources** :

```bash
cargo build --release
./target/release/fxcloud      # crée ./data avec la base et les blobs de fichiers
```

Ouvrez <http://127.0.0.1:8080>. Pour l'exécuter comme service sous Linux,
utilisez l'unité durcie de [`deploy/fxcloud.service`](deploy/fxcloud.service) -
le [INSTALL.md](../INSTALL.md#deployment) donne la procédure pas à pas. Tous les
paramètres sont des variables d'environnement (adresse de liaison, port,
répertoire de données, limites liées au quota, ...) ; le tableau complet se
trouve dans [INSTALL.md](../INSTALL.md#configuration).

## 2. Premier compte

Sur une instance neuve, ouvrez l'onglet **Create account**, choisissez un nom
d'utilisateur (3 caractères ou plus), un nom affiché facultatif et un mot de
passe (8 caractères ou plus).

Le **premier compte** créé sur une instance est activé immédiatement et devient
son administrateur. Tout compte créé ensuite démarre inactif : l'inscription
réussit, mais la connexion est refusée avec l'invitation de contacter
l'administrateur jusqu'à ce qu'un compte actif l'active (voir
[Administration des utilisateurs](#9-administration-des-utilisateurs)).

## 3. Connexion

La page de connexion comporte trois onglets :

- **Sign in** - nom d'utilisateur et mot de passe.
- **Passkey** - nom d'utilisateur seulement ; l'appareil demande ensuite un
  code PIN ou des données biométriques (voir [Passkeys](#12-passkeys)).
- **Create account** - l'inscription, comme ci-dessus.

Les sessions durent 7 jours par défaut (`FXCLOUD_SESSION_TTL`, glissantes
pendant l'utilisation).

### Installer comme application

fxcloud s'installe comme toute autre application web : dans Chrome/Edge
utilisez **Installer l'application** dans la barre d'adresse, sur iPhone/iPad
Safari **Partager > Ajouter à l'écran d'accueil**, sur Chrome Android le
**menu > Ajouter à l'écran d'accueil**. L'application s'ouvre ensuite depuis
son propre icône, dans une fenêtre sans chrome de navigateur - même compte,
même session, rien à configurer.

Deux notes honnêtes : l'installation n'est qu'un lanceur (il n'y a pas de mode
hors ligne - fxcloud est un client de votre serveur), et le service worker qui
rend l'installation possible **ne met rien en cache** par conception, si bien
qu'une application installée affiche toujours exactement ce que le serveur
sert ([ENCRYPTION.md](../concepts/ENCRYPTION.md), section 11).

Juste après l'installation, vérifiez que JavaScript est activé pour
l'application : sur certains appareils les applications web fraîchement
installées démarrent avec JavaScript **désactivé** et la boîte de dialogue
d'installation n'offre aucun interrupteur (signalé sur un Google Pixel). Le
symptôme est une page de connexion morte - voir
[Dépannage](#15-depannage) ; un appui long sur l'icône > Paramètres > Java
Script répare tout.

## 4. Vos fichiers

L'explorateur de fichiers fonctionne comme un gestionnaire de fichiers de
bureau, dans le navigateur :

- **New file** / **New folder** créent des entrées dans le dossier courant ; un
  nouveau fichier texte s'ouvre directement dans l'éditeur intégré (avec un
  aperçu Markdown et **Save**).
- **Upload file** / **Upload folder**, ou glisser-déposer sur la zone de dépôt,
  importent des fichiers ou des arbres de dossiers entiers (sous-dossiers vides
  compris).
- **Show hidden** bascule les entrées dont le nom commence par un point ; le
  choix est mémorisé dans votre navigateur.
- Cliquez sur un fichier pour l'aperçu : images, vidéo, audio, PDF, HTML et
  texte s'ouvrent dans une visionneuse ; les fichiers texte s'ouvrent dans
  l'éditeur.
- Fermer l'éditeur avec des modifications non enregistrées - ou passer à un
  autre fichier avec les flèches de la galerie - demande d'abord confirmation,
  avec **Save** comme défaut focalisé (Entrée), **Discard** et **Cancel**. Si
  l'enregistrement échoue, la visionneuse reste ouverte et la ligne d'état
  affiche l'erreur : le texte n'est jamais fermé par-dessus.
- Les cases à cocher (Maj+clic étend sur une plage) donnent la barre de
  sélection : **Download** (toute la sélection en un seul ZIP), **Move to...**,
  **Copy to...**, **Share**, **Delete** et **Clear**.
- Chaque ligne a aussi un menu (Download, Share, Move, Copy, Rename, Delete).
  les lignes de dossier affichent leur taille récursive ; le fil d'Ariane vous
  fait descendre dans l'arbre.

Les téléchargements ZIP sont assemblés à la demande et limités à 1 Go non
compressé ; choisissez moins d'éléments si l'erreur vous y invite.

### Historique des versions

Tout remplacement de contenu - **Save** de l'éditeur, un `PUT` WebDAV - conserve
les octets remplacés sous forme de version restaurable : une mauvaise
enregistrement n'est jamais la fin d'un fichier. Le menu de ligne **Version
history** ouvre l'historique du fichier, du plus récent au plus ancien, avec
l'heure et la taille par version :

- **Download** récupère les octets exacts de cette version, plages comprises
  (un lecteur peut se déplacer dans une version comme dans le fichier actuel).
- **Restore** échange : la version choisie devient le contenu du fichier et ce
  qui était actuel devient la version la plus récente - une restauration est
  elle-même annulable.
- **Delete** supprime une version avec ses octets.

Un partage en lecture seule voit l'historique et peut télécharger des versions ;
le modifier exige la permission d'écriture. Les versions conservées comptent
dans votre quota, et la corbeille garde l'historique d'un fichier jusqu'à sa
purge définitive. Deux limites dans **Settings** (« Version history »)
maîtrisent l'historique : combien de versions conserver par fichier, et un âge
en jours - `0` désactive l'une ou l'autre. Un balayage d'arrière-plan applique
la limite d'âge au même rythme que la purge de la corbeille ; la limite de
nombre s'applique à chaque enregistrement de version.

### Documents Office

Si votre instance fait tourner un moteur Office (voir
[INSTALL.md](../INSTALL.md#office-integration-optional)), les fichiers Office -
docx, xlsx, pptx, odt, ods, odp - s'ouvrent dans un éditeur de navigateur au
lieu de rester inertes : cliquez sur le fichier (ou **Open in office editor**
dans le menu de ligne), modifiez, fermez. L'enregistrement repasse par les mêmes
portes que toute autre écriture : il compte dans le quota, apparaît dans
l'historique des versions ci-dessus, et est refusé pour les fichiers chiffrés
(l'éditeur intégré les gère). Sans moteur configuré rien ne change - les lignes
se comportent exactement comme avant.

## 5. Partage

Partagez des fichiers ou des dossiers avec d'autres comptes de la même instance :

1. Sélectionnez un ou plusieurs éléments et appuyez sur **Share**.
2. Choisissez l'utilisateur dans la liste déroulante.
3. Cochez les permissions à accorder : **Read**, **Write**, **Create**,
   **Delete** (une cinquième case, Share, est réservée au sous-partage et n'a
   encore aucun effet).
4. Appuyez sur **Share**.

Un partage apparaît dans l'arbre de fichiers de l'autre personne, marqué de
votre nom ; si le nom est déjà pris là-bas, il reçoit un suffixe (`Projekte`
devient `Projekte (alice) 2`). Tout ce qu'ils créent à l'intérieur d'un dossier
partagé atterrit dans *votre* arbre et compte dans *votre* quota.

Pour révoquer, rouvrez la boîte de dialogue **Share** pour l'élément et appuyez
sur **Remove** à côté de la personne.

Quand le [chiffrement](#11-chiffrement) est activé des deux côtés, le partage
transporte aussi une enveloppe de clé scellée à la clé publique de
l'autre personne - leur empreinte de clé est affichée dans la boîte de
dialogue pour que vous puissiez la comparer hors ligne avant de faire confiance
à l'échange.

### Liens publics

Un lien public remet un dossier ou un fichier unique à quiconque a l'URL -
sans compte, sans connexion. Il vit dans sa propre section **Public link** de
la boîte de dialogue [Partage](#5-partage) :

1. Choisissez ce que les visiteurs peuvent faire : **Read - view and
   download**, **Add - upload only** ou **Full - upload, download and
   delete**.
2. Choisissez l'expiration du lien : **30/90 days after last use** (glissante,
   par défaut), **30/90 days after creation** (fixe) ou **Never**.
3. Saisissez éventuellement un **Label** pour différencier vos liens plus tard.
4. Appuyez sur **Create link**. L'URL est affichée une seule fois, avec un
   bouton **Copy link** - copiez-la maintenant. Le serveur ne garde qu'un
   hachage du jeton et ne pourra jamais réafficher l'URL.

Quiconque ouvre le lien voit une page simple avec le contenu du dossier (les
dossiers niveau par niveau, les téléchargements en pièces jointes) - sans
connexion, sans referers, sans indexation par les moteurs de recherche. Le lien
atteint exactement l'élément pour lequel il a été créé et tout ce qu'il y a
en dessous ; rien d'autre dans votre compte n'est exposé.

La section liste aussi tous les liens que vous avez créés : label, préréglage,
échéance, dernière visite et nombre de téléchargements, avec **Remove** pour en
révoquer un. La révocation prend effet immédiatement - l'URL répond *not found*
dès la requête suivante.

À savoir :

- **Glissante vs fixe :** un lien glissante ne meurt qu'après le nombre de
  jours choisi *sans* visite, et chaque visite repousse l'échéance d'une
  fenêtre complète. Un lien fixe expire exactement N jours après sa création,
  quelle que soit la fréquence d'ouverture. Un lien expiré répond d'abord
  « gone » puis disparaît définitivement peu après - il n'est jamais
  ressuscité par une nouvelle ouverture.
- **Add et Full sont des liens boîte aux lettres écriturables :** quiconque a
  l'URL peut déposer des fichiers dans *votre* arbre (ils comptent dans *votre*
  quota). Un visiteur **Add** reçoit la boîte d'import et rien d'autre - il ne
  peut ni lister ni télécharger ce qu'il y a à l'intérieur, pas même les noms
  de fichiers. Avec **Full**, il peut aussi parcourir et supprimer dans le
  dossier partagé - les suppressions atterrissent dans *votre* corbeille, et le
  dossier partagé lui-même ne peut jamais être supprimé par son propre lien.
  Utilisez **Read** quand vous voulez seulement distribuer quelque chose.
- **Plaintext only :** un fichier ou dossier chiffré ne peut pas être lié (la
  section l'explique sur place), et les fichiers chiffrés dans un dossier lié
  restent invisibles aux visiteurs.
- **Les dossiers de groupe ne peuvent pas être liés** - c'est l'appartenance
  qui y donne l'accès.

## 6. Dossiers de groupe

Un dossier de groupe appartient à un *groupe*, pas à une personne : un espace
de travail partagé avec son propre quota, une adhésion gérée, et le même arbre
pour chaque membre. Les dossiers de groupe portent le nom du groupe comme
badge dans votre racine, pour rester distinguishables d'un dossier personnel du
même nom.

**En créer un.** Un administrateur crée le groupe lui-même (voir
[Administration des utilisateurs](#9-administration-des-utilisateurs) : nom,
quota en Mio, et les membres avec leurs rôles - le créateur devient son premier
gestionnaire). Vous créez ensuite la racine du groupe vous-même avec le bouton
**New group folder...** en haut de votre liste de fichiers - proposé seulement
dans la racine, et seulement pendant que vous appartenez à un groupe. Dès lors
chaque membre voit ce dossier dans sa racine et travaille tout l'arbre -
import, renommage, déplacement, corbeille - sans aucun partage individuel. Un
dossier de groupe ne peut pas être partagé à une personne : c'est
l'appartenance qui donne l'accès.

**Quota.** Le stockage du groupe est son propre budget, fixé par
l'administrateur. Les écritures dans un dossier de groupe comptent pour le
groupe, jamais pour votre quota personnel ; un groupe plein refuse les imports
suivants avec `507 Insufficient Storage` jusqu'à ce que le budget soit relevé ou
que quelqu'un libère de l'espace. Les fichiers dans la corbeille continuent de
compter jusqu'à leur purge.

**Clés.** Avec le chiffrement activé, un gestionnaire distribue les clés de
dossier : ouvrez le menu de ligne de la racine du groupe (la colonne « ... »)
et choisissez **Distribute folder keys**, puis enveloppez et envoyez à un membre
à la fois. Un membre sans clé voit les noms de fichiers mais ne peut pas
déchiffrer le contenu, et un membre qui n'a pas configuré le chiffrement de
fichiers n'en peut pas encore recevoir (le bouton le dit). Les clés suivent
l'appartenance : retirer un membre retire aussi ses enveloppes pour ce groupe.

**Corbeille et suppression.** Les fichiers de groupe vont dans la corbeille
comme les autres, et chaque membre voit les lignes jetées du groupe dans sa
propre corbeille - restauration et purge sont ouvertes à tout membre. Le groupe
lui-même est supprimé par un administrateur une fois vide : plus de membres,
plus de dossiers.

## 7. Corbeille

Rien n'est supprimé immédiatement : **Delete** déplace les entrées dans votre
corbeille personnelle, où elles peuvent être **Restore**d ou **Delete
permanently**. **Empty trash** vide tout d'un coup.

Un balayage d'arrière-plan supprime définitivement les entrées jetées après
30 jours (`FXCLOUD_TRASH_DAYS`) ; la liste de la corbeille affiche l'échéance de
chaque entrée, et le contenu jeté compte toujours dans votre quota tant qu'il y
reste.

## 8. Quotas

Chaque compte a un quota de stockage - 1 Go par défaut, fixé par compte par un
administrateur. Ce qui compte est tout ce que *vous possédez* : les fichiers que
vous avez importés, les copies que vous avez faites, et le contenu que d'autres
ont partagé *vers vous* compte pour le propriétaire d'origine. Le dépasser
provoque une erreur claire `507 Insufficient Storage` dans l'interface web et en
WebDAV ; votre utilisation actuelle est affichée dans **Settings**
(« Storage: used of quota »).

## 9. Administration des utilisateurs

Les administrateurs ont une entrée **User administration** dans le menu derrière
leur nom dans la barre supérieure. La boîte de dialogue s'ouvre sur l'onglet
**Users** ; l'onglet **Group folders** voisin contient l'administration des
groupes de [section 6](#6-dossiers-de-groupe). Sur l'onglet Users ils peuvent :

- **activer / désactiver** des comptes ( effet immédiat : sessions et WebDAV
  compris ; un administrateur ne peut pas se désactiver lui-même),
- **accorder / révoquer le rôle d'administrateur** (le dernier administrateur
  actif ne peut être ni désactivé ni rétrogradé),
- **fixer le quota de stockage** par compte,
- **réinitialiser un mot de passe**, ce qui rend un mot de passe temporaire
  généré à usage unique pour la prochaine connexion de l'utilisateur.

Les comptes désactivés ne peuvent ni se connecter ni utiliser WebDAV et
reçoivent un 403 avec l'invitation de contacter l'administrateur. Nom affiché,
thème et mot de passe ne figurent *pas* dans cette liste : chaque utilisateur
les change lui-même dans **Settings**.

Les mêmes interrupteurs restent disponibles directement dans la base de
données (sans redémarrage). Sur un déploiement systemd le fichier est
`/home/fxcloud/data/fxcloud.db`, en développement `./data/fxcloud.db` :

```bash
DB=/home/fxcloud/data/fxcloud.db

# vue d'ensemble
sqlite3 "$DB" "SELECT id, username, is_active, is_admin, quota_bytes FROM users ORDER BY id;"

# activer / désactiver (effet immédiat : sessions + WebDAV compris)
sqlite3 "$DB" "UPDATE users SET is_active = 1 WHERE username = 'max';"
sqlite3 "$DB" "UPDATE users SET is_active = 0 WHERE username = 'max';"

# rôle d'administrateur
sqlite3 "$DB" "UPDATE users SET is_admin = 1 WHERE username = 'max';"

# quota (octets ; 1073741824 = 1 Go, la valeur par défaut de chaque compte)
sqlite3 "$DB" "UPDATE users SET quota_bytes = 2147483648 WHERE username = 'alice';"
```

## 10. Paramètres du compte

Le menu derrière votre nom dans la barre supérieure ouvre **Settings** :

- **Account** - nom d'utilisateur, membre depuis, stockage utilisé sur le quota.
- **Display name** - modifiable par vous, affiché aux autres utilisateurs.
- **Theme** - Clair ou Sombre.
- **Password** - changez-le ; le mot de passe actuel est demandé d'abord.
- **Passkeys** - gérez vos appareils de connexion (voir ci-dessous).

## 11. Chiffrement

fxcloud peut chiffrer les fichiers **dans votre navigateur** avant qu'ils ne
quittent votre appareil : le serveur stocke du texte chiffré et une clé
enveloppée, et peut quand même voir les noms de fichiers, les tailles et les
partages - c'est ce dont un service de stockage a besoin. La conception
complète (modèle de menace, hiérarchie des clés, les DÉCISIONS) se trouve dans
[ENCRYPTION.md](../concepts/ENCRYPTION.md) ; voici la vue de l'utilisateur :

- Le badge dans la barre supérieure montre l'état : **Encrypt uploads** (pas
  encore configuré), **Unencrypted**, ou **Encrypted**.
- En l'activant, vous choisissez entre **Use my fxcloud login password** (le
  défaut) et **Choose a separate passphrase**.
- On vous affiche alors une **clé de récupération** (64 chiffres
  hexadécimaux). Enregistrez-la : c'est le seul moyen de retourner à vos
  fichiers si la phrase secrète est oubliée.
- Les clés ne vivent que dans la mémoire de l'onglet courant - un
  rechargement vous ramène à **Unencrypted**, et le volet de déverrouillage
  redemande la phrase secrète.
- Avec le chiffrement activé, les imports sont chiffrés, les téléchargements
  et aperçus sont déchiffrés dans le navigateur, et le partage transporte
  l'enveloppe de clé décrite ci-dessus. Les clients de bureau WebDAV ne
  chiffrent pas : les fichiers chiffrés y sont visibles en clair chiffré et ne
  peuvent pas être écrits par leur intermédiaire.

### Déverrouillage automatique : ouvrir sans la phrase secrète

**Settings > Account > Auto-unlock** est un interrupteur qui voyage avec votre
compte : une fois qu'un appareil a déverrouillé une fois, ce navigateur garde
une clé d'appareil aléatoire avec votre clé de compte enveloppée
(`localStorage`, jamais votre mot de passe), et toute ouverture suivante -
rechargement, nouvel onglet, connexion par mot de passe **ou passkey** - démarre
déverrouillé. La phrase secrète n'est demandée qu'une fois de plus par appareil,
au seul moment délibéré : lorsque vous basculez le badge de **Unencrypted** à
**Encrypted** dans un onglet vivant. Un appareil tout neuf demande une fois,
ensuite lui aussi est silencieux. **Off** supprime le déverrouillage stocké et
revient au comportement strict : les clés ne vivent que dans l'onglet courant.
Le compromis, ouvertement : qui peut lire ce profil de navigateur en entier
obtient les clés de ce compte sur cet appareil - c'est pourquoi
l'interrupteur est désactivé par défaut (ENCRYPTION.md 5.7, DECISION 7).

### Chiffrer les fichiers existants

**Settings > Account > Encrypt existing files** parcourt tout l'arbre dans ce
navigateur, chiffre chaque fichier en clair qu'il trouve et jette
l'historique des versions de chaque fichier - cet historique *est* le clair. La
boîte de dialogue montre `i of n`, peut être annulée à tout moment, et
reprend là où elle s'est arrêtée : relancer saute tout ce qui est déjà chiffré.
Quand le quota se remplit, elle fait une pause avec le message de quota et
propose **Continue after freeing space**. Le menu de ligne d'un dossier a la
même action pour ce seul sous-arbre (**Encrypt folder now...**).

### Zones de chiffrement

Le menu de ligne d'un dossier (**Encryption zone: on/off**) le marque comme
zone : les nouveaux fichiers et enregistrements en dessous exigent la phrase
secrète même quand le badge dit **Unencrypted**, si bien que ce dossier reste
chiffré pendant que le reste du compte reste compatible WebDAV. Seul le
propriétaire (ou le gestionnaire d'un groupe) peut changer le marqueur, les
descendants l'héritent automatiquement, et copier un dossier ne le transporte
pas - remettez-le sur la copie.

### Clé de récupération : l'afficher à nouveau ou en émettre une nouvelle

**Settings > Account** a une section **Recovery key** : saisissez la phrase
secrète de stockage et **Show recovery key** l'affiche à nouveau (64 chiffres
hexadécimaux, avec **Download**), ou **Issue a new one** génère une clé neuve
derrière une confirmation - l'ancienne clé cesse de fonctionner au moment où la
nouvelle est stockée. Une mauvaise phrase secrète n'arrive jamais jusque-là.
Les comptes configurés avant cette version n'ont pas de copie stockée et
répondent « issue one here » ; leur première réémission active l'affichage pour
eux aussi.

## 12. Passkeys

Une passkey vous connecte avec un code PIN ou des données biométriques au lieu
d'un mot de passe. fxcloud utilise FIDO2/WebAuthn username-first avec ES256 et
exige la vérification utilisateur (un geste PIN ou biométrique, pas seulement
un toucher).

**En ajouter une :** ouvrez **Settings**, **Passkeys**, appuyez sur **Add
passkey**, donnez-lui un nom (p. ex. « phone », « security key ») et confirmez
avec votre appareil. La liste montre vos appareils avec leur dernière
utilisation ; chacun peut être **Rename**d ou **Remove**d. Retirer le dernier
est autorisé - votre mot de passe continue de fonctionner, et un appareil perdu
peut être coupé immédiatement.

**Se connecter :** passez à l'onglet **Passkey** sur la page de connexion,
saisissez votre nom d'utilisateur, et confirmez avec le PIN ou la biométrie de
l'appareil. Un nom d'utilisateur inconnu et un compte sans passkeys reçoivent
la même réponse : la boîte de dialogue ne révèle pas qui a un compte.

Prérequis :

- Un **contexte sécurisé** : les navigateurs n'exposent les passkeys que sur
  HTTPS ou sur `localhost`. Sur HTTP simple à une adresse LAN, l'interface vous
  dit que le navigateur les bloque.
- La passkey est liée à l'origine et au nom d'hôte sous lesquels elle a été
  créée. Si votre instance est servie sous une URL, cette URL doit être
  annoncée à fxcloud avec `FXCLOUD_ORIGIN` - la section suivante montre
  comment, et à quoi ressemble l'erreur quand elle manque.

### Dans une application Android native : le mur « cette application ne prend pas en charge les passkeys »

La connexion **sur le web** fonctionne avec tous les navigateurs et gestionnaires
de mots de passe - WebAuthn pur, rien de ce qui suit ne s'applique. L'application
fxcloud **ne** propose **pas** la connexion par passkey (elle a été construite puis
retirée - la raison est exactement la trappe ci-dessous) ; toute application
native qui l'essaie passe par le Credential Manager de la plateforme, et ce
chemin a une trappe sur laquelle toute l'industrie trébuche depuis novembre
2025 :

1. L'application demande au fournisseur d'identifiants de l'appareil (Bitwarden
   contre votre propre Vaultwarden, Google Password Manager, ...) une passkey.
2. Avant de la libérer, le fournisseur doit prouver que *l'*application a le
   droit d'utiliser les passkeys de ce domaine. L'application Android de
   Bitwarden le fait via l'**API Digital Asset Links de Google** - le contrôle
   recommandé par la propre documentation du fournisseur d'identifiants de
   Google. C'est une recherche sur un fichier *public* : aucune clé, aucun mot
   de passe, aucune matière de passkey ne quitte votre gestionnaire de mots de
   passe, auto-hébergé ou non.
3. Cette API récupère `https://<host>/.well-known/assetlinks.json` **sans
   suivre les redirections** et en pratique avec la forme DNS-racine de
   l'hôte (`https://<host>.`).
4. Répondez à l'une ou l'autre requête par une redirection ou un 404 - un vhost
   qui ne connaît tout simplement pas le nom avec le point final suffit - et le
   fournisseur refuse avec un message générique :

   > "Diese App unterstützt keine Passkeys" / "Passkeys are not
   > supported for this app"

Tout le reste peut être parfait - fichier présent, JSON valide, empreints de
certificat corrects - le contrôle échoue quand même.

**Ce n'est pas votre erreur, ni celle de fxcloud.** Revolut a vécu avec
exactement cette erreur pendant des mois (bitwarden/android#6164, novembre 2025
à juillet 2026), le tracker de Google porte encore le bug (issue
460172858), et Bitwarden a publié un contournement puis l'a retiré parce que
la correspondance stricte est ce que dit la spécification. Personne ne devrait
avoir à expliquer une bizarrerie d'API Google à ses utilisateurs - cette section
existe pour que vous puissiez la transférer au lieu de l'écrire vous-même.

**Opérateurs - la liste de contrôle qui satisfait tous les fournisseurs :**

- `/.well-known/assetlinks.json` répond **directement** avec `200` et
  `Content-Type: application/json` - aucune redirection nulle part sur l'URL
  **https** (l'API DAL refuse d'en suivre une).
- La même URL répond avec le **point final** dans l'hôte :
  `https://your.domain./.well-known/assetlinks.json`. Avec nginx, une ligne
  dans le même bloc server :
  `server_name your.domain your.domain.;` - dans une configuration proxifiée,
  c'est presque toujours le proxy devant fxcloud, pas fxcloud lui-même.
- Le fichier liste **tous les certificats qui peuvent signer une compilation
  installée** : clé de debug locale, clé de l'APK de release, et sous Play App
  Signing à la fois la clé classique de Google et la clé post-quantique. Une
  déclaration par empreinte : certains vérificateurs ne lisent que la première
  entrée.

**Utilisateurs arrivés ici depuis l'erreur :** rien sur votre téléphone ne peut
réparer cela - l'opérateur de votre instance applique la liste de contrôle
ci-dessus. L'interface web vous connecte entre-temps avec la même passkey. Après
la correction de l'opérateur, laissez un moment au verdict en cache de Google
(dix minutes à un jour) avant de réessayer dans l'application.

**Les passkeys liées à l'appareil (« This device »)** sont créées et utilisées
par le navigateur mais ne sont pas toujours proposées aux applications natives
par le fournisseur - observé avec Google Password Manager, où de telles clés
n'apparaissent jamais dans la liste des passkeys et l'appareil se voit dire « no
sign-in available ». Si la feuille de création n'offre pas non plus de stockage
de compte (seulement « this device », « another device », NFC/USB), les
passkeys d'application native sont simplement indisponibles sur cet appareil :
utilisez l'interface web, qui gère toutes les passkeys que l'appareil peut
porter.

**Sur le fait de tourner sans Google :** le chemin Bitwarden/Vaultwarden
n'envoie à Google que la recherche de fichier public décrite ci-dessus - vos
clés restent sur votre propre serveur. Les fournisseurs qui récupèrent le fichier
eux-mêmes (Google Password Manager le fait) fonctionnent même sans le point
final, mais alors les passkeys vivent dans le magasin de ce fournisseur. Si
votre principe est « mes données restent chez moi » - et si vous lisez fxcloud,
c'est le cas - corrigez plutôt la ligne du proxy : une ligne, et tout le reste
reste à vous.

## 13. HTTPS derrière un reverse proxy (exemple détaillé)

fxcloud parle HTTP simple, c'est un reverse proxy qui termine TLS devant lui.
Les passkeys sont la raison pour laquelle un réglage supplémentaire est
nécessaire : WebAuthn lie chaque passkey au `scheme://host[:port]` exact sous
lequel elle a été créée, et le navigateur envoie son `Origin` sur chaque
requête de passkey. fxcloud compare cet en-tête à l'origine qu'il déduit du
scheme transmis et de `Host` - et, derrière un proxy qui réécrit `Host` ou ne
transmet pas le scheme, les deux diffèrent.

Le symptôme est cette erreur, à l'ajout ou à l'utilisation d'une passkey :

```
bad request: Origin does not match this server's address - set
FXCLOUD_ORIGIN to the URL users open it under
```

La correction tient en une variable d'environnement : dites à fxcloud l'URL
sous laquelle les utilisateurs l'ouvrent réellement. Exemple détaillé avec
nginx sur `cloud.example.com` et fxcloud sur le même hôte, port 8080 :

**1. fxcloud** (unité systemd, ou le shell pour un test rapide) :

```bash
FXCLOUD_BIND=127.0.0.1 FXCLOUD_PORT=8080 \
FXCLOUD_SECURE_COOKIE=1 \
FXCLOUD_ORIGIN=https://cloud.example.com \
./fxcloud
```

Dans le fichier d'unité fourni (`deploy/fxcloud.service`), les deux mêmes
lignes, commentées, attendent dans la section environment :

```ini
# Activer quand on sert en HTTPS derrière un reverse proxy qui termine le TLS :
# Environment=FXCLOUD_SECURE_COOKIE=1
# L'URL exacte sous laquelle les utilisateurs ouvrent fxcloud - requis pour les
# passkeys quand un proxy réécrit Host ou termine le TLS (p. ex. https://cloud.example.com) :
# Environment=FXCLOUD_ORIGIN=https://cloud.example.com
```

**2. nginx** termine le TLS et lui transmet :

```nginx
server {
    listen 443 ssl;
    server_name cloud.example.com;

    client_max_body_size 10G;   # à garder en phase avec FXCLOUD_MAX_UPLOAD_MB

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

**3. Redémarrez fxcloud** (après modification de l'unité :
`sudo systemctl daemon-reload && sudo systemctl restart fxcloud`).

Règles pour la valeur de `FXCLOUD_ORIGIN` :

- Elle doit être égale à ce que la barre d'adresse du navigateur affiche comme
  origine : scheme, hôte, et port s'il n'est pas celui par défaut du scheme (443
  pour https, 80 pour http) - et **sans barre oblique finale**, sans chemin.
- Si les utilisateurs atteignent l'instance sous plusieurs noms, les passkeys
  fonctionnent sous celui configuré ici ; choisissez l'URL canonique.
- Cela n'affecte que WebAuthn. Tout le reste continue de fonctionner avec les
  en-têtes de proxy du bloc nginx ci-dessus, et le paramètre est inoffensif
  quand aucun proxy n'est en jeu.

Sans `FXCLOUD_ORIGIN`, fxcloud déduit l'origine par requête à partir de
`X-Forwarded-Proto` (ou `FXCLOUD_SECURE_COOKIE`) plus `Host`, ce qui est
correct quand le proxy transmet les deux inchangés - et faux dès qu'il ne le
fait pas.

## 14. WebDAV

fxcloud parle WebDAV à **`/dav/`** avec authentification HTTP Basic (votre nom
d'utilisateur fxcloud + mot de passe ; les passkeys sont réservées au web). Le
chemin après `/dav/` est relatif à votre dossier personnel :

```bash
rclone config    # type: webdav, url: https://your-host/dav/, user/pass
rclone lsd remote:

# Windows "Map network drive" / macOS Finder "Connect to Server" -> /dav/
```

Les comptes désactivés reçoivent403, les violations de quota 507. Les fichiers
chiffrés apparaissent en clair chiffré et ne peuvent pas être écrits depuis un
client de bureau (voir [Chiffrement](#11-chiffrement)) ; l'interface web est la
porte d'entrée et de sortie pour ceux-là.

## 15. Dépannage

**« Diese App unterstützt keine Passkeys » / « Passkeys are not supported
for this app »** en se connectant depuis l'application Android : le fournisseur
d'identifiants de l'appareil n'a pas pu vérifier l'application contre le
fichier assetlinks de votre domaine (l'API DAL de Google, les redirections et
les points finaux - [section 12](#12-passkeys) a toute l'histoire et la liste de
contrôle opérateur). En attendant la correction, l'interface web vous connecte
avec la même passkey.

**« Origin does not match this server's address - set FXCLOUD_ORIGIN ... »**
à l'ajout ou à l'utilisation d'une passkey : l'URL sous laquelle les
utilisateurs ouvrent fxcloud diffère de ce que fxcloud déduit des en-têtes de
proxy. Réglez `FXCLOUD_ORIGIN` comme dans
[section 13](#13-https-derriere-un-reverse-proxy-exemple-detaille) et
redémarrez.

**L'interface de passkey dit que le navigateur bloque les passkeys** : vous êtes
sur HTTP simple (ou une adresse IP) et non sur HTTPS ou localhost - les
navigateurs n'exposent les passkeys que dans un contexte sécurisé. Servez
fxcloud en HTTPS.

**« Account created. It has to be activated before you can sign in »** :
attendu pour tout compte après le premier - un administrateur l'active dans
**User administration**.

**« account is not activated yet - ask an administrator to activate it »**
à la connexion ou via WebDAV : même cause, cette fois sur un compte existant.

**507 « storage quota exceeded: X of Y used »** : votre quota est plein -
videz la corbeille (elle continue de compter), supprimez des fichiers, ou
demandez à un administrateur de relever le quota.

**Les fichiers chiffrés ne s'ouvrent pas** : la phrase secrète de stockage
n'est pas déverrouillée dans cet onglet (les clés ne vivent que dans la mémoire
de l'onglet) - utilisez le volet de déverrouillage ; si la phrase secrète est
oubliée, la clé de récupération de la configuration la récupère.

**Les échecs d'écriture des clients de synchronisation sur les fichiers
chiffrés** : les clients de bureau ne chiffrent pas ; WebDAV sert ces fichiers
en clair chiffré, en lecture seule. Utilisez l'interface web pour le contenu
chiffré.

**La page de connexion est morte : les onglets Passkey / Create account ne
réagissent pas, la page affiche l'anglais alors que votre navigateur est
français, et l'envoi renvoie simplement le formulaire sans aucune erreur** :
JavaScript est désactivé pour fxcloud. Sur certains appareils c'est la valeur
par défaut pour les applications web fraîchement installées et la boîte
d'installation n'offre aucun interrupteur (signalé sur un Google Pixel ; un
Samsung n'offrait pas du tout ce réglage) - le script de la page est ce qui
câble les onglets et intercepte le formulaire, sans lui le navigateur retombe
sur un simple rechargement. Correctif : appui long sur l'icône fxcloud,
**Settings**, activez **JavaScript** (ou Chrome > Paramètres > Paramètres du
site > JavaScript), rouvrez l'application. Une autre cause avec un chevauchement
partiel : si les onglets réagissent bien et que la page est dans votre langue
mais que la connexion reboucle toujours sur le formulaire, c'est le cookie de
session qui est jeté à la place - vérifiez que la barre d'adresse dit
`https://` et effacez les données du site dans les paramètres du navigateur.
