#!/usr/bin/env node
// Vérifie le bloc « Hauteurs par pièce » de Profero Plan (onglet Plan ›
// Contraintes, demande de François du 17/12/2026 : « il peut y avoir plusieurs
// hauteurs sous plafond dans un même étage »).
//
//   node scripts/verif-plan-hauteurs-pieces.mjs
//
//   1. lignes affichées : une par pièce (nom et surface du moteur), hauteur
//      propre (« 2,62 m » + état « Confirmée » / à confirmer), sinon « hauteur
//      du niveau (2,50 m) », sinon « non mesurée » (jamais une valeur par défaut
//      présentée comme mesurée) ; hauteur prise par la découpe = hauteurPiece
//      du générateur (une hauteur à confirmer n'est pas utilisée) ;
//   2. saisie : opérations IDENTIQUES à celles de la fiche de la pièce
//      (« Ajouter une contrainte rattachée », « Enregistrer les valeurs »,
//      « Confirmation », « Supprimer la contrainte ») et même état du plan
//      obtenu ; création en une seule version (une seule annulation) ;
//      vider = suppression (retour à la hauteur du niveau) ;
//   3. lecture seule : étude archivée, ancienne version affichée, pièce ou
//      hauteur verrouillée → aucune opération ; format français (2,62) ;
//   4. écrans : bloc sous le plan des contraintes, écrit par executerActionPlan
//      (versions, Annuler / Ctrl+Z), rappel des rampants, lien depuis le
//      formulaire de niveau ; téléphone ; journal des MAJ ; étape du workflow.
//
// Exemple issu des tests, données fictives (plan construit ici, 4 pièces).
// Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const H = await charger("src/Division/ecrans/contraintes/hauteursPieces.mjs");
const O = await charger("src/Division/contraintes/outilsSaisie.mjs");
const { appliquerOperations } = await charger("src/Division/etat/operations.mjs");
const { hauteurPiece } = await charger("src/Division/generateur/hauteurs.mjs");

// ── Plan de test (données fictives) ──────────────────────────────────────────
const carre = (x, y, c) => ({ type: "Polygon", coordinates: [[[x, y], [x + c, y], [x + c, y + c], [x, y + c], [x, y]]] });
const piece = (n, x, aire, extra = {}) => ({ kind: "POLYGON", layer: `Piece__${n}`, geometry: carre(x, 0, 3), area_m2: aire, label_point: [x + 1.5, 1.5],
  element_type: "ROOM", classification: "IDENTIFIED", classification_source: "USER_CONFIRMATION", properties: {}, locked: false, comment: null, ...extra });
const hsp = (cible, h, confirmation, extra = {}) => ({ category: "GEOMETRY", type: "CEILING_HEIGHT", geometry: null, target_stable_id: cible, values: { height_m: h },
  existence: "EXISTING", confirmation, origin: "USER", locked: false, comment: null, level_id: "niv-1", ...extra });
const ETAT = {
  objects: { p1: piece(1, 0, 11.7), p2: piece(2, 4, 9.25), p3: piece(3, 8, 7.5), p4: piece(4, 12, 6, { locked: true }) },
  constraints: { "c-1": hsp("p1", 2.62, "CONFIRMED"), "c-3": hsp("p3", 2.1, "OBSERVED") },
};
const NIVEAU = { id: "niv-1", libelle: "RDC", hsp_m: 2.5 };
const NIVEAU_SANS = { id: "niv-2", libelle: "R+1", hsp_m: null };
const NIV = "niv-1";

// ── 1. Lignes affichées ──────────────────────────────────────────────────────
const L = H.lignesHauteurs(ETAT, NIVEAU);
const par = Object.fromEntries(L.map((l) => [l.id, l]));
ok(L.map((l) => l.nom).join() === "Pièce 1,Pièce 2,Pièce 3,Pièce 4" && par.p1.surface === "11,70 m²" && par.p2.surface === "9,25 m²",
  `une ligne par pièce, nom et surface du moteur (${L.map((l) => `${l.nom} ${l.surface}`).join(" · ")})`);
ok(par.p1.source === "propre" && par.p1.texte === "2,62 m" && par.p1.etat === "Confirmée" && !par.p1.aConfirmer && par.p1.decoupe === "2,62 m",
  "hauteur propre confirmée : « 2,62 m · Confirmée », utilisée par la découpe");
ok(par.p2.source === "niveau" && par.p2.texte === "hauteur du niveau (2,50 m)" && par.p2.propre === null && par.p2.decoupe === "2,50 m",
  "sans hauteur propre : « hauteur du niveau (2,50 m) »");
ok(par.p3.source === "propre" && par.p3.texte === "2,10 m" && par.p3.etat === O.LIBELLE_CONFIRMATION.OBSERVED && par.p3.aConfirmer && par.p3.decoupe === "2,50 m",
  `hauteur propre à confirmer : « 2,10 m · ${par.p3.etat} », la découpe prend ${par.p3.decoupe} (hauteur du niveau)`);
