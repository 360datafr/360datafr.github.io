/* 360 data · Mes amis sur les pistes (MAQUETTE).
   Invisible pour le public : s'active avec station.html?amis=demo (gardé sur le téléphone), se coupe avec ?amis=off.
   Les amis sont fictifs et simulés dans le navigateur : rien n'est envoyé nulle part.
   Leurs numéros (06 39 98 …) sont réservés par l'ARCEP aux œuvres de fiction : ils ne sonnent chez personne.
   La vraie version remplacera l'objet DEMO par des appels à la base (voir amis/README.md). */
(function () {
  "use strict";
  const q = new URLSearchParams(location.search).get("amis");
  try { if (q == "off") localStorage.removeItem("amis"); else if (q) localStorage.setItem("amis", q); } catch (e) {}
  let mode = q && q != "off" ? q : null;
  try { mode = mode || localStorage.getItem("amis"); } catch (e) {}
  const S = window.__st;
  if (mode != "demo" || !S || !window.L) return;

  const map = S.map, $ = s => document.querySelector(s), esc = S.esc;
  const MZ = 111320, MIN = 60e3;
  const STN = id => (S.SBY[id] || {}).court || id;
  const PH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>';
  const telH = t => "+33" + t.replace(/\D/g, "").replace(/^0/, "");

  // ---------- les données de la démo (dans la vraie version : la base, filtrée par les règles d'accès)
  const now = Date.now();
  const DEMO = {
    amis: [
      { id: "lea", nom: "Léa", tel: "06 39 98 00 01", col: "#e3263a", st: "sfl", vit: 9, t: now },
      { id: "nico", nom: "Nico", tel: "06 39 98 00 02", col: "#7c3aed", st: "sfl", vit: 12, t: now },
      { id: "ines", nom: "Inès", tel: "06 39 98 00 03", col: "#0e9f6e", st: "sfl", vit: 6, t: now },
      { id: "hugo", nom: "Hugo", tel: "06 39 98 00 04", col: "#f08a24", st: "sfl", vit: 0, t: now - 14 * MIN },
      { id: "tom", nom: "Tom", tel: "06 39 98 00 05", col: "#1d6fe0", st: "valthorens", vit: 10, t: now, ll: [45.2965, 6.5832] },
      { id: "sarah", nom: "Sarah", tel: "06 39 98 00 06", col: "#db2777", st: "valthorens", vit: 7, t: now, ll: [45.2902, 6.5766] },
      { id: "max", nom: "Max", tel: "06 39 98 00 08", col: "#0891b2", st: "lesarcs", vit: 0, t: now - 41 * MIN, ll: [45.5727, 6.8086] }
    ],
    recues: [{ id: "camille", nom: "Camille", tel: "06 39 98 00 07", col: "#65a30d", st: "sfl", vit: 8 }],
    envoyees: []
  };
  const CENTRE = { sfl: [45.43, 6.40], valthorens: [45.29, 6.58], lesarcs: [45.57, 6.81] };
  DEMO.amis.forEach(f => { if (!f.ll) f.ll = CENTRE[f.st].slice(); });

  // ---------- simulation : chaque ami descend (puis remonte) une piste de sa station
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mx = lat => MZ * Math.cos(lat * Math.PI / 180);
  function len(p) { let d = 0; for (let i = 1; i < p.length; i++) d += Math.hypot((p[i][0] - p[i - 1][0]) * MZ, (p[i][1] - p[i - 1][1]) * mx(p[i][0])); return d; }
  function at(p, d) {
    for (let i = 1; i < p.length; i++) {
      const s = Math.hypot((p[i][0] - p[i - 1][0]) * MZ, (p[i][1] - p[i - 1][1]) * mx(p[i][0]));
      if (d <= s) { const k = s ? d / s : 0; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; }
      d -= s;
    }
    return p[p.length - 1].slice();
  }
  function pistesLongues() { return (S.D.pistes || []).filter(p => p.name && !p.area && p.pts.length > 3 && len(p.pts) > 700); }
  function place(f) {
    const ps = pistesLongues(); if (!ps.length) return;
    const p = ps[Math.floor(rnd() * ps.length)];
    f.path = p.pts; f.L = len(p.pts); f.d = rnd() * f.L; f.dir = 1; f.on = S.cur; f.ll = at(f.path, f.d);
  }
  function step(dt) {
    DEMO.amis.forEach(f => {
      if (f.st == S.cur && f.on != S.cur && S.D.box) place(f);
      if (f.vit && f.path && f.on == S.cur) {
        f.d += f.dir * f.vit * dt;
        if (f.d > f.L || f.d < 0) { f.dir *= -1; f.d = Math.max(0, Math.min(f.L, f.d)); }
        f.ll = at(f.path, f.d); f.t = Date.now();
      } else if (f.vit) f.t = Date.now();
    });
  }

  // ---------- partage de ma position (dans la vraie version : envoi à la base toutes les 30 s, effacé après 24 h)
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
    S.toast(until ? `Tes amis te voient jusqu'à <b>${hh(until)}</b>. Le partage s'arrête tout seul.` : "Tu ne partages plus ta position.", 3500);
    draw(); sheet();
  }
  const hh = t => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  // ---------- textes
  function vu(t) { const m = Math.round((Date.now() - t) / MIN); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; }
  const vieux = f => Date.now() - f.t > 10 * MIN;
  function ou(f) {
    if (f.st != S.cur || !S.D.box) return STN(f.st);
    const n = S.nearest(f.ll), bits = [];
    if (n.piste && n.pd < 250) bits.push("piste " + n.piste.name);
    else if (n.lift && n.ld < 400) bits.push(n.lift.n || "remontée");
    else bits.push("hors des pistes connues");
    return STN(f.st) + " · " + bits.join("");
  }
  const ini = n => n.slice(0, 1).toUpperCase();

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

  btn.onclick = () => { sheet(); S2.classList.add("on"); };
  S2.onclick = e => {
    if (e.target == S2 || e.target.closest("[data-x]")) { S2.classList.remove("on"); return; }
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const a = b.dataset.a, id = b.dataset.id;
    if (a == "share") setShare(b.dataset.v);
    else if (a == "voir") { S2.classList.remove("on"); voir(byId(id)); }
    else if (a == "alpes") { S2.classList.remove("on"); alpes(true); }
    else if (a == "ok") { const i = DEMO.recues.findIndex(x => x.id == id), f = DEMO.recues.splice(i, 1)[0]; f.t = Date.now(); f.ll = CENTRE[f.st].slice(); DEMO.amis.push(f); S.toast(`<b>${esc(f.nom)}</b> et toi vous voyez maintenant sur la carte.`, 3000); step(0); draw(); sheet(); }
    else if (a == "non") { DEMO.recues = DEMO.recues.filter(x => x.id != id); sheet(); }
    else if (a == "retirer") { const f = byId(id); if (confirm(`Retirer ${f.nom} de tes amis ? Vous ne vous verrez plus.`)) { DEMO.amis = DEMO.amis.filter(x => x.id != id); draw(); sheet(); } }
    else if (a == "add") ajout();
    else if (a == "annul") { DEMO.envoyees = DEMO.envoyees.filter(x => x.id != id); sheet(); }
  };
  S2.addEventListener("keydown", e => { if (e.key == "Enter" && e.target.id == "amTel") ajout(); });
  addEventListener("keydown", e => { if (e.key == "Escape") S2.classList.remove("on"); });
  const byId = id => DEMO.amis.find(f => f.id == id);

  // indicatifs proposés ; un numéro écrit avec « + » ou « 00 » passe tel quel (tous les pays)
  const PAYS = [["33", "🇫🇷 +33"], ["34", "🇪🇸 +34"], ["44", "🇬🇧 +44"], ["39", "🇮🇹 +39"], ["41", "🇨🇭 +41"], ["32", "🇧🇪 +32"], ["49", "🇩🇪 +49"], ["31", "🇳🇱 +31"], ["1", "🇺🇸 +1"]];
  let pays = "33";
  // numéro international en chiffres (format E.164 sans « + »), ou null s'il n'est pas valable
  function e164(brut, ind) {
    let v = String(brut || "").replace(/[\s.\-()\/]/g, "");
    if (/^\+/.test(v)) v = v.slice(1); else if (/^00/.test(v)) v = v.slice(2); else v = ind + v.replace(/^0/, "");
    return /^[1-9]\d{7,14}$/.test(v) ? v : null;
  }
  const joli = d => { const p = PAYS.find(([c]) => d.startsWith(c) && c != "1") || (d[0] == "1" ? ["1"] : [d.slice(0, 2)]); return "+" + p[0] + " " + d.slice(p[0].length).replace(/(\d{2,3})(?=(\d{2,3})+$)/g, "$1 "); };
  function ajout() {
    pays = ($("#amPays") || {}).value || pays;
    const d = e164($("#amTel").value, pays);
    if (!d) { S.toast("Ce numéro n'a pas l'air valable. Choisis le pays, puis écris le numéro, par exemple 6 12 34 56 78.", 4000); return; }
    const tel = joli(d);
    if (DEMO.envoyees.some(x => x.d == d) || DEMO.amis.some(x => e164(x.tel, "33") == d)) { S.toast("Déjà invité.", 2000); return; }
    DEMO.envoyees.push({ id: "i" + Date.now(), tel, d });
    S.toast(`Invitation envoyée au <b>${esc(tel)}</b> par SMS. Vous vous verrez quand il ou elle aura accepté.`, 4000);
    sheet();
  }

  function fc(list) { return '<span class="fc">' + list.slice(0, 4).map(f => `<i style="background:${f.col}${vieux(f) ? ";filter:grayscale(.85);opacity:.7" : ""}">${esc(ini(f.nom))}</i>`).join("") + "</span>"; }
  function btnUi() {
    const live = DEMO.amis.filter(f => !vieux(f));
    btn.innerHTML = fc(DEMO.amis) + `Amis${live.length ? " · " + live.length : ""}` + (sharing() ? '<i class="sh" title="Tu partages ta position"></i>' : "");
  }

  // ---------- la fiche « Mes amis »
  function row(f) {
    const ici = f.st == S.cur;
    return `<div class="amR"><span class="av${vieux(f) ? " old" : ""}" style="background:${f.col}">${esc(ini(f.nom))}</span>
<span class="tx"><b>${esc(f.nom)}</b><small>${esc(ici ? ou(f).replace(STN(f.st) + " · ", "") : ou(f))}</small><small>${vu(f.t)}</small></span>
<button data-a="voir" data-id="${f.id}">${ici ? "Voir" : "Y aller"}</button><a class="c" href="tel:${telH(f.tel)}" aria-label="Appeler ${esc(f.nom)}">${PH}Appeler</a></div>`;
  }
  function sheet() {
    const ici = DEMO.amis.filter(f => f.st == S.cur), ail = DEMO.amis.filter(f => f.st != S.cur);
    const seg = [["0", "Non"], ["1", "1 h"], ["3", "3 h"], ["soir", "Ce soir"]];
    let h = `<h2><span>Mes amis</span><button data-x aria-label="Fermer">×</button></h2>
<div class="amDemo"><b>Démo</b> : ces amis sont fictifs et bougent tout seuls. Rien n'est envoyé. Leurs numéros n'appellent personne.</div>
<div class="amShare"><p>${sharing() ? `<b>Tes amis te voient</b> jusqu'à ${hh(until)}` : "<b>Tes amis ne te voient pas</b>"}<small>Seuls tes amis acceptés voient ta position, et seulement pendant la durée choisie.</small></p>
<div class="amSeg">${seg.map(([v, t]) => `<button data-a="share" data-v="${v}">${t}</button>`).join("")}</div></div>`;
    if (ici.length) h += `<h3>À ${esc(STN(S.cur))}</h3>` + ici.map(row).join("");
    if (ail.length) h += `<h3>Dans d'autres stations</h3>` + ail.map(row).join("");
    h += `<button class="amBig" data-a="alpes">🗺️ Voir tous mes amis sur la carte des Alpes</button>`;
    if (DEMO.recues.length) h += `<h3>Demandes reçues</h3>` + DEMO.recues.map(f => `<div class="amR"><span class="av" style="background:${f.col}">${esc(ini(f.nom))}</span><span class="tx"><b>${esc(f.nom)}</b><small>${esc(f.tel)} veut être ton ami</small></span><button class="ok" data-a="ok" data-id="${f.id}">Accepter</button><button data-a="non" data-id="${f.id}">Refuser</button></div>`).join("");
    h += `<h3>Ajouter un ami</h3><div class="amAdd"><select id="amPays" aria-label="Pays du numéro">${PAYS.map(([c, t]) => `<option value="${c}"${c == pays ? " selected" : ""}>${t}</option>`).join("")}</select><input id="amTel" type="tel" inputmode="tel" autocomplete="tel" placeholder="6 12 34 56 78" aria-label="Numéro de portable de ton ami"><button data-a="add">Inviter</button></div>`;
    h += DEMO.envoyees.map(x => `<div class="amR"><span class="av" style="background:#8a94a0">?</span><span class="tx"><b>${esc(x.tel)}</b><small>Invitation envoyée · en attente</small></span><button data-a="annul" data-id="${x.id}">Annuler</button></div>`).join("");
    if (DEMO.amis.length) h += `<h3>Gérer</h3>` + DEMO.amis.map(f => `<button data-a="retirer" data-id="${f.id}" style="margin:0 6px 6px 0;border:1px solid var(--line);background:var(--bg);color:var(--mut);border-radius:10px;padding:6px 10px;font:inherit;font-size:12.5px">Retirer ${esc(f.nom)}</button>`).join("");
    h += `<p class="amNote">Tous les pays : choisis l'indicatif, ou écris le numéro avec « + » (ex. +34 612 345 678). Ton ami doit accepter pour que vous vous voyiez. Si vous n'êtes pas amis, personne ne te voit. Les positions sont effacées au bout de 24 h. Le partage ne marche que quand 360 data est ouvert sur ton téléphone. 360 data n'est pas un service de secours : en urgence, utilise le bouton <b>Secours</b>.</p>`;
    $("#amisB").innerHTML = h;
    // bouton actif du choix de durée
    const segB = [...document.querySelectorAll(".amSeg button")];
    segB.forEach(b => b.classList.toggle("on", b.dataset.v == "0" ? !sharing() : b.dataset.v == shareK));
    btnUi();
  }

  // ---------- la carte
  map.createPane("amisPane").style.zIndex = 650;   // au-dessus des noms de villages, sous les bulles
  const lay = L.layerGroup().addTo(map);
  const mk = {};
  let alpesOn = false;
  function popup(f) {
    return `<div class="amiPop"><b>${esc(f.nom)}</b><small>${esc(ou(f))} · ${vu(f.t)}</small><a class="amiCall" href="tel:${telH(f.tel)}">${PH}Appeler ${esc(f.nom)}</a></div>`;
  }
  function draw() {
    btnUi();
    const z = map.getZoom();
    if (alpesOn) { drawAlpes(); return; }
    const ici = DEMO.amis.filter(f => f.st == S.cur && f.on == S.cur);
    const groupe = z <= 13 && ici.length > 1;
    // amis un par un (de près) ou regroupés (de loin)
    Object.keys(mk).forEach(k => { if (groupe || !ici.some(f => f.id == k)) { lay.removeLayer(mk[k]); delete mk[k]; } });
    if (groupe) {
      if (!mk._g) {
        mk._g = L.marker(ici[0].ll, { pane: "amisPane", keyboard: false }).addTo(lay);
        mk._g.on("click", () => map.flyToBounds(L.latLngBounds(DEMO.amis.filter(f => f.st == S.cur).map(f => f.ll)).pad(0.3), { maxZoom: 16, duration: .8 }));
      }
      const b = L.latLngBounds(ici.map(f => f.ll));
      mk._g.setLatLng(b.getCenter());
      mk._g.setIcon(L.divIcon({ className: "", iconSize: [0, 0], html: `<span class="amiG">${fc(ici)}${ici.length} amis ici</span>` }));
      return;
    }
    if (mk._g) { lay.removeLayer(mk._g); delete mk._g; }
    ici.forEach(f => {
      const cls = "ami" + (vieux(f) ? " old" : " live");
      const html = `<div class="${cls}" style="--c:${f.col}" data-vu="${esc(vu(f.t))}">${esc(ini(f.nom))}<span>${esc(f.nom)}</span></div>`;
      if (!mk[f.id]) {
        mk[f.id] = L.marker(f.ll, { pane: "amisPane", icon: L.divIcon({ className: "", iconSize: [0, 0], html }), bubblingMouseEvents: false }).addTo(lay);
        mk[f.id].bindPopup(() => popup(f), { autoPan: false }); mk[f.id]._h = html;
      } else {
        mk[f.id].setLatLng(f.ll);
        if (mk[f.id]._h != html) { mk[f.id].setIcon(L.divIcon({ className: "", iconSize: [0, 0], html })); mk[f.id]._h = html; }
        if (mk[f.id].isPopupOpen()) mk[f.id].setPopupContent(popup(f));
      }
    });
  }

  // ---------- vue des Alpes : une pastille par station où sont tes amis
  function drawAlpes() {
    lay.clearLayers(); Object.keys(mk).forEach(k => delete mk[k]);
    const par = {};
    DEMO.amis.forEach(f => (par[f.st] = par[f.st] || []).push(f));
    Object.keys(par).forEach(id => {
      const fs = par[id], c = L.latLngBounds(fs.map(f => f.ll)).getCenter();
      const m = L.marker(c, { zIndexOffset: 1200, icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<span class="amiSt">${fc(fs)}<span>${esc(STN(id))}<small>${fs.length > 2 ? fs.length + " amis" : fs.map(f => esc(f.nom)).join(", ")}</small></span></span>` }), pane: "amisPane" }).addTo(lay);
      m.on("click", () => sortir(id));
    });
    if (S.last) {
      const ll = [S.last.coords.latitude, S.last.coords.longitude];
      L.marker(ll, { pane: "amisPane", icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<span class="amiSt me">📍 Toi</span>' }), interactive: false }).addTo(lay);
    }
  }
  function alpes(fit) {
    if (!alpesOn) {
      alpesOn = true; map.setMaxBounds(null); map.setMinZoom(7);
      top.innerHTML = `Tous tes amis <button type="button">Revenir à ${esc(STN(S.cur))}</button>`;
      top.querySelector("button").onclick = () => sortir(S.cur);
      top.classList.add("on");
    }
    drawAlpes();
    if (fit) {
      const pts = DEMO.amis.map(f => f.ll); if (S.last) pts.push([S.last.coords.latitude, S.last.coords.longitude]);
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
    S.loadStation(id, { then: () => { pose(); step(0); draw(); } });
  }
  function voir(f) {
    if (!f) return;
    const go = () => { pose(); step(0); draw(); map.flyTo(f.ll, 16, { duration: .8 }); setTimeout(() => mk[f.id] && mk[f.id].openPopup(), 900); };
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
      const c = map.getCenter(), id = Object.keys(CENTRE).find(k => map.getBounds().contains(CENTRE[k]) && L.latLng(CENTRE[k]).distanceTo(c) < 15000);
      if (id) sortir(id);
    } else draw();
  });

  // ---------- Secours : appeler un ami en plus des secours
  function sosFill() {
    const fs = DEMO.amis.slice().sort((a, b) => (b.st == S.cur) - (a.st == S.cur) || b.t - a.t);
    sosBox.innerHTML = fs.length ? `<h4>Ou appeler un ami :</h4>` + fs.map(f => `<div class="amR"><span class="av${vieux(f) ? " old" : ""}" style="background:${f.col}">${esc(ini(f.nom))}</span><span class="tx"><b>${esc(f.nom)}</b><small>${vu(f.t)} · ${esc(ou(f))}</small></span><a class="c" href="tel:${telH(f.tel)}">${PH}Appeler</a></div>`).join("") : "";
  }
  $("#sos").addEventListener("click", sosFill);

  // ---------- boucle : toutes les 2 s (la vraie version reçoit les positions de la base en direct)
  let lastT = Date.now(), lastCur = null;
  setInterval(() => {
    if (document.hidden) return;
    const t = Date.now(), dt = Math.min(5, (t - lastT) / 1000); lastT = t;
    if (S.cur != lastCur) { lastCur = S.cur; if (!alpesOn) lay.clearLayers(), Object.keys(mk).forEach(k => delete mk[k]); }
    if (sharing() == false && shareK) { shareK = null; }
    step(dt); draw();
    if (S2.classList.contains("on") && !S2.contains(document.activeElement)) sheet();
  }, 2000);
  step(0); draw();
  S.toast("<b>Démo Amis</b> : touche <b>Amis</b> à droite. Dézoome pour voir tes amis des autres stations.", 6000);
})();
