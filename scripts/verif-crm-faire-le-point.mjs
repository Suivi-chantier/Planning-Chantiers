#!/usr/bin/env node
// Vérifie la tâche 1 du projet completion-avancement : « Faire le point » en un seul formulaire.
//
//   node scripts/verif-crm-faire-le-point.mjs
//
// Sans base ni réseau : module pur exécuté (transitions.mjs) sur des étapes fictives
// (exemple issu des tests, données fictives) + lecture statique du panneau d'étape.
//   - chaque statut choisi produit EXACTEMENT le patch du geste actuel correspondant (mêmes colonnes) ;
//   - seuls les statuts atteignables par un geste disponible sont proposés (jamais une transition refusée) ;
//   - « Bloquée » exige un motif ; la note s'ajoute au commentaire, jamais d'écrasement ;
//   - statut + qui agit + prochaine action + échéance + note = UNE seule modification ;
//   - panneau : bouton « Faire le point », gestes rares derrière « Autres actions », « Qui doit agir » au lieu de « Balle » ;
//   - `gesteInitial` (demande de la mission) toujours géré ; refus de la base affiché tel quel.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as TR from "../src/Invest/dossiers/transitions.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
const MODULE = sansCommentaires(lire("src/Invest/dossiers/transitions.mjs"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

const AUJ = "2026-12-16";
const STATUTS = ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"];
const ACTIFS = ["en_cours", "en_attente", "bloquee"];
const etape = (statut, extra = {}) => ({
  id: "e1", dossier_id: "d1", etape: "collecte", statut, operation_id: null, reprise_a_confirmer: false,
  balle: ACTIFS.includes(statut) ? "banque" : null, balle_utilisateur_id: null, balle_tiers_libelle: ACTIFS.includes(statut) ? "Banque fictive" : null,
  prochaine_action: "Relancer le dossier", prochaine_action_id: null, echeance: "2026-12-20",
  commentaire: "Ancien commentaire", blocage_motif: statut === "bloquee" ? "Pièce manquante" : null, ...extra,
});
// Saisie « telle qu'ouverte » : le formulaire est pré-rempli avec les valeurs actuelles.
const saisieDe = (e, extra = {}) => ({
  balle: e.balle || "profero", balle_utilisateur_id: e.balle_utilisateur_id || "", balle_tiers_libelle: e.balle_tiers_libelle || "",
  prochaine_action: e.prochaine_action || "", prochaine_action_id: e.prochaine_action_id || "",
  echeance: e.echeance ? String(e.echeance).slice(0, 10) : "", ...extra,
});

test("1. chaque statut choisi produit exactement le patch du geste actuel correspondant", () => {
  const cas = [
    ["a_venir", "en_cours", "demarrer"], ["en_cours", "en_attente", "mettre_en_attente"], ["en_cours", "bloquee", "bloquer"],
    ["en_cours", "terminee", "terminer"], ["en_attente", "en_cours", "reprendre"], ["en_attente", "bloquee", "bloquer"],
    ["en_attente", "terminee", "terminer"], ["bloquee", "en_cours", "debloquer"],
  ];
  for (const [de, vers, geste] of cas) {
    const e = etape(de);
    for (const note of ["", "Appel du client ce matin"]) {
      if (geste === "bloquer" && !note) continue;
      const s = saisieDe(e, { balle: "client", balle_tiers_libelle: "" });
      const point = TR.preparerPoint(e, { ...s, statut: vers, note }, AUJ);
      const attendu = TR.preparerGeste(e, geste, { ...s, motif: note }, AUJ);
      assert.deepEqual(point.erreurs, [], `${de} → ${vers} (${note || "sans note"})`);
      assert.equal(point.geste, geste, `${de} → ${vers} : geste ${geste}`);
      assert.deepEqual(point.patch, attendu.patch, `${de} → ${vers} : même patch que « ${geste} »`);
      assert.equal(point.patch.statut, vers);
    }
  }
  // Bloquée : le motif part dans blocage_motif (comme « Bloquer »), le commentaire n'est pas touché.
  const b = TR.preparerPoint(etape("en_cours"), saisieDe(etape("en_cours"), { statut: "bloquee", note: "Attente avis de valeur" }), AUJ);
  assert.equal(b.patch.blocage_motif, "Attente avis de valeur");
  assert.ok(!("commentaire" in b.patch));
  // Les dates (date_debut, date_fin, bloquee_depuis) restent posées par la base, comme pour les gestes.
  for (const [de, vers] of cas.map(([a, b2]) => [a, b2])) {
    const e = etape(de);
    const p = TR.preparerPoint(e, saisieDe(e, { statut: vers, note: "x" }), AUJ).patch;
    for (const col of ["date_debut", "date_fin", "bloquee_depuis", "reprise_a_confirmer"]) assert.ok(!(col in p), `${de} → ${vers} n'écrit pas ${col}`);
  }
});

test("2. seuls les statuts atteignables par un geste disponible sont proposés (jamais une transition refusée)", () => {
  const attendus = {
    a_venir: ["a_venir", "en_cours"],
    en_cours: ["en_cours", "en_attente", "bloquee", "terminee"],
    en_attente: ["en_attente", "en_cours", "bloquee", "terminee"],
    bloquee: ["bloquee", "en_cours"],
    terminee: ["terminee"],
    non_applicable: ["non_applicable"],
  };
  for (const s of STATUTS) {
    const choix = TR.statutsPoint(etape(s));
    assert.deepEqual(choix.map((c) => c.statut), attendus[s], s);
    for (const c of choix) {
      assert.ok(TR.transitionAutorisee(s, c.statut), `${s} → ${c.statut} autorisé`);
      if (c.geste) assert.ok(TR.gestesDisponibles(etape(s)).some((g) => g.cle === c.geste), `${c.geste} disponible depuis ${s}`);
    }
    // Un statut non proposé est refusé par la préparation.
    for (const vers of STATUTS.filter((v) => !attendus[s].includes(v))) {
      const r = TR.preparerPoint(etape(s), saisieDe(etape(s), { statut: vers, note: "motif" }), AUJ);
      assert.equal(r.patch, null, `${s} → ${vers} refusé`);
      assert.ok(r.erreurs.length > 0);
    }
  }
  // Libellés du conseiller.
  const l = Object.fromEntries(TR.statutsPoint(etape("en_cours")).map((c) => [c.statut, c.libelle]));
  assert.equal(l.en_attente, "On attend quelqu'un");
  assert.equal(l.bloquee, "Bloquée"); assert.equal(l.terminee, "Terminée"); assert.equal(l.en_cours, "En cours");
  assert.equal(TR.statutsPoint(etape("a_venir")).find((c) => c.statut === "en_cours").libelle, "En cours (démarrer)");
  // Étape d'opération (Rénovation) : rien n'est proposé, comme les gestes.
  assert.deepEqual(TR.statutsPoint(etape("en_cours", { operation_id: "op" })), []);
  assert.equal(TR.preparerPoint(etape("en_cours", { operation_id: "op" }), { statut: "en_cours", note: "x" }, AUJ).patch, null);
  // Gestes rares : Non applicable, Rouvrir, Confirmer la reprise — mêmes conditions qu'avant.
  assert.deepEqual(TR.gestesRares(etape("en_cours")).map((g) => g.cle), ["non_applicable"]);
  assert.deepEqual(TR.gestesRares(etape("terminee")).map((g) => g.cle), ["rouvrir"]);
  assert.deepEqual(TR.gestesRares(etape("non_applicable", { reprise_a_confirmer: true })).map((g) => g.cle), ["rouvrir", "confirmer_reprise"]);
  assert.deepEqual(TR.gestesRares(etape("bloquee")).map((g) => g.cle), []);
});

test("3. Bloquée exige un motif ; ailleurs la note est facultative et s'ajoute au commentaire sans l'écraser", () => {
  for (const de of ["en_cours", "en_attente"]) {
    const r = TR.preparerPoint(etape(de), saisieDe(etape(de), { statut: "bloquee", note: "  " }), AUJ);
    assert.equal(r.patch, null);
    assert.deepEqual(r.erreurs, ["Indiquez le motif du blocage (note)."]);
  }
  const t = TR.preparerPoint(etape("en_cours"), saisieDe(etape("en_cours"), { statut: "terminee" }), AUJ);
  assert.deepEqual(t.patch, { statut: "terminee" }, "Terminée sans note : statut seul");
  const n = TR.preparerPoint(etape("en_cours"), saisieDe(etape("en_cours"), { statut: "en_cours", note: "Client rappelé" }), AUJ);
  assert.deepEqual(n.patch, { commentaire: "Ancien commentaire\n16/12/2026 · Point : Client rappelé" });
  assert.equal(TR.preparerPoint(etape("en_cours", { commentaire: null }), saisieDe(etape("en_cours"), { note: "Premier" }), AUJ).patch.commentaire, "16/12/2026 · Point : Premier");
  const r = TR.preparerPoint(etape("en_attente"), saisieDe(etape("en_attente"), { statut: "en_cours", note: "Pièces reçues" }), AUJ);
  assert.ok(r.patch.commentaire.startsWith("Ancien commentaire\n"), "jamais d'écrasement");
  // Rien de changé : dit, jamais un enregistrement vide.
  const vide = TR.preparerPoint(etape("en_cours"), saisieDe(etape("en_cours")), AUJ);
  assert.equal(vide.patch, null);
  assert.deepEqual(vide.erreurs, ["Rien à enregistrer : aucune information n'a changé."]);
});

test("4. statut + qui agit + prochaine action + échéance + note = UNE seule modification", () => {
  const e = etape("en_cours");
  const r = TR.preparerPoint(e, saisieDe(e, {
    statut: "en_attente", balle: "notaire", balle_tiers_libelle: "Étude fictive",
    prochaine_action: "Recevoir le compromis", echeance: "2027-01-08", note: "Compromis envoyé au notaire",
  }), AUJ);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.patch, {
    balle: "notaire", balle_utilisateur_id: null, balle_tiers_libelle: "Étude fictive", statut: "en_attente",
    prochaine_action: "Recevoir le compromis", prochaine_action_id: null, echeance: "2027-01-08",
    commentaire: "Ancien commentaire\n16/12/2026 · Mettre en attente : Compromis envoyé au notaire",
  });
  // Sans changement de statut : qui agit + action + échéance, comme les gestes « Changer la balle », « Prochaine action », « Échéance ».
  const s = TR.preparerPoint(e, saisieDe(e, { balle: "profero", balle_utilisateur_id: "u1", prochaine_action: "", echeance: "" }), AUJ);
  const attendu = {
    ...TR.preparerGeste(e, "changer_balle", { balle: "profero", balle_utilisateur_id: "u1" }, AUJ).patch,
    ...TR.preparerGeste(e, "prochaine_action", { prochaine_action: "" }, AUJ).patch,
    ...TR.preparerGeste(e, "echeance", { echeance: "" }, AUJ).patch,
  };
  assert.deepEqual(s.patch, attendu);
  assert.deepEqual(s.patch, { balle: "profero", balle_utilisateur_id: "u1", balle_tiers_libelle: null, prochaine_action: null, prochaine_action_id: null, echeance: null });
  // Lien à une tâche ouverte, comme aujourd'hui.
  const lie = TR.preparerPoint(e, saisieDe(e, { prochaine_action: "Signer le mandat", prochaine_action_id: "t1" }), AUJ);
  assert.deepEqual(lie.patch, { prochaine_action: "Signer le mandat", prochaine_action_id: "t1" });
  // Qui agit inchangé : non réécrit. Statut non actif (à venir, terminée) : pas de « qui agit ».
  assert.ok(!("balle" in TR.preparerPoint(e, saisieDe(e, { note: "x" }), AUJ).patch));
  assert.ok(!("balle" in TR.preparerPoint(etape("a_venir"), saisieDe(etape("a_venir"), { note: "x" }), AUJ).patch));
  // Une date mal formée est refusée, comme avec le geste « Échéance ».
  assert.deepEqual(TR.preparerPoint(e, saisieDe(e, { echeance: "08/01/2027" }), AUJ).erreurs, ["Date d'échéance invalide."]);
  // Qui agit obligatoire pour un statut actif.
  assert.deepEqual(TR.preparerPoint(e, saisieDe(e, { statut: "en_attente", balle: "" }), AUJ).erreurs, ["Indiquez qui a la balle."]);
  // Module pur : ni base, ni horloge.
  assert.ok(!/supabase|Date\.now|new Date\(/.test(MODULE), "transitions.mjs reste pur");
  assert.match(lire("src/Invest/dossiers/transitions.js"), /export \* from "\.\/transitions\.mjs";/);
});

test("5. gesteInitial (demande de la mission) : ouvre « Faire le point » ou le geste rare demandé", () => {
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("en_cours"), "prochaine_action"), { mode: "point", statut: "en_cours", focus: "prochaine_action" });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("en_cours"), "echeance"), { mode: "point", statut: "en_cours", focus: "echeance" });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("en_cours"), "changer_balle"), { mode: "point", statut: "en_cours", focus: "balle" });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("en_cours"), "bloquer"), { mode: "point", statut: "bloquee", focus: "note" });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("a_venir"), "demarrer"), { mode: "point", statut: "en_cours", focus: null });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("terminee"), "rouvrir"), { mode: "geste", cle: "rouvrir" });
  assert.deepEqual(TR.ouvertureDepuisGeste(etape("terminee"), "prochaine_action"), { mode: "point", statut: "terminee", focus: "prochaine_action" });
  assert.equal(TR.ouvertureDepuisGeste(etape("terminee"), "bloquer"), null, "geste non permis : rien ne s'ouvre");
  // Panneau : la demande passe par les mêmes règles et ouvre le bon formulaire, souligné en doré ; mission close = lecture seule.
  assert.match(CARTE, /if \(!etape \|\| clos \|\| !gesteInitial\?\.geste\) return;/);
  assert.match(CARTE, /const g = gestesDisponibles\(etape\)\.find\(\(x\) => x\.cle === gesteInitial\.geste\);\s*if \(g\) ouvrirGeste\(g\);/);
  assert.match(CARTE, /const o = ouvertureDepuisGeste\(etape, g\.cle\);\s*if \(o\?\.mode === "point"\) \{ ouvrirPoint\(o\.statut, o\.focus\); return; \}/);
  assert.match(CARTE, /autoFocus=\{focus === "prochaine_action"\}/);
  assert.match(CARTE, /autoFocus=\{focus === "echeance"\}/);
});

