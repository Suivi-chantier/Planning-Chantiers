#!/usr/bin/env node
// Vérification : les pages « Achats et finance » restent utilisables sur
// téléphone (projet docs/projets/appli-mobile-bureau.md, tâche 13d) :
// Commandes, Rapprochement factures, Encours fournisseurs, BL en attente de
// facture, Banque, États financiers.
//
//   node scripts/verif-mobile-achats-finance.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone disparaît — feuille de style commune (textes ≥ 12 px,
// boutons ≥ 40 px, cases agrandies) posée sur chaque page, défilement propre à
// chaque page, fenêtres marquées pour le téléphone (contrat commun
// fenetre-mobile / fenetre-mobile-fond), marges réduites.
// Le Journal des MAJ n'est pas vérifié ici.
//
// Node pur, aucune dépendance, aucun accès réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(RACINE, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

let ok = 0;
const erreurs = [];
function test(nom, fn) {
  try { fn(); ok++; console.log(`  ok  ${nom}`); }
  catch (e) { erreurs.push(`${nom} : ${e.message}`); console.error(`  ÉCHEC  ${nom}\n        ${e.message}`); }
}
const compter = (s, motif) => s.split(motif).length - 1;

// ── Feuille de style commune ────────────────────────────────────────────────
const { cssMobileAchatsFinance, SEUIL_MOBILE_ACHATS_FINANCE } =
  await import(pathToFileURL(join(RACINE, "src/Renovation/mobileAchatsFinance.js")).href);