ok(par.p4.verrouillee && !par.p1.verrouillee, "pièce verrouillée signalée");
const L2 = Object.fromEntries(H.lignesHauteurs(ETAT, NIVEAU_SANS).map((l) => [l.id, l]));
ok(L2.p2.source === "non_mesuree" && L2.p2.texte === "non mesurée" && L2.p2.decoupe === "non mesurée" && L2.p3.decoupe === "non mesurée" && L2.p1.texte === "2,62 m",
  "niveau sans hauteur : « non mesurée » (jamais une valeur par défaut), y compris pour la découpe d'une hauteur à confirmer");
const vide = { ...ETAT, constraints: { "c-1": hsp("p1", null, "CONFIRMED") } };
const Lv = Object.fromEntries(H.lignesHauteurs(vide, NIVEAU).map((l) => [l.id, l]));
ok(Lv.p1.source === "niveau" && Lv.p1.propre?.id === "c-1" && Lv.p1.texte === "hauteur du niveau (2,50 m)", "hauteur propre sans valeur : la ligne affiche la hauteur du niveau, la contrainte reste modifiable");
for (const l of [...L, ...Object.values(L2)]) {
  const attendu = hauteurPiece(ETAT, l.id, l === par[l.id] ? 2.5 : null);
  assert.equal(l.decoupe, H.texteMetres(attendu) ?? "non mesurée", `découpe ${l.id}`);
}
ok(true, "hauteur prise par la découpe = hauteurPiece du générateur (même service, aucun recalcul)");
const PREP = lire("src/Division/generateur/preparation.mjs");
ok(/c\.type === "CEILING_HEIGHT" && c\.target_stable_id === sid && c\.confirmation === "CONFIRMED"/.test(PREP) && /hauteurPiece/.test(lire("src/Division/ecrans/contraintes/hauteursPieces.mjs")),
  "générateur : seule une hauteur propre « Confirmée » est retenue (préparation et hauteurs) — l'écran le dit");
ok(H.resumeHauteurs(L) === "4 pièces · 2 hauteurs propres · 2 à la hauteur du niveau" && H.resumeHauteurs(H.lignesHauteurs(ETAT, NIVEAU_SANS)) === "4 pièces · 2 hauteurs propres · 2 non mesurées",
  `résumé : « ${H.resumeHauteurs(L)} »`);
ok(H.lignesHauteurs({ objects: {}, constraints: {} }, NIVEAU).length === 0, "plan sans pièce : aucune ligne (le bloc l'écrit)");

// ── 2. Saisie = opérations de la fiche ───────────────────────────────────────
const id = "11111111-2222-4333-8444-555555555555";
const appli = (etat, ops, nouvel = null) => {
  const r = appliquerOperations(etat, ops, NIV, nouvel ? { nouvelId: () => nouvel } : undefined);
  assert.ok(r.ok, JSON.stringify(r.erreur));
  return r.etat;
};
// Création (pièce sans hauteur propre).
const cr = H.operationsSaisie(par.p2, "2,62", { nouvelId: id });
const ficheOps = [O.operationOutil({ outil: "rattacher", cible: "p2", type: "CEILING_HEIGHT" }),
  O.operationOutil({ outil: "valeurs", contrainte: id, type: "CEILING_HEIGHT", saisie: { height_m: "2,62" } })];
ok(JSON.stringify(cr.ops) === JSON.stringify(ficheOps) && cr.nouvelId === id,
  `création : mêmes opérations que la fiche (${cr.ops.map((o) => o.op).join(" + ")}), identifiant fixé d'avance`);
const parFiche = appli(appli(ETAT, [ficheOps[0]], id), [ficheOps[1]]);
const parBloc = appli(ETAT, cr.ops, id);
ok(JSON.stringify(parBloc) === JSON.stringify(parFiche) && parBloc.constraints[id].values.height_m === 2.62 && parBloc.constraints[id].confirmation === "CONFIRMED",
  "création : même état du plan que la fiche (hauteur 2,62 m « Confirmée », valeur par défaut de la fiche), en une seule version");
ok(H.lignesHauteurs(parBloc, NIVEAU).find((l) => l.id === "p2").texte === "2,62 m" && hauteurPiece(parBloc, "p2", 2.5) === 2.62, "après saisie : la ligne et la découpe lisent 2,62 m");
// Mise à jour.
const maj = H.operationsSaisie(par.p1, "2,7");
ok(JSON.stringify(maj.ops) === JSON.stringify([O.operationOutil({ outil: "valeurs", contrainte: "c-1", type: "CEILING_HEIGHT", saisie: { height_m: "2,7" } })])
  && appli(ETAT, maj.ops).constraints["c-1"].values.height_m === 2.7, "mise à jour : « Enregistrer les valeurs » de la fiche (2,70 m)");
