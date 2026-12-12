// Vérification de la tâche 5 du projet « Chantiers sous-traités » : la marge
// d'un chantier sous-traité (docs/projets/chantiers-sous-traites.md).
//
// Exemple issu des tests, données fictives : chantiers, prix, heures,
// montants de contrat et factures sont inventés pour le calcul.
//
//   - chantier interne : résultat STRICTEMENT identique avec ou sans réglage
//     de sous-traitance transmis (aucun chiffre ne bouge) ;
//   - chantier sous-traité sans montant : marge prévue, à terminaison et
//     probable « montant sous-traité non renseigné », jamais 0 € ;
//   - chantier sous-traité avec montant : marge prévue = vendu − montant,
//     marge à l'avancement = production − coûts réels imputés (dont les
//     factures du sous-traitant), marge à terminaison = vendu − coûts réels −
//     part du contrat pas encore facturée ; 0 heure vendue / prévue, aucun
//     ratio ni dérive ;
//   - relevé journalier : la même marge relue par le Bilan ;
//   - total d'une opération : marge inconnue si un logement l'est ;
//   - branchements : fiche, opération, Bilan, relevés passent le chantier.
//
//   node scripts/verif-marge-sous-traitance.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  computeChantierFinance, margePrevueSousTraitance, margeTerminaisonSousTraitance,
  margePrevueDevisReleve, cascadeMargeDevisReleve, sousTraitanceDuReleve,
  avertissementsReleveSousTraitance, eurMarge, eur, METHODE_CALCUL,
  RAISON_MONTANT_SOUS_TRAITE_ABSENT, MENTION_HEURES_SOUS_TRAITE, CODE_RELEVE_SOUS_TRAITE,
} from "../src/chantierFinance.mjs";
import { ligneReleve } from "../src/Renovation/releveJournalier.mjs";
import { agregerOperation } from "../src/Renovation/operationExportModele.mjs";
import { tuilesBandeauOperation } from "../src/Renovation/bandeauOperation.mjs";
import { tuilesBandeauFicheChantier } from "../src/Renovation/bandeauFicheChantier.mjs";

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const egal = (a, b, msg) => { assert.equal(a, b, msg); nb++; };
const proche = (a, b, msg) => { assert.ok(a != null && Math.abs(a - b) < 0.005, `${msg} : ${a} ≠ ${b}`); nb++; };
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const LOTS = [{ id: "plomberie", label: "Plomberie" }, { id: "peinture", label: "Peinture" }];
const FG = [{ depuis: "2026-01-01", taux: 10 }];
const ouvrage = (id, lot, { prix, heures = 0, av = 0, mat = 0 }) => ({
  id, libelle: `Ouvrage fictif ${id}`, lot_id: lot, prix_ht: prix, heures_devis: heures, cout_materiaux: mat,
  taches: [{ id: `t-${id}`, nom: `Tâche ${id}`, avancement: av, heures_estimees: heures, heures_vendues: heures }],
});
const pointage = (tache, heures, date = "2026-12-01") => ({ tache_id: tache, heures, taux_horaire: 30, date, type_pointage: "tache", ouvrier: "Ouvrier fictif" });
const ligne = (montant, nature, date = "2026-12-02") => ({ prix_total: montant, nature, lot_id: null, created_at: `${date}T10:00:00Z` });

// Chantier interne fictif : heures, matériaux, une ligne de sous-traitance d'un lot.
const INTERNE = {
  phasage: { chantier_id: "interne-fictif", ouvrages: [
    ouvrage("a", "plomberie", { prix: 8000, heures: 60, av: 50, mat: 1500 }),
    ouvrage("b", "peinture", { prix: 4000, heures: 40, av: 20, mat: 300 }),
  ], plan_travaux: { meta: {} } },
  pointages: [pointage("t-a", 35), pointage("t-b", 12)],
  commandeLignes: [ligne(900, "materiaux"), ligne(1200, "sous_traitance"), ligne(150, "dechets")],
  lots: LOTS, tauxMOPrev: 25, tauxFG: FG, aujourdhui: "2026-12-12",
};

