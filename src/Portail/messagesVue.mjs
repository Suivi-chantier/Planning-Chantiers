// src/Portail/messagesVue.mjs — logique PURE du fil de messages client ↔ conseiller (tâche 12 du projet
// portail-client-invest), partagée par l'espace client, l'aperçu admin et la fiche client du bureau.
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. Les lignes arrivent :
//   - côté client : de la vue portail_messages (id, envoye_le, auteur, auteur_nom, texte, lu_client_le), lue par
//     PortailClient.jsx, ou par portail_apercu_client (clé « messages ») pour l'aperçu admin ;
//   - côté bureau : de la table invest_portail_messages (lecture réservée aux collaborateurs Invest), lue par
//     MessagesClient.jsx (fiche client).
//
// Règles (projet, section « Échanges et notifications ») :
//   - un fil par client avec son conseiller, engagement affiché : « Réponse sous 72 h ouvrées » ;
//   - le texte est contrôlé PAR LA BASE (invest_message_texte_probleme) ; ce module applique la même règle avant
//     l'envoi pour prévenir le client tout de suite, sans jamais remplacer le contrôle de la base ;
//   - chargement, erreur, vide et « base pas encore à jour » restent quatre états distincts : une erreur n'est
//     jamais « aucun message ».

/** Longueur maximale d'un message (même borne que la base). */
export const MESSAGE_MAX = 2000;
/** Limite de débit côté client (même borne que la base) : messages par heure glissante. */
export const MESSAGES_PAR_HEURE = 30;
/** Colonnes de la vue client portail_messages, dans l'ordre (les seules que le client reçoit). */
export const COLONNES_MESSAGES = Object.freeze(["id", "envoye_le", "auteur", "auteur_nom", "texte", "lu_client_le"]);
/** Colonnes lues par le bureau dans la table invest_portail_messages. */
export const COLONNES_MESSAGES_BUREAU = Object.freeze(["id", "auteur", "auteur_utilisateur_id", "texte", "envoye_le", "lu_client_le", "lu_bureau_le"]);
/** Fonctions de la base (écriture) : deux pour le client, deux pour le bureau. */
export const FONCTIONS_MESSAGES = Object.freeze({
  envoyer: "portail_envoyer_message", marquerLus: "portail_marquer_messages_lus",
  repondre: "invest_envoyer_message_client", marquerLusBureau: "invest_marquer_messages_client_lus",
});
/** Nombre de messages lus au plus (les plus récents), côté client comme côté bureau. */
export const MESSAGES_LUS_MAX = 200;

export const ENGAGEMENT = "Réponse sous 72 h ouvrées";

export const TEXTES_MESSAGES = Object.freeze({
  titre: "Messages",
  engagement: ENGAGEMENT,
  intro: "Une question ? Écrivez à votre conseiller : il vous répond ici.",
  chargement: "Chargement de vos messages…",
  erreur: "Impossible d'afficher vos messages pour le moment. Réessayez dans quelques instants ou appelez votre conseiller.",
  indisponible: "La messagerie arrive très bientôt dans votre espace. En attendant, votre conseiller reste joignable par téléphone.",
  vide: "Aucun message pour le moment. Écrivez à votre conseiller : votre échange s'affichera ici.",
  libelle: "Votre message",
  aide: "2 000 caractères au plus. Sans adresse e-mail ni lien : votre conseiller vous répond ici.",
  envoyer: "Envoyer mon message",
  envoi: "Envoi en cours…",
  envoye: "Message envoyé. Votre conseiller vous répond sous 72 h ouvrées.",
  vous: "Vous",
  profero: "Votre conseiller Profero",
  inconnu: "Message",
  nouveau: "Nouveau",
  apercu: "Aperçu : le client écrit ici à son conseiller. Lecture seule : aucun message ne peut être envoyé d'ici.",
});

export const TEXTES_MESSAGES_BUREAU = Object.freeze({
  titre: "Messages du client (espace client)",
  engagement: "Engagement affiché au client : réponse sous 72 h ouvrées.",
  chargement: "Chargement des messages…",
  erreur: "Messages illisibles pour le moment : rechargez la fiche. Ne concluez pas qu'il n'y a aucun message.",
  indisponible: "Fil de messages pas encore disponible : la base n'est pas encore à jour.",
  vide: "Aucun message échangé avec ce client dans son espace pour le moment.",
  libelle: "Répondre au client",
  aide: "2 000 caractères au plus, sans adresse e-mail ni lien. Le client voit votre nom. Répondre marque ses messages comme lus.",
  envoyer: "Envoyer la réponse",
  envoi: "Envoi…",
  envoye: "Réponse envoyée : le client la voit dans son espace.",
  marquerLus: "Marquer comme lus",
  aLire: (n) => `${n} message${n > 1 ? "s" : ""} du client à lire`,
  client: "Client",
  collaborateur: "Collaborateur Profero",
  luClient: "Lu par le client",
  nonLuClient: "Pas encore lu par le client",
});

