// src/Invest/responsableEquipe.mjs — réglage « Responsable d'équipe » (tâche 11a du projet
// portail-client-invest). Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Les réponses des fonctions de la base arrivent en paramètre.
//
// Règle (décision de Matthieu du 09/12/2026) : le responsable d'équipe est UNE personne désignée
// par un administrateur ou la direction (réglage modifiable), pas un rôle entier. La base décide
// seule qui peut modifier (fonction invest_designer_responsable_equipe) et le dit à l'écran par
// « peut_modifier » (fonction invest_responsable_equipe_lire) : l'écran ne recopie pas la règle.
//
// Une impossibilité reste visible : « non désigné », « lecture impossible » et « base pas encore à
// jour » sont trois états distincts, jamais confondus.

export const FONCTIONS_RESPONSABLE = Object.freeze({
  lire: "invest_responsable_equipe_lire",
  candidats: "invest_responsable_equipe_candidats",
  designer: "invest_designer_responsable_equipe",
});

export const TEXTES_RESPONSABLE = Object.freeze({
  titre: "Responsable d'équipe",
  explication: "La personne prévenue quand un client ne répond pas à une proposition dans les 3 jours. Elle seule pourra confier ce client à un autre conseiller, toujours par sa décision, jamais automatiquement.",
  chargement: "Chargement du responsable d'équipe…",
  nonDesigne: "Aucun responsable d'équipe n'est désigné pour l'instant.",
  nonDesigneModifiable: "Aucun responsable d'équipe n'est désigné pour l'instant : choisissez la personne ci-dessous.",
  inactif: "n'est plus un collaborateur Invest actif : désignez une autre personne.",
  erreur: "Impossible de lire le responsable d'équipe pour le moment.",
  baseAncienne: "Le réglage « Responsable d'équipe » n'est pas encore installé dans la base. Il sera disponible dès sa mise en service.",
  lectureSeule: "Seuls un administrateur ou la direction peuvent changer cette personne.",
  choisir: "Choisir une personne…",
  bouton: "Désigner",
  envoi: "Enregistrement…",
  confirmer: (nom) => `Désigner ${nom} comme responsable d'équipe ?`,
  confirmerOui: "Confirmer",
  annuler: "Annuler",
  enregistre: (nom) => `${nom} est désormais responsable d'équipe.`,
  inchange: "Cette personne est déjà responsable d'équipe : rien n'a changé.",
  candidatsErreur: "Impossible de charger la liste des collaborateurs : la désignation est indisponible pour le moment.",
  candidatsVide: "Aucun collaborateur Invest actif à proposer.",
  historique: "Derniers changements",
  refus: "Seuls un administrateur ou la direction peuvent désigner le responsable d'équipe.",
  personneInvalide: "Cette personne n'est pas un collaborateur Invest actif.",
});

// Fonction absente de la base (migration pas encore appliquée) : PostgREST PGRST202, PostgreSQL 42883.
const CODES_ABSENT = new Set(["42883", "PGRST202", "42P01", "PGRST205"]);

/** La base ne connaît pas encore le réglage (migration non appliquée) ? */
export function baseSansReglage(erreur) {
  if (!erreur) return false;
  if (CODES_ABSENT.has(String(erreur.code || ""))) return true;
  return /could not find the function|schema cache|does not exist/i.test(String(erreur.message || ""));
}

// Date seule (jour/mois/année) : l'heure n'est pas affichée, faute de fuseau sûr dans un module pur.
export const dateFr = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/**
 * État du réglage à partir de la réponse de invest_responsable_equipe_lire().
 * @param reponse { data, error } (forme supabase-js) ou null pendant le chargement
 * @returns { etat: "chargement" | "erreur" | "base_ancienne" | "non_designe" | "designe" | "designe_inactif",
 *            peutModifier, responsable, historique, message }
 */
