#!/usr/bin/env node
// Vérifie la tâche 3f du projet « Opportunités réseaux sociaux » (demande de
// Matthieu du 10/12/2026) : la fiche commerciale tient sur une page A4 quand
// c'est possible (resserrage raisonnable, plancher 85 %), sinon elle est
// découpée en autant de pages A4 que nécessaire, sans jamais couper un bloc ;
// petit en-tête dès la page 2 ; sur CHAQUE page la mention prévisionnelle
// obligatoire et « Page n / N » ; même HTML pour l'aperçu, l'impression et le PDF.
// Tâche 3i (10/12/2026) : une page réduite est mesurée à la largeur où elle est
// affichée (794 / facteur) ; le plan est vérifié sur le rendu final ; aucun bloc
// (encadré « Recevoir le dossier complet » avec la carte du conseiller compris)
// n'est rogné.
//
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Les hauteurs de blocs sont FICTIVES elles aussi : dans l'application, elles
// sont mesurées par le navigateur (`mesureFiche.js`).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-fiche-pages.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  planifierFiche, paginer, facteursEssayes, planUnePage, planCouvre, blocsDuPlan, normaliserMesure,
  HAUTEUR_PAGE_FICHE, PLANCHER_ECHELLE, MARGE_SECURITE, cleFacteur,
} from "../src/Invest/opportunites/supports/paginationFiche.mjs";
import { construireHtmlFicheCommerciale, construireFiche } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { rendreImprimable } from "../src/Invest/opportunites/supports/impression.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { esc } from "../src/Invest/opportunites/supports/commun.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données publiques fictives (même forme que construireDonneesPubliques) ──
const pubFictive = (variante = "A", patch = {}) => ({
  variante, titre: "Immeuble fictif", accroche: "Accroche fictive", strategie: "Locatif", description: "Description fictive du projet.",
  points_forts: ["Point fort fictif 1", "Point fort fictif 2", "Point fort fictif 3"], risques: ["Risque fictif"],
  financement: [{ libelle: "Prix fictif", texte: "100 000 €", aConfirmer: false }, { libelle: "Travaux fictifs", texte: "à confirmer", aConfirmer: true }],
  logements: [{ libelle: "Logement 1", type: "T2", loyer: "500 €", aConfirmer: false }],
  localisation: { ville: "Exempleville", secteur: "Centre" }, ville: "Exempleville", secteur: "Centre",
  indicateurs: [{ texte: "5,0 %", libelle: "Rendement fictif", nature: "estimé" }],
  mentions: [MENTION_PREVISIONNELLE, "Document non contractuel (fictif)."],
  coordonnees: { nom: "Équipe fictive", telephone: "01 00 00 00 00", email: "contact@exemple.test" },
  photos: [{ url: "https://exemple.test/p1.jpg" }, { url: "https://exemple.test/p2.jpg" }, { url: "https://exemple.test/p3.jpg" }],
  validite: { jours: 30 }, reference_bien: "PFI-0000", ...patch,
});

// Mesure fictive de la fiche A : rangées et blocs dans l'ordre du rendu.
const mesureA = ({ hero = 330, kpis = 70, projet = 150, points = 120, risques = 60, galerie = 200, localisation = 80, financement = 200, logements = 120, cta = 70, pied = 80, enteteSuite = 60 } = {}) => ({
  rangs: [
    { cle: "hero", chrome: 0, colonnes: [[{ cle: "hero", h: hero }]] },
    { cle: "kpis", chrome: 0, colonnes: [[{ cle: "kpis", h: kpis }]] },
    { cle: "corps", chrome: 20, colonnes: [[{ cle: "projet", h: projet }, { cle: "points", h: points }, { cle: "risques", h: risques }], [{ cle: "galerie", h: galerie }, { cle: "localisation", h: localisation }]] },
    { cle: "tables", chrome: 0, colonnes: [[{ cle: "financement", h: financement }], [{ cle: "logements", h: logements }]] },
    { cle: "cta", chrome: 0, colonnes: [[{ cle: "cta", h: cta }]] },
  ],
  pied, enteteSuite,
});
const hauteurTotale = (m) => m.rangs.reduce((s, r) => s + r.chrome + Math.max(...r.colonnes.map((c) => c.reduce((t, b) => t + b.h, 0))), 0) + m.pied;
const CAP = HAUTEUR_PAGE_FICHE - MARGE_SECURITE;
const TOUS_A = ["hero", "kpis", "projet", "points", "risques", "galerie", "localisation", "financement", "logements", "cta"];

