// Página de perfil: muestra la cuenta de un usuario (la propia o la de otro) con su estado en vivo.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var t = function (x) { return window.I18n && window.I18n.t ? window.I18n.t(x) : x; };
  var A = window.Auth;
  if (!A) return;
  var id = null;
  try { var q = new URLSearchParams(location.search).get("id"); if (q && /^[0-9a-f-]{36}$/i.test(q)) id = q.toLowerCase(); } catch (e) { /* nada */ }

  function mostrarMsg(txt) { var m = $("perfil-msg"); m.textContent = txt; m.hidden = !txt; }
  function pintarAvatar(a, p) {
    while (a.firstChild) a.removeChild(a.firstChild);
    a.classList.remove("inicial"); a.style.background = ""; a.style.color = "";
    if (typeof p.avatar === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(p.avatar)) {
      var img = document.createElement("img"); img.alt = ""; img.src = p.avatar; img.draggable = false; a.appendChild(img);
    } else {
      a.textContent = (p.nombre || "?").trim().charAt(0).toUpperCase() || "?";
      a.classList.add("inicial"); a.style.background = A.colorDe(p); a.style.color = "#fff";
    }
  }
  var ultimo = "", idPerfil = null, miembro = false, ocupado = false, verLista = false, nombrePerfil = "";
  function pintarSeguim(p) {
    var ns = p.seguidores || 0, ng = p.siguiendo || 0;
    $("perfil-seguidores-n").textContent = ns; $("perfil-seguidores-t").textContent = t(ns === 1 ? "seguidor" : "seguidores");
    $("perfil-siguiendo-n").textContent = ng; $("perfil-siguiendo-t").textContent = t("siguiendo");
    var na = p.amigos || 0;
    $("perfil-amigos-n").textContent = na; $("perfil-amigos-t").textContent = t(na === 1 ? "amigo" : "amigos");
    // La lista solo se puede abrir si su dueño la comparte con quien mira (los invitados no la ven)
    verLista = !!p.ver_seguim;
    [["perfil-seguidores-btn", "seguidores"], ["perfil-siguiendo-btn", "siguiendo"], ["perfil-amigos-btn", "amigos"]].forEach(function (x) {
      var btn = $(x[0]);
      btn.disabled = !verLista;
      btn.classList.toggle("privada", !verLista);
      var txt = (x[1] === "seguidores" ? (ns === 1 ? t("seguidor") : t("seguidores")) : x[1] === "amigos" ? (na === 1 ? t("amigo") : t("amigos")) : t("siguiendo"));
      btn.setAttribute("aria-label", verLista ? t("Ver la lista") + ": " + txt : txt + " (" + t("Lista privada") + ")");
      btn.title = verLista ? "" : t("Este usuario no comparte esta lista.");
    });
    var m = miembro && !p.yo;
    var ic = A.iconos || {};
    // Pone icono y texto a un botón (el texto va en su propio <span> para poder traducirlo)
    function boton(btn, icono, texto, secundario, accion) {
      btn.querySelector(".btn-ico").innerHTML = icono || "";
      btn.querySelector(".btn-txt").textContent = t(texto);   // texto solo para lectores de pantalla
      btn.setAttribute("data-tooltip", t(texto));              // y como tooltip al pasar el cursor o enfocar
      btn.classList.toggle("secondary", !!secundario);
      if (accion) btn.dataset.accion = accion;
    }
    var b = $("perfil-seguir");
    b.hidden = !m;
    b.dataset.sigo = p.sigo ? "1" : "";
    b.setAttribute("aria-pressed", String(!!p.sigo));
    boton(b, p.sigo ? ic.personaCheck : ic.personaFlecha, p.sigo ? "Dejar de seguir" : "Seguir", !!p.sigo);
    // Enviar mensaje: solo si su ajuste «¿Quién te puede enviar mensajes?» lo permite (el servidor lo calcula)
    var bmsg = $("perfil-mensaje");
    bmsg.hidden = !(m && p.puede_mensaje && !p.bloqueado);
    boton(bmsg, '<svg viewBox="0 0 24 24"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/></svg>', "Enviar mensaje", true);
    if (RE_UUID.test(p.id || "")) bmsg.href = "comunicacion.html?con=" + encodeURIComponent(p.id);
    // Amigos: se envía una solicitud y la otra persona debe aceptarla
    var ba = $("perfil-amigo"), br = $("perfil-rechazar"), bm = $("perfil-mejor"), bmr = $("perfil-rechazar-mejor");
    ba.hidden = !m;
    br.hidden = !(m && !p.amigo && p.amigo_recibida);
    ba.setAttribute("aria-pressed", String(!!p.amigo));
    if (p.amigo) boton(ba, ic.personaMenos, "Quitar amigo", true, "quitar");
    else if (p.amigo_recibida) boton(ba, ic.personaCheck, "Aceptar amigo", false, "aceptar");
    else if (p.amigo_enviada) boton(ba, ic.reloj, "Cancelar solicitud", true, "cancelar");
    else if (p.amigo_espera > 0) boton(ba, ic.reloj, "Espera " + Math.ceil(p.amigo_espera / 60) + " min para volver a enviar", true, "agregar");
    else boton(ba, ic.personaMas, "Agregar amigo", false, "agregar");
    ba.disabled = !p.amigo && !p.amigo_recibida && !p.amigo_enviada && p.amigo_espera > 0;
    boton(br, ic.cerrar, "Rechazar", true, "rechazar");
    // Mejor amigo: el botón solo aparece si ya son amigos
    bm.hidden = !(m && p.amigo);
    bmr.hidden = !(m && p.amigo && !p.mejor && p.mejor_recibida);
    var oro = '<span class="mejor-ico">' + (A.dosPersonasOro || "") + "</span>";
    bm.setAttribute("aria-pressed", String(!!p.mejor));
    if (p.mejor) boton(bm, oro, "Quitar de mejores amigos", true, "no_mejor");
    else if (p.mejor_recibida) boton(bm, oro, "Aceptar mejor amigo", false, "aceptar_mejor");
    else if (p.mejor_enviada) boton(bm, ic.reloj, "Cancelar solicitud de mejor amigo", true, "cancelar_mejor");
    else if (p.mejor_espera > 0) boton(bm, ic.reloj, "Espera " + Math.ceil(p.mejor_espera / 60) + " min para volver a enviar", true, "mejor");
    else boton(bm, oro, "Mejor amigo", true, "mejor");
    bm.disabled = !p.mejor && !p.mejor_recibida && !p.mejor_enviada && p.mejor_espera > 0;
    boton(bmr, ic.cerrar, "Rechazar", true, "rechazar_mejor");
    // Bloquear / reportar
    var bb = $("perfil-bloquear"), brp = $("perfil-reportar");
    bb.hidden = !m; brp.hidden = !m;
    bb.dataset.bloqueado = p.bloqueado ? "1" : "";
    boton(bb, ic.bloquear, p.bloqueado ? "Desbloquear usuario" : "Bloquear usuario", true);
    boton(brp, ic.reportar, "Reportar usuario", true);
    if (p.bloqueado) [b, ba, br, bm, bmr].forEach(function (x) { x.hidden = true; });
  }
  var RE_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  var bannerActual = "";
  var SITIOS = [
    { k: "link_youtube", n: "YouTube", re: /^https:\/\/([a-z0-9-]+\.)?(youtube\.com|youtu\.be)(\/|$)[^\s<>"']*$/i,
      i: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z"/></svg>' },
    { k: "link_spotify", n: "Spotify", re: /^https:\/\/([a-z0-9-]+\.)?spotify\.com(\/|$)[^\s<>"']*$/i,
      i: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M7 9.5c3.4-1 7-.7 10 1"/><path d="M7.6 12.6c2.8-.8 5.6-.5 8 .9"/><path d="M8.3 15.6c2.2-.6 4.2-.4 6.2.6"/></svg>' },
    { k: "link_roblox", n: "Roblox", re: /^https:\/\/([a-z0-9-]+\.)?roblox\.com(\/|$)[^\s<>"']*$/i,
      i: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5" transform="rotate(15 12 12)"/><rect x="10.3" y="10.3" width="3.4" height="3.4" transform="rotate(15 12 12)"/></svg>' }
  ];
  var RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var perfilActual = null, editandoEstado = false;
  function posCss(pos) { var m = /^(\d{1,3}) (\d{1,3})$/.exec(pos || ""); return m ? m[1] + "% " + m[2] + "%" : "50% 50%"; }
  // Estado personalizado: burbuja de pensamiento; en tu perfil se edita ahí mismo
  function pintarPensamiento(p) {
    var et = $("perfil-estado-texto"), card = document.querySelector(".perfil-card");
    if (editandoEstado) return;
    var texto = p.estado_texto || "", mio = !!p.yo;
    et.textContent = ""; et.classList.toggle("vacio", !texto); et.classList.toggle("editable", mio);
    if (mio) {
      et.textContent = texto || t("¿Qué estás pensando?");
      et.setAttribute("role", "button"); et.tabIndex = 0; et.setAttribute("aria-label", t("Editar estado personalizado")); et.setAttribute("data-tooltip", t("Editar estado personalizado"));
    } else { et.textContent = texto; et.removeAttribute("role"); et.removeAttribute("tabindex"); et.removeAttribute("aria-label"); et.removeAttribute("data-tooltip"); }
    et.hidden = !(texto || mio);
    card.classList.toggle("con-pensamiento", !et.hidden);
  }
  function editarPensamiento() {
    var p = perfilActual; if (!p || !p.yo || editandoEstado) return;
    var et = $("perfil-estado-texto"); editandoEstado = true;
    var inp = document.createElement("input"); inp.type = "text"; inp.maxLength = 60; inp.className = "perfil-pensamiento-input"; inp.value = p.estado_texto || "";
    inp.placeholder = t("¿Qué estás pensando?"); inp.setAttribute("aria-label", t("Estado personalizado")); inp.autocomplete = "off";
    et.textContent = ""; et.classList.remove("vacio"); et.classList.add("editando"); et.removeAttribute("tabindex"); et.appendChild(inp);
    var listo = false;
    function cerrar(guardar) {
      if (listo) return; listo = true;
      var nuevo = inp.value.trim(), igual = nuevo === (p.estado_texto || "");
      function fin() { editandoEstado = false; et.classList.remove("editando", "guardando"); pintarPensamiento(perfilActual); }
      if (!guardar || igual) { fin(); return; }
      et.classList.add("guardando"); inp.disabled = true;
      A.cambiarEstadoTexto(nuevo).then(function (r) {
        if (r.ok) { p.estado_texto = r.estado_texto; }
        else { mostrarMsg(A.textoError(r.error)); }
        fin();
      });
    }
    inp.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); cerrar(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); cerrar(false); }
    });
    inp.addEventListener("blur", function () { cerrar(true); });
    inp.focus(); inp.select();
  }
  function pintarExtras(p) {
    // Banner: imagen, color sólido o degradado (ocupa todo el ancho de la tarjeta)
    var bn = $("perfil-banner"), clave = (typeof p.banner === "string" ? p.banner : "") + "|" + (p.banner_pos || "") + "|" + (p.id || "");
    if (clave !== bannerActual) {
      var pb = A.parseBanner(p.banner) || { fondo: A.colorDe(p) };
      bn.textContent = ""; bn.style.background = "";
      if (pb && pb.img) { var im = document.createElement("img"); im.alt = ""; im.draggable = false; im.src = pb.img; im.style.objectPosition = posCss(p.banner_pos); bn.appendChild(im); }
      else if (pb) bn.style.background = pb.fondo;
      bn.hidden = false; bannerActual = clave;
    }
    // Estado personalizado (burbuja junto a la foto)
    pintarPensamiento(p);
    // Cumpleaños (día y mes; el año solo lo ve el dueño en Configuración)
    var cf = $("perfil-cumple-fila");
    if (p.cumple_dia && p.cumple_mes) {
      var d = new Date(2000, p.cumple_mes - 1, p.cumple_dia);
      $("perfil-cumple").textContent = d.toLocaleDateString(window.I18n ? window.I18n.locale() : "es-ES", { day: "numeric", month: "long" });
      cf.hidden = false;
    } else cf.hidden = true;
    // Enlaces (solo https de los sitios permitidos; se abren en otra pestaña sin dar datos al sitio)
    var caja = $("perfil-enlaces"); caja.textContent = "";
    SITIOS.forEach(function (s) {
      var u = p[s.k];
      if (typeof u !== "string" || !s.re.test(u)) return;
      var a = document.createElement("a"); a.className = "perfil-enlace"; a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer nofollow";
      a.setAttribute("data-tooltip", s.n); a.setAttribute("aria-label", s.n + " (" + t("se abre en otra pestaña") + ")");
      a.innerHTML = s.i; caja.appendChild(a);
    });
    caja.hidden = !caja.children.length;
  }
  function pintar(r) {
    var p = r.perfil; idPerfil = p.id; nombrePerfil = p.nombre; perfilActual = p;
    $("perfil-cab").hidden = false;
    pintarExtras(p);
    var firma = [p.nombre, p.avatar ? p.avatar.length : 0, p.usuario].join("|");
    if (firma !== ultimo) { pintarAvatar($("perfil-avatar"), p); ultimo = firma; }
    var hn = $("perfil-nombre"); hn.textContent = p.nombre;
    var ir = A.iconoRol && A.iconoRol(p); if (ir) hn.appendChild(ir);
    if (p.mejor && A.iconoMejor) hn.appendChild(A.iconoMejor());
    $("perfil-usuario").textContent = p.usuario ? "@" + p.usuario : "";
    var on = p.estado === "online";
    $("perfil-punto").hidden = !on;
    var e = $("perfil-estado"); e.textContent = on ? t("En línea") : ""; e.hidden = !on; e.classList.toggle("online", on);
    document.title = p.nombre + " · " + t("Perfil");
    $("perfil-sub").textContent = p.yo ? t("Tu cuenta") : t("Información de la cuenta");
    var extra = $("perfil-extra");
    if (p.desde) {
      var f = new Date(p.desde);
      $("perfil-desde").textContent = isNaN(f) ? "" : f.toLocaleDateString(window.I18n ? window.I18n.locale() : "es-ES", { year: "numeric", month: "long", day: "numeric" });
      extra.hidden = false;
    } else extra.hidden = true;
    $("perfil-editar").hidden = !p.yo;
    $("perfil-editar").setAttribute("data-tooltip", t("Editar mi perfil"));
    pintarSeguim(p);
    pintarRoles(p);
    pintarDescripcion(p);
    mostrarMsg(p.bloqueado ? t("Bloqueaste a este usuario. Puedes desbloquearlo con el botón de abajo.") : "");
  }

  // Roles: solo iconos (con tooltip); cada uno lleva a la página «Roles» donde se explican
  function pintarRoles(p) {
    var caja = $("perfil-roles"), fila = $("perfil-roles-fila");
    var roles = A.rolesDe ? A.rolesDe(p) : [];
    fila.textContent = "";
    caja.hidden = !roles.length;
    if (!roles.length) { fila.hidden = true; $("perfil-roles-btn").setAttribute("aria-expanded", "false"); }
    roles.forEach(function (r) {
      var a = document.createElement("span"); a.className = "perfil-rol-btn"; a.tabIndex = 0;
      var tip = t(r.nombre); if (r.insignia && typeof r.dias === "number") tip += " · " + t("cuenta de") + " " + r.dias + " " + t(r.dias === 1 ? "día" : "días");
      a.setAttribute("data-tooltip", tip); a.setAttribute("aria-label", tip); a.setAttribute("role", "listitem");
      var ico = A.iconoDeRol(r); ico.removeAttribute("title"); ico.removeAttribute("role"); ico.removeAttribute("aria-label");
      a.appendChild(ico); fila.appendChild(a);
    });
    if (roles.length) {
      var q = document.createElement("a"); q.className = "perfil-rol-btn perfil-rol-ayuda"; q.href = "#"; q.setAttribute("role", "button"); q.setAttribute("aria-haspopup", "dialog"); q.textContent = "?"; q.addEventListener("click", function (ev) { ev.preventDefault(); abrirAyudaRoles(); });
      q.setAttribute("data-tooltip", t("¿Qué son los roles?")); q.setAttribute("aria-label", t("¿Qué son los roles?"));
      fila.appendChild(q);
    }
  }

  // Descripción: la ve cualquiera; solo el dueño la edita
  var editandoDesc = false, descActual = "";
  function pintarDescripcion(p) {
    if (editandoDesc) return;
    descActual = p.descripcion || "";
    var caja = $("perfil-desc"), tx = $("perfil-desc-texto");
    tx.textContent = descActual; tx.hidden = !descActual;
    $("perfil-desc-editar").hidden = !(p.yo && descActual);
    $("perfil-desc-agregar").hidden = !(p.yo && !descActual);
    $("perfil-desc-form").hidden = true;
    caja.hidden = !(descActual || p.yo);
  }
  function abrirEdicionDesc(abrir) {
    editandoDesc = abrir;
    var form = $("perfil-desc-form");
    form.hidden = !abrir;
    $("perfil-desc-texto").hidden = abrir || !descActual;
    $("perfil-desc-editar").hidden = abrir || !descActual;
    $("perfil-desc-agregar").hidden = abrir || !!descActual;
    $("perfil-desc-error").textContent = "";
    if (abrir) {
      var inp = $("perfil-desc-input"); inp.value = descActual; contarDesc(); inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } else if (!descActual) $("perfil-desc-agregar").hidden = false;
  }
  function contarDesc() { $("perfil-desc-cont").textContent = $("perfil-desc-input").value.length + " / 300"; }

  // Lista de seguidores / seguidos en una tarjeta flotante; cada fila lleva al perfil de esa persona
  function abrirLista(tipo) {
    if (!idPerfil || !verLista) return;
    var cont = document.createElement("div"); cont.className = "seg-lista-caja";
    var ul = document.createElement("ul"); ul.className = "seg-lista"; ul.setAttribute("aria-label", t(tipo === "seguidores" ? "Seguidores" : tipo === "amigos" ? "Amigos" : "Siguiendo"));
    var vacio = document.createElement("p"); vacio.className = "nota"; vacio.textContent = t("Cargando…");
    var cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "btn secondary"; cerrar.textContent = t("Cerrar");
    var fila = document.createElement("div"); fila.className = "clave-botones"; fila.appendChild(cerrar);
    cont.append(vacio, ul, fila);
    var titulo = t(tipo === "seguidores" ? "Seguidores" : tipo === "amigos" ? "Amigos" : "Siguiendo") + " · " + nombrePerfil;
    var tj = window.Tarjeta.abrir(titulo, cont, cerrar);
    cerrar.addEventListener("click", tj.cerrar);
    A.listaSeguimiento(idPerfil, tipo).then(function (r) {
      if (!r.ok) { vacio.textContent = r.error === "privado" ? t("Este usuario no comparte esta lista.") : t("No se pudo cargar la lista."); return; }
      if (!r.usuarios.length) { vacio.textContent = t(tipo === "seguidores" ? "Todavía no tiene seguidores." : tipo === "amigos" ? "Todavía no tiene amigos." : "Todavía no sigue a nadie."); return; }
      vacio.hidden = true;
      r.usuarios.forEach(function (u) {
        var li = document.createElement("li");
        var a = document.createElement("a"); a.className = "seg-fila"; a.href = "perfil.html?id=" + encodeURIComponent(u.id);
        var av = document.createElement("span"); av.className = "u-avatar seg-avatar"; av.setAttribute("aria-hidden", "true"); pintarAvatar(av, u);
        var tx = document.createElement("span"); tx.className = "seg-texto";
        var n = document.createElement("span"); n.className = "seg-nombre"; n.textContent = u.nombre; var ir2 = A.iconoRol && A.iconoRol(u); if (ir2) n.appendChild(ir2); if (u.mejor && A.iconoMejor) n.appendChild(A.iconoMejor());
        var us = document.createElement("span"); us.className = "seg-usuario"; us.textContent = u.usuario ? "@" + u.usuario : "";
        tx.append(n, us); a.append(av, tx); li.appendChild(a); ul.appendChild(li);
      });
    });
  }
  // Tarjeta flotante que explica qué es cada rol (lee la lista actual del servidor)
  var DIAS_INSIGNIA = { "ant-1d": 1, "ant-1m": 30, "ant-3m": 90, "ant-6m": 180, "ant-1a": 365, "ant-3a": 1095, "ant-5a": 1825 };
  var RELOJ = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var FLECHA = '<svg class="roles-pag-flecha" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
  function fila(ico, nombre, desc) {
    var li = document.createElement("li"); li.className = "roles-pag-item";
    var tx = document.createElement("div"); tx.className = "roles-pag-texto";
    var n = document.createElement("h3"); n.textContent = nombre; tx.appendChild(n);
    if (desc) { var d = document.createElement("p"); d.textContent = desc; tx.appendChild(d); }
    li.append(ico, tx);
    return { li: li, titulo: n };
  }
  function abrirAyudaRoles() {
    var cont = document.createElement("div");
    var vacio = document.createElement("p"); vacio.className = "nota"; vacio.textContent = t("Cargando…");
    var ul = document.createElement("ul"); ul.className = "roles-pag-lista";
    var cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "btn secondary"; cerrar.textContent = t("Cerrar");
    var fb = document.createElement("div"); fb.className = "clave-botones"; fb.appendChild(cerrar);
    var nota = document.createElement("p"); nota.className = "nota"; nota.textContent = t("Si una cuenta tiene varios roles, junto al nombre se muestra el de mayor prioridad (el número más bajo). En su perfil se ven todos.");
    cont.append(vacio, ul, nota, fb);
    var tj2 = null;
    var tj = window.Tarjeta.abrir(t("¿Qué son los roles?"), cont, cerrar, function () { if (tj2) tj2.cerrar(); });
    cerrar.addEventListener("click", tj.cerrar);
    A.todosRoles().then(function (roles) {
      vacio.hidden = true;
      roles.filter(function (r) { return !r.insignia; }).forEach(function (r) {
        var ico = A.iconoDeRol(r); ico.removeAttribute("title");
        ul.appendChild(fila(ico, t(r.nombre), r.descripcion ? t(r.descripcion) : "").li);
      });
      var tiempo = roles.filter(function (r) { return r.insignia; }).sort(function (a, b) { return (DIAS_INSIGNIA[a.id] || 0) - (DIAS_INSIGNIA[b.id] || 0); });
      if (!tiempo.length) return;
      // Todas las insignias de antigüedad van en una sola entrada; al tocarla se abre otra tarjeta al costado
      var li = document.createElement("li");
      var b = document.createElement("button"); b.type = "button"; b.className = "roles-pag-item roles-pag-grupo"; b.setAttribute("aria-haspopup", "dialog");
      var ic = document.createElement("span"); ic.className = "perfil-grupo-ico"; ic.innerHTML = RELOJ;
      var tx = document.createElement("div"); tx.className = "roles-pag-texto";
      var h = document.createElement("h3"); h.textContent = t("De tiempo");
      var d = document.createElement("p"); d.textContent = t("Insignias que se consiguen con la antigüedad de la cuenta");
      tx.append(h, d); b.append(ic, tx); b.insertAdjacentHTML("beforeend", FLECHA); li.appendChild(b); ul.appendChild(li);
      b.addEventListener("click", function () {
        if (tj2 && tj2.nodo.isConnected && !tj2.nodo.closest(".saliendo")) { tj2.cerrar(); tj2 = null; return; }
        tj2 = abrirTiempo(tiempo, tj);
      });
    });
  }
  // Tarjeta «De tiempo»: edad de la cuenta y las insignias por antigüedad
  function abrirTiempo(tiempo, junto) {
    var cont = document.createElement("div");
    var dias = perfilActual && perfilActual.desde ? Math.max(0, Math.floor((Date.now() - new Date(perfilActual.desde).getTime()) / 864e5)) : null;
    var actual = null, siguiente = null;
    tiempo.forEach(function (r) { var k = DIAS_INSIGNIA[r.id] || 0; if (dias !== null && k <= dias) actual = r; else if (!siguiente && dias !== null) siguiente = r; });
    if (dias !== null) {
      var info = document.createElement("p"); info.className = "nota";
      info.textContent = t("Esta cuenta tiene") + " " + dias + " " + t(dias === 1 ? "día" : "días") + ". " +
        (siguiente ? t("Próxima insignia:") + " " + t(siguiente.nombre) + " (" + t("faltan") + " " + ((DIAS_INSIGNIA[siguiente.id] || 0) - dias) + " " + t((DIAS_INSIGNIA[siguiente.id] || 0) - dias === 1 ? "día" : "días") + ")." : t("Ya tiene la insignia más alta."));
      cont.appendChild(info);
    }
    var ul = document.createElement("ul"); ul.className = "roles-pag-lista";
    tiempo.forEach(function (r) {
      var ico = A.iconoDeRol(r); ico.removeAttribute("title");
      var f = fila(ico, t(r.nombre), r.descripcion ? t(r.descripcion) : "");
      if (actual && actual.id === r.id) f.li.classList.add("actual");
      ul.appendChild(f.li);
    });
    var nota = document.createElement("p"); nota.className = "nota"; nota.textContent = t("Cada cuenta tiene solo la insignia más alta que cumple: al llegar al siguiente plazo, mejora y reemplaza a la anterior.");
    var cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "btn secondary"; cerrar.textContent = t("Cerrar");
    var fb = document.createElement("div"); fb.className = "clave-botones"; fb.appendChild(cerrar);
    cont.append(ul, nota, fb);
    var tj = window.Tarjeta.abrir(t("De tiempo"), cont, cerrar, null, { junto: junto });
    cerrar.addEventListener("click", tj.cerrar);
    return tj;
  }
  function cargar() {
    return A.perfilUsuario(id).then(function (r) {
      if (!r.ok) {
        $("perfil-banner").hidden = true; bannerActual = ""; $("perfil-enlaces").hidden = true; $("perfil-bloquear").hidden = true; $("perfil-reportar").hidden = true;
        $("perfil-cab").hidden = true; $("perfil-extra").hidden = true; $("perfil-editar").hidden = true; $("perfil-seguir").hidden = true; $("perfil-mensaje").hidden = true; $("perfil-amigo").hidden = true; $("perfil-mejor").hidden = true; $("perfil-rechazar").hidden = true; $("perfil-rechazar-mejor").hidden = true;
        mostrarMsg(r.error === "no_existe" ? t("Este perfil no existe o no está disponible.") : t("No se pudo cargar el perfil."));
        return;
      }
      miembro = r.miembro; pintar(r);
    });
  }
  // Cada 2 s solo se consulta el estado (ligero); si la persona deja de ser visible se vuelve a cargar todo
  function refrescarEstado() {
    if (document.hidden) return;
    if (!idPerfil) { cargar(); return; }
    A.estadosUsuarios().then(function (r) {
      if (!r.ok) return;
      var x = r.estados.filter(function (e) { return e.id === idPerfil; })[0];
      if (!x) { cargar(); return; }
      var on = x.estado === "online";
      $("perfil-punto").hidden = !on;
      var e = $("perfil-estado"); e.textContent = on ? t("En línea") : ""; e.hidden = !on; e.classList.toggle("online", on);
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    if (!A.estado()) return;
    var primeraCarga = A.estado() === "usuario" && A.latido ? A.latido() : null;
    $("perfil-seguidores-btn").addEventListener("click", function () { abrirLista("seguidores"); });
    $("perfil-siguiendo-btn").addEventListener("click", function () { abrirLista("siguiendo"); });
    $("perfil-amigos-btn").addEventListener("click", function () { abrirLista("amigos"); });
    function accion(btn, acc) {
      if (ocupado || !idPerfil || btn.disabled) return;
      ocupado = true; btn.disabled = true;
      A.amistad(idPerfil, acc).then(function (r) {
        ocupado = false; btn.disabled = false;
        if (!r.ok && r.error === "demasiadas") {
          // Insistió demasiado tras rechazos: sub-notificación y botón desactivado (espera de 30 min)
          A.toast({ icono: A.iconos.reloj, tipo: "aviso", ms: 4000, texto: t("Has enviado demasiadas solicitudes en poco tiempo. Podrás volver a intentarlo en") + " " + Math.max(1, Math.ceil((r.espera || 1800) / 60)) + " min." });
          mostrarMsg(""); cargar(); return;
        }
        if (!r.ok) { mostrarMsg(t("No se pudo actualizar la amistad.")); return; }
        mostrarMsg(""); cargar();
        if (A.refrescarNotificaciones) A.refrescarNotificaciones();   // el contador de la barra se actualiza al momento
      });
    }
    $("perfil-roles-btn").addEventListener("click", function () {
      var f = $("perfil-roles-fila"), abrir = f.hidden;
      f.hidden = !abrir; this.setAttribute("aria-expanded", String(abrir)); this.classList.toggle("abierto", abrir);
    });
    $("perfil-desc-editar").addEventListener("click", function () { abrirEdicionDesc(true); });
    $("perfil-desc-agregar").addEventListener("click", function () { abrirEdicionDesc(true); });
    var pens = $("perfil-estado-texto");
    pens.addEventListener("click", function (ev) { if (!ev.target.closest("input")) editarPensamiento(); });
    pens.addEventListener("keydown", function (ev) { if ((ev.key === "Enter" || ev.key === " ") && ev.target === pens) { ev.preventDefault(); editarPensamiento(); } });
    $("perfil-desc-cancelar").addEventListener("click", function () { abrirEdicionDesc(false); pintarDescripcion({ yo: true, descripcion: descActual }); });
    $("perfil-desc-input").addEventListener("input", contarDesc);
    $("perfil-desc-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var g = $("perfil-desc-guardar"), err = $("perfil-desc-error");
      g.disabled = true; err.textContent = "";
      A.guardarDescripcion($("perfil-desc-input").value).then(function (r) {
        g.disabled = false;
        if (!r.ok) { err.textContent = t(r.error === "larga" ? "La descripción es demasiado larga (máx. 300 caracteres)." : "No se pudo guardar la descripción."); return; }
        descActual = r.descripcion; editandoDesc = false;
        pintarDescripcion({ yo: true, descripcion: descActual });
      });
    });
    $("perfil-bloquear").addEventListener("click", function () {
      if (ocupado || !idPerfil) return;
      var btn = this;
      function hacer(valor) {
        ocupado = true;
        A.bloquear(idPerfil, valor).then(function (r) {
          ocupado = false;
          if (!r.ok) { mostrarMsg(A.textoError(r.error)); return; }
          cargar();
          if (A.refrescarNotificaciones) A.refrescarNotificaciones();
        });
      }
      if (btn.dataset.bloqueado === "1") { hacer(false); return; }
      var cont = document.createElement("div");
      var tx = document.createElement("p"); tx.className = "nota";
      tx.textContent = t("Si bloqueas a este usuario, dejarán de seguirse y de ser amigos, no podrán enviarse solicitudes y no se verán en las listas ni en los perfiles. Puedes desbloquearlo cuando quieras.");
      var no = document.createElement("button"); no.type = "button"; no.className = "btn secondary"; no.textContent = t("Cancelar");
      var si = document.createElement("button"); si.type = "button"; si.className = "btn danger"; si.textContent = t("Bloquear");
      var fila = document.createElement("div"); fila.className = "clave-botones"; fila.append(no, si);
      cont.append(tx, fila);
      var tj = window.Tarjeta.abrir(t("Bloquear a") + " " + nombrePerfil, cont, no);
      no.addEventListener("click", tj.cerrar);
      si.addEventListener("click", function () { tj.cerrar(); hacer(true); });
    });
    $("perfil-reportar").addEventListener("click", function () {
      if (!idPerfil) return;
      var quien = idPerfil;
      window.Tarjeta.formulario({
        titulo: t("Reportar a") + " " + nombrePerfil,
        descripcion: "Cuéntale a los administradores qué pasó. Revisarán tu reporte; la otra persona no sabrá que fuiste tú.",
        campos: [
          { id: "reporte", etiqueta: "Motivo:", tipo: "textarea", max: 600, placeholder: "Describe el problema", requerido: true },
          { id: "reporte-img", etiqueta: "Imágenes (opcional):", tipo: "imagenes", max: 3 }],
        boton: "Enviar reporte",
        enviar: function (v) { return A.reportarUsuario(quien, v.reporte, v["reporte-img"]); },
        errorTexto: A.textoError,
        alOk: function () { A.toast({ icono: A.iconos.ok, tipo: "aviso", ms: 4000, texto: t("Reporte enviado. Gracias por avisar.") }); }
      });
    });
    ["perfil-amigo", "perfil-rechazar", "perfil-mejor", "perfil-rechazar-mejor"].forEach(function (bid) {
      $(bid).addEventListener("click", function () { accion(this, this.dataset.accion); });
    });
    $("perfil-seguir").addEventListener("click", function () {
      if (ocupado || !idPerfil) return;
      var b = this, quiere = b.dataset.sigo !== "1";
      ocupado = true; b.disabled = true;
      A.seguir(idPerfil, quiere).then(function (r) {
        ocupado = false; b.disabled = false;
        if (!r.ok) { mostrarMsg(t("No se pudo actualizar el seguimiento.")); return; }
        mostrarMsg("");
        cargar(); // actualiza botón, contadores y estado
      });
    }); // sin sesión ni modo invitado se muestra el acceso
    if (primeraCarga && primeraCarga.then) primeraCarga.then(cargar, cargar); else cargar();
    setInterval(refrescarEstado, 2000);
    // Solicitudes aceptadas, rechazadas o recibidas: el perfil se actualiza solo
    window.addEventListener("notif-cambio", function () { if (!ocupado) cargar(); });
    setInterval(function () { if (!document.hidden && !ocupado && idPerfil) cargar(); }, 10000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) cargar(); });
  });
})();
