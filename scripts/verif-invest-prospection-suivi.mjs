// scripts/verif-invest-prospection-suivi.mjs — Prospection : motif de perte
// obligatoire, prochaine action obligatoire, remise à plat des retards,
// garde-fous (31 jours max sauf long terme, 3e report sans échange refusé,
// résultat obligatoire pour « Fait »).
// Exemples issus des tests, données fictives ; aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const S = await import("../src/Invest/prospectionSuivi.mjs");
const jsx = lire("src/Invest/Prospection.jsx");
const JOUR = "2026-12-15";

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

ok("motif de perte : obligatoire ; « Autre » exige une précision ; valeur écrite « id » ou « id — précision »", () => {
  assert.equal(S.validerPerte({}).ok, false);
  assert.equal(S.validerPerte({ motif: "inconnu" }).ok, false);
  assert.equal(S.validerPerte({ motif: "autre", precision: "  " }).ok, false);
  assert.equal(S.validerPerte({ motif: "prix" }).raison_perte, "prix");
  assert.equal(S.validerPerte({ motif: "financement", precision: " refus BNP " }).raison_perte, "financement — refus BNP");
  assert.equal(S.libelleMotifPerte("financement — refus BNP"), "Financement refusé ou insuffisant — refus BNP");
  assert.equal(S.libelleMotifPerte("ancien texte libre"), "ancien texte libre");
  assert.equal(S.libelleMotifPerte(""), null);
});

ok("prochaine action : texte et date exigés ; date passée refusée ; aujourd'hui accepté", () => {
  assert.equal(S.validerSuite({ prochaine_action: "", date_prochaine_action: JOUR }, JOUR).ok, false);
  assert.equal(S.validerSuite({ prochaine_action: "Appeler", date_prochaine_action: "" }, JOUR).ok, false);
  assert.equal(S.validerSuite({ prochaine_action: "Appeler", date_prochaine_action: "2026-12-14" }, JOUR).ok, false);
  assert.equal(S.validerSuite({ prochaine_action: "Appeler", date_prochaine_action: JOUR }, JOUR).ok, true);
  assert.equal(S.validerSuite({ prochaine_action: "Appeler", date_prochaine_action: "pas une date" }, JOUR).ok, false);
});

ok("reports comptés depuis aujourd'hui (pas depuis l'ancienne date) ; fin de mois bornée", () => {
  assert.equal(S.dateReport(JOUR, "3j"), "2026-12-18");
  assert.equal(S.dateReport(JOUR, "1s"), "2026-12-22");
  assert.equal(S.dateReport(JOUR, "1m"), "2027-01-15");
  assert.equal(S.ajouterMois("2027-01-31", 1), "2027-02-28");
  assert.throws(() => S.dateReport(JOUR, "2a"));
});

