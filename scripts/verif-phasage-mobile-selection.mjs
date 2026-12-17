#!/usr/bin/env node
// Projet « Phasage sur téléphone, interface repensée (v2) » — tâche 3 :
// plusieurs tâches d'un coup (src/Renovation/selectionMobile.mjs +
// PhasageV2.jsx).
//
//   node scripts/verif-phasage-mobile-selection.mjs
//
// 1. Module pur, sur des exemples fictifs : appui long annulé quand le doigt
//    bouge, cocher / décocher, « Tout choisir » = tâches affichées avec le
//    filtre actif, tâches suivies en quantités exclues, ouvrier AJOUTÉ sans
//    jamais retirer, messages.
// 2. Écritures : les VRAIES fonctions du Phasage (updateOuvrages,
//    grouperEcritures, updateTache, toggleOuvrier, majAvancementTache) sont
//    extraites du fichier et exécutées sur un phasage fictif : « Fini » sur
//    3 tâches = UNE seule sauvegarde, les 3 tâches à 100 % ; hors groupe,
//    une écriture = une sauvegarde, comme avant.
// 3. Écran (lecture du source) : appui long, bandeau, barre d'actions, mêmes
//    fonctions que la feuille et l'ordinateur, téléphone seulement, cibles
//    ≥ 44 px, textes ≥ 15 px, ordinateur intact.
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DELAI_APPUI_LONG_MS, SEUIL_DEPLACEMENT_PX, POURCENTAGES_GROUPES, appuiDeplace, basculerChoix, ajouterChoix,
  idsVisibles, toutEstChoisi, choisirTout, tachesChoisies, cibleAvancement, cibleOuvrier,
  libelleBandeau, nbTaches, dateCourte, messageAvancement, messageOuvrier, messageDate, messagePiece,
} from "../src/Renovation/selectionMobile.mjs";
import { vueOuvrageDense, FILTRE_DEPASSEES } from "../src/Renovation/ouvrageDenseMobile.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const egal = (a, b, message) => exiger(JSON.stringify(a) === JSON.stringify(b), `${message} (attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)})`);
const ens = (s) => [...s].sort();

// ─── 1. Module pur — exemple issu des tests, données fictives ─────────────
egal([DELAI_APPUI_LONG_MS, SEUIL_DEPLACEMENT_PX], [500, 10], "appui long : 500 ms, annulé au-delà de 10 px");
egal(POURCENTAGES_GROUPES, [25, 50, 75, 100], "boutons groupés : 25 / 50 / 75 % / Fini (100 %)");
egal([appuiDeplace({ x: 0, y: 0 }, { x: 3, y: 4 }), appuiDeplace({ x: 0, y: 0 }, { x: 0, y: 11 }), appuiDeplace(null, { x: 50, y: 50 })],
  [false, true, false], "doigt qui bouge (défilement) : appui long annulé");
egal(ens(basculerChoix(new Set(["a"]), "b")), ["a", "b"], "toucher une ligne : coche");
egal(ens(basculerChoix(new Set(["a", "b"]), "b")), ["a"], "toucher une ligne cochée : décoche");
egal(ens(basculerChoix(null, 7)), ["7"], "ids en texte");
egal(ens(ajouterChoix(new Set(["a"]), "a")), ["a"], "appui long sur une tâche déjà choisie : reste choisie");

