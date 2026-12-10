#!/usr/bin/env node
// Vérifie la tâche 3c du projet « Opportunités réseaux sociaux » (retours de
// Matthieu du 09/12/2026 sur la fiche commerciale) :
//   1. référence du bien (Stock de biens) dans le bandeau de chaque support,
//      absente proprement si vide ;
//   2. carte Google de la VILLE (jamais latitude, longitude, adresse ni code
//      postal du bien), repli sans carte ;
//   3. « Logements après travaux » (= lots projetés) au lieu de « Lots créés » ;
//   4. mensualité sans « + », cash-flow inchangé.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucune dépendance, aucun accès à la base.
//   node scripts/verif-invest-opportunites-supports-3c.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculerOperation } from "../src/Invest/calcul/calculOpportunite.mjs";
import { construireDonneesPubliques, construireDonneesMemorandum } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlFicheCommerciale } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlImageDiffusion, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { urlCarteVille, htmlCarteVille, villeCarte, HOTE_CARTE } from "../src/Invest/opportunites/supports/carteVille.mjs";
import { indicateursProposes, texteValeur, ALIAS_INDICATEURS } from "../src/Invest/opportunites/supports/indicateursPublics.mjs";
import { normaliserPresentation, figerPresentation, reglesActuelles, REGLES_SUPPORTS } from "../src/Invest/opportunites/supports/presentation.mjs";
import { reponsePublique } from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives, avec des PIÈGES ───────────────────────────────────────
const REF_BIEN = "PFI-0161";
const CLE = "CLE_FICTIVE_DE_TEST_abcdefghij0123";
const PIEGES = {
  adresse: "7 impasse des Lilas", mot_adresse: "Lilas", code_postal: "49999", latitude: "47.47123", longitude: "-0.55987",
  vendeur: "VENDEUR-PIEGE", agence: "Agence-Piege-Immo", note: "NOTE-INTERNE-PIEGE", reference_opp: "OPP-2026-9999",
};
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const bien = (patch = {}) => ({
  id: "bien-piege-42", reference_interne: REF_BIEN, adresse: PIEGES.adresse, ville: "Angers", code_postal: PIEGES.code_postal,
  latitude: Number(PIEGES.latitude), longitude: Number(PIEGES.longitude), lat: Number(PIEGES.latitude), lng: Number(PIEGES.longitude),
  vendeur: PIEGES.vendeur, agence: PIEGES.agence, notes: PIEGES.note, ...patch,
});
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
const donnees = (strategie = "division") => ({ strategie, resultat, entrees, bien: { ville: { valeur: "Angers", nature: "reel" } } });
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
const URLS = { [P1]: "https://signe.example/p1?token=1" };
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (patch = {}) => ({
  id: OPP_ID, reference: PIEGES.reference_opp, statut: "en_preparation", strategie: "division", titre: "Maison divisée en 4 lots", accroche: "Quatre logements",
  description: "Division d'une maison.", points_forts: ["Gare", "Centre", "Écoles"], risques: ["Délais"], secteur_public: "Angers",
  adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, notes_internes: PIEGES.note,
  selection: { photos: [{ chemin: P1, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null }],
    presentation: { indicateurs: ["surfaceExistante", "lotsCrees", "coutTransformation", "prixRevente"] } }, ...patch,
});
const version = (patch = {}) => ({ id: "v1", numero: 1, donnees: donnees(), validee_le: null, ...patch });
const pubDe = ({ o = opp(), v = version(), b = bien(), variante = "A" } = {}) => construireDonneesPubliques({ opportunite: o, version: v, bien: b, reglages: { ...REGLAGES, variante_fiche: variante }, urlsPhotos: URLS });
// Version validée selon les règles actuelles : présentation figée comme le fait la validation (avec le bien).
const versionValideeNouvelle = (b = bien()) => version({
  donnees: { ...donnees(), presentation: figerPresentation({ opportunite: opp(), donnees: donnees(), photos: opp().selection.photos, reglages: REGLAGES, bien: b }) },
  validee_le: "2026-12-09T10:00:00.000Z", valide_jusquau: "2027-01-08",
});
// Version validée AVANT la tâche 3c : présentation figée sans `regles_supports`, avec « lotsCrees » choisi.
const versionValideeAncienne = () => {
  const conf = normaliserPresentation({ indicateurs: ["surfaceExistante", "lotsCrees", "coutTransformation", "prixRevente"] }, { donnees: donnees(), photos: opp().selection.photos, historique: true });
  return version({ donnees: { ...donnees(), presentation: { ...conf, modele: REGLAGES } }, validee_le: "2026-12-01T10:00:00.000Z", valide_jusquau: "2026-12-31" });
};
const memoDe = ({ o = opp(), v = version(), b = bien() } = {}) => construireDonneesMemorandum({ opportunite: o, version: v, bien: b, reglages: REGLAGES, urlsPhotos: URLS });

