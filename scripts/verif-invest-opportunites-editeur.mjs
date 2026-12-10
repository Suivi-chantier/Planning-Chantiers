#!/usr/bin/env node
// Vérifie la tâche 10 des Opportunités investisseurs : éditeur de présentation,
// photos figées dans la version validée, données publiques par liste blanche,
// rendus HTML (fiche variantes A et C, image 1080 × 1350) et réglages admin.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-editeur.mjs
import assert from "node:assert/strict";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { evaluerChecklist, controlerConfidentialite, empreintePhotosRetenues } from "../src/Invest/opportunites/checklist.mjs";
import { ligneOpportunite } from "../src/Invest/opportunites/listeOpportunites.mjs";
import {
  photosAFiger, photosDeVersion, photoPrincipaleAffichee, cheminsProteges, cheminsASupprimer, retirerPhoto, selectionAvecPhotos,
} from "../src/Invest/opportunites/photosOpportunite.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import {
  CLE_REGLAGES_MODELES, reglagesParDefaut, normaliserReglages, validerReglages, mentionsPropres, dureeValiditeJours, lireReglagesPlanningConfig, ACCOMPAGNEMENT_DEFAUT,
} from "../src/Invest/opportunites/supports/reglagesModeles.mjs";
import {
  FORMATS, BLOCS, normaliserPresentation, controlerPresentation, figerPresentation, messageFormatAVenir, selectionAvecPresentation,
} from "../src/Invest/opportunites/supports/presentation.mjs";
import { indicateursProposes } from "../src/Invest/opportunites/supports/indicateursPublics.mjs";
import { construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlFicheCommerciale, construireFiche } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlImageDiffusion, construireImage } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { esc } from "../src/Invest/opportunites/supports/commun.mjs";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives, avec des PIÈGES : tout ce qui ne doit jamais sortir ──
const PIEGES = {
  adresse: "7 impasse des Lilas", mot_adresse: "Lilas", agence: "Agence-Piege-Immo", vendeur: "VENDEUR-PIEGE Durand", lien: "annonces.example/abc123-piege",
  note: "NOTE-INTERNE-PIEGE", negociation: "HISTORIQUE-NEGO-PIEGE", reference: "OPP-2026-9999", bien_id: "bien-piege-42", chemin: "opp-piege/photo-a.jpg",
  prix_negocie: "187654", prix_negocie_espace: "187 654", travaux: "53217", travaux_espace: "53 217", cle_api: "CLE-PIEGE",
};
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
    taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
  note_interne: PIEGES.note,
};
const bien = {
  id: PIEGES.bien_id, adresse: PIEGES.adresse, ville: "Exempleville", code_postal: "99999", agence: PIEGES.agence, lien_annonce: `https://${PIEGES.lien}`,
  vendeur: PIEGES.vendeur, prix_vente: 187654, prix_negocie: 187654, notes: PIEGES.note,
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const simulation = simulationsDuBien(bien)[0];
const complet = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
const incomplet = construireSource({ bien, simulation, strategie: "locatif", saisies: { ...COMPLET, honoraires: "" } }).donnees; // honoraires à confirmer

const photosSel = [
  { chemin: PIEGES.chemin, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: "dossier:principale" },
  { chemin: "opp-piege/photo-b.jpg", ordre: 2, principale: false, droits_verifies: true, origine: "propre", source: null },
  { chemin: "opp-piege/photo-c.jpg", ordre: 3, principale: false, droits_verifies: true, origine: "agence", source: null },
];
const URLS = { [PIEGES.chemin]: "https://signe.example/a?jeton=1", "opp-piege/photo-b.jpg": "https://signe.example/b?jeton=2", "opp-piege/photo-c.jpg": "https://signe.example/c?jeton=3" };
const REGLAGES = { variante_fiche: "A", mentions_defaut: ["Document non contractuel."], coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (patch = {}) => ({
  id: "opp-1", reference: PIEGES.reference, statut: "en_preparation", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués, dans un secteur recherché.", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"],
  risques: ["Vacance possible"], secteur_public: "Exempleville", consultant_id: "u-prep",
  adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, lien_annonce: PIEGES.lien, prix_negocie: PIEGES.prix_negocie,
  notes_internes: PIEGES.note, commentaires_internes: PIEGES.note, historique_negociation: PIEGES.negociation,
  selection: { photos: photosSel }, ...patch,
});
const brouillon = (donnees, patch = {}) => ({ id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: [], ...patch });
const pubDe = (o = opp(), v = brouillon(complet), extra = {}) => construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS, ...extra });
const TOUS_PIEGES = Object.values(PIEGES).filter((p) => !["chemin"].includes(p));
function aucunPiege(texte, contexte) {
  for (const p of [...TOUS_PIEGES, PIEGES.chemin]) assert.equal(String(texte).includes(p), false, `« ${p} » ne doit pas figurer ${contexte}`);
  assert.equal(/\b187[\s  ]?654\b/.test(texte), false, `prix négocié ${contexte}`);
  assert.equal(/\b53[\s  ]?217\b/.test(texte), false, `budget travaux ${contexte}`);
}

