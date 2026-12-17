#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 2 : carte de tâche
// lisible sur téléphone (src/Renovation/PhasageV2.jsx, colonne Tâches).
//
//   node scripts/verif-phasage-mobile-carte.mjs
//
// Depuis le projet v2 (tâche 1), la carte est remplacée par une ligne dense
// (src/Renovation/ouvrageDenseMobile.mjs) : les garanties restent, portées
// par la ligne. Contrôles statiques (lecture des fichiers source) :
//   1. pas de débordement : grille des colonnes bornée à l'écran
//      (minmax(0, 1fr)), en-tête des tâches qui passe à la ligne, aucune
//      largeur fixe dans la ligne téléphone, pas de bulle agrandie au toucher ;
//   2. heures : mêmes sources (tacheHeuresReelles / tacheHeuresVendues), même
//      couleur (couleurDepassement), hors devis et « — » quand rien n'est
//      prévu ; en clair (« faites » / « prévues ») au toucher long et dans la
//      feuille « mise à jour rapide » ;
//   3. ouvriers : initiales sans chevauchement, « +N » au-delà de 3 ;
//   4. avancement ≥ 18 px ; lignes de 50 / 44 px ; textes ≥ 13 px ; compte
//      rendu et modifier accessibles depuis la feuille (boutons 48 px) ;
//   5. ordinateur inchangé : la ligne d'origine (heures « h / h », pastilles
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

// ─── Ligne de tâche téléphone ─────────────────────────────────────────────
// Projet v2 (« Phasage sur téléphone, interface repensée »), tâche 1 : la
// carte de tâche (~140 px) est remplacée par une ligne dense (~50 / 44 px).
// Les garanties de la carte sont reportées sur la ligne ; les boutons compte
// rendu et modifier, qui étaient sur chaque carte, sont dans la feuille
// « mise à jour rapide » (contrôlée ici aussi).
const carte = tranche(P, "const cercleAvancement = (av) => {", "return (<>");
exiger(carte.length > 0, "ligne de tâche téléphone (liste dense) introuvable");
exiger(!/p2-bubble|p2-carte-mobile/.test(carte), "ligne téléphone : pas de bulle (pas d'agrandissement au survol, donc pas de débordement)");
exiger(!/\.p2-carte-mobile/.test(cssMobile), "téléphone : plus de règle pour l'ancienne carte");
exiger(/\{isMobile \? listeDenseMobile\(\) : blocTachesParPiece\(taches, rendreTache\)\}/.test(P),
  "la ligne téléphone remplace la bulle ordinateur sur téléphone seulement");

// Aucune largeur fixe (en px) au-delà des cibles carrées de 44-48 px.
const largeurs = [...carte.matchAll(/\b(?:width|minWidth): (\d+)/g)].map(m => Number(m[1]));
exiger(largeurs.every(l => l <= 48), `ligne téléphone : largeur fixe trop grande (${largeurs.join(", ")} px)`);
exiger((carte.match(/minWidth: 0/g) || []).length >= 3, "ligne téléphone : le nom et la sous-ligne peuvent rétrécir (minWidth: 0)");

// ─── 2. Heures ────────────────────────────────────────────────────────────
// Ligne : libellé court du module pur (« 2,1 / 3 h »), en clair au toucher
// long / lecteur d'écran ; feuille : « X h faites / Y h prévues ».
const vue = tranche(P, "const vueDenseMobile = () => {", "const filtresDenseMobile");
exiger(/heuresReelles: tacheHeuresReelles\(t\), heuresVendues: tacheHeuresVendues\(t\)/.test(vue),
  "heures : mêmes sources que l'ordinateur (tacheHeuresReelles / tacheHeuresVendues)");
exiger(/color: l\.heures\.cas === "hors-devis" \? "#2563eb" : \(l\.heures\.couleur \|\| T\.textSub\)/.test(carte),
  "heures : même couleur (couleurDepassement, via le module pur) ; hors devis en bleu");
exiger(/title=\{libelleHeuresComplet\(l\)\}/.test(carte), "heures : valeur en clair (« faites / prévues ») au toucher long");
const MOD = lire("src/Renovation/ouvrageDenseMobile.mjs");
exiger(/const couleur = couleurDepassement\(hr, hv\);/.test(MOD), "module : même règle de couleur (couleurDepassement)");
exiger(/hv > 0 \? heureCourte\(hv\) : "—"/.test(MOD), "module : « — » quand rien n'est prévu (jamais un faux dépassement)");
exiger(/if \(m\?\.horsDevis\) return \{ cas: "hors-devis", couleur: null, depassee: false \};/.test(MOD), "module : hors devis jamais comparé");
const feuilleH = tranche(P, "const ligneHeuresMobile = (t, taille = 14) => {", "const rendreTache");
exiger(/const hr = tacheHeuresReelles\(t\);/.test(feuilleH) && /const hv = tacheHeuresVendues\(t\);/.test(feuilleH)
  && /const col = couleurDepassement\(hr, hv\);/.test(feuilleH), "feuille : mêmes sources et même couleur");
