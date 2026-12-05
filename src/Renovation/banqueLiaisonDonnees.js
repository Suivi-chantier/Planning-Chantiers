// src/Renovation/banqueLiaisonDonnees.js — lectures et écritures Supabase de
// la LIAISON mouvement bancaire ↔ factures / tickets (projet « Banque
// connectée et toutes les factures », tâche 8).
//
// Écrit SEULEMENT dans banque_liens_justificatifs (ajouter un lien, accepter
// un écart, supprimer un lien). Jamais dans les mouvements, les comptes, les
// factures ni les commandes : la liaison ne change aucun chiffre financier.
// Droits : administrateurs actifs (migration *_banque_liens_ecriture_admin.sql) ;
// chacun signe en son nom (lie_par = utilisateur connecté).
// Contrôles et calculs : banqueLiaison.mjs (module pur).
import { supabase } from "../supabase";

const COLONNES_LIENS = "id, qonto_transaction_id, facture_id, commande_id, montant_affecte, ecart_accepte, motif_ecart, lie_par, lie_le";
const COLONNES_FACTURES = "id, nature, type_document, categorie_fg, fournisseur_id, fournisseur_nom, numero, date_facture, date_echeance, montant_ht, montant_ttc, fichiers, photo_url";
const COLONNES_TICKETS = "id, doc_type, remplace_par_id, fournisseur_id, fournisseur_nom, doc_numero, date_doc, montant_ht, montant_ttc, photo_url";
// fichiers / photo_url : document à ouvrir (« Voir le document »), règle de documentPiece.mjs.
const TRANCHE = 1000;
const TRANCHES_MAX = 50;
const message = (error) => error?.message || String(error);

async function toutLire(table, colonnes, filtre = (q) => q, ordre = "id") {
  const out = [];
  for (let i = 0; i < TRANCHES_MAX; i++) {
    const { data, error } = await filtre(supabase.from(table).select(colonnes)).order(ordre).range(i * TRANCHE, (i + 1) * TRANCHE - 1);
    if (error) return { lignes: [], erreur: message(error) };
    out.push(...(data || []));
    if (!data || data.length < TRANCHE) return { lignes: out, erreur: null };
  }
  return { lignes: [], erreur: `plus de ${TRANCHE * TRANCHES_MAX} lignes dans ${table} : lecture arrêtée` };
}

/**
 * Tous les liens. Rend { liens, erreur }. Lecture ratée (droits non encore
 * ouverts, réseau) : `erreur` renseignée — l'écran le dit au lieu d'afficher
 * « non liée » partout.
 */
export async function chargerLiens() {
  const r = await toutLire("banque_liens_justificatifs", COLONNES_LIENS);
  return { liens: r.lignes, erreur: r.erreur };
}

/** Pièces liables : toutes les factures (avoirs écartés par le module) et les tickets de chantier. Rend { factures, commandes, erreur }. */
export async function chargerPieces() {
  const [f, c] = await Promise.all([
    toutLire("factures", COLONNES_FACTURES),
    toutLire("commandes", COLONNES_TICKETS, (q) => q.eq("doc_type", "ticket")),
  ]);
  return { factures: f.lignes, commandes: c.lignes, erreur: f.erreur || c.erreur };
}

/**
 * Mouvements (date, compte) des liens, et noms des comptes — pour afficher
 * « payée le … (compte) » sur une pièce. Rend { mouvements, comptes, erreur }.
 */
export async function chargerMouvementsDesLiens(qontoIds) {
  const ids = [...new Set((qontoIds || []).filter(Boolean))];
  const mouvements = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("transactions_bancaires")
      .select("qonto_transaction_id, compte_id, settled_at, emitted_at, montant, sens")
      .in("qonto_transaction_id", ids.slice(i, i + 200));
    if (error) return { mouvements: [], comptes: [], erreur: message(error) };
    mouvements.push(...(data || []));
  }
  const { data: comptes, error } = await supabase.from("comptes_bancaires").select("id, nom");
  if (error) return { mouvements, comptes: [], erreur: message(error) };
  return { mouvements, comptes: comptes || [], erreur: null };
}

async function utilisateurId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) throw new Error("session expirée : reconnectez-vous");
  return data.user.id;
}

/** Ajoute un lien. ligne : préparée par controlerLien (banqueLiaison.mjs). */
export async function ajouterLien(ligne) {
  const lie_par = await utilisateurId();
  const { error } = await supabase.from("banque_liens_justificatifs").insert({ ...ligne, lie_par, lie_le: new Date().toISOString() });
  if (error) throw new Error(message(error));
}

/** Accepte l'écart restant sur un lien existant (champs préparés par controlerEcartApresCoup). */
export async function accepterEcartLien(id, champs) {
  const lie_par = await utilisateurId();
  const { error } = await supabase.from("banque_liens_justificatifs")
    .update({ ecart_accepte: true, motif_ecart: champs.motif_ecart, lie_par, lie_le: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(message(error));
}

/** Supprime un lien : le mouvement et la pièce retrouvent leur état sans ce paiement. */
export async function supprimerLien(id) {
  const { error } = await supabase.from("banque_liens_justificatifs").delete().eq("id", id);
  if (error) throw new Error(message(error));
}

/**
 * Relit UNE pièce juste enregistrée (Scanner un document, proposition de
 * paiement bancaire) avec les mêmes colonnes que chargerPieces.
 * type : "facture" (table factures) ou "commande" (ticket de chantier).
 * Rend { row, erreur }.
 */
export async function chargerPiece(type, id) {
  const commande = type === "commande";
  const { data, error } = await supabase.from(commande ? "commandes" : "factures")
    .select(commande ? COLONNES_TICKETS : COLONNES_FACTURES).eq("id", id).maybeSingle();
  if (error) return { row: null, erreur: message(error) };
  if (!data) return { row: null, erreur: "pièce introuvable après l'enregistrement" };
  return { row: data, erreur: null };
}
