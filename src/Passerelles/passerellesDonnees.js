// ─────────────────────────────────────────────────────────────────────────────
// passerellesDonnees — lectures et écritures du projet « Passerelles Invest ↔
// Rénovation », lot 1. Les règles sont dans passerellesInvestRenovation.mjs
// (pur) ; ce fichier ne fait que lire et écrire.
//
// Garde-fous :
//   - la table clients n'est lue ou écrite QUE par
//     src/Renovation/clientsDonnees.js (seul module autorisé) ;
//   - opérations et chantiers : LECTURE seule ;
//   - côté Invest : lecture de invest_clients (conseiller), lecture des
//     prospects et clients pour les doublons, et une seule écriture : la
//     création d'un prospect par « Proposer à Invest » ;
//   - aucune policy, aucune fonction de base modifiée : la question « peut-il
//     créer un prospect ? » est posée à la fonction existante
//     invest_peut_voir() (celle qu'utilisent les policies de invest_prospects).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { CLE_PASSERELLES, lireInterrupteurPasserelles, valeurInterrupteurPasserelles, passerellesVisiblesPour, estAdminProfil, prospectDepuisClientRenovation, prospectVientDuClient } from "./passerellesInvestRenovation.js";
import { chercherDoublon, messageDoublon } from "../Invest/prospectsUnifies.mjs";

// ─── Interrupteur ────────────────────────────────────────────────────────────
let enCours = null; // une seule lecture partagée par les écrans ouverts

/** Interrupteur → { reglages, brut, erreur }. Illisible ou absent = coupé. */
export function chargerInterrupteurPasserelles({ forcer = false } = {}) {
  if (!enCours || forcer) {
    enCours = supabase.from("planning_config").select("value").eq("key", CLE_PASSERELLES).maybeSingle()
      .then(({ data, error }) => (error
        ? { reglages: lireInterrupteurPasserelles(null), brut: null, erreur: error.message }
        : { reglages: lireInterrupteurPasserelles(data?.value), brut: data?.value || null, erreur: null }))
      .catch((e) => ({ reglages: lireInterrupteurPasserelles(null), brut: null, erreur: e?.message || String(e) }));
  }
  return enCours;
}

/**
 * Profil de l'utilisateur connecté (sa propre ligne de utilisateurs, toujours
 * lisible). Lu seulement en position « Admins seulement » quand l'écran n'a
 * pas le profil sous la main (fiche client Rénovation).
 */
let profilEnCours = null;
function chargerMonProfil() {
  if (!profilEnCours) {
    profilEnCours = supabase.auth.getUser()
      .then(({ data }) => (data?.user?.email ? supabase.from("utilisateurs").select("role").eq("email", data.user.email).maybeSingle() : { data: null }))
      .then((r) => r?.data || null)
      .catch(() => null);
  }
  return profilEnCours;
}

/**
 * Hook : true seulement quand l'interrupteur est lu ET ouvert à cet
 * utilisateur (« Tout le monde », ou « Admins seulement » et l'utilisateur est
 * admin : rôle admin du profil, notion déjà en place). `profil` : profil
 * courant s'il est connu ; sinon il est relu, et seulement en position
 * « Admins seulement ». Coupé : aucune autre requête que l'interrupteur.
 */
export function usePasserellesActives(profil = null) {
  const [actif, setActif] = useState(false);
  const role = profil?.role ?? null;
  useEffect(() => {
    let vivant = true;
    chargerInterrupteurPasserelles().then(async (r) => {
      if (!vivant) return;
      if (r.reglages.mode !== "admin") { setActif(passerellesVisiblesPour(r.reglages, { estAdmin: false })); return; }
      const p = role != null ? { role } : await chargerMonProfil();
      if (vivant) setActif(passerellesVisiblesPour(r.reglages, { estAdmin: estAdminProfil(p) }));
    });
    return () => { vivant = false; };
  }, [role]);
  return actif;
}

export async function enregistrerInterrupteurPasserelles({ mode, responsableTransmissionsId = null, auteur = "" }) {
  const le = new Date().toISOString();
  const value = valeurInterrupteurPasserelles({ mode, responsableTransmissionsId, auteur, le });
  const { error } = await supabase.from("planning_config")
    .upsert({ key: CLE_PASSERELLES, value, updated_at: le }, { onConflict: "key" });
  enCours = null; // relecture au prochain écran ouvert
  return error ? { ok: false, erreur: error.message } : { ok: true, reglages: lireInterrupteurPasserelles(value), brut: value };
}

// ─── Rénovation : opérations et chantiers (lecture seule) ───────────────────
const COLS_OP = "id, nom, adresse, client_id, archive_le";
const COLS_CH = "id, nom, statut, operation_id, client_id, archive_le";

