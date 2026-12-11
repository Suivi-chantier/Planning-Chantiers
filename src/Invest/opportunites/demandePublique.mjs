// src/Invest/opportunites/demandePublique.mjs — règles du formulaire « Je suis
// intéressé » de la page publique d'une opportunité (tâche 18). Module pur :
// aucune base, aucune horloge, aucun effet de bord.
//
// Utilisé par la route serveur (validation stricte, texte de consentement figé
// côté serveur) et par l'application collaborateurs (rapprochement des
// demandes). Le navigateur du visiteur n'impose rien : tout est revalidé ici.
import { normaliserEmail, normaliserTelephone } from "../crm/rapprochement.mjs";
// Tâche 7 réseaux : provenance de la demande (lien par réseau, liste fermée).
import { canalValide } from "./canalLien.mjs";
export { CANAL_PAGE, CANAUX_DEMANDE, LIBELLES_CANAUX_DEMANDE, canalValide, canalDepuisRecherche, libelleCanalDemande, provenanceDemande } from "./canalLien.mjs";

export const LIMITES = Object.freeze({ nom: 100, prenom: 100, email: 200, telephone: 30, message: 2000, budgetMax: 1_000_000_000, userAgent: 160 });
/** Délai minimal entre l'affichage du formulaire et son envoi, puis durée de validité du jeton d'affichage. */
export const DELAI_MIN_MS = 4_000;
export const DELAI_MAX_MS = 2 * 60 * 60 * 1000;
/** Au plus N demandes par IP et par opportunité sur la fenêtre, et N au total par opportunité. */
export const LIMITE_PAR_IP = 3;
export const LIMITE_PAR_OPPORTUNITE = 30;
export const FENETRE_LIMITE_MS = 60 * 60 * 1000;

export const MESSAGE_MERCI = "Merci, nous revenons vers vous.";
/** Tâche 3k réseaux : ajoutée à la réponse seulement quand l'e-mail de confirmation est réellement parti. */
export const PHRASE_CONFIRMATION_ENVOYEE = "Un e-mail de confirmation vous a été envoyé.";
export const MESSAGE_MERCI_CONFIRMATION = `${MESSAGE_MERCI} ${PHRASE_CONFIRMATION_ENVOYEE}`;
export const SOURCE_PROSPECT = "Page opportunité";
export const STATUTS_DEMANDE = Object.freeze(["nouvelle", "rapprochee", "ignoree"]);
export const LIBELLES_STATUTS_DEMANDE = Object.freeze({ nouvelle: "Nouvelle", rapprochee: "Rapprochée", ignoree: "Ignorée" });

/** Objets préremplis des deux boutons de la page. */
export const OBJETS_DEMANDE = Object.freeze({
  dossier: "Je souhaite recevoir le dossier complet de cette opportunité.",
  rendez_vous: "Je souhaite prendre rendez-vous au sujet de cette opportunité.",
  interesse: "",
});

/**
 * Texte de consentement, FIGÉ : la route serveur le fabrique elle-même (le
 * navigateur n'envoie qu'une case cochée) et le conserve tel quel avec la
 * demande. `emailContact` = e-mail des coordonnées commerciales des réglages.
 */
export function texteConsentement(emailContact) {
  const email = String(emailContact || "").trim();
  if (!email) return null;
  return `J'accepte que Profero Invest utilise les informations saisies dans ce formulaire pour me recontacter au sujet de cette opportunité. `
    + `Elles sont conservées 3 ans après notre dernier contact, puis supprimées. `
    + `Je peux demander l'accès à mes données ou leur suppression à tout moment en écrivant à ${email}.`;
}

// Retire les caractères de contrôle (sauf saut de ligne dans le message) et les espaces autour.
const nettoyer = (v, { lignes = false } = {}) => {
  if (typeof v !== "string") return "";
  const s = lignes ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "") : v.replace(/[\u0000-\u001F\u007F]/g, " ");
  return s.trim();
};

/**
 * Téléphone acceptable (tâche 3j réseaux) — espaces, points, tirets et
 * parenthèses tolérés :
 *  - numéro français : 10 chiffres commençant par 0 (06 12 34 56 78), ou
 *    +33 / 0033 suivi des 9 chiffres (« (0) » toléré) ;
 *  - numéro étranger : commence par « + » (indicatif autre que 33) et compte
 *    8 à 15 chiffres.
 * Tout le reste (trop court, lettres, sans indicatif ni 0 initial) est refusé.
 */
