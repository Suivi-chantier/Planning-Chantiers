#!/usr/bin/env node
// Projet « appli mobile bureau » — tâche 13a : pages de bureau Journal des MAJ,
// Justificatifs entreprise, Inventaire des équipes, Suggestions de matériaux,
// Guide ouvrages.
//
//   node scripts/verif-mobile-bureau-a.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone de ces pages disparaît, ou si l'un des deux défauts
// corrigés aussi sur ordinateur revient (Suggestions de matériaux sans
// défilement propre, Guide ouvrages à la hauteur de l'écran entier).
// Node pur, aucune dépendance, aucun accès réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// Bloc CSS « téléphone » propre à une page : constante CSS_MOBILE, même seuil
// que useIsMobile (767 px), posée dans un <style> sous la racine de la page.
function blocMobile(src, nom) {
  const m = src.match(/const CSS_MOBILE = `@media \(max-width: 767px\)\{([\s\S]*?)\}`;/);
  exiger(!!m, `${nom} : bloc CSS_MOBILE (@media max-width 767px) introuvable`);
  exiger(/<style>\{CSS_MOBILE\}<\/style>/.test(src), `${nom} : le bloc CSS_MOBILE doit être posé dans la page`);
  return m ? m[1] : "";
}
const cibles40 = (css, classe, nom) =>
  exiger(new RegExp(`\\.${classe} button\\{min-height:40px`).test(css), `${nom} : boutons ≥ 40 px sur téléphone`);
const textes12 = (css, classe, nom) =>
  exiger(new RegExp(`\\.${classe} \\[style\\*="font-size: 11px"\\][^{]*\\{font-size:12px!important\\}`).test(css),
    `${nom} : textes de 11 px portés à 12 px sur téléphone`);

