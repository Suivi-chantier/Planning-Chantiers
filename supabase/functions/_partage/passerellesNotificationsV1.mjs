// supabase/functions/_partage/passerellesNotificationsV1.mjs
//
// Notifications À UNE PERSONNE NOMMÉE du projet « Passerelles Invest ↔
// Rénovation », lot 2 (docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md).
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
//
// Partagé tel quel par :
//   - Deno : supabase/functions/send-push (modes « personne » et
//     « transmission_invest ») ;
//   - Node : api/_cron/cron-passerelles-abandons.js ;
//   - le front : façade src/Passerelles/passerellesNotifications.js ;
//   - scripts/verif-passerelles-lot2.mjs.
//
// Les notifications du catalogue (notificationsPushV1.mjs) visent des RÔLES.
// Ici, le destinataire est UNE personne, désignée par la règle Q1 de
// François : le chargé d'affaires de l'opération ; à défaut, le « Responsable
// des transmissions Invest » choisi dans les Réglages ; à défaut, PERSONNE, et
// cela se dit (« transmission sans destinataire : à désigner dans les
// Réglages »), jamais une absence silencieuse.
// Le moment, la préférence personnelle, l'interrupteur général et le
// regroupement suivent EXACTEMENT les règles du catalogue (statutPush,
// preferenceActive, estRenovation de notificationsPushV1.mjs).

import { statutPush, preferenceActive, estRenovation, lienPage, CODES_TYPES_PERSONNE, estTypePersonne } from "./notificationsPushV1.mjs";

export const TYPE_TRANSMISSION = "P1";
export const TYPE_ABANDON = "P2";
export const TYPES_PASSERELLES = Object.freeze([
  Object.freeze({ code: TYPE_TRANSMISSION, libelle: "Nouveau bien transmis par Invest" }),
  Object.freeze({ code: TYPE_ABANDON, libelle: "Bien transmis abandonné côté Invest" }),
]);
export const CODES_PASSERELLES = Object.freeze(TYPES_PASSERELLES.map((t) => t.code));
export const typePasserelles = (code) => TYPES_PASSERELLES.find((t) => t.code === code) || null;
/**
 * Types acceptés par le mode « personne » de send-push : P1 / P2 (Passerelles)
 * et les types du catalogue à cible « personne » (R1, relances du cycle de
 * vie, projet relances-cycle-vie-responsables tâche 4). Pour ces derniers,
 * l'interrupteur DU TYPE (Réglages › Notifications) est aussi respecté.
 */
export const CODES_PERSONNE = Object.freeze([...CODES_PASSERELLES, ...CODES_TYPES_PERSONNE]);

export const MESSAGE_SANS_DESTINATAIRE = "transmission sans destinataire : à désigner dans les Réglages";

const txt = (v) => (v == null ? "" : String(v).trim());
const memeId = (a, b) => txt(a) !== "" && txt(a) === txt(b);

// ─── Interrupteur « Passerelles Invest ↔ Rénovation » (côté serveur) ────────
// Le serveur (Deno) ne peut pas importer src/ : la lecture de la position est
// reprise ici À L'IDENTIQUE de modePasserelles() (src/Passerelles/
// passerellesInvestRenovation.mjs). scripts/verif-passerelles-lot2.mjs
// compare les deux sur toutes les valeurs connues : elles ne peuvent pas
// diverger sans que le contrôle GitHub échoue.
export const CLE_PASSERELLES_SERVEUR = "passerelles_invest_renovation";
const MODES = ["coupe", "admin", "tous"];
export function positionPasserelles(valeur) {
  const v = valeur && typeof valeur === "object" && !Array.isArray(valeur) ? valeur : {};
  if (v.mode !== undefined && v.mode !== null) return MODES.includes(v.mode) ? v.mode : "coupe";
  return v.actif === true ? "tous" : "coupe";
}
export const responsableDesReglages = (valeur) => txt(valeur?.responsable_transmissions_id) || null;
/** Même notion d'administrateur que estAdminProfil() (rôle admin / super_admin). */
export function estAdminRole(role) {
  const r = txt(role).toLowerCase().replace(/\s+/g, "_");
  return r === "admin" || r === "super_admin";
}

