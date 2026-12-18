"""Ouverture des pistes et remontées : lit le bulletin Lumiplan public de chaque station.
Écrit data/ouverture.json. Mode sonde (SONDE=1) : affiche la structure, n'écrit rien."""
import json, os, re, sys, time, urllib.request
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

def totaux(t):
    """Compteurs officiels affichés en tête du bulletin : {'LIFTS': [ouvertes, total], 'DOWNHILL_SKIING': [...], ...}."""
    res, cur, nums = {}, None, []
    for k, a, b in t:
        if k == "img" and b == "activité":
            if cur and len(nums) >= 2: res[cur] = nums[:2]
            cur, nums = a.rsplit(".", 1)[0].upper(), []
            continue
        if cur and k == "txt":
            m = re.findall(r"\d+", a)
            if m and re.fullmatch(r"/?\s*\d+", a.strip()): nums.append(int(m[0]))
        if cur and k == "cls" and "POI_title" in b: break
    if cur and len(nums) >= 2: res[cur] = nums[:2]
    return res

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

def aujourdhui():
    try:
        from zoneinfo import ZoneInfo
        import datetime as dt
        return dt.datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d")
    except Exception:
        return time.strftime("%Y-%m-%d", time.gmtime(time.time() + 3600))

def main():
    jour = aujourdhui()
    # mémoire de la journée : ce qui a été vu ouvert depuis ce matin (le bulletin repasse tout en « fermé » le soir)
    vu = {}
    try:
        for sid0, st0 in json.load(open("data/ouverture.json")).get("stations", {}).items():
            for x in st0.get("items", []):
                if x.get("jo") == jour: vu[(sid0, x["k"], x["n"])] = jour
    except Exception:
        pass
    res = {"jour": jour, "maj": time.strftime("%Y-%m-%dT%H:%M+00:00", time.gmtime()), "source": "Bulletins Lumiplan publics des stations", "stations": {}, "erreurs": []}
    cache = {}
    for sid, slugs in SLUG.items():
        for slug in ([slugs] if isinstance(slugs, str) else slugs):
            if slug not in cache:
                try:
                    tk = toks(get(URL.format(slug)))
                    items, maj = parse(tk)
                    cache[slug] = (items, maj, totaux(tk))
                except Exception as e:
                    cache[slug] = ([], "", {}); res["erreurs"].append(f"{slug} : {e}")
                time.sleep(1)
            items, maj, tot = cache[slug]
            if sid in SECT:
                items = [x for x in items if SECT[sid] in nr(x["sec"])]
            items = [dict(x) for x in items]
            for x in items:
                if x["s"] == "ouvert" or vu.get((sid, x["k"], x["n"])) == jour: x["jo"] = jour
            if items:
                # même calcul que le site officiel : remontées = toutes ; pistes = ski alpin seulement
                L_ = [x for x in items if x["k"] == "L"]
                A_ = [x for x in items if x["ty"].startswith("DOWNHILL_SKIING")]
                calc = {"L_ouvert": sum(x.get("jo") == jour for x in L_), "L": len(L_),
                        "P_ouvert": sum(x.get("jo") == jour for x in A_), "P": len(A_)}
                # bulletin propre à la station : on reprend ses compteurs officiels tels quels
                if sid not in SECT and "LIFTS" in tot and "DOWNHILL_SKIING" in tot:
                    total = {"L_ouvert": tot["LIFTS"][0], "L": tot["LIFTS"][1], "P_ouvert": tot["DOWNHILL_SKIING"][0], "P": tot["DOWNHILL_SKIING"][1], "officiel": True}
                elif "LIFTS" in tot and "DOWNHILL_SKIING" in tot and calc["L_ouvert"] + calc["P_ouvert"] == 0 and tot["LIFTS"][0] + tot["DOWNHILL_SKIING"][0] > 0:
                    # bulletin commun et pas encore de mémoire de la journée : compteurs officiels de tout le bulletin, en le disant
                    total = {"L_ouvert": tot["LIFTS"][0], "L": tot["LIFTS"][1], "P_ouvert": tot["DOWNHILL_SKIING"][0], "P": tot["DOWNHILL_SKIING"][1],
                             "officiel": True, "zone": {"val-d-arly": "tout le Val d'Arly", "manigod": "Manigod + La Clusaz"}.get(slug, slug)}
                else:
                    total = dict(calc, officiel=False)
                res["stations"][sid] = {"bulletin": slug, "maj": maj, "items": items, "total": total, "calcul": calc, "totaux_bulletin": tot}
                print(f"{sid:9} {slug:26} {len(items):3} éléments  affiché {total}  recalculé {calc}  bulletin {tot}  {maj}")
                break
        else:
            print(f"{sid:9} pas de bulletin trouvé")
    os.makedirs("data", exist_ok=True)
    # n'écrit (et donc ne publie) que si un état a changé, ou au moins une fois par heure
    f = "data/ouverture.json"
    try:
        old = json.load(open(f))
        same = {k: (v["items"], v.get("total")) for k, v in old.get("stations", {}).items()} == {k: (v["items"], v.get("total")) for k, v in res["stations"].items()}
        age = time.time() - time.mktime(time.strptime(old["maj"][:16], "%Y-%m-%dT%H:%M")) + time.timezone
        if same and age < 3600 and not res["erreurs"]:
            print("rien de changé"); return
    except Exception:
        pass
    json.dump(res, open(f, "w"), ensure_ascii=False, separators=(",", ":"))

if os.environ.get("SONDE"):
    for c in [x.strip() for x in os.environ["SONDE"].split(",") if x.strip()]:
        u = c if c.startswith("http") else URL.format(c)
        try:
            h = get(u); t = toks(h)
        except Exception as e:
            print("==", c, "ERREUR", e); continue
        n = sum(1 for x in t if x[0] == "img" and "runway" in x[1])
        print(f"== {c} : {len(h)} octets, {len(t)} jetons, {n} icones d'etat")
        if "totaux" in h:
            i = h.index("totaux"); print("   TOTAUX:", re.sub(r"\s+", " ", h[i-200:i+1800]))
        if n == 0 and len(h) > 2000:
            for x in t[:400]: print("   ", x)
        time.sleep(1)
    sys.exit(0)

if __name__ == "__main__" and not os.environ.get("SONDE"):
    main()
