/* 360 data · Mes amis sur les pistes.
   Invisible pour le public tant qu'on ne l'active pas :
   - station.html?amis=demo : maquette, amis fictifs simulés dans le navigateur, rien n'est envoyé.
     Leurs numéros (06 39 98 …) sont réservés par l'ARCEP aux œuvres de fiction : ils ne sonnent chez personne.
   - station.html?amis=1 : vraie version (base Supabase, voir amis/README.md) ; &inv=… : lien d'invitation d'un ami.
   - station.html?amis=off : retire la fonction de ce téléphone.
   Le réglage est gardé sur le téléphone. */
(function () {
  "use strict";
  // Adresse du projet Supabase et clé « anon public » (faites pour être publiques ; jamais la clé service_role).
  // sms: false = gratuit : connexion anonyme (« Allow anonymous sign-ins » dans Supabase) et amis par lien d'invitation ;
  // sms: true = connexion par code SMS (fournisseur SMS branché dans Supabase) et invitation par numéro en plus.
  const CFG = { url: "", key: "", sms: false };

  const q = new URLSearchParams(location.search).get("amis");
  try { if (q == "off") localStorage.removeItem("amis"); else if (q) localStorage.setItem("amis", q); } catch (e) {}
  let mode = q && q != "off" ? q : null;
  try { mode = mode || localStorage.getItem("amis"); } catch (e) {}
  const S = window.__st;
  if (!S || !window.L || (mode != "demo" && mode != "1")) return;
  // lien d'invitation : gardé jusqu'à ce que le profil soit créé, puis retiré de l'adresse
  const inv0 = new URLSearchParams(location.search).get("inv");
  if (inv0 && /^[0-9a-f]{32}$/.test(inv0)) { try { localStorage.setItem("amis-inv", inv0); } catch (e) {} }
  if (q || inv0) { const u = new URL(location.href); u.searchParams.delete("inv"); history.replaceState(null, "", u.pathname + u.search + u.hash); }
  let invite = null; try { invite = localStorage.getItem("amis-inv"); } catch (e) {}
  const DEMO_ON = mode == "demo";

  const map = S.map, $ = s => document.querySelector(s), esc = S.esc;
  const MZ = 111320, MIN = 60e3;
  const STN = id => id ? ((S.SBY[id] || {}).court || id) : "Ailleurs";
  const PH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>';
  const COULEURS = ["#e3263a", "#7c3aed", "#0e9f6e", "#f08a24", "#1d6fe0", "#db2777", "#0891b2", "#65a30d"];
  const telH = f => "tel:+" + f.d;
  const hh = t => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  // ---------- numéros de tous les pays : indicatif proposé, ou numéro écrit avec « + » / « 00 »
  const PAYS = [["33", "🇫🇷 +33"], ["34", "🇪🇸 +34"], ["44", "🇬🇧 +44"], ["39", "🇮🇹 +39"], ["41", "🇨🇭 +41"], ["32", "🇧🇪 +32"], ["49", "🇩🇪 +49"], ["31", "🇳🇱 +31"], ["1", "🇺🇸 +1"]];
  let pays = "33";
  // numéro international en chiffres (E.164 sans « + »), ou null s'il n'est pas valable
  function e164(brut, ind) {
    let v = String(brut || "").replace(/[\s.\-()\/]/g, "");
    if (/^\+/.test(v)) v = v.slice(1); else if (/^00/.test(v)) v = v.slice(2); else v = ind + v.replace(/^0/, "");
    return /^[1-9]\d{7,14}$/.test(v) ? v : null;
  }
  const joli = d => { const p = PAYS.find(([c]) => d.startsWith(c) && c != "1") || (d[0] == "1" ? ["1"] : [d.slice(0, 2)]); return "+" + p[0] + " " + d.slice(p[0].length).replace(/(\d{2,3})(?=(\d{2,3})+$)/g, "$1 "); };
  const paysSel = id => `<select id="${id}" aria-label="Pays du numéro">${PAYS.map(([c, t]) => `<option value="${c}"${c == pays ? " selected" : ""}>${t}</option>`).join("")}</select>`;

  // ---------- état affiché (le même pour la démo et la vraie version)
  // ami : { id, nom, d (numéro en chiffres), tel (affiché), col, st (station ou null), ll ([lat, lon] ou null), t (heure de la position) }
  const E = { amis: [], recues: [], envoyees: [] };

  // ---------- partage de ma position, limité dans le temps
  let until = 0, shareK = null; try { until = +localStorage.getItem("amis-until") || 0; } catch (e) {}
  const sharing = () => until > Date.now();
  function setShare(k) {
    const d = new Date();
    shareK = k == "0" ? null : k;
    if (k == "0") until = 0;
    else if (k == "soir") { d.setHours(d.getHours() < 17 ? 17 : 23, d.getHours() < 17 ? 30 : 59, 0, 0); until = +d; }
    else until = Date.now() + (+k) * 3600e3;
    try { localStorage.setItem("amis-until", String(until)); } catch (e) {}
    if (until && !S.last) $("#locate").click();
    B.partage();
    S.toast(until ? `Tes amis te voient jusqu'à <b>${hh(until)}</b>. Le partage s'arrête tout seul.` : "Tu ne partages plus ta position.", 3500);
    draw(); sheet();
  }

  // ========== la démo : amis fictifs qui descendent (puis remontent) une piste de leur station
  function demo() {
    const now = Date.now();
    const f = (id, nom, n, col, st, vit, age, ll) => ({ id, nom, d: "3363998000" + n, tel: "06 39 98 00 0" + n, col, st, vit, t: now - age * MIN, ll: ll || null });
    E.amis = [f("lea", "Léa", 1, "#e3263a", "sfl", 9, 0), f("nico", "Nico", 2, "#7c3aed", "sfl", 12, 0), f("ines", "Inès", 3, "#0e9f6e", "sfl", 6, 0),
      f("hugo", "Hugo", 4, "#f08a24", "sfl", 0, 14), f("tom", "Tom", 5, "#1d6fe0", "valthorens", 10, 0, [45.2965, 6.5832]),
      f("sarah", "Sarah", 6, "#db2777", "valthorens", 7, 0, [45.2902, 6.5766]), f("max", "Max", 8, "#0891b2", "lesarcs", 0, 41, [45.5727, 6.8086])];
    E.recues = [f("camille", "Camille", 7, "#65a30d", "sfl", 8, 0)];
    const CENTRE = { sfl: [45.43, 6.40] };
    E.amis.forEach(a => { if (!a.ll) a.ll = CENTRE[a.st].slice(); });
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mx = lat => MZ * Math.cos(lat * Math.PI / 180);
    const seg = (p, i) => Math.hypot((p[i][0] - p[i - 1][0]) * MZ, (p[i][1] - p[i - 1][1]) * mx(p[i][0]));
    const len = p => { let d = 0; for (let i = 1; i < p.length; i++) d += seg(p, i); return d; };
    function at(p, d) {
      for (let i = 1; i < p.length; i++) { const s = seg(p, i); if (d <= s) { const k = s ? d / s : 0; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; } d -= s; }
      return p[p.length - 1].slice();
    }
    function place(a) {
      const ps = (S.D.pistes || []).filter(p => p.name && !p.area && p.pts.length > 3 && len(p.pts) > 700); if (!ps.length) return;
      const p = ps[Math.floor(rnd() * ps.length)];
      a.path = p.pts; a.L = len(p.pts); a.dd = rnd() * a.L; a.dir = 1; a.on = S.cur; a.ll = at(a.path, a.dd);
    }
    return {
      demo: true,
      connecte: () => true,
      pret: a => a.on == S.cur || a.st != S.cur,
      tick(dt) {
        E.amis.forEach(a => {
          if (a.st == S.cur && a.on != S.cur && S.D.box) place(a);
          if (a.vit && a.path && a.on == S.cur) {
            a.dd += a.dir * a.vit * dt;
            if (a.dd > a.L || a.dd < 0) { a.dir *= -1; a.dd = Math.max(0, Math.min(a.L, a.dd)); }
            a.ll = at(a.path, a.dd); a.t = Date.now();
          } else if (a.vit) a.t = Date.now();
        });
      },
      partage() {},
      async inviter(d) { E.envoyees.push({ id: "i" + Date.now(), tel: joli(d), d }); },
      async accepter(id) { const i = E.recues.findIndex(x => x.id == id), a = E.recues.splice(i, 1)[0]; a.t = Date.now(); a.ll = CENTRE.sfl.slice(); E.amis.push(a); this.tick(0); },
      async refuser(id) { E.recues = E.recues.filter(x => x.id != id); },
      async annuler(id) { E.envoyees = E.envoyees.filter(x => x.id != id); },
      async retirer(id) { E.amis = E.amis.filter(x => x.id != id); }
    };
  }

  // ========== la vraie version : Supabase (connexion par code SMS, règles d'accès entre amis)
  function reel() {
    let ses = null; try { ses = JSON.parse(localStorage.getItem("amis-ses") || "null"); } catch (e) {}
    const garde = s => { ses = s; try { s ? localStorage.setItem("amis-ses", JSON.stringify(s)) : localStorage.removeItem("amis-ses"); } catch (e) {} };
    const depuis = r => ({ at: r.access_token, rt: r.refresh_token, exp: Date.now() + (r.expires_in || 3600) * 1000, uid: r.user.id, tel: String(r.user.phone || "").replace(/\D/g, "") });
    async function brut(chemin, o) {
      o = o || {};
      const h = { apikey: CFG.key, "Content-Type": "application/json" };
      if (o.jeton !== false && ses) h.Authorization = "Bearer " + ses.at;
      if (o.prefer) h.Prefer = o.prefer;
      const r = await fetch(CFG.url + chemin, { method: o.method || "GET", headers: h, body: o.body ? JSON.stringify(o.body) : undefined });
      const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok) { const err = new Error((j && (j.msg || j.message || j.error_description || j.error)) || "Erreur " + r.status); err.status = r.status; throw err; }
      return j;
    }
    async function api(chemin, o) {
      if (ses && ses.exp - 60e3 < Date.now()) {
        try { garde(depuis(await brut("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: ses.rt }, jeton: false }))); }
        catch (e) { if (e.status == 400 || e.status == 401) { garde(null); sheet(); } throw e; }
      }
      return brut(chemin, o);
    }
    const rpc = (nom, body) => api("/rest/v1/rpc/" + nom, { method: "POST", body });
    let moi = null, dernierEnvoi = 0, dernierLu = 0, lecture = false;
    try { moi = JSON.parse(localStorage.getItem("amis-moi") || "null"); } catch (e) {}

    async function lire() {
      if (!ses || lecture) return; lecture = true; dernierLu = Date.now();
      try {
        const [dem, pos] = await Promise.all([api("/rest/v1/demandes?select=id,de,vers,vers_tel,statut"), api("/rest/v1/positions?select=*")]);
        const amisIds = dem.filter(x => x.statut == "acceptee").map(x => x.de == ses.uid ? x.vers : x.de).filter(Boolean);
        const recues = dem.filter(x => x.statut == "attente" && x.de != ses.uid && x.vers_tel == ses.tel);
        const ids = [...new Set(amisIds.concat(recues.map(x => x.de)))];
        const pr = ids.length ? await api(`/rest/v1/profils?select=id,prenom,couleur,tel&id=in.(${ids.join(",")})`) : [];
        const P = {}; pr.forEach(p => P[p.id] = p);
        const Q = {}; pos.forEach(p => Q[p.id] = p);
        E.amis = [...new Set(amisIds)].filter(id => P[id]).map(id => {
          const p = P[id], x = Q[id];
          return { id, nom: p.prenom, d: p.tel, tel: joli(p.tel), col: p.couleur, st: x ? x.station : null, ll: x ? [x.lat, x.lon] : null, t: x ? Date.parse(x.maj) : 0 };
        });
        E.recues = recues.filter(x => P[x.de]).map(x => ({ id: x.id, nom: P[x.de].prenom, d: P[x.de].tel, tel: joli(P[x.de].tel), col: P[x.de].couleur }));
        E.envoyees = dem.filter(x => x.statut == "attente" && x.de == ses.uid).map(x => ({ id: x.id, tel: joli(x.vers_tel), d: x.vers_tel }));
        draw(); if (S2.classList.contains("on") && !S2.contains(document.activeElement)) sheet();
      } catch (e) { if (e.status != 401) console.warn("amis", e.message); }
      lecture = false;
    }
    async function envoyer() {
      if (!ses) return;
      if (!sharing()) return;
      if (!S.last) return;
      dernierEnvoi = Date.now();
      const c = S.last.coords, ll = [c.latitude, c.longitude], dedans = S.D.box && S.nearest(ll).inside;
      try {
        await api("/rest/v1/positions", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
          body: { id: ses.uid, lat: ll[0], lon: ll[1], precision_m: Math.round(c.accuracy), station: dedans ? S.cur : null, maj: new Date().toISOString(), partage_jusqua: new Date(Math.min(until, Date.now() + 23.9 * 3600e3)).toISOString() } });
      } catch (e) { console.warn("amis", e.message); }
    }
    const effacer = () => ses && api("/rest/v1/positions?id=eq." + ses.uid, { method: "DELETE" }).catch(() => {});
    let finVue = until;
    return {
      demo: false,
      connecte: () => !!ses,
      moi: () => moi,
      pret: () => true,
      tick() {
        if (!ses) return;
        if (Date.now() - dernierLu > 15e3) lire();
        if (sharing() && Date.now() - dernierEnvoi > 30e3) envoyer();
        if (finVue && !sharing()) { finVue = 0; effacer(); }
      },
      partage() { finVue = until; dernierEnvoi = 0; if (!sharing()) effacer(); else envoyer(); },
      async anonyme(d, prenom) {
        garde(depuis(await brut("/auth/v1/signup", { method: "POST", body: { data: {} }, jeton: false })));
        ses.tel = d; garde(ses);
        await this.profil(prenom);
      },
      async profil(prenom) {
        const ex = await api(`/rest/v1/profils?select=prenom,couleur&id=eq.${ses.uid}`);
        moi = ex[0] ? { prenom: ex[0].prenom, col: ex[0].couleur } : { prenom, col: COULEURS[Math.floor(Math.random() * COULEURS.length)] };
        if (prenom) moi.prenom = prenom;
        await api("/rest/v1/profils", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { id: ses.uid, prenom: moi.prenom, couleur: moi.col, tel: ses.tel } });
        try { localStorage.setItem("amis-moi", JSON.stringify(moi)); } catch (e) {}
        await lire();
      },
      async lien() { return "https://360data.fr/station.html?amis=1&inv=" + (await rpc("creer_invitation", {})); },
      async rejoindre(c) { const n = await rpc("rejoindre", { code: c }); await lire(); return n; },
      async code(d) { await brut("/auth/v1/otp", { method: "POST", body: { phone: "+" + d }, jeton: false }); },
      async valider(d, code, prenom) {
        garde(depuis(await brut("/auth/v1/verify", { method: "POST", body: { type: "sms", phone: "+" + d, token: code }, jeton: false })));
        await this.profil(prenom);
      },
      async deconnecter() { await effacer(); garde(null); moi = null; E.amis = []; E.recues = []; E.envoyees = []; try { localStorage.removeItem("amis-moi"); } catch (e) {} },
      async supprimer() { await rpc("supprimer_mon_compte", {}); garde(null); moi = null; E.amis = []; E.recues = []; E.envoyees = []; try { localStorage.removeItem("amis-moi"); } catch (e) {} },
      async inviter(d) { await rpc("inviter", { tel: d }); await lire(); },
      async accepter(id) { await rpc("accepter", { demande: +id }); await lire(); },
      async refuser(id) { await api("/rest/v1/demandes?id=eq." + (+id), { method: "DELETE" }); await lire(); },
      async annuler(id) { await api("/rest/v1/demandes?id=eq." + (+id), { method: "DELETE" }); await lire(); },
      async retirer(id) { await rpc("retirer", { ami: id }); await lire(); }
    };
  }

  const B = DEMO_ON ? demo() : reel();
  const NON_BRANCHE = !DEMO_ON && !CFG.url;

  // ---------- textes
  function vu(t) { if (!t) return "ne partage pas sa position"; const m = Math.round((Date.now() - t) / MIN); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; }
  const vieux = f => !f.t || Date.now() - f.t > 10 * MIN;
  function ou(f) {
    if (!f.ll) return "position non partagée";
    if (f.st != S.cur || !S.D.box) return STN(f.st);
    const n = S.nearest(f.ll), bits = [];
    if (n.piste && n.pd < 250) bits.push("piste " + n.piste.name);
    else if (n.lift && n.ld < 400) bits.push(n.lift.n || "remontée");
    else bits.push("hors des pistes connues");
    return STN(f.st) + " · " + bits.join("");
  }
  const ini = n => String(n || "?").slice(0, 1).toUpperCase();
  const visibles = () => E.amis.filter(f => f.ll && B.pret(f));

  // ---------- styles
  const css = document.createElement("style");
  css.textContent = `
#amisBtn{position:fixed;right:12px;bottom:calc(214px + env(safe-area-inset-bottom));z-index:1000;height:46px;padding:0 15px 0 12px;border-radius:23px;border:1px solid var(--line);background:var(--pnl);color:var(--tx);display:flex;align-items:center;gap:8px;font:inherit;font-size:15px;font-weight:800;box-shadow:0 4px 14px #0003;cursor:pointer}
#amisBtn .fc{display:flex}#amisBtn .fc i{width:22px;height:22px;border-radius:50%;border:2px solid var(--pnl);margin-left:-7px;color:#fff;font-size:11px;font-style:normal;display:flex;align-items:center;justify-content:center}#amisBtn .fc i:first-child{margin-left:0}
#amisBtn .sh{width:9px;height:9px;border-radius:50%;background:#16a34a;box-shadow:0 0 0 3px #16a34a33}
body.wxon #amisBtn{bottom:calc(264px + env(safe-area-inset-bottom))}
@media (min-width:821px){#amisBtn,body.wxon #amisBtn{bottom:88px;right:452px}}
.ami{position:relative;width:34px;height:34px;border-radius:50%;background:var(--c);border:3px solid #fff;box-shadow:0 2px 8px #0006;color:#fff;font-weight:900;font-size:15px;display:flex;align-items:center;justify-content:center;transform:translate(-50%,-50%)}
.ami span{position:absolute;top:34px;left:50%;transform:translateX(-50%);background:#fffffff0;color:#111;font-size:11.5px;font-weight:800;padding:0 6px;border-radius:8px;white-space:nowrap;box-shadow:0 1px 3px #0004}
.ami.old{filter:grayscale(.85);opacity:.75}.ami.old span::after{content:" · " attr(data-vu);font-weight:600;color:#555}
.ami.live::before{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px solid var(--c);animation:amiP 2s infinite}
@keyframes amiP{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.9);opacity:0}}
.amiG,.amiSt{transform:translate(-50%,-50%);line-height:1.15;display:inline-flex;align-items:center;gap:7px;background:var(--pnl);color:var(--tx);border:2px solid var(--acc);border-radius:18px;padding:4px 10px 4px 5px;font-size:13px;font-weight:800;white-space:nowrap;box-shadow:0 3px 12px #0005;cursor:pointer}
.amiG .fc,.amiSt .fc{display:flex}.amiG .fc i,.amiSt .fc i{width:22px;height:22px;border-radius:50%;border:2px solid var(--pnl);margin-left:-7px;color:#fff;font-size:11px;font-style:normal;display:flex;align-items:center;justify-content:center}.amiG .fc i:first-child,.amiSt .fc i:first-child{margin-left:0}
.amiSt small{display:block;font-weight:600;color:var(--mut);font-size:11.5px}.amiSt.me{border-color:#2f8cff}
.amiPop b{font-size:16px}.amiPop small{display:block;color:var(--mut);margin:2px 0 8px}
a.amiCall{display:flex;align-items:center;justify-content:center;gap:8px;background:#16a34a;color:#fff!important;border-radius:12px;padding:10px 14px;font-weight:800;font-size:15px;text-decoration:none}
a.amiCall svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2}
#amisS{position:fixed;inset:0;z-index:2000;display:none;background:#000a;align-items:flex-end;justify-content:center}#amisS.on{display:flex}
#amisB{width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--panel);border:1px solid var(--line);border-bottom:0;border-radius:20px 20px 0 0;padding:16px 16px calc(18px + env(safe-area-inset-bottom));color:var(--tx)}
@media (min-width:821px){#amisS{align-items:center}#amisB{border-radius:20px;border-bottom:1px solid var(--line)}}
#amisB h2{margin:0 0 6px;font-size:21px;display:flex;align-items:center;justify-content:space-between}
#amisB h2 button{border:0;background:var(--btn);color:var(--mut);width:34px;height:34px;border-radius:50%;font-size:18px}
#amisB h3{font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:var(--mut);margin:16px 2px 6px}
.amDemo{font-size:12.5px;background:#ffe27a;color:#3b2a00;border-radius:10px;padding:7px 10px;margin:2px 0 8px}
.amShare{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:11px 12px}
.amShare p{margin:0 0 8px;font-size:14px}.amShare p small{display:block;color:var(--mut);font-size:12.5px;margin-top:2px}
.amSeg{display:flex;gap:6px}.amSeg button{flex:1;border:1px solid var(--line);background:var(--panel);color:var(--tx);border-radius:10px;padding:8px 4px;font:inherit;font-size:13.5px;font-weight:700}
.amSeg button.on{background:#16a34a;border-color:#16a34a;color:#fff}
.amR{display:flex;align-items:center;gap:10px;border:1px solid var(--line);background:var(--bg);border-radius:14px;padding:9px 10px;margin:6px 0}
.amR .av{flex:none;width:38px;height:38px;border-radius:50%;color:#fff;font-weight:900;display:flex;align-items:center;justify-content:center;font-size:16px}
.amR .av.old{filter:grayscale(.85);opacity:.7}
.amR .tx{flex:1;min-width:0;line-height:1.25}.amR .tx b{font-size:15px}.amR .tx small{display:block;color:var(--mut);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amR button,.amR a{flex:none;border:1px solid var(--line);background:var(--panel);color:var(--tx);border-radius:10px;padding:8px 10px;font:inherit;font-size:13px;font-weight:700;text-decoration:none;display:flex;align-items:center;gap:5px}
.amR a.c{background:#16a34a;border-color:#16a34a;color:#fff}.amR a.c svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.2}
.amR button.ok{background:#16a34a;border-color:#16a34a;color:#fff}
.amAdd{display:flex;gap:8px}.amAdd input{flex:1;min-width:0;font:inherit;font-size:16px;color:var(--tx);background:var(--bg);border:1.5px solid var(--line);border-radius:12px;padding:10px 12px}
.amAdd select{flex:none;font:inherit;font-size:15px;color:var(--tx);background:var(--bg);border:1.5px solid var(--line);border-radius:12px;padding:0 6px}
.amAdd button,.amBig{border:0;background:var(--acc);color:#fff;border-radius:12px;padding:10px 14px;font:inherit;font-weight:800;font-size:14.5px}
.amBig{display:block;width:100%;margin:10px 0 0;background:var(--btn);color:var(--tx);border:1px solid var(--line)}
.amNote{font-size:12.5px;color:var(--mut);margin:12px 2px 0;line-height:1.45}.amNote a{color:var(--tx)}
#amisTop{position:fixed;left:50%;top:calc(64px + env(safe-area-inset-top));transform:translateX(-50%);z-index:1001;display:none;align-items:center;gap:10px;background:var(--pnl);color:var(--tx);border:1px solid var(--line);border-radius:20px;padding:7px 8px 7px 14px;font-size:13.5px;font-weight:700;box-shadow:0 4px 14px #0003;white-space:nowrap}
#amisTop.on{display:flex}#amisTop button{border:0;background:var(--acc);color:#fff;border-radius:14px;padding:6px 11px;font:inherit;font-weight:800}
@media (max-width:560px){#amisTop{top:calc(104px + env(safe-area-inset-top))}}
#sosAmis h4{font-size:13px;color:var(--mut);margin:14px 2px 4px;font-weight:600}
.amOk{display:block;font-size:12.5px;color:var(--soft);line-height:1.45;margin:10px 2px 0}.amOk input{width:18px;height:18px;vertical-align:-4px;margin:0 6px 0 0}.amOk a{color:var(--tx)}
.amSm{margin:0 6px 6px 0;border:1px solid var(--line);background:var(--bg);color:var(--mut);border-radius:10px;padding:6px 10px;font:inherit;font-size:12.5px}
#amisBtn .nb{min-width:18px;height:18px;border-radius:9px;background:var(--red);color:#fff;font-size:11px;font-style:normal;display:flex;align-items:center;justify-content:center;padding:0 4px}
#toast a.tb{color:var(--tx)}
@media (prefers-reduced-motion:reduce){.ami.live::before{animation:none}}`;
  document.head.appendChild(css);

  // ---------- éléments
  const btn = document.createElement("button");
  btn.id = "amisBtn"; btn.type = "button"; btn.setAttribute("aria-label", "Mes amis sur les pistes");
  document.body.appendChild(btn);
  const S2 = document.createElement("div");
  S2.id = "amisS"; S2.setAttribute("role", "dialog"); S2.setAttribute("aria-modal", "true"); S2.setAttribute("aria-label", "Mes amis");
  S2.innerHTML = '<div id="amisB"></div>';
  document.body.appendChild(S2);
  const top = document.createElement("div");
  top.id = "amisTop"; document.body.appendChild(top);
  const sosBox = document.createElement("div"); sosBox.id = "sosAmis";
  const shareRow = document.querySelector("#sh .share"); if (shareRow) shareRow.after(sosBox);
  const byId = id => E.amis.find(f => f.id == id);

  // une action à la fois ; une erreur de la base s'affiche en clair
  let occupe = false;
  async function faire(fn, ok, ms) {
    if (occupe) return; occupe = true;
    try { await fn(); if (ok) S.toast(ok, ms || 3500); }
    catch (e) { S.toast(esc(e.message || "Pas de réseau. Réessaie dans un instant."), 5000); }
    occupe = false; draw(); sheet();
  }

  btn.onclick = () => { sheet(); S2.classList.add("on"); };
  S2.onclick = e => {
    if (e.target == S2 || e.target.closest("[data-x]")) { S2.classList.remove("on"); return; }
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const a = b.dataset.a, id = b.dataset.id;
    if (a == "share") setShare(b.dataset.v);
    else if (a == "voir") { S2.classList.remove("on"); voir(byId(id)); }
    else if (a == "alpes") { S2.classList.remove("on"); alpes(true); }
    else if (a == "ok") { const f = E.recues.find(x => x.id == id); faire(() => B.accepter(id), `<b>${esc(f ? f.nom : "")}</b> et toi vous voyez maintenant sur la carte.`); }
    else if (a == "non") faire(() => B.refuser(id));
    else if (a == "retirer") { const f = byId(id); if (f && confirm(`Retirer ${f.nom} de tes amis ? Vous ne vous verrez plus.`)) faire(() => B.retirer(id)); }
    else if (a == "add") ajout();
    else if (a == "annul") faire(() => B.annuler(id));
    else if (a == "code") demanderCode();
    else if (a == "lien") partagerLien();
    else if (a == "valider") validerCode();
    else if (a == "retour") { login.etape = "tel"; sheet(); }
    else if (a == "deco") { if (confirm("Te déconnecter ? Ta position ne sera plus partagée.")) { until = 0; try { localStorage.removeItem("amis-until"); } catch (er) {} faire(() => B.deconnecter()); } }
    else if (a == "suppr") { if (confirm("Supprimer ton compte ? Ton numéro, tes amis et ta position seront effacés pour de bon.")) { until = 0; try { localStorage.removeItem("amis-until"); } catch (er) {} faire(() => B.supprimer(), "Ton compte est supprimé."); } }
  };
  S2.addEventListener("keydown", e => {
    if (e.key != "Enter") return;
    if (e.target.id == "lgNom") $("#lgTel").focus(); else if (e.target.id == "amTel") ajout(); else if (e.target.id == "lgTel") demanderCode(); else if (e.target.id == "lgCode") validerCode();
  });
  addEventListener("keydown", e => { if (e.key == "Escape") S2.classList.remove("on"); });

  function ajout() {
    pays = ($("#amPays") || {}).value || pays;
    const d = e164($("#amTel").value, pays);
    if (!d) { S.toast("Ce numéro n'a pas l'air valable. Choisis le pays, puis écris le numéro, par exemple 6 12 34 56 78.", 4000); return; }
    if (E.envoyees.some(x => x.d == d) || E.amis.some(x => x.d == d)) { S.toast("Déjà invité.", 2000); return; }
    const sms = `sms:+${d}?&body=${encodeURIComponent("Je t'ai ajouté sur 360 data pour qu'on se retrouve sur les pistes. Ouvre ce lien et connecte-toi avec ton numéro : https://360data.fr/station.html?amis=1")}`;
    faire(() => B.inviter(d), `Invitation enregistrée pour le <b>${esc(joli(d))}</b>. Vous vous verrez quand il ou elle aura accepté.` +
      (B.demo ? "" : `<a class="tb" href="${sms}" style="text-decoration:none;display:block;text-align:center">✉️ Le prévenir par SMS</a>`), B.demo ? 4000 : 10000);
  }

  // ---------- connexion par code SMS (vraie version)
  const login = { etape: "tel", d: "", prenom: "" };
  function demanderCode() {
    if (!CFG.sms) { entrer(); return; }
    const prenom = ($("#lgNom").value || "").trim(), d = e164($("#lgTel").value, ($("#lgPays") || {}).value || pays);
    if (!prenom) { S.toast("Écris ton prénom : c'est ce que tes amis verront.", 3000); return; }
    if (!d) { S.toast("Ce numéro n'a pas l'air valable.", 3000); return; }
    login.prenom = prenom.slice(0, 30); login.d = d;
    faire(async () => { await B.code(d); login.etape = "code"; }, `Code envoyé par SMS au <b>${esc(joli(d))}</b>.`);
  }
  function validerCode() {
    const c = ($("#lgCode").value || "").replace(/\D/g, "");
    if (c.length < 4) { S.toast("Écris le code reçu par SMS.", 3000); return; }
    faire(async () => { await B.valider(login.d, c, login.prenom); login.etape = "tel"; }, "Bienvenue ! Invite tes amis avec leur numéro.");
  }
  // version gratuite : pas de code, le numéro sert seulement à être appelé par tes amis
  function entrer() {
    const prenom = ($("#lgNom").value || "").trim(), d = e164($("#lgTel").value, ($("#lgPays") || {}).value || pays);
    if (!prenom) { S.toast("Écris ton prénom : c'est ce que tes amis verront.", 3000); return; }
    if (!d) { S.toast("Ce numéro n'a pas l'air valable : tes amis s'en servent pour t'appeler.", 3500); return; }
    login.prenom = prenom.slice(0, 30);
    faire(async () => { await B.anonyme(d, login.prenom); await rejoindreInvite(); }, invite ? null : "Bienvenue ! Envoie ton lien d'invitation à tes amis.");
  }
  async function rejoindreInvite() {
    if (!invite || !B.connecte() || B.demo) return;
    const c = invite; invite = null; try { localStorage.removeItem("amis-inv"); } catch (e) {}
    try { const n = await B.rejoindre(c); S.toast(`Toi et <b>${esc(n || "ton ami")}</b> êtes amis : vous vous voyez sur la carte quand vous partagez.`, 5000); }
    catch (e) { S.toast(esc(e.message), 5000); }
    draw(); sheet();
  }
  async function partagerLien() {
    let url; try { url = await B.lien(); } catch (e) { S.toast(esc(e.message), 4000); return; }
    const texte = "Retrouve-moi sur les pistes avec 360 data : ouvre ce lien pour qu'on se voie sur la carte.";
    if (navigator.share) { try { await navigator.share({ title: "360 data · Mes amis", text: texte, url }); return; } catch (e) { if (e.name == "AbortError") return; } }
    try { await navigator.clipboard.writeText(texte + " " + url); S.toast("Lien copié : colle-le dans un message à tes amis.", 4000); }
    catch (e) { S.toast(`Envoie ce lien à tes amis :<br><small style="word-break:break-all">${esc(url)}</small>`, 15000); }
  }
  function connexion() {
    const bandeau = invite ? `<div class="amDemo" style="background:#d9f2e3;color:#0b4d2c">Un ami t'invite ! Crée ton profil pour le retrouver sur la carte.</div>` : "";
    if (login.etape == "code") return `<p class="amNote" style="margin-top:4px">Code envoyé au <b>${esc(joli(login.d))}</b>.</p>
<div class="amAdd"><input id="lgCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Code reçu par SMS" aria-label="Code reçu par SMS"><button data-a="valider">Valider</button></div>
<button class="amBig" data-a="retour">Changer de numéro</button>`;
    return bandeau + `<p class="amNote" style="margin-top:4px">${CFG.sms ? "Pour voir tes amis sur les pistes et qu'ils te voient, crée ton compte avec ton numéro de portable. Tu recevras un code par SMS." : "Pour voir tes amis sur les pistes et qu'ils te voient, crée ton profil. Ton numéro sert à ce que tes amis puissent t'appeler d'un geste."}</p>
<div class="amAdd" style="margin:10px 0"><input id="lgNom" type="text" autocomplete="given-name" enterkeyhint="next" maxlength="30" placeholder="Ton prénom" aria-label="Ton prénom" value="${esc(login.prenom)}"></div>
<div class="amAdd">${paysSel("lgPays")}<input id="lgTel" type="tel" inputmode="tel" autocomplete="tel" placeholder="6 12 34 56 78" aria-label="Ton numéro de portable"></div>
<p class="amOk">En continuant, tu acceptes que 360 data garde ton prénom et ton numéro, et ta position seulement quand tu choisis de la partager (effacée au bout de 24 h). Tes amis voient ton prénom, ton numéro et cette position. <a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a></p>
<button class="amBig" data-a="code" style="background:var(--acc);color:#fff;border:0">${CFG.sms ? "Recevoir le code par SMS" : "C'est parti"}</button>`;
  }

  function fc(list) { return '<span class="fc">' + list.slice(0, 4).map(f => `<i style="background:${f.col}${vieux(f) ? ";filter:grayscale(.85);opacity:.7" : ""}">${esc(ini(f.nom))}</i>`).join("") + "</span>"; }
  function btnUi() {
    const live = E.amis.filter(f => !vieux(f));
    btn.innerHTML = (E.amis.length ? fc(E.amis) : "👥 ") + `Amis${live.length ? " · " + live.length : ""}` + (sharing() ? '<i class="sh" title="Tu partages ta position"></i>' : "") + (E.recues.length ? `<i class="nb">${E.recues.length}</i>` : "");
  }

  // ---------- la fiche « Mes amis »
  function row(f) {
    const ici = f.ll && f.st == S.cur;
    return `<div class="amR"><span class="av${vieux(f) ? " old" : ""}" style="background:${f.col}">${esc(ini(f.nom))}</span>
<span class="tx"><b>${esc(f.nom)}</b><small>${esc(ici ? ou(f).replace(STN(f.st) + " · ", "") : ou(f))}</small><small>${f.t ? vu(f.t) : esc(f.tel)}</small></span>
${f.ll ? `<button data-a="voir" data-id="${f.id}">${ici ? "Voir" : "Y aller"}</button>` : ""}<a class="c" href="${telH(f)}" aria-label="Appeler ${esc(f.nom)}">${PH}Appeler</a></div>`;
  }
  function sheet() {
    let h = `<h2><span>Mes amis</span><button data-x aria-label="Fermer">×</button></h2>`;
    if (B.demo) h += `<div class="amDemo"><b>Démo</b> : ces amis sont fictifs et bougent tout seuls. Rien n'est envoyé. Leurs numéros n'appellent personne.</div>`;
    if (NON_BRANCHE) { $("#amisB").innerHTML = h + `<p class="amNote">La fonction Amis n'est pas encore branchée. Reviens bientôt !</p>`; btnUi(); return; }
    if (!B.connecte()) { $("#amisB").innerHTML = h + connexion(); btnUi(); return; }
    const ici = E.amis.filter(f => f.ll && f.st == S.cur), ail = E.amis.filter(f => !(f.ll && f.st == S.cur));
    const seg = [["0", "Non"], ["1", "1 h"], ["3", "3 h"], ["soir", "Ce soir"]];
    h += `<div class="amShare"><p>${sharing() ? `<b>Tes amis te voient</b> jusqu'à ${hh(until)}` : "<b>Tes amis ne te voient pas</b>"}<small>Seuls tes amis acceptés voient ta position, et seulement pendant la durée choisie, quand 360 data est ouvert.</small></p>
<div class="amSeg">${seg.map(([v, t]) => `<button data-a="share" data-v="${v}">${t}</button>`).join("")}</div></div>`;
    if (E.recues.length) h += `<h3>Demandes reçues</h3>` + E.recues.map(f => `<div class="amR"><span class="av" style="background:${f.col}">${esc(ini(f.nom))}</span><span class="tx"><b>${esc(f.nom)}</b><small>${esc(f.tel)}</small></span><button class="ok" data-a="ok" data-id="${f.id}">Accepter</button><button data-a="non" data-id="${f.id}">Refuser</button></div>`).join("");
    if (ici.length) h += `<h3>À ${esc(STN(S.cur))}</h3>` + ici.map(row).join("");
    if (ail.length) h += `<h3>${ici.length ? "Ailleurs" : "Tes amis"}</h3>` + ail.map(row).join("");
    if (!E.amis.length) h += `<p class="amNote">Pas encore d'amis : invite-les avec leur numéro ci-dessous.</p>`;
    if (E.amis.some(f => f.ll)) h += `<button class="amBig" data-a="alpes">🗺️ Voir tous mes amis sur la carte des Alpes</button>`;
    h += `<h3>Ajouter des amis</h3>`;
    if (!B.demo) h += `<button class="amBig" data-a="lien" style="background:var(--acc);color:#fff;border:0;margin-top:0">🔗 Envoyer mon lien d'invitation</button><p class="amNote" style="margin:6px 2px 10px">Envoie-le par SMS, WhatsApp ou dans ton groupe. Chaque ami qui l'ouvre devient ton ami. Valable 7 jours.</p>`;
    if (B.demo || CFG.sms) h += `<div class="amAdd">${paysSel("amPays")}<input id="amTel" type="tel" inputmode="tel" autocomplete="tel" placeholder="6 12 34 56 78" aria-label="Numéro de portable de ton ami"><button data-a="add">Inviter</button></div>`;
    h += E.envoyees.map(x => `<div class="amR"><span class="av" style="background:#8a94a0">?</span><span class="tx"><b>${esc(x.tel)}</b><small>Invitation envoyée · en attente</small></span><button data-a="annul" data-id="${x.id}">Annuler</button></div>`).join("");
    if (E.amis.length) h += `<h3>Gérer</h3>` + E.amis.map(f => `<button class="amSm" data-a="retirer" data-id="${f.id}">Retirer ${esc(f.nom)}</button>`).join("");
    if (!B.demo) { const m = B.moi(); h += `<h3>Mon compte</h3><p class="amNote" style="margin:0 2px 6px">${m ? `Connecté en tant que <b>${esc(m.prenom)}</b>.` : ""}</p><button class="amSm" data-a="deco">Me déconnecter</button><button class="amSm" data-a="suppr">Supprimer mon compte</button>`; }
    h += `<p class="amNote">Tous les pays : choisis l'indicatif, ou écris le numéro avec « + » (ex. +34 612 345 678). Ton ami doit accepter (ou ouvrir ton lien) pour que vous vous voyiez. Si vous n'êtes pas amis, personne ne te voit. Les positions sont effacées au bout de 24 h. Le partage ne marche que quand 360 data est ouvert sur ton téléphone. 360 data n'est pas un service de secours : en urgence, utilise le bouton <b>Secours</b>.</p>`;
    const tel = $("#amTel"), garde = tel && document.activeElement == tel ? tel.value : null;
    $("#amisB").innerHTML = h;
    if (garde != null) { $("#amTel").value = garde; }
    document.querySelectorAll(".amSeg button").forEach(b => b.classList.toggle("on", b.dataset.v == "0" ? !sharing() : b.dataset.v == shareK));
    btnUi();
  }

  // ---------- la carte
  map.createPane("amisPane").style.zIndex = 650;   // au-dessus des noms de villages, sous les bulles
  const lay = L.layerGroup().addTo(map);
  const mk = {};
  let alpesOn = false;
  function popup(f) {
    return `<div class="amiPop"><b>${esc(f.nom)}</b><small>${esc(ou(f))} · ${vu(f.t)}</small><a class="amiCall" href="${telH(f)}">${PH}Appeler ${esc(f.nom)}</a></div>`;
  }
  function draw() {
    btnUi();
    const z = map.getZoom();
    if (alpesOn) { drawAlpes(); return; }
    const ici = visibles().filter(f => f.st == S.cur);
    const groupe = z <= 13 && ici.length > 1;
    // amis un par un (de près) ou regroupés (de loin)
    Object.keys(mk).forEach(k => { if (groupe || !ici.some(f => f.id == k)) { lay.removeLayer(mk[k]); delete mk[k]; } });
    if (groupe) {
      if (!mk._g) {
        mk._g = L.marker(ici[0].ll, { pane: "amisPane", keyboard: false }).addTo(lay);
        mk._g.on("click", () => map.flyToBounds(L.latLngBounds(visibles().filter(f => f.st == S.cur).map(f => f.ll)).pad(0.3), { maxZoom: 16, duration: .8 }));
      }
      mk._g.setLatLng(L.latLngBounds(ici.map(f => f.ll)).getCenter());
      mk._g.setIcon(L.divIcon({ className: "", iconSize: [0, 0], html: `<span class="amiG">${fc(ici)}${ici.length} amis ici</span>` }));
      return;
    }
    if (mk._g) { lay.removeLayer(mk._g); delete mk._g; }
    ici.forEach(f => {
      const cls = "ami" + (vieux(f) ? " old" : " live");
      const html = `<div class="${cls}" style="--c:${f.col}" data-vu="${esc(vu(f.t))}">${esc(ini(f.nom))}<span>${esc(f.nom)}</span></div>`;
      if (!mk[f.id]) {
        mk[f.id] = L.marker(f.ll, { pane: "amisPane", icon: L.divIcon({ className: "", iconSize: [0, 0], html }), bubblingMouseEvents: false }).addTo(lay);
        mk[f.id].bindPopup(() => popup(byId(f.id) || f), { autoPan: false }); mk[f.id]._h = html;
      } else {
        mk[f.id].setLatLng(f.ll);
        if (mk[f.id]._h != html) { mk[f.id].setIcon(L.divIcon({ className: "", iconSize: [0, 0], html })); mk[f.id]._h = html; }
        if (mk[f.id].isPopupOpen()) mk[f.id].setPopupContent(popup(f));
      }
    });
  }

  // ---------- vue des Alpes : une pastille par station où sont tes amis
  let centres = {};
  function drawAlpes() {
    lay.clearLayers(); Object.keys(mk).forEach(k => delete mk[k]);
    const par = {}; centres = {};
    visibles().forEach(f => { const k = f.st || "_" + f.id; (par[k] = par[k] || []).push(f); });
    Object.keys(par).forEach(k => {
      const fs = par[k], c = L.latLngBounds(fs.map(f => f.ll)).getCenter(), st = fs[0].st;
      if (st) centres[st] = c;
      const m = L.marker(c, { pane: "amisPane", icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<span class="amiSt">${fc(fs)}<span>${esc(STN(st))}<small>${fs.length > 2 ? fs.length + " amis" : fs.map(f => esc(f.nom)).join(", ")}</small></span></span>` }) }).addTo(lay);
      if (st) m.on("click", () => sortir(st)); else m.bindPopup(() => popup(fs[0]));
    });
    if (S.last) {
      const ll = [S.last.coords.latitude, S.last.coords.longitude];
      L.marker(ll, { pane: "amisPane", icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<span class="amiSt me">📍 Toi</span>' }), interactive: false }).addTo(lay);
    }
  }
  function alpes(fit) {
    if (!alpesOn) {
      alpesOn = true; map.setMaxBounds(null); map.setMinZoom(6);
      top.innerHTML = `Tous tes amis <button type="button">Revenir à ${esc(STN(S.cur))}</button>`;
      top.querySelector("button").onclick = () => sortir(S.cur);
      top.classList.add("on");
    }
    drawAlpes();
    if (fit) {
      const pts = visibles().map(f => f.ll); if (S.last) pts.push([S.last.coords.latitude, S.last.coords.longitude]);
      if (!pts.length) pts.push(map.getCenter());
      map.flyToBounds(L.latLngBounds(pts), { maxZoom: 8, duration: 1, paddingTopLeft: [90, 170], paddingBottomRight: [90, 340] });
    }
  }
  // retour à une station : on ignore les zooms intermédiaires, sinon on repartirait aussitôt en vue des Alpes
  let calme = false;
  function quitterAlpes() { alpesOn = false; top.classList.remove("on"); lay.clearLayers(); calme = true; setTimeout(() => { calme = false; map.setMinZoom(9); }, 4000); }
  // le zoom minimal revient une fois la station affichée (le changer avant lancerait un zoom animé qui arrive après)
  const pose = () => { map.setMinZoom(9); calme = false; };
  function sortir(id) {
    quitterAlpes();
    S.loadStation(id, { then: () => { pose(); B.tick(0); draw(); } });
  }
  function voir(f) {
    if (!f || !f.ll) return;
    if (!f.st) { alpes(false); map.flyTo(f.ll, 12, { duration: .8 }); return; }
    const go = () => { pose(); B.tick(0); draw(); map.flyTo(f.ll, 16, { duration: .8 }); setTimeout(() => mk[f.id] && mk[f.id].openPopup(), 900); };
    const depuisAlpes = alpesOn;
    if (alpesOn) quitterAlpes();
    if (f.st != S.cur || depuisAlpes) S.loadStation(f.st, { then: go }); else go();
  }
  // dézoomer au-delà de la station : on passe à la vue des Alpes
  map.setMinZoom(9);
  map.on("zoomend", () => {
    if (calme) return;
    if (!alpesOn && map.getZoom() <= 9) alpes(true);
    else if (alpesOn && map.getZoom() >= 13) {
      // en zoomant sur une station depuis la vue des Alpes, on y revient
      const c = map.getCenter(), id = Object.keys(centres).find(k => map.getBounds().contains(centres[k]) && centres[k].distanceTo(c) < 15000);
      if (id) sortir(id);
    } else draw();
  });

  // ---------- Secours : appeler un ami en plus des secours
  function sosFill() {
    const fs = E.amis.slice().sort((a, b) => (b.st == S.cur) - (a.st == S.cur) || b.t - a.t);
    sosBox.innerHTML = fs.length ? `<h4>Ou appeler un ami :</h4>` + fs.map(f => `<div class="amR"><span class="av${vieux(f) ? " old" : ""}" style="background:${f.col}">${esc(ini(f.nom))}</span><span class="tx"><b>${esc(f.nom)}</b><small>${f.ll ? vu(f.t) + " · " + esc(ou(f)) : esc(f.tel)}</small></span><a class="c" href="${telH(f)}">${PH}Appeler</a></div>`).join("") : "";
  }
  $("#sos").addEventListener("click", sosFill);

  // ---------- boucle : toutes les 2 s (vraie version : lecture des amis toutes les 15 s, envoi de ma position toutes les 30 s)
  let lastT = Date.now(), lastCur = null;
  setInterval(() => {
    if (document.hidden) return;
    const t = Date.now(), dt = Math.min(5, (t - lastT) / 1000); lastT = t;
    if (S.cur != lastCur) { lastCur = S.cur; if (!alpesOn) { lay.clearLayers(); Object.keys(mk).forEach(k => delete mk[k]); } }
    if (!sharing() && shareK) shareK = null;
    B.tick(dt); draw();
    if (S2.classList.contains("on") && !S2.contains(document.activeElement)) sheet();
  }, 2000);
  // retour sur l'appli : on relit et on renvoie la position tout de suite
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { B.partage && sharing() && B.partage(); B.tick(0); } });
  B.tick(0); draw();
  if (invite && !B.demo && !NON_BRANCHE) { if (B.connecte()) rejoindreInvite(); else { sheet(); S2.classList.add("on"); } }
  if (B.demo) S.toast("<b>Démo Amis</b> : touche <b>Amis</b> à droite. Dézoome pour voir tes amis des autres stations.", 6000);
})();
