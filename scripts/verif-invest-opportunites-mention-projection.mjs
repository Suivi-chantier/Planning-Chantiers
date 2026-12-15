#!/usr/bin/env node
// Vérifie la tâche 3n du projet « Opportunités réseaux sociaux » (retour de
// Matthieu du 15/12/2026 : la mention « Visuel de projection, non contractuel »
// recouvrait le logo Profero Groupe Invest & Rénovation).
//   1. règle unique : en bas à droite de la partie libre de la photo, juste
//      au-dessus du bloc titre ; plus aucune position fixe en haut du cadre ;
//   2. fiche A (A4 et téléphone) : première ligne du bloc titre, dans le flux ;
//      l'en-tête s'agrandit sur téléphone au lieu de remonter sur le logo ;
//   3. image portrait : boîte de la mention calculée à partir de la feuille de
//      style : aucune intersection avec le logo, la ville, le sur-titre, le
//      titre ni l'accroche ; entièrement dans le cadre ;
//   4. story, carré et carrousel (couverture, rendu) : dans la colonne, entre
//      l'espace libre et le bloc titre (une colonne flex n'empile jamais deux
//      éléments l'un sur l'autre) ; paysage : coin bas-droit de la photo, qui
//      ne porte ni titre ni logo en bas ;
//   5. galeries, mémorandum, fiche C : coin bas-droit de l'image, sans texte ;
//   6. page publique : sous le bandeau du logo (dans le flux), coin bas-droit
//      de la photo ; vignette de liste et aperçu du rendu IA : bas-droit ;
//   7. lisibilité : tailles au moins égales à avant, toujours visible, non
//      retirable ; image portrait SANS rendu strictement inchangée ;
//   8. carte de la page publique centrée sur la commune (ville seule, zoom
//      ZOOM_COMMUNE) ; supports inchangés (vue France) ;
//   9. bouton « Appeler » : numéro insécable, tient sur une ligne à 390 px ;
//  10. module pur, façade, journal, workflow.
// Les mesures dans un vrai navigateur (Chromium) ont été faites à la livraison,
// hors de ce script : ce contrôle-ci recalcule les boîtes depuis les feuilles
// de style générées, sans navigateur.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-mention-projection.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MENTION_PROJECTION, EMPLACEMENT_MENTION, htmlMentionPleinCadre, cssVisuel, pleinDansLeFlux, pleinAuDessusDuTitre,
} from "../src/Invest/opportunites/natureVisuel.mjs";
import { construireFiche, construireHtmlFicheCommerciale } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireImage, construireHtmlImageDiffusion, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construireVisuelCarrousel, modeleCarrousel } from "../src/Invest/opportunites/supports/carrousel.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { urlCarteVille, ZOOM_CARTE, ZOOM_COMMUNE, ECHELLES_CARTE, HOTE_CARTE } from "../src/Invest/opportunites/supports/carteVille.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const nbMentions = (html) => (String(html).match(/Visuel de projection, non contractuel/g) || []).length;

