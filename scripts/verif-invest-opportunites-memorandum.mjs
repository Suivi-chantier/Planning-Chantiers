#!/usr/bin/env node
// Vérifie la tâche 11 des Opportunités investisseurs : fiche commerciale
// imprimable, mémorandum d'investissement (4 à 6 pages A4, variante C), règles
// de diffusabilité et filigrane « BROUILLON — non diffusable », texte
// d'accompagnement des réglages admin.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-memorandum.mjs
import assert from "node:assert/strict";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation, normaliserPresentation, FORMATS, messageFormatAVenir } from "../src/Invest/opportunites/supports/presentation.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import {
  normaliserReglages, validerReglages, reglagesParDefaut, ACCOMPAGNEMENT_DEFAUT, ACCOMPAGNEMENT_MAX,
} from "../src/Invest/opportunites/supports/reglagesModeles.mjs";
import { construireDonneesMemorandum, construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlMemorandum, construireMemorandum, LONGUEUR_MAX_TEXTE } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { construireHtmlFicheCommerciale } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { controlerDiffusabilite, filigraneDe, FILIGRANE_BROUILLON } from "../src/Invest/opportunites/supports/diffusabilite.mjs";
import { rendreImprimable } from "../src/Invest/opportunites/supports/impression.mjs";
import { esc } from "../src/Invest/opportunites/supports/commun.mjs";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives avec PIÈGES (tout ce qui ne doit jamais sortir) ────────
const PIEGES = {
  adresse: "7 impasse des Lilas", agence: "Agence-Piege-Immo", vendeur: "VENDEUR-PIEGE Durand", lien: "annonces.example/abc123-piege",
  note: "NOTE-INTERNE-PIEGE", negociation: "HISTORIQUE-NEGO-PIEGE", bien_id: "bien-piege-42", chemin: "opp-piege/photo-a.jpg", cle_api: "CLE-PIEGE",
};
const REFERENCE = "OPP-2026-0042";
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
  note_interne: PIEGES.note,
};
const bien = {
  id: PIEGES.bien_id, adresse: PIEGES.adresse, ville: "Exempleville", code_postal: "99999", agence: PIEGES.agence, lien_annonce: `https://${PIEGES.lien}`,
  vendeur: PIEGES.vendeur, notes: PIEGES.note, visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const simulation = simulationsDuBien(bien)[0];
const src = (strategie, saisies = COMPLET, sim = simulation) => construireSource({ bien, simulation: sim, strategie, saisies }).donnees;
const locatif = src("locatif");
const sansHonoraires = src("locatif", { ...COMPLET, honoraires: "" });
const revente = src("achat_revente");
const vide = src("locatif", COMPLET, { ...simulation, donnees: { ...simDonnees, lots: [] } });

const photosSel = [PIEGES.chemin, "opp-piege/photo-b.jpg", "opp-piege/photo-c.jpg", "opp-piege/photo-d.jpg"].map((chemin, i) => ({ chemin, ordre: i + 1, principale: i === 0, droits_verifies: true, origine: "propre", source: null }));
const URLS = Object.fromEntries(photosSel.map((p, i) => [p.chemin, `https://signe.example/${i}?jeton=${i}`]));
const REGLAGES = { variante_fiche: "C", mentions_defaut: ["Document non contractuel."], coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const TEXTES = { environnement: "Quartier résidentiel calme, commerces et gare à proximité.", programme: "Rénovation complète des deux logements : électricité, cuisine, salle d'eau, peintures.", hypotheses: "Loyers estimés d'après le marché local." };
const opp = (patch = {}) => ({
  id: "opp-1", reference: REFERENCE, statut: "validee", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués, dans un secteur recherché.", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"],
  risques: ["Vacance possible"], secteur_public: "Exempleville", a_actualiser: false, ecarts: [],
  adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, lien_annonce: PIEGES.lien, notes_internes: PIEGES.note, historique_negociation: PIEGES.negociation,
  selection: { photos: photosSel, presentation: { ...TEXTES } }, ...patch,
});
const brouillon = (donnees, patch = {}) => ({ id: "v1", numero: 1, donnees, validee_le: null, ...patch });
const validee = (donnees, o = opp(), patch = {}) => ({
  id: "v2", numero: 2, validee_le: "2026-11-30T10:00:00Z", valide_jusquau: "2026-12-30",
  donnees: { ...donnees, photos: photosSel, presentation: figerPresentation({ opportunite: o, donnees, photos: photosSel, reglages: REGLAGES }) }, ...patch,
});
const memoDe = (o = opp(), v = validee(locatif, o)) => construireDonneesMemorandum({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
const AUJOURDHUI = "2026-12-01";
const nbPages = (html) => (html.match(/<section class="pg"/g) || []).length;
const pagesDe = (html) => html.split('<section class="pg"').slice(1);
const sansEspaces = (t) => String(t).replace(/[\s  ]/g, "");
function aucunPiege(texte, contexte) {
  for (const p of Object.values(PIEGES)) assert.equal(String(texte).includes(p), false, `« ${p} » ne doit pas figurer ${contexte}`);
  assert.equal(/\b187[\s  ]?654\b/.test(texte), false, `prix négocié ${contexte}`);
  assert.equal(/\b53[\s  ]?217\b/.test(texte), false, `budget travaux ${contexte}`);
  assert.equal(/Lilas/.test(texte), false, `mot de l'adresse ${contexte}`);
}

// ─── Mémorandum : pages ──────────────────────────────────────────────────────
test("1. mémorandum complet : 6 pages A4 dans l'ordre prévu, numérotées « Page n / 6 »", () => {
  const html = construireHtmlMemorandum(memoDe());
  assert.equal(nbPages(html), 6);
  const titres = pagesDe(html).map((p) => /<h2>([^<]*)<\/h2>/.exec(p)[1].replace(/&#39;/g, "'"));
  assert.equal(titres[0], "Immeuble de rapport");
  assert.deepEqual(titres.slice(1), ["Le bien et son environnement", "Stratégie de transformation", "Analyse financière", "Analyse patrimoniale, hypothèses et risques", "L'accompagnement Profero Invest"]);
  pagesDe(html).forEach((p, i) => assert.ok(p.includes(`Page ${i + 1} / 6`), `numéro de la page ${i + 1}`));
});
test("2. contenu minimal : 4 pages (les pages « bien » et « stratégie » sont omises sans contenu)", () => {
  const o = opp({ description: "", selection: { photos: photosSel.slice(0, 1), presentation: { photos: [], description: "" } }, secteur_public: "" });
  const m = construireDonneesMemorandum({ opportunite: o, version: brouillon({ ...vide, bien: { ...vide.bien, ville: { valeur: "", nature: "a_confirmer" } } }), bien: { ...bien, ville: "" }, reglages: REGLAGES, urlsPhotos: URLS });
  const r = construireMemorandum(m);
  assert.equal(r.pages, 4, `pages : ${r.pages}`);
  assert.equal(nbPages(construireHtmlMemorandum(m)), 4);
});
test("2b. toutes les stratégies : entre 4 et 6 pages", () => {
  for (const d of [locatif, revente, src("division"), src("patrimonial"), sansHonoraires, vide]) {
    const n = construireMemorandum(memoDe(opp({ strategie: d.strategie }), validee(d))).pages;
    assert.ok(n >= 4 && n <= 6, `${d.strategie} : ${n} pages`);
  }
});
test("3. sauts de page maîtrisés : break-before sur chaque page sauf la première, A4 sans marge, pas de page blanche", () => {
  const html = construireHtmlMemorandum(memoDe());
  assert.ok(/\.pg\{[^}]*break-before:page/.test(html));
  assert.ok(/\.pg:first-child\{break-before:auto/.test(html));
  assert.ok(/@page\{size:A4 portrait;margin:0\}/.test(html));
  assert.ok(/min-height:1118px/.test(html), "hauteur inférieure à 297 mm : pas de page blanche");
});
test("4. mention prévisionnelle OBLIGATOIRE en pied de CHAQUE page, avec référence, version, date et pagination", () => {
  for (const m of [memoDe(), memoDe(opp(), brouillon(locatif))]) {
    const pages = pagesDe(construireHtmlMemorandum(m));
    for (const p of pages) {
      assert.ok(p.includes(esc(MENTION_PREVISIONNELLE)), "mention prévisionnelle");
      assert.ok(p.includes(`Réf. ${REFERENCE}`), "référence");
      assert.ok(/version \d/.test(p), "version");
      assert.ok(/(validée le \d\d\/\d\d\/\d{4}|non validée)/.test(p), "date de version");
      assert.ok(p.includes("Document non contractuel."), "mention par défaut des réglages");
    }
  }
  assert.ok(pagesDe(construireHtmlMemorandum(memoDe()))[0].includes("validée le 30/11/2026"));
});
test("5. aucune donnée interdite dans le mémorandum (adresse, vendeur, agence, lien, notes, prix négocié, budget travaux, identifiants, chemins)", () => {
  const o = opp();
  for (const v of [validee(locatif, o), brouillon(locatif), validee(revente, opp({ strategie: "achat_revente" }))]) {
    const m = memoDe(o, v);
    aucunPiege(JSON.stringify(m), "dans les données du mémorandum");
    aucunPiege(construireHtmlMemorandum(m), "dans le HTML du mémorandum");
  }
  assert.ok(construireHtmlMemorandum(memoDe()).includes("Adresse communiquée aux investisseurs qualifiés"));
});
test("5b. une colonne nouvelle sur l'opportunité ou la version ne sort pas (liste blanche)", () => {
  const m = construireDonneesMemorandum({ opportunite: opp({ secret: "SECRET-FUTUR" }), version: validee({ ...locatif, secret_futur: "SECRET-FUTUR" }), bien, reglages: REGLAGES, urlsPhotos: URLS });
  assert.equal(JSON.stringify(m).includes("SECRET-FUTUR"), false);
  assert.equal(construireHtmlMemorandum(m).includes("SECRET-FUTUR"), false);
});
test("6. analyse financière : honoraires Profero Invest sur une ligne distincte, chaque chiffre avec sa nature", () => {
  const p = pagesDe(construireHtmlMemorandum(memoDe()))[3];
  assert.ok(/Investissement global<\/td>/.test(p));
  assert.ok(/dont honoraires Profero Invest<\/td><td class="r">5(\s| )?000(\s| )?€/.test(p), "ligne honoraires");
  assert.ok(/<tr class="sous"><td>dont honoraires/.test(p));
  assert.ok(/Rentabilité brute/.test(p) && /Rentabilité nette/.test(p) && /Cash-flow mensuel/.test(p) && /Loyers annuels/.test(p) && /Charges annuelles/.test(p));
  assert.ok(/(réel|estimé|calculé)<\/td>/.test(p), "nature affichée");
  assert.ok(!/Marge prévisionnelle/.test(p), "pas de bloc marge en locatif");
});
test("6b. « à confirmer » reste visible : honoraires absents → l'investissement global est à confirmer, jamais un chiffre", () => {
  const html = construireHtmlMemorandum(memoDe(opp(), validee(sansHonoraires)));
  const p = pagesDe(html)[3];
  assert.ok(/Investissement global<\/td><td class="r"><span class="nr">à confirmer/.test(p));
  assert.ok(/dont honoraires Profero Invest<\/td><td class="r"><span class="nr">à confirmer/.test(p));
});
test("6c. achat-revente : bloc marge à la place de l'exploitation, valeurs absentes « à confirmer »", () => {
  const m = memoDe(opp({ strategie: "achat_revente" }), validee(revente));
  const p = pagesDe(construireHtmlMemorandum(m))[3];
  assert.ok(/Marge prévisionnelle/.test(p) && /Prix de revente estimé/.test(p));
  assert.ok(/Prix de revente estimé<\/td><td class="r"><span class="nr">à confirmer/.test(p), "prix de revente non saisi : à confirmer");
  assert.ok(!/Rentabilité brute/.test(p));
});
test("6d. les blocs visibles de la fiche ne retirent pas le plan de financement du mémorandum", () => {
  const o = opp({ selection: { photos: photosSel, presentation: { ...TEXTES, blocs: { financement: false, lots: false, risques: false, localisation: false } } } });
  const m = memoDe(o, brouillon(locatif));
  assert.ok(m.financement.length > 0 && m.logements.length === 2 && m.risques.length === 1);
});
test("7. stratégie : programme, lots avant/après, travaux sans budget détaillé", () => {
  const p = pagesDe(construireHtmlMemorandum(memoDe()))[2];
  assert.ok(p.includes("Rénovation complète des deux logements"));
  assert.ok(/Les lots avant \/ après|Les logements prévus/.test(p));
  assert.ok(/Le budget des travaux n'est pas détaillé poste par poste/.test(p));
  assert.ok(/Logement 1/.test(p) && /600(\s| )?€\/mois/.test(p));
});
test("7b. le bien et son environnement : ville, secteur, description, photos, jamais l'adresse", () => {
  const p = pagesDe(construireHtmlMemorandum(memoDe()))[1];
  assert.ok(p.includes("Exempleville") && p.includes("Quartier résidentiel calme") && p.includes("Deux appartements loués"));
  assert.ok((p.match(/<img /g) || []).length >= 2, "photos");
  aucunPiege(p, "page 2");
});
test("7c. analyse patrimoniale : hypothèses, risques ; absence de risque visible, jamais passée sous silence", () => {
  const p = pagesDe(construireHtmlMemorandum(memoDe()))[4];
  assert.ok(/Taux d&#39;emprunt/.test(p) && /Vacance locative/.test(p) && /Vacance possible/.test(p));
  const sans = pagesDe(construireHtmlMemorandum(memoDe(opp({ risques: [] }))))[4];
  assert.ok(/Risques à compléter avant diffusion/.test(sans));
});

// ─── Accompagnement (réglage admin) ──────────────────────────────────────────
test("8. page accompagnement : texte des réglages, texte par défaut sobre et sans promesse", () => {
  assert.equal(reglagesParDefaut().accompagnement_texte, ACCOMPAGNEMENT_DEFAUT);
  assert.equal(normaliserReglages({}).accompagnement_texte, ACCOMPAGNEMENT_DEFAUT, "version validée avant la tâche 11");
  assert.equal(normaliserReglages({ accompagnement_texte: "   " }).accompagnement_texte, ACCOMPAGNEMENT_DEFAUT, "texte vidé : défaut, pas de page vide");
  assert.equal(/garanti(?!s?\b)|sans risque|assuré|rendement de|\d+\s?%/i.test(ACCOMPAGNEMENT_DEFAUT), false, "aucune promesse chiffrée");
  assert.ok(/Aucun résultat n'est garanti/.test(ACCOMPAGNEMENT_DEFAUT));
  const perso = "Texte d'accompagnement personnalisé.\nSecond paragraphe.";
  const o = opp();
  const v = validee(locatif, o);
  v.donnees.presentation.modele = normaliserReglages({ ...REGLAGES, accompagnement_texte: perso });
  const p = pagesDe(construireHtmlMemorandum(memoDe(o, v)))[5];
  assert.ok(p.includes("Texte d&#39;accompagnement personnalisé.") && p.includes("Second paragraphe."));
  assert.ok(p.includes("01 23 45 67 89") && p.includes("contact@exemple.test"), "coordonnées commerciales");
});
test("8b. validation des réglages : texte d'accompagnement limité", () => {
  assert.equal(validerReglages({ ...REGLAGES, accompagnement_texte: "x".repeat(ACCOMPAGNEMENT_MAX + 1) }).ok, false);
  const ok = validerReglages({ ...REGLAGES, accompagnement_texte: "Un texte." });
  assert.ok(ok.ok && ok.valeur.accompagnement_texte === "Un texte.");
});
test("8c. format mémorandum : rendu disponible, configuration des textes nettoyée", () => {
  assert.deepEqual(FORMATS.map((f) => [f.id, f.rendu]), [["fiche", true], ["image", true], ["memorandum", true], ["texte", true]]);
  assert.equal(messageFormatAVenir("memorandum"), null);
  const conf = normaliserPresentation({ environnement: " Ligne 1 \n\n Ligne 2 ", style: "x" }, { opportunite: opp(), donnees: locatif, photos: photosSel });
  assert.equal(conf.environnement, "Ligne 1\nLigne 2");
  assert.equal(conf.programme, "");
  assert.equal("style" in conf, false);
});

// ─── Diffusabilité et filigrane ──────────────────────────────────────────────
const diffu = (o, v, pub) => controlerDiffusabilite({ opportunite: o, version: v, pub: pub || memoDe(o, v), aujourdhui: AUJOURDHUI });
test("9. diffusable : version validée non expirée, sans écart, 3 à 6 points forts, 4 à 6 indicateurs", () => {
  const r = diffu(opp(), validee(locatif));
  assert.deepEqual(r, { diffusable: true, raisons: [] });
  assert.equal(filigraneDe(r), null);
});
test("9b. chaque règle bloque : brouillon, expirée, à actualiser, points forts, indicateurs", () => {
  assert.ok(diffu(opp(), brouillon(locatif)).raisons.some((x) => /pas validée/.test(x)));
  assert.ok(diffu(opp(), validee(locatif, opp(), { valide_jusquau: "2026-11-30" })).raisons.some((x) => /expiré/.test(x)));
  assert.equal(diffu(opp(), validee(locatif, opp(), { valide_jusquau: "2026-12-01" })).diffusable, true, "le dernier jour est encore valable");
  assert.ok(diffu(opp(), validee(locatif, opp(), { valide_jusquau: null })).raisons.some((x) => /expiré/.test(x)), "sans date de validité : jamais diffusable");
  assert.ok(diffu(opp({ a_actualiser: true }), validee(locatif)).raisons.some((x) => /à actualiser/.test(x)));
  assert.ok(diffu(opp({ ecarts: ["prix"] }), validee(locatif)).raisons.some((x) => /à actualiser/.test(x)));
  const deux = opp({ selection: { photos: photosSel, presentation: { points_forts: ["a", "b"] } } });
  assert.ok(diffu(deux, validee(locatif, deux)).raisons.some((x) => /3 à 6 points forts \(actuellement 2\)/.test(x)));
  const sept = opp({ selection: { photos: photosSel, presentation: { points_forts: ["a", "b", "c", "d", "e", "f", "g"] } } });
  assert.equal(memoDe(sept, validee(locatif, sept)).points_forts.length, 6, "6 au plus");
  const troisInd = opp({ selection: { photos: photosSel, presentation: { indicateurs: ["investissementGlobal", "loyersAnnuels", "rentabiliteNette"] } } });
  assert.ok(diffu(troisInd, validee(locatif, troisInd)).raisons.some((x) => /4 à 6 indicateurs \(actuellement 3\)/.test(x)));
  const incompl = diffu(opp(), validee(sansHonoraires));
  assert.equal(incompl.diffusable, false, "sans honoraires, moins de 4 indicateurs évaluables : jamais de chiffre incomplet diffusé");
  assert.ok(incompl.raisons.some((x) => /4 à 6 indicateurs/.test(x)));
});
test("9c. une donnée confidentielle dans un texte rend le support non diffusable", () => {
  const o = opp({ selection: { photos: photosSel, presentation: { environnement: `Situé au ${PIEGES.adresse}, près de la gare.` } } });
  const m = memoDe(o, validee(locatif, o));
  assert.ok(m.alertes.length > 0, "alerte de confidentialité sur le texte du mémorandum");
  assert.equal(controlerDiffusabilite({ opportunite: o, version: validee(locatif, o), pub: m, aujourdhui: AUJOURDHUI }).diffusable, false);
});
test("10. filigrane « BROUILLON — non diffusable » sur CHAQUE page du mémorandum non diffusable, absent sinon", () => {
  assert.equal(FILIGRANE_BROUILLON, "BROUILLON — non diffusable");
  const m = memoDe(opp(), brouillon(locatif));
  const f = filigraneDe(diffu(opp(), brouillon(locatif), m));
  const html = construireHtmlMemorandum(m, { filigrane: f });
  const pages = pagesDe(html);
  assert.equal(pages.length >= 4, true);
  pages.forEach((p, i) => assert.ok(p.includes("BROUILLON — non diffusable"), `filigrane page ${i + 1}`));
  assert.ok(/\.fil\{[^}]*pointer-events:none/.test(html), "ne gêne pas la lecture à l'écran");
  const propre = construireHtmlMemorandum(memoDe(), { filigrane: filigraneDe(diffu(opp(), validee(locatif))) });
  assert.equal(propre.includes("BROUILLON"), false);
});

// ─── Fiche commerciale imprimable ────────────────────────────────────────────
const pubDe = (o = opp(), v = validee(locatif, o)) => construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
test("11. fiche : logo, référence, localisation, typologie et stratégie, indicateurs, atouts, synthèse, appel à l'action, coordonnées", () => {
  for (const variante of ["A", "C"]) {
    const pub = { ...pubDe(), variante };
    const html = construireHtmlFicheCommerciale(pub, { reference: REFERENCE });
    assert.ok(html.includes("pf-logo-groupe") && !html.includes("profero-invest-h"), "logo Groupe");
    assert.ok(html.includes(`Réf. ${REFERENCE}`), "référence");
    assert.ok(html.includes("Exempleville"), "localisation");
    assert.ok(html.includes("2 × T2"), "typologie");
    assert.ok(/Locatif|locatif/.test(html), "stratégie");
    assert.ok(html.includes("Proche de la gare"), "atouts");
    assert.ok(/Financement et investissement/.test(html), "synthèse de l'investissement");
    assert.ok(/Recevoir le dossier complet/.test(html), "appel à l'action");
    assert.ok(html.includes("01 23 45 67 89") && html.includes("contact@exemple.test"), "coordonnées");
    assert.ok(html.includes(esc(MENTION_PREVISIONNELLE)), "mention prévisionnelle");
    assert.equal((html.match(/<img class="fond"|<div class="bande">|<div class="gal">/g) || []).length > 0, true, "photos");
    aucunPiege(html, `dans la fiche ${variante}`);
  }
  assert.equal(pubDe().variante, "C", "variante active des réglages admin");
});
test("11b. fiche : A4 imprimable et lisible sur smartphone (même HTML, largeur de l'écran hors impression)", () => {
  const html = construireHtmlFicheCommerciale(pubDe(), { reference: REFERENCE });
  assert.ok(/@page\{size:A4 portrait;margin:0\}/.test(html));
  assert.ok(html.includes('name="viewport" content="width=device-width, initial-scale=1"'));
  assert.ok(/@media screen and \(max-width:700px\)\{[^]*width:100%!important/.test(html), "mise en page mobile");
  assert.ok(/@media screen and \(max-width:700px\)\{[^]*grid-template-columns:1fr!important/.test(html), "colonnes empilées");
  assert.ok(/@media print\{body\{background:#fff;padding:0\}/.test(html));
});
test("11c. fiche non diffusable : filigrane ; diffusable : aucun", () => {
  const pub = pubDe(opp(), brouillon(locatif));
  assert.ok(construireHtmlFicheCommerciale(pub, { filigrane: FILIGRANE_BROUILLON }).includes("BROUILLON — non diffusable"));
  assert.equal(construireHtmlFicheCommerciale(pubDe()).includes("BROUILLON"), false);
});
test("12. impression : fenêtre + polices chargées + window.print, barre masquée à l'impression", () => {
  const html = rendreImprimable(construireHtmlFicheCommerciale(pubDe()));
  assert.ok(html.includes("document.fonts.ready") && html.includes("window.print()"));
  assert.ok(html.includes("Télécharger en PDF") || html.includes('id="btn-pdf"'));
  assert.ok(/@media print\{\.barre-impression\{display:none!important\}\}/.test(html), "barre absente du PDF");
  assert.equal(html.split("</html>").length, 2, "un seul document");
  const memo = rendreImprimable(construireHtmlMemorandum(memoDe()));
  assert.ok(memo.includes("window.print()"));
});
test("13. contenu vide : le mémorandum se construit sans plantage et sans faux chiffre", () => {
  const m = construireDonneesMemorandum({});
  const html = construireHtmlMemorandum(m);
  assert.ok(nbPages(html) >= 4 && nbPages(html) <= 6);
  assert.ok(/à confirmer/.test(html));
  assert.equal(/NaN|undefined|null/.test(html), false);
});
test("14. texte trop long : avertissement (la page déborderait)", () => {
  const o = opp({ selection: { photos: photosSel, presentation: { programme: "x ".repeat(LONGUEUR_MAX_TEXTE) } } });
  assert.ok(construireMemorandum(memoDe(o, validee(locatif, o))).avertissements.some((a) => /Le programme/.test(a)));
  assert.deepEqual(construireMemorandum(memoDe()).avertissements, []);
});
test("15. version validée : le mémorandum reprend la configuration FIGÉE, pas les modifications ultérieures du brouillon", () => {
  const o = opp();
  const v = validee(locatif, o);
  const modifie = { ...o, titre: "Titre modifié après validation", selection: { photos: photosSel, presentation: { ...TEXTES, programme: "PROGRAMME-MODIFIE-APRES" } } };
  const html = construireHtmlMemorandum(memoDe(modifie, v));
  assert.equal(html.includes("PROGRAMME-MODIFIE-APRES"), false);
  assert.ok(html.includes("Rénovation complète des deux logements"));
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { f(); console.log(`  ok   ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n       ${e.message.split("\n").slice(0, 12).join(" / ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (echecs) process.exit(1);
