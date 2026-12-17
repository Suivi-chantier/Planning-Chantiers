#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 4 : navigation
// Lots › Ouvrages › Tâches sur téléphone (src/Renovation/PhasageV2.jsx) et
// recherche d'une tâche par son nom (src/Renovation/rechercheTachesPhasage.mjs).
//
//   node scripts/verif-phasage-mobile-navigation.mjs
//
// 1. Module pur de recherche, testé directement sur des exemples (données
//    fictives) : insensible aux accents et aux majuscules, nom affiché ET
//    libellé devis, « Sans lot », recherche vide, aucun résultat, plafond.
// 2. Contrôles statiques de l'écran :
//    - barre de chemin collante, téléphone seulement, même niveau que les
//      classes show-* d'App.jsx ; bouton retour 44 × 44 ; chaque élément
//      remonte à son niveau avec les mêmes actions que les anciens petits
//      boutons « ‹ Lots » / « ‹ Ouvrages » (retirés) ;
//    - recherche : champ 44 px en 16 px, données déjà chargées seulement,
//      « Aucune tâche trouvée », résultat touché → lot + ouvrage + tâche
//      visible (filtre pièce levé s'il la cachait) + feuille de la tâche 3 ;
//    - filtre par pièce au doigt : mêmes réglages (pieceFiltre, grouperPieces,
//      Pièces, choix multiple), filtre actif toujours affiché ;
//    - bouton des % : « Répartition : 100 % » / « Répartition : X % ≠ 100 % »,
//      même action ;
//    - message sans chantier corrigé sur téléphone seulement ;
//    Adapté par le projet « Phasage sur téléphone, interface repensée (v2) »,
//    tâche 2 : sur téléphone (hors sous-traité), le niveau « Ouvrages d'un lot »
//    disparaît au profit de la liste de tout le chantier (contrôlée par
//    verif-phasage-mobile-chantier-ecran) ; la recherche devient unique
//    (tâche, pièce, ouvrier) et dit « Aucun résultat ». Les garanties de la
//    tâche 4 encore vraies sont gardées telles quelles ; chaque adaptation est
//    signalée « (v2) » ci-dessous.
//    - cibles ≥ 44 px, textes ≥ 15 px dans ces nouveaux éléments ;
//    - ordinateur : en-têtes, boutons et message d'origine intacts.
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── 1. Module pur de recherche (exemples : données fictives) ─────────────
const R = await import("../src/Renovation/rechercheTachesPhasage.mjs");
const SRC_R = lire("src/Renovation/rechercheTachesPhasage.mjs");
exiger(lire("src/Renovation/rechercheTachesPhasage.js").includes('export * from "./rechercheTachesPhasage.mjs";'),
  "façade rechercheTachesPhasage.js : export * from \"./rechercheTachesPhasage.mjs\"");
exiger(!/supabase|Date\.now|new Date|fetch\(|localStorage|document\.|window\./.test(sansCommentaires(SRC_R)),
  "rechercheTachesPhasage.mjs : module pur (aucun accès Supabase, horloge, réseau ou navigateur)");
exiger(/import \{[^}]*tacheCorrespond[^}]*\} from "\.\/libellesPhasageV1\.mjs"/.test(SRC_R),
  "recherche : même correspondance que le reste du phasage (tacheCorrespond)");

const LOTS = [{ id: "plomberie", label: "FICTIF Plomberie" }, { id: "elec", label: "FICTIF Électricité" }];
const OUVRAGES = [
  { id: "o1", lot_id: "plomberie", libelle: "FICTIF Alimentation PER", taches: [
    { id: "t1", nom: "FICTIF Pose collecteur" },
    { id: "t2", nom: "FICTIF Évacuation douche" },
  ] },
  { id: "o2", lot_id: "elec", libelle: "FICTIF Tableau", libelle_perso: "FICTIF Tableau cuisine", taches: [
    { id: "t3", nom: "FICTIF Eclairage salle d'eau" },
    { id: "t4", nom: "FICTIF Ligne four", nom_perso: "FICTIF Alimentation four" },
  ] },
  { id: "o3", lot_id: null, libelle: "FICTIF Divers", taches: [{ id: "t5", nom: "FICTIF ÉVACUATION gravats" }] },
  { id: "o4", lot_id: "lot-inconnu", libelle: "", taches: [{ id: "t6", nom: "" }] },
];
const ids = (r) => r.liste.map(x => x.tacheId).join(",");

