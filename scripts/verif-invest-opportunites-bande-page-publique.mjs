#!/usr/bin/env node
// Vérifie la tâche 3o du projet « Opportunités réseaux sociaux » (retour de
// Matthieu du 15/12/2026 : « retire la bande coupée de la page publique »).
// Un visuel de projection porte, DANS son fichier, une bande sombre « Visuel de
// projection, non contractuel » (géométrie `bandeauIncruste`, tâche P2). Sur la
// page publique, elle apparaissait coupée sous la photo, alors que la page pose
// déjà sa propre mention.
//   1. fraction cachée = (hauteur de la bande `bandeauIncruste` + marge) / hauteur,
//      sur plusieurs dimensions ; la bande est entièrement cachée, la perte reste faible ;
//   2. dimensions invalides ou inconnues, image minuscule → 0 (rien n'est rogné) ;
//   3. photo réelle → 0 ;
//   4. géométrie de l'affichage (cadre « cover » de la page) : le cadre est couvert,
//      l'image n'est pas déformée, et aucune ligne de la bande n'est visible ;
//   5. page publique (lecture du JSX) : la mention de la page reste rendue sur chaque
//      visuel de projection (photo principale et galerie), indépendamment du rognage ;
//      les photos réelles sont rendues comme avant ;
//   6. rien d'autre ne change : le fichier garde sa bande (dessin à l'import),
//      aperçu de lien, fiche, mémorandum, images de diffusion et carrousel n'utilisent
//      pas le rognage ;
//   7. module pur, façade, journal, workflow.
// Données : exemple issu des tests, données fictives (dimensions d'images inventées).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-bande-page-publique.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  bandeauIncruste, fractionBandeRognee, rapportSansBande, MARGE_BANDE_ROGNEE, MENTION_PROJECTION,
} from "../src/Invest/opportunites/natureVisuel.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const PROJ = { url: "https://photos.example/rendu-fictif.jpg", projection: true };
const REELLE = { url: "https://photos.example/reelle-fictive.jpg" };
// Dimensions fictives : formats produits par la copie (côté le plus long ≤ 2000 px) et cas limites.
const DIMENSIONS = [[2000, 1500], [1500, 2000], [2000, 1125], [1200, 800], [800, 600], [640, 480], [2000, 2000], [400, 300]];

// ─── 1. Fraction cachée ──────────────────────────────────────────────────────
test("1. fraction = (bande `bandeauIncruste` + marge) / hauteur ; bande entièrement cachée, perte faible", () => {
  // Valeur calculée à la main (2000 × 1500) : police 48 px (3,2 % de 1500), bande 96 px, marge 6 px.
  assert.equal(bandeauIncruste(2000, 1500).hauteur, 96);
  assert.equal(MARGE_BANDE_ROGNEE(1500), 6);
  assert.equal(fractionBandeRognee(2000, 1500, PROJ), 102 / 1500);
  // 800 × 600 : police 19 px, bande 38 px, marge 2 px (minimum).
  assert.equal(fractionBandeRognee(800, 600, PROJ), 40 / 600);
  for (const [l, h] of DIMENSIONS) {
    const b = bandeauIncruste(l, h);
    const f = fractionBandeRognee(l, h, PROJ);
    assert.equal(f, (b.hauteur + MARGE_BANDE_ROGNEE(h)) / h, `${l}×${h} : même géométrie que le dessin`);
    assert.ok(h * (1 - f) <= b.y - 2, `${l}×${h} : la partie montrée s'arrête au moins 2 px au-dessus de la bande`);
    assert.ok(f > 0 && f < 0.1, `${l}×${h} : on ne cache que la bande (${(f * 100).toFixed(1)} %)`);
    assert.equal(rapportSansBande(l, h, PROJ), l / (h * (1 - f)), `${l}×${h} : rapport de la partie montrée`);
  }
  // Dimensions passées en texte (attributs) : même résultat.
  assert.equal(fractionBandeRognee("2000", "1500", PROJ), 102 / 1500);
});

