#!/usr/bin/env node
// Vérifie la lisibilité du plan après l'import d'un relevé iMapper (projet
// plan-decoupe-premiers-retours, tâche 1 ; retours de François du 17/12/2026 sur
// son premier vrai relevé : noms de calques illisibles, doublons A-AREA listés
// comme « contours non reconnus », « Pièces sans hauteur sous plafond 3 » alors
// que le niveau a 2,67 m, sélection sans écho dans la liste, « Lever le blocage »
// sans dire quoi faire).
//
// Affichage seulement : aucun calcul de découpe ni sortie de module comparée aux
// références tests/division/ ne change.
//   1. noms des pièces (nomsPieces.mjs) : « Pièce à définir N », N stable (ordre des
//      identifiants : ni la sélection, ni un filtre, ni l'ordre des objets ne le
//      changent) ; nom fourni (tâche 2 : PDF iMapper) prioritaire ; « Mur 27 » ;
//      partagés : liste de droite, étiquettes, fiches, hauteurs, blocages, assistant ;
//   2. doublons iMapper sur le relevé iMapper RÉEL du dépôt
//      (scripts/fixtures/releve-imapper-reference.dxf, plan G2) : plus aucun
//      « contour non reconnu », 6 doublons ignorés (repliables) ; sans réglage
//      iMapper, rien ne change ;
//   3. compteur des hauteurs : « N pièces à la hauteur du niveau (2,67 m) »,
//      « hauteur non mesurée », « avec sa propre hauteur » ; sortie de la revue inchangée ;
//   4. sélection synchronisée plan ↔ colonne de droite, fiche en haut de la colonne ;
//   5. blocages : un bouton par blocage connu (« Placer l'entrée », « Voir les pièces
//      qui se recouvrent » avec les noms et la surface recouverte), « Étape suivante »
//      = action du premier blocage ; un blocage inconnu garde son texte ;
//   6. « Ce n'est pas une pièce » : opération classify existante, la pièce sort de la liste ;
//   7. modules purs, façades, composants courts, journal, étape du workflow.
//
// Le chevauchement du point 5 est fabriqué ici (copie décalée d'une pièce du relevé
// réel) : exemple issu des tests, données fictives. Node pur, aucune base, aucun réseau.
//
//   node scripts/verif-plan-retours-lisibilite.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const E = "src/Division/ecrans";
const NP = await charger(`${E}/nomsPieces.mjs`);
const AP = await charger(`${E}/plan/affichagePlan.mjs`);
const IP = await charger(`${E}/plan/importPlan.mjs`);
const H = await charger(`${E}/contraintes/hauteursPieces.mjs`);
const BA = await charger(`${E}/etude/blocagesActions.mjs`);
const A = await charger(`${E}/etude/avancementEtude.mjs`);
const CH = await charger("src/Division/contraintes/chevauchements.mjs");
const { analyserPlan } = await charger("src/Division/import/importDxf.mjs");
const { rapportPreparation } = await charger("src/Division/generateur/moteur.mjs");
const { appliquerOperations } = await charger("src/Division/etat/operations.mjs");
const { opReclasser } = await charger("src/Division/contraintes/outilsSaisie.mjs");
const { NO_ENTRANCE_MSG } = await charger("src/Division/releve/bilan.mjs");
const { prendreDemande } = await charger(`${E}/etude/demandesEtude.js`);

// Relevé iMapper RÉEL du dépôt, plan G2, réglage iMapper appliqué (comme l'écran d'import).
const octets = new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf")));
const imp = IP.executerImport(octets, { groupePlan: "G2", profilAuto: true });
ok(imp.ok && imp.profil?.format === "IMAPPER", "relevé iMapper réel (G2) importé avec le réglage iMapper");
const ETAT = imp.etat;
const NIVEAU = { id: "n", libelle: "RDC", hsp_m: 2.67 };
const analyse = analyserPlan(ETAT, IP.niveauMoteur(NIVEAU, 1));
const R = AP.resumePlan(ETAT, analyse);

// ── 1. Noms des pièces ───────────────────────────────────────────────────────
const noms = NP.nomsPieces(ETAT);
const ids = Object.keys(noms);
ok(ids.length === 6 && ids.every((id) => ETAT.objects[id].layer === "A-AREA-ONE-POLYLINE"), "6 pièces du relevé réel (calque A-AREA-ONE-POLYLINE)");
const attendus = [...ids].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })).map((id, i) => [id, `Pièce à définir ${i + 1}`]);
ok(attendus.every(([id, n]) => noms[id].nom === n && noms[id].aDefinir), `noms : ${attendus.map(([id, n]) => `${n} (${id})`).join(", ")}`);
ok(R.pieces.map((p) => p.nom).join() === attendus.map(([, n]) => n).join() && !R.pieces.some((p) => /A-AREA|obj-/.test(p.nom)),
  "colonne de droite : plus de calque ni d'identifiant dans le nom des pièces (« Pièce à définir 1… »)");
