#!/usr/bin/env node
// Vérifie la tâche P2 du projet « Opportunités réseaux sociaux » (étape 2,
// « Visuels de projection ») : import de rendus (3D, home staging, croquis).
//   1. nature par défaut : photo réelle (anciennes photos sans nature comprises) ;
//   2. un rendu ne devient jamais une photo réelle ;
//   3. un rendu n'est jamais la photo principale (opportunité, support, page publique, aperçu de lien) ;
//   4. checklist « au moins une photo réelle, en photo principale » : bloquante ;
//   5. mention « Visuel de projection, non contractuel » sur chaque support qui
//      affiche un rendu (fiche A et C, mémorandum, image de diffusion et ses
//      formats, page publique), absente sinon ; non retirable ;
//   6. figé à la validation ; versions anciennes inchangées ;
//   7. liste blanche publique : seul un booléen `projection` s'ajoute ;
//   8. mention dessinée dans le fichier copié ; dossier `projections/` du bien ;
//   9. module pur, façade, journal, workflow.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-projection.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { evaluerChecklist } from "../src/Invest/opportunites/checklist.mjs";
import { evaluerParcours } from "../src/Invest/opportunites/parcours.mjs";
import { ajouterJours } from "../src/Invest/opportunites/transitions.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import {
  normaliser, ajouterPhoto, designerPrincipale, majPhoto, photosCandidates, evaluerPhotos, evaluerPhotoReelle, photosAFiger, photosDeVersion, photoPrincipaleAffichee,
} from "../src/Invest/opportunites/photosOpportunite.mjs";
import {
  NATURE_REELLE, NATURE_PROJECTION, NATURE_DEFAUT, NATURES, MENTION_PROJECTION, natureDe, estProjection, natureImport, natureFichierBien,
  ordonnerPhotosSupport, photosPagePublique, htmlImageVisuel, cssVisuel, contientProjection, bandeauIncruste, DOSSIER_PROJECTIONS,
} from "../src/Invest/opportunites/natureVisuel.mjs";
import { cheminPhotoBien, candidateImportee, dossierImport } from "../src/Invest/opportunites/importPhotos.mjs";
import { construireDonneesPubliques, construireDonneesMemorandum } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlFicheCommerciale } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { construireHtmlImageDiffusion, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { MENTION_PROJECTION as MENTION_PLAN_LOTS } from "../src/Invest/opportunites/supports/planLots.mjs";
import { reponsePublique, balisesOpenGraph } from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const nbMentions = (html) => (String(html).match(/Visuel de projection, non contractuel/g) || []).length;

// ─── Données fictives ────────────────────────────────────────────────────────
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const BIEN_ID = "33333333-3333-4333-8333-333333333333";
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`; // photo réelle
const R1 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`; // rendu
const R2 = `${OPP_ID}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg`; // rendu
const P2 = `${OPP_ID}/dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg`; // photo réelle
const ADRESSE = "7 impasse des Lilas";
const URLS = Object.fromEntries([P1, R1, R2, P2].map((c, i) => [c, `https://signe.example/${i}?t=${i}`]));
const reelle = (chemin, extra = {}) => ({ chemin, principale: false, droits_verifies: true, origine: "propre", source: null, ...extra });
const rendu = (chemin, extra = {}) => ({ ...reelle(chemin, extra), nature: "projection" });

const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 }, lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
};
const bien = {
  id: BIEN_ID, reference_interne: "PFI-9999", adresse: ADRESSE, ville: "Exempleville", code_postal: "99999", agence: "Agence fictive", statut: "À analyser",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const simulation = simulationsDuBien(bien)[0];
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const donnees = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
const JOUR = "2026-12-10", INSTANT = "2026-12-10T10:00:00.000Z";
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe fictive", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const SEL = [rendu(R1, { principale: true }), reelle(P1), rendu(R2), reelle(P2)];
const opp = (photos = SEL, presentation = undefined) => ({
  id: OPP_ID, reference: "OPP-2026-9999", statut: "en_attente_validation", strategie: "locatif", titre: "Immeuble fictif", accroche: "Deux T2 fictifs",
  description: "Deux appartements fictifs, dans un secteur fictif.", points_forts: ["Point A", "Point B", "Point C"], risques: ["Vacance possible"],
  secteur_public: "Exempleville", consultant_id: "u-prep", a_actualiser: false, ecarts: [],
  selection: { photos: normaliser(photos), ...(presentation ? { presentation } : {}) },
});
const cases = (o) => [{ cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -1) }, { cle: "photos_sans_adresse", coche: true, photos: o.selection.photos.map((p) => p.chemin).sort().join("|") }];
const evalCl = (o) => evaluerChecklist({ donnees, opportunite: o, bien, manuel: cases(o), aujourdhui: JOUR });
const valider = (o) => preparerValidation({
  opportunite: o, version: { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: cases(o) }, bien, simulation,
  utilisateur: { id: "u-admin", role: "admin" }, checklist: evalCl(o), maintenant: INSTANT, reglages: REGLAGES,
});
const pubDe = (o, version = { id: "v1", numero: 1, donnees, validee_le: null }, extra = {}) => construireDonneesPubliques({ opportunite: o, version, bien, reglages: REGLAGES, urlsPhotos: URLS, ...extra });

