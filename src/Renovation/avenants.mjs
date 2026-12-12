// ─────────────────────────────────────────────────────────────────────────────
// avenants — un chantier est-il un devis classique ou l'avenant d'un chantier
// initial ? (projet « Avenants rattachés à leur chantier initial », tâche 1,
// docs/projets/avenants-en-branche.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// chantiers arrivent en paramètre, sous la forme de l'application (objets de
// chantiersTables.depuisLigneChantier : id, nom, operation_id, archive_le,
// created_at, chantier_parent_id…).
//
// Règles :
//   - chantier_parent_id vide = devis classique (tous les chantiers existants) ;
//   - un avenant ne compte pas comme un logement de l'opération ;
//   - une seule profondeur de branche (la base l'impose aussi, voir la
//     migration *_chantiers_avenant_parent.sql) ;
//   - une impossibilité reste visible : un avenant dont le chantier initial est
//     introuvable ou archivé le dit, il n'est jamais lu « devis classique ».
// ─────────────────────────────────────────────────────────────────────────────

/** Nom de la colonne de public.chantiers qui porte le lien. */
export const CHAMP_PARENT = "chantier_parent_id";

/** États de rattachement d'un chantier (voir etatRattachement). */
export const ETATS_RATTACHEMENT = Object.freeze({
  DEVIS_CLASSIQUE: "devis_classique",
  AVENANT: "avenant",
  INITIAL_INTROUVABLE: "initial_introuvable",
  INITIAL_ARCHIVE: "initial_archive",
  RATTACHEMENT_INVALIDE: "rattachement_invalide",
});

const txt = (v) => (v == null ? "" : String(v).trim());
const liste = (chantiers) => (Array.isArray(chantiers) ? chantiers.filter((c) => c && typeof c === "object") : []);

/** Identifiant du chantier initial (texte nettoyé) ou null. */
export function parentIdDe(ch) {
  if (!ch || typeof ch !== "object") return null;
  return txt(ch[CHAMP_PARENT]) || null;
}

/** Vrai si le chantier est rattaché à un chantier initial (autre que lui-même). */
export function estAvenant(ch) {
  const p = parentIdDe(ch);
  return !!p && p !== txt(ch.id);
}

/**
 * Ordre de création : date de création croissante, puis id. Un chantier sans
 * date (créé à l'instant, pas encore relu) passe après ceux qui en ont une.
 */
function comparerCreation(a, b) {
  const da = txt(a.created_at);
  const db = txt(b.created_at);
  if (da && !db) return -1;
  if (!da && db) return 1;
  return da.localeCompare(db) || txt(a.id).localeCompare(txt(b.id));
}

/**
 * Avenants d'un chantier initial, archivés compris (le numéro d'un avenant ne
 * change pas quand un autre est archivé), dans l'ordre de leur création.
 */
export function avenantsDe(chantiers, idInitial) {
  const id = txt(idInitial);
  if (!id) return [];
  return liste(chantiers)
    .filter((c) => estAvenant(c) && parentIdDe(c) === id)
    .sort(comparerCreation);
}

/**
 * Numéro (1, 2, 3…) d'un avenant parmi les avenants de son chantier initial,
 * ou null si ce n'est pas un avenant connu de la liste.
 */
export function numeroAvenant(chantiers, idAvenant) {
  const id = txt(idAvenant);
  const ch = liste(chantiers).find((c) => txt(c.id) === id);
  if (!ch || !estAvenant(ch)) return null;
  const rang = avenantsDe(chantiers, parentIdDe(ch)).findIndex((c) => txt(c.id) === id);
  return rang >= 0 ? rang + 1 : null;
}

/** Numéro du prochain avenant d'un chantier initial (nombre d'avenants + 1). */
export function prochainNumeroAvenant(chantiers, idInitial) {
  return avenantsDe(chantiers, idInitial).length + 1;
}

/**
 * Nom automatique d'un avenant : « <NOM INITIAL> — Avenant <n> — <libellé> ».
 * Sans libellé : « <NOM INITIAL> — Avenant <n> ». Numéro invalide (pas un
 * entier ≥ 1) ou nom initial vide : null (on n'invente pas de nom).
 */
export function nomAvenant(nomInitial, numero, libelle) {
  const nom = txt(nomInitial);
  const n = Number(numero);
  if (!nom || !Number.isInteger(n) || n < 1) return null;
  const lib = txt(libelle);
  return lib ? `${nom} — Avenant ${n} — ${lib}` : `${nom} — Avenant ${n}`;
}

/**
 * Logements d'une opération : ses chantiers HORS avenants (un avenant ne compte
 * jamais comme un logement, même si son chantier initial est introuvable).
 * Aucun autre filtre : à l'appelant d'écarter archivés, perdus, etc.
 */
export function logementsDe(chantiers) {
  return liste(chantiers).filter((c) => !estAvenant(c));
}

/**
 * État de rattachement d'un chantier, toujours explicite :
 *   { etat, parentId, parent, libelle }
 *   - devis_classique      : aucun chantier initial ;
 *   - avenant              : avenant du chantier initial `parent` ;
 *   - initial_introuvable  : rattaché à un chantier absent de la liste ;
 *   - initial_archive      : rattaché à un chantier archivé ;
 *   - rattachement_invalide: rattaché à lui-même, ou à un chantier qui est
 *     lui-même un avenant (interdit par la base ; affiché, jamais masqué).
 */
export function etatRattachement(ch, chantiers) {
  const E = ETATS_RATTACHEMENT;
  if (!ch || typeof ch !== "object") return { etat: E.DEVIS_CLASSIQUE, parentId: null, parent: null, libelle: "Devis classique" };
  const parentId = parentIdDe(ch);
  if (!parentId) return { etat: E.DEVIS_CLASSIQUE, parentId: null, parent: null, libelle: "Devis classique" };
  if (parentId === txt(ch.id)) {
    return { etat: E.RATTACHEMENT_INVALIDE, parentId, parent: null, libelle: "Rattachement invalide : avenant de lui-même" };
  }
  const parent = liste(chantiers).find((c) => txt(c.id) === parentId) || null;
  if (!parent) {
    return { etat: E.INITIAL_INTROUVABLE, parentId, parent: null, libelle: "Avenant — chantier initial introuvable" };
  }
  const nomParent = txt(parent.nom) || parentId;
  if (estAvenant(parent)) {
    return { etat: E.RATTACHEMENT_INVALIDE, parentId, parent, libelle: `Rattachement invalide : ${nomParent} est lui-même un avenant` };
  }
  if (parent.archive_le) {
    return { etat: E.INITIAL_ARCHIVE, parentId, parent, libelle: `Avenant de ${nomParent} (chantier initial archivé)` };
  }
  return { etat: E.AVENANT, parentId, parent, libelle: `Avenant de ${nomParent}` };
}