const melange = { ...ETAT, objects: Object.fromEntries(Object.entries(ETAT.objects).reverse()) };
ok(JSON.stringify(NP.nomsPieces(melange)) === JSON.stringify(noms), "numéro stable : indépendant de l'ordre des objets du plan");
const tous = Object.entries(ETAT.objects).map(([id, o]) => ({ id, ...o }));
const sousEnsemble = tous.filter((o) => o.id === attendus[2][0] || o.element_type !== "ROOM");
const et = AP.piecesEtiquetables(sousEnsemble, tous);
ok(et.length === 1 && et[0].nom === "Pièce à définir 3", "numéro stable : une pièce affichée seule (filtre, sélection) garde son numéro « Pièce à définir 3 »");
ok(AP.piecesEtiquetables(tous).every((p) => p.nom === noms[p.id].nom && p.surface === ETAT.objects[p.id].area_m2), "étiquettes du plan : mêmes noms, surface du moteur");
const fournis = NP.nomsPieces(ETAT, { noms: { [attendus[1][0]]: "Pièce 2" } });
ok(fournis[attendus[1][0]].nom === "Pièce 2" && fournis[attendus[1][0]].source === "fourni" && fournis[attendus[1][0]].numero === 2 && fournis[attendus[0][0]].nom === "Pièce à définir 1",
  "noms fournis (tâche 2 : « Pièce N » du PDF iMapper) prioritaires, les autres restent « à définir » avec leur numéro");
const test = { objects: { b: { kind: "POLYGON", element_type: "ROOM", layer: "Piece__3" }, a: { kind: "POLYGON", element_type: "ROOM", layer: "X", properties: { usage: "KITCHEN" } } } };
ok(NP.nomPiece(test, "b") === "Pièce 3" && NP.nomPiece(test, "a") === "Cuisine", "plans de test « Piece__3 » → « Pièce 3 » ; usage enregistré → « Cuisine » (données fictives)");
ok(NP.nomElement(ETAT, "obj-0027") === "Mur 27" && NP.nomElement(ETAT, attendus[0][0]) === "Pièce à définir 1" && NP.nomElement(ETAT, "inconnu") === null,
  `éléments : « ${NP.nomElement(ETAT, "obj-0027")} » au lieu de « obj-0027 »`);
const L = H.lignesHauteurs(ETAT, NIVEAU);
ok(L.map((l) => l.nom).join() === R.pieces.map((p) => p.nom).join(), "tableau « Hauteurs par pièce » : mêmes noms (résumé du plan)");
const SRC = (f) => lire(`${E}/${f}`);
// Tâche 2 : les noms « Pièce N » du PDF iMapper passent en plus (`, noms` : null sans PDF, rien ne change).
ok(/piecesEtiquetables\(affiches, objets(, noms)?\)/.test(SRC("plan/PlanKonva.jsx")) && /piecesEtiquetables\(affiches, objets(, noms)?\)/.test(SRC("contraintes/PlanSaisie.jsx"))
  && !/nomPiece\(o\)/.test(SRC("plan/PlanKonva.jsx") + SRC("contraintes/PlanSaisie.jsx")), "étiquettes du plan et du plan des contraintes : noms partagés");
ok(/nomElement\(etat, o\.id(, \{ noms \})?\)/.test(SRC("contraintes/FicheObjet.jsx")) && /nomElement\(etat, choisi\.id(, \{ noms \})?\)/.test(SRC("plan/VuePlan.jsx"))
  && /nomElement\(etat, sid(, \{ noms \})?\)/.test(lire("src/Division/assistant/outils.mjs")) && !/calque \$\{o\.layer\}/.test(lire("src/Division/assistant/outils.mjs")),
  "fiches (Plan, Contraintes) et aperçu des actions de l'assistant : noms lisibles, plus de calque");
