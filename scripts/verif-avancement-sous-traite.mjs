// ─────────────────────────────────────────────────────────────────────────────
// verif-avancement-sous-traite — chantiers sous-traités, tâche 4
// (docs/projets/chantiers-sous-traites.md, étape 2).
//
//   1. Module pur avancementSousTraite.mjs (ni Supabase, ni horloge) + façade.
//   2. % saisi → avancementOuvrage / avancementOuvrageExact renvoient ce %,
//      par une tâche gérée unique, à 0 heure prévue et 0 heure vendue.
//   3. Production identique à celle d'un ouvrage interne au même %, y compris
//      à une date passée (journal d'avancement).
//   4. Ouvrage qui a déjà des tâches créées à la main : rien n'est supprimé,
//      aucun % perdu, l'historique de production n'est pas réécrit.
//   5. Chantier interne non touché : l'écran n'appelle le module que pour un
//      chantier sous-traité, et le contexte du journal reste le même.
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
//   node scripts/verif-avancement-sous-traite.mjs
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GEREE_PAR_SOUS_TRAITANCE, LIBELLE_TACHE_SOUS_TRAITANT, estTacheGereeSousTraitance,
  idTacheSousTraitance, normaliserPourcentageSaisi, appliquerAvancementSaisi,
  appliquerAvancementSaisiDansListe, avancementAfficheOuvrage, aDesTachesManuelles,
} from "../src/Renovation/avancementSousTraite.mjs";
import {
  avancementOuvrage, avancementOuvrageExact, avancementChantier, productionCumulee,
  productionPeriode, etatTachesALaDate, heuresPrevuesTache, heuresRestantesOuvrage,
  heuresVenduesOuvrage,
} from "../src/chantierFinance.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg} : ${a} ≠ ${b}`);

// Journal comme l'écrit le serveur (avancement_journal_enregistrer) : une
// ligne par tâche dont l'avancement change, « avant » = 0 pour une tâche neuve.
function journaliser(journal, avant, apres, date, heure) {
  const valeurs = (ouvs) => new Map((ouvs || []).flatMap(o => (o.taches || []).map(t => [String(t.id), Number(t.avancement) || 0])));
  const a = valeurs(avant);
  valeurs(apres).forEach((v, id) => {
    const av = a.get(id) ?? 0;
    if (av !== v) journal.push({ tache_id: id, avancement_avant: av, avancement_apres: v, date_realisation: date, created_at: `${date}T${heure}Z` });
  });
  return journal;
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/avancementSousTraite.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/Math\.random/.test(s), "aucun hasard");
  assert.match(lire("src/Renovation/avancementSousTraite.js"), /export \* from "\.\/avancementSousTraite\.mjs"/);
});

// ─── 2. % saisi → avancement identique ──────────────────────────────────────
const ouvrageVide = { id: "o1", libelle: "Peinture (fictif)", prix_ht: 3000, quantite: 90, unite: "m²", heures_devis: 0, heures_estimees: 0, taches: [] };

test("2a. ouvrage sans tâche : chaque % de 0 à 100 donne exactement ce %", () => {
  for (let p = 0; p <= 100; p++) {
    const { ouvrage } = appliquerAvancementSaisi(ouvrageVide, p);
    assert.equal(avancementOuvrage(ouvrage), p, `avancementOuvrage à ${p} %`);
    proche(avancementOuvrageExact(ouvrage), p, `avancementOuvrageExact à ${p} %`);
    assert.equal(avancementAfficheOuvrage(ouvrage), p, "% affiché");
  }
});

