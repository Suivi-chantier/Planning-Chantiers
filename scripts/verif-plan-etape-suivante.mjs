#!/usr/bin/env node
// Vérifie que « Étape suivante » (et les étapes, et les boutons des blocages) de la barre
// d'avancement de Profero Plan ne semblent jamais sans effet (correctif du 18/12/2026 :
// écran de François sur téléphone, étape 3 « en cours », « j'ai beau appuyer, il ne se passe rien »).
//
//   node scripts/verif-plan-etape-suivante.mjs
//
//   1. chaque étape (1 à 6, étude vide, blocages) nomme une cible d'action qui EXISTE dans les
//      composants, à l'endroit attendu (bouton d'import, de validation, de recherche…) ;
//   2. étape 3 : « Valider techniquement le niveau » tant que la validation technique n'a jamais
//      été faite ; texte actuel sinon ; la ligne d'explication reprend la règle du module de validation
//      (bloquant : éléments ou contraintes non confirmés ; réserves : inconnues), contrôlée sur le module ;
//   3. une cible repliée est ouverte (section « Validation technique du niveau », fiche ouverte à la
//      place de la revue, sous-onglet de la découpe) ;
//   4. mise en évidence : défilement sous la barre d'onglets collée en haut, focus, contour ~1,5 s,
//      « réduire les animations » respecté ; même effet si la cible est déjà à l'écran ;
//   5. modules purs, branchement, journal.
//
// Données : cas de test de Profero Plan (tests/division/, données fictives) et petits états fictifs.
// Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOS = "src/Division/ecrans";
const SRC = (f) => lire(`${DOS}/${f}`);
const A = await charger(`${DOS}/etude/avancementEtude.mjs`);
const CA = await charger(`${DOS}/etude/ciblesAction.mjs`);
const V = await charger("src/Division/contraintes/validationNiveau.mjs");
const { bilanPreparation, NO_ENTRANCE_MSG } = await charger("src/Division/releve/bilan.mjs");
const REL = JSON.parse(lire("tests/division/releve/cas-releve.json"));
const USA = JSON.parse(lire("tests/division/usages/cas-usages.json"));

// ── Données de test (fictives) ───────────────────────────────────────────────
const bilanDe = (nom) => {
  const e = REL.bilans.find((x) => x.nom === nom).entrees;
  return bilanPreparation({ niveau: e.niveau, nbNiveaux: e.nb_niveaux, ficheNiveau: e.fiche_niveau, ficheBatiment: e.fiche_batiment,
    plan: e.plan, statutGeometrie: e.statut_geometrie, preparation: e.preparation, reglesNonEvaluables: e.regles_non_evaluables, aVariante: e.a_variante });
};
const PRET = bilanDe("plateau préparé (setup des tests : variante redécoupée, usages proposés)");
const SANS_ENTREE = bilanDe("plateau : aucune entrée");
const etatsU = USA.parcours[0].etapes.map((x) => x.attendu?.state).filter(Boolean);
const PROPOSES = etatsU.find((st) => Object.values(st.use_status || {}).includes("PROPOSED"));
const statut = (g, t = "NONE") => ({ geometry: { status: g }, technical: { status: t } });
const lecture = (x = {}) => ({ charge: true, erreur: null, bilan: PRET, erreurPreparation: null, selection: null, generations: [], variantes: [],
  usages: { variante: null, revision: null }, ...x });
const av = ({ plans = { rdc: { version: 1 } }, statuts = { rdc: statut("VALIDATED") }, lectures = { rdc: lecture() } } = {}) =>
  A.avancementEtude({ niveaux: { charge: true, liste: [{ id: "rdc", libelle: "RDC" }], erreur: null }, plans: { charge: true, parNiveau: plans, erreur: null },
    statuts: { charge: true, parNiveau: statuts, erreur: null }, lectures });
const fait = (x = {}) => lecture({ selection: { scenario_id: "s1" }, ...x });

