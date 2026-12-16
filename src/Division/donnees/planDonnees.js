// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — fichiers sources, imports, versions du plan,
// validations de niveau.
//
// - Fichier source : le DXF est déposé dans le bucket privé existant
//   chantier-documents (helper unique uploadDocumentChantier), dans UN DOSSIER
//   PAR ÉTUDE : division/etudes/<étude>/ (depuis le 16/12/2026, tâche 5a du
//   projet visite-terrain-plan-decoupe : une étude est rattachée à un bien ou à
//   une opération, plus à un chantier ; le chemin ne dépend que de l'étude, et
//   reste valable quand un bien devient une opération). Policies du bucket
//   inchangées (elles ne lisent pas le chemin). La ligne division_fichiers_sources garde
//   le chemin et l'empreinte sha256. Immuable : jamais modifiée ni supprimée.
//   Le même DXF redéposé sur le même niveau renvoie la ligne existante.
// - Version du plan : instantané immuable (état canonique complet en jsonb).
//   Verrou optimiste : la nouvelle version porte le numéro base + 1 ; si une
//   autre édition l'a déjà pris, la base refuse (unicité) et rien n'est écrasé.
// - Version courante : la plus haute version du niveau (pas de compteur à part).
// - Ordre des contraintes : jsonb range les clés autrement que Profero Plan ;
//   l'ordre de création est enregistré dans l'état (`_ordre_cles`,
//   donnees/ordreCles.mjs) et rétabli à chaque lecture d'état de version.
// ─────────────────────────────────────────────────────────────────────────────
import { executer, estConflit, MSG_CONFLIT, sha256Hex } from "./commun.js";
import { avecOrdreCles, sansOrdreCles } from "./ordreCles.mjs";

const COLS_FICHIER = "id, etude_id, niveau_id, type, nom_origine, sha256, taille_octets, bucket, chemin, cree_par, created_at";
const COLS_IMPORT = "id, etude_id, fichier_source_id, cle_options, statut, unites_origine, facteur_echelle, transformation, statut_lecture, erreur, rapport, created_at";
const COLS_VERSION_META = "id, etude_id, niveau_id, version, version_parent, origine, import_id, resume_changements, version_etat, etat_parent, pile_retablir, libelle, cree_par, created_at";
const COLS_VERSION = `${COLS_VERSION_META}, operations, etat`;
const COLS_VALIDATION = "id, etude_id, niveau_id, type, version_plan, version_etat, statut, bloquants, reserves, details, note, cree_par, created_at";

const DICTS_ETAT = ["constraints"]; // identifiants créés à l'écran (UUID) : ordre de création perdu par jsonb
/** Ligne lue en base → état du plan dans l'ordre de création des contraintes, sans `_ordre_cles`. */
const versionLue = (l) => (l && l.etat ? { ...l, etat: sansOrdreCles(l.etat) } : l || null);

export const ORIGINES_VERSION = ["IMPORT", "USER_EDIT", "UNDO", "REDO", "CHECKPOINT"];

// ── Fichiers sources ─────────────────────────────────────────────────────────

/** Fichiers sources d'un niveau → { fichiers, erreur }. */
export async function listerFichiersSources(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_fichiers_sources").select(COLS_FICHIER)
    .eq("niveau_id", niveauId).order("created_at", { ascending: false }));
  return { fichiers: data || [], erreur };
}

/** Dossier des fichiers d'une étude dans le bucket chantier-documents (un dossier par étude). */
export const dossierEtude = (etudeId) => `division/etudes/${etudeId}`;

/**
 * Enregistre un DXF pour un niveau → { fichier, deja (vrai si ce DXF était
 * déjà enregistré sur ce niveau), erreur }.
 * `deposer(fichier, prefixe)` → { path } | null : par défaut le helper unique
 * uploadDocumentChantier (chargé à la demande).
 */
export async function enregistrerFichierSource(client, { etudeId, niveauId, fichier, deposer = null }) {
  if (!fichier) return { fichier: null, deja: false, erreur: "Aucun fichier sélectionné." };
  let sha;
  try { sha = await sha256Hex(fichier); } catch (e) { return { fichier: null, deja: false, erreur: `Empreinte impossible : ${e?.message || e}` }; }

  const existant = await executer(client.from("division_fichiers_sources").select(COLS_FICHIER)
    .eq("niveau_id", niveauId).eq("sha256", sha).maybeSingle());
  if (existant.erreur) return { fichier: null, deja: false, erreur: existant.erreur };
  if (existant.data) return { fichier: existant.data, deja: true, erreur: null };

  if (!etudeId) return { fichier: null, deja: false, erreur: "Étude inconnue : dépôt impossible." };
  const dossier = dossierEtude(etudeId);
  let envoi;
  let raison = "";
  if (deposer) envoi = await deposer(fichier, dossier);
  else {
    const stockage = await import("../../Renovation/storageChantier.js");
    envoi = await stockage.uploadDocumentChantier(fichier, dossier);
    raison = stockage.derniereErreurDocument();
  }
  if (!envoi?.path) return { fichier: null, deja: false, erreur: raison || "Le dépôt du fichier a échoué." };

  const { data, erreur } = await executer(client.from("division_fichiers_sources").insert({
    etude_id: etudeId, niveau_id: niveauId, type: "DXF", nom_origine: fichier.name || "plan.dxf",
    sha256: sha, taille_octets: fichier.size ?? fichier.byteLength ?? 0, bucket: "chantier-documents", chemin: envoi.path,
  }).select(COLS_FICHIER).single());
  return { fichier: data, deja: false, erreur };
}

