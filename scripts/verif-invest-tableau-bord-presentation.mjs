// scripts/verif-invest-tableau-bord-presentation.mjs — preuves de la tâche 2 du
// projet « refonte-invest-audit » : présentation du tableau de bord Invest.
// Données fictives (exemples issus des tests, données fictives), aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const P = await import("../src/Invest/dashboardPresentation.mjs");
const TB = await import("../src/Invest/tableauBord.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const JOUR = "2026-12-03";
const d = (id, type, level, due, extra = {}) => ({ key: `${type}_${id}`, type, id, level, due_date: due, alerts: [], responsable: "Alice", label: `Dossier ${id}`, ...extra });

ok("prénom : prénom, sinon premier mot du nom, sinon début de l'e-mail", () => {
  assert.equal(P.prenomDe({ prenom: "Alice Test" }), "Alice");
  assert.equal(P.prenomDe({ nom: "Bob Exemple" }), "Bob");
  assert.equal(P.prenomDe({ email: "carole.test@exemple.fr" }), "Carole");
  assert.equal(P.prenomDe(null), "");
});

ok("un client = une ligne : le doublon est supprimé, le plus urgent est gardé", () => {
  const liste = P.sansDoublon([d(1, "client", "warning", JOUR), d(1, "client", "danger", JOUR), d(2, "bien", "info", JOUR), d(2, "client", "info", JOUR)]);
  assert.equal(liste.filter((x) => x.type === "client" && x.id === 1).length, 1);
  assert.equal(liste.find((x) => x.id === 1).level, "danger");
  assert.equal(liste.length, 3); // le bien 2 et le client 2 sont deux choses différentes
  // un prospect saisi au CRM (même table que les clients) ne double pas un client de même identifiant
  assert.equal(P.sansDoublon([d(5, "client", "warning", JOUR), d(5, "prospect", "danger", JOUR, { sourceTable: "invest_clients" })]).length, 1);
});

ok("deux niveaux d'urgence seulement, le reste est replié", () => {
  const cols = {
    decision: [
      d(1, "client", "danger", "2026-12-01", { alerts: [{ code: "late_x", label: "Relance à traiter", level: "danger", due_date: "2026-12-01" }] }),
      d(2, "client", "danger", JOUR, { alerts: [{ code: "blocked_1", label: "Action bloquée : appeler", level: "danger" }] }),
      d(3, "prospect", "danger", JOUR, { alerts: [{ code: "no_next_action", label: "Sans prochaine action", level: "danger" }] }),
    ],
    watch: [d(4, "bien", "warning", JOUR), d(5, "bien", "warning", "2026-12-08")],
    delegated: [d(6, "team", "info", "2026-12-05", { responsable: "Bob" })],
    done: [d(7, "client", "success", JOUR)],
  };
  const nv = P.niveauxUrgence(cols, JOUR);
  assert.deepEqual(nv.retard.map((x) => x.id), [1, 2]);
  assert.deepEqual(nv.aujourdhui.map((x) => x.id), [3, 4]);
  assert.deepEqual(nv.reste.map((x) => x.id), [5, 6]);
  // aucun dossier perdu ni compté deux fois
  assert.equal(nv.retard.length + nv.aujourdhui.length + nv.reste.length, 6);
  const c = P.chiffresTuiles({ colonnes: cols, jour: JOUR });
  assert.deepEqual([c.retard, c.aujourdhui, c.confie, c.traites, c.total], [2, 2, 1, 1, 5]);
  assert.equal(P.texteTraites(c), "1 / 5");
});

ok("un chiffre non calculable est « non disponible » (null), jamais 0", () => {
  const c = P.chiffresTuiles({ colonnes: null, jour: JOUR });
  assert.deepEqual([c.retard, c.aujourdhui, c.confie, c.traites], [null, null, null, null]);
  assert.equal(P.texteTraites(c), null);
  assert.equal(P.chiffresTuiles({ colonnes: { decision: [], watch: [], delegated: [], done: [] }, jour: JOUR, donneesChargees: false }).retard, null);
  assert.equal(P.chiffresTuiles({ colonnes: { decision: [], watch: [], delegated: [], done: [] }, jour: JOUR }).retard, 0); // vrai zéro
  assert.equal(P.dossiersChezPartenaire({ balles: { banque: 1 } }, true), null);
  assert.equal(P.dossiersChezPartenaire({ balles: { banque: 2, notaire: 1, client: 5 } }, false), 3);
});

ok("phrase du bandeau : à traiter dont en retard, partenaires, dossiers en cours", () => {
  assert.equal(P.phraseJournee({ aTraiter: 4, enRetard: 1, partenaires: 3, enCours: 7 }),
    "4 dossiers à traiter dont 1 en retard · 3 dossiers entre les mains d'une banque ou d'un notaire · 7 dossiers Invest en cours.");
  assert.match(P.phraseJournee({ aTraiter: 1, enRetard: 0, partenaires: null, enCours: null }), /1 dossier à traiter dont 0 en retard.*non disponible.*non disponible/);
  assert.match(P.phraseJournee({ aTraiter: null, enRetard: null, partenaires: 0, enCours: 0 }), /non disponible/);
});

ok("« la main » : partenaire du dossier, sinon responsable", () => {
  const client = { responsable: "Alice", meta: { etapeAction: { balle: { type: "banque" } } } };
  assert.equal(P.etiquetteMain(client), "la main : Banque");
  assert.equal(P.etiquetteMain({ responsable: "Alice", meta: {} }), "la main : Alice");
  assert.equal(P.etiquetteMain({ meta: {} }), null);
});

ok("avancement par étape et charge par personne", () => {
  const pil = [{ principale: { etape: "b", libelle: "Financement", numero: 4 } }, { principale: { etape: "a", libelle: "Analyse", numero: 2 } }, { principale: { etape: "b", libelle: "Financement", numero: 4 } }, { principale: null }];
  const r = P.repartitionParEtape(pil);
  assert.deepEqual(r.map((x) => [x.libelle, x.n]), [["Analyse", 1], ["Financement", 2], ["Étape non renseignée", 1]]);
  const ch = P.chargeParPersonne([d(1, "client", "danger", JOUR), d(2, "bien", "info", JOUR), d(3, "bien", "info", JOUR, { responsable: "Bob" })], ["Alice", "Bob", "Zoé"]);
  assert.deepEqual(ch.map((x) => [x.nom, x.total, x.retard]), [["Alice", 2, 1], ["Bob", 1, 0]]);
});

ok("le classement partagé n'a pas changé : la répartition en colonnes vient toujours de tableauBord.mjs", () => {
  assert.equal(typeof TB.repartirEnColonnes, "function");
  const src = lire("src/Invest/Dashboard.jsx");
  assert.match(src, /repartirEnColonnes\(/);
  assert.ok(!/function consolidateData|d\.category === "decision"/.test(src));
  assert.ok(!/from\("invest_(clients|biens)"\)\.select/.test(src));
});

const vue = lire("src/Invest/DashboardVue.jsx");
const page = lire("src/Invest/Dashboard.jsx");
ok("les composants du socle sont utilisés (tuiles, bloc, bandeau, étiquette)", () => {
  for (const c of ["TuileChiffre", "BlocCarte", "BandeauAccueil", "EtiquetteType"]) assert.match(vue, new RegExp(c));
  assert.match(vue, /from "\.\/styleRenovation\.jsx"/);
});
ok("quatre tuiles : En retard, Aujourd'hui, Confié à l'équipe, Traité aujourd'hui", () => {
  for (const t of ["En retard", "Aujourd'hui", "Confié à l'équipe", "Traité aujourd'hui"]) assert.ok(vue.includes(`libelle="${t}"`), t);
});
ok("bloc « À traiter maintenant », filtre Tous / Mes dossiers, deux niveaux, bouton Traiter", () => {
  assert.ok(vue.includes('titre="À traiter maintenant"'));
  assert.ok(vue.includes("Mes dossiers") && vue.includes(">Tous<"));
  assert.ok(vue.includes("En retard ou bloqué") && vue.includes("Prévu aujourd'hui") && vue.includes("Le reste de la semaine"));
  assert.match(vue, /Traiter\s*<\/button>/);
  assert.match(page, /onDecide=\{openDecision\}/); // le volet de décision existant reste derrière le bouton
  assert.match(page, /DecisionDrawer/);
});
ok("colonne de droite : priorités, où en sont les dossiers, équipe ; plus de « Balle Profero »", () => {
  for (const t of ["Mes priorités du jour", "Où en sont les dossiers", 'titre="Équipe"']) assert.ok(vue.includes(t), t);
  assert.ok(!/Balle chez Profero|balle Pr/.test(vue));
});
ok("aucun texte coupé : plus de points de suspension forcés, retour à la ligne autorisé", () => {
  assert.ok(!/textOverflow:\s*"ellipsis"/.test(vue));
  assert.ok(!/whiteSpace:\s*"nowrap"/.test(vue));
  assert.match(vue, /overflowWrap: "anywhere"/);
});
ok("mobile : compteurs sur deux colonnes, filtres dans un seul bouton", () => {
  assert.match(vue, /@media\(max-width:900px\)[\s\S]*\.dbv-tuiles\{grid-template-columns:repeat\(2/);
  assert.ok(vue.includes("Filtres"));
});
ok("bandeau « Bonjour » alimenté par le prénom", () => {
  assert.match(vue, /Bonjour \$\{prenom\}/);
  assert.match(page, /prenomDe\(profil\)/);
});
ok("entrée dans le journal des mises à jour, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Invest : un tableau de bord plus clair/);
  assert.match(j, /non disponible/);
});
ok("script branché dans un workflow", () => {
  assert.match(lire(".github/workflows/verify-invest-tableau-bord-presentation.yml"), /verif-invest-tableau-bord-presentation\.mjs/);
});

console.log(`\n${n} vérifications OK`);