// ─── Qui peut recevoir ──────────────────────────────────────────────────────
/**
 * Utilisateurs proposables comme « Responsable des transmissions Invest »
 * (Réglages) : actifs, rattachés à la Rénovation, jamais ouvrier. Triés par nom.
 */
export function responsablesProposables(utilisateurs) {
  return (Array.isArray(utilisateurs) ? utilisateurs : [])
    .filter((u) => u && u.id && u.actif === true && txt(u.role).toLowerCase() !== "ouvrier" && estRenovation(u))
    .sort((a, b) => txt(a.nom || a.email).localeCompare(txt(b.nom || b.email), "fr"));
}

/**
 * Pourquoi cette personne ne peut-elle pas recevoir ? null = elle peut.
 * `u` : ligne utilisateurs (+ auth_id, compte de connexion rapproché par e-mail).
 */
export function raisonNonJoignable(u, { reserveAdmins = false } = {}) {
  if (!u) return "introuvable parmi les utilisateurs";
  if (u.actif !== true) return "compte inactif";
  if (txt(u.role).toLowerCase() === "ouvrier") return "ouvrier (jamais de notification)";
  if (!estRenovation(u)) return "pas rattaché à la Rénovation";
  if (!u.auth_id) return "aucun compte de connexion";
  if (reserveAdmins && !estAdminRole(u.role)) return "interrupteur en « Admins seulement (tests) » : réservé aux administrateurs";
  return null;
}

const nomDe = (u) => txt(u?.nom) || txt(u?.email) || "utilisateur sans nom";

/**
 * Destinataire d'une notification sur une opération transmise (règle Q1).
 * @param {{ operation: { charge_affaires_id?, charge_affaires_nom? }, interrupteur: object (valeur brute du réglage), utilisateurs: Array<object> }} p
 * → { ok, bloque, utilisateur, source: "charge_affaires" | "responsable" | null,
 *     libelleSource, ecartes: [{ source, nom, raison }], message }
 * `bloque` : « coupe » (interrupteur coupé : rien n'est envoyé).
 */
export function destinataireNotification({ operation, interrupteur, utilisateurs } = {}) {
  const position = positionPasserelles(interrupteur);
  if (position === "coupe") {
    return { ok: false, bloque: "coupe", utilisateur: null, source: null, libelleSource: "", ecartes: [],
      message: "Passerelles coupées dans les Réglages : aucune notification." };
  }
  const reserveAdmins = position === "admin";
  const liste = Array.isArray(utilisateurs) ? utilisateurs : [];
  const candidats = [
    { source: "charge_affaires", libelle: "chargé d'affaires de l'opération", id: txt(operation?.charge_affaires_id), nomSecours: txt(operation?.charge_affaires_nom) },
    { source: "responsable", libelle: "responsable des transmissions Invest", id: responsableDesReglages(interrupteur) || "", nomSecours: "" },
  ];
  const ecartes = [];
  for (const c of candidats) {
    if (!c.id) continue;
    const u = liste.find((x) => memeId(x?.id, c.id)) || null;
    const raison = raisonNonJoignable(u, { reserveAdmins });
    if (raison) { ecartes.push({ source: c.source, nom: u ? nomDe(u) : (c.nomSecours || c.id), raison }); continue; }
    return { ok: true, bloque: null, utilisateur: u, source: c.source, libelleSource: c.libelle, ecartes,
      message: `Destinataire : ${nomDe(u)} (${c.libelle}).` };
  }
  const detail = ecartes.length ? ` (${ecartes.map((e) => `${e.nom} : ${e.raison}`).join(" ; ")})` : "";
  return { ok: false, bloque: null, utilisateur: null, source: null, libelleSource: "", ecartes,
    message: `${MESSAGE_SANS_DESTINATAIRE}${detail}.` };
}

/** Sans chargé d'affaires ni responsable désigné : vrai. Lisible côté navigateur (sans liste d'utilisateurs). */
export function aucunDestinataireDesigne({ operation, interrupteur } = {}) {
  return !txt(operation?.charge_affaires_id) && !responsableDesReglages(interrupteur);
}

