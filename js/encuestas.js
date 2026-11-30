// Tarjeta de encuesta (compartida por la página Anuncios y el aviso flotante).
// Cada opción muestra su nombre con el porcentaje al lado; si el voto NO es anónimo, a un costado se ven las fotos de quienes votaron.
(function () {
  "use strict";
  var A = window.Auth;
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var tr = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function fecha(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(window.I18n ? window.I18n.locale() : "es-ES", { dateStyle: "long", timeStyle: "short" }); }
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function avatar(u, cls) {
    var n = el("span", cls); n.setAttribute("aria-hidden", "true");
    try { A.rellenarAvatar(n, { id: u.id, usuario: u.usuario || u.nombre, avatar: typeof u.avatar === "string" && RE_AVATAR.test(u.avatar) ? u.avatar : null }, true); } catch (e) { n.textContent = String(u.nombre || "?").charAt(0).toUpperCase(); }
    n.classList.add(cls);
    return n;
  }

  // opts: { puedeVotar: bool, alVotar: function(), compacta: bool }
  function tarjeta(p, opts) {
    opts = opts || {};
    var raiz = el("div", "encuesta" + (opts.compacta ? " compacta" : ""));
    var de = p.de || {};
    var cab = el("div", "enc-cab");
    cab.appendChild(avatar({ id: de.id, usuario: de.usuario, nombre: de.nombre, avatar: de.avatar }, "enc-av"));
    var quien = el("div", "enc-quien");
    var nombre = el("div", "enc-nombre"); nombre.appendChild(el("span", "enc-n", de.nombre || ""));
    try { var ir = A.iconoRol(de); if (ir) nombre.appendChild(ir); } catch (e) { /* sin icono */ }
    quien.append(nombre, el("span", "enc-fecha", fecha(p.creado)));
    cab.appendChild(quien);
    raiz.appendChild(cab);
    raiz.appendChild(el("h3", "enc-pregunta", p.pregunta));

    var total = p.total || 0, lista = el("ul", "enc-opciones");
    lista.setAttribute("role", "radiogroup"); lista.setAttribute("aria-label", p.pregunta);
    (p.opciones || []).forEach(function (o) {
      var pct = total ? Math.round(100 * o.votos / total) : 0;
      var li = el("li");
      var b = el("button", "enc-op" + (p.mi_voto === o.id ? " mia" : "")); b.type = "button";
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(p.mi_voto === o.id));
      var fill = el("span", "enc-relleno"); fill.setAttribute("aria-hidden", "true");
      b.appendChild(fill);
      var ck = el("span", "enc-ck"); ck.innerHTML = CHECK; b.appendChild(ck);
      b.appendChild(el("span", "enc-texto", o.texto));
      b.appendChild(el("span", "enc-pct", pct + "%"));
      // Voto público: fotos de quienes votaron, a un costado dentro de la opción
      var vt = o.votantes || [];
      if (!p.anonima && vt.length) {
        var fila = el("span", "enc-votantes");
        vt.forEach(function (u) { var a = avatar(u, "enc-vot"); a.title = u.nombre || ""; fila.appendChild(a); });
        if (o.votos > vt.length) fila.appendChild(el("span", "enc-mas", "+" + (o.votos - vt.length)));
        b.appendChild(fila);
      }
      b.setAttribute("aria-label", o.texto + ", " + pct + "% (" + o.votos + ")");
      if (opts.puedeVotar) {
        b.addEventListener("click", function () {
          if (p.mi_voto === o.id) return;
          lista.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
          A.votarEncuesta(p.id, o.id).then(function (r) { if (!r || !r.ok) lista.querySelectorAll("button").forEach(function (x) { x.disabled = false; }); if (opts.alVotar) opts.alVotar(r); });
        });
      } else { b.disabled = true; b.classList.add("solo-ver"); }
      li.appendChild(b); lista.appendChild(li);
      // El relleno se anima desde 0 hasta su porcentaje
      requestAnimationFrame(function () { requestAnimationFrame(function () { fill.style.width = pct + "%"; }); });
    });
    raiz.appendChild(lista);
    var pie = el("p", "enc-pie");
    pie.textContent = total + " " + tr(total === 1 ? "voto" : "votos") + " · " + tr(p.anonima ? "Voto anónimo" : "Voto público") +
      (opts.puedeVotar ? "" : " · " + tr("Inicia sesión para votar"));
    raiz.appendChild(pie);
    return raiz;
  }
  window.Encuestas = { tarjeta: tarjeta };
})();
