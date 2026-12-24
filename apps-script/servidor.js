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
