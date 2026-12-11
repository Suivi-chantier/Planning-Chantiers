// src/Invest/opportunites/emailsDemande.mjs — e-mails du formulaire « Je suis
// intéressé » de la page publique d'une opportunité (tâche 3k réseaux,
// décision de Matthieu du 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge (les dates arrivent en
// paramètre), aucun réseau, aucun effet de bord. Façade : `emailsDemande.js`.
// L'envoi lui-même (Resend, côté serveur uniquement) est dans
// api/_lib/opportuniteEmails.js et api/_lib/envoiResend.js.
//
// DEUX E-MAILS, après l'enregistrement de la demande (jamais avant) :
//  1. CONFIRMATION au prospect — contenu FIXE écrit par l'application :
//     remerciement, titre et références, ville (une seule fois), « votre
//     conseiller vous recontacte », carte du conseiller FIGÉE dans la version
//     publiée (`donnees_publiques.coordonnees`), lien vers la page publique,
//     mention prévisionnelle, phrase RGPD. JAMAIS l'adresse du bien, jamais
//     le message ni le budget saisis : de la saisie, seuls le prénom et le nom
//     (échappés) sont repris. Réponse (Reply-To) = e-mail du conseiller.
//  2. DEMANDE INTERNE — au conseiller (adresse figée, acceptée seulement en
//     @groupe-profero.com), copie TOUJOURS à contact@groupe-profero.com ;
//     tous les champs du formulaire, échappés. Réponse = e-mail du prospect.
//     Tâche 7 réseaux : + « Provenance : LinkedIn » (canal du lien, liste
//     fermée de canalLien.mjs, « Page » par défaut). La provenance n'apparaît
//     JAMAIS dans la confirmation au prospect.
//
// Tout texte venu du visiteur passe par `esc` avant d'entrer dans du HTML.
//
// Tâche 14b du portail client : la CONFIRMATION au prospect passe par le modèle
// unique des e-mails clients (supabase/functions/_partage/emailClientModele.mjs),
// même contenu. Un lien de page refusé par le modèle (autre domaine que
// l'application) lève ErreurModeleEmail : la confirmation n'est pas envoyée et la
// raison `RAISONS_ENVOI.modele` est notée sur la demande. La demande interne garde
// sa présentation (e-mail interne, hors modèle client).

import { MENTION_PREVISIONNELLE } from "../ficheClientInvestisseur.mjs";
import { telephoneLisible, lienWhatsappPublic, lienRdvValide, coordonneesPropres, ROLE_PUBLIC as ROLE_CONSEILLER_PUBLIC } from "./supports/carteConseiller.mjs";
import { lieuPublic } from "./supports/lieuPublic.mjs";
import { libelleCanalDemande } from "./canalLien.mjs";
import { construireEmailClient } from "../../../supabase/functions/_partage/emailClientModele.mjs";

/** Domaine autorisé (expéditeur, destinataire conseiller). Vérifié dans Resend le 10/12/2026. */
export const DOMAINE_PROFERO = "groupe-profero.com";
/** Copie de toute demande reçue. SEULE définition de cette adresse pour ce flux. */
export const ADRESSE_COPIE_DEMANDES = "contact@groupe-profero.com";
/** Au plus une confirmation par adresse e-mail et par opportunité sur cette fenêtre. */
export const FENETRE_CONFIRMATION_MS = 24 * 60 * 60 * 1000;

