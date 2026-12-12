#!/usr/bin/env node
// Vérification du projet « appli mobile bureau », tâches 3 et 4 :
// Opérations et fiche chantier utilisables au doigt sur téléphone.
//
//   node scripts/verif-mobile-operations-fiche.mjs
//
// Contrôles statiques (lecture des fichiers source, aucune dépendance) : le
// script échoue si une adaptation mobile disparaît —
//   - cadres défilants des deux pages (liste et fiche) : flex 1, minHeight 0,
//     overflowY auto, défilement tactile, branchés sur le module de défilement ;
//   - marge basse de 96 px sur téléphone (bulle « Mes tâches ») ;
//   - barre d'onglets collée en haut sur téléphone, changement d'onglet qui
//     ramène au début du nouvel onglet ;
//   - boutons « Retour » assez grands sur téléphone ;
//   - petits boutons de la fiche (cycle de vie, QCD, comptes rendus) marqués
//     « pchan-tactile » avec leur règle 40 px réservée au téléphone ;
//   - boutons de l'agrandissement des photos agrandis sur téléphone ;
//   - entrée du Journal des MAJ (cherchée par son titre, pas par sa position).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const erreurs = [];
const exige = (fichier, texte, motif, pourquoi) => {
  const ok = motif instanceof RegExp ? motif.test(texte) : texte.includes(motif);
  if (!ok) erreurs.push(`${fichier} : ${pourquoi}`);
};
const compte = (texte, motif) => (texte.match(motif) || []).length;

