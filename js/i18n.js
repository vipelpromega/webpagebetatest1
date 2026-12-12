// Idioma (es / en). El texto de la página está en español; si el idioma es inglés,
// se traduce por diccionario (también el contenido que se crea después).
(function () {
  var KEY = "idioma";
  var root = document.documentElement;

  function leer() {
    try { var v = localStorage.getItem(KEY); if (v === "es" || v === "en") return v; } catch (e) { /* nada */ }
    return "es";
  }
  var lang = leer();
  root.setAttribute("lang", lang);

  var EN = {
    // Barra y páginas
    "Expandir": "Expand", "Contraer": "Collapse", "Expandir barra": "Expand sidebar", "Contraer barra": "Collapse sidebar",
    "Principal": "Home", "Casa": "Home", "Temporizador": "Timer", "Eventos": "Events", "Temporizadores": "Timers", "Todavía no hay eventos.": "There are no events yet.", "Mostrar subcategorías de Eventos": "Show Events subcategories", "Ocultar subcategorías de Eventos": "Hide Events subcategories", "Configuración": "Settings", "Navegación principal": "Main navigation",
    "Usa la barra de la izquierda para moverte entre páginas": "Use the sidebar on the left to move between pages",
    "Esta es la página principal. Pronto agregaremos más funciones.": "This is the main page. More features are coming soon.",
    "invitado": "guest", "Personaliza la página": "Customize the page", "Cuenta regresiva simple": "Simple countdown",
    // Principal
    "Hora": "Time", "Clima": "Weather", "Hora y fecha de tu dispositivo": "Your device's time and date",
    "Usar mi ubicación": "Use my location", "Buscar": "Search", "Ciudad": "City", "Busca una ciudad": "Search for a city",
    "Tu ubicación": "Your location", "Cargando el clima…": "Loading weather…", "Sensación": "Feels like", "Humedad": "Humidity",
    "Viento": "Wind", "Elige una ubicación para ver el clima.": "Choose a location to see the weather.",
    "No se encontró esa ciudad.": "City not found.", "No se pudo obtener el clima.": "Couldn't get the weather.",
    "No se pudo obtener tu ubicación.": "Couldn't get your location.", "Escribe una ciudad.": "Enter a city.",
    "Despejado": "Clear", "Mayormente despejado": "Mostly clear", "Parcialmente nublado": "Partly cloudy", "Nublado": "Overcast",
    "Niebla": "Fog", "Llovizna": "Drizzle", "Lluvia": "Rain", "Lluvia fuerte": "Heavy rain", "Nieve": "Snow", "Aguanieve": "Sleet",
    "Chubascos": "Showers", "Tormenta": "Thunderstorm", "Tormenta con granizo": "Thunderstorm with hail", "Lluvia helada": "Freezing rain",
    "Datos del clima: Open-Meteo": "Weather data: Open-Meteo",
    // Acceso
    "Acceso": "Access", "Crea tu cuenta": "Create your account", "Crear cuenta": "Create account", "Iniciar sesión": "Sign in",
    "Registrarse": "Sign up", "Registrarse o iniciar sesión": "Sign up or sign in", "Ya tengo cuenta": "I already have an account",
    "Entrar como invitado": "Continue as guest", "Elegir imagen": "Choose image", "Quitar": "Remove", "Cancelar": "Cancel",
    "Para poder registrarse se necesita un código proveniente de un administrador:": "To sign up you need a code from an administrator:",
    "Nombre de usuario:": "Username:", "Nombre de visualización:": "Display name:", "Contraseña:": "Password:",
    "Foto de perfil (opcional):": "Profile photo (optional):", "Foto de perfil": "Profile photo",
    "Puede cambiarlo más adelante": "You can change it later", "Puede cambiarlo cuando quiera": "You can change it whenever you want",
    "De 3 a 20 caracteres: letras, números, punto, guion o guion bajo.": "3 to 20 characters: letters, numbers, dot, hyphen or underscore.",
    "Si no eliges una, se usa la primera letra de tu nombre de usuario. Puedes cambiarla después.": "If you don't choose one, the first letter of your username is used. You can change it later.",
    "Si no eliges una, se usa la primera letra de tu usuario": "If you don't choose one, the first letter of your username is used",
    "Mínimo 8 caracteres.": "At least 8 characters.", "Solo para usuarios registrados": "Registered users only",
    "Como invitado no puedes usar esta sección. Regístrate con un código de administrador o inicia sesión.": "As a guest you can't use this section. Sign up with an administrator code or sign in.",
    "Ajusta tu foto": "Adjust your photo", "Recortar foto de perfil": "Crop profile photo", "Usar esta foto": "Use this photo", "Acercar": "Zoom",
    "Arrastra para moverla y usa el control para acercarla.": "Drag to move it and use the slider to zoom.",
    "Foto: arrastra para moverla; usa el control para acercar": "Photo: drag to move it; use the slider to zoom",
    "código": "code", "contraseña": "password", "texto": "text",
    // Errores
    "Código no válido.": "Invalid code.", "Escribe el código.": "Enter the code.", "Escribe tu contraseña actual.": "Enter your current password.",
    "Escribe tu usuario y tu contraseña.": "Enter your username and password.", "Ese nombre de usuario ya está en uso.": "That username is already taken.",
    "Elige una imagen PNG, JPG o WebP.": "Choose a PNG, JPG or WebP image.", "La imagen no es válida o es demasiado grande.": "The image is invalid or too large.",
    "El nombre de usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo.": "The username must be 3 to 20 characters: letters, numbers, dot, hyphen or underscore.",
    "El nombre de visualización debe tener entre 1 y 30 caracteres.": "The display name must be 1 to 30 characters.",
    "La contraseña debe tener entre 8 y 72 caracteres.": "The password must be 8 to 72 characters.",
    "La contraseña actual no es correcta.": "The current password is incorrect.", "Usuario o contraseña incorrectos.": "Wrong username or password.",
    "Tu sesión expiró. Vuelve a iniciar sesión.": "Your session expired. Please sign in again.",
    "Tu sesión se cerró (la cuenta ya no existe o expiró).": "Your session was closed (the account no longer exists or it expired).",
    "No tienes permiso para hacer esto.": "You don't have permission to do this.", "Ocurrió un error. Inténtalo de nuevo.": "Something went wrong. Please try again.",
    "No se pudo conectar con el servidor. Revisa tu conexión.": "Couldn't reach the server. Check your connection.",
    "El servidor no está listo: falta ejecutar el script supabase/schema.sql.": "The server isn't ready: supabase/schema.sql hasn't been run.",
    "La página aún no está conectada al servidor.": "The page isn't connected to the server yet.",
    "La clave pública del servidor no es válida.": "The server's public key isn't valid.",
    "No se pudo guardar la sesión en este navegador.": "Couldn't save the session in this browser.",
    "La cuenta se creó, pero no se pudo guardar la sesión en este navegador. Inicia sesión.": "The account was created, but the session couldn't be saved in this browser. Please sign in.",
    "Las contraseñas nuevas no coinciden.": "The new passwords don't match.", "La contraseña nueva debe ser distinta de la actual.": "The new password must be different from the current one.",
    // Temporizador
    "Iniciar": "Start", "Pausar": "Pause", "Reiniciar": "Reset", "Continuar": "Resume", "En marcha…": "Running…", "En pausa": "Paused",
    "Ingresa un tiempo mayor a cero.": "Enter a time greater than zero.", "¡Tiempo terminado!": "Time's up!",
    // Configuración
    "Apariencia": "Appearance", "Cuenta": "Account", "Secciones de configuración": "Settings sections", "Personalización": "Personalization",
    "Elige tu modo": "Choose your mode", "Se guarda en este navegador": "Saved in this browser", "Oscuro": "Dark", "Claro": "Light", "Tema": "Theme",
    "Color de acento": "Accent color", "Elige un color sólido o un degradado": "Choose a solid color or a gradient",
    "Recomendados": "Recommended", "Sólido": "Solid", "Degradado": "Gradient", "Personalizado": "Custom", "Color": "Color", "Primer color": "First color",
    "Segundo color": "Second color", "Dirección": "Direction", "Restablecer": "Reset", "Predeterminado": "Default",
    "Azul": "Blue", "Violeta": "Violet", "Rosa": "Pink", "Rojo": "Red", "Naranja": "Orange", "Verde": "Green", "Turquesa": "Teal", "Dorado": "Gold",
    "Océano": "Ocean", "Atardecer": "Sunset", "Aurora": "Aurora", "Neón": "Neon", "Fuego": "Fire", "Bosque": "Forest", "Caramelo": "Candy",
    "Idioma": "Language", "Elige el idioma de la página": "Choose the page language", "Español": "Español", "English": "English",
    "Sesión": "Session", "Cambiar": "Change", "Guardar": "Save", "Nombre actualizado.": "Name updated.", "Foto actualizada.": "Photo updated.",
    "Se usará la letra de tu usuario.": "Your username's letter will be used.",
    "Contraseña": "Password", "Cámbiala cuando quieras; se cerrarán tus otras sesiones": "Change it whenever you want; your other sessions will be closed",
    "Cambiar contraseña": "Change password", "Contraseña actual:": "Current password:", "Contraseña nueva:": "New password:",
    "Repite la contraseña nueva:": "Repeat the new password:", "Guardar contraseña": "Save password",
    "Contraseña actualizada. Se cerraron tus otras sesiones.": "Password updated. Your other sessions were closed.",
    "Mostrar contraseña": "Show password", "Ocultar contraseña": "Hide password", "Mostrar código": "Show code", "Ocultar código": "Hide code",
    "Cerrar sesión": "Sign out", "Volverás a la pantalla de acceso": "You'll return to the sign-in screen",
    "Estás como invitado": "You're a guest", "Algunas secciones están limitadas": "Some sections are limited",
    "Sesiones activas": "Active sessions", "Dispositivos con la sesión de tu cuenta abierta": "Devices where your account is signed in",
    "Este dispositivo": "This device", "Cerrar las demás": "Sign out of all others", "Cerrar": "Close", "Actualizar": "Refresh",
    "No hay otras sesiones activas.": "There are no other active sessions.", "Cargando…": "Loading…",
    "No se pudieron cargar las sesiones.": "Couldn't load the sessions.", "Sesión cerrada.": "Session closed.",
    "Se cerraron las demás sesiones.": "Other sessions were closed.", "Navegador desconocido": "Unknown browser", "Sistema desconocido": "Unknown system",
    "ahora": "just now", "Iniciada": "Started", "Última actividad": "Last activity", "Cuenta (menú)": "Account (menu)",
    "Contraseñas": "Passwords", "Genera contraseñas seguras y mide la fuerza de las tuyas": "Generate strong passwords and check how strong yours are",
    "Generador": "Generator", "Copiar": "Copy", "¡Copiada!": "Copied!", "Generar otra": "Generate another", "Longitud:": "Length:",
    "Mayúsculas (A-Z)": "Uppercase (A-Z)", "Minúsculas (a-z)": "Lowercase (a-z)", "Números (0-9)": "Numbers (0-9)", "Símbolos (!@#$…)": "Symbols (!@#$…)",
    "Evitar caracteres ambiguos (I l 1 O 0 o)": "Avoid ambiguous characters (I l 1 O 0 o)",
    "Elige al menos un tipo de carácter.": "Choose at least one character type.",
    "No se pudo copiar. Selecciónala y cópiala a mano.": "Couldn't copy. Select it and copy it by hand.",
    "Se genera en tu dispositivo con el generador aleatorio del navegador. Nada se envía ni se guarda.": "It's generated on your device with the browser's random generator. Nothing is sent or saved.",
    "Medidor de seguridad": "Strength meter", "Escribe una contraseña para medirla": "Type a password to measure it", "Contraseña a medir": "Password to measure",
    "La contraseña que escribes aquí no sale de esta página.": "The password you type here never leaves this page.",
    "Muy débil": "Very weak", "Débil": "Weak", "Media": "Fair", "Fuerte": "Strong", "Muy fuerte": "Very strong", "Fuerza de la contraseña": "Password strength",
    "Repite muchos caracteres.": "It repeats many characters.", "Contiene una secuencia fácil (como abcd o 1234).": "It contains an easy sequence (like abcd or 1234).",
    "Contiene una contraseña muy común.": "It contains a very common password.", "Solo tiene números.": "It only has numbers.", "Solo tiene letras.": "It only has letters.",
    "Usa 12 caracteres o más.": "Use 12 characters or more.", "Mezcla mayúsculas, minúsculas, números y símbolos.": "Mix uppercase, lowercase, numbers and symbols.",
    "Fondo de la página": "Page background", "Degradados, patrones o una imagen tuya": "Gradients, patterns or an image of your own",
    "Restablecer a normal": "Reset to normal", "Elegir imagen…": "Choose image…", "Fondos": "Backgrounds",
    "La imagen se guarda solo en este dispositivo; el resto de fondos viaja con tu cuenta.": "The image is saved only on this device; the other backgrounds travel with your account.",
    "Normal": "Normal", "Atardecer": "Sunset", "Cuadrícula": "Grid", "Líneas": "Lines", "Puntos": "Dots", "Noche": "Night", "Mi imagen": "My image",
    "La imagen es demasiado grande.": "The image is too large.", "La imagen es demasiado grande para guardarla en este navegador.": "The image is too large to save in this browser.",
    "Preferencias de la cuenta": "Account preferences", "Sincronizar ahora": "Sync now", "Sincronizando…": "Syncing…",
    "Inicia sesión para que tus preferencias viajen contigo": "Sign in so your preferences travel with you",
    "Tu tema, color de acento, idioma y fondo se guardan en tu cuenta y se aplican en tus otros dispositivos": "Your theme, accent color, language and background are saved to your account and applied on your other devices",
    "No se pudieron sincronizar. Se reintentará al cambiar algo": "Couldn't sync. It will retry when you change something",
    "OLED": "OLED", "\"Sistema\" sigue el modo de tu dispositivo; \"OLED\" es un negro puro que ahorra batería en pantallas OLED": "\"System\" follows your device's mode; \"OLED\" is pure black that saves battery on OLED screens",
    "Se guardan solas en tu cuenta y se aplican en tus otros dispositivos: tema, color de acento, idioma y fondo": "They are saved to your account automatically and applied on your other devices: theme, accent color, language and background",
    "Nombre cambiado": "Name changed", "Foto de perfil cambiada": "Profile photo changed", "Contraseña cambiada": "Password changed",
    "Contraseña restablecida por un administrador": "Password reset by an administrator", "Otras sesiones cerradas": "Other sessions closed",
    "Sistema": "System", "\"Sistema\" sigue el modo de tu dispositivo. Se guarda en este navegador": "\"System\" follows your device's mode. Saved in this browser",
    "Historial de inicios de sesión": "Sign-in history", "Tus últimos accesos e intentos fallidos": "Your latest sign-ins and failed attempts",
    "Inicio de sesión": "Sign-in", "Cuenta creada": "Account created", "Intento fallido": "Failed attempt",
    "Intento con cuenta suspendida": "Attempt with suspended account", "No se pudo cargar el historial.": "Couldn't load the history.",
    "Tu cuenta está suspendida. Contacta a un administrador.": "Your account is suspended. Contact an administrator.",
    "Estado": "Status", "No molestar": "Do not disturb", "Ir a mi perfil": "Go to my profile", "Estado de tu cuenta": "Your account status",
    "Difuminado de tarjetas y barra": "Card and sidebar blur", "Efecto de cristal esmerilado (blur) en las tarjetas y en la barra lateral; se nota sobre fondos con color o imagen": "Frosted-glass (blur) effect on cards and the sidebar; most visible over colored or image backgrounds",
    "Dirección del degradado": "Gradient direction", "→ Hacia la derecha": "→ To the right", "↘ Diagonal descendente": "↘ Diagonal down", "↓ Hacia abajo": "↓ Downwards", "↗ Diagonal ascendente": "↗ Diagonal up",
    "Notificaciones": "Notifications", "No tienes notificaciones.": "You have no notifications.", "No se pudieron cargar las notificaciones.": "Could not load the notifications.", "te envió una solicitud de amistad": "sent you a friend request", "quiere ser tu mejor amigo": "wants to be your best friend", "Aceptar amigo": "Accept friend", "Aceptar mejor amigo": "Accept best friend", "Rechazar": "Decline", "Cancelar solicitud": "Cancel request", "Cancelar solicitud de mejor amigo": "Cancel best friend request", "empezó a seguirte": "started following you", "Ver perfil": "View profile", "Descartar": "Dismiss", "Has enviado demasiadas solicitudes en poco tiempo. Podrás volver a intentarlo en": "You have sent too many requests in a short time. You can try again in", "Notificaciones emergentes": "Pop-up notifications", "Administrador de la página": "Site administrator", "Sistema, claro, oscuro u OLED (negro puro que ahorra batería en pantallas OLED)": "System, light, dark or OLED (pure black that saves battery on OLED screens)", "Roles": "Roles", "¿Qué son los roles?": "What are roles?", "Insignias que acompañan el nombre de algunas cuentas": "Badges shown next to some accounts' names", "Prioridad": "Priority", "Si una cuenta tiene varios roles, junto al nombre se muestra el de mayor prioridad (el número más bajo). En su perfil se ven todos.": "If an account has several roles, the highest-priority one (lowest number) is shown by the name. All of them appear on its profile.", "Fundador": "Founder", "Creó la página y es su fundador.": "Created the site and is its founder.", "Administra la página principal.": "Manages the main site.", "junto al nombre": "shown by the name", "Esta cuenta no tiene roles especiales.": "This account has no special roles.", "Agregar una descripción": "Add a description", "Editar descripción": "Edit description", "Cuéntales algo sobre ti": "Tell people something about you", "La descripción es demasiado larga (máx. 300 caracteres).": "The description is too long (max. 300 characters).", "No se pudo guardar la descripción.": "Could not save the description.", "Ver perfil de": "View profile of", "Cambiar nombre": "Change name", "Mejor amigo": "Best friend", "Quitar de mejores amigos": "Remove from best friends", "Agregar amigo": "Add friend", "Quitar amigo": "Remove friend", "Primero agrégalo como amigo.": "Add them as a friend first.", "No se pudo actualizar la amistad.": "Could not update the friendship.", "amigo": "friend", "amigos": "friends", "Amigos": "Friends", "Todavía no tiene amigos.": "No friends yet.", "Ver la lista": "View the list", "Lista privada": "private list", "Este usuario no comparte esta lista.": "This user doesn't share this list.", "Cargando…": "Loading…", "Cerrar": "Close", "Siguiendo": "Following", "No se pudo cargar la lista.": "Could not load the list.", "Todavía no tiene seguidores.": "No followers yet.", "Todavía no sigue a nadie.": "Not following anyone yet.", "Seguir": "Follow", "Dejar de seguir": "Unfollow", "seguidor": "follower", "seguidores": "followers", "siguiendo": "following", "No se pudo actualizar el seguimiento.": "Could not update the follow.", "Perfil": "Profile", "Tu cuenta": "Your account", "Información de la cuenta": "Account information", "Miembro desde": "Member since",
    "Editar mi perfil": "Edit my profile", "Volver a Principal": "Back to Home", "Este perfil no existe o no está disponible.": "This profile doesn't exist or isn't available.", "No se pudo cargar el perfil.": "Couldn't load the profile.",
    "Usuarios": "Users", "usuario": "user", "usuarios": "users", "en línea": "online", "En línea": "Online", "tú": "you", "Desconectado": "Offline",
    "Todavía no hay usuarios registrados.": "There are no registered users yet.", "Nadie ha activado ser visible para invitados.": "Nobody has made themselves visible to guests.",
    "No se pudo cargar la lista de usuarios.": "Couldn't load the user list.",
    "Visibilidad": "Visibility", "¿Quién puede ver tu estado?": "Who can see your status?",
    "Puedes elegir varias opciones. Tu estado indica si estás en línea o desconectado (pronto, más). Se guarda solo al elegir.": "You can choose several options. Your status shows whether you're online or offline (more soon). It saves automatically when you choose.",
    "Todos": "Everyone", "Amigos": "Friends", "Mejores amigos": "Best friends", "Personas que sigo": "People I follow", "Seguidores": "Followers", "Nadie": "Nobody",
    "Todos los usuarios registrados podrán ver tu estado (En línea / Desconectado).": "All registered users will be able to see your status (Online / Offline).",
    "Por ahora esta opción no hace nada.": "This option does nothing for now.", "Tus amigos podrán ver tu estado.": "Your friends will be able to see your status.", "Tus mejores amigos podrán ver tu estado.": "Your best friends will be able to see your status.", "Tus amigos podrán ver estas listas.": "Your friends will be able to see these lists.", "Tus mejores amigos podrán ver estas listas.": "Your best friends will be able to see these lists.", "¿Quién puede ver tus seguidores, a quién sigues y tus amigos?": "Who can see your followers, who you follow and your friends?", "Los usuarios a los que sigues podrán ver tu estado.": "The users you follow will be able to see your status.", "Los usuarios que te siguen podrán ver tu estado.": "The users who follow you will be able to see your status.", "Nadie podrá ver tu estado.": "Nobody will be able to see your status.",
    "Visible también para los invitados": "Also visible to guests", "Las personas sin cuenta que entren como invitados también verán tu foto, nombre y estado.": "People without an account who enter as guests will also see your photo, name and status.",
    "Inicia sesión para configurar tu visibilidad": "Sign in to set your visibility", "Como invitado no tienes un estado que mostrar": "As a guest you have no status to show",
    "No se pudo guardar. Inténtalo de nuevo.": "Couldn't save. Try again.", "No se pudo cargar tu visibilidad.": "Couldn't load your visibility.",
    "Cambiar foto de perfil": "Change profile photo", "Más secciones": "More sections"
  };

  var PATRONES = [
    [/^Demasiados intentos\. Espera (\d+) s\.$/, "Too many attempts. Wait $1 s."],
    [/^Sesión iniciada como @(.+)\.$/, "Signed in as @$1."],
    [/^Nombre de identificación: (.*)$/, "Identification name: $1"],
    [/^(.*) \(requiere cuenta\)$/, function (m) { return tr(m[1]) + " (account required)"; }],
    [/^(.*) · cuenta$/, "$1 · account"],
    [/^Mostrar (.+)$/, function (m) { return "Show " + tr(m[1]); }],
    [/^Ocultar (.+)$/, function (m) { return "Hide " + tr(m[1]); }],
    [/^Bienvenido, (.*)$/, "Welcome, $1"],
    [/^hace (\d+) min$/, "$1 min ago"], [/^hace (\d+) h$/, "$1 h ago"], [/^hace (\d+) d$/, "$1 d ago"]
  ];

  function tr(t) {
    if (lang !== "en" || !t) return t;
    var corto = t.trim();
    if (!corto) return t;
    var pre = t.slice(0, t.indexOf(corto)), post = t.slice(pre.length + corto.length);
    var r = EN[corto];
    if (r === undefined) {
      for (var i = 0; i < PATRONES.length; i++) {
        var m = PATRONES[i][0].exec(corto);
        if (m) { r = typeof PATRONES[i][1] === "function" ? PATRONES[i][1](m) : corto.replace(PATRONES[i][0], PATRONES[i][1]); break; }
      }
    }
    return r === undefined ? t : pre + r + post;
  }

  var ATTRS = ["aria-label", "data-tooltip", "placeholder", "title", "alt"];
  var previo = new WeakMap();

  function nodoTexto(n) {
    var v = n.nodeValue;
    if (previo.get(n) === v) return;
    var t = tr(v);
    if (t !== v) { n.nodeValue = t; }
    previo.set(n, n.nodeValue);
  }
  function elemento(el) {
    if (el.nodeType === 3) { nodoTexto(el); return; }
    if (el.nodeType !== 1) return;
    var tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE") return;
    ATTRS.forEach(function (a) {
      if (el.hasAttribute && el.hasAttribute(a)) {
        var v = el.getAttribute(a), t = tr(v);
        if (t !== v) el.setAttribute(a, t);
      }
    });
    for (var c = el.firstChild; c; c = c.nextSibling) elemento(c);
  }

  Object.assign(EN, {"Comunicación": "Communication", "Mensajes privados con otras cuentas": "Private messages with other accounts", "Mis conversaciones": "My conversations", "Moderación": "Moderation", "Conversaciones": "Conversations", "Buscar personas para escribirles": "Search people to message", "Todavía no tienes conversaciones. Busca a alguien arriba para escribirle.": "You have no conversations yet. Search for someone above to message them.", "No hay conversaciones.": "There are no conversations.", "No se encontró a nadie.": "Nobody was found.", "No recibe mensajes tuyos": "Doesn't receive your messages", "Elige una conversación o busca a alguien para empezar.": "Pick a conversation or search for someone to start.", "Volver a las conversaciones": "Back to conversations", "Volver": "Back", "Modo moderación: estás leyendo una conversación ajena. Solo puedes borrar mensajes.": "Moderation mode: you are reading someone else's conversation. You can only delete messages.", "Esta persona ya no recibe mensajes tuyos. Puedes leer el historial.": "This person no longer receives messages from you. You can read the history.", "Escribe un mensaje": "Write a message", "Enviar": "Send", "Mensajes": "Messages", "Conversación": "Conversation", "Hoy": "Today", "Ayer": "Yesterday", "Tú": "You", "Visto": "Seen", "Borrar": "Delete", "No hay mensajes.": "There are no messages.", "Aún no hay mensajes. Escribe el primero.": "There are no messages yet. Write the first one.", "No se pudo enviar.": "Couldn't send.", "No se pudo borrar.": "Couldn't delete.", "¿Quién te puede enviar mensajes?": "Who can send you messages?", "Controla quién puede escribirte en Comunicación. Las conversaciones que ya existen se conservan. Puedes elegir varias opciones; se guarda solo al elegir.": "Control who can message you in Communication. Existing conversations are kept. You can pick several options; it saves as you choose.", "Todos los usuarios registrados podrán escribirte.": "All registered users will be able to message you.", "Tus amigos podrán escribirte.": "Your friends will be able to message you.", "Tus mejores amigos podrán escribirte.": "Your best friends will be able to message you.", "Los usuarios a los que sigues podrán escribirte.": "Users you follow will be able to message you.", "Los usuarios que te siguen podrán escribirte.": "Users who follow you will be able to message you.", "Nadie podrá iniciar una conversación contigo; tú sí puedes escribir a otros.": "Nobody will be able to start a conversation with you; you can still message others.", "Escribe un mensaje.": "Write a message.", "El mensaje es demasiado largo (máximo 1000 caracteres).": "The message is too long (max. 1000 characters).", "Esta persona no recibe mensajes tuyos.": "This person doesn't receive messages from you.", "Estás enviando mensajes muy rápido. Espera un momento.": "You're sending messages too fast. Wait a moment.", "Has iniciado demasiadas conversaciones nuevas. Inténtalo más tarde.": "You've started too many new conversations. Try again later."});
  Object.assign(EN, {"Enviar mensaje": "Send message", "Amigos": "Friends", "Mejor amigo": "Best friend", "Opciones de la conversación": "Conversation options", "Eliminar conversación": "Delete conversation", "¿Eliminar esta conversación?": "Delete this conversation?", "Se eliminará solo para ti: la otra persona conservará la conversación y volverá a aparecerte si te escribe.": "It will be deleted only for you: the other person keeps the conversation and it will reappear if they message you.", "Eliminar": "Delete", "Cancelar": "Cancel", "Ocurrió un error. Inténtalo de nuevo.": "Something went wrong. Please try again."});
  Object.assign(EN, {"escribiendo…": "typing…", "En línea": "Online", "editado": "edited", "Responder": "Reply", "Reaccionar": "React", "Editar": "Edit", "Responder a": "Reply to", "Respondiendo a": "Replying to", "Editando mensaje": "Editing message", "Mensaje eliminado": "Deleted message", "Cancelar": "Cancel", "Ver mensajes anteriores": "View earlier messages", "Buscar en la conversación": "Search in conversation", "No se encontró ningún mensaje.": "No messages found.", "Fijar arriba": "Pin to top", "Quitar de fijados": "Unpin", "Silenciar notificaciones": "Mute notifications", "Activar notificaciones": "Unmute notifications", "Fijada": "Pinned", "Silenciada": "Muted", "No se pudo guardar.": "Couldn't save.", "Ya pasaron más de 15 minutos: este mensaje ya no se puede editar.": "More than 15 minutes have passed: this message can no longer be edited.", "El mensaje al que respondes ya no existe.": "The message you're replying to no longer exists.", "Esa reacción no es válida.": "That reaction isn't valid.", "Puedes fijar hasta 5 conversaciones.": "You can pin up to 5 conversations."});
  Object.assign(EN, {"Sin fecha (no poner ninguna fecha)": "No date (don't set any date)", "Icono del evento": "Event icon", "Sin icono": "No icon", "Giro": "Rotation", "Giro de la imagen": "Image rotation", "Girar 90°": "Rotate 90°", "Todas las categorías": "All categories", "Filtrar por categoría": "Filter by category", "Estrella": "Star", "Bandera": "Flag", "Calendario": "Calendar", "Campana": "Bell", "Regalo": "Gift", "Trofeo": "Trophy", "Cohete": "Rocket", "Corazón": "Heart", "Música": "Music", "Cámara": "Camera", "Personas": "People", "Megáfono": "Megaphone", "El icono del evento no es válido (usa ICO o PNG).": "The event icon isn't valid (use ICO or PNG).", "Próximamente": "Coming soon", "En curso": "Ongoing", "Finalizado": "Finished", "En desarrollo": "In development", "Planificación": "Planning", "En evaluación": "Under review", "Suspendido": "Suspended", "Inicio:": "Start:", "Fin:": "End:", "Crear evento": "Create event", "Nuevo evento": "New event", "Editar evento": "Edit event", "No hay eventos en esta categoría.": "There are no events in this category.", "Todavía no hay eventos.": "There are no events yet.", "Ej.: Lanzamiento de la versión 2": "E.g.: Version 2 launch", "Elige la fecha y la hora de inicio.": "Choose the start date and time.", "Elige la fecha y la hora de fin.": "Choose the end date and time.", "¿Borrar este evento?": "Delete this event?", "La fecha no es válida.": "The date isn't valid.", "La fecha de fin no puede ser anterior a la de inicio.": "The end date can't be before the start date.", "Se alcanzó el máximo de eventos (50). Borra alguno antes de crear otro.": "The maximum of 50 events was reached. Delete one before creating another.", "Tipos de proyecto": "Project types", "Añadir tipo": "Add type", "Quitar tipo": "Remove type", "Tipo de proyecto": "Project type", "Ej.: Plataforma, Web, Juego…": "E.g.: Platform, Web, Game…", "Plataforma": "Platform", "Móvil": "Mobile", "Escritorio": "Desktop", "Juego": "Game", "Aplicación": "App", "Datos": "Data", "Herramienta": "Tool", "IA": "AI", "Tienda": "Store", "Social": "Social", "Otros": "Other", "El tipo de proyecto no es válido (nombre de hasta 30 caracteres).": "The project types aren't valid (up to 8, names up to 30 characters).", "Finalización aproximada:": "Estimated completion:", "Fecha aproximada de finalización": "Estimated completion date", "Quitar fecha": "Remove date", "La fecha de finalización no es válida.": "The completion date isn't valid.", "Zoom": "Zoom", "Zoom de la imagen": "Image zoom", "Arrastra para acomodar la imagen": "Drag to reposition the image", "Imagen": "Image", "Elegir imagen": "Choose image", "Quitar imagen": "Remove image", "Sin imagen": "No image", "La imagen del proyecto no es válida (usa JPG, PNG o WebP).": "The project image isn't valid (use JPG, PNG or WebP)."}, {}); Object.assign(EN, {"Etapa actual:": "Current stage:", "Ninguna etapa importante": "No important stage", "Etapa importante": "Important stage", "Sin descripción.": "No description.", "Este proyecto no tiene etapas.": "This project has no stages.", "Categoría de la etapa": "Stage category", "Progreso (%)": "Progress (%)", "Todos": "All", "Filtrar por categoría": "Filter by category", "Completado": "Completed", "En proceso": "In progress", "Pendiente": "Pending", "En pausa": "On hold", "Crear proyecto": "Create project", "Nuevo proyecto": "New project", "Editar proyecto": "Edit project", "Título": "Title", "Descripción": "Description", "Categoría": "Category", "Etapas": "Stages", "Añadir etapa": "Add stage", "Quitar etapa": "Remove stage", "Nombre de la etapa": "Stage name", "Elegir icono": "Choose icon", "Iconos de ejemplo": "Example icons", "Subir un icono (.ico)": "Upload an icon (.ico)", "Sin etapas todavía. Añade las que quieras: nombre, progreso e icono.": "No stages yet. Add as many as you like: name, progress and icon.", "Ponle un nombre a todas las etapas.": "Give every stage a name.", "Ese archivo no es un icono válido (usa ICO o PNG).": "That file isn't a valid icon (use ICO or PNG).", "El icono es demasiado grande (máx. 100 KB).": "The icon is too large (max. 100 KB).", "ICO o PNG, hasta 100 KB": "ICO or PNG, up to 100 KB", "Progreso": "Progress", "Pulsa otra vez para eliminar": "Click again to delete", "No hay proyectos en esta categoría.": "There are no projects in this category.", "Ej.: Rediseño de la web": "E.g.: Website redesign", "Lista": "List", "Código": "Code", "Diseño": "Design", "Pruebas": "Testing", "Lanzamiento": "Launch", "Hito": "Milestone", "Ajustes": "Settings", "Nube": "Cloud", "Errores": "Bugs", "Documentación": "Docs", "Destacado": "Featured", "Seguridad": "Security"}, {}); Object.assign(EN, {"Proyectos": "Projects", "Todavía no hay proyectos.": "There are no projects yet.", "Tus proyectos": "Your projects", 
 "El estado es demasiado largo (máx. 60 caracteres).": "The status is too long (max. 60 characters).",
 "La fecha de cumpleaños no es válida.": "The birthday date is not valid.",
 "El enlace de YouTube no es válido (debe ser de youtube.com o youtu.be).": "The YouTube link is not valid (it must be from youtube.com or youtu.be).",
 "El enlace de Spotify no es válido (debe ser de spotify.com).": "The Spotify link is not valid (it must be from spotify.com).",
 "El enlace de Roblox no es válido (debe ser de roblox.com).": "The Roblox link is not valid (it must be from roblox.com).",
 "El banner no es válido o es demasiado grande.": "The banner is not valid or is too large.",
 "Escribe un mensaje.": "Write a message.",
 "El mensaje es demasiado largo (máx. 600 caracteres).": "The message is too long (max. 600 characters).",
 "Ya reportaste a este usuario; un administrador lo revisará.": "You already reported this user; an administrator will review it.",
 "Has enviado demasiadas solicitudes. Inténtalo más tarde.": "You have sent too many requests. Try again later.",
 "Ya tienes una solicitud pendiente.": "You already have a pending request.",
 "Escribe un nombre de usuario válido.": "Enter a valid username.",
 "Llegaste al límite de usuarios bloqueados.": "You reached the blocked users limit.",
 
 "Nuevo inicio de sesión": "New sign-in",
 "Si no fuiste tú, cambia tu contraseña y cierra las demás sesiones.": "If it wasn't you, change your password and close the other sessions.",
 "Fui yo": "It was me",
 "No fui yo": "It wasn't me",
 "Recuperación de cuenta": "Account recovery",
 "¿No puedes entrar? Cuéntale a un administrador qué pasó. Revisará tu solicitud y se pondrá en contacto contigo.": "Can't sign in? Tell an administrator what happened. They will review your request and get in touch.",
 "Nombre de usuario:": "Username:",
 "Mensaje:": "Message:",
 "Explica cómo podemos confirmar que la cuenta es tuya": "Explain how we can confirm the account is yours",
 "Enviar solicitud": "Send request",
 "Solicitud enviada. Un administrador la revisará.": "Request sent. An administrator will review it.",
 "Ocurrió un error. Inténtalo de nuevo.": "An error occurred. Please try again.",
 "se abre en otra pestaña": "opens in a new tab",
 "Cumpleaños": "Birthday",
 "Bloquear usuario": "Block user",
 "Desbloquear usuario": "Unblock user",
 "Reportar usuario": "Report user",
 "Bloqueaste a este usuario. Puedes desbloquearlo con el botón de abajo.": "You blocked this user. You can unblock them with the button below.",
 "Si bloqueas a este usuario, dejarán de seguirse y de ser amigos, no podrán enviarse solicitudes y no se verán en las listas ni en los perfiles. Puedes desbloquearlo cuando quieras.": "If you block this user, you will stop following each other and being friends, you won't be able to send each other requests, and you won't see each other in lists or profiles. You can unblock them any time.",
 "Bloquear": "Block",
 "Bloquear a": "Block",
 "Reportar a": "Report",
 "Cancelar": "Cancel",
 "Cuéntale a los administradores qué pasó. Revisarán tu reporte; la otra persona no sabrá que fuiste tú.": "Tell the administrators what happened. They will review your report; the other person won't know it was you.",
 "Motivo:": "Reason:",
 "Describe el problema": "Describe the problem",
 "Enviar reporte": "Send report",
 "Reporte enviado. Gracias por avisar.": "Report sent. Thanks for letting us know.",
 "Las insignias de antigüedad se consiguen solas con el tiempo: al cumplir el siguiente plazo, la insignia mejora y reemplaza a la anterior.": "Seniority badges are earned automatically over time: when you reach the next milestone, the badge upgrades and replaces the previous one.",
 "Perfil": "Profile",
 "Estado personalizado, cumpleaños, enlaces y banner": "Custom status, birthday, links and banner",
 "Banner del perfil": "Profile banner",
 "Sin banner": "No banner",
 "Elegir imagen": "Choose image",
 "Quitar": "Remove",
 "Se recorta al centro en formato panorámico (4:1).": "It is cropped to the center in panoramic format (4:1).",
 "Estado personalizado:": "Custom status:",
 "¿Qué estás haciendo?": "What are you up to?",
 "Cumpleaños:": "Birthday:",
 "Los demás solo verán el día y el mes.": "Others will only see the day and month.",
 "Guardar perfil": "Save profile",
 "Perfil guardado.": "Profile saved.",
 "Banner actualizado.": "Banner updated.",
 "Banner quitado.": "Banner removed.",
 "Eliminar cuenta": "Delete account",
 "Envía una solicitud a los administradores para borrar tu cuenta": "Send a request to the administrators to delete your account",
 "Solicitud enviada: un administrador la revisará. Mientras tanto tu cuenta sigue activa.": "Request sent: an administrator will review it. Meanwhile your account stays active.",
 "Razón": "Reason",
 "Cuéntanos por qué quieres eliminar tu cuenta. Un administrador revisará tu solicitud.": "Tell us why you want to delete your account. An administrator will review your request.",
 "Escribe aquí tu razón": "Write your reason here",
 "Solicitud enviada.": "Request sent.",
 "Solicitud cancelada.": "Request cancelled.",
 "Cancelar solicitud": "Cancel request",
 "Usuarios bloqueados": "Blocked users",
 "Las personas que bloqueaste no pueden seguirte ni enviarte solicitudes, y no se ven entre sí": "People you blocked can't follow you or send you requests, and you can't see each other",
 "No has bloqueado a nadie.": "You haven't blocked anyone.",
 "Desbloquear": "Unblock"
});

  Object.assign(EN, {
 "Correo electrónico (obligatorio):": "Email (required):",
 "Nombre de usuario (obligatorio):": "Username (required):",
 "Número de teléfono (obligatorio):": "Phone number (required):",
 "¿No puedes entrar? Cuéntale a un administrador qué pasó. Revisará tu solicitud y se pondrá en contacto contigo por tu correo o teléfono (los dos son obligatorios).": "Can't sign in? Tell an administrator what happened. They will review your request and contact you by email or phone (both are required).",
 "Imágenes (opcional):": "Images (optional):",
 "Adjuntar imágenes": "Attach images",
 "Imagen adjunta": "Attached image",
 "Quitar imagen": "Remove image",
 "Alguna imagen no se pudo usar (usa PNG, JPG o WebP).": "Some image could not be used (use PNG, JPG or WebP).",
 "Espera a que terminen de cargar las imágenes.": "Wait for the images to finish loading.",
 "Completa los campos obligatorios.": "Fill in the required fields.",
 "Escribe un correo electrónico válido.": "Enter a valid email address.",
 "Escribe un número de teléfono válido (solo números, puede empezar con +).": "Enter a valid phone number (digits only, may start with +).",
 "Las imágenes no son válidas (máx. 3, PNG, JPG o WebP).": "The images are not valid (max. 3, PNG, JPG or WebP).",
 "De tiempo": "Time-based",
 "Insignias que se consiguen con la antigüedad de la cuenta": "Badges earned with the age of the account",
 "Esta cuenta tiene": "This account has existed for",
 "día": "day",
 "días": "days",
 "Próxima insignia:": "Next badge:",
 "faltan": "in",
 "Ya tiene la insignia más alta.": "It already has the highest badge.",
 "Actual": "Current",
 "cuenta de": "account of",
 "Cada cuenta tiene solo la insignia más alta que cumple: al llegar al siguiente plazo, mejora y reemplaza a la anterior.": "Each account has only the highest badge it qualifies for: when it reaches the next milestone, it upgrades and replaces the previous one.",
 "1 día": "1 day",
 "1 mes": "1 month",
 "3 meses": "3 months",
 "6 meses": "6 months",
 "1 año": "1 year",
 "3 años": "3 years",
 "5 años o más": "5 years or more",
 "Lleva 1 día en la página.": "Has been on the site for 1 day.",
 "Lleva 1 mes en la página.": "Has been on the site for 1 month.",
 "Lleva 3 meses en la página.": "Has been on the site for 3 months.",
 "Lleva 6 meses en la página.": "Has been on the site for 6 months.",
 "Lleva 1 año en la página.": "Has been on the site for 1 year.",
 "Lleva 3 años en la página.": "Has been on the site for 3 years.",
 "Lleva 5 años o más en la página.": "Has been on the site for 5 years or more."
});

  Object.assign(EN, {
 "¿Qué estás pensando?": "What are you thinking?",
 "Editar estado personalizado": "Edit custom status",
 "Estado personalizado": "Custom status",
 "Posición de la imagen del banner": "Banner image position",
 "Posición guardada.": "Position saved.",
 "Arrastra la imagen (o usa las flechas del teclado) para elegir qué parte se ve.": "Drag the image (or use the arrow keys) to choose which part is shown.",
 "Color sólido": "Solid color",
 "Aplicar": "Apply",
 "Ángulo:": "Angle:"
});

  Object.assign(EN, {
 "Panel de administración": "Administration panel",
 "Herramientas para quienes administran la página principal": "Tools for those who manage the main site",
 "Sin acceso": "No access",
 "Esta sección es solo para usuarios con el rango «Administrador».": "This section is only for users with the “Administrator” rank.",
 "Mensajes": "Messages",
 "Escribe un mensaje y envíalo a todos los usuarios. Les aparecerá arriba, en el centro, en la página donde estén, con tu foto, tu nombre y tus roles.": "Write a message and send it to all users. It will appear at the top center of whatever page they are on, with your photo, name and roles.",
 "Escribe el mensaje para todos los usuarios": "Write the message for all users",
 "Enviar a todos": "Send to everyone",
 "Enviados recientemente": "Recently sent",
 "Todavía no has enviado mensajes.": "You haven't sent any messages yet.",
 "lo cerraron": "dismissed by",
 "Retirar": "Withdraw",
 "Este mensaje se mostrará a todos los usuarios. ¿Enviarlo?": "This message will be shown to all users. Send it?",
 "Enviar mensaje global": "Send global message",
 "Mensaje enviado.": "Message sent.",
 "Mensaje global": "Global message",
 "Entendido": "Got it",
 "El mensaje es demasiado largo (máx. 500 caracteres).": "The message is too long (max. 500 characters).",
 "Has enviado demasiados mensajes seguidos. Espera un minuto.": "You have sent too many messages in a row. Wait a minute."
});

  Object.assign(EN, {
 "Escribe un mensaje y envíalo a todos, usuarios e invitados. Aparecerá arriba, en el centro, durante 5 segundos, con tu foto, tu nombre y tu rol.": "Write a message and send it to everyone, users and guests. It will appear at the top center for 5 seconds, with your photo, name and role."
});

  Object.assign(EN, { "Este mensaje se mostrará a todos, usuarios e invitados. ¿Enviarlo?": "This message will be shown to everyone, users and guests. Send it?" });

  Object.assign(EN, {
 "Anuncios": "Announcements",
 "Avisos importantes de la administración": "Important notices from the administration",
 "Nuevo anuncio": "New announcement",
 "Título:": "Title:",
 "Título del anuncio": "Announcement title",
 "Anuncio:": "Announcement:",
 "Escribe el anuncio para todos": "Write the announcement for everyone",
 "Publicar": "Publish",
 "Todavía no hay anuncios.": "There are no announcements yet.",
 "Borrar anuncio": "Delete announcement",
 "Este anuncio dejará de verse para todos. ¿Borrarlo?": "This announcement will no longer be visible to anyone. Delete it?",
 "Borrar": "Delete",
 "Anuncio publicado.": "Announcement published.",
 "hay novedades": "new",
 "Escribe un título.": "Enter a title.",
 "El título es demasiado largo (máx. 80 caracteres).": "The title is too long (max. 80 characters)."
});

  Object.assign(EN, {
    "Mensajes": "Messages", "Encuestas": "Polls", "Encuesta": "Poll", "Nueva encuesta": "New poll", "Tipo de envío": "Type of post",
    "Crea una encuesta con varias opciones. Aparece en Anuncios y se le muestra a cada usuario para que vote.": "Create a poll with several options. It appears in Announcements and is shown to each user so they can vote.",
    "Pregunta:": "Question:", "Escribe la pregunta": "Write the question", "Opciones:": "Options:", "Opción": "Option", "Escribe una opción": "Write an option",
    "Agregar opción": "Add option", "Quitar opción": "Remove option", "Voto anónimo": "Anonymous vote", "Termina en:": "Ends in:", "Termina en": "Ends in", "Termina": "Ends", "Finalizada": "Ended", "Sin límite": "No limit", "Encuesta finalizada por un administrador": "Poll ended by an administrator", "más": "more", "Encuestas en vivo": "Live polls", "Finalizar encuesta": "End poll", "Tiempo de la encuesta (segundos):": "Poll time (seconds):", "Aquí ves los resultados al instante. Puedes finalizar una encuesta antes de que acabe el tiempo.": "See the results instantly. You can end a poll before time runs out.", "Segundos": "Seconds", "segundos": "seconds", "Minimizar": "Minimize", "Restaurar": "Restore", "Minutos": "Minutes", "Horas": "Hours", "Días": "Days", "minutos": "minutes", "horas": "hours", "días": "days", "Esta encuesta ya terminó.": "This poll has already ended.", "La duración debe estar entre 1 segundo y 7 días.": "The duration must be between 1 second and 7 days.", "Cantidad": "Amount", "Unidad de tiempo": "Time unit", "Voto público": "Public vote",
    "Si está activado, no se mostrarán las fotos de perfil de quienes votan.": "If enabled, the profile photos of voters won't be shown.",
    "Publicar encuesta": "Publish poll", "Encuesta publicada.": "Poll published.", "Encuestas publicadas": "Published polls",
    "Esta encuesta se mostrará a todos los usuarios. ¿Publicarla?": "This poll will be shown to all users. Publish it?",
    "Todavía no hay encuestas.": "There are no polls yet.", "voto": "vote", "votos": "votes", "Más tarde": "Later",
    "Inicia sesión para votar": "Sign in to vote", "Escribe la pregunta.": "Write the question.", "Ya no existe.": "It no longer exists.",
    "La pregunta es demasiado larga (máx. 200 caracteres).": "The question is too long (max. 200 characters).", "Las opciones no son válidas.": "The options are not valid.", "Ninguna opción puede estar vacía.": "No option can be empty.", "Una opción es demasiado larga (máx. 100 caracteres).": "An option is too long (max. 100 characters).", "Hay opciones repetidas.": "There are repeated options.", "Añade al menos 2 opciones.": "Add at least 2 options.", "Puedes añadir hasta 10 opciones.": "You can add up to 10 options."
  });

  Object.assign(EN, {
    "Subcategorías de Eventos": "Event subcategories", "Cuentas regresivas hasta una fecha": "Countdowns to a date",
    "Temporizador rápido": "Quick timer", "Cuadrícula": "Grid", "Lista vertical": "Vertical list", "Crear temporizador": "Create timer",
    "Todavía no hay temporizadores.": "There are no timers yet.", "Finalizó": "Ended", "Finaliza en:": "Ends in:", "Finaliza el": "Ends on",
    "Este temporizador ya terminó": "This timer has already ended", "Meses": "Months", "Días": "Days", "Horas": "Hours", "Minutos": "Minutes", "Segundos": "Seconds",
    "Volver": "Back", "Borrar temporizador": "Delete timer", "¿Borrar este temporizador?": "Delete this timer?", "Se borrará para todos y no se puede deshacer.": "It will be deleted for everyone and can't be undone.",
    "Borrar": "Delete", "Nuevo temporizador": "New timer", "Nombre del evento": "Event name", "Fecha": "Date", "Hora": "Time", "Crear": "Create",
    "Descripción (opcional)": "Description (optional)", "Imágenes (hasta 4)": "Images (up to 4)", "Añadir imágenes": "Add images", "Portada": "Cover", "Imagen": "Image",
    "Vista previa: arrastra para encuadrar la imagen": "Preview: drag to frame the image", "Arrastra la vista previa para encuadrar la imagen. La primera es la portada.": "Drag the preview to frame the image. The first one is the cover.",
    "Mover antes": "Move earlier", "Mover después": "Move later", "Elige la fecha y la hora.": "Choose the date and time.", "Ej.: Navidad": "E.g.: Christmas",
    "Escribe el nombre del evento.": "Enter the event name.", "El nombre es demasiado largo (máx. 60 caracteres).": "The name is too long (max. 60 characters).",
    "La descripción es demasiado larga (máx. 500 caracteres).": "The description is too long (max. 500 characters).", "La fecha y la hora deben ser futuras.": "The date and time must be in the future.",
    "La fecha no puede pasar de 10 años.": "The date can't be more than 10 years away.", "Alguna imagen no es válida o es demasiado grande.": "An image is invalid or too large.",
    "Solo puedes añadir una imagen.": "You can only add one image.", "Se alcanzó el máximo de temporizadores. Borra alguno antes de crear otro.": "The timer limit was reached. Delete one before creating another."
  });

  Object.assign(EN, {
    "Información": "Information", "Fecha:": "Date:", "Estado:": "Status:", "En curso": "In progress", "Finalizado": "Ended", "Sin descripción.": "No description.",
    "Imagen (opcional)": "Image (optional)", "Añadir imagen": "Add image", "Cambiar imagen": "Change image", "Quitar imagen": "Remove image",
    "arrastra para encuadrar la imagen": "drag to frame the image", "Arrastra cualquier vista previa para encuadrar la imagen.": "Drag any preview to frame the image.",
    "La imagen no se pudo usar (usa PNG, JPG o WebP).": "The image couldn't be used (use PNG, JPG or WebP)."
  });

  Object.assign(EN, { "Estado": "Status", "Descripción": "Description" });

  Object.assign(EN, { "Editar": "Edit", "Eliminar": "Delete", "Guardar": "Save", "Editar temporizador": "Edit timer" });

  Object.assign(EN, { "Evento importante": "Important event" });

  Object.assign(EN, {"Añadir imagen": "Add image", "Añadir audio": "Add audio", "Arrastra y suelta aquí": "Drag and drop here", "PNG, JPG o WebP": "PNG, JPG or WebP", "MP3, M4A, OGG o WAV": "MP3, M4A, OGG or WAV", "Desde este dispositivo": "From this device", "Del portapapeles": "From the clipboard", "Ese archivo no es una imagen válida (usa PNG, JPG o WebP).": "That file isn't a valid image (use PNG, JPG or WebP).", "Ese archivo no es un audio válido (usa MP3, M4A, OGG o WAV).": "That file isn't a valid audio (use MP3, M4A, OGG or WAV).", "Tu navegador no deja leer el portapapeles: copia la imagen y pulsa Ctrl+V aquí.": "Your browser can't read the clipboard: copy the image and press Ctrl+V here.", "No hay ninguna imagen en el portapapeles. Cópiala y vuelve a pulsar, o pulsa Ctrl+V aquí.": "There is no image on the clipboard. Copy one and try again, or press Ctrl+V here.", "No se pudo leer el portapapeles. Copia la imagen y pulsa Ctrl+V aquí.": "Couldn't read the clipboard. Copy the image and press Ctrl+V here.", "Música en cola": "Music queue", "Anónimo": "Anonymous", "Si lo activas, no se mostrará tu nombre ni tu foto en esta música.": "If you turn it on, your name and photo won't be shown on this track.", "Mover el tiempo": "Seek", "Propuesto por:": "Suggested by:", "tú": "you", "Al aprobarla pasa a la lista de música y suena una sola vez tras la canción actual.": "Once approved it moves to the music list and plays only once after the current song.", "Propón una música: un administrador la revisa y, si la aprueba, pasa a la lista de música y suena una sola vez. Máximo 5 en la cola.": "Suggest a track: an administrator reviews it and, if approved, it moves to the music list and plays once. Maximum 5 in the queue.", "Volumen": "Volume", "Aprueba o rechaza la música que proponen las cuentas. Las aprobadas suenan una vez.": "Approve or reject the music accounts propose. Approved tracks play once.", "Propón una música: un administrador la revisa antes de que suene. Solo cabe un máximo de 5 en la cola.": "Suggest a track: an administrator reviews it before it plays. The queue holds a maximum of 5.", "MP3, M4A, OGG o WAV, de hasta 6 MB.": "MP3, M4A, OGG or WAV, up to 6 MB.", "Añadir a la cola": "Add to queue", "La cola está vacía.": "The queue is empty.", "en cola": "in queue", "Aprobada: sonará pronto": "Approved: plays soon", "Pendiente de revisión": "Pending review", "Escuchar": "Listen", "Aprobar": "Approve", "Rechazar": "Reject", "Quitar": "Remove", "La cola de música está llena (máx. 5). Inténtalo cuando suene alguna.": "The music queue is full (max. 5). Try again once one has played.", "Orden": "Order", "En orden": "In order", "Aleatorio": "Shuffle", "Una música está en bucle: solo suena esa. Quita el bucle para usar el orden.": "One track is on repeat: only that one plays. Remove the repeat to use the order.", "Las músicas suenan en orden aleatorio.": "Tracks play in random order.", "Las músicas suenan una tras otra, en el orden de la lista.": "Tracks play one after another, in list order.", "Quitar el bucle": "Remove repeat", "Poner solo esta en bucle": "Repeat only this one", "Música de espera": "Waiting music", "Música": "Music", "Añadir música": "Add music", "Ritmo": "Rhythm", "Normal": "Normal", "Personalizado": "Custom", "Grabar ritmo": "Record rhythm", "Lista de música": "Music list", "Todavía no hay música.": "There's no music yet.", "Suena cuando empieza el latido: en los «Evento importante» a menos de 2 días de terminar.": "Plays when the beat starts: on «Important event» timers less than 2 days from ending.", "MP3, M4A, OGG o WAV, de hasta 6 MB. Se añade a la lista de la derecha.": "MP3, M4A, OGG or WAV, up to 6 MB. It's added to the list on the right.", "El latido sigue el tiempo normal de la configuración.": "The beat follows the normal timing from the settings.", "El latido cae en las líneas que marques sobre cada música. Una música sin líneas usa el tiempo normal.": "The beat lands on the lines you mark on each track. A track without lines uses the normal timing.", "líneas de ritmo": "rhythm lines", "sin ritmo grabado": "no rhythm recorded", "Quitar de la lista": "Remove from list", "Pulsa otra vez para borrar": "Press again to delete", "Primero añade una música a la lista.": "Add a track to the list first.", "Pulsa «Reproducir» y toca «Marcar» (o la barra espaciadora) en cada momento en que quieras un latido.": "Press «Play» and tap «Mark» (or the space bar) at each moment you want a beat.", "Marcar": "Mark", "Reproducir": "Play", "Detener": "Stop", "Borrar líneas": "Clear lines", "líneas": "lines", "Cargando…": "Loading…", "No se pudo reproducir esta música.": "This track couldn't be played.", "Ritmo guardado.": "Rhythm saved.", "Silenciar música de espera": "Mute waiting music", "Activar música de espera": "Unmute waiting music", "La música pesa demasiado (máx. 6 MB).": "The music is too large (max. 6 MB).", "El archivo no es un audio válido (usa MP3, M4A, OGG o WAV).": "The file isn't a valid audio (use MP3, M4A, OGG or WAV).", "La lista de música está llena (máx. 10). Borra alguna antes de añadir otra.": "The music list is full (max. 10). Delete one before adding another.", "El ritmo no es válido.": "The rhythm isn't valid.", "Las marcas del ritmo no son válidas.": "The rhythm marks aren't valid."});

  Object.assign(EN, {"Reenviar": "Forward", "Reenviar mensaje": "Forward message", "Reenviar mensajes": "Forward messages", "Copiar": "Copy", "Copiado": "Copied", "No se pudo copiar.": "Couldn't copy.", "Fijar": "Pin", "Desfijar": "Unpin", "Fijado": "Pinned", "Seleccionar": "Select", "Reportar": "Report", "Reportar mensaje": "Report message", "Eliminar para mí": "Delete for me", "Eliminar para todos": "Delete for everyone", "Reenviado": "Forwarded", "Reenviado a": "Forwarded to", "Mensaje fijado": "Pinned message", "Reportes": "Reports", "Reporte enviado. Gracias.": "Report sent. Thank you.", "Spam o publicidad": "Spam or ads", "Acoso o insultos": "Harassment or insults", "Contenido inapropiado": "Inappropriate content", "Otro motivo": "Other reason", "Resolver": "Resolve", "Resuelto": "Resolved", "Reporte resuelto": "Report resolved", "Borrar y resolver": "Delete and resolve", "Ver conversación": "View conversation", "No hay reportes.": "There are no reports.", "¿Eliminar este mensaje?": "Delete this message?", "¿Eliminar estos mensajes?": "Delete these messages?", "Se eliminará para las dos personas y no se puede deshacer.": "It will be deleted for both people and can't be undone.", "Puedes eliminarlos solo para ti o para las dos personas.": "You can delete them just for you or for both people.", "Se eliminará solo para ti: la otra persona seguirá viéndolo.": "It will be deleted only for you: the other person will still see it.", "La moderación revisará este mensaje. La otra persona no sabrá que lo reportaste.": "Moderation will review this message. The other person won't know you reported it.", "Motivo": "Reason", "Detalles (opcional)": "Details (optional)", "Buscar personas": "Search people", "Escribe un nombre para buscar a alguien.": "Type a name to find someone.", "No se encontró a nadie.": "Nobody found.", "seleccionado": "selected", "seleccionados": "selected", "No se pudo enviar.": "Couldn't send.", "Mensaje eliminado": "Message deleted"});

  Object.assign(EN, {"Borrador": "Draft", "Marcar como leída": "Mark as read", "Marcar como no leída": "Mark as unread", "Marcada como no leída": "Marked as unread", "Archivar": "Archive", "Desarchivar": "Unarchive", "Archivadas": "Archived", "Emojis": "Emojis", "Caras": "Faces", "Gestos": "Gestures", "Corazones": "Hearts", "Objetos y más": "Objects and more"});

  Object.assign(EN, {"a.m.": "AM", "p.m.": "PM", "Enviado": "Sent"});

  function traducirTodo() {
    if (lang !== "en") return;
    var t = tr(document.title);
    if (t !== document.title) document.title = t;
    if (document.body) elemento(document.body);
  }

  function iniciar() {
    if (lang === "en") {
      traducirTodo();
      new MutationObserver(function (lista) {
        lista.forEach(function (m) {
          if (m.type === "characterData") nodoTexto(m.target);
          else if (m.type === "attributes") { var v = m.target.getAttribute(m.attributeName), t = tr(v); if (t !== v) m.target.setAttribute(m.attributeName, t); }
          else m.addedNodes.forEach(elemento);
        });
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
    root.classList.remove("i18n-pend");
  }

  if (lang === "en") root.classList.add("i18n-pend");
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();

  function poner(nuevo) {
    if (nuevo !== "es" && nuevo !== "en") return;
    try { localStorage.setItem(KEY, nuevo); } catch (e) { /* nada */ }
    var ir = function () { location.reload(); };
    var g = window.Preferencias && window.Preferencias.guardarYa ? window.Preferencias.guardarYa() : null;
    if (g) Promise.race([g, new Promise(function (r) { setTimeout(r, 1500); })]).then(ir, ir); else ir();
  }
  window.I18n = { lang: lang, get: function () { return lang; }, set: poner, t: tr, locale: function () { return lang === "en" ? "en-US" : "es-ES"; } };
})();
