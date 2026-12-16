#!/usr/bin/env node
// Vérifie la tâche 4 du projet simplification-crm : la mission en 5 onglets et son chemin d'étapes.
//
//   node scripts/verif-crm-mission-chemin.mjs
//
// Sans base ni réseau : modules purs exécutés (ficheDossierVue.mjs, offre2Vue.mjs, ficheOffres.mjs) sur des données
// fictives (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - fiche mission (Offre 3 et autres) : 5 onglets ; les 9 blocs d'avant tous présents, empilés avec titre et ancre ;
//     les étapes de chaque onglet = union des onglets regroupés ;
//   - mission Offre 2 : 5 onglets aussi, les 7 écrans d'avant tous présents ;
//   - chaque ancien nom d'onglet → nouvel onglet + défilement jusqu'à son bloc ; tous les liens internes restent valides ;
//   - chemin d'étapes en tête de mission : cliquable (tâche 6 : le clic déplie l'étape sous le chemin, voir
//     verif-crm-etape-depliee), même étape en cours que la frise de la
//     fiche client (friseDossier / carte.etape) ; bloquée en rouge, faite en vert, en cours en couleur de la marque ;
//   - le nom du client n'est plus répété dans l'en-tête (le fil d'Ariane le porte).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/dossiers/ficheDossierVue.mjs";
import * as O2 from "../src/Invest/dossiers/offre2Vue.mjs";
import { friseDossier, construireMissions } from "../src/Invest/crm/ficheOffres.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const FICHE = sansCommentaires(lire("src/Invest/dossiers/FicheDossier.jsx"));
const OFFRE2 = sansCommentaires(lire("src/Invest/dossiers/MissionOffre2.jsx"));
const UI = sansCommentaires(lire("src/Invest/dossiers/MissionUi.jsx"));
const OFFRES = sansCommentaires(lire("src/Invest/crm/ficheOffres.mjs"));
const PLEINE = sansCommentaires(lire("src/Invest/crm/MissionPleinePage.jsx"));
const ECRANS_INTERNES = ["AnalyseMission", "StrategieMission", "FinancementMission"].map((n) => sansCommentaires(lire(`src/Invest/dossiers/${n}.jsx`))).join("\n");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// Les 9 onglets d'avant et leurs étapes (référence figée de la version précédente).
const ANCIENS = { projet: ["collecte"], situation: ["collecte"], documents: ["documents"], analyse: ["analyse"], strategie: ["strategie"],
  opportunites: ["recherche", "opportunites"], financement: ["financement"], acquisition: ["structuration", "acquisition", "suivi"] };
const ATTENDU = { projet: "preparation", situation: "preparation", documents: "preparation", analyse: "etude", strategie: "etude",
  opportunites: "recherche", financement: "achat", acquisition: "achat" };

