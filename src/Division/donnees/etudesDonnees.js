// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — études, bâtiments, niveaux.
// Tables : division_etudes (rattachée à public.chantiers), division_batiments,
// division_niveaux. Aucune écriture dans les tables existantes (chantiers est
// seulement référencé).
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";

const COLS_ETUDE = "id, chantier_id, nom, juridiction, adresse, notes, version_regles, archivee_le, cree_par, created_at, updated_at";
const COLS_BATIMENT = "id, etude_id, libelle, usage, notes, created_at";
const COLS_NIVEAU = "id, etude_id, batiment_id, libelle, altitude_m, epaisseur_plancher_m, hsp_m, ordre, created_at, updated_at";

/** Études d'un chantier (les plus récentes d'abord) → { etudes, erreur }. */
export async function listerEtudesChantier(client, chantierId, { avecArchivees = false } = {}) {
  if (!chantierId) return { etudes: [], erreur: "chantier inconnu" };
  let q = client.from("division_etudes").select(COLS_ETUDE).eq("chantier_id", String(chantierId));
  if (!avecArchivees) q = q.is("archivee_le", null);
  const { data, erreur } = await executer(q.order("created_at", { ascending: false }));
  return { etudes: data || [], erreur };
}

/** Une étude → { etude (null = introuvable), erreur }. */
export async function lireEtude(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_etudes").select(COLS_ETUDE).eq("id", etudeId).maybeSingle());
  return { etude: data || null, erreur };
}

/** Crée une étude rattachée à un chantier existant → { etude, erreur }. */
export async function creerEtude(client, { chantierId, nom, adresse = null, notes = null, juridiction = "FR" }) {
  if (!chantierId) return { etude: null, erreur: "Choisissez un chantier." };
  if (!String(nom || "").trim()) return { etude: null, erreur: "Le nom de l'étude est obligatoire." };
  const { data, erreur } = await executer(client.from("division_etudes")
    .insert({ chantier_id: String(chantierId), nom: String(nom).trim(), adresse, notes, juridiction })
    .select(COLS_ETUDE).single());
  return { etude: data, erreur };
}

/** Modifie le nom / l'adresse / les notes d'une étude → { etude, erreur }. */
export async function modifierEtude(client, etudeId, champs) {
  const autorises = ["nom", "adresse", "notes", "juridiction", "version_regles"];
  const maj = Object.fromEntries(Object.entries(champs || {}).filter(([k]) => autorises.includes(k)));
  const { data, erreur } = await executer(client.from("division_etudes").update(maj).eq("id", etudeId).select(COLS_ETUDE).single());
  return { etude: data, erreur };
}

/** Archive (ou désarchive) une étude : on ne supprime pas une étude qui a un historique. */
export async function archiverEtude(client, etudeId, archivee = true) {
  const { data, erreur } = await executer(client.from("division_etudes")
    .update({ archivee_le: archivee ? new Date().toISOString() : null }).eq("id", etudeId).select(COLS_ETUDE).single());
  return { etude: data, erreur };
}

/** Bâtiments d'une étude → { batiments, erreur }. */
export async function listerBatiments(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_batiments").select(COLS_BATIMENT)
    .eq("etude_id", etudeId).order("created_at"));
  return { batiments: data || [], erreur };
}

export async function creerBatiment(client, { etudeId, libelle, usage = null, notes = null }) {
  if (!String(libelle || "").trim()) return { batiment: null, erreur: "Le nom du bâtiment est obligatoire." };
  const { data, erreur } = await executer(client.from("division_batiments")
    .insert({ etude_id: etudeId, libelle: String(libelle).trim(), usage, notes }).select(COLS_BATIMENT).single());
  return { batiment: data, erreur };
}

/** Niveaux d'une étude (par bâtiment puis ordre) → { niveaux, erreur }. */
export async function listerNiveaux(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_niveaux").select(COLS_NIVEAU)
    .eq("etude_id", etudeId).order("batiment_id").order("ordre").order("created_at"));
  return { niveaux: data || [], erreur };
}

// Une hauteur inconnue reste vide (null), jamais 0.
const metres = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Crée un niveau (altitude Z, épaisseur de plancher, HSP en mètres ; vide = inconnu). */
export async function creerNiveau(client, { etudeId, batimentId, libelle, altitudeM = null, epaisseurPlancherM = null, hspM = null, ordre = 0 }) {
  if (!String(libelle || "").trim()) return { niveau: null, erreur: "Le nom du niveau est obligatoire." };
  const { data, erreur } = await executer(client.from("division_niveaux").insert({
    etude_id: etudeId, batiment_id: batimentId, libelle: String(libelle).trim(),
    altitude_m: metres(altitudeM), epaisseur_plancher_m: metres(epaisseurPlancherM), hsp_m: metres(hspM), ordre,
  }).select(COLS_NIVEAU).single());
  return { niveau: data, erreur };
}

/** Modifie libellé, ordre ou hauteurs d'un niveau → { niveau, erreur }. */
export async function modifierNiveau(client, niveauId, { libelle, altitudeM, epaisseurPlancherM, hspM, ordre } = {}) {
  const maj = {};
  if (libelle !== undefined) maj.libelle = String(libelle).trim();
  if (altitudeM !== undefined) maj.altitude_m = metres(altitudeM);
  if (epaisseurPlancherM !== undefined) maj.epaisseur_plancher_m = metres(epaisseurPlancherM);
  if (hspM !== undefined) maj.hsp_m = metres(hspM);
  if (ordre !== undefined) maj.ordre = ordre;
  const { data, erreur } = await executer(client.from("division_niveaux").update(maj).eq("id", niveauId).select(COLS_NIVEAU).single());
  return { niveau: data, erreur };
}