export function telephoneValide(valeur) {
  if (typeof valeur !== "string") return false;
  const t = valeur.trim();
  if (!t || t.length > LIMITES.telephone) return false;
  if (!/^\+?[0-9\s().-]+$/.test(t)) return false; // « + » seulement en tête
  const chiffres = t.replace(/\D/g, "");
  const francais = /^(\+33|0033)/.test(t.replace(/[\s().-]/g, ""));
  if (francais) return /^0[1-9]\d{8}$/.test(normaliserTelephone(t) || "");
  if (t.startsWith("+")) return chiffres.length >= 8 && chiffres.length <= 15;
  return /^0[1-9]\d{8}$/.test(chiffres);
}

/** E-mail au format nom@domaine.ext (pas d'espace, de virgule ni de point-virgule). */
export function emailValide(valeur) {
  return typeof valeur === "string" && valeur.length <= LIMITES.email && /^[^\s@,;<>()]+@[^\s@,;<>().]+(\.[^\s@,;<>().]+)*\.[^\s@,;<>().]{2,}$/.test(valeur.trim());
}

/** Libellés des champs dans les messages (« Merci de compléter : le nom, l'e-mail. »). */
export const LIBELLES_CHAMPS = Object.freeze({ nom: "le nom", prenom: "le prénom", email: "l'e-mail", telephone: "le téléphone", budget: "le budget", message: "le message", consentement: "la case de consentement" });

/**
 * Message affiché sous chaque champ. Fabriqué ICI, jamais à partir de la
 * saisie : la réponse du serveur ne renvoie rien de ce que le visiteur a tapé.
 */
export const MESSAGES_CHAMPS = Object.freeze({
  nom: { manquant: "Indiquez votre nom.", long: `Nom trop long (${LIMITES.nom} caractères au plus).`, type: "Nom non reconnu." },
  prenom: { manquant: "Indiquez votre prénom.", long: `Prénom trop long (${LIMITES.prenom} caractères au plus).`, type: "Prénom non reconnu." },
  email: { manquant: "Indiquez votre e-mail.", format: "E-mail mal écrit : il doit ressembler à nom@domaine.fr.", long: `E-mail trop long (${LIMITES.email} caractères au plus).`, type: "E-mail non reconnu." },
  telephone: { manquant: "Indiquez votre téléphone.", format: "Numéro incomplet : 10 chiffres pour un numéro français (06 12 34 56 78 ou +33 6 12 34 56 78), ou l'indicatif « + » pour un numéro étranger.", long: `Numéro trop long (${LIMITES.telephone} caractères au plus).`, type: "Numéro non reconnu." },
  message: { long: `Message trop long (${LIMITES.message} caractères au plus).`, type: "Message non reconnu." },
  budget: { format: "Budget à écrire en chiffres, en euros (250 000 par exemple)." },
  consentement: { manquant: "Cochez cette case pour que nous puissions vous recontacter." },
});

/** Phrase générale (bouton Envoyer / réponse du serveur) : ce qui manque ou est à corriger. */
export function resumeErreurs(champs = []) {
  const liste = (champs || []).filter((k) => LIBELLES_CHAMPS[k]);
  if (!liste.length) return "";
  if (liste.length === 1 && liste[0] === "consentement") return "Merci de cocher la case de consentement pour envoyer votre demande.";
  return `Pour envoyer votre demande, merci de compléter ou corriger : ${liste.map((k) => LIBELLES_CHAMPS[k]).join(", ")}.`;
}

/**
 * Validation stricte du corps reçu — la MÊME fonction sert à la page (avant
 * l'envoi) et à la route serveur (refus 400, rien d'écrit).
 * Obligatoires (tâche 3j réseaux, demande de Matthieu) : nom, prénom, e-mail
 * au bon format ET téléphone valide, case de consentement. Facultatifs :
 * budget, message. Provenance `canal` (tâche 7 réseaux) : facultative,
 * revalidée contre la liste fermée de canalLien.mjs — absente, inconnue ou mal
 * formée → « page », JAMAIS un refus.
 * Renvoie { ok:true, demande } ou { ok:false, champs:[noms des champs en
 * cause], messages:{ champ: texte } } — textes fabriqués ici, jamais d'écho de
 * la saisie.
 */
