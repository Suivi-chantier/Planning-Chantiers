// Vérifie le lot 2 du projet « Passerelles Invest ↔ Rénovation » (transmission
// d'un bien Invest à la Rénovation) : règles pures (statuts du bien, acquéreur,
// opérations proposées, récapitulatif, budget figé, abandon, bloc Provenance,
// destinataire et plan des notifications à une personne) et garde-fous du code
// (écritures `operations` par le seul module chantiersDonnees.js, tout
// conditionné à l'interrupteur, migration purement additive avec index unique,
// aucune policy ni SECURITY DEFINER, Edge Function et tâche planifiée).
//
// Toutes les personnes, villes, biens et opérations ci-dessous sont des
// exemples issus des tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-passerelles-lot2.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as T from "../src/Passerelles/passerellesTransmission.mjs";
import * as N from "../supabase/functions/_partage/passerellesNotificationsV1.mjs";
import * as A from "../src/Invest/actionBien.mjs";
import { modePasserelles } from "../src/Passerelles/passerellesInvestRenovation.mjs";
import { normaliserReglages, parisVersUtcMs } from "../supabase/functions/_partage/notificationsPushV1.mjs";
import { validerDemandeSendPush } from "../supabase/functions/_partage/pushRegles.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = async (nom, f) => { await f(); n++; console.log("ok -", nom); };

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const BIEN = { id: "b-1", adresse: "1 rue Fictive", code_postal: "00100", ville: "Villefictive-sur-Rivière", statut: "Offre acceptée", prix_travaux: 50000, conseiller_profero: "Conseiller A" };
const U = (id, o = {}) => ({ id, nom: `Personne ${id}`, email: `${id}@exemple.test`, role: "admin", actif: true, branches: ["renovation"], auth_id: `auth-${id}`, ...o });
const UUID = (c) => `${c.repeat(8)}-${c.repeat(4)}-${c.repeat(4)}-${c.repeat(4)}-${c.repeat(12)}`;

// ─── 1. Statuts du bien (règle écrite une fois, statutBien.mjs, ré-exportée par actionBien.mjs) ─
const OFFRE = (statut, o = {}) => ({ visite_data: { offre_achat: { statut } }, ...o });
await test("1. transmissible : offre « Acceptée » (carte « Offre d'achat ») ; bien non repris « Offre acceptée » / « En cours d'acquisition »", () => {
  // Nouvelle règle : l'offre acceptée, quel que soit l'avis.
  for (const b of [OFFRE("Acceptée", { statut: "Intéressant" }), OFFRE("acceptee", { statut: "À négocier" }), { statut: "Intéressant", offre_statut: "Acceptée" }]) assert.equal(A.bienTransmissible(b), true, JSON.stringify(b));
  for (const b of [OFFRE("Envoyée", { statut: "Intéressant" }), OFFRE("Refusée", { statut: "Intéressant" }), OFFRE("À préparer"), { statut: "Intéressant" }, { statut: "Pas intéressant" }, {}, null, "Offre acceptée"]) assert.equal(A.bienTransmissible(b), false, JSON.stringify(b));
  // Bien non repris (ancien statut) : casse, accents, apostrophe typographique.
  for (const s of ["Offre acceptée", "offre acceptee", "En cours d'acquisition", "En cours d’acquisition", " EN COURS D'ACQUISITION "]) assert.equal(A.bienTransmissible({ statut: s }), true, s);
  for (const s of ["Offre envoyée", "Visité", "Abandonné", "", null, "Offre refusée"]) assert.equal(A.bienTransmissible({ statut: s }), false, String(s));
  assert.equal(T.bienTransmissible, A.bienTransmissible, "même fonction, pas de copie");
});
await test("2. abandon : « Pas intéressant » (ou ancien « Abandonné »), offre « Refusée » / « Abandonnée » (ou ancien « Offre refusée »), bien archivé ; sinon non", () => {
  assert.equal(A.abandonBien({ statut: "Pas intéressant" }).motif, "abandonne");
  assert.equal(A.abandonBien(OFFRE("Refusée", { statut: "Intéressant" })).motif, "offre_refusee");
  assert.equal(A.abandonBien(OFFRE("Abandonnée", { statut: "À négocier" })).motif, "offre_refusee");
  assert.equal(A.abandonBien({ statut: "Intéressant", offre_statut: "Refusée" }).motif, "offre_refusee", "champ aplati de la tâche planifiée");
  assert.equal(A.abandonBien({ statut: "Intéressant", archive_le: "2026-12-01T10:00:00Z" }).motif, "archive");
  // Biens non repris (anciens statuts).
  assert.equal(A.abandonBien({ statut: "Abandonné" }).motif, "abandonne");
  assert.equal(A.abandonBien({ statut: "Offre refusée" }).motif, "offre_refusee");
  assert.equal(A.abandonBien({ statut: "En cours d'acquisition", archive_le: "2026-12-01T10:00:00Z" }).motif, "archive");
  assert.equal(A.abandonBien({ statut: "Archivé" }).motif, "archive");
  for (const b of [{ statut: "Offre acceptée" }, { statut: "En cours d'acquisition", archive_le: null }, { statut: "Intéressant" }, { statut: "À qualifier" }, OFFRE("Acceptée", { statut: "Intéressant" }), OFFRE("Envoyée", { statut: "À négocier" }), {}, null]) assert.equal(A.abandonBien(b).abandonne, false, JSON.stringify(b));
});

