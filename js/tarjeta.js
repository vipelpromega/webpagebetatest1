// Tarjeta flotante (ventana sobre la página), compartida por Configuración y Perfil.
// Window.Tarjeta.abrir(titulo, elemento, elementoConFoco, alCerrar) -> { cerrar }.
// Escape, clic fuera o cerrar() la cierran; el foco se queda dentro y vuelve al botón que la abrió.
(function () {
  "use strict";
  const pila = [];   // tarjetas abiertas: Escape y Tab solo afectan a la de arriba
  // opts.junto = { nodo } → la tarjeta se abre al costado de otra ya abierta (si no cabe, encima y centrada)
  function abrirTarjeta(titulo, contenido, foco, alCerrar, opts) {
    const abridor = document.activeElement;
    const marca = {};
    const id = "tarjeta-titulo-" + Math.random().toString(36).slice(2, 7);
    const h2 = document.createElement("h2"); h2.id = id; h2.textContent = window.I18n ? window.I18n.t(titulo) : titulo;
    const tarjeta = document.createElement("div");
    tarjeta.className = "tarjeta-flotante"; tarjeta.setAttribute("role", "dialog");
    tarjeta.setAttribute("aria-modal", "true"); tarjeta.setAttribute("aria-labelledby", id);
    tarjeta.append(h2, contenido);
    if (opts && opts.clase) tarjeta.classList.add(opts.clase);   // se pone antes de medir (para colocarla al costado de otra)
    const fondo = document.createElement("div"); fondo.className = "tarjeta-fondo"; fondo.appendChild(tarjeta);
    let cerrada = false;
    const cerrar = () => {
      if (cerrada) return; cerrada = true;
      window.removeEventListener("keydown", tecla, true);
      const k = pila.indexOf(marca); if (k >= 0) pila.splice(k, 1);
      fondo.classList.add("saliendo");   // animación de salida; luego se quita del DOM
      const fin = () => fondo.remove();
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) fin();
      else { fondo.addEventListener("animationend", (e) => { if (e.target === fondo) fin(); }); setTimeout(fin, 400); }
      if (alCerrar) alCerrar();
      if (abridor && abridor.focus && document.body.contains(abridor)) abridor.focus();
    };
    function tecla(e) {
      if (pila[pila.length - 1] !== marca) return;
      if (document.querySelector(".sel-fondo")) return;   // la tarjeta de elegir archivo, encima, atiende Esc y Tab
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(); }
      else if (e.key === "Tab") {
        const f = [...tarjeta.querySelectorAll("input,button,select,textarea")].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    pila.push(marca);
    window.addEventListener("keydown", tecla, true);
    fondo.addEventListener("pointerdown", (e) => { if (e.target === fondo) cerrar(); });
    document.body.appendChild(fondo);
    if (opts && opts.junto && opts.junto.nodo && opts.junto.nodo.isConnected) {
      const r = opts.junto.nodo.getBoundingClientRect(), ancho = tarjeta.offsetWidth;
      if (r.right + 16 + ancho <= window.innerWidth - 8) {
        fondo.classList.add("lado");            // sin oscurecer otra vez; solo la tarjeta recibe clics
        tarjeta.style.position = "fixed"; tarjeta.style.left = Math.round(r.right + 16) + "px"; tarjeta.style.top = Math.round(r.top) + "px"; tarjeta.style.margin = "0";
      }
    }
    if (foco) foco.focus();
    return { cerrar, nodo: tarjeta };
  }
  // Reduce una imagen en el navegador (lado mayor ≤ 1280) y la devuelve como data URL JPEG de ≤ 150 000 caracteres
  function prepararImagen(file) {
    return new Promise((res, rej) => {
      if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024) return rej(new Error("imagen_tipo"));
      const fr = new FileReader();
      fr.onerror = () => rej(new Error("imagen_tipo"));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => rej(new Error("imagen_tipo"));
        img.onload = () => {
          let lado = 1280, d;
          for (let i = 0; i < 6; i++) {
            const esc = Math.min(1, lado / Math.max(img.width, img.height));
            const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * esc)); c.height = Math.max(1, Math.round(img.height * esc));
            const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
            d = c.toDataURL("image/jpeg", 0.8);
            if (d.length <= 150000) return res(d);
            lado = Math.round(lado * 0.75);
          }
          rej(new Error("imagen_grande"));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  // Formulario dentro de una tarjeta flotante (reportes, eliminar cuenta, recuperación…).
  // o = { titulo, descripcion, campos: [{ id, etiqueta, tipo: "input" | "textarea", max, placeholder, valor }],
  //       boton, peligro, enviar(valores) -> Promise<{ ok, error }>, errorTexto(codigo), alOk(valores) }
  function formulario(o) {
    const T = (x) => (window.I18n ? window.I18n.t(x) : x);
    const f = document.createElement("form"); f.className = "tarjeta-form"; f.noValidate = true; f.autocomplete = "off";
    if (o.descripcion) { const d = document.createElement("p"); d.className = "nota tarjeta-desc"; d.textContent = T(o.descripcion); f.appendChild(d); }
    const campos = {};
    (o.campos || []).forEach((c) => {
      const id = "tf-" + c.id;
      const et = document.createElement("label"); et.className = "f-label"; et.htmlFor = id; et.textContent = T(c.etiqueta);
      const area = c.tipo === "textarea";
      if (c.tipo === "imagenes") {
        const max = c.max || 3, lista = [];
        const cab = document.createElement("div"); cab.className = "f-label"; cab.textContent = T(c.etiqueta);
        const arch = document.createElement("input"); arch.type = "file"; arch.accept = "image/png,image/jpeg,image/webp"; arch.multiple = true; arch.className = "sr-only"; arch.tabIndex = -1; arch.setAttribute("aria-hidden", "true");
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn secondary tarjeta-adj";
        const miniaturas = document.createElement("div"); miniaturas.className = "tarjeta-minis";
        const aviso = document.createElement("div"); aviso.className = "tarjeta-cont";
        let ocupadas = 0;
        const pinta = () => {
          btn.textContent = T("Adjuntar imágenes") + " (" + lista.length + "/" + max + ")"; btn.disabled = lista.length >= max;
          miniaturas.replaceChildren();
          lista.forEach((d, i) => {
            const m = document.createElement("div"); m.className = "tarjeta-mini";
            const im = document.createElement("img"); im.src = d; im.alt = T("Imagen adjunta") + " " + (i + 1);
            const q = document.createElement("button"); q.type = "button"; q.className = "tarjeta-mini-x"; q.setAttribute("aria-label", T("Quitar imagen")); q.textContent = "×";
            q.addEventListener("click", () => { lista.splice(i, 1); pinta(); });
            m.append(im, q); miniaturas.appendChild(m);
          });
        };
        btn.addEventListener("click", () => arch.click());
        arch.addEventListener("change", async () => {
          const fs = Array.from(arch.files || []).slice(0, max - lista.length); arch.value = ""; aviso.textContent = "";
          ocupadas++; btn.disabled = true;
          for (const f of fs) {
            try { lista.push(await prepararImagen(f)); } catch (e) { aviso.textContent = T("Alguna imagen no se pudo usar (usa PNG, JPG o WebP).") ; }
          }
          ocupadas--; pinta();
        });
        pinta();
        f.append(cab, btn, arch, miniaturas, aviso);
        campos[c.id] = { esImagenes: true, lista, ocupado: () => ocupadas > 0, value: "x", focus: () => btn.focus() };
        return;
      }
      const inp = document.createElement(area ? "textarea" : "input");
      inp.id = id; inp.maxLength = c.max || 200; inp.autocomplete = "off"; inp.value = c.valor || "";
      if (area) { inp.rows = 5; inp.className = "tarjeta-area"; } else { inp.type = c.tipo === "email" || c.tipo === "tel" ? c.tipo : "text"; inp.className = "f-input"; if (c.tipo === "email") inp.autocapitalize = "none"; }
      inp.dataset.requerido = c.requerido ? "1" : "";
      if (c.placeholder) inp.placeholder = T(c.placeholder);
      f.appendChild(et);
      if (area) {
        f.appendChild(inp);
        const cont = document.createElement("div"); cont.className = "tarjeta-cont";
        const pinta = () => { cont.textContent = inp.value.length + " / " + inp.maxLength; };
        inp.addEventListener("input", pinta); pinta(); f.appendChild(cont);
      } else {
        const caja = document.createElement("div"); caja.className = "f-box"; caja.appendChild(inp); f.appendChild(caja);
      }
      campos[c.id] = inp;
    });
    const error = document.createElement("p"); error.className = "f-error"; error.setAttribute("role", "alert");
    const ok = document.createElement("button"); ok.type = "submit"; ok.className = "btn" + (o.peligro ? " danger" : ""); ok.textContent = T(o.boton || "Enviar");
    const no = document.createElement("button"); no.type = "button"; no.className = "btn secondary"; no.textContent = T("Cancelar");
    const fila = document.createElement("div"); fila.className = "clave-botones"; fila.append(no, ok);
    f.append(error, fila);
    const primero = Object.keys(campos).map((k) => campos[k]).find((x) => !x.value && !x.esImagenes) || campos[Object.keys(campos)[0]];
    const tj = abrirTarjeta(o.titulo, f, primero);
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const valores = {}; Object.keys(campos).forEach((k) => { valores[k] = campos[k].esImagenes ? campos[k].lista.slice() : campos[k].value; });
      error.textContent = "";
      if (Object.keys(campos).some((k) => campos[k].esImagenes && campos[k].ocupado())) { error.textContent = T("Espera a que terminen de cargar las imágenes."); return; }
      const falta = Object.keys(campos).find((k) => !campos[k].esImagenes && campos[k].dataset.requerido === "1" && !campos[k].value.trim());
      if (falta) { error.textContent = T("Completa los campos obligatorios."); campos[falta].focus(); return; }
      ok.disabled = true;
      Promise.resolve(o.enviar(valores)).then((r) => {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = o.errorTexto ? o.errorTexto(r && r.error) : T("Ocurrió un error. Inténtalo de nuevo."); return; }
        tj.cerrar();
        if (o.alOk) o.alOk(valores);
      }, () => { ok.disabled = false; error.textContent = T("Ocurrió un error. Inténtalo de nuevo."); });
    });
    return tj;
  }
  window.Tarjeta = { abrir: abrirTarjeta, formulario: formulario, prepararImagen: prepararImagen };
})();
