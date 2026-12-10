#!/usr/bin/env node
// Vérifie la tâche P1 du projet « Opportunités réseaux sociaux » (étape 2,
// « Visuels de projection ») : le plan de répartition des lots.
//   1. une tuile par logement, jamais une de plus ni de moins ;
//   2. aucune surface ni aucun étage inventé (« surface à confirmer ») ;
//   3. tuiles proportionnelles à la surface quand TOUS les logements en ont une ;
//   4. regroupement par niveau quand TOUS les logements en ont un ;
//   5. mentions incrustées et non retirables ;
//   6. récapitulatif juste, total des loyers LU dans le résultat du moteur ;
//   7. « à confirmer » jamais présenté comme un chiffre ;
//   8. « Logements et loyers » décoché, ou aucun logement → non proposé ;
//   9. aucune adresse ; formats et variantes du registre ; branchements.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-plan-lots.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculerOperation } from "../src/Invest/calcul/calculOpportunite.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { construireDonneesPubliques, construireDonneesPlanLots } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import {
  construirePlanLots, construireHtmlPlanLots, modelePlanLots, disponibilitePlanLots, FORMATS_PLAN_LOTS, formatPlanLots, nomFichierPlanLots,
  typologiesPlan, MENTION_PLAN, MENTION_PROJECTION, SURFACE_A_CONFIRMER, LOYER_A_CONFIRMER, TITRE_BLOC_UNIQUE, RAISON_LOGEMENTS_DECOCHES, RAISON_AUCUN_LOGEMENT,
} from "../src/Invest/opportunites/supports/planLots.mjs";
import { varianteDe, VARIANTES_PLAN_LOTS, ligneSupport } from "../src/Invest/opportunites/registre.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ─── Données fictives ────────────────────────────────────────────────────────
const ADRESSE = "7 impasse des Lilas";
const pubBase = (extra = {}) => ({
  strategie: "Division", reference_bien: "PFI-9999", titre: "Immeuble fictif", ville: "Villefictive", secteur: "Centre",
  localisation: { ville: "Villefictive", secteur: "Centre" }, informations: { logements: true },
  mentions: [MENTION_PREVISIONNELLE], coordonnees: { nom: "Équipe fictive", telephone: "0100000000", source: "general" },
  validite: { validee: true, jusquau: "2027-01-09", jours: null }, photos: [], ...extra,
});
const lg = (i, type, loyer, extra = {}) => ({ libelle: `Logement ${i}`, type, loyer: loyer ? `${loyer} €/mois` : "à confirmer", aConfirmer: !loyer, nature: loyer ? "estimé" : null, ...extra });
// Même forme que la vraie version (type + loyer, sans surface ni étage), valeurs fictives.
const quatre = () => [lg(1, "Studio", 400), lg(2, "T2", 510), lg(3, "T2", 530), lg(4, "T2", 560)];
const totalDe = (texte) => ({ libelle: "Loyers mensuels estimés", texte, aConfirmer: false, nature: "calculé" });
const nbTuiles = (html) => (html.match(/<div class="lot"/g) || []).length;
const tuilesHtml = (html) => html.match(/<div class="lot"[\s\S]*?<\/div><\/div>/g) || [];
const zonePlan = (html) => html.slice(html.indexOf('<div class="plan"'), html.indexOf('<div class="recap"'));

