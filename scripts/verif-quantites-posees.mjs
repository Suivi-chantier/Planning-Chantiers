#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Vérification — quantités posées et photo « après » (étape 4 du nouveau
// compte rendu). Données FICTIVES de test.
//
//   1. Mode de suivi : m² / « m2 » / ml / m³ / U ≥ 2 en quantité ; quantité ≤ 1,
//      hors devis, Divers, « Suivi en % » en pourcentage ; quantité de tâche.
//   2. Calculs : point de départ, cumul, avancement, « terminée » qui prime,
//      conversion d'un % de l'ancien formulaire, jamais de quantité négative.
//   3. Carte de l'ouvrier : posé aujourd'hui, Terminé prérempli, dépassement
//      autorisé, Pas commencé / Bloqué à 0 h sans quantité.
//   4. Photo « après » : obligatoire sur Terminé ; hors connexion et bouton
//      enregistrés séparément ; jamais d'envoi bloqué.
//   5. Validation → pointages → avancement : tâche neuve, tâche déjà avancée,
//      deux ouvriers le même jour, dépassement, dévalidation puis
//      revalidation, terminée puis reprise, coexistence ancien formulaire.
//   6. Lignes et pointages en pourcentage STRICTEMENT inchangés.
//   7. SQL : colonnes et contrainte (>= 0) dans PGlite, migration rejouable.
//
//   node scripts/verif-quantites-posees.mjs
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import {
  MODE_QUANTITE, MODE_POURCENT, normaliserUnite, quantitePrevue, modeSuivi, pointDeDepart, avancementQuantite,
  conversionPourcent, quantiteValide, ecartTerminee, etatSuivi, fmtQuantite, libelleQuantite, sommesParTache,
  avancementRecalcule, repriseCorrigee, quantiteReprise, SUIVI_QUANTITE_ACTIF,
} from "../src/Renovation/suiviQuantite.mjs";
import {
  suiviDepuisInfo, changerQuantiteJour, appliquerChoixSuivi, apresMinutesSuivi, totalAvecJour, problemesLigne,
  etatEnvoi, finaliserLignesV2, serialiserLigneV2, brouillonV2VersV1, majPhotosApres, majPhotosAutres,
  photosAutres, photosApres, signalerPhotoImpossible, changerMinutes, appliquerChoix, resumeManques,
} from "../src/Renovation/compteRenduV2.mjs";
import { serialiserLigneV1 } from "../src/Renovation/compteRenduEnvoi.mjs";
import {
  lignesDepuisRapport, taskLinesPourPointages, suiviPourValidation, decisionQuantite, quantiteEffective,
  apresValidation, majTachesQuantite, majTachesApresDevalidation, appliquerPatches, decouperLigne, ligneBasculee,
} from "../src/Renovation/lignesValidation.mjs";
import { buildPointagesRapport, reporterQuantites } from "../src/pointagesRapport.mjs";

let nbOk = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); nbOk++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); nbOk++; };

// ── 1. Mode de suivi ────────────────────────────────────────────────────────
const O = (unite, quantite, libelle = "Doublage") => ({ unite, quantite, libelle });
// 30/11/2026 : suivi en surface coupé partout (décision de François). Le
// mécanisme reste testé « allumé » explicitement (sections 1 et 2) ; les
// sections 3 et 5 vérifient le comportement réel : tout se suit en %.
const ACTIF = { quantiteActive: true };
eq(SUIVI_QUANTITE_ACTIF, false, "suivi en surface coupé");
eq([modeSuivi({}, O("m²", 85)).mode, modeSuivi({}, O("m²", 85)).raison, etatSuivi({ quantite_reprise: 10 }, O("m²", 85), { validee: 20 }).mode],
  [MODE_POURCENT, "desactive", MODE_POURCENT], "tâche en m² : suivie en %, même déjà « allumée »");
const mode = (t, o) => modeSuivi(t, o, ACTIF).mode;
eq([normaliserUnite("m2"), normaliserUnite(" M² "), normaliserUnite("m3"), normaliserUnite("ML"), normaliserUnite("u"), normaliserUnite("ens"), normaliserUnite("")],
  ["m²", "m²", "m³", "ml", "U", null, null], "unités normalisées à la lecture (m2 = m², m3 → m³)");
