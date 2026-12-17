// Vérifie la tâche 4 du projet « relances-cycle-vie-responsables » :
// notification sur téléphone (et dans la cloche) en plus de l'e-mail de
// relance, au responsable Devis / Facturation / Phasage.
//   - nouveau type R1 « Relances du cycle de vie » dans le catalogue existant
//     (aucun second moteur), à cible « personne » : pas de rôle, jamais par le
//     mode « serveur » (rôles), seulement par le mode « personne » de send-push ;
//   - mode « personne » : interrupteur général, interrupteur du type R1,
//     préférence personnelle, plage de silence (report), jamais d'ouvrier ;
//   - UNE notification par personne et par passage, qui liste les chantiers ;
//     lien = fiche chantier (un seul chantier) ou page Opérations ;
//   - seulement pour les relances dont l'e-mail est parti ; e-mail en échec =
//     rien ; notification en échec = e-mail conservé, aucune exception ;
//   - interrupteur des relances éteint = ni e-mail ni notification ;
//   - écrans (Réglages › Notifications, profil), migration (contrôle de type
//     élargi seulement), journal des MAJ.
// Aucun réseau, aucune base, aucun envoi : exemples issus des tests, données
// fictives (base simulée en mémoire, send-push simulé).
//   node scripts/verif-relances-notification.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  TYPE_NOTIFICATION_RELANCES, notificationsRelancesEnvoyees, lireReglagesRelances, planifierRelances,
} from "../src/Renovation/relancesCycleVie.mjs";
import {
  CATALOGUE, CODES_TYPES, CODES_TYPES_PERSONNE, TYPE_RELANCES_CYCLE_VIE, typeDuCatalogue, estTypePersonne,
  normaliserReglages, validerContenu, planifierEnvoi, typesRecevables, validerPreferences, decisionRattrapage,
  parisVersUtcMs, lienVersNavigation,
} from "../supabase/functions/_partage/notificationsPushV1.mjs";
import {
  CODES_PASSERELLES, CODES_PERSONNE, planifierEnvoiPersonne, validerDemandePersonne,
} from "../supabase/functions/_partage/passerellesNotificationsV1.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");
const require = createRequire(import.meta.url);

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const ID_DEVIS = "11111111-1111-4111-8111-111111111111";
const ID_FACTU = "22222222-2222-4222-8222-222222222222";
const ID_PHASAGE = "33333333-3333-4333-8333-333333333333";
const ID_OUVRIER = "44444444-4444-4444-8444-444444444444";
const UTILISATEURS = [
  { id: ID_DEVIS, nom: "Devis Fictif", email: "devis@exemple.fr", actif: true, role: "admin" },
  { id: ID_FACTU, nom: "Factu Fictive", email: "factu@exemple.fr", actif: true, role: "comptable" },
  { id: ID_PHASAGE, nom: "Phasage Fictif", email: "phasage@exemple.fr", actif: true, role: "admin" },
  { id: ID_OUVRIER, nom: "Ouvrier Fictif", email: "ouvrier@exemple.fr", actif: true, role: "ouvrier" },
];
const RESP = { devis: ID_DEVIS, facturation: ID_FACTU, phasage: ID_PHASAGE };
const ALLUME = (types = {}) => normaliserReglages({ actif: true, types });
const MARDI_10H = parisVersUtcMs(2026, 11, 24, 10, 0);
const MARDI_22H = parisVersUtcMs(2026, 11, 24, 22, 0);
const JOUR = "2026-11-24";

