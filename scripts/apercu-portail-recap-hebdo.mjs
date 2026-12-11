// scripts/apercu-portail-recap-hebdo.mjs — aperçus du récapitulatif hebdomadaire (portail client Invest,
// tâche 14). Exemple issu des tests, DONNÉES FICTIVES (scripts/lib/portailRecapExemples.mjs).
//
//   node scripts/apercu-portail-recap-hebdo.mjs      → docs/projets/captures/portail-t14/
//
// Écrit :
//   1-semaine-chargee.html/.txt, 2-semaine-legere.html/.txt — l'e-mail exact (vraie fonction
//     construireEmailRecap, modèle unique) ;
//   3-sans-nouveaute-bureau.html — AUCUN e-mail : le bloc « Récapitulatif hebdomadaire » de la fiche client
//     (vrai composant RecapHebdoEcran.jsx, rendu par react-dom/server), et à la suite les autres états du bloc
//     (envoyé, prêt mais non envoyé, erreur, envoi interrompu) ;
//   <id>-telephone.png / <id>-ordinateur.png si Playwright est disponible (PLAYWRIGHT_MODULE : chemin d'un
//   Playwright installé ailleurs), toute requête réseau bloquée.
// Le rendu du bloc demande esbuild, react et react-dom (npm ci) ; MODULES_RENDU : dossier node_modules
// d'appoint. N'envoie aucun e-mail, ne lit aucune base.

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contenuRecap, construireEmailRecap, etatRecapBureau } from "../supabase/functions/_partage/portailRecapHebdo.mjs";
import { EXEMPLES_RECAP, MAINTENANT, LIGNES_JOURNAL } from "./lib/portailRecapExemples.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dossier = join(racine, "docs/projets/captures/portail-t14");
mkdirSync(dossier, { recursive: true });
const require = createRequire(process.env.MODULES_RENDU ? join(process.env.MODULES_RENDU, "x.js") : import.meta.url);

const pages = [];
for (const ex of EXEMPLES_RECAP) {
  const c = contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent });
  if (c.decision !== ex.attendu) throw new Error(`${ex.id} : ${c.decision} au lieu de ${ex.attendu}`);
  if (c.decision !== "envoyer") continue;
  const e = construireEmailRecap({ contenu: c });
  writeFileSync(join(dossier, `${ex.id}.html`), e.html);
  writeFileSync(join(dossier, `${ex.id}.txt`), `Objet : ${e.sujet}\n\n${e.texte}`);
  pages.push(ex.id);
  console.log(`${ex.id} : ${e.html.length} caractères HTML`);
}

// Bloc de la fiche client (bureau), vrai composant.
const esbuild = require("esbuild");
const cache = join(racine, "node_modules", ".cache", "apercu-portail-recap");
mkdirSync(cache, { recursive: true });
const sortie = join(cache, "recap-ecran.mjs");
await esbuild.build({
  entryPoints: [join(racine, "src/Invest/crm/RecapHebdoEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
  packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], jsx: "transform",
  nodePaths: process.env.MODULES_RENDU ? [process.env.MODULES_RENDU] : [],
  plugins: [{ name: "modules-rendu", setup(b) { if (!process.env.MODULES_RENDU) return; b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: require.resolve(a.path), external: true })); } }],
});
const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const T = { text: "#111827", textMuted: "#667085", surface: "#ffffff", shadowSm: "0 1px 2px rgba(0,0,0,.08)", bg: "#f4f6fa", border: "#e5e7eb" };
const bloc = (titre, etat) => `<h2 style="font:600 13px Inter,Arial,sans-serif;color:#667085;margin:22px 0 6px;">${titre}</h2>${renderToStaticMarkup(React.createElement(M.default, { T, etat }))}`;
const etats = [
  ["Cas 3 — semaine sans nouveauté : aucun e-mail, la fiche client le dit", etatRecapBureau({ data: [LIGNES_JOURNAL.rien_a_dire], error: null }, "actif")],
  ["Autre état — récapitulatif envoyé", etatRecapBureau({ data: [LIGNES_JOURNAL.envoye], error: null }, "actif")],
  ["Autre état — prêt mais non envoyé (interrupteur coupé, état de départ)", etatRecapBureau({ data: [LIGNES_JOURNAL.bloque], error: null }, "actif")],
  ["Autre état — erreur : une donnée n'a pas pu être lue, aucun e-mail", etatRecapBureau({ data: [LIGNES_JOURNAL.erreur], error: null }, "actif")],
  ["Autre état — envoi interrompu, jamais relancé automatiquement", etatRecapBureau({ data: [LIGNES_JOURNAL.en_cours], error: null }, "actif")],
  ["Autre état — journal illisible (jamais « aucun récapitulatif »)", etatRecapBureau({ data: null, error: { message: "réseau" } }, "actif")],
];
writeFileSync(join(dossier, "3-sans-nouveaute-bureau.html"), `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiche client — récapitulatif hebdomadaire</title></head>
<body style="margin:0;padding:16px;background:${T.bg};font-family:Inter,Arial,sans-serif;">
<p style="font:12px Inter,Arial,sans-serif;color:#b45309;margin:0 0 10px;">Exemple issu des tests, données fictives — fiche client du bureau, onglet « Ensemble ».</p>
${etats.map(([t, e]) => bloc(t, e)).join("\n")}
</body></html>`);
pages.push("3-sans-nouveaute-bureau");
console.log("3-sans-nouveaute-bureau : bloc de la fiche client écrit");

let chromium = null;
try { ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")); } catch { /* pas de Playwright */ }
if (!chromium) { console.log("Playwright absent : captures non prises."); process.exit(0); }
const navigateur = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const f of [{ suffixe: "telephone", viewport: { width: 390, height: 844 } }, { suffixe: "ordinateur", viewport: { width: 1280, height: 900 } }]) {
  const ctx = await navigateur.newContext({ viewport: f.viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.route("**/*", (route) => (route.request().url().startsWith("file:") ? route.continue() : route.abort()));
  for (const id of pages) {
    await page.goto(pathToFileURL(join(dossier, `${id}.html`)).href);
    const largeur = await page.evaluate(() => document.documentElement.scrollWidth);
    if (largeur > f.viewport.width) console.log(`ATTENTION ${id} ${f.suffixe} : débordement horizontal (${largeur} px)`);
    await page.screenshot({ path: join(dossier, `${id}-${f.suffixe}.png`), fullPage: true });
  }
  await ctx.close();
}
await navigateur.close();
console.log("Captures écrites.");
