#!/usr/bin/env node
// Projet « Phasage sur téléphone, interface repensée (v2) » — tâche 1 :
// ouvrage dense (src/Renovation/ouvrageDenseMobile.mjs + PhasageV2.jsx).
//
//   node scripts/verif-phasage-mobile-ouvrage-dense.mjs
//
// 1. Module pur, sur des exemples fictifs : groupes (à faire / finies, ordre
//    du phasage conservé), compteurs, filtres (un second appui revient à la
//    vue normale), repli des finies, dépassement IDENTIQUE à
//    couleurDepassement, hors devis jamais comparé, sans prévu « — » et
//    jamais dépassé, avancement non saisi = 0 %.
// 2. Écran (lecture du source) : rendu sur téléphone seulement, mêmes sources
//    d'heures que l'ordinateur, toucher une ligne = feuille « mise à jour
//    rapide », « Choisir plusieurs » conservé, cibles ≥ 44 px, textes
//    ≥ 13 px, préférence locale, ordinateur intact.
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  vueOuvrageDense, lignesOuvrage, compteursOuvrage, heuresLigne, libelleHeuresLigne, libelleHeuresComplet,
  basculerFiltre, avancementLigne, lireFiniesDepliees, CLE_FINIES_DEPLIEES,
  FILTRE_A_FAIRE, FILTRE_DEPASSEES, FILTRE_FINIES,
} from "../src/Renovation/ouvrageDenseMobile.mjs";
import { couleurDepassement, tacheHeuresReelles, tacheHeuresVendues, tacheHorsDevis } from "../src/chantierFinance.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const egal = (a, b, message) => exiger(JSON.stringify(a) === JSON.stringify(b), `${message} (attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)})`);

// ─── 1. Module pur — exemple issu des tests, données fictives ─────────────
// Même lecture que l'écran : heures lues par les fonctions de chantierFinance.
const entree = (t) => ({ tache: t, heuresReelles: tacheHeuresReelles(t, new Map()), heuresVendues: tacheHeuresVendues(t), horsDevis: tacheHorsDevis(t) });
const T = [
  { id: "a", nom: "FICTIF fini dépassé", avancement: 100, heures_reelles: 3.84, heures_vendues: 2.85 },
  { id: "b", nom: "FICTIF à faire 60", avancement: 60, heures_reelles: 2.1, heures_vendues: 3 },
  { id: "c", nom: "FICTIF fini juste", avancement: 100, heures_reelles: 1, heures_vendues: 1 },
  { id: "d", nom: "FICTIF à faire dépassé", avancement: "40", heures_reelles: 5, heures_vendues: 2.5 },
  { id: "e", nom: "FICTIF hors devis", avancement: 100, heures_reelles: 9, heures_vendues: 1, hors_devis: true },
  { id: "f", nom: "FICTIF sans prévu", avancement: 20, heures_reelles: 4 },
  { id: "g", nom: "FICTIF jamais saisi" },
  { id: "h", nom: "FICTIF au-delà de 100", avancement: 130, heures_reelles: [1, 0.5], heures_vendues: 2 },
];
const E = T.map(entree);
const ids = (ls) => ls.map((l) => l.tache.id);

// Avancement : même lecture que la carte (entier borné), non saisi = 0 %.
egal(T.map(avancementLigne), [100, 60, 100, 40, 100, 20, 0, 100], "avancement affiché (entier borné 0-100, jamais saisi = 0)");