// ─── Plan d'envoi à une personne ────────────────────────────────────────────
/**
 * Plan de l'envoi à UNE personne. Mêmes règles que le catalogue :
 * interrupteur général coupé → rien n'est écrit ; sinon préférence, plage de
 * silence (report), appareils, clés VAPID (statutPush). `deja` : la personne a
 * déjà cette notification (même type, même clé) → rien de nouveau.
 * → { ok, erreur?, bloque_par, ligne: { user_id, push_statut, push_prevu_le } | null }
 */
export function planifierEnvoiPersonne({ reglages, type, utilisateur, preferences = {}, nbAppareils = 0, deja = false, maintenantMs, vapidConfiguree }) {
  if (!CODES_PERSONNE.includes(type)) return { ok: false, erreur: `Type de notification inconnu : ${type}.` };
  if (!utilisateur?.auth_id) return { ok: false, erreur: "Destinataire sans compte de connexion." };
  if (String(utilisateur.role ?? "").trim().toLowerCase() === "ouvrier") return { ok: true, bloque_par: "ouvrier", ligne: null };
  if (!reglages?.actif) return { ok: true, bloque_par: "interrupteur_coupe", ligne: null };
  if (estTypePersonne(type) && reglages?.types?.[type]?.actif !== true) return { ok: true, bloque_par: "type_desactive", ligne: null };
  if (deja) return { ok: true, bloque_par: "deja_notifie", ligne: null };
  const st = statutPush({
    type, prefActive: preferenceActive(preferences, type), nbAppareils, vapidConfiguree,
    maintenantMs, silence: reglages.silence,
  });
  return { ok: true, bloque_par: null, ligne: { user_id: utilisateur.auth_id, ...st } };
}

// ─── Contenus ───────────────────────────────────────────────────────────────
const LIEN_OPERATIONS = lienPage("operations");

/** Notification P1 : un bien vient d'être transmis. Une seule par opération (clé). */
export function contenuTransmission({ operation, bienLibelle, transmisPar } = {}) {
  const nom = txt(operation?.nom) || "opération sans nom";
  const bien = txt(bienLibelle) || "un bien";
  const par = txt(transmisPar);
  return {
    type: TYPE_TRANSMISSION,
    titre: "Nouveau bien transmis par Invest",
    texte: `${bien} a été transmis à la Rénovation${par ? ` par ${par}` : ""} : opération « ${nom} ». ${txt(operation?.charge_affaires_id) ? "" : "Chargé d'affaires à désigner."}`.trim(),
    lien: LIEN_OPERATIONS,
    cle_regroupement: `${TYPE_TRANSMISSION}:${txt(operation?.id)}`,
  };
}

/** Notification P2 : le bien transmis a été abandonné côté Invest. Une par opération et par motif. */
export function contenuAbandon({ operation, bienLibelle, motif, libelleMotif } = {}) {
  const nom = txt(operation?.nom) || "opération sans nom";
  return {
    type: TYPE_ABANDON,
    titre: "Bien abandonné côté Invest",
    texte: `${txt(bienLibelle) || "Le bien"} (opération « ${nom} ») a été abandonné côté Invest${libelleMotif ? ` : ${libelleMotif}` : ""}. Rien n'a été modifié côté Rénovation ; « Marquer perdu » reste à décider sur l'opération.`,
    lien: LIEN_OPERATIONS,
    cle_regroupement: `${TYPE_ABANDON}:${txt(operation?.id)}:${txt(motif) || "abandon"}`,
  };
}

/** Clé de suivi « déjà notifié » (notifications_etat, type P2) : une par opération et par bien. */
export const cleEtatAbandon = (operationId, bienId) => `${txt(operationId)}:${txt(bienId)}`;