ok(H.operationsSaisie(par.p1, "2,62").ops.length === 0 && H.operationsSaisie(par.p1, "2.620").ops.length === 0, "même valeur : aucune version inutile");
// Vider = suppression.
const sup = H.operationsSaisie(par.p1, "  ");
ok(JSON.stringify(sup.ops) === JSON.stringify([O.operationOutil({ outil: "supprimer", contrainte: "c-1" })]), "champ vidé : « Supprimer la contrainte » de la fiche");
const apresSup = appli(ETAT, sup.ops);
ok(!apresSup.constraints["c-1"] && H.lignesHauteurs(apresSup, NIVEAU).find((l) => l.id === "p1").texte === "hauteur du niveau (2,50 m)", "après suppression : retour à « hauteur du niveau (2,50 m) »");
ok(H.operationsSaisie(par.p2, "").ops.length === 0, "champ vide sur une pièce sans hauteur propre : rien n'est écrit");
// Confirmation.
const conf = H.operationsConfirmation(par.p3, "CONFIRMED");
ok(JSON.stringify(conf.ops) === JSON.stringify([O.operationOutil({ outil: "confirmation", contrainte: "c-3", valeur: "CONFIRMED" })])
  && hauteurPiece(appli(ETAT, conf.ops), "p3", 2.5) === 2.1, "état : liste « Confirmation » de la fiche ; une fois confirmée, la découpe prend 2,10 m");
ok(H.operationsConfirmation(par.p1, "CONFIRMED").ops.length === 0 && H.operationsConfirmation(par.p2, "CONFIRMED").refus, "état inchangé : rien ; pièce sans hauteur propre : pas de liste");

// ── 3. Lecture seule, verrou, format français ────────────────────────────────
ok(H.operationsSaisie(par.p2, "2,62", { lectureSeule: true, nouvelId: id }).refus && H.operationsSaisie(par.p1, "", { lectureSeule: true }).refus
  && H.operationsConfirmation(par.p3, "CONFIRMED", { lectureSeule: true }).refus, "consultation seule : aucune opération (saisie, suppression, état)");
ok(/verrouillée/.test(H.operationsSaisie(par.p4, "2,40", { nouvelId: id }).refus), "pièce verrouillée : aucune opération");
const verrouC = { ...ETAT, constraints: { ...ETAT.constraints, "c-1": hsp("p1", 2.62, "CONFIRMED", { locked: true }) } };
ok(H.operationsSaisie(H.lignesHauteurs(verrouC, NIVEAU)[0], "2,7").refus, "hauteur verrouillée : aucune opération");
ok(H.lireHauteur("2,62").valeur === 2.62 && H.lireHauteur(" 2.62 ").texte === "2,62" && H.lireHauteur("2,6a").erreur && H.lireHauteur("0").erreur
  && H.lireHauteur("-2").erreur && H.lireHauteur("").vide, "format français : « 2,62 » (point accepté) ; illisible, 0 ou négatif refusés");
ok(H.texteMetres(2.5) === "2,50 m" && H.texteMetres(null) === null && H.saisieMetres(2.62) === "2,62", "affichage : « 2,50 m » ; champ prérempli « 2,62 »");
ok(H.operationsSaisie(par.p2, "2,6a", { nouvelId: id }).refus === "Hauteur illisible : écrivez par exemple 2,62.", "saisie illisible : message en clair, rien n'est écrit");

// ── 4. Écrans ────────────────────────────────────────────────────────────────
const E = "src/Division/ecrans";
const EC = lire(`${E}/contraintes/EcranContraintes.jsx`);
const BH = lire(`${E}/contraintes/BlocHauteursPieces.jsx`);
ok(/<BlocHauteursPieces T=\{T\} s=\{s\} etat=\{etatAffiche\} niveau=\{niveau\} lectureSeule=\{lectureSeule \|\| !!consultee\} occupe=\{enCours\}/.test(EC)
  && /onExecuter=\{\(operations, nouvelId\) => executer\("edition", \{ operations, nouvelId, selectionner: false \}\)\}/.test(EC),
  "onglet Plan › Contraintes : bloc sous le plan ; ancienne version affichée ou étude archivée = consultation seule");
