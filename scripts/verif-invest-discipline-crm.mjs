// scripts/verif-invest-discipline-crm.mjs — Tableau de suivi de la discipline
// CRM (tâche 6 du projet docs/projets/crm-rigueur-commerciaux.md) : par
// commercial et par semaine, échanges notés, reports, RDV obtenus,
// consultations d'urgence ; en retard / sans suite aujourd'hui seulement, par
// la même règle que l'écran « À mettre à jour ». Une mesure impossible
// s'affiche « non mesurable », jamais 0. Vue réservée à l'admin, sans toucher
// aux droits.
// Exemples issus des tests, données fictives ; aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const D = await import("../src/Invest/disciplineCrm.mjs");
const S = await import("../src/Invest/prospectionSuivi.mjs");
const JOUR = "2026-12-15";

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

const auto = (donnees) => ({ historique_automatique: true, ...donnees });

ok("vue réservée à l'admin (contrôle à l'affichage)", () => {
  assert.equal(D.peutVoirTableauDiscipline("admin"), true);
  for (const r of ["commercial", "conseiller", "direction", "ouvrier", undefined]) assert.equal(D.peutVoirTableauDiscipline(r), false);
});

ok("semaines : du lundi au dimanche, la plus récente d'abord, numéro ISO", () => {
  const s = D.semainesTableau(JOUR);
  assert.equal(s.length, D.SEMAINES_TABLEAU);
  assert.deepEqual(s[0], { debut: "2026-12-14", fin: "2026-12-20", libelle: "S51 · 14/12 → 20/12", enCours: true });
  assert.equal(s[1].debut, "2026-12-07");
  assert.equal(s[1].enCours, false);
  assert.equal(D.lundiDe("2026-12-20"), "2026-12-14");
  assert.equal(D.lundiDe("2027-01-03"), "2026-12-28");
  assert.equal(D.semainesTableau("2027-01-04")[0].libelle, "S1 · 04/01 → 10/01");
  assert.deepEqual(D.semainesTableau("pas une date"), []);
});

ok("jour d'un horodatage en heure de Paris (23h30 UTC un dimanche = lundi à Paris)", () => {
  assert.equal(D.jourParis("2026-12-13T23:30:00Z"), "2026-12-14");
  assert.equal(D.jourParis("2026-07-05T22:30:00+00:00"), "2026-07-06");
  assert.equal(D.jourParis(""), "");
  assert.equal(D.jourParis("n'importe quoi"), "");
});

ok("échanges notés : saisies à la main (sauf tâche), « Fait » / « Appelé » sauf répondeur", () => {
  const N = D.natureEntree;
  for (const t of ["note", "appel", "email", "whatsapp", "rdv", "relance"]) assert.equal(N({ type_action: t, donnees: { tache_assignee: false } }).echange, true, t);
  assert.equal(N({ type_action: "tache", donnees: { tache_assignee: true } }).echange, false);
  assert.equal(N({ type_action: "conversion", donnees: null }).echange, false);
  assert.equal(N({ type_action: "création", donnees: auto({ creation_prospect: true }) }).echange, false);
  assert.equal(N({ type_action: "attribution", donnees: auto({ attribution: true }) }).echange, false);
  // « Fait » de la remise à plat, sans changement d'étape
  assert.deepEqual(N({ type_action: "note", resultat: "Échange", donnees: auto({ remise_a_plat: true, resultat_fait: "echange" }) }), { echange: true, report: false, rdvObtenu: false, rdvAnnule: false });
  // « Appelé » de « Ma journée »
  assert.deepEqual(N({ type_action: "appel", resultat: "RDV pris", donnees: auto({ saisie_rapide_appel: true, resultat_fait: "rdv" }) }), { echange: true, report: false, rdvObtenu: true, rdvAnnule: false });
  // changement d'étape seul (glisser-déposer) : ni échange ni report
  assert.deepEqual(N({ type_action: "changement statut", resultat: "Statut modifié", donnees: auto({ changement_statut: true, ancien_statut: "rdv", nouveau_statut: "proposition" }) }), { echange: false, report: false, rdvObtenu: false, rdvAnnule: false });
});