// ─── 1. Nature par défaut ────────────────────────────────────────────────────
test("1. nature par défaut : photo réelle ; ancienne photo sans nature = photo réelle, sélection inchangée", () => {
  assert.equal(NATURE_DEFAUT, NATURE_REELLE);
  assert.deepEqual(NATURES.map((n) => n.valeur), ["reelle", "projection"], "« Photo réelle » proposée en premier");
  for (const v of [undefined, null, "", "reelle", "Projection", "rendu", 1, {}]) assert.equal(natureImport(v), NATURE_REELLE, String(v));
  assert.equal(natureImport("projection"), NATURE_PROJECTION);
  for (const p of [{}, { nature: "reelle" }, { nature: "PROJECTION" }, null, undefined]) assert.equal(natureDe(p), NATURE_REELLE);
  const ancienne = [{ chemin: "a", ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null }, { chemin: "b", ordre: 2, principale: false, droits_verifies: false, origine: null, source: "fichier:photos/x.jpg" }];
  assert.deepEqual(normaliser(ancienne), ancienne, "sélection d'avant la tâche : identique, aucune clé ajoutée");
  const ajoutee = ajouterPhoto([], { chemin: "c", source: "s" });
  assert.equal("nature" in ajoutee[0], false, "ajout sans nature : photo réelle (clé absente)");
  assert.equal(ajoutee[0].principale, true);
  assert.equal(cheminPhotoBien(BIEN_ID, "facade_1765000000000.jpg"), `biens/${BIEN_ID}/photos/facade_1765000000000.jpg`, "import par défaut : dossier Photos");
  assert.deepEqual(candidateImportee("facade_1765000000000.jpg"), { cle: "fichier:photos/facade_1765000000000.jpg", origine_bien: "fichier", type: "photo", libelle: "facade.jpg", fichier: "photos/facade_1765000000000.jpg" }, "candidate identique à la tâche 3b");
  assert.ok(lire("src/Invest/opportunites/PhotosOpportunite.jsx").includes("useState(NATURE_DEFAUT)"), "l'écran part de « Photo réelle »");
});