// Chaîne complète (opportunité → version validée → données du plan), comme l'éditeur.
const E = (valeur, nature = "estime") => ({ valeur, nature });
const lots = [{ type: "Studio", loyer: 400 }, { type: "T2", loyer: 510 }, { type: "T2", loyer: 530 }, { type: "T2", loyer: 560 }];
const entrees = (ls = lots) => ({
  prixAffiche: E(220000, "reel"), prixAcquisition: E(200000), prixFAI: E(false, "reel"), fraisAgence: E(10000, "reel"), tauxNotaire: E(0.08),
  travaux: E(50000), honoraires: E(8000), mobilier: E(5000), raccordements: E(2000), fraisFinanciers: E(1500),
  lots: E(ls), vacancePct: E(5), taxeFonciere: E(1200), assurancePNO: E(300), gestion: E(1000), chargesNonRecuperables: E(400), provisionEntretien: E(500), comptabilite: E(600),
  apport: E(42500), tauxEmprunt: E(4), dureeAnnees: E(20), assuranceEmprunteurPct: E(0.3), prixRevente: E(350000), dureeMois: E(18),
  lotsExistants: E(1, "reel"), lotsProjetes: E(4), surfaceExistante: E(150, "reel"), surfaceProjetee: E(160), surface: E(150, "reel"), valeurPatrimoniale: E(330000),
});
const donnees = (ls) => { const e = entrees(ls); return { strategie: "division", resultat: calculerOperation(e), entrees: e, bien: { ville: { valeur: "Villefictive", nature: "reel" } } }; };
const bien = { id: "bien-fictif", reference_interne: "PFI-9999", adresse: ADRESSE, ville: "Villefictive", code_postal: "99999" };
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe fictive", telephone: "0100000000", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (informations) => ({
  id: "11111111-1111-4111-8111-111111111111", reference: "OPP-2026-9999", statut: "validee", strategie: "division", titre: "Immeuble fictif", accroche: "Quatre logements",
  description: "Projet fictif", points_forts: ["A", "B", "C"], risques: ["Délais"], secteur_public: "Villefictive", a_actualiser: false, ecarts: [],
  selection: { photos: [], presentation: { titre: "Immeuble fictif", accroche: "Quatre logements", points_forts: ["A", "B", "C"], indicateurs: [], ...(informations ? { informations } : {}) } },
});
function chaine(informations, ls) {
  const o = opp(informations);
  const d = donnees(ls);
  const presentation = figerPresentation({ opportunite: o, donnees: d, photos: [], reglages: REGLAGES, bien });
  const v = { id: "v2", numero: 2, validee_le: "2026-12-10T10:00:00.000Z", valide_jusquau: "2027-01-09", donnees: { ...d, photos: [], presentation }, donnees_publiques: { coordonnees: REGLAGES.coordonnees } };
  return { o, v, d, pub: construireDonneesPlanLots({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: {} }) };
}

// ─── 1. Une tuile par logement ───────────────────────────────────────────────
test("1. nombre de tuiles = nombre de logements (1 à 14 logements, portrait et carré)", () => {
  for (const n of [1, 2, 3, 4, 5, 7, 9, 12, 14]) {
    const logements = Array.from({ length: n }, (_, i) => lg(i + 1, i % 3 ? "T2" : "Studio", 400 + i));
    for (const format of ["portrait", "carre"]) {
      const html = construireHtmlPlanLots(pubBase({ logements }), { format });
      assert.equal(nbTuiles(html), n, `${n} logements, ${format}`);
      for (let i = 1; i <= n; i++) assert.equal((html.match(new RegExp(`data-lot="${i}"`, "g")) || []).length, 1, `tuile ${i} unique`);
    }
  }
  // Chaîne réelle du module : 4 lots dans la version → 4 tuiles.
  const { pub } = chaine();
  assert.equal(pub.logements.length, 4);
  assert.equal(nbTuiles(construireHtmlPlanLots(pub)), 4);
});

// ─── 2. Rien d'inventé ───────────────────────────────────────────────────────
test("2. sans surface ni étage : « surface à confirmer » sur chaque tuile, aucun m², aucun niveau, un seul bloc", () => {
  const { pub } = chaine();
  for (const l of pub.logements) assert.deepEqual(Object.keys(l).sort(), ["aConfirmer", "libelle", "loyer", "nature", "type"], "liste blanche des logements inchangée");
  for (const format of ["portrait", "carre"]) {
    const html = construireHtmlPlanLots(pub, { format });
    const tuiles = tuilesHtml(html);
    assert.equal(tuiles.length, 4);
    for (const t of tuiles) { assert.ok(t.includes(SURFACE_A_CONFIRMER), "surface à confirmer"); assert.equal(/m²|data-surface/.test(t), false, "aucune surface"); }
    assert.equal(/m²/.test(zonePlan(html)), false, "aucune surface dans le plan");
    assert.equal(/data-niveau|>RDC<|>R\+\d/.test(html), false, "aucun étage");
    assert.ok(html.includes(`data-groupe="${TITRE_BLOC_UNIQUE}"`) && html.includes('data-mode="schematique"') && html.includes('data-regroupement="bloc"'));
  }
  // Une seule surface connue : affichée pour ce logement seulement, plan schématique (pas de proportion partielle).
  const m = modelePlanLots(pubBase({ logements: [lg(1, "T2", 500, { surface: 41 }), lg(2, "T2", 520)] }));
  assert.equal(m.proportionnel, false);
  assert.deepEqual(m.tuiles.map((t) => t.surfaceTexte), ["41 m²", SURFACE_A_CONFIRMER]);
  // Valeurs non numériques ou nulles : jamais reprises comme surface.
  for (const s of [0, -5, "45", null, NaN, Infinity]) assert.equal(modelePlanLots(pubBase({ logements: [lg(1, "T2", 500, { surface: s })] })).tuiles[0].surface, null, String(s));
});

