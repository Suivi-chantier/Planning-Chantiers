// supabase/functions/portail-inviter-client/invitation.mjs — logique PURE de l'invitation
// d'un client au portail (aucun réseau, aucune base, aucune horloge). Testée dans Node
// par scripts/verif-portail-invitation.mjs ; importée par index.ts. Imports : le
// modèle unique des e-mails clients (module pur partagé, déployé avec la fonction) et la durée du
// lien (../_partage/dureeLienPortail.mjs, déployée elle aussi).

import { construireEmailClient, ErreurModeleEmail } from "../_partage/emailClientModele.mjs";
// Tâche 5c : durée du lien (« 24 heures »), reflet du réglage Supabase de Matthieu du 15/12/2026.
import { DUREE_LIEN_INVITATION } from "../_partage/dureeLienPortail.mjs";

export { ErreurModeleEmail };

const COURRIEL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estUuid = (v) => UUID.test(String(v || ""));

/** Adresse du client utilisable pour une invitation, ou le motif du refus. */
export function adresseInvitable(brut) {
  const email = String(brut || "").trim().toLowerCase();
  if (!email) return { ok: false, motif: "Le client n'a pas d'adresse e-mail. Renseignez-la sur sa fiche." };
  if (!COURRIEL.test(email)) return { ok: false, motif: "L'adresse e-mail du client n'est pas valide." };
  if (email.endsWith("@profero.local")) return { ok: false, motif: "Cette adresse interne ne peut pas recevoir d'invitation." };
  return { ok: true, email };
}

/**
 * Que faire de ce compte de connexion ? Aucune adresse déjà utilisée n'est jamais « reprise ».
 *  - compte inexistant                                  -> creer
 *  - compte déjà lié à CE client                        -> renvoyer
 *  - compte lié à un AUTRE client                       -> refuser
 *  - compte existant, jamais connecté, sans lien        -> adopter (reste d'un essai interrompu)
 *  - tout autre compte existant (collaborateur, etc.)   -> refuser
 */
export function decisionCompte({ compte, lienExistant, clientId }) {
  if (!compte) return { action: "creer" };
  if (lienExistant) {
    return lienExistant.client_id === clientId
      ? { action: "renvoyer" }
      : { action: "refuser", motif: "Cette adresse est déjà utilisée par un autre client." };
  }
  if (!compte.last_sign_in_at) return { action: "adopter" };
  return { action: "refuser", motif: "Cette adresse correspond déjà à un compte existant. Utilisez une autre adresse." };
}

/** Lien envoyé au client : le portail valide lui-même le jeton (pas de redirection Supabase). */
export function lienPortail(site, tokenHash, type) {
  const base = String(site || "").replace(/\/+$/, "");
  const t = type === "recovery" ? "recovery" : "invite";
  return `${base}/espace-client?token_hash=${encodeURIComponent(tokenHash)}&type=${t}`;
}

/** Adresse générique de Profero Invest (décision de Matthieu, 15/12/2026 : « c'est la même adresse »). */
export const CONTACT_INVEST = "contact@groupe-profero.com";

const propreTexte = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Prénom mis en forme comme dans l'espace client (« FRANÇOIS » → « François ») : COPIE de
// nomAffiche (src/Portail/portailVue.mjs, tâche 4a) — une fonction Edge ne peut rien importer
// de src/ ; scripts/verif-portail-invitation.mjs vérifie que les deux donnent le même résultat.
const LIAISONS = new Set(["et", "de", "du", "des", "la", "le", "les", "d", "l"]);
const capitale = (m) => m.charAt(0).toLocaleUpperCase("fr-FR") + m.slice(1).toLocaleLowerCase("fr-FR");
export function nomAfficheEmail(brut) {
  const propre = String(brut ?? "").trim().replace(/\s+/g, " ");
  if (!propre) return "";
  const toutBas = propre === propre.toLocaleLowerCase("fr-FR");
  const toutHaut = propre === propre.toLocaleUpperCase("fr-FR");
  const uniforme = toutBas || toutHaut;
  let rang = 0;
  const morceau = (m) => {
    const premier = rang++ === 0;
    const bas = m.toLocaleLowerCase("fr-FR");
    const haut = m.toLocaleUpperCase("fr-FR");
    if (m.length === 1) return premier && haut.length === 1 ? haut : m;
    if (m === haut) return !premier && LIAISONS.has(bas) ? bas : capitale(m);
    if (m === bas && uniforme) return !premier && LIAISONS.has(bas) ? bas : capitale(m);
    return m;
  };
  const res = propre.split(" ").map((mot) => (/\d/.test(mot) ? (rang++, mot) : mot.replace(/\p{L}+/gu, morceau))).join(" ");
  return res.trim() || propre;
}

