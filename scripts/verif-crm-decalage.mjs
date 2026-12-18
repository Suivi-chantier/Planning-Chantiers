#!/usr/bin/env node
// Projet crm-frise-4-phases, tâche 3b : « Décaler le dossier » / « Reprendre le dossier », et option
// « Reprendre la recherche plus tard, le … » du geste « Le projet ne se fait pas → retour à la recherche ».
//
//   node scripts/verif-crm-decalage.mjs
//
// Sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. décaler : date de reprise obligatoire et FUTURE, motif obligatoire (« Autre » avec précision), longueur bornée ;
//   2. état : décalé avant la date (gris, aucun rappel), rappel le jour J et après (« dépassée depuis X j »), dossier
//      suspendu sans date = « date de reprise non renseignée » (jamais une date inventée), date d'un décalage déjà
//      repris jamais relue ;
//   3. reprendre : statut d'avant (actif par défaut), date et motif gardés (historique), seulement si décalé ;
//   4. frise : carte décalée dans la MÊME colonne qu'avant, grisée, en fin de colonne, hors « à traiter » avant la
//      date ; rappel compté dans « à traiter » après la date ; RESTE décalée tant que pas reprise ; même source
//      (lignesAvancement → etatDecalage) ;
//   5. retour à la recherche + option : date future obligatoire, échéance de la Recherche = date de reprise,
//      décalage écrit EN DERNIER, message d'échec partiel ; sans l'option rien ne change ;
//   6. migration purement additive (colonnes, contraintes sur les seules nouvelles colonnes, commentaires) ;
//   7. portail : le motif n'est exposé par aucune vue ni aucun écran client ;
//   8. écrans : gestes branchés (fiche ×2, panneau de la carte, retour à la recherche), écriture gardée par le statut
//      lu, récapitulatif puis confirmation, rien supprimé ; workflow.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as DEC from "../src/Invest/crm/decalageDossier.mjs";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { friseCartes } from "../src/Invest/crm/friseCartes.mjs";
import * as RR from "../src/Invest/dossiers/retourRecherche.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const AUJ = "2026-12-17";
const MAINTENANT = "2026-12-17T10:00:00.000Z";
const OPTS = { monId: "u-fictif", maintenantIso: MAINTENANT };
const dossierActif = { id: "d-fictif", statut: "actif" };

test("1. décaler : date future obligatoire, motif obligatoire, « Autre » avec précision, longueur bornée", () => {
  const ok = DEC.preparerDecalage(dossierActif, "financement", "2027-03-01", AUJ, OPTS);
  assert.deepEqual(ok.erreurs, []);
  assert.deepEqual(ok.patch, { statut: "suspendu", date_reprise_prevue: "2027-03-01", motif_decalage: "Financement à retravailler",
    decale_le: MAINTENANT, decale_par_id: "u-fictif", statut_avant_decalage: "actif" });
  assert.match(DEC.preparerDecalage(dossierActif, "financement", "", AUJ, OPTS).erreurs.join(), /date de reprise/);
  assert.match(DEC.preparerDecalage(dossierActif, "financement", AUJ, AUJ, OPTS).erreurs.join(), /dans le futur/);
  assert.match(DEC.preparerDecalage(dossierActif, "financement", "2026-12-01", AUJ, OPTS).erreurs.join(), /dans le futur/);
  assert.match(DEC.preparerDecalage(dossierActif, "", "2027-03-01", AUJ, OPTS).erreurs.join(), /motif/);
  assert.match(DEC.preparerDecalage(dossierActif, { cle: "autre", precision: " " }, "2027-03-01", AUJ, OPTS).erreurs.join(), /Précisez/);
  assert.equal(DEC.preparerDecalage(dossierActif, { cle: "autre", precision: "Vente de la RP" }, "2027-03-01", AUJ, OPTS).patch.motif_decalage, "Vente de la RP");
  assert.equal(DEC.preparerDecalage(dossierActif, { cle: "client_indisponible", precision: "à l'étranger" }, "2027-03-01", AUJ, OPTS).patch.motif_decalage, "Client indisponible — à l'étranger");
  assert.match(DEC.preparerDecalage(dossierActif, { cle: "autre", precision: "x".repeat(501) }, "2027-03-01", AUJ, OPTS).erreurs.join(), /trop long/);
  assert.match(DEC.preparerDecalage({ id: "d", statut: "clos" }, "financement", "2027-03-01", AUJ, OPTS).erreurs.join(), /clos/);
  assert.match(DEC.preparerDecalage(dossierActif, "financement", "2027-03-01", AUJ, {}).erreurs.join(), /Heure/);
  // Déjà décalé : on change la date, le statut d'avant noté est gardé.
  const deja = { id: "d", statut: "suspendu", statut_avant_decalage: "ouvert", decale_le: "2026-11-01T00:00:00Z", date_reprise_prevue: "2026-12-01" };
  const modif = DEC.preparerDecalage(deja, "financement", "2027-02-01", AUJ, OPTS);
  assert.equal(modif.recap.operation, "modification");
  assert.equal(modif.patch.statut_avant_decalage, "ouvert");
});