// « Tout choisir » = tâches AFFICHÉES par la vue dense (filtre actif, finies repliées).
const T = [
  { id: "a", nom: "FICTIF à faire dépassée", avancement: 40, heures_reelles: 5, heures_vendues: 2 },
  { id: "b", nom: "FICTIF à faire", avancement: 10, heures_reelles: 1, heures_vendues: 2 },
  { id: "c", nom: "FICTIF finie dépassée", avancement: 100, heures_reelles: 4, heures_vendues: 3 },
  { id: "d", nom: "FICTIF finie", avancement: 100, heures_reelles: 1, heures_vendues: 2 },
];
const E = T.map((t) => ({ tache: t, heuresReelles: t.heures_reelles, heuresVendues: t.heures_vendues, horsDevis: false }));
egal(idsVisibles(vueOuvrageDense(E)), ["a", "b", "c", "d"], "vue normale : toutes les lignes affichées");
egal(idsVisibles(vueOuvrageDense(E, { finiesDepliees: false })), ["a", "b"], "finies repliées : elles ne sont pas affichées, donc pas choisies");
egal(idsVisibles(vueOuvrageDense(E, { filtre: FILTRE_DEPASSEES })), ["a", "c"], "filtre « Dépassées » : seules les dépassées");
const vis = ["a", "c"];
egal(ens(choisirTout(new Set(["b"]), vis)), ["a", "b", "c"], "Tout choisir : ajoute les tâches affichées, garde les autres choix");
exiger(toutEstChoisi(new Set(["a", "c"]), vis) && !toutEstChoisi(new Set(["a"]), vis) && !toutEstChoisi(new Set(), []), "tout est choisi ?");
egal(ens(choisirTout(new Set(["a", "b", "c"]), vis)), ["b"], "Tout retirer : enlève les tâches affichées seulement");

const OUV = [
  { id: "o1", taches: [{ id: "t1", ouvriers: ["Véronique FICTIF"] }, { id: "t2" }] },
  { id: "o2", taches: [{ id: "t3", ouvriers: ["Karim FICTIF", "Julie FICTIF"] }, { id: 4 }] },
];
egal(tachesChoisies(OUV, new Set(["t3", "4", "t1"])).map((e) => [e.ouvrageId, e.tache.id]), [["o1", "t1"], ["o2", "t3"], ["o2", 4]],
  "tâches choisies : ordre du phasage, ouvrage retrouvé");
const ent = [{ tache: { id: "x" }, enQuantite: false }, { tache: { id: "y" }, enQuantite: true }, { tache: { id: "z" }, enQuantite: false }];
const ca = cibleAvancement(ent);
egal([ca.cibles.map((e) => e.tache.id), ca.exclues.map((e) => e.tache.id)], [["x", "z"], ["y"]], "tâche suivie en quantités : exclue de l'avancement groupé");
const co = cibleOuvrier(tachesChoisies(OUV, new Set(["t1", "t2", "t3"])), "Karim FICTIF");
egal([co.cibles.map((e) => e.tache.id), co.deja.map((e) => e.tache.id)], [["t1", "t2"], ["t3"]], "ouvrier : ajouté là où il manque, jamais retiré là où il est");

egal([libelleBandeau(0), libelleBandeau(1), libelleBandeau(3)], ["Aucune tâche choisie", "1 tâche choisie", "3 tâches choisies"], "bandeau « N tâches choisies »");
egal(nbTaches(2), "2 tâches", "pluriel");
egal(messageAvancement({ n: 3, pct: 100 }), "3 tâches passées à 100 %", "message après « Fini »");
egal(messageAvancement({ n: 1, pct: 25 }), "1 tâche passée à 25 %", "message après 25 %");
exiger(/2 tâches passées à 50 % · 1 tâche suivie en quantités laissée telle quelle/.test(messageAvancement({ n: 2, pct: 50, exclues: 1 })), "exclusion dite clairement dans le message");
exiger(/suivies en quantités/.test(messageAvancement({ n: 0, pct: 50, exclues: 2 })), "toutes exclues : message clair");
egal(messageOuvrier({ nom: "Karim FICTIF", n: 2, deja: 1 }), "Karim FICTIF affecté à 2 tâches · déjà sur 1 tâche", "message après « Affecter un ouvrier »");
egal(messageOuvrier({ nom: "Karim FICTIF", n: 0, deja: 2 }), "Karim FICTIF était déjà sur les 2 tâches choisies", "ouvrier déjà partout : dit");
egal([dateCourte("2027-01-11"), messageDate({ n: 3, dateISO: "2027-01-11" })], ["11/01/2027", "3 tâches planifiées le 11/01/2027"], "message après « Planifier une date »");
egal([messagePiece({ n: 2, nomPiece: "FICTIF Cuisine" }), messagePiece({ n: 1, nomPiece: null })],
  ["2 tâches rattachées à FICTIF Cuisine", "1 tâche détachée de leur pièce"], "message après « Rattacher à une pièce »");

