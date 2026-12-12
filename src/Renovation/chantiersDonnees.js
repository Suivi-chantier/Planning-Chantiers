// ─────────────────────────────────────────────────────────────────────────────
// chantiersDonnees — lecture et écriture des opérations et des chantiers dans
// leurs tables (Refonte Opérations, lot 1). SEUL endroit du front qui lit ou
// écrit public.chantiers / public.operations.
//
// Lecture : tables, triées comme l'ancien bloc. Repli en lecture seule sur le
// bloc planning_config (tenu à jour par la base, voir la migration
// 20261106045027) si les tables ne répondent pas : l'écran reste juste, et
// l'erreur est journalisée.
//
// Écriture : LIGNE PAR LIGNE. On compare la liste voulue au dernier état connu
// du serveur (calculerEcritures, module pur) et on n'envoie que ce qui change.
// Modifier un chantier ne réécrit plus les autres. Les écritures passent dans
// une file : deux enregistrements rapprochés partent dans l'ordre.
// Aucune suppression : « supprimer » = archiver (archive_le), récupérable.
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from "../supabase";
import { marquerEcritureConfig, estEchoConfigLocal } from "../configSync";
import {
  calculerEcritures, depuisLigneChantier, depuisLigneOperation, trierLignes, COLONNES_LECTURE_CHANTIERS,
} from "./chantiersTables.js";
import { copieAdresseCarte } from "./avenants.js";

// Lot 2 : client, chargé d'affaires et perte (colonnes facultatives). La liste
// vit dans chantiersTables.mjs (aussi lue par le serveur : mail récap du
// vendredi, tâche 15 du projet organisation-par-jour).
const COLS_CHANTIER = COLONNES_LECTURE_CHANTIERS;
const COLS_OPERATION = "id, nom, adresse, couleur, ordre, donnees, creee_automatiquement, archive_le, created_at, client_id, charge_affaires_id, charge_affaires_nom";
// Clés d'anti-écho (configSync) : nos propres écritures reviennent en temps
// réel quelques centaines de ms plus tard, on ne les réapplique pas.
export const CLE_ECHO_CHANTIERS = "table:chantiers";
export const CLE_ECHO_OPERATIONS = "table:operations";

// Dernier état connu du serveur (Map id → ligne), base du calcul des écritures.
const connues = { chantier: null, operation: null };

function memoriser(type, lignes) {
  const m = new Map();
  (lignes || []).forEach((l) => { if (l && l.id) m.set(l.id, l); });
  connues[type] = m;
}

async function lireLignes(type) {
  const table = type === "operation" ? "operations" : "chantiers";
  const cols = type === "operation" ? COLS_OPERATION : COLS_CHANTIER;
  const { data, error } = await supabase.from(table).select(cols);
  if (error) throw new Error(`${table} : ${error.message}`);
  const lignes = trierLignes(data || []);
  memoriser(type, lignes);
  return lignes;
}

async function lireRepliConfig(cle) {
  const { data } = await supabase.from("planning_config").select("value").eq("key", cle).maybeSingle();
  if (cle === "operations") return Array.isArray(data?.value?.items) ? data.value.items : [];
  return Array.isArray(data?.value) ? data.value : [];
}

/**
 * Chantiers (même forme que l'ancien bloc : { id, nom, couleur, statut?,
 * operation_id, …autres champs }), dans l'ordre d'affichage.
 * Les chantiers archivés ne sont renvoyés qu'avec inclureArchives.
 */
export async function chargerChantiers({ inclureArchives = false } = {}) {
  try {
    const lignes = await lireLignes("chantier");
    return lignes
      .filter((l) => inclureArchives || !l.archive_le)
      .map(depuisLigneChantier)
      .filter(Boolean);
  } catch (e) {
    console.error("chargerChantiers (repli sur la copie planning_config) :", e?.message || e);
    try { return await lireRepliConfig("chantiers"); } catch { return []; }
  }
}

/** Opérations ({ id, nom, adresse, couleur, creee_automatiquement? }), dans l'ordre. */
export async function chargerOperations({ inclureArchives = false } = {}) {
  try {
    const lignes = await lireLignes("operation");
    return lignes
      .filter((l) => inclureArchives || !l.archive_le)
      .map(depuisLigneOperation)
      .filter(Boolean);
  } catch (e) {
    console.error("chargerOperations (repli sur la copie planning_config) :", e?.message || e);
    try { return await lireRepliConfig("operations"); } catch { return []; }
  }
}

export async function chargerChantiersEtOperations() {
  const [chantiers, operations] = await Promise.all([chargerChantiers(), chargerOperations()]);
  return { chantiers, operations };
}