// ── 1. Chantier interne : aucun chiffre ne bouge ─────────────────────────────
{
  const ref = JSON.stringify(computeChantierFinance(INTERNE));
  for (const chantier of [null, {}, { mode_execution: "interne" }, { mode_execution: "interne", montant_sous_traite_ht: 5000 },
    { mode_execution: "inconnu", montant_sous_traite_ht: 1 }, { mode_execution: " Sous-traité " }]) {
    egal(JSON.stringify(computeChantierFinance({ ...INTERNE, chantier })), ref, `interne identique (chantier ${JSON.stringify(chantier)})`);
  }
  const f = computeChantierFinance(INTERNE);
  ok(f.sousTraitance === null, "interne : pas de bloc sous-traitance");
  ok(f.brut.heuresVenduesChantier === 100 && f.brut.margePrevChantier != null, "interne : heures et marge prévue habituelles");
  ok(avertissementsReleveSousTraitance(f).length === 0, "interne : aucun avertissement de relevé");
  const r = ligneReleve({ inputs: INTERNE, journal: [], dateISO: "2026-12-12", completude: { statut: "complete", attendus: [], manquants: [] } });
  ok(!r.warnings.some(w => w.code === CODE_RELEVE_SOUS_TRAITE), "relevé interne : pas de marque sous-traité");
  ok(sousTraitanceDuReleve(r) === null, "relevé interne : lu interne");
  proche(margePrevueDevisReleve(r, FG), 12000 - 100 * 25 - 1800 - 100 * 10, "relevé interne : marge devis habituelle");
}

// Chantier sous-traité fictif : vendu 13 500 €, ouvrages sans heures.
const ST = (montant, commandes = []) => ({
  phasage: { chantier_id: "st-fictif", ouvrages: [
    ouvrage("p", "plomberie", { prix: 10404, heures: 3, av: 100 }), // 3 h saisies : ignorées (0 heure vendue)
    ouvrage("q", "peinture", { prix: 3096, av: 50 }),
  ], plan_travaux: { meta: {} } },
  pointages: [], commandeLignes: commandes,
  lots: LOTS, tauxMOPrev: 25, tauxFG: FG, aujourdhui: "2026-12-12",
  chantier: { mode_execution: "sous_traite", montant_sous_traite_ht: montant },
});

// ── 2. Sous-traité sans montant : la raison, jamais 0 € ──────────────────────
{
  const f = computeChantierFinance(ST(null));
  ok(f.sousTraitance?.sousTraite === true && f.sousTraitance.montant === null, "bloc sous-traitance, montant inconnu");
  egal(f.sousTraitance.raison, RAISON_MONTANT_SOUS_TRAITE_ABSENT, "raison");
  egal(f.brut.margePrevChantier, null, "marge prévue inconnue (jamais 0)");
  egal(f.brut.margePrevPctChantier, null, "% de marge prévue inconnu");
  egal(f.margePrev.valeurTexte, "montant sous-traité non renseigné", "carte : la raison à la place du chiffre");
  ok(f.margePrev.renseigne === false, "carte : non renseignée");
  egal(f.brut.margeATerminaison, null, "marge à terminaison inconnue");
  egal(f.brut.margeProbable, null, "marge probable inconnue");
  egal(f.margeProbable.valeurTexte, RAISON_MONTANT_SOUS_TRAITE_ABSENT, "marge probable : la raison");
  ok(f.warnings.some(w => w.code === "montant_sous_traite_absent"), "alerte « montant sous-traité non renseigné »");
  proche(f.brut.productionCumulee, 10404 + 1548, "production inchangée (circuit d'avancement existant)");
  proche(f.brut.margeAvancement, 10404 + 1548, "marge à l'avancement : production − coûts (aucun coût)");
  egal(eurMarge(f.brut.margePrevChantier), RAISON_MONTANT_SOUS_TRAITE_ABSENT, "eurMarge(null) → la raison");
}

