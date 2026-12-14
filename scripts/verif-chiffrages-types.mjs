#!/usr/bin/env node
// Vérifie les chiffrages types (T1, T2…) : règles du module pur
// chiffragesTypes.mjs (noms, séparation des listes, copie des ouvrages) et
// quelques garde-fous de la page Chiffrage et de la migration.
// Données fictives : aucun appel réseau, aucune base.
//   node scripts/verif-chiffrages-types.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const racine = new URL("../", import.meta.url);
const lire = (p) => readFileSync(new URL(p, racine), "utf8");
const m = await import(new URL("src/Renovation/chiffragesTypes.mjs", racine).href);

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); nb++; };

// ── Reconnaissance d'un type ────────────────────────────────────────────────
ok(m.estChiffrageType({ modele_nom: "T1" }), "modele_nom renseigné = type");
ok(!m.estChiffrageType({ modele_nom: null }), "NULL = chiffrage normal");
ok(!m.estChiffrageType({ modele_nom: "  " }), "nom blanc = chiffrage normal");
ok(!m.estChiffrageType({}), "colonne absente = chiffrage normal");
ok(!m.estChiffrageType(null), "projet absent = pas un type");

// ── Séparation des listes et tri naturel ───────────────────────────────────
const projets = [
  { id: "a", client_nom: "Durand" }, { id: "t10", modele_nom: "T10" },
  { id: "t2", modele_nom: "T2" }, { id: "b", client_nom: "Martin", modele_nom: null }, { id: "t1", modele_nom: "t1" },
];
const { chiffrages, types } = m.separerChiffrages(projets);
eq(chiffrages.map((p) => p.id), ["a", "b"], "les chiffrages clients restent dans leur liste, ordre conservé");
eq(types.map((p) => p.id), ["t1", "t2", "t10"], "types triés T1, T2, T10 (pas T1, T10, T2)");
eq(projets.map((p) => p.id), ["a", "t10", "t2", "b", "t1"], "la liste d'entrée n'est pas modifiée");

// ── Nom proposé et contrôle des noms ───────────────────────────────────────
eq(m.proposerNomType([]), "T1", "premier type : T1");
eq(m.proposerNomType([{ modele_nom: "T1" }, { modele_nom: "t2" }]), "T3", "suivant libre, sans tenir compte de la casse");
eq(m.proposerNomType([{ modele_nom: "T2" }]), "T1", "un trou est réutilisé");
ok(m.erreurNomType("", []) !== null, "nom vide refusé");
ok(m.erreurNomType("x".repeat(61), []) !== null, "nom trop long refusé");
ok(m.erreurNomType(" t1 ", [{ id: "x", modele_nom: "T1" }]) !== null, "doublon refusé (casse et espaces ignorés)");
eq(m.erreurNomType("T1", [{ id: "x", modele_nom: "T1" }], "x"), null, "renommer un type en gardant son nom est permis");
eq(m.erreurNomType("T4", [{ id: "x", modele_nom: "T1" }]), null, "nom libre accepté");

// ── Copie des ouvrages : le type n'est jamais touché ───────────────────────
const TYPE = "type-1", NOUVEAU = "chiffrage-neuf";
const lignes = [
  { id: "l1", projet_id: TYPE, created_at: "x", updated_at: "y", progbat_ligne_id: 77, bibliotheque_id: "b1", item: "P-001 : Receveur", zone: "Salle de bains", quantite: 1, prix_unitaire: 500, multi_ouvrage_id: "m1", ajustements_ligne: { texte: "fictif" } },
  { id: "l2", projet_id: TYPE, bibliotheque_id: "b2", item: "P-002 : Paroi", zone: "Salle de bains", quantite: 2, prix_unitaire: 300, multi_ouvrage_id: "m1" },
  { id: "l3", projet_id: TYPE, bibliotheque_id: null, item: "Ligne libre", zone: "Séjour", quantite: 3, prix_unitaire: 10, multi_ouvrage_id: null },
];
const multis = [{ id: "m1", projet_id: TYPE, libelle_commercial: "Salle de bains complète", lot_affichage: "Plomberie", zone: "Salle de bains", ajustement_ht: "-50", ordre: 1, principal_ligne_id: "l1", updated_at: "z" }];
const instantane = JSON.stringify({ lignes, multis });
let seq = 0;
const copie = m.copierOuvragesType({ lignes, multis, projetId: NOUVEAU, nouvelId: () => `n${++seq}` });
eq(JSON.stringify({ lignes, multis }), instantane, "le type (lignes et multi-ouvrages) n'est pas modifié par l'extraction");
eq(copie.lignes.length, 3, "toutes les lignes sont recopiées");
ok(copie.lignes.every((l) => l.projet_id === NOUVEAU), "les copies appartiennent au nouveau chiffrage");
ok(copie.lignes.every((l) => !["l1", "l2", "l3"].includes(l.id)), "chaque copie a un nouvel identifiant");
ok(copie.lignes.every((l) => !("created_at" in l) && !("updated_at" in l) && !("progbat_ligne_id" in l)), "horodatage et lien ProGBat non recopiés");
eq(copie.multis.length, 1, "multi-ouvrage recopié");
ok(copie.multis[0].id !== "m1" && copie.multis[0].projet_id === NOUVEAU, "multi-ouvrage copié avec un nouvel identifiant");
eq(copie.multis[0].principal_ligne_id, null, "principal posé après l'insertion des lignes");
eq(copie.multis[0].ajustement_ht, -50, "ajustement HT du multi-ouvrage repris en nombre");
const [c1, c2, c3] = copie.lignes;
eq([c1.multi_ouvrage_id, c2.multi_ouvrage_id], [copie.multis[0].id, copie.multis[0].id], "les lignes pointent vers la COPIE du multi-ouvrage, jamais vers celui du type");
ok(!("multi_ouvrage_id" in c3), "ligne hors multi-ouvrage : pas de rattachement inventé");
eq([c1.zone, c1.quantite, c1.prix_unitaire, c1.bibliotheque_id], ["Salle de bains", 1, 500, "b1"], "zone, quantité, prix et lien bibliothèque recopiés");
eq(c1.ajustements_ligne, { texte: "fictif" }, "ajustements de ligne recopiés");
eq(copie.principaux, [{ multiId: copie.multis[0].id, ligneId: c1.id }], "ouvrage principal du multi-ouvrage re-pointé vers la copie");
const sansMultis = m.copierOuvragesType({ lignes, multis: [], projetId: NOUVEAU, nouvelId: () => `k${++seq}` });
ok(sansMultis.lignes.every((l) => !("multi_ouvrage_id" in l)), "multi-ouvrages illisibles : lignes recopiées sans regroupement");
assert.throws(() => m.copierOuvragesType({ lignes, multis, nouvelId: () => "x" })); nb++;
assert.throws(() => m.copierOuvragesType({ lignes, multis, projetId: NOUVEAU })); nb++;

