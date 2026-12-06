// Vérifie la tâche 14 du projet refonte-page-operation-fiche-chantier
// (demande de François du 05/12/2026 : « les bandeaux sombres manquent de
// contraste », à corriger sur toutes les pages avec une case commune) :
//   - module pur src/contrasteHero.mjs : calcul du ratio WCAG (avec
//     composition des couleurs semi-transparentes) juste sur des cas connus ;
//   - couleurs retenues, mesurées sur le fond LE PLUS CLAIR du dégradé du
//     bandeau (#3a3050 et #2f3a52), halo d'accent ET halo bleu pris en leur
//     centre et superposés (cas le plus défavorable, qui n'arrive pas à
//     l'écran), case par-dessus : libellés ≥ 7:1, petits textes ≥ 7:1 (y
//     compris colorés vert / orange / rouge / bleu), valeurs ≥ 10:1 ;
//     tailles minimales 11,5 px (libellé) et 12,5 px (petit texte) ;
//   - src/mobileUI.jsx : MobileHero, HeroTuile et HeroPastille lisent ces
//     couleurs (halos atténués, eyebrow et pastilles relevés) ;
//   - chaque page à bandeau utilise le kit commun et ne garde aucune des
//     anciennes couleurs de case en dur (fond rgba(255,255,255,0.07), libellé
//     0.6 / 0.65, petit texte 0.6) ; dans les bandeaux, aucun texte blanc
//     translucide sous 0.82 (hors séparateurs « · » « › » décoratifs).
// Aucun réseau, aucune base.
//   node scripts/verif-contraste-bandeau.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  lireCouleur, composer, empiler, luminance, ratioContraste, ratiosBandeau, fondCasePireCas,
  HERO, HERO_AVANT, JEU_AVANT, JEU_APRES, FONDS_CLAIRS_BANDEAU, HALO_ACCENT_ALPHA_HEX, HALO_BLEU,
  couleurLisibleBandeau, couleurTonHero, ACCENT_DEFAUT,
} from "../src/contrasteHero.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const proche = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

test("1. calcul WCAG : cas de référence", () => {
  assert.ok(proche(ratioContraste("#ffffff", "#000000"), 21));
  assert.ok(proche(ratioContraste("#000", "#000"), 1));
  assert.ok(proche(ratioContraste("#777777", "#ffffff"), 4.48), "gris #777 sur blanc ≈ 4,48");
  assert.deepEqual(lireCouleur("#FFC20050"), { r: 255, g: 194, b: 0, a: 0x50 / 255 });
  assert.deepEqual(lireCouleur("rgba(255, 255, 255, 0.5)"), { r: 255, g: 255, b: 255, a: 0.5 });
  assert.equal(lireCouleur("pas une couleur"), null);
  const c = composer("rgba(255,255,255,0.5)", "#000000");
  assert.ok(proche(c.r, 127.5) && proche(c.g, 127.5) && proche(c.b, 127.5));
  assert.deepEqual(empiler("#000000"), lireCouleur("#000000"));
  assert.ok(proche(luminance("#ffffff"), 1) && proche(luminance("#000000"), 0));
});