// ─── 3. Proportions ──────────────────────────────────────────────────────────
test("3. toutes les surfaces connues : tuiles proportionnelles (largeur de ligne et part de chaque tuile)", () => {
  const logements = [lg(1, "T4", 900, { surface: 134 }), lg(2, "Studio", 380, { surface: 27 }), lg(3, "T2", 490, { surface: 40 }), lg(4, "T2", 490, { surface: 36 })];
  const html = construireHtmlPlanLots(pubBase({ logements }));
  assert.ok(html.includes('data-mode="proportionnel"'));
  for (const l of logements) assert.ok(html.includes(`data-surface="${l.surface}" style="flex:${l.surface} 1 0"`), `tuile de ${l.surface} m²`);
  for (const l of logements) assert.ok(html.includes(`${l.surface} m²`));
  // 4 logements → 2 lignes de 2 : largeur de chaque ligne = somme de ses surfaces / plus grande somme.
  const rangs = [...html.matchAll(/data-surface-rang="(\d+(?:\.\d+)?)" style="width:([\d.]+)%"/g)].map((x) => [Number(x[1]), Number(x[2])]);
  assert.equal(rangs.length, 2);
  const max = Math.max(...rangs.map((r) => r[0]));
  for (const [s, w] of rangs) assert.ok(Math.abs(w - (s / max) * 100) < 0.01, `ligne ${s} m² → ${w} %`);
  assert.deepEqual(rangs.map((r) => r[0]).sort((a, b) => a - b), [76, 161]);
});

// ─── 4. Étages ───────────────────────────────────────────────────────────────
test("4. tous les étages connus : regroupement par niveau, le plus haut en haut ; un étage manquant → un seul bloc", () => {
  const logements = [lg(1, "T4", 900, { niveau: "RDC" }), lg(2, "Studio", 380, { niveau: "R+1" }), lg(3, "T2", 490, { niveau: "R+1" }), lg(4, "T2", 490, { niveau: "R+2" })];
  const m = modelePlanLots(pubBase({ logements }));
  assert.equal(m.parNiveau, true);
  assert.deepEqual(m.groupes.map((g) => [g.titre, g.tuiles.map((t) => t.index + 1)]), [["R+2", [4]], ["R+1", [2, 3]], ["RDC", [1]]]);
  const html = construireHtmlPlanLots(pubBase({ logements }), { format: "carre" });
  assert.ok(html.includes('data-regroupement="niveaux"'));
  assert.ok(html.indexOf('data-niveau="R+2"') < html.indexOf('data-niveau="R+1"') && html.indexOf('data-niveau="R+1"') < html.indexOf('data-niveau="RDC"'));
  assert.equal(nbTuiles(html), 4);
  // Étages en nombre (0 = RDC).
  assert.deepEqual(modelePlanLots(pubBase({ logements: [lg(1, "T2", 500, { etage: 0 }), lg(2, "T2", 500, { etage: 1 })] })).groupes.map((g) => g.titre), ["R+1", "RDC"]);
  // Un logement sans étage : aucun niveau supposé, un seul bloc.
  const partiel = modelePlanLots(pubBase({ logements: [lg(1, "T2", 500, { niveau: "RDC" }), lg(2, "T2", 500)] }));
  assert.equal(partiel.parNiveau, false);
  assert.deepEqual(partiel.groupes.map((g) => g.titre), [TITRE_BLOC_UNIQUE]);
});

