// scripts/verif-portail-habillage.mjs — habillage « Clarté Profero » de l'espace client (lancement 4j, 16/12/2026).
//
// Choix de Matthieu sur maquettes : fond ivoire, cartes blanches, bandeau bleu nuit à filet or, police Manrope.
// Vérifie :
//   1. la palette retenue (codes exacts) ;
//   2. la lisibilité : chaque couleur de texte atteint le contraste AA (4,5:1) sur chaque surface où elle sert ;
//   3. dans la feuille de style réelle de l'espace (CSS_ESPACE, construite avec esbuild), la couleur FINALE de
//      chaque élément (l'habillage s'ajoute après la mise en page) : jamais l'or clair en texte sur fond clair,
//      textes clairs seulement sur bleu nuit, aucune couleur de texte hors palette ;
//   4. la police : Manrope, servie par l'application (@fontsource), jamais Google Fonts ; présente dans la
//      construction (dist/) quand elle a eu lieu ;
//   5. le reste de l'application ne change pas : styles limités aux classes pc-*, fichiers de police réduits
//      à des @font-face, espace sous-traitant hors habillage client (style Rénovation depuis le 17/12/2026), e-mails clients sur leur modèle.
// Usage (lot « construction », après npm ci et npm run build) : node scripts/verif-portail-habillage.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { C, CHARTE_NUIT, POLICE_TEXTE, POLICE_TITRES, TON } from "../src/Portail/portailCharte.mjs";
import { CSS_HABILLAGE } from "../src/Portail/habillage.mjs";
import { CHARTE_FICHE } from "../src/Invest/charteFiche.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (f) => readFileSync(join(racine, f), "utf8");
const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// Contraste WCAG 2.1.
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const AA = 4.5;

// Surfaces claires de l'espace et couleurs de texte qui s'y posent.
const SURFACES = { fond: C.fond, carte: C.carte, creme: C.creme, champ: C.champ, orFond: C.orFond };
const SURFACES_BOUTONS_PASTILLES = { orPale: C.orPale, secondaire: C.secondaire, secondaireSurvol: C.secondaireSurvol };
const TEXTES_PRINCIPAUX = { texte: C.texte, doux: C.doux, marine: C.marine, orTexte: C.orTexte };
const TEXTES_ETATS = { vert: C.vert, ambre: C.ambre, rouge: C.rouge, bleu: C.bleu };
// Textes posés sur le bleu nuit (bandeau, bouton principal, message du client, numéro d'étape terminée).
const SUR_MARINE = { surMarine: C.surMarine, surMarineDoux: C.surMarineDoux, or: C.or };

test("1. palette « Clarté Profero » retenue par Matthieu (codes exacts) ; bleu nuit et or pris dans CHARTE_FICHE", () => {
  const attendu = { fond: "#faf7f1", carte: "#ffffff", creme: "#f5efe3", texte: "#161b26", doux: "#5b6170", orTexte: "#7f5b1d", orPale: "#f4e9d2", secondaire: "#f1ebdf" };
  for (const [cle, val] of Object.entries(attendu)) assert.equal(C[cle], val, `C.${cle}`);
  assert.equal(C.marine, CHARTE_FICHE.marine900);
  assert.equal(C.marine, "#071426");
  assert.equal(C.or, CHARTE_FICHE.or500);
  assert.equal(C.or, "#d6a84c");
  assert.equal(TON.actif, C.orTexte, "pastille « En cours » en or foncé (lisible)");
  assert.ok(Object.isFrozen(C));
});

test("2. contraste AA (4,5:1) : chaque couleur de texte sur chaque surface claire, textes clairs sur bleu nuit", () => {
  const echecs = [];
  const verifier = (textes, surfaces) => {
    for (const [t, tv] of Object.entries(textes)) for (const [s, sv] of Object.entries(surfaces)) {
      const c = contraste(tv, sv);
      if (c < AA) echecs.push(`${t} (${tv}) sur ${s} (${sv}) : ${c.toFixed(2)}`);
    }
  };
  verifier(TEXTES_PRINCIPAUX, { ...SURFACES, ...SURFACES_BOUTONS_PASTILLES });
  verifier(TEXTES_ETATS, SURFACES);
  verifier(SUR_MARINE, { marine: C.marine });
  verifier({ marine: C.marine }, { or: C.or }); // pastille « Nouveau », numéro de l'étape en cours
  assert.deepEqual(echecs, [], "contrastes insuffisants");
  // Pourquoi l'or clair ne sert jamais en texte sur fond clair :
  assert.ok(contraste(C.or, C.fond) < AA && contraste(C.orFonce, C.carte) < AA, "l'or clair et l'or moyen ne sont pas lisibles en texte sur fond clair");
});