test("2. état : gris avant la date, rappel à la date et après, sans date = « non renseignée », jamais une date inventée", () => {
  const d = (extra) => ({ id: "d", statut: "suspendu", decale_le: "2026-12-01T09:00:00Z", motif_decalage: "Financement à retravailler", ...extra });
  assert.equal(DEC.etatDecalage({ id: "d", statut: "actif", date_reprise_prevue: "2027-01-01", decale_le: "2026-12-01T09:00:00Z" }, AUJ).decale, false);
  const avant = DEC.etatDecalage(d({ date_reprise_prevue: "2027-01-10" }), AUJ);
  assert.equal(avant.decale, true); assert.equal(avant.rappel, false); assert.equal(avant.depasseDeJours, null);
  assert.equal(avant.libelle, "Décalé · reprise le 10/01/2027"); assert.equal(avant.ton, "gris");
  const jourJ = DEC.etatDecalage(d({ date_reprise_prevue: AUJ }), AUJ);
  assert.equal(jourJ.rappel, true); assert.equal(jourJ.depasseDeJours, 0); assert.equal(jourJ.rappelLibelle, "Reprise prévue aujourd'hui");
  const apres = DEC.etatDecalage(d({ date_reprise_prevue: "2026-12-10" }), AUJ);
  assert.equal(apres.decale, true, "toujours décalé après la date");
  assert.equal(apres.rappelLibelle, "Reprise prévue dépassée depuis 7 j"); assert.equal(apres.ton, "rouge");
  // Dossier suspendu repris avant cette tâche : aucune colonne de décalage.
  const ancien = DEC.etatDecalage({ id: "d", statut: "suspendu" }, AUJ);
  assert.equal(ancien.decale, true); assert.equal(ancien.dateReprise, null); assert.equal(ancien.rappel, false);
  assert.equal(ancien.libelle, "Décalé · date de reprise non renseignée");
  // Date d'un décalage déjà repris (repris_le postérieur) : jamais relue comme la date du décalage en cours.
  const perime = DEC.etatDecalage({ id: "d", statut: "suspendu", date_reprise_prevue: "2026-10-01", decale_le: "2026-09-01T00:00:00Z", repris_le: "2026-10-02T00:00:00Z" }, AUJ);
  assert.equal(perime.dateReprise, null); assert.equal(perime.motif, null);
});

test("3. reprendre : statut d'avant (actif par défaut), date et motif gardés, seulement si décalé", () => {
  const dec = { id: "d", statut: "suspendu", statut_avant_decalage: "ouvert", date_reprise_prevue: "2027-01-10", motif_decalage: "Client indisponible", decale_le: "2026-12-01T00:00:00Z" };
  const r = DEC.preparerReprise(dec, AUJ, OPTS);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.patch, { statut: "ouvert", repris_le: MAINTENANT, repris_par_id: "u-fictif" });
  assert.ok(!("date_reprise_prevue" in r.patch) && !("motif_decalage" in r.patch), "la reprise ne vide ni la date ni le motif");
  assert.equal(DEC.preparerReprise({ id: "d", statut: "suspendu" }, AUJ, OPTS).patch.statut, "actif");
  assert.match(DEC.preparerReprise({ id: "d", statut: "actif" }, AUJ, OPTS).erreurs.join(), /pas décalé/);
  // Après la reprise, l'état n'est plus décalé.
  assert.equal(DEC.etatDecalage({ ...dec, ...r.patch }, AUJ).decale, false);
});