const FE = SRC("plan/FicheElement.jsx");
ok(/<DetailsTechniques T=\{T\}>[\s\S]*Identifiant : \{o\.id\}[\s\S]*Calque du fichier : \{o\.layer/.test(FE) && !/· \{o\.id\}/.test(FE),
  "fiche : calque et identifiant dans « Détails techniques » seulement");

// ── 2. Doublons iMapper ──────────────────────────────────────────────────────
ok(R.contours.length === 0 && R.doublonsImapper.length === 6 && R.doublonsImapper.every((d) => d.calque === "A-AREA" && d.piece && noms[d.pieceId]),
  `relevé réel : aucun « contour fermé non reconnu » ; ${R.doublonsImapper.length} doublons iMapper (A-AREA), chacun rattaché à sa pièce (${R.doublonsImapper[0].piece}…)`);
const sans = AP.resumePlan(IP.executerImport(octets, { groupePlan: "G2" }).etat, null);
ok(sans.contours.length === 12 && sans.doublonsImapper.length === 0, "sans réglage iMapper : contours non reconnus inchangés (12), aucun doublon annoncé");
const RP = SRC("plan/ResumePlan.jsx");
ok(/<details data-plan-v2-doublons-imapper=\{r\.doublonsImapper\.length\}/.test(RP) && /doublon\{[^}]*\} iMapper ignoré/.test(RP),
  "colonne de droite : ligne repliable « N doublons iMapper ignorés »");
const PI = await charger("src/Division/import/profilImapper.mjs");
ok(PI.CALQUES_DOUBLONS_IMAPPER.join() === "A-AREA,A-WALL-MERGED" && PI.profilImapperApplique(ETAT.objects) && !PI.profilImapperApplique({}),
  "calques doublons déclarés dans le profil iMapper (profilImapper.mjs)");

