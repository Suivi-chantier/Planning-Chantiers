// src/Invest/crm/sansReponseVue.mjs — fiche client, bloc « Propositions sans réponse » (tâche 11b du projet
// portail-client-invest). Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les réponses de
// la base arrivent en paramètre.
//
// Ce que la base décide seule (l'écran ne recopie aucune règle) :
//   - « Sans réponse » : etat_reponse de la vue invest_opportunite_envois_suivi (calcul de la tâche 10) ;
//   - relance créée / responsable prévenu : colonnes écrites par le traitement planifié ;
//   - qui peut confier le client : « peut_confier » de invest_confier_client_contexte (le responsable d'équipe
//     désigné, et lui seul) ; la fonction invest_confier_client_conseiller refuse de toute façon les autres.
//
// Une impossibilité reste visible : « aucun responsable désigné », « lecture impossible » et « base pas encore à
// jour » sont des états distincts, jamais confondus avec « rien à signaler ».

import { baseSansReglage, dateFr, unSeulEnvoi } from "../responsableEquipe.mjs";

export { unSeulEnvoi };

export const FONCTIONS_SANS_REPONSE = Object.freeze({
  contexte: "invest_confier_client_contexte",
  confier: "invest_confier_client_conseiller",
});

/** Colonnes lues sur la vue bureau (les 3 dernières arrivent avec la migration de la tâche 11b). */
export const COLONNES_SUIVI_SANS_REPONSE = "id,titre,envoye_le,repondre_avant,etat_reponse,relance_tache_id,relance_creee_le,responsable_notifie_le";

export const MOTIF_MAX = 300;

export const TEXTES_SANS_REPONSE = Object.freeze({
  titre: "Propositions sans réponse",
  titreHistorique: "Changements de conseiller",
  erreur: "Suivi des propositions sans réponse : lecture impossible pour le moment. Rechargez la fiche ou réessayez plus tard.",
  baseAncienne: "Suivi des propositions sans réponse : pas encore disponible (base pas encore à jour pour la tâche 11b).",
  aucunResponsable: "Aucun responsable d'équipe n'est désigné : personne n'est prévenu des propositions restées sans réponse, et personne ne peut confier ce client à un autre conseiller. Un administrateur le désigne dans Réglages Invest → Utilisateurs.",
  responsableInactif: (nom) => `Le responsable d'équipe désigné (${nom}) n'est plus un collaborateur Invest actif : personne n'est prévenu. Un administrateur doit désigner une autre personne dans Réglages Invest → Utilisateurs.`,
  relanceCreee: (le) => `Tâche de relance créée${le ? ` le ${le}` : ""} pour le conseiller.`,
  relanceAVenir: "Tâche de relance en préparation : le traitement automatique passe toutes les heures.",
  responsablePrevenu: (le) => `Responsable d'équipe prévenu${le ? ` le ${le}` : ""}.`,
  responsableNonPrevenuAucun: "Responsable d'équipe non prévenu : aucun responsable n'est désigné.",
  responsableAVenir: "Responsable d'équipe pas encore prévenu : le traitement automatique passe toutes les heures.",
  conseillerActuel: "Conseiller actuel",
  aucunConseiller: "Aucun conseiller rattaché",
  sansMission: "Ce client n'a aucune mission Invest : son conseiller se choisit à l'ouverture d'une mission.",
  reserve: "Seul le responsable d'équipe désigné peut confier ce client à un autre conseiller, toujours par sa décision.",
  bouton: "Confier à un autre conseiller",
  choisir: "Choisir le conseiller…",
  motif: "Motif (facultatif)",
  motifAide: `${MOTIF_MAX} caractères au plus.`,
  confirmer: (nom) => (nom ? `Confier ce client à ${nom} ?` : "Choisissez le conseiller à qui confier ce client."),
  consequence: "Le client verra ce conseiller dans son espace. Les tâches ouvertes de relance et de réponse aux propositions lui seront confiées. Le changement est noté dans l'historique.",
  confirmerOui: "Confirmer",
  envoi: "Enregistrement…",
  annuler: "Annuler",
  candidatsVide: "Aucun autre collaborateur Invest actif à qui confier ce client.",
  enregistre: (nom, n) => `Client confié à ${nom}.${n > 0 ? ` ${n} tâche${n > 1 ? "s" : ""} ouverte${n > 1 ? "s" : ""} lui ${n > 1 ? "ont" : "a"} été confiée${n > 1 ? "s" : ""}.` : ""}`,
  refus: "Seul le responsable d'équipe désigné peut confier un client à un autre conseiller.",
  motifTropLong: `Le motif dépasse ${MOTIF_MAX} caractères.`,
  motifBalise: "Le motif contient des caractères non autorisés (< ou >).",
  sansTitre: "Proposition d'investissement",
});

const TX = TEXTES_SANS_REPONSE;

