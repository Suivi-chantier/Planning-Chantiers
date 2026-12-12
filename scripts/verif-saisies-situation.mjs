// ─────────────────────────────────────────────────────────────────────────────
// verif-saisies-situation — valeurs forcées, lignes saisies à la main,
// chantiers en litige, chantiers finis du tableau d'avancement des situations
// (tâche 3c ; docs/projets/tableau-avancement-situations.md, étape 3).
//
//   1. Module pur situationAvancementSaisies.mjs (ni Supabase, ni horloge) + façade.
//   2. Saisies de l'écran (%, €, h) → valeurs enregistrées, et retour.
//   3. Valeur forcée : motif obligatoire, G / J refusées ; la case garde la
//      valeur forcée, F, H, I, P, Q suivent (mêmes formules), sous-totaux et
//      TOTAL aussi ; une valeur forcée sur une ligne absente est signalée.
//   4. Lignes manuelles : clé manuelle:<id>, bloc de l'opération ou litiges,
//      vide = « non saisi » (jamais 0), colonnes calculées vides calculées.
//   5. Litiges : date de début, levée, note sous la ligne ; bloc litiges hors
//      total à provisionner.
//   6. Chantiers finis : date de fin = passage en « terminé » du journal des
//      statuts (la reprise « statut complété » n'en est pas une) ; terminé
//      dans la période = encore dans la situation ; date inconnue dite.
//   7. Figer puis relire : forçages, lignes manuelles, litiges, chantiers
//      finis redonnent exactement la même situation.
//   8. Contrôles : ni fausse alerte sur une case forcée ou une ligne manuelle,
//      information « valeur forcée ».
//   9. Version corrigée : saisies recopiées, clés des lignes manuelles suivies.
//  10. Export Excel : valeur forcée dans la case + Remarque, saisie manuelle,
//      feuille CHANTIERS FINIS.
//  11. Écritures, écran, journal des statuts, workflow, journal des MAJ.
//
// Exemple issu des tests, données fictives : aucun chantier, devis ni montant
// réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import {
  completerSituation, lireSaisie, valeurPourSaisie, preparerForcage, champsLigneManuelle, formulaireLigneManuelle,
  ligneDepuisSaisieManuelle, litigeALaDate, preparerLitige, preparerLevee, dateFinChantier, lignesChantiersFinis,
  chantiersFinisPourExport, saisiesPourVersionCorrigee, lignesManuellesAReprendre, cleLigneManuelle,
  COLONNES_FORCABLES, CODE_SAISIE_MANUELLE, CODE_NON_SAISI, MOTIF_FINIS_AUCUN_ENREGISTRE,
} from "../src/Renovation/situationAvancementSaisies.mjs";
import { calculerSituationAvancement, ETAT_VALEUR, CLES_COLONNES } from "../src/Renovation/situationAvancement.mjs";
import { preparerSituation } from "../src/Renovation/situationAvancementDonnees.mjs";
import { figerSituation, reconstruireSituation, comparerFigees, figeeDepuisBase, BLOC } from "../src/Renovation/validationSituation.mjs";
import { controlerSituation, TYPE_CONTROLE, NIVEAU_ALERTE } from "../src/Renovation/controlesSituation.mjs";
import { exporterSituationExcel, NOM_FEUILLE_FINIS } from "../src/Renovation/exportSituationExcel.mjs";
import { entreeJournalChangementStatut } from "../src/Renovation/statutsChantier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg} : ${a} ≠ ${b}`);

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// ─── Données fictives ───────────────────────────────────────────────────────
const operations = [{ id: "op1", nom: "OPÉRATION TEST", ordre: 1 }];
const chantiers = [
  { id: "ch1", nom: "LOGEMENT A", operation_id: "op1", ordre: 1 },
  { id: "ch2", nom: "LOGEMENT B", operation_id: "op1", ordre: 2 },
  { id: "ch9", nom: "CHANTIER LITIGE", operation_id: null, ordre: 9, litige: true, noteLitige: "En litige depuis le 01/10/2026 : protocole en cours" },
];
const devis = [
  { id: 1, chantier_id: "ch1", code: "D-001", affaire: "7", libelle: "Logement A", montant_ht: 10000, avenant: false },
  { id: 2, chantier_id: "ch2", code: "D-002", libelle: "Logement B", montant_ht: 20000, avenant: false },
  { id: 9, chantier_id: "ch9", code: "D-009", libelle: "Litige", montant_ht: 5000, avenant: false },
];
const calc = () => calculerSituationAvancement({ dateSituation: "2026-12-15", operations, chantiers, devis });
const toutes = (s) => [...s.groupes, ...s.litiges.groupes].flatMap((g) => g.lignes);
const ligne = (s, cle) => toutes(s).find((l) => l.cle === cle);

