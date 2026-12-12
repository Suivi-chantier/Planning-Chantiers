#!/usr/bin/env node
// Vérification du projet « appli mobile bureau », tâche 4b : onglets de la
// fiche chantier (Financier, Facturation, blocs, fiche sécurité) et de la page
// Opération (Facturation, Chemin de fer, Planifier, Client, Localisation et
// notes) utilisables au doigt sur téléphone.
//
//   node scripts/verif-mobile-fiche-onglets.mjs
//
// Contrôles statiques (lecture des fichiers source, aucune dépendance, aucun
// accès réseau) : le script échoue si une adaptation disparaît —
//   - règles « téléphone » communes (ongletsMobileStyles.js) : réservées au
//     téléphone (767 px, seuil de useIsMobile), petits textes portés à 12 px,
//     cibles de 40 px, tableaux en cartes, fenêtres montées du bas ;
//   - ces règles chargées par la fiche chantier et la page Opération ;
//   - fenêtres de ces pages marquées « fenetre-mobile » (contrat commun) ;
//   - tableau « Client et chargé d'affaires » en cartes, chaque cellule
//     libellée ;
//   - onglet Planifier : plus aucune colonne masquée sur téléphone, tableau
//     qui défile dans son cadre ;
//   - module de styles sans accès aux données.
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

