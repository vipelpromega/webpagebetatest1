// Página «Eventos»: tres subcategorías (Temporizadores, Eventos y Proyectos) que se eligen desde la barra lateral (#temporizadores / #eventos / #proyectos)
(function () {
  "use strict";
  var vistas = { temporizadores: document.getElementById("vista-temporizadores"), eventos: document.getElementById("vista-eventos"), proyectos: document.getElementById("vista-proyectos") };
  var sub = document.getElementById("eventos-sub");
  var TEXTOS = { temporizadores: "Cuentas regresivas hasta una fecha", eventos: "Tus eventos", proyectos: "Tus proyectos" };
  if (!vistas.temporizadores || !vistas.eventos || !vistas.proyectos) return;

  function actual() {
    var h = (location.hash || "").replace("#", "").split("#")[0];
    return vistas[h] ? h : "temporizadores";
  }
  function mostrar(nombre, animar) {
    Object.keys(vistas).forEach(function (k) {
      var v = vistas[k], visible = k === nombre;
      if (visible && v.hidden) {
        v.hidden = false;
        if (animar && v.animate && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
          v.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
        }
      } else if (!visible) v.hidden = true;
    });
    if (sub) sub.textContent = TEXTOS[nombre];
    document.querySelectorAll(".side-sub a, .ev-tabs a").forEach(function (a) {
      if (a.getAttribute("data-vista") === nombre) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  mostrar(actual(), false);
  window.addEventListener("hashchange", function () { mostrar(actual(), true); });
})();
