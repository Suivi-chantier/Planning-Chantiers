#!/usr/bin/env node
// Vérifie la tâche 3l du projet « Opportunités réseaux sociaux » : choix,
// opportunité par opportunité, des informations publiées (tableau validé par
// Matthieu le 10/12/2026).
//   1. par défaut, tout est affiché ;
//   2. chaque bloc retiré est absent de chaque support (fiche A et C, mémorandum,
//      image, texte de publication, page publique figée) ET de la réponse du
//      serveur public (liste blanche), de l'aperçu de lien et de l'e-mail ;
//   3. les blocs obligatoires ne sont pas retirables (tentative ignorée) ;
//   4. une version validée avant la tâche 3l (sans clé `informations`) est
//      rendue exactement comme avant ;
//   5. carte du conseiller décochée → coordonnées générales partout, e-mail compris ;
//   6. pagination A4 : un bloc retiré n'est ni rendu ni mesuré ;
//   7. contrôles de l'éditeur et de diffusion : aucune règle inventée.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-blocs-publies.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculerOperation } from "../src/Invest/calcul/calculOpportunite.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import {
  construireDonneesPubliques, construireDonneesMemorandum, construireDonneesPubliquesCompletes,
} from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlFicheCommerciale, construireFiche } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlImageDiffusion, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { construireTextes } from "../src/Invest/opportunites/supports/textePublication.mjs";
import { normaliserPresentation, figerPresentation, controlerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { controlerDiffusabilite } from "../src/Invest/opportunites/supports/diffusabilite.mjs";
import { blocsDuPlan } from "../src/Invest/opportunites/supports/paginationFiche.mjs";
import {
  INFORMATIONS_ACTIVABLES, INFORMATIONS_OBLIGATOIRES, normaliserInformations, visibiliteInformations, visibiliteFigee, informationsDisponibles,
} from "../src/Invest/opportunites/supports/informationsPubliees.mjs";
import { reponsePublique, balisesOpenGraph } from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";
import { construireConfirmation, construireDemandeInterne } from "../src/Invest/opportunites/emailsDemande.mjs";
import { contactInterneAFiger } from "../src/Invest/opportunites/validation.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives ────────────────────────────────────────────────────────
// Chaque bloc porte un marqueur unique : on le cherche dans chaque sortie.
const M = {
  description: "DESCRIPTION-MARQUEUR du projet fictif",
  points: ["POINT-FORT-MARQUEUR-1", "POINT-FORT-MARQUEUR-2", "POINT-FORT-MARQUEUR-3"],
  risque: "RISQUE-MARQUEUR délais administratifs",
  financement: "Montant emprunté",
  logement: "Logement 1",
  conseiller: "Alice Exemple",
  waConseiller: "wa.me/33612345678",
  rdv: "https://calendar.app.google/AbCdEf123456",
  general: "contact@exemple.test",
  carte: "maps.googleapis",
  adresse: "Adresse communiquée aux investisseurs qualifiés",
};
const CLE = "CLE_FICTIVE_DE_TEST_abcdefghij0123";
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
const URLS = { [P1]: "https://signe.example/p1?token=1" };
const GENERAL = { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: M.general };
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: GENERAL, duree_validite_jours: 30 };
const CONTACT_ALICE = { nom: M.conseiller, telephone: "06 12 34 56 78", email: "alice@exemple.test", whatsapp: "33612345678", lien_rdv: M.rdv, photo: "", source: "conseiller" };
const E = (valeur, nature = "estime") => ({ valeur, nature });
const entrees = {
  prixAffiche: E(220000, "reel"), prixAcquisition: E(200000), prixFAI: E(false, "reel"), fraisAgence: E(10000, "reel"), tauxNotaire: E(0.08),
  travaux: E(50000), honoraires: E(8000), mobilier: E(5000), raccordements: E(2000), fraisFinanciers: E(1500),
  lots: E([{ type: "T2", loyer: 500 }, { type: "T2", loyer: 600 }, { type: "T3", loyer: 700 }, { type: "Studio", loyer: 450 }]),
  vacancePct: E(5), taxeFonciere: E(1200), assurancePNO: E(300), gestion: E(1000), chargesNonRecuperables: E(400), provisionEntretien: E(500), comptabilite: E(600),
  apport: E(42500), tauxEmprunt: E(4), dureeAnnees: E(20), assuranceEmprunteurPct: E(0.3), prixRevente: E(350000), dureeMois: E(18),
  lotsExistants: E(1, "reel"), lotsProjetes: E(4), surfaceExistante: E(150, "reel"), surfaceProjetee: E(160), surface: E(150, "reel"), valeurPatrimoniale: E(330000),
};
const resultat = calculerOperation(entrees);
const donnees = () => ({ strategie: "division", resultat, entrees, bien: { ville: { valeur: "Angers", nature: "reel" } } });
const bien = { id: "bien-fictif", reference_interne: "PFI-0161", adresse: "7 impasse des Lilas", ville: "Angers", code_postal: "49999" };
const photos = [{ chemin: P1, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null }];
const presentationDe = (informations) => ({
  titre: "Maison divisée en 4 lots", accroche: "Quatre logements", description: M.description, points_forts: M.points,
  indicateurs: ["surfaceExistante", "lotsCrees", "coutTransformation", "prixRevente"], ...(informations ? { informations } : {}),
});
const opp = (informations) => ({
  id: OPP_ID, reference: "OPP-2026-9999", statut: "en_commercialisation", strategie: "division", titre: "Maison divisée en 4 lots", accroche: "Quatre logements",
  description: M.description, points_forts: M.points, risques: [M.risque], secteur_public: "Angers", a_actualiser: false, ecarts: [],
  selection: { photos, presentation: presentationDe(informations) },
});
const brouillon = () => ({ id: "v1", numero: 1, donnees: donnees(), validee_le: null });
/** Version validée comme le fait `preparerValidation` (présentation figée, carte du conseiller figée). */
function validee(informations, { contact = CONTACT_ALICE, avant3l = false } = {}) {
  const o = opp(informations);
  const presentation = figerPresentation({ opportunite: o, donnees: donnees(), photos, reglages: REGLAGES, bien });
  if (avant3l) delete presentation.informations; // version validée avant la tâche 3l
  const v = { id: "v2", numero: 2, validee_le: "2026-12-10T10:00:00.000Z", valide_jusquau: "2027-01-09", donnees: { ...donnees(), photos, presentation }, donnees_publiques: { coordonnees: contact } };
  return { o, v };
}
const pubDe = (o, v, contact = null) => construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS, contact });
const memoDe = (o, v, contact = null) => construireDonneesMemorandum({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS, contact });
/** Contenu public figé (colonne `donnees_publiques`), comme à la validation. */
const colonneDe = (informations, opts) => {
  const { o, v } = validee(informations, opts);
  return donneesPubliquesAFiger({ opportunite: o, version: v, bien, reglages: REGLAGES });
};