function aucunPiege(texte, ou, { saufReferenceOpp = false } = {}) {
  const t = String(texte);
  for (const p of Object.values(PIEGES).filter((x) => !(saufReferenceOpp && x === PIEGES.reference_opp))) assert.equal(t.includes(p), false, `« ${p} » ne doit pas figurer ${ou}`);
  assert.equal(/47[.,]47|0[.,]559/.test(t), false, `aucune coordonnée du bien ${ou}`);
}
const kick = (html) => [...String(html).matchAll(/<div class="kick">([\s\S]*?)<\/div>/g)].map((m) => m[1]);

// ─── 1. Référence du bien dans le bandeau ────────────────────────────────────
test("1. liste blanche : reference_bien = invest_biens.reference_interne, et c'est la seule clé ajoutée", () => {
  const pub = pubDe();
  assert.equal(pub.reference_bien, REF_BIEN);
  assert.deepEqual(Object.keys(pub).sort(), ["accroche", "alertes", "blocs", "coordonnees", "description", "financement", "format", "indicateurs", "informations", "localisation", "logements", "mentions", "photos", "points_forts", "reference_bien", "risques", "secteur", "strategie", "titre", "validite", "variante", "version", "ville"].sort()); // informations : visibilité des blocs (tâche 3l réseaux)
  aucunPiege(JSON.stringify(pub), "dans les données publiques");
  assert.equal(pubDe({ b: bien({ reference_interne: null }) }).reference_bien, "");
  assert.equal(pubDe({ b: null }).reference_bien, "");
});
test("1b. fiche commerciale A et C : « … · Opportunité investisseur · PFI-0161 » / « … · Fiche d'analyse · PFI-0161 »", () => {
  const a = construireHtmlFicheCommerciale(pubDe(), { reference: PIEGES.reference_opp.replace("9999", "0003") });
  assert.deepEqual(kick(a), [`Division · Opportunité investisseur · ${REF_BIEN}`]);
  assert.ok(a.includes("Réf. OPP-2026-0003"), "la référence de l'opportunité reste en pied de page");
  const c = construireHtmlFicheCommerciale(pubDe({ variante: "C" }));
  assert.deepEqual(kick(c), [`Division · Fiche d'analyse · ${REF_BIEN}`]);
});
test("1c. les 4 formats d'image : la référence du bien est dans le bandeau", () => {
  assert.equal(FORMATS_IMAGE.length, 4);
  for (const f of FORMATS_IMAGE) {
    const html = construireHtmlImageDiffusion(pubDe(), { format: f.id });
    assert.equal(kick(html).length, 1, f.id);
    assert.ok(kick(html)[0].endsWith(`Opportunité investisseur · ${REF_BIEN}`), `${f.id} : ${kick(html)[0]}`);
  }
});
test("1d. mémorandum : bandeau de couverture avec la référence du bien (page 1 seulement)", () => {
  const html = construireHtmlMemorandum(memoDe());
  assert.deepEqual(kick(html), [`Division · Opportunité investisseur · ${REF_BIEN}`]);
  assert.ok(html.indexOf('class="kick"') < html.indexOf('data-page="2"'), "sur la première page");
});
test("1e. page publique : reference_bien figée à la validation, rendue par la liste blanche de lecture, affichée dans l'en-tête", () => {
  const v = versionValideeNouvelle();
  const col = donneesPubliquesAFiger({ opportunite: opp(), version: v, bien: bien(), reglages: REGLAGES });
  assert.equal(col.reference_bien, REF_BIEN);
  const rep = reponsePublique({ ...col, reference: PIEGES.reference_opp, adresse: PIEGES.adresse }, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.equal(rep.reference_bien, REF_BIEN);
  aucunPiege(JSON.stringify(rep), "dans la réponse publique");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('[rep.strategie, "Opportunité investisseur", rep.reference_bien].filter(Boolean).join(" · ")'), "en-tête de la page publique");
});
test("1f. référence vide ou absente : rien n'est ajouté (pas de « · » orphelin), sur chaque support ; ancienne version figée sans la clé : chaîne vide", () => {
  for (const b of [bien({ reference_interne: "" }), bien({ reference_interne: "   " }), bien({ reference_interne: undefined }), null]) {
    const pub = pubDe({ b });
    assert.deepEqual(kick(construireHtmlFicheCommerciale(pub)), ["Division · Opportunité investisseur"]);
    assert.deepEqual(kick(construireHtmlFicheCommerciale({ ...pub, variante: "C" })), ["Division · Fiche d'analyse"]);
    for (const f of FORMATS_IMAGE) assert.ok(kick(construireHtmlImageDiffusion(pub, { format: f.id }))[0].endsWith("Opportunité investisseur"), f.id);
    assert.deepEqual(kick(construireHtmlMemorandum(memoDe({ b }))), ["Division · Opportunité investisseur"]);
  }
  const ancienne = reponsePublique({ titre: "T", strategie: "Division", ville: "Angers" }, { opportuniteId: OPP_ID });
  assert.equal(ancienne.reference_bien, "");
  assert.equal(["Division", "Opportunité investisseur", ancienne.reference_bien].filter(Boolean).join(" · "), "Division · Opportunité investisseur");
});
test("1g. une référence piégée est échappée (aucun HTML injecté)", () => {
  const html = construireHtmlFicheCommerciale(pubDe({ b: bien({ reference_interne: "<b>PFI</b>" }) }));
  assert.ok(html.includes("· &lt;b&gt;PFI&lt;/b&gt;") && !html.includes("<b>PFI</b>"));
});

