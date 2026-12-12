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

// ─────────────────────────────────────────────────────────────────────────────
// Tâche 2 — création d'un avenant et rattachement depuis la fiche chantier.
// Toujours pur : les écrans passent la liste des chantiers (archivés compris
// de préférence, pour que la numérotation tienne compte des avenants
// archivés), l'opération et les chiffrages ; ces fonctions ne font que
// choisir, filtrer et expliquer.
// ─────────────────────────────────────────────────────────────────────────────

const comparerNom = (a, b) => txt(a.nom).localeCompare(txt(b.nom), "fr") || txt(a.id).localeCompare(txt(b.id));

/**
 * Chantiers pouvant servir de chantier initial dans une opération : même
 * opération, non archivés, pas eux-mêmes avenants, triés par nom.
 * `exclureId` : le chantier qu'on règle (jamais son propre chantier initial).
 */
export function chantiersInitiauxPossibles(chantiers, operationId, { exclureId = null } = {}) {
  const op = txt(operationId);
  if (!op) return [];
  const exclu = txt(exclureId);
  return liste(chantiers)
    .filter((c) => txt(c.operation_id) === op && !c.archive_le && !estAvenant(c) && (!exclu || txt(c.id) !== exclu))
    .sort(comparerNom);
}

/**
 * Le choix « Avenant à un chantier existant » à la création :
 *   { possible, candidats, raison }
 * raison (texte affichable) quand le choix est impossible : pas d'opération
 * choisie, nouvelle opération (encore vide), ou opération sans chantier.
 */
export function choixAvenantCreation(chantiers, operationId, { nouvelleOperation = false } = {}) {
  if (nouvelleOperation) {
    return { possible: false, candidats: [], raison: "Une nouvelle opération n'a encore aucun chantier : un avenant se rattache toujours à un chantier existant." };
  }
  if (!txt(operationId)) {
    return { possible: false, candidats: [], raison: "Choisissez d'abord l'opération." };
  }
  const candidats = chantiersInitiauxPossibles(chantiers, operationId);
  if (!candidats.length) {
    return { possible: false, candidats, raison: "Cette opération n'a encore aucun chantier (hors avenants et chantiers archivés) : un avenant se rattache toujours à un chantier existant." };
  }
  return { possible: true, candidats, raison: null };
}

/**
 * Ce que l'avenant reprend de son chantier initial :
 *   { operation_id, client_id, charge_affaires_id, charge_affaires_nom, champs }
 *   - client_id / charge_affaires_* : valeurs EFFECTIVES (celles du chantier
 *     initial, sinon celles de l'opération), pour l'affichage ;
 *   - champs : à poser sur le nouveau chantier. Seuls les client / chargé
 *     propres au chantier initial sont recopiés : sans eux, l'avenant hérite
 *     de l'opération exactement comme son chantier initial.
 * null si pas de chantier initial.
 */
export function heritageAvenant(initial, operation = null) {
  if (!initial || typeof initial !== "object" || !txt(initial.id)) return null;
  const propreClient = txt(initial.client_id) || null;
  const propreCharge = txt(initial.charge_affaires_id) || null;
  const champs = {
    operation_id: txt(initial.operation_id) || null,
    [CHAMP_PARENT]: txt(initial.id),
    ...(propreClient ? { client_id: propreClient } : {}),
    ...(propreCharge ? { charge_affaires_id: propreCharge, charge_affaires_nom: txt(initial.charge_affaires_nom) || null } : {}),
  };
  return {
    operation_id: champs.operation_id,
    client_id: propreClient || txt(operation?.client_id) || null,
    charge_affaires_id: propreCharge || txt(operation?.charge_affaires_id) || null,
    charge_affaires_nom: propreCharge ? (txt(initial.charge_affaires_nom) || null) : (txt(operation?.charge_affaires_nom) || null),
    champs,
  };
}

/** Nom proposé pour le prochain avenant d'un chantier initial (voir nomAvenant). */
export function nomAvenantPropose(chantiers, initial, libelle) {
  if (!initial || !txt(initial.id)) return null;
  return nomAvenant(initial.nom, prochainNumeroAvenant(chantiers, initial.id), libelle);
}

/**
 * Adresse et logement du chantier initial, lus sur son chiffrage (c'est le
 * chiffrage qui porte l'adresse du chantier : profero_projets.chantier_*).
 * `liensParProjet` : Map (ou objet) projet_id → chantier_id (chantier_projets).
 * Plusieurs chiffrages pour un même chantier : le plus récent. Aucun : null.
 */