const texte = (v) => (typeof v === "string" ? v : "");
const RE_CONTROLE = /[\x01-\x09\x0b-\x1f\x7f]/;
const RE_INVISIBLE = /[​-‏‪-‮⁠-⁩﻿]/;
const RE_LIEN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(fr|com|net|org|io|eu|info|biz|be|ch)\b)/i;

/** Longueur comptée comme la base (char_length : un émoji = 1 caractère). */
export const longueurMessage = (t) => Array.from(texte(t)).length;

/** Texte tel que la base l'enregistre : fins de ligne Windows ramenées à « \n », espaces et retours retirés aux bords. */
export const nettoyerMessage = (t) => texte(t).replace(/\r\n/g, "\n").replace(/^[ \n]+|[ \n]+$/g, "");

/**
 * Même règle que la base (invest_message_texte_probleme) : null si le message est acceptable, sinon la raison.
 * Un numéro de téléphone est permis ; une adresse e-mail ou un lien ne le sont pas.
 */
export function problemeMessage(brut) {
  const t = nettoyerMessage(brut);
  if (!t) return "Le message est vide.";
  if (longueurMessage(t) > MESSAGE_MAX) return "Le message dépasse 2 000 caractères : raccourcissez-le ou appelez votre conseiller.";
  if (/[<>]/.test(t) || RE_CONTROLE.test(t) || RE_INVISIBLE.test(t)) return "Le message contient des caractères non autorisés (< > ou caractères invisibles).";
  if (/@/.test(t)) return "Pour votre sécurité, n'indiquez pas d'adresse e-mail dans le message.";
  if (RE_LIEN.test(t)) return "Pour votre sécurité, n'indiquez pas de lien dans le message.";
  return null;
}

/** Contrôle avant envoi : { ok: true, texte } (texte nettoyé) ou { ok: false, raison }. */
export function controlerMessage(brut) {
  const raison = problemeMessage(brut);
  return raison ? { ok: false, raison } : { ok: true, texte: nettoyerMessage(brut) };
}

const TEXTE_ERR = (e) => `${e?.message || ""} ${e?.details || ""} ${e?.hint || ""}`;
/** La base n'a pas encore la vue ou la fonction (migration non appliquée) : « bientôt disponible », jamais une erreur vague. */
export function baseNonAJour(erreur) {
  if (!erreur) return false;
  if (["42P01", "PGRST205", "PGRST202", "42883"].includes(erreur.code)) return true;
  return /portail_messages|portail_envoyer_message|invest_portail_messages|invest_envoyer_message_client/.test(TEXTE_ERR(erreur))
    && /does not exist|could not find|n'existe pas|schema cache/i.test(TEXTE_ERR(erreur));
}

/** Réponse de la lecture ({ data, error }) → section : { etat: "ok" | "vide" | "erreur" | "indisponible", lignes }. */
export function sectionMessages(reponse) {
  if (!reponse) return { etat: "erreur", lignes: [] };
  if (reponse.error) return { etat: baseNonAJour(reponse.error) ? "indisponible" : "erreur", lignes: [] };
  const lignes = Array.isArray(reponse.data) ? reponse.data : [];
  return { etat: lignes.length ? "ok" : "vide", lignes };
}

