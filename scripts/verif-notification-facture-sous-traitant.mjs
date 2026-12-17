#!/usr/bin/env node
// Vérification : notification à l'arrivée d'une facture déposée par un sous-traitant
// (projet docs/projets/espace-sous-traitant-suite.md, tâche 3).
//
// Ce qui est vérifié :
//   1. le type F3 du catalogue existant (aucun nouveau système) : administrateurs seulement,
//      imposé même si un autre rôle est coché en base ; destinataires calculés par le moteur
//      existant (inactifs, ouvriers, hors Rénovation, sans compte écartés ; préférence et
//      plage de silence respectées) ;
//   2. le message : « Nouvelle facture de <sous-traitant> — <chantier> », aucun montant,
//      lien vers Rapprochement factures › À attribuer, accepté tel quel par send-push,
//      une notification par facture ;
//   3. la fonction serveur sous-traitant-depot : notification seulement APRÈS une confirmation
//      réussie d'une facture, jamais bloquante, lecture seule, send-push en mode serveur ;
//   4. la migration (contrôle de type élargi, rien d'autre) et son retour arrière ;
//   5. les écrans (ouverture de l'onglet « À attribuer », Réglages) et le journal des MAJ.
// Exemples issus des tests, données fictives (aucune donnée réelle).
//
//   node scripts/verif-notification-facture-sous-traitant.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATALOGUE, CODES_TYPES, normaliserReglages, planifierEnvoi, validerContenu, lienVersNavigation, typeDuCatalogue,
  validerPreferences, typesRecevables,
} from "../supabase/functions/_partage/notificationsPushV1.mjs";
import {
  TYPE_FACTURE_SOUS_TRAITANT, ONGLET_A_ATTRIBUER, LIEN_A_ATTRIBUER, doitNotifier, corpsNotificationFacture,
  resumeReponseSendPush,
} from "../supabase/functions/sous-traitant-depot/notificationFacture.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
const sansCommentairesSql = (s) => s.replace(/--[^\n]*/g, "");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const UTILISATEURS = [
  { auth_id: "a1", nom: "Admin Un", role: "admin", actif: true, branches: ["renovation", "invest"] },
  { auth_id: "a2", nom: "Admin Deux", role: "admin", actif: true, branches: ["renovation"] },
  { auth_id: "a3", nom: "Admin Inactif", role: "admin", actif: false, branches: ["renovation"] },
  { auth_id: "a4", nom: "Admin Invest", role: "admin", actif: true, branches: ["invest"] },
  { auth_id: null, nom: "Admin Sans Compte", role: "admin", actif: true, branches: ["renovation"] },
  { auth_id: "k1", nom: "Comptable", role: "comptable", actif: true, branches: ["renovation"] },
  { auth_id: "c1", nom: "Conducteur", role: "conducteur", actif: true, branches: ["renovation"] },
  { auth_id: "o1", nom: "Ouvrier", role: "ouvrier", actif: true, branches: ["renovation"] },
];
const MARDI_10H = Date.UTC(2026, 11, 15, 9, 0); // mardi 15/12/2026, 10 h à Paris
const MARDI_22H = Date.UTC(2026, 11, 15, 21, 0); // 22 h à Paris : plage de silence
const ALLUME = (types = {}) => normaliserReglages({ actif: true, types });
const FACTURE = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const DEPOT = "9a7b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";

// ── 1. Type du catalogue existant, administrateurs seulement ────────────────
test("1. F3 dans le catalogue existant : push, administrateurs imposés", () => {
  assert.equal(TYPE_FACTURE_SOUS_TRAITANT, "F3");
  const t = typeDuCatalogue("F3");
  assert.ok(t, "F3 au catalogue");
  assert.equal(t.libelle, "Facture déposée par un sous-traitant");
  assert.equal(t.push, true);
  assert.deepEqual([...t.roles], ["admin"]);
  assert.deepEqual([...t.rolesFixes], ["admin"]);
  assert.match(t.motifRolesFixes, /« À attribuer »/);
  assert.equal(CODES_TYPES.filter((c) => c === "F3").length, 1);
  assert.ok(CATALOGUE.every((x) => !x.roles.includes("ouvrier")));
  // Absent des réglages enregistrés (cas réel au 17/12 : clé sans F3) → actif, admin.
  const r = normaliserReglages({ actif: true, types: { C1: { actif: true, roles: ["admin"] } } });
  assert.deepEqual(r.types.F3, { actif: true, roles: ["admin"] });
  // Un autre rôle coché à la main en base est retiré (avec avertissement visible).
  const force = ALLUME({ F3: { actif: true, roles: ["admin", "comptable", "conducteur"] } });
  assert.deepEqual(force.types.F3.roles, ["admin"]);
  assert.ok(force.avertissements.some((a) => /^F3 :/.test(a)));
  // Préférence personnelle : F3 acceptée par la boîte, proposée aux seuls admins.
  assert.deepEqual(validerPreferences({ types: { F3: false } }), { ok: true, types: { F3: false } });
  assert.ok(typesRecevables({ reglages: ALLUME(), role: "admin" }).includes("F3"));
  for (const role of ["comptable", "conducteur", "ouvrier", "commercial"]) {
    assert.ok(!typesRecevables({ reglages: ALLUME(), role }).includes("F3"), role);
  }
});