/** Raisons d'échec ou de non-envoi : textes fixes, jamais le message brut d'un service. */
export const RAISONS_ENVOI = Object.freeze({
  expediteur: "expéditeur non configuré (adresse d'envoi @groupe-profero.com absente)",
  cle: "service d'envoi non configuré (clé Resend absente)",
  limite24h: "une confirmation a déjà été envoyée à cette adresse pour cette opportunité dans les 24 h",
  limiteIllisible: "limite de 24 h impossible à vérifier : envoi non tenté",
  modele: "e-mail de confirmation non construit (lien ou contenu refusé par le modèle des e-mails clients) : envoi non tenté",
  injoignable: "service d'envoi injoignable",
  refus: (code) => `refusé par le service d'envoi (code ${code})`,
  adresseProspect: "adresse e-mail du prospect inutilisable",
  conseillerHorsDomaine: `adresse du conseiller absente ou hors @${DOMAINE_PROFERO} : envoyée seulement à ${ADRESSE_COPIE_DEMANDES}`,
});

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const propre = (v, max = 300) => (typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const RE_EMAIL = /^[^\s@<>"',;()]+@[^\s@<>"',;()]+\.[^\s@<>"',;()]{2,}$/;

/** Adresse e-mail simple, en minuscules, ou "". */
export function adresseValide(v) {
  const e = propre(v, 200).toLowerCase();
  return RE_EMAIL.test(e) ? e : "";
}

/** Adresse se terminant par @groupe-profero.com (exactement ce domaine), sinon "". */
export function adresseProfero(v) {
  const e = adresseValide(v);
  return e && e.endsWith(`@${DOMAINE_PROFERO}`) && e.indexOf("@") === e.length - DOMAINE_PROFERO.length - 1 ? e : "";
}

/** Adresse contenue dans un expéditeur « Nom <adresse> » ou « adresse ». */
export function adresseDeExpediteur(from) {
  const s = propre(from, 300);
  const m = /<([^<>]+)>\s*$/.exec(s);
  return adresseValide(m ? m[1] : s);
}

/** L'expéditeur RESEND_FROM permet-il d'écrire à un prospect ? (adresse @groupe-profero.com) */
export const expediteurValable = (from) => !!adresseProfero(adresseDeExpediteur(from));

/** Date et heure de Paris : « 10/12/2026 à 11:29 ». `iso` arrive en paramètre. */
export function dateHeureParis(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const o = { timeZone: "Europe/Paris" };
  const jour = d.toLocaleDateString("fr-FR", { ...o, day: "2-digit", month: "2-digit", year: "numeric" });
  const heure = d.toLocaleTimeString("fr-FR", { ...o, hour: "2-digit", minute: "2-digit" });
  return `${jour} à ${heure}`;
}

/** Phrase RGPD de la confirmation, cohérente avec le texte de consentement du formulaire. */
export function phraseRgpd(emailContact) {
  const e = adresseValide(emailContact) || ADRESSE_COPIE_DEMANDES;
  return `Vos informations sont utilisées uniquement pour vous recontacter au sujet de cette opportunité. `
    + `Elles sont conservées 3 ans après notre dernier contact, puis supprimées. `
    + `Vous pouvez demander l'accès à vos données ou leur suppression à tout moment en écrivant à ${e}.`;
}

/** Destinataires de la demande interne : conseiller (si @groupe-profero.com) + copie contact@. */
export function destinatairesInternes(emailConseiller) {
  const conseiller = adresseProfero(emailConseiller);
  if (!conseiller || conseiller === ADRESSE_COPIE_DEMANDES) return { to: [ADRESSE_COPIE_DEMANDES], cc: [], conseillerAdresse: conseiller === ADRESSE_COPIE_DEMANDES };
  return { to: [conseiller], cc: [ADRESSE_COPIE_DEMANDES], conseillerAdresse: true };
}

/** Références lisibles : « réf. OPP-2026-0003 · bien PFI-0161 ». */
function references(referenceOpp, referenceBien) {
  return [propre(referenceOpp, 40) ? `réf. ${propre(referenceOpp, 40)}` : "", propre(referenceBien, 40) ? `bien ${propre(referenceBien, 40)}` : ""].filter(Boolean).join(" · ");
}

const STYLE = "font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111827";
const cadre = (contenu) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"></head><body style="margin:0;padding:24px;background:#f9fafb"><div style="${STYLE};max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:24px">${contenu}</div></body></html>`;
const lien = (url, texte) => `<a href="${esc(url)}" style="color:#1e3a8a">${esc(texte)}</a>`;

/** Carte du conseiller figée (ou coordonnées générales) : nom, téléphone lisible, e-mail, WhatsApp, rendez-vous. */
export function carteHtml(coordonnees) {
  const c = coordonneesPropres(coordonnees);
  const lignes = [];
  if (c.nom) lignes.push(`<div style="font-weight:bold">${esc(c.nom)}</div>`);
  if (c.source === "conseiller") lignes.push(`<div style="color:#6b7280">Votre conseiller Profero Invest</div>`);
  const tel = telephoneLisible(c.telephone);
  if (tel) lignes.push(`<div>Téléphone : ${esc(tel)}</div>`);
  const email = adresseValide(c.email);
  if (email) lignes.push(`<div>E-mail : ${lien(`mailto:${email}`, email)}</div>`);
  const wa = lienWhatsappPublic(c.whatsapp);
  if (wa) lignes.push(`<div>WhatsApp : ${lien(wa, "écrire sur WhatsApp")}</div>`);
  const rdv = lienRdvValide(c.lien_rdv);
  if (rdv) lignes.push(`<div>${lien(rdv, "Prendre rendez-vous")}</div>`);
  return lignes.length ? `<div style="border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;margin:14px 0">${lignes.join("")}</div>` : "";
}

/**
 * E-mail de confirmation au prospect.
 * @param {object} p
 * @param {object} p.reponse       réponse publique (liste blanche `reponsePublique`) de la version publiée
 * @param {string} p.referenceOpp  « OPP-2026-0003 » (lue côté serveur)
 * @param {{prenom?:string, nom?:string}} p.prospect  SEULS champs de la saisie repris (échappés)
 * @param {string} p.lienPage      lien de la page publique
 * @returns {{ subject:string, html:string, text:string, replyTo:string }}
 */
export function construireConfirmation({ reponse, referenceOpp, prospect = {}, lienPage = "" }) {
  const r = reponse && typeof reponse === "object" ? reponse : {};
  const titre = propre(r.titre, 200) || "Opportunité d'investissement";
  const ref = propre(referenceOpp, 40);
  const refs = references(ref, r.reference_bien);
  const lieu = lieuPublic(r.ville, r.secteur);
  const coord = coordonneesPropres(r.coordonnees);
  const nomComplet = [propre(prospect.prenom, 100), propre(prospect.nom, 100)].filter(Boolean).join(" ").slice(0, 100).trim();
  // Objet : 150 caractères au plus (modèle) ; un titre très long est raccourci, la référence reste.
  const finObjet = ref ? ` (réf. ${ref})` : "";
  const place = 150 - "Votre demande — ".length - finObjet.length;
  const titreObjet = titre.length > place ? `${titre.slice(0, Math.max(10, place - 1)).trim()}…` : titre;
  const subject = `Votre demande — ${titreObjet}${finObjet}`.replace(/[\r\n]+/g, " ");
  const recontact = coord.source === "conseiller" && coord.nom ? `${coord.nom}, votre conseiller, vous recontacte rapidement.` : "Votre conseiller vous recontacte rapidement.";
  const tel = telephoneLisible(coord.telephone);
  const e = construireEmailClient({
    sujet: subject,
    surtitre: "Votre demande",
    titre: "Merci pour votre intérêt",
    apercu: recontact,
    salutation: `Bonjour${nomComplet ? ` ${nomComplet}` : ""},`,
    paragraphes: [
      "Nous avons bien reçu votre demande concernant l'opportunité :",
      { liste: [titre, refs, lieu].filter(Boolean) },
      recontact,
    ],
    bouton: lienPage ? { libelle: "Revoir la présentation de l'opportunité", lien: lienPage } : undefined,
    conseiller: {
      nom: coord.nom,
      role: coord.source === "conseiller" ? ROLE_CONSEILLER_PUBLIC : "Profero Invest",
      telephone: tel,
      email: adresseValide(coord.email),
      whatsapp: coord.whatsapp,
      lienRdv: coord.lien_rdv,
    },
    raisonEnvoi: "Vous recevez cet e-mail parce que vous avez demandé à être recontacté au sujet d'une opportunité Profero Invest.",
    mentions: [MENTION_PREVISIONNELLE, phraseRgpd(coord.email)],
  });
  return { subject: e.sujet, html: e.html, text: e.texte, replyTo: adresseValide(coord.email) || ADRESSE_COPIE_DEMANDES };
}

/**
 * Demande interne au conseiller (copie contact@groupe-profero.com).
 * @param {object} p
 * @param {object} p.reponse       réponse publique de la version publiée
 * @param {string} p.referenceOpp
 * @param {object} p.demande       { nom, prenom, email, telephone, message, budget_declare, canal } validés
 * @param {string} p.recueLe       date ISO de réception (serveur)
 * @param {string} p.lienApp       lien vers l'application bureau
 * @param {string} p.lienPage      lien de la page publique
 * @param {string} [p.emailInterne] adresse du conseiller figée hors contenu public (serveur seulement, tâche 3l)
 * @returns {{ to:string[], cc:string[], subject:string, html:string, text:string, replyTo:string, conseillerAdresse:boolean }}
 */
export function construireDemandeInterne({ reponse, referenceOpp, demande = {}, recueLe, lienApp = "", lienPage = "", emailInterne = "" }) {
  const r = reponse && typeof reponse === "object" ? reponse : {};
  const coord = coordonneesPropres(r.coordonnees);
  // Tâche 3l réseaux : adresse du conseiller figée hors contenu public (`donnees.contact_interne`),
  // retenue seulement si @groupe-profero.com ; sinon adresse publiée (générale ou carte figée), puis contact@ seul.
  const dest = destinatairesInternes(adresseProfero(emailInterne) ? emailInterne : coord.email);
  const titre = propre(r.titre, 200) || "Opportunité";
  const ref = propre(referenceOpp, 40);
  const refs = references(ref, r.reference_bien);
  const nomComplet = [propre(demande.prenom, 100), propre(demande.nom, 100)].filter(Boolean).join(" ");
  const email = adresseValide(demande.email);
  const budget = demande.budget_declare == null || !Number.isFinite(Number(demande.budget_declare)) ? "" : `${new Intl.NumberFormat("fr-FR").format(Number(demande.budget_declare))} €`;
  const message = typeof demande.message === "string" ? demande.message.slice(0, 2000) : "";
  const quand = dateHeureParis(recueLe);
  const subject = `Nouvelle demande — ${titre}${ref ? ` (${ref})` : ""}${nomComplet ? ` — ${nomComplet}` : ""}`.replace(/[\r\n]+/g, " ").slice(0, 250);
  const champs = [
    ["Prénom", propre(demande.prenom, 100)], ["Nom", propre(demande.nom, 100)], ["E-mail", email], ["Téléphone", propre(demande.telephone, 30)],
    ["Budget envisagé", budget || "non renseigné"],
    ["Provenance", libelleCanalDemande(demande.canal)],
  ];
  const html = cadre([
    `<p style="font-size:16px;font-weight:bold;margin:0 0 6px">Nouvelle demande depuis la page publique</p>`,
    `<p style="margin:0 0 12px"><b>${esc(titre)}</b>${refs ? `<br><span style="color:#6b7280">${esc(refs)}</span>` : ""}${quand ? `<br>Reçue le ${esc(quand)}` : ""}</p>`,
    `<table style="border-collapse:collapse;font-size:14px">${champs.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#6b7280">${esc(k)}</td><td style="padding:3px 0">${esc(v)}</td></tr>`).join("")}</table>`,
    `<p style="margin:12px 0 4px;color:#6b7280">Message</p><div style="white-space:pre-line;border-left:3px solid #e5e7eb;padding-left:10px">${message ? esc(message) : "(aucun message)"}</div>`,
    `<p style="margin-top:14px">Répondre à cet e-mail écrit directement au prospect.</p>`,
    `<p>Traiter la demande dans l'application : ${lienApp ? lien(lienApp, "ouvrir Profero") : "Profero"} → Invest → Opportunités → ${esc(ref || titre)} → section « Demandes reçues » (Rapprocher ou Ignorer).</p>`,
    lienPage ? `<p>${lien(lienPage, "Page publique de l'opportunité")}</p>` : "",
    dest.conseillerAdresse ? "" : `<p style="font-size:12px;color:#b45309">${esc(RAISONS_ENVOI.conseillerHorsDomaine)}.</p>`,
  ].join(""));
  const text = [
    "Nouvelle demande depuis la page publique", titre, refs, quand ? `Reçue le ${quand}` : "", "",
    ...champs.map(([k, v]) => `${k} : ${v}`), "", "Message :", message || "(aucun message)", "",
    "Répondre à cet e-mail écrit directement au prospect.",
    `Traiter la demande : ${lienApp || "Profero"} → Invest → Opportunités → ${ref || titre} → « Demandes reçues ».`,
    lienPage ? `Page publique : ${lienPage}` : "",
  ].join("\n");
  return { to: dest.to, cc: dest.cc, subject, html, text, replyTo: email, conseillerAdresse: dest.conseillerAdresse };
}