// ─── 2. Un rendu ne devient jamais une photo réelle ──────────────────────────
test("2. un rendu reste un rendu : nature fixée à l'import, jamais modifiable, dossier projections/", () => {
  assert.equal(dossierImport("projection"), DOSSIER_PROJECTIONS);
  assert.equal(cheminPhotoBien(BIEN_ID, "rendu_1765000000000.png", "projection"), `biens/${BIEN_ID}/projections/rendu_1765000000000.png`);
  const c = candidateImportee("rendu_1765000000000.png", "projection");
  assert.equal(c.fichier, "projections/rendu_1765000000000.png"); assert.equal(estProjection(c), true);
  // Un fichier du dossier projections/ est TOUJOURS une projection, quel que soit le chemin de sélection.
  const cands = photosCandidates({ bien: {}, fichiers: ["photos/facade_1.jpg", "projections/rendu_1.jpg", { name: "projections/croquis_2.webp" }, "plans/plan.png"] });
  assert.deepEqual(cands.map((x) => [x.fichier, natureDe(x)]), [["photos/facade_1.jpg", "reelle"], ["projections/rendu_1.jpg", "projection"], ["projections/croquis_2.webp", "projection"], ["plans/plan.png", "reelle"]]);
  assert.equal(natureFichierBien("photos/projections/x.jpg"), NATURE_REELLE, "seul le dossier projections/ du bien compte");
  let liste = ajouterPhoto([], { chemin: "r", nature: "projection" });
  assert.equal(liste[0].nature, "projection");
  liste = majPhoto(liste, "r", { droits_verifies: true, origine: "autre", nature: "reelle" });
  assert.equal(liste[0].nature, "projection", "majPhoto ne touche jamais la nature");
  assert.equal(normaliser(normaliser(liste))[0].nature, "projection", "normaliser conserve la nature");
  assert.ok(!/nature/.test(sansCommentaires(lire("src/Invest/opportunites/photosOpportunite.mjs")).match(/export function majPhoto[\s\S]*?\n}/)[0]), "aucun changement de nature après l'ajout");
  // L'import transmet la nature choisie au dossier, à la candidate et à la sélection.
  const imp = lire("src/Invest/opportunites/importPhotosSupabase.js");
  assert.ok(imp.includes("cheminPhotoBien(bien?.id, nom, natureChoisie)") && imp.includes("candidateImportee(nom, natureChoisie)") && imp.includes("nature: natureDe(candidate)"));
});

// ─── 3. Jamais photo principale ──────────────────────────────────────────────
test("3. un rendu n'est jamais la photo principale : opportunité, support, page publique, aperçu de lien", () => {
  const n = normaliser(SEL);
  assert.deepEqual(n.map((p) => [p.chemin, p.principale]), [[R1, false], [P1, true], [R2, false], [P2, false]], "rendu désigné principal → la première photo réelle");
  assert.deepEqual(designerPrincipale(n, R2), n, "désigner un rendu : rien ne change");
  assert.equal(designerPrincipale(n, P2).find((p) => p.principale).chemin, P2, "désigner une photo réelle : accepté");
  const seulsRendus = normaliser([rendu(R1, { principale: true }), rendu(R2)]);
  assert.equal(seulsRendus.some((p) => p.principale), false, "que des rendus : aucune principale");
  assert.equal(photoPrincipaleAffichee({ photos: seulsRendus }, null), null, "la liste des opportunités n'affiche jamais un rendu en vignette");
  // Support : la première photo réelle choisie passe en tête ; sans photo réelle, aucune photo.
  assert.deepEqual(ordonnerPhotosSupport([rendu(R1), rendu(R2), reelle(P2), reelle(P1)]).map((p) => p.chemin), [P2, R1, R2, P1]);
  assert.deepEqual(ordonnerPhotosSupport([rendu(R1), rendu(R2)]), []);
  const pub = pubDe(opp(SEL, { photos: [R1, R2, P2, P1] }));
  assert.equal(pub.photos[0].url, URLS[P2]); assert.equal(pub.photos[0].principale, true); assert.equal(pub.photos[0].projection, undefined);
  assert.equal(pubDe(opp([rendu(R1), rendu(R2)])).photos.length, 0, "support sans photo réelle : aucun rendu seul");
  // Page publique : principale réelle même si la colonne commence par un rendu ou si la première photo manque.
  const rep = reponsePublique({ photos: [{ chemin: R1, projection: true }, { chemin: P1 }, { chemin: R2, projection: true }] }, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual(rep.photos.map((p) => [p.url, p.principale, p.projection === true]), [[URLS[R1], false, true], [URLS[P1], true, false], [URLS[R2], false, true]]);
  const { principale, autres } = photosPagePublique(rep.photos);
  assert.equal(principale.url, URLS[P1]); assert.equal(autres.length, 2);
  assert.equal(photosPagePublique([{ url: URLS[R1], principale: true, projection: true }]).principale, null, "jamais un rendu en grand sur la page");
  const og = balisesOpenGraph(rep, { urlPage: "https://app.example/o/x" });
  assert.ok(og.includes(URLS[P1]) && !og.includes(URLS[R1]) && !og.includes(URLS[R2]), "aperçu de lien : photo réelle");
  const ogRendus = balisesOpenGraph({ photos: [{ url: URLS[R1], principale: true, projection: true }] }, {});
  assert.ok(!ogRendus.includes(URLS[R1]) && ogRendus.includes('twitter:card" content="summary"'), "aperçu sans image plutôt qu'un rendu");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("photosPagePublique(rep.photos)") && !page.includes("rep.photos?.[0]"), "la page lit la même règle");
});