/**
 * Liens ProGBat des chantiers (archivés compris) : { id, progbat_yard_id,
 * progbat_business_id }. Lecture seule, pour rattacher les devis ProGBat aux
 * chantiers (tableau d'avancement des situations, tâche 1b). Pas de repli :
 * une erreur remonte (l'écran la dit, aucun rattachement n'est deviné).
 */
export async function chargerLiensProgbatChantiers() {
  const { data, error } = await supabase.from("chantiers").select("id, progbat_yard_id, progbat_business_id");
  if (error) throw new Error(`chantiers (liens ProGBat) : ${error.message}`);
  return data || [];
}

// ─── Écritures ───────────────────────────────────────────────────────────────
let file = Promise.resolve();
function enFile(tache) {
  const p = file.then(tache, tache);
  file = p.catch(() => {});
  return p;
}

function signalerEchec(message) {
  console.error(message);
  if (typeof window !== "undefined" && typeof window.alert === "function") {
    window.alert(`${message}\n\nLa modification n'a pas été enregistrée. Rechargez la page puis recommencez.`);
  }
}

async function executer(requete) {
  let res = await requete();
  if (res?.error) {
    await new Promise((r) => setTimeout(r, 1000));
    res = await requete();
  }
  return res;
}

async function ecrire(type, liste) {
  const table = type === "operation" ? "operations" : "chantiers";
  const cleEcho = type === "operation" ? CLE_ECHO_OPERATIONS : CLE_ECHO_CHANTIERS;
  const cols = type === "operation" ? COLS_OPERATION : COLS_CHANTIER;
  if (!connues[type]) await lireLignes(type);
  const { inserts, updates } = calculerEcritures(connues[type], liste, { type });
  if (!inserts.length && !updates.length) return { ecritures: 0, inserts: 0 };

  marquerEcritureConfig(cleEcho);
  const erreurs = [];
  for (const ligne of inserts) {
    const res = await executer(() => supabase.from(table).insert(ligne).select(cols).single());
    if (res.error) erreurs.push(`${ligne.nom || ligne.id} : ${res.error.message}`);
    else connues[type].set(res.data.id, res.data);
  }
  for (const { id, patch } of updates) {
    const res = await executer(() => supabase.from(table).update(patch).eq("id", id).select(cols).single());
    if (res.error) erreurs.push(`${connues[type].get(id)?.nom || id} : ${res.error.message}`);
    else connues[type].set(res.data.id, res.data);
  }
  marquerEcritureConfig(cleEcho);
  if (erreurs.length) {
    signalerEchec(`Enregistrement ${type === "operation" ? "des opérations" : "des chantiers"} impossible — ${erreurs.join(" ; ")}`);
  }
  return { ecritures: inserts.length + updates.length, inserts: inserts.length, erreurs };
}

/**
 * Enregistre une liste de chantiers (même forme que l'ancien bloc) : seuls les
 * chantiers et les champs modifiés sont écrits. Un chantier absent de la
 * liste n'est jamais supprimé.
 */
export function sauverChantiers(liste) {
  return enFile(() => ecrire("chantier", liste));
}

/** Même principe pour les opérations ({ id, nom, adresse, couleur }). */
export function sauverOperations(liste) {
  return enFile(() => ecrire("operation", liste));
}

/** « Supprimer » un chantier : il est archivé (récupérable), jamais effacé. */
export function archiverChantier(id) {
  return enFile(async () => {
    marquerEcritureConfig(CLE_ECHO_CHANTIERS);
    const res = await supabase.from("chantiers").update({ archive_le: new Date().toISOString() })
      .eq("id", id).select(COLS_CHANTIER).single();
    marquerEcritureConfig(CLE_ECHO_CHANTIERS);
    if (res.error) { signalerEchec(`Suppression du chantier impossible : ${res.error.message}`); return false; }
    if (connues.chantier) connues.chantier.set(res.data.id, res.data);
    return true;
  });
}

/** « Supprimer » une opération : refusé si un chantier y est encore rattaché. */
export function archiverOperation(id) {
  return enFile(async () => {
    const { count, error: errCompte } = await supabase.from("chantiers")
      .select("id", { count: "exact", head: true }).eq("operation_id", id).is("archive_le", null);
    if (errCompte) { signalerEchec(`Suppression de l'opération impossible : ${errCompte.message}`); return false; }
    if (count > 0) { signalerEchec(`Suppression de l'opération impossible : ${count} chantier(s) y sont encore rattachés.`); return false; }
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    const res = await supabase.from("operations").update({ archive_le: new Date().toISOString() })
      .eq("id", id).select(COLS_OPERATION).single();
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    if (res.error) { signalerEchec(`Suppression de l'opération impossible : ${res.error.message}`); return false; }
    if (connues.operation) connues.operation.set(res.data.id, res.data);
    return true;
  });
}