ok("file de remise à plat : actifs en retard ou sans suite seulement ; sans date d'abord ; fiches du CRM comptées à part", () => {
  const prospects = [
    { id: "a", statut: "contact", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
    { id: "b", statut: "rdv", prochaine_action: "Appeler", date_prochaine_action: JOUR },          // à jour
    { id: "c", statut: "relance_1", prochaine_action: "", date_prochaine_action: null },          // sans suite
    { id: "d", statut: "perdu", prochaine_action: "Appeler", date_prochaine_action: "2026-01-01" }, // terminé
    { id: "e", statut: "proposition", prochaine_action: "Relancer", date_prochaine_action: "2026-11-02" },
    { id: "f", statut: "contact", prochaine_action: "Appeler", date_prochaine_action: "2026-10-01", _depuisCrm: true },
    { id: "g", statut: "nouveau", prochaine_action: "", date_prochaine_action: "2027-01-01" },     // date sans action
  ];
  const { file, crmEnRetard } = S.fileRemiseAPlat(prospects, JOUR);
  assert.deepEqual(file.map((p) => p.id), ["c", "e", "a", "g"]);
  assert.equal(crmEnRetard, 1);
  assert.equal(S.joursRetardSuite(prospects[0], JOUR), 14);
  assert.equal(S.joursRetardSuite(prospects[2], JOUR), null);
});

ok("Analyse : perdus sans motif sur une ligne à part, jamais rangés dans « Autre »", () => {
  const r = S.repartitionMotifsPerte([
    { statut: "perdu", raison_perte: "prix" }, { statut: "perdu", raison_perte: "prix — trop cher" },
    { statut: "perdu", raison_perte: null }, { statut: "perdu", raison_perte: "vieux texte" }, { statut: "contact", raison_perte: "prix" },
  ]);
  assert.deepEqual(r.map((l) => [l.id, l.value]), [["prix", 2], ["texte_libre", 1], ["sans_motif", 1]]);
});

ok("module pur : ni base, ni horloge ; façade .js", () => {
  const src = lire("src/Invest/prospectionSuivi.mjs");
  assert.ok(!/supabase|new Date\(\)|Date\.now/.test(src));
  assert.match(lire("src/Invest/prospectionSuivi.js"), /export \* from "\.\/prospectionSuivi\.mjs"/);
});

ok("page : « Perdu » passe par la fenêtre du motif, une étape active par « Et ensuite ? »", () => {
  assert.match(jsx, /if \(newStatus === "perdu"\) \{ setDemandePerte\(\{ prospect \}\); return; \}/);
  assert.match(jsx, /if \(estActif\(newStatus\)\) \{ setDemandeSuite\(\{ prospect, nouveauStatut: newStatus \}\); return; \}/);
  assert.match(jsx, /raison_perte: raison, date_perte: jourSuivi, prochaine_action: null, date_prochaine_action: null/);
  assert.match(jsx, /<FenetrePerte /);
  assert.match(jsx, /<FenetreEtEnsuite /);
});

ok("page : un échange avec un prospect actif exige une suite à jour ; un nouveau prospect actif aussi", () => {
  assert.match(jsx, /!isAssignedTask && !selected\._depuisCrm && estActif\(selected\.statut\)/);
  assert.match(jsx, /if \(isNew && estActif\(payload\.statut\)\)/);
});

ok("page : bouton « Remise à plat » avec le nombre de prospects, file figée à l'ouverture, fiches CRM signalées", () => {
  assert.match(jsx, /Remise à plat\{remiseAPlat\.file\.length/);
  assert.match(jsx, /setRemiseAPlatOuverte\(remiseAPlat\)/);
  assert.match(jsx, /fiche\(s\) du CRM Clients en retard ne sont pas dans cette file/);
  assert.match(jsx, /passé\(s\) sans décision : ils restent en retard/);
  assert.match(jsx, /title="Motifs de perte"/);
});

// ── Garde-fous (exemples issus des tests, données fictives) ──

ok("31 jours max : +1 mois toujours possible (au plus 31 j) ; au-delà refusé sauf long terme ; appels existants inchangés", () => {
  assert.equal(S.JOURS_MAX_SUITE, 31);
  assert.equal(S.dateMaxSuite(JOUR), "2027-01-15");
  const suite = (d) => ({ prochaine_action: "Appeler", date_prochaine_action: d });
  assert.equal(S.validerSuite(suite("2027-01-15"), JOUR).ok, true);
  const loin = S.validerSuite(suite("2027-01-16"), JOUR);
  assert.equal(loin.ok, false);
  assert.match(loin.erreur, /plus de 31 jours/);
  assert.match(loin.erreur, /Prospect long terme/);
  assert.equal(S.validerSuite(suite("2027-06-01"), JOUR, { longTerme: true }).ok, true);
  assert.equal(S.validerSuite(suite("2026-12-14"), JOUR, { longTerme: true }).ok, false, "long terme n'autorise pas une date passée");
  assert.equal(S.validerSuite(suite("2030-01-01")).ok, true, "sans jour : pas de borne (comme avant)");
  // « +1 mois » ne dépasse jamais 31 jours, quel que soit le jour de départ.
  for (let i = 0; i < 400; i++) {
    const j = S.ajouterJours("2026-01-01", i);
    assert.equal(S.validerSuite(suite(S.dateReport(j, "1m")), j).ok, true, `+1 mois depuis ${j}`);
  }
  // Une suite lointaine existante n'est pas un retard (pas dans la remise à plat).
  assert.equal(S.suiteAJour(suite("2027-06-01"), JOUR), true);
  assert.equal(S.depasseHorizon("2027-01-16", JOUR), true);
  assert.equal(S.depasseHorizon("2027-01-16", JOUR, { longTerme: true }), false);
  assert.equal(S.depasseHorizon("", JOUR), false);
});

ok("prospect long terme : justification obligatoire ; date d'origine conservée ; décoché = effacé", () => {
  assert.equal(S.validerLongTerme({ coche: false }).ok, true);
  assert.equal(S.validerLongTerme({ coche: true, justification: "  " }).ok, false);
  assert.equal(S.validerLongTerme({ coche: true, justification: "Projet 2028" }).ok, true);
  assert.deepEqual(S.longTermeAEcrire(null, { coche: true, justification: " Projet 2028 " }, JOUR), { justification: "Projet 2028", depuis: JOUR });
  assert.deepEqual(S.longTermeAEcrire({ justification: "Vente résidence", depuis: "2026-10-01" }, { coche: true, justification: "Vente résidence" }, JOUR),
    { justification: "Vente résidence", depuis: "2026-10-01" });
  assert.equal(S.longTermeAEcrire({ justification: "x", depuis: "2026-10-01" }, { coche: false }, JOUR), null);
  assert.equal(S.estLongTerme({ suivi: { long_terme: { justification: "Projet 2028", depuis: JOUR } } }), true);
  assert.equal(S.estLongTerme({ suivi: { long_terme: null } }), false);
  assert.equal(S.estLongTerme(null), false);
  const sansJustif = S.validerSuiteEtLongTerme({ prochaine_action: "Appeler", date_prochaine_action: "2027-06-01", long_terme: true, justification_long_terme: "" }, JOUR);
  assert.equal(sansJustif.ok, false);
  assert.match(sansJustif.erreur, /long terme/);
  assert.equal(S.validerSuiteEtLongTerme({ prochaine_action: "Appeler", date_prochaine_action: "2027-06-01", long_terme: true, justification_long_terme: "Projet 2028" }, JOUR).ok, true);
  assert.equal(S.validerSuiteEtLongTerme({ prochaine_action: "Appeler", date_prochaine_action: "2027-06-01" }, JOUR).ok, false);
});

ok("reports sans échange : compteur lu dans donnees.suivi ; 3e report refusé avec la raison", () => {
  assert.equal(S.MAX_REPORTS_SANS_ECHANGE, 2);
  assert.equal(S.reportsSansEchange(null), 0);
  assert.equal(S.reportsSansEchange({ suivi: { reports_sans_echange: "x" } }), 0);
  assert.equal(S.reportsSansEchange({ suivi: { reports_sans_echange: 1 } }), 1);
  assert.equal(S.reportAutorise({ suivi: { reports_sans_echange: 1 } }).ok, true);
  const bloque = S.reportAutorise({ suivi: { reports_sans_echange: 2 } });
  assert.equal(bloque.ok, false);
  assert.equal(bloque.raison, "2 reports sans échange : note un échange, change l'étape ou classe perdu");
  assert.equal(S.libelleReports({ suivi: { reports_sans_echange: 2 } }), "Reporté 2 fois sans échange");
  assert.equal(S.libelleReports({}), null);
});

ok("report dans la fiche : date repoussée plus tard, même étape, prospect actif ; pas une première date ni un changement d'étape", () => {
  const avant = { statut: "contact", date_prochaine_action: "2026-12-10" };
  assert.equal(S.estUnReport(avant, { statut: "contact", date_prochaine_action: "2026-12-20" }), true);
  assert.equal(S.estUnReport(avant, { statut: "contact", date_prochaine_action: "2026-12-05" }), false, "avancer n'est pas reporter");
  assert.equal(S.estUnReport(avant, { statut: "contact", date_prochaine_action: "2026-12-10" }), false);
  assert.equal(S.estUnReport(avant, { statut: "rdv", date_prochaine_action: "2026-12-20" }), false, "changement d'étape");
  assert.equal(S.estUnReport({ statut: "contact", date_prochaine_action: null }, { statut: "contact", date_prochaine_action: "2026-12-20" }), false);
  assert.equal(S.estUnReport({ statut: "perdu", date_prochaine_action: "2026-12-10" }, { statut: "perdu", date_prochaine_action: "2026-12-20" }), false);
});

ok("« Fait » : résultat obligatoire ; échange / RDV / pas intéressé / autre remettent à 0 ; répondeur compte comme un report", () => {
  assert.deepEqual(S.RESULTATS_FAIT.map((r) => r.label), ["Répondeur / pas de réponse", "Échange", "RDV pris", "Pas intéressé", "Autre"]);
  const d1 = { suivi: { reports_sans_echange: 1 } };
  const d2 = { suivi: { reports_sans_echange: 2 } };
  assert.equal(S.validerFait({}, d1).ok, false);
  assert.match(S.validerFait({ resultat: "inconnu" }, d1).erreur, /résultat/);
  for (const id of ["echange", "rdv", "pas_interesse", "autre"]) {
    const f = S.validerFait({ resultat: id }, d2);
    assert.equal(f.ok, true, id);
    assert.equal(f.reports, 0, id);
  }
  assert.equal(S.validerFait({ resultat: "rdv" }, d2).resultat, "RDV pris");
  const rep1 = S.validerFait({ resultat: "repondeur" }, d1);
  assert.equal(rep1.ok, true);
  assert.equal(rep1.reports, 2);
  assert.equal(rep1.resultat, "Répondeur / pas de réponse");
  assert.equal(S.validerFait({ resultat: "repondeur" }, d2).ok, false, "3e report déguisé en répondeur");
  const repEtape = S.validerFait({ resultat: "repondeur", changementEtape: true }, d2);
  assert.equal(repEtape.ok, true, "changer d'étape est une décision");
  assert.equal(repEtape.reports, 0);
});

ok("donnees : seules les clés de suivi données sont remplacées, le reste est conservé", () => {
  const d = { fluidify: { icp: "A" }, suivi: { prochain_point_etape: "Banque", reports_sans_echange: 1 } };
  const r = S.donneesAvecSuivi(d, { reports_sans_echange: 2 });
  assert.deepEqual(r, { fluidify: { icp: "A" }, suivi: { prochain_point_etape: "Banque", reports_sans_echange: 2 } });
  assert.deepEqual(d.suivi.reports_sans_echange, 1, "pas de modification en place");
  assert.deepEqual(S.donneesAvecSuivi(null, { reports_sans_echange: 0 }), { suivi: { reports_sans_echange: 0 } });
});

ok("page : garde-fous branchés (reports, 31 jours, long terme, résultat, donnees relues avant écriture)", () => {
  // Remise à plat : boutons Reporter grisés avec la raison visible, compteur affiché.
  assert.match(jsx, /disabled=\{envoi \|\| !p\.prochaine_action \|\| !report\.ok\}/);
  assert.match(jsx, /Report impossible : \{report\.raison\}/);
  assert.match(jsx, /libelleReports\(p\.donnees\)/);
  // « Fait » : résultat obligatoire, « Pas intéressé » propose « Classer perdu ».
  assert.match(jsx, /RESULTATS_FAIT\.map/);
  assert.match(jsx, /resultat === "pas_interesse"/);
  assert.match(jsx, /validerFait\(\{ resultat: resultatId, changementEtape: changement \}, lu\.donnees\)/);
  assert.match(jsx, /resultat: f\.resultat,/);
  // Champs date bornés à 31 jours (attribut max) et case « Prospect long terme ».
  assert.match(jsx, /max=\{valeur\.long_terme \? undefined : dateMaxSuite\(jour\)\}/);
  assert.match(jsx, /max=\{form\.long_terme \? undefined : dateMaxSuite\(todayIso\(\)\)\}/);
  assert.match(jsx, /Prospect long terme \(prochaine action à plus de 31 jours\)/);
  assert.match(jsx, /validerSuiteEtLongTerme\(suite, jour\)/);
  // Compteur : +1 au report (remise à plat, fiche) ; 0 à l'échange et au changement d'étape.
  assert.match(jsx, /reportsSansEchange\(lu\.donnees\) \+ 1/);
  assert.match(jsx, /estUnReport\(selected, payload\)/);
  assert.match(jsx, /Date de la prochaine action non repoussée : \$\{autorise\.raison\}/);
  assert.match(jsx, /\{ \.\.\.\(options\.suivi \|\| \{\}\), reports_sans_echange: 0 \}/);
  assert.equal((jsx.match(/reports_sans_echange: 0/g) || []).length, 2, "échange noté + changement d'étape");
  // donnees relu en base avant chaque écriture du suivi.
  assert.match(jsx, /select\("donnees"\)\.eq\("id", prospectId\)\.single\(\)/);
  assert.ok((jsx.match(/await lireDonnees\(/g) || []).length >= 5);
});

ok("entrée dans le journal des mises à jour (garde-fous), en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : garde-fous contre les relances repoussées sans rien faire");
  assert.ok(i > 0);
  assert.ok(i < j.indexOf("CRM Clients : Fluidify n'est plus proposé"), "en tête du journal");
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.match(e, /31 jours/);
  assert.ok(!/\.mjs|supabase|policy|donnees|reports_sans_echange/i.test(e), "langage métier");
});

ok("entrée dans le journal des mises à jour, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : remise à plat des retards");
  assert.ok(i > 0);
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|supabase|policy|raison_perte/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