// ─── 4. Checklist ────────────────────────────────────────────────────────────
test("4. checklist « au moins une photo réelle, en photo principale » : bloquante, détail clair", () => {
  const ok = evalCl(opp());
  const item = ok.items.find((i) => i.cle === "photo_reelle");
  assert.ok(item && item.mode === "auto" && item.ok === true, JSON.stringify(item));
  assert.equal(ok.complete, true, JSON.stringify(ok.manquants));
  const cles = ok.items.map((i) => i.cle);
  assert.ok(cles.indexOf("photo_reelle") > cles.indexOf("photos_selectionnees") && cles.indexOf("photos_sans_adresse") === cles.indexOf("droits_photos") + 1, "rangé avec les points photos");
  const ko = evalCl(opp([rendu(R1, { principale: true }), rendu(R2)]));
  const ik = ko.items.find((i) => i.cle === "photo_reelle");
  assert.equal(ik.ok, false); assert.equal(ko.complete, false);
  assert.match(ik.detail, /uniquement 2 visuel\(s\) de projection/);
  assert.ok(ko.manquants.includes(ik.libelle), "bloque l'envoi en validation et la validation");
  assert.equal(valider(opp([rendu(R1, { principale: true }), rendu(R2)])).ok, false, "validation refusée avec seulement des rendus");
  assert.deepEqual(evaluerPhotoReelle([rendu(R1), reelle(P1, { principale: true })]).ok, true);
  assert.equal(evaluerPhotoReelle([]).ok, false);
  assert.equal(evaluerPhotos({ photos: [rendu(R1)] }).selectionnees.detail, "aucune photo réelle pour la photo principale");
  const parcours = evaluerParcours({ opportunite: { ...opp([rendu(R1)]), statut: "en_preparation" }, donnees, checklist: ko });
  assert.ok(parcours.etapes.find((e) => e.cle === "photos").manquants.some((t) => t.startsWith("Au moins une photo réelle")), "le parcours le dit à l'étape Photos");
});

