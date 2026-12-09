// ─────────────────────────────────────────────────────────────────────────────
// clientsDonnees — fiches client, collaborateurs (chargés d'affaires) et lien
// chiffrage ↔ chantier (Refonte Opérations, lot 2).
//
// Seul endroit du front qui lit ou écrit public.clients. Toute écriture passe
// par la liste unique des règles (reglesSaisieProgbat.mjs) : une fiche
// incomplète est REFUSÉE, avec la liste de ce qui manque.
//
// Lien chiffrage ↔ chantier : table existante chantier_projets (un chiffrage =
// un logement = au plus un chantier, contrainte de base). C'est aussi ce lien
// que la synchronisation des factures ProGBat utilise en repli.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { controlerFiche, genererCodeClient } from "./reglesSaisieProgbat.js";
import { estCollaborateurProposable } from "./roleChargeAffaires.js";

const COLS_CLIENT = "id, type, nom, prenom, raison_sociale, contact_nom, adresse, adresse_complement, code_postal, ville, pays, email, telephone, code_progbat, progbat_client_id, archive_le, created_at, updated_at";
const CHAMPS_SAISIS = ["type", "nom", "prenom", "raison_sociale", "contact_nom", "adresse", "adresse_complement", "code_postal", "ville", "pays", "email", "telephone"];

export const FICHE_CLIENT_VIDE = Object.freeze({
  type: "", nom: "", prenom: "", raison_sociale: "", contact_nom: "",
  adresse: "", adresse_complement: "", code_postal: "", ville: "", pays: "France",
  email: "", telephone: "",
});

/** Libellé court d'une fiche client (liste déroulante, cartes). */
export function libelleClient(c) {
  if (!c) return "";
  if (c.type === "societe") return [c.raison_sociale, c.contact_nom ? `(${c.contact_nom})` : ""].filter(Boolean).join(" ");
  return [c.nom, c.prenom].filter(Boolean).join(" ");
}

function nettoyer(fiche) {
  const out = {};
  CHAMPS_SAISIS.forEach((k) => { out[k] = fiche?.[k] == null ? "" : String(fiche[k]).trim(); });
  if (out.type === "societe") { out.nom = ""; out.prenom = ""; }
  if (out.type === "particulier") { out.raison_sociale = ""; out.contact_nom = ""; }
  return out;
}

export async function chargerClients() {
  const { data, error } = await supabase.from("clients").select(COLS_CLIENT).is("archive_le", null).order("nom").order("raison_sociale");
  return { clients: data || [], erreur: error?.message || null };
}

/**
 * Crée ou modifie une fiche client. Refus si une règle n'est pas respectée.
 * → { ok, client?, manquants?: [{ libelle, message }], erreur? }
 */
export async function enregistrerClient(fiche, { id = null } = {}) {
  const valeurs = nettoyer(fiche);
  // Fiche reliée à un client ProGBat (lot 4) : l'identifiant ProGBat reste
  // celui de ProGBat ; compléter la fiche locale ne modifie pas ProGBat. Les
  // règles Profero (prénom, e-mail, téléphone) ne s'appliquent pas à un client
  // ProGBat existant (demande de Loris du 07/11) : la liste unique le sait
  // grâce à progbat_client_id.
  const lieProgbat = fiche?.progbat_client_id != null && String(fiche.progbat_client_id).trim() !== "";
  const manquants = controlerFiche("client", { ...valeurs, progbat_client_id: lieProgbat ? String(fiche.progbat_client_id) : null });
  if (manquants.length) return { ok: false, manquants };
  const ligne = lieProgbat ? { ...valeurs } : { ...valeurs, code_progbat: genererCodeClient(valeurs) };
  let res;
  if (id) {
    res = await supabase.from("clients").update(ligne).eq("id", id).select(COLS_CLIENT).single();
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    res = await supabase.from("clients").insert({ ...ligne, cree_par: user?.email || null }).select(COLS_CLIENT).single();
  }
  if (res.error) return { ok: false, erreur: res.error.message };
  return { ok: true, client: res.data };
}

/**
 * Collaborateurs pouvant être chargés d'affaires : comptes actifs, hors
 * ouvriers. La table des comptes n'est lisible en entier que par un
 * administrateur : pour les autres, la liste ne contient que leur propre
 * compte (`complete: false`) — l'écran le dit au lieu de présenter une liste
 * tronquée comme complète.
 */