/** Toutes les sorties d'une configuration : supports, réponse serveur, aperçu de lien, e-mails. */
function sorties(informations, opts = {}) {
  const { o, v } = validee(informations, opts);
  const pub = pubDe(o, v);
  const memo = memoDe(o, v);
  const col = donneesPubliquesAFiger({ opportunite: o, version: v, bien, reglages: REGLAGES });
  const rep = reponsePublique(col, { urlsParChemin: { [P1]: "https://signe.example/p1" }, opportuniteId: OPP_ID });
  const conf = construireConfirmation({ reponse: rep, referenceOpp: "OPP-2026-9999", prospect: { prenom: "Jean", nom: "Test" }, lienPage: "https://planning-chantiers.vercel.app/o/x" });
  return {
    pub, memo, col, rep,
    "fiche A": construireHtmlFicheCommerciale({ ...pub, variante: "A" }, { cleCarte: CLE, reference: "OPP-2026-9999" }),
    "fiche C": construireHtmlFicheCommerciale({ ...pub, variante: "C" }, { cleCarte: CLE, reference: "OPP-2026-9999" }),
    "mémorandum": construireHtmlMemorandum(memo, { cleCarte: CLE }),
    ...Object.fromEntries(FORMATS_IMAGE.map((f) => [`image ${f.id}`, construireHtmlImageDiffusion(pub, { format: f.id })])),
    ...Object.fromEntries(construireTextes(pub, { reference: "OPP-2026-9999" }).map((t) => [`texte ${t.id}`, t.texte])),
    "réponse serveur publique": JSON.stringify(rep),
    "aperçu de lien": balisesOpenGraph(rep, { urlPage: "https://exemple.test/o/x" }),
    "e-mail de confirmation": `${conf.subject}\n${conf.html}\n${conf.text}`,
  };
}
const SUPPORTS = ["fiche A", "fiche C", "mémorandum", ...FORMATS_IMAGE.map((f) => `image ${f.id}`), "texte whatsapp", "texte neutre", "réponse serveur publique", "aperçu de lien", "e-mail de confirmation"];

