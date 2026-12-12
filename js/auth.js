// Sistema de acceso: código de administrador -> registro, inicio de sesión e invitado.
//
// Las cuentas, los códigos (de un solo uso) y las sesiones viven en el servidor (Supabase):
// ver supabase/schema.sql. Esta página solo muestra la interfaz y habla con las funciones
// del servidor con la clave pública. Las secciones "solo para registrados" se ocultan en la
// página, pero lo que de verdad protege los datos es el servidor.
(function () {
  "use strict";

  var K_SESION = "sesion";
  var K_INVITADO = "invitado";
  var ESPERA_MS = 15000;

  var root = document.documentElement;
  var cfg = window.SUPABASE_CONFIG || {};
  var CONFIGURADO = !!(cfg.url && cfg.clave);

  /* ---------- Almacenamiento ---------- */
  function leer(clave, porDefecto) {
    try {
      var v = localStorage.getItem(clave);
      return v ? JSON.parse(v) : porDefecto;
    } catch (e) { return porDefecto; }
  }
  function guardar(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); return true; }
    catch (e) { return false; }
  }
  function quitar(clave) {
    try { localStorage.removeItem(clave); } catch (e) { /* nada */ }
  }
  function esInvitado() {
    try { return sessionStorage.getItem(K_INVITADO) === "1"; } catch (e) { return false; }
  }

  // Datos de la versión anterior (cuentas guardadas solo en el navegador): ya no se usan.
  quitar("usuarios");
  quitar("bloqueoAuth");

  // Sesión guardada: { token, expira, perfil: { usuario, nombre, rol } }
  function leerSesion() {
    var s = leer(K_SESION, null);
    if (!s) return null;
    var valida = typeof s.token === "string" && s.token &&
      s.perfil && typeof s.perfil.usuario === "string";
    var exp = Date.parse(s.expira);
    if (!valida || (!isNaN(exp) && exp <= Date.now())) {
      quitar(K_SESION);
      return null;
    }
    return s;
  }

  function usuarioActual() {
    var s = leerSesion();
    if (!s) return null;
    return { id: s.perfil.id || null, usuario: s.perfil.usuario, nombre: s.perfil.nombre, rol: s.perfil.rol, avatar: s.perfil.avatar || null, panel: !!s.perfil.panel };
  }

  function estado() {
    if (leerSesion()) return "usuario";
    if (esInvitado()) return "invitado";
    return null;
  }

  // Se aplica antes de pintar la página (este script va en <head>).
  var estadoInicial = estado();
  if (!estadoInicial) root.classList.add("gate-open");
  if (estadoInicial === "invitado") root.classList.add("guest");
  if (estadoInicial === "usuario") root.classList.add("member");

  /* ---------- Comunicación con el servidor ---------- */
  // Siempre devuelve un objeto { ok, ... }; nunca lanza errores.
  function rpc(nombre, args, opciones) {
    if (!CONFIGURADO) return Promise.resolve({ ok: false, error: "sin_config" });

    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var temporizador = ctl ? setTimeout(function () { ctl.abort(); }, ESPERA_MS) : null;
    var fin = function (x) { if (temporizador) clearTimeout(temporizador); return x; };

    return fetch(String(cfg.url).replace(/\/+$/, "") + "/rest/v1/rpc/" + nombre, {
      method: "POST",
      headers: { "apikey": cfg.clave, "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
      keepalive: !!(opciones && opciones.keepalive),
      signal: ctl ? ctl.signal : undefined
    }).then(function (resp) {
      return resp.json().catch(function () { return null; }).then(function (datos) {
        if (resp.ok && datos && typeof datos === "object" && "ok" in datos) return fin(datos);
        if (resp.status === 401 || resp.status === 403) return fin({ ok: false, error: "clave" });
        if (resp.status === 404 || (datos && datos.code === "PGRST202")) return fin({ ok: false, error: "sin_script" });
        return fin({ ok: false, error: "servidor" });
      });
    }, function () {
      return fin({ ok: false, error: "red" });
    });
  }

  function mensaje(r) {
    switch (r && r.error) {
      case "codigo_invalido": return "Código no válido.";
      case "clave_actual": return "La contraseña actual no es correcta.";
      case "avatar_formato": return "La imagen no es válida o es demasiado grande.";
      case "imagen_tipo": return "Elige una imagen PNG, JPG o WebP.";
      case "espera": return "Demasiados intentos. Espera " + (r.segundos || 30) + " s.";
      case "nombre_formato": return "El nombre de visualización debe tener entre 1 y 30 caracteres.";
      case "usuario_formato": return "El nombre de usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo.";
      case "clave_formato": return "La contraseña debe tener entre 8 y 72 caracteres.";
      case "usuario_en_uso": return "Ese nombre de usuario ya está en uso.";
      case "suspendida": return "Tu cuenta está suspendida. Contacta a un administrador.";
      case "credenciales": return "Usuario o contraseña incorrectos.";
      case "sesion": return "Tu sesión expiró. Vuelve a iniciar sesión.";
      case "permiso": return "No tienes permiso para hacer esto.";
      case "red": return "No se pudo conectar con el servidor. Revisa tu conexión.";
      case "sin_config": return "La página aún no está conectada al servidor.";
      case "sin_script": return "El servidor no está listo: falta ejecutar el script supabase/schema.sql.";
      case "clave": return "La clave pública del servidor no es válida.";
      default: return "Ocurrió un error. Inténtalo de nuevo.";
    }
  }

  /* ---------- Validación previa (el servidor vuelve a validar todo) ---------- */
  function validarRegistro(d) {
    var nombre = String(d.nombre || "").trim();
    var usuario = String(d.usuario || "").trim().toLowerCase();
    var bytes = new TextEncoder().encode(String(d.clave || "")).length;
    if (nombre.length < 1 || nombre.length > 30) return "nombre_formato";
    if (!/^[a-z0-9._-]{3,20}$/.test(usuario)) return "usuario_formato";
    if (bytes < 8 || bytes > 72) return "clave_formato";
    return null;
  }

  /* ---------- Sesión ---------- */
  function iniciarSesionLocal(r) {
    var ok = guardar(K_SESION, { token: r.token, expira: r.expira, perfil: r.perfil });
    if (ok) {
      try { sessionStorage.removeItem(K_INVITADO); } catch (e) { /* nada */ }
    }
    return ok;
  }

  // Color propio de cada cuenta (el que "le toca" al registrarse): fondo de la foto sin imagen y del banner sin imagen.
  // Sale del identificador de la cuenta, así es siempre el mismo en todas las páginas.
  var COLORES_CUENTA = ["#0078d4", "#e3008c", "#8764b8", "#10893e", "#d13438", "#ca5010", "#038387", "#5c2e91", "#986f0b", "#498205", "#c239b3", "#0063b1"];
  function colorDe(p) {
    var k = String((p && (p.id || p.usuario || p.nombre)) || "").toLowerCase(), h = 5381;
    if (!k) return COLORES_CUENTA[0];
    for (var i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0;
    return COLORES_CUENTA[h % COLORES_CUENTA.length];
  }
  // Foto de perfil: la imagen si hay; si no, la primera letra del nombre de usuario sobre el color de la cuenta.
  function rellenarAvatar(nodo, perfil, grande) {
    while (nodo.firstChild) nodo.removeChild(nodo.firstChild);
    nodo.style.background = "";
    nodo.className = "avatar" + (grande ? " grande" : "");
    var inicial = String((perfil && perfil.usuario) || "?").charAt(0).toUpperCase() || "?";
    if (perfil && perfil.avatar) {
      var img = document.createElement("img");
      img.alt = "";
      img.src = perfil.avatar;
      nodo.appendChild(img);
    } else {
      nodo.appendChild(document.createTextNode(inicial));
      if (perfil && (perfil.id || (perfil.usuario && perfil.usuario !== "?"))) { nodo.style.background = colorDe(perfil); nodo.style.color = "#fff"; }
    }
  }

  // Editor de recorte: el usuario mueve y acerca la foto dentro de un círculo.
  // Devuelve (promesa) la imagen final 160×160 en texto, o null si cancela.
  function abrirRecorte(file) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) return rej("imagen_tipo");
      var fr = new FileReader();
      fr.onerror = function () { rej("imagen_tipo"); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { rej("imagen_tipo"); };
        img.onload = function () { montar(img); };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);

      function montar(img) {
        var S = 260, M = 6, C = S - 2 * M;           // lienzo, margen y lado del recorte
        var escMin = C / Math.min(img.width, img.height);
        var esc = escMin, ox = M + (C - img.width * esc) / 2, oy = M + (C - img.height * esc) / 2;
        var previo = document.activeElement;

        var canvas = el("canvas", { class: "recorte-lienzo", width: String(S), height: String(S), tabindex: "0",
          role: "img", "aria-label": "Foto: arrastra para moverla; usa el control para acercar" });
        var zoom = el("input", { type: "range", min: "100", max: "400", value: "100", class: "recorte-zoom", "aria-label": "Acercar" });
        var cancelar = el("button", { type: "button", class: "btn secondary" }, "Cancelar");
        var guardar = el("button", { type: "button", class: "btn" }, "Usar esta foto");
        var fondo = el("div", { class: "recorte-fondo" },
          el("div", { class: "recorte", role: "dialog", "aria-modal": "true", "aria-label": "Recortar foto de perfil" },
            el("h2", { class: "gate-prompt" }, "Ajusta tu foto"),
            el("p", { class: "f-hint" }, "Arrastra para moverla y usa el control para acercarla."),
            canvas,
            el("div", { class: "recorte-zoom-fila" }, el("span", { "aria-hidden": "true" }, "−"), zoom, el("span", { "aria-hidden": "true" }, "+")),
            el("div", { class: "recorte-botones" }, cancelar, guardar)));
        var ctx = canvas.getContext("2d");

        function limitar() {
          var w = img.width * esc, h = img.height * esc;
          ox = Math.min(M, Math.max(M + C - w, ox));
          oy = Math.min(M, Math.max(M + C - h, oy));
        }
        function dibujar() {
          limitar();
          ctx.clearRect(0, 0, S, S);
          ctx.drawImage(img, ox, oy, img.width * esc, img.height * esc);
          ctx.save();
          ctx.fillStyle = "rgba(0,0,0,.55)";
          ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.arc(S / 2, S / 2, C / 2, 0, Math.PI * 2);
          ctx.fill("evenodd");
          ctx.restore();
          ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(S / 2, S / 2, C / 2, 0, Math.PI * 2); ctx.stroke();
        }
        function acercar(nuevo) {                      // mantiene fijo el centro del círculo
          nuevo = Math.min(escMin * 4, Math.max(escMin, nuevo));
          var cx = (S / 2 - ox) / esc, cy = (S / 2 - oy) / esc;
          esc = nuevo; ox = S / 2 - cx * esc; oy = S / 2 - cy * esc;
          zoom.value = String(Math.round(esc / escMin * 100));
          dibujar();
        }
        var arrastre = null;
        canvas.addEventListener("pointerdown", function (e) {
          arrastre = { x: e.clientX, y: e.clientY, ox: ox, oy: oy };
          canvas.setPointerCapture(e.pointerId); canvas.classList.add("moviendo"); canvas.focus();
        });
        canvas.addEventListener("pointermove", function (e) {
          if (!arrastre) return;
          var k = S / canvas.getBoundingClientRect().width;
          ox = arrastre.ox + (e.clientX - arrastre.x) * k; oy = arrastre.oy + (e.clientY - arrastre.y) * k;
          dibujar();
        });
        var soltar = function () { arrastre = null; canvas.classList.remove("moviendo"); };
        canvas.addEventListener("pointerup", soltar);
        canvas.addEventListener("pointercancel", soltar);
        canvas.addEventListener("wheel", function (e) { e.preventDefault(); acercar(esc * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
        zoom.addEventListener("input", function () { acercar(escMin * Number(zoom.value) / 100); });
        canvas.addEventListener("keydown", function (e) {
          var paso = 10, usado = true;
          if (e.key === "ArrowLeft") ox -= paso; else if (e.key === "ArrowRight") ox += paso;
          else if (e.key === "ArrowUp") oy -= paso; else if (e.key === "ArrowDown") oy += paso;
          else if (e.key === "+" || e.key === "=") { acercar(esc * 1.08); return e.preventDefault(); }
          else if (e.key === "-") { acercar(esc / 1.08); return e.preventDefault(); }
          else usado = false;
          if (usado) { e.preventDefault(); dibujar(); }
        });

        function cerrar(valor) {
          document.removeEventListener("keydown", tecla, true);
          fondo.remove();
          if (previo && previo.focus) previo.focus();
          res(valor);
        }
        function tecla(e) { if (e.key === "Escape") { e.stopPropagation(); cerrar(null); } }
        document.addEventListener("keydown", tecla, true);
        cancelar.addEventListener("click", function () { cerrar(null); });
        guardar.addEventListener("click", function () {
          var T = 160, out = document.createElement("canvas");
          out.width = out.height = T;
          var sx = (M - ox) / esc, sy = (M - oy) / esc, lado = C / esc;
          out.getContext("2d").drawImage(img, sx, sy, lado, lado, 0, 0, T, T);
          var d = out.toDataURL("image/webp", 0.85);
          if (d.indexOf("data:image/webp") !== 0) d = out.toDataURL("image/jpeg", 0.85);
          if (d.length > 40000) d = out.toDataURL("image/jpeg", 0.6);
          if (d.length > 40000) { cerrar(null); rej("imagen_tipo"); return; }
          cerrar(d);
        });

        document.body.appendChild(fondo);
        dibujar();
        canvas.focus();
      }
    });
  }

  function cambiarClave(actual, nueva) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });
    if (String(actual || "") === "") return Promise.resolve({ ok: false, error: "Escribe tu contraseña actual." });
    var bytes = new TextEncoder().encode(String(nueva || "")).length;
    if (bytes < 8 || bytes > 72) return Promise.resolve({ ok: false, error: mensaje({ error: "clave_formato" }) });
    return rpc("cambiar_clave", { p_token: s.token, p_actual: actual, p_nueva: nueva }).then(function (r) {
      if (r.ok) return { ok: true };
      if (r.error === "sesion") { quitar(K_SESION); location.reload(); }
      return { ok: false, error: mensaje(r) };
    });
  }

  function cambiarAvatar(file) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });
    var preparar = file ? abrirRecorte(file) : Promise.resolve(null);
    return preparar.then(function (datos) {
      if (file && datos === null) return { ok: true, cancelado: true };
      return rpc("cambiar_avatar", { p_token: s.token, p_avatar: datos }).then(function (r) {
        if (r.ok) {
          s.perfil.avatar = r.avatar || null;
          guardar(K_SESION, s);
          actualizarNombres();
          return { ok: true };
        }
        if (r.error === "sesion") { quitar(K_SESION); location.reload(); }
        return { ok: false, error: mensaje(r) };
      });
    }, function (codigo) { return { ok: false, error: mensaje({ error: codigo }) }; });
  }

  function actualizarNombres() {
    var u = usuarioActual();
    var lateral = document.querySelector(".side-btn .avatar-barra");
    if (lateral && u) {
      var bt = lateral.closest(".side-btn");
      var tt = u.nombre + " · cuenta";
      bt.setAttribute("aria-label", tt); bt.setAttribute("data-tooltip", tt);
      var lb = bt.querySelector(".label"); if (lb) lb.textContent = u.nombre;
    }
    document.querySelectorAll("[data-user-avatar]").forEach(function (n) {
      var barra = n.classList.contains("avatar-barra");
      if (u) { rellenarAvatar(n, u, !barra); if (barra) n.classList.add("avatar-barra"); n.hidden = false; } else n.hidden = true;
    });
    document.querySelectorAll("[data-user-name]").forEach(function (n) {
      n.textContent = u ? u.nombre : "invitado";
    });
  }

  function cambiarNombre(nuevo) {
    var nombre = String(nuevo || "").trim();
    if (nombre.length < 1 || nombre.length > 30)
      return Promise.resolve({ ok: false, error: mensaje({ error: "nombre_formato" }) });
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });

    return rpc("cambiar_nombre", { p_token: s.token, p_nombre: nombre }).then(function (r) {
      if (r.ok) {
        s.perfil.nombre = r.nombre;
        guardar(K_SESION, s);
        actualizarNombres();
        return { ok: true, nombre: r.nombre };
      }
      if (r.error === "sesion") { quitar(K_SESION); location.reload(); }
      return { ok: false, error: mensaje(r) };
    });
  }

  function cerrarSesion() {
    var s = leerSesion();
    quitar(K_SESION);
    try { sessionStorage.removeItem(K_INVITADO); } catch (e) { /* nada */ }
    var recargar = function () { location.reload(); };
    if (!s) { recargar(); return; }
    // Avisa al servidor para invalidar la sesión, pero sin quedarse esperando demasiado
    Promise.race([
      rpc("salir", { p_token: s.token }),
      new Promise(function (res) { setTimeout(res, 1500); })
    ]).then(recargar, recargar);
  }

  function salirDeInvitado() {
    try { sessionStorage.removeItem(K_INVITADO); } catch (e) { /* nada */ }
    location.reload();
  }

  // Sesiones activas de la cuenta
  function sesionesActivas() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });
    return rpc("mis_sesiones", { p_token: s.token }).then(function (r) {
      if (r.ok) return { ok: true, sesiones: r.sesiones || [] };
      if (r.error === "sesion") { quitar(K_SESION); location.reload(); }
      return { ok: false, error: mensaje(r) };
    });
  }
  function cerrarSesionPorId(id) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });
    return rpc("cerrar_sesion", { p_token: s.token, p_id: id }).then(function (r) {
      return r.ok ? { ok: true } : { ok: false, error: mensaje(r) };
    });
  }
  function cerrarOtrasSesiones() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: mensaje({ error: "sesion" }) });
    return rpc("cerrar_otras_sesiones", { p_token: s.token }).then(function (r) {
      return r.ok ? { ok: true, cerradas: r.cerradas || 0 } : { ok: false, error: mensaje(r) };
    });
  }

  // Descripción del perfil (máx. 300 caracteres)
  function guardarDescripcion(texto) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_descripcion", { p_token: s.token, p_texto: texto }).then(function (r) {
      return r.ok ? { ok: true, descripcion: r.descripcion || "" } : { ok: false, error: r.error || "error" };
    });
  }

  // Preferencias de la cuenta (tema, acento, idioma, fondo)
  function preferenciasDeCuenta() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("mis_preferencias", { p_token: s.token }).then(function (r) {
      return r.ok ? { ok: true, preferencias: r.preferencias || {} } : { ok: false, error: r.error || "error" };
    });
  }
  function guardarPreferenciasDeCuenta(prefs) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_preferencias", { p_token: s.token, p_prefs: prefs }).then(function (r) {
      return r.ok ? { ok: true, preferencias: r.preferencias || {} } : { ok: false, error: r.error || "error" };
    });
  }

  /* ---------- Presencia y visibilidad ---------- */
  function latido() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("latido", { p_token: s.token });
  }
  // Al cerrar la página: aviso inmediato (keepalive permite que la petición salga aunque la página se cierre)
  function desconectando() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("desconectando", { p_token: s.token }, { keepalive: true });
  }
  function perfilUsuario(id) {
    var s = leerSesion();
    return rpc("perfil_usuario", { p_token: s ? s.token : null, p_id: id || null }).then(function (r) {
      return r.ok ? { ok: true, miembro: !!r.miembro, perfil: r.perfil } : { ok: false, error: r.error || "error" };
    });
  }
  function seguir(id, sigo) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("seguir", { p_token: s.token, p_id: id, p_seguir: !!sigo }).then(function (r) {
      return r.ok ? { ok: true, sigo: !!r.sigo, seguidores: Number(r.seguidores) || 0 } : { ok: false, error: r.error || "error" };
    });
  }
  function amistad(id, accion) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("amistad", { p_token: s.token, p_id: id, p_accion: accion }).then(function (r) {
      if (!r.ok) return { ok: false, error: r.error || "error", espera: Number(r.espera) || 0 };
      return { ok: true, amigo_espera: Number(r.amigo_espera) || 0, mejor_espera: Number(r.mejor_espera) || 0, amigo: !!r.amigo, mejor: !!r.mejor, amigos: Number(r.amigos) || 0,
        amigo_enviada: !!r.amigo_enviada, amigo_recibida: !!r.amigo_recibida, mejor_enviada: !!r.mejor_enviada, mejor_recibida: !!r.mejor_recibida };
    });
  }
  // Notificaciones: por ahora, solicitudes de amistad / de mejor amigo pendientes
  function notificacionesCantidad() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false });
    return rpc("notificaciones_cantidad", { p_token: s.token }).then(function (r) {
      return r.ok ? { ok: true, total: Number(r.total) || 0, firma: String(r.firma || "") } : { ok: false };
    });
  }
  function descartarNotificacion(id) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false });
    return rpc("descartar_notificacion", { p_token: s.token, p_id: id }).then(function (r) { return { ok: !!r.ok }; });
  }
  function notificaciones() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false });
    return rpc("notificaciones", { p_token: s.token }).then(function (r) {
      if (!r.ok) return { ok: false };
      var items = Array.isArray(r.items) ? r.items.slice() : [];
      (Array.isArray(r.avisos) ? r.avisos : []).forEach(function (a) {
        items.push({ id: a.id, tipo: "dispositivo", descripcion: String(a.descripcion || ""), pais: a.pais || "", ip: a.ip || "", creado: a.creado });
      });
      items.sort(function (x, y) { return String(y.creado).localeCompare(String(x.creado)); });
      return { ok: true, total: Number(r.total) || 0, firma: String(r.firma || ""), items: items };
    });
  }

  /* ---------- Perfil ampliado, bloqueos y solicitudes ---------- */
  var ERRORES = {
    estado_largo: "El estado es demasiado largo (máx. 60 caracteres).",
    no_autorizado: "No tienes permiso para hacer esto.",
    mensaje_vacio: "Escribe un mensaje.",
    mensaje_largo: "El mensaje es demasiado largo (máx. 500 caracteres).",
    no_existe: "Ya no existe.",
    cerrada: "Esta encuesta ya terminó.",
    duracion: "La duración debe estar entre 1 segundo y 7 días.",
    pregunta_vacia: "Escribe la pregunta.",
    pregunta_larga: "La pregunta es demasiado larga (máx. 200 caracteres).",
    opciones: "Las opciones no son válidas.",
    opcion_vacia: "Ninguna opción puede estar vacía.",
    opcion_larga: "Una opción es demasiado larga (máx. 100 caracteres).",
    opcion_repetida: "Hay opciones repetidas.",
    pocas_opciones: "Añade al menos 2 opciones.",
    muchas_opciones: "Puedes añadir hasta 10 opciones.",
    titulo_vacio: "Escribe un título.",
    titulo_largo: "El título es demasiado largo (máx. 80 caracteres).",
    descripcion_larga: "La descripción es demasiado larga (máx. 1000 caracteres).",
    categoria: "Elige una categoría válida.",
    etapas: "Alguna etapa no es válida (nombre de hasta 40 caracteres, progreso de 0 a 100 e icono válido; máx. 20 etapas).",
    tipo: "Los tipos de proyecto no son válidos (máximo 8, con nombres de hasta 30 caracteres).",
    fecha: "La fecha no es válida.",
    imagen: "La imagen del proyecto no es válida (usa JPG, PNG o WebP).",
    icono: "El icono del evento no es válido (usa ICO o PNG).",
    fecha_orden: "La fecha de fin no puede ser anterior a la de inicio.",
    texto_vacio: "Escribe un mensaje.",
    limite_fijados: "Solo se pueden fijar 3 mensajes por conversación. Quita alguno antes.",
    motivo: "Elige un motivo.",
    detalle_largo: "El detalle es demasiado largo (máximo 200 caracteres).",
    ya_reportado: "Ya reportaste este mensaje.",
    limite_reportes: "Has enviado demasiados reportes. Inténtalo más tarde.",
    propio: "No puedes reportar tus propios mensajes.",
    tiempo: "Ya pasaron más de 15 minutos: este mensaje ya no se puede editar.",
    responde: "El mensaje al que respondes ya no existe.",
    emoji: "Esa reacción no es válida.",
    limite_fijadas: "Puedes fijar hasta 5 conversaciones.",
    texto_largo: "El mensaje es demasiado largo (máximo 1000 caracteres).",
    no_puede: "Esta persona no recibe mensajes tuyos.",
    rapido: "Estás enviando mensajes muy rápido. Espera un momento.",
    limite_chats: "Has iniciado demasiadas conversaciones nuevas. Inténtalo más tarde.",
    limite_eventos: "Se alcanzó el máximo de eventos (50). Borra alguno antes de crear otro.",
    limite_proyectos: "Se alcanzó el máximo de proyectos (50). Borra alguno antes de crear otro.",
    titulo_largo: "El título es demasiado largo (máx. 80 caracteres).",
    demasiados: "Has enviado demasiados mensajes seguidos. Espera un minuto.",
    cumple: "La fecha de cumpleaños no es válida.",
    enlace_youtube: "El enlace de YouTube no es válido (debe ser de youtube.com o youtu.be).",
    enlace_spotify: "El enlace de Spotify no es válido (debe ser de spotify.com).",
    enlace_roblox: "El enlace de Roblox no es válido (debe ser de roblox.com).",
    banner_formato: "El banner no es válido o es demasiado grande.",
    correo: "Escribe un correo electrónico válido.",
    telefono: "Escribe un número de teléfono válido (solo números, puede empezar con +).",
    imagenes: "Las imágenes no son válidas (máx. 3, PNG, JPG o WebP).",
    vacio: "Escribe un mensaje.",
    larga: "El mensaje es demasiado largo (máx. 600 caracteres).",
    ya_reportado: "Ya reportaste a este usuario; un administrador lo revisará.",
    demasiadas: "Has enviado demasiadas solicitudes. Inténtalo más tarde.",
    ya_pendiente: "Ya tienes una solicitud pendiente.",
    usuario: "Escribe un nombre de usuario válido.",
    limite: "Llegaste al límite de usuarios bloqueados.",
    audio_grande: "La música pesa demasiado (máx. 6 MB).",
    audio_formato: "El archivo no es un audio válido (usa MP3, M4A, OGG o WAV).",
    limite_musica: "La lista de música está llena (máx. 10). Borra alguna antes de añadir otra.",
    cola_llena: "La cola de música está llena (máx. 5). Inténtalo cuando suene alguna.",
    ritmo: "El ritmo no es válido.",
    marcas: "Las marcas del ritmo no son válidas.",
    limite_temporizadores: "Se alcanzó el máximo de temporizadores. Borra alguno antes de crear otro.",
    nombre_vacio: "Escribe el nombre del evento.",
    nombre_largo: "El nombre es demasiado largo (máx. 60 caracteres).",
    descripcion_larga: "La descripción es demasiado larga (máx. 500 caracteres).",
    fecha_pasada: "La fecha y la hora deben ser futuras.",
    fecha_lejana: "La fecha no puede pasar de 10 años.",
    imagen_formato: "Alguna imagen no es válida o es demasiado grande.",
    muchas_imagenes: "Solo puedes añadir una imagen."
  };
  function textoError(c) { return tr_(ERRORES[c] || mensaje({ error: c })); }
  function conSesion(nombre, args) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sesion" });
    args = args || {}; args.p_token = s.token;
    return rpc(nombre, args).then(function (r) { return r.ok ? r : { ok: false, error: r.error || "error" }; });
  }
  // Los enlaces se escriben con o sin «https://»; el servidor solo acepta https de YouTube / Spotify / Roblox
  function normalizarEnlace(v) {
    v = String(v || "").trim();
    if (!v) return "";
    if (/^http:\/\//i.test(v)) return "https://" + v.slice(7);
    if (!/^https:\/\//i.test(v)) return "https://" + v.replace(/^\/+/, "");
    return v;
  }
  function miPerfilExtra() { return conSesion("mi_perfil_extra", {}); }
  function guardarPerfil(o) {
    return conSesion("guardar_perfil", { p_estado_texto: o.estado == null ? null : o.estado, p_cumple: o.cumple || "", p_youtube: normalizarEnlace(o.youtube), p_spotify: normalizarEnlace(o.spotify), p_roblox: normalizarEnlace(o.roblox) });
  }
  // Banner: se reduce en el navegador (conservando la proporción) antes de enviarlo; la posición se elige después
  function prepararBanner(file) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) return rej("imagen_tipo");
      var fr = new FileReader();
      fr.onerror = function () { rej("imagen_tipo"); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { rej("imagen_tipo"); };
        img.onload = function () {
          var MW = 1000, MH = 560, d = "", f = Math.min(1, MW / img.width, MH / img.height);
          for (var intento = 0; intento < 4; intento++) {
            var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f));
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            var q = 0.85;
            do { d = c.toDataURL("image/jpeg", q); q -= 0.1; } while (d.length > 150000 && q > 0.4);
            if (d.length <= 150000) break;
            f *= 0.8;
          }
          if (d.length > 150000) rej("banner_formato"); else res(d);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function cambiarBanner(file) {
    var preparar = file ? prepararBanner(file) : Promise.resolve(null);
    return preparar.then(function (d) { return conSesion("cambiar_banner", { p_banner: d }); }, function (c) { return { ok: false, error: c === "imagen_tipo" ? "imagen_tipo" : "banner_formato" }; });
  }
  function bloquear(id, valor) { return conSesion("bloquear", { p_id: id, p_valor: !!valor }); }
  function misBloqueados() { return conSesion("mis_bloqueados", {}); }
  function reportarUsuario(id, motivo, imagenes) { return conSesion("reportar_usuario", { p_id: id, p_motivo: motivo, p_imagenes: imagenes || [] }); }
  // Panel de administración (rango «Administrador» y @yauyo) y mensajes globales
  function tienePanel() { var u = usuarioActual(); return !!(u && u.panel); }
  function enviarMensajeGlobal(texto) { return conSesion("enviar_mensaje_global", { p_texto: texto }); }
  function mensajesPendientes() { return conSesion("mensajes_pendientes", {}); }
  function mensajesPublicos() { return rpc("mensajes_publicos", {}).then(function (r) { return r && r.ok ? r : { ok: false, error: "error" }; }, function () { return { ok: false, error: "error" }; }); }
  // Anuncios: los publican fundadores y administradores; los ve todo el mundo (también invitados)
  function listarAnuncios() {
    var s = leerSesion();
    return rpc("listar_anuncios", { p_token: s ? s.token : null }).then(function (r) { return r && r.ok ? r : { ok: false, error: "error" }; }, function () { return { ok: false, error: "error" }; });
  }
  function publicarAnuncio(titulo, texto) { return conSesion("publicar_anuncio", { p_titulo: titulo, p_texto: texto }); }
  function borrarAnuncio(id) { return conSesion("borrar_anuncio", { p_id: id }); }
  // Encuestas
  function finalizarEncuesta(id) { return conSesion("finalizar_encuesta", { p_id: id }); }
  function publicarEncuesta(pregunta, opciones, anonima, segundos) { return conSesion("publicar_encuesta", { p_pregunta: pregunta, p_opciones: opciones, p_anonima: !!anonima, p_segundos: segundos || null }); }
  function listarEncuestas() {
    var s = leerSesion();
    return rpc("listar_encuestas", { p_token: s ? s.token : null }).then(function (r) { return r && r.ok ? r : { ok: false, error: "error" }; }, function () { return { ok: false, error: "error" }; });
  }
  function votarEncuesta(id, opcion) { return conSesion("votar_encuesta", { p_encuesta: id, p_opcion: opcion }); }
  function retirarEncuesta(id) { return conSesion("retirar_encuesta", { p_id: id }); }
  function encuestaSinVotar() { return conSesion("encuesta_sin_votar", {}); }
  function ultimoAnuncio() { return rpc("ultimo_anuncio", {}).then(function (r) { return r && r.ok ? r : { ok: false }; }, function () { return { ok: false }; }); }
  // Eventos → Temporizadores (los crean fundadores y @yauyo; los ven todas las cuentas)
  function listarProyectos() { return conSesion("listar_proyectos", {}); }
  function crearProyecto(titulo, descripcion, categoria, etapas, imagen, ajuste, fechaFin, tipos) { return conSesion("crear_proyecto", { p_titulo: titulo, p_descripcion: descripcion || "", p_categoria: categoria, p_etapas: etapas || [], p_imagen: imagen || "", p_ajuste: ajuste || null, p_fecha_fin: fechaFin || "", p_tipos: tipos || [] }); }
  function editarProyecto(id, titulo, descripcion, categoria, etapas, imagen, ajuste, fechaFin, tipos) { return conSesion("editar_proyecto", { p_id: id, p_titulo: titulo, p_descripcion: descripcion || "", p_categoria: categoria, p_etapas: etapas || [], p_imagen: imagen == null ? "" : imagen, p_ajuste: ajuste || null, p_fecha_fin: fechaFin || "", p_tipos: tipos || [] }); }
  function listarEventos() { return conSesion("listar_eventos", {}); }
  function crearEvento(d) { return conSesion("crear_evento", { p_titulo: d.titulo, p_descripcion: d.descripcion || "", p_categoria: d.categoria, p_inicio: d.inicio, p_fin: d.fin, p_imagen: d.imagen || "", p_ajuste: d.ajuste || null, p_icono: d.icono || "" }); }
  function editarEvento(id, d) { return conSesion("editar_evento", { p_id: id, p_titulo: d.titulo, p_descripcion: d.descripcion || "", p_categoria: d.categoria, p_inicio: d.inicio, p_fin: d.fin, p_imagen: d.imagen == null ? "" : d.imagen, p_ajuste: d.ajuste || null, p_icono: d.icono || "" }); }
  function borrarEvento(id) { return conSesion("borrar_evento", { p_id: id }); }
  function borrarProyecto(id) { return conSesion("borrar_proyecto", { p_id: id }); }
  function listarTemporizadores() { return conSesion("listar_temporizadores", {}); }
  function obtenerTemporizador(id) { return conSesion("obtener_temporizador", { p_id: id }); }
  function crearTemporizador(nombre, fin, descripcion, imagenes) { return conSesion("crear_temporizador", { p_nombre: nombre, p_fin: fin, p_descripcion: descripcion || "", p_imagenes: imagenes || [] }); }
  function editarTemporizador(id, nombre, fin, descripcion, imagenes) { return conSesion("editar_temporizador", { p_id: id, p_nombre: nombre, p_fin: fin, p_descripcion: descripcion || "", p_imagenes: imagenes || [] }); }
  function marcarTemporizadorImportante(id, valor) { return conSesion("marcar_temporizador_importante", { p_id: id, p_valor: !!valor }); }
  function temporizadoresImportantes() { return conSesion("temporizadores_importantes", {}); }
  // Música de espera
  function musicaObtener() { return conSesion("musica_obtener", {}); }
  function musicaConfig(activa, ritmo) { return conSesion("musica_guardar_config", { p_activa: !!activa, p_ritmo: ritmo }); }
  function musicaReproduccion(orden, bucle) { return conSesion("musica_guardar_reproduccion", { p_orden: orden, p_bucle: bucle || null }); }
  function colaListar() { return conSesion("musica_cola_listar", {}); }
  function colaAgregar(nombre, audio, anonimo) { return conSesion("musica_cola_agregar", { p_nombre: nombre, p_audio: audio, p_anonimo: !!anonimo }); }
  function colaDecidir(id, aprobar) { return conSesion("musica_cola_decidir", { p_id: id, p_aprobar: !!aprobar }); }
  function colaQuitar(id) { return conSesion("musica_cola_quitar", { p_id: id }); }
  function colaAudio(id) { return conSesion("musica_cola_audio", { p_id: id }); }
  function colaReproducida(id) { return conSesion("musica_cola_reproducida", { p_id: id }); }
  function musicaAgregar(nombre, audio) { return conSesion("musica_agregar", { p_nombre: nombre, p_audio: audio }); }
  function musicaBorrar(id) { return conSesion("musica_borrar", { p_id: id }); }
  function musicaAudio(id) { return conSesion("musica_audio", { p_id: id }); }
  function musicaMarcas(id, marcas) { return conSesion("musica_guardar_marcas", { p_id: id, p_marcas: marcas }); }
  function borrarTemporizador(id) { return conSesion("borrar_temporizador", { p_id: id }); }
  function descartarMensaje(id) { return conSesion("descartar_mensaje", { p_id: id }); }
  function mensajesEnviados() { return conSesion("mensajes_enviados", {}); }
  function retirarMensaje(id) { return conSesion("retirar_mensaje_global", { p_id: id }); }
  var ICONO_PANEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.5 3v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6L12 3z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>';
  // Enlace «Panel de administración» en la barra: solo lo ven quienes tienen permiso
  function actualizarEnlacePanel() {
    var ya = document.getElementById("enlace-panel"), ok = estado() === "usuario" && tienePanel();
    if (!ok) { if (ya) ya.remove(); return; }
    if (ya) return;
    var ref = document.getElementById("grupo-eventos") || document.querySelector('.side-btn[href="eventos.html"]');
    var bottom = document.querySelector(".side-btn.bottom");
    var a = el("a", { class: "side-btn", id: "enlace-panel", href: "panel.html", "aria-label": "Panel de administración", "data-tooltip": "Panel de administración" });
    a.innerHTML = ICONO_PANEL; a.appendChild(el("span", { class: "label" }, "Panel de administración"));
    if (/panel\.html$/.test(location.pathname)) a.setAttribute("aria-current", "page");
    if (ref && ref.parentNode) ref.parentNode.insertBefore(a, ref.nextSibling);
    else if (bottom) bottom.parentNode.insertBefore(a, bottom);
  }
  // Los mensajes globales salen en cualquier página: si la página (guardada en caché) no incluye su script o su CSS, se cargan aquí
  function cargarMensajes() {
    if (!document.querySelector('link[href$="css/mensajes.css"]')) {
      var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/mensajes.css"; document.head.appendChild(l);
    }
    // Fondo de «Evento importante» (partículas y latidos): en todas las páginas
    if (!document.querySelector('link[href$="css/latidos.css"]')) {
      var l2 = document.createElement("link"); l2.rel = "stylesheet"; l2.href = "css/latidos.css"; document.head.appendChild(l2);
    }
    if (!document.querySelector('link[href$="css/arrastrar.css"]')) {
      var l3 = document.createElement("link"); l3.rel = "stylesheet"; l3.href = "css/arrastrar.css"; document.head.appendChild(l3);
    }
    if (!document.querySelector('script[src$="js/arrastrar.js"]')) {
      var s4 = document.createElement("script"); s4.src = "js/arrastrar.js"; document.body.appendChild(s4);
    }
    if (!document.querySelector('script[src$="js/musica-espera.js"]')) {
      var s3 = document.createElement("script"); s3.src = "js/musica-espera.js"; document.body.appendChild(s3);
    }
    if (!document.querySelector('script[src$="js/latidos.js"]')) {
      var s2 = document.createElement("script"); s2.src = "js/latidos.js"; document.body.appendChild(s2);
    }
    if (!document.querySelector('script[src$="js/mensajes.js"]')) {
      var s = document.createElement("script"); s.src = "js/mensajes.js"; document.head.appendChild(s);
    }
  }
  function cambiarEstadoTexto(texto) { return conSesion("cambiar_estado_texto", { p_texto: texto || "" }); }
  function cambiarBannerPos(x, y) { return conSesion("cambiar_banner_pos", { p_x: Math.round(x), p_y: Math.round(y) }); }
  function cambiarBannerColor(valor) { return conSesion("cambiar_banner", { p_banner: valor }); }
  // Banner: imagen (data URL) o «solido:#rrggbb» / «degradado:#rrggbb:#rrggbb:ángulo». → { img } | { fondo } | null
  function parseBanner(b) {
    if (typeof b !== "string") return null;
    if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/.test(b)) return { img: b };
    var m = /^solido:(#[0-9a-fA-F]{6})$/.exec(b);
    if (m) return { fondo: m[1] };
    m = /^degradado:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6}):(\d{1,3})$/.exec(b);
    if (m) return { fondo: "linear-gradient(" + (Number(m[3]) % 360) + "deg, " + m[1] + ", " + m[2] + ")" };
    return null;
  }
  function solicitarEliminacion(razon) { return conSesion("solicitar_eliminacion", { p_razon: razon }); }
  function miSolicitudEliminacion() { return conSesion("mi_solicitud_eliminacion", {}); }
  function cancelarEliminacion() { return conSesion("cancelar_eliminacion", {}); }
  function solicitarRecuperacion(usuario, texto, correo, telefono, imagenes) {
    return rpc("solicitar_recuperacion", { p_usuario: usuario, p_texto: texto, p_correo: correo, p_telefono: telefono, p_imagenes: imagenes || [] }).then(function (r) { return r.ok ? r : { ok: false, error: r.error || "error" }; });
  }
  // Iconos con el estilo de Windows 11 (Fluent): contorno redondeado y de trazo fino
  var ICONOS = {
    campana: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a5.5 5.5 0 0 0-5.5 5.5v3.2c0 .5-.2 1-.5 1.4L4.6 15.4c-.5.7 0 1.6.8 1.6h13.2c.8 0 1.3-.9.8-1.6L18 13.6c-.3-.4-.5-.9-.5-1.4V9A5.5 5.5 0 0 0 12 3.5z"/><path d="M9.7 19.8a2.5 2.5 0 0 0 4.6 0"/></svg>',
    persona: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.5"/><path d="M5.5 19.5v-.6a3.9 3.9 0 0 1 3.9-3.9h5.2a3.9 3.9 0 0 1 3.9 3.9v.6"/></svg>',
    personas: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M2.8 19.3v-.5a3.8 3.8 0 0 1 3.8-3.8h4.8a3.8 3.8 0 0 1 3.8 3.8v.5"/><path d="M15.6 5.1a3.1 3.1 0 0 1 0 5.8"/><path d="M18.2 15.2a3.6 3.6 0 0 1 3 3.6v.5"/></svg>',
    personaMas: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="7.5" r="3.5"/><path d="M3 19.5v-.6A3.9 3.9 0 0 1 6.9 15h5.2a3.9 3.9 0 0 1 2.4.8"/><path d="M18 14.5v6M15 17.5h6"/></svg>',
    personaFlecha: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="7.5" r="3.5"/><path d="M3 19.5v-.6A3.9 3.9 0 0 1 6.9 15h4.7"/><path d="M15 18h6M18.5 15.5L21 18l-2.5 2.5"/></svg>',
    personaCheck: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="7.5" r="3.5"/><path d="M3 19.5v-.6A3.9 3.9 0 0 1 6.9 15h4.7"/><path d="M14.5 18l2.2 2.2 4-4.4"/></svg>',
    personaCorazon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="7.5" r="3.5"/><path d="M3 19.5v-.6A3.9 3.9 0 0 1 6.9 15h3.8"/><path d="M17.8 20.8s-3.3-1.9-3.3-4.2a1.9 1.9 0 0 1 3.3-1.2 1.9 1.9 0 0 1 3.3 1.2c0 2.3-3.3 4.2-3.3 4.2z"/></svg>',
    personaMenos: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.5" cy="7.5" r="3.5"/><path d="M3 19.5v-.6A3.9 3.9 0 0 1 6.9 15h5.2a3.9 3.9 0 0 1 2.4.8"/><path d="M15 17.5h6"/></svg>',
    reloj: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    cerrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    dispositivo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    bloquear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>',
    reportar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>'
  };
  // «Mejor amigo»: dos personas doradas (relleno, como los iconos «llenos» de Windows 11)
  var DOS_PERSONAS_ORO = '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="atras"><circle cx="17.2" cy="8.8" r="2.7"/><path d="M16.8 14.3c2.7.1 4.7 1.9 4.7 4.4 0 1-.7 1.8-1.7 1.8h-2.6c.3-.5.4-1 .4-1.6 0-1.8-.8-3.4-2.1-4.4.4-.1.8-.2 1.3-.2z"/></g><circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.1c0-2.7 2.2-4.8 4.9-4.8h3.2c2.7 0 4.9 2.1 4.9 4.8 0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4z"/></svg>';
  // Roles (insignias). Vienen del servidor (tabla roles, editable desde el panel de administración); junto al nombre se muestra
  // el de prioridad MÁS BAJA (1 = la más alta). El aspecto es siempre una combinación de valores de listas fijas
  // (forma + símbolo + colores), nunca HTML ni imágenes del servidor.
  var FORMAS = {
    dentado: 'M12.00 1.40 L15.41 3.78 L19.50 4.50 L20.22 8.59 L22.60 12.00 L20.22 15.41 L19.50 19.50 L15.41 20.22 L12.00 22.60 L8.59 20.22 L4.50 19.50 L3.78 15.41 L1.40 12.00 L3.78 8.59 L4.50 4.50 L8.59 3.78Z',
    circulo: 'M12 1.6a10.4 10.4 0 1 0 0 20.8a10.4 10.4 0 1 0 0-20.8z',
    cuadrado: 'M5.2 2.6h13.6a2.6 2.6 0 0 1 2.6 2.6v13.6a2.6 2.6 0 0 1-2.6 2.6H5.2a2.6 2.6 0 0 1-2.6-2.6V5.2a2.6 2.6 0 0 1 2.6-2.6z',
    triangulo: 'M12 2.6L22 20.2H2z',
    rombo: 'M12 1.4L22.6 12L12 22.6L1.4 12z',
    hexagono: 'M12 1.8L20.8 6.9V17.1L12 22.2L3.2 17.1V6.9z',
    escudo: 'M12 2L20 5v6.5c0 4.7-3.2 8.6-8 10.5-4.8-1.9-8-5.8-8-10.5V5z',
    estrella: 'M12 1.8l2.9 6.6 7.1.7-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.1l7.1-.7z'
  };
  // t = 's' trazo (línea), 'r' relleno. Todos dibujados en un cuadro de 24×24 y centrados.
  var SIMBOLOS = {
    palomita: { t: "s", d: "M8 12.4l2.7 2.7L16.2 9.4" },
    estrella: { t: "r", d: "M12.00 7.30 L13.29 10.62 L16.85 10.82 L14.09 13.08 L15.00 16.53 L12.00 14.60 L9.00 16.53 L9.91 13.08 L7.15 10.82 L10.71 10.62Z" },
    corazon: { t: "r", d: "M12 17.4s-4.8-2.8-4.8-6.1a2.6 2.6 0 0 1 4.8-1.4 2.6 2.6 0 0 1 4.8 1.4c0 3.3-4.8 6.1-4.8 6.1z" },
    rayo: { t: "r", d: "M12.9 6.4L8.6 12.5h3l-.8 5.1 4.7-6.5h-3.1z" },
    corona: { t: "r", d: "M7 16V9.8l2.8 2.5L12 8.4l2.2 3.9L17 9.8V16z" },
    llama: { t: "r", d: "M12 6c.9 2.5 3.9 3.8 3.9 7.2a3.9 3.9 0 0 1-7.8 0c0-1.6.9-2.6 1.6-3.4.2 1 .8 1.4 1.4 1.4 0-2 .2-3.5.9-5.2z" },
    cruz: { t: "s", d: "M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" },
    punto: { t: "r", d: "M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6z" }
  };
  var RE_COLOR = /^#[0-9a-fA-F]{6}$/;
  function svgRol(r) {
    var forma = FORMAS[r.forma] ? r.forma : (r.forma === "ninguna" ? "ninguna" : "dentado");
    var sim = SIMBOLOS[r.simbolo] ? r.simbolo : "ninguno";
    var c1 = RE_COLOR.test(r.c1 || "") ? r.c1 : "#1d8cf8", c2 = RE_COLOR.test(r.c2 || "") ? r.c2 : null;
    var id = String(r.id || "x").replace(/[^a-z0-9_-]/g, "");
    var gid = "gr-" + id + "-" + c1.slice(1) + (c2 ? c2.slice(1) : "");
    var relleno = c2 ? "url(#" + gid + ")" : c1;
    var defs = c2 ? '<defs><linearGradient id="' + gid + '" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' : "";
    var h = '<svg viewBox="0 0 24 24" aria-hidden="true">' + defs;
    var conForma = forma !== "ninguna";
    if (conForma) h += '<path d="' + FORMAS[forma] + '" fill="' + relleno + '" stroke="' + relleno + '" stroke-width="1.4" stroke-linejoin="round"/>';
    if (sim !== "ninguno") {
      var s = SIMBOLOS[sim], tinta = conForma ? (RE_COLOR.test(r.cs || "") ? r.cs : "#ffffff") : relleno;
      var g = conForma ? "" : ' transform="translate(12 12) scale(1.7) translate(-12 -12)"';
      h += s.t === "s"
        ? '<path d="' + s.d + '" fill="none" stroke="' + tinta + '" stroke-width="' + (conForma ? 2.1 : 1.6) + '" stroke-linecap="round" stroke-linejoin="round"' + g + "/>"
        : '<path d="' + s.d + '" fill="' + tinta + '" stroke="' + tinta + '" stroke-width="1" stroke-linejoin="round"' + g + "/>";
    } else if (!conForma) {
      h += '<circle cx="12" cy="12" r="5" fill="' + relleno + '"/>';
    }
    return h + "</svg>";
  }
  var BASE = [
    { id: "fundador", nombre: "Fundador", descripcion: "Creó la página y es su fundador.", prioridad: 1, forma: "dentado", simbolo: "palomita", c1: "#6fd0ff", c2: "#1a5df0" },
    { id: "admin", nombre: "Administrador", descripcion: "Administra la página principal.", prioridad: 2, forma: "dentado", simbolo: "estrella", c1: "#d7a0ff", c2: "#6c2fe6" }
  ];
  // «Chrome en Android» (viene del servidor en español)
  function descDispositivo(d) { d = String(d || ""); return window.I18n && window.I18n.get() === "en" ? d.replace(" en ", " on ") : d; }
  function tr_(x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; }
  // Roles que tiene un usuario, ordenados por prioridad (si el servidor aún no manda la lista, se usan las banderas antiguas)
  function rolesDe(u) {
    if (!u) return [];
    var l = Array.isArray(u.roles) ? u.roles : BASE.filter(function (r) { return !!u[r.id]; });
    return l.slice().sort(function (a, b) { return (a.prioridad - b.prioridad) || (a.id < b.id ? -1 : 1); });
  }
  function iconoDeRol(r) {
    var e = document.createElement("span");
    e.className = "rol-ico" + (r.id === "fundador" || r.id === "admin" ? " " + r.id + "-ico" : "");
    e.setAttribute("role", "img");
    e.setAttribute("aria-label", tr_(r.nombre)); e.title = tr_(r.nombre); e.innerHTML = svgRol(r);
    return e;
  }
  // Icono que va al lado del nombre: el del rol de prioridad más baja (o null si no tiene roles)
  function iconoRol(u) {
    var r = rolesDe(u).filter(function (x) { return !x.insignia; })[0];
    return r ? iconoDeRol(r) : null;
  }
  function iconoAdmin() { return iconoDeRol(BASE[1]); }
  // Lista de todos los roles (página «Roles»)
  function todosRoles() {
    return rpc("lista_roles", {}).then(function (r) {
      return r && r.ok && Array.isArray(r.roles) ? r.roles : BASE.slice();
    }, function () { return BASE.slice(); });
  }
  function iconoMejor() {
    var e = document.createElement("span");
    e.className = "mejor-ico"; e.setAttribute("role", "img");
    var tt = window.I18n && window.I18n.t ? window.I18n.t("Mejor amigo") : "Mejor amigo";
    e.setAttribute("aria-label", tt); e.title = tt; e.innerHTML = DOS_PERSONAS_ORO;
    return e;
  }
  function listaUsuarios() {
    var s = leerSesion();
    return rpc("lista_usuarios", { p_token: s ? s.token : null }).then(function (r) {
      return r.ok ? { ok: true, miembro: !!r.miembro, usuarios: r.usuarios || [] } : { ok: false, error: r.error || "error" };
    });
  }
  function estadosUsuarios() {
    var s = leerSesion();
    return rpc("estados_usuarios", { p_token: s ? s.token : null }).then(function (r) {
      return r.ok ? { ok: true, estados: r.estados || [] } : { ok: false, error: r.error || "error" };
    });
  }
  function miVisibilidad() {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("mi_visibilidad", { p_token: s.token }).then(function (r) {
      return r.ok ? { ok: true, visibilidades: r.visibilidades || ["todos"], invitados: !!r.invitados, estado: r.estado || "en_linea", seguim: r.seguim || ["todos"], mensajes: r.mensajes || ["todos"] } : { ok: false, error: r.error || "error" };
    });
  }
  function guardarEstado(estado) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_estado", { p_token: s.token, p_estado: estado }).then(function (r) {
      return r.ok ? { ok: true, estado: r.estado } : { ok: false, error: r.error || "error" };
    });
  }
  function guardarVisibilidadSeguim(modos) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_visibilidad_seguim", { p_token: s.token, p_modos: modos }).then(function (r) {
      return r.ok ? { ok: true, seguim: r.seguim || [] } : { ok: false, error: r.error || "error" };
    });
  }
  function guardarVisibilidadMensajes(modos) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_visibilidad_mensajes", { p_token: s.token, p_modos: modos }).then(function (r) {
      return r.ok ? { ok: true, mensajes: r.mensajes || [] } : { ok: false, error: r.error || "error" };
    });
  }
  function listaSeguimiento(id, tipo) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("lista_seguimiento", { p_token: s.token, p_id: id, p_tipo: tipo }).then(function (r) {
      return r.ok ? { ok: true, usuarios: r.usuarios || [] } : { ok: false, error: r.error || "error" };
    });
  }
  function guardarVisibilidad(modos, invitados) {
    var s = leerSesion();
    if (!s) return Promise.resolve({ ok: false, error: "sin_sesion" });
    return rpc("guardar_visibilidad", { p_token: s.token, p_modos: modos, p_invitados: !!invitados }).then(function (r) {
      return r.ok ? { ok: true, visibilidades: r.visibilidades || [], invitados: !!r.invitados } : { ok: false, error: r.error || "error" };
    });
  }

  window.Auth = {
    latido: latido,
    desconectando: desconectando,
    perfilUsuario: perfilUsuario,
    seguir: seguir,
    amistad: amistad,
    notificacionesCantidad: notificacionesCantidad,
    notificaciones: notificaciones,
    textoError: textoError,
    miPerfilExtra: miPerfilExtra,
    guardarPerfil: guardarPerfil,
    cambiarBanner: cambiarBanner,
    cambiarBannerColor: cambiarBannerColor,
    colorDe: colorDe,
    cambiarEstadoTexto: cambiarEstadoTexto,
    tienePanel: tienePanel,
    enviarMensajeGlobal: enviarMensajeGlobal,
    mensajesPendientes: mensajesPendientes,
    listarAnuncios: listarAnuncios,
    publicarAnuncio: publicarAnuncio,
    borrarAnuncio: borrarAnuncio,
    ultimoAnuncio: ultimoAnuncio,
    publicarEncuesta: publicarEncuesta, finalizarEncuesta: finalizarEncuesta,
    listarEncuestas: listarEncuestas,
    votarEncuesta: votarEncuesta,
    retirarEncuesta: retirarEncuesta,
    encuestaSinVotar: encuestaSinVotar,
    listarProyectos: listarProyectos, crearProyecto: crearProyecto, editarProyecto: editarProyecto, borrarProyecto: borrarProyecto, listarEventos: listarEventos, crearEvento: crearEvento, editarEvento: editarEvento, borrarEvento: borrarEvento,
    listarTemporizadores: listarTemporizadores, obtenerTemporizador: obtenerTemporizador,
    crearTemporizador: crearTemporizador, editarTemporizador: editarTemporizador, marcarTemporizadorImportante: marcarTemporizadorImportante, temporizadoresImportantes: temporizadoresImportantes,
    musicaObtener: musicaObtener, musicaConfig: musicaConfig, colaListar: colaListar, colaAgregar: colaAgregar, colaDecidir: colaDecidir, colaQuitar: colaQuitar, colaAudio: colaAudio, colaReproducida: colaReproducida, musicaReproduccion: musicaReproduccion, musicaAgregar: musicaAgregar, musicaBorrar: musicaBorrar, musicaAudio: musicaAudio, musicaMarcas: musicaMarcas, borrarTemporizador: borrarTemporizador,
    mensajesPublicos: mensajesPublicos,
    descartarMensaje: descartarMensaje,
    mensajesEnviados: mensajesEnviados,
    retirarMensaje: retirarMensaje,
    rellenarAvatar: rellenarAvatar,
    cambiarBannerPos: cambiarBannerPos,
    parseBanner: parseBanner,
    bloquear: bloquear,
    misBloqueados: misBloqueados,
    reportarUsuario: reportarUsuario,
    solicitarEliminacion: solicitarEliminacion,
    miSolicitudEliminacion: miSolicitudEliminacion,
    cancelarEliminacion: cancelarEliminacion,
    descartarNotificacion: descartarNotificacion,
    toast: toast,
    refrescarNotificaciones: function () { refrescarNotif(); },
    iconos: ICONOS,
    dosPersonasOro: DOS_PERSONAS_ORO,
    iconoMejor: iconoMejor,
    iconoAdmin: iconoAdmin,
    iconoRol: iconoRol,
    rolesDe: rolesDe,
    todosRoles: todosRoles,
    iconoDeRol: iconoDeRol,
    guardarDescripcion: guardarDescripcion,
    listaUsuarios: listaUsuarios,
    estadosUsuarios: estadosUsuarios,
    miVisibilidad: miVisibilidad,
    guardarEstado: guardarEstado,
    guardarVisibilidad: guardarVisibilidad,
    guardarVisibilidadSeguim: guardarVisibilidadSeguim,
    guardarVisibilidadMensajes: guardarVisibilidadMensajes,
    chatNoLeidos: function () { return conSesion("chat_no_leidos", {}); },
    chatConversaciones: function () { return conSesion("chat_conversaciones", {}); },
    chatAvatares: function (ids) { return conSesion("chat_avatares", { p_ids: ids }); },
    chatBuscar: function (q) { return conSesion("chat_buscar", { p_q: q }); },
    chatMensajes: function (conv, desde) { return conSesion("chat_mensajes", { p_conv: conv, p_desde: desde || 0 }); },
    chatEnviar: function (dest, texto, responde, reenviado) { return conSesion("chat_enviar", { p_dest: dest, p_texto: texto, p_responde: responde || null, p_reenviado: !!reenviado }); },
    chatFijar: function (id, fijar) { return conSesion("chat_fijar", { p_id: id, p_fijar: !!fijar }); },
    chatOcultarMensajes: function (ids) { return conSesion("chat_ocultar_mensajes", { p_ids: ids }); },
    chatBorrarVarios: function (ids) { return conSesion("chat_borrar_varios", { p_ids: ids }); },
    chatReportar: function (id, motivo, detalle) { return conSesion("chat_reportar", { p_id: id, p_motivo: motivo, p_detalle: detalle || "" }); },
    chatModReportes: function () { return conSesion("chat_mod_reportes", {}); },
    chatModResolver: function (id, borrar) { return conSesion("chat_mod_resolver", { p_id: id, p_borrar: !!borrar }); },
    chatEditar: function (id, texto) { return conSesion("chat_editar", { p_id: id, p_texto: texto }); },
    chatReaccionar: function (id, emoji) { return conSesion("chat_reaccionar", { p_id: id, p_emoji: emoji }); },
    chatAjustar: function (conv, silenciar, fijar, archivar, noLeido) { return conSesion("chat_ajustar", { p_conv: conv, p_silenciar: silenciar, p_fijar: fijar, p_archivar: archivar === undefined ? null : archivar, p_no_leido: noLeido === undefined ? null : noLeido }); },
    chatEscribiendo: function (conv) { return conSesion("chat_escribiendo", { p_conv: conv }); },
    chatAntes: function (conv, antes) { return conSesion("chat_antes", { p_conv: conv, p_antes: antes }); },
    chatBuscarEn: function (conv, q) { return conSesion("chat_buscar_en", { p_conv: conv, p_q: q }); },
    chatOcultar: function (conv) { return conSesion("chat_ocultar", { p_conv: conv }); },
    chatAmigos: function () { return conSesion("chat_amigos", {}); },
    chatUsuario: function (id) { return conSesion("chat_usuario", { p_id: id }); },
    chatBorrar: function (id) { return conSesion("chat_borrar", { p_id: id }); },
    chatModConversaciones: function () { return conSesion("chat_mod_conversaciones", {}); },
    chatModMensajes: function (conv) { return conSesion("chat_mod_mensajes", { p_conv: conv }); },
    listaSeguimiento: listaSeguimiento,
    preferenciasDeCuenta: preferenciasDeCuenta,
    guardarPreferenciasDeCuenta: guardarPreferenciasDeCuenta,
    sesionesActivas: sesionesActivas,
    cerrarSesionPorId: cerrarSesionPorId,
    cerrarOtrasSesiones: cerrarOtrasSesiones,
    estado: estado,
    usuario: usuarioActual,
    cambiarNombre: cambiarNombre,
    cambiarAvatar: cambiarAvatar,
    cambiarClave: cambiarClave,
    cerrarSesion: cerrarSesion,
    salirDeInvitado: salirDeInvitado
  };

  // Comprueba en segundo plano que la sesión sigue siendo válida en el servidor
  function validarSesionEnSegundoPlano() {
    var s = leerSesion();
    if (!s) return;
    rpc("yo", { p_token: s.token }).then(function (r) {
      if (r.ok) {
        s.perfil = r.perfil;
        guardar(K_SESION, s);
        actualizarNombres();
        actualizarEnlacePanel();
      } else if (r.error === "sesion") {
        quitar(K_SESION);
        try { sessionStorage.setItem("aviso", "Tu sesión se cerró (la cuenta ya no existe o expiró)."); } catch (e) { /* nada */ }
        location.reload();
      }
      // Si no hay conexión u ocurre otro error, se conserva la sesión guardada.
    });
  }

  /* ---------- Interfaz ---------- */
  var ICONO_OJO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var ICONO_OJO_TACHADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.6 10.6 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9"/><path d="M6.6 6.7C3.7 8.4 2 12 2 12s3.5 6 10 6c1.6 0 3-.3 4.3-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  var ICONO_CANDADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

  function el(tag, props) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k === "class") n.className = v;
      else if (k.indexOf("on") === 0 && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return n;
  }

  // Casilla estilo Windows 11, con botón opcional para mostrar/ocultar el texto.
  function campo(o) {
    var id = "auth-" + o.id;
    var input = el("input", {
      id: id, class: "f-input", type: o.oculto ? "password" : "text",
      autocomplete: o.autocomplete || "off", spellcheck: "false", autocapitalize: "off"
    });
    if (o.max) input.maxLength = o.max;
    if (o.labelledby) input.setAttribute("aria-labelledby", o.labelledby);

    var caja = el("div", { class: "f-box" }, input);
    if (o.oculto) {
      var ver = el("button", {
        type: "button", class: "f-reveal", "aria-pressed": "false",
        "aria-label": "Mostrar " + (o.queOcultar || "texto")
      });
      ver.innerHTML = ICONO_OJO;
      ver.addEventListener("click", function () {
        var visible = input.type === "password";
        input.type = visible ? "text" : "password";
        ver.setAttribute("aria-pressed", String(visible));
        ver.setAttribute("aria-label", (visible ? "Ocultar " : "Mostrar ") + (o.queOcultar || "texto"));
        ver.innerHTML = visible ? ICONO_OJO_TACHADO : ICONO_OJO;
        input.focus();
      });
      caja.appendChild(ver);
    }

    var grupo = el("div", { class: "f-group" });
    if (o.etiqueta) grupo.appendChild(el("label", { class: "f-label", "for": id }, o.etiqueta));
    grupo.appendChild(caja);
    if (o.ayuda) grupo.appendChild(el("p", { class: "f-hint" }, o.ayuda));
    return { grupo: grupo, input: input };
  }

  function construirGate() {
    var vistas = {};
    var tarjeta = el("div", { class: "gate-card" });
    var gate = el("div", { class: "gate", role: "dialog", "aria-modal": "true", "aria-label": "Acceso" }, tarjeta);
    var codigoValidado = ""; // el código aprobado por el servidor, solo en memoria

    function mostrar(nombre, textoError) {
      Object.keys(vistas).forEach(function (k) { vistas[k].seccion.hidden = k !== nombre; });
      var v = vistas[nombre];
      v.error.textContent = textoError || "";
      var primero = v.seccion.querySelector("input");
      if (primero) primero.focus();
    }

    function enlace(texto, alHacerClic) {
      return el("button", { type: "button", class: "gate-link", onclick: alHacerClic }, texto);
    }

    function nuevaVista(nombre, hijos) {
      var error = el("p", { class: "f-error", role: "alert" });
      var boton = el("button", { type: "submit", class: "gate-btn" });
      var form = el("form", { novalidate: "novalidate" });
      var seccion = el("section", {}, form);
      hijos(form, error, boton);
      seccion.hidden = true;
      tarjeta.appendChild(seccion);
      vistas[nombre] = { seccion: seccion, error: error, boton: boton, form: form };
      return vistas[nombre];
    }

    // Ejecuta una acción con el botón bloqueado y textos de error uniformes
    function enviar(vista, tarea) {
      vista.error.textContent = "";
      vista.boton.disabled = true;
      var libre = function () { vista.boton.disabled = false; };
      Promise.resolve().then(tarea).then(libre, function () {
        libre();
        vista.error.textContent = mensaje({});
      });
    }

    /* Vista 1: código de administrador */
    var fCodigo = campo({
      id: "codigo", oculto: true, queOcultar: "código", labelledby: "gate-prompt", max: 128
    });
    var vCodigo = nuevaVista("codigo", function (form, error, boton) {
      boton.textContent = "Registrarse";
      form.appendChild(el("h1", { class: "gate-prompt", id: "gate-prompt" },
        "Para poder registrarse se necesita un código proveniente de un administrador:"));
      form.appendChild(fCodigo.grupo);
      form.appendChild(error);
      form.appendChild(boton);
      form.appendChild(enlace("Ya tengo cuenta", function () { mostrar("login"); }));
      form.appendChild(el("div", { class: "gate-sep" },
        enlace("Entrar como invitado", function () {
          try { sessionStorage.setItem(K_INVITADO, "1"); } catch (e) { /* nada */ }
          location.reload();
        })));
    });
    vCodigo.form.addEventListener("submit", function (e) {
      e.preventDefault();
      var codigo = fCodigo.input.value;
      if (!codigo.trim()) { vCodigo.error.textContent = "Escribe el código."; return; }
      enviar(vCodigo, function () {
        return rpc("verificar_codigo", { p_codigo: codigo }).then(function (r) {
          if (r.ok) {
            codigoValidado = codigo;
            etiquetaClave.textContent = r.etiqueta ? "Nombre de identificación: " + r.etiqueta : "";
            fCodigo.input.value = "";
            mostrar("registro");
          } else {
            vCodigo.error.textContent = mensaje(r);
            if (r.error === "codigo_invalido") fCodigo.input.select();
          }
        });
      });
    });

    /* Vista 2: datos de la cuenta */
    var fNombre = campo({
      id: "nombre", etiqueta: "Nombre de visualización:", ayuda: "Puede cambiarlo más adelante", max: 30,
      autocomplete: "nickname"
    });
    var fUsuario = campo({
      id: "usuario", etiqueta: "Nombre de usuario:", max: 20, autocomplete: "username",
      ayuda: "De 3 a 20 caracteres: letras, números, punto, guion o guion bajo."
    });
    var fClave = campo({
      id: "clave", etiqueta: "Contraseña:", oculto: true, queOcultar: "contraseña", max: 72,
      autocomplete: "new-password", ayuda: "Mínimo 8 caracteres."
    });
    var etiquetaClave = el("p", { class: "f-hint gate-etiqueta" });
    var medidorClave = el("div", { class: "cs-medidor", "aria-live": "polite" });
    fClave.grupo.appendChild(medidorClave);
    fClave.input.addEventListener("input", function () {
      if (window.Fuerza) window.Fuerza.pintar(medidorClave, window.Fuerza.evaluar(fClave.input.value));
    });

    // Foto de perfil (opcional)
    var avatarElegido = null;
    var avatarVista = el("span", { class: "avatar grande" });
    var avatarArchivo = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
    var avatarError = el("p", { class: "f-error", role: "alert" });
    var avatarQuitar = el("button", { type: "button", class: "gate-link" }, "Quitar");
    avatarQuitar.hidden = true;
    function pintarAvatar() {
      rellenarAvatar(avatarVista, { usuario: fUsuario.input.value.trim() || "?", avatar: avatarElegido }, true);
      avatarQuitar.hidden = !avatarElegido;
    }
    var avatarElegir = el("button", { type: "button", class: "btn secondary" }, "Elegir imagen");
    avatarElegir.addEventListener("click", function () { avatarArchivo.click(); });
    avatarQuitar.addEventListener("click", function () { avatarElegido = null; avatarArchivo.value = ""; pintarAvatar(); });
    avatarArchivo.addEventListener("change", function () {
      avatarError.textContent = "";
      var f = avatarArchivo.files && avatarArchivo.files[0];
      if (!f) return;
      abrirRecorte(f).then(function (d) { if (d) { avatarElegido = d; pintarAvatar(); } avatarArchivo.value = ""; },
        function (c) { avatarError.textContent = mensaje({ error: c }); });
    });
    fUsuario.input.addEventListener("input", pintarAvatar);
    pintarAvatar();
    var grupoAvatar = el("div", { class: "f-group avatar-grupo" },
      el("div", { class: "f-label" }, "Foto de perfil (opcional):"),
      el("div", { class: "avatar-fila" }, avatarVista, el("div", { class: "avatar-botones" }, avatarElegir, avatarQuitar)),
      el("p", { class: "f-hint" }, "Si no eliges una, se usa la primera letra de tu nombre de usuario. Puedes cambiarla después."),
      avatarArchivo, avatarError);

    var vRegistro = nuevaVista("registro", function (form, error, boton) {
      boton.textContent = "Crear cuenta";
      form.appendChild(el("h1", { class: "gate-prompt" }, "Crea tu cuenta"));
      form.appendChild(etiquetaClave);
      form.appendChild(fNombre.grupo);
      form.appendChild(fUsuario.grupo);
      form.appendChild(fClave.grupo);
      form.appendChild(grupoAvatar);
      form.appendChild(error);
      form.appendChild(boton);
      form.appendChild(enlace("← Volver", function () { mostrar("codigo"); }));
    });
    vRegistro.form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!codigoValidado) { mostrar("codigo"); return; }
      var datos = { nombre: fNombre.input.value, usuario: fUsuario.input.value, clave: fClave.input.value };
      var falla = validarRegistro(datos);
      if (falla) { vRegistro.error.textContent = mensaje({ error: falla }); return; }
      enviar(vRegistro, function () {
        return rpc("registrar", {
          p_codigo: codigoValidado, p_nombre: datos.nombre, p_usuario: datos.usuario, p_clave: datos.clave,
          p_avatar: avatarElegido
        }).then(function (r) {
          if (r.ok) {
            if (iniciarSesionLocal(r)) { location.reload(); return; }
            vRegistro.error.textContent = "La cuenta se creó, pero no se pudo guardar la sesión en este navegador. Inicia sesión.";
            return;
          }
          if (r.error === "codigo_invalido") {
            codigoValidado = "";
            mostrar("codigo", mensaje(r));
            return;
          }
          vRegistro.error.textContent = mensaje(r);
        });
      });
    });

    /* Vista 3: iniciar sesión */
    var lUsuario = campo({ id: "login-usuario", etiqueta: "Nombre de usuario:", max: 20, autocomplete: "username" });
    var lClave = campo({
      id: "login-clave", etiqueta: "Contraseña:", oculto: true, queOcultar: "contraseña", max: 72,
      autocomplete: "current-password"
    });
    var vLogin = nuevaVista("login", function (form, error, boton) {
      boton.textContent = "Iniciar sesión";
      form.appendChild(el("h1", { class: "gate-prompt" }, "Iniciar sesión"));
      form.appendChild(lUsuario.grupo);
      form.appendChild(lClave.grupo);
      form.appendChild(el("div", { class: "gate-recuperar" }, enlace("Recuperación de cuenta", function () {
        if (!window.Tarjeta) return;
        window.Tarjeta.formulario({
          titulo: "Recuperación de cuenta",
          descripcion: "¿No puedes entrar? Cuéntale a un administrador qué pasó. Revisará tu solicitud y se pondrá en contacto contigo por tu correo o teléfono (los dos son obligatorios).",
          campos: [
            { id: "rec-usuario", etiqueta: "Nombre de usuario (obligatorio):", tipo: "input", max: 20, valor: lUsuario.input.value.trim(), requerido: true },
            { id: "rec-correo", etiqueta: "Correo electrónico (obligatorio):", tipo: "email", max: 120, requerido: true },
            { id: "rec-tel", etiqueta: "Número de teléfono (obligatorio):", tipo: "tel", max: 24, requerido: true, placeholder: "+51 999 999 999" },
            { id: "rec-texto", etiqueta: "Mensaje:", tipo: "textarea", max: 600, placeholder: "Explica cómo podemos confirmar que la cuenta es tuya", requerido: true },
            { id: "rec-img", etiqueta: "Imágenes (opcional):", tipo: "imagenes", max: 3 }],
          boton: "Enviar solicitud",
          enviar: function (v) { return solicitarRecuperacion(v["rec-usuario"], v["rec-texto"], v["rec-correo"], v["rec-tel"], v["rec-img"]); },
          errorTexto: textoError,
          alOk: function () { toast({ icono: ICONOS.ok, tipo: "aviso", ms: 5000, texto: tr_("Solicitud enviada. Un administrador la revisará.") }); }
        });
      })));
      form.appendChild(error);
      form.appendChild(boton);
      form.appendChild(enlace("← Volver", function () { mostrar("codigo"); }));
    });
    vLogin.form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!lUsuario.input.value.trim() || !lClave.input.value) {
        vLogin.error.textContent = "Escribe tu usuario y tu contraseña.";
        return;
      }
      enviar(vLogin, function () {
        return rpc("entrar", { p_usuario: lUsuario.input.value, p_clave: lClave.input.value }).then(function (r) {
          if (r.ok) {
            if (iniciarSesionLocal(r)) { location.reload(); return; }
            vLogin.error.textContent = "No se pudo guardar la sesión en este navegador.";
            return;
          }
          vLogin.error.textContent = mensaje(r);
          if (r.error === "credenciales") lClave.input.select();
        });
      });
    });

    document.body.appendChild(gate);
    var aviso = "";
    try { aviso = sessionStorage.getItem("aviso") || ""; sessionStorage.removeItem("aviso"); } catch (e) { /* nada */ }
    mostrar("codigo", aviso);
  }

  function aplicarRestriccionesDeInvitado() {
    // Candado en los botones de la barra que requieren cuenta
    document.querySelectorAll('.side-btn[data-acceso="miembro"]').forEach(function (a) {
      a.classList.add("locked");
      // Bloqueado de verdad: sin enlace, no se puede pulsar ni enfocar
      a.removeAttribute("href");
      a.setAttribute("aria-disabled", "true");
      a.setAttribute("tabindex", "-1");
      a.addEventListener("click", function (e) { e.preventDefault(); });
      var texto = (a.getAttribute("aria-label") || "") + " (requiere cuenta)";
      a.setAttribute("aria-label", texto);
      a.setAttribute("data-tooltip", texto);
      var candado = el("span", { class: "lock", "aria-hidden": "true" });
      candado.innerHTML = ICONO_CANDADO;
      a.appendChild(candado);
    });

    // Sin cuenta tampoco hay subcategorías desplegables
    document.querySelectorAll(".side-flecha, .side-sub").forEach(function (n) { n.remove(); });

    // Aviso en lugar del contenido de las páginas restringidas
    if (document.body.getAttribute("data-acceso") === "miembro") {
      var pagina = document.querySelector(".page");
      var principal = pagina && pagina.querySelector("main");
      if (pagina && principal) {
        var aviso = el("div", { class: "locked-main" },
          el("section", { class: "card" },
            el("h2", {}, "Solo para usuarios registrados"),
            el("p", { class: "locked-text" },
              "Como invitado no puedes usar esta sección. Regístrate con un código de administrador o inicia sesión."),
            el("button", { type: "button", class: "btn", onclick: salirDeInvitado }, "Registrarse o iniciar sesión")));
        pagina.insertBefore(aviso, principal);
      }
    }
  }

  var ICONO_AJUSTES = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  var ICONO_SALIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>';

  // Sub-notificación: tarjeta pequeña arriba a la derecha que entra desde fuera de la página y se va sola
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  function toast(o) {
    var caja = document.getElementById("subnotif-caja");
    if (!caja) {
      caja = document.createElement("div"); caja.id = "subnotif-caja"; caja.className = "subnotif-caja";
      caja.setAttribute("role", "region"); caja.setAttribute("aria-label", "Notificaciones emergentes"); caja.setAttribute("aria-live", "polite");
      document.body.appendChild(caja);
    }
    while (caja.children.length >= 4) caja.firstChild.remove();
    var cuerpo = document.createElement("div"); cuerpo.className = "subnotif-cuerpo";
    var tit = document.createElement("div"); tit.className = "subnotif-tit";
    if (o.nombre) {
      var b = document.createElement("strong"); b.textContent = o.nombre; tit.appendChild(b);
      var irol = iconoRol(o); if (irol) tit.appendChild(irol);
      tit.appendChild(document.createTextNode(" "));
    }
    tit.appendChild(document.createTextNode(o.texto));
    cuerpo.appendChild(tit);
    var n = document.createElement(o.href ? "a" : "div"); n.className = "subnotif" + (o.tipo ? " " + o.tipo : "");
    if (o.href) n.href = o.href;
    var ic = document.createElement("span"); ic.className = "subnotif-ico"; ic.setAttribute("aria-hidden", "true");
    if (o.usuario || o.nombre) {
      var av = document.createElement("span");
      rellenarAvatar(av, { usuario: o.usuario || o.nombre, avatar: typeof o.avatar === "string" && RE_AVATAR.test(o.avatar) ? o.avatar : null }, false);
      ic.appendChild(av);
    } else if (o.icono) ic.innerHTML = o.icono;
    n.appendChild(ic); n.appendChild(cuerpo);
    var f = document.createElement("div"); f.className = "subnotif-fila"; f.appendChild(n);
    caja.appendChild(f);
    // Se va sola a los ~3 s (sale deslizándose hacia la derecha)
    var cerrado = false;
    function quitar() {
      if (cerrado) return; cerrado = true;
      f.classList.add("sale");
      setTimeout(function () { f.remove(); }, 380);
    }
    setTimeout(quitar, o.ms || 3000);
    return { cerrar: quitar };
  }

  // ---------- Notificaciones (botón de la barra, encima de la foto de perfil) ----------
  // Avisan de solicitudes de amistad / de mejor amigo (se aceptan o rechazan desde el panel) y de nuevos seguidores.
  // Se consultan cada 5 s con una «firma» ligera; si cambia, se baja la lista: el panel abierto se actualiza solo y
  // lo nuevo aparece como sub-notificación arriba a la derecha.
  var refrescarNotif = function () { /* hasta que se crea el botón */ };
  function iniciarNotificaciones(cuentaBtn) {
    var tr = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
    var btn = el("button", { type: "button", class: "side-btn notif-btn", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": "Notificaciones", "data-tooltip": "Notificaciones" });
    var ic = el("span", { class: "notif-ico", "aria-hidden": "true" });
    ic.innerHTML = ICONOS.campana;
    var badge = el("span", { class: "notif-badge", "aria-hidden": "true" });
    badge.hidden = true;
    ic.appendChild(badge);
    btn.appendChild(ic);
    btn.appendChild(el("span", { class: "label" }, "Notificaciones"));
    cuentaBtn.parentNode.insertBefore(btn, cuentaBtn);

    var total = 0, firma = null, panel = null, lista = null, vistos = null, cargando = false;
    var clave = function (it) { return it.tipo + ":" + it.id + ":" + it.creado; };
    function ponerTotal(n) {
      total = Math.max(0, n);
      badge.textContent = total > 9 ? "9+" : String(total);
      badge.hidden = total === 0;
      var t = tr("Notificaciones") + (total ? " (" + total + ")" : "");
      btn.setAttribute("aria-label", t); btn.setAttribute("data-tooltip", t);
    }
    function textoDe(it) {
      return it.tipo === "mejor" ? "quiere ser tu mejor amigo" : it.tipo === "seguidor" ? "empezó a seguirte" : "te envió una solicitud de amistad";
    }
    // Baja la lista: pinta el panel si está abierto y muestra como sub-notificación lo que no se había visto
    function sincronizar() {
      if (cargando) return Promise.resolve();
      cargando = true;
      return notificaciones().then(function (r) {
        cargando = false;
        if (!r.ok) return;
        var primera = vistos === null;
        if (primera) vistos = {};
        var nuevas = r.items.filter(function (it) { return !vistos[clave(it)]; });
        r.items.forEach(function (it) { vistos[clave(it)] = true; });
        firma = r.firma; ponerTotal(r.total);
        if (!primera) {
          nuevas.slice(0, 3).forEach(function (it) {
            if (it.tipo === "dispositivo") { toast({ icono: ICONOS.dispositivo, tipo: "aviso", ms: 5000, texto: tr("Nuevo inicio de sesión") + ": " + descDispositivo(it.descripcion), href: "configuracion.html#cuenta" }); return; }
            toast({ nombre: it.nombre, admin: it.admin, fundador: it.fundador, roles: it.roles, usuario: it.usuario, avatar: it.avatar, texto: tr(textoDe(it)), href: "perfil.html?id=" + encodeURIComponent(it.id), tipo: it.tipo });
          });
          try { window.dispatchEvent(new Event("notif-cambio")); } catch (e) { /* nada */ }
        }
        if (panel) pintarLista(r.items);
      }, function () { cargando = false; });
    }
    function contar() {
      if (document.hidden) return;
      notificacionesCantidad().then(function (r) {
        if (!r.ok) return;
        if (vistos === null || r.firma !== firma) sincronizar(); else ponerTotal(r.total);
      });
    }
    refrescarNotif = contar;
    contar();
    setInterval(contar, 5000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) contar(); });

    function cerrar(devolverFoco) {
      if (!panel) return;
      panel.remove(); panel = null; lista = null;
      btn.setAttribute("aria-expanded", "false"); btn.classList.remove("abierto");
      document.removeEventListener("pointerdown", fuera, true);
      document.removeEventListener("keydown", teclas, true);
      if (devolverFoco) btn.focus();
    }
    function fuera(e) { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) cerrar(false); }
    function teclas(e) { if (e.key === "Escape") { e.preventDefault(); cerrar(true); } }
    function vacio(texto) { lista.textContent = ""; lista.appendChild(el("p", { class: "notif-vacio" }, texto)); }
    // Aviso de inicio de sesión en un dispositivo que la cuenta no había usado
    function filaDispositivo(it) {
      var av = el("span", { class: "notif-av notif-disp", "aria-hidden": "true" });
      av.innerHTML = ICONOS.dispositivo;
      var txt = el("div", { class: "notif-linea" }, el("strong", {}, tr("Nuevo inicio de sesión")), document.createTextNode(": " + descDispositivo(it.descripcion) + (it.pais ? " (" + it.pais + ")" : "")));
      var ayuda = el("p", { class: "notif-ayuda" }, tr("Si no fuiste tú, cambia tu contraseña y cierra las demás sesiones."));
      var botones = el("div", { class: "notif-botones" });
      var f = el("div", { class: "notif-fila", "data-clave": clave(it) }, av, el("div", { class: "notif-cuerpo" }, txt, ayuda, botones));
      var ok = el("button", { type: "button", class: "btn notif-acepta" }, tr("Fui yo"));
      var no = el("button", { type: "button", class: "btn secondary notif-rechaza" }, tr("No fui yo"));
      botones.appendChild(ok); botones.appendChild(no);
      function listo() {
        f.classList.add("sale");
        setTimeout(function () { f.remove(); if (lista && !lista.querySelector(".notif-fila")) vacio(tr("No tienes notificaciones.")); }, 260);
        ponerTotal(total - 1); contar();
      }
      ok.addEventListener("click", function () { ok.disabled = no.disabled = true; descartarNotificacion(it.id).then(listo); });
      no.addEventListener("click", function () { ok.disabled = no.disabled = true; descartarNotificacion(it.id).then(function () { location.href = "configuracion.html#cuenta"; }); });
      return f;
    }
    function fila(it) {
      if (it.tipo === "dispositivo") return filaDispositivo(it);
      var tipo = it.tipo;
      var av = el("a", { class: "notif-av", href: "perfil.html?id=" + encodeURIComponent(it.id), "aria-hidden": "true", tabindex: "-1" });
      var a = el("span", {});
      rellenarAvatar(a, { usuario: it.usuario || it.nombre, avatar: typeof it.avatar === "string" && RE_AVATAR.test(it.avatar) ? it.avatar : null }, false);
      av.appendChild(a);
      var nombre = el("a", { class: "notif-nombre", href: "perfil.html?id=" + encodeURIComponent(it.id) }, String(it.nombre));
      var insig = iconoRol(it) || document.createTextNode("");
      var txt = el("span", { class: "notif-txt" }, textoDe(it));
      var botones = el("div", { class: "notif-botones" });
      var msg = el("p", { class: "f-error notif-msg", role: "alert" });
      var f = el("div", { class: "notif-fila", "data-clave": clave(it) }, av,
        el("div", { class: "notif-cuerpo" }, el("div", { class: "notif-linea" }, nombre, insig, document.createTextNode(" "), txt), botones, msg));
      var ok = el("button", { type: "button", class: "btn notif-acepta" }, tipo === "mejor" ? "Aceptar mejor amigo" : tipo === "seguidor" ? "Ver perfil" : "Aceptar amigo");
      var no = el("button", { type: "button", class: "btn secondary notif-rechaza" }, tipo === "seguidor" ? "Descartar" : "Rechazar");
      botones.appendChild(ok); botones.appendChild(no);
      function listo() {
        f.classList.add("sale");
        setTimeout(function () { f.remove(); if (lista && !lista.querySelector(".notif-fila")) vacio(tr("No tienes notificaciones.")); }, 260);
        ponerTotal(total - 1); contar();
      }
      function resolver(tarea) {
        ok.disabled = no.disabled = true; msg.textContent = "";
        tarea().then(function (r) {
          if (!r.ok) { ok.disabled = no.disabled = false; msg.textContent = tr("No se pudo actualizar la amistad."); return; }
          listo();
        });
      }
      if (tipo === "seguidor") {
        ok.addEventListener("click", function () { descartarNotificacion(it.id).then(function () { location.href = "perfil.html?id=" + encodeURIComponent(it.id); }); });
        no.addEventListener("click", function () { resolver(function () { return descartarNotificacion(it.id); }); });
      } else {
        ok.addEventListener("click", function () { resolver(function () { return amistad(it.id, tipo === "mejor" ? "aceptar_mejor" : "aceptar"); }); });
        no.addEventListener("click", function () { resolver(function () { return amistad(it.id, tipo === "mejor" ? "rechazar_mejor" : "rechazar"); }); });
      }
      return f;
    }
    // Pinta la lista sin tocar las filas que ya están (así no se pierde lo que el usuario esté haciendo)
    function pintarLista(items) {
      if (!lista) return;
      if (!items.length) { vacio(tr("No tienes notificaciones.")); return; }
      var existentes = {};
      Array.prototype.forEach.call(lista.querySelectorAll(".notif-fila"), function (f) { existentes[f.getAttribute("data-clave")] = f; });
      var claves = {};
      items.forEach(function (it) { claves[clave(it)] = true; });
      var hay = false;
      if (!lista.querySelector(".notif-fila")) lista.textContent = "";
      Object.keys(existentes).forEach(function (k) { if (!claves[k]) existentes[k].remove(); });
      items.forEach(function (it, i) {
        var f = existentes[clave(it)];
        if (!f || !f.parentNode) { f = fila(it); f.classList.add("entra"); }
        var ref = lista.children[i];
        if (ref !== f) lista.insertBefore(f, ref || null);
        hay = true;
      });
      if (!hay) vacio(tr("No tienes notificaciones."));
    }
    function abrir() {
      document.dispatchEvent(new CustomEvent("barra-menu", { detail: "notif" }));
      lista = el("div", { class: "notif-lista" });
      panel = el("div", { class: "cuenta-menu notif-menu", role: "dialog", "aria-label": "Notificaciones" },
        el("div", { class: "notif-tit" }, "Notificaciones"), lista);
      vacio(tr("Cargando…"));
      document.body.appendChild(panel);
      var r = btn.getBoundingClientRect();
      panel.style.left = Math.round(r.right + 14) + "px";
      panel.style.bottom = Math.max(8, Math.round(window.innerHeight - r.bottom)) + "px";
      btn.setAttribute("aria-expanded", "true"); btn.classList.add("abierto");
      document.addEventListener("pointerdown", fuera, true);
      document.addEventListener("keydown", teclas, true);
      var mio = panel;
      notificaciones().then(function (r) {
        if (panel !== mio) return;
        if (!r.ok) { vacio(tr("No se pudieron cargar las notificaciones.")); return; }
        r.items.forEach(function (it) { if (vistos) vistos[clave(it)] = true; });
        firma = r.firma; ponerTotal(r.total);
        pintarLista(r.items);
      });
    }
    btn.addEventListener("click", function () { if (panel) cerrar(false); else abrir(); });
    document.addEventListener("barra-menu", function (e) { if (e.detail !== "notif") cerrar(false); });
    window.addEventListener("resize", function () { cerrar(false); });
  }

  // En la barra, el botón de "Configuración" pasa a ser la foto del usuario;
  // al pulsarla se abre un menú con las secciones de la cuenta.
  function convertirBotonDeCuenta() {
    var btn = document.querySelector('.side-btn.bottom[href="configuracion.html"]');
    var u = usuarioActual();
    if (!btn || !u) return;
    var yaEstaEnConfig = btn.getAttribute("aria-current") === "page";
    var icono = btn.querySelector("svg");
    var avatar = el("span", {});
    rellenarAvatar(avatar, u, false);
    avatar.setAttribute("data-user-avatar", "");
    avatar.classList.add("avatar-barra");
    if (icono) btn.replaceChild(avatar, icono); else btn.insertBefore(avatar, btn.firstChild);
    var etiqueta = btn.querySelector(".label");
    btn.setAttribute("role", "button");
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    var poner = function () {
      var t = u.nombre + " · cuenta";
      btn.setAttribute("aria-label", t); btn.setAttribute("data-tooltip", t);
      if (etiqueta) etiqueta.textContent = usuarioActual().nombre;
    };
    poner();

    var menu = null;
    function cerrar(devolverFoco) {
      if (!menu) return;
      menu.remove(); menu = null;
      btn.setAttribute("aria-expanded", "false");
      btn.classList.remove("abierto");
      document.removeEventListener("pointerdown", fuera, true);
      document.removeEventListener("keydown", teclas, true);
      if (devolverFoco) btn.focus();
    }
    function fuera(e) { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) cerrar(false); }
    function teclas(e) {
      if (!menu) return;
      if (e.key === "Escape") { e.preventDefault(); cerrar(true); return; }
      var items = Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]'));
      var i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === "Tab") cerrar(false);
    }
    function abrir() {
      document.dispatchEvent(new CustomEvent("barra-menu", { detail: "cuenta" }));
      var actual = usuarioActual() || u;
      // Al pulsar la foto y el nombre se va a la página de la cuenta (perfil)
      var cab = el("a", { class: "cuenta-cab", role: "menuitem", href: "perfil.html", "aria-label": "Ir a mi perfil" }, (function () { var a = el("span", {}); rellenarAvatar(a, actual, true); return a; })(),
        el("div", { class: "cuenta-datos" }, el("strong", {}, actual.nombre), el("span", {}, "@" + actual.usuario)));
      // Estado de la cuenta
      var ESTADOS = [["en_linea", "En línea"], ["no_molestar", "No molestar"], ["desconectado", "Desconectado"]];
      var botonesEstado = {};
      var grupoEstado = el("div", { class: "cuenta-estado", role: "group", "aria-label": "Estado de tu cuenta" });
      function marcarEstado(e) { Object.keys(botonesEstado).forEach(function (k) { var on = k === e; botonesEstado[k].classList.toggle("sel", on); botonesEstado[k].setAttribute("aria-checked", String(on)); }); }
      ESTADOS.forEach(function (par) {
        var b = el("button", { type: "button", class: "cuenta-est e-" + par[0], role: "menuitemradio", "aria-checked": "false" },
          el("span", { class: "est-punto", "aria-hidden": "true" }), par[1]);
        b.addEventListener("click", function () {
          marcarEstado(par[0]);
          guardarEstado(par[0]).then(function (r) { if (!r.ok) miVisibilidad().then(function (v) { if (v.ok) marcarEstado(v.estado); }); });
        });
        botonesEstado[par[0]] = b; grupoEstado.appendChild(b);
      });
      miVisibilidad().then(function (v) { if (v.ok && menu) marcarEstado(v.estado); });
      function item(texto, icono, accion, href) {
        var n = href ? el("a", { class: "cuenta-item", role: "menuitem", href: href }) : el("button", { type: "button", class: "cuenta-item", role: "menuitem" });
        var i = el("span", { class: "cuenta-icono", "aria-hidden": "true" });
        i.innerHTML = icono;
        n.appendChild(i); n.appendChild(document.createTextNode(texto));
        if (accion) n.addEventListener("click", accion);
        return n;
      }
      menu = el("div", { class: "cuenta-menu", role: "menu", "aria-label": "Cuenta" }, cab,
        el("div", { class: "cuenta-est-titulo" }, "Estado"), grupoEstado,
        el("div", { class: "side-divider", role: "separator" }),
        item("Configuración", ICONO_AJUSTES, null, "configuracion.html"),
        el("div", { class: "side-divider", role: "separator" }),
        item("Cerrar sesión", ICONO_SALIR, function () { cerrar(false); cerrarSesion(); }));
      document.body.appendChild(menu);
      var r = btn.getBoundingClientRect();
      menu.style.left = Math.round(r.right + 14) + "px";
      menu.style.bottom = Math.max(8, Math.round(window.innerHeight - r.bottom)) + "px";
      btn.setAttribute("aria-expanded", "true");
      btn.classList.add("abierto");
      document.addEventListener("pointerdown", fuera, true);
      document.addEventListener("keydown", teclas, true);
      menu.querySelector('[role="menuitem"]').focus();
    }
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      if (menu) cerrar(false); else abrir();
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowUp" && !menu) { e.preventDefault(); abrir(); }
    });
    window.addEventListener("resize", function () { cerrar(false); });
    document.addEventListener("barra-menu", function (e) { if (e.detail !== "cuenta") cerrar(false); });
    if (yaEstaEnConfig) btn.classList.add("actual");
    iniciarNotificaciones(btn);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var st = estado();
    actualizarNombres();
    if (!st) construirGate();
    else if (st === "invitado") { aplicarRestriccionesDeInvitado(); cargarMensajes(); }
    else {
      convertirBotonDeCuenta();
      actualizarEnlacePanel();
      cargarMensajes();
      validarSesionEnSegundoPlano();
      // Si un administrador borra la cuenta, la sesión se cierra sola en pocos segundos
      setInterval(function () { if (!document.hidden) validarSesionEnSegundoPlano(); }, 20000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) validarSesionEnSegundoPlano(); });
    }
  });
})();
