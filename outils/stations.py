"""Télécharge depuis OpenStreetMap (API Overpass) les pistes, remontées et repères de chaque station
du catalogue (outils/catalogue.json) et écrit data/stations/<id>.json (carte Station de 360 data).
© contributeurs OpenStreetMap, ODbL.

Une station du catalogue a soit une emprise fixe (bbox), soit un centre approximatif et un rayon :
dans ce cas l'emprise est calculée à partir des pistes et remontées trouvées dans le rayon."""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

CAT = json.load(open(os.path.join(os.path.dirname(__file__), "catalogue.json"), encoding="utf-8"))
# deux serveurs publics, une requête à la fois sur chacun
SERVEURS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
UA = {"User-Agent": "360data.fr carte des stations (contact via github.com/360datafr)"}
MIN_PISTES = 4          # en dessous, on garde l'ancien fichier et on le signale dans le rapport
MARGE_KM = 0.6          # marge autour des pistes trouvées
BUDGET_S = float(os.environ.get("BUDGET_MIN", "55")) * 60   # au-delà, on s'arrête et on garde ce qui est fait
T0 = time.time()

def nom(s):
    """Nettoie un nom OSM : retire une balise collée par erreur (« Baby (ESseasonal:summer=no »)."""
    return re.sub(r"\s*\(?\S*\w+:\w+=\S*$", "", (s or "").strip())

def overpass(q, prefere=0):
    last = None
    for essai in range(2):
        for url in SERVEURS[prefere:] + SERVEURS[:prefere]:
            try:
                data = urllib.parse.urlencode({"data": q}).encode()
                with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=110) as r:
                    return json.loads(r.read())["elements"]
            except Exception as ex:
                last = ex; print("  Overpass", url.split("/")[2], str(ex)[:80], flush=True); time.sleep(10 * (essai + 1))
    raise last

def requete(zone):
    q = ['way["piste:type"="downhill"]', 'way["aerialway"]', 'node["emergency"="defibrillator"]',
         'node["amenity"~"^(doctors|clinic|pharmacy|restaurant|cafe|bar|fast_food|pub|ski_school|toilets)$"]',
         'way["amenity"~"^(doctors|clinic|pharmacy|restaurant|cafe|bar|fast_food|pub|ski_school|toilets)$"]',
         'node["tourism"="alpine_hut"]', 'way["tourism"="alpine_hut"]',
         'node["tourism"="information"]["information"="office"]', 'way["tourism"="information"]["information"="office"]',
         'node["place"~"^(village|hamlet|town)$"]', 'node["mountain_pass"="yes"]', 'node["natural"="peak"]["name"]']
    return "[out:json][timeout:100];(" + "".join(x + zone + ";" for x in q) + ");out geom qt;"

def poi_kind(t):
    a = t.get("amenity")
    if t.get("emergency") == "defibrillator": return "D"
    if a == "doctors" or a == "clinic": return "M"
    if a == "pharmacy": return "P"
    if a in ("restaurant", "cafe", "bar", "fast_food", "pub") or t.get("tourism") == "alpine_hut": return "R"
    if a == "ski_school": return "E"
    if a == "toilets": return "W"
    if t.get("tourism") == "information" and t.get("information") == "office": return "I"
    if t.get("place") in ("village", "hamlet", "town"): return "V"
    if t.get("mountain_pass") == "yes": return "C"
    if t.get("natural") == "peak" and t.get("name"): return "K"
    return None

def km(a, b):
    dy = (a[0] - b[0]) * 111.2; dx = (a[1] - b[1]) * 111.2 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)

rd = lambda v: round(v, 5)
seul = set(sys.argv[1:])          # python outils/stations.py chamonix lagrave : seulement ces stations
os.makedirs("data/stations", exist_ok=True)
try:
    rapport = json.load(open("data/stations/rapport.json", encoding="utf-8"))
except Exception:
    rapport = {}