export async function chargerCollaborateurs() {
  const { data, error } = await supabase.from("utilisateurs").select("id, nom, email, role, actif").order("nom");
  if (error) return { collaborateurs: [], complete: false, erreur: error.message };
  // Lot 6 : règle unique (roleChargeAffaires.mjs) — actifs hors ouvriers, le
  // rôle « Chargé d'affaires » compris.
  const collaborateurs = (data || []).filter(estCollaborateurProposable);
  return { collaborateurs, complete: (data || []).length > 1, erreur: null };
}

export const nomCollaborateur = (u) => (u ? (u.nom || u.email || "") : "");

/** Liens chiffrage → chantier (tous). Map projet_id → chantier_id. */
export async function chargerLiensChiffrage() {
  const { data, error } = await supabase.from("chantier_projets").select("chantier_id, projet_id");
  const parProjet = new Map();
  (data || []).forEach((l) => parProjet.set(l.projet_id, l.chantier_id));
  return { parProjet, erreur: error?.message || null };
}

/** Rattache un chiffrage à son chantier. Refusé s'il l'est déjà ailleurs. */
export async function lierChiffrageChantier(projetId, chantierId) {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from("chantier_projets").insert({
    chantier_id: chantierId, projet_id: projetId,
    cree_par: user?.id || null, cree_par_email: user?.email || null,
  });
  if (!error) return { ok: true };
  return { ok: false, erreur: error.code === "23505" ? "Ce chiffrage est déjà rattaché à un chantier." : error.message };
}

// ─── Passerelles Invest ↔ Rénovation (lot 1) ────────────────────────────────
// Lien facultatif clients.invest_client_id → invest_clients(id). Colonne posée
// par la migration 20261209170000_passerelles_clients_invest.sql. Ces
// fonctions ne sont appelées QUE lorsque l'interrupteur « Passerelles Invest ↔
// Rénovation » est actif (Réglages) : interrupteur coupé, aucune requête ne lit
// ni n'écrit cette colonne, et COLS_CLIENT ne la contient pas (les écrans
// existants fonctionnent même si la migration n'est pas appliquée).
// Seule écriture : la colonne invest_client_id, rien d'autre de la fiche.

/** Fiches Rénovation liées à un client Invest → { clients, erreur }. */
export async function chargerClientsLiesInvest(investClientId) {
  if (!investClientId) return { clients: [], erreur: null };
  const { data, error } = await supabase.from("clients").select(`${COLS_CLIENT}, invest_client_id`)
    .eq("invest_client_id", investClientId).is("archive_le", null).order("nom").order("raison_sociale");
  return { clients: data || [], erreur: error?.message || null };
}

/** Toutes les fiches Rénovation (non archivées) avec leur lien Invest → { clients, erreur }. */
export async function chargerClientsAvecLienInvest() {
  const { data, error } = await supabase.from("clients").select(`${COLS_CLIENT}, invest_client_id`)
    .is("archive_le", null).order("nom").order("raison_sociale");
  return { clients: data || [], erreur: error?.message || null };
}

/** Lien Invest d'une fiche → { investClientId: uuid | null, erreur }. */
export async function chargerLienInvestClient(clientId) {
  if (!clientId) return { investClientId: null, erreur: null };
  const { data, error } = await supabase.from("clients").select("id, invest_client_id").eq("id", clientId).maybeSingle();
  if (error) return { investClientId: null, erreur: error.message };
  return { investClientId: data?.invest_client_id || null, erreur: null };
}

/**
 * Pose (investClientId) ou retire (null) le lien d'une fiche Rénovation vers
 * un client Invest. Écrit UNIQUEMENT la colonne invest_client_id.
 * → { ok, client?, erreur? }
 */
export async function lierClientInvest(clientId, investClientId) {
  if (!clientId) return { ok: false, erreur: "Fiche client Rénovation inconnue." };
  const { data, error } = await supabase.from("clients").update({ invest_client_id: investClientId || null })
    .eq("id", clientId).select(`${COLS_CLIENT}, invest_client_id`).single();
  if (error) return { ok: false, erreur: error.message };
  return { ok: true, client: data };
}
