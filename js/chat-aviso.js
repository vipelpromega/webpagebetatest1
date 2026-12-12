// Contador de mensajes sin leer en la barra lateral (solo cuentas, no invitados). Se consulta cada pocos segundos mientras la página está visible.
(function () {
  "use strict";
  var A = window.Auth;
  if (!A || !A.chatNoLeidos) return;
  var PERIODO = 5000, timer = null, ultimo = -1, ocupado = false;
  function badge() { return document.getElementById("chat-badge"); }
  function pintar(n) {
    var b = badge(); if (!b) return;
    b.hidden = !(n > 0);
    b.textContent = n > 99 ? "99+" : String(n);
    var a = b.parentNode;
    if (a && a.getAttribute) {
      var base = a.getAttribute("data-base") || a.getAttribute("aria-label").replace(/ \(\d+.*\)$/, "");
      a.setAttribute("data-base", base);
      a.setAttribute("aria-label", n > 0 ? base + " (" + b.textContent + ")" : base);
    }
  }
  // Aviso emergente de mensaje nuevo (en cualquier página menos Comunicación, donde ya se ve la lista)
  var enComunicacion = /comunicacion(\.html)?$/.test(location.pathname), vistoHasta = Date.now();
  function avisar() {
    A.chatConversaciones().then(function (r) {
      if (!r || !r.ok) return;
      var nuevos = (r.conversaciones || []).filter(function (c) {
        return c.no_leidos > 0 && !c.silenciada && !c.archivada && !c.de_mi && Date.parse(c.en) > vistoHasta - 1000;
      }).sort(function (a, b) { return Date.parse(b.en) - Date.parse(a.en); });
      vistoHasta = Date.now();
      if (!nuevos.length) return;
      var c = nuevos[0];
      function mostrar(avatar) {
        A.toast({ nombre: c.otro.nombre, usuario: c.otro.usuario, avatar: avatar, texto: (nuevos.length > 1 ? "(+" + (nuevos.length - 1) + ") " : "") + (c.texto || ""), href: "comunicacion.html?con=" + encodeURIComponent(c.otro.id), ms: 5000 });
      }
      if (!c.otro.av) { mostrar(null); return; }
      A.chatAvatares([c.otro.id]).then(function (a) {
        var f = a && a.ok && (a.avatares || []).filter(function (x) { return x.id === c.otro.id; })[0];
        mostrar(f ? f.avatar : null);
      }, function () { mostrar(null); });
    });
  }
  function consultar() {
    if (ocupado || document.hidden || A.estado() !== "usuario") return;
    ocupado = true;
    A.chatNoLeidos().then(function (r) {
      ocupado = false;
      if (r && r.ok && r.n !== ultimo) {
        var subio = ultimo >= 0 && r.n > ultimo;
        ultimo = r.n; pintar(r.n);
        if (subio && !enComunicacion) avisar();
      }
    }, function () { ocupado = false; });
  }
  function iniciar() {
    if (A.estado() !== "usuario") return;
    consultar();
    timer = setInterval(consultar, PERIODO);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) consultar(); });
    window.addEventListener("chat-leido", function () { ultimo = -1; consultar(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
