// src/Renovation/accueilHeuresSalaries.mjs — présentation de la page « Heures
// des salariés » (HeuresSalaries.jsx), demande de François du 05/12/2026 :
// même présentation que Banque / Rapprochement factures / Bilan de semaine.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il range dans les cases du bandeau les valeurs
// déjà calculées par la page (total des pointages validés de la période,
// effectif pointé, comptes rendus non validés).
//
// Règle (CLAUDE.md) : pendant le chargement, une case affiche « … », jamais 0.

export const TONS_HEURES = Object.freeze({ NEUTRE: "neutre", ATTENTION: "attention", OK: "ok" });

// Même format que fmtH de HeuresSalaries.jsx (14,5 → "14.5", 8 → "8").
export const fmtHSalaries = (h) => {
  const v = Math.round((parseFloat(h) || 0) * 100) / 100;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};

const s = n => (n > 1 ? "s" : "");

/** Libellé de la case des heures selon la vue (jour / semaine / mois). */
export function libelleHeuresPeriode(vue) {
  if (vue === "jour") return "Heures du jour";
  if (vue === "semaine") return "Heures de la semaine";
  return "Heures du mois";
}

/**
 * Cases du bandeau.
 * @param {object} p
 * @param {string} p.vue                 "jour" | "semaine" | "mois"
 * @param {boolean} p.chargement         données en cours de chargement
 * @param {number} p.totalHeures         sumHeures(pointages) de la période
 * @param {number} p.effectif            salariés ayant au moins un pointage
 * @param {Array<{date}>} p.crNonValides comptes rendus non validés de la période
 * @returns {Array<{cle, libelle, valeur, sous, ton}>}
 */
export function tuilesHeuresSalaries({ vue, chargement = false, totalHeures = 0, effectif = 0, crNonValides = [] }) {
  const liste = Array.isArray(crNonValides) ? crNonValides : [];
  const nbCr = liste.length;
  const nbJours = new Set(liste.map(c => c.date)).size;
  return [
    { cle: "heures", libelle: libelleHeuresPeriode(vue), ton: TONS_HEURES.NEUTRE,
      valeur: chargement ? "…" : `${fmtHSalaries(totalHeures)} h`,
      sous: chargement ? "chargement des pointages…" : "comptes rendus validés uniquement" },
    { cle: "effectif", libelle: "Effectif pointé", ton: TONS_HEURES.NEUTRE,
      valeur: chargement ? "…" : String(effectif),
      sous: chargement ? "chargement des pointages…" : `salarié${s(effectif)} avec au moins une heure` },
    { cle: "cr_a_valider", libelle: "CR à valider",
      ton: chargement ? TONS_HEURES.NEUTRE : nbCr > 0 ? TONS_HEURES.ATTENTION : TONS_HEURES.OK,
      valeur: chargement ? "…" : String(nbCr),
      sous: chargement ? "chargement des comptes rendus…"
        : nbCr > 0 ? `${nbJours} jour${s(nbJours)} concerné${s(nbJours)} · comptent pour 0 h tant que non validés`
        : "tous les CR de la période sont validés" },
  ];
}
