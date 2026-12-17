// Vérification de la tâche 1 du projet « Production sous-traitée à part »
// (docs/projets/production-sous-traitee-a-part.md) : le module pur
// src/Renovation/productionSousTraiteeV1.mjs.
//
// Exemple issu des tests, données fictives : chantiers, relevés, montants et
// heures sont inventés pour le calcul.
//
//   - nos équipes + sous-traitance = total, au centime ;
//   - critère : la marque « chantier_sous_traite » du relevé de FIN, pas le
//     réglage actuel du chantier ;
//   - production inconnue → part inconnue (null), jamais 0 € ;
//   - chantier sans relevé de fin → nature inconnue, parts inconnues s'il a produit ;
//   - 0 € de sous-traitance seulement quand c'est vrai ;
//   - € par heure calculé sur nos équipes seulement ;
//   - le module ne recalcule rien : il range les montants reçus, et branché
//     sur productionSemaineV1 il redonne le même total au centime ;
//   - module pur (aucun Supabase, aucune horloge), façade .js, une seule explication.
//
//   node scripts/verif-production-sous-traitee.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  separerProductionSousTraiteeV1, joindreRelevesFinV1, natureProductionReleveV1,
  EXPLICATION_PRODUCTION_SOUS_TRAITEE, NATURE_NOS_EQUIPES, NATURE_SOUS_TRAITANCE,
} from "../src/Renovation/productionSousTraiteeV1.mjs";
import { productionSemaineV1 } from "../src/Renovation/productionJourneeV1.mjs";
import { CODE_RELEVE_SOUS_TRAITE } from "../src/chantierFinance.mjs";

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const egal = (a, b, msg) => { assert.equal(a, b, msg); nb++; };
const lire = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const MARQUE = [{ code: CODE_RELEVE_SOUS_TRAITE, gravite: "info", montant_sous_traite_ht: 9000 }];
const rel = (chantier_id, date_releve, production_cumulee, warnings = [], extra = {}) =>
  ({ chantier_id, date_releve, avancement: 50, production_cumulee, warnings, ...extra });

// ── 1. Nature d'un relevé ────────────────────────────────────────────────────
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, MARQUE)), NATURE_SOUS_TRAITANCE, "marque → sous-traitance");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [])), NATURE_NOS_EQUIPES, "sans marque → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, null)), NATURE_NOS_EQUIPES, "warnings absent → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [{ code: "autre" }])), NATURE_NOS_EQUIPES, "autre avertissement → nos équipes");
egal(natureProductionReleveV1(null), null, "pas de relevé → nature inconnue");

// ── 2. Séparation simple, somme au centime ──────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({
    lignes: [
      { chantierId: "A", nom: "Chantier fictif A", montant: 1234.56, releveFin: rel("A", "2026-01-09", 0) },
      { chantierId: "B", nom: "Chantier fictif B", montant: 0.1, releveFin: rel("B", "2026-01-09", 0) },
      { chantierId: "S", nom: "Sous-traité fictif S", montant: 0.2, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
      { chantierId: "T", nom: "Sous-traité fictif T", montant: 10404, releveFin: rel("T", "2026-01-09", 0, MARQUE) },
    ],
    heuresNosEquipes: 10,
  });
  egal(r.total.montant, 11638.86, "total");
  egal(r.nosEquipes.montant, 1234.66, "nos équipes");
  egal(r.sousTraitance.montant, 10404.2, "sous-traitance");
  egal(Math.round((r.nosEquipes.montant + r.sousTraitance.montant) * 100), Math.round(r.total.montant * 100), "équipes + sous-traitance = total au centime");
  egal(r.eurParHeureNosEquipes, 123.47, "€ / h sur nos équipes seulement (1 234,66 ÷ 10)");
  egal(r.sousTraitance.chantiers.map(c => c.chantierId).join(","), "S,T", "détail des chantiers sous-traités");
  egal(r.nosEquipes.nbChantiers, 2, "deux chantiers d'équipe");
  egal(r.explication, EXPLICATION_PRODUCTION_SOUS_TRAITEE, "même explication rendue");
  ok(/dont nos équipes 1 235 € · dont sous-traitance 10 404 €/.test(r.texteDont.replace(/\u202f|\u00a0/g, " ")), `texte « dont » : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("Sous-traité fictif T"), "texte des chantiers sous-traités");
}

// ── 3. Critère = relevé de fin, pas le réglage du chantier ──────────────────
{
  // Un chantier passé en sous-traitance après la période : réglage actuel
  // « sous-traité » mais relevé de fin sans marque → reste à nos équipes.
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 500, sous_traite: true, mode_execution: "sous_traite", releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(r.nosEquipes.montant, 500, "le réglage actuel ne réécrit pas le passé");
  egal(r.sousTraitance.montant, 0, "0 € de sous-traitance : vrai, tous les chantiers sont classés");
}

// ── 4. Production inconnue : jamais 0 € ─────────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "S", montant: null, releveFin: rel("S", "2026-01-09", null, MARQUE) },
  ], heuresNosEquipes: 3 });
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue, pas 0 €");
  egal(r.total.montant, null, "total inconnu");
  egal(r.total.montantConnu, 300, "montant connu gardé pour « total incomplet »");
  egal(r.nosEquipes.montant, 300, "nos équipes reste connu (chantier classé)");
  egal(r.eurParHeureNosEquipes, 100, "€ / h équipes reste calculable");
  ok(r.texteDont.includes("dont sous-traitance inconnue"), `texte : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("production inconnue"), "chantier inconnu nommé");
}

