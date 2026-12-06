// Fondo de «Evento importante»: partículas (círculos y estrellas) que suben, con un latido cada 0.525 s
// (la velocidad se dispara y vuelve a bajar) y un pequeño destello del fondo en cada latido.
// Uso: Latidos.poner(intensidad)  // 0 = apagado, 0..1 = más cerca del final → más fuerte
(function () {
  "use strict";
  if (window.Latidos) return;
  var SIN_MOV = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cv = null, cx = null, parts = [], intensidad = 0, objetivo = 0, raf = 0, ult = 0, color = [96, 205, 255], w = 0, h = 0, dpr = 1;
  var PERIODO = 525; // ms entre latidos (el tiempo del latido «normal»)
  var externo = false, ultLatido = 0, cuentaExterna = 0;

  function crear() {
    if (cv || SIN_MOV) return;
    cv = document.createElement("canvas"); cv.className = "latidos"; cv.setAttribute("aria-hidden", "true");
    document.body.insertBefore(cv, document.body.firstChild); cx = cv.getContext("2d");
    window.addEventListener("resize", medir); medir();
    for (var i = 0; i < 70; i++) parts.push(nueva(true));
  }
  function medir() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); w = window.innerWidth; h = window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  function nueva(inicio) {
    return { x: Math.random() * w, y: inicio ? Math.random() * h : h + 10, r: .9 + Math.random() * 2.2, v: 18 + Math.random() * 42,
             a: .25 + Math.random() * .55, f: Math.random() * 6.28, estrella: Math.random() < .35 };
  }
  function leerColor() {
    // Color sólido de acento de la cuenta (--accent), con respaldo
    var c = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(), m;
    if ((m = /^#([0-9a-f]{6})$/i.exec(c))) color = [parseInt(m[1].substr(0, 2), 16), parseInt(m[1].substr(2, 2), 16), parseInt(m[1].substr(4, 2), 16)];
    else if ((m = /^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c))) color = [+m[1], +m[2], +m[3]];
  }
  function estrella(x, y, r) {
    cx.beginPath();
    for (var i = 0; i < 8; i++) { var rr = i % 2 ? r * .4 : r * 1.6, an = i * Math.PI / 4; cx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
    cx.closePath(); cx.fill();
  }
  function cuadro(t) {
    raf = requestAnimationFrame(cuadro);
    var dt = Math.min(.05, (t - ult) / 1000 || .016); ult = t;
    intensidad += (objetivo - intensidad) * Math.min(1, dt * 2);       // aparece y se va con suavidad
    if (objetivo === 0 && intensidad < .01) { cv.style.opacity = "0"; cancelAnimationFrame(raf); raf = 0; cx.clearRect(0, 0, cv.width, cv.height); return; }
    cv.style.opacity = "1";
    var fase = externo ? Math.min(1, (performance.now() - ultLatido) / PERIODO) : (Date.now() % PERIODO) / PERIODO, latido = Math.exp(-fase * 7);   // 1 en el latido, baja hasta ~0
    var vel = 1 + 5 * intensidad * latido;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    // Destello: un resplandor suave del color de acento que late
    var g = cx.createRadialGradient(w / 2, h, 0, w / 2, h, Math.max(w, h) * .9);
    g.addColorStop(0, "rgba(" + color + "," + (.16 * intensidad * latido).toFixed(3) + ")"); g.addColorStop(1, "rgba(" + color + ",0)");
    cx.fillStyle = g; cx.fillRect(0, 0, w, h);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.y -= p.v * vel * dt; p.f += dt * 1.5; p.x += Math.sin(p.f) * 8 * dt;
      if (p.y < -10) { parts[i] = p = nueva(false); }
      cx.fillStyle = "rgba(" + color + "," + (p.a * (.35 + .65 * intensidad) * (.7 + .3 * latido)).toFixed(3) + ")";
      if (p.estrella) estrella(p.x, p.y, p.r * (1 + .5 * latido)); else { cx.beginPath(); cx.arc(p.x, p.y, p.r * (1 + .3 * latido), 0, 6.283); cx.fill(); }
    }
  }
  function poner(x) {
    if (SIN_MOV) return;
    objetivo = Math.max(0, Math.min(1, x || 0));
    if (objetivo > 0) { crear(); leerColor(); if (!raf) { ult = performance.now(); raf = requestAnimationFrame(cuadro); } }
  }

  // ---- Quién lo enciende: cualquier página, para cuentas con sesión ----
  var DOS_DIAS = 2 * 864e5, fines = [], desfase = 0, musica = null, enfoque = null;
  function evaluar() {
    var ya = Date.now() + desfase, k = 0, kv = 0;
    fines.forEach(function (f) {
      var r = f.fin - ya; if (r <= 0 || r >= DOS_DIAS) return;
      k = Math.max(k, 1 - r / DOS_DIAS);
      if (!enfoque || f.id === enfoque) kv = Math.max(kv, 1 - r / DOS_DIAS);   // dentro de un temporizador solo late el suyo
    });
    poner(kv > 0 ? .45 + .55 * kv : 0);
    if (window.MusicaEspera) window.MusicaEspera.estado(musica, k > 0, !!enfoque && kv <= 0);   // suena mientras dura el latido; en un temporizador no importante (o a más de 2 días) suena «tapada»
  }
  function recargar() {
    var A = window.Auth; if (!A || A.estado() !== "usuario" || !A.temporizadoresImportantes) return;
    A.temporizadoresImportantes().then(function (r) {
      if (!r || !r.ok) return;
      var s = new Date(r.ahora).getTime(); if (!isNaN(s)) desfase = s - Date.now();
      musica = r.musica || null;
      fines = (r.items || []).map(function (i) { return { id: i.id, fin: new Date(i.fin).getTime() }; }).filter(function (f) { return !isNaN(f.fin); });
      evaluar();
    });
  }
  function iniciar() {
    if (!window.Auth || window.Auth.estado() !== "usuario") return;
    recargar(); setInterval(evaluar, 1000); setInterval(function () { if (!document.hidden) recargar(); }, 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) recargar(); });
  }
  window.Latidos = {
    poner: poner, recargar: recargar,
    // Dentro de un temporizador (pantalla completa) solo late si ese temporizador es un evento importante a menos de 2 días
    enfocar: function (id) { enfoque = id || null; evaluar(); },
    // Latidos «a mano» (los marca la música en el ritmo personalizado)
    externo: function (v) { externo = !!v; }, latir: function () { ultLatido = performance.now(); cuentaExterna++; },
    cuenta: function () { return cuentaExterna; }, activo: function () { return objetivo > 0; } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
