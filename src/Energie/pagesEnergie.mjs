// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/pagesEnergie.mjs — pages PROPRES à l'espace Profero Énergie
// (projet Pôle Énergie, tâche 1.1 : page « Parc d'équipements » ; tâche 1.3a :
// page « Interventions » ; tâche 3.1 : page « Habilitations » ; tâche 3.3 :
// page « Coffre administratif » ; tâche 3.4 : page « Stock fluides » ;
// tâche 4.1 : page « Contrats d'entretien »).
//
// L'espace Énergie réutilise la coquille et les pages de Rénovation (droits de
// src/access.js, liste planning_config.access_pages_renovation). Ses pages
// propres, elles, ne sont pas des pages de Rénovation : elles ne figurent ni
// dans src/access.js ni en base, et ne s'affichent JAMAIS dans Rénovation.
// Qui les voit se décide ici, en deux conditions cumulées :
//   1. le rôle entre dans l'espace (aAccesProferoEnergie, src/espacesPortail.mjs :
//      admin et conducteur depuis la décision de François du 17/12/2026) ;
//   2. le rôle figure dans la liste `roles` de la page (déclaration ci-dessous).
//      Une page déclarée sans `roles` reste réservée à l'administrateur
//      (ROLES_PAGE_ENERGIE_PAR_DEFAUT) : ouvrir une page à un autre rôle est un
//      choix explicite, page par page.
// Les pages de Rénovation affichées dans Énergie restent régies par
// src/access.js et planning_config.access_pages_renovation.
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord ; seul
// import, le module pur des espaces du portail. Façade : pagesEnergie.js.
// Contrôlé par scripts/verif-energie-parc.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { BRANCHE_ENERGIE, aAccesProferoEnergie, normaliserRole } from "../espacesPortail.mjs";

export const PAGE_PARC = "energie-parc";
export const PAGE_INTERVENTIONS = "energie-interventions";
export const PAGE_HABILITATIONS = "energie-habilitations";
export const PAGE_COFFRE = "energie-coffre";
export const PAGE_STOCK_FLUIDES = "energie-stock-fluides";
export const PAGE_CONTRATS = "energie-contrats";

// Rôles d'une page déclarée sans liste `roles` : l'administrateur seul.
export const ROLES_PAGE_ENERGIE_PAR_DEFAUT = Object.freeze(["admin"]);

// `roles` : qui voit la page (en plus de la règle d'entrée dans l'espace).
export const PAGES_ENERGIE = Object.freeze([
  // Parc : admin (tâche 1.1) et conducteur (décision de François du
  // 17/12/2026, tâche A.1 : « Les conducteurs aussi »).
  Object.freeze({ id: PAGE_PARC, label: "Parc d'équipements", roles: Object.freeze(["admin", "conducteur"]) }),
  // Interventions, Habilitations, Coffre : sans liste `roles` → administrateur
  // seul (règles validées par François le 17/12/2026 pour ces pages).
  Object.freeze({ id: PAGE_INTERVENTIONS, label: "Interventions" }),
  Object.freeze({ id: PAGE_HABILITATIONS, label: "Habilitations" }),
  Object.freeze({ id: PAGE_COFFRE, label: "Coffre administratif" }),
  // Stock fluides (tâche 3.4) : sans liste `roles` → administrateur seul.
  Object.freeze({ id: PAGE_STOCK_FLUIDES, label: "Stock fluides" }),
  // Contrats d'entretien (tâche 4.1) : sans liste `roles` → administrateur seul.
  Object.freeze({ id: PAGE_CONTRATS, label: "Contrats d'entretien" }),
]);

/** Vrai si l'identifiant est une page propre à l'espace Énergie. */
export function estPageEnergie(page) {
  return PAGES_ENERGIE.some((p) => p.id === page);
}

/** Rôles déclarés pour une page propre à Énergie ([] si la page est inconnue). */
export function rolesPageEnergie(page) {
  const decl = PAGES_ENERGIE.find((p) => p.id === page);
  if (!decl) return [];
  return Array.isArray(decl.roles) ? decl.roles : ROLES_PAGE_ENERGIE_PAR_DEFAUT;
}

/** Vrai si ce rôle peut ouvrir cette page propre à Énergie, dans cet espace. */
export function peutOuvrirPageEnergie(role, page, espace) {
  return espace === BRANCHE_ENERGIE && estPageEnergie(page) && aAccesProferoEnergie({ role })
    && rolesPageEnergie(page).includes(normaliserRole(role));
}

/**
 * Pages par rôle pour le menu de l'espace ouvert (barre latérale, barre du
 * bas, page d'arrivée, « Mon organisation ») :
 *   - dans Rénovation : les pages propres à Énergie sont retirées de toutes
 *     les listes (même si elles avaient été enregistrées en base) ;
 *   - dans Énergie : chacune est ajoutée en fin de liste pour les rôles qui
 *     peuvent l'ouvrir (peutOuvrirPageEnergie), retirée pour les autres.
 * Ne modifie pas l'objet reçu.
 */
export function rolePagesPourEspace(rolePages, espace) {
  const source = rolePages && typeof rolePages === "object" ? rolePages : {};
  const ids = PAGES_ENERGIE.map((p) => p.id);
  const out = {};
  for (const [role, pages] of Object.entries(source)) {
    if (!Array.isArray(pages)) { out[role] = pages; continue; }
    const sans = pages.filter((p) => !ids.includes(p));
    out[role] = espace === BRANCHE_ENERGIE ? [...sans, ...ids.filter((p) => peutOuvrirPageEnergie(role, p, espace))] : sans;
  }
  return out;
}
