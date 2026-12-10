#!/usr/bin/env node
// Vérifie la tâche 12 des Opportunités investisseurs : texte de publication
// (WhatsApp et neutre) et image de diffusion 1080 × 1350 (dimensions, filigrane,
// nom de fichier). La conversion en PNG elle-même (html2canvas) s'exécute dans
// le navigateur : ici on contrôle le HTML qui lui est confié et le module.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-image-texte.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation, FORMATS, messageFormatAVenir } from "../src/Invest/opportunites/supports/presentation.mjs";
import { construireDonneesMemorandum, construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireImage, construireHtmlImageDiffusion } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { controlerDiffusabilite, filigraneDe, FILIGRANE_BROUILLON } from "../src/Invest/opportunites/supports/diffusabilite.mjs";
import { IMAGE_LARGEUR, IMAGE_HAUTEUR } from "../src/Invest/opportunites/supports/commun.mjs";
import { construireTextePublication, construireTextes, MENTION_COURTE, EMOJIS_AUTORISES, LONGUEUR_WHATSAPP_MAX } from "../src/Invest/opportunites/supports/textePublication.mjs";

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

const pubDe = (o = opp(), v = validee(locatif, o)) => construireDonneesMemorandum({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
const WA = (pub, o) => construireTextePublication(pub, { format: "whatsapp", reference: REFERENCE, ...o });
const NE = (pub, o) => construireTextePublication(pub, { format: "neutre", reference: REFERENCE, ...o });

// ─── Texte de publication ────────────────────────────────────────────────────
test("1. WhatsApp : accroche, localisation, stratégie, chiffres clés, 3 avantages, contact, référence, mention", () => {
  const t = WA(pubDe());
  assert.ok(t.includes("*Immeuble de rapport*"));
  assert.ok(t.includes("Deux T2 près de la gare"));
  assert.ok(t.includes("📍 Exempleville"));
  assert.ok(/Stratégie : /.test(t));
  assert.ok(t.includes("📈 *Chiffres clés*"));
  assert.ok(t.includes("- Proche de la gare") && t.includes("- Locataires en place") && t.includes("- Bon état général"));
  assert.ok(t.includes("📞") && t.includes("Équipe Profero Invest") && t.includes("01 23 45 67 89") && t.includes("contact@exemple.test"));
  assert.ok(t.includes(`Réf. ${REFERENCE}`));
  assert.ok(t.includes(MENTION_COURTE));
});
test("2. aucune donnée interdite dans les deux formats (adresse, vendeur, agence, lien, notes, prix négocié, travaux, chemins)", () => {
  for (const t of [WA(pubDe()), NE(pubDe())]) aucunPiege(t, "dans le texte de publication");
  const pub = pubDe();
  assert.equal(JSON.stringify(pub).includes("jeton="), true, "les photos portent un lien signé");
  for (const t of [WA(pub), NE(pub)]) assert.equal(/signe\.example|jeton=|https?:\/\//.test(t), false, "aucun lien dans le texte");
});
test("3. la mention prévisionnelle est toujours présente, même sans indicateur ni avantage", () => {
  const videPub = { titre: "", indicateurs: [], points_forts: [], coordonnees: {}, localisation: null };
  for (const t of [WA(videPub), NE(videPub), WA(null), NE(undefined)]) assert.ok(t.includes(MENTION_COURTE));
});
test("4. jamais « à confirmer » présenté comme un chiffre : indicateur à confirmer écarté, texte propre", () => {
  const pub = { ...pubDe(), indicateurs: [
    { cle: "a", libelle: "Rentabilité brute", texte: "7,2 %", nature: "estimé" },
    { cle: "b", libelle: "Cash-flow", texte: "à confirmer", nature: null },
    { cle: "c", libelle: "Marge", texte: "12 %", nature: "à confirmer" },
    { cle: "d", libelle: "Durée", texte: "", nature: "estimé" },
  ] };
  for (const t of [WA(pub), NE(pub)]) {
    assert.ok(t.includes("Rentabilité brute : 7,2 % (estimé)"));
    assert.equal(/à confirmer/i.test(t), false, "pas de « à confirmer » dans le texte");
    assert.equal(t.includes("Cash-flow"), false);
  }
  for (const t of [WA(pubDe()), NE(pubDe())]) assert.equal(/à confirmer/i.test(t), false);
});
test("5. version avec honoraires à confirmer : aucun chiffre incomplet dans le texte", () => {
  const o = opp();
  const v = validee(sansHonoraires, o);
  for (const t of [WA(pubDe(o, v)), NE(pubDe(o, v))]) { aucunPiege(t, "(honoraires à confirmer)"); assert.equal(/à confirmer/i.test(t), false); }
});
test("6. longueur WhatsApp raisonnable (< 1500 caractères), même avec des textes très longs", () => {
  assert.ok(WA(pubDe()).length < LONGUEUR_WHATSAPP_MAX, `longueur ${WA(pubDe()).length}`);
  const long = "mot ".repeat(400);
  const o = opp({ accroche: long, points_forts: [long, long, long, long, long] });
  const t = WA(pubDe(o, validee(locatif, o)));
  assert.ok(t.length < LONGUEUR_WHATSAPP_MAX, `longueur ${t.length}`);
  assert.ok(construireTextes(pubDe()).every((x) => x.longueur === x.texte.length));
});
test("7. WhatsApp : seuls 📍 📈 📞 comme emojis ; texte neutre : aucun emoji ni astérisque", () => {
  const o = opp({ accroche: "Super 🔥 affaire ⭐", points_forts: ["Vue 🌅 dégagée", "Calme ✨", "Gare 🚉"] });
  const pub = pubDe(o, validee(locatif, o));
  const emojis = (t) => [...t.matchAll(/\p{Extended_Pictographic}/gu)].map((m) => m[0]);
  const wa = WA(pub);
  assert.ok(emojis(wa).length > 0);
  for (const e of emojis(wa)) assert.ok(EMOJIS_AUTORISES.includes(e), `emoji non autorisé ${e}`);
  const ne = NE(pub);
  assert.equal(emojis(ne).length, 0);
  assert.equal(ne.includes("*"), false);
});
test("8. WhatsApp : le gras est fermé et le texte saisi ne casse pas la mise en forme (*, _, ~)", () => {
  const o = opp({ titre: "Immeuble *piégé* _en_ ~barré~" });
  const t = WA(pubDe(o, validee(locatif, o)));
  const lignes = t.split("\n").filter((l) => l.includes("*"));
  for (const l of lignes) assert.equal((l.match(/\*/g) || []).length % 2, 0, `gras non fermé : ${l}`);
  assert.ok(t.includes("*Immeuble piégé en barré*"));
});
test("9. localisation masquée (bloc décoché) : ni ville ni secteur dans le texte", () => {
  // Ancien bloc « localisation » : respecté pour une version validée avant la tâche 3l réseaux (sans clé `informations`).
  const o = opp({ selection: { photos: photosSel, presentation: { blocs: { localisation: false } } } });
  const v = validee(locatif, o);
  delete v.donnees.presentation.informations;
  const t = WA(construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS }));
  assert.equal(t.includes("Exempleville"), false);
  assert.equal(t.includes("📍"), false);
  // Tâche 3l réseaux : la localisation est obligatoire, une tentative de la retirer est ignorée.
  const o2 = opp({ selection: { photos: photosSel, presentation: { blocs: { localisation: false }, informations: { localisation: false } } } });
  assert.ok(WA(construireDonneesPubliques({ opportunite: o2, version: brouillon(locatif), bien, reglages: REGLAGES, urlsPhotos: URLS })).includes("📍"));
});
test("10. contact absent des réglages : formule neutre, pas de coordonnée inventée", () => {
  const pub = { ...pubDe(), coordonnees: { nom: "", telephone: "", email: "" } };
  const t = NE(pub);
  assert.ok(t.includes("Contactez Profero Invest."));
  assert.equal(/\d{2} \d{2} \d{2}/.test(t), false);
});
test("11. support non diffusable : le texte porte la mention BROUILLON ; diffusable : rien", () => {
  const o = opp();
  const pubB = pubDe(o, brouillon(locatif));
  const ctrl = controlerDiffusabilite({ opportunite: o, version: brouillon(locatif), pub: pubB, aujourdhui: AUJOURDHUI });
  assert.equal(ctrl.diffusable, false);
  assert.ok(WA(pubB, { filigrane: filigraneDe(ctrl) }).startsWith(`[${FILIGRANE_BROUILLON}]`));
  const pubV = pubDe();
  const ok = controlerDiffusabilite({ opportunite: o, version: validee(locatif, o), pub: pubV, aujourdhui: AUJOURDHUI });
  assert.equal(ok.diffusable, true, ok.raisons.join(" / "));
  assert.equal(WA(pubV, { filigrane: filigraneDe(ok) }).includes("BROUILLON"), false);
});
test("12. textes saisis contenant une donnée interdite : signalés par `alertes`, jamais masqués en silence", () => {
  const o = opp({ accroche: "Au 7 impasse des Lilas, appelez le 06 12 34 56 78" });
  const pub = pubDe(o, validee(locatif, o));
  assert.ok(pub.alertes.length > 0);
});

// ─── Image de diffusion ──────────────────────────────────────────────────────
test("13. image : dimensions déclarées 1080 × 1350 (module, document HTML, racine)", () => {
  assert.equal(IMAGE_LARGEUR, 1080); assert.equal(IMAGE_HAUTEUR, 1350);
  const r = construireImage(pubDe());
  assert.equal(r.largeur, 1080); assert.equal(r.hauteur, 1350); assert.equal(r.classe, "pf-image");
  assert.ok(r.corps.includes('style="width:1080px;height:1350px"'));
  assert.ok(r.css.includes("width:1080px;height:1350px"));
  assert.ok(r.corps.includes("pf-logo-groupe") && r.corps.includes("#d6a84c") && !r.corps.includes("profero-invest-h"), "logo Groupe (variante foncée)");
});
test("14. image : filigrane BROUILLON présent si non diffusable, absent si diffusable", () => {
  const avec = construireHtmlImageDiffusion(pubDe(), { filigrane: FILIGRANE_BROUILLON });
  assert.ok(avec.includes('class="fil"') && avec.includes("BROUILLON"));
  const sans = construireHtmlImageDiffusion(pubDe());
  assert.equal(sans.includes('class="fil"'), false);
  assert.equal(sans.includes("BROUILLON"), false);
});
test("15. image : mention prévisionnelle présente, aucune donnée interdite, aucun prix négocié", () => {
  const h = construireHtmlImageDiffusion(pubDe(), { filigrane: FILIGRANE_BROUILLON });
  assert.ok(h.includes("estimations prévisionnelles") || /prévisionnel/i.test(h));
  aucunPiege(h.replace(/https:\/\/signe\.example\/\d\?jeton=\d/g, ""), "dans l'image");
});
test("16. image : la photo principale est la première photo choisie (lien signé fourni par l'appelant)", () => {
  assert.ok(construireImage(pubDe()).corps.includes("https://signe.example/0"));
});
test("17. module PNG : nom de fichier OPP-AAAA-NNNN-image.png, taille 1080 × 1350 sans mise à l'échelle, html2canvas à la demande, attente des polices", () => {
  const src = readFileSync(new URL("../src/Invest/opportunites/supports/imagePng.js", import.meta.url), "utf8");
  assert.ok(/nomFichierImage/.test(src) && src.includes("-image.png"));
  assert.ok(/scale: 1/.test(src) && /IMAGE_LARGEUR/.test(src) && /IMAGE_HAUTEUR/.test(src));
  assert.ok(/await import\("html2canvas"\)/.test(src), "chargement à la demande");
  assert.ok(src.includes("document.fonts.ready") && src.includes("useCORS: true"));
  assert.equal(/^import .*html2canvas/m.test(src), false, "pas d'import statique");
});
test("18. html2canvas déclaré explicitement dans package.json, à la version installée avec html2pdf.js", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.dependencies.html2canvas, "html2canvas dans les dépendances");
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const v = lock.packages["node_modules/html2canvas"].version;
  assert.ok(pkg.dependencies.html2canvas.replace(/^[\^~]/, "") === v, `package.json ${pkg.dependencies.html2canvas} / verrou ${v}`);
  assert.equal(lock.packages[""].dependencies.html2canvas, pkg.dependencies.html2canvas);
});
test("19. formats : « texte » a maintenant un rendu, plus de message « à venir »", () => {
  assert.deepEqual(FORMATS.map((f) => [f.id, f.rendu]), [["fiche", true], ["image", true], ["memorandum", true], ["texte", true]]);
  assert.equal(messageFormatAVenir("texte"), null);
});
test("20. éditeur : boutons « Télécharger l'image (PNG) » et « Copier » (avec repli sélection) branchés", () => {
  const ed = readFileSync(new URL("../src/Invest/opportunites/supports/EditeurSupports.jsx", import.meta.url), "utf8");
  assert.ok(ed.includes("Télécharger l'image (PNG)") && ed.includes(">Copier<"));
  assert.ok(ed.includes("copierTexte(") && ed.includes("zoneTexte"));
  const png = readFileSync(new URL("../src/Invest/opportunites/supports/imagePng.js", import.meta.url), "utf8");
  assert.ok(png.includes("navigator.clipboard.writeText") && png.includes("select()"));
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { f(); console.log(`  ok   ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n       ${e.message.split("\n").slice(0, 12).join(" / ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (echecs) process.exit(1);
