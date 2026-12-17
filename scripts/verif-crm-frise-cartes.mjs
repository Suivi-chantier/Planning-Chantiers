#!/usr/bin/env node
// Vérifie la vue « Frise & cartes » du CRM Clients : projet crm-frise-cartes (tâche 1), regroupée en 4 phases par le
// projet crm-frise-4-phases (tâche 3, à la place des anciennes grandes étapes du parcours).
//
//   node scripts/verif-crm-frise-cartes.mjs
//
// Sans base ni réseau. Exemple issu des tests, données fictives : les dossiers ci-dessous sont inventés pour les
// besoins du contrôle, ils ne viennent pas de la base.
//   - 4 colonnes dans l'ordre des phases (Mission & stratégie, Recherche, Achat, Suivi), phase = phaseDuDossier ;
//   - tout dossier non clos est dans exactement une colonne ou un cas explicite (Phase indéterminée, Hors frise,
//     Phase non lisible), cas affichés seulement s'ils comptent un dossier ; somme = nombre de cartes ;
//   - lecture des jalons impossible : aucune phase inventée, tous les dossiers dans « Phase non lisible » ;
//   - carte : mêmes prochaine action, échéance, retard et qui agit que l'Avancement (lignesAvancement / ouEnEstOn) ;
//   - mini-jauge de la phase avec le jalon en cours nommé ; « non renseigné » jamais affiché comme fait ;
//   - ordre d'urgence inchangé : bloqué > en retard (plus ancien d'abord) > sans date / sans action > sans étape > dans les temps ;
//   - données des jalons : lectures groupées (une requête par table, jamais par dossier), même chargement que le bloc
//     « Jalons » de la fiche ; regroupement par dossier (biens proposés par client) ;
//   - composant sans lecture ni écriture en base, 4 colonnes minmax(0,1fr) sur bureau, en liste sur téléphone ;
//   - dossiers clos exclus ; étape branchée dans le workflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { urgenceLigne, ouEnEstOn } from "../src/Invest/crm/crmPresentation.mjs";
import { VUES_CRM } from "../src/Invest/crm/crmV2Vue.mjs";
import { VUE_PAR_DEFAUT } from "../src/Invest/crm/crmPresentation.mjs";
import { PHASES_CRM, jaugePhase } from "../src/Invest/crm/phasesCrm.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import * as F from "../src/Invest/crm/friseCartes.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const MOD = lire("src/Invest/crm/friseCartes.mjs");
const SRC = lire("src/Invest/crm/sourcesPhases.mjs");
const CHARGE = sansCommentaires(lire("src/Invest/crm/phasesChargement.js"));
const COMP = sansCommentaires(lire("src/Invest/crm/CrmFriseCartes.jsx"));
const V2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const JAL = sansCommentaires(lire("src/Invest/dossiers/JalonsDossier.jsx"));
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-16";
const moins = (n) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const plus = (n) => moins(-n);
const clients = [
  { id: "c1", nom: "FICTIF-A", prenom: "Alice", telephone: "06 11 22 33 44", budget: 250000 },
  { id: "c2", nom: "FICTIF-B", prenom: "Bruno", telephone: "", budget: 180000 },
  { id: "c3", nom: "FICTIF-C", prenom: "Chloé", telephone: "0611223344", budget: 300000 },
  { id: "c4", nom: "FICTIF-D", prenom: "Denis", telephone: null, budget: 400000 },
  { id: "c5", nom: "FICTIF-E", prenom: "Emma", telephone: null, budget: 120000 },
  { id: "c6", nom: "FICTIF-F", prenom: "Fanny", telephone: null, budget: 90000 },
  { id: "c7", nom: "FICTIF-G", prenom: "Gilles", telephone: null },                // budget absent
  { id: "c8", nom: "FICTIF-H", prenom: "Hugo", telephone: null, budget: 200000 },
  { id: "c9", nom: "FICTIF-I", prenom: "Inès", telephone: null, budget: 210000 },
  { id: "c10", nom: "FICTIF-J", prenom: "Jules", telephone: null, budget: 150000 },
];
const dossier = (id, client_id, statut = "actif") => ({ id, client_id, reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1" });
const dossiers = [
  dossier("d1", "c1"), dossier("d2", "c2"), dossier("d3", "c3"), dossier("d4", "c4"), dossier("d5", "c5"),
  dossier("d6", "c6"), dossier("d7", "c7"), dossier("d8", "c8", "clos"), dossier("d9", "c9"), dossier("d10", "c10"),
];
// Colonnes lues en plus par phasesChargement (lettre de mission…) : d9 a une mission encore « à émettre ».
const complements = dossiers.map((d) => ({ id: d.id, lettre_mission_statut: d.id === "d9" ? "a_emettre" : "signee", lettre_mission_signee_le: d.id === "d9" ? null : "2026-01-10", reprise: null, suivi_offre2: null }));
let n = 0;
const ORDRE = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"];
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, date_fin: statut === "terminee" ? "2026-06-01" : null, balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ORDRE.slice(0, jusqua).map((k) => e(d, k, "terminee"));
const etapes = [
  ...finies("d1", 4), e("d1", "strategie", "bloquee", { blocage_motif: "Attente des avis d'imposition", balle: "client", prochaine_action: "Relancer le client", echeance: plus(5) }),
  ...finies("d2", 5), e("d2", "recherche", "en_cours", { prochaine_action: "Visiter trois biens", echeance: moins(10) }),
  ...finies("d3", 7), e("d3", "financement", "en_cours", { prochaine_action: "Envoyer le dossier bancaire", echeance: moins(3), balle: "banque" }),
  ...finies("d4", 6), e("d4", "opportunites", "en_cours", { prochaine_action: "Présenter le bien" }),
  ...finies("d5", 1), e("d5", "collecte", "en_cours", { balle: "client" }), e("d5", "documents", "a_venir"),
  ...finies("d6", 11),
  ...finies("d7", 9), e("d7", "acquisition", "en_cours", { prochaine_action: "Signer l'acte", echeance: plus(10), balle: "notaire" }),
  ...finies("d8", 11),
  e("d9", "etape_inconnue", "en_cours", { prochaine_action: "Vérifier le dossier", echeance: plus(4) }),
  ...finies("d10", 7), e("d10", "financement", "en_cours", { prochaine_action: "Relancer la banque", echeance: plus(2) }), e("d10", "acquisition", "a_venir"),
];
const sources = {
  dossiers: complements,
  taches: [{ dossier_id: "d3", action_title: "Archiver le compromis dans le Drive", status: "fait", completed_at: "2026-10-02T09:00:00Z" }],
  pieces: [{ dossier_id: "d10", categorie: "acte_authentique", statut: "recue", recu_le: "2026-11-01" }],  // acte sans compromis : contradiction
  propositions: [{ client_id: "c2", statut: "propose", date_proposition: "2026-11-02", montrer_client: false, bien: null }],
  acquisitions: [{ dossier_id: "d7", compromis_signe_le: "2026-09-15", abandon_le: null }],
  financements: [], banques: [], jalons: [],
};
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];
const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs, aujourdhui: AUJ });
const ouverts = dossiers.filter((d) => d.statut !== "clos");
const parDossier = S.donneesPhasesParDossier({ dossiers: ouverts, etapes, sources });
const phases = { erreurs: [], parDossier };
const res = F.friseCartes({ lignes, clients, aujourdhui: AUJ, phases });
const carte = (id) => res.cartes.find((c) => c.dossierId === id);

