// scripts/apercu-actualites.mjs — aperçus de la page « Actualités immobilières » de l'espace Invest (décision de Matthieu
// du 14/12/2026). Exemple issu des tests, DONNÉES FICTIVES (scripts/lib/actualitesExemples.mjs).
//
//   node scripts/apercu-actualites.mjs      → docs/projets/captures/portail-t15b/
//
// Écrit actualites.html et etats.html (vrai composant ActualitesEcran.jsx, rendu par react-dom/server, avec l'état
// calculé par le vrai etatActualites()), puis les captures téléphone (390 px) et ordinateur (1280 px) si Playwright est
// disponible (PLAYWRIGHT_MODULE, CHROME_PATH), toute requête réseau bloquée. Ne lit aucune base, n'appelle aucune source.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { etatActualites } from "../src/Invest/quotidien/actualites.mjs";
import { etatCollecteBureau } from "../src/Invest/quotidien/quotidienCollecte.mjs";
import { LECTURES_ACTUALITES as LA, MAINTENANT } from "./lib/actualitesExemples.mjs";
import { LECTURES } from "./lib/quotidienCollecteExemples.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dossier = join(racine, "docs/projets/captures/portail-t15b");
mkdirSync(dossier, { recursive: true });
const require = createRequire(process.env.MODULES_RENDU ? join(process.env.MODULES_RENDU, "x.js") : import.meta.url);
const esbuild = require("esbuild");
const cache = join(racine, "node_modules", ".cache", "apercu-actualites");
mkdirSync(cache, { recursive: true });
const charger = async (fichier, nom) => {
  const sortie = join(cache, `${nom}.mjs`);
  await esbuild.build({
    entryPoints: [join(racine, fichier)], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], jsx: "transform",
    plugins: [{ name: "modules-rendu", setup(b) { if (!process.env.MODULES_RENDU) return; b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: require.resolve(a.path), external: true })); } }],
  });
  return import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
};
const Ecran = (await charger("src/Invest/quotidien/ActualitesEcran.jsx", "ecran")).default;
const Panneau = (await charger("src/Invest/quotidien/CollecteQuotidienEcran.jsx", "panneau")).default;
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
// Thème sombre de l'espace Invest (src/Invest/_shared.jsx, THEMES_INV.dark).
const T = { bg: "#071426", surface: "#0c1f3a", card: "#0c1f3a", text: "#f7f1e5", textSub: "rgba(247,241,229,0.74)", textMuted: "#8f9bb3", border: "rgba(255,255,255,0.09)", accent: "#d6a84c", shadowSm: "0 1px 2px rgba(0,0,0,0.35)" };
const MENTION = `<p style="font:12px Inter,Arial,sans-serif;color:#f59e0b;margin:0;padding:10px 14px 0;">Exemple issu des tests, données fictives — page « Actualités immobilières » de l'espace Invest. Date simulée : lundi 14/12/2026, 7 h 20 (Paris).</p>`;
const page = (titre, corps) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titre}</title></head>
<body style="margin:0;background:${T.bg};font-family:Inter,Arial,sans-serif;">${MENTION}${corps}</body></html>`;
const rendu = (k, admin = false) => renderToStaticMarkup(React.createElement(Ecran, { T, etat: etatActualites(LA[k], MAINTENANT), onActualiser: () => {},
  panneauAdmin: admin ? React.createElement(Panneau, { T, etat: etatCollecteBureau(LECTURES.lundi, MAINTENANT) }) : null }));

// Page principale : vue d'un administrateur (repli technique fermé en bas de page), 5 sources non lues.
writeFileSync(join(dossier, "actualites.html"), page("Actualités immobilières", rendu("actualitesSourcesNonLues", true)));
// Même page, repli des administrateurs ouvert.
writeFileSync(join(dossier, "actualites-admin-ouvert.html"), page("Actualités immobilières — administrateurs", rendu("actualitesSourcesNonLues", true).replace("<details data-panneau-admin", "<details open data-panneau-admin")));
const cas = [
  ["Collecte pas encore installée en base", "base"], ["Aucun passage encore", "jamais"], ["Dernier passage interrompu", "interrompu"],
  ["Collecte en retard (> 4 jours ouvrés)", "enRetard"], ["Passage réussi sans nouveauté, 5 sources non lues", "aucuneNouveaute"],
  ["Passage réussi sans nouveauté, toutes les sources lues", "aucuneNouveauteToutLu"], ["Erreur de lecture", "erreur"],
];
writeFileSync(join(dossier, "etats.html"), page("Actualités immobilières — états", cas.map(([t, k]) =>
  `<h2 style="font:700 13px Inter,Arial,sans-serif;color:${T.accent};margin:22px 14px 0;">${t}</h2>${rendu(k)}`).join("\n")));
console.log("actualites.html, actualites-admin-ouvert.html et etats.html écrits");

let chromium = null;
try { ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")); } catch { /* pas de Playwright */ }
if (!chromium) { console.log("Playwright absent : captures non prises."); process.exit(0); }
const navigateur = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const FORMATS = { telephone: { width: 390, height: 844 }, ordinateur: { width: 1280, height: 900 } };
for (const [fichier, formats] of [["actualites", ["telephone", "ordinateur"]], ["actualites-admin-ouvert", ["telephone", "ordinateur"]], ["etats", ["telephone"]]]) {
  for (const f of formats) {
    const ctx = await navigateur.newContext({ viewport: FORMATS[f], deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.route("**/*", (route) => (route.request().url().startsWith("file:") ? route.continue() : route.abort()));
    await p.goto(pathToFileURL(join(dossier, `${fichier}.html`)).href);
    const largeur = await p.evaluate(() => document.documentElement.scrollWidth);
    if (largeur > FORMATS[f].width) console.log(`ATTENTION ${fichier} ${f} : débordement horizontal (${largeur} px)`);
    await p.screenshot({ path: join(dossier, `${fichier}-${f}.png`), fullPage: true });
    await ctx.close();
  }
}
await navigateur.close();
console.log("Captures écrites.");
