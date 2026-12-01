// Anuncios: los ve todo el mundo; solo fundadores y administradores pueden publicarlos o borrarlos.
(function () {
  "use strict";
  var A = window.Auth;
  var $ = function (i) { return document.getElementById(i); };
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var K_VISTO = "anuncios-visto";

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function fecha(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(window.I18n ? window.I18n.locale() : "es-ES", { dateStyle: "long", timeStyle: "short" }); }

  document.addEventListener("DOMContentLoaded", function () {
    if (!A || !A.estado()) return; // sin sesión ni invitado, la pantalla de acceso se encarga
    var lista = $("anuncios-lista"), vacio = $("anuncio-vacio"), nuevo = $("anuncio-nuevo");
    var titulo = $("anuncio-titulo"), texto = $("anuncio-texto"), err = $("anuncio-error"), ok = $("anuncio-ok"), cont = $("anuncio-contador"), btn = $("anuncio-publicar");
    var puede = false, huella = "", huellaEnc = "";
    var encLista = $("encuestas-lista"), encSec = $("encuestas-seccion"), anTitulo = $("anuncios-titulo");

    function cargarEncuestas(forzar) {
      return A.listarEncuestas().then(function (r) {
        if (!r.ok) return;
        var items = r.items || [];
        var h = (r.puede_votar ? "1" : "0") + items.map(function (e) {
          return e.id + ":" + (e.mi_voto || "") + ":" + (e.cerrada ? "c" : "") + ":" + e.opciones.map(function (o) { return o.votos; }).join("-");
        }).join(",");
        if (items[0]) { try { var v = localStorage.getItem(K_VISTO); if (!v || new Date(items[0].creado) > new Date(v)) localStorage.setItem(K_VISTO, items[0].creado); } catch (e) { /* nada */ } }
        encSec.hidden = items.length === 0;
        anTitulo.hidden = items.length === 0;
        if (h === huellaEnc && !forzar) return;
        huellaEnc = h;
        encLista.textContent = "";
        items.forEach(function (p) {
          var li = el("li", "anuncio anuncio-encuesta");
          li.appendChild(window.Encuestas.tarjeta(p, { puedeVotar: !!r.puede_votar, alVotar: function () { cargarEncuestas(true); }, alTerminar: function () { cargarEncuestas(true); } }));
          encLista.appendChild(li);
        });
      });
    }

    function tarjeta(a) {
      var de = a.de || {};
      var li = el("li", "anuncio");
      var cab = el("div", "anuncio-cab");
      var av = el("span", "anuncio-av"); av.setAttribute("aria-hidden", "true");
      try { A.rellenarAvatar(av, { id: de.id, usuario: de.usuario || de.nombre, avatar: typeof de.avatar === "string" && RE_AVATAR.test(de.avatar) ? de.avatar : null }, true); } catch (e) { av.textContent = String(de.nombre || "?").charAt(0).toUpperCase(); }
      var quien = el("div", "anuncio-quien");
      var nombre = el(de.id && /^[0-9a-f-]{36}$/i.test(de.id) ? "a" : "div", "anuncio-nombre");
      if (nombre.tagName === "A") nombre.href = "perfil.html?id=" + encodeURIComponent(de.id);
      nombre.appendChild(el("span", "anuncio-n", de.nombre || ""));
      try { var ir = A.iconoRol(de); if (ir) nombre.appendChild(ir); } catch (e) { /* sin icono */ }
      quien.append(nombre, el("span", "anuncio-fecha", fecha(a.creado)));
      cab.append(av, quien);
      if (puede) {
        var b = el("button", "panel-icono anuncio-borrar"); b.type = "button";
        b.setAttribute("aria-label", t("Borrar anuncio")); b.setAttribute("data-tooltip", t("Borrar anuncio"));
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/></svg>';
        b.addEventListener("click", function () { confirmarBorrado(a); });
        cab.appendChild(b);
      }
      li.append(cab, el("h3", "", a.titulo), el("p", "anuncio-texto", a.texto));
      return li;
    }
    function confirmarBorrado(a) {
      var c = el("div");
      c.appendChild(el("p", "nota", t("Este anuncio dejará de verse para todos. ¿Borrarlo?")));
      c.appendChild(el("p", "msg-texto", a.titulo));
      var no = el("button", "btn secondary", t("Cancelar")); no.type = "button";
      var si = el("button", "btn danger", t("Borrar")); si.type = "button";
      var fila = el("div", "clave-botones"); fila.append(no, si); c.appendChild(fila);
      var tj = window.Tarjeta.abrir(t("Borrar anuncio"), c, no);
      no.addEventListener("click", tj.cerrar);
      si.addEventListener("click", function () {
        si.disabled = true;
        A.borrarAnuncio(a.id).then(function (r) { tj.cerrar(); if (!r.ok && r.error !== "no_existe") { err.textContent = A.textoError(r.error); return; } cargar(true); });
      });
    }
    function cargar(forzar) {
      return A.listarAnuncios().then(function (r) {
        if (!r.ok) return;
        var items = r.items || [], h = (r.puede ? "1" : "0") + items.map(function (a) { return a.id; }).join(",");
        puede = !!r.puede; nuevo.hidden = !puede;
        // Marca como visto lo más reciente (quita el punto de la barra)
        if (items[0]) { try { localStorage.setItem(K_VISTO, items[0].creado); } catch (e) { /* nada */ } }
        if (h === huella && !forzar) return;
        huella = h;
        lista.textContent = ""; vacio.hidden = items.length > 0;
        items.forEach(function (a) { lista.appendChild(tarjeta(a)); });
      });
    }
    function ajustar() {
      texto.style.height = "auto";
      var h = Math.min(texto.scrollHeight + 2, 320);
      texto.style.height = h + "px"; texto.style.overflowY = texto.scrollHeight + 2 > 320 ? "auto" : "hidden";
    }
    texto.addEventListener("input", function () { cont.textContent = texto.value.length + " / 2000"; ok.textContent = ""; ajustar(); });
    titulo.addEventListener("input", function () { ok.textContent = ""; });
    $("anuncio-form").addEventListener("submit", function (e) {
      e.preventDefault(); err.textContent = ""; ok.textContent = "";
      var ti = titulo.value.trim(), tx = texto.value.trim();
      if (!ti) { err.textContent = A.textoError("titulo_vacio"); titulo.focus(); return; }
      if (!tx) { err.textContent = A.textoError("mensaje_vacio"); texto.focus(); return; }
      btn.disabled = true;
      A.publicarAnuncio(ti, tx).then(function (r) {
        btn.disabled = false;
        if (!r.ok) { err.textContent = A.textoError(r.error); return; }
        titulo.value = ""; texto.value = ""; cont.textContent = "0 / 2000"; ajustar(); ok.textContent = t("Anuncio publicado."); cargar(true);
      });
    });
    function todo(forzar) { cargar(forzar); if (window.Encuestas) cargarEncuestas(forzar); }
    todo(true);
    setInterval(function () { if (!document.hidden && !document.querySelector(".tarjeta-fondo")) todo(false); }, 15000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) todo(false); });
  });
})();