/**
 * Opérations et chantiers où apparaissent ces clients Rénovation (client de
 * l'opération ou client propre d'un chantier) → { operations, chantiers, erreur }.
 */
export async function chargerOperationsDesClients(clientIds) {
  const ids = [...new Set((clientIds || []).filter(Boolean).map(String))];
  if (!ids.length) return { operations: [], chantiers: [], erreur: null };
  const [ro, rc] = await Promise.all([
    supabase.from("operations").select(COLS_OP).in("client_id", ids).is("archive_le", null),
    supabase.from("chantiers").select("operation_id").in("client_id", ids).is("archive_le", null),
  ]);
  if (ro.error || rc.error) return { operations: [], chantiers: [], erreur: (ro.error || rc.error).message };
  const opIds = [...new Set([...(ro.data || []).map((o) => o.id), ...(rc.data || []).map((c) => c.operation_id)].filter(Boolean).map(String))];
  if (!opIds.length) return { operations: [], chantiers: [], erreur: null };
  const manquantes = opIds.filter((id) => !(ro.data || []).some((o) => String(o.id) === id));
  const [rm, rch] = await Promise.all([
    manquantes.length ? supabase.from("operations").select(COLS_OP).in("id", manquantes).is("archive_le", null) : Promise.resolve({ data: [] }),
    supabase.from("chantiers").select(COLS_CH).in("operation_id", opIds).is("archive_le", null),
  ]);
  if (rm.error || rch.error) return { operations: [], chantiers: [], erreur: (rm.error || rch.error).message };
  return { operations: [...(ro.data || []), ...(rm.data || [])], chantiers: rch.data || [], erreur: null };
}

// ─── Invest ─────────────────────────────────────────────────────────────────
/**
 * Conseiller du client Invest lié. invest_clients n'est lisible que par les
 * utilisateurs qui ont des pages Invest : pour les autres, la base renvoie
 * zéro ligne (sans erreur) → { lisible: false }. Jamais d'erreur affichée
 * comme un « pas de conseiller ».
 */
export async function lireClientInvestLie(investClientId) {
  if (!investClientId) return { lisible: false, client: null, erreur: null };
  const { data, error } = await supabase.from("invest_clients").select("id, nom, prenom, conseiller").eq("id", investClientId).maybeSingle();
  if (error) return { lisible: false, client: null, erreur: error.message };
  return { lisible: !!data, client: data || null, erreur: null };
}

/**
 * L'utilisateur peut-il créer un prospect Invest ? Même question que la
 * policy d'ajout de invest_prospects (pages Prospection ou CRM).
 */
export async function peutCreerProspectInvest() {
  const [rp, rc] = await Promise.all([
    supabase.rpc("invest_peut_voir", { page: "prospection" }),
    supabase.rpc("invest_peut_voir", { page: "crm" }),
  ]);
  return rp.data === true || rc.data === true;
}

/**
 * Vérifications avant « Proposer à Invest » → { erreur?, dejaPropose?, doublon?, message }.
 * Doublons cherchés parmi les prospects ET les clients Invest (règle
 * existante chercherDoublon), plus un prospect déjà créé depuis cette fiche.
 */
export async function verifierAvantProposition(clientRenovation, { auteur = "" } = {}) {
  let qui = auteur;
  if (!qui) { try { const { data: { user } } = await supabase.auth.getUser(); qui = user?.email || ""; } catch { /* auteur inconnu : « Profero » */ } }
  const payload = prospectDepuisClientRenovation(clientRenovation, { auteur: qui });
  const [rp, rc] = await Promise.all([
    supabase.from("invest_prospects").select("id,nom,prenom,email,telephone,statut,converted_client_id,is_deleted,donnees,created_at").eq("is_deleted", false),
    supabase.from("invest_clients").select("id,nom,prenom,email,telephone,statut"),
  ]);
  if (rp.error || rc.error) return { erreur: (rp.error || rc.error).message, payload };
  const deja = (rp.data || []).find((p) => prospectVientDuClient(p, clientRenovation?.id));
  if (deja) return { payload, dejaPropose: deja, message: `Cette fiche a déjà été proposée à Invest${deja.created_at ? ` le ${String(deja.created_at).slice(0, 10).split("-").reverse().join("/")}` : ""} : le prospect existe dans Prospection.` };
  const doublon = chercherDoublon(payload, { prospects: rp.data || [], clients: rc.data || [] });
  return { payload, doublon, message: doublon ? messageDoublon(doublon) : "" };
}

/** Crée le prospect (sans responsable : colonne « À attribuer »). → { ok, prospect?, erreur? } */
export async function creerProspectDepuisClient(payload) {
  const { data, error } = await supabase.from("invest_prospects").insert(payload).select("id").single();
  return error ? { ok: false, erreur: error.message } : { ok: true, prospect: data };
}
