"""Recopie le catalogue des stations (outils/catalogue.json) dans index.html et station.html.
À lancer après avoir ajouté une station et après le passage du robot des cartes :
seules les stations dont la carte existe (data/stations/<id>.json) sont listées sur le site.

    python outils/catalogue_html.py"""
import json, os, re

ICI = os.path.dirname(os.path.abspath(__file__)); RACINE = os.path.dirname(ICI)
CAT = json.load(open(os.path.join(ICI, "catalogue.json"), encoding="utf-8"))
try:
    FO = json.load(open(os.path.join(ICI, "forfaits.json"), encoding="utf-8"))   # liens officiels vérifiés pour acheter son forfait
except FileNotFoundError:
    FO = {}
ok = [c for c in CAT if os.path.exists(os.path.join(RACINE, "data", "stations", c["id"] + ".json"))]
manque = [c["id"] for c in CAT if c not in ok]

def centre(c):
    if "centre" in c: return [round(c["centre"][0], 3), round(c["centre"][1], 3)]
    s, w, n, e = c["bbox"]; return [round((s + n) / 2, 3), round((w + e) / 2, 3)]

def js(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

# accueil : [id, nom affiché, région, [lat, lon], alias]
S = [[c["id"], "Saint-François · Valmorel" if c["id"] == "sfl" else c["nom"], c["reg"], centre(c), c.get("alias", [])] for c in ok]
# page station
STS = [{"id": c["id"], "nom": c["nom"], "court": c["court"], "reg": c["reg"], "grp": c["grp"], "dep": c["dep"], "al": c.get("alias", []), **({"fo": FO[c["id"]]} if c["id"] in FO else {})} for c in ok]

for fichier, nom, val in (("index.html", "S", S), ("station.html", "STS", STS)):
    p = os.path.join(RACINE, fichier); h = open(p, encoding="utf-8").read()
    motif = re.compile(r"const " + nom + r"=/\*catalogue\*/.*?;/\*fin\*/", re.S)
    assert len(motif.findall(h)) == 1, (fichier, "repère /*catalogue*/ introuvable")
    h = motif.sub(lambda m: "const " + nom + "=/*catalogue*/" + js(val) + ";/*fin*/", h)
    open(p, "w", encoding="utf-8").write(h)
print(len(ok), "stations listées sur le site", ("· sans carte : " + ", ".join(manque)) if manque else "")