// ─── 2. Carte Google de la ville ─────────────────────────────────────────────
test("2. URL de la carte : construite à partir de la ville seule (+ France), marqueur or, zoom France, clé passée en paramètre", () => {
  const u = urlCarteVille("Angers", { cle: CLE });
  assert.ok(u.startsWith(`${HOTE_CARTE}?`));
  const q = new URL(u).searchParams;
  assert.equal(q.get("markers"), "color:0xD6A84C|Angers,France");
  assert.equal(q.get("center"), "France");
  assert.equal(q.get("zoom"), "5");
  assert.equal(q.get("scale"), "2");
  assert.equal(q.get("language"), "fr");
  assert.equal(q.get("region"), "FR");
  assert.equal(q.get("key"), CLE);
  assert.ok(/^\d+x\d+$/.test(q.get("size")));
  assert.equal(/[0-9]{2}\.[0-9]{3}/.test(u), false, "aucune coordonnée");
});
test("2b. pas de clé, pas de ville, ville avec un numéro ou du balisage : aucune carte", () => {
  for (const c of ["", null, undefined, "courte", "cle avec espaces et caractères !"]) assert.equal(urlCarteVille("Angers", { cle: c }), "", String(c));
  for (const v of ["", "   ", null, 47.47, "7 impasse des Lilas", "49000 Angers", "<script>", "a".repeat(81)]) assert.equal(urlCarteVille(v, { cle: CLE }), "", String(v));
  assert.equal(htmlCarteVille("Angers", { cle: "" }), "");
  assert.equal(villeCarte("Saint-Barthélemy-d'Anjou"), "Saint-Barthélemy-d'Anjou");
});
test("2c. fiche A : carte sous la localisation avec la clé ; jamais latitude, longitude, adresse ni code postal (bien piège)", () => {
  const html = construireHtmlFicheCommerciale(pubDe(), { cleCarte: CLE });
  aucunPiege(html, "dans la fiche avec carte");
  const loc = html.slice(html.indexOf("<h3>Localisation</h3>"));
  assert.ok(loc.indexOf("Adresse communiquée aux investisseurs qualifiés") < loc.indexOf('data-carte="ville"'), "sous la ville et la mention");
  const src = html.match(/<div class="carte" data-carte="ville"><img src="([^"]+)"/)[1].replaceAll("&amp;", "&");
  assert.equal(new URL(src).searchParams.get("markers"), "color:0xD6A84C|Angers,France");
  assert.ok(html.includes('crossorigin="anonymous"'), "lisible pour la capture PDF");
  assert.ok(/onerror="[^"]*remove\(\)/.test(html), "image qui ne charge pas : retirée");
  assert.ok(/\.carte img\{[^}]*height:auto/.test(html) && !/\.carte img\{[^}]*object-fit:cover/.test(html), "image jamais rognée (attribution Google visible)");
});
test("2d. repli : sans clé, aucune carte (fiche A, fiche C, mémorandum) ; jamais de carte sur les images de diffusion", () => {
  assert.equal(construireHtmlFicheCommerciale(pubDe()).includes("maps.googleapis"), false);
  assert.equal(construireHtmlFicheCommerciale(pubDe({ variante: "C" }), { cleCarte: CLE }).includes("maps.googleapis"), false, "fiche C : pas de carte");
  assert.equal(construireHtmlMemorandum(memoDe()).includes("maps.googleapis"), false);
  for (const f of FORMATS_IMAGE) assert.equal(construireHtmlImageDiffusion(pubDe(), { format: f.id, cleCarte: CLE }).includes("maps.googleapis"), false, f.id);
  // Ancien bloc « localisation » masqué : respecté pour une version validée avant la tâche 3l réseaux (sans clé `informations`).
  const presAvant = { ...opp().selection.presentation, blocs: { localisation: false } };
  const sansLoc = pubDe({ o: opp({ selection: { ...opp().selection, presentation: presAvant } }), v: version({ donnees: { ...donnees(), presentation: presAvant }, validee_le: "2026-12-01T10:00:00.000Z", valide_jusquau: "2027-01-01" }) });
  assert.equal(construireHtmlFicheCommerciale(sansLoc, { cleCarte: CLE }).includes("maps.googleapis"), false, "bloc localisation masqué : pas de carte");
  // Tâche 3l réseaux : carte de la ville décochée dans les informations publiées → pas de carte (la localisation, obligatoire, reste).
  const sansCarte = pubDe({ o: opp({ selection: { ...opp().selection, presentation: { ...opp().selection.presentation, informations: { carte_ville: false } } } }) });
  const htmlSansCarte = construireHtmlFicheCommerciale(sansCarte, { cleCarte: CLE });
  assert.equal(htmlSansCarte.includes("maps.googleapis"), false, "carte de la ville retirée : pas de carte");
  assert.ok(htmlSansCarte.includes("Adresse communiquée aux investisseurs qualifiés"), "mention d'adresse toujours affichée");
});
test("2e. mémorandum : carte de la ville dans la page « Le bien », sans donnée piège", () => {
  const html = construireHtmlMemorandum(memoDe(), { cleCarte: CLE });
  aucunPiege(html, "dans le mémorandum avec carte", { saufReferenceOpp: true }); // la référence OPP figure en pied, par décision de Matthieu (tâche 11)
  assert.equal((html.match(/data-carte="ville"/g) || []).length, 1);
});
test("2f. PDF : la carte est retirée si elle ne peut pas être lue ou bloque la capture, avec « Carte non incluse » ; clé lue côté navigateur seulement", () => {
  const pdf = lire("src/Invest/opportunites/supports/pdfSupport.js");
  assert.ok(pdf.includes("Carte non incluse") && pdf.includes("[data-carte]"));
  assert.ok(/catch \(e\) \{[\s\S]*retirerCartes\(hote\)[\s\S]*produire\(\)/.test(pdf), "nouvel essai sans la carte si la capture échoue");
  const facade = lire("src/Invest/opportunites/supports/carteVille.js");
  // Tâche 3g : la clé vient du module partagé avec la carte du Stock de biens (VITE_GOOGLE_MAPS_API_KEY en tête), la clé Rénovation en dernier recours.
  assert.ok(facade.includes('from "../../cleGoogleMaps.js"') && facade.includes("cleGoogleMapsInvest()") && facade.includes("VITE_GOOGLE_MAPS_KEY"));
  assert.ok(lire("src/Invest/cleGoogleMaps.js").includes("VITE_GOOGLE_MAPS_API_KEY"));
  const mod = lire("src/Invest/opportunites/supports/carteVille.mjs");
  assert.equal(/import\.meta|process\.env|supabase|Date\.now|new Date/.test(mod.replace(/\/\/.*$/gm, "")), false, "module pur : clé en paramètre");
  assert.ok(lire("src/Invest/opportunites/supports/EditeurSupports.jsx").includes("cleGoogleMapsNavigateur()"));
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("urlCarteVille(rep.ville,") && page.includes("onError={() => setCarteKo(true)}"), "page publique : carte de la ville, retirée si elle ne charge pas");
  assert.equal(/latitude|longitude|\blat\b|\blng\b/.test(page), false);
});