// Découpe du HTML en pages et extraction d'un élément entier (balises div équilibrées).
const pagesDe = (html) => html.split('<section class="pg ').slice(1);
function elementA(html, debut) {
  const re = /<(\/?)div\b[^>]*>/g; re.lastIndex = debut; let prof = 0, m;
  while ((m = re.exec(html))) { prof += m[1] ? -1 : 1; if (prof === 0) return html.slice(debut, re.lastIndex); }
  return html.slice(debut);
}
const texte = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** Texte de chaque bloc (clé → texte) : blocs des colonnes et rangées simples. */
function textesDesBlocs(html) {
  const out = {};
  for (const m of html.matchAll(/<div class="rg" data-rang="(\w+)">/g)) {
    const el = elementA(html, m.index);
    if (!el.includes("data-col")) { (out[m[1]] ||= []).push(texte(el)); continue; }
  }
  for (const m of html.matchAll(/<div[^>]*data-bloc="(\w+)"[^>]*>/g)) (out[m[1]] ||= []).push(texte(elementA(html, m.index)));
  return out;
}

// ─── 1. Règle de choix ───────────────────────────────────────────────────────
test("1. fiche courte : une page, mise en page normale, sans réduction", () => {
  const m = mesureA();
  assert.ok(hauteurTotale(m) <= CAP, `total fictif ${hauteurTotale(m)}`);
  const p = planifierFiche({ normal: m, serre: mesureA({ hero: 250 }) });
  assert.deepEqual([p.nbPages, p.mode, p.facteur, p.avertissements], [1, "normal", 1, []]);
  assert.deepEqual(blocsDuPlan(p), TOUS_A);
  assert.equal(p.resume, "1 page A4");
});
test("2. fiche légèrement trop longue : une page resserrée (photo moins haute, espacements réduits) sans réduction", () => {
  const normal = mesureA({ projet: 230 });
  const serre = mesureA({ projet: 220, hero: 250, galerie: 160 });
  assert.ok(hauteurTotale(normal) > CAP && hauteurTotale(serre) <= CAP);
  const p = planifierFiche({ normal, serre });
  assert.deepEqual([p.nbPages, p.mode, p.facteur], [1, "serre", 1]);
  assert.match(p.resume, /^1 page A4, mise en page resserrée$/);
});
test("2b. un peu plus longue : une page resserrée avec un facteur d'échelle ≥ 85 %", () => {
  const normal = mesureA({ projet: 300 });
  const serre = mesureA({ projet: 290, hero: 250, galerie: 160 });
  const p = planifierFiche({ normal, serre });
  assert.equal(p.nbPages, 1);
  assert.equal(p.mode, "serre");
  assert.ok(p.facteur < 1 && p.facteur >= PLANCHER_ECHELLE, `facteur ${p.facteur}`);
  assert.ok(hauteurTotale(serre) * p.facteur <= CAP, "le contenu réduit tient dans la page");
  assert.ok(hauteurTotale(serre) * (p.facteur + 0.01) > CAP, "le facteur retenu est le plus grand possible");
  assert.match(p.resume, /resserrée \(\d+ %\)/);
  assert.equal(PLANCHER_ECHELLE, 0.85);
  assert.equal(facteursEssayes().at(-1), 0.85, "jamais sous 85 %");
});
test("3. fiche longue : deux pages, chaque bloc entier et une seule fois, aucun titre seul", () => {
  const normal = mesureA({ projet: 520, points: 200, risques: 160, financement: 260, logements: 200 });
  const serre = mesureA({ projet: 510, points: 195, risques: 155, financement: 255, logements: 195, hero: 250, galerie: 160 });
  assert.ok(hauteurTotale(serre) * PLANCHER_ECHELLE > CAP, "trop long même réduit à 85 %");
  const p = planifierFiche({ normal, serre });
  assert.equal(p.nbPages, 2);
  assert.equal(p.mode, "normal", "plusieurs pages : pas de réduction si elle ne retire aucune page");
  assert.deepEqual([...blocsDuPlan(p)].sort(), [...TOUS_A].sort());
  assert.equal(new Set(blocsDuPlan(p)).size, TOUS_A.length);
  assert.deepEqual(p.pages[0].rangs.slice(0, 2).map((r) => r.cle), ["hero", "kpis"], "page 1 : photo et indicateurs");
  // Capacité respectée sur chaque page (pied sur chaque page, en-tête dès la page 2).
  const h = Object.fromEntries(normal.rangs.flatMap((r) => r.colonnes.flat().map((b) => [b.cle, b.h])));
  const chrome = Object.fromEntries(normal.rangs.map((r) => [r.cle, r.chrome]));
  p.pages.forEach((pg, i) => {
    const total = pg.rangs.reduce((s, r) => s + chrome[r.cle] + Math.max(...r.colonnes.map((c) => c.reduce((t, k) => t + h[k], 0))), 0) + normal.pied + (i ? normal.enteteSuite : 0);
    assert.ok(total <= CAP, `page ${i + 1} : ${total} > ${CAP}`);
  });
});
test("3b. pas de page presque vide inutile : le resserrage sert aussi à retirer une page", () => {
  // 3 pages en normal, la dernière ne portant que l'appel à l'action ; 2 pages une fois resserré à ≥ 85 %.
  const normal = mesureA({ projet: 400, points: 300, risques: 200, financement: 400, logements: 300, cta: 120 });
  const serre = mesureA({ projet: 380, points: 290, risques: 190, financement: 380, logements: 290, hero: 250, galerie: 160, cta: 110 });
  const brut = paginer(normal).pages;
  assert.equal(brut.length, 3);
  assert.deepEqual(blocsDuPlan({ pages: [brut[2]] }), ["cta"], "dernière page presque vide");
  const p = planifierFiche({ normal, serre });
  assert.equal(p.nbPages, 2);
  assert.ok(p.facteur >= PLANCHER_ECHELLE);
});
test("4. bloc plus haut qu'une page : placé seul, réduit juste assez, signalé ; jamais de boucle infinie", () => {
  const normal = mesureA({ projet: 2600 });
  const p = planifierFiche({ normal, serre: mesureA({ projet: 2500, hero: 250 }) });
  const seul = p.pages.find((pg) => blocsDuPlan({ pages: [pg] }).includes("projet"));
  assert.deepEqual(blocsDuPlan({ pages: [seul] }), ["projet"], "seul sur sa page");
  assert.ok(seul.facteur < PLANCHER_ECHELLE && seul.facteur > 0, `réduit (${seul.facteur})`);
  assert.equal(p.tropHauts.length, 1);
  assert.match(p.avertissements[0], /« Le projet » est plus haut qu'une page A4 : il est placé seul sur sa page et réduit à \d+ %/);
  assert.deepEqual([...blocsDuPlan(p)].sort(), [...TOUS_A].sort(), "aucun bloc perdu");
  // Cas extrêmes : tous les blocs démesurés, mesures absurdes → fin garantie.
  const enorme = mesureA(Object.fromEntries(TOUS_A.map((k) => [k, 5000])));
  const pe = planifierFiche({ normal: enorme });
  assert.equal(pe.nbPages, TOUS_A.length);
  assert.equal(pe.tropHauts.length, TOUS_A.length);
  const absurde = planifierFiche({ normal: { rangs: [{ cle: "corps", chrome: "x", colonnes: [[{ cle: "projet", h: NaN }, { cle: "points", h: -5 }], null] }], pied: undefined } });
  assert.equal(absurde.nbPages, 1);
  assert.equal(planifierFiche(null), null, "mesure inutilisable : null (l'appelant garde une page)");
  assert.equal(normaliserMesure({}), null);
});

// ─── 2. Rendu HTML (même HTML pour l'aperçu, l'impression et le PDF) ─────────
const planLong = () => planifierFiche({ normal: mesureA({ projet: 520, points: 200, risques: 160, financement: 260, logements: 200 }) });
test("5. sans plan : une page comme avant (hauteur libre), avec la mention et sans « Page 1 / 1 »", () => {
  for (const v of ["A", "C"]) {
    const html = construireHtmlFicheCommerciale(pubFictive(v), { reference: "OPP-2026-0000" });
    assert.equal(pagesDe(html).length, 1);
    assert.equal(/class="pg [^"]*\bfixe\b/.test(html), false, "hauteur libre tant que rien n'est mesuré");
    assert.ok(html.includes(esc(MENTION_PREVISIONNELLE)));
    assert.equal(html.includes("Page 1 / 1"), false);
    assert.equal(html.includes('class="suite"'), false, "pas d'en-tête de suite sur une seule page");
  }
});
test("6. fiche longue : 2 pages HTML de hauteur fixe ; sur chaque page la mention prévisionnelle et « Page n / 2 » ; en-tête dès la page 2", () => {
  const pub = pubFictive("A");
  const plan = planLong();
  const html = construireHtmlFicheCommerciale(pub, { reference: "OPP-2026-0000", plan });
  const pages = pagesDe(html);
  assert.equal(pages.length, 2);
  pages.forEach((p, i) => {
    assert.ok(p.startsWith(`pf-fiche-a fixe" data-page="${i + 1}" data-pages="2"`), p.slice(0, 80));
    assert.ok(p.includes(`<p class="mo">${esc(MENTION_PREVISIONNELLE)}</p>`), `mention page ${i + 1}`);
    assert.ok(p.includes(`Page ${i + 1} / 2`), `numéro page ${i + 1}`);
    assert.ok(p.includes("Document non contractuel (fictif)."), `mentions complémentaires page ${i + 1}`);
  });
  assert.equal(pages[0].includes('class="suite"'), false);
  assert.ok(pages[1].includes('<div class="suite">') && pages[1].includes("pf-logo-groupe") && pages[1].includes("Immeuble fictif"), "page 2 : logo et titre");
  assert.ok(pages[1].includes("Réf. OPP-2026-0000 · PFI-0000"), "page 2 : référence de l'opportunité et du bien");
  assert.ok(/\.pf-fiche-a\.fixe\{height:1118px;min-height:0\}/.test(html) && /\.pf-fiche-a\.pg\{[^}]*break-before:page/.test(html), "pages explicites de 1118 px, saut de page CSS");
  // Imprimable : même HTML, une seule fois.
  const imp = rendreImprimable(html);
  assert.equal(pagesDe(imp).length, 2);
});
test("7. aucun bloc coupé, aucun titre seul en bas de page : chaque titre est dans son bloc, sur la même page", () => {
  for (const [v, plan] of [["A", planLong()], ["A", planifierFiche({ normal: mesureA({ projet: 2600 }) })]]) {
    const html = construireHtmlFicheCommerciale(pubFictive(v), { plan });
    for (const p of pagesDe(html)) {
      const titres = (p.match(/<h3>/g) || []).length;
      const sections = (p.match(/<div class="sec" data-bloc="\w+">/g) || []).length;
      assert.equal(titres, sections, "un titre = une section entière sur la page");
      for (const m of p.matchAll(/<div class="sec" data-bloc="\w+">/g)) {
        const el = elementA(p, m.index);
        assert.ok(el.endsWith("</div>") && el.indexOf("<h3>") > 0 && /<\/h3>[\s\S]*\S/.test(el), "section complète : titre + contenu");
      }
    }
    const blocs = textesDesBlocs(html);
    for (const k of TOUS_A) assert.equal(blocs[k]?.length, 1, `${k} une seule fois`);
  }
});
test("8. contenu public identique avant / après : mêmes textes dans chaque bloc, rien en plus, rien en moins", () => {
  for (const v of ["A", "C"]) {
    const pub = pubFictive(v);
    const un = construireFiche(pub);
    const cles = blocsDuPlan(un.plan);
    // Plan fictif : un bloc par page (cas le plus découpé possible).
    const rangDe = Object.fromEntries(un.plan.pages[0].rangs.flatMap((r) => r.colonnes.flatMap((c, i) => c.map((k) => [k, { cle: r.cle, i, n: r.colonnes.length }]))));
    const plan = { mode: "normal", facteur: 1, nbPages: cles.length, avertissements: [], pages: cles.map((k) => ({ facteur: 1, rangs: [{ cle: rangDe[k].cle, colonnes: Array.from({ length: rangDe[k].n }, (_, i) => (i === rangDe[k].i ? [k] : [])) }] })) };
    const avant = construireHtmlFicheCommerciale(pub, { reference: "OPP-2026-0000" });
    const apres = construireHtmlFicheCommerciale(pub, { reference: "OPP-2026-0000", plan });
    assert.equal(pagesDe(apres).length, cles.length, `${v} : plan appliqué`);
    assert.deepEqual(textesDesBlocs(apres), textesDesBlocs(avant), `${v} : mêmes blocs, mêmes textes`);
    // « à confirmer » reste un texte en italique, jamais un chiffre.
    assert.ok(apres.includes('<td class="r"><span class="nr">à confirmer</span></td>'));
    // Hors en-têtes et pieds répétés, aucun texte nouveau : tous les mots du rendu paginé existent déjà dans le rendu d'une page.
    const motsAvant = new Set(texte(avant).split(" "));
    const nouveaux = [...new Set(texte(apres).split(" "))].filter((w) => !motsAvant.has(w) && !/^(Page|\d+|\/)$/.test(w));
    assert.deepEqual(nouveaux, [], `${v} : mots nouveaux ${nouveaux.join(" ")}`);
  }
});
test("9. plan périmé ou d'une autre fiche : ignoré, la fiche reste sur une page sans rien perdre", () => {
  const pub = pubFictive("A");
  const plan = planLong();
  const sansRisques = { ...pub, risques: [] };
  const html = construireHtmlFicheCommerciale(sansRisques, { plan });
  assert.equal(pagesDe(html).length, 1);
  assert.equal(/\bfixe\b/.test(html.split('<section class="pg ')[1].slice(0, 40)), false);
  assert.equal(construireFiche({ ...pub, variante: "C" }, { plan }).plan.mesure, false, "plan de la fiche A refusé pour la fiche C");
  assert.equal(planCouvre(plan, TOUS_A), true);
  assert.equal(planCouvre(plan, TOUS_A.slice(1)), false);
  assert.equal(planCouvre({ pages: [{ rangs: [{ cle: "hero", colonnes: [["hero", "hero"]] }] }] }, ["hero"]), false, "bloc répété refusé");
  assert.deepEqual(planUnePage([{ cle: "x", colonnes: [[{ cle: "a" }], [{ cle: "b" }]] }]).pages[0].rangs, [{ cle: "x", colonnes: [["a"], ["b"]] }]);
});
test("10. page réduite (resserrée à 90 %) : contenu mis à l'échelle sur toute la largeur, pied compris", () => {
  const pub = pubFictive("C");
  const un = construireFiche(pub).plan;
  const plan = { ...un, mode: "serre", facteur: 0.9, nbPages: 1, pages: [{ ...un.pages[0], facteur: 0.9 }] };
  const html = construireHtmlFicheCommerciale(pub, { plan });
  assert.ok(html.includes('class="pg pf-fiche-c serre fixe"'));
  assert.ok(html.includes('style="flex:none;width:882.22px;height:1242.22px;transform:scale(0.9)"'));
  assert.ok(/\.pf-fiche-c\.serre \.bande img\{height:78px\}/.test(html), "photos plus compactes en mise en page resserrée");
});
test("11. filigrane « BROUILLON » sur chaque page ; données de la base (contenu vide) : pas de plantage, mention présente", () => {
  const html = construireHtmlFicheCommerciale(pubFictive("A"), { plan: planLong(), filigrane: "BROUILLON — non diffusable" });
  pagesDe(html).forEach((p, i) => assert.ok(p.includes('<div class="fil" aria-hidden="true"><span>BROUILLON — non diffusable</span></div>'), `filigrane page ${i + 1}`));
  const vide = construireDonneesPubliques({ opportunite: { strategie: "locatif" }, version: null, bien: null, reglages: null, urlsPhotos: {} });
  const h = construireHtmlFicheCommerciale(vide);
  assert.ok(h.includes(esc(MENTION_PREVISIONNELLE)));
  assert.equal(/NaN|undefined/.test(h), false);
});
test("12. document de mesure : une page de hauteur libre marquée pour le navigateur, plus l'en-tête des pages suivantes", () => {
  const html = construireHtmlFicheCommerciale(pubFictive("A"), { mesure: true, plan: planLong() });
  assert.equal(pagesDe(html).length, 1, "la mesure ignore tout plan");
  assert.ok(html.includes('data-mesure="page"') && html.includes('data-mesure="suite"'));
  assert.ok(html.includes("Page 1 / 2"), "le pied mesuré porte un numéro de page");
  for (const k of ["projet", "points", "risques", "galerie", "localisation", "financement", "logements"]) assert.ok(html.includes(`data-bloc="${k}"`), k);
});

