// ─────────────────────────────────────────────────────────────────────────────
// verif-validation-situation — valider une situation d'avancement, la relire
// telle quelle, la corriger ; colonne D sur la dernière version validée
// (tableau d'avancement des situations, tâche 3b ;
// docs/projets/tableau-avancement-situations.md, étape 3).
//
//   1. Module pur validationSituation.mjs (ni Supabase, ni horloge) + façade.
//   2. Figer puis relire redonne exactement le tableau (case par case) ; une
//      case inconnue reste inconnue, avec son motif, sans chiffre.
//   3. Une case impossible à enregistrer est refusée avant toute écriture.
//   4. Versions : courante, remplacée, correction interrompue entre ses deux
//      dernières étapes (l'ancienne reste la version courante), version
//      corrigée (version + 1, corrige_situation_id).
//   5. Colonne D : situation précédente calendaire, sinon dernière validée
//      antérieure (dit à l'écran), sinon inconnue ; le contrôle « avancement
//      en baisse » se met en route.
//   6. Reprise d'une validation interrompue : seul le manquant est écrit ; un
//      élément déjà écrit différent arrête tout.
//   7. Écriture : ordre des étapes (lignes, cases, relecture, ancienne
//      remplacée, validée en dernier), aucune suppression, aucune fonction
//      serveur ; écran : confirmation, mentions, export non PROVISOIRE.
//   8. Workflow et journal des MAJ.
//
// Exemple issu des tests, données fictives : aucun chantier, devis ni montant
// réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  figerSituation, reconstruireSituation, comparerFigees, figeeDepuisBase, versionCourante, versionsDeLaDate, versionParDefaut,
  brouillonDeLaDate, estRemplacee, etatVersion, peutCorriger, nouvelleVersionCorrigee, nouveauBrouillon,
  choisirSituationPrecedente, situationPrecedentePourCalcul, planLignes, planValeurs, messageConflits, champsValidation,
  mentionValidation, cleFigee, STATUT_SITUATION, BLOC, NATURE_LIGNE,
} from "../src/Renovation/validationSituation.mjs";
import { calculerSituationAvancement, ETAT_VALEUR, CODE_MOTIF, CLES_COLONNES, cleLigneDevis } from "../src/Renovation/situationAvancement.mjs";
import { controlerSituation, TYPE_CONTROLE } from "../src/Renovation/controlesSituation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── Données fictives ───────────────────────────────────────────────────────
const tache = (id, h, avancement) => ({ id, nom: id, heures_estimees: h, avancement });
const operations = [{ id: "op1", nom: "OPÉRATION TEST", ordre: 1 }];
const chantiers = [
  { id: "ch1", nom: "LOGEMENT A", operation_id: "op1", ordre: 1 },
  { id: "ch2", nom: "SANS DEVIS", operation_id: "op1", ordre: 2 },
  { id: "ch3", nom: "SANS PHASAGE", operation_id: null, ordre: 3 },
  { id: "ch4", nom: "LITIGE X", operation_id: null, ordre: 4, litige: true },
];
const devis = [
  { id: 1, chantier_id: "ch1", code: "D-001", affaire: "7", libelle: "Logement A", montant_ht: 10000, avenant: false },
  { id: 2, chantier_id: "ch1", code: "D-002", libelle: "Ajout prise", montant_ht: 1000, avenant: true },
  { id: 3, chantier_id: "ch3", code: "D-003", libelle: "Appart", montant_ht: 20000, avenant: false },
  { id: 4, chantier_id: "ch4", code: "D-004", libelle: "Litige", montant_ht: 5000, avenant: false },
];
const financeParChantier = {
  ch1: { phasage: { chantier_id: "ch1", ouvrages: [
    { id: "o1", prix_ht: 6000, heures_devis: 40, heures_devis_origine: 30, taches: [tache("t1", 20, 100), tache("t2", 20, 50)] },
    { id: "o2", prix_ht: 4000, heures_devis: 20, taches: [tache("t3", 20, 0)] },
  ] }, pointages: [{ id: "p1", chantier_id: "ch1", tache_id: "t1", heures: 10, date: "2026-11-05", type_pointage: "tache" }] },
  ch2: { phasage: { chantier_id: "ch2", ouvrages: [{ id: "o4", prix_ht: 2000, heures_devis: 10, taches: [tache("t4", 10, 100)] }] }, pointages: [] },
  ch4: { phasage: { chantier_id: "ch4", ouvrages: [{ id: "o5", prix_ht: 5000, heures_devis: 10, taches: [tache("t5", 10, 100)] }] }, pointages: [] },
};
const j = (tache_id, date, avant, apres) => ({ tache_id, date_realisation: date, avancement_avant: avant, avancement_apres: apres, created_at: `${date}T18:00:00Z` });
const journalParChantier = {
  ch1: [j("t1", "2026-11-10", 0, 60), j("t2", "2026-11-20", 0, 50), j("t1", "2026-12-05", 60, 100)],
  ch2: [j("t4", "2026-11-02", 0, 100)],
  ch4: [j("t5", "2026-11-02", 0, 40)],
};
const facturesProgbat = [
  { source: "progbat", progbat_bill_id: 1, chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "advance", date_facture: "2026-10-01", montant_ttc: 3600, progbat_net_total: 3000, progbat_achievement: 0, progbat_situation_number: 0 },
  { source: "progbat", progbat_bill_id: 2, chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-11-15", montant_ttc: 1200, progbat_net_total: 4000, progbat_achievement: 4000, progbat_situation_number: 1 },
];
const calculer = (date, situationPrecedente = null) => calculerSituationAvancement({
  dateSituation: date, operations, chantiers, devis, financeParChantier, journalParChantier, facturesProgbat, situationPrecedente,
});
const lignesDe = (s) => [...s.groupes, ...s.litiges.groupes].flatMap((g) => g.lignes);

// « Base » fictive en mémoire : ce que la base rendrait après l'écriture.
let id = 0;
const nouvelId = () => `id-${++id}`;
function enregistrer(figee, situationId) {
  const lignes = figee.lignes.map(({ cle, ...l }) => ({ ...l, id: nouvelId(), situation_id: situationId }));
  const idDe = new Map(lignes.map((l) => [cleFigee(l.bloc, l.cle_ligne), l.id]));
  const valeurs = figee.valeurs.map(({ ligne, ...v }) => ({ ...v, id: nouvelId(), ligne_id: idDe.get(ligne) }));
  return { lignes, valeurs };
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/validationSituation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(\s*\)|Math\.random/.test(s), "aucune horloge, aucun hasard");
  assert.ok(!/\bfetch\s*\(/.test(s), "aucun réseau");
  assert.match(lire("src/Renovation/validationSituation.js"), /export \* from "\.\/validationSituation\.mjs"/);
});