ok("reports : « Reporter », « Répondeur » sans changement d'étape, date repoussée depuis la fiche", () => {
  const N = D.natureEntree;
  assert.deepEqual(N({ type_action: "relance", resultat: "Suite reportée", donnees: auto({ remise_a_plat: true }) }), { echange: false, report: true, rdvObtenu: false, rdvAnnule: false });
  assert.deepEqual(N({ type_action: "note", resultat: "Répondeur / pas de réponse", donnees: auto({ remise_a_plat: true, resultat_fait: "repondeur" }) }), { echange: false, report: true, rdvObtenu: false, rdvAnnule: false });
  assert.deepEqual(N({ type_action: "appel", resultat: "Répondeur / pas de réponse", donnees: auto({ saisie_rapide_appel: true, resultat_fait: "repondeur" }) }), { echange: false, report: true, rdvObtenu: false, rdvAnnule: false });
  // répondeur AVEC changement d'étape (appliquerStatut) : ni échange ni report
  assert.deepEqual(N({ type_action: "appel", resultat: "Répondeur / pas de réponse", donnees: auto({ changement_statut: true, ancien_statut: "relance_1", nouveau_statut: "relance_2" }) }), { echange: false, report: false, rdvObtenu: false, rdvAnnule: false });
  const suivi = (a, b) => ({ type_action: "suivi", donnees: auto({ suivi_modifie: true, champ: "prochaine_action", ancienne_date: a, nouvelle_date: b }) });
  assert.equal(N(suivi("2026-11-10", "2026-12-18")).report, true);
  assert.equal(N(suivi("2026-12-09", "2026-12-09")).report, false);   // même date (action renommée)
  assert.equal(N(suivi("2026-12-20", "2026-12-16")).report, false);   // avancée
  assert.equal(N(suivi(null, "2026-12-16")).report, false);           // première date fixée
  assert.equal(N({ type_action: "suivi", donnees: auto({ champ: "point_etape", ancienne_date: "2026-01-01", nouvelle_date: "2026-02-01" }) }).report, false);
});

ok("RDV obtenus : passage en RDV depuis Nouveau / Contact / À relancer, ou « RDV pris »", () => {
  const N = D.natureEntree;
  const etape = (a, b, extra = {}) => ({ type_action: "changement statut", resultat: "Statut modifié", donnees: auto({ changement_statut: true, ancien_statut: a, nouveau_statut: b }), ...extra });
  assert.equal(N(etape("relance_2", "rdv")).rdvObtenu, true);
  assert.equal(N(etape("contact", "rdv")).rdvObtenu, true);
  assert.equal(N(etape("proposition", "rdv")).rdvObtenu, false);  // retour en arrière
  assert.equal(N(etape("rdv", "relance")).rdvObtenu, false);
  // « Appelé » → RDV pris + passage en RDV (une seule entrée « appel »)
  const appelRdv = { type_action: "appel", resultat: "RDV pris", donnees: auto({ changement_statut: true, ancien_statut: "contact", nouveau_statut: "rdv" }) };
  assert.deepEqual(N(appelRdv), { echange: true, report: false, rdvObtenu: true, rdvAnnule: false });
});