// ── 3. Sous-traité avec montant : vendu − montant ────────────────────────────
{
  const f = computeChantierFinance(ST(9000, [ligne(3000, "sous_traitance"), ligne(100, "dechets")]));
  proche(f.brut.prixHTChantier, 13500, "vendu HT");
  proche(f.brut.margePrevChantier, 4500, "marge prévue = 13 500 − 9 000");
  proche(f.brut.margePrevPctChantier, 4500 / 13500 * 100, "% du vendu");
  ok(f.margePrev.valeurTexte === `+${eur(4500)}` && f.margePrev.renseigne === true, "carte marge prévue");
  ok(f.margePrev.calculDetaille.includes("montant sous-traité"), "détail du calcul en clair");
  egal(f.brut.heuresVenduesChantier, 0, "0 heure vendue");
  egal(f.brut.moPrevChantier, 0, "0 € de main-d'œuvre prévue");
  egal(f.brut.heuresRestantes, 0, "0 heure restante");
  ok(f.lots.every(l => l.heuresVendues === 0 && l.ratioDerive === null && l.ratioDeriveExact === null && l.heuresRestantesPrevues === 0), "lots : aucun ratio ni dérive");
  egal(f.brut.deriveChantier, null, "dérive du chantier non calculée");
  egal(f.heuresVendues.valeurTexte, MENTION_HEURES_SOUS_TRAITE, "heures prévues : sans objet");
  egal(f.heuresReelles.sousLabel, MENTION_HEURES_SOUS_TRAITE, "heures : sans objet, pas de % consommé");
  ok(!f.warnings.some(w => w.code === "derive_lot"), "aucune alerte de dérive");
  proche(f.brut.margeAvancement, 11952 - 3100, "marge à l'avancement = production − sous-traitance − benne");
  proche(f.brut.margeATerminaison, 13500 - 3100 - (9000 - 3000), "marge à terminaison = vendu − coûts réels − reste du contrat");
  proche(f.brut.margeProbable, f.brut.margeATerminaison, "marge probable = terminaison (pas de dérive)");
  proche(f.sousTraitance.resteSousTraitance, 6000, "part du contrat pas encore facturée");
  // Contrat entièrement facturé, et au-delà : le reste ne descend pas sous 0.
  const g = computeChantierFinance(ST(9000, [ligne(9500, "sous_traitance")]));
  proche(g.brut.margeATerminaison, 13500 - 9500, "facturé au-delà du contrat : coûts réels seulement");
  const t = margeTerminaisonSousTraitance({ vendu: 100, montantSousTraite: 60, coutsReels: 20, coutSousTraitance: 20 });
  proche(t.valeur, 40, "fonction pure : 100 − 20 − (60 − 20)");
  egal(margePrevueSousTraitance({ vendu: 100, montantSousTraite: "" }).valeur, null, "montant vide → inconnu");
  egal(margePrevueSousTraitance({ vendu: 100, montantSousTraite: "1 000,50" }).valeur, 100 - 1000.5, "montant saisi en texte");
  ok(METHODE_CALCUL.some(m => m.cle === "sousTraitance" && /vendu HT − montant HT du contrat/.test(m.formule)), "méthode de calcul : explication en français");
  egal(f.margePrev.formule, METHODE_CALCUL.find(m => m.cle === "sousTraitance").formule, "même explication sur la carte");
}

// ── 4. Relevé journalier → Bilan : la même marge ─────────────────────────────
{
  const completude = { statut: "complete", attendus: [], manquants: [] };
  const r = ligneReleve({ inputs: ST(9000, [ligne(3000, "sous_traitance")]), journal: [], dateISO: "2026-12-12", completude });
  const w = r.warnings.find(x => x.code === CODE_RELEVE_SOUS_TRAITE);
  ok(w && w.montant_sous_traite_ht === 9000, "relevé : marque sous-traité avec le montant");
  ok(r.heures_vendues === 0 && r.mo_prev === 0, "relevé : 0 heure vendue, 0 € de MO prévue");
  proche(margePrevueDevisReleve(r, FG), 4500, "Bilan : marge devis = même chiffre que la fiche");
  proche(r.marge_terminaison, 13500 - 3000 - 6000, "relevé : marge à terminaison");
  const c = cascadeMargeDevisReleve(r, FG);
  ok(c.disponible && c.sousTraite && c.devisComparable === false && Math.abs(c.devis - 4500) < 0.01, "cascade : pas de décomposition d'heures");
  const r0 = ligneReleve({ inputs: ST(null), journal: [], dateISO: "2026-12-12", completude });
  egal(margePrevueDevisReleve(r0, FG), null, "Bilan sans montant : marge devis inconnue");
  ok(r0.marge_terminaison === null && r0.marge_probable === null, "relevé sans montant : projections inconnues, jamais 0");
  const c0 = cascadeMargeDevisReleve(r0, FG);
  ok(c0.disponible === false && c0.raison === RAISON_MONTANT_SOUS_TRAITE_ABSENT, "cascade sans montant : la raison");
}

