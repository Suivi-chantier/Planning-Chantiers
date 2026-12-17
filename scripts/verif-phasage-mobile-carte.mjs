#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 2 : carte de tâche
// lisible sur téléphone (src/Renovation/PhasageV2.jsx, colonne Tâches).
//
//   node scripts/verif-phasage-mobile-carte.mjs
//
// Contrôles statiques (lecture des fichiers source) :
//   1. pas de débordement : sur téléphone la grille des colonnes est bornée à
//      la largeur de l'écran (minmax(0, 1fr)), l'en-tête des tâches passe à la
//      ligne, aucune largeur fixe dans la tête de carte téléphone ;
//   2. heures libellées en clair (« faites » / « prévues »), mêmes sources
//      (tacheHeuresReelles / tacheHeuresVendues), même couleur
//      (couleurDepassement), cas hors devis et « — » quand rien n'est prévu ;
//   3. ouvriers : pastilles ≥ 24 px sans marge négative, « +N » au-delà de 3 ;
//   4. avancement ≥ 18 px ; boutons compte rendu et modifier ≥ 40 px ;
//      textes ≥ 13 px ; nom sur 2 lignes au plus (LibelleEditable) ;
//   5. ordinateur inchangé : l'ancienne ligne (heures « h / h », pastilles
//      18 px, boutons 26 px, panneau au survol) est toujours rendue hors
//      téléphone.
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

const BRUT = lire("src/Renovation/PhasageV2.jsx");
const P = sansCommentaires(BRUT);
const tranche = (texte, debut, fin) => {
  const i = texte.indexOf(debut);
  if (i === -1) return "";
  const j = texte.indexOf(fin, i + debut.length);
  return j === -1 ? "" : texte.slice(i, j);
};

