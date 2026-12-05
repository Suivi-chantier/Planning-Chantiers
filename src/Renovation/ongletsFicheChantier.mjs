// ongletsFicheChantier.mjs — onglets du menu horizontal de la fiche chantier
// (projet refonte-page-operation-fiche-chantier, tâche 7). Module pur : aucun
// accès Supabase, aucune horloge, aucun effet de bord.
//
// Même ordre que la page Opération : Tableau de bord · Facturation · Financier
// · Photo, puis « Suivi terrain » pour ce qui remonte du chantier (comptes
// rendus client, activité des équipes, suggestions de matériaux des ouvriers).
// Les onglets ne changent aucun droit : tout le monde voit les mêmes sections
// qu'avant, rangées autrement.

export const ONGLET_FICHE_DEFAUT = "tableau-de-bord";

export const ONGLETS_FICHE_CHANTIER = Object.freeze([
  Object.freeze({ id: "tableau-de-bord", label: "Tableau de bord" }),
  Object.freeze({ id: "facturation", label: "Facturation" }),
  Object.freeze({ id: "financier", label: "Financier" }),
  Object.freeze({ id: "photo", label: "Photo" }),
  Object.freeze({ id: "suivi-terrain", label: "Suivi terrain" }),
]);

const IDS = new Set(ONGLETS_FICHE_CHANTIER.map((o) => o.id));

/** Onglet demandé (lien, notification, autre page) → onglet connu, sinon le Tableau de bord. */
export function ongletFicheValide(id) {
  const s = typeof id === "string" ? id.trim().toLowerCase() : "";
  return IDS.has(s) ? s : ONGLET_FICHE_DEFAUT;
}