test("2b. tâche gérée unique, marquée, libellée, 0 heure prévue / vendue, id stable", () => {
  const r = appliquerAvancementSaisi(ouvrageVide, 50);
  assert.equal(r.modifie, true);
  assert.equal(r.ouvrage.taches.length, 1);
  const t = r.ouvrage.taches[0];
  assert.equal(t.geree_par, GEREE_PAR_SOUS_TRAITANCE);
  assert.equal(t.nom, LIBELLE_TACHE_SOUS_TRAITANT);
  assert.ok(estTacheGereeSousTraitance(t));
  assert.equal(t.id, idTacheSousTraitance(ouvrageVide));
  assert.deepEqual(r.tachesModifiees, [t.id]);
  assert.equal(heuresPrevuesTache(t, r.ouvrage), 0, "0 heure prévue");
  assert.equal(t.heures_vendues, 0, "0 heure vendue");
  assert.equal(heuresVenduesOuvrage(r.ouvrage), 0, "ouvrage : 0 heure vendue");
  assert.equal(heuresRestantesOuvrage(r.ouvrage), 0, "aucune heure restante");
  assert.equal(aDesTachesManuelles(r.ouvrage), false);
  // Nouvelle saisie : même tâche, pas de doublon.
  const r2 = appliquerAvancementSaisi(r.ouvrage, 80);
  assert.equal(r2.ouvrage.taches.length, 1);
  assert.equal(r2.ouvrage.taches[0].id, t.id);
  assert.equal(avancementOuvrage(r2.ouvrage), 80);
  // Même % : rien ne bouge (ni tâche, ni journal).
  const r3 = appliquerAvancementSaisi(r2.ouvrage, 80);
  assert.equal(r3.modifie, false);
  assert.equal(r3.ouvrage, r2.ouvrage);
  // 0 % sur un ouvrage sans tâche : rien à écrire.
  assert.equal(appliquerAvancementSaisi(ouvrageVide, 0).modifie, false);
  // L'ouvrage reçu n'est jamais modifié.
  assert.equal(ouvrageVide.taches.length, 0);
});

test("2c. saisie nettoyée : « 50,4 » → 50, 120 → 100, -5 → 0, illisible → rien", () => {
  assert.equal(normaliserPourcentageSaisi("50,4"), 50);
  assert.equal(normaliserPourcentageSaisi("75 %"), 75);
  assert.equal(normaliserPourcentageSaisi(120), 100);
  assert.equal(normaliserPourcentageSaisi(-5), 0);
  assert.equal(normaliserPourcentageSaisi("abc"), null);
  assert.equal(normaliserPourcentageSaisi(""), null);
  assert.equal(appliquerAvancementSaisi(ouvrageVide, "abc").modifie, false);
});

test("2d. liste : seul l'ouvrage visé change, les autres gardent le même objet", () => {
  const autre = { id: "o2", prix_ht: 1000, taches: [{ id: "x", avancement: 30 }] };
  const liste = [ouvrageVide, autre];
  const r = appliquerAvancementSaisiDansListe(liste, "o1", 40);
  assert.equal(r.modifie, true);
  assert.equal(r.ouvrages[1], autre);
  assert.equal(avancementOuvrage(r.ouvrages[0]), 40);
  const r2 = appliquerAvancementSaisiDansListe(liste, "inconnu", 40);
  assert.equal(r2.modifie, false);
  assert.equal(r2.ouvrages, liste);
});

// ─── 3. Production identique à un ouvrage interne au même % ─────────────────
test("3a. production cumulée et avancement chantier = ceux d'ouvrages internes au même %", () => {
  const prix = [900, 1680, 3096, 660];
  const pcts = [100, 35, 50, 0];
  const sousTraites = prix.map((p, i) => appliquerAvancementSaisi({ id: `s${i}`, prix_ht: p, heures_devis: 0, taches: [] }, pcts[i]).ouvrage);
  // Interne : deux tâches pondérées par des heures, au même %.
  const internes = prix.map((p, i) => ({ id: `i${i}`, prix_ht: p, heures_devis: 0,
    taches: [{ id: `i${i}a`, avancement: pcts[i], heures_estimees: 6 }, { id: `i${i}b`, avancement: pcts[i], heures_estimees: 2 }] }));
  proche(productionCumulee(sousTraites), productionCumulee(internes), "production cumulée");
  proche(productionCumulee(sousTraites), 900 + 1680 * 0.35 + 3096 * 0.5, "production attendue");
  assert.equal(avancementChantier(sousTraites), avancementChantier(internes), "avancement chantier");
});

