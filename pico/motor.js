"use strict";
/* Motor de la versión con enlace: reproductor oficial de YouTube y biblioteca en este celular. */
(() => {
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ID = /^[\w-]{11}$/;

  /* Hace que el reproductor de YouTube se comporte como un <audio>. */
  class Sonido extends EventTarget {
    constructor() { super(); this._id = ""; this._pausa = true; this.error = null; this._nueva = false; this._p = null; this._orden = null; }
    _di(t) { this.dispatchEvent(new Event(t)); }
    get paused() { return this._pausa; }
    get duration() { return this._nueva ? NaN : this._p?.getDuration?.() || NaN; }
    get currentTime() { return this._nueva ? 0 : this._p?.getCurrentTime?.() || 0; }
    set currentTime(t) { if (this._p?.seekTo && !this._nueva) this._p.seekTo(t, true); }
    set src(id) { this._id = id; this._nueva = true; this.error = null; this._di("loadstart"); clearTimeout(this._luego); this._luego = setTimeout(() => this._manda("cueVideoById"), 50); } // si enseguida piden play, no se prepara aparte
    _manda(orden) {
      if (!this._p) { this._orden = orden; return; }
      this._p[orden](this._id);
      clearTimeout(this._espera);
      if (orden === "loadVideoById") this._espera = setTimeout(() => { if (this._nueva && !this.error) { this._di("canplay"); avisar("Toca el video para que arranque."); } }, 9000);
    }
    async play() { clearTimeout(this._luego); if (this._nueva) this._manda("loadVideoById"); else this._p?.playVideo(); }
    pause() { this._p?.pauseVideo?.(); }
    conectar(p) { this._p = p; if (this._orden && this._id) this._manda(this._orden); this._orden = null; setInterval(() => { if (!this._pausa) this._di("timeupdate"); }, 500); }
    estado(s) {
      if (s === 1) { const n = this._nueva; this._nueva = false; this._pausa = false; if (n) { this._di("loadedmetadata"); this._di("durationchange"); } this._di("play"); this._di("playing"); despierta(); }
      else if (s === 2) { this._pausa = true; this._di("pause"); }
      else if (s === 3) this._di("waiting");
      else if (s === 5) this._di("canplay");
      else if (s === 0 && !this._nueva) { this._pausa = true; this._di("pause"); this._di("ended"); }
    }
    falla(n) { clearTimeout(this._espera); malas.set(this._id, n === 100 ? "el video ya no está." : n === 101 || n === 150 ? "el dueño no deja ponerla fuera de YouTube." : "no se pudo reproducir."); this.error = { code: n }; this._pausa = true; this._di("error"); }
  }
  const malas = new Map();
  const S = window.PICO_AUDIO = new Sonido();
  window.onYouTubeIframeAPIReady = () => {
    const p = new YT.Player("video", { width: "100%", height: "100%", playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: { onReady: () => S.conectar(p), onStateChange: e => S.estado(e.data), onError: e => S.falla(e.data) } });
  };
  const g = document.createElement("script");
  g.src = "https://www.youtube.com/iframe_api";
  g.onerror = () => avisar("No se pudo abrir YouTube. Revisa el internet.");
  document.head.append(g);

  /* Con la pantalla apagada YouTube se detiene: se pide que no se apague sola. */
  let luz = null;
  async function despierta() { try { if (!luz || luz.released) luz = await navigator.wakeLock.request("screen"); } catch {} }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !S.paused) despierta(); });

  /* Biblioteca: la lista publicada más los cambios hechos en este celular. */
  let base = null;
  const cambios = () => { try { return JSON.parse(localStorage.pico_cambios || "[]"); } catch { return []; } };
  function aplicar(b, p) {
    const por = new Map(b.canciones.map(c => [c.id, c]));
    if (p.tipo === "agregar") {
      if (!b.generos.includes(p.genero)) return;
      for (const c of p.canciones) if (ID.test(c.id)) {
        if (por.has(c.id)) por.get(c.id).genero = p.genero;
        else { const n = { id: c.id, titulo: c.titulo, artista: c.artista, duracion: c.duracion || 0, genero: p.genero }; b.canciones.push(n); por.set(n.id, n); }
      }
    } else if (p.tipo === "editar") { const c = por.get(p.id); if (c) { c.titulo = p.titulo || c.titulo; c.artista = p.artista; if (b.generos.includes(p.genero)) c.genero = p.genero; } }
    else if (p.tipo === "quitar") b.canciones = b.canciones.filter(c => c.id !== p.id);
    else if (p.tipo === "crear_genero") { if (!b.generos.some(x => norm(x) === norm(p.nombre))) b.generos.splice(Math.max(b.generos.length - 1, 0), 0, p.nombre); }
    else if (p.tipo === "quitar_genero") { b.generos = b.generos.filter(x => x !== p.nombre); for (const c of b.canciones) if (c.genero === p.nombre) c.genero = "Otros"; }
  }
  const armar = () => { const b = { generos: [...base.g], canciones: base.c.map(([id, titulo, artista, duracion, x]) => ({ id, titulo, artista, duracion, genero: base.g[x] })) }; cambios().forEach(p => aplicar(b, p)); return b; };
  const SOBRA = new Set("el la los las un una de del y en a con por que se mi su al lo es cancion musica ponme pon quiero oir letra".split(" "));

  async function buscar(q) {
    const m = q.match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([\w-]{11})/);
    if (m) {
      const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + m[1])).catch(() => { throw new Error("No hay conexión a internet."); });
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "El dueño de ese video no deja ponerlo fuera de YouTube. Prueba con otra versión." : "Ese video no existe o es privado.");
      const d = await r.json();
      return [{ id: m[1], titulo: d.title, artista: d.author_name, duracion: 0 }];
    }
    if (/list=/.test(q)) throw new Error("Aquí se pega el enlace de una sola canción, no de una lista.");
    let t = norm(q).split(/[^a-z0-9]+/).filter(Boolean);
    const crudo = t;
    // Letra cantada: cuántas palabras seguidas de lo dicho aparecen en el título.
    const seguidas = ti => {
      const s = " " + ti.replace(/[^a-z0-9]+/g, " ") + " ";
      for (let n = Math.min(crudo.length, 8); n >= 3; n--) for (let i = 0; i + n <= crudo.length; i++) {
        const trozo = crudo.slice(i, i + n);
        if (trozo.some(x => !SOBRA.has(x) && x.length > 2) && s.includes(" " + trozo.join(" ") + " ")) return n;
      }
      return 0;
    };
    const utiles = t.filter(x => !SOBRA.has(x));
    if (utiles.length) t = utiles;
    const minimo = t.length <= 2 ? t.length : Math.ceil(t.length * .6);
    return armar().canciones.map(c => {
      const ti = norm(c.titulo), to = ti + " " + norm(c.artista) + " " + norm(c.genero);
      let n = 0, p = 0;
      for (const x of t) if (to.includes(x)) { n++; p += ti.includes(x) ? 3 : 2; }
      const r = crudo.length >= 4 ? seguidas(ti) : 0;
      return { c, n: r ? 99 : n, p: p + r * 2 };
    }).filter(x => x.n >= minimo).sort((a, b) => b.p - a.p).slice(0, 150).map(x => x.c);
  }

  window.PICO_API = async (ruta, pedido) => {
    if (!base) {
      const r = await fetch("musica.json").catch(() => null);
      if (!r?.ok) throw new Error("No se pudo traer la música. Revisa el internet.");
      base = await r.json();
    }
    if (ruta === "biblioteca") return armar();
    if (ruta.startsWith("buscar?q=")) return buscar(decodeURIComponent(ruta.slice(9)));
    if (ruta.startsWith("preparar/")) { const mal = malas.get(ruta.slice(9)); if (mal) throw new Error(mal); return {}; }
    if (pedido.tipo === "crear_genero") {
      pedido.nombre = pedido.nombre.trim();
      if (!pedido.nombre) throw new Error("Escribe el nombre del género.");
      if (armar().generos.some(x => norm(x) === norm(pedido.nombre))) throw new Error("Ese género ya existe.");
    }
    try { localStorage.pico_cambios = JSON.stringify([...cambios(), pedido]); } catch { throw new Error("El navegador no dejó guardar el cambio."); }
    return armar();
  };
})();