// ── 0. Cibles nommées et présentes dans les composants ───────────────────────
const sources = [];
const parcourir = (d) => { for (const f of readdirSync(join(racine, d))) { const p = `${d}/${f}`; if (statSync(join(racine, p)).isDirectory()) parcourir(p); else if (/\.jsx?$/.test(f)) sources.push(p); } };
parcourir(DOS);
const ou = (nom) => {
  const cle = Object.entries(CA.CIBLES_ACTION).find(([, v]) => v === nom)?.[0];
  const motifs = [`data-plan-cible-action="${nom}"`, `cibleAction(CIBLES_ACTION.${cle})`, `cible={CIBLES_ACTION.${cle}}`, `data-plan-cible-action={CIBLES_ACTION.${cle}}`];
  return sources.filter((f) => motifs.some((m) => lire(f).includes(m))).map((f) => f.slice(DOS.length + 1));
};
const ATTENDU = {
  "ajouter-niveau": "BlocBatiments.jsx", "ajouter-batiment": "BlocBatiments.jsx", "importer-releve": "plan/BlocImport.jsx",
  "valider-geometrie": "plan/ValidationGeometrie.jsx", "validation-technique": "contraintes/ValidationTechnique.jsx", "revue-contraintes": "contraintes/RevueGuidee.jsx",
  "placer-entree": "contraintes/EcranContraintes.jsx", "corriger-recouvrement": "plan/CorrectionRecouvrement.jsx", "plan-recouvrement": "plan/VuePlan.jsx",
  "lancer-recherche": "decoupes/ParametresGeneration.jsx", "retenir-scenario": "decoupes/CarteScenario.jsx", "resultats-recherche": "decoupes/ResultatsGeneration.jsx",
  "copie-travail": "usages/PanneauUsages.jsx", "affecter-usages": "usages/PanneauUsages.jsx", "exporter": "exports/PanneauExports.jsx",
};
ok(JSON.stringify(Object.values(CA.CIBLES_ACTION).sort()) === JSON.stringify(Object.keys(ATTENDU).sort()), `${Object.keys(ATTENDU).length} cibles d'action nommées`);
for (const [nom, f] of Object.entries(ATTENDU)) ok(ou(nom).includes(f), `cible « ${nom} » posée dans ${f}`);
ok(/data-plan-cible-action="importer-releve"[^>]*>|onClick=\{\(\) => entree\.current\?\.click\(\)\} disabled=\{occupe\} data-plan-cible-action="importer-releve"/.test(SRC("plan/BlocImport.jsx"))
  && /data-plan-v2-valider-geometrie="" data-plan-cible-action="valider-geometrie"/.test(SRC("plan/ValidationGeometrie.jsx"))
  && /data-plan-v2-lancer="" data-plan-cible-action="lancer-recherche"/.test(SRC("decoupes/ParametresGeneration.jsx"))
  && /data-plan-v2-retenir=\{sc\.rank\} data-plan-cible-action="retenir-scenario"/.test(SRC("decoupes/CarteScenario.jsx")),
  "les cibles des étapes 1, 2 et 4 sont les boutons d'action eux-mêmes (Importer, Valider la géométrie, Lancer la recherche, Retenir ce scénario)");