const forcage = (cle, colonne, valeur, motif = "relevé sur place (exemple fictif)") => ({ id: `f-${cle}-${colonne}`, situation_id: "s1", cle_ligne: cle, colonne,
  valeur: ["A", "B"].includes(colonne) ? null : valeur, valeur_texte: ["A", "B"].includes(colonne) ? valeur : null, motif, auteur: "test@exemple.fr", cree_le: "2026-12-10T09:00:00Z" });
const manuelle = (id, extra = {}) => ({ id, situation_id: "s1", operation_id: null, groupe_libelle: null, litige: false, ordre: 0,
  col_a_devis: "#99", col_b_nom_chantier: `MANUELLE ${id}`, col_c_montant_ht: 8000, col_d_avancement_precedent: 0.5, col_e_avancement: 0.6,
  col_o_pct_facture: 0.55, auteur: "test@exemple.fr", ...extra });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/situationAvancementSaisies.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(\s*\)|Math\.random/.test(s), "aucune horloge, aucun hasard");
  assert.ok(!/\bfetch\s*\(/.test(s), "aucun réseau");
  assert.match(lire("src/Renovation/situationAvancementSaisies.js"), /export \* from "\.\/situationAvancementSaisies\.mjs"/);
});

// ─── 2. Saisies ─────────────────────────────────────────────────────────────
await test("2. saisies de l'écran : %, €, h ; vide ; texte ; erreur", () => {
  assert.equal(lireSaisie("E", "74").valeur, 0.74);
  assert.equal(lireSaisie("E", "74,5 %").valeur, 0.745);
  assert.equal(lireSaisie("C", "12 500,50 €").valeur, 12500.5);
  assert.equal(lireSaisie("K", "12,5 h").valeur, 12.5);
  assert.equal(lireSaisie("P", "−3").valeur, -0.03);
  assert.equal(lireSaisie("E", "").vide, true);
  assert.equal(lireSaisie("A", " #12 ").valeur_texte, "#12");
  assert.equal(lireSaisie("E", "abc").ok, false);
  assert.equal(valeurPourSaisie("E", 0.745), "74,5");
  assert.equal(valeurPourSaisie("C", 12500.5), "12500,5");
});

// ─── 3. Valeurs forcées ─────────────────────────────────────────────────────
await test("3a. forcer : motif obligatoire, G / J refusées, valeur obligatoire", () => {
  const base = { situationId: "s1", cleLigne: "devis:1", colonne: "E", saisie: "80", motif: "relevé", auteur: "a@b.fr" };
  assert.equal(preparerForcage(base).ok, true);
  assert.deepEqual(preparerForcage(base).ligne, { situation_id: "s1", cle_ligne: "devis:1", colonne: "E", valeur: 0.8, valeur_texte: null, motif: "relevé", auteur: "a@b.fr" });
  assert.match(preparerForcage({ ...base, motif: "  " }).erreur, /motif est obligatoire/);
  assert.match(preparerForcage({ ...base, colonne: "G" }).erreur, /sous-totaux/);
  assert.match(preparerForcage({ ...base, saisie: "" }).erreur, /saisissez une valeur/);
  assert.ok(!COLONNES_FORCABLES.includes("J") && COLONNES_FORCABLES.includes("A") && COLONNES_FORCABLES.includes("R"));
});