// ─── 3. Logements après travaux ──────────────────────────────────────────────
test("3. « Logements après travaux » = lots projetés (4), lus dans le résultat du moteur ; « Lots créés » n'est plus proposé sur les supports", () => {
  assert.equal(resultat.division.lotsCrees.valeur, 3, "le moteur est inchangé : 4 − 1 = 3");
  const p = indicateursProposes(donnees());
  const l = p.find((i) => i.cle === "logementsApresTravaux");
  assert.equal(l.libelle, "Logements après travaux");
  assert.equal(l.valeur, resultat.division.lotsProjetes.valeur);
  assert.equal(l.valeur, 4);
  assert.equal(l.texte, "4");
  assert.equal(p.some((i) => i.cle === "lotsCrees" || i.libelle === "Lots créés"), false);
});
test("3b. une configuration qui avait choisi « lotsCrees » affiche « Logements après travaux » (version brouillon et version validée figée)", () => {
  assert.equal(ALIAS_INDICATEURS.lotsCrees, "logementsApresTravaux");
  const conf = normaliserPresentation({ indicateurs: ["surfaceExistante", "lotsCrees", "coutTransformation", "prixRevente"] }, { donnees: donnees() });
  assert.deepEqual(conf.indicateurs, ["surfaceExistante", "logementsApresTravaux", "coutTransformation", "prixRevente"]);
  const pub = pubDe();
  const ind = pub.indicateurs.find((i) => i.cle === "logementsApresTravaux");
  assert.deepEqual([ind.libelle, ind.texte], ["Logements après travaux", "4"]);
  // Nouvelle version validée (règles actuelles figées) : le nouvel indicateur est figé.
  const pubV = pubDe({ v: versionValideeNouvelle() });
  assert.ok(pubV.indicateurs.some((i) => i.libelle === "Logements après travaux" && i.texte === "4"));
  const html = construireHtmlFicheCommerciale(pub);
  assert.ok(html.includes("Logements après travaux") && !html.includes("Lots créés"));
});
test("3c. mémorandum (division) : « Logements après travaux » au lieu de « Lots créés »", () => {
  const m = memoDe();
  assert.deepEqual(m.memo.division.map((l) => l.libelle), ["Logements après travaux", "Valeur finale estimée", "Création de valeur estimée"]);
  assert.equal(m.memo.division[0].texte, "4");
  assert.equal(construireHtmlMemorandum(m).includes("Lots créés"), false);
});
test("3d. lots projetés absents : « Logements après travaux » visible mais non sélectionnable (jamais de faux chiffre)", () => {
  const sans = { ...entrees }; delete sans.lotsProjetes;
  const p = indicateursProposes({ strategie: "division", resultat: calculerOperation(sans) });
  const l = p.find((i) => i.cle === "logementsApresTravaux");
  assert.equal(l.selectionnable, false);
  assert.equal(l.texte, "à confirmer");
});