// ── Conditions de vente reprises ───────────────────────────────────────────
eq(m.conditionsDuType({ modele_nom: "T1", mode_coefficient: "global", coefficient_global_valeur: 1.3, client_nom: "x" }),
  { mode_coefficient: "global", coefficient_global_valeur: 1.3 }, "seules les conditions de vente suivent le type");

// ── Compte rendu : une ligne sans source est signalée, jamais cachée ───────
const r = m.resumeExtraction({ nomType: "T2", nbLignes: 5, nbRecalculees: 3, nbSansSource: 1 });
ok(/5 lignes recopiées/.test(r) && /3 recalculées/.test(r) && /1 ligne sans ouvrage/.test(r) && /reste inchangé/.test(r), "compte rendu complet");
ok(/aucun ouvrage/.test(m.resumeExtraction({ nomType: "T2", nbLignes: 0 })), "type vide : dit, pas présenté comme un succès");
ok(/mais/.test(m.resumeExtraction({ nomType: "T2", erreur: "boum" })), "erreur visible");

// ── Garde-fous de la page Chiffrage ────────────────────────────────────────
const page = lire("src/Renovation/PageInfoClient.jsx");
ok(page.includes('{!estType && <button onClick={()=>{ if (devisDejaCree || manquantsDevis.length === 0) setShowProgbat(true); }}'), "pas de bouton ProGBat sur un chiffrage type");
ok(page.includes("!estType && <EncartBudgetInvestChiffrage"), "pas d'encart budget Invest sur un chiffrage type");
ok(/filter\(t => !estType \|\| t\.id === "ouvrages"\)/.test(page), "un chiffrage type n'a que l'onglet Ouvrages");
ok(/parcours\?\.mode === "nouveau" && parcours\.typeId\) await recopierType\(parcours\.typeId, pid\)/.test(page), "la recopie passe par le parcours opération → chantier → client");
const fnRecopie = page.slice(page.indexOf("async function recopierType("), page.indexOf("async function confirmSuppProjet("));
ok(fnRecopie.length > 0, "fonction recopierType trouvée");
ok(!/\.(update|delete|upsert)\([^)]*\)\.eq\("(projet_)?id", typeId\)/.test(fnRecopie) && !/\.delete\(/.test(fnRecopie), "recopierType n'écrit ni ne supprime rien sur le type");
ok(page.includes("separerChiffrages(projets)"), "les deux listes viennent du module pur");
ok(lire("src/Renovation/Admin.jsx").includes('.is("modele_nom", null)'), "le tableau de bord Admin exclut les chiffrages types");

// ── Migration additive ─────────────────────────────────────────────────────
const sql = lire("supabase/migrations/20261214120000_chiffrages_types.sql").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
ok(/add column if not exists modele_nom text/.test(sql), "colonne modele_nom ajoutée");
ok(!/\b(drop|delete|update|truncate|rename)\b/.test(sql), "migration purement additive");

// ── Journal des MAJ ────────────────────────────────────────────────────────
ok(lire("src/Renovation/journalMaj.js").includes("Chiffrages types (T1, T2, T3…)"), "entrée du Journal des MAJ");

console.log(`✓ chiffrages types : ${nb} contrôles OK (données fictives)`);