// Dépassement : identique à couleurDepassement, sauf hors devis (jamais comparé).
for (const e of E) {
  const attendu = e.horsDevis ? null : couleurDepassement(e.heuresReelles, e.heuresVendues);
  egal(heuresLigne(e).couleur, attendu, `dépassement de « ${e.tache.nom} » = couleurDepassement`);
  egal(heuresLigne(e).depassee, attendu != null, `dépassée ? « ${e.tache.nom} »`);
}
egal(heuresLigne(E[4]).cas, "hors-devis", "hors devis : jamais comparé");
egal(heuresLigne(E[5]), { cas: "sans-prevu", couleur: null, depassee: false }, "sans heures prévues : jamais un dépassement");
egal(heuresLigne(E[6]), { cas: "aucune", couleur: null, depassee: false }, "aucune heure : rien");
// Cas limites de la règle : égalité et prévu nul.
egal(heuresLigne({ heuresReelles: 2, heuresVendues: 2 }).depassee, false, "réel = prévu : pas dépassé");
egal(heuresLigne({ heuresReelles: 2.01, heuresVendues: 2 }).depassee, true, "réel > prévu : dépassé");
egal(heuresLigne({ heuresReelles: 2, heuresVendues: 0 }).depassee, false, "prévu nul : pas dépassé");

// Libellés.
egal(libelleHeuresLigne(E[0]), "3,8 / 2,9 h", "libellé court « faites / prévues h »");
egal(libelleHeuresLigne(E[1]), "2,1 / 3 h", "libellé court, arrondi d'affichage à 0,1 h");
egal(libelleHeuresLigne(E[4]), "9 h · hors devis", "hors devis : « X h · hors devis »");
egal(libelleHeuresLigne({ heuresReelles: 0, heuresVendues: 0, horsDevis: true }), "hors devis", "hors devis sans heure");
egal(libelleHeuresLigne(E[5]), "4 / — h", "sans prévu : « — »");
egal(libelleHeuresLigne(E[6]), null, "aucune heure : pas de libellé");
egal(libelleHeuresComplet(E[0]), "3,8 h faites / 2,9 h prévues (dépassé)", "libellé complet (lecteur d'écran)");
egal(libelleHeuresComplet(E[5]), "4 h faites / — h prévues", "libellé complet sans prévu");
egal(libelleHeuresLigne(E[7]), "1,5 / 2 h", "heures réelles en liste : même somme que tacheHeuresReelles");

// Groupes, ordre conservé, compteurs.
const lignes = lignesOuvrage(E);
egal(compteursOuvrage(lignes), { [FILTRE_A_FAIRE]: 4, [FILTRE_DEPASSEES]: 2, [FILTRE_FINIES]: 4 }, "compteurs À faire / Dépassées / Finies");
const normale = vueOuvrageDense(E);
egal(ids(normale.pleines), ["b", "d", "f", "g"], "vue normale : à faire en haut, ordre du phasage");
egal(ids(normale.finies), ["a", "c", "e", "h"], "vue normale : finies dessous, ordre du phasage");
egal(normale.repli, { nombre: 4, deplie: true }, "repli « Finies · N » déplié par défaut");
egal(normale.vide, null, "vue normale : pas de message");
const repliee = vueOuvrageDense(E, { finiesDepliees: false });
egal(ids(repliee.finies), [], "finies repliées : masquées");
egal(repliee.repli, { nombre: 4, deplie: false }, "finies repliées : le repli reste affiché avec le nombre");
egal(ids(repliee.pleines), ["b", "d", "f", "g"], "finies repliées : à faire inchangées");
const aFaire = vueOuvrageDense(E, { filtre: FILTRE_A_FAIRE, finiesDepliees: true });
egal([ids(aFaire.pleines), ids(aFaire.finies), aFaire.repli], [["b", "d", "f", "g"], [], null], "filtre « À faire »");
const dep = vueOuvrageDense(E, { filtre: FILTRE_DEPASSEES, finiesDepliees: false });
egal([ids(dep.pleines), ids(dep.finies), dep.repli], [["d"], ["a"], null], "filtre « Dépassées » : à faire puis finies, même si les finies sont repliées");
const fin = vueOuvrageDense(E, { filtre: FILTRE_FINIES, finiesDepliees: false });
egal([ids(fin.pleines), ids(fin.finies), fin.repli], [[], ["a", "c", "e", "h"], null], "filtre « Finies » : toutes les finies, sans repli");
// Compteurs = nombre de lignes montrées par le filtre correspondant.
egal([aFaire.pleines.length, dep.pleines.length + dep.finies.length, fin.finies.length],
  [normale.compteurs[FILTRE_A_FAIRE], normale.compteurs[FILTRE_DEPASSEES], normale.compteurs[FILTRE_FINIES]],
  "chaque compteur = nombre de lignes affichées par son filtre");
