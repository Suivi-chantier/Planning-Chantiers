#!/usr/bin/env node
// Vérifie la tâche 17 des Opportunités investisseurs : première surface PUBLIQUE
// (page `/o/:jeton`, route serveur de lecture, aperçu de lien, interrupteur).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// La base est simulée en mémoire : la route serveur est exécutée pour de vrai,
// avec une fausse base qui ne renvoie QUE les colonnes demandées.
//   node scripts/verif-invest-opportunites-page-publique.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { evaluerChecklist } from "../src/Invest/opportunites/checklist.mjs";
import { ajouterJours } from "../src/Invest/opportunites/transitions.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import {
  jetonValide, genererJeton, reponsePublique, cheminsPhotosPubliques, balisesOpenGraph, injecterBalises, lienPublic, DUREE_URL_PHOTO_SECONDES,
} from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger, peutActiverPagePublique } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";
import { creerLimiteur } from "../api/_lib/limiteDebit.js";
import { majusculesCommune } from "../src/Invest/opportunites/supports/lieuPublic.mjs";

const require = createRequire(import.meta.url);
const { creerHandler } = require("../api/opportunite-publique.js");
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives, avec des PIÈGES : tout ce qui ne doit jamais sortir ──
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const AUTRE_OPP_ID = "22222222-2222-4222-8222-222222222222";
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
const P2 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`;
const P_AUTRE = `${AUTRE_OPP_ID}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg`;
const PIEGES = {
  adresse: "7 impasse des Lilas", mot_adresse: "Lilas", agence: "Agence-Piege-Immo", vendeur: "VENDEUR-PIEGE Durand", lien: "annonces.example/abc123-piege",
  note: "NOTE-INTERNE-PIEGE", negociation: "HISTORIQUE-NEGO-PIEGE", reference: "OPP-2026-9999", bien_id: "bien-piege-42", cle: "CLE-PIEGE",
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
  vendeur: PIEGES.vendeur, prix_vente: 187654, prix_negocie: 187654, prix_travaux: 53217, notes: PIEGES.note, statut: "À analyser",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const simulation = simulationsDuBien(bien)[0];
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const donnees = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
const JOUR = "2026-12-01", INSTANT = "2026-12-01T10:00:00.000Z";
const REGLAGES = { variante_fiche: "A", mentions_defaut: ["Document non contractuel."], coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (patch = {}) => ({
  id: OPP_ID, reference: PIEGES.reference, statut: "en_attente_validation", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués, dans un secteur recherché.", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"],
  risques: ["Vacance possible"], secteur_public: "Exempleville", consultant_id: "u-prep", a_actualiser: false, ecarts: [],
  adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, notes_internes: PIEGES.note, commentaires_internes: PIEGES.note, historique_negociation: PIEGES.negociation,
  selection: { photos: [
    { chemin: P1, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null },
    { chemin: P2, ordre: 2, principale: false, droits_verifies: true, origine: "propre", source: null },
  ] }, ...patch,
});
const casesOk = [{ cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -1) }, { cle: "photos_sans_adresse", coche: true, photos: [P1, P2].sort().join("|") }];
const brouillon = { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: casesOk };
const checklist = evaluerChecklist({ donnees, opportunite: opp(), bien, manuel: casesOk, aujourdhui: JOUR });
const validation = () => preparerValidation({ opportunite: opp(), version: brouillon, bien, simulation, utilisateur: { id: "u-admin", role: "admin" }, checklist, maintenant: INSTANT, reglages: REGLAGES });

const MOTIFS_PIEGES = [...Object.values(PIEGES), "187654", "187 654", "53217", "53 217", "SECRET-FUTUR"];
function aucunPiege(texte, ou) {
  const t = String(texte);
  for (const p of MOTIFS_PIEGES) assert.equal(t.includes(p), false, `« ${p} » ne doit pas figurer ${ou}`);
  assert.equal(/\b187[\s  ]?654\b/.test(t), false, `prix négocié ${ou}`);
  assert.equal(/\b53[\s  ]?217\b/.test(t), false, `budget travaux ${ou}`);
  assert.equal(t.includes(OPP_ID), false, `identifiant de l'opportunité ${ou}`);
}

