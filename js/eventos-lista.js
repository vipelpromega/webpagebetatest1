// Eventos → Eventos: tarjetas como las de la lista vertical de Temporizadores, con título, descripción, imagen con degradado de
// transparencia, categoría y fechas de inicio y fin (con hora). Los ve cualquier cuenta; solo fundadores y @yauyo crean, editan o borran.
(function () {
  "use strict";
  var A = window.Auth, vista = document.getElementById("vista-eventos");
  if (!A || !vista || !document.getElementById("ev-lista")) return;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  var SVG = "http://www.w3.org/2000/svg";
  function svg(d, cls) { var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); d.split("|").forEach(function (x) { var p = document.createElementNS(SVG, "path"); p.setAttribute("d", x); s.appendChild(p); }); return s; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  var RE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var RE_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  var CATS = { proximamente: "Próximamente", en_curso: "En curso", finalizado: "Finalizado", en_desarrollo: "En desarrollo", planificacion: "Planificación", en_evaluacion: "En evaluación", suspendido: "Suspendido" };
  var ICONOS = {
    proximamente: "M12 7v5l3 2|M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", en_curso: "M8 5.5v13l11-6.5z", en_desarrollo: "M8.5 7L3.5 12l5 5|M15.5 7l5 5-5 5|M13.5 5l-3 14",
    planificacion: "M9 4h6v3H9z|M7 5.5H5.5V20h13V5.5H17|M8.5 12h7M8.5 16h5", en_evaluacion: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z|M16.5 16.5L21 21",
    suspendido: "M9 5v14M15 5v14", finalizado: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z|M8 12.5l3 3 5-6"
  };
  // Iconos de ejemplo para el título del evento
  var ICONOS_EV = {
    estrella: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z", bandera: "M6 21V4|M6 5h11l-2 4 2 4H6", calendario: "M4 6h16v14H4z|M4 10h16M8 3v4M16 3v4",
    campana: "M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z|M10 20a2 2 0 0 0 4 0", regalo: "M4 11h16v9H4z|M3 8h18v3H3z|M12 8v12|M12 8c-3 0-4.5-4 -1.5-4 1.5 0 1.5 2 1.5 4 0-2 0-4 1.5-4 3 0 1.5 4-1.5 4",
    trofeo: "M8 4h8v5a4 4 0 0 1-8 0z|M8 6H4v1a3 3 0 0 0 3 3M16 6h4v1a3 3 0 0 1-3 3|M12 13v4M8.5 20h7", cohete: "M12 3c3 2 5 6 4 11l-4 3-4-3c-1-5 1-9 4-11z|M9 17l-3 3M15 17l3 3|M12 9.5h.01",
    corazon: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z", musica: "M9 18V6l10-2v12|M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
    camara: "M4 8h3l1.5-2h7L17 8h3v11H4z|M12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z", usuarios: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14a6 6 0 0 1 3 6",
    megafono: "M4 10v4h3l7 4V6L7 10z|M17 9a4 4 0 0 1 0 6"
  };
  var CLAVES_EV = Object.keys(ICONOS_EV), NOMBRES_EV = { estrella: "Estrella", bandera: "Bandera", calendario: "Calendario", campana: "Campana", regalo: "Regalo", trofeo: "Trofeo", cohete: "Cohete", corazon: "Corazón", musica: "Música", camara: "Cámara", usuarios: "Personas", megafono: "Megáfono" };
  var RE_ICO = /^data:image\/(x-icon|vnd\.microsoft\.icon|png);base64,[A-Za-z0-9+\/=]+$/;
  function iconoEv(ico, cls) {
    if (ICONOS_EV[ico]) return svg(ICONOS_EV[ico], cls || "ev-ico");
    if (RE_ICO.test(ico || "")) { var i = document.createElement("img"); i.className = cls || "ev-ico"; i.alt = ""; i.draggable = false; i.src = ico; return i; }
    return null;
  }
  function chip(cat) { var c = el("span", "ev-chip ev-chip-" + cat); c.appendChild(svg(ICONOS[cat], "ev-chip-ico")); c.appendChild(el("span", "", t(CATS[cat]))); return c; }
  var ORDEN = ["proximamente", "en_curso", "en_desarrollo", "planificacion", "en_evaluacion", "suspendido", "finalizado"];
  var items = [], puedeCrear = false, filtro = "todos", huella = "", cargando = false, detalleAbierto = null;

  // ---------- Fechas ----------
  function fechaHora(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    var loc = window.I18n && window.I18n.locale ? window.I18n.locale() : "es-ES";
    try { return d.toLocaleString(loc, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) { return d.toLocaleString(); }
  }
  function soloFecha(iso) { var d = new Date(iso); return isNaN(d) ? "" : pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear(); }
  function aLocal(iso) { var d = new Date(iso); return isNaN(d) ? { f: "", h: "" } : { f: d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()), h: pad(d.getHours()) + ":" + pad(d.getMinutes()) }; }
  function deLocal(f, h) { var p = (f || "").split("-").map(Number), q = (h || "").split(":").map(Number); if (p.length < 3 || q.length < 2 || p.some(isNaN) || q.some(isNaN)) return null; var d = new Date(p[0], p[1] - 1, p[2], q[0], q[1], 0); return isNaN(d) ? null : d; }

  // ---------- Imagen (encuadre y degradado) ----------
  function ajuste(a) { a = a || {}; function n(v, d, lo, hi) { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; } return { x: n(a.x, 50, 0, 100), y: n(a.y, 50, 0, 100), zoom: n(a.zoom, 100, 100, 300), giro: n(a.giro, 0, 0, 359) }; }
  // Desplazamiento vertical máximo (px) que deja la imagen girada y ampliada cubriendo todo el recuadro
  function holguraY(w, h, giro, zoom) {
    var th = giro * Math.PI / 180, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th)), R = Math.hypot(w, h) * zoom / 2;
    var A = (w * c + h * s) / 2, B = (w * s + h * c) / 2, m = Infinity;
    if (s > 1e-6) m = Math.min(m, (R - A) / s); if (c > 1e-6) m = Math.min(m, (R - B) / c);
    return Math.max(0, m === Infinity ? 0 : m);
  }
  function calcY(i) {
    var w = i.parentNode, a = i._aj; if (!w || !a) return;
    var sm = holguraY(w.clientWidth, w.clientHeight, a.giro, a.zoom / 100); i._smax = sm;
    i.style.setProperty("--dy", ((50 - a.y) / 50 * sm).toFixed(1) + "px");
  }
  function ajustar(i, a) {
    a = ajuste(a); i._aj = a; i.style.objectPosition = a.x + "% 50%";
    i.style.setProperty("--zoom", String(a.zoom / 100)); i.style.setProperty("--giro", a.giro + "deg"); calcY(i);
    if (!i._ro && window.ResizeObserver && i.parentNode) { i._ro = new ResizeObserver(function () { calcY(i); }); i._ro.observe(i.parentNode); }
  }
  function imgNodo(src, cls, aj) { var w = el("div", cls), i = document.createElement("img"); i.className = "ev-i"; i.alt = ""; i.decoding = "async"; i.draggable = false; i.src = src; w.appendChild(i); ajustar(i, aj); return w; }
  function reducir(fl) {
    return new Promise(function (res, rej) {
      var fr = new FileReader(); fr.onerror = function () { rej(); };
      fr.onload = function () {
        var im = new Image(); im.onerror = function () { rej(); };
        im.onload = function () {
          var k = Math.min(1, 720 / im.naturalWidth), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
          var c = document.createElement("canvas"); c.width = w; c.height = h; var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
          var q = 0.8, d = c.toDataURL("image/jpeg", q);
          while (d.length > 240000 && q > 0.3) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
          if (d.length > 240000 || !RE_IMG.test(d)) rej(); else res(d);
        };
        im.src = String(fr.result);
      };
      fr.readAsDataURL(fl);
    });
  }

  function ordenar() { items.sort(function (a, b) { var x = a.inicio ? new Date(a.inicio).getTime() : -Infinity, y = b.inicio ? new Date(b.inicio).getTime() : -Infinity; return y - x; }); }

  // ---------- Tarjeta de la lista ----------
  function tarjeta(ev) {
    var cat = CATS[ev.categoria] ? ev.categoria : "proximamente";
    var c = el("article", "ev-card ev-c-" + cat); c.tabIndex = 0; c.setAttribute("role", "button"); c.setAttribute("aria-label", ev.titulo);
    if (ev.imagen && RE_IMG.test(ev.imagen)) { c.classList.add("ev-con-img"); c.appendChild(imgNodo(ev.imagen, "ev-fondo", ev.ajuste)); }
    var cont = el("div", "ev-cont");
    var tt = el("span", "ev-titulo"), ic = iconoEv(ev.icono); if (ic) { ic.classList.add("ev-tit-ico"); tt.appendChild(ic); } tt.appendChild(el("span", "ev-tit-txt", ev.titulo)); cont.appendChild(tt);
    if (ev.descripcion) cont.appendChild(el("span", "ev-desc", ev.descripcion));
    c.appendChild(cont);
    c.appendChild(chip(cat));
    if (ev.inicio && ev.fin) { var rg = el("span", "ev-rango", soloFecha(ev.inicio) + " - " + soloFecha(ev.fin)); rg.title = t("Inicio:") + " " + fechaHora(ev.inicio) + " · " + t("Fin:") + " " + fechaHora(ev.fin); c.appendChild(rg); }
    c.addEventListener("click", function () { abrirDetalle(ev); });
    c.addEventListener("keydown", function (e) { if (e.target === c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirDetalle(ev); } });
    c.addEventListener("contextmenu", function (e) { if (!puedeCrear) { cerrarMenu(); return; } e.preventDefault(); abrirMenu(e, ev); });
    return c;
  }
  function pintar() {
    var lista = $("ev-lista"); lista.replaceChildren();
    var vis = items.filter(function (x) { return filtro === "todos" || x.categoria === filtro; });
    vis.forEach(function (x) { lista.appendChild(tarjeta(x)); });
    var cu = { todos: items.length }; items.forEach(function (x) { cu[x.categoria] = (cu[x.categoria] || 0) + 1; }); ORDEN.forEach(function (k) { cu[k] = cu[k] || 0; }); if (filtroUI) filtroUI.contar(cu);
    var vacio = $("ev-vacio"); vacio.hidden = vis.length > 0;
    vacio.textContent = items.length && !vis.length ? t("No hay eventos en esta categoría.") : t("Todavía no hay eventos.");
  }
  function aviso(r) { A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4500, texto: A.textoError(r && r.error) }); }

  // ---------- Detalle ----------
  function abrirDetalle(ev) {
    var d = el("div", "ev-det"), tj = null;
    function llenar() {
      d.replaceChildren(); var cat = CATS[ev.categoria] ? ev.categoria : "proximamente";
      if (ev.imagen && RE_IMG.test(ev.imagen)) d.appendChild(imgNodo(ev.imagen, "ev-det-img", ev.ajuste));
      var cab = el("div", "ev-det-cab"); cab.appendChild(chip(cat)); d.appendChild(cab);
      var fs = el("div", "ev-det-fechas");
      [["Inicio:", ev.inicio], ["Fin:", ev.fin]].forEach(function (p) { var b = el("div", "ev-det-f"); b.append(el("span", "nota", t(p[0]).replace(/:$/, "")), el("strong", "", fechaHora(p[1]))); fs.appendChild(b); });
      if (ev.inicio && ev.fin) d.appendChild(fs);
      d.appendChild(el("h3", "pj-det-h", t("Descripción")));
      d.appendChild(el("p", "ev-det-desc" + (ev.descripcion ? "" : " nota"), ev.descripcion || t("Sin descripción.")));
      var cerrar = el("button", "btn secondary", t("Cerrar")); cerrar.type = "button"; cerrar.addEventListener("click", function () { tj.cerrar(); });
      var fila = el("div", "clave-botones"); fila.appendChild(cerrar);
      if (puedeCrear) { var ed = el("button", "btn", t("Editar")); ed.type = "button"; ed.addEventListener("click", function () { var x = ev; tj.cerrar(); setTimeout(function () { abrirEditor(x); }, 220); }); fila.appendChild(ed); }
      d.appendChild(fila);
    }
    llenar();
    tj = window.Tarjeta.abrir(ev.titulo, d, d.querySelector(".clave-botones .btn"), function () { if (detalleAbierto && detalleAbierto.tj === tj) detalleAbierto = null; });
    tj.nodo.classList.add("pj-tarjeta", "pj-tarjeta-det");
    detalleAbierto = { id: ev.id, tj: tj, actualizar: function (n) { ev = n; llenar(); } };
  }

  // ---------- Menú del clic derecho ----------
  var menu = null;
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }
  function confirmarBorrado(ev) {
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", t("Se borrará para todos y no se puede deshacer.") + " «" + ev.titulo + "»"));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var si = el("button", "btn danger", t("Borrar")); si.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, si); cont.append(err, fila);
    var tj = window.Tarjeta.abrir("¿Borrar este evento?", cont, no);
    no.addEventListener("click", tj.cerrar);
    si.addEventListener("click", function () {
      si.disabled = true;
      A.borrarEvento(ev.id).then(function (r) {
        if (!r || !r.ok) { si.disabled = false; err.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; cargar(true);
      }, function () { si.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }
  function abrirMenu(e, ev) {
    cerrarMenu();
    var m = el("div", "tz-menu"); m.setAttribute("role", "menu");
    function op(txt, icono, fn, peligro) {
      var b = el("button", "tz-menu-op" + (peligro ? " peligro" : "")); b.type = "button"; b.setAttribute("role", "menuitem");
      b.appendChild(svg(icono)); b.appendChild(el("span", "", t(txt))); b.addEventListener("click", function () { cerrarMenu(); fn(); }); m.appendChild(b); return b;
    }
    var primero = op("Editar", "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z|M13.5 6.5l4 4", function () { abrirEditor(ev); });
    op("Eliminar", "M4 7h16|M9 7V4h6v3|M6.5 7l1 13h9l1-13|M10 11v6M14 11v6", function () { confirmarBorrado(ev); }, true);
    document.body.appendChild(m); menu = m;
    var x = e.clientX || 20, y = e.clientY || 20;
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px"; m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    primero.focus();
  }
  document.addEventListener("pointerdown", function (e) { if (menu && !menu.contains(e.target)) cerrarMenu(); }, true);
  window.addEventListener("scroll", cerrarMenu, true); window.addEventListener("resize", cerrarMenu); window.addEventListener("blur", cerrarMenu);
  document.addEventListener("keydown", function (e) {
    if (!menu) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrarMenu(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var ops = Array.prototype.slice.call(menu.querySelectorAll("button")), i = ops.indexOf(document.activeElement); ops[(i + (e.key === "ArrowDown" ? 1 : ops.length - 1)) % ops.length].focus(); }
  }, true);

  // ---------- Crear / editar ----------
  function abrirEditor(edit) {
    var f = el("form", "tarjeta-form pj-form ev-form"); f.noValidate = true; f.autocomplete = "off";
    function campo(etq, nodo, id) { var l = el("label", "f-label", t(etq)); if (id) l.htmlFor = id; f.append(l, nodo); }
    var titulo = el("input", "f-input"); titulo.id = "ev-f-titulo"; titulo.maxLength = 80; titulo.placeholder = t("Ej.: Lanzamiento de la versión 2");
    var icono = edit && (ICONOS_EV[edit.icono] || RE_ICO.test(edit.icono || "")) ? edit.icono : "";
    var tFila = el("div", "ev-ed-titulo"), icoBtn = el("button", "pj-ed-ico ev-ed-icobtn"); icoBtn.type = "button"; icoBtn.setAttribute("aria-label", t("Icono del evento")); icoBtn.title = t("Icono del evento");
    var caja = el("div", "f-box"); caja.appendChild(titulo); tFila.append(icoBtn, caja); campo("Título", tFila, "ev-f-titulo");
    var icoPick = el("div", "pj-picker ev-ed-picker"); icoPick.hidden = true; icoPick.setAttribute("role", "group"); icoPick.setAttribute("aria-label", t("Iconos de ejemplo"));
    var icoArch = el("input"); icoArch.type = "file"; icoArch.accept = ".ico,image/x-icon,image/vnd.microsoft.icon,image/png"; icoArch.className = "sr-only"; icoArch.tabIndex = -1; icoArch.setAttribute("aria-hidden", "true");
    f.append(icoPick, icoArch);
    function pintaIco() {
      icoBtn.replaceChildren(); var n = iconoEv(icono); if (n) icoBtn.appendChild(n); else icoBtn.appendChild(svg("M12 5v14M5 12h14")); icoBtn.classList.toggle("vacio", !n);
      icoPick.replaceChildren();
      CLAVES_EV.forEach(function (k) { var b = el("button", "pj-pick"); b.type = "button"; b.title = t(NOMBRES_EV[k]); b.setAttribute("aria-label", t(NOMBRES_EV[k])); b.setAttribute("aria-pressed", String(icono === k)); b.appendChild(svg(ICONOS_EV[k]));
        b.addEventListener("click", function () { icono = k; icoPick.hidden = true; pintaIco(); }); icoPick.appendChild(b); });
      var up = el("button", "btn secondary pj-subir"); up.type = "button"; up.append(svg("M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"), el("span", "", t("Subir un icono (.ico)"))); up.addEventListener("click", function () { icoArch.click(); }); icoPick.appendChild(up);
      var sin = el("button", "btn secondary ev-sin-ico"); sin.type = "button"; sin.textContent = t("Sin icono"); sin.disabled = !icono; sin.addEventListener("click", function () { icono = ""; icoPick.hidden = true; pintaIco(); }); icoPick.appendChild(sin);
    }
    icoBtn.addEventListener("click", function () { icoPick.hidden = !icoPick.hidden; icoBtn.setAttribute("aria-expanded", String(!icoPick.hidden)); });
    icoArch.addEventListener("change", function () {
      var fl = icoArch.files && icoArch.files[0]; icoArch.value = ""; if (!fl) return;
      if (!(/^image\/(x-icon|vnd\.microsoft\.icon|png)$/.test(fl.type) || /\.(ico|png)$/i.test(fl.name))) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
      if (fl.size > 100 * 1024) { error.textContent = t("El icono es demasiado grande (máx. 100 KB)."); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var d = String(fr.result), ty = /\.ico$/i.test(fl.name) ? "image/x-icon" : (fl.type === "image/vnd.microsoft.icon" ? "image/vnd.microsoft.icon" : fl.type || "image/png");
        d = d.replace(/^data:[^;,]*/, "data:" + ty);
        if (!RE_ICO.test(d)) { error.textContent = t("Ese archivo no es un icono válido (usa ICO o PNG)."); return; }
        error.textContent = ""; icono = d; icoPick.hidden = true; pintaIco();
      };
      fr.readAsDataURL(fl);
    });
    var desc = el("textarea", "tarjeta-area"); desc.id = "ev-f-desc"; desc.rows = 3; desc.maxLength = 1000; campo("Descripción", desc, "ev-f-desc");
    var cont = el("div", "tarjeta-cont"); f.appendChild(cont);
    function pc() { cont.textContent = desc.value.length + " / 1000"; } desc.addEventListener("input", pc);

    var categoria = edit && CATS[edit.categoria] ? edit.categoria : "proximamente";
    var sel = el("select", "f-input"); sel.id = "ev-f-cat";
    ORDEN.forEach(function (k) { var o = el("option", "", t(CATS[k])); o.value = k; sel.appendChild(o); }); sel.value = categoria;
    sel.addEventListener("change", function () { categoria = sel.value; });
    var cs = el("div", "f-box"); cs.appendChild(sel); campo("Categoría", cs, "ev-f-cat");

    var ini = edit && edit.inicio ? aLocal(edit.inicio) : { f: "", h: "09:00" }, fin = edit && edit.fin ? aLocal(edit.fin) : { f: "", h: "18:00" };
    var sinF = el("label", "ev-sinfecha"), sinC = el("input"); sinC.type = "checkbox"; sinC.id = "ev-sinfecha"; sinC.checked = !!edit && !edit.inicio;
    sinF.append(sinC, el("span", "", t("Sin fecha (no poner ninguna fecha)"))); f.appendChild(sinF);
    function par(etq, id, v) {
      var fh = el("div", "tz-f-fila"), fe = el("input", "f-input"), ho = el("input", "f-input"); fe.type = "date"; fe.id = id + "-f"; fe.value = v.f; fe.min = "2000-01-01"; fe.max = "2100-12-31"; ho.type = "time"; ho.id = id + "-h"; ho.value = v.h;
      var c1 = el("div"), c2 = el("div"), b1 = el("div", "f-box"), b2 = el("div", "f-box"), l1 = el("label", "f-label", t(etq).replace(/:$/, "") + " — " + t("Fecha")), l2 = el("label", "f-label", t("Hora"));
      l1.htmlFor = fe.id; l2.htmlFor = ho.id; b1.appendChild(fe); b2.appendChild(ho); c1.append(l1, b1); c2.append(l2, b2); fh.append(c1, c2); f.appendChild(fh); return { f: fe, h: ho, fila: fh };
    }
    var pIni = par("Inicio:", "ev-ini", ini), pFin = par("Fin:", "ev-fin", fin);
    function pintaSin() { pIni.fila.hidden = pFin.fila.hidden = sinC.checked; } sinC.addEventListener("change", pintaSin); pintaSin();

    // Imagen con encuadre (arrastrar) y zoom
    var imagen = edit && edit.imagen && RE_IMG.test(edit.imagen) ? edit.imagen : "", aj = ajuste(edit && edit.ajuste), imgEl = null;
    f.appendChild(el("div", "f-label", t("Imagen")));
    var imgFila = el("div", "pj-ed-imgfila"), vistaI = el("div", "pj-ed-imgvista ev-ed-imgvista"), botones = el("div", "pj-ed-imgbtn");
    var elegir = el("button", "btn secondary"); elegir.type = "button"; elegir.append(svg("M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"), el("span", "", t("Elegir imagen")));
    var quitar = el("button", "btn secondary"); quitar.type = "button"; quitar.textContent = t("Quitar imagen");
    var arch = el("input"); arch.type = "file"; arch.accept = "image/png,image/jpeg,image/webp,image/gif"; arch.className = "sr-only"; arch.tabIndex = -1; arch.setAttribute("aria-hidden", "true");
    var zoomF = el("div", "pj-ed-zoom"), zr = el("input", "pj-rango"); zr.type = "range"; zr.min = "100"; zr.max = "300"; zr.step = "1"; zr.setAttribute("aria-label", t("Zoom de la imagen"));
    var zt = el("span", "pj-ed-pcts"); zoomF.append(el("span", "nota", t("Zoom")), zr, zt);
    var giroF = el("div", "pj-ed-zoom ev-ed-giro"), gr = el("input", "pj-rango"); gr.type = "range"; gr.min = "0"; gr.max = "359"; gr.step = "1"; gr.setAttribute("aria-label", t("Giro de la imagen"));
    var gt = el("span", "pj-ed-pcts"), g90 = el("button", "btn secondary ev-g90"); g90.type = "button"; g90.title = t("Girar 90°"); g90.setAttribute("aria-label", t("Girar 90°")); g90.appendChild(svg("M20 12a8 8 0 1 1-2.5-5.8|M20 4v5h-5"));
    giroF.append(el("span", "nota", t("Giro")), gr, gt, g90);
    function sync() { zr.value = String(aj.zoom); zr.style.setProperty("--v", ((aj.zoom - 100) / 2) + "%"); zt.textContent = Math.round(aj.zoom) + "%"; gr.value = String(aj.giro); gr.style.setProperty("--v", (aj.giro / 3.59) + "%"); gt.textContent = Math.round(aj.giro) + "°"; if (imgEl) ajustar(imgEl.firstChild, aj); }
    function pintaImg() {
      vistaI.replaceChildren(); imgEl = null;
      if (imagen) { imgEl = imgNodo(imagen, "ev-ed-img", aj); vistaI.appendChild(imgEl); vistaI.classList.add("pj-ed-mover"); vistaI.title = t("Arrastra para acomodar la imagen"); }
      else { vistaI.classList.remove("pj-ed-mover"); vistaI.removeAttribute("title"); vistaI.appendChild(el("span", "nota", t("Sin imagen"))); }
      quitar.hidden = !imagen; zoomF.hidden = !imagen; giroF.hidden = !imagen; sync();
    }
    var arr = null;
    vistaI.addEventListener("pointerdown", function (e) { if (!imagen) return; arr = { x: e.clientX, y: e.clientY, ax: aj.x, ay: aj.y }; try { vistaI.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    vistaI.addEventListener("pointermove", function (e) {
      if (!arr) return; var r = vistaI.getBoundingClientRect(), k = aj.zoom / 100, sm = imgEl && imgEl.firstChild._smax || 0;
      aj.x = Math.max(0, Math.min(100, arr.ax - (e.clientX - arr.x) / (r.width * Math.max(k - 1, .35)) * 100));
      if (sm > 1) aj.y = Math.max(0, Math.min(100, arr.ay - (e.clientY - arr.y) / sm * 50)); sync();
    });
    vistaI.addEventListener("pointerup", function () { arr = null; }); vistaI.addEventListener("pointercancel", function () { arr = null; });
    vistaI.addEventListener("wheel", function (e) { if (!imagen) return; e.preventDefault(); aj.zoom = Math.max(100, Math.min(300, aj.zoom - e.deltaY * .2)); sync(); }, { passive: false });
    zr.addEventListener("input", function () { aj.zoom = Number(zr.value); sync(); });
    gr.addEventListener("input", function () { aj.giro = Number(gr.value); sync(); });
    g90.addEventListener("click", function () { aj.giro = (Math.round(aj.giro / 90) * 90 + 90) % 360; sync(); });
    elegir.addEventListener("click", function () { arch.click(); });
    quitar.addEventListener("click", function () { imagen = ""; aj = ajuste(); pintaImg(); });
    arch.addEventListener("change", function () {
      var fl = arch.files && arch.files[0]; arch.value = ""; if (!fl) return;
      if (!/^image\/(png|jpeg|webp|gif)$/.test(fl.type)) { error.textContent = A.textoError("imagen"); return; }
      reducir(fl).then(function (d) { error.textContent = ""; imagen = d; aj = ajuste(); pintaImg(); }, function () { error.textContent = A.textoError("imagen"); });
    });
    botones.append(elegir, quitar); imgFila.append(vistaI, botones); f.append(imgFila, zoomF, giroF, arch);

    var error = el("p", "f-error"); error.setAttribute("role", "alert");
    var ok = el("button", "btn", t(edit ? "Guardar" : "Crear")); ok.type = "submit";
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, ok); f.append(error, fila);
    if (edit) { titulo.value = edit.titulo; desc.value = edit.descripcion || ""; }
    pc(); pintaImg(); pintaIco();
    var tj = window.Tarjeta.abrir(edit ? "Editar evento" : "Nuevo evento", f, titulo);
    tj.nodo.classList.add("pj-tarjeta");
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", function (e) {
      e.preventDefault(); error.textContent = "";
      var ti = titulo.value.trim();
      if (!ti) { error.textContent = A.textoError("titulo_vacio"); titulo.focus(); return; }
      var d1 = null, d2 = null;
      if (!sinC.checked) {
        d1 = deLocal(pIni.f.value, pIni.h.value); d2 = deLocal(pFin.f.value, pFin.h.value);
        if (!d1) { error.textContent = t("Elige la fecha y la hora de inicio."); pIni.f.focus(); return; }
        if (!d2) { error.textContent = t("Elige la fecha y la hora de fin."); pFin.f.focus(); return; }
        if (d2 < d1) { error.textContent = A.textoError("fecha_orden"); pFin.f.focus(); return; }
      }
      var datos = { titulo: ti, descripcion: desc.value.trim(), categoria: categoria, inicio: d1 ? d1.toISOString() : null, fin: d2 ? d2.toISOString() : null, imagen: imagen, ajuste: aj, icono: icono };
      ok.disabled = true;
      (edit ? A.editarEvento(edit.id, datos) : A.crearEvento(datos)).then(function (r) {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = A.textoError(r && r.error); return; }
        // se muestra al instante; después se confirma con el servidor
        var nuevo = Object.assign({}, edit || { id: r.id }, datos);
        items = items.filter(function (x) { return x.id !== nuevo.id; }); items.push(nuevo); ordenar(); pintar();
        if (detalleAbierto && detalleAbierto.id === nuevo.id) detalleAbierto.actualizar(nuevo);
        tj.cerrar(); cargar(true);
      }, function () { ok.disabled = false; error.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Carga (en tiempo real) ----------
  function cargar(forzar) {
    if (cargando) return Promise.resolve(); cargando = true;
    return A.listarEventos().then(function (r) {
      cargando = false;
      if (!r || !r.ok) { if (forzar) aviso(r); return; }
      puedeCrear = !!r.puede_crear; $("ev-nuevo").hidden = !puedeCrear;
      var nuevos = (r.items || []).filter(function (x) { return x && RE_ID.test(x.id); });
      var h = JSON.stringify([puedeCrear, nuevos]);
      if (h !== huella) {
        huella = h; items = nuevos; pintar();
        if (detalleAbierto) { var ya = nuevos.filter(function (x) { return x.id === detalleAbierto.id; })[0]; if (!ya) detalleAbierto.tj.cerrar(); else detalleAbierto.actualizar(ya); }
      }
    }, function () { cargando = false; });
  }
  var COLORES = { proximamente: "#d13438", en_curso: "#4fc3f7", en_desarrollo: "#8e5cf0", planificacion: "#f08c1a", en_evaluacion: "#2f5fe0", suspendido: "#6b7280", finalizado: "#2e9d5b" };
  var filtroUI = window.Filtro.crear($("ev-filtro"), [{ valor: "todos", texto: "Todas las categorías" }].concat(ORDEN.map(function (k) { return { valor: k, texto: CATS[k], color: COLORES[k] }; })), { etiqueta: "Filtrar por categoría", alCambiar: function (v) { filtro = v; pintar(); } });
  $("ev-nuevo").addEventListener("click", function () { abrirEditor(null); });
  function visible() { return !vista.hidden; }
  function alMostrar() { if (visible()) cargar(true); }
  window.addEventListener("hashchange", function () { setTimeout(alMostrar, 0); });
  setInterval(function () { if (visible() && !document.hidden && !document.querySelector(".ev-form")) cargar(false); }, 3000);
  alMostrar();
})();
