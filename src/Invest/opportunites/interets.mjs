// src/Invest/opportunites/interets.mjs — règles des « investisseurs intéressés »
// par une opportunité (tâche 14). Module pur : aucune base, aucune horloge
// (la date est passée en paramètre), aucun effet de bord.
//
// Un intérêt relie une opportunité à UNE personne du CRM : un prospect ou un
// client, jamais les deux, jamais deux fois la même personne pour la même
// opportunité. Les règles de reconnaissance d'une personne déjà connue sont dans
// ../crm/rapprochement.mjs. Chaque ajout ou changement laisse une ligne dans
// l'historique CRM de la personne (actions du prospect, notes du client).
import { CANAUX, LIBELLES_CANAUX } from "./registre.mjs";
import { normaliserEmail, normaliserTelephone } from "../crm/rapprochement.mjs";

/** Canaux proposés à la saisie ; « page » (page individuelle) arrive en phase 5. */
export const CANAUX_SAISIE = CANAUX;
export const CANAUX_INTERET = Object.freeze([...CANAUX, "page"]);
export const LIBELLES_CANAUX_INTERET = Object.freeze({ ...LIBELLES_CANAUX, page: "Page individuelle" });

export const FINANCEMENTS = Object.freeze(["non_etudie", "accord_principe", "accord_ferme", "comptant"]);
export const LIBELLES_FINANCEMENTS = Object.freeze({ non_etudie: "Non étudié", accord_principe: "Accord de principe", accord_ferme: "Accord ferme", comptant: "Comptant" });

export const STATUTS_COMMERCIAUX = Object.freeze(["nouveau", "qualifie", "rendez_vous", "dossier_envoye", "reserve", "converti", "perdu"]);
export const LIBELLES_STATUTS_COMMERCIAUX = Object.freeze({
  nouveau: "Nouveau", qualifie: "Qualifié", rendez_vous: "Rendez-vous", dossier_envoye: "Dossier envoyé", reserve: "Réservé", converti: "Converti", perdu: "Perdu",
});

const plein = (s) => typeof s === "string" && s.trim() !== "";
const nettoye = (s) => (plein(s) ? s.trim() : "");

/**
 * Contrôle de la saisie « Ajouter un intéressé ». `diffusions` = diffusions
 * déclarées de l'opportunité (la diffusion liée doit en faire partie).
 * Rien n'est deviné : un budget absent reste absent (null), pas 0.
 */
export function validerSaisieInteret(saisie, diffusions = []) {
  const raisons = [];
  const s = saisie || {};
  if (!plein(s.nom)) raisons.push("Le nom est obligatoire.");
  if (plein(s.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim())) raisons.push("L'adresse e-mail n'est pas valide.");
  if (plein(s.telephone) && !normaliserTelephone(s.telephone)) raisons.push("Le téléphone ne contient aucun chiffre.");
  if (!CANAUX_SAISIE.includes(s.canal)) raisons.push("Choisissez un canal.");
  if (plein(s.diffusion_id) && !(diffusions || []).some((d) => d.id === s.diffusion_id)) raisons.push("La diffusion choisie n'est pas une diffusion déclarée de cette opportunité.");
  let budget = null;
  if (s.budget !== undefined && s.budget !== null && String(s.budget).trim() !== "") {
    const n = Number(String(s.budget).replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 0) raisons.push("Le budget doit être un nombre positif.");
    else budget = n;
  }
  if (plein(s.financement) && !FINANCEMENTS.includes(s.financement)) raisons.push("Financement inconnu.");
  if (raisons.length) return { ok: false, raisons };
  return {
    ok: true,
    saisie: {
      nom: nettoye(s.nom), prenom: nettoye(s.prenom), email: nettoye(s.email), telephone: nettoye(s.telephone), canal: s.canal,
      diffusion_id: plein(s.diffusion_id) ? s.diffusion_id : null, budget, financement: plein(s.financement) ? s.financement : null, commentaire: nettoye(s.commentaire),
    },
  };
}

/**
 * Ligne `invest_opportunite_interets` pour une personne déjà identifiée :
 * `personne` = { type: "prospect" | "client", id }. Exactement un des deux
 * identifiants est renseigné.
 */
export function ligneInteret({ opportunite, personne, saisie, consultantId = null, aujourdhui = null }) {
  if (!opportunite?.id) return { ok: false, raison: "Opportunité manquante." };
  if (!personne?.id || !["prospect", "client"].includes(personne.type)) return { ok: false, raison: "Personne manquante." };
  const ligne = {
    opportunite_id: opportunite.id,
    version_id: opportunite.version_courante_id || null,
    prospect_id: personne.type === "prospect" ? personne.id : null,
    client_id: personne.type === "client" ? personne.id : null,
    canal: saisie.canal,
    diffusion_id: saisie.diffusion_id || null,
    budget: saisie.budget ?? null,
    financement: saisie.financement || null,
    statut_commercial: "nouveau",
    consultant_id: consultantId || null,
    commentaire: saisie.commentaire || null,
  };
  if (aujourdhui) ligne.date_interet = String(aujourdhui).slice(0, 10);
  return { ok: true, ligne };
}