test("1. fiche mission : 5 onglets — Vue d'ensemble · Préparation · Étude · Recherche · Achat", () => {
  assert.deepEqual(V.ONGLETS_FICHE.map((o) => o.cle), ["ensemble", "preparation", "etude", "recherche", "achat"]);
  assert.deepEqual(V.ONGLETS_FICHE.map((o) => o.libelle), ["Vue d'ensemble", "Préparation", "Étude", "Recherche", "Achat"]);
  assert.match(FICHE, /ONGLETS_FICHE\.map\(\(o\) =>/, "la barre d'onglets lit ONGLETS_FICHE");
});

test("2. chaque ancien nom d'onglet → nouvel onglet ET son bloc ; une clé inconnue → Vue d'ensemble", () => {
  for (const [ancien, nouveau] of Object.entries(ATTENDU)) {
    assert.deepEqual(V.cibleOngletFiche(ancien), { onglet: nouveau, ancre: ancien }, ancien);
    assert.ok(V.ONGLETS_FICHE.find((o) => o.cle === nouveau).blocs.some((b) => b.cle === ancien), `${ancien} est un bloc de ${nouveau}`);
  }
  for (const o of V.ONGLETS_FICHE) assert.deepEqual(V.cibleOngletFiche(o.cle), { onglet: o.cle, ancre: null });
  assert.deepEqual(V.cibleOngletFiche("inconnu"), { onglet: "ensemble", ancre: null });
  assert.deepEqual(V.cibleOngletFiche(undefined), { onglet: "ensemble", ancre: null });
  assert.match(FICHE, /const setOnglet = \(cle\) => \{ const c = cibleOngletFiche\(cle\); setOngletBrut\(c\.onglet\); setAncre\(/, "tout changement d'onglet passe par la redirection");
  assert.match(FICHE, /useDefilerVersBloc\(ancre, onglet, !!fiche\)/, "l'écran défile jusqu'au bloc");
  assert.match(UI, /document\.getElementById\(`mission-bloc-\$\{ancre\.cle\}`\)/);
  assert.match(UI, /scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
});

test("3. les 9 blocs d'avant sont tous présents, chacun dans son nouvel onglet, avec un titre et une ancre", () => {
  assert.match(FICHE, /\{onglet === "ensemble" && <VueEnsemble /, "Vue d'ensemble");
  const composant = { projet: "<Carte T={T}><ProjetSituationCard ", situation: "<Carte T={T}><SituationPatrimonialeCard ", documents: "<DocumentsMission ",
    analyse: "<AnalyseMission ", strategie: "<StrategieMission ", opportunites: "<Opportunites ", financement: "<FinancementMission ", acquisition: "<AcquisitionMission " };
  for (const o of V.ONGLETS_FICHE.filter((x) => x.blocs)) {
    const debut = FICHE.indexOf(`{onglet === "${o.cle}" && <>`);
    assert.ok(debut > 0, `rendu de l'onglet ${o.cle}`);
    const corps = FICHE.slice(debut, FICHE.indexOf("</>}", debut));
    for (const b of o.blocs) {
      assert.ok(corps.includes(`<SectionEmpilee T={T} cle="${b.cle}" libelle="${b.libelle}">${composant[b.cle]}`), `bloc ${b.cle} dans ${o.cle}`);
    }
  }
  assert.equal(Object.keys(composant).length + 1, 9, "9 blocs : Vue d'ensemble + 8 blocs de travail");
  assert.match(UI, /<section id=\{`mission-bloc-\$\{cle\}`\}/, "chaque bloc porte son ancre");
  assert.match(UI, /<h3 [^>]*>\{libelle\}<\/h3>/, "chaque bloc porte son titre");
  assert.ok(!/onglet === "(projet|situation|documents|analyse|strategie|opportunites|financement|acquisition)"/.test(FICHE), "plus d'onglet ancien rendu seul");
});

test("4. les étapes de chaque onglet = union des onglets regroupés (rien de perdu pour le lien étapes ↔ onglets)", () => {
  for (const o of V.ONGLETS_FICHE.filter((x) => x.blocs)) {
    const union = [...new Set(o.blocs.flatMap((b) => ANCIENS[b.cle]))];
    assert.deepEqual([...o.etapes].sort(), union.sort(), o.cle);
  }
  const toutes = new Set(V.ONGLETS_FICHE.flatMap((o) => o.etapes || []));
  for (const e of Object.values(ANCIENS).flat()) assert.ok(toutes.has(e), `étape ${e} rattachée`);
  assert.deepEqual(V.ONGLETS_FICHE.filter((o) => o.enPreparation).map((o) => o.cle), []);
});

test("5. liens internes de la mission : tous les onOnglet(…) et les alertes mènent à un onglet ET à un bloc existants", () => {
  const cles = new Set([...`${FICHE}\n${ECRANS_INTERNES}`.matchAll(/onOnglet\("([a-z_]+)"\)/g)].map((m) => m[1]));
  assert.ok(cles.size >= 5, `liens trouvés : ${[...cles].join(", ")}`);
  for (const c of cles) {
    const cible = V.cibleOngletFiche(c);
    assert.notEqual(cible.onglet, "ensemble", `« ${c} » ne retombe pas sur la Vue d'ensemble`);
    assert.ok(V.ONGLETS_FICHE.find((o) => o.cle === cible.onglet).blocs.some((b) => b.cle === cible.ancre), `« ${c} » → bloc ${cible.ancre}`);
  }
  // « Ouvrir » Projet / Situation de la Vue d'ensemble (Offre 3) : étape Collecte dépliée sur place (16/12/2026), plus de changement d'onglet.
  assert.equal((FICHE.match(/onClick=\{\(\) => onOuvrirEtape\("collecte"\)\}>Ouvrir<\/button>/g) || []).length, 2, "« Ouvrir » Projet et Situation → étape Collecte sur place");
  // Alertes (exemple issu des tests, données fictives) : la situation à corriger et le projet à revérifier.
  const al = V.alertesFiche({ collecte: { invest_postes_financiers: [{ verification_statut: "a_corriger" }] }, questionnaire: { data: {}, statut: "a_verifier" } });
  assert.deepEqual(al.map((a) => V.cibleOngletFiche(a.onglet)), [{ onglet: "preparation", ancre: "situation" }, { onglet: "preparation", ancre: "projet" }]);
  assert.match(FICHE, /onClick=\{\(\) => setOnglet\(al\.onglet\)\}/);
});

test("6. mission Offre 2 : 5 onglets, les 7 écrans d'avant tous présents, anciens noms → nouvel onglet + bloc", () => {
  assert.deepEqual(O2.NAV_OFFRE2.map((o) => o.libelle), ["Vue d'ensemble", "Projet", "Recherche & biens", "Achat", "Travaux & transmission"]);
  for (const [ancien, cible] of Object.entries({ offre: ["achat", "offre"], acquisition: ["achat", "offre"], financement: ["achat", "financement"],
    travaux: ["suite", "travaux"], transmission: ["suite", "transmission"], opportunites: ["biens", null], situation: ["projet", null], analyse: ["projet", null] })) {
    assert.deepEqual(O2.cibleMission(ancien), { onglet: cible[0], ancre: cible[1] }, ancien);
  }
  for (const ecran of ["MissionEnsemble", "MissionProjet", "MissionBiens"]) assert.match(OFFRE2, new RegExp(`<${ecran} T=\\{T\\} \\{\\.\\.\\.ctx\\} />`), ecran);
  for (const [cle, libelle, ecran] of [["offre", "Offre & acquisition", "MissionOffreAcquisition"], ["financement", "Financement", "MissionFinancement"],
    ["travaux", "Travaux", "MissionTravaux"], ["transmission", "Transmission", "MissionTransmission"]]) {
    assert.ok(OFFRE2.includes(`<SectionEmpilee T={T} cle="${cle}" libelle="${libelle}"><${ecran} T={T} {...ctx} /></SectionEmpilee>`), ecran);
  }
  assert.match(OFFRE2, /const setOnglet = \(cle\) => \{ const c = cibleMission\(cle\);/, "naviguer(…) et setOnglet passent par la redirection");
  assert.match(OFFRE2, /useDefilerVersBloc\(ancre, onglet, !!m\)/);
});

// Parcours fictif : signature et collecte faites, documents en cours, analyse bloquée (exemple issu des tests, données fictives).
const ETAPES = [["signature", "terminee"], ["collecte", "terminee"], ["documents", "en_cours"], ["analyse", "bloquee"], ["strategie", "a_venir"], ["recherche", "non_applicable"]]
  .map(([etape, statut], i) => ({ id: `e${i}`, dossier_id: "d1", etape, statut }));
const ficheDe = (etapes) => V.construireFiche({ client: { nom: "TEST", prenom: "Fictif" }, aujourdhui: "2026-12-15", etapes,
  dossiers: [{ id: "d1", statut: "actif", type_mission: "audit_patrimonial", reference: "INV-TEST", date_ouverture: "2026-01-01" }] });

test("7. chemin d'étapes : 11 étapes, même étape en cours que la frise de la fiche client (friseDossier → carte.etape)", () => {
  for (const etapes of [ETAPES, ETAPES.map((e) => (e.etape === "analyse" ? { ...e, statut: "en_cours" } : e)), ETAPES.filter((e) => e.statut === "terminee")]) {
    const f = ficheDe(etapes), fr = friseDossier({ etapes });
    assert.equal(f.chemin.length, 11);
    assert.deepEqual(f.chemin.map((c) => c.libelle), fr.etapes.map((e) => e.libelle), "mêmes étapes, même ordre");
    assert.equal(f.chemin.find((c) => c.courante)?.libelle ?? null, fr.courante, "même étape en cours");
    assert.equal(f.chemin.find((c) => c.courante)?.cle ?? null, f.pilotage?.principale?.cle ?? null, "= étape principale du bandeau de mission");
    // La frise compte une étape non applicable comme close ; le chemin la montre barrée (« na ») plutôt que « faite ».
    for (const c of f.chemin) assert.equal(["fait", "na"].includes(c.etat), fr.etapes.find((e) => e.cle === c.cle).etat === "fait", `${c.cle} close des deux côtés`);
  }
  assert.match(OFFRES, /frise = offre3 \? friseOffre3\(\{ donnees, dossier: d, etapes: mesEtapes \}\) : friseDossier\(\{ etapes: mesEtapes \}\);/, "carte.etape lit friseDossier");
  assert.match(OFFRES, /const etapeMission = offre3 \? friseDossier\(\{ etapes: mesEtapes \}\)\.courante : frise\.courante;/, "Offre 3 : étape du chemin, pas de l'étude");
  assert.match(OFFRES, /etape: etapeMission \|\| null,/);
  const f = ficheDe(ETAPES), par = Object.fromEntries(f.chemin.map((c) => [c.cle, c]));
  assert.equal(par.analyse.etat, "bloque"); assert.equal(par.analyse.courante, true, "une étape bloquée prime (etapeCourante)");
  assert.equal(par.signature.etat, "fait"); assert.equal(par.documents.etat, "cours"); assert.equal(par.strategie.etat, "avenir"); assert.equal(par.recherche.etat, "na");
  assert.equal(par.opportunites.cliquable, false, "étape absente : non cliquable");
  assert.equal(par.opportunites.statutLibelle, "Étape absente", "une absence reste visible, jamais présentée comme faite");
  assert.notEqual(par.opportunites.etat, "fait");
  const vide = ficheDe([]);
  assert.equal(vide.chemin.filter((c) => c.courante || c.etat === "fait").length, 0, "aucune ligne d'étape : rien d'inventé");
});

test("8. chemin d'étapes à l'écran : en tête, cliquable (déplie l'étape sur place, tâche 6), couleurs, défilement horizontal", () => {
  assert.match(FICHE, /<CheminEtapes T=\{T\} pastilles=\{fiche\.chemin\.map\(/, "fiche mission : le chemin lit fiche.chemin");
  assert.match(FICHE, /onClic=\{\(x\) => \{ setDemande\(null\); setDepliee\(\(c\) => basculerDepliee\(c, x\.cle\)\); \}\} ouverte=\{depliee\} \/>/, "clic = étape dépliée sous le chemin (tâche 6)");
  assert.match(FICHE, /<PanneauEtape key=\{`\$\{cle\}-\$\{ligne\.id\}`\} enLigne /, "les gestes du panneau d'étape existant, affichés en ligne");
  assert.ok(FICHE.indexOf("<CheminEtapes") < FICHE.indexOf("Dossier Invest · {e.reference}"), "le chemin est en tête de l'en-tête");
  assert.ok(!/<Parcours T=\{T\} parcours=\{fiche\.parcours\} onOuvrir=\{setPanneau\} \/>\}\s*<\/section>/.test(FICHE), "plus de second parcours à 11 étapes sous l'en-tête");
  assert.match(FICHE, /\{phasesOuvertes && <ParcoursOffre T=\{T\} offre=\{fiche\.offre\}/, "phases et gestes de l'offre toujours accessibles");
  // Offre 2 : les jalons de la frise de la mission, clic = jalon déplié sous le chemin (tâche 6), gestes de son étape en ligne.
  assert.match(OFFRE2, /<CheminEtapes T=\{T\} pastilles=\{pastilles\} onClic=\{ouvrirJalon\} ouverte=\{depliee\} \/>/);
  assert.match(OFFRE2, /const pastilles = m\.frise\.jalons\.map\(/, "mêmes données que la frise de la mission, aucun recalcul");
  assert.match(OFFRE2, /const ouvrirJalon = \(pa\) => \{ setDemande\(null\); deplierJalon\(pa\.cle\); \};/);
  assert.match(OFFRE2, /etapeOuverte\s*\? \(etapeEnLigne\?\.\(etapeOuverte, /, "l'étape du jalon s'affiche en ligne");
  assert.match(OFFRE2, /const etapeOuverte = forcee\?\.etape \|\| jalonOuvert\?\.etape \|\| null;/, "par défaut, l'étape du jalon (etapeDuJalon)");
  // Tâche 7 : les autres entrées vers une étape l'ouvrent sur place (plus de panneau latéral depuis la mission).
  assert.match(sansCommentaires(lire("src/Invest/dossiers/FicheDossier.jsx")), /onOuvrirEtape=\{ouvrirSurPlace\}/);
  assert.ok(!/FriseMission/.test(OFFRE2 + UI), "l'ancienne frise est remplacée, pas doublée");
  const parcours = [{ cle: "signature", present: true, statut: "terminee" }, { cle: "collecte", present: true, statut: "en_cours", active: true },
    { cle: "documents", present: true, statut: "a_venir" }, { cle: "analyse", present: false }];
  assert.equal(O2.etapeDuJalon("projet", parcours, "collecte"), "collecte");
  assert.equal(O2.etapeDuJalon("projet", parcours, null), "collecte", "à défaut : l'étape active");
  assert.equal(O2.etapeDuJalon("offre", parcours, "collecte"), null, "jalon sans étape : seules ses informations clés se déplient");
  assert.match(OFFRE2, /ETAPE_VERS_JALON\[principale\.cle\] === j\.cle \? principale\.libelle/, "l'étape du bandeau client est rappelée sous le jalon en cours");
  // Couleurs : faite en vert, en cours couleur de la marque, bloquée en rouge, à venir grise ; défilement horizontal sur mobile.
  assert.match(UI, /import \{ MARQUE \} from "\.\.\/\.\.\/constants";/);
  assert.match(UI, /p\.etat === "bloque" \? COULEURS\.bloque : p\.courante \? MARQUE\.bleu700 : p\.etat === "fait" \? COULEURS\.termine/);
  assert.match(UI, /overflowX: "auto"/);
  assert.match(UI, /aria-current=\{p\.courante \? "step" : undefined\}/);
  assert.match(UI, /disabled=\{!p\.cliquable\}/);
});

test("9. en-tête allégé : le nom du client n'est plus répété (le fil d'Ariane le porte) ; référence, offre, statut, conseiller restent", () => {
  assert.ok(!/fontSize: 20, fontWeight: 900, color: T\.text, marginTop: 1 \}\}>\{fiche\.client\.nom\}/.test(FICHE));
  assert.ok(!/\{fiche\.client\.nom\}/.test(OFFRE2), "mission Offre 2");
  assert.equal((FICHE.match(/\{fiche\.client\.nom\}/g) || []).length, 1, "seul le message « pas encore de Dossier Invest » le cite");
  assert.match(PLEINE, /\{ libelle: client \? nomAffiche\(client\) : "Client", onClick: \(\) => onClient\("ensemble"\) \}/, "le fil d'Ariane porte le client");
  assert.match(FICHE, /Dossier Invest · \{e\.reference\}/); assert.match(FICHE, /Conseiller : \{e\.conseiller\}/); assert.match(FICHE, /\{e\.statutLibelle\}/);
  assert.match(OFFRE2, /\{e\.reference\} · \{e\.offre\.court/); assert.match(OFFRE2, /Conseiller : <b/); assert.match(OFFRE2, /\{e\.statutLibelle\}/);
});

test("10. présentation seule : modules purs, aucune écriture nouvelle", () => {
  for (const m of ["src/Invest/dossiers/ficheDossierVue.mjs", "src/Invest/dossiers/offre2Vue.mjs"]) {
    assert.ok(!/supabase|Date\.now|new Date\(\)/.test(sansCommentaires(lire(m))), `${m} reste pur`);
  }
  assert.ok(!/supabase/.test(UI), "MissionUi : affichage seul");
  assert.ok(!/from\("invest_dossier_etapes"\)\.(update|insert|delete|upsert)/.test(FICHE + OFFRE2), "le parcours n'est jamais réécrit");
});

test("11. Offre 3 : l'étape du bandeau client = l'étape en cours du chemin de la mission (pas l'avancement de l'étude)", () => {
  // Exemple issu des tests, données fictives : étude patrimoniale renseignée, parcours avec l'analyse bloquée.
  const dossier = { id: "d1", statut: "actif", type_mission: "audit_patrimonial", reference: "INV-TEST", date_ouverture: "2026-01-01" };
  const vue = { missionsEnCours: [{ dossierId: "d1", offre: { code: "offre3", libelle: "Offre 3", court: "Offre 3" }, reference: "INV-TEST", jalon: "Jalon fictif", blocages: [] }] };
  const structuration = { id: "s1", donnees: { collecte: { situation_familiale: "Marié" } } };
  const carte = (etapes) => construireMissions({ vue, dossiers: [dossier], etapes, structuration, client: { nom: "TEST" }, aujourdhui: "2026-12-16" }).enCours.find((c) => c.dossierId === "d1");
  const f = ficheDe(ETAPES);
  assert.equal(carte(ETAPES).etape, f.chemin.find((c) => c.courante).libelle, "même étape que le chemin");
  assert.equal(carte(ETAPES).frise.source === "etapes", false, "la frise de la carte Offre 3 garde l'avancement de l'étude");
  const sansActive = ETAPES.filter((e) => e.statut === "terminee");
  assert.equal(ficheDe(sansActive).chemin.some((c) => c.courante), false);
  assert.equal(carte(sansActive).etape, null, "aucune étape en cours sur le chemin : rien d'inventé (pas de repli sur le jalon)");
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
