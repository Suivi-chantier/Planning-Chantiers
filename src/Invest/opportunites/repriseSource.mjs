// src/Invest/opportunites/repriseSource.mjs — « Reprendre les chiffres de la
// simulation » et détection des lots / loyers manquants (tâche 8c).
//
// Module PUR : aucun accès Supabase, aucune horloge. Façade front :
// `repriseSource.js`.
//
// Règle : la reprise relit le bien et la simulation source ACTUELS, recalcule
// `donnees` avec `construireSource`, mais CONSERVE tout ce qui a été complété à
// la main dans l'opportunité (postes saisis, valeurs de revente par lot).
// Une saisie manuelle l'emporte toujours sur la simulation.

import { construireSource, saisiesBrutesDeVersion, lotsActifsDeVersion, texteVientDeLaSource } from "./sourceOpportunite.mjs";

export const MESSAGE_LOTS_MANQUANTS = "Les logements et leurs loyers se saisissent dans le Simulateur du bien.";
export const LIBELLE_OUVRIR_SIMULATEUR = "Ouvrir la simulation dans le Simulateur";
export const LIBELLE_REPRISE = "Reprendre les chiffres de la simulation";

// Tâche 8d : la reprise est aussi permise en attente de validation ; elle
// ramène alors l'opportunité en préparation (voir `reprendreSource`).
export const STATUTS_REPRISE_BROUILLON = Object.freeze(["a_preparer", "en_preparation", "en_attente_validation"]);
export const MESSAGE_SIMULATION_CHANGEE = "La simulation a changé depuis ce brouillon : reprenez les chiffres";

const cleLots = (cle) => cle === "lots" || /^lots\[\d+\]\.loyer$/.test(String(cle));

/**
 * Vrai si les logements ou leurs loyers manquent dans les données d'une version
 * (aucun lot actif, ou « Lots » / loyer d'un lot encore « à compléter »).
 */
export function lotsOuLoyersManquants(donnees) {
  if (!donnees || typeof donnees !== "object") return false;
  if (lotsActifsDeVersion(donnees).length === 0) return true;
  return (Array.isArray(donnees.manquants) ? donnees.manquants : []).some((m) => cleLots(m?.cle));
}

/** Reprise autorisée : version non validée, simulation source retrouvée. */
export function peutReprendreSource({ version, simulation, statutsModifiables = STATUTS_REPRISE_BROUILLON, statut } = {}) {
  if (!version) return { ok: false, raison: "Aucune version à reprendre." };
  if (version.validee_le) return { ok: false, raison: "Une version validée ne se modifie pas : utilisez « Préparer une nouvelle version »." };
  if (statut && !statutsModifiables.includes(statut)) return { ok: false, raison: "La reprise n'est possible que pendant la préparation du brouillon." };
  if (!simulation) return { ok: false, raison: "La simulation source est introuvable : impossible de reprendre ses chiffres." };
  return { ok: true };
}

/**
 * Recalcule les données d'un brouillon depuis le bien et la simulation actuels,
 * en conservant les postes saisis à la main et les valeurs de revente par lot.
 * Renvoie { donnees, conserves, avertissements } : `conserves` = clés de postes
 * gardées ; `avertissements` = textes à montrer (ex. nombre de lots changé).
 */
export function reprendreDepuisSource({ donnees, bien, simulation, strategie }) {
  const saisies = saisiesBrutesDeVersion(donnees);
  const anciensLots = Array.isArray(donnees?.valeurs_lots) ? donnees.valeurs_lots : null;
  const source = construireSource({ bien, simulation, strategie: strategie || donnees?.strategie, saisies, valeursLots: anciensLots });
  const avertissements = [];
  if (anciensLots) {
    const n = lotsActifsDeVersion(source.donnees).length;
    if (n !== anciensLots.length) avertissements.push(`Le nombre de logements a changé (${anciensLots.length} → ${n}) : vérifiez la valeur de revente de chaque lot.`);
  }
  return { donnees: source.donnees, conserves: Object.keys(donnees?.saisies || {}), avertissements };
}

export const AVERTISSEMENT_TEXTE_SIMULATEUR = "Ce texte vient du Simulateur : relisez-le avant diffusion";

/**
 * Avertissements à montrer à la préparation d'une nouvelle version : la
 * description de l'opportunité est identique à un texte (souvent une note
 * interne) de la simulation source ou du dossier. Rien n'est modifié.
 */
export function avertissementsNouvelleVersion({ opportunite, bien, simulation } = {}) {
  return texteVientDeLaSource(opportunite?.description, { bien, simulation }) ? [AVERTISSEMENT_TEXTE_SIMULATEUR] : [];
}