// ─── 3. Branchements : un seul module décide ; aperçu, impression et PDF suivent ─
test("13. module pur (aucun accès Supabase, aucune horloge, aucun navigateur) ; façade .js", () => {
  const src = lire("src/Invest/opportunites/supports/paginationFiche.mjs").replace(/\/\/.*$/gm, "");
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|import\.meta/.test(src), false);
  assert.equal(lire("src/Invest/opportunites/supports/paginationFiche.js").trim(), 'export * from "./paginationFiche.mjs";');
  const fiche = lire("src/Invest/opportunites/supports/ficheCommerciale.mjs").replace(/\/\/.*$/gm, "");
  assert.equal(/supabase|Date\.now|new Date|window\.|document\./.test(fiche), false);
  const mesure = lire("src/Invest/opportunites/supports/mesureFiche.js");
  assert.ok(mesure.includes("planifierFiche(m)") && mesure.includes("srcdoc"), "la mesure passe les hauteurs au module pur");
});
test("14. éditeur : l'aperçu, l'impression et le PDF utilisent le même plan mesuré", () => {
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("construireHtmlFicheCommerciale(pub, { ...optsSupport, mesure: true })"), "document de mesure");
  assert.ok(ed.includes("planFicheNavigateur(htmlMesureFiche, { rendre: (plan) => construireHtmlFicheCommerciale(pub, { ...optsSupport, plan }) })"), "mesure dans le navigateur, plan vérifié sur le rendu final (3i)");
  assert.ok(ed.includes("construireHtmlFicheCommerciale(pub, { ...optsSupport, plan })"), "aperçu selon le plan");
  assert.ok(/if \(type === "fiche" && !planFicheMesure\) \{[\s\S]*?calculerPlanFiche\(\)/.test(ed), "impression / PDF : plan à jour exigé");
  assert.ok(/win\.document\.write\(rendreImprimable\(html\)\)/.test(ed) && /genererPdfBlob\(html,/.test(ed), "impression et PDF : le même HTML");
  assert.ok(ed.includes("cleCarte: reglesActuelles(version) ? cleGoogleMapsNavigateur() : \"\""), "carte : règle inchangée");
  const pdf = lire("src/Invest/opportunites/supports/pdfSupport.js");
  assert.ok(pdf.includes(".pf-memo .pg{margin:0 !important;box-shadow:none !important;height:1123px !important;min-height:1123px !important}"), "mémorandum : rendu PDF inchangé");
  assert.ok(pdf.includes(".pg.fixe{margin:0 !important;box-shadow:none !important;height:1122px !important;min-height:1122px !important;break-before:auto !important;page-break-before:auto !important}"), "fiche : une page HTML = une page A4 du PDF");
  assert.ok(pdf.includes("retirerCartes(hote)"), "carte : retraits existants conservés");
});
test("15. carte Google de la ville : toujours un bloc [data-carte] dans le bloc Localisation (retraits existants)", () => {
  const html = construireHtmlFicheCommerciale(pubFictive("A"), { plan: planLong(), cleCarte: "CLE_FICTIVE_DE_TEST_abcdefghij0123" });
  const loc = textesDesBlocs(html).localisation;
  assert.equal(loc.length, 1);
  const i = html.indexOf('data-bloc="localisation"');
  assert.ok(elementA(html, html.lastIndexOf("<div", i)).includes('<div class="carte" data-carte="ville">'));
  assert.ok(html.includes("onerror=\"var d=this.closest('[data-carte]');if(d)d.remove();\""));
});
test("16. journal des mises à jour : entrée du 10/12/2026 en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.ok(/date: "2026-12-10"[\s\S]{0,200}fiche commerciale/i.test(j));
  // Règle de verif-division-contraintes : aucune entrée d'une autre date avant l'entrée « Plan v2 … contraintes ».
  const iContraintes = j.search(/titre: "[^"]*[Cc]ontraintes[^"]*"/);
  const iFiche = j.search(/date: "2026-12-10"[\s\S]{0,200}fiche commerciale/i);
  assert.ok(iContraintes >= 0 && iFiche > iContraintes, "l'entrée de la fiche est placée après l'entrée Plan v2 « contraintes » (verif-division-contraintes)");
});