// ─── Données publiques : liste blanche ───────────────────────────────────────
test("1. données publiques : aucun champ piège (adresse, vendeur, agence, lien, prix négocié, notes, historique, identifiants) dans l'objet", () => {
  const pub = pubDe();
  const json = JSON.stringify(pub);
  aucunPiege(json, "dans les données publiques");
  assert.equal(pub.ville, "Exempleville");
  assert.equal(pub.secteur, "Exempleville");
  assert.deepEqual(Object.keys(pub).sort(), ["accroche", "alertes", "blocs", "coordonnees", "description", "financement", "format", "indicateurs", "informations", "localisation", "logements", "mentions", "photos", "points_forts", "reference_bien", "risques", "secteur", "strategie", "titre", "validite", "variante", "version", "ville"].sort(),
    "l'objet public a exactement les champs de la liste blanche (reference_bien : décision de Matthieu du 09/12/2026, tâche 3c réseaux ; informations : visibilité des blocs, tâche 3l réseaux)");
});
test("1b. une colonne nouvelle sur l'opportunité ne sort pas (liste blanche, pas filtre)", () => {
  const pub = pubDe(opp({ nouvelle_colonne_secrete: "SECRET-FUTUR", sous: { x: "SECRET-FUTUR" } }), brouillon({ ...complet, secret_futur: "SECRET-FUTUR" }));
  assert.equal(JSON.stringify(pub).includes("SECRET-FUTUR"), false);
});
test("1c. une configuration de présentation piégée (clés inconnues) est nettoyée", () => {
  const brut = { titre: "T", adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, style: { couleur: "#ff0000", police: "Comic Sans" }, format: "fiche", photos: [PIEGES.chemin, "hors-selection.jpg"] };
  const conf = normaliserPresentation(brut, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.equal(JSON.stringify(conf).includes(PIEGES.adresse), false);
  assert.equal("style" in conf, false, "aucune clé de couleur ni de typographie");
  assert.deepEqual(conf.photos, [PIEGES.chemin], "photo hors sélection écartée");
});
test("1d. aucun poste de coût (prix d'acquisition, travaux) dans le financement public ; honoraires sur une ligne distincte", () => {
  const pub = pubDe();
  const libelles = pub.financement.map((l) => l.libelle);
  assert.deepEqual(libelles, ["Investissement global", "dont honoraires Profero Invest", "Apport", "Montant emprunté", "Mensualité estimée"]);
  assert.equal(pub.financement[1].texte.replace(/\s/g, ""), "5000€");
});
test("1e. les logements : type et loyer estimé, jamais d'identifiant ni de valeur de revente ; loyer à 0 = à confirmer", () => {
  const sim0 = construireSource({ bien, simulation: { ...simulation, donnees: { ...simDonnees, lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 0 }] } }, strategie: "locatif", saisies: COMPLET }).donnees;
  const pub = pubDe(opp(), brouillon(sim0));
  assert.equal(pub.logements.length, 2);
  assert.equal(pub.logements[0].loyer.replace(/\s/g, ""), "600€/mois");
  assert.equal(pub.logements[1].aConfirmer, true);
  assert.equal(pub.logements[1].loyer, "à confirmer");
});

