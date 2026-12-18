"""Horaires habituels des remontées mécaniques, relevés une fois par semaine.
Lit le bulletin public de chaque station et ne garde que le nom et les horaires des remontées
(pas l'état ouvert/fermé du jour, pas les pistes). Écrit data/horaires.json."""
import json, os, re, time, urllib.request, unicodedata
from html.parser import HTMLParser

# station du site -> bulletin Lumiplan (Flumet, N.-D.-de-Bellecombe et Praz partagent celui du Val d'Arly)
SLUG = {"sfl": "saint-francois-longchamp", "flumet": "val-d-arly", "ndb": "val-d-arly", "praz": "val-d-arly",
        "manigod": "manigod", "risoul": "risoul", "schlucht": "la-schlucht",
        "bresse": "bresse"}
CAND = {
  "sfl": ["saint-francois-longchamp", "st-francois-longchamp", "saint-francois", "stfrancois"],
  "val": ["valmorel"],
  "flumet": ["flumet", "flumet-saint-nicolas", "val-d-arly"],
  "praz": ["praz-sur-arly"],
  "ndb": ["notre-dame-de-bellecombe", "notre-dame-bellecombe"],
  "manigod": ["manigod"],
  "risoul": ["risoul", "risoul-1850", "la-foret-blanche"],
  "bresse": ["la-bresse", "la-bresse-hohneck", "labresse"],
  "schlucht": ["la-schlucht"],
}
URL = "https://bulletinv3.lumiplan.pro/bulletin.php?station={}&lang=fr&isSoir=false"
UA = {"User-Agent": "360data.fr (site d'information independant; contact via github.com/360datafr)"}
HOURS = re.compile(r"^\d{1,2}[:h]\d{2}\s*-\s*\d{1,2}[:h]\d{2}$")

class Tok(HTMLParser):
    def __init__(s):
        super().__init__(); s.t = []; s.cls = []
    def handle_starttag(s, tag, a):
        a = dict(a)
        if tag == "img" and a.get("src"):
            s.t.append(("img", a["src"].rsplit("/", 1)[-1], a.get("alt") or a.get("title") or ""))
        c = a.get("class")
        if c and tag in ("div", "section", "li", "tr", "h1", "h2", "h3", "h4", "span", "p"):
            s.t.append(("cls", tag, c))
    def handle_data(s, d):
        d = " ".join(d.split())
        if d: s.t.append(("txt", d, ""))

def get(u):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30)
    return r.read().decode("utf-8", "replace")

def toks(html):
    p = Tok(); p.feed(html); return p.t

# partie du bulletin propre à chaque station (mot présent dans le titre de section)
SECT = {"manigod": "manigod", "flumet": "flumet", "ndb": "bellecombe", "praz": "praz"}
def nr(x):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", x.lower()) if unicodedata.category(c) != "Mn")

ETAT = {"opened": "ouvert", "closed": "ferme", "out_period": "hors_periode", "scheduled": "prevu",
        "delayed": "retarde", "forecast": "prevu", "groomed": "ouvert"}
LIFT = ("CHAIRLIFT", "SURFACE_LIFT", "GONDOLA", "CABLE", "ROPE_TOW", "MAGIC_CARPET", "FUNITEL", "TELEMIX", "TRAM", "FUNICULAR", "T_BAR", "PLATTER", "LIFT")
PISTE = ("DOWNHILL_SKIING", "BOARDERCROSS", "SNOWPARK", "SLEDDING", "FREERIDE", "SKI_TOURING", "NORDIC", "SNOWSHOE", "COASTER", "LUGE")
COUL = {"GREEN": "v", "BLUE": "b", "RED": "r", "BLACK": "n"}

def parse(t):
    """Jetons -> liste d'éléments {k: 'L' remontée / 'P' piste / 'A' autre, ty, n, h, s, sec}."""
    out, sec, it, maj, want = [], "", None, "", None
    for i, (k, a, b) in enumerate(t):
        if k == "txt" and a.startswith("Mis à jour le"):
            maj = a
        if k == "cls" and a == "h2" and "bloc_title_text" in b:
            want = "sec"; continue
        if want == "sec" and k == "txt":
            sec = a; want = None; continue
        if k == "img" and b == "pistes/remontées":
            ty = a.rsplit(".", 1)[0].upper()
            kind = "L" if any(x in ty for x in LIFT) else "P" if any(x in ty for x in PISTE) else "A"
            col = next((v for c, v in COUL.items() if ty.endswith(c)), "")
            it = {"k": kind, "ty": ty, "c": col, "n": "", "h": [], "s": "", "sec": sec}
            continue
        if it is None:
            continue
        if k == "cls" and a == "span" and b == "nom":
            want = "nom"; continue
        if want == "nom" and k == "txt":
            it["n"] = a; want = None; continue
        if k == "txt" and re.match(r"^\d{1,2}[:h]\d{2}$", a):
            it["h"].append(a.replace("h", ":")); continue
        if k == "img" and b == "statut ouverture":
            st = a.rsplit(".", 1)[0].replace("lp_runway_trail_", "")
            it["s"] = ETAT.get(st, st)
            it["h"] = "–".join(it["h"][:2])
            if it["k"] != "A" and it["n"]:
                out.append(it)
            it = None
    return out, maj


def main():
    f = "data/horaires.json"
    try:
        avant = json.load(open(f)).get("stations", {})
    except Exception:
        avant = {}
    res = {"releve": time.strftime("%Y-%m-%d", time.gmtime()), "stations": {}, "erreurs": []}
    cache = {}
    for sid, slug in SLUG.items():
        if slug not in cache:
            try:
                cache[slug] = parse(toks(get(URL.format(slug))))[0]
            except Exception as e:
                cache[slug] = []; res["erreurs"].append(f"{slug} : {e}")
            time.sleep(2)
        items = cache[slug]
        if sid in SECT:
            items = [x for x in items if SECT[sid] in nr(x["sec"])]
        # on garde l'horaire de la semaine précédente si le bulletin n'en donne pas aujourd'hui
        prev = {x["n"]: x["h"] for x in avant.get(sid, {}).get("items", [])}
        lifts = [{"k": "L", "ty": x["ty"], "n": x["n"], "h": x["h"] or prev.get(x["n"], "")} for x in items if x["k"] == "L"]
        if lifts:
            res["stations"][sid] = {"items": lifts}
        elif sid in avant:
            res["stations"][sid] = avant[sid]
        print(f"{sid:9} {slug:26} {len(lifts):3} remontées")
    os.makedirs("data", exist_ok=True)
    json.dump(res, open(f, "w"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