// ─── 1. Défaut : tout ─────────────────────────────────────────────────────────
test("1. par défaut tout est affiché : configuration, visibilité, supports, page publique", () => {
  assert.deepEqual(normaliserInformations(undefined), { financement: true, logements: true, carte_ville: true, points_forts: true, projet: true, conseiller: true });
  const conf = normaliserPresentation({}, { opportunite: opp(), donnees: donnees(), photos });
  assert.deepEqual(conf.informations, normaliserInformations(null));
  const s = sorties(undefined);
  assert.equal(s.pub.description, M.description);
  assert.deepEqual(s.pub.points_forts, M.points);
  assert.ok(s.pub.financement.length > 0 && s.pub.logements.length === 4);
  assert.equal(s.pub.coordonnees.source, "conseiller");
  for (const k of ["fiche A", "mémorandum"]) assert.ok(s[k].includes(M.carte), `carte de la ville sur ${k}`);
  for (const k of ["fiche A", "fiche C", "mémorandum"]) {
    for (const m of [M.description, M.points[0], M.risque, M.financement, M.logement, M.conseiller]) assert.ok(s[k].includes(m), `« ${m} » sur ${k}`);
  }
  assert.equal(s.rep.carte_ville, true);
  assert.equal(s.rep.description, M.description);
  assert.equal(s.rep.coordonnees.source, "conseiller");
  assert.ok(s["e-mail de confirmation"].includes(M.conseiller));
});

