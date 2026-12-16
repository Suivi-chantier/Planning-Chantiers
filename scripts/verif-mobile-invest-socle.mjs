#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâche 2a : la coque.
//
//   node scripts/verif-mobile-invest-socle.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone communes à toutes les pages Invest disparaît, ou si
// l'une d'elles déborde sur l'affichage ordinateur.
// Node pur, aucune dépendance, aucun accès réseau, aucune donnée.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── Seuil téléphone : une seule définition ─────────────────────────────────
const hooks = lire("src/hooks.js");
exiger(/const requete = "\(max-width: 767px\)";/.test(hooks), "hooks.js : useIsMobile doit rester au seuil 767 px");

// ─── _shared.jsx : feuille de style téléphone d'Invest ──────────────────────
const shared = lire("src/Invest/_shared.jsx");
const debut = shared.indexOf("@media(max-width:767px){");
const fin = shared.indexOf("@media print{", debut);
exiger(debut > 0 && fin > debut, "_shared.jsx : bloc @media(max-width:767px) introuvable (seuil aligné sur useIsMobile)");
const mobile = shared.slice(debut, fin);
const horsMobile = shared.slice(0, debut) + shared.slice(fin);

// Boutons et champs de la base commune ≥ 40 px.
exiger(/\.inv-btn,\.inv-btn-sm,\.inv-tab-btn,\.inv-scen-btn,\.inv-add-lot\{min-height:40px\}/.test(mobile),
  "_shared.jsx : boutons de la base commune (inv-btn, inv-btn-sm, onglets…) ≥ 40 px sur téléphone");
exiger(/\.inv-rm\{min-width:40px;min-height:40px\}/.test(mobile), "_shared.jsx : bouton de retrait de ligne ≥ 40 px sur téléphone");
exiger(/\.inv-inp,\.inv-sel\{min-height:40px\}/.test(mobile), "_shared.jsx : champs de la base commune ≥ 40 px sur téléphone");
// Champs de saisie à 16 px (pas de zoom automatique de l'iPhone).
exiger(/\.inv input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)[^{]*,\s*\.inv select,\.inv textarea\{font-size:16px!important;max-width:100%\}/.test(mobile),
  "_shared.jsx : champs de saisie d'Invest à 16 px sur téléphone, sans élargir leur colonne");