// ── Frise : données fictives ────────────────────────────────────────────────
const clients = [{ id: "c1", nom: "FICTIF-A" }, { id: "c2", nom: "FICTIF-B" }, { id: "c3", nom: "FICTIF-C" }];
const etape = (dossier_id, echeance) => ({ id: `e-${dossier_id}`, dossier_id, operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "Relancer", echeance, balle: "profero" });
const frise = (dossiers, aujourdhui = AUJ) => {
  const lignes = lignesAvancement({ dossiers, clients, etapes: dossiers.map((d) => etape(d.id, "2027-06-01")), taches: [], utilisateurs: [], aujourdhui });
  return friseCartes({ lignes, clients, aujourdhui, phases: { erreurs: [], parDossier: new Map() } });
};
const D1 = { id: "d1", client_id: "c1", reference: "F-1", libelle: "x", statut: "actif" };
const D2 = { id: "d2", client_id: "c2", reference: "F-2", libelle: "x", statut: "actif" };
const D3decale = { id: "d3", client_id: "c3", reference: "F-3", libelle: "x", statut: "suspendu", date_reprise_prevue: "2027-01-10", decale_le: "2026-12-01T00:00:00Z", motif_decalage: "Financement à retravailler" };

test("4. frise : décalé dans sa colonne, grisé, en fin de colonne, hors « à traiter » avant la date ; rappel après ; reste décalé", () => {
  const sans = frise([D1, D2, { ...D3decale, statut: "actif" }]);
  const avec = frise([D1, D2, D3decale]);
  const c3sans = sans.cartes.find((c) => c.dossierId === "d3");
  const c3 = avec.cartes.find((c) => c.dossierId === "d3");
  assert.equal(c3.groupe, c3sans.groupe, "même colonne qu'avant le décalage (la phase ne change pas)");
  assert.equal(c3.decale, true); assert.equal(c3.urgence.cle, "decale"); assert.equal(c3.aTraiter, false);
  assert.equal(c3.decalage.libelle, "Décalé · reprise le 10/01/2027");
  const col = [...avec.colonnes, ...avec.cas].find((c) => c.cle === c3.groupe);
  assert.equal(col.cartes.at(-1).dossierId, "d3", "en fin de colonne");
  assert.equal(avec.aTraiter, sans.aTraiter - (c3sans.aTraiter ? 1 : 0), "hors « à traiter » avant la date");
  // Le dossier fictif a une échéance future : sans décalage il est « dans les temps ». Rendons-le en retard : le décalage l'emporte.
  const enRetard = lignesAvancement({ dossiers: [D3decale], clients, etapes: [etape("d3", "2026-12-01")], taches: [], utilisateurs: [], aujourdhui: AUJ });
  assert.equal(enRetard[0].signaux.enRetard, true);
  assert.equal(friseCartes({ lignes: enRetard, clients, aujourdhui: AUJ, phases: { erreurs: [], parDossier: new Map() } }).aTraiter, 0, "décalé avant la date : pas à traiter même si l'action était en retard");
  // Après la date : rappel rouge, compté « à traiter », toujours décalé (aucune reprise automatique).
  const tard = frise([D1, D2, D3decale], "2027-01-15");
  const c3tard = tard.cartes.find((c) => c.dossierId === "d3");
  assert.equal(c3tard.decale, true); assert.equal(c3tard.urgence.cle, "decale_rappel"); assert.equal(c3tard.aTraiter, true);
  assert.equal(c3tard.urgence.badge.libelle, "Reprise prévue dépassée depuis 5 j"); assert.equal(c3tard.urgence.ton, "rouge");
  // Sans date (suspendu repris) : grisé, hors à traiter, « non renseignée ».
  const vieux = frise([{ id: "d4", client_id: "c1", reference: "F-4", libelle: "x", statut: "suspendu" }]);
  assert.equal(vieux.cartes[0].decalage.libelle, "Décalé · date de reprise non renseignée"); assert.equal(vieux.cartes[0].aTraiter, false);
  // Même source : la carte reprend l'état calculé par etatDecalage (via lignesAvancement), aucun recalcul.
  assert.match(lire("src/Invest/crm/avancementVue.mjs"), /decalage: etatDecalage\(d, aujourdhui\)/);
  const fc = sansCommentaires(lire("src/Invest/crm/friseCartes.mjs"));
  assert.ok(!/date_reprise_prevue/.test(fc), "friseCartes ne relit pas la colonne : il lit ligne.decalage");
});