// ─── 5. Mentions ─────────────────────────────────────────────────────────────
test("5. mentions incrustées et non retirables : plan indicatif, projection, prévisionnelle", () => {
  for (const pub of [pubBase({ logements: quatre() }), pubBase({ logements: quatre(), mentions: [] }), pubBase({ logements: quatre(), mentions: undefined })]) {
    for (const format of ["portrait", "carre"]) {
      // Une option inconnue (tentative de retrait) est ignorée.
      const html = construireHtmlPlanLots(pub, { format, mentions: false, mention: false, sansMention: true });
      assert.ok(html.includes(MENTION_PLAN) && MENTION_PLAN === "Plan indicatif, surfaces estimées");
      assert.ok(html.includes(MENTION_PROJECTION) && MENTION_PROJECTION === "Visuel de projection, non contractuel");
      assert.ok(html.includes(MENTION_PREVISIONNELLE), "mention prévisionnelle en entier");
      assert.ok(zonePlan(html).includes(MENTION_PLAN) && zonePlan(html).includes(MENTION_PROJECTION), "incrustée dans le plan lui-même");
    }
  }
});

// ─── 6. Récapitulatif ────────────────────────────────────────────────────────
test("6. récapitulatif : nombre, typologies, total LU dans le résultat du moteur (aucune addition)", () => {
  const { pub, d } = chaine();
  assert.equal(d.resultat.exploitation.loyersMensuels.valeur, 2000, "fixture : 400 + 510 + 530 + 560 calculé par le moteur");
  assert.deepEqual({ texte: pub.loyers_total.texte, aConfirmer: pub.loyers_total.aConfirmer }, { texte: "2 000 €/mois", aConfirmer: false });
  const m = modelePlanLots(pub);
  assert.deepEqual([m.recap.nombreTexte, m.recap.typologies, m.recap.loyerTotal], ["4 logements", "1 Studio · 3 T2", "2 000 €/mois"]);
  const html = construireHtmlPlanLots(pub);
  assert.ok(html.includes("<b>4 logements</b>") && html.includes("1 Studio · 3 T2") && html.includes("<b>2 000 €/mois</b>"));
  // Preuve qu'aucun total n'est recalculé ici : le total affiché est celui fourni, même s'il diffère de la somme.
  assert.equal(modelePlanLots(pubBase({ logements: quatre(), loyers_total: totalDe("9 999 €/mois") })).recap.loyerTotal, "9 999 €/mois");
  // Aucun total fourni → « à confirmer », jamais une somme.
  assert.equal(modelePlanLots(pubBase({ logements: quatre() })).recap.loyerTotal, "à confirmer");
  const src = sansCommentaires(lire("src/Invest/opportunites/supports/planLots.mjs"));
  assert.equal(/parseFloat|parseInt|Number\(\s*\w+\.loyer|loyer\w*\s*\+/.test(src), false, "aucun calcul sur les loyers dans le module");
  // Typologies : Studio, T1, T2… puis les autres ; « 1 logement » au singulier.
  assert.equal(typologiesPlan([{ type: "T3" }, { type: "T2" }, { type: "Studio" }, { type: "T2" }, { type: "Local" }]), "1 Studio · 2 T2 · 1 T3 · 1 Local");
  assert.equal(modelePlanLots(pubBase({ logements: [lg(1, "T2", 500)], loyers_total: totalDe("500 €/mois") })).recap.nombreTexte, "1 logement");
});

// ─── 7. « à confirmer » ──────────────────────────────────────────────────────
test("7. « à confirmer » n'est jamais présenté comme un chiffre (tuile et total)", () => {
  const logements = [lg(1, "T2", 500), lg(2, "T2", null)];
  // Même si un total était fourni, un loyer manquant le rend « à confirmer ».
  for (const total of [totalDe("1 000 €/mois"), { texte: "à confirmer", aConfirmer: true, nature: null }, null]) {
    const html = construireHtmlPlanLots(pubBase({ logements, loyers_total: total }));
    const t2 = tuilesHtml(html)[1];
    assert.ok(t2.includes(LOYER_A_CONFIRMER) && !/\d+\s*€/.test(t2), "tuile : pas de chiffre");
    const recap = html.slice(html.indexOf("data-loyer-total"), html.indexOf("</div>", html.indexOf("data-loyer-total")));
    assert.ok(recap.includes("à confirmer") && !/\d/.test(recap), "total : pas de chiffre");
  }
  // Chaîne réelle : un loyer absent dans la version → moteur « à confirmer » → plan « à confirmer ».
  const { pub } = chaine(undefined, [{ type: "T2", loyer: 500 }, { type: "T2", loyer: null }]);
  assert.equal(pub.loyers_total.aConfirmer, true);
  assert.equal(modelePlanLots(pub).recap.loyerTotal, "à confirmer");
  // Loyer à 0 : « à confirmer » sur la tuile ; le total n'est alors jamais affiché comme un chiffre.
  const { pub: zero } = chaine(undefined, [{ type: "T2", loyer: 500 }, { type: "T2", loyer: 0 }]);
  assert.equal(zero.logements[1].aConfirmer, true);
  assert.equal(modelePlanLots(zero).recap.loyerTotal, "à confirmer");
  // Un texte de loyer sans chiffre n'est jamais tenu pour connu.
  assert.equal(modelePlanLots(pubBase({ logements: [{ libelle: "Logement 1", type: "T2", loyer: "à confirmer", aConfirmer: false }] })).tuiles[0].loyerConnu, false);
});

// ─── 8. Non proposé ──────────────────────────────────────────────────────────
test("8. « Logements et loyers » décoché, ou aucun logement → non proposé, avec la raison", () => {
  const { pub: sans } = chaine({ logements: false });
  assert.deepEqual(sans.logements, []);
  assert.equal(sans.loyers_total, null, "aucun total quand les logements ne sont pas publiés");
  assert.deepEqual(disponibilitePlanLots(sans), { ok: false, raison: RAISON_LOGEMENTS_DECOCHES });
  assert.equal(nbTuiles(construireHtmlPlanLots(sans)), 0);
  assert.equal(/\d+\s*€/.test(construireHtmlPlanLots(sans)), false, "aucun loyer publié");
  assert.deepEqual(disponibilitePlanLots(pubBase({ logements: quatre(), informations: { logements: false } })).ok, false, "décoché l'emporte");
  const { pub: zero } = chaine(undefined, []);
  assert.deepEqual(disponibilitePlanLots(zero), { ok: false, raison: RAISON_AUCUN_LOGEMENT });
  assert.equal(nbTuiles(construireHtmlPlanLots(zero)), 0);
  assert.deepEqual(disponibilitePlanLots(chaine().pub), { ok: true, raison: null });
  // Éditeur : bouton grisé avec la raison ; plan actif seulement si disponible.
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("disabled={!dispoPlan.ok}") && ed.includes("const planActif = planLots && dispoPlan.ok;"));
  assert.ok(ed.includes("Plan des lots indisponible : {dispoPlan.raison}"));
});

