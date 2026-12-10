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
  function consultar() {
    if (ocupado || document.hidden || A.estado() !== "usuario") return;
    ocupado = true;
    A.chatNoLeidos().then(function (r) {
      ocupado = false;
      if (r && r.ok && r.n !== ultimo) { ultimo = r.n; pintar(r.n); }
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