eq([mode({}, O("m²", 85)), mode({}, O("m2", 85)), mode({}, O("ml", 12)), mode({}, O("m3", 3)), mode({}, O("U", 2))],
  [MODE_QUANTITE, MODE_QUANTITE, MODE_QUANTITE, MODE_QUANTITE, MODE_QUANTITE], "m², m2, ml, m³, U ≥ 2 : en quantité");
eq([mode({}, O("U", 1)), mode({}, O("m²", 1)), mode({}, O("m²", 0.5)), mode({}, O("m²", null)), mode({}, O("m²", "")), mode({}, O("ens", 10))],
  [MODE_POURCENT, MODE_POURCENT, MODE_POURCENT, MODE_POURCENT, MODE_POURCENT, MODE_POURCENT], "quantité ≤ 1 (même en m²), absente, unité inconnue : en %");
eq([modeSuivi({ hors_devis: true }, O("m²", 85), ACTIF).raison, modeSuivi({}, O("m²", 85, " Divers / HORS devis "), ACTIF).raison, modeSuivi({ suivi_pourcent: true }, O("m²", 85), ACTIF).raison],
  ["hors_devis", "divers", "force"], "hors devis, Divers, « Suivi en % » : en %");
eq([quantitePrevue({ quantite: 60 }, O("m²", 85)), quantitePrevue({}, O("m²", "85,5")), quantitePrevue({ quantite: 0 }, O("m²", 85))], [60, 85.5, 85],
  "quantité de la tâche prioritaire (0 ou vide : celle de l'ouvrage)");
eq(mode({ quantite: 1 }, O("m²", 85)), MODE_POURCENT, "quantité de tâche ≤ 1 : en %");

// ── 2. Calculs ──────────────────────────────────────────────────────────────
eq(pointDeDepart({ avancement: 40 }, 85), 34, "point de départ provisoire : 40 % × 85 = 34");
eq(pointDeDepart({ avancement: 40, quantite_reprise: 12 }, 85), 12, "point de départ figé : prioritaire");
eq([avancementQuantite({ cumul: 51, quantite: 85 }), avancementQuantite({ cumul: 120, quantite: 85 }), avancementQuantite({ cumul: 10, quantite: 85, terminee: true })],
  [60, 100, 100], "avancement = cumul / quantité, plafonné à 100 ; « terminée » prime");
eq(ecartTerminee({ terminee: true, cumul: 70, quantite: 85, unite: "m²" }), "terminée à 70 / 85 m²", "écart lisible");
eq(ecartTerminee({ terminee: true, cumul: 90, quantite: 85, unite: "m²" }), "", "pas d'écart si le cumul atteint la quantité");
eq([conversionPourcent({ pourcent: 60, quantite: 85, cumulAvant: 42 }), conversionPourcent({ pourcent: 40, quantite: 85, cumulAvant: 51 })],
  [9, 0], "conversion % → quantité : 60 % de 85 = 51, soit + 9 ; jamais négative");
eq([quantiteValide(-5), quantiteValide("12,456"), quantiteValide("")], [0, 12.46, 0], "quantité validée jamais négative, au centième");
eq([fmtQuantite(51.5), libelleQuantite(51, 85, "m²")], ["51,5", "51 / 85 m²"], "affichage");
eq(sommesParTache([{ tache_id: "a", quantite_validee: 2 }, { tache_id: "a", quantite_validee: "3,5" }, { tache_id: "b", quantite_validee: null }]), { a: 5.5 },
  "sommes par tâche (nulles ignorées)");
eq(avancementRecalcule({ quantite_reprise: 10, quantite: 50 }, O("m²", 85), 15), null, "Phasage V2 : plus de recalcul depuis les surfaces, l'avancement se saisit en %");
eq(avancementRecalcule({ avancement: 30 }, O("m²", 85), 0), null, "Phasage V2 : tâche pas allumée → l'avancement reste saisi en %");

// Correction d'un avancement surestimé par les comptes rendus (30/11/2026).
// Exemple issu des tests, données fictives.
eq(repriseCorrigee({ avancement: 60, quantite: 176.4, validee: 176.4 }), -70.56, "correction : 60 % de 176,4 − 176,4 validés = −70,56");
eq(pointDeDepart({ avancement: 100, quantite_reprise: -70.56 }, 176.4), -70.56, "point de départ négatif conservé");
{
  const s = etatSuivi({ quantite_reprise: -70.56 }, O("m²", 176.4), { validee: 176.4, ...ACTIF });
  eq([s.allumee, s.cumul, s.avancement], [true, 105.84, 60], "tâche corrigée : cumul 105,84 → 60 %");
  const s2 = etatSuivi({ quantite_reprise: -70.56 }, O("m²", 176.4), { validee: 194.04, ...ACTIF });
  eq(s2.avancement, 70, "compte rendu suivant (+17,64) : s'ajoute à la correction → 70 %");
  const s3 = etatSuivi({ quantite_reprise: -200 }, O("m²", 176.4), { validee: 10, ...ACTIF });
  eq([s3.cumul, s3.avancement], [0, 0], "cumul jamais négatif");
}
eq([quantiteReprise("-12,5"), quantiteReprise(""), quantiteReprise(3.456)], [-12.5, 0, 3.46], "correction saisie : négatif accepté, au centième");


