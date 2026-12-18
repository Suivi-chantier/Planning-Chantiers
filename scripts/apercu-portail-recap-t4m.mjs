// scripts/apercu-portail-recap-t4m.mjs — aperçus du récapitulatif hebdomadaire après la règle de Matthieu du
// 18/12/2026 (lancement du portail, tâche 4m).
//
//   node scripts/apercu-portail-recap-t4m.mjs      → docs/projets/captures/lancement-t4m/
//
// Écrit (vraies fonctions contenuRecap / construireEmailRecap, modèle unique des e-mails clients) :
//   1-semaine-avec-nouveaute.html/.txt — semaine avec nouveauté : e-mail inchangé. Exemple issu des tests,
//     données fictives (semaine chargée de scripts/lib/portailRecapExemples.mjs ; numéro du conseiller saisi
//     « 0600000000 » pour montrer la mise en forme).
//   2-semaine-sans-nouveaute-actualites.html/.txt — semaine sans nouveauté : l'actualité de la semaine. Dossier,
//     client et conseiller fictifs ; articles RÉELS (articles-reels-2026-12-18.json, lus en SELECT seulement).
//   3-fiche-client.html — bloc « Récapitulatif hebdomadaire » de la fiche client (vrai composant
//     RecapHebdoEcran.jsx) pour les nouveaux cas. Exemple issu des tests, données fictives.
//   <id>-telephone.png / <id>-ordinateur.png avec Playwright (PLAYWRIGHT_MODULE : chemin d'un Playwright installé
//   ailleurs ; CHROME_PATH : navigateur), toute requête réseau bloquée.
// Chaque aperçu porte en haut, sur une ligne, la mention « Exemple issu des tests, données fictives » (ajoutée à
// l'aperçu seulement : elle n'est pas dans l'e-mail réel). N'envoie aucun e-mail, ne lit aucune base.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contenuRecap, construireEmailRecap, actualitesRecap, etatRecapBureau } from "../supabase/functions/_partage/portailRecapHebdo.mjs";
import { EXEMPLES_RECAP, EXEMPLE_ACTUALITES, MAINTENANT, LIGNES_JOURNAL } from "./lib/portailRecapExemples.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dossier = join(racine, "docs/projets/captures/lancement-t4m");
mkdirSync(dossier, { recursive: true });
const require = createRequire(process.env.MODULES_RENDU ? join(process.env.MODULES_RENDU, "x.js") : import.meta.url);

const BANDEAU = "Exemple issu des tests, données fictives";
const avecBandeau = (html, precision) => html.replace(/<body([^>]*)>/, `<body$1>\n<div style="background:#fff7d6;color:#7a4b00;font:600 13px Arial,sans-serif;padding:8px 12px;">${BANDEAU} — ${precision}</div>`);
const CONSEILLER_BRUT = [{ nom_complet: "Camille Exemple", telephone: "0600000000", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/exemple-fictif" }];

const pages = [];
function ecrire(id, e, precision) {
  writeFileSync(join(dossier, `${id}.html`), avecBandeau(e.html, precision));
  writeFileSync(join(dossier, `${id}.txt`), `${BANDEAU} — ${precision}\n\nObjet : ${e.sujet}\n\n${e.texte}`);
  pages.push(id);
  console.log(`${id} : ${e.html.length} caractères HTML`);
}

// 1. Semaine avec nouveauté : e-mail inchangé.
const ex = EXEMPLES_RECAP[0];
const reels = JSON.parse(readFileSync(join(dossier, "articles-reels-2026-12-18.json"), "utf8"));
const actualitesReelles = actualitesRecap({ reglage: reels.reglage, lignes: reels.articles });
const c1 = contenuRecap({ donnees: { ...ex.donnees, conseiller: CONSEILLER_BRUT }, maintenant: MAINTENANT, precedent: ex.precedent, actualites: actualitesReelles });
if (c1.decision !== "envoyer" || c1.type !== "nouveautes") throw new Error(`cas 1 : ${c1.decision} ${c1.type}`);
ecrire("1-semaine-avec-nouveaute", construireEmailRecap({ contenu: c1 }), "client, conseiller et dossier inventés.");

// 2. Semaine sans nouveauté : l'actualité de la semaine (articles réels, le reste fictif).
const c2 = contenuRecap({ donnees: { ...EXEMPLE_ACTUALITES.donnees, conseiller: CONSEILLER_BRUT }, maintenant: MAINTENANT, precedent: EXEMPLE_ACTUALITES.precedent, actualites: actualitesReelles });
if (c2.decision !== "envoyer" || c2.type !== "actualites") throw new Error(`cas 2 : ${c2.decision} ${c2.type}`);
ecrire("2-semaine-sans-nouveaute-actualites", construireEmailRecap({ contenu: c2 }),
  "client, conseiller et dossier inventés ; les 3 articles sont de vrais articles validés, lus en lecture seule le 18/12/2026.");

// 3. Fiche client (bureau) : vrai composant.
const esbuild = require("esbuild");
const cache = join(racine, "node_modules", ".cache", "apercu-portail-recap-t4m");
mkdirSync(cache, { recursive: true });
const sortie = join(cache, "recap-ecran.mjs");
await esbuild.build({
  entryPoints: [join(racine, "src/Invest/crm/RecapHebdoEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
  packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], jsx: "transform",
});
const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const T = { text: "#111827", textMuted: "#667085" };
const sujetActu = construireEmailRecap({ contenu: c2 }).sujet;
const bloc = (titre, etat) => `<h2 style="font:600 13px Inter,Arial,sans-serif;color:#667085;margin:22px 0 6px;">${titre}</h2>${renderToStaticMarkup(React.createElement(M.default, { T, etat }))}`;
const etats = [
  ["Semaine sans nouveauté, e-mail d'actualité prêt mais non envoyé (envoi réel coupé, état actuel)", etatRecapBureau({ data: [{ ...LIGNES_JOURNAL.bloque, sujet: sujetActu }], error: null }, "actif")],
  ["Semaine sans nouveauté, e-mail d'actualité envoyé", etatRecapBureau({ data: [{ ...LIGNES_JOURNAL.envoye, sujet: sujetActu }], error: null }, "actif")],
  ["Ni nouveauté ni article de la semaine : aucun e-mail, le motif est affiché", etatRecapBureau({ data: [{ ...LIGNES_JOURNAL.rien_a_dire, motif: "ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail" }], error: null }, "actif")],
  ["Actualités illisibles une semaine sans nouveauté : erreur, aucun e-mail (jamais « rien de nouveau »)", etatRecapBureau({ data: [{ ...LIGNES_JOURNAL.erreur, motif: "lecture impossible : actualités" }], error: null }, "actif")],
];
writeFileSync(join(dossier, "3-fiche-client.html"), `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiche client — récapitulatif hebdomadaire</title></head>
<body style="margin:0;padding:16px;background:#f4f6fa;font-family:Inter,Arial,sans-serif;">
<div style="background:#fff7d6;color:#7a4b00;font:600 13px Arial,sans-serif;padding:8px 12px;margin:0 0 10px;">${BANDEAU} — fiche client du bureau, onglet « Ensemble ».</div>
${etats.map(([t, e]) => bloc(t, e)).join("\n")}
</body></html>`);
pages.push("3-fiche-client");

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
