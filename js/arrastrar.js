// Arrastrar y soltar archivos (y pegar imágenes) en cualquier opción de la web que pida una imagen o un audio.
// No hace falta tocar cada pantalla: al soltar, se busca el campo de archivo más cercano que acepte ese tipo,
// se le pone el archivo y se avisa con el evento «change», igual que si se hubiera elegido con el selector.
(function () {
  "use strict";
  if (window.Arrastrar) return;
  var CLASE = "arrastre-sobre";
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };

  function acepta(input, tipo, nombre) {
    var acc = (input.getAttribute("accept") || "").split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (!acc.length) return true;
    tipo = (tipo || "").toLowerCase(); nombre = (nombre || "").toLowerCase();
    return acc.some(function (a) {
      if (a.charAt(0) === ".") return nombre && nombre.slice(-a.length) === a;
      if (/\/\*$/.test(a)) return tipo ? tipo.indexOf(a.slice(0, -1)) === 0 : false;
      return tipo === a;
    }) || (!tipo && !nombre);   // tipo desconocido durante el arrastre: se decide al soltar
  }
  function candidatos(tipos) {
    var modales = document.querySelectorAll(".tarjeta-fondo"), lista = [];
    var base = modales.length ? Array.prototype.slice.call(modales) : [document];
    base.forEach(function (b) { Array.prototype.forEach.call(b.querySelectorAll('input[type="file"]'), function (i) { if (!i.disabled) lista.push(i); }); });
    return lista.filter(function (i) { return tipos.some(function (t) { return acepta(i, t.tipo, t.nombre); }); });
  }
  // El campo «más cercano»: sube desde donde se soltó hasta un contenedor que tenga justo un campo válido.
  function buscar(destino, tipos) {
    var cand = candidatos(tipos); if (!cand.length) return null;
    var n = destino && destino.nodeType === 1 ? destino : (destino && destino.parentElement), hay = !!document.querySelector(".tarjeta-fondo");
    while (n && n !== document.documentElement) {
      var dentro = cand.filter(function (i) { return n.contains(i); });
      if (dentro.length === 1) return { input: dentro[0], zona: n === document.body ? null : n };
      if (dentro.length > 1) break;
      n = n.parentElement;
    }
    // Con una tarjeta abierta, soltar fuera de ella vale para su único campo
    if (hay && cand.length === 1) return { input: cand[0], zona: null };
    return null;
  }
  function tiposDe(dt) {
    var out = [];
    if (dt.items && dt.items.length) Array.prototype.forEach.call(dt.items, function (it) { if (it.kind === "file") out.push({ tipo: it.type, nombre: "" }); });
    else Array.prototype.forEach.call(dt.files || [], function (f) { out.push({ tipo: f.type, nombre: f.name }); });
    return out;
  }
  function conArchivos(dt) { return dt && Array.prototype.indexOf.call(dt.types || [], "Files") >= 0; }
  function marcar(zona) {
    if (marcada === zona) return;
    if (marcada) marcada.classList.remove(CLASE);
    marcada = zona; if (zona) zona.classList.add(CLASE);
  }
  var marcada = null;

  function entregar(res, archivos) {
    var input = res.input, dt;
    var buenos = archivos.filter(function (f) { return acepta(input, f.type, f.name) || (!f.type && /\.(mp3|m4a|ogg|wav|png|jpe?g|webp|ico)$/i.test(f.name) && acepta(input, "", f.name)); });
    if (!buenos.length) return false;
    try { dt = new DataTransfer(); (input.multiple ? buenos : buenos.slice(0, 1)).forEach(function (f) { dt.items.add(f); }); input.files = dt.files; } catch (e) { return false; }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function enSelector(e) { return e.target && e.target.closest && e.target.closest(".sel-fondo"); }
  document.addEventListener("dragover", function (e) {
    if (!conArchivos(e.dataTransfer) || enSelector(e)) return;
    e.preventDefault();   // además evita que el navegador abra el archivo soltado fuera de un campo
    var r = buscar(e.target, tiposDe(e.dataTransfer));
    marcar(r && r.zona); e.dataTransfer.dropEffect = r ? "copy" : "none";
  }, true);
  document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) marcar(null); }, true);
  document.addEventListener("drop", function (e) {
    if (!conArchivos(e.dataTransfer) || enSelector(e)) return;
    e.preventDefault(); marcar(null);
    var archivos = Array.prototype.slice.call(e.dataTransfer.files || []);
    var r = buscar(e.target, archivos.map(function (f) { return { tipo: f.type, nombre: f.name }; }));
    if (r) entregar(r, archivos);
  }, true);

  // Pegar imágenes (capturas, «copiar imagen»…) desde el portapapeles
  document.addEventListener("paste", function (e) {
    var cd = e.clipboardData; if (!cd || enSelector(e)) return;
    var imgs = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
    if (!imgs.length) return;
    var r = buscar(e.target, imgs.map(function (f) { return { tipo: f.type, nombre: f.name }; }));
    if (!r) { var c = candidatos([{ tipo: imgs[0].type, nombre: "" }]); if (c.length === 1) r = { input: c[0] }; }
    if (r && entregar(r, imgs)) e.preventDefault();
  }, true);

  // ---- Tarjeta grande para elegir el archivo (como la de subir vídeos de YouTube) ----
  var ICO = {
    img: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/></svg>',
    aud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    dev: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/></svg>',
    clip: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3.5h6v1M9 11h6M9 15h4"/></svg>',
    sub: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };
  var abierto = null, permitir = null;
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function selector(input) {
    if (abierto) return;
    var acc = (input.getAttribute("accept") || "").toLowerCase(), imagen = acc.indexOf("image/") >= 0, previo = document.activeElement;
    var fondo = el("div", "sel-fondo"), card = el("div", "sel-card"); card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.tabIndex = -1;
    var titulo = t(imagen ? "Añadir imagen" : "Añadir audio"); card.setAttribute("aria-label", titulo);
    var cab = el("div", "sel-cab"); cab.appendChild(el("h2", "sel-titulo", "")); cab.firstChild.textContent = titulo;
    var cerrar = el("button", "sel-x", ICO.x); cerrar.type = "button"; cerrar.setAttribute("aria-label", t("Cerrar")); cab.appendChild(cerrar);
    var zona = el("div", "sel-zona"); zona.tabIndex = 0;
    var ic = el("div", "sel-ico", ICO.sub), t1 = el("p", "sel-t1"), t2 = el("p", "sel-t2");
    t1.textContent = t("Arrastra y suelta aquí"); t2.textContent = t(acc.indexOf(".ico") >= 0 ? "ICO o PNG, hasta 100 KB" : imagen ? "PNG, JPG o WebP" : "MP3, M4A, OGG o WAV");
    zona.append(ic, t1, t2);
    var ops = el("div", "sel-ops");
    var dev = el("button", "sel-op", ICO.dev); dev.type = "button"; var dt = el("span"); dt.textContent = t("Desde este dispositivo"); dev.appendChild(dt);
    ops.appendChild(dev);
    var clip = null, aviso = el("p", "sel-aviso"); aviso.setAttribute("role", "status");
    if (imagen) { clip = el("button", "sel-op", ICO.clip); clip.type = "button"; var ct = el("span"); ct.textContent = t("Del portapapeles"); clip.appendChild(ct); ops.appendChild(clip); }
    card.append(cab, zona, ops, aviso); fondo.appendChild(card); document.body.appendChild(fondo);
    abierto = fondo; requestAnimationFrame(function () { fondo.classList.add("visible"); card.focus(); });

    function cerrarTodo() {
      if (!abierto) return; abierto = null;
      document.removeEventListener("keydown", tecla, true); document.removeEventListener("paste", pegado, true);
      fondo.classList.remove("visible"); setTimeout(function () { fondo.remove(); }, 180);
      if (previo && previo.focus && document.contains(previo)) try { previo.focus(); } catch (e) { /* sin foco */ }
    }
    function recibir(archivos) {
      archivos = Array.prototype.slice.call(archivos || []);
      if (!archivos.length) return;
      if (entregar({ input: input }, archivos)) cerrarTodo();
      else { aviso.textContent = t(imagen ? (acc.indexOf(".ico") >= 0 ? "Ese archivo no es un icono válido (usa ICO o PNG)." : "Ese archivo no es una imagen válida (usa PNG, JPG o WebP).") : "Ese archivo no es un audio válido (usa MP3, M4A, OGG o WAV)."); aviso.className = "sel-aviso error"; }
    }
    function tecla(e) { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); cerrarTodo(); } }
    function pegado(e) {
      if (!imagen) return;
      var f = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (x) { return /^image\//.test(x.type); });
      if (f.length) { e.preventDefault(); e.stopPropagation(); recibir(f); }
    }
    document.addEventListener("keydown", tecla, true); document.addEventListener("paste", pegado, true);
    cerrar.addEventListener("click", cerrarTodo);
    fondo.addEventListener("mousedown", function (e) { if (e.target === fondo) cerrarTodo(); });
    dev.addEventListener("click", function () { permitir = input; cerrarTodo(); input.click(); });
    zona.addEventListener("click", function () { permitir = input; cerrarTodo(); input.click(); });
    zona.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); permitir = input; cerrarTodo(); input.click(); } });
    ["dragenter", "dragover"].forEach(function (n) { zona.addEventListener(n, function (e) { if (!conArchivos(e.dataTransfer)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; zona.classList.add("encima"); }); });
    zona.addEventListener("dragleave", function () { zona.classList.remove("encima"); });
    fondo.addEventListener("dragover", function (e) { if (conArchivos(e.dataTransfer)) e.preventDefault(); });
    fondo.addEventListener("drop", function (e) { e.preventDefault(); zona.classList.remove("encima"); recibir(e.dataTransfer && e.dataTransfer.files); });
    if (clip) clip.addEventListener("click", function () {
      aviso.className = "sel-aviso";
      if (!navigator.clipboard || !navigator.clipboard.read) { aviso.textContent = t("Tu navegador no deja leer el portapapeles: copia la imagen y pulsa Ctrl+V aquí."); return; }
      navigator.clipboard.read().then(function (items) {
        var pend = [];
        items.forEach(function (it) { it.types.forEach(function (ty) { if (/^image\//.test(ty)) pend.push(it.getType(ty).then(function (b) { return new File([b], "portapapeles." + (ty.split("/")[1] || "png"), { type: ty }); })); }); });
        if (!pend.length) { aviso.textContent = t("No hay ninguna imagen en el portapapeles. Cópiala y vuelve a pulsar, o pulsa Ctrl+V aquí."); return; }
        return Promise.all(pend).then(recibir);
      }, function () { aviso.textContent = t("No se pudo leer el portapapeles. Copia la imagen y pulsa Ctrl+V aquí."); });
    });
  }
  // Al intentar elegir un archivo (botón, etiqueta o programáticamente), en vez del selector del sistema sale esta tarjeta
  document.addEventListener("click", function (e) {
    var i = e.target;
    if (!i || i.tagName !== "INPUT" || i.type !== "file") return;
    if (permitir === i) { permitir = null; return; }
    e.preventDefault(); e.stopPropagation(); selector(i);
  }, true);

  window.Arrastrar = { buscar: buscar, selector: selector };
})();