/** Date et heure de Paris, « 10/12/2026 à 15:03 » ; chaîne vide si illisible (jamais une date inventée). */
export function dateHeureMessage(iso) {
  const d = new Date(texte(iso));
  if (!texte(iso) || Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute}`;
}

const chronologique = (a, b) => (texte(a.envoye_le) < texte(b.envoye_le) ? -1 : texte(a.envoye_le) > texte(b.envoye_le) ? 1 : texte(a.id) < texte(b.id) ? -1 : texte(a.id) > texte(b.id) ? 1 : 0);

/**
 * Fil affiché au client (et à l'identique dans l'aperçu admin).
 * @param section  résultat de sectionMessages() / etatSection(), ou { etat: "indisponible" } ; undefined = chargement.
 * @returns { etat: "chargement" | "erreur" | "indisponible" | "vide", texte, messages: [] }
 *        | { etat: "pret", messages: [{ id, deClient, auteur, date, texte, nouveau }] } — ordre chronologique.
 */
export function filMessages(section) {
  if (section === undefined || section === null || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_MESSAGES.chargement, messages: [] };
  if (section.etat === "indisponible") return { etat: "indisponible", texte: TEXTES_MESSAGES.indisponible, messages: [] };
  if (section.etat === "erreur" || !Array.isArray(section.lignes)) return { etat: "erreur", texte: TEXTES_MESSAGES.erreur, messages: [] };
  if (section.lignes.length === 0) return { etat: "vide", texte: TEXTES_MESSAGES.vide, messages: [] };
  const messages = [...section.lignes].sort(chronologique).map((m) => {
    const deClient = m.auteur === "client";
    const deProfero = m.auteur === "profero";
    return {
      id: m.id, deClient,
      auteur: deClient ? TEXTES_MESSAGES.vous : deProfero ? (texte(m.auteur_nom).trim() || TEXTES_MESSAGES.profero) : TEXTES_MESSAGES.inconnu,
      date: dateHeureMessage(m.envoye_le),
      texte: texte(m.texte),
      nouveau: deProfero && !m.lu_client_le,
    };
  });
  return { etat: "pret", messages };
}

/** Le client a des messages du bureau pas encore lus (la partie chargement les marque alors comme lus). */
export const aMarquerLus = (section) => section?.etat === "ok" && Array.isArray(section.lignes) && section.lignes.some((m) => m.auteur === "profero" && !m.lu_client_le);

/** Erreur renvoyée par la base à l'envoi → phrase pour le client (ou le collaborateur). */
export function messageErreurEnvoi(erreur, { bureau = false } = {}) {
  const e = erreur || {};
  if (baseNonAJour(e)) return bureau ? TEXTES_MESSAGES_BUREAU.indisponible : TEXTES_MESSAGES.indisponible;
  if (e.code === "42501") return bureau ? "Envoi refusé : vos droits ne permettent pas d'écrire à ce client." : "Votre session a expiré : reconnectez-vous pour envoyer votre message.";
  if (["22023", "54000", "23514", "P0002"].includes(e.code) && texte(e.message).trim()) return texte(e.message).trim();
  return bureau ? `Envoi impossible pour le moment${e.message ? ` (${e.message})` : ""}.` : "Votre message n'a pas pu être envoyé. Réessayez dans quelques instants.";
}

/** Un seul envoi à la fois (double clic, Entrée répétée) : le second appel reçoit la promesse du premier. */
export function unSeulEnvoi() {
  let enCours = null;
  return (action) => {
    if (enCours) return enCours;
    enCours = Promise.resolve().then(action).finally(() => { enCours = null; });
    return enCours;
  };
}

/**
 * Fil affiché au bureau (fiche client).
 * @param reponse       { data, error } de la lecture de invest_portail_messages ; undefined = chargement.
 * @param utilisateurs  [{ id, nom }] (déjà lus par la fiche) : nom du collaborateur auteur.
 * @returns { etat: "chargement" | "erreur" | "indisponible" | "vide", texte, messages: [], aLire: 0 }
 *        | { etat: "pret", messages: [{ id, deClient, auteur, date, texte, aLire, luParClient }], aLire }
 */
export function filBureau(reponse, utilisateurs = []) {
  const T = TEXTES_MESSAGES_BUREAU;
  if (reponse === undefined || reponse === null) return { etat: "chargement", texte: T.chargement, messages: [], aLire: 0 };
  const s = sectionMessages(reponse);
  if (s.etat === "indisponible") return { etat: "indisponible", texte: T.indisponible, messages: [], aLire: 0 };
  if (s.etat === "erreur") return { etat: "erreur", texte: T.erreur, messages: [], aLire: 0 };
  if (s.etat === "vide") return { etat: "vide", texte: T.vide, messages: [], aLire: 0 };
  const noms = new Map((Array.isArray(utilisateurs) ? utilisateurs : []).map((u) => [u.id, texte(u.nom).trim()]));
  const messages = [...s.lignes].sort(chronologique).map((m) => {
    const deClient = m.auteur === "client";
    return {
      id: m.id, deClient,
      auteur: deClient ? T.client : (noms.get(m.auteur_utilisateur_id) || T.collaborateur),
      date: dateHeureMessage(m.envoye_le),
      texte: texte(m.texte),
      aLire: deClient && !m.lu_bureau_le,
      luParClient: !deClient && !!m.lu_client_le,
    };
  });
  return { etat: "pret", messages, aLire: messages.filter((m) => m.aLire).length };
}
