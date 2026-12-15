#!/usr/bin/env node
// Vérifie la tâche 3h du projet « Opportunités réseaux sociaux » (décision de
// Matthieu du 10/12/2026) : la carte du CONSEILLER du bien sur les supports.
//   1. rapprochement du conseiller (texte libre du bien) avec un collaborateur ;
//   2. repli sur les coordonnées générales, champ par champ ;
//   3. gel de la carte à la validation, versions déjà validées inchangées ;
//   4. liste blanche de la page publique (photo, lien de rendez-vous, WhatsApp
//      validés ; aucun autre champ du collaborateur) ; aperçu de lien inchangé ;
//   5. rendus (fiche, image, mémorandum, texte, page publique) ;
//   6. éditeur et validation : une lecture impossible n'est jamais « pas de conseiller » ;
//   7. migration : une policy de LECTURE pour la direction, rien d'autre ;
//   8. carte Google de la ville : attribution non recouverte par le logo ;
//   9. branchements (journal, workflow, PDF) ;
//  10. tâche 3i : téléphone de contact affiché lisible (06 37 35 02 62).
// Données : exemple issu des tests, données fictives (aucune donnée réelle,
// aucun accès à la base). Noms de collaborateurs inventés.
//   node scripts/verif-invest-opportunites-carte-conseiller.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { evaluerChecklist } from "../src/Invest/opportunites/checklist.mjs";
import { ajouterJours } from "../src/Invest/opportunites/transitions.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { reponsePublique, balisesOpenGraph } from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";
import { construireDonneesPubliques, construireDonneesMemorandum } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { construireHtmlFicheCommerciale, construireFiche } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlImageDiffusion, construireImage, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { construireTextes } from "../src/Invest/opportunites/supports/textePublication.mjs";
import { urlCarteVille, htmlCarteVille, LARGEUR_MIN_CARTE, TAILLE_CARTE_FICHE, TAILLE_CARTE_MEMO } from "../src/Invest/opportunites/supports/carteVille.mjs";
import { REGLES_SUPPORTS } from "../src/Invest/opportunites/supports/presentation.mjs";
import {
  normaliserNom, rapprocherConseiller, classerTexteConseiller, contactAFiger, coordonneesPropres, coordonneesGenerales, carteVide,
  photoValide, lienRdvValide, whatsappValide, lienWhatsappPublic, peutLireCarteConseiller, refusValidationContact, messageContact,
  telephoneLisible, whatsappLisible, lienTelephone, MESSAGE_NOTE_VALIDATION, ROLES_LECTURE_CARTES, PHOTO_MAX_CARACTERES,
} from "../src/Invest/opportunites/supports/carteConseiller.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*--.*$/gm, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives ────────────────────────────────────────────────────────
const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
const RDV = "https://calendar.app.google/AbCdEf123456";
const UTILISATEURS = [
  { id: "u-a", nom: "Alice Exemple", email: "alice@exemple.test", actif: true, role: "admin", branches: ["invest"] },
  { id: "u-b", nom: "Bruno Fictif", email: "bruno@exemple.test", actif: true, role: "commercial" },
  { id: "u-c", nom: "Céline Témoin", email: "celine@exemple.test", actif: true, role: "commercial" },
  { id: "u-d1", nom: "Denis Double", email: "d1@exemple.test", actif: true, role: "commercial" },
  { id: "u-d2", nom: "Denis  DOUBLE", email: "d2@exemple.test", actif: true, role: "commercial" },
  { id: "u-e", nom: "Émile Parti", email: "emile@exemple.test", actif: false, role: "commercial" },
  { id: "u-m1", nom: "Matthieu Premier", email: "m1@exemple.test", actif: true, role: "admin" },
];
const GENERAL = { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: "contact@exemple.test" };
const CARTE_PLEINE = { photo: PHOTO, telephone_pro: "06 12 34 56 78", whatsapp: "33612345678", lien_rdv: RDV };
const lecture = (statut, utilisateur, carte) => ({ ok: true, statut, texte: utilisateur?.nom || "", utilisateur, carte });
const ALICE = { id: "u-a", nom: "Alice Exemple", email: "alice@exemple.test" };
const CONTACT_ALICE = contactAFiger({ lecture: lecture("trouve", ALICE, CARTE_PLEINE), general: GENERAL });