// ── 5. Chantier sans relevé de fin : nature inconnue ────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 50, releveFin: null },
  ], heuresNosEquipes: 3 });
  egal(r.total.montant, 350, "le total reste juste");
  egal(r.nosEquipes.montant, null, "nos équipes inconnu : X peut en faire partie");
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue : X peut en faire partie");
  egal(r.eurParHeureNosEquipes, null, "€ / h équipes inconnu, jamais un ratio faux");
  egal(r.natureInconnue.nbChantiers, 1, "chantier rangé à part");
  ok(r.texteDont.includes("sans relevé"), "impossibilité visible dans le texte");
  const r0 = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 0, releveFin: null },
  ] });
  egal(r0.nosEquipes.montant, 300, "nature inconnue à 0 € : ne change rien");
  egal(r0.sousTraitance.montant, 0, "et la sous-traitance reste 0 €");
}

// ── 6. Cas limites ──────────────────────────────────────────────────────────
{
  const v = separerProductionSousTraiteeV1({ lignes: [] });
  egal(v.total.montant, 0, "aucune ligne → 0 €");
  egal(v.eurParHeureNosEquipes, null, "sans heures → pas de € / h");
  const h0 = separerProductionSousTraiteeV1({ lignes: [{ chantierId: "A", montant: 10, releveFin: rel("A", "2026-01-09", 0) }], heuresNosEquipes: 0 });
  egal(h0.eurParHeureNosEquipes, null, "0 heure → pas de € / h (jamais une division par zéro)");
  const neg = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "S", montant: -120.5, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
    { chantierId: "A", montant: 20, releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(neg.sousTraitance.montant, -120.5, "correction négative gardée telle quelle");
  egal(neg.total.montant, -100.5, "total avec correction");
  const sansId = separerProductionSousTraiteeV1({ lignes: [{ montant: 99 }, null] });
  egal(sansId.total.nbChantiers, 0, "ligne sans chantier ignorée");
}

// ── 7. Branché sur productionSemaineV1 : aucun recalcul, même total ─────────
{
  // Semaine fictive 2026-W02 (lundi 05/01 → vendredi 09/01), départ = dimanche 04/01.
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1850.35),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-07", 5000.1, MARQUE), rel("S", "2026-01-09", 7200.4, MARQUE),
  ];
  const sem = productionSemaineV1({ date: "2026-01-09", releves, chantiers });
  const lignes = joindreRelevesFinV1({ lignes: Object.values(sem.parChantier), releves, dateFin: sem.dateFin });
  egal(lignes.find(l => l.chantierId === "S").releveFin.date_releve, "2026-01-09", "relevé de fin = dernier au plus tard à la fin de semaine");
  const r = separerProductionSousTraiteeV1({ lignes, heuresNosEquipes: 7 });
  egal(r.total.montant, sem.total, "total identique au centime à productionSemaineV1");
  egal(r.sousTraitance.montant, 7200.4, "part sous-traitée = production du chantier marqué");
  egal(r.nosEquipes.montant, 850.35, "nos équipes = total − sous-traitance");
  egal(r.eurParHeureNosEquipes, 121.48, "€ / h nos équipes");
  egal(lignes.find(l => l.chantierId === "A").montant, sem.parChantier.A.montant, "montant par chantier non modifié");
}

// ── 8. Module pur, façade, explication unique ───────────────────────────────
{
  const src = lire("src/Renovation/productionSousTraiteeV1.mjs");
  const code = src.split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  ok(!/supabase/i.test(code), "aucun accès Supabase");
  ok(!/new Date|Date\.now|performance\.now/.test(code), "aucune horloge");
  ok(!/production_cumulee|productionEntreRelevesV3/.test(code), "aucun recalcul de production dans le module");
  egal(lire("src/Renovation/productionSousTraiteeV1.js").trim().split("\n").pop(), 'export * from "./productionSousTraiteeV1.mjs";', "façade .js");
  ok(EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("relevé") && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("nos équipes")
    && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("jamais 0 €"), "explication complète");
  ok((src.match(/EXPLICATION_PRODUCTION_SOUS_TRAITEE =/g) || []).length === 1, "une seule explication définie");
}

console.log(`OK — production sous-traitée à part : ${nb} contrôles (exemple issu des tests, données fictives).`);