await test("3b. E forcé : la case garde la valeur, F, H, P, Q suivent ; sous-totaux et TOTAL aussi", () => {
  const brut = calc();
  assert.equal(ligne(brut, "devis:1").cellules.E.etat, ETAT_VALEUR.INCONNUE, "pas de phasage : E inconnu au calcul");
  const s = completerSituation(brut, { forcages: [forcage("devis:1", "E", 0.8), forcage("devis:1", "O", 0.5), forcage("devis:1", "D", 0.6)] });
  const l = ligne(s, "devis:1");
  assert.equal(l.cellules.E.valeur, 0.8);
  assert.match(l.cellules.E.source, /Valeur forcée à la main/);
  assert.match(l.cellules.E.source, /relevé sur place/);
  assert.match(l.cellules.E.source, /Valeur calculée par l'application : pas de phasage/);
  proche(l.cellules.F.valeur, 8000, "F = C × E");
  proche(l.cellules.H.valeur, 0.2, "H = E − D");
  proche(l.cellules.I.valeur, 2000, "I = C × H");
  proche(l.cellules.P.valeur, 0.3, "P = E − O");
  proche(l.cellules.Q.valeur, 3000, "Q = C × P");
  assert.deepEqual(l.forcees.map((f) => f.colonne).sort(), ["D", "E", "O"]);
  assert.equal(l.forcees.find((f) => f.colonne === "E").valeurCalculee.motif, "pas de phasage");
  const g = s.groupes.find((x) => x.id === "operation:op1");
  proche(g.sousTotal.cellules.F.valeur, 8000, "sous-total F (partiel : B inconnue)");
  assert.equal(g.sousTotal.cellules.F.etat, ETAT_VALEUR.PARTIELLE);
  proche(s.totalAProvisionner.valeur, 3000, "total à provisionner");
  assert.equal(s.nbValeursForcees, 3);
  // Sans forçage : le tableau calculé est inchangé.
  const sans = completerSituation(brut, {});
  assert.deepEqual(ligne(sans, "devis:1").cellules, ligne(brut, "devis:1").cellules);
  assert.deepEqual(sans.total, brut.total);
});

await test("3c. une colonne calculée forcée (Q) n'est pas recalculée ; C forcé : O reste sur le devis", () => {
  const s = completerSituation(calc(), { forcages: [forcage("devis:2", "Q", 1234), forcage("devis:2", "C", 25000)] });
  const l = ligne(s, "devis:2");
  assert.equal(l.cellules.Q.valeur, 1234);
  assert.equal(l.cellules.C.valeur, 25000);
  assert.match(l.cellules.C.source, /restent rapportés au montant du devis/);
});

await test("3d. valeur forcée sur une ligne absente : signalée, appliquée nulle part", () => {
  const s = completerSituation(calc(), { forcages: [forcage("devis:404", "E", 0.5)] });
  assert.ok(s.alertes.some((a) => a.code === "forcage_sans_ligne" && a.cle === "devis:404"));
  const r = controlerSituation({ situation: s, etatsParChantier: {} });
  assert.ok(r.alertes.some((a) => a.type === TYPE_CONTROLE.VALEUR_FORCEE && a.niveau === NIVEAU_ALERTE.A_VERIFIER));
});

// ─── 4. Lignes manuelles ────────────────────────────────────────────────────
await test("4a. ligne manuelle : clé, badge, non saisi ≠ 0, colonnes calculées", () => {
  const l = ligneDepuisSaisieManuelle(manuelle("m1"));
  assert.equal(l.cle, "manuelle:m1"); assert.equal(cleLigneManuelle("m1"), "manuelle:m1");
  assert.equal(l.saisieManuelle, true);
  assert.equal(l.cellules.C.code, CODE_SAISIE_MANUELLE);
  proche(l.cellules.F.valeur, 4800, "F = C × E");
  assert.equal(l.cellules.F.code, null, "F calculée, pas saisie");
  proche(l.cellules.Q.valeur, 400, "Q = C × (E − O)");
  assert.equal(l.cellules.K.etat, ETAT_VALEUR.INCONNUE); assert.equal(l.cellules.K.code, CODE_NON_SAISI); assert.equal(l.cellules.K.valeur, null);
  assert.equal(l.cellules.N.etat, ETAT_VALEUR.INCONNUE, "N incalculable sans K");
  assert.equal(l.cellules.G.etat, ETAT_VALEUR.NON_APPLICABLE);
  const saisieF = ligneDepuisSaisieManuelle(manuelle("m2", { col_f_total_ht_avancement: 5000 }));
  assert.equal(saisieF.cellules.F.valeur, 5000); assert.equal(saisieF.cellules.F.code, CODE_SAISIE_MANUELLE);
});

await test("4b. placement : bloc de l'opération, groupe libre, litiges ; TOTAL et provision", () => {
  const s = completerSituation(calc(), { operations, lignesManuelles: [
    manuelle("m1", { operation_id: "op1" }), manuelle("m2", { groupe_libelle: "ANCIENS" }), manuelle("m3", { litige: true, col_b_nom_chantier: "CHARRIER FICTIF" }), manuelle("m4"),
  ] });
  assert.ok(s.groupes.find((g) => g.id === "operation:op1").lignes.some((l) => l.cle === "manuelle:m1"));
  assert.equal(s.groupes.find((g) => g.id === "groupe:ANCIENS").nom, "ANCIENS");
  assert.ok(s.groupes.find((g) => g.id === "groupe:Lignes saisies à la main").lignes.some((l) => l.cle === "manuelle:m4"));
  assert.ok(s.litiges.groupes.flatMap((g) => g.lignes).some((l) => l.cle === "manuelle:m3"), "litige : bloc litiges");
  assert.ok(!s.groupes.flatMap((g) => g.lignes).some((l) => l.cle === "manuelle:m3"));
  proche(s.totalAProvisionner.valeur, 1200, "3 lignes manuelles en cours × 400 € (les lignes calculées sont inconnues)");
  assert.equal(s.nbLignesManuelles, 4);
});

await test("4c. formulaire ↔ champs ; B obligatoire ; nombre invalide refusé", () => {
  const p = champsLigneManuelle({ B: "DOUAULT FICTIF", C: "15 000", E: "40", litige: true });
  assert.equal(p.ok, true);
  assert.equal(p.champs.col_c_montant_ht, 15000); assert.equal(p.champs.col_e_avancement, 0.4); assert.equal(p.champs.litige, true);
  assert.equal(p.champs.col_d_avancement_precedent, null, "vide = inconnu");
  assert.equal(formulaireLigneManuelle(p.champs).E, "40");
  assert.match(champsLigneManuelle({ C: "1" }).erreurs.join(), /obligatoire/);
  assert.equal(champsLigneManuelle({ B: "X", C: "douze" }).ok, false);
});

// ─── 5. Litiges ─────────────────────────────────────────────────────────────
const litiges = [
  { id: "l1", chantier_id: "ch2", du: "2026-10-01", au: null, motif: "protocole en cours (fictif)" },
  { id: "l2", chantier_id: "ch1", du: "2026-09-01", au: "2026-11-20", motif: "réglé (fictif)" },
];
await test("5a. litige à la date : début inclus, levée exclue", () => {
  assert.equal(litigeALaDate(litiges, "ch2", "2026-09-30"), null);
  assert.equal(litigeALaDate(litiges, "ch2", "2026-10-01").id, "l1");
  assert.equal(litigeALaDate(litiges, "ch1", "2026-11-15").id, "l2");
  assert.equal(litigeALaDate(litiges, "ch1", "2026-11-20"), null, "levé le 20/11 : plus en litige au 20/11");
  assert.match(preparerLitige({ chantierId: "ch2", du: "2026-12-01", motif: "x", auteur: "a", litiges }).erreur, /déjà en litige/);
  assert.match(preparerLitige({ chantierId: "ch3", du: "2026-12-01", motif: " ", auteur: "a", litiges }).erreur, /motif/);
  assert.equal(preparerLitige({ chantierId: "ch1", du: "2026-12-01", motif: "nouveau", auteur: "a", litiges }).ok, true);
  assert.match(preparerLevee(litiges[0], "2026-09-01").erreur, /précéder/);
  assert.deepEqual(preparerLevee(litiges[0], "2026-12-10").champs, { au: "2026-12-10" });
  assert.match(preparerLevee(litiges[1], "2026-12-10").erreur, /déjà levé/);
});

// ─── 6. Chantiers finis ─────────────────────────────────────────────────────
const journalStatut = [
  { chantier_id: "f1", evenement: "changement_statut", ancien_statut: "en_cours", nouveau_statut: "termine", le: "2026-12-05T23:30:00Z" },
  { chantier_id: "f2", evenement: "changement_statut", ancien_statut: "en_cours", nouveau_statut: "termine", le: "2026-10-10T10:00:00Z" },
  { chantier_id: "f3", evenement: "statut_complete", ancien_statut: null, nouveau_statut: "termine", le: "2026-11-25T11:51:33Z" },
];
await test("6a. date de fin = passage en « terminé » (date de Paris) ; la reprise n'en est pas un", () => {
  assert.equal(dateFinChantier(journalStatut, "f1").date, "2026-12-06", "23 h 30 UTC = 6 décembre à Paris");
  assert.equal(dateFinChantier(journalStatut, "f3").date, null);
  assert.match(dateFinChantier(journalStatut, "f3").motif, /reprise du 25\/11\/2026, sans date réelle de passage/);
  assert.match(dateFinChantier(journalStatut, "f4").motif, /aucun passage/);
  const e = entreeJournalChangementStatut({ id: "f9" }, { ancienStatut: "en_cours", nouveauStatut: "termine", auteur: "x" });
  assert.equal(e.evenement, "changement_statut");
  assert.equal(dateFinChantier([{ ...e, le: "2026-12-01T08:00:00Z" }], "f9").date, "2026-12-01", "le journal écrit par la fiche chantier donne la date de fin");
  assert.equal(entreeJournalChangementStatut({ id: "f9" }, { ancienStatut: "termine", nouveauStatut: "termine" }), null);
});

await test("6b. préparation : terminé dans la période = encore dans la situation et dans la liste ; avant = liste ; inconnu = liste, dit", () => {
  const ch = [
    { id: "a1", nom: "ACTIF", statut: "en_cours", operation_id: "op1" },
    { id: "f1", nom: "FINI PÉRIODE", statut: "termine", operation_id: "op1" },
    { id: "f2", nom: "FINI AVANT", statut: "termine", operation_id: null },
    { id: "f3", nom: "FINI DATE INCONNUE", statut: "termine", operation_id: null },
    { id: "lt", nom: "EN LITIGE", statut: "en_cours", operation_id: null },
  ];
  const dv = [
    { progbat_quote_id: 31, code: "D-31", objet: "Fini période", montant_ht: 1000, statut: 1, progbat_yard_id: "y1" },
    { progbat_quote_id: 32, code: "D-32", objet: "Fini avant", montant_ht: 2000, statut: 1, progbat_yard_id: "y2" },
  ];
  const fact = [{ chantier_id: "f1", progbat_quote_id: 31 }, { chantier_id: "f2", progbat_quote_id: 32 }];
  const p = preparerSituation({ devis: dv, chantiers: ch, operations, factures: fact, dateSituation: "2026-12-15", debutPeriode: "2026-11-30",
    litiges: [{ id: "x", chantier_id: "lt", du: "2026-12-01", au: null, motif: "tribunal (fictif)" }], journalStatut });
  const ids = p.chantiers.map((c) => c.id);
  assert.ok(ids.includes("a1") && ids.includes("f1") && ids.includes("lt"));
  assert.ok(!ids.includes("f2") && !ids.includes("f3"));
  assert.equal(p.chantiers.find((c) => c.id === "f1").termineLe, "2026-12-06");
  assert.equal(p.chantiers.find((c) => c.id === "lt").litige, true);
  assert.match(p.chantiers.find((c) => c.id === "lt").noteLitige, /En litige depuis le 01\/12\/2026 : tribunal/);
  const finis = p.chantiersFinis;
  assert.deepEqual([...new Set(finis.map((l) => l.chantierId))], ["f1", "f2", "f3"], "dates connues d'abord (plus récente d'abord), inconnues ensuite");
  assert.equal(finis.find((l) => l.chantierId === "f2").cellules.C.valeur, 2000);
  assert.equal(finis.find((l) => l.chantierId === "f2").dateFin, "2026-10-10");
  assert.equal(finis.find((l) => l.chantierId === "f3").dateFin, null);
  assert.match(finis.find((l) => l.chantierId === "f3").cellules.B.motif, /date de fin inconnue/);
  assert.match(finis.find((l) => l.chantierId === "f1").cellules.B.motif, /terminé dans la période/);
  assert.equal(finis.find((l) => l.chantierId === "f3").cellules.A.motif, "devis inconnu");
  // Situation du 30/11 : f1 (fini le 06/12) était encore en cours, absent de la liste.
  const p30 = preparerSituation({ devis: dv, chantiers: ch, operations, factures: fact, dateSituation: "2026-11-30", debutPeriode: "2026-11-15", journalStatut });
  assert.ok(p30.chantiers.some((c) => c.id === "f1") && !p30.chantiers.find((c) => c.id === "f1").termineLe);
  assert.ok(!p30.chantiersFinis.some((l) => l.chantierId === "f1"));
  // Bout en bout : litige dans le bloc litiges, note sous la ligne, B dit « terminé le ».
  const s = calculerSituationAvancement({ dateSituation: "2026-12-15", operations: p.operations, chantiers: p.chantiers, devis: p.devis });
  const lt = s.litiges.groupes.flatMap((g) => g.lignes).find((l) => l.chantierId === "lt");
  assert.match(lt.noteLitige, /tribunal/);
  assert.match(s.groupes.flatMap((g) => g.lignes).find((l) => l.chantierId === "f1").cellules.B.source, /terminé » le 06\/12\/2026/);
});

// ─── 7. Figer puis relire ───────────────────────────────────────────────────
function enBase(figee) {
  const lignes = figee.lignes.map((l, i) => ({ ...l, id: `L${i}` }));
  const idDe = new Map(lignes.map((l) => [l.cle, l.id]));
  const valeurs = figee.valeurs.map((v, i) => { const { ligne: cle, ...r } = v; return { ...r, id: `V${i}`, ligne_id: idDe.get(cle) }; });
  return { lignes: lignes.map(({ cle, ...l }) => l), valeurs };
}
const complete = () => completerSituation(calc(), {
  operations,
  forcages: [forcage("devis:1", "E", 0.8), forcage("devis:9", "E", 0.3), forcage("manuelle:m1", "K", 12), forcage("devis:2", "A", "#42")],
  lignesManuelles: [manuelle("m1", { operation_id: "op1" }), manuelle("m3", { litige: true })],
  chantiersFinis: lignesChantiersFinis([{ chantierId: "f2", nom: "FINI AVANT", dateFin: "2026-10-10", devis: [{ id: 32, code: "D-32", montant_ht: 2000 }] },
    { chantierId: "f3", nom: "FINI DATE INCONNUE", dateFin: null, motifDateFin: "date de fin inconnue : test", devis: [] }]),
});
await test("7. figer → relire → figer : identique ; forcée + motif, manuelle, litige, finis avec date de fin", () => {
  const s = complete();
  const f = figerSituation(s);
  const fe = f.valeurs.find((v) => v.ligne === "en_cours|devis:1" && v.colonne === "E");
  assert.equal(fe.forcee, true); assert.equal(fe.forcage_motif, "relevé sur place (exemple fictif)"); assert.equal(fe.valeur, 0.8);
  assert.equal(f.lignes.find((l) => l.cle === "en_cours|manuelle:m1").nature, "manuelle");
  assert.equal(f.lignes.find((l) => l.cle === "litiges|manuelle:m3").bloc, BLOC.LITIGES);
  const fini = f.lignes.find((l) => l.cle === "finis|devis:32");
  assert.equal(fini.bloc, BLOC.FINIS); assert.equal(fini.date_fin, "2026-10-10");
  assert.equal(f.lignes.find((l) => l.cle === "finis|chantier:f3").date_fin, null);
  const base = enBase(f);
  const version = { id: "v1", date_situation: "2026-12-15", version: 1, statut: "validee", ...f.total };
  const relue = reconstruireSituation({ version, ...base });
  assert.ok(comparerFigees(f, figerSituation(relue)).identiques, comparerFigees(f, figerSituation(relue)).differences.join(" ; "));
  assert.ok(comparerFigees(f, figeeDepuisBase({ version, ...base })).identiques);
  assert.deepEqual(ligne(relue, "devis:1").forcees, [{ colonne: "E", motif: "relevé sur place (exemple fictif)" }]);
  assert.equal(ligne(relue, "manuelle:m1").saisieManuelle, true);
  assert.match(ligne(relue, "devis:9").noteLitige, /protocole en cours/, "note du litige relue");
  assert.equal(relue.chantiersFinis.lignes.length, 2);
  assert.equal(relue.chantiersFinis.lignes[0].dateFin, "2026-10-10");
  assert.match(relue.chantiersFinis.lignes[1].cellules.B.motif, /test/);
  // Situation validée avant la tâche 3c (aucune ligne « finis ») : dit, jamais « aucun chantier fini ».
  const ancienne = reconstruireSituation({ version, lignes: base.lignes.filter((l) => l.bloc !== BLOC.FINIS), valeurs: base.valeurs });
  assert.equal(ancienne.chantiersFinis.motif, MOTIF_FINIS_AUCUN_ENREGISTRE);
});

// ─── 8. Contrôles ───────────────────────────────────────────────────────────
await test("8. contrôles : ni fausse alerte (case forcée, ligne manuelle), information « valeur forcée »", () => {
  const brut = controlerSituation({ situation: calc(), etatsParChantier: {} });
  const avant = brut.alertes.filter((a) => a.type === TYPE_CONTROLE.AVANCEMENT_INCONNU).map((a) => a.cle);
  assert.ok(avant.includes("devis:1"), "sans forçage : avancement inconnu");
  const r = controlerSituation({ situation: complete(), etatsParChantier: {} });
  const apres = r.alertes.filter((a) => a.type === TYPE_CONTROLE.AVANCEMENT_INCONNU).map((a) => a.cle);
  assert.ok(!apres.includes("devis:1"), "E forcé : plus d'avancement inconnu");
  assert.ok(!r.alertes.some((a) => String(a.cle).startsWith("manuelle:") && [TYPE_CONTROLE.AVANCEMENT_INCONNU, TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU, TYPE_CONTROLE.DERIVE_HEURES, TYPE_CONTROLE.ECART_DEVIS_PHASAGE, TYPE_CONTROLE.HEURES_SANS_AVANCEMENT].includes(a.type)),
    "ligne manuelle : aucun contrôle « chantier »");
  assert.ok(!r.alertes.some((a) => a.chantierId == null && a.type === TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU && a.cle), "pas de chantier « null » sans devis");
  const infos = r.alertes.filter((a) => a.type === TYPE_CONTROLE.VALEUR_FORCEE);
  assert.ok(infos.length >= 3 && infos.every((a) => a.niveau === NIVEAU_ALERTE.INFORMATION));
  assert.ok(infos.some((a) => /valeur forcée en E \(80 % au lieu de pas de phasage calculé\)/.test(a.message)), infos.map((a) => a.message).join("\n"));
  assert.equal(r.controles.find((c) => c.type === TYPE_CONTROLE.VALEUR_FORCEE).nbAlertes, infos.length);
  // Dérive calculée sur l'avancement forcé (heures de l'application).
  const etats = { ch1: { fin: { avancement: { etat: "connue", valeur: 0.1 }, heuresReelles: { etat: "connue", valeur: 50 }, heuresPrevues: { etat: "connue", valeur: 100 }, vendu: { etat: "inconnue" } },
    debut: { avancement: { etat: "connue", valeur: 0.1 }, heuresReelles: { etat: "connue", valeur: 10 } } } };
  const sansF = controlerSituation({ situation: calc(), etatsParChantier: etats });
  assert.ok(sansF.alertes.some((a) => a.type === TYPE_CONTROLE.DERIVE_HEURES && a.cle === "devis:1"), "50 h pour 10 % : dérive");
  assert.ok(sansF.alertes.some((a) => a.type === TYPE_CONTROLE.HEURES_SANS_AVANCEMENT && a.cle === "devis:1"));
  const avecF = controlerSituation({ situation: complete(), etatsParChantier: etats });
  assert.ok(!avecF.alertes.some((a) => a.type === TYPE_CONTROLE.DERIVE_HEURES && a.cle === "devis:1"), "50 h pour 80 % forcé : pas de dérive");
  assert.ok(!avecF.alertes.some((a) => a.type === TYPE_CONTROLE.HEURES_SANS_AVANCEMENT && a.cle === "devis:1"), "E forcé : journal plus la référence");
});

// ─── 9. Version corrigée ────────────────────────────────────────────────────
await test("9. version corrigée : saisies recopiées, clés des lignes manuelles suivies ; reprise de la précédente", () => {
  let k = 0;
  const c = saisiesPourVersionCorrigee({ forcages: [forcage("manuelle:m1", "E", 0.7), forcage("devis:1", "E", 0.8)], lignesManuelles: [manuelle("m1")],
    nouvelleSituationId: "s2", auteur: "a@b.fr", nouvelId: () => `n${++k}` });
  assert.equal(c.lignesManuelles[0].id, "n1"); assert.equal(c.lignesManuelles[0].situation_id, "s2");
  assert.deepEqual(c.forcages.map((f) => f.cle_ligne), ["manuelle:n1", "devis:1"]);
  assert.ok(c.forcages.every((f) => f.situation_id === "s2" && f.motif));
  const f = figerSituation(complete()); const base = enBase(f);
  const r = lignesManuellesAReprendre(base.lignes, base.valeurs);
  assert.equal(r.length, 2);
  assert.equal(r[0].col_d_avancement_precedent, 0.6, "D = avancement E de la précédente");
  assert.equal(r[0].col_e_avancement, undefined, "E à saisir, jamais recopié");
  assert.equal(r.find((x) => x.litige).col_b_nom_chantier, "MANUELLE m3");
});

// ─── 10. Export ─────────────────────────────────────────────────────────────
await test("10. export : valeur forcée + Remarque, saisie manuelle (valeur, pas formule), CHANTIERS FINIS", async () => {
  const s = complete();
  const { chantiersFinis, motifChantiersFinis } = chantiersFinisPourExport(s);
  assert.equal(chantiersFinis.length, 2); assert.equal(motifChantiersFinis, null);
  const { buffer } = await exporterSituationExcel({ situation: s, chantiersFinis, motifChantiersFinis, provisoire: true });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find((w) => /^AVANCEMENT CHANTIER/.test(w.name));
  const rangee = (texte) => { let r = null; ws.eachRow((row, i) => { if (String(row.getCell("B").value) === texte) r = i; }); return r; };
  const r1 = rangee("LOGEMENT A");
  assert.equal(ws.getCell(`E${r1}`).value, 0.8, "valeur forcée dans la case");
  assert.match(String(ws.getCell(`S${r1}`).value), /valeur forcée \(E\) : relevé sur place/);
  assert.ok(ws.getCell(`F${r1}`).value?.formula, "F reste une formule (suit E)");
  const rm = rangee("MANUELLE m1");
  assert.match(String(ws.getCell(`S${rm}`).value), /saisie manuelle/);
  assert.equal(ws.getCell(`C${rm}`).value, 8000);
  const s2 = completerSituation(calc(), { lignesManuelles: [manuelle("m7", { col_f_total_ht_avancement: 5000 })] });
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load((await exporterSituationExcel({ situation: s2, chantiersFinis: [], provisoire: true })).buffer);
  const ws2 = wb2.worksheets.find((w) => /^AVANCEMENT CHANTIER/.test(w.name));
  let r7 = null; ws2.eachRow((row, i) => { if (String(row.getCell("B").value) === "MANUELLE m7") r7 = i; });
  assert.equal(ws2.getCell(`F${r7}`).value, 5000, "F saisi : la valeur, pas C × E");
  const fin = wb.getWorksheet(NOM_FEUILLE_FINIS);
  let dateLue = null; let inconnue = null;
  fin.eachRow((row) => { if (row.getCell("B").value === "FINI AVANT") dateLue = row.getCell("D").value; if (row.getCell("B").value === "FINI DATE INCONNUE") inconnue = row.getCell("D").value; });
  assert.ok(dateLue instanceof Date && dateLue.toISOString().startsWith("2026-10-10"));
  assert.equal(inconnue, "date de fin inconnue");
  assert.match(chantiersFinisPourExport({ chantiersFinis: null }).motifChantiersFinis, /non construite/);
});

// ─── 11. Écritures, écran, workflow, journal ────────────────────────────────
await test("11a. écritures : brouillon relu avant chaque écriture, aucune fonction serveur, auteur connecté", () => {
  const e = sansCommentaires(lire("src/Renovation/situationAvancementSaisiesEcriture.js"));
  assert.ok(!/\.rpc\(/.test(e), "aucune fonction serveur");
  assert.match(e, /statut !== STATUT_SITUATION\.BROUILLON\) throw/);
  ["forcerCase", "retirerForcage", "ajouterLigneManuelle", "modifierLigneManuelle", "supprimerLigneManuelle"].forEach((f) => {
    const corps = e.slice(e.indexOf(`export async function ${f}`), e.indexOf("\nexport", e.indexOf(`export async function ${f}`) + 10));
    assert.match(corps, /brouillonRelu\(|assurerBrouillon\(/, `${f} : brouillon vérifié`);
  });
  assert.match(e, /supabase\.auth\.getUser\(\)/);
  assert.ok(!/situations_avancement_(lignes|valeurs)"\)/.test(e), "les cases figées ne sont jamais touchées");
});

await test("11b. écran : tableau complété, case forcée violette, badge, litiges, chantiers finis", () => {
  const t = sansCommentaires(lire("src/Renovation/TableauAvancementSituation.jsx"));
  assert.match(t, /completerSituation\(calculee/);
  assert.match(t, /situationPrecedente, basesRecalees: bases\.basesRecalees, baseRequise: bases\.baseRequise/);
  assert.match(t, /chantiersFinisPourExport\(situation\)/);
  assert.match(t, /texte="forcée"/); assert.match(t, /"saisie manuelle"/);
  assert.match(t, /<ListeChantiersFinis/); assert.match(t, /<PanneauLitiges/); assert.match(t, /<PanneauLignesManuelles/); assert.match(t, /<ModaleForcage/);
  assert.match(t, /\{!figee && \(\s*<PanneauLignesManuelles/, "lignes manuelles : brouillon seulement");
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(t), "aucune écriture directe dans l'écran");
  const sj = lire("src/Renovation/SaisiesSituation.jsx");
  assert.match(sj, /Motif \(obligatoire\)/); assert.match(sj, /Retirer le forçage/); assert.match(sj, /Lever le litige/); assert.match(sj, /date de fin inconnue/);
  const lecture = sansCommentaires(lire("src/Renovation/situationAvancementLecture.js"));
  assert.match(lecture, /"chantiers_litiges"/); assert.match(lecture, /"chantiers_statut_journal"/);
  const fiche = lire("src/Renovation/PageChantiers.jsx");
  assert.match(fiche, /entreeJournalChangementStatut\(selectedChantier/, "changement de statut inscrit au journal des statuts");
});

await test("11c. workflow GitHub + journal des MAJ", () => {
  const wf = ".github/workflows/verify-saisies-situation.yml";
  assert.ok(existsSync(join(racine, wf)));
  assert.match(lire(wf), /node scripts\/verif-saisies-situation\.mjs/);
  assert.match(lire(wf), /npm ci/);
  assert.match(lire("src/Renovation/journalMaj.js"), /valeur forcée/i);
  assert.ok(CLES_COLONNES.length === 18);
});

console.log(`\n${n} vérifications OK (exemple issu des tests, données fictives).`);
