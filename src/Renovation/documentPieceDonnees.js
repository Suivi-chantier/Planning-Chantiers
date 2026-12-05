// src/Renovation/documentPieceDonnees.js — ouverture du document d'une pièce
// d'achat (PDF ou photo), MÊME mécanisme pour « Scanner un document » et la
// page Banque. Quel document : documentPiece.mjs (module pur).
//   - page archivée : lien signé de 15 minutes du bucket privé factures-privees
//     (droits de lecture inchangés : ceux du bucket) ;
//   - photo : le lien déjà écrit (photo_url).
// Lecture seule : aucune écriture en base ni dans le stockage.
import { supabase } from "../supabase";
import { BUCKET_DOCUMENTS_PRIVES, DUREE_LIEN_SIGNE_S } from "./documentPiece.js";

/**
 * Ouvre la page `i` du document dans un nouvel onglet.
 * Rend {} si l'ouverture est lancée, sinon { erreur } (message à afficher).
 */
export async function ouvrirDocumentPiece(doc, i = 0) {
  const page = doc?.pages?.[i];
  if (!page) return { erreur: "Aucun document archivé pour cette pièce." };
  if (page.url) { window.open(page.url, "_blank", "noopener"); return {}; }
  const { data, error } = await supabase.storage.from(BUCKET_DOCUMENTS_PRIVES).createSignedUrl(page.chemin, DUREE_LIEN_SIGNE_S);
  if (error || !data?.signedUrl) return { erreur: "Document introuvable : " + (error?.message || "fichier absent") };
  window.open(data.signedUrl, "_blank", "noopener");
  return {};
}
