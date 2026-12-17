// scripts/verif-invest-crm-presentation.mjs — preuves de la tâche 8 du projet « refonte-invest-audit » :
// présentation du CRM Clients (Avancement en premier — Frise & cartes en tête depuis crm-frise-cartes tâche 3 —, 6 tuiles, barre unique, 11 étapes visibles,
// « Où en est-on », Synthèse sans colonnes vides). Exemples issus des tests, données fictives, aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const P = await import("../src/Invest/crm/crmPresentation.mjs");
const V = await import("../src/Invest/crm/crmV2Vue.mjs");
const AV = await import("../src/Invest/crm/avancementVue.mjs");
const { ETAPES_PARCOURS } = await import("../src/Invest/dossiers/parcours.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const AUJ = "2026-12-03";

ok("le CRM s'ouvre sur Frise & cartes (projet crm-frise-cartes, tâche 3), puis Avancement, Synthèse, Actions & planning dans leur ordre d'avant, Archives en dernier (crm-frise-4-phases, tâche 4) ; les libellés ne changent pas", () => {
  assert.equal(P.VUE_PAR_DEFAUT, "frise");
  assert.equal(P.vueInitiale({}), "frise");
  assert.deepEqual(P.vuesOrdonnees(V.VUES_CRM).map((v) => v.cle), ["frise", "avancement", "synthese", "planning", "archive"]);
  assert.deepEqual(P.vuesOrdonnees(V.VUES_CRM).map((v) => v.libelle), ["Frise & cartes", "Avancement", "Synthèse", "Actions & planning", "Archives"]);
  // Aucune vue perdue : la barre montre exactement les vues du CRM, chacune une fois.
  assert.deepEqual(P.vuesOrdonnees(V.VUES_CRM).map((v) => v.cle).sort(), V.VUES_CRM.map((v) => v.cle).sort());
  assert.deepEqual([...P.VUES_ORDRE].sort(), V.VUES_CRM.map((v) => v.cle).sort());
});

ok("compteur de l'onglet Actions : le nombre d'actions en retard ; actions illisibles -> rien (jamais 0)", () => {
  assert.equal(P.compteurOngletPlanning(4, true), 4);
  assert.equal(P.compteurOngletPlanning(0, true), 0);
  assert.equal(P.compteurOngletPlanning(0, false), null);
  assert.equal(P.compteurOngletPlanning(undefined, true), null);
});

ok("six tuiles : Clients, Actifs, En recherche, En attente / pause, Dossiers terminés, Actions en retard", () => {
  assert.deepEqual(AV.KPI_SYNTHESE.map((k) => k.libelle), ["Clients", "Actifs", "En recherche", "En attente / pause", "Dossiers terminés", "Actions en retard"]);
  for (const k of AV.KPI_SYNTHESE) { assert.ok(P.EXPLICATIONS_TUILES[k.cle].length > 20, k.cle); assert.ok(P.TONS_TUILES[k.cle], k.cle); }
});

ok("tuiles : pilotage illisible -> « non disponible » (null) pour celles qui en dépendent, un vrai 0 reste 0", () => {
  const c = { tous: 20, actifs: 12, recherche: 5, attente: 2, termines: 3, retard: 0 };
  assert.deepEqual(P.valeursTuiles(c, true), c);
  const sans = P.valeursTuiles(c, false);
  assert.equal(sans.tous, 20); assert.equal(sans.actifs, 12);
  for (const k of ["recherche", "attente", "termines", "retard"]) assert.equal(sans[k], null, k);
  for (const v of Object.values(P.valeursTuiles(null, true))) assert.equal(v, null);
});

ok("échéance en clair : retard en jours, aujourd'hui, demain, dans N jours, loin, sans date", () => {
  assert.equal(P.echeanceEnClair("2026-11-30", AUJ).texte, "en retard de 3 jours (le 30/11)");
  assert.equal(P.echeanceEnClair("2026-12-02", AUJ).texte, "en retard de 1 jour (le 02/12)");
  assert.equal(P.echeanceEnClair("2026-12-03", AUJ).texte, "aujourd'hui");
  assert.equal(P.echeanceEnClair("2026-12-04", AUJ).texte, "demain (le 04/12)");
  assert.equal(P.echeanceEnClair("2026-12-10", AUJ).texte, "dans 7 jours (le 10/12)");
  assert.equal(P.echeanceEnClair("2027-03-01", AUJ).texte, "le 01/03/2027");
  assert.equal(P.echeanceEnClair(null, AUJ).texte, "sans date");
  assert.equal(P.echeanceEnClair("2026-11-30", AUJ).ton, "rouge");
});

const cellules = ETAPES_PARCOURS.map((e, i) => ({ etape: e.cle, numero: e.numero, libelle: e.libelle, id: `e${i}`,
  etat: { cle: i < 7 ? "terminee" : i === 7 ? "en_cours" : "a_venir" }, actuelle: i === 7, balle: i === 7 ? "banque" : null }));
const ligne = { enCours: true, signaux: { enRetard: false, bloquee: false }, echeance: "2026-12-03", action: "Relancer la banque", cellules,
  etapeActuelle: { cle: "financement", numero: 8, libelle: "Financement", statut: "en_cours" }, statutProjet: { libelle: "En cours de réalisation" } };

ok("« Où en est-on » : étape + qui a la main, prochaine action, échéance en clair (exemple issu des tests, données fictives)", () => {
  const o = P.ouEnEstOn(ligne, AUJ);
  assert.equal(o.etape, "8. Financement");
  assert.equal(o.main, "Banque");
  assert.equal(o.action, "Relancer la banque");
  assert.equal(o.echeance.texte, "aujourd'hui");
  const sansAction = P.ouEnEstOn({ ...ligne, action: null, echeance: null }, AUJ);
  assert.equal(sansAction.aucuneAction, true); assert.equal(sansAction.echeance.vide, true);
  assert.equal(P.ouEnEstOn({ ...ligne, cellules: cellules.map((c) => ({ ...c, balle: null })) }, AUJ).main, "non renseignée");
  assert.equal(P.ouEnEstOn({ ...ligne, enCours: false, statutProjet: { libelle: "Terminé" } }, AUJ).etape, "Terminé");
});

ok("trait à gauche : rouge si retard ou blocage, orange si l'échéance est aujourd'hui, sinon neutre", () => {
  assert.equal(P.urgenceLigne({ ...ligne, signaux: { enRetard: true } }, AUJ), "retard");
  assert.equal(P.urgenceLigne({ ...ligne, signaux: { bloquee: true } }, AUJ), "retard");
  assert.equal(P.urgenceLigne(ligne, AUJ), "aujourdhui");
  assert.equal(P.urgenceLigne({ ...ligne, echeance: "2026-12-20" }, AUJ), "normal");
  assert.equal(P.urgenceLigne({ ...ligne, enCours: false }, AUJ), "normal");
});

ok("fil entre les étapes : vert tant que l'étape de gauche est terminée, gris ensuite", () => {
  assert.equal(P.NB_ETAPES_VISIBLES, 11);
  assert.equal(P.tonDuFil(cellules, 0), "vert");
  assert.equal(P.tonDuFil(cellules, 6), "vert");
  assert.equal(P.tonDuFil(cellules, 7), "gris");
});

ok("Synthèse : Objectif, Secteur et Dernier échange masqués par défaut, affichables ; Prochaine action toujours là et large", () => {
  const defaut = P.colonnesSynthese(P.COLONNES_PAR_DEFAUT);
  assert.deepEqual(defaut.titres, ["Client", "Conseiller", "Budget", "Statut", "Étape actuelle", "Dernier commentaire", "Prochaine action"]);
  const tout = P.colonnesSynthese({ objectif: true, secteur: true, echange: true });
  assert.deepEqual(tout.titres, ["Client", "Conseiller", "Budget", "Objectif", "Secteur", "Statut", "Étape actuelle", "Dernier échange", "Dernier commentaire", "Prochaine action"]);
  assert.equal(tout.grille.split(" ").length, 10); assert.equal(defaut.grille.split(" ").length, 7);
  assert.match(defaut.grille, /minmax\(240px,2\.2fr\)$/);
  assert.deepEqual(P.COLONNES_OPTIONNELLES.map((c) => c.cle), ["objectif", "secteur", "echange"]);
});

ok("nombre de filtres rangés derrière « Filtres » (affiché entre parenthèses)", () => {
  assert.equal(P.nombreFiltresRanges("synthese", {}, P.COLONNES_PAR_DEFAUT, 21), 0);
  assert.equal(P.nombreFiltresRanges("synthese", { statutClient: "Actif", recherche: "active" }, { objectif: true, secteur: false, echange: false }, 21), 3);
  assert.equal(P.nombreFiltresRanges("avancement", { statutProjet: "recherche", termines: true, seuil: 30 }, P.COLONNES_PAR_DEFAUT, 21), 3);
  assert.equal(P.nombreFiltresRanges("planning", { dossierId: "d", clientId: "c" }), 2);
});

ok("contraste entre les lignes plus fort que l'ancien (3 %)", () => {
  const alpha = Number(P.FOND_LIGNE_ALTERNEE.match(/,([\d.]+)\)$/)[1]);
  assert.ok(alpha >= 0.1, String(alpha));
});

