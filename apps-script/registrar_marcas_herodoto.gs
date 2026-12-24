/* Lectura personal de Heródoto I: guarda las marcas en una planilla y rehace el .md y marcas.json en Drive.
   Archivo generado por herramientas/construir_datos.py a partir de servidor.js y nucleo.js.

   Antes de usarlo:
   1. Configuración del proyecto > Propiedades de la secuencia de comandos: agregar CLAVE (12 caracteres o más).
      La clave no va nunca en este código.
   2. Ejecutar configurar() una vez y dar los permisos.
   3. Implementar como aplicación web: ejecutar como yo, acceso para cualquier persona. */

const TEXTO_URL = 'https://santiagosorter-88.github.io/herodoto-lectura/datos/libro1.json';
const CARPETA = 'Lectura personal - Heródoto I';
const ZONA = 'America/Argentina/Buenos_Aires';
const COL_HISTORIAL = ['id', 'fecha', 'dispositivo', 'tipo', 'referencia', 'detalle'];
const COL_MARCAS = ['id', 'fecha', 'obra', 'referencia', 'seleccion', 'posicion', 'oracion', 'comprension', 'categorias', 'pedidos', 'nota', 'lema', 'estado'];

function configurar() {
  const p = PropertiesService.getScriptProperties();
  const libro = abrirLibro_();
  if ((p.getProperty('CLAVE') || '').length < 12) throw new Error('Falta la propiedad CLAVE, o tiene menos de 12 caracteres.');
  rehacer_(libro);
  console.log('Listo. Planilla: ' + libro.getUrl());
}

function doGet() { return ContentService.createTextOutput('El script está publicado.'); }

function doPost(e) {
  let r;
  try { r = recibir_(JSON.parse(e.postData.contents)); } catch (err) { console.error(err); r = { ok: false, error: 'interno' }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function recibir_(d) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE') || '';
  if (clave.length < 12 || d.clave !== clave) { Utilities.sleep(1000); return { ok: false, error: 'clave' }; }
  if (d.pedir === 'fichas') return { ok: true, fichas: leerFichas_() };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const libro = abrirLibro_(), hoja = libro.getSheetByName('Historial');
    const previos = leerHistorial_(hoja), ids = new Set(previos.map(e => e.id));
    const validos = (d.eventos || []).filter(valido_);
    const nuevos = validos.filter(e => !ids.has(e.id) && ids.add(e.id));     // reenviar no duplica
    if (nuevos.length) {
      agregar_(hoja, nuevos.map(e =>
        [e.id, e.t, e.disp, e.tipo, e.tipo === 'lectura' ? '1.' + e.cap : e.clave, e.cambios ? JSON.stringify(e.cambios) : '']));
      SpreadsheetApp.flush();
    }
    // Lo recibido ya está a salvo: si falla lo que sigue, se rehace en el próximo envío
    const todos = previos.concat(nuevos), props = PropertiesService.getScriptProperties();
    let aviso = '';
    if (nuevos.length || props.getProperty('REHACER')) {
      props.setProperty('REHACER', '1');
      try { rehacer_(libro, todos); props.deleteProperty('REHACER'); } catch (err) {
        console.error(err);
        aviso = 'los cambios están en el historial, pero no se pudieron actualizar las marcas ni los archivos de Drive';
      }
    }
    const desde = d.cursor > previos.length || !(d.cursor > 0) ? 0 : d.cursor;
    const enviados = new Set(validos.map(e => e.id));
    return { ok: true, recibidos: [...enviados], eventos: todos.slice(desde).filter(e => !enviados.has(e.id)), cursor: todos.length, aviso };
  } finally { lock.releaseLock(); }
}

function valido_(e) {
  const palabra = '1\\.\\d{1,3}\\.\\d{1,2}-\\d{3}';
  if (!e || !/^[0-9a-f]{24}$/.test(e.id) || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(e.t) || !/^[0-9a-f]{6}$/.test(e.disp)) return false;
  if (e.tipo === 'lectura') return Number.isInteger(e.cap) && e.cap > 0 && e.cap < 217;
  if (e.tipo === 'ficha') return /^[a-z0-9-]{1,40}\/\d{1,3}$/.test(e.clave) && Boolean(e.cambios) && typeof e.cambios === 'object' && JSON.stringify(e.cambios).length < 20000;
  if (!new RegExp(`^${palabra}(\\.\\.${palabra})?$`).test(e.clave)) return false;
  if (e.tipo === 'marca') return Boolean(e.cambios) && typeof e.cambios === 'object' && JSON.stringify(e.cambios).length < 20000;
  return e.tipo === 'borrado' || e.tipo === 'analisis';
}

