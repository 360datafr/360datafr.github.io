"""Écrit une page par station (stations/<nom>/index.html), la liste des stations (stations/index.html)
et sitemap.xml, pour que les moteurs de recherche trouvent chaque station.
La carte elle-même reste station.html#<id> : ces pages présentent la station et y mènent.
Seules les stations dont la carte existe (data/stations/<id>.json) ont une page.

    python outils/pages_stations.py"""
import html, json, math, os, re, shutil, unicodedata

ICI = os.path.dirname(os.path.abspath(__file__)); RACINE = os.path.dirname(ICI)
SITE = "https://360data.fr"
CAT = json.load(open(os.path.join(ICI, "catalogue.json"), encoding="utf-8"))
try:
    FO = json.load(open(os.path.join(ICI, "forfaits.json"), encoding="utf-8"))
except FileNotFoundError:
    FO = {}
ok = [c for c in CAT if os.path.exists(os.path.join(RACINE, "data", "stations", c["id"] + ".json"))]
e = lambda s: html.escape(str(s), quote=True)

def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

def titre(c):
    return "Saint-François-Longchamp et Valmorel" if c["id"] == "sfl" else c["nom"]

def centre(c):
    if "centre" in c: return c["centre"]
    s, w, n, ee = c["bbox"]; return [(s + n) / 2, (w + ee) / 2]

def km(a, b):
    dy = (a[0] - b[0]) * 111.2; dx = (a[1] - b[1]) * 111.2 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)

SL = {c["id"]: slug(titre(c)).replace("-et-", "-") for c in ok}   # saint-francois-longchamp-valmorel
assert len(set(SL.values())) == len(SL), "deux stations ont le même nom de page"

CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://360data.goatcounter.com; "
       "font-src 'self'; connect-src 'self' https://360data.goatcounter.com; object-src 'none'; base-uri 'self'; form-action 'none'; upgrade-insecure-requests")
ANTI_CADRE = """<script>(function(){if(self===top)return;var a=location.ancestorOrigins,o=a&&a.length?a[a.length-1]:"";if(/^https:\\/\\/([\\w-]+\\.)*360data\\.fr$/.test(o))return;document.documentElement.style.display="none";addEventListener("DOMContentLoaded",function(){document.body.innerHTML='<p style="font:16px system-ui,sans-serif;padding:24px">Ce contenu est publié sur <a href="https://360data.fr/" target="_blank" rel="noopener">360data.fr</a>.</p>';document.documentElement.style.display=""})})()</script>"""
THEME = """<script>var d=document.documentElement;d.dataset.theme="light";try{if(localStorage.getItem("theme2")=="dark")d.dataset.theme="dark"}catch(e){}</script>"""
TT = """<button class="tt" type="button" aria-label="Changer de thème clair/sombre" title="Thème clair / sombre"><svg class="sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg></button>"""

def tete(r, title, desc, url):
    return f"""<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="manifest" href="{r}manifest.webmanifest"><link rel="icon" type="image/png" href="{r}icons/favicon-64.png"><link rel="apple-touch-icon" href="{r}icons/apple-touch-icon.png"><meta name="theme-color" content="#f2f6f9">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="360 data"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/partage.jpg"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="360 data : carte des pistes d'une station, météo et sécurité.">
<meta name="twitter:card" content="summary_large_image">
{ANTI_CADRE}
{THEME}
<link rel="stylesheet" href="{r}style.css">
<style>
.top{{padding:36px 20px 10px}}.top p{{font-size:17px;color:var(--soft);margin:6px 0 0}}
.go{{margin:18px 0 6px;max-width:420px}}
.cols{{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:8px}}
.cols .box h2{{font-size:18px;margin:0 0 8px}}
.kv{{margin:0;padding:0;list-style:none}}.kv li{{padding:7px 0;border-bottom:1px solid var(--line);font-size:15px}}.kv li:last-child{{border:0}}
.tel{{font-weight:800;font-size:18px;text-decoration:none}}
.rk{{display:inline-block;min-width:30px;text-align:center;border-radius:7px;font-weight:800;padding:1px 7px;color:#111}}
.near{{display:flex;flex-wrap:wrap;gap:8px}}.near a{{text-decoration:none;color:var(--ink);background:var(--bg2);border:1px solid var(--line);border-radius:20px;padding:7px 13px;font-size:14px}}
.lst{{columns:2 240px;padding:0;list-style:none}}.lst li{{break-inside:avoid;padding:6px 0;border-bottom:1px solid var(--line)}}.lst a{{font-weight:700;text-decoration:none}}
@media(max-width:700px){{.top{{padding:22px 16px 6px}}}}
</style>
</head>
<body>
<nav><div class="wrap"><a class="logo" href="{r}index.html">360 <b>data</b></a><a class="l" href="{r}index.html">Accueil</a><a class="l on" href="{r}station.html">Stations</a><a class="l" href="{r}carte.html">Avalanches 3D</a><a class="l" href="{r}comprendre.html">Comprendre</a><a class="l" href="{r}chiffres.html">Chiffres</a><a class="l" href="{r}sources.html">Sources</a>{TT}</div></nav>
"""

