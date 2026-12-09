// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — édition versionnée du plan d'un niveau (tâche 9).
//
// Enchaîne : lire les versions déjà enregistrées → calcul pur (src/Division/etat/)
// → insérer la nouvelle version (ajout seul, jamais de modification).
// Verrou optimiste : la nouvelle version porte le numéro « dernière + 1 ». Si
// `versionBase` n'est plus la dernière, ou si une autre édition a pris ce numéro
// entre-temps (unicité en base), rien n'est écrit et la réponse porte
// `conflit: true` : l'écran recharge.
//
// Chaque fonction renvoie { …, erreur } et ne lève pas (convention de commun.js).
// En cas de refus métier (élément verrouillé, contrainte invalide, rien à
// annuler…), `code` reprend le code de Profero Plan (LOCKED, NOTHING_TO_UNDO…)
// et `details` l'erreur complète { code, message, field, geometry_refs }.
// ─────────────────────────────────────────────────────────────────────────────
import { enregistrerVersionPlan, listerVersions, lireVersion } from "./planDonnees.js";
import {
  comparerVersions, historique, numerosEtatsRequis, peutAnnuler, peutRetablir, preparerAnnulation, preparerEdition,
  preparerImport, preparerJalon, preparerRetablissement, versionCourante,
} from "../etat/etat.js";
import { MSG_CONFLIT } from "./commun.js";

const ACTIONS = ["edition", "annuler", "retablir", "jalon"];
const uuid = () => globalThis.crypto.randomUUID();

/** Métadonnées de toutes les versions + états complets des versions demandées → { versions, erreur }. */
async function chargerVersions(client, niveauId, action, options = {}) {
  const meta = await listerVersions(client, niveauId);
  if (meta.erreur) return { versions: [], erreur: meta.erreur };
  const versions = meta.versions.map((v) => ({ ...v }));
  for (const n of numerosEtatsRequis(versions, action, options)) {
    const r = await lireVersion(client, niveauId, n);
    if (r.erreur) return { versions: [], erreur: r.erreur };
    if (!r.version) continue; // version inexistante : le calcul pur répond NOT_FOUND
    const i = versions.findIndex((v) => v.version === n);
    if (i >= 0) versions[i] = r.version;
    else versions.push(r.version); // version apparue entre les deux lectures : le verrou tranchera
  }
  return { versions, erreur: null };
}

async function inserer(client, etudeId, niveauId, versionBase, ligne) {
  return enregistrerVersionPlan(client, {
    etudeId, niveauId, versionBase, origine: ligne.origine, etat: ligne.etat, importId: ligne.import_id,
    resumeChangements: ligne.resume_changements, versionEtat: ligne.version_etat, etatParent: ligne.etat_parent,
    pileRetablir: ligne.pile_retablir, libelle: ligne.libelle, operations: ligne.operations,
  });
}

/**
 * Exécute une action sur le plan d'un niveau et enregistre la nouvelle version.
 * action : "edition" (avec `operations`), "annuler", "retablir", "jalon" (avec `libelle`).
 * → { version (ligne insérée, sans l'état), etat (nouvel état), creees (contraintes créées),
 *     peutAnnuler, peutRetablir, conflit, code, details, erreur }.
 */
export async function executerActionPlan(client, { etudeId, niveauId, versionBase, action, operations = [], libelle = null,
  nouvelId = uuid }) {
  const vide = { version: null, etat: null, creees: [], peutAnnuler: false, peutRetablir: false, conflit: false, code: null, details: null };
  if (!ACTIONS.includes(action)) return { ...vide, erreur: `Action inconnue : ${action}` };
  const lu = await chargerVersions(client, niveauId, action);
  if (lu.erreur) return { ...vide, erreur: lu.erreur };
  const { versions } = lu;
  const p = action === "edition" ? preparerEdition(versions, versionBase, operations, { niveauId, nouvelId: () => nouvelId() })
    : action === "annuler" ? preparerAnnulation(versions, versionBase)
      : action === "retablir" ? preparerRetablissement(versions, versionBase)
        : preparerJalon(versions, versionBase, libelle);
  if (!p.ok) {
    const conflit = p.erreur.code === "VERSION_CONFLICT";
    return { ...vide, conflit, code: p.erreur.code, details: p.erreur, erreur: conflit ? MSG_CONFLIT : p.erreur.message };
  }
  const r = await inserer(client, etudeId, niveauId, versionBase, p.ligne);
  if (r.erreur) return { ...vide, conflit: r.conflit, code: r.conflit ? "VERSION_CONFLICT" : null, erreur: r.erreur };
  const apres = [...versions.map((v) => ({ ...v, etat: undefined })), { ...p.ligne, etat: undefined }];
  return {
    ...vide, version: r.version, etat: p.ligne.etat, creees: p.creees || [],
    peutAnnuler: peutAnnuler(apres), peutRetablir: peutRetablir(apres), erreur: null,
  };
}

/**
 * Enregistre la version créée par un import (état initial du plan). Annulable vers l'état
 * précédent s'il y en a un. SEUL chemin d'écriture d'une version IMPORT (l'écran d'import y
 * passe par importDonnees.enregistrerVersionImport). `versionBase` (facultatif) : numéro de
 * la version que l'écran affichait (0 = aucun plan) ; si une autre version a été enregistrée
 * entre-temps, rien n'est écrit (conflit). → { version, conflit, erreur }.
 */
export async function enregistrerVersionImport(client, { etudeId, niveauId, etat, importId = null, resume = null, versionBase = undefined }) {
  const meta = await listerVersions(client, niveauId);
  if (meta.erreur) return { version: null, conflit: false, erreur: meta.erreur };
  const cur = versionCourante(meta.versions);
  if (versionBase !== undefined && (cur ? cur.version : 0) !== Number(versionBase || 0)) return { version: null, conflit: true, erreur: MSG_CONFLIT };
  const p = preparerImport(meta.versions, { etat, importId, resume });
  return inserer(client, etudeId, niveauId, cur ? cur.version : 0, p.ligne);
}

/**
 * Comparaison de deux versions d'un niveau (0 ou vide = dernière version)
 * → { difference: { from_version, to_version, objects, constraints }, code, erreur }.
 */
export async function comparerVersionsPlan(client, niveauId, a, b) {
  const lu = await chargerVersions(client, niveauId, "comparer", { a, b });
  if (lu.erreur) return { difference: null, code: null, erreur: lu.erreur };
  const r = comparerVersions(lu.versions, a, b);
  return r.ok ? { difference: r.difference, code: null, erreur: null } : { difference: null, code: r.erreur.code, erreur: r.erreur.message };
}

/**
 * Historique du plan d'un niveau, le plus récent d'abord, avec ce que l'écran peut proposer
 * (annuler / rétablir seulement sur la dernière version) → { historique, courante, erreur }.
 */
export async function lireHistoriquePlan(client, niveauId) {
  const meta = await listerVersions(client, niveauId);
  if (meta.erreur) return { historique: [], courante: null, erreur: meta.erreur };
  return { historique: historique(meta.versions), courante: versionCourante(meta.versions), erreur: null };
}
