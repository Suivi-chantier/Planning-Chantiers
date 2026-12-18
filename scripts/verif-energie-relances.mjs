#!/usr/bin/env node
// Pôle Énergie, tâche 4.3 — tableau « À faire » (relances du plan) en tête de
// la page Parc de l'espace Énergie. docs/projets/pole-energie.md.
//
//   node scripts/verif-energie-relances.mjs
//
// Contrôles (aucun réseau, aucune base ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier ni de client réel) :
//   1. module pur relancesEnergie.mjs : chaque relance du plan à la bonne
//      échéance (contrôle d'étanchéité, fin de garantie 2 mois avant, contrat
//      1 mois avant, entretien 1 mois avant la visite due, aptitude 6 mois,
//      étalonnage 1 mois, coffre 6 mois / 60 jours, intervention à valider) ;
//      échéances reprises des modules d'origine (aucun recalcul) ; donnée
//      manquante = « à compléter », lecture en échec = « lecture impossible »,
//      jamais omises ; rubrique non autorisée = absente ; sans horloge ;
//   2. branchement : page Parc, App.jsx (pageAutorisee = canAccess), lecture
//      des seules sources autorisées, access.js non touché, journal.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  relancesEnergie, compterRelances, texteSynthese, trierRelances, NIVEAUX,
  PAGE_PARC, PAGE_INTERVENTIONS, PAGE_CONTRATS, PAGE_HABILITATIONS, PAGE_COFFRE, PAGE_OUTILLAGE,
  PREAVIS_ENTRETIEN_MOIS, PREAVIS_GARANTIE_MOIS, PREAVIS_CONTROLE_MOIS,
} from "../src/Energie/relancesEnergie.mjs";
import { prochainControleEquipement } from "../src/Energie/interventions.mjs";
import { prochaineVisite, echeanceContrat } from "../src/Energie/contratsEntretien.mjs";
import { etatHabilitation } from "../src/Energie/habilitations.mjs";
import { etatEtalonnage } from "../src/Energie/outillageFluides.mjs";
import { etatDocument } from "../src/Energie/coffreEntreprise.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── Données fictives ───────────────────────────────────────────────────────
const AUJ = "2026-12-18";
const TOUT = { [PAGE_INTERVENTIONS]: true, [PAGE_CONTRATS]: true, [PAGE_HABILITATIONS]: true, [PAGE_COFFRE]: true, [PAGE_OUTILLAGE]: true };
const E = (id, o = {}) => ({ id, client_nom: `Client fictif ${id}`, type_unite: "monobloc", fluide: "R410A", charge_kg: 2.4, fin_garantie: "2030-01-01", ...o });
const PARC = [
  E("eq-retard", { date_mise_en_service: "2025-12-01" }),                 // contrôle annuel dû le 01/12/2026
  E("eq-bientot", { date_mise_en_service: "2026-01-10" }),                // dû le 10/01/2027 (< 1 mois)
  E("eq-loin", { date_mise_en_service: "2026-06-01" }),                   // dû le 01/06/2027
  E("eq-inconnu", { fluide: "", date_mise_en_service: "2026-01-01" }),     // t éq. CO₂ non calculable
  E("eq-sans-mes", { date_mise_en_service: null }),                        // date de mise en service manquante
  E("eq-r32", { fluide: "R32", charge_kg: 1, date_mise_en_service: "2020-01-01" }), // aucun contrôle obligatoire
  E("eq-retire", { date_mise_en_service: "2020-01-01", retire_le: "2026-01-01", retrait_motif: "déposé (fictif)" }),
  E("eq-controle", { date_mise_en_service: "2025-11-01" }),               // contrôle validé le 20/11/2026
  E("eq-garantie-proche", { fluide: "R32", charge_kg: 1, fin_garantie: "2027-01-31" }),
  E("eq-garantie-loin", { fluide: "R32", charge_kg: 1, fin_garantie: "2027-06-01" }),
  E("eq-garantie-vide", { fluide: "R32", charge_kg: 1, fin_garantie: null }),
  E("eq-garantie-finie", { fluide: "R32", charge_kg: 1, fin_garantie: "2026-10-01" }),
  // Circuit d'une fiche signée : charge portée par l'extérieure, intérieure sans charge.
  E("eq-ue", { type_unite: "exterieure", mise_en_service_id: "mes-1", date_mise_en_service: "2026-03-01" }),
  E("eq-ui", { type_unite: "interieure", mise_en_service_id: "mes-1", charge_kg: null, date_mise_en_service: "2026-03-01" }),
];
const INTERV = [
  { id: "i-ctrl", equipement_id: "eq-controle", type: "controle_etancheite", date_intervention: "2026-11-20", statut: "validee", resultat_etancheite: "ok" },
  { id: "i-attente", equipement_id: "eq-loin", type: "depannage", date_intervention: "2026-12-10", statut: "saisie", technicien_nom: "Technicien fictif" },
  { id: "i-rejet", equipement_id: "eq-loin", type: "depannage", date_intervention: "2026-12-11", statut: "rejetee" },
  { id: "i-ent", equipement_id: "eq-loin", type: "entretien", date_intervention: "2025-01-10", statut: "validee" },
];
const CT = (id, o = {}) => ({ id, client_nom: `Client fictif ${id}`, formule: "biennale", prix_annuel_ht: 100, date_debut: "2025-01-15", duree_mois: 12, reconduction_tacite: true, periodicite_mois: 24, ...o });
const CONTRATS = [
  CT("ct-reconduire", { date_debut: "2026-01-10" }),           // échéance 10/01/2027 → à reconduire
  CT("ct-visite-due", { date_debut: "2024-06-01" }),           // visite 24 mois après le début : 01/06/2026, due
  CT("ct-23-mois", { date_debut: "2025-01-01" }),               // eq-loin : entretien validé le 10/01/2025 → visite le 10/01/2027 (23 mois passés)
  CT("ct-sans-periodicite", { periodicite_mois: null }),
  CT("ct-sans-debut", { date_debut: null }),
  CT("ct-resilie", { resilie_le: "2026-05-01" }),
];
const LIAISONS = [
  { id: "l1", contrat_id: "ct-visite-due", equipement_id: "eq-retard" },
  { id: "l2", contrat_id: "ct-23-mois", equipement_id: "eq-loin" },
  { id: "l3", contrat_id: "ct-sans-periodicite", equipement_id: "eq-bientot" },
  { id: "l4", contrat_id: "ct-resilie", equipement_id: "eq-bientot" },
  { id: "l5", contrat_id: "ct-reconduire", equipement_id: "eq-r32" },
];
const RESSOURCES = [{ id: "r1", nom_planning: "Technicien fictif A" }, { id: "r2", nom_planning: "Technicien fictif B" }];
const HABIL = [
  { id: "h-echeance", resource_id: "r1", type: "aptitude_fluides", categorie: "A1", date_delivrance: "2022-01-01", date_fin_validite: "2027-03-01", statut: "active" },
  { id: "h-expiree", resource_id: "r2", type: "habilitation_electrique", categorie: "BR", date_fin_validite: "2026-11-01", statut: "active" },
  { id: "h-sans-date", resource_id: "r2", type: "habilitation_electrique", categorie: "B1V", date_fin_validite: null, statut: "active" },
  { id: "h-remplacee", resource_id: "r1", type: "aptitude_fluides", categorie: "A1", date_fin_validite: "2020-01-01", statut: "remplacee" },
  { id: "h-valide", resource_id: "r1", type: "habilitation_electrique", categorie: "BR", date_fin_validite: "2029-01-01", statut: "active" },
];
const OUTILS = [
  { id: "o-expire", code: "DET-F1", nom: "Détecteur fictif 1", outillage_fluides: "detecteur_fuites", date_dernier_etalonnage: "2025-12-01" },
  { id: "o-bientot", code: "DET-F2", nom: "Détecteur fictif 2", outillage_fluides: "detecteur_fuites", date_dernier_etalonnage: "2026-01-10" },
  { id: "o-ajour", code: "DET-F3", nom: "Détecteur fictif 3", outillage_fluides: "detecteur_fuites", date_dernier_etalonnage: "2026-10-01" },
  { id: "o-det-sans-date", code: "DET-F4", nom: "Détecteur fictif 4", outillage_fluides: "detecteur_fuites", date_dernier_etalonnage: null },
  { id: "o-pompe", code: "PAV-F1", nom: "Pompe fictive", outillage_fluides: "pompe_vide", date_dernier_etalonnage: null },
];
const DOCS = [
  { id: "d-cap", type_document: "attestation_capacite", numero: "FICTIF-001", date_delivrance: "2024-04-01", date_fin_validite: "2027-05-01" }, // < 6 mois
  { id: "d-assur", type_document: "assurance_decennale", date_fin_validite: "2027-01-31" },   // < 60 jours
  { id: "d-rc", type_document: "rc_pro", date_fin_validite: "2027-06-30" },                   // > 60 jours
  { id: "d-kbis", type_document: "kbis", date_fin_validite: "2026-12-01" },                   // expiré
  { id: "d-qualif", type_document: "qualification", date_fin_validite: null },                // date non renseignée
  { id: "d-ancien", type_document: "assurance_decennale", date_fin_validite: "2025-01-01", remplace_par: "d-assur" },
];
const SOURCES = { parc: PARC, interventions: INTERV, contrats: CONTRATS, liaisons: LIAISONS, habilitations: HABIL, ressources: RESSOURCES, outillage: OUTILS, documents: DOCS };
const toutes = relancesEnergie({ aujourdhui: AUJ, sources: SOURCES, pages: TOUT });
const trouve = (id) => toutes.find((r) => r.id === id);

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. délais du plan exposés", () => {
  assert.equal(PREAVIS_ENTRETIEN_MOIS, 1, "entretien à 23 mois pour une visite tous les 2 ans");
  assert.equal(PREAVIS_GARANTIE_MOIS, 2, "fin de garantie 2 mois avant");
  assert.equal(PREAVIS_CONTROLE_MOIS, 1);
});

