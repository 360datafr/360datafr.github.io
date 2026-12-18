"""Télécharge depuis OpenStreetMap les pistes, remontées et repères de chaque station
et écrit data/stations/<id>.json (carte Station de 360 data). © contributeurs OpenStreetMap, ODbL."""
import json, os, time, urllib.request, math

STATIONS = {
    "sfl":     {"nom": "Saint-François-Longchamp · Valmorel", "bbox": [45.39, 6.33, 45.50, 6.47], "dep": "73",
                "ouverture": [["Saint-François", "https://stfrancois.labellemontagne.com/fr/ouverture-des-pistes/"], ["Valmorel", "https://www.valmorel.com/"]],
                "secours": [["Saint-François-Longchamp", "+33479591038", "04 79 59 10 38"], ["Valmorel", "+33479098026", "04 79 09 80 26"]]},
    "flumet":  {"nom": "Flumet", "bbox": [45.775, 6.48, 45.83, 6.56], "dep": "73", "ouverture": [["Flumet", "https://flumet.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["Val d'Arly · Espace Diamant", "+33479316195", "04 79 31 61 95"]]},
    "praz":    {"nom": "Praz-sur-Arly", "bbox": [45.80, 6.53, 45.845, 6.60], "dep": "74", "ouverture": [["Praz-sur-Arly", "https://prazsurarly.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["Val d'Arly · Espace Diamant", "+33479316195", "04 79 31 61 95"]]},
    "ndb":     {"nom": "Notre-Dame-de-Bellecombe", "bbox": [45.765, 6.50, 45.81, 6.61], "dep": "73", "ouverture": [["Notre-Dame-de-Bellecombe", "https://notredamebellecombe.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["Val d'Arly · Espace Diamant", "+33479316195", "04 79 31 61 95"]]},
    "manigod": {"nom": "Manigod", "bbox": [45.84, 6.39, 45.885, 6.46], "dep": "74", "ouverture": [["Manigod", "https://manigod.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["Manigod", "+33450326784", "04 50 32 67 84"], ["La Clusaz (domaine relié)", "+33450326515", "04 50 32 65 15"]]},
    "risoul":  {"nom": "Risoul 1850", "bbox": [44.595, 6.59, 44.665, 6.69], "dep": "05", "ouverture": [["Risoul", "https://risoul.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["Risoul", "+33492462957", "04 92 46 29 57"]]},
    "bresse":  {"nom": "La Bresse-Hohneck", "bbox": [48.015, 6.94, 48.06, 7.02], "dep": "88", "ouverture": [["La Bresse", "https://labresse.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["La Bresse-Hohneck", "+33329256558", "03 29 25 65 58"]]},
    "schlucht": {"nom": "La Schlucht", "bbox": [48.048, 7.0, 48.075, 7.04], "dep": "88", "ouverture": [["La Schlucht", "https://laschlucht.labellemontagne.com/fr/ouverture-des-pistes/"]], "secours": [["La Schlucht", "+33329256474", "03 29 25 64 74"]]},
}
UA = {"User-Agent": "360data.fr carte des stations (contact via github.com/360datafr)"}

def osm(b):
    s, w, n, e = b
    u = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={w},{s},{e},{n}"
    with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90) as r:
        return json.loads(r.read())["elements"]

def tiles(b, step=0.03):
    s, w, n, e = b; out = []
    ny, nx = max(1, math.ceil((n - s) / step)), max(1, math.ceil((e - w) / step))
    for i in range(ny):
        for j in range(nx):
            out.append([s + (n - s) * i / ny, w + (e - w) * j / nx, s + (n - s) * (i + 1) / ny, w + (e - w) * (j + 1) / nx])
    return out

def poi_kind(t):
    a = t.get("amenity"); 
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

os.makedirs("data/stations", exist_ok=True)
rapport = {}
for sid, cfg in STATIONS.items():
    nodes, ways = {}, {}
    try:
        for t in tiles(cfg["bbox"]):
            for el in osm(t):
                if el["type"] == "node": nodes[el["id"]] = el
                elif el["type"] == "way": ways[el["id"]] = el
            time.sleep(1.5)
    except Exception as ex:
        rapport[sid] = f"erreur OSM : {ex}"; continue
    P, L, POI = [], [], []
    rd = lambda v: round(v, 5)
    for w in ways.values():
        tg = w.get("tags", {}); pts = [(rd(nodes[n]["lat"]), rd(nodes[n]["lon"])) for n in w.get("nodes", []) if n in nodes]
        if len(pts) < 2: continue
        if tg.get("piste:type") == "downhill":
            P.append([tg.get("name") or tg.get("piste:name") or "", tg.get("piste:difficulty", ""), 1 if tg.get("area") == "yes" else 0, pts])
        elif tg.get("aerialway") and tg["aerialway"] not in ("station", "pylon", "goods"):
            L.append([tg.get("name", ""), tg["aerialway"], pts])
    for el in list(nodes.values()) + list(ways.values()):
        tg = el.get("tags", {}); k = poi_kind(tg)
        if not k or (not tg.get("name") and k in "VCKRIE"): continue
        if el["type"] == "node": la, lo = el["lat"], el["lon"]
        else:
            ps = [nodes[n] for n in el.get("nodes", []) if n in nodes]
            if not ps: continue
            la, lo = sum(p["lat"] for p in ps) / len(ps), sum(p["lon"] for p in ps) / len(ps)
        POI.append([k, tg.get("name", ""), rd(la), rd(lo), tg.get("ele", "")])
    s, w, n, e = cfg["bbox"]
    json.dump({"id": sid, "nom": cfg["nom"], "bbox": cfg["bbox"], "centre": [(s + n) / 2, (w + e) / 2], "dep": cfg["dep"],
               "ouverture": cfg["ouverture"], "secours": cfg["secours"], "pistes": P, "remontees": L, "poi": POI,
               "source": "© contributeurs OpenStreetMap (ODbL)"},
              open(f"data/stations/{sid}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    rapport[sid] = {"pistes": len(P), "nommees": len({p[0] for p in P if p[0]}), "remontees": len(L), "reperes": len(POI)}
json.dump(rapport, open("data/stations/rapport.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(rapport, ensure_ascii=False, indent=1))
