#!/usr/bin/env node
// Vérifie la nouvelle présentation de « Validation fin de journée »
// (ValidationJournee.jsx), demande de François du 05/12/2026 :
//  - module pur accueilValidation.mjs : cases du bandeau = mêmes valeurs et
//    mêmes textes que les anciennes cartes (recopiées ci-dessous) ; montant
//    inconnu « — » ou « … », jamais 0 € ;
//  - écran : bandeau MobileHero, regroupement en pastilles, comptes rendus
//    validés repliés par défaut ;
//  - RIEN NE CHANGE fonctionnellement : mêmes boutons Valider / Ouvrir, même
//    validation (Validation.jsx non modifié dans sa logique).
// Module pur et fichiers source (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-validation-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const A = await import("../src/Renovation/accueilValidation.mjs");
const { fmtEurJour } = await import("../src/Renovation/productionJourneeV1.mjs");
const T = A.TONS_VALIDATION;

// Anciennes cartes (ValidationJournee.jsx avant le 05/12/2026), recopiées telles quelles : valeur et sous-titre.
const fmtH = (h) => { const v = Math.round((parseFloat(h) || 0) * 100) / 100; return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "")).replace(".", ","); };
function anciennesCartes({ resume, productionJour, productionSemaine, nbValides }) {
  const out = [
    ["À valider", String(resume.aValider), resume.dontEcarts > 0 ? `dont ${resume.dontEcarts} avec écarts` : "aucun écart"],
    ["Validés", String(resume.valides), `${fmtH(resume.heuresValidees)} h enregistrées`],
  ];
  if (nbValides > 0) out.push(["Argent produit",
    productionJour == null ? "…" : productionJour.erreur ? "—" : productionJour.total != null ? fmtEurJour(productionJour.total) : productionJour.nbInconnus < productionJour.nbChantiers ? `${fmtEurJour(productionJour.totalConnu)} *` : "—",
    productionJour == null ? "chargement des relevés…" : productionJour.erreur ? "relevés illisibles : montant inconnu"
      : productionJour.total != null ? `sur ${productionJour.nbChantiers} chantier${productionJour.nbChantiers > 1 ? "s" : ""} validé${productionJour.nbChantiers > 1 ? "s" : ""}`
      : `* ${productionJour.texteTotal}`]);
  out.push([productionSemaine?.numero ? `Argent produit · semaine ${productionSemaine.numero}` : "Argent produit · semaine",
    productionSemaine == null ? "…" : productionSemaine.erreur ? "—" : productionSemaine.total != null ? fmtEurJour(productionSemaine.total) : `${fmtEurJour(productionSemaine.totalConnu)} *`,
    productionSemaine == null ? "chargement des relevés…" : productionSemaine.erreur ? "relevés illisibles : montant inconnu"
      : [productionSemaine.texteBornes, productionSemaine.texteInconnus && `* ${productionSemaine.texteInconnus}`].filter(Boolean).join(" · ")]);
  out.push(["Non envoyés", String(resume.nonEnvoyes.length),
    resume.nonEnvoyes.length > 0 ? resume.nonEnvoyes.map(n => `${n.ouvrier} (${n.chantier_nom || n.chantier_id})`).join(", ") : "tous reçus"]);
  out.push(["Heures déclarées", `${fmtH(resume.heuresDeclarees)} h`,
    resume.heuresAttendues == null ? "attendu : inconnu pour au moins un ouvrier" : `sur ${fmtH(resume.heuresAttendues)} h attendues`]);
  return out;
}
const nouvelles = (p) => A.tuilesValidationJournee(p).map(t => [t.libelle, t.valeur, t.sous]);

// Exemples issus des tests, données fictives.
const RESUME = { aValider: 3, dontEcarts: 1, valides: 2, heuresValidees: 15.5, heuresDeclarees: 31.25, heuresAttendues: 35,
  nonEnvoyes: [{ ouvrier: "OUVRIER FICTIF", chantier_nom: "CHANTIER FICTIF" }], progression: 0.4 };
const PJ = { total: 1234.5, nbChantiers: 2, nbInconnus: 0, totalConnu: 1234.5, texteTotal: "1 235 € produits", parChantier: {} };
const PJ_PARTIEL = { total: null, nbChantiers: 3, nbInconnus: 1, totalConnu: 800, texteTotal: "800 € au moins, 1 chantier sans relevé", parChantier: {} };
const PS = { numero: 49, total: 5000, totalConnu: 5000, texteBornes: "du lundi 30 nov. au vendredi 4 déc.", texteInconnus: null };

