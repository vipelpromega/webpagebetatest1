// Eventos → «Música en cola»: cualquier cuenta propone música (máx. 5 en cola entre todas); un administrador la aprueba
// y suena una vez en la música de espera. Los administradores ven aquí todas las propuestas y las aprueban o rechazan.
(function () {
  "use strict";
  if (window.MusicaCola) return;
  var A = window.Auth;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var MAX_BYTES = 6 * 1024 * 1024, MAX_COLA = 5;
  var TIPOS = /^audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg|wav|x-wav|webm)$/;
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function icono(d) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.appendChild(p); return s; }
  var D_MAS = "M12 5v14M5 12h14", D_BASURA = "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6", D_PLAY = "M8 5.5v13l11-6.5z", D_STOP = "M7 7h10v10H7z", D_OK = "M5 12.5l4.5 4.5L19 7.5", D_NO = "M6 6l12 12M18 6L6 18";
  function error(r) { if (A.toast) A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4500, texto: A.textoError(r && r.error) }); }
  function refrescarFondo() { if (window.Latidos) window.Latidos.recargar(); }

  var prev = null;   // vista previa de un administrador
  function parar() { if (prev) { prev.a.pause(); prev.b.replaceChildren(icono(D_PLAY)); prev.b.setAttribute("aria-pressed", "false"); prev = null; } }

  function abrir() {
    A.colaListar().then(function (r) {
      if (!r || !r.ok) { error(r); return; }
      construir({ adm: !!r.puede_editar, total: r.total || 0, items: r.items || [] });
    });
  }

  function construir(st) {
    var cont = el("div", "tarjeta-form me-form mc-form");
    cont.appendChild(el("p", "nota me-nota", st.adm ? t("Aprueba o rechaza la música que proponen las cuentas. Las aprobadas suenan una vez.") : t("Propón una música: un administrador la revisa antes de que suene. Solo cabe un máximo de 5 en la cola.")));
    var cuenta = el("p", "mc-cuenta"); cont.appendChild(cuenta);

    var f = el("div", "me-fila"); f.appendChild(el("span", "me-et", t("Música")));
    var archivo = el("input"); archivo.type = "file"; archivo.accept = "audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/wav,audio/x-wav,audio/webm,.mp3,.m4a,.ogg,.wav"; archivo.className = "sr-only"; archivo.tabIndex = -1; archivo.setAttribute("aria-hidden", "true");
    var añadir = el("button", "btn secondary me-btn"); añadir.type = "button"; añadir.append(icono(D_MAS), el("span", "", t("Añadir a la cola")));
    f.append(añadir, archivo); cont.appendChild(f);
    cont.appendChild(el("p", "nota me-nota", t("MP3, M4A, OGG o WAV, de hasta 6 MB.")));
    var err = el("p", "f-error"); err.setAttribute("role", "alert"); cont.appendChild(err);
    var lista = el("ul", "me-lista mc-lista"), vacia = el("p", "nota me-vacia", t("La cola está vacía.")); cont.append(lista, vacia);
    var cerrar = el("button", "btn", t("Cerrar")); cerrar.type = "button"; var fila = el("div", "clave-botones"); fila.appendChild(cerrar); cont.appendChild(fila);
    var tj = window.Tarjeta.abrir("Música en cola", cont, añadir, parar); tj.nodo.classList.add("me-tarjeta");
    cerrar.addEventListener("click", tj.cerrar);

    function recargar() { return A.colaListar().then(function (r) { if (r && r.ok) { st.total = r.total || 0; st.items = r.items || []; pintar(); refrescarFondo(); } else error(r); }); }
    function pintar() {
      parar(); lista.replaceChildren(); vacia.hidden = st.items.length > 0;
      cuenta.textContent = st.total + "/" + MAX_COLA + " " + t("en cola"); añadir.disabled = st.total >= MAX_COLA;
      st.items.forEach(function (q) {
        var li = el("li", "me-item");
        li.appendChild(icono("M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"));
        var sub = (st.adm ? q.de + " · " : "") + t(q.estado === "aprobada" ? "Aprobada: sonará pronto" : "Pendiente de revisión");
        var tx = el("div", "me-item-tx"); tx.append(el("span", "me-item-n", q.nombre), el("span", "me-item-s", sub)); li.appendChild(tx);
        function boton(d, txt, cls, fn) { var b = el("button", "panel-icono me-borrar " + (cls || "")); b.type = "button"; b.title = txt; b.setAttribute("aria-label", txt); b.appendChild(icono(d)); b.addEventListener("click", function () { fn(b); }); li.appendChild(b); return b; }
        if (st.adm) {
          boton(D_PLAY, t("Escuchar"), "", function (b) {
            if (prev && prev.b === b) { parar(); return; }
            parar(); b.disabled = true;
            A.colaAudio(q.id).then(function (r) {
              b.disabled = false; if (!r || !r.ok) { error(r); return; }
              var a = new Audio(r.audio); a.addEventListener("ended", parar); prev = { a: a, b: b };
              b.replaceChildren(icono(D_STOP)); b.setAttribute("aria-pressed", "true"); a.play().catch(function () { parar(); });
            });
          });
          if (q.estado === "pendiente") {
            boton(D_OK, t("Aprobar"), "mc-ok", function (b) { b.disabled = true; A.colaDecidir(q.id, true).then(function (r) { if (!r || !r.ok) { b.disabled = false; error(r); } else recargar(); }); });
            boton(D_NO, t("Rechazar"), "", function (b) { b.disabled = true; A.colaDecidir(q.id, false).then(function (r) { if (!r || !r.ok) { b.disabled = false; error(r); } else recargar(); }); });
            li.classList.add("mc-pend");
          } else boton(D_BASURA, t("Quitar"), "", function (b) { b.disabled = true; A.colaQuitar(q.id).then(function (r) { if (!r || !r.ok) { b.disabled = false; error(r); } else recargar(); }); });
        } else if (q.estado === "pendiente") {
          boton(D_BASURA, t("Quitar"), "", function (b) { b.disabled = true; A.colaQuitar(q.id).then(function (r) { if (!r || !r.ok) { b.disabled = false; error(r); } else recargar(); }); });
        }
        lista.appendChild(li);
      });
    }
    pintar();

    añadir.addEventListener("click", function () { archivo.click(); });
    archivo.addEventListener("change", function () {
      var fl = archivo.files && archivo.files[0]; archivo.value = ""; err.textContent = ""; if (!fl) return;
      var tipo = fl.type || (/\.mp3$/i.test(fl.name) ? "audio/mpeg" : /\.m4a$/i.test(fl.name) ? "audio/x-m4a" : /\.ogg$/i.test(fl.name) ? "audio/ogg" : /\.wav$/i.test(fl.name) ? "audio/wav" : "");
      if (!TIPOS.test(tipo)) { err.textContent = A.textoError("audio_formato"); return; }
      if (fl.size > MAX_BYTES) { err.textContent = A.textoError("audio_grande"); return; }
      añadir.disabled = true;
      var fr = new FileReader();
      fr.onerror = function () { añadir.disabled = st.total >= MAX_COLA; err.textContent = A.textoError("audio_formato"); };
      fr.onload = function () {
        var data = String(fr.result).replace(/^data:[^;,]*/, "data:" + (tipo === "audio/mp3" ? "audio/mpeg" : tipo));
        A.colaAgregar(fl.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Música", data).then(function (r) {
          if (!r || !r.ok) { añadir.disabled = st.total >= MAX_COLA; err.textContent = A.textoError(r && r.error); if (r && r.error === "cola_llena") recargar(); return; }
          return recargar();
        }, function () { añadir.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
      };
      fr.readAsDataURL(fl);
    });
  }

  window.MusicaCola = { abrir: abrir };
})();
