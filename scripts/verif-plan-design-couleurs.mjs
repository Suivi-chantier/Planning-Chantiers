#!/usr/bin/env node
// Vérifie les boutons et les couleurs de Profero Plan (projet design-profero-plan, tâche 2).
//
//   node scripts/verif-plan-design-couleurs.mjs
//
// Affichage seulement, aucun calcul changé :
//   1. aucune couleur codée en dur (#hex, rgb(), rgba(), hsl()) dans src/Division/ecrans/**/*.jsx ; dans les
//      modules .js / .mjs du dossier, les couleurs ne vivent que dans couleursPlan.mjs (un seul endroit) ;
//   2. contraste ≥ 4,5:1, en clair ET en sombre (THEMES de src/constants.js) : texte de chaque pastille d'état sur
//      sa pastille, sur les cartes et sur le fond de page ; texte du bouton principal sur son fond ; gris
//      d'accent (onglet actif, liens) sur les cartes et le fond ; le bouton principal se détache du fond (≥ 3:1) ;
//   3. boutons : un style « principal » plein et un style « secondaire » ; un bouton désactivé n'a ni fond ni
//      contour plein ; les actions attendues (Importer le relevé, Valider la géométrie, Lancer la recherche,
//      Retenir ce scénario, Enregistrer…) utilisent le bouton principal ; « Masquer » n'est plus bleu vif ;
//   4. onglets : l'onglet actif est souligné (Plan, Relevé technique, Découpes) ;
//   5. couleurs de dessin du plan : mêmes valeurs qu'avant la tâche 2 (sens inchangé), regroupées dans
//      couleursPlan.mjs et utilisées par affichagePlan, decoupes, modeB et usagesEcran.
//
// Node pur, aucune dépendance, aucun réseau, aucune base. Données fictives.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOSSIER = "src/Division/ecrans";
const C = await charger(`${DOSSIER}/couleursPlan.mjs`);

// ── 1. Aucune couleur codée en dur ───────────────────────────────────────────
// Exceptions documentées : aucune pour les écrans .jsx. Les couleurs de dessin du plan (lots, types d'éléments,
// sélection, grille) restent propres au plan mais vivent dans couleursPlan.mjs (DESSIN), comme les couleurs
// d'état et l'accent gris.
const MODULE_COULEURS = `${DOSSIER}/couleursPlan.mjs`;
const EXCEPTIONS = Object.freeze([MODULE_COULEURS]);
const fichiers = (dir) => readdirSync(join(racine, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(join(racine, rel)).isDirectory() ? fichiers(rel) : /\.(jsx|js|mjs)$/.test(f) ? [rel] : [];
});
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;,{}()])\/\/[^\n]*/g, "$1");
const COULEUR_DURE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b|\b(?:rgba?|hsla?)\s*\(/gi;
const ECRANS = fichiers(DOSSIER);
const JSX = ECRANS.filter((f) => f.endsWith(".jsx"));
ok(JSX.length >= 50, `${JSX.length} écrans .jsx lus dans ${DOSSIER}`);
const fautifs = [];
for (const f of ECRANS) {
  if (EXCEPTIONS.includes(f)) continue;
  const trouves = sansCommentaires(lire(f)).match(COULEUR_DURE);
  if (trouves) fautifs.push(`${f.slice(DOSSIER.length + 1)} (${[...new Set(trouves)].join(", ")})`);
}
ok(fautifs.length === 0, `aucune couleur codée en dur dans ${DOSSIER} hors couleursPlan.mjs (${ECRANS.length} fichiers)${fautifs.length ? ` : ${fautifs.join(" ; ")}` : ""}`);
const STYLES = lire(`${DOSSIER}/stylesPlanV2.js`);
ok(!/ROUGE\s*=/.test(STYLES) && /from "\.\/couleursPlan\.js"/.test(STYLES), "stylesPlanV2 : plus de rouge codé en dur, couleurs lues dans couleursPlan");
ok(lire(`${DOSSIER}/couleursPlan.js`).trim() === 'export * from "./couleursPlan.mjs";', "couleursPlan.js : façade du module pur");
ok(!/supabase|Date\.now|new Date/.test(lire(MODULE_COULEURS)), "couleursPlan.mjs : module pur (aucun accès Supabase, aucune horloge)");

// ── 2. Contraste en clair et en sombre ───────────────────────────────────────
const CONST = lire("src/constants.js");
const bloc = (nom) => {
  const m = new RegExp(`\\b${nom}:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`).exec(CONST.slice(CONST.indexOf("export const THEMES")));
  assert.ok(m, `THEMES.${nom} introuvable`);
  return Object.fromEntries([...m[1].matchAll(/(\w+):"([^"]+)"/g)].map((x) => [x[1], x[2]]));
};
const THEMES = { clair: bloc("light"), sombre: bloc("dark") };
ok(THEMES.clair.bg === "#f7f7f7" && THEMES.sombre.bg === "#1e2128" && THEMES.clair.surface && THEMES.sombre.surface, "THEMES lus dans src/constants.js (fond et cartes)");
ok(C.themePlan(THEMES.clair) === "clair" && C.themePlan(THEMES.sombre) === "sombre", "thème déduit du fond de page : clair / sombre");

const rgba = (s) => {
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [...[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)), 1];
  m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return [...[...m[1]].map((c) => parseInt(c + c, 16)), 1];
  m = /^rgba?\(([^)]*)\)$/i.exec(s);
  assert.ok(m, `couleur illisible : ${s}`);
  const p = m[1].split(",").map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
};
const surFond = (c, fond) => { const a = c[3]; return [0, 1, 2].map((i) => c[i] * a + fond[i] * (1 - a)).concat(1); };
const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const f2 = (x) => x.toFixed(2).replace(".", ",");

