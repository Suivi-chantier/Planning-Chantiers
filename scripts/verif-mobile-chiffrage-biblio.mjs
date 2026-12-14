#!/usr/bin/env node
// Projet « appli mobile bureau », tâche 13c : pages Chiffrage (`info-client`),
// Biblio. ouvrages (`bibliotheque`) et Biblio. matériaux (`biblio-materiaux`)
// sur téléphone.
//
//   node scripts/verif-mobile-chiffrage-biblio.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si les
// adaptations téléphone de ces pages disparaissent, ou si elles sortent du
// bloc « téléphone » (sous 767 px) et risquent de changer l'ordinateur.
// Node pur, aucune dépendance.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
let nb = 0;
const ok = (cond, msg) => { nb++; if (!cond) erreurs.push(msg); };
const compter = (txt, motif) => (txt.match(motif) || []).length;

// Bloc CSS « téléphone » d'une page : du @media(max-width:767px){ jusqu'à la
// fin de la balise <style> qui le contient.
function blocTelephone(txt, fichier) {
  const i = txt.indexOf("@media(max-width:767px){");
  if (i < 0) { erreurs.push(`${fichier} : bloc @media(max-width:767px) introuvable`); return ""; }
  const j = txt.indexOf("`}</style>", i);
  return txt.slice(i, j < 0 ? undefined : j);
}
// Les règles téléphone ne doivent exister QUE dans le bloc téléphone.
function seulementDansBloc(txt, bloc, motif, fichier, libelle) {
  ok(bloc.includes(motif), `${fichier} : ${libelle} absent du bloc téléphone`);
  ok(compter(txt, new RegExp(motif.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) === compter(bloc, new RegExp(motif.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")),
    `${fichier} : ${libelle} utilisé hors du bloc téléphone (l'ordinateur changerait)`);
}

// ── 1. Fenêtres : classes du contrat commun « fenêtres sur téléphone ». ──
const FENETRES = {
  "src/Renovation/PageInfoClient.jsx": 14,   // +1 : création / renommage d'un chiffrage type
  "src/Renovation/ParcoursChiffrage.jsx": 1,
  "src/Renovation/AjusterLigne.jsx": 1,
  "src/Renovation/ConditionsVenteChiffrage.jsx": 1,
  "src/Renovation/ConditionsVenteLigne.jsx": 1,
  "src/Renovation/ProgbatApercuDevis.jsx": 1,
  "src/Renovation/Bibliotheque.jsx": 2,
  "src/Renovation/PageBibliothequeMateriaux.jsx": 3,
};
for (const [f, n] of Object.entries(FENETRES)) {
  const t = lire(f);
  ok(compter(t, /className="fenetre-mobile-fond"/g) === n, `${f} : ${n} fond(s) de fenêtre « fenetre-mobile-fond » attendu(s)`);
  ok(compter(t, /className="fenetre-mobile(?: [a-z-]+)?"/g) === n, `${f} : ${n} boîte(s) de fenêtre « fenetre-mobile » attendue(s)`);
  ok(!/\.fenetre-mobile(-fond)?\s*\{/.test(t), `${f} : les classes du contrat ne doivent pas être redéfinies ici`);
}
// Chaque fond de fenêtre sombre du chiffrage porte la classe (hors visionneuse photo plein écran).
{
  const f = "src/Renovation/PageInfoClient.jsx";
  const t = lire(f);
  const fonds = compter(t, /background:"rgba\(0,0,0,0\.75\)"/g);
  ok(fonds === compter(t, /className="fenetre-mobile-fond"/g), `${f} : une fenêtre du chiffrage n'a pas la classe « fenetre-mobile-fond » (${fonds} fonds)`);
}

// ── 2. Chiffrage : cibles ≥ 40 px, textes ≥ 12 px, sur téléphone seulement. ──
{
  const f = "src/Renovation/PageInfoClient.jsx";
  const t = lire(f);
  const b = blocTelephone(t, f);
  seulementDansBloc(t, b, ".pic-page button{min-height:40px}", f, "boutons ≥ 40 px");
  seulementDansBloc(t, b, ".pic-page .pic-tabs button{min-height:40px}", f, "onglets ≥ 40 px");
  seulementDansBloc(t, b, ".pic-page .pic-list-panel input{min-height:40px}", f, "recherche des projets ≥ 40 px");
  seulementDansBloc(t, b, '.pic-page input:not([type=checkbox]):not([type=radio]):not([type=range]),.pic-page select{min-height:40px}', f, "champs ≥ 40 px");
  seulementDansBloc(t, b, '.pic-page [style*="font-size: 11px"]{font-size:12px!important}', f, "textes de 11 px portés à 12 px");
  ok(b.includes('.pic-page [style*="font-size: 10px"]') && b.includes('.pic-page [style*="font-size: 9px"]'), `${f} : textes de 9 et 10 px non repris`);
  ok(/\.ouvrage-edit-row select\{\s*min-height:40px!important;/.test(b), `${f} : lignes d'ouvrage à 40 px sur téléphone`);
  ok(/\.cote-card input\{min-height:40px!important;/.test(b), `${f} : cartes de côtes à 40 px sur téléphone`);
}

// ── 3. Biblio. ouvrages. ──
{
  const f = "src/Renovation/Bibliotheque.jsx";
  const t = lire(f);
  const b = blocTelephone(t, f);
  ok(/className="page-padding biblio-page" style=\{\{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "24px 28px"/.test(t),
    `${f} : la page porte son propre défilement (marges ordinateur 24px 28px conservées)`);
  ok(compter(t, /className="biblio-grid-entete"/g) === 2, `${f} : les 2 en-têtes de colonnes portent « biblio-grid-entete »`);
  ok(t.includes('gridTemplateColumns: "20px minmax(220px,1.4fr) 150px 190px 72px 26px"'), `${f} : grille ordinateur des sous-tâches inchangée`);
  ok(t.includes('className="biblio-proprietes"'), `${f} : grille des propriétés repérée`);
  seulementDansBloc(t, b, ".biblio-page .biblio-grid-entete{display:flex!important;", f, "en-tête de colonnes en légende");
  seulementDansBloc(t, b, ".biblio-page .biblio-proprietes{grid-template-columns:1fr!important;", f, "propriétés en une colonne");
  seulementDansBloc(t, b, ".biblio-page button{min-height:40px}", f, "boutons ≥ 40 px");
  seulementDansBloc(t, b, '.biblio-page input:not([type=checkbox]):not([type=radio]):not([type=range]),.biblio-page select{min-height:40px}', f, "champs ≥ 40 px");
  seulementDansBloc(t, b, '.biblio-page [style*="font-size: 11px"]{font-size:12px!important}', f, "textes de 11 px portés à 12 px");
  ok(b.includes('.biblio-page [style*="font-size: 10px"]'), `${f} : textes de 10 px non repris`);
}

// ── 4. Biblio. matériaux. ──
{
  const f = "src/Renovation/PageBibliothequeMateriaux.jsx";
  const t = lire(f);
  const b = blocTelephone(t, f);
  ok(/className="page-padding bm-page" style=\{\{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "24px 28px"/.test(t),
    `${f} : la page porte son propre défilement (marges ordinateur conservées)`);
  ok(compter(t, /className="fenetre-mobile bm-fenetre-centree"/g) === 2, `${f} : les 2 fenêtres centrées montent du bas sur téléphone`);
  seulementDansBloc(t, b, ".bm-page .bm-fenetre-centree{top:auto!important;bottom:0!important;left:0!important;transform:none!important}", f, "fenêtres centrées ancrées en bas");
  ok(b.includes(".bm-page .bm-table-wrap{overflow-x:auto;"), `${f} : le tableau défile dans son cadre`);
  seulementDansBloc(t, b, ".bm-page button{min-height:40px}", f, "boutons ≥ 40 px");
  seulementDansBloc(t, b, '.bm-page input:not([type=checkbox]):not([type=radio]):not([type=range]),.bm-page select{min-height:40px}', f, "champs ≥ 40 px");
  seulementDansBloc(t, b, '.bm-page [style*="font-size: 11px"]{font-size:12px!important}', f, "textes de 11 px portés à 12 px");
}

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} contrôle(s) sur ${nb} :`);
  for (const e of erreurs) console.error("  - " + e);
  process.exit(1);
}
console.log(`OK — ${nb} contrôles : Chiffrage, Biblio. ouvrages et Biblio. matériaux adaptés au téléphone.`);
