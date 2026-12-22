'use strict';
/* Lectura de Heródoto I. Todo lo que se hace queda como un evento con fecha que no se modifica ni se
   borra (ver nucleo.js); lo que se ve se calcula recorriéndolos. Cada evento va en su propia entrada de
   localStorage: ni dos pestañas ni dos dispositivos pueden pisarse. s: 1 = ya está en la planilla. */

const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby0bWvdvq16D0UOPhr2BngH8IsMJzXDO8CJBvEcgu4O7P2rOLdz5d4yhhwK_QdXgqwA/exec';                      // dirección del Apps Script (vacía = solo navegador)
const AVISO_MARCAS = 5;
const $ = id => document.getElementById(id);
const PRE = 'hdt1:e:';

/* ---------- Guardado en el navegador ---------- */
const nuevoId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
let evs = [], marcas, lecturas;

function leer(k) { try { return localStorage.getItem(k); } catch { return null; } }

function guardar(k, v) {
  try { localStorage.setItem(k, v); return true; } catch {
    $('error').textContent = 'No se pudo guardar en este navegador. Fijate que no esté en modo privado ni sin espacio.';
    $('error').hidden = false;
    return false;
  }
}

let disp = leer('hdt1:dispositivo');
if (!disp) guardar('hdt1:dispositivo', disp = nuevoId().slice(0, 6));

function recalcular() {
  evs = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(PRE)) try { evs.push(JSON.parse(localStorage.getItem(k))); } catch { /* entrada dañada */ }
    }
  } catch { /* sin acceso al almacenamiento */ }
  ({ marcas, lecturas } = nucleo.plegar(evs));
}

let ultimo = 0;
function registrar(tipo, datos) {
  ultimo = Math.max(Date.now(), ultimo + 1);          // dos toques seguidos nunca empatan
  const e = { id: nuevoId(), t: new Date(ultimo).toISOString(), disp, tipo, ...datos };
  if (!guardar(PRE + e.id, JSON.stringify(e))) return;
  evs.push(e);
  ({ marcas, lecturas } = nucleo.plegar(evs));
  pintarGuardado();
  programar(2000);
}

/* ---------- Envío a la planilla ---------- */
let reloj, enviando = false, espera = 30000, problema = '';
const pendientes = () => evs.filter(e => !e.s);

function programar(ms) {
  if (!SCRIPT_URL || !leer('hdt1:clave')) return;
  clearTimeout(reloj);
  reloj = setTimeout(sincronizar, ms);
}

async function sincronizar() {
  const clave = leer('hdt1:clave');
  if (!SCRIPT_URL || !clave || enviando) return;
  if (!navigator.onLine) { problema = 'sin conexión'; return pintarGuardado(); }
  enviando = true;
  const lote = pendientes().slice(0, 400);
  try {
    // text/plain evita la consulta previa (CORS), que Apps Script no responde
    const r = await fetch(SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, keepalive: lote.length < 100,
      body: JSON.stringify({ clave, cursor: Number(leer('hdt1:cursor')) || 0, eventos: lote }), signal: AbortSignal.timeout(60000) });
    const d = await r.json();
    if (d.error === 'clave') { localStorage.removeItem('hdt1:clave'); problema = 'la clave no es correcta'; return; }
    if (!d.ok) throw new Error(d.error);
    const recibidos = new Set(d.recibidos);
    let bien = true;
    for (const e of lote) if (recibidos.has(e.id)) bien = guardar(PRE + e.id, JSON.stringify({ ...e, s: 1 })) && bien;
    for (const e of d.eventos) bien = guardar(PRE + e.id, JSON.stringify({ ...e, s: 1 })) && bien;
    if (bien) guardar('hdt1:cursor', d.cursor);       // recién ahora: si algo no se guardó, se vuelve a pedir
    problema = d.aviso || (lote.length && !recibidos.size ? 'la planilla no aceptó los cambios' : '');
    espera = 30000;
    recalcular();
    if (cap) { pintar(); pintarLectura(); if (actual) pintarMenu(); }
  } catch {
    problema = 'no se pudo conectar con la planilla';
  } finally {
    enviando = false;
    pintarGuardado();
    if (pendientes().length && leer('hdt1:clave')) {
      programar(problema ? espera : 500);
      if (problema) espera = Math.min(espera * 2, 600000);
    }
  }
}