// ── Module de défilement ──
const fDef = "src/Renovation/PageChantiersDefilement.js";
const def = lire(fDef);
exige(fDef, def, /export function useDefilementListeFiche\(/, "le crochet useDefilementListeFiche a disparu.");
exige(fDef, def, /useLayoutEffect\(/, "la remise en haut / la restauration de la liste n'est plus faite avant le dessin.");
exige(fDef, def, /positionListe\.current/, "la position de la liste n'est plus mémorisée.");
exige(fDef, def, /export function styleBarreOngletsCollee\(/, "le style de barre d'onglets collée a disparu.");
exige(fDef, def, /if \(!isMobile\) return undefined;/, "la barre collée doit rester réservée au téléphone (ordinateur inchangé).");
exige(fDef, def, /position: "sticky"/, "la barre d'onglets n'est plus collée (sticky).");
if (/supabase/i.test(def.replace(/\/\/.*$/gm, ""))) erreurs.push(`${fDef} : le module de défilement ne doit faire aucun accès aux données.`);

const cadre = /flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"/g;

// ── Page Opérations ──
const fOp = "src/Renovation/PageOperations.jsx";
const op = lire(fOp);
exige(fOp, op, 'from "./PageChantiersDefilement.js"', "n'importe plus le module de défilement.");
exige(fOp, op, /useDefilementListeFiche\(selection \? selection\.op\.id : null\)/, "le défilement n'est plus rattaché à l'opération ouverte.");
if (compte(op, cadre) < 2) erreurs.push(`${fOp} : la liste et la fiche doivent toutes deux être des cadres défilants (minHeight 0, défilement tactile).`);
exige(fOp, op, /data-mobile-defilement="liste" ref=\{defilement\.refConteneur\} onScroll=\{defilement\.surDefilementListe\}/, "la liste ne mémorise plus sa position.");
exige(fOp, op, /data-mobile-defilement="fiche" ref=\{defilement\.refConteneur\}/, "la fiche opération n'est plus branchée sur le défilement.");
exige(fOp, op, ".pops-list { padding: 14px 12px 96px !important; }", "la marge basse de la liste sur téléphone (bulle « Mes tâches ») a disparu.");
exige(fOp, op, ".pops-detail { padding: 14px 12px 96px !important; }", "la marge basse de la fiche opération sur téléphone a disparu.");
exige(fOp, op, /styleBarreOngletsCollee\(isMobile, bg, 12\)/, "la barre d'onglets n'est plus collée en haut sur téléphone.");
exige(fOp, op, /useRamenerAuxOngletsApresChangement\(defilement, onglet, selection \? selection\.op\.id : null, isMobile\)/, "changer d'onglet ne ramène plus au début de l'onglet.");
exige(fDef, def, /if \(actif && p\.cleFiche === cleFiche && p\.onglet !== onglet\) def\.ramenerAuxOnglets\(\)/, "le retour au début de l'onglet doit rester réservé au téléphone.");
exige(fOp, op, /data-mobile-retour[\s\S]{0,900}isMobile \? \{ minHeight: 40/, "le bouton « Opérations » (retour) n'est plus assez grand sur téléphone.");

// ── Fiche chantier ──
const fCh = "src/Renovation/PageChantiers.jsx";
const ch = lire(fCh);
exige(fCh, ch, 'from "./PageChantiersDefilement.js"', "n'importe plus le module de défilement.");
exige(fCh, ch, /useDefilementListeFiche\(selected \|\| null\)/, "le défilement n'est plus rattaché au chantier ouvert.");
if (compte(ch, cadre) < 2) erreurs.push(`${fCh} : la liste et la fiche doivent toutes deux être des cadres défilants (minHeight 0, défilement tactile).`);
exige(fCh, ch, /data-mobile-defilement="liste" ref=\{defilementFiche\.refConteneur\} onScroll=\{defilementFiche\.surDefilementListe\}/, "la liste des chantiers ne mémorise plus sa position.");
exige(fCh, ch, /data-mobile-defilement="fiche" ref=\{defilementFiche\.refConteneur\}/, "la fiche chantier n'est plus branchée sur le défilement.");
exige(fCh, ch, ".pchan-list{padding:14px 12px 96px!important}", "la marge basse de la liste sur téléphone a disparu.");
exige(fCh, ch, ".pchan-detail .pchan-detail-body{padding:14px 12px 96px!important", "la marge basse de la fiche sur téléphone a disparu.");
exige(fCh, ch, /styleBarreOngletsCollee\(isMobileFiche, bg, 12\)/, "la barre d'onglets de la fiche n'est plus collée en haut sur téléphone.");
exige(fCh, ch, /useRamenerAuxOngletsApresChangement\(defilementFiche, ongletFiche, selected \|\| null, isMobileFiche\)/, "changer d'onglet ne ramène plus au début de l'onglet.");
exige(fCh, ch, /onChange=\{setOngletFiche\}/, "le retour au début de l'onglet doit rester réservé au téléphone.");
exige(fCh, ch, /data-mobile-retour[\s\S]{0,900}isMobileFiche \? \{ minHeight: 40/, "le bouton « Retour » de la fiche n'est plus assez grand sur téléphone.");
// La règle 40 px doit rester DANS le bloc téléphone (ordinateur inchangé).
const blocMobile = ch.match(/@media\(max-width:767px\) \{\s*\.pchan-detail \.pchan-detail-header[\s\S]*?\n\s*\}\n/);
if (!blocMobile || !blocMobile[0].includes(".pchan-detail .pchan-tactile{min-height:40px")) {
  erreurs.push(`${fCh} : la règle « pchan-tactile » (40 px) doit rester dans le bloc réservé au téléphone.`);
}
if (compte(ch, /className="pchan-tactile"/g) < 20) erreurs.push(`${fCh} : des petits boutons de la fiche ont perdu la classe « pchan-tactile » (attendu au moins 20).`);
exige(fCh, ch, /className="ch-avancement"/, "le bloc Avancement global ne s'empile plus sur téléphone.");

// ── Agrandissement des photos ──
const fPh = "src/Renovation/PhotosOperation.jsx";
const ph = lire(fPh);
exige(fPh, ph, /isMobile \? \{ minWidth: 48, minHeight: 48 \}/, "les boutons de l'agrandissement des photos ne sont plus agrandis sur téléphone.");

// ── Journal des MAJ (cherché par titre) ──
const fJ = "src/Renovation/journalMaj.js";
const j = lire(fJ);
const titre = "Opérations et fiche chantier sur téléphone : onglets toujours à portée de doigt";
const i = j.indexOf(titre);
if (i < 0) erreurs.push(`${fJ} : entrée « ${titre}… » absente.`);
else {
  const entree = j.slice(Math.max(0, j.lastIndexOf("{", i)), j.indexOf("\n  },", i));
  if (!/id: "operations"/.test(entree) || !/id: "chantiers"/.test(entree)) erreurs.push(`${fJ} : l'entrée doit citer les pages « operations » et « chantiers ».`);
  if (!/type: "amelioration"/.test(entree)) erreurs.push(`${fJ} : l'entrée doit être de type « amelioration ».`);
}

if (erreurs.length) {
  console.error(`ÉCHEC — Opérations et fiche chantier sur téléphone : ${erreurs.length} problème(s)`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — Opérations et fiche chantier sur téléphone : défilement, onglets collés, retours et boutons tactiles en place.");
