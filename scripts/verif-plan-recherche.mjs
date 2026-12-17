#!/usr/bin/env node
// Vérifie l'écran de recherche « Bien ou opération » de Profero Plan (projet
// plan-decoupe-premiers-retours, tâche 3 ; demande de François du 17/12/2026 :
// la liste déroulante de 123 biens et 41 opérations était trop longue).
//   1. recherche à chaque frappe sur référence, adresse, ville, nom de
//      l'opération, sans accents ni casse, mots dans n'importe quel ordre ;
//   2. filtres combinables (type, conseiller / chargé d'affaires, ville, avis,
//      « avec une étude ») ; « Non renseigné » est une valeur filtrable ;
//      nombres par valeur (les autres filtres appliqués) ; compteur ;
//      message « aucun résultat » ;
//   3. nombre d'études par carte, l'étude d'un bien comptée aussi sur
//      l'opération qui en est issue ; études illisibles → nombre inconnu
//      (« études non lues »), jamais 0 ; archivées non comptées ;
//   4. « Études récentes » : les dernières modifiées, archivées exclues ;
//   5. biens et opérations archivés masqués ; champ vide « non renseigné » ;
//   6. branchements : page, présélection depuis la fiche d'un bien, lectures
//      (aucune relecture des biens ni des opérations), composants courts,
//      journal des MAJ, étape du workflow.
//
// Données fictives (exemple issu des tests). Node pur, aucune base, aucun réseau.
//
//   node scripts/verif-plan-recherche.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const MOD = "src/Division/ecrans/rechercheRattachement.mjs";
const R = await charger(MOD);