// ─── Données fictives ────────────────────────────────────────────────────────
const photos = [
  { url: "https://photos.example/rendu-1.jpg", principale: true, projection: true },
  { url: "https://photos.example/reelle-1.jpg", principale: false },
  { url: "https://photos.example/rendu-2.jpg", principale: false, projection: true },
  { url: "https://photos.example/reelle-2.jpg", principale: false },
];
const PUB = {
  format: "texte", variante: "A", strategie: "Locatif", reference_bien: "PFI-9999", titre: "Immeuble fictif — 2 T2", accroche: "Deux T2 fictifs près de la gare",
  description: "Description fictive.", points_forts: ["Point A", "Point B", "Point C"], risques: ["Vacance possible"], ville: "Exempleville", secteur: "",
  indicateurs: [
    { libelle: "Surface", texte: "80 m²", nature: "estimé" }, { libelle: "Logements", texte: "2", nature: "estimé" }, { libelle: "Coût global", texte: "250 000 €", nature: "calculé" },
    { libelle: "Loyers annuels", texte: "15 000 €", nature: "calculé" }, { libelle: "Valeur finale", texte: "300 000 €", nature: "estimé" }, { libelle: "Cash-flow", texte: "250 €/mois", nature: "calculé" },
  ],
  blocs: {}, informations: {}, financement: [{ libelle: "Investissement global", texte: "250 000 €", aConfirmer: false, nature: "calculé" }],
  logements: [{ libelle: "Logement 1", type: "T2", loyer: "600 €/mois", aConfirmer: false, nature: "estimé" }], localisation: { ville: "Exempleville", secteur: "" },
  photos, mentions: ["Les rentabilités présentées sont des estimations prévisionnelles fictives."],
  coordonnees: { nom: "Conseiller Fictif", telephone: "0123456789", email: "contact@exemple.test", source: "conseiller" },
  validite: { validee: true, jusquau: "2026-12-31", jours: null }, version: { numero: 1, validee: true }, alertes: [],
};
const SANS_RENDU = { ...PUB, photos: photos.filter((p) => !p.projection) };
const LONG = { ...PUB, titre: "Immeuble fictif de rapport de six logements rénovés en plein centre-ville historique", accroche: "Accroche fictive volontairement longue pour vérifier que la mention ne recouvre jamais le texte, même sur trois lignes" };

// ─── Outils : règles CSS et boîtes ───────────────────────────────────────────
/** Déclarations de la DERNIÈRE règle qui a exactement ce sélecteur (en dehors des @media). */
function regle(css, selecteur) {
  const horsMedia = css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "");
  const esc = selecteur.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const toutes = [...horsMedia.matchAll(new RegExp(`(?:^|[}\\n])\\s*${esc}\\{([^}]*)\\}`, "g"))];
  assert.ok(toutes.length, `règle introuvable : ${selecteur}`);
  return toutes[toutes.length - 1][1];
}
const px = (decl, prop) => {
  const m = decl.match(new RegExp(`(?:^|;)${prop}:(-?[\\d.]+)px`));
  return m ? Number(m[1]) : null;
};
const intersecte = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const dansCadre = (a, c) => a.x >= c.x && a.y >= c.y && a.x + a.w <= c.x + c.w && a.y + a.h <= c.y + c.h;
// Largeur d'un texte Inter 600 : 0,62 em par caractère au plus (majorant prudent).
const largeurTexte = (n, taille) => n * taille * 0.62;
/** Boîte de la mention d'une taille donnée (texte sur une ligne, marges internes de cssVisuel, bordure 1 px). */
function boiteMention(taille) {
  const h = taille * 1.2 + 2 * Math.round(taille / 3) + 2;
  const w = largeurTexte(MENTION_PROJECTION.length, taille) + 2 * Math.round(taille / 1.8) + 2;
  return { w, h };
}

