// src/Invest/consultationUrgence.mjs — Règles de la consultation d'urgence
// (tâche 3b du projet docs/projets/crm-rigueur-commerciaux.md).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre ; l'écran (ConsultationUrgence.jsx) lit et écrit.
//
// Pendant le blocage de la partie Invest, un commercial peut ouvrir UNE fiche
// (prospect ou client) en lecture seule, avec un motif court obligatoire.
// Chaque consultation est d'abord inscrite au journal
// (table invest_consultations_urgence) : si l'inscription échoue, la fiche
// n'est PAS affichée (une consultation non notée serait une porte de sortie
// invisible pour la direction).

/** Table du journal des consultations d'urgence. */
export const TABLE_CONSULTATIONS = "invest_consultations_urgence";

export const MOTIF_MIN = 5;
export const MOTIF_MAX = 200;

/** Motif court obligatoire (5 à 200 caractères utiles). */
export function validerMotifConsultation(motif) {
  const m = String(motif || "").replace(/\s+/g, " ").trim();
  if (m.length < MOTIF_MIN) return { ok: false, erreur: `Indique en quelques mots pourquoi tu dois consulter cette fiche maintenant (${MOTIF_MIN} caractères minimum).` };
  if (m.length > MOTIF_MAX) return { ok: false, erreur: `Motif trop long : ${MOTIF_MAX} caractères maximum.` };
  return { ok: true, erreur: null, motif: m };
}

function nomPersonne(l) {
  const n = [l?.prenom, l?.nom].map((x) => String(x || "").trim()).filter(Boolean).join(" ");
  return n || String(l?.societe || "").trim() || "(sans nom)";
}

function cleRecherche(v) {
  return String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Fiches proposées à la recherche : prospects (non supprimés) et clients du
 * CRM, filtrés par nom, téléphone ou e-mail. Au plus `limite` résultats ;
 * rien tant que la recherche fait moins de 2 caractères.
 */
export function rechercherFiches({ prospects = [], clients = [], texte = "", limite = 12 } = {}) {
  const q = cleRecherche(texte);
  if (q.length < 2) return [];
  const qTel = q.replace(/[^0-9]/g, "");
  const toutes = [
    ...(prospects || []).filter((p) => p && p.id && p.is_deleted !== true).map((p) => ({ type: "prospect", id: p.id, nom: nomPersonne(p), detail: [p.telephone, p.email].filter(Boolean).join(" · "), brut: p })),
    ...(clients || []).filter((c) => c && c.id).map((c) => ({ type: "client", id: c.id, nom: nomPersonne(c), detail: [c.telephone, c.email].filter(Boolean).join(" · "), brut: c })),
  ];
  const res = toutes.filter((f) => {
    const b = f.brut;
    if (cleRecherche(`${b.prenom || ""} ${b.nom || ""} ${b.societe || ""}`).includes(q)) return true;
    if (cleRecherche(`${b.nom || ""} ${b.prenom || ""}`).includes(q)) return true;
    if (cleRecherche(b.email).includes(q)) return true;
    return qTel.length >= 4 && String(b.telephone || "").replace(/[^0-9]/g, "").includes(qTel);
  });
  res.sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.type.localeCompare(b.type) || String(a.id).localeCompare(String(b.id)));
  return res.slice(0, limite).map(({ brut, ...f }) => f);
}

/** Ligne à inscrire au journal (l'auteur est fixé par la base : auth.email()). */
export function ligneJournalConsultation({ fiche, motif, auteurNom } = {}) {
  return {
    fiche_type: fiche?.type,
    fiche_id: fiche?.id,
    fiche_nom: String(fiche?.nom || "").slice(0, 200),
    motif: String(motif || "").replace(/\s+/g, " ").trim(),
    auteur_nom: String(auteurNom || "").trim().slice(0, 200) || null,
  };
}

/**
 * Résultat de l'inscription au journal. La fiche ne s'ouvre que si ok.
 *   indisponible : la table n'existe pas encore (migration pas appliquée).
 */
export function resultatJournalConsultation(error) {
  if (!error) return { ok: true, indisponible: false, message: "" };
  const code = String(error.code || "");
  const texte = String(error.message || "");
  if (code === "42P01" || code === "PGRST205" || code === "PGRST204" || /does not exist|schema cache|n'existe pas/i.test(texte)) {
    return { ok: false, indisponible: true, message: "La consultation d'urgence n'est pas encore installée (le journal des consultations n'existe pas encore). Préviens Matthieu : aucune fiche ne peut être ouverte sans être notée." };
  }
  if (code === "42501" || /row-level security|permission denied/i.test(texte)) {
    return { ok: false, indisponible: false, message: "Consultation refusée : ton compte n'est pas autorisé à noter une consultation d'urgence. Préviens Matthieu." };
  }
  return { ok: false, indisponible: false, message: `La consultation n'a pas pu être notée (${texte || "erreur inconnue"}) : la fiche n'est pas ouverte. Réessaie.` };
}

function valeur(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return "";
  return String(v).trim();
}

function dateCourte(v) {
  const s = valeur(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return valeur(v);
  const [a, m, j] = s.split("-");
  return `${j}/${m}/${a}`;
}

const CHAMPS_PROSPECT = [
  ["telephone", "Téléphone"], ["email", "E-mail"], ["societe", "Société"], ["ville", "Ville"],
  ["statut", "Étape"], ["responsable", "Conseiller"], ["source", "Source"],
  ["prochaine_action", "Prochaine action"], ["date_prochaine_action", "Prévue le", dateCourte],
  ["date_rdv", "RDV le", dateCourte], ["heure_rdv", "Heure du RDV"], ["lieu_rdv", "Lieu du RDV"],
  ["objectif", "Objectif"], ["budget_global", "Budget"], ["zone_recherche", "Zone de recherche"],
  ["besoins", "Besoins"], ["objections", "Objections"], ["compte_rendu_rdv", "Compte rendu de RDV"],
  ["commentaire", "Commentaire"],
];

const CHAMPS_CLIENT = [
  ["telephone", "Téléphone"], ["email", "E-mail"], ["conseiller", "Conseiller"], ["source", "Source"],
  ["statut", "Statut"], ["etape", "Étape"], ["budget", "Budget"],
  ["prochaine_action", "Prochaine action"], ["date_prochaine_action", "Prévue le", dateCourte],
  ["date_signature", "Signé le", dateCourte], ["notes_rapides", "Notes"],
];

/**
 * Fiche à afficher en lecture seule : titre et champs renseignés (les champs
 * vides ne sont pas listés ; aucune valeur n'est inventée).
 */
export function ficheEnLecture(type, ligne) {
  if (!ligne) return { titre: "", champs: [] };
  const champs = (type === "client" ? CHAMPS_CLIENT : CHAMPS_PROSPECT)
    .map(([cle, label, f]) => ({ label, valeur: f ? f(ligne[cle]) : valeur(ligne[cle]) }))
    .filter((c) => c.valeur);
  return { titre: nomPersonne(ligne), type: type === "client" ? "Client (CRM)" : "Prospect", champs };
}
