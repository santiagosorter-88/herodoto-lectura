'use strict';
/* Guardado y envío, comunes a la lectura (app.js) y a las fichas (fichas.js).
   Cada página define pintarGuardado() y alSincronizar().
   Todo lo que se hace queda como un evento con fecha que no se modifica ni se
   borra (ver nucleo.js); lo que se ve se calcula recorriéndolos. Cada evento va en su propia entrada de
   localStorage: ni dos pestañas ni dos dispositivos pueden pisarse. s: 1 = ya está en la planilla. */

const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby0bWvdvq16D0UOPhr2BngH8IsMJzXDO8CJBvEcgu4O7P2rOLdz5d4yhhwK_QdXgqwA/exec';                      // dirección del Apps Script (vacía = solo navegador)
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
    alSincronizar();                                  // cada página vuelve a dibujar lo suyo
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

/* Estado del guardado y formulario de la clave (iguales en las dos páginas) */
function pintarEstado() {
  const n = pendientes().length, conClave = Boolean(leer('hdt1:clave'));
  $('g-form').hidden = !SCRIPT_URL || conClave;
  $('g-estado').textContent = !SCRIPT_URL ? 'Todo se guarda solo en este navegador.'
    : (n ? `Guardado en este navegador; ${n === 1 ? 'falta enviar un cambio' : `falta enviar ${n} cambios`} a la planilla.` : conClave ? 'Todo está guardado en la planilla.' : 'Falta conectar con la planilla.')
      + (problema ? ` Aviso: ${problema}.` : '');
}

addEventListener('online', sincronizar);
addEventListener('offline', () => { problema = 'sin conexión'; pintarGuardado(); });
$('g-form').onsubmit = e => {
  e.preventDefault();
  if (!guardar('hdt1:clave', $('g-clave').value.trim())) return;
  $('g-clave').value = '';
  problema = '';
  pintarGuardado();
  sincronizar();
};
