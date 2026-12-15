#!/usr/bin/env node
// Liste de contrôle « Prêt pour le portail » (projet lancement-portail-client, tâche 1).
//
//   node scripts/verif-portail-pret-lancement.mjs
//
// Contrôle le module pur src/Invest/crm/pretPortail.mjs (huit points, états distincts, qui agit,
// synthèse) et le branchement de la pastille sur la fiche client Invest (bureau seulement, lecture
// seule, carte du conseiller lue seulement par un administrateur). Node pur, aucune dépendance,
// aucun accès réseau. Toutes les données ci-dessous sont fictives.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  POINTS_PRET, ETATS_POINT, pretPourPortail, pretPortailListe, synthesePretPortail, titrePret, ligneRechercheClient,
} from "../src/Invest/crm/pretPortail.mjs";
import {
  lignePreparation, trierPreparation, regrouperParConseiller, preparationLancement, etatTableau, acteurPoint, SANS_CONSEILLER, LIBELLES_ETAT_POINT,
} from "../src/Invest/crm/preparationLancement.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(racine, f), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ── Données fictives ─────────────────────────────────────────────────────────────────────────────
const AUJ = "2026-12-15";
const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
const CONSEILLER = { id: "u-1", nom: "Camille Exemple", actif: true };
const CARTE = { photo: PHOTO, telephone_pro: "06 12 34 56 78", whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/exemple" };
const PIECES_SOCLE = ["piece_identite", "justificatif_domicile", "situation_familiale", "avis_imposition", "releves_bancaires",
  "epargne_disponible", "releves_placements", "contrat_mission", "consentement_rgpd"];
const doc = (id, statut, required = true) => ({ id, label: `Pièce ${id}`, statut, required });
const STRUCT_OK = { donnees: { collecte: { profil: { statut_pro: "Dirigeant" }, modules: { dirigeant: true }, documents: [
  ...PIECES_SOCLE.map((id) => doc(id, "Demandé")),
  doc("bulletins_salaire", "À demander"),            // obligatoire mais pas pertinent (dirigeant)
  doc("liasse_fiscale", "Reçu"), doc("bilans_entreprise", "Validé"), doc("remuneration_dividendes", "À vérifier"),
  doc("urssaf", "Non applicable"), doc("kbis_statuts_pro", "Demandé"),
  doc("assurance_vie", "À demander", false),          // complémentaire : peut rester « À demander »
] } } };

/** Client fictif complet : les huit points sont remplis. */
function base(sur = {}) {
  return {
    client: { id: "c-1", nom: "Exemple", prenom: "Alice", email: "alice@exemple.fr", conseiller: "Camille",
      budget: 200000, strategie_data: { budget_max: "250000", zones: "Angers + 30 km", travaux_acceptes: "Moyen" } },
    dossiers: [{ id: "d-1", client_id: "c-1", statut: "actif", conseiller_id: "u-1", portail_visible: true, date_ouverture: "2026-09-01" },
      { id: "d-0", client_id: "c-1", statut: "clos", conseiller_id: "u-9", portail_visible: false, date_ouverture: "2025-01-01" }],
    etapes: [
      { dossier_id: "d-1", operation_id: null, etape: "strategie", statut: "terminee" },
      { dossier_id: "d-1", operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "Visiter le bien de la rue A", echeance: "2026-12-20", date_debut: "2026-10-01" },
      { dossier_id: "d-1", operation_id: null, etape: "financement", statut: "a_venir" },
      { dossier_id: "d-0", operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "", echeance: "2025-01-01" },
    ],
    propositions: [{ statut: "proposé", montrer_client: true }, { statut: "refusé", montrer_client: true, motif_ecart: "emplacement" }, { statut: "proposé", montrer_client: false }],
    structuration: STRUCT_OK, utilisateurs: [CONSEILLER, { id: "u-9", nom: "Ancien", actif: false }], carte: CARTE,
    lectures: { propositions: true, pieces: true, carte: true }, aujourdhui: AUJ, ...sur,
  };
}
const pt = (r, cle) => r.points.find((p) => p.cle === cle);
const avec = (sur) => pretPourPortail(base(sur));
const client = (sur) => ({ ...base().client, ...sur });
const etapesAvec = (...e) => e.map((x) => ({ dossier_id: "d-1", operation_id: null, ...x }));

// ── 1. Module pur et façade ──────────────────────────────────────────────────────────────────────
test("1. module pur (.mjs) : ni base, ni horloge, ni effet de bord ; façade .js ; imports purs seulement", () => {
  const code = sansCommentaires(lire("src/Invest/crm/pretPortail.mjs"));
  assert.ok(!/supabase|Date\.now|new Date|fetch\(|localStorage|window\.|document\./.test(code), "aucun accès base, horloge ni navigateur");
  assert.equal(lire("src/Invest/crm/pretPortail.js").trim(), 'export * from "./pretPortail.mjs";');
  const imports = [...code.matchAll(/^import .* from "([^"]+)";/gm)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ["../../Portail/conseillerVue.mjs", "../../Portail/rechercheVue.mjs", "../dossiers/parcours.mjs", "../structurationCollecte.mjs"]);
  assert.deepEqual(POINTS_PRET.map((p) => p.cle), ["email", "etape", "action", "criteres", "biens", "pieces", "conseiller", "visible"]);
  assert.deepEqual([...ETATS_POINT], ["ok", "manque", "a_confirmer", "illisible", "sans_objet"]);
});

// ── 2. Client complet ────────────────────────────────────────────────────────────────────────────
test("2. client complet : « Prêt pour le portail », huit points remplis, dossier clos ignoré", () => {
  const r = avec();
  assert.equal(r.etat, "pret"); assert.equal(r.titre, "Prêt pour le portail"); assert.equal(r.manquants, 0);
  assert.deepEqual(r.points.map((p) => p.etat), ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok"]);
  assert.equal(r.dossierId, "d-1"); assert.equal(r.responsable, "Camille Exemple"); assert.equal(r.nom, "Alice Exemple");
  assert.match(pt(r, "action").detail, /Recherche : « Visiter le bien de la rue A » avant le 20\/12\/2026/);
  assert.match(pt(r, "biens").detail, /^2 biens montrés au client \(dont 1 écarté avec sa raison\) ; 1 autre bien non montré\.$/);
  assert.match(pt(r, "criteres").detail, /^Budget : 250\s000\s€ · Zone recherchée : Angers \+ 30 km · Travaux : Travaux moyens$/, "mêmes libellés que la carte « Votre recherche »");
  assert.ok(r.points.every((p) => p.qui === null), "un point rempli ne désigne personne");
});

// ── 3. E-mail ────────────────────────────────────────────────────────────────────────────────────
test("3. e-mail absent ou illisible : manque, le conseiller du dossier agit sur la fiche client", () => {
  for (const email of [null, "", "  ", "alice@", "alice exemple.fr", "a@b"]) {
    const p = pt(avec({ client: client({ email }) }), "email");
    assert.equal(p.etat, "manque", String(email));
    assert.match(p.qui, /^Camille Exemple — fiche client, « Modifier le client »$/);
  }
  assert.match(pt(avec({ client: client({ email: "" }) }), "email").detail, /Aucune adresse e-mail/);
  assert.match(pt(avec({ client: client({ email: "alice@" }) }), "email").detail, /illisible/);
  assert.equal(pt(avec({ client: client({ email: " alice@exemple.fr " }) }), "email").etat, "ok");
});

// ── 4. Étape en cours ────────────────────────────────────────────────────────────────────────────
test("4. étape : aucune étape active = manque ; en attente / bloquée comptent ; statut inconnu dit ; dossier en pause signalé ; étape d'opération ignorée", () => {
  const sans = avec({ etapes: etapesAvec({ etape: "recherche", statut: "terminee" }, { etape: "opportunites", statut: "a_venir" }) });
  assert.equal(pt(sans, "etape").etat, "manque"); assert.match(pt(sans, "etape").detail, /Aucune étape en cours/);
  assert.equal(pt(sans, "action").etat, "manque", "pas d'étape : la prochaine action ne peut pas être écrite");
  assert.equal(pt(avec({ etapes: etapesAvec({ etape: "financement", statut: "bloquee", prochaine_action: "Relancer la banque", echeance: AUJ }) }), "etape").etat, "ok");
  const inconnu = avec({ etapes: etapesAvec({ etape: "recherche", statut: "mystere" }) });
  assert.equal(pt(inconnu, "etape").etat, "manque"); assert.match(pt(inconnu, "etape").detail, /statut inconnu \(« mystere »\)/);
  const op = avec({ etapes: etapesAvec({ etape: "acquisition", statut: "en_cours", operation_id: "op-1", prochaine_action: "x", echeance: AUJ }) });
  assert.equal(pt(op, "etape").etat, "manque", "une étape d'opération n'est pas montrée au client");
  const pause = avec({ dossiers: [{ ...base().dossiers[0], statut: "suspendu" }] });
  assert.equal(pt(pause, "etape").etat, "ok"); assert.match(pt(pause, "etape").detail, /dossier en pause/);
});

// ── 5. Prochaine action et échéance ──────────────────────────────────────────────────────────────
test("5. prochaine action et échéance : échéance dépassée, absente ou action vide = manque ; échéance du jour = ok ; le jour J est un paramètre", () => {
  const e = (x) => pt(avec({ etapes: etapesAvec({ etape: "recherche", statut: "en_cours", prochaine_action: "Appeler", echeance: "2026-12-20", ...x }) }), "action");
  assert.equal(e({}).etat, "ok");
  assert.equal(e({ echeance: AUJ }).etat, "ok", "échéance aujourd'hui : pas encore dépassée");
  assert.equal(e({ echeance: "2026-12-14" }).etat, "manque"); assert.match(e({ echeance: "2026-12-14" }).detail, /Recherche : échéance dépassée \(14\/12\/2026\)/);
  assert.match(e({ echeance: null }).detail, /aucune échéance/);
  assert.match(e({ prochaine_action: "  " }).detail, /aucune prochaine action écrite/);
  assert.match(e({ prochaine_action: "", echeance: null }).detail, /^Recherche : aucune prochaine action écrite, aucune échéance\.$/);
  assert.equal(pretPourPortail({ ...base(), aujourdhui: "2026-12-21" }).points[2].etat, "manque", "même fiche, jour J plus tard : en retard");
  assert.equal(pretPourPortail({ ...base(), aujourdhui: undefined }).points[2].etat, "illisible", "sans date du jour : jamais « à jour »");
  assert.match(e({ echeance: "2026-12-01" }).qui, /^Camille Exemple — mission, étape en cours$/);
});
test("5b. plusieurs étapes actives : on contrôle les étapes en cours ; à défaut, celles en attente ou bloquées", () => {
  const r = avec({ etapes: etapesAvec(
    { etape: "financement", statut: "bloquee" },
    { etape: "acquisition", statut: "en_cours", prochaine_action: "Compromis", echeance: "2027-01-10" }) });
  assert.equal(pt(r, "action").etat, "ok", "étape bloquée sans action : non exigée quand une étape est en cours");
  const deux = avec({ etapes: etapesAvec(
    { etape: "signature", statut: "en_cours" }, { etape: "collecte", statut: "en_cours", prochaine_action: "Relancer", echeance: "2026-10-14" }) });
  assert.match(pt(deux, "action").detail, /^Signature : aucune prochaine action écrite, aucune échéance ; Collecte : échéance dépassée \(14\/10\/2026\)\.$/);
  const bloquee = avec({ etapes: etapesAvec({ etape: "financement", statut: "bloquee", prochaine_action: "", echeance: null }) });
  assert.equal(pt(bloquee, "action").etat, "manque", "seule étape active bloquée : elle doit dire la suite");
});

// ── 6. Critères ──────────────────────────────────────────────────────────────────────────────────
test("6. critères : budget + zone + (stratégie | travaux | rendement visé), mêmes règles que la carte « Votre recherche »", () => {
  const c = (strategie_data, budget = 0) => pt(avec({ client: client({ strategie_data, budget }) }), "criteres");
  assert.equal(c({ budget_max: 200000, zones: "Angers", objectif: "Cash-flow" }).etat, "ok");
  assert.equal(c({ zones: "Angers", rendement_min: "6.5" }, 150000).etat, "ok", "budget de la fiche, rendement visé");
  const seul = c({}, 260000);
  assert.equal(seul.etat, "manque");
  assert.match(seul.detail, /^Manque : zone recherchée, stratégie, travaux acceptés ou rendement visé \(au moins un\)\. Le client verrait seulement : budget 260\s000\s€\.$/);
  assert.match(c({ budget_max: "", zones: "", objectif: "", travaux_acceptes: "" }, 0).detail, /^Manque : budget, zone recherchée, .*« Vos critères seront précisés avec votre conseiller »\.$/);
  assert.equal(c({ budget_max: 200000, zones: "Angers", objectif: "À préciser" }).etat, "manque", "valeur hors liste : non montrée, non comptée");
  assert.equal(c({ budget_max: 200000, zones: "Angers", rendement_min: 150 }).etat, "manque", "rendement incohérent : non montré");
  assert.equal(c({ budget_max: 200000, zones: "  ", travaux_acceptes: "Lourd" }).etat, "manque", "zone vide");
  assert.match(c({}).qui, /carte « Dossier investisseur »/);
  assert.deepEqual(ligneRechercheClient({ budget: 100000, strategie_data: { budget_max: "abc", apport: "10000", zones: 12 } }),
    { budget: 100000, apport: 10000, rendement_vise: null, zones: null, strategie: null, travaux_acceptes: null });
  assert.equal(ligneRechercheClient({ strategie_data: { budget_max: -5 } }).budget, null, "valeur négative refusée comme dans la vue");
});

// ── 7. Biens ─────────────────────────────────────────────────────────────────────────────────────
test("7. biens : aucun montré = manque ; aucun bien pendant la recherche = à confirmer (ni prêt ni vide) ; avant la recherche = sans objet ; illisible distinct", () => {
  const caches = avec({ propositions: [{ statut: "proposé", montrer_client: false }, { statut: "refusé", montrer_client: false, motif_ecart: "prix_trop_eleve" }] });
  assert.equal(pt(caches, "biens").etat, "manque");
  assert.match(pt(caches, "biens").detail, /^2 biens étudiés, aucun montré au client : il verrait une rubrique vide\./);
  assert.match(pt(caches, "biens").qui, /onglet « Recherche & biens »/);
  const aucun = avec({ propositions: [] });
  assert.equal(pt(aucun, "biens").etat, "a_confirmer");
  assert.match(pt(aucun, "biens").detail, /ni prêt, ni vide/);
  assert.equal(aucun.etat, "a_verifier"); assert.equal(aucun.titre, "1 point à confirmer");
  const avant = avec({ propositions: [], etapes: etapesAvec({ etape: "strategie", statut: "en_cours", prochaine_action: "x", echeance: AUJ }) });
  assert.equal(pt(avant, "biens").etat, "sans_objet"); assert.equal(avant.etat, "pret", "sans objet compte comme rempli");
  const ill = avec({ propositions: null });
  assert.equal(pt(ill, "biens").etat, "illisible"); assert.equal(ill.etat, "a_verifier", "illisible : jamais « prêt »");
  assert.equal(pt(avec({ lectures: { propositions: false, pieces: true, carte: true } }), "biens").etat, "illisible");
});

// ── 8. Pièces ────────────────────────────────────────────────────────────────────────────────────
test("8. pièces : obligatoires pertinentes à demander = manque ; complémentaires et « Non applicable » libres ; sans liste : manque en collecte, à confirmer ensuite ; illisible distinct", () => {
  assert.equal(pt(avec(), "pieces").etat, "ok", "bulletins (non pertinents pour un dirigeant) et assurance-vie (complémentaire) peuvent rester à demander");
  assert.match(pt(avec(), "pieces").detail, /^10 pièces demandées, visibles par le client\.$/);
  const docs = (...d) => ({ donnees: { collecte: { profil: { statut_pro: "Salarié CDI" }, documents: d } } });
  const r = avec({ structuration: docs(...PIECES_SOCLE.map((id) => doc(id, "Reçu")), doc("bulletins_salaire", "À demander"), doc("contrat_travail", "À demander"), doc("baux", "À demander")) });
  assert.equal(pt(r, "pieces").etat, "manque");
  assert.equal(pt(r, "pieces").detail, "2 pièces obligatoires pour ce client pas encore demandées (« Pièce bulletins_salaire », « Pièce contrat_travail ») : le client ne les voit pas. Passez-les en « Demandé », ou en « Non applicable ».");
  assert.match(pt(r, "pieces").qui, /étude patrimoniale, collecte des documents/);
  const tout = avec({ structuration: docs(...PIECES_SOCLE.map((id) => doc(id, "Validé")), doc("bulletins_salaire", "Non applicable"), doc("contrat_travail", "Reçu")) });
  assert.equal(pt(tout, "pieces").etat, "ok"); assert.match(pt(tout, "pieces").detail, /Toutes les pièces repérées sont déjà reçues/);
  const sansNom = avec({ structuration: docs(...PIECES_SOCLE.map((id) => doc(id, "Reçu")), doc("contrat_travail", "Reçu"), doc("bulletins_salaire", "Reçu"), { id: "", label: "", statut: "Demandé" }) });
  assert.match(pt(sansNom, "pieces").detail, /1 pièce demandée sans nom : le client ne la voit pas/);
  const collecte = avec({ structuration: null, propositions: [], etapes: etapesAvec({ etape: "collecte", statut: "en_cours", prochaine_action: "x", echeance: AUJ }) });
  assert.equal(pt(collecte, "pieces").etat, "manque"); assert.match(pt(collecte, "pieces").detail, /alors que le dossier en est à la collecte/);
  const apres = avec({ structuration: null });
  assert.equal(pt(apres, "pieces").etat, "a_confirmer"); assert.match(pt(apres, "pieces").detail, /« Votre conseiller ne vous a pas demandé de document pour le moment » — à confirmer/);
  assert.equal(pt(avec({ lectures: { propositions: true, pieces: false, carte: true } }), "pieces").etat, "illisible");
});

// ── 9. Carte du conseiller ───────────────────────────────────────────────────────────────────────
test("9. carte du conseiller : chaque manque nommé ; lien de rendez-vous Google Agenda seulement ; non vérifiable sans droit ; conseiller absent ou désactivé", () => {
  const c = (carte) => pt(avec({ carte }), "conseiller");
  assert.equal(c(CARTE).etat, "ok");
  assert.equal(c(null).detail, "Carte de Camille Exemple incomplète : manque photo, téléphone, WhatsApp, lien de prise de rendez-vous Google Agenda.");
  assert.equal(c({ ...CARTE, lien_rdv: "https://calendly.com/x" }).detail, "Carte de Camille Exemple incomplète : manque lien de prise de rendez-vous Google Agenda.");
  assert.match(c({ ...CARTE, whatsapp: "0612345678" }).detail, /manque WhatsApp\.$/, "WhatsApp sans indicatif : bouton mort, donc manque");
  assert.match(c({ ...CARTE, photo: "https://exemple.fr/photo.jpg" }).detail, /manque photo\.$/);
  assert.match(c(null).qui, /^Un administrateur — Réglages Invest → Utilisateurs/);
  const droits = avec({ carte: null, lectures: { propositions: true, pieces: true, carte: false } });
  assert.equal(pt(droits, "conseiller").etat, "illisible"); assert.match(pt(droits, "conseiller").detail, /administrateur seulement/);
  assert.equal(droits.etat, "a_verifier", "carte non lisible : jamais « prêt », jamais « carte vide »");
  const sans = avec({ dossiers: [{ ...base().dossiers[0], conseiller_id: null }] });
  assert.equal(pt(sans, "conseiller").etat, "manque"); assert.match(pt(sans, "conseiller").detail, /Aucun conseiller sur le dossier/);
  assert.equal(sans.responsable, "Camille", "sans conseiller sur le dossier : le conseiller écrit sur la fiche client");
  const inactif = avec({ utilisateurs: [{ ...CONSEILLER, actif: false }] });
  assert.match(pt(inactif, "conseiller").detail, /\(Camille Exemple\) est désactivé/);
});

// ── 10. Dossier montré au client ─────────────────────────────────────────────────────────────────
test("10. dossier non montré au client : manque (le client ne verrait ni ses étapes ni son avancement)", () => {
  const r = avec({ dossiers: [{ ...base().dossiers[0], portail_visible: false }] });
  assert.equal(pt(r, "visible").etat, "manque"); assert.match(pt(r, "visible").detail, /ni ses étapes ni son avancement/);
  assert.equal(r.etat, "pas_pret"); assert.equal(r.titre, "1 point manquant");
  assert.equal(pt(avec({ dossiers: [{ ...base().dossiers[0], portail_visible: null }] }), "visible").etat, "manque", "inconnu = pas montré");
});

// ── 11. Hors lancement, titres, synthèse ─────────────────────────────────────────────────────────
test("11. aucun dossier en cours : « Pas de dossier en cours » (hors lancement), jamais « prêt »", () => {
  const r = avec({ dossiers: [{ id: "d-0", client_id: "c-1", statut: "clos", conseiller_id: "u-9" }] });
  assert.equal(r.etat, "hors_lancement"); assert.equal(r.titre, "Pas de dossier en cours"); assert.equal(r.dossierId, null);
  assert.equal(pretPourPortail({ client: { id: "x" }, aujourdhui: AUJ }).etat, "hors_lancement");
  assert.equal(titrePret({ etat: "pas_pret", manquants: 3 }), "3 points manquants");
  assert.equal(titrePret({ etat: "a_verifier", aConfirmer: 2 }), "2 points à confirmer");
  assert.equal(titrePret({ etat: "bizarre" }), "État inconnu");
});
test("12. liste et synthèse : regroupement par client, étude la plus récente, hors lancement à part, ratés comptés par point", () => {
  const b = base();
  const autre = { id: "c-2", nom: "Fictif", prenom: "Bruno", email: "", budget: 100000, strategie_data: {} };
  const sans = { id: "c-3", nom: "Sansdossier", email: "s@exemple.fr" };
  const res = pretPortailListe({
    clients: [b.client, autre, sans],
    dossiers: [...b.dossiers, { id: "d-2", client_id: "c-2", statut: "ouvert", conseiller_id: "u-1", portail_visible: false }],
    etapes: [...b.etapes, { dossier_id: "d-2", operation_id: null, etape: "collecte", statut: "en_cours", prochaine_action: "", echeance: "2026-10-01" }],
    propositions: [...b.propositions.map((p) => ({ ...p, client_id: "c-1" }))],
    structurations: [{ client_id: "c-1", created_at: "2026-01-01", donnees: { collecte: { documents: [] } } }, { client_id: "c-1", created_at: "2026-06-01", ...STRUCT_OK }],
    utilisateurs: b.utilisateurs, cartes: [{ utilisateur_id: "u-1", ...CARTE }], lectures: {}, aujourdhui: AUJ,
  });
  assert.deepEqual(res.map((r) => r.etat), ["pret", "pas_pret", "hors_lancement"]);
  assert.equal(pt(res[0], "pieces").etat, "ok", "étude la plus récente par date de création");
  assert.deepEqual(res[1].points.filter((p) => p.etat === "manque").map((p) => p.cle), ["email", "action", "criteres", "pieces", "visible"]);
  const s = synthesePretPortail(res);
  assert.deepEqual({ ...s, parPoint: undefined }, { total: 3, horsLancement: 1, concernes: 2, pret: 1, pasPret: 1, aVerifier: 0, parPoint: undefined });
  assert.deepEqual(s.parPoint.map((p) => [p.cle, p.manque]), [["email", 1], ["etape", 0], ["action", 1], ["criteres", 1], ["biens", 0], ["pieces", 1], ["conseiller", 0], ["visible", 1]]);
  assert.equal(s.parPoint.find((p) => p.cle === "biens").ok, 2, "sans objet compté comme rempli");
  assert.equal(pretPortailListe({ clients: [b.client], dossiers: b.dossiers, etapes: b.etapes, lectures: { propositions: false }, aujourdhui: AUJ })[0].points[4].etat, "illisible");
  assert.deepEqual(synthesePretPortail([]), { total: 0, horsLancement: 0, concernes: 0, pret: 0, pasPret: 0, aVerifier: 0,
    parPoint: POINTS_PRET.map(({ cle, libelle }) => ({ cle, libelle, manque: 0, aConfirmer: 0, illisible: 0, ok: 0 })) });
});
test("13. chaque point non rempli dit ce qui manque et qui agit ; aucun code brut à l'écran", () => {
  const r = pretPourPortail({ client: { id: "z", conseiller: "Camille" }, dossiers: [{ id: "d", client_id: "z", statut: "ouvert", conseiller_id: null }],
    etapes: [], propositions: [], structuration: null, utilisateurs: [], aujourdhui: AUJ });
  for (const p of r.points) {
    assert.ok(typeof p.detail === "string" && p.detail.length > 10, `${p.cle} : détail`);
    if (p.etat === "manque" || p.etat === "a_confirmer") assert.match(p.qui || "", /^(Camille|Un administrateur) — /, `${p.cle} : qui agit`);
    assert.ok(!/undefined|null|NaN|\ben_cours\b|\bbloquee\b/.test(p.detail), `${p.cle} : pas de code brut (${p.detail})`);
  }
});

// ── 14. Écran : fiche client du bureau, lecture seule ────────────────────────────────────────────
test("14. pastille branchée sur la fiche client Invest (bureau), lecture seule, même chargement que le tableau, jamais dans l'espace client", () => {
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fiche, /import PretPortailClient from "\.\/PretPortailClient";/);
  assert.match(fiche, /<PretPortailClient T=\{T\} clientId=\{clientId\} profil=\{profil\} aujourdhui=\{aujourdhui\} rev=\{rev\} \/>/);
  const comp = sansCommentaires(lire("src/Invest/crm/PretPortailClient.jsx"));
  assert.ok(!/\.(insert|update|upsert|delete)\(|functions\.invoke|invoquerFonction|envoyerEmail|storage/.test(comp), "aucune écriture, aucun envoi");
  assert.match(comp, /from "\.\/pretPortail\.js"/);
  assert.match(comp, /chargerPretPortail\(\{ supabase, clientId, role \}\)/, "même lecture que le tableau, filtrée sur le client");
  assert.match(comp, /pretPortailListe\(\{ \.\.\.entrees, aujourdhui \}\)\[0\]/, "même calcul que le tableau");
  assert.ok(!/supabase\.from\(/.test(comp), "aucune lecture propre à la pastille");
  assert.match(comp, /Non vérifiable/);
  const ch = sansCommentaires(lire("src/Invest/crm/pretPortailChargement.js"));
  assert.ok(!/\.(insert|update|upsert|delete)\(|functions\.invoke|storage/.test(ch), "chargement : lecture seule");
  assert.match(ch, /const lireCarte = peutLireCarteConseiller\(role\);/);
  assert.match(ch, /lireCarte && conseillers\.length\s*\?\s*lire\(supabase\.from\("invest_conseiller_cartes"\)/, "carte lue seulement avec le droit");
  assert.match(ch, /carte: lireCarte && !rk\.error/, "sans droit : non vérifiable, jamais « carte vide »");
  assert.match(ch, /supabase\.rpc\("invest_peut_voir", \{ page: "structuration" \}\)/);
  assert.match(ch, /pieces: !rs\.error && !rv\.error && rv\.data === true/);
  assert.match(ch, /propositions: rp\.error \? null :/, "biens illisibles : null, jamais liste vide");
  assert.match(ch, /order\("created_at", \{ ascending: false \}\)/, "étude la plus récente par date de création, comme l'espace client");
  assert.ok(!/select\("\*"\)|select\(\)/.test(ch), "colonnes nommées une par une");
  assert.match(ch, /propositions: "id,client_id,statut,montrer_client,motif_ecart"/);
  const portail = readdirSync(join(racine, "src/Portail")).filter((n) => /\.(jsx|mjs|js)$/.test(n)).map((n) => lire(`src/Portail/${n}`)).join("\n");
  assert.ok(!/pretPortail|PretPortailClient|preparationLancement|PreparationLancement/.test(portail), "l'espace client n'affiche jamais la liste de contrôle");
});
test("15. journal des mises à jour : entrée en langage métier sur la page CRM Clients", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /Prêt pour le portail/.test(x.titre));
  assert.ok(e, "entrée présente");
  assert.deepEqual(e.pages, [{ id: "crm", label: "CRM Clients" }]);
  assert.ok(e.date === "2026-12-15" && e.type === "nouveaute");
  assert.ok(!/pretPortail|\.mjs|supabase|policy/i.test(`${e.quoi} ${e.comment}`), "pas de jargon technique");
});

// ── 16 à 21. Tableau « Préparation du lancement » (tâche 2) ─────────────────────────────────────
/** Jeu fictif : quatre clients concernés chez deux conseillers fictifs, un client sans dossier en cours. */
function jeuTableau() {
  const b = base();
  const cl = (id, nom, sur = {}) => ({ ...b.client, id, nom, prenom: "Fictif", ...sur });
  const dos = (id, client_id, sur = {}) => ({ id, client_id, statut: "actif", conseiller_id: "u-1", portail_visible: true, date_ouverture: "2026-09-01", ...sur });
  const et = (dossier_id, sur = {}) => ({ dossier_id, operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "Visiter", echeance: "2026-12-20", ...sur });
  const montre = (client_id) => ({ client_id, statut: "proposé", montrer_client: true });
  return pretPortailListe({
    clients: [cl("c-a", "Zeta"), cl("c-b", "Alpha", { email: "" }), cl("c-c", "Beta"), cl("c-d", "Gamma", { conseiller: "Dominique" }), cl("c-e", "Horsjeu")],
    dossiers: [dos("d-a", "c-a"), dos("d-b", "c-b", { portail_visible: false }), dos("d-c", "c-c", { conseiller_id: "u-2" }), dos("d-d", "c-d", { conseiller_id: null }),
      dos("d-e", "c-e", { statut: "clos" })],
    etapes: [et("d-a"), et("d-b", { echeance: "2026-11-01" }), et("d-c"), et("d-d")],
    propositions: [montre("c-a"), montre("c-b"), montre("c-d")],                       // c-c : aucun bien → à confirmer
    structurations: ["c-a", "c-b", "c-c", "c-d"].map((client_id) => ({ client_id, created_at: "2026-06-01", ...STRUCT_OK })),
    utilisateurs: [CONSEILLER, { id: "u-2", nom: "Benoît Fictif", actif: true }],
    cartes: [{ utilisateur_id: "u-1", ...CARTE }, { utilisateur_id: "u-2", ...CARTE }], lectures: { propositions: true, pieces: true, carte: true }, aujourdhui: AUJ,
  });
}

test("16. tableau : module pur et façade ; aucun recalcul (lit pretPortail : mêmes points, même synthèse, mêmes libellés que la pastille)", () => {
  const code = sansCommentaires(lire("src/Invest/crm/preparationLancement.mjs"));
  assert.ok(!/supabase|Date\.now|new Date|fetch\(|localStorage|window\.|document\./.test(code), "aucun accès base, horloge ni navigateur");
  assert.equal(lire("src/Invest/crm/preparationLancement.js").trim(), 'export * from "./preparationLancement.mjs";');
  assert.deepEqual([...code.matchAll(/^import .* from "([^"]+)";/gm)].map((m) => m[1]), ["./pretPortail.mjs"]);
  assert.match(code, /synthesePretPortail\(liste\)/, "synthèse = celle de la tâche 1");
  assert.ok(!/RE_EMAIL|criteresRecherche|photoSure|documentsPertinents|echeance/.test(code), "aucune règle de contrôle réécrite ici");
  assert.deepEqual(LIBELLES_ETAT_POINT, { ok: "Fait", manque: "Manque", a_confirmer: "À confirmer", sans_objet: "Pas encore attendu", illisible: "Non vérifiable" });
  const pastille = sansCommentaires(lire("src/Invest/crm/PretPortailClient.jsx"));
  assert.match(pastille, /texte: LIBELLES_ETAT_POINT\.ok/, "la pastille affiche les mêmes libellés");
});

test("17. tableau : une ligne par client concerné, une case par point, hors lancement à part, synthèse identique à la tâche 1", () => {
  const res = jeuTableau();
  const t = preparationLancement(res);
  assert.equal(t.lignes.length, 4); assert.deepEqual(t.horsLancement, [{ clientId: "c-e", nom: "Fictif Horsjeu" }]);
  assert.deepEqual(t.synthese, synthesePretPortail(res));
  assert.deepEqual({ concernes: t.synthese.concernes, pret: t.synthese.pret, pasPret: t.synthese.pasPret, aVerifier: t.synthese.aVerifier, hors: t.synthese.horsLancement },
    { concernes: 4, pret: 1, pasPret: 2, aVerifier: 1, hors: 1 });
  for (const l of t.lignes) {
    const r = res.find((x) => x.clientId === l.clientId);
    assert.deepEqual(l.cases.map((c) => c.cle), POINTS_PRET.map((p) => p.cle));
    assert.deepEqual(l.cases.map((c) => c.etat), r.points.map((p) => p.etat), "case = état du module, sans recalcul");
    assert.deepEqual(l.cases.map((c) => c.detail), r.points.map((p) => p.detail), "même explication que la pastille");
    assert.equal(l.manquants, r.manquants); assert.equal(l.titre, r.titre);
  }
  const alpha = t.lignes.find((l) => l.clientId === "c-b");
  assert.deepEqual(alpha.cases.filter((c) => c.etat === "manque").map((c) => c.cle), ["email", "action", "visible"]);
  assert.equal(alpha.cases.find((c) => c.cle === "email").texte, "Manque");
  assert.equal(alpha.cases.find((c) => c.cle === "criteres").qui, null, "un point fait ne désigne personne");
});

test("18. tableau : « à confirmer » et « non vérifiable » jamais « Fait » ; point absent = non vérifiable", () => {
  const beta = preparationLancement(jeuTableau()).lignes.find((l) => l.clientId === "c-c");
  assert.equal(beta.etat, "a_verifier");
  assert.equal(beta.cases.find((c) => c.cle === "biens").texte, "À confirmer");
  const sansCarte = pretPortailListe({ ...{ clients: [base().client], dossiers: base().dossiers, etapes: base().etapes, structurations: [{ client_id: "c-1", ...STRUCT_OK }],
    propositions: base().propositions.map((p) => ({ ...p, client_id: "c-1" })), utilisateurs: base().utilisateurs }, lectures: { carte: false }, aujourdhui: AUJ });
  const l = lignePreparation(sansCarte[0]);
  assert.equal(l.cases.find((c) => c.cle === "conseiller").texte, "Non vérifiable");
  assert.equal(l.etat, "a_verifier");
  const tronque = lignePreparation({ clientId: "x", nom: "X", etat: "pas_pret", points: [{ cle: "email", etat: "ok", detail: "a@b.fr" }, { cle: "etape", etat: "bizarre" }] });
  assert.deepEqual(tronque.cases.map((c) => c.texte), ["Fait", "Non vérifiable", ...Array(6).fill("Non vérifiable")]);
  assert.ok(!tronque.cases.slice(1).some((c) => c.etat === "ok"));
});

test("19. tableau : les plus proches d'être prêts d'abord (moins de manques, puis moins à confirmer, puis nom)", () => {
  const ordre = preparationLancement(jeuTableau()).lignes.map((l) => `${l.nom}:${l.manquants}/${l.aConfirmer}`);
  assert.deepEqual(ordre, ["Fictif Zeta:0/0", "Fictif Beta:0/1", "Fictif Gamma:1/0", "Fictif Alpha:3/0"]);
  const L = (nom, manquants, aConfirmer) => ({ nom, manquants, aConfirmer, conseiller: "A" });
  assert.deepEqual(trierPreparation([L("b", 2, 0), L("a", 1, 3), L("c", 1, 0), L("é", 1, 0)]).map((l) => l.nom), ["c", "é", "a", "b"]);
  assert.deepEqual(trierPreparation(null), []);
});

test("20. tableau : regroupement par conseiller (chacun voit sa liste), responsable de chaque manque, « Mes clients »", () => {
  const t = preparationLancement(jeuTableau(), { regroupement: "conseiller" });
  assert.deepEqual(t.groupes.map((g) => [g.conseiller, g.total, g.prets]), [["Benoît Fictif", 1, 0], ["Camille Exemple", 2, 1], ["Dominique", 1, 0]]);
  assert.deepEqual(t.groupes[1].lignes.map((l) => l.nom), ["Fictif Zeta", "Fictif Alpha"], "trié dans chaque groupe");
  assert.equal(preparationLancement(jeuTableau()).groupes, null);
  assert.deepEqual(t.lignes.find((l) => l.clientId === "c-b").acteurs, ["Camille Exemple"]);
  const gamma = t.lignes.find((l) => l.clientId === "c-d");
  assert.deepEqual(gamma.cases.filter((c) => c.etat === "manque").map((c) => c.cle), ["conseiller"], "dossier sans conseiller : manque");
  assert.equal(gamma.conseiller, "Dominique", "sans conseiller sur le dossier : le conseiller écrit sur la fiche client");
  const r = pretPourPortail(base({ carte: { ...CARTE, photo: null } }));
  assert.deepEqual(lignePreparation(r).acteurs, ["Un administrateur"], "carte du conseiller : un administrateur agit");
  assert.equal(acteurPoint({ qui: "Camille — fiche client" }), "Camille"); assert.equal(acteurPoint({ qui: null }), null);
  const g = regrouperParConseiller([{ nom: "x", manquants: 0, aConfirmer: 0, conseiller: SANS_CONSEILLER }, { nom: "y", manquants: 0, aConfirmer: 0, conseiller: "Zoé" }]);
  assert.deepEqual(g.map((x) => x.conseiller), ["Zoé", SANS_CONSEILLER], "« Sans conseiller » en dernier");
  const mes = preparationLancement(jeuTableau(), { filtreConseiller: (nom) => nom === "Benoît Fictif" });
  assert.deepEqual(mes.lignes.map((l) => l.nom), ["Fictif Beta"]);
  assert.equal(mes.synthese.concernes, 4, "la synthèse reste celle de tous les clients");
});

test("21. tableau : chargement, erreur, vide distincts — une erreur n'est jamais « aucun client »", () => {
  assert.equal(etatTableau({ chargement: true }), "chargement");
  assert.equal(etatTableau({ erreur: "clients : refusé", resultats: [] }), "erreur");
  assert.equal(etatTableau({ chargement: false, resultats: null }), "chargement");
  assert.equal(etatTableau({ resultats: [] }), "vide");
  assert.equal(etatTableau({ resultats: [{ etat: "hors_lancement" }] }), "vide");
  assert.equal(etatTableau({ resultats: jeuTableau() }), "pret");
});

test("22. chargement partagé : erreur bloquante remontée, biens illisibles = null, carte non lue sans droit, étude par date de création", async () => {
  const { chargerPretPortail } = await import("../src/Invest/crm/pretPortailChargement.js");
  const faux = (erreurs = {}, rpc = true) => {
    const appels = [];
    const q = (table) => {
      const etat = { table, filtres: [] };
      const r = {
        select: (c) => { etat.colonnes = c; return r; }, eq: (k, v) => { etat.filtres.push([k, v]); return r; }, in: (k, v) => { etat.filtres.push([k, v]); return r; },
        is: () => r, order: (k) => { etat.ordre = k; return r; }, limit: () => r,
        then: (ok) => { appels.push(etat); const d = { invest_clients: [{ id: "c-1", nom: "Fictif" }], invest_dossiers: [{ id: "d-1", client_id: "c-1", statut: "actif", conseiller_id: "u-1" }] }[table] || [];
          return Promise.resolve(erreurs[table] ? { data: null, error: { message: "refusé" } } : { data: d, error: null }).then(ok); },
      };
      return r;
    };
    return { appels, from: q, rpc: () => Promise.resolve({ data: rpc, error: null }) };
  };
  const s1 = faux();
  const ok = await chargerPretPortail({ supabase: s1, clientId: "c-1", role: "admin" });
  assert.equal(ok.erreur, null);
  assert.deepEqual(ok.entrees.lectures, { propositions: true, pieces: true, carte: true });
  assert.ok(s1.appels.some((a) => a.table === "invest_conseiller_cartes"), "administrateur : carte lue");
  assert.equal(s1.appels.find((a) => a.table === "invest_structuration_patrimoniale").ordre, "created_at");
  assert.deepEqual(s1.appels.find((a) => a.table === "invest_dossiers").filtres, [["client_id", "c-1"]], "pastille : filtrée sur le client");
  const s2 = faux({ invest_propositions: true });
  const r2 = await chargerPretPortail({ supabase: s2, clientId: null, role: "conseiller" });
  assert.equal(r2.entrees.propositions, null); assert.equal(r2.entrees.lectures.propositions, false);
  assert.equal(r2.entrees.lectures.carte, false); assert.ok(!s2.appels.some((a) => a.table === "invest_conseiller_cartes"), "sans droit : carte non lue");
  assert.deepEqual(s2.appels.find((a) => a.table === "invest_dossiers").filtres, [], "tableau : tous les clients");
  const r3 = await chargerPretPortail({ supabase: faux({ invest_dossiers: true }), role: "admin" });
  assert.equal(r3.entrees, null); assert.match(r3.erreur, /dossiers : refusé/);
  const r4 = await chargerPretPortail({ supabase: faux({}, false), role: "admin" });
  assert.equal(r4.entrees.lectures.pieces, false, "sans droit sur l'étude : non vérifiable");
});

test("23. écran : dans la page CRM Clients (aucune nouvelle page, droits inchangés), lecture seule, lien vers la fiche, téléphone lisible", () => {
  const v2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
  assert.match(v2, /import PreparationLancement from "\.\/PreparationLancement";/);
  assert.match(v2, /setEcran\(\{ type: "lancement" \}\)/);
  assert.match(v2, /ecran\.type === "lancement"/);
  assert.match(v2, /onClient=\{\(clientId\) => setEcran\(\{ type: "client", clientId, depuis: "lancement" \}\)\}/, "un clic ouvre la fiche du client");
  assert.match(v2, /ecran\.depuis === "lancement" \? \(\) => setEcran\(\{ type: "lancement" \}\)/, "le retour ramène au tableau");
  assert.ok(!/lancement|preparation/i.test(lire("src/access.js")), "aucune page ajoutée dans access.js");
  const ecran = sansCommentaires(lire("src/Invest/crm/PreparationLancement.jsx"));
  assert.ok(!/\.(insert|update|upsert|delete)\(|functions\.invoke|envoyerEmail|storage|supabase\.from\(/.test(ecran), "aucune écriture, aucune lecture propre");
  assert.match(ecran, /chargerPretPortail\(\{ supabase, clientId: null, role \}\)/);
  assert.match(ecran, /pretPortailListe\(\{ \.\.\.entrees, aujourdhui \}\)/);
  assert.match(ecran, /etatTableau\(lecture\)/);
  assert.match(ecran, /etat === "erreur"/); assert.match(ecran, /etat === "vide"/); assert.match(ecran, /etat === "chargement"/);
  assert.match(ecran, /Ce n'est pas « aucun client »/);
  assert.match(ecran, /@media \(max-width:1100px\)/); assert.match(ecran, /@media \(max-width:520px\)/);
  assert.match(ecran, /Regrouper par conseiller/); assert.match(ecran, /Mes clients/);
});

test("24. journal des mises à jour : entrée « Préparation du lancement » en langage métier", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /Préparation du lancement/.test(x.titre));
  assert.ok(e, "entrée présente");
  assert.deepEqual(e.pages, [{ id: "crm", label: "CRM Clients" }]);
  assert.ok(!/preparationLancement|\.mjs|supabase|policy/i.test(`${e.quoi} ${e.comment}`), "pas de jargon technique");
});

let echecs = 0;
for (const [n, f] of cas) { try { await f(); console.log(`  ✓ ${n}`); } catch (e) { echecs++; console.log(`  ✗ ${n}\n      ${e.message}`); } }
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies (données fictives)`);
process.exit(echecs ? 1 : 0);
