// Versions du plan d'un niveau : édition, annuler, rétablir, jalon, import, comparaison —
// réécriture de app/persistence/editing.py (et de la création de version de plans.import_source)
// de Profero Plan, en calcul PUR.
//
// Principe (identique à l'original) : chaque action crée une NOUVELLE version (ajout seul), jamais
// une modification. Une version porte :
//   - version        : numéro (dernier + 1) ; version_parent : la version sur laquelle on s'appuie ;
//   - version_etat   : numéro de la version « canonique » dont elle recopie le contenu (une édition
//                      ou un import est sa propre version canonique ; annuler / rétablir / jalon
//                      recopient l'état d'une version antérieure) ;
//   - etat_parent    : pour une version canonique, l'état précédent (cible d'« annuler ») ;
//   - pile_retablir  : numéros d'états que « rétablir » peut restituer (dernier = prochain).
// Verrou optimiste : l'action est refusée (VERSION_CONFLICT) si `versionBase` n'est pas la dernière.
//
// Les fonctions reçoivent les versions déjà enregistrées (lignes de division_versions_plan : au
// minimum les métadonnées ; l'état `etat` seulement pour les versions citées par
// `numerosEtatsRequis`) et renvoient la ligne à insérer, sans rien modifier de ce qu'elles reçoivent.
// Erreurs : { code, message, field, geometry_refs, recoverable } (ApiError de l'original).

import { appliquerOperations, copieEtat } from "./operations.mjs";
import { differenceEtats } from "./difference.mjs";

export const ORIGINES = Object.freeze(["IMPORT", "USER_EDIT", "UNDO", "REDO", "CHECKPOINT"]);
export const LIBELLE_MAX = 200;

const erreurApi = (code, message, { field = null, refs = null, recoverable = true } = {}) =>
  ({ code, message, field, geometry_refs: refs && refs.length ? [...refs] : null, recoverable });

const introuvable = (quoi) => erreurApi("NOT_FOUND", `${quoi} introuvable.`, { recoverable: false });

/** Numéro de l'état reproduit par une version (`state_version or version`). */
export const numeroEtat = (v) => v.version_etat || v.version;

/** Dernière version (la plus haute) ou null s'il n'y en a aucune. */
export function versionCourante(versions) {
  let cur = null;
  for (const v of versions) if (!cur || v.version > cur.version) cur = v;
  return cur;
}

const parNumero = (versions, n) => versions.find((v) => v.version === n) || null;

function etatDe(versions, n) {
  const v = parNumero(versions, n);
  if (!v || !v.etat) throw new Error(`État de la version ${n} non fourni (voir numerosEtatsRequis).`);
  return v.etat;
}

/** Verrou optimiste (_current) → { cur } ou { erreur }. */
function courante(versions, versionBase) {
  const cur = versionCourante(versions);
  if (!cur) return { erreur: introuvable("Version de plan") };
  if (cur.version !== versionBase) {
    return { erreur: erreurApi("VERSION_CONFLICT",
      `Le plan a changé (dernière version ${cur.version}, édition basée sur ${versionBase}). Rechargez : aucune modification n'a été écrasée.`) };
  }
  return { cur };
}

/** Ligne de la nouvelle version (_new_version). */
function nouvelleLigne(cur, { origine, versionEtat = null, etatParent = null, pile, resume, operations = null, libelle = null, etat }) {
  const v = cur.version + 1;
  return {
    version: v, version_parent: cur.version, origine, import_id: cur.import_id ?? null,
    resume_changements: resume, version_etat: versionEtat ?? v, etat_parent: etatParent,
    pile_retablir: [...pile], libelle, operations, etat,
  };
}

/** Peut-on annuler depuis cette version ? (seulement sur la dernière version, comme l'écran d'origine) */
export function peutAnnuler(versions, v = versionCourante(versions)) {
  const cur = versionCourante(versions);
  if (!v || !cur || v.version !== cur.version) return false;
  const canonique = parNumero(versions, numeroEtat(v));
  return !!canonique && canonique.etat_parent !== null && canonique.etat_parent !== undefined;
}

/** Peut-on rétablir depuis cette version ? */
export function peutRetablir(versions, v = versionCourante(versions)) {
  const cur = versionCourante(versions);
  return !!v && !!cur && v.version === cur.version && (v.pile_retablir || []).length > 0;
}

/**
 * Numéros des versions dont l'état complet est nécessaire pour l'action (les autres peuvent
 * n'avoir que leurs métadonnées). action : "edition" | "annuler" | "retablir" | "jalon" |
 * "comparer" (avec { a, b }) | "import" (aucun état).
 */
export function numerosEtatsRequis(versions, action, { a = null, b = null } = {}) {
  const cur = versionCourante(versions);
  if (action === "comparer") return [...new Set([a || cur?.version, b || cur?.version].filter((n) => n))];
  if (!cur) return [];
  if (action === "edition" || action === "jalon") return [cur.version];
  if (action === "annuler") {
    const canonique = parNumero(versions, numeroEtat(cur));
    return canonique && canonique.etat_parent ? [canonique.etat_parent] : [];
  }
  if (action === "retablir") {
    const pile = cur.pile_retablir || [];
    return pile.length ? [pile[pile.length - 1]] : [];
  }
  return [];
}

/**
 * Édition (apply) : applique les opérations à la dernière version → { ok: true, ligne, creees }
 * ou { ok: false, erreur }. Erreurs : VERSION_CONFLICT, NOT_FOUND, codes des opérations.
 */