// Feuille de style réelle de l'espace (même construction que verif-portail-ecran).
const require = createRequire(import.meta.url);
let CSS_ESPACE = null;
test("3. feuille de style de l'espace construite (esbuild, sans base ni réseau)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-habillage");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"] });
  ({ CSS_ESPACE } = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`));
  assert.ok(typeof CSS_ESPACE === "string" && CSS_ESPACE.includes(CSS_HABILLAGE.trim().slice(0, 40)), "l'habillage fait partie des styles de l'espace");
  assert.ok(CSS_ESPACE.trimEnd().endsWith(CSS_HABILLAGE.trimEnd()), "l'habillage est ajouté en dernier");
});

// Valeur FINALE d'une propriété pour chaque sélecteur (dernière déclaration rencontrée, @media compris).
const regles = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ selecteurs: m[1].split(",").map((x) => x.trim()).filter(Boolean), corps: m[2] }));
const finales = (css, prop) => {
  const r = new Map();
  for (const { selecteurs, corps } of regles(css)) {
    const v = [...corps.matchAll(new RegExp(`(?:^|;)\\s*${prop}:([^;]+)`, "g"))].map((d) => d[1].trim()).at(-1);
    if (v !== undefined) for (const s of selecteurs) r.set(s, v);
  }
  return r;
};

test("4. couleur finale de chaque texte : jamais l'or clair sur fond clair, textes clairs seulement sur bleu nuit, rien hors palette", () => {
  assert.ok(CSS_ESPACE, "styles disponibles (contrôle 3)");
  const couleurs = finales(CSS_ESPACE, "color");
  const fonds = finales(CSS_ESPACE, "background");
  const fondsCouleur = finales(CSS_ESPACE, "background-color");
  // Éléments du bandeau bleu nuit (fond porté par .pc-entete) et contenu du message envoyé par le client.
  const surBandeau = (s) => /^\.pc-(logo-nom|logo-sous|etiquette)$/.test(s) || s.startsWith('.pc-msg[data-de="client"]');
  const surMarine = (s) => surBandeau(s) || fonds.get(s) === C.marine || fondsCouleur.get(s) === C.marine;
  const clairs = new Set(Object.values(TEXTES_PRINCIPAUX).concat(Object.values(TEXTES_ETATS)));
  const surNuit = new Set(Object.values(SUR_MARINE));
  const problemes = [];
  for (const [s, v] of couleurs) {
    const hex = /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
    if (!hex) { if (!/^(inherit|currentColor)$/i.test(v)) problemes.push(`${s} : couleur « ${v} » hors palette`); continue; }
    if (surNuit.has(hex)) { if (!surMarine(s)) problemes.push(`${s} : texte clair ou or (${hex}) hors du bleu nuit`); continue; }
    if (hex === C.orFonce) { problemes.push(`${s} : or moyen en texte (${hex}) — utiliser C.orTexte`); continue; }
    if (!clairs.has(hex)) problemes.push(`${s} : couleur de texte ${hex} hors palette`);
  }
  assert.deepEqual(problemes, []);
  // Repères visibles de l'habillage.
  assert.equal(fonds.get(".pc-entete"), C.marine, "bandeau bleu nuit");
  assert.equal(fondsCouleur.get(".pc-racine"), C.fond, "fond ivoire");
  assert.equal(fonds.get(".pc-btn-or"), C.marine, "bouton principal bleu nuit");
  assert.equal(fonds.get('.pc-frise-seg[data-marque="actuelle"]'), C.or, "frise : étape en cours en or");
  assert.equal(couleurs.get(".pc-surtitre"), C.orTexte, "petits titres or en or foncé");
});

test("5. police Manrope partout dans l'espace, jamais Barlow ni Inter (chargées depuis Google pour le bureau)", () => {
  assert.ok(CSS_ESPACE, "styles disponibles (contrôle 3)");
  assert.match(POLICE_TEXTE, /^Manrope,/);
  assert.equal(POLICE_TITRES, POLICE_TEXTE);
  assert.ok(!/Barlow|\bInter\s*,/.test(CSS_ESPACE), "aucune autre police nommée");
  const familles = [...CSS_ESPACE.matchAll(/font-family:([^;}]+)/g)].map((m) => m[1].trim());
  assert.ok(familles.length > 0);
  for (const f of familles) assert.ok(f === POLICE_TEXTE || f === "inherit", `police inattendue : ${f}`);
});

test("6. police servie par l'application : @fontsource/manrope, aucune requête vers Google Fonts depuis le portail", () => {
  const pkg = JSON.parse(lire("package.json"));
  assert.ok(pkg.dependencies?.["@fontsource/manrope"], "dépendance @fontsource/manrope");
  const polices = sansCommentaires(lire("src/Portail/polices.js"));
  assert.deepEqual([...polices.matchAll(/import "([^"]+)";/g)].map((m) => m[1]),
    [400, 500, 600, 700, 800].map((g) => `@fontsource/manrope/latin-${g}.css`), "jeu latin, graisses 400 à 800");
  assert.match(sansCommentaires(lire("src/Portail/PortailClient.jsx")), /^import "\.\/polices";$/m, "chargée par l'espace client");
  assert.match(sansCommentaires(lire("src/App.jsx")), /^import "\.\/Portail\/polices";$/m, "chargée par le bureau pour l'aperçu « Voir comme le client »");
  // Les modules d'affichage restent lisibles en Node (contrôles) : aucun import de feuille de style.
  for (const f of ["src/Portail/PortailEcran.jsx", "src/Portail/habillage.mjs", "src/Portail/portailCharte.mjs", "src/Invest/crm/ApercuClient.jsx"])
    assert.ok(!/polices|\.css"/.test(sansCommentaires(lire(f))), `${f} : aucun import de police`);
  const portail = readdirSync(join(racine, "src/Portail")).map((f) => `src/Portail/${f}`).concat(["src/Invest/crm/ApercuClient.jsx"]);
  for (const f of portail) assert.ok(!/fonts\.googleapis|fonts\.gstatic|@import\s+url/i.test(lire(f)), `${f} : aucune police chargée depuis Google`);
});

test("7. fichiers de police : déclarations @font-face seulement (rien ne change pour le bureau tant que le portail n'est pas affiché)", () => {
  for (const g of [400, 500, 600, 700, 800]) {
    const css = readFileSync(join(racine, "node_modules/@fontsource/manrope", `latin-${g}.css`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    assert.ok(css.length > 0);
    assert.ok(/^(@font-face\s*\{[^{}]*\}\s*)+$/.test(css), `latin-${g}.css : uniquement @font-face`);
    assert.match(css, /font-family:\s*'Manrope'/);
    assert.ok(!/https?:/.test(css), "fichiers locaux, aucune adresse externe");
  }
});

test("8. police présente dans la construction (dist/) : fichiers woff2 servis par l'application", () => {
  const dist = join(racine, "dist");
  if (!existsSync(dist)) { console.log("      (pas de dossier dist/ : construction absente, contrôle limité aux sources)"); return; }
  const fichiers = readdirSync(join(dist, "assets"));
  for (const g of [400, 600, 700, 800]) assert.ok(fichiers.some((f) => new RegExp(`^manrope-latin-${g}-normal.*\\.woff2$`).test(f)), `manrope ${g} construite`);
  const feuilles = fichiers.filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(dist, "assets", f), "utf8"));
  assert.ok(feuilles.some((c) => /font-family:\s*["']?Manrope/.test(c) && /manrope-latin-400-normal[^)]*\.woff2/.test(c)), "@font-face Manrope pointant vers les fichiers construits");
});

test("9. styles limités au portail : l'habillage ne vise que des classes pc-*, aucune règle globale", () => {
  for (const { selecteurs } of regles(CSS_HABILLAGE)) for (const s of selecteurs) {
    const sel = s.replace(/^@media[^{]*$/, "");
    if (!sel) continue;
    assert.match(sel, /^\.pc-/, `sélecteur hors portail : ${s}`);
  }
  assert.ok(CSS_ESPACE, "styles disponibles (contrôle 3)");
  for (const { selecteurs } of regles(CSS_ESPACE)) for (const s of selecteurs)
    assert.ok(!/^(html|body|:root|\*|a|button|input|h[1-6]|p)\b/.test(s), `règle globale dans les styles partagés avec le bureau : ${s}`);
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(sansCommentaires(lire("src/Portail/habillage.mjs"))), "habillage.mjs : aucun code couleur recopié (tout vient de portailCharte)");
});

test("10. palette bleu nuit d'origine inchangée ; espace sous-traitant passé au style Rénovation (17/12/2026, verif-espace-sous-traitant contrôle 17) ; e-mails clients sur leur modèle", () => {
  const K = CHARTE_FICHE;
  assert.deepEqual({ ...CHARTE_NUIT }, {
    fond: K.marine900, fondHaut: K.bleu700, marine: K.marine900, bleu700: K.bleu700, or: K.or500, orFonce: K.or600, creme: K.creme, texte: K.encre, doux: K.discret,
    carte: "#ffffff", bord: "rgba(7,20,38,.12)", surFond: "#ffffff", surFondDoux: "#c9d2e3", bordSurFond: "rgba(214,168,76,.35)",
    vert: "#15803d", bleu: K.bleu700, ambre: "#a15c07", rouge: "#b91c1c",
  });
  // Demande de François du 17/12/2026 : l'espace sous-traitant prend le style des pages Rénovation ;
  // il ne dépend pas de l'habillage « Clarté Profero » de l'espace client.
  for (const f of ["src/SousTraitant/EspaceSousTraitantEcran.jsx", "src/SousTraitant/EnvoisSousTraitant.jsx", "src/SousTraitant/CadreSousTraitant.jsx"])
    assert.ok(!/from "[^"]*habillage|CHARTE_NUIT/.test(lire(f)), `${f} : ni habillage client, ni ancienne palette`);
  const email = lire("supabase/functions/_partage/emailClientModele.mjs");
  assert.ok(!/habillage|Manrope|portailCharte/.test(email), "le modèle des e-mails clients ne dépend pas de l'habillage");
});

test("11. journal des mises à jour : entrée en langage métier", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /Clarté Profero/.test(x.titre));
  assert.ok(e, "entrée présente");
  assert.equal(e.date, "2026-12-16");
});

let echecs = 0;
for (const [n, f] of cas) {
  try { await f(); console.log(`  ✓ ${n}`); } catch (e) { echecs++; console.log(`  ✗ ${n}\n      ${e.message.split("\n").slice(0, 12).join("\n      ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