// ─── 2. Figer et relire à l'identique ───────────────────────────────────────
const s30 = calculer("2026-11-30");
const f30 = figerSituation(s30);
test("2a. figer : lignes, sous-totaux, TOTAL, bloc litiges, 18 cases par ligne", () => {
  const natures = f30.lignes.map((l) => `${l.bloc}/${l.nature}`);
  assert.ok(natures.includes("en_cours/devis") && natures.includes("en_cours/chantier"), "lignes de devis et chantier sans devis");
  assert.equal(f30.lignes.filter((l) => l.nature === NATURE_LIGNE.SOUS_TOTAL && l.bloc === BLOC.EN_COURS).length, s30.groupes.length);
  assert.ok(f30.lignes.some((l) => l.bloc === BLOC.EN_COURS && l.nature === NATURE_LIGNE.TOTAL));
  assert.ok(f30.lignes.some((l) => l.bloc === BLOC.LITIGES && l.nature === NATURE_LIGNE.DEVIS), "ligne en litige figée");
  assert.ok(f30.lignes.some((l) => l.bloc === BLOC.LITIGES && l.nature === NATURE_LIGNE.TOTAL), "total des litiges figé");
  assert.equal(f30.valeurs.length, f30.lignes.length * CLES_COLONNES.length);
  assert.deepEqual(f30.lignes.map((l) => l.ordre), f30.lignes.map((_, i) => i));
  assert.equal(f30.total.total_a_provisionner_etat, s30.totalAProvisionner.etat);
});

