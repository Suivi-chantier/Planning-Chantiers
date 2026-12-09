#!/usr/bin/env node
// Vérifie la tâche 1 du projet « Opportunités — réseaux sociaux » : formats
// d'image story 1080 × 1920, carré 1080 × 1080 et paysage 1200 × 627, en plus du
// portrait 1080 × 1350 (inchangé). La conversion en PNG (html2canvas) s'exécute
// dans le navigateur : ici on contrôle le HTML qui lui est confié et les modules.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-formats.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { construireDonneesMemorandum } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import {
  construireImage, construireHtmlImageDiffusion, FORMATS_IMAGE, formatImage, indicateursDuFormat, indicateurChiffre, mentionsImage, couper,
} from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { FILIGRANE_BROUILLON } from "../src/Invest/opportunites/supports/diffusabilite.mjs";
import { IMAGE_LARGEUR, IMAGE_HAUTEUR } from "../src/Invest/opportunites/supports/commun.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { varianteDe, ligneSupport, VARIANTES_IMAGE } from "../src/Invest/opportunites/registre.mjs";
import { cheminSupport, mimeSupport } from "../src/Invest/opportunites/supports/fichiersSupports.mjs";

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
const validee = (donnees, o = opp(), patch = {}) => ({
  id: "v2", numero: 2, validee_le: "2026-11-30T10:00:00Z", valide_jusquau: "2026-12-30",
  donnees: { ...donnees, photos: photosSel, presentation: figerPresentation({ opportunite: o, donnees, photos: photosSel, reglages: REGLAGES }) }, ...patch,
});