// ─── 1. Règle unique ─────────────────────────────────────────────────────────
test("1. règle unique : bas-droite de la partie libre de la photo, juste au-dessus du titre ; plus aucune position fixe en haut du cadre", () => {
  assert.equal(MENTION_PROJECTION, "Visuel de projection, non contractuel");
  assert.equal(EMPLACEMENT_MENTION, "en bas à droite de la partie libre de la photo, juste au-dessus du titre");
  const flux = pleinDansLeFlux(8);
  assert.ok(/position:relative/.test(flux) && /margin:0 0 8px auto/.test(flux) && /align-self:flex-end/.test(flux) && /flex-shrink:0/.test(flux), "dans le flux, alignée à droite, jamais écrasée");
  assert.ok(/top:auto/.test(flux) && /bottom:auto/.test(flux), "aucun décalage fixe");
  const dessus = pleinAuDessusDuTitre(16);
  assert.ok(/right:0/.test(dessus) && /bottom:calc\(100% \+ 16px\)/.test(dessus) && /top:auto/.test(dessus), "au-dessus du bloc titre, à droite");
  // Plus aucun « top: N px » sur la mention plein cadre, dans aucun support.
  const sources = ["natureVisuel.mjs", "supports/ficheCommerciale.mjs", "supports/imageDiffusion.mjs", "supports/carrousel.mjs"].map((f) => sansCommentaires(lire(`src/Invest/opportunites/${f}`)));
  for (const s of sources) {
    assert.equal(/plein:\s*["`][^"`]*top:\s*\d/.test(s), false, "aucune position fixe en haut du cadre");
    assert.equal(/right:\$\{taille \* 2\}px;top:/.test(s), false, "ancienne position par défaut retirée");
  }
  // Défaut de cssVisuel : dans le flux.
  assert.ok(cssVisuel(".x", { taille: 10 }).includes(`.x .pj-plein{${pleinDansLeFlux(8)}`), "défaut : dans le flux");
});

// ─── 2. Fiche A ──────────────────────────────────────────────────────────────
test("2. fiche A : la mention ouvre le bloc titre (au-dessus du sur-titre), jamais dans l'en-tête du logo ; téléphone : l'en-tête s'agrandit", () => {
  for (const pub of [PUB, LONG]) {
    const { corps, css } = construireFiche(pub);
    const hero = corps.slice(corps.indexOf('<div class="hero">'), corps.indexOf('data-rang="kpis"'));
    assert.ok(/<div class="haut"><div class="logo">[\s\S]*?<\/div><div class="ville">Exempleville<\/div><\/div>/.test(hero), "en-tête : logo et ville seuls");
    const haut = hero.slice(hero.indexOf('<div class="haut">'), hero.indexOf('<div class="bloc">'));
    assert.equal(nbMentions(haut), 0, "aucune mention dans l'en-tête du logo et de la ville");
    assert.ok(hero.includes(`<div class="bloc"><b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b><div class="kick">`), "première ligne du bloc titre, avant le sur-titre");
    assert.equal(nbMentions(hero), 1);
    const r = regle(css, ".pf-fiche-a .pj-plein");
    assert.ok(r.startsWith(pleinDansLeFlux(8)) && /font-size:11px/.test(r), "dans le flux, 11 px");
    // Le bloc titre est ancré en bas de l'en-tête : la mention le prolonge vers le haut, sans décaler le titre.
    assert.ok(/position:absolute;left:0;right:0;bottom:0/.test(regle(css, ".pf-fiche-a .hero .bloc")), "bloc titre ancré en bas");
  }
  // Téléphone : en-tête en colonne, hauteur minimale, bloc titre poussé en bas (jamais sous le logo).
  const doc = construireHtmlFicheCommerciale(PUB);
  const mobile = doc.match(/@media screen and \(max-width:700px\)\{[\s\S]*?\.pf-fiche-a \.pied,\.pf-fiche-c \.pied\{flex-direction:column\}\}/)[0];
  assert.ok(mobile.includes(".pf-fiche-a .hero{height:auto;min-height:300px;display:flex;flex-direction:column}"), "téléphone : l'en-tête grandit avec son contenu");
  assert.ok(mobile.includes(".pf-fiche-a .hero .bloc{position:relative;margin-top:auto}"), "téléphone : le bloc titre suit le logo dans le flux");
  // Sans rendu : aucune mention, aucune règle ajoutée ; la photo de l'en-tête est inchangée.
  const sans = construireFiche(SANS_RENDU);
  assert.equal(nbMentions(sans.corps), 0); assert.equal(sans.css.includes(".pj-plein"), false);
  assert.ok(sans.corps.includes('<div class="bloc"><div class="kick">'));
});

// ─── 3. Image portrait : boîtes calculées ────────────────────────────────────
test("3. image portrait : boîte de la mention sans intersection avec logo, ville, sur-titre, titre, accroche ; dans le cadre", () => {
  for (const pub of [PUB, LONG]) {
    const { css, corps, largeur, hauteur } = construireImage(pub);
    const cadre = { x: 0, y: 0, w: largeur, h: hauteur };
    const R = ".pf-image";
    // En-tête : logo (hauteur 104) et ville, à partir du haut.
    const haut = regle(css, `${R} .haut`);
    const hautTop = px(haut, "top"), hautG = px(haut, "left"), hautD = px(haut, "right");
    assert.ok(corps.includes("height:104px"), "logo de 104 px");
    const logo = { x: hautG, y: hautTop, w: largeur - hautG - hautD, h: 104 }; // majorant : toute la largeur de l'en-tête
    const v = regle(css, `${R} .ville`);
    const ville = { x: hautG, y: hautTop, w: largeur - hautG - hautD, h: 22 * 1.4 + 2 * 12 + 4 };
    assert.ok(/padding:12px 28px/.test(v));
    // Bloc titre : à partir de top:500 ; il contient sur-titre, titre et accroche.
    const t = regle(css, `${R} .titre`);
    const titreTop = px(t, "top");
    const blocTitre = { x: px(t, "left"), y: titreTop, w: largeur - px(t, "left") - px(t, "right"), h: 400 };
    // La mention est posée sur le bloc titre, au-dessus, à droite.
    assert.ok(corps.includes(`<div class="titre"><b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b><div class="kick">`), "mention attachée au bloc titre");
    const m = regle(css, `${R} .pj-plein`);
    assert.ok(m.includes(pleinAuDessusDuTitre(16)), "16 px au-dessus du bloc titre, à droite");
    const { w, h } = boiteMention(22);
    const mention = { x: largeur - px(t, "right") - w, y: titreTop - 16 - h, w, h };
    for (const [nom, b] of [["logo", logo], ["ville", ville], ["bloc titre (sur-titre, titre, accroche)", blocTitre]]) assert.equal(intersecte(mention, b), false, `${nom} : aucune intersection`);
    assert.ok(dansCadre(mention, cadre), "mention entièrement dans le cadre");
    assert.ok(w <= blocTitre.w, "sur une ligne, dans la largeur du bloc titre");
    // Sur la photo (820 px de haut), au-dessus du dégradé.
    assert.ok(mention.y + mention.h <= 820, "sur la photo");
    assert.ok(corps.indexOf('class="voile"') < corps.indexOf("pj-plein"), "posée après le dégradé : jamais masquée");
  }
});

// ─── 4. Story, carré, paysage ; carrousel ────────────────────────────────────
test("4. story et carré : dans la colonne entre l'espace libre et le titre ; paysage : coin bas-droit de la photo, loin du logo et du titre", () => {
  for (const f of FORMATS_IMAGE.filter((x) => x.id !== "portrait")) {
    for (const pub of [PUB, LONG]) {
      const { css, corps } = construireImage(pub, { format: f.id });
      const R = `.pf-image-${f.id}`;
      assert.equal(nbMentions(corps), 1, f.id);
      const m = regle(css, `${R} .pj-plein`);
      if (f.id !== "paysage") {
        assert.ok(corps.includes(`<div class="vide"></div><b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b><div class="titre">`), `${f.id} : juste avant le bloc titre`);
        assert.ok(/display:flex;flex-direction:column/.test(regle(css, `${R} .col`)), `${f.id} : colonne flex (aucun empilement)`);
        assert.ok(m.startsWith(pleinDansLeFlux(0)), `${f.id} : dans le flux`);
        const avant = corps.slice(corps.indexOf('<div class="col">'), corps.indexOf("pj-plein"));
        assert.ok(avant.includes('<div class="haut">') && avant.includes('class="ville"'), `${f.id} : après le logo et la ville`);
      } else {
        // Paysage : photo à gauche (470 px), titre dans la colonne de droite, logo et ville en haut de la photo.
        const largeur = f.largeur, hauteur = f.hauteur;
        const photo = { x: 0, y: 0, w: 470, h: hauteur };
        assert.ok(/position:absolute;left:470px/.test(regle(css, `${R} .col`)), "colonne du titre à droite de la photo");
        const droite = px(m, "right"), bas = px(m, "bottom"), max = px(m, "max-width");
        assert.equal(droite, largeur - 470 + 28); assert.equal(bas, 28); assert.equal(max, 470 - 56);
        const { w, h } = boiteMention(16);
        const mention = { x: largeur - droite - Math.min(w, max), y: hauteur - bas - h, w: Math.min(w, max), h };
        const haut = regle(css, `${R} .haut`);
        const enTete = { x: px(haut, "left"), y: px(haut, "top"), w: px(haut, "width"), h: 64 + 14 + 15 * 1.4 + 2 * 8 + 4 };
        const colonne = { x: 470, y: 0, w: largeur - 470, h: hauteur };
        assert.equal(intersecte(mention, enTete), false, "paysage : ni logo ni ville");
        assert.equal(intersecte(mention, colonne), false, "paysage : ni sur-titre, ni titre, ni accroche");
        assert.ok(dansCadre(mention, photo), "paysage : entièrement sur la photo");
        assert.ok(corps.indexOf("pj-plein") < corps.indexOf('<div class="haut">'), "posée sur la photo, hors des blocs de texte");
      }
    }
  }
});

test("4b. carrousel (couverture et rendu, portrait et carré) : dans la colonne, entre l'espace libre et le titre", () => {
  const m = modeleCarrousel(PUB);
  const avecRendu = m.visuels.filter((v) => v.photo?.projection);
  assert.deepEqual(avecRendu.map((v) => v.id), ["couverture", "rendu"]);
  for (const format of ["portrait", "carre"]) {
    for (const v of avecRendu) {
      const r = construireVisuelCarrousel(v, { pub: PUB, format, total: m.visuels.length });
      const R = `.pf-car-${format}`;
      assert.equal(nbMentions(r.corps), 1, `${v.id}/${format}`);
      assert.ok(r.corps.includes(`<div class="vide"></div><b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b><div class="titre">`), `${v.id}/${format} : juste avant le bloc titre`);
      const avant = r.corps.slice(r.corps.indexOf('<div class="col">'), r.corps.indexOf("pj-plein"));
      assert.ok(avant.includes('<div class="haut">') && avant.includes('class="ville"') && avant.includes('<div class="vide">'), `${v.id}/${format} : sous le logo et la ville`);
      assert.ok(/display:flex;flex-direction:column/.test(regle(r.css, `${R} .col`)));
      assert.ok(regle(r.css, `${R} .pj-plein`).startsWith(pleinDansLeFlux(0)), `${v.id}/${format} : dans le flux`);
    }
  }
  // Visuels sans photo de rendu : aucune mention (le plan des lots porte sa propre mention, tâche P1).
  for (const v of m.visuels.filter((x) => !x.photo?.projection && x.id !== "plan")) assert.equal(nbMentions(construireVisuelCarrousel(v, { pub: PUB, format: "portrait", total: m.visuels.length }).corps), 0, v.id);
});

// ─── 5. Galeries, mémorandum, fiche C ────────────────────────────────────────
test("5. galeries, mémorandum, fiche C : coin bas-droit de l'image (aucun texte posé dessus)", () => {
  const g = regle(cssVisuel(".x", { taille: 9 }), ".x .pj-m");
  assert.ok(/position:absolute;right:4px;bottom:4px;max-width:calc\(100% - 8px\)/.test(g), "bas-droite, dans l'image");
  assert.equal(/left:\d/.test(g) || /top:\d/.test(g), false);
  const ficheC = construireHtmlFicheCommerciale({ ...PUB, variante: "C" });
  const memo = construireHtmlMemorandum({ ...PUB, memo: { caracteristiques: [], avant_apres: [], exploitation: [], marge: [], division: [], patrimoine: [], hypotheses: [], hypotheses_texte: "", programme: "", environnement: "Environnement fictif.", accompagnement: "" } });
  for (const [nom, html] of [["fiche C", ficheC], ["mémorandum", memo]]) {
    assert.ok(nbMentions(html) >= 1, nom);
    for (const bloc of html.match(/<span class="pj" data-nature="projection">[\s\S]*?<\/span>/g)) {
      assert.ok(/^<span class="pj" data-nature="projection"><img[^>]*><b class="pj-m">Visuel de projection, non contractuel<\/b><\/span>$/.test(bloc), `${nom} : seule la mention sur l'image`);
    }
  }
  // Fiche C : le logo et le titre sont dans l'en-tête clair, jamais sur une photo.
  const tete = ficheC.slice(ficheC.indexOf('<div class="tete">'), ficheC.indexOf('data-rang="acc"'));
  assert.equal(nbMentions(tete), 0, "fiche C : aucune mention dans l'en-tête");
});

// ─── 6. Page publique, vignette, rendu IA ────────────────────────────────────
test("6. page publique : photo sous le bandeau du logo, mention en bas à droite de la photo ; vignette et rendu IA : bas-droite", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  const j = sansCommentaires(page);
  const iRendu = j.indexOf("return (\n    <div className=\"pp\" data-page=\"opportunite-publique\">");
  const iBandeau = j.indexOf('<div className="pp-bandeau" dangerouslySetInnerHTML={{ __html: LOGO_HTML }} />', iRendu);
  const iHero = j.indexOf('<span className="pp-hero-pj" data-nature="projection">');
  const iTexte = j.indexOf('<div className="pp-hero-txt">');
  assert.ok(iRendu > 0 && iBandeau > iRendu && j.indexOf('<div className="pp-hero">', iBandeau) < iHero && iBandeau < iHero && iHero < iTexte, "ordre : bandeau du logo, photo (avec la mention), puis ville, titre et accroche");
  assert.ok(/\.pp-bandeau\{display:flex;align-items:center\}/.test(page) && !/\.pp-bandeau\{[^}]*position:(fixed|sticky|absolute)/.test(page), "le bandeau du logo reste dans le flux (jamais sous la photo)");
  assert.ok(/\.pp-hero-pj\{position:relative;display:block\}/.test(page), "la mention est bornée à la photo");
  assert.ok(/\.pp-hero-pj \.pp-pj-m\{right:10px;bottom:calc\(7% \+ 8px\);font-size:13px;padding:5px 10px\}/.test(page), "héros : bas-droite, au-dessus de la bande dessinée dans le fichier, 13 px");
  assert.ok(/\.pp-pj-m\{position:absolute;right:6px;bottom:6px;max-width:calc\(100% - 12px\)/.test(page), "galerie : bas-droite");
  assert.equal(/\.pp-(hero-)?pj[^{]*\{[^}]*(display:none|visibility:hidden|opacity:0|top:)/.test(page), false, "toujours visible, jamais en haut");
  // Vignette de liste et aperçu du rendu IA : même coin.
  assert.ok(/position: "absolute", right: 6, bottom: 6, maxWidth: "calc\(100% - 12px\)"[^\n]*\{MENTION_PROJECTION\}<\/b>/.test(lire("src/Invest/opportunites/Opportunites.jsx")), "vignette : bas-droite");
  assert.ok(/position: "absolute", right: 6, bottom: 24,[^\n]*\{MENTION_PROJECTION\}<\/b>/.test(lire("src/Invest/opportunites/RenduIaPanneau.jsx")), "aperçu du rendu IA : bas-droite");
});

// ─── 7. Lisibilité, visibilité, non retirable ; portrait sans rendu inchangé ──
test("7. tailles au moins égales à avant, toujours visible, non retirable ; image sans rendu inchangée", () => {
  const taille = (css, R) => Number(regle(css, `${R} .pj-plein`).match(/font-size:([\d.]+)px/)?.[1] || regle(css, `${R} .pj-m`).match(/font:600 ([\d.]+)px/)[1]);
  assert.ok(taille(construireFiche(PUB).css, ".pf-fiche-a") >= 11, "fiche : 11 px");
  const avant = { portrait: 22, story: 20, carre: 20, paysage: 16 };
  for (const f of FORMATS_IMAGE) {
    const { css } = construireImage(PUB, { format: f.id });
    const R = f.id === "portrait" ? ".pf-image" : `.pf-image-${f.id}`;
    assert.ok(taille(css, R) >= avant[f.id], `${f.id} : ${avant[f.id]} px au moins`);
    const regleM = regle(css, `${R} .pj-m`);
    assert.ok(/z-index:2/.test(regleM) && /background:rgba\(7,20,38,\.84\)/.test(regleM) && !/display:none|visibility|opacity/.test(regleM), `${f.id} : cartouche sombre, au premier plan`);
  }
  for (const format of ["portrait", "carre"]) {
    const v = modeleCarrousel(PUB).visuels[0];
    const r = construireVisuelCarrousel(v, { pub: PUB, format, total: 5 });
    assert.ok(taille(r.css, `.pf-car-${format}`) >= 20, `carrousel ${format} : 20 px au moins`);
  }
  // Non retirable : la mention dépend de la seule nature de la photo.
  const sansMentions = { ...PUB, mentions: [], informations: { financement: false, logements: false, points_forts: false, projet: false, carte_ville: false, conseiller: false } };
  assert.equal(nbMentions(construireFiche(sansMentions).corps), 2);
  assert.equal(htmlMentionPleinCadre({ projection: true }), `<b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b>`);
  assert.equal(htmlMentionPleinCadre({}), "");
  // Sans rendu : aucune mention, et le portrait reste exactement celui d'avant (empreinte de verif-invest-opportunites-formats).
  for (const f of FORMATS_IMAGE) assert.equal(nbMentions(construireHtmlImageDiffusion(SANS_RENDU, { format: f.id })), 0, f.id);
  assert.ok(lire("scripts/verif-invest-opportunites-formats.mjs").includes('"88c9adc4a76de8f4fd81507595ae7866929297671cbc573858ba26e8a0a7cb72"'), "empreinte du portrait sans rendu inchangée");
});

// ─── 8. Carte de la page publique ────────────────────────────────────────────
test("8. carte de la page publique centrée sur la commune (ville seule) ; supports inchangés (vue France)", () => {
  const CLE = "AIzaFictiveCleDeTest_0123456789abcdef";
  assert.deepEqual(ECHELLES_CARTE, ["france", "commune"]);
  assert.equal(ZOOM_CARTE, 5); assert.equal(ZOOM_COMMUNE, 12);
  const q = (u) => new URL(u).searchParams;
  const commune = q(urlCarteVille("Sablé-sur-Sarthe", { cle: CLE, largeur: 600, hauteur: 420, echelle: "commune" }));
  assert.equal(commune.get("center"), "Sablé-sur-Sarthe,France", "centrée sur la commune");
  assert.equal(commune.get("zoom"), "12", "zoom de la commune");
  assert.equal(commune.get("markers"), "color:0xD6A84C|Sablé-sur-Sarthe,France");
  assert.deepEqual(commune.getAll("style"), ["feature:poi|visibility:off", "feature:transit|visibility:off"], "routes visibles pour reconnaître la commune");
  assert.equal(commune.get("size"), "600x420");
  // Toujours le seul nom de la ville : une adresse ou des coordonnées sont refusées (aucune carte).
  for (const v of ["7 impasse des Lilas", "47.84,-0.33", ""]) assert.equal(urlCarteVille(v, { cle: CLE, echelle: "commune" }), "", v);
  // Supports : vue France inchangée (défaut et toute autre valeur).
  for (const o of [{}, { echelle: "france" }, { echelle: "autre" }]) {
    const s = q(urlCarteVille("Sablé-sur-Sarthe", { cle: CLE, largeur: 400, hauteur: 300, ...o }));
    assert.equal(s.get("center"), "France"); assert.equal(s.get("zoom"), "5"); assert.equal(s.getAll("style").length, 3);
  }
  assert.ok(urlCarteVille("Exempleville", { cle: CLE, echelle: "commune" }).startsWith(`${HOTE_CARTE}?`));
  // La page publique demande la carte de la commune ; les supports imprimables gardent l'appel sans échelle.
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('urlCarteVille(rep.ville, { cle: cleGoogleMapsNavigateur(), largeur: 600, hauteur: 420, echelle: "commune" })'));
  for (const f of ["ficheCommerciale.mjs", "memorandum.mjs"]) assert.equal(/echelle/.test(lire(`src/Invest/opportunites/supports/${f}`)), false, `${f} : vue France`);
});

// ─── 9. Bouton « Appeler » ───────────────────────────────────────────────────
test("9. bouton « Appeler » : numéro insécable, sur une ligne à 390 px de large, sans dépasser", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('<a className="pp-btn pp-btn-out pp-btn-tel" href={telConseiller}>Appeler · <span className="pp-tel">{telephoneLisible(cc.telephone)}</span></a>'), "numéro dans un élément insécable");
  assert.ok(/\.pp-tel\{white-space:nowrap\}/.test(page), "numéro insécable");
  assert.ok(/\.pp-cc-liens \.pp-btn-tel\{flex:1 1 auto\}/.test(page) && page.indexOf(".pp-cc-liens .pp-btn-tel{") > page.indexOf(".pp-cc-liens .pp-btn{"), "le bouton prend la largeur de son texte (sa propre ligne si besoin)");
  assert.ok(/\.pp-cc-liens\{display:flex;flex-wrap:wrap;gap:8px/.test(page), "les autres boutons passent à la ligne suivante");
  // Largeur disponible sur un iPhone (390 px) : marges de la page (2 × 16), de la carte (2 × 16) et bordure (2 × 1).
  const dispo = 390 - 2 * 16 - 2 * 16 - 2;
  const btn = /\.pp-btn\{[^}]*font:700 15px[^}]*padding:13px 10px/.test(page);
  assert.ok(btn, "bouton : 15 px, marges internes 10 px");
  const texte = largeurTexte("Appeler · 06 37 35 02 62".length, 15) + 2 * 10 + 2;
  assert.ok(texte <= dispo, `« Appeler · numéro » tient sur une ligne (${Math.round(texte)} ≤ ${dispo} px)`);
});

