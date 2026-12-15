// scripts/verif-invest-prospection-suivi.mjs — Prospection : motif de perte
// obligatoire, prochaine action obligatoire, remise à plat des retards.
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

ok("entrée dans le journal des mises à jour, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : remise à plat des retards");
  assert.ok(i > 0);
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|supabase|policy|raison_perte/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
