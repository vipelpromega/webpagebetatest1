// Música de espera: suena mientras hay un «Evento importante» a menos de 2 días (la enciende js/latidos.js).
// En el ritmo «personalizado», el latido del fondo cae en las líneas que se grabaron en cada pista.
(function () {
  "use strict";
  if (window.MusicaEspera) return;
  var K_MUDO = "espera-mudo", K_POS = "espera-pos", K_VOL = "espera-vol";
  var propuestoActual = "", prioActual = false, hayTimer = false, nombreActual = "", jugadas = {}, cfg = null, activo = false, audio = null, pistaId = null, panel = null, raf = 0, previo = 0, guardado = 0, fade = null, gesto = null, seq = 0;
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
  // La posición se guarda en el navegador para que la música siga donde iba al cambiar de página (o de pestaña)
  function ssGet() { try { return JSON.parse(localStorage.getItem(K_POS) || "null"); } catch (e) { return null; } }
  function ssSet(v) { try { v.ts = Date.now(); localStorage.setItem(K_POS, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }

  function vol() { var v = parseFloat(lsGet(K_VOL)); return isFinite(v) ? Math.min(1, Math.max(0, v)) : .8; }
  // Pistas recién aprobadas desde la cola: suenan una vez, tras la canción actual (o ya, si no suena ninguna)
  function colaPend() { return cfg && cfg.pistas ? cfg.pistas.filter(function (q) { return q.prioridad && !jugadas[q.id]; }) : []; }
  function pista() { return cfg && cfg.pistas ? cfg.pistas.filter(function (p) { return p.id === pistaId; })[0] : null; }

  function estado(c, hay, apagar) {
    cfg = c; amortiguar(!!apagar);
    hayTimer = !!hay; var prio = !!(c && c.pistas && c.pistas.some(function (q) { return q.prioridad && !jugadas[q.id]; }));
    var debe = !!((hay || prio) && c && c.activa && c.pistas && c.pistas.length);
    if (debe && !activo) arrancar();
    else if (!debe && activo) detener();
    else if (debe && activo && audio && !prioActual && !pista()) siguiente();   // (la de la cola sigue aunque otro cliente ya la haya borrado)      // la pista que sonaba ya no está en la lista
    else if (debe && activo && audio) {
      var b = enBucle();
      if (hayTimer && b && b !== pistaId && !prioActual) cargar(b, 0); else audio.loop = hayTimer && unaSola() && !colaPend().length;
    }
  }

  function arrancar() {
    activo = true;
    var g = ssGet(), p = g && cfg.pistas.filter(function (x) { return x.id === g.id; })[0], pp = colaPend();
    var enPrio = !!(p && pp.some(function (x) { return x.id === p.id; }));
    if (p && !enPrio && cfg.bucle && cfg.bucle !== p.id && cfg.pistas.some(function (x) { return x.id === cfg.bucle; })) p = null;
    // si venimos de otra página hace un instante, se descuenta lo que tardó en cargar
    var t0 = p ? (Number(g.t) || 0) + (Date.now() - (Number(g.ts) || Date.now()) < 20000 ? (Date.now() - Number(g.ts)) / 1000 : 0) : 0;
    if (pp.length) { cargar(enPrio ? p.id : pp[0].id, enPrio ? t0 : 0); return; }   // la recién aprobada suena primero
    cargar(p ? p.id : primera(), t0);
  }

  function cargar(id, t0) {
    var n = ++seq; pistaId = id; prioActual = colaPend().some(function (q) { return q.id === id; });
    if (audio) { audio.pause(); audio = null; }
    nombreActual = (pista() || {}).nombre || ""; propuestoActual = (pista() || {}).propuesto || "";
    window.Auth.musicaAudio(id).then(function (r) {
      if (n !== seq || !activo) return;
      if (!r || !r.ok || typeof r.audio !== "string") { return; }
      var a = new Audio(r.audio); a.preload = "auto"; a.volume = 0; a.muted = lsGet(K_MUDO) === "1"; a.loop = hayTimer && unaSola() && !colaPend().length && !prioActual;
      a.addEventListener("ended", function () {
        if (n !== seq) return;
        if (prioActual) { prioActual = false; jugadas[id] = true; try { window.Auth.colaReproducida(id).then(function () { if (window.Latidos) window.Latidos.recargar(); }); } catch (e) { /* sin red */ } }
        siguiente();
      });
      a.addEventListener("error", function () { if (n === seq && activo) setTimeout(siguiente, 1500); });
      a.addEventListener("loadedmetadata", function () { if (t0 > 0 && t0 < a.duration - 1) a.currentTime = t0; });
      audio = a; conectar(a); previo = t0 || 0; reproducir(); crearPanel(); bucle();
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
      var m = vol(); audio.volume = Math.min(m, audio.volume + Math.max(m, .05) / 30);
      if (audio.volume >= m) { clearInterval(fade); fade = null; }
    }, 50);
  }

  // Una sola pista en bucle: la elegida en la lista, o la única que haya
  function enBucle() { return cfg && cfg.bucle && cfg.pistas.some(function (p) { return p.id === cfg.bucle; }) ? cfg.bucle : null; }
  function unaSola() { return !!enBucle() || cfg.pistas.length === 1; }
  function primera() {
    var b = enBucle(); if (b) return b;
    return cfg.orden === "aleatorio" ? cfg.pistas[Math.floor(Math.random() * cfg.pistas.length)].id : cfg.pistas[0].id;
  }
  function siguiente() {
    if (!activo || !cfg || !cfg.pistas.length) return;
    var qp = colaPend(); if (qp.length) { cargar(qp[0].id, 0); return; }   // primero la música recién aprobada
    if (!hayTimer) { detener(); return; }                                  // sin evento importante cerca: solo sonaba por la aprobada
    var b = enBucle(); if (b) { cargar(b, 0); return; }
    if (cfg.orden === "aleatorio" && cfg.pistas.length > 1) {
      var otras = cfg.pistas.filter(function (p) { return p.id !== pistaId; });
      cargar(otras[Math.floor(Math.random() * otras.length)].id, 0); return;
    }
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
      var ahora = Date.now(); if (ahora - guardado > 1000) { guardado = ahora; ssSet({ id: pistaId, t: cur }); }
      pintarPanel();
    })();
  }

  // Dentro de un temporizador no importante (o a más de 2 días) la música suena «tapada», como detrás de una mano:
  // un filtro que quita los agudos y baja un poco el volumen. Se activa solo si el navegador deja usar Web Audio.
  var ctx = null, filtro = null, ganancia = null, tapada = false, conectado = null;
  function grafo() {
    if (ctx) return ctx.state === "running";
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { ctx = new AC(); filtro = ctx.createBiquadFilter(); filtro.type = "lowpass"; filtro.frequency.value = 22000; filtro.Q.value = .7; ganancia = ctx.createGain(); filtro.connect(ganancia); ganancia.connect(ctx.destination); } catch (e) { ctx = null; return false; }
    return ctx.state === "running";
  }
  function conectar(a) {
    if (!ctx || ctx.state !== "running" || conectado === a) return;
    try { ctx.createMediaElementSource(a).connect(filtro); conectado = a; } catch (e) { /* ya conectado */ }
  }
  function aplicar() {
    if (!ctx) return;
    var t = ctx.currentTime;
    filtro.frequency.cancelScheduledValues(t); filtro.frequency.setTargetAtTime(tapada ? 380 : 22000, t, .25);
    ganancia.gain.cancelScheduledValues(t); ganancia.gain.setTargetAtTime(tapada ? .75 : 1, t, .25);
  }
  function amortiguar(v) {
    if (v === tapada) return;
    tapada = v;
    if (!ctx) { if (!v) return; grafo(); if (ctx && ctx.state !== "running") ctx.resume().then(function () { if (audio) conectar(audio); aplicar(); }, function () {}); }
    if (ctx && ctx.state === "suspended") ctx.resume().catch(function () {});
    if (audio) conectar(audio);
    aplicar();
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
    if (panel) { panel.remove(); panel = null; }
  }

  // Panel de música (abajo a la derecha): nombre, tiempo, duración y silenciar (queda guardado)
  var ICO_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3.5l4.5 3.5v-11L7.5 10z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
  var ICO_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3.5l4.5 3.5v-11L7.5 10z"/><path d="M16 9.5l4.5 5M20.5 9.5l-4.5 5"/></svg>';
  var ICO_NOTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"/></svg>';
  var pProp = null, pNombre = null, pBarra = null, pTiempo = null, pMudo = null, ultTxt = "";
  function fmt(x) { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ":" + (x % 60 < 10 ? "0" : "") + (x % 60); }
  function crearPanel() {
    if (panel) return;
    panel = document.createElement("div"); panel.className = "espera-panel"; panel.setAttribute("role", "group"); panel.setAttribute("aria-label", t("Música de espera"));
    var cuerpo = document.createElement("div"); cuerpo.className = "espera-cuerpo";
    var tx = document.createElement("div"); tx.className = "espera-tx";
    pNombre = document.createElement("span"); pNombre.className = "espera-nombre";
    pTiempo = document.createElement("span"); pTiempo.className = "espera-tiempo"; pTiempo.textContent = "0:00 / 0:00";
    var bar = document.createElement("div"); bar.className = "espera-barra"; pBarra = document.createElement("span"); bar.appendChild(pBarra);
    var vr = document.createElement("div"); vr.className = "espera-vol";
    var vi = document.createElement("input"); vi.type = "range"; vi.min = "0"; vi.max = "100"; vi.step = "1"; vi.value = String(Math.round(vol() * 100)); vi.className = "espera-vol-in";
    vi.setAttribute("aria-label", t("Volumen")); vi.title = t("Volumen");
    function pintaVol() { vi.style.setProperty("--v", vi.value + "%"); }
    vi.addEventListener("input", function () {
      lsSet(K_VOL, String(vi.value / 100)); if (fade) { clearInterval(fade); fade = null; } if (audio) audio.volume = vi.value / 100; pintaVol();
    });
    pintaVol(); vr.appendChild(vi);
    pProp = document.createElement("span"); pProp.className = "espera-prop"; pProp.hidden = true;
    tx.append(pNombre, pProp, bar, pTiempo, vr);
    pMudo = document.createElement("button"); pMudo.type = "button"; pMudo.className = "espera-mudo";
    function pinta() {
      var mudo = lsGet(K_MUDO) === "1";
      pMudo.innerHTML = mudo ? ICO_OFF : ICO_ON; pMudo.setAttribute("aria-pressed", String(mudo));
      var txt = t(mudo ? "Activar música de espera" : "Silenciar música de espera"); pMudo.setAttribute("aria-label", txt); pMudo.title = txt;
    }
    pMudo.addEventListener("click", function () {
      var mudo = lsGet(K_MUDO) !== "1"; lsSet(K_MUDO, mudo ? "1" : "0"); if (audio) audio.muted = mudo; pinta();
    });
    pinta(); cuerpo.append(tx, pMudo);
    // El icono es lo único visible: al pasar el cursor (o con foco/toque) el panel crece
    var ic = document.createElement("button"); ic.type = "button"; ic.className = "espera-ico"; ic.innerHTML = ICO_NOTA; ic.setAttribute("aria-label", t("Música de espera")); ic.setAttribute("aria-expanded", "false");
    ic.addEventListener("click", function () { var a = panel.classList.toggle("abierto"); ic.setAttribute("aria-expanded", String(a)); });
    panel.addEventListener("mouseenter", function () { ic.setAttribute("aria-expanded", "true"); });
    panel.addEventListener("mouseleave", function () { ic.setAttribute("aria-expanded", String(panel.classList.contains("abierto"))); });
    panel.append(cuerpo, ic); document.body.appendChild(panel);
  }
  function pintarPanel() {
    if (!panel || !audio) return;
    var n = nombreActual;
    var pr = propuestoActual ? t("Propuesto por:") + " " + propuestoActual : "";
    if (pProp.textContent !== pr) { pProp.textContent = pr; pProp.hidden = !pr; panel.classList.toggle("con-prop", !!pr); } if (pNombre.textContent !== n) pNombre.textContent = n;
    var d = isFinite(audio.duration) ? audio.duration : 0, c = audio.currentTime || 0;
    var txt = fmt(c) + " / " + fmt(d); if (txt !== ultTxt) { ultTxt = txt; pTiempo.textContent = txt; }
    pBarra.style.width = (d ? Math.min(100, c / d * 100) : 0) + "%";
  }
  // Al salir de la página se guarda el punto exacto para seguir en la siguiente
  window.addEventListener("pagehide", function () { if (audio && pistaId) ssSet({ id: pistaId, t: audio.currentTime }); });

  window.MusicaEspera = { estado: estado, activa: function () { return activo; }, tiempo: function () { return audio ? audio.currentTime : -1; }, tapada: function () { return tapada; } };
})();