// ── 3. Compteur des hauteurs ─────────────────────────────────────────────────
const sansH = analyse.revue.rooms_without_ceiling_height;
ok(sansH.length === 6, "revue du moteur inchangée : 6 pièces sans hauteur propre (rooms_without_ceiling_height)");
const c1 = H.compteHauteurs({ nbPieces: 6, sansHauteurPropre: sansH.length, niveau: NIVEAU });
const c2 = H.compteHauteurs({ nbPieces: 3, sansHauteurPropre: 3, niveau: { hsp_m: null } });
const c3 = H.compteHauteurs({ nbPieces: 3, sansHauteurPropre: 2, niveau: NIVEAU });
ok(c1.length === 1 && c1[0].texte === "6 pièces à la hauteur du niveau (2,67 m)", `« ${c1[0].texte} »`);
ok(c2[0].texte === "3 pièces : hauteur non mesurée" && c2[0].cle === "non_mesuree", `niveau sans hauteur : « ${c2[0].texte} »`);
ok(c3.map((x) => x.texte).join(" · ") === "2 pièces à la hauteur du niveau (2,67 m) · 1 pièce avec sa propre hauteur", `« ${c3.map((x) => x.texte).join(" · ")} »`);
ok(!/Pièces sans hauteur sous plafond/.test(RP.replace(/\/\/[^\n]*/g, "")) && /compteHauteurs\(\{ nbPieces: r\.pieces\.length, sansHauteurPropre: rv\.rooms_without_ceiling_height\.length, niveau \}\)/.test(RP)
  && /compteHauteurs\(/.test(SRC("contraintes/RevueGuidee.jsx")), "plus de « Pièces sans hauteur sous plafond N » (colonne de droite et revue par thème)");

// ── 4. Sélection synchronisée ────────────────────────────────────────────────
const VP = SRC("plan/VuePlan.jsx");
const PK = SRC("plan/PlanKonva.jsx");
ok(/selection=\{selection\.id\} onSelection=\{\(id\) => setSelection\(\{ id, source: "plan" \}\)\} surlignes=\{idsSurlignes\}/.test(VP)
  && /const controlee = typeof onSelection === "function";/.test(PK) && /\{!controlee && choisi && <FicheElement /.test(PK),
  "plan de l'onglet Plan : sélection partagée avec la colonne de droite ; ailleurs (Découpe, Usages, Relevé) fiche sous le plan comme avant");
ok(/actives=\{actives\}/.test(VP) && /onChoisir=\{localiser\}/.test(VP) && /fiche=\{(?:fiche|<>\{panneauCorrection\}\{fiche\}<\/>)\}/.test(VP) && /data-plan-v2-ligne/.test(RP) && /aria-current/.test(RP)
  && /scrollIntoView\?\.\(\{ block: "nearest" \}\)/.test(RP), "ligne de l'élément choisi surlignée et amenée en vue ; clic sur une ligne = sélection et centrage");
ok(RP.indexOf("{fiche}") > 0 && RP.indexOf("{fiche}") < RP.indexOf("Pièces ({r.pieces.length})"), "fiche de l'élément sélectionné en haut de la colonne de droite");
ok(/c === "murs" \|\| c === "ouvertures" \? c : id/.test(VP) && /cle="murs"/.test(RP), "un mur sélectionné surligne la ligne « Murs », une ouverture « Ouvertures »");
ok(/defiler=\{selection\.source === "plan" && !etroit\}/.test(VP), "téléphone : la fiche suit le plan, pas de défilement automatique vers la liste");
const piece1 = ETAT.objects[attendus[0][0]];
ok(AP.objetSous(tous.filter((o) => o.kind === "POLYGON" && AP.calqueDe(o) !== "murs"), piece1.label_point, 0.01) === attendus[0][0],
  "clic dans une pièce doublée par iMapper : la pièce est choisie, pas son doublon A-AREA");

// ── 5. Blocages actionnables ─────────────────────────────────────────────────
// Chevauchement fabriqué (exemple issu des tests, données fictives) : copie de la pièce 3 décalée de 1 m.
const e2 = structuredClone(ETAT);
const p3 = e2.objects[attendus[2][0]];
e2.objects["obj-9999"] = { ...structuredClone(p3), geometry: { type: "Polygon", coordinates: [p3.geometry.coordinates[0].map(([x, y]) => [x + 1, y])] } };
const lv = { level_id: "n", label: "RDC", elevation_m: null, ceiling_height_m: 2.67, plan_version: 1, state_version: 1 };
const prep = rapportPreparation(e2, lv, { available_for_generator: true }, {}, null);
const bl = prep.blockers.find((b) => b.code === "ROOMS_OVERLAP");
const paires = CH.chevauchementsPieces(e2, bl?.refs);
ok(bl && paires.length === 1 && bl.message === "1 paire(s) de pièces se chevauchent." && paires[0].a === attendus[2][0] && paires[0].b === "obj-9999",
  "paires recalculées = celles de la préparation (même blocage, mêmes pièces)");
const act = BA.actionsBlocages({ blocages: [bl.message, NO_ENTRANCE_MSG, "Un blocage sans action connue"], preparation: prep, plan: e2 });
ok(act[0].texte === "Pièce à définir 3 et Pièce à définir 7 se recouvrent sur environ 18 m²" && act[0].action.libelle === "Voir les pièces qui se recouvrent"
  && act[0].action.aide.startsWith("Corrigez-les ici, sans retoucher iMapper ni le DXF")
  && JSON.stringify(act[0].action.demande.ids) === JSON.stringify([attendus[2][0], "obj-9999"]) && act[0].action.cible.vuePlan === "plan",
  `chevauchement : « ${act[0].texte} », bouton « ${act[0].action.libelle} » (pièces mises en évidence sur le plan)`);
ok(act[1].texte === NO_ENTRANCE_MSG && act[1].action.libelle === "Placer l'entrée" && act[1].action.cible.vuePlan === "contraintes" && act[1].action.demande.choix === "ENTRANCE",
  "« Aucune entrée confirmée… » : bouton « Placer l'entrée » (Contraintes, Entrée présélectionnée)");
ok(act[2].action === null && act[2].texte === "Un blocage sans action connue", "blocage sans action connue : son texte, sans bouton");
ok(BA.texteEnviron(0.44) === "environ 0,4 m²" && BA.texteEnviron(45.4) === "environ 45 m²" && BA.texteEnviron(2) === "environ 2 m²", "surface recouverte arrondie (« environ 45 m² »)");
const bilan = { aptitude: { "3A": { blockers: ["Plan importé", bl.message, NO_ENTRANCE_MSG] } } };
const lect = { charge: true, erreur: null, bilan, erreurPreparation: null, preparation: prep, plan: e2, selection: null, generations: [], variantes: [], usages: {} };
const av = A.avancementEtude({ niveaux: { charge: true, liste: [{ id: "n", libelle: "RDC" }], erreur: null }, plans: { charge: true, parNiveau: { n: { version: 1 } }, erreur: null },
  statuts: { charge: true, parNiveau: { n: { geometry: { status: "VALIDATED" }, technical: { status: "NONE" } } }, erreur: null }, lectures: { n: lect } });
const releve = av.etapes.find((x) => x.cle === "releve");
ok(releve.etat === "bloque" && releve.blocages.length === 2 && av.suivante.texte === "Voir les pièces qui se recouvrent" && av.suivante.cible.demande.type === "localiser"
  && av.suivante.cible.niveauId === "n" && releve.detail.startsWith("Pièce à définir 3 et Pièce à définir 7"),
  `barre d'avancement : « Étape suivante : ${av.suivante.texte} » au lieu de « Lever le blocage » ; détail nommé`);
const BAR = SRC("etude/BarreAvancement.jsx");
ok(/data-plan-avancement-action=\{b\.action\.cle\}/.test(BAR) && /onAller\(\{ \.\.\.b\.action\.cible, niveauId, demande: b\.action\.demande \}\)/.test(BAR) && /\{b\.action\.aide\}/.test(BAR),
  "barre : un bouton par blocage connu, avec son aide");
const EE = SRC("EcranEtude.jsx"), CO = SRC("etude/ContenuOngletEtude.jsx"), EC = SRC("contraintes/EcranContraintes.jsx"), PP = SRC("plan/PanneauPlan.jsx");
ok(/if \(d\) setDemande\(/.test(EE) && /demande=\{p\.demande\?\.niveauId === niveauOuvert\.id \? p\.demande : null\}/.test(CO)
  && /demande=\{demande\}/.test(PP) && /demande\?\.type !== "placer"/.test(EC) && /choisir\(demande\.choix\)/.test(EC) && /demande\?\.type !== "localiser"/.test(VP),
  "demande transmise jusqu'à l'écran d'arrivée : Contraintes (Entrée choisie) ou Plan (pièces mises en évidence)");
const dem = { type: "placer", n: 42 };
ok(prendreDemande(dem) && !prendreDemande(dem) && !prendreDemande(null), "une demande ne s'exécute qu'une fois (revenir sur l'onglet ne la rejoue pas)");

// ── 6. « Ce n'est pas une pièce » ────────────────────────────────────────────
const FO = SRC("contraintes/FicheObjet.jsx");
ok(/opReclasser\(o\.id, "NONE"\)/.test(FO) && /Ce n'est pas une pièce/.test(FO) && /opReclasser\(id, "NONE"\)/.test(PP) && /executerActionPlan\(supabase/.test(PP)
  && /onRetirerPiece=\{lectureSeule \? null : retirerPiece\}/.test(PP) && /Ce n'est pas une pièce/.test(FE),
  "bouton « Ce n'est pas une pièce » (fiche Plan et fiche Contraintes) : opération existante classify (Reclasser › Aucun de ces types), annulable");
const apres = appliquerOperations(ETAT, [opReclasser(attendus[1][0], "NONE")], "n");
const etatApres = apres.etat ?? apres;
const rApres = AP.resumePlan(etatApres, null);
ok(rApres.pieces.length === 5 && !rApres.pieces.some((p) => p.id === attendus[1][0]) && rApres.pieces[0].nom === "Pièce à définir 1",
  "après retrait : la pièce sort de la liste (5 pièces)");

// ── 7. Modules purs, composants courts, journal, workflow ────────────────────
for (const f of [`${E}/nomsPieces.mjs`, `${E}/etude/blocagesActions.mjs`, "src/Division/contraintes/chevauchements.mjs"]) {
  const s = lire(f).replace(/\/\/[^\n]*/g, "");
  ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(s) && lire(f.replace(/\.mjs$/, ".js")).trim() === `export * from "./${f.split("/").pop()}";`,
    `${f} : module pur, façade .js`);
}
for (const f of ["plan/ResumePlan.jsx", "plan/VuePlan.jsx", "plan/PlanKonva.jsx", "plan/FicheElement.jsx", "plan/PanneauPlan.jsx", "etude/BarreAvancement.jsx",
  "contraintes/EcranContraintes.jsx", "contraintes/FicheObjet.jsx", "contraintes/RevueGuidee.jsx"]) {
  const n = SRC(f).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court)`);
}
{
  const RG = SRC("contraintes/RevueGuidee.jsx");
  ok(/data-refs-localiser style=\{\{ display: "inline-flex", alignItems: "baseline"/.test(RG),
    "revue guidée : « +41 » aligné sur la ligne des liens Localiser");
  ok(/onClick=\{\(\) => setTout\(\(v\) => !v\)\}>\{tout \? "Réduire" : `\+\$\{ok\.length - 8\}`\}<\/button>/.test(RG)
    && /\(tout \? ok : ok\.slice\(0, 8\)\)/.test(RG),
    "revue guidée : « +41 » cliquable, affiche tous les liens Localiser");
  const jl = (await charger("src/Renovation/journalMaj.js")).JOURNAL_MAJ.find((x) => /« \+41 »/.test(x.titre));
  ok(jl && jl.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : « +41 » cliquable");
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /pièces nommées/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /Pièce à définir/.test(j.quoi) && /Placer l'entrée/.test(j.comment) && /Ce n'est pas une pièce/.test(j.comment),
  "journal des mises à jour : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-retours-lisibilite\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-retours-lisibilite\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`\nverif-plan-retours-lisibilite : OK (${nb} contrôles)`);