// Opportunité complète (mêmes données fictives que verif-invest-opportunites-page-publique.mjs).
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
const P2 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`;
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
    taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
};
const bien = {
  id: "bien-1", adresse: "7 impasse des Lilas", ville: "Exempleville", code_postal: "99999", reference_interne: "PFI-0999", conseiller_profero: "Alice Exemple",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const simulation = simulationsDuBien(bien)[0];
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const donnees = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
const JOUR = "2026-12-01", INSTANT = "2026-12-01T10:00:00.000Z";
const REGLAGES = { variante_fiche: "A", mentions_defaut: ["Document non contractuel."], coordonnees: GENERAL, duree_validite_jours: 30 };
const opp = (patch = {}) => ({
  id: OPP_ID, reference: "OPP-2026-0001", statut: "en_attente_validation", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués.", points_forts: ["Proche de la gare", "Locataires en place", "Bon état général"],
  risques: ["Vacance possible"], secteur_public: "Exempleville", consultant_id: "u-prep", a_actualiser: false, ecarts: [],
  selection: { photos: [
    { chemin: P1, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: null },
    { chemin: P2, ordre: 2, principale: false, droits_verifies: true, origine: "propre", source: null },
  ] }, ...patch,
});
const casesOk = [{ cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -1) }, { cle: "photos_sans_adresse", coche: true, photos: [P1, P2].sort().join("|") }];
const brouillon = { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: casesOk };
const checklist = evaluerChecklist({ donnees, opportunite: opp(), bien, manuel: casesOk, aujourdhui: JOUR });
const valider = (contact, reglages = REGLAGES) => preparerValidation({ opportunite: opp(), version: brouillon, bien, simulation, utilisateur: { id: "u-admin", role: "admin" }, checklist, maintenant: INSTANT, reglages, contact });
const URLS = { [P1]: "https://signe.example/p1?token=1", [P2]: "https://signe.example/p2?token=2" };
const pubBrouillon = (contact = null, reglages = REGLAGES) => construireDonneesPubliques({ opportunite: opp(), version: brouillon, bien, reglages, urlsPhotos: URLS, contact });

// ─── 1. Rapprochement ────────────────────────────────────────────────────────
test("1. rapprochement exact : un seul collaborateur actif au nom complet identique ; seuls id, nom, e-mail sont repris", () => {
  const r = rapprocherConseiller("Alice Exemple", UTILISATEURS);
  assert.equal(r.statut, "trouve");
  assert.deepEqual(r.utilisateur, ALICE, "ni rôle, ni branches, ni droits");
});
test("1b. casse, accents, espaces, tirets : « céline  TEMOIN », « Celine-Témoin » reconnus", () => {
  assert.equal(normaliserNom("  Céline   TÉMOIN "), "celine temoin");
  for (const t of ["céline  TEMOIN", "Celine-Témoin", "CELINE TEMOIN"]) assert.equal(rapprocherConseiller(t, UTILISATEURS).utilisateur?.id, "u-c", t);
});
test("1c. prénom seul (« Matthieu », « TOM ») : jamais deviné, même s'il n'y a qu'un Matthieu", () => {
  for (const t of ["Matthieu", "TOM", "  matthieu "]) {
    const r = rapprocherConseiller(t, UTILISATEURS);
    assert.equal(r.statut, "incomplet", t);
    assert.equal(r.utilisateur, undefined, t);
  }
  assert.equal(classerTexteConseiller("Matthieu"), "incomplet");
});
test("1d. homonymes actifs → aucun (ambigu) ; collaborateur désactivé → aucun ; inconnu → aucun ; vide → aucun", () => {
  assert.equal(rapprocherConseiller("Denis Double", UTILISATEURS).statut, "ambigu");
  assert.equal(rapprocherConseiller("Émile Parti", UTILISATEURS).statut, "inactif");
  assert.equal(rapprocherConseiller("Zoé Personne", UTILISATEURS).statut, "inconnu");
  for (const v of [null, undefined, "", "   ", 42]) assert.equal(rapprocherConseiller(v, UTILISATEURS).statut, "vide", String(v));
  for (const s of ["ambigu", "inactif", "inconnu"]) assert.ok(!("utilisateur" in rapprocherConseiller(s === "ambigu" ? "Denis Double" : s === "inactif" ? "Émile Parti" : "Zoé Personne", UTILISATEURS)));
  assert.equal(rapprocherConseiller("Alice Exemple", [{ ...UTILISATEURS[0], actif: null }]).statut, "inactif", "actif inconnu ≠ actif");
});

// ─── 2. Repli ────────────────────────────────────────────────────────────────
test("2. carte remplie : nom, e-mail de la fiche, téléphone pro, WhatsApp, lien de rendez-vous, photo ; source « conseiller »", () => {
  assert.deepEqual(CONTACT_ALICE, { nom: "Alice Exemple", telephone: "06 12 34 56 78", email: "alice@exemple.test", whatsapp: "33612345678", lien_rdv: RDV, photo: PHOTO, source: "conseiller" });
});
test("2b. carte vide (comme celle de Benjamin aujourd'hui) ou absente, ou conseiller non reconnu → coordonnées générales en entier", () => {
  const attendu = { ...GENERAL, whatsapp: "", lien_rdv: "", photo: "", source: "general" };
  for (const carte of [null, {}, { photo: null, telephone_pro: null, whatsapp: null, lien_rdv: null }, { photo: "data:image/gif;base64,AAAA", lien_rdv: "https://exemple.test/rdv", whatsapp: "06", telephone_pro: "abc" }]) {
    assert.deepEqual(contactAFiger({ lecture: lecture("trouve", ALICE, carte), general: GENERAL }), attendu, JSON.stringify(carte));
    assert.equal(carteVide(carte), true);
  }
  for (const statut of ["vide", "incomplet", "inconnu", "inactif", "ambigu"]) assert.deepEqual(contactAFiger({ lecture: { ok: true, statut }, general: GENERAL }), attendu, statut);
  assert.deepEqual(contactAFiger({ lecture: null, general: GENERAL }), attendu);
  assert.deepEqual(coordonneesGenerales(null), { nom: "", telephone: "", email: "", whatsapp: "", lien_rdv: "", photo: "", source: "general" }, "réglages vides : rien d'inventé");
});
test("2c. repli champ par champ : sans téléphone pro → téléphone général ; sans e-mail sur la fiche → e-mail général ; champ invalide écarté", () => {
  const c = contactAFiger({ lecture: lecture("trouve", { ...ALICE, email: "" }, { whatsapp: "33612345678", lien_rdv: "https://evil.example/x", photo: "javascript:alert(1)" }), general: GENERAL });
  assert.deepEqual(c, { nom: "Alice Exemple", telephone: GENERAL.telephone, email: GENERAL.email, whatsapp: "33612345678", lien_rdv: "", photo: "", source: "conseiller" });
});

// ─── 3. Gel à la validation ──────────────────────────────────────────────────
test("3. validation : la carte est figée dans donnees_publiques.coordonnees { nom, telephone, email, whatsapp, lien_rdv, photo, source }", () => {
  const prep = valider(CONTACT_ALICE);
  assert.equal(prep.ok, true, JSON.stringify(prep.raisons));
  assert.deepEqual(prep.version.donnees_publiques.coordonnees, CONTACT_ALICE);
  assert.equal(prep.version.donnees.presentation.regles_supports, REGLES_SUPPORTS, "règles des supports inchangées (pas de nouveau numéro nécessaire)");
  assert.equal(REGLES_SUPPORTS, 2);
});
test("3b. validation sans carte (contact absent ou général) : coordonnées générales figées, source « general »", () => {
  for (const contact of [null, coordonneesGenerales(GENERAL)]) assert.deepEqual(valider(contact).version.donnees_publiques.coordonnees, { ...GENERAL, whatsapp: "", lien_rdv: "", photo: "", source: "general" });
});
test("3c. version validée : la carte figée fait foi ; ni un nouveau contact en direct, ni de nouveaux réglages ne la changent", () => {
  const prep = valider(CONTACT_ALICE);
  const v = { ...brouillon, ...prep.version };
  const autreContact = { ...CONTACT_ALICE, nom: "Autre Nom", telephone: "09 99 99 99 99" };
  const pub = construireDonneesPubliques({ opportunite: opp(), version: v, bien, reglages: { ...REGLAGES, coordonnees: { nom: "X", telephone: "", email: "x@exemple.test" } }, urlsPhotos: URLS, contact: autreContact });
  assert.deepEqual(pub.coordonnees, CONTACT_ALICE);
});
test("3d. version validée AVANT la tâche 3h (coordonnées figées sans source) : mêmes coordonnées, et rendu de chaque support identique au rendu sans carte", () => {
  const prep = valider(null);
  const ancienne = { ...brouillon, ...prep.version, donnees_publiques: { ...prep.version.donnees_publiques, coordonnees: { ...GENERAL } } };
  const pub = construireDonneesPubliques({ opportunite: opp(), version: ancienne, bien, reglages: REGLAGES, urlsPhotos: URLS });
  assert.equal(pub.coordonnees.source, "general");
  // Le rendu ne dépend que de nom / téléphone / e-mail quand la source n'est pas « conseiller » : l'ancien objet à 3 clés donne exactement le même HTML.
  const ancienObjet = { ...pub, coordonnees: { ...GENERAL } };
  assert.equal(construireHtmlFicheCommerciale(pub), construireHtmlFicheCommerciale(ancienObjet));
  assert.equal(construireHtmlFicheCommerciale({ ...pub, variante: "C" }), construireHtmlFicheCommerciale({ ...ancienObjet, variante: "C" }));
  for (const f of FORMATS_IMAGE) assert.equal(construireHtmlImageDiffusion(pub, { format: f.id }), construireHtmlImageDiffusion(ancienObjet, { format: f.id }), f.id);
  assert.deepEqual(construireTextes(pub), construireTextes(ancienObjet));
  const memo = construireDonneesMemorandum({ opportunite: opp(), version: ancienne, bien, reglages: REGLAGES, urlsPhotos: URLS });
  assert.equal(construireHtmlMemorandum(memo), construireHtmlMemorandum({ ...memo, coordonnees: { ...GENERAL } }));
  for (const html of [construireHtmlFicheCommerciale(pub), construireHtmlMemorandum(memo)]) assert.equal(html.includes("data-contact"), false);
});
test("3e. brouillon : contact transmis par l'éditeur (lecture admin) ; sans lui, coordonnées générales des réglages", () => {
  assert.deepEqual(pubBrouillon(CONTACT_ALICE).coordonnees, CONTACT_ALICE);
  assert.equal(pubBrouillon(null).coordonnees.source, "general");
  assert.deepEqual(pubBrouillon(coordonneesGenerales(GENERAL)).coordonnees, coordonneesGenerales(GENERAL));
});

// ─── 4. Liste blanche publique ───────────────────────────────────────────────
test("4. réponse publique : exactement 7 champs de contact, jamais un champ du collaborateur (id, rôle, droits, branches)", () => {
  const col = valider(CONTACT_ALICE).version.donnees_publiques;
  const pollue = { ...col, coordonnees: { ...col.coordonnees, id: "u-a", utilisateur_id: "u-a", role: "admin", branches: ["invest"], droits: "tout", actif: true, interne: "SECRET-FUTUR" } };
  const rep = reponsePublique(pollue, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual(Object.keys(rep.coordonnees).sort(), ["email", "lien_rdv", "nom", "photo", "source", "telephone", "whatsapp"]);
  assert.deepEqual(rep.coordonnees, CONTACT_ALICE);
  const json = JSON.stringify(rep);
  for (const p of ["u-a", "SECRET-FUTUR", '"role"', "branches", "droits"]) assert.equal(json.includes(p), false, p);
});
test("4b. photo : seulement data:image/(jpeg|png|webp) en base64, 300 000 caractères au plus", () => {
  assert.equal(photoValide(PHOTO), PHOTO);
  assert.equal(photoValide("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");
  for (const p of ["data:image/gif;base64,R0lGOD==", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/svg+xml,<svg onload=alert(1)>", "https://exemple.test/photo.jpg",
    "javascript:alert(1)", "data:image/jpeg;base64,abc def", "data:text/html;base64,PGI+", `data:image/jpeg;base64,${"A".repeat(PHOTO_MAX_CARACTERES)}`, 12, null]) {
    assert.equal(photoValide(p), "", String(p).slice(0, 40));
  }
});
test("4c. lien de rendez-vous : seulement https://calendar.app.google/… ou https://calendar.google.com/…", () => {
  for (const l of [RDV, "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1"]) assert.equal(lienRdvValide(l), l);
  for (const l of ["http://calendar.app.google/x", "https://calendar.google.com.evil.example/x", "https://evil.example/calendar.app.google/x", "https://calendar.app.google@evil.example/x",
    "javascript:alert(1)", "webcal://calendar.google.com/x", "https://calendar.google.com", `https://calendar.app.google/${"a".repeat(600)}`, "https://calendar.app.google/a b", 'https://calendar.app.google/a"onmouseover="x']) {
    assert.equal(lienRdvValide(l), "", l.slice(0, 60));
  }
});
test("4d. WhatsApp : chiffres internationaux seulement → https://wa.me/<chiffres>", () => {
  assert.equal(whatsappValide("33612345678"), "33612345678");
  assert.equal(whatsappValide("+33 6 12 34 56 78"), "33612345678", "espaces et + retirés");
  assert.equal(lienWhatsappPublic("33612345678"), "https://wa.me/33612345678");
  for (const w of ["0612345678", "abc", "336", "33612345678901234", "33-6x", "", null, "https://wa.me/33612345678"]) assert.equal(whatsappValide(w), "", String(w));
});
test("4e. champs invalides dans la colonne figée : rejetés à la lecture ; source « general » : aucun champ de carte publié", () => {
  const col = valider(CONTACT_ALICE).version.donnees_publiques;
  const pieges = { ...col, coordonnees: { ...CONTACT_ALICE, photo: "data:image/svg+xml;base64,PHN2Zz4=", lien_rdv: "https://evil.example/rdv", whatsapp: "06 12" } };
  const rep = reponsePublique(pieges, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual([rep.coordonnees.photo, rep.coordonnees.lien_rdv, rep.coordonnees.whatsapp], ["", "", ""]);
  const general = reponsePublique({ ...col, coordonnees: { ...CONTACT_ALICE, source: "general" } }, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.deepEqual([general.coordonnees.photo, general.coordonnees.lien_rdv, general.coordonnees.whatsapp, general.coordonnees.source], ["", "", "", "general"]);
  const inconnue = reponsePublique({ ...col, coordonnees: { ...CONTACT_ALICE, source: "admin" } }, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  assert.equal(inconnue.coordonnees.source, "general");
  assert.deepEqual(coordonneesPropres(undefined), coordonneesGenerales({}));
});
test("4f. aperçu de lien (Open Graph) inchangé : ni photo, ni nom, ni téléphone du conseiller", () => {
  const col = valider(CONTACT_ALICE).version.donnees_publiques;
  const avec = reponsePublique(col, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  const sans = reponsePublique(valider(null).version.donnees_publiques, { urlsParChemin: URLS, opportuniteId: OPP_ID });
  const o = { urlPage: "https://app.example/o/abc", urlApercu: "https://app.example/api/opportunite-publique?jeton=x&image=apercu" };
  assert.equal(balisesOpenGraph(avec, o), balisesOpenGraph(sans, o));
  for (const p of ["data:image", "Alice", "06 12", "wa.me", "calendar"]) assert.equal(balisesOpenGraph(avec, o).includes(p), false, p);
});

// ─── 5. Rendus ───────────────────────────────────────────────────────────────
const pubAlice = pubBrouillon(CONTACT_ALICE);
test("5. fiche A et C : bloc « Votre conseiller » (photo ronde, nom, téléphone, e-mail, WhatsApp, rendez-vous) en liens cliquables ; mention prévisionnelle toujours là", () => {
  for (const variante of ["A", "C"]) {
    const html = construireHtmlFicheCommerciale({ ...pubAlice, variante });
    const bloc = html.slice(html.indexOf('data-contact="conseiller"'));
    assert.ok(html.includes('data-contact="conseiller"'), variante);
    assert.ok(bloc.includes(`<img class="cc-ph" src="${PHOTO}"`), `${variante} : photo`);
    assert.ok(bloc.includes("Alice Exemple") && bloc.includes("Votre conseiller Profero Invest"), `${variante} : nom et rôle`);
    assert.ok(bloc.includes('href="tel:+33612345678"') && bloc.includes('href="mailto:alice@exemple.test"'), `${variante} : téléphone et e-mail`);
    assert.ok(bloc.includes('href="https://wa.me/33612345678"') && bloc.includes(`href="${RDV}"`) && bloc.includes("Prendre rendez-vous"), `${variante} : WhatsApp et rendez-vous`);
    assert.ok(html.includes(MENTION_PREVISIONNELLE), `${variante} : mention`);
    assert.ok(/\.cc-ph\{[^}]*border-radius:50%/.test(html), `${variante} : photo ronde`);
  }
});
test("5b. sans photo : initiales (jamais d'image cassée) ; sans lien de rendez-vous ni WhatsApp : aucun bouton mort", () => {
  const pub = { ...pubAlice, coordonnees: { ...CONTACT_ALICE, photo: "", whatsapp: "", lien_rdv: "" } };
  const html = construireHtmlFicheCommerciale(pub);
  assert.ok(html.includes('<span class="cc-ph cc-in">AE</span>'));
  assert.equal(/wa\.me|calendar\.app|class="cc-bts"/.test(html), false);
});
test("5c. pagination A4 (3f) : le contact reste dans la rangée « cta », un bloc mesuré jamais coupé", () => {
  const { corps } = construireFiche(pubAlice, { mesure: true });
  const cta = corps.slice(corps.indexOf('data-rang="cta"'));
  assert.ok(cta.indexOf('data-contact="conseiller"') > 0 && cta.indexOf('data-contact="conseiller"') < cta.indexOf('class="bas"'));
  const sans = construireFiche(pubBrouillon(null), { mesure: true });
  const cles = (c) => [...c.matchAll(/data-rang="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(cles(corps), cles(sans.corps), "mêmes rangées qu'avant");
});
test("5d. image de diffusion sobre : nom + téléphone (ni e-mail, ni lien) ; photo sur portrait et story seulement", () => {
  for (const f of FORMATS_IMAGE) {
    const r = construireImage(pubAlice, { format: f.id });
    assert.ok(r.corps.includes("<b>Alice Exemple</b> · 06 12 34 56 78"), f.id);
    assert.equal(/alice@exemple|wa\.me|calendar\.app|href=/.test(r.corps), false, `${f.id} : sobre`);
    assert.equal(r.corps.includes('class="cph"'), ["portrait", "story"].includes(f.id), `${f.id} : photo`);
    assert.ok(r.corps.includes(MENTION_PREVISIONNELLE), `${f.id} : mention prévisionnelle`);
  }
});
test("5e. mémorandum et texte de publication : carte du conseiller avec WhatsApp et prise de rendez-vous", () => {
  const memo = construireDonneesMemorandum({ opportunite: opp(), version: brouillon, bien, reglages: REGLAGES, urlsPhotos: URLS, contact: CONTACT_ALICE });
  const html = construireHtmlMemorandum(memo);
  assert.ok(html.includes('data-contact="conseiller"') && html.includes(`href="${RDV}"`) && html.includes("contactez votre conseiller"));
  for (const t of construireTextes(pubAlice)) {
    assert.ok(t.texte.includes("Votre conseiller : Alice Exemple · 06 12 34 56 78 · alice@exemple.test."), t.id);
    assert.ok(t.texte.includes("WhatsApp : https://wa.me/33612345678") && t.texte.includes(`Prendre rendez-vous : ${RDV}`), t.id);
    assert.equal(t.texte.includes("data:image"), false, `${t.id} : jamais la photo dans le texte`);
  }
});
test("5f. page publique : bloc « Votre conseiller », boutons Appeler / WhatsApp / Prendre rendez-vous (liens revérifiés), rendez-vous de la barre vers la page Google", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('data-contact="conseiller"') && page.includes("Votre conseiller") && page.includes("{ROLE_PUBLIC}"));
  assert.ok(page.includes("lienWhatsappPublic(cc.whatsapp)") && page.includes("lienRdvValide(cc.lien_rdv)") && page.includes("photoValide(cc.photo)") && page.includes("lienTelephone(cc.telephone)"));
  assert.ok(page.includes('cc.source === "conseiller"'), "seulement pour une carte figée");
  assert.ok(/rdvConseiller\s*\?\s*<a className="pp-btn pp-btn-out" href=\{rdvConseiller\} target="_blank" rel="noopener noreferrer">Prendre rendez-vous<\/a>/.test(page));
  assert.ok(page.includes('setFormulaire("rendez_vous")'), "sans lien de réservation : formulaire comme avant");
  assert.ok(page.includes("initiales(cc.nom)"), "sans photo : initiales");
});

// ─── 6. Éditeur et validation : jamais « pas de conseiller » en silence ──────
test("6. droits : la carte se lit en direct par l'administrateur ; la direction lit la carte mais pas encore les fiches collaborateurs ; le commercial ne lit rien", () => {
  assert.deepEqual([...ROLES_LECTURE_CARTES], ["admin", "direction"]);
  assert.equal(peutLireCarteConseiller("admin"), true);
  for (const r of ["direction", "commercial", "super_admin", "conseiller", "", null]) assert.equal(peutLireCarteConseiller(r), false, String(r));
});
test("6b. messages de l'éditeur : note « ajoutée à la validation » pour un autre rôle ; erreur affichée comme erreur ; chaque repli dit pourquoi", () => {
  assert.deepEqual(messageContact({ ok: false, code: "droits", erreur: "x" }), { ton: "note", texte: MESSAGE_NOTE_VALIDATION });
  assert.ok(MESSAGE_NOTE_VALIDATION.includes("carte du conseiller ajoutée à la validation".replace(/^c/, "C")));
  const err = messageContact({ ok: false, code: "erreur", erreur: "réseau coupé" });
  assert.equal(err.ton, "erreur");
  assert.ok(err.texte.includes("Impossible de lire la carte du conseiller") && err.texte.includes("réseau coupé") && !/aucun conseiller/i.test(err.texte));
  assert.equal(messageContact(null).ton, "info");
  assert.match(messageContact({ ok: true, statut: "incomplet", texte: "Matthieu" }).texte, /« Matthieu ».*non reconnu/);
  assert.match(messageContact({ ok: true, statut: "ambigu", texte: "Denis Double" }).texte, /plusieurs collaborateurs/);
  assert.match(messageContact({ ok: true, statut: "inactif", texte: "Émile Parti" }).texte, /désactivé/);
  assert.match(messageContact({ ok: true, statut: "vide", texte: "" }).texte, /Aucun conseiller renseigné/);
  assert.match(messageContact(lecture("trouve", ALICE, {}), coordonneesGenerales(GENERAL)).texte, /Carte de Alice Exemple vide/);
  assert.equal(messageContact(lecture("trouve", ALICE, CARTE_PLEINE), CONTACT_ALICE).ton, "ok");
});
test("6c. validation par un rôle qui ne peut pas lire la carte d'un conseiller nommé : refusée avec un message clair (jamais des coordonnées générales figées en silence)", () => {
  assert.match(refusValidationContact({ role: "direction", texteConseiller: "Benjamin Exemple" }), /validation doit être faite par un administrateur/);
  assert.equal(refusValidationContact({ role: "admin", texteConseiller: "Benjamin Exemple" }), null);
  for (const t of ["", null, "Matthieu", "TOM"]) assert.equal(refusValidationContact({ role: "direction", texteConseiller: t }), null, `${t} : rien à lire, validation possible`);
});
test("6d. branchements : la validation lit la carte AVANT de figer ; l'éditeur ne relit rien pour une version validée ; colonnes nommées", () => {
  const det = lire("src/Invest/opportunites/detailOpportunite.js");
  const f = det.slice(det.indexOf("export async function validerVersion"));
  const i = (s) => f.indexOf(s);
  assert.ok(i("refusValidationContact(") > 0 && i("lireConseillerDuBien(") > i("refusValidationContact(") && i("preparerValidation(") > i("lireConseillerDuBien("));
  assert.ok(f.includes("if (!lecture.ok) return { ok: false"), "lecture en échec : refus");
  assert.ok(f.includes("contact }") || f.includes("contact,"), "contact transmis à preparerValidation");
  const sup = lire("src/Invest/opportunites/supports/carteConseillerSupabase.js");
  assert.ok(sup.includes('.select("id,nom,email,actif")') && sup.includes('.select("photo,telephone_pro,whatsapp,lien_rdv")'));
  assert.equal(/select\(\s*["'`]\*/.test(sup) || /role|branches/.test(sansCommentaires(sup).replace(/role\b(?=[ ,})])/g, "").replace(/peutLireCarteConseiller\(role\)|\{ bien, role \}/g, "")), false, "jamais select *, ni rôle ni branches lus");
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes("if (versionFigee) return undefined;") && ed.includes("lireConseillerDuBien(supabase, { bien, role: profil?.role })"));
  assert.ok(ed.includes("versionFigee || !lectureContact?.ok ? null : contactAFiger("), "lecture refusée ou en échec : pas de carte, coordonnées générales");
  assert.ok(ed.includes("data-contact-etat") && ed.includes("noteContact.texte"), "message toujours affiché");
  const pur = lire("src/Invest/opportunites/supports/carteConseiller.mjs");
  assert.equal(/supabase\s*\.|Date\.now|new Date|Math\.random|import\.meta|process\.env/.test(sansCommentaires(pur)), false, "module pur");
  assert.equal(lire("src/Invest/opportunites/supports/carteConseiller.js").trim(), 'export * from "./carteConseiller.mjs";');
});

// ─── 7. Migration ────────────────────────────────────────────────────────────
const MIG = "supabase/migrations/20261210120000_invest_conseiller_cartes_lecture_direction.sql";
test("7. migration additive : une seule policy PERMISSIVE de LECTURE (select) pour la direction, sur invest_conseiller_cartes, rien d'autre", () => {
  const sql = sansCommentaires(lire(MIG)).toLowerCase();
  const instructions = sql.split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.equal(instructions.length, 2, "une policy et son commentaire");
  assert.equal(instructions[0], "create policy invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes as permissive for select to authenticated using ((select lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'))) = 'direction')");
  assert.ok(instructions[1].startsWith("comment on policy invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes is"));
  for (const interdit of [/\binsert\b/, /\bupdate\b/, /\bdelete\b/, /\bdrop\b/, /\balter\b/, /\bgrant\b/, /\brevoke\b/, /security definer/, /create (or replace )?function/, /\bfor all\b/, /with check/, /restrictive/, /profero_collaborateurs_seulement/, /\banon\b/, /commercial/]) {
    assert.equal(interdit.test(sql), false, `interdit : ${interdit}`);
  }
  const fichiers = readdirSync(new URL("../supabase/migrations", import.meta.url)).filter((x) => x.endsWith(".sql")).sort();
  // Tâche 3i : « dernière migration du dossier » cassait dès qu'une autre tâche ajoutait la sienne
  // (portail client, même horodatage). Règle réelle : présente, et après la création de la table.
  const nom = MIG.split("/").pop();
  assert.ok(fichiers.includes(nom), "migration présente");
  assert.ok(fichiers.indexOf(nom) > fichiers.indexOf("20261209210000_portail_client_invest_conseiller.sql"), "horodatée après la création de la table invest_conseiller_cartes");
});
test("7b. RESTRICTIVE profero_collaborateurs_seulement et policy admin intactes (non touchées par la migration) ; retour arrière : supprime seulement la nouvelle policy", () => {
  const origine = sansCommentaires(lire("supabase/migrations/20261209210000_portail_client_invest_conseiller.sql"));
  assert.ok(/create policy profero_collaborateurs_seulement on public\.invest_conseiller_cartes\s+as restrictive for all to authenticated/.test(origine));
  assert.ok(/create policy invest_conseiller_cartes_admin on public\.invest_conseiller_cartes\s+for all to authenticated\s+using \(\(select public\.is_admin\(\)\)\)/.test(origine));
  const retour = sansCommentaires(lire("sql/202612_invest_conseiller_cartes_lecture_direction_rollback.sql")).replace(/\s+/g, " ").trim();
  assert.equal(retour, "drop policy if exists invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes;");
  assert.ok(lire(MIG).includes("sql/202612_invest_conseiller_cartes_lecture_direction_rollback.sql"));
});

// ─── 8. Carte Google de la ville ─────────────────────────────────────────────
test("8. carte de la ville : au moins 400 px demandés à Google (le logo ne recouvre plus « Map data »), image jamais rognée ni réduite à 82 %", () => {
  const CLE = "CLE_FICTIVE_DE_TEST_abcdefghij0123";
  assert.equal(LARGEUR_MIN_CARTE, 400);
  const largeur = (u) => Number(new URL(u).searchParams.get("size").split("x")[0]);
  assert.equal(largeur(urlCarteVille("Angers", { cle: CLE, largeur: 320, hauteur: 260 })), 400, "petite largeur relevée");
  assert.equal(largeur(urlCarteVille("Angers", { cle: CLE, ...TAILLE_CARTE_FICHE })), 400);
  assert.equal(largeur(urlCarteVille("Angers", { cle: CLE, ...TAILLE_CARTE_MEMO })), 420);
  assert.equal(largeur(urlCarteVille("Angers", { cle: CLE, largeur: 600, hauteur: 420 })), 600, "page publique inchangée");
  assert.ok(htmlCarteVille("Angers", { cle: CLE, largeur: 320 }).includes('width="400"'));
  const fiche = construireHtmlFicheCommerciale(pubBrouillon(null), { cleCarte: CLE });
  assert.ok(/size=400x300/.test(fiche), "fiche A : 400 × 300");
  assert.equal(fiche.includes("width:82%"), false, "plus de réduction de la carte en mise en page resserrée");
  assert.ok(/\.carte img\{[^}]*width:100%;height:auto;object-fit:contain/.test(fiche), "image entière, attribution visible");
});

// ─── 9. Branchements ─────────────────────────────────────────────────────────
test("9. PDF : liens cliquables (enableLinks) ; journal des mises à jour (2026-12-10, après l'entrée « contraintes ») ; workflow", async () => {
  assert.ok(/enableLinks:\s*true/.test(lire("src/Invest/opportunites/supports/pdfSupport.js")));
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const i = JOURNAL_MAJ.findIndex((e) => /carte du conseiller/i.test(e.titre));
  assert.ok(i >= 0, "entrée présente");
  assert.equal(JOURNAL_MAJ[i].date, "2026-12-10");
  const ic = JOURNAL_MAJ.findIndex((e) => /contraintes/i.test(e.titre) && e.pages?.some((x) => x.id === "plan_v2"));
  // Avant elle, uniquement des entrées du même jour ou plus récentes (Profero Plan devenu un espace, 10/12/2026).
  assert.ok(ic >= 0 && ic < i && JOURNAL_MAJ.slice(0, ic).every((e) => e.date >= JOURNAL_MAJ[ic].date), "règle de verif-division-contraintes respectée");
  assert.ok(lire(".github/workflows/verifications.yml").includes("node scripts/verif-invest-opportunites-carte-conseiller.mjs"));
});

// ─── 10. Tâche 3i : téléphone lisible ────────────────────────────────────────
test("10. téléphone lisible : 06…, +33…, 0033…, déjà formaté, vide ; numéro étranger ou saisie inhabituelle laissés tels quels", () => {
  const cas10 = [
    ["0612345678", "06 12 34 56 78"], ["06.12.34.56.78", "06 12 34 56 78"], ["06-12-34-56-78", "06 12 34 56 78"], ["  06 12 34 56 78 ", "06 12 34 56 78"],
    ["0123456789", "01 23 45 67 89"], ["+33612345678", "+33 6 12 34 56 78"], ["+33 6 12 34 56 78", "+33 6 12 34 56 78"], ["0033612345678", "+33 6 12 34 56 78"],
    ["", ""], ["   ", ""], [null, ""], [undefined, ""], [{}, ""],
    ["+44 20 7946 0958", "+44 20 7946 0958"], ["+4420794609", "+4420794609"], ["+1  415 555 0100", "+1 415 555 0100"],
    ["061234567", "061234567"], ["06123456789", "06123456789"], ["abc", "abc"], ["0012345678", "0012345678"],
  ];
  for (const [entree, attendu] of cas10) assert.equal(telephoneLisible(entree), attendu, JSON.stringify(entree));
  for (const [entree] of cas10) assert.equal(telephoneLisible(telephoneLisible(entree)), telephoneLisible(entree), `stable : ${JSON.stringify(entree)}`);
  assert.equal(whatsappLisible("33612345678"), "+33 6 12 34 56 78");
  assert.equal(whatsappLisible("447946095800"), "+447946095800", "étranger : chiffres internationaux tels quels");
  assert.equal(lienTelephone("06 12 34 56 78"), "tel:+33612345678", "le lien garde les chiffres");
});
test("10b. affichage seulement : la valeur figée reste « 0612345678 » ; fiche A/C, mémorandum, image, texte et page publique montrent « 06 12 34 56 78 », le lien tel: garde les chiffres", async () => {
  const brut = contactAFiger({ lecture: lecture("trouve", ALICE, { ...CARTE_PLEINE, telephone_pro: "0612345678" }), general: GENERAL });
  assert.equal(brut.telephone, "0612345678", "valeur stockée inchangée");
  assert.equal(coordonneesPropres(brut).telephone, "0612345678");
  const pub = pubBrouillon(brut);
  const sansLiens = (h) => h.replace(/href="[^"]*"/g, "");
  for (const variante of ["A", "C"]) {
    const html = construireHtmlFicheCommerciale({ ...pub, variante });
    assert.ok(html.includes('href="tel:+33612345678"'), `${variante} : lien tel:`);
    assert.ok(html.includes(">06 12 34 56 78</a>"), `${variante} : carte du conseiller`);
    assert.ok(html.includes("<b>Alice Exemple</b> · 06 12 34 56 78 · alice@exemple.test"), `${variante} : pied`);
    assert.ok(html.includes("WhatsApp +33 6 12 34 56 78"), `${variante} : WhatsApp`);
    assert.equal(sansLiens(html).includes("0612345678"), false, `${variante} : jamais le numéro brut à l'écran`);
  }
  const memo = construireHtmlMemorandum(construireDonneesMemorandum({ opportunite: opp(), version: brouillon, bien, reglages: REGLAGES, urlsPhotos: URLS, contact: brut }));
  assert.ok(memo.includes(">06 12 34 56 78</a>") && !sansLiens(memo).includes("0612345678"), "mémorandum");
  for (const f of FORMATS_IMAGE) {
    const r = construireImage(pub, { format: f.id });
    assert.ok(r.corps.includes("<b>Alice Exemple</b> · 06 12 34 56 78") && !r.corps.includes("0612345678"), `image ${f.id}`);
  }
  for (const t of construireTextes(pub)) assert.ok(t.texte.includes("Alice Exemple · 06 12 34 56 78 · alice@exemple.test") && !t.texte.includes("0612345678"), `texte ${t.id}`);
  const general = construireHtmlFicheCommerciale(pubBrouillon(null, { ...REGLAGES, coordonnees: { ...GENERAL, telephone: "0123456789" } }));
  assert.ok(general.includes("· 01 23 45 67 89") && !general.includes("0123456789"), "coordonnées générales : même format");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  // Tâche 3n réseaux : le numéro est insécable (jamais coupé en deux lignes sur téléphone).
  assert.ok(page.includes('href={telConseiller}>Appeler · <span className="pp-tel">{telephoneLisible(cc.telephone)}</span></a>') && /\.pp-tel\{white-space:nowrap\}/.test(page), "page publique : bouton Appeler lisible, numéro insécable, lien inchangé");
  const commun = lire("src/Invest/opportunites/supports/commun.mjs");
  assert.ok(commun.includes("lien(tel, telephoneLisible(c.telephone))"), "fiche : lien tel: + texte lisible");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(ko ? 1 : 0);