await test("1. type R1 dans le catalogue existant : à une personne, sans rôle, jamais ouvrier", () => {
  assert.equal(TYPE_RELANCES_CYCLE_VIE, "R1");
  assert.equal(TYPE_NOTIFICATION_RELANCES, TYPE_RELANCES_CYCLE_VIE, "même code côté relances et côté moteur");
  const t = typeDuCatalogue("R1");
  assert.ok(t, "R1 au catalogue");
  assert.equal(t.push, true);
  assert.equal(t.cible, "personne");
  assert.deepEqual([...t.roles], []);
  assert.match(t.libelle, /Relances du cycle de vie/);
  assert.equal(CODES_TYPES.filter((c) => c === "R1").length, 1);
  assert.deepEqual([...CODES_TYPES_PERSONNE], ["R1"]);
  assert.ok(estTypePersonne("R1") && !estTypePersonne("C1"));
  assert.ok(CATALOGUE.every((x) => !x.roles.includes("ouvrier")));
  // Réglages : absent → actif par défaut (sous l'interrupteur général), aucun rôle même forcé en base.
  assert.deepEqual(normaliserReglages({ actif: true, types: {} }).types.R1, { actif: true, roles: [] });
  const force = ALLUME({ R1: { actif: true, roles: ["admin", "ouvrier"] } });
  assert.deepEqual(force.types.R1.roles, []);
  assert.ok(force.avertissements.some((a) => /^R1 :/.test(a)));
  // Jamais par le mode « serveur » (rôles) : refusé, et sans rôle rien ne serait écrit.
  const v = validerContenu({ type: "R1", titre: "x", texte: "y", lien: "/" });
  assert.equal(v.ok, false);
  assert.match(v.erreur, /mode « personne »/);
  const p = planifierEnvoi({ reglages: ALLUME(), type: "R1", utilisateurs: [{ auth_id: "a", role: "admin", actif: true }], maintenantMs: MARDI_10H, vapidConfiguree: true });
  assert.equal(p.lignes.length, 0);
  assert.equal(p.resume.bloque_par, "aucun_role");
  // Profil : proposé à tout compte bureau (chacun peut être désigné responsable), jamais à un ouvrier.
  for (const role of ["admin", "conducteur", "comptable", "commercial"]) assert.ok(typesRecevables({ reglages: ALLUME(), role }).includes("R1"), role);
  assert.ok(!typesRecevables({ reglages: ALLUME(), role: "ouvrier" }).includes("R1"));
  assert.ok(!typesRecevables({ reglages: ALLUME({ R1: { actif: false } }), role: "admin" }).includes("R1"), "type coupé : plus proposé");
  assert.deepEqual(validerPreferences({ types: { R1: false } }), { ok: true, types: { R1: false } });
  // Rattrapage d'un push reporté : revérifie l'interrupteur du type.
  assert.equal(decisionRattrapage({ reglages: ALLUME({ R1: { actif: false } }), type: "R1", prefActive: true, nbAppareils: 1, vapidConfiguree: true, maintenantMs: MARDI_10H }).push_statut, "annule");
  assert.equal(decisionRattrapage({ reglages: ALLUME(), type: "R1", prefActive: true, nbAppareils: 1, vapidConfiguree: true, maintenantMs: MARDI_10H }).push_statut, "a_envoyer");
});

await test("2. mode « personne » : interrupteur général, type, préférence, silence, ouvrier", () => {
  assert.deepEqual([...CODES_PASSERELLES], ["P1", "P2"], "Passerelles inchangées");
  assert.deepEqual([...CODES_PERSONNE], ["P1", "P2", "R1"]);
  const d = validerDemandePersonne({ type: "R1", utilisateur_id: ID_FACTU, titre: "2 relances du cycle de vie", texte: "…", lien: "/?page=operations", cle_regroupement: "R1:2026-11-24:abc" });
  assert.equal(d.ok, true);
  assert.equal(validerDemandePersonne({ type: "C1", utilisateur_id: ID_FACTU, titre: "x", lien: "/", cle_regroupement: "k" }).ok, false, "un type à rôles n'est pas accepté");
  const u = { auth_id: "auth-f", role: "comptable" };
  const base = { type: "R1", utilisateur: u, nbAppareils: 1, maintenantMs: MARDI_10H, vapidConfiguree: true };
  assert.equal(planifierEnvoiPersonne({ ...base, reglages: ALLUME() }).ligne.push_statut, "a_envoyer");
  assert.equal(planifierEnvoiPersonne({ ...base, reglages: normaliserReglages({ actif: false }) }).bloque_par, "interrupteur_coupe");
  const coupe = planifierEnvoiPersonne({ ...base, reglages: ALLUME({ R1: { actif: false } }) });
  assert.equal(coupe.bloque_par, "type_desactive");
  assert.equal(coupe.ligne, null, "type coupé : rien d'écrit");
  assert.equal(planifierEnvoiPersonne({ ...base, reglages: ALLUME(), preferences: { R1: false } }).ligne.push_statut, "desactive", "préférence coupée : cloche seulement");
  const nuit = planifierEnvoiPersonne({ ...base, reglages: ALLUME(), maintenantMs: MARDI_22H });
  assert.equal(nuit.ligne.push_statut, "reporte");
  assert.equal(nuit.ligne.push_prevu_le, parisVersUtcMs(2026, 11, 25, 7, 0), "reporté au matin");
  assert.equal(planifierEnvoiPersonne({ ...base, reglages: ALLUME(), deja: true }).bloque_par, "deja_notifie");
  const ouv = planifierEnvoiPersonne({ ...base, utilisateur: { auth_id: "auth-o", role: "ouvrier" }, reglages: ALLUME() });
  assert.equal(ouv.bloque_par, "ouvrier");
  assert.equal(ouv.ligne, null, "jamais d'ouvrier");
  // P1 / P2 : comportement d'avant (pas d'interrupteur de type au catalogue).
  assert.equal(planifierEnvoiPersonne({ ...base, type: "P1", reglages: ALLUME() }).ligne.push_statut, "a_envoyer");
});

