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
const COLS_NIVEAU_SANS_ETAGE = "id, etude_id, batiment_id, libelle, altitude_m, epaisseur_plancher_m, hsp_m, ordre, created_at, updated_at";
// Colonne `etage` (migration 20261217091757_division_niveaux_etage) : tant
// qu'elle n'existe pas en base, les niveaux sont relus sans elle (étage
// inconnu) et le champ « Étage » du formulaire est désactivé.
const COLS_NIVEAU = `${COLS_NIVEAU_SANS_ETAGE}, etage`;

/** La requête a-t-elle échoué parce que la colonne `etage` n'existe pas encore ? */
export function colonneEtageAbsente({ code = null, erreur = null } = {}) {
  if (code === "42703" || code === "PGRST204") return true;
  const m = String(erreur || "");
  return /etage/.test(m) && /does not exist|could not find|n'existe pas|schema cache/i.test(m);
}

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

/**
 * Toutes les études non archivées visibles (écran de recherche « Bien ou
 * opération » : nombre d'études par bien / opération et « Études récentes »),
 * les dernières modifiées d'abord → { etudes, code, erreur }.
 */
export async function listerEtudesActives(client) {
  const { data, erreur, code } = await executer(client.from("division_etudes").select(COLS_ETUDE)
    .is("archivee_le", null).order("updated_at", { ascending: false }).limit(2000));
  return { etudes: data || [], code, erreur };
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

const lireNiveaux = (client, etudeId, cols) => executer(client.from("division_niveaux").select(cols)
  .eq("etude_id", etudeId).order("batiment_id").order("ordre").order("created_at"));

/**
 * Niveaux d'une étude (par bâtiment puis ordre) → { niveaux, etageDisponible, erreur }.
 * Colonne `etage` absente (base pas encore à jour) : relus sans elle, etage = null (inconnu).
 */
export async function listerNiveaux(client, etudeId) {
  const r = await lireNiveaux(client, etudeId, COLS_NIVEAU);
  if (!r.erreur || !colonneEtageAbsente(r)) return { niveaux: r.data || [], etageDisponible: !r.erreur, erreur: r.erreur };
  const s = await lireNiveaux(client, etudeId, COLS_NIVEAU_SANS_ETAGE);
  return { niveaux: (s.data || []).map((n) => ({ ...n, etage: null })), etageDisponible: false, erreur: s.erreur };
}

// Étage : entier ou null (inconnu), jamais deviné.
const entierOuNull = (v) => (v === null || v === undefined || v === "" || !Number.isInteger(Number(v)) ? null : Number(v));
// Écriture d'un niveau relue avec l'étage ; si la colonne n'existe pas encore
// (PostgREST refuse alors toute la requête, rien n'est écrit) et que l'écriture
// ne touche pas l'étage, on la refait sans relire l'étage (etage = null, inconnu).
async function ecrireNiveau(requete, ecritEtage) {
  const r = await executer(requete(COLS_NIVEAU));
  if (!r.erreur || ecritEtage || !colonneEtageAbsente(r)) return { niveau: r.data, erreur: r.erreur };
  const s = await executer(requete(COLS_NIVEAU_SANS_ETAGE));
  return { niveau: s.data ? { ...s.data, etage: null } : s.data, erreur: s.erreur };
}

// Une hauteur inconnue reste vide (null), jamais 0.
const metres = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

/**
 * Crée un niveau (étage ; altitude Z, épaisseur de plancher, HSP en mètres ; vide = inconnu).
 * `etage` n'est écrit que s'il est connu (la colonne peut ne pas exister encore).
 */
export async function creerNiveau(client, { etudeId, batimentId, libelle, altitudeM = null, epaisseurPlancherM = null, hspM = null, ordre = 0, etage = null }) {
  if (!String(libelle || "").trim()) return { niveau: null, erreur: "Le nom du niveau est obligatoire." };
  const ligne = {
    etude_id: etudeId, batiment_id: batimentId, libelle: String(libelle).trim(),
    altitude_m: metres(altitudeM), epaisseur_plancher_m: metres(epaisseurPlancherM), hsp_m: metres(hspM), ordre,
  };
  const et = entierOuNull(etage);
  if (et !== null) ligne.etage = et;
  return ecrireNiveau((cols) => client.from("division_niveaux").insert(ligne).select(cols).single(), et !== null);
}

/** Modifie libellé, ordre, étage ou hauteurs d'un niveau → { niveau, erreur }. `etage` absent = inchangé. */
export async function modifierNiveau(client, niveauId, { libelle, altitudeM, epaisseurPlancherM, hspM, ordre, etage } = {}) {
  const maj = {};
  if (libelle !== undefined) maj.libelle = String(libelle).trim();
  if (altitudeM !== undefined) maj.altitude_m = metres(altitudeM);
  if (epaisseurPlancherM !== undefined) maj.epaisseur_plancher_m = metres(epaisseurPlancherM);
  if (hspM !== undefined) maj.hsp_m = metres(hspM);
  if (ordre !== undefined) maj.ordre = ordre;
  if (etage !== undefined) maj.etage = entierOuNull(etage);
  return ecrireNiveau((cols) => client.from("division_niveaux").update(maj).eq("id", niveauId).select(cols).single(), etage !== undefined);
}