// ─── 2. Dimensions invalides ─────────────────────────────────────────────────
test("2. dimensions invalides ou inconnues, image minuscule → 0 (rien n'est rogné), rapport null", () => {
  for (const [l, h] of [[0, 10], [10, -1], ["x", 10], [NaN, NaN], [undefined, undefined], [null, null], [Infinity, 600], [800, 0]]) {
    assert.equal(fractionBandeRognee(l, h, PROJ), 0, `${l}×${h}`);
    assert.equal(rapportSansBande(l, h, PROJ), null, `${l}×${h}`);
  }
  // Image minuscule : la bande (24 px au moins) dépasserait le quart de l'image → on la montre entière.
  for (const [l, h] of [[20, 20], [60, 40], [90, 90]]) assert.equal(fractionBandeRognee(l, h, PROJ), 0, `${l}×${h}`);
});

// ─── 3. Photo réelle ─────────────────────────────────────────────────────────
test("3. photo réelle → 0, quelles que soient ses dimensions", () => {
  for (const photo of [REELLE, { ...REELLE, projection: false }, { ...REELLE, projection: "true" }, {}, null, undefined]) {
    for (const [l, h] of DIMENSIONS) {
      assert.equal(fractionBandeRognee(l, h, photo), 0);
      assert.equal(rapportSansBande(l, h, photo), null);
    }
  }
});

// ─── 4. Géométrie de l'affichage ─────────────────────────────────────────────
// Reproduit les règles CSS de la page : cadre W × H ; cadre intérieur de largeur max(W, H × r) et de rapport r,
// centré ; l'image y garde ses proportions (largeur 100 %, hauteur automatique), le surplus dépasse en bas.
function affichage(W, H, l, h) {
  const r = rapportSansBande(l, h, PROJ);
  const largeur = Math.max(W, H * r), hauteurIn = largeur / r;
  const haut = (H - hauteurIn) / 2; // position du cadre intérieur dans le cadre (≤ 0)
  const hauteurImg = largeur * (h / l);
  // Dernière ligne visible du cadre (y = H), ramenée en pixels du fichier.
  const yFichier = ((H - haut) / largeur) * l;
  return { largeur, hauteurIn, haut, hauteurImg, yFichier };
}
test("4. affichage « cover » : cadre couvert, image non déformée, aucune ligne de la bande visible", () => {
  // Cadres : photo principale sur iPhone (390 px, 4/3), sur ordinateur (bornée à 420 px de haut), vignette de galerie.
  const CADRES = [[390, 292.5], [1400, 420], [760, 420], [179, 134.25], [236, 177]];
  for (const [W, H] of CADRES) for (const [l, h] of DIMENSIONS) {
    const a = affichage(W, H, l, h);
    assert.ok(a.largeur >= W - 1e-9 && a.hauteurIn >= H - 1e-9, `${W}×${H} / ${l}×${h} : le cadre est entièrement couvert`);
    assert.ok(Math.abs(a.largeur / a.hauteurImg - l / h) < 1e-9, `${W}×${H} / ${l}×${h} : proportions de l'image conservées`);
    assert.ok(a.hauteurImg > a.hauteurIn, "la bande dépasse sous le cadre intérieur (cachée)");
    assert.ok(a.yFichier <= bandeauIncruste(l, h).y - 2 + 1e-6, `${W}×${H} / ${l}×${h} : bas visible à ${a.yFichier.toFixed(1)} px, bande à ${bandeauIncruste(l, h).y} px`);
  }
});