await test("1. contrôle d'étanchéité : en retard, à faire dans le mois, rien au-delà ; date reprise de prochainControleEquipement", () => {
  const r = trouve("etancheite-eq-retard");
  assert.equal(r.niveau, "en_retard");
  assert.equal(r.echeance, prochainControleEquipement(PARC[0], INTERV, AUJ, PARC).date);
  assert.equal(r.echeance, "2026-12-01");
  assert.equal(r.page, PAGE_PARC); assert.equal(r.equipementId, "eq-retard");
  const b = trouve("etancheite-eq-bientot");
  assert.equal(b.niveau, "a_faire"); assert.equal(b.echeance, "2027-01-10");
  assert.equal(trouve("etancheite-eq-loin"), undefined, "échéance à plus d'un mois : pas encore");
  assert.equal(trouve("etancheite-eq-r32"), undefined, "aucun contrôle obligatoire");
  assert.equal(trouve("etancheite-eq-retire"), undefined, "retiré du parc");
  assert.equal(trouve("etancheite-eq-controle"), undefined, "contrôle validé le 20/11/2026 : prochain en 2027");
  assert.equal(trouve("etancheite-eq-ui"), undefined, "intérieure : suivie sur l'extérieure du circuit");
});

await test("1. contrôle d'étanchéité non calculable = « à compléter », jamais omis", () => {
  const a = trouve("etancheite-eq-inconnu");
  assert.equal(a.niveau, "a_completer"); assert.equal(a.echeance, null);
  assert.match(a.texte, /inconnu/i);
  const b = trouve("etancheite-eq-sans-mes");
  assert.equal(b.niveau, "a_completer"); assert.match(b.texte, /date de mise en service non renseignée/);
});

