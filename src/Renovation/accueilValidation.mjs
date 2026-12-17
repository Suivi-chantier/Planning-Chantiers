// src/Renovation/accueilValidation.mjs — présentation de la page « Validation
// fin de journée » (ValidationJournee.jsx), demande de François du 05/12/2026 :
// même présentation que Banque / Rapprochement factures / Bilan de semaine.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il range dans les cases du bandeau les valeurs
// déjà calculées par la page (resumeJournee, productionJourneeV1,
// productionSemaineV1), avec exactement les mêmes textes qu'avant.
//
// Règle (CLAUDE.md) : un montant inconnu s'affiche « — » ou « … », jamais 0 €.
import { fmtEurJour, EXPLICATION_PRODUCTION_JOUR, EXPLICATION_PRODUCTION_SEMAINE } from "./productionJourneeV1.mjs";
import { afficherLigneDontV1 } from "./productionSousTraiteeV1.mjs";

export const TONS_VALIDATION = Object.freeze({ NEUTRE: "neutre", ATTENTION: "attention", ALERTE: "alerte", OK: "ok" });

export const fmtHValidation = (h) => {
  const v = Math.round((parseFloat(h) || 0) * 100) / 100;
  return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "")).replace(".", ",");
};

const s = n => (n > 1 ? "s" : "");

/**
 * Cases du bandeau de la journée.
 * @param {object} p
 * @param {object} p.resume             resumeJournee(...) de Validation.jsx
 * @param {object|null} p.productionJour productionJourneeV1(...) ou null (chargement)
 * @param {object|null} p.productionSemaine productionSemaineV1(...) ou null (chargement) ;
 *        `separation` = separerProductionSemaineV1(...) (projet « production
 *        sous-traitée à part », tâche 2a) : ajoute sous le total la ligne
 *        « dont nos équipes X € · dont sous-traitance Y € » (texte du module),
 *        le total restant inchangé
 * @param {object|null} [p.sousTraitanceJour] sousTraitanceJourneeV1(...) (tâche 2b) ou null
 *        (chargement) : case « Sous-traitance du jour » À CÔTÉ de l'argent
 *        produit du jour, qui reste celui de nos équipes (décision du
 *        17/12/2026) ; affichée seulement si un chantier sous-traité a avancé
 *        ce jour-là, ou si on ne peut pas le savoir (« inconnue »)
 * @param {number} p.nbValides          comptes rendus validés de la journée
 * @returns {Array<{cle, libelle, valeur, sous, ton, info?}>}
 */
export function tuilesValidationJournee({ resume, productionJour = null, productionSemaine = null, sousTraitanceJour = null, nbValides = 0 }) {
  if (!resume) return [];
  const pj = productionJour, ps = productionSemaine;
  const tuiles = [
    { cle: "a_valider", libelle: "À valider", valeur: String(resume.aValider),
      sous: resume.dontEcarts > 0 ? `dont ${resume.dontEcarts} avec écarts` : "aucun écart",
      ton: resume.dontEcarts > 0 ? TONS_VALIDATION.ATTENTION : TONS_VALIDATION.NEUTRE },
    { cle: "valides", libelle: "Validés", valeur: String(resume.valides),
      sous: `${fmtHValidation(resume.heuresValidees)} h enregistrées`, ton: TONS_VALIDATION.OK },
  ];
  if (nbValides > 0) {
    tuiles.push({ cle: "production_jour", libelle: "Argent produit", info: EXPLICATION_PRODUCTION_JOUR, ton: TONS_VALIDATION.NEUTRE,
      valeur: pj == null ? "…" : pj.erreur ? "—" : pj.total != null ? fmtEurJour(pj.total)
        : pj.nbInconnus < pj.nbChantiers ? `${fmtEurJour(pj.totalConnu)} *` : "—",
      sous: pj == null ? "chargement des relevés…" : pj.erreur ? "relevés illisibles : montant inconnu"
        : pj.total != null ? `sur ${pj.nbChantiers} chantier${s(pj.nbChantiers)} validé${s(pj.nbChantiers)}`
          : `* ${pj.texteTotal}` });
  }
  // Sous-traitance du jour : textes et explication du module, rien n'est
  // recalculé ici ; l'argent produit du jour (nos équipes) n'est pas touché.
  const stj = sousTraitanceJour;
  if (stj?.afficher) {
    tuiles.push({ cle: "sous_traitance_jour", libelle: "Sous-traitance du jour", info: stj.explication, ton: TONS_VALIDATION.NEUTRE,
      valeur: stj.texteValeur, sous: [stj.texteChantiers, stj.texteIncomplet].filter(Boolean) });
  }
  const sousSemaine = ps == null ? "chargement des relevés…" : ps.erreur ? "relevés illisibles : montant inconnu"
    : [ps.texteBornes, ps.texteInconnus && `* ${ps.texteInconnus}`].filter(Boolean).join(" · ");
  // Part sous-traitée : textes et explication du module (même chiffre = même
  // service) ; rien n'est recalculé ici, le chiffre principal reste le total.
  const sep = ps && !ps.erreur && afficherLigneDontV1(ps.separation) ? ps.separation : null;
  tuiles.push({ cle: "production_semaine", libelle: ps?.numero ? `Argent produit · semaine ${ps.numero}` : "Argent produit · semaine",
    info: sep ? [EXPLICATION_PRODUCTION_SEMAINE, sep.explication,
      sep.texteSousTraitanceChantiers && `Chantiers sous-traités de la semaine : ${sep.texteSousTraitanceChantiers}.`].filter(Boolean).join("\n\n")
      : EXPLICATION_PRODUCTION_SEMAINE,
    ton: TONS_VALIDATION.NEUTRE,
    valeur: ps == null ? "…" : ps.erreur ? "—" : ps.total != null ? fmtEurJour(ps.total) : `${fmtEurJour(ps.totalConnu)} *`,
    sous: sep ? [sousSemaine, sep.texteDont] : sousSemaine });
  const nonEnvoyes = Array.isArray(resume.nonEnvoyes) ? resume.nonEnvoyes : [];
  tuiles.push({ cle: "non_envoyes", libelle: "Non envoyés", valeur: String(nonEnvoyes.length),
    ton: nonEnvoyes.length > 0 ? TONS_VALIDATION.ALERTE : TONS_VALIDATION.NEUTRE,
    sous: nonEnvoyes.length > 0 ? nonEnvoyes.map(n => `${n.ouvrier} (${n.chantier_nom || n.chantier_id})`).join(", ") : "tous reçus" });
  tuiles.push({ cle: "heures_declarees", libelle: "Heures déclarées", valeur: `${fmtHValidation(resume.heuresDeclarees)} h`, ton: TONS_VALIDATION.NEUTRE,
    sous: resume.heuresAttendues == null ? "attendu : inconnu pour au moins un ouvrier" : `sur ${fmtHValidation(resume.heuresAttendues)} h attendues` });
  return tuiles;
}

/** Résumé du bloc replié « comptes rendus validés ». */
export function resumeValidesJournee(nbValides, productionJour = null) {
  const base = `${nbValides} compte${s(nbValides)} rendu${s(nbValides)} validé${s(nbValides)}`;
  const prod = productionJour && !productionJour.erreur && productionJour.texteTotal ? ` · ${productionJour.texteTotal}` : "";
  return base + prod;
}

/** Progression de la journée en % (null si inconnue : pas de barre). */
export function pourcentageJournee(resume) {
  return resume?.progression == null ? null : Math.round(resume.progression * 100);
}
