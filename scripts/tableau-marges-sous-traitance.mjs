// scripts/tableau-marges-sous-traitance.mjs — script PONCTUEL (non branché en
// CI) de la tâche 5 du projet « Chantiers sous-traités » : tableau avant /
// après sur les VRAIS chantiers.
//
// N'écrit RIEN en base. Il lit un export JSON de la base (fait en lecture
// seule par le connecteur Supabase : chantiers non archivés, phasages,
// pointages, lignes de commande, avoirs, écarts de facture, achats terminés,
// réglages, dernier relevé journalier de chaque chantier) et calcule chaque
// chantier deux fois :
//   - AVANT : le module tel qu'il est en ligne (copie de origin/main) ;
//   - APRÈS : le module de cette branche, avec le réglage de sous-traitance
//     du chantier transmis (comme le font désormais les écrans et le serveur).
// Mêmes entrées que le relevé journalier (api/_partage/donneesFinanceChantiers.js).
//
// Puis une SIMULATION, en mémoire seulement, de PROD'HOMME passé en
// sous-traité : sans montant, puis avec un MONTANT FICTIF DE TEST.
//
// Usage :
//   git archive origin/main src | tar -x -C <dossier-avant>
//   node scripts/tableau-marges-sous-traitance.mjs <export.json> <dossier-avant> [sortie.md]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const [exportJson, dossierAvant, sortie] = process.argv.slice(2);
if (!exportJson || !dossierAvant) {
  console.error("Usage : node scripts/tableau-marges-sous-traitance.mjs <export.json> <dossier-avant> [sortie.md]");
  process.exit(1);
}
const avantURL = (f) => pathToFileURL(path.resolve(dossierAvant, f)).href;
const AV = await import(avantURL("src/chantierFinance.mjs"));
const AVR = await import(avantURL("src/Renovation/releveJournalier.mjs"));
const AVO = await import(avantURL("src/Renovation/operationExportModele.mjs"));
const AP = await import("../src/chantierFinance.mjs");
const APR = await import("../src/Renovation/releveJournalier.mjs");
const APO = await import("../src/Renovation/operationExportModele.mjs");

const base = JSON.parse(readFileSync(exportJson, "utf8"));
const AUJ = base.exporte_le || "2026-12-12";
const cfg = base.config || {};

