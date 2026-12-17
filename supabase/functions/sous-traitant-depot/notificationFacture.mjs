// supabase/functions/sous-traitant-depot/notificationFacture.mjs — notification « une facture
// de sous-traitant est arrivée » (projet espace-sous-traitant-suite, tâche 3 ; demande de
// François du 17/12/2026 : « ajoute une notification quand une facture arrive »).
//
// Module PUR : aucun réseau, aucune base, aucune horloge. Importé par notification.ts (Deno),
// testé par scripts/verif-notification-facture-sous-traitant.mjs (Node).
//
// AUCUN NOUVEAU SYSTÈME : la notification est un type du catalogue existant (F3,
// _partage/notificationsPushV1.mjs) et part par send-push en mode « serveur », comme F1, C1… :
//   - boîte de réception (cloche) + téléphone pour ceux qui ont activé les notifications ;
//   - destinataires : administrateurs seulement (rôles imposés du type F3 : seul l'admin voit
//     l'onglet « À attribuer ») ; interrupteur général, préférence personnelle et plage de
//     silence respectés par send-push ;
//   - une notification par facture (clé de regroupement = la ligne « À attribuer »).
// Aucun montant : la facture n'est pas encore lue quand elle arrive.

import { lienPage } from "../_partage/notificationsPushV1.mjs";

export const TYPE_FACTURE_SOUS_TRAITANT = "F3";
/** Onglet de Rapprochement factures (même identifiant que RapprochementFactures.jsx). */
export const ONGLET_A_ATTRIBUER = "a_attribuer";
export const LIEN_A_ATTRIBUER = `${lienPage("rapprochement")}&onglet=${ONGLET_A_ATTRIBUER}`;

const LIMITE_TITRE = 120; // send-push refuse au-delà (validerContenu)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const propre = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Faut-il prévenir ? Seulement une FACTURE dont la confirmation a réussi (elle vient d'entrer
 * dans « À attribuer »). Photo, document, refus, doublon : non.
 */
export function doitNotifier({ confirmation, nature }) {
  return confirmation?.ok === true && nature === "facture";
}

/**
 * Corps de l'appel à send-push (mode « serveur »).
 * @param {{ sousTraitant?: string|null, chantier?: string|null, factureId?: string|null, depotId?: string|null }} p
 *   sousTraitant : nom du fournisseur ; chantier : nom du chantier (ou son identifiant) ;
 *   factureId : ligne factures_a_attribuer (sinon l'identifiant du dépôt) → une notification par facture.
 * @returns {{ ok: true, corps: object } | { ok: false, motif: string }}
 */
export function corpsNotificationFacture({ sousTraitant, chantier, factureId, depotId } = {}) {
  const id = [factureId, depotId].map((x) => String(x ?? "")).find((x) => UUID.test(x));
  if (!id) return { ok: false, motif: "Facture sans identifiant : notification impossible." };
  // Une absence reste visible : jamais un nom vide.
  const st = propre(sousTraitant) || "un sous-traitant";
  const ch = propre(chantier) || "chantier non renseigné";
  let titre = `Nouvelle facture de ${st} — ${ch}`;
  if (titre.length > LIMITE_TITRE) titre = `${titre.slice(0, LIMITE_TITRE - 1).trimEnd()}…`;
  return {
    ok: true,
    corps: {
      mode: "serveur",
      type: TYPE_FACTURE_SOUS_TRAITANT,
      titre,
      texte: "Déposée dans son espace sous-traitant. Montant pas encore lu : à lire et attribuer dans Rapprochement factures › À attribuer.",
      lien: LIEN_A_ATTRIBUER,
      cle_regroupement: `${TYPE_FACTURE_SOUS_TRAITANT}-${id.toLowerCase()}`,
    },
  };
}

/** Ligne de journal (jamais bloquante) d'après la réponse de send-push. */
export function resumeReponseSendPush(statut, donnees) {
  if (!statut || statut < 200 || statut >= 300) {
    return { ok: false, texte: `send-push a répondu ${statut ?? "sans réponse"} : ${propre(donnees?.error) || "réponse illisible"}` };
  }
  const r = donnees?.resume || {};
  if (r.bloque_par) return { ok: true, texte: `notification non écrite (${r.bloque_par})` };
  return { ok: true, texte: `notification écrite pour ${donnees?.ecrites_en_boite ?? 0} administrateur(s), ${donnees?.envoyes ?? 0} téléphone(s)` };
}
