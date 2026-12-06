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
  // «24 de diciembre del 2026 a las 12:00 am» (en español); en otros idiomas, el formato largo local
  function fechaLarga(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    var loc = window.I18n && window.I18n.locale ? window.I18n.locale() : "es-ES";
    if (!/^es/i.test(loc)) return d.toLocaleString(loc, { dateStyle: "long", timeStyle: "short" });
    var h = d.getHours(), h12 = h % 12 || 12;
    return d.getDate() + " de " + d.toLocaleDateString("es-ES", { month: "long" }) + " del " + d.getFullYear() + " a las " + h12 + ":" + pad(d.getMinutes()) + " " + (h < 12 ? "am" : "pm");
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
    else { var h = 0, s = String(it.id || it.nombre); for (var q = 0; q < s.length; q++) h = (h * 31 + s.charCodeAt(q)) % 6; a.classList.add("tz-grad", "tz-grad-" + h); }
    var cont = el("div", "tz-cont");
    var nombre = el("span", "tz-nombre", it.nombre);
    var reloj = el("div", "tz-reloj"); reloj.setAttribute("role", "timer");
    var refs = {}; relojHtml(reloj, refs);
    var resta = el("span", "tz-resta");
    var fch = el("span", "tz-fecha", fechaLarga(it.fin));
    cont.append(nombre, reloj, fch, resta);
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

  var UNID = ["m", "d", "h", "i", "s"], pistas = {}, ultimosDig = {}, estadoPrevio = null;
  function construirDigitos() {
    UNID.forEach(function (u) {
      var cont = document.querySelector('#tzd-reloj [data-u="' + u + '"]'); if (!cont || pistas[u]) return;
      pistas[u] = [0, 1].map(function () {
        var slot = el("div", "digit-slot"), pista = el("div", "digit-track");
        for (var i = 9; i >= 0; i--) pista.appendChild(el("span", "", String(i)));
        slot.appendChild(pista); cont.appendChild(slot); return pista;
      });
    });
  }
  function pintarEstado(listo) {
    if (estadoPrevio === listo) return; estadoPrevio = listo;
    var e = $("tzd-pestado"); e.textContent = "";
    e.appendChild(el("span", "ip-pill " + (listo ? "tzd-fin-txt" : "online-green"), listo ? t("Finalizado") : t("En curso")));
  }
  function pintarDetalle(ya) {
    if (!detalleActual) return;
    var b = desglose(detalleActual.fin, ya);
    UNID.forEach(function (u) {
      var v = pad(b[u]); if (ultimosDig[u] === v) return; ultimosDig[u] = v;
      pistas[u].forEach(function (pista, i) { pista.style.transform = "translateY(-" + (9 - parseInt(v.charAt(i), 10)) * 10 + "%)"; });
    });
    $("tz-detalle").classList.toggle("tz-fin", b.listo);
    if ($("tzd-panel").classList.contains("activo") && !escribiendo) pintarEstado(b.listo);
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
      puedeCrear = !!r.puede_crear; $("tz-nuevo").hidden = !puedeCrear; $("tz-musica").hidden = !puedeCrear; $("tz-cola").hidden = false;
      var items = (r.items || []).filter(function (x) { return x && RE_ID.test(x.id); });
      var h = JSON.stringify(items.map(function (x) { return [x.id, x.nombre, x.fin, !!x.importante, x.portada ? x.portada.d.length : 0]; }));
      if (h !== huella) { huella = h; pintarLista(items); if (window.Latidos) window.Latidos.recargar(); }
    }, function () { cargando = false; });
  }

  function modoLista(m, guardar) {
    if (m !== "lista") m = "rejilla";
    var ul = $("tz-lista");
    if (guardar && ul.classList.contains(m === "lista" ? "tz-vertical" : "tz-rejilla")) return;
    ul.classList.toggle("tz-rejilla", m === "rejilla"); ul.classList.toggle("tz-vertical", m === "lista");
    $("tz-v-rejilla").setAttribute("aria-pressed", String(m === "rejilla")); $("tz-v-lista").setAttribute("aria-pressed", String(m === "lista"));
    if (guardar) {
      try { localStorage.setItem(K_VISTA, m); } catch (e) { /* sin almacenamiento */ }
      // Transición de escala al cambiar de vista
      if (!SIN_MOV) Array.prototype.forEach.call(ul.children, function (li, k) {
        if (li.animate) li.animate([{ transform: "scale(.82)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 380, delay: Math.min(k, 10) * 30, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "backwards" });
      });
    }
  }

  // ---------- Detalle ----------
  var abridor = null, escribiendo = false, temposPanel = [], intervaloTitulo = null;
  function limpiarPanel() {
    temposPanel.forEach(clearTimeout); temposPanel = [];
    if (intervaloTitulo) { clearInterval(intervaloTitulo); intervaloTitulo = null; }
    escribiendo = false;
  }
  function maquina(nodo, texto, fin) {
    var i = 0;
    (function escribe() {
      if (i < texto.length) { nodo.textContent += texto.charAt(i++); temposPanel.push(setTimeout(escribe, SIN_MOV ? 0 : 20)); }
      else if (fin) fin();
    })();
  }
  function tituloAzar(nodo, texto) {
    var idx = []; for (var i = 0; i < texto.length; i++) idx.push(i);
    for (var k = idx.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var x = idx[k]; idx[k] = idx[j]; idx[j] = x; }
    var cs = texto.split("").map(function () { return "*"; }), hechos = 0;
    nodo.textContent = cs.join("");
    intervaloTitulo = setInterval(function () {
      if (hechos < idx.length) { cs[idx[hechos]] = texto.charAt(idx[hechos]); nodo.textContent = cs.join(""); hechos++; }
      else { clearInterval(intervaloTitulo); intervaloTitulo = null; }
    }, 700 / texto.length);
  }
  function alternarPanel() {
    var panel = $("tzd-panel");
    if (panel.classList.contains("activo")) { limpiarPanel(); panel.classList.remove("activo"); $("tzd-info").setAttribute("aria-expanded", "false"); return; }
    if (!detalleActual) return;
    var it = detalleActual.it, tit = $("tzd-ptitulo"), fe = $("tzd-pfecha"), es = $("tzd-pestado"), de = $("tzd-pdesc"), ft = $("tzd-pfoto");
    panel.classList.add("activo"); $("tzd-info").setAttribute("aria-expanded", "true");
    tit.textContent = fe.textContent = es.textContent = de.textContent = ""; ft.hidden = true; estadoPrevio = null; escribiendo = true;
    var b = desglose(detalleActual.fin, ahora());
    temposPanel.push(setTimeout(function () {
      tituloAzar(tit, t("Información"));
      temposPanel.push(setTimeout(function () {
        maquina(fe, fechaLarga(it.fin), function () {
          maquina(es, b.listo ? t("Finalizado") : t("En curso"), function () {
            escribiendo = false; pintarEstado(desglose(detalleActual ? detalleActual.fin : 0, ahora()).listo);
            maquina(de, it.descripcion || t("Sin descripción."), function () { ft.hidden = !ft.firstChild; });
          });
        });
      }, SIN_MOV ? 0 : 800));
    }, SIN_MOV ? 0 : 200));
  }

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
      limpiarPanel(); $("tzd-panel").classList.remove("activo"); $("tzd-info").setAttribute("aria-expanded", "false");
      detalleActual = { it: it, fin: new Date(it.fin).getTime() };
      construirDigitos(); ultimosDig = {};
      $("tzd-nombre").textContent = it.nombre;
      var ft = $("tzd-pfoto"); ft.replaceChildren();
      var im0 = (Array.isArray(it.imagenes) ? it.imagenes : []).filter(imgValida)[0];
      if (im0) { var im = el("img"); ponerImagen(im, im0); im.alt = it.nombre; ft.appendChild(im); }
      ft.hidden = true;
      $("tzd-borrar").hidden = !r.puede_borrar;
      panel.hidden = false; document.body.classList.add("tz-abierto"); if (window.Latidos) window.Latidos.enfocar(it.id);
      pintarDetalle(ahora());
      requestAnimationFrame(function () { panel.classList.add("visible"); });
      $("tzd-volver").focus();
    }, function () { /* sin red */ });
  }
  function cerrarDetalle() {
    pedido++;
    var panel = $("tz-detalle");
    if (panel.hidden) return;
    detalleActual = null; if (window.Latidos) window.Latidos.enfocar(null); limpiarPanel(); $("tzd-panel").classList.remove("activo");
    panel.classList.remove("visible");
    var fin = function () { if (!panel.classList.contains("visible")) { panel.hidden = true; document.body.classList.remove("tz-abierto"); } };
    if (SIN_MOV) fin(); else setTimeout(fin, 260);
    if (abridor && abridor.focus && document.body.contains(abridor)) abridor.focus();
  }
  function ruta() {
    var p = (location.hash || "").slice(1).split("#");
    if (p[0] === "temporizadores" && p[1] && RE_ID.test(p[1])) abrirDetalle(p[1]); else cerrarDetalle();
  }

  function confirmarBorrado(it) {
    if (!it) return;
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
        tj.cerrar(); huella = ""; if (detalleActual) location.hash = "#temporizadores"; cargar(true);
      }, function () { si.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Crear ----------
  function abrirCrear(edit) {
    var img = null;   // { d, x, y }
    var ocupado = 0;
    var f = el("form", "tarjeta-form tz-form"); f.noValidate = true; f.autocomplete = "off";
    function campo(etiqueta, nodo, id) { var l = el("label", "f-label", t(etiqueta)); if (id) l.htmlFor = id; f.append(l, nodo); }

    var nombre = el("input", "f-input"); nombre.id = "tz-f-nombre"; nombre.maxLength = 60; nombre.placeholder = t("Ej.: Navidad");
    var caja = el("div", "f-box"); caja.appendChild(nombre); campo("Nombre del evento", caja, "tz-f-nombre");

    var fh = el("div", "tz-f-fila");
    var fecha = el("input", "f-input"); fecha.type = "date"; fecha.id = "tz-f-fecha";
    var hoy = new Date(); if (!edit) fecha.min = hoy.getFullYear() + "-" + pad(hoy.getMonth() + 1) + "-" + pad(hoy.getDate());
    var hora = el("input", "f-input"); hora.type = "time"; hora.id = "tz-f-hora"; hora.value = "12:00";
    var c1 = el("div"), c2 = el("div");
    var l1 = el("label", "f-label", t("Fecha")); l1.htmlFor = "tz-f-fecha"; var b1 = el("div", "f-box"); b1.appendChild(fecha); c1.append(l1, b1);
    var l2 = el("label", "f-label", t("Hora")); l2.htmlFor = "tz-f-hora"; var b2 = el("div", "f-box"); b2.appendChild(hora); c2.append(l2, b2);
    fh.append(c1, c2); f.appendChild(fh);

    var desc = el("textarea", "tarjeta-area"); desc.id = "tz-f-desc"; desc.rows = 3; desc.maxLength = 500;
    campo("Descripción (opcional)", desc, "tz-f-desc");
    var cont = el("div", "tarjeta-cont"); f.appendChild(cont);
    var pc = function () { cont.textContent = desc.value.length + " / 500"; }; desc.addEventListener("input", pc); pc();

    // Una sola imagen, con vista previa en cuadrícula y en lista vertical (se arrastra para encuadrar)
    f.appendChild(el("div", "f-label", t("Imagen (opcional)")));
    var arch = el("input"); arch.type = "file"; arch.accept = "image/png,image/jpeg,image/webp"; arch.className = "sr-only"; arch.tabIndex = -1; arch.setAttribute("aria-hidden", "true");
    var add = el("button", "btn secondary"); add.type = "button";
    var quitar = el("button", "btn secondary", t("Quitar imagen")); quitar.type = "button"; quitar.hidden = true;
    var accs = el("div", "tz-img-acc"); accs.append(add, quitar);
    var aviso = el("p", "f-error"); aviso.setAttribute("role", "alert");
    var previas = [];
    function previa(modo, etiqueta) {
      var caja = el("div", "tz-pv-caja"); caja.appendChild(el("span", "tz-pv-etq", t(etiqueta)));
      var cuadro = el("div", modo === "lista" ? "tz-vertical tz-pv" : "tz-rejilla tz-pv");
      var card = el("div", "tz-card tz-previa"); card.tabIndex = 0; card.setAttribute("aria-label", t(etiqueta) + ": " + t("arrastra para encuadrar la imagen"));
      var fondo = el("div", "tz-fondo"), im = el("img"); fondo.appendChild(im); fondo.hidden = true;
      var cont = el("div", "tz-cont"), nom = el("span", "tz-nombre"), reloj = el("div", "tz-reloj"), refs = {}, resta = el("span", "tz-resta");
      var fch = el("span", "tz-fecha");
      relojHtml(reloj, refs); cont.append(nom, reloj, fch, resta);
      var pr = el("div", "tz-prog"), pb = el("span"); pr.appendChild(pb);
      card.append(fondo, cont, pr); cuadro.appendChild(card); caja.appendChild(cuadro);
      var o = { fch: fch, caja: caja, card: card, fondo: fondo, img: im, nom: nom, refs: refs, resta: resta };
      previas.push(o); return o;
    }
    function fechaForm() {
      if (!fecha.value || !hora.value) return null;
      var p = fecha.value.split("-").map(Number), q = hora.value.split(":").map(Number), d = new Date(p[0], p[1] - 1, p[2], q[0], q[1], 0);
      return isNaN(d) ? null : d;
    }
    function pintaPrevias() {
      var d = fechaForm(), b = d && d.getTime() > ahora() ? desglose(d.getTime(), ahora()) : { m: 0, d: 0, h: 0, i: 0, s: 0, listo: true };
      previas.forEach(function (o) {
        o.nom.textContent = nombre.value.trim() || t("Nombre del evento");
        UNID.forEach(function (u) { o.refs[u].textContent = pad(b[u]); });
        o.fch.textContent = d ? fechaLarga(d.toISOString()) : "";
        o.resta.textContent = d && !b.listo ? resumen(b) : t("Finaliza en:") + " 0m 0d";
        o.fondo.hidden = !img; if (img) ponerImagen(o.img, img);
      });
      add.textContent = t(img ? "Cambiar imagen" : "Añadir imagen"); quitar.hidden = !img;
      ayuda.hidden = !img;
    }
    var ayuda = el("p", "nota tz-previa-ayuda", t("Arrastra cualquier vista previa para encuadrar la imagen.")); ayuda.hidden = true;
    var pCuad = previa("rejilla", "Cuadrícula"), pLista = previa("lista", "Lista vertical");
    var previasBox = el("div", "tz-previas"); previasBox.append(pCuad.caja, pLista.caja);
    add.addEventListener("click", function () { arch.click(); });
    quitar.addEventListener("click", function () { img = null; pintaPrevias(); });
    arch.addEventListener("change", function () {
      var file = arch.files && arch.files[0]; arch.value = ""; aviso.textContent = ""; if (!file) return;
      ocupado++; add.disabled = true;
      window.Tarjeta.prepararImagen(file).then(function (d) { img = { d: d, x: 50, y: 50 }; }, function () { aviso.textContent = t("La imagen no se pudo usar (usa PNG, JPG o WebP)."); })
        .then(function () { ocupado--; add.disabled = false; pintaPrevias(); });
    });
    [nombre, fecha, hora].forEach(function (x) { x.addEventListener("input", pintaPrevias); x.addEventListener("change", pintaPrevias); });
    var arr = null;
    previas.forEach(function (o) {
      o.card.addEventListener("pointerdown", function (e) {
        if (!img) return;
        arr = { x: e.clientX, y: e.clientY, ix: Number(img.x), iy: Number(img.y), w: o.card.getBoundingClientRect() };
        o.card.setPointerCapture(e.pointerId); o.card.classList.add("arrastrando"); e.preventDefault();
      });
      o.card.addEventListener("pointermove", function (e) {
        if (!arr || !img) return;
        img.x = Math.round(limitar(arr.ix - (e.clientX - arr.x) / arr.w.width * 100, 0, 100));
        img.y = Math.round(limitar(arr.iy - (e.clientY - arr.y) / arr.w.height * 100, 0, 100));
        previas.forEach(function (q) { ponerImagen(q.img, img); });
      });
      function soltar() { arr = null; o.card.classList.remove("arrastrando"); }
      o.card.addEventListener("pointerup", soltar); o.card.addEventListener("pointercancel", soltar);
      o.card.addEventListener("keydown", function (e) {
        var d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
        if (!img || !d) return;
        e.preventDefault(); img.x = limitar(Number(img.x) + d[0], 0, 100); img.y = limitar(Number(img.y) + d[1], 0, 100);
        previas.forEach(function (q) { ponerImagen(q.img, img); });
      });
    });
    if (edit) {
      var df = new Date(edit.fin);
      nombre.value = edit.nombre; desc.value = edit.descripcion || ""; pc();
      fecha.value = df.getFullYear() + "-" + pad(df.getMonth() + 1) + "-" + pad(df.getDate()); hora.value = pad(df.getHours()) + ":" + pad(df.getMinutes());
      var i0 = (Array.isArray(edit.imagenes) ? edit.imagenes : []).filter(imgValida)[0]; if (i0) img = { d: i0.d, x: Number(i0.x) || 50, y: Number(i0.y) || 50 };
    }
    pintaPrevias();
    f.append(accs, arch, aviso, ayuda, previasBox);

    var error = el("p", "f-error"); error.setAttribute("role", "alert");
    var ok = el("button", "btn", t(edit ? "Guardar" : "Crear")); ok.type = "submit";
    var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
    var fila = el("div", "clave-botones"); fila.append(no, ok);
    f.append(error, fila);

    var tj = window.Tarjeta.abrir(edit ? "Editar temporizador" : "Nuevo temporizador", f, nombre);
    tj.nodo.classList.add("tz-tarjeta");
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", function (e) {
      e.preventDefault(); error.textContent = "";
      var nom = nombre.value.trim();
      if (!nom) { error.textContent = A.textoError("nombre_vacio"); nombre.focus(); return; }
      if (!fecha.value || !hora.value) { error.textContent = t("Elige la fecha y la hora."); (fecha.value ? hora : fecha).focus(); return; }
      var p = fecha.value.split("-").map(Number), q = hora.value.split(":").map(Number);
      var fin = new Date(p[0], p[1] - 1, p[2], q[0], q[1], 0);
      if (isNaN(fin) || (!edit && fin.getTime() <= ahora())) { error.textContent = A.textoError("fecha_pasada"); fecha.focus(); return; }
      if (ocupado) { error.textContent = t("Espera a que terminen de cargar las imágenes."); return; }
      ok.disabled = true;
      (edit ? A.editarTemporizador(edit.id, nom, fin.toISOString(), desc.value.trim(), img ? [{ d: img.d, x: img.x, y: img.y }] : []) : A.crearTemporizador(nom, fin.toISOString(), desc.value.trim(), img ? [{ d: img.d, x: img.x, y: img.y }] : [])).then(function (r) {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = A.textoError(r && r.error); return; }
        tj.cerrar(); huella = ""; cargar(true); if (edit && detalleActual && detalleActual.it.id === edit.id) { detalleActual = null; ruta(); }
      }, function () { ok.disabled = false; error.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
  }

  // ---------- Menú del clic derecho (solo quien puede crear: fundadores y @yauyo) ----------
  var menu = null;
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }
  function abrirMenu(ev, id) {
    cerrarMenu();
    var m = el("div", "tz-menu"); m.setAttribute("role", "menu");
    function op(txt, icono, fn, peligro) {
      var b = el("button", "tz-menu-op" + (peligro ? " peligro" : "")); b.type = "button"; b.setAttribute("role", "menuitem");
      b.innerHTML = icono; b.appendChild(el("span", "", t(txt)));
      b.addEventListener("click", function () { cerrarMenu(); fn(); }); m.appendChild(b); return b;
    }
    function con(fn) {
      return function () {
        A.obtenerTemporizador(id).then(function (r) {
          if (!r || !r.ok || !r.item) { A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4000, texto: A.textoError(r && r.error) }); return; }
          fn(r.item);
        });
      };
    }
    var actual = tarjetas.filter(function (c) { return c.it.id === id; })[0], esImp = !!(actual && actual.it.importante);
    var primero = op("Editar", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>', con(abrirCrear));
    op("Eliminar", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/></svg>', con(confirmarBorrado), true);
    var imp = op("Evento importante", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z"/></svg>', function () {
      A.marcarTemporizadorImportante(id, !esImp).then(function (r) {
        if (!r || !r.ok) { A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4000, texto: A.textoError(r && r.error) }); return; }
        huella = ""; cargar(true);
      });
    });
    m.insertBefore(imp, imp.previousSibling);   // orden: Editar, Evento importante, Eliminar
    imp.setAttribute("role", "menuitemcheckbox"); imp.setAttribute("aria-checked", String(esImp));
    if (esImp) { imp.classList.add("marcada"); imp.appendChild(el("span", "tz-menu-ok", "✓")); }
    document.body.appendChild(m); menu = m;
    var x = ev.clientX || 20, y = ev.clientY || 20;
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    primero.focus();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!A || !A.estado() || !$("tz-lista")) return;
    var v = "rejilla"; try { v = localStorage.getItem(K_VISTA) || "rejilla"; } catch (e) { /* sin almacenamiento */ }
    modoLista(v, false);
    $("tz-v-rejilla").addEventListener("click", function () { modoLista("rejilla", true); });
    $("tz-v-lista").addEventListener("click", function () { modoLista("lista", true); });
    $("tz-nuevo").addEventListener("click", function () { abrirCrear(null); });
    $("tz-cola").addEventListener("click", function () { if (window.MusicaCola) window.MusicaCola.abrir(); });
    $("tz-musica").addEventListener("click", function () { if (window.MusicaAdmin) window.MusicaAdmin.abrir(); });
    $("tz-lista").addEventListener("contextmenu", function (e) {
      var a = e.target.closest ? e.target.closest(".tz-card") : null;
      if (!a || !puedeCrear) { cerrarMenu(); return; }   // los demás usuarios ven el menú normal del navegador
      var id = (a.getAttribute("href") || "").split("#")[2];
      if (!RE_ID.test(id || "")) return;
      e.preventDefault(); abrirMenu(e, id);
    });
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
    $("tzd-volver").addEventListener("click", function () { location.hash = "#temporizadores"; });
    $("tzd-borrar").addEventListener("click", function () { if (detalleActual) confirmarBorrado(detalleActual.it); });
    $("tzd-info").addEventListener("click", alternarPanel);
    $("tzd-pcerrar").addEventListener("click", function () { if ($("tzd-panel").classList.contains("activo")) alternarPanel(); $("tzd-info").focus(); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !detalleActual || document.querySelector(".tarjeta-fondo")) return;
      if ($("tzd-panel").classList.contains("activo")) alternarPanel(); else location.hash = "#temporizadores";
    });
    window.addEventListener("hashchange", ruta);
    setInterval(tic, 250); // 4 veces por segundo: el cambio de segundo se ve puntual y sin saltos
    cargar().then(ruta);
    setInterval(function () { if (!document.hidden) cargar(); }, 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { cargar(); tic(); } });
  });
})();
