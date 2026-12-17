// supabase/functions/portail-inviter-client/motAccueil.mjs — mot d'accueil du conseiller (tâche 5c du projet
// lancement-portail-client, amélioration U4 de l'audit).
//
// À sa première connexion, le client trouve dans « Messages » un premier message de son conseiller, qui
// l'accueille et l'invite à répondre. Ce mot d'accueil est un message ORDINAIRE du fil existant
// (table invest_portail_messages, auteur « profero », signé du conseiller du dossier) :
//   - au bureau (fiche client → « Gérer l'accès au portail »), un texte proposé par motAccueilParDefaut(),
//     modifiable avant l'invitation, avec l'aperçu tel que le client le verra ;
//   - la fonction Edge portail-inviter-client l'enregistre APRÈS l'ouverture de l'accès, UNE seule fois :
//     seulement si le fil du client est encore vide (decisionMotAccueil). Renvoyer un lien n'ajoute donc
//     jamais un second mot d'accueil ;
//   - aucun e-mail ni alerte au client (l'e-mail d'invitation suffit) ; aucune alerte au bureau (le
//     déclencheur de la tâche 13 n'alerte que pour un message du CLIENT).
//
// Module PUR : aucun accès base, réseau, horloge ni effet de bord. Testé dans Node par
// scripts/verif-portail-mot-accueil.mjs ; importé par index.ts (Deno) et, via la façade
// src/Invest/crm/motAccueil.js, par l'écran du bureau.

import { nomAfficheEmail, choisirConseillerDossier, conseillerInvitation } from "./invitation.mjs";

/** Même borne que la base (invest_message_texte_probleme) et que l'espace client (messagesVue.mjs). */
export const MOT_ACCUEIL_MAX = 2000;

// Règle du texte : COPIE de problemeMessage (src/Portail/messagesVue.mjs, tâche 12), elle-même copie de la
// fonction de la base invest_message_texte_probleme. Une fonction Edge ne peut rien importer de src/ ;
// scripts/verif-portail-mot-accueil.mjs vérifie que les deux donnent le même résultat, et la contrainte de la
// table reste le contrôle qui fait foi.
const RE_CONTROLE = /[\x01-\x09\x0b-\x1f\x7f]/;
const RE_INVISIBLE = /[​-‏‪-‮⁠-⁩﻿]/;
const RE_LIEN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(fr|com|net|org|io|eu|info|biz|be|ch)\b)/i;
const chaine = (v) => (typeof v === "string" ? v : "");

/** Texte tel que la base l'enregistre : fins de ligne Windows ramenées à « \n », espaces et retours retirés aux bords. */
export const nettoyerMotAccueil = (t) => chaine(t).replace(/\r\n/g, "\n").replace(/^[ \n]+|[ \n]+$/g, "");
/** Longueur comptée comme la base (char_length : un émoji = 1 caractère). */
export const longueurMotAccueil = (t) => Array.from(chaine(t)).length;

/** null si le texte est acceptable par la base, sinon la raison (mêmes phrases que l'espace client). */
export function problemeMotAccueil(brut) {
  const t = nettoyerMotAccueil(brut);
  if (!t) return "Le message est vide.";
  if (longueurMotAccueil(t) > MOT_ACCUEIL_MAX) return "Le message dépasse 2 000 caractères : raccourcissez-le ou appelez votre conseiller.";
  if (/[<>]/.test(t) || RE_CONTROLE.test(t) || RE_INVISIBLE.test(t)) return "Le message contient des caractères non autorisés (< > ou caractères invisibles).";
  if (/@/.test(t)) return "Pour votre sécurité, n'indiquez pas d'adresse e-mail dans le message.";
  if (RE_LIEN.test(t)) return "Pour votre sécurité, n'indiquez pas de lien dans le message.";
  return null;
}

const propre = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Mot d'accueil proposé au bureau : chaleureux, vouvoiement, 4 à 6 lignes, signé du prénom du conseiller.
 * Prénom du client mis en forme comme dans l'espace client et l'e-mail (« FRANÇOIS » → « François »),
 * sinon son nom, sinon « Bonjour, ». Rien d'interne : seulement les noms passés en paramètre.
 * @param p.prenom, p.nom   client
 * @param p.conseiller      nom complet du conseiller (« Matthieu Fumoleau ») ; vide = aucun texte ("")
 */
export function motAccueilParDefaut({ prenom = "", nom = "", conseiller = "" } = {}) {
  const nomConseiller = propre(conseiller);
  if (!nomConseiller) return "";
  const appel = nomAfficheEmail(propre(prenom, 100)) || nomAfficheEmail(propre(nom, 100));
  const signature = nomConseiller.split(" ")[0];
  return [
    appel ? `Bonjour ${appel},` : "Bonjour,",
    "",
    `Je suis ${nomConseiller}, votre conseiller Profero Invest. Bienvenue dans votre espace client !`,
    "Vous y suivrez l'avancement de votre projet, étape par étape, ainsi que les biens et les propositions que je prépare pour vous.",
    "Une question, une précision ? Répondez-moi simplement ici : je vous réponds sous 24 h ouvrées.",
    "",
    "À très bientôt,",
    signature,
  ].join("\n");
}