let r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "evacuation");
exiger(ids(r) === "t2,t5" && r.total === 2, `accents/majuscules : « evacuation » → t2,t5 (trouvé ${ids(r)})`);
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "  ÉCLAIRAGE  ");
exiger(ids(r) === "t3", `« ÉCLAIRAGE » trouve « Eclairage » (trouvé ${ids(r)})`);
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "alimentation four");
exiger(ids(r) === "t4" && r.liste[0].nom === "FICTIF Alimentation four", "nom personnalisé : cherché et affiché");
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "ligne four");
exiger(ids(r) === "t4", "libellé devis : cherché aussi (comme tacheCorrespond)");
exiger(r.liste[0].lot === "FICTIF Électricité" && r.liste[0].ouvrage === "FICTIF Tableau cuisine" && r.liste[0].lotId === "elec" && r.liste[0].ouvrageId === "o2",
  "résultat : lot › ouvrage affichés (libellé de l'application) et identifiants pour s'y rendre");
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "gravats");
exiger(r.liste[0]?.lotId === "_orphans" && r.liste[0]?.lot === "Sans lot", "ouvrage sans lot : rangé sous « Sans lot » (_orphans, comme la colonne Lots)");
exiger(R.LOT_SANS_LOT === "_orphans", "identifiant « Sans lot » = _orphans (celui de l'écran)");
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "   ");
exiger(r.total === 0 && r.liste.length === 0, "recherche vide : aucun résultat (rien n'est cherché)");
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "carrelage");
exiger(r.total === 0 && r.liste.length === 0 && r.recherche === "carrelage", "aucune correspondance : liste vide, total 0");
r = R.rechercherTachesPhasage(OUVRAGES, LOTS, "fictif", 2);
exiger(r.liste.length === 2 && r.total === 5, `plafond : 2 rendus, total 5 annoncé (trouvé ${r.liste.length}/${r.total})`);
exiger(R.rechercherTachesPhasage(null, null, "x").total === 0, "données absentes : aucun plantage");
exiger(R.normaliserRecherche(" Évacuation  Douche ") === "evacuation douche", "normalisation : minuscules, sans accents, espaces réduits");