// ─── 9. Aucune adresse ───────────────────────────────────────────────────────
test("9. aucune adresse (ni rue, ni code postal) ; en-tête : titre, ville, référence", () => {
  const { pub } = chaine();
  for (const format of ["portrait", "carre"]) {
    const html = construireHtmlPlanLots(pub, { format });
    assert.equal(html.includes(ADRESSE) || /impasse|Lilas|99999/.test(html), false);
    assert.ok(html.includes("Immeuble fictif") && html.includes("Villefictive") && html.includes("PFI-9999"));
  }
  // Une adresse glissée dans un logement n'est jamais lue (seuls type, libellé, loyer, nature, surface, niveau).
  const html = construireHtmlPlanLots(pubBase({ logements: [lg(1, "T2", 500, { adresse: ADRESSE, commentaire: ADRESSE })] }));
  assert.equal(html.includes(ADRESSE), false);
});

// ─── 10. Formats, registre, filigrane ────────────────────────────────────────
test("10. formats portrait 1080 × 1350 et carré 1080 × 1080 (ceux de la tâche 1), variantes, nom de fichier, filigrane", () => {
  const ref = Object.fromEntries(FORMATS_IMAGE.map((f) => [f.id, f]));
  assert.deepEqual(FORMATS_PLAN_LOTS.map((f) => [f.id, f.largeur, f.hauteur, f.variante]), [["portrait", 1080, 1350, "plan-lots"], ["carre", 1080, 1080, "plan-lots-carre"]]);
  for (const f of FORMATS_PLAN_LOTS) assert.deepEqual([f.largeur, f.hauteur], [ref[f.id].largeur, ref[f.id].hauteur]);
  assert.equal(formatPlanLots("story").id, "portrait", "format inconnu → portrait");
  for (const f of FORMATS_PLAN_LOTS) {
    const r = construirePlanLots(pubBase({ logements: quatre() }), { format: f.id });
    assert.deepEqual([r.largeur, r.hauteur, r.format], [f.largeur, f.hauteur, f.id]);
    assert.ok(r.corps.includes(`width:${f.largeur}px;height:${f.hauteur}px`));
  }
  assert.deepEqual(VARIANTES_PLAN_LOTS, { portrait: "plan-lots", carre: "plan-lots-carre" });
  assert.equal(varianteDe("image", { formatImage: "portrait", planLots: true }), "plan-lots");
  assert.equal(varianteDe("image", { formatImage: "carre", planLots: true }), "plan-lots-carre");
  // Images de diffusion inchangées.
  assert.deepEqual(["portrait", "story", "carre", "paysage"].map((f) => varianteDe("image", { formatImage: f })), ["A", "A-story", "A-carre", "A-paysage"]);
  // Au registre : une image (type existant en base), jamais un nouveau type.
  const l = ligneSupport({ opportunite: { id: "o" }, version: { id: "v" }, type: "image", variante: varianteDe("image", { formatImage: "carre", planLots: true }), diffusable: true, chemin: "o/supports/x.png" });
  assert.equal(l.ok, true); assert.equal(l.ligne.type, "image");
  assert.equal(nomFichierPlanLots("OPP-2026-0003"), "OPP-2026-0003-plan-lots.png");
  assert.equal(nomFichierPlanLots("OPP-2026-0003", "carre"), "OPP-2026-0003-plan-lots-carre.png");
  const brouillon = construireHtmlPlanLots(pubBase({ logements: quatre() }), { filigrane: "BROUILLON — non diffusable" });
  assert.ok(brouillon.includes('class="fil"') && brouillon.includes("BROUILLON — non diffusable"));
  assert.equal(construireHtmlPlanLots(pubBase({ logements: quatre() })).includes('class="fil"'), false);
});