test("modules purs : friseCartes sur lignesAvancement + jaugePhase, sourcesPhases sans base ; façades .js", () => {
  assert.match(MOD, /import \{ lignesAvancement \} from "\.\/avancementVue\.mjs"/);
  assert.match(MOD, /import \{ ouEnEstOn \} from "\.\/crmPresentation\.mjs"/);
  assert.match(MOD, /import \{ PHASES_CRM, jaugePhase, phaseDeLEtape \} from "\.\/phasesCrm\.mjs"/);
  for (const [nom, src] of [["friseCartes", MOD], ["sourcesPhases", SRC]]) {
    assert.ok(!/supabase|new Date\(\)|Date\.now\(/.test(sansCommentaires(src)), `${nom} : aucun accès base ni horloge`);
  }
  assert.ok(!/pilotageDossier|missionPilotee|etapeCourante\(|jalonsDuDossier\(|LECTEURS/.test(sansCommentaires(MOD)), "aucun recalcul du pilotage ni des jalons");
  assert.equal(lire("src/Invest/crm/friseCartes.js").trim(), 'export * from "./friseCartes.mjs";');
  assert.equal(lire("src/Invest/crm/sourcesPhases.js").trim(), 'export * from "./sourcesPhases.mjs";');
  assert.ok(!/GRANDES_ETAPES|Après signature|miniFrise/.test(sansCommentaires(MOD) + COMP), "plus de grandes étapes du parcours");
});

test("4 colonnes dans l'ordre des phases ; cas explicites seulement s'ils comptent un dossier", () => {
  assert.deepEqual(res.colonnes.map((c) => c.libelle), ["Mission & stratégie", "Recherche", "Achat", "Suivi"]);
  assert.deepEqual(res.colonnes.map((c) => c.cle), PHASES_CRM.map((p) => p.cle));
  assert.deepEqual(res.colonnes.map((c) => c.numero), [1, 2, 3, 4]);
  assert.deepEqual(res.cas.map((c) => c.libelle), ["Phase indéterminée", "Hors frise"]);
  const sansCas = F.friseCartes({ lignes: lignes.filter((l) => !["d9", "d10"].includes(l.dossierId)), clients, aujourdhui: AUJ, phases });
  assert.equal(sansCas.cas.length, 0, "aucun cas affiché quand aucun dossier n'y est");
  assert.equal(sansCas.colonnes.length, 4, "les 4 colonnes restent, même vides");
});

test("tout dossier non clos dans exactement une colonne ou un cas ; somme = cartes ; clos exclus et comptés", () => {
  const groupes = [...res.colonnes, ...res.cas];
  assert.equal(groupes.reduce((s, g) => s + g.nombre, 0), res.cartes.length);
  for (const l of lignes.filter((x) => x.enCours)) {
    assert.equal(groupes.filter((g) => g.cartes.some((c) => c.dossierId === l.dossierId)).length, 1, l.dossierId);
  }
  assert.equal(res.cartes.length, 9);
  assert.equal(res.exclus, 1);
  assert.ok(!carte("d8"), "dossier clos : pas de carte");
  for (const g of groupes) {
    assert.equal(g.traits.length, g.nombre, `un trait par dossier (${g.cle})`);
    assert.equal(g.aTraiter, g.cartes.filter((c) => c.aTraiter).length, `à traiter (${g.cle})`);
  }
  assert.equal(res.aTraiter, res.cartes.filter((c) => c.aTraiter).length);
});

test("colonne = phase calculée par phaseDuDossier (même module que le bloc Jalons de la fiche)", () => {
  const attendu = { d1: "mission_strategie", d5: "mission_strategie", d2: "recherche", d4: "recherche", d3: "achat", d7: "achat", d6: "suivi", d9: "hors_frise", d10: "indeterminee" };
  for (const [id, g] of Object.entries(attendu)) assert.equal(carte(id).groupe, g, id);
  for (const c of res.cartes.filter((x) => x.phase)) {
    const lu = parDossier.get(c.dossierId);
    assert.equal(c.phase.cle, jaugePhase(lu.donnees, lu.lignes).phase.cle, `${c.dossierId} : même phase que jaugePhase`);
  }
  assert.match(carte("d9").raisonPhase, /mission non signée/);
  assert.match(carte("d10").raisonPhase, /Phase indéterminée/);
  assert.equal(carte("d10").jauge, null, "phase indéterminée : aucune jauge inventée");
});

test("jauge : ●●○○ et jalon en cours nommé ; « non renseigné » visible, jamais lu fait", () => {
  assert.equal(carte("d1").jaugePoints, "●●●○");
  assert.deepEqual(carte("d1").jalonEnCours, { cle: "strategie_validee", libelle: "Stratégie validée", etat: "a_faire", etatLibelle: "à faire" });
  assert.equal(carte("d2").jaugePoints, "○○○○");
  assert.equal(carte("d2").jalonEnCours.libelle, "Visites");
  assert.equal(carte("d2").jalonEnCours.etatLibelle, "non renseigné");
  assert.equal(carte("d3").jalonEnCours.libelle, "Dossier bancaire");
  assert.equal(carte("d5").jalonEnCours.libelle, "Documents reçus");
  for (const c of res.cartes.filter((x) => x.jauge)) {
    const pleins = c.jauge.jalons.filter((j) => j.etat === "fait" || j.etat === "sans_objet").length;
    assert.equal(c.jauge.atteints, pleins, `${c.dossierId} : seuls fait / sans objet remplissent la jauge`);
    assert.equal(c.jaugePoints, "●".repeat(pleins) + "○".repeat(c.jauge.total - pleins));
    if (c.jalonEnCours) assert.ok(!["fait", "sans_objet"].includes(c.jalonEnCours.etat), `${c.dossierId} : jalon en cours jamais déjà atteint`);
  }
  // Composant : un point plein seulement pour fait / sans objet ; l'état du jalon en cours est écrit.
  assert.match(COMP, /x\.etat === "fait" \|\| x\.etat === "sans_objet" \? "●" : "○"/);
  assert.match(COMP, /\(\{j\.etatLibelle\}\)/);
});

test("lecture des jalons impossible : aucune phase inventée, tout dans « Phase non lisible », message", () => {
  const ko = F.friseCartes({ lignes, clients, aujourdhui: AUJ, phases: { erreurs: ["acquisition : permission refusée"], parDossier } });
  assert.ok(ko.cartes.every((c) => c.groupe === "illisible" && c.phase === null && c.jauge === null));
  assert.ok(ko.colonnes.every((c) => c.nombre === 0));
  assert.deepEqual(ko.cas.map((c) => c.libelle), ["Phase non lisible"]);
  assert.equal(ko.cas[0].nombre, ko.cartes.length);
  assert.deepEqual(ko.erreursPhases, ["acquisition : permission refusée"]);
  // Données non lues du tout, ou un dossier absent du regroupement : jamais une phase par défaut.
  assert.ok(F.friseCartes({ lignes, clients, aujourdhui: AUJ }).cartes.every((c) => c.groupe === "illisible"));
  const manque = F.friseCartes({ lignes, clients, aujourdhui: AUJ, phases: { erreurs: [], parDossier: new Map() } });
  assert.ok(manque.cartes.every((c) => c.groupe === "illisible"));
  assert.match(COMP, /Jalons : lecture impossible/);
  assert.match(COMP, /Aucune phase n'est calculée/);
});

test("carte = mêmes prochaine action, échéance, retard et qui agit que l'Avancement", () => {
  for (const l of lignes.filter((x) => x.enCours)) {
    const c = carte(l.dossierId);
    const oe = ouEnEstOn(l, AUJ);
    assert.equal(c.action, oe.action, `${l.dossierId} : action`);
    assert.deepEqual(c.echeance, oe.echeance, `${l.dossierId} : échéance`);
    assert.equal(c.quiDoitAgir, l.etapeActuelle ? (oe.main || "non renseigné") : null, `${l.dossierId} : qui agit`);
    assert.equal(c.conseiller, l.conseiller, `${l.dossierId} : conseiller`);
    assert.equal(["bloque", "retard"].includes(c.urgence.cle), urgenceLigne(l, AUJ) === "retard", `${l.dossierId} : retard`);
    assert.equal(c.urgence.cle === "bloque", l.signaux.bloquee, `${l.dossierId} : bloqué`);
  }
  assert.equal(carte("d1").quiDoitAgir, "Client");
  assert.equal(carte("d3").quiDoitAgir, "Banque");
  assert.equal(carte("d7").quiDoitAgir, "Notaire");
  assert.equal(carte("d2").echeance.ton, "rouge", "en retard : rouge");
  assert.match(carte("d2").echeance.texte, /en retard de 10 jours/);
  assert.equal(carte("d2").actionLibelle, "→ Visiter trois biens");
  assert.equal(carte("d5").actionLibelle, "→ Suivre l'attente : Client (Collecte)");
  const l5 = { ...lignes.find((l) => l.dossierId === "d5"), action: null };
  assert.equal(F.friseCartes({ lignes: [l5], clients, aujourdhui: AUJ, phases }).cartes[0].actionLibelle, "Aucune prochaine action — à écrire");
  assert.equal(F.friseCartes({ lignes: [{ ...l5, conseiller: null }], clients, aujourdhui: AUJ, phases }).cartes[0].conseillerLibelle, "conseiller non renseigné");
  assert.match(COMP, /ech\.ton === "rouge" \? ROUGE/);
  assert.deepEqual(carte("d1").blocages, [{ etape: "Stratégie", motif: "Attente des avis d'imposition" }]);
});

test("ordre d'urgence inchangé dans chaque colonne : bloqué > retard (plus ancien) > sans date / action > sans étape > dans les temps", () => {
  assert.deepEqual(res.cartes.map((c) => c.dossierId), ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d9", "d10"]);
  assert.deepEqual(res.cartes.map((c) => c.urgence.cle), ["bloque", "retard", "retard", "sans_date", "sans_date", "a_clore", "dans_les_temps", "dans_les_temps", "dans_les_temps"]);
  for (const g of [...res.colonnes, ...res.cas]) {
    assert.deepEqual(g.cartes, [...g.cartes].sort(F.comparerCartes), `${g.cle} : triée`);
  }
  assert.equal(carte("d2").urgence.jours, 10);
  assert.equal(carte("d2").urgence.badge.libelle, "en retard 10 j");
  assert.equal(carte("d6").urgence.badge.libelle, "à clore ?");
  assert.equal(F.joursDeRetard({ signaux: { enRetard: true }, echeance: null }, AUJ), null, "rien pour compter : null, jamais 0");
});

test("budget absent et numéro absent dits clairement", () => {
  assert.equal(carte("d7").budget, null);
  assert.equal(carte("d7").budgetLibelle, "budget non renseigné");
  assert.ok(carte("d1").appel.startsWith("tel:"));
  assert.equal(carte("d2").appel, null);
  assert.equal(carte("d2").telephoneLibelle, "Pas de numéro");
});

test("données des jalons : regroupement par dossier, biens proposés par client, compléments de mission", () => {
  assert.equal(parDossier.size, ouverts.length);
  assert.equal(parDossier.get("d2").donnees.propositions.length, 1, "biens du client c2");
  assert.equal(parDossier.get("d1").donnees.propositions.length, 0);
  assert.equal(parDossier.get("d9").donnees.dossier.lettre_mission_statut, "a_emettre");
  assert.equal(parDossier.get("d9").donnees.dossier.statut, "actif", "statut du CRM conservé");
  assert.equal(parDossier.get("d7").donnees.acquisitions.length, 1);
  assert.equal(parDossier.get("d3").donnees.financement, null);
  assert.ok(parDossier.get("d1").donnees.etapes.every((x) => x.dossier_id === "d1"));
  assert.deepEqual(S.SOURCES_PHASES.map((s) => s.table), ["invest_dossiers", "invest_mission_actions", "invest_dossier_pieces", "invest_propositions",
    "invest_dossier_acquisitions", "invest_dossier_financements", "invest_dossier_banques", "invest_dossier_jalons"]);
});

test("chargement groupé : une requête par table filtrée sur la liste des dossiers ; même chargement pour la fiche", () => {
  assert.match(CHARGE, /Promise\.all\(SOURCES_PHASES\.map\(/);
  assert.match(CHARGE, /\.in\(s\.par, s\.par === "client_id" \? clients : ids\)/);
  assert.ok(!/\.eq\("dossier_id"|for \(const d of|dossiers\.map\(\(d\) => supabase/.test(CHARGE), "jamais une requête par dossier");
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(CHARGE), "aucune écriture");
  assert.match(JAL, /chargerSourcesPhases\(\[dossier\]\)/);
  assert.match(JAL, /donneesPhasesParDossier\(/);
  assert.match(V2, /chargerSourcesPhases\(ouverts\)/);
  assert.match(V2, /donneesPhasesParDossier\(\{ dossiers: ouverts, etapes: donnees\.etapes, sources \}\)/);
  assert.match(V2, /if \(vue !== "frise" \|\| !donnees\) return undefined;/, "lu seulement pour la frise");
});

test("composant : aucun accès base, 4 colonnes minmax(0,1fr), cas à part, boutons Faire le point / Appeler / Fiche →", () => {
  assert.ok(!/supabase|chargerSourcesPhases/.test(COMP), "aucune lecture dans le composant");
  assert.match(COMP, /friseCartes\(\{ lignes, clients, aujourdhui, phases \}\)/);
  assert.match(COMP, /\.crm-colonnes\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(COMP, /vue\.colonnes\.map\(/);
  assert.match(COMP, /vue\.cas\.length > 0 &&/);
  assert.match(COMP, /Faire le point/);
  assert.match(COMP, /href=\{c\.appel\}/);
  assert.match(COMP, /Fiche →/);
  assert.match(COMP, /onClient\(c\.clientId, c\.dossierId\)/);
  assert.match(COMP, /rien d'urgent/);
  assert.match(COMP, /à traiter/);
  assert.match(COMP, /Conseiller : /);
  assert.match(COMP, /qui agit : /);
  assert.match(COMP, /Lecture des jalons des dossiers…/, "pendant la lecture : aucune phase affichée");
});

test("CrmV2 : vue « Frise & cartes », lignes filtrées de l'Avancement, phases passées ; vue par défaut = la frise", () => {
  assert.deepEqual(VUES_CRM.find((v) => v.cle === "frise"), { cle: "frise", libelle: "Frise & cartes" });
  assert.equal(VUE_PAR_DEFAUT, "frise");
  assert.match(V2, /import CrmFriseCartes from "\.\/CrmFriseCartes"/);
  assert.match(V2, /vue === "frise" && <CrmFriseCartes T=\{T\} lignes=\{visiblesAvancement\} clients=\{donnees\.clients\}/);
  assert.match(V2, /lignes=\{visiblesAvancement\} clients=\{donnees\.clients\} aujourdhui=\{aujourdhui\} erreur=\{erreurs\.pilotage \|\| erreurs\.actions\}\s*onClient=\{ouvrirFicheMission\}/);
  assert.match(V2, /phases=\{phases\} \/>/);
});

test("workflow : une étape dans un lot rapides-*, if: !cancelled()", () => {
  const i = WF.indexOf("node scripts/verif-crm-frise-cartes.mjs");
  assert.ok(i > 0, "étape présente");
  assert.equal(WF.split("node scripts/verif-crm-frise-cartes.mjs").length, 2, "une seule étape");
  const lot = [...WF.slice(0, i).matchAll(/^  ([a-z0-9-]+):$/gm)].pop()[1];
  assert.match(lot, /^rapides-/);
  assert.match(WF.slice(WF.lastIndexOf("- name:", i), i), /if: \$\{\{ !cancelled\(\) \}\}/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
