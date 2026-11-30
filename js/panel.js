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
  });
})();
