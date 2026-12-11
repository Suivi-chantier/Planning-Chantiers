// scripts/apercu-emails-clients.mjs — aperçu des e-mails clients au modèle unique
// (portail client Invest, tâches 14a et 14b). Exemples issus des tests, DONNÉES FICTIVES.
//
//   node scripts/apercu-emails-clients.mjs          → 14a : propositions (docs/projets/captures/portail-t14a/)
//   node scripts/apercu-emails-clients.mjs 14b      → 14b : e-mails produits par le CODE MIGRÉ
//                                                     (vraies fonctions de construction,
//                                                     docs/projets/captures/portail-t14b/<id>-apres.*)
//
// Écrit, pour chaque e-mail :
//   <id>.html  — le HTML exact produit par le modèle ;
//   <id>.txt   — la version texte ;
//   <id>-telephone.png / <id>-ordinateur.png — captures (si Playwright est
//   disponible sur le poste ; sinon seuls les fichiers HTML et texte sont écrits).
// Les captures sont prises SANS aucune image ni police téléchargée (toute
// requête réseau est bloquée) : c'est le rendu « images bloquées ».
// PLAYWRIGHT_MODULE : chemin d'un Playwright installé ailleurs (ex. global).
// N'envoie aucun e-mail.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { construireEmailClient } from "../supabase/functions/_partage/emailClientModele.mjs";
import { EXEMPLES_EMAILS_CLIENTS } from "./lib/emailsClientsExemples.mjs";
import { EMAILS_CLIENTS_REELS } from "./lib/emailsClientsReels.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const t14b = process.argv[2] === "14b";
const dossier = join(racine, t14b ? "docs/projets/captures/portail-t14b" : "docs/projets/captures/portail-t14a");
mkdirSync(dossier, { recursive: true });

const rendus = t14b
  ? EMAILS_CLIENTS_REELS.map((e) => ({ ...e, id: `${e.id}-apres`, email: e.construire() }))
  : EXEMPLES_EMAILS_CLIENTS.map((e) => ({ ...e, email: construireEmailClient(e.params) }));
for (const r of rendus) {
  writeFileSync(join(dossier, `${r.id}.html`), r.email.html);
  writeFileSync(join(dossier, `${r.id}.txt`), `Objet : ${r.email.sujet}\n\n${r.email.texte}`);
  console.log(`${r.id} : ${r.email.html.length} caractères HTML, ${r.email.texte.length} caractères texte`);
}

let chromium = null;
try { ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")); } catch { /* pas de Playwright : HTML seulement */ }
if (!chromium) {
  console.log("Playwright absent : captures non prises (HTML et texte écrits).");
} else {
  const navigateur = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const formats = [
    { suffixe: "telephone", viewport: { width: 390, height: 844 } },
    { suffixe: "ordinateur", viewport: { width: 1280, height: 900 } },
  ];
  for (const f of formats) {
    const ctx = await navigateur.newContext({ viewport: f.viewport, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.route("**/*", (route) => (route.request().url().startsWith("file:") ? route.continue() : route.abort()));
    for (const r of rendus) {
      await page.goto(`file://${join(dossier, `${r.id}.html`)}`);
      const largeur = await page.evaluate(() => document.documentElement.scrollWidth);
      if (largeur > f.viewport.width) console.log(`ATTENTION ${r.id} ${f.suffixe} : débordement horizontal (${largeur} px)`);
      await page.screenshot({ path: join(dossier, `${r.id}-${f.suffixe}.png`), fullPage: true });
    }
    await ctx.close();
  }
  await navigateur.close();
  console.log("Captures écrites.");
}
