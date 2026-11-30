// src/Invest/opportunites/validation.mjs — validation d'une version et
// préparation d'une nouvelle version (tâche 8).
//
// Module PUR : aucun accès Supabase, aucune horloge (l'instant arrive en
// paramètre, ISO), aucun effet de bord. Façade front : `validation.js`.

import { verifierTransition, validationParPreparateur, ajouterJours, DUREE_VALIDITE_JOURS } from "./transitions.mjs";
import { empreinteChamps, champsSource, ecartsSource } from "./empreinte.mjs";

/**
 * Prépare la validation d'une version brouillon : refuse (raisons) ou fournit
 * le contenu à écrire. La version est figée : `validee_par`, `validee_le`,
 * `valide_jusquau` (+30 jours), `empreinte_source` et `checklist` complète.
 * `donnees.source_champs` est posé s'il manquait (versions anciennes).
 * Refus si la source a bougé depuis la préparation (écarts).
 */
export function preparerValidation({ opportunite, version, bien, simulation, utilisateur, checklist, maintenant, confirmationPreparateur = false }) {
  const aujourdhui = String(maintenant).slice(0, 10);
  const verif = verifierTransition({ opportunite, version: null, versionATravailler: version, utilisateur, checklist, aujourdhui, confirmationPreparateur }, "validee");
  const raisons = [...verif.raisons];
  const ecarts = ecartsSource(version?.donnees, bien, simulation);
  if (ecarts.length) raisons.push("Le bien ou la simulation a changé depuis la préparation de cette version : préparez une nouvelle version.");
  if (raisons.length) return { ok: false, raisons, ecarts };
  const champs = champsSource(bien, simulation);
  return {
    ok: true, raisons: [], ecarts: [],
    parPreparateur: validationParPreparateur(version, utilisateur),
    version: {
      donnees: { ...version.donnees, source_champs: champs },
      empreinte_source: empreinteChamps(champs),
      checklist: checklist.items.map(({ cle, libelle, mode, ok, coche, date, applicable, detail }) => ({
        cle, libelle, mode, ok, ...(coche !== undefined ? { coche } : {}), ...(date ? { date } : {}), ...(applicable === false ? { applicable } : {}),
        // la confidentialité ne recopie jamais le contenu trouvé : « ok » seulement
        ...(cle === "confidentialite" ? {} : detail ? { detail } : {}),
      })),
      validee_par: utilisateur.id,
      validee_le: maintenant,
      valide_jusquau: ajouterJours(aujourdhui, DUREE_VALIDITE_JOURS),
    },
  };
}

/** Numéro de la prochaine version : plus grand numéro existant + 1. */
export const numeroNouvelleVersion = (versions) => Math.max(0, ...(versions || []).map((v) => Number(v.numero) || 0)) + 1;

/** Brouillon en cours : la version non validée de plus grand numéro, ou null. */
export function brouillonEnCours(versions) {
  return [...(versions || [])].filter((v) => !v.validee_le).sort((a, b) => b.numero - a.numero)[0] ?? null;
}