// ── Règles communes ──
const fSt = "src/Renovation/ongletsMobileStyles.js";
const st = lire(fSt);
exige(fSt, st, /export const SEUIL_TELEPHONE_ONGLETS = 767;/, "le seuil téléphone doit rester 767 px (celui de useIsMobile).");
exige(fSt, st, /export const CSS_ONGLETS_MOBILE = `\s*@media \(max-width:\$\{SEUIL_TELEPHONE_ONGLETS\}px\) \{/, "les règles doivent rester entièrement dans le bloc téléphone (ordinateur inchangé).");
for (const portee of ['.pchan-detail [role="tabpanel"]', '.pops-detail [role="tabpanel"]', '".fo-fenetre"']) {
  exige(fSt, st, portee, `la portée ${portee} a disparu.`);
}
for (const t of ["9.5px", "10px", "10.5px", "11px", "11.5px"]) {
  exige(fSt, st, `"${t}"`, `la taille ${t} n'est plus portée à 12 px.`);
}
exige(fSt, st, /font-size: 12px !important;/, "les petits textes ne sont plus portés à 12 px.");
exige(fSt, st, /\$\{pour\("button"\)\},\s*\$\{pour\("select"\)\} \{\s*min-height: 40px;/, "les boutons et listes ne font plus 40 px de haut.");
exige(fSt, st, ".fo-table-cartes thead { display: none; }", "les tableaux ne passent plus en cartes.");
exige(fSt, st, "td[data-libelle]::before { content: attr(data-libelle);", "les cartes ne rappellent plus le libellé de chaque valeur.");
exige(fSt, st, ".fo-defile-x { overflow-x: auto !important;", "les tableaux gardés en colonnes ne défilent plus dans leur cadre.");
exige(fSt, st, ".fo-fenetre-bas { top: auto !important; bottom: 0 !important;", "les fenêtres de facturation ne montent plus du bas de l'écran.");
exige(fSt, st, "div:has(> select + button)", "la liste de choix du client ne passe plus au-dessus de ses boutons.");
if (/supabase|fetch\(|Date\.now|new Date/.test(st.replace(/\/\/.*$/gm, ""))) {
  erreurs.push(`${fSt} : le module de styles ne doit faire aucun accès aux données ni lire l'horloge.`);
}

// ── Pages qui chargent ces règles ──
for (const f of ["src/Renovation/PageChantiers.jsx", "src/Renovation/PageOperations.jsx"]) {
  const t = lire(f);
  exige(f, t, 'import { CSS_ONGLETS_MOBILE } from "./ongletsMobileStyles.js";', "n'importe plus les règles téléphone des onglets.");
  exige(f, t, "<style>{CSS_ONGLETS_MOBILE}</style>", "ne charge plus les règles téléphone des onglets.");
  exige(f, t, /role="tabpanel"/, "le contenu des onglets n'est plus marqué role=\"tabpanel\" (portée des règles).");
}

// ── Fenêtres (contrat commun « fenetre-mobile ») ──
const fenetres = [
  ["src/Renovation/PageChantiers.jsx", 5],          // envoi document, référence (2), lier phasage, lier CR
  ["src/Renovation/PageOperations.jsx", 1],         // détail d'un chiffre
  ["src/Renovation/FacturationChantier.jsx", 2],    // facture lue, encaissement
  ["src/Renovation/FicheSecuriteStatut.jsx", 1],    // démarrage bloqué
  ["src/Renovation/FicheSecuriteOperation.jsx", 1], // fiche sécurité de l'opération
];
for (const [f, n] of fenetres) {
  const t = lire(f);
  const boites = compte(t, /className="fenetre-mobile fo-fenetre/g);
  const fonds = compte(t, /className="fenetre-mobile-fond"/g);
  if (boites < n || fonds < n) erreurs.push(`${f} : ${n} fenêtre(s) attendue(s) avec « fenetre-mobile » et « fenetre-mobile-fond » (trouvé ${boites} / ${fonds}).`);
}
const fFc = "src/Renovation/FacturationChantier.jsx";
if (compte(lire(fFc), /fo-fenetre-bas/g) < 2) erreurs.push(`${fFc} : les deux fenêtres de facturation doivent monter du bas sur téléphone.`);
const fFs = "src/Renovation/FicheSecuriteChantier.jsx";
const fs = lire(fFs);
exige(fFs, fs, /<div className="fo-fenetre" role="dialog"/, "la fiche sécurité plein écran n'est plus couverte par les règles téléphone.");
exige(fFs, fs, /className="fo-defile-y" style=\{\{ overflowY: "auto", flex: 1, minHeight: 0 \}\}/, "la fiche sécurité ne défile plus correctement.");

// ── Client et chargé d'affaires : tableau en cartes ──
const fOc = "src/Renovation/OperationCommercial.jsx";
const oc = lire(fOc);
exige(fOc, oc, '<table className="fo-table-cartes"', "le tableau des chantiers ne passe plus en cartes sur téléphone.");
for (const lib of ["Chantier", "Statut", "Client", "Chargé d'affaires"]) {
  exige(fOc, oc, `data-libelle="${lib}"`, `la cellule « ${lib} » n'est plus libellée dans la carte.`);
}

// ── Planifier : rien de masqué, défilement dans le cadre ──
const fPl = "src/Renovation/PlanificationOperation.jsx";
const pl = lire(fPl);
if (/\.pop-plan-masque\s*\{\s*display:\s*none/.test(pl)) erreurs.push(`${fPl} : des colonnes sont de nouveau masquées sur téléphone (information perdue).`);
exige(fPl, pl, /className="pop-plan-cadre fo-defile-x"/, "le tableau par logement ne défile plus dans son cadre.");
const fAp = "src/Renovation/ApercuSimulationOperation.jsx";
const ap = lire(fAp);
if (compte(ap, /className="fo-col-collante"/g) < 2) erreurs.push(`${fAp} : la colonne des tâches doit rester resserrée sur téléphone.`);
exige(fAp, ap, /className="fo-taille-fixe"/, "les repères de jours de la frise doivent garder leur taille (sinon ils se chevauchent).");

// ── Fiche chantier : heures par ouvrage ──
const fCh = "src/Renovation/PageChantiers.jsx";
const ch = lire(fCh);
exige(fCh, ch, /className="fo-ligne-ouvrage"[\s\S]{0,400}className="fo-nom-ouvrage"/, "le nom de l'ouvrage ne passe plus au-dessus des heures sur téléphone.");

if (erreurs.length) {
  console.error(`ÉCHEC — onglets de la fiche chantier et de l'opération sur téléphone : ${erreurs.length} problème(s)`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — onglets de la fiche chantier et de l'opération sur téléphone : textes ≥ 12 px, cibles 40 px, tableaux en cartes ou défilants, fenêtres adaptées.");