// ─── 1. Contenu public figé à la validation ──────────────────────────────────
const prep = validation();
test("1. la validation remplit donnees_publiques (liste blanche), sans aucune donnée piège", () => {
  assert.equal(prep.ok, true, JSON.stringify(prep.raisons));
  const col = prep.version.donnees_publiques;
  assert.ok(col && Object.keys(col).length > 5, "colonne remplie");
  aucunPiege(JSON.stringify(col).replaceAll(OPP_ID, "ID"), "dans donnees_publiques");
  assert.equal(col.ville, "Exempleville");
  assert.deepEqual(col.photos, [{ chemin: P1, principale: true }, { chemin: P2, principale: false }], "photos figées sous forme de chemins, dans l'ordre choisi");
  assert.equal(col.validite.jusquau, "2026-12-31");
  assert.deepEqual(col.alertes, []);
});
test("1b. la colonne figée n'est jamais autre chose que la sortie de la liste blanche", () => {
  const direct = donneesPubliquesAFiger({ opportunite: opp(), version: { donnees: prep.version.donnees, validee_le: INSTANT, valide_jusquau: prep.version.valide_jusquau, numero: 1 }, bien, reglages: REGLAGES });
  assert.deepEqual(direct, prep.version.donnees_publiques);
});

// ─── 2. Liste blanche à la lecture ───────────────────────────────────────────
const colonne = prep.version.donnees_publiques;
const URLS = { [P1]: "https://signe.example/p1?token=1", [P2]: "https://signe.example/p2?token=2" };
// `reference_bien` (référence du bien dans le Stock de biens) : ajoutée par décision explicite de Matthieu du 09/12/2026 (tâche 3c réseaux).
const CHAMPS_PUBLICS = ["accroche", "carte_ville", "coordonnees", "description", "financement", "indicateurs", "logements", "mentions", "photos", "points_forts", "reference_bien", "risques", "secteur", "strategie", "titre", "validite", "ville"];
test("2. reponsePublique : exactement la liste blanche, même si la colonne contient beaucoup plus (pièges)", () => {
  const polluee = {
    ...colonne, adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, prix_negocie: "187654", notes: PIEGES.note, commentaires_internes: PIEGES.note,
    historique_negociation: PIEGES.negociation, reference: PIEGES.reference, bien_id: PIEGES.bien_id, lien_annonce: PIEGES.lien, cle_api: PIEGES.cle, secret: "SECRET-FUTUR",
    alertes: [{ motif: "x" }], version: { numero: 3 }, localisation: { adresse: PIEGES.adresse },
    coordonnees: { ...colonne.coordonnees, interne: "SECRET-FUTUR" }, indicateurs: [{ ...colonne.indicateurs[0], source_interne: "SECRET-FUTUR" }],
    financement: [{ libelle: "Investissement global", texte: "250 000 €", aConfirmer: false, nature: "estimé", prix_negocie: "187654" }],
  };
  const rep = reponsePublique(polluee, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual(Object.keys(rep).sort(), CHAMPS_PUBLICS);
  aucunPiege(JSON.stringify(rep), "dans la réponse publique");
  // Tâche 3h réseaux (décision de Matthieu du 10/12/2026) : la carte du conseiller ajoute whatsapp, lien_rdv, photo et source,
  // reconstruits et validés champ par champ (contrôles détaillés : verif-invest-opportunites-carte-conseiller.mjs) ; « interne » ne passe toujours pas.
  assert.deepEqual(Object.keys(rep.coordonnees).sort(), ["email", "lien_rdv", "nom", "photo", "source", "telephone", "whatsapp"]);
  assert.equal(rep.coordonnees.source, "general");
  assert.deepEqual([rep.coordonnees.whatsapp, rep.coordonnees.lien_rdv, rep.coordonnees.photo], ["", "", ""], "coordonnées générales : aucun champ de carte");
  for (const i of rep.indicateurs) assert.deepEqual(Object.keys(i).sort(), ["libelle", "nature", "texte"]);
  for (const l of rep.financement) assert.deepEqual(Object.keys(l).sort(), ["aConfirmer", "libelle", "nature", "texte"]);
  assert.equal(rep.ville, "Exempleville");
});
test("2b. les photos : seulement les chemins de CETTE opportunité, signés, en https ; la principale est la première", () => {
  const col = { ...colonne, photos: [{ chemin: P1 }, { chemin: P_AUTRE }, { chemin: "../../autre/secret.jpg" }, { chemin: P2 }, { chemin: 42 }] };
  assert.deepEqual(cheminsPhotosPubliques(col, OPP_ID), [P1, P2]);
  const rep = reponsePublique(col, { urlsParChemin: { ...URLS, [P_AUTRE]: "https://signe.example/autre" }, opportuniteId: OPP_ID });
  assert.deepEqual(rep.photos, [{ url: URLS[P1], principale: true }, { url: URLS[P2], principale: false }]);
  const http = reponsePublique(colonne, { urlsParChemin: { [P1]: "http://pas-https.example/x", [P2]: "javascript:alert(1)" }, opportuniteId: OPP_ID });
  assert.deepEqual(http.photos, []);
  assert.equal(JSON.stringify(rep).includes(P1), false, "jamais de chemin de stockage dans la réponse");
});
test("2c. la mention prévisionnelle est toujours présente, même si la colonne l'a perdue ; colonne vide ou absurde sans plantage", () => {
  assert.equal(reponsePublique({ ...colonne, mentions: [] }, { opportuniteId: OPP_ID }).mentions[0], MENTION_PREVISIONNELLE);
  assert.equal(reponsePublique({ ...colonne, mentions: ["a", MENTION_PREVISIONNELLE] }, { opportuniteId: OPP_ID }).mentions.filter((m) => m === MENTION_PREVISIONNELLE).length, 1);
  for (const v of [null, undefined, "x", 12, [], {}]) {
    const r = reponsePublique(v, { opportuniteId: OPP_ID });
    assert.deepEqual(r.photos, []); assert.equal(r.mentions[0], MENTION_PREVISIONNELLE);
  }
});
test("2d. chaque chiffre porte sa nature ; aucun chiffre « à confirmer » n'est présenté comme une valeur", () => {
  const rep = reponsePublique(colonne, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.ok(rep.indicateurs.length >= 4);
  for (const i of rep.indicateurs) assert.ok(i.nature, `nature de « ${i.libelle} »`);
  for (const l of rep.financement.filter((x) => x.aConfirmer)) assert.equal(l.texte, "à confirmer");
});

// ─── 3. Jeton ────────────────────────────────────────────────────────────────
test("3. jeton : 32 caractères aléatoires, sans doublon, format strict ; octets insuffisants refusés", () => {
  const vus = new Set();
  for (let i = 0; i < 500; i++) { const j = genererJeton(globalThis.crypto.getRandomValues(new Uint8Array(32))); assert.equal(j.length, 32); assert.ok(jetonValide(j)); vus.add(j); }
  assert.equal(vus.size, 500);
  assert.throws(() => genererJeton(new Uint8Array(10)));
  for (const mauvais of ["", "court", "a".repeat(31), "a".repeat(33), `${"a".repeat(31)}/`, `${"a".repeat(31)} `, "a".repeat(30) + "..", null, undefined, 42, ["a".repeat(32)]]) assert.equal(jetonValide(mauvais), false, String(mauvais));
  assert.equal(lienPublic("https://app.exemple.test/", "A".repeat(32)), `https://app.exemple.test/o/${"A".repeat(32)}`);
  assert.equal(lienPublic("https://app.exemple.test", "trop-court"), "");
});

// ─── 4. Route serveur, avec une fausse base ──────────────────────────────────
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
assert.equal(jetonValide(JETON), true);
const maintenant = () => new Date("2026-12-01T12:00:00Z");
function fausseBase(etat) {
  const journal = { selects: [], signatures: [] };
  const table = (nom) => {
    const filtres = []; let cols = "";
    const q = {
      select(c) { cols = c; journal.selects.push({ table: nom, cols: c }); return q; },
      eq(k, v) { filtres.push([k, v]); return q; },
      async maybeSingle() {
        const lignes = (nom === "invest_opportunites" ? etat.opps : etat.versions).filter((r) => filtres.every(([k, v]) => r[k] === v));
        const l = lignes[0]; if (!l) return { data: null, error: null };
        // la fausse base ne renvoie QUE les colonnes demandées
        return { data: Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c, l[c]])), error: null };
      },
    };
    return q;
  };
  return {
    journal,
    from: table,
    storage: { from: (bucket) => ({ createSignedUrls: async (chemins, duree) => { journal.signatures.push({ bucket, chemins, duree }); return { data: chemins.map((path) => ({ path, signedUrl: `https://signe.example/${path}?exp=${duree}` })), error: null }; } }) },
  };
}
// La ligne de version contient AUSSI des colonnes internes (pièges) : la route ne doit pas les lire.
const etatInitial = () => ({
  opps: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: "v1",
    adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, notes_internes: PIEGES.note, reference: PIEGES.reference }],
  versions: [{ id: "v1", opportunite_id: OPP_ID, donnees_publiques: JSON.parse(JSON.stringify(colonne)), validee_le: INSTANT, valide_jusquau: "2026-12-31",
    donnees: { adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, prix_negocie: "187654" }, donnees_qualifiees: { adresse: PIEGES.adresse } }],
});
function fausseReponse() {
  const r = { statut: 0, entetes: {}, corps: "" };
  return { r, setHeader(k, v) { r.entetes[k.toLowerCase()] = String(v); }, status(s) { r.statut = s; return this; }, send(c) { r.corps = String(c); return this; }, end() { return this; } };
}
async function appeler(etat, { query = {}, jeton = JETON, ip = "203.0.113.7", methode = "GET", app = "<!DOCTYPE html><html><head><title>Profero</title></head><body><div id=\"root\"></div></body></html>", limiteur = creerLimiteur({ max: 1000 }), hote = "app.exemple.test" } = {}) {
  const base = fausseBase(etat);
  const h = creerHandler({ configure: true, admin: () => base, limiteur, maintenant, chargerApp: async () => app });
  const res = fausseReponse();
  await h({ method: methode, query: { jeton, ...query }, headers: { "x-real-ip": ip, host: hote, "x-forwarded-proto": "https" } }, res);
  return { ...res.r, base };
}