for (const theme of ["clair", "sombre"]) {
  const T = THEMES[theme];
  const fonds = { page: rgba(T.bg), carte: rgba(T.surface) };
  const e = C.couleursEtat(T);
  ok(C.TONS.every((t) => e[t] && e[t].texte && e[t].fond && e[t].bord), `${theme} : les 5 tons d'état ont texte, fond et bord`);
  for (const ton of C.TONS) {
    const texte = rgba(e[ton].texte);
    const mesures = [];
    for (const [nomFond, fond] of Object.entries(fonds)) {
      mesures.push([`pastille sur ${nomFond}`, contraste(texte, surFond(rgba(e[ton].fond), fond))]);
      mesures.push([`texte sur ${nomFond}`, contraste(texte, fond)]);
    }
    const min = Math.min(...mesures.map((m) => m[1]));
    ok(min >= 4.5, `${theme} : « ${ton} » lisible, contraste ≥ 4,5:1 (minimum ${f2(min)}:1 — ${mesures.map(([k, v]) => `${k} ${f2(v)}`).join(", ")})`);
  }
  const a = C.accentPlan(T);
  const cp = contraste(rgba(a.principalTexte), rgba(a.principalFond));
  ok(cp >= 4.5, `${theme} : texte du bouton principal sur son fond plein, contraste ${f2(cp)}:1 ≥ 4,5:1`);
  const forme = Math.min(contraste(rgba(a.principalFond), fonds.carte), contraste(rgba(a.principalFond), fonds.page));
  ok(forme >= 3, `${theme} : le bouton principal se détache du fond (contraste ${f2(forme)}:1 ≥ 3:1, jamais l'aspect « désactivé »)`);
  const acc = Math.min(contraste(rgba(a.texte), fonds.carte), contraste(rgba(a.texte), fonds.page), contraste(rgba(a.texte), surFond(rgba(a.fond10), fonds.carte)));
  ok(acc >= 4.5, `${theme} : gris d'accent (onglet actif, liens) lisible, contraste ${f2(acc)}:1 ≥ 4,5:1`);
  const vars = C.variablesCss(T);
  ok(C.TONS.every((t) => vars[`--pp-${t}-texte`] === e[t].texte) && vars["--pp-accent-texte"] === a.texte,
    `${theme} : variables CSS de la page = couleurs du thème (pastilles et liens sans T suivent le thème)`);
}
ok(C.ETATS.sombre.reserve.texte !== "#92400e", "sombre : l'ambre « réserve » n'est plus le brun #92400e illisible");
const plan = /plan:\s*\{([\s\S]*?)\n\s*\},/.exec(CONST.slice(CONST.indexOf("export const BRANCH_ACCENTS")))[1];
const val = (k) => new RegExp(`${k}:\\s*"([^"]+)"`).exec(plan)[1];
ok(val("accent") === "#5F6670" && C.ACCENT_PLAN.clair.principalFond === val("accentDark") && C.ACCENT_PLAN.sombre.principalFond === val("accentLight")
  && C.ACCENT_PLAN.clair.principalTexte === val("onAccent"),
  "bouton principal = gris de Profero Plan (BRANCH_ACCENTS.plan) : #4B5563 texte blanc en clair, #C4C9D0 en sombre");

