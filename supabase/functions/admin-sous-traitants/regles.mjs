// supabase/functions/admin-sous-traitants/regles.mjs
//
// Règles PURES des accès sous-traitants (chantiers sous-traités, tâche 11) :
// validation d'une demande de création, choix de l'adresse de connexion,
// refus d'une adresse déjà utilisée, mode de connexion d'un compte existant,
// désactivation / réactivation. Aucun accès Supabase, aucune horloge, aucun
// effet de bord : index.ts (serveur) et l'onglet Réglages (façade
// src/Renovation/accesSousTraitants.js) fournissent les données.
// Testé par scripts/verif-acces-sous-traitants-reglages.mjs.
//
// Décision de François (12/12/2026) : un sous-traitant n'a JAMAIS de fiche
// dans la liste des utilisateurs (`utilisateurs`). Son accès = un compte de
// connexion + une ligne `sous_traitant_comptes` rattachée à UNE fiche
// fournisseur marquée sous-traitant. Rien ici ne produit de ligne
// `utilisateurs`.

export const ACTIONS_SOUS_TRAITANTS = Object.freeze(["lister", "creer"]);

// Les trois façons de se connecter (section « Accès sous-traitant » du projet).
export const MODES_CONNEXION = Object.freeze(["email_mdp", "lien_email", "identifiant"]);
export const LIBELLES_MODE_CONNEXION = Object.freeze({
  email_mdp:   "E-mail et mot de passe",
  lien_email:  "Lien envoyé par e-mail",
  identifiant: "Identifiant sans e-mail",
  inconnu:     "Mode de connexion non disponible",
});

// Mêmes règles que les comptes collaborateurs (src/constants.js,
// supabase/functions/admin-users-local) : le script de vérification compare.
export const DOMAINE_LOCAL = "profero.local";
export const IDENTIFIANT_REGEX = /^[a-z0-9][a-z0-9._-]{1,29}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MOT_DE_PASSE_MIN = 8;
export const NOM_MAX = 120; // contrainte de la colonne sous_traitant_comptes.nom

export const estUuid = (v) => UUID_REGEX.test(String(v || ""));
export const estEmailLocal = (email) => String(email || "").trim().toLowerCase().endsWith("@" + DOMAINE_LOCAL);
export const emailDepuisIdentifiant = (identifiant) => `${String(identifiant || "").trim().toLowerCase()}@${DOMAINE_LOCAL}`;
export const identifiantDepuisEmail = (email) => String(email || "").replace(new RegExp(`@${DOMAINE_LOCAL.replace(".", "\\.")}$`, "i"), "");

const refus = (erreur) => ({ ok: false, statut: 400, erreur });

/**
 * Valide une demande de création d'accès.
 * @param corps { fournisseur_id, nom, mode, email?, identifiant?, password? }
 * @returns { ok: true, fournisseurId, nom, mode, email, identifiant|null, password|null }
 *        | { ok: false, statut: 400, erreur }
 */