/**
 * Conseiller présenté au client : MÊME choix que la vue portail_conseiller (carte « Votre
 * conseiller » de l'espace client), pour que l'e-mail et l'espace nomment la même personne :
 * dossier non clos (ni « clos » ni « abandonne ») d'abord, puis date d'ouverture la plus récente
 * (sans date en dernier), puis création la plus récente. Renvoie conseiller_id, ou null.
 * @param dossiers lignes invest_dossiers (conseiller_id, statut, date_ouverture, created_at)
 */
export function choisirConseillerDossier(dossiers) {
  const ds = (Array.isArray(dossiers) ? dossiers : []).filter((d) => d && typeof d === "object");
  const ferme = (d) => (d.statut === "clos" || d.statut === "abandonne" ? 1 : 0);
  const desc = (a, b) => (a === b ? 0 : !a ? 1 : !b ? -1 : String(b).localeCompare(String(a)));
  const choix = [...ds].sort((a, b) => ferme(a) - ferme(b) || desc(a.date_ouverture, b.date_ouverture) || desc(a.created_at, b.created_at))[0];
  return choix?.conseiller_id || null;
}

/**
 * Coordonnées du conseiller pour l'e-mail : les MÊMES champs que la carte « Votre conseiller »
 * de l'espace client (nom, téléphone pro, WhatsApp, page de réservation Google Agenda) ; jamais
 * son e-mail, son rôle ni ses droits. Collaborateur désactivé ou introuvable : null (comme la vue).
 * @param utilisateur ligne utilisateurs (nom, actif)
 * @param carte       ligne invest_conseiller_cartes (telephone_pro, whatsapp, lien_rdv) ou null
 */
export function conseillerInvitation({ utilisateur, carte } = {}) {
  if (!utilisateur || utilisateur.actif !== true) return null;
  const nom = propreTexte(utilisateur.nom);
  if (!nom) return null;
  const k = carte && typeof carte === "object" ? carte : {};
  return { nom, telephone: k.telephone_pro || "", whatsapp: k.whatsapp || "", lienRdv: k.lien_rdv || "" };
}

/** Ce que le client trouvera dans son espace (3 points, ce que l'espace montre réellement). */
export const CONTENU_ESPACE = Object.freeze([
  "l'avancement de votre projet, étape par étape, et ce qui vous attend ensuite ;",
  "les biens que nous sélectionnons pour vous et nos propositions ;",
  "vos documents, et une messagerie directe avec votre conseiller (réponse sous 72 h ouvrées).",
]);

/**
 * Courriel d'invitation (ou de nouveau lien) en français, au MODÈLE UNIQUE des e-mails
 * clients (../_partage/emailClientModele.mjs) — tâche 5a du projet lancement-portail-client.
 * Qui invite (le conseiller, nommé), ce que le client trouvera (3 points), un gros bouton,
 * la validité du lien, que faire s'il a expiré (le conseiller ou contact@groupe-profero.com),
 * l'astuce « écran d'accueil », la signature et la carte du conseiller, le pied commun.
 * Rien d'interne (ni honoraires, ni notes, ni urgence) : seules les données en paramètre.
 * `lien` n'apparaît que dans le corps du message. Un lien refusé par le modèle (autre
 * domaine que l'application, pas https) lève ErreurModeleEmail : aucun courriel ne part.
 * @param p.prenom, p.nom    client
 * @param p.lien             lien personnel vers /espace-client
 * @param p.renvoi           true : nouveau lien (compte existant)
 * @param p.conseiller       conseillerInvitation(...) ou null (formulation neutre)
 * @param p.dureeValidite    ex. « 24 heures » si elle est connue ; sinon « durée limitée »
 */
