// src/Invest/decisionBien.mjs — ce qu'une décision écrit sur un bien
// (projet statuts-biens-avis, tâche 2).
//
// Module pur : aucun accès base, aucune horloge (l'instant arrive en
// paramètre), aucun effet de bord. Façade front : decisionBien.js.
//
// Règle du projet : le statut d'un bien est l'AVIS du conseiller, et
// l'application ne le change jamais seule. Une décision du tableau de bord
// n'écrit donc plus `statut` :
//   - « Archiver » archive le bien (`archive_le`, même écriture que le bouton
//     « Archiver » du Stock de biens) ;
//   - les autres décisions écrivent la relance (`date_relance`), le conseiller
//     (`conseiller_profero`) et la prochaine action (`statut_relance`, la
//     colonne « Prochaine action » déjà écrite par la visite terrain).

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Champs écrits pour archiver (archiver = true) ou désarchiver un bien. */
export function champsArchivageBien({ archiver = true, maintenant } = {}) {
  if (archiver && !maintenant) throw new Error("Archivage : l'instant d'archivage est obligatoire.");
  return { archive_le: archiver ? maintenant : null };
}

/** La décision demande-t-elle d'archiver le bien ? (« Archiver », réponse « Abandonner »). */
export function decisionArchiveBien(decision) {
  return norm(decision).includes("archiver");
}

/**
 * Champs écrits sur `invest_biens` par une décision du tableau de bord.
 * `d` : { decision, responsable, next_action, due_date }. Jamais `statut`.
 */
export function champsDecisionBien(d = {}, { maintenant } = {}) {
  if (decisionArchiveBien(d.decision)) return champsArchivageBien({ archiver: true, maintenant });
  return {
    date_relance: d.due_date || null,
    conseiller_profero: d.responsable || null,
    statut_relance: String(d.next_action || "").trim() || null,
  };
}
