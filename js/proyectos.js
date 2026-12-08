// Eventos → Proyectos: lista de proyectos con categoría y etapas (nombre, progreso e icono).
// Los ve cualquier cuenta; solo fundadores y @yauyo crean, editan o borran.
(function () {
  "use strict";
  var A = window.Auth, vista = document.getElementById("vista-proyectos");
  if (!A || !vista) return;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  var SVG = "http://www.w3.org/2000/svg";
  function svg(d, cls) { var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); d.split("|").forEach(function (x) { var p = document.createElementNS(SVG, "path"); p.setAttribute("d", x); s.appendChild(p); }); return s; }

  var RE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var RE_ICO = /^data:image\/(x-icon|vnd\.microsoft\.icon|png);base64,[A-Za-z0-9+\/=]+$/;
  var CATS = { completado: "Completado", en_proceso: "En proceso", pendiente: "Pendiente", en_pausa: "En pausa" };
  // Iconos de ejemplo para las etapas (la clave se guarda en la base de datos)
  var ICONOS = {
    lista: "M8 6h12M8 12h12M8 18h12|M3.5 6h.01M3.5 12h.01M3.5 18h.01",
    codigo: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
    diseno: "M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.4-1-1.6-1-2.7 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z|M7.5 11h.01M10 7.5h.01M14.5 7.5h.01",
    prueba: "M9 3h6M10 3v6l-5.5 9.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9V3|M7.5 15h9",
    cohete: "M5 15c-1.5 1.2-2 4-2 6 2 0 4.8-.5 6-2|M14 4c3-1.5 6-1 7-1 0 1 .5 4-1 7l-6 6-5-5z|M15 9h.01",
    bandera: "M5 21V4M5 4h11l-2 4 2 4H5",
    engranaje: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    nube: "M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5 4 4 0 0 1 17.5 18z",
    bug: "M9 7V6a3 3 0 0 1 6 0v1M6 13H3M21 13h-3M6 8L4 6M18 8l2-2M6 18l-2 2M18 18l2 2|M8 9h8v6a4 4 0 0 1-8 0z|M12 9v10",
    libro: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z|M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5",
    estrella: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
    candado: "M6 11h12v9H6z|M8.5 11V8a3.5 3.5 0 0 1 7 0v3"
  };
  var CLAVES = Object.keys(ICONOS);
  // Iconos de ejemplo para el tipo de proyecto
  var TICONOS = {
    plataforma: "M4 4h16v16H4z|M12 8v8M8 12h8", web: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z|M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    movil: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z|M11 18h2", escritorio: "M3 5h18v11H3z|M9 20h6M12 16v4",
    juego: "M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.2 2L14.5 14h-5l-1.3 1A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4z|M8 10.5v3M6.5 12h3", app: "M12 3l8 4.5v9L12 21l-8-4.5v-9z|M12 12l8-4.5M12 12v9M12 12L4 7.5",
    datos: "M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z|M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
    herramienta: "M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5L15 12l-3-3z", chispa: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
    tienda: "M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9", social: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14a6 6 0 0 1 3 6",
    otros: "M5 12h.01M12 12h.01M19 12h.01"
  };
  var TCLAVES = Object.keys(TICONOS);
  var NOMBRES_TIPO = { plataforma: "Plataforma", web: "Web", movil: "Móvil", escritorio: "Escritorio", juego: "Juego", app: "Aplicación", datos: "Datos", herramienta: "Herramienta", chispa: "IA", tienda: "Tienda", social: "Social", otros: "Otros" };
  var NOMBRES_ICONO = { lista: "Lista", codigo: "Código", diseno: "Diseño", prueba: "Pruebas", cohete: "Lanzamiento", bandera: "Hito", engranaje: "Ajustes", nube: "Nube", bug: "Errores", libro: "Documentación", estrella: "Destacado", candado: "Seguridad" };
  function iconoNodo(ico, cls) {
    if (typeof ico === "string" && RE_ICO.test(ico)) { var im = el("img", cls || "pj-ico-img"); im.src = ico; im.alt = ""; im.width = 20; im.height = 20; return im; }
    if (TICONOS[ico]) return svg(TICONOS[ico], cls || "pj-ico");
    var d = ICONOS[ico] ? ico : "lista"; return svg(ICONOS[d], cls || "pj-ico");
  }

  // Icono de cada categoría: completado = círculo con palomita; en proceso = anillo de carga según el progreso;
  // en pausa = círculo con dos barras; pendiente = círculo discontinuo con un reloj
  var LARGO = 2 * Math.PI * 9;
  function estadoIcono(cat, prog, cls) {
    var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "pj-est " + (cls || ""));
    function nodo(tag, at) { var n = document.createElementNS(SVG, tag); Object.keys(at).forEach(function (k) { n.setAttribute(k, at[k]); }); s.appendChild(n); return n; }
    var c = { cx: 12, cy: 12, r: 9, fill: "none" };
    if (cat === "completado") { nodo("circle", c); nodo("path", { d: "M8 12.5l3 3 5-6" }); }
    else if (cat === "en_proceso") {
      var p = Math.max(0, Math.min(100, Number(prog) || 0));
      var pista = nodo("circle", c); pista.setAttribute("class", "pj-pista");
      var arco = nodo("circle", c); arco.setAttribute("class", "pj-arco"); arco.setAttribute("transform", "rotate(-90 12 12)");
      arco.setAttribute("stroke-dasharray", (LARGO * p / 100).toFixed(2) + " " + LARGO.toFixed(2));
    }
    else if (cat === "en_pausa") { nodo("circle", c); nodo("path", { d: "M10 9v6M14 9v6" }); }
    else { var d = nodo("circle", c); d.setAttribute("stroke-dasharray", "2.6 2.6"); nodo("path", { d: "M12 7.8V12l2.8 1.8" }); }
    return s;
  }
  function catValida(c) { return CATS[c] ? c : null; }
  function catEtapa(e) { return catValida(e && e.categoria) || (Number(e && e.progreso) >= 100 ? "completado" : Number(e && e.progreso) > 0 ? "en_proceso" : "pendiente"); }

  var items = [], puedeCrear = false, filtro = "todos", huella = "", cargando = false;

  // ---------- Imagen de portada (se ve con degradado de transparencia) ----------
  var RE_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  function imgNodo(src, cls, aj) { var w = el("div", cls), i = document.createElement("img"); i.className = "pj-i"; i.alt = ""; i.decoding = "async"; i.draggable = false; i.src = src; ajustar(i, aj); w.appendChild(i); return w; }
  // Encuadre: x e y (0-100) son el punto de la imagen que se mantiene a la vista; zoom 100-300 %
  function ajuste(a) { a = a || {}; function n(v, d, lo, hi) { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; } return { x: n(a.x, 50, 0, 100), y: n(a.y, 50, 0, 100), zoom: n(a.zoom, 100, 100, 300) }; }
  function ajustar(i, a) { a = ajuste(a); i.style.objectPosition = a.x + "% " + a.y + "%"; i.style.transformOrigin = a.x + "% " + a.y + "%"; i.style.transform = a.zoom > 100 ? "scale(" + (a.zoom / 100) + ")" : ""; }
  // Reduce la imagen (máx. 720 px de ancho, JPEG) para que quepa en la base de datos
  function reducir(fl) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = function () { rej(); };
      fr.onload = function () {
        var im = new Image();
        im.onerror = function () { rej(); };
        im.onload = function () {
          var k = Math.min(1, 720 / im.naturalWidth), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
          var c = document.createElement("canvas"); c.width = w; c.height = h;
          var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
          var q = 0.8, d = c.toDataURL("image/jpeg", q);
          while (d.length > 240000 && q > 0.3) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
          if (d.length > 240000 || !RE_IMG.test(d)) rej(); else res(d);
        };
        im.src = String(fr.result);
      };
      fr.readAsDataURL(fl);
    });
  }

  function fechaTexto(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return "";
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), l = document.documentElement.lang || navigator.language || "es";
    try { return d.toLocaleDateString(l, { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return s; }
  }

  function tipoValido(x) { return x && typeof x.nombre === "string" && x.nombre ? x : null; }
  function tiposFila(arr, cls) { var f = el("div", "pj-tipos" + (cls ? " " + cls : "")); (arr || []).filter(tipoValido).forEach(function (x) { f.appendChild(tipoChip(x)); }); return f.childNodes.length ? f : null; }
  function tipoChip(x) { var c = el("span", "pj-tipo"); c.append(iconoNodo(x.icono, "pj-ico pj-tipo-ico"), el("span", "", x.nombre)); return c; }

  // ---------- Lista ----------
  function media(et) { if (!et.length) return null; return Math.round(et.reduce(function (a, e) { return a + (Number(e.progreso) || 0); }, 0) / et.length); }
  function barra(p, cat) { var b = el("div", "pj-barra pj-" + cat); b.setAttribute("role", "progressbar"); b.setAttribute("aria-valuemin", "0"); b.setAttribute("aria-valuemax", "100"); b.setAttribute("aria-valuenow", String(p)); var i = el("span"); i.style.width = p + "%"; b.appendChild(i); return b; }

  // ---------- Menú del clic derecho ----------
  var menu = null;
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }
  function confirmarBorrado(pr) {
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", t("Se borrará para todos y no se puede deshacer.") + " «" + pr.titulo + "»"));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var si = el("button", "btn danger", t("Borrar")); si.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, si); cont.append(err, fila);
    var tj = window.Tarjeta.abrir("¿Borrar este proyecto?", cont, no);
    no.addEventListener("click", tj.cerrar);
    si.addEventListener("click", function () {
      si.disabled = true;
      A.borrarProyecto(pr.id).then(function (r) {
        if (!r || !r.ok) { si.disabled = false; err.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; cargar(true);
      }, function () { si.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }
  function abrirMenu(ev, pr) {
    cerrarMenu();
    var m = el("div", "tz-menu"); m.setAttribute("role", "menu");
    function op(txt, icono, fn, peligro) {
      var b = el("button", "tz-menu-op" + (peligro ? " peligro" : "")); b.type = "button"; b.setAttribute("role", "menuitem");
      b.appendChild(svg(icono)); b.appendChild(el("span", "", t(txt)));
      b.addEventListener("click", function () { cerrarMenu(); fn(); }); m.appendChild(b); return b;
    }
    var primero = op("Editar", "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z|M13.5 6.5l4 4", function () { abrirEditor(pr); });
    op("Eliminar", "M4 7h16|M9 7V4h6v3|M6.5 7l1 13h9l1-13|M10 11v6M14 11v6", function () { confirmarBorrado(pr); }, true);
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

  var detalleAbierto = null;   // tarjeta flotante abierta, para actualizarla en tiempo real

  function tarjeta(pr) {
    var cat = CATS[pr.categoria] ? pr.categoria : "pendiente";
    var c = el("article", "pj-card pj-g-" + cat);
    if (pr.imagen && RE_IMG.test(pr.imagen)) { c.classList.add("pj-con-img"); c.appendChild(imgNodo(pr.imagen, "pj-img", pr.ajuste)); }
    var cab = el("div", "pj-cab");
    cab.appendChild(el("h3", "pj-titulo", pr.titulo));
    var mProg = media(pr.etapas || []);
    var chip = el("span", "pj-chip pj-" + cat); chip.append(estadoIcono(cat, mProg === null ? 0 : mProg, "pj-est-chip"), document.createTextNode(t(CATS[cat]))); cab.appendChild(chip);
    c.appendChild(cab);
    // Clic derecho (solo quien puede crear): menú con Editar y Eliminar, igual que en los temporizadores
    c.addEventListener("contextmenu", function (e) { if (!puedeCrear) { cerrarMenu(); return; } e.preventDefault(); abrirMenu(e, pr); });
    c.classList.add("pj-clic"); c.tabIndex = 0; c.setAttribute("role", "button"); c.setAttribute("aria-label", pr.titulo);
    c.addEventListener("click", function (e) { if (e.target.closest && e.target.closest(".pj-acc")) return; abrirDetalle(pr); });
    c.addEventListener("keydown", function (e) { if (e.target === c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirDetalle(pr); } });
    if (pr.descripcion) c.appendChild(el("p", "pj-desc", pr.descripcion));
    var tf = tiposFila(pr.tipos); if (tf) c.appendChild(tf);
    var m = media(pr.etapas || []);
    if (m !== null) {
      var g = el("div", "pj-global"); g.append(el("span", "pj-g-t", t("Progreso")), el("span", "pj-g-n", m + "%")); c.append(g, barra(m, cat));
      // En la lista solo se ven las etapas marcadas como «importantes», con su categoría pegada a la derecha
      var act = (pr.etapas || []).filter(function (e) { return e.importante === true; });
      var ea = el("div", "pj-actual"); ea.appendChild(el("span", "pj-act-t", t("Etapa actual:")));
      act.forEach(function (e) {
        var fila = el("div", "pj-act-fila"); fila.appendChild(el("span", "pj-act-n", e.nombre));
        var ce2 = catEtapa(e), cc = el("span", "pj-act-cat pj-t-" + ce2); cc.append(estadoIcono(ce2, e.progreso, "pj-est-sm pj-" + ce2), document.createTextNode(t(CATS[ce2])));
        fila.appendChild(cc); ea.appendChild(fila);
      });
      if (act.length) c.appendChild(ea);
    }
    return c;
  }

  function pintar() {
    var lista = $("pj-lista"); lista.replaceChildren();
    var vis = items.filter(function (p) { return filtro === "todos" || p.categoria === filtro; });
    vis.forEach(function (p) { lista.appendChild(tarjeta(p)); });
    var cu = { todos: items.length, completado: 0, en_proceso: 0, pendiente: 0, en_pausa: 0 }; items.forEach(function (x) { cu[x.categoria] = (cu[x.categoria] || 0) + 1; }); if (filtroUI) filtroUI.contar(cu);
    var vacio = $("pj-vacio"); vacio.hidden = vis.length > 0;
    vacio.textContent = items.length && !vis.length ? t("No hay proyectos en esta categoría.") : t("Todavía no hay proyectos.");
  }
  function aviso(r) { A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4500, texto: A.textoError(r && r.error) }); }

  function cargar(forzar) {
    if (cargando) return Promise.resolve(); cargando = true;
    return A.listarProyectos().then(function (r) {
      cargando = false;
      if (!r || !r.ok) { if (forzar) aviso(r); return; }
      puedeCrear = !!r.puede_crear; $("pj-nuevo").hidden = !puedeCrear;
      var nuevos = (r.items || []).filter(function (x) { return x && RE_ID.test(x.id); });
      var h = JSON.stringify([puedeCrear, nuevos]);
      if (h !== huella) {
        huella = h; items = nuevos; pintar();
        if (detalleAbierto) {
          var ya = nuevos.filter(function (x) { return x.id === detalleAbierto.id; })[0];
          if (!ya) detalleAbierto.tj.cerrar(); else detalleAbierto.actualizar(ya);
        }
      }
    }, function () { cargando = false; });
  }

  var COL_PJ = { pendiente: "#d13438", en_pausa: "#7b7b7b", completado: "#2e9d5b", en_proceso: "#0078d4" };
  var filtroUI = window.Filtro.crear($("pj-filtros"), [{ valor: "todos", texto: "Todos" }].concat(["en_proceso", "pendiente", "en_pausa", "completado"].map(function (k) { return { valor: k, texto: CATS[k], color: COL_PJ[k] }; })), { etiqueta: "Filtrar por categoría", alCambiar: function (v) { filtro = v; pintar(); } });
  $("pj-nuevo").addEventListener("click", function () { abrirEditor(null); });

  // ---------- Detalle (tarjeta flotante) ----------
  function abrirDetalle(pr) {
    var d = el("div", "pj-det");
    function llenar() {
      d.replaceChildren();
      var cat = CATS[pr.categoria] ? pr.categoria : "pendiente", m = media(pr.etapas || []), prog = m === null ? 0 : m;
      if (pr.imagen && RE_IMG.test(pr.imagen)) d.appendChild(imgNodo(pr.imagen, "pj-det-img", pr.ajuste));
      var cab = el("div", "pj-det-cab");
      cab.appendChild(estadoIcono(cat, prog, "pj-est-gr pj-" + cat));
      var tx = el("div", "pj-det-tx"); tx.append(el("span", "pj-det-cat pj-t-" + cat, t(CATS[cat])), el("span", "pj-det-pct", prog + "%"));
      cab.append(tx); d.appendChild(cab);
      d.appendChild(barra(prog, cat));
      var tdf = tiposFila(pr.tipos, "pj-tipos-det"); if (tdf) d.appendChild(tdf);
      if (pr.fecha_fin) { var ff = el("div", "pj-det-fecha"); ff.append(svg("M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"), el("span", "", t("Finalización aproximada:") + " "), el("strong", "", fechaTexto(pr.fecha_fin))); d.appendChild(ff); }
      d.appendChild(el("h3", "pj-det-h", t("Descripción")));
      d.appendChild(el("p", "pj-det-desc" + (pr.descripcion ? "" : " nota"), pr.descripcion || t("Sin descripción.")));
      var desp = el("button", "pj-desp"); desp.type = "button"; desp.setAttribute("aria-expanded", "false");
      desp.append(el("span", "pj-det-h", t("Etapas") + " (" + (pr.etapas || []).length + ")"), svg("M6 9l6 6 6-6", "pj-flecha"));
      var caja = el("div", "pj-colapsable"), interior = el("div", "pj-colapsable-in"); caja.appendChild(interior);
      desp.addEventListener("click", function () { var a = caja.classList.toggle("abierto"); desp.setAttribute("aria-expanded", String(a)); desplegado = a; });
      if (desplegado) { caja.classList.add("abierto"); desp.setAttribute("aria-expanded", "true"); }
      d.append(desp, caja);
      if (!(pr.etapas || []).length) interior.appendChild(el("p", "nota", t("Este proyecto no tiene etapas.")));
      var ul = el("ul", "pj-etapas pj-det-et");
      (pr.etapas || []).forEach(function (e) {
        var ce = catEtapa(e), li = el("li", "pj-etapa"), ic = el("span", "pj-et-ico"); ic.appendChild(iconoNodo(e.icono));
        var x = el("div", "pj-et-tx"), l1 = el("div", "pj-et-fila");
        var est = el("span", "pj-et-p pj-t-" + ce); est.append(estadoIcono(ce, e.progreso, "pj-est-sm pj-" + ce), document.createTextNode(t(CATS[ce]) + " · " + (Number(e.progreso) || 0) + "%"));
        var nn = el("span", "pj-et-n", e.nombre); if (e.importante === true) { var st = svg("M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z", "pj-estrella"); st.setAttribute("aria-label", t("Etapa importante")); nn.prepend(st); }
        l1.append(nn, est); x.append(l1, barra(Number(e.progreso) || 0, ce)); li.append(ic, x); ul.appendChild(li);
      });
      interior.appendChild(ul);
      var cerrar = el("button", "btn secondary", t("Cerrar")); cerrar.type = "button"; cerrar.addEventListener("click", function () { tj.cerrar(); });
      var fila = el("div", "clave-botones"); fila.appendChild(cerrar);
      var editar = null;
      if (puedeCrear) { editar = el("button", "btn", t("Editar")); editar.type = "button"; editar.addEventListener("click", function () { var x = pr; tj.cerrar(); setTimeout(function () { abrirEditor(x); }, 220); }); fila.appendChild(editar); }
      d.appendChild(fila);
    }
    var desplegado = false, tj = null;
    llenar();
    tj = window.Tarjeta.abrir(pr.titulo, d, d.querySelector(".clave-botones .btn"), function () { if (detalleAbierto && detalleAbierto.tj === tj) detalleAbierto = null; });
    detalleAbierto = { id: pr.id, tj: tj, actualizar: function (nuevo) { pr = nuevo; llenar(); } };
    tj.nodo.classList.add("pj-tarjeta", "pj-tarjeta-det");
  }

  // ---------- Crear / editar ----------
  function abrirEditor(edit) {
    var etapas = (edit && edit.etapas ? edit.etapas : []).map(function (e) { return { nombre: e.nombre, progreso: Number(e.progreso) || 0, icono: e.icono, categoria: catEtapa(e), importante: e.importante === true }; });
    var categoria = edit && CATS[edit.categoria] ? edit.categoria : "pendiente";
    var f = el("form", "tarjeta-form pj-form"); f.noValidate = true; f.autocomplete = "off";
    function campo(etq, nodo, id) { var l = el("label", "f-label", t(etq)); if (id) l.htmlFor = id; f.append(l, nodo); }

    var titulo = el("input", "f-input"); titulo.id = "pj-f-titulo"; titulo.maxLength = 80; titulo.placeholder = t("Ej.: Rediseño de la web");
    var caja = el("div", "f-box"); caja.appendChild(titulo); campo("Título", caja, "pj-f-titulo");
    var desc = el("textarea", "tarjeta-area"); desc.id = "pj-f-desc"; desc.rows = 3; desc.maxLength = 1000; campo("Descripción", desc, "pj-f-desc");
    var cont = el("div", "tarjeta-cont"); f.appendChild(cont);
    function pc() { cont.textContent = desc.value.length + " / 1000"; } desc.addEventListener("input", pc);

    // Tipo de proyecto: icono + nombre (como una etiqueta)
    var tipos = (edit && Array.isArray(edit.tipos) ? edit.tipos : []).filter(tipoValido).map(function (x) { return { nombre: x.nombre, icono: x.icono }; });
    var tipo = { nombre: "", icono: "plataforma" };   // el que se está preparando para añadir
    var tFila = el("div", "pj-ed-tipo"), tIco = el("button", "pj-ed-ico"); tIco.type = "button"; tIco.setAttribute("aria-label", t("Elegir icono")); tIco.title = t("Elegir icono");
    var tNom = el("input", "f-input"); tNom.id = "pj-f-tipo"; tNom.maxLength = 30; tNom.value = tipo.nombre; tNom.placeholder = t("Ej.: Plataforma, Web, Juego…");
    tNom.addEventListener("input", function () { tipo.nombre = tNom.value; });
    var tAdd = el("button", "btn secondary pj-tipo-add"); tAdd.type = "button"; tAdd.append(svg("M12 5v14M5 12h14"), el("span", "", t("Añadir tipo")));
    var tLista = el("div", "pj-ed-tipos");
    var tPick = el("div", "pj-picker"); tPick.hidden = true; tPick.setAttribute("role", "group"); tPick.setAttribute("aria-label", t("Iconos de ejemplo"));
    var tArch = el("input"); tArch.type = "file"; tArch.accept = ".ico,image/x-icon,image/vnd.microsoft.icon,image/png"; tArch.className = "sr-only"; tArch.tabIndex = -1; tArch.setAttribute("aria-hidden", "true");
    function pintaTipos() {
      tLista.replaceChildren(); tAdd.disabled = tipos.length >= 8;
      tipos.forEach(function (x, i) {
        var c = tipoChip(x), q = el("button", "pj-tipo-quitar"); q.type = "button"; q.setAttribute("aria-label", t("Quitar tipo") + ": " + x.nombre); q.title = t("Quitar tipo"); q.appendChild(svg("M6 6l12 12M18 6L6 18"));
        q.addEventListener("click", function () { tipos.splice(i, 1); pintaTipos(); }); c.appendChild(q); tLista.appendChild(c);
      });
    }
    // Añade el tipo preparado; devuelve false si no había nombre
    function añadeTipo() {
      var n = tipo.nombre.trim(); if (!n) return false;
      if (tipos.length < 8 && !tipos.some(function (x) { return x.nombre.toLowerCase() === n.toLowerCase(); })) tipos.push({ nombre: n, icono: tipo.icono });
      tipo = { nombre: "", icono: "plataforma" }; tNom.value = ""; pintaTipo(); pintaTipos(); return true;
    }
    function pintaTipo() {
      tIco.replaceChildren(iconoNodo(tipo.icono)); tPick.replaceChildren();
      TCLAVES.forEach(function (k) {
        var b = el("button", "pj-pick"); b.type = "button"; b.title = t(NOMBRES_TIPO[k]); b.setAttribute("aria-label", t(NOMBRES_TIPO[k])); b.setAttribute("aria-pressed", String(tipo.icono === k)); b.appendChild(svg(TICONOS[k]));
        b.addEventListener("click", function () { tipo.icono = k; if (!tNom.value.trim()) { tNom.value = t(NOMBRES_TIPO[k]); tipo.nombre = tNom.value; } tPick.hidden = true; tIco.setAttribute("aria-expanded", "false"); pintaTipo(); });
        tPick.appendChild(b);
      });
      var up = el("button", "btn secondary pj-subir"); up.type = "button"; up.appendChild(svg("M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14")); up.appendChild(el("span", "", t("Subir un icono (.ico)")));
      up.addEventListener("click", function () { tArch.click(); }); tPick.appendChild(up);
    }
    tIco.addEventListener("click", function () { tPick.hidden = !tPick.hidden; tIco.setAttribute("aria-expanded", String(!tPick.hidden)); });
    tAdd.addEventListener("click", function () { añadeTipo(); tNom.focus(); });
    tNom.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); añadeTipo(); } });
    tArch.addEventListener("change", function () {
      var fl = tArch.files && tArch.files[0]; tArch.value = ""; if (!fl) return;
      if (!(/^image\/(x-icon|vnd\.microsoft\.icon|png)$/.test(fl.type) || /\.(ico|png)$/i.test(fl.name))) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
      if (fl.size > 100 * 1024) { error.textContent = t("El icono es demasiado grande (máx. 100 KB)."); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var d = String(fr.result), ty = /\.ico$/i.test(fl.name) ? "image/x-icon" : (fl.type === "image/vnd.microsoft.icon" ? "image/vnd.microsoft.icon" : fl.type || "image/png");
        d = d.replace(/^data:[^;,]*/, "data:" + ty);
        if (!RE_ICO.test(d)) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
        error.textContent = ""; tipo.icono = d; tPick.hidden = true; pintaTipo();
      };
      fr.readAsDataURL(fl);
    });
    tFila.append(tIco, tNom, tAdd); campo("Tipos de proyecto", tFila, "pj-f-tipo"); f.append(tPick, tLista, tArch); pintaTipo(); pintaTipos();
    var fecha = el("input", "f-input"); fecha.type = "date"; fecha.id = "pj-f-fecha"; fecha.min = "2000-01-01"; fecha.max = "2100-12-31"; fecha.value = edit && edit.fecha_fin ? edit.fecha_fin : "";
    var fcaja = el("div", "pj-ed-fecha"); var fq = el("button", "btn secondary", t("Quitar fecha")); fq.type = "button"; fq.hidden = !fecha.value;
    fecha.addEventListener("input", function () { fq.hidden = !fecha.value; }); fq.addEventListener("click", function () { fecha.value = ""; fq.hidden = true; });
    fcaja.append(fecha, fq); campo("Fecha aproximada de finalización", fcaja, "pj-f-fecha");
    var imagen = edit && edit.imagen && RE_IMG.test(edit.imagen) ? edit.imagen : "";
    f.appendChild(el("div", "f-label", t("Imagen")));
    var imgFila = el("div", "pj-ed-imgfila"), imgVista = el("div", "pj-ed-imgvista");
    var imgElegir = el("button", "btn secondary"); imgElegir.type = "button"; imgElegir.append(svg("M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"), el("span", "", t("Elegir imagen")));
    var imgQuitar = el("button", "btn secondary"); imgQuitar.type = "button"; imgQuitar.textContent = t("Quitar imagen");
    var imgArchivo = el("input"); imgArchivo.type = "file"; imgArchivo.accept = "image/png,image/jpeg,image/webp,image/gif"; imgArchivo.className = "sr-only"; imgArchivo.tabIndex = -1; imgArchivo.setAttribute("aria-hidden", "true");
    var aj = ajuste(edit && edit.ajuste);
    var imgCtl = el("div", "pj-ed-zoom"), zr = el("input", "pj-rango"); zr.type = "range"; zr.min = "100"; zr.max = "300"; zr.step = "1"; zr.setAttribute("aria-label", t("Zoom de la imagen"));
    var zt = el("span", "pj-ed-pcts"); imgCtl.append(el("span", "nota", t("Zoom")), zr, zt);
    var imgEl = null;
    function sync() { zr.value = String(aj.zoom); zr.style.setProperty("--v", ((aj.zoom - 100) / 2) + "%"); zt.textContent = Math.round(aj.zoom) + "%"; if (imgEl) ajustar(imgEl.firstChild, aj); }
    function pintaImg() {
      imgVista.replaceChildren(); imgEl = null;
      if (imagen) { imgEl = imgNodo(imagen, "pj-ed-img", aj); imgVista.appendChild(imgEl); imgVista.classList.add("pj-ed-mover"); imgVista.title = t("Arrastra para acomodar la imagen"); }
      else { imgVista.classList.remove("pj-ed-mover"); imgVista.removeAttribute("title"); imgVista.appendChild(el("span", "nota", t("Sin imagen"))); }
      imgQuitar.hidden = !imagen; imgCtl.hidden = !imagen; sync();
    }
    var arr = null;
    imgVista.addEventListener("pointerdown", function (ev) { if (!imagen) return; arr = { x: ev.clientX, y: ev.clientY, ax: aj.x, ay: aj.y }; try { imgVista.setPointerCapture(ev.pointerId); } catch (e) {} ev.preventDefault(); });
    imgVista.addEventListener("pointermove", function (ev) {
      if (!arr) return; var r = imgVista.getBoundingClientRect(), k = aj.zoom / 100;
      // mover la imagen con el cursor: el punto visible se desplaza al revés
      aj.x = Math.max(0, Math.min(100, arr.ax - (ev.clientX - arr.x) / (r.width * Math.max(k - 1, .35)) * 100));
      aj.y = Math.max(0, Math.min(100, arr.ay - (ev.clientY - arr.y) / (r.height * Math.max(k - 1, .35)) * 100)); sync();
    });
    function suelta() { arr = null; } imgVista.addEventListener("pointerup", suelta); imgVista.addEventListener("pointercancel", suelta);
    imgVista.addEventListener("wheel", function (ev) { if (!imagen) return; ev.preventDefault(); aj.zoom = Math.max(100, Math.min(300, aj.zoom - ev.deltaY * .2)); sync(); }, { passive: false });
    zr.addEventListener("input", function () { aj.zoom = Number(zr.value); sync(); });
    imgVista.tabIndex = 0;
    imgVista.addEventListener("keydown", function (ev) { if (!imagen) return; var d = { ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[ev.key]; if (!d) return; ev.preventDefault(); aj.x = Math.max(0, Math.min(100, aj.x + d[0])); aj.y = Math.max(0, Math.min(100, aj.y + d[1])); sync(); });
    imgElegir.addEventListener("click", function () { imgArchivo.click(); });
    imgQuitar.addEventListener("click", function () { imagen = ""; aj = ajuste(); pintaImg(); });
    imgArchivo.addEventListener("change", function () {
      var fl = imgArchivo.files && imgArchivo.files[0]; imgArchivo.value = ""; if (!fl) return;
      if (!/^image\/(png|jpeg|webp|gif)$/.test(fl.type)) { error.textContent = A.textoError("imagen"); return; }
      reducir(fl).then(function (d) { error.textContent = ""; imagen = d; aj = ajuste(); pintaImg(); }, function () { error.textContent = A.textoError("imagen"); });
    });
    imgFila.append(imgVista, el("div", "pj-ed-imgbtn")); imgFila.lastChild.append(imgElegir, imgQuitar);
    f.append(imgFila, imgCtl, imgArchivo); pintaImg();

    f.appendChild(el("div", "f-label", t("Categoría")));
    var seg = el("div", "me-seg pj-cat"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", t("Categoría"));
    ["en_proceso", "pendiente", "en_pausa", "completado"].forEach(function (k) {
      var b = el("button", "", t(CATS[k])); b.type = "button"; b.setAttribute("data-cat", k); b.setAttribute("aria-pressed", String(k === categoria));
      b.addEventListener("click", function () { categoria = k; Array.prototype.forEach.call(seg.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); });
      seg.appendChild(b);
    });
    f.appendChild(seg);

    f.appendChild(el("div", "f-label", t("Etapas")));
    var lista = el("div", "pj-ed-lista"); f.appendChild(lista);
    var add = el("button", "btn secondary pj-add"); add.type = "button"; add.append(svg("M12 5v14M5 12h14"), el("span", "", t("Añadir etapa"))); f.appendChild(add);
    var archivo = el("input"); archivo.type = "file"; archivo.accept = ".ico,image/x-icon,image/vnd.microsoft.icon,image/png"; archivo.className = "sr-only"; archivo.tabIndex = -1; archivo.setAttribute("aria-hidden", "true"); f.appendChild(archivo);
    var destinoIco = null;
    archivo.addEventListener("change", function () {
      var fl = archivo.files && archivo.files[0]; archivo.value = ""; var e = destinoIco; destinoIco = null; if (!fl || !e) return;
      var okTipo = /^image\/(x-icon|vnd\.microsoft\.icon|png)$/.test(fl.type) || /\.(ico|png)$/i.test(fl.name);
      if (!okTipo) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
      if (fl.size > 100 * 1024) { error.textContent = t("El icono es demasiado grande (máx. 100 KB)."); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var d = String(fr.result), tipo = /\.ico$/i.test(fl.name) ? "image/x-icon" : (fl.type === "image/vnd.microsoft.icon" ? "image/vnd.microsoft.icon" : fl.type || "image/png");
        d = d.replace(/^data:[^;,]*/, "data:" + tipo);
        if (!RE_ICO.test(d)) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
        error.textContent = ""; e.icono = d; pintaEtapas();
      };
      fr.onerror = function () { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); };
      fr.readAsDataURL(fl);
    });

    var abiertoPicker = null;   // índice de la etapa cuyo selector de icono está abierto
    function pintaEtapas() {
      lista.replaceChildren(); add.disabled = etapas.length >= 20;
      if (!etapas.length) lista.appendChild(el("p", "nota pj-ed-vacio", t("Sin etapas todavía. Añade las que quieras: nombre, progreso e icono.")));
      etapas.forEach(function (e, i) {
        var fila = el("div", "pj-ed-et");
        var ib = el("button", "pj-ed-ico"); ib.type = "button"; ib.setAttribute("aria-label", t("Elegir icono")); ib.title = t("Elegir icono"); ib.setAttribute("aria-expanded", String(abiertoPicker === i)); ib.appendChild(iconoNodo(e.icono));
        ib.addEventListener("click", function () { abiertoPicker = abiertoPicker === i ? null : i; pintaEtapas(); });
        var nom = el("input", "f-input pj-ed-nom"); nom.maxLength = 40; nom.value = e.nombre; nom.placeholder = t("Nombre de la etapa"); nom.setAttribute("aria-label", t("Nombre de la etapa"));
        nom.addEventListener("input", function () { e.nombre = nom.value; });
        var sel = el("select", "f-input pj-ed-cat"); sel.setAttribute("aria-label", t("Categoría de la etapa"));
        Object.keys(CATS).forEach(function (k) { var o = el("option", "", t(CATS[k])); o.value = k; sel.appendChild(o); });
        sel.value = e.categoria; sel.addEventListener("change", function () { e.categoria = sel.value; });
        var pr = el("div", "pj-ed-prog");
        var rg = el("input", "pj-rango"); rg.type = "range"; rg.min = "0"; rg.max = "100"; rg.step = "1"; rg.value = String(e.progreso); rg.setAttribute("aria-label", t("Progreso"));
        var num = el("input", "f-input pj-ed-pct"); num.type = "text"; num.inputMode = "numeric"; num.maxLength = 3; num.value = String(e.progreso); num.setAttribute("aria-label", t("Progreso (%)"));
        rg.style.setProperty("--v", e.progreso + "%");
        function poner(v) { e.progreso = v; rg.value = String(v); rg.style.setProperty("--v", v + "%"); }
        rg.addEventListener("input", function () { poner(Number(rg.value)); num.value = String(e.progreso); });
        num.addEventListener("input", function () { var d = num.value.replace(/\D/g, "").slice(0, 3); if (d !== num.value) num.value = d; if (d !== "") { if (Number(d) > 100) { d = "100"; num.value = d; } poner(Number(d)); } });
        num.addEventListener("blur", function () { num.value = String(e.progreso); });
        num.addEventListener("keydown", function (ev) { if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); poner(Math.max(0, Math.min(100, e.progreso + (ev.key === "ArrowUp" ? 1 : -1)))); num.value = String(e.progreso); } });
        pr.append(rg, num, el("span", "pj-ed-pcts", "%"));
        var del = el("button", "panel-icono pj-ed-del"); del.type = "button"; del.setAttribute("aria-label", t("Quitar etapa")); del.title = t("Quitar etapa"); del.appendChild(svg("M6 6l12 12M18 6L6 18"));
        del.addEventListener("click", function () { etapas.splice(i, 1); abiertoPicker = null; pintaEtapas(); });
        var imp = el("label", "pj-ed-imp"); var ic2 = el("input"); ic2.type = "checkbox"; ic2.checked = !!e.importante;
        ic2.addEventListener("change", function () { e.importante = ic2.checked; });
        imp.append(ic2, svg("M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z", "pj-estrella"), el("span", "", t("Etapa importante")));
        var sub = el("div", "pj-ed-sub"); sub.append(sel, pr, imp);
        fila.append(ib, nom, del, sub); lista.appendChild(fila);
        if (abiertoPicker === i) {
          var pk = el("div", "pj-picker"); pk.setAttribute("role", "group"); pk.setAttribute("aria-label", t("Iconos de ejemplo"));
          CLAVES.forEach(function (k) {
            var b = el("button", "pj-pick"); b.type = "button"; b.title = t(NOMBRES_ICONO[k]); b.setAttribute("aria-label", t(NOMBRES_ICONO[k])); b.setAttribute("aria-pressed", String(e.icono === k)); b.appendChild(svg(ICONOS[k]));
            b.addEventListener("click", function () { e.icono = k; abiertoPicker = null; pintaEtapas(); });
            pk.appendChild(b);
          });
          var up = el("button", "btn secondary pj-subir"); up.type = "button"; up.appendChild(svg("M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14")); up.appendChild(el("span", "", t("Subir un icono (.ico)")));
          up.addEventListener("click", function () { destinoIco = e; abiertoPicker = null; archivo.click(); });
          pk.appendChild(up); lista.appendChild(pk);
        }
      });
    }
    add.addEventListener("click", function () { if (etapas.length >= 20) return; etapas.push({ nombre: "", progreso: 0, icono: CLAVES[Math.min(etapas.length, CLAVES.length - 1) % CLAVES.length], categoria: "pendiente", importante: false }); abiertoPicker = null; pintaEtapas(); var ins = lista.querySelectorAll(".pj-ed-nom"); if (ins.length) ins[ins.length - 1].focus(); });

    var error = el("p", "f-error"); error.setAttribute("role", "alert");
    var ok = el("button", "btn", t(edit ? "Guardar" : "Crear")); ok.type = "submit";
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, ok); f.append(error, fila);

    if (edit) { titulo.value = edit.titulo; desc.value = edit.descripcion || ""; }
    pc(); pintaEtapas();
    var tj = window.Tarjeta.abrir(edit ? "Editar proyecto" : "Nuevo proyecto", f, titulo);
    tj.nodo.classList.add("pj-tarjeta");
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault(); error.textContent = "";
      var ti = titulo.value.trim();
      if (!ti) { error.textContent = A.textoError("titulo_vacio"); titulo.focus(); return; }
      for (var i = 0; i < etapas.length; i++) if (!etapas[i].nombre.trim()) { error.textContent = t("Ponle un nombre a todas las etapas."); var ins = lista.querySelectorAll(".pj-ed-nom"); if (ins[i]) ins[i].focus(); return; }
      var datos = etapas.map(function (e) { return { nombre: e.nombre.trim(), progreso: e.progreso, icono: e.icono, categoria: e.categoria, importante: !!e.importante }; });
      añadeTipo(); var tipoEnvio = tipos.slice();
      ok.disabled = true;
      (edit ? A.editarProyecto(edit.id, ti, desc.value.trim(), categoria, datos, imagen, aj, fecha.value, tipoEnvio) : A.crearProyecto(ti, desc.value.trim(), categoria, datos, imagen, aj, fecha.value, tipoEnvio)).then(function (r) {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; cargar(true);
      }, function () { ok.disabled = false; error.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Cuándo cargar ----------
  function visible() { return !vista.hidden; }
  function alMostrar() { if (visible()) cargar(true); }
  window.addEventListener("hashchange", function () { setTimeout(alMostrar, 0); });
  setInterval(function () { if (visible() && !document.hidden && !document.querySelector(".pj-form")) cargar(false); }, 3000);
  alMostrar();
})();
