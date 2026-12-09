// src/Invest/actionBien.mjs — « Quelle est la prochaine action sur ce bien ? »
// (projet refonte-invest-audit, tâche 3).
//
// Module pur : aucun accès base, aucune horloge (le jour arrive en paramètre).
// À partir du statut réel du bien (liste de Biens.jsx et valeurs écrites par le
// tableau de bord) et de son échéance, il donne UNE phrase d'action précise.
// Quand il n'y a pas d'action pertinente (bien abandonné, vendu, statut que
// l'on ne connaît pas), il le dit honnêtement au lieu d'inventer une action :
// `pertinente` vaut alors false et le libellé le précise.

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").trim();

// Chaque ligne : statuts (normalisés) → action normale, et action si l'échéance est dépassée.
const REGLES = [
  { statuts: ["a analyser", "nouveau", "analyse"], action: "Lancer l'analyse du bien" },
  { statuts: ["a trier"], action: "Trier le bien : le garder ou l'écarter" },
  { statuts: ["agent contacte"], action: "Obtenir la réponse de l'agent", enRetard: "Relancer l'agent : toujours pas de réponse" },
  { statuts: ["a visiter"], action: "Programmer la visite du bien" },
  { statuts: ["visite programmee"], action: "Faire la visite du bien", enRetard: "Refixer la visite : la date est dépassée" },
  { statuts: ["visite"], action: "Décider après la visite : faire une offre ou abandonner" },
  { statuts: ["a relancer"], action: "Relancer l'agent ou le vendeur" },
  { statuts: ["offre a faire"], action: "Envoyer l'offre au vendeur" },
  { statuts: ["offre envoyee"], action: "Obtenir la réponse du vendeur sur l'offre", enRetard: "Relancer le vendeur : pas de réponse sur l'offre" },
  { statuts: ["offre refusee"], action: "Décider : nouvelle offre ou abandon du bien" },
  { statuts: ["offre acceptee"], action: "Lancer l'acquisition : compromis et financement" },
  { statuts: ["en cours d'acquisition"], action: "Suivre l'avancement de l'acquisition (notaire, banque)" },
  { statuts: ["propose a un client", "propose a client"], action: "Obtenir la réponse du client sur la proposition", enRetard: "Relancer le client : pas de réponse sur la proposition" },
  { statuts: ["a matcher"], action: "Chercher un client compatible avec ce bien" },
];
const SANS_ACTION = {
  "abandonne": "Aucune action : bien abandonné",
  "archive": "Aucune action : bien archivé",
  "refuse": "Aucune action : bien refusé",
  "termine": "Aucune action : dossier du bien terminé",
  "vendu": "Aucune action : bien vendu",
  "perdu": "Aucune action : bien perdu",
};

const jourValide = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));

// → { texte, pertinente }
export function actionPourBien({ statut, echeance, jour } = {}) {
  const s = norm(statut);
  if (!s || s.includes("non renseign")) return { texte: "Renseigner le statut du bien", pertinente: true };
  if (SANS_ACTION[s]) return { texte: SANS_ACTION[s], pertinente: false };
  const regle = REGLES.find((r) => r.statuts.includes(s));
  if (!regle) return { texte: `Aucune action proposée pour le statut « ${String(statut).trim()} » : à vérifier sur la fiche`, pertinente: false };
  const depassee = jourValide(echeance) && jourValide(jour) && String(echeance).slice(0, 10) < String(jour).slice(0, 10);
  return { texte: depassee && regle.enRetard ? regle.enRetard : regle.action, pertinente: true };
}

// ─── Passerelles Invest ↔ Rénovation, lot 2 ─────────────────────────────────
// Règles de statut écrites UNE fois ici (le statut du bien est un texte libre
// écrit à plusieurs endroits : formulaire, visite terrain, tableau de bord).

/** Statuts (normalisés) qui permettent de transmettre le bien à la Rénovation. */
export const STATUTS_TRANSMISSIBLES = Object.freeze(["offre acceptee", "en cours d'acquisition"]);

/** Le bien peut-il être transmis à la Rénovation ? « Offre acceptée » ou « En cours d'acquisition ». */
export function bienTransmissible(statut) {
  return STATUTS_TRANSMISSIBLES.includes(norm(statut));
}

/**
 * Le bien est-il abandonné côté Invest ? (décision Q3 de François)
 *  - statut « Abandonné » → motif « abandonne » ;
 *  - statut « Offre refusée » → motif « offre_refusee » ;
 *  - bien archivé dans le Stock de biens (archive_le, ou statut « Archivé »
 *    écrit par le tableau de bord) → motif « archive ». L'archivage a été
 *    livré pour « les biens abandonnés ou qui ne sont plus d'actualité »
 *    (journal des mises à jour du 09/12/2026) : il est traité comme un abandon.
 * → { abandonne, motif, libelle }
 */
export function abandonBien(bien) {
  const s = norm(bien?.statut);
  if (s === "abandonne") return { abandonne: true, motif: "abandonne", libelle: "statut « Abandonné »" };
  if (s === "offre refusee") return { abandonne: true, motif: "offre_refusee", libelle: "offre refusée" };
  if (s === "archive" || (bien?.archive_le != null && String(bien.archive_le).trim() !== "")) {
    return { abandonne: true, motif: "archive", libelle: "bien archivé dans le Stock de biens" };
  }
  return { abandonne: false, motif: null, libelle: "" };
}