export function etatResponsable(reponse) {
  const vide = { peutModifier: false, responsable: null, historique: [] };
  if (!reponse) return { etat: "chargement", ...vide, message: TEXTES_RESPONSABLE.chargement };
  if (reponse.error) {
    if (baseSansReglage(reponse.error)) return { etat: "base_ancienne", ...vide, message: TEXTES_RESPONSABLE.baseAncienne };
    return { etat: "erreur", ...vide, message: TEXTES_RESPONSABLE.erreur };
  }
  const d = reponse.data;
  if (!d || typeof d !== "object" || Array.isArray(d)) return { etat: "erreur", ...vide, message: TEXTES_RESPONSABLE.erreur };
  const peutModifier = d.peut_modifier === true;
  const historique = Array.isArray(d.historique) ? d.historique.map((h) => ({
    le: dateFr(h?.modifie_le),
    ancien: h?.ancien_nom || null,
    nouveau: h?.nouveau_nom || "Personne supprimée",
    par: h?.modifie_par_nom || "Personne supprimée",
  })) : [];
  const r = d.responsable;
  if (!r || !r.utilisateur_id) {
    return { etat: "non_designe", peutModifier, responsable: null, historique,
      message: peutModifier ? TEXTES_RESPONSABLE.nonDesigneModifiable : TEXTES_RESPONSABLE.nonDesigne };
  }
  const responsable = {
    id: r.utilisateur_id,
    nom: r.nom || "Personne supprimée",
    actif: r.actif === true,
    le: dateFr(r.modifie_le),
    par: r.modifie_par_nom || "Personne supprimée",
  };
  if (!responsable.actif) {
    return { etat: "designe_inactif", peutModifier, responsable, historique, message: `${responsable.nom} ${TEXTES_RESPONSABLE.inactif}` };
  }
  return { etat: "designe", peutModifier, responsable, historique, message: "" };
}

/** Liste du sélecteur à partir de invest_responsable_equipe_candidats() : { etat: "ok"|"vide"|"erreur", options }. */
export function etatCandidats(reponse) {
  if (!reponse || reponse.error) return { etat: "erreur", options: [] };
  const options = (Array.isArray(reponse.data) ? reponse.data : [])
    .filter((c) => c && c.id)
    .map((c) => ({ id: String(c.id), nom: String(c.nom || "").trim() || "Sans nom" }));
  return { etat: options.length ? "ok" : "vide", options };
}

/** Le bouton « Désigner » est-il utilisable ? (personne choisie, différente de l'actuelle, pas d'envoi en cours) */
export function choixValide({ choix, actuelId, options, occupe }) {
  if (occupe || !choix) return false;
  if (choix === actuelId) return false;
  return (options || []).some((o) => o.id === choix);
}

/** Message après l'appel de invest_designer_responsable_equipe : { ok, texte }. */
export function resultatDesignation(reponse, nom) {
  if (!reponse) return { ok: false, texte: TEXTES_RESPONSABLE.erreur };
  if (reponse.error) {
    const e = reponse.error;
    if (baseSansReglage(e)) return { ok: false, texte: TEXTES_RESPONSABLE.baseAncienne };
    if (String(e.code) === "42501") return { ok: false, texte: TEXTES_RESPONSABLE.refus };
    if (String(e.code) === "22023") return { ok: false, texte: TEXTES_RESPONSABLE.personneInvalide };
    return { ok: false, texte: `Enregistrement impossible : ${e.message || "erreur inconnue"}` };
  }
  if (reponse.data && reponse.data.modifie === false) return { ok: true, texte: TEXTES_RESPONSABLE.inchange };
  return { ok: true, texte: TEXTES_RESPONSABLE.enregistre(nom || "La personne choisie") };
}

/**
 * Garde « un seul envoi à la fois » : un double clic ne déclenche qu'un appel.
 * @returns (fn) => Promise — la seconde demande pendant un envoi en cours renvoie null sans appeler fn.
 */
export function unSeulEnvoi() {
  let enCours = false;
  return async (fn) => {
    if (enCours) return null;
    enCours = true;
    try { return await fn(); } finally { enCours = false; }
  };
}