export function preparerEdition(versions, versionBase, ops, { niveauId, nouvelId } = {}) {
  const { cur, erreur } = courante(versions, versionBase);
  if (erreur) return { ok: false, erreur };
  const r = appliquerOperations(etatDe(versions, cur.version), ops, niveauId, nouvelId ? { nouvelId } : {});
  if (!r.ok) return { ok: false, erreur: erreurApi(r.erreur.code, r.erreur.message, { field: r.erreur.field, refs: r.erreur.refs }) };
  const ligne = nouvelleLigne(cur, {
    origine: "USER_EDIT", etatParent: numeroEtat(cur), pile: [],
    resume: { operations: ops.map((o) => o.op), created: [...r.creees] }, operations: copieEtat(ops), etat: r.etat,
  });
  return { ok: true, ligne, creees: r.creees };
}

/** Annuler : nouvelle version qui recopie l'état précédent → { ok, ligne } | { ok: false, erreur } (NOTHING_TO_UNDO). */
export function preparerAnnulation(versions, versionBase) {
  const { cur, erreur } = courante(versions, versionBase);
  if (erreur) return { ok: false, erreur };
  const canonique = parNumero(versions, numeroEtat(cur));
  const cible = canonique ? canonique.etat_parent ?? null : null;
  if (cible === null) return { ok: false, erreur: erreurApi("NOTHING_TO_UNDO", "Aucune action à annuler.") };
  const ligne = nouvelleLigne(cur, {
    origine: "UNDO", versionEtat: cible, etatParent: null, pile: [...(cur.pile_retablir || []), numeroEtat(cur)],
    resume: { restores_state: cible, undone_state: numeroEtat(cur) }, etat: copieEtat(etatDe(versions, cible)),
  });
  return { ok: true, ligne };
}

/** Rétablir : recopie le dernier état de la pile → { ok, ligne } | { ok: false, erreur } (NOTHING_TO_REDO). */
export function preparerRetablissement(versions, versionBase) {
  const { cur, erreur } = courante(versions, versionBase);
  if (erreur) return { ok: false, erreur };
  const pile = [...(cur.pile_retablir || [])];
  if (!pile.length) return { ok: false, erreur: erreurApi("NOTHING_TO_REDO", "Aucune action à rétablir.") };
  const cible = pile.pop();
  const ligne = nouvelleLigne(cur, {
    origine: "REDO", versionEtat: cible, etatParent: null, pile,
    resume: { restores_state: cible }, etat: copieEtat(etatDe(versions, cible)),
  });
  return { ok: true, ligne };
}

/**
 * Jalon (« Sauvegarder une version ») : contenu identique, nommé, pile de rétablissement conservée.
 * Libellé obligatoire, tronqué à 200 caractères (l'API d'origine refusait au-delà).
 */
export function preparerJalon(versions, versionBase, libelle) {
  const texte = typeof libelle === "string" ? libelle.trim() : "";
  if (!texte) return { ok: false, erreur: erreurApi("LABEL_REQUIRED", "Donnez un nom au jalon.", { field: "label" }) };
  const { cur, erreur } = courante(versions, versionBase);
  if (erreur) return { ok: false, erreur };
  const ligne = nouvelleLigne(cur, {
    origine: "CHECKPOINT", versionEtat: numeroEtat(cur), etatParent: null, pile: [...(cur.pile_retablir || [])],
    resume: { label: libelle }, libelle: Array.from(libelle).slice(0, LIBELLE_MAX).join(""),
    etat: copieEtat(etatDe(versions, cur.version)),
  });
  return { ok: true, ligne };
}

/**
 * Import d'un plan (plans.import_source) : nouvelle version canonique, annulable vers l'état
 * précédent s'il y en a un. Pas de verrou optimiste dans l'original : le numéro (dernier + 1) reste
 * unique en base. `resume` : { imported_elements, source_sha256, plan_group }.
 */
export function preparerImport(versions, { etat, importId = null, resume = null }) {
  const prec = versionCourante(versions);
  const v = (prec ? prec.version : 0) + 1;
  return {
    ok: true,
    ligne: {
      version: v, version_parent: v > 1 ? v - 1 : null, origine: "IMPORT", import_id: importId,
      resume_changements: resume, version_etat: v, etat_parent: prec ? numeroEtat(prec) : null,
      pile_retablir: [], libelle: null, operations: null, etat: copieEtat(etat),
    },
  };
}

/**
 * Comparaison de deux versions (diff) → { ok: true, difference: { from_version, to_version,
 * objects, constraints } } | { ok: false, erreur } (NOT_FOUND). Un numéro 0 ou vide = dernière version.
 */
export function comparerVersions(versions, a, b) {
  const lireV = (n) => (n ? parNumero(versions, n) : versionCourante(versions));
  const va = lireV(a), vb = lireV(b);
  if (!va || !vb) return { ok: false, erreur: introuvable("Version de plan") };
  return { ok: true, difference: { from_version: a, to_version: b, ...differenceEtats(etatDe(versions, va.version), etatDe(versions, vb.version)) } };
}

/** Historique lisible (le plus récent d'abord) : { version, origine, libelle, version_etat, courante, peut_annuler, peut_retablir }. */
export function historique(versions) {
  const cur = versionCourante(versions);
  return [...versions].sort((x, y) => y.version - x.version).map((v) => ({
    version: v.version, origine: v.origine, libelle: v.libelle ?? null, version_etat: numeroEtat(v),
    courante: !!cur && v.version === cur.version,
    peut_annuler: peutAnnuler(versions, v), peut_retablir: peutRetablir(versions, v),
  }));
}