// ── 3. Carte de l'ouvrier : en % même pour une tâche en m² ────────────────
const INFO = (extra = {}) => ({
  id: "t1", avancement: 0, heures_vendues: 0, hors_devis: false, hors_devis_marque: false,
  ouvrage_unite: "m2", ouvrage_quantite: 85, ouvrage_libelle: "Doublage",
  quantite: null, suivi_pourcent: false, quantite_reprise: null, quantite_terminee: false,
  quantite_validee: 0, quantite_en_attente: 0, ...extra,
});
const infos = (info) => ({ t1: info });
eq([suiviDepuisInfo(INFO()), suiviDepuisInfo(INFO({ quantite_reprise: 10, quantite_validee: 40 }))], [null, null],
  "tâche en m² (même allumée) : aucune surface sur la carte");
const L0 = { planifie: "Plaques", tache_id: "t1", statut: null, heures_reelles: "", avancement: "0", photos: [], remarque: "" };
const sq = suiviDepuisInfo(INFO());
let c = changerMinutes(appliquerChoix(L0, "en_cours"), 240);
eq(problemesLigne({ ...c, avancement: "" }, infos(INFO())), ["avancement"], "En cours : le % d'avancement est demandé, jamais une surface");
c = { ...c, avancement: "40" };
eq(problemesLigne(c, infos(INFO())), [], "carte en % complète");
ok(!("quantite_jour" in c) && !("unite" in c), "aucune surface sur la ligne");

// ── 4. Photo « après » : recommandée, JAMAIS exigée (décision du 14/10/2026)
const term = changerMinutes(appliquerChoix({ ...L0, photos: ["p-avant.jpg"] }, "termine"), 60);
eq(problemesLigne(term, {}), [], "Terminé sans photo « après » : rien à compléter, aucun bouton à toucher");
ok(etatEnvoi({ taches: [term], trajetMatin: "", trajetSoir: "", heuresIndirectes: [], cibleHeures: 1 }).peutEnvoyer,
  "Terminé sans photo « après » : l'envoi est possible (connecté)");
const avecApres = majPhotosApres(term, ["p-apres.jpg"]);
eq([avecApres.photos, photosApres(avecApres), photosAutres(avecApres)], [["p-avant.jpg", "p-apres.jpg"], ["p-apres.jpg"], ["p-avant.jpg"]],
  "photo « après » : ajoutée à photos (rien ne casse) et désignée dans photos_apres");
eq(problemesLigne(avecApres, {}), [], "avec la photo « après » : complète");
eq(majPhotosAutres(avecApres, []).photos, ["p-apres.jpg"], "retirer les autres photos garde la photo « après »");
eq(photosApres(majPhotosApres(avecApres, [])), [], "retirer la photo « après » la retire des deux listes");
const [fHors] = finaliserLignesV2([term], {}, { horsConnexion: true });
const [fSans] = finaliserLignesV2([term], {}, { horsConnexion: false });
const [fBouton] = finaliserLignesV2([signalerPhotoImpossible(term)], {}, { horsConnexion: false });
const [fOk] = finaliserLignesV2([avecApres], {});
eq([fSans.photo_apres_manquante, fSans.photo_apres_hors_connexion, fSans.photo_apres_bouton], [true, undefined, undefined], "connecté, sans photo : part, marquée « photo après manquante » (repère en Validation)");
eq([fHors.photo_apres_manquante, fHors.photo_apres_hors_connexion, fHors.photo_apres_bouton], [true, true, undefined], "hors connexion : part, marquée « hors connexion »");
eq([fBouton.photo_apres_manquante, fBouton.photo_apres_hors_connexion, fBouton.photo_apres_bouton], [true, undefined, true], "brouillon de l'ancien bouton (06-14/10) : relu, marqué « bouton »");
eq([fOk.photo_apres_manquante, fOk.photo_apres_bouton], [undefined, undefined], "avec photo : aucun marqueur");
const enCoursAvecBouton = finaliserLignesV2([{ ...signalerPhotoImpossible(term), statut: "en_cours" }], {})[0];
ok(!enCoursAvecBouton.photo_apres_bouton && !enCoursAvecBouton.photo_apres_manquante, "plus Terminé : marqueurs retirés");
const env = etatEnvoi({ taches: [term], trajetMatin: "", trajetSoir: "", heuresIndirectes: [], cibleHeures: 1, horsConnexion: true });
ok(env.peutEnvoyer, "hors connexion : l'envoi n'est jamais bloqué par la photo");
const sOk = serialiserLigneV2(fOk), sHors = serialiserLigneV2(fHors);
eq([sOk.photos_apres, sHors.photo_apres_manquante, sHors.photo_apres_hors_connexion], [["p-apres.jpg"], true, true], "envoyés sur la ligne");

