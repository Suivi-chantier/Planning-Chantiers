#!/usr/bin/env node
// Vérifie la tâche 2 du projet simplification-crm : fiche client en 3 onglets + bandeau clés façon Salesforce.
//
//   node scripts/verif-crm-fiche-client-bandeau.mjs
//
// Sans base ni réseau : modules purs exécutés (crmV2Vue.mjs, ficheOffres.mjs) + lecture statique des écrans.
//   - onglets : Dossier · Biens · Documents · Profil (fiche-client-salesforce, tâches 3 à 7 ; Suivi retiré à la tâche 7) ;
//   - chaque ancien nom d'onglet (liens, notifications, écrans mission) mène au nouvel onglet ET au bloc visé ;
//   - aucun ancien bloc perdu : missions et blocs de l'ancien Suivi dans Dossier, patrimoine dans Profil, documents dans Documents ;
//   - bandeau clés : téléphone en tel:, e-mail en mailto:, budget / étape / prochaine action relus des calculs existants,
//     donnée absente écrite « Non renseigné » (jamais 0), échéance en rouge si en retard ;
//   - boutons rapides Appeler / E-mail désactivés avec explication quand la coordonnée manque.
// Projet fiche-client-salesforce, tâche 4 : l'onglet « Activité » est absorbé par la colonne de droite (Activité ·
// Historique) ; ses anciennes clés ouvrent l'onglet par défaut, colonne sur « Historique ».
// Données fictives uniquement.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/crm/crmV2Vue.mjs";
import * as F from "../src/Invest/crm/ficheOffres.mjs";
import { besoinClient } from "../src/Invest/crm/avancementVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const FICHE = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
const ENTETE = sansCommentaires(lire("src/Invest/crm/FicheEntete.jsx"));
const ENSEMBLE = sansCommentaires(lire("src/Invest/crm/FicheEnsemble.jsx"));
const MISSION = sansCommentaires(lire("src/Invest/crm/MissionPleinePage.jsx"));
const CRM = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};
const CLES = V.ONGLETS_CLIENT.map((o) => o.cle);

test("1. onglets : Dossier (par défaut, fiche-client-salesforce tâche 3) · Biens · Documents (tâche 6) · Profil (tâche 7) ; Activité dans la colonne (tâche 4)", () => {
  assert.deepEqual(V.ONGLETS_CLIENT.map((o) => o.libelle), ["Dossier", "Biens", "Documents", "Profil"]);
  assert.deepEqual(CLES, ["dossier", "biens", "documents", "profil"], "tâche 7 : Suivi retiré (clé « ensemble » redirigée vers Dossier), Patrimoine dans Profil");
  assert.equal(V.ONGLET_PAR_DEFAUT, "dossier");
  assert.deepEqual(V.ongletsClient({ sujet_structuration: true }), V.ONGLETS_CLIENT);
  assert.match(FICHE, /<Onglets T=\{T\} compact onglets=\{ONGLETS_CLIENT\} actif=\{onglet\} onChange=\{allerA\} \/>/);
});

test("2. chaque ancien nom d'onglet → nouvel onglet + bloc visé ; nom inconnu ou absent → Dossier (onglet par défaut)", () => {
  const attendu = {
    ensemble: ["dossier", null], missions: ["dossier", "missions"], structuration: ["dossier", "missions"], operations: ["dossier", null],
    patrimoine: ["profil", "patrimoine"], documents: ["documents", "documents"],
    activite: ["dossier", "historique", "historique"], historique: ["dossier", "historique", "historique"], patrimoine_documents: ["profil", null],
    dossier: ["dossier", null], profil: ["profil", null],
    inconnu: ["dossier", null], "": ["dossier", null], undefined: ["dossier", null], null: ["dossier", null],
  };
  for (const [cle, [onglet, ancre, colonne]] of Object.entries(attendu)) {
    const c = cle === "undefined" ? undefined : cle === "null" ? null : cle;
    assert.equal(V.ongletValide(c), onglet, `ongletValide(${cle})`);
    assert.deepEqual(V.cibleOnglet(c), colonne ? { onglet, ancre, colonne } : { onglet, ancre }, `cibleOnglet(${cle})`);
  }
  for (const [ancienne, nouvelle] of Object.entries(V.ONGLET_HERITE)) assert.ok(CLES.includes(nouvelle), `${ancienne} → ${nouvelle} doit être un onglet existant`);
});

