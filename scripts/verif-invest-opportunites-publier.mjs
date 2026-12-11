#!/usr/bin/env node
// Vérifie la tâche 8 du projet « Opportunités — réseaux sociaux » : écran
// « Publier » du détail d'une opportunité (visuel et texte par réseau, kit,
// partage depuis le téléphone, « J'ai publié » pré-rempli).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-publier.mjs
//
//  1. réseaux de l'écran = réseaux des textes (même ordre) ;
//  2. visuel conseillé par réseau (formats existants, variantes du registre) ; carrousel si disponible ;
//  3. texte par réseau avec le lien de SON réseau ; Instagram et story sans lien (lien Instagram en bio) ;
//  4. version non diffusable → indisponible, avec la raison ;
//  5. page inactive ou invisible → aucun lien, avec la raison ;
//  6. « J'ai publié » : canal, support et version pré-remplis, acceptés tels quels par le registre ;
//  7. story : choix Instagram / Facebook / statut WhatsApp ; canal non proposé refusé ;
//  8. pas de support du réseau → déclaration impossible, avec la raison (jamais un autre support) ;
//  9. partage : repli sans `navigator.share` (jamais d'erreur), annulation distinguée ;
// 10. aucune nouvelle valeur de canal (registre = contrainte en base, aucune migration) ;
// 11. module pur + façade ; 12. écran branché dans le détail, aucun droit ni page ajouté ;
// 13. kit : rendus existants seulement, fichier texte ; 14. journal, workflow.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { construireDonneesPubliques, construireDonneesMemorandum, construireDonneesPlanLots } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireTexteReseau, RESEAUX_TEXTE } from "../src/Invest/opportunites/supports/textesReseaux.mjs";
import { disponibiliteCarrousel } from "../src/Invest/opportunites/supports/carrousel.mjs";
import { FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { CANAUX, VARIANTES_IMAGE, ligneDiffusion } from "../src/Invest/opportunites/registre.mjs";
import {
  RESEAUX_PUBLIER, reseauPublier, visuelDuReseau, disponibilitePublier, lienDePublication, lienBioInstagram, supportDuReseau, preRemplirDeclaration,
  modePartage, issuePartage, nomFichierTexte, contenuFichierTexte, contenuKit, MESSAGE_KIT_AVANT_DECLARATION, MESSAGE_PAGE_INACTIVE,
} from "../src/Invest/opportunites/publier.mjs";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ─── Données fictives ─────────────────────────────────────────────────────────
const JOUR = "2026-12-11";
const ORIGINE = "https://exemple.test";
const JETON = "Fictif00-fictif00_fictif00Fictif";
const OPP_ID = "0f1c7f00-0000-4000-8000-00000000f1c7";
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 }, lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }, { type: "Studio", loyer: 450 }],
};
const bien = { id: "fictif-bien", adresse: "7 impasse fictive", ville: "fictif-sur-loire", visite_data: { simulateur_active_id: "s", simulateurs: [{ id: "s", nom: "Base", donnees: simDonnees }] } };
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const donnees = construireSource({ bien, simulation: simulationsDuBien(bien)[0], strategie: "locatif", saisies: COMPLET }).donnees;
const photos = ["fictif/a.jpg", "fictif/b.jpg", "fictif/c.jpg"].map((chemin, i) => ({ chemin, ordre: i + 1, principale: i === 0, droits_verifies: true, origine: "propre", ...(i === 2 ? { nature: "projection" } : {}) }));
const URLS = Object.fromEntries(photos.map((p, i) => [p.chemin, `https://signe.example/${i}`]));
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "fictif-Profero", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (patch = {}) => ({
  id: OPP_ID, reference: "OPP-FICTIF-0001", statut: "en_commercialisation", strategie: "locatif", titre: "fictif-Immeuble de rapport", accroche: "Trois logements près de la gare",
  description: "fictif", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"], risques: ["Vacance possible"], secteur_public: "fictif-sur-loire",
  a_actualiser: false, ecarts: [], page_active: true, page_jeton: JETON, version_courante_id: "v2", selection: { photos, presentation: {} }, ...patch,
});
const versionDe = (o, patch = {}) => {
  const v = { id: "v2", numero: 2, validee_le: "2026-12-10T10:00:00Z", valide_jusquau: "2027-01-09", donnees: { ...donnees, photos, presentation: figerPresentation({ opportunite: o, donnees, photos, reglages: REGLAGES }) }, ...patch };
  v.donnees_publiques = construireDonneesPubliques({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS });
  return v;
};
const params = (o, v) => ({ opportunite: o, version: v, bien, reglages: REGLAGES, urlsPhotos: URLS, contact: null });
const O = opp();
const V = versionDe(O);
const PUB = construireDonneesPubliques(params(O, V));
const MEMO = construireDonneesMemorandum(params(O, V));
const DISPO_CAR = disponibiliteCarrousel(construireDonneesPlanLots(params(O, V)));
const support = (id, type, variante, patch = {}) => ({ id, opportunite_id: OPP_ID, version_id: "v2", type, variante, diffusable: true, chemin: `${OPP_ID}/supports/${id}.x`, genere_le: "2026-12-11T09:00:00Z", ...patch });
const SUPPORTS = [
  support("s-a-ancien", "image", "A", { genere_le: "2026-12-10T09:00:00Z" }),
  support("s-a", "image", "A"),
  support("s-story", "image", "A-story"),
  support("s-paysage", "image", "A-paysage"),
  support("s-car-pdf", "fiche", "carrousel-pdf"),
  support("s-car-1", "image", "carrousel-1"),
  support("s-texte-fb", "texte", "facebook"),
  support("s-a-v1", "image", "A", { version_id: "v1", genere_le: "2026-12-11T10:00:00Z" }),
  support("s-a-brouillon", "image", "A", { diffusable: false, chemin: null, genere_le: "2026-12-11T11:00:00Z" }),
];