// ─── 2. Chaque bloc retiré : absent partout ──────────────────────────────────
const RETRAITS = [
  { cle: "financement", absents: [M.financement, "Plan de financement", "Financement et investissement"], champ: (r) => r.financement.length === 0 },
  { cle: "logements", absents: [M.logement, "Les logements prévus"], champ: (r) => r.logements.length === 0 },
  { cle: "carte_ville", absents: [M.carte], champ: (r) => r.carte_ville === false },
  { cle: "points_forts", absents: [...M.points, "Points forts à compléter"], champ: (r) => r.points_forts.length === 0 },
  { cle: "projet", absents: [M.description, "Description à compléter"], champ: (r) => r.description === "" },
  { cle: "conseiller", absents: [M.conseiller, M.waConseiller, M.rdv, "alice@exemple.test", "Votre conseiller Profero Invest"], champ: (r) => r.coordonnees.source === "general" && r.coordonnees.email === M.general },
];
for (const r of RETRAITS) {
  test(`2. ${r.cle} retiré : absent de chaque support, de la page publique figée et de la réponse serveur`, () => {
    const s = sorties({ [r.cle]: false });
    for (const k of SUPPORTS) for (const m of r.absents) assert.equal(s[k].includes(m), false, `« ${m} » ne doit pas figurer dans ${k}`);
    assert.equal(JSON.stringify(s.col).includes(r.absents[0]), false, "contenu public figé (page publique) sans le bloc");
    assert.ok(r.champ(s.rep), "réponse serveur : champ vidé");
    // Les obligatoires restent partout où ils étaient.
    for (const k of ["fiche A", "fiche C", "mémorandum"]) {
      assert.ok(s[k].includes(M.risque), `points d'attention sur ${k}`);
      assert.ok(s[k].includes(MENTION_PREVISIONNELLE.slice(0, 40)), `mention prévisionnelle sur ${k}`);
    }
    assert.deepEqual(s.rep.risques, [M.risque]);
    assert.equal(s.rep.mentions[0], MENTION_PREVISIONNELLE);
    assert.equal(s.rep.validite.jusquau, "2027-01-09");
  });
}
test("2b. tout retiré sauf l'obligatoire : les obligatoires restent sur chaque support", () => {
  const tout = Object.fromEntries(INFORMATIONS_ACTIVABLES.map((i) => [i.cle, false]));
  const s = sorties(tout);
  for (const r of RETRAITS) for (const k of SUPPORTS) for (const m of r.absents) assert.equal(s[k].includes(m), false, `« ${m} » ne doit pas figurer dans ${k}`);
  for (const k of ["fiche A", "fiche C"]) {
    assert.ok(s[k].includes(M.risque) && s[k].includes(M.adresse) && s[k].includes("Valable jusqu&#39;au 09/01/2027") && s[k].includes("Réf. OPP-2026-9999") && s[k].includes("PFI-0161"), `obligatoires sur ${k}`);
  }
  assert.ok(s["mémorandum"].includes(M.risque) && s["mémorandum"].includes(M.adresse) && s["mémorandum"].includes("Réf. OPP-2026-9999"));
  for (const t of ["texte whatsapp", "texte neutre"]) assert.ok(s[t].includes("investisseurs qualifiés") && s[t].includes("Réf. OPP-2026-9999") && s[t].includes("estimations prévisionnelles"), t);
  for (const f of FORMATS_IMAGE) assert.ok(s[`image ${f.id}`].includes("PFI-0161"), `référence sur l'image ${f.id}`);
  assert.ok(s["e-mail de confirmation"].includes(M.general), "e-mail : coordonnées générales");
});

// ─── 3. Obligatoires non retirables ──────────────────────────────────────────
test("3. obligatoires non retirables : toute tentative est ignorée (configuration, données publiques, réponse serveur)", () => {
  const tentative = { risques: false, mention: false, validite: false, adresse: false, reference: false, localisation: false };
  assert.deepEqual(Object.keys(normaliserInformations(tentative)), INFORMATIONS_ACTIVABLES.map((i) => i.cle), "aucune clé obligatoire dans la configuration");
  assert.deepEqual(INFORMATIONS_OBLIGATOIRES.map((i) => i.cle), ["risques", "mention", "validite", "adresse", "reference"]);
  const vis = visibiliteInformations({ informations: tentative, blocs: { risques: false, localisation: false } });
  assert.equal(vis.risques, true);
  assert.equal(vis.localisation, true);
  const o = opp(tentative);
  o.selection.presentation.blocs = { risques: false, localisation: false }; // ancien réglage : ignoré pour une nouvelle version
  const pub = pubDe(o, brouillon(), CONTACT_ALICE);
  assert.deepEqual(pub.risques, [M.risque]);
  assert.ok(pub.localisation?.ville === "Angers");
  assert.equal(pub.mentions[0], MENTION_PREVISIONNELLE);
  const col = colonneDe(tentative);
  const pollue = { ...col, informations: { ...col.informations, ...tentative } };
  const rep = reponsePublique(pollue, { opportuniteId: OPP_ID });
  assert.deepEqual(rep.risques, [M.risque]);
  assert.equal(rep.mentions[0], MENTION_PREVISIONNELLE);
  assert.equal(visibiliteFigee(pollue).risques, true);
});