def traiter(cfg, prefere):
    sid = cfg["id"]
    if time.time() - T0 > BUDGET_S:
        print(sid, "reporté au prochain passage (temps écoulé)", flush=True); return
    if "bbox" in cfg:
        s, w, n, e = cfg["bbox"]
    else:
        la, lo = cfg["centre"]; dl = cfg["rayon_km"] / 111.2; dg = dl / math.cos(math.radians(la))
        s, w, n, e = round(la - dl, 4), round(lo - dg, 4), round(la + dl, 4), round(lo + dg, 4)
    zone = f"({s},{w},{n},{e})"
    try:
        els = overpass(requete(zone), prefere)
    except Exception as ex:
        rapport[sid] = {"erreur": f"Overpass : {str(ex)[:120]}"}; print(sid, rapport[sid], flush=True); return
    P, L, POI = [], [], []
    for el in els:
        tg = el.get("tags", {})
        if el["type"] == "way":
            pts = [(rd(g["lat"]), rd(g["lon"])) for g in el.get("geometry", []) if g]
            if len(pts) >= 2:
                if tg.get("piste:type") == "downhill":
                    P.append([nom(tg.get("name") or tg.get("piste:name")), tg.get("piste:difficulty", ""), 1 if tg.get("area") == "yes" else 0, pts])
                    continue
                if tg.get("aerialway") and tg["aerialway"] not in ("station", "pylon", "goods", "zip_line"):
                    L.append([nom(tg.get("name")), tg["aerialway"], pts])
                    continue
        k = poi_kind(tg)
        if not k or (not tg.get("name") and k in "VCKRIE"): continue
        if el["type"] == "node": pla, plo = el["lat"], el["lon"]
        else:
            g = [x for x in el.get("geometry", []) if x]
            if not g: continue
            pla, plo = sum(x["lat"] for x in g) / len(g), sum(x["lon"] for x in g) / len(g)
        row = [k, nom(tg.get("name")), rd(pla), rd(plo), tg.get("ele", "")]
        oh = (tg.get("opening_hours") or "").strip()
        if oh and k in "MPREI": row.append(oh[:200])   # horaires publiés sur OSM : affichés seulement s'ils existent
        POI.append(row)
    if "bbox" in cfg:
        bbox = cfg["bbox"]; centre = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]
    else:
        c = cfg["centre"]; R = cfg["rayon_km"]
        pts = [p for x in P + L for p in x[-1] if km(p, c) <= R]
        if len(P) < MIN_PISTES or len(pts) < 10:
            rapport[sid] = {"erreur": f"trop peu de pistes dans le rayon ({len(P)} pistes, {len(L)} remontées)"}; print(sid, rapport[sid], flush=True); return
        dl = MARGE_KM / 111.2; dg = MARGE_KM / (111.2 * math.cos(math.radians(c[0])))
        bbox = [round(min(p[0] for p in pts) - dl, 4), round(min(p[1] for p in pts) - dg, 4),
                round(max(p[0] for p in pts) + dl, 4), round(max(p[1] for p in pts) + dg, 4)]
        centre = c
        POI = [x for x in POI if bbox[0] <= x[2] <= bbox[2] and bbox[1] <= x[3] <= bbox[3]]
    json.dump({"id": sid, "nom": cfg["nom"], "bbox": bbox, "centre": centre, "dep": cfg["dep"],
               "ouverture": cfg.get("ouverture", []), "secours": cfg.get("secours", []), "pistes": P, "remontees": L, "poi": POI,
               "source": "© contributeurs OpenStreetMap (ODbL)"},
              open(f"data/stations/{sid}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    noms = sorted({x[0] for x in L if x[0]})
    rapport[sid] = {"pistes": len(P), "nommees": len({p[0] for p in P if p[0]}), "remontees": len(L), "reperes": len(POI),
                    "bbox": bbox, "exemples": noms[:6]}
    print(sid, json.dumps(rapport[sid], ensure_ascii=False), flush=True)
    time.sleep(5)

# d'abord les stations qui n'ont pas encore de carte ; deux à la fois, une par serveur
todo = [c for c in sorted(CAT, key=lambda c: os.path.exists(f"data/stations/{c['id']}.json")) if not seul or c["id"] in seul]
with ThreadPoolExecutor(max_workers=2) as ex:
    def sur(ic):
        try: traiter(ic[1], ic[0] % 2)
        except Exception as e: rapport[ic[1]["id"]] = {"erreur": str(e)[:120]}; print(ic[1]["id"], "erreur", e, flush=True)
    list(ex.map(sur, enumerate(todo)))
rapport = {c["id"]: rapport[c["id"]] for c in CAT if c["id"] in rapport}
json.dump(rapport, open("data/stations/rapport.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