await test("3. contenu groupé : une notification par personne, liste des chantiers, lien, clé", () => {
  const envoyees = [
    { destinataireId: ID_FACTU, destinataireNom: "Factu Fictive", chantierId: "c2", chantierNom: "Chantier B", type: "acompte", periode: 1 },
    { destinataireId: ID_DEVIS, destinataireNom: "Devis Fictif", chantierId: "c1", chantierNom: "Chantier A", type: "devis", periode: 0 },
    { destinataireId: ID_FACTU, destinataireNom: "Factu Fictive", chantierId: "c1", chantierNom: "Chantier A", type: "acompte_non_facture", periode: 0 },
    { destinataireId: null, chantierId: "c3", chantierNom: "Sans responsable", type: "devis", periode: 0 },
  ];
  const notifs = notificationsRelancesEnvoyees({ envoyees, todayISO: JOUR });
  assert.equal(notifs.length, 2, "une par personne ; sans identifiant : rien");
  const f = notifs.find((x) => x.utilisateur_id === ID_FACTU);
  assert.equal(f.type, "R1");
  assert.equal(f.nb, 2);
  assert.equal(f.titre, "2 relances du cycle de vie");
  assert.equal(f.texte, "2 relances envoyées par e-mail : Chantier A (facture d'acompte non émise), Chantier B (facture d'acompte non réglée).");
  assert.equal(f.lien, "/?page=operations", "plusieurs chantiers : page Opérations");
  assert.deepEqual(lienVersNavigation(f.lien), { page: "operations", chantier: null });
  const d = notifs.find((x) => x.utilisateur_id === ID_DEVIS);
  assert.equal(d.titre, "Relance : devis non signé");
  assert.equal(d.texte, "1 relance envoyée par e-mail : Chantier A (devis non signé).");
  assert.equal(d.lien, "/?page=chantiers&chantier=c1", "un seul chantier : sa fiche");
  assert.deepEqual(lienVersNavigation(d.lien), { page: "chantiers", chantier: "c1" });
  // Deux relances du même chantier : toujours la fiche.
  const meme = notificationsRelancesEnvoyees({ todayISO: JOUR, envoyees: [
    { destinataireId: ID_FACTU, chantierId: "c1", chantierNom: "Chantier A", type: "acompte", periode: 0 },
    { destinataireId: ID_FACTU, chantierId: "c1", chantierNom: "Chantier A", type: "solde_non_emis", periode: 0 },
  ] });
  assert.equal(meme[0].lien, "/?page=chantiers&chantier=c1");
  // Clé : stable pour la même liste, différente pour une autre liste ou un autre jour ; acceptée par send-push.
  const encore = notificationsRelancesEnvoyees({ envoyees: [...envoyees].reverse(), todayISO: JOUR });
  assert.equal(encore.find((x) => x.utilisateur_id === ID_FACTU).cle_regroupement, f.cle_regroupement);
  assert.match(f.cle_regroupement, /^R1:2026-11-24:[0-9a-f]{8}$/);
  assert.notEqual(notificationsRelancesEnvoyees({ envoyees: envoyees.slice(0, 1), todayISO: JOUR })[0].cle_regroupement, f.cle_regroupement);
  assert.notEqual(notificationsRelancesEnvoyees({ envoyees, todayISO: "2026-11-25" }).find((x) => x.utilisateur_id === ID_FACTU).cle_regroupement, f.cle_regroupement);
  for (const x of notifs) {
    assert.equal(validerDemandePersonne({ type: x.type, utilisateur_id: x.utilisateur_id, titre: x.titre, texte: x.texte, lien: x.lien, cle_regroupement: x.cle_regroupement }).ok, true);
  }
  // Longue liste : texte borné (1000 caractères), le reste compté.
  const beaucoup = Array.from({ length: 80 }, (_, i) => ({ destinataireId: ID_FACTU, chantierId: `c${i}`, chantierNom: `Chantier fictif au nom assez long n° ${String(i).padStart(2, "0")}`, type: "acompte", periode: 0 }));
  const [long] = notificationsRelancesEnvoyees({ envoyees: beaucoup, todayISO: JOUR });
  assert.ok(long.texte.length <= 1000, String(long.texte.length));
  assert.match(long.texte, /… et \d+ autres\.$/);
  assert.equal(long.titre, "80 relances du cycle de vie");
  assert.deepEqual(notificationsRelancesEnvoyees({ envoyees: [], todayISO: JOUR }), []);
  // Le plan fournit l'identifiant du responsable.
  const plan = planifierRelances({
    dossiers: [{ chantierId: "c1", chantierNom: "Chantier A", devis: { reference: "2026-11-10" } }],
    reglages: lireReglagesRelances({ actif: true, responsables: RESP }), todayISO: JOUR, utilisateurs: UTILISATEURS,
  });
  assert.equal(plan.aEnvoyer[0].destinataireId, ID_DEVIS);
});

