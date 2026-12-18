// scripts/verif-invest-crm-fiche-coherence.mjs — preuves de la tâche 9 du projet « refonte-invest-audit » :
// fiche client cohérente avec l'Avancement (frise à 11 étapes, budget d'une seule source, capacité bancaire réelle,
// un seul statut par pièce, prochaine action en évidence, « Ancienne vue CRM » retirée, style Rénovation).
// Exemples issus des tests, données fictives, aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const F = await import("../src/Invest/crm/ficheOffres.mjs");
const AV = await import("../src/Invest/crm/avancementVue.mjs");
const O2 = await import("../src/Invest/dossiers/offre2Vue.mjs");
const { ETAPES_PARCOURS } = await import("../src/Invest/dossiers/parcours.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const AUJ = "2026-12-03";
const et = (etape, statut, extra = {}) => ({ etape, statut, dossier_id: "d1", operation_id: null, ...extra });
const dossier = { id: "d1", client_id: "c1", statut: "actif", reference: "INV-T-1" };

ok("frise de la fiche : 11 étapes, et la même étape actuelle que l'Avancement (exemple issu des tests, données fictives)", () => {
  const etapes = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites"].map((c) => et(c, "terminee"))
    .concat([et("financement", "en_cours"), et("structuration", "a_venir"), et("acquisition", "a_venir"), et("suivi", "a_venir")]);
  const fr = F.friseDossier({ etapes });
  assert.equal(fr.etapes.length, 11);
  assert.deepEqual(fr.etapes.map((e) => e.libelle), ETAPES_PARCOURS.map((e) => e.libelle));
  const [ligne] = AV.lignesAvancement({ dossiers: [dossier], clients: [{ id: "c1", nom: "Test" }], etapes, taches: [], utilisateurs: [], aujourdhui: AUJ });
  assert.equal(fr.courante, ligne.etapeActuelle.libelle, "même étape actuelle");
  assert.equal(fr.numeroCourant, ligne.etapeActuelle.numero);
  assert.equal(fr.courante, "Financement"); assert.equal(fr.numeroCourant, 8);
  assert.deepEqual(fr.etapes.map((e) => e.etat), ["fait", "fait", "fait", "fait", "fait", "fait", "fait", "cours", "avenir", "avenir", "avenir"]);
});

ok("frise : un dossier sans aucune ligne d'étape n'invente rien (aucune étape faite, aucune courante)", () => {
  const fr = F.friseDossier({ etapes: [] });
  assert.equal(fr.etapes.length, 11); assert.ok(fr.etapes.every((e) => e.etat === "avenir"));
  assert.equal(fr.courante, null); assert.equal(fr.terminee, false);
});

ok("la carte de mission lit friseDossier (11 étapes) et l'étape de la liste Avancement ; plus de frise à 7 étapes dans la fiche", () => {
  const src = lire("src/Invest/crm/ficheOffres.mjs");
  assert.match(src, /friseDossier\(\{ etapes: mesEtapes \}\)/);
  assert.ok(!/:\s*friseOffre2\(\{ etapes: mesEtapes/.test(src), "friseOffre2 n'alimente plus les cartes");
  const etapes = [et("financement", "en_cours"), et("signature", "terminee")];
  const vue = { missionsEnCours: [{ dossierId: "d1", offre: { code: "offre2", court: "Offre 2", libelle: "Accompagnement" }, reference: "INV-T-1", libelle: "Projet", conseiller: null, statutLibelle: "Actif",
    jalon: "Recherche", etape: "Autre étape où agir", action: null, echeance: null, retardJours: 0, blocages: [], balle: null }], missionsTerminees: [] };
  const r = F.construireMissions({ vue, dossiers: [dossier], etapes, acquisitions: [], structuration: null, client: { budget: 0 }, aujourdhui: AUJ });
  assert.equal(r.enCours[0].frise.etapes.length, 11);
  assert.equal(r.enCours[0].etape, "Financement", "étape affichée = étape courante du dossier");
});

ok("budget : une seule source, la fiche client (même chiffre que la liste), signalée « Repris de la fiche client »", () => {
  const client = { budget: 150000, strategie_data: { budget_max: 280000 } };
  const q = { objectifs__budget: { valeur: 999999 } };
  const champs = F.champsOffre2({ dossier: { libelle: "P", questionnaire_data: q }, acquisitions: [], client });
  const b = champs.find((c) => c.cle === "budget");
  assert.equal(b.valeur, AV.besoinClient(client).budget, "même fonction que la liste");
  assert.equal(b.valeur, 280000);
  assert.equal(b.source, "Repris de la fiche client");
  const sans = F.champsOffre2({ dossier: { libelle: "P", questionnaire_data: q }, acquisitions: [], client: { budget: 0, strategie_data: {} } });
  assert.equal(sans.find((c) => c.cle === "budget").valeur, null, "pas de budget sur la fiche : « À compléter », pas la valeur du questionnaire");
  const crit = O2.criteresProjet(q, { budgetFiche: AV.besoinClient(client).budget });
  assert.equal(crit.objectifs.find((o) => o.cle === "budget").valeur, 280000);
  assert.equal(crit.criteres.find((o) => o.cle === "budget_max").valeur, 280000);
  assert.equal(crit.objectifs.find((o) => o.cle === "budget").source, "Repris de la fiche client");
  assert.equal(O2.criteresProjet(q).objectifs.find((o) => o.cle === "budget").valeur, 999999, "sans budget de fiche fourni : comportement historique");
});

ok("capacité bancaire : branchée sur la saisie de l'étude patrimoniale ; vide = « Non renseignée », jamais un vide ambigu", () => {
  assert.equal(F.capaciteBancaire(null), null);
  assert.equal(F.capaciteBancaire({ analyse: {} }), null);
  assert.equal(F.capaciteBancaire({ analyse: { analyse_bancaire: "  " } }), null);
  assert.equal(F.capaciteBancaire({ analyse: { analyse_bancaire: "Capacité d'environ 250 000 €" } }), "Capacité d'environ 250 000 €");
  assert.equal(F.capaciteBancaire({ analyse: { capacite_emprunt: "Plafond 35 %" } }), "Plafond 35 %", "ancienne clé lue à défaut");
  const vide = F.champsOffre2({ dossier: {}, acquisitions: [], client: {}, structuration: { analyse: {} } }).find((c) => c.cle === "capacite");
  assert.equal(vide.valeur, null); assert.equal(vide.videLibelle, "Non renseignée");
  const plein = F.champsOffre2({ dossier: {}, acquisitions: [], client: {}, structuration: { analyse: { analyse_bancaire: "Texte saisi" } } }).find((c) => c.cle === "capacite");
  assert.equal(plein.valeur, "Texte saisi");
  const ui = lire("src/Invest/crm/FicheUi.jsx");
  assert.match(ui, /c\.videLibelle \|\| "À compléter"/);
});

ok("documents : un seul statut par pièce (liste modifiable), plus d'étiquette en double, date de la demande notée et affichée", () => {
  const src = lire("src/Invest/crm/FicheDocuments.jsx");
  assert.ok(!/<Pastille/.test(src), "plus d'étiquette de statut à côté de la liste");
  assert.equal((src.match(/<select /g) || []).length, 1, "une seule liste de statuts par pièce");
  assert.match(src, /valeur === "demande" && !demandes\[cle\]/, "la date de demande est notée au passage à « Demandé »");
  assert.match(src, /Demandé le \$\{dateFr\(l\.demandeLe\)\}/);
  assert.match(src, /Date de la demande inconnue/, "ancienne demande sans date : dit clairement");
  const s = F.syntheseDocuments({ avis_imposition: "demande" }, { avis_imposition: "2026-12-01" });
  assert.equal(s.categories.flatMap((c) => c.lignes).find((l) => l.cle === "avis_imposition").demandeLe, "2026-12-01");
});

ok("prochaine action avec « Terminer » et « Reporter » dans « À venir » (même mise à jour que l'action existante)", () => {
  const src = lire("src/Invest/crm/FicheEnsemble.jsx"), col = lire("src/Invest/crm/FicheColonneActivite.jsx");
  // fiche-client-salesforce, tâche 4 : le bloc « Prochaine action » en évidence est retiré de la colonne (l'en-tête la
  // montre déjà, en rouge si en retard) ; la prochaine action reste en tête de « À venir », avec les mêmes gestes.
  assert.ok(!/function ProchaineAction/.test(col), "plus de doublon de l'en-tête");
  assert.match(col, /<LigneAction key=\{a\.id\} T=\{T\} a=\{a\} empile \{\.\.\.gestes\} \/>/);
  assert.match(col, /import \{ LigneAction \} from "\.\/FicheEnsemble";/, "même ligne d'action, donc même mise à jour");
  assert.match(src, /enEvidence \? "C'est fait" : "Terminer"/);
  assert.equal((src.match(/from\("invest_mission_actions"\)\.update/g) || []).length, 1, "une seule logique de mise à jour d'une action");
  assert.match(src, /code === "reporter"/);
});

ok("« Ancienne vue CRM » : bouton, propriété et préférence retirés ; le code de l'ancienne vue n'est plus appelé", () => {
  const crm = lire("src/Invest/CRM.jsx"), v2 = lire("src/Invest/crm/CrmV2.jsx");
  assert.ok(!/Ancienne vue CRM|onAncienneVue|invest-crm-vue|choisir\(/.test(crm + v2));
  assert.ok(!/<CRMAncien/.test(crm));
});

ok("style Rénovation : en-tête de fiche en bandeau, blocs et tuiles du socle", () => {
  assert.match(lire("src/Invest/crm/FicheEntete.jsx"), /<BandeauAccueil /);
  assert.match(lire("src/Invest/crm/FicheEnsemble.jsx"), /<TuileChiffre /);
  assert.match(lire("src/Invest/crm/ui.jsx"), /export function SectionBloc[\s\S]*<BlocCarte /);
  for (const f of ["FicheEnsemble", "FicheDocuments", "FicheMissions", "FichePatrimoine", "FicheActivite", "FicheColonneActivite", "CommentaireGeneral"]) assert.ok(!/\bSection\b/.test(lire(`src/Invest/crm/${f}.jsx`)), f);
});

ok("aucune donnée réelle dans les fichiers de la tâche", () => {
  const tout = lire("src/Invest/crm/ficheOffres.mjs") + lire("src/Invest/crm/FicheDocuments.jsx") + lire("src/Invest/crm/FicheEnsemble.jsx");
  assert.ok(!/jules|landais|@gmail|\d{2} \d{2} \d{2} \d{2} \d{2}/i.test(tout));
});

console.log(`\n${n} vérifications réussies.`);