// ─── 3e. Versions figées (invariant de Matthieu : une version validée ne change jamais) ──
test("3e. version validée AVANT la tâche 3c avec « Lots créés » figé : le support régénéré affiche « Lots créés » et la valeur figée (3)", () => {
  const v = versionValideeAncienne();
  assert.equal(reglesActuelles(v), false);
  const pub = pubDe({ v });
  const ind = pub.indicateurs.find((i) => i.cle === "lotsCrees");
  assert.deepEqual([ind?.libelle, ind?.texte], ["Lots créés", "3"]);
  assert.equal(pub.indicateurs.some((i) => i.libelle === "Logements après travaux"), false);
  const html = construireHtmlFicheCommerciale(pub);
  assert.ok(html.includes("Lots créés") && !html.includes("Logements après travaux"));
  const m = memoDe({ v });
  assert.deepEqual(m.memo.division.map((l) => [l.libelle, l.texte]).slice(0, 1), [["Lots créés", "3"]]);
  assert.equal(construireHtmlMemorandum(m).includes("Logements après travaux"), false);
});
test("3f. version validée sans reference_bien figée, bien AVEC reference_interne : aucune référence affichée (jamais de lecture du bien en direct)", () => {
  for (const v of [versionValideeAncienne(), version({ donnees: donnees(), validee_le: "2026-12-01T10:00:00.000Z", valide_jusquau: "2026-12-31" })]) {
    const pub = pubDe({ v, b: bien({ reference_interne: REF_BIEN }) });
    assert.equal(pub.reference_bien, "");
    assert.deepEqual(kick(construireHtmlFicheCommerciale(pub)), ["Division · Opportunité investisseur"]);
    for (const f of FORMATS_IMAGE) assert.ok(kick(construireHtmlImageDiffusion(pub, { format: f.id }))[0].endsWith("Opportunité investisseur"), f.id);
    const m = memoDe({ v, b: bien({ reference_interne: REF_BIEN }) });
    assert.deepEqual(kick(construireHtmlMemorandum(m)), ["Division · Opportunité investisseur"]);
    const col = donneesPubliquesAFiger({ opportunite: opp(), version: v, bien: bien(), reglages: REGLAGES });
    assert.equal(col.reference_bien, "", "page publique : rien de figé, rien d'affiché");
  }
});
test("3g. version validée selon les règles actuelles : la référence vient de la version figée, pas du bien (renommé depuis)", () => {
  const v = versionValideeNouvelle(bien({ reference_interne: REF_BIEN }));
  assert.equal(v.donnees.presentation.regles_supports, REGLES_SUPPORTS);
  assert.equal(reglesActuelles(v), true);
  const pub = pubDe({ v, b: bien({ reference_interne: "PFI-AUTRE" }) });
  assert.equal(pub.reference_bien, REF_BIEN);
  assert.equal(JSON.stringify(pub).includes("PFI-AUTRE"), false);
  assert.equal(pubDe({ v, b: null }).reference_bien, REF_BIEN);
});
test("3h. brouillon : nouveaux comportements (référence lue sur le bien, « Logements après travaux ») ; carte réservée aux brouillons et versions aux règles actuelles", () => {
  assert.equal(reglesActuelles(version()), true);
  const pub = pubDe();
  assert.equal(pub.reference_bien, REF_BIEN);
  assert.ok(pub.indicateurs.some((i) => i.libelle === "Logements après travaux"));
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("cleCarte: reglesActuelles(version) ? cleGoogleMapsNavigateur() : \"\""), "carte : seulement brouillon / règles actuelles");
  assert.ok(lire("src/Invest/opportunites/validation.mjs").includes("figerPresentation({ opportunite, donnees: version.donnees, photos, reglages, bien })"), "la validation fige la référence du bien");
});