// ─── 4. Tâche 3i : hauteur réelle des pages réduites, aucun bloc rogné ──────
// Exemple issu des tests, données fictives. Reprend la FORME du défaut vu sur la vraie
// fiche : une page réduite est composée plus large (794 / facteur) ; la carte de la ville
// (largeur 100 %) y est plus haute ; le contenu ne tenait plus et le bas de l'encadré
// « Recevoir le dossier complet » (carte du conseiller, environ 150 px) était rogné.
const CTA_CONSEILLER = 153;
const mesuresLarges = () => {
  const normal = mesureA({ cta: CTA_CONSEILLER, localisation: 326, galerie: 204, kpis: 97, projet: 82, points: 162, risques: 162, financement: 192, logements: 147, pied: 78 });
  const serre = mesureA({ hero: 250, cta: 145, localisation: 323, galerie: 158, kpis: 90, projet: 77, points: 157, risques: 157, financement: 187, logements: 142, pied: 70 });
  serre.rangs.find((r) => r.cle === "corps").chrome = 14;
  const parFacteur = {};
  for (let k = 1; k <= 15; k += 1) {
    const f = Math.round((1 - k / 100) * 100) / 100;
    const m = structuredClone(serre);
    // Colonne plus large de (794 / f − 794) / 2 px environ : la carte (4:3) grandit d'autant × 0,75.
    m.rangs.find((r) => r.cle === "corps").colonnes[1].find((b) => b.cle === "localisation").h += Math.round(((794 / f - 794) / 2) * 0.75 * 0.5);
    parFacteur[cleFacteur(f)] = m;
  }
  return { normal, serre, parFacteur };
};
/** Hauteur occupée par chaque page du plan selon une mesure donnée (pied et en-tête de suite compris), en pixels réduits. */
function hauteursPages(plan, mesure) {
  return plan.pages.map((p, n) => {
    const corps = p.rangs.reduce((s, pr) => {
      const r = mesure.rangs.find((x) => x.cle === pr.cle);
      return s + r.chrome + Math.max(...pr.colonnes.map((c) => c.reduce((t, cle) => t + r.colonnes.flat().find((b) => b.cle === cle).h, 0)));
    }, 0);
    return (corps + mesure.pied + (n > 0 ? mesure.enteteSuite : 0)) * p.facteur;
  });
}
const mesureDuPlan = (ms, plan) => (plan.mode === "normal" ? ms.normal : (plan.facteur < 1 && ms.parFacteur?.[cleFacteur(plan.facteur)]) || ms.serre);