/**
 * Temps réel : `rappel({ chantiers?, operations? })` après chaque modification
 * faite par quelqu'un d'autre (nos propres écritures sont ignorées pendant
 * 3 s, comme pour planning_config). Renvoie la fonction de désabonnement.
 */
export function abonnerChantiersOperations(rappel, nomCanal = "chantiers-operations") {
  const minuteries = {};
  const recharger = (type) => {
    clearTimeout(minuteries[type]);
    minuteries[type] = setTimeout(async () => {
      if (type === "chantier") rappel({ chantiers: await chargerChantiers() });
      else rappel({ operations: await chargerOperations() });
    }, 300);
  };
  const canal = supabase.channel(nomCanal)
    .on("postgres_changes", { event: "*", schema: "public", table: "chantiers" }, () => {
      if (estEchoConfigLocal(CLE_ECHO_CHANTIERS)) return;
      recharger("chantier");
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "operations" }, () => {
      if (estEchoConfigLocal(CLE_ECHO_OPERATIONS)) return;
      recharger("operation");
    })
    .subscribe();
  return () => {
    Object.values(minuteries).forEach(clearTimeout);
    supabase.removeChannel(canal);
  };
}

// ─── Lot 2 : journal des statuts commerciaux ─────────────────────────────────
/**
 * Ajoute une entrée au journal (marqué perdu, perte annulée, bascule à la
 * signature). L'entrée est préparée par statutsChantier.mjs. Le journal ne se
 * modifie ni ne s'efface. Renvoie { ok, erreur }.
 */
export async function journaliserStatut(entree) {
  const { error } = await supabase.from("chantiers_statut_journal").insert(entree);
  if (error) console.error("journaliserStatut :", error.message);
  return { ok: !error, erreur: error?.message || null };
}

/** Historique des statuts commerciaux d'un chantier (plus récent d'abord). */
export async function chargerJournalStatut(chantierId) {
  const { data, error } = await supabase.from("chantiers_statut_journal")
    .select("id, evenement, ancien_statut, nouveau_statut, motif, detail, auteur, le")
    .eq("chantier_id", chantierId).order("le", { ascending: false });
  return { lignes: data || [], erreur: error?.message || null };
}

// ─── Lot 2 : client / chargé d'affaires d'une opération, création ───────────
const CHAMPS_COMMERCIAUX_OPERATION = ["client_id", "charge_affaires_id", "charge_affaires_nom"];

/**
 * Modifie UNIQUEMENT le client et/ou le chargé d'affaires d'une opération
 * (jamais ses autres champs : un objet partiel ne peut rien effacer).
 */
export function modifierOperationCommercial(id, patch) {
  const propre = {};
  CHAMPS_COMMERCIAUX_OPERATION.forEach((k) => { if (k in (patch || {})) propre[k] = patch[k] || null; });
  if (!Object.keys(propre).length) return Promise.resolve({ ok: true });
  return enFile(async () => {
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    const res = await supabase.from("operations").update(propre).eq("id", id).select(COLS_OPERATION).single();
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    if (res.error) { signalerEchec(`Enregistrement de l'opération impossible : ${res.error.message}`); return { ok: false, erreur: res.error.message }; }
    if (connues.operation) connues.operation.set(res.data.id, res.data);
    return { ok: true, operation: depuisLigneOperation(res.data) };
  });
}

/** Crée une opération (parcours de chiffrage). → { ok, operation } */
export async function creerOperation(objet) {
  const r = await sauverOperations([objet]);
  if (r?.erreurs?.length) return { ok: false, erreur: r.erreurs.join(" ; ") };
  const ligne = connues.operation?.get(objet.id);
  return { ok: !!ligne, operation: ligne ? depuisLigneOperation(ligne) : null, erreur: ligne ? null : "Opération non créée" };
}

/**
 * Avenants en branche, tâche 2 : l'avenant reprend l'adresse localisée de son
 * chantier initial (planning_config « chantier_adresses », celle de la carte
 * de la fiche chantier). Rien n'est écrit si le chantier initial n'a pas
 * d'adresse ou si l'avenant en a déjà une. → { ok, copiee, erreur }
 */