test("3b. production d'une période (journal daté) = celle d'un ouvrage interne", () => {
  const base = [{ id: "o1", prix_ht: 3096, heures_devis: 0, taches: [] }];
  const j = [];
  const s1 = appliquerAvancementSaisiDansListe(base, "o1", 50).ouvrages;
  journaliser(j, base, s1, "2026-12-10", "09:00:00");
  const s2 = appliquerAvancementSaisiDansListe(s1, "o1", 80).ouvrages;
  journaliser(j, s1, s2, "2026-12-14", "09:00:00");

  const iBase = [{ id: "o1", prix_ht: 3096, heures_devis: 0, taches: [{ id: "t", avancement: 0, heures_estimees: 8 }] }];
  const i1 = [{ ...iBase[0], taches: [{ ...iBase[0].taches[0], avancement: 50 }] }];
  const i2 = [{ ...iBase[0], taches: [{ ...iBase[0].taches[0], avancement: 80 }] }];
  const ji = journaliser(journaliser([], iBase, i1, "2026-12-10", "09:00:00"), i1, i2, "2026-12-14", "09:00:00");

  for (const [du, au] of [[null, "2026-12-09"], [null, "2026-12-10"], ["2026-12-09", "2026-12-12"], ["2026-12-12", "2026-12-14"], [null, null]]) {
    const ps = productionPeriode({ ouvrages: s2, journal: j, du, au });
    const pi = productionPeriode({ ouvrages: i2, journal: ji, du, au });
    assert.notEqual(ps.valeur, null, "production connue");
    proche(ps.valeur, pi.valeur, `période ${du} → ${au}`);
  }
  proche(productionPeriode({ ouvrages: s2, journal: j, du: null, au: "2026-12-09" }).valeur, 0, "avant la 1re saisie : 0");
  proche(productionPeriode({ ouvrages: s2, journal: j, du: "2026-12-12", au: "2026-12-14" }).valeur, 3096 * 0.3, "semaine : +30 %");
  assert.equal(etatTachesALaDate(j, "2026-12-11").get(idTacheSousTraitance(base[0])), 50);
});

// ─── 4. Tâches déjà créées à la main ───────────────────────────────────────
// Forme fictive calquée sur la structure réelle observée (tâche sans nom,
// heures_estimees null, heures_vendues 0, ratio null).
const tacheManuelle = (id, av) => ({ id, nom: "", ratio: null, ouvriers: [], avancement: av, heures_reelles: null, heures_vendues: 0, heures_estimees: null });

test("4a. tâche manuelle à 100 % : % affiché 100, aucune perte, rien n'est ajouté ni supprimé", () => {
  const o = { id: "m1", prix_ht: 900, heures_devis: 0, taches: [tacheManuelle("y1", 100)] };
  assert.equal(avancementAfficheOuvrage(o), 100);
  assert.equal(aDesTachesManuelles(o), true);
  assert.equal(appliquerAvancementSaisi(o, 100).modifie, false, "même % : rien ne bouge");
  const r = appliquerAvancementSaisi(o, 60);
  assert.equal(r.ouvrage.taches.length, 1, "pas de tâche gérée ajoutée");
  assert.equal(r.ouvrage.taches[0].id, "y1", "tâche manuelle conservée");
  assert.equal(avancementOuvrage(r.ouvrage), 60);
  assert.deepEqual(r.tachesModifiees, ["y1"]);
});

test("4b. historique de production non réécrit par la saisie", () => {
  const o0 = [{ id: "m1", prix_ht: 900, heures_devis: 0, taches: [tacheManuelle("y1", 0)] }];
  const o1 = [{ ...o0[0], taches: [tacheManuelle("y1", 100)] }];
  const j = journaliser([], o0, o1, "2026-12-12", "05:54:00");
  const o2 = appliquerAvancementSaisiDansListe(o1, "m1", 60).ouvrages;
  journaliser(j, o1, o2, "2026-12-15", "10:00:00");
  proche(productionPeriode({ ouvrages: o2, journal: j, du: null, au: "2026-12-13" }).valeur, 900, "le 13/12 : toujours 100 %");
  proche(productionPeriode({ ouvrages: o2, journal: j, du: null, au: null }).valeur, 540, "aujourd'hui : 60 %");
});

