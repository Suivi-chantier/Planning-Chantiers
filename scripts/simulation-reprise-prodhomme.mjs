// scripts/simulation-reprise-prodhomme.mjs — script PONCTUEL (non branché en
// CI) de la tâche 9 du projet « Chantiers sous-traités » : simulation, EN
// MÉMOIRE, de la reprise des deux chantiers PROD'HOMME avec les VRAIS modules
// de calcul (chantierFinance.mjs, releveJournalier.mjs, avancementSousTraite.mjs).
//
// N'écrit RIEN en base. Il lit un export JSON fait en lecture seule par le
// connecteur Supabase (chantiers, phasages, journal d'avancement, pointages,
// lignes de commande, réglages, relevés des deux chantiers PROD'HOMME), puis :
//   AVANT : les chantiers tels qu'ils sont en base (Interne, tâches sans nom) ;
//   APRÈS : la transformation de la migration de reprise appliquée en mémoire
//           (mode « sous_traite », tâche gérée « Réalisé par le sous-traitant »
//           construite par avancementSousTraite.nouvelleTacheSousTraitance au
//           même %, et les 8 lignes « reconstitution » que la migration ajoute
//           au journal) ;
// et compare avancement, production (aujourd'hui, au 11/12 et au 12/12, par
// le journal), relevé du jour et marges.
//
// Usage : node scripts/simulation-reprise-prodhomme.mjs <export.json> [sortie.md]
import { readFileSync, writeFileSync } from "node:fs";
import * as F from "../src/chantierFinance.mjs";
import * as R from "../src/Renovation/releveJournalier.mjs";
import * as ST from "../src/Renovation/avancementSousTraite.mjs";

const [exportJson, sortie] = process.argv.slice(2);
if (!exportJson) {
  console.error("Usage : node scripts/simulation-reprise-prodhomme.mjs <export.json> [sortie.md]");
  process.exit(1);
}
const base = JSON.parse(readFileSync(exportJson, "utf8"));
const AUJ = base.exporte_le;
const cfg = base.config || {};
const lots = (cfg.lots_travaux?.items || []).map((l, i) => ({ id: l.id || `lot_${i}`, label: l.label || `Lot ${i + 1}`, couleur: "#888888" }));
const grouper = (liste) => { const m = {}; (liste || []).forEach(x => { (m[x.chantier_id] ||= []).push(x); }); return m; };
const ptsBy = grouper(base.pointages), clBy = grouper(base.lignes), achatsBy = grouper(base.achats);
const inputsPour = (ph, chantier) => ({
  phasage: ph, pointages: ptsBy[ph.chantier_id] || [], commandeLignes: clBy[ph.chantier_id] || [],
  tauxHoraires: cfg.taux_horaires || {}, tauxMOPrev: parseFloat(cfg.taux_mo_previsionnel) || 0, lots,
  pctFacture: null, materiauxById: {}, tauxFG: cfg.fg_taux_horaires ?? null, aujourdhui: AUJ,
  achatsTermines: achatsBy[ph.chantier_id] || [], seuilsMarges: cfg.seuils_marges ?? null,
  derivesHistoriques: cfg.derives_historiques_lots?.lots ?? null, chantier,
});

// ── La transformation de la migration, en mémoire ───────────────────────────
// Tâche « sans nom créée à la main » : nom vide, pas gérée par l'application.
const estTacheSansNom = (t) => !ST.estTacheGereeSousTraitance(t) && String(t?.nom ?? "").trim() === "";
function reprendrePhasage(ph) {
  const lignesJournal = [];
  const ouvrages = ph.ouvrages.map(o => {
    const taches = o.taches || [];
    if (taches.length === 0 || !taches.every(estTacheSansNom)) return o; // Peinture : inchangée, sans tâche
    const pct = F.avancementOuvrage(o); // même % (ici 100)
    const t = ST.nouvelleTacheSousTraitance(o, pct);
    const ancienne = base.journal.filter(l => taches.some(x => x.id === l.tache_id))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    lignesJournal.push({ chantier_id: ph.chantier_id, ouvrage_id: o.id, tache_id: t.id, source: "reconstitution",
      avancement_avant: 0, avancement_apres: pct, date_realisation: ancienne.date_realisation, created_at: `${AUJ}T23:00:00+00:00` });
    return { ...o, taches: [t] };
  });
  return { phasage: { ...ph, ouvrages }, lignesJournal };
}

