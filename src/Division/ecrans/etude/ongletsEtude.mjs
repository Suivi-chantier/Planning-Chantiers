// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — onglets d'une étude (projet design-profero-plan, tâche 3).
// Module pur : aucune base, aucune horloge, aucun effet de bord. Le stockage
// (sessionStorage) est reçu en paramètre ; absent ou illisible, on revient à
// l'onglet « Niveaux ».
//
// Une étude se lit un sujet à la fois. Les onglets qui dépendent d'un niveau
// affichent un sélecteur de niveau ; sans niveau ou sans plan, l'onglet dit ce
// qu'il faut faire d'abord (aideAFaire) au lieu de rester vide.
// ─────────────────────────────────────────────────────────────────────────────

// cle : identifiant stable (data-plan-etude-onglet) ; vue : vue du panneau du
// plan (PanneauPlan) pour les onglets qui l'utilisent ; planRequis : l'onglet
// n'a de sens qu'avec un plan importé.
export const ONGLETS_ETUDE = Object.freeze([
  Object.freeze({ cle: "niveaux", libelle: "Niveaux", niveau: false, planRequis: false, vue: null }),
  Object.freeze({ cle: "plan", libelle: "Plan", niveau: true, planRequis: false, vue: "plan" }),
  Object.freeze({ cle: "releve", libelle: "Relevé technique", niveau: true, planRequis: false, vue: null }),
  Object.freeze({ cle: "decoupes", libelle: "Découpes", niveau: true, planRequis: true, vue: "decoupes" }),
  Object.freeze({ cle: "usages", libelle: "Usages", niveau: true, planRequis: true, vue: "usages" }),
  Object.freeze({ cle: "exports", libelle: "Exports", niveau: true, planRequis: true, vue: "exports" }),
]);
export const ONGLET_PAR_DEFAUT = "niveaux";
// Sous-onglets du panneau du plan dans l'onglet « Plan ».
export const VUES_ONGLET_PLAN = Object.freeze(["plan", "contraintes"]);

export const ongletEtude = (cle) => ONGLETS_ETUDE.find((o) => o.cle === cle) || null;
export const ongletValide = (cle) => (ongletEtude(cle) ? cle : ONGLET_PAR_DEFAUT);

/**
 * Ce qu'il faut faire d'abord dans un onglet, ou null si son contenu peut s'afficher.
 *  - niveaux : { charge, nombre, erreur } (niveaux de l'étude) ;
 *  - niveauChoisi : un niveau est sélectionné ;
 *  - plan : true (plan importé), false (aucun plan), null (inconnu : plans pas encore lus ou illisibles).
 * Retour : { cle, texte, bouton, vers } — `vers` = onglet où le faire.
 */
export function aideAFaire(cle, { niveaux = { charge: false, nombre: 0, erreur: null }, niveauChoisi = false, plan = null } = {}) {
  const o = ongletEtude(cle);
  if (!o || !o.niveau) return null;
  if (!niveaux.charge || niveaux.erreur) return null; // chargement ou erreur : affichés comme tels par l'écran
  if (niveaux.nombre === 0) {
    return { cle: "sans-niveau", vers: "niveaux", bouton: "Aller à l'onglet Niveaux",
      texte: "Aucun niveau dans cette étude. Ajoutez d'abord un bâtiment et ses niveaux dans l'onglet Niveaux." };
  }
  if (!niveauChoisi) {
    return { cle: "niveau-a-choisir", vers: null, bouton: null, texte: "Choisissez le niveau à afficher." };
  }
  if (o.planRequis && plan === false) {
    return { cle: "sans-plan", vers: "plan", bouton: "Aller à l'onglet Plan",
      texte: "Ce niveau n'a pas encore de plan. Importez d'abord le relevé du niveau dans l'onglet Plan." };
  }
  return null;
}

// Libellé d'un niveau dans le sélecteur : « Bâtiment A · RDC » quand l'étude a plusieurs bâtiments.
export function libelleNiveau(niveau, batiments = []) {
  if (!niveau) return "";
  const bat = batiments.length > 1 ? batiments.find((b) => b.id === niveau.batiment_id) : null;
  return bat ? `${bat.libelle} · ${niveau.libelle}` : String(niveau.libelle ?? "");
}

// Niveau à ouvrir d'office : celui mémorisé, sinon le premier qui a un plan, sinon le premier.
export function niveauParDefaut(niveaux = [], parNiveau = {}, memorise = null) {
  return niveaux.find((n) => n.id === memorise) || niveaux.find((n) => parNiveau[n.id]) || niveaux[0] || null;
}

// Position mémorisée par étude (onglet, sous-onglet du plan, niveau) : retrouvée en rouvrant l'étude.
export const cleMemoire = (etudeId) => `profero-plan:etude:${etudeId}`;
export function lirePosition(stockage, etudeId) {
  const defaut = { onglet: ONGLET_PAR_DEFAUT, vuePlan: "plan", niveauId: null };
  try {
    const brut = stockage?.getItem?.(cleMemoire(etudeId));
    if (!brut) return defaut;
    const p = JSON.parse(brut);
    return {
      onglet: ongletValide(p?.onglet),
      vuePlan: VUES_ONGLET_PLAN.includes(p?.vuePlan) ? p.vuePlan : "plan",
      niveauId: typeof p?.niveauId === "string" || typeof p?.niveauId === "number" ? p.niveauId : null,
    };
  } catch { return defaut; }
}
export function ecrirePosition(stockage, etudeId, { onglet, vuePlan, niveauId }) {
  try { stockage?.setItem?.(cleMemoire(etudeId), JSON.stringify({ onglet: ongletValide(onglet), vuePlan, niveauId: niveauId ?? null })); } catch { /* stockage indisponible : position non mémorisée */ }
}