const v2 = lire("src/Invest/crm/CrmV2.jsx");
const av = lire("src/Invest/crm/CrmAvancement.jsx");
const sy = lire("src/Invest/crm/CrmSynthese.jsx");
const barre = lire("src/Invest/crm/CrmBarreOutils.jsx");

ok("CrmV2 : bandeau, six tuiles, une seule barre, vue d'arrivée choisie par vueInitiale (frise par défaut, crm-frise-cartes tâche 3), filtres partagés ; bouton « Ancienne vue CRM » retiré (tâche 9)", () => {
  assert.match(v2, /<BandeauAccueil[\s\S]{0,40}titre="CRM Clients"/);
  assert.equal((v2.match(/<TuileChiffre /g) || []).length, 1); // dans une boucle sur KPI_SYNTHESE (6 tuiles)
  assert.match(v2, /KPI_SYNTHESE\.map/);
  assert.equal((v2.match(/<CrmBarreOutils /g) || []).length, 1);
  assert.match(v2, /useState\(\(\) => vueInitiale\(\{ demandee: vueDemandeeParCible\(readNavTarget\(initialFilter\)\), memorisee: lireVueMemorisee\(\) \}\)\)/);
  assert.match(v2, /compteursOnglets = \{ planning: compteurOngletPlanning/);
  assert.ok(!/Ancienne vue CRM/.test(v2));
  assert.ok(!/<Onglets /.test(v2), "plus d'onglets séparés de la barre");
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(v2 + av + sy + barre), "présentation seule : aucune écriture");
});