exiger(/\.inv :has\(> input\[type="date"\]\)[^{]*\{min-width:0\}/.test(mobile),
  "_shared.jsx : la case d'un champ date doit pouvoir rétrécir (sinon le champ voisin sort de la fenêtre)");
// Barre du haut : icônes ≥ 40 px.
exiger(/\.inv-sidebar-actions > button\{min-width:40px; min-height:40px\}/.test(mobile), "_shared.jsx : icônes de la barre du haut ≥ 40 px");
exiger(/\.inv-sidebar-actions > div > button\{width:40px!important; height:40px!important\}/.test(mobile), "_shared.jsx : cloche de la barre du haut à 40 px");
// Fin de page : la barre du bas ne cache pas le dernier élément.
{
  const m = mobile.match(/\.inv-content\{padding-bottom:calc\((\d+)px \+ env\(safe-area-inset-bottom\)\)!important\}/);
  exiger(m && Number(m[1]) >= 66, "_shared.jsx : la page doit réserver la hauteur de la barre du bas (≥ 66 px) + la zone basse de l'iPhone");
}
// Tuiles d'en-tête compactes.
exiger(/\.inv-tuile\{padding:10px 12px!important/.test(mobile), "_shared.jsx : tuiles d'en-tête compactes sur téléphone");
exiger(/\.inv-tuile-icone\{width:30px!important;height:30px!important/.test(mobile), "_shared.jsx : icône de tuile réduite sur téléphone");
exiger(/\.inv-tuile:has\(\.inv-tuile-explication\) \.inv-tuile-icone\{display:none!important\}/.test(mobile),
  "_shared.jsx : une tuile qui porte une explication donne toute sa largeur au texte");
// Rien de tout cela hors du bloc téléphone : l'affichage ordinateur ne bouge pas.
for (const motif of ["min-height:40px", "font-size:16px!important", ".inv-tuile", ".inv-sidebar-actions >"]) {
  exiger(!horsMobile.includes(motif), `_shared.jsx : « ${motif} » ne doit apparaître que dans le bloc téléphone (l'ordinateur ne change pas)`);
}

// ─── Tuile partagée : classes posées, valeurs ordinateur intactes ───────────
const tuile = lire("src/Invest/styleRenovation.jsx");
for (const c of ["inv-tuile", "inv-tuile-icone", "inv-tuile-libelle", "inv-tuile-valeur", "inv-tuile-indisponible", "inv-tuile-explication"]) {
  exiger(tuile.includes(`className="${c}"`), `styleRenovation.jsx : classe ${c} absente de TuileChiffre`);
}
exiger(/className="inv-tuile-icone" style=\{\{\s*width: 46, height: 46/.test(tuile), "styleRenovation.jsx : l'icône de tuile reste à 46 px sur ordinateur");
exiger(/padding: "16px 18px", display: "flex", alignItems: "center", gap: 14/.test(tuile), "styleRenovation.jsx : marges de la tuile inchangées sur ordinateur");

// ─── PageInvest.jsx : barre du haut, barre du bas, bouton Profero AI ────────
const page = lire("src/Invest/PageInvest.jsx");
exiger(/const tailleBtn = etroit \? 40 : 32;/.test(page) && /width:tailleBtn, height:tailleBtn/.test(page),
  "PageInvest.jsx : icônes de la barre du haut à 40 px sur téléphone, 32 px sur ordinateur");
exiger(/const etroit = useIsMobile\(\);/.test(page) && /const estMobile = useIsMobile\(\);/.test(page), "PageInvest.jsx : le téléphone est reconnu par useIsMobile (src/hooks.js)");
exiger(/aria-label="Se déconnecter"\s+style=\{\{ \.\.\.sidebarBtnStyle\("#e15a5a"\), \.\.\.\(etroit \? \{ marginLeft:8 \} : null\) \}\}/.test(page),
  "PageInvest.jsx : la déconnexion est écartée des autres icônes sur téléphone");
// Profero AI : icône de la barre du haut toujours là, bouton rond réservé à l'ordinateur.
exiger(/\{onOuvrirAI && \(\s*<button onClick=\{onOuvrirAI\}[\s\S]{0,260}aria-label="Ouvrir Profero AI"/.test(page), "PageInvest.jsx : icône Profero AI dans la barre du haut");
exiger(/onOuvrirAI=\{\(\) => setAiOuvert\(true\)\}/.test(page), "PageInvest.jsx : l'icône de la barre du haut ouvre Profero AI");
{
  const rendus = page.match(/<BoutonAIFlottant\b[^>]*>/g) || [];
  exiger(rendus.length === 1, "PageInvest.jsx : le bouton rond Profero AI doit être affiché à un seul endroit");
  exiger(/\{!estMobile && !aiOuvert && <BoutonAIFlottant\b/.test(page),
    "PageInvest.jsx : le bouton rond Profero AI ne doit pas être affiché sur téléphone (il recouvrait les fenêtres et leurs boutons d'enregistrement)");
}
// Barre du bas : libellés lisibles, jamais coupés.
const barre = page.slice(page.indexOf("function BarreBasInvest("), page.indexOf("function SidebarInvest("));
exiger(barre.length > 0, "PageInvest.jsx : BarreBasInvest introuvable");
{
  const m = barre.match(/className="inv-bottom-nav-libelle" style=\{\{\s*fontSize:(\d+(?:\.\d+)?)/);
  exiger(m && Number(m[1]) >= 11, "PageInvest.jsx : libellés de la barre du bas ≥ 11 px");
  const style = barre.slice(barre.indexOf('className="inv-bottom-nav-libelle"'), barre.indexOf("{libelle}</span>"));
  exiger(!/textOverflow|whiteSpace:"nowrap"|overflow:"hidden"/.test(style), "PageInvest.jsx : un libellé de la barre du bas ne doit plus être coupé");
  exiger(/whiteSpace:"normal"/.test(style) && /overflowWrap:"anywhere"/.test(style), "PageInvest.jsx : un libellé long passe sur deux lignes");
  exiger(!/fontSize:9\b/.test(barre), "PageInvest.jsx : plus de texte à 9 px dans la barre du bas");
}
// L'ordre des entrées est l'objet de la tâche 2d : on vérifie seulement que
// la barre reste alimentée par la liste déjà filtrée par les droits.
exiger(/const INVEST_PRIORITE_MOBILE = \[[^\]]+\];/.test(page) && /const INVEST_MOBILE_MAX = 4;/.test(page), "PageInvest.jsx : barre du bas = 4 entrées prioritaires + « Plus »");
exiger(/<BarreBasInvest nav=\{navItems\}/.test(page), "PageInvest.jsx : la barre du bas reçoit la liste déjà filtrée par les droits");

// ─── Bouton rond : inchangé sur ordinateur ──────────────────────────────────
const rond = lire("src/Invest/AI/BoutonAIFlottant.jsx");
exiger(/zIndex:11000/.test(rond) && /const TAILLE = 52;/.test(rond), "BoutonAIFlottant.jsx : bouton rond inchangé sur ordinateur");

// ─── Journal des MAJ (cherchée par son titre, jamais par sa position) ───────
const journal = lire("src/Renovation/journalMaj.js");
exiger(journal.includes('titre: "Profero Invest sur téléphone : boutons et champs adaptés au doigt, menu du bas lisible, Profero AI ne cache plus les boutons d\'enregistrement"'),
  "journalMaj.js : entrée « Profero Invest sur téléphone : boutons et champs adaptés au doigt… » absente");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-socle — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK verif-mobile-invest-socle — coque téléphone de Profero Invest en place.");