const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const eur = (n) => (n == null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const txt = (ind) => ind?.valeurTexte ?? "—";
const completude = { statut: "complete", attendus: [], manquants: [] };

const lignes = [];
let toutIdentique = true;
for (const c of base.chantiers) {
  const ph = base.phasages.find(p => p.chantier_id === c.id);
  const journalAvant = base.journal.filter(l => l.chantier_id === c.id);
  const { phasage: phApres, lignesJournal } = reprendrePhasage(ph);
  const journalApres = [...journalAvant, ...lignesJournal];
  const cApres = { ...c, mode_execution: "sous_traite" };
  const mesure = (phx, cx, jx) => {
    const fin = F.computeChantierFinance(inputsPour(phx, cx));
    const rel = R.ligneReleve({ inputs: inputsPour(phx, cx), journal: jx, dateISO: AUJ, completude });
    const prodAu = (d) => F.productionPeriode({ ouvrages: phx.ouvrages, journal: jx, au: d }).valeur;
    return {
      avancement: F.avancementChantier(phx.ouvrages),
      parOuvrage: phx.ouvrages.map(o => F.avancementOuvrage(o)),
      production: fin.brut.productionCumulee,
      prod11: prodAu("2026-12-11"), prod12: prodAu("2026-12-12"),
      releveAvancement: rel.avancement, releveProduction: rel.production_cumulee,
      margeAvancement: fin.brut.margeAvancement,
      margePrev: txt(fin.margePrev), margeProbable: txt(fin.margeProbable), margeTerm: txt(fin.margeATerminaison),
      heures: txt(fin.heuresVendues),
      tachesGerees: phx.ouvrages.reduce((s, o) => s + (o.taches || []).filter(ST.estTacheGereeSousTraitance).length, 0),
      tachesSansNom: phx.ouvrages.reduce((s, o) => s + (o.taches || []).filter(estTacheSansNom).length, 0),
    };
  };
  const A = mesure(ph, c, journalAvant), P = mesure(phApres, cApres, journalApres);
  const memes = ["avancement", "production", "prod11", "prod12", "releveAvancement", "releveProduction", "margeAvancement"]
    .every(k => r2(A[k]) === r2(P[k])) && JSON.stringify(A.parOuvrage) === JSON.stringify(P.parOuvrage);
  if (!memes) toutIdentique = false;
  lignes.push({ c, A, P, memes, nbLignesJournal: lignesJournal.length, phApres });
}

const md = [];
md.push(`# Simulation de la reprise PROD'HOMME (tâche 9) — en mémoire, rien n'est écrit`);
md.push("");
md.push(`Données réelles : export en lecture seule de la base du ${AUJ}. Modules de calcul de origin/main. Aucune écriture en base.`);
md.push("");
md.push("| Chantier | Indicateur | Avant (en base) | Après reprise (simulation) |");
md.push("|---|---|---:|---:|");
for (const { c, A, P, nbLignesJournal } of lignes) {
  const n = c.nom;
  md.push(`| ${n} | Mode d'exécution | interne | sous-traité |`);
  md.push(`| ${n} | Tâches sans nom / tâches gérées | ${A.tachesSansNom} / ${A.tachesGerees} | ${P.tachesSansNom} / ${P.tachesGerees} |`);
  md.push(`| ${n} | Avancement par ouvrage (%) | ${A.parOuvrage.join(" · ")} | ${P.parOuvrage.join(" · ")} |`);
  md.push(`| ${n} | Avancement du chantier | ${A.avancement} % | ${P.avancement} % |`);
  md.push(`| ${n} | Production cumulée | ${eur(r2(A.production))} | ${eur(r2(P.production))} |`);
  md.push(`| ${n} | Production au 11/12 (journal) | ${eur(r2(A.prod11))} | ${eur(r2(P.prod11))} |`);
  md.push(`| ${n} | Production au 12/12 (journal) | ${eur(r2(A.prod12))} | ${eur(r2(P.prod12))} |`);
  md.push(`| ${n} | Relevé du jour : avancement / production | ${A.releveAvancement} % / ${eur(r2(A.releveProduction))} | ${P.releveAvancement} % / ${eur(r2(P.releveProduction))} |`);
  md.push(`| ${n} | Marge à l'avancement | ${eur(r2(A.margeAvancement))} | ${eur(r2(P.margeAvancement))} |`);
  md.push(`| ${n} | Marge prévue | ${A.margePrev} | ${P.margePrev} |`);
  md.push(`| ${n} | Marge probable | ${A.margeProbable} | ${P.margeProbable} |`);
  md.push(`| ${n} | Heures vendues | ${A.heures} | ${P.heures} |`);
  md.push(`| ${n} | Lignes ajoutées au journal (source reconstitution) | — | ${nbLignesJournal} |`);
}
md.push("");
md.push(`Avancement, production (cumulée, au 11/12, au 12/12, relevé du jour) et marge à l'avancement identiques : ${toutIdentique ? "OUI" : "NON"}.`);
const tache = lignes[0].phApres.ouvrages.find(o => (o.taches || []).length)?.taches[0];
md.push("");
md.push(`Forme de la tâche gérée écrite (exemple, ouvrage ${lignes[0].phApres.ouvrages[0].id}) : \`${JSON.stringify(tache)}\``);
const texte = md.join("\n");
if (sortie) writeFileSync(sortie, texte + "\n");
console.log(texte);
process.exit(toutIdentique ? 0 : 1);