// ─── Demandes reçues par send-push ──────────────────────────────────────────
/** Mode « personne » (serveur) : { type P1|P2|R1, utilisateur_id, titre, texte, lien, cle_regroupement }. */
export function validerDemandePersonne(corps) {
  const type = txt(corps?.type);
  if (!CODES_PERSONNE.includes(type)) return { ok: false, statut: 400, erreur: "Type de notification à une personne inconnu." };
  const utilisateurId = txt(corps?.utilisateur_id);
  if (!/^[0-9a-f-]{36}$/i.test(utilisateurId)) return { ok: false, statut: 400, erreur: "Destinataire (utilisateurs.id) manquant ou illisible." };
  const titre = txt(corps?.titre);
  const texte = txt(corps?.texte);
  const lien = txt(corps?.lien) || "/";
  const cle = txt(corps?.cle_regroupement);
  if (!titre || titre.length > 120) return { ok: false, statut: 400, erreur: "Titre manquant ou trop long (120 caractères au plus)." };
  if (texte.length > 1000) return { ok: false, statut: 400, erreur: "Texte trop long (1000 caractères au plus)." };
  if (!/^\/(?!\/)[^\s]*$/.test(lien) || lien.length > 500) return { ok: false, statut: 400, erreur: "Le lien doit être une adresse interne de l'application (commençant par /)." };
  if (!cle || cle.length > 200) return { ok: false, statut: 400, erreur: "Clé de regroupement manquante ou trop longue." };
  return { ok: true, type, utilisateurId, titre, texte, lien, cle_regroupement: cle, simulation: corps?.simulation === true };
}

/** Mode « transmission_invest » (utilisateur connecté) : { operation_id }. */
export function validerDemandeTransmission(corps) {
  const id = txt(corps?.operation_id);
  if (!id || id.length > 120) return { ok: false, statut: 400, erreur: "Opération manquante." };
  return { ok: true, operationId: id };
}

/** Délai pendant lequel la notification de transmission peut être demandée (anti-abus). */
export const DELAI_NOTIFICATION_TRANSMISSION_MS = 30 * 60 * 1000;
export function transmissionRecente(transmisLe, maintenantMs) {
  const t = Date.parse(txt(transmisLe));
  return Number.isFinite(t) && maintenantMs - t >= -60_000 && maintenantMs - t <= DELAI_NOTIFICATION_TRANSMISSION_MS;
}

// ─── Message lisible du résultat ────────────────────────────────────────────
const LIBELLES_STATUT = {
  a_envoyer: "envoyée",
  envoye: "envoyée sur téléphone",
  echec: "écrite dans la boîte de réception, l'envoi sur téléphone a échoué",
  reporte: "écrite dans la boîte de réception, envoi sur téléphone reporté après la plage de silence",
  aucun_creneau: "écrite dans la boîte de réception (aucun créneau d'envoi : plage de silence à revoir)",
  aucun_appareil: "écrite dans la boîte de réception (aucun téléphone activé)",
  desactive: "écrite dans la boîte de réception (envoi sur téléphone coupé dans ses préférences)",
  serveur_non_configure: "écrite dans la boîte de réception (envoi sur téléphone non configuré sur le serveur)",
};

/**
 * Phrase affichée après une transmission, à partir de la réponse de send-push
 * (ou de son absence). Jamais de silence : chaque cas a sa phrase.
 * @param {{ reponse?: object|null, erreur?: string|null }} p
 */
export function messageNotification({ reponse = null, erreur = null } = {}) {
  if (erreur) {
    if (/mode d'envoi inconnu/i.test(erreur)) return "Notification non envoyée : le service de notification n'a pas encore été mis à jour (déploiement en attente).";
    return `Notification non envoyée : ${erreur}`;
  }
  const r = reponse || {};
  if (r.sans_destinataire) return `Notification non envoyée : ${r.message || MESSAGE_SANS_DESTINATAIRE}`;
  if (r.bloque === "coupe") return "Notification non envoyée : passerelles coupées dans les Réglages.";
  if (r.bloque_par === "interrupteur_coupe") return `Notification non envoyée : les notifications sont coupées dans les Réglages (interrupteur général)${r.destinataire ? ` — destinataire prévu : ${r.destinataire}` : ""}.`;
  if (r.bloque_par === "deja_notifie") return `Notification déjà envoyée à ${r.destinataire || "son destinataire"}.`;
  if (r.push_statut) return `Notification ${LIBELLES_STATUT[r.push_statut] || r.push_statut} : ${r.destinataire || "destinataire"}${r.source ? ` (${r.source})` : ""}.`;
  return "Notification : réponse illisible du service.";
}
