// Comunicación: mensajes privados (solo texto) entre cuentas. Los invitados no tienen acceso (la página queda bloqueada por auth.js).
// Se consulta al servidor cada pocos segundos (sondeo). Todo el texto se pinta con textContent.
(function () {
  "use strict";
  var A = window.Auth, raiz = document.getElementById("chat");
  if (!A || !raiz || !A.chatConversaciones) return;
  var tr = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  var SVG = "http://www.w3.org/2000/svg";
  function svg(d) { var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); d.split("|").forEach(function (x) { var p = document.createElementNS(SVG, "path"); p.setAttribute("d", x); s.appendChild(p); }); return s; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  var RE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var P_LISTA = 3000, P_CHAT = 2000, P_AMIGOS = 20000;

  var lUl = $("chat-convs"), lVacio = $("chat-vacio"), resUl = $("chat-res"), q = $("chat-q"),
      ph = $("chat-ph"), abierto = $("chat-abierto"), msgsEl = $("chat-msgs"), form = $("chat-form"), txt = $("chat-texto"),
      btnEnviar = $("chat-enviar"), errEl = $("chat-error"), noPuede = $("chat-nopuede"), modAviso = $("chat-mod-aviso"),
      tabs = $("chat-tabs"), aUl = $("chat-amigos"), aTit = $("chat-amigos-tit"), cTit = $("chat-convs-tit");

  var yo = null;                 // mi id (se deduce de los mensajes)
  var modo = "mis";              // "mis" | "mod"
  var esMod = false;
  var convs = [], huellaLista = "", amigos = [], huellaAmigos = "", amigosAbierto = true, tAmigos = 0;
  var activa = null;             // { id|null, otro:{id,nombre,usuario,av}, puede, mod, a, b }
  var msgs = [], visto = 0, huellaChat = "";
  var avCache = {};              // id -> { av, avatar }
  var pidiendo = {};
  var tLista = null, tChat = null, cargandoLista = false, cargandoChat = false, enviando = false, buscaSeq = 0, buscaT = null;

  // ---------- Avatares (la lista trae solo una huella; la foto se pide aparte y se guarda) ----------
  function pintarAvatar(nodo, u) {
    var c = avCache[u.id];
    var foto = c && c.avatar && RE_AVATAR.test(c.avatar) && (!u.av || c.av === u.av) ? c.avatar : null;
    A.rellenarAvatar(nodo, { id: u.id, usuario: u.usuario || u.nombre, avatar: foto }, false);
    nodo.setAttribute("aria-hidden", "true");
  }
  function pedirAvatares(lista, alLlegar) {
    var ids = [];
    lista.forEach(function (u) {
      if (!u || !u.av || !RE_ID.test(u.id) || pidiendo[u.id]) return;
      if (avCache[u.id] && avCache[u.id].av === u.av) return;
      if (ids.indexOf(u.id) < 0) ids.push(u.id);
    });
    if (!ids.length) return;
    ids = ids.slice(0, 30); ids.forEach(function (i) { pidiendo[i] = true; });
    A.chatAvatares(ids).then(function (r) {
      ids.forEach(function (i) { delete pidiendo[i]; });
      if (!r || !r.ok) return;
      (r.avatares || []).forEach(function (a) { if (a && RE_ID.test(a.id)) avCache[a.id] = { av: a.av, avatar: a.avatar }; });
      if (alLlegar) alLlegar();
    }, function () { ids.forEach(function (i) { delete pidiendo[i]; }); });
  }

  // ---------- Fechas ----------
  function horaCorta(iso) { var d = new Date(iso); return isNaN(d) ? "" : pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function claveDia(d) { return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); }
  function etiquetaDia(iso) {
    var d = new Date(iso), h = new Date(), ay = new Date(Date.now() - 864e5);
    if (isNaN(d)) return "";
    if (claveDia(d) === claveDia(h)) return tr("Hoy");
    if (claveDia(d) === claveDia(ay)) return tr("Ayer");
    return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear();
  }
  function horaLista(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return claveDia(d) === claveDia(new Date()) ? horaCorta(iso) : pad(d.getDate()) + "/" + pad(d.getMonth() + 1);
  }

  // ---------- Menú del clic derecho y eliminar conversación ----------
  var menu = null;
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }
  function confirmarEliminar(c) {
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", tr("Se eliminará solo para ti: la otra persona conservará la conversación y volverá a aparecerte si te escribe.") + " «" + c.otro.nombre + "»"));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", tr("Cancelar")); no.type = "button";
    var si = el("button", "btn danger", tr("Eliminar")); si.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, si); cont.append(err, fila);
    var tj = window.Tarjeta.abrir("¿Eliminar esta conversación?", cont, no);
    no.addEventListener("click", tj.cerrar);
    si.addEventListener("click", function () {
      si.disabled = true;
      A.chatOcultar(c.id).then(function (r) {
        if (!r || !r.ok) { si.disabled = false; err.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo borrar."); return; }
        tj.cerrar();
        if (activa && activa.id === c.id) cerrarChat();
        convs = convs.filter(function (x) { return x.id !== c.id; }); huellaLista = ""; pintarLista(); cargarLista();
        window.dispatchEvent(new Event("chat-leido"));
      }, function () { si.disabled = false; err.textContent = tr("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }
  function abrirMenu(ev, c) {
    cerrarMenu();
    var m = el("div", "tz-menu"); m.setAttribute("role", "menu");
    var b = el("button", "tz-menu-op peligro"); b.type = "button"; b.setAttribute("role", "menuitem");
    b.appendChild(svg("M4 7h16|M9 7V4h6v3|M6.5 7l1 13h9l1-13|M10 11v6M14 11v6")); b.appendChild(el("span", "", tr("Eliminar conversación")));
    b.addEventListener("click", function () { cerrarMenu(); confirmarEliminar(c); });
    m.appendChild(b); document.body.appendChild(m); menu = m;
    var x = ev.clientX || 20, y = ev.clientY || 20;
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    b.focus();
  }
  document.addEventListener("pointerdown", function (e) { if (menu && !menu.contains(e.target)) cerrarMenu(); }, true);
  window.addEventListener("scroll", cerrarMenu, true); window.addEventListener("resize", cerrarMenu); window.addEventListener("blur", cerrarMenu);
  document.addEventListener("keydown", function (e) { if (menu && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrarMenu(); } }, true);

  // ---------- Amigos y mejores amigos, de frente ----------
  function pintarAmigos() {
    var ver = modo === "mis" && amigos.length > 0;
    aTit.hidden = !ver; cTit.hidden = !ver; aUl.hidden = !ver || !amigosAbierto;
    aUl.textContent = "";
    if (!ver) return;
    aTit.firstChild.textContent = tr("Amigos") + " (" + amigos.length + ")";
    amigos.forEach(function (u) {
      var li = el("li"), b = el("button", "chat-item"); b.type = "button";
      if (activa && activa.otro && activa.otro.id === u.id) b.setAttribute("aria-current", "true");
      var av = el("span"); b.appendChild(av); pintarAvatar(av, u);
      var d = el("span", "chat-item-datos"), fila = el("span", "chat-item-fila");
      fila.appendChild(el("span", "chat-item-nombre", u.nombre));
      d.appendChild(fila);
      d.appendChild(el("span", "chat-item-texto", u.puede ? "@" + u.usuario : tr("No recibe mensajes tuyos")));
      b.appendChild(d);
      if (u.mejor) { var st = svg("M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z"); st.setAttribute("class", "chat-estrella"); st.setAttribute("aria-label", tr("Mejor amigo")); b.appendChild(st); }
      if (!u.puede) b.disabled = true;
      b.addEventListener("click", function () { abrirCon(u); });
      li.appendChild(b); aUl.appendChild(li);
    });
  }
  function cargarAmigos() {
    if (A.chatAmigos == null || modo !== "mis") return;
    A.chatAmigos().then(function (r) {
      if (!r || !r.ok) return;
      var h = JSON.stringify(r.amigos);
      if (h === huellaAmigos) return;
      huellaAmigos = h; amigos = r.amigos || []; pintarAmigos();
      pedirAvatares(amigos, pintarAmigos);
    });
  }
  aTit.addEventListener("click", function () { amigosAbierto = !amigosAbierto; aTit.setAttribute("aria-expanded", String(amigosAbierto)); pintarAmigos(); });

  // ---------- Lista de conversaciones ----------
  function itemConv(c) {
    var li = el("li");
    var b = el("button", "chat-item"); b.type = "button";
    if (c.no_leidos > 0) b.classList.add("sin-leer");
    if (activa && activa.id && activa.id === c.id) b.setAttribute("aria-current", "true");
    var av = el("span"); b.appendChild(av);
    var datos = el("span", "chat-item-datos"), fila = el("span", "chat-item-fila");
    var nombre, sub;
    if (c.a) {   // moderación: A ↔ B
      nombre = c.a.nombre + " ↔ " + c.b.nombre;
      pintarAvatar(av, { id: c.a.id, usuario: c.a.usuario });
    } else {
      nombre = c.otro.nombre;
      pintarAvatar(av, c.otro);
    }
    fila.appendChild(el("span", "chat-item-nombre", nombre));
    fila.appendChild(el("span", "chat-item-hora", horaLista(c.en)));
    datos.appendChild(fila);
    sub = (c.de_mi ? tr("Tú") + ": " : "") + (c.texto || "");
    datos.appendChild(el("span", "chat-item-texto", sub));
    b.appendChild(datos);
    if (c.no_leidos > 0) b.appendChild(el("span", "chat-item-num", c.no_leidos > 99 ? "99+" : String(c.no_leidos)));
    b.addEventListener("click", function () { abrir(c); });
    li.appendChild(b);
    if (modo === "mis") {
      // Eliminar la conversación: clic derecho o el botón de los tres puntos (también con teclado y en el móvil)
      var mas = el("button", "chat-item-mas"); mas.type = "button"; mas.setAttribute("aria-label", tr("Opciones de la conversación"));
      var pts = document.createElementNS(SVG, "svg"); pts.setAttribute("viewBox", "0 0 24 24"); pts.setAttribute("aria-hidden", "true");
      [6, 12, 18].forEach(function (y) { var ci = document.createElementNS(SVG, "circle"); ci.setAttribute("cx", "12"); ci.setAttribute("cy", String(y)); ci.setAttribute("r", "1.8"); pts.appendChild(ci); });
      mas.appendChild(pts);
      mas.addEventListener("click", function (e) { e.stopPropagation(); var r = mas.getBoundingClientRect(); abrirMenu({ clientX: r.left, clientY: r.bottom + 4 }, c); });
      li.appendChild(mas);
      li.addEventListener("contextmenu", function (e) { e.preventDefault(); abrirMenu(e, c); });
    }
    return li;
  }
  function pintarLista() {
    lUl.textContent = "";
    convs.forEach(function (c) { lUl.appendChild(itemConv(c)); });
    lVacio.hidden = convs.length > 0;
    lVacio.textContent = modo === "mod" ? tr("No hay conversaciones.") : tr("Todavía no tienes conversaciones. Busca a alguien arriba para escribirle.");
  }
  function cargarLista() {
    if (cargandoLista) return Promise.resolve();
    cargandoLista = true;
    var f = modo === "mod" ? A.chatModConversaciones : A.chatConversaciones;
    return f().then(function (r) {
      cargandoLista = false;
      if (!r || !r.ok) { if (r && r.error === "sesion") return; return; }
      if (modo === "mis" && r.mod != null) mostrarTabs(!!r.mod);
      var h = JSON.stringify(r.conversaciones);
      if (h !== huellaLista) {
        huellaLista = h; convs = r.conversaciones || [];
        pintarLista(); pintarAmigos();
        var todos = [];
        convs.forEach(function (c) { if (c.otro) todos.push(c.otro); });
        pedirAvatares(todos, function () { pintarLista(); if (activa) pintarCabecera(); });
      }
    }, function () { cargandoLista = false; });
  }
  function mostrarTabs(v) { esMod = v; tabs.hidden = !v; }

  // ---------- Búsqueda ----------
  function pintarResultados(lista) {
    resUl.textContent = "";
    if (!lista) { resUl.hidden = true; return; }
    resUl.hidden = false;
    if (!lista.length) { var li0 = el("li"); li0.appendChild(el("p", "nota chat-vacio", tr("No se encontró a nadie."))); resUl.appendChild(li0); return; }
    lista.forEach(function (u) {
      var li = el("li"), b = el("button", "chat-item"); b.type = "button";
      var av = el("span"); b.appendChild(av); pintarAvatar(av, u);
      var d = el("span", "chat-item-datos");
      d.appendChild(el("span", "chat-item-nombre", u.nombre));
      d.appendChild(el("span", "chat-item-texto", u.puede ? "@" + u.usuario : tr("No recibe mensajes tuyos")));
      b.appendChild(d);
      if (!u.puede) b.disabled = true;
      b.addEventListener("click", function () { abrirCon(u); q.value = ""; pintarResultados(null); });
      li.appendChild(b); resUl.appendChild(li);
    });
    pedirAvatares(lista, function () { if (!resUl.hidden && q.value.trim().length >= 2) buscar(); });
  }
  function buscar() {
    var texto = q.value.trim(), n = ++buscaSeq;
    if (texto.length < 2) { pintarResultados(null); return; }
    A.chatBuscar(texto).then(function (r) { if (n === buscaSeq && r && r.ok) pintarResultados(r.usuarios || []); });
  }
  q.addEventListener("input", function () { clearTimeout(buscaT); buscaT = setTimeout(buscar, 250); });
  q.addEventListener("keydown", function (e) { if (e.key === "Escape") { q.value = ""; pintarResultados(null); } });

  // ---------- Conversación abierta ----------
  function abrirCon(u) {   // desde la búsqueda o ?con=: si ya hay conversación se abre; si no, queda lista para el primer mensaje
    var ya = convs.filter(function (c) { return c.otro && c.otro.id === u.id; })[0];
    if (ya) { abrir(ya); return; }
    cambiarModo("mis", true);
    activa = { id: null, otro: { id: u.id, nombre: u.nombre, usuario: u.usuario, av: u.av || null }, puede: true, mod: false };
    msgs = []; visto = 0; huellaChat = "";
    mostrarChat();
    pintarMsgs(true);
    txt.focus();
  }
  function abrir(c) {
    if (modo === "mod") {
      activa = { id: c.id, mod: true, a: c.a, b: c.b, otro: c.a, puede: false };
    } else {
      activa = { id: c.id, otro: c.otro, puede: c.puede !== false, mod: false };
    }
    msgs = []; visto = 0; huellaChat = "";
    mostrarChat();
    pintarLista(); pintarAmigos();
    msgsEl.textContent = "";
    refrescarChat(true);
    if (window.matchMedia && !window.matchMedia("(max-width: 760px)").matches && !activa.mod) txt.focus();
  }
  function mostrarChat() {
    ph.hidden = true; abierto.hidden = false; raiz.classList.add("abierto");
    errEl.textContent = "";
    modAviso.hidden = !activa.mod;
    form.hidden = !!activa.mod;
    noPuede.hidden = !!activa.mod || activa.puede !== false;
    pintarCabecera();
    clearInterval(tChat); tChat = setInterval(function () { if (!document.hidden) refrescarChat(false); }, P_CHAT);
  }
  function cerrarChat() {
    activa = null; msgs = [];
    clearInterval(tChat); tChat = null;
    abierto.hidden = true; ph.hidden = false; raiz.classList.remove("abierto");
    pintarLista();
  }
  function pintarCabecera() {
    if (!activa) return;
    var av = $("chat-cab-av"), nombre = $("chat-cab-nombre"), sub = $("chat-cab-sub");
    if (activa.mod) {
      av.className = ""; av.textContent = ""; av.hidden = true;
      nombre.textContent = activa.a.nombre + " ↔ " + activa.b.nombre; nombre.removeAttribute("href");
      sub.textContent = "@" + activa.a.usuario + " · @" + activa.b.usuario;
      return;
    }
    av.hidden = false;
    pintarAvatar(av, activa.otro);
    nombre.textContent = activa.otro.nombre;
    if (RE_ID.test(activa.otro.id)) nombre.href = "perfil.html?id=" + encodeURIComponent(activa.otro.id);
    sub.textContent = "@" + activa.otro.usuario;
  }
  function refrescarChat(primera) {
    if (!activa || !activa.id || cargandoChat) return Promise.resolve();
    cargandoChat = true;
    var id = activa.id, mod = activa.mod;
    var desde = primera || mod ? 0 : (msgs.length ? msgs[msgs.length - 1].id : 0);
    var p = mod ? A.chatModMensajes(id) : A.chatMensajes(id, desde);
    return p.then(function (r) {
      cargandoChat = false;
      if (!activa || activa.id !== id) return;
      if (!r || !r.ok) { if (r && r.error === "no_existe") cerrarChat(); return; }
      var cambio = false;
      if (mod) {
        var h = JSON.stringify(r.mensajes);
        if (h !== huellaChat) { huellaChat = h; msgs = r.mensajes || []; cambio = true; }
      } else {
        if (!yo && r.mensajes && r.otro) {
          var m0 = (r.mensajes || []).filter(function (m) { return m.de !== r.otro.id; })[0];
          if (m0) yo = m0.de;
        }
        var vivos = {}; (r.vivos || []).forEach(function (i) { vivos[i] = true; });
        var antes = msgs.length;
        // Lo que ya no está entre los últimos mensajes del servidor se borró (el autor o la moderación): se quita sin recargar
        var piso = r.completo ? -Infinity : (r.vivos && r.vivos.length ? r.vivos[0] : -Infinity);
        msgs = msgs.filter(function (m) { return vivos[m.id] || m.pendiente || m.id < piso; });
        if (msgs.length !== antes) cambio = true;
        (r.mensajes || []).forEach(function (m) { if (!msgs.some(function (x) { return x.id === m.id; })) { msgs.push(m); cambio = true; } });
        msgs.sort(function (a, b) { return a.id - b.id; });
        var v = Number(r.visto) || 0; if (v !== visto) { visto = v; cambio = true; }
        if (r.puede !== activa.puede) { activa.puede = r.puede; noPuede.hidden = r.puede !== false; cambio = true; }
        if (r.otro) { activa.otro = r.otro; pedirAvatares([r.otro], pintarCabecera); }
        if (r.mensajes && r.mensajes.length) window.dispatchEvent(new Event("chat-leido"));
      }
      if (cambio || primera) pintarMsgs(primera);
    }, function () { cargandoChat = false; });
  }

  // ---------- Mensajes ----------
  function pintarMsgs(abajo) {
    var cerca = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80;
    msgsEl.textContent = "";
    var dia = "", ultimoMio = 0;
    msgs.forEach(function (m) { if (esMio(m)) ultimoMio = m.id; });
    if (!msgs.length) msgsEl.appendChild(el("p", "nota chat-vacio", tr(activa && activa.mod ? "No hay mensajes." : "Aún no hay mensajes. Escribe el primero.")));
    msgs.forEach(function (m) {
      var d = new Date(m.creado), k = isNaN(d) ? "" : claveDia(d);
      if (k !== dia) { dia = k; msgsEl.appendChild(el("div", "chat-dia", etiquetaDia(m.creado))); }
      var mio = esMio(m);
      var fila = el("div", "chat-m" + (mio ? " mio" : ""));
      fila.appendChild(el("div", "chat-burbuja", m.texto));
      var pie = el("div", "chat-m-pie");
      if (activa && activa.mod) pie.appendChild(el("span", "chat-m-autor", m.de === activa.a.id ? activa.a.nombre : activa.b.nombre));
      pie.appendChild(el("span", "", horaCorta(m.creado)));
      if (mio && m.id === ultimoMio && !m.pendiente && m.id <= visto) pie.appendChild(el("span", "", tr("Visto")));
      if (!m.pendiente && (mio || (activa && activa.mod))) pie.appendChild(botonBorrar(m));
      fila.appendChild(pie);
      msgsEl.appendChild(fila);
    });
    if (abajo || cerca) msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function esMio(m) { return activa && !activa.mod && activa.otro && m.de !== activa.otro.id; }
  function botonBorrar(m) {
    var b = el("button", "chat-m-borrar", tr("Borrar")); b.type = "button";
    var t = null;
    b.addEventListener("click", function () {
      if (!b.classList.contains("confirma")) {
        b.classList.add("confirma"); b.textContent = tr("Pulsa otra vez para eliminar");
        t = setTimeout(function () { b.classList.remove("confirma"); b.textContent = tr("Borrar"); }, 3000);
        return;
      }
      clearTimeout(t); b.disabled = true;
      A.chatBorrar(m.id).then(function (r) {
        if (r && r.ok) { msgs = msgs.filter(function (x) { return x.id !== m.id; }); huellaChat = ""; pintarMsgs(false); cargarLista(); }
        else { b.disabled = false; errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo borrar."); }
      });
    });
    return b;
  }

  // ---------- Enviar ----------
  function autoAlto() { txt.style.height = "auto"; txt.style.height = Math.min(txt.scrollHeight, 140) + "px"; }
  txt.addEventListener("input", autoAlto);
  txt.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (enviando || !activa || activa.mod) return;
    var texto = txt.value.replace(/\r/g, "").trim();
    if (!texto) return;
    errEl.textContent = "";
    enviando = true; btnEnviar.disabled = true;
    var conv = activa.id, dest = activa.otro.id;
    A.chatEnviar(dest, texto).then(function (r) {
      enviando = false; btnEnviar.disabled = false;
      if (!r || !r.ok) {
        errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo enviar.");
        if (r && r.error === "no_puede") { activa.puede = false; noPuede.hidden = false; }
        return;
      }
      txt.value = ""; autoAlto();
      if (!conv && activa && activa.otro.id === dest) {
        activa.id = r.conv;
        clearInterval(tChat); tChat = setInterval(function () { if (!document.hidden) refrescarChat(false); }, P_CHAT);
      }
      huellaLista = "";
      if (activa) refrescarChat(false).then(function () { if (activa) msgsEl.scrollTop = msgsEl.scrollHeight; });
      cargarLista();
    }, function () { enviando = false; btnEnviar.disabled = false; errEl.textContent = tr("No se pudo enviar."); });
  });

  // ---------- Pestañas, volver, sondeo ----------
  function cambiarModo(m, silencio) {
    if (m === modo) return;
    modo = m;
    $("tab-mis").setAttribute("aria-selected", String(m === "mis"));
    $("tab-mod").setAttribute("aria-selected", String(m === "mod"));
    $("chat-buscar").classList.toggle("oculto", m === "mod");
    pintarResultados(null);
    convs = []; huellaLista = ""; pintarLista(); pintarAmigos();
    if (!silencio) cerrarChat();
    cargarLista(); if (m === "mis") { huellaAmigos = ""; cargarAmigos(); }
  }
  $("tab-mis").addEventListener("click", function () { cambiarModo("mis"); });
  $("tab-mod").addEventListener("click", function () { cambiarModo("mod"); });
  $("chat-volver").addEventListener("click", cerrarChat);

  function iniciar() {
    if (A.estado() !== "usuario") return;   // los invitados no llegan aquí: auth.js muestra el aviso
    cargarAmigos();
    cargarLista().then(function () {
      var par = null;
      try { par = new URLSearchParams(location.search).get("con"); } catch (e) { /* nada */ }
      if (par && RE_ID.test(par)) {
        var c = convs.filter(function (x) { return x.otro && x.otro.id === par; })[0];
        if (c) abrir(c);
        else A.chatUsuario(par).then(function (r) { if (r && r.ok && r.usuario.puede) { abrirCon(r.usuario); pedirAvatares([r.usuario], pintarCabecera); } });
      }
    });
    tAmigos = setInterval(function () { if (!document.hidden) cargarAmigos(); }, P_AMIGOS);
    tLista = setInterval(function () { if (!document.hidden) cargarLista(); }, P_LISTA);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { cargarLista(); refrescarChat(false); } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