function pintarGuardado() {
  const n = pendientes().length, conClave = Boolean(leer('hdt1:clave'));
  const hoy = [...marcas.values()].filter(m => dia(m.fecha) === dia(Date.now())).length;
  const corto = !SCRIPT_URL ? 'solo en este navegador' : !conClave ? 'falta la clave' : n ? `${n} sin enviar` : problema ? 'sin conexión' : 'todo guardado';
  $('resumen').textContent = `${hoy} ${hoy === 1 ? 'marca' : 'marcas'} hoy · ${corto}`;
  $('resumen').className = SCRIPT_URL && (!conClave || n || problema) ? 'falta' : '';
  $('g-form').hidden = !SCRIPT_URL || conClave;
  $('g-estado').textContent = !SCRIPT_URL ? 'Todo se guarda solo en este navegador.'
    : (n ? `Guardado en este navegador; ${n === 1 ? 'falta enviar un cambio' : `falta enviar ${n} cambios`} a la planilla.` : conClave ? 'Todo está guardado en la planilla.' : 'Falta conectar con la planilla.')
      + (problema ? ` Aviso: ${problema}.` : '');
  if (actual) $('m-envio').textContent = !SCRIPT_URL || !marcas.has(actual) ? '' : evs.some(e => !e.s && e.clave === actual) ? 'Pendiente de envío' : 'Guardada en la planilla';
}

function avisar(txt) {
  $('aviso').textContent = txt;
  $('aviso').hidden = false;
  setTimeout(() => { $('aviso').hidden = true; }, 4000);
}

const fecha = t => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const dia = t => new Date(t).toDateString();

/* ---------- Texto ---------- */
let caps, cap;
const palabras = new Map();                 // identificador → {el, dato}, del capítulo en pantalla
let orden = [];                             // identificadores del capítulo, en orden

function dibujar() {
  cerrarMenu(); cancelarFrase();
  palabras.clear(); orden = [];
  const art = $('texto');
  art.textContent = '';
  for (const s of cap.s) {
    const p = document.createElement('p');
    const num = document.createElement('span');
    num.className = 'num';
    num.lang = 'es';
    num.textContent = s.n === 0 ? 'proemio' : s.n;
    p.append(num);
    let n = 0;
    for (const t of s.t) {
      const span = document.createElement('span');
      if (typeof t === 'string') {
        t.split('\n').forEach((trozo, i) => { if (i) span.append(document.createElement('br')); span.append(trozo); });
      } else {
        const id = `1.${cap.n}.${s.n}-${String(++n).padStart(3, '0')}`;
        span.className = 'w';
        span.dataset.id = id;
        span.textContent = t[0];
        palabras.set(id, { el: span, dato: t });
        orden.push(id);
      }
      p.append(span);
    }
    art.append(p);
  }
  $('titulo').textContent = `Heródoto I, ${cap.n}`;
  document.title = `Heródoto I, ${cap.n}`;
  $('ant').disabled = cap === caps[0];
  $('sig').disabled = $('sig2').disabled = cap === caps[caps.length - 1];
  pintar();
  pintarLectura();
}

const esFrase = clave => clave.includes('..');

function tramo(clave) {                     // elementos entre la primera y la última palabra
  const [a, b] = nucleo.extremos(clave).map(i => palabras.get(i)?.el);
  if (!a || !b) return [];
  const todos = [...$('texto').querySelectorAll('p > span:not(.num)')];
  return todos.slice(todos.indexOf(a), todos.indexOf(b) + 1);
}

function textoDe(clave) {
  if (!esFrase(clave)) return palabras.get(clave).dato[0];
  return tramo(clave).map(e => e.textContent || ' ').join('').replace(/\s+/g, ' ').trim();
}

function pintar() {
  for (const el of $('texto').querySelectorAll('p > span:not(.num)')) el.className = el.dataset.id ? 'w' : '';
  for (const [clave, m] of marcas) {
    if (esFrase(clave)) tramo(clave).forEach(el => el.classList.add('fr', 'f-' + m.comprension));
    else palabras.get(clave)?.el.classList.add(m.comprension);
  }
  const sel = actual ? (esFrase(actual) ? tramo(actual) : [palabras.get(actual).el]) : inicio ? [palabras.get(inicio).el] : [];
  sel.forEach(el => el.dataset.id && el.classList.add('sel'));
}

