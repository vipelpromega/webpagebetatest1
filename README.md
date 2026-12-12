# webpagebetatest1

Página web en HTML, CSS y JavaScript puro, con estilo Windows 11. Las cuentas y los
códigos de registro viven en un servidor (Supabase), así que se puede entrar desde
cualquier dispositivo.

## Páginas

- **Casa** (`index.html`): página principal.
- **Eventos** (`eventos.html`, antes «Temporizador»): las subcategorías **Temporizadores** (`#temporizadores`) y **Eventos** (`#eventos`, por ahora vacía) están como pestañas con icono en la página y como lista desplegable en la barra (flecha solo visible con la barra extendida; la lista se cierra al contraer la barra). Solo para usuarios registrados. `temporizador.html` redirige a la nueva página.
  - **Temporizadores**: lista en cuadrícula (por defecto) o vertical (se recuerda). Cada tarjeta muestra `meses:días:horas:minutos:segundos`, el nombre, una barra con el tiempo restante (color de acento de quien mira) y, en la vista vertical, «Finaliza en: 5m 0d → 23h 0m → 59m 0s». Un clic abre `eventos.html#temporizadores#<id>`: pantalla completa con dígitos que ruedan, esferas con desenfoque (55 s / 65 s) y un icono de información (ⓘ) con fecha, estado, descripción e imagen. Al cambiar de vista las tarjetas se animan con escala.
  - **Evento importante** (clic derecho → «Evento importante», solo fundadores y @yauyo): cuando faltan menos de 2 días, todas las páginas (y el temporizador a pantalla completa) muestran partículas y estrellas que suben por el fondo; cada 0,7 s hay un «latido» (la velocidad se dispara y vuelve a bajar) con un pequeño destello, más fuerte cuanto más cerca del final. Se desactiva con «reducir movimiento».
  - **Crear / editar / borrar** (botón «+», papelera y clic derecho sobre un temporizador → Editar / Eliminar): solo fundadores y @yauyo (lo comprueba el servidor: `crear_temporizador`, `borrar_temporizador`). Nombre, fecha, hora, descripción (máx. 500) y **una** imagen opcional, con vista previa en cuadrícula y en lista vertical (se encuadra arrastrando cualquiera de las dos). Tabla `temporizadores` (ejecuta `supabase/schema.sql`).
- **Configuración** (`configuracion.html`): tema claro/oscuro y cuenta (nombre de visualización,
  cerrar sesión).

## Acceso y registro

Al entrar aparece una pantalla que pide un **código de administrador**:

1. Con un código válido → registro (nombre de visualización, nombre de usuario y contraseña).
   Cada código **se puede usar una sola vez**.
2. "Ya tengo cuenta" → inicio de sesión (funciona desde cualquier dispositivo).
3. "Entrar como invitado" → acceso limitado (por ahora Eventos está bloqueado).

Los códigos **no se generan en esta web**, sino en el **panel de administración** (página aparte y
privada, repositorio `adminwebpagetest1`). Allí un administrador autorizado (inicio de sesión con
GitHub + verificación en dos pasos) crea, consulta y borra claves. Cada clave se muestra completa
una sola vez; en el servidor solo se guarda su huella. Al introducir una clave válida, el registro
muestra el "Nombre de identificación" con el que se creó.

## Puesta en marcha del servidor