// ─── 4. Version validée avant la tâche 3l ────────────────────────────────────
test("4. version validée avant la tâche 3l (sans clé `informations`) : rendu identique, tout affiché", () => {
  const avant = validee(undefined, { avant3l: true });
  const apres = validee(undefined);
  assert.equal("informations" in avant.v.donnees.presentation, false);
  const pa = pubDe(avant.o, avant.v), pn = pubDe(apres.o, apres.v);
  for (const v of ["A", "C"]) assert.equal(construireHtmlFicheCommerciale({ ...pa, variante: v }, { cleCarte: CLE }), construireHtmlFicheCommerciale({ ...pn, variante: v }, { cleCarte: CLE }), `fiche ${v}`);
  assert.equal(construireHtmlMemorandum(memoDe(avant.o, avant.v), { cleCarte: CLE }), construireHtmlMemorandum(memoDe(apres.o, apres.v), { cleCarte: CLE }), "mémorandum");
  assert.equal(construireHtmlImageDiffusion(pa), construireHtmlImageDiffusion(pn), "image");
  // Un choix enregistré APRÈS sur l'opportunité ne touche pas une version validée avant.
  const oModifiee = opp({ financement: false, conseiller: false, points_forts: false });
  const pv = pubDe(oModifiee, avant.v);
  assert.ok(pv.financement.length > 0 && pv.points_forts.length === 3 && pv.coordonnees.source === "conseiller");
  // Contenu public figé avant la tâche 3l (colonne sans `informations`) : tout ce qui a été figé sort.
  const col = colonneDe(undefined);
  const { informations: _absente, ...ancienne } = col;
  const rep = reponsePublique(ancienne, { opportuniteId: OPP_ID });
  assert.equal(rep.carte_ville, true);
  assert.ok(rep.financement.length > 0 && rep.logements.length === 4 && rep.points_forts.length === 3 && rep.description === M.description && rep.coordonnees.source === "conseiller");
  // Anciens « blocs visibles » respectés tels quels pour une version validée avant (fiche sans plan de financement, mémorandum complet).
  const { o, v } = validee(undefined, { avant3l: true });
  v.donnees.presentation.blocs = { ...v.donnees.presentation.blocs, financement: false };
  assert.deepEqual(pubDe(o, v).financement, []);
  assert.ok(memoDe(o, v).financement.length > 0, "mémorandum : le plan de financement restait affiché");
});

// ─── 5. Carte du conseiller décochée ─────────────────────────────────────────
test("5. carte du conseiller décochée : coordonnées générales partout (brouillon, version validée, page publique, e-mails)", () => {
  const brouillonPub = pubDe(opp({ conseiller: false }), brouillon(), CONTACT_ALICE);
  assert.deepEqual(brouillonPub.coordonnees, { ...GENERAL, whatsapp: "", lien_rdv: "", photo: "", source: "general" });
  const s = sorties({ conseiller: false });
  assert.equal(s.col.coordonnees.source, "general", "contenu figé à la validation : coordonnées générales");
  assert.equal(s.rep.coordonnees.email, M.general);
  for (const k of SUPPORTS) assert.equal(s[k].includes(M.conseiller), false, k);
  for (const k of ["fiche A", "fiche C", "mémorandum", "texte whatsapp", "e-mail de confirmation"]) assert.ok(s[k].includes(M.general), `coordonnées générales sur ${k}`);
  // Choix de PUBLICATION seulement : la demande interne part toujours au conseiller (adresse figée
  // hors contenu public, `donnees.contact_interne`), en copie à contact@groupe-profero.com.
  const ALICE_PRO = { ...CONTACT_ALICE, email: "alice@groupe-profero.com" };
  const interneFige = contactInterneAFiger(ALICE_PRO);
  assert.deepEqual(interneFige, { email: "alice@groupe-profero.com" });
  assert.deepEqual(contactInterneAFiger(null), { email: "" }, "sans carte du conseiller : vide (repli sur l'adresse publiée)");
  assert.ok(lire("src/Invest/opportunites/validation.mjs").includes("contact_interne: contactInterneAFiger(contact)"), "figée dans `donnees` à la validation");
  const colPro = colonneDe({ conseiller: false }, { contact: ALICE_PRO });
  assert.equal(JSON.stringify(colPro).includes("alice@groupe-profero.com"), false, "contenu public figé : aucune adresse du conseiller");
  const repPro = reponsePublique(colPro, { opportuniteId: OPP_ID });
  assert.equal(JSON.stringify(repPro).includes("alice@groupe-profero.com"), false, "réponse publique : aucune adresse du conseiller");
  const demande = { prenom: "Jean", nom: "Test", email: "jean@exemple.test", telephone: "0600000000" };
  const interne = construireDemandeInterne({ reponse: repPro, emailInterne: interneFige.email, referenceOpp: "OPP-2026-9999", demande, recueLe: "2026-12-10T10:00:00.000Z" });
  assert.deepEqual([interne.to, interne.cc], [["alice@groupe-profero.com"], ["contact@groupe-profero.com"]]);
  const confPro = construireConfirmation({ reponse: repPro, referenceOpp: "OPP-2026-9999", prospect: {} });
  assert.equal(`${confPro.html}${confPro.text}${confPro.replyTo}`.includes("alice@groupe-profero.com"), false, "confirmation : coordonnées générales");
  // Sans adresse interne (version validée avant) : repli sur l'adresse publiée, puis contact@ seul.
  const repli = construireDemandeInterne({ reponse: s.rep, referenceOpp: "OPP-2026-9999", demande, recueLe: "2026-12-10T10:00:00.000Z" });
  assert.deepEqual(repli.to, ["contact@groupe-profero.com"]);
  // Colonne incohérente (carte figée alors que décochée) : la réponse serveur retire ce qui est propre à la carte.
  const incoherente = { ...s.col, coordonnees: CONTACT_ALICE };
  const rep = reponsePublique(incoherente, { opportuniteId: OPP_ID });
  assert.equal(rep.coordonnees.source, "general");
  assert.equal(JSON.stringify(rep).includes(M.waConseiller.split("/")[1]), false);
  assert.equal(JSON.stringify(rep).includes(M.rdv), false);
});

