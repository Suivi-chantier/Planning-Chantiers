#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 5 : onglet « Biens » de la fiche client (biens proposés, visités, avis du
// client, raison du refus).
//
//   node scripts/verif-fiche-client-biens.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. module pur, écran sans calcul ; une SEULE écriture des propositions, partagée par la fiche client et l'onglet
//      « Recherche & biens » de la mission ; aucune suppression ;
//   2. statuts des propositions : mêmes statuts que la recherche de la mission (anciennes valeurs lues pareil),
//      groupes dans l'ordre, compteurs, filtre ;
//   3. avis du client : colonne avis_client, vide refusé (rien n'est effacé), « non renseigné » sinon ;
//   4. « Visité » coche le jalon « Visites » par la SOURCE UNIQUE (sourcesPhases → phasesCrm) : première date de
//      visite ; un bien visité puis retenu reste visité ; un ancien « visité » sans date garde la date de proposition ;
//   5. statut : visite jamais dans le futur, refus d'un bien montré au client = raison obligatoire, un seul « retenu » ;
//   6. rien n'est supprimé : aucune valeur vidée, quitter « Visité » garde la date, refus sans raison = motif intact ;
//   7. « non renseigné » / « lecture impossible » : jamais 0 €, jamais une liste vide pour une lecture ratée ;
//   8. mission indiquée, réponse du client dans son espace rattachée au bien ;
//   9. migration additive, onglet Biens après Dossier, journal des mises à jour, une étape d'un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as B from "../src/Invest/crm/ficheBiensVue.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import { jalonsDuDossier } from "../src/Invest/crm/phasesCrm.mjs";
import { ONGLETS_CLIENT, cibleOnglet } from "../src/Invest/crm/crmV2Vue.mjs";
import { VALEUR_PROPOSITION } from "../src/Invest/dossiers/offre2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-18";
const bien = (id, extra = {}) => ({ id, adresse: `${id} rue fictive`, ville: "Villefictive", prix_vente: 150000, rendement_brut: 7.5, visite_data: {}, ...extra });
const prop = (id, statut, extra = {}) => ({ id, client_id: "c1", bien_id: `b-${id}`, statut, date_proposition: "2026-10-01", created_at: "2026-10-01T10:00:00Z",
  commentaire: "", montrer_client: false, motif_ecart: null, motif_ecart_precision: null, visite_le: null, avis_client: null, bien: bien(`b-${id}`), ...extra });
const PROPS = [
  prop("p1", "proposé", { commentaire: "Note fictive du conseiller", avis_client: "  Aime le quartier  " }),
  prop("p2", "intéressé"),
  prop("p3", "offre en cours"),
  prop("p4", "refusé", { motif_ecart: "prix_trop_eleve", motif_ecart_precision: "Au-dessus du marché" }),
  prop("p5", "refusé"),
  prop("p6", "visité", { visite_le: "2026-11-05" }),
  prop("p7", "en analyse", { bien: { id: "b-p7", adresse: null, ville: null, prix_vente: null, visite_data: {} }, date_proposition: null, created_at: null }),
  prop("p8", "visite prévue"),
];
const DOSSIERS = [{ id: "d1", client_id: "c1", reference: "INV-FICTIF-1", statut: "actif" }];