// ─── 2. Acquéreur ────────────────────────────────────────────────────────────
await test("3. acquéreur : pré-sélection seulement s'il y a UNE proposition « offre en cours » (= « retenu »)", () => {
  const p = (client_id, statut, nom) => ({ client_id, statut, client: { id: client_id, nom, prenom: "" } });
  const un = T.acquereursDuBien([p("c1", "offre en cours", "COUPLE A et B"), p("c2", "proposé", "AUTRE"), p("c3", "refusé", "TROISIEME")]);
  assert.equal(un.preselection, "c1");
  assert.equal(un.choix[0].clientId, "c1", "retenu en tête");
  assert.equal(T.acquereursDuBien([p("c1", "retenu", "X")]).preselection, "c1", "« retenu » de la vue Mission = « offre en cours »");
  assert.equal(T.acquereursDuBien([p("c1", "offre en cours", "X"), p("c2", "retenu", "Y")]).preselection, null, "deux retenus : choix obligatoire");
  assert.equal(T.acquereursDuBien([p("c1", "intéressé", "X")]).preselection, null, "aucun retenu : jamais deviné");
  const vide = T.acquereursDuBien([]);
  assert.equal(vide.preselection, null);
  assert.match(vide.raison, /Aucune proposition/);
  assert.equal(T.acquereursDuBien([p("c1", "proposé", "X"), p("c1", "offre en cours", "X")]).choix.length, 1, "une ligne par client");
});

// ─── 3. Opérations proposées ────────────────────────────────────────────────
await test("4. ville / code postal lus dans l'adresse libre ; orthographe proche tolérée", () => {
  assert.deepEqual(T.lireVilleCodePostal("2 rue Exemple 00200, Villeffictive"), { cp: "00200", ville: "Villeffictive" });
  assert.deepEqual(T.lireVilleCodePostal("2 rue Exemple 00200 Villefictive"), { cp: "00200", ville: "Villefictive" });
  assert.equal(T.comparerVilles("Villefictive", "Villeffictive"), "proche", "lettre doublée");
  assert.equal(T.comparerVilles("Villefictive", "Vilefictive"), "proche");
  assert.equal(T.comparerVilles("Villefictive-sur-Rivière", "villefictive sur riviere"), "meme", "accents, tirets, casse");
  assert.equal(T.comparerVilles("Villefictive", "Autreville"), null);
  assert.equal(T.comparerVilles("", "X"), null);
});
await test("5. classement : même CP / ville en tête, choix manuel ; opération liée à un autre bien non proposable ; archivée écartée", () => {
  const operations = [
    { id: "o1", nom: "Zeta", adresse: "9 avenue Fictive 00999, Lointaine" },
    { id: "o2", nom: "Villeffictive", adresse: "1 rue Fictive 00100, Villeffictive-sur-Rivière" },
    { id: "o3", nom: "Alpha", adresse: "Villefictive sur Riviere" },
    { id: "o4", nom: "Liée ailleurs", adresse: "00100 Villefictive-sur-Rivière" },
    { id: "o5", nom: "Archivée", adresse: "00100", archive_le: "2026-01-01" },
  ];
  const r = T.classerOperations({ bien: BIEN, operations, liens: [{ id: "o4", invest_bien_id: "b-autre" }] });
  assert.deepEqual(r.map((x) => x.operation.id), ["o2", "o3", "o1", "o4"]);
  assert.match(r[0].indice, /même code postal/);
  assert.equal(r.find((x) => x.operation.id === "o4").proposable, false);
  assert.match(r.find((x) => x.operation.id === "o4").raison, /autre bien/);
  assert.equal(T.classerOperations({ bien: BIEN, operations, liens: [{ id: "o4", invest_bien_id: "b-1" }] }).find((x) => x.operation.id === "o4").proposable, true, "lié au MÊME bien : pas un autre bien");
});