// ── 1. Chaque étape mène à une cible réelle ──────────────────────────────────
const existe = (cible) => Array.isArray(cible.action) && cible.action.length > 0 && cible.action.every((n) => Object.values(CA.CIBLES_ACTION).includes(n));
const cas = [
  ["étude vide", A.avancementEtude({ niveaux: { charge: true, liste: [], erreur: null }, plans: { charge: true, parNiveau: {}, erreur: null }, statuts: { charge: true, parNiveau: {}, erreur: null } }), "ajouter-niveau"],
  ["1. plan à importer", av({ plans: {}, statuts: {}, lectures: {} }), "importer-releve"],
  ["2. géométrie à valider", av({ statuts: { rdc: statut("NONE") } }), "valider-geometrie"],
  ["3. validation technique jamais faite", av(), "validation-technique"],
  ["3. validation technique à refaire", av({ statuts: { rdc: statut("VALIDATED", "STALE") } }), "validation-technique"],
  ["3. validation technique refusée", av({ statuts: { rdc: statut("VALIDATED", "REFUSED") } }), "validation-technique"],
  ["3. entrée à placer", av({ lectures: { rdc: lecture({ bilan: SANS_ENTREE }) } }), "placer-entree"],
  ["4. aucune recherche", av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") } }), "lancer-recherche"],
  ["4. recherche faite, rien de retenu", av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ generations: [{ statut: "COMPLETED" }] }) } }), "retenir-scenario"],
  ["4. recherche refusée", av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ generations: [{ statut: "REFUSED", diagnostics: { reasons: ["Aucune pièce fermée"] } }] }) } }), "lancer-recherche"],
  ["5. sans variante", av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: fait() } }), "copie-travail"],
  ["5. usages proposés", av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: fait({ usages: { variante: { id: "v1" }, revision: { etat: PROPOSES } } }) } }), "affecter-usages"],
];
for (const [nom, a, premiere] of cas) {
  ok(existe(a.suivante.cible) && a.suivante.cible.action[0] === premiere,
    `${nom} : « Étape suivante : ${a.suivante.texte} » → onglet ${a.suivante.cible.onglet}${a.suivante.cible.vuePlan ? ` › ${a.suivante.cible.vuePlan}` : ""}, cible « ${a.suivante.cible.action.join(" » puis « ")} »`);
  ok(a.etapes.every((x) => existe(x.cible)), `${nom} : chacune des 6 étapes de la barre nomme une cible existante`);
}
{
  const a = av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: fait({ usages: { variante: { id: "v1" }, revision: { etat: PROPOSES } } }) } });
  ok(a.etapes.find((x) => x.cle === "export").cible.action[0] === "exporter", "6. export : cible « exporter » (cartes de téléchargement)");
  const r = a.suivante.cible;
  ok(r.onglet === "usages" && r.niveauId === "rdc", "la cible accompagne l'onglet et le niveau où agir");
}
const BA = await charger(`${DOS}/etude/blocagesActions.mjs`);
{
  const act = BA.actionsBlocages({ blocages: [NO_ENTRANCE_MSG] });
  ok(act[0].action.cible.action[0] === "placer-entree", "bouton « Placer l'entrée » d'un blocage : cible « Que voulez-vous placer ? »");
  ok(/action: \[CIBLES_ACTION\.corrigerRecouvrement, CIBLES_ACTION\.planRecouvrement\]/.test(lire(`${DOS}/etude/blocagesActions.mjs`)),
    "bouton « Voir les pièces qui se recouvrent » : cible le panneau de correction, sinon le plan");
}