// ─── Indicateurs ─────────────────────────────────────────────────────────────
test("2. indicateurs proposés par `indicateursParStrategie` ; ceux « à confirmer » sont visibles mais non sélectionnables", () => {
  const p = indicateursProposes(incomplet);
  const global = p.find((i) => i.cle === "investissementGlobal");
  assert.ok(global, "visible");
  assert.equal(global.selectionnable, false);
  assert.ok(global.raison && /honoraires/i.test(global.raison), `raison : ${global.raison}`);
  assert.equal(global.texte, "à confirmer");
  const sel = indicateursProposes(complet).filter((i) => i.selectionnable);
  assert.ok(sel.length >= 4, `au moins 4 évaluables (${sel.length})`);
  assert.equal(indicateursProposes({}).length, 0);
  assert.equal(indicateursProposes(null).length, 0);
});
test("2b. un indicateur « à confirmer » retiré de la configuration, même demandé ; 6 au plus", () => {
  const conf = normaliserPresentation({ indicateurs: ["investissementGlobal", "loyersAnnuels", "rentabiliteNette"] }, { opportunite: opp(), donnees: incomplet, photos: photosSel });
  assert.equal(conf.indicateurs.includes("investissementGlobal"), false);
  const tous = indicateursProposes(complet).filter((i) => i.selectionnable).map((i) => i.cle);
  const surcharge = normaliserPresentation({ indicateurs: [...tous, ...tous] }, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.ok(surcharge.indicateurs.length <= 6);
  assert.equal(new Set(surcharge.indicateurs).size, surcharge.indicateurs.length, "sans doublon");
});
test("2c. par défaut : 4 indicateurs évaluables choisis ; contrôle 4 à 6", () => {
  const conf = normaliserPresentation(undefined, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.equal(conf.indicateurs.length, 4);
  assert.equal(controlerPresentation(conf, { donnees: complet }).complete, true);
  const trois = { ...conf, indicateurs: conf.indicateurs.slice(0, 3) };
  assert.equal(controlerPresentation(trois, { donnees: complet }).complete, false);
  assert.ok(controlerPresentation(trois, { donnees: complet }).problemes.some((m) => /indicateurs/.test(m)));
  const peu = normaliserPresentation(undefined, { opportunite: opp(), donnees: incomplet, photos: photosSel });
  assert.ok(controlerPresentation(peu, { donnees: incomplet }).problemes.some((m) => /évaluable/.test(m)), "pas assez d'indicateurs évaluables : signalé");
});
test("2d. le texte d'un indicateur vient du moteur : rentabilité en pourcentage, jamais en ratio", () => {
  const rn = indicateursProposes(complet).find((i) => i.cle === "rentabiliteNette");
  assert.ok(/^-?\d+,\d %$/.test(rn.texte), rn.texte);
  assert.ok(rn.valeur < 1, "le moteur renvoie un ratio");
});

// ─── Points forts, photos, blocs, formats ────────────────────────────────────
test("3. points forts : 3 à 6 contrôlés ; au-delà de 6, coupés", () => {
  const base = normaliserPresentation(undefined, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.equal(base.points_forts.length, 3);
  assert.equal(controlerPresentation(base, { donnees: complet }).complete, true);
  const deux = { ...base, points_forts: ["a", "b"] };
  assert.ok(controlerPresentation(deux, { donnees: complet }).problemes.some((m) => /points forts/.test(m)));
  const dix = normaliserPresentation({ points_forts: Array.from({ length: 10 }, (_, i) => `Point ${i + 1}`) }, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.equal(dix.points_forts.length, 6);
  const texte = normaliserPresentation({ points_forts: "- un\n• deux\n\n3) trois" }, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.deepEqual(texte.points_forts, ["un", "deux", "trois"]);
});
test("3b. photos : choix et ordre parmi la sélection, la première choisie est la principale du support", () => {
  const conf = normaliserPresentation({ photos: ["opp-piege/photo-c.jpg", PIEGES.chemin] }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const pub = pubDe(opp({ selection: { photos: photosSel, presentation: conf } }));
  assert.deepEqual(pub.photos.map((p) => p.url), [URLS["opp-piege/photo-c.jpg"], URLS[PIEGES.chemin]]);
  assert.equal(pub.photos[0].principale, true);
  assert.equal(pub.photos[1].principale, false);
  const sansUrl = construireDonneesPubliques({ opportunite: opp(), version: brouillon(complet), bien, reglages: REGLAGES, urlsPhotos: {} });
  assert.equal(sansUrl.photos.length, 0, "une photo sans lien n'est pas affichée");
});
test("3c. blocs visibles : un bloc masqué disparaît des données publiques et du HTML", () => {
  // Anciens « blocs visibles » : respectés tels quels pour une version VALIDÉE avant la tâche 3l
  // réseaux (configuration figée sans clé `informations`) ; un brouillon suit les informations publiées.
  const { informations: _sansChoix, ...conf } = normaliserPresentation({ blocs: { financement: false, lots: false, risques: false, localisation: false } }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const valideeAvant = brouillon({ ...complet, presentation: { ...conf, modele: REGLAGES } }, { validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" });
  const pub = pubDe(opp({ selection: { photos: photosSel, presentation: conf } }), valideeAvant);
  assert.deepEqual([pub.financement, pub.logements, pub.risques, pub.localisation], [[], [], [], null]);
  // Brouillon (tâche 3l réseaux) : plan de financement et logements retirés ; points d'attention et localisation obligatoires.
  const confNeuve = normaliserPresentation({ blocs: { risques: false, localisation: false }, informations: { financement: false, logements: false, risques: false, localisation: false } }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const pubNeuve = pubDe(opp({ selection: { photos: photosSel, presentation: confNeuve } }));
  assert.deepEqual([pubNeuve.financement, pubNeuve.logements], [[], []]);
  assert.deepEqual(pubNeuve.risques, ["Vacance possible"], "points d'attention non retirables");
  assert.ok(pubNeuve.localisation?.ville, "localisation non retirable");
  assert.equal(construireHtmlFicheCommerciale(pubNeuve).includes("Financement et investissement"), false);
  const html = construireHtmlFicheCommerciale(pub);
  assert.equal(html.includes("Financement et investissement"), false);
  assert.equal(html.includes("Vacance possible"), false);
  assert.equal(html.includes(esc(MENTION_PREVISIONNELLE)), true, "la mention reste, même sans aucun bloc");
  assert.deepEqual(BLOCS.map((b) => b.cle), ["financement", "lots", "risques", "localisation"]);
});
test("3d. formats : fiche, image et mémorandum ont un rendu, le texte annonce sa tâche", () => {
  assert.deepEqual(FORMATS.map((f) => [f.id, f.rendu]), [["fiche", true], ["image", true], ["memorandum", true], ["texte", true]]);
  assert.equal(messageFormatAVenir("fiche"), null);
  assert.equal(messageFormatAVenir("memorandum"), null);
  assert.equal(messageFormatAVenir("texte"), null);
  assert.equal(normaliserPresentation({ format: "inconnu" }, { opportunite: opp(), donnees: complet }).format, "fiche");
});

// ─── Mention obligatoire ─────────────────────────────────────────────────────
test("4. la mention prévisionnelle n'est pas retirable : écartée des listes, toujours première, dans chaque rendu", () => {
  assert.deepEqual(mentionsPropres([MENTION_PREVISIONNELLE, "  Autre mention.  ", MENTION_PREVISIONNELLE.toUpperCase(), "autre mention"]), ["Autre mention."]);
  const conf = normaliserPresentation({ mentions: [MENTION_PREVISIONNELLE] }, { opportunite: opp(), donnees: complet, photos: photosSel });
  assert.deepEqual(conf.mentions, []);
  const pub = pubDe(opp({ selection: { photos: photosSel, presentation: { ...conf, blocs: { financement: false, lots: false, risques: false, localisation: false }, mentions: [] } } }), brouillon(complet), { reglages: { ...REGLAGES, mentions_defaut: [] } });
  assert.equal(pub.mentions[0], MENTION_PREVISIONNELLE);
  const attendue = esc(MENTION_PREVISIONNELLE);
  assert.ok(construireHtmlFicheCommerciale({ ...pub, variante: "A" }).includes(attendue), "fiche A");
  assert.ok(construireHtmlFicheCommerciale({ ...pub, variante: "C" }).includes(attendue), "fiche C");
  assert.ok(construireHtmlImageDiffusion(pub).includes(attendue), "image");
});
test("4b. mentions par défaut (admin) et complémentaires (consultant) ajoutées après la mention obligatoire", () => {
  const conf = normaliserPresentation({ mentions: ["Frais de dossier en sus."] }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const pub = pubDe(opp({ selection: { photos: photosSel, presentation: conf } }));
  assert.deepEqual(pub.mentions, [MENTION_PREVISIONNELLE, "Document non contractuel.", "Frais de dossier en sus."]);
});

// ─── HTML des rendus ─────────────────────────────────────────────────────────
test("5. fiche A et fiche C : HTML sans aucune donnée interdite, avec la charte et les polices", () => {
  const pub = pubDe();
  for (const v of ["A", "C"]) {
    const html = construireHtmlFicheCommerciale({ ...pub, variante: v });
    aucunPiege(html, `dans la fiche ${v}`);
    assert.ok(html.includes("#071426") && html.includes("#d6a84c"), "bleu nuit et or");
    assert.ok(html.includes("Barlow+Condensed") && html.includes("Inter"), "polices de la charte");
    assert.ok(html.includes("pf-logo-groupe") && html.includes("PROFERO") && !html.includes("profero-invest-h"), "logo Groupe, plus l'ancien");
    assert.ok(html.includes("Immeuble de rapport") && html.includes("Exempleville"));
    assert.ok(html.includes("contact@exemple.test"), "coordonnées commerciales");
    assert.ok(html.includes("Valable 30 jours"), "validité");
    assert.ok(html.includes("https://signe.example/a?jeton=1".replace(/&/g, "&amp;")), "photo principale (lien temporaire)");
  }
  assert.notEqual(construireFiche({ ...pub, variante: "A" }).classe, construireFiche({ ...pub, variante: "C" }).classe);
});
test("5b. image de diffusion 1080 × 1350 : HTML sans donnée interdite", () => {
  const html = construireHtmlImageDiffusion(pubDe());
  aucunPiege(html, "dans l'image");
  assert.ok(/width:1080px;height:1350px/.test(html));
  assert.equal(construireImage(pubDe()).largeur, 1080);
  assert.equal(construireImage(pubDe()).hauteur, 1350);
  assert.ok(html.includes("Immeuble de rapport"));
});
test("5c. un texte saisi est échappé (pas de balise injectée) ; une URL d'image dangereuse n'est pas reprise", () => {
  const pub = { ...pubDe(), titre: "<script>alert(1)</script>", accroche: "a & b", photos: [{ url: "javascript:alert(1)", principale: true }] };
  for (const html of [construireHtmlFicheCommerciale(pub), construireHtmlImageDiffusion(pub)]) {
    assert.equal(html.includes("<script>alert(1)"), false);
    assert.ok(html.includes("&lt;script&gt;"));
    assert.equal(html.includes("javascript:"), false);
  }
});
test("5d. l'aperçu n'a aucun élément de style réglable par le consultant (aucune clé de couleur ni de police)", () => {
  const conf = normaliserPresentation({ couleur: "#ff0000", police: "Comic Sans", css: "body{display:none}" }, { opportunite: opp(), donnees: complet });
  assert.deepEqual(Object.keys(conf).sort(), ["accroche", "blocs", "description", "environnement", "format", "hypotheses", "indicateurs", "informations", "mentions", "photos", "points_forts", "programme", "titre"]);
  assert.deepEqual(Object.values(conf.informations).every((v) => v === true), true, "informations publiées : uniquement des booléens");
});
test("5e. contenu vide : rendu sans plantage ni faux chiffre (aucune version)", () => {
  const pub = construireDonneesPubliques({ opportunite: { strategie: "locatif" }, version: null, bien: null, reglages: null, urlsPhotos: {} });
  assert.deepEqual(pub.indicateurs, []);
  assert.ok(construireHtmlFicheCommerciale(pub).includes(esc(MENTION_PREVISIONNELLE)));
  assert.ok(construireHtmlImageDiffusion(pub).includes(esc(MENTION_PREVISIONNELLE)));
});
test("5f. alerte de confidentialité : un texte contenant l'adresse est signalé dans l'aperçu", () => {
  const conf = normaliserPresentation({ description: `Situé 7 impasse des Lilas, appelez le 06 12 34 56 78.` }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const pub = pubDe(opp({ selection: { photos: photosSel, presentation: conf } }));
  assert.ok(pub.alertes.length >= 2);
  assert.ok(pub.alertes.every((a) => !JSON.stringify(a).includes("06 12")), "l'alerte ne recopie pas la donnée");
  const r = controlerConfidentialite({ opportunite: opp({ selection: { photos: photosSel, presentation: conf } }), donnees: complet, bien });
  assert.ok(r.some((x) => /supports/.test(x.lieu)), "la checklist lit aussi les textes de l'éditeur");
});

// ─── Photos figées ───────────────────────────────────────────────────────────
const ctxValidation = (selection, reglages = null) => {
  const o = opp({ selection, statut: "en_attente_validation" });
  const v = brouillon(complet, { checklist: [{ cle: "disponibilite_verifiee", coche: true, date: "2026-11-29" }, { cle: "photos_sans_adresse", coche: true, photos: empreintePhotosRetenues(selection) }] });
  const cl = evaluerChecklist({ donnees: v.donnees, opportunite: o, bien, manuel: v.checklist, aujourdhui: "2026-12-01" });
  return { opportunite: o, version: v, bien: { ...bien, statut: bien.statut }, simulation, utilisateur: { id: "u-admin", role: "admin" }, checklist: cl, maintenant: "2026-12-01T10:00:00.000Z", confirmationPreparateur: false, reglages };
};
const valider = (selection, reglages) => {
  const ctx = ctxValidation(selection, reglages);
  const r = preparerValidation(ctx);
  assert.equal(r.ok, true, JSON.stringify(r.raisons));
  return { ctx, version: { ...ctx.version, ...r.version }, r };
};
test("6. à la validation, la sélection de photos est copiée dans la version (donnees.photos)", () => {
  const { version } = valider({ photos: photosSel });
  assert.deepEqual(version.donnees.photos.map((p) => p.chemin), photosSel.map((p) => p.chemin));
  assert.equal(version.donnees.photos[0].principale, true);
  assert.equal(version.donnees.format, 1, "le format reste 1 : clé facultative");
});
test("6b. la sélection courante change après la validation : la version garde les photos figées", () => {
  const { version } = valider({ photos: photosSel });
  const apres = { photos: retirerPhoto(photosSel, PIEGES.chemin) };
  assert.equal(apres.photos.length, 2);
  assert.deepEqual(photosDeVersion(version, apres).map((p) => p.chemin), photosSel.map((p) => p.chemin), "la validée garde ses 3 photos");
  assert.equal(photoPrincipaleAffichee(apres, version).chemin, PIEGES.chemin);
  const brouillonSel = brouillon(complet);
  assert.deepEqual(photosDeVersion(brouillonSel, apres).map((p) => p.chemin), apres.photos.map((p) => p.chemin), "un brouillon lit la sélection courante");
});
test("6c. version validée avant la tâche 10 (sans donnees.photos) : la sélection courante sert de repli", () => {
  const ancienne = brouillon(complet, { validee_le: "2026-11-30T10:00:00Z" });
  assert.deepEqual(photosDeVersion(ancienne, { photos: photosSel }).map((p) => p.chemin), photosSel.map((p) => p.chemin));
});
test("6d. la liste lit la photo principale figée en priorité", () => {
  const { version } = valider({ photos: photosSel });
  const apres = { photos: [{ chemin: "opp-piege/photo-b.jpg", ordre: 1, principale: true, droits_verifies: true, origine: "propre" }] };
  const l = ligneOpportunite(opp({ selection: apres }), { bien, version, urlsSelection: URLS });
  assert.equal(l.photoChemin, PIEGES.chemin);
  assert.equal(l.photo, URLS[PIEGES.chemin]);
  const l2 = ligneOpportunite(opp({ selection: apres }), { bien, version: brouillon(complet), urlsSelection: URLS });
  assert.equal(l2.photoChemin, "opp-piege/photo-b.jpg");
});
test("6e. retirer une photo de la sélection ne supprime JAMAIS le fichier d'une version validée", () => {
  const { version } = valider({ photos: photosSel });
  const avant = { photos: photosSel };
  const apres = { photos: retirerPhoto(photosSel, PIEGES.chemin) };
  assert.deepEqual(cheminsASupprimer(avant, apres, [version]), [], "figée : fichier gardé");
  assert.ok(cheminsProteges([version]).has(PIEGES.chemin));
  assert.deepEqual(cheminsASupprimer(avant, apres, []), [PIEGES.chemin], "sans version validée : supprimée comme avant");
  assert.deepEqual(cheminsASupprimer(avant, apres, [brouillon(complet, { donnees: { ...complet, photos: photosSel } })]), [PIEGES.chemin], "un brouillon ne protège pas");
  const remplacee = { ...version, remplacee_par: "v2" };
  assert.deepEqual(cheminsASupprimer(avant, apres, [remplacee]), [], "une version remplacée garde ses photos aussi");
  const ajoutee = { photos: [...photosSel, { chemin: "opp-piege/photo-d.jpg", ordre: 4, principale: false, droits_verifies: false, origine: null }] };
  assert.deepEqual(cheminsASupprimer(ajoutee, apres, [version]), ["opp-piege/photo-d.jpg"], "une photo jamais figée est supprimée");
});
test("6f. la sélection écrite conserve la présentation et inversement", () => {
  const conf = normaliserPresentation(undefined, { opportunite: opp(), donnees: complet, photos: photosSel });
  const s1 = selectionAvecPresentation({ photos: photosSel }, conf);
  assert.equal(s1.photos.length, 3);
  assert.ok(s1.presentation);
  const s2 = selectionAvecPhotos(s1, retirerPhoto(photosSel, PIEGES.chemin));
  assert.ok(s2.presentation, "la présentation survit à un changement de photos");
  assert.equal(s2.photos.length, 2);
});

// ─── Configuration figée dans la version ─────────────────────────────────────
test("7. la configuration de présentation est figée dans la version, avec l'instantané des réglages admin", () => {
  const conf = normaliserPresentation({ titre: "Titre figé", mentions: ["Mention figée."] }, { opportunite: opp(), donnees: complet, photos: photosSel });
  const { version } = valider({ photos: photosSel, presentation: conf }, REGLAGES);
  assert.equal(version.donnees.presentation.titre, "Titre figé");
  assert.deepEqual(version.donnees.presentation.modele, normaliserReglages(REGLAGES));
  // Les réglages changent ensuite : le support de la version validée ne bouge pas.
  const nouveaux = { ...REGLAGES, variante_fiche: "C", coordonnees: { nom: "Autre", telephone: "09 99 99 99 99", email: "autre@exemple.test" }, mentions_defaut: ["Mention nouvelle."] };
  const pub = construireDonneesPubliques({ opportunite: opp({ titre: "Titre modifié après", selection: { photos: [], presentation: { titre: "Brouillon suivant" } } }), version, bien, reglages: nouveaux, urlsPhotos: URLS });
  assert.equal(pub.titre, "Titre figé");
  assert.equal(pub.variante, "A");
  assert.equal(pub.coordonnees.email, "contact@exemple.test");
  assert.ok(pub.mentions.includes("Mention figée.") && pub.mentions.includes("Document non contractuel.") && !pub.mentions.includes("Mention nouvelle."));
  assert.equal(pub.photos.length, 3, "photos figées, pas la sélection vide du brouillon suivant");
  assert.equal(pub.validite.validee, true);
  assert.equal(pub.validite.jusquau, "2026-12-31");
});
test("7b. durée de validité : 30 jours par défaut, sinon le réglage ; figée avec la version", () => {
  assert.equal(valider({ photos: photosSel }).version.valide_jusquau, "2026-12-31");
  assert.equal(valider({ photos: photosSel }, { ...REGLAGES, duree_validite_jours: 45 }).version.valide_jusquau, "2027-01-15");
  assert.equal(dureeValiditeJours(null), 30);
  assert.equal(dureeValiditeJours({ duree_validite_jours: "abc" }), 30);
});

// ─── Réglages administrateur ─────────────────────────────────────────────────
test("8. réglages : clé planning_config, valeurs par défaut, normalisation d'une valeur illisible", () => {
  assert.equal(CLE_REGLAGES_MODELES, "opportunites_modeles");
  assert.deepEqual(reglagesParDefaut(), { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "", telephone: "", email: "" }, duree_validite_jours: 30, accompagnement_texte: ACCOMPAGNEMENT_DEFAUT });
  assert.deepEqual(normaliserReglages(null), reglagesParDefaut());
  assert.deepEqual(normaliserReglages("n'importe quoi"), reglagesParDefaut());
  const r = normaliserReglages({ variante_fiche: "Z", duree_validite_jours: 0, mentions_defaut: "pas une liste", coordonnees: 12 });
  assert.equal(r.variante_fiche, "A"); assert.equal(r.duree_validite_jours, 30); assert.deepEqual(r.mentions_defaut, []);
  assert.equal(lireReglagesPlanningConfig(null, null).disponible, true);
  assert.equal(lireReglagesPlanningConfig({ message: "x" }, null).disponible, false, "lecture en échec : signalé, pas de faux réglage silencieux");
  assert.equal(lireReglagesPlanningConfig(null, { value: { variante_fiche: "C" } }).variante_fiche, "C");
});
test("8b. validation d'une saisie : variante, durée, e-mail, téléphone, mention obligatoire, doublons", () => {
  const bon = validerReglages({ variante_fiche: "C", duree_validite_jours: 45, mentions_defaut: ["Une mention"], coordonnees: { nom: "N", telephone: "+33 1 23 45 67 89", email: "a@b.fr" } });
  assert.equal(bon.ok, true); assert.equal(bon.valeur.variante_fiche, "C"); assert.equal(bon.valeur.duree_validite_jours, 45);
  for (const [saisie, motif] of [
    [{ variante_fiche: "B", duree_validite_jours: 30 }, /variante/],
    [{ variante_fiche: "A", duree_validite_jours: 0 }, /durée/],
    [{ variante_fiche: "A", duree_validite_jours: 400 }, /durée/],
    [{ variante_fiche: "A", duree_validite_jours: 30.5 }, /durée/],
    [{ variante_fiche: "A", duree_validite_jours: 30, coordonnees: { email: "pas-un-mail" } }, /e-mail/],
    [{ variante_fiche: "A", duree_validite_jours: 30, coordonnees: { telephone: "abc" } }, /téléphone/],
    [{ variante_fiche: "A", duree_validite_jours: 30, mentions_defaut: [MENTION_PREVISIONNELLE] }, /prévisionnelle/],
    [{ variante_fiche: "A", duree_validite_jours: 30, mentions_defaut: ["Une", "une"] }, /double/],
  ]) {
    const r = validerReglages(saisie);
    assert.equal(r.ok, false, JSON.stringify(saisie));
    assert.ok(r.erreurs.some((e) => motif.test(e)), `${JSON.stringify(saisie)} → ${r.erreurs}`);
    assert.equal(r.valeur, null);
  }
});
test("8c. la variante active vient des réglages : A ou C", () => {
  assert.equal(pubDe(opp(), brouillon(complet), { reglages: { ...REGLAGES, variante_fiche: "C" } }).variante, "C");
  assert.equal(pubDe().variante, "A");
});
test("8d. figerPresentation : résout les valeurs par défaut et ajoute le modèle", () => {
  const f = figerPresentation({ opportunite: opp(), donnees: complet, photos: photosSel, reglages: REGLAGES });
  assert.equal(f.titre, "Immeuble de rapport");
  assert.equal(f.photos.length, 3);
  assert.equal(f.indicateurs.length, 4);
  assert.equal(f.modele.coordonnees.nom, "Équipe Profero Invest");
});

// ─── Exécution ───────────────────────────────────────────────────────────────
let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.log(`  ÉCHEC  ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes (exemple issu des tests, données fictives)`);
process.exit(echecs ? 1 : 0);