// ── Tâche planifiée sur une base simulée ───────────────────────────────────
function base(value, { responsables = RESP } = {}) {
  const chantier = (id, nom) => ({ id, operation_id: "op", nom, statut: "a_l_etude", charge_affaires_id: "ca" });
  const tables = {
    planning_config: value === undefined ? [] : [{ key: "relances_cycle_vie", value: value && { ...value, responsables } }],
    chantiers: [chantier("c1", "Chantier A"), chantier("c2", "Chantier B")],
    operations: [{ id: "op", nom: "Opération fictive" }],
    chantier_cycle_vie: ["c1", "c2"].map((c) => ({ chantier_id: c, etape_id: "devis_envoye", etat: { fait: true, date: "2026-11-10T09:00:00Z" } })),
    phasages: [], chantier_factures_reglements: [], chantier_projets: [], profero_projets: [],
    chantier_factures_client: ["c1", "c2"].map((c, i) => ({ id: `f${i}`, chantier_id: c, progbat_type: "advance", montant_ttc: 100, date_facture: "2026-11-10", progbat_bill_id: 9 + i, numero: `FA-${i}` })),
    utilisateurs: UTILISATEURS, relances_cycle_vie: [],
  };
  const lus = [];
  const from = (table) => {
    const q = { action: "select", valeurs: null, filtres: [], plage: null };
    const exec = () => {
      lus.push(table);
      const lignes = tables[table] || (tables[table] = []);
      if (q.action === "insert") { lignes.push({ ...q.valeurs }); return { data: { id: lignes.length }, error: null }; }
      const ok = lignes.filter((l) => q.filtres.every(([c, v]) => String(l[c]) === String(v)));
      if (q.action === "update") { ok.forEach((l) => Object.assign(l, q.valeurs)); return { data: ok, error: null }; }
      return { data: q.plage ? ok.slice(q.plage[0], q.plage[1] + 1) : ok, error: null };
    };
    const api = {
      select: () => api, eq: (c, v) => { q.filtres.push([c, v]); return api; }, in: () => api,
      match: (o) => { Object.entries(o).forEach(([c, v]) => q.filtres.push([c, v])); return api; },
      range: (a, b) => { q.plage = [a, b]; return api; },
      order: () => api,
      insert: (v) => { q.action = "insert"; q.valeurs = v; return api; },
      update: (v) => { q.action = "update"; q.valeurs = v; return api; },
      maybeSingle: async () => { const r = exec(); return { ...r, data: Array.isArray(r.data) ? (r.data[0] || null) : r.data }; },
      then: (ok, ko) => Promise.resolve(exec()).then(ok, ko),
    };
    return api;
  };
  return { from, lus, tables };
}
const { runRelancesCycleVie } = require("../api/_cron/cron-relances-cycle-vie.js");
const ALLUMEES = { actif: true, delai_jours: 7 };
const pushSimule = () => {
  const appels = [];
  const fn = async (corps) => { appels.push(corps); return { ok: true, ecrites_en_boite: 1, push_statut: "envoye" }; };
  return { appels, fn };
};