const TOM = { nom: "Tom Exemple", email: "tom.exemple@exemple.test" };
const LEA = { nom: "Léa Fictive", email: "lea.fictive@exemple.test" };
const actions = [
  { id: "1", prospect_id: "p1", created_by: "TOM.exemple@exemple.test", created_at: "2026-12-14T09:00:00Z", type_action: "appel", donnees: { tache_assignee: false } },
  { id: "2", prospect_id: "p1", created_by: "tom.exemple@exemple.test", created_at: "2026-12-14T10:00:00Z", type_action: "relance", resultat: "Suite reportée", donnees: auto({ remise_a_plat: true }) },
  { id: "3", prospect_id: "p2", created_by: "tom.exemple@exemple.test", created_at: "2026-12-08T10:00:00Z", type_action: "changement statut", donnees: auto({ changement_statut: true, ancien_statut: "contact", nouveau_statut: "rdv" }) },
  // même prospect, même semaine : RDV compté une fois
  { id: "4", prospect_id: "p2", created_by: "tom.exemple@exemple.test", created_at: "2026-12-09T10:00:00Z", type_action: "appel", resultat: "RDV pris", donnees: auto({ saisie_rapide_appel: true, resultat_fait: "rdv" }) },
  { id: "5", prospect_id: "p3", created_by: "lea.fictive@exemple.test", created_at: "2026-12-14T10:00:00Z", type_action: "note", donnees: {} },
  // hors fenêtre de 8 semaines : ignorée
  { id: "6", prospect_id: "p3", created_by: "tom.exemple@exemple.test", created_at: "2026-01-05T10:00:00Z", type_action: "note", donnees: {} },
];
const prospects = [
  { id: "a", statut: "contact", responsable: "Tom Exemple", prochaine_action: "Appeler", date_prochaine_action: "2026-12-01" },
  { id: "b", statut: "relance_1", responsable: "TOM EXEMPLE", prochaine_action: "", date_prochaine_action: null },
  { id: "c", statut: "rdv", responsable: "Tom", prochaine_action: "RDV", date_prochaine_action: JOUR },
  { id: "d", statut: "perdu", responsable: "Tom Exemple", prochaine_action: "x", date_prochaine_action: "2026-01-01" },
  { id: "e", statut: "contact", responsable: "Léa Fictive", prochaine_action: "Appeler", date_prochaine_action: "2026-12-10" },
  { id: "f", statut: "contact", responsable: "Tom Exemple", prochaine_action: "Appeler", date_prochaine_action: "2026-10-01", _depuisCrm: true },
];
const consultations = [
  { cree_le: "2026-12-15T08:00:00Z", auteur_email: "tom.exemple@exemple.test" },
  { cree_le: "2026-12-15T09:00:00Z", auteur_email: "tom.exemple@exemple.test" },
];
const TOUT_OK = { commerciaux: "ok", actions: "ok", consultations: "ok", prospects: "ok" };

ok("tableau : comptes par commercial et par semaine, auteur reconnu par son e-mail", () => {
  const t = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM, LEA], actions, consultations, prospects, chargement: TOUT_OK });
  assert.equal(t.etat, "ok");
  const tom = t.lignes[0].semaines;
  assert.equal(tom[0].echanges.valeur, 1);
  assert.equal(tom[0].reports.valeur, 1);
  assert.equal(tom[0].consultations.valeur, 2);
  assert.equal(tom[1].rdvObtenus.valeur, 1);
  assert.equal(tom[1].echanges.valeur, 1);
  assert.equal(tom[2].echanges.valeur, 0);
  const total = tom.reduce((s, c) => s + c.echanges.valeur, 0);
  assert.equal(total, 2); // l'entrée de janvier est hors fenêtre
  assert.equal(t.lignes[1].semaines[0].echanges.valeur, 1);
});

ok("en retard / sans suite : aujourd'hui seulement, même liste que l'écran « À mettre à jour »", () => {
  const t = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM, LEA], actions, consultations, prospects, chargement: TOUT_OK });
  const tom = t.lignes[0].semaines;
  assert.equal(tom[0].enRetard.valeur, 1);
  assert.equal(tom[0].sansSuite.valeur, 1);
  assert.equal(tom[0].enRetard.valeur + tom[0].sansSuite.valeur, S.fileMiseAJourCommercial(prospects, JOUR, TOM.nom).length);
  assert.equal(t.lignes[1].semaines[0].enRetard.valeur, S.fileMiseAJourCommercial(prospects, JOUR, LEA.nom).length);
  for (const c of tom.slice(1)) {
    assert.equal(c.enRetard.valeur, null);
    assert.match(c.enRetard.note, /non mesurable/);
    assert.equal(c.sansSuite.valeur, null);
  }
});