// ── Retour à la recherche + option ──────────────────────────────────────────
const ligneE = (etapeCle, statut, extra = {}) => ({ id: `e-${etapeCle}`, dossier_id: "dr", operation_id: null, etape: etapeCle, statut, commentaire: null,
  prochaine_action: null, prochaine_action_id: null, echeance: null, balle: ["en_cours", "bloquee"].includes(statut) ? "banque" : null, ...extra });
const LIGNES = [ligneE("recherche", "terminee"), ligneE("opportunites", "terminee"), ligneE("financement", "en_cours", { prochaine_action: "Relancer la banque" }), ligneE("acquisition", "a_venir"), ligneE("suivi", "a_venir")];
const base = { lignes: LIGNES, taches: [], acquisitions: [], monId: "u-fictif", aujourdhui: AUJ, maintenantIso: MAINTENANT, dossier: { id: "dr", statut: "actif" } };

test("5. retour à la recherche : option « reprendre plus tard » — date future, échéance = date de reprise, décalage écrit en dernier", () => {
  const sansOption = RR.preparerRetourRecherche({ ...base, saisie: { motif: "financement_refuse" } });
  assert.deepEqual(sansOption.erreurs, []);
  assert.equal(sansOption.ecritures.find((e) => e.type === "recherche").patch.echeance, null, "sans option : sans échéance (inchangé)");
  assert.ok(!sansOption.ecritures.some((e) => e.type === "dossier_decale"));
  assert.match(RR.preparerRetourRecherche({ ...base, saisie: { motif: "financement_refuse", plusTard: true } }).erreurs.join(), /date de reprise/);
  assert.match(RR.preparerRetourRecherche({ ...base, saisie: { motif: "financement_refuse", plusTard: true, dateReprise: AUJ } }).erreurs.join(), /dans le futur/);
  assert.match(RR.preparerRetourRecherche({ ...base, dossier: null, saisie: { motif: "financement_refuse", plusTard: true, dateReprise: "2027-04-01" } }).erreurs.join(), /Dossier non lu/);
  const r = RR.preparerRetourRecherche({ ...base, saisie: { motif: "financement_refuse", plusTard: true, dateReprise: "2027-04-01" } });
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecritures.map((e) => e.type), ["etape_a_venir", "etape_a_venir", "recherche", "dossier_decale"], "ordre : étapes, Recherche, puis décalage en dernier");
  assert.equal(r.ecritures.find((e) => e.type === "recherche").patch.echeance, "2027-04-01", "échéance de la Recherche = date de reprise");
  assert.equal(r.ecritures.find((e) => e.type === "recherche").patch.prochaine_action, "Relancer la recherche");
  const dec = r.ecritures.at(-1);
  assert.equal(dec.statutLu, "actif");
  assert.equal(dec.patch.statut, "suspendu"); assert.equal(dec.patch.date_reprise_prevue, "2027-04-01");
  assert.equal(dec.patch.motif_decalage, "Financement à retravailler");
  assert.equal(r.recap.decalage.dateReprise, "2027-04-01");
  assert.match(r.recap.phrase, /dossier décalé jusqu'au 01\/04\/2027/);
  // Autre motif du retour → décalage « Autre » avec le motif du retour en précision.
  const u = RR.preparerRetourRecherche({ ...base, saisie: { motif: "urbanisme_refuse", plusTard: true, dateReprise: "2027-04-01" } });
  assert.equal(u.ecritures.at(-1).patch.motif_decalage, "Projet tombé : Urbanisme refusé");
  // Échec au décalage (dernière écriture) : déjà fait / pas fait, et le geste à refaire nommé.
  const msg = RR.messageEchecRetourRecherche(r.ecritures, 3, "refus");
  assert.match(msg, /Financement remise à venir ; Recherche rouverte \(« Relancer la recherche », échéance 01\/04\/2027\)\./);
  assert.match(msg, /Pas fait : dossier décalé jusqu'au 01\/04\/2027\./);
  assert.match(msg, /« Décaler le dossier » sur la fiche/);
});

test("6. migration purement additive : colonnes, contraintes sur les nouvelles colonnes seulement, aucun droit", () => {
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_invest_dossiers_decalage\.sql$/.test(f));
  assert.equal(nom, "20261217150458_invest_dossiers_decalage.sql", "fichier nommé avec la version enregistrée en base");
  const sql = sansCommentaires(lire(`supabase/migrations/${nom}`)).toLowerCase();
  for (const interdit of [/create\s+policy/, /alter\s+policy/, /\bgrant\b/, /\brevoke\b/, /security\s+definer/, /\bdrop\b/, /\bupdate\s+public/, /\bdelete\s+from\b/, /create\s+(or\s+replace\s+)?(view|function|trigger)/, /\brename\b/, /set\s+not\s+null/]) {
    assert.ok(!interdit.test(sql), `interdit dans la migration : ${interdit}`);
  }
  const instructions = sql.split(";").map((x) => x.trim()).filter(Boolean);
  for (const i of instructions) assert.match(i, /^(alter table public\.invest_dossiers\s+add (column|constraint)|comment on column public\.invest_dossiers\.)/, `instruction non additive : ${i.slice(0, 80)}`);
  for (const col of ["date_reprise_prevue date", "motif_decalage text", "decale_le timestamptz", "decale_par_id uuid", "statut_avant_decalage text", "repris_le timestamptz", "repris_par_id uuid"]) {
    assert.ok(new RegExp(`add column\\s+${col.replace(" ", "\\s+")}`).test(sql), `colonne ${col}`);
  }
  assert.ok(!/not null/.test(sql.replace(/is not null|is null/g, "")), "aucune colonne obligatoire (dossiers existants intacts)");
  assert.ok(!/date_reprise_prevue is not null/.test(sql), "aucune contrainte « date obligatoire si suspendu » (un dossier suspendu existe sans date)");
});