def pied(r):
    return f"""<footer><div class="wrap">360 data est un projet indépendant d'information, sans lien avec un exploitant de domaine skiable. Il ne remplace ni le bulletin d'avalanche du jour, ni l'avis des professionnels sur place. Pistes et remontées : © contributeurs OpenStreetMap (ODbL). Météo et avalanches : Météo-France. · <a href="{r}sources.html">Sources</a> · <a href="{r}mentions-legales.html">Mentions légales</a> · <a href="{r}confidentialite.html">Confidentialité</a></div></footer>
<nav class="tabbar" aria-label="Navigation"><a href="{r}index.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>Accueil</a><a href="{r}carte.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 20 7-13 4 6 3-4 6 11z"/><path d="m7.5 10 1.5 1 1.5-1"/></svg>Avalanches</a><a class="map on" aria-current="page" href="{r}station.html"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg></span><em>Stations</em></a><a href="{r}comprendre.html"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/></svg>Comprendre</a><a href="{r}chiffres.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V5M19 20v-7"/></svg>Chiffres</a></nav>
<script>document.querySelectorAll(".tt").forEach(b=>b.onclick=()=>{{const r=document.documentElement,cur=r.dataset.theme||"light",n=cur=="light"?"dark":"light";r.dataset.theme=n;try{{localStorage.setItem("theme2",n)}}catch(e){{}}}})</script>
<script data-goatcounter="https://360data.goatcounter.com/count" async src="{r}vendor/goatcounter.js"></script>
</body>
</html>
"""

# météo et risque du jour, lus dans data/meteo.json (mis à jour chaque heure par le robot)
DIRECT = """<script>
(function(){const ID=%s,R=%s,el=document.getElementById("direct");
const NM=["","Faible","Limité","Marqué","Fort","Très fort"],CL=["","#cfe3a6","#f2d43a","#f08a24","#d7263d","#7b1f3a"];
function word(c,sn){if(c==85||c==86)return "Averses de neige";if(c>=71&&c<=77)return sn<2?"Neige faible":"Neige";if(c==0||c==1)return "Ensoleillé";if(c==2)return "Éclaircies";if(c==3)return "Couvert";if(c==45||c==48)return "Brouillard";if(c>=51&&c<=57)return "Bruine";if(c>=61&&c<=67)return "Pluie";if(c>=80&&c<=82)return "Averses";if(c>=95)return "Orage";return ""}
fetch(R+"data/meteo.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>{if(!j)return;const s=(j.stations&&j.stations[ID])||(ID=="sfl"?j:null);if(!s)return;let h="";
 const b=s.bera;if(b&&b.risquemaxi){const n=+b.risquemaxi;h+=`<li>Risque d'avalanche (${b.massif||"massif"}) : <span class="rk" style="background:${CL[n]};${n>=4?"color:#fff":""}">${n}</span> ${NM[n]} <span class="small">· bulletin Météo-France</span></li>`}
 const p=s.prevision&&s.prevision.daily;if(p&&p.time){const f=new Intl.DateTimeFormat("fr-FR",{weekday:"long"});
  p.time.slice(0,3).forEach((t,i)=>{const d=i==0?"Aujourd'hui":i==1?"Demain":f.format(new Date(t+"T12:00")).replace(/^./,x=>x.toUpperCase());const sn=Math.round(p.snowfall_sum[i]||0);
   h+=`<li><b>${d}</b> · ${word(p.weather_code[i],sn)} · ${Math.round(p.temperature_2m_min[i])}° / ${Math.round(p.temperature_2m_max[i])}°${sn>=1?" · ❄ "+sn+" cm":""}${p.wind_gusts_10m_max[i]>=60?" · Vent fort":""}</li>`})}
 if(h)el.innerHTML=h}).catch(()=>{})})();
</script>"""