// ── 4 bis. Ce qui empêche l'envoi, en clair (bouton grisé) ───────────────────
const jourManques = [
  { ...L0, planifie: "Pose des plaques" },                                                   // pas de statut
  { ...changerMinutes(appliquerChoix({ ...L0, planifie: "Bandes" }, "en_cours"), 60), avancement: "" }, // % manquant
  { ...avecApres, tache_id: "t9" },                                                            // complète (suivie en %)
];
const envM = etatEnvoi({ taches: jourManques, trajetMatin: "", trajetSoir: "", heuresIndirectes: [], cibleHeures: 3, infosParTache: infos(INFO()), indirectesInvalides: 1 });
eq(envM.lignesIncompletes.map(l => l.idx), [0, 1], "lignes incomplètes repérées par leur place dans la journée");
eq(resumeManques(envM, jourManques), [
  { type: "temps", texte: "place encore 1 h (temps des tâches, trajets ou heures indirectes)" },
  { type: "ligne", idx: 0, nom: "Pose des plaques", texte: "choisis un statut" },
  { type: "ligne", idx: 1, nom: "Bandes", texte: "indique l'avancement" },
  { type: "indirectes", texte: "complète tes heures indirectes (motif, chantier et heures)" },
], "liste en clair : temps restant, chaque tâche et ce qui lui manque (même sans statut), heures indirectes");
eq(resumeManques(etatEnvoi({ taches: [avecApres], trajetMatin: "", trajetSoir: "", heuresIndirectes: [], cibleHeures: 1 }), [avecApres]), [],
  "tout est complet : rien à montrer");
eq(resumeManques(etatEnvoi({ taches: [avecApres], trajetMatin: "", trajetSoir: "", heuresIndirectes: [], cibleHeures: 0.5 }), [avecApres])[0].texte,
  "tu dépasses de 30 min : retire du temps sur une tâche ou un trajet", "temps en trop : dit aussi");

// ── 5. Validation : une ligne en m² (rapport déjà envoyé) est validée en % ──
const OUVRAGES = () => [{ id: "o1", libelle: "Doublage", unite: "m2", quantite: 85, taches: [
  { id: "t1", nom: "Plaques", avancement: 0 },
  { id: "t2", nom: "Bandes", avancement: 40, quantite_reprise: 34 },   // allumée avant le 30/11
] }];
const rapport = (id, ouvrier, lignes) => ({ id, ouvrier, chantier_id: "ch", taches: lignes });
const LQ = (tache_id, q, extra = {}) => ({ planifie: tache_id, tache_id, phase_id: null, statut: "en_cours", heures_reelles: 2, avancement: 15, photos: [], remarque: "", quantite_jour: q, unite: "m2", ...extra });
for (const tid of ["t1", "t2"]) {
  eq(suiviPourValidation(OUVRAGES(), tid, 12), null, `${tid} : plus de suivi en surface en Validation`);
  const lignes = lignesDepuisRapport(rapport("r1", "Paul", [LQ(tid, 12)])).map(li => ({ ...li, qte: quantiteEffective(li, suiviPourValidation(OUVRAGES(), tid, 0)) }));
  eq(lignes[0].qte, null, `${tid} : surface déclarée ignorée`);
  const pts = buildPointagesRapport({ chantier_id: "ch", ouvrier: "Paul", dateISO: "2026-12-01", taux: 30, rapport_id: "r1", taskLines: taskLinesPourPointages(lignes) });
  ok(pts.every(p => !Object.keys(p).some(k => k.startsWith("quantite"))), `${tid} : pointage sans aucun champ de surface`);
  eq(majTachesQuantite({ ouvrages: OUVRAGES(), lignes, sommes: {}, rapportId: "r1", le: "x" }), {}, `${tid} : aucun avancement recalculé depuis une surface`);
  eq(majTachesApresDevalidation({ ouvrages: OUVRAGES(), tacheIds: [tid], sommes: {}, rapportId: "r1" }), {}, `${tid} : dévalidation sans recalcul de surface`);
}
const ligneV1 = serialiserLigneV2(finaliserLignesV2([{ ...L0, statut: "en_cours", heures_reelles: "2", avancement: "50" }], {})[0]);
eq(Object.keys(ligneV1).sort(), Object.keys(serialiserLigneV1({ ...L0, statut: "en_cours", heures_reelles: "2", avancement: "50" })).sort(),
  "ligne en % : AUCUN champ de plus que le format historique");

