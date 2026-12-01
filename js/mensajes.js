// Mensajes globales: los envía el panel de administración y salen en cualquier página, arriba y al centro.
// Se ven 5 segundos y se cierran solos (no se pueden cerrar a mano). Los ven usuarios e invitados.
(function () {
  "use strict";
  var A = window.Auth;
  if (!A || !A.mensajesPendientes) return;
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var DURACION = 5000, K_VISTOS = "mensajes-vistos";
  var tr = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var cola = [], conocidos = {}, actual = null, cargando = false;

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  // Los invitados no tienen cuenta: lo ya visto se recuerda en este navegador
  function vistosLocal() { try { return JSON.parse(localStorage.getItem(K_VISTOS) || "[]"); } catch (e) { return []; } }
  function marcarLocal(id) { try { var l = vistosLocal(); l.push(id); localStorage.setItem(K_VISTOS, JSON.stringify(l.slice(-30))); } catch (e) { /* nada */ } }

  function mostrar(m, invitado) {
    var de = m.de || {};
    var raiz = el("div", "msg-global");
    raiz.setAttribute("role", "alert"); raiz.setAttribute("aria-label", tr("Mensaje global"));
    // Remitente: foto, nombre y el icono de su rol junto al nombre (igual que en los perfiles)
    var cab = el("div", "msg-cab");
    var av = el("span", "");
    try { A.rellenarAvatar(av, { id: de.id, usuario: de.usuario || de.nombre, avatar: typeof de.avatar === "string" && RE_AVATAR.test(de.avatar) ? de.avatar : null }, true); } catch (e) { av.textContent = String(de.nombre || "?").charAt(0).toUpperCase(); }
    av.setAttribute("aria-hidden", "true");
    var quien = el("div", "msg-quien");
    var nombre = el(de.id && /^[0-9a-f-]{36}$/i.test(de.id) ? "a" : "div", "msg-nombre");
    if (nombre.tagName === "A") nombre.href = "perfil.html?id=" + encodeURIComponent(de.id);
    nombre.appendChild(el("span", "msg-n", de.nombre || ""));
    try { var ir = A.iconoRol ? A.iconoRol(de) : null; if (ir) nombre.appendChild(ir); } catch (e) { /* sin icono */ }
    quien.appendChild(nombre);
    if (de.usuario) quien.appendChild(el("span", "msg-usuario", "@" + de.usuario));
    cab.append(av, quien);
    raiz.appendChild(cab);
    raiz.appendChild(el("p", "msg-texto", m.texto));
    var barra = el("div", "msg-barra"); barra.setAttribute("aria-hidden", "true"); barra.appendChild(el("span", ""));
    raiz.appendChild(barra);
    document.body.appendChild(raiz);
    actual = { id: m.id, nodo: raiz };
    // Se da por visto al mostrarlo: no vuelve a salir
    if (invitado) marcarLocal(m.id); else A.descartarMensaje(m.id);
    var cerrado = false;
    function cerrar() {
      if (cerrado) return;
      if (document.hidden) { document.addEventListener("visibilitychange", function f() { if (!document.hidden) { document.removeEventListener("visibilitychange", f); setTimeout(cerrar, 1500); } }); return; }
      cerrado = true;
      raiz.classList.add("sale");
      setTimeout(function () { raiz.remove(); actual = null; siguiente(); }, 340);
    }
    setTimeout(cerrar, DURACION);
  }
  function siguiente() {
    if (actual || !cola.length) return;
    var m = cola.shift();
    mostrar(m, A.estado() !== "usuario");
  }
  function consultar() {
    var st = A.estado();
    if (document.hidden || cargando || (st !== "usuario" && st !== "invitado")) return;
    cargando = true;
    (st === "usuario" ? A.mensajesPendientes() : A.mensajesPublicos()).then(function (r) {
      cargando = false;
      if (!r.ok) { if (window.console) console.warn("mensajes:", r.error); return; }
      var locales = st === "usuario" ? [] : vistosLocal();
      (r.items || []).forEach(function (m) {
        if (conocidos[m.id] || locales.indexOf(m.id) >= 0) return;
        conocidos[m.id] = 1; cola.push(m);
      });
      siguiente();
    }, function () { cargando = false; });
  }
  // Encuesta en vivo: mientras haya una abierta se ve en cualquier página (completa o minimizada, como la dejaste).
  // No se puede cerrar: desaparece cuando termina el tiempo o un administrador la finaliza. Usuarios votan; invitados solo ven.
  var K_MIN = "encuesta-min", enc = null, buscandoEnc = false;
  var ICO_MIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l5-5"/><path d="M5 14v5h5"/><path d="M19 5l-5 5"/><path d="M19 10V5h-5"/></svg>';
  var ICO_MAX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 10l5-5"/><path d="M14 5h5v5"/><path d="M10 14l-5 5"/><path d="M10 19H5v-5"/></svg>';
  function minGuardada(id) { try { var g = JSON.parse(localStorage.getItem(K_MIN) || "null"); return g && g.id === id ? !!g.min : null; } catch (e) { return null; } }
  function guardarMin(id, m) { try { localStorage.setItem(K_MIN, JSON.stringify({ id: id, min: m })); } catch (e) { /* nada */ } }
  function conEncuestas(fn) {
    if (window.Encuestas) return fn();
    var s = document.createElement("script"); s.src = "js/encuestas.js"; s.onload = fn; document.head.appendChild(s);
  }
  function quitarEncuesta(e, rapido) {
    if (!e || e.fuera) return; e.fuera = true;
    clearTimeout(e.temporizador);
    e.nodo.classList.add("sale");
    setTimeout(function () { e.nodo.remove(); if (enc === e) enc = null; }, rapido ? 10 : 340);
  }
  function mostrarEncuesta(p, puedeVotar) {
    var raiz = el("div", "msg-global msg-encuesta");
    raiz.setAttribute("role", "region"); raiz.setAttribute("aria-label", tr("Encuesta"));
    var cab = el("div", "enc-popup-cab");
    var minBtn = el("button", "msg-minimizar"); minBtn.type = "button";
    cab.appendChild(minBtn);
    var cuerpo = el("div", "enc-popup-cuerpo");
    raiz.append(cab, cuerpo);
    var e = { id: p.id, nodo: raiz, tarjeta: null, fuera: false, temporizador: null, hash: "" };
    var g = minGuardada(p.id);
    var minimizada = !!g;
    function rotulo() { minBtn.innerHTML = minimizada ? ICO_MAX : ICO_MIN; var x = tr(minimizada ? "Restaurar" : "Minimizar"); minBtn.setAttribute("aria-label", x); minBtn.setAttribute("data-tooltip", x); raiz.classList.toggle("min", minimizada); }
    rotulo();
    var t = window.Encuestas.tarjeta(p, { puedeVotar: puedeVotar, compacta: true, alTerminar: function () { programarCierre(); },
      alVotar: function () { consultarEncuesta(true); } });
    e.tarjeta = t; cuerpo.appendChild(t);
    function programarCierre() { if (e.temporizador) return; e.temporizador = setTimeout(function () { quitarEncuesta(e); }, 4000); }
    e.programarCierre = programarCierre;
    // Animación entre el centro y la esquina superior izquierda (se calcula de dónde a dónde va)
    minBtn.addEventListener("click", function () {
      if (e.fuera) return;
      var a = raiz.getBoundingClientRect();
      minimizada = !minimizada; rotulo(); guardarMin(p.id, minimizada);
      var b = raiz.getBoundingClientRect();
      if (raiz.animate && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        raiz.getAnimations().forEach(function (an) { if (an.animationName === "msg-entra") an.finish(); });
        raiz.style.transformOrigin = "top left";
        raiz.animate([
          { transform: "translate(" + (a.left - b.left) + "px," + (a.top - b.top) + "px) scale(" + (a.width / b.width) + "," + (a.height / b.height) + ")" },
          { transform: "none" }
        ], { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" });
      }
    });
    document.body.appendChild(raiz);
    enc = e;
  }
  // Consulta la encuesta abierta más reciente y mantiene la ventana al día (votos en vivo, cierre del administrador)
  function consultarEncuesta(forzar) {
    var st = A.estado();
    // En el panel no se muestra: ahí ya está la tarjeta «Encuestas en vivo» con los resultados
    if ((st !== "usuario" && st !== "invitado") || (document.hidden && !forzar) || buscandoEnc || /panel\.html$/.test(location.pathname)) return;
    buscandoEnc = true;
    A.listarEncuestas().then(function (l) {
      buscandoEnc = false;
      if (!l || !l.ok) return;
      var items = l.items || [];
      var abierta = items.filter(function (x) { return !x.cerrada; })[0];
      if (enc && !enc.fuera) {
        var mia = items.filter(function (x) { return x.id === enc.id; })[0];
        if (!mia) { quitarEncuesta(enc); } // la retiraron
        else if (mia.cerrada) { enc.tarjeta.actualizar(mia); enc.programarCierre(); }
        else if (abierta && abierta.id !== enc.id) { quitarEncuesta(enc, true); }
        else { enc.tarjeta.actualizar(mia); return; }
        if (enc && !enc.fuera) return;
      }
      if (enc || !abierta) return;
      conEncuestas(function () { if (!enc) mostrarEncuesta(abierta, st === "usuario" && !!l.puede_votar); });
    }, function () { buscandoEnc = false; });
  }
  // Punto en «Anuncios» de la barra cuando hay uno que aún no has visto
  var K_ANUNCIOS = "anuncios-visto";
  function revisarAnuncios() {
    var link = document.querySelector('a.side-btn[href="anuncios.html"]');
    if (!link || !A.ultimoAnuncio || document.hidden) return;
    A.ultimoAnuncio().then(function (r) {
      if (!r.ok || !r.ultimo) return;
      var visto = ""; try { visto = localStorage.getItem(K_ANUNCIOS) || ""; } catch (e) { /* nada */ }
      var nuevo = !visto || new Date(r.ultimo).getTime() > new Date(visto).getTime();
      if (/anuncios\.html$/.test(location.pathname)) nuevo = false;
      var punto = link.querySelector(".anuncio-punto");
      if (nuevo && !punto) { punto = el("span", "anuncio-punto"); punto.setAttribute("aria-hidden", "true"); link.appendChild(punto); var t = tr("Anuncios") + " (" + tr("hay novedades") + ")"; link.setAttribute("aria-label", t); link.setAttribute("data-tooltip", t); }
      else if (!nuevo && punto) { punto.remove(); link.setAttribute("aria-label", tr("Anuncios")); link.setAttribute("data-tooltip", tr("Anuncios")); }
    });
  }
  function iniciar() {
    var st = A.estado();
    if (st !== "usuario" && st !== "invitado") return;
    revisarAnuncios(); setInterval(revisarAnuncios, 20000);
    consultar();
    setInterval(consultar, 3000);
    consultarEncuesta(); setInterval(consultarEncuesta, 3000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) consultar(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
