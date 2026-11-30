// Mensajes globales: los envía el panel de administración y salen en cualquier página, arriba y al centro.
(function () {
  "use strict";
  var A = window.Auth;
  if (!A || !A.mensajesPendientes) return;
  var RE_AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var tr = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var cola = [], conocidos = {}, actual = null, cargando = false;

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }

  function mostrar(m) {
    var de = m.de || {};
    var raiz = el("div", "msg-global");
    raiz.setAttribute("role", "alert"); raiz.setAttribute("aria-label", tr("Mensaje global"));
    raiz.appendChild(el("div", "msg-etiqueta", tr("Mensaje global")));
    // Remitente: foto, nombre, rol junto al nombre y todos sus roles (como en los perfiles)
    var cab = el("div", "msg-cab");
    var av = el("span", "");
    try { A.rellenarAvatar(av, { id: de.id, usuario: de.usuario || de.nombre, avatar: typeof de.avatar === "string" && RE_AVATAR.test(de.avatar) ? de.avatar : null }, true); } catch (e) { av.textContent = String(de.nombre || "?").charAt(0).toUpperCase(); }
    av.setAttribute("aria-hidden", "true");
    var quien = el("div", "msg-quien");
    var nombre = el(de.id && /^[0-9a-f-]{36}$/i.test(de.id) ? "a" : "div", "msg-nombre");
    if (nombre.tagName === "A") nombre.href = "perfil.html?id=" + encodeURIComponent(de.id);
    nombre.appendChild(el("span", "msg-n", de.nombre || ""));
    quien.appendChild(nombre);
    if (de.usuario) quien.appendChild(el("span", "msg-usuario", "@" + de.usuario));
    var roles = []; try { roles = A.rolesDe ? A.rolesDe(de) : []; } catch (e) { roles = []; }
    if (roles.length) {
      var fila = el("div", "msg-roles"); fila.setAttribute("role", "list");
      roles.forEach(function (r) {
        var chip = el("span", "msg-rol"); chip.setAttribute("role", "listitem");
        try { var i = A.iconoDeRol(r); i.removeAttribute("title"); i.setAttribute("aria-hidden", "true"); i.removeAttribute("role"); i.removeAttribute("aria-label"); chip.appendChild(i); } catch (e) { /* sin icono */ }
        chip.appendChild(el("span", "", tr(r.nombre)));
        fila.appendChild(chip);
      });
      quien.appendChild(fila);
    }
    cab.append(av, quien);
    raiz.appendChild(cab);
    raiz.appendChild(el("p", "msg-texto", m.texto));
    var pie = el("div", "msg-pie");
    var ok = el("button", "btn", tr("Entendido")); ok.type = "button";
    pie.appendChild(ok); raiz.appendChild(pie);
    document.body.appendChild(raiz);
    actual = { id: m.id, nodo: raiz };
    var cerrado = false;
    function cerrar() {
      if (cerrado) return; cerrado = true;
      A.descartarMensaje(m.id);
      raiz.classList.add("sale");
      setTimeout(function () { raiz.remove(); actual = null; siguiente(); }, 340);
    }
    ok.addEventListener("click", cerrar);
    raiz.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); cerrar(); } });
  }
  function siguiente() {
    if (actual || !cola.length) return;
    mostrar(cola.shift());
  }
  function consultar() {
    if (document.hidden || cargando || A.estado() !== "usuario") return;
    cargando = true;
    A.mensajesPendientes().then(function (r) {
      cargando = false;
      if (!r.ok) { if (window.console) console.warn("mensajes:", r.error); return; }
      // Si un administrador retira el mensaje que está a la vista, se quita sin más
      var ids = {}; (r.items || []).forEach(function (m) { ids[m.id] = 1; });
      if (actual && !ids[actual.id]) { var n = actual.nodo; actual = null; n.classList.add("sale"); setTimeout(function () { n.remove(); siguiente(); }, 340); }
      (r.items || []).forEach(function (m) { if (!conocidos[m.id]) { conocidos[m.id] = 1; cola.push(m); } });
      siguiente();
    }, function () { cargando = false; });
  }
  function iniciar() {
    if (A.estado() !== "usuario") return;
    consultar();
    setInterval(consultar, 10000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) consultar(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
