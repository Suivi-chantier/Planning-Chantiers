// supabase/functions/_partage/emailsMissionClient.mjs — e-mails envoyés au CLIENT
// quand une tâche du parcours mission Profero Invest a pour responsable « Client »
// (projet « Portail client Invest », tâche 14b).
//
// Deux e-mails, au modèle unique (./emailClientModele.mjs) :
//   1. « Une action vous attend » — envoyé depuis la fiche client (bouton « Mail »
//      d'une tâche, ou tâche assignée au « Client »), src/Invest/CRM.jsx, par la
//      fonction send-mission-email (messagerie Apps Script) ;
//   2. « Petit rappel » — relance quotidienne d'une tâche échue, fonction Edge
//      send-mission-daily-reminders (API Gmail).
// Avant la tâche 14b, le client recevait l'e-mail INTERNE destiné aux
// collaborateurs (« Bonjour Client », tutoiement, règle de relance interne, lien
// vers l'application bureau, lien Google Drive). Ici : seulement ce qui concerne
// le client — l'étape, l'action, la date prévue, et si une pièce est attendue.
// Jamais : règle de relance, lien vers l'application bureau, lien Drive, nom du
// responsable interne.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun réseau. Lu par Deno
// (fonction Edge, import "../_partage/emailsMissionClient.mjs") et par le front
// (façade src/Invest/emailsMissionClient.js). Une donnée manquante ou un lien
// refusé lève ErreurModeleEmail : l'e-mail ne part pas, l'appelant affiche ou
// enregistre l'erreur.

import { construireEmailClient, ErreurModeleEmail } from "./emailClientModele.mjs";

export { ErreurModeleEmail };

/** Valeur exacte du responsable qui désigne le client lui-même (ROLES_EXTERNES_INVEST, src/Invest/annuaire.mjs). */
export const RESPONSABLE_CLIENT = "Client";

/** La tâche est-elle confiée au client lui-même ? */
export const estResponsableClient = (responsable) => String(responsable ?? "").trim() === RESPONSABLE_CLIENT;

