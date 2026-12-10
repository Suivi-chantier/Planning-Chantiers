// src/Invest/opportunites/envoiClient.mjs — règles PURES du bouton « Envoyer au client » (tâche 9 du projet
// portail-client-invest) : la proposition d'investissement arrive dans l'espace client du destinataire.
//
// Aucun accès Supabase, aucune horloge (la date du jour arrive en paramètre), aucun effet de bord.
// La base décide (fonction invest_envoyer_opportunite, SECURITY DEFINER) : ce module ne fait que
// prévenir AVANT l'appel, avec les mêmes règles, pour ne pas proposer un envoi que la base refuserait.
// Il n'envoie aucun e-mail : la proposition apparaît dans l'espace client, rien d'autre.

/** Statuts d'opportunité qui autorisent l'envoi (mêmes que la diffusion). */
export const STATUTS_ENVOI = Object.freeze(["validee", "en_commercialisation"]);
/** Délai de réponse affiché au client (la base l'écrit : envoyé + 72 heures). */
export const DELAI_REPONSE_HEURES = 72;

export const TEXTES_ENVOI = Object.freeze({
  titre: "Envoyer au client",
  intro: "La version validée en cours apparaît dans l'espace client du destinataire (carte « Vos propositions d'investissement ») : "
    + "titre, description, chiffres clés avec la mention « estimations prévisionnelles, non garanties », ville (adresse exacte seulement si sa lettre de mission est signée). "
    + "Jamais les honoraires, le vendeur, l'agence, l'annonce ni les notes. Aucun e-mail n'est envoyé.",
  choix: "Client destinataire",
  choisir: "Choisir un client…",
  bouton: "Envoyer au client",
  envoi: "Envoi…",
  envoyes: "Déjà envoyée à",
  aucun: "Pas encore envoyée à un client.",
  retirer: "Retirer",
  indisponible: "Envoi au client pas encore disponible : la base n'est pas encore à jour (migration de la tâche 9 en attente de validation).",
  lecture: "Impossible de lire les envois pour le moment.",
  droits: "L'envoi au client est réservé aux collaborateurs ayant accès aux pages Opportunités et CRM.",
  accesClient: "Seul un client ayant un accès actif à son espace client peut recevoir une proposition.",
});

const jour = (v) => (v ? String(v).slice(0, 10) : "");

/**
 * Peut-on envoyer la version en cours ? Mêmes règles que la base, dans le même ordre.
 * @returns { ok: true } | { ok: false, raisons: [texte] }
 */
export function controlerEnvoi({ opportunite, version, aujourdhui }) {
  const raisons = [];
  if (!opportunite || !version) return { ok: false, raisons: ["Aucune version en cours."] };
  if (!version.validee_le) raisons.push("La version en cours n'est pas validée : seule une version validée peut être envoyée.");
  else {
    if (version.remplacee_par || opportunite.version_courante_id !== version.id) raisons.push("Cette version n'est plus la version en cours de l'opportunité.");
    if (!version.valide_jusquau || jour(version.valide_jusquau) < jour(aujourdhui)) raisons.push("La version validée a expiré : validez une nouvelle version.");
  }
  if (!STATUTS_ENVOI.includes(opportunite.statut)) raisons.push("L'opportunité doit être validée ou en commercialisation.");
  if (opportunite.a_actualiser || (Array.isArray(opportunite.ecarts) && opportunite.ecarts.length > 0)) raisons.push("L'opportunité est à actualiser : le bien a changé depuis la validation.");
  if (version.validee_le) {
    const p = version.donnees_publiques;
    if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).length === 0) raisons.push("Cette version n'a pas de contenu figé : validez une nouvelle version.");
    else if (Array.isArray(p.alertes) && p.alertes.length > 0) raisons.push("Une donnée confidentielle a été détectée dans les textes de la version.");
  }
  return raisons.length ? { ok: false, raisons } : { ok: true };
}

/** La table ou la fonction n'existe pas encore (migration non appliquée) : bouton désactivé avec message. */
export function baseNonAJour(erreur) {
  if (!erreur) return false;
  const code = String(erreur.code || "");
  const texte = `${erreur.message || ""} ${erreur.details || ""} ${erreur.hint || ""}`;
  return ["42P01", "PGRST205", "PGRST202", "42883"].includes(code)
    || /invest_opportunite_envois|invest_envoyer_opportunite|invest_retirer_envoi_opportunite/.test(texte) && /does not exist|could not find|schema cache/i.test(texte);
}

/** Message affiché au collaborateur pour une erreur de la base. */
export function messageErreurEnvoi(erreur) {
  if (!erreur) return "";
  if (baseNonAJour(erreur)) return TEXTES_ENVOI.indisponible;
  if (String(erreur.code) === "42501") return TEXTES_ENVOI.droits;
  const m = String(erreur.message || "").trim();
  return m ? `La base a refusé : ${m}` : "La base a refusé l'envoi.";
}

/** Nom affiché d'un client dans la liste de choix (prénom nom, sinon nom, sinon « Client sans nom »). */
export const nomClient = (c) => [c?.prenom, c?.nom].map((x) => String(x || "").trim()).filter(Boolean).join(" ") || "Client sans nom";

/** Texte de confirmation (une seule question, avant l'écriture). */
export function confirmationEnvoi({ client, version }) {
  return `Envoyer la version ${version?.numero ?? ""} de cette opportunité à ${nomClient(client)} ?\n\n`
    + "Elle apparaîtra dans son espace client, avec un délai de réponse de 72 heures. Aucun e-mail n'est envoyé.";
}

/** Envois affichés dans la section : actifs d'abord, puis retirés ; du plus récent au plus ancien. */
export function envoisAffiches(envois, clients) {
  const noms = new Map((clients || []).map((c) => [c.id, nomClient(c)]));
  return [...(envois || [])]
    .sort((a, b) => (a.statut === b.statut ? 0 : a.statut === "envoyee" ? -1 : 1) || String(b.envoye_le || "").localeCompare(String(a.envoye_le || "")))
    .map((e) => ({ id: e.id, client: noms.get(e.client_id) || "Client", actif: e.statut === "envoyee", envoyeLe: jour(e.envoye_le), repondreAvant: e.repondre_avant || null, retireLe: jour(e.retiree_le) }));
}

/** Clients encore sans proposition active pour cette opportunité (un seul envoi actif par client). */
export function clientsDisponibles(clients, envois) {
  const deja = new Set((envois || []).filter((e) => e.statut === "envoyee").map((e) => e.client_id));
  return [...(clients || [])].filter((c) => c && !deja.has(c.id)).sort((a, b) => nomClient(a).localeCompare(nomClient(b), "fr"));
}