// ─── 2. Écran ─────────────────────────────────────────────────────────────
const BRUT = lire("src/Renovation/PhasageV2.jsx");
const P = sansCommentaires(BRUT);
const tranche = (debut, fin) => {
  const i = P.indexOf(debut);
  if (i === -1) return "";
  const j = P.indexOf(fin, i + debut.length);
  return j === -1 ? "" : P.slice(i, j);
};
exiger(/const isMobile = useIsMobile\(\);/.test(P), "PhasageV2.jsx : const isMobile = useIsMobile();");
exiger(lire("src/hooks.js").includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile doit rester à 767 px");
// (v2) la recherche unique (rechercherPhasage) remplace rechercherTachesPhasage
// dans l'écran ; elle l'appelle elle-même pour les tâches (même correspondance).
exiger(/import \{ rechercherPhasage, initialesOuvrier \} from "\.\/rechercheTachesPhasage";/.test(P), "PhasageV2.jsx : recherche importée de la façade");

// Niveau du téléphone = classes show-* d'App.jsx.
// (v2) niveau « ouvrages » seulement hors liste du chantier (ordinateur et
// chantier sous-traité) ; les classes show-* suivent niveauMobile, donc la
// même règle qu'avant quand chantierSurUnEcran est faux (ordinateur).
exiger(/const chantierSurUnEcran = isMobile && !sousTraite;/.test(P), "(v2) liste du chantier : téléphone seulement, hors sous-traité");
exiger(/const niveauMobile = selectedOuvrageId && !sousTraite \? "taches" : selectedLotId && !chantierSurUnEcran \? "ouvrages" : "lots";/.test(P),
  "niveauMobile : même règle que les classes show-taches / show-ouvrages / show-lots");
exiger(/className=\{`p2-cols show-\$\{niveauMobile\}`\}/.test(P),
  "p2-cols : classes show-* = niveauMobile (ordinateur : mêmes classes qu'avant)");
const app = lire("src/App.jsx");
exiger(/\.p2-cols\.show-lots \.p2-pane-lots\{display:flex!important\}/.test(app), "App.jsx : un panneau à la fois sur téléphone (inchangé)");

// Barre de chemin.
exiger(/\{isMobile && barreCheminMobile\(\)\}/.test(P), "barre de chemin : téléphone seulement");
const chemin = tranche("const barreCheminMobile = () => {", "const blocRechercheMobile");
exiger(chemin.length > 0, "barre de chemin (barreCheminMobile) introuvable");
exiger(/position: "sticky", top: 0/.test(chemin), "barre de chemin : collante (sticky, top 0)");
exiger(/data-chemin-mobile="retour" onClick=\{remonterUnNiveau\}/.test(chemin) && /width: 44, height: 44/.test(chemin),
  "bouton retour : 44 × 44 px, remonte d'un niveau");
exiger(/\{niveauMobile !== "lots" && \(/.test(chemin), "bouton retour : absent au niveau Lots (rien au-dessus)");
exiger(/aria-current="page"/.test(chemin), "chemin : niveau courant marqué (aria-current)");
exiger(/\{ cle: "lots", label: chantierSurUnEcran \? "Chantier" : "Lots", aller: allerAuxLots \}/.test(chemin)
  && /\{ cle: "lot", label: nomLot, aller: allerAuxOuvrages \}/.test(chemin)
  && /\{ cle: "ouvrage", label: nomOuvrage, aller: null \}/.test(chemin),
  "chemin : Lots (v2 : « Chantier ») › lot › ouvrage, chaque élément remonte à son niveau");
exiger(/if \(chantierSurUnEcran && niveauMobile === "lots"\) return null;/.test(chemin),
  "(v2) liste du chantier : pas de barre de chemin (rien au-dessus)");
exiger(/selectedLotId === "_orphans" \? "Sans lot"/.test(chemin), "chemin : « Sans lot » pour les ouvrages sans lot");
exiger(/const allerAuxLots = \(\) => \{ setSelectedLotId\(null\); setSelectedOuvrageId\(null\); \};/.test(P),
  "« Lots » : même action que l'ancien « ‹ Lots » (setSelectedLotId(null) + setSelectedOuvrageId(null))");
exiger(/const allerAuxOuvrages = \(\) => setSelectedOuvrageId\(null\);/.test(P),
  "lot : même action que l'ancien « ‹ Ouvrages » (setSelectedOuvrageId(null))");
exiger(/const remonterUnNiveau = \(\) => \(niveauMobile === "taches" \? allerAuxOuvrages\(\) : allerAuxLots\(\)\);/.test(P),
  "retour : tâches → ouvrages, ouvrages → lots");
// Anciens petits boutons : classe mobile-only (jamais visibles sur ordinateur),
// remplacés par le chemin sur téléphone ; gardés hors téléphone pour un rendu
// ordinateur identique au pixel près.
exiger(/\{!isMobile && \(\s*<button className="mobile-only" onClick=\{\(\) => \{ setSelectedLotId\(null\); setSelectedOuvrageId\(null\); \}\}[\s\S]{0,400}?‹ Lots\s*<\/button>\s*\)\}/.test(P),
  "« ‹ Lots » : remplacé par le chemin sur téléphone (rendu seulement hors téléphone)");
exiger(/\{!isMobile && \(\s*<button className="mobile-only" onClick=\{\(\) => setSelectedOuvrageId\(null\)\}[\s\S]{0,400}?‹ Ouvrages\s*<\/button>\s*\)\}/.test(P),
  "« ‹ Ouvrages » : remplacé par le chemin sur téléphone (rendu seulement hors téléphone)");
exiger((P.match(/‹ Lots|‹ Ouvrages/g) || []).length === 2, "« ‹ Lots » / « ‹ Ouvrages » : aucune autre copie");
exiger(/\{!isMobile && <div style=\{colHeader\}><Icon as=\{Boxes\} size=\{12\}\/> Lots<\/div>\}/.test(P),
  "en-tête « Lots » : ordinateur inchangé (remplacé par le chemin sur téléphone)");

// Recherche.
exiger(/\{isMobile && niveauMobile !== "taches" && !sousTraite && blocRechercheMobile\(\)\}/.test(P),
  "recherche : téléphone seulement, niveaux Lots et Ouvrages");
exiger(/const rechercheMobileActive = isMobile && niveauMobile !== "taches" && !sousTraite && rechercheMobile\.trim\(\) !== "";/.test(P),
  "recherche active : téléphone seulement");
exiger(/style=\{\{ flex: 1, display: rechercheMobileActive \? "none" : "grid", gridTemplateColumns:/.test(P),
  "colonnes : masquées seulement pendant une recherche (ordinateur : grid, inchangé)");
const recherche = tranche("const blocRechercheMobile = () => (", "const enteteTachesMobile");
exiger(recherche.length > 0, "bloc de recherche introuvable");
exiger(/<input type="search" value=\{rechercheMobile\}/.test(recherche) && /minHeight: 44, fontSize: 16/.test(recherche),
  "champ de recherche : 44 px de haut, texte 16 px (pas de zoom iOS)");
exiger(/aria-label="Chercher une tâche, une pièce ou un ouvrier"/.test(recherche), "champ de recherche : libellé accessible (v2 : tâche, pièce, ouvrier)");
exiger(/const res = rechercherPhasage\(ouvrages, lots, pieces, rechercheMobile\);/.test(recherche),
  "recherche : sur les ouvrages, lots et pièces déjà chargés");
exiger(!/supabase|\.rpc\(|fetch\(|updateOuvrages|updateTache|enregistrer\(/.test(recherche),
  "recherche : aucune requête ni écriture");
exiger(/Aucun résultat/.test(recherche) && /role="status" data-recherche-mobile="aucune"/.test(recherche),
  "« Aucun résultat » (v2, recherche unique) affiché clairement quand rien ne correspond");
exiger(/\{r\.nom\}/.test(recherche) && /\{r\.lot\} › \{r\.ouvrage\}/.test(recherche), "résultat : nom de la tâche + lot › ouvrage");
const ouvrir = tranche("const ouvrirResultatRecherche = (r) => {", "const resultatsRechercheMobile");
exiger(/setSelectedLotId\(r\.lotId\);/.test(ouvrir) && /setSelectedOuvrageId\(r\.ouvrageId\);/.test(ouvrir),
  "résultat touché : ouvre son lot et son ouvrage");
exiger(/if \(pieceFiltre && filtrerParPiece\(\[r\.tache\], pieceFiltre, pieces\)\.length === 0\) setPieceFiltre\(""\);/.test(ouvrir),
  "résultat touché : le filtre pièce n'est levé que s'il cachait la tâche");
exiger(/setTacheTrouveeId\(r\.tacheId\);/.test(ouvrir) && /setSaisieMobileTacheId\(r\.tacheId\);/.test(ouvrir),
  "résultat touché : tâche défilée et soulignée, feuille « mise à jour rapide » ouverte");
// Projet v2, tâche 1 : le repère est porté par la ligne dense (téléphone seulement).
exiger(/"data-tache-id": String\(t\.id\)/.test(P) && /\{isMobile \? listeDenseMobile\(\) : blocTachesParPiece\(taches, rendreTache\)\}/.test(P),
  "ligne téléphone : repère data-tache-id (téléphone seulement)");
exiger(/el\.scrollIntoView\(\{ block: "center" \}\)/.test(P), "tâche trouvée : défilée jusqu'à l'écran");

// Filtre par pièce, répartition.
const enteteT = tranche("const enteteTachesMobile = () => {", "const inp = {");
exiger(enteteT.length > 0, "en-tête Tâches téléphone introuvable");
exiger(/\{isMobile \? enteteTachesMobile\(\) : \(<>/.test(P), "en-tête Tâches : version téléphone, ordinateur inchangé");
exiger(/onChange=\{e => setPieceFiltre\(e\.target\.value\)\}/.test(enteteT) && /<option value="">Toutes les pièces<\/option>/.test(enteteT)
  && /<option value=\{SANS_PIECE\}>Sans pièce<\/option>/.test(enteteT), "filtre pièce : même liste, même réglage (pieceFiltre)");
exiger(/checked=\{grouperPieces\} onChange=\{e => setGrouperPieces\(e\.target\.checked\)\}/.test(enteteT), "regroupement par pièce : même réglage");
exiger(/onClick=\{\(\) => setPiecesOuvert\(true\)\}/.test(enteteT), "Pièces : même fenêtre");
exiger(/setSelectionTaches\(sel => \(sel \? null : new Set\(\)\)\)/.test(enteteT), "choix multiple : même bascule");
exiger(/onClick=\{\(\) => createTache\(selectedOuvrage\.id\)\}/.test(enteteT), "+ Tâche : même action");
exiger(/minHeight: 44, fontSize: 16/.test(enteteT), "filtre pièce : liste de 44 px en 16 px");
exiger(/pieceFiltre \? `Pièce : /.test(enteteT), "filtre pièce actif : toujours affiché, même réglages repliés");
// Projet v2, tâche 3 : pendant un choix multiple, le bandeau « N tâches
// choisies » porte le ✕ qui y met fin ; le panneau Pièces ne s'ouvre plus seul.
exiger(/const panneauPieces = piecesMobileOuvert;/.test(enteteT)
  && /data-selection-mobile="annuler" onClick=\{fermerSelection\}/.test(P), "choix multiple en cours : on peut toujours y mettre fin (✕ du bandeau)");
exiger(/onClick=\{\(\) => setRepartitionOuvrageId\(selectedOuvrage\.id\)\}/.test(enteteT), "Répartition : même action (setRepartitionOuvrageId)");
exiger(/\{er\.ok \? "Répartition : 100 %" : `Répartition : \$\{totalTxt\} % ≠ 100 %`\}/.test(enteteT), "libellé « Répartition : 100 % » / « Répartition : X % ≠ 100 % »");
exiger(/const er = etatRepartition\(selectedOuvrage\);/.test(enteteT) && /if \(!er\.applicable\) return null;|\{er\.applicable && \(/.test(enteteT),
  "Répartition : même état (etatRepartition), même condition d'affichage");

// Message sans chantier.
exiger(/\{isMobile \? \(\s*<div data-chantier-vide="mobile"[^>]*>\s*Touchez « Choisir un chantier » en haut pour commencer\./.test(P),
  "sans chantier, téléphone : « Touchez « Choisir un chantier » en haut pour commencer. »");
exiger(/\) : \(\s*<div style=\{\{ fontSize: FONT\.sm\.size, color: T\.textSub, lineHeight: 1\.6 \}\}>\s*Sélectionne un chantier en haut à droite pour afficher ses lots, ouvrages et tâches\./.test(P),
  "sans chantier, ordinateur : message d'origine inchangé");

// Cibles et textes des nouveaux éléments.
const nouveaux = [chemin, recherche, enteteT, tranche("const btnMobile = {", "const barreCheminMobile")].join("\n")
  .replace(/width: 20, height: 20, margin: 0/g, "");   // case à cocher : la cible est son libellé de 44 px
const tailles = [...nouveaux.matchAll(/\b(?:minHeight|height|minWidth|width): (\d+)\b/g)].map(m => Number(m[1])).filter(h => h > 0);
exiger(tailles.length > 0 && tailles.every(h => h >= 44), `nouveaux éléments : cibles d'au moins 44 px (trouvé ${tailles.join(", ")})`);
const polices = [...nouveaux.matchAll(/fontSize: (\d+)/g)].map(m => Number(m[1]));
exiger(polices.length > 0 && polices.every(f => f >= 15), `nouveaux éléments : textes d'au moins 15 px (trouvé ${polices.join(", ")})`);
exiger(!/FONT\./.test(nouveaux), "nouveaux éléments : pas de taille FONT.* (trop petite au doigt)");

// Ordinateur : en-tête Tâches d'origine intact.
const enteteOrdi = tranche("{isMobile ? enteteTachesMobile() : (<>", "<div className=\"p2-col-corps\" style={colBody}>");
exiger(/\{er\.ok \? "% : 100" : `% : \$\{String\(er\.total\)\.replace\("\.", ","\)\} ≠ 100`\}/.test(enteteOrdi), "ordinateur : bouton « % : 100 » inchangé");
exiger(/title="Filtrer par pièce"\s*style=\{\{ fontSize: 11,/.test(enteteOrdi) && /\/> par pièce/.test(enteteOrdi), "ordinateur : filtre et regroupement par pièce inchangés");
exiger(/<Icon as=\{ClipboardList\} size=\{12\}\/> Tâches/.test(enteteOrdi), "ordinateur : en-tête « Tâches » inchangé");
exiger(/<div className="p2-col-entete-taches" style=\{colHeader\}>/.test(P), "colonne Tâches : en-tête marqué p2-col-entete-taches");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur la navigation du Phasage sur téléphone :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — navigation du Phasage sur téléphone : chemin collant, retour 44 px, recherche sans accents ni requête, « Aucun résultat », filtre pièce au doigt, « Répartition », message sans chantier corrigé, ordinateur inchangé.");