function pintarLectura() {
  const t = lecturas.get(cap.n);
  const hoy = t && dia(t) === dia(Date.now());
  $('leido').disabled = Boolean(hoy);
  $('leido').textContent = hoy ? 'Leído hoy ✓' : 'Leí este capítulo';
  $('fecha-leido').textContent = t && !hoy ? `Última lectura: ${fecha(t)}` : '';
}

/* ---------- Navegación ---------- */
function mostrarSegunHash() {
  const n = Number(location.hash.slice(1));
  const c = caps.find(x => x.n === n) || caps.find(x => x.n === Number(leer('hdt1:capitulo'))) || caps[0];
  alternarIndice(false);
  if (c === cap) return;
  cap = c;
  guardar('hdt1:capitulo', cap.n);
  dibujar();
  scrollTo(0, 0);
}
function ir(n) {
  if (n === cap.n) alternarIndice(false); else location.hash = n;
}
const mover = d => { const c = caps[caps.indexOf(cap) + d]; if (c) ir(c.n); };

function alternarIndice(ver) {
  $('indice').hidden = !ver;
  $('abrir-indice').setAttribute('aria-expanded', ver);
  document.body.style.overflow = ver ? 'hidden' : '';
  if (!ver) return;
  cerrarMenu();
  cancelarFrase();
  $('indice').replaceChildren(...caps.map(c => {
    const b = document.createElement('button');
    b.textContent = c.n;
    if (lecturas.has(c.n)) { b.className = 'leido'; b.setAttribute('aria-label', `${c.n}, leído`); }
    if (c === cap) b.setAttribute('aria-current', 'page');
    b.onclick = () => ir(c.n);
    return b;
  }));
  $('indice').querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
}

/* ---------- Menú ---------- */
// Categorías a la vista según el estado; las demás, detrás de «más»
const PRIMERAS = { 'no-entiendo': ['L', 'S', 'P', '?'], contexto: ['L', 'U', 'X', '?'], practicar: ['M', 'U', 'C', 'T'] };
let verMas = false, explicada = '';
let actual = null;                          // clave abierta en el menú
let inicio = null;                          // primera palabra de la frase que se está marcando

function abrirMenu(clave) {
  guardarNota();
  actual = clave;
  verMas = false;
  explicada = '';
  $('m-analisis').hidden = true;
  $('m-nota').value = marcas.get(clave)?.nota || '';
  $('menu').hidden = false;
  $('menu').scrollTop = 0;
  pintarMenu();
  pintar();
  mostrarSeleccion();
}

function pintarMenu() {
  const m = marcas.get(actual), frase = esFrase(actual);
  $('m-palabra').textContent = textoDe(actual);
  $('m-palabra').className = frase ? 'larga' : '';
  const boton = (campo, texto, puesto) => {
    const b = document.createElement('button');
    b.dataset.campo = campo;
    b.textContent = texto;
    b.setAttribute('aria-pressed', Boolean(puesto));
    return b;
  };
  $('m-comprension').replaceChildren(...Object.entries(COMPRENSION).map(([k, t]) => boton(k, t, m?.comprension === k)));
  if (m) {
    const primeras = PRIMERAS[m.comprension];
    const resto = Object.keys(CATEGORIAS).filter(c => !primeras.includes(c));
    const aLaVista = verMas ? resto : resto.filter(c => m['cat.' + c]);
    const mas = document.createElement('button');
    mas.className = 'mas';
    mas.textContent = verMas ? 'menos' : 'más';
    mas.setAttribute('aria-expanded', verMas);
    mas.onclick = () => { verMas = !verMas; pintarMenu(); mostrarSeleccion(); };
    $('m-categorias').replaceChildren(...[...primeras, ...aLaVista].map(c => boton('cat.' + c, CATEGORIAS[c][0], m['cat.' + c])), mas);
    $('m-explica').textContent = explicada ? `${CATEGORIAS[explicada][0]}: ${CATEGORIAS[explicada][1]}.` : '';
    $('m-pedido').hidden = !m['cat.L'];
    $('m-pedidos').replaceChildren(...Object.entries(PEDIDOS).map(([k, t]) => boton('ped.' + k, t, m['ped.' + k])));
  }
  $('m-detalle').hidden = $('m-borrar').hidden = !m;
  $('m-ver').hidden = frase || !$('m-analisis').hidden;
  $('m-frase').hidden = frase;
  const i = orden.indexOf(actual);
  $('m-frases').replaceChildren(...(frase ? [] : [...marcas.keys()].filter(k => {
    if (!esFrase(k)) return false;
    const [a, b] = nucleo.extremos(k).map(x => orden.indexOf(x));
    return a !== -1 && a <= i && i <= b;
  }).map(k => {
    const b = document.createElement('button'), t = document.createElement('i'), ws = textoDe(k).split(' ');
    t.lang = 'grc';
    t.textContent = ws.length > 5 ? `${ws.slice(0, 2).join(' ')} … ${ws.slice(-2).join(' ')}` : ws.join(' ');
    b.append('Ver frase marcada: ', t);
    b.onclick = () => abrirMenu(k);
    return b;
  })));
  pintarGuardado();
  document.body.style.paddingBottom = $('menu').offsetHeight + 'px';
}

