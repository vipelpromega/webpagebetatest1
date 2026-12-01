// Barra lateral expandible. Se carga en <head>: el estado guardado se aplica
// antes de pintar la página para evitar parpadeos.
(function () {
  var KEY = "barra";
  var root = document.documentElement;

  try {
    if (localStorage.getItem(KEY) === "1") root.classList.add("sb-open");
  } catch (e) { /* sin almacenamiento */ }

  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("sidebar-toggle");
    if (!btn) return;
    var label = btn.querySelector(".label");

    function sync() {
      var open = root.classList.contains("sb-open");
      var text = open ? "Contraer barra" : "Expandir barra";
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", text);
      btn.setAttribute("data-tooltip", text);
      if (label) label.textContent = open ? "Contraer" : "Expandir";
    }

    btn.addEventListener("click", function () {
      var open = root.classList.toggle("sb-open");
      try { localStorage.setItem(KEY, open ? "1" : "0"); } catch (e) { /* sin almacenamiento */ }
      sync();
    });

    // Clic fuera de la barra desplegada: se contrae
    document.addEventListener("click", function (ev) {
      if (!root.classList.contains("sb-open")) return;
      var nav = document.querySelector(".sidebar");
      if (nav && nav.contains(ev.target)) return;
      root.classList.remove("sb-open");
      try { localStorage.setItem(KEY, "0"); } catch (e) { /* sin almacenamiento */ }
      sync();
    });

    sync();

    // Subcategorías de «Eventos»: lista desplegable con una flecha que solo se ve con la barra extendida
    var grupo = document.getElementById("grupo-eventos"), flecha = document.getElementById("flecha-eventos");
    if (grupo && flecha) {
      var KG = "sub-eventos", enPagina = /eventos\.html$/.test(location.pathname);
      var abierto = false;
      try { abierto = localStorage.getItem(KG) === "1"; } catch (e) { /* sin almacenamiento */ }
      function pintar() {
        grupo.classList.toggle("abierto", abierto);
        flecha.setAttribute("aria-expanded", String(abierto));
        var t = abierto ? "Ocultar subcategorías de Eventos" : "Mostrar subcategorías de Eventos";
        flecha.setAttribute("aria-label", t);
      }
      if (enPagina && !abierto) { abierto = true; }
      pintar();
      flecha.addEventListener("click", function () {
        abierto = !abierto; pintar();
        try { localStorage.setItem(KG, abierto ? "1" : "0"); } catch (e) { /* sin almacenamiento */ }
      });
    }
  });
})();