const pubDe = (o = opp(), v = validee(locatif, o)) => construireDonneesMemorandum({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
const sansLiensSignes = (h) => h.replace(/https:\/\/signe\.example\/\d\?jeton=\d/g, "");
function aucunPiege(texte, contexte) {
  for (const p of Object.values(PIEGES)) assert.equal(String(texte).includes(p), false, `« ${p} » ne doit pas figurer ${contexte}`);
  assert.equal(/\b187[\s  ]?654\b/.test(texte), false, `prix négocié ${contexte}`);
  assert.equal(/\b53[\s  ]?217\b/.test(texte), false, `budget travaux ${contexte}`);
  assert.equal(/Lilas/.test(texte), false, `mot de l'adresse ${contexte}`);
  for (const cle of ["adresse", "vendeur", "agence", "lien_annonce", "notes_internes", "historique_negociation", "prix_negocie", "prixNegocie", "note_interne"]) {
    assert.equal(new RegExp(`\\b${cle}\\b`).test(texte), false, `clé « ${cle} » ${contexte}`);
  }
}
const NOUVEAUX = ["story", "carre", "paysage"];
const TOUS = ["portrait", ...NOUVEAUX];
const DIMENSIONS = { portrait: [1080, 1350], story: [1080, 1920], carre: [1080, 1080], paysage: [1200, 627] };
const MAX_INDIC = { portrait: 6, story: 4, carre: 3, paysage: 3 };
const nbCartes = (corps) => (corps.match(/<div class="k">/g) || []).length;
const sha = (s) => createHash("sha256").update(s).digest("hex");

// Objet public figé à la main (indépendant du reste du pipeline) pour l'empreinte du portrait.
const PUB_FIXE = {
  strategie: "Locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare", ville: "Exempleville", secteur: "Centre",
  localisation: { ville: "Exempleville", secteur: "Centre" },
  photos: [{ url: "https://signe.example/0?jeton=0", principale: true }],
  indicateurs: [
    { cle: "a", libelle: "Rentabilité nette", texte: "6,1 %", nature: "estimé" },
    { cle: "b", libelle: "Cash-flow", texte: "+120 €/mois", nature: "calculé" },
    { cle: "c", libelle: "Investissement global", texte: "265 000 €", nature: "calculé" },
    { cle: "d", libelle: "Loyers", texte: "1 250 €/mois", nature: "réel" },
    { cle: "e", libelle: "Surface", texte: "80 m²", nature: "réel" },
    { cle: "f", libelle: "Rentabilité brute", texte: "7,2 %", nature: null },
  ],
  mentions: [MENTION_PREVISIONNELLE, "Document non contractuel."],
  coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" },
  validite: { validee: true, jusquau: "2026-12-30", jours: null },
};

// ─── Tests ───────────────────────────────────────────────────────────────────
test("1. quatre formats, dans l'ordre, dimensions exactes déclarées (table, module, racine HTML, feuille de style)", () => {
  assert.deepEqual(FORMATS_IMAGE.map((f) => f.id), TOUS);
  assert.equal(IMAGE_LARGEUR, 1080); assert.equal(IMAGE_HAUTEUR, 1350);
  for (const id of TOUS) {
    const [L, H] = DIMENSIONS[id];
    const f = formatImage(id);
    assert.equal(f.largeur, L, `${id} largeur`); assert.equal(f.hauteur, H, `${id} hauteur`);
    const r = construireImage(pubDe(), { format: id });
    assert.equal(r.largeur, L, `${id} largeur rendue`); assert.equal(r.hauteur, H, `${id} hauteur rendue`);
    assert.ok(r.corps.includes(`style="width:${L}px;height:${H}px"`), `${id} : racine aux bonnes dimensions`);
    assert.ok(r.css.includes(`width:${L}px;height:${H}px`), `${id} : feuille de style aux bonnes dimensions`);
    assert.ok(r.corps.startsWith(`<div class="${r.classe}"`), `${id} : classe racine ${r.classe}`);
    assert.ok(r.css.includes(`.${r.classe}{position:relative`) && r.css.includes("overflow:hidden"), `${id} : cadre fermé (rien ne déborde)`);
  }
  assert.equal(formatImage("inconnu").id, "portrait", "format inconnu → portrait");
});
test("2. le portrait 1080 × 1350 est strictement inchangé (empreinte du rendu d'origine, avec et sans filigrane, 4 et 6 indicateurs)", () => {
  assert.equal(sha(construireHtmlImageDiffusion(PUB_FIXE)), "1d3c489a7f75c34187ddd38cd3f2ad8655b98525871da32a4c720f49ef8e93e8");
  assert.equal(sha(construireHtmlImageDiffusion(PUB_FIXE, { filigrane: "BROUILLON — non diffusable", logoUrl: "https://app.example/logos/groupe-profero-symbole.png" })), "88c9adc4a76de8f4fd81507595ae7866929297671cbc573858ba26e8a0a7cb72");
  assert.equal(sha(construireHtmlImageDiffusion({ ...PUB_FIXE, indicateurs: PUB_FIXE.indicateurs.slice(0, 4) })), "a0034c99b1caf19212385ff44f1189a903a4c1d477d3cef9312e5a29e6c1937b");
  assert.equal(sha(construireImage(PUB_FIXE).corps), "f4f71b8ba2c704acc303c0ad68934038593e5cfafae1a8c8afc989e6740e141e");
  assert.equal(sha(construireImage(PUB_FIXE).css), "f577b6180ab0a3038b71634eb859aac3c2606e180b9bd9aeaeedbdb1b1bfc1d8");
  assert.equal(construireHtmlImageDiffusion(PUB_FIXE, { format: "portrait" }), construireHtmlImageDiffusion(PUB_FIXE), "format « portrait » explicite = défaut");
  assert.equal(construireImage(PUB_FIXE).classe, "pf-image");
});
test("3. même charte : logo Groupe (variante foncée), bleu nuit et or, sur chaque format", () => {
  for (const id of NOUVEAUX) {
    const r = construireImage(pubDe(), { format: id });
    assert.ok(r.corps.includes("pf-logo-groupe") && r.corps.includes("#d6a84c") && !r.corps.includes("profero-invest-h"), `${id} : logo Groupe`);
    assert.ok(r.css.includes("#071426") || r.css.includes("background:#0"), `${id} : fond bleu nuit`);
  }
});
test("4. mention prévisionnelle présente et en entier sur chaque format, même si les données l'ont perdue", () => {
  for (const id of TOUS) assert.ok(construireHtmlImageDiffusion(pubDe(), { format: id }).includes("estimations prévisionnelles"), `${id}`);
  const sansMention = { ...pubDe(), mentions: ["Document non contractuel."] };
  const vide = { titre: "", indicateurs: [], photos: [], mentions: [], coordonnees: {}, localisation: null };
  for (const id of NOUVEAUX) {
    for (const p of [sansMention, vide, null]) {
      const h = construireHtmlImageDiffusion(p, { format: id });
      assert.ok(h.includes(MENTION_PREVISIONNELLE.replace(/'/g, "&#39;")), `${id} : mention rajoutée en entier`);
    }
    const long = { ...pubDe(), mentions: [MENTION_PREVISIONNELLE, "Mention annexe très longue ".repeat(40)] };
    assert.ok(construireHtmlImageDiffusion(long, { format: id }).includes(MENTION_PREVISIONNELLE.replace(/'/g, "&#39;")), `${id} : jamais coupée`);
  }
  assert.equal(mentionsImage({ mentions: [] }).obligatoire, MENTION_PREVISIONNELLE);
});
test("5. filigrane BROUILLON si non diffusable, absent si diffusable, sur chaque format", () => {
  for (const id of TOUS) {
    const avec = construireHtmlImageDiffusion(pubDe(), { format: id, filigrane: FILIGRANE_BROUILLON });
    assert.ok(avec.includes('class="fil"') && avec.includes("BROUILLON"), `${id} : filigrane`);
    const sans = construireHtmlImageDiffusion(pubDe(), { format: id });
    assert.equal(sans.includes('class="fil"') || sans.includes("BROUILLON"), false, `${id} : pas de filigrane`);
  }
});
test("6. aucune donnée interdite (adresse, vendeur, agence, lien d'annonce, prix négocié, notes, chemins) — données pièges", () => {
  for (const id of TOUS) {
    for (const fil of [null, FILIGRANE_BROUILLON]) aucunPiege(sansLiensSignes(construireHtmlImageDiffusion(pubDe(), { format: id, filigrane: fil })), `dans l'image ${id}`);
  }
  // Même si un objet « public » mal construit transportait des champs interdits, l'image ne lit que les champs publics.
  const pollue = { ...pubDe(), ...{ adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, lien_annonce: PIEGES.lien, notes_internes: PIEGES.note, prix_negocie: 187654 } };
  for (const id of NOUVEAUX) aucunPiege(sansLiensSignes(construireHtmlImageDiffusion(pollue, { format: id })), `dans l'image ${id} (objet pollué)`);
});
test("7. « à confirmer » n'est jamais rendu comme un chiffre", () => {
  const pub = { ...pubDe(), indicateurs: [
    { libelle: "Cash-flow", texte: "à confirmer", nature: null },
    { libelle: "Marge", texte: "12 %", nature: "à confirmer" },
    { libelle: "Durée", texte: "", nature: "estimé" },
    { libelle: "Rentabilité brute", texte: "7,2 %", nature: "estimé" },
  ] };
  for (const id of NOUVEAUX) {
    const r = construireImage(pub, { format: id });
    assert.equal(/à confirmer/i.test(r.corps), false, `${id} : pas de « à confirmer »`);
    assert.equal(r.corps.includes("Cash-flow") || r.corps.includes("Marge") || r.corps.includes("Durée"), false, `${id} : indicateurs incomplets écartés`);
    assert.ok(r.corps.includes("7,2 %"), `${id} : vrai chiffre conservé`);
    assert.equal(nbCartes(r.corps), 1);
  }
  assert.equal(indicateurChiffre({ texte: "à confirmer" }), false);
  assert.equal(indicateurChiffre({ texte: "6 %", nature: "à confirmer" }), false);
  assert.equal(indicateurChiffre({ texte: "6 %", nature: "estimé" }), true);
  // Version avec honoraires à confirmer : aucun chiffre incomplet.
  const o = opp();
  for (const id of NOUVEAUX) assert.equal(/à confirmer/i.test(construireImage(pubDe(o, validee(sansHonoraires, o)), { format: id }).corps), false);
});
test("8. nombre maximal d'indicateurs par format (story 4, carré 3, paysage 3 ; portrait inchangé)", () => {
  const six = { ...pubDe(), indicateurs: PUB_FIXE.indicateurs };
  for (const id of TOUS) {
    assert.equal(formatImage(id).indicateursMax, MAX_INDIC[id], `${id} : plafond déclaré`);
    assert.equal(nbCartes(construireImage(six, { format: id }).corps), MAX_INDIC[id], `${id} : cartes rendues`);
    assert.equal(indicateursDuFormat(six, id).length, MAX_INDIC[id]);
  }
  // Les premiers choisis sont gardés, dans l'ordre du consultant.
  assert.deepEqual(indicateursDuFormat(six, "carre").map((i) => i.cle), ["a", "b", "c"]);
  assert.ok(nbCartes(construireImage(pubDe(), { format: "story" }).corps) <= 4);
});
test("9. textes longs coupés proprement (titre, accroche, ville, libellés, mentions annexes) : rien hors cadre", () => {
  const long = "Immeuble exceptionnel ".repeat(30);
  const p = { ...pubDe(), titre: long, accroche: long, ville: long, localisation: { ville: long, secteur: "" }, mentions: [MENTION_PREVISIONNELLE, long],
    indicateurs: [{ libelle: long, texte: "6,1 %", nature: "estimé" }] };
  for (const id of NOUVEAUX) {
    const c = construireImage(p, { format: id }).corps;
    const h1 = c.match(/<h1>([^<]*)<\/h1>/)[1];
    assert.ok(h1.endsWith("…") && h1.length <= 72, `${id} : titre coupé (${h1.length})`);
    const acc = c.match(/<div class="acc">([^<]*)<\/div>/)[1];
    assert.ok(acc.endsWith("…") && acc.length <= 122, `${id} : accroche coupée`);
    const ville = c.match(/<div class="ville">([^<]*)<\/div>/)[1];
    assert.ok(ville.endsWith("…") && ville.length <= 34, `${id} : ville coupée`);
    const lib = c.match(/<div class="k"><b>[^<]*<\/b><i>([^<]*)<\/i>/)[1];
    assert.ok(lib.endsWith("…") && lib.length <= 42, `${id} : libellé coupé`);
    assert.ok(!c.includes(long.trim()), `${id} : aucun texte long recopié tel quel`);
  }
  assert.equal(couper("court", 10), "court");
  assert.equal(couper("un deux trois quatre", 16), "un deux trois…");
  // Garde-fous CSS : hauteurs bornées et cadre fermé.
  for (const id of NOUVEAUX) {
    const css = construireImage(pubDe(), { format: id }).css;
    assert.ok(/ h1\{[^}]*max-height:\d+px;overflow:hidden/.test(css), `${id} : titre borné`);
    assert.ok(/ \.bas\{flex-shrink:0/.test(css), `${id} : le bas (mention) n'est jamais écrasé`);
  }
});
test("10. contenu : photo principale, titre, ville ; story avec appel « Recevoir le dossier »", () => {
  for (const id of NOUVEAUX) {
    const c = construireImage(pubDe(), { format: id }).corps;
    assert.ok(c.includes("https://signe.example/0"), `${id} : photo principale`);
    assert.ok(c.includes("Immeuble de rapport") && c.includes("Exempleville"), `${id} : titre et ville`);
    assert.ok(c.includes("Recevoir le dossier"), `${id} : appel à l'action`);
  }
  assert.ok(construireImage(pubDe(), { format: "story" }).corps.includes('<div class="bouton">Recevoir le dossier</div>'));
  // Sans photo : l'image est produite quand même (pas de balise img vide).
  for (const id of NOUVEAUX) assert.equal(construireImage({ ...pubDe(), photos: [] }, { format: id }).corps.includes("<img class=\"fond\""), false);
});
test("11. registre : variante A (portrait, inchangé), A-story, A-carre, A-paysage ; ligne valide, fichier figé en PNG", () => {
  assert.equal(varianteDe("image"), "A");
  assert.equal(varianteDe("image", { formatImage: "portrait" }), "A");
  assert.equal(varianteDe("image", { formatImage: "story" }), "A-story");
  assert.equal(varianteDe("image", { formatImage: "carre" }), "A-carre");
  assert.equal(varianteDe("image", { formatImage: "paysage" }), "A-paysage");
  assert.equal(varianteDe("image", { formatImage: "inconnu" }), "A");
  for (const f of FORMATS_IMAGE) assert.equal(VARIANTES_IMAGE[f.id], f.variante, `${f.id} : même variante dans les deux tables`);
  const o = { id: "11111111-1111-4111-8111-111111111111" }, v = { id: "22222222-2222-4222-8222-222222222222" };
  for (const id of NOUVEAUX) {
    const l = ligneSupport({ opportunite: o, version: v, type: "image", variante: varianteDe("image", { formatImage: id }), diffusable: true, auteurId: null, chemin: "x" });
    assert.ok(l.ok && l.ligne.variante === `A-${id}` && l.ligne.type === "image", `${id} : ligne`);
    assert.ok(l.ligne.variante.trim() !== "", "contrainte btrim(variante) <> ''");
  }
  assert.ok(cheminSupport(o.id, "33333333-3333-4333-8333-333333333333", "image").endsWith(".png"));
  assert.equal(mimeSupport("image"), "image/png");
});
test("12. module PNG : dimensions du format choisi, nom de fichier avec le format, html2canvas à la demande", () => {
  const src = readFileSync(new URL("../src/Invest/opportunites/supports/imagePng.js", import.meta.url), "utf8");
  assert.ok(/format = "portrait"/.test(src) && /construireImage\(donnees, \{ logoUrl, filigrane, format \}\)/.test(src));
  assert.ok(/scale: 1, width: L, height: H/.test(src) && /fixe\.width = L; fixe\.height = H/.test(src));
  assert.ok(src.includes("querySelector(`.${classe}`)"));
  assert.ok(/await import\("html2canvas"\)/.test(src));
  assert.equal(/^import .*html2canvas/m.test(src), false);
  // Nom de fichier : on reproduit la règle et on contrôle qu'elle est bien écrite.
  assert.ok(src.includes("`${ref}-image.png`") && src.includes("`${ref}-image-${f}.png`"));
});
test("13. éditeur : sélecteur des 4 formats, aperçu aux dimensions du format, téléchargement et registre avec le format", () => {
  const ed = readFileSync(new URL("../src/Invest/opportunites/supports/EditeurSupports.jsx", import.meta.url), "utf8");
  assert.ok(ed.includes("FORMATS_IMAGE.map(") && ed.includes("Format de l'image"));
  assert.ok(ed.includes("genererImagePng(pub, { logoUrl, filigrane, format })"));
  assert.ok(ed.includes("nomFichierImage(opp.reference, format)"));
  assert.ok(ed.includes('varianteDe("image", { formatImage: format })'));
  assert.ok(ed.includes("largeur: fImage.largeur, hauteur: fImage.hauteur"));
  assert.ok(ed.includes("Télécharger l'image (PNG)"));
});
test("14. modules purs : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const m = readFileSync(new URL("../src/Invest/opportunites/supports/imageDiffusion.mjs", import.meta.url), "utf8");
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(m), false);
  const facade = readFileSync(new URL("../src/Invest/opportunites/supports/imageDiffusion.js", import.meta.url), "utf8");
  assert.equal(facade.trim(), 'export * from "./imageDiffusion.mjs";');
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { f(); console.log(`  ok   ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n       ${e.message.split("\n").slice(0, 12).join(" / ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (echecs) process.exit(1);
