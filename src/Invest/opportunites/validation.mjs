// src/Invest/opportunites/validation.mjs — validation d'une version et
// préparation d'une nouvelle version (tâche 8).
//
// Module PUR : aucun accès Supabase, aucune horloge (l'instant arrive en
// paramètre, ISO), aucun effet de bord. Façade front : `validation.js`.

import { verifierTransition, validationParPreparateur, ajouterJours } from "./transitions.mjs";
import { empreinteChamps, champsSource, ecartsSource } from "./empreinte.mjs";
import { photosAFiger } from "./photosOpportunite.mjs";
import { figerPresentation } from "./supports/presentation.mjs";
import { dureeValiditeJours } from "./supports/reglagesModeles.mjs";
import { donneesPubliquesAFiger } from "./pagePubliqueFigee.mjs";
import { coordonneesPropres } from "./supports/carteConseiller.mjs";

/**
 * Tâche 3l réseaux (décision de Matthieu) : décocher « Carte du conseiller » est un choix de
 * PUBLICATION ; la demande « Je suis intéressé » part toujours au conseiller du bien. Son adresse
 * de routage est figée dans une partie NON publique de la version (`donnees.contact_interne`),
 * jamais dans `donnees_publiques` ni dans la réponse publique. Vide sans carte du conseiller.
 */
export function contactInterneAFiger(contact) {
  const c = coordonneesPropres(contact);
  return { email: c.source === "conseiller" ? c.email : "" };
}

/**
 * Prépare la validation d'une version brouillon : refuse (raisons) ou fournit
 * le contenu à écrire. La version est figée : `validee_par`, `validee_le`,
 * `valide_jusquau` (+30 jours), `empreinte_source` et `checklist` complète.
 * `donnees.source_champs` est posé s'il manquait (versions anciennes).
 * Refus si la source a bougé depuis la préparation (écarts).
 *
 * Tâche 10 (décision de Matthieu du 30/11/2026) : la sélection de photos est
 * FIGÉE dans la version (`donnees.photos`, copie de `selection.photos`), avec la
 * configuration de présentation (`donnees.presentation`) et un instantané des
 * réglages admin. La durée de validité vient des réglages (30 jours par défaut).
 *
 * Tâche 17 : `donnees_publiques` reçoit la sortie de la liste blanche
 * (`donneesPubliquesAFiger`), figée avec la version ; c'est la SEULE colonne lue
 * par la page publique `/o/:jeton`. Les versions validées avant la tâche 17 ont
 * cette colonne vide (une version validée ne se modifie plus) : leur page
 * publique n'est possible qu'après une nouvelle version.
 *
 * Tâche 3h réseaux : `contact` = coordonnées du support lues par l'appelant au
 * moment de la validation (carte du conseiller du bien ou coordonnées
 * générales, `contactAFiger`). Elles sont figées dans
 * `donnees_publiques.coordonnees` { nom, telephone, email, whatsapp, lien_rdv,
 * photo, source } ; absentes → coordonnées générales des réglages.
 */
export function preparerValidation({ opportunite, version, bien, simulation, utilisateur, checklist, maintenant, confirmationPreparateur = false, reglages = null, contact = null }) {
  const aujourdhui = String(maintenant).slice(0, 10);
  const verif = verifierTransition({ opportunite, version: null, versionATravailler: version, utilisateur, checklist, aujourdhui, confirmationPreparateur }, "validee");
  const raisons = [...verif.raisons];
  const ecarts = ecartsSource(version?.donnees, bien, simulation);
  if (ecarts.length) raisons.push("Le bien ou la simulation a changé depuis la préparation de cette version : préparez une nouvelle version.");
  if (raisons.length) return { ok: false, raisons, ecarts };
  const champs = champsSource(bien, simulation);
  const photos = photosAFiger(opportunite?.selection);
  const presentation = figerPresentation({ opportunite, donnees: version.donnees, photos, reglages, bien });
  const duree = dureeValiditeJours(reglages);
  const donneesFigees = { ...version.donnees, source_champs: champs, photos, presentation, contact_interne: contactInterneAFiger(contact) };
  const valideJusquau = ajouterJours(aujourdhui, duree);
  const donneesPubliques = donneesPubliquesAFiger({
    opportunite, bien, reglages,
    version: { donnees: donneesFigees, validee_le: maintenant, valide_jusquau: valideJusquau, numero: version.numero, donnees_publiques: { coordonnees: contact } },
  });
  return {
    ok: true, raisons: [], ecarts: [],
    parPreparateur: validationParPreparateur(version, utilisateur),
    version: {
      donnees: donneesFigees,
      donnees_publiques: donneesPubliques,
      empreinte_source: empreinteChamps(champs),
      checklist: checklist.items.map(({ cle, libelle, mode, ok, coche, date, applicable, detail }) => ({
        cle, libelle, mode, ok, ...(coche !== undefined ? { coche } : {}), ...(date ? { date } : {}), ...(applicable === false ? { applicable } : {}),
        // la confidentialité ne recopie jamais le contenu trouvé : « ok » seulement
        ...(cle === "confidentialite" ? {} : detail ? { detail } : {}),
      })),
      validee_par: utilisateur.id,
      validee_le: maintenant,
      valide_jusquau: valideJusquau,
    },
  };
}

/** Numéro de la prochaine version : plus grand numéro existant + 1. */
export const numeroNouvelleVersion = (versions) => Math.max(0, ...(versions || []).map((v) => Number(v.numero) || 0)) + 1;

/** Brouillon en cours : la version non validée de plus grand numéro, ou null. */
export function brouillonEnCours(versions) {
  return [...(versions || [])].filter((v) => !v.validee_le).sort((a, b) => b.numero - a.numero)[0] ?? null;
}