1. Crea un proyecto en [supabase.com](https://supabase.com) (plan gratuito).
2. **SQL Editor → New query**, pega [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**.
   (Para empezar de cero, ejecuta antes [`supabase/reiniciar.sql`](supabase/reiniciar.sql): borra cuentas y claves.)
3. Pon la URL del proyecto y la clave pública (publishable) en `js/supabase-config.js`.
4. Autoriza al administrador del panel (ver el final de `schema.sql`) y crea claves desde el panel.

## Cómo está protegido

- Las tablas no son accesibles desde la página: no tienen permisos para la clave pública y
  tienen RLS activado. Solo se entra por las funciones SQL de `supabase/schema.sql`, que
  validan todo en el servidor.
- Las contraseñas se guardan con bcrypt; los códigos y los tokens de sesión, solo como
  huella SHA-256.
- Límite de intentos: 5 contraseñas erróneas por usuario (30 s de bloqueo) y 8 códigos erróneos
  por IP (60 s).
- La clave que va en `js/supabase-config.js` es **pública** a propósito. **Nunca** subas al
  repositorio la clave `secret` / `service_role` ni la contraseña de la base de datos.

## Limitaciones

- Qué secciones ve un invitado se controla en la propia página: esconde botones y avisos, pero
  quien sepa de programación puede saltárselo. Sirve para ordenar la experiencia; si algún día
  hay datos privados, deben protegerse en el servidor.
- Los proyectos gratuitos de Supabase se pausan tras 1 semana sin actividad: si pasa, el
  registro y el inicio de sesión no funcionan hasta reactivar el proyecto en su panel.
- La sesión dura 30 días y se guarda en el navegador (`localStorage`).

### Cambiar qué ven los invitados

Las secciones restringidas se marcan con `data-acceso="miembro"` (en el `<body>` de la página y
en su botón de la barra lateral).

## Personalización, idioma y sesiones

- **Color de acento** (Configuración → Apariencia): 8 colores sólidos y 6 degradados recomendados, o uno propio (sólido o degradado con dirección). Se guarda en este navegador (`acento`) y el texto se ajusta solo para mantener buen contraste.
- **Idioma** (Español / English): se guarda en `idioma`. La traducción está en `js/i18n.js` (diccionario); para añadir textos nuevos, agrega su traducción ahí.
- **Sesiones activas** (Configuración → Cuenta): lista de dispositivos con la sesión abierta, con opción de cerrar una o todas las demás. Requiere volver a ejecutar `supabase/schema.sql` (añade columnas a `sesiones` y las funciones `mis_sesiones`, `cerrar_sesion`, `cerrar_otras_sesiones`).
- **Principal**: hora y fecha del dispositivo y clima con [Open-Meteo](https://open-meteo.com) (sin clave). La ciudad se guarda en el navegador; el CSP permite `api.open-meteo.com` y `geocoding-api.open-meteo.com`.

## Historial, tema del sistema y suspensión

- **Historial de inicios de sesión**: ya no se muestra a los usuarios (se quitó de Configuración y la función `mi_historial`); solo lo ve el administrador en la página de administración. Se conserva 180 días en la tabla `historial`.
- **Tema "Sistema"** (Configuración → Apariencia): sigue el modo claro/oscuro del dispositivo y cambia al instante cuando el dispositivo cambia. Es el valor por defecto.
- **Cuentas suspendidas**: un administrador puede suspender una cuenta (cierra sus sesiones y no la deja entrar). Al intentarlo ve «Tu cuenta está suspendida».
- Para activarlo, vuelve a ejecutar `supabase/schema.sql` (no hace falta `reiniciar.sql`).

## Medidor, fondos, tema OLED y preferencias que viajan

- **Medidor de seguridad** (al crear la cuenta): barra de 5 niveles con entropía y tiempo estimado de adivinación, calculado en el navegador; nada se envía. La página «Contraseñas» (generador) se eliminó.
- **Tema OLED** (Configuración → Apariencia): como Oscuro pero con negro puro (#000) y superficies casi negras; también existe en la página de administrador.
- **Listas desplegables**: el modo (Sistema / Oscuro / OLED / Claro) y la dirección del degradado del acento se eligen en listas desplegables.
- **Difuminado de las tarjetas** (Configuración → Apariencia): interruptor para el efecto de cristal esmerilado (blur) en las tarjetas; activado por defecto, viaja con la cuenta.
- **Fondo de la página** (Configuración → Apariencia): 6 fondos (degradados) o una imagen propia (se reduce a ≤1600 px y se guarda solo en ese dispositivo). «Restablecer a normal» quita el fondo y la imagen.
- **Preferencias de la cuenta**: con la sesión iniciada, el tema, el color de acento, el idioma y el fondo (los predefinidos) se guardan en `usuarios.preferencias` y se aplican al iniciar sesión en cualquier dispositivo. El servidor solo acepta valores conocidos (`guardar_preferencias`).
- **Usuarios** (Principal): tarjeta vertical a la derecha con la foto y el nombre de los usuarios registrados; un punto verde indica quién está en línea (sin punto = desconectado). Cada fila es un enlace al **perfil** de ese usuario. «En línea» = la página abierta y visible envió un latido (cada 20 s). Al cerrar o salir de la página se avisa al servidor (`desconectando`, con `keepalive`) y la lista, que se refresca cada 2 s, lo muestra desconectado en ~2 s (si hay otra pestaña abierta no se marca). Los usuarios en línea suben al principio con una animación (se omite con «reducir movimiento»).
- **Visibilidad** (Configuración → Visibilidad, se guarda sola; se pueden marcar **varias** opciones): *Todos* (los usuarios registrados ven tu estado; opción extra «Visible también para los invitados»), *Nadie* (excluyente; también es lo que queda si desmarcas todo) y *Amigos / Mejores amigos / Personas que sigo / Seguidores*, que por ahora no hacen nada (no muestran tu estado). Por defecto: Todos, sin invitados. Quien no puede ver tu estado te ve siempre **offline** (nunca desapareces de la lista). Los invitados ven a todos con foto y nombre (sin el usuario); el estado real solo de quien activó «visible para invitados».
- **Menú de cuenta** (foto de la barra): al pulsar tu foto y nombre vas a tu página de cuenta (`perfil.html`). Ahí mismo eliges tu **estado**: *En línea*, *Desconectado* (los demás te ven desconectado aunque uses la página) y *No molestar* (por ahora no hace nada).
- **Perfil** (`perfil.html`, el tuyo; `perfil.html?id=<id>` el de otro usuario): foto, nombre, estado y, para usuarios registrados, @usuario y «Miembro desde». Los invitados ven una versión limitada. Función `perfil_usuario`; si el perfil no existe o está suspendido se muestra un aviso.
- **Países de acceso** (administrador): el servidor guarda el país de cada acceso si la petición trae la cabecera `cf-ipcountry` (Supabase pasa por Cloudflare). Si no llega, aparece como «Desconocido».
- Vuelve a ejecutar `supabase/schema.sql` (no hace falta `reiniciar.sql`).


## Configuración: tarjetas flotantes y lista de idioma

En **Cuenta**, «Cambiar nombre» y «Cambiar contraseña» abren una tarjeta flotante (Escape, clic fuera o «Cancelar» la cierran). El **idioma** se elige en una lista desplegable. Desde el panel de administración, crear una clave ahora exige también la contraseña maestra (`admin_crear_clave(p_nombre, p_maestra)`; vuelve a ejecutar `supabase/schema.sql`).

## Seguir a otros usuarios

En cada perfil ajeno hay un botón **Seguir / Dejar de seguir** y un texto con los **seguidores** y a cuántas personas **sigue** (tabla `seguimientos`, función `seguir`). Con eso funcionan dos opciones de Visibilidad:

- **Personas que sigo:** los usuarios a los que tú sigues pueden ver tu estado.
- **Seguidores:** los usuarios que te siguen pueden ver tu estado.

Se pueden combinar entre sí y con las demás; los invitados solo ven el estado de quien eligió «Todos» y «visible para invitados». Las listas desplegables usan una lista propia (`js/desplegable.js`) que mantiene el `<select>` original como fuente del valor. El resaltado de texto seleccionado usa el color predeterminado del navegador. Vuelve a ejecutar `supabase/schema.sql` para crear la tabla y las funciones.

### Lista de seguidores y seguidos
En el perfil, «seguidores» y «siguiendo» son botones con icono; al pulsarlos se abre una tarjeta flotante con las personas (cada fila lleva a su perfil). Quién puede abrir esas listas se elige en Configuración → Visibilidad → «¿Quién puede ver tus seguidores y a quién sigues?» (mismas opciones que el estado, sin invitados; funciones `guardar_visibilidad_seguim` y `lista_seguimiento`). Los números siempre se ven. Las tarjetas de Visibilidad vienen plegadas y se despliegan al pulsar; la fila plegada resume lo elegido. Vuelve a ejecutar `supabase/schema.sql`.

### Amigos, mejores amigos y notificaciones
En cada perfil ajeno hay «Agregar amigo»: envía una **solicitud** y la otra persona ve «Aceptar amigo» (y «Rechazar») en su perfil y en sus notificaciones. Si las dos se la envían, queda aceptada sola. La amistad es de dos sentidos y «Quitar amigo» la quita en ambos lados. El botón «Mejor amigo» **solo aparece cuando ya son amigos** y también necesita aceptación («Aceptar mejor amigo»); sin lista. Los mejores amigos llevan un icono dorado de dos personas junto al nombre (tarjeta Usuarios, perfiles y listas). Los amigos tienen su lista en el perfil (botón «amigos»), controlada por la misma configuración que seguidores y siguiendo; las opciones «Amigos» y «Mejores amigos» de Visibilidad usan solo amistades aceptadas.

En la barra, encima de la foto de perfil, está **Notificaciones** con un contador (se consulta cada ~10 s). Avisa de las solicitudes de amistad y de mejor amigo (se aceptan o rechazan desde el panel) y de quién empezó a seguirte (se descarta). Se consulta cada 5 s con una «firma» ligera: si cambia, el panel abierto se actualiza solo y lo nuevo sale como **sub-notificación** arriba a la derecha (entra desde fuera de la página por la derecha y se va sola). Los botones del perfil son solo iconos; el texto sale como tooltip. Si alguien reenvía una solicitud 3 veces en 30 min a la misma persona (p. ej. tras rechazos), el siguiente intento muestra una sub-notificación («Has enviado demasiadas solicitudes…») y el botón queda desactivado 30 min (se mantiene al recargar). Tablas `amistades`, `solicitudes_amistad`, `solicitudes_intentos`; funciones `amistad`, `notificaciones_cantidad`, `notificaciones`, `descartar_notificacion`. Vuelve a ejecutar `supabase/schema.sql`: las amistades de la versión anterior (de un solo sentido) pasan a ser solicitudes pendientes para la otra persona.

**Administradores de la página:** se asignan desde el panel de administración (Perfiles → detalle de la cuenta → «Hacer administrador», pide la contraseña maestra). Llevan un sello de verificado (círculo con dientes y palomita) junto al nombre, visible para todos, también invitados (tarjeta Usuarios, perfiles, listas y notificaciones). Columna `usuarios.es_admin_web`, función `admin_asignar_admin_web`.

Apariencia: «Elige tu modo», «Fondo de la página», «Color de acento» y «Sesiones activas» son tarjetas plegables con flecha, como Visibilidad; modo y fondo usan miniaturas estilo «Temas» de Windows 11. Las sub-notificaciones no tienen botón de cerrar: se van solas a los ~3 s. Las miniaturas de fondo imitan las de «Temas» de Windows 11 (fondo + ventanita con la barra del color de acento) y la barra lateral es de cristal esmerilado (se apaga con «Difuminado de tarjetas y barra»).

Las tarjetas de Visibilidad solo tienen una flecha a un lado, se despliegan con una animación suave y se cierran solas poco después de cambiar una opción.

**Roles:** `Fundador` (prioridad 1, sello azul con palomita) y `Administrador` (prioridad 2, sello violeta con estrella), ambos con degradado. Junto al nombre se muestra el icono del rol con menor número de prioridad. En el perfil, una fila de iconos (con tooltip) muestra todos los roles; el botón «?» abre una tarjeta flotante que explica cada rol. El fundador es solo `@yauyo` (se asigna al ejecutar `schema.sql` si no hay fundador). Si esa cuenta se borra, en la consola del panel de administración `fundador <usuario>` lo asigna únicamente cuando `yauyo` no existe y no hay otro fundador.

**Descripción:** cada usuario puede añadir o editar una descripción (hasta 300 caracteres) en su perfil; todos la ven. Función `guardar_descripcion`.

**Roles editables:** los roles viven en la tabla `roles` (asignación en `usuario_roles`; Fundador y Administrador son roles del sistema). Se crean, editan, borran y asignan desde el panel de administración (sección *Roles* y detalle de cada cuenta en *Perfiles*, con contraseña maestra). Cada rol tiene nombre, descripción, prioridad, forma (dentado, círculo, cuadrado, triángulo, rombo, hexágono, escudo, estrella o sin forma), símbolo (palomita, estrella, corazón, rayo, corona, llama, cruz, punto o ninguno) y color sólido o degradado. El aspecto solo admite esos valores fijos y colores `#rrggbb`. Hay que volver a ejecutar `supabase/schema.sql`.

## Prototipo de interfaz
Animaciones de entrada/salida de tarjetas y cambio de página, selector de color propio (`js/selector-color.js`) y botones largos como iconos con tooltip.

## Perfil ampliado, bloqueos, insignias y solicitudes
- **Perfil** (Configuración → Cuenta → Perfil): estado personalizado (60 caracteres), cumpleaños (los demás solo ven día y mes), enlaces de YouTube, Spotify y Roblox (solo `https` y del sitio correspondiente; se abren con `noopener noreferrer nofollow`) y banner (imagen recortada y reducida en el navegador, color sólido o degradado con ángulo). En el perfil, el banner ocupa todo el ancho de la tarjeta y el estado personalizado se ve como un pensamiento arriba a la derecha de la foto. Tu estado se cambia directamente en esa burbuja (clic, escribir, Enter). La imagen del banner conserva su proporción y se puede arrastrar (o mover con las flechas) para elegir qué parte se ve; los botones «Color sólido» y «Degradado» abren sus selectores de color. Cada cuenta tiene un color propio (calculado a partir de su identificador): es el fondo de su foto y de su banner mientras no suba una imagen, y vuelve a él al quitarla. El estado ya no se edita en Configuración, solo desde la burbuja.
- **Bloquear usuarios** desde su perfil: se quitan seguimientos y amistades, no pueden enviarse solicitudes y dejan de verse en listas y perfiles. La lista para desbloquear está en Configuración → Visibilidad.
- **Insignias de antigüedad** en la lista de roles (no junto al nombre): 1 día, 1 mes, 3 meses, 6 meses, 1 año, 3 años y 5 años o más. Cada cuenta tiene solo la más alta que cumple; al llegar al siguiente plazo mejora sola. En «¿Qué son los roles?» van agrupadas en una sola entrada, «De tiempo», que abre otra tarjeta al costado con las 7 insignias, la edad de la cuenta y la próxima meta.
- **Reportar usuarios**, **Eliminar cuenta** (tarjeta «Razón») y **Recuperación de cuenta** (en el inicio de sesión, bajo la contraseña) envían una solicitud al panel de administración (sección *Solicitudes*). Los reportes y la recuperación admiten hasta 3 imágenes (PNG, JPG o WebP, reducidas en el navegador); la recuperación exige además correo y teléfono. La recuperación responde igual exista o no la cuenta y admite 3 envíos por hora por IP.
- **Aviso de inicio de sesión en dispositivo nuevo**: llega como notificación («Fui yo» / «No fui yo»). El primer dispositivo de una cuenta no avisa; actualizar el navegador tampoco cuenta como dispositivo nuevo.
- Hay que volver a ejecutar `supabase/schema.sql` (es seguro repetirlo).

## Panel de administración y mensajes globales

- Sección **Panel de administración** en la barra (`panel.html`): solo la ven y pueden usarla los usuarios con el rango «Administrador» y la cuenta `@yauyo`. El permiso se comprueba siempre en el servidor (`privado.puede_panel`); ocultar el enlace es solo cosmético.
- Tarjeta **Mensajes**: un cuadro que empieza con una línea y crece al escribir (Enter envía, Mayús+Enter salta de línea; máx. 500 caracteres), botón de enviar con icono, confirmación y envío a todos los usuarios (máx. 5 por minuto). El botón del reloj abre una tarjeta flotante con los enviados (cuántas personas los vieron y «Retirar»).
- Lo ven usuarios **e invitados** en cualquier página, como una ventana con desenfoque arriba, un poco abajo y al centro, con la foto, el nombre y el icono del rol de quien lo envió (como en los perfiles). Su tamaño se ajusta al texto, no se puede cerrar y desaparece sola a los 5 segundos. Se consulta cada 3 s y no vuelve a salir (en cuentas, se recuerda en el servidor; en invitados, en el navegador; los invitados solo reciben mensajes de los últimos 10 minutos). Los usuarios reciben los de los últimos 3 días posteriores a su registro.
- SQL: `enviar_mensaje_global`, `mensajes_pendientes`, `descartar_mensaje`, `mensajes_enviados`, `retirar_mensaje_global` y `mensajes_publicos` para invitados (tablas `mensajes_globales` y `mensajes_vistos`, con RLS y sin acceso directo).

## Anuncios

- Sección **Anuncios** en la barra (`anuncios.html`): la ve todo el mundo, también los invitados. Solo **fundadores y administradores** (y `@yauyo`) ven el formulario para publicar (título de hasta 80 caracteres y texto de hasta 2000) y el botón de borrar; el permiso lo comprueba siempre el servidor (`privado.puede_anunciar`).
- Cada anuncio muestra la foto, el nombre, el icono del rol y la fecha de quien lo publicó. Se ordenan del más nuevo al más antiguo (se muestran los últimos 50) y la lista se actualiza sola.
- Cuando hay un anuncio que aún no has visto, aparece un punto junto a «Anuncios» en la barra (se recuerda en el navegador).
- SQL: `publicar_anuncio`, `listar_anuncios` (pública), `borrar_anuncio`, `ultimo_anuncio` (tabla `anuncios` con RLS).

## Encuestas

- En el **Panel de administración** hay dos pestañas con icono (**Mensajes** y **Encuestas**). En «Encuestas» se escribe la pregunta, se agregan de 2 a 10 opciones (botón «+»), se pone el **tiempo en segundos** (1 a 604800) y se marca (o no) **Voto anónimo**. El reloj muestra las encuestas publicadas, con «Retirar».
- Al costado aparece la tarjeta **«Encuestas en vivo»** con los resultados al instante y un botón **Finalizar encuesta**. Al finalizar, la barra de tiempo baja a 0 con animación y se ve el texto «Encuesta finalizada por un administrador» (también para los demás).
- **Ventana global:** mientras hay una encuesta abierta se ve en **cualquier página** (excepto el panel, donde ya está la tarjeta en vivo), también para quien la envió y para los invitados (solo ven). No se puede cerrar: se va cuando acaba el tiempo o la finaliza un administrador. Un botón arriba a la derecha la **minimiza** a una tarjeta pequeña (con las opciones) arriba a la izquierda, con animación; el estado se mantiene al cambiar de página.
- Cada opción muestra el **porcentaje junto a su nombre** y una barra de resultados. El voto se refleja al instante y se confirma por detrás. Si el voto es **público** se ven hasta **4 fotos** de quienes votaron y un «+N» con el resto; si es **anónimo** el servidor nunca envía quién votó. Se puede cambiar el voto hasta que termine.
- Las encuestas **no** aparecen en «Anuncios» (ni cambian su punto de novedades).
- SQL: `publicar_encuesta` (con `p_segundos`), `listar_encuestas` (pública), `votar_encuesta`, `finalizar_encuesta`, `retirar_encuesta`, `encuesta_sin_votar` (tablas `encuestas`, `encuesta_opciones`, `encuesta_votos` con RLS). El tiempo se calcula con la hora del servidor.

- Panel de administración: las tarjetas se mueven y cambian de tamaño con animación (al agregar opciones, cambiar de pestaña o aparecer/desaparecer «Encuestas en vivo»); una encuesta cerrada se desvanece antes de irse.

## Música de espera (solo administradores)

Junto al botón de añadir temporizador hay un botón (solo icono) que abre la tarjeta **Música de espera**:

- **Activar/desactivar** la música.
- **Añadir música** (MP3, M4A, OGG o WAV, hasta ~6 MB, máx. 10). Se muestra en la lista al lado de la tarjeta.
- **Ritmo**: *Normal* (usa `PERIODO` de `js/latidos.js`, ahora 525 ms) o *Personalizado* (botón **Grabar ritmo**: suena la música y cada clic/barra espaciadora guarda una línea; el latido aparece cuando la música llega a una línea).

Suena solo mientras un temporizador «Evento importante» tenga menos de 2 días. Hay un botón para silenciar y el navegador necesita un primer clic en la página para permitir el sonido. Requiere volver a ejecutar `supabase/schema.sql`.

Reproducción: en la lista de música se elige **En orden** o **Aleatorio**, y el botón de repetir de cada pista la deja sola en **bucle**. Mientras suena, un panel abajo a la derecha (en cualquier página) muestra la pista, el tiempo/duración y el botón de silenciar; al cambiar de página la música sigue donde iba. Límite por archivo: 6 MB.

**Música en cola** (botón visible para todas las cuentas en Eventos → Temporizadores): cualquiera propone música (MP3/M4A/OGG/WAV, hasta 6 MB). La cola muestra quién propuso cada una (nombre y @usuario) y admite como máximo **5** pendientes. Un administrador (fundador o @yauyo) la escucha y la aprueba o rechaza; al aprobarla **sale de la cola y pasa a la lista de música**, y suena **una vez** después de la canción actual (o enseguida si no suena ninguna, aunque no haya un evento importante cerca); luego queda en la lista como una pista más. La de un administrador pasa directo a la lista.

El panel de música es solo un icono hasta que el cursor pasa por encima (crece con animación) y tiene barra de volumen (se recuerda en el navegador).

Detalles de la cola: la propuesta puede subirse como **Anónimo** (no se muestra nombre ni foto, tampoco «Propuesto por:» en el panel); cada propuesta muestra la foto y el @usuario de quien la subió, y su dueño o un administrador puede escucharla con una barra para mover el tiempo. Una música aprobada suena **una sola vez** y después se borra de la lista.

Los latidos del fondo solo salen en la pantalla completa de un temporizador si es un «Evento importante» a menos de 2 días; en los demás la música suena «tapada» (como detrás de una mano: filtro que quita los agudos y baja un poco el volumen). La lista de cola se actualiza sola cada pocos segundos.

**Elegir imagen o audio** (`js/arrastrar.js`): al pulsar cualquier botón que pida un archivo sale una tarjeta grande con borde punteado (como la de subir vídeos de YouTube). Imágenes: «Desde este dispositivo», «Del portapapeles» (o Ctrl+V) y arrastrar y soltar. Audio: «Desde este dispositivo» y arrastrar y soltar. Además se puede soltar un archivo directamente sobre la opción sin abrir la tarjeta; con varias opciones en la página se usa la más cercana.

**Proyectos** (`eventos.html#proyectos`, `js/proyectos.js`): lista de proyectos que ve cualquier cuenta; solo fundadores y @yauyo crean, editan o borran (el botón + y, con clic derecho sobre un proyecto, un menú con Editar y Eliminar, igual que en los temporizadores). Cada proyecto tiene título, descripción, categoría (Completado, En proceso, Pendiente o En pausa) y etapas con nombre, progreso (0-100) e icono: uno de 12 de ejemplo o un `.ico`/PNG propio de hasta 100 KB (se sube con la tarjeta de arrastrar y soltar). La tarjeta muestra el progreso medio de sus etapas y se puede filtrar por categoría. En la lista cada proyecto solo muestra la «Etapa actual» (las etapas marcadas como «Etapa importante», con su categoría a la derecha); al pulsarlo se abre una tarjeta con título, descripción, progreso y las etapas en una lista desplegable. Las barras de las categorías «En proceso» tienen un brillo que las recorre, como la de carga de Windows. El porcentaje de cada etapa se puede escribir en una caja de texto, y cada etapa tiene su propia categoría. Iconos de categoría: Completado = círculo con palomita, En proceso = anillo de carga según el progreso, En pausa = círculo con dos barras (gris), Pendiente = círculo discontinuo con un reloj (rojo). Cada proyecto puede llevar una imagen de portada (JPG, PNG, WebP o GIF; se reduce a 720 px y se guarda como JPEG de hasta ~250 000 caracteres), que se ve con un degradado de transparencia: en la tarjeta de la lista se desvanece de derecha a izquierda detrás del texto y en la tarjeta flotante de arriba hacia abajo. En el editor la imagen se acomoda arrastrándola y con zoom (barra, rueda del ratón o flechas del teclado, de 100 % a 300 %); el encuadre se guarda y se aplica igual en la lista y en la tarjeta flotante. Las tarjetas con imagen no llevan el degradado de color de su categoría. Cada proyecto puede tener una fecha aproximada de finalización (se elige en el editor, se puede quitar) que se muestra en la tarjeta flotante. Cada proyecto puede llevar hasta 8 tipos (etiquetas con icono y nombre de hasta 30 caracteres, p. ej. «Plataforma»; 12 iconos de ejemplo o un `.ico`/PNG propio): en la lista salen debajo de la descripción y en la tarjeta flotante bajo la barra. La imagen de portada se ve opaca a la derecha y se desvanece hacia la izquierda. La lista y la tarjeta flotante abierta se actualizan solas cada 3 segundos (tiempo real). Si ninguna etapa es importante, la lista no muestra el bloque «Etapa actual». Límites: 50 proyectos y 20 etapas por proyecto. Requiere volver a ejecutar `supabase/schema.sql`.
- Las tarjetas llevan degradados: las de proyecto según su categoría y los temporizadores sin imagen con un degradado de color.

**Eventos** (`eventos.html#eventos`, `js/eventos-lista.js`, `css/eventos-lista.css`): lista de eventos con tarjetas como las de la lista vertical de Temporizadores (fondo oscuro, imagen a la derecha que se desvanece hacia la izquierda; categoría arriba a la derecha y fechas «dd/mm/aaaa - dd/mm/aaaa» abajo a la derecha, con la hora completa en la tarjeta flotante). Cada evento tiene título, descripción, imagen (con encuadre: se arrastra y tiene zoom), categoría (Próximamente rojo, En curso celeste, En desarrollo violeta, Planificación naranja, En evaluación azul, Suspendido gris o Finalizado verde; cada una con su icono; se elige a mano; el filtro es una lista desplegable con punto de color, contador y selección con teclado; `js/filtro.js`, `css/filtro.css`, también usada en Proyectos) y fechas de inicio y de fin, ambas con hora (el fin no puede ser anterior al inicio; también se puede marcar «Sin fecha» y el evento no lleva ninguna, y entonces va al final de la lista). La ven todas las cuentas; solo fundadores y @yauyo crean (botón +), editan o eliminan (clic derecho sobre la tarjeta). Al crear o editar, el cambio se ve al instante y luego se confirma con el servidor. Al pulsar una tarjeta se abre una tarjeta flotante con el detalle. Se puede filtrar por categoría y la lista se actualiza sola cada 3 segundos. Cada evento puede llevar un icono opcional a la izquierda del título (12 de ejemplo o un `.ico`/PNG propio). La imagen se puede girar (0–359°), mover en horizontal y en vertical (arrastrándola) y hacer zoom; el movimiento vertical se limita para que nunca se vea el fondo, y al pasar el ratón por la tarjeta gira 2,5° en sentido horario, despacio (1,3 s), y se acerca un poco (zoom 1,06); el degradado de la imagen es suave (varias paradas, sin corte). La imagen es un cuadrado del tamaño de la diagonal del recuadro, así que al girar nunca se ve el fondo por las esquinas. El degradado de fondo toma el color de la categoría, y las fechas van en cursiva y semitransparentes. Máximo 50 eventos. Requiere volver a ejecutar `supabase/schema.sql`.

## Comunicación (mensajes privados)
Categoría nueva en la barra lateral (`comunicacion.html`). Solo cuentas: los invitados ven el candado y la página queda bloqueada.
- **Solo conversaciones privadas y solo texto** (hasta 1000 caracteres; Enter envía, Shift+Enter hace salto de línea). Se conservan los últimos 1000 mensajes por conversación.
- **¿Quién te puede enviar mensajes?** (Configuración → Visibilidad): Todos, Amigos, Mejores amigos, Personas que sigo, Seguidores o Nadie (se pueden combinar; se guarda al elegir). Se aplica a quien inicia o continúa la conversación; el historial se sigue viendo. Un bloqueo impide escribir en los dos sentidos.
- **Menú del mensaje**: al hacer clic (o clic derecho / Enter) en un mensaje se abre una lista con una fila de reacciones y: *Responder*, *Editar* (solo lo propio, 15 min), *Reenviar*, *Copiar*, *Fijar/Desfijar*, *Seleccionar*, *Reportar* (solo mensajes ajenos) y *Eliminar*.
- **Reenviar**: eliges a quién (tus conversaciones o buscando) y se envía con la marca «Reenviado». **Copiar**: al portapapeles; varios mensajes salen como «[hora] Nombre: texto». **Fijar**: hasta 3 por conversación; una barra arriba muestra el último y salta al mensaje (clic para recorrerlos).
- **Seleccionar**: modo de selección múltiple (Copiar, Reenviar, Eliminar; Esc para salir).
- **Eliminar**: «para mí» (solo lo oculta a quien lo hace) o «para todos» (solo mensajes propios). Lo ajeno solo se elimina para mí.
- **Borradores**: lo que escribes y no envías se conserva al cambiar de conversación (y al recargar, mientras la pestaña siga abierta); en la lista aparece como «Borrador: …» en rojo. Enviar lo borra.
- **Marcar como no leída / leída** y **Archivar** (clic derecho o ⋯ en la conversación). Lo no leído se marca con un punto y cuenta 1 en el contador; las archivadas salen de la lista, quedan bajo «Archivadas (n)» y vuelven solas si te escriben (o al fijarlas).
- **Emojis**: botón junto a la caja de texto con un selector (se inserta donde está el cursor; Esc lo cierra, flechas para moverse).
- El chat ocupa todo el alto disponible de la ventana.
- **Aviso de mensaje nuevo**: en cualquier otra página aparece una sub-notificación arriba a la derecha (foto, quién y el texto) que lleva a Comunicación; no sale para conversaciones silenciadas o archivadas. Seleccionar usa casillas, sin movimientos bruscos.
- **Reportar**: motivo (spam, acoso, inapropiado, otro) y detalle opcional; la otra persona no se entera. Los fundadores tienen la pestaña **Reportes** (con contador de pendientes): ver conversación, resolver, o borrar el mensaje y resolver.
- **Eliminar conversación**: clic derecho (o el botón de tres puntos) → solo desaparece para ti; la otra persona la conserva y reaparece, con los mensajes nuevos, si te escribe.
- **Botón «Enviar mensaje» en el perfil**: solo aparece si su ajuste «¿Quién te puede enviar mensajes?» te lo permite (nunca para invitados ni en tu propio perfil).
- Los mensajes borrados (por su autor o por la moderación) desaparecen solos en la otra pantalla, sin recargar (cada 2 s).
- **«Escribiendo…» y en línea**: en la cabecera de la conversación y como punto verde en el avatar; el estado respeta «¿Quién puede ver tu estado?».
- **Responder** a un mensaje concreto (cita; al tocarla salta y resalta el original) y **reaccionar** con 👍 ❤️ 😂 😮 😢 🙏 (una por persona; repetirla la quita). Las acciones aparecen al pasar el cursor sobre el mensaje.
- **Editar** tus mensajes hasta 15 minutos después de enviarlos (queda la marca «editado»). Los cambios, reacciones y borrados llegan solos a la otra pantalla.
- **Fijar** (hasta 5) y **silenciar** conversaciones desde el menú del clic derecho; las silenciadas no cuentan en el contador de la barra lateral.
- **Buscar dentro de una conversación** (lupa de la cabecera) y **«Ver mensajes anteriores»** (se cargan de 50 en 50).
- Buscar personas por nombre o usuario, contador de no leídos en la barra lateral, «Visto», borrar tus propios mensajes (pulsando dos veces). Se actualiza solo cada pocos segundos (sondeo; no usa Realtime).
- **Moderación**: fundadores y `@yauyo` ven la pestaña «Moderación» (todas las conversaciones, solo lectura sin marcar como leído) y pueden borrar cualquier mensaje. Los mensajes no están cifrados de extremo a extremo.
- Límites: 20 mensajes por minuto y 10 conversaciones nuevas por hora por cuenta.
- Seguridad: las tablas `conversaciones` y `chat_mensajes` no tienen permisos; todo pasa por RPC (`chat_*`) que comprueban sesión y participación. **Vuelve a ejecutar `supabase/schema.sql`.**
