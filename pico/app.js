"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const foto = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const reloj = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const cuantas = n => n === 1 ? "1 canción" : `${n} canciones`;
const ic = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const COLORES = ["#ff5a36", "#ffe02e", "#2ee6a6", "#ff6fb5", "#38c6ff", "#ff9f1c", "#b6f03c", "#c39bff"];

let bib = { generos: [], canciones: [] };
let vista = { tipo: "inicio" };
let resultados = [];
const audio = window.PICO_AUDIO;

const color = g => COLORES[Math.max(0, bib.generos.indexOf(g)) % COLORES.length];
const delGenero = g => bib.canciones.filter(c => c.genero === g);

function avisar(t) {
  $("aviso").textContent = t;
  $("aviso").classList.add("ver");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => $("aviso").classList.remove("ver"), 3500);
}

const api = window.PICO_API;
async function cambiar(pedido, mensaje) {
  try {
    bib = await api("accion", pedido);
    if (mensaje) avisar(mensaje);
    pintar();
    return true;
  } catch (e) { avisar(e.message); return false; }
}

/* ---------- La cola ---------- */
const cola = { lista: [], orden: [], pos: -1, azar: false, repite: false };
const actual = () => cola.lista[cola.orden[cola.pos]];

function revolver(primero) {
  const n = cola.lista.map((_, i) => i);
  if (cola.azar) {
    for (let i = n.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [n[i], n[j]] = [n[j], n[i]]; }
    if (primero >= 0) { n.splice(n.indexOf(primero), 1); n.unshift(primero); }
  }
  cola.orden = n;
  cola.pos = Math.max(0, n.indexOf(primero));
}
function tocarLista(lista, i = -1) {
  if (!lista.length) return;
  cola.lista = lista.map(c => ({ ...c }));
  revolver(i < 0 && !cola.azar ? 0 : i);
  fallas = 0;
  sonar();
}
/* Mezcla: al azar, sin repetir artista seguido y sin los álbumes de horas. */
function tocarMezcla(canciones, nombre) {
  const cortas = canciones.filter(c => c.duracion <= 900);
  const quedan = [...(cortas.length ? cortas : canciones)], lista = [], ultimos = [];
  if (!quedan.length) { avisar(`Todavía no hay canciones en ${nombre}.`); return false; }
  for (let i = quedan.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [quedan[i], quedan[j]] = [quedan[j], quedan[i]]; }
  while (quedan.length) {
    const i = Math.max(0, quedan.slice(0, 40).findIndex(c => !ultimos.includes(c.artista)));
    const [cancion] = quedan.splice(i, 1);
    lista.push({ ...cancion });
    ultimos.push(cancion.artista);
    if (ultimos.length > 4) ultimos.shift();
  }
  Object.assign(cola, { lista, orden: lista.map((_, i) => i), pos: 0 });
  fallas = 0;
  sonar();
  avisar(`Suena ${nombre}, mezclado.`);
  return true;
}
const plano = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/* "pon vallenato", "ponme unas champetas": devuelve el género pedido, si es solo eso. */
function generoPedido(q, porVoz) {
  const p = plano(q).split(/[^a-z0-9]+/).filter(Boolean);
  const orden = /^(pon|ponme|poner|ponga|pongame|reproduce|reproducir|reproduceme|toca|tocame|coloca|colocame|quiero|suena)$/;
  if (!porVoz && !p.some(x => orden.test(x))) return null;
  const clave = l => l.filter(x => !orden.test(x) && !/^(oir|escuchar|musica|de|del|genero|un|una|unos|unas|varios|varias|el|la|los|las|algo|por|favor|canciones|pico|en)$/.test(x)).map(x => x.replace(/s$/, "")).join(" ");
  const pedido = clave(p);
  return pedido && bib.generos.find(g => clave(plano(g).split(/[^a-z0-9]+/)) === pedido) || null;
}
function proxima() {
  if (cola.pos + 1 < cola.orden.length) return cola.pos + 1;
  return cola.repite && cola.orden.length ? 0 : -1;
}
function guardarCola() {
  try { localStorage.pico_cola = JSON.stringify({ ...cola, t: audio.currentTime || 0 }); } catch {}
}

/* ---------- El sonido ---------- */
let fallas = 0, retomar = 0;

