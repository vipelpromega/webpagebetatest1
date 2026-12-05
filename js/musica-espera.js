// Música de espera: suena mientras hay un «Evento importante» a menos de 2 días (la enciende js/latidos.js).
// En el ritmo «personalizado», el latido del fondo cae en las líneas que se grabaron en cada pista.
(function () {
  "use strict";
  if (window.MusicaEspera) return;
  var K_MUDO = "espera-mudo", K_POS = "espera-pos", VOLUMEN = .8;
  var cfg = null, activo = false, audio = null, pistaId = null, boton = null, raf = 0, previo = 0, guardado = 0, fade = null, gesto = null, seq = 0;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
  function ssGet() { try { return JSON.parse(sessionStorage.getItem(K_POS) || "null"); } catch (e) { return null; } }
  function ssSet(v) { try { sessionStorage.setItem(K_POS, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }

  function pista() { return cfg && cfg.pistas ? cfg.pistas.filter(function (p) { return p.id === pistaId; })[0] : null; }

  function estado(c, hay) {
    cfg = c;
    var debe = !!(hay && c && c.activa && c.pistas && c.pistas.length);
    if (debe && !activo) arrancar();
    else if (!debe && activo) detener();
    else if (debe && activo && audio && !pista()) siguiente();      // la pista que sonaba ya no está en la lista
  }

  function arrancar() {
    activo = true;
    var g = ssGet(), p = g && cfg.pistas.filter(function (x) { return x.id === g.id; })[0];
    cargar(p ? p.id : cfg.pistas[0].id, p ? Number(g.t) || 0 : 0);
  }

  function cargar(id, t0) {
    var n = ++seq; pistaId = id;
    if (audio) { audio.pause(); audio = null; }
    window.Auth.musicaAudio(id).then(function (r) {
      if (n !== seq || !activo) return;
      if (!r || !r.ok || typeof r.audio !== "string") { return; }
      var a = new Audio(r.audio); a.preload = "auto"; a.volume = 0; a.muted = lsGet(K_MUDO) === "1"; a.loop = cfg.pistas.length === 1;
      a.addEventListener("ended", siguiente);
      a.addEventListener("error", function () { if (n === seq && activo) setTimeout(siguiente, 1500); });
      a.addEventListener("loadedmetadata", function () { if (t0 > 0 && t0 < a.duration - 1) a.currentTime = t0; });
      audio = a; previo = t0 || 0; reproducir(); crearBoton(); bucle();
    });
  }

  function reproducir() {
    if (!audio) return;
    var p = audio.play();
    if (p && p.then) p.then(function () { subirVolumen(); }, function () { esperarGesto(); });
    else subirVolumen();
  }
  // Los navegadores no dejan sonar sin que la persona haya tocado la página: se espera el primer clic o tecla
  function esperarGesto() {
    if (gesto) return;
    gesto = function () {
      document.removeEventListener("pointerdown", gesto, true); document.removeEventListener("keydown", gesto, true); gesto = null;
      if (activo) reproducir();
    };
    document.addEventListener("pointerdown", gesto, true); document.addEventListener("keydown", gesto, true);
  }
  function subirVolumen() {
    if (fade) clearInterval(fade);
    fade = setInterval(function () {
      if (!audio) { clearInterval(fade); fade = null; return; }
      audio.volume = Math.min(VOLUMEN, audio.volume + VOLUMEN / 30);
      if (audio.volume >= VOLUMEN) { clearInterval(fade); fade = null; }
    }, 50);
  }

  function siguiente() {
    if (!activo || !cfg || !cfg.pistas.length) return;
    var i = -1; cfg.pistas.forEach(function (p, k) { if (p.id === pistaId) i = k; });
    cargar(cfg.pistas[(i + 1) % cfg.pistas.length].id, 0);
  }

  // Cada cuadro: si la pista pasó por una línea, late el fondo
  function bucle() {
    if (raf) return;
    (function paso() {
      raf = requestAnimationFrame(paso);
      if (!audio) return;
      var cur = audio.currentTime, p = pista(), L = window.Latidos;
      var propio = !!(cfg && cfg.ritmo === "personalizado" && p && p.marcas && p.marcas.length);
      if (L) L.externo(propio);
      if (cur < previo) previo = 0;                       // volvió al principio (bucle o salto)
      if (propio && !audio.paused && L) {
        for (var i = 0; i < p.marcas.length; i++) if (p.marcas[i] > previo && p.marcas[i] <= cur) { L.latir(); break; }
      }
      previo = cur;
      var ahora = Date.now(); if (ahora - guardado > 2000) { guardado = ahora; ssSet({ id: pistaId, t: cur }); }
    })();
  }

  function detener() {
    activo = false; seq++;
    if (gesto) { document.removeEventListener("pointerdown", gesto, true); document.removeEventListener("keydown", gesto, true); gesto = null; }
    if (window.Latidos) window.Latidos.externo(false);
    var a = audio; audio = null;
    if (fade) { clearInterval(fade); fade = null; }
    if (a) {
      var f = setInterval(function () { a.volume = Math.max(0, a.volume - .08); if (a.volume <= 0) { clearInterval(f); a.pause(); } }, 50);
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (boton) { boton.remove(); boton = null; }
  }

  // Botón para silenciar (queda guardado)
  var ICO_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3.5l4.5 3.5v-11L7.5 10z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
  var ICO_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3.5l4.5 3.5v-11L7.5 10z"/><path d="M16 9.5l4.5 5M20.5 9.5l-4.5 5"/></svg>';
  function crearBoton() {
    if (boton) return;
    boton = document.createElement("button"); boton.type = "button"; boton.className = "espera-mudo";
    function pinta() {
      var mudo = lsGet(K_MUDO) === "1";
      boton.innerHTML = mudo ? ICO_OFF : ICO_ON; boton.setAttribute("aria-pressed", String(mudo));
      var txt = t(mudo ? "Activar música de espera" : "Silenciar música de espera"); boton.setAttribute("aria-label", txt); boton.title = txt;
    }
    boton.addEventListener("click", function () {
      var mudo = lsGet(K_MUDO) !== "1"; lsSet(K_MUDO, mudo ? "1" : "0"); if (audio) audio.muted = mudo; pinta();
    });
    pinta(); document.body.appendChild(boton);
  }

  window.MusicaEspera = { estado: estado, activa: function () { return activo; }, tiempo: function () { return audio ? audio.currentTime : -1; } };
})();
