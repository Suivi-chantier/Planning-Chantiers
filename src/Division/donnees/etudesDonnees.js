// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — études, bâtiments, niveaux.
// Tables : division_etudes (rattachée à public.chantiers, ou — avant l'achat —
// directement à un bien Invest : invest_bien_id, tâche 5 du projet
// visite-terrain-plan-decoupe), division_batiments, division_niveaux. Aucune
// écriture dans les tables existantes (chantiers et invest_biens sont
// seulement référencés).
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

// ── Études d'un bien (avant l'achat) ─────────────────────────────────────────
// La colonne invest_bien_id n'existe qu'une fois la migration
// 20261216125301_division_etudes_bien_invest.sql appliquée : tant qu'elle
// manque, ces fonctions renvoient l'erreur telle quelle (avec son code) et
// l'écran affiche « en attente de mise à jour de la base ». Les fonctions des
// études de chantier ci-dessus ne lisent PAS cette colonne : elles marchent
// avant comme après la migration.
const COLS_ETUDE_BIEN = `${COLS_ETUDE}, invest_bien_id`;

/** La base connaît-elle invest_bien_id ? → { disponible (true / false / null = inconnu), code, erreur }. */
export async function colonneBienDisponible(client) {
  const { erreur, code } = await executer(client.from("division_etudes").select("id, invest_bien_id").limit(1));
  if (!erreur) return { disponible: true, code: null, erreur: null };
  return { disponible: null, code, erreur };
}

/** Études rattachées à un bien (les plus récentes d'abord) → { etudes, code, erreur }. */
export async function listerEtudesBien(client, bienId, { avecArchivees = false } = {}) {
  if (!bienId) return { etudes: [], code: null, erreur: "bien inconnu" };
  let q = client.from("division_etudes").select(COLS_ETUDE_BIEN).eq("invest_bien_id", String(bienId));
  if (!avecArchivees) q = q.is("archivee_le", null);
  const { data, erreur, code } = await executer(q.order("created_at", { ascending: false }));
  return { etudes: data || [], code, erreur };
}

/** Crée une étude rattachée à un bien, avant l'achat (sans chantier) → { etude, code, erreur }. */
export async function creerEtudeBien(client, { bienId, nom, adresse = null, notes = null, juridiction = "FR" }) {
  if (!bienId) return { etude: null, code: null, erreur: "Choisissez un bien." };
  if (!String(nom || "").trim()) return { etude: null, code: null, erreur: "Le nom de l'étude est obligatoire." };
  const { data, erreur, code } = await executer(client.from("division_etudes")
    .insert({ invest_bien_id: String(bienId), nom: String(nom).trim(), adresse, notes, juridiction })
    .select(COLS_ETUDE_BIEN).single());
  return { etude: data, code, erreur };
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