function cargar(desde = 0) {
  const c = actual();
  if (!c) return;
  retomar = desde;
  audio.src = c.id;
  $("barra").hidden = false;
  $("foto").src = foto(c.id);
  $("suena").textContent = c.titulo;
  $("quien").textContent = c.artista;
  document.title = c.titulo + " · Picó";
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: c.titulo, artist: c.artista, album: c.genero || "Picó", artwork: [{ src: foto(c.id), sizes: "320x180", type: "image/jpeg" }] });
  }
  marcar(); tiempo(); guardarCola();
}
function sonar() {
  cargar();
  audio.play().catch(e => { if (e.name === "NotAllowedError") avisar("Toca el botón de reproducir."); });
}
function siguiente(solo) {
  const p = proxima();
  if (p < 0) { if (!solo) avisar("Esa era la última de la cola."); return; }
  cola.pos = p;
  sonar();
}
function anterior() {
  if (audio.currentTime > 4 || cola.pos <= 0) { audio.currentTime = 0; return; }
  cola.pos--;
  sonar();
}
function alternar() {
  if (!actual()) return;
  if (audio.paused) { fallas = 0; if (audio.error) cargar(audio.currentTime); audio.play().catch(() => {}); } else audio.pause();
}

audio.addEventListener("loadedmetadata", () => { if (retomar) audio.currentTime = retomar; retomar = 0; });
audio.addEventListener("playing", () => {
  fallas = 0;
  document.body.classList.remove("cargando");
  // Se deja lista la que sigue, para que el cambio no dependa de la pantalla prendida.
  const p = proxima();
  if (p >= 0 && p !== cola.pos) api("preparar/" + cola.lista[cola.orden[p]].id).catch(() => {});
});
audio.addEventListener("canplay", () => document.body.classList.remove("cargando"));
audio.addEventListener("waiting", () => document.body.classList.add("cargando"));
audio.addEventListener("loadstart", () => document.body.classList.add("cargando"));
audio.addEventListener("ended", () => { if (cola.repite && cola.orden.length === 1) { audio.currentTime = 0; audio.play(); } else siguiente(true); });
audio.addEventListener("error", async () => {
  document.body.classList.remove("cargando");
  const c = actual();
  if (!c) return;
  const donde = audio.currentTime;
  fallas++;
  let motivo = "No se pudo reproducir.";
  try {
    await api("preparar/" + c.id);
    if (fallas === 1 && actual() === c) { cargar(donde); audio.play().catch(() => {}); return; }
  } catch (e) { motivo = e.message; }
  if (actual() !== c) return;
  avisar(`${c.titulo}: ${motivo}`);
  if (fallas < 4 && proxima() >= 0 && !/internet/.test(motivo)) setTimeout(() => actual() === c && siguiente(true), 1500);
});
for (const e of ["play", "pause"]) audio.addEventListener(e, () => {
  $("play").innerHTML = ic(audio.paused ? "play" : "pausa");
  $("play").setAttribute("aria-label", audio.paused ? "Reproducir" : "Pausar");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = audio.paused ? "paused" : "playing";
  guardarCola();
});

const largo = () => isFinite(audio.duration) && audio.duration > 0 ? audio.duration : actual()?.duracion || 0;
let arrastrando = false, ultimoGuardado = 0;
function tiempo() {
  const d = largo(), t = arrastrando ? $("avance").value / 1000 * d : audio.currentTime || retomar;
  if (!arrastrando) $("avance").value = d ? t / d * 1000 : 0;
  $("avance").style.setProperty("--p", $("avance").value / 10 + "%");
  $("avance").setAttribute("aria-valuetext", `${reloj(t)} de ${reloj(d)}`);
  $("tiempo").textContent = `${reloj(t)} / ${reloj(d)}`;
  if (Date.now() - ultimoGuardado > 5000) { ultimoGuardado = Date.now(); guardarCola(); }
  if (d && navigator.mediaSession?.setPositionState) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: 1 }); } catch {}
}
audio.addEventListener("timeupdate", tiempo);
audio.addEventListener("durationchange", tiempo);
$("avance").addEventListener("input", () => { arrastrando = true; tiempo(); });
$("avance").addEventListener("change", () => { arrastrando = false; audio.currentTime = $("avance").value / 1000 * largo(); });