ok("impossibilité visible : jamais 0 quand une source n'a pas pu être lue", () => {
  assert.equal(D.tableauDiscipline({ jour: JOUR, chargement: { commerciaux: "erreur" } }).etat, "impossible");
  assert.equal(D.tableauDiscipline({ jour: JOUR, chargement: { commerciaux: "en_cours" } }).etat, "en_attente");
  assert.equal(D.tableauDiscipline({ jour: JOUR, commerciaux: [], chargement: TOUT_OK }).etat, "aucun_commercial");
  const t = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM], actions: [], consultations: [], prospects: [],
    chargement: { commerciaux: "ok", actions: "erreur", consultations: "erreur", prospects: "erreur" } });
  const c = t.lignes[0].semaines[0];
  for (const k of ["echanges", "reports", "rdvObtenus", "consultations", "enRetard", "sansSuite"]) {
    assert.equal(c[k].valeur, null, k);
    assert.ok(c[k].note, k);
  }
  assert.match(c.echanges.note, /n'a pas pu être lu/);
});

ok("consultations d'urgence : « non mesurable » avant l'ouverture du journal (15/12/2026)", () => {
  const t = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM], actions: [], consultations: [], prospects: [], chargement: TOUT_OK });
  const s = t.lignes[0].semaines;
  assert.equal(s[0].consultations.valeur, 0);     // semaine du 14/12 : journal ouvert
  assert.equal(s[1].consultations.valeur, null);  // semaine du 07/12 : avant le journal
  assert.match(s[1].consultations.note, /journal ouvert le 15\/12\/2026/);
});

ok("RDV obtenu puis annulé dans la même semaine (clic d'erreur) : non compté ; annulé la semaine suivante : compté", () => {
  const etape = (id, quand, a, b, par = "tom.exemple@exemple.test") => ({ id, prospect_id: "px", created_by: par, created_at: quand, type_action: "changement statut", donnees: auto({ changement_statut: true, ancien_statut: a, nouveau_statut: b }) });
  assert.equal(D.natureEntree(etape("r", "2026-12-14T10:00:00Z", "rdv", "relance")).rdvAnnule, true);
  assert.equal(D.natureEntree(etape("r", "2026-12-14T10:00:00Z", "rdv", "perdu")).rdvAnnule, false);
  const t1 = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM], prospects: [], consultations: [], chargement: TOUT_OK,
    actions: [etape("b", "2026-12-14T10:00:02Z", "rdv", "relance"), etape("a", "2026-12-14T10:00:00Z", "relance_2", "rdv")] });
  assert.equal(t1.lignes[0].semaines[0].rdvObtenus.valeur, 0);
  const t2 = D.tableauDiscipline({ jour: JOUR, commerciaux: [TOM], prospects: [], consultations: [], chargement: TOUT_OK,
    actions: [etape("a", "2026-12-11T10:00:00Z", "contact", "rdv"), etape("b", "2026-12-14T10:00:00Z", "rdv", "relance")] });
  assert.equal(t2.lignes[0].semaines[1].rdvObtenus.valeur, 1);
  assert.equal(t2.lignes[0].semaines[0].rdvObtenus.valeur, 0);
});

ok("module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = lire("src/Invest/disciplineCrm.mjs");
  assert.ok(!/supabase/i.test(src.replace(/\/\/.*$/gm, "")));
  assert.ok(!/Date\.now|new Date\(\)/.test(src));
  assert.match(lire("src/Invest/disciplineCrm.js"), /export \* from "\.\/disciplineCrm\.mjs"/);
});

ok("écran : vue et bouton derrière le contrôle du rôle ; lecture seule ; aucun droit modifié", () => {
  const jsx = lire("src/Invest/Prospection.jsx");
  assert.match(jsx, /import TableauDisciplineCrm from "\.\/TableauDisciplineCrm"/);
  assert.match(jsx, /peutVoirTableauDiscipline\(profil\?\.role\) && \(\s*<ViewButton[\s\S]{0,80}VUE_DISCIPLINE/);
  assert.match(jsx, /viewMode === VUE_DISCIPLINE && peutVoirTableauDiscipline\(profil\?\.role\) \? \(\s*<TableauDisciplineCrm/);
  const vue = lire("src/Invest/TableauDisciplineCrm.jsx");
  assert.match(vue, /tableauDiscipline\(/);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(vue), "la vue n'écrit rien");
  assert.match(vue, /non mesurable/);
  assert.ok(!/discipline/i.test(lire("src/access.js")), "src/access.js inchangé : aucune nouvelle page");
});

console.log(`\nverif-invest-discipline-crm : ${n} contrôles OK`);