test("6. panneau : « Faire le point », « Autres actions », « Qui doit agir », un seul Enregistrer → une seule écriture", () => {
  assert.match(CARTE, />Faire le point<\/button>/);
  assert.match(CARTE, /Autres actions \{autres \? "▴" : "▾"\}/);
  assert.match(CARTE, /setAutres\(\["terminee", "non_applicable"\]\.includes\(etape\?\.statut\)\)/, "étape terminée / non applicable : Rouvrir visible d'emblée");
  assert.match(CARTE, /\{autres && rares\.map\(\(g\) =>/);
  assert.match(CARTE, /const rares = clos \? \[\] : gestesRares\(etape\);/);
  assert.match(CARTE, /const choixStatut = clos \? \[\] : statutsPoint\(etape\);/);
  // Plus de rangée de tous les gestes.
  assert.ok(!/gestes\.map\(/.test(CARTE), "plus de rangée de boutons-gestes");
  // Vocabulaire conseiller.
  assert.ok(!/>Balle : </.test(CARTE) && !/Balle : \{v\}/.test(CARTE), "le mot « Balle » n'est plus affiché");
  assert.match(CARTE, /Qui doit agir : /);
  assert.match(CARTE, /Où en est l'étape \?/);
  assert.match(CARTE, /Prochaine action/); assert.match(CARTE, /Pour quand \?/);
  for (const [k, v] of Object.entries({ profero: "Moi / un collègue", client: "Le client", banque: "La banque", notaire: "Le notaire", tiers: "Un tiers" })) {
    assert.equal(TR.LIBELLES_QUI_AGIT[k], v);
  }
  // Une seule écriture dans invest_dossier_etapes : le patch du point OU du geste rare.
  assert.equal((CARTE.match(/from\("invest_dossier_etapes"\)\.update\(patch\)/g) || []).length, 1);
  assert.match(CARTE, /preparerPoint\(etape, saisie, aujourdhui\)/);
  assert.match(CARTE, /preparerGeste\(etape, geste\.cle, saisie, aujourdhui\)/);
  assert.equal((CARTE.match(/>Enregistrer<\/button>/g) || []).length, 1, "un seul bouton Enregistrer partagé");
  // Refus de la base affiché tel quel (erreur ou 0 ligne).
  assert.match(CARTE, /if \(error \|\| !data\?\.length\) \{[\s\S]{0,80}setErreurs\(\[error \? error\.message : "Modification refusée \(droits insuffisants ou étape introuvable\)\."\]\);/);
  // Terminée avec tâches ouvertes : le choix « laisser / non concerné » reste, sans suppression.
  assert.match(CARTE, /\{gesteCible === "terminer" && choixTaches\}/);
  assert.match(CARTE, /if \(cleStatut === "terminer" && tachesAFermer === "non_concerne" && taches\.ouvertes\.length\)/);
  assert.ok(!/\.delete\(/.test(CARTE), "aucune suppression");
  // Motif obligatoire seulement pour Bloquée.
  assert.match(CARTE, /const libelleNote = gesteCible === "bloquer" \? "Motif du blocage \*" : "Note \(facultative, ajoutée au commentaire\)";/);
  // Mode fenêtre (hors ligne) inchangé : même contenu dans le panneau latéral.
  assert.match(CARTE, /if \(enLigne\) return <div data-etape-en-ligne=\{cle\}[^>]*>\{contenu\}<\/div>;/);
  assert.match(CARTE, /role="dialog"[\s\S]*?\{contenu\}/);
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
