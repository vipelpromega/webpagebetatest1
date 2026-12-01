// Tarjeta de encuesta (compartida por la ventana global y la tarjeta «en vivo» del panel).
// Cada opción muestra su nombre con el porcentaje al lado; si el voto NO es anónimo, a un costado se ven
// hasta 4 fotos de quienes votaron y, si hay más, un «+N». La tarjeta se actualiza en el sitio (sin repintarse).
(function () {
  "use strict";
  var A = window.Auth;
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var MAX_FOTOS = 4;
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
  function etiquetaTiempo(ms) {
    if (ms < 120000) return Math.max(1, Math.ceil(ms / 1000)) + " s";
    var m = Math.ceil(ms / 60000);
    if (m < 60) return m + " min";
    if (m < 1440) return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
    return Math.floor(m / 1440) + " d" + (Math.floor((m % 1440) / 60) ? " " + Math.floor((m % 1440) / 60) + " h" : "");
  }

  // opts: { puedeVotar, alVotar(r), alTerminar(), compacta, soloVer }
  // Devuelve el nodo; además: nodo.actualizar(p) y nodo.finalizar(porAdmin)
  function tarjeta(p, opts) {
    opts = opts || {};
    p = JSON.parse(JSON.stringify(p)); // estado propio: se modifica al votar y al actualizar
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
    var terminada = !!p.cerrada || !!(fin && restante() <= 0);
    if (terminada) raiz.classList.add("terminada");

    // ----- Opciones -----
    var lista = el("ul", "enc-opciones"), refs = [];
    lista.setAttribute("role", "radiogroup"); lista.setAttribute("aria-label", p.pregunta);
    function porcentaje(o) { return p.total ? Math.round(100 * o.votos / p.total) : 0; }
    function filaVotantes(r, o) {
      var firma = p.anonima ? "" : (o.votantes || []).map(function (u) { return u.id; }).join(",") + "/" + o.votos;
      if (r.firma === firma) return;
      r.firma = firma;
      if (r.fila) { r.fila.remove(); r.fila = null; }
      var vt = p.anonima ? [] : (o.votantes || []).slice(0, MAX_FOTOS);
      if (!vt.length) return;
      var fila = el("span", "enc-votantes");
      vt.forEach(function (u) { var a = avatar(u, "enc-vot"); a.title = u.nombre || ""; fila.appendChild(a); });
      // Más votantes que fotos: un círculo con «+N»
      if (o.votos > vt.length) { var mas = el("span", "enc-mas", "+" + (o.votos - vt.length)); mas.title = (o.votos - vt.length) + " " + tr("más"); fila.appendChild(mas); }
      r.btn.appendChild(fila); r.fila = fila;
    }
    function pintarOpciones() {
      refs.forEach(function (r) {
        var o = r.o, pct = porcentaje(o), mia = p.mi_voto === o.id;
        r.btn.classList.toggle("mia", mia);
        r.btn.setAttribute("aria-checked", String(mia));
        r.pct.textContent = pct + "%";
        r.fill.style.width = pct + "%";
        r.btn.setAttribute("aria-label", o.texto + ", " + pct + "% (" + o.votos + ")");
        filaVotantes(r, o);
      });
      pintarPie();
    }
    (p.opciones || []).forEach(function (o) {
      var li = el("li"), b = el("button", "enc-op"); b.type = "button"; b.setAttribute("role", "radio");
      var fill = el("span", "enc-relleno"); fill.setAttribute("aria-hidden", "true"); b.appendChild(fill);
      var ck = el("span", "enc-ck"); ck.innerHTML = CHECK; b.appendChild(ck);
      b.appendChild(el("span", "enc-texto", o.texto));
      var pc = el("span", "enc-pct"); b.appendChild(pc);
      var r = { o: o, btn: b, fill: fill, pct: pc, fila: null, firma: null };
      refs.push(r);
      b.addEventListener("click", function () { votar(o); });
      li.appendChild(b); lista.appendChild(li);
    });
    raiz.appendChild(lista);

    var pie = el("p", "enc-pie");
    function pintarPie() {
      pie.textContent = p.total + " " + tr(p.total === 1 ? "voto" : "votos") + " · " + tr(p.anonima ? "Voto anónimo" : "Voto público") +
        (terminada ? " · " + tr("Finalizada") : (opts.puedeVotar || opts.soloVer) ? "" : " · " + tr("Inicia sesión para votar"));
    }
    function bloquear() {
      refs.forEach(function (r) {
        var bloqueado = terminada || !opts.puedeVotar;
        r.btn.disabled = bloqueado; r.btn.classList.toggle("solo-ver", bloqueado);
      });
    }
    raiz.appendChild(pie);

    // ----- Voto: se refleja al instante y se confirma con el servidor por detrás -----
    var secuencia = 0, pendientes = 0;
    function votar(o) {
      if (terminada || !opts.puedeVotar || p.mi_voto === o.id) return;
      var antes = JSON.stringify({ v: p.opciones.map(function (x) { return x.votos; }), t: p.total, m: p.mi_voto });
      p.opciones.forEach(function (x) { if (x.id === p.mi_voto) x.votos--; });
      if (!p.mi_voto) p.total++;
      o.votos++; p.mi_voto = o.id;
      pintarOpciones();
      var mio = ++secuencia; pendientes++;
      A.votarEncuesta(p.id, o.id).then(function (r) {
        pendientes--;
        if (!r || !r.ok) {
          if (mio === secuencia) { // se deshace lo que se mostró
            var a = JSON.parse(antes);
            p.opciones.forEach(function (x, i) { x.votos = a.v[i]; }); p.total = a.t; p.mi_voto = a.m;
            pintarOpciones();
          }
          if (r && r.error === "cerrada") finalizar(false);
        }
        if (opts.alVotar) opts.alVotar(r);
      });
    }

    // ----- Línea de tiempo (como la del mensaje global): se vacía hasta el cierre -----
    var cuenta = null, txt = null, rel = null, iv = null, nota = null;
    function pintarTiempo() {
      var ms = restante();
      if (ms <= 0) { txt.textContent = tr("Finalizada"); return true; }
      txt.textContent = tr("Termina en") + " " + etiquetaTiempo(ms); return false;
    }
    function notaAdmin() {
      if (nota) return;
      nota = el("p", "enc-admin", tr("Encuesta finalizada por un administrador"));
      raiz.appendChild(nota);
    }
    function terminar() {
      terminada = true; raiz.classList.add("terminada");
      bloquear(); pintarPie();
      if (iv) { clearInterval(iv); iv = null; }
    }
    function arrancarBarra() {
      var dur = Math.max(1, fin - ini);
      rel.style.animation = "none"; rel.style.transformOrigin = "left";
      rel.style.transform = "scaleX(" + Math.max(0, Math.min(1, restante() / dur)) + ")";
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (terminada) return;
        rel.style.transition = "transform " + Math.max(0, restante()) + "ms linear"; rel.style.transform = "scaleX(0)";
      }); });
    }
    if (fin) {
      cuenta = el("div", "enc-tiempo"); txt = el("span", "enc-restante");
      var barra = el("div", "msg-barra enc-barra"); barra.setAttribute("aria-hidden", "true");
      rel = el("span", ""); barra.appendChild(rel);
      cuenta.append(txt, barra); raiz.appendChild(cuenta);
      pintarTiempo();
      if (terminada) { rel.style.transform = "scaleX(0)"; rel.style.animation = "none"; }
      else {
        arrancarBarra();
        iv = setInterval(function () {
          if (!raiz.isConnected) { clearInterval(iv); iv = null; return; }
          if (pintarTiempo()) { terminar(); if (opts.alTerminar) opts.alTerminar(); }
        }, 500);
      }
    }
    if (terminada && p.finalizada_admin) notaAdmin();

    // Un administrador la cierra antes de tiempo: la barra baja a 0 con animación y aparece el aviso
    function finalizar(porAdmin) {
      if (terminada && (!porAdmin || nota)) return;
      if (rel && !terminada) {
        var m = /matrix\(([^,]+),/.exec(getComputedStyle(rel).transform || "");
        rel.style.transition = "none"; rel.style.transform = "scaleX(" + (m ? m[1] : 1) + ")";
        void rel.offsetWidth;
        rel.style.transition = "transform .8s cubic-bezier(.16, 1, .3, 1)"; rel.style.transform = "scaleX(0)";
      }
      if (txt) txt.textContent = tr("Finalizada");
      terminar();
      if (porAdmin) notaAdmin();
    }

    // Datos nuevos del servidor (votos, fotos, cierre): se actualiza lo que cambió sin repintar todo
    function actualizar(n) {
      var nuevoCierra = n.cierra ? new Date(n.cierra).getTime() : 0;
      if (n.ahora) desfase = Date.now() - new Date(n.ahora).getTime();
      if (n.cerrada && !terminada) { p.finalizada_admin = !!n.finalizada_admin; p.total = n.total; mezclar(n); finalizar(!!n.finalizada_admin); return; }
      if (pendientes > 0 && !n.cerrada) return; // hay un voto en camino: no se pisa lo que ya se ve
      if (nuevoCierra && fin && nuevoCierra !== fin && !terminada) { fin = nuevoCierra; arrancarBarra(); }
      mezclar(n);
      if (n.cerrada && n.finalizada_admin) notaAdmin();
    }
    function mezclar(n) {
      p.total = n.total; p.anonima = n.anonima;
      p.mi_voto = n.mi_voto || null;
      (n.opciones || []).forEach(function (no) {
        refs.forEach(function (r) { if (r.o.id === no.id) { r.o.votos = no.votos; r.o.votantes = no.votantes; } });
      });
      pintarOpciones();
    }

    bloquear(); pintarOpciones();
    // El relleno se anima desde 0 hasta su porcentaje
    refs.forEach(function (r) { r.fill.style.width = "0%"; });
    requestAnimationFrame(function () { requestAnimationFrame(function () { refs.forEach(function (r) { r.fill.style.width = porcentaje(r.o) + "%"; }); }); });
    raiz.actualizar = actualizar; raiz.finalizar = finalizar;
    return raiz;
  }
  window.Encuestas = { tarjeta: tarjeta };
})();
