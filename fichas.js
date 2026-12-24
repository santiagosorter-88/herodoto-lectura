'use strict';
/* Fichas de ejercicios. Acá está solo el mecanismo: el contenido llega de Drive, con la clave, y queda guardado
   en el navegador. Recorrido: situación, respuesta, explicación propia y recién después la gramática. */

let fichas = [], aviso = '', ficha, cola = [], it, elegida, clave;
const hechos = () => nucleo.fichas(evs);
const claveDe = (f, i) => `${f.id}/${i.n}`;
const crear = (tag, clase, txt) => { const e = document.createElement(tag); if (clase) e.className = clase; if (txt) escribir(e, txt); return e; };

/* **negrita**, *cursiva*, _subrayado_ y ____ (hueco); siempre como texto, nunca como HTML */
function escribir(el, txt) {
  el.textContent = '';
  for (const p of txt.split(/(\*\*.+?\*\*|\*.+?\*|____|_.+?_)/)) {
    const m = p === '____' ? ['span', 0] : p.startsWith('**') && p.length > 4 ? ['b', 2] : p.startsWith('*') && p.length > 2 ? ['i', 1] : p.startsWith('_') && p.length > 2 ? ['u', 1] : null;
    if (!m) { el.append(p); continue; }
    const e = document.createElement(m[0]);
    if (p === '____') { e.className = 'hueco'; e.setAttribute('aria-label', 'hueco'); } else escribir(e, p.slice(m[1], -m[1]));
    el.append(e);
  }
}

function pintarGuardado() { pintarEstado(); }
let pedidas = false;
function alSincronizar() { if (!ficha) pintarLista(); if (!pedidas) traer(); }

/* ---------- Contenido ---------- */
function usar(lista) { fichas = lista.sort((a, b) => a.orden - b.orden); }

async function traer() {
  const c = leer('hdt1:clave');
  if (!SCRIPT_URL || !c || pedidas) return;
  pedidas = true;
  try {
    const r = await fetch(SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ clave: c, pedir: 'fichas' }), signal: AbortSignal.timeout(60000) });
    const d = await r.json();
    if (!d.ok) throw new Error(d.error);
    if (!d.fichas) aviso = 'Falta actualizar el Apps Script para recibir las fichas.';
    else { aviso = ''; usar(d.fichas); guardar('hdt1:fichas', JSON.stringify(d.fichas)); }
  } catch { pedidas = false; aviso = fichas.length ? '' : 'No se pudieron traer las fichas. Revisá la conexión y recargá la página.'; }
  if (pedidas) pedidas = 'listo';
  if (!ficha) pintarLista();
}

/* ---------- Lista ---------- */
function pintarLista() {
  ficha = null;
  $('lista').hidden = false; $('ejercicio').hidden = $('a-lista').hidden = true; $('guardado').hidden = false;
  $('titulo').textContent = 'Fichas';
  $('lista').textContent = '';
  const h = hechos();
  for (const f of fichas) {
    const xs = f.items.map(i => h.get(claveDe(f, i))), vistos = xs.filter(Boolean).length, sab = xs.filter(nucleo.sabido).length;
    const b = crear('button', 'ficha');
    // El tema no se dice hasta haber empezado: darse cuenta es parte del ejercicio
    b.append(crear('strong', '', vistos ? f.titulo : `Ficha ${f.orden}`),
      crear('span', '', !vistos ? `${f.items.length} ejercicios` : sab === xs.length ? 'Todo sabido. Tocá para repetirla' : [xs.length - vistos && `${xs.length - vistos} sin hacer`, vistos - sab && `${vistos - sab} para repasar`].filter(Boolean).join(' · ')));
    b.onclick = () => empezar(f);
    $('lista').append(b);
  }
  const m = !leer('hdt1:clave') ? 'Las fichas se cargan con tu clave.' : aviso || (fichas.length ? '' : pedidas === 'listo' ? 'Todavía no hay fichas en Drive.' : 'Cargando las fichas…');
  if (m) $('lista').append(crear('p', 'vacia', m));
}

function empezar(f) {
  const h = hechos(), falta = f.items.filter(i => !nucleo.sabido(h.get(claveDe(f, i))));
  ficha = f; cola = falta.length ? falta : [...f.items]; cola.total = cola.length;
  $('lista').hidden = $('guardado').hidden = true; $('ejercicio').hidden = $('a-lista').hidden = false;
  siguiente();
}