test("1. module pur, écran sans calcul, une seule écriture partagée avec la mission, aucune suppression", () => {
  const pur = lire("src/Invest/crm/ficheBiensVue.mjs");
  assert.ok(!/supabase|fetch\(|Date\.now|new Date/.test(pur.replace(/\/\/.*$/gm, "")), "module pur, sans base ni horloge");
  assert.equal(lire("src/Invest/crm/ficheBiensVue.js").trim(), 'export * from "./ficheBiensVue.mjs";', "façade .js");
  const ecran = sansCommentaires(lire("src/Invest/crm/OngletBiensFiche.jsx"));
  const mission = sansCommentaires(lire("src/Invest/dossiers/MissionBiens.jsx"));
  const ecriture = sansCommentaires(lire("src/Invest/dossiers/propositionsEcriture.js"));
  for (const [nom, src] of [["fiche", ecran], ["mission", mission]]) {
    assert.ok(!/from\("invest_propositions"\)\.(update|insert|upsert|delete)/.test(src), `${nom} : aucune écriture directe des propositions`);
    assert.match(src, /import \{[^}]*ecrireProposition[^}]*\} from "\.\.?\/(dossiers\/)?propositionsEcriture";/, `${nom} : écriture partagée`);
  }
  assert.match(mission, /valeursStatutProposition\(/, "mission : même préparation du statut que la fiche");
  assert.match(ecran, /preparerStatutFiche\(/);
  assert.ok(!/\.delete\(/.test(ecran + mission + ecriture), "aucune suppression");
  assert.ok(!/lignesRecherche|resumeBien|rendement_brut|statutBien\(/.test(ecran), "l'écran ne calcule rien");
  assert.ok(!/Supprimer|Retirer le bien/.test(ecran), "pas de suppression d'un bien depuis la fiche");
});

test("2. statuts des propositions : mêmes statuts que la recherche, groupes ordonnés, compteurs, filtre", () => {
  const v = B.biensFiche({ propositions: PROPS, dossiers: DOSSIERS, lectureEnvois: { etat: "pret", envois: [] } });
  assert.equal(v.etat, "pret");
  assert.equal(v.total, 8);
  assert.deepEqual(v.groupes.map((g) => g.statut), ["a_analyser", "propose", "visite_prevue", "visite", "retenu", "refuse"]);
  assert.deepEqual(v.compteurs, { a_analyser: 1, propose: 2, visite_prevue: 1, visite: 1, retenu: 1, refuse: 2 }, "« intéressé » = Proposé, « offre en cours » = Retenu");
  assert.deepEqual(B.filtrerGroupes(v, "refuse").flatMap((g) => g.lignes.map((l) => l.propositionId)).sort(), ["p4", "p5"]);
  assert.equal(B.filtrerGroupes(v, "tous").length, 6);
  const p3 = v.groupes.find((g) => g.statut === "retenu").lignes[0];
  assert.equal(p3.libelleStatut, "Retenu"); assert.equal(p3.statutBrut, "offre en cours", "valeur d'origine conservée et montrée");
});

test("3. avis du client : colonne avis_client, vide refusé, « non renseigné » sinon", () => {
  assert.deepEqual(B.preparerAvisClient("  Trop loin du centre  "), { valeurs: { avis_client: "Trop loin du centre" } });
  assert.ok(B.preparerAvisClient("   ").erreur, "vide refusé : rien n'est effacé");
  assert.ok(B.preparerAvisClient("x".repeat(B.AVIS_CLIENT_MAX + 1)).erreur);
  const v = B.biensFiche({ propositions: PROPS, dossiers: DOSSIERS });
  const tous = v.groupes.flatMap((g) => g.lignes);
  const p1 = tous.find((l) => l.propositionId === "p1");
  assert.equal(p1.textes.avisClient, "Aime le quartier"); assert.equal(p1.renseigne.avisClient, true);
  const p2 = tous.find((l) => l.propositionId === "p2");
  assert.equal(p2.textes.avisClient, "non renseigné"); assert.equal(p2.renseigne.avisClient, false);
});

// Données des phases lues comme la frise : sourcesPhases → phasesCrm. Étape Recherche en cours (aucune autre preuve).
const phasesAvec = (propositions) => {
  const etapes = [{ id: "e1", dossier_id: "d1", operation_id: null, etape: "recherche", statut: "en_cours" }];
  const lu = S.donneesPhasesParDossier({ dossiers: DOSSIERS, etapes, sources: { propositions } }).get("d1");
  return jalonsDuDossier(lu.donnees, lu.lignes).visites;
};
// Application d'une écriture préparée sur la ligne fictive (ce que fait la base).
const appliquer = (p, valeurs) => ({ ...p, ...valeurs });

test("4. « Visité » coche le jalon « Visites » par la source unique, à la date de la première visite", () => {
  const prop = S.SOURCES_PHASES.find((s) => s.cle === "propositions");
  assert.match(prop.colonnes, /\bvisite_le\b/, "le chargement des phases lit la date de visite");
  const base = [prop0("q1", "proposé"), prop0("q2", "proposé")];
  assert.notEqual(phasesAvec(base).etat, "fait", "aucun bien visité : jalon non atteint");
  // Le conseiller passe q2 « Visité » le 12/12 depuis la fiche, puis q1 le 15/12.
  const v = B.biensFiche({ propositions: base, dossiers: DOSSIERS }).groupes.flatMap((g) => g.lignes);
  const r2 = B.preparerStatutFiche({ ligne: v.find((l) => l.propositionId === "q2"), statut: "visite", visiteLe: "2026-12-12", jour: AUJ });
  assert.deepEqual(r2.valeurs, { statut: VALEUR_PROPOSITION.visite, visite_le: "2026-12-12" });
  const r1 = B.preparerStatutFiche({ ligne: v.find((l) => l.propositionId === "q1"), statut: "visite", visiteLe: "2026-12-15", jour: AUJ });
  const apres = [appliquer(base[0], r1.valeurs), appliquer(base[1], r2.valeurs)];
  const j = phasesAvec(apres);
  assert.equal(j.etat, "fait"); assert.equal(j.date, "2026-12-12", "première date de visite");
  assert.equal(j.source, "bien de la recherche « visité »");
  // Le bien visité le 12/12 est ensuite retenu : la date de visite est gardée, le jalon reste atteint.
  const ligneVisitee = B.biensFiche({ propositions: apres }).groupes.flatMap((g) => g.lignes).find((l) => l.propositionId === "q2");
  const retenu = B.preparerStatutFiche({ ligne: ligneVisitee, statut: "retenu", jour: AUJ });
  assert.ok(!("visite_le" in retenu.valeurs), "quitter « Visité » ne vide pas la date");
  const j2 = phasesAvec([appliquer(base[0], { statut: "proposé" }), appliquer(apres[1], retenu.valeurs)]);
  assert.equal(j2.etat, "fait"); assert.equal(j2.date, "2026-12-12");
  // Ancien « visité » sans date de visite : la date de proposition (comportement d'avant conservé).
  assert.equal(phasesAvec([prop0("q3", "visité", { date_proposition: "2026-09-03" })]).date, "2026-09-03");
  // La mission (MissionBiens) écrit la même date par la même préparation : aujourd'hui par défaut.
  assert.deepEqual(B.valeursStatutProposition({ ligne: { visiteLe: null }, statut: "visite", jour: AUJ }).valeurs, { statut: "visité", visite_le: AUJ });
  assert.equal(B.valeursStatutProposition({ ligne: { visiteLe: "2026-11-02" }, statut: "visite", jour: AUJ }).valeurs.visite_le, "2026-11-02", "date déjà notée gardée");
});
function prop0(id, statut, extra = {}) { return prop(id, statut, extra); }

test("5. statut : visite jamais dans le futur, refus d'un bien montré = raison obligatoire, un seul « retenu »", () => {
  const v = B.biensFiche({ propositions: [...PROPS, prop("m1", "proposé", { montrer_client: true })] }).groupes.flatMap((g) => g.lignes);
  const l = (id) => v.find((x) => x.propositionId === id);
  assert.match(B.preparerStatutFiche({ ligne: l("p1"), statut: "visite", visiteLe: "2026-12-25", jour: AUJ }).erreur, /futur/);
  assert.ok(B.preparerStatutFiche({ ligne: l("p1"), statut: "visite", visiteLe: "18/12/2026", jour: AUJ }).erreur, "date invalide");
  assert.ok(B.preparerStatutFiche({ ligne: l("p1"), statut: "inconnu", jour: AUJ }).erreur);
  assert.ok(B.preparerStatutFiche({ ligne: l("p1"), statut: "propose", jour: AUJ }).erreur, "même statut : rien à écrire");
  assert.deepEqual(B.preparerStatutFiche({ ligne: l("m1"), statut: "refuse", jour: AUJ }), { demandeMotif: true }, "bien montré au client : raison demandée");
  const ok = B.preparerStatutFiche({ ligne: l("m1"), statut: "refuse", motif: { motif: "emplacement", precision: "" }, jour: AUJ });
  assert.deepEqual(ok.valeurs, { statut: "refusé", motif_ecart: "emplacement", motif_ecart_precision: null });
  assert.ok(B.preparerStatutFiche({ ligne: l("m1"), statut: "refuse", motif: { motif: "autre", precision: "" }, jour: AUJ }).erreur, "« Autre raison » demande une précision");
  const retenuActuel = l("p3");
  assert.equal(B.preparerStatutFiche({ ligne: l("p1"), statut: "retenu", retenuActuel, jour: AUJ }).retenuPrecedentId, "p3", "l'ancien retenu repasse « à analyser »");
  assert.equal(B.preparerStatutFiche({ ligne: l("p1"), statut: "visite_prevue", retenuActuel, jour: AUJ }).retenuPrecedentId, null);
  // Raison du refus seule : seulement sur un bien refusé.
  assert.ok(B.preparerRaisonRefus(l("p1"), { motif: "emplacement" }).erreur);
  assert.deepEqual(B.preparerRaisonRefus(l("p5"), { motif: "vendu", precision: " Déjà vendu " }).valeurs, { motif_ecart: "vendu", motif_ecart_precision: "Déjà vendu" });
  const ecriture = sansCommentaires(lire("src/Invest/dossiers/propositionsEcriture.js"));
  assert.match(ecriture, /if \(retenuPrecedentId && retenuPrecedentId !== propositionId\)[\s\S]*VALEUR_PROPOSITION\.a_analyser/, "démotion de l'ancien retenu dans l'écriture partagée");
});

test("6. rien n'est supprimé : aucune valeur vidée par une préparation", () => {
  const v = B.biensFiche({ propositions: PROPS }).groupes.flatMap((g) => g.lignes);
  const l = (id) => v.find((x) => x.propositionId === id);
  const toutes = [
    B.preparerStatutFiche({ ligne: l("p6"), statut: "refuse", jour: AUJ }),
    B.preparerStatutFiche({ ligne: l("p4"), statut: "propose", jour: AUJ }),
    B.preparerStatutFiche({ ligne: l("p1"), statut: "retenu", jour: AUJ }),
    B.preparerAvisClient("Avis fictif"),
  ];
  for (const r of toutes) for (const [k, val] of Object.entries(r.valeurs)) assert.ok(val !== null && val !== "", `${k} jamais vidé`);
  assert.deepEqual(Object.keys(toutes[0].valeurs), ["statut"], "refus sans raison : visite_le, avis et motif intacts");
  assert.deepEqual(Object.keys(toutes[1].valeurs), ["statut"], "sortir du refus garde la raison");
});

test("7. « non renseigné » jamais 0 € ; lecture impossible ≠ liste vide", () => {
  const v = B.biensFiche({ propositions: PROPS, dossiers: DOSSIERS }).groupes.flatMap((g) => g.lignes);
  const p7 = v.find((l) => l.propositionId === "p7");
  assert.equal(p7.titre, "Bien sans adresse");
  for (const k of ["prix", "rentabilite", "dateProposition", "dateVisite", "avisClient", "commentaire"]) assert.equal(p7.textes[k], "non renseigné", k);
  assert.equal(p7.textes.raisonRefus, null, "pas de raison du refus pour un bien non refusé");
  const p1 = v.find((l) => l.propositionId === "p1");
  assert.equal(p1.textes.prix, "150 000 €"); assert.equal(p1.textes.rentabilite, "7,5 % brut", "rendement du Stock, lu tel quel");
  assert.equal(p1.textes.commentaire, "Note fictive du conseiller");
  assert.equal(v.find((l) => l.propositionId === "p5").textes.raisonRefus, "non renseigné");
  assert.equal(v.find((l) => l.propositionId === "p4").textes.raisonRefus, "Prix trop élevé — Au-dessus du marché");
  assert.equal(v.find((l) => l.propositionId === "p6").textes.dateVisite, "05/11/2026");
  assert.equal(B.biensFiche({ propositions: [prop("v0", "visité")] }).groupes[0].lignes[0].textes.dateVisite, "date non renseignée");
  assert.equal(B.biensFiche({ propositions: null, dossiers: DOSSIERS }).etat, "illisible", "lecture ratée = illisible");
  assert.equal(B.biensFiche({ propositions: [], dossiers: DOSSIERS }).etat, "vide");
  const ecran = sansCommentaires(lire("src/Invest/crm/OngletBiensFiche.jsx"));
  assert.match(ecran, /vue\.etat === "illisible"[\s\S]*lecture impossible/);
  assert.match(ecran, /rp\.error \? null/, "erreur de lecture conservée (null), jamais []");
});

test("8. mission indiquée ; réponse du client dans son espace rattachée au bien", () => {
  assert.equal(B.missionDesBiens(DOSSIERS), "INV-FICTIF-1");
  assert.equal(B.missionDesBiens([...DOSSIERS, { id: "d2", reference: "INV-FICTIF-2" }]), "commun aux 2 missions du client");
  assert.equal(B.missionDesBiens(null), "lecture impossible");
  assert.equal(B.missionDesBiens([]), "aucune mission");
  const envois = [{ id: "e1", opportunite_id: "o1", envoye_le: "2026-12-01", reponse: "interesse" }, { id: "e2", opportunite_id: "o1", envoye_le: "2026-12-10" }, { id: "e3", opportunite_id: "o2", envoye_le: "2026-12-11" }];
  const opps = [{ id: "o1", bien_id: "b-p1" }, { id: "o2", bien_id: "b-autre" }];
  assert.equal(B.reponsePortailDuBien("b-p1", { lectureEnvois: { etat: "pret", envois }, opportunites: opps }).envoi.id, "e2", "le plus récent envoi du même bien");
  assert.equal(B.reponsePortailDuBien("b-p2", { lectureEnvois: { etat: "pret", envois }, opportunites: opps }).etat, "aucun");
  assert.equal(B.reponsePortailDuBien("b-p1", { lectureEnvois: { etat: "erreur" }, opportunites: opps }).etat, "illisible");
  assert.equal(B.reponsePortailDuBien("b-p1", { lectureEnvois: { etat: "pret", envois }, opportunites: null }).etat, "illisible", "opportunités illisibles ≠ aucune réponse");
  assert.equal(B.reponsePortailDuBien("b-p1", { lectureEnvois: { etat: "indisponible" } }).etat, "indisponible");
});

test("9. migration additive, onglet Biens après Dossier, journal des mises à jour, une étape d'un lot rapides-*", () => {
  const migr = readdirSync(join(racine, "supabase/migrations")).filter((f) => /fiche_client_biens_avis_visite/.test(f));
  assert.equal(migr.length, 1); assert.match(migr[0], /^\d{14}_/); assert.ok(!/retour/.test(migr[0]));
  const sql = lire(`supabase/migrations/${migr[0]}`).replace(/--.*$/gm, "");
  assert.match(sql, /alter table public\.invest_propositions add column if not exists avis_client text;/);
  assert.match(sql, /alter table public\.invest_propositions add column if not exists visite_le date;/);
  assert.ok(!/\b(drop|delete|update|insert|truncate|policy|grant|revoke|security definer)\b/i.test(sql), "purement additive, aucun droit touché");
  assert.deepEqual(ONGLETS_CLIENT.map((o) => o.cle).slice(0, 2), ["dossier", "biens"], "Biens juste après Dossier");
  // Tâche 7 : Suivi et Patrimoine sont retirés comme onglets mais redirigés (Dossier, Profil) : aucun lien perdu.
  assert.ok(["ensemble", "patrimoine_documents"].every((k) => ONGLETS_CLIENT.some((o) => o.cle === cibleOnglet(k).onglet)), "anciens onglets redirigés");
  assert.match(lire("src/Invest/crm/FicheClientV2.jsx"), /onglet === "biens" && \([\s\S]*<OngletBiensFiche /);
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("nouvel onglet « Biens »");
  assert.ok(i > 0 && i < j.indexOf("colonne « Activité »"), "entrée en tête, avant celle de la tâche 4");
  const wf = lire(".github/workflows/verifications.yml");
  const lignes = wf.split("\n");
  const k = lignes.findIndex((l) => l.includes("node scripts/verif-fiche-client-biens.mjs"));
  assert.ok(k > 0, "étape branchée");
  assert.match(lignes.slice(Math.max(0, k - 3), k).join("\n"), /if: \$\{\{ !cancelled\(\) \}\}/);
  const lot = lignes.slice(0, k).reverse().find((l) => /^  [a-z0-9-]+:\s*$/.test(l));
  assert.match(lot, /^  rapides-/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec.`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