export function validerDemande(corps) {
  const c = corps && typeof corps === "object" && !Array.isArray(corps) ? corps : {};
  const champs = [];
  const messages = {};
  const refuser = (cle, motif) => { if (!champs.includes(cle)) { champs.push(cle); messages[cle] = MESSAGES_CHAMPS[cle]?.[motif] || MESSAGES_CHAMPS[cle]?.format || MESSAGES_CHAMPS[cle]?.manquant || ""; } };
  const texte = (cle, max, opts) => {
    const brut = c[cle];
    if (brut === undefined || brut === null || brut === "") return "";
    if (typeof brut !== "string") { refuser(cle, "type"); return ""; }
    const s = nettoyer(brut, opts);
    if (s.length > max) { refuser(cle, "long"); return ""; }
    return s;
  };
  const nom = texte("nom", LIMITES.nom);
  if (!nom) refuser("nom", "manquant");
  const prenom = texte("prenom", LIMITES.prenom);
  if (!prenom) refuser("prenom", "manquant");
  const email = texte("email", LIMITES.email);
  if (!email) refuser("email", "manquant");
  else if (!emailValide(email)) refuser("email", "format");
  const telephone = texte("telephone", LIMITES.telephone);
  if (!telephone) refuser("telephone", "manquant");
  else if (!telephoneValide(telephone)) refuser("telephone", "format");
  const message = texte("message", LIMITES.message, { lignes: true });
  let budget = null;
  const b = c.budget;
  if (b !== undefined && b !== null && String(b).trim() !== "") {
    const n = typeof b === "number" ? b : Number(String(b).replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > LIMITES.budgetMax) refuser("budget", "format"); else budget = n;
  }
  if (c.consentement !== true) refuser("consentement", "manquant");
  if (champs.length) return { ok: false, champs, messages };
  return { ok: true, demande: { nom, prenom, email: normaliserEmail(email), telephone, message: message || null, budget_declare: budget, canal: canalValide(c.canal) } };
}

/** Champ piège : un humain ne le voit pas et ne le remplit pas. */
export const piegeRempli = (corps) => !!(corps && typeof corps === "object" && typeof corps.site_web === "string" && corps.site_web.trim() !== "");

/** User-agent raccourci, sans caractères de contrôle. */
export const userAgentCourt = (ua) => nettoyer(typeof ua === "string" ? ua : "").slice(0, LIMITES.userAgent) || null;

/**
 * Une demande identique (même e-mail ou même téléphone) est-elle déjà en
 * attente ? `enAttente` = lignes { email, telephone } de statut « nouvelle ».
 */
export function estDoublonEnAttente(demande, enAttente = []) {
  const e = normaliserEmail(demande?.email), t = normaliserTelephone(demande?.telephone);
  return (enAttente || []).some((l) => (e && normaliserEmail(l?.email) === e) || (t && normaliserTelephone(l?.telephone) === t));
}

/** Limite d'envois : renvoie le motif du refus ou null. */
export function motifLimite({ parIp, total }) {
  if (parIp >= LIMITE_PAR_IP) return "ip";
  if (total >= LIMITE_PAR_OPPORTUNITE) return "opportunite";
  return null;
}

// ─── Application collaborateurs : traitement d'une demande ──────────────────
/**
 * Saisie (format du rapprochement de la tâche 14) à partir d'une demande reçue.
 * Canal : celui de la demande (tâche 9 réseaux : provenance du lien, mêmes
 * identifiants ; absent, inconnu ou « page » → « page »). Rien n'est deviné :
 * un budget absent reste null.
 */
export function saisieDepuisDemande(d) {
  return {
    nom: d.nom || "", prenom: d.prenom || "", email: d.email || "", telephone: d.telephone || "",
    canal: canalValide(d.canal), diffusion_id: null, budget: d.budget_declare == null ? null : Number(d.budget_declare),
    financement: null, commentaire: d.message || "",
  };
}

/** Nombre de demandes « nouvelle » par opportunité ; null si la lecture a échoué (affiché « — »). */
export function compterDemandesNouvelles(lignes, idsOpportunites = []) {
  if (!Array.isArray(lignes)) return null;
  const m = new Map(idsOpportunites.map((id) => [id, 0]));
  for (const l of lignes) if (l.statut === "nouvelle") m.set(l.opportunite_id, (m.get(l.opportunite_id) || 0) + 1);
  return m;
}

/** Champs de mise à jour d'une demande traitée. */
export function miseAJourTraitement({ statut, interetId = null, utilisateurId = null, maintenant }) {
  if (!["rapprochee", "ignoree"].includes(statut)) return { ok: false, raison: "Statut de traitement inconnu." };
  if (statut === "rapprochee" && !interetId) return { ok: false, raison: "Un rapprochement exige l'intérêt créé." };
  return { ok: true, champs: { statut, interet_id: statut === "rapprochee" ? interetId : null, traitee_par: utilisateurId || null, traitee_le: maintenant } };
}