test("4. jeton valide : 200 avec la version validée ; photos signées ≤ 1 h du bucket privé, seulement celles figées", async () => {
  const etat = etatInitial();
  const r = await appeler(etat);
  assert.equal(r.statut, 200);
  const rep = JSON.parse(r.corps);
  assert.deepEqual(Object.keys(rep).sort(), CHAMPS_PUBLICS);
  assert.equal(rep.ville, "Exempleville");
  assert.equal(rep.photos.length, 2);
  assert.ok(rep.photos[0].url.startsWith("https://signe.example/") && rep.photos[0].principale);
  assert.deepEqual(r.base.journal.signatures.map((s) => [s.bucket, s.chemins, s.duree]), [["invest-opportunites", [P1, P2], DUREE_URL_PHOTO_SECONDES]]);
  assert.ok(DUREE_URL_PHOTO_SECONDES > 0 && DUREE_URL_PHOTO_SECONDES <= 3600);
  assert.equal(rep.validite.jusquau, "2026-12-31");
  aucunPiege(r.corps.replaceAll(OPP_ID, "ID"), "dans la réponse JSON");
});
test("4b. la route ne lit QUE donnees_publiques (et la validité) de la version : aucune autre colonne, aucune autre table", async () => {
  const r = await appeler(etatInitial());
  const v = r.base.journal.selects.filter((s) => s.table === "invest_opportunite_versions");
  assert.deepEqual(v.map((s) => s.cols), ["donnees_publiques,validee_le,valide_jusquau"]);
  assert.deepEqual([...new Set(r.base.journal.selects.map((s) => s.table))].sort(), ["invest_opportunite_versions", "invest_opportunites"]);
  const o = r.base.journal.selects.find((s) => s.table === "invest_opportunites").cols.split(",");
  for (const interdit of ["adresse", "vendeur", "agence", "notes", "reference", "titre", "selection", "*"]) assert.equal(o.some((c) => c.includes(interdit)), false, interdit);
  const src = lire("api/_lib/opportunitePublique.js");
  assert.equal(/select\(\s*["'`]\*/.test(src), false, "jamais select(*)");
  assert.equal(/invest_biens|invest_prospects|invest_clients|utilisateurs/.test(src), false, "ni bien, ni CRM, ni utilisateurs");
});
test("4c. 404 IDENTIQUE (statut, en-têtes, corps) : jeton inconnu, mal formé, page désactivée, non commercialisée, à actualiser, expirée, sans version, colonne vide, alertes", async () => {
  const variantes = {
    inconnu: { jeton: "Z".repeat(32) },
    malforme: { jeton: "../../etc/passwd" },
    absent: { jeton: null },
    desactivee: { modif: (e) => { e.opps[0].page_active = false; } },
    non_commercialisee: { modif: (e) => { e.opps[0].statut = "reservee"; } },
    suspendue: { modif: (e) => { e.opps[0].statut = "suspendue"; } },
    a_actualiser: { modif: (e) => { e.opps[0].a_actualiser = true; } },
    ecarts: { modif: (e) => { e.opps[0].ecarts = [{ champ: "travaux" }]; } },
    expiree: { modif: (e) => { e.versions[0].valide_jusquau = "2026-11-30"; } },
    sans_date: { modif: (e) => { e.versions[0].valide_jusquau = null; } },
    non_validee: { modif: (e) => { e.versions[0].validee_le = null; } },
    sans_version: { modif: (e) => { e.opps[0].version_courante_id = null; } },
    version_autre_opp: { modif: (e) => { e.versions[0].opportunite_id = AUTRE_OPP_ID; } },
    colonne_vide: { modif: (e) => { e.versions[0].donnees_publiques = {}; } },
    alertes: { modif: (e) => { e.versions[0].donnees_publiques.alertes = [{ motif: "adresse du bien" }]; } },
  };
  const resultats = {};
  for (const [nom, v] of Object.entries(variantes)) {
    const etat = etatInitial(); v.modif?.(etat);
    const r = await appeler(etat, { jeton: "jeton" in v ? v.jeton : JETON });
    resultats[nom] = { statut: r.statut, entetes: r.entetes, corps: r.corps };
  }
  const ref = JSON.stringify(resultats.inconnu);
  assert.equal(resultats.inconnu.statut, 404);
  for (const [nom, r] of Object.entries(resultats)) assert.equal(JSON.stringify(r), ref, `réponse de « ${nom} » différente d'un jeton inconnu`);
  assert.equal(resultats.inconnu.corps, JSON.stringify({ erreur: "introuvable" }));
  assert.equal(resultats.inconnu.entetes["cache-control"], "no-store");
  // la même chose pour l'aperçu de lien (HTML)
  const htmls = {};
  for (const [nom, v] of Object.entries(variantes)) {
    const etat = etatInitial(); v.modif?.(etat);
    const r = await appeler(etat, { jeton: "jeton" in v ? v.jeton : JETON, query: { format: "html" } });
    htmls[nom] = JSON.stringify({ statut: r.statut, entetes: r.entetes, corps: r.corps });
  }
  for (const [nom, h] of Object.entries(htmls)) assert.equal(h, htmls.inconnu, `aperçu de « ${nom} » différent d'un jeton inconnu`);
  assert.equal(JSON.parse(htmls.inconnu).statut, 404);
  assert.equal(JSON.parse(htmls.inconnu).corps.includes("og:"), false, "aucune balise d'aperçu sur un 404");
});
test("4d. le jeton est la seule porte : régénérer invalide l'ancien lien, le nouveau fonctionne ; désactiver ferme, réactiver rouvre", async () => {
  const etat = etatInitial();
  assert.equal((await appeler(etat)).statut, 200);
  const NOUVEAU = genererJeton(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  etat.opps[0].page_jeton = NOUVEAU; // « Régénérer le lien »
  assert.equal((await appeler(etat, { jeton: JETON })).statut, 404, "l'ancien lien est mort");
  assert.equal((await appeler(etat, { jeton: NOUVEAU })).statut, 200, "le nouveau fonctionne");
  etat.opps[0].page_active = false;
  assert.equal((await appeler(etat, { jeton: NOUVEAU })).statut, 404);
  etat.opps[0].page_active = true;
  assert.equal((await appeler(etat, { jeton: NOUVEAU })).statut, 200);
});
test("4e. dernier jour de validité inclus ; lendemain refusé", async () => {
  const etat = etatInitial();
  etat.versions[0].valide_jusquau = "2026-12-01";
  assert.equal((await appeler(etat)).statut, 200);
  etat.versions[0].valide_jusquau = "2026-11-30";
  assert.equal((await appeler(etat)).statut, 404);
});
test("4f. en-têtes : noindex, Cache-Control court, pas de référent, pas de sniffing ; JSON", async () => {
  const r = await appeler(etatInitial());
  assert.match(r.entetes["x-robots-tag"], /noindex/);
  assert.match(r.entetes["content-type"], /^application\/json/);
  const m = /max-age=(\d+)/.exec(r.entetes["cache-control"]);
  assert.ok(m && Number(m[1]) <= 60, r.entetes["cache-control"]);
  assert.equal(r.entetes["referrer-policy"], "no-referrer");
  assert.equal(r.entetes["x-content-type-options"], "nosniff");
  const e = await appeler(etatInitial(), { jeton: "x" });
  assert.match(e.entetes["x-robots-tag"], /noindex/);
});
test("4g. limitation de débit par IP : au-delà du seuil, 429 ; une autre IP n'est pas touchée ; la fenêtre se vide", async () => {
  let t = 0;
  const limiteur = creerLimiteur({ max: 5, fenetreMs: 60000, maintenant: () => t });
  const statuts = [];
  for (let i = 0; i < 7; i++) statuts.push((await appeler(etatInitial(), { limiteur })).statut);
  assert.deepEqual(statuts, [200, 200, 200, 200, 200, 429, 429]);
  assert.equal((await appeler(etatInitial(), { limiteur, ip: "198.51.100.9" })).statut, 200);
  const r429 = await appeler(etatInitial(), { limiteur });
  assert.equal(r429.entetes["retry-after"], "60");
  assert.equal(r429.entetes["cache-control"], "no-store");
  t = 61000;
  assert.equal((await appeler(etatInitial(), { limiteur })).statut, 200, "fenêtre écoulée");
});
test("4h. méthode : GET et HEAD pour la lecture ; POST réservé au formulaire d'intérêt (tâche 18, vérifié par verif-invest-opportunites-formulaire) ; PUT et DELETE refusés", async () => {
  assert.equal((await appeler(etatInitial(), { methode: "PUT" })).statut, 405);
  assert.equal((await appeler(etatInitial(), { methode: "DELETE" })).statut, 405);
  assert.match((await appeler(etatInitial(), { methode: "DELETE" })).entetes.allow, /GET, HEAD, POST/);
});
test("4i. base indisponible : 503 (jamais un faux « introuvable » ni une fuite)", async () => {
  const h = creerHandler({ configure: true, admin: () => ({ from: () => ({ select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: null, error: { message: "boom " + PIEGES.note } }; } }) }), limiteur: creerLimiteur(), maintenant, chargerApp: async () => null });
  const res = fausseReponse();
  await h({ method: "GET", query: { jeton: JETON }, headers: {} }, res);
  assert.equal(res.r.statut, 503);
  assert.equal(res.r.corps.includes(PIEGES.note), false);
  const h2 = creerHandler({ configure: false, limiteur: creerLimiteur(), maintenant });
  const res2 = fausseReponse(); await h2({ method: "GET", query: { jeton: JETON }, headers: {} }, res2);
  assert.equal(res2.r.statut, 503);
});

// ─── 5. Aperçu de lien (Open Graph) ──────────────────────────────────────────
test("5. aperçu : HTML de l'application + balises (titre, ville, image principale signée), sans aucune donnée piège", async () => {
  const r = await appeler(etatInitial(), { query: { format: "html" } });
  assert.equal(r.statut, 200);
  assert.match(r.entetes["content-type"], /^text\/html/);
  assert.match(r.entetes["x-robots-tag"], /noindex/);
  assert.ok(r.corps.includes('<div id="root">'), "c'est bien l'application");
  assert.ok(r.corps.includes('<meta property="og:title" content="Immeuble de rapport — Exempleville'));
  assert.ok(r.corps.includes(`<meta property="og:image" content="https://signe.example/${P1}`));
  assert.ok(r.corps.includes('<meta property="og:description" content="Deux T2 près de la gare">'));
  assert.ok(r.corps.includes(`content="https://app.exemple.test/o/${JETON}"`), "adresse de la page");
  assert.equal((r.corps.match(/<title>/g) || []).length, 1, "un seul <title>");
  aucunPiege(r.corps.replaceAll(OPP_ID, "ID"), "dans le HTML d'aperçu");
  assert.equal(r.corps.includes(P2), false, "seule l'image principale est dans l'aperçu");
});
test("5b. aperçu : si l'application n'est pas lisible (mur d'authentification, panne), page minimale avec les balises", async () => {
  const r = await appeler(etatInitial(), { query: { format: "html" }, app: null });
  assert.equal(r.statut, 200);
  assert.ok(r.corps.includes("og:title") && r.corps.includes("og:image"));
  aucunPiege(r.corps.replaceAll(OPP_ID, "ID"), "dans la page minimale");
});
test("5c. balises : valeurs échappées (une accroche piégée ne casse pas le HTML) ; sans photo, pas d'image", () => {
  const rep = reponsePublique({ ...colonne, titre: 'Titre "piégé" <script>alert(1)</script>', accroche: "A & B > C", photos: [] }, { opportuniteId: OPP_ID });
  const b = balisesOpenGraph(rep, { urlPage: 'https://x.test/o/"><script>' });
  assert.equal(/<script>/.test(b), false);
  assert.equal(b.includes("og:image"), false);
  assert.ok(b.includes("&lt;script&gt;"));
  assert.equal(injecterBalises("<html><head><title>A</title></head><body></body></html>", "<meta name=\"x\">").includes("<title>A</title>"), false);
});
test("5d. vercel.json : les robots d'aperçu vont à la fonction, les navigateurs à l'application ; noindex sur /o/", () => {
  const v = JSON.parse(lire("vercel.json"));
  const bots = v.rewrites.find((r) => r.source === "/o/:jeton");
  assert.ok(bots, "règle /o/:jeton");
  assert.equal(bots.destination, "/api/opportunite-publique?jeton=:jeton&format=html");
  const ua = new RegExp(`^${bots.has[0].value}$`);
  for (const robot of ["WhatsApp/2.23.20 A", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Twitterbot/1.0", "LinkedInBot/1.0", "TelegramBot (like TwitterBot)", "Slackbot-LinkExpanding 1.0", "Mozilla/5.0 (compatible; Discordbot/2.0)"]) assert.ok(ua.test(robot), robot);
  for (const nav of ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"]) assert.equal(ua.test(nav), false, nav);
  assert.ok(v.rewrites.findIndex((r) => r === bots) < v.rewrites.findIndex((r) => r.destination === "/index.html"), "avant la règle attrape-tout");
  const h = v.headers.find((x) => x.source === "/o/(.*)");
  assert.ok(h.headers.some((x) => x.key === "X-Robots-Tag" && /noindex/.test(x.value)));
});
test("5e. une seule fonction ajoutée à api/ (limite de fonctions du forfait)", () => {
  const fonctions = readdirSync(new URL("../api", import.meta.url)).filter((f) => f.endsWith(".js"));
  assert.ok(fonctions.includes("opportunite-publique.js"));
  assert.ok(fonctions.length <= 12, `${fonctions.length} fonctions`);
});

// ─── 6. Page /o/:jeton, interrupteur, activation ─────────────────────────────
test("6. main.jsx et vite.config.js : /o/:jeton est une page à part, sans service worker du bureau", () => {
  const main = lire("src/main.jsx");
  assert.match(main, /estPagePublique = \/\^\\\/o\\\/\[\^\/\]\+\\\/\?\$\/\.test\(window\.location\.pathname\)/);
  assert.match(main, /import\('\.\/PagePublique\/PageOpportunitePublique\.jsx'\)/);
  assert.match(main, /if \(!estPortailClient && !estPagePublique( && !estEspaceSousTraitant)?\) initPWA\(\)/); // + espace sous-traitant (chantiers sous-traités, tâche 12)
  assert.match(lire("vite.config.js"), /navigateFallbackDenylist: \[\/\^\\\/espace-client\/, (\/\^\\\/espace-sous-traitant\/, )?\/\^\\\/o\\\//);
  const re = /^\/o\/[^/]+\/?$/;
  assert.ok(re.test(`/o/${JETON}`) && re.test(`/o/${JETON}/`));
  for (const non of ["/", "/o", "/o/", "/objets/abc", "/o/a/b", "/espace-client"]) assert.equal(re.test(non), false, non);
});
test("6b. la page publique : n'importe ni la base ni le bureau, n'appelle que la route serveur ; boutons dossier et rendez-vous ; mention", () => {
  const src = lire("src/PagePublique/PageOpportunitePublique.jsx");
  const imports = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(imports, ["react", "../Invest/logoGroupe.js", "../Invest/opportunites/supports/carteVille.js", "../Invest/opportunites/supports/carteConseiller.js", "../Invest/opportunites/supports/lieuPublic.js", "../Invest/opportunites/demandePublique.js", "../Invest/opportunites/natureVisuel.js", "./ConseillerFlottant.jsx"], "React, le module pur du logo, celui de la carte de la ville (tâche 3c réseaux), celui de la carte du conseiller (tâche 3h réseaux), le libellé du lieu et la validation du formulaire (tâche 3j réseaux), la nature des visuels (tâche P2 réseaux), rien d'autre");
  // Tâche 3m réseaux : + la carte du conseiller flottante, qui n'importe elle aussi que React et des modules purs.
  assert.deepEqual([...lire("src/PagePublique/ConseillerFlottant.jsx").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["react", "../Invest/opportunites/supports/conseillerFlottant.js", "../Invest/logoGroupe.js"]);
  // Tâche 3j réseaux : les deux nouveaux modules restent purs (ni base, ni bureau).
  assert.equal([...lire("src/Invest/opportunites/supports/lieuPublic.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "lieuPublic.mjs n'importe rien");
  assert.deepEqual([...lire("src/Invest/opportunites/demandePublique.mjs").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../crm/rapprochement.mjs", "./canalLien.mjs", "./canalLien.mjs"]);
  assert.equal([...lire("src/Invest/opportunites/canalLien.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "canalLien.mjs (tâche 7 réseaux) n'importe rien");
  // Le module de la carte du conseiller (tâche 3h réseaux) reste pur : il n'importe que les règles pures de l'espace client, qui n'importent rien.
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteConseiller.js").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./carteConseiller.mjs"]);
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteConseiller.mjs").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../../../Portail/conseillerVue.mjs"]);
  assert.equal([...lire("src/Portail/conseillerVue.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "conseillerVue.mjs n'importe rien");
  // Le module de la carte (tâche 3c réseaux) reste pur : il n'importe rien (ni base, ni bureau).
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteVille.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "carteVille.mjs n'importe rien");
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteVille.js").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./carteVille.mjs", "../../cleGoogleMaps.js"], "façade : seulement le module pur et la clé partagée (tâche 3g)");
  assert.equal([...lire("src/Invest/cleGoogleMaps.js").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "cleGoogleMaps.js n'importe rien (ni base, ni bureau)");
  assert.ok(src.includes("/api/opportunite-publique?jeton="));
  assert.ok(src.includes("Recevoir le dossier complet") && src.includes("Prendre rendez-vous"));
  assert.ok(src.includes("mailto:") && src.includes("tel:"));
  assert.ok(src.includes("rep.mentions.map"), "mentions affichées depuis la réponse (la mention prévisionnelle y est imposée côté serveur)");
  assert.ok(src.includes("Chiffres clés") && src.includes("Points forts") && src.includes("pp-nature"));
  assert.equal(/adresse(?!\s+exacte)/i.test(src.replace(/\/\/.*$/gm, "").replace(/Jamais d'adresse/g, "")), false, "aucun champ adresse");
  assert.ok(src.includes('"robots"'), "noindex posé aussi côté page");
});
test("6c. liens des boutons : e-mail et téléphone des coordonnées ; bouton masqué si la coordonnée manque", async () => {
  // le composant est du JSX : on teste ses deux fonctions de lien en les extrayant du source
  const src = lire("src/PagePublique/PageOpportunitePublique.jsx");
  const corps = src.slice(src.indexOf("const chiffresTel"), src.indexOf("function Etat"));
  // `majusculesCommune` (tâche P2c réseaux, ville mise en forme dans l'objet du message) : importée par le composant.
  const { lienDossier, lienRendezVous } = new Function("majusculesCommune", `${corps.replaceAll("export function", "function")}; return { lienDossier, lienRendezVous };`)(majusculesCommune);
  const rep = reponsePublique(colonne, { opportuniteId: OPP_ID });
  assert.match(lienDossier(rep), /^mailto:contact@exemple\.test\?subject=Dossier%20complet/);
  assert.equal(lienRendezVous(rep), "tel:0123456789");
  assert.equal(lienRendezVous({ ...rep, coordonnees: { email: "contact@exemple.test", telephone: "" } }).startsWith("mailto:contact@exemple.test"), true);
  assert.equal(lienDossier({ ...rep, coordonnees: { email: "" } }), null);
  assert.equal(lienRendezVous({ ...rep, coordonnees: {} }), null);
});
const versionValidee = (patch = {}) => ({ id: "v1", numero: 1, validee_le: INSTANT, valide_jusquau: "2026-12-31", donnees_publiques: colonne, ...patch });
const commercialisee = (patch = {}) => opp({ statut: "en_commercialisation", ...patch });
test("6d. activation : seulement en commercialisation, version validée, non expirée, sans écart, contenu public figé, avec photo", () => {
  const ok = (o, v, j = JOUR) => peutActiverPagePublique({ opportunite: o, version: v, aujourdhui: j });
  assert.deepEqual(ok(commercialisee(), versionValidee()), { ok: true, raisons: [] });
  assert.equal(ok(opp({ statut: "validee" }), versionValidee()).ok, false);
  assert.equal(ok(commercialisee(), versionValidee({ donnees_publiques: {} })).ok, false, "version validée avant la tâche 17 : colonne vide");
  assert.match(ok(commercialisee(), versionValidee({ donnees_publiques: {} })).raisons.join(" "), /nouvelle version/);
  assert.equal(ok(commercialisee(), versionValidee(), "2027-01-01").ok, false, "expirée");
  assert.equal(ok(commercialisee({ a_actualiser: true }), versionValidee()).ok, false);
  assert.equal(ok(commercialisee(), versionValidee({ validee_le: null })).ok, false);
  assert.equal(ok(commercialisee(), null).ok, false);
  assert.equal(ok(commercialisee(), versionValidee({ donnees_publiques: { ...colonne, photos: [] } })).ok, false);
  assert.equal(ok(commercialisee(), versionValidee({ donnees_publiques: { ...colonne, alertes: [{ motif: "adresse du bien" }] } })).ok, false);
});
test("6e. section « Page publique » du détail : interrupteur, jeton généré s'il manque, régénération confirmée, lien copiable, journal sans jeton", () => {
  const src = lire("src/Invest/opportunites/PagePubliqueOpportunite.jsx");
  assert.ok(src.includes('role="switch"'));
  assert.ok(/page_active: true, page_jeton: jeton/.test(src) && /jetonValide\(opp\.page_jeton\) \? opp\.page_jeton : nouveauJeton\(\)/.test(src), "jeton généré seulement s'il manque");
  assert.ok(/window\.confirm\(/.test(src) && src.includes("Régénérer le lien") && src.includes("Copier le lien"));
  assert.ok(src.includes("page_active: false"));
  assert.ok(src.includes("crypto.getRandomValues"), "hasard du navigateur");
  assert.ok(/detail: \{ action, version: courante\?\.numero \?\? null \}/.test(src), "le journal ne reçoit pas le jeton");
  assert.ok(src.includes("peutActiverPagePublique"));
  const detail = lire("src/Invest/opportunites/DetailOpportunite.jsx");
  assert.ok(detail.includes("<PagePubliqueOpportunite") && detail.includes("LIBELLES_EVENEMENTS.page_publique"));
});
test("6f. aucun SQL : la colonne et le jeton unique existent déjà ; la validation écrit donnees_publiques dans la même mise à jour (version non encore validée)", () => {
  const mig = lire("supabase/migrations/20261130150000_invest_opportunites.sql");
  assert.ok(/page_active\s+boolean not null default false/.test(mig) && /page_jeton\s+text unique/.test(mig) && /donnees_publiques\s+jsonb not null default/.test(mig));
  const fichiers = readdirSync(new URL("../supabase/migrations", import.meta.url)).filter((f) => f >= "20261201150000");
  assert.deepEqual(fichiers.filter((f) => /page_publique/.test(f)), [], "aucune migration ajoutée par la tâche 17");
  assert.equal("donnees_publiques" in prep.version, true);
});
test("6g. journalMaj.js : entrée de la tâche 17", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.ok(/Invest : page publique d'une opportunité/.test(j));
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
