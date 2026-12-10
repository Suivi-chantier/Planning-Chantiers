#!/usr/bin/env node
// Vérifie la tâche 4 du projet « Opportunités réseaux sociaux » : le carrousel
// (3 à 6 visuels enchaînés, en PNG et en PDF « document LinkedIn »).
//   1. nombre de visuels selon les données : 2 → non proposé, 3, 6, jamais 7 ;
//   2. aucun visuel vide ; ordre fixe ;
//   3. blocs décochés des « Informations publiées » respectés ;
//   4. chiffres clés identiques à l'image de diffusion (« à confirmer » jamais un chiffre) ;
//   5. plan des lots : rendu de la tâche P1 réutilisé tel quel ;
//   6. mention « Visuel de projection, non contractuel » sur chaque visuel de projection ;
//   7. mention prévisionnelle sur chaque visuel ; 8. filigrane BROUILLON ;
//   9. aucune donnée interdite (données pièges) ;
//  10. noms de fichiers et variantes du registre (aucun nouveau type) ;
//  11. module pur, façade, éditeur, journal, workflow.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-carrousel.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculerOperation } from "../src/Invest/calcul/calculOpportunite.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { construireDonneesPlanLots } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { indicateursProposes } from "../src/Invest/opportunites/supports/indicateursPublics.mjs";
import { construireImage } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construirePlanLots } from "../src/Invest/opportunites/supports/planLots.mjs";
import { FILIGRANE_BROUILLON } from "../src/Invest/opportunites/supports/diffusabilite.mjs";
import {
  modeleCarrousel, disponibiliteCarrousel, construireVisuelCarrousel, construireHtmlCarrousel, FORMATS_CARROUSEL, formatCarrousel,
  nomFichierVisuelCarrousel, nomFichierPdfCarrousel, CARROUSEL_MIN, CARROUSEL_MAX, TYPES_VISUELS, MENTION_PROJECTION,
} from "../src/Invest/opportunites/supports/carrousel.mjs";
import { varianteDe, varianteCarrousel, ligneSupport, TYPES_SUPPORT } from "../src/Invest/opportunites/registre.mjs";
import { cheminSupport } from "../src/Invest/opportunites/supports/fichiersSupports.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ─── Données fictives ────────────────────────────────────────────────────────
const ADRESSE = "7 impasse des Lilas";
const pieges = { adresse: ADRESSE, vendeur: "M. Vendeurfictif", agence: "Agence Piège", prix_negocie: "187 654 €", notes: "Note interne secrète", lien_annonce: "https://annonce.exemple.test/123" };
const lg = (i, type, loyer) => ({ libelle: `Logement ${i}`, type, loyer: `${loyer} €/mois`, aConfirmer: false, nature: "estimé" });
const pubBase = (extra = {}) => ({
  strategie: "Division", reference_bien: "PFI-9999", titre: "Immeuble fictif", accroche: "Quatre logements fictifs", ville: "villefictive-sur-mer", secteur: "Centre",
  localisation: { ville: "villefictive-sur-mer", secteur: "Centre" }, informations: { logements: true, points_forts: true, conseiller: true },
  mentions: [MENTION_PREVISIONNELLE], coordonnees: { nom: "Équipe fictive", telephone: "0100000000", email: "contact@exemple.test", source: "general" },
  validite: { validee: true, jusquau: "2027-01-09", jours: null }, photos: [], indicateurs: [], points_forts: [], logements: [], ...extra,
});
const PHOTO = (n, projection = false) => ({ url: `https://stockage.exemple.test/photo-${n}.jpg`, principale: n === 1, ...(projection ? { projection: true } : {}) });
const INDIC = [
  { cle: "a", libelle: "Rentabilité brute", texte: "8,1 %", nature: "estimé" },
  { cle: "b", libelle: "Cash-flow mensuel", texte: "+212 €/mois", nature: "calculé" },
  { cle: "c", libelle: "Logements après travaux", texte: "4", nature: "estimé" },
  { cle: "d", libelle: "Valeur finale", texte: "246 000 €", nature: "calculé" },
];
const TOTAL = { libelle: "Loyers mensuels estimés", texte: "2 000 €/mois", aConfirmer: false, nature: "calculé" };
// Toutes les données : 6 visuels possibles.
const complet = (extra = {}) => pubBase({
  photos: [PHOTO(1), PHOTO(2), PHOTO(3, true)], indicateurs: INDIC, points_forts: ["Centre-ville", "Bâtiment sain", "Travaux maîtrisés", "Quatre lots"],
  logements: [lg(1, "Studio", 400), lg(2, "T2", 510), lg(3, "T2", 530), lg(4, "T2", 560)], loyers_total: TOTAL, ...extra,
});
const ids = (pub) => modeleCarrousel(pub).visuels.map((v) => v.id);
const visuelsHtml = (html) => html.match(/<div class="pf-car-cadre"[\s\S]*?(?=<div class="pf-car-cadre"|<\/body>)/g) || [];

