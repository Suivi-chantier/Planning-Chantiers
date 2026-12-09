// ─────────────────────────────────────────────────────────────────────────────
// transmissionDonnees — lectures du projet « Passerelles Invest ↔ Rénovation »,
// lot 2 (transmission d'un bien Invest à la Rénovation). Les règles sont dans
// passerellesTransmission.mjs et passerellesNotificationsV1.mjs (purs) ; ce
// fichier ne fait que lire, et demander la notification au serveur.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { chargerLiensInvestOperations } from "../Renovation/chantiersDonnees.js";

// ═════════════════════════════════════════════════════════════════════════════
// Lot 2 : transmission d'un bien Invest à la Rénovation.
// Garde-fous :
//   - opérations : lecture et écriture UNIQUEMENT par src/Renovation/chantiersDonnees.js
//     (creerOperation, chargerOperations, chargerLiensInvestOperations,
//     poserLienInvestOperation, archiverOperation) ; aucun chantier touché ;
//   - Invest en lecture seule (biens, propositions, suivi d'acquisition,
//     clients) ;
//   - notification : Edge Function send-push, mode « transmission_invest » ;
//     c'est le SERVEUR qui désigne le destinataire.
// ═════════════════════════════════════════════════════════════════════════════

/** Lien existant de ce bien (opération déjà transmise) → { lien, erreur, code }. */
export async function lireLienDuBien(bienId) {
  const r = await chargerLiensInvestOperations({ bienId });
  return { lien: r.liens[0] || null, erreur: r.erreur, code: r.code };
}

/** Propositions du bien avec leur client (étape 1) → { propositions, erreur }. */
export async function chargerPropositionsDuBien(bienId) {
  const { data, error } = await supabase.from("invest_propositions")
    .select("id, client_id, statut, date_proposition, client:invest_clients(id, nom, prenom, email, telephone, conseiller)")
    .eq("bien_id", bienId);
  return { propositions: data || [], erreur: error?.message || null };
}

/** Client Invest (acquéreur) → { client, lisible, erreur }. Illisible sans page Invest : zéro ligne, sans erreur. */
export async function lireClientInvest(id) {
  if (!id) return { client: null, lisible: false, erreur: null };
  const { data, error } = await supabase.from("invest_clients").select("id, nom, prenom, email, telephone, conseiller").eq("id", id).maybeSingle();
  return { client: data || null, lisible: !!data, erreur: error?.message || null };
}

/**
 * Données Invest du bloc « Provenance Invest » (lecture seule). Pour un
 * utilisateur sans page Invest, la base renvoie zéro ligne : bien = null,
 * bloc dégradé, sans erreur affichée.
 */
export async function chargerProvenanceInvest(lien) {
  if (!lien?.invest_bien_id) return { bien: null, acquisition: null, acquisitionLisible: false, acquereur: null, erreur: null };
  const [rb, ra, rc] = await Promise.all([
    supabase.from("invest_biens").select("id, adresse, code_postal, ville, statut, archive_le, prix_travaux, surface, photo_url, lien_annonce, lien_drive, conseiller_profero, visite_data").eq("id", lien.invest_bien_id).maybeSingle(),
    supabase.from("invest_dossier_acquisitions").select("id, bien_id, offre_acceptee_le, compromis_signe_le, signature_prevue_le, cles_remises_le, mise_location_le, updated_at").eq("bien_id", lien.invest_bien_id).order("updated_at", { ascending: false }).limit(1),
    lien.invest_client_id ? supabase.from("invest_clients").select("id, nom, prenom").eq("id", lien.invest_client_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    bien: rb.error ? null : rb.data || null,
    acquisition: ra.error ? null : (ra.data || [])[0] || null,
    // Suivi d'acquisition réservé à la page CRM : erreur = « non lisible », jamais « non renseignée ».
    acquisitionLisible: !ra.error,
    acquereur: rc?.error ? null : rc?.data || null,
    erreur: rb.error?.message || null,
  };
}

/**
 * Demande la notification « nouveau bien transmis » (Q1) au serveur.
 * → { reponse, erreur }. Edge Function pas encore redéployée : erreur
 * « Mode d'envoi inconnu » → message lisible (passerellesNotifications).
 */
export async function demanderNotificationTransmission(operationId) {
  try {
    const { data, error } = await supabase.functions.invoke("send-push", { method: "POST", body: { mode: "transmission_invest", operation_id: operationId } });
    if (error) {
      let detail = error.message || String(error);
      try { const corps = await error.context?.json?.(); if (corps?.error) detail = corps.error; } catch { /* corps illisible */ }
      return { reponse: null, erreur: detail };
    }
    return { reponse: data || null, erreur: null };
  } catch (e) {
    return { reponse: null, erreur: e?.message || String(e) };
  }
}

/** Utilisateurs (Réglages, admin) pour le choix du responsable des transmissions. */
export async function chargerUtilisateursPourResponsable() {
  const { data, error } = await supabase.from("utilisateurs").select("id, nom, email, role, actif, branches").order("nom");
  return { utilisateurs: data || [], erreur: error?.message || null };
}

/**
 * Hook : liens Invest des opérations (badge, bloc Provenance). `actif` faux
 * → AUCUNE requête (interrupteur coupé = application identique).
 * → { parOperation: Map, erreur, charge, recharger }
 */
export function useLiensInvestOperations(actif) {
  const [etat, setEtat] = useState({ parOperation: new Map(), erreur: null, charge: false });
  const [rev, setRev] = useState(0);
  useEffect(() => {
    if (!actif) { setEtat({ parOperation: new Map(), erreur: null, charge: false }); return undefined; }
    let vivant = true;
    chargerLiensInvestOperations().then((r) => {
      if (!vivant) return;
      setEtat({ parOperation: new Map(r.liens.map((l) => [String(l.id), l])), erreur: r.erreur, charge: true });
    });
    return () => { vivant = false; };
  }, [actif, rev]);
  return { ...etat, recharger: () => setRev((x) => x + 1) };
}
