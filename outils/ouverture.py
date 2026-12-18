"""Ouverture des pistes et remontées : lit le bulletin Lumiplan public de chaque station.
Écrit data/ouverture.json. Mode sonde (SONDE=1) : affiche la structure, n'écrit rien."""
import json, os, re, sys, time, urllib.request
from html.parser import HTMLParser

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

if os.environ.get("SONDE"):
    for sid, cs in CAND.items():
        for c in cs:
            try:
                h = get(URL.format(c)); t = toks(h)
            except Exception as e:
                print(sid, c, "ERREUR", e); continue
            n = sum(1 for x in t if x[0] == "img" and "runway" in x[1])
            print(f"== {sid} {c} : {len(h)} octets, {len(t)} jetons, {n} icones d'etat")
            if n and sid in ("sfl", "schlucht"):
                for x in t[:900]: print("   ", x)
            time.sleep(1)
    sys.exit(0)
