// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — études, bâtiments, niveaux.
// Tables : division_etudes (rattachée à un bien Invest — invest_bien_id — OU à
// une opération Réno — operation_id —, exactement l'un des deux : projet
// visite-terrain-plan-decoupe, tâche 5a ; chantier_id ne sert plus qu'à
// l'historique), division_batiments, division_niveaux. Aucune écriture dans
// les tables existantes (invest_biens et operations sont seulement référencées).
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";

const COLS_ETUDE = "id, invest_bien_id, operation_id, chantier_id, nom, juridiction, adresse, notes, version_regles, archivee_le, cree_par, created_at, updated_at";
const COLS_BATIMENT = "id, etude_id, libelle, usage, notes, created_at";
const COLS_NIVEAU = "id, etude_id, batiment_id, libelle, altitude_m, epaisseur_plancher_m, hsp_m, ordre, created_at, updated_at";

async function listerPar(client, { colonne, id }, avecArchivees) {
  let q = client.from("division_etudes").select(COLS_ETUDE).eq(colonne, String(id));
  if (!avecArchivees) q = q.is("archivee_le", null);
  const { data, erreur, code } = await executer(q.order("created_at", { ascending: false }));
  return { etudes: data || [], code, erreur };
}

/** Études rattachées à un bien Invest (les plus récentes d'abord) → { etudes, code, erreur }. */
export async function listerEtudesBien(client, bienId, { avecArchivees = false } = {}) {
  if (!bienId) return { etudes: [], code: null, erreur: "bien inconnu" };
  return listerPar(client, { colonne: "invest_bien_id", id: bienId }, avecArchivees);
}

/** Études rattachées à une opération (les plus récentes d'abord) → { etudes, code, erreur }. */
export async function listerEtudesOperation(client, operationId, { avecArchivees = false } = {}) {
  if (!operationId) return { etudes: [], code: null, erreur: "opération inconnue" };
  return listerPar(client, { colonne: "operation_id", id: operationId }, avecArchivees);
}

async function creerRattachee(client, champs, { nom, adresse, notes, juridiction }) {
  if (!String(nom || "").trim()) return { etude: null, code: null, erreur: "Le nom de l'étude est obligatoire." };
  const { data, erreur, code } = await executer(client.from("division_etudes")
    .insert({ ...champs, nom: String(nom).trim(), adresse, notes, juridiction })
    .select(COLS_ETUDE).single());
  return { etude: data, code, erreur };
}

/** Crée une étude rattachée à un bien, avant l'achat → { etude, code, erreur }. */
export async function creerEtudeBien(client, { bienId, nom, adresse = null, notes = null, juridiction = "FR" }) {
  if (!bienId) return { etude: null, code: null, erreur: "Choisissez un bien ou une opération." };
  return creerRattachee(client, { invest_bien_id: String(bienId) }, { nom, adresse, notes, juridiction });
}

/** Crée une étude rattachée à une opération Réno → { etude, code, erreur }. */
export async function creerEtudeOperation(client, { operationId, nom, adresse = null, notes = null, juridiction = "FR" }) {
  if (!operationId) return { etude: null, code: null, erreur: "Choisissez un bien ou une opération." };
  return creerRattachee(client, { operation_id: String(operationId) }, { nom, adresse, notes, juridiction });
}

/** Une étude → { etude (null = introuvable), erreur }. */
export async function lireEtude(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_etudes").select(COLS_ETUDE).eq("id", etudeId).maybeSingle());
  return { etude: data || null, erreur };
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