await test("4. tâche planifiée : une notification groupée par responsable, mode « personne »", async () => {
  const db = base(ALLUMEES);
  const mails = [];
  const push = pushSimule();
  const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async (req, to, subject) => { mails.push({ to, subject }); return { ok: true }; }, push.fn);
  assert.equal(r.envoyees, 4, "2 devis + 2 acomptes");
  assert.equal(push.appels.length, 2, "une notification par personne, pas une par relance");
  for (const c of push.appels) {
    assert.equal(c.mode, "personne");
    assert.equal(c.type, "R1");
    assert.equal(validerDemandePersonne(c).ok, true, "demande acceptée par send-push");
  }
  const parId = Object.fromEntries(push.appels.map((c) => [c.utilisateur_id, c]));
  assert.deepEqual(Object.keys(parId).sort(), [ID_DEVIS, ID_FACTU].sort());
  assert.equal(parId[ID_DEVIS].texte, "2 relances envoyées par e-mail : Chantier A (devis non signé), Chantier B (devis non signé).");
  assert.equal(parId[ID_FACTU].texte, "2 relances envoyées par e-mail : Chantier A (facture d'acompte non réglée), Chantier B (facture d'acompte non réglée).");
  assert.equal(parId[ID_FACTU].lien, "/?page=operations");
  assert.equal(r.notifications.a_notifier, 2);
  assert.equal(r.notifications.ecrites_en_boite, 2);
  assert.equal(r.notifications.echecs, 0);
  // Passage suivant le même jour : relances déjà envoyées → ni e-mail ni notification.
  const r2 = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async () => { mails.push({}); return { ok: true }; }, push.fn);
  assert.equal(r2.envoyees, 0);
  assert.equal(mails.length, 4);
  assert.equal(push.appels.length, 2, "aucun doublon avec l'e-mail");
});

await test("5. e-mail en échec : pas de notification pour cette relance", async () => {
  const db = base(ALLUMEES);
  const push = pushSimule();
  // L'e-mail du chantier B échoue (devis et acompte).
  const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async (req, to, subject) => ({ ok: !/Chantier B/.test(subject), status: 500, data: { error: "refusé" } }), push.fn);
  assert.equal(r.envoyees, 2);
  assert.equal(r.echecs, 2);
  assert.equal(push.appels.length, 2);
  for (const c of push.appels) {
    assert.ok(!/Chantier B/.test(c.texte), "rien sur la relance dont l'e-mail a échoué");
    assert.match(c.texte, /^1 relance envoyée par e-mail : Chantier A/);
    assert.equal(c.lien, "/?page=chantiers&chantier=c1");
  }
  // Tous les e-mails en échec : aucune notification.
  const db2 = base(ALLUMEES);
  const push2 = pushSimule();
  const r2 = await runRelancesCycleVie({}, db2, { dateIso: JOUR }, async () => { throw new Error("service e-mail indisponible"); }, push2.fn);
  assert.equal(r2.envoyees, 0);
  assert.equal(push2.appels.length, 0);
  assert.equal(r2.notifications.a_notifier, 0);
});

await test("6. interrupteur des relances éteint : ni e-mail ni notification", async () => {
  for (const v of [undefined, { actif: false, delai_jours: 7 }]) {
    const db = base(v);
    const push = pushSimule();
    let mails = 0;
    const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async () => { mails++; return { ok: true }; }, push.fn);
    assert.equal(r.actif, false);
    assert.equal(mails, 0);
    assert.equal(push.appels.length, 0);
    assert.deepEqual(db.lus, ["planning_config"], "rien d'autre n'est lu");
  }
});

await test("7. notification en échec : l'e-mail reste envoyé, échec tracé, aucune exception", async () => {
  const db = base(ALLUMEES);
  let appels = 0;
  const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async () => ({ ok: true }), async () => { appels++; throw new Error("send-push a répondu 500 : indisponible"); });
  assert.equal(appels, 2);
  assert.equal(r.envoyees, 4);
  assert.ok(db.tables.relances_cycle_vie.every((l) => l.statut === "envoyee"), "journal des relances : envoyée");
  assert.equal(r.notifications.echecs, 2);
  assert.ok(r.notifications.detail.every((d) => /send-push a répondu 500/.test(d.error)));
  // send-push bloque (interrupteur général coupé, type coupé…) : compté, rien ne casse.
  const db2 = base(ALLUMEES);
  const r2 = await runRelancesCycleVie({}, db2, { dateIso: JOUR }, async () => ({ ok: true }), async () => ({ ok: true, ecrites_en_boite: 0, bloque_par: "type_desactive" }));
  assert.equal(r2.envoyees, 4);
  assert.equal(r2.notifications.bloquees, 2);
  // Sans 5e paramètre (production) : appel réel de send-push ; sans configuration, échec tracé sans exception.
  const db3 = base(ALLUMEES);
  const ancienUrl = process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_URL;
  const r3 = await runRelancesCycleVie({}, db3, { dateIso: JOUR }, async () => ({ ok: true }));
  if (ancienUrl !== undefined) process.env.VITE_SUPABASE_URL = ancienUrl;
  assert.equal(r3.envoyees, 4);
  assert.equal(r3.notifications.echecs, 2);
});