/* ---------- Ejercicio ---------- */
function siguiente() {
  it = cola.shift();
  if (!it) { pintarLista(); scrollTo(0, 0); return; }
  clave = claveDe(ficha, it); elegida = null;
  $('titulo').textContent = `Ficha ${ficha.orden}`;
  $('avance').textContent = `${cola.total - cola.length} de ${cola.total}`;
  $('frases').textContent = '';
  for (const x of it.frases) {
    const p = crear('blockquote', 'frase', x.g);
    p.lang = 'grc';
    const r = crear('cite', '', x.ref); r.lang = 'es';
    p.append(r); $('frases').append(p);
  }
  $('ayuda').hidden = !it.ayuda; $('ayuda').open = false;
  escribir($('ayuda').querySelector('p'), it.ayuda || '');
  escribir($('pregunta'), it.pregunta);
  $('opciones').textContent = '';
  [...it.opciones, 'No me doy cuenta'].forEach((o, i) => {
    const b = crear('button', 'opcion', o), v = i < it.opciones.length ? i : -1;
    b.dataset.i = v; b.setAttribute('aria-pressed', 'false');
    b.onclick = () => elegir(v);
    $('opciones').append(b);
  });
  $('explica').value = ''; $('corregir').disabled = true;
  $('explicar').hidden = $('correccion').hidden = true;
  scrollTo(0, 0);
  $('pregunta').focus({ preventScroll: true });
}

function elegir(v) {
  elegida = v;
  for (const b of $('opciones').children) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === v));
  if (v < 0) return corregir('');
  $('explicar').hidden = false;
  $('explicar').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function corregir(texto) {
  const bien = elegida === it.correcta;
  registrar('ficha', { clave, cambios: { resp: elegida, bien, explica: texto, coincide: false } });
  for (const b of $('opciones').children) {
    const v = Number(b.dataset.i);
    b.disabled = true;
    if (v === it.correcta) b.classList.add('bien'); else if (v === elegida && v >= 0) b.classList.add('mal');
  }
  $('explicar').hidden = true; $('correccion').hidden = false;
  $('veredicto').textContent = bien ? 'Bien' : elegida < 0 ? 'Era esta' : 'No era esa';
  $('veredicto').className = bien ? 'bien' : 'mal';
  escribir($('solucion'), it.solucion);
  $('mia').hidden = !texto; $('mia').querySelector('p').textContent = texto;
  $('gramatica').textContent = '';
  for (const g of it.gramatica) {
    const q = crear('blockquote', 'regla');
    q.lang = 'en';
    q.append(crear('b', 'par', `§ ${g.par}, ${/[-–]/.test(g.pag) ? 'pp.' : 'p.'} ${g.pag}`));
    for (const t of g.texto) q.append(crear('p', '', t));
    $('gramatica').append(q);
  }
  $('gramatica').append(crear('p', 'fuente', ficha.fuente));
  $('nota-ficha').hidden = !it.nota; escribir($('nota-ficha'), it.nota || '');
  // Solo hay algo que comparar si acertó y escribió una explicación
  $('comparar').hidden = !(bien && texto); $('seguir').hidden = bien && Boolean(texto);
  $('seguir').textContent = cola.length ? 'Siguiente' : 'Terminar';
  $('veredicto').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

const comparar = si => { if (si) registrar('ficha', { clave, cambios: { coincide: true } }); siguiente(); };
$('explica').oninput = () => { $('corregir').disabled = !$('explica').value.trim(); };
$('corregir').onclick = () => corregir($('explica').value.trim());
$('no-se').onclick = () => corregir('');
$('coincide').onclick = () => comparar(true);
$('no-coincide').onclick = () => comparar(false);
$('seguir').onclick = siguiente;
$('a-lista').onclick = pintarLista;
document.addEventListener('visibilitychange', () => { if (!document.hidden || pendientes().length) sincronizar(); });

try { usar(JSON.parse(leer('hdt1:fichas')) || []); } catch { /* todavía no hay */ }
recalcular(); pintarGuardado(); pintarLista(); traer(); sincronizar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
