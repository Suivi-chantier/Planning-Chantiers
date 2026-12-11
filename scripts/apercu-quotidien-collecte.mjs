// scripts/apercu-quotidien-collecte.mjs — aperçus de l'onglet « Quotidien » des Réglages Invest (collecte des sources
// du quotidien immobilier, tâche 15 du projet portail-client-invest). Exemple issu des tests, DONNÉES FICTIVES
// (scripts/lib/quotidienCollecteExemples.mjs).
//
//   node scripts/apercu-quotidien-collecte.mjs      → docs/projets/captures/portail-t15/
//
// Écrit collecte-quotidien.html (vrai composant CollecteQuotidienEcran.jsx, rendu par react-dom/server, avec l'état
// calculé par le vrai etatCollecteBureau()), puis -telephone.png / -ordinateur.png si Playwright est disponible
// (PLAYWRIGHT_MODULE, CHROME_PATH), toute requête réseau bloquée. Ne lit aucune base, n'appelle aucune source.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { etatCollecteBureau } from "../src/Invest/quotidien/quotidienCollecte.mjs";
import { LECTURES, MAINTENANT } from "./lib/quotidienCollecteExemples.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dossier = join(racine, "docs/projets/captures/portail-t15");
mkdirSync(dossier, { recursive: true });
const require = createRequire(process.env.MODULES_RENDU ? join(process.env.MODULES_RENDU, "x.js") : import.meta.url);
const esbuild = require("esbuild");
const cache = join(racine, "node_modules", ".cache", "apercu-quotidien-collecte");
mkdirSync(cache, { recursive: true });
const sortie = join(cache, "ecran.mjs");
await esbuild.build({
  entryPoints: [join(racine, "src/Invest/quotidien/CollecteQuotidienEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
  packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], jsx: "transform",
  plugins: [{ name: "modules-rendu", setup(b) { if (!process.env.MODULES_RENDU) return; b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: require.resolve(a.path), external: true })); } }],
});
const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const T = { text: "#111827", textMuted: "#667085", textSub: "#667085", surface: "#ffffff", shadowSm: "0 1px 2px rgba(0,0,0,.08)", bg: "#f4f6fa", border: "#e5e7eb", accent: "#3f6fd1" };
const bloc = (titre, lecture) => `<h2 style="font:600 13px Inter,Arial,sans-serif;color:#667085;margin:26px 0 8px;">${titre}</h2>
<div style="background:#fff;border-radius:14px;padding:16px 18px;box-shadow:${T.shadowSm};">${renderToStaticMarkup(React.createElement(M.default, { T, etat: etatCollecteBureau(lecture, MAINTENANT) }))}</div>`;
const cas = [
  ["Cas 1 — passage du lundi : une source avec nouveautés, une « lue, rien de nouveau », deux en échec, trois non configurées (clés à obtenir)", LECTURES.lundi],
  ["Cas 2 — une source pas lue au dernier passage", LECTURES.pasLue],
  ["Cas 3 — passage interrompu", LECTURES.interrompu],
  ["Cas 4 — aucun passage depuis plus de 4 jours", LECTURES.ancien],
  ["Cas 5 — la collecte n'a encore jamais tourné", LECTURES.jamais],
  ["Cas 6 — état illisible (jamais « pas d'actualité »)", LECTURES.erreur],
  ["Cas 7 — base pas encore à jour", LECTURES.base],
];
writeFileSync(join(dossier, "collecte-quotidien.html"), `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Réglages Invest — Quotidien : collecte des sources</title></head>
<body style="margin:0;padding:16px;background:${T.bg};font-family:Inter,Arial,sans-serif;">
<p style="font:12px Inter,Arial,sans-serif;color:#b45309;margin:0 0 10px;">Exemple issu des tests, données fictives — Réglages Invest, onglet « Quotidien ». Date simulée : lundi 14/12/2026, 7 h 20 (Paris).</p>
${cas.map(([t, l]) => bloc(t, l)).join("\n")}
</body></html>`);
console.log("collecte-quotidien.html écrit");

let chromium = null;
try { ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")); } catch { /* pas de Playwright */ }
if (!chromium) { console.log("Playwright absent : captures non prises."); process.exit(0); }
const navigateur = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const f of [{ suffixe: "telephone", viewport: { width: 390, height: 844 } }, { suffixe: "ordinateur", viewport: { width: 1280, height: 900 } }]) {
  const ctx = await navigateur.newContext({ viewport: f.viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.route("**/*", (route) => (route.request().url().startsWith("file:") ? route.continue() : route.abort()));
  await page.goto(pathToFileURL(join(dossier, "collecte-quotidien.html")).href);
  const largeur = await page.evaluate(() => document.documentElement.scrollWidth);
  if (largeur > f.viewport.width) console.log(`ATTENTION ${f.suffixe} : débordement horizontal (${largeur} px)`);
  await page.screenshot({ path: join(dossier, `collecte-quotidien-${f.suffixe}.png`), fullPage: true });
  await ctx.close();
}
await navigateur.close();
console.log("Captures écrites.");