export function adresseChiffrageDe(chantierId, projets, liensParProjet) {
  const id = txt(chantierId);
  if (!id) return null;
  const entrees = liensParProjet instanceof Map ? [...liensParProjet.entries()]
    : liensParProjet && typeof liensParProjet === "object" ? Object.entries(liensParProjet) : [];
  const ids = new Set(entrees.filter(([, ch]) => txt(ch) === id).map(([p]) => txt(p)));
  const lies = liste(projets).filter((p) => ids.has(txt(p.id)))
    .sort((a, b) => txt(b.created_at).localeCompare(txt(a.created_at)));
  const p = lies[0];
  if (!p) return null;
  return {
    adresse: txt(p.chantier_adresse),
    adresse_complement: txt(p.chantier_adresse_complement),
    code_postal: txt(p.chantier_code_postal),
    ville: txt(p.chantier_ville),
    reference_logement: txt(p.logement_reference),
    type_logement: txt(p.type_logement),
  };
}

/**
 * Adresses localisées des chantiers (planning_config « chantier_adresses » :
 * { [chantierId]: { adresse, lat, lon } }) : copie de celle du chantier
 * initial vers l'avenant. Renvoie la nouvelle table, ou null s'il n'y a rien à
 * copier (initial sans adresse, ou avenant qui en a déjà une).
 */
export function copieAdresseCarte(adresses, idInitial, idAvenant) {
  const table = adresses && typeof adresses === "object" ? adresses : {};
  const src = table[txt(idInitial)];
  const cible = txt(idAvenant);
  if (!cible || !src || !txt(src.adresse) || table[cible]) return null;
  return { ...table, [cible]: { ...src } };
}

const raisonAvenantsExistants = (nbAv) =>
  `Ce chantier a déjà ${nbAv} avenant${nbAv > 1 ? "s" : ""} : il ne peut pas devenir lui-même un avenant (une seule profondeur de branche). Détachez d'abord ${nbAv > 1 ? "ses avenants" : "son avenant"}.`;

/**
 * Contrôle d'un rattachement voulu (fiche chantier) : null si possible, sinon
 * la raison, en français, affichable telle quelle. parentId vide = détacher
 * (toujours possible). Mêmes règles que la base.
 */
export function controlerRattachement(chantier, parentId, chantiers) {
  if (!chantier || !txt(chantier.id)) return "Chantier introuvable.";
  const p = txt(parentId);
  if (!p) return null;
  if (p === txt(chantier.id)) return "Un chantier ne peut pas être l'avenant de lui-même.";
  const nbAv = avenantsDe(chantiers, chantier.id).length;
  if (nbAv) return raisonAvenantsExistants(nbAv);
  const parent = liste(chantiers).find((c) => txt(c.id) === p);
  if (!parent) return "Chantier initial introuvable.";
  const nomP = txt(parent.nom) || p;
  if (estAvenant(parent)) return `${nomP} est lui-même un avenant : un avenant se rattache toujours au chantier initial.`;
  if (txt(parent.operation_id) !== txt(chantier.operation_id)) return `${nomP} n'est pas dans la même opération : un avenant appartient à l'opération de son chantier initial.`;
  if (parent.archive_le) return `${nomP} est archivé : on ne rattache pas un avenant à un chantier archivé.`;
  return null;
}

/**
 * Réglage « Avenant de » de la fiche chantier :
 *   { modifiable, raison, valeur, candidats, etat }
 *   - valeur    : chantier initial actuel ("" = devis classique) ;
 *   - candidats : chantiers initiaux possibles (même opération) ;
 *   - modifiable false + raison : le choix est impossible, et on dit pourquoi
 *     (le réglage reste affiché). Un avenant peut toujours être détaché.
 *   - etat      : etatRattachement du chantier (initial archivé / introuvable
 *     visibles).
 */
export function reglageRattachement(chantier, chantiers) {
  const etat = etatRattachement(chantier, chantiers);
  const valeur = parentIdDe(chantier) || "";
  if (!chantier || !txt(chantier.id)) return { modifiable: false, raison: "Chantier introuvable.", valeur, candidats: [], etat };
  const candidats = chantiersInitiauxPossibles(chantiers, chantier.operation_id, { exclureId: chantier.id });
  const nbAv = avenantsDe(chantiers, chantier.id).length;
  if (nbAv) {
    return { modifiable: false, raison: raisonAvenantsExistants(nbAv), valeur, candidats, etat };
  }
  if (!txt(chantier.operation_id)) {
    return { modifiable: !!valeur, raison: "Ce chantier n'a pas d'opération : un avenant appartient à l'opération de son chantier initial.", valeur, candidats: [], etat };
  }
  if (!candidats.length) {
    return { modifiable: !!valeur, raison: "Aucun autre chantier de cette opération ne peut servir de chantier initial (hors avenants et chantiers archivés).", valeur, candidats, etat };
  }
  return { modifiable: true, raison: null, valeur, candidats, etat };
}