// ── 6. Pourcentage strictement inchangé ─────────────────────────────────────
const ancien = rapport("rv1", "Paul", [
  { planifie: "Ossature", tache_id: "t1", phase_id: null, statut: "faite", heures_reelles: 3, avancement: 100, photos: [], remarque: "" },
  { planifie: "Libre", tache_id: null, phase_id: null, statut: "en_cours", heures_reelles: 2, avancement: 20, photos: [], remarque: "x" },
]);
const lAnc = lignesDepuisRapport(ancien);
ok(lAnc.every(l => !("quantite_declaree" in l) && !("photos_apres" in l) && !("photo_apres_manquante" in l)), "rapport existant : lignes identiques à avant");
const ptsAnc = buildPointagesRapport({ chantier_id: "ch", ouvrier: "Paul", dateISO: "2026-10-06", taux: 30, rapport_id: "rv1", taskLines: taskLinesPourPointages(lAnc) });
ok(ptsAnc.every(p => !Object.keys(p).some(k => k.startsWith("quantite"))), "pointages en % : aucun champ de quantité");
eq(Object.keys(ptsAnc[0]).sort(), ["avancement_declare", "chantier_id", "date", "heures", "ouvrier", "phase_id", "phasage_id", "rapport_id", "tache_id", "taux_horaire", "type_pointage", "valide_par"].sort(),
  "pointage en % : exactement les colonnes d'avant");
eq(majTachesQuantite({ ouvrages: OUVRAGES(), lignes: lAnc, sommes: {}, rapportId: "rv1", le: "x" }), {}, "rapport en % : aucune tâche recalculée");

// ── 7. SQL dans PGlite ──────────────────────────────────────────────────────
const racine = fileURLToPath(new URL("..", import.meta.url));
const SQL = readFileSync(join(racine, "sql/202610_quantites_posees.sql"), "utf8");
ok(!/\bupdate\s+public\.|\bdelete\s+from|\binsert\s+into|create\s+policy|drop\s+policy/i.test(SQL), "SQL : aucune donnée modifiée, aucune policy touchée");
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");
const db = new PGlite();
await db.exec(`create table public.pointages (id serial primary key, tache_id text, heures numeric, avancement_declare integer);
  insert into public.pointages (tache_id, heures, avancement_declare) values ('t1', 2, 50);`);
await db.exec(SQL);
await db.exec(SQL);
nbOk++;
const cols = (await db.query(`select column_name from information_schema.columns where table_name = 'pointages' and column_name like 'quantite%' order by 1`)).rows.map(r => r.column_name);
eq(cols, ["quantite_declaree", "quantite_unite", "quantite_validee"], "trois colonnes ajoutées (migration rejouable)");
eq((await db.query(`select quantite_validee, heures, avancement_declare from public.pointages`)).rows, [{ quantite_validee: null, heures: "2", avancement_declare: 50 }],
  "pointage existant intact, colonnes vides");
let refuse = false;
try { await db.query(`insert into public.pointages (tache_id, heures, quantite_validee) values ('t1', 1, -1)`); } catch { refuse = true; }
ok(refuse, "quantité validée négative refusée par la base");
await db.query(`insert into public.pointages (tache_id, heures, quantite_declaree, quantite_validee, quantite_unite) values ('t1', 1, 4, 3.5, 'm²')`);
nbOk++;

console.log(`verif-quantites-posees : ${nbOk} contrôles OK`);
