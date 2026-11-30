// Panel de administración de la página principal (rango «Administrador» y @yauyo)
(function () {
  "use strict";
  var A = window.Auth;
  var $ = function (i) { return document.getElementById(i); };
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };

  document.addEventListener("DOMContentLoaded", function () {
    if (!A || A.estado() !== "usuario") return; // sin sesión, la pantalla de acceso se encarga
    var texto = $("mensaje-texto"), cont = $("mensaje-contador"), err = $("mensaje-error"), ok = $("mensaje-ok"), btn = $("mensaje-enviar");
    var lista = $("mensaje-historial"), vacio = $("mensaje-vacio");

    function mostrarPanel(puede) { $("panel-contenido").hidden = !puede; $("panel-sin-acceso").hidden = puede; }
    mostrarPanel(A.tienePanel());

    function fecha(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(window.I18n ? window.I18n.locale() : "es-ES", { dateStyle: "medium", timeStyle: "short" }); }
    function pintarHistorial(items) {
      lista.textContent = "";
      vacio.hidden = items.length > 0;
      items.forEach(function (m) {
        var li = document.createElement("li");
        var tx = document.createElement("div"); tx.className = "panel-h-texto"; tx.textContent = m.texto;
        var meta = document.createElement("span"); meta.className = "panel-h-meta";
        meta.textContent = fecha(m.creado) + " · @" + m.de_usuario + " · " + t("lo cerraron") + " " + m.vistos;
        tx.appendChild(meta);
        var b = document.createElement("button"); b.type = "button"; b.className = "btn secondary"; b.textContent = t("Retirar");
        b.addEventListener("click", function () {
          b.disabled = true;
          A.retirarMensaje(m.id).then(function (r) { if (!r.ok && r.error !== "no_existe") { err.textContent = A.textoError(r.error); b.disabled = false; return; } cargar(); });
        });
        li.append(tx, b); lista.appendChild(li);
      });
    }
    function cargar() {
      A.mensajesEnviados().then(function (r) {
        if (r.ok) { mostrarPanel(true); pintarHistorial(r.items || []); }
        else if (r.error === "no_autorizado") mostrarPanel(false);
      });
    }
    texto.addEventListener("input", function () { cont.textContent = texto.value.length + " / 500"; ok.textContent = ""; });
    $("mensaje-form").addEventListener("submit", function (e) {
      e.preventDefault();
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
          texto.value = ""; cont.textContent = "0 / 500"; ok.textContent = t("Mensaje enviado."); cargar();
        });
      });
    });
    cargar();
  });
})();
