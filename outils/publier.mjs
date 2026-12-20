// Prépare la version publiée du site dans _site/ :
// - ne copie que ce que les visiteurs doivent recevoir (pas les robots, scripts, réglages) ;
// - brouille (obfusque) le code JavaScript du site et le verrouille sur 360data.fr ;
// - compresse HTML, CSS et données.
// Le dépôt garde le code lisible ; seuls les visiteurs reçoivent la version brouillée.
//
// Usage : node outils/publier.mjs            (production, verrou 360data.fr)
//         VERROU=localhost node outils/publier.mjs   (essai en local)
import fs from "node:fs";
import path from "node:path";
import JavaScriptObfuscator from "javascript-obfuscator";
import { minify as minifyHTML } from "html-minifier-terser";
import { minify as minifyJS } from "terser";
import CleanCSS from "clean-css";

const RACINE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SORTIE = path.join(RACINE, "_site");
const DOMAINES = (process.env.VERROU || ".360data.fr").split(",");
const ANNEE = new Date().getUTCFullYear();
const MENTION = `© ${ANNEE} 360 data · https://360data.fr · Tous droits réservés. Copie, reproduction ou réutilisation du code interdites sans accord écrit (Code de la propriété intellectuelle).`;

// Jamais publiés : robots, scripts, réglages, fichiers de travail.
const EXCLUS = new Set([
  ".git", ".github", ".gitignore", "outils", "meteo.py", "README.md", "LICENSE",
  "node_modules", "_site", "package.json", "package-lock.json", "__pycache__",
  "data/massifs.geojson", "data/bera_vanoise.xml",
]);

// Code du site : brouillé et verrouillé sur le domaine.
const OBFUSCATION = {
  compact: true,
  target: "browser",
  identifierNamesGenerator: "hexadecimal",
  renameGlobals: false,           // les blocs <script> d'une même page partagent leurs variables
  stringArray: true,
  stringArrayEncoding: ["base64"],
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  splitStrings: false,
  controlFlowFlattening: false,   // garde la carte 3D et la carte des pistes aussi rapides qu'avant
  deadCodeInjection: false,
  selfDefending: true,            // le code reformaté (« embelli ») cesse de fonctionner
  disableConsoleOutput: false,
  domainLock: DOMAINES,           // copié sur un autre site, le code ne tourne pas
  domainLockRedirectUrl: "https://360data.fr",
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  sourceMap: false,
};

const css = new CleanCSS({ level: 2 });
let stats = { html: 0, brouilles: 0, minifies: 0, avant: 0, apres: 0 };

// Gros blocs de données (relief, pistes) : compressés seulement, les brouiller ralentirait le chargement.
const estDonnees = (code) => /^\s*const\s+(DATA|ST)\s*=\s*\{/.test(code) && code.length > 100000;

async function traiterScript(code) {
  if (!code.trim()) return code;
  if (estDonnees(code) || code.length < 1500) {
    stats.minifies++;
    const r = await minifyJS(code, { compress: true, mangle: !estDonnees(code), format: { comments: false } });
    return r.code;
  }
  stats.brouilles++;
  return JavaScriptObfuscator.obfuscate(code, OBFUSCATION).getObfuscatedCode();
}

async function traiterHTML(src) {
  // Scripts « classiques » sans src : brouillés ou compressés. JSON-LD, goatcounter et vendor laissés tels quels.
  const morceaux = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  let dernier = 0, m;
  while ((m = re.exec(src))) {
    const attrs = m[1] || "";
    morceaux.push(src.slice(dernier, m.index));
    if (/\bsrc=|\btype=/i.test(attrs) && !/type=["']?(text\/javascript|module)/i.test(attrs)) {
      morceaux.push(m[0]);
    } else {
      morceaux.push(`<script${attrs}>${await traiterScript(m[2])}</script>`);
    }
    dernier = re.lastIndex;
  }
  morceaux.push(src.slice(dernier));
  const html = await minifyHTML(morceaux.join(""), {
    collapseWhitespace: true,
    conservativeCollapse: true,
    removeComments: true,
    minifyCSS: true,
    minifyJS: false,
    keepClosingSlash: true,
  });
  return html.replace(/^(<!doctype html>)/i, `$1<!-- ${MENTION} -->`);
}

async function copier(rel) {
  if (EXCLUS.has(rel) || path.basename(rel) === "__pycache__") return;
  const de = path.join(RACINE, rel), vers = path.join(SORTIE, rel);
  const st = fs.statSync(de);
  if (st.isDirectory()) {
    for (const n of fs.readdirSync(de)) await copier(rel ? path.join(rel, n) : n);
    return;
  }
  fs.mkdirSync(path.dirname(vers), { recursive: true });
  const ext = path.extname(rel).toLowerCase();
  const brut = fs.readFileSync(de);
  let out = brut;
  if (rel.startsWith("vendor/")) {
    out = brut; // bibliothèques de tiers : intactes, avec leur licence
  } else if (ext === ".html") {
    out = await traiterHTML(brut.toString("utf8"));
    stats.html++;
  } else if (ext === ".css") {
    out = `/* ${MENTION} */` + css.minify(brut.toString("utf8")).styles;
  } else if (rel === "sw.js") {
    out = `/* ${MENTION} */` + (await minifyJS(brut.toString("utf8"), { compress: true, mangle: true })).code;
  } else if (ext === ".json" || ext === ".webmanifest") {
    try { out = JSON.stringify(JSON.parse(brut.toString("utf8"))); } catch { out = brut; }
  }
  stats.avant += brut.length;
  stats.apres += Buffer.byteLength(out);
  fs.writeFileSync(vers, out);
}

fs.rmSync(SORTIE, { recursive: true, force: true });
fs.mkdirSync(SORTIE);
await copier("");
fs.writeFileSync(path.join(SORTIE, ".nojekyll"), "");
console.log(`Publié dans _site/ : ${stats.html} pages, ${stats.brouilles} scripts brouillés, ${stats.minifies} compressés, ` +
  `${(stats.avant / 1e6).toFixed(1)} Mo → ${(stats.apres / 1e6).toFixed(1)} Mo, verrou : ${DOMAINES.join(", ")}`);