// ─── 4. Ce qui est écrit ────────────────────────────────────────────────────
await test("6. opération à créer : nom et adresse du bien, client Rénovation, AUCUN chargé d'affaires (Q7 : sans chantier)", () => {
  const o = T.operationACreer({ bien: BIEN, clientRenovationId: "r-1", id: "op_1" });
  assert.deepEqual(o, { id: "op_1", nom: "Villefictive-sur-Rivière", adresse: "1 rue Fictive 00100, Villefictive-sur-Rivière", couleur: "#888888", client_id: "r-1", charge_affaires_id: null, charge_affaires_nom: null });
  assert.ok(!("statut" in o) && !("chantiers" in o));
  const c = T.champsLienInvest({ bienId: "b-1", acquereurId: "c1", auteur: "Conseiller A", le: "2026-12-09T10:00:00Z", budget: 50000 });
  assert.deepEqual(Object.keys(c), [...T.COLONNES_LIEN_INVEST]);
  assert.equal(T.champsLienInvest({ bienId: "b", budget: null }).invest_budget_transmis, null, "budget vide : null, jamais 0");
});
await test("7. budget transmis = prix_travaux, sinon visite_data.finance.budget_travaux_ttc (même règle que la vue Mission) ; vide = « budget non renseigné »", () => {
  assert.equal(T.budgetInvest(BIEN), 50000);
  assert.equal(T.budgetInvest({ visite_data: { finance: { budget_travaux_ttc: "12 345" } } }), 12345);
  assert.equal(T.budgetInvest({}), null);
  assert.equal(T.libelleBudget(null), "budget non renseigné");
  assert.match(lire("src/Passerelles/passerellesTransmission.mjs"), /return resumeBien\(bien \|\| \{\}\)\.travaux;/, "réutilise resumeBien, pas de copie");
});

// ─── 5. Récapitulatif et contrôle ───────────────────────────────────────────
await test("8. récapitulatif : tout doit être choisi ; deuxième transmission, opération liée ailleurs, statut non transmissible refusés", () => {
  const base = { bien: BIEN, acquereur: { clientId: "c1", nom: "COUPLE A et B" }, clientRenovation: { id: "r-1" }, libelleClientRenovation: "Fiche R", mode: "creer" };
  const ok = T.recapTransmission(base);
  assert.equal(ok.ok, true, ok.erreurs.join(" | "));
  assert.deepEqual(ok.lignes.map((l) => l[0]), ["Bien", "Acquéreur", "Client Rénovation", "Opération", "Budget transmis"]);
  assert.match(ok.lignes[4][1], /50/);
  assert.match(T.recapTransmission({ ...base, bien: { ...BIEN, prix_travaux: null } }).lignes[4][1], /budget non renseigné/);
  assert.equal(T.recapTransmission({ ...base, lienExistant: { id: "o" } }).ok, false);
  assert.equal(T.recapTransmission({ ...base, acquereur: null }).ok, false);
  assert.equal(T.recapTransmission({ ...base, clientRenovation: null }).ok, false);
  assert.equal(T.recapTransmission({ ...base, mode: null }).ok, false);
  assert.equal(T.recapTransmission({ ...base, mode: "rattacher" }).ok, false, "opération à choisir");
  const liee = T.recapTransmission({ ...base, mode: "rattacher", operation: { id: "o4", nom: "Liée" }, liens: [{ id: "o4", invest_bien_id: "b-autre" }] });
  assert.equal(liee.ok, false);
  assert.ok(liee.erreurs.some((e) => /déjà liée à un autre bien/.test(e)));
  const ratt = T.recapTransmission({ ...base, mode: "rattacher", operation: { id: "o2", nom: "Existante" }, liens: [] });
  assert.equal(ratt.ok, true);
  assert.match(ratt.lignes[3][1], /inchangés/);
  assert.equal(T.recapTransmission({ ...base, bien: { ...BIEN, statut: "Visité" } }).ok, false);
});
await test("9. messages : index unique (deuxième transmission) et migration absente reconnus", () => {
  assert.equal(T.estRefusDeuxiemeTransmission({ code: "23505", message: "duplicate key value violates unique constraint \"operations_invest_bien_id_uniq\"" }), true);
  assert.equal(T.estRefusDeuxiemeTransmission({ message: "autre" }), false);
  assert.equal(T.estMigrationAbsente({ code: "42703", message: "column operations.invest_bien_id does not exist" }), true);
  assert.equal(T.estMigrationAbsente({ message: "Could not find the 'invest_bien_id' column of 'operations' in the schema cache", code: "PGRST204" }), true);
  assert.equal(T.estMigrationAbsente({ message: "permission denied" }), false);
});

