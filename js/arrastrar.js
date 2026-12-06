// Arrastrar y soltar archivos (y pegar imágenes) en cualquier opción de la web que pida una imagen o un audio.
// No hace falta tocar cada pantalla: al soltar, se busca el campo de archivo más cercano que acepte ese tipo,
// se le pone el archivo y se avisa con el evento «change», igual que si se hubiera elegido con el selector.
(function () {
  "use strict";
  if (window.Arrastrar) return;
  var CLASE = "arrastre-sobre";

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
    var buenos = archivos.filter(function (f) { return acepta(input, f.type, f.name) || (!f.type && /\.(mp3|m4a|ogg|wav|png|jpe?g|webp)$/i.test(f.name) && acepta(input, "", f.name)); });
    if (!buenos.length) return false;
    try { dt = new DataTransfer(); (input.multiple ? buenos : buenos.slice(0, 1)).forEach(function (f) { dt.items.add(f); }); input.files = dt.files; } catch (e) { return false; }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  document.addEventListener("dragover", function (e) {
    if (!conArchivos(e.dataTransfer)) return;
    e.preventDefault();   // además evita que el navegador abra el archivo soltado fuera de un campo
    var r = buscar(e.target, tiposDe(e.dataTransfer));
    marcar(r && r.zona); e.dataTransfer.dropEffect = r ? "copy" : "none";
  }, true);
  document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) marcar(null); }, true);
  document.addEventListener("drop", function (e) {
    if (!conArchivos(e.dataTransfer)) return;
    e.preventDefault(); marcar(null);
    var archivos = Array.prototype.slice.call(e.dataTransfer.files || []);
    var r = buscar(e.target, archivos.map(function (f) { return { tipo: f.type, nombre: f.name }; }));
    if (r) entregar(r, archivos);
  }, true);

  // Pegar imágenes (capturas, «copiar imagen»…) desde el portapapeles
  document.addEventListener("paste", function (e) {
    var cd = e.clipboardData; if (!cd) return;
    var imgs = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
    if (!imgs.length) return;
    var r = buscar(e.target, imgs.map(function (f) { return { tipo: f.type, nombre: f.name }; }));
    if (!r) { var c = candidatos([{ tipo: imgs[0].type, nombre: "" }]); if (c.length === 1) r = { input: c[0] }; }
    if (r && entregar(r, imgs)) e.preventDefault();
  }, true);

  window.Arrastrar = { buscar: buscar };
})();
