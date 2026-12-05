// Eventos → «Música de espera» (solo fundadores y @yauyo): activar, lista de música y ritmo.
(function () {
  "use strict";
  var A = window.Auth;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var MAX_BYTES = 6 * 1024 * 1024;
  var TIPOS = /^audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg|wav|x-wav|webm)$/;
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function icono(d) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.appendChild(p); return s; }
  var D_MAS = "M12 5v14M5 12h14", D_BASURA = "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6", D_PLAY = "M8 5.5v13l11-6.5z", D_STOP = "M7 7h10v10H7z";
  function aviso(txt) { if (A.toast) A.toast({ icono: A.iconos.ok, tipo: "aviso", ms: 3000, texto: txt }); }
  function error(r) { if (A.toast) A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4500, texto: A.textoError(r && r.error) }); }
  function refrescarFondo() { if (window.Latidos) window.Latidos.recargar(); }
  function mmss(s) { s = Math.max(0, s || 0); var m = Math.floor(s / 60); return m + ":" + (s % 60 < 10 ? "0" : "") + (s % 60).toFixed(1); }

  function abrir() {
    A.musicaObtener().then(function (r) {
      if (!r || !r.ok || !r.puede_editar) { error(r && r.ok ? { error: "no_autorizado" } : r); return; }
      construir({ activa: !!r.activa, orden: r.orden === "aleatorio" ? "aleatorio" : "secuencial", bucle: r.bucle || null, ritmo: r.ritmo === "personalizado" ? "personalizado" : "normal", pistas: r.pistas || [] });
    });
  }

  function construir(st) {
    var cont = el("div", "tarjeta-form me-form"), lateral = null;

    // 1) Activar / desactivar
    var f1 = el("div", "me-fila");
    var et = el("label", "me-et", t("Música de espera")); et.htmlFor = "me-activa";
    var sw = el("label", "me-switch"); var cb = el("input"); cb.type = "checkbox"; cb.id = "me-activa"; cb.checked = st.activa; cb.setAttribute("role", "switch");
    sw.append(cb, el("span", "me-switch-pista"));
    f1.append(et, sw); cont.appendChild(f1);
    cont.appendChild(el("p", "nota me-nota", t("Suena cuando empieza el latido: en los «Evento importante» a menos de 2 días de terminar.")));

    // 2) Música (la lista queda al costado)
    var f2 = el("div", "me-fila");
    f2.appendChild(el("span", "me-et", t("Música")));
    var archivo = el("input"); archivo.type = "file"; archivo.accept = "audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/wav,audio/x-wav,audio/webm,.mp3,.m4a,.ogg,.wav"; archivo.className = "sr-only"; archivo.tabIndex = -1; archivo.setAttribute("aria-hidden", "true");
    var añadir = el("button", "btn secondary me-btn"); añadir.type = "button"; añadir.append(icono(D_MAS), el("span", "", t("Añadir música")));
    f2.append(añadir, archivo); cont.appendChild(f2);
    cont.appendChild(el("p", "nota me-nota", t("MP3, M4A, OGG o WAV, de hasta 6 MB. Se añade a la lista de la derecha.")));
    var err = el("p", "f-error"); err.setAttribute("role", "alert"); cont.appendChild(err);

    // 3) Ritmo
    var f3 = el("div", "me-fila");
    f3.appendChild(el("span", "me-et", t("Ritmo")));
    var seg = el("div", "me-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", t("Ritmo"));
    var bN = el("button", "", t("Normal")), bP = el("button", "", t("Personalizado")); bN.type = bP.type = "button";
    seg.append(bN, bP); f3.appendChild(seg); cont.appendChild(f3);
    var notaRitmo = el("p", "nota me-nota"); cont.appendChild(notaRitmo);
    var grabar = el("button", "btn secondary me-btn"); grabar.type = "button"; grabar.append(icono("M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3"), el("span", "", t("Grabar ritmo")));
    cont.appendChild(grabar);

    function pintarRitmo() {
      bN.setAttribute("aria-pressed", String(st.ritmo === "normal")); bP.setAttribute("aria-pressed", String(st.ritmo === "personalizado"));
      grabar.hidden = st.ritmo !== "personalizado";
      notaRitmo.textContent = st.ritmo === "normal" ? t("El latido sigue el tiempo normal de la configuración.") : t("El latido cae en las líneas que marques sobre cada música. Una música sin líneas usa el tiempo normal.");
    }
    function guardarConfig() {
      A.musicaConfig(st.activa, st.ritmo).then(function (r) { if (!r || !r.ok) error(r); else refrescarFondo(); });
    }
    cb.addEventListener("change", function () { st.activa = cb.checked; guardarConfig(); });
    bN.addEventListener("click", function () { if (st.ritmo !== "normal") { st.ritmo = "normal"; pintarRitmo(); guardarConfig(); } });
    bP.addEventListener("click", function () { if (st.ritmo !== "personalizado") { st.ritmo = "personalizado"; pintarRitmo(); guardarConfig(); } });
    grabar.addEventListener("click", function () { grabador(st, function () { pintarLista(); }); });
    pintarRitmo();

    var cerrar = el("button", "btn", t("Cerrar")); cerrar.type = "button";
    var fila = el("div", "clave-botones"); fila.appendChild(cerrar); cont.appendChild(fila);

    var tj = window.Tarjeta.abrir("Música de espera", cont, cb, function () { if (lateral) lateral.cerrar(); });
    tj.nodo.classList.add("me-tarjeta");
    cerrar.addEventListener("click", tj.cerrar);

    // Lista al costado de la tarjeta
    var lista = el("ul", "me-lista"), vacia = el("p", "nota me-vacia", t("Todavía no hay música."));
    var cuerpo = el("div", "me-lateral");
    // Orden de reproducción: en orden o aleatorio (una pista en bucle manda sobre ambos)
    var ord = el("div", "me-seg me-orden"); ord.setAttribute("role", "group"); ord.setAttribute("aria-label", t("Orden"));
    var oS = el("button", "", t("En orden")), oA = el("button", "", t("Aleatorio")); oS.type = oA.type = "button"; ord.append(oS, oA);
    var notaOrd = el("p", "nota me-nota");
    function guardarRepro() { A.musicaReproduccion(st.orden, st.bucle).then(function (r) { if (!r || !r.ok) error(r); else refrescarFondo(); }); }
    function pintarOrden() {
      oS.setAttribute("aria-pressed", String(st.orden === "secuencial")); oA.setAttribute("aria-pressed", String(st.orden === "aleatorio"));
      ord.classList.toggle("me-inactivo", !!st.bucle);
      notaOrd.textContent = st.bucle ? t("Una música está en bucle: solo suena esa. Quita el bucle para usar el orden.") : (st.orden === "aleatorio" ? t("Las músicas suenan en orden aleatorio.") : t("Las músicas suenan una tras otra, en el orden de la lista."));
    }
    oS.addEventListener("click", function () { if (st.orden !== "secuencial") { st.orden = "secuencial"; pintarOrden(); guardarRepro(); } });
    oA.addEventListener("click", function () { if (st.orden !== "aleatorio") { st.orden = "aleatorio"; pintarOrden(); guardarRepro(); } });
    cuerpo.append(ord, notaOrd, lista, vacia);
    function pintarLista() {
      lista.replaceChildren(); vacia.hidden = st.pistas.length > 0; ord.hidden = notaOrd.hidden = st.pistas.length === 0; pintarOrden();
      st.pistas.forEach(function (p) {
        var li = el("li", "me-item");
        li.appendChild(icono("M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"));
        var tx = el("div", "me-item-tx"); tx.append(el("span", "me-item-n", p.nombre), el("span", "me-item-s", p.marcas && p.marcas.length ? p.marcas.length + " " + t("líneas de ritmo") : t("sin ritmo grabado")));
        var b = el("button", "panel-icono me-borrar"); b.type = "button"; b.setAttribute("aria-label", t("Quitar de la lista")); b.title = t("Quitar de la lista"); b.appendChild(icono(D_BASURA));
        var rb = el("button", "panel-icono me-bucle"); rb.type = "button"; rb.appendChild(icono("M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"));
        var enBucle = st.bucle === p.id; rb.setAttribute("aria-pressed", String(enBucle)); rb.classList.toggle("activo", enBucle);
        var tb = t(enBucle ? "Quitar el bucle" : "Poner solo esta en bucle"); rb.title = tb; rb.setAttribute("aria-label", tb);
        rb.addEventListener("click", function () { st.bucle = st.bucle === p.id ? null : p.id; pintarLista(); guardarRepro(); });
        var seguro = false;
        b.addEventListener("click", function () {
          if (!seguro) { seguro = true; b.classList.add("seguro"); b.title = t("Pulsa otra vez para borrar"); setTimeout(function () { seguro = false; b.classList.remove("seguro"); }, 3000); return; }
          b.disabled = true;
          A.musicaBorrar(p.id).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; error(r); return; }
            st.pistas = st.pistas.filter(function (x) { return x.id !== p.id; }); if (st.bucle === p.id) st.bucle = null; pintarLista(); refrescarFondo();
          });
        });
        li.append(tx, rb, b); lista.appendChild(li);
      });
    }
    pintarLista();
    lateral = window.Tarjeta.abrir("Lista de música", cuerpo, null, null, { junto: { nodo: tj.nodo }, clase: "me-tarjeta-lista" });

    añadir.addEventListener("click", function () { archivo.click(); });
    archivo.addEventListener("change", function () {
      var f = archivo.files && archivo.files[0]; archivo.value = ""; err.textContent = ""; if (!f) return;
      var tipo = f.type || (/\.mp3$/i.test(f.name) ? "audio/mpeg" : /\.m4a$/i.test(f.name) ? "audio/x-m4a" : /\.ogg$/i.test(f.name) ? "audio/ogg" : /\.wav$/i.test(f.name) ? "audio/wav" : "");
      if (!TIPOS.test(tipo)) { err.textContent = A.textoError("audio_formato"); return; }
      if (f.size > MAX_BYTES) { err.textContent = A.textoError("audio_grande"); return; }
      añadir.disabled = true;
      var fr = new FileReader();
      fr.onerror = function () { añadir.disabled = false; err.textContent = A.textoError("audio_formato"); };
      fr.onload = function () {
        var data = String(fr.result).replace(/^data:[^;,]*/, "data:" + (tipo === "audio/mp3" ? "audio/mpeg" : tipo));
        A.musicaAgregar(f.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Música", data).then(function (r) {
          añadir.disabled = false;
          if (!r || !r.ok) { err.textContent = A.textoError(r && r.error); return; }
          return A.musicaObtener().then(function (r2) { if (r2 && r2.ok) { st.pistas = r2.pistas || []; pintarLista(); refrescarFondo(); } });
        }, function () { añadir.disabled = false; err.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
      };
      fr.readAsDataURL(f);
    });
  }

  // ---------- Grabar ritmo ----------
  function grabador(st, alGuardar) {
    var cont = el("div", "tarjeta-form me-grab");
    if (!st.pistas.length) { cont.appendChild(el("p", "nota", t("Primero añade una música a la lista."))); var ok0 = el("button", "btn", t("Cerrar")); ok0.type = "button"; var f0 = el("div", "clave-botones"); f0.appendChild(ok0); cont.appendChild(f0); var t0 = window.Tarjeta.abrir("Grabar ritmo", cont, ok0); ok0.addEventListener("click", t0.cerrar); return; }
    cont.appendChild(el("p", "nota tarjeta-desc", t("Pulsa «Reproducir» y toca «Marcar» (o la barra espaciadora) en cada momento en que quieras un latido.")));
    var sel = el("select", "f-input me-sel"); sel.setAttribute("aria-label", t("Música"));
    st.pistas.forEach(function (p) { var o = el("option", "", p.nombre); o.value = p.id; sel.appendChild(o); });
    cont.appendChild(sel);
    var reloj = el("div", "me-tiempo", "0:00.0"); cont.appendChild(reloj);
    var linea = el("div", "me-linea"); var cabeza = el("span", "me-cabeza"); linea.appendChild(cabeza); cont.appendChild(linea);
    var info = el("p", "nota me-info"); cont.appendChild(info);
    var play = el("button", "btn secondary me-btn"); play.type = "button";
    var marcar = el("button", "btn me-marcar"); marcar.type = "button"; marcar.disabled = true; marcar.appendChild(icono("M12 3v18M5 9l7-6 7 6"));
    marcar.append(el("span", "", t("Marcar")));
    var fb = el("div", "me-botones"); fb.append(play, marcar); cont.appendChild(fb);
    var errG = el("p", "f-error"); errG.setAttribute("role", "alert"); cont.appendChild(errG);
    var borrar = el("button", "btn secondary", t("Borrar líneas")); borrar.type = "button";
    var cancelar = el("button", "btn secondary", t("Cancelar")); cancelar.type = "button";
    var guardar = el("button", "btn", t("Guardar")); guardar.type = "button";
    var pie = el("div", "clave-botones"); pie.append(borrar, cancelar, guardar); cont.appendChild(pie);

    var audio = null, marcas = [], pistaActual = null, raf = 0, cargandoN = 0;
    function actual() { return st.pistas.filter(function (p) { return p.id === sel.value; })[0]; }
    function dur() { return audio && isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0; }
    function pintaPlay() { play.replaceChildren(icono(audio && !audio.paused ? D_STOP : D_PLAY), el("span", "", t(audio && !audio.paused ? "Detener" : "Reproducir"))); marcar.disabled = !(audio && !audio.paused); }
    function pintaMarcas() {
      linea.querySelectorAll(".me-marca").forEach(function (n) { n.remove(); });
      var d = dur() || Math.max.apply(null, marcas.concat([1])) * 1.05;
      marcas.forEach(function (m) { var n = el("span", "me-marca"); n.style.left = Math.min(100, m / d * 100) + "%"; linea.appendChild(n); });
      info.textContent = marcas.length + " " + t("líneas");
    }
    function paso() {
      raf = requestAnimationFrame(paso);
      if (!audio) return;
      reloj.textContent = mmss(audio.currentTime) + (dur() ? " / " + mmss(dur()) : "");
      if (dur()) cabeza.style.left = (audio.currentTime / dur() * 100) + "%";
    }
    function parar() { if (audio) { audio.pause(); } pintaPlay(); }
    function elegir() {
      cargandoN++; var n = cargandoN;
      if (audio) { audio.pause(); audio = null; }
      pistaActual = actual(); marcas = (pistaActual.marcas || []).slice(); errG.textContent = ""; reloj.textContent = "0:00.0"; cabeza.style.left = "0%";
      pintaMarcas(); pintaPlay();
    }
    function asegurarAudio(fn) {
      if (audio) { fn(); return; }
      var n = cargandoN; play.disabled = true; reloj.textContent = t("Cargando…");
      A.musicaAudio(sel.value).then(function (r) {
        play.disabled = false; if (n !== cargandoN) return;
        if (!r || !r.ok) { errG.textContent = A.textoError(r && r.error); reloj.textContent = "0:00.0"; return; }
        audio = new Audio(r.audio); audio.preload = "auto";
        audio.addEventListener("loadedmetadata", pintaMarcas); audio.addEventListener("ended", function () { pintaPlay(); });
        fn();
      });
    }
    play.addEventListener("click", function () {
      if (audio && !audio.paused) { parar(); return; }
      asegurarAudio(function () { audio.play().then(pintaPlay, function () { errG.textContent = t("No se pudo reproducir esta música."); }); pintaPlay(); });
    });
    function marcarAhora() {
      if (!audio || audio.paused) return;
      marcas.push(Math.round(audio.currentTime * 1000) / 1000); pintaMarcas();
      marcar.classList.remove("toque"); void marcar.offsetWidth; marcar.classList.add("toque");
    }
    marcar.addEventListener("click", marcarAhora);
    function tecla(e) { if (e.code === "Space" && audio && !audio.paused && document.body.contains(cont)) { e.preventDefault(); e.stopPropagation(); if (e.type === "keydown" && !e.repeat) marcarAhora(); } }
    window.addEventListener("keydown", tecla, true); window.addEventListener("keyup", tecla, true);
    borrar.addEventListener("click", function () { marcas = []; pintaMarcas(); });
    sel.addEventListener("change", elegir);
    guardar.addEventListener("click", function () {
      guardar.disabled = true; errG.textContent = "";
      var id = sel.value, lista = marcas.slice().sort(function (a, b) { return a - b; });
      A.musicaMarcas(id, lista).then(function (r) {
        guardar.disabled = false;
        if (!r || !r.ok) { errG.textContent = A.textoError(r && r.error); return; }
        st.pistas.forEach(function (p) { if (p.id === id) p.marcas = lista; });
        aviso(t("Ritmo guardado.")); refrescarFondo(); if (alGuardar) alGuardar(); tj.cerrar();
      }, function () { guardar.disabled = false; errG.textContent = t("Ocurrió un error. Inténtalo de nuevo."); });
    });
    var tj = window.Tarjeta.abrir("Grabar ritmo", cont, play, function () {
      cargandoN++; if (audio) { audio.pause(); audio = null; } cancelAnimationFrame(raf);
      window.removeEventListener("keydown", tecla, true); window.removeEventListener("keyup", tecla, true);
    });
    tj.nodo.classList.add("me-tarjeta-grab");
    cancelar.addEventListener("click", tj.cerrar);
    elegir(); paso();
  }

  window.MusicaAdmin = { abrir: abrir };
})();