// ── Imports ──────────────────────────────────────────────────────────────────

/** Enregistre une tentative d'import (réussie ou en échec, avec son rapport). */
export async function enregistrerImport(client, { etudeId, fichierSourceId, cleOptions, statut, unitesOrigine = null,
  facteurEchelle = null, transformation = null, statutLecture = null, erreur: erreurImport = null, rapport = null }) {
  const { data, erreur } = await executer(client.from("division_imports").insert({
    etude_id: etudeId, fichier_source_id: fichierSourceId, cle_options: cleOptions, statut,
    unites_origine: unitesOrigine, facteur_echelle: facteurEchelle, transformation, statut_lecture: statutLecture,
    erreur: erreurImport, rapport,
  }).select(COLS_IMPORT).single());
  return { import: data, erreur };
}

/** Import déjà fait avec ce fichier et ces options (idempotence) → { import (null si aucun), erreur }. */
export async function trouverImport(client, fichierSourceId, cleOptions) {
  const { data, erreur } = await executer(client.from("division_imports").select(COLS_IMPORT)
    .eq("fichier_source_id", fichierSourceId).eq("cle_options", cleOptions).maybeSingle());
  return { import: data || null, erreur };
}

// ── Versions du plan ─────────────────────────────────────────────────────────

/** Version courante d'un niveau (la plus haute), état compris → { version (null = aucun plan), erreur }. */
export async function lireVersionCourante(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_versions_plan").select(COLS_VERSION)
    .eq("niveau_id", niveauId).order("version", { ascending: false }).limit(1).maybeSingle());
  return { version: versionLue(data), erreur };
}

/** Une version précise d'un niveau → { version, erreur }. */
export async function lireVersion(client, niveauId, numero) {
  const { data, erreur } = await executer(client.from("division_versions_plan").select(COLS_VERSION)
    .eq("niveau_id", niveauId).eq("version", numero).maybeSingle());
  return { version: versionLue(data), erreur };
}

/** Historique d'un niveau, sans les états (léger) → { versions, erreur }. */
export async function listerVersions(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_versions_plan").select(COLS_VERSION_META)
    .eq("niveau_id", niveauId).order("version", { ascending: false }));
  return { versions: data || [], erreur };
}

/**
 * Enregistre une nouvelle version, construite sur `versionBase` (0 = premier
 * import) → { version, conflit, erreur }. conflit = vrai si une autre édition
 * est passée entre-temps : rien n'est écrit, l'écran recharge.
 */
export async function enregistrerVersionPlan(client, { etudeId, niveauId, versionBase, origine, etat, importId = null,
  resumeChangements = null, versionEtat = null, etatParent = null, pileRetablir = [], libelle = null, operations = null }) {
  if (!ORIGINES_VERSION.includes(origine)) return { version: null, conflit: false, erreur: `Origine inconnue : ${origine}` };
  if (!etat || typeof etat !== "object") return { version: null, conflit: false, erreur: "État du plan manquant." };
  const numero = Number(versionBase || 0) + 1;
  const { data, erreur, code } = await executer(client.from("division_versions_plan").insert({
    etude_id: etudeId, niveau_id: niveauId, version: numero, version_parent: versionBase || null, origine,
    import_id: importId, resume_changements: resumeChangements, version_etat: versionEtat ?? numero,
    etat_parent: etatParent, pile_retablir: pileRetablir || [], libelle, operations, etat: avecOrdreCles(etat, DICTS_ETAT),
  }).select(COLS_VERSION_META).single());
  if (erreur && estConflit(code, erreur)) return { version: null, conflit: true, erreur: MSG_CONFLIT };
  return { version: data, conflit: false, erreur };
}

// ── Validations de niveau (ajout seul) ───────────────────────────────────────

export async function enregistrerValidation(client, { etudeId, niveauId, type, versionPlan, versionEtat, statut,
  bloquants = [], reserves = [], details = {}, note = null }) {
  const { data, erreur } = await executer(client.from("division_validations_niveau").insert({
    etude_id: etudeId, niveau_id: niveauId, type, version_plan: versionPlan, version_etat: versionEtat, statut,
    bloquants, reserves, details, note,
  }).select(COLS_VALIDATION).single());
  return { validation: data, erreur };
}

/** Validations d'un niveau (la plus récente d'abord) → { validations, erreur }. */
export async function listerValidations(client, niveauId, type = null) {
  let q = client.from("division_validations_niveau").select(COLS_VALIDATION).eq("niveau_id", niveauId);
  if (type) q = q.eq("type", type);
  const { data, erreur } = await executer(q.order("created_at", { ascending: false }));
  return { validations: data || [], erreur };
}
