#!/usr/bin/env node
// Vérifie la tâche 3 du projet completion-avancement : « Terminée » propose de démarrer l'étape suivante.
//
//   node scripts/verif-crm-terminer-suivante.mjs
//
// Sans base ni réseau : modules purs exécutés (src/Invest/dossiers/parcours.mjs, transitions.mjs) sur des
// lignes d'étapes fictives (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - suivante = prochaine ligne « à venir » du même dossier, dans l'ordre du parcours ; lignes d'opération ignorées ;
//   - aucune suivante quand l'étape est la dernière ou qu'aucune étape à venir n'est enregistrée (et c'est dit) ;
//   - patch de démarrage identique au geste « demarrer » (+ prochaine action + échéance) ;
//   - case « Démarrer l'étape suivante » décochée par défaut (choix explicite, rien n'avance seul) ;
//   - trois écritures distinctes, dans l'ordre : étape, tâches, étape suivante ; aucune fonction serveur ;
//   - échec de la troisième écriture dit clairement (« … est terminée, mais … n'a pas pu être démarrée … ») ;
//   - les trois appelants fournissent la suivante calculée sur les lignes qu'ils ont déjà.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/dossiers/parcours.mjs";
import * as TR from "../src/Invest/dossiers/transitions.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
const FICHE = sansCommentaires(lire("src/Invest/dossiers/FicheDossier.jsx"));
const SURPLACE = sansCommentaires(lire("src/Invest/crm/MissionSurPlace.jsx"));
const CRM_ETAPE = sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx"));
const PARCOURS = sansCommentaires(lire("src/Invest/dossiers/parcours.mjs"));
const TRANSITIONS = sansCommentaires(lire("src/Invest/dossiers/transitions.mjs"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// Lignes fictives d'un dossier D1 (exemple issu des tests, données fictives).
const ligne = (etape, statut, extra = {}) => ({ id: `e-${etape}${extra.operation_id ? "-op" : ""}${extra.dossier_id && extra.dossier_id !== "D1" ? `-${extra.dossier_id}` : ""}`,
  dossier_id: "D1", operation_id: null, etape, statut, balle: null, balle_utilisateur_id: null, balle_tiers_libelle: null,
  prochaine_action: null, prochaine_action_id: null, echeance: null, commentaire: null, reprise_a_confirmer: false, ...extra });
const AUJ = "2026-12-16";

test("1. suivante = prochaine ligne « à venir » dans l'ordre du parcours (lignes non triées, étapes finies sautées)", () => {
  const lignes = [
    ligne("opportunites", "a_venir"), ligne("signature", "terminee"), ligne("recherche", "a_venir"),
    ligne("strategie", "non_applicable"), ligne("analyse", "en_cours"), ligne("documents", "terminee"), ligne("collecte", "terminee"),
  ];
  const s = P.etapeSuivante(lignes, "analyse");
  assert.equal(s.cle, "recherche");
  assert.equal(s.ligne.id, "e-recherche");
  assert.equal(s.numero, 6);
  assert.equal(s.libelle, "Recherche");
  assert.equal(s.raison, null);
  // Une étape déjà démarrée n'est jamais proposée : la suivante « à venir » vient après.
  const s2 = P.etapeSuivante([ligne("collecte", "en_cours"), ligne("documents", "en_cours"), ligne("analyse", "a_venir")], "collecte");
  assert.equal(s2.cle, "analyse");
  // Une étape « à venir » AVANT la courante n'est jamais proposée.
  const s3 = P.etapeSuivante([ligne("signature", "a_venir"), ligne("collecte", "en_cours"), ligne("documents", "a_venir")], "collecte");
  assert.equal(s3.cle, "documents");
});

test("2. lignes d'opération et lignes d'un autre dossier ignorées", () => {
  const lignes = [
    ligne("opportunites", "en_cours"),
    ligne("financement", "a_venir", { operation_id: "OP1" }),
    ligne("structuration", "a_venir", { dossier_id: "D2" }),
    ligne("structuration", "terminee"),
    ligne("acquisition", "a_venir"),
  ];
  const s = P.etapeSuivante(lignes, "opportunites");
  assert.equal(s.cle, "acquisition");
  assert.equal(s.ligne.id, "e-acquisition");
  assert.equal(s.ligne.operation_id, null);
  // Seule une ligne d'opération « à venir » après : rien n'est proposé.
  const r = P.etapeSuivante([ligne("acquisition", "en_cours"), ligne("suivi", "a_venir", { operation_id: "OP1" })], "acquisition");
  assert.equal(r.ligne, null);
});

test("3. aucune suivante : dernière étape du parcours, ou aucune étape à venir enregistrée (et c'est dit)", () => {
  const der = P.etapeSuivante([ligne("acquisition", "terminee"), ligne("suivi", "en_cours")], "suivi");
  assert.equal(der.ligne, null);
  assert.equal(der.raison, "Dernière étape du parcours.");
  const finies = P.etapeSuivante([ligne("strategie", "en_cours"), ligne("recherche", "terminee"), ligne("opportunites", "non_applicable")], "strategie");
  assert.equal(finies.ligne, null);
  assert.match(finies.raison, /Aucune étape à venir enregistrée/);
  const absentes = P.etapeSuivante([ligne("collecte", "en_cours")], "collecte");
  assert.equal(absentes.ligne, null);
  assert.match(absentes.raison, /Aucune étape à venir enregistrée/);
  assert.match(P.etapeSuivante([], "inconnue").raison, /inconnue/);
});

test("4. patch de démarrage = exactement le geste « demarrer » (+ prochaine action + échéance)", () => {
  const suiv = ligne("recherche", "a_venir");
  const saisie = { balle: "client", balle_utilisateur_id: "u1", balle_tiers_libelle: "x", prochaine_action: "Envoyer la liste des biens", echeance: "2026-12-20" };
  const r = TR.preparerDemarrageSuivante(suiv, saisie, AUJ);
  assert.deepEqual(r.erreurs, []);
  const geste = TR.preparerGeste(suiv, "demarrer", saisie, AUJ);
  assert.deepEqual(geste.erreurs, []);
  // Toutes les colonnes du geste, avec les mêmes valeurs…
  for (const [k, v] of Object.entries(geste.patch)) assert.deepEqual(r.patch[k], v, k);
  // … et seulement, en plus, la prochaine action et l'échéance.
  const enPlus = Object.keys(r.patch).filter((k) => !(k in geste.patch));
  assert.ok(enPlus.every((k) => ["prochaine_action", "prochaine_action_id", "echeance"].includes(k)), enPlus.join(","));
  assert.deepEqual(r.patch, { balle: "client", balle_utilisateur_id: null, balle_tiers_libelle: null, statut: "en_cours",
    prochaine_action: "Envoyer la liste des biens", prochaine_action_id: null, echeance: "2026-12-20" });
  // Même résultat que « Faire le point » sur la ligne suivante avec le statut « en cours ».
  assert.deepEqual(r.patch, TR.preparerPoint(suiv, { ...saisie, statut: "en_cours" }, AUJ).patch);
  // Sans prochaine action ni échéance : le geste « demarrer » seul, rien d'autre.
  const nu = TR.preparerDemarrageSuivante(suiv, { balle: "profero", balle_utilisateur_id: "u1" }, AUJ);
  assert.deepEqual(nu.patch, TR.preparerGeste(suiv, "demarrer", { balle: "profero", balle_utilisateur_id: "u1" }, AUJ).patch);
  assert.deepEqual(nu.patch, { balle: "profero", balle_utilisateur_id: "u1", balle_tiers_libelle: null, statut: "en_cours" });
  // Saisie de départ : reprend ce que la ligne porte déjà (rien n'est effacé sans le vouloir).
  const pre = ligne("recherche", "a_venir", { prochaine_action: "Déjà prévue", echeance: "2027-01-05T00:00:00" });
  const d = TR.saisieDemarrageSuivante(pre, "moi");
  assert.equal(d.prochaine_action, "Déjà prévue"); assert.equal(d.echeance, "2027-01-05"); assert.equal(d.balle_utilisateur_id, "moi");
  assert.deepEqual(TR.preparerDemarrageSuivante(pre, d, AUJ).patch, { balle: "profero", balle_utilisateur_id: "moi", balle_tiers_libelle: null, statut: "en_cours",
    prochaine_action: "Déjà prévue", echeance: "2027-01-05" });
});

test("5. démarrage refusé : ligne absente, d'opération, plus « à venir », qui agit manquant", () => {
  assert.equal(TR.preparerDemarrageSuivante(null, {}, AUJ).patch, null);
  assert.equal(TR.preparerDemarrageSuivante(ligne("suivi", "a_venir", { operation_id: "OP1" }), { balle: "client" }, AUJ).patch, null);
  const deja = TR.preparerDemarrageSuivante(ligne("recherche", "en_cours"), { balle: "client" }, AUJ);
  assert.equal(deja.patch, null); assert.match(deja.erreurs[0], /plus « à venir »/);
  const sansBalle = TR.preparerDemarrageSuivante(ligne("recherche", "a_venir"), { balle: "" }, AUJ);
  assert.equal(sansBalle.patch, null); assert.match(sansBalle.erreurs.join(" "), /Étape suivante : Indiquez qui a la balle/);
  const dateKo = TR.preparerDemarrageSuivante(ligne("recherche", "a_venir"), { balle: "client", echeance: "20/12/2026" }, AUJ);
  assert.equal(dateKo.patch, null);
});

test("6. message d'échec partiel clair", () => {
  const m = TR.messageEchecSuivante("analyse", "recherche", "Enchaînement interdit : Terminée → En cours.");
  assert.equal(m, "L'étape 4. Analyse est terminée, mais l'étape 6. Recherche n'a pas pu être démarrée : Enchaînement interdit : Terminée → En cours. Démarrez-la depuis le chemin.");
  assert.match(TR.messageEchecSuivante("analyse", "recherche", ""), /raison inconnue\. Démarrez-la depuis le chemin\.$/);
});

test("7. modules purs : aucune base, aucune horloge", () => {
  for (const [nom, src] of [["parcours", PARCOURS], ["transitions", TRANSITIONS]]) {
    assert.ok(!/supabase|new Date\(|Date\.now\(/.test(src), nom);
  }
});

test("8. case « Démarrer l'étape suivante » décochée par défaut, proposée seulement pour « Terminée »", () => {
  assert.match(CARTE, /const \[demarrerSuivante, setDemarrerSuivante\] = useState\(false\);/);
  assert.match(CARTE, /setDemarrerSuivante\(false\); setSaisieSuivante\(saisieDemarrageSuivante\(suivante\?\.ligne, monId\)\)/, "remise à décoché à chaque ouverture de « Faire le point »");
  assert.match(CARTE, /const etEnsuite = gesteCible === "terminer" && suivante && \(/);
  assert.match(CARTE, /type="checkbox" data-demarrer-suivante="oui" checked=\{demarrerSuivante\}/);
  assert.match(CARTE, /Démarrer l'étape suivante : \{suivante\.numero\}\. \{suivante\.libelle\}/);
  assert.match(CARTE, /Et ensuite \?/);
  assert.match(CARTE, /\{suivante\.raison\} Aucune étape suivante à démarrer\./, "absence de suivante dite");
  // Champs de démarrage : même composant « Qui doit agir ? », prochaine action, pour quand.
  assert.match(CARTE, /\{quiAgitPour\(saisieSuivante, majSuivante, false\)\}/);
  assert.match(CARTE, /const blocQuiAgit = quiAgitPour\(saisie, maj\);/);
  assert.match(CARTE, /majSuivante\("prochaine_action"/); assert.match(CARTE, /majSuivante\("echeance"/);
  // Écrite seulement si la case est cochée ET que l'étape est déclarée terminée.
  assert.match(CARTE, /const avecSuivante = estPoint && cleStatut === "terminer" && demarrerSuivante && !!suivante\?\.ligne;/);
});

test("9. trois écritures distinctes, dans l'ordre : étape, tâches, étape suivante ; préparée avant toute écriture", () => {
  const debut = CARTE.indexOf("const valider = async () => {");
  const fin = CARTE.indexOf("const ecrireTache = async");
  assert.ok(debut > 0 && fin > debut);
  const v = CARTE.slice(debut, fin);
  const prepa = v.indexOf("preparerDemarrageSuivante(suivante.ligne, saisieSuivante, aujourdhui)");
  const e1 = v.indexOf('supabase.from("invest_dossier_etapes").update(patch).eq("id", etape.id)');
  const e2 = v.indexOf('supabase.from("invest_mission_actions").update(faites.patch)');
  const e2b = v.indexOf('supabase.from("invest_mission_actions").update(patchNC)');
  const e3 = v.indexOf('supabase.from("invest_dossier_etapes").update(patchSuivante).eq("id", suivante.ligne.id).select("id")');
  for (const [n, i] of [["préparation", prepa], ["étape", e1], ["tâches faites", e2], ["tâches non concernées", e2b], ["suivante", e3]]) assert.ok(i > 0, n);
  assert.ok(prepa < e1, "suivante préparée avant la première écriture");
  assert.ok(e1 < e2 && e2 < e2b && e2b < e3, "ordre : étape, tâches, suivante");
  assert.ok(!/\.rpc\(/.test(v), "aucune fonction serveur");
  assert.equal((v.match(/from\("invest_dossier_etapes"\)\.update\(/g) || []).length, 2, "deux écritures d'étape exactement (courante, suivante)");
  // Échec (erreur ou 0 ligne) : message clair, affiché dans le panneau ; succès : ouverture de la suivante chez l'appelant.
  assert.match(v, /if \(eS \|\| !dS\?\.length\) \{\s*echecSuivante = messageEchecSuivante\(cle, suivante\.cle, eS \? eS\.message : "modification refusée/);
  assert.match(v, /setAlerteSuivante\(echecSuivante\)/);
  assert.match(v, /if \(suivanteDemarree\) onSuivanteDemarree\?\.\(suivante\.cle\);/);
  assert.match(CARTE, /\{alerteSuivante && <div data-alerte-suivante="oui" role="alert"/);
});

test("10. les appelants fournissent la suivante, calculée sur les lignes qu'ils ont déjà", () => {
  assert.match(CARTE, /suivante=\{etapeSuivante\(etapes, panneau\)\} onSuivanteDemarree=\{setPanneau\}/);
  assert.match(FICHE, /suivante=\{etapeSuivante\(donnees\.etapes, cle\)\} onSuivanteDemarree=\{\(c\) => setDepliee\(c\)\}/);
  assert.match(SURPLACE, /const suivante = useMemo\(\(\) => \(etape \? etapeSuivante\(siennes, etape\) : null\), \[siennes, etape\]\);/);
  assert.match(SURPLACE, /suivante=\{suivante\} onSuivanteDemarree=/);
  assert.ok(!/supabase|\.(update|insert|delete|upsert)\(/.test(SURPLACE), "MissionSurPlace ne lit ni n'écrit rien lui-même");
  assert.match(CRM_ETAPE, /onEnregistre=\{apres\} suivante=\{suivante\} onSuivanteDemarree=\{onSuivanteDemarree\}/);
  // Le panneau ne relit pas la base pour trouver la suivante.
  assert.ok(!/from\("invest_dossier_etapes"\)\.select/.test(CARTE.slice(CARTE.indexOf("export function PanneauEtape"))), "aucune lecture d'étapes dans le panneau");
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