// ── 2. Étape 3 : texte selon ce qui manque, règle de la validation ───────────
{
  const jamais = av();
  ok(jamais.suivante.texte === "Valider techniquement le niveau" && jamais.suivante.manque === "validation_jamais_faite",
    "validation technique jamais faite : « Étape suivante : Valider techniquement le niveau »");
  ok(av({ statuts: { rdc: statut("VALIDATED", "STALE") } }).suivante.texte === "Compléter et valider les contraintes", "validation déjà faite puis plan modifié : texte actuel « Compléter et valider les contraintes »");
  ok(av({ statuts: { rdc: statut("VALIDATED", "REFUSED") } }).suivante.texte === "Voir le refus de la validation technique", "validation refusée : « Voir le refus de la validation technique » (résultat et ✕ dans la section)");
  ok(av({ lectures: { rdc: lecture({ bilan: SANS_ENTREE }) } }).suivante.texte === "Placer l'entrée", "blocage connu : le bouton du blocage, inchangé");
  ok(av({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ generations: [{ statut: "REFUSED" }] }) } }).suivante.texte === "Revoir les paramètres et relancer la recherche",
    "recherche refusée : « Revoir les paramètres et relancer la recherche » (onglet Paramètres), plus « Voir la recherche refusée » sans rien à voir");
}
{
  // Règle affichée = comportement du module (états fictifs).
  const base = { objects: { w1: { element_type: "WALL", classification: "CONFIRMED" }, r1: { element_type: "ROOM", classification: "CONFIRMED" } }, constraints: {} };
  const reserves = V.validationTechnique(base, true);
  const propose = structuredClone(base); propose.objects.w1.classification = "PROPOSED";
  const contrainte = structuredClone(base); contrainte.constraints.c1 = { type: "CEILING_HEIGHT", confirmation: "PROPOSED", values: { height_m: 2.5 }, target_stable_id: "r1" };
  ok(reserves.statut === "VALIDATED_WITH_RESERVES" && reserves.bloquants.length === 0 && reserves.reserves.map((x) => x.code).join() === "STRUCTURE_UNKNOWN,CEILING_HEIGHT_UNKNOWN",
    "module : nature des murs et hauteurs inconnues → validé avec réserves (n'empêchent pas de valider)");
  ok(V.validationTechnique(propose, true).statut === "REFUSED" && V.validationTechnique(contrainte, true).bloquants.some((b) => b.code === "CONSTRAINTS_UNCONFIRMED"),
    "module : élément proposé ou contrainte non confirmée → refusé");
  ok(/refusée tant qu'un élément proposé ou une contrainte n'est pas confirmé/.test(V.REGLE_VALIDATION_TECHNIQUE)
    && /nature des murs, hauteurs sous plafond, valeurs de contraintes\) n'empêchent pas de valider/.test(V.REGLE_VALIDATION_TECHNIQUE),
    `règle affichée : « ${V.REGLE_VALIDATION_TECHNIQUE} »`);
  const B = SRC("etude/BarreAvancement.jsx");
  ok(/data-plan-avancement-aide-validation/.test(B) && /\{REGLE_VALIDATION_TECHNIQUE\}/.test(B) && /suivante\?\.cle === "releve" && MANQUE_VALIDATION\.has\(suivante\.manque\)/.test(B),
    "sous la barre, à l'étape 3 : la ligne qui dit ce que regarde la validation technique");
  ok(/\{REGLE_VALIDATION_TECHNIQUE\}/.test(SRC("contraintes/ValidationTechnique.jsx")), "même phrase dans la section « Validation technique du niveau » (un seul texte)");
}

// ── 3. Cibles repliées ouvertes ──────────────────────────────────────────────
const VT = SRC("contraintes/ValidationTechnique.jsx"), UI = SRC("contraintes/uiContraintes.jsx"), EC = SRC("contraintes/EcranContraintes.jsx"), PD = SRC("decoupes/PanneauDecoupes.jsx");
ok(/ouverte=\{false\} cible=\{CIBLES_ACTION\.validationTechnique\}/.test(VT) && /Valider techniquement le niveau/.test(VT) && /data-plan-cible-focus=""/.test(VT),
  "section « Validation technique du niveau » : repliée par défaut, cible nommée, le bouton reçoit le focus");
ok(/useOuvrirSiCible\(cible, \(\) => setOuv\(true\)\)/.test(UI), "section repliée visée : elle s'ouvre");
ok(/useOuvrirSiCible\(\[CIBLES_ACTION\.validationTechnique, CIBLES_ACTION\.revueContraintes\], \(\) => setSelection\(null\)\)/.test(EC),
  "Contraintes : une fiche ouverte laisse la place à la revue et à sa validation technique");
ok(/useOuvrirSiCible\(\[CIBLES_ACTION\.lancerRecherche\], \(\) => \{ setVarianteOuverte\(null\); setOnglet\("params"\); \}\)/.test(PD)
  && /useOuvrirSiCible\(\[CIBLES_ACTION\.retenirScenario, CIBLES_ACTION\.resultatsRecherche\], \(\) => \{ setVarianteOuverte\(null\); setOnglet\("results"\); \}\)/.test(PD),
  "Découpe : « Lancer la recherche » ouvre Paramètres, « Retenir un scénario » ouvre Résultats");