function abrirLibro_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty('PLANILLA');
  if (id) return SpreadsheetApp.openById(id);
  const libro = SpreadsheetApp.create('Heródoto I - marcas');
  const poner = (hoja, cols) => { hoja.getRange(1, 1, hoja.getMaxRows(), cols.length).setNumberFormat('@'); hoja.getRange(1, 1, 1, cols.length).setValues([cols]); hoja.setFrozenRows(1); };
  poner(libro.getSheets()[0].setName('Marcas'), COL_MARCAS);
  const h = libro.insertSheet('Historial');
  poner(h, COL_HISTORIAL);
  h.protect().setDescription('Lo escribe la página; no editar').setWarningOnly(true);
  DriveApp.getFileById(libro.getId()).moveTo(carpeta_());
  p.setProperty('PLANILLA', libro.getId());
  return libro;
}

function carpeta_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty('CARPETA');
  if (id) { const c = DriveApp.getFolderById(id); if (!c.isTrashed()) return c; }
  const c = DriveApp.createFolder(CARPETA);
  p.setProperty('CARPETA', c.getId());
  return c;
}

/* Las fichas de ejercicios son archivos .json de la subcarpeta Fichas: no están en la página pública */
function leerFichas_() {
  const out = [], carpetas = carpeta_().getFoldersByName('Fichas');
  while (carpetas.hasNext()) {
    const archivos = carpetas.next().getFiles();
    while (archivos.hasNext()) {
      const a = archivos.next();
      if (/\.json$/.test(a.getName())) try { out.push(JSON.parse(a.getBlob().getDataAsString('UTF-8'))); } catch (err) { console.error(a.getName(), err); }
    }
  }
  return out;
}

function leerHistorial_(hoja) {
  const n = hoja.getLastRow() - 1;
  if (n < 1) return [];
  return hoja.getRange(2, 1, n, COL_HISTORIAL.length).getValues().filter(f => f[0]).map(([id, t, disp, tipo, ref, detalle]) => {
    const e = { id, t, disp, tipo };
    if (tipo === 'lectura') e.cap = Number(String(ref).split('.')[1]); else e.clave = ref;
    if (detalle) e.cambios = JSON.parse(detalle);
    return e;
  });
}

function agregar_(hoja, filas) {
  const ult = hoja.getLastRow(), faltan = ult + filas.length - hoja.getMaxRows();
  if (faltan > 0) hoja.insertRowsAfter(hoja.getMaxRows(), faltan + 200);
  hoja.getRange(ult + 1, 1, filas.length, filas[0].length).setNumberFormat('@').setValues(filas);
}

const dia_ = t => Utilities.formatDate(new Date(t), ZONA, 'yyyy-MM-dd');

