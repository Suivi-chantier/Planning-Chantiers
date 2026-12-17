// src/Invest/crm/alerteMessages.mjs — bandeau « messages non lus du client » de la fiche client (tâche 13 du projet
// portail-client-invest) et calcul de l'engagement « Réponse sous 24 h ouvrées » (72 h jusqu'au 17/12/2026 : décision de
// Matthieu de réduire à 24 h ouvrées, tâche 4k du projet lancement-portail-client).
//
// Module PUR : aucun accès à la base, aucune horloge (« maintenant » arrive en paramètre), aucun effet de bord.
// Façade front : alerteMessages.js.
//
// HEURES OUVRÉES
//   « 24 h ouvrées » = 24 heures comptées uniquement pendant les jours ouvrés, soit 1 jour ouvré plein : les
//   samedis, dimanches et jours fériés légaux de France métropolitaine ne comptent pas (jours fériés : module existant
//   joursFeriesFrance de src/Renovation/relevesHeures.mjs, Pâques calculée ; pas de jour férié propre à l'Alsace-
//   Moselle). Les jours sont ceux de Paris (heure d'été / d'hiver comprises). Un message reçu un samedi commence à
//   compter le lundi à 0 h.
//   Exemples : message du lundi 10 h → mardi 10 h ; du vendredi 10 h → lundi 10 h ; du samedi → mardi 0 h (le lundi
//   compte en entier) ; du 24/12 à 10 h → 28/12 à 10 h (Noël et le week-end ne comptent pas).
//   L'échéance est « proche » quand il reste moins de 4 h ouvrées. Avec 72 h, le seuil était d'un jour ouvré (le
//   dernier tiers) ; avec 24 h, un seuil d'un jour mettrait le bandeau en orange dès la réception. 4 h = la dernière
//   demi-journée de bureau avant l'échéance : le bandeau reste bleu le jour où le message arrive et passe orange
//   quand il est temps de répondre en priorité.
//
// LE BANDEAU NE CALCULE RIEN EN DOUBLE
//   Nombre de messages non lus et ancienneté : lus dans les colonnes de la table invest_portail_messages (lu_bureau_le,
//   envoye_le), les mêmes que le fil du bureau. Qui a été prévenu : la trace écrite par la base au moment du message
//   (alerte_statut, alerte_destinataire_id, alerte_destinataire_role), jamais recalculée ici.
import { joursFeriesFrance } from "../../Renovation/relevesHeures.mjs";

export const ENGAGEMENT_HEURES_OUVREES = 24;
export const SEUIL_PROCHE_HEURES = 4;
export const COLONNES_ALERTE = Object.freeze(["alerte_statut", "alerte_destinataire_id", "alerte_destinataire_role", "alerte_notification_id", "alerte_erreur"]);

const H = 3600000;
const FUSEAU = "Europe/Paris";

