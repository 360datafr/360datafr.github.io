"""Récupère le BERA Vanoise et la vigilance Savoie (API Météo-France) et écrit data/meteo.json.
La clé vient du secret GitHub MF_API_KEY : elle n'est jamais écrite dans le dépôt."""
import json, os, sys, urllib.request, urllib.error, xml.etree.ElementTree as ET
from datetime import datetime, timezone

KEYS = [k for k in (os.environ.get(n, "").strip().removeprefix("Bearer ").strip() for n in ("MF_API_KEY", "VI_API_KEY", "OBS_API_KEY")) if k]
KEY = KEYS[0] if KEYS else ""
BASE = "https://public-api.meteofrance.fr/public"
MASSIF_VANOISE = 10
os.makedirs("data", exist_ok=True)
out = {"maj": datetime.now(timezone.utc).isoformat(timespec="minutes"), "bera": None, "vigilance": None, "erreurs": [], "info": {"cles": len(KEYS), "longueurs": [len(k) for k in KEYS]}}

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
    # --- Vigilance (Savoie = 73)
    try:
        raw = get(f"{BASE}/DPVigilance/v1/cartevigilance/encours")
        open("data/vigilance_brut.json", "wb").write(raw)
        d = json.loads(raw)
        best = None
        def walk(o):
            global best
            if isinstance(o, dict):
                if str(o.get("domain_id")) == "73":
                    c = o.get("max_color_id") or o.get("max_color") or o.get("color_id")
                    if c is not None:
                        best = max(int(c), best or 0)
                for v in o.values(): walk(v)
            elif isinstance(o, list):
                for v in o: walk(v)
        walk(d)
        out["vigilance"] = {"departement": "73", "couleur": {1: "verte", 2: "jaune", 3: "orange", 4: "rouge"}.get(best, None)}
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

# --- Prévisions Météo-France (AROME/ARPEGE) via Open-Meteo, 2000 m vers le col de la Madeleine (sans clé)
try:
    u = ("https://api.open-meteo.com/v1/forecast?latitude=45.432&longitude=6.378&elevation=2000"
         "&models=meteofrance_seamless&timezone=Europe%2FParis&forecast_days=3"
         "&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
         "&daily=weather_code,temperature_2m_min,temperature_2m_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant")
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "360data.fr"}), timeout=40) as r:
        w = json.loads(r.read())
    out["prevision"] = {"current": w.get("current"), "daily": w.get("daily")}
except Exception as e:
    out["erreurs"].append(f"prévisions : {e}")

json.dump(out, open("data/meteo.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1)[:3000])
