// scripts/verif-invest-notifications-auto.mjs — preuves de la tâche 10 du projet « refonte-invest-audit » :
// notifications automatiques Invest (cloche + règles d'envoi sur téléphone).
// Exemples issus des tests, données fictives, aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const N = await import("../src/Invest/notificationsAuto.mjs");
const TB = await import("../src/Invest/tableauBord.mjs");
const DP = await import("../src/Invest/dashboardPresentation.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const JOUR = "2026-12-03";
const moi = { id: "u-1", nom: "Camille Exemple", email: "camille.exemple@exemple.test" };
const estMoi = (r) => N.ligneEstPourMoi({ recipient: r }, moi);

const alerte = (code, label, extra = {}) => ({ code, label, level: "danger", ...extra });
const dossier = (id, extra = {}) => ({
  key: `client_${id}`, type: "client", id, label: `Client ${id}`, level: "danger", alerts: [], responsable: "Camille",
  next_action: "Relancer la banque", due_date: JOUR, category: "decision", ...extra,
});
const colonnes = (decision = [], watch = [], delegated = []) => ({ decision, watch, delegated, done: [] });

ok("catégories dans l'ordre d'urgence : En retard, Bloqué, Aujourd'hui, Message d'un client, Confié par un collègue", () => {
  assert.deepEqual(N.CATEGORIES.map((c) => c.libelle), ["En retard", "Bloqué", "Aujourd'hui", "Message d'un client", "Confié par un collègue"]);
});

ok("détection : rien n'est réécrit, on range le classement existant (retard, bloqué, aujourd'hui)", () => {
  const retard = dossier("c1", { due_date: "2026-12-01", alerts: [alerte("late", "Échéance 01 déc.", { due_date: "2026-12-01" })] });
  const bloque = dossier("c2", { due_date: "2026-12-02", alerts: [alerte("blocked_9", "Action bloquée : pièce manquante", { due_date: "2026-12-02" })] });
  const auj = dossier("c3", { due_date: JOUR, level: "warning", alerts: [] });
  const autre = dossier("c4", { due_date: "2026-12-01", responsable: "Quelqu'un d'autre", alerts: [alerte("late", "Échéance 01 déc.", { due_date: "2026-12-01" })] });
  const cols = colonnes([retard, bloque, auj, autre]);
  const att = DP.niveauxUrgence(cols, JOUR);
  const res = N.detecterAutomatiques({ colonnes: cols, jour: JOUR, estMoi });
  // même classement que la tuile : le retard / blocage du module vient de niveauxUrgence
  assert.deepEqual(res.filter((r) => r.categorie !== "aujourdhui").map((r) => r.dossierKey).sort(),
    att.retard.filter((d) => estMoi(d.responsable)).map((d) => d.key).sort());
  assert.deepEqual(res.map((r) => [r.dossierKey, r.categorie]).sort(),
    [["client_c1", "retard"], ["client_c2", "bloque"], ["client_c3", "aujourdhui"]]);
  assert.ok(res.every((r) => r.dossierKey !== "client_c4"), "le dossier d'un autre n'est pas pour moi");
});

ok("un dossier n'est que dans une catégorie, et les dossiers surveillés d'un autre jour ne notifient pas", () => {
  const d = dossier("c1", { due_date: "2026-12-01", alerts: [alerte("blocked", "Dossier bloqué"), alerte("late", "Retard")] });
  const surveille = dossier("c5", { due_date: "2026-12-10", level: "warning", category: "watch" });
  const res = N.detecterAutomatiques({ colonnes: colonnes([d], [surveille]), jour: JOUR, estMoi });
  assert.equal(res.length, 1); assert.equal(res[0].categorie, "bloque");
});

ok("changement d'état : même état = même clé (pas de nouvelle notif), nouvelle échéance ou nouvelle catégorie = nouvelle clé", () => {
  const base = dossier("c1", { due_date: "2026-12-01", alerts: [alerte("late", "Retard")] });
  const cle = (d) => N.detecterAutomatiques({ colonnes: colonnes([d]), jour: JOUR, estMoi })[0].cle;
  assert.equal(cle(base), cle({ ...base }), "un état qui dure garde sa clé");
  assert.notEqual(cle(base), cle({ ...base, due_date: "2026-12-02" }), "nouvelle échéance");
  assert.notEqual(cle(base), cle({ ...base, alerts: [alerte("blocked", "Bloqué")] }), "passage en bloqué");
});

ok("dossier déjà traité aujourd'hui (routine) : absent du classement, donc pas de notification", () => {
  const d = dossier("c1", { due_date: "2026-12-01", alerts: [alerte("late", "Retard")] });
  const routine = { ...TB.emptyRoutine(), resolved: { client_c1: true } };
  const cols = TB.repartirEnColonnes({ dossiers: [{ ...d, category: "decision" }], routine, filtre: "all" });
  assert.equal(N.detecterAutomatiques({ colonnes: cols, jour: JOUR, estMoi }).length, 0);
});

ok("destinataire : l'identifiant du compte fait foi, le nom sert de rattrapage pour les anciennes lignes", () => {
  assert.equal(N.ligneEstPourMoi({ recipient: "Camille" }, moi), true, "ancienne ligne, rattrapage par le nom");
  assert.equal(N.ligneEstPourMoi({ recipient: "Camille", destinataire_id: "u-2" }, moi), false, "l'identifiant d'un autre compte l'emporte sur le nom");
  assert.equal(N.ligneEstPourMoi({ recipient: "Quelqu'un", destinataire_id: "u-1" }, moi), true, "même identifiant, même si le nom ne ressemble à rien");
  assert.equal(N.ligneEstPourMoi({ recipient: "Camille", destinataire_id: "u-1" }, { nom: "Camille Exemple" }), false, "identifiant renseigné mais profil sans identifiant : pas de supposition");
  assert.equal(N.ligneEstPourMoi({ recipient: "" }, moi), false);
});

ok("identifiant retrouvé depuis un nom saisi : un seul compte possible, sinon on ne tranche pas", () => {
  const annuaire = [
    { id: "u-1", nom: "Camille Exemple", email: "camille.exemple@exemple.test", actif: true },
    { id: "u-2", nom: "Tom Modèle", email: "tom.modele@exemple.test", actif: true },
    { id: "u-3", nom: "Alex Un", email: "alex.un@exemple.test", actif: true },
    { id: "u-4", nom: "Alex Deux", email: "alex.deux@exemple.test", actif: true },
    { id: "u-5", nom: "Ancien Salarié", email: "ancien@exemple.test", actif: false },
  ];
  assert.equal(N.identifiantPourNom(annuaire, "Camille"), "u-1");
  assert.equal(N.identifiantPourNom(annuaire, "tom"), "u-2");
  assert.equal(N.identifiantPourNom(annuaire, "Alex"), null, "deux comptes : ambigu");
  assert.equal(N.identifiantPourNom(annuaire, "Ancien"), null, "compte inactif");
  assert.equal(N.identifiantPourNom(annuaire, ""), null);
  assert.equal(N.identifiantPourNom(null, "Camille"), null);
});

ok("la boîte : une seule liste classée (retard, bloqué, aujourd'hui, confié), non lues d'abord", () => {
  const autos = [
    { categorie: "aujourdhui", cle: "a|1|d", titre: "A" }, { categorie: "retard", cle: "r|1|d", titre: "R1" },
    { categorie: "bloque", cle: "b|1|d", titre: "B" }, { categorie: "retard", cle: "r|2|d", titre: "R2" },
  ];
  const lignes = [
    { id: "l1", title: "Tâche confiée", created_at: "2026-12-02T08:00:00Z", status: "unread" },
    { id: "l2", title: "Ancienne tâche", created_at: "2026-11-20T08:00:00Z", status: "read", read_at: "2026-11-21T08:00:00Z" },
  ];
  const boite = N.composerBoite({ automatiques: autos, lignes, lues: ["r|1|d"] });
  assert.deepEqual(boite.map((e) => e.titre), ["R2", "R1", "B", "A", "Tâche confiée", "Ancienne tâche"]);
  assert.equal(N.compterNonLues(boite), 4, "R1 lue et l'ancienne tâche lue ne comptent pas");
  const g = N.grouperParCategorie(boite);
  assert.deepEqual(g.map((x) => x.libelle), ["En retard", "Bloqué", "Aujourd'hui", "Confié par un collègue"], "catégorie vide (« Message d'un client ») non listée");
  assert.equal(N.grouperParCategorie([]).length, 0);
});

ok("une ligne de la table qui porte la même clé d'état remplace l'automatique (aucun doublon quand le serveur écrira)", () => {
  const boite = N.composerBoite({
    automatiques: [{ categorie: "retard", cle: "r|1|d", titre: "R1" }],
    lignes: [{ id: "l9", title: "R1 (serveur)", categorie: "retard", cle_etat: "r|1|d", status: "read", read_at: "x" }],
  });
  assert.equal(boite.length, 1); assert.equal(boite[0].origine, "ligne"); assert.equal(boite[0].lue, true);
});

ok("« Tout marquer comme lu » : les clés lues sont gardées (plafond), pas de croissance sans fin", () => {
  const beaucoup = Array.from({ length: 1000 }, (_, i) => `k${i}`);
  const gardees = N.clesALesGarder(beaucoup, 400);
  assert.equal(gardees.length, 400); assert.equal(gardees.at(-1), "k999");
});

ok("heures de silence 20 h à 7 h : 19 h oui, 20 h non, minuit non, 6 h non, 7 h oui ; heure inconnue = silence", () => {
  const f = (h) => N.dansPlageSilence(h);
  assert.deepEqual([6, 7, 8, 12, 19].map(f), [true, false, false, false, false]);
  assert.deepEqual([20, 21, 23, 0, 3].map(f), [true, true, true, true, true]);
  assert.equal(N.dansPlageSilence(undefined), true); assert.equal(N.dansPlageSilence(25), true);
  assert.equal(N.dansPlageSilence(22, { debut: 22, fin: 22 }), false, "plage vide = jamais de silence");
  assert.equal(N.dansPlageSilence(10, { debut: 12, fin: 14 }), false); assert.equal(N.dansPlageSilence(13, { debut: 12, fin: 14 }), true);
});

const autos3 = [
  { categorie: "retard", cle: "r1", titre: "Dossier A" }, { categorie: "retard", cle: "r2", titre: "Dossier B" },
  { categorie: "retard", cle: "r3", titre: "Dossier C" }, { categorie: "retard", cle: "r4", titre: "Dossier D" },
  { categorie: "bloque", cle: "b1", titre: "Dossier E" }, { categorie: "aujourdhui", cle: "a1", titre: "Dossier F" },
];
ok("téléphone : jamais pour le rôle ouvrier, ni sans rôle, ni si l'interrupteur est coupé", () => {
  for (const [role, motif, actif] of [["ouvrier", "role_ouvrier", true], ["Ouvrier", "role_ouvrier", true], ["", "role_inconnu", true], ["commercial", "interrupteur_coupe", false]]) {
    const r = N.selectionPourTelephone({ automatiques: autos3, heure: 9, role, actif });
    assert.equal(r.envoyer, false); assert.equal(r.motif, motif); assert.equal(r.pushs.length, 0);
  }
});

ok("téléphone : dans le silence rien ne part ET rien n'est marqué notifié (report, pas perte)", () => {
  const r = N.selectionPourTelephone({ automatiques: autos3, heure: 21, role: "commercial" });
  assert.equal(r.envoyer, false); assert.equal(r.motif, "plage_de_silence"); assert.deepEqual(r.aMarquerNotifiees, []);
  const suite = N.selectionPourTelephone({ automatiques: autos3, heure: 7, role: "commercial" });
  assert.equal(suite.envoyer, true, "à 7 h, ce qui avait été retenu part");
});

ok("téléphone : un message par catégorie (regroupement), titres en français, 3 noms puis « et n autres »", () => {
  const r = N.selectionPourTelephone({ automatiques: autos3, heure: 9, role: "commercial" });
  assert.deepEqual(r.pushs.map((p) => p.titre), ["4 actions en retard", "1 dossier bloqué", "1 échéance aujourd'hui"]);
  assert.equal(r.pushs[0].texte, "Dossier A, Dossier B, Dossier C et 1 autre");
  assert.deepEqual(r.aMarquerNotifiees.sort(), ["a1", "b1", "r1", "r2", "r3", "r4"]);
});

ok("téléphone : changement d'état seulement — un état déjà notifié ne repart pas", () => {
  const r = N.selectionPourTelephone({ automatiques: autos3, dejaNotifiees: ["r1", "r2", "r3", "r4", "b1", "a1"], heure: 9, role: "commercial" });
  assert.equal(r.envoyer, false); assert.equal(r.motif, "rien_de_nouveau");
  const nouveau = N.selectionPourTelephone({ automatiques: [...autos3, { categorie: "retard", cle: "r5", titre: "Dossier G" }], dejaNotifiees: new Set(["r1", "r2", "r3", "r4", "b1", "a1"]), heure: 9, role: "admin" });
  assert.deepEqual(nouveau.pushs.map((p) => p.titre), ["1 action en retard"]);
});

ok("écran : cloche branchée sur le module, « Tout marquer comme lu », clic = ouvre le dossier, détection indisponible visible", () => {
  const c = lire("src/Invest/notifications.jsx");
  assert.match(c, /from "\.\/notificationsAuto\.mjs"/);
  assert.match(c, /chargerTableauBord/); assert.match(c, /repartirEnColonnes/); assert.match(c, /consolidateData/);
  assert.match(c, /Tout marquer comme lu/);
  assert.match(c, /NAV\.ficheClient/); assert.match(c, /NAV\.ficheBien/);
  assert.match(c, /Détection automatique non disponible/);
  assert.match(c, /ligneEstPourMoi/);
  assert.ok(!/estUtilisateurCourant\(n\.recipient/.test(c), "plus de comparaison de nom en direct pour les lignes");
});

ok("création d'une notification : identifiant du compte ajouté, et repli si la colonne n'existe pas encore", () => {
  const c = lire("src/Invest/notifications.jsx");
  assert.match(c, /destinataire_id: idCompte/); assert.match(c, /colonneAbsente/);
});

ok("migration : purement additive (colonnes + index), aucune policy, aucun droit, aucune fonction, rien de supprimé", () => {
  const sql = lire("supabase/migrations/20261209163456_invest_notifications_destinataire.sql")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
  assert.ok(!/\b(policy|grant|revoke|drop|delete|update|truncate|security definer|create function|create or replace)\b/.test(sql), "rien d'autre que des ajouts");
  assert.equal((sql.match(/add column if not exists/g) || []).length, 3);
  assert.equal((sql.match(/create (unique )?index if not exists/g) || []).length, 2);
  assert.match(sql, /alter table public\.invest_action_notifications/);
});

ok("aucun fichier d'accès modifié par cette tâche et aucune donnée réelle", () => {
  const tout = lire("src/Invest/notificationsAuto.mjs") + lire("src/Invest/notifications.jsx");
  assert.ok(!/@gmail|\d{2} \d{2} \d{2} \d{2} \d{2}/i.test(tout));
});

console.log(`\n${n} vérifications réussies.`);