if ("mediaSession" in navigator) {
  const pon = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
  pon("play", alternar); pon("pause", () => audio.pause());
  pon("nexttrack", () => siguiente()); pon("previoustrack", anterior);
  pon("seekto", d => { audio.currentTime = d.seekTime; });
}
$("play").onclick = alternar;
$("sigue").onclick = () => siguiente();
$("atras").onclick = anterior;
$("azar").onclick = () => { cola.azar = !cola.azar; revolver(cola.orden[cola.pos]); botones(); guardarCola(); pintar(); };
$("repite").onclick = () => { cola.repite = !cola.repite; botones(); guardarCola(); };
function botones() {
  $("azar").setAttribute("aria-pressed", cola.azar);
  $("repite").setAttribute("aria-pressed", cola.repite);
}

/* ---------- Las vistas ---------- */
function ir(v) { history.pushState(v, ""); mostrar(v); }
function mostrar(v) { vista = v; pintar(); scrollTo(0, 0); }
addEventListener("popstate", e => mostrar(e.state || { tipo: "inicio" }));
$("volver").onclick = () => history.state ? history.back() : mostrar({ tipo: "inicio" });
$("abrirCola").onclick = () => vista.tipo !== "cola" && ir({ tipo: "cola" });

const fila = (c, i, boton) => `<li data-id="${esc(c.id)}"><button class="cancion" data-tocar="${i}"><img src="${foto(esc(c.id))}" alt="" loading="lazy"><span><b>${esc(c.titulo)}</b><small>${esc([c.artista, reloj(c.duracion)].filter(Boolean).join(" · "))}</small></span></button>${boton}</li>`;
const bPuntos = c => `<button class="ic" data-editar="${esc(c.id)}" aria-label="Opciones de ${esc(c.titulo)}">${ic("puntos")}</button>`;

function pintar() {
  const v = $("vista"), g = vista.genero;
  $("volver").hidden = vista.tipo === "inicio";
  let t = "Picó", h = "";
  if (vista.tipo === "inicio") {
    if (bib.canciones.length) h += `<div class="acciones"><button class="b si" data-mezcla="">${ic("play")}Mezclar todo (${bib.canciones.length})</button></div>`;
    h += `<div class="tapas">${bib.generos.map(x => { const n = delGenero(x).length; return `<div class="caja" style="--c:${color(x)}"><button class="tapa" data-genero="${esc(x)}"><b>${esc(x)}</b><span>${n || "Vacío"}</span></button>${n ? `<button class="ic suena" data-mezcla="${esc(x)}" aria-label="Poner ${esc(x)} mezclado">${ic("play")}</button>` : ""}</div>`; }).join("")}<button class="tapa nueva" data-nuevo><b>Nuevo género</b><span>${ic("mas")}</span></button></div>`;
  } else if (vista.tipo === "genero") {
    t = g;
    const l = delGenero(g);
    h = `<div class="acciones">${l.length ? `<button class="b si" data-mezcla="${esc(g)}">${ic("azar")}Mezclar</button><button class="b" data-todo>${ic("play")}En orden</button>` : ""}${l.length ? `<button class="b" data-buscar="${esc(g)}">${ic("mas")}Agregar más</button>` : ""}${g === "Otros" ? "" : `<button class="b" data-quitargenero>Quitar género</button>`}</div>`;
    h += l.length ? `<ul>${l.map((c, i) => fila(c, i, bPuntos(c))).join("")}</ul>`
      : `<div class="vacio"><p>Todavía no hay canciones aquí. Pega arriba el enlace de una canción de YouTube.</p><button class="b si" data-buscar="${esc(g)}">${ic("buscar")}Buscar ${esc(g.toLowerCase())}</button></div>`;
  } else if (vista.tipo === "buscar") {
    t = "Resultados";
    if (vista.cargando) h = `<div class="vacio"><p>Buscando «${esc(vista.q)}»…</p></div>`;
    else if (vista.error) h = `<div class="vacio"><p>${esc(vista.error)}</p><button class="b si" data-reintentar>Intentar de nuevo</button></div>`;
    else if (!resultados.length) h = `<div class="vacio"><p>No la tienes guardada: «${esc(vista.q)}». Búscala en YouTube, copia el enlace con Compartir y pégalo aquí arriba.</p><a class="b" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(vista.q)}">Buscar en YouTube</a></div>`;
    else {
      const tengo = new Set(bib.canciones.map(c => c.id));
      h = `<div class="acciones"><a class="b" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(vista.q)}">Buscar más en YouTube</a></div><ul>${resultados.map((c, i) => fila(c, i, `<button class="ic" data-agregar="${i}" aria-label="${tengo.has(c.id) ? "Ya guardada, cambiar género" : "Guardar"}: ${esc(c.titulo)}">${ic(tengo.has(c.id) ? "listo" : "mas")}</button>`)).join("")}</ul>`;
    }
  } else if (vista.tipo === "cola") {
    t = "En la cola";
    h = `<ul>${cola.orden.map((n, i) => fila(cola.lista[n], i, "")).join("")}</ul>`;
  }
  $("titulo").textContent = t;
  v.innerHTML = h;
  marcar();
}
function marcar() {
  const c = actual();
  document.querySelectorAll("li[data-id]").forEach((li, i) => li.classList.toggle("ya", !!c && (vista.tipo === "cola" ? i === cola.pos : li.dataset.id === c.id)));
}