test("7. portail : le motif du décalage n'est exposé par aucune vue ni aucun écran client ; seule la date de reprise l'est (tâche 3c)", () => {
  const migrations = readdirSync(join(racine, "supabase/migrations")).filter((f) => f.endsWith(".sql"));
  for (const f of migrations.filter((x) => /portail/.test(x))) assert.ok(!/motif_decalage/.test(lire(`supabase/migrations/${f}`)), `${f} n'expose pas le motif`);
  for (const f of readdirSync(join(racine, "src/Portail"))) {
    if (/\.(m?js|jsx)$/.test(f)) assert.ok(!/motif_decalage|motifDecalage/.test(lire(`src/Portail/${f}`)), `src/Portail/${f} ne lit pas le motif`);
  }
  // La migration du décalage n'ouvre rien au client.
  assert.ok(!/portail/.test(sansCommentaires(lire("supabase/migrations/20261217150458_invest_dossiers_decalage.sql")).toLowerCase()));
  // Tâche 3c (accord de Matthieu du 17/12/2026) : la SEULE donnée du décalage ouverte au client est la date de
  // reprise, par la vue portail_dossier et l'aperçu admin (migration 20261218083236). Aucune autre colonne du
  // décalage (motif, auteur, statut d'avant, auteur de la reprise) n'apparaît dans une migration du portail.
  const ouvrantes = migrations.filter((f) => /portail/.test(f) && /date_reprise_prevue/.test(lire(`supabase/migrations/${f}`)));
  assert.deepEqual(ouvrantes, ["20261218083236_portail_dossier_date_reprise.sql"], "une seule migration du portail lit la date de reprise");
  for (const f of migrations.filter((x) => /portail/.test(x))) {
    const code = sansCommentaires(lire(`supabase/migrations/${f}`)).replace(/--.*$/gm, "");
    for (const c of ["decale_par_id", "repris_par_id", "statut_avant_decalage"]) assert.ok(!code.includes(c), `${f} n'expose pas ${c}`);
  }
  assert.match(lire("src/Portail/PortailClient.jsx"), /lire\("portail_dossier", "[^"]*,date_reprise_prevue"\)/, "l'écran du client lit la date");
  assert.match(lire("src/Portail/ouEnEst.mjs"), /textePause\(d\.date_reprise_prevue, ctx\.aujourdhui\)/, "et l'affiche dans « en pause »");
});

test("8. écrans : gestes branchés, écriture gardée par le statut lu, récapitulatif puis confirmation, rien supprimé ; workflow", () => {
  const comp = lire("src/Invest/crm/DecalageDossier.jsx");
  assert.ok(!/\.delete\(/.test(comp) && !/\.insert\(/.test(comp));
  assert.match(comp, /from\("invest_dossiers"\)\.update\(prep\.patch\)\.eq\("id", dossier\.id\)\.eq\("statut", dossier\.statut\)/);
  assert.match(comp, /Voir le récapitulatif/); assert.match(comp, /data-decalage-confirmer/);
  assert.match(comp, /messageEchecDecalage/);
  assert.match(comp, /etatDecalage\(dossier, aujourdhui\)/);
  assert.equal((lire("src/Invest/dossiers/FicheDossier.jsx").match(/<DecalageDossier /g) || []).length, 2, "les deux fiches dossier");
  const crm = lire("src/Invest/crm/CrmFriseCartes.jsx");
  assert.match(crm, /<DecalageDossier /); assert.match(crm, /data-decale=/); assert.match(crm, /data-decalage-carte=/);
  assert.ok(!/supabase/.test(sansCommentaires(crm)), "la frise n'accède pas à la base");
  assert.match(lire("src/Invest/crm/CrmV2.jsx"), /date_reprise_prevue,motif_decalage,decale_le,statut_avant_decalage,repris_le/);
  const rr = lire("src/Invest/dossiers/RetourRecherche.jsx");
  assert.match(rr, /dossier_decale: "invest_dossiers"/);
  assert.match(rr, /if \(e\.type === "dossier_decale"\) requete = requete\.eq\("statut", e\.statutLu\)/);
  assert.match(rr, /data-option-plus-tard/);
  assert.ok(!/\.delete\(/.test(rr));
  for (const m of ["src/Invest/crm/decalageDossier.mjs"]) {
    const src = sansCommentaires(lire(m));
    assert.ok(!/supabase|new Date\(|Date\.now\(/.test(src), `${m} : module pur, sans horloge`);
  }
  assert.match(lire("src/Invest/crm/decalageDossier.js"), /export \* from "\.\/decalageDossier\.mjs"/);
  const wf = lire(".github/workflows/verifications.yml");
  const i = wf.indexOf("run: node scripts/verif-crm-decalage.mjs");
  assert.ok(i > 0, "étape présente dans verifications.yml");
  const avant = wf.slice(0, i);
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /if: \$\{\{ !cancelled\(\) \}\}/);
  const lot = [...avant.matchAll(/^ {2}([a-z0-9-]+):$/gm)].at(-1)[1];
  assert.match(lot, /^rapides-/);
});

let ok = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok += 1; console.log(`  ✓ ${nom}`); } catch (e) { console.error(`  ✗ ${nom}\n    ${e.message}`); }
}
console.log(`\n${ok}/${cas.length} vérifications réussies (exemple issu des tests, données fictives)`);
if (ok !== cas.length) process.exit(1);