// ─── 11. Données publiques et branchements ───────────────────────────────────
test("11. données publiques inchangées ; éditeur, PNG et registre comme les autres images ; pas sur la fiche ni la page publique", () => {
  const { o, v } = chaine();
  const pub = construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: {} });
  assert.equal("loyers_total" in pub, false, "l'objet public des autres supports ne change pas");
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("construireDonneesPlanLots({") && ed.includes("FORMATS_PLAN_LOTS.map("));
  assert.ok(ed.includes("genererImagePng({ ...pubPlan, photos: [] }, { logoUrl, filigrane, format, construire: construirePlanLots })"));
  assert.ok(ed.includes('noter("image", varianteDe("image", { formatImage: format, planLots: true })'), "même chemin d'enregistrement que les images");
  assert.ok(ed.includes("nomFichierPlanLots(opp.reference, format)") && ed.includes(">Plan des lots</button>"));
  assert.ok(ed.includes("construireHtmlPlanLots(pubPlan, { logoUrl, filigrane, format: fPlan.id })"), "aperçu avec le filigrane de diffusabilité");
  const png = lire("src/Invest/opportunites/supports/imagePng.js");
  assert.ok(png.includes('construire = construireImage') && png.includes("construire(donnees, { logoUrl, filigrane, format })"));
  for (const f of ["src/Invest/opportunites/supports/ficheCommerciale.mjs", "src/Invest/opportunites/pagePublique.mjs", "src/PagePublique/PageOpportunitePublique.jsx", "src/Invest/opportunites/supports/memorandum.mjs"]) {
    assert.equal(/planLots|plan-lots/.test(lire(f)), false, `${f} : pas encore de plan des lots (carrousel, tâche 4)`);
  }
});

test("12. module pur ; façade ; journal ; workflow", () => {
  const mod = sansCommentaires(lire("src/Invest/opportunites/supports/planLots.mjs"));
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|import\.meta|process\.env/.test(mod), false);
  assert.equal(lire("src/Invest/opportunites/supports/planLots.js").trim(), 'export * from "./planLots.mjs";');
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iP = j.indexOf("plan de répartition des lots");
  assert.ok(iC > 0 && iP > iC, "entrée après l'entrée « contraintes »");
  assert.ok(j.slice(j.lastIndexOf("\n  {\n", iP), iP).includes('date: "2026-12-10"'), "datée du 10/12/2026");
  assert.ok(iP > j.indexOf("Opportunités : e-mail de confirmation au prospect") && iP > j.indexOf("les informations publiées"), "après les entrées 3k et 3l");
  assert.ok(lire(".github/workflows/verify-invest-opportunites-plan-lots.yml").includes("node scripts/verif-invest-opportunites-plan-lots.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
