// src/Invest/opportunites/demandePublique.mjs — règles du formulaire « Je suis
// intéressé » de la page publique d'une opportunité (tâche 18). Module pur :
// aucune base, aucune horloge, aucun effet de bord.
//
// Utilisé par la route serveur (validation stricte, texte de consentement figé
// côté serveur) et par l'application collaborateurs (rapprochement des
// demandes). Le navigateur du visiteur n'impose rien : tout est revalidé ici.
import { normaliserEmail, normaliserTelephone } from "../crm/rapprochement.mjs";

export const LIMITES = Object.freeze({ nom: 100, prenom: 100, email: 200, telephone: 30, message: 2000, budgetMax: 1_000_000_000, userAgent: 160 });
/** Délai minimal entre l'affichage du formulaire et son envoi, puis durée de validité du jeton d'affichage. */
export const DELAI_MIN_MS = 4_000;
export const DELAI_MAX_MS = 2 * 60 * 60 * 1000;
/** Au plus N demandes par IP et par opportunité sur la fenêtre, et N au total par opportunité. */
export const LIMITE_PAR_IP = 3;
export const LIMITE_PAR_OPPORTUNITE = 30;
export const FENETRE_LIMITE_MS = 60 * 60 * 1000;

export const MESSAGE_MERCI = "Merci, nous revenons vers vous.";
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
 * Validation stricte du corps reçu. Renvoie { ok:true, demande } ou
 * { ok:false, champs:[noms des champs en cause] } — jamais de texte libre
 * (rien de ce que le visiteur a envoyé n'est renvoyé).
 */
export function validerDemande(corps) {
  const c = corps && typeof corps === "object" && !Array.isArray(corps) ? corps : {};
  const champs = [];
  const texte = (cle, max, opts) => {
    const brut = c[cle];
    if (brut === undefined || brut === null || brut === "") return "";
    if (typeof brut !== "string") { champs.push(cle); return ""; }
    const s = nettoyer(brut, opts);
    if (s.length > max) { champs.push(cle); return ""; }
    return s;
  };
  const nom = texte("nom", LIMITES.nom);
  if (!nom && !champs.includes("nom")) champs.push("nom");
  const prenom = texte("prenom", LIMITES.prenom);
  const email = texte("email", LIMITES.email);
  if (email && !/^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/.test(email)) champs.push("email");
  const telephone = texte("telephone", LIMITES.telephone);
  if (telephone) {
    const n = normaliserTelephone(telephone);
    if (!/^[0-9+\s().-]+$/.test(telephone) || !n || n.length < 7 || n.length > 15) champs.push("telephone");
  }
  if (!email && !telephone) { if (!champs.includes("email")) champs.push("email"); if (!champs.includes("telephone")) champs.push("telephone"); }
  const message = texte("message", LIMITES.message, { lignes: true });
  let budget = null;
  const b = c.budget;
  if (b !== undefined && b !== null && String(b).trim() !== "") {
    const n = typeof b === "number" ? b : Number(String(b).replace(/[\s  €]/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > LIMITES.budgetMax) champs.push("budget"); else budget = n;
  }
  if (c.consentement !== true) champs.push("consentement");
  if (champs.length) return { ok: false, champs: [...new Set(champs)] };
  return { ok: true, demande: { nom, prenom: prenom || null, email: email ? normaliserEmail(email) : null, telephone: telephone || null, message: message || null, budget_declare: budget } };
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
 * Canal « page » ; rien n'est deviné : un budget absent reste null.
 */
export function saisieDepuisDemande(d) {
  return {
    nom: d.nom || "", prenom: d.prenom || "", email: d.email || "", telephone: d.telephone || "",
    canal: "page", diffusion_id: null, budget: d.budget_declare == null ? null : Number(d.budget_declare),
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
