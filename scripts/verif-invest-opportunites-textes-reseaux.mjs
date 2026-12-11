#!/usr/bin/env node
// Vérifie la tâche 5 du projet « Opportunités — réseaux sociaux » : texte de
// publication décliné par réseau (LinkedIn, Facebook, Instagram, story,
// WhatsApp, e-mail) et bibliothèque de hashtags réglée par l'administrateur.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-textes-reseaux.mjs
//
//  1. chaque réseau sous sa limite, y compris avec des données très longues ;
//  2. mentions (prévisionnelle, projection) jamais raccourcies ;
//  3. aucun lien dans les textes Instagram et story ;
//  4. hashtags : uniquement la liste réglée (+ ville si activée), rien tiré du titre ;
//  5. validation des hashtags ; 6. nombre maximal par réseau ;
//  7. blocs décochés respectés ; 8. mention de projection ;
//  9. aucune donnée interdite (pièges) ; 10. ville en majuscules correctes ;
// 11. WhatsApp et texte « neutre » d'origine non régressés ; LinkedIn : accroche avant « voir plus » ;
// 12. module pur, façade, éditeur, réglages, journal, workflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireTextePublication, construireTextes, MENTION_COURTE, LONGUEUR_WHATSAPP_MAX } from "../src/Invest/opportunites/supports/textePublication.mjs";
import {
  construireTexteReseau, construireTextesReseaux, RESEAUX_TEXTE, RELEVE_LIMITES, MENTION_PROJECTION_TEXTE, LINKEDIN_ACCROCHE_MAX, PHRASE_ADRESSE,
} from "../src/Invest/opportunites/supports/textesReseaux.mjs";
import {
  CLE_HASHTAGS, HASHTAGS_DEFAUT, HASHTAGS_PAR_RESEAU, erreurHashtag, hashtagValide, validerHashtags, normaliserHashtags, hashtagsParDefaut,
  hashtagsPour, hashtagVille, lireHashtagsPlanningConfig, listeHashtagsPropre,
} from "../src/Invest/opportunites/supports/hashtagsReseaux.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { varianteDe } from "../src/Invest/opportunites/registre.mjs";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ─── Données fictives avec PIÈGES (tout ce qui ne doit jamais sortir) ────────
const PIEGES = {
  adresse: "7 impasse des Lilas", agence: "Agence-Piege-Immo", vendeur: "VENDEUR-PIEGE Durand", lien: "annonces.example/abc123-piege",
  note: "NOTE-INTERNE-PIEGE", negociation: "HISTORIQUE-NEGO-PIEGE", bien_id: "bien-piege-42", chemin: "opp-piege/photo-a.jpg",
};
const REFERENCE = "OPP-2026-0042";
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
  note_interne: PIEGES.note,
};
const bien = {
  id: PIEGES.bien_id, adresse: PIEGES.adresse, ville: "fictif-sur-sarthe", code_postal: "99999", agence: PIEGES.agence, lien_annonce: `https://${PIEGES.lien}`,
  vendeur: PIEGES.vendeur, notes: PIEGES.note, visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const simulation = simulationsDuBien(bien)[0];
const locatif = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
const photosDe = (projection = false) => [PIEGES.chemin, "opp-piege/photo-b.jpg", "opp-piege/photo-c.jpg"].map((chemin, i) => ({
  chemin, ordre: i + 1, principale: i === 0, droits_verifies: true, origine: "propre", source: null, ...(projection && i === 0 ? { nature: "projection" } : {}),
}));
const URLS = Object.fromEntries(photosDe().map((p, i) => [p.chemin, `https://signe.example/${i}?jeton=${i}`]));
const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe fictif-Profero", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
const opp = (patch = {}, { projection = false, informations } = {}) => ({
  id: "opp-1", reference: REFERENCE, statut: "validee", strategie: "locatif", titre: "fictif-Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués.", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"],
  risques: ["Vacance possible"], secteur_public: "fictif-sur-sarthe", a_actualiser: false, ecarts: [],
  adresse: PIEGES.adresse, vendeur: PIEGES.vendeur, agence: PIEGES.agence, lien_annonce: PIEGES.lien, notes_internes: PIEGES.note, historique_negociation: PIEGES.negociation,
  selection: { photos: photosDe(projection), presentation: informations ? { informations } : {} }, ...patch,
});
const validee = (o) => {
  const photos = o.selection.photos;
  return { id: "v2", numero: 2, validee_le: "2026-11-30T10:00:00Z", valide_jusquau: "2026-12-30", donnees: { ...locatif, photos, presentation: figerPresentation({ opportunite: o, donnees: locatif, photos, reglages: REGLAGES }) } };
};
const pubDe = (o = opp()) => construireDonneesPubliques({ opportunite: o, version: validee(o), bien, reglages: REGLAGES, urlsPhotos: URLS });
const tous = (pub, opts = {}) => construireTextesReseaux(pub, { reference: REFERENCE, ...opts });
const aucunPiege = (texte, ctx) => {
  for (const p of Object.values(PIEGES)) assert.equal(String(texte).includes(p), false, `« ${p} » ${ctx}`);
  assert.equal(/\b187[\s  ]?654\b/.test(texte), false, `prix négocié ${ctx}`);
  assert.equal(/\b53[\s  ]?217\b/.test(texte), false, `budget travaux ${ctx}`);
  assert.equal(/Lilas|jeton=|signe\.example/.test(texte), false, `adresse ou lien signé ${ctx}`);
};
const LONG = "motlong ".repeat(500);
const pubLongue = () => {
  const p = pubDe(opp({ titre: `Titre ${LONG}`, accroche: LONG, points_forts: [LONG, LONG, LONG, LONG, LONG, LONG] }));
  return { ...p, strategie: LONG, secteur: LONG, indicateurs: Array.from({ length: 6 }, (_, i) => ({ cle: `k${i}`, libelle: `Indicateur ${LONG}`, texte: `${i} ${LONG}`, nature: LONG })),
    coordonnees: { source: "conseiller", nom: `fictif ${LONG}`, telephone: "06 12 34 56 78", email: `${"a".repeat(300)}@exemple.test`, whatsapp: "+33612345678", lien_rdv: `https://calendar.app.google/${"x".repeat(900)}` } };
};

// ─── 1. Limites ───────────────────────────────────────────────────────────────
test("1. chaque réseau sous sa limite, données normales et très longues (cible respectée hors WhatsApp)", () => {
  assert.equal(RELEVE_LIMITES, "10/12/2026");
  assert.deepEqual(RESEAUX_TEXTE.map((r) => r.id), ["linkedin", "facebook", "instagram", "story", "whatsapp", "email"]);
  const lim = Object.fromEntries(RESEAUX_TEXTE.map((r) => [r.id, r]));
  assert.equal(lim.linkedin.limite, 3000); assert.equal(lim.facebook.limite, 63206); assert.equal(lim.facebook.cible, 600); // 500 → 600 à la tâche 7 (ligne du lien de la page)
  assert.equal(lim.instagram.limite, 2200); assert.ok(lim.story.limite <= 250); assert.equal(lim.whatsapp.limite, LONGUEUR_WHATSAPP_MAX);
  for (const pub of [pubDe(), pubLongue(), pubDe(opp({}, { projection: true }))]) {
    for (const filigrane of [null, "BROUILLON — non diffusable"]) {
      for (const t of tous(pub, { filigrane })) {
        assert.equal(t.longueur, t.texte.length);
        assert.ok(t.longueur <= t.limite && !t.trop_long, `${t.id} : ${t.longueur} > ${t.limite}`);
        if (t.id !== "whatsapp") assert.ok(t.longueur <= t.cible, `${t.id} : ${t.longueur} > cible ${t.cible}`);
      }
    }
  }
  const t = construireTexteReseau(pubLongue(), "facebook", { reference: REFERENCE });
  assert.ok(t.raccourci, "texte long : raccourci signalé");
});

test("1b. Facebook : ordre de retrait — points forts, chiffres un par un, stratégie, liens, hashtags, puis l'accroche en dernier (avant le titre)", () => {
  const ACC = "fictif-accroche du conseiller, argument principal de la publication, gardée entière tant que possible";
  const base = pubDe(opp({ accroche: ACC, points_forts: ["fictif-Point-A", "fictif-Point-B", "fictif-Point-C"] }));
  const pub = { ...base, indicateurs: Array.from({ length: 6 }, (_, i) => ({ cle: `k${i}`, libelle: `fictif-Indicateur ${i}`, texte: `${i + 1}0 000 €`, nature: "estimé" })),
    coordonnees: { source: "conseiller", nom: "fictif-Conseiller", telephone: "06 12 34 56 78", email: "c@exemple.test", whatsapp: "+33612345678", lien_rdv: "https://calendar.app.google/fictif" } };
  const reglage = { liste: ["#fictifUn", "#fictifDeux", "#fictifTrois"], ville: false, max: { linkedin: 5, facebook: 3, instagram: 15 } };
  const t = construireTexteReseau(pub, "facebook", { reference: REFERENCE, hashtags: reglage });
  assert.ok(t.longueur <= 600, `≤ 600 : ${t.longueur}`);
  assert.ok(t.texte.includes(ACC), `accroche entière :\n${t.texte}`);
  assert.equal(t.texte.includes("fictif-Point-A"), false, "points forts retirés d'abord");
  // Accroche raccourcie seulement quand chiffres, liens et hashtags sont déjà partis.
  // Cible 600 (tâche 7) : titre, secteur et nom longs pour que l'accroche doive vraiment être raccourcie.
  const long = construireTexteReseau({ ...pub, accroche: "fictif ".repeat(90), titre: `${pub.titre} ${"grand ".repeat(15)}`, secteur: `fictif-Quartier ${"long ".repeat(15)}`,
    coordonnees: { ...pub.coordonnees, nom: `fictif-Conseiller ${"nom ".repeat(12)}` } }, "facebook", { reference: REFERENCE, hashtags: reglage });
  assert.ok(long.longueur <= 600 && long.raccourci);
  assert.ok(long.texte.includes("…"), "accroche raccourcie");
  assert.equal(/fictif-Indicateur|wa\.me|calendar\.app|#fictif/.test(long.texte), false, `chiffres, liens et hashtags partis avant l'accroche :\n${long.texte}`);
  assert.ok(long.texte.includes("fictif-Immeuble de rapport"), "titre gardé");
});

// ─── 2. Mentions ──────────────────────────────────────────────────────────────
test("2. mentions jamais raccourcies : prévisionnelle (courte sur les réseaux, complète dans l'e-mail), projection, adresse", () => {
  for (const pub of [pubDe(), pubLongue(), { ...pubLongue(), photos: [{ url: "u", principale: true, projection: true }] }, null, {}]) {
    for (const t of tous(pub)) {
      assert.ok(t.texte.includes(t.id === "email" ? MENTION_PREVISIONNELLE : MENTION_COURTE), `${t.id} : mention prévisionnelle entière`);
      if (t.id !== "story") assert.ok(t.texte.includes(PHRASE_ADRESSE), `${t.id} : adresse communiquée aux investisseurs qualifiés`);
    }
  }
  for (const t of tous({ ...pubLongue(), photos: [{ url: "u", principale: true, projection: true }] })) assert.ok(t.texte.includes(MENTION_PROJECTION_TEXTE), `${t.id} : mention de projection entière`);
});

// ─── 3. Instagram / story sans lien ───────────────────────────────────────────
test("3. aucun lien dans les textes Instagram et story (WhatsApp, rendez-vous, e-mail, liens saisis) ; « lien en bio »", () => {
  const p = pubLongue();
  const pieges = { ...p, titre: "Voir https://exemple.test/x et www.fictif.fr", accroche: "Infos sur fictif-agence.com/annonce", points_forts: ["Détails : http://fictif.test/a"] };
  for (const pub of [pubDe(), p, pieges]) {
    for (const id of ["instagram", "story"]) {
      const t = construireTexteReseau(pub, id, { reference: REFERENCE }).texte;
      assert.equal(/https?:\/\/|www\.|wa\.me|calendar\.app|\.com\b|\.fr\b|@/.test(t), false, `${id} : aucun lien ni e-mail\n${t}`);
    }
  }
  assert.ok(construireTexteReseau(pubDe(), "instagram").texte.includes("Lien en bio"));
  assert.ok(construireTexteReseau(pubDe(), "story").texte.includes("message privé"));
});

// ─── 4. Hashtags issus de la liste ────────────────────────────────────────────
test("4. hashtags : seulement la liste réglée (+ ville si activée), jamais tirés du titre ni des textes saisis", () => {
  const reglage = { liste: ["#fictifUn", "#fictifDeux", "#fictifTrois", "#fictifQuatre"], ville: false, max: { linkedin: 5, facebook: 3, instagram: 15 } };
  const pub = pubDe(opp({ titre: "Superbe #ImmeubleTitre", accroche: "#AccrocheTag à saisir", points_forts: ["#PointFort ok", "b", "c"] }));
  for (const t of tous(pub, { hashtags: reglage })) {
    const tags = t.texte.match(/#[\p{L}\p{N}_]+/gu) || [];
    for (const h of tags) assert.ok(reglage.liste.includes(h), `${t.id} : hashtag inventé ${h}`);
    assert.deepEqual(tags, t.hashtags, `${t.id} : hashtags affichés = hashtags rendus`);
  }
  // Liste absente : liste par défaut ; liste enregistrée vide : aucun hashtag.
  const defaut = construireTexteReseau(pubDe(), "instagram", { hashtags: null });
  assert.ok(defaut.hashtags.every((h) => h === hashtagVille("fictif-sur-sarthe") || HASHTAGS_DEFAUT.includes(h)));
  for (const t of tous(pubDe(), { hashtags: { liste: [], ville: false, max: { linkedin: 5, facebook: 3, instagram: 15 } } })) assert.equal(/#[\p{L}]/u.test(t.texte), false, `${t.id} : aucun hashtag`);
  // Ville : seulement si l'option est active et la localisation publiée.
  assert.equal(hashtagsPour({ ...reglage, ville: true }, "linkedin", pub)[0], "#FictifSurSarthe");
  assert.equal(hashtagsPour({ ...reglage, ville: true }, "linkedin", { ...pub, localisation: null }).includes("#FictifSurSarthe"), false);
  for (const id of ["story", "whatsapp", "email"]) assert.deepEqual(hashtagsPour(reglage, id, pub), [], `${id} : aucun hashtag`);
});

// ─── 5. Validation ────────────────────────────────────────────────────────────
test("5. validation des hashtags : #, sans espace, lettres / chiffres / accents / _", () => {
  for (const h of ["#immobilier", "#ProferoInvest", "#SabléSurSarthe", "#invest_2026", "#été"]) assert.ok(hashtagValide(h), h);
  for (const h of ["immobilier", "#", "# immo", "#immo bilier", "#immo-bilier", "#immo.fr", "#2026", "#immo!", "##immo", ""]) assert.ok(erreurHashtag(h), `refusé : « ${h} »`);
  const r = validerHashtags({ liste: "#immobilier, #fictif-faux\n#immobilier", ville: true, max: { linkedin: 5, facebook: 3, instagram: 15 } });
  assert.equal(r.ok, false);
  assert.ok(r.erreurs.some((e) => e.includes("#fictif-faux")) && r.erreurs.some((e) => e.includes("double")));
  const ok = validerHashtags({ liste: "#immobilier  #fictifUn\n#fictifDeux", ville: false, max: { linkedin: 4, facebook: 0, instagram: 12 } });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.valeur, { liste: ["#immobilier", "#fictifUn", "#fictifDeux"], ville: false, max: { linkedin: 4, facebook: 0, instagram: 12 } });
  assert.equal(validerHashtags({ liste: Array.from({ length: 31 }, (_, i) => `#fictif${i}a`), max: hashtagsParDefaut().max }).ok, false, "31 hashtags refusés");
  assert.deepEqual(listeHashtagsPropre(["#a", "#A", "faux", "#b c"]), ["#a"]);
  // Lecture : clé absente → défaut ; valeur illisible → défaut ; jamais d'erreur.
  assert.equal(CLE_HASHTAGS, "opportunites_hashtags");
  assert.deepEqual(lireHashtagsPlanningConfig(null, null), { ...hashtagsParDefaut(), disponible: true });
  assert.equal(lireHashtagsPlanningConfig({ message: "x" }, null).disponible, false);
  assert.deepEqual(normaliserHashtags("n'importe quoi"), hashtagsParDefaut());
  assert.deepEqual(normaliserHashtags({ liste: ["#ok", "pas ok"], max: { linkedin: 99, facebook: -1, instagram: 20 } }).max, { linkedin: 5, facebook: 3, instagram: 20 });
});

// ─── 6. Nombre maximal ────────────────────────────────────────────────────────
test("6. nombre maximal par réseau : LinkedIn ≤ 5, Facebook ≤ 3, Instagram ≤ 30 (15 par défaut)", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(HASHTAGS_PAR_RESEAU).map(([k, r]) => [k, [r.max, r.defaut]])), { linkedin: [5, 5], facebook: [3, 3], instagram: [30, 15] });
  const liste = Array.from({ length: 30 }, (_, i) => `#fictif${String.fromCharCode(97 + (i % 26))}${i}`);
  const pub = pubDe();
  const n = (reglage, id) => construireTexteReseau(pub, id, { hashtags: reglage }).hashtags.length;
  const defaut = { liste, ville: true, max: { linkedin: 5, facebook: 3, instagram: 15 } };
  assert.equal(n(defaut, "linkedin"), 5); assert.equal(n(defaut, "facebook"), 3); assert.equal(n(defaut, "instagram"), 15);
  assert.equal(n({ ...defaut, max: { linkedin: 3, facebook: 0, instagram: 30 } }, "instagram"), 30);
  assert.equal(n({ ...defaut, max: { linkedin: 3, facebook: 0, instagram: 30 } }, "facebook"), 0);
  assert.equal(n({ ...defaut, max: { linkedin: 3, facebook: 0, instagram: 30 } }, "linkedin"), 3);
  assert.equal(n({ ...defaut, max: { linkedin: 9, facebook: 9, instagram: 99 } }, "instagram"), 15, "hors bornes : défaut");
  const ig = construireTexteReseau(pub, "instagram", { hashtags: { ...defaut, max: { ...defaut.max, instagram: 30 } } }).texte;
  assert.ok((ig.match(/#[\p{L}\p{N}_]+/gu) || []).length <= 30);
  assert.ok(ig.trimEnd().endsWith(liste[28]), "Instagram : hashtags en fin de texte");
});

// ─── 7. Blocs décochés ────────────────────────────────────────────────────────
test("7. informations décochées absentes de tous les textes (points forts, carte du conseiller)", () => {
  const avec = pubDe(opp({ points_forts: ["fictif-Point-A", "fictif-Point-B", "fictif-Point-C"] }));
  const sans = pubDe(opp({ points_forts: ["fictif-Point-A", "fictif-Point-B", "fictif-Point-C"] }, { informations: { points_forts: false, conseiller: false } }));
  assert.ok(tous(avec).some((t) => t.texte.includes("fictif-Point-A")), "témoin : points forts publiés");
  for (const t of tous(sans)) {
    assert.equal(t.texte.includes("fictif-Point-A"), false, `${t.id} : points forts décochés`);
    assert.equal(/Votre conseiller/.test(t.texte), false, `${t.id} : carte du conseiller décochée`);
  }
  const sansLieu = { ...avec, localisation: null };
  for (const t of tous(sansLieu, { hashtags: { liste: ["#fictifUn"], ville: true, max: { linkedin: 5, facebook: 3, instagram: 15 } } })) {
    assert.equal(/Fictif-sur-Sarthe|FictifSurSarthe/.test(t.texte), false, `${t.id} : localisation non publiée`);
  }
});

// ─── 8. Projection ────────────────────────────────────────────────────────────
test("8. mention « Visuel de projection non contractuel » seulement si la photo principale est un rendu", () => {
  const reelle = pubDe(), rendu = pubDe(opp({}, { projection: true }));
  assert.equal(rendu.photos[0].projection, true, "témoin : rendu en principale");
  for (const t of tous(rendu)) assert.ok(t.texte.includes(MENTION_PROJECTION_TEXTE), `${t.id} : mention`);
  for (const t of tous(reelle)) assert.equal(t.texte.includes("projection"), false, `${t.id} : pas de mention sans rendu`);
  assert.equal(MENTION_PROJECTION_TEXTE, "Visuel de projection non contractuel.");
});

// ─── 9. Données interdites ────────────────────────────────────────────────────
test("9. aucune donnée interdite (adresse, vendeur, agence, lien d'annonce, notes, prix négocié, travaux, liens signés)", () => {
  for (const pub of [pubDe(), pubDe(opp({}, { projection: true }))]) for (const t of tous(pub)) aucunPiege(t.texte, `dans le texte ${t.id}`);
});

// ─── 10. Ville ────────────────────────────────────────────────────────────────
test("10. ville en majuscules correctes (majusculesCommune), hashtag de ville propre", () => {
  for (const t of tous(pubDe())) {
    assert.equal(t.texte.includes("fictif-sur-sarthe"), false, `${t.id} : plus de minuscules`);
    assert.ok(t.texte.includes("Fictif-sur-Sarthe"), `${t.id} : ville mise en forme`);
  }
  assert.equal(hashtagVille("Sablé-sur-sarthe"), "#SabléSurSarthe");
  assert.equal(hashtagVille("saint-barthélemy-d'anjou"), "#SaintBarthélemyDAnjou");
  assert.equal(hashtagVille("LE MANS"), "#LeMans");
  assert.equal(hashtagVille(""), "");
});

// ─── 11. Non-régression ───────────────────────────────────────────────────────
test("11. WhatsApp = texte d'origine (sans rendu) ; format « neutre » d'origine inchangé ; LinkedIn : accroche avant « voir plus »", () => {
  const pub = pubDe();
  assert.equal(construireTexteReseau(pub, "whatsapp", { reference: REFERENCE }).texte, construireTextePublication(pub, { format: "whatsapp", reference: REFERENCE }));
  assert.equal(construireTexteReseau(pub, "whatsapp", { reference: REFERENCE, filigrane: "BROUILLON" }).texte, construireTextePublication(pub, { format: "whatsapp", reference: REFERENCE, filigrane: "BROUILLON" }));
  assert.deepEqual(construireTextes(pub).map((t) => t.id), ["whatsapp", "neutre"], "formats d'origine conservés");
  const rendu = pubDe(opp({}, { projection: true }));
  const wa = construireTexteReseau(rendu, "whatsapp", { reference: REFERENCE }).texte;
  assert.equal(wa.replace(`\n\n_${MENTION_PROJECTION_TEXTE}_`, ""), construireTextePublication(rendu, { format: "whatsapp", reference: REFERENCE }), "WhatsApp + seulement la mention");
  const li = construireTexteReseau(pub, "linkedin", { reference: REFERENCE }).texte;
  const deux = li.split("\n").slice(0, 2).join("\n");
  assert.ok(deux.length <= LINKEDIN_ACCROCHE_MAX && deux.includes("fictif-Immeuble de rapport") && deux.includes("Deux T2 près de la gare"), deux);
  const liLong = construireTexteReseau(pubLongue(), "linkedin").texte.split("\n").slice(0, 2).join("\n");
  assert.ok(liLong.length <= LINKEDIN_ACCROCHE_MAX, `deux premières lignes : ${liLong.length}`);
  for (const t of tous(pub)) assert.equal(/à confirmer/i.test(t.texte), false, `${t.id} : jamais « à confirmer » comme chiffre`);
  // Registre : variante = réseau, type texte inchangé.
  for (const r of RESEAUX_TEXTE) assert.equal(varianteDe("texte", { formatTexte: r.id }), r.id);
});

// ─── 12. Module pur, éditeur, réglages, journal, workflow ────────────────────
test("12. modules purs + façades ; éditeur (réseau, compteur, Copier, registre) ; réglages ; journal ; workflow", () => {
  for (const f of ["textesReseaux", "hashtagsReseaux"]) {
    const src = lire(`src/Invest/opportunites/supports/${f}.mjs`);
    assert.equal(/supabase|Date\.now|new Date|Math\.random|fetch\(|window\.|document\./.test(src.replace(/\/\/.*$/gm, "")), false, `${f} : module pur`);
    assert.equal(lire(`src/Invest/opportunites/supports/${f}.js`).trim(), `export * from "./${f}.mjs";`);
  }
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("construireTextesReseaux(pub, { filigrane, reference: opp.reference, hashtags, lienPage })"), "tâche 7 réseaux : + le lien de la page (par réseau)");
  assert.ok(ed.includes('aria-label="Réseau du texte"') && ed.includes("data-compteur-texte") && ed.includes("onClick={copier}"));
  assert.ok(ed.includes('noter("texte", varianteDe("texte", { formatTexte: texteActif.id })'));
  const rs = lire("src/Invest/opportunites/supports/reglagesSupabase.js");
  assert.ok(rs.includes('eq("key", CLE_HASHTAGS)') && rs.includes("validerHashtags(saisie)"));
  const rm = lire("src/Invest/opportunites/supports/ReglagesModeles.jsx");
  assert.ok(rm.includes("<ReglagesHashtags T={T} />") && rm.includes("enregistrerHashtags(supabase"));
  const op = lire("src/Invest/opportunites/Opportunites.jsx");
  assert.ok(op.includes("{reglagesOuverts && estAdmin(profil?.role) && <ReglagesModeles"), "écran réservé à l'administrateur, inchangé");
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iCar = j.indexOf("nouveau support « Carrousel »"), iT = j.indexOf("un texte de publication par réseau");
  assert.ok(iC > 0 && iCar > iC && iT > iCar, "entrée après l'entrée du carrousel, elle-même après « contraintes »");
  assert.equal(j.slice(iCar, iT).split("\n  {\n").length, 2, "juste après l'entrée du carrousel");
  const debut = j.lastIndexOf("\n  {\n", iT);
  assert.ok(j.slice(debut, iT).includes('date: "2026-12-10"') && j.slice(debut, iT).includes('type: "nouveaute"'));
  const wf = lire(".github/workflows/verify-invest-opportunites-textes-reseaux.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-textes-reseaux.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
