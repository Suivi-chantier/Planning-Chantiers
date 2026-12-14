// scripts/apercu-actualites-marche.mjs — aperçus de la page « Actualités immobilières » avec l'encart « Marché
// immobilier » et les titres de presse (décision de Matthieu du 14/12/2026).
//
//   node scripts/apercu-actualites-marche.mjs      → docs/projets/captures/portail-t15e/
//
// Données : titres de presse, visuels et indicateurs INSEE = ÉCHANTILLONS RÉELS du 14/12/2026
// (scripts/lib/quotidien-echantillons/, lus par le vrai module de collecte, doublons retirés comme le fait le job) ;
// passage de collecte et actualités officielles = exemple issu des tests, données fictives. etats.html : exemple issu
// des tests, données fictives. Vrai composant ActualitesEcran.jsx rendu par react-dom/server. Captures téléphone
// (390 px) et ordinateur (1280 px) si Playwright est disponible (PLAYWRIGHT_MODULE, CHROME_PATH). Par défaut TOUT le
// réseau est bloqué : les photos des journaux ne sont PAS chargées ni copiées dans les captures (engagement : jamais
// de photo d'éditeur copiée chez Profero) et sont remplacées par le visuel neutre, exactement comme l'écran le fait
// pour une image cassée. APERCU_IMAGES=1 les charge pour un contrôle visuel local (captures à ne pas enregistrer).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { etatActualites } from "../src/Invest/quotidien/actualites.mjs";
import * as Q from "../src/Invest/quotidien/quotidienCollecte.mjs";
import { LECTURES_ACTUALITES as LA, LECTURES_MARCHE as LM, MAINTENANT } from "./lib/actualitesExemples.mjs";
import { ECHANTILLONS_PRESSE, ECHANTILLONS_INSEE } from "./lib/quotidienMarcheExemples.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dossier = join(racine, "docs/projets/captures/portail-t15e");
mkdirSync(dossier, { recursive: true });
const require = createRequire(process.env.MODULES_RENDU ? join(process.env.MODULES_RENDU, "x.js") : import.meta.url);
const esbuild = require("esbuild");
const cache = join(racine, "node_modules", ".cache", "apercu-actualites-marche");
mkdirSync(cache, { recursive: true });
const sortie = join(cache, "ecran.mjs");
await esbuild.build({
  entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
  packages: "external", logLevel: "silent", jsx: "transform",
  plugins: [{ name: "modules-rendu", setup(b) { if (!process.env.MODULES_RENDU) return; b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: require.resolve(a.path), external: true })); } }],
});
const Ecran = (await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`)).default;
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const T = { bg: "#071426", surface: "#0c1f3a", card: "#0c1f3a", text: "#f7f1e5", textSub: "rgba(247,241,229,0.74)", textMuted: "#8f9bb3", border: "rgba(255,255,255,0.09)", accent: "#d6a84c", shadowSm: "0 1px 2px rgba(0,0,0,0.35)" };

// Échantillons réels → éléments tels que le job les enregistrerait (après application de la migration 20261214130000).
const ECH = (f) => readFileSync(join(racine, "scripts/lib/quotidien-echantillons", f), "utf8");
const EDITION = "2026-12-14";
const lus = [...Object.entries(ECHANTILLONS_PRESSE), ...Object.entries(ECHANTILLONS_INSEE)].map(([id, f]) => ({ source_id: id, statut: "reussie", ...Q.lireSource(Q.sourceParId(id), ECH(f), { edition: EDITION }) }));
const elements = Q.dedoublonnerPresse(lus).flatMap((r) => r.elements.map((e, i) => ({ ...e, cree_le: `${EDITION}T05:15:${String(10 + (i % 40)).padStart(2, "0")}Z` })));
const ok = (d) => ({ data: d, error: null });
const famille = (f) => elements.filter((e) => Q.familleSource(Q.sourceParId(e.source_id)) === f);
const reel = { ...LM.complet, indicateurs: ok(famille("indicateur")), presse: ok(famille("presse")), locale: ok(famille("presse_locale")) };

const MENTION_REELLE = `<p style="font:12px Inter,Arial,sans-serif;color:#f59e0b;margin:0;padding:10px 14px 0;">Titres de presse, visuels et indicateurs INSEE : ÉCHANTILLONS RÉELS reçus le 14/12/2026 (titres et photos tels que publiés par les journaux). Passage de collecte et actualités officielles : exemple issu des tests, données fictives. Date simulée : lundi 14/12/2026, 7 h 20 (Paris).</p>`;
const MENTION_FICTIVE = `<p style="font:12px Inter,Arial,sans-serif;color:#f59e0b;margin:0;padding:10px 14px 0;">Exemple issu des tests, données fictives — états des blocs « Marché immobilier » et presse. Date simulée : lundi 14/12/2026, 7 h 20 (Paris).</p>`;
const page = (titre, mention, corps) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titre}</title>
<script>document.addEventListener("error", (e) => { const i = e.target; if (i && i.tagName === "IMG" && i.parentNode) { i.parentNode.innerHTML = '<div style="width:100%;height:100%;background:linear-gradient(135deg,#071426 0%,#133477 100%);display:flex;align-items:center;justify-content:center"><span style="color:#d6a84c;font-weight:800;font-size:22px;letter-spacing:3px">PROFERO</span></div>'; } }, true);</script></head>
<body style="margin:0;background:${T.bg};font-family:Inter,Arial,sans-serif;">${mention}${corps}</body></html>`;
const rendu = (lecture) => renderToStaticMarkup(React.createElement(Ecran, { T, etat: etatActualites(lecture, MAINTENANT), onActualiser: () => {} }));

writeFileSync(join(dossier, "actualites-marche.html"), page("Actualités immobilières — marché et presse", MENTION_REELLE, rendu(reel)));
const cas = [
  ["Une série INSEE et un journal en panne (les autres restent affichés)", "uneSerieEtUnJournalEnPanne"], ["Tous les journaux en panne", "presseToutEnPanne"],
  ["Journaux lus, rien de nouveau cette semaine", "presseRienCetteSemaine"], ["Pas encore collecté (premier passage à venir)", "presseJamais"], ["Lecture impossible", "lecturesImpossibles"],
];
const extrait = (html) => html.slice(html.indexOf("<div style=\"display:grid"), html.indexOf("<section style=\"margin-bottom:20px\"")) + html.slice(html.indexOf("<section data-presse=\"presse\""));
writeFileSync(join(dossier, "etats.html"), page("Actualités immobilières — états marché et presse", MENTION_FICTIVE, cas.map(([t, k]) =>
  `<h2 style="font:700 13px Inter,Arial,sans-serif;color:${T.accent};margin:22px 14px 0;">${t}</h2><div style="padding:8px 14px;max-width:820px;margin:0 auto;color:${T.text};font-size:14px">${extrait(rendu(LM[k]))}</div>`).join("\n")));
console.log(`actualites-marche.html et etats.html écrits (${famille("presse").length} titres nationaux, ${famille("presse_locale").length} locaux, ${famille("indicateur").length} indicateurs)`);

let chromium = null;
try { ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")); } catch { /* pas de Playwright */ }
if (!chromium) { console.log("Playwright absent : captures non prises."); process.exit(0); }
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const navigateur = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), ...(proxy ? { proxy: { server: proxy } } : {}) });
const FORMATS = { telephone: { width: 390, height: 844 }, ordinateur: { width: 1280, height: 900 } };
const images = process.env.APERCU_IMAGES === "1";
for (const [fichier, formats] of [["actualites-marche", ["telephone", "ordinateur"]], ["etats", ["telephone"]]]) {
  for (const f of formats) {
    const ctx = await navigateur.newContext({ viewport: FORMATS[f], deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.route("**/*", (route) => {
      const r = route.request();
      if (r.url().startsWith("file:") || (images && r.resourceType() === "image" && r.url().startsWith("https://"))) return route.continue();
      return route.abort();
    });
    await p.goto(pathToFileURL(join(dossier, `${fichier}.html`)).href);
    await p.evaluate(async () => { for (const i of document.images) { i.loading = "eager"; } await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; setTimeout(ok, 15000); })))); });
    const largeur = await p.evaluate(() => document.documentElement.scrollWidth);
    if (largeur > FORMATS[f].width) console.log(`ATTENTION ${fichier} ${f} : débordement horizontal (${largeur} px)`);
    const chargees = await p.evaluate(() => [...document.images].filter((i) => i.naturalWidth > 0).length);
    console.log(`${fichier} ${f} : ${chargees} visuel(s) d'éditeur chargé(s)`);
    await p.screenshot({ path: join(dossier, `${fichier}-${f}.png`), fullPage: true });
    await ctx.close();
  }
}
await navigateur.close();
console.log("Captures écrites.");