/**
 * Nouvelle fiche prospect pour « Nouvelle personne » : uniquement des champs
 * qui existent déjà sur invest_prospects. source = `source` si fournie (tâche 18 :
 * « Page opportunité »), sinon le canal (en clair),
 * responsable = le consultant. Budget et commentaire du prospect : repris de la
 * saisie seulement s'ils sont renseignés (budget_global, commentaire).
 */
export function prospectDepuisSaisie(saisie, { responsable = "", auteur = "", source = "" } = {}) {
  const p = {
    nom: saisie.nom, prenom: saisie.prenom || "",
    email: saisie.email || null, telephone: saisie.telephone || null,
    source: source || LIBELLES_CANAUX_INTERET[saisie.canal] || saisie.canal,
    responsable: responsable || null,
    created_by: auteur || null, updated_by: auteur || null,
    is_deleted: false,
  };
  if (saisie.budget != null) p.budget_global = saisie.budget;
  if (saisie.commentaire) p.commentaire = saisie.commentaire;
  return p;
}

// ─── Historique CRM ──────────────────────────────────────────────────────────
const refOpp = (opp) => opp?.reference || "opportunité";

/** Texte d'historique pour un événement : "ajout" | "statut" | "prochaine_action". */
export function texteHistorique({ evenement, opportunite, interet = {}, avant = null }) {
  const ref = refOpp(opportunite);
  if (evenement === "ajout") {
    const canal = LIBELLES_CANAUX_INTERET[interet.canal] || interet.canal;
    return `Intéressé par l'opportunité ${ref} (canal : ${canal}).`;
  }
  if (evenement === "statut") {
    return `Opportunité ${ref} : statut commercial « ${LIBELLES_STATUTS_COMMERCIAUX[avant] || avant} » → « ${LIBELLES_STATUTS_COMMERCIAUX[interet.statut_commercial] || interet.statut_commercial} ».`;
  }
  if (evenement === "prochaine_action") {
    const quand = interet.date_prochaine_action ? ` (pour le ${String(interet.date_prochaine_action).slice(0, 10).split("-").reverse().join("/")})` : "";
    return plein(interet.prochaine_action) ? `Opportunité ${ref} : prochaine action « ${interet.prochaine_action.trim()} »${quand}.` : `Opportunité ${ref} : prochaine action retirée.`;
  }
  return `Opportunité ${ref} : mise à jour.`;
}

/**
 * Ligne d'historique CRM : prospect → `invest_prospect_actions` ; client →
 * `invest_notes` (la table de notes de la fiche client, onglet Activité).
 */
export function ligneHistorique({ personne, evenement, opportunite, interet, avant = null, auteur = "", maintenant }) {
  const resume = texteHistorique({ evenement, opportunite, interet, avant });
  if (personne.type === "client") {
    return { table: "invest_notes", ligne: { client_id: personne.id, auteur: auteur || "", type: "commentaire", contenu: resume } };
  }
  return {
    table: "invest_prospect_actions",
    ligne: {
      prospect_id: personne.id, created_by: auteur || null, ...(maintenant ? { date_action: maintenant } : {}),
      type_action: "opportunité", resume,
      prochaine_action: evenement === "prochaine_action" ? nettoye(interet.prochaine_action) : "",
      date_prochaine_action: evenement === "prochaine_action" ? interet.date_prochaine_action || null : null,
      donnees: { source: "Opportunités", opportunite_id: opportunite?.id || null, evenement },
    },
  };
}

// ─── Compteurs et liste ──────────────────────────────────────────────────────
/**
 * Nombre d'intéressés par opportunité. Renvoie null (et non 0) si la lecture a
 * échoué : l'écran affiche alors « — », jamais un faux zéro.
 */
export function compterInteresses(lignes, idsOpportunites = []) {
  if (!Array.isArray(lignes)) return null;
  const m = new Map(idsOpportunites.map((id) => [id, 0]));
  for (const l of lignes) m.set(l.opportunite_id, (m.get(l.opportunite_id) || 0) + 1);
  return m;
}

/** Libellé de la personne d'un intérêt à partir des fiches lues. */
export function nomPersonne(interet, prospects, clients) {
  const f = interet.prospect_id ? prospects.get(interet.prospect_id) : clients.get(interet.client_id);
  const n = f ? [f.prenom, f.nom].filter(plein).join(" ") : "";
  return n || "Personne introuvable";
}

/** Tâche 3d : noms des intéressés encore au statut commercial « Réservé » (rappel après « Annuler la réservation »). */
export const nomsInteretsReserves = (interets, prospects, clients) =>
  (interets || []).filter((i) => i.statut_commercial === "reserve").map((i) => nomPersonne(i, prospects, clients));

/** Tâche 3e : noms des intéressés encore actifs (ni convertis, ni perdus), rappelés avant une nouvelle version. */
export const STATUTS_INTERET_CLOS = Object.freeze(["converti", "perdu"]);
export const nomsInteretsActifs = (interets, prospects, clients) =>
  (interets || []).filter((i) => !STATUTS_INTERET_CLOS.includes(i.statut_commercial)).map((i) => nomPersonne(i, prospects, clients));

export const typePersonne = (interet) => (interet.prospect_id ? "prospect" : "client");
export { normaliserEmail };