// ─── 5. Mention sur chaque support ───────────────────────────────────────────
const prep = valider(opp(SEL, { photos: [P1, R1, R2, P2] }));
const versionValidee = { ...prep.version, id: "v1", validee_le: INSTANT };
const pubR = pubDe(opp(SEL), versionValidee);
const pubSansRendu = pubDe(opp([reelle(P1, { principale: true }), reelle(P2)], { photos: [P1, P2] }));
test("5. mention présente sur chaque support qui affiche un rendu, absente sinon", () => {
  assert.equal(MENTION_PROJECTION, "Visuel de projection, non contractuel");
  assert.equal(MENTION_PLAN_LOTS, MENTION_PROJECTION, "plan des lots (P1) : même mention, une seule définition");
  assert.deepEqual(pubR.photos.map((p) => p.projection === true), [false, true, true, false]);
  // Fiche A (galerie), fiche C (bande), mémorandum (galerie) : une mention par rendu affiché.
  const ficheA = construireHtmlFicheCommerciale(pubR);
  const ficheC = construireHtmlFicheCommerciale({ ...pubR, variante: "C" });
  const memo = construireHtmlMemorandum(construireDonneesMemorandum({ opportunite: opp(SEL), version: versionValidee, bien, reglages: REGLAGES, urlsPhotos: URLS }));
  for (const [nom, html] of [["fiche A", ficheA], ["fiche C", ficheC], ["mémorandum", memo]]) {
    assert.equal(nbMentions(html), 2, `${nom} : une mention sur chacun des 2 rendus`);
    assert.ok(contientProjection(html) && html.includes(".pj-m{"), `${nom} : mention incrustée sur l'image (style présent)`);
    for (const u of [URLS[R1], URLS[R2]]) {
      const i = html.indexOf(`src="${u}"`);
      assert.ok(i > 0 && html.slice(i, i + 200).includes(MENTION_PROJECTION), `${nom} : mention collée à l'image ${u}`);
    }
  }
  // Sans rendu : aucune mention, aucune règle de style ajoutée.
  for (const html of [construireHtmlFicheCommerciale(pubSansRendu), construireHtmlFicheCommerciale({ ...pubSansRendu, variante: "C" }), construireHtmlMemorandum(construireDonneesMemorandum({ opportunite: opp([reelle(P1, { principale: true }), reelle(P2)], { photos: [P1, P2] }), version: { id: "v1", numero: 1, donnees, validee_le: null }, bien, reglages: REGLAGES, urlsPhotos: URLS }))]) {
    assert.equal(nbMentions(html), 0); assert.equal(/\.pj|class="pj/.test(html), false);
  }
  // Image de diffusion (4 formats) : photo de fond = photo réelle → pas de mention ; si un rendu y arrivait, mention incrustée.
  for (const f of FORMATS_IMAGE) {
    assert.equal(nbMentions(construireHtmlImageDiffusion(pubR, { format: f.id })), 0, `${f.id} : fond réel, pas de mention`);
    const force = { ...pubR, photos: [{ url: URLS[R1], principale: true, projection: true }] };
    const h = construireHtmlImageDiffusion(force, { format: f.id });
    assert.equal(nbMentions(h), 1, `${f.id} : rendu en fond → mention incrustée`);
    assert.ok(contientProjection(h) && h.includes(".pj-plein{"), `${f.id} : style de la mention`);
  }
  // Page publique : la réponse serveur porte la nature, la page incruste la mention sur chaque rendu.
  const rep = reponsePublique(prep.version.donnees_publiques, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual(rep.photos.map((p) => p.projection === true), [false, true, true, false]);
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(/p\.projection\s*\?\s*<span className="pp-pj"[^\n]*data-nature="projection"[^\n]*\{MENTION_PROJECTION\}<\/b>/.test(page), "page publique : mention sur chaque rendu de la galerie");
});

test("6. mention non retirable : indépendante des mentions réglables et des informations publiées", () => {
  const sansMentions = { ...pubR, mentions: [], informations: { financement: false, logements: false, points_forts: false, projet: false, carte_ville: false, conseiller: false } };
  assert.equal(nbMentions(construireHtmlFicheCommerciale(sansMentions)), 2, "liste de mentions vide : la mention des rendus reste");
  const pres = opp(SEL, { photos: [P1, R1, R2], mentions: [] });
  assert.equal(nbMentions(construireHtmlFicheCommerciale(pubDe(pres))), 2);
  assert.equal(pubR.mentions.includes(MENTION_PROJECTION), false, "pas une mention de la liste (qu'on pourrait retirer) : liée à l'image");
  assert.equal(htmlImageVisuel("https://x.example/a.jpg", { projection: true }).includes(MENTION_PROJECTION), true);
  assert.equal(htmlImageVisuel("https://x.example/a.jpg", {}), '<img src="https://x.example/a.jpg" alt="">', "photo réelle : balise identique à avant");
  // Jamais tronquée (« non contr… ») : la mention passe à la ligne sur une petite image.
  const regle = cssVisuel(".x").match(/\.x \.pj-m\{[^}]*\}/)[0];
  assert.ok(!/ellipsis|nowrap|display:none|visibility|opacity/.test(regle) && regle.includes("white-space:normal"), regle);
  // La mention prévisionnelle reste toujours première.
  assert.equal(pubR.mentions[0], MENTION_PREVISIONNELLE);
});

// ─── 7. Figé à la validation ; versions anciennes ────────────────────────────
test("7. figé à la validation ; une version validée avant la tâche reste identique", () => {
  assert.equal(prep.ok, true, JSON.stringify(prep.raisons));
  assert.deepEqual(prep.version.donnees.photos.map((p) => [p.chemin, natureDe(p)]), [[R1, "projection"], [P1, "reelle"], [R2, "projection"], [P2, "reelle"]], "nature figée dans donnees.photos");
  assert.deepEqual(photosAFiger(opp().selection), normaliser(SEL));
  assert.deepEqual(prep.version.donnees_publiques.photos, [{ chemin: P1, principale: true }, { chemin: R1, principale: false, projection: true }, { chemin: R2, principale: false, projection: true }, { chemin: P2, principale: false }]);
  // La sélection courante peut changer : le support lit la version figée.
  const oppChangee = opp([reelle(P2, { principale: true })]);
  assert.deepEqual(pubDe(oppChangee, versionValidee).photos.map((p) => p.projection === true), [false, true, true, false]);
  // Version validée AVANT la tâche (photos sans nature) : mêmes photos, mêmes clés, aucune mention.
  const ancienne = { id: "v0", numero: 1, validee_le: "2026-12-01T10:00:00.000Z", valide_jusquau: "2026-12-31", donnees: { ...donnees, photos: [
    { chemin: P1, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null },
    { chemin: P2, ordre: 2, principale: false, droits_verifies: true, origine: "propre", source: null }] } };
  assert.deepEqual(photosDeVersion(ancienne, null), ancienne.donnees.photos, "photos figées relues à l'identique");
  const pubAnc = pubDe(opp([]), ancienne);
  assert.deepEqual(pubAnc.photos, [{ url: URLS[P1], principale: true }, { url: URLS[P2], principale: false }]);
  assert.deepEqual(donneesPubliquesAFiger({ opportunite: opp([]), version: ancienne, bien, reglages: REGLAGES }).photos, [{ chemin: P1, principale: true }, { chemin: P2, principale: false }]);
  assert.equal(nbMentions(construireHtmlFicheCommerciale(pubAnc)), 0);
  const repAnc = reponsePublique({ photos: [{ chemin: P1, principale: true }, { chemin: P2, principale: false }] }, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual(repAnc.photos, [{ url: URLS[P1], principale: true }, { url: URLS[P2], principale: false }], "réponse publique d'avant : identique");
});

// ─── 8. Liste blanche ────────────────────────────────────────────────────────
test("8. liste blanche publique : seul un booléen « projection » s'ajoute ; jamais d'adresse ni de chemin", () => {
  const polluee = { ...prep.version.donnees_publiques, photos: [
    { chemin: P1, principale: true, nature: "reelle", source: `fichier:projections/${ADRESSE}.jpg`, origine: "agence" },
    { chemin: R1, projection: "oui", nature: "projection", fichier_bien: `biens/${BIEN_ID}/projections/x.jpg` },
    { chemin: R2, projection: true, legende: ADRESSE },
  ] };
  const rep = reponsePublique(polluee, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  for (const p of rep.photos) assert.ok(Object.keys(p).every((k) => ["url", "principale", "projection"].includes(k)), JSON.stringify(p));
  assert.deepEqual(rep.photos.map((p) => p.projection), [undefined, undefined, true], "seul `projection: true` (booléen) passe ; « oui » ou `nature` ignorés");
  const t = JSON.stringify(rep);
  for (const interdit of [ADRESSE, "Lilas", BIEN_ID, "projections/", P1, "agence", "Agence fictive", "187654", "187 654"]) assert.equal(t.includes(interdit), false, interdit);
  const col = JSON.stringify(prep.version.donnees_publiques);
  for (const interdit of [ADRESSE, BIEN_ID, "projections/", "droits_verifies", "origine"]) assert.equal(col.includes(interdit), false, `colonne figée : ${interdit}`);
  // Route serveur : aucune lecture nouvelle (même liste blanche, même colonne).
  const lib = lire("api/_lib/opportunitePublique.js");
  assert.ok(lib.includes("mod.reponsePublique({ ...col, validite: { jusquau } }") && !/nature|projection/.test(sansCommentaires(lib)), "route serveur inchangée");
});

// ─── 9. Mention dans le fichier copié ───────────────────────────────────────
test("9. mention dessinée DANS le fichier copié du rendu ; dossier projections/ listé ; aucune migration ni droit", () => {
  for (const [l, h] of [[2000, 1333], [1333, 2000], [2000, 2000], [400, 300], [120, 90]]) {
    const b = bandeauIncruste(l, h);
    assert.ok(b && b.y >= 0 && b.y + b.hauteur === h && b.taillePolice >= 12, `${l}×${h}`);
    assert.ok(b.marge * 2 + b.texte.length * b.taillePolice * 0.55 <= l * 1.05 || b.taillePolice === 12, `${l}×${h} : texte dans la largeur`);
    assert.equal(b.texte, MENTION_PROJECTION);
  }
  for (const [l, h] of [[0, 10], [10, -1], ["x", 10], [NaN, NaN]]) assert.equal(bandeauIncruste(l, h), null);
  const sup = lire("src/Invest/opportunites/photosSupabase.js");
  assert.ok(sup.includes("redimensionnerEnJpeg(await blobSource(supabase, bienId, candidate), { projection: estProjection(candidate) })"), "la copie d'un rendu porte la mention");
  assert.ok(sup.includes("if (projection) dessinerMention(ctx, d.largeur, d.hauteur);") && sup.includes("bandeauIncruste(largeur, hauteur)"));
  assert.ok(sup.includes('const DOSSIERS_IMAGES = ["photos", "plans", DOSSIER_PROJECTIONS];'), "les rendus déjà déposés restent proposables (comme projections)");
  // Aucune migration, aucun bucket, aucune policy : uniquement des clés JSON existantes et le bucket déjà utilisé.
  for (const f of ["src/Invest/opportunites/natureVisuel.mjs", "src/Invest/opportunites/importPhotos.mjs", "src/Invest/opportunites/photosSupabase.js"]) {
    assert.equal(/create\s+policy|storage\.createBucket|alter\s+table/i.test(lire(f)), false, f);
  }
  assert.ok(lire("src/Invest/opportunites/importPhotos.mjs").includes('export const BUCKET_BIENS = "invest-documents";'));
});

// ─── 10. Écrans ──────────────────────────────────────────────────────────────
test("10. éditeur : choix de la nature à l'import, badge « Projection » partout, rendu jamais « Photo principale »", () => {
  const ecran = lire("src/Invest/opportunites/PhotosOpportunite.jsx");
  assert.ok(ecran.includes("Nature des images à ajouter") && ecran.includes("NATURES.map(") && ecran.includes("nature })"), "nature choisie à l'import et transmise");
  assert.ok((ecran.match(/<BadgeProjection/g) || []).length >= 3, "badge : photos retenues, choix de la nature, photos du bien");
  assert.ok(ecran.includes("disabled={occupe || p.principale || estProjection(p)}"), "bouton « Photo principale » grisé pour un rendu");
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("ordonnerPhotosSupport(photosChoisies)[0]") && (ed.match(/<BadgeProjection/g) || []).length >= 2, "supports : badge et même règle de principale");
});

// ─── 11. Module pur, façade, journal, workflow ───────────────────────────────
test("11. module pur ; façade ; journal ; workflow", () => {
  const mod = sansCommentaires(lire("src/Invest/opportunites/natureVisuel.mjs"));
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|import\.meta|process\.env|^import /m.test(mod), false, "aucun accès, aucune horloge, aucune dépendance");
  assert.equal(lire("src/Invest/opportunites/natureVisuel.js").trim().split("\n").pop(), 'export * from "./natureVisuel.mjs";');
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iM = j.indexOf("la carte du conseiller suit le visiteur"), iP = j.indexOf("importer des visuels de projection");
  assert.ok(iC > 0 && iM > iC && iP > iM, "entrée juste après celle de la tâche 3m, après l'entrée « contraintes »");
  const entree = j.slice(j.lastIndexOf("\n  {\n", iP), j.indexOf("\n  },\n", iP));
  assert.ok(entree.includes('date: "2026-12-10"') && entree.includes('type: "nouveaute"') && entree.includes("Visuel de projection, non contractuel"));
  assert.equal(/\.mjs|selection\.|supabase|policy/i.test(entree), false, "langage métier");
  assert.ok(lire(".github/workflows/verify-invest-opportunites-projection.yml").includes("node scripts/verif-invest-opportunites-projection.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