$("vista").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if ("tocar" in d) {
    if (vista.tipo === "cola") { cola.pos = +d.tocar; fallas = 0; sonar(); }
    else if (vista.tipo === "buscar") tocarLista(resultados, +d.tocar);
    else tocarLista(delGenero(vista.genero), +d.tocar);
  } else if ("mezcla" in d) tocarMezcla(d.mezcla ? delGenero(d.mezcla) : bib.canciones, d.mezcla || "toda tu música");
  else if ("todo" in d) tocarLista(vista.tipo === "genero" ? delGenero(vista.genero) : bib.canciones);
  else if ("genero" in d) ir({ tipo: "genero", genero: d.genero });
  else if ("nuevo" in d) hojaNuevo();
  else if ("buscar" in d) { $("q").value = d.buscar + " "; $("buscador").dataset.genero = d.buscar; $("q").focus(); }
  else if ("reintentar" in d) buscar(vista.q);
  else if ("agregar" in d) hojaGenero([resultados[+d.agregar]]);
  else if ("agregartodas" in d) hojaGenero(resultados);
  else if ("editar" in d) hojaEditar(bib.canciones.find(c => c.id === d.editar));
  else if ("quitargenero" in d) hojaQuitarGenero(vista.genero);
});

let turno = 0;
async function buscar(q, porVoz) {
  const g = generoPedido(q, porVoz);
  if (g) { if (vista.genero !== g) ir({ tipo: "genero", genero: g }); tocarMezcla(delGenero(g), g); return; }
  const mio = ++turno, v = { tipo: "buscar", q };
  const poner = x => { vista = x; history.replaceState({ tipo: "buscar", q }, ""); pintar(); };
  if (vista.tipo !== "buscar") history.pushState(v, "");
  poner({ ...v, cargando: true });
  try {
    const r = await api("buscar?q=" + encodeURIComponent(q));
    if (mio !== turno) return;
    resultados = r;
    if (vista.tipo === "buscar") poner(v);
  } catch (e) { if (mio === turno && vista.tipo === "buscar") poner({ ...v, error: e.message }); }
}
$("buscador").addEventListener("submit", e => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q) { $("q").blur(); buscar(q); }
});

/* ---------- El micrófono: dices el nombre o cantas un pedazo de la letra ---------- */
const Oido = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Oido) {
  let oido = null;
  $("voz").hidden = false;
  $("voz").onclick = () => {
    if (oido) { oido.stop(); return; }
    const sonaba = !audio.paused;
    let dicho = "", fallo = "";
    audio.pause(); // para que no se oiga a sí mismo
    oido = new Oido();
    oido.lang = "es-CO";
    oido.interimResults = true;
    oido.onstart = () => { document.body.classList.add("oyendo"); $("q").value = ""; $("q").placeholder = "Di el nombre o canta la letra…"; };
    oido.onresult = e => { dicho = [...e.results].map(r => r[0].transcript).join(" ").trim(); $("q").value = dicho; };
    oido.onerror = e => { fallo = { "not-allowed": "Dale permiso al micrófono en el navegador.", "audio-capture": "No encuentro un micrófono.", network: "El micrófono necesita internet.", "no-speech": "No te oí. Toca el micrófono y prueba otra vez." }[e.error] || "No te entendí. Prueba otra vez."; };
    oido.onend = () => {
      oido = null;
      document.body.classList.remove("oyendo");
      $("q").placeholder = "Canción, artista o enlace";
      // Con muchas palabras seguidas lo más probable es que sea letra cantada.
      if (dicho) buscar(dicho, true);
      else if (fallo) avisar(fallo);
      if (sonaba && !dicho) audio.play().catch(() => {});
    };
    try { oido.start(); } catch { oido = null; avisar("No se pudo abrir el micrófono."); }
  };
}

