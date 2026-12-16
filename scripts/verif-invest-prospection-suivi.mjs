// scripts/verif-invest-prospection-suivi.mjs — Prospection : motif de perte
// obligatoire, prochaine action obligatoire, remise à plat des retards,
// garde-fous (31 jours max sauf long terme, 3e report sans échange refusé,
// résultat obligatoire pour « Fait »), écran « À mettre à jour » des
// commerciaux (seuls leurs prospects, aucun effet pour les autres rôles),
// « Ma journée » et saisie rapide d'un appel.
// Exemples issus des tests, données fictives ; aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const S = await import("../src/Invest/prospectionSuivi.mjs");
const jsx = lire("src/Invest/Prospection.jsx");
// Depuis la tâche 5a du projet invest-mobile, les enregistrements (fiche, appel,
// changement d'étape) ne sont plus écrits dans la page : règles dans le module
// pur prospectionSaisie.mjs, écritures dans prospectionEnregistrements.js. Les
// mêmes vérifications se font donc à ce nouvel endroit, et la page doit y passer.
const saisie = lire("src/Invest/prospectionSaisie.mjs");
const enreg = lire("src/Invest/prospectionEnregistrements.js");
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
  // Le module vit dans _partage (partagé avec la fonction Edge invest-rappel-matin) ;
  // src/Invest/prospectionSuivi.mjs n'en est que la façade.
  const src = lire("supabase/functions/_partage/prospectionSuivi.mjs").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/supabase|new Date\(\)|Date\.now|^\s*import\b/m.test(src));
  assert.match(lire("src/Invest/prospectionSuivi.mjs"), /export \* from "\.\.\/\.\.\/supabase\/functions\/_partage\/prospectionSuivi\.mjs"/);
  assert.match(lire("src/Invest/prospectionSuivi.js"), /export \* from "\.\/prospectionSuivi\.mjs"/);
});