test("2. destinataires : administrateurs actifs, Rénovation, avec un compte ; jamais un autre rôle", () => {
  const p = planifierEnvoi({
    reglages: ALLUME({ F3: { actif: true, roles: ["admin", "comptable"] } }), type: "F3", cle: `F3-${FACTURE}`,
    utilisateurs: UTILISATEURS, appareils: { a1: 1, a2: 0, k1: 1, c1: 1, o1: 1 },
    maintenantMs: MARDI_10H, vapidConfiguree: true,
  });
  assert.equal(p.ok, true);
  assert.deepEqual(p.lignes.map((l) => l.user_id).sort(), ["a1", "a2"]);
  assert.deepEqual(p.lignes.map((l) => l.push_statut).sort(), ["a_envoyer", "aucun_appareil"]);
  assert.equal(p.resume.ignores.inactif, 1);
  assert.equal(p.resume.ignores.hors_renovation, 1);
  assert.equal(p.resume.ignores.sans_compte, 1);
  // Préférence coupée → écrite en boîte, sans téléphone ; nuit → reportée au matin.
  const pref = planifierEnvoi({ reglages: ALLUME(), type: "F3", utilisateurs: UTILISATEURS, preferences: { a1: { F3: false } },
    appareils: { a1: 1 }, maintenantMs: MARDI_10H, vapidConfiguree: true });
  assert.equal(pref.lignes.find((l) => l.user_id === "a1").push_statut, "desactive");
  const nuit = planifierEnvoi({ reglages: ALLUME(), type: "F3", utilisateurs: UTILISATEURS, appareils: { a1: 1 },
    maintenantMs: MARDI_22H, vapidConfiguree: true });
  assert.equal(nuit.lignes.find((l) => l.user_id === "a1").push_statut, "reporte");
  // Interrupteur général coupé ou type coupé → rien d'écrit.
  assert.equal(planifierEnvoi({ reglages: normaliserReglages({ actif: false }), type: "F3", utilisateurs: UTILISATEURS,
    maintenantMs: MARDI_10H, vapidConfiguree: true }).lignes.length, 0);
  assert.equal(planifierEnvoi({ reglages: ALLUME({ F3: { actif: false, roles: ["admin"] } }), type: "F3", utilisateurs: UTILISATEURS,
    maintenantMs: MARDI_10H, vapidConfiguree: true }).resume.bloque_par, "type_desactive");
  // Une facture = une notification : déjà notifié → pas de doublon.
  const deja = planifierEnvoi({ reglages: ALLUME(), type: "F3", cle: `F3-${FACTURE}`, utilisateurs: UTILISATEURS,
    dejaNotifies: ["a1", "a2"], maintenantMs: MARDI_10H, vapidConfiguree: true });
  assert.equal(deja.lignes.length, 0);
  assert.equal(deja.resume.doublons, 2);
});

// ── 2. Le message ──────────────────────────────────────────────────────────
test("3. message : texte exact, aucun montant, lien « À attribuer », accepté par send-push", () => {
  const c = corpsNotificationFacture({ sousTraitant: "Entreprise Exemple", chantier: "Chantier Exemple", factureId: FACTURE, depotId: DEPOT });
  assert.equal(c.ok, true);
  assert.deepEqual(c.corps, {
    mode: "serveur",
    type: "F3",
    titre: "Nouvelle facture de Entreprise Exemple — Chantier Exemple",
    texte: "Déposée dans son espace sous-traitant. Montant pas encore lu : à lire et attribuer dans Rapprochement factures › À attribuer.",
    lien: "/?page=rapprochement&onglet=a_attribuer",
    cle_regroupement: `F3-${FACTURE}`,
  });
  assert.ok(!/€|\d/.test(c.corps.titre + c.corps.texte), "aucun montant ni chiffre");
  const v = validerContenu(c.corps);
  assert.equal(v.ok, true, v.erreur);
  assert.equal(v.type, "F3");
  assert.deepEqual(lienVersNavigation(c.corps.lien), { page: "rapprochement", chantier: null });
  assert.equal(new URLSearchParams(c.corps.lien.split("?")[1]).get("onglet"), ONGLET_A_ATTRIBUER);
  assert.equal(LIEN_A_ATTRIBUER, c.corps.lien);
  // Même identifiant d'onglet que l'écran.
  assert.match(lire("src/Renovation/RapprochementFactures.jsx"), /const ONGLET_A_ATTRIBUER = "a_attribuer";/);
});