// ── 0. Module pur ────────────────────────────────────────────────────────────
const SRC = lire(MOD).replace(/\/\/[^\n]*/g, "");
ok(!/supabase|fetch\(|Date\.now|new Date|Math\.random|window\.|localStorage|sessionStorage/.test(SRC), "rechercheRattachement.mjs : module pur (aucune base, aucune horloge)");
ok(/export \* from "\.\/rechercheRattachement\.mjs";/.test(lire("src/Division/ecrans/rechercheRattachement.js")), "façade rechercheRattachement.js");

// Données fictives (exemple issu des tests).
const biens = [
  { id: "b1", reference_interne: "ANG-001", adresse: "3 rue Lebon", code_postal: "49000", ville: "Angers", statut: "Intéressant", conseiller_profero: "Tom Fourmond" },
  { id: "b2", reference_interne: "ECO-002", adresse: "Place de l'Église", code_postal: "49000", ville: "Écouflant", statut: "Offre envoyée", conseiller_profero: "" },
  { id: "b3", reference_interne: "ANG-003", adresse: "12 bd Foch", ville: "Angers", statut: "À négocier", conseiller_profero: "Matthieu Fumoleau" },
  { id: "b4", reference_interne: "PAS-004", adresse: "", ville: "", statut: null, conseiller_profero: null },
  { id: "bA", reference_interne: "ARCHIVE", ville: "Angers", archive_le: "2026-01-01" },
];
const operations = [
  { id: "o1", nom: "DÉPOT Briollay", adresse: "1 rue du Port, 49125 Briollay", charge_affaires_nom: "Loris Bessonneau" },
  { id: "o2", nom: "Villa Doutre", adresse: "", charge_affaires_nom: null },
  { id: "oA", nom: "Ancienne", adresse: "", archive_le: "2025-01-01" },
];
const etudes = [
  { id: "e1", invest_bien_id: "b1", nom: "Découpe ANG-001", created_at: "2026-12-01", updated_at: "2026-12-10" },
  { id: "e2", operation_id: "o1", nom: "TEST", created_at: "2026-12-02", updated_at: "2026-12-17" },
  { id: "e3", operation_id: "o1", nom: "Ancienne étude", archivee_le: "2026-12-05", updated_at: "2026-12-16" },
  { id: "e4", invest_bien_id: "b3", nom: "Sans mise à jour", created_at: "2026-12-12" },
];
const liens = [{ id: "o1", invest_bien_id: "b1" }];
const el = R.elementsRecherche({ biens, operations, etudes, liens });
const titres = (l) => l.map((e) => e.titre);

// ── 5. Archivés masqués, champs vides ───────────────────────────────────────
ok(el.length === 6 && !titres(el).includes("ARCHIVE") && !titres(el).includes("Ancienne"), "biens et opérations archivés masqués (6 éléments sur 8)");
const b4 = el.find((e) => e.id === "b4");
ok(R.afficherChamp(b4.adresse) === "non renseigné" && R.afficherChamp(b4.personne) === "non renseigné" && R.afficherChamp("  ") === "non renseigné",
  "champ vide → « non renseigné », jamais vide");
ok(b4.avis === "À qualifier" && el.find((e) => e.id === "b2").avis === "Intéressant",
  "avis du bien lu dans invest_biens.statut (avisDuBien : ancien statut traduit, vide → « À qualifier »)");
ok(el.find((e) => e.id === "o1").ville === "Briollay" && el.find((e) => e.id === "o2").ville === "" && R.villeDeAdresse("12 rue X") === "",
  "ville d'une opération lue dans son adresse (« 49125 Briollay ») ; illisible → non renseignée, jamais devinée");

// ── 1. Recherche ─────────────────────────────────────────────────────────────
const cherche = (q, f = {}) => titres(R.filtrerElements(el, { ...f, recherche: q }));
ok(egal(cherche("eglise ECOUFLANT"), ["ECO-002"]) && egal(cherche("écouflant église"), ["ECO-002"]), "sans accents ni casse, mots dans n'importe quel ordre");
ok(egal(cherche("ang-00"), ["ANG-001", "ANG-003"]) && egal(cherche("depot"), ["DÉPOT Briollay"]) && egal(cherche("briollay"), ["DÉPOT Briollay"]),
  "référence, nom de l'opération, ville tirée de l'adresse");
ok(egal(cherche("foch"), ["ANG-003"]) && egal(cherche("49000"), ["ANG-001", "ECO-002"]) && cherche("").length === 6, "adresse, code postal ; recherche vide = tout");

// ── 2. Filtres ───────────────────────────────────────────────────────────────
ok(egal(cherche("", { type: "operation" }), ["DÉPOT Briollay", "Villa Doutre"]) && cherche("", { type: "bien" }).length === 4, "filtre Biens Invest / Opérations Réno");
ok(egal(cherche("", { personne: "Non renseigné" }), ["ECO-002", "PAS-004", "Villa Doutre"]), "« Non renseigné » filtrable (conseiller ou chargé d'affaires vide)");
ok(egal(cherche("", { personne: "Non renseigné", type: "operation" }), ["Villa Doutre"]) && egal(cherche("", { ville: "Angers", avis: "À négocier" }), ["ANG-003"])
  && egal(cherche("ang", { ville: "Angers", avecEtude: true }), ["ANG-001", "ANG-003"]) && egal(cherche("", { avis: "Intéressant", type: "operation" }), []),
  "filtres combinés (type + conseiller, ville + avis, recherche + ville + avec une étude) ; un avis n'existe que pour un bien");
const opt = R.optionsFiltres(el, { type: "bien" });
ok(egal(opt.personnes, [{ valeur: "Matthieu Fumoleau", nombre: 1 }, { valeur: "Tom Fourmond", nombre: 1 }, { valeur: "Non renseigné", nombre: 2 }]),
  "nombre par conseiller (biens seulement quand le filtre Biens est actif), « Non renseigné » en dernier");
ok(egal(opt.types.map((t) => [t.cle, t.nombre]), [["tous", 6], ["bien", 4], ["operation", 2]]) && egal(opt.avis.map((a) => a.nombre), [1, 2, 1, 0]),
  "nombre par type (le filtre type ne se compte pas lui-même) et par avis (À qualifier, Intéressant, À négocier, Pas intéressant)");
ok(egal(R.optionsFiltres(el, { personne: "Paul Inconnu" }).personnes.find((p) => p.valeur === "Paul Inconnu"), { valeur: "Paul Inconnu", nombre: 0 }),
  "valeur choisie gardée visible (à 0) pour pouvoir l'enlever");
ok(R.optionsFiltres(el, {}).villes.at(-1).valeur === "Non renseigné" && R.optionsFiltres(el, {}).villes.find((v) => v.valeur === "Angers").nombre === 2, "villes avec leur nombre, archivés non comptés");
ok(R.compteurResultats(0) === "Aucun résultat" && R.compteurResultats(1) === "1 résultat" && R.compteurResultats(12) === "12 résultats", "compteur « N résultats »");
ok(R.messageAucunResultat({ recherche: "zzz", avis: "Intéressant" }) === "Aucun résultat pour « zzz » avec ces filtres"
  && R.messageAucunResultat({ recherche: "zzz" }) === "Aucun résultat pour « zzz »" && R.messageAucunResultat({ ville: "Paris" }) === "Aucun résultat avec ces filtres",
  "aucun résultat : « Aucun résultat pour « … » avec ces filtres »");
ok(!R.filtresActifs(R.FILTRES_VIDES) && R.filtresActifs({ recherche: " a" }) && R.filtresActifs({ type: "bien" }) && R.filtresActifs({ avecEtude: true }), "« Effacer les filtres » proposé dès qu'un filtre est actif");

// ── 3. Nombre d'études ───────────────────────────────────────────────────────
const n = (id) => el.find((e) => e.id === id).nbEtudes;
ok(n("b1") === 2 && n("o1") === 2 && n("b3") === 1 && n("b2") === 0, "études comptées en suivant bien ↔ opération (b1 : la sienne + celle de l'opération issue ; archivée non comptée)");
ok(R.optionsFiltres(el, {}).avecEtude === 3, "« Avec une étude » : 3 éléments");
const inconnu = R.elementsRecherche({ biens, operations, etudes: null, liens });
ok(inconnu.every((e) => e.nbEtudes === null) && R.libelleNbEtudes(null) === "études non lues" && R.libelleNbEtudes(0) === "aucune étude" && R.libelleNbEtudes(3) === "3 études",
  "études illisibles : « études non lues », jamais « aucune étude »");

// ── 4. Études récentes ───────────────────────────────────────────────────────
const rec = R.etudesRecentes(etudes, { biens, operations }, 5);
ok(egal(rec.map((r) => r.etude.id), ["e2", "e4", "e1"]) && rec[0].libelle === "opération « DÉPOT Briollay »" && rec[1].date === "2026-12-12",
  "études récentes : dernière mise à jour (sinon création) d'abord, archivées exclues, libellé du bien ou de l'opération");
ok(R.etudesRecentes(etudes, {}, 1).length === 1 && R.etudesRecentes(null, {}).length === 0, "nombre limité ; liste illisible → rien (pas d'étude inventée)");

// ── 6. Branchements ──────────────────────────────────────────────────────────
const P = lire("src/Division/ecrans/PagePlanV2.jsx");
ok(/<EcranRecherche T=\{T\} s=\{s\} listes=\{listes\} donnees=\{donneesRecherche\}/.test(P) && !/<select value=\{valeur\}/.test(P) && !/<optgroup/.test(P),
  "page : écran de recherche à la place de la liste déroulante");
ok(/lireDemandePlanBien\(stockageSession\(\)\)/.test(P) && /useState\(\(\) => \(bienDemande \? valeurRattachement\("bien", bienDemande\) : ""\)\)/.test(P),
  "présélection depuis la fiche d'un bien conservée (le bien s'ouvre directement)");
ok(/onClick=\{\(\) => choisir\(""\)\}/.test(P) && />Bien ou opération</.test(P) && /const ouvrirEtude = /.test(P), "« Changer » ramène à la recherche ; une étude récente s'ouvre directement");
const H = lire("src/Division/ecrans/recherche/useEtudesRecherche.js").replace(/\/\/[^\n]*/g, "");
ok(/listerEtudesActives\(supabase\)/.test(H) && /liensBiensOperations\(supabase\)/.test(H) && !/listerBiensPourPlan|chargerOperations/.test(H),
  "lectures : études et liens seulement ; biens et opérations repris de la page (pas relus)");
const L = lire("src/Division/visite/lectureVisiteBien.js");
ok(/COLS_BIEN_LISTE = "id, reference_interne, adresse, code_postal, ville, archive_le, statut, conseiller_profero"/.test(L) && /\.is\("archive_le", null\)/.test(L),
  "biens lus avec leur avis et leur conseiller, archivés exclus (même lecture qu'avant)");
ok(/listerEtudesActives[\s\S]*?\.is\("archivee_le", null\)/.test(lire("src/Division/donnees/etudesDonnees.js")), "études archivées non lues pour les compteurs");
for (const f of ["PagePlanV2.jsx", "recherche/EcranRecherche.jsx", "recherche/FiltresRecherche.jsx", "recherche/CarteResultat.jsx"]) {
  const l = lire(`src/Division/ecrans/${f}`).split("\n").length;
  ok(l <= 250, `${f} : ${l} lignes (composant court)`);
}
const F = lire("src/Division/ecrans/recherche/FiltresRecherche.jsx");
ok(/overflowX: "auto", flexWrap: etroit \? "nowrap" : "wrap"/.test(F), "téléphone : chaque ligne de filtres défile sur une ligne");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /recherche avec filtres/.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /Études récentes/.test(j.comment) && /Non renseigné/.test(j.quoi), "journal des MAJ : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-recherche\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-recherche\.mjs/.test(rapides2), "workflow : une étape du lot rapides-2");

console.log(`verif-plan-recherche : OK (${nb} contrôles)`);