// ── 4. Mise en évidence ──────────────────────────────────────────────────────
const AT = lire(`${DOS}/etude/atteindreCible.js`);
ok(/scrollIntoView\?\.\(\{ block: "start", behavior: reduit\(\) \? "auto" : "smooth" \}\)/.test(AT) && /prefers-reduced-motion: reduce/.test(AT),
  "défilement jusqu'à la cible, sans animation si « réduire les animations »");
ok(/data-plan-etude-barre/.test(AT) && /el\.style\.scrollMarginTop = `\$\{marge\}px`/.test(AT) && /position: "sticky", top: 0/.test(SRC("etude/BarreOngletsEtude.jsx")),
  "téléphone : décalage de la hauteur de la barre d'onglets collée en haut (la cible n'est pas cachée dessous)");
ok(/focus\.focus\?\.\(\{ preventScroll: true \}\)/.test(AT) && /setAttribute\("tabindex", "-1"\)/.test(AT), "focus sur le bouton (ou la cible elle-même)");
ok(/el\.setAttribute\(ATTRIBUT_ATTEINTE, ""\)/.test(AT) && /removeAttribute\(ATTRIBUT_ATTEINTE\), DUREE_MISE_EN_EVIDENCE_MS/.test(AT) && CA.DUREE_MISE_EN_EVIDENCE_MS === 1500
  && /outline:3px solid \$\{VAR\.etat\.reserve\.bord\}/.test(AT) && /box-shadow:0 0 0 8px \$\{VAR\.etat\.reserve\.fond\}/.test(AT),
  "mise en évidence : contour et halo ~1,5 s, couleurs d'état de Profero Plan (clair et sombre)");
ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(AT), "aucune couleur codée en dur");
ok(/if \(!aLEcran\) el\.scrollIntoView/.test(AT) && AT.indexOf("poserStyle();") > AT.indexOf("if (!aLEcran)"),
  "cible déjà à l'écran : pas de défilement, mais focus et mise en évidence quand même");
ok(JSON.stringify(CA.choisirCible([true, true], 0)) === '{"index":0}' && JSON.stringify(CA.choisirCible([false, true], 100)) === '{"attendre":true}'
  && JSON.stringify(CA.choisirCible([false, true], CA.DELAI_REPLI_MS)) === '{"index":1}' && CA.choisirCible([false, false], CA.DELAI_ABANDON_MS).abandon === true,
  "cible préférée d'abord ; repli après lecture des données ; abandon si rien n'apparaît");
const EE = SRC("EcranEtude.jsx");
ok(/demande: d = null, action = null \}\) => \{/.test(EE) && /demanderCible\(action\); \};/.test(EE) && /setNiveauOuvert\(n\); if \(v\) setVuePlan\(v\); setOnglet\(o\);/.test(EE),
  "« Étape suivante », étapes et blocages : navigation puis cible atteinte (même si l'onglet était déjà ouvert)");
ok(!/scrollIntoView/.test(EC) && !/scrollIntoView/.test(SRC("plan/VuePlan.jsx").replace(/\/\/[^\n]*/g, "")),
  "un seul mécanisme : plus de défilement particulier pour « Placer l'entrée » ou les pièces qui se recouvrent");

// ── 5. Modules purs, journal ─────────────────────────────────────────────────
for (const f of ["etude/ciblesAction.mjs", "etude/avancementEtude.mjs"]) {
  const s = SRC(f).replace(/\/\/[^\n]*/g, "");
  ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(s) && SRC(f.replace(/\.mjs$/, ".js")).trim() === `export * from "./${f.split("/").pop()}";`,
    `${f} : module pur, façade .js`);
}
for (const f of ["contraintes/EcranContraintes.jsx", "decoupes/PanneauDecoupes.jsx", "etude/BarreAvancement.jsx", "plan/VuePlan.jsx"]) {
  const n = SRC(f).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-18" && x.type === "correctif" && /amène au bouton à utiliser/.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /Valider techniquement le niveau/.test(j.comment), "journal des mises à jour : correctif du 18/12/2026");

console.log(`verif-plan-etape-suivante : OK (${nb} contrôles)`);