// ── 5. Opération : total inconnu si un logement l'est ────────────────────────
{
  const fi = computeChantierFinance(INTERNE);
  const fs = computeChantierFinance(ST(9000));
  const f0 = computeChantierFinance(ST(null));
  const ops = [{ id: "i" }, { id: "s" }];
  const avec = agregerOperation(ops, { i: { finance: fi }, s: { finance: fs } });
  proche(avec.margePrev, fi.brut.margePrevChantier + 4500, "total = somme des marges prévues");
  const seul = agregerOperation([{ id: "i" }], { i: { finance: fi } });
  proche(seul.margePrev, fi.brut.margePrevChantier, "opération interne seule : inchangé");
  const sans = agregerOperation(ops, { i: { finance: fi }, s: { finance: f0 } });
  ok(sans.margePrev === null && sans.margePrevPct === null && sans.margeProbable === null && sans.margeATerminaison === null,
    "logement sans montant : total inconnu, jamais compté 0");
  egal(sans.nbMargesInconnues, 1, "nombre de logements en cause");
  const tuile = tuilesBandeauOperation({ charge: true, agg: sans, eur, qcd: {} }).find(t => t.cle === "marges");
  ok(tuile.valeur.includes(RAISON_MONTANT_SOUS_TRAITE_ABSENT) && !tuile.valeur.includes("0 €"), "bandeau de l'opération : la raison");
  const tf = tuilesBandeauFicheChantier({ charge: true, aPhasage: true, finances: { prixVendu: 13500, fin: f0, margeProbable: null }, eur,
    margePrevue: { renseigne: false, valeur: null, raison: RAISON_MONTANT_SOUS_TRAITE_ABSENT } }).find(t => t.cle === "marges");
  ok(tf.sous.includes(RAISON_MONTANT_SOUS_TRAITE_ABSENT), "bandeau de la fiche : la raison");
}

// ── 6. Branchements : chaque écran passe le chantier au même module ─────────
{
  ok(/chantier: chantierParId\[ph\.chantier_id\] \|\| null/.test(lire("api/_partage/donneesFinanceChantiers.js")), "relevés, cron, historique : chantier transmis");
  ok(/"chantiers", "id, mode_execution, montant_sous_traite_ht"/.test(lire("api/_partage/donneesFinanceChantiers.js")), "relevés : mode et montant lus");
  ok(/cf\.avertissementsReleveSousTraitance\(fin\)/.test(lire("api/cron-snapshot-hebdo.js")), "relevé hebdomadaire : marque sous-traité");
  ok(/chantier: rattaches\.get\(ph\.chantier_id\)/.test(lire("src/Renovation/financeOperations.mjs")), "opération : chantier transmis");
  ok(/chantier: chantierFinance,/.test(lire("src/Renovation/PhasageV2.jsx")), "phasage : chantier transmis");
  const pc = lire("src/Renovation/PageChantiers.jsx");
  ok((pc.match(/contexteMarges, (selectedChantier|c|chantier)\)/g) || []).length === 3, "fiche et liste des chantiers : chantier transmis");
  ok(/const stFiche = finances\.fin\?\.sousTraitance/.test(pc), "fiche : marge prévue du module pour un sous-traité");
  ok(/chantier: chantiers\.find\(c => c\.id === ph\.chantier_id\)/.test(lire("src/Renovation/BilanSemaine.jsx")), "Bilan semaine : chantier transmis");
  ok(/sousTraitanceDuReleve\(fin\)/.test(lire("src/Renovation/bilanPeriodeV3.mjs")), "Bilan période : marge devis du sous-traité");
  ok(/chantier: c,/.test(lire("src/Renovation/operationExportData.js")), "export de l'opération : chantier transmis");
}

console.log(`verif-marge-sous-traitance : OK (${nb} contrôles, données fictives)`);
