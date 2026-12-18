/* 360 data : fonctionne sans réseau sur les pistes.
   Pages et données : réseau d'abord, copie gardée sinon.
   Bibliothèques, polices, images : copie gardée d'abord.
   Fonds de carte IGN : copie gardée d'abord, jusqu'à MAXT tuiles. */
const V = "360data-v3";
const CORE = "core-" + V, TILES = "tuiles-v1", MAXT = 4000;
const SHELL = ["./", "index.html", "station.html", "carte.html", "comprendre.html", "chiffres.html", "sources.html", "mentions-legales.html", "confidentialite.html",
  "style.css", "hero.jpg", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png",
  "vendor/leaflet.js", "vendor/three.min.js", "vendor/OrbitControls.js",
  "fonts/overpass-latin-400-normal.woff2", "fonts/overpass-latin-600-normal.woff2", "fonts/overpass-latin-800-normal.woff2",
  "data/meteo.json", "data/horaires.json",
  "data/stations/sfl.json", "data/stations/flumet.json", "data/stations/ndb.json", "data/stations/praz.json",
  "data/stations/manigod.json", "data/stations/risoul.json", "data/stations/bresse.json", "data/stations/schlucht.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("core-") && k != CORE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const c = await caches.open(CORE);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode == "navigate") return (await c.match("station.html")) || Response.error();
    return Response.error();
  }
}
async function cacheFirst(req) {
  const c = await caches.open(CORE);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}
let tilePuts = 0, corsOK = true;
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req.url);
  if (hit) return hit;
  if (!corsOK) return fetch(req);
  let r;
  try { r = await fetch(req.url, { mode: "cors", credentials: "omit" }); }
  catch (e) { corsOK = false; return fetch(req); }   // pas de CORS : on laisse passer sans garder
  if (r.ok) { c.put(req.url, r.clone()); if (++tilePuts % 200 == 0) trim(c); }
  return r;
}
async function trim(c) {
  const ks = await c.keys();
  if (ks.length > MAXT) for (const k of ks.slice(0, ks.length - MAXT)) await c.delete(k);
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method != "GET") return;
  const u = new URL(req.url);
  if (u.hostname == "data.geopf.fr" && u.searchParams.get("REQUEST") == "GetTile") { e.respondWith(tile(req)); return; }
  if (u.origin != location.origin) return;
  // bibliothèques, polices et icônes ne changent pas : copie gardée d'abord ; tout le reste : réseau d'abord
  if (/\/(vendor|fonts|icons)\//.test(u.pathname)) { e.respondWith(cacheFirst(req)); return; }
  e.respondWith(networkFirst(req));
});

/* Préchargement d'une station pour le hors réseau : la page envoie la liste des tuiles. */
self.addEventListener("message", e => {
  const m = e.data || {};
  if (m.type != "prefetch") return;
  const port = e.ports && e.ports[0];
  e.waitUntil((async () => {
    const c = await caches.open(TILES);
    let done = 0, ok = 0;
    const list = m.urls || [];
    const work = async () => {
      while (list.length) {
        const url = list.shift();
        try {
          if (!(await c.match(url))) { const r = await fetch(url, { mode: "cors", credentials: "omit" }); if (r.ok) { await c.put(url, r); ok++ } }
          else ok++;
        } catch (err) {}
        done++;
        if (port && done % 20 == 0) port.postMessage({ done, ok });
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    if (port) port.postMessage({ done, ok, fin: true });
  })());
});