test("4c. tâches mêlées (heures, hors devis, reprise) : l'ouvrage vaut le % saisi", () => {
  const o = { id: "m2", prix_ht: 1000, heures_devis: 0, taches: [
    { id: "a", avancement: 100, heures_estimees: 10 },
    { id: "b", avancement: 20, heures_estimees: 0 },
    { id: "h", avancement: 5, heures_estimees: 3, hors_devis: true },
    { id: "r", avancement: 0, heures_estimees: 2, nature: "reprise" },
  ] };
  const r = appliquerAvancementSaisi(o, 37);
  assert.equal(avancementOuvrage(r.ouvrage), 37);
  proche(avancementOuvrageExact(r.ouvrage), 37, "exact");
  const parId = Object.fromEntries(r.ouvrage.taches.map(t => [t.id, t.avancement]));
  assert.equal(parId.h, 5, "hors devis inchangée");
  assert.equal(parId.r, 0, "reprise inchangée");
  assert.deepEqual(r.tachesModifiees.sort(), ["a", "b"]);
});

test("4d. ouvrage avec base d'heures (ratios) : le % saisi est respecté", () => {
  const o = { id: "m3", prix_ht: 1000, heures_devis: 12, taches: [
    { id: "a", avancement: 0, ratio: 70 }, { id: "b", avancement: 100, ratio: 30 },
  ] };
  const r = appliquerAvancementSaisi(o, 45);
  assert.equal(avancementOuvrage(r.ouvrage), 45);
  proche(avancementOuvrageExact(r.ouvrage), 45, "exact");
});

// ─── 5. Écran : chantier interne non touché ─────────────────────────────────
test("5. PhasageV2 : module appelé seulement pour un sous-traité ; journal inchangé pour un interne", () => {
  const P = sansCommentaires(lire("src/Renovation/PhasageV2.jsx"));
  assert.match(P, /const sousTraite = estSousTraite\(chantier\);/);
  // Une seule saisie, rendue seulement pour un sous-traité.
  assert.equal((P.match(/<SaisieAvancementSousTraite /g) || []).length, 1);
  assert.match(P, /\{sousTraite && \(\s*<SaisieAvancementSousTraite /);
  assert.equal((P.match(/saisirAvancementSousTraite\b/g) || []).length, 2, "définie une fois, appelée une fois (dans la saisie)");
  // Date de l'avancement : choisie sur la ligne de l'ouvrage (aujourd'hui par défaut, jamais dans le futur).
  assert.match(P, /const jour = dateOuvrageSousTraite\(ouvrageId\);/);
  assert.match(P, /r\.tachesModifiees\.forEach\(id => \{ dates\[String\(id\)\] = jour; \}\);/);
  assert.match(P, /date=\{dateOuvrageSousTraite\(o\.id\)\}/);
  assert.match(P, /<input type="date" value=\{date \|\| auj\} max=\{auj\}/);
  // Contexte du journal : même source « phasage », auteur ajouté seulement pour un sous-traité.
  assert.match(P, /p_journal: \{ source: "phasage", dates: \{ \.\.\.datesAvancementRef\.current \}, \.\.\.auteurJournalSousTraite\(\) \}/);
  assert.match(P, /const auteur = sousTraite \? \(profil\?\.nom \|\| profil\?\.email \|\| null\) : null;\s*return auteur \? \{ auteur \} : \{\};/);
  assert.ok(!/source: "sous_traitance"|source: "sous_traite"/.test(P), "aucune nouvelle source de journal");
  // Pas de colonne Tâches, de vues ni de « Préparer le chantier » pour un sous-traité.
  assert.match(P, /\{!sousTraite && <div className="p2-pane p2-pane-taches"/);
  assert.match(P, /\{!sousTraite && <MobileTabs /);
  assert.match(P, /\{!sousTraite && <button onClick=\{\(\) => setPreparationOuverte\(true\)\}/);
  assert.match(P, /\{preparationOuverte && !sousTraite && \(/);
  assert.match(P, /gridTemplateColumns: sousTraite \? "260px minmax\(0, 1fr\)" : "260px minmax\(0, 1fr\) minmax\(0, 1\.2fr\)"/);
});

console.log(`\n${n} vérifications réussies`);
