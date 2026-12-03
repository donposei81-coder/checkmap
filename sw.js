/* CheckMap — service worker : appli hors ligne et cache des tuiles */
const SHELL = 'checkmap-shell-v12', TILES = 'checkmap-tiles-v3', MAX_TILES = 800;
const PRECACHE = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './lib/leaflet/leaflet.css', './lib/leaflet/leaflet.js', './lib/leaflet/MarkerCluster.css', './lib/leaflet/leaflet.markercluster.js',
  './lib/maplibre/maplibre-gl.css', './lib/maplibre/maplibre-gl.js', './lib/maplibre/leaflet-maplibre-gl.js',
  './lib/fonts/overpass-latin-400-normal.woff2', './lib/fonts/overpass-latin-600-normal.woff2', './lib/fonts/overpass-latin-800-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.allSettled(PRECACHE.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, TILES].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim(){
  const c = await caches.open(TILES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}
// Le ménage du cache est regroupé (une fois toutes les 30 s au plus) au lieu d'être fait à chaque tuile
let trimT = null;
function trimSoon(){ if (!trimT) trimT = setTimeout(() => { trimT = null; trim(); }, 30000); }
// Une tuile en cache depuis moins de 7 jours est servie telle quelle : pas de nouveau téléchargement,
// moins de réseau mobile et de batterie. Au-delà, elle est rafraîchie en arrière-plan.
const FRESH_MS = 7 * 24 * 3600 * 1000;
const isFresh = r => { const t = +r.headers.get('x-cm-ts'); return t > 0 && Date.now() - t < FRESH_MS; };
// Date de mise en cache notée sur la copie (impossible sur une réponse opaque, rafraîchie comme avant)
function stamp(r){
  if (r.type === 'opaque') return r;
  const h = new Headers(r.headers); h.set('x-cm-ts', String(Date.now()));
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // API : toujours le réseau
  if (/overpass|photon\.komoot|georisques|cerema|api\.gouv/.test(url.host) || (url.host === 'data.geopf.fr' && !url.pathname.startsWith('/wmts')) || /\/(freq|lieux|air)\//.test(url.pathname)) return;
  // Tuiles, polices et style de carte : cache d'abord, mise à jour en arrière-plan
  if (url.host === 'tiles.openfreemap.org' || url.host === 'data.geopf.fr') {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req);
      if (hit && isFresh(hit)) return hit;
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { c.put(req, stamp(r.clone())); trimSoon(); } return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // Page : réseau d'abord, toujours revalidée pour recevoir les mises à jour ; cache si hors ligne
  if (req.mode === 'navigate') {
    const key = /\/(index\.html)?$/.test(url.pathname) ? './index.html' : req.url;
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(key, copy)); } return r; })
      .catch(() => caches.match(key)));
    return;
  }
  // Bibliothèques, polices, icônes : cache d'abord
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok && url.origin === location.origin) {
      const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy));
    }
    return r;
  })));
});