// Pastilles : un appui active, un second revient à la vue normale.
egal(basculerFiltre(null, FILTRE_DEPASSEES), FILTRE_DEPASSEES, "un appui active le filtre");
egal(basculerFiltre(FILTRE_DEPASSEES, FILTRE_DEPASSEES), null, "un second appui revient à la vue normale");
egal(basculerFiltre(FILTRE_DEPASSEES, FILTRE_FINIES), FILTRE_FINIES, "un appui sur une autre pastille change de filtre");
// Messages : un état vide se dit.
egal(vueOuvrageDense(E.filter((e) => e.tache.avancement === 100 || e.tache.avancement === 130)).vide,
  "Toutes les tâches de cet ouvrage sont finies.", "tout fini : message explicite");
egal(vueOuvrageDense([E[1]], { filtre: FILTRE_DEPASSEES }).vide, "Aucune tâche dépassée dans cet ouvrage.", "aucune dépassée : message");
egal(vueOuvrageDense([], {}).vide, null, "ouvrage sans tâche : géré par l'écran (« + Tâche »)");
// Préférence locale.
egal([lireFiniesDepliees(null), lireFiniesDepliees("1"), lireFiniesDepliees("0")], [true, true, false], "préférence « finies dépliées » : dépliées par défaut");
egal(CLE_FINIES_DEPLIEES, "p2_finies_depliees", "clé de préférence locale");
// Pureté.
const MOD = lire("src/Renovation/ouvrageDenseMobile.mjs");
const MODc = sansCommentaires(MOD);
exiger(!/supabase|fetch\(|Date\.now|new Date|localStorage|window\.|document\./.test(MODc), "module pur : ni base, ni horloge, ni navigateur");
exiger(/^import \{ couleurDepassement, fmtH \} from "\.\.\/chantierFinance\.mjs";$/m.test(MOD), "module : règle de dépassement et formateur d'heures de chantierFinance (aucune règle nouvelle)");
exiger(lire("src/Renovation/ouvrageDenseMobile.js").includes('export * from "./ouvrageDenseMobile.mjs";'), "façade ouvrageDenseMobile.js");
egal(T.map((t) => t.avancement), [100, 60, 100, "40", 100, 20, undefined, 130], "module : les tâches reçues ne sont pas modifiées");

// ─── 2. Écran ──────────────────────────────────────────────────────────────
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
exiger(/from "\.\/ouvrageDenseMobile";/.test(P), "PhasageV2.jsx : module importé par sa façade");

// Téléphone seulement ; ordinateur : même rendu qu'avant (blocTachesParPiece + rendreTache).
exiger(/\{isMobile \? listeDenseMobile\(\) : blocTachesParPiece\(taches, rendreTache\)\}/.test(P),
  "liste dense sur téléphone seulement ; ordinateur : blocTachesParPiece(taches, rendreTache) inchangé");
exiger(/\{isMobile && selectedOuvrage && taches\.length > 0 && filtresDenseMobile\(\)\}/.test(P), "pastilles de filtre : téléphone seulement");

// Mêmes données que l'écran.
const vue = tranche("const vueDenseMobile = () => {", "const filtresDenseMobile");
exiger(/const visibles = filtrerParPiece\(taches, pieceFiltre, pieces\);/.test(vue), "filtre par pièce : le même que l'ordinateur (filtrerParPiece)");
exiger(/heuresReelles: tacheHeuresReelles\(t\), heuresVendues: tacheHeuresVendues\(t\), horsDevis: tacheHorsDevis\(t\)/.test(vue),
  "heures : mêmes sources que la carte et l'ordinateur (tacheHeuresReelles / tacheHeuresVendues / tacheHorsDevis)");
exiger(/vueOuvrageDense\(entrees, \{ filtre: filtreDense, finiesDepliees \}\)/.test(vue), "rangement, filtres et compteurs : module pur");

// Pastilles.
const pastilles = tranche("const filtresDenseMobile = () => {", "const inp = {");
exiger(/const \{ compteurs \} = vueDenseMobile\(\)\.vue;/.test(pastilles), "compteurs des pastilles : la même vue que la liste");
exiger(/\[FILTRE_A_FAIRE, "À faire"\], \[FILTRE_DEPASSEES, "Dépassées"\], \[FILTRE_FINIES, "Finies"\]/.test(pastilles), "pastilles « À faire », « Dépassées », « Finies »");
exiger(/\{libelle\} · \{n\}/.test(pastilles), "pastilles : « Libellé · N »");
exiger(/setFiltreDense\(f => basculerFiltre\(f, cle\)\)/.test(pastilles), "pastille : second appui = vue normale (basculerFiltre)");
exiger(/aria-pressed=\{actif \? "true" : "false"\}/.test(pastilles), "pastille active annoncée (aria-pressed)");
exiger(/useEffect\(\(\) => \{ setFiltreDense\(null\); \}, \[selectedOuvrageId\]\);/.test(P), "filtre remis à zéro à chaque ouvrage");

// Lignes.
const liste = tranche("const cercleAvancement = (av) => {", "return (<>");
exiger(liste.length > 0, "liste dense introuvable");
exiger(/const toucherLigne = \(t\) => \(selectionTaches \? basculerSelection\(t\.id\) : setSaisieMobileTacheId\(t\.id\)\);/.test(liste),
  "toucher une ligne : feuille « mise à jour rapide » ; en « Choisir plusieurs », la ligne se coche");
exiger(/<input type="checkbox" className="p2-case-choix" checked=\{selectionTaches\.has\(String\(t\.id\)\)\}/.test(liste) && /onChange=\{\(\) => basculerSelection\(t\.id\)\}/.test(liste),
  "« Choisir plusieurs » : case à cocher dans la ligne");
exiger(/"data-tache-id": String\(t\.id\)/.test(liste) && /"data-tache-trouvee":/.test(liste), "ligne : repères de la recherche (tâche trouvée défilée et soulignée)");
exiger(/data-ligne-dense="a-faire"[\s\S]{0,200}minHeight: 50/.test(liste), "ligne à faire ≈ 50 px");
exiger(/data-ligne-dense="finie"[\s\S]{0,200}minHeight: 44/.test(liste), "ligne finie ≈ 44 px (cible tactile)");
exiger(/stroke=\{av >= 100 \? "#22c55e" : tacheColor\}/.test(liste), "cercle : couleur du lot (ou accent), vert à 100 %");
exiger(/\{nomTache\(t\)\}/.test(liste) && /whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"/.test(liste), "nom sur une ligne, points de suspension");
exiger(/libelleHeuresLigne\(l\)/.test(liste) && /title=\{libelleHeuresComplet\(l\)\}/.test(liste), "heures : libellé court, valeur en clair au toucher long / survol");
exiger(/color: l\.heures\.cas === "hors-devis" \? "#2563eb" : \(l\.heures\.couleur \|\| T\.textSub\)/.test(liste),
  "heures : rouge de couleurDepassement, bleu « hors devis » comme la carte");
exiger(/noms\.slice\(0, 3\)\.map\(initiales\)\.join\(" · "\)/.test(liste), "ouvriers : initiales (3 au plus, puis « +N »)");
exiger(/\{av\} %/.test(liste) && /data-ligne-dense="avancement"[\s\S]{0,200}fontSize: 19/.test(liste), "avancement « N % » à droite, en gras");
exiger(/data-ligne-dense="piece"/.test(liste), "pièce : petit badge discret");
exiger(!/setRapportsModal|setEditingTache|p2-edit-btn|p2-cr-btn/.test(liste), "plus de bouton compte rendu / crayon sur chaque ligne (accès par la feuille)");
exiger(!/updateTache|majAvancementTache|toggleOuvrier|updateOuvrages/.test(liste), "liste : aucune écriture (lecture seule, la feuille écrit)");
exiger(/data-finies-repli=""/.test(liste) && /Finies · \{vue\.repli\.nombre\} — \{vue\.repli\.deplie \? "masquer" : "afficher"\}/.test(liste),
  "repli « ✓ Finies · N — masquer / afficher »");
exiger(/onClick=\{\(\) => changerFiniesDepliees\(!vue\.repli\.deplie\)\}/.test(liste), "repli : bascule la préférence");
exiger(/grouperParPiece\(lignes\.map\(l => l\.tache\), pieces\)/.test(liste), "« Grouper » par pièce : mêmes groupes que l'ordinateur");
exiger(/role="status" data-ouvrage-dense="vide"/.test(liste), "état vide d'un filtre : message affiché");

// Feuille : accès compte rendu et « Modifier tout » toujours là.
const feuille = tranche("const feuilleSaisieMobile = () => {", "document.body");
exiger(/Comptes rendus \(\{n\}\)/.test(feuille) && /Modifier tout/.test(feuille), "feuille : comptes rendus et « Modifier tout » (remplacent les boutons de la ligne)");

// Préférence locale.
exiger(/localStorage\.getItem\(CLE_FINIES_DEPLIEES\)/.test(P) && /localStorage\.setItem\(CLE_FINIES_DEPLIEES, v \? "1" : "0"\)/.test(P),
  "repli des finies mémorisé localement");
// Recherche : la tâche trouvée est rendue visible.
const ouvrir = tranche("const ouvrirResultatRecherche = (r) => {", "const resultatsRechercheMobile");
exiger(/setFiltreDense\(null\);/.test(ouvrir) && /if \(avancementLigne\(r\.tache\) >= 100 && !finiesDepliees\) changerFiniesDepliees\(true\);/.test(ouvrir),
  "résultat de recherche : vue normale, finies dépliées si besoin");

// Cibles et textes.
const nouveaux = [pastilles, liste].join("\n").replace(/width="28" height="28"/g, "");
const tailles = [...nouveaux.matchAll(/\b(?:minHeight|height|minWidth|width): (\d+)\b/g)].map((m) => Number(m[1])).filter((h) => h > 0);
exiger(tailles.length > 0 && tailles.every((h) => h >= 44), `cibles d'au moins 44 px (trouvé ${tailles.join(", ")})`);
const polices = [...nouveaux.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
exiger(polices.length > 0 && polices.every((f) => f >= 13), `textes d'au moins 13 px (trouvé ${polices.join(", ")})`);
exiger(!/FONT\./.test(nouveaux), "pas de taille FONT.* (trop petite au doigt)");

// En-tête compact : une ligne d'actions.
const entete = tranche("const enteteTachesMobile = () => {", "const vueDenseMobile");
exiger(/data-actions-taches-mobile=""/.test(entete), "en-tête : une ligne d'actions (+ Tâche, Répartition, Pièces)");
exiger(/onClick=\{\(\) => createTache\(selectedOuvrage\.id\)\}/.test(entete) && /setRepartitionOuvrageId\(selectedOuvrage\.id\)/.test(entete)
  && /setPiecesMobileOuvert\(v => !v\)/.test(entete), "en-tête : + Tâche, Répartition et Pièces conservés");

// Défilement : page entière au niveau Tâches, chemin et pastilles collés (téléphone seulement).
const debut = BRUT.indexOf("@media(max-width:767px) {");
const cssMobile = debut === -1 ? "" : BRUT.slice(debut, BRUT.indexOf("${cssLisibiliteMobile(\"p2-root\")}", debut));
exiger(/\.p2-root \.p2-cols\.show-taches \{ flex: 0 0 auto !important; \}/.test(cssMobile), "téléphone : au niveau Tâches, la page défile");
exiger(/\.p2-root \.p2-filtres-dense \{ position: sticky; top: 53px; z-index: 4; \}/.test(cssMobile), "téléphone : pastilles collées sous le chemin");
exiger(/minHeight: 52,/.test(tranche("const barreCheminMobile = () => {", "const blocRechercheMobile")), "chemin : 52 px (+ 1 px de bordure) = décalage des pastilles");
exiger(/\.p2-root \.p2-ligne-dense\[data-tache-trouvee="oui"\]/.test(cssMobile), "tâche trouvée soulignée sur la ligne");
const horsMobile = BRUT.slice(0, debut) + BRUT.slice(debut + cssMobile.length);
exiger(!/p2-filtres-dense \{|p2-ligne-dense\[|show-taches \{/.test(horsMobile.replace(/className="[^"]*"/g, "")), "aucune règle dense hors du bloc téléphone");

// Ordinateur intact.
const rendre = tranche("const rendreTache = (t) => {", "const feuilleSaisieMobile");
exiger(/<div key=\{t\.id\} className="p2-bubble"/.test(rendre), "ordinateur : bulle de tâche inchangée");
exiger(/onClick=\{\(\) => \(selectionTaches \? basculerSelection\(t\.id\)\s*: setEditingTache\(\{ ouvrageId: selectedOuvrage\.id, tacheId: t\.id \}\)\)\}>/.test(rendre),
  "ordinateur : clic = fenêtre complète (setEditingTache), sélection inchangée");
exiger(/\{fmtH\(hr\)\}h \/ \{hv > 0 \? `\$\{fmtH\(hv\)\}h` : "—"\}/.test(rendre), "ordinateur : heures « Xh / Yh » inchangées");
exiger(/\{!isMobile && \(\s*<div className="p2-tache-expand"/.test(rendre), "ordinateur : panneau au survol inchangé");

// Décision du 17/12/2026 (livrée avec la tâche 3) : au niveau Tâches, sur
// téléphone, plus de bandeau d'avancement du chantier (la liste commence plus
// haut) ; il reste ailleurs et sur ordinateur. L'avancement de l'ouvrage
// ouvert est rappelé dans le chemin collant, même calcul que sa ligne dans la
// liste du chantier (avancementOuvrage, 0 sans tâche).
exiger(/\{chantierId && !loadingPhasage && ouvrages\.length > 0 && !\(isMobile && niveauMobile === "taches"\) && \(\(\) => \{/.test(P),
  "bandeau d'avancement : masqué au seul niveau Tâches sur téléphone (ordinateur et liste du chantier : inchangés)");
const cheminAv = tranche("const barreCheminMobile = () => {", "const blocRechercheMobile");
exiger(/niveauMobile === "taches" && selectedOuvrage && \(\(\) => \{/.test(cheminAv)
  && /const avO = \(selectedOuvrage\.taches \|\| \[\]\)\.length > 0 \? avancementOuvrage\(selectedOuvrage\) : 0;/.test(cheminAv)
  && /data-chemin-mobile="avancement"/.test(cheminAv) && /\{avO\} %/.test(cheminAv),
  "chemin : avancement de l'ouvrage ouvert « N % », même calcul que la ligne de la liste du chantier");
exiger(/const avancement = nbTaches > 0 \? avancementOuvrage\(o\) : 0;/.test(lire("src/Renovation/vueChantierMobilePhasage.mjs")),
  "liste du chantier : avancement d'ouvrage = avancementOuvrage (0 sans tâche), le même que le chemin");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur l'ouvrage dense du Phasage sur téléphone :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — ouvrage dense du Phasage sur téléphone : à faire / finies, compteurs et filtres du module pur, dépassement = couleurDepassement, hors devis et « — » respectés, feuille au toucher, cibles ≥ 44 px, ordinateur inchangé.");
