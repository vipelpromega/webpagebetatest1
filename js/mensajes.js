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