test("4. message : absences visibles, titre borné, une clé par facture", () => {
  const vide = corpsNotificationFacture({ sousTraitant: "  ", chantier: null, factureId: FACTURE });
  assert.equal(vide.corps.titre, "Nouvelle facture de un sous-traitant — chantier non renseigné");
  const long = corpsNotificationFacture({ sousTraitant: "S".repeat(200), chantier: "C", factureId: FACTURE });
  assert.ok(long.corps.titre.length <= 120 && long.corps.titre.endsWith("…"));
  assert.equal(validerContenu(long.corps).ok, true);
  const sale = corpsNotificationFacture({ sousTraitant: "A\u0000B\nC", chantier: "D", factureId: FACTURE });
  assert.equal(sale.corps.titre, "Nouvelle facture de A B C — D");
  // Sans ligne « À attribuer » lisible : identifiant du dépôt ; sans aucun : refus (journalisé).
  assert.equal(corpsNotificationFacture({ factureId: null, depotId: DEPOT }).corps.cle_regroupement, `F3-${DEPOT}`);
  assert.equal(corpsNotificationFacture({ factureId: "x", depotId: "" }).ok, false);
  const autre = corpsNotificationFacture({ factureId: DEPOT });
  assert.notEqual(autre.corps.cle_regroupement, `F3-${FACTURE}`, "deux factures, deux notifications");
});

test("5. seule une facture confirmée prévient ; journal des réponses de send-push", () => {
  assert.equal(doitNotifier({ confirmation: { ok: true, code: "recu" }, nature: "facture" }), true);
  assert.equal(doitNotifier({ confirmation: { ok: true }, nature: "photo" }), false);
  assert.equal(doitNotifier({ confirmation: { ok: true }, nature: "document" }), false);
  for (const code of ["fichier_non_conforme", "facture_deja_recue", "acces_ferme", "chantier_introuvable"]) {
    assert.equal(doitNotifier({ confirmation: { ok: false, code }, nature: "facture" }), false, code);
  }
  assert.equal(doitNotifier({ confirmation: null, nature: "facture" }), false);
  assert.equal(resumeReponseSendPush(200, { ecrites_en_boite: 2, envoyes: 1, resume: {} }).texte,
    "notification écrite pour 2 administrateur(s), 1 téléphone(s)");
  assert.equal(resumeReponseSendPush(200, { resume: { bloque_par: "interrupteur_coupe" } }).texte, "notification non écrite (interrupteur_coupe)");
  const ko = resumeReponseSendPush(400, { error: "Type de notification inconnu." });
  assert.equal(ko.ok, false);
  assert.match(ko.texte, /400 : Type de notification inconnu\./);
  assert.equal(resumeReponseSendPush(null, null).ok, false);
});

// ── 3. Fonction serveur ────────────────────────────────────────────────────
test("6. sous-traitant-depot : après la confirmation réussie, jamais bloquant", () => {
  const code = sansCommentaires(lire("supabase/functions/sous-traitant-depot/index.ts"));
  const iConf = code.indexOf(`sbService.rpc("sous_traitant_confirmer_depot", {\n      p_depot_id: depot.id`);
  const iRefus = code.indexOf("if (!conf?.ok) {", iConf);
  const iNotif = code.indexOf("if (doitNotifier({ confirmation: conf, nature: depot.nature })) {");
  const iRecu = code.indexOf(`return json({ ok: true, code: "recu"`);
  assert.ok(iConf > 0 && iRefus > iConf && iNotif > iRefus && iRecu > iNotif, "ordre : confirmation, refus, notification, réponse");
  assert.equal(code.split("notifierFactureRecue(").length - 1, 1, "un seul appel");
  assert.match(code, /notifierFactureRecue\(sbService, url, cleService, depot\.id\)/);
  assert.match(code, /runtime\.waitUntil\(envoi\)/);
  assert.ok(!/preparer[\s\S]*notifierFactureRecue[\s\S]*action === "confirmer"/.test(code), "rien au moment de « préparer »");
  assert.match(lire("supabase/config.toml"), /\[functions\.sous-traitant-depot\]\s*\nverify_jwt = true/);
  assert.match(lire("supabase/config.toml"), /\[functions\.send-push\]\s*\nverify_jwt = true/);
});