// ─── 4. Mensualité sans « + », cash-flow inchangé ────────────────────────────
test("4. mensualité estimée sans « + » sur les supports ; cash-flow toujours signé", () => {
  const pub = pubDe();
  const m = pub.financement.find((l) => l.libelle === "Mensualité estimée");
  assert.ok(m && /^\d[\d ]* €\/mois$/.test(m.texte), m?.texte);
  assert.equal(m.texte.includes("+"), false);
  assert.equal(construireHtmlFicheCommerciale(pub).includes("+" + m.texte), false);
  assert.equal(texteValeur("euros_mois", 120), "+120 €/mois", "cash-flow positif : signe conservé");
  assert.equal(texteValeur("euros_mois", -80), "-80 €/mois");
  assert.equal(texteValeur("montant_mois", 1414), "1 414 €/mois");
  const memo = memoDe({ o: opp({ strategie: "locatif" }), v: version({ donnees: donnees("locatif") }) });
  const cf = memo.memo.exploitation.find((l) => l.libelle === "Cash-flow mensuel avant fiscalité");
  const attendu = texteValeur("euros_mois", resultat.financement.cashflowMensuel.valeur);
  assert.equal(cf.texte, attendu, "cash-flow : même format qu'avant");
  assert.equal(memo.financement.find((l) => l.libelle === "Mensualité estimée").texte.includes("+"), false);
  for (const l of pub.logements) assert.equal(l.loyer.includes("+"), false, "loyers : toujours sans signe");
});

// ─── 5. Branchements ─────────────────────────────────────────────────────────
test("5. modules purs + façades ; journal des mises à jour ; workflow", () => {
  assert.equal(lire("src/Invest/opportunites/supports/carteVille.js").split("\n")[0], 'export * from "./carteVille.mjs";');
  const j = lire("src/Renovation/journalMaj.js");
  assert.ok(j.includes('date: "2026-12-09"') && j.includes("Logements après travaux") && j.includes("carte") && j.includes("prochaine version préparée"), "entrée du journal");
  assert.ok(lire(".github/workflows/verify-invest-opportunites-supports-3c.yml").includes("node scripts/verif-invest-opportunites-supports-3c.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(ko ? 1 : 0);