test("2. module pur : ni base, ni horloge, façade .js", () => {
  const src = sansCommentaires(lire("src/contrasteHero.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(|import /.test(src));
  assert.match(lire("src/contrasteHero.js"), /export \* from "\.\/contrasteHero\.mjs";/);
});

test("3. avant : la mesure de François est retrouvée (sans halo, ≈ 4,7 et 5,3)", () => {
  const fondAvant = empiler("#3a3050", HERO_AVANT.caseFond);
  const sous = ratioContraste(HERO_AVANT.sous, fondAvant);
  const lib = ratioContraste(HERO_AVANT.libelle, fondAvant);
  assert.ok(sous > 4.5 && sous < 5.2, `petit texte avant ${sous}`);
  assert.ok(lib > 5 && lib < 5.8, `libellé avant ${lib}`);
});

const SEUILS = { valeur: 10, libelle: 7, sous: 7, sousVert: 7, sousOrange: 7, sousRouge: 7 };
test("4. après : cibles atteintes sur les deux fonds les plus clairs, halos compris", () => {
  for (const fond of FONDS_CLAIRS_BANDEAU) {
    const r = ratiosBandeau(JEU_APRES, fond);
    for (const [k, min] of Object.entries(SEUILS)) assert.ok(r[k] >= min, `${fond} ${k} = ${r[k]} < ${min}`);
    const avant = ratiosBandeau(JEU_AVANT, fond);
    for (const k of Object.keys(SEUILS)) assert.ok(r[k] > avant[k], `${fond} ${k} : amélioré`);
    // Case active et bleu (sous-texte coloré « bleu ») : mêmes seuils.
    const f = fondCasePireCas({ fond, haloAccentAlpha: JEU_APRES.haloAccentAlpha, haloBleu: HALO_BLEU, caseFond: HERO.caseFondActif });
    assert.ok(ratioContraste(HERO.sous, f) >= 7 && ratioContraste(HERO.libelle, f) >= 7 && ratioContraste(HERO.valeur, f) >= 10, "case active");
    const g = fondCasePireCas({ fond, haloAccentAlpha: JEU_APRES.haloAccentAlpha, haloBleu: HALO_BLEU, caseFond: HERO.caseFond });
    assert.ok(ratioContraste(HERO.tons.bleu, g) >= 7, "bleu");
    assert.ok(ratioContraste(HERO.eyebrow, g) >= 7, "eyebrow");
  }
  // Case PLUS SOMBRE que le fond (avant : plus claire).
  assert.ok(luminance(empiler("#3a3050", HERO.caseFond)) < luminance(lireCouleur("#3a3050")));
  assert.ok(luminance(empiler("#3a3050", HERO_AVANT.caseFond)) > luminance(lireCouleur("#3a3050")));
  // Halos atténués.
  assert.ok(parseInt(HALO_ACCENT_ALPHA_HEX, 16) < 0x50);
  assert.ok(lireCouleur(HALO_BLEU).a < lireCouleur(HERO_AVANT.haloBleu).a);
  assert.equal(ACCENT_DEFAUT, "#FFC200");
  assert.ok(HERO.taillesMin.libelle >= 11.5 && HERO.taillesMin.sous >= 12.5);
});

test("5. anciennes couleurs vives → versions lisibles", () => {
  for (const c of ["#fbbf24", "#f87171", "#4ade80", "#8ab0ff", "#f5a623", "#e15a5a", "#22c55e"]) {
    const l = couleurLisibleBandeau(c);
    assert.notEqual(l.toLowerCase(), c, c);
    assert.ok(Object.values(HERO.tons).includes(l), c);
  }
  assert.equal(couleurLisibleBandeau("#c4b5fd"), "#c4b5fd", "couleur inconnue inchangée");
  assert.equal(couleurTonHero("inconnu"), HERO.tons.neutre);
});

// ─── Kit commun ─────────────────────────────────────────────────────────────
const kit = lire("src/mobileUI.jsx");
test("6. MobileHero / HeroTuile / HeroPastille lisent les couleurs retenues", () => {
  assert.match(kit, /from "\.\/contrasteHero\.js"/);
  assert.match(kit, /export function HeroTuile\(/);
  assert.match(kit, /export function HeroPastille\(/);
  assert.match(kit, /radial-gradient\(circle, \$\{accent\}\$\{HALO_ACCENT_ALPHA_HEX\}/, "halo d'accent atténué");
  assert.match(kit, /radial-gradient\(circle, \$\{HALO_BLEU\}/, "halo bleu atténué");
  assert.match(kit, /color: HERO\.eyebrow/);
  assert.match(kit, /<HeroPastille key=\{i\}/, "pastilles du bandeau = composant commun");
  const hero = kit.slice(kit.indexOf("// ─── HERO"), kit.indexOf("// ─── KPI"));
  for (const m of hero.matchAll(/color: "rgba\(255,\s*255,\s*255,\s*(0?\.\d+)\)"/g)) {
    assert.ok(Number(m[1]) >= 0.82, `texte blanc ${m[1]} en dur dans le bandeau ou ses cases`);
  }
  assert.ok(!/rgba\(255,\s*255,\s*255,\s*0?\.07\)/.test(hero), "plus de case claire 0.07");
  assert.ok(!/0\.6\)|0\.65\)/.test(hero), "plus de texte 0.6 / 0.65");
  assert.match(hero, /fontSize: HERO\.taillesMin\.libelle/);
  assert.match(hero, /fontSize: HERO\.taillesMin\.sous/);
});

// ─── Pages à bandeau ────────────────────────────────────────────────────────
// Toutes les pages qui affichent MobileHero (recensées par grep le 06/12/2026).
const PAGES = [
  "PageBanque", "PagePlanningCommandes", "BilanPeriode", "ValidationJournee", "PageOperations",
  "RapprochementFactures", "PageEncoursFournisseurs", "HeuresSalaries", "Planning", "Dashboard",
  "EtatsFinanciers", "NotesEtTodo", "PageChantiers", "PhasageV2", "PageJustificatifsEntreprise",
  "OuvrierMesPhases", "EspaceOuvrier", "CaptureCommandeMobile",
];
// Pages qui ont des cases chiffrées dans le bandeau → HeroTuile obligatoire.
const AVEC_CASES = [
  "PageBanque", "PagePlanningCommandes", "BilanPeriode", "ValidationJournee", "PageOperations",
  "RapprochementFactures", "PageEncoursFournisseurs", "HeuresSalaries", "Planning",
  "PageChantiers", "PageJustificatifsEntreprise", "CaptureCommandeMobile",
];
const ANCIENNES = [
  [/background: "rgba\(255,255,255,0\.07\)"/, "fond de case 0.07"],
  [/"rgba\(255,255,255,0\.16\)" : "rgba\(255,255,255,0\.07\)"/, "fond de case actif / inactif"],
  [/textTransform: "uppercase", color: "rgba\(255,255,255,0\.6/, "libellé de case 0.6 / 0.65"],
  [/fontSize: 11\.5, color: "rgba\(255,255,255,0\.6\)"/, "petit texte 0.6"],
  [/\|\| "rgba\(255,255,255,0\.6\)"/, "petit texte 0.6 par défaut"],
  [/(?:tuile|case)[\w-]*:hover\{background:rgba\(255,255,255,0\.13\)/, "survol clair"],
];
// Régions <MobileHero …>…</MobileHero> (ou auto-fermées) d'un fichier.
function regionsHero(src) {
  const out = [];
  let i = src.indexOf("<MobileHero");
  while (i !== -1) {
    const fin = src.indexOf("</MobileHero>", i);
    const auto = src.indexOf("/>\n", i);
    const prochaine = src.indexOf("<MobileHero", i + 1);
    const b = fin !== -1 && (prochaine === -1 || fin < prochaine) ? fin : auto;
    out.push(src.slice(i, b));
    i = prochaine;
  }
  return out;
}

test("7. toutes les pages à bandeau : kit commun, aucune ancienne couleur de case", () => {
  for (const nom of PAGES) {
    const src = sansCommentaires(lire(`src/Renovation/${nom}.jsx`));
    assert.match(src, /<MobileHero\b/, `${nom} : bandeau présent`);
    assert.match(src, /from "\.\.\/mobileUI"/, nom);
    for (const [re, quoi] of ANCIENNES) assert.ok(!re.test(src), `${nom} : ${quoi} encore en dur`);
    for (const r of regionsHero(src)) {
      for (const m of r.matchAll(/color: "rgba\(255,\s*255,\s*255,\s*(0?\.\d+)\)"(?: \}\}>([·›]))?/g)) {
        if (m[2]) continue; // séparateur décoratif
        assert.ok(Number(m[1]) >= 0.82, `${nom} : texte blanc ${m[1]} dans le bandeau`);
      }
    }
  }
  for (const nom of AVEC_CASES) {
    const src = sansCommentaires(lire(`src/Renovation/${nom}.jsx`));
    assert.match(src, /<HeroTuile\b/, `${nom} : cases = HeroTuile`);
  }
  // Pastilles de la Banque = composant commun.
  assert.match(lire("src/Renovation/PageBanque.jsx"), /<HeroPastille\b/);
});

test("8. présentation seulement : attributs et clics vérifiés ailleurs conservés", () => {
  const P = lire("src/Renovation/PageOperations.jsx");
  assert.match(P, /data-operation-tuile=\{t\.cle\}/);
  assert.match(P, /onClick=\{\(\) => setOnglet\(t\.onglet\)\}/);
  assert.match(P, /data-operations-statut=\{c\.cle\}/);
  assert.match(P, /onClick=\{\(\) => choisirOnglet\(c\.cle\)\}/);
  assert.match(P, /data-operations-total=\{t\.cle\}/);
  const F = lire("src/Renovation/PageChantiers.jsx");
  assert.match(F, /data-fiche-tuile=\{t\.cle\}/);
  assert.match(F, /onClick=\{\(\) => setOngletFiche\(t\.onglet\)\}/);
  for (const [fichier, attr] of [["PageBanque", "data-banque-compteur-a-justifier"], ["BilanPeriode", "data-bilan-tuile={t.cle}"],
    ["ValidationJournee", "data-validation-tuile={t.cle}"], ["RapprochementFactures", "data-rappro-tuile={cle}"],
    ["PageEncoursFournisseurs", "data-encours-tuile={cle}"], ["Planning", "data-planning-tuile={cle}"],
    ["PagePlanningCommandes", "data-commandes-tuile"], ["CaptureCommandeMobile", "data-scan-tuile={filtre}"]]) {
    assert.ok(lire(`src/Renovation/${fichier}.jsx`).includes(attr), `${fichier} : ${attr}`);
  }
});

test("9. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Bandeaux : textes plus lisibles sur toutes les pages"'));
});

console.log(`\n${n} vérifications « contraste des bandeaux » réussies.`);
