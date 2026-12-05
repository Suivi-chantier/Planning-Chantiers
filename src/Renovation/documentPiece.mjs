// ─────────────────────────────────────────────────────────────────────────────
// documentPiece — quel document (PDF ou photo) ouvrir pour une pièce d'achat :
// facture de chantier, facture ou ticket de frais généraux (table factures),
// ticket de chantier ou autre document scanné (table commandes).
//
// Une seule règle, partagée par « Scanner un document » (fiche de consultation
// d'une facture, mention « Facturé ») et par la page Banque (pièces liées et
// pièces candidates du panneau de liaison) :
//   1. la pièce a des pages archivées (`fichiers`, bucket PRIVÉ
//      factures-privees) → lien signé de 15 minutes, page par page ;
//   2. sinon elle a une photo (`photo_url`, bucket photos, lien public déjà
//      écrit par la saisie) → ce lien ;
//   3. sinon : « aucun document archivé » — jamais un bouton qui ouvre une
//      page vide.
// Le justificatif déposé dans Qonto n'est PAS concerné (JustificatifsQonto).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : documentPiece.js ; ouverture (lien signé) :
// documentPieceDonnees.js. Vérifié par scripts/verif-banque-liaison.mjs
// (données fictives).
// ─────────────────────────────────────────────────────────────────────────────

export const BUCKET_DOCUMENTS_PRIVES = "factures-privees";
export const DUREE_LIEN_SIGNE_S = 900;

export const MODES_DOCUMENT = Object.freeze({
  ARCHIVE: "archive", // pages dans le bucket privé (lien signé)
  PHOTO: "photo", // photo déjà publiée (photo_url)
  AUCUN: "aucun",
});

export const LIBELLE_AUCUN_DOCUMENT = "Aucun document archivé";

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const estUrlWeb = (v) => /^https?:\/\//i.test(texte(v));

/**
 * Document d'une pièce, à partir de sa ligne lue (factures ou commandes).
 * @param {{ fichiers?: string[], photo_url?: string }} ligne
 * @returns {{ mode, pages: Array<{ chemin?: string, url?: string }> }}
 */
export function documentDePiece(ligne = {}) {
  const chemins = (Array.isArray(ligne?.fichiers) ? ligne.fichiers : []).map(texte).filter(Boolean);
  if (chemins.length) return { mode: MODES_DOCUMENT.ARCHIVE, pages: chemins.map((chemin) => ({ chemin })) };
  if (estUrlWeb(ligne?.photo_url)) return { mode: MODES_DOCUMENT.PHOTO, pages: [{ url: texte(ligne.photo_url) }] };
  return { mode: MODES_DOCUMENT.AUCUN, pages: [] };
}

/** La pièce a-t-elle un document à ouvrir ? */
export const aUnDocument = (doc) => !!doc && Array.isArray(doc.pages) && doc.pages.length > 0;

/** Libellé du bouton d'une page : « Voir le document », ou « Voir la page 2 » quand il y en a plusieurs. */
export function libelleBoutonDocument(doc, i = 0) {
  if (!aUnDocument(doc)) return LIBELLE_AUCUN_DOCUMENT;
  return doc.pages.length > 1 ? `Voir la page ${i + 1}` : "Voir le document";
}