// ─── 5. Page publique ────────────────────────────────────────────────────────
const PAGE = lire("src/PagePublique/PageOpportunitePublique.jsx");
const J = sansCommentaires(PAGE);
test("5. page publique : la mention reste sur chaque visuel de projection ; photos réelles inchangées", () => {
  // Photo principale : cadre « projection », image sans bande, PUIS la mention de la page, dans le même cadre.
  assert.ok(/principale\.projection\s*\?\s*<span className="pp-hero-pj" data-nature="projection"><VisuelSansBande className="pp-photo" photo=\{principale\} alt=\{[^\n]*\} \/><b className="pp-pj-m">\{MENTION_PROJECTION\}<\/b><\/span>/.test(J), "photo principale : mention de la page rendue");
  // Galerie : idem pour chaque rendu.
  assert.ok(/p\.projection\s*\?\s*<span className="pp-pj" key=\{p\.url\} data-nature="projection"><VisuelSansBande className="pp-vg" photo=\{p\} alt=\{MENTION_PROJECTION\} loading="lazy" \/><b className="pp-pj-m">\{MENTION_PROJECTION\}<\/b><\/span>/.test(J), "galerie : mention de la page rendue");
  assert.equal((J.match(/<b className="pp-pj-m">\{MENTION_PROJECTION\}<\/b>/g) || []).length, 2, "une mention par emplacement de visuel de projection");
  assert.equal((J.match(/<VisuelSansBande /g) || []).length, 2, "rognage seulement sur les deux emplacements de projection");
  // La mention ne dépend pas du rognage : elle n'est rendue sous aucune condition de dimensions.
  const comp = J.slice(J.indexOf("function VisuelSansBande("), J.indexOf("const OBJETS"));
  assert.ok(comp.length > 100, "composant VisuelSansBande trouvé");
  assert.equal(/MENTION_PROJECTION|pp-pj-m/.test(comp), false, "le composant ne gère pas la mention : elle est toujours posée par la page");
  assert.ok(comp.includes("rapportSansBande(dims.l, dims.h, photo)") && comp.includes("img.naturalWidth") && comp.includes("img.naturalHeight"), "calcul sur les dimensions naturelles, par le module pur");
  assert.equal(/0\.032|\* ?0\.55|taillePolice|Math\.round/.test(comp), false, "pas de recopie de la formule de la bande");
  assert.ok(comp.includes('data-rogne={r ? "" : undefined}'), "rien n'est rogné tant que le rapport n'est pas connu");
  // Photos réelles : balises identiques à avant.
  assert.ok(J.includes(': <img className="pp-photo" src={principale.url} alt={rep.titre || "Photo du bien"} />'), "photo principale réelle inchangée");
  assert.ok(J.includes(': <img key={p.url} src={p.url} alt="" loading="lazy" />'), "photo réelle de galerie inchangée");
  // Feuille de style : rognage seulement si le navigateur sait le faire ; sinon image « cover » (bande visible, mention là).
  assert.ok(/\.pp \.pp-rg-in>img\{display:block;width:100%;height:100%;[^}]*object-fit:cover/.test(PAGE), "sans rognage : image en cover, comme avant");
  const sup = PAGE.slice(PAGE.indexOf("@supports (width:1cqw){"));
  assert.ok(sup.length > 20 && /\.pp-rg\[data-rogne\]\{container-type:size\}/.test(sup), "cadre mesurable seulement quand on rogne");
  assert.ok(/\.pp-rg\[data-rogne\]>\.pp-rg-in\{[^}]*width:max\(100cqw,calc\(100cqh \* var\(--pp-r\)\)\);height:auto;aspect-ratio:var\(--pp-r\)/.test(sup), "cadre intérieur : couvre le cadre au rapport de la partie montrée");
  assert.ok(/\.pp-rg\{position:relative;display:block;overflow:hidden\}/.test(PAGE) && /\.pp-rg-in\{position:absolute;inset:0;overflow:hidden\}/.test(PAGE), "ce qui dépasse est caché");
  // La mention reste visible, en bas à droite (au-dessus de la bande tant qu'elle est visible, à 10 px du bas une fois rognée).
  assert.ok(/\.pp-hero-pj \.pp-pj-m\{right:10px;bottom:calc\(7% \+ 8px\)/.test(PAGE) && /\.pp-hero-pj \.pp-rg\[data-rogne\]\+\.pp-pj-m\{bottom:10px\}/.test(PAGE));
  assert.equal(/\.pp-(hero-)?pj[^{]*\{[^}]*(display:none|visibility:hidden|opacity:0|top:)/.test(PAGE), false, "mention jamais masquée ni en haut");
  assert.ok(/\.pp-pj-m\{position:absolute;[^}]*\}/.test(PAGE) && PAGE.indexOf(".pp-pj-m{position:absolute") > 0, "mention au-dessus de l'image");
});

// ─── 6. Rien d'autre ne change ───────────────────────────────────────────────
test("6. fichier, aperçu de lien et supports gardent leur bande", () => {
  const cop = lire("src/Invest/opportunites/photosSupabase.js");
  assert.ok(cop.includes("if (projection) dessinerMention(ctx, d.largeur, d.hauteur);") && cop.includes("bandeauIncruste(largeur, hauteur)"), "la bande est toujours dessinée dans le fichier à l'import");
  assert.ok(cop.includes("{ projection: estProjection(candidate) }"), "toute copie d'un rendu porte la bande");
  // Seule la page publique utilise le rognage.
  const utilisateurs = [];
  const parcourir = (dossier) => {
    for (const e of readdirSync(new URL(`../${dossier}`, import.meta.url), { withFileTypes: true })) {
      const chemin = `${dossier}/${e.name}`;
      if (e.isDirectory()) parcourir(chemin);
      else if (/\.(m?js|jsx)$/.test(e.name) && /fractionBandeRognee|rapportSansBande|VisuelSansBande/.test(lire(chemin))) utilisateurs.push(chemin);
    }
  };
  parcourir("src"); parcourir("api");
  assert.deepEqual(utilisateurs.sort(), ["src/Invest/opportunites/natureVisuel.mjs", "src/PagePublique/PageOpportunitePublique.jsx"], "aucun support, ni l'aperçu de lien, n'utilise le rognage");
  for (const f of ["src/Invest/opportunites/pagePublique.mjs", "src/Invest/opportunites/supports/ficheCommerciale.mjs", "src/Invest/opportunites/supports/memorandum.mjs", "src/Invest/opportunites/supports/imageDiffusion.mjs", "src/Invest/opportunites/supports/carrousel.mjs"]) {
    assert.equal(/data-rogne|pp-rg/.test(lire(f)), false, f);
  }
});

// ─── 7. Module pur, façade, journal, workflow ────────────────────────────────
test("7. module pur ; façade ; journal (juste après l'entrée de la tâche 3n) ; workflow", async () => {
  const m = sansCommentaires(lire("src/Invest/opportunites/natureVisuel.mjs"));
  assert.equal(/supabase|Date\.now|new Date\(|Math\.random|fetch\(|window\.|document\.|import\.meta\.env/.test(m), false, "module pur");
  assert.ok(lire("src/Invest/opportunites/natureVisuel.js").split("\n").includes('export * from "./natureVisuel.mjs";'), "façade");
  assert.ok(/export function fractionBandeRognee\([^)]*\) \{\n  if \(photo\?\.projection !== true\) return 0;\n  const b = bandeauIncruste\(largeur, hauteur\);/.test(lire("src/Invest/opportunites/natureVisuel.mjs")), "réutilise bandeauIncruste");
  const j = lire("src/Renovation/journalMaj.js");
  const i3n = j.indexOf("la mention « Visuel de projection, non contractuel » ne recouvre plus le logo"), i = j.indexOf("plus de bande « non contractuel » coupée sous les visuels de projection de la page publique");
  assert.ok(i3n > 0 && i > i3n, "après l'entrée de la tâche 3n");
  assert.equal(j.slice(i3n, i).split("\n  {\n").length, 2, "juste après");
  const e = j.slice(j.lastIndexOf("\n  {\n", i), j.indexOf("\n  },\n", i));
  assert.ok(e.includes('date: "2026-12-15"') && e.includes('type: "correctif"') && e.includes(MENTION_PROJECTION));
  assert.equal(/\.mjs|\.jsx|supabase|policy|css|null|px\b|cqw/i.test(e), false, "langage métier");
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const ic = JOURNAL_MAJ.findIndex((x) => /contraintes/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2"));
  assert.ok(ic >= 0 && JOURNAL_MAJ.slice(0, ic).every((x) => x.date >= JOURNAL_MAJ[ic].date), "règle de verif-division-contraintes respectée");
  const wf = lire(".github/workflows/verifications.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-bande-page-publique.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(echecs ? 1 : 0);
