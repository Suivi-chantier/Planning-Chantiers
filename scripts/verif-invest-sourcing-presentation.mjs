// scripts/verif-invest-sourcing-presentation.mjs — preuves de la tâche 11 du
// projet « refonte-invest-audit » : présentation de la page Sourcing.
// Données fictives (exemples issus des tests, données fictives), aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const P = await import("../src/Invest/sourcingPresentation.mjs");
const jsx = lire("src/Invest/Sourcing.jsx");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

ok("5 onglets dans l'ordre demandé, « Opportunités » renommé « Annonces à qualifier »", () => {
  assert.deepEqual(P.ONGLETS_SOURCING.map((o) => o.label),
    ["Vue d’ensemble", "Annonces à qualifier", "Recherches portails", "Importer", "Paramètres & historique"]);
  assert.deepEqual(P.ONGLETS_SOURCING.map((o) => o.id), ["dashboard", "annonces", "recherches", "import", "parametres"]);
});

ok("l'ancien nom d'onglet n'apparaît plus nulle part dans la page", () => {
  assert.ok(!/label: "Opportunités"/.test(jsx));
  assert.ok(!jsx.includes("Opportunités à qualifier"));
  assert.ok(!jsx.includes("Importer des annonces”"));
  assert.ok(!jsx.includes("Paramètres & logs"));
  assert.ok(jsx.includes("Annonces à qualifier"));
});

ok("tuiles : baisses de prix et +45 j toujours « Suivi non disponible », jamais 0, et aucune collecte promise", () => {
  assert.equal(P.TEXTE_SUIVI_NON_DISPONIBLE, "Suivi non disponible");
  const baisses = jsx.match(/libelle="Baisses de prix"[^\n]*/)[0];
  const anciens = jsx.match(/libelle="En ligne depuis \+45 j"[^\n]*/)[0];
  for (const l of [baisses, anciens]) { assert.match(l, /valeur=\{null\}/); assert.match(l, /texteIndisponible=\{TEXTE_SUIVI_NON_DISPONIBLE\}/); }
  assert.ok(!/stats\.(drops|old)/.test(jsx.slice(jsx.indexOf("<TuileChiffre"))));
  assert.ok(!/collecte automatique (sera|va|arrive)/i.test(P.EXPLICATION_SUIVI));
});

ok("tuiles chiffrées : liste pas chargée -> non disponible (null) ; 0 annonce reste un vrai 0", () => {
  assert.deepEqual(P.valeursTuilesSourcing(null), { total: null, hot: null, toContact: null });
  assert.deepEqual(P.valeursTuilesSourcing({ total: 0, hot: 0, toContact: 0 }), { total: 0, hot: 0, toContact: 0 });
});

ok("5 tuiles Rénovation et en-tête « Sourcing » avec « Ajouter des annonces »", () => {
  assert.equal((jsx.match(/<TuileChiffre /g) || []).length, 5);
  for (const l of ["Annonces repérées", "Opportunités A / A+", "À contacter", "Baisses de prix", "En ligne depuis +45 j"]) assert.ok(jsx.includes(`libelle="${l}"`), l);
  assert.match(jsx, /titre="Sourcing"/);
  assert.match(jsx, /Ajouter des annonces/);
  assert.ok(!jsx.includes("Radar d’opportunités immobilières"));
});

ok("Comment ça marche : 4 étapes dans l'ordre demandé", () => {
  assert.deepEqual(P.ETAPES_COMMENT_CA_MARCHE.map((e) => e.titre), ["Mes recherches", "Ouvrir les portails", "Coller les annonces", "Qualifier"]);
  assert.match(jsx, /Comment ça marche · 4 étapes/);
  assert.match(jsx, /titre="Meilleures annonces"/);
});

ok("couleur du trait par catégorie A+ à D", () => {
  assert.deepEqual(["A+", "A", "B", "C", "D"].map(P.tonDeCategorie), ["vert", "vert", "bleu", "orange", "gris"]);
  assert.equal(P.tonDeCategorie(undefined), "gris");
});

ok("action par ligne : Créer le bien pour A et A+, Qualifier pour les autres, Bien créé si déjà fait", () => {
  assert.equal(P.actionDeLigne("A+", false).libelle, "Créer le bien");
  assert.equal(P.actionDeLigne("A", false).libelle, "Créer le bien");
  for (const c of ["B", "C", "D", undefined]) assert.equal(P.actionDeLigne(c, false).libelle, "Qualifier");
  assert.equal(P.actionDeLigne("A", true).type, "deja");
});

ok("€/m² : calculé seulement avec prix et surface, sinon null (jamais 0)", () => {
  assert.equal(P.prixAuM2(180000, 150), 1200);
  assert.equal(P.prixAuM2(180000, 0), null);
  assert.equal(P.prixAuM2("", 80), null);
});

ok("les deux onglets utilisent la même liste ; plus de grand cadre photo vide", () => {
  assert.equal((jsx.match(/<ListeAnnonces/g) || []).length, 2);
  assert.ok(!/width: 220, height: 150/.test(jsx));
  assert.ok(!/minWidth: 1540/.test(jsx));
  assert.match(jsx, /TableauContraste/);
  assert.match(jsx, /data-annonce-carte/); // cartes sur téléphone
});

ok("import : plus de « score 0, catégorie D » avant saisie", () => {
  assert.equal(P.TEXTE_NOTE_EN_ATTENTE, "La note s'affichera dès que le prix et la surface seront saisis");
  assert.equal(P.noteDisponible("", ""), false);
  assert.equal(P.noteDisponible(150000, ""), false);
  assert.equal(P.noteDisponible("", 80), false);
  assert.equal(P.noteDisponible(150000, 80), true);
  assert.match(jsx, /TEXTE_NOTE_EN_ATTENTE/);
});

ok("recherche de la liste : titre, ville, code postal", () => {
  const a = { titre: "Maison à rénover", ville: "Ville Test", code_postal: "00000" };
  assert.ok(P.annonceCorrespond(a, "rénover"));
  assert.ok(P.annonceCorrespond(a, "ville test"));
  assert.ok(P.annonceCorrespond(a, "00000"));
  assert.ok(!P.annonceCorrespond(a, "immeuble"));
  assert.ok(P.annonceCorrespond(a, ""));
});

ok("paramètres : champs dans la police normale, formulaire de critère compact", () => {
  assert.match(jsx, /fontFamily: "inherit"/);
  assert.ok(!/Mono/.test(jsx));
  assert.ok(!jsx.includes("Les valeurs multiples se saisissent avec des virgules"));
});

ok("téléphone : tuiles sur deux colonnes, onglets qui défilent", () => {
  assert.match(jsx, /max-width:767px[\s\S]*inv-src-tuiles\{grid-template-columns:repeat\(2/);
  assert.match(jsx, /overflow-x:auto;flex-wrap:nowrap/);
});

ok("règles de score et données inchangées (fonctions toujours présentes, aucune requête ajoutée)", () => {
  assert.match(jsx, /function getCategory\(score\)/);
  assert.match(jsx, /if \(n >= 80\) return "A\+"/);
  assert.match(jsx, /function computeSourcingAnalysis/);
  // tâche 12 : fréquence et score d'alerte non touchés ici
  assert.match(jsx, /score_min_alerte/);
});

ok("module de présentation pur (pas d'accès base, pas d'horloge)", () => {
  const src = lire("src/Invest/sourcingPresentation.mjs");
  assert.ok(!/supabase|Date\.now|new Date|fetch\(/.test(src));
});

ok("entrée dans le journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Sourcing/);
});

console.log(`\n${n} vérifications OK`);
