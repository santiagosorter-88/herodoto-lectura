/* Guarda la página entera para usarla sin conexión. La versión la pone herramientas/construir_datos.py */
const VERSION = '71b54a0cda';
const CACHE = 'hdt1-' + VERSION;
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'nucleo.js', 'guardado.js', 'app.js', 'fichas.html', 'fichas.js', 'datos/libro1.json',
  'fuente/gentium-griego.woff2', 'fuente/gentium-griego-ext.woff2', 'fuente/gentium-latino.woff2', 'fuente/OFL.txt'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hdt1-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