exiger(/\{heureCourte\(hr\)\} h faites \/ \{hv > 0 \? `\$\{heureCourte\(hv\)\} h prévues` : "— h prévues"\}/.test(feuilleH),
  "feuille : « X h faites / Y h prévues », et « — h prévues » sans prévu");
exiger(/tacheHorsDevis\(t\) \? \([\s\S]*?h faites · ` : ""\}hors devis/.test(feuilleH), "feuille : tâche hors devis libellée « hors devis »");
exiger(/Réalisé \$\{fmtH\(hr\)\}h sur \$\{fmtH\(hv\)\}h prévues/.test(feuilleH), "feuille : l'infobulle garde la valeur exacte");
exiger(/const heureCourte = \(h\) => fmtH\(Math\.round\(\(parseFloat\(h\) \|\| 0\) \* 10\) \/ 10\);/.test(P)
  && /export const heureCourte = \(h\) => fmtH\(Math\.round\(\(parseFloat\(h\) \|\| 0\) \* 10\) \/ 10\);/.test(MOD),
  "heures : arrondi d'affichage à 0,1 h par le formateur commun fmtH (aucun nouveau calcul), identique ligne / feuille");

// ─── 3. Ouvriers ──────────────────────────────────────────────────────────
const ouvriers = tranche(carte, 'data-ligne-dense="ouvriers"', "</span>");
exiger(ouvriers.length > 0, "ouvriers : repère téléphone introuvable");
exiger(!/marginLeft: -|margin: "-|gap: -/.test(carte), "ouvriers : aucune marge négative (initiales non chevauchées)");
exiger(/noms\.slice\(0, 3\)\.map\(initiales\)\.join\(" · "\)/.test(ouvriers) && /\+\$\{noms\.length - 3\}/.test(ouvriers),
  "ouvriers : 3 initiales séparées puis « +N »");
exiger(/title=\{noms\.join\(", "\)\}/.test(ouvriers), "ouvriers : liste complète des noms au toucher long / survol");

// ─── 4. Tailles : avancement, cibles, textes, nom ─────────────────────────
exiger(/data-ligne-dense="avancement"[\s\S]{0,160}fontSize: (1[89]|2\d)/.test(carte), "avancement : au moins 18 px");
exiger(/minHeight: 50/.test(carte) && /minHeight: 44/.test(carte), "lignes : 50 px (à faire) et 44 px (finies) — cible tactile ≥ 44 px");
const polices = [...carte.matchAll(/fontSize: (\d+)/g)].map(m => Number(m[1]));
exiger(polices.length > 0 && polices.every(f => f >= 13), `textes de la ligne téléphone : au moins 13 px (trouvé ${polices.join(", ")})`);
exiger(/fontSize: 16, lineHeight: "21px", fontWeight: 700/.test(carte), "nom : 16 px, une ligne (points de suspension), complet dans la feuille");
// Compte rendu et modifier : dans la feuille, au format tactile.
const feuille = tranche(P, "const feuilleSaisieMobile = () => {", "document.body");
exiger(/const crs = rapportsPourTache\(t\);/.test(feuille) && /setRapportsModal\(\{ tacheNom: nomTache\(t\), tacheId: t\.id, rapports: crs \}\)/.test(feuille),
  "compte rendu : mêmes comptes rendus, même fenêtre qu'à l'ordinateur (depuis la feuille)");
exiger(/setEditingTache\(\{ ouvrageId: o\.id, tacheId: t\.id \}\)/.test(feuille), "modifier : même fenêtre (« Modifier tout » de la feuille)");
exiger(/minHeight: 48, minWidth: 48/.test(feuille), "feuille : boutons de 48 px");
const LE = lire("src/Renovation/LibelleEditable.jsx");
exiger(/lignes = 1, tailleDevis = FONT\.xs\.size - 1 \}/.test(LE), "LibelleEditable : valeurs par défaut inchangées (1 ligne, libellé devis 10 px)");
exiger(/uneLigne \? \{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" \} : \{\}/.test(LE), "LibelleEditable : comportement d'une ligne inchangé");

// ─── 5. Ordinateur inchangé ───────────────────────────────────────────────
const ordi = tranche(P, "const rendreTache = (t) => {", "<div className=\"p2-tache-expand\"");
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
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur la ligne de tâche téléphone du Phasage (ex-carte) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — ligne de tâche téléphone du Phasage (ex-carte) : dans l'écran, heures mêmes sources et même rouge, ouvriers lisibles, cibles ≥ 44 px, ordinateur inchangé.");