// ─── 6. Budget figé (Q2) et abandon (Q3) ────────────────────────────────────
await test("10. bandeau budget : seulement si le budget Invest actuel diffère du budget figé ; absence écrite en toutes lettres", () => {
  assert.equal(T.bandeauBudget({ budgetTransmis: 50000, budgetActuel: 50000 }), null);
  assert.equal(T.bandeauBudget({ budgetTransmis: null, budgetActuel: null }), null);
  assert.match(T.bandeauBudget({ budgetTransmis: 50000, budgetActuel: 62000 }).texte, /^budget Invest modifié : 50.000 € → 62.000 €$/);
  assert.match(T.bandeauBudget({ budgetTransmis: null, budgetActuel: 1000 }).texte, /budget non renseigné → 1.000 €/);
  assert.match(T.bandeauBudget({ budgetTransmis: "1000", budgetActuel: null }).texte, /→ budget non renseigné/);
});
await test("11. bandeau abandon (calculé à la lecture) et plan de la tâche planifiée : nouveaux abandons, déjà notifiés, à oublier", () => {
  assert.equal(T.bandeauAbandon({ statut: "Offre acceptée" }), null);
  assert.match(T.bandeauAbandon({ statut: "Abandonné" }).texte, /Le bien a été abandonné côté Invest/);
  assert.match(T.bandeauAbandon({ statut: "Abandonné" }).texte, /Marquer perdu/);
  assert.match(T.bandeauAbandon({ statut: "Pas intéressant" }).texte, /Le bien a été abandonné côté Invest \(bien jugé « Pas intéressant »\)/);
  assert.match(T.bandeauAbandon(OFFRE("Refusée", { statut: "Intéressant" })).texte, /offre refusée/);
  assert.equal(T.bandeauAbandon(OFFRE("Acceptée", { statut: "Intéressant" })), null);
  const operations = [
    { id: "o1", nom: "A", invest_bien_id: "b1" }, { id: "o2", nom: "B", invest_bien_id: "b2" },
    { id: "o3", nom: "C", invest_bien_id: "b3" }, { id: "o4", nom: "D", invest_bien_id: "b4" }, { id: "o5", nom: "E", invest_bien_id: "b9" },
  ];
  const biens = [{ id: "b1", statut: "Abandonné" }, { id: "b2", statut: "Offre refusée" }, { id: "b3", statut: "En cours d'acquisition" }, { id: "b4", statut: "Offre acceptée", archive_le: "2026-12-01" }];
  const p = T.planAbandons({ operations, biens, etats: [{ cle_objet: "o2:b2" }, { cle_objet: "o3:b3" }], cle: N.cleEtatAbandon });
  assert.deepEqual(p.aNotifier.map((x) => [x.operation.id, x.abandon.motif]), [["o1", "abandonne"], ["o4", "archive"]]);
  assert.deepEqual(p.aOublier, ["o3:b3"], "bien redevenu actif : un nouvel abandon sera renotifié");
  assert.deepEqual(p.biensIllisibles, ["o5"]);
});

// ─── 7. Bloc Provenance ─────────────────────────────────────────────────────
await test("12. bloc Provenance : dates inconnues « non renseignée », suivi illisible « non lisible », bloc dégradé sans bien", () => {
  const lien = { invest_bien_id: "b-1", invest_client_id: "c1", invest_transmis_le: "2026-12-09T10:00:00Z", invest_transmis_par: "Conseiller A", invest_budget_transmis: 40000 };
  const b = T.blocProvenance({ lien, bien: BIEN, acquisition: { compromis_signe_le: "2027-01-15" }, acquereur: { nom: "COUPLE A et B" } });
  assert.equal(b.lisible, true);
  assert.equal(b.transmis, "Transmis à la Rénovation le 09/12/2026 par Conseiller A");
  assert.deepEqual(b.dates.map((d) => [d.label, d.valeur]), [["Offre acceptée", "non renseignée"], ["Compromis", "15/01/2027"], ["Acte prévu", "non renseignée"], ["Remise des clés", "non renseignée"], ["Mise en location visée", "non renseignée"]]);
  assert.match(b.budget.bandeau.texte, /40.000 € → 50.000 €/);
  assert.deepEqual(b.interlocuteurs, [["Conseiller Invest", "Conseiller A"], ["Acquéreur", "COUPLE A et B"]]);
  assert.equal(b.bien.photo, null);
  assert.ok(T.blocProvenance({ lien, bien: BIEN, acquisitionLisible: false }).dates.every((d) => d.valeur === "non lisible"));
  const d = T.blocProvenance({ lien, bien: null });
  assert.equal(d.lisible, false);
  assert.equal(d.texteDegrade, "Provenance Invest : transmis le 09/12/2026 par Conseiller A ; détails réservés à l'équipe Invest.");
});
await test("13. badge « Transmis par Invest » : opération transmise ET sans chargé d'affaires (règle existante chargeAffairesEffectif)", () => {
  assert.equal(T.afficherBadgeTransmis({ id: "o" }, { invest_bien_id: "b" }), true);
  assert.equal(T.afficherBadgeTransmis({ id: "o", charge_affaires_id: "u1" }, { invest_bien_id: "b" }), false);
  assert.equal(T.afficherBadgeTransmis({ id: "o" }, null), false);
});