export async function copierAdresseCarteAvenant(idInitial, idAvenant) {
  const { data, error } = await supabase.from("planning_config").select("value").eq("key", "chantier_adresses").maybeSingle();
  if (error) return { ok: false, copiee: false, erreur: error.message };
  const table = copieAdresseCarte(data?.value || {}, idInitial, idAvenant);
  if (!table) return { ok: true, copiee: false, erreur: null };
  const res = await supabase.from("planning_config").upsert(
    { key: "chantier_adresses", value: table, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  return res.error ? { ok: false, copiee: false, erreur: res.error.message } : { ok: true, copiee: true, erreur: null };
}

// ─── Passerelles Invest ↔ Rénovation, lot 2 : lien opération ↔ bien Invest ──
// Colonnes facultatives (migration *_passerelles_transmission_invest.sql). Elles
// ne sont PAS dans COLS_OPERATION : la lecture et l'enregistrement habituels
// des opérations ne les demandent jamais, et marchent donc avant comme après
// la migration. Lues et écrites UNIQUEMENT ici, et seulement quand
// l'interrupteur « Passerelles Invest ↔ Rénovation » est ouvert.
const COLS_LIEN_INVEST = "id, nom, adresse, client_id, charge_affaires_id, charge_affaires_nom, archive_le, invest_bien_id, invest_client_id, invest_transmis_le, invest_transmis_par, invest_budget_transmis";
const CHAMPS_LIEN_INVEST = ["invest_bien_id", "invest_client_id", "invest_transmis_le", "invest_transmis_par", "invest_budget_transmis"];

/** Opérations transmises par Invest → { liens: [ligne], erreur, code }. Colonnes absentes : erreur (jamais « aucun lien »). */
export async function chargerLiensInvestOperations({ bienId = null } = {}) {
  let q = supabase.from("operations").select(COLS_LIEN_INVEST).not("invest_bien_id", "is", null);
  if (bienId) q = q.eq("invest_bien_id", bienId);
  const { data, error } = await q;
  return error ? { liens: [], erreur: error.message, code: error.code || null } : { liens: data || [], erreur: null, code: null };
}

/**
 * Pose le lien Invest sur une opération : n'écrit QUE les colonnes invest_*
 * (jamais le client, le chargé d'affaires, ni aucun chantier). Seulement si
 * l'opération n'est liée à aucun bien (on n'écrase jamais un lien) ; l'index
 * unique de la base refuse un bien déjà transmis.
 * → { ok, operation?, dejaLiee?, erreur?, code? }
 */
export function poserLienInvestOperation(id, champs) {
  const propre = {};
  CHAMPS_LIEN_INVEST.forEach((k) => { if (k in (champs || {})) propre[k] = champs[k] ?? null; });
  if (!propre.invest_bien_id) return Promise.resolve({ ok: false, erreur: "Bien Invest manquant." });
  return enFile(async () => {
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    const res = await supabase.from("operations").update(propre).eq("id", id).is("invest_bien_id", null)
      .select(COLS_LIEN_INVEST).maybeSingle();
    marquerEcritureConfig(CLE_ECHO_OPERATIONS);
    if (res.error) return { ok: false, erreur: res.error.message, code: res.error.code || null };
    if (!res.data) return { ok: false, dejaLiee: true, erreur: "Opération déjà liée à un bien Invest (ou introuvable)." };
    return { ok: true, operation: res.data };
  });
}

// ─── Passerelles Invest ↔ Rénovation, lot 3 : l'Invest suit les travaux ─────
// LECTURE SEULE, et seulement l'opération du bien et ses chantiers (jamais
// toutes les données Rénovation). Colonnes strictement utiles : statut, nom,
// chargé d'affaires ; aucune colonne de coût.
const COLS_CHANTIER_SUIVI_INVEST = "id, operation_id, nom, statut, ordre, created_at, archive_le, client_id, charge_affaires_id, charge_affaires_nom";

/**
 * Opération (non archivée) transmise depuis ce bien Invest, et ses chantiers
 * non archivés → { operation | null, chantiers, erreur, code }.
 */
export async function chargerOperationEtChantiersDuBien(bienId) {
  if (!bienId) return { operation: null, chantiers: [], erreur: null, code: null };
  const ro = await supabase.from("operations").select(COLS_LIEN_INVEST).eq("invest_bien_id", bienId).is("archive_le", null).limit(1);
  if (ro.error) return { operation: null, chantiers: [], erreur: ro.error.message, code: ro.error.code || null };
  const operation = (ro.data || [])[0] || null;
  if (!operation) return { operation: null, chantiers: [], erreur: null, code: null };
  const rc = await supabase.from("chantiers").select(COLS_CHANTIER_SUIVI_INVEST).eq("operation_id", operation.id).is("archive_le", null);
  if (rc.error) return { operation, chantiers: [], erreur: rc.error.message, code: rc.error.code || null };
  return { operation, chantiers: trierLignes(rc.data || []), erreur: null, code: null };
}