// ── Entrées : même assemblage que chargerDonneesFinance (serveur) ──────────
const normNom = (s) => (s || "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const tauxHoraires = cfg.taux_horaires || {};
const tauxFG = cfg.fg_taux_horaires ?? null;
const tauxMOPrev = parseFloat(cfg.taux_mo_previsionnel) || 0;
const items = cfg.lots_travaux?.items;
const lots = Array.isArray(items) && items.length > 0
  ? items.map((l, i) => ({ id: l.id || `lot_${i}`, label: l.label || `Lot ${i + 1}`, couleur: l.couleur || l.color || "#888888" })) : [];
const seuilsMarges = cfg.seuils_marges ?? null;
const derivesHistoriques = cfg.derives_historiques_lots?.lots ?? null;
const grouper = (liste) => { const m = {}; (liste || []).forEach(x => { (m[x.chantier_id] ||= []).push(x); }); return m; };
const ptsBy = grouper(base.pointages);
const clBy = grouper(base.lignes);
(base.avoirs || []).forEach(c => { (clBy[c.chantier_id] ||= []).push({ id: `avoir-${c.id}`, chantier_id: c.chantier_id,
  libelle: "Avoir fournisseur", prix_total: Number(c.montant_ht), created_at: `${c.date_imputation}T12:00:00Z`, nature: "autre" }); });
(base.factureCouts || []).forEach(c => { if (!c.chantier_id) return; (clBy[c.chantier_id] ||= []).push({ id: `facture-cout-${c.id}`, chantier_id: c.chantier_id,
  libelle: c.nature === "frais" ? "Frais de facture fournisseur" : "Écart de facture fournisseur",
  prix_total: Number(c.montant_ht), created_at: `${c.date_imputation}T12:00:00Z`, nature: "autre" }); });
const achatsBy = grouper(base.achats);
const parChantier = {};
(base.phasages || []).forEach(ph => { const cur = parChantier[ph.chantier_id];
  if (!cur || String(ph.updated_at || "") > String(cur.updated_at || "")) parChantier[ph.chantier_id] = ph; });
const pctFactureParNom = {};
(() => { const av = cfg.etats_financiers?.avancement; const pid = av?.periods?.[0]?.id; if (!pid || !Array.isArray(av?.rows)) return;
  av.rows.forEach(row => { const v = row.values?.[pid]; const n = normNom(v?.chantier || row.chantier); if (!n) return;
    const raw = parseFloat(String(v?.pctFacture ?? "").replace(",", ".")); if (!Number.isFinite(raw)) return;
    pctFactureParNom[n] = Math.abs(raw) > 1 ? raw / 100 : raw; }); })();
const inputsPour = (ph, chantier) => ({
  phasage: ph, pointages: ptsBy[ph.chantier_id] || [], commandeLignes: clBy[ph.chantier_id] || [],
  tauxHoraires, tauxMOPrev, lots, pctFacture: pctFactureParNom[normNom(ph.chantier_nom)] ?? null, materiauxById: {},
  tauxFG, aujourdhui: AUJ, achatsTermines: achatsBy[ph.chantier_id] || [], seuilsMarges, derivesHistoriques,
  ...(chantier !== undefined ? { chantier } : {}),
});

// ── Calcul avant / après ────────────────────────────────────────────────────
const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const eurTxt = (n) => (n == null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const sansCle = (o, k) => { const { [k]: _, ...reste } = o; return reste; };
const completude = { statut: "complete", attendus: [], manquants: [] };
const lignes = [];
let ecartMaxEur = 0, ecartMaxPts = 0, nbIdentiques = 0, nbCalcules = 0;
const finAvant = {}, finApres = {};
for (const c of [...base.chantiers].sort((a, b) => a.nom.localeCompare(b.nom, "fr"))) {
  const ph = parChantier[c.id];
  if (!ph) { lignes.push({ c, sansPhasage: true }); continue; }
  const av = AV.computeChantierFinance(inputsPour(ph));
  const ap = AP.computeChantierFinance(inputsPour(ph, c));
  finAvant[c.id] = av; finApres[c.id] = ap;
  nbCalcules++;
  // Résultat complet identique (tous les indicateurs, textes et ventilations) ?
  const identique = JSON.stringify(av) === JSON.stringify(sansCle(ap, "sousTraitance")) && ap.sousTraitance === null;
  if (identique) nbIdentiques++;
  // Relevé journalier du jour, avant / après (colonnes écrites en base).
  const relAv = AVR.ligneReleve({ inputs: inputsPour(ph), journal: [], dateISO: AUJ, completude });
  const relAp = APR.ligneReleve({ inputs: inputsPour(ph, c), journal: [], dateISO: AUJ, completude });
  const releveIdentique = JSON.stringify(relAv) === JSON.stringify(relAp);
  const v = (f) => ({ prev: f.brut.margePrevChantier, avc: f.brut.margeAvancement, prod: f.brut.productionCumulee,
    term: f.brut.margeATerminaison, prob: f.brut.margeProbable, vendu: f.brut.prixHTChantier, hv: f.brut.heuresVenduesChantier });
  const A = v(av), P = v(ap);
  const ecarts = ["prev", "avc", "prod", "term", "prob", "vendu", "hv"].map(k => (A[k] == null && P[k] == null ? 0 : A[k] == null || P[k] == null ? Infinity : Math.abs(P[k] - A[k])));
  const ecartEur = Math.max(...ecarts);
  const pct = (x, d) => (d > 0 && x != null ? (x / d) * 100 : null);
  const ecartPts = Math.max(...[["prev", "vendu"], ["avc", "prod"], ["prob", "vendu"]].map(([k, d]) => {
    const a = pct(A[k], A[d]), p = pct(P[k], P[d]); return a == null && p == null ? 0 : a == null || p == null ? Infinity : Math.abs(p - a); }));
  ecartMaxEur = Math.max(ecartMaxEur, ecartEur); ecartMaxPts = Math.max(ecartMaxPts, ecartPts);
  lignes.push({ c, A, P, ecartEur, ecartPts, identique, releveIdentique });
}

// Bilan : marge devis relue dans le VRAI dernier relevé de chaque chantier.
const relevesBilan = (base.releves || []).map(r => {
  const a = AV.margePrevueDevisReleve(r, tauxFG), p = AP.margePrevueDevisReleve(r, tauxFG);
  const ca = AV.cascadeMargeDevisReleve(r, tauxFG), cp = AP.cascadeMargeDevisReleve(r, tauxFG);
  return { chantier_id: r.chantier_id, date: r.date_releve, a, p, identique: a === p && JSON.stringify(ca) === JSON.stringify(cp) };
});

// Opérations : total des logements (agregerOperation), avant / après.
const ops = {};
base.chantiers.forEach(c => { if (c.operation_id && finAvant[c.id]) (ops[c.operation_id] ||= []).push(c); });
const opsComparees = Object.entries(ops).map(([id, cs]) => {
  const a = AVO.agregerOperation(cs, Object.fromEntries(cs.map(c => [c.id, { finance: finAvant[c.id] }])));
  const p = APO.agregerOperation(cs, Object.fromEntries(cs.map(c => [c.id, { finance: finApres[c.id] }])));
  return { id, identique: JSON.stringify(a) === JSON.stringify(sansCle(p, "nbMargesInconnues")) && p.nbMargesInconnues === 0 };
});

// ── Simulation PROD'HOMME (en mémoire, rien n'est écrit en base) ────────────
const ID_PH = "prodhomme-les-ponts-de-ce-1796977480088";
const cPH = base.chantiers.find(c => c.id === ID_PH);
const MONTANT_FICTIF = 9000; // montant fictif de test : ce n'est PAS le contrat réel
const sim = (montant) => AP.computeChantierFinance(inputsPour(parChantier[ID_PH], { ...cPH, mode_execution: "sous_traite", montant_sous_traite_ht: montant }));
const simInterne = finApres[ID_PH];
const simSans = sim(null);
const simAvec = sim(MONTANT_FICTIF);

// ── Sortie ──────────────────────────────────────────────────────────────────
const md = [];
md.push(`# Tableau avant / après — marges des chantiers (tâche 5, chantiers sous-traités)`);
md.push("");
md.push(`Données réelles : export en lecture seule de la base du ${AUJ} (${base.chantiers.length} chantiers non archivés, ${nbCalcules} avec un phasage). Avant = module en ligne (origin/main) ; après = module de la branche. Aucune écriture en base.`);
md.push("");
md.push(`- Chantiers internes : ${base.chantiers.filter(c => c.mode_execution !== "sous_traite").length} / ${base.chantiers.length}.`);
md.push(`- Résultat complet de computeChantierFinance identique (tous indicateurs, textes, ventilations) : ${nbIdentiques} / ${nbCalcules}.`);
md.push(`- Relevé journalier du jour identique (toutes colonnes) : ${lignes.filter(l => l.releveIdentique).length} / ${nbCalcules}.`);
md.push(`- Bilan, marge devis relue dans le dernier relevé réel : identique pour ${relevesBilan.filter(r => r.identique).length} / ${relevesBilan.length} relevés.`);
md.push(`- Totaux d'opération identiques : ${opsComparees.filter(o => o.identique).length} / ${opsComparees.length} opérations.`);
md.push(`- Écart maximal : ${ecartMaxEur} € et ${ecartMaxPts} point de marge.`);
md.push("");
md.push("| Chantier | Mode | Marge prévue avant | après | Marge à l'avancement avant | après | Production avant | après | Marge probable avant | après | Écart |");
md.push("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
lignes.forEach(l => {
  if (l.sansPhasage) { md.push(`| ${l.c.nom} | ${l.c.mode_execution} | pas de phasage | | | | | | | | — |`); return; }
  md.push(`| ${l.c.nom} | ${l.c.mode_execution} | ${eurTxt(r2(l.A.prev))} | ${eurTxt(r2(l.P.prev))} | ${eurTxt(r2(l.A.avc))} | ${eurTxt(r2(l.P.avc))} | ${eurTxt(r2(l.A.prod))} | ${eurTxt(r2(l.P.prod))} | ${eurTxt(r2(l.A.prob))} | ${eurTxt(r2(l.P.prob))} | ${l.ecartEur} € / ${l.ecartPts} pt${l.identique ? "" : " ⚠"} |`);
});
md.push("");
md.push(`## Simulation PROD'HOMME LES PONTS DE CE (en mémoire, rien n'est écrit)`);
md.push("");
md.push(`Le chantier est aujourd'hui « Interne » en base. On le calcule comme s'il était « Sous-traité ». Le montant de ${eurTxt(MONTANT_FICTIF)} HT est un **montant fictif de test**, pas le contrat réel.`);
md.push("");
md.push("| Cas | Vendu HT | Heures prévues | Marge prévue | Production | Marge à l'avancement | Marge à terminaison | Marge probable |");
md.push("|---|---:|---:|---|---:|---:|---|---|");
const ligneSim = (nom, f) => md.push(`| ${nom} | ${eurTxt(r2(f.brut.prixHTChantier))} | ${f.heuresVendues.valeurTexte} | ${f.margePrev.valeurTexte} | ${eurTxt(r2(f.brut.productionCumulee))} | ${eurTxt(r2(f.brut.margeAvancement))} | ${f.margeATerminaison.valeurTexte} | ${f.margeProbable.valeurTexte} |`);
ligneSim("Interne (réel, aujourd'hui)", simInterne);
ligneSim("Sous-traité, sans montant (simulation)", simSans);
ligneSim(`Sous-traité, montant fictif de test ${eurTxt(MONTANT_FICTIF)} (simulation)`, simAvec);
md.push("");
md.push(`Explication affichée (sous-traité, montant fictif) : ${simAvec.margePrev.calculDetaille}`);
md.push(`Alerte sans montant : ${simSans.warnings.find(w => w.code === "montant_sous_traite_absent")?.message || "—"}`);
const texte = md.join("\n");
if (sortie) writeFileSync(sortie, texte + "\n");
console.log(texte);