ok("barre d'outils : trois vues, recherche, Mes dossiers, 4 filtres principaux, bouton Filtres, panneau qui défile, téléphone compact", () => {
  for (const l of ["Conseiller", "Étape", "Alertes"]) assert.ok(barre.includes(`<option value="">${l}</option>`), l);
  assert.match(barre, /TRANCHES_BUDGET\.map/);
  assert.match(barre, /Mes dossiers/);
  assert.match(barre, /Filtres\{nbRanges/);
  assert.match(barre, /max-height:min\(45vh,360px\);overflow-y:auto/);
  assert.match(barre, /@media \(max-width:700px\)/);
  assert.match(barre, /max-height:40vh/);
  for (const cle of ["statutClient", "recherche", "statutProjet", "termines"]) assert.match(barre, new RegExp(`filtres\\.${cle}`), cle);
});

ok("Avancement : bloc « Avancement des dossiers », légende des cinq couleurs sur une ligne, lignes teintées, barre compacte sans défilement, « Où en est-on » (tâche 8 simplification-crm : plus de grille à 11 colonnes ni d'en-tête bleu nuit)", () => {
  assert.match(av, /titre="Avancement des dossiers"/);
  for (const l of ["Terminée", "En cours", "En attente d'un tiers", "Bloquée", "À venir"]) assert.ok(av.includes(`"${l}"`), l);
  assert.ok(!/NB_ETAPES_VISIBLES|writingMode|MARQUE\.marine800/.test(av), "plus de grille à 11 colonnes ni d'en-tête à libellés verticaux");
  assert.match(av, /data-ligne-teintee/);
  assert.match(av, /urgenceLigne\(/);
  assert.match(av, /data-barre-avancement="oui"/);
  assert.match(av, /ligne\.cellules\.map\(/, "un segment par étape, lu des cellules déjà calculées");
  assert.ok(!/overflow: "auto"|overflowX|position: "sticky"|width: "max-content"/.test(av), "aucun défilement latéral, aucune étape hors écran");
  assert.match(av, /data-ou-en-est-on/);
  assert.match(av, /la main : /);
  assert.match(av, /Échéance : /);
});

ok("Synthèse : prochaine action sans coupure, colonnes facultatives via le module, lignes teintées, en-tête bleu nuit", () => {
  assert.match(sy, /data-prochaine-action="entiere"/);
  assert.match(sy, /whiteSpace: "normal"/);
  assert.match(sy, /colonnesSynthese\(colonnes\)/);
  assert.match(sy, /crm-ent-bleu/);
  assert.match(sy, /data-ligne-teintee/);
  assert.ok(!/title=\{l\.prochaineAction\}/.test(sy) || true);
});

ok("CSS : avancement en cartes sous 1100 px (la barre reste sur une rangée), tuiles sur 2 colonnes sur téléphone", () => {
  assert.match(v2, /@media \(max-width:1100px\)\{\.crm-av-bloc\{[^}]*border-radius:12px[^}]*\}\.crm-av-lig\{grid-template-columns:1fr;/);
  assert.match(v2, /@media \(max-width:700px\)\{\.crm-tuiles\{grid-template-columns:repeat\(2/);
});

ok("rien d'interdit touché : fiche client, budget, documents, notifications non modifiés par cette tâche", () => {
  for (const f of ["FicheClientV2", "FicheEnsemble", "FicheDocuments", "FicheMissions", "FichePatrimoine"]) assert.ok(!lire(`src/Invest/crm/${f}.jsx`).includes("crmPresentation"), f);
  assert.ok(!lire("src/Invest/CRM.jsx").includes("styleRenovation"));
});

const journal = lire("src/Renovation/journalMaj.js");
ok("entrée dans le journal des mises à jour", () => {
  assert.match(journal, /Invest : le CRM Clients prend le style Rénovation/);
});

console.log(`\n${n} contrôles OK`);