// ─── Journal des MAJ ────────────────────────────────────────────────────────
{
  const nom = "PageJournalMaj.jsx";
  const src = lire("src/Renovation/PageJournalMaj.jsx");
  const css = blocMobile(src, nom);
  exiger(/className="journal-maj-page" style=\{\{ flex: 1, overflowY: "auto"/.test(src), `${nom} : la page doit porter son défilement`);
  exiger(/className="journal-maj-contenu"/.test(src) && /\.journal-maj-contenu\{padding:16px 12px 48px!important\}/.test(css), `${nom} : marges réduites sur téléphone`);
  exiger(/className="journal-maj-filtres"/.test(src) && /\.journal-maj-filtres\{position:static!important\}/.test(css), `${nom} : barre de filtres non collée en haut sur téléphone`);
  cibles40(css, "journal-maj-page", nom);
  textes12(css, "journal-maj-page", nom);
}

// ─── Justificatifs entreprise ───────────────────────────────────────────────
{
  const nom = "PageJustificatifsEntreprise.jsx";
  const src = lire("src/Renovation/PageJustificatifsEntreprise.jsx");
  const css = blocMobile(src, nom);
  exiger(/<div className="justif-ent-page" style=\{page\}>/.test(src), `${nom} : classe de page absente`);
  exiger(/const page = \{ flex: 1, minHeight: 0, overflowY: "auto"/.test(src), `${nom} : la page doit porter son défilement`);
  exiger(/\.justif-ent-page button\{min-height:40px!important\}/.test(css), `${nom} : boutons ≥ 40 px sur téléphone (dont « Retirer »)`);
  exiger((src.match(/className="justif-ent-filtre"/g) || []).length === 2 && /\.justif-ent-filtre\{flex:1 1 100%;min-width:0!important\}/.test(css),
    `${nom} : filtres Personne / Type en pleine largeur sur téléphone`);
  textes12(css, "justif-ent-page", nom);
  exiger(/font-size: 11\.5px"\]\{font-size:12px!important\}/.test(css), `${nom} : textes de 11,5 px portés à 12 px`);
  exiger(/<div style=\{\{ overflowX: "auto" \}\}>\s*<table/.test(src), `${nom} : le tableau doit défiler dans son propre cadre`);
}

// ─── Inventaire des équipes ─────────────────────────────────────────────────
{
  const nom = "PageInventaireEquipes.jsx";
  const src = lire("src/Renovation/PageInventaireEquipes.jsx");
  const css = blocMobile(src, nom);
  exiger(/className="inv-equipes-page" style=\{\{ flex: 1, overflowY: "auto"/.test(src), `${nom} : la page doit porter son défilement`);
  exiger(/className="inv-equipes-contenu"/.test(src) && /\.inv-equipes-contenu\{padding:16px 12px 48px!important\}/.test(css), `${nom} : marges réduites sur téléphone`);
  cibles40(css, "inv-equipes-page", nom);
  textes12(css, "inv-equipes-page", nom);
  exiger((src.match(/className="fenetre-mobile-fond"/g) || []).length === 2, `${nom} : les 2 fenêtres (outil, import) doivent porter fenetre-mobile-fond`);
  exiger((src.match(/className="fenetre-mobile"/g) || []).length === 2, `${nom} : les 2 fenêtres (outil, import) doivent porter fenetre-mobile`);
  exiger(/useIsMobile/.test(src), `${nom} : vue téléphone (liste puis détail) conservée`);
}

// ─── Suggestions de matériaux ───────────────────────────────────────────────
{
  const nom = "PageSuggestionsMateriaux.jsx";
  const src = lire("src/Renovation/PageSuggestionsMateriaux.jsx");
  const css = blocMobile(src, nom);
  // Défaut corrigé aussi sur ordinateur : la page autonome porte son défilement.
  exiger(/const autonome = !chantierId;/.test(src), `${nom} : distinction page autonome / intégrée à la fiche chantier`);
  exiger(/className="sugg-mat-page"[^>]*style=\{\{[\s\S]{0,120}\.\.\.\(autonome \? \{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch" \} : null\)/.test(src),
    `${nom} : la page autonome doit porter son propre défilement (ordinateur et téléphone)`);
  cibles40(css, "sugg-mat-page", nom);
  textes12(css, "sugg-mat-page", nom);
  exiger((src.match(/className="fenetre-mobile-fond"/g) || []).length === 2, `${nom} : les 2 fenêtres (traiter, refuser) doivent porter fenetre-mobile-fond`);
  exiger((src.match(/className="fenetre-mobile sugg-mat-fenetre"/g) || []).length === 2, `${nom} : les 2 fenêtres (traiter, refuser) doivent porter fenetre-mobile`);
  exiger(/\.sugg-mat-fenetre\{top:auto!important;bottom:0!important;left:0!important;right:0!important;transform:none!important/.test(css),
    `${nom} : fenêtres ancrées en bas de l'écran sur téléphone`);
  exiger(/aria-label="Fermer"/.test(src), `${nom} : bouton de fermeture repérable (cible ≥ 40 px du socle)`);
}

// ─── Guide ouvrages ─────────────────────────────────────────────────────────
{
  const nom = "PageGuideOuvrages.jsx";
  const src = lire("src/Renovation/PageGuideOuvrages.jsx");
  const code = src.replace(/\/\/.*$/gm, "");
  exiger(!/100vh/.test(code), `${nom} : la hauteur ne doit plus être celle de l'écran entier (100vh), le bas du guide serait coupé`);
  exiger(/className="guide-ouvrages-page" style=\{\{[\s\S]{0,80}flex: 1,\s*minWidth: 0,\s*minHeight: 0,\s*alignSelf: "stretch"/.test(src),
    `${nom} : le cadre doit prendre la hauteur visible de l'onglet`);
}

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} contrôle(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — pages de bureau (Journal des MAJ, Justificatifs, Inventaire, Suggestions de matériaux, Guide ouvrages) adaptées au téléphone.");