function mostrarSeleccion() {               // que el menú no tape la palabra
  const r = palabras.get(nucleo.extremos(actual).pop()).el.getBoundingClientRect();
  const tope = $('menu').getBoundingClientRect().top - 16;
  if (r.bottom > tope) scrollBy({ top: r.bottom - tope, behavior: 'smooth' });
}

function cerrarMenu() {
  if (!actual) return;
  guardarNota();
  actual = null;
  $('menu').hidden = true;
  document.body.style.paddingBottom = '';
  pintar();
}

function marcar(campo, conmutar) {
  const m = marcas.get(actual), cambios = {};
  if (conmutar) {
    cambios[campo] = !m[campo];
    if (campo === 'cat.L' && m[campo]) for (const p of nucleo.pedidos(m)) cambios['ped.' + p] = false;
  } else {
    if (m?.comprension === campo) return;
    cambios.comprension = campo;
  }
  registrar('marca', { clave: actual, cambios });
  explicada = campo.startsWith('cat.') && cambios[campo] ? campo.slice(4) : '';
  pintarMenu();
  pintar();
  mostrarSeleccion();
  if (!m) {
    const hoy = [...marcas.values()].filter(x => dia(x.fecha) === dia(Date.now())).length;
    if (hoy === AVISO_MARCAS) avisar(`Ya llevás ${hoy} marcas hoy.`);
  }
}

function guardarNota() {
  const m = actual && marcas.get(actual);
  const nota = $('m-nota').value.trim();
  if (m && nota !== (m.nota || '')) registrar('marca', { clave: actual, cambios: { nota } });
}

function cancelarFrase() {
  if (!inicio) return;
  inicio = null;
  $('aviso-frase').hidden = true;
  pintar();
}

/* ---------- Análisis ---------- */
const POS = [
  { n: 'sustantivo', v: 'verbo', a: 'adjetivo', d: 'adverbio o partícula', l: 'artículo', g: 'partícula', c: 'conjunción', r: 'preposición', p: 'pronombre', m: 'numeral', i: 'interjección' },
  { 1: '1.ª persona', 2: '2.ª persona', 3: '3.ª persona' },
  { s: 'singular', p: 'plural', d: 'dual' },
  { p: 'presente', i: 'imperfecto', r: 'perfecto', l: 'pluscuamperfecto', t: 'futuro perfecto', f: 'futuro', a: 'aoristo' },
  { i: 'indicativo', s: 'subjuntivo', o: 'optativo', n: 'infinitivo', m: 'imperativo', p: 'participio' },
  { a: 'activo', p: 'pasivo', m: 'medio', e: 'medio-pasivo' },
  { m: 'masculino', f: 'femenino', n: 'neutro' },
  { n: 'nominativo', g: 'genitivo', d: 'dativo', a: 'acusativo', v: 'vocativo' },
  { c: 'comparativo', s: 'superlativo' },
];
function morfologia(tag) {
  const [clase, persona, numero, tiempo, modo, voz, genero, caso, grado] = POS.map((m, i) => m[tag[i]]);
  const j = (...x) => x.filter(Boolean).join(' ');
  return [clase, j(modo, tiempo, voz), j(persona, !caso && numero), j(caso, genero, caso && numero), grado].filter(Boolean).join(', ');
}