await test("1. historique des interventions illisible : pas de faux retard, « lecture impossible »", () => {
  const l = relancesEnergie({ aujourdhui: AUJ, sources: { parc: PARC, interventions: null }, pages: {}, erreurs: { interventions: "panne fictive" } });
  assert.ok(!l.some((r) => r.categorie === "controle_etancheite" && r.niveau !== "lecture_impossible"));
  const li = l.find((r) => r.niveau === "lecture_impossible");
  assert.ok(li); assert.match(li.texte, /panne fictive/); assert.match(li.texte, /n'est pas vide/);
  const p = relancesEnergie({ aujourdhui: AUJ, sources: { parc: null, interventions: [] }, pages: {} });
  assert.equal(p.length, 1); assert.equal(p[0].niveau, "lecture_impossible");
});

await test("1. fin de garantie : 2 mois avant, « à compléter » si non renseignée, rien après la fin", () => {
  const g = trouve("garantie-eq-garantie-proche");
  assert.equal(g.niveau, "a_faire"); assert.equal(g.echeance, "2027-01-31"); assert.match(g.texte, /proposer un contrat/);
  assert.equal(trouve("garantie-eq-garantie-loin"), undefined);
  assert.equal(trouve("garantie-eq-garantie-vide").niveau, "a_completer");
  assert.equal(trouve("garantie-eq-garantie-finie"), undefined);
  assert.equal(trouve("garantie-eq-retire"), undefined);
});

await test("1. intervention en attente de validation (une saisie, pas une rejetée ni une validée)", () => {
  const i = toutes.filter((r) => r.categorie === "intervention_a_valider");
  assert.deepEqual(i.map((r) => r.id), ["intervention-i-attente"]);
  assert.equal(i[0].echeance, "2026-12-10"); assert.equal(i[0].page, PAGE_INTERVENTIONS);
  assert.match(i[0].texte, /Dépannage du 10\/12\/2026 par Technicien fictif/);
});

await test("1. contrats : à reconduire 1 mois avant, visite due, entretien à 23 mois, « à compléter », résilié absent", () => {
  const rc = trouve("reconduction-ct-reconduire");
  assert.equal(rc.niveau, "a_faire"); assert.equal(rc.echeance, echeanceContrat(CONTRATS[0], AUJ).date); assert.equal(rc.echeance, "2027-01-10");
  const due = trouve("entretien-ct-visite-due");
  assert.equal(due.niveau, "en_retard");
  assert.equal(due.echeance, prochaineVisite(CONTRATS[1], { equipements: PARC, liaisons: LIAISONS, interventions: INTERV }, AUJ).date);
  const v23 = trouve("entretien-ct-23-mois");
  assert.equal(v23.niveau, "a_faire"); assert.equal(v23.echeance, "2027-01-10"); assert.match(v23.texte, /^Entretien à planifier/);
  assert.equal(trouve("entretien-ct-sans-periodicite").niveau, "a_completer");
  assert.equal(trouve("reconduction-ct-sans-debut").niveau, "a_completer");
  assert.ok(!toutes.some((r) => r.id.endsWith("ct-resilie")), "contrat résilié : rien");
  assert.ok(toutes.every((r) => r.page !== PAGE_CONTRATS || ["contrat_reconduction", "entretien"].includes(r.categorie)));
});

await test("1. habilitations : 6 mois avant, expirée, date manquante ; remplacée et valide absentes", () => {
  const e = trouve("habilitation-h-echeance");
  assert.equal(e.niveau, "a_faire"); assert.equal(e.echeance, etatHabilitation(HABIL[0], AUJ).fin);
  assert.match(e.objet, /Technicien fictif A — Aptitude fluides A1/);
  assert.equal(trouve("habilitation-h-expiree").niveau, "en_retard");
  assert.equal(trouve("habilitation-h-sans-date").niveau, "a_completer");
  assert.equal(trouve("habilitation-h-remplacee"), undefined);
  assert.equal(trouve("habilitation-h-valide"), undefined);
  assert.equal(trouve("habilitation-aucune-aptitude"), undefined, "une aptitude fluides existe");
  const vide = relancesEnergie({ aujourdhui: AUJ, sources: { habilitations: [], ressources: [] }, pages: TOUT });
  assert.equal(vide.length, 1); assert.equal(vide[0].id, "habilitation-aucune-aptitude"); assert.equal(vide[0].niveau, "a_completer");
});

await test("1. étalonnage : expiré, 1 mois avant (11 mois), date manquante d'un détecteur ; outil sans périodicité ignoré", () => {
  const x = trouve("etalonnage-o-expire");
  assert.equal(x.niveau, "en_retard"); assert.equal(x.echeance, etatEtalonnage(OUTILS[0], AUJ).echeance);
  const b = trouve("etalonnage-o-bientot");
  assert.equal(b.niveau, "a_faire"); assert.equal(b.echeance, "2027-01-10"); assert.equal(b.page, PAGE_OUTILLAGE);
  assert.equal(trouve("etalonnage-o-ajour"), undefined);
  assert.equal(trouve("etalonnage-o-det-sans-date").niveau, "a_completer");
  assert.equal(trouve("etalonnage-o-pompe"), undefined);
  const vide = relancesEnergie({ aujourdhui: AUJ, sources: { outillage: [] }, pages: TOUT });
  assert.deepEqual(vide.map((r) => [r.id, r.niveau]), [["etalonnage-aucun-detecteur", "a_completer"]]);
});

await test("1. coffre : attestation 6 mois avant, assurance 60 jours avant, expiré, date manquante ; remplacé absent", () => {
  const cap = trouve("coffre-d-cap");
  assert.equal(cap.niveau, "a_faire"); assert.equal(cap.echeance, etatDocument(DOCS[0], AUJ).fin);
  assert.equal(trouve("coffre-d-assur").niveau, "a_faire");
  assert.equal(trouve("coffre-d-rc"), undefined);
  assert.equal(trouve("coffre-d-kbis").niveau, "en_retard");
  assert.equal(trouve("coffre-d-qualif").niveau, "a_completer");
  assert.equal(trouve("coffre-d-ancien"), undefined);
  const vide = relancesEnergie({ aujourdhui: AUJ, sources: { documents: [] }, pages: TOUT });
  assert.deepEqual(vide.map((r) => [r.id, r.niveau]), [["coffre-aucune-attestation", "a_completer"]]);
  const ko = relancesEnergie({ aujourdhui: AUJ, sources: { documents: null }, pages: TOUT, erreurs: { documents: "refus fictif" } });
  assert.equal(ko[0].niveau, "lecture_impossible"); assert.equal(ko[0].page, PAGE_COFFRE);
});

await test("1. droits : sans les pages, seules les relances du parc (cas du conducteur)", () => {
  const conducteur = relancesEnergie({ aujourdhui: AUJ, sources: SOURCES, pages: {} });
  assert.ok(conducteur.length > 0);
  assert.ok(conducteur.every((r) => r.page === PAGE_PARC), "aucune relance contrats / habilitations / coffre / outillage / interventions");
  assert.deepEqual([...new Set(conducteur.map((r) => r.categorie))].sort(), ["controle_etancheite", "garantie"]);
  const sansSource = relancesEnergie({ aujourdhui: AUJ, sources: { parc: PARC, interventions: INTERV }, pages: TOUT });
  assert.ok(sansSource.every((r) => [PAGE_PARC, PAGE_INTERVENTIONS].includes(r.page)), "source non lue : rubrique absente");
});

await test("1. tri, comptes et synthèse", () => {
  const rangs = toutes.map((r) => NIVEAUX[r.niveau].rang);
  assert.deepEqual(rangs, [...rangs].sort((a, b) => a - b));
  const retards = toutes.filter((r) => r.niveau === "en_retard").map((r) => r.echeance);
  assert.deepEqual(retards, [...retards].sort());
  const c = compterRelances(toutes);
  assert.equal(c.total, toutes.length);
  assert.equal(c.en_retard + c.a_faire + c.a_completer + c.lecture_impossible, c.total);
  assert.match(texteSynthese(toutes), /en retard · \d+ à faire · \d+ informations à compléter/);
  assert.match(texteSynthese([]), /^Rien à faire/);
  assert.deepEqual(trierRelances(toutes), toutes);
  assert.equal(new Set(toutes.map((r) => r.id)).size, toutes.length, "identifiants uniques");
});

await test("1. module pur : aucun accès Supabase, aucune horloge, façade", () => {
  const src = sansCommentairesJs(lire("src/Energie/relancesEnergie.mjs"));
  assert.doesNotMatch(src, /supabase|new Date|Date\.now|fetch\(|localStorage/);
  assert.match(lire("src/Energie/relancesEnergie.js"), /export \* from "\.\/relancesEnergie\.mjs";/);
  for (const m of ["parcEquipements", "interventions", "contratsEntretien", "habilitations", "outillageFluides", "coffreEntreprise"]) {
    assert.match(src, new RegExp(`from "\\./${m}\\.mjs"`), `échéances reprises de ${m}`);
  }
});

// ─── 2. Branchement ─────────────────────────────────────────────────────────
await test("2. App.jsx : la page Parc reçoit pageAutorisee = canAccess et une navigation contrôlée", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /<PageParcEquipements T=\{T\} profil=\{profil\} chantiers=\{chantiersExploitation\} pageAutorisee=\{\(id\)=>canAccess\(role,id\)\} onOuvrirPage=\{\(cible\)=>\{ if \(canAccess\(role,cible\)\) setPage\(cible\); \}\}\/>/);
});