// ── Calendrier de Paris ─────────────────────────────────────────────────────────────────────────
const fmtParis = new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
function partiesParis(ms) {
  const p = Object.fromEntries(fmtParis.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { a: Number(p.year), m: Number(p.month), j: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second) };
}
/** Décalage de Paris sur l'heure universelle à l'instant ms, en millisecondes (+1 h l'hiver, +2 h l'été). */
function decalageParis(ms) {
  const p = partiesParis(ms);
  return Date.UTC(p.a, p.m - 1, p.j, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}
const iso = (a, m, j) => `${a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
/** Jour de Paris (« AAAA-MM-JJ ») de l'instant ms. */
export function jourParis(ms) { const p = partiesParis(ms); return iso(p.a, p.m, p.j); }
/** Instant (ms) du début du jour « AAAA-MM-JJ » à Paris. */
export function debutJourParis(jour) {
  const [a, m, j] = jour.split("-").map(Number);
  const minuitUtc = Date.UTC(a, m - 1, j);
  let t = minuitUtc - decalageParis(minuitUtc);
  t = minuitUtc - decalageParis(t);
  return t;
}
const lendemain = (jour) => { const [a, m, j] = jour.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1, j + 1)); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };

const cacheFeries = new Map();
function feries(annee) {
  if (!cacheFeries.has(annee)) cacheFeries.set(annee, joursFeriesFrance(annee));
  return cacheFeries.get(annee);
}
/** Vrai si le jour « AAAA-MM-JJ » est ouvré : ni samedi, ni dimanche, ni jour férié légal. */
export function estJourOuvre(jour) {
  const [a, m, j] = jour.split("-").map(Number);
  const js = new Date(Date.UTC(a, m - 1, j)).getUTCDay();
  return js !== 0 && js !== 6 && !feries(a)[jour];
}

const instant = (v) => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (typeof v === "string" && v.trim()) return new Date(v).getTime();
  return NaN;
};

/** Heures ouvrées écoulées entre deux instants (0 si fin ≤ début ; NaN si une date est illisible). */
export function heuresOuvreesEntre(debut, fin) {
  const d = instant(debut), f = instant(fin);
  if (Number.isNaN(d) || Number.isNaN(f)) return NaN;
  if (f <= d) return 0;
  let total = 0;
  let jour = jourParis(d);
  for (let garde = 0; garde < 4000; garde++) {
    const debutJ = debutJourParis(jour), finJ = debutJourParis(lendemain(jour));
    if (debutJ >= f) break;
    if (estJourOuvre(jour)) total += Math.max(0, Math.min(f, finJ) - Math.max(d, debutJ));
    jour = lendemain(jour);
  }
  return total / H;
}

/** Instant (ms) où `heures` heures ouvrées se sont écoulées depuis `debut` (NaN si date illisible). */
export function echeanceHeuresOuvrees(debut, heures = ENGAGEMENT_HEURES_OUVREES) {
  const d = instant(debut);
  if (Number.isNaN(d)) return NaN;
  let reste = heures * H, curseur = d, jour = jourParis(d);
  for (let garde = 0; garde < 4000; garde++) {
    const finJ = debutJourParis(lendemain(jour));
    if (estJourOuvre(jour)) {
      const dispo = finJ - curseur;
      if (dispo >= reste) return curseur + reste;
      reste -= dispo;
    }
    curseur = finJ; jour = lendemain(jour);
  }
  return NaN;
}

// ── Textes ──────────────────────────────────────────────────────────────────────────────────────
export function dateHeureParis(ms) {
  if (Number.isNaN(ms)) return "";
  const p = partiesParis(ms);
  return `${String(p.j).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.a} à ${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;
}
/** Durée lisible : « moins d'une minute », « 12 min », « 5 h », « 3 jours ». */
export function dureeLisible(ms) {
  if (!Number.isFinite(ms) || ms < 60000) return "moins d'une minute";
  if (ms < H) return `${Math.floor(ms / 60000)} min`;
  if (ms < 48 * H) return `${Math.floor(ms / H)} h`;
  const j = Math.floor(ms / (24 * H));
  return `${j} jours`;
}
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

export const TEXTES_ALERTE = Object.freeze({
  chargement: "Vérification des messages non lus du client…",
  erreur: "Messages non lus : lecture impossible pour le moment. Ne concluez pas qu'il n'y a rien à traiter : rechargez la fiche.",
  indisponible: "Alerte des messages pas encore en service : la base n'est pas encore à jour.",
  aucun: "Aucun message non lu du client.",
  titre: (n) => `${pluriel(n, "message non lu", "messages non lus")} du client`,
  anciennete: (duree, date) => `Le plus ancien attend depuis ${duree} (reçu le ${date}).`,
  dansLesTemps: (date) => `Engagement « réponse sous ${ENGAGEMENT_HEURES_OUVREES} h ouvrées » : répondre avant le ${date}.`,
  proche: (date) => `Échéance proche : moins de ${SEUIL_PROCHE_HEURES} h ouvrées pour répondre, avant le ${date} (engagement « réponse sous ${ENGAGEMENT_HEURES_OUVREES} h ouvrées »).`,
  depasse: (date) => `Engagement « réponse sous ${ENGAGEMENT_HEURES_OUVREES} h ouvrées » dépassé depuis le ${date}.`,
  dateIllisible: "Date de réception illisible : échéance non calculable.",
  prevenuConseiller: (nom) => `Notification envoyée à ${nom} (conseiller du client) dans la cloche.`,
  prevenuResponsable: (nom) => `Notification envoyée à ${nom} (responsable d'équipe, faute de conseiller actif) dans la cloche.`,
  personne: "Personne n'a été prévenu : aucun conseiller ni responsable à prévenir. Attribuez un conseiller à la mission du client, ou faites désigner un responsable d'équipe (Réglages Invest → Utilisateurs).",
  erreurNotif: "La notification n'a pas pu être créée (erreur enregistrée sur le message) : prévenez le conseiller directement.",
  anterieur: "Message reçu avant la mise en service de l'alerte : personne n'a été notifié automatiquement.",
  alerteBaseAncienne: "Alerte automatique pas encore en service (base pas à jour) : personne n'a été notifié automatiquement.",
  collegue: "un collaborateur",
});

/**
 * Bandeau de la fiche client.
 * @param {{ lecture: undefined | { data, error }, alerteIndisponible?: boolean, maintenant: number|string|Date,
 *           utilisateurs?: {id,nom}[], baseNonAJour?: (erreur)=>boolean }} p
 *   lecture : réponse de la lecture des messages du client (undefined = chargement).
 *   alerteIndisponible : les colonnes d'alerte n'existent pas encore en base (migration non appliquée).
 * @returns {{ etat: "chargement"|"erreur"|"indisponible"|"aucun"|"non_lus", ton: string, titre: string, lignes: string[],
 *             nonLus: number, echeance: number|null }}
 *   ton : "neutre" | "info" | "proche" | "depasse" | "erreur" | "attention".
 */
export function alerteMessages({ lecture, alerteIndisponible = false, maintenant, utilisateurs = [], baseNonAJour = () => false } = {}) {
  const T = TEXTES_ALERTE;
  const res = (etat, ton, titre, lignes = [], nonLus = 0, echeance = null) => ({ etat, ton, titre, lignes, nonLus, echeance });
  if (lecture === undefined || lecture === null) return res("chargement", "neutre", T.chargement);
  if (lecture.error) return baseNonAJour(lecture.error) ? res("indisponible", "attention", T.indisponible) : res("erreur", "erreur", T.erreur);
  if (!Array.isArray(lecture.data)) return res("erreur", "erreur", T.erreur);
  const nonLus = lecture.data.filter((m) => m && m.auteur === "client" && !m.lu_bureau_le)
    .sort((a, b) => String(a.envoye_le || "").localeCompare(String(b.envoye_le || "")) || String(a.id || "").localeCompare(String(b.id || "")));
  if (nonLus.length === 0) {
    return alerteIndisponible ? res("indisponible", "attention", T.indisponible, [T.aucun]) : res("aucun", "neutre", T.aucun);
  }
  const lignes = [];
  const m = instant(maintenant);
  const premier = instant(nonLus[0].envoye_le);
  let ton = "info", echeance = null;
  if (Number.isNaN(premier) || Number.isNaN(m)) {
    lignes.push(T.dateIllisible); ton = "attention";
  } else {
    lignes.push(T.anciennete(dureeLisible(m - premier), dateHeureParis(premier)));
    echeance = echeanceHeuresOuvrees(premier, ENGAGEMENT_HEURES_OUVREES);
    const restant = ENGAGEMENT_HEURES_OUVREES - heuresOuvreesEntre(premier, m);
    if (m >= echeance) { ton = "depasse"; lignes.push(T.depasse(dateHeureParis(echeance))); }
    else if (restant < SEUIL_PROCHE_HEURES) { ton = "proche"; lignes.push(T.proche(dateHeureParis(echeance))); }
    else lignes.push(T.dansLesTemps(dateHeureParis(echeance)));
  }
  // Qui a été prévenu : trace du message non lu le plus récent (la notification non lue porte la rafale entière).
  const dernier = nonLus[nonLus.length - 1];
  const noms = new Map((Array.isArray(utilisateurs) ? utilisateurs : []).map((u) => [String(u?.id), String(u?.nom || "").trim()]));
  const nom = noms.get(String(dernier.alerte_destinataire_id)) || T.collegue;
  if (alerteIndisponible) { lignes.push(T.alerteBaseAncienne); if (ton === "info") ton = "attention"; }
  else if (dernier.alerte_statut === "notifie" || dernier.alerte_statut === "regroupe") {
    lignes.push(dernier.alerte_destinataire_role === "responsable" ? T.prevenuResponsable(nom) : T.prevenuConseiller(nom));
  } else if (dernier.alerte_statut === "aucun_destinataire") { lignes.push(T.personne); if (ton === "info") ton = "attention"; }
  else if (dernier.alerte_statut === "erreur") { lignes.push(T.erreurNotif); if (ton === "info") ton = "attention"; }
  else lignes.push(T.anterieur);
  return res(alerteIndisponible ? "indisponible" : "non_lus", ton, T.titre(nonLus.length), lignes, nonLus.length, echeance);
}

/** Colonne d'alerte absente (migration de la tâche 13 non appliquée) : on relit le fil sans elle. */
export function colonnesAlerteAbsentes(erreur) {
  if (!erreur) return false;
  const t = `${erreur.message || ""} ${erreur.details || ""} ${erreur.hint || ""}`;
  return (erreur.code === "42703" || erreur.code === "PGRST204" || /does not exist|n'existe pas|schema cache/i.test(t)) && /alerte_/.test(t);
}
