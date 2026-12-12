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
  var P_LISTA = 3000, P_CHAT = 2000;

  var lUl = $("chat-convs"), lVacio = $("chat-vacio"), resUl = $("chat-res"), q = $("chat-q"),
      ph = $("chat-ph"), abierto = $("chat-abierto"), msgsEl = $("chat-msgs"), form = $("chat-form"), txt = $("chat-texto"),
      btnEnviar = $("chat-enviar"), errEl = $("chat-error"), noPuede = $("chat-nopuede"), modAviso = $("chat-mod-aviso"),
      tabs = $("chat-tabs"), lErr = $("chat-lista-error"), fijadoBtn = $("chat-fijado"), selBar = $("chat-sel"), toastEl = $("chat-toast"),
      citaBar = $("chat-cita"), citaTipo = $("chat-cita-tipo"), citaTxt = $("chat-cita-txt"),
      bBtn = $("chat-busca-btn"), bBar = $("chat-busca-barra"), bQ = $("chat-busca-q"), bRes = $("chat-busca-res");
  var EMOJIS = ["\u{1F44D}", "\u2764\uFE0F", "\u{1F602}", "\u{1F62E}", "\u{1F622}", "\u{1F64F}"];
  var T_EDITAR = 15 * 60 * 1000;

  var yo = null;                 // mi id (se deduce de los mensajes)
  var modo = "mis";              // "mis" | "mod"
  var esMod = false;
  var convs = [], huellaLista = "", reportes = [], contRep = 0, verArchivo = false;
  // Borradores: lo escrito y no enviado, por persona; se conservan al cambiar de chat y mientras dure la pestaña
  var borr = {}, uidBorr = (A.usuario() || {}).id || "";
  try { borr = JSON.parse(sessionStorage.getItem("chat-borr:" + uidBorr) || "{}") || {}; } catch (e) { borr = {}; }
  function persistirBorr() { try { sessionStorage.setItem("chat-borr:" + uidBorr, JSON.stringify(borr)); } catch (e) { /* sin almacenamiento */ } }
  function guardarBorrador() {
    if (!activa || activa.mod || editando || !activa.otro) return;
    var t = txt.value;
    if (t.trim()) borr[activa.otro.id] = t; else delete borr[activa.otro.id];
    persistirBorr();
  }
  var fijados = [], fijadoIdx = 0, modoSel = false, sel = {};
  var rendidos = null;           // ids ya dibujados (solo los nuevos se animan)
  var activa = null;             // { id|null, otro:{id,nombre,usuario,av}, puede, mod, a, b }
  var msgs = [], visto = 0, huellaChat = "";
  var avCache = {};              // id -> { av, avatar }
  var pidiendo = {};
  var respondiendo = null, editando = null, hayMas = false, cargandoAnt = false, ultAviso = 0, bT = null, bSeq = 0;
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

  // Avatar con el punto verde de «en línea»
  function conPunto(av, u) { var w = el("span", "chat-av"); w.appendChild(av); if (u && u.estado === "online") w.classList.add("en-linea"); return w; }

  // ---------- Fechas ----------
  function horaCorta(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    var h = d.getHours(), pm = h >= 12; h = h % 12 || 12;
    return h + ":" + pad(d.getMinutes()) + " " + tr(pm ? "p.m." : "a.m.");
  }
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
  function ajustarConv(c, sil, fij, arch, nol) {
    lErr.textContent = "";
    A.chatAjustar(c.id, sil, fij, arch, nol).then(function (r) {
      if (r && r.ok) { huellaLista = ""; cargarLista(); window.dispatchEvent(new Event("chat-leido")); }
      else lErr.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo guardar.");
    });
  }
  function abrirMenu(ev, c) {
    cerrarMenu();
    var m = el("div", "tz-menu"); m.setAttribute("role", "menu");
    function op(txt, icono, fn, peligro) {
      var b = el("button", "tz-menu-op" + (peligro ? " peligro" : "")); b.type = "button"; b.setAttribute("role", "menuitem");
      b.appendChild(svg(icono)); b.appendChild(el("span", "", tr(txt)));
      b.addEventListener("click", function () { cerrarMenu(); fn(); }); m.appendChild(b); return b;
    }
    var primero = op(c.fijada ? "Quitar de fijados" : "Fijar arriba", "M9 4h6l-1 5 3 3v2H7v-2l3-3z|M12 14v6", function () { ajustarConv(c, null, !c.fijada); });
    op(c.silenciada ? "Activar notificaciones" : "Silenciar notificaciones", c.silenciada ? "M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z|M10 20a2 2 0 0 0 4 0" : "M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z|M10 20a2 2 0 0 0 4 0|M4 4l16 16", function () { ajustarConv(c, !c.silenciada, null); });
    if (c.no_leida) op("Marcar como leída", "M4 12l5 5L20 6", function () { ajustarConv(c, null, null, null, false); });
    else if (!(c.no_leidos > 0)) op("Marcar como no leída", "M4 6h16v12H4z|M4 7l8 6 8-6", function () {
      if (activa && activa.id === c.id) cerrarChat();
      ajustarConv(c, null, null, null, true);
    });
    op(c.archivada ? "Desarchivar" : "Archivar", "M4 5h16v4H4z|M5 9v10h14V9|M10 13h4", function () {
      if (!c.archivada && activa && activa.id === c.id) cerrarChat();
      ajustarConv(c, null, null, !c.archivada);
    });
    op("Eliminar conversación", "M4 7h16|M9 7V4h6v3|M6.5 7l1 13h9l1-13|M10 11v6M14 11v6", function () { confirmarEliminar(c); }, true);
    document.body.appendChild(m); menu = m;
    var x = ev.clientX || 20, y = ev.clientY || 20;
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    primero.focus();
  }
  document.addEventListener("pointerdown", function (e) { if (menu && !menu.contains(e.target)) cerrarMenu(); }, true);
  window.addEventListener("scroll", cerrarMenu, true); window.addEventListener("resize", cerrarMenu); window.addEventListener("blur", cerrarMenu);
  document.addEventListener("keydown", function (e) {
    if (!menu) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrarMenu(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); var ops = Array.prototype.slice.call(menu.querySelectorAll("button")), i = ops.indexOf(document.activeElement);
      ops[(i + (e.key === "ArrowDown" ? 1 : ops.length - 1)) % ops.length].focus();
    }
  }, true);

  // ---------- Lista de conversaciones ----------
  function itemConv(c) {
    var li = el("li");
    var b = el("button", "chat-item"); b.type = "button";
    if (c.no_leidos > 0 || c.no_leida) b.classList.add("sin-leer");
    if (activa && activa.id && activa.id === c.id) b.setAttribute("aria-current", "true");
    var av = el("span"); b.appendChild(conPunto(av, c.otro));
    if (c.silenciada) b.classList.add("silenciada");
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
    if (c.fijada) { var pin = svg("M9 4h6l-1 5 3 3v2H7v-2l3-3z|M12 14v6"); pin.setAttribute("class", "chat-item-ico"); pin.setAttribute("aria-label", tr("Fijada")); fila.appendChild(pin); }
    if (c.silenciada) { var sil = svg("M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z|M10 20a2 2 0 0 0 4 0|M4 4l16 16"); sil.setAttribute("class", "chat-item-ico"); sil.setAttribute("aria-label", tr("Silenciada")); fila.appendChild(sil); }
    fila.appendChild(el("span", "chat-item-hora", horaLista(c.en)));
    datos.appendChild(fila);
    var bor = !c.a && c.otro && borr[c.otro.id] && !(activa && activa.id === c.id) ? borr[c.otro.id] : "";
    if (bor) {
      var st = el("span", "chat-item-texto borrador"); st.appendChild(el("span", "chat-borrador", tr("Borrador") + ": ")); st.appendChild(document.createTextNode(bor.replace(/\s+/g, " ").slice(0, 80)));
      datos.appendChild(st);
    } else {
      sub = (c.de_mi ? tr("Tú") + ": " : "") + (c.texto || "");
      datos.appendChild(el("span", "chat-item-texto", sub));
    }
    b.appendChild(datos);
    if (c.no_leidos > 0) b.appendChild(el("span", "chat-item-num", c.no_leidos > 99 ? "99+" : String(c.no_leidos)));
    else if (c.no_leida) { var pt = el("span", "chat-item-punto"); pt.setAttribute("aria-label", tr("Marcada como no leída")); b.appendChild(pt); }
    b.addEventListener("click", function () { abrir(c); });
    li.appendChild(b);
    if (modo === "mis") {
      // Eliminar la conversación: clic derecho o el botón de los tres puntos (también con teclado y en el móvil)
      var mas = el("button", "chat-item-mas"); mas.type = "button"; mas.setAttribute("aria-label", tr("Opciones de la conversación"));
      var pts = document.createElementNS(SVG, "svg"); pts.setAttribute("viewBox", "0 0 24 24"); pts.setAttribute("aria-hidden", "true");
      [6, 12, 18].forEach(function (x) { var ci = document.createElementNS(SVG, "circle"); ci.setAttribute("cx", String(x)); ci.setAttribute("cy", "12"); ci.setAttribute("r", "1.8"); pts.appendChild(ci); });
      mas.appendChild(pts);
      mas.addEventListener("click", function (e) { e.stopPropagation(); var r = mas.getBoundingClientRect(); abrirMenu({ clientX: r.left, clientY: r.bottom + 4 }, c); });
      li.appendChild(mas);
      li.addEventListener("contextmenu", function (e) { e.preventDefault(); abrirMenu(e, c); });
    }
    return li;
  }
  function pintarLista() {
    if (modo === "rep") { pintarReportes(); return; }
    lUl.textContent = "";
    var vis = convs.filter(function (c) { return !c.archivada; }), arch = convs.filter(function (c) { return c.archivada; });
    if (!arch.length) verArchivo = false;
    vis.forEach(function (c) { lUl.appendChild(itemConv(c)); });
    if (arch.length) {
      var li = el("li"), bt = el("button", "chat-archivo-btn"); bt.type = "button"; bt.setAttribute("aria-expanded", String(verArchivo));
      bt.appendChild(el("span", "", tr("Archivadas") + " (" + arch.length + ")")); bt.appendChild(svg("M9 6l6 6-6 6"));
      bt.addEventListener("click", function () { verArchivo = !verArchivo; pintarLista(); });
      li.appendChild(bt); lUl.appendChild(li);
      if (verArchivo) arch.forEach(function (c) { lUl.appendChild(itemConv(c)); });
    }
    lVacio.hidden = convs.length > 0;
    lVacio.textContent = modo === "mod" ? tr("No hay conversaciones.") : tr("Todavía no tienes conversaciones. Busca a alguien arriba para escribirle.");
  }
  function cargarLista() {
    if (cargandoLista) return Promise.resolve();
    cargandoLista = true;
    if (modo === "rep") {
      return A.chatModReportes().then(function (r) {
        cargandoLista = false;
        if (modo !== "rep" || !r || !r.ok) return;
        var h = JSON.stringify(r.reportes);
        if (h !== huellaLista) { huellaLista = h; reportes = r.reportes || []; pintarLista(); }
        contarReportes(reportes.filter(function (x) { return x.estado === "pendiente"; }).length);
      }, function () { cargandoLista = false; });
    }
    var f = modo === "mod" ? A.chatModConversaciones : A.chatConversaciones;
    return f().then(function (r) {
      cargandoLista = false;
      if (!r || !r.ok) { if (r && r.error === "sesion") return; return; }
      if (modo === "mis" && r.mod != null) mostrarTabs(!!r.mod);
      if (esMod) A.chatNoLeidos().then(function (n) { if (n && n.ok) contarReportes(Number(n.reportes) || 0); });
      var h = JSON.stringify(r.conversaciones);
      if (h !== huellaLista) {
        huellaLista = h; convs = r.conversaciones || [];
        pintarLista();
        var todos = [];
        convs.forEach(function (c) { if (c.otro) todos.push(c.otro); });
        pedirAvatares(todos, function () { pintarLista(); if (activa) pintarCabecera(); });
      }
    }, function () { cargandoLista = false; });
  }
  function mostrarTabs(v) { esMod = v; tabs.hidden = !v; }
  function contarReportes(n) {
    contRep = n;
    $("tab-rep").textContent = tr("Reportes") + (n > 0 ? " (" + n + ")" : "");
  }
  var MOTIVOS = { spam: "Spam o publicidad", acoso: "Acoso o insultos", inapropiado: "Contenido inapropiado", otro: "Otro motivo" };
  function pintarReportes() {
    lUl.textContent = "";
    lVacio.hidden = reportes.length > 0; lVacio.textContent = tr("No hay reportes.");
    reportes.forEach(function (r) {
      var li = el("li", "chat-rep" + (r.estado === "pendiente" ? " pend" : ""));
      li.appendChild(el("div", "chat-rep-cab", "@" + r.reporta.usuario + " → @" + r.autor.usuario));
      li.appendChild(el("div", "chat-rep-mot", tr(MOTIVOS[r.motivo] || r.motivo) + (r.estado === "pendiente" ? "" : " · " + tr("Resuelto"))));
      li.appendChild(el("div", "chat-rep-txt", r.texto));
      if (r.detalle) li.appendChild(el("div", "chat-rep-det", r.detalle));
      var f = el("div", "chat-rep-acc");
      var ver = el("button", "btn secondary chat-rep-ver", tr("Ver conversación")); ver.type = "button";
      ver.addEventListener("click", function () {
        cambiarModo("mod", true);
        abrir({ id: r.conv, a: r.autor, b: r.reporta }).then(function () { if (r.existe) saltarA(r.msg); });
      });
      f.appendChild(ver);
      if (r.estado === "pendiente") {
        var ok = el("button", "btn secondary chat-rep-ok", tr("Resolver")); ok.type = "button";
        ok.addEventListener("click", function () { resolver(r, false); });
        f.appendChild(ok);
        if (r.existe) {
          var bo = el("button", "btn danger chat-rep-borrar", tr("Borrar y resolver")); bo.type = "button";
          bo.addEventListener("click", function () { resolver(r, true); });
          f.appendChild(bo);
        }
      }
      li.appendChild(f); lUl.appendChild(li);
    });
  }
  function resolver(r, borrar) {
    A.chatModResolver(r.id, borrar).then(function (x) {
      if (x && x.ok) { huellaLista = ""; cargarLista(); aviso(tr(borrar ? "Mensaje eliminado" : "Reporte resuelto")); }
      else aviso(A.textoError ? A.textoError(x && x.error) : tr("No se pudo guardar."));
    });
  }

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
    msgs = []; visto = 0; huellaChat = ""; hayMas = false; cancelarCita(); cerrarBusqueda();
    fijados = []; fijadoIdx = 0; if (modoSel) salirSel();
    mostrarChat();
    pintarMsgs(true);
    txt.focus();
  }
  function abrir(c) {
    guardarBorrador(); cerrarPicker();
    if (modo === "mod") {
      activa = { id: c.id, mod: true, a: c.a, b: c.b, otro: c.a, puede: false };
    } else {
      activa = { id: c.id, otro: c.otro, puede: c.puede !== false, mod: false };
    }
    msgs = []; visto = 0; huellaChat = ""; hayMas = false; rendidos = null; cancelarCita(); cerrarBusqueda();
    fijados = []; fijadoIdx = 0; if (modoSel) salirSel();
    txt.value = !activa.mod && activa.otro && borr[activa.otro.id] ? borr[activa.otro.id] : ""; autoAlto();
    mostrarChat();
    pintarLista(); pintarFijado();
    msgsEl.textContent = "";
    var pr = refrescarChat(true);
    if (window.matchMedia && !window.matchMedia("(max-width: 760px)").matches && !activa.mod) txt.focus();
    return pr;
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
    guardarBorrador(); cerrarPicker(); txt.value = ""; autoAlto();
    activa = null; msgs = []; cancelarCita(); cerrarBusqueda(); fijados = []; fijadoIdx = 0; if (modoSel) salirSel(); pintarFijado(); cerrarMenu();
    clearInterval(tChat); tChat = null;
    abierto.hidden = true; ph.hidden = false; raiz.classList.remove("abierto");
    pintarLista();
  }
  function pintarCabecera() {
    if (!activa) return;
    var av = $("chat-cab-av"), wrap = $("chat-cab-wrap"), nombre = $("chat-cab-nombre"), sub = $("chat-cab-sub");
    bBtn.hidden = !!activa.mod || !activa.id;
    if (activa.mod) {
      wrap.hidden = true;
      nombre.textContent = activa.a.nombre + " ↔ " + activa.b.nombre; nombre.removeAttribute("href");
      sub.textContent = "@" + activa.a.usuario + " · @" + activa.b.usuario; sub.classList.remove("escribiendo");
      return;
    }
    wrap.hidden = false;
    pintarAvatar(av, activa.otro);
    wrap.classList.toggle("en-linea", activa.otro.estado === "online");
    nombre.textContent = activa.otro.nombre;
    if (RE_ID.test(activa.otro.id)) nombre.href = "perfil.html?id=" + encodeURIComponent(activa.otro.id);
    sub.classList.toggle("escribiendo", !!activa.escribiendo);
    sub.textContent = activa.escribiendo ? tr("escribiendo…") : "@" + activa.otro.usuario + (activa.otro.estado === "online" ? " · " + tr("En línea") : "");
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
        // Cambios de los mensajes que ya tengo: editados y reacciones (también las que se quitaron)
        var meta = {}; (r.meta || []).forEach(function (x) { meta[x.id] = x; });
        msgs.forEach(function (m) {
          if (!vivos[m.id]) return;
          var x = meta[m.id], rx = x ? x.rx : [];
          if (JSON.stringify(m.rx || []) !== JSON.stringify(rx)) { m.rx = rx; cambio = true; }
          if (x && x.ed && (m.ed !== x.ed || m.texto !== x.texto)) { m.ed = x.ed; m.texto = x.texto; cambio = true; }
        });
        var hf = JSON.stringify(r.fijados || []);
        if (hf !== JSON.stringify(fijados)) { fijados = r.fijados || []; pintarFijado(); cambio = true; }
        if (primera) hayMas = !r.completo;
        var v = Number(r.visto) || 0; if (v !== visto) { visto = v; cambio = true; }
        if (r.puede !== activa.puede) { activa.puede = r.puede; noPuede.hidden = r.puede !== false; cambio = true; }
        var antesEst = activa.otro && activa.otro.estado, antesEsc = !!activa.escribiendo;
        activa.escribiendo = !!r.escribiendo;
        if (r.otro) { activa.otro = r.otro; pedirAvatares([r.otro], pintarCabecera); }
        if (antesEst !== (activa.otro && activa.otro.estado) || antesEsc !== activa.escribiendo) pintarCabecera();
        if (r.mensajes && r.mensajes.length) window.dispatchEvent(new Event("chat-leido"));
      }
      if (cambio || primera) pintarMsgs(primera);
    }, function () { cargandoChat = false; });
  }

  // ---------- Mensajes ----------
  function nombreDe(uid) {
    if (!activa) return "";
    if (activa.mod) return uid === activa.a.id ? activa.a.nombre : activa.b.nombre;
    return activa.otro && uid === activa.otro.id ? activa.otro.nombre : tr("Tú");
  }
  function puedeEditar(m) { return esMio(m) && !m.pendiente && Date.now() - Date.parse(m.creado) < T_EDITAR; }
  function esFijado(id) { return fijados.some(function (f) { return f.id === id; }); }
  function esMio(m) { return activa && !activa.mod && activa.otro && m.de !== activa.otro.id; }
  function aviso(texto) {
    toastEl.textContent = texto; toastEl.hidden = false;
    clearTimeout(aviso.t); aviso.t = setTimeout(function () { toastEl.hidden = true; }, 2400);
  }

  function pintarMsgs(abajo) {
    var cerca = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80, ant = msgsEl.scrollTop;
    msgsEl.textContent = "";
    var dia = "", mod = !!(activa && activa.mod), primero = !rendidos;
    if (!rendidos) rendidos = {};
    // lo seleccionado que ya no existe (lo borraron) sale de la selección
    var hay = {}; msgs.forEach(function (m) { hay[m.id] = true; });
    Object.keys(sel).forEach(function (k) { if (!hay[k]) delete sel[k]; });
    if (modoSel) { if (!Object.keys(sel).length) { salirSel(); return; } actualizarSel(); }
    if (hayMas && activa && activa.id && !mod) {
      var mas = el("button", "chat-anteriores", tr("Ver mensajes anteriores")); mas.type = "button";
      mas.addEventListener("click", function () { cargarAnteriores(); });
      msgsEl.appendChild(mas);
    }
    if (!msgs.length) msgsEl.appendChild(el("p", "nota chat-vacio", tr(mod ? "No hay mensajes." : "Aún no hay mensajes. Escribe el primero.")));
    msgs.forEach(function (m) {
      var d = new Date(m.creado), k = isNaN(d) ? "" : claveDia(d);
      if (k !== dia) { dia = k; msgsEl.appendChild(el("div", "chat-dia", etiquetaDia(m.creado))); }
      var mio = esMio(m);
      var fila = el("div", "chat-m" + (mio ? " mio" : "") + (sel[m.id] ? " sel" : "") + (!primero && !rendidos[m.id] ? " nuevo" : "")); rendidos[m.id] = true; fila.setAttribute("data-id", String(m.id));
      if (m.re) {
        var rv = el("div", "chat-reenv"); rv.appendChild(svg("M14 8l6 5-6 5v-3.5c-5 0-8 1.5-10 5.5 .5-6 3.5-10 10-10.5z")); rv.appendChild(el("span", "", tr("Reenviado")));
        fila.appendChild(rv);
      }
      if (m.responde) {
        var cita = el("button", "chat-cita-m"); cita.type = "button";
        cita.appendChild(el("span", "chat-cita-n", m.rde ? nombreDe(m.rde) : ""));
        cita.appendChild(el("span", "chat-cita-t" + (m.rt == null ? " borrado" : ""), m.rt != null ? m.rt : tr("Mensaje eliminado")));
        cita.addEventListener("click", function () { saltarA(m.responde); });
        fila.appendChild(cita);
      }
      // Clic en el mensaje: lista de opciones (o marcar, si se está seleccionando)
      var bur = el("div", "chat-burbuja", m.texto);
      bur.tabIndex = 0; bur.setAttribute("role", "button"); bur.setAttribute("aria-haspopup", "menu");
      bur.addEventListener("click", function (e) { if (modoSel) return; abrirMenuMsg(e, m); });
      bur.addEventListener("contextmenu", function (e) { if (modoSel) return; e.preventDefault(); abrirMenuMsg(e, m); });
      bur.addEventListener("keydown", function (e) {
        if (modoSel || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault(); var r = bur.getBoundingClientRect(); abrirMenuMsg({ clientX: r.left + 20, clientY: r.bottom }, m);
      });
      fila.appendChild(bur);
      var cas = el("span", "chat-check"); cas.setAttribute("role", "checkbox"); cas.tabIndex = 0;
      cas.setAttribute("aria-checked", String(!!sel[m.id])); cas.setAttribute("aria-label", tr("Seleccionar") + ": " + m.texto.slice(0, 40));
      cas.appendChild(svg("M5 12.5l4.5 4.5L19 7.5"));
      cas.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggleSel(m); } });
      fila.insertBefore(cas, fila.firstChild);
      fila.addEventListener("click", function () { if (modoSel) toggleSel(m); });
      if (m.rx && m.rx.length) {
        var rxs = el("div", "chat-rxs");
        m.rx.forEach(function (x) {
          if (EMOJIS.indexOf(x.e) < 0) return;
          var c = el("button", "chat-rx" + (x.yo ? " yo" : "")); c.type = "button"; c.disabled = mod;
          c.appendChild(el("span", "chat-rx-e", x.e)); c.appendChild(el("span", "chat-rx-n", String(x.n)));
          c.setAttribute("aria-label", x.e + " " + x.n); c.setAttribute("aria-pressed", String(!!x.yo));
          c.addEventListener("click", function () { reaccionar(m, x.e); });
          rxs.appendChild(c);
        });
        fila.appendChild(rxs);
      }
      var pie = el("div", "chat-m-pie");
      if (mod) pie.appendChild(el("span", "chat-m-autor", nombreDe(m.de)));
      if (esFijado(m.id)) { var pin = svg("M9 4h6l-1 5 3 3v2H7v-2l3-3z|M12 14v6"); pin.setAttribute("class", "chat-m-pin"); pin.setAttribute("aria-label", tr("Fijado")); pie.appendChild(pin); }
      pie.appendChild(el("span", "", horaCorta(m.creado)));
      if (m.ed) pie.appendChild(el("span", "chat-m-ed", tr("editado")));
      if (mio && !m.pendiente) {
        var vis = m.id <= visto, tk = svg(vis ? "M2 13l4 4 9-10|M11 16l1.5 1.5L22 7" : "M5 13l4 4 10-11");
        tk.setAttribute("class", "chat-ticks" + (vis ? " visto" : "")); tk.removeAttribute("aria-hidden"); tk.setAttribute("role", "img"); tk.setAttribute("aria-label", tr(vis ? "Visto" : "Enviado"));
        pie.appendChild(tk);
      }
      fila.appendChild(pie);
      msgsEl.appendChild(fila);
    });
    msgsEl.scrollTop = ant;
    if (abajo) msgsEl.scrollTop = msgsEl.scrollHeight;
    else if (cerca) {
      var quieta = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (msgsEl.scrollTo && !quieta) msgsEl.scrollTo({ top: msgsEl.scrollHeight, behavior: "smooth" }); else msgsEl.scrollTop = msgsEl.scrollHeight;
    }
  }

  // ---------- Menú del mensaje ----------
  function opMenu(m, texto, icono, fn, peligro) {
    var b = el("button", "tz-menu-op" + (peligro ? " peligro" : "")); b.type = "button"; b.setAttribute("role", "menuitem");
    b.appendChild(svg(icono)); b.appendChild(el("span", "", tr(texto)));
    b.addEventListener("click", function () { cerrarMenu(); fn(); }); m.appendChild(b); return b;
  }
  function abrirMenuMsg(ev, m) {
    if (!activa) return;
    cerrarMenu();
    var mod = !!activa.mod, mio = esMio(m);
    var mn = el("div", "tz-menu chat-menu-msg"); mn.setAttribute("role", "menu");
    if (!mod) {
      var fila = el("div", "chat-menu-rx");
      EMOJIS.forEach(function (e) {
        var b = el("button", "chat-emoji" + (m.rx && m.rx.some(function (x) { return x.yo && x.e === e; }) ? " yo" : ""), e); b.type = "button"; b.setAttribute("aria-label", e);
        b.addEventListener("click", function () { cerrarMenu(); reaccionar(m, e); });
        fila.appendChild(b);
      });
      mn.appendChild(fila);
    }
    var primero = null;
    function op(t, ic, fn, pel) { var b = opMenu(mn, t, ic, fn, pel); if (!primero) primero = b; return b; }
    if (!mod) {
      op("Responder", "M10 8L4 13l6 5v-3.5c5 0 8 1.5 10 5.5-.5-6-3.5-10-10-10.5z", function () { iniciarCita(m, false); });
      if (puedeEditar(m)) op("Editar", "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z|M13.5 6.5l4 4", function () { iniciarCita(m, true); });
      op("Reenviar", "M14 8l6 5-6 5v-3.5c-5 0-8 1.5-10 5.5 .5-6 3.5-10 10-10.5z", function () { abrirReenviar([m]); });
    }
    op("Copiar", "M8 8h12v12H8z|M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2", function () { copiar([m]); });
    if (!mod) {
      op(esFijado(m.id) ? "Desfijar" : "Fijar", "M9 4h6l-1 5 3 3v2H7v-2l3-3z|M12 14v6", function () { fijarMsg(m); });
      op("Seleccionar", "M4 12l5 5L20 6", function () { entrarSel(m); });
      if (!mio) op("Reportar", "M5 21V4|M5 5h12l-2 4 2 4H5", function () { abrirReporte(m); });
    }
    op("Eliminar", "M4 7h16|M9 7V4h6v3|M6.5 7l1 13h9l1-13|M10 11v6M14 11v6", function () { abrirEliminar([m]); }, true);
    document.body.appendChild(mn); menu = mn;
    var x = ev.clientX || 20, y = ev.clientY || 20;
    mn.style.left = Math.max(8, Math.min(x, window.innerWidth - mn.offsetWidth - 8)) + "px";
    mn.style.top = Math.max(8, Math.min(y, window.innerHeight - mn.offsetHeight - 8)) + "px";
    primero.focus();
  }

  function reaccionar(m, emoji) {
    errEl.textContent = "";
    A.chatReaccionar(m.id, emoji).then(function (r) {
      if (r && r.ok) { m.rx = r.rx || []; pintarMsgs(false); }
      else errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo guardar.");
    });
  }

  // ---------- Copiar ----------
  function copiar(lista) {
    var multi = lista.length > 1;
    var texto = lista.map(function (m) { return (multi ? "[" + horaCorta(m.creado) + "] " + nombreDe(m.de) + ": " : "") + m.texto; }).join("\n");
    function listo() { aviso(tr("Copiado")); }
    function respaldo() {
      var t = document.createElement("textarea"); t.value = texto; t.setAttribute("readonly", ""); t.className = "chat-copia";
      document.body.appendChild(t); t.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* nada */ }
      t.remove(); if (ok) listo(); else aviso(tr("No se pudo copiar."));
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(listo, respaldo); else respaldo();
  }

  // ---------- Fijar ----------
  function fijarMsg(m) {
    errEl.textContent = "";
    A.chatFijar(m.id, !esFijado(m.id)).then(function (r) {
      if (!r || !r.ok) { errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo guardar."); return; }
      refrescarChat(false);
    });
  }
  function pintarFijado() {
    var ver = activa && !activa.mod && fijados.length > 0;
    fijadoBtn.hidden = !ver;
    if (!ver) return;
    if (fijadoIdx >= fijados.length) fijadoIdx = 0;
    $("chat-fijado-txt").textContent = fijados[fijadoIdx].texto;
    $("chat-fijado-n").textContent = fijados.length > 1 ? (fijadoIdx + 1) + "/" + fijados.length : "";
    fijadoBtn.setAttribute("aria-label", tr("Mensaje fijado") + ": " + fijados[fijadoIdx].texto);
  }
  fijadoBtn.addEventListener("click", function () {
    if (!fijados.length) return;
    saltarA(fijados[fijadoIdx].id);
    fijadoIdx = (fijadoIdx + 1) % fijados.length; pintarFijado();
  });

  // ---------- Seleccionar varios ----------
  function seleccionados() { return msgs.filter(function (m) { return sel[m.id]; }); }
  function actualizarSel() {
    var n = Object.keys(sel).length;
    $("chat-sel-n").textContent = n + " " + (n === 1 ? tr("seleccionado") : tr("seleccionados"));
  }
  function entrarSel(m) {
    cancelarCita(); modoSel = true; sel = {}; sel[m.id] = true;
    raiz.classList.add("seleccion"); form.hidden = true; selBar.hidden = false;
    pintarMsgs(false);
  }
  function salirSel() {
    modoSel = false; sel = {};
    raiz.classList.remove("seleccion"); selBar.hidden = true; form.hidden = !!(activa && activa.mod);
    if (activa) pintarMsgs(false);
  }
  function toggleSel(m) {
    if (sel[m.id]) delete sel[m.id]; else sel[m.id] = true;
    if (!Object.keys(sel).length) { salirSel(); return; }
    var f = msgsEl.querySelector('.chat-m[data-id="' + m.id + '"]');
    if (f) { f.classList.toggle("sel", !!sel[m.id]); var c = f.querySelector(".chat-check"); if (c) c.setAttribute("aria-checked", String(!!sel[m.id])); }
    actualizarSel();
  }
  $("chat-sel-x").addEventListener("click", salirSel);
  $("chat-sel-copiar").addEventListener("click", function () { var l = seleccionados(); if (l.length) { copiar(l); salirSel(); } });
  $("chat-sel-reenviar").addEventListener("click", function () { var l = seleccionados(); if (l.length) abrirReenviar(l); });
  $("chat-sel-borrar").addEventListener("click", function () { var l = seleccionados(); if (l.length) abrirEliminar(l); });
  document.addEventListener("keydown", function (e) { if (modoSel && e.key === "Escape" && !menu && !document.querySelector(".tarjeta-fondo, .tarjeta")) { e.preventDefault(); salirSel(); } });

  // ---------- Eliminar (para mí / para todos) ----------
  function abrirEliminar(lista) {
    var mod = !!(activa && activa.mod);
    var todosMios = lista.every(function (m) { return esMio(m); });
    var puedeTodos = mod || todosMios;
    var n = lista.length, ids = lista.map(function (m) { return m.id; });
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", mod ? tr("Se eliminará para las dos personas y no se puede deshacer.")
      : puedeTodos ? tr("Puedes eliminarlos solo para ti o para las dos personas.") : tr("Se eliminará solo para ti: la otra persona seguirá viéndolo.")));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", tr("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.appendChild(no);
    var paraMi = null, paraTodos = null;
    if (!mod) { paraMi = el("button", "btn secondary chat-del-mi", tr("Eliminar para mí")); paraMi.type = "button"; fila.appendChild(paraMi); }
    if (puedeTodos) { paraTodos = el("button", "btn danger chat-del-todos", mod ? tr("Eliminar") : tr("Eliminar para todos")); paraTodos.type = "button"; fila.appendChild(paraTodos); }
    cont.append(err, fila);
    var tj = window.Tarjeta.abrir(n === 1 ? "¿Eliminar este mensaje?" : "¿Eliminar estos mensajes?", cont, no);
    no.addEventListener("click", tj.cerrar);
    function hecho() {
      tj.cerrar();
      msgs = msgs.filter(function (m) { return ids.indexOf(m.id) < 0; }); huellaChat = "";
      if (modoSel) salirSel(); else pintarMsgs(false);
      huellaLista = ""; cargarLista(); window.dispatchEvent(new Event("chat-leido"));
    }
    function lanzar(btn, f) {
      btn.addEventListener("click", function () {
        [paraMi, paraTodos].forEach(function (b) { if (b) b.disabled = true; });
        f(ids).then(function (r) {
          if (!r || !r.ok) { [paraMi, paraTodos].forEach(function (b) { if (b) b.disabled = false; }); err.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo borrar."); return; }
          hecho();
        }, function () { [paraMi, paraTodos].forEach(function (b) { if (b) b.disabled = false; }); err.textContent = tr("Ocurrió un error. Inténtalo de nuevo."); });
      });
    }
    if (paraMi) lanzar(paraMi, A.chatOcultarMensajes);
    if (paraTodos) lanzar(paraTodos, A.chatBorrarVarios);
  }

  // ---------- Reportar ----------
  function abrirReporte(m) {
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", tr("La moderación revisará este mensaje. La otra persona no sabrá que lo reportaste.")));
    var motivos = [["spam", "Spam o publicidad"], ["acoso", "Acoso o insultos"], ["inapropiado", "Contenido inapropiado"], ["otro", "Otro motivo"]];
    var grupo = el("div", "chat-motivos"); grupo.setAttribute("role", "radiogroup"); grupo.setAttribute("aria-label", tr("Motivo"));
    motivos.forEach(function (x, i) {
      var l = el("label", "chat-motivo"), r = document.createElement("input"); r.type = "radio"; r.name = "chat-motivo"; r.value = x[0]; if (i === 1) r.checked = true;
      l.appendChild(r); l.appendChild(el("span", "", tr(x[1]))); grupo.appendChild(l);
    });
    var det = document.createElement("textarea"); det.className = "chat-texto chat-detalle"; det.rows = 2; det.maxLength = 200;
    det.placeholder = tr("Detalles (opcional)"); det.setAttribute("aria-label", tr("Detalles (opcional)"));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", tr("Cancelar")); no.type = "button";
    var si = el("button", "btn danger", tr("Reportar")); si.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, si);
    cont.append(grupo, det, err, fila);
    var tj = window.Tarjeta.abrir("Reportar mensaje", cont, grupo.querySelector("input:checked"));
    no.addEventListener("click", tj.cerrar);
    si.addEventListener("click", function () {
      var mot = grupo.querySelector("input:checked"); si.disabled = true;
      A.chatReportar(m.id, mot ? mot.value : "", det.value.trim()).then(function (r) {
        if (!r || !r.ok) { si.disabled = false; err.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo enviar."); return; }
        tj.cerrar(); aviso(tr("Reporte enviado. Gracias."));
      }, function () { si.disabled = false; err.textContent = tr("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Reenviar ----------
  function abrirReenviar(lista) {
    var cont = el("div", "tarjeta-form chat-reenviar");
    var inp = document.createElement("input"); inp.type = "search"; inp.className = "chat-q chat-reenv-q"; inp.maxLength = 30; inp.autocomplete = "off";
    inp.placeholder = tr("Buscar personas"); inp.setAttribute("aria-label", tr("Buscar personas"));
    var ul = el("ul", "chat-reenv-lista");
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", tr("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.appendChild(no);
    cont.append(inp, ul, err, fila);
    var tj = window.Tarjeta.abrir(lista.length === 1 ? "Reenviar mensaje" : "Reenviar mensajes", cont, inp);
    no.addEventListener("click", tj.cerrar);
    var seq = 0, enviandoR = false;
    function enviarA(u) {
      if (enviandoR) return; enviandoR = true; err.textContent = "";
      var ordenados = lista.slice().sort(function (a, b) { return a.id - b.id; });
      (function paso(i) {
        if (i >= ordenados.length) {
          enviandoR = false; tj.cerrar(); aviso(tr("Reenviado a") + " " + u.nombre);
          if (modoSel) salirSel();
          huellaLista = ""; cargarLista(); if (activa && activa.otro && activa.otro.id === u.id) refrescarChat(false);
          return;
        }
        A.chatEnviar(u.id, ordenados[i].texto, null, true).then(function (r) {
          if (!r || !r.ok) { enviandoR = false; err.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo enviar."); return; }
          paso(i + 1);
        }, function () { enviandoR = false; err.textContent = tr("No se pudo enviar."); });
      })(0);
    }
    function pintar(us, vacioTxt) {
      ul.textContent = "";
      if (!us.length) { var l0 = el("li"); l0.appendChild(el("p", "nota chat-vacio", vacioTxt)); ul.appendChild(l0); return; }
      us.forEach(function (u) {
        var li = el("li"), b = el("button", "chat-item"); b.type = "button";
        var av = el("span"); pintarAvatar(av, u); b.appendChild(av);
        var d = el("span", "chat-item-datos"); d.appendChild(el("span", "chat-item-nombre", u.nombre)); d.appendChild(el("span", "chat-item-texto", "@" + u.usuario));
        b.appendChild(d); b.addEventListener("click", function () { enviarA(u); });
        li.appendChild(b); ul.appendChild(li);
      });
      pedirAvatares(us, function () { if (document.body.contains(ul)) { if (inp.value.trim().length >= 2) buscarR(); else recientes(); } });
    }
    function recientes() {
      var us = convs.filter(function (c) { return c.otro && c.puede !== false; }).map(function (c) { return c.otro; });
      pintar(us, tr("Escribe un nombre para buscar a alguien."));
    }
    function buscarR() {
      var t = inp.value.trim(), n = ++seq;
      if (t.length < 2) { recientes(); return; }
      A.chatBuscar(t).then(function (r) { if (n === seq && r && r.ok) pintar((r.usuarios || []).filter(function (u) { return u.puede; }), tr("No se encontró a nadie.")); });
    }
    var tmr = null; inp.addEventListener("input", function () { clearTimeout(tmr); tmr = setTimeout(buscarR, 250); });
    recientes();
  }

  // Responder / editar: una barra sobre la caja de texto
  function iniciarCita(m, editar) {
    errEl.textContent = "";
    respondiendo = editar ? null : m; editando = editar ? m : null;
    citaTipo.textContent = editar ? tr("Editando mensaje") : tr("Respondiendo a") + " " + nombreDe(m.de);
    citaTxt.textContent = editar ? "" : m.texto.slice(0, 100);
    citaBar.hidden = false;
    if (editar) { txt.value = m.texto; autoAlto(); }
    txt.focus();
  }
  function cancelarCita() {
    var estabaEditando = !!editando;
    respondiendo = null; editando = null; citaBar.hidden = true;
    if (estabaEditando) { txt.value = ""; autoAlto(); }
  }
  $("chat-cita-x").addEventListener("click", function () { cancelarCita(); txt.focus(); });

  // Mensajes anteriores y salto a un mensaje (cita o resultado de la búsqueda)
  function cargarAnteriores() {
    if (!activa || !activa.id || !msgs.length || cargandoAnt) return Promise.resolve();
    cargandoAnt = true; var id = activa.id;
    return A.chatAntes(id, msgs[0].id).then(function (r) {
      cargandoAnt = false;
      if (!activa || activa.id !== id || !r || !r.ok) return;
      var ya = {}; msgs.forEach(function (m) { ya[m.id] = true; });
      msgs = (r.mensajes || []).filter(function (m) { return !ya[m.id]; }).concat(msgs);
      hayMas = !!r.hay_mas;
      var alto = msgsEl.scrollHeight, top = msgsEl.scrollTop;
      pintarMsgs(false); msgsEl.scrollTop = top + (msgsEl.scrollHeight - alto);
    }, function () { cargandoAnt = false; });
  }
  function saltarA(id) {
    var intentos = 0;
    (function paso() {
      var n = msgsEl.querySelector('[data-id="' + id + '"]');
      if (n) { n.scrollIntoView({ block: "center" }); n.classList.add("resalta"); setTimeout(function () { n.classList.remove("resalta"); }, 1800); return; }
      if (!hayMas || intentos++ > 12 || !activa || !activa.id) return;
      cargarAnteriores().then(paso);
    })();
  }

  // Buscar dentro de la conversación
  function cerrarBusqueda() { bBar.hidden = true; bBtn.setAttribute("aria-pressed", "false"); bQ.value = ""; bRes.hidden = true; bRes.textContent = ""; bSeq++; }
  bBtn.addEventListener("click", function () {
    if (bBar.hidden) { bBar.hidden = false; bBtn.setAttribute("aria-pressed", "true"); bQ.focus(); } else cerrarBusqueda();
  });
  bQ.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); cerrarBusqueda(); } });
  bQ.addEventListener("input", function () {
    clearTimeout(bT);
    bT = setTimeout(function () {
      var texto = bQ.value.trim(), n = ++bSeq;
      if (texto.length < 2 || !activa || !activa.id) { bRes.hidden = true; bRes.textContent = ""; return; }
      A.chatBuscarEn(activa.id, texto).then(function (r) {
        if (n !== bSeq || !r || !r.ok) return;
        bRes.textContent = ""; bRes.hidden = false;
        if (!(r.resultados || []).length) { var li0 = el("li"); li0.appendChild(el("p", "nota chat-vacio", tr("No se encontró ningún mensaje."))); bRes.appendChild(li0); return; }
        r.resultados.forEach(function (x) {
          var li = el("li"), b = el("button", "chat-res-m"); b.type = "button";
          b.appendChild(el("span", "chat-res-f", nombreDe(x.de) + " · " + etiquetaDia(x.creado) + " " + horaCorta(x.creado)));
          b.appendChild(el("span", "chat-res-t", x.texto));
          b.addEventListener("click", function () { bRes.hidden = true; saltarA(x.id); });
          li.appendChild(b); bRes.appendChild(li);
        });
      });
    }, 300);
  });
  // ---------- Enviar ----------
  function autoAlto() { txt.style.height = "auto"; txt.style.height = Math.min(txt.scrollHeight, 140) + "px"; }
  txt.addEventListener("input", function () {
    autoAlto(); guardarBorrador();
    // «escribiendo…»: se avisa como mucho cada 3 s mientras hay texto
    if (!activa || !activa.id || activa.mod || editando || !txt.value.trim()) return;
    var ahora = Date.now();
    if (ahora - ultAviso > 3000) { ultAviso = ahora; A.chatEscribiendo(activa.id); }
  });
  txt.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    else if (e.key === "Escape" && (respondiendo || editando)) { e.preventDefault(); cancelarCita(); }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (enviando || !activa || activa.mod) return;
    var texto = txt.value.replace(/\r/g, "").trim();
    if (!texto) return;
    errEl.textContent = "";
    enviando = true; btnEnviar.disabled = true;
    if (editando) {
      var em = editando;
      A.chatEditar(em.id, texto).then(function (r) {
        enviando = false; btnEnviar.disabled = false;
        if (!r || !r.ok) { errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo guardar."); return; }
        if (em.texto !== texto) { em.texto = texto; em.ed = new Date().toISOString(); }
        cancelarCita(); pintarMsgs(false); huellaLista = ""; cargarLista();
      }, function () { enviando = false; btnEnviar.disabled = false; errEl.textContent = tr("No se pudo guardar."); });
      return;
    }
    var conv = activa.id, dest = activa.otro.id, resp = respondiendo ? respondiendo.id : null;
    A.chatEnviar(dest, texto, resp).then(function (r) {
      enviando = false; btnEnviar.disabled = false;
      if (!r || !r.ok) {
        errEl.textContent = A.textoError ? A.textoError(r && r.error) : tr("No se pudo enviar.");
        if (r && r.error === "no_puede") { activa.puede = false; noPuede.hidden = false; }
        return;
      }
      delete borr[dest]; persistirBorr(); cerrarPicker();
      if (activa && activa.otro && activa.otro.id === dest) { txt.value = ""; autoAlto(); cancelarCita(); }
      if (!conv && activa && activa.otro.id === dest) {
        activa.id = r.conv;
        clearInterval(tChat); tChat = setInterval(function () { if (!document.hidden) refrescarChat(false); }, P_CHAT);
      }
      huellaLista = "";
      if (activa) refrescarChat(false).then(function () { if (activa) msgsEl.scrollTop = msgsEl.scrollHeight; });
      cargarLista();
    }, function () { enviando = false; btnEnviar.disabled = false; errEl.textContent = tr("No se pudo enviar."); });
  });

  // ---------- Selector de emojis ----------
  var pick = $("chat-picker"), pickBtn = $("chat-emoji-btn");
  var GRUPOS = [
    ["Caras", "😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 😘 😋 😛 😜 🤪 😎 🤓 🥳 🤔 🤨 😐 😶 🙄 😏 😴 😌 😔 😢 😭 😤 😡 😱 😳 🥺 😮 😬 🤗 🤭 🥲".split(" ")],
    ["Gestos", "👍 👎 👌 ✌️ 🤞 🤟 🤘 👏 🙌 🙏 💪 👋 🤝 ✋ 👀 🫶 🤷 🤦 🎉 🔥 ✨ 💯".split(" ")],
    ["Corazones", "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💖 💗 💘 💝".split(" ")],
    ["Objetos y más", "🎁 🎂 🍕 🍔 🍟 ☕ 🍺 ⚽ 🎮 🎵 📚 💻 📱 ☀️ 🌙 ⭐ 🌈 🐶 🐱 🌹 ✅ ❌ ❓ ❗".split(" ")]
  ];
  var pickListo = false;
  function armarPicker() {
    if (pickListo) return; pickListo = true;
    GRUPOS.forEach(function (g) {
      pick.appendChild(el("h3", "", tr(g[0])));
      var cu = el("div", "chat-picker-cuad");
      g[1].forEach(function (e) {
        var b = el("button", "chat-emoji", e); b.type = "button"; b.setAttribute("aria-label", e); b.tabIndex = -1;
        b.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
        b.addEventListener("click", function () { insertarEmoji(e); });
        cu.appendChild(b);
      });
      pick.appendChild(cu);
    });
  }
  function insertarEmoji(e) {
    if (txt.value.length + e.length > txt.maxLength) return;
    var a = txt.selectionStart == null ? txt.value.length : txt.selectionStart, z = txt.selectionEnd == null ? a : txt.selectionEnd;
    txt.value = txt.value.slice(0, a) + e + txt.value.slice(z);
    txt.selectionStart = txt.selectionEnd = a + e.length;
    autoAlto(); guardarBorrador(); txt.focus();
  }
  function cerrarPicker() { if (!pick.hidden) { pick.hidden = true; pickBtn.setAttribute("aria-expanded", "false"); } }
  pickBtn.addEventListener("click", function () {
    if (!pick.hidden) { cerrarPicker(); txt.focus(); return; }
    armarPicker(); pick.hidden = false; pickBtn.setAttribute("aria-expanded", "true"); pick.scrollTop = 0;
    var primero = pick.querySelector(".chat-emoji"); if (primero) primero.tabIndex = 0;
    txt.focus();
  });
  document.addEventListener("pointerdown", function (e) { if (!pick.hidden && !pick.contains(e.target) && !pickBtn.contains(e.target)) cerrarPicker(); }, true);
  pick.addEventListener("keydown", function (e) {
    var k = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[e.key];
    if (!k || !e.target.classList.contains("chat-emoji")) return;
    e.preventDefault();
    var l = Array.prototype.slice.call(pick.querySelectorAll(".chat-emoji")), i = l.indexOf(e.target) + k;
    if (i >= 0 && i < l.length) { e.target.tabIndex = -1; l[i].tabIndex = 0; l[i].focus(); }
  });
  pickBtn.parentNode.addEventListener("keydown", function (e) { if (e.key === "Escape" && !pick.hidden) { e.preventDefault(); e.stopPropagation(); cerrarPicker(); txt.focus(); } }, true);

  // ---------- Pestañas, volver, sondeo ----------
  function cambiarModo(m, silencio) {
    if (m === modo) return;
    modo = m;
    $("tab-mis").setAttribute("aria-selected", String(m === "mis"));
    $("tab-mod").setAttribute("aria-selected", String(m === "mod"));
    $("tab-rep").setAttribute("aria-selected", String(m === "rep"));
    $("chat-buscar").classList.toggle("oculto", m !== "mis");
    pintarResultados(null);
    convs = []; reportes = []; huellaLista = ""; pintarLista();
    if (!silencio) cerrarChat();
    cargarLista();
  }
  $("tab-mis").addEventListener("click", function () { cambiarModo("mis"); });
  $("tab-mod").addEventListener("click", function () { cambiarModo("mod"); });
  $("tab-rep").addEventListener("click", function () { cambiarModo("rep"); });
  $("chat-volver").addEventListener("click", cerrarChat);

  function iniciar() {
    if (A.estado() !== "usuario") return;   // los invitados no llegan aquí: auth.js muestra el aviso
    cargarLista().then(function () {
      var par = null;
      try { par = new URLSearchParams(location.search).get("con"); } catch (e) { /* nada */ }
      if (par && RE_ID.test(par)) {
        var c = convs.filter(function (x) { return x.otro && x.otro.id === par; })[0];
        if (c) abrir(c);
        else A.chatUsuario(par).then(function (r) { if (r && r.ok && r.usuario.puede) { abrirCon(r.usuario); pedirAvatares([r.usuario], pintarCabecera); } });
      }
    });
    tLista = setInterval(function () { if (!document.hidden) cargarLista(); }, P_LISTA);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { cargarLista(); refrescarChat(false); } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