export function construireCourriel({ prenom, nom, lien, renvoi, conseiller = null, dureeValidite = "" }) {
  const appel = nomAfficheEmail(propreTexte(prenom, 100)) || nomAfficheEmail(propreTexte(nom, 100));
  const bonjour = appel ? `Bonjour ${appel},` : "Bonjour,";
  const nomConseiller = conseiller && typeof conseiller === "object" ? propreTexte(conseiller.nom) : "";
  const qui = nomConseiller ? `${nomConseiller}, votre conseiller Profero Invest,` : "Votre conseiller Profero Invest";
  const aQui = nomConseiller || "votre conseiller";
  const duree = propreTexte(dureeValidite, 40);
  const sujet = renvoi
    ? "Votre nouveau lien d'accès à votre espace client Profero Invest"
    : nomConseiller ? `${nomConseiller} vous ouvre votre espace client Profero Invest` : "Votre espace client Profero Invest";
  const intro = renvoi
    ? `${qui} vous envoie un nouveau lien pour accéder à votre espace client personnel.`
    : `${qui} vous ouvre votre espace client personnel. Vous y retrouverez à tout moment :`;
  const validite = duree
    ? `Ce lien est personnel, ne sert qu'une fois et reste valable ${duree}.`
    : "Ce lien est personnel et ne sert qu'une fois ; pour votre sécurité, il n'est valable que pour une durée limitée.";
  const paragraphes = [intro];
  if (!renvoi) paragraphes.push({ liste: CONTENU_ESPACE });
  paragraphes.push(renvoi ? "Cliquez sur le bouton ci-dessous pour choisir votre mot de passe." : "Pour y entrer, il vous suffit de créer votre mot de passe :");
  const e = construireEmailClient({
    sujet,
    surtitre: "Votre espace client",
    titre: renvoi ? "Votre nouveau lien d'accès" : "Bienvenue dans votre espace client",
    apercu: renvoi ? "Un nouveau lien pour accéder à votre espace client." : "Créez votre mot de passe pour suivre votre projet avec votre conseiller.",
    salutation: bonjour,
    paragraphes,
    bouton: { libelle: renvoi ? "Choisir mon mot de passe" : "Créer mon mot de passe", lien, lienEnClair: true },
    signature: ["À très bientôt dans votre espace,", nomConseiller || "L'équipe Profero Invest"],
    conseiller: nomConseiller ? conseiller : null,
    raisonEnvoi: "Vous recevez cet e-mail parce que vous êtes accompagné par Profero Invest et que votre conseiller vous a ouvert un espace client.",
    apresBouton: [
      { note: `${validite} S'il ne fonctionne plus, demandez-en simplement un nouveau à ${aQui} ou écrivez-nous à ${CONTACT_INVEST}.` },
      { note: "Astuce : une fois connecté, votre espace vous montre comment l'ajouter à l'écran d'accueil de votre téléphone, pour l'ouvrir d'un geste, comme une application." },
    ],
    mentions: ["Si vous n'attendiez pas ce message, ignorez-le simplement."],
  });
  return { sujet: e.sujet, texte: e.texte, html: e.html };
}

/** Lien du bouton dans l'aperçu du bureau : la page de connexion, sans aucun jeton. */
export const LIEN_APERCU = "https://planning-chantiers.vercel.app/espace-client";

export const TEXTES_APERCU = Object.freeze({
  lien: "Aperçu : dans le vrai e-mail, le bouton contient un lien personnel, créé seulement au moment de l'envoi. Ici, il mène à la page de connexion de l'espace client.",
  carteReservee: "Téléphone, WhatsApp et rendez-vous du conseiller : lisibles par un administrateur seulement. Le vrai e-mail les contiendra s'ils sont renseignés sur sa carte.",
  carteIllisible: "Carte du conseiller illisible pour le moment : l'aperçu ne montre pas son téléphone ni son lien de rendez-vous, le vrai e-mail les contiendra s'ils sont renseignés.",
  sansConseiller: "Aucun conseiller actif sur le dossier de ce client : l'e-mail dira « votre conseiller » sans le nommer, et sans carte.",
  conseillerIllisible: "Conseiller illisible pour le moment : l'aperçu ne le nomme pas, le vrai e-mail le nommera s'il est renseigné sur le dossier.",
  erreur: "Aperçu impossible : l'e-mail n'a pas pu être construit.",
});

/**
 * Aperçu de l'e-mail d'invitation au bureau (lecture seule : rien n'est créé ni envoyé).
 * Même constructeur et même choix du conseiller que la fonction portail-inviter-client ;
 * seul le lien diffère (LIEN_APERCU, sans jeton). Ce que l'aperçu ne peut pas savoir est dit.
 * @param p.client       { prenom, nom }
 * @param p.renvoi       true si un accès est déjà ouvert (e-mail « nouveau lien »)
 * @param p.dossiers     dossiers du client, ou null si la lecture a échoué
 * @param p.utilisateur  collaborateur choisi ({ nom, actif }) ou null ; utilisateurLu=false si lecture en erreur
 * @param p.carte        carte du conseiller ou null ; carteLue : "ok" | "reservee" | "erreur"
 * @returns {{ courriel: {sujet,texte,html}|null, notes: string[], erreur: string }}
 */
export function apercuCourrielInvitation({ client = {}, renvoi = false, dossiers = [], utilisateur = null, utilisateurLu = true, carte = null, carteLue = "ok" } = {}) {
  const notes = [TEXTES_APERCU.lien];
  let conseiller = null;
  if (dossiers == null || utilisateurLu === false) notes.push(TEXTES_APERCU.conseillerIllisible);
  else if (!choisirConseillerDossier(dossiers) || !(conseiller = conseillerInvitation({ utilisateur, carte: carteLue === "ok" ? carte : null }))) notes.push(TEXTES_APERCU.sansConseiller);
  else if (carteLue === "reservee") notes.push(TEXTES_APERCU.carteReservee);
  else if (carteLue !== "ok") notes.push(TEXTES_APERCU.carteIllisible);
  try {
    const courriel = construireCourriel({ prenom: client?.prenom, nom: client?.nom, lien: LIEN_APERCU, renvoi: renvoi === true, conseiller, dureeValidite: DUREE_LIEN_INVITATION });
    return { courriel, notes, erreur: "" };
  } catch (e) {
    return { courriel: null, notes, erreur: `${TEXTES_APERCU.erreur}${e?.message ? ` (${e.message})` : ""}` };
  }
}