// ─── Seuil téléphone commun ───────────────────────────────────────────────
exiger(/const isMobile = useIsMobile\(\);/.test(P), "PhasageV2.jsx : const isMobile = useIsMobile();");
exiger(lire("src/hooks.js").includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile doit rester à 767 px");

// ─── 1. Pas de débordement horizontal ─────────────────────────────────────
const cssMobile = tranche(BRUT, "@media(max-width:767px) {", "${cssLisibiliteMobile(\"p2-root\")}");
exiger(cssMobile.length > 0, "feuille téléphone du Phasage (@media(max-width:767px)) introuvable");
exiger(/\.p2-root \.p2-cols \{ grid-template-columns: minmax\(0, 1fr\) !important; \}/.test(cssMobile),
  "téléphone : la grille des colonnes doit être bornée à l'écran (minmax(0, 1fr)) — « 1fr » seul prend la largeur du contenu");
exiger(/\.p2-root \.p2-cols > \.p2-pane \{ min-width: 0; \}/.test(cssMobile), "téléphone : les colonnes peuvent rétrécir (min-width: 0)");
exiger(/\.p2-root \.p2-pane-taches > \.p2-col-entete-taches \{ flex-wrap: wrap;/.test(cssMobile),
  "téléphone : l'en-tête de la colonne Tâches doit passer à la ligne");
exiger(/<div className="p2-col-entete-taches" style=\{colHeader\}>/.test(P), "colonne Tâches : en-tête marqué p2-col-entete-taches");
exiger(/\.p2-root \.p2-carte-mobile:hover \{ transform: none; \}/.test(cssMobile),
  "téléphone : pas d'agrandissement au toucher (scale 1.02 = quelques px de débordement)");

// ─── Tête de carte téléphone ──────────────────────────────────────────────
const carte = tranche(P, "const enteteTacheMobile = (t, av) => {", "const rendreTache = (t) => {");
exiger(carte.length > 0, "tête de carte téléphone (enteteTacheMobile) introuvable");
exiger(/className=\{isMobile \? "p2-bubble p2-carte-mobile" : "p2-bubble"\}/.test(P), "carte : classe p2-carte-mobile sur téléphone seulement");
exiger(/\{isMobile \? enteteTacheMobile\(t, av\) : \(\s*<div style=\{\{ display: "flex", alignItems: "center", gap: 10 \}\}>/.test(P),
  "carte : la tête téléphone remplace la ligne ordinateur sur téléphone seulement");

// Aucune largeur fixe (en px) sauf les pastilles et boutons carrés.
const largeurs = [...carte.matchAll(/\b(?:width|minWidth): (\d+)/g)].map(m => Number(m[1]));
exiger(largeurs.every(l => l <= 44), `tête de carte téléphone : largeur fixe trop grande (${largeurs.join(", ")} px)`);
exiger(!/whiteSpace: "nowrap"[^}]*\}\}>\s*\{heureCourte/.test(carte), "ligne des heures : doit pouvoir passer à la ligne (pas de nowrap)");

// ─── 2. Heures libellées ──────────────────────────────────────────────────
exiger(/const hr = tacheHeuresReelles\(t\);/.test(carte) && /const hv = tacheHeuresVendues\(t\);/.test(carte),
  "heures : mêmes sources que l'ordinateur (tacheHeuresReelles / tacheHeuresVendues)");
exiger(/const col = couleurDepassement\(hr, hv\);/.test(carte), "heures : même couleur (couleurDepassement)");
exiger(/\{heureCourte\(hr\)\} h faites \/ \{hv > 0 \? `\$\{heureCourte\(hv\)\} h prévues` : "— h prévues"\}/.test(carte),
  "heures : « X h faites / Y h prévues », et « — h prévues » sans prévu (jamais un faux dépassement)");
exiger(/(?:\{|return )tacheHorsDevis\(t\) \? \([\s\S]*?h faites · ` : ""\}hors devis/.test(carte), "heures : tâche hors devis libellée « hors devis », sans comparaison");
// Tâche 3 : la ligne des heures est partagée avec la feuille « mise à jour
// rapide » (ligneHeuresMobile) ; la carte l'affiche toujours, en 14 px.
exiger(/const ligneHeuresMobile = \(t, taille = 14\) => \{/.test(carte) && /\{ligneHeuresMobile\(t\)\}/.test(carte),
  "heures : la carte affiche la ligne des heures (ligneHeuresMobile, 14 px par défaut)");
exiger(/const heureCourte = \(h\) => fmtH\(Math\.round\(\(parseFloat\(h\) \|\| 0\) \* 10\) \/ 10\);/.test(P),
  "heures : arrondi d'affichage à 0,1 h par le formateur commun fmtH (aucun nouveau calcul)");
exiger(/Réalisé \$\{fmtH\(hr\)\}h sur \$\{fmtH\(hv\)\}h prévues/.test(carte), "heures : l'infobulle garde la valeur exacte");

// ─── 3. Ouvriers ──────────────────────────────────────────────────────────
const ouvriers = tranche(carte, 'data-carte-mobile="ouvriers"', "</div>");
exiger(ouvriers.length > 0, "ouvriers : bloc téléphone introuvable");
exiger(!/marginLeft: -|margin: "-|gap: -/.test(ouvriers), "ouvriers : aucune marge négative (pastilles non chevauchées)");
const tailles = [...ouvriers.matchAll(/width: (\d+), height: (\d+)/g)].map(m => Math.min(+m[1], +m[2]));
exiger(tailles.length > 0 && tailles.every(t => t >= 24), "ouvriers : pastilles d'au moins 24 px");
exiger(/noms\.slice\(0, 3\)/.test(ouvriers) && /\+\{noms\.length - 3\}/.test(ouvriers), "ouvriers : 3 pastilles puis « +N »");
exiger(/title=\{noms\.join\(", "\)\}/.test(ouvriers), "ouvriers : liste complète des noms au toucher long / survol");

// ─── 4. Tailles : avancement, cibles, textes, nom ─────────────────────────
exiger(/data-carte-mobile="avancement"[\s\S]{0,120}fontSize: (1[89]|2\d)/.test(carte), "avancement : au moins 18 px");
exiger(/<InfoBulle contenu=\{avancementTacheDetail\(t, selectedOuvrage\)\}/.test(carte), "avancement : même détail qu'à l'ordinateur");
exiger(/minWidth: 44, height: 44/.test(carte), "boutons : cible tactile ≥ 40 px (44)");
exiger(/className="p2-cr-btn"[\s\S]*?style=\{bouton\}/.test(carte), "compte rendu : bouton au format tactile");
exiger(/const crs = rapportsPourTache\(t\);/.test(carte) && /setRapportsModal\(\{ tacheNom: nomTache\(t\), tacheId: t\.id, rapports: crs \}\)/.test(carte),
  "compte rendu : mêmes comptes rendus, même fenêtre qu'à l'ordinateur");
exiger(/className="p2-edit-btn"[\s\S]*?style=\{\{ \.\.\.bouton, padding: 0, width: 44 \}\}/.test(carte), "modifier : bouton 44 × 44 px");
exiger(/setEditingTache\(\{ ouvrageId: selectedOuvrage\.id, tacheId: t\.id \}\)/.test(carte), "modifier : ouvre la même fenêtre");
const polices = [...carte.matchAll(/fontSize: (\d+)/g)].map(m => Number(m[1]));
exiger(polices.length > 0 && polices.every(f => f >= 13), `textes de la carte téléphone : au moins 13 px (trouvé ${polices.join(", ")})`);
exiger(/<LibelleEditable T=\{T\} taille=\{15\} lignes=\{2\} tailleDevis=\{13\}/.test(carte), "nom : LibelleEditable, 2 lignes au plus, 15 px");
const LE = lire("src/Renovation/LibelleEditable.jsx");
exiger(/lignes = 1, tailleDevis = FONT\.xs\.size - 1 \}/.test(LE), "LibelleEditable : valeurs par défaut inchangées (1 ligne, libellé devis 10 px)");
exiger(/WebkitLineClamp: lignes/.test(LE), "LibelleEditable : coupe le nom au nombre de lignes demandé");
exiger(/uneLigne \? \{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" \} : \{\}/.test(LE), "LibelleEditable : comportement d'une ligne inchangé");

// ─── 5. Ordinateur inchangé ───────────────────────────────────────────────
const ordi = tranche(P, "{isMobile ? enteteTacheMobile(t, av) : (", "<div className=\"p2-tache-expand\"");
exiger(ordi.length > 0, "ligne ordinateur introuvable");
exiger(/\{fmtH\(hr\)\}h \/ \{hv > 0 \? `\$\{fmtH\(hv\)\}h` : "—"\}/.test(ordi), "ordinateur : heures « Xh / Yh » inchangées");
exiger(/width: 18, height: 18, borderRadius: "50%"/.test(ordi) && /marginLeft: idx === 0 \? 0 : -6/.test(ordi), "ordinateur : pastilles ouvriers inchangées");
exiger(/height: 26, padding: "0 7px"/.test(ordi) && /width: 26, height: 26, padding: 0/.test(ordi), "ordinateur : boutons compte rendu et modifier inchangés");
exiger(/className="p2-cr-btn"/.test(ordi) && /className="p2-edit-btn"/.test(ordi), "ordinateur : boutons présents");
exiger(/<BadgePiece nom=\{t\.piece_id \? nomPiece\.get\(t\.piece_id\) : null\} T=\{T\}\/>/.test(ordi), "ordinateur : badge de pièce inchangé");
exiger(/\{av\}%/.test(ordi), "ordinateur : avancement « N% » inchangé");
// Panneau au survol : conservé (remplacé sur téléphone à la tâche 3 seulement).
exiger(/<div className="p2-tache-expand" onClick=\{e => e\.stopPropagation\(\)\}>/.test(P), "panneau d'accès rapide (.p2-tache-expand) conservé");
exiger(/\.p2-bubble:hover \.p2-tache-expand \{/.test(BRUT), "panneau d'accès rapide : ouverture au survol inchangée");
exiger(BRUT.includes(".p2-root .p2-cr-btn { opacity: 1; }"), "bouton compte rendu toujours visible au doigt");

// ─── Résultat ─────────────────────────────────────────────────────────────
if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur la carte de tâche téléphone du Phasage :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — carte de tâche téléphone du Phasage : dans l'écran, heures libellées, ouvriers lisibles, cibles ≥ 40 px, ordinateur inchangé.");
