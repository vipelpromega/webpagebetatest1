// Eventos → Temporizadores: lista (cuadrícula o vertical), detalle a pantalla completa y tarjeta para crearlos.
// Los crean solo fundadores y @yauyo (lo decide el servidor); los ven todas las cuentas.
(function () {
  "use strict";
  var A = window.Auth;
  var $ = function (i) { return document.getElementById(i); };
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var RE_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var RE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var K_VISTA = "tz-vista";
  var SIN_MOV = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function limitar(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function imgValida(i) { return i && typeof i.d === "string" && RE_IMG.test(i.d); }
  function enfoque(i) { return limitar(Number(i) || 50, 0, 100) + "%"; }
  function ponerImagen(img, i) {
    img.src = i.d; img.alt = ""; img.decoding = "async";
    img.style.objectPosition = enfoque(i.x) + " " + enfoque(i.y);
  }

  // ---------- Tiempo ----------
  var desfase = 0; // hora del servidor − hora de este equipo (ms)
  function ahora() { return Date.now() + desfase; }
  function sumaMeses(f, m) {
    var d = new Date(f), dia = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + m);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }
  // Desglose en meses calendario, días, horas, minutos y segundos
  function desglose(fin, ya) {
    if (fin <= ya) return { m: 0, d: 0, h: 0, i: 0, s: 0, listo: true };
    var a = new Date(ya), b = new Date(fin);
    var m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    var p = sumaMeses(a, m);
    if (p > b) { m--; p = sumaMeses(a, m); }
    var r = Math.floor((fin - p.getTime()) / 1000);
    return { m: Math.max(0, m), d: Math.floor(r / 86400), h: Math.floor(r % 86400 / 3600), i: Math.floor(r % 3600 / 60), s: r % 60, listo: false };
  }
  function resumen(b) {
    if (b.listo) return t("Finalizó");
    var x = b.m > 0 ? b.m + "m " + b.d + "d" : b.d > 0 ? b.d + "d " + b.h + "h" : b.h > 0 ? b.h + "h " + b.i + "m" : b.i + "m " + b.s + "s";
    return t("Finaliza en:") + " " + x;
  }
  function fraccion(it, ya) {
    var ini = new Date(it.creado).getTime(), fin = new Date(it.fin).getTime();
    if (!(fin > ini)) return 0;
    return limitar((fin - ya) / (fin - ini), 0, 1);
  }
  function fechaLarga(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString(window.I18n && window.I18n.locale ? window.I18n.locale() : "es-ES", { dateStyle: "long", timeStyle: "short" });
  }

  // ---------- Estado ----------
  var tarjetas = [];      // { it, fin, num: {m,d,h,i,s}, resta, prog }
  var huella = "";
  var puedeCrear = false;
  var detalleActual = null; // { it, fin }
  var cargando = false;

  function relojHtml(cont, refs) {
    ["m", "d", "h", "i", "s"].forEach(function (u, k) {
      if (k) cont.appendChild(el("span", "tz-sep", ":"));
      var n = el("span", "tz-n", "00"); refs[u] = n; cont.appendChild(n);
    });
  }

  function crearTarjeta(it, k) {
    var li = el("li", "tz-item");
    var a = el("a", "tz-card"); a.href = "#temporizadores#" + it.id;
    var fin = new Date(it.fin).getTime();
    if (it.portada && imgValida(it.portada)) {
      var f = el("div", "tz-fondo"); var im = el("img"); ponerImagen(im, it.portada); f.appendChild(im); a.appendChild(f);
    }
    var cont = el("div", "tz-cont");
    var nombre = el("span", "tz-nombre", it.nombre);
    var reloj = el("div", "tz-reloj"); reloj.setAttribute("role", "timer");
    var refs = {}; relojHtml(reloj, refs);
    var resta = el("span", "tz-resta");
    cont.append(nombre, reloj, resta);
    var prog = el("div", "tz-prog"); prog.setAttribute("aria-hidden", "true");
    var barra = el("span"); prog.appendChild(barra);
    a.setAttribute("aria-label", it.nombre);
    a.append(cont, prog);
    li.appendChild(a);
    if (!SIN_MOV) li.style.animationDelay = Math.min(k, 12) * 40 + "ms";
    tarjetas.push({ it: it, fin: fin, num: refs, resta: resta, barra: barra, ultimo: "" });
    return li;
  }

  function pintarTarjeta(c, ya) {
    var b = desglose(c.fin, ya), clave = b.m + "." + b.d + "." + b.h + "." + b.i + "." + b.s + (b.listo ? "x" : "");
    if (clave === c.ultimo) return;
    c.ultimo = clave;
    c.num.m.textContent = pad(b.m); c.num.d.textContent = pad(b.d); c.num.h.textContent = pad(b.h); c.num.i.textContent = pad(b.i); c.num.s.textContent = pad(b.s);
    c.resta.textContent = resumen(b);
    c.barra.style.width = (fraccion(c.it, ya) * 100).toFixed(2) + "%";
    c.barra.parentNode.parentNode.classList.toggle("tz-fin", b.listo);
  }

  function pintarDetalle(ya) {
    if (!detalleActual) return;
    var b = desglose(detalleActual.fin, ya), d = $("tzd-reloj");
    ["m", "d", "h", "i", "s"].forEach(function (u) {
      var n = d.querySelector('[data-u="' + u + '"]'), v = pad(b[u]);
      if (n.textContent !== v) n.textContent = v;
    });
    $("tzd-prog").style.width = (fraccion(detalleActual.it, ya) * 100).toFixed(2) + "%";
    var f = $("tzd-fecha"), txt = b.listo ? t("Este temporizador ya terminó") : t("Finaliza el") + " " + fechaLarga(detalleActual.it.fin);
    if (f.textContent !== txt) f.textContent = txt;
    $("tz-detalle").classList.toggle("tz-fin", b.listo);
  }

  function tic() {
    var ya = ahora();
    for (var i = 0; i < tarjetas.length; i++) pintarTarjeta(tarjetas[i], ya);
    pintarDetalle(ya);
  }

  // ---------- Lista ----------
  function pintarLista(items) {
    var ul = $("tz-lista"), vacio = $("tz-vacio");
    tarjetas = [];
    ul.replaceChildren.apply(ul, items.map(crearTarjeta));
    vacio.hidden = items.length > 0;
    tic();
  }

  function cargar(forzar) {
    if (cargando) return Promise.resolve();
    cargando = true;
    return A.listarTemporizadores().then(function (r) {
      cargando = false;
      if (!r || !r.ok) { if (forzar) A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4000, texto: A.textoError(r && r.error) }); return; }
      if (r.ahora) { var s = new Date(r.ahora).getTime(); if (!isNaN(s)) desfase = s - Date.now(); }
      puedeCrear = !!r.puede_crear; $("tz-nuevo").hidden = !puedeCrear;
      var items = (r.items || []).filter(function (x) { return x && RE_ID.test(x.id); });
      var h = JSON.stringify(items.map(function (x) { return [x.id, x.nombre, x.fin, x.portada ? x.portada.d.length : 0]; }));
      if (h !== huella) { huella = h; pintarLista(items); }
    }, function () { cargando = false; });
  }

  function modoLista(m, guardar) {
    if (m !== "lista") m = "rejilla";
    var ul = $("tz-lista"); ul.classList.toggle("tz-rejilla", m === "rejilla"); ul.classList.toggle("tz-vertical", m === "lista");
    $("tz-v-rejilla").setAttribute("aria-pressed", String(m === "rejilla")); $("tz-v-lista").setAttribute("aria-pressed", String(m === "lista"));
    if (guardar) { try { localStorage.setItem(K_VISTA, m); } catch (e) { /* sin almacenamiento */ } }
  }

  // ---------- Detalle ----------
  var orbes = [], orbeTimer = null, abridor = null;
  function crearOrbes() {
    var cont = $("tz-orbes"); if (orbes.length) return;
    for (var i = 0; i < 4; i++) { var o = el("span", "tz-orbe"); o.style.width = o.style.height = (38 + Math.random() * 28) + "vmax"; cont.appendChild(o); orbes.push(o); }
  }
  function moverOrbes() {
    orbes.forEach(function (o) {
      o.style.transform = "translate(" + (Math.random() * 100 - 20).toFixed(1) + "vw," + (Math.random() * 100 - 20).toFixed(1) + "vh)";
    });
  }
  function iniciarOrbes() {
    crearOrbes();
    orbes.forEach(function (o) { o.style.left = "-20vmax"; o.style.top = "-20vmax"; });
    moverOrbes();
    if (!SIN_MOV) orbeTimer = setInterval(moverOrbes, 7000);
  }
  function pararOrbes() { if (orbeTimer) { clearInterval(orbeTimer); orbeTimer = null; } }

  var pedido = 0;
  function abrirDetalle(id) {
    if (detalleActual && detalleActual.it.id === id) return;
    var n = ++pedido, panel = $("tz-detalle");
    if (panel.hidden) abridor = document.activeElement;
    A.obtenerTemporizador(id).then(function (r) {
      if (n !== pedido) return;
      if (!r || !r.ok || !r.item) {
        A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4000, texto: A.textoError(r && r.error) });
        if (location.hash.indexOf(id) >= 0) location.hash = "#temporizadores";
        return;
      }
      if (r.ahora) { var s = new Date(r.ahora).getTime(); if (!isNaN(s)) desfase = s - Date.now(); }
      var it = r.item;
      detalleActual = { it: it, fin: new Date(it.fin).getTime() };
      $("tzd-nombre").textContent = it.nombre;
      var desc = $("tzd-desc"); desc.textContent = it.descripcion || ""; desc.hidden = !it.descripcion;
      var fotos = $("tzd-fotos"); fotos.replaceChildren();
      (Array.isArray(it.imagenes) ? it.imagenes : []).filter(imgValida).forEach(function (i, k) {
        var f = el("div", "tzd-foto"), im = el("img"); ponerImagen(im, i); im.alt = it.nombre + " " + (k + 1); f.appendChild(im); fotos.appendChild(f);
      });
      fotos.hidden = !fotos.childNodes.length;
      $("tzd-borrar").hidden = !r.puede_borrar;
      panel.hidden = false; document.body.classList.add("tz-abierto");
      pintarDetalle(ahora()); iniciarOrbes();
      requestAnimationFrame(function () { panel.classList.add("visible"); });
      $("tzd-volver").focus();
    }, function () { /* sin red */ });
  }
  function cerrarDetalle() {
    pedido++;
    var panel = $("tz-detalle");
    if (panel.hidden) return;
    detalleActual = null; pararOrbes();
    panel.classList.remove("visible");
    var fin = function () { if (!panel.classList.contains("visible")) { panel.hidden = true; document.body.classList.remove("tz-abierto"); } };
    if (SIN_MOV) fin(); else setTimeout(fin, 260);
    if (abridor && abridor.focus && document.body.contains(abridor)) abridor.focus();
  }
  function ruta() {
    var p = (location.hash || "").slice(1).split("#");
    if (p[0] === "temporizadores" && p[1] && RE_ID.test(p[1])) abrirDetalle(p[1]); else cerrarDetalle();
  }

  function confirmarBorrado() {
    if (!detalleActual) return;
    var it = detalleActual.it;
    var cont = el("div", "tarjeta-form");
    cont.appendChild(el("p", "nota tarjeta-desc", t("Se borrará para todos y no se puede deshacer.") + " «" + it.nombre + "»"));
    var err = el("p", "f-error"); err.setAttribute("role", "alert");
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var si = el("button", "btn danger", t("Borrar")); si.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, si);
    cont.append(err, fila);
    var tj = window.Tarjeta.abrir("¿Borrar este temporizador?", cont, no);
    no.addEventListener("click", tj.cerrar);
    si.addEventListener("click", function () {
      si.disabled = true;
      A.borrarTemporizador(it.id).then(function (r) {
        if (!r || !r.ok) { si.disabled = false; err.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; location.hash = "#temporizadores"; cargar();
      }, function () { si.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Crear ----------
  function abrirCrear() {
    var imgs = [];   // { d, x, y }
    var sel = 0, ocupado = 0;
    var f = el("form", "tarjeta-form tz-form"); f.noValidate = true; f.autocomplete = "off";
    function campo(etiqueta, nodo, id) { var l = el("label", "f-label", t(etiqueta)); if (id) l.htmlFor = id; f.append(l, nodo); }

    var nombre = el("input", "f-input"); nombre.id = "tz-f-nombre"; nombre.maxLength = 60; nombre.placeholder = t("Ej.: Navidad");
    var caja = el("div", "f-box"); caja.appendChild(nombre); campo("Nombre del evento", caja, "tz-f-nombre");

    var fh = el("div", "tz-f-fila");
    var fecha = el("input", "f-input"); fecha.type = "date"; fecha.id = "tz-f-fecha";
    var hoy = new Date(); fecha.min = hoy.getFullYear() + "-" + pad(hoy.getMonth() + 1) + "-" + pad(hoy.getDate());
    var hora = el("input", "f-input"); hora.type = "time"; hora.id = "tz-f-hora"; hora.value = "12:00";
    var c1 = el("div"), c2 = el("div");
    var l1 = el("label", "f-label", t("Fecha")); l1.htmlFor = "tz-f-fecha"; var b1 = el("div", "f-box"); b1.appendChild(fecha); c1.append(l1, b1);
    var l2 = el("label", "f-label", t("Hora")); l2.htmlFor = "tz-f-hora"; var b2 = el("div", "f-box"); b2.appendChild(hora); c2.append(l2, b2);
    fh.append(c1, c2); f.appendChild(fh);

    var desc = el("textarea", "tarjeta-area"); desc.id = "tz-f-desc"; desc.rows = 3; desc.maxLength = 500;
    campo("Descripción (opcional)", desc, "tz-f-desc");
    var cont = el("div", "tarjeta-cont"); f.appendChild(cont);
    var pc = function () { cont.textContent = desc.value.length + " / 500"; }; desc.addEventListener("input", pc); pc();

    // Imágenes con vista previa
    f.appendChild(el("div", "f-label", t("Imágenes (hasta 4)")));
    var arch = el("input"); arch.type = "file"; arch.accept = "image/png,image/jpeg,image/webp"; arch.multiple = true; arch.className = "sr-only"; arch.tabIndex = -1; arch.setAttribute("aria-hidden", "true");
    var add = el("button", "btn secondary tarjeta-adj"); add.type = "button";
    var previa = el("div", "tz-previa"); previa.tabIndex = 0; previa.hidden = true;
    previa.setAttribute("aria-label", t("Vista previa: arrastra para encuadrar la imagen"));
    var pimg = el("img"); pimg.alt = "";
    var pnom = el("span", "tz-nombre"); var preloj = el("div", "tz-reloj");
    var prefs = {}; relojHtml(preloj, prefs);
    ["m", "d", "h", "i", "s"].forEach(function (u) { prefs[u].textContent = "00"; });
    var pcont = el("div", "tz-cont"); pcont.append(pnom, preloj);
    var pfondo = el("div", "tz-fondo"); pfondo.appendChild(pimg);
    var pbarra = el("div", "tz-prog"); pbarra.appendChild(el("span"));
    var etq = el("span", "tz-previa-etq"); previa.append(pfondo, pcont, pbarra, etq);
    var ayuda = el("p", "nota tz-previa-ayuda", t("Arrastra la vista previa para encuadrar la imagen. La primera es la portada."));
    ayuda.hidden = true;
    var minis = el("div", "tz-minis");
    var aviso = el("p", "f-error"); aviso.setAttribute("role", "alert");

    function pintaPrevia() {
      pnom.textContent = nombre.value.trim() || t("Nombre del evento");
      var i = imgs[sel];
      previa.hidden = ayuda.hidden = !i;
      if (i) { ponerImagen(pimg, i); etq.textContent = sel === 0 ? t("Portada") : t("Imagen") + " " + (sel + 1); }
    }
    function pintaMinis() {
      add.textContent = t("Añadir imágenes") + " (" + imgs.length + "/4)"; add.disabled = imgs.length >= 4;
      minis.replaceChildren();
      imgs.forEach(function (i, k) {
        var m = el("div", "tz-mini" + (k === sel ? " sel" : ""));
        var b = el("button", "tz-mini-img"); b.type = "button"; b.setAttribute("aria-label", t("Imagen") + " " + (k + 1)); b.setAttribute("aria-pressed", String(k === sel));
        var im = el("img"); ponerImagen(im, i); b.appendChild(im);
        b.addEventListener("click", function () { sel = k; pintaMinis(); pintaPrevia(); });
        var acc = el("div", "tz-mini-acc");
        function bt(txt, label, fn, off) { var x = el("button", "tz-mini-b", txt); x.type = "button"; x.setAttribute("aria-label", t(label)); x.disabled = !!off; x.addEventListener("click", fn); return x; }
        acc.append(
          bt("‹", "Mover antes", function () { var o = imgs[k]; imgs[k] = imgs[k - 1]; imgs[k - 1] = o; sel = k - 1; pintaMinis(); pintaPrevia(); }, k === 0),
          bt("×", "Quitar imagen", function () { imgs.splice(k, 1); sel = Math.max(0, Math.min(sel, imgs.length - 1)); pintaMinis(); pintaPrevia(); }),
          bt("›", "Mover después", function () { var o = imgs[k]; imgs[k] = imgs[k + 1]; imgs[k + 1] = o; sel = k + 1; pintaMinis(); pintaPrevia(); }, k === imgs.length - 1)
        );
        m.append(b, acc); minis.appendChild(m);
      });
    }
    add.addEventListener("click", function () { arch.click(); });
    arch.addEventListener("change", function () {
      var fs = Array.prototype.slice.call(arch.files || [], 0, 4 - imgs.length); arch.value = ""; aviso.textContent = "";
      ocupado++; add.disabled = true;
      fs.reduce(function (p, file) {
        return p.then(function () { return window.Tarjeta.prepararImagen(file).then(function (d) { imgs.push({ d: d, x: 50, y: 50 }); }, function () { aviso.textContent = t("Alguna imagen no se pudo usar (usa PNG, JPG o WebP)."); }); });
      }, Promise.resolve()).then(function () { ocupado--; if (imgs.length && sel >= imgs.length) sel = 0; pintaMinis(); pintaPrevia(); });
    });
    nombre.addEventListener("input", pintaPrevia);

    // Arrastrar la vista previa para mover el punto de enfoque de la imagen seleccionada
    var arr = null;
    previa.addEventListener("pointerdown", function (e) {
      var i = imgs[sel]; if (!i) return;
      arr = { x: e.clientX, y: e.clientY, ix: Number(i.x), iy: Number(i.y) };
      previa.setPointerCapture(e.pointerId); previa.classList.add("arrastrando"); e.preventDefault();
    });
    previa.addEventListener("pointermove", function (e) {
      if (!arr || !imgs[sel]) return;
      var r = previa.getBoundingClientRect();
      imgs[sel].x = Math.round(limitar(arr.ix - (e.clientX - arr.x) / r.width * 100, 0, 100));
      imgs[sel].y = Math.round(limitar(arr.iy - (e.clientY - arr.y) / r.height * 100, 0, 100));
      ponerImagen(pimg, imgs[sel]);
    });
    function soltar() { if (!arr) return; arr = null; previa.classList.remove("arrastrando"); pintaMinis(); }
    previa.addEventListener("pointerup", soltar); previa.addEventListener("pointercancel", soltar);
    previa.addEventListener("keydown", function (e) {
      var i = imgs[sel], d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
      if (!i || !d) return;
      e.preventDefault(); i.x = limitar(Number(i.x) + d[0], 0, 100); i.y = limitar(Number(i.y) + d[1], 0, 100); ponerImagen(pimg, i);
    });
    pintaMinis();
    f.append(add, arch, previa, ayuda, minis, aviso);

    var error = el("p", "f-error"); error.setAttribute("role", "alert");
    var ok = el("button", "btn", t("Crear")); ok.type = "submit";
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, ok);
    f.append(error, fila);

    var tj = window.Tarjeta.abrir("Nuevo temporizador", f, nombre);
    tj.nodo.classList.add("tz-tarjeta");
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", function (e) {
      e.preventDefault(); error.textContent = "";
      var nom = nombre.value.trim();
      if (!nom) { error.textContent = A.textoError("nombre_vacio"); nombre.focus(); return; }
      if (!fecha.value || !hora.value) { error.textContent = t("Elige la fecha y la hora."); (fecha.value ? hora : fecha).focus(); return; }
      var p = fecha.value.split("-").map(Number), q = hora.value.split(":").map(Number);
      var fin = new Date(p[0], p[1] - 1, p[2], q[0], q[1], 0);
      if (isNaN(fin) || fin.getTime() <= ahora()) { error.textContent = A.textoError("fecha_pasada"); fecha.focus(); return; }
      if (ocupado) { error.textContent = t("Espera a que terminen de cargar las imágenes."); return; }
      ok.disabled = true;
      A.crearTemporizador(nom, fin.toISOString(), desc.value.trim(), imgs.map(function (i) { return { d: i.d, x: i.x, y: i.y }; })).then(function (r) {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; cargar(true);
      }, function () { ok.disabled = false; error.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!A || !A.estado() || !$("tz-lista")) return;
    var v = "rejilla"; try { v = localStorage.getItem(K_VISTA) || "rejilla"; } catch (e) { /* sin almacenamiento */ }
    modoLista(v, false);
    $("tz-v-rejilla").addEventListener("click", function () { modoLista("rejilla", true); });
    $("tz-v-lista").addEventListener("click", function () { modoLista("lista", true); });
    $("tz-nuevo").addEventListener("click", abrirCrear);
    $("tzd-volver").addEventListener("click", function () { location.hash = "#temporizadores"; });
    $("tzd-borrar").addEventListener("click", confirmarBorrado);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && detalleActual && !document.querySelector(".tarjeta-fondo")) location.hash = "#temporizadores";
    });
    window.addEventListener("hashchange", ruta);
    setInterval(tic, 250); // 4 veces por segundo: el cambio de segundo se ve puntual y sin saltos
    cargar().then(ruta);
    setInterval(function () { if (!document.hidden) cargar(); }, 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { cargar(); tic(); } });
  });
})();