def page(c):
    sid = c["id"]; r = "../../"; t = titre(c); url = f"{SITE}/stations/{SL[sid]}/"
    d = json.load(open(os.path.join(RACINE, "data", "stations", sid + ".json"), encoding="utf-8"))
    nl = len(d.get("remontees", [])); npn = len({p[0] for p in d.get("pistes", []) if p[0]})
    vil = []
    for p in d.get("poi", []):
        if p[0] == "V" and p[1] and p[1] not in vil: vil.append(p[1])
    title = f"{t} : plan des pistes, météo et risque d'avalanche · 360 data"
    desc = (f"{t} ({c['reg']}) : carte des pistes et remontées sur ton téléphone, météo Météo-France sur 3 jours, "
            f"risque d'avalanche du jour et numéro des secours. Gratuit, sans inscription.")
    sec = "".join(f'<li>{"Secours en montagne · " if x[3:] == ["montagne"] else "Pistes · "}{e(x[0])} : <a class="tel" href="tel:{e(x[1])}">{e(x[2])}</a></li>'
                  for x in c.get("secours", []))
    sec += '<li>Urgence vitale : <a class="tel" href="tel:112">112</a></li>'
    off = "".join(f'<li><a href="{e(u)}" target="_blank" rel="noopener">Pistes ouvertes aujourd\'hui · {e(n)} ↗</a></li>' for n, u in c.get("ouverture", []))
    if sid in FO: off += f'<li><a href="{e(FO[sid])}" target="_blank" rel="noopener">Acheter son forfait (site officiel) ↗</a></li>'
    off += '<li><a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noopener">Bulletin d\'avalanche Météo-France du jour ↗</a></li>'
    proches = sorted((x for x in ok if x["id"] != sid), key=lambda x: km(centre(c), centre(x)))[:6]
    near = "".join(f'<a href="{r}stations/{SL[x["id"]]}/">{e(titre(x) if x["id"] != "sfl" else "Saint-François · Valmorel")}</a>' for x in proches)
    villages = ("<p>Secteurs et villages sur la carte : " + e(", ".join(vil[:10])) + ".</p>") if vil else ""
    ld = {"@context": "https://schema.org", "@type": "WebPage", "name": title, "description": desc, "url": url,
          "about": {"@type": "SkiResort", "name": t, "address": {"@type": "PostalAddress", "addressRegion": c["reg"].split(" · ")[0], "addressCountry": "FR"},
                    "geo": {"@type": "GeoCoordinates", "latitude": round(centre(c)[0], 4), "longitude": round(centre(c)[1], 4)}}}
    return tete(r, title, desc, url) + f"""<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<div class="wrap top">
 <h1>{e(t)}</h1>
 <p>{e(c["reg"])} · plan des pistes, météo et sécurité sur ton téléphone. Gratuit, sans inscription.</p>
 <a class="btn go" href="{r}station.html#{sid}">Ouvrir la carte des pistes</a>
</div>
<section><div class="wrap cols">
 <div class="box"><h2>Météo et avalanches</h2><ul class="kv" id="direct"><li class="small">Météo et risque d'avalanche Météo-France, mis à jour chaque heure.</li></ul></div>
 <div class="box"><h2>Secours</h2><ul class="kv">{sec}</ul><p class="small" style="margin:8px 0 0">Sur la carte, le bouton Secours appelle les pisteurs et donne ta position GPS.</p></div>
 <div class="box"><h2>Liens officiels</h2><ul class="kv">{off}</ul></div>
</div></section>
<section><div class="wrap">
 <h2>La carte de {e(t)}</h2>
 <p>{nl} remontées mécaniques et {npn} pistes nommées, tracées depuis OpenStreetMap, avec ta position GPS sur le plan. Touche une remontée pour voir ses horaires habituels, ou un restaurant pour ses horaires quand ils sont publiés.</p>
 {villages}
 <p>La carte ne dit pas si une piste est ouverte aujourd'hui : l'ouverture du jour est sur le site officiel de la station. Hors piste, le bulletin d'avalanche du jour et le trio DVA, pelle, sonde restent indispensables.</p>
 <h2 style="margin-top:22px">Stations proches</h2>
 <div class="near">{near}</div>
 <p style="margin-top:18px"><a href="{r}stations/">Toutes les stations</a></p>
</div></section>
{DIRECT % (json.dumps(sid), json.dumps(r))}
""" + pied(r)

def liste():
    r = "../"; url = f"{SITE}/stations/"
    title = f"Les {len(ok)} stations de ski de 360 data : plans des pistes, météo, avalanches"
    desc = f"Plans des pistes, météo Météo-France et risque d'avalanche de {len(ok)} stations de ski des Alpes et d'ailleurs. Gratuit, sans inscription."
    grp = {}
    for c in ok: grp.setdefault(c["grp"], []).append(c)
    corps = ""
    for g in sorted(grp):
        corps += f"<h2>{e(g)}</h2><ul class=\"lst\">" + "".join(
            f'<li><a href="{SL[c["id"]]}/">{e(titre(c))}</a><br><span class="small">{e(c["reg"])}</span></li>'
            for c in sorted(grp[g], key=lambda c: slug(c["nom"]))) + "</ul>"
    return tete(r, title, desc, url) + f"""<div class="wrap top"><h1>Toutes les stations</h1><p>{len(ok)} stations : plan des pistes, météo et sécurité.</p></div>
<section><div class="wrap">{corps}</div></section>
""" + pied(r)

base = os.path.join(RACINE, "stations")
if os.path.isdir(base): shutil.rmtree(base)
for c in ok:
    os.makedirs(os.path.join(base, SL[c["id"]]), exist_ok=True)
    open(os.path.join(base, SL[c["id"]], "index.html"), "w", encoding="utf-8").write(page(c))
open(os.path.join(base, "index.html"), "w", encoding="utf-8").write(liste())

# plan du site pour les moteurs de recherche
fixes = ["", "station.html", "carte.html", "comprendre.html", "chiffres.html", "sources.html", "mentions-legales.html", "confidentialite.html", "stations/"]
urls = fixes + [f"stations/{SL[c['id']]}/" for c in ok]
open(os.path.join(RACINE, "sitemap.xml"), "w", encoding="utf-8").write(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + "".join(f"  <url><loc>{SITE}/{u}</loc></url>\n" for u in urls) + "</urlset>\n")
print(len(ok), "pages de stations écrites")