test("3. aucun ancien onglet perdu : les anciennes clés sont toutes redirigées vers un onglet existant", () => {
  for (const ancienne of ["ensemble", "missions", "patrimoine", "patrimoine_documents", "documents", "activite"]) {
    assert.ok(CLES.includes(V.ongletValide(ancienne)), ancienne);
    assert.ok(CLES.includes(ancienne) || ancienne in V.ONGLET_HERITE, `${ancienne} : clé connue (onglet ou redirection)`);
  }
});

test("4. valeurs envoyées par les écrans mission (onClientOnglet) et le fil d'Ariane : toutes reconnues", () => {
  const dir = join(racine, "src/Invest/dossiers");
  const envoyees = new Set();
  for (const f of readdirSync(dir).filter((x) => /\.(jsx?|mjs)$/.test(x))) {
    const src = readFileSync(join(dir, f), "utf8");
    for (const m of src.matchAll(/onClientOnglet\?\.\(\s*"([a-z_]+)"\s*\)/g)) envoyees.add(m[1]);
    for (const m of src.matchAll(/cible: "client:([a-z_]+)"/g)) envoyees.add(m[1]);   // alertes de mission → fiche client
  }
  for (const v of ["ensemble", "patrimoine", "documents"]) assert.ok(envoyees.has(v), `${v} attendu parmi les valeurs envoyées`);
  for (const v of envoyees) assert.ok(CLES.includes(v) || v in V.ONGLET_HERITE, `onClientOnglet("${v}") doit être reconnu`);
  assert.match(MISSION, /onClick: \(\) => onClient\("ensemble"\)/, "fil d'Ariane : le nom du client ramène à la fiche (clé « ensemble » → Dossier, tâche 7)");
  assert.match(CRM, /\{ type: "client", clientId: cible\.id, onglet: initialFilter\?\.onglet, actionEnAvant: cible\.actionId \|\| null \}/, "liens tableau de bord / notifications / ?crm_client= : onglet transmis à la fiche (tâche 9 : et l'action dont la mission est mise en avant)");
  assert.match(FICHE, /useState\(\(\) => cibleOnglet\(ongletInitial\)\.onglet\)/, "onglet de départ traduit par cibleOnglet (donc ongletValide)");
});