// ─── 8. Destinataire et envoi à une personne ────────────────────────────────
await test("14. interrupteur côté serveur : position identique à modePasserelles() du lot 1 sur toutes les valeurs", () => {
  for (const v of [null, undefined, "", "x", 1, [], {}, { actif: true }, { actif: "true" }, { actif: false }, { mode: "coupe" }, { mode: "admin" }, { mode: "tous" }, { mode: "inconnu", actif: true }, { mode: null, actif: true }]) {
    assert.equal(N.positionPasserelles(v), modePasserelles(v), JSON.stringify(v));
  }
});
await test("15. destinataire (Q1) : chargé d'affaires → responsable → « sans destinataire » ; ouvrier, inactif, sans compte écartés et dits", () => {
  const ca = U(UUID("a")), resp = U(UUID("b"), { role: "conducteur" });
  const utilisateurs = [ca, resp];
  const reg = { mode: "tous", responsable_transmissions_id: resp.id };
  let d = N.destinataireNotification({ operation: { charge_affaires_id: ca.id }, interrupteur: reg, utilisateurs });
  assert.equal(d.source, "charge_affaires");
  d = N.destinataireNotification({ operation: {}, interrupteur: reg, utilisateurs });
  assert.equal(d.source, "responsable");
  d = N.destinataireNotification({ operation: {}, interrupteur: { mode: "tous" }, utilisateurs });
  assert.equal(d.ok, false);
  assert.equal(d.message, "transmission sans destinataire : à désigner dans les Réglages.");
  d = N.destinataireNotification({ operation: { charge_affaires_id: ca.id }, interrupteur: reg, utilisateurs: [{ ...ca, auth_id: null }, resp] });
  assert.equal(d.source, "responsable", "chargé d'affaires sans compte : le responsable prend le relais");
  assert.match(d.ecartes[0].raison, /aucun compte/);
  d = N.destinataireNotification({ operation: { charge_affaires_id: ca.id }, interrupteur: { mode: "tous" }, utilisateurs: [{ ...ca, actif: false }] });
  assert.equal(d.ok, false);
  assert.match(d.message, /compte inactif/);
  assert.equal(N.raisonNonJoignable(U("x", { role: "ouvrier" })), "ouvrier (jamais de notification)");
  assert.equal(N.raisonNonJoignable(U("x", { branches: ["invest"] })), "pas rattaché à la Rénovation");
  assert.equal(N.destinataireNotification({ operation: { charge_affaires_id: ca.id }, interrupteur: { mode: "coupe" }, utilisateurs }).bloque, "coupe");
  d = N.destinataireNotification({ operation: {}, interrupteur: { mode: "admin", responsable_transmissions_id: resp.id }, utilisateurs });
  assert.equal(d.ok, false, "Admins seulement (tests) : un non-admin n'est jamais notifié");
  assert.match(d.message, /réservé aux administrateurs/);
  assert.equal(N.aucunDestinataireDesigne({ operation: {}, interrupteur: {} }), true);
  assert.equal(N.aucunDestinataireDesigne({ operation: { charge_affaires_id: "x" }, interrupteur: {} }), false);
});
await test("16. responsables proposables (Réglages) : actifs, Rénovation, jamais ouvrier", () => {
  const l = N.responsablesProposables([U("1", { nom: "Zoé" }), U("2", { nom: "Alain" }), U("3", { role: "ouvrier" }), U("4", { actif: false }), U("5", { branches: ["invest"] }), U("6", { branches: [] })]);
  assert.deepEqual(l.map((u) => u.id), ["2", "6", "1"]);
});
await test("17. envoi à une personne : mêmes règles que le catalogue (interrupteur général, silence, préférence, déjà notifié)", () => {
  const reglages = normaliserReglages({ actif: true });
  const lundi10h = parisVersUtcMs(2026, 12, 7, 10, 0), lundi22h = parisVersUtcMs(2026, 12, 7, 22, 0);
  const base = { reglages, type: "P1", utilisateur: { auth_id: "a1" }, nbAppareils: 1, maintenantMs: lundi10h, vapidConfiguree: true };
  assert.deepEqual(N.planifierEnvoiPersonne(base).ligne, { user_id: "a1", push_statut: "a_envoyer", push_prevu_le: null });
  assert.equal(N.planifierEnvoiPersonne({ ...base, reglages: normaliserReglages(null) }).bloque_par, "interrupteur_coupe");
  assert.equal(N.planifierEnvoiPersonne({ ...base, reglages: normaliserReglages(null) }).ligne, null, "interrupteur général coupé : rien d'écrit");
  assert.equal(N.planifierEnvoiPersonne({ ...base, maintenantMs: lundi22h }).ligne.push_statut, "reporte");
  assert.equal(N.planifierEnvoiPersonne({ ...base, preferences: { P1: false } }).ligne.push_statut, "desactive");
  assert.equal(N.planifierEnvoiPersonne({ ...base, nbAppareils: 0 }).ligne.push_statut, "aucun_appareil");
  assert.equal(N.planifierEnvoiPersonne({ ...base, deja: true }).bloque_par, "deja_notifie");
  assert.equal(N.planifierEnvoiPersonne({ ...base, type: "C1" }).ok, false, "types du catalogue : par rôle, pas ici");
});
await test("18. contenus : une notification P1 par opération, P2 par opération et motif ; lien interne vers Opérations", () => {
  const c = N.contenuTransmission({ operation: { id: "op_1", nom: "Villefictive" }, bienLibelle: "1 rue Fictive, Villefictive", transmisPar: "Conseiller A" });
  assert.equal(c.cle_regroupement, "P1:op_1");
  assert.equal(c.lien, "/?page=operations");
  assert.match(c.texte, /Chargé d'affaires à désigner/);
  const a = N.contenuAbandon({ operation: { id: "op_1", nom: "V" }, motif: "archive", libelleMotif: "bien archivé" });
  assert.equal(a.cle_regroupement, "P2:op_1:archive");
  assert.match(a.texte, /Rien n'a été modifié côté Rénovation/);
});
await test("19. demandes reçues par send-push : modes, validation, transmission récente seulement", () => {
  assert.deepEqual(validerDemandeSendPush({ mode: "personne" }), { ok: true, mode: "personne", serveur: true });
  assert.deepEqual(validerDemandeSendPush({ mode: "transmission_invest" }), { ok: true, mode: "transmission_invest", serveur: false });
  const ok = N.validerDemandePersonne({ type: "P2", utilisateur_id: UUID("c"), titre: "T", texte: "x", lien: "/?page=operations", cle_regroupement: "P2:o:a" });
  assert.equal(ok.ok, true);
  for (const mauvais of [{ type: "C1" }, { type: "P1", utilisateur_id: "pas-un-id" }, { type: "P1", utilisateur_id: UUID("c"), titre: "T", lien: "https://ailleurs.test", cle_regroupement: "k" }, { type: "P1", utilisateur_id: UUID("c"), titre: "T" }]) {
    assert.equal(N.validerDemandePersonne(mauvais).ok, false, JSON.stringify(mauvais));
  }
  assert.equal(N.validerDemandeTransmission({}).ok, false);
  const t0 = Date.parse("2026-12-09T10:00:00Z");
  assert.equal(N.transmissionRecente("2026-12-09T10:00:00Z", t0 + 5 * 60000), true);
  assert.equal(N.transmissionRecente("2026-12-09T10:00:00Z", t0 + 31 * 60000), false);
  assert.equal(N.transmissionRecente(null, t0), false);
});
await test("20. message après transmission : jamais de silence (Edge Function pas encore déployée comprise)", () => {
  assert.match(N.messageNotification({ erreur: "Mode d'envoi inconnu." }), /pas encore été mis à jour/);
  assert.match(N.messageNotification({ reponse: { ok: true, sans_destinataire: true, message: "transmission sans destinataire : à désigner dans les Réglages." } }), /sans destinataire/);
  assert.match(N.messageNotification({ reponse: { ok: true, bloque_par: "interrupteur_coupe", destinataire: "P" } }), /interrupteur général/);
  assert.match(N.messageNotification({ reponse: { ok: true, push_statut: "reporte", destinataire: "P", source: "chargé d'affaires de l'opération" } }), /reporté/);
  assert.match(N.messageNotification({ reponse: { ok: true, push_statut: "envoye", destinataire: "P" } }), /envoyée sur téléphone : P/);
});

// ─── 9. Garde-fous du code ──────────────────────────────────────────────────
function fichiers(dir) {
  const out = [];
  for (const nom of readdirSync(join(racine, dir))) {
    const rel = `${dir}/${nom}`;
    if (statSync(join(racine, rel)).isDirectory()) out.push(...fichiers(rel));
    else if (/\.(js|jsx|mjs)$/.test(nom)) out.push(rel);
  }
  return out;
}
const SRC = fichiers("src");
const LOT2 = ["src/Passerelles/passerellesTransmission.mjs", "src/Passerelles/passerellesTransmission.js", "src/Passerelles/passerellesNotifications.js", "src/Passerelles/transmissionDonnees.js", "src/Passerelles/TransmissionBienRenovation.jsx", "src/Passerelles/ProvenanceInvestOperation.jsx"];

await test("21. écritures `operations` : uniquement chantiersDonnees.js ; le lien n'écrit QUE les colonnes invest_*, sans écraser un lien", () => {
  const ecrit = /from\(\s*["'`]operations["'`]\s*\)\s*\.\s*(insert|update|upsert|delete)\s*\(/;
  assert.deepEqual(SRC.filter((f) => f !== "src/Renovation/chantiersDonnees.js" && ecrit.test(sansCommentaires(lire(f)))), []);
  const cd = sansCommentaires(lire("src/Renovation/chantiersDonnees.js"));
  assert.match(cd, /const CHAMPS_LIEN_INVEST = \["invest_bien_id", "invest_client_id", "invest_transmis_le", "invest_transmis_par", "invest_budget_transmis"\];/);
  assert.match(cd, /CHAMPS_LIEN_INVEST\.forEach\(\(k\) => \{ if \(k in \(champs \|\| \{\}\)\) propre\[k\] = champs\[k\] \?\? null; \}\);/);
  assert.match(cd, /\.update\(propre\)\.eq\("id", id\)\.is\("invest_bien_id", null\)/, "un lien existant n'est jamais écrasé");
  const cols = cd.match(/const COLS_OPERATION = "([^"]*)"/)[1];
  assert.ok(!/invest_/.test(cols), "COLS_OPERATION sans colonnes invest_* : l'existant marche sans la migration");
  assert.ok(!/invest_/.test(lire("src/Renovation/chantiersTables.mjs")), "sauverOperations ne connaît pas les colonnes invest_*");
  const tout = LOT2.map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/from\(\s*["'`](operations|chantiers|clients)["'`]\s*\)/.test(tout), "aucun accès direct aux tables Rénovation");
  assert.ok(!/sauverChantiers|setChantiers|saveConfig|modifierOperationCommercial|journaliserStatut/.test(tout), "aucun chantier, client ni chargé d'affaires modifié");
});
await test("22. Invest en lecture seule ; ni ProGBat, ni invest_dossier_etapes, ni access.js", () => {
  const tout = [...LOT2, "api/_cron/cron-passerelles-abandons.js", "supabase/functions/_partage/passerellesNotificationsV1.mjs"].map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/from\(\s*["'`]invest_[a-z_]+["'`]\s*\)\s*\.\s*(insert|update|upsert|delete)/.test(tout));
  assert.ok(!/invest_dossier_etapes|progbat/i.test(tout));
  assert.ok(!/from\s+["'](\.\.\/)+access(\.js)?["']/.test(tout));
  assert.ok(!/\.insert\(|\.delete\(/.test(LOT2.map((f) => sansCommentaires(lire(f))).join("\n")), "le front du lot 2 n'ajoute ni ne supprime aucune ligne directement");
});
await test("23. interrupteur coupé : bouton, badge, bloc et lectures non montés ; aucune requête nouvelle", () => {
  const tr = sansCommentaires(lire("src/Passerelles/TransmissionBienRenovation.jsx"));
  assert.match(tr, /const actif = usePasserellesActives\(profil\);\s*if \(!actif \|\| !bien\?\.id\) return null;/);
  const biens = sansCommentaires(lire("src/Invest/Biens.jsx"));
  assert.equal((biens.match(/<TransmissionBienRenovation /g) || []).length, 1);
  const ops = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(ops, /const passerellesActives = usePasserellesActives\(profil\);\s*const liensInvest = useLiensInvestOperations\(passerellesActives\);/);
  assert.match(ops, /\{passerellesActives && afficherBadgeTransmis\(op, liensInvest\.parOperation\.get\(String\(op\.id\)\)\) && <BadgeTransmisInvest\/>\}/);
  assert.match(ops, /\{passerellesActives && liensInvest\.parOperation\.get\(String\(op\.id\)\) && \(\s*<ProvenanceInvestOperation /);
  const don = sansCommentaires(lire("src/Passerelles/transmissionDonnees.js"));
  assert.match(don, /if \(!actif\) \{ setEtat\(\{ parOperation: new Map\(\), erreur: null, charge: false \}\); return undefined; \}/, "coupé : aucune lecture des liens");
  for (const comp of ["ProvenanceInvestOperation", "TransmissionBienRenovation"]) {
    const usages = SRC.filter((f) => new RegExp(`<${comp}\\b`).test(sansCommentaires(lire(f))));
    assert.equal(usages.length, 1, `${comp} monté à un seul endroit`);
  }
  const reg = sansCommentaires(lire("src/Passerelles/ReglagesPasserellesAdmin.jsx"));
  assert.match(reg, /responsablesProposables\(/, "choix du responsable : règle unique");
  assert.match(reg, /enregistrerInterrupteurPasserelles\(\{ mode: etat\.mode, responsableTransmissionsId: id \|\| null/);
});
await test("24. migration : purement additive, FK ON DELETE SET NULL, index unique, types P1 / P2 ; aucun droit touché", () => {
  const noms = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_passerelles_transmission_invest\.sql$/.test(f));
  assert.equal(noms.length, 1);
  assert.ok(noms[0] > "20261209144601_", "horodatage postérieur au lot 1");
  const sql = lire(`supabase/migrations/${noms[0]}`).replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(sql, /add column if not exists invest_bien_id uuid\s+references public\.invest_biens\(id\) on delete set null;/);
  assert.match(sql, /add column if not exists invest_client_id uuid\s+references public\.invest_clients\(id\) on delete set null;/);
  for (const c of ["invest_transmis_le timestamptz", "invest_transmis_par text", "invest_budget_transmis numeric"]) assert.match(sql, new RegExp(`add column if not exists ${c};`));
  assert.match(sql, /create unique index if not exists operations_invest_bien_id_uniq\s+on public\.operations \(invest_bien_id\)\s+where invest_bien_id is not null;/);
  const avant = ["c1", "c2", "c3", "c4", "c5", "f1", "f2", "d1", "d2", "d3", "d4", "s1", "s2"];
  const codes = (re) => sql.match(re)[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  assert.deepEqual(codes(/add constraint notifications_type_check\s+check \(type in \(([^)]*)\)\)/), [...avant, "p1", "p2", "test"]);
  assert.deepEqual(codes(/add constraint notifications_etat_type_check\s+check \(type in \(([^)]*)\)\)/), [...avant, "p1", "p2"]);
  assert.deepEqual([...N.CODES_PASSERELLES].map((c) => c.toLowerCase()), ["p1", "p2"]);
  const reste = sql.replace(/on delete set null/g, "").replace(/drop constraint if exists notifications(_etat)?_type_check/g, "");
  assert.ok(!/\bdrop\b|\bdelete\b|\btruncate\b|\bupdate\b|\binsert\b|\bpolicy\b|\bgrant\b|\brevoke\b|security\s+definer|create\s+(or\s+replace\s+)?function|create table|not null default|\brole\b|cron\.schedule/.test(reste), "rien d'autre que créer / élargir");
  const alters = sql.match(/alter table [^\s]+/g) || [];
  assert.ok(alters.every((a) => /public\.(operations|notifications|notifications_etat)$/.test(a)), alters.join(", "));
  assert.match(lire("supabase/migrations/README.md"), /20261209153404_passerelles_transmission_invest\.sql` — appliquée le 09\/12\/2026/);
  assert.match(lire("sql/202612_passerelles_transmission_invest_rollback.sql"), /drop index if exists public\.operations_invest_bien_id_uniq/);
});
await test("25. send-push : « transmission_invest » identifie l'appelant AVANT toute lecture, le serveur choisit le destinataire ; « personne » derrière le secret serveur", () => {
  const envoi = sansCommentaires(lire("supabase/functions/send-push/index.ts"));
  const bloc = envoi.slice(envoi.indexOf("async function modeTransmissionInvest"), envoi.indexOf("async function modeTest"));
  const iQui = bloc.indexOf("identifierAppelant(req)"), iRefus = bloc.indexOf("if (!qui.ok) return qui.reponse"), iOp = bloc.indexOf('.from("operations")');
  assert.ok(iQui > 0 && iQui < iRefus && iRefus < iOp, "appelant contrôlé avant lecture");
  assert.match(bloc, /transmissionRecente\(op\.invest_transmis_le, Date\.now\(\)\)/);
  assert.match(bloc, /destinataireNotification\(\{ operation: op, interrupteur: cfg\?\.value \?\? null, utilisateurs \}\)/, "le navigateur ne choisit jamais le destinataire");
  assert.ok(!/corps\??\.(utilisateur_id|user_id)/.test(bloc));
  const porte = envoi.slice(envoi.indexOf("Deno.serve("));
  assert.ok(porte.indexOf("estAppelServeur(req)") < porte.indexOf('demande.mode === "personne"'), "mode personne : secret serveur d'abord");
  assert.match(envoi, /onConflict: "user_id,type,cle_regroupement", ignoreDuplicates: true \}\)\s*\.select/);
  assert.equal((envoi.match(/webpush\.sendNotification\(/g) || []).length, 1, "un seul point d'envoi");
  assert.match(lire("supabase/functions/_partage/utilisateursPush.ts"), /select\("id, email, nom, role, actif, branches"\)/);
});
await test("26. tâche planifiée : dispatcher, interrupteur lu d'abord, écritures = notifications_etat seulement ; ≤ 12 fonctions Vercel", () => {
  const disp = lire("api/cron-dispatcher.js");
  assert.match(disp, /require\("\.\/_cron\/cron-passerelles-abandons\.js"\)/);
  assert.match(disp, /passerelles_abandons: \{\s*fenetre: \(t\) =>/);
  const job = sansCommentaires(lire("api/_cron/cron-passerelles-abandons.js"));
  assert.ok(job.indexOf('lireInterrupteurPasserelles(interrupteur).mode === "coupe"') < job.indexOf('.from("operations")'), "coupé : aucune autre lecture");
  const ecritures = job.match(/\.from\([^)]*\)\.(upsert|insert|update|delete)\(/g) || [];
  assert.ok(ecritures.length === 2 && ecritures.every((e) => /TABLE_ETAT/.test(e)), ecritures.join(" | "));
  assert.match(job, /appelerSendPush\(\{ mode: "personne"/);
  assert.match(job, /if \(simulation \|\| !dest\.ok\)/);
  assert.match(job, /select\("id, adresse, ville, statut, archive_le, offre_statut:visite_data->offre_achat->>statut"\)/, "la tâche planifiée lit le statut de la carte « Offre d'achat » (abandon sur offre refusée)");
  const fonctions = readdirSync(join(racine, "api")).filter((f) => !f.startsWith("_") && f.endsWith(".js"));
  assert.ok(fonctions.length <= 11, `${fonctions.length} fonctions Vercel (aucune ajoutée)`);
});
await test("27. modules purs : ni base, ni horloge ; façades .js", () => {
  for (const f of ["src/Passerelles/passerellesTransmission.mjs", "supabase/functions/_partage/passerellesNotificationsV1.mjs"]) {
    const pur = sansCommentaires(lire(f)).replace(/^import [^\n]*\n/gm, "");
    assert.ok(!/supabase|Date\.now|new Date\(|fetch\(/.test(pur), f);
  }
  assert.match(lire("src/Passerelles/passerellesTransmission.js"), /export \* from "\.\/passerellesTransmission\.mjs";/);
  assert.match(lire("src/Passerelles/passerellesNotifications.js"), /export \* from "\.\.\/\.\.\/supabase\/functions\/_partage\/passerellesNotificationsV1\.mjs";/);
});
await test("28. journal des mises à jour : entrée en langage métier, interrupteur mentionné", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Passerelles Invest ↔ Rénovation : transmettre un bien acheté à la Rénovation \(désactivé par défaut\)/);
  assert.match(j, /interrupteur « Passerelles Invest »/);
});

console.log(`${n} tests passés`);