test("1. Cases du bandeau = anciennes cartes (valeurs et textes), cas courants", () => {
  for (const p of [
    { resume: RESUME, productionJour: PJ, productionSemaine: PS, nbValides: 2 },
    { resume: RESUME, productionJour: PJ_PARTIEL, productionSemaine: { ...PS, total: null, totalConnu: 3000, texteInconnus: "1 jour sans relevé" }, nbValides: 2 },
    { resume: { ...RESUME, dontEcarts: 0, nonEnvoyes: [], heuresAttendues: null }, productionJour: null, productionSemaine: null, nbValides: 0 },
    { resume: RESUME, productionJour: { erreur: "x" }, productionSemaine: { erreur: "x" }, nbValides: 1 },
    { resume: RESUME, productionJour: { total: null, nbChantiers: 1, nbInconnus: 1, totalConnu: 0, texteTotal: "inconnu" }, productionSemaine: PS, nbValides: 1 },
  ]) assert.deepEqual(nouvelles(p), anciennesCartes(p));
});

test("2. Montant inconnu : « … » en chargement, « — » en échec, jamais 0 €", () => {
  const charge = A.tuilesValidationJournee({ resume: RESUME, productionJour: null, productionSemaine: null, nbValides: 1 });
  assert.equal(charge.find(t => t.cle === "production_jour").valeur, "…");
  assert.equal(charge.find(t => t.cle === "production_semaine").valeur, "…");
  const echec = A.tuilesValidationJournee({ resume: RESUME, productionJour: { erreur: "x" }, productionSemaine: { erreur: "x" }, nbValides: 1 });
  assert.equal(echec.find(t => t.cle === "production_jour").valeur, "—");
  assert.equal(echec.find(t => t.cle === "production_semaine").valeur, "—");
  assert.ok(!A.tuilesValidationJournee({ resume: RESUME, nbValides: 0 }).some(t => t.cle === "production_jour"), "aucun validé : pas de case du jour");
});

test("3. Tons : écarts à regarder, non envoyés en alerte", () => {
  const t = Object.fromEntries(A.tuilesValidationJournee({ resume: RESUME, nbValides: 0 }).map(x => [x.cle, x.ton]));
  assert.equal(t.a_valider, T.ATTENTION); assert.equal(t.non_envoyes, T.ALERTE); assert.equal(t.valides, T.OK);
  const t2 = Object.fromEntries(A.tuilesValidationJournee({ resume: { ...RESUME, dontEcarts: 0, nonEnvoyes: [] }, nbValides: 0 }).map(x => [x.cle, x.ton]));
  assert.equal(t2.a_valider, T.NEUTRE); assert.equal(t2.non_envoyes, T.NEUTRE);
});

test("4. Résumé des validés et progression", () => {
  assert.equal(A.resumeValidesJournee(1, null), "1 compte rendu validé");
  assert.equal(A.resumeValidesJournee(2, PJ), "2 comptes rendus validés · 1 235 € produits");
  assert.equal(A.resumeValidesJournee(2, { erreur: "x", texteTotal: "?" }), "2 comptes rendus validés");
  assert.equal(A.pourcentageJournee(RESUME), 40);
  assert.equal(A.pourcentageJournee({ progression: null }), null, "inconnue : pas de barre");
  assert.deepEqual(A.tuilesValidationJournee({ resume: null }), []);
});

test("5. Module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/accueilValidation.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(src));
  assert.match(lire("src/Renovation/accueilValidation.js"), /export \* from "\.\/accueilValidation\.mjs";/);
});

const VJ = sansCommentaires(lire("src/Renovation/ValidationJournee.jsx"));
test("6. Écran : bandeau, pastilles, validés repliés", () => {
  assert.match(VJ, /<MobileHero /);
  assert.match(VJ, /<MobileTabs /);
  assert.match(VJ, /tuilesValidationJournee\(\{ resume, productionJour, productionSemaine, sousTraitanceJour, nbValides: valides\.length \}\)/);
  assert.match(VJ, /<MobileSection [^>]*title="Comptes rendus validés"/);
  assert.ok(!/<MobileSection [^>]*defaultOpen/.test(VJ), "validés repliés par défaut");
});

test("7. Rien ne change : mêmes actions", () => {
  assert.match(VJ, /onClick=\{\(\) => onValiderDirect\(r\)\}/);
  assert.match(VJ, /onClick=\{\(\) => onOuvrir\(r\.id\)\}/);
  assert.match(VJ, /onAppliquer\(t\.tache_id, v\)/);
  assert.ok(!/Tout valider/i.test(VJ), "pas de « tout valider d'un clic »");
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
