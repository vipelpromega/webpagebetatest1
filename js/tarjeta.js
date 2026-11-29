// Tarjeta flotante (ventana sobre la página), compartida por Configuración y Perfil.
// Window.Tarjeta.abrir(titulo, elemento, elementoConFoco, alCerrar) -> { cerrar }.
// Escape, clic fuera o cerrar() la cierran; el foco se queda dentro y vuelve al botón que la abrió.
(function () {
  "use strict";
  function abrirTarjeta(titulo, contenido, foco, alCerrar) {
    const abridor = document.activeElement;
    const id = "tarjeta-titulo-" + Math.random().toString(36).slice(2, 7);
    const h2 = document.createElement("h2"); h2.id = id; h2.textContent = window.I18n ? window.I18n.t(titulo) : titulo;
    const tarjeta = document.createElement("div");
    tarjeta.className = "tarjeta-flotante"; tarjeta.setAttribute("role", "dialog");
    tarjeta.setAttribute("aria-modal", "true"); tarjeta.setAttribute("aria-labelledby", id);
    tarjeta.append(h2, contenido);
    const fondo = document.createElement("div"); fondo.className = "tarjeta-fondo"; fondo.appendChild(tarjeta);
    let cerrada = false;
    const cerrar = () => {
      if (cerrada) return; cerrada = true;
      window.removeEventListener("keydown", tecla, true);
      fondo.classList.add("saliendo");   // animación de salida; luego se quita del DOM
      const fin = () => fondo.remove();
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) fin();
      else { fondo.addEventListener("animationend", (e) => { if (e.target === fondo) fin(); }); setTimeout(fin, 400); }
      if (alCerrar) alCerrar();
      if (abridor && abridor.focus && document.body.contains(abridor)) abridor.focus();
    };
    function tecla(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(); }
      else if (e.key === "Tab") {
        const f = [...tarjeta.querySelectorAll("input,button,select,textarea")].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    window.addEventListener("keydown", tecla, true);
    fondo.addEventListener("pointerdown", (e) => { if (e.target === fondo) cerrar(); });
    document.body.appendChild(fondo);
    if (foco) foco.focus();
    return { cerrar };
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
      const inp = document.createElement(area ? "textarea" : "input");
      inp.id = id; inp.maxLength = c.max || 200; inp.autocomplete = "off"; inp.value = c.valor || "";
      if (area) { inp.rows = 5; inp.className = "tarjeta-area"; } else { inp.type = "text"; inp.className = "f-input"; }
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
    const primero = Object.keys(campos).map((k) => campos[k]).find((x) => !x.value) || campos[Object.keys(campos)[0]];
    const tj = abrirTarjeta(o.titulo, f, primero);
    no.addEventListener("click", tj.cerrar);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const valores = {}; Object.keys(campos).forEach((k) => { valores[k] = campos[k].value; });
      error.textContent = ""; ok.disabled = true;
      Promise.resolve(o.enviar(valores)).then((r) => {
        ok.disabled = false;
        if (!r || !r.ok) { error.textContent = o.errorTexto ? o.errorTexto(r && r.error) : T("Ocurrió un error. Inténtalo de nuevo."); return; }
        tj.cerrar();
        if (o.alOk) o.alOk(valores);
      }, () => { ok.disabled = false; error.textContent = T("Ocurrió un error. Inténtalo de nuevo."); });
    });
    return tj;
  }
  window.Tarjeta = { abrir: abrirTarjeta, formulario: formulario };
})();
