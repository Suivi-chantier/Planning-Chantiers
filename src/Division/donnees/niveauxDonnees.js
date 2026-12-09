// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — validation de la géométrie et statut des niveaux
// (tâche 7). Enchaîne : lire la version courante du plan et les validations
// déjà enregistrées → calcul pur (src/Division/niveaux/) → ajouter la
// validation (division_validations_niveau, ajout seul, jamais modifiée).
//
// Comme Profero Plan : une demande refusée est enregistrée elle aussi (statut
// REFUSED avec ses blocages) ; une demande faite sur une version qui n'est
// plus la dernière n'écrit rien (conflit, l'écran recharge).
// Tables lues : division_versions_plan, division_validations_niveau.
// Table écrite : division_validations_niveau (via planDonnees.enregistrerValidation).
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";
import { enregistrerValidation, listerValidations, lireVersionCourante, listerVersions } from "./planDonnees.js";
import { versionsCourantesEtude } from "./importDonnees.js";
import { conflitVersion, messageRefus, statutNiveau, validerGeometrie } from "../niveaux/niveaux.js";

const COLS_VALIDATION = "id, etude_id, niveau_id, type, version_plan, version_etat, statut, bloquants, reserves, details, note, cree_par, created_at";

/** Statut d'un niveau (Géométrie / Technique) → { statut (null = aucun plan), validations, erreur }. */
export async function lireStatutNiveau(client, niveauId) {
  const [v, val] = await Promise.all([listerVersions(client, niveauId), listerValidations(client, niveauId)]);
  if (v.erreur || val.erreur) return { statut: null, validations: [], erreur: v.erreur || val.erreur };
  return { statut: statutNiveau(v.versions[0] || null, val.validations), validations: val.validations, erreur: null };
}

/**
 * « Valider la géométrie » sur la version `versionBase` du plan d'un niveau.
 * → { validation (ligne enregistrée), refus (message si REFUSED, sinon null),
 *     conflit, code, erreur }.
 */
export async function validerGeometrieNiveau(client, { etudeId, niveauId, versionBase, echelleConfirmee, reference = null, note = null }) {
  const vide = { validation: null, refus: null, conflit: false, code: null };
  const cur = await lireVersionCourante(client, niveauId);
  if (cur.erreur) return { ...vide, erreur: cur.erreur };
  if (!cur.version) return { ...vide, code: "NOT_FOUND", erreur: "Aucun plan pour ce niveau : importez d'abord le relevé." };
  const conflit = conflitVersion(versionBase, cur.version.version);
  if (conflit) return { ...vide, conflit: true, code: conflit.code, erreur: conflit.message };
  const v = validerGeometrie(cur.version.etat, { echelleConfirmee, reference, note });
  const r = await enregistrerValidation(client, {
    etudeId, niveauId, type: v.type, versionPlan: cur.version.version, versionEtat: cur.version.version_etat ?? cur.version.version,
    statut: v.statut, bloquants: v.bloquants, reserves: v.reserves, details: v.details, note: v.note,
  });
  if (r.erreur) return { ...vide, erreur: r.erreur };
  return { ...vide, validation: r.validation, refus: messageRefus(v), code: v.statut === "REFUSED" ? "VALIDATION_REFUSED" : null, erreur: null };
}

/**
 * Statut de chaque niveau d'une étude (colonne « Avancement » du tableau des niveaux)
 * → { parNiveau: { niveauId: statut | null }, erreur }.
 */
export async function statutsNiveauxEtude(client, etudeId) {
  const [v, val] = await Promise.all([
    versionsCourantesEtude(client, etudeId),
    executer(client.from("division_validations_niveau").select(COLS_VALIDATION).eq("etude_id", etudeId).order("created_at", { ascending: false })),
  ]);
  if (v.erreur || val.erreur) return { parNiveau: {}, erreur: v.erreur || val.erreur };
  const parNiveau = {};
  for (const [niveauId, version] of Object.entries(v.parNiveau)) {
    parNiveau[niveauId] = statutNiveau(version, (val.data || []).filter((x) => x.niveau_id === niveauId));
  }
  return { parNiveau, erreur: null };
}
