// src/Invest/crm/crmTelephone.mjs — CRM Clients sur téléphone (projet
// invest-mobile, tâches 4b et 4c). Module PUR : aucun accès Supabase, aucune
// horloge, aucun effet de bord. Les données arrivent en paramètre.
//
// 4b — contact en une touche : les liens viennent de prospectionTelephone.mjs
//      (les mêmes que pour un prospect). Après un contact, l'échange se note
//      dans l'activité du client par la saisie de note existante (SaisieNote) :
//      ce module dit seulement quel type de note proposer.
// 4c — relance datée d'un client : elle se range dans les actions datées du
//      CRM (invest_mission_actions), avec les mêmes colonnes que « ＋ Action »
//      de la mission (champsNouvelleTache, dossierVue.mjs). Aucune table ni
//      colonne nouvelle. Règle existante conservée : une action appartient à
//      une mission en cours — sans mission, la relance est refusée et on le dit.

import { liensContact, TEXTE_SANS_NUMERO } from "../prospectionTelephone.mjs";
import { champsNouvelleTache } from "../dossiers/dossierVue.mjs";

export { TEXTE_SANS_NUMERO };
export const TEXTE_SANS_EMAIL = "Pas d'e-mail";

/** Liens Appeler / SMS / E-mail d'un client (null quand la coordonnée manque). */
export function contactClient(client) {
  return liensContact({ telephone: client?.telephone, email: client?.email });
}

/** Type de note (types existants de l'activité client) proposé après un contact. */
export const TYPE_NOTE_APRES_CONTACT = Object.freeze({ appel: "appel", sms: "commentaire", email: "commentaire" });
export const LIBELLE_CONTACT = Object.freeze({ appel: "appel", sms: "SMS", email: "e-mail" });

/** Phrase proposée après un contact : « Appel lancé. Noter l'échange ? » */
export function propositionApresContact(moyen) {
  const l = LIBELLE_CONTACT[moyen];
  if (!l) return null;
  return { moyen, typeNote: TYPE_NOTE_APRES_CONTACT[moyen], phrase: `${l.charAt(0).toUpperCase()}${l.slice(1)} lancé. Noter l'échange ?` };
}

export const ACTION_RELANCE_PAR_DEFAUT = "Relancer le client";
export const TEXTE_RELANCE_SANS_MISSION = "Ce client n'a pas de mission en cours : une relance datée se range dans une mission. Démarre d'abord une mission, ou note l'échange dans l'activité du client.";

/** Raccourcis de date de la relance (jours à partir d'aujourd'hui). */
export const RACCOURCIS_RELANCE = Object.freeze([
  { libelle: "Demain", jours: 1 }, { libelle: "J+2", jours: 2 }, { libelle: "J+7", jours: 7 }, { libelle: "J+15", jours: 15 },
]);

export function ajouterJoursIso(jour, n) {
  const d = new Date(`${String(jour).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Prépare la relance datée d'un client. Renvoie { ok, erreur, ligne } ; `ligne`
 * est la ligne à insérer dans invest_mission_actions (mêmes colonnes que
 * « ＋ Action » de la mission). Rien n'est préparé sans mission en cours, sans
 * action ou sans date valide (aujourd'hui ou plus tard).
 */
export function preparerRelanceClient({ clientId, dossierId, etape, action, date, jour, profil } = {}) {
  if (!clientId) return { ok: false, erreur: "Client inconnu : la relance ne peut pas être enregistrée." };
  if (!dossierId) return { ok: false, erreur: TEXTE_RELANCE_SANS_MISSION };
  const titre = String(action || "").trim();
  if (!titre) return { ok: false, erreur: "Indique l'action de la relance." };
  if (!DATE_ISO.test(String(date || "")) || Number.isNaN(Date.parse(date))) return { ok: false, erreur: "Indique la date de la relance." };
  if (jour && date < String(jour).slice(0, 10)) return { ok: false, erreur: "La date de la relance doit être aujourd'hui ou plus tard." };
  let champs;
  try { champs = champsNouvelleTache(dossierId, etape); } catch (e) { return { ok: false, erreur: e.message }; }
  return {
    ok: true, erreur: null,
    ligne: {
      client_id: clientId, ...champs, sort_order: 999, action_title: titre,
      responsable: profil?.nom || null, responsable_email: profil?.email || null,
      status: "a_faire", due_date: date,
      created_by: profil?.nom || profil?.email || null, metadata: { source: "relance_fiche_client" },
    },
  };
}
