// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/pagesEnergie.mjs — pages PROPRES à l'espace Profero Énergie
// (projet Pôle Énergie, tâche 1.1 : page « Parc d'équipements » ; tâche 1.3a :
// page « Interventions » ; tâche 3.1 : page « Habilitations » ; tâche 3.3 :
// page « Coffre administratif »).
//
// L'espace Énergie réutilise la coquille et les pages de Rénovation (droits de
// src/access.js, liste planning_config.access_pages_renovation). Ses pages
// propres, elles, ne sont pas des pages de Rénovation : elles ne figurent ni
// dans src/access.js ni en base, et ne s'affichent JAMAIS dans Rénovation.
// Qui les voit se décide ici, avec la même règle que l'entrée dans l'espace :
// aAccesProferoEnergie (src/espacesPortail.mjs, décision de François du
// 16/12/2026 : administrateur seul). Ouvrir l'espace à un autre rôle lui
// ouvrira aussi ces pages ; une décision plus fine passerait alors par
// src/access.js.
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord ; seul
// import, le module pur des espaces du portail. Façade : pagesEnergie.js.
// Contrôlé par scripts/verif-energie-parc.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { BRANCHE_ENERGIE, aAccesProferoEnergie } from "../espacesPortail.mjs";

export const PAGE_PARC = "energie-parc";
export const PAGE_INTERVENTIONS = "energie-interventions";
export const PAGE_HABILITATIONS = "energie-habilitations";
export const PAGE_COFFRE = "energie-coffre";

export const PAGES_ENERGIE = Object.freeze([
  Object.freeze({ id: PAGE_PARC, label: "Parc d'équipements" }),
  Object.freeze({ id: PAGE_INTERVENTIONS, label: "Interventions" }),
  Object.freeze({ id: PAGE_HABILITATIONS, label: "Habilitations" }),
  Object.freeze({ id: PAGE_COFFRE, label: "Coffre administratif" }),
]);

/** Vrai si l'identifiant est une page propre à l'espace Énergie. */
export function estPageEnergie(page) {
  return PAGES_ENERGIE.some((p) => p.id === page);
}

/** Vrai si ce rôle peut ouvrir cette page propre à Énergie, dans cet espace. */
export function peutOuvrirPageEnergie(role, page, espace) {
  return espace === BRANCHE_ENERGIE && estPageEnergie(page) && aAccesProferoEnergie({ role });
}

/**
 * Pages par rôle pour le menu de l'espace ouvert (barre latérale, barre du
 * bas, page d'arrivée, « Mon organisation ») :
 *   - dans Rénovation : les pages propres à Énergie sont retirées de toutes
 *     les listes (même si elles avaient été enregistrées en base) ;
 *   - dans Énergie : elles sont ajoutées en fin de liste pour les rôles qui
 *     ont accès à l'espace, retirées pour les autres.
 * Ne modifie pas l'objet reçu.
 */
export function rolePagesPourEspace(rolePages, espace) {
  const source = rolePages && typeof rolePages === "object" ? rolePages : {};
  const ids = PAGES_ENERGIE.map((p) => p.id);
  const out = {};
  for (const [role, pages] of Object.entries(source)) {
    if (!Array.isArray(pages)) { out[role] = pages; continue; }
    const sans = pages.filter((p) => !ids.includes(p));
    out[role] = espace === BRANCHE_ENERGIE && aAccesProferoEnergie({ role }) ? [...sans, ...ids] : sans;
  }
  return out;
}