// ─── 10. Module pur, façade, journal, workflow ───────────────────────────────
test("10. modules purs ; façades ; journal (après l'entrée de la tâche 9) ; workflow", async () => {
  for (const f of ["src/Invest/opportunites/natureVisuel", "src/Invest/opportunites/supports/carteVille"]) {
    const m = sansCommentaires(lire(`${f}.mjs`));
    assert.equal(/supabase|Date\.now|new Date\(|Math\.random|fetch\(|window\.|document\.|import\.meta\.env/.test(m), false, `${f}.mjs : module pur`);
    assert.ok(lire(`${f}.js`).split("\n").includes(`export * from "./${f.split("/").pop()}.mjs";`), `${f}.js : façade`);
  }
  const j = lire("src/Renovation/journalMaj.js");
  const i9 = j.indexOf("analyses par réseau — diffusions"), i = j.indexOf("la mention « Visuel de projection, non contractuel » ne recouvre plus le logo");
  assert.ok(i9 > 0 && i > i9, "après l'entrée de la tâche 9");
  assert.equal(j.slice(i9, i).split("\n  {\n").length, 2, "juste après");
  const e = j.slice(j.lastIndexOf("\n  {\n", i), j.indexOf("\n  },\n", i));
  assert.ok(e.includes('date: "2026-12-15"') && e.includes('type: "amelioration"'));
  assert.equal(/\.mjs|supabase|policy|css|null|px\b/i.test(e), false, "langage métier");
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const ic = JOURNAL_MAJ.findIndex((x) => /contraintes/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2"));
  assert.ok(ic >= 0 && JOURNAL_MAJ.slice(0, ic).every((x) => x.date >= JOURNAL_MAJ[ic].date), "règle de verif-division-contraintes respectée");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iN = j.indexOf("Opportunités : e-mail de confirmation au prospect");
  assert.ok(iC > 0 && iN > iC && !/titre:/.test(j.slice(iC + 40, iN - 200)), "entrée « e-mail de confirmation » toujours juste après « contraintes »");
  const wf = lire(".github/workflows/verifications.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-mention-projection.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(echecs ? 1 : 0);