// Chaîne complète (opportunité → version validée → données publiques), comme l'éditeur.
const E = (valeur, nature = "estime") => ({ valeur, nature });
const lots = [{ type: "Studio", loyer: 400 }, { type: "T2", loyer: 510 }, { type: "T2", loyer: 530 }, { type: "T2", loyer: 560 }];
const entrees = () => ({
  prixAffiche: E(220000, "reel"), prixAcquisition: E(200000), prixFAI: E(false, "reel"), fraisAgence: E(10000, "reel"), tauxNotaire: E(0.08),
  travaux: E(50000), honoraires: E(8000), mobilier: E(5000), raccordements: E(2000), fraisFinanciers: E(1500),
  lots: E(lots), vacancePct: E(5), taxeFonciere: E(1200), assurancePNO: E(300), gestion: E(1000), chargesNonRecuperables: E(400), provisionEntretien: E(500), comptabilite: E(600),
  apport: E(42500), tauxEmprunt: E(4), dureeAnnees: E(20), assuranceEmprunteurPct: E(0.3), prixRevente: E(350000), dureeMois: E(18),
  lotsExistants: E(1, "reel"), lotsProjetes: E(4), surfaceExistante: E(150, "reel"), surfaceProjetee: E(160), surface: E(150, "reel"), valeurPatrimoniale: E(330000),
});
const donnees = () => { const e = entrees(); return { strategie: "division", resultat: calculerOperation(e), entrees: e, bien: { ville: { valeur: "Villefictive", nature: "reel" } } }; };
const bien = { id: "bien-fictif", reference_interne: "PFI-9999", adresse: ADRESSE, ville: "Villefictive", code_postal: "99999", vendeur: pieges.vendeur, agence: pieges.agence, prix_negocie: 187654, notes: pieges.notes };
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe fictive", telephone: "0100000000", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const CHEMINS = ["o/p1.jpg", "o/p2.jpg", "o/r3.jpg"];
const URLS = Object.fromEntries(CHEMINS.map((c, i) => [c, `https://stockage.exemple.test/${i + 1}.jpg`]));
const CONSEILLER = { nom: "Conseiller Fictif", telephone: "0611223344", email: "conseiller@exemple.test", whatsapp: "33611223344", lien_rdv: "https://rdv.exemple.test/x", photo: "", source: "conseiller" };
function chaine(informations) {
  const d = donnees();
  const choisis = indicateursProposes(d).filter((i) => i.selectionnable).slice(0, 6).map((i) => i.cle);
  const photos = CHEMINS.map((chemin, i) => ({ chemin, ordre: i + 1, principale: i === 0, ...(chemin.includes("/r") ? { nature: "projection" } : {}) }));
  const o = {
    id: "11111111-1111-4111-8111-111111111111", reference: "OPP-2026-9999", statut: "validee", strategie: "division", titre: "Immeuble fictif", accroche: "Quatre logements",
    description: "Projet fictif", points_forts: ["A", "B", "C", "D"], risques: ["Délais"], secteur_public: "Villefictive", a_actualiser: false, ecarts: [],
    selection: { photos, presentation: { titre: "Immeuble fictif", accroche: "Quatre logements", points_forts: ["Centre-ville", "Bâtiment sain", "Travaux maîtrisés", "Quatre lots"], indicateurs: choisis, photos: CHEMINS, ...(informations ? { informations } : {}) } },
  };
  const presentation = figerPresentation({ opportunite: o, donnees: d, photos, reglages: REGLAGES, bien });
  const v = { id: "v2", numero: 2, validee_le: "2026-12-10T10:00:00.000Z", valide_jusquau: "2027-01-09", donnees: { ...d, photos, presentation }, donnees_publiques: { coordonnees: CONSEILLER } };
  return construireDonneesPlanLots({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
}

// ─── 1. Nombre de visuels ────────────────────────────────────────────────────
test("1. nombre de visuels selon les données : 2 → non proposé, 3, 6, jamais 7", () => {
  // 2 possibles (chiffres clés + appel à l'action) → non proposé, raison visible, aucun visuel.
  const deux = pubBase({ indicateurs: INDIC });
  const m2 = modeleCarrousel(deux);
  assert.equal(m2.disponible, false);
  assert.equal(m2.visuels.length, 0);
  assert.match(m2.raison, /2 visuels possibles, il en faut au moins 3/);
  assert.ok(m2.raison.includes("Couverture") && m2.raison.includes("Plan des lots") && m2.raison.includes("Points forts"), "chaque visuel manquant est nommé avec sa raison");
  assert.deepEqual(disponibiliteCarrousel(deux), { ok: false, raison: m2.raison, nombre: 0 });
  assert.ok(construireHtmlCarrousel(deux).includes("data-indisponible") && !construireHtmlCarrousel(deux).includes('data-support="carrousel"'));
  // Rien du tout : 1 seul possible (appel à l'action) → non proposé.
  assert.equal(modeleCarrousel(pubBase()).disponible, false);
  // 3 : couverture + chiffres + appel.
  const trois = pubBase({ photos: [PHOTO(1)], indicateurs: INDIC });
  assert.deepEqual(ids(trois), ["couverture", "chiffres", "appel"]);
  assert.equal(disponibiliteCarrousel(trois).ok, true);
  // 6 : tout.
  assert.deepEqual(ids(complet()), ["couverture", "chiffres", "plan", "rendu", "points_forts", "appel"]);
  assert.deepEqual(modeleCarrousel(complet()).visuels.map((v) => v.rang), [1, 2, 3, 4, 5, 6]);
  // Jamais 7, même avec beaucoup de données (6 photos dont 3 rendus, 6 points forts, 6 indicateurs, 12 logements).
  const beaucoup = complet({
    photos: [PHOTO(1, true), PHOTO(2, true), PHOTO(3, true), PHOTO(4), PHOTO(5), PHOTO(6)], indicateurs: [...INDIC, ...INDIC],
    points_forts: ["a", "b", "c", "d", "e", "f", "g", "h"], logements: Array.from({ length: 12 }, (_, i) => lg(i + 1, "T2", 500)),
  });
  const mb = modeleCarrousel(beaucoup);
  assert.equal(mb.visuels.length, CARROUSEL_MAX);
  assert.equal(CARROUSEL_MAX, 6); assert.equal(CARROUSEL_MIN, 3);
  for (const f of FORMATS_CARROUSEL) assert.equal((construireHtmlCarrousel(beaucoup, { format: f.id }).match(/data-rang="\d"/g) || []).length, 6, f.id);
  assert.equal(mb.visuels.filter((v) => v.id === "rendu").length, 1, "un seul visuel de rendu");
  // Chaîne réelle du module (version validée) : 6 visuels.
  assert.deepEqual(ids(chaine()), ["couverture", "chiffres", "plan", "rendu", "points_forts", "appel"]);
});

// ─── 2. Aucun visuel vide ────────────────────────────────────────────────────
test("2. aucun visuel vide : chaque visuel porte sa photo, ses cartes, ses points ou son contact", () => {
  for (const pub of [complet(), pubBase({ photos: [PHOTO(1)], indicateurs: INDIC }), chaine()]) {
    for (const f of FORMATS_CARROUSEL) {
      const m = modeleCarrousel(pub);
      for (const v of m.visuels) {
        const { corps } = construireVisuelCarrousel(v, { pub, format: f.id, total: m.visuels.length });
        assert.ok(corps.includes(`width:${f.largeur}px;height:${f.hauteur}px`));
        if (v.id === "couverture" || v.id === "rendu") assert.ok(/<img class="fond" src="https:\/\/stockage/.test(corps), `${v.id} : photo`);
        if (v.id === "chiffres") assert.ok((corps.match(/<div class="k">/g) || []).length >= 1, "au moins une carte");
        if (v.id === "points_forts") assert.ok((corps.match(/<li>/g) || []).length >= 3, "au moins 3 points");
        if (v.id === "plan") assert.ok((corps.match(/<div class="lot"/g) || []).length >= 1, "au moins une tuile");
        if (v.id === "appel") assert.ok(corps.includes("Recevoir le dossier complet") && corps.includes('class="contact"'));
        assert.equal(/undefined|null|NaN|\[object Object\]/.test(corps.replace(/data:image[^"]*/g, "")), false, `${v.id} : aucun texte vide ou technique`);
      }
    }
  }
  // Un point fort vide ou des indicateurs « à confirmer » ne créent pas de visuel.
  assert.equal(ids(pubBase({ photos: [PHOTO(1)], points_forts: ["", "  ", "x"], indicateurs: [{ libelle: "A", texte: "à confirmer" }] })).includes("points_forts"), false);
  assert.equal(ids(pubBase({ photos: [PHOTO(1)], indicateurs: [{ libelle: "A", texte: "à confirmer" }, { libelle: "B", texte: "12 %", nature: "à confirmer" }] })).includes("chiffres"), false);
  // Photo sans URL utilisable : pas de couverture.
  assert.equal(ids(pubBase({ photos: [{ url: "javascript:alert(1)" }, { url: "" }], indicateurs: INDIC })).includes("couverture"), false);
  // Couverture seul rendu : pas répété en « rendu après travaux ».
  assert.deepEqual(ids(complet({ photos: [PHOTO(1, true), PHOTO(2)] })), ["couverture", "chiffres", "plan", "points_forts", "appel"]);
  // Couverture réelle + rendu : le rendu est une autre photo que la couverture.
  const m = modeleCarrousel(complet());
  assert.notEqual(m.visuels.find((v) => v.id === "rendu").photo.url, m.visuels.find((v) => v.id === "couverture").photo.url);
  assert.deepEqual(TYPES_VISUELS.map((t) => t.id), ["couverture", "chiffres", "plan", "rendu", "points_forts", "appel"]);
});

// ─── 3. Blocs décochés ───────────────────────────────────────────────────────
test("3. blocs décochés des « Informations publiées » respectés (points forts, logements, carte du conseiller)", () => {
  const sansPF = chaine({ points_forts: false });
  assert.equal(ids(sansPF).includes("points_forts"), false);
  assert.ok(modeleCarrousel(sansPF).absents.some((a) => a.id === "points_forts" && /décoché/.test(a.raison)));
  assert.equal(construireHtmlCarrousel(sansPF).includes("Bâtiment sain"), false, "aucun point fort publié");
  // Même avec des points forts présents dans l'objet, un bloc décoché l'emporte.
  assert.equal(ids(complet({ informations: { points_forts: false, logements: true } })).includes("points_forts"), false);
  const sansLog = chaine({ logements: false });
  assert.equal(ids(sansLog).includes("plan"), false);
  assert.equal(/\d+ €\/mois<small>loyer/.test(construireHtmlCarrousel(sansLog)), false, "aucun loyer publié");
  assert.equal(ids(complet({ informations: { logements: false, points_forts: true } })).includes("plan"), false);
  // Carte du conseiller décochée : coordonnées générales, jamais le conseiller.
  const avec = construireHtmlCarrousel(chaine());
  assert.ok(avec.includes("Conseiller Fictif") && avec.includes('data-contact="conseiller"') && avec.includes("06 11 22 33 44"));
  const sansC = construireHtmlCarrousel(chaine({ conseiller: false }));
  assert.equal(/Conseiller Fictif|06 11 22 33 44|conseiller@exemple/.test(sansC), false);
  assert.ok(sansC.includes('data-contact="general"') && sansC.includes("Équipe fictive"));
  // Tout décoché sauf l'obligatoire : couverture + chiffres + rendu + appel = 4.
  assert.deepEqual(ids(chaine({ points_forts: false, logements: false, financement: false, projet: false, conseiller: false, carte_ville: false })), ["couverture", "chiffres", "rendu", "appel"]);
});

// ─── 4. Chiffres clés = image de diffusion ───────────────────────────────────
test("4. chiffres clés : mêmes indicateurs, mêmes textes que l'image de diffusion (aucun recalcul)", () => {
  const cartes = (html) => [...html.matchAll(/<div class="k"><b>([^<]*)<\/b><i>([^<]*)<\/i>/g)].map((x) => [x[1], x[2]]);
  for (const pub of [chaine(), complet()]) {
    const image = cartes(construireImage(pub).corps);
    const m = modeleCarrousel(pub);
    const v = m.visuels.find((x) => x.id === "chiffres");
    for (const f of FORMATS_CARROUSEL) assert.deepEqual(cartes(construireVisuelCarrousel(v, { pub, format: f.id }).corps), image, `format ${f.id}`);
    assert.ok(image.length >= 4);
  }
  // Texte fourni repris tel quel (preuve qu'aucun chiffre n'est recalculé) ; « à confirmer » écarté comme dans l'image.
  const pub = pubBase({ photos: [PHOTO(1)], indicateurs: [{ libelle: "Valeur", texte: "9 999 999 €", nature: "estimé" }, { libelle: "Marge", texte: "à confirmer", nature: null }] });
  const html = construireHtmlCarrousel(pub);
  assert.ok(html.includes("9 999 999 €"));
  const chiffres = visuelsHtml(html).find((h) => h.includes('data-visuel="chiffres"'));
  assert.equal(chiffres.includes("à confirmer") || chiffres.includes(">Marge<"), false, "« à confirmer » jamais affiché comme un chiffre");
  const src = sansCommentaires(lire("src/Invest/opportunites/supports/carrousel.mjs"));
  assert.equal(/parseFloat|parseInt|Number\(\s*\w+\.(texte|valeur|loyer)|\.valeur\b/.test(src), false, "aucun calcul sur les chiffres");
  assert.ok(src.includes('indicateursDuFormat(p, "portrait")'), "même sélection que l'image de diffusion");
});

// ─── 5. Plan des lots réutilisé ──────────────────────────────────────────────
test("5. plan des lots : rendu de la tâche P1 réutilisé tel quel", () => {
  const pub = chaine();
  const v = modeleCarrousel(pub).visuels.find((x) => x.id === "plan");
  for (const f of FORMATS_CARROUSEL) {
    const r = construireVisuelCarrousel(v, { pub, format: f.id });
    const p1 = construirePlanLots({ ...pub, photos: [] }, { format: f.id });
    assert.equal(r.css, p1.css);
    assert.equal(r.corps.replace(` data-visuel="plan" data-rang="${v.rang}"`, ""), p1.corps, "même HTML que le plan des lots");
    assert.equal((r.corps.match(/<div class="lot"/g) || []).length, 4);
    assert.ok(r.corps.includes("2 000 €/mois"), "total lu dans le moteur");
  }
});

// ─── 6. Mention de projection ────────────────────────────────────────────────
test("6. « Visuel de projection, non contractuel » incrustée sur chaque visuel de projection, et seulement là", () => {
  assert.equal(MENTION_PROJECTION, "Visuel de projection, non contractuel");
  const visuels = visuelsHtml(construireHtmlCarrousel(complet()));
  const de = (id) => visuels.find((h) => h.includes(`data-visuel="${id}"`));
  assert.equal(de("couverture").includes(MENTION_PROJECTION), false, "couverture réelle : pas de mention");
  assert.ok(de("rendu").includes(MENTION_PROJECTION) && de("rendu").includes('data-nature="projection"'), "rendu : mention incrustée");
  // Couverture projection (règle P2b) : mention incrustée, lisible.
  for (const f of FORMATS_CARROUSEL) {
    const v2 = visuelsHtml(construireHtmlCarrousel(complet({ photos: [PHOTO(1, true), PHOTO(2), PHOTO(3, true)] }), { format: f.id }));
    const couv = v2.find((h) => h.includes('data-visuel="couverture"'));
    assert.ok(couv.includes(`<b class="pj-m pj-plein" data-nature="projection">${MENTION_PROJECTION}</b>`), f.id);
    assert.ok(v2.find((h) => h.includes('data-visuel="rendu"')).includes(MENTION_PROJECTION));
  }
  const css = construireVisuelCarrousel({ id: "couverture", rang: 1, photo: PHOTO(1, true) }, { pub: complet() }).css;
  assert.match(css, /\.pj-plein\{[^}]*font-size:(2[0-9]|[3-9]\d)px/, "mention en 20 px ou plus");
  // Option inconnue (tentative de retrait) ignorée.
  const v = modeleCarrousel(complet()).visuels.find((x) => x.id === "rendu");
  assert.ok(construireVisuelCarrousel(v, { pub: complet(), sansMention: true, mention: false }).corps.includes(MENTION_PROJECTION));
});

// ─── 7. Mention prévisionnelle ───────────────────────────────────────────────
test("7. mention prévisionnelle en entier sur chaque visuel, même absente des données", () => {
  for (const mentions of [[MENTION_PREVISIONNELLE, "Mention complémentaire fictive."], [], undefined]) {
    for (const f of FORMATS_CARROUSEL) {
      const visuels = visuelsHtml(construireHtmlCarrousel(complet({ mentions }), { format: f.id }));
      assert.equal(visuels.length, 6);
      for (const h of visuels) assert.ok(h.includes(MENTION_PREVISIONNELLE), `${f.id} : ${(/data-visuel="(\w+)"/.exec(h) || [])[1]}`);
      const dernier = visuels[visuels.length - 1];
      assert.ok(dernier.includes('data-visuel="appel"'), "le dernier visuel est l'appel à l'action");
      if (mentions?.length === 2) assert.ok(dernier.includes("Mention complémentaire fictive."), "mentions complètes sur le dernier");
    }
  }
  const appel = visuelsHtml(construireHtmlCarrousel(complet())).find((h) => h.includes('data-visuel="appel"'));
  assert.ok(appel.includes("Valable jusqu&#39;au 09/01/2027") && appel.includes("Adresse communiquée aux investisseurs qualifiés"));
});

// ─── 8. Filigrane ────────────────────────────────────────────────────────────
test("8. filigrane « BROUILLON — non diffusable » sur chaque visuel si non diffusable, absent sinon", () => {
  for (const f of FORMATS_CARROUSEL) {
    const visuels = visuelsHtml(construireHtmlCarrousel(complet(), { format: f.id, filigrane: FILIGRANE_BROUILLON }));
    assert.equal(visuels.length, 6);
    for (const h of visuels) assert.ok(h.includes(`<div class="fil" aria-hidden="true"><span>${FILIGRANE_BROUILLON}</span></div>`));
    assert.equal(construireHtmlCarrousel(complet(), { format: f.id }).includes('class="fil"'), false);
  }
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("construireHtmlCarrousel(pubPlan, { logoUrl, filigrane, format: fCar.id })"), "aperçu avec le filigrane de diffusabilité");
  assert.ok(ed.includes("genererImagePng(donnees, {\n        logoUrl, filigrane, format,"), "PNG avec le même filigrane");
});

// ─── 9. Données interdites ───────────────────────────────────────────────────
test("9. aucune adresse, aucun vendeur, aucune agence, aucun prix négocié, aucune note (données pièges)", () => {
  const interdit = new RegExp([ADRESSE, "impasse", "Lilas", "99999", pieges.vendeur, pieges.agence, "187 654", "187654", pieges.notes, "annonce.exemple"].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"));
  // Pièges glissés partout dans l'objet public : jamais lus.
  const piege = complet({ ...pieges, bien: { ...pieges }, coordonnees: { ...complet().coordonnees, ...pieges }, logements: complet().logements.map((l) => ({ ...l, ...pieges })), photos: complet().photos.map((p) => ({ ...p, ...pieges })), indicateurs: INDIC.map((i) => ({ ...i, ...pieges })) });
  for (const f of FORMATS_CARROUSEL) {
    assert.equal(interdit.test(construireHtmlCarrousel(piege, { format: f.id })), false, f.id);
    assert.equal(interdit.test(construireHtmlCarrousel(chaine(), { format: f.id })), false, `chaîne réelle, ${f.id}`);
  }
  // Ville mise en forme (majusculesCommune), jamais l'adresse.
  assert.ok(construireHtmlCarrousel(complet()).includes("Villefictive-sur-Mer"));
  assert.ok(construireHtmlCarrousel(chaine()).includes("PFI-9999"), "référence du bien");
});

// ─── 10. Fichiers et registre ────────────────────────────────────────────────
test("10. noms de fichiers et variantes : carrousel-1…6, PDF ; types existants (image, fiche), aucun nouveau type", () => {
  assert.deepEqual(FORMATS_CARROUSEL.map((f) => [f.id, f.largeur, f.hauteur]), [["portrait", 1080, 1350], ["carre", 1080, 1080]]);
  assert.equal(formatCarrousel("story").id, "portrait");
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => nomFichierVisuelCarrousel("OPP-2026-0003", "portrait", r)), [1, 2, 3, 4, 5, 6].map((r) => `OPP-2026-0003-carrousel-${r}.png`));
  assert.equal(nomFichierVisuelCarrousel("OPP-2026-0003", "carre", 2), "OPP-2026-0003-carrousel-carre-2.png");
  assert.equal(nomFichierPdfCarrousel("OPP-2026-0003", "portrait"), "OPP-2026-0003-carrousel.pdf");
  assert.equal(nomFichierPdfCarrousel("OPP-2026-0003", "carre"), "OPP-2026-0003-carrousel-carre.pdf");
  assert.equal(varianteDe("image", { formatImage: "portrait", carrousel: 1 }), "carrousel-1");
  assert.equal(varianteDe("image", { formatImage: "carre", carrousel: 6 }), "carrousel-carre-6");
  assert.equal(varianteDe("fiche", { formatImage: "portrait", carrousel: "pdf" }), "carrousel-pdf");
  assert.equal(varianteDe("fiche", { formatImage: "carre", carrousel: "pdf" }), "carrousel-carre-pdf");
  assert.equal(varianteCarrousel("portrait", 7), null, "jamais de 7e visuel au registre");
  assert.equal(varianteCarrousel("portrait", 0), null);
  // Variantes existantes inchangées.
  assert.deepEqual(["portrait", "story", "carre", "paysage"].map((f) => varianteDe("image", { formatImage: f })), ["A", "A-story", "A-carre", "A-paysage"]);
  assert.equal(varianteDe("image", { formatImage: "carre", planLots: true }), "plan-lots-carre");
  assert.equal(varianteDe("fiche", { varianteFiche: "C" }), "C");
  assert.equal(varianteDe("fiche", {}), "A");
  assert.deepEqual([...TYPES_SUPPORT], ["fiche", "image", "memorandum", "texte"], "aucun nouveau type (contrainte en base inchangée)");
  const O = "11111111-1111-4111-8111-111111111111", S = "22222222-2222-4222-8222-222222222222";
  const img = ligneSupport({ opportunite: { id: O }, version: { id: "v" }, type: "image", variante: varianteDe("image", { formatImage: "portrait", carrousel: 3 }), diffusable: true, chemin: `${O}/supports/${S}.png` });
  assert.equal(img.ok, true); assert.equal(img.ligne.type, "image"); assert.equal(img.ligne.variante, "carrousel-3");
  const pdf = ligneSupport({ opportunite: { id: O }, version: { id: "v" }, type: "fiche", variante: varianteDe("fiche", { formatImage: "portrait", carrousel: "pdf" }), diffusable: true, chemin: cheminSupport(O, S, "fiche") });
  assert.equal(pdf.ok, true); assert.equal(pdf.ligne.type, "fiche"); assert.ok(pdf.ligne.chemin.endsWith(".pdf"), "fichier figé en .pdf");
  assert.equal(ligneSupport({ opportunite: { id: O }, version: { id: "v" }, type: "image", variante: varianteCarrousel("portrait", 7), diffusable: false }).ok, false);
  // Dimensions exactes de chaque visuel.
  for (const f of FORMATS_CARROUSEL) for (const v of modeleCarrousel(complet()).visuels) {
    const r = construireVisuelCarrousel(v, { pub: complet(), format: f.id });
    assert.deepEqual([r.largeur, r.hauteur], [f.largeur, f.hauteur]);
  }
});

// ─── 11. Branchements ────────────────────────────────────────────────────────
test("11. module pur ; façade ; éditeur, PNG, PDF et registre ; journal ; workflow", () => {
  const mod = sansCommentaires(lire("src/Invest/opportunites/supports/carrousel.mjs"));
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|import\.meta|process\.env/.test(mod), false);
  assert.equal(lire("src/Invest/opportunites/supports/carrousel.js").trim(), 'export * from "./carrousel.mjs";');
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("disabled={!modeleCar.disponible}") && ed.includes("const carrouselActif = carrousel && modeleCar.disponible;"), "bouton grisé si non proposé");
  assert.ok(ed.includes("{modeleCar.raison}") && ed.includes(">Carrousel</button>"), "raison affichée");
  assert.ok(ed.includes('noter("image", varianteDe("image", { formatImage: format, carrousel: visuel.rang })'), "chaque visuel au registre comme une image");
  assert.ok(ed.includes('noter("fiche", varianteDe("fiche", { formatImage: format, carrousel: "pdf" })'), "PDF au registre");
  assert.ok(ed.includes("nomFichierVisuelCarrousel(opp.reference, format, visuel.rang)") && ed.includes("genererPdfCarrousel(r.images.map((i) => i.blob)"));
  const pdfJs = lire("src/Invest/opportunites/supports/carrouselPdf.js");
  assert.ok(pdfJs.includes('import("html2pdf.js")') && pdfJs.includes('addImage(await enDataUrl(image), "PNG", 0, 0, L, H, undefined, "FAST")'), "même bibliothèque PDF, une page par visuel");
  const png = lire("src/Invest/opportunites/supports/imagePng.js");
  assert.ok(png.includes("construire = construireImage") && png.includes("construire(donnees, { logoUrl, filigrane, format })"), "PNG : chemin des images inchangé");
  for (const f of ["src/Invest/opportunites/pagePublique.mjs", "src/PagePublique/PageOpportunitePublique.jsx", "src/Invest/opportunites/supports/ficheCommerciale.mjs", "src/Invest/opportunites/supports/memorandum.mjs"]) {
    assert.equal(/carrousel/i.test(lire(f)), false, `${f} : pas de carrousel (aucune surface publique modifiée)`);
  }
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iP2c = j.indexOf("Opportunités : la mention « non contractuel » écrite dans l'aperçu du lien"), iT = j.indexOf("nouveau support « Carrousel »");
  assert.ok(iC > 0 && iP2c > iC && iT > iP2c, "entrée après l'entrée P2c, elle-même après « contraintes »");
  assert.equal(j.slice(iP2c, iT).split("\n  {\n").length, 2, "juste après l'entrée P2c");
  const debut = j.lastIndexOf("\n  {\n", iT);
  assert.ok(j.slice(debut, iT).includes('date: "2026-12-10"') && j.slice(debut, iT).includes('type: "nouveaute"'));
  const wf = lire(".github/workflows/verify-invest-opportunites-carrousel.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-carrousel.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