const texte = (v, max = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** « 2026-12-18 » (ou une date ISO complète) → « 18/12/2026 » ; illisible → "". Sans horloge. */
export function dateClient(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** « Bonjour Alice, » — prénom, sinon nom, sinon « Bonjour, ». */
export function salutationClient(client) {
  const c = client && typeof client === "object" ? client : {};
  const appel = texte(c.prenom, 100) || texte(c.nom, 100);
  return appel ? `Bonjour ${appel},` : "Bonjour,";
}

function lignesAction(action, { avecDate = true } = {}) {
  const a = action && typeof action === "object" ? action : {};
  const titre = texte(a.action_title, 250);
  if (!titre) throw new ErreurModeleEmail("champ_obligatoire", "action_title", "L'action demandée au client n'a pas de titre : e-mail non construit.");
  const etape = texte(a.step_label, 120);
  const date = dateClient(a.due_date);
  return [
    etape ? `Étape : ${etape}` : "",
    `Action : ${titre}`,
    avecDate && date ? `Date prévue : ${date}` : "",
  ].filter(Boolean);
}

/**
 * « Une action vous attend » : remplace, pour une tâche dont le responsable est
 * « Client », l'e-mail interne « Action à traiter » / « Tâche client assignée ».
 * @param {object} p
 * @param {object} p.action  { action_title, step_label, due_date, document_drive_attendu }
 * @param {object} p.client  { prenom, nom }
 * @returns {{ sujet, html, texte, version }}
 */
export function construireEmailActionClient({ action = {}, client = {} } = {}) {
  const a = action && typeof action === "object" ? action : {};
  const titre = texte(a.action_title, 250);
  const paragraphes = [
    "Votre projet avance. Pour passer à l'étape suivante, nous avons besoin de vous :",
    { liste: lignesAction(a) },
  ];
  if (a.document_drive_attendu) paragraphes.push("Un document est attendu de votre part pour cette étape.");
  paragraphes.push("Pour toute question, n'hésitez pas à contacter votre conseiller.");
  return construireEmailClient({
    sujet: `Profero Invest — une action vous attend${titre ? ` : ${titre}` : ""}`.slice(0, 150),
    surtitre: "Votre projet avance",
    titre: "Une action vous attend",
    apercu: titre ? `${titre}${dateClient(a.due_date) ? `, de préférence avant le ${dateClient(a.due_date)}` : ""}.` : "",
    salutation: salutationClient(client),
    paragraphes,
    raisonEnvoi: "Vous recevez cet e-mail parce qu'une étape de votre accompagnement Profero Invest attend une action de votre part.",
  });
}

/**
 * « Petit rappel » : remplace, pour une tâche « Client » échue, la relance
 * quotidienne interne (send-mission-daily-reminders).
 * @param {object} p
 * @param {object} p.action      { action_title, step_label, due_date }
 * @param {object} p.client      { prenom, nom }
 * @param {number} p.joursRetard jours écoulés depuis la date prévue (calculés par l'appelant)
 */
export function construireEmailRelanceClient({ action = {}, client = {}, joursRetard = 0 } = {}) {
  const a = action && typeof action === "object" ? action : {};
  const titre = texte(a.action_title, 250);
  const date = dateClient(a.due_date);
  const retard = Number.isFinite(Number(joursRetard)) ? Math.max(0, Math.floor(Number(joursRetard))) : 0;
  const quand = retard > 0
    ? `La date prévue${date ? ` (${date})` : ""} pour l'étape ci-dessous est passée depuis ${retard} jour${retard > 1 ? "s" : ""}.`
    : `La date prévue${date ? ` (${date})` : ""} pour l'étape ci-dessous, c'est aujourd'hui.`;
  return construireEmailClient({
    sujet: `Profero Invest — petit rappel${titre ? ` : ${titre}` : ""}`.slice(0, 150),
    surtitre: "Votre projet",
    titre: "Un petit rappel",
    apercu: titre ? `${titre} : la date prévue est ${retard > 0 ? "passée" : "aujourd'hui"}.` : "",
    salutation: salutationClient(client),
    paragraphes: [
      quand,
      { liste: lignesAction(a, { avecDate: false }) },
      "Pas d'inquiétude : si vous avez besoin d'aide, votre conseiller est là pour vous.",
      { note: "Si c'est déjà fait, ignorez ce message : votre conseiller mettra votre dossier à jour." },
    ],
    raisonEnvoi: "Vous recevez cet e-mail parce qu'une étape de votre accompagnement Profero Invest attend une action de votre part. Un seul rappel par jour au plus.",
  });
}

// ─── Interrupteur de la relance quotidienne aux clients ─────────────────────
// Décision de Matthieu (11/12/2026) : « le rappel quotidien ne devra être envoyé
// [aux clients] que lorsque tout sera fin prêt ». La relance d'une tâche
// « Client » ne part que si le réglage planning_config « relance_quotidienne_clients »
// vaut exactement { "envoi_reel": true } (même forme et même logique « fermé par
// défaut » que « portail_recap_hebdo »). Absence de ligne, erreur de lecture ou
// toute autre valeur : coupé. Les relances aux collaborateurs ne dépendent pas de
// ce réglage.

/** Clé planning_config de l'interrupteur. */
export const CLE_RELANCE_CLIENTS = "relance_quotidienne_clients";
/** Motif affiché quand une relance à un client est retenue. */
export const MOTIF_RELANCE_CLIENTS_BLOQUEE = "relance aux clients pas encore autorisée";

/**
 * Lit la valeur du réglage « relance_quotidienne_clients ».
 * @param {unknown} valeur  colonne value de planning_config (null si aucune ligne)
 * @param {{ erreurLecture?: boolean }} [o]  true si la lecture du réglage a échoué
 * @returns {{ envoiReel: boolean, motif: string }}  motif vide seulement si ouvert
 */
export function lireInterrupteurRelanceClients(valeur, { erreurLecture = false } = {}) {
  if (erreurLecture) return { envoiReel: false, motif: `${MOTIF_RELANCE_CLIENTS_BLOQUEE} (réglage illisible)` };
  if (valeur == null) return { envoiReel: false, motif: `${MOTIF_RELANCE_CLIENTS_BLOQUEE} (réglage absent)` };
  if (typeof valeur !== "object" || Array.isArray(valeur)) return { envoiReel: false, motif: `${MOTIF_RELANCE_CLIENTS_BLOQUEE} (réglage illisible)` };
  return valeur.envoi_reel === true ? { envoiReel: true, motif: "" } : { envoiReel: false, motif: MOTIF_RELANCE_CLIENTS_BLOQUEE };
}