test("17. page réduite : mesurée à SA largeur ; l'ancien calcul (mesure à 794 px) aurait débordé, le nouveau tient", () => {
  const ms = mesuresLarges();
  const ancien = planifierFiche({ normal: ms.normal, serre: ms.serre });
  const nouveau = planifierFiche(ms);
  assert.equal(ancien.nbPages, 1);
  const reelAncien = hauteursPages(ancien, ms.parFacteur[cleFacteur(ancien.facteur)])[0];
  assert.ok(reelAncien > CAP, `défaut reproduit : ${reelAncien.toFixed(1)} > ${CAP} (le bas de l'encadré était rogné)`);
  assert.equal(nouveau.nbPages, 1);
  assert.ok(nouveau.facteur < ancien.facteur && nouveau.facteur >= PLANCHER_ECHELLE, `facteur ${nouveau.facteur}`);
  const reel = hauteursPages(nouveau, ms.parFacteur[cleFacteur(nouveau.facteur)])[0];
  assert.ok(reel <= CAP, `tient : ${reel.toFixed(1)} ≤ ${CAP}`);
});
test("18. aucun bloc rogné : pour des fiches courtes, moyennes et longues, chaque page tient avec la mesure de SA mise en page (encadré du conseiller compris)", () => {
  const scenarios = [
    mesuresLarges(),
    { normal: mesureA({ cta: CTA_CONSEILLER }), serre: mesureA({ hero: 250, cta: 145 }) },
    (() => { const m = mesuresLarges(); for (const x of [m.normal, m.serre, ...Object.values(m.parFacteur)]) x.rangs.find((r) => r.cle === "corps").colonnes[0].find((b) => b.cle === "projet").h += 420; return m; })(),
    (() => { const m = mesuresLarges(); for (const x of [m.normal, m.serre, ...Object.values(m.parFacteur)]) x.rangs.find((r) => r.cle === "cta").colonnes[0][0].h += 60; return m; })(),
  ];
  scenarios.forEach((ms, i) => {
    const plan = planifierFiche(ms);
    assert.ok(planCouvre(plan, TOUS_A), `scénario ${i + 1} : chaque bloc une fois`);
    assert.equal(blocsDuPlan(plan).at(-1), "cta", `scénario ${i + 1} : l'encadré est placé, en entier, en dernier`);
    hauteursPages(plan, mesureDuPlan(ms, plan)).forEach((h, n) => assert.ok(h <= CAP + 0.01, `scénario ${i + 1}, page ${n + 1} : ${h.toFixed(1)} > ${CAP}`));
  });
});
test("19. le bloc contact mesuré est celui qui est affiché : carte du conseiller dans la rangée « cta » du document de mesure ET du rendu ; photo de taille fixe", () => {
  const pub = pubFictive("A", { coordonnees: { nom: "Conseiller Fictif", telephone: "0600000000", email: "conseiller@exemple.test", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/Fictif123", photo: "data:image/png;base64,iVBORw0KGgo=", source: "conseiller" } });
  const mesure = construireHtmlFicheCommerciale(pub, { mesure: true });
  const rendu = construireHtmlFicheCommerciale(pub, { plan: planUnePage(mesureA().rangs) });
  const cta = (h) => elementA(h, h.indexOf('<div class="rg" data-rang="cta">'));
  assert.ok(cta(mesure).includes('data-contact="conseiller"') && cta(mesure).includes('class="cc-ph"'), "mesure : carte du conseiller comptée dans l'encadré");
  assert.equal(cta(mesure), cta(rendu), "même encadré mesuré et affiché");
  assert.ok(/\.cc-ph\{[^}]*width:54px;height:54px/.test(rendu), "photo ronde de taille fixe : sa place ne dépend pas de son chargement");
  assert.equal(/\.cta\{[^}]*(max-height|height:|overflow)/.test(rendu), false, "aucune hauteur imposée ni rognage sur l'encadré");
});
test("20. navigateur : images attendues avant la mesure, page resserrée mesurée par facteur, plan vérifié sur le rendu final (débordement → nouveau plan, puis avertissement)", () => {
  const m = lire("src/Invest/opportunites/supports/mesureFiche.js");
  assert.ok(m.includes("await attendreImagesDocument(doc, delai)"), "images attendues");
  assert.ok(/for \(const f of facteursEssayes\(\)\)[\s\S]*?page\.style\.width = largeur;[\s\S]*?parFacteur\[cleFacteur\(f\)\] = lireMesures\(doc\)/.test(m), "mesure à la largeur de chaque facteur");
  assert.ok(m.includes("return { normal, serre, parFacteur }"));
  assert.ok(m.includes("flux.scrollHeight - flux.clientHeight"), "débordement lu sur le rendu final");
  assert.ok(/planifierFiche\(m, \{ hauteurPage: HAUTEUR_PAGE_FICHE - reserve \}\)/.test(m), "débordement : plan refait avec moins de place");
  assert.ok(m.includes("un bloc risque d'être coupé"), "en dernier recours : avertissement visible (jamais de rognage silencieux)");
  const p = lire("src/Invest/opportunites/supports/paginationFiche.mjs");
  assert.ok(p.includes("normaliserMesure(parFacteur[cleFacteur(f)])"), "le module pur utilise la mesure du facteur essayé");
  assert.equal(cleFacteur(0.89), "0.89"); assert.equal(cleFacteur(0.9), "0.90"); assert.equal(cleFacteur(0.8899999), "0.89");
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { f(); console.log(`  ok   ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n       ${e.message.split("\n").slice(0, 12).join(" / ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (echecs) process.exit(1);
