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
      consultarEncuesta();
    }, function () { cargando = false; });
  }
  // Encuestas: a los usuarios con sesión se les ofrece votar en una ventana (una sola vez por encuesta)
  var K_ENC = "encuestas-vistas", buscandoEnc = false;
  function encVistas() { try { return JSON.parse(localStorage.getItem(K_ENC) || "[]"); } catch (e) { return []; } }
  function marcarEnc(id) { try { var l = encVistas(); l.push(id); localStorage.setItem(K_ENC, JSON.stringify(l.slice(-30))); } catch (e) { /* nada */ } }
  function conEncuestas(fn) {
    if (window.Encuestas) return fn();
    var s = document.createElement("script"); s.src = "js/encuestas.js"; s.onload = fn; document.head.appendChild(s);
  }
  function mostrarEncuesta(p, puedeVotar) {
    var raiz = el("div", "msg-global msg-encuesta");
    raiz.setAttribute("role", "dialog"); raiz.setAttribute("aria-label", tr("Nueva encuesta"));
    var cab = el("div", "enc-popup-cab");
    cab.appendChild(el("strong", "", tr("Nueva encuesta")));
    var cerrarBtn = el("button", "btn secondary msg-cerrar", tr(puedeVotar ? "Más tarde" : "Cerrar")); cerrarBtn.type = "button";
    cab.appendChild(cerrarBtn);
    // Botón arriba a la derecha: minimiza la encuesta (pequeña, arriba a la izquierda) y la vuelve a abrir
    var minBtn = el("button", "msg-minimizar"); minBtn.type = "button";
    var ICO_MIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l5-5"/><path d="M5 14v5h5"/><path d="M19 5l-5 5"/><path d="M19 10V5h-5"/></svg>';
    var ICO_MAX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 10l5-5"/><path d="M14 5h5v5"/><path d="M10 14l-5 5"/><path d="M10 19H5v-5"/></svg>';
    function rotuloMin(m) { minBtn.innerHTML = m ? ICO_MAX : ICO_MIN; var x = tr(m ? "Restaurar" : "Minimizar"); minBtn.setAttribute("aria-label", x); minBtn.setAttribute("data-tooltip", x); }
    rotuloMin(false);
    cab.appendChild(minBtn);
    var cuerpo = el("div", "enc-popup-cuerpo");
    raiz.append(cab, cuerpo);
    document.body.appendChild(raiz);
    actual = { id: p.id, nodo: raiz };
    marcarEnc(p.id);
    var cerrado = false, temporizador = null;
    function cerrar() {
      if (cerrado) return; cerrado = true; clearTimeout(temporizador);
      raiz.classList.add("sale");
      setTimeout(function () { raiz.remove(); actual = null; siguiente(); }, 340);
    }
    cerrarBtn.addEventListener("click", cerrar);
    // Animación entre el centro y la esquina superior izquierda (se calcula de dónde a dónde va)
    var minimizada = false;
    function alternar() {
      if (cerrado) return;
      var a = raiz.getBoundingClientRect();
      minimizada = !minimizada; raiz.classList.toggle("min", minimizada); rotuloMin(minimizada);
      var b = raiz.getBoundingClientRect();
      if (raiz.animate && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        raiz.getAnimations().forEach(function (an) { if (an.animationName === "msg-entra") an.finish(); });
        raiz.style.transformOrigin = "top left";
        raiz.animate([
          { transform: "translate(" + (a.left - b.left) + "px," + (a.top - b.top) + "px) scale(" + (a.width / b.width) + "," + (a.height / b.height) + ")" },
          { transform: "none" }
        ], { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" });
      }
    }
    minBtn.addEventListener("click", alternar);
    // Al acabar el tiempo se ven un momento los resultados y se cierra sola
    function terminar() { clearTimeout(temporizador); temporizador = setTimeout(cerrar, 4000); }
    function pintar(q) {
      cuerpo.textContent = "";
      cuerpo.appendChild(window.Encuestas.tarjeta(q, { puedeVotar: puedeVotar, compacta: true, alTerminar: terminar, alVotar: function (r) {
        if (!r || !r.ok) return;
        // Tras votar se ven los resultados un momento y se cierra sola
        A.listarEncuestas().then(function (l) {
          var q2 = l.ok && (l.items || []).filter(function (x) { return x.id === p.id; })[0];
          if (q2) pintar(q2);
          cerrarBtn.textContent = tr("Cerrar");
          // Tras votar se queda a la vista hasta que acabe el tiempo (sin límite: hasta que la cierres)
          if (q2 && q2.cerrada) terminar();
        });
      } }));
    }
    pintar(p);
    // Los invitados solo la ven: se cierra sola
    if (!puedeVotar) temporizador = setTimeout(cerrar, 8000);
  }
  function consultarEncuesta() {
    var st = A.estado();
    if ((st !== "usuario" && st !== "invitado") || document.hidden || buscandoEnc || actual || cola.length || /anuncios\.html$/.test(location.pathname)) return; // en Anuncios ya se ve la encuesta
    buscandoEnc = true;
    var fin = function () { buscandoEnc = false; };
    // Usuarios: la última sin votar (3 días). Invitados: las publicadas en los últimos 10 minutos, una vez por navegador
    var busca = st === "usuario" ? A.encuestaSinVotar() : Promise.resolve({ ok: true, id: null });
    busca.then(function (r) {
      if (!r || !r.ok || (st === "usuario" && (!r.id || encVistas().indexOf(r.id) >= 0))) { fin(); return; }
      return A.listarEncuestas().then(function (l) {
        var items = (l.ok && l.items) || [], p;
        if (st === "usuario") p = items.filter(function (x) { return x.id === r.id; })[0];
        else p = items.filter(function (x) { return Date.now() - new Date(x.creado).getTime() < 600000 && encVistas().indexOf(x.id) < 0; })[0];
        if (!p || (st === "usuario" && (p.mi_voto || !l.puede_votar)) || actual) { fin(); return; }
        conEncuestas(function () { fin(); if (!actual) mostrarEncuesta(p, st === "usuario"); });
      });
    }).then(null, fin);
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
    document.addEventListener("visibilitychange", function () { if (!document.hidden) consultar(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
