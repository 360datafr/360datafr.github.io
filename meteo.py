"""Récupère le BERA Vanoise et la vigilance Savoie (API Météo-France) et écrit data/meteo.json.
La clé vient du secret GitHub MF_API_KEY : elle n'est jamais écrite dans le dépôt."""
import json, os, sys, time, urllib.request, urllib.error, xml.etree.ElementTree as ET
from datetime import datetime, timezone

KEYS = [k for k in (os.environ.get(n, "").strip().removeprefix("Bearer ").strip() for n in ("MF_API_KEY", "VI_API_KEY", "OB_API_KEY", "OBS_API_KEY")) if k]
KEY = KEYS[0] if KEYS else ""
BASE = "https://public-api.meteofrance.fr/public"
MASSIF_VANOISE = 10
os.makedirs("data", exist_ok=True)
out = {"maj": datetime.now(timezone.utc).isoformat(timespec="minutes"), "bera": None, "vigilance": None, "erreurs": [], "info": {"cles": len(KEYS)}}

TOKEN = None
def token():
    """Si la clé est un identifiant d'application (client_id:secret en base64), on obtient un jeton d'une heure."""
    global TOKEN
    if TOKEN is None:
        req = urllib.request.Request("https://portail-api.meteofrance.fr/token", data=b"grant_type=client_credentials",
                                     headers={"Authorization": f"Basic {KEY}", "Content-Type": "application/x-www-form-urlencoded"})
        with urllib.request.urlopen(req, timeout=40) as r:
            TOKEN = json.loads(r.read())["access_token"]
    return TOKEN