// ─── 6. Pagination A4 ────────────────────────────────────────────────────────
test("6. pagination A4 : un bloc retiré n'est ni rendu ni mesuré ; un plan calculé avec lui n'est pas réutilisé", () => {
  const tout = validee(undefined), sans = validee({ projet: false, points_forts: false, financement: false, logements: false });
  for (const v of ["A", "C"]) {
    const pt = { ...pubDe(tout.o, tout.v), variante: v }, ps = { ...pubDe(sans.o, sans.v), variante: v };
    const planTout = construireFiche(pt).plan;
    for (const k of ["projet", "points", "financement", "logements"]) {
      assert.ok(blocsDuPlan(planTout).includes(k), `${v} : ${k} présent par défaut`);
      assert.equal(blocsDuPlan(construireFiche(ps).plan).includes(k), false, `${v} : ${k} absent du plan`);
      assert.equal(construireFiche(ps, { mesure: true }).corps.includes(`data-bloc="${k}"`), false, `${v} : ${k} absent du document de mesure`);
    }
    // Plan multi-pages calculé avec les blocs : périmé → la fiche ne le suit pas (nouvelle mesure).
    const fige = { ...planTout, mode: "normal", pages: [planTout.pages[0], { facteur: 1, rangs: [] }] };
    assert.equal(construireFiche(ps, { plan: fige }).plan.mesure, false);
  }
});

