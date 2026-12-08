// Lista desplegable para filtrar (Eventos y Proyectos): botón con la opción actual y un menú con puntos de color, contadores y marca de selección.
// Teclado: ↑ ↓ Inicio Fin, Enter o espacio para elegir, Esc para cerrar, letras para saltar a una opción.
(function () {
  "use strict";
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var SVG = "http://www.w3.org/2000/svg", n = 0;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function svg(d, cls) { var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); var p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); s.appendChild(p); return s; }
  var abierto = null;
  document.addEventListener("pointerdown", function (e) { if (abierto && !abierto.raiz.contains(e.target)) abierto.cerrar(); }, true);
  window.addEventListener("blur", function () { if (abierto) abierto.cerrar(); });
  window.addEventListener("resize", function () { if (abierto) abierto.cerrar(); });

  // opciones: [{ valor, texto, color? }]; opts: { etiqueta, valor, alCambiar }
  function crear(cont, opciones, opts) {
    opts = opts || {}; var id = "fl" + (++n), valor = opts.valor != null ? opts.valor : opciones[0].valor, cuentas = {};
    var raiz = el("div", "fl"), btn = el("button", "fl-btn"), menu = el("div", "fl-menu"), ops = [];
    btn.type = "button"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-controls", id); if (opts.etiqueta) btn.setAttribute("aria-label", t(opts.etiqueta));
    menu.id = id; menu.setAttribute("role", "listbox"); menu.hidden = true; if (opts.etiqueta) menu.setAttribute("aria-label", t(opts.etiqueta));
    var bPunto = el("span", "fl-punto"), bTxt = el("span", "fl-txt"), bIco = svg("M6 9l6 6 6-6", "fl-flecha");
    btn.append(bPunto, bTxt, bIco);
    function punto(span, o) { span.classList.toggle("fl-sin", !o.color); if (o.color) span.style.setProperty("--c", o.color); }
    opciones.forEach(function (o) {
      var b = el("div", "fl-op"); b.setAttribute("role", "option"); b.tabIndex = -1; b.setAttribute("data-valor", o.valor);
      var p = el("span", "fl-punto"); punto(p, o);
      b.append(p, el("span", "fl-txt", t(o.texto)), el("span", "fl-cuenta"), svg("M5 12.5l4.5 4.5L19 7.5", "fl-marca"));
      b.addEventListener("click", function () { elegir(o.valor); cerrar(); btn.focus(); });
      b.addEventListener("pointermove", function () { if (document.activeElement !== b) b.focus({ preventScroll: true }); });
      menu.appendChild(b); ops.push({ o: o, nodo: b });
    });
    function pinta() {
      ops.forEach(function (x) { var sel = x.o.valor === valor; x.nodo.setAttribute("aria-selected", String(sel)); var c = cuentas[x.o.valor]; x.nodo.querySelector(".fl-cuenta").textContent = c == null ? "" : String(c); if (sel) { bTxt.textContent = t(x.o.texto); punto(bPunto, x.o); } });
      btn.classList.toggle("fl-activo", valor !== opciones[0].valor);
    }
    function elegir(v) { if (v === valor) return; valor = v; pinta(); if (opts.alCambiar) opts.alCambiar(v); }
    function abrir() {
      if (!menu.hidden) return; if (abierto && abierto !== api) abierto.cerrar();
      menu.hidden = false; btn.setAttribute("aria-expanded", "true"); raiz.classList.add("fl-abierto"); abierto = api;
      var sel = ops.filter(function (x) { return x.o.valor === valor; })[0]; (sel || ops[0]).nodo.focus({ preventScroll: true });
    }
    function cerrar() { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); raiz.classList.remove("fl-abierto"); if (abierto === api) abierto = null; }
    btn.addEventListener("click", function () { if (menu.hidden) abrir(); else cerrar(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); abrir(); } });
    menu.addEventListener("keydown", function (e) {
      var i = ops.map(function (x) { return x.nodo; }).indexOf(document.activeElement), k = e.key;
      function ir(j) { e.preventDefault(); ops[(j + ops.length) % ops.length].nodo.focus(); }
      if (k === "ArrowDown") ir(i + 1); else if (k === "ArrowUp") ir(i - 1); else if (k === "Home") ir(0); else if (k === "End") ir(ops.length - 1);
      else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(); btn.focus(); }
      else if (k === "Tab") cerrar();
      else if ((k === "Enter" || k === " ") && i >= 0) { e.preventDefault(); elegir(ops[i].o.valor); cerrar(); btn.focus(); }
      else if (k.length === 1 && /\S/.test(k)) { var l = k.toLowerCase(), j; for (var q = 1; q <= ops.length; q++) { j = (i + q) % ops.length; if (t(ops[j].o.texto).toLowerCase().charAt(0) === l) { ir(j); break; } } }
    });
    raiz.append(btn, menu); cont.replaceChildren(raiz); pinta();
    var api = { raiz: raiz, cerrar: cerrar, valor: function () { return valor; }, poner: function (v) { valor = v; pinta(); }, contar: function (o) { cuentas = o || {}; pinta(); } };
    return api;
  }
  window.Filtro = { crear: crear };
})();