await test("8. jamais d'ouvrier : responsable ouvrier = relance impossible, ni e-mail ni notification", async () => {
  const db = base(ALLUMEES, { responsables: { devis: ID_OUVRIER, facturation: ID_OUVRIER, phasage: ID_OUVRIER } });
  const push = pushSimule();
  let mails = 0;
  const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async () => { mails++; return { ok: true }; }, push.fn);
  assert.equal(mails, 0);
  assert.equal(push.appels.length, 0);
  assert.ok(r.par_statut.impossible >= 4);
  // send-push refuse aussi un ouvrier (mode « personne »), avant tout envoi.
  const fn = sansCommentaires(lire("supabase/functions/send-push/index.ts"));
  assert.match(fn, /async function modePersonne[\s\S]*?String\(u\.role\)\.toLowerCase\(\) === "ouvrier"[\s\S]*?409/);
});

await test("9. branchements : send-push, écrans, migration, journal des MAJ, vérification", () => {
  const fn = sansCommentaires(lire("supabase/functions/send-push/index.ts"));
  assert.match(fn, /if \(demande\.mode === "personne"\) return await modePersonne\(admin, corps\)/);
  assert.match(fn, /planifierEnvoiPersonne\(\{/, "même moteur que les Passerelles, aucun second moteur");
  const boite = sansCommentaires(lire("supabase/functions/notifications-boite/index.ts"));
  assert.match(boite, /recevables: typesRecevables\(\{ reglages, role \}\)/, "profil : liste issue du catalogue");
  const reg = lire("src/Renovation/ReglagesNotificationsAdmin.jsx");
  assert.match(reg, /t\.cible === "personne"/);
  assert.match(reg, /Réglages › Relances/);
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /mode: "personne"/);
  assert.ok(cron.indexOf("if (!reglages.actif)") < cron.indexOf("await notifierRelancesEnvoyees(R"), "interrupteur lu avant");
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_notification_relances_cycle_vie\.sql$/.test(f));
  assert.ok(nom, "migration versionnée");
  const sql = sansCommentaires(lire(`supabase/migrations/${nom}`)).toLowerCase();
  const m = sql.match(/add constraint notifications_type_check\s+check \(type in \(([^)]*)\)\)/);
  assert.ok(m, "contrôle de type recréé");
  const acceptes = m[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  for (const c of [...CODES_TYPES, "P1", "P2", "test"]) assert.ok(acceptes.includes(c.toLowerCase()), `${c} accepté par la base`);
  assert.equal((sql.match(/drop constraint/g) || []).length, 1);
  assert.ok(!/create table|create policy|drop policy|grant|security definer|create (or replace )?function|delete from|update public|truncate|drop table|planning_config/.test(sql), "contrôle élargi, rien d'autre");
  const rb = lire("sql/202612_notification_relances_cycle_vie_rollback.sql").toLowerCase();
  assert.match(rb, /delete from public\.notifications where type = 'r1'/);
  assert.match(lire("supabase/migrations/README.md"), /_notification_relances_cycle_vie\.sql`/);
  const journal = lire("src/Renovation/journalMaj.js");
  // parmi les 8 premières entrées (d'autres mises à jour du jour, plus ou moins longues, peuvent passer devant)
  const debut = journal.indexOf("export const JOURNAL_MAJ = [");
  const tete = journal.slice(debut).split(/\n  \{\n    date:/).slice(0, 9).join("\n");
  assert.match(tete, /Relances du cycle de vie : une notification sur le téléphone/, "entrée en tête du journal des MAJ");
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-relances-notification\.mjs/);
});

console.log(`\n${n} vérifications de la notification des relances passées.`);
