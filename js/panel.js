// Panel de administración de la página principal (rango «Administrador» y @yauyo)
(function () {
  "use strict";
  var A = window.Auth;
  var $ = function (i) { return document.getElementById(i); };
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };

  document.addEventListener("DOMContentLoaded", function () {
    if (!A || A.estado() !== "usuario") return; // sin sesión, la pantalla de acceso se encarga
    var texto = $("mensaje-texto"), cont = $("mensaje-contador"), err = $("mensaje-error"), ok = $("mensaje-ok"), btn = $("mensaje-enviar");
    var listaAbierta = null; // lista de la tarjeta «Enviados recientemente», si está abierta

    function mostrarPanel(puede) { $("panel-contenido").hidden = !puede; $("panel-sin-acceso").hidden = puede; }
    mostrarPanel(A.tienePanel());

    // El cuadro empieza con una línea y crece según se escribe
    function ajustar() {
      texto.style.height = "auto";
      var h = Math.min(texto.scrollHeight + 2, 220);
      texto.style.height = h + "px";
      texto.style.overflowY = texto.scrollHeight + 2 > 220 ? "auto" : "hidden";
    }

    function fecha(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(window.I18n ? window.I18n.locale() : "es-ES", { dateStyle: "medium", timeStyle: "short" }); }
    function pintarHistorial(l, vacio, items) {
      l.textContent = "";
      vacio.hidden = items.length > 0; l.hidden = items.length === 0;
      items.forEach(function (m) {
        var li = document.createElement("li");
        var tx = document.createElement("div"); tx.className = "panel-h-texto"; tx.textContent = m.texto;
        var meta = document.createElement("span"); meta.className = "panel-h-meta";
        meta.textContent = fecha(m.creado) + " · @" + m.de_usuario + " · " + t("lo cerraron") + " " + m.vistos;
        tx.appendChild(meta);
        var b = document.createElement("button"); b.type = "button"; b.className = "btn secondary"; b.textContent = t("Retirar");
        b.addEventListener("click", function () {
          b.disabled = true;
          A.retirarMensaje(m.id).then(function (r) { if (!r.ok && r.error !== "no_existe") { err.textContent = A.textoError(r.error); b.disabled = false; return; } refrescar(); });
        });
        li.append(tx, b); l.appendChild(li);
      });
    }
    var vacioAbierto = null;
    function refrescar() {
      A.mensajesEnviados().then(function (r) {
        if (r.ok) { if (listaAbierta) pintarHistorial(listaAbierta, vacioAbierto, r.items || []); }
        else if (r.error === "no_autorizado") mostrarPanel(false);
      });
    }
    // Botón del reloj: abre una tarjeta flotante con los mensajes enviados
    $("mensaje-historial-btn").addEventListener("click", function () {
      var c = document.createElement("div");
      var vacio = document.createElement("p"); vacio.className = "nota panel-vacio"; vacio.textContent = t("Todavía no has enviado mensajes."); vacio.hidden = true;
      var l = document.createElement("ul"); l.className = "panel-historial"; l.id = "mensaje-historial";
      var cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "btn secondary"; cerrar.textContent = t("Cerrar");
      var fila = document.createElement("div"); fila.className = "clave-botones"; fila.appendChild(cerrar);
      c.append(vacio, l, fila);
      var tj = window.Tarjeta.abrir(t("Enviados recientemente"), c, cerrar, function () { listaAbierta = null; vacioAbierto = null; });
      cerrar.addEventListener("click", tj.cerrar);
      listaAbierta = l; vacioAbierto = vacio;
      refrescar();
    });

    function enviar() {
      err.textContent = ""; ok.textContent = "";
      var v = texto.value.trim();
      if (!v) { err.textContent = A.textoError("mensaje_vacio"); texto.focus(); return; }
      // Confirmación: el mensaje le llega a todo el mundo
      var c = document.createElement("div");
      var p = document.createElement("p"); p.className = "nota"; p.textContent = t("Este mensaje se mostrará a todos, usuarios e invitados. ¿Enviarlo?");
      var cita = document.createElement("p"); cita.className = "msg-texto"; cita.textContent = v;
      var no = document.createElement("button"); no.type = "button"; no.className = "btn secondary"; no.textContent = t("Cancelar");
      var si = document.createElement("button"); si.type = "button"; si.className = "btn"; si.textContent = t("Enviar a todos");
      var fila = document.createElement("div"); fila.className = "clave-botones"; fila.append(no, si);
      c.append(p, cita, fila);
      var tj = window.Tarjeta.abrir(t("Enviar mensaje global"), c, no);
      no.addEventListener("click", tj.cerrar);
      si.addEventListener("click", function () {
        si.disabled = true; btn.disabled = true;
        A.enviarMensajeGlobal(v).then(function (r) {
          btn.disabled = false; tj.cerrar();
          if (!r.ok) { err.textContent = A.textoError(r.error); return; }
          texto.value = ""; cont.textContent = "0 / 500"; ajustar(); ok.textContent = t("Mensaje enviado."); refrescar();
        });
      });
    }
    texto.addEventListener("input", function () { cont.textContent = texto.value.length + " / 500"; ok.textContent = ""; ajustar(); });
    // Enter envía; Mayús+Enter hace un salto de línea
    texto.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); } });
    $("mensaje-form").addEventListener("submit", function (e) { e.preventDefault(); enviar(); });
    ajustar();

    // ---------- Animación de las tarjetas al moverse o cambiar de tamaño (técnica FLIP) ----------
    var sinMovimiento = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; };
    var rejilla = $("panel-contenido");
    function cambiar(fn) {
      var tarjetas = Array.prototype.slice.call(rejilla.children).filter(function (n) { return n.classList.contains("card"); });
      var antes = tarjetas.map(function (c) { return { c: c, visible: !c.hidden, r: c.hidden ? null : c.getBoundingClientRect() }; });
      fn();
      if (sinMovimiento() || !rejilla.animate) return;
      antes.forEach(function (a) {
        var c = a.c; if (c.hidden) return;
        if (!a.visible) { // tarjeta nueva: entra con suavidad
          c.animate([{ opacity: 0, transform: "translateY(16px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.16, 1, .3, 1)" });
          return;
        }
        var d = c.getBoundingClientRect(), r = a.r;
        if (Math.abs(r.left - d.left) < 1 && Math.abs(r.top - d.top) < 1 && Math.abs(r.width - d.width) < 1 && Math.abs(r.height - d.height) < 1) return;
        c.getAnimations().forEach(function (an) { if (an.id === "ajuste") an.cancel(); });
        c.classList.add("ajustando");
        var an = c.animate([
          { transform: "translate(" + (r.left - d.left) + "px," + (r.top - d.top) + "px)", width: r.width + "px", height: r.height + "px" },
          { transform: "none", width: d.width + "px", height: d.height + "px" }
        ], { duration: 420, easing: "cubic-bezier(.16, 1, .3, 1)" });
        an.id = "ajuste";
        an.onfinish = an.oncancel = function () { c.classList.remove("ajustando"); };
      });
    }

    // ---------- Pestañas Mensajes / Encuestas ----------
    var tabs = [$("tab-mensajes"), $("tab-encuestas")], vistas = [$("vista-mensajes"), $("vista-encuestas")];
    function elegir(i, foco) {
      cambiar(function () { tabs.forEach(function (b, k) { b.setAttribute("aria-selected", k === i ? "true" : "false"); b.tabIndex = k === i ? 0 : -1; vistas[k].hidden = k !== i; }); });
      vistaEncuestas = i === 1; if (typeof hayVivas === "function") hayVivas();
      if (foco) tabs[i].focus();
    }
    tabs.forEach(function (b, i) {
      b.addEventListener("click", function () { elegir(i); });
      b.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); elegir((i + 1) % 2, true); }
      });
    });

    // ---------- Encuestas ----------
    var MIN = 2, MAX = 10;
    var ops = $("encuesta-ops"), eerr = $("encuesta-error"), eok = $("encuesta-ok"), ebtn = $("encuesta-enviar"), agregar = $("encuesta-agregar");
    function numerar() {
      var lis = ops.children;
      Array.prototype.forEach.call(lis, function (li, i) {
        li.querySelector(".enc-n-op").textContent = (i + 1) + ".";
        li.querySelector("input").setAttribute("aria-label", t("Opción") + " " + (i + 1));
        li.querySelector(".enc-quitar").disabled = lis.length <= MIN;
      });
      agregar.disabled = lis.length >= MAX;
    }
    function nuevaOpcion(foco) {
      if (ops.children.length >= MAX) return;
      var li = document.createElement("li");
      var n = document.createElement("span"); n.className = "enc-n-op"; n.setAttribute("aria-hidden", "true");
      var box = document.createElement("div"); box.className = "f-box";
      var inp = document.createElement("input"); inp.type = "text"; inp.className = "f-input"; inp.maxLength = 100; inp.placeholder = t("Escribe una opción");
      box.appendChild(inp);
      var q = document.createElement("button"); q.type = "button"; q.className = "panel-icono enc-quitar"; q.setAttribute("aria-label", t("Quitar opción")); q.setAttribute("data-tooltip", t("Quitar opción"));
      q.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      q.addEventListener("click", function () {
        if (ops.children.length <= MIN) return;
        li.classList.add("sale");
        setTimeout(function () { cambiar(function () { li.remove(); numerar(); }); }, 160);
      });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var sig = li.nextElementSibling; if (sig) sig.querySelector("input").focus(); else if (ops.children.length < MAX) nuevaOpcion(true); }
      });
      cambiar(function () { li.append(n, box, q); ops.appendChild(li); numerar(); });
      if (foco) inp.focus();
    }
    function reiniciarEncuesta() {
      ops.textContent = ""; nuevaOpcion(); nuevaOpcion();
      $("encuesta-pregunta").value = ""; $("encuesta-anonima").checked = false; durNum.value = "60";
    }
    var durNum = $("encuesta-dur");
    reiniciarEncuesta();
    agregar.addEventListener("click", function () { nuevaOpcion(true); });
    [$("encuesta-pregunta"), $("encuesta-anonima")].forEach(function (e) { e.addEventListener("input", function () { eok.textContent = ""; }); });

    function publicar() {
      eerr.textContent = ""; eok.textContent = "";
      var preg = $("encuesta-pregunta").value.trim();
      var valores = Array.prototype.map.call(ops.querySelectorAll("input"), function (i) { return i.value.trim(); });
      var anonima = $("encuesta-anonima").checked;
      var segundos = Math.floor(Number(durNum.value));
      if (!(segundos >= 1) || segundos > 604800) { eerr.textContent = A.textoError("duracion"); durNum.focus(); return; }
      if (!preg) { eerr.textContent = A.textoError("pregunta_vacia"); $("encuesta-pregunta").focus(); return; }
      var llenas = valores.filter(Boolean);
      if (llenas.length < MIN) { eerr.textContent = A.textoError("pocas_opciones"); return; }
      var vistos = {};
      for (var k = 0; k < llenas.length; k++) {
        var clave = llenas[k].toLowerCase();
        if (vistos[clave]) { eerr.textContent = A.textoError("opcion_repetida"); return; }
        vistos[clave] = 1;
      }
      var c = document.createElement("div");
      var p = document.createElement("p"); p.className = "nota"; p.textContent = t("Esta encuesta se mostrará a todos los usuarios. ¿Publicarla?");
      var cita = document.createElement("p"); cita.className = "msg-texto"; cita.textContent = preg;
      var ul = document.createElement("ul"); ul.className = "enc-resumen";
      llenas.forEach(function (o) { var li = document.createElement("li"); li.textContent = o; ul.appendChild(li); });
      var tipo = document.createElement("p"); tipo.className = "nota"; tipo.textContent = (anonima ? t("Voto anónimo") : t("Voto público")) + " · " + t("Termina en") + " " + segundos + " " + t("segundos");
      var no = document.createElement("button"); no.type = "button"; no.className = "btn secondary"; no.textContent = t("Cancelar");
      var si = document.createElement("button"); si.type = "button"; si.className = "btn"; si.textContent = t("Publicar encuesta");
      var fila = document.createElement("div"); fila.className = "clave-botones"; fila.append(no, si);
      c.append(p, cita, ul, tipo, fila);
      var tj = window.Tarjeta.abrir(t("Publicar encuesta"), c, no);
      no.addEventListener("click", tj.cerrar);
      si.addEventListener("click", function () {
        si.disabled = true; ebtn.disabled = true;
        A.publicarEncuesta(preg, llenas, anonima, segundos).then(function (r) {
          ebtn.disabled = false; tj.cerrar();
          if (!r.ok) { eerr.textContent = A.textoError(r.error); return; }
          reiniciarEncuesta(); eok.textContent = t("Encuesta publicada."); refrescarEncuestas(); consultarVivas();
        });
      });
    }
    $("encuesta-form").addEventListener("submit", function (e) { e.preventDefault(); publicar(); });
    $("encuesta-pregunta").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var i = ops.querySelector("input"); if (i) i.focus(); } });

    // ---------- Encuestas en vivo (tarjeta al costado) ----------
    var vivo = $("tarjeta-vivo"), vivoLista = $("vivo-lista"), vivas = {}, vistaEncuestas = false;
    function quitarViva(id, ms) {
      var v = vivas[id]; if (!v || v.saliendo) return; v.saliendo = true;
      setTimeout(function () {
        v.li.classList.add("sale"); // se desvanece y luego la tarjeta se ajusta
        setTimeout(function () { cambiar(function () { v.li.remove(); delete vivas[id]; }); hayVivas(); }, sinMovimiento() ? 0 : 320);
      }, ms || 0);
    }
    var saliendoVivo = null;
    function hayVivas() {
      var quiere = vistaEncuestas && Object.keys(vivas).length > 0;
      if (quiere) {
        if (saliendoVivo) { saliendoVivo.cancel(); saliendoVivo = null; }
        if (vivo.hidden) cambiar(function () { vivo.hidden = false; });
      } else if (!vivo.hidden && !saliendoVivo) {
        if (sinMovimiento() || !vivo.animate) { cambiar(function () { vivo.hidden = true; }); return; }
        // La tarjeta se desvanece y, al irse, la de crear encuestas se ensancha con animación
        var an = saliendoVivo = vivo.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-12px) scale(.98)" }], { duration: 280, easing: "cubic-bezier(.7, 0, .84, 0)", fill: "forwards" });
        an.onfinish = function () { saliendoVivo = null; cambiar(function () { vivo.hidden = true; }); an.cancel(); };
      }
    }
    function consultarVivas() {
      if (!A.tienePanel() || document.hidden || !window.Encuestas) return;
      A.listarEncuestas().then(function (r) {
        if (!r.ok) return;
        var items = r.items || [], ids = {};
        items.forEach(function (e) {
          ids[e.id] = e;
          var v = vivas[e.id];
          if (v) { if (!v.saliendo) { v.tarjeta.actualizar(e); if (e.cerrada) { v.boton.disabled = true; quitarViva(e.id, 4000); } } return; }
          if (e.cerrada) return;
          var li = document.createElement("li"); li.className = "vivo-item";
          var tj = window.Encuestas.tarjeta(e, { puedeVotar: false, soloVer: true });
          var fin = document.createElement("button"); fin.type = "button"; fin.className = "btn danger vivo-fin"; fin.textContent = t("Finalizar encuesta");
          fin.addEventListener("click", function () {
            fin.disabled = true;
            A.finalizarEncuesta(e.id).then(function (x) {
              if (!x.ok && x.error !== "cerrada") { eerr.textContent = A.textoError(x.error); fin.disabled = false; return; }
              tj.finalizar(true); quitarViva(e.id, 3500);
            });
          });
          cambiar(function () { li.append(tj, fin); vivoLista.appendChild(li); vivas[e.id] = { li: li, tarjeta: tj, boton: fin, saliendo: false }; });
        });
        Object.keys(vivas).forEach(function (id) { if (!ids[id]) quitarViva(id); }); // retirada
        hayVivas();
      });
    }
    var conEnc = function (fn) { if (window.Encuestas) return fn(); var s = document.createElement("script"); s.src = "js/encuestas.js"; s.onload = fn; document.head.appendChild(s); };
    conEnc(function () { consultarVivas(); setInterval(consultarVivas, 3000); });

    // Historial de encuestas (tarjeta flotante)
    var encLista = null, encVacio = null;
    function pintarEncuestas(items) {
      encLista.textContent = "";
      encVacio.hidden = items.length > 0; encLista.hidden = items.length === 0;
      items.forEach(function (e) {
        var li = document.createElement("li");
        var tx = document.createElement("div"); tx.className = "panel-h-texto"; tx.textContent = e.pregunta;
        var meta = document.createElement("span"); meta.className = "panel-h-meta";
        meta.textContent = fecha(e.creado) + " · " + e.total + " " + t(e.total === 1 ? "voto" : "votos") + " · " + t(e.anonima ? "Voto anónimo" : "Voto público") + (e.cierra ? " · " + t(e.cerrada ? "Finalizada" : "Termina") + " " + fecha(e.cierra) : "");
        tx.appendChild(meta);
        var b = document.createElement("button"); b.type = "button"; b.className = "btn secondary"; b.textContent = t("Retirar");
        b.addEventListener("click", function () {
          b.disabled = true;
          A.retirarEncuesta(e.id).then(function (r) { if (!r.ok && r.error !== "no_existe") { eerr.textContent = A.textoError(r.error); b.disabled = false; return; } refrescarEncuestas(); });
        });
        li.append(tx, b); encLista.appendChild(li);
      });
    }
    function refrescarEncuestas() {
      if (!encLista) return;
      A.listarEncuestas().then(function (r) { if (r.ok && encLista) pintarEncuestas(r.items || []); });
    }
    $("encuesta-historial-btn").addEventListener("click", function () {
      var c = document.createElement("div");
      var vacio = document.createElement("p"); vacio.className = "nota panel-vacio"; vacio.textContent = t("Todavía no hay encuestas."); vacio.hidden = true;
      var l = document.createElement("ul"); l.className = "panel-historial"; l.id = "encuesta-historial";
      var cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "btn secondary"; cerrar.textContent = t("Cerrar");
      var fila = document.createElement("div"); fila.className = "clave-botones"; fila.appendChild(cerrar);
      c.append(vacio, l, fila);
      var tj = window.Tarjeta.abrir(t("Encuestas publicadas"), c, cerrar, function () { encLista = null; encVacio = null; });
      cerrar.addEventListener("click", tj.cerrar);
      encLista = l; encVacio = vacio;
      refrescarEncuestas();
    });
  });
})();