test("Feuille commune : réservée au téléphone (767 px, même seuil que useIsMobile)", () => {
  assert.equal(SEUIL_MOBILE_ACHATS_FINANCE, 767);
  const css = cssMobileAchatsFinance("x-page");
  assert.match(css, /^\s*@media \(max-width: 767px\) \{/, "tout le CSS est dans le bloc téléphone");
  assert.equal(compter(css, "@media"), 1, "un seul bloc, rien hors du bloc téléphone");
  assert.equal(css.trim().slice(-1), "}", "le bloc se ferme en fin de feuille");
});

test("Feuille commune : textes sous 12 px remontés à 12 px", () => {
  const css = cssMobileAchatsFinance("x-page");
  for (const t of ["9px", "10px", "10.5px", "11px", "11.5px"]) {
    assert.ok(css.includes(`.x-page [style*="font-size: ${t}"]`), `taille ${t} couverte`);
  }
  assert.match(css, /\{font-size:12px!important\}/);
});

test("Feuille commune : boutons et listes ≥ 40 px, cases à cocher agrandies", () => {
  const css = cssMobileAchatsFinance("x-page");
  assert.ok(css.includes('.x-page button,.x-page select,.x-page [role="button"]{min-height:40px!important}'));
  assert.ok(css.includes(".x-page button{min-width:40px!important}"));
  assert.ok(css.includes('.x-page input[type="checkbox"],.x-page input[type="radio"]{width:22px;height:22px'));
  assert.ok(css.includes('.x-page label:has(> input[type="checkbox"])'), "l'étiquette d'une case fait 40 px");
});

// ── Pages ───────────────────────────────────────────────────────────────────
const PAGES = [
  { fichier: "src/Renovation/Commandes.jsx", racine: "cmd-page" },
  { fichier: "src/Renovation/RapprochementFactures.jsx", racine: "rappro-page" },
  { fichier: "src/Renovation/PageEncoursFournisseurs.jsx", racine: "encours-page" },
  { fichier: "src/Renovation/PageBlEnAttente.jsx", racine: "bl-attente-page" },
  { fichier: "src/Renovation/PageBanque.jsx", racine: "bq-wrap" },
  { fichier: "src/Renovation/EtatsFinanciers.jsx", racine: "ef-page" },
];
const sources = Object.fromEntries(PAGES.map((p) => [p.fichier, sansCommentaires(lire(p.fichier))]));

for (const p of PAGES) {
  test(`${p.fichier} : feuille téléphone posée sous la classe « ${p.racine} »`, () => {
    const s = sources[p.fichier];
    assert.match(s, /import \{ cssMobileAchatsFinance \} from "\.\/mobileAchatsFinance\.js";/);
    assert.ok(s.includes(`cssMobileAchatsFinance("${p.racine}")`), `cssMobileAchatsFinance("${p.racine}")`);
    assert.ok(new RegExp(`className="[^"]*\\b${p.racine}\\b`).test(s), `élément racine de classe ${p.racine}`);
  });
}

test("BL en attente : chaque état de la page (erreur, chargement, liste) porte la feuille téléphone", () => {
  const s = sources["src/Renovation/PageBlEnAttente.jsx"];
  assert.equal(compter(s, '<div className="bl-attente-page" style={page}>\n        {styleMobile}'), 3);
  assert.match(s, /\.bl-attente-page\{padding:14px 12px 96px!important\}/, "marges réduites sur téléphone");
  assert.match(s, /className="bl-attente-detail"/, "retrait du détail réduit");
  assert.match(s, /flex: 1, minHeight: 0, overflowY: "auto"/, "défilement propre");
});

test("Encours fournisseurs : chaque état de la page porte la feuille téléphone", () => {
  const s = sources["src/Renovation/PageEncoursFournisseurs.jsx"];
  assert.equal(compter(s, '<div className="encours-page" style={page}>\n        {styleMobile}'), 3);
  assert.match(s, /flex: 1, minHeight: 0, overflowY: "auto"/, "défilement propre");
});

test("Rapprochement : accueil, capture, analyse et revues portent la feuille téléphone", () => {
  // Source brute : le fichier contient « image/* », que le retrait des
  // commentaires prendrait pour un début de commentaire.
  const s = lire("src/Renovation/RapprochementFactures.jsx");
  assert.ok(s.includes('<div className="rappro-accueil rappro-page" style={{ ...page'), "accueil");
  assert.ok(compter(s, '<div className="rappro-page" style=') >= 4, "capture, analyse, revue frais généraux, revue");
  assert.ok(compter(s, "{styleMobile}") >= 5);
  assert.equal(compter(s, "<div style={page}>"), 0, "aucune étape oubliée");
});

test("Banque : feuille commune ajoutée au bloc de style de la page, « En savoir plus » au doigt", () => {
  const s = sources["src/Renovation/PageBanque.jsx"];
  assert.ok(s.includes('`}{cssMobileAchatsFinance("bq-wrap")}</style>'));
  assert.match(s, /\.bq-wrap \{ padding: 14px 12px 96px !important; \}/, "marges réduites sur téléphone");
  assert.match(s, /\.bq-explication > summary \{ min-height: 40px;/);
});

test("Commandes : défilement propre, compteurs lisibles, pied de fenêtre au doigt", () => {
  const s = sources["src/Renovation/Commandes.jsx"];
  assert.ok(s.includes('<div className="page-padding cmd-page" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"'));
  assert.ok(s.includes('<style>{cssMobileAchatsFinance("cmd-page") + `'));
  assert.ok(s.includes(".cmd-page .cmd-counters > div > div:last-child{font-size:12px!important}"), "compteurs à 12 px (et plus 10 px)");
  assert.ok(!s.includes("div:last-child{font-size:10px"), "plus de texte forcé à 10 px");
  assert.ok(s.includes(".cmd-page .cmd-fenetre-pied > button{flex:1 1 140px;min-height:44px}"));
  assert.match(s, /className="cmd-fenetre-pied"/);
});

test("États financiers : défilement propre, PDF et Sauvegarder au doigt", () => {
  const s = sources["src/Renovation/EtatsFinanciers.jsx"];
  assert.ok(s.includes('<div className="ef-page" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"'));
  assert.ok(s.includes('<style>{cssMobileAchatsFinance("ef-page") + `'));
  assert.match(s, /\.ef-actions > button \{ flex: 1 1 120px; justify-content: center; min-height: 44px; \}/);
  assert.match(s, /\.ef-wrap \{ padding: 14px 12px !important; \}/);
});

// ── Fenêtres (contrat commun : fenetre-mobile-fond + fenetre-mobile) ─────────
const FENETRES = [
  { fichier: "src/Renovation/Commandes.jsx", nb: 2, quoi: "import de commande, passage à « Commandé »" },
  { fichier: "src/Renovation/LotsSansLotCommandes.jsx", nb: 1, quoi: "lignes de commande sans lot" },
  { fichier: "src/Renovation/RapprochementFactures.jsx", nb: 1, quoi: "détail d'une facture / d'un reçu" },
  { fichier: "src/Renovation/OngletTicketsCaisse.jsx", nb: 1, quoi: "détail d'un ticket de caisse" },
  { fichier: "src/Renovation/PanneauLiaisonBanque.jsx", nb: 1, quoi: "lier un débit à ses pièces" },
];
for (const f of FENETRES) {
  test(`${f.fichier} : fenêtre(s) adaptée(s) au téléphone (${f.quoi})`, () => {
    const s = lire(f.fichier);
    assert.equal(compter(s, 'className="fenetre-mobile-fond"'), f.nb, "fond de fenêtre");
    assert.equal(compter(s, 'className="fenetre-mobile"'), f.nb, "boîte de fenêtre");
  });
}

console.log("");
if (erreurs.length) {
  console.error(`ÉCHEC : ${erreurs.length} contrôle(s) en échec, ${ok} réussi(s).`);
  process.exit(1);
}
console.log(`OK : ${ok} contrôles — pages Achats et finance utilisables sur téléphone.`);