/* ---------- Las hojas ---------- */
const hoja = $("hoja");
function abrir(html, alEnviar) {
  hoja.innerHTML = `<form method="dialog">${html}</form>`;
  hoja.firstChild.onsubmit = async e => { e.preventDefault(); if (await alEnviar(new FormData(e.target), e.submitter) !== false) hoja.close(); };
  hoja.showModal();
}
hoja.addEventListener("click", e => { if (e.target === hoja || e.target.closest("[data-cerrar]")) hoja.close(); });
const cerrar = `<button type="button" class="b" data-cerrar>Cancelar</button>`;

function hojaGenero(canciones) {
  const sugerido = $("buscador").dataset.genero;
  const orden = [...bib.generos].sort((a, b) => (b === sugerido) - (a === sugerido));
  abrir(`<h2>${canciones.length === 1 ? esc(canciones[0].titulo) : cuantas(canciones.length)}</h2><p>¿En qué género va?</p><div class="opciones">${orden.map(g => `<button value="${esc(g)}" style="--c:${color(g)}">${esc(g)}</button>`).join("")}</div>${cerrar}`,
    (_, b) => cambiar({ tipo: "agregar", genero: b.value, canciones }, `Guardada en ${b.value}.`.replace("Guardada", canciones.length === 1 ? "Guardada" : "Guardadas")));
}
function hojaNuevo() {
  abrir(`<h2>Nuevo género</h2><label>Nombre<input name="nombre" maxlength="30" required autocomplete="off"></label><div class="acciones"><button class="b si">Crear</button>${cerrar}</div>`,
    d => cambiar({ tipo: "crear_genero", nombre: d.get("nombre") }, "Género creado."));
}
function hojaQuitarGenero(g) {
  const n = delGenero(g).length;
  abrir(`<h2>¿Quitar ${esc(g)}?</h2><p>${n ? `Lo que hay adentro (${cuantas(n)}) pasa a «Otros».` : "Está vacío."}</p><div class="acciones"><button class="b peligro">Quitar</button>${cerrar}</div>`,
    async () => { if (!await cambiar({ tipo: "quitar_genero", nombre: g }, "Género quitado.")) return false; $("volver").click(); });
}
function hojaEditar(c) {
  abrir(`<h2>${esc(c.titulo)}</h2><label>Título<input name="titulo" value="${esc(c.titulo)}" required></label><label>Artista<input name="artista" value="${esc(c.artista)}"></label><label>Género<select name="genero">${bib.generos.map(g => `<option${g === c.genero ? " selected" : ""}>${esc(g)}</option>`).join("")}</select></label><div class="acciones"><button class="b si" value="ok">Guardar</button><button class="b peligro" value="quitar" formnovalidate>Quitar canción</button>${cerrar}</div>`,
    (d, b) => b?.value === "quitar" ? cambiar({ tipo: "quitar", id: c.id }, "Canción quitada.")
      : cambiar({ tipo: "editar", id: c.id, titulo: d.get("titulo"), artista: d.get("artista"), genero: d.get("genero") }, "Guardado."));
}

/* ---------- Arranque ---------- */
(async () => {
  history.replaceState(null, "");
  try {
    const g = JSON.parse(localStorage.pico_cola || "null");
    if (g?.orden?.length && g.lista[g.orden[g.pos]]) { const { t, ...c } = g; Object.assign(cola, c); cargar(t); }
  } catch {}
  botones();
  document.body.classList.remove("cargando");
  try { bib = await api("biblioteca"); pintar(); }
  catch (e) { $("vista").innerHTML = `<div class="vacio"><p>${esc(e.message)}</p></div>`; }
})();
addEventListener("pagehide", guardarCola);