/**
 * Faut-il enregistrer le mot d'accueil, et quelle ligne ? (Appelé par la fonction Edge APRÈS l'ouverture de
 * l'accès, avec le nombre de messages déjà présents dans le fil du client.)
 * @param p.texte              texte envoyé par le bureau (vide ou absent = pas de mot d'accueil)
 * @param p.clientId           client invité
 * @param p.conseillerId       conseiller actif du dossier (même choix que la carte « Votre conseiller ») ou null
 * @param p.messagesExistants  nombre de messages du fil ; null = lecture impossible
 * @returns { action: "inserer", ligne } | { action: "ignorer", statut }
 *   statut : non_demande | sans_conseiller | deja_echanges | fil_illisible | texte_refuse
 */
export function decisionMotAccueil({ texte, clientId, conseillerId, messagesExistants } = {}) {
  const t = nettoyerMotAccueil(texte);
  if (!t) return { action: "ignorer", statut: "non_demande" };
  if (!conseillerId) return { action: "ignorer", statut: "sans_conseiller" };
  if (problemeMotAccueil(t)) return { action: "ignorer", statut: "texte_refuse" };
  if (messagesExistants === null || messagesExistants === undefined || !Number.isFinite(Number(messagesExistants))) return { action: "ignorer", statut: "fil_illisible" };
  if (Number(messagesExistants) > 0) return { action: "ignorer", statut: "deja_echanges" };
  return { action: "inserer", ligne: { client_id: clientId, auteur: "profero", auteur_utilisateur_id: conseillerId, texte: t } };
}

/**
 * État du bloc au bureau, AVANT l'invitation (lectures seules faites par l'écran) : même choix du conseiller
 * que l'e-mail et la carte « Votre conseiller » (choisirConseillerDossier + collaborateur actif).
 * @param p.dossiers           dossiers du client ; null = lecture impossible
 * @param p.utilisateur        collaborateur choisi ({ nom, actif }) ; utilisateurLu=false si lecture en erreur
 * @param p.messagesExistants  nombre de messages du fil ; null = lecture impossible
 * @returns { etat, conseiller } — etat : a_proposer | fil_illisible | deja_echanges | sans_conseiller | conseiller_illisible
 *          (a_proposer et fil_illisible : le champ est proposé ; la fonction décide en dernier, fil vide seulement)
 */
export function etatMotAccueil({ dossiers, utilisateur = null, utilisateurLu = true, messagesExistants = null } = {}) {
  if (dossiers == null || utilisateurLu === false) return { etat: "conseiller_illisible", conseiller: "" };
  const c = choisirConseillerDossier(dossiers) ? conseillerInvitation({ utilisateur }) : null;
  if (!c) return { etat: "sans_conseiller", conseiller: "" };
  if (messagesExistants === null || messagesExistants === undefined || !Number.isFinite(Number(messagesExistants))) return { etat: "fil_illisible", conseiller: c.nom };
  if (Number(messagesExistants) > 0) return { etat: "deja_echanges", conseiller: c.nom };
  return { etat: "a_proposer", conseiller: c.nom };
}

/** Ce que le bureau lit après l'invitation, selon le statut renvoyé par la fonction (`motAccueil`). */
export const RESULTATS_MOT_ACCUEIL = Object.freeze({
  ajoute: { ok: true, texte: "Mot d'accueil enregistré : c'est le premier message de son espace." },
  deja_echanges: { ok: true, texte: "Mot d'accueil non ajouté : le client a déjà des messages dans son espace." },
  non_demande: null,
  sans_conseiller: { ok: false, texte: "Mot d'accueil non ajouté : aucun conseiller actif sur le dossier." },
  fil_illisible: { ok: false, texte: "Mot d'accueil non ajouté (messages du client illisibles pour le moment) : écrivez-lui depuis « Messages » de la fiche si besoin." },
  texte_refuse: { ok: false, texte: "Mot d'accueil non ajouté : texte refusé." },
  erreur: { ok: false, texte: "Le mot d'accueil n'a pas pu être enregistré : écrivez-lui depuis « Messages » de la fiche." },
});
/** Phrase pour le bureau ; null si rien à dire (pas de mot d'accueil demandé, ou ancienne fonction sans statut). */
export const resultatMotAccueil = (statut) => (statut && Object.prototype.hasOwnProperty.call(RESULTATS_MOT_ACCUEIL, statut) ? RESULTATS_MOT_ACCUEIL[statut] : null);

/** Textes du bloc au bureau. */
export const TEXTES_MOT_ACCUEIL = Object.freeze({
  titre: "Mot d'accueil du conseiller",
  intro: "Premier message que le client trouvera dans « Messages » à sa première connexion, signé de son conseiller. Il ne déclenche aucun e-mail : l'e-mail d'invitation suffit.",
  case: "Ajouter ce mot d'accueil",
  libelle: "Texte du mot d'accueil (modifiable)",
  aide: "2 000 caractères au plus, sans adresse e-mail ni lien. Envoyé une seule fois, au moment de l'invitation.",
  retablir: "Revenir au texte proposé",
  apercu: "Aperçu : ce que verra le client",
  chargement: "Vérification des messages du client…",
  dejaEchanges: "Le client a déjà des messages dans son espace : aucun mot d'accueil ne sera ajouté.",
  sansConseiller: "Aucun conseiller actif sur le dossier de ce client : pas de mot d'accueil. Désignez son conseiller pour que le client trouve son premier message.",
  conseillerIllisible: "Conseiller illisible pour le moment : le mot d'accueil ne peut pas être préparé. Rechargez la fiche.",
  filIllisible: "Messages du client illisibles pour le moment : le mot d'accueil sera ajouté seulement si aucun message n'a encore été échangé.",
});