export function validerCreation(corps) {
  const fournisseurId = String(corps?.fournisseur_id || "").trim();
  if (!estUuid(fournisseurId)) return refus("Choisissez la fiche du sous-traitant.");

  const nom = String(corps?.nom || "").trim().replace(/\s+/g, " ");
  if (!nom) return refus("Le nom de la personne est obligatoire.");
  if (nom.length > NOM_MAX) return refus(`Le nom ne doit pas dépasser ${NOM_MAX} caractères.`);

  const mode = String(corps?.mode || "");
  if (!MODES_CONNEXION.includes(mode)) return refus("Choisissez le mode de connexion.");

  const password = String(corps?.password ?? "");
  const avecMotDePasse = mode === "email_mdp" || mode === "identifiant";
  if (avecMotDePasse && password.length < MOT_DE_PASSE_MIN) {
    return refus(`Le mot de passe doit contenir au moins ${MOT_DE_PASSE_MIN} caractères.`);
  }

  if (mode === "identifiant") {
    const identifiant = String(corps?.identifiant || "").trim().toLowerCase();
    if (!IDENTIFIANT_REGEX.test(identifiant)) {
      return refus("Identifiant invalide : 2 à 30 caractères, lettres minuscules, chiffres, . _ - (doit commencer par une lettre ou un chiffre).");
    }
    return { ok: true, fournisseurId, nom, mode, email: emailDepuisIdentifiant(identifiant), identifiant, password };
  }

  const email = String(corps?.email || "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) return refus("Adresse e-mail invalide.");
  if (estEmailLocal(email)) return refus(`Le domaine ${DOMAINE_LOCAL} est réservé aux comptes sans e-mail : choisissez « Identifiant sans e-mail ».`);
  return { ok: true, fournisseurId, nom, mode, email, identifiant: null, password: avecMotDePasse ? password : null };
}

/**
 * La fiche choisie peut-elle recevoir un accès ? (la base le vérifie aussi :
 * déclencheur sous_traitant_comptes_verifier_fiche).
 */
export function decisionFiche(fiche) {
  if (!fiche) return { ok: false, statut: 404, erreur: "Fiche fournisseur introuvable." };
  if (fiche.est_sous_traitant !== true) {
    return { ok: false, statut: 422, erreur: `La fiche « ${fiche.nom || "sans nom"} » n'est pas marquée sous-traitant (Réglages > Fournisseurs).` };
  }
  return { ok: true };
}

/**
 * L'adresse de connexion est-elle libre ? Une adresse déjà utilisée n'est
 * JAMAIS reprise : collaborateur, client Invest, ou tout compte de connexion
 * existant (même jamais utilisé).
 * @param p { mode, collaborateur: bool, clientInvest: bool, compteExistant: bool }
 */
export function decisionAdresse({ mode, collaborateur, clientInvest, compteExistant } = {}) {
  const local = mode === "identifiant";
  if (collaborateur) {
    return { ok: false, statut: 409, erreur: local
      ? "Cet identifiant est déjà celui d'un collaborateur Profero."
      : "Cette adresse est celle d'un collaborateur Profero : elle ne peut pas servir à un accès sous-traitant." };
  }
  if (clientInvest) {
    return { ok: false, statut: 409, erreur: "Cette adresse est celle d'un client Profero Invest : elle ne peut pas servir à un accès sous-traitant." };
  }
  if (compteExistant) {
    return { ok: false, statut: 409, erreur: local
      ? "Cet identifiant est déjà pris."
      : "Un compte de connexion existe déjà avec cette adresse. Utilisez une autre adresse." };
  }
  return { ok: true };
}

/**
 * Ce que le serveur demande à Supabase Auth pour chaque mode. Aucun des trois
 * ne crée de ligne `utilisateurs`.
 *  - email_mdp   : compte créé avec le mot de passe choisi, adresse confirmée, aucun e-mail envoyé ;
 *  - identifiant : idem avec l'adresse interne identifiant@profero.local ;
 *  - lien_email  : invitation Supabase (même e-mail que pour un collaborateur) :
 *                  la personne clique sur le lien et choisit son mot de passe.
 */
export function planCreationCompte(demande) {
  if (demande.mode === "lien_email") return { methode: "invitation", email: demande.email };
  return { methode: "creation_directe", email: demande.email, password: demande.password, email_confirm: true };
}

/** Mode de connexion d'un compte existant, d'après son compte Auth (ou null). */
export function modeConnexionCompte(auth) {
  if (!auth || !auth.email) return "inconnu";
  if (estEmailLocal(auth.email)) return "identifiant";
  if (auth.invited_at) return "lien_email";
  return "email_mdp";
}

/**
 * Ligne affichée dans la liste. `auth` = informations du compte de connexion
 * (fournies par le serveur) ; absentes → « non disponible », jamais deviné.
 */
export function ligneAcces(compte, { fiche = null, auth = null } = {}) {
  const mode = modeConnexionCompte(auth);
  const connexion = mode === "inconnu" ? null
    : mode === "identifiant" ? identifiantDepuisEmail(auth.email)
    : String(auth.email).toLowerCase();
  return {
    id: compte.id,
    authUserId: compte.auth_user_id,
    nom: String(compte.nom || "").trim() || "(sans nom)",
    fournisseurId: compte.fournisseur_id,
    ficheNom: fiche?.nom || "Fiche introuvable",
    ficheSousTraitant: fiche?.est_sous_traitant === true,
    mode,
    modeLibelle: LIBELLES_MODE_CONNEXION[mode],
    connexion,                                   // identifiant ou adresse, null si non disponible
    email: auth?.email ? String(auth.email).toLowerCase() : null,
    actif: compte.actif === true,
    lienEnAttente: mode === "lien_email" && !auth?.last_sign_in_at,
    derniereConnexion: auth?.last_sign_in_at || null,
    creeLe: compte.cree_le || null,
    desactiveLe: compte.desactive_le || null,
    desactivePar: compte.desactive_par || null,
  };
}

/** Tri : actifs d'abord, puis par fiche, puis par nom. */
export function trierAcces(lignes) {
  const cmp = (a, b) => String(a).localeCompare(String(b), "fr", { sensitivity: "base" });
  return [...lignes].sort((a, b) =>
    (a.actif === b.actif ? 0 : a.actif ? -1 : 1) || cmp(a.ficheNom, b.ficheNom) || cmp(a.nom, b.nom));
}

/**
 * Modification à écrire dans sous_traitant_comptes pour activer / désactiver.
 * `maintenant` (ISO) et `par` (adresse de l'admin) sont fournis par l'appelant.
 * Désactiver = actif false : le déclencheur de la base supprime aussitôt les
 * sessions du compte, et les fonctions du sous-traitant relisent l'état à
 * chaque appel.
 */
export function changementActif(actif, { par = null, maintenant = null } = {}) {
  return actif
    ? { actif: true, desactive_par: null, desactive_le: null }
    : { actif: false, desactive_par: par, desactive_le: maintenant };
}

/** Le mot de passe d'un compte peut-il être redéfini depuis Réglages ? */
export const motDePasseRedefinissable = (ligne) => ligne?.mode === "email_mdp" || ligne?.mode === "identifiant" || ligne?.mode === "lien_email";

/** Message affiché après une création réussie. */
export function messageCreation(demande, ficheNom) {
  const qui = `${demande.nom} (${ficheNom || "sous-traitant"})`;
  if (demande.mode === "identifiant") return `Accès créé pour ${qui}. Connexion avec l'identifiant « ${demande.identifiant} » et le mot de passe choisi.`;
  if (demande.mode === "lien_email") return `Accès créé pour ${qui}. Un e-mail est parti à ${demande.email} : la personne clique sur le lien pour choisir son mot de passe.`;
  return `Accès créé pour ${qui}. Connexion avec ${demande.email} et le mot de passe choisi.`;
}
