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

    // Tiempo: se calcula con la hora del servidor (por si el reloj del aparato va desfasado)
    var desfase = p.ahora ? Date.now() - new Date(p.ahora).getTime() : 0;
    var fin = p.cierra ? new Date(p.cierra).getTime() : 0, ini = new Date(p.creado).getTime();
    var restante = function () { return fin - (Date.now() - desfase); };
    var terminada = !!p.cerrada || (fin && restante() <= 0);
    if (terminada) raiz.classList.add("terminada");
    var puedeVotar = !!opts.puedeVotar && !terminada;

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
      if (puedeVotar) {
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
      (terminada ? " · " + tr("Finalizada") : opts.puedeVotar ? "" : " · " + tr("Inicia sesión para votar"));
    raiz.appendChild(pie);
    // Línea de tiempo (como la del mensaje global): se vacía hasta el cierre
    if (fin) {
      var cuenta = el("div", "enc-tiempo"), txt = el("span", "enc-restante"), barra = el("div", "msg-barra enc-barra");
      barra.setAttribute("aria-hidden", "true");
      var rel = el("span", ""); barra.appendChild(rel);
      cuenta.append(txt, barra); raiz.appendChild(cuenta);
      var dur = Math.max(1, fin - ini);
      var f = function (ms) {
        var m = Math.ceil(ms / 60000);
        if (ms < 60000) return Math.max(1, Math.ceil(ms / 1000)) + " s";
        if (m < 60) return m + " min";
        if (m < 1440) return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
        return Math.floor(m / 1440) + " d" + (Math.floor((m % 1440) / 60) ? " " + Math.floor((m % 1440) / 60) + " h" : "");
      };
      var pintarTiempo = function () {
        var ms = restante();
        if (ms <= 0) { txt.textContent = tr("Finalizada"); return true; }
        txt.textContent = tr("Termina en") + " " + f(ms); return false;
      };
      if (terminada) { pintarTiempo(); rel.style.transform = "scaleX(0)"; rel.style.animation = "none"; }
      else {
        pintarTiempo();
        // La barra empieza en lo que queda y baja a 0 justo al terminar
        var ms0 = restante();
        rel.style.animation = "none"; rel.style.transformOrigin = "left";
        rel.style.transform = "scaleX(" + Math.max(0, Math.min(1, ms0 / dur)) + ")";
        requestAnimationFrame(function () { requestAnimationFrame(function () {
          rel.style.transition = "transform " + Math.max(0, restante()) + "ms linear"; rel.style.transform = "scaleX(0)";
        }); });
        var iv = setInterval(function () {
          if (!raiz.isConnected) { clearInterval(iv); return; }
          if (pintarTiempo()) {
            clearInterval(iv); raiz.classList.add("terminada");
            lista.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
            pie.textContent = total + " " + tr(total === 1 ? "voto" : "votos") + " · " + tr(p.anonima ? "Voto anónimo" : "Voto público") + " · " + tr("Finalizada");
            if (opts.alTerminar) opts.alTerminar();
          }
        }, 1000);
      }
    }
    return raiz;
  }
  window.Encuestas = { tarjeta: tarjeta };
})();