test("2b. une case inconnue est figée inconnue, avec son motif, sans chiffre", () => {
  const sansDevis = f30.valeurs.filter((v) => v.ligne === cleFigee(BLOC.EN_COURS, "chantier:ch2"));
  const C = sansDevis.find((v) => v.colonne === "C");
  assert.equal(C.etat, ETAT_VALEUR.INCONNUE);
  assert.equal(C.valeur, null); assert.equal(C.valeur_texte, null);
  assert.equal(C.motif, "pas de devis lié");
  const D = f30.valeurs.find((v) => v.ligne === cleFigee(BLOC.EN_COURS, cleLigneDevis(1)) && v.colonne === "D");
  assert.equal(D.code, CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE);
  f30.valeurs.forEach((v) => {
    if (v.etat === ETAT_VALEUR.INCONNUE || v.etat === ETAT_VALEUR.NON_APPLICABLE) assert.ok(v.valeur == null && v.valeur_texte == null, `${v.ligne} ${v.colonne}`);
    else assert.ok(v.valeur != null || v.valeur_texte != null, `${v.ligne} ${v.colonne}`);
    if (["A", "B"].includes(v.colonne)) assert.equal(v.valeur, null); else assert.equal(v.valeur_texte, null);
  });
});

const v1 = { id: "v1", date_situation: "2026-11-30", version: 1, statut: "validee", valide_le: "2026-12-01T09:05:00Z", valide_par: "test@exemple.fr",
  ...f30.total, situation_precedente_id: null, corrige_situation_id: null, remplacee_par_id: null };
const base30 = enregistrer(f30, "v1");
test("2c. relue depuis les cases figées : identique case par case, même forme que le calcul", () => {
  const relue = reconstruireSituation({ version: v1, ...base30 });
  const cmp = comparerFigees(f30, figerSituation(relue));
  assert.ok(cmp.identiques, cmp.differences.join("\n"));
  assert.ok(comparerFigees(f30, figeeDepuisBase({ version: v1, ...base30 })).identiques);
  assert.equal(relue.figee, true);
  assert.equal(relue.groupes.length, s30.groupes.length);
  assert.deepEqual(relue.groupes.map((g) => g.lignes.map((l) => l.cle)), s30.groupes.map((g) => g.lignes.map((l) => l.cle)));
  lignesDe(s30).forEach((l) => {
    const r = lignesDe(relue).find((x) => x.cle === l.cle);
    CLES_COLONNES.forEach((c) => {
      ["valeur", "etat", "code", "motif", "source"].forEach((k) => assert.deepEqual(r.cellules[c][k], l.cellules[c][k] ?? null, `${l.cle} ${c} ${k}`));
    });
  });
  assert.deepEqual(relue.totalAProvisionner.valeur, s30.totalAProvisionner.valeur);
  assert.equal(relue.total.nbLignes, s30.total.nbLignes);
  assert.equal(relue.colonnes.length, 18);
});

test("2d. une case modifiée en base est détectée", () => {
  const k = base30.valeurs.findIndex((v) => v.valeur != null);
  const abime = { ...base30, valeurs: base30.valeurs.map((v, i) => (i === k ? { ...v, valeur: v.valeur + 0.01 } : v)) };
  const r1 = comparerFigees(f30, figeeDepuisBase({ version: v1, ...abime }));
  assert.equal(r1.identiques, false); assert.match(r1.differences[0], /valeur/);
  const sansCase = { ...base30, valeurs: base30.valeurs.slice(1) };
  const r = comparerFigees(f30, figeeDepuisBase({ version: v1, ...sansCase }));
  assert.equal(r.identiques, false); assert.match(r.differences[0], /absente/);
});

// ─── 3. Refus avant écriture ────────────────────────────────────────────────
test("3. une case « connue » sans chiffre est refusée (rien n'est écrit)", () => {
  const abime = structuredClone(s30);
  abime.groupes[0].lignes[0].cellules.C = { valeur: null, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: "x" };
  assert.throws(() => figerSituation(abime), /sans chiffre/);
  const nan = structuredClone(s30);
  nan.groupes[0].lignes[0].cellules.F = { valeur: Number.NaN, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: "x" };
  assert.throws(() => figerSituation(nan), /sans chiffre/);
});