def get(url):
    # chaque clé disponible, en "API Key" (en-tête apikey) puis en jeton (Bearer)
    last = None
    for h in [x for k in KEYS for x in ({"apikey": k}, {"Authorization": f"Bearer {k}"})]:
        req = urllib.request.Request(url, headers={**h, "accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in (401, 403):
                raise
    try:
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token()}", "accept": "*/*"})
        with urllib.request.urlopen(req, timeout=40) as r:
            out["info"]["mode"] = "identifiant d'application"
            return r.read()
    except urllib.error.HTTPError as e:
        raise last if e.code in (401, 403) else e

if not KEY:
    out["erreurs"].append("secret MF_API_KEY absent")
else:
    # --- BERA Vanoise
    try:
        raw = get(f"{BASE}/DPBRA/v1/massif/BRA?id-massif={MASSIF_VANOISE}&format=xml")
        open("data/bera_vanoise.xml", "wb").write(raw)
        root = ET.fromstring(raw)
        b = {"massif": root.get("MASSIF") or "VANOISE", "date": root.get("DATEBULLETIN"), "validite": root.get("DATEVALIDITE")}
        r = root.find(".//RISQUE")
        if r is not None:
            b.update({k.lower(): r.get(k) for k in ("RISQUE1", "LOC1", "ALTITUDE", "RISQUE2", "LOC2", "RISQUEMAXI", "EVOLURISQUE1", "EVOLURISQUE2") if r.get(k) not in (None, "")})
        p = root.find(".//PENTE")
        if p is not None:
            b["pentes"] = [k for k in ("N", "NE", "E", "SE", "S", "SW", "W", "NW") if (p.get(k) or "").lower() == "true"]
        for tag in ("RESUME", "ACCIDENTEL", "NATUREL"):
            e = root.find(f".//{tag}")
            if e is not None and (e.text or "").strip():
                b[tag.lower()] = " ".join(e.text.split())
        out["bera"] = b
    except Exception as e:
        out["erreurs"].append(f"BERA : {e}")
    # --- Vigilance (Savoie = 73), aujourd'hui et demain, par phénomène
    PHEN = {"1": "vent violent", "2": "pluie-inondation", "3": "orages", "4": "crues", "5": "neige-verglas",
            "6": "canicule", "7": "grand froid", "8": "avalanches", "9": "vagues-submersion"}
    COUL = {1: "verte", 2: "jaune", 3: "orange", 4: "rouge"}
    try:
        d = json.loads(get(f"{BASE}/DPVigilance/v1/cartevigilance/encours"))
        jours = []
        for per in d.get("product", {}).get("periods", []):
            for dom in per.get("timelaps", {}).get("domain_ids", []):
                if str(dom.get("domain_id")) != "73":
                    continue
                ph = [{"phenomene": PHEN.get(str(x.get("phenomenon_id")), str(x.get("phenomenon_id"))),
                       "couleur": COUL.get(int(x.get("phenomenon_max_color_id", 1)))}
                      for x in dom.get("phenomenon_items", []) if int(x.get("phenomenon_max_color_id", 1)) >= 2]
                jours.append({"echeance": per.get("echeance") or ("J" if not jours else "J1"),
                              "debut": per.get("begin_validity_time"), "couleur": COUL.get(int(dom.get("max_color_id", 1))),
                              "phenomenes": ph})
        out["vigilance"] = {"departement": "73", "jours": jours}
    except Exception as e:
        out["erreurs"].append(f"vigilance : {e}")

# --- Quelles API répondent avec cette clé ? (200 = abonnée, 401/403 = pas abonnée)
out["abonnements"] = {}
if KEY:
    for nom, u in {"BRA (avalanche)": f"{BASE}/DPBRA/v1/liste-massifs",
                   "Vigilance": f"{BASE}/DPVigilance/v1/cartevigilance/encours",
                   "Observations": f"{BASE}/DPObs/v1/liste-stations",
                   "Paquet observations": f"{BASE}/DPPaquetObs/v1/liste-stations"}.items():
        res = []
        for k in KEYS:
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers={"apikey": k}), timeout=30) as r:
                    res.append(r.status)
            except urllib.error.HTTPError as e:
                res.append(e.code)
            except Exception as e:
                res.append(str(e)[:40])
        out["abonnements"][nom] = 200 if 200 in res else res

# --- Observations réelles : stations Météo-France autour de Saint-François-Longchamp
STATIONS = [("73167001", "Montgellafrey", 1057, 6), ("73257001", "St-Martin-de-Belleville", 1443, 12),
            ("73257005", "Val Thorens", 2277, 22), ("73257003", "La Masse", 2800, 18)]
O8 = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]
def num(v):
    return None if v is None else float(v)
if KEYS:
    obs = []
    for sid, nom, alt, km in STATIONS:
        try:
            o = json.loads(get(f"{BASE}/DPObs/v1/station/horaire?id_station={sid}&format=json"))
            o = o[-1] if isinstance(o, list) and o else o
            t, ff, fxy, dd, sss = num(o.get("t")), num(o.get("ff")), num(o.get("fxy")), o.get("dd"), num(o.get("sss"))
            obs.append({"station": nom, "alt": alt, "km": km, "heure": o.get("validity_time"),
                        "temp": None if t is None else round(t - 273.15, 1),
                        "vent_kmh": None if ff is None else round(ff * 3.6), "rafale_kmh": None if fxy is None else round(fxy * 3.6),
                        "vent_dir": None if dd is None else O8[round(float(dd) / 45) % 8],
                        "neige_cm": None if sss is None else round(sss * 100 if sss < 10 else sss),
                        "pluie_1h_mm": num(o.get("rr1"))})
        except Exception as e:
            obs.append({"station": nom, "alt": alt, "erreur": str(e)[:80]})
    out["observations"] = obs

# --- Prévisions découpées en matin (6-12 h), après-midi (12-18 h) et nuit (18-6 h), à partir des prévisions horaires
HORAIRE = "&hourly=weather_code,temperature_2m,snowfall&forecast_days=4"

def code_periode(codes):
    """Le temps qui résume une période : précipitations si au moins 2 heures, sinon le ciel le plus fréquent."""
    pr = [c for c in codes if c >= 51]
    if len(pr) >= 2:
        neige = [c for c in pr if 71 <= c <= 77 or c in (85, 86)]
        pr = neige if len(neige) >= 2 else pr
        return max(set(pr), key=lambda c: (pr.count(c), c))
    ciel = [c for c in codes if c < 51] or codes
    return max(set(ciel), key=lambda c: (ciel.count(c), c))

def decoupe(w):
    """Garde 3 jours dans daily et ajoute periodes : [[matin, après-midi, nuit] par jour], chaque période [code, °C, neige cm]."""
    d = w.get("daily") or {}
    for k in list(d): d[k] = d[k][:3]
    h = w.get("hourly") or {}; t = h.get("time") or []
    if not t: return d, None
    ix = {x: i for i, x in enumerate(t)}; out = []
    from datetime import date, timedelta
    for j in d.get("time", []):
        jn = (date.fromisoformat(j) + timedelta(days=1)).isoformat()
        tranches = [([f"{j}T{k:02d}:00" for k in range(6, 12)], "moy"), ([f"{j}T{k:02d}:00" for k in range(12, 18)], "max"),
                    ([f"{j}T{k:02d}:00" for k in range(18, 24)] + [f"{jn}T{k:02d}:00" for k in range(0, 6)], "min")]
        ligne = []
        for heures, mode in tranches:
            ii = [ix[x] for x in heures if x in ix and h["weather_code"][ix[x]] is not None and h["temperature_2m"][ix[x]] is not None]
            if len(ii) < 3: ligne.append(None); continue
            te = [h["temperature_2m"][i] for i in ii]
            tt = sum(te) / len(te) if mode == "moy" else max(te) if mode == "max" else min(te)
            ligne.append([code_periode([h["weather_code"][i] for i in ii]), round(tt), round(sum(h["snowfall"][i] or 0 for i in ii), 1)])
        out.append(ligne)
    return d, out

# --- Prévisions Météo-France (AROME/ARPEGE) via Open-Meteo, 2000 m vers le col de la Madeleine (sans clé)
try:
    u = ("https://api.open-meteo.com/v1/forecast?latitude=45.432&longitude=6.378&elevation=2000"
         "&models=meteofrance_seamless&timezone=Europe%2FParis" + HORAIRE +
         "&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
         "&daily=weather_code,temperature_2m_min,temperature_2m_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant")
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "360data.fr"}), timeout=40) as r:
        w = json.loads(r.read())
    dl, pe = decoupe(w)
    out["prevision"] = {"current": w.get("current"), "daily": dl, "periodes": pe}
except Exception as e:
    out["erreurs"].append(f"prévisions : {e}")

# --- Par station : prévisions, BERA du massif, vigilance du département
def in_poly(pt, ring):
    x, y = pt; ins = False
    for i in range(len(ring)):
        x1, y1 = ring[i]; x2, y2 = ring[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-12) + x1: ins = not ins
    return ins
def parse_bra(raw):
    root = ET.fromstring(raw)
    b = {"massif": root.get("MASSIF"), "date": root.get("DATEBULLETIN")}
    r = root.find(".//RISQUE")
    if r is not None:
        b.update({k.lower(): r.get(k) for k in ("RISQUE1", "ALTITUDE", "RISQUE2", "RISQUEMAXI") if r.get(k) not in (None, "")})
    pe = root.find(".//PENTE")
    if pe is not None: b["pentes"] = [k for k in ("N", "NE", "E", "SE", "S", "SW", "W", "NW") if (pe.get(k) or "").lower() == "true"]
    e = root.find(".//RESUME")
    if e is not None and (e.text or "").strip(): b["resume"] = " ".join(e.text.split())
    return b
out["stations"] = {}
massifs = []
if KEYS:
    try:
        gj = json.loads(get(f"{BASE}/DPBRA/v1/liste-massifs"))
        json.dump(gj, open("data/massifs.geojson", "w"), ensure_ascii=False, separators=(",", ":"))   # contours officiels des massifs (contrôle des stations)
        for f in gj.get("features", []):
            g = f.get("geometry", {}); pr = f.get("properties", {})
            polys = g.get("coordinates", []) if g.get("type") == "MultiPolygon" else [g.get("coordinates", [])]
            massifs.append((pr.get("code") or pr.get("id") or pr.get("code_massif"), pr.get("title") or pr.get("nom") or pr.get("libelle"), polys))
    except Exception as e:
        out["erreurs"].append(f"liste des massifs : {e}")
bra_cache = {}
vig = {}
try:
    if KEYS:
        dv = json.loads(get(f"{BASE}/DPVigilance/v1/cartevigilance/encours"))
        for per in dv.get("product", {}).get("periods", []):
            for dom in per.get("timelaps", {}).get("domain_ids", []):
                ph = [{"phenomene": PHEN.get(str(x.get("phenomenon_id")), str(x.get("phenomenon_id"))), "couleur": COUL.get(int(x.get("phenomenon_max_color_id", 1)))}
                      for x in dom.get("phenomenon_items", []) if int(x.get("phenomenon_max_color_id", 1)) >= 2]
                vig.setdefault(str(dom.get("domain_id")), []).append({"echeance": per.get("echeance") or ("J" if str(dom.get("domain_id")) not in vig else "J1"),
                    "couleur": COUL.get(int(dom.get("max_color_id", 1))), "phenomenes": ph})
except Exception as e:
    out["erreurs"].append(f"vigilance stations : {e}")
try:
    AVANT = json.load(open("data/meteo.json")).get("stations", {})   # passage précédent : repli si une source ne répond pas
except Exception:
    AVANT = {}
# massif imposé quand les remontées sont à cheval sur deux massifs (vérifié à la main)
CATM = {"lagrave": "Oisans"}   # téléphérique des glaciers de la Meije ; les petits téléskis du Chazelet sont côté Grandes Rousses
for f in sorted(os.listdir("data/stations")) if os.path.isdir("data/stations") else []:
    if not f.endswith(".json") or f == "rapport.json": continue
    st = json.load(open(f"data/stations/{f}")); sid = st["id"]; la, lo = st["centre"]; o = {"nom": st["nom"]}
    for essai in range(3):
      try:
        u = (f"https://api.open-meteo.com/v1/forecast?latitude={la:.4f}&longitude={lo:.4f}&models=meteofrance_seamless&timezone=Europe%2FParis" + HORAIRE +
             "&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
             "&daily=weather_code,temperature_2m_min,temperature_2m_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant")
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "360data.fr"}), timeout=40) as r:
            w = json.loads(r.read()); dl, pe = decoupe(w); o["prevision"] = {"current": w.get("current"), "daily": dl, "periodes": pe, "altitude": w.get("elevation")}
        o.pop("erreur_prevision", None); break
      except Exception as e:
        o["erreur_prevision"] = str(e)[:80]; time.sleep(4 * (essai + 1))
    if "prevision" not in o and AVANT.get(sid, {}).get("prevision"):
        o["prevision"] = AVANT[sid]["prevision"]; o["prevision_ancienne"] = True
    # massif du bulletin : celui où se trouvent la plupart des remontées (le centre du cadre peut tomber chez le voisin),
    # sauf massif imposé dans CATM
    def massif_de(pla, plo): return next(((c, n) for c, n, polys in massifs for poly in polys if poly and in_poly((plo, pla), poly[0])), None)
    force = CATM.get(sid)
    if force: m = next(((c, n) for c, n, polys in massifs if n == force), None)
    else:
        vote = {}
        for rem in st.get("remontees", []):
            pts = rem[-1]
            for pt in pts[::max(1, len(pts) // 4)]:
                mm = massif_de(pt[0], pt[1])
                if mm: vote[mm] = vote.get(mm, 0) + 1
        m = max(vote, key=vote.get) if vote else massif_de(la, lo)
    if m:
        o["massif"] = m[1]
        if m[0] not in bra_cache:
            for essai in range(3):
                try:
                    raw = get(f"{BASE}/DPBRA/v1/massif/BRA?id-massif={m[0]}&format=xml")
                    bra_cache[m[0]] = dict(parse_bra(raw), code=str(m[0]))
                    os.makedirs("data/bra", exist_ok=True)   # bulletin complet du massif, affiché par bulletin.html#<code>
                    open(f"data/bra/{m[0]}.xml", "wb").write(raw); break
                except Exception as e:
                    bra_cache[m[0]] = {"erreur": str(e)[:80]}; time.sleep(4 * (essai + 1))
        o["bera"] = bra_cache[m[0]]
        if "erreur" in o["bera"]:
            prev = AVANT.get(sid, {}).get("bera")
            if prev and "erreur" not in prev: o["bera"] = dict(prev, ancien=True)
            else: o.pop("bera")
    o["vigilance"] = {"departement": st["dep"], "jours": vig.get(st["dep"], [])}
    out["stations"][sid] = o

print(json.dumps(out.get("info"), ensure_ascii=False), json.dumps(out.get("abonnements"), ensure_ascii=False))   # journal du robot seulement
out.pop("info", None); out.pop("abonnements", None)   # rien sur les clés dans le fichier public
json.dump(out, open("data/meteo.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1)[:3000])