function verAnalisis() {
  registrar('analisis', { clave: actual });
  const [forma, lema, tag, lectura] = palabras.get(actual).dato;
  const caja = $('m-analisis');
  const p = (txt, clase) => { const e = document.createElement('p'); e.textContent = txt; e.className = clase || ''; caja.append(e); return e; };
  caja.textContent = '';
  if (!lema && !tag) p('Esta palabra no tiene análisis en los datos.');
  else {
    if (lema) p(lema, 'lema').lang = 'grc';
    p(morfologia(tag || '') || 'Sin morfología en los datos.');
    if (lectura) p(`Dudoso: el análisis se hizo sobre «${lectura}», no sobre «${forma}».`, 'duda');
    if (lema) {
      const a = document.createElement('a');
      a.href = 'https://logeion.uchicago.edu/' + encodeURIComponent(lema);
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Buscar en Logeion ↗';
      caja.append(a);
    }
  }
  caja.hidden = false;
  pintarMenu();
  mostrarSeleccion();
}

/* ---------- Eventos de la página ---------- */
$('texto').addEventListener('click', e => {
  const id = e.target.closest('.w')?.dataset.id;
  if (!id) return inicio ? undefined : cerrarMenu();
  if (inicio) {
    const [a, b] = [inicio, id].sort((x, y) => orden.indexOf(x) - orden.indexOf(y));
    cancelarFrase();
    abrirMenu(a === b ? a : `${a}..${b}`);
  } else if (id === actual) cerrarMenu();
  else abrirMenu(id);
});
$('menu').addEventListener('click', e => {
  const b = e.target.closest('[data-campo]');
  if (b) marcar(b.dataset.campo, b.dataset.campo.includes('.'));
});
$('m-cerrar').onclick = cerrarMenu;
$('m-ver').onclick = verAnalisis;
$('m-nota').onchange = guardarNota;
$('m-frase').onclick = () => { const desde = actual; cerrarMenu(); inicio = desde; $('aviso-frase').hidden = false; pintar(); };
$('cancelar-frase').onclick = cancelarFrase;
$('m-borrar').onclick = () => {
  registrar('borrado', { clave: actual });
  $('m-nota').value = '';
  cerrarMenu();
};
$('leido').onclick = () => { registrar('lectura', { cap: cap.n }); pintarLectura(); };
$('ant').onclick = () => mover(-1);
$('sig').onclick = $('sig2').onclick = () => mover(1);
$('abrir-indice').onclick = () => alternarIndice($('indice').hidden);
addEventListener('hashchange', mostrarSegunHash);
addEventListener('keydown', e => { if (e.key === 'Escape') { cerrarMenu(); cancelarFrase(); alternarIndice(false); } });
addEventListener('pagehide', guardarNota);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { guardarNota(); if (pendientes().length) sincronizar(); return; }
  if (cap) pintarLectura();                           // pudo cambiar el día
  pintarGuardado();
  sincronizar();
});
addEventListener('online', sincronizar);
addEventListener('offline', () => { problema = 'sin conexión'; pintarGuardado(); });
$('resumen').onclick = () => { cerrarMenu(); alternarIndice(false); $('guardado').scrollIntoView({ behavior: 'smooth' }); };
$('g-form').onsubmit = e => {
  e.preventDefault();
  if (!guardar('hdt1:clave', $('g-clave').value.trim())) return;
  $('g-clave').value = '';
  problema = '';
  pintarGuardado();
  sincronizar();
};
$('descargar').onclick = () => {
  const local = t => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([nucleo.markdown(caps, marcas, lecturas, local)], { type: 'text/markdown' }));
  a.download = 'Heródoto I - marcado.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
addEventListener('storage', e => {                    // otra pestaña guardó algo
  if (!cap || !e.key?.startsWith(PRE)) return;
  recalcular(); pintar(); pintarLectura(); pintarGuardado();
  if (actual) pintarMenu();
});

recalcular();
pintarGuardado();
sincronizar();
fetch('datos/libro1.json').then(r => { if (!r.ok) throw r.status; return r.json(); }).then(d => { caps = d.caps; mostrarSegunHash(); })
  .catch(() => { $('error').textContent = 'No se pudo cargar el texto. Revisá la conexión y recargá la página.'; $('error').hidden = false; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