await test("2. page Parc : tableau « À faire » en tête, alimenté par la lecture de la page", () => {
  const page = lire("src/Energie/PageParcEquipements.jsx");
  assert.match(page, /import BlocRelancesEnergie from "\.\/BlocRelancesEnergie\.jsx";/);
  assert.match(page, /<BlocRelancesEnergie T=\{T\} aujourdhui=\{aujourdhui\}/);
  assert.match(page, /parc=\{liste\} erreurParc=\{erreurLecture\} interventions=\{interventions\.liste\}/);
  assert.match(page, /pageAutorisee=\{pageAutorisee\}/);
  const bloc = sansCommentairesJs(lire("src/Energie/BlocRelancesEnergie.jsx"));
  assert.match(bloc, /relancesEnergie\(\{/);
  assert.match(bloc, /chargerSourcesRelances\(pageAutorisee\)/);
  assert.doesNotMatch(bloc, /supabase/);
  assert.match(bloc, /à compléter/);
});

await test("2. lecture : seules les sources des pages autorisées, aucune écriture", () => {
  const d = sansCommentairesJs(lire("src/Energie/relancesEnergieDonnees.js"));
  for (const p of ["PAGE_CONTRATS", "PAGE_HABILITATIONS", "PAGE_COFFRE", "PAGE_OUTILLAGE"]) assert.match(d, new RegExp(`if \\(peut\\(${p}\\)\\)`));
  assert.doesNotMatch(d, /\.insert\(|\.update\(|\.delete\(|\.upsert\(|supabase/);
  assert.doesNotMatch(lire("src/access.js"), /relance|energie/i, "access.js non touché");
  assert.doesNotMatch(lire("src/Energie/pagesEnergie.mjs"), /relance/i, "aucune page nouvelle");
});

await test("2. entrée du journal des mises à jour", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /tableau « À faire »/.test(x.titre));
  assert.ok(e, "entrée présente");
  assert.equal(e.type, "nouveaute");
  assert.deepEqual(e.pages, [{ id: "energie-parc", label: "Parc d'équipements" }]);
});

console.log(`\n${nb} contrôle(s) réussi(s)${process.exitCode ? " — des contrôles ont échoué" : ""}.`);