ok("page : « Perdu » passe par la fenêtre du motif, une étape active par « Et ensuite ? »", () => {
  assert.match(jsx, /if \(newStatus === "perdu"\) \{ setDemandePerte\(\{ prospect \}\); return; \}/);
  assert.match(jsx, /if \(estActif\(newStatus\)\) \{ setDemandeSuite\(\{ prospect, nouveauStatut: newStatus \}\); return; \}/);
  assert.match(jsx, /raison_perte: raison, date_perte: jourSuivi, prochaine_action: null, date_prochaine_action: null/);
  // Fenêtre du motif : la page passe par classerPerduProspect, qui écrit les mêmes champs.
  assert.match(jsx, /const r = await classerPerduProspect\(contexteSuivi\(\),\s*\{ prospect: prospects\.find\(\(p\) => p\.id === d\.prospect\.id\), raison, apresAppel: d\.apresAppel \|\| null \}/);
  assert.match(jsx, /const contexteSuivi = \(\) => \(\{ supabase, profil, jour: jourSuivi, /);
  assert.match(saisie, /extra: \{ raison_perte: raison, date_perte: jour, prochaine_action: null, date_prochaine_action: null \}/);
  assert.match(enreg, /const c = classementPerdu\(\{ raison, jour: jourDe\(ctx\), apresAppel \}\);\s*return appliquerStatutProspect\(ctx, \{ prospect, nouveauStatut: "perdu", extra: c\.extra, resumeExtra: c\.resumeExtra, options: c\.options \}, ui\);/);
  assert.match(jsx, /<FenetrePerte /);
  assert.match(jsx, /<FenetreEtEnsuite /);
});

ok("page : un échange avec un prospect actif exige une suite à jour ; un nouveau prospect actif aussi", () => {
  assert.match(jsx, /!isAssignedTask && !selected\._depuisCrm && estActif\(selected\.statut\)/);
  // Nouveau prospect : contrôle dans controlerFiche (module pur), appelé par
  // enregistrerFicheProspect, seul chemin d'enregistrement de la fiche.
  assert.match(saisie, /if \(isNew && estActif\(payload\.statut\)\)/);
  assert.match(enreg, /const controle = controlerFiche\(\{ form, payload, isNew, jour: jourDe\(ctx\) \}\);\s*if \(!controle\.ok\) return \{ erreur: controle\.erreur \};/);
  assert.match(jsx, /const r = await enregistrerFicheProspect\(\{ supabase, profil \}, \{ form, fiche: selected \}, \{/);
  assert.ok(!/\.from\("invest_prospects"\)\s*\.insert\(payload\)/.test(jsx), "la page ne crée plus de prospect elle-même");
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
  assert.match(enreg, /validerFait\(\{ resultat: resultatId, changementEtape: changement \}, lu\.donnees\)/);
  assert.match(enreg, /historiqueSuiteFaite\(\{ prospect, champs, appel, resultat: f\.resultat, resultatId, reports: f\.reports \}\)/);
  assert.match(saisie, /\n    resultat,\n    \.\.\.champs,/, "le résultat est écrit dans l'historique");
  // Champs date bornés à 31 jours (attribut max) et case « Prospect long terme ».
  assert.match(jsx, /max=\{valeur\.long_terme \? undefined : dateMaxSuite\(jour\)\}/);
  assert.match(jsx, /max=\{form\.long_terme \? undefined : dateMaxSuite\(todayIso\(\)\)\}/);
  assert.match(jsx, /Prospect long terme \(prochaine action à plus de 31 jours\)/);
  assert.match(jsx, /validerSuiteEtLongTerme\(suite, jour\)/);
  assert.match(enreg, /const v = validerSuiteEtLongTerme\(suite, jour\);\s*if \(!v\.ok\) return \{ erreur: v\.erreur \};/);
  // Compteur : +1 au report (remise à plat, fiche) ; 0 à l'échange et au changement d'étape.
  assert.match(jsx, /reportsSansEchange\(lu\.donnees\) \+ 1/, "remise à plat");
  assert.match(saisie, /patchSuivi\.reports_sans_echange = reportsSansEchange\(donneesLues\) \+ 1;/, "fiche");
  assert.match(saisie, /estUnReport\(fiche, payload\)/);
  assert.match(saisie, /Date de la prochaine action non repoussée : \$\{autorise\.raison\}/);
  assert.match(jsx, /\{ \.\.\.\(options\.suivi \|\| \{\}\), reports_sans_echange: 0 \}/, "échange noté");
  assert.match(enreg, /\{ \.\.\.\(options\.suivi \|\| \{\}\), reports_sans_echange: 0 \}/, "changement d'étape");
  assert.equal((jsx.match(/reports_sans_echange: 0/g) || []).length, 1, "page : échange noté");
  assert.equal((enreg.match(/reports_sans_echange: 0/g) || []).length, 1, "enregistrements : changement d'étape");
  // donnees relu en base avant chaque écriture du suivi.
  assert.match(enreg, /select\("donnees"\)\.eq\("id", prospectId\)\.single\(\)/);
  assert.match(jsx, /const lireDonnees = \(prospectId\) => lireDonneesProspect\(\{ supabase \}, prospectId\);/);
  assert.equal((jsx.match(/await lireDonnees\(/g) || []).length, 2, "page : report de la remise à plat, échange de la fiche");
  assert.equal((enreg.match(/await lireDonneesProspect\(/g) || []).length, 3, "enregistrements : fiche, changement d'étape, suite faite");
});

// ── Écran « À mettre à jour » des commerciaux (exemples issus des tests, données fictives) ──

const HIER = "2026-12-14";
const PROSPECTS_EQUIPE = [
  { id: "t1", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: HIER },     // 1 jour de retard
  { id: "t2", statut: "rdv", responsable: "TOM FOURMOND", prochaine_action: "", date_prochaine_action: null },              // sans suite
  { id: "t3", statut: "contact", responsable: "Tom", prochaine_action: "Relancer", date_prochaine_action: "2026-11-30" },    // prénom seul
  { id: "t4", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR },    // à jour (aujourd'hui)
  { id: "t5", statut: "perdu", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: "2026-01-01" },
  { id: "t6", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: "2026-10-01", _depuisCrm: true },
  { id: "b1", statut: "contact", responsable: "Benjamin Suaudeau", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
  { id: "b2", statut: "contact", responsable: "BENJAMIN SUAUDEAU", prochaine_action: "Appeler", date_prochaine_action: "2027-01-05" },
  { id: "m1", statut: "contact", responsable: "Matthieu", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
  { id: "x1", statut: "contact", responsable: "", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
  { id: "x2", statut: "contact", responsable: null, prochaine_action: "", date_prochaine_action: null },
  { id: "x3", statut: "contact", responsable: "Tomas Durand", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
];

ok("conseiller responsable : rapprochement sans accents ni majuscules, prénom seul ; même règle que la vue « Par conseiller »", () => {
  assert.equal(S.cleConseiller("  Éloïse   MARTIN "), "eloise martin");
  assert.equal(S.cleConseiller("Matthieu"), "matthieu-fumoleau");
  assert.equal(S.cleConseiller("Matthieu Fumoleau"), "matthieu-fumoleau");
  assert.equal(S.cleConseiller(""), "");
  assert.equal(S.estResponsable("Tom Fourmond", "TOM FOURMOND"), true);
  assert.equal(S.estResponsable("Tom Fourmond", "Tom"), true, "prénom seul");
  assert.equal(S.estResponsable("Tom Fourmond", "Tomas Durand"), false, "début de mot ne suffit pas");
  assert.equal(S.estResponsable("Tom Fourmond", "Benjamin Suaudeau"), false);
  assert.equal(S.estResponsable("Tom Fourmond", ""), false);
  assert.equal(S.estResponsable("Tom Fourmond", null), false);
  assert.equal(S.estResponsable("", "Tom"), false);
  assert.equal(S.estResponsable("Matthieu Fumoleau", "Matthieu"), true);
  // La page utilise ce module pour la clé et pour les colonnes « Par conseiller ».
  assert.match(jsx, /function conseillerKey\(name\) \{\n  return cleConseiller\(name\);\n\}/);
  assert.match(jsx, /const trouver = \(clef\) => colonnes\.find\(\(c\) => memeConseiller\(c\.key, clef\)\)/);
});

ok("file d'un commercial : ses prospects en retard dès le 1er jour ou sans suite ; ni ceux des autres, ni sans responsable, ni fiches du CRM", () => {
  assert.deepEqual(S.fileMiseAJourCommercial(PROSPECTS_EQUIPE, JOUR, "Tom Fourmond").map((p) => p.id), ["t2", "t3", "t1"]);
  assert.deepEqual(S.fileMiseAJourCommercial(PROSPECTS_EQUIPE, JOUR, "Benjamin Suaudeau").map((p) => p.id), ["b1"]);
  assert.deepEqual(S.fileMiseAJourCommercial(PROSPECTS_EQUIPE, JOUR, ""), []);
  assert.deepEqual(S.fileMiseAJourCommercial(null, JOUR, "Tom Fourmond"), []);
  // Seuil : la veille compte, le jour même non.
  assert.deepEqual(S.fileMiseAJourCommercial([{ id: "a", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR }], JOUR, "Tom Fourmond"), []);
  assert.deepEqual(S.fileMiseAJourCommercial([{ id: "a", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: HIER }], JOUR, "Tom Fourmond").map((p) => p.id), ["a"]);
});

ok("l'écran s'ouvre pour un commercial avec une file non vide ; jamais pour admin, direction, conseiller", () => {
  const base = { prospects: PROSPECTS_EQUIPE, jour: JOUR, chargement: "ok" };
  const tom = S.etatMiseAJour({ ...base, role: "commercial", nom: "Tom Fourmond" });
  assert.equal(tom.etat, "a_mettre_a_jour");
  assert.equal(tom.ouvrir, true);
  assert.equal(tom.file.length, 3);
  for (const role of ["admin", "direction", "conseiller", undefined]) {
    for (const chargement of ["ok", "erreur", "en_cours"]) {
      const r = S.etatMiseAJour({ ...base, role, nom: "Tom Fourmond", chargement });
      assert.equal(r.ouvrir, false, `${role} / ${chargement}`);
      assert.equal(r.etat, "non_concerne", `${role} / ${chargement}`);
    }
    assert.equal(S.conduireVersMiseAJour({ role, peutVoirProspection: true, valeurStockee: null, jour: JOUR }), false, `${role} garde sa page d'arrivée`);
  }
  const aJour = S.etatMiseAJour({ ...base, role: "commercial", nom: "Camille Landais" });
  assert.equal(aJour.etat, "a_jour");
  assert.equal(aJour.ouvrir, false);
});

ok("impossibilité visible : liste non chargée ou nom absent = « vérification impossible », jamais « à jour » ; en cours = rien conclu", () => {
  const err = S.etatMiseAJour({ role: "commercial", nom: "Tom Fourmond", prospects: [], jour: JOUR, chargement: "erreur" });
  assert.equal(err.etat, "impossible");
  assert.equal(err.ouvrir, true);
  assert.match(err.raison, /n'a pas pu être chargée/);
  const sansNom = S.etatMiseAJour({ role: "commercial", nom: "  ", prospects: PROSPECTS_EQUIPE, jour: JOUR, chargement: "ok" });
  assert.equal(sansNom.etat, "impossible");
  const attente = S.etatMiseAJour({ role: "commercial", nom: "Tom Fourmond", prospects: [], jour: JOUR, chargement: "en_cours" });
  assert.equal(attente.etat, "en_attente");
  assert.equal(attente.ouvrir, false);
  // La page suit l'état du chargement et affiche l'impossibilité.
  assert.match(jsx, /setChargementListe\("erreur"\)/);
  assert.match(jsx, /setChargementListe\("ok"\)/);
  assert.match(jsx, /chargement: chargementListe/);
  assert.match(jsx, /miseAJourOuverte\?\.etat === "impossible"/);
  assert.match(jsx, /Cela ne veut pas dire que tout est à jour\./);
});

ok("texte de l'écran : nombre de prospects en retard et sans prochaine action", () => {
  const file = S.fileMiseAJourCommercial(PROSPECTS_EQUIPE, JOUR, "Tom Fourmond");
  assert.equal(S.texteMiseAJour(file, JOUR).split(".")[0], "Tu es responsable de 2 prospects en retard et 1 sans prochaine action datée");
  assert.match(S.texteMiseAJour(file.slice(2), JOUR), /^Tu es responsable de 1 prospect en retard\./);
});

ok("« Plus tard » : refermé pour la journée dans la session ; l'arrivée sur la Prospection ne se refait pas ce jour-là", () => {
  assert.equal(S.miseAJourRepoussee(JOUR, JOUR), true);
  assert.equal(S.miseAJourRepoussee(HIER, JOUR), false, "le lendemain, l'écran revient");
  assert.equal(S.miseAJourRepoussee(null, JOUR), false);
  assert.equal(S.conduireVersMiseAJour({ role: "commercial", peutVoirProspection: true, valeurStockee: null, jour: JOUR }), true);
  assert.equal(S.conduireVersMiseAJour({ role: "commercial", peutVoirProspection: true, valeurStockee: JOUR, jour: JOUR }), false);
  assert.equal(S.conduireVersMiseAJour({ role: "commercial", peutVoirProspection: false, valeurStockee: null, jour: JOUR }), false);
});

ok("page : écran en mode « À mettre à jour » sans « Passer », avec « Plus tard » et la mention de la période d'essai", () => {
  assert.match(jsx, /obligatoire = false, explication = ""/);
  assert.match(jsx, /\$\{obligatoire \? "À mettre à jour" : "Remise à plat"\}/);
  assert.match(jsx, /Bientôt, cet écran devra être terminé avant d'accéder à la partie Invest\./);
  // « Passer » n'existe que hors mode obligatoire ; « Plus tard » referme l'écran
  // (période d'essai ; en mode bloquant, tâche 3b, ni l'un ni l'autre).
  assert.match(jsx, /\{bloquant \? null : obligatoire \? \(\s*<button[^>]*onClick=\{onFermer\}[\s\S]*?Plus tard\s*<\/button>\s*\) : \(\s*<button className="inv-btn inv-btn-out" type="button" disabled=\{envoi\} onClick=\{\(\) => suivant\("passes"\)\}/);
  assert.equal((jsx.match(/suivant\("passes"\)/g) || []).length, 1, "un seul bouton « Passer »");
  assert.match(jsx, /<FenetreRemiseAPlat\s+obligatoire\s+explication=\{miseAJourOuverte\.explication\}/);
  assert.match(jsx, /etatMiseAJour\(\{ role: profil\?\.role, nom: profil\?\.nom,/);
  assert.match(jsx, /sessionStorage\.setItem\(CLE_MISE_A_JOUR_PLUS_TARD, jourSuivi\)/);
  // Ouverture de la partie Invest : un commercial est conduit sur la Prospection ; aucune page fermée.
  const page = lire("src/Invest/PageInvest.jsx");
  assert.match(page, /import \{ conduireVersMiseAJour, CLE_MISE_A_JOUR_PLUS_TARD \} from "\.\/prospectionSuivi\.js"/);
  assert.match(page, /conduireVersMiseAJour\(\{ role, peutVoirProspection: canSee\("prospection"\)/);
  assert.match(page, /setPage\("prospection"\);/);
});

// ── Tâche 4 : « Ma journée » et saisie rapide d'un appel ──
// Exemples issus des tests, données fictives.

const DEMAIN = "2026-12-16";
const PROSPECTS_JOURNEE = [
  { id: "j1", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR, _score: 40 },
  { id: "j2", statut: "rdv", responsable: "TOM FOURMOND", prochaine_action: "Préparer le RDV", date_prochaine_action: "2026-12-20", date_rdv: `${JOUR}T14:00:00`, _score: 80 }, // RDV du jour
  { id: "j3", statut: "contact", responsable: "Tom", prochaine_action: "Appeler", date_prochaine_action: HIER, _score: 10 },           // en retard
  { id: "j4", statut: "proposition", responsable: "Tom Fourmond", prochaine_action: "Relancer", date_prochaine_action: "2026-12-22", _score: 90 }, // J+7 : à venir
  { id: "j5", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: "2026-12-23", _score: 99 },  // J+8 : hors fenêtre
  { id: "j6", statut: "nouveau", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: DEMAIN, _score: 20 },
  { id: "j7", statut: "relance", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: "2026-12-30", date_rdv: "2026-12-17", _score: 30 }, // RDV dans 2 jours
  { id: "j8", statut: "perdu", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR, _score: 0 },
  { id: "j9", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR, _depuisCrm: true },
  { id: "j10", statut: "contact", responsable: "Benjamin Suaudeau", prochaine_action: "Appeler", date_prochaine_action: JOUR, _score: 50 },
  { id: "j11", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: JOUR, _score: 40 },
  { id: "j12", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "", date_prochaine_action: null, _score: 60 },        // sans suite
];
const score = (p) => p._score;
const ids = (j) => Object.fromEntries(j.blocs.map((b) => [b.id, b.lignes.map((l) => l.prospect.id)]));

ok("Ma journée : seuls les prospects actifs du conseiller, en trois blocs (En retard, Aujourd'hui, À venir 7 jours)", () => {
  const j = S.journeeConseiller({ prospects: PROSPECTS_JOURNEE, jour: JOUR, nom: "Tom Fourmond", chargement: "ok", score });
  assert.equal(j.etat, "ok");
  assert.deepEqual(j.blocs.map((b) => b.titre), ["En retard", "Aujourd'hui", "À venir (7 jours)"]);
  const b = ids(j);
  assert.deepEqual(b.retard, ["j12", "j3"], "score décroissant (sans suite 60 avant retard 10)");
  assert.deepEqual(b.aujourdhui, ["j2", "j1", "j11"], "RDV du jour inclus ; score décroissant, égalité par identifiant");
  assert.deepEqual(b.a_venir, ["j6", "j7", "j4"], "date la plus proche (action ou RDV) d'abord ; J+8 exclu");
  assert.equal(j.actifsAMonNom, 9, "perdu, fiche CRM et prospects de Benjamin exclus ; J+8 compté (actif) mais hors blocs");
  assert.equal(j.crmAMonNom, 1, "fiche du CRM Clients comptée à part");
  const ligneRdv = j.blocs[1].lignes[0];
  assert.equal(ligneRdv.rdvDuJour, true);
  assert.equal(j.blocs[0].lignes[1].retard, 1);
});

ok("Ma journée : tri des retards à score égal — sans date d'abord, puis le plus ancien ; sans score, ordre par date/identifiant", () => {
  const ps = [
    { id: "a", statut: "contact", responsable: "Tom", prochaine_action: "Appeler", date_prochaine_action: HIER },
    { id: "b", statut: "contact", responsable: "Tom", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
    { id: "c", statut: "contact", responsable: "Tom", prochaine_action: "", date_prochaine_action: null },
  ];
  assert.deepEqual(ids(S.journeeConseiller({ prospects: ps, jour: JOUR, nom: "Tom Fourmond", chargement: "ok" })).retard, ["c", "b", "a"]);
});

ok("Ma journée : états distincts — chargement, liste non chargée, nom absent, aucun prospect, rien de prévu", () => {
  assert.equal(S.journeeConseiller({ prospects: [], jour: JOUR, nom: "Tom", chargement: "en_cours" }).etat, "en_attente");
  const err = S.journeeConseiller({ prospects: [], jour: JOUR, nom: "Tom", chargement: "erreur" });
  assert.equal(err.etat, "impossible");
  assert.equal(err.actifsAMonNom, null, "inconnu, pas 0");
  assert.equal(S.journeeConseiller({ prospects: PROSPECTS_JOURNEE, jour: JOUR, nom: "  ", chargement: "ok" }).etat, "impossible");
  const aucun = S.journeeConseiller({ prospects: PROSPECTS_JOURNEE, jour: JOUR, nom: "Camille Martin", chargement: "ok" });
  assert.equal(aucun.etat, "aucun_prospect");
  assert.equal(aucun.actifsAMonNom, 0);
  const loin = [{ id: "z", statut: "contact", responsable: "Benjamin Suaudeau", prochaine_action: "Appeler", date_prochaine_action: "2027-01-05" }];
  assert.equal(S.journeeConseiller({ prospects: loin, jour: JOUR, nom: "Benjamin Suaudeau", chargement: "ok" }).etat, "rien_de_prevu");
  // Page : les quatre messages existent et sont distincts.
  assert.match(jsx, /Chargement de la liste des prospects…/);
  assert.match(jsx, /Impossible d'afficher la journée : \{journee\.raison\}\./);
  assert.match(jsx, /Cela ne veut pas dire qu'il n'y a rien à faire\./);
  assert.match(jsx, /Aucun prospect \{aQui\}\./);
  assert.match(jsx, /const aQui = autrePersonne \? `au nom de \$\{nomAffiche\}` : "à ton nom";/);
});

ok("Ma journée : vue par défaut du commercial ; sélecteur de conseiller pour admin et direction seulement", () => {
  assert.equal(S.vueParDefaut("commercial"), "journee");
  for (const r of ["admin", "direction", "conseiller", undefined]) assert.equal(S.vueParDefaut(r), "pipeline", String(r));
  assert.equal(S.peutChoisirConseillerJournee("admin"), true);
  assert.equal(S.peutChoisirConseillerJournee("direction"), true);
  assert.equal(S.peutChoisirConseillerJournee("commercial"), false);
  assert.equal(S.peutChoisirConseillerJournee("conseiller"), false);
  assert.match(jsx, /useState\(\(\) => vueParDefaut\(profil\?\.role\)\)/);
  assert.match(jsx, /label="Ma journée"/);
  assert.match(jsx, /journeeConseiller\(\{ prospects, jour: jourSuivi, nom: nomJournee, chargement: chargementListe, score: priorityScore \}\)/);
  assert.match(jsx, /href=\{`tel:\$\{p\.telephone\}`\}/);
});

ok("Appelé : propositions après l'appel — RDV pris avant l'étape RDV propose le passage en RDV ; Pas intéressé propose Classer perdu", () => {
  assert.deepEqual(S.propositionsApresAppel("rdv", "contact"), { passerEnRdv: true, classerPerdu: false });
  assert.deepEqual(S.propositionsApresAppel("rdv", "relance_2"), { passerEnRdv: true, classerPerdu: false });
  assert.deepEqual(S.propositionsApresAppel("rdv", "proposition"), { passerEnRdv: false, classerPerdu: false }, "pas de retour en arrière");
  assert.deepEqual(S.propositionsApresAppel("pas_interesse", "contact"), { passerEnRdv: false, classerPerdu: true });
  assert.deepEqual(S.propositionsApresAppel("echange", "contact"), { passerEnRdv: false, classerPerdu: false });
});

ok("Appelé : résultat obligatoire, suite datée (31 jours max sauf long terme), répondeur = report refusé au 3e", () => {
  const suite = { prochaine_action: "Rappeler", date_prochaine_action: DEMAIN };
  assert.equal(S.validerAppel({ resultat: "", suite }, {}, JOUR).ok, false);
  assert.equal(S.validerAppel({ resultat: "echange", suite: { prochaine_action: "", date_prochaine_action: DEMAIN } }, {}, JOUR).ok, false);
  assert.equal(S.validerAppel({ resultat: "echange", suite: { ...suite, date_prochaine_action: "2027-02-01" } }, {}, JOUR).erreur, S.MESSAGE_TROP_LOIN);
  assert.equal(S.validerAppel({ resultat: "echange", suite }, {}, JOUR).ok, true);
  const deuxReports = { suivi: { reports_sans_echange: 2 } };
  assert.match(S.validerAppel({ resultat: "repondeur", suite }, deuxReports, JOUR).erreur, /^Répondeur : 2 reports sans échange/);
  assert.equal(S.validerAppel({ resultat: "repondeur", suite, changementEtape: true }, deuxReports, JOUR).ok, true);
  assert.equal(S.resumeAppel("Échange", "  intéressé par Lyon "), "Appel · résultat : Échange · note : intéressé par Lyon");
  assert.equal(S.resumeAppel("Répondeur / pas de réponse", ""), "Appel · résultat : Répondeur / pas de réponse");
});

ok("Appelé : enregistrement par le chemin existant (faitSuite → compteur de reports, appliquerStatut pour l'étape), historique « appel », erreur affichée", () => {
  assert.match(jsx, /const faitSuite = async \(prospect, suite, nouveauStatut, resultatId, options = \{\}\) => \{/);
  // faitSuite et « Appelé » passent tous deux par enregistrerSuiteFaite (une seule écriture).
  assert.match(jsx, /return retourSuite\(await enregistrerSuiteFaite\(contexteSuivi\(\), \{ prospect, suite, nouveauStatut, resultatId, options \}, ecranSuite\(prospect\)\)\);/);
  assert.match(jsx, /const r = retourSuite\(await enregistrerAppelProspect\(contexteSuivi\(\), \{ prospect: p, resultat, note, suite, nouveauStatut \}, ecranSuite\(p\)\)\);/);
  assert.match(enreg, /return enregistrerSuiteFaite\(ctx, \{ prospect, suite, nouveauStatut, resultatId: resultat, options: \{ appel: \{ note \} \} \}, ui\);/);
  assert.match(saisie, /type_action: appel \? "appel" : "note"/);
  assert.match(saisie, /typeHistorique: "appel"/);
  assert.match(saisie, /type_action: options\.typeHistorique \|\| "changement statut"/);
  // Changement d'étape pendant un appel : par appliquerStatutProspect, sur la ligne à jour de l'écran.
  assert.match(enreg, /return appliquerStatutProspect\(ctx, \{\s*prospect: ctx\.trouverProspect \? ctx\.trouverProspect\(prospect\.id\) : prospect,/);
  assert.match(jsx, /trouverProspect: \(id\) => prospects\.find\(\(p\) => p\.id === id\)/);
  assert.match(jsx, /nouveauStatut: changement \? "rdv" : null/);
  assert.match(jsx, /setDemandePerte\(\{ prospect: p, apresAppel: \{ resultat, note \} \}\)/);
  assert.match(jsx, /validerAppel\(\{ resultat, suite, changementEtape: changement \}, p\.donnees, jour\)/);
  assert.match(jsx, /if \(r && r\.erreur\) setErreur\(r\.erreur\);\s*\};\s*const gros/);
  // Une seule écriture du compteur pour « Fait » : pas de chemin parallèle.
  assert.equal((enreg.match(/validerFait\(\{ resultat: resultatId/g) || []).length, 1);
  assert.equal((jsx.match(/validerFait\(\{ resultat: resultatId/g) || []).length, 0, "la page ne refait pas le contrôle à part");
});

ok("entrée dans le journal des mises à jour (Ma journée), en tête, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : « Ma journée » et saisie rapide d'un appel");
  assert.ok(i > 0);
  assert.ok(i < j.indexOf("Prospection : écran « À mettre à jour » pour les commerciaux"), "en tête du journal");
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.match(e, /Appelé/);
  assert.ok(!/\.mjs|supabase|policy|faitSuite|commercial"/i.test(e), "langage métier");
});

ok("entrée dans le journal des mises à jour (écran « À mettre à jour »), en tête, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : écran « À mettre à jour » pour les commerciaux");
  assert.ok(i > 0);
  assert.ok(i < j.indexOf("Prospection : garde-fous contre les relances repoussées sans rien faire"), "en tête du journal");
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.match(e, /Plus tard/);
  assert.ok(!/\.mjs|supabase|policy|sessionStorage|commercial"/i.test(e), "langage métier");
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