ok(/executerActionPlan\(supabase, \{[^}]*action, operations, libelle,\s*\.\.\.\(nouvelId \? \{ nouvelId: \(\) => nouvelId \} : \{\}\)/.test(EC),
  "écriture par executerActionPlan : même versionnement que la fiche, annulable (Annuler / Ctrl+Z)");
ok(/\{!bloque && \(/.test(BH) && /const bloque = ro \|\| l\.verrouillee;/.test(BH) && /operationsSaisie\(l, texte/.test(BH) && /operationsConfirmation\(l, e\.target\.value/.test(BH),
  "ligne : aucun champ en consultation seule ni sur une pièce verrouillée ; saisie et état par le module pur");
ok(/inputMode="decimal"/.test(BH) && /placeholder="ex\. 2,62"/.test(BH) && /Object\.entries\(LIBELLE_CONFIRMATION\)/.test(BH),
  "champ décimal « ex. 2,62 » ; liste d'état aux libellés de la fiche");
ok(/\{AIDE_RAMPANT\}/.test(BH) && H.AIDE_RAMPANT === "Plafond en pente (combles) : dessinez un Rampant sur le plan (sur ordinateur).", "rappel des rampants");
ok(/n'est pas utilisée par la découpe/.test(H.AIDE_CONFIRMATION) && /non utilisée par la découpe \(elle prend \{l\.decoupe\}\)/.test(BH),
  "écran : une hauteur à confirmer n'est pas utilisée par la découpe (dit en tête et sur la ligne)");
ok(/flexWrap: "wrap"/.test(BH) && /flex: "1 1 160px", minWidth: 0/.test(BH) && !/minWidth: [3-9]\d\d/.test(BH) && /width: 96/.test(BH),
  "téléphone : une pièce par ligne qui passe à la ligne d'elle-même, aucune largeur minimale au-delà de l'écran (champs 44 px par telephone.mjs)");
const TEL = await charger(`${E}/telephone.mjs`);
ok(/min-height: 44px !important/.test(TEL.cssTelephone()) && /input:not\(\[type=checkbox\]\)/.test(TEL.cssTelephone()), "cibles de 44 px sur écran étroit (champ, bouton, liste)");
const FN = lire(`${E}/etude/FormNiveau.jsx`);
ok(FN.indexOf("Hauteur sous plafond (m)") < FN.indexOf("{QUESTION_HAUTEURS}") && FN.indexOf("{QUESTION_HAUTEURS}") < FN.indexOf("{DETAILS_NIVEAU}")
  && /export const QUESTION_HAUTEURS = "Hauteurs différentes selon les pièces \?"/.test(FN) && /export const LIEN_HAUTEURS = "Réglez-les dans l'onglet Plan"/.test(FN),
  "formulaire du niveau : « Hauteurs différentes selon les pièces ? Réglez-les dans l'onglet Plan » sous la hauteur sous plafond");
const CO = lire(`${E}/etude/ContenuOngletEtude.jsx`);
const BB = lire(`${E}/BlocBatiments.jsx`);
ok(/p\.onVuePlan\("contraintes"\); demanderDefilementHauteurs\(\); onAller\("plan"\)/.test(CO) && /onHauteursPieces=\{versHauteurs\}/.test(CO)
  && /plans\.parNiveau\?\.\[niveauEdite\.id\] \? \(\) => onHauteursPieces\(niveauEdite\) : null/.test(BB) && /id=\{ANCRE_HAUTEURS\}/.test(BH),
  "lien : onglet Plan › Contraintes du niveau, défilement jusqu'au bloc ; sans plan, texte sans lien");
ok(!/#[0-9a-f]{3,6}\b/i.test(BH) && !/textMuted/.test(BH) && lire(`${E}/contraintes/hauteursPieces.js`).trim() === 'export * from "./hauteursPieces.mjs";',
  "couleurs du thème seulement ; façade hauteursPieces.js");
const src = lire(`${E}/contraintes/hauteursPieces.mjs`).replace(/\/\/[^\n]*/g, "");
ok(!/supabase|Date\.now|new Date|Math\.random|window|document/.test(src), "hauteursPieces.mjs : module pur (ni base, ni horloge, ni navigateur)");
for (const f of ["contraintes/BlocHauteursPieces.jsx", "contraintes/EcranContraintes.jsx", "etude/FormNiveau.jsx", "BlocBatiments.jsx", "etude/ContenuOngletEtude.jsx"]) {
  const n = lire(`${E}/${f}`).split("\n").length;
  ok(n < 250, `${f} : ${n} lignes (composant court)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /hauteur sous plafond par pièce/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /non mesurée/.test(j.quoi) && /Contraintes/.test(j.comment), "journal des mises à jour : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
ok((WF.match(/node scripts\/verif-plan-hauteurs-pieces\.mjs/g) || []).length === 1 && /\n  rapides-[0-9]+:[\s\S]*run: node scripts\/verif-plan-hauteurs-pieces\.mjs/.test(WF)
  && WF.indexOf("verif-plan-hauteurs-pieces") < WF.indexOf("\n  base-embarquee-1:"), "workflow : une étape d'un lot rapides-*");

console.log(`\n${nb} contrôles OK — hauteurs par pièce (exemple issu des tests, données fictives).`);