// ─── Application bureau : suivi des envois dans « Demandes reçues » ─────────
/**
 * Libellés de suivi d'une demande. Colonnes absentes (migration non appliquée)
 * ou toutes vides (demande antérieure au suivi) → « envoi non suivi (demande
 * antérieure) » : jamais « échec », jamais « envoyé ».
 * @returns {{ confirmation:{ton:"ok"|"erreur"|"neutre", texte:string}, conseiller:{ton, texte} }}
 */
export function suiviEnvois(d) {
  const x = d && typeof d === "object" ? d : {};
  const NON_SUIVI = { ton: "neutre", texte: "envoi non suivi (demande antérieure)" };
  const date = (iso) => dateHeureParis(iso) || "date illisible";
  const confirmation = x.confirmation_envoyee_le
    ? { ton: "ok", texte: `Confirmation envoyée le ${date(x.confirmation_envoyee_le)}` }
    : x.confirmation_erreur
      ? { ton: x.confirmation_erreur === RAISONS_ENVOI.limite24h ? "neutre" : "erreur", texte: `Confirmation non envoyée : ${propre(x.confirmation_erreur, 300)}` }
      : { ...NON_SUIVI, texte: `Confirmation : ${NON_SUIVI.texte}` };
  let conseiller;
  if (x.notification_envoyee_le && x.notification_erreur) conseiller = { ton: "erreur", texte: `Demande transmise le ${date(x.notification_envoyee_le)} — ${propre(x.notification_erreur, 300)}` };
  else if (x.notification_envoyee_le) conseiller = { ton: "ok", texte: `Conseiller prévenu le ${date(x.notification_envoyee_le)} (copie ${ADRESSE_COPIE_DEMANDES})` };
  else if (x.notification_erreur) conseiller = { ton: "erreur", texte: `Conseiller non prévenu, échec : ${propre(x.notification_erreur, 300)}` };
  else conseiller = { ...NON_SUIVI, texte: `Conseiller : ${NON_SUIVI.texte}` };
  return { confirmation, conseiller };
}