// ─── 4. Versions ────────────────────────────────────────────────────────────
test("4. version courante, correction interrompue, version corrigée", () => {
  const ancienne = { ...v1 };
  assert.equal(versionCourante([ancienne], "2026-11-30").id, "v1");
  assert.equal(nouveauBrouillon("2026-12-15", [ancienne], "a@b.fr").version, 1);
  assert.throws(() => nouveauBrouillon("2026-11-30", [ancienne], "a@b.fr"), /existe déjà/);
  // Version corrigée
  const ligne = nouvelleVersionCorrigee(ancienne, [ancienne], "a@b.fr");
  assert.deepEqual(ligne, { date_situation: "2026-11-30", version: 2, statut: "brouillon", corrige_situation_id: "v1", cree_par: "a@b.fr" });
  const v2 = { ...ligne, id: "v2" };
  assert.equal(peutCorriger(ancienne, [ancienne, v2]).possible, false, "une seule correction à la fois");
  assert.equal(brouillonDeLaDate([ancienne, v2], "2026-11-30").id, "v2");
  assert.equal(versionParDefaut([ancienne, v2], "2026-11-30").id, "v2", "la correction en préparation s'affiche d'abord");
  assert.equal(etatVersion(ancienne, [ancienne, v2]).correctionEnPreparation, 2);
  // Interrompue après « ancienne remplacée », avant « nouvelle validée » : l'ancienne reste courante.
  const anc2 = { ...ancienne, remplacee_par_id: "v2" };
  assert.equal(estRemplacee(anc2, [anc2, v2]), false);
  assert.equal(versionCourante([anc2, v2], "2026-11-30").id, "v1");
  // Correction validée
  const v2ok = { ...v2, statut: "validee", valide_le: "2026-12-02T08:00:00Z", valide_par: "a@b.fr" };
  assert.equal(versionCourante([anc2, v2ok], "2026-11-30").id, "v2");
  const e = etatVersion(anc2, [anc2, v2ok]);
  assert.equal(e.remplaceePar, 2); assert.equal(e.courante, false);
  assert.match(e.libelle, /remplacée par la version 2/);
  assert.equal(etatVersion(v2ok, [anc2, v2ok]).corrige, 1);
  assert.equal(peutCorriger(anc2, [anc2, v2ok]).possible, false, "on ne corrige pas une version remplacée");
  assert.equal(peutCorriger(v2ok, [anc2, v2ok]).possible, true);
  assert.equal(nouvelleVersionCorrigee(v2ok, [anc2, v2ok], "a@b.fr").version, 3);
  assert.deepEqual(versionsDeLaDate([v2ok, anc2], "2026-11-30").map((v) => v.version), [1, 2]);
  assert.match(mentionValidation(v1), /^validée le 01\/12\/2026 à 10:05 par test@exemple\.fr$/);
});