/** Motif court facultatif : null si acceptable, sinon le problème (même règle que la base). */
export function problemeMotif(texte) {
  const t = String(texte ?? "").trim();
  if (!t) return null;
  if (t.length > MOTIF_MAX) return TX.motifTropLong;
  if (/[<>]/.test(t) || /[\u0001-\u0009\u000b-\u001f\u007f]/.test(t)) return TX.motifBalise;
  return null;
}

/**
 * État du bloc à partir des deux lectures (forme supabase-js { data, error }, ou null pendant le chargement) :
 *   envois   — invest_opportunite_envois_suivi filtrée sur le client ;
 *   contexte — invest_confier_client_contexte(client).
 * @returns { etat: "chargement" | "erreur" | "base_ancienne" | "rien" | "suivi", ... }
 */
export function etatSansReponse(envois, contexte) {
  if (!envois || !contexte) return { etat: "chargement" };
  const erreurs = [envois.error, contexte.error].filter(Boolean);
  if (erreurs.some(baseSansReglage)) return { etat: "base_ancienne", message: TX.baseAncienne };
  if (erreurs.length) return { etat: "erreur", message: TX.erreur };
  const c = contexte.data;
  if (!Array.isArray(envois.data) || !c || typeof c !== "object" || Array.isArray(c)) return { etat: "erreur", message: TX.erreur };

  const resp = c.responsable && typeof c.responsable === "object" ? c.responsable : null;
  const responsable = resp ? { nom: String(resp.nom || "").trim() || "Personne supprimée", actif: resp.actif === true } : null;
  const bandeau = !responsable ? TX.aucunResponsable : (!responsable.actif ? TX.responsableInactif(responsable.nom) : null);

  const lignes = envois.data.filter((e) => e && e.etat_reponse === "sans_reponse").map((e) => ({
    id: String(e.id),
    titre: String(e.titre || "").trim() || TX.sansTitre,
    envoyeLe: dateFr(e.envoye_le),
    delaiLe: dateFr(e.repondre_avant),
    relance: e.relance_creee_le ? TX.relanceCreee(dateFr(e.relance_creee_le)) : TX.relanceAVenir,
    relanceFaite: !!e.relance_creee_le,
    responsable: e.responsable_notifie_le ? TX.responsablePrevenu(dateFr(e.responsable_notifie_le))
      : (!responsable || !responsable.actif ? TX.responsableNonPrevenuAucun : TX.responsableAVenir),
    responsablePrevenu: !!e.responsable_notifie_le,
  }));

  const historique = (Array.isArray(c.historique) ? c.historique : []).map((h) => ({
    le: dateFr(h?.le),
    ancien: h?.ancien_nom || "aucun conseiller",
    nouveau: h?.nouveau_nom || "Personne supprimée",
    par: h?.par_nom || "Personne supprimée",
    motif: h?.motif ? String(h.motif) : null,
    taches: Number.isFinite(Number(h?.taches_reassignees)) ? Number(h.taches_reassignees) : 0,
  }));

  if (!lignes.length && !historique.length) return { etat: "rien" };

  const conseiller = c.conseiller && c.conseiller.id ? { id: String(c.conseiller.id), nom: String(c.conseiller.nom || "").trim() || "Sans nom", actif: c.conseiller.actif === true } : null;
  const aMission = c.a_mission === true;
  const peutConfier = c.peut_confier === true && aMission && lignes.length > 0;
  const options = (Array.isArray(c.candidats) ? c.candidats : [])
    .filter((o) => o && o.id && String(o.id) !== conseiller?.id)
    .map((o) => ({ id: String(o.id), nom: String(o.nom || "").trim() || "Sans nom" }));

  return { etat: "suivi", bandeau, responsable, lignes, historique, conseiller, aMission, peutConfier, options };
}

/** Le bouton « Confirmer » est-il utilisable ? */
export function choixConseillerValide({ choix, options, occupe, motif }) {
  if (occupe || !choix) return false;
  if (problemeMotif(motif)) return false;
  return (options || []).some((o) => o.id === choix);
}

/** Message après l'appel de invest_confier_client_conseiller : { ok, texte }. */
export function resultatConfier(reponse, nom) {
  if (!reponse) return { ok: false, texte: TX.erreur };
  if (reponse.error) {
    const e = reponse.error;
    if (baseSansReglage(e)) return { ok: false, texte: TX.baseAncienne };
    if (String(e.code) === "42501") return { ok: false, texte: TX.refus };
    // Refus métier de la base (22023, 23514, P0002) : message déjà rédigé pour l'écran.
    if (["22023", "23514", "P0002"].includes(String(e.code)) && e.message) return { ok: false, texte: String(e.message) };
    return { ok: false, texte: `Enregistrement impossible : ${e.message || "erreur inconnue"}` };
  }
  const n = Number(reponse.data?.taches_reassignees) || 0;
  return { ok: true, texte: TX.enregistre(nom || reponse.data?.nouveau_conseiller_nom || "le conseiller choisi", n) };
}