// ─── 1. Réseaux ─────────────────────────────────────────────────────────────
test("1. réseaux de l'écran = réseaux des textes, même ordre ; chaque réseau a un texte, un format et au moins un canal", () => {
  assert.deepEqual(RESEAUX_PUBLIER.map((r) => r.id), RESEAUX_TEXTE.map((r) => r.id));
  for (const r of RESEAUX_PUBLIER) {
    assert.equal(r.texte, r.id);
    assert.ok(FORMATS_IMAGE.some((f) => f.id === r.format), `${r.id} : format existant`);
    assert.ok(r.canaux.length >= 1 && r.canaux.every((c) => typeof r.cibles[c] === "string" && r.cibles[c]), `${r.id} : cible pré-remplie par canal`);
  }
  assert.equal(reseauPublier("inconnu").id, "linkedin");
});

// ─── 2. Visuel conseillé ────────────────────────────────────────────────────
test("2. visuel par réseau : portrait (fil), story 1080×1920, paysage 1200×627 pour l'e-mail ; variantes du registre", () => {
  const attendu = { linkedin: ["A", 1080, 1350], facebook: ["A", 1080, 1350], instagram: ["A", 1080, 1350], whatsapp: ["A", 1080, 1350], story: ["A-story", 1080, 1920], email: ["A-paysage", 1200, 627] };
  for (const r of RESEAUX_PUBLIER) {
    const v = visuelDuReseau(r, { disponibilite: DISPO_CAR });
    assert.equal(v.mode, "image"); assert.equal(v.type, "image");
    assert.deepEqual([v.variante, v.largeur, v.hauteur], attendu[r.id], r.id);
    assert.ok(Object.values(VARIANTES_IMAGE).includes(v.variante), "variante déjà connue du registre");
  }
});

test("2b. carrousel : PDF « document » pour LinkedIn, images pour Instagram, seulement s'il est disponible", () => {
  assert.equal(DISPO_CAR.ok, true, "carrousel disponible avec ces données fictives");
  const li = visuelDuReseau("linkedin", { carrousel: true, disponibilite: DISPO_CAR });
  assert.deepEqual([li.mode, li.sortie, li.type, li.variante], ["carrousel", "pdf", "fiche", "carrousel-pdf"]);
  const ig = visuelDuReseau("instagram", { carrousel: true, disponibilite: DISPO_CAR });
  assert.deepEqual([ig.mode, ig.sortie, ig.type, ig.variante], ["carrousel", "png", "image", "carrousel-1"]);
  assert.equal(ig.nombre, DISPO_CAR.nombre);
  assert.equal(visuelDuReseau("facebook", { carrousel: true, disponibilite: DISPO_CAR }).mode, "image", "pas de carrousel proposé pour Facebook");
  const indispo = visuelDuReseau("instagram", { carrousel: true, disponibilite: { ok: false, raison: "Carrousel indisponible : 2 visuels possibles." } });
  assert.equal(indispo.mode, "image");
  assert.equal(indispo.carrousel.raison, "Carrousel indisponible : 2 visuels possibles.", "raison visible");
  assert.match(contenuKit(li), /PDF/); assert.match(contenuKit(ig), /images/); assert.equal(contenuKit(visuelDuReseau("facebook")), "1 image + 1 fichier texte");
});

