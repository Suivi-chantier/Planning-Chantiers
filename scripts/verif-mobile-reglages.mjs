#!/usr/bin/env node
// Projet « appli mobile bureau », tâche 13b : page Réglages (id `admin`,
// Rénovation) sur téléphone.
//
//   node scripts/verif-mobile-reglages.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si les
// adaptations téléphone de la page Réglages disparaissent.
// Affichage seulement : aucune donnée, aucun droit, aucune liste de pages.
// Node pur, aucune dépendance.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const admin = lire("src/Renovation/Admin.jsx");
const ressources = lire("src/Renovation/PlanningResourcesAdmin.jsx");
const progbat = lire("src/Renovation/ProgbatInventaireAdmin.jsx");

const erreurs = [];
let nb = 0;
const ok = (cond, msg) => { nb++; if (!cond) erreurs.push(msg); };
const compter = (txt, re) => (txt.match(re) || []).length;

// 1. Bloc téléphone propre à la page, au même seuil que useIsMobile (767 px).
const bloc = (admin.match(/<div className="admin-page"[\s\S]*?@media\(max-width:767px\)\{([\s\S]*?)\n        \}\n      `\}<\/style>/) || [])[1] || "";
ok(bloc.length > 0, "bloc @media(max-width:767px) de la page Réglages présent");
ok(/\.admin-page\{padding:14px 12px 96px!important;-webkit-overflow-scrolling:touch;min-height:0\}/.test(bloc),
  "page : marges réduites, marge basse pour la bulle « Mes tâches », défilement tactile");
ok(/\.admin-page \.admin-tabs \.atab\{min-height:40px!important;padding:8px 14px!important;font-size:12px!important\}/.test(bloc),
  "onglets .atab : au moins 40 px de haut et texte à 12 px sur téléphone");
ok(/\.admin-page \.admin-tabs\{flex-wrap:nowrap!important;overflow-x:auto/.test(bloc),
  "onglets qui défilent de côté sur téléphone");
ok(/\.admin-page \.admin-grille-2\{grid-template-columns:1fr!important\}/.test(bloc),
  "formulaires à deux colonnes passés sur une colonne");
ok(/\.admin-page \.admin-matrice\{-webkit-overflow-scrolling:touch;max-width:100%\}/.test(bloc),
  "matrice rôles × pages qui défile dans son propre cadre");
ok(/\.admin-page \.admin-matrice th:first-child,\.admin-page \.admin-matrice td:first-child\{min-width:140px!important\}/.test(bloc),
  "première colonne de la matrice resserrée sur téléphone");

// 2. Ordinateur inchangé : marges et onglets d'origine en style.
ok(/<div className="admin-page" style=\{\{flex:1,overflowY:"auto",padding:"24px 28px",background:T\.bg\}\}>/.test(admin),
  "marges ordinateur d'origine conservées");
ok(compter(admin, /className=\{`atab \$\{a\?"on":"off"\}`\}/g) === 2, "sections et sous-onglets gardent la classe .atab");

// 3. Fenêtres : contrat commun « fenetre-mobile » (fond + boîte) partout.
const fondsAdmin = compter(admin, /className="fenetre-mobile-fond"/g);
const boitesAdmin = compter(admin, /className="fenetre-mobile"/g);
ok(fondsAdmin === 18, `Admin.jsx : 18 fonds de fenêtre portent fenetre-mobile-fond (trouvé ${fondsAdmin})`);
ok(boitesAdmin === 18, `Admin.jsx : 18 boîtes de fenêtre portent fenetre-mobile (trouvé ${boitesAdmin})`);
// Chaque fond de fenêtre (position fixed sur voile sombre) porte la classe.
const fixes = admin.split("\n").map((l, i) => [l, i]).filter(([l]) => /position: *"fixed"/.test(l) && !/#f4f6fa/.test(l));
for (const [l, i] of fixes) {
  const zone = admin.split("\n").slice(Math.max(0, i - 1), i + 1).join("\n");
  ok(/className="fenetre-mobile-fond"/.test(zone), `Admin.jsx ligne ${i + 1} : fenêtre sans fenetre-mobile-fond`);
}
ok(/className="fenetre-mobile-fond" onClick=\{\(\)=>setShowForm\(false\)\}/.test(ressources),
  "Indisponibilités : fond de fenêtre fenetre-mobile-fond");
ok(/className="fenetre-mobile" onClick=\{e=>e\.stopPropagation\(\)\}/.test(ressources),
  "Indisponibilités : boîte fenetre-mobile");
ok(/className="admin-grille-2" style=\{\{display:"grid",gridTemplateColumns:"1fr 1fr"/.test(ressources),
  "Indisponibilités : formulaire sur une colonne sur téléphone");
ok(/className="fenetre-mobile-fond" style=\{\{ position: "fixed"/.test(progbat),
  "ProGBat : fond de la fenêtre de synchronisation fenetre-mobile-fond");
ok(/className="fenetre-mobile" onMouseDown=\{e => e\.stopPropagation\(\)\}/.test(progbat),
  "ProGBat : boîte de la fenêtre de synchronisation fenetre-mobile");
ok(compter(admin, /className="admin-grille-2"/g) === 4, "Admin.jsx : 4 formulaires à deux colonnes marqués admin-grille-2");
ok(/className="admin-matrice"/.test(admin), "matrice rôles × pages marquée admin-matrice");

// 4. La page ne redéfinit pas les classes du contrat (définies dans App.jsx).
ok(!/\.fenetre-mobile/.test(admin), "Admin.jsx ne redéfinit pas .fenetre-mobile");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-reglages : ${erreurs.length}/${nb} contrôle(s) en échec`);
  for (const e of erreurs) console.error("  - " + e);
  process.exit(1);
}
console.log(`OK verif-mobile-reglages : ${nb} contrôles`);