test("5. aucun bloc perdu : ancien Suivi dans Dossier (tâche 7) ; Patrimoine dans Profil ; Documents (tâche 6) ; Activité dans la colonne", () => {
  for (const k of (FICHE.match(/onglet === "([a-z_]+)"/g) || []).map((x) => x.match(/"([a-z_]+)"/)[1])) assert.ok(CLES.includes(k), `onglet === "${k}" : clé d'onglet inexistante`);
  const missions = FICHE.search(/onglet === "dossier" && \(\s*<div id="fiche-missions"[\s\S]*?<FicheMissions /);
  const pile = FICHE.search(/onglet === "dossier" && \(\s*<OngletDossierFiche /);
  const relation = FICHE.search(/onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?<FicheEnsemble /);
  assert.ok(missions > 0 && pile > missions && relation > pile, "tâche 7 : Nouvelle mission / préconisations, puis missions empilées, puis relation client (même onglet Dossier)");
  const rel = FICHE.slice(relation);
  for (const bloc of ["FicheEnsemble", "CarteOpportunitesCrm", "PropositionsEnvoyeesClient", "SansReponseClient", "MessagesClient", "RecapHebdoClient", "BlocRenovationInvest"]) assert.ok(rel.includes(`<${bloc} `), `${bloc} dans le Dossier`);
  const op = lire("src/Invest/crm/OngletProfilFiche.jsx");
  assert.ok(op.indexOf('id="fiche-patrimoine"') >= 0 && op.indexOf('id="fiche-patrimoine"') < op.indexOf("<FichePatrimoine "), "patrimoine avec son ancre, dans le Profil");
  assert.match(FICHE, /onglet === "profil" && \(\s*<OngletProfilFiche /);
  // Tâche 6 : la liste de pièces (FicheDocuments, ancre fiche-documents) est dans l'onglet Documents.
  const od = lire("src/Invest/crm/OngletDocumentsFiche.jsx");
  assert.ok(od.indexOf('id="fiche-documents"') > 0 && od.indexOf('id="fiche-documents"') < od.indexOf("<FicheDocuments "), "documents avec leur ancre, dans l'onglet Documents");
  assert.match(FICHE, /onglet === "documents" && \(\s*<OngletDocumentsFiche /);
  assert.match(lire("src/Invest/crm/FicheColonneActivite.jsx"), /<HistoriqueFiche T=\{T\} historique=\{historique\}/, "l'ancien onglet Activité = onglet Historique de la colonne");
  assert.ok(!/onglet === "(missions|patrimoine)"/.test(FICHE), "plus d'ancien onglet affiché seul");
});

test("6. navigation interne : tout passe par cibleOnglet ; « Nouvelle mission » ouvre le formulaire en haut du Dossier", () => {
  assert.match(FICHE, /const allerA = \(cle\) => \{ const c = cibleOnglet\(cle\); setOnglet\(c\.onglet\);/);
  assert.match(FICHE, /const onNouvelleMission = \(\) => \{ setSignalNouvelle\(\(n\) => n \+ 1\); allerA\("missions"\); \};/);
  assert.match(FICHE, /<FicheMissions key=\{signalNouvelle\} [\s\S]*?ouvrirNouvelle=\{signalNouvelle > 0\}/);
  assert.match(FICHE, /<FicheEnsemble [^>]*?onPanneau=\{ouvrirPanneau\} onVoirMissions=\{\(\) => allerA\("missions"\)\}/, "tâche 3 : panneau sur place, tuile Missions → liste du même onglet");
  assert.ok(!/setOnglet\("(missions|patrimoine|documents|ensemble)"\)/.test(FICHE), "aucun saut direct vers une ancienne clé");
  assert.ok(!/onOnglet\(/.test(ENSEMBLE), "tâche 3 : plus aucun changement d'onglet depuis la vue d'ensemble");
  assert.match(FICHE, /<FicheMissions key=\{signalNouvelle\} [\s\S]*?sansCartes \/>/, "tâche 7 : FicheMissions sans ses cartes dans le Dossier");
  assert.match(sansCommentaires(lire("src/Invest/crm/FicheMissions.jsx")), /if \(sansCartes\) \{[\s\S]*?\{nouvelle && \([\s\S]*?<NouvelleMission /, "le formulaire « Nouvelle mission » s'ouvre sans les cartes");
  assert.match(sansCommentaires(lire("src/Invest/crm/OngletDossierFiche.jsx")), /onClick=\{onNouvelleMission\}>＋ Nouvelle mission<\/button>/, "« ＋ Nouvelle mission » du Dossier ouvre le formulaire");
  assert.match(FICHE, /document\.getElementById\(`fiche-\$\{ancre\.cle\}`\)/, "la fiche se place sur le bloc visé");
});

// ── Bandeau clés (données fictives) ──────────────────────────────────────────────────────────────
const ENTETE_OK = { nom: "Client Fictif", statutRelation: "Actif", conseiller: "Conseiller Test", telephone: "06 00 00 00 01", email: "fictif@example.test" };
const CLIENT = { budget: 150000, strategie_data: { budget_max: 280000 } };
const MISSIONS = [{ cle: "d1", dossierId: "d1", reference: "INV-T-1", intitule: "Projet locatif", etape: "Analyse", offreLibelle: "Offre 2", balle: "Conseiller Test",
  prochaineAction: "Rappeler le client", echeance: "2026-12-10", retardJours: 5, blocages: [] }, { cle: "d2", dossierId: "d2", intitule: "Autre", etape: "Recherche" }];
const ACTIONS = { tout: [{ id: "a1", titre: "Rappeler le client", echeance: "2026-12-10", retardJours: 5 }, { id: "a2", titre: "Autre", echeance: null, retardJours: 0 }], visibles: [], total: 2 };

test("7. bandeau : téléphone en tel:, e-mail en mailto:, coordonnées absentes ou inutilisables expliquées", () => {
  const b = F.bandeauClient({ entete: ENTETE_OK, client: CLIENT, missions: MISSIONS, actions: ACTIONS });
  assert.deepEqual(b.telephone, { valeur: "06 00 00 00 01", lien: "tel:0600000001", manque: null });
  assert.deepEqual(b.email, { valeur: "fictif@example.test", lien: "mailto:fictif@example.test", manque: null });
  assert.equal(F.lienTelephone("+33 6.00-00 00 01"), "tel:+33600000001");
  const vide = F.bandeauClient({ entete: { nom: "X", statutRelation: "Non renseigné" }, client: {}, missions: [], actions: { tout: [] } });
  assert.deepEqual([vide.telephone.lien, vide.telephone.manque], [null, "Téléphone non renseigné"]);
  assert.deepEqual([vide.email.lien, vide.email.manque], [null, "E-mail non renseigné"]);
  const casse = F.bandeauClient({ entete: { telephone: "pas de numéro", email: "sans-arobase" } });
  assert.equal(casse.telephone.lien, null); assert.equal(casse.email.lien, null);
  assert.ok(casse.telephone.manque && casse.email.manque, "coordonnée inutilisable : explication, jamais un lien mort");
});

test("8. bandeau : budget, étape, prochaine action relus des calculs existants (même chiffre = même service), absence ≠ 0", () => {
  const b = F.bandeauClient({ entete: ENTETE_OK, client: CLIENT, missions: MISSIONS, actions: ACTIONS });
  assert.equal(b.budget.valeur, besoinClient(CLIENT).budget, "même fonction que la liste CRM");
  assert.equal(b.budget.valeur, F.champsOffre2({ dossier: {}, client: CLIENT }).find((c) => c.cle === "budget").valeur, "même budget que la carte de mission");
  assert.equal(b.budget.source, F.SOURCE_BUDGET, "même explication que la carte de mission");
  assert.deepEqual(b.etape, { etat: "ok", libelle: "Analyse", mission: "Projet locatif", qui: "Conseiller Test", autres: 1, autresLibelle: "+ 1 autre mission" },
    "étape et qui doit agir de la mission principale (1re du Suivi), autres missions comptées");
  assert.deepEqual(b.prochaineAction, { etat: "ok", libelle: "Rappeler le client", echeance: "2026-12-10", retardJours: 5, enRetard: true }, "prochaine action de l'étape de la mission");
  // Tâche 4 (completion-avancement) : même valeur que la ligne « mission » du Suivi (même service).
  const suivi = F.actionsAFaire({ missions: MISSIONS.slice(0, 1), aujourdhui: "2026-12-15" }).tout.find((a) => a.source === "mission");
  assert.deepEqual([suivi.titre, suivi.echeance, suivi.retardJours], [b.prochaineAction.libelle, b.prochaineAction.echeance, b.prochaineAction.retardJours], "même « Prochaine action » que le Suivi");
  const vide = F.bandeauClient({ entete: {}, client: { budget: null }, missions: [], actions: { tout: [] } });
  assert.equal(vide.budget.valeur, null, "budget absent : null, jamais 0");
  assert.equal(vide.statut, "Non renseigné");
  assert.equal(vide.etape.etat, "aucune"); assert.equal(vide.etape.libelle, "Pas encore de mission"); assert.equal(vide.prochaineAction.etat, "aucune");
  const sansMissionAvecTache = F.bandeauClient({ missions: [], actions: { tout: [{ titre: "T", echeance: null }] } });
  assert.equal(sansMissionAvecTache.prochaineAction.libelle, "T"); assert.equal(sansMissionAvecTache.prochaineAction.enRetard, false);
  const sansEtape = F.bandeauClient({ missions: [{ intitule: "P", etape: null }], actions: { tout: [{ titre: "T", echeance: null }] } });
  assert.equal(sansEtape.etape.etat, "inconnue");
  assert.deepEqual(sansEtape.prochaineAction, { etat: "aucune", libelle: "Aucune prochaine action sur l'étape" }, "mission sans prochaine action : dit, jamais remplacé par une autre tâche");
  const illisible = F.bandeauClient({ entete: ENTETE_OK, missions: MISSIONS, actions: ACTIONS, illisible: true });
  assert.equal(illisible.etape.etat, "illisible"); assert.equal(illisible.prochaineAction.etat, "illisible", "lecture impossible ≠ « aucune action »");
});

test("9. écran (maquette B, fiche-client-salesforce tâche 2) : coordonnées de bandeauClient, liens tel: / mailto:, boutons rapides, chiffres de enTeteFiche, retard en rouge", () => {
  assert.match(FICHE, /const bandeau = bandeauClient\(\{ entete: vue\.entete, client: donnees\.client, missions: missions\.enCours, actions, illisible: donnees\.dossiersIllisibles \}\);/);
  assert.match(FICHE, /<FicheEntete T=\{T\} tete=\{modele\.tete\} chemin=\{modele\.chemin\} echange=\{modele\.echange\} bandeau=\{modele\.bandeau\}/);
  assert.match(ENTETE, /<BandeauAccueil /, "charte : même bandeau que le reste de l'application");
  assert.match(ENTETE, /<a href=\{b\.telephone\.lien\}/); assert.match(ENTETE, /<a href=\{b\.email\.lien\}/);
  assert.match(ENTETE, /<Rapide lien=\{b\.telephone\.lien\} manque=\{b\.telephone\.manque\} libelle="Appeler"/);
  assert.match(ENTETE, /<Rapide lien=\{b\.email\.lien\} manque=\{b\.email\.manque\} libelle="E-mail"/);
  assert.match(ENTETE, /<span title=\{manque\}[^>]*><button [^>]*disabled/, "coordonnée manquante : bouton désactivé avec infobulle");
  const ordre = ['libelle="Appeler"', 'libelle="E-mail"', '"Décaler"', "•••"].map((t) => ENTETE.indexOf(t));
  assert.ok(ordre.every((i, k) => i > 0 && (k === 0 || i > ordre[k - 1])), "gestes rapides : Appeler · E-mail · Décaler · •••");
  const menu = ['libelle: "＋ Nouvelle mission"', 'libelle: "＋ Note"'].map((t) => FICHE.indexOf(t));
  assert.ok(menu[0] > 0 && menu[1] > menu[0], "Nouvelle mission et Note restent accessibles (menu •••)");
  assert.match(ENTETE, /tete\.chiffres\.map\(\(c\) => <Chiffre /, "les 6 chiffres viennent de enTeteFiche");
  assert.match(ENTETE, /c\.renseigne \? T\.text : c\.texte === "lecture impossible" \? ROUGE : ORANGE/, "donnée absente écrite (« non renseigné »), en orange");
  assert.match(ENTETE, /color: retard \? "#B91C1C"/, "prochaine action en rouge si en retard");
  assert.match(ENTETE, /@media \(max-width:767px\)\{\.fiche-cles\{grid-template-columns:1fr 1fr\}/, "deux colonnes sur téléphone");
  assert.ok(!/supabase|\.(insert|update|upsert|delete)\(/.test(ENTETE), "aucune lecture ni écriture directe dans l'en-tête (gestes existants seulement)");
  assert.equal((sansCommentaires(lire("src/Invest/crm/ficheOffres.mjs")).match(/Date\.now|new Date\(\)|supabase/g) || []).length, 0, "module pur");
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