// ─── 3. Textes et liens ─────────────────────────────────────────────────────
test("3. texte de chaque réseau avec le lien de SON réseau ; Instagram et story sans lien ; lien Instagram pour la bio", () => {
  const l = lienDePublication({ opportunite: O, version: V, aujourdhui: JOUR, origine: ORIGINE });
  assert.equal(l.lien, `${ORIGINE}/o/${JETON}`); assert.equal(l.raison, null);
  for (const r of RESEAUX_PUBLIER) {
    const t = construireTexteReseau(PUB, r.texte, { reference: O.reference, lienPage: l.lien });
    assert.ok(t.texte.length > 0 && t.longueur <= t.limite, `${r.id} : sous la limite`);
    assert.match(t.texte, /estimations prévisionnelles|prévisionnel/i, `${r.id} : mention`);
    if (["instagram", "story"].includes(r.id)) assert.equal(/https?:\/\//.test(t.texte), false, `${r.id} : aucun lien`);
    else assert.ok(t.texte.includes(`${l.lien}?c=${r.id}`), `${r.id} : lien de son réseau`);
  }
  assert.equal(lienBioInstagram(l.lien), `${ORIGINE}/o/${JETON}?c=instagram`);
  assert.equal(lienBioInstagram(""), "");
});

// ─── 4. Disponibilité ───────────────────────────────────────────────────────
test("4. version diffusable → disponible ; non diffusable → indisponible avec la raison", () => {
  assert.deepEqual(disponibilitePublier({ opportunite: O, version: V, pub: MEMO, aujourdhui: JOUR }), { ok: true, raisons: [] });
  const raisons = (o, v, pub = MEMO) => disponibilitePublier({ opportunite: o, version: v, pub, aujourdhui: JOUR });
  const exp = raisons(O, versionDe(O, { valide_jusquau: "2026-12-05" }));
  assert.equal(exp.ok, false); assert.ok(exp.raisons.some((r) => /expiré/.test(r)), "expirée");
  const brouillon = raisons(opp({ statut: "en_preparation" }), versionDe(O, { validee_le: null }));
  assert.equal(brouillon.ok, false);
  assert.ok(brouillon.raisons.some((r) => /validée ou en commercialisation/.test(r)) && brouillon.raisons.some((r) => /pas validée/.test(r)), "brouillon : statut + version");
  const actu = raisons(opp({ a_actualiser: true }), V);
  assert.ok(!actu.ok && actu.raisons.some((r) => /à actualiser/.test(r)), "bien changé");
  assert.ok(!raisons(O, null).ok && raisons(O, null).raisons.includes("Aucune version validée."));
  assert.ok(raisons(opp({ version_courante_id: "v3" }), V).raisons.includes("Seule la version en cours se publie."));
  const peu = raisons(O, V, { ...MEMO, points_forts: ["Un seul"] });
  assert.ok(!peu.ok && peu.raisons.some((r) => /points forts/.test(r)), "contenu incomplet");
  assert.ok(!raisons(opp({ statut: "archivee" }), V).ok, "archivée");
});

// ─── 5. Lien de la page ─────────────────────────────────────────────────────
test("5. page inactive ou invisible → aucun lien dans les textes, avec la raison", () => {
  const inactive = lienDePublication({ opportunite: opp({ page_active: false }), version: V, aujourdhui: JOUR, origine: ORIGINE });
  assert.deepEqual(inactive, { lien: "", raison: MESSAGE_PAGE_INACTIVE });
  const validee = lienDePublication({ opportunite: opp({ statut: "validee" }), version: V, aujourdhui: JOUR, origine: ORIGINE });
  assert.equal(validee.lien, ""); assert.match(validee.raison, /n'est pas visible du public/);
  const expiree = lienDePublication({ opportunite: O, version: versionDe(O, { valide_jusquau: "2026-12-05" }), aujourdhui: JOUR, origine: ORIGINE });
  assert.equal(expiree.lien, "");
  const jeton = lienDePublication({ opportunite: opp({ page_jeton: "court" }), version: V, aujourdhui: JOUR, origine: ORIGINE });
  assert.equal(jeton.lien, ""); assert.match(jeton.raison, /invalide/);
  for (const id of ["linkedin", "facebook", "whatsapp", "email"]) {
    assert.equal(/https?:\/\//.test(construireTexteReseau(PUB, id, { lienPage: inactive.lien }).texte), false, `${id} : sans lien si page inactive`);
  }
});

// ─── 6. Déclaration en un clic ──────────────────────────────────────────────
test("6. « J'ai publié » : bon canal, bon support (le plus récent de la version en cours), bonne version — accepté par le registre", () => {
  const attendu = { linkedin: ["linkedin", "s-a"], facebook: ["facebook", "s-a"], instagram: ["instagram", "s-a"], whatsapp: ["whatsapp", "s-a"], story: ["instagram", "s-story"], email: ["email", "s-paysage"] };
  for (const r of RESEAUX_PUBLIER) {
    const p = preRemplirDeclaration({ reseau: r, supports: SUPPORTS, versionCouranteId: "v2", visuel: visuelDuReseau(r), aujourdhui: JOUR, versionNumero: 2 });
    assert.equal(p.ok, true, `${r.id} : ${p.raisons}`);
    assert.deepEqual([p.saisie.canal, p.saisie.support_id], attendu[r.id], r.id);
    assert.equal(p.saisie.date, JOUR);
    assert.ok(p.saisie.cible && p.saisie.commentaire.includes("version 2"));
    const l = ligneDiffusion({ opportunite: O, supports: SUPPORTS, version: V, saisie: p.saisie, auteurId: "u-fictif", aujourdhui: JOUR });
    assert.equal(l.ok, true, `${r.id} : ${l.raisons}`);
    assert.equal(l.ligne.version_id, "v2"); assert.equal(l.ligne.canal, attendu[r.id][0]); assert.equal(l.ligne.support_id, attendu[r.id][1]);
  }
  const car = preRemplirDeclaration({ reseau: "linkedin", supports: SUPPORTS, versionCouranteId: "v2", visuel: visuelDuReseau("linkedin", { carrousel: true, disponibilite: DISPO_CAR }), aujourdhui: JOUR });
  assert.equal(car.saisie.support_id, "s-car-pdf", "carrousel PDF déclaré comme support");
  const carIg = preRemplirDeclaration({ reseau: "instagram", supports: SUPPORTS, versionCouranteId: "v2", visuel: visuelDuReseau("instagram", { carrousel: true, disponibilite: DISPO_CAR }), aujourdhui: JOUR });
  assert.equal(carIg.saisie.support_id, "s-car-1");
});

test("7. story : choix Instagram (défaut), Facebook ou statut WhatsApp ; canal non proposé refusé", () => {
  const base = { reseau: "story", supports: SUPPORTS, versionCouranteId: "v2", aujourdhui: JOUR };
  const d = preRemplirDeclaration(base);
  assert.equal(d.canalAmbigu, true); assert.deepEqual(d.canaux, ["instagram", "facebook", "whatsapp"]);
  assert.deepEqual([d.saisie.canal, d.saisie.cible], ["instagram", "Story Instagram"]);
  const wa = preRemplirDeclaration({ ...base, canal: "whatsapp" });
  assert.deepEqual([wa.saisie.canal, wa.saisie.cible, wa.saisie.support_id], ["whatsapp", "Statut WhatsApp", "s-story"]);
  assert.equal(preRemplirDeclaration({ ...base, reseau: "linkedin" }).canalAmbigu, false);
  const refuse = preRemplirDeclaration({ ...base, reseau: "linkedin", canal: "whatsapp" });
  assert.equal(refuse.ok, false); assert.match(refuse.raisons.join(" "), /n'est pas proposé/);
  const inconnu = preRemplirDeclaration({ ...base, canal: "tiktok" });
  assert.equal(inconnu.ok, false); assert.match(inconnu.raisons.join(" "), /inconnu/);
});

test("8. sans support du réseau pour la version en cours → déclaration impossible avec la raison ; texte seul accepté ; jamais un autre support", () => {
  const vide = preRemplirDeclaration({ reseau: "linkedin", supports: [], versionCouranteId: "v2", aujourdhui: JOUR });
  assert.equal(vide.ok, false); assert.deepEqual(vide.raisons, [MESSAGE_KIT_AVANT_DECLARATION]);
  const autresVersions = SUPPORTS.filter((s) => s.version_id !== "v2" || s.diffusable === false);
  assert.equal(preRemplirDeclaration({ reseau: "linkedin", supports: autresVersions, versionCouranteId: "v2", aujourdhui: JOUR }).ok, false, "ancienne version et brouillon ignorés");
  const seulPaysage = [support("s-paysage", "image", "A-paysage")];
  assert.equal(preRemplirDeclaration({ reseau: "instagram", supports: seulPaysage, versionCouranteId: "v2", aujourdhui: JOUR }).ok, false, "pas de paysage à la place du portrait");
  const texte = supportDuReseau({ supports: [support("s-texte-fb", "texte", "facebook")], versionCouranteId: "v2", reseau: "facebook" });
  assert.deepEqual([texte.support.id, texte.nature], ["s-texte-fb", "texte"]);
  assert.equal(supportDuReseau({ supports: SUPPORTS, versionCouranteId: "v2", reseau: "facebook" }).nature, "visuel", "le visuel passe avant le texte");
});

// ─── 9. Partage depuis le téléphone ─────────────────────────────────────────
test("9. partage : fichiers si le navigateur sait les partager, sinon repli — jamais d'erreur ; annulation distinguée", () => {
  const f = [{ name: "x.png" }];
  assert.equal(modePartage(undefined, f), "repli");
  assert.equal(modePartage(null, f), "repli");
  assert.equal(modePartage({}, f), "repli", "navigateur sans partage");
  assert.equal(modePartage({ share() {} }, f), "repli", "partage sans canShare");
  assert.equal(modePartage({ share() {}, canShare: () => false }, f), "repli", "fichiers refusés");
  assert.equal(modePartage({ share() {}, canShare: () => { throw new Error("x"); } }, f), "repli", "canShare qui lève");
  assert.equal(modePartage({ share() {}, canShare: () => true }, []), "repli", "aucun fichier");
  assert.equal(modePartage({ share() {}, canShare: ({ files }) => files.length === 1 }, f), "fichiers");
  assert.equal(issuePartage({ name: "AbortError" }), "annule");
  assert.equal(issuePartage({ name: "NotAllowedError" }), "repli");
  assert.equal(issuePartage(undefined), "repli");
  const ecran = lire("src/Invest/opportunites/PublierOpportunite.jsx");
  assert.ok(ecran.includes("modePartage(nav, aPartager)") && ecran.includes("telechargerKit({ repli: true })"), "repli branché dans l'écran");
  assert.ok(/catch \(e\) \{\s*if \(issuePartage\(e\) === "annule"\)/.test(ecran), "erreur de partage → annulation ou repli, jamais affichée brute");
});

// ─── 10. Canaux ─────────────────────────────────────────────────────────────
test("10. aucune nouvelle valeur de canal : canaux de l'écran ⊂ registre = contrainte en base, aucune migration nouvelle", () => {
  assert.deepEqual([...CANAUX].sort(), ["autre", "email", "facebook", "groupe", "instagram", "linkedin", "salon", "whatsapp"]);
  for (const r of RESEAUX_PUBLIER) for (const c of r.canaux) assert.ok(CANAUX.includes(c), `${r.id} → ${c}`);
  const migs = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((n) => lire(`supabase/migrations/${n}`).includes("invest_opportunite_diffusions_canal_check")).sort();
  assert.equal(migs.at(-1), "20261210230000_invest_opportunites_canaux_reseaux.sql", "dernière migration du canal = tâche 6");
  const liste = lire(`supabase/migrations/${migs.at(-1)}`).match(/invest_opportunite_diffusions_canal_check\s+check \(canal in \(([^)]*)\)\)/)[1];
  assert.deepEqual(liste.match(/'([a-z]+)'/g).map((s) => s.slice(1, -1)).sort(), [...CANAUX].sort());
});

// ─── 11. Module pur ─────────────────────────────────────────────────────────
test("11. publier.mjs : module pur (ni Supabase, ni horloge, ni navigateur), façade .js", () => {
  const src = lire("src/Invest/opportunites/publier.mjs");
  const code = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/supabase|new Date|Date\.now|fetch\(|window\.|document\.|\bnavigator\b|localStorage|Math\.random|crypto\./.test(code), false);
  for (const m of code.matchAll(/from "([^"]+)"/g)) assert.match(m[1], /^\.\.?\/.*\.mjs$/, `import pur : ${m[1]}`);
  assert.equal(lire("src/Invest/opportunites/publier.js").trim(), 'export * from "./publier.mjs";');
});

// ─── 12. Écran ──────────────────────────────────────────────────────────────
test("12. écran « Publier » dans le détail de l'opportunité, mêmes fonctions que « J'ai diffusé », aucun droit ni page ajouté", () => {
  const detail = lire("src/Invest/opportunites/DetailOpportunite.jsx");
  assert.ok(detail.includes('import PublierOpportunite from "./PublierOpportunite.jsx";') && detail.includes("<PublierOpportunite T={T} opp={opp} courante={courante}"));
  assert.ok(detail.indexOf("<PublierOpportunite") < detail.indexOf("<DiffusionsOpportunite"), "juste avant la section Diffusions");
  const ecran = lire("src/Invest/opportunites/PublierOpportunite.jsx");
  for (const s of ["ligneDiffusion({ opportunite: opp, supports: reg.supports, version: courante, saisie", "enregistrerDiffusion(supabase, r.ligne", "proposerCommercialisation(opp, reg.diffusions)",
    "preRemplirDeclaration({ reseau, canal", "disponibilitePublier({ opportunite: opp, version: courante, pub: memo", "lienDePublication({", "construireTexteReseau(pub, reseau.texte", "copierTexte(texte.texte"]) {
    assert.ok(ecran.includes(s), s);
  }
  assert.ok(ecran.includes("data-publier-indisponible") && ecran.includes("dispo.raisons.map"), "raisons affichées quand indisponible");
  assert.equal(/\brole\b\s*===|peutValider|estAdmin|ROLES_/.test(ecran), false, "aucune restriction de rôle ajoutée (même accès que « Diffusions »)");
  assert.equal(/Publier|publier/.test(lire("src/access.js")), false, "aucune page ajoutée à access.js");
  assert.equal(/\.update\(|\.delete\(|\.remove\(|upsert/.test(ecran), false, "registre en ajout seul");
});

// ─── 13. Kit ────────────────────────────────────────────────────────────────
test("13. kit : rendus existants seulement (image de diffusion, carrousel, PDF), fichier texte du réseau", () => {
  const kit = lire("src/Invest/opportunites/supports/kitPublication.js");
  for (const s of ["genererImagePng(pub, { logoUrl, filigrane, format: visuel.format })", "construireVisuelCarrousel(", "genererPdfCarrousel(", "nomFichierImage(reference, visuel.format)"]) assert.ok(kit.includes(s), s);
  assert.equal(/<style|<div|innerHTML|html2canvas|jszip|JSZip/.test(kit), false, "aucun nouveau rendu, aucune archive zip");
  assert.equal(nomFichierTexte("OPP-2026-0042", "linkedin"), "OPP-2026-0042-texte-linkedin.txt");
  assert.equal(nomFichierTexte("OPP/../x", "story"), "OPPx-texte-story.txt");
  assert.equal(contenuFichierTexte("Bonjour  \n\n"), "Bonjour\n");
  const pkg = JSON.parse(lire("package.json"));
  assert.equal(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some((d) => /zip/i.test(d)), false, "aucune dépendance zip : téléchargements successifs");
});

// ─── 14. Journal, workflow ──────────────────────────────────────────────────
test("14. journal (11/12, juste après l'entrée de la tâche 7, langage métier) et workflow", async () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i7 = j.indexOf("un lien de la page publique par réseau"), i8 = j.indexOf("écran « Publier »");
  assert.ok(i7 > 0 && i8 > i7, "après l'entrée de la tâche 7");
  assert.equal(j.slice(i7, i8).split("\n  {\n").length, 2, "juste après");
  const e = j.slice(j.lastIndexOf("\n  {\n", i8), j.indexOf("\n  },\n", i8));
  assert.ok(e.includes('date: "2026-12-11"') && e.includes('type: "nouveaute"'));
  assert.equal(/\.mjs|supabase|navigator|policy|registre\.mjs/i.test(e), false, "langage métier");
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const ic = JOURNAL_MAJ.findIndex((x) => /contraintes/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2"));
  assert.ok(ic >= 0 && JOURNAL_MAJ.slice(0, ic).every((x) => x.date >= JOURNAL_MAJ[ic].date), "règle de verif-division-contraintes respectée");
  const wfChemin = ".github/workflows/verify-invest-opportunites-publier.yml";
  assert.ok(existsSync(new URL(`../${wfChemin}`, import.meta.url)));
  const wf = lire(wfChemin);
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-publier.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
