# Guía de usuario de fxcloud

Esta guía es para quienes *usan* una instancia de fxcloud: cómo crear
una cuenta, trabajar con tus archivos, compartirlos, cifrarlos y entrar
con una passkey. También lleva a un administrador por el único paso de
despliegue que importa a las passkeys (HTTPS detrás de un proxy inverso
con `FXCLOUD_ORIGIN`).

Documentos para desarrolladores:

- [README.md](../README.md) - la lista de funciones y el mapa de esta documentación
- [INSTALL.md](../INSTALL.md) - instalación, tabla de configuración, unidad systemd
- [API.md](../concepts/API.md) - endpoints HTTP y detalles del protocolo
- [ENCRYPTION.md](../concepts/ENCRYPTION.md) - el diseño criptográfico completo
- [ARCHITECTURE.md](../concepts/ARCHITECTURE.md) - estructura del código, almacenamiento, cuotas

## Índice

1. [Instalación](#1-instalacion)
2. [La primera cuenta](#2-la-primera-cuenta)
3. [Acceso](#3-acceso)
4. [Tus archivos](#4-tus-archivos)
5. [Compartir](#5-compartir)
6. [Carpetas de grupo](#6-carpetas-de-grupo)
7. [Papelera](#7-papelera)
8. [Cuotas](#8-cuotas)
9. [Administración de usuarios](#9-administracion-de-usuarios)
10. [Ajustes de tu cuenta](#10-ajustes-de-tu-cuenta)
11. [Cifrado](#11-cifrado)
12. [Passkeys](#12-passkeys)
13. [HTTPS detrás de un proxy inverso (ejemplo completo)](#13-https-detras-de-un-proxy-inverso-ejemplo-completo)
14. [WebDAV](#14-webdav)
15. [Solución de problemas](#15-solucion-de-problemas)

## 1. Instalación

fxcloud es un único binario: SQLite y la interfaz web van dentro, no
hay servidor de bases de datos ni dependencias de ejecución.

**Una línea** - instala fxcloud como servicio systemd en cualquier
Linux con `curl` (como root); repetir la misma línea lo actualiza:

```bash
curl -fsSL https://raw.githubusercontent.com/floyd54/fxcloud/main/install.sh | sh
```

**Binario precompilado** - cada versión publicada en [GitHub
Releases](https://github.com/floyd54/fxcloud/releases) incluye una
compilación Linux x86_64 completamente estática (~6 MB):

```bash
chmod +x fxcloud-<tag>-x86_64-unknown-linux-musl
FXCLOUD_DATA=/srv/fxcloud ./fxcloud-<tag>-x86_64-unknown-linux-musl
```

**Desde las fuentes**:

```bash
cargo build --release
./target/release/fxcloud      # crea ./data con la base y los blobs
```

Abre <http://127.0.0.1:8080>. Para ejecutarlo como servicio en Linux,
usa la unidad endurecida de [`deploy/fxcloud.service`](deploy/fxcloud.service) -
el [INSTALL.md](../INSTALL.md#deployment) tiene el procedimiento paso
a paso. Todos los parámetros son variables de entorno (dirección de
enlace, puerto, carpeta de datos, límites ligados a cuotas, ...); la
tabla completa está en [INSTALL.md](../INSTALL.md#configuration).

## 2. La primera cuenta

En una instancia nueva, abre la pestaña **Create account**, elige un
nombre de usuario (3 caracteres o más), un nombre visible opcional y
una contraseña (8 caracteres o más).

La **primera cuenta** creada en una instancia se activa al instante y
se convierte en su administradora. Toda cuenta creada después empieza
inactiva: el registro funciona, pero el acceso se rechaza con la
indicación de contactar al administrador hasta que una cuenta activa
la active (ver [Administración de
usuarios](#9-administracion-de-usuarios)).

## 3. Acceso

La página de acceso tiene tres pestañas:

- **Sign in** - nombre de usuario y contraseña.
- **Passkey** - solo el nombre de usuario; el dispositivo pide luego
  un PIN o datos biométricos (ver [Passkeys](#12-passkeys)).
- **Create account** - el registro, como arriba.

Las sesiones duran 7 días por defecto (`FXCLOUD_SESSION_TTL`, móviles
mientras se usan).

### Instalación como app

fxcloud se instala como cualquier otra app web: en Chrome/Edge usa
**Instalar aplicación** en la barra de direcciones, en iPhone/iPad
Safari **Compartir > Añadir a pantalla de inicio**, en Chrome Android
el **menú > Añadir a pantalla de inicio**. La app se abre entonces
desde su propio icono en una ventana sin chrome del navegador - misma
cuenta, misma sesión, nada que configurar.

Dos notas honestas: la instalación es solo un lanzador (no hay modo
sin conexión - fxcloud es un cliente de tu servidor), y el service
worker que hace posible la instalación **no guarda nada en caché** por
diseño, de modo que una app instalada muestra siempre exactamente lo
que el servidor sirve
([ENCRYPTION.md](../concepts/ENCRYPTION.md), sección 11).

Justo después de instalar, comprueba que JavaScript esté activo para
la app: en algunos dispositivos las apps web recién instaladas
arrancan con JavaScript **apagado** y el diálogo de instalación no
ofrece interruptor (reportado en un Google Pixel). El síntoma es una
página de acceso muerta - ver [Solución de
problemas](#15-solucion-de-problemas); mantener pulsado el icono >
Ajustes > Java Script lo arregla.

## 4. Tus archivos

El explorador funciona como un gestor de archivos de escritorio, en el
navegador:

- **New file** / **New folder** crean entradas en la carpeta actual;
  un archivo de texto nuevo se abre directamente en el editor
  integrado (con vista previa Markdown y **Save**).
- **Upload file** / **Upload folder**, o arrastrar y soltar sobre la
  zona, sube archivos o árboles de carpetas enteros (subcarpetas
  vacías incluidas).
- **Show hidden** alterna las entradas cuyo nombre empieza por punto;
  la elección se recuerda en tu navegador.
- Haz clic en un archivo para la vista previa: imágenes, vídeo, audio,
  PDF, HTML y texto se abren en un visor; los archivos de texto se
  abren en el editor.
- Cerrar el editor con cambios sin guardar - o pasar a otro archivo con
  las flechas de la galería - pregunta antes, con **Save** como
  predeterminado enfocado (Intro), **Discard** y **Cancel**. Si el
  guardado falla, el visor permanece abierto y la línea de estado
  lleva el error: el texto nunca se cierra por encima.
- Las casillas de selección (Mayús+clic extiende sobre un rango) dan
  la barra de acciones: **Download** (toda la selección en un ZIP),
  **Move to...**, **Copy to...**, **Share**, **Delete** y **Clear**.
- Cada fila tiene también un menú (Download, Share, Move, Copy,
  Rename, Delete).
- Las filas de carpeta muestran su tamaño recursivo; la ruta te lleva
  hacia abajo en el árbol.

Los ZIP se ensamblan por petición con un límite de 1 GiB sin
comprimir; toma menos elementos si el error lo indica.

### Historial de versiones

Cada reemplazo de contenido - el **Save** del editor, un `PUT` WebDAV -
conserva los bytes reemplazados como versión restaurable: un mal
guardado nunca es el final de un archivo. El menú de fila **Version
history** abre el historial del archivo, del más reciente, con hora y
tamaño por versión:

- **Download** recupera los bytes exactos de esa versión, rangos
  incluidos (un reproductor puede buscar dentro de una versión como en
  el archivo actual).
- **Restore** intercambia: la versión elegida pasa a ser el contenido
  del archivo y lo que era actual pasa a ser la versión más reciente -
  una restauración es a su vez anulable.
- **Delete** elimina una versión junto con sus bytes.

Un compartir de solo lectura ve el historial y puede descargar
versiones; cambiarlo requiere permiso de escritura. Las versiones
conservadas cuentan en la cuota, y la papelera guarda el historial de
un archivo hasta su purga. Dos límites en **Ajustes** («Version
history») mantienen el historial a raya: cuántas versiones conservar
por archivo, y una edad en días - `0` desactiva cualquiera de los dos.
Un barrido de fondo aplica el límite de edad con el mismo ritmo que la
purga de la papelera; el límite de cantidad se aplica al guardar cada
versión.

### Documentos Office

Si tu instancia ejecuta un motor Office (ver
[INSTALL.md](../INSTALL.md#office-integration-optional)), los archivos
office - docx, xlsx, pptx, odt, ods, odp - se abren en un editor del
navegador en lugar de quedarse inertes: haz clic en el archivo (o
**Open in office editor** en el menú de fila), edita, cierra. El
guardado vuelve por las mismas puertas que cualquier otra escritura:
cuenta en la cuota, aparece en el historial de versiones de arriba, y
se rechaza para archivos cifrados (el editor integrado los maneja). Sin
un motor configurado nada cambia - las filas se comportan exactamente
igual que antes.

## 5. Compartir

Comparte archivos o carpetas con otras cuentas de la misma instancia:

1. Selecciona uno o más elementos y pulsa **Share**.
2. Elige al usuario del desplegable.
3. Marca los permisos a conceder: **Read**, **Write**, **Create**,
   **Delete** (una quinta casilla, Share, queda reservada para volver
   a compartir y aún no tiene efecto).
4. Pulsa **Share**.

Un compartir aparece en el árbol de archivos de la otra persona,
marcado con tu nombre; si el nombre ya está ocupado allí, recibe un
sufijo (`Proyectos` se convierte en `Proyectos (alice) 2`). Todo lo que
creen dentro de una carpeta compartida cae en *tu* árbol y cuenta en
*tu* cuota.

Para revocar, abre de nuevo el diálogo **Share** del elemento y pulsa
**Remove** junto a la persona.

Cuando el [cifrado](#11-cifrado) está activo en ambos lados, el
compartir lleva también un sobre de clave sellado a la clave pública
de la otra persona - su huella de clave se muestra en el diálogo para
que puedas compararla fuera de banda antes de confiar en el cambio.

### Enlaces públicos

Un enlace público entrega una carpeta o un solo archivo a cualquiera
que tenga la URL - sin cuenta, sin acceso. Vive en su propia sección
**Public link** del diálogo de [Compartir](#5-compartir):

1. Elige qué pueden hacer los visitantes: **Read - view and
   download**, **Add - upload only** o **Full - upload, download and
   delete**.
2. Elige cómo caduca el enlace: **30/90 days after last use**
   (rodante, el predeterminado), **30/90 days after creation** (fijo) o
   **Never**.
3. Opcionalmente escribe una **etiqueta** para distinguir tus enlaces
   más tarde.
4. Pulsa **Create link**. La URL se muestra una sola vez, con un botón
   **Copy link** - cópiala ahora. El servidor guarda solo un hash del
   token y nunca podrá volver a mostrar la URL.

Quien abre el enlace ve una página sencilla con el contenido de la
carpeta (las carpetas un nivel cada vez, las descargas como
adjuntos) - sin acceso, sin referencias, sin indexación. El enlace
alcanza exactamente el elemento para el que se creó y todo lo que hay
debajo; nada más de tu cuenta queda expuesto.

La sección lista también cada enlace que creaste: etiqueta,
preajuste, vencimiento, última visita y contador de descargas, con
**Remove** para revocar uno. La revocación surte efecto de inmediato -
la URL responde *not found* desde la siguiente petición.

Cosas que conviene saber:

- **Rodante vs fijo:** un enlace rodante muere solo tras el número
  elegido de días *sin* visita, y cada visita empuja el vencimiento a
  una ventana completa. Un enlace fijo vence exactamente N días tras
  crearlo, por mucho que se abra. Un enlace caducado responde primero
  "gone" y desaparece para siempre después - alguien abriéndolo de
  nuevo no lo resucita.
- **Add y Full son buzones escribibles:** cualquiera con la URL puede
  meter archivos en *tu* árbol (cuentan en *tu* cuota). Un visitante
  **Add** recibe la caja de subida y nada más - ni listar ni descargar
  lo que hay dentro, ni siquiera los nombres. Con **Full** también
  puede recorrer y eliminar dentro de la carpeta compartida - las
  eliminaciones caen en *tu* papelera, y la carpeta compartida en sí
  nunca puede eliminarse a través de su propio enlace. Usa **Read**
  cuando solo quieras entregar algo.
- **Solo en claro:** un archivo o carpeta cifrados no pueden ser
  enlazados (la sección lo explica en el sitio), y los archivos
  cifrados dentro de una carpeta enlazada siguen invisibles para los
  visitantes.
- **Las carpetas de grupo no pueden enlazarse** - es la pertenencia la
  que da acceso allí.

## 6. Carpetas de grupo

Una carpeta de grupo pertenece a un *grupo*, no a una persona: un
espacio de trabajo compartido con su propia cuota, una adhesión
gestionada, y el mismo árbol para cada miembro. Las carpetas de grupo
llevan el nombre del grupo como distintivo en tu raíz, para seguir
distinguiéndose de una carpeta personal del mismo nombre.

**Crear una.** Un administrador crea el grupo en sí (ver
[Administración de usuarios](#9-administracion-de-usuarios): nombre,
cuota en MiB, y los miembros con sus roles - el creador se convierte
en su primer responsable). Tú creas luego la raíz del grupo con el
botón **New group folder...** en lo alto de tu lista de archivos -
ofrecido solo en la vista de raíz, y solo mientras pertenezcas a un
grupo. Desde entonces cada miembro ve esa carpeta en su raíz y trabaja
todo el árbol - subir, renombrar, mover, papelera - sin compartir
individuales. Una carpeta de grupo no puede compartirse a una persona:
es la pertenencia la que da acceso.

**Cuota.** El almacenamiento del grupo es su propio presupuesto, fijado
por el administrador. Las escrituras en una carpeta de grupo cuentan
para el grupo, nunca para tu cuota personal; un grupo lleno rechaza las
subidas siguientes con `507 Insufficient Storage` hasta que el
presupuesto se amplíe o alguien libere espacio. Los archivos en la
papelera siguen contando hasta purgarse.

**Claves.** Con el cifrado activo, un responsable entrega las claves de
carpeta: abre el menú de fila de la raíz del grupo (la columna «...»)
y elige **Distribute folder keys**, luego envuelve y envía a un miembro
por vez. Un miembro sin clave ve los nombres de los archivos pero no
puede descifrar su contenido, y un miembro que no haya configurado el
cifrado de archivos aún no puede recibir una (el botón lo dice). Las
claves siguen la pertenencia: quitar a un miembro quita también sus
sobres de ese grupo.

**Papelera y eliminación.** Los archivos de grupo van a la papelera
como cualquier otro, y cada miembro ve las filas borradas del grupo en
su propia papelera - restaurar y purgar están abiertos a cualquier
miembro. El grupo en sí lo elimina un administrador una vez vacío: sin
miembros, sin carpetas.

## 7. Papelera

Nada se elimina de inmediato: **Delete** mueve las entradas a tu
papelera personal, donde pueden **Restore**rse o **Delete permanently**.
**Empty trash** lo vacía de una vez.

Un barrido de fondo elimina definitivamente las entradas tiradas tras
30 días (`FXCLOUD_TRASH_DAYS`); la lista de la papelera muestra el
vencimiento de cada entrada, y el contenido tirado sigue contando en tu
cuota mientras permanezca ahí.

## 8. Cuotas

Cada cuenta tiene una cuota de almacenamiento - 1 GiB por defecto,
fijada por cuenta por un administrador. Lo que cuenta es todo lo que
*tú posees*: los archivos que subiste, las copias que hiciste, y el
contenido que otros compartieron *hacia ti* cuenta para el propietario
original. Superarla produce un claro error `507 Insufficient Storage`
en la interfaz web y en WebDAV; tu uso actual se muestra en **Ajustes**
(«Storage: used of quota»).

## 9. Administración de usuarios

Los administradores tienen una entrada **User administration** en el
menú tras su nombre en la barra superior. El diálogo se abre en la
pestaña **Users**; la pestaña **Group folders** de al lado contiene la
administración de grupos de la
[sección 6](#6-carpetas-de-grupo). En la pestaña Users pueden:

- **activar / desactivar** cuentas (efecto inmediato: sesiones y WebDAV
  incluidos; un administrador no puede desactivarse a sí mismo),
- **conceder / revocar el rol de administrador** (el último
  administrador activo no puede desactivarse ni degradarse),
- **fijar la cuota** por cuenta,
- **restablecer una contraseña**, lo que devuelve una contraseña
  temporal generada de un solo uso para el próximo acceso del usuario.

Las cuentas desactivadas no pueden entrar ni usar WebDAV y reciben un
403 con la indicación de contactar al administrador. Nombre visible,
tema y contraseña *no* están en esta lista: cada usuario los cambia
él mismo en **Ajustes**.

Los mismos interruptores siguen disponibles directamente en la base de
datos (sin reinicio). En un despliegue systemd el archivo es
`/home/fxcloud/data/fxcloud.db`, en desarrollo `./data/fxcloud.db`:

```bash
DB=/home/fxcloud/data/fxcloud.db

# panorama
sqlite3 "$DB" "SELECT id, username, is_active, is_admin, quota_bytes FROM users ORDER BY id;"

# activar / desactivar (efecto inmediato: sesiones + WebDAV incluidos)
sqlite3 "$DB" "UPDATE users SET is_active = 1 WHERE username = 'max';"
sqlite3 "$DB" "UPDATE users SET is_active = 0 WHERE username = 'max';"

# rol de administrador
sqlite3 "$DB" "UPDATE users SET is_admin = 1 WHERE username = 'max';"

# cuota (bytes; 1073741824 = 1 GiB, el predeterminado de cada cuenta)
sqlite3 "$DB" "UPDATE users SET quota_bytes = 2147483648 WHERE username = 'alice';"
```

## 10. Ajustes de tu cuenta

El menú tras tu nombre en la barra superior abre **Ajustes**:

- **Account** - nombre de usuario, miembro desde, almacenamiento usado
  de la cuota.
- **Nombre visible** - cambiable por ti, mostrado a los demás.
- **Tema** - Claro u Oscuro.
- **Contraseña** - cámbiala; primero se pide la contraseña actual.
- **Passkeys** - gestiona tus dispositivos de acceso (ver abajo).

## 11. Cifrado

fxcloud puede cifrar los archivos **en tu navegador** antes de que
salgan de tu dispositivo: el servidor guarda texto cifrado y una clave
envuelta, y puede seguir viendo nombres, tamaños y compartir - es lo
que necesita un servicio de almacenamiento. El diseño completo (modelo
de amenaza, jerarquía de claves, las DECISIONES) está en
[ENCRYPTION.md](../concepts/ENCRYPTION.md); esta es la vista del
usuario:

- El distintivo en la barra superior muestra el estado: **Encrypt
  uploads** (aún no configurado), **Unencrypted** o **Encrypted**.
- Al activarlo, eliges entre **Use my fxcloud login password** (el
  predeterminado) y **Choose a separate passphrase**.
- Se te muestra entonces una **clave de recuperación** (64 dígitos
  hexadecimales). Guárdala: es la única vuelta a tus archivos si se
  olvida la frase de paso.
- Las claves viven solo en la memoria de la pestaña actual - una
  recarga te devuelve a **Unencrypted**, y el panel de desbloqueo
  vuelve a pedir la frase de paso.
- Con el cifrado activo, las subidas se cifran, las descargas y vistas
  previas se descifran en el navegador, y el compartir lleva el sobre
  de clave descrito arriba. Los clientes de escritorio WebDAV no
  cifran: los archivos cifrados se ven ahí como texto cifrado y no
  pueden escribirse a través de ellos.

### Desbloqueo automático: abrir sin la frase de paso

**Ajustes > Cuenta > Auto-unlock** es un interruptor que viaja con tu
cuenta: una vez que un dispositivo ha desbloqueado una vez, ese
navegador guarda una clave de dispositivo aleatoria con tu clave de
cuenta envuelta (`localStorage`, nunca tu contraseña), y cualquier
apertura posterior - recarga, pestaña nueva, acceso con contraseña **o
passkey** - arranca desbloqueada. La frase de paso se pide solo una vez
más por dispositivo, en el momento deliberado: tú cambiando el
distintivo de **Unencrypted** a **Encrypted** dentro de una pestaña
viva. Un dispositivo nuevo pregunta una vez, luego también él calla.
**Off** borra el desbloqueo guardado y vuelve al comportamiento
estricto: las claves solo viven en la pestaña actual. El compromiso,
con todas las letras: quien pueda leer este perfil de navegador entero
obtiene las claves de esta cuenta en este dispositivo - y por eso el
interruptor está apagado por defecto (ENCRYPTION.md 5.7, DECISION 7).

### Cifrar archivos existentes

**Ajustes > Cuenta > Encrypt existing files** recorre todo el árbol en
este navegador, cifra cada archivo en claro que encuentra y tira el
historial de versiones de cada archivo - ese historial *es* el claro. El
diálogo muestra `i of n`, puede cancelarse en cualquier momento, y
continúa donde se detuvo: volver a ejecutarlo salta todo lo ya cifrado.
Cuando la cuota se llena hace una pausa con el mensaje de cuota y
ofrece **Continue after freeing space**. El menú de fila de una
carpeta tiene la misma acción para solo ese subárbol (**Encrypt folder
now...**).

### Zonas de cifrado

El menú de fila de una carpeta (**Encryption zone: on/off**) la marca
como zona: los archivos nuevos y los guardados bajo ella exigen la
frase de paso incluso cuando el distintivo dice **Unencrypted**, de
modo que esa carpeta siga cifrada mientras el resto de la cuenta sigue
siendo compatible con WebDAV. Solo el propietario (o el responsable de
un grupo) puede cambiar la marca, los descendientes la heredan
automáticamente, y copiar una carpeta no la transporta - vuelve a
ponerla en la copia.

### Clave de recuperación: mostrarla de nuevo o emitir una nueva

**Ajustes > Cuenta** tiene una sección **Recovery key**: introduce la
frase de paso de almacenamiento y **Show recovery key** la muestra de
nuevo (64 dígitos hexadecimales, con **Download**), o **Issue a new
one** genera una clave nueva tras una confirmación - la clave antigua
deja de funcionar en el momento en que la nueva se guarda. Una frase de
paso incorrecta nunca llega hasta ahí. Las cuentas configuradas antes
de esta versión no tienen copia guardada y responden "issue one here";
su primera reemisión activa también la visualización.

## 12. Passkeys

Una passkey te hace entrar con un PIN o datos biométricos en lugar de
una contraseña. fxcloud usa FIDO2/WebAuthn username-first con ES256 y
exige verificación de usuario (un gesto PIN o biométrico, no solo un
toque).

**Añadir una:** abre **Ajustes**, **Passkeys**, pulsa **Add passkey**,
dale un nombre (por ejemplo "teléfono", "llave de seguridad") y
confirma con tu dispositivo. La lista muestra tus dispositivos con su
último uso; cada uno puede **Rename**rse o **Remove**rse. Quitar el
último está permitido - tu contraseña sigue funcionando, y un
dispositivo perdido puede cortarse de inmediato.

**Entrar:** cambia a la pestaña **Passkey** en la página de acceso,
escribe tu nombre de usuario y confirma con el PIN o la biométrica del
dispositivo. Un nombre de usuario desconocido y una cuenta sin
passkeys reciben la misma respuesta: el diálogo no revela quién tiene
una cuenta.

Requisitos:

- Un **contexto seguro**: los navegadores solo exponen passkeys sobre
  HTTPS o en `localhost`. Sobre HTTP plano en una dirección LAN la
  interfaz dice que el navegador las bloquea.
- La passkey está ligada al origen y al nombre de host bajo el que se
  creó. Si tu instancia se sirve bajo una URL, esa URL debe anunciarse
  a fxcloud con `FXCLOUD_ORIGIN` - la siguiente sección muestra cómo,
  y qué aspecto tiene el error cuando falta.

### Dentro de una app Android nativa: el muro «esta app no admite passkeys»

El acceso **en la web** funciona con todo navegador y gestor de
contraseñas - WebAuthn puro, nada de lo siguiente aplica. La app
fxcloud **no** ofrece acceso con passkey (se construyó y se retiró - la
razón es exactamente la trampilla de abajo); cualquier app nativa que
lo intente pasa por el Credential Manager de la plataforma, y ese
camino tiene una trampilla sobre la que toda la industria tropieza
desde noviembre de 2025:

1. La app pide al gestor de credenciales del dispositivo (Bitwarden
   contra tu propio Vaultwarden, Google Password Manager, ...) una
   passkey.
2. Antes de soltarla, el gestor debe probar que *la app* tiene derecho
   a usar las passkeys de este dominio. La app Android de Bitwarden lo
   hace a través de la **Digital Asset Links API de Google** - la
   comprobación que la propia documentación del gestor de credenciales
   de Google recomienda. Es una búsqueda sobre un archivo *público*:
   ninguna clave, ninguna contraseña, ningún material de passkey sale
   de tu gestor de contraseñas, autoalojado o no.
3. Esa API recupera `https://<host>/.well-known/assetlinks.json` **sin
   seguir redirecciones** y en la práctica con la forma DNS-raíz del
   host (`https://<host>.`).
4. Responde a cualquiera de las dos peticiones con una redirección o
   un 404 - un vhost que simplemente no conozca el nombre con el punto
   final basta - y el gestor rechaza con un mensaje genérico:

   > "Diese App unterstützt keine Passkeys" / "Passkeys are not
   > supported for this app"

Todo lo demás puede estar perfecto - archivo presente, JSON válido,
huellas de certificado correctas - la comprobación falla igual.

**Esto no es tu error ni el de fxcloud.** Revolut vivió con
exactamente este error durante meses (bitwarden/android#6164,
noviembre de 2025 a julio de 2026), el tracker de Google aún lleva el
bug (issue 460172858), y Bitwarden publicó un arreglo y lo retiró otra
vez porque la coincidencia estricta es lo que dice la especificación.
Nadie debería explicarle a sus usuarios una rareza de una API de
Google - esta sección existe para que puedas reenviarla en lugar de
escribirla tú mismo.

**Operadores - la lista que mantiene contento a todo gestor:**

- `/.well-known/assetlinks.json` responde **directamente** con `200` y
  `Content-Type: application/json` - ninguna redirección en ninguna
  parte de la URL **https** (la API DAL se niega a seguirla).
- La misma URL responde con el **punto final** en el host:
  `https://your.domain./.well-known/assetlinks.json`. Con nginx, una
  línea en el mismo bloque server:
  `server_name your.domain your.domain.;` - en una configuración con
  proxy es casi siempre el proxy delante de fxcloud, no fxcloud mismo.
- El archivo lista **todo certificado que pueda firmar una compilación
  instalada**: clave de depuración local, clave del APK de release, y
  bajo Play App Signing tanto la clave clásica de Google como la
  poscuántica. Una declaración por huella: algunos verificadores solo
  leen la primera entrada.

**Usuarios llegados aquí desde el error:** nada en tu teléfono puede
arreglar esto - el operador de tu instancia aplica la lista de arriba.
La interfaz web mientras tanto te conecta con la misma passkey. Tras la
corrección del operador, deja un momento al veredicto en caché de Google
(diez minutos a un día) antes de reintentar en la app.

**Passkeys ligadas al dispositivo («This device»)** las crea y usa el
navegador pero el gestor no siempre las ofrece a las apps nativas -
observado con Google Password Manager, donde tales claves nunca
aparecen en la lista de passkeys y a la app se le dice "no sign-in
available". Si la hoja de creación tampoco ofrece almacenamiento de
cuenta (solo "this device", "otro dispositivo", NFC/USB), las passkeys
de app nativa simplemente no están disponibles en ese dispositivo: usa
la interfaz web, que maneja toda passkey que el dispositivo pueda
guardar.

**Sobre funcionar sin Google:** el camino Bitwarden/Vaultwarden envía a
Google solo la búsqueda de archivo público descrita arriba - tus claves
se quedan en tu servidor. Los gestores que recuperan el archivo ellos
mismos (Google Password Manager lo hace) funcionan incluso sin el
punto final, pero entonces las passkeys viven en el almacén de ese
gestor. Si tu postura es "mis datos se quedan conmigo" - y si lees
fxcloud, lo es - corrige más bien la línea del proxy: una línea, y todo
lo demás sigue siendo tuyo.

## 13. HTTPS detrás de un proxy inverso (ejemplo completo)

fxcloud habla HTTP plano, un proxy inverso termina TLS delante de él.
Las passkeys son la razón de un ajuste extra: WebAuthn liga cada
passkey al `scheme://host[:port]` exacto bajo el que se creó, y el
navegador envía su `Origin` en cada petición de passkey. fxcloud
compara esa cabecera con el origen que deduce del scheme reenviado y
de `Host` - y, tras un proxy que reescribe `Host` o no reenvía el
scheme, los dos discrepan.

El síntoma es este error, al añadir o usar una passkey:

```
bad request: Origin does not match this server's address - set
FXCLOUD_ORIGIN to the URL users open it under
```

La corrección es una sola variable de entorno: dile a fxcloud la URL
bajo la que los usuarios lo abren de verdad. Ejemplo completo con nginx
en `cloud.example.com` y fxcloud en el mismo host, puerto 8080:

**1. fxcloud** (unidad systemd, o el shell para una prueba rápida):

```bash
FXCLOUD_BIND=127.0.0.1 FXCLOUD_PORT=8080 \
FXCLOUD_SECURE_COOKIE=1 \
FXCLOUD_ORIGIN=https://cloud.example.com \
./fxcloud
```

En el archivo de unidad provisto (`deploy/fxcloud.service`) las mismas
dos líneas, comentadas, esperan en la sección environment:

```ini
# Activar al servir en HTTPS tras un proxy inverso que termina el TLS:
# Environment=FXCLOUD_SECURE_COOKIE=1
# La URL exacta bajo la que los usuarios abren fxcloud - requerido para
# passkeys cuando un proxy reescribe Host o termina el TLS (p. ej. https://cloud.example.com):
# Environment=FXCLOUD_ORIGIN=https://cloud.example.com
```

**2. nginx** termina el TLS y reenvía:

```nginx
server {
    listen 443 ssl;
    server_name cloud.example.com;

    client_max_body_size 10G;   # mantener en línea con FXCLOUD_MAX_UPLOAD_MB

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

**3. Reinicia fxcloud** (tras cambiar la unidad:
`sudo systemctl daemon-reload && sudo systemctl restart fxcloud`).

Reglas para el valor de `FXCLOUD_ORIGIN`:

- Debe igualar lo que la barra de direcciones muestra como origen:
  scheme, host, y puerto si no es el predeterminado del scheme (443
  para https, 80 para http) - y **sin barra diagonal final**, sin
  ruta.
- Si los usuarios alcanzan la instancia bajo varios nombres, las
  passkeys funcionan bajo el configurado aquí; elige la URL canónica.
- Solo afecta a WebAuthn. Todo lo demás sigue funcionando con las
  cabeceras de proxy del bloque nginx de arriba, y ponerlo es inocuo
  cuando no hay proxy de por medio.

Sin `FXCLOUD_ORIGIN`, fxcloud deduce el origen por petición de
`X-Forwarded-Proto` (o `FXCLOUD_SECURE_COOKIE`) más `Host`, lo cual es
correcto cuando el proxy los pasa ambos sin tocar - y erróneo en el
momento en que no lo hace.

## 14. WebDAV

fxcloud habla WebDAV en **`/dav/`** con autenticación HTTP Basic (tu
nombre de usuario fxcloud + contraseña; las passkeys son solo web). La
ruta tras `/dav/` es relativa a tu carpeta personal:

```bash
rclone config    # tipo: webdav, url: https://tu-host/dav/, user/pass
rclone lsd remote:

# Windows "Conectar unidad de red" / macOS Finder "Conectar con el servidor" -> /dav/
```

Las cuentas desactivadas reciben 403, las violaciones de cuota 507.
Los archivos cifrados aparecen como texto cifrado y no pueden
escribirse desde un cliente de escritorio (ver
[Cifrado](#11-cifrado)); la interfaz web es la puerta de entrada y
salida para esos.

## 15. Solución de problemas

**«Diese App unterstützt keine Passkeys» / «Passkeys are not supported
for this app»** al entrar desde la app Android: el gestor de
credenciales del dispositivo no pudo verificar la app contra el archivo
assetlinks de tu dominio (la API DAL de Google, las redirecciones y los
puntos finales - la [sección 12](#12-passkeys) tiene toda la historia y
la lista para el operador). Hasta que se corrija, la interfaz web te
conecta con la misma passkey.

**«Origin does not match this server's address - set FXCLOUD_ORIGIN
...»** al añadir o usar una passkey: la URL bajo la que los usuarios
abren fxcloud difiere de lo que fxcloud deduce de las cabeceras de
proxy. Pon `FXCLOUD_ORIGIN` como en la
[sección 13](#13-https-detras-de-un-proxy-inverso-ejemplo-completo) y
reinicia.

**La interfaz de passkeys dice que el navegador bloquea las passkeys**:
estás en HTTP plano (o en una dirección IP) en lugar de HTTPS o
localhost - los navegadores solo exponen passkeys en un contexto
seguro. Sirve fxcloud en HTTPS.

**«Account created. It has to be activated before you can sign in»**:
esperado para toda cuenta tras la primera - un administrador la activa
en **User administration**.

**«account is not activated yet - ask an administrator to activate
it»** al entrar o por WebDAV: misma causa, esta vez sobre una cuenta
existente.

**507 «storage quota exceeded: X of Y used»**: tu cuota está llena -
vacía la papelera (sigue contando), elimina archivos, o pide a un
administrador que suba la cuota.

**Los archivos cifrados no se abren**: la frase de paso de
almacenamiento no está desbloqueada en esta pestaña (las claves solo
viven en la memoria de la pestaña) - usa el panel de desbloqueo; si la
frase de paso se olvidó, la clave de recuperación de la configuración
la recupera.

**Las escrituras de clientes de sincronización fallan en archivos
cifrados**: los clientes de escritorio no cifran; WebDAV sirve esos
archivos como texto cifrado, de solo lectura. Usa la interfaz web para
el contenido cifrado.

**La página de acceso está muerta: las pestañas Passkey / Create
account no reaccionan, la página muestra inglés pese a que tu navegador
está en español, y enviar simplemente devuelve el formulario sin
error**: JavaScript está apagado para fxcloud. En algunos dispositivos
este es el predeterminado para apps web recién instaladas y el diálogo
de instalación no ofrece interruptor (reportado en un Google Pixel; un
Samsung no ofrecía el ajuste en absoluto) - el script de la página es
lo que conecta las pestañas e intercepta el formulario, sin él el
navegador cae a una simple recarga. Solución: mantener pulsado el icono
de fxcloud, abrir **Ajustes**, activar **JavaScript** (o Chrome >
Ajustes > Configuración de sitios > JavaScript), reabrir la app. Otra
causa con solapamiento parcial: si las pestañas reaccionan y la página
está en tu idioma pero el acceso sigue rebotando al formulario, es la
cookie de sesión la que se descarta - comprueba que la barra de
direcciones diga `https://` y borra los datos del sitio en los ajustes
del navegador.