const MOD = lire("src/Renovation/selectionMobile.mjs");
exiger(!/supabase|fetch\(|Date\.now|new Date|localStorage|window\.|document\.|setTimeout/.test(sansCommentaires(MOD)), "module pur : ni base, ni horloge, ni navigateur");
exiger(!/^import /m.test(MOD), "module : aucune dépendance (aucune règle de calcul)");
exiger(lire("src/Renovation/selectionMobile.js").includes('export * from "./selectionMobile.mjs";'), "façade selectionMobile.js");

// ─── 2. Écritures réelles du Phasage, exécutées sur un phasage fictif ─────
const BRUT = lire("src/Renovation/PhasageV2.jsx");
const P = sansCommentaires(BRUT);
const tranche = (debut, fin, texte = P) => {
  const i = texte.indexOf(debut);
  if (i === -1) return "";
  const j = texte.indexOf(fin, i + debut.length);
  return j === -1 ? "" : texte.slice(i, j);
};
const code = [
  tranche("const updateOuvrages = (next) => {", "const ouvragesCourants"),
  tranche("const ouvragesCourants = ", "const grouperEcritures"),
  (P.match(/const grouperEcritures = \(ecrire\) => \{[\s\S]*?if \(groupe\.ouvrages !== ouvrages\) updateOuvrages\(groupe\.ouvrages\);\s*\};/) || [""])[0],
  tranche("const toggleOuvrier = ", "const initiales"),
  tranche("const updateTache = ", "const aujourdhuiISO"),
  tranche("const majAvancementTache = ", "const champDateAvancement"),
];
exiger(code.every((c) => c.length > 0), "fonctions d'écriture introuvables (updateOuvrages, ouvragesCourants/grouperEcritures, toggleOuvrier, updateTache, majAvancementTache)");
const simuler = (depart) => {
  const env = { ouvrages: depart, sauvegardes: [], dates: {} };
  // Bouchons : état React (setPhasage), sauvegarde temporisée (scheduleSave), date du journal.
  const fabrique = new Function("env", `
    let ouvrages = env.ouvrages;
    const chantierId = "ch-fictif";
    const groupeEcrituresRef = { current: null };
    const setPhasage = (f) => { const p = f({ ouvrages }); ouvrages = p.ouvrages; };
    const scheduleSave = (next) => { env.sauvegardes.push(next); };
    const choisirDateAvancement = (t, d) => { env.dates[String(t.id)] = d; };
    const dateAvancementTache = () => "2026-12-17";
    ${code.join("\n")}
    return { grouperEcritures, majAvancementTache, toggleOuvrier, updateTache, lire: () => ouvrages };`);
  return { env, ...fabrique(env) };
};
const PH = () => [
  { id: "o40", taches: [
    { id: "d13", nom: "FICTIF Pose receveur", avancement: 60, ouvriers: ["Véronique FICTIF"] },
    { id: "d14", nom: "FICTIF Évacuation douche", avancement: 40, ouvriers: [] },
    { id: "d15", nom: "FICTIF Paroi de douche", avancement: 20, ouvriers: ["Karim FICTIF"] },
    { id: "d16", nom: "FICTIF Meuble vasque", avancement: 0 },
  ] },
  { id: "o1", taches: [{ id: "t1", nom: "FICTIF Pose collecteur", avancement: 100, ouvriers: ["Stéphane FICTIF"] }] },
];
if (code.every((c) => c.length > 0)) {
  try {
    // « Fini » sur 3 tâches : une seule sauvegarde, les 3 à 100 %.
    let s = simuler(PH());
    const choisies = tachesChoisies(s.lire(), new Set(["d13", "d14", "d15"]));
    s.grouperEcritures(() => choisies.forEach((e) => s.majAvancementTache(e.ouvrageId, e.tache, 100)));
    egal(s.env.sauvegardes.length, 1, "« Fini » sur 3 tâches : UNE seule sauvegarde du phasage");
    egal(s.env.sauvegardes[0]?.[0].taches.map((t) => t.avancement), [100, 100, 100, 0], "sauvegarde : les 3 tâches à 100 %, la 4e intacte");
    egal(s.lire()[0].taches.map((t) => t.avancement), [100, 100, 100, 0], "état affiché = état sauvegardé");
    egal(Object.keys(s.env.dates).sort(), ["d13", "d14", "d15"], "journal d'avancement : une date par tâche modifiée (même fonction que la feuille)");
    egal(s.lire()[1], PH()[1], "autre ouvrage : intact");
    // Ouvrier : ajouté à ceux qui ne l'ont pas, jamais retiré.
    s = simuler(PH());
    const co2 = cibleOuvrier(tachesChoisies(s.lire(), new Set(["d13", "d14", "d15"])), "Karim FICTIF");
    s.grouperEcritures(() => co2.cibles.forEach((e) => s.toggleOuvrier(e.ouvrageId, e.tache.id, "Karim FICTIF")));
    egal(s.env.sauvegardes.length, 1, "« Affecter un ouvrier » : une seule sauvegarde");
    egal(s.lire()[0].taches.slice(0, 3).map((t) => t.ouvriers), [["Véronique FICTIF", "Karim FICTIF"], ["Karim FICTIF"], ["Karim FICTIF"]],
      "ouvrier ajouté ; ouvriers déjà affectés gardés ; déjà présent : pas retiré");
    // Date prévue.
    s = simuler(PH());
    s.grouperEcritures(() => tachesChoisies(s.lire(), new Set(["d14", "d16"])).forEach((e) => s.updateTache(e.ouvrageId, e.tache.id, { date_prevue: "2027-01-11" })));
    egal([s.env.sauvegardes.length, s.lire()[0].taches.map((t) => t.date_prevue || null)], [1, [null, "2027-01-11", null, "2027-01-11"]],
      "« Planifier une date » : date prévue écrite (updateTache), une sauvegarde");
    // Hors groupe : comportement d'avant (une écriture = une sauvegarde).
    s = simuler(PH());
    s.majAvancementTache("o40", s.lire()[0].taches[1], 50);
    s.toggleOuvrier("o40", "d13", "Véronique FICTIF");
    egal(s.env.sauvegardes.length, 2, "hors groupe : chaque écriture sauvegarde comme avant");
    egal([s.lire()[0].taches[1].avancement, s.lire()[0].taches[0].ouvriers], [50, []], "hors groupe : feuille inchangée (toggleOuvrier bascule toujours)");
    // Groupe sans changement : aucune sauvegarde.
    s = simuler(PH());
    s.grouperEcritures(() => {});
    egal(s.env.sauvegardes.length, 0, "groupe vide : aucune sauvegarde");
  } catch (e) {
    erreurs.push(`exécution des fonctions d'écriture impossible : ${e.message}`);
  }
}

// ─── 3. Écran ──────────────────────────────────────────────────────────────
exiger(/from "\.\/selectionMobile";/.test(P), "PhasageV2.jsx : module importé par sa façade");
exiger(/if \(groupeEcrituresRef\.current\) \{ groupeEcrituresRef\.current\.ouvrages = next; return; \}/.test(P), "updateOuvrages : écritures groupées retenues");
exiger(/const toggleOuvrier = \(ouvrageId, tacheId, nom\) => \{\s*updateOuvrages\(ouvragesCourants\(\)\.map/.test(P)
  && /const updateTache = \(ouvrageId, tacheId, patch\) => \{\s*updateOuvrages\(ouvragesCourants\(\)\.map/.test(P),
  "toggleOuvrier / updateTache : repartent de l'état en cours (identique à `ouvrages` hors groupe)");

const actions = tranche("const debutAppuiLigne = (e, t) => {", "const appliquerDuplication");
exiger(actions.length > 0, "fonctions de sélection introuvables");
exiger(/grouperEcritures\(\(\) => cibles\.forEach\(e => majAvancementTache\(e\.ouvrageId, e\.tache, pct\)\)\)/.test(actions), "25 / 50 / 75 % / Fini : majAvancementTache pour chaque tâche, regroupé");
exiger(/enQuantite: sq\.mode === MODE_QUANTITE && sq\.allumee/.test(actions) && /const sq = suiviQte\(e\.tache, e\.ouvrage\);/.test(actions),
  "quantités : même condition que la feuille (MODE_QUANTITE et allumée)");
exiger(/const \{ cibles, deja \} = cibleOuvrier\(entreesChoisies\(\), nom\);/.test(actions)
  && /grouperEcritures\(\(\) => cibles\.forEach\(e => toggleOuvrier\(e\.ouvrageId, e\.tache\.id, nom\)\)\)/.test(actions),
  "ouvrier : toggleOuvrier seulement là où il manque (ajout, jamais retrait)");
exiger(/updateTache\(e\.ouvrageId, e\.tache\.id, \{ date_prevue: dateISO \}\)/.test(actions), "date : updateTache { date_prevue } (comme le champ date de la vue Chronologique)");
exiger(/onChange=\{e => updateTache\(it\.ouvrageId, t\.id, \{ date_prevue: e\.target\.value \|\| null \}\)\}/.test(P), "vue Chronologique : même écriture de date prévue (référence)");
exiger(/rattacherSelection\(pieceId\);/.test(actions), "rattacher à une pièce : même fonction qu'aujourd'hui (rattacherSelection)");
exiger(!/supabase|\.rpc\(|updateOuvrages\(|planning_cells|envoyerDansPlanning/.test(actions), "actions : aucune écriture directe, rien dans le planning de la semaine");
exiger((actions.match(/fermerSelection\(\);/g) || []).length === 3 && /setSelectionTaches\(null\);/.test(tranche("const rattacherSelection = ", "};")),
  "après chaque action : la sélection se ferme");
exiger((actions.match(/setMessageSelection\(/g) || []).length === 4, "après chaque action : message bref de confirmation");

// Appui long.
exiger(/a\.minuteur = setTimeout\(\(\) => \{[\s\S]{0,400}setSelectionTaches\(prev => ajouterChoix\(prev, t\.id\)\);[\s\S]{0,40}\}, DELAI_APPUI_LONG_MS\);/.test(actions), "appui long : ~500 ms puis la tâche est choisie");
exiger(/appuiDeplace\(a\.depart, \{ x: e\.clientX, y: e\.clientY \}\)\) \{ clearTimeout\(a\.minuteur\); a\.minuteur = null; \}/.test(actions), "appui long annulé si le doigt bouge");
exiger(/document\.addEventListener\("click", avalerClicAppuiLong, true\);/.test(actions) && /ev\.stopPropagation\(\);\s*ev\.preventDefault\(\);/.test(actions),
  "le clic qui suit l'appui long n'ouvre pas la feuille et ne touche rien d'autre");
exiger(/setSaisieMobileTacheId\(null\);/.test(actions), "appui long : la feuille « mise à jour rapide » ne s'ouvre pas");
const liste = tranche("const toucherLigne = (t) =>", "const styleHeures");
exiger(/onPointerDown: e => debutAppuiLigne\(e, t\),/.test(liste) && /onPointerMove: suiviAppuiLigne,/.test(liste) && /onPointerCancel: finAppuiLigne,/.test(liste),
  "ligne : appui long branché (défilement = pointercancel = annulé)");
exiger(/const toucherLigne = \(t\) => \(selectionTaches \? basculerSelection\(t\.id\) : setSaisieMobileTacheId\(t\.id\)\);/.test(liste), "en sélection, toucher une ligne la coche / décoche");
exiger(/"data-choisie": choisie \? "oui" : undefined/.test(liste) && /fondChoisie/.test(P), "ligne choisie surlignée");
exiger(/\.p2-root \.p2-ligne-dense \{ -webkit-touch-callout: none;/.test(BRUT), "appui long : pas de menu du navigateur sous le doigt (téléphone)");

// Bandeau et barre.
const ui = tranche("const bandeauSelectionMobile = () => {", "const messageSelectionMobile");
exiger(/const visibles = idsVisibles\(vueDenseMobile\(\)\.vue\);/.test(ui) && /setSelectionTaches\(sel => choisirTout\(sel, visibles\)\)/.test(ui),
  "« Tout choisir » = tâches affichées par la liste (filtre actif)");
exiger(/\{libelleBandeau\(n\)\}/.test(ui) && /data-selection-mobile="annuler" onClick=\{fermerSelection\}/.test(ui), "bandeau « N tâches choisies » + ✕");
exiger(/position: "sticky", top: 53/.test(ui) && /\.\.\.\(selectionTaches \? \{ top: 106 \} : \{\}\)/.test(P), "bandeau collé sous le chemin, pastilles décalées dessous");
exiger(/POURCENTAGES_GROUPES\.map\(p => \(/.test(ui) && /\{p === 100 \? "Fini" : `\$\{p\} %`\}/.test(ui), "barre : 25 % / 50 % / 75 % / Fini");
exiger(/Affecter un ouvrier/.test(ui) && /Planifier une date/.test(ui) && /Rattacher à une pièce/.test(ui), "barre : Affecter un ouvrier, Planifier une date, Rattacher à une pièce");
// 4 = boutons % (une seule ligne, dans la boucle) + ouvrier + date + pièce.
exiger((ui.match(/disabled=\{aucune\}/g) || []).length === 4 && /const aucune = n === 0;/.test(ui), "actions désactivées tant que rien n'est choisi");
exiger(/bottom: `calc\(\$\{BAS_BARRE_APPLI\}px \+ env\(safe-area-inset-bottom, 0px\)\)`/.test(ui) && /zIndex: 195/.test(ui),
  "barre collée au-dessus de la barre du bas de l'application, sous les fenêtres");
exiger(/data-selection-espace="" style=\{\{ height: hauteurBarreSelection\(\) \}\}/.test(P), "espace en bas : la dernière ligne reste visible au-dessus de la barre");
exiger(/\{ouvriers\.map\(nom => \{/.test(ui), "feuille ouvrier : même liste que la mise à jour rapide (ouvriers)");
const tailles = [...ui.matchAll(/\b(?:minHeight|height|minWidth|width): (\d+)\b/g)].map((m) => Number(m[1])).filter((h) => h > 0);
exiger(tailles.length > 0 && tailles.every((h) => h >= 44), `cibles d'au moins 44 px (trouvé ${tailles.join(", ")})`);
const polices = [...ui.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
exiger(polices.length > 0 && polices.every((f) => f >= 15), `textes d'au moins 15 px (trouvé ${polices.join(", ")})`);
exiger(!/FONT\./.test(ui), "pas de taille FONT.*");

// Téléphone seulement, ordinateur intact.
exiger(/\{isMobile && selectionTaches && selectedOuvrage && taches\.length > 0 && bandeauSelectionMobile\(\)\}/.test(P), "bandeau : téléphone seulement");
exiger(/\{isMobile && selectionTaches && viewMode === "list" && niveauMobile === "taches" && barreSelectionMobile\(\)\}/.test(P), "barre : téléphone seulement, niveau Tâches");
exiger(/\{isMobile && feuilleSelectionMobile\(\)\}/.test(P) && /\{isMobile && messageSelectionMobile\(\)\}/.test(P), "feuilles et message : téléphone seulement");
exiger(/\{selectionTaches && !isMobile && \(\s*<BarreSelectionPieces nb=\{selectionTaches\.size\} pieces=\{pieces\}\s*onRattacher=\{rattacherSelection\}/.test(P),
  "ordinateur : barre « Rattacher » d'origine inchangée");
exiger(/useEffect\(\(\) => \{ if \(isMobile\) setSelectionTaches\(null\); \}, \[selectedOuvrageId\]\);/.test(P), "téléphone : changer d'ouvrage (retour du chemin) ferme la sélection");
exiger(/onClick=\{\(\) => \(selectionTaches \? basculerSelection\(t\.id\)\s*: setEditingTache\(\{ ouvrageId: selectedOuvrage\.id, tacheId: t\.id \}\)\)\}>/.test(P), "ordinateur : clic sur une tâche inchangé");
exiger(/<button onClick=\{\(\) => setSelectionTaches\(s => \(s \? null : new Set\(\)\)\)\} style=\{addBtn\}/.test(P), "ordinateur : « Choisir plusieurs » inchangé");
exiger(/onClick=\{\(\) => setSelectionTaches\(sel => \(sel \? null : new Set\(\)\)\)\} style=\{btnMobile\}/.test(P), "téléphone : bouton « Choisir plusieurs » existant conservé");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur « plusieurs tâches d'un coup » (Phasage sur téléphone) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — plusieurs tâches d'un coup (Phasage sur téléphone) : appui long, bandeau, Tout choisir = tâches affichées, mêmes fonctions d'écriture, une seule sauvegarde, ouvrier ajouté sans retrait, téléphone seulement, ordinateur inchangé.");