// ─── 7. Éditeur et contrôles : aucune règle inventée ─────────────────────────
test("7. contrôles : tout retiré sauf l'obligatoire → rien de spécial ; plan de financement retiré avec un chiffre financier affiché → permis", () => {
  const tout = Object.fromEntries(INFORMATIONS_ACTIVABLES.map((i) => [i.cle, false]));
  const conf = normaliserPresentation(presentationDe(tout), { opportunite: opp(tout), donnees: donnees(), photos });
  assert.deepEqual(controlerPresentation(conf, { donnees: donnees() }).problemes, [], "points forts retirés : leur nombre n'est plus exigé");
  const { o, v } = validee(tout);
  const col = donneesPubliquesAFiger({ opportunite: o, version: v, bien, reglages: REGLAGES });
  assert.deepEqual(controlerDiffusabilite({ opportunite: o, version: v, pub: col, aujourdhui: "2026-12-10" }).raisons, []);
  const conf2 = normaliserPresentation(presentationDe({ financement: false }), { opportunite: opp({ financement: false }), donnees: donnees(), photos });
  assert.ok(conf2.indicateurs.includes("coutTransformation"), "un chiffre clé financier reste choisi");
  assert.deepEqual(controlerPresentation(conf2, { donnees: donnees() }).problemes, []);
  // Points forts NON retirés : la règle d'avant (3 à 6) s'applique toujours.
  const conf3 = normaliserPresentation({ ...presentationDe(), points_forts: ["Un seul"] }, { opportunite: opp(), donnees: donnees(), photos });
  assert.equal(controlerPresentation(conf3, { donnees: donnees() }).complete, false);
});
test("7b. éditeur : une case seulement pour un bloc qui a des données ; section verrouillée après validation", () => {
  const vide = construireDonneesPubliquesCompletes({ opportunite: { strategie: "division", selection: { presentation: { informations: { financement: false } } } }, version: null, bien: null, reglages: REGLAGES });
  assert.deepEqual(informationsDisponibles(vide), { financement: false, logements: false, carte_ville: false, points_forts: false, projet: false, conseiller: false });
  const plein = construireDonneesPubliquesCompletes({ opportunite: opp({ financement: false, projet: false }), version: brouillon(), bien, reglages: REGLAGES, contact: CONTACT_ALICE });
  assert.deepEqual(informationsDisponibles(plein, { carteDisponible: true }), { financement: true, logements: true, carte_ville: true, points_forts: true, projet: true, conseiller: true }, "les données complètes ignorent le choix");
  assert.equal(informationsDisponibles(pubDe(opp(), brouillon()), { conseillerPossible: true }).conseiller, true, "carte ajoutée à la validation : case proposée");
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes('titre="Informations publiées"') && ed.includes("toujours affiché") && ed.includes("INFORMATIONS_OBLIGATOIRES.map"));
  assert.ok(/<input type="checkbox" checked disabled readOnly \/>/.test(ed), "obligatoires cochées et grisées");
  assert.ok(/checked=\{confPropre\.informations\[b\.cle\]\} disabled=\{dsp\}/.test(ed), "verrouillée comme le reste (version validée)");
  assert.ok(ed.includes("disponibles[b.cle]"), "case seulement si le bloc a des données");
  assert.equal(ed.includes('titre="Blocs visibles"'), false, "l'ancienne section est remplacée");
});

// ─── 8. Un seul module qui décide ; branchements ─────────────────────────────
test("8. un seul module décide (informationsPubliees.mjs) ; modules purs ; façade ; journal ; workflow", () => {
  const mod = lire("src/Invest/opportunites/supports/informationsPubliees.mjs");
  assert.equal(/^import\s/m.test(mod), false, "module pur sans import");
  assert.equal(/supabase|Date\.now|new Date|Math\.random|fetch\(/.test(mod.replace(/\/\/.*$/gm, "")), false, "aucun accès base, horloge ni effet de bord");
  assert.equal(lire("src/Invest/opportunites/supports/informationsPubliees.js").trim(), 'export * from "./informationsPubliees.mjs";');
  assert.ok(lire("src/Invest/opportunites/supports/donneesPubliques.mjs").includes("visibiliteInformations(conf, { heritee })"));
  assert.ok(lire("src/Invest/opportunites/pagePublique.mjs").includes("visibiliteFigee(c)"), "liste blanche serveur");
  assert.ok(lire("src/PagePublique/PageOpportunitePublique.jsx").includes("rep.carte_ville === false"));
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Plan v2 : saisie des contraintes"), k = j.indexOf("les informations publiées");
  assert.ok(i > 0 && k > i && j.slice(i, k).includes('date: "2026-12-10"'), "entrée du journal datée 2026-12-10, après l'entrée « contraintes »");
  assert.ok(lire(".github/workflows/verify-invest-opportunites-blocs-publies.yml").includes("node scripts/verif-invest-opportunites-blocs-publies.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(ko ? 1 : 0);