// ── 3. Boutons ───────────────────────────────────────────────────────────────
ok(/boutonPrincipal: \(actif = true\) => \(actif\s*\? \{ \.\.\.baseBouton, border: `1px solid \$\{a\.principalFond\}`, background: a\.principalFond, color: a\.principalTexte/.test(STYLES),
  "style « principal » : fond plein gris, texte blanc (clair) / foncé (sombre)");
ok(/bouton: \(actif = true\) => \(actif\s*\? \{ \.\.\.baseBouton, border: `1px solid \$\{a\.bord\}`, background: "transparent", color: T\.text/.test(STYLES),
  "style « secondaire » : contour gris, texte normal (plus de texte gris sur fond gris)");
ok(/const desactive = \{ \.\.\.baseBouton, border: `1px dashed \$\{T\.border\}`, background: "transparent", color: T\.textMuted, cursor: "not-allowed" \}/.test(STYLES)
  && (STYLES.match(/: desactive\)/g) || []).length >= 2,
  "bouton désactivé : contour en tirets, texte grisé, curseur interdit — distinct du principal et du secondaire");
const PRINCIPAUX = [
  ["plan/BlocImport.jsx", /s\.boutonPrincipal\(!occupe\)\}>\s*<Icon as=\{Upload\}/, "Importer le relevé iMapper"],
  ["plan/BlocImport.jsx", /style=\{s\.boutonPrincipal\(\)\} data-plan-v2-lancer=""/, "Lancer l'import"],
  ["plan/ValidationGeometrie.jsx", /s\.boutonPrincipal\([^)]*\), marginTop: 8 \}\} data-plan-v2-valider-geometrie/, "Valider la géométrie"],
  ["decoupes/ParametresGeneration.jsx", /s\.boutonPrincipal\(!!typos\.length && peutLancer && !enCours\)/, "Lancer la recherche"],
  ["decoupes/ParametresGeneration.jsx", /s\.boutonPrincipal\(!!typos\.length && modeB\.peutLancer && !modeB\.enCours\)/, "Lancer le redécoupage"],
  ["decoupes/CarteScenario.jsx", /s\.boutonPrincipal\(\)\} data-plan-v2-retenir/, "Retenir ce scénario"],
  ["PagePlanV2.jsx", /s\.boutonPrincipal\(!envoi\.enCours\)\}>\{envoi\.enCours \? "Création…" : "Créer l'étude"\}/, "Créer l'étude"],
  ["PagePlanV2.jsx", /onClick=\{nouvelleEtude\} style=\{s\.boutonPrincipal\(\)\}/, "Nouvelle étude"],
  ["BlocBatiments.jsx", /style=\{donnees\.batiments\.length === 0 \? s\.boutonPrincipal\(\) : s\.bouton\(\)\} data-plan-v2-ajouter-batiment=""><Icon as=\{Plus\} size=\{14\}\/> Ajouter un bâtiment/, "Ajouter un bâtiment (étude sans bâtiment)"],
  ["plan/FicheNiveau.jsx", /s\.boutonPrincipal\(!envoi\.enCours\)\} data-plan-v2-niveau-enregistrer/, "Enregistrer (niveau)"],
  // Tâche 10a : sur téléphone, le bouton s'étire sur la largeur de la barre collée en bas (…(etroit ? … : null)).
  ["releve/FicheRubriques.jsx", /s\.boutonPrincipal\(modifie && !envoi && !desactive\)(, \.\.\.\(etroit \? \{[^}]*\} : null\) \})?\}>\s*\{envoi \? "Enregistrement…" : `Enregistrer la rubrique/, "Enregistrer la rubrique"],
  ["usages/SaisieUsages.jsx", /s\.boutonPrincipal\(!enregistree && !occupe && !lectureSeule\)/, "Enregistrer cette variante (usages)"],
  ["usages/PropositionsUsages.jsx", /s\.boutonPrincipal\(!!typos\.length && !enCours && !occupe && !lectureSeule\)/, "Générer les affectations"],
  ["modeB/EditeurVariante.jsx", /s\.boutonPrincipal\([^)]*\)\)\} data-plan-v2-enregistrer-variante/, "Enregistrer (variante)"],
  ["contraintes/ValidationTechnique.jsx", /s\.boutonPrincipal\(!lectureSeule && !enCours\)/, "Valider techniquement le niveau"],
];
for (const [f, re, libelle] of PRINCIPAUX) ok(re.test(lire(`${DOSSIER}/${f}`)), `bouton principal : « ${libelle} » (${f})`);
const CARTE = lire(`${DOSSIER}/decoupes/CarteScenario.jsx`);
// Tâche 7 : bouton secondaire (le seul bouton principal de la carte est « Retenir ce scénario »).
ok(/style=\{s\.bouton\(\)\} aria-pressed=\{affiche\} data-plan-v2-afficher/.test(CARTE) && !/2563eb/i.test(CARTE),
  "« Afficher sur le plan / Masquer du plan » : bouton secondaire gris (plus de bleu vif hors charte)");
const annulerFaux = JSX.filter((f) => /s\.bouton\(false\)/.test(lire(f)));
ok(annulerFaux.length === 0, `aucun bouton actif (ex. « Annuler ») dessiné avec le style désactivé${annulerFaux.length ? ` : ${annulerFaux.join(", ")}` : ""}`);
const malDesactives = JSX.filter((f) => /disabled=\{[^}]+\}[^>]*style=\{s\.bouton(?:Principal)?\(true\)\}/.test(lire(f)));
ok(malDesactives.length === 0, `aucun bouton désactivable dessiné toujours actif${malDesactives.length ? ` : ${malDesactives.join(", ")}` : ""}`);

// ── 4. Onglets ───────────────────────────────────────────────────────────────
ok(/onglet: \(actif = false\) => \(\{[^}]*borderBottom: `2px solid \$\{actif \? a\.texte : "transparent"\}`/.test(STYLES)
  && /background: actif \? a\.fond10 : "transparent", color: actif \? T\.text : T\.textSub, fontWeight: actif \? 800 : 600/.test(STYLES),
  "onglet actif : souligné et surligné en gris, texte en gras (comme dans Rénovation)");
for (const [f, re] of [["plan/PanneauPlan.jsx", /style=\{s\.onglet\(vue === k\)\}/], ["releve/PanneauReleve.jsx", /style=\{s\.onglet\(onglet === k\)\}/],
  ["decoupes/PanneauDecoupes.jsx", /\.\.\.s\.onglet\(onglet === cle\)/]]) {
  ok(re.test(lire(`${DOSSIER}/${f}`)), `onglets de ${f} : style « onglet » partagé`);
}

// ── 5. Couleurs de dessin du plan : mêmes valeurs, un seul endroit ──────────
const D = C.DESSIN;
ok(JSON.stringify(D.lots) === JSON.stringify(["#2563eb", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#65a30d", "#db2777"]),
  "lots des scénarios : mêmes 8 couleurs qu'avant");
ok(JSON.stringify(D.element) === JSON.stringify({ WALL: "#1f2937", DOOR: "#c2410c", WINDOW: "#0369a1", OPENING: "#ea580c", ROOM: "#1d4ed8", ENVELOPE: "#0f766e", AUTRE: "#6b7280" }),
  "types d'éléments du plan (mur, porte, fenêtre, ouverture, pièce, enveloppe) : mêmes couleurs qu'avant");
ok(D.selection === "#d6246e" && D.cloison === "#b91c1c" && D.usageChoisi === "#dc2626" && D.fond === "#ffffff"
  && JSON.stringify(D.confirmation) === JSON.stringify({ CONFIRMED: "#15803d", OBSERVED: "#b45309", PROPOSED: "#64748b" }),
  "sélection, cloisons, pièce choisie, fond du plan, confirmation des équipements : mêmes couleurs qu'avant");
const DEC = await charger(`${DOSSIER}/decoupes/decoupes.mjs`);
const MB = await charger(`${DOSSIER}/modeB/modeB.mjs`);
const AFF = await charger(`${DOSSIER}/plan/affichagePlan.mjs`);
ok(DEC.PALETTE === D.lots && MB.ROUGE_CLOISON === D.cloison, "decoupes.mjs et modeB.mjs lisent les couleurs de dessin de couleursPlan.mjs");
ok(AFF.styleObjet({ element_type: "DOOR", kind: "LINE" }).trait === "#c2410c"
  && AFF.styleObjet({ element_type: "WALL", kind: "POLYGON", classification: "IDENTIFIED" }).remplissage === "rgba(31,41,55,0.35)"
  && AFF.styleObjet({ element_type: "ROOM", kind: "POLYGON" }, true).trait === "#d6246e"
  && AFF.styleObjet({ kind: "POLYGON", properties: { role: "ENVELOPE" } }).trait === "#0f766e",
  "affichagePlan : mêmes couleurs de trait et de remplissage qu'avant (porte, mur identifié, sélection, enveloppe)");
for (const f of ["plan/affichagePlan.mjs", "decoupes/decoupes.mjs", "modeB/modeB.mjs", "usages/usagesEcran.mjs"]) {
  ok(/import \{ DESSIN \} from "\.\.\/couleursPlan\.mjs";/.test(lire(`${DOSSIER}/${f}`)), `${f} : couleurs de dessin importées de couleursPlan.mjs`);
}

console.log(`\n${nb} vérifications passées — boutons et couleurs de Profero Plan (données fictives).`);