/* Actualiza la hoja Marcas (sin tocar «estado» ni columnas que se agreguen a la derecha) y los dos archivos */
function rehacer_(libro, eventos) {
  const todos = eventos || leerHistorial_(libro.getSheetByName('Historial'));
  const { marcas, lecturas } = nucleo.plegar(todos);
  const caps = JSON.parse(UrlFetchApp.fetch(TEXTO_URL).getContentText()).caps;
  const items = new Map(), filas = new Map(), json = [];
  for (const [id, m] of marcas) {
    const n = nucleo.capitulo(id), cap = caps.find(c => c.n === n);
    if (cap && !items.has(n)) items.set(n, nucleo.items(cap));
    const d = cap && nucleo.datos(items.get(n), id);
    if (!d) throw new Error('No está en el texto: ' + id);
    filas.set(id, [id, m.fecha, 'Heródoto, Historias', d.referencia, d.seleccion, d.posicion, d.oracion, COMPRENSION[m.comprension],
      nucleo.categorias(m).join(', '), nucleo.pedidos(m).map(p => PEDIDOS[p]).join(', '), m.nota || '', d.lema]);
    json.push({ id, fecha: m.fecha, obra: 'Heródoto, Historias', ...d, comprension: m.comprension, categorias: nucleo.categorias(m),
      pedidos: nucleo.pedidos(m), nota: m.nota || '', leido: lecturas.get(n) || null });
  }

  const hoja = libro.getSheetByName('Marcas'), ancho = COL_MARCAS.length, n = hoja.getLastRow() - 1;
  const texto = v => /^[=+\-']/.test(v) ? "'" + v : v;                       // que una nota no se tome por fórmula
  const estados = new Map(), borrar = [];
  (n > 0 ? hoja.getRange(2, 1, n, ancho).getValues() : []).forEach((f, i) => {
    const nueva = filas.get(f[0]);
    if (!nueva || estados.has(f[0])) { borrar.push(i + 2); return; }
    const estado = f[1] === nueva[1] && f[ancho - 1] ? f[ancho - 1] : 'pendiente';   // borrada y vuelta a marcar: pendiente
    estados.set(f[0], estado);
    if (nueva.concat(estado).some((v, j) => v !== f[j])) hoja.getRange(i + 2, 1, 1, ancho).setValues([nueva.concat(estado).map(texto)]);
  });
  borrar.reverse().forEach(i => hoja.deleteRow(i));
  const agregar = [...filas].filter(([id]) => !estados.has(id)).map(([id, f]) => { estados.set(id, 'pendiente'); return f.concat('pendiente').map(texto); });
  if (agregar.length) agregar_(hoja, agregar);

  json.forEach(m => { m.estado = estados.get(m.id); });
  const categorias = Object.fromEntries(Object.entries(CATEGORIAS).map(([c, x]) => [c, x.join(': ')]));
  escribir_('MD', 'Heródoto I - marcado.md', nucleo.markdown(caps, marcas, lecturas, dia_));
  escribir_('JSON', 'marcas.json', JSON.stringify({ actualizado: new Date().toISOString(), categorias, marcas: json, lecturas: Object.fromEntries(lecturas), ejercicios: Object.fromEntries(nucleo.fichas(todos)) }, null, 1));
}

function escribir_(prop, nombre, contenido) {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty(prop);
  if (id) { const f = DriveApp.getFileById(id); if (!f.isTrashed()) { f.setContent(contenido); return; } }
  p.setProperty(prop, carpeta_().createFile(nombre, contenido, 'text/plain').getId());
}

/* Lógica común a la página y al Apps Script (herramientas/construir_datos.py la copia en el .gs).
   Eventos: marca {clave, cambios} · borrado {clave} · analisis {clave} · lectura {cap} · ficha {clave, cambios}
   cambios: comprension | cat.X | ped.X | nota
   clave = 1.8.1-007, o 1.8.1-007..1.8.1-012 si es una frase; infinitivos/3 si es un ejercicio de una ficha.
   cambios de ficha: resp | bien | explica | coincide */
const COMPRENSION = { 'no-entiendo': 'No la entiendo', contexto: 'Solo por contexto', practicar: 'Practicar más' };
const CATEGORIAS = {
  M: ['Memoria', 'es irregular o no se deduce: hay que saberla'],
  U: ['Ubicar', 'la entiendo, pero no sé dónde va en el sistema'],
  C: ['Conjugar / formar', 'la reconozco, pero no sabría producirla'],
  P: ['Por qué', 'no entiendo por qué se usa esta forma y no otra'],
  V: ['Variante', 'conozco otra forma de lo mismo y no sé a qué se debe la diferencia'],
  X: ['Confusión', 'la tomé por otra parecida'],
  S: ['Sintaxis', 'sé cada palabra, pero no cómo se unen'],
  L: ['Léxico', 'no conozco la palabra, o el sentido que conozco no encaja'],
  T: ['Tardé', 'la saqué bien, pero lento'],
  '?': ['No sé qué', 'algo me frena y no identifico qué'],
};
const PEDIDOS = { sinonimos: 'Sinónimos', asociadas: 'Palabras asociadas' };

const nucleo = {
  ordenar: evs => evs.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0),

  /* Estado vigente: cada campo se combina por separado, así dos dispositivos no se pisan */
  plegar(evs) {
    const marcas = new Map(), lecturas = new Map();
    for (const e of nucleo.ordenar(evs)) {
      if (e.tipo === 'marca') marcas.set(e.clave, { fecha: e.t, ...marcas.get(e.clave), ...e.cambios });
      else if (e.tipo === 'borrado') marcas.delete(e.clave);
      else if (e.tipo === 'lectura') lecturas.set(e.cap, e.t);
    }
    for (const [k, m] of marcas) if (!m.comprension) marcas.delete(k);
    return { marcas, lecturas };
  },
  /* Último intento de cada ejercicio, con la cantidad de intentos. Está sabido si lo respondió bien y supo explicarlo */
  fichas(evs) {
    const out = new Map();
    for (const e of nucleo.ordenar(evs)) if (e.tipo === 'ficha') {
      const x = out.get(e.clave) || { intentos: 0 };
      out.set(e.clave, { ...x, ...e.cambios, fecha: e.t, intentos: x.intentos + ('resp' in e.cambios ? 1 : 0) });
    }
    return out;
  },
  sabido: x => Boolean(x && x.bien && x.coincide),
  categorias: m => Object.keys(CATEGORIAS).filter(c => m['cat.' + c]),
  pedidos: m => Object.keys(PEDIDOS).filter(p => m['ped.' + p]),

  /* Capítulo como lista: {id, d: [forma, lema, morfología]} para palabras y {s} para lo demás */
  items(cap) {
    const out = [];
    for (const s of cap.s) {
      if (out.length) out.push({ s: ' ' });
      let n = 0;
      for (const t of s.t) out.push(typeof t === 'string' ? { s: t } : { id: `1.${cap.n}.${s.n}-${String(++n).padStart(3, '0')}`, d: t });
    }
    return out;
  },
  extremos: clave => { const e = clave.split('..'); return [e[0], e[e.length - 1]]; },
  capitulo: clave => Number(clave.split('.')[1]),
  unir: its => its.map(i => i.id ? i.d[0] : i.s).join('').replace(/\s+/g, ' ').trim(),

  /* Selección, oración (corta en punto y en signo de pregunta, no en punto alto), lema y referencia */
  datos(items, clave) {
    const [a, b] = nucleo.extremos(clave).map(x => items.findIndex(i => i.id === x));
    if (a < 0 || b < a) return null;
    let i = a, j = b, antes = '', despues = '';
    while (--i >= 0) { const m = !items[i].id && /^[^]*[.;][”\])]*([^.;]*)$/.exec(items[i].s); if (m) { antes = m[1]; break; } }
    while (++j < items.length) { const m = !items[j].id && /^[^.;]*[.;][”\])]*/.exec(items[j].s); if (m) { despues = m[0]; break; } }
    const [r1, n1] = items[a].id.split('-'), [r2, n2] = items[b].id.split('-');
    return {
      referencia: r1 === r2 ? r1 : `${r1} a ${r2}`,
      posicion: a === b ? `palabra ${+n1}` : r1 === r2 ? `palabras ${+n1} a ${+n2}` : `palabra ${+n1} de ${r1} a palabra ${+n2} de ${r2}`,
      seleccion: nucleo.unir(items.slice(a, b + 1)),
      oracion: nucleo.unir([{ s: antes }, ...items.slice(i + 1, j), { s: despues }]),
      lema: a === b ? items[a].d[1] || '' : '',
      morfologia: a === b ? items[a].d[2] || '' : '',
    };
  },

  /* .md con los capítulos leídos o marcados. dia: función que pasa una fecha ISO a aaaa-mm-dd */
  markdown(caps, marcas, lecturas, dia) {
    const limpio = s => s.replace(/\s+/g, ' ').replace(/\[\[|\]\]/g, m => m[0]).trim();
    const caja = (m, partes) => ' [[' + [...partes[0], m.comprension, nucleo.categorias(m).join(', '), ...partes[1], dia(m.fecha),
      nucleo.pedidos(m).map(p => PEDIDOS[p].toLowerCase()).join(', '), m.nota && 'nota: ' + limpio(m.nota)].filter(Boolean).join(' | ') + ']]';
    const alFinal = new Map();
    for (const [k, m] of marcas) {
      const fin = nucleo.extremos(k)[1];
      if (!alFinal.has(fin)) alFinal.set(fin, []);
      alFinal.get(fin).push([k, m]);
    }
    const conMarca = new Set([...marcas.keys()].map(nucleo.capitulo));
    let out = '# Heródoto, Historias, libro 1: texto marcado\n\nIncluye los capítulos leídos o con marcas. Cada marca va entre dobles corchetes, después de la palabra o de la última palabra de la frase.\n\n'
      + 'Categorías: ' + Object.entries(CATEGORIAS).map(([c, x]) => `${c} = ${x[0]}`).join(', ') + '.\n\n'
      + 'Texto: ed. Godley, Perseus Digital Library, CC BY-SA 4.0. Lemas: Ancient Greek Dependency Treebank 2.1, CC BY-SA 3.0 US.\n';
    for (const cap of caps) {
      if (!conMarca.has(cap.n) && !lecturas.has(cap.n)) continue;
      out += `\n## 1.${cap.n}${lecturas.has(cap.n) ? ` (leído: ${dia(lecturas.get(cap.n))})` : ''}\n`;
      const items = nucleo.items(cap);
      let sec = '';
      for (const it of items) {
        if (!it.id) { out += it.s.replace(/\n/g, '  \n'); continue; }
        const r = it.id.split('-')[0];
        if (r !== sec) { out = out.trimEnd() + `\n\n**${r}** `; sec = r; }
        out += it.d[0];
        for (const [k, m] of (alFinal.get(it.id) || []).sort((x, y) => x[0].length - y[0].length)) {
          const d = nucleo.datos(items, k);
          if (d) out += caja(m, k === it.id ? [[], [d.lema && 'lema: ' + d.lema]] : [[`frase: «${d.seleccion}»`], []]);
        }
      }
      out = out.trimEnd() + '\n';
    }
    return out;
  },
};
