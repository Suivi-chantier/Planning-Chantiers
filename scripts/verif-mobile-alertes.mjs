#!/usr/bin/env node
// Projet « appli mobile bureau », tâche 5 : page Alertes (id `alertes`) sur
// téléphone.
//
//   node scripts/verif-mobile-alertes.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si les
// adaptations téléphone de src/Renovation/PageAlertes.jsx disparaissent.
// Node pur, aucune dépendance.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const page = lire("src/Renovation/PageAlertes.jsx");
const journal = lire("src/Renovation/journalMaj.js");

const erreurs = [];
let nb = 0;
const ok = (cond, msg) => { nb++; if (!cond) erreurs.push(msg); };

// 1. Même seuil téléphone que le reste de l'application.
ok(/import \{ useIsMobile \} from "\.\/Navigation";/.test(page), "useIsMobile importé depuis ./Navigation");
ok(/const isMobile = useIsMobile\(\);/.test(page), "isMobile calculé dans la page");

// 2. La page porte son propre défilement (App.jsx coupe le débordement).
ok(/flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"/.test(page),
  "conteneur défilant : flex 1 + minHeight 0 + overflowY auto + défilement tactile");
ok(/padding: isMobile \? "12px 12px calc\(40px \+ env\(safe-area-inset-bottom/.test(page),
  "marge basse téléphone (zone de sécurité) pour atteindre la dernière alerte");
// Ordinateur inchangé.
ok(/: "18px 16px 40px" \}\}>/.test(page), "marges ordinateur d'origine conservées");

// 3. Cartes d'alerte : cible du doigt, flèche visible, textes ≥ 12 px.
ok(/function CarteAlerte\(\{ alerte, T, onOuvrirChantier, isMobile = false \}\)/.test(page), "CarteAlerte reçoit isMobile");
ok((page.match(/onOuvrirChantier=\{onOuvrirChantier\} isMobile=\{isMobile\}\/>/g) || []).length === 3,
  "les trois listes (critique, à surveiller, information) passent isMobile");
ok(/minHeight: 44/.test(page), "carte d'alerte d'au moins 44 px de haut sur téléphone");
ok(/const petit = isMobile \? 12 : FONT\.xs\.size;/.test(page), "petits textes à 12 px sur téléphone");
ok(!/fontSize: FONT\.xs\.size(?!\s*\+)/.test(page), "aucun texte à FONT.xs (11 px) sans adaptation téléphone");
ok(/isMobile && cliquable && \(\s*<Icon as=\{ChevronRight\}/.test(page), "flèche « ouvrir la fiche » sur téléphone");
ok(/overflowWrap: "anywhere"/.test(page), "noms de chantier longs qui passent à la ligne");

// 4. Bouton « Information » : pleine largeur, 44 px.
ok(/\.\.\.\(isMobile \? \{ display: "flex", width: "100%", minHeight: 44/.test(page),
  "bouton « Information » pleine largeur et 44 px sur téléphone");
ok(/aria-expanded=\{infoOuvert\}/.test(page), "bouton « Information » annonce son état");

// 5. Le calcul ne bouge pas : même chaîne qu'avant.
ok(/calculerAlertesEcranV1\(\{/.test(page) && /chargerRelevesAlertesSemaines\(semaines\)/.test(page),
  "calcul des alertes inchangé (module partagé)");

// 6. Entrée du Journal des MAJ (recherchée par son titre, pas par sa position).
const titre = "Alertes sur téléphone : toute la liste défile et chaque alerte s'ouvre au doigt";
const i = journal.indexOf(`titre: "${titre}"`);
ok(i >= 0, "entrée du Journal des MAJ présente");
if (i >= 0) {
  const bloc = journal.slice(Math.max(0, journal.lastIndexOf("{", i)), journal.indexOf("},", i));
  ok(/pages: \[\{ id: "alertes", label: "Alertes" \}\]/.test(bloc), "entrée du journal rattachée à la page alertes");
  ok(/type: "amelioration"/.test(bloc), "entrée du journal de type amélioration");
}

if (erreurs.length) {
  console.error(`verif-mobile-alertes : ÉCHEC (${erreurs.length}/${nb})`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`verif-mobile-alertes : OK (${nb} contrôles)`);