// ─── 5. Colonne D ───────────────────────────────────────────────────────────
test("5a. situation précédente : calendaire, sinon la dernière validée antérieure, sinon inconnue", () => {
  const v15 = { id: "a", date_situation: "2026-11-15", version: 1, statut: "validee" };
  const v31 = { id: "b", date_situation: "2026-10-31", version: 1, statut: "validee" };
  const v30b = { id: "c", date_situation: "2026-11-30", version: 1, statut: "brouillon" };
  let p = choisirSituationPrecedente([v15, v31, v30b], "2026-11-30");
  assert.equal(p.version.id, "a"); assert.equal(p.immediate, true); assert.equal(p.dateCalendaire, "2026-11-15");
  p = choisirSituationPrecedente([v15, v31], "2026-12-15");
  assert.equal(p.dateCalendaire, "2026-11-30");
  assert.equal(p.version.id, "a"); assert.equal(p.immediate, false);
  assert.match(p.mention, /situation du 30\/11\/2026 n'est pas validée.*celle du 15\/11\/2026/);
  p = choisirSituationPrecedente([v31], "2026-11-15");
  assert.equal(p.version.id, "b"); assert.equal(p.immediate, true, "le 15 → fin du mois précédent");
  p = choisirSituationPrecedente([v15], "2026-11-15");
  assert.equal(p.version, null, "jamais la date elle-même"); assert.match(p.mention, /Colonne D inconnue/);
  // Version corrigée : c'est la dernière validée qui compte
  const a1 = { ...v15, remplacee_par_id: "a2" }; const a2 = { id: "a2", date_situation: "2026-11-15", version: 2, statut: "validee", corrige_situation_id: "a" };
  assert.equal(choisirSituationPrecedente([a1, a2], "2026-11-30").version.id, "a2");
  // Correction encore en brouillon : l'ancienne reste celle qui compte
  assert.equal(choisirSituationPrecedente([a1, { ...a2, statut: "brouillon" }], "2026-11-30").version.id, "a");
});

test("5b. D = avancement E figé de la précédente ; H = E − D ; contrôle « avancement en baisse » en route", () => {
  const prec = situationPrecedentePourCalcul(v1, base30.lignes, base30.valeurs);
  assert.equal(prec.date, "2026-11-30");
  const e1 = lignesDe(s30).find((l) => l.cle === cleLigneDevis(1)).cellules.E;
  assert.equal(prec.lignes.find((l) => l.cle === cleLigneDevis(1)).avancement, e1.valeur);
  assert.equal(prec.lignes.find((l) => l.cle === cleLigneDevis(3)).avancement, null, "E inconnu : D inconnue, jamais 0");
  assert.ok(!prec.lignes.some((l) => /^sous_total|^total/.test(l.cle)), "pas de sous-totaux");
  const s15 = calculer("2026-12-15", prec);
  const l1 = lignesDe(s15).find((l) => l.cle === cleLigneDevis(1));
  assert.equal(l1.cellules.D.valeur, e1.valeur);
  assert.ok(Math.abs(l1.cellules.H.valeur - (l1.cellules.E.valeur - e1.valeur)) < 1e-12);
  assert.equal(s15.datePrecedente, "2026-11-30");
  // Une précédente plus avancée → alerte de baisse
  const plusHaut = { ...prec, lignes: prec.lignes.map((l) => (l.cle === cleLigneDevis(1) ? { ...l, avancement: 0.99 } : l)) };
  const s15b = calculer("2026-12-15", plusHaut);
  const r = controlerSituation({ situation: s15b, situationPrecedente: plusHaut, etatsParChantier: {} });
  assert.equal(r.controles.find((c) => c.type === TYPE_CONTROLE.AVANCEMENT_EN_BAISSE).statut, "fait");
  assert.ok(r.alertes.some((a) => a.type === TYPE_CONTROLE.AVANCEMENT_EN_BAISSE && a.cle === cleLigneDevis(1)));
});

// ─── 6. Reprise d'une validation interrompue ────────────────────────────────
test("6. reprise : seul le manquant est écrit ; un élément différent arrête tout", () => {
  const tout = planLignes(f30, [], "v9");
  assert.equal(tout.aInserer.length, f30.lignes.length);
  assert.ok(tout.aInserer.every((l) => l.situation_id === "v9" && !("cle" in l)));
  // Interruption après les lignes et la moitié des cases
  const ecrit = enregistrer(f30, "v9");
  const moitie = ecrit.valeurs.slice(0, Math.floor(ecrit.valeurs.length / 2));
  assert.equal(planLignes(f30, ecrit.lignes, "v9").aInserer.length, 0);
  const pv = planValeurs(f30, ecrit.lignes, moitie);
  assert.equal(pv.conflits.length, 0);
  assert.equal(pv.aInserer.length, ecrit.valeurs.length - moitie.length);
  assert.ok(pv.aInserer.every((v) => v.ligne_id && !("ligne" in v)));
  // Les données ont changé depuis : on s'arrête
  const autre = figerSituation(calculer("2026-11-30", { date: "2026-11-15", lignes: [{ cle: cleLigneDevis(1), avancement: 0.1 }] }));
  const pc = planValeurs(autre, ecrit.lignes, ecrit.valeurs);
  assert.ok(pc.conflits.length > 0);
  assert.match(messageConflits(pc.conflits), /Rien n'a été validé/);
  const lignesEnTrop = planLignes(f30, [...ecrit.lignes, { id: "x", bloc: "en_cours", cle_ligne: "devis:999", libelle: "FANTÔME" }], "v9");
  assert.match(lignesEnTrop.conflits.join(), /FANTÔME/);
});

test("6b. champs de validation : auteur obligatoire, total figé, précédente notée", () => {
  assert.throws(() => champsValidation({ figee: f30, auteur: "", maintenant: "2026-12-01T00:00:00Z" }), /utilisateur connecté/);
  const c = champsValidation({ figee: f30, auteur: "a@b.fr", maintenant: "2026-12-01T00:00:00Z", precedenteId: "p" });
  assert.deepEqual(Object.keys(c).sort(), ["modifie_le", "situation_precedente_id", "statut", "total_a_provisionner", "total_a_provisionner_etat", "valide_le", "valide_par"].sort());
  assert.equal(c.statut, STATUT_SITUATION.VALIDEE); assert.equal(c.situation_precedente_id, "p");
  assert.equal(c.total_a_provisionner_etat, f30.total.total_a_provisionner_etat);
});

// ─── 7. Écriture et écran ───────────────────────────────────────────────────
test("7a. écriture : ordre des étapes, aucune suppression, aucune fonction serveur", () => {
  const e = sansCommentaires(lire("src/Renovation/situationAvancementEcriture.js"));
  assert.ok(!/\.(delete|rpc|upsert)\(/.test(e), "ni suppression, ni fonction, ni upsert");
  const i = (motif) => { const k = e.search(motif); assert.ok(k >= 0, String(motif)); return k; };
  const lignes = i(/from\("situations_avancement_lignes"\)\.insert/);
  const valeurs = i(/from\("situations_avancement_valeurs"\)\.insert/);
  const relecture = i(/comparerFigees\(figee, figerSituation\(reconstruireSituation/);
  const remplacee = i(/update\(\{ remplacee_par_id: brouillon\.id/);
  const validee = i(/update\(champs\)/);
  assert.ok(lignes < valeurs && valeurs < relecture && relecture < remplacee && remplacee < validee, "lignes → cases → relecture → ancienne remplacée → validée en dernier");
  assert.match(e, /\.eq\("statut", STATUT_SITUATION\.BROUILLON\)/, "on ne valide qu'un brouillon");
  assert.match(e, /supabase\.auth\.getUser\(\)/, "auteur = utilisateur connecté");
});

test("7b. écran : confirmation, mentions, situation validée affichée figée, export non PROVISOIRE", () => {
  const t = sansCommentaires(lire("src/Renovation/TableauAvancementSituation.jsx"));
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(t), "aucune écriture directe dans l'écran");
  assert.match(t, /Valider la situation/); assert.match(t, /Créer une version corrigée/);
  assert.equal((t.match(/window\.confirm\(/g) || []).length, 2, "confirmation avant valider et avant corriger");
  assert.match(t, /reconstruireSituation\(/); assert.match(t, /mentionValidation\(versionAffichee\)/);
  assert.match(t, /Remplacée par la version/);
  assert.match(t, /telechargerSituationExcel\(affichee, !figee\)/, "export : PROVISOIRE seulement pour un brouillon");
  assert.ok(!/EXPORT_PROVISOIRE/.test(t));
  assert.match(t, /situationPrecedente, basesRecalees: bases\.basesRecalees, baseRequise: bases\.baseRequise/, "colonne D lue dans la version validée précédente");
  assert.match(t, /\{figee && correction\.possible &&/, "correction seulement sur une version validée courante");
  assert.match(t, /\{!figee && \(\s*<button type="button" onClick=\{valider\}/, "validation seulement sur un brouillon");
});

// ─── 8. Workflow et journal ─────────────────────────────────────────────────
test("8. workflow GitHub + journal des MAJ", () => {
  const wf = ".github/workflows/verify-validation-situation.yml";
  assert.ok(existsSync(join(racine, wf)));
  assert.match(lire(wf), /node scripts\/verif-validation-situation\.mjs/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Valider la situation/);
});

console.log(`\n${n} vérifications OK (exemple issu des tests, données fictives).`);
