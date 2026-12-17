#!/usr/bin/env node
// Vérifie la tâche 6 du projet simplification-crm : un clic sur une étape du chemin de la mission la DÉPLIE juste sous
// le chemin (sous-section), sans changer d'onglet, de page, ni ouvrir de panneau latéral.
//
//   node scripts/verif-crm-etape-depliee.mjs
//
// Sans base ni réseau : modules purs exécutés (ficheDossierVue.mjs, offre2Vue.mjs) sur des données fictives
// (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - le clic du chemin ne change ni d'onglet ni de page (la grille « Avancement » est retirée en tâche 7,
//     voir verif-crm-mission-ensemble-allegee) ;
//   - une seule étape dépliée à la fois, refermable (second clic ou « Fermer »), pastille marquée « dépliée » ;
//   - chaque jalon a un contenu : Offre 2 = 8 jalons, autres offres = 11 étapes ;
//   - gestes de l'étape = le panneau d'étape existant affiché en ligne (mêmes écritures, mêmes droits) ;
//   - étape absente : dite explicitement, jamais présentée comme faite ou vide.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/dossiers/ficheDossierVue.mjs";
import * as O2 from "../src/Invest/dossiers/offre2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const FICHE = sansCommentaires(lire("src/Invest/dossiers/FicheDossier.jsx"));
const OFFRE2 = sansCommentaires(lire("src/Invest/dossiers/MissionOffre2.jsx"));
const ENSEMBLE = sansCommentaires(lire("src/Invest/dossiers/MissionEnsemble.jsx"));
const UI = sansCommentaires(lire("src/Invest/dossiers/MissionUi.jsx"));
const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};
/** Corps d'une fonction / d'un composant (de sa déclaration jusqu'à la suivante). */
const corps = (src, debut, fin) => { const i = src.indexOf(debut); assert.ok(i >= 0, `introuvable : ${debut}`); const j = fin ? src.indexOf(fin, i + debut.length) : -1; return src.slice(i, j > i ? j : undefined); };
const CHANGE_DE_PLACE = /setOnglet|onOnglet|naviguer|setPanneau|onOuvrirEtape|onClientOnglet|window\.location|navigate\(/;

test("1. un clic du chemin ne change ni d'onglet ni de page, ni n'ouvre de panneau latéral (fiche mission et Offre 2)", () => {
  // Fiche mission (Offre 3 et autres) : le gestionnaire du clic du chemin.
  const clicFiche = FICHE.match(/<CheminEtapes T=\{T\} pastilles=\{fiche\.chemin\.map\([\s\S]*?onClic=\{(\(x\) => \{[^\n]*?\})\} ouverte=\{depliee\} \/>/);
  assert.ok(clicFiche, "chemin de la fiche mission trouvé");
  // Tâche 7 : le clic du chemin oublie une éventuelle ouverture « sur place » demandée par un bouton (geste pré-ouvert).
  assert.equal(clicFiche[1], "(x) => { setDemande(null); setDepliee((c) => basculerDepliee(c, x.cle)); }");
  assert.match(clicFiche[1], /setDepliee\(\(c\) => basculerDepliee\(c, x\.cle\)\)/, "clic = déplier / replier");
  assert.ok(!CHANGE_DE_PLACE.test(clicFiche[1]), `aucun changement d'onglet ni de page : ${clicFiche[1]}`);
  // Offre 2 : ouvrirJalon → deplierJalon → setDepliee, rien d'autre.
  assert.match(OFFRE2, /<CheminEtapes T=\{T\} pastilles=\{pastilles\} onClic=\{ouvrirJalon\} ouverte=\{depliee\} \/>/);
  const ouvrir = OFFRE2.match(/const ouvrirJalon = ([^\n]*)/)[1], deplier = OFFRE2.match(/const deplierJalon = ([^\n]*)/)[1];
  assert.equal(ouvrir, "(pa) => { setDemande(null); deplierJalon(pa.cle); };");
  assert.equal(deplier, "(cle) => setDepliee((c) => basculerDepliee(c, cle));");
  assert.ok(!CHANGE_DE_PLACE.test(ouvrir + deplier), "plus de setOnglet / onOuvrirEtape sur le clic du chemin");
  assert.ok(!/onClic=\{\(x\) => setPanneau|pa\.etape \? onOuvrirEtape/.test(FICHE + OFFRE2), "l'ancien comportement (panneau / onglet) a disparu");
});

test("2. grille « Avancement » retirée (tâche 7) : le chemin est l'unique affichage ; les boutons de la Vue d'ensemble déplient sur place", () => {
  assert.ok(!/function Avancement\(|<Avancement /.test(ENSEMBLE), "plus de grille « Avancement » en double du chemin");
  assert.match(OFFRE2, /const ctx = \{[^}]*ouvrirSurPlace[^}]*\}/, "la Vue d'ensemble reçoit ouvrirSurPlace");
  assert.match(OFFRE2, /setDepliee\(jalon\); setDemande\(\{ cle: jalon, etape, geste, n: Date\.now\(\) \}\);/, "ouvrir sur place = déplier (sans basculer) + demande de défilement");
  // L'étape dépliée défile juste ce qu'il faut pour être vue quand on clique plus bas dans la page.
  assert.match(UI, /scrollIntoView\(\{ behavior: "smooth", block: "nearest" \}\)/);
});

test("3. une seule étape dépliée, refermable (second clic ou « Fermer »), pastille marquée « dépliée »", () => {
  assert.equal(V.basculerDepliee(null, "analyse"), "analyse", "un clic déplie");
  assert.equal(V.basculerDepliee("analyse", "analyse"), null, "second clic sur la même = refermer");
  assert.equal(V.basculerDepliee("analyse", "documents"), "documents", "une autre étape remplace la première (une seule à la fois)");
  assert.equal(V.basculerDepliee("analyse", null), null);
  for (const [nom, src] of [["fiche", FICHE], ["Offre 2", OFFRE2]]) {
    assert.match(src, /const \[depliee, setDepliee\] = useState\(null\);/, `${nom} : une seule clé dépliée (pas de liste)`);
    assert.match(src, /onFermer=\{\(\) => setDepliee\(null\)\}/, `${nom} : « Fermer » referme`);
    assert.match(src, /setDepliee\(null\)[^\n]*\}, \[/, `${nom} : changer de mission referme l'étape`);
    assert.ok(src.indexOf("<CheminEtapes") < src.indexOf("<EtapeDepliee") && src.indexOf("<EtapeDepliee") < src.indexOf("<nav "),
      `${nom} : la sous-section est juste sous le chemin, au-dessus des onglets`);
  }
  assert.ok(FICHE.indexOf("<EtapeDepliee") < FICHE.indexOf("Dossier Invest · {e.reference}"), "fiche : sous le chemin, avant le reste de l'en-tête");
  const dep = corps(UI, "export function EtapeDepliee(", "/** Bloc empilé");
  assert.match(dep, /id="etape-depliee"/); assert.match(dep, /role="region"/);
  assert.match(dep, /onClick=\{onFermer\}[^>]*>Replier ▴<\/button>/, "bouton « Replier » (distinct du « Fermer » du panneau latéral)");
  assert.match(dep, /width: "100%"/, "pleine largeur (mobile compris)");
  assert.match(dep, /borderTop: `3px solid \$\{MARQUE\.or500\}`/, "liée visuellement à sa pastille (même trait doré)");
  const chemin = corps(UI, "export function CheminEtapes(", "export function EtapeDepliee(");
  assert.match(chemin, /ouverte = null/);
  assert.match(chemin, /aria-expanded=\{p\.cliquable \? estOuverte : undefined\}/);
  assert.match(chemin, /aria-controls=\{p\.cliquable \? "etape-depliee" : undefined\}/);
  assert.match(chemin, /background: estOuverte \? MARQUE\.or500 : "transparent"/, "pastille ouverte soulignée en doré");
  assert.match(chemin, /refermer l'étape" : " — déplier l'étape"/);
  // La sous-section est hors de la zone qui défile horizontalement : elle reste pleine largeur sur mobile.
  assert.ok(!/<EtapeDepliee/.test(chemin), "pas dans le ruban défilant du chemin");
});

// Mission Offre 2 fictive (exemple issu des tests, données fictives).
const CLE = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"];
function mission({ statuts = {}, propositions = [], acquisitions = [], banques = [], financement = null, suivi } = {}) {
  const etapes = CLE.map((c) => ({ id: `e-${c}`, dossier_id: "d1", etape: c, operation_id: null, statut: statuts[c] || "a_venir", balle: "profero", updated_at: "2026-10-01T00:00:00Z" }));
  const d = { id: "d1", client_id: "c1", reference: "INV-T-0001", libelle: "Projet fictif", type_mission: "accompagnement_acquisition", statut: "actif", conseiller_id: "u1",
    date_ouverture: "2026-06-01", questionnaire_data: {}, questionnaire_statut: "brouillon", ...(suivi !== undefined ? { suivi_offre2: suivi } : {}) };
  const fiche = V.construireFiche({ client: { id: "c1", nom: "Client", prenom: "Test" }, dossiers: [d], idChoisi: "d1", etapes, evenements: [], taches: [],
    utilisateurs: [{ id: "u1", nom: "Conseiller Test", email: "c@test.fr", actif: true }], collecte: {}, aujourdhui: "2026-12-16" });
  const extra = { propositions, acquisitions, financement, banques, strategie: null, scenarios: [], hypotheses: {}, notes: [] };
  return { fiche, m: O2.construireModeleMission({ extra, donnees: { etapes, taches: [], evenements: [], collecte: {} }, fiche, strategieClient: {}, aujourdhui: "2026-12-16" }) };
}
const bien = { id: "b1", adresse: "1 rue Fictive", ville: "Ville", prix_vente: 150000, visite_data: { offre_achat: { statut: "Envoyée" } }, montant_offre: 140000 };

test("4. Offre 2 : les 8 jalons ont chacun un contenu déplié (résumé + informations clés + bloc complet sur la même page)", () => {
  assert.deepEqual(Object.keys(O2.DETAIL_JALON), O2.JALONS_MISSION.map((j) => j.cle), "un contenu par jalon, dans l'ordre du chemin");
  assert.equal(Object.keys(O2.DETAIL_JALON).length, 8);
  const infos = corps(ENSEMBLE, "export function InfosJalon(", "const DEJA_AFFICHEES");
  for (const [cle, d] of Object.entries(O2.DETAIL_JALON)) {
    assert.ok(d.texte && d.infos && d.bloc, cle);
    assert.ok(infos.includes(`detail?.infos === "${d.infos}"`), `l'écran affiche les informations « ${d.infos} »`);
    const cible = O2.cibleMission(d.bloc);
    assert.notEqual(cible.onglet, "ensemble", `« Tout le détail » de ${cle} mène au bloc complet`);
    assert.equal(cible.onglet, O2.cibleMission(O2.JALONS_MISSION.find((j) => j.cle === cle).onglet).onglet, `${cle} : même onglet qu'avant`);
  }
  assert.match(OFFRE2, /onDetail=\{\(\) => setOnglet\(DETAIL_JALON\[jalonOuvert\.cle\]\.bloc\)\}/, "« Tout le détail » ouvre le bloc sur la même page (défilement)");
  assert.match(OFFRE2, /<InfosJalon T=\{T\} cle=\{jalonOuvert\.cle\} m=\{m\} \/>/);
  // Mission vide puis mission avancée (exemple issu des tests, données fictives) : un résumé pour chaque jalon, absence dite.
  const vide = O2.resumeJalons(mission().m);
  assert.deepEqual(vide, { projet: "Projet à compléter", recherche: "Aucun bien étudié", bien: "Aucun bien retenu", offre: "Aucune offre", acquisition: "Pas commencée",
    financement: "À constituer", travaux: "À définir", transmission: "Pas encore transmis" }, "une absence est dite, jamais un 0");
  const pleine = O2.resumeJalons(mission({ propositions: [{ id: "p1", bien_id: "b1", statut: "retenu", date_proposition: "2026-10-01", bien }],
    suivi: { travaux: { mode: "aucun" }, transmission: { date: "2026-12-01" } } }).m);
  assert.equal(pleine.recherche, "1 bien étudié"); assert.equal(pleine.bien, "1 rue Fictive, Ville"); assert.equal(pleine.offre, "Envoyée");
  assert.equal(pleine.travaux, "Pas de travaux"); assert.equal(pleine.transmission, "Transmis le 01/12/2026");
  for (const v of Object.values(pleine)) assert.ok(typeof v === "string" && v.length > 0);
  // Même texte dans l'étape dépliée et dans le résumé « En bref » de la Vue d'ensemble : une seule fonction.
  assert.match(corps(ENSEMBLE, "export default function MissionEnsemble", null), /const resume = resumeJalons\(m\);/);
  assert.match(infos, /const resume = resumeJalons\(m\)\[cle\];/);
  assert.ok(!/const resume = \{/.test(ENSEMBLE), "plus de résumé recalculé à part");
});

test("5. Offre 2 : les gestes de l'étape du jalon s'affichent en ligne ; un jalon sans étape (Offre, Travaux, Transmission) le dit", () => {
  const { fiche } = mission();
  for (const j of O2.JALONS_MISSION) {
    const etape = O2.etapeDuJalon(j.cle, fiche.parcours, fiche.pilotage?.principale?.cle ?? null);
    if (["offre", "travaux", "transmission"].includes(j.cle)) assert.equal(etape, null, `${j.cle} : aucune étape du parcours`);
    else assert.ok(etape, `${j.cle} : une étape à dérouler`);
  }
  assert.match(OFFRE2, /etapeOuverte\s*\? \(etapeEnLigne\?\.\(etapeOuverte, forcee\?\.geste \? forcee : null\) \?\? <div[^>]*>Étape absente : /, "ligne introuvable : « Étape absente »");
  assert.match(OFFRE2, /Ce jalon n'a pas d'étape dans le parcours de la mission/);
  assert.match(FICHE, /etapeEnLigne=\{etapeEnLigne\}/, "FicheDossier fournit les gestes en ligne à la mission Offre 2");
});

test("6. autres offres : les 11 étapes ont chacune un contenu déplié ; « Tout le détail » mène au bon bloc", () => {
  assert.deepEqual(Object.keys(V.DETAIL_ETAPE_FICHE), CLE, "une entrée par étape du parcours, dans l'ordre");
  const infos = corps(FICHE, "function InfosEtape(", "function Taches(");
  for (const [cle, d] of Object.entries(V.DETAIL_ETAPE_FICHE)) {
    assert.ok(d.infos || d.bloc, `${cle} : un contenu`);
    if (d.infos) assert.ok(infos.includes(`infos === "${d.infos}"`), `l'écran affiche les informations « ${d.infos} »`);
    if (d.bloc) assert.deepEqual(V.cibleOngletFiche(d.bloc), { onglet: V.ONGLETS_FICHE.find((o) => (o.blocs || []).some((b) => b.cle === d.bloc)).cle, ancre: d.bloc }, `${cle} → bloc ${d.bloc}`);
  }
  assert.match(infos, /infos === null && libelleBloc/, "étape sans informations clés : le bloc où se trouve le détail est nommé");
  assert.match(FICHE, /onDetail=\{detail\?\.bloc \? \(\) => setOnglet\(detail\.bloc\) : null\}/);
  // Les synthèses Projet / Situation de l'étape dépliée sont les mêmes composants que la Vue d'ensemble (même chiffre = même service).
  assert.equal((FICHE.match(/<SyntheseProjet T=\{T\} pj=\{/g) || []).length, 2);
  assert.equal((FICHE.match(/<SyntheseSituation T=\{T\} s=\{/g) || []).length, 2);
  assert.equal((FICHE.match(/libelle="Patrimoine net simplifié \(biens à 100 %\)"/g) || []).length, 1, "un seul endroit calcule l'affichage du patrimoine net");
});

test("7. étape absente : explicite (« Absente » sur la pastille, « Étape absente » dépliée), jamais montrée comme faite", () => {
  // Exemple issu des tests, données fictives : seules 2 étapes existent.
  const f = V.construireFiche({ client: { nom: "TEST" }, aujourdhui: "2026-12-16", etapes: [{ id: "e1", dossier_id: "d1", etape: "signature", statut: "terminee" }, { id: "e2", dossier_id: "d1", etape: "collecte", statut: "en_cours" }],
    dossiers: [{ id: "d1", statut: "actif", type_mission: "audit_patrimonial", reference: "INV-TEST", date_ouverture: "2026-01-01" }] });
  const absentes = f.chemin.filter((c) => !c.cliquable);
  assert.equal(absentes.length, 9);
  for (const c of absentes) { assert.equal(c.statutLibelle, "Étape absente"); assert.notEqual(c.etat, "fait"); }
  assert.match(FICHE, /cliquable: true, sous: x\.cliquable \? undefined : "Absente",/, "la pastille dit « Absente » et se déplie pour l'expliquer");
  assert.match(FICHE, /\{etapeEnLigne\(depliee, forcee\?\.geste \? forcee : null\) \?\? <EtatVideEtape T=\{T\} \/>\}/);
  assert.match(FICHE, /Étape absente : cette étape n'a pas été créée dans le parcours de la mission/);
  assert.match(FICHE, /const ligne = donnees\.etapes\.find\(\(x\) => x\.etape === cle\);\s*if \(!ligne\) return null;/, "aucune ligne : rien d'inventé");
});

test("8. gestes en ligne = le panneau d'étape existant (mêmes écritures, mêmes droits), sans son enveloppe ; échéance en retard en rouge", () => {
  assert.match(CARTE, /export function PanneauEtape\(\{[^}]*enLigne = false, gesteInitial = null, suivante = null, onSuivanteDemarree = null(?:, lignesDossier = null)? \}\)/);
  assert.match(CARTE, /if \(enLigne\) return <div data-etape-en-ligne=\{cle\}[^>]*>\{contenu\}<\/div>;/, "en ligne : pas de voile ni de panneau latéral");
  assert.match(CARTE, /role="dialog"[\s\S]*?\{contenu\}/, "le panneau latéral (autres entrées) garde le même contenu");
  assert.match(CARTE, /preparerGeste\(etape, geste\.cle, saisie, aujourdhui\)/, "mêmes gestes préparés");
  assert.equal((CARTE.match(/from\("invest_dossier_etapes"\)\.update\(patch\)/g) || []).length, 1, "une seule écriture, la même qu'avant");
  assert.match(CARTE, /echeance\.depassee \? \{ color: "#b91c1c"/, "échéance dépassée en rouge");
  assert.match(FICHE, /<PanneauEtape key=\{`\$\{cle\}-\$\{ligne\.id\}`\} enLigne T=\{T\} cle=\{cle\} dossier=\{fiche\.dossier\} clos=\{e\.clos\}/);
  for (const [nom, src] of [["MissionUi", UI], ["MissionEnsemble", ENSEMBLE]]) assert.ok(!/supabase/.test(src), `${nom} : affichage seul`);
  for (const m of ["src/Invest/dossiers/ficheDossierVue.mjs", "src/Invest/dossiers/offre2Vue.mjs"]) assert.ok(!/supabase|Date\.now|new Date\(\)/.test(sansCommentaires(lire(m))), `${m} reste pur`);
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