test("7. notification.ts : lecture seule, send-push en mode serveur, ne lève jamais", () => {
  const brut = lire("supabase/functions/sous-traitant-depot/notification.ts");
  const code = sansCommentaires(brut);
  const tables = [...code.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tables)].sort(), ["chantiers", "fournisseurs", "sous_traitant_depots"]);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(|\.storage\b/.test(code), "aucune écriture, aucune fonction de base, aucun fichier");
  assert.ok(!/montant|ttc|\bht\b/i.test(code), "aucun montant lu");
  assert.match(code, /\.eq\("id", depotId\)\.eq\("nature", "facture"\)\.eq\("statut", "recu"\)/);
  assert.match(code, /fetch\(`\$\{url\}\/functions\/v1\/send-push`/);
  assert.match(code, /Authorization: `Bearer \$\{cleService\}`/);
  assert.match(code, /AbortSignal\.timeout\(DELAI_MS\)/);
  assert.match(code, /corpsNotificationFacture\(/);
  // Tout le corps de la fonction est dans un try / catch qui journalise.
  const corps = code.slice(code.indexOf("export async function notifierFactureRecue"));
  assert.match(corps, /\): Promise<void> \{\s*try \{/);
  assert.match(corps, /\} catch \(err\) \{\s*console\.warn\(/);
  assert.ok(!/throw\b/.test(corps));
  // Module pur : aucun réseau, aucune base, aucune horloge.
  const pur = sansCommentaires(lire("supabase/functions/sous-traitant-depot/notificationFacture.mjs"));
  assert.ok(!/fetch\(|createClient|Date\.now|new Date|Deno\./.test(pur));
});

// ── 4. Migration ───────────────────────────────────────────────────────────
test("8. migration : contrôle de type élargi à F3, rien d'autre ; retour arrière", () => {
  const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_notification_facture_sous_traitant\.sql$/.test(f));
  assert.equal(fichiers.length, 1);
  const sql = sansCommentairesSql(lire(`supabase/migrations/${fichiers[0]}`)).toLowerCase();
  const m = sql.match(/add constraint notifications_type_check\s+check \(type in \(([^)]*)\)\)/);
  assert.ok(m);
  const codes = m[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  const avant = ["c1", "c2", "c3", "c4", "c5", "f1", "f2", "d1", "d2", "d3", "d4", "s1", "s2", "p1", "p2"];
  assert.deepEqual(codes, [...avant, "f3", "test"]);
  // Le catalogue et la base acceptent les mêmes types (P1 / P2 : passerelles, hors catalogue ;
  // R1, ajouté ensuite par *_notification_relances_cycle_vie.sql, vérifié par verif-relances-notification.mjs).
  for (const c of CODES_TYPES.filter((x) => x !== "R1")) assert.ok(codes.includes(c.toLowerCase()), c);
  const reste = sql.replace(/alter table public\.notifications drop constraint if exists notifications_type_check;/, "")
    .replace(/alter table public\.notifications add constraint notifications_type_check\s+check \(type in \([^)]*\)\);/, "");
  assert.equal(reste.trim(), "", "aucune autre instruction");
  assert.ok(!/notifications_etat/.test(sql));
  const rb = lire("sql/202612_notification_facture_sous_traitant_rollback.sql").toLowerCase();
  const mrb = sansCommentairesSql(rb).match(/add constraint notifications_type_check\s+check \(type in \(([^)]*)\)\)/);
  assert.deepEqual(mrb[1].split(",").map((x) => x.trim().replace(/'/g, "")), [...avant, "test"]);
  assert.match(lire("supabase/migrations/README.md"), /_notification_facture_sous_traitant\.sql`/);
});

// ── 5. Écrans et journal ───────────────────────────────────────────────────
test("9. écrans : la notification ouvre « À attribuer » (admin seulement) ; Réglages ; journal", () => {
  const app = sansCommentaires(lire("src/App.jsx"));
  assert.match(app, /if \(cible === "rapprochement" && onglet\) setOngletRapprochementDemande\(/);
  assert.match(app, /ongletDemande=\{ongletRapprochementDemande\}/);
  assert.match(app, /if \(!cible \|\| !canAccess\(role, cible\)\) return;/, "accès à la page toujours vérifié");
  const rf = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(rf, /if \(ongletDemande\?\.onglet === ONGLET_A_ATTRIBUER && estAdmin\) setOngletAccueil\(ONGLET_A_ATTRIBUER\);/);
  assert.match(rf, /const estAdmin = profil\?\.role === "admin";/);
  const reglages = sansCommentaires(lire("src/Renovation/ReglagesNotificationsAdmin.jsx"));
  assert.match(reglages, /t\.motifRolesFixes \|\| "donnée confidentielle"/);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /date: "2026-12-17",\s*type: "nouveaute",\s*titre: "Une notification quand un sous-traitant dépose une facture"/);
});

console.log(`\n${n} vérifications passées (exemples issus des tests, données fictives).`);
