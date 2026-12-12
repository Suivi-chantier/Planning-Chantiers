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

// ─────────────────────────────────────────────────────────────────────────────
// Tâche 3 — page Opération et liste des opérations : avenants « en branche »
// sous leur chantier initial, compteurs de logements hors avenants.
// Toujours pur. Ces fonctions ne changent QUE l'ordre d'affichage et les
// compteurs : aucun montant n'est calculé ici (les totaux d'une opération
// restent ceux d'agregerOperation, avenants compris, calculés sur la liste
// d'origine).
// ─────────────────────────────────────────────────────────────────────────────

/** Rôles d'une ligne de la liste en branches (voir ordonnerEnBranches). */
export const ROLES_BRANCHE = Object.freeze({
  LOGEMENT: "logement",
  AVENANT: "avenant",
  AVENANT_ORPHELIN: "avenant_orphelin",
});

const plur = (n, mot, pluriel = `${mot}s`) => `${n} ${n > 1 ? pluriel : mot}`;

/**
 * Mention d'un avenant dont le chantier initial n'est pas dans la liste
 * affichée (archivé, introuvable, hors de l'opération, ou rattachement
 * invalide). Jamais vide : l'avenant n'est jamais présenté comme un devis
 * classique.
 *   `tous` : liste la plus large connue (archivés compris si l'écran les a).
 */
export function mentionAvenantOrphelin(ch, tous) {
  const etat = etatRattachement(ch, tous);
  const E = ETATS_RATTACHEMENT;
  if (etat.etat === E.INITIAL_INTROUVABLE) return "Avenant — chantier initial archivé ou introuvable";
  if (etat.etat === E.INITIAL_ARCHIVE) return `Avenant — chantier initial archivé (${txt(etat.parent?.nom) || etat.parentId})`;
  if (etat.etat === E.RATTACHEMENT_INVALIDE) return etat.libelle;
  if (etat.etat === E.AVENANT) return `Avenant de ${txt(etat.parent?.nom) || etat.parentId} — chantier initial hors de cette opération`;
  return "Avenant — chantier initial introuvable";
}

/**
 * Chantiers d'une opération rangés « chantier initial puis ses avenants » :
 *   [{ id, chantier, niveau, role, numero, mention, nbAvenants, dernier }]
 *   - logement (niveau 0)         : devis classique, dans l'ordre d'origine ;
 *     nbAvenants = ses avenants présents dans la liste ;
 *   - avenant (niveau 1)          : juste sous son chantier initial, dans
 *     l'ordre de création ; mention « Avenant n » ; dernier = dernier de la
 *     branche (pour le dessin du trait) ;
 *   - avenant_orphelin (niveau 0) : avenant dont le chantier initial n'est
 *     pas un logement de la liste (archivé, introuvable, autre opération,
 *     rattachement invalide) : laissé à sa place d'origine, en tête de
 *     branche, avec une mention explicite. Jamais perdu, jamais « devis
 *     classique ».
 * Chaque chantier de l'entrée apparaît exactement une fois.
 * `tous` (facultatif) : liste plus large (archivés compris) pour la
 * numérotation et les mentions ; par défaut la liste elle-même.
 */
export function ordonnerEnBranches(chantiersOp, { tous = null } = {}) {
  const l = liste(chantiersOp);
  const ref = tous ? liste(tous) : l;
  const idsLogements = new Set(l.filter((c) => !estAvenant(c)).map((c) => txt(c.id)));
  const sortie = [];
  l.forEach((c) => {
    if (!estAvenant(c)) {
      const avs = avenantsDe(l, c.id);
      sortie.push({ id: c.id, chantier: c, niveau: 0, role: ROLES_BRANCHE.LOGEMENT, numero: null, mention: null, nbAvenants: avs.length, dernier: false });
      avs.forEach((a, i) => {
        const numero = numeroAvenant(ref, a.id) ?? numeroAvenant(l, a.id);
        sortie.push({ id: a.id, chantier: a, niveau: 1, role: ROLES_BRANCHE.AVENANT, numero,
          mention: numero ? `Avenant ${numero}` : "Avenant", nbAvenants: 0, dernier: i === avs.length - 1 });
      });
    } else if (!idsLogements.has(parentIdDe(c))) {
      sortie.push({ id: c.id, chantier: c, niveau: 0, role: ROLES_BRANCHE.AVENANT_ORPHELIN, numero: null,
        mention: mentionAvenantOrphelin(c, ref), nbAvenants: 0, dernier: false });
    }
  });
  return sortie;
}

/**
 * Range n'importe quelle liste d'éléments portant l'id d'un chantier (lignes
 * de facturation, de QCD…) dans l'ordre des branches. Les éléments absents
 * des branches gardent leur ordre, à la fin : rien ne disparaît.
 */
export function ordonnerSelonBranches(elements, branches, cle = "id") {
  const els = Array.isArray(elements) ? elements.filter(Boolean) : [];
  const rang = new Map((Array.isArray(branches) ? branches : []).map((b, i) => [txt(b.id), i]));
  return els
    .map((e, i) => ({ e, i, r: rang.has(txt(e[cle])) ? rang.get(txt(e[cle])) : Infinity }))
    .sort((a, b) => (a.r - b.r) || (a.i - b.i))
    .map((x) => x.e);
}

/** Ligne de branche d'un chantier (null si absent). */
export function brancheDe(branches, id) {
  const k = txt(id);
  return (Array.isArray(branches) ? branches : []).find((b) => txt(b.id) === k) || null;
}

/**
 * Nom d'un chantier dans une liste de noms (voyants QCD, logements exclus…) :
 * un avenant y est dit avenant. Nom qui contient déjà « avenant » : tel quel ;
 * sinon « <nom> (avenant n de <initial>) », ou la mention d'orphelin.
 */
export function nomAvecMentionAvenant(ch, chantiers) {
  if (!ch || typeof ch !== "object") return "";
  const nom = txt(ch.nom) || txt(ch.id);
  if (!estAvenant(ch)) return nom;
  if (/avenant/i.test(nom)) return nom;
  const etat = etatRattachement(ch, chantiers);
  if (etat.etat === ETATS_RATTACHEMENT.AVENANT) {
    const n = numeroAvenant(chantiers, ch.id);
    return `${nom} (avenant${n ? ` ${n}` : ""} de ${txt(etat.parent?.nom) || etat.parentId})`;
  }
  return `${nom} (${mentionAvenantOrphelin(ch, chantiers).replace(/^Avenant/, "avenant")})`;
}

/**
 * Compteurs d'une opération, avenants à part :
 *   { nbLogements, nbLogementsChiffres, nbAvenants, nbAvenantsChiffres }
 * `estChiffre(chantier)` : le critère « chiffré » de l'appelant (pour la page
 * Opération : une finance calculée, le même que nbAvecPhasage).
 */
export function compterLogementsEtAvenants(chantiersOp, estChiffre = () => false) {
  const l = liste(chantiersOp);
  const logements = logementsDe(l);
  const avenants = l.filter(estAvenant);
  const ch = (c) => !!estChiffre(c);
  return {
    nbLogements: logements.length,
    nbLogementsChiffres: logements.filter(ch).length,
    nbAvenants: avenants.length,
    nbAvenantsChiffres: avenants.filter(ch).length,
  };
}

/** « + 1 avenant », « + 2 avenants » ; "" sans avenant. */
export function texteAvenantsEnPlus(nbAvenants) {
  const n = Number(nbAvenants) || 0;
  return n > 0 ? `+ ${plur(n, "avenant")}` : "";
}

/** « 3 logements », « 3 logements + 1 avenant ». */
export function texteNombreLogements(nbLogements, nbAvenants = 0) {
  const base = plur(Number(nbLogements) || 0, "logement");
  const av = texteAvenantsEnPlus(nbAvenants);
  return av ? `${base} ${av}` : base;
}

/**
 * Sous-titre « logements chiffrés » (case Vendu HT du bandeau et de l'onglet
 * Financier) : « 2/3 logements chiffrés », puis, s'il y a des avenants,
 * « + 1/1 avenant chiffré ». Compteurs de compterLogementsEtAvenants.
 */
export function texteLogementsChiffres({ nbLogements = 0, nbLogementsChiffres = 0, nbAvenants = 0, nbAvenantsChiffres = 0 } = {}) {
  const base = `${nbLogementsChiffres}/${nbLogements} logements chiffrés`;
  if (!nbAvenants) return base;
  return `${base} + ${nbAvenantsChiffres}/${nbAvenants} avenant${nbAvenants > 1 ? "s" : ""} chiffré${nbAvenants > 1 ? "s" : ""}`;
}

/**
 * « 1 logement sans phasage — hors chiffres », avenants à part ; "" si tout
 * est chiffré.
 */
export function texteSansPhasage({ nbLogements = 0, nbLogementsChiffres = 0, nbAvenants = 0, nbAvenantsChiffres = 0 } = {}) {
  const l = Math.max(0, nbLogements - nbLogementsChiffres);
  const a = Math.max(0, nbAvenants - nbAvenantsChiffres);
  const parties = [];
  if (l) parties.push(plur(l, "logement"));
  if (a) parties.push(plur(a, "avenant"));
  if (!parties.length) return "";
  return `${parties.join(" et ")} sans phasage — hors chiffres.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tâche 4 — fiche chantier : un avenant renvoie à son chantier initial, un
// chantier initial liste ses avenants. Toujours pur : ces fonctions disent
// quoi écrire et si un lien est possible ; l'écran ouvre la fiche.
//   `tous`       : liste la plus large connue (archivés compris de préférence) ;
//   `ouvrables`  : ids des chantiers dont la fiche peut s'ouvrir depuis l'écran
//                  (Set ou tableau ; absent = tous ceux de `tous`, hors archivés).
// ─────────────────────────────────────────────────────────────────────────────

const ensembleIds = (ouvrables, tous) => {
  if (ouvrables instanceof Set) return new Set([...ouvrables].map(txt));
  if (Array.isArray(ouvrables)) return new Set(ouvrables.map((x) => txt(x && typeof x === "object" ? x.id : x)));
  return new Set(liste(tous).filter((c) => !c.archive_le).map((c) => txt(c.id)));
};

/**
 * Mention « Avenant n de <chantier initial> » en haut de la fiche d'un avenant.
 *   null pour un devis classique ;
 *   { etat, numero, texte, parentId, parentNom, lien, raison }
 *   - lien  : la fiche du chantier initial peut s'ouvrir d'un clic ;
 *   - raison: pourquoi le lien est impossible (initial archivé, introuvable,
 *     rattachement invalide…), toujours affichée : jamais « devis classique ».
 */
export function lienAvenantVersInitial(ch, tous, ouvrables = null) {
  if (!estAvenant(ch)) return null;
  const E = ETATS_RATTACHEMENT;
  const etat = etatRattachement(ch, tous);
  const numero = numeroAvenant(tous, ch.id);
  const parentNom = txt(etat.parent?.nom) || null;
  const debut = numero ? `Avenant ${numero}` : "Avenant";
  const base = { etat: etat.etat, numero, parentId: etat.parentId, parentNom };
  if (etat.etat === E.AVENANT) {
    const lien = ensembleIds(ouvrables, tous).has(txt(etat.parentId));
    return { ...base, texte: `${debut} de ${parentNom || etat.parentId}`, lien,
      raison: lien ? null : "La fiche du chantier initial ne s'ouvre pas depuis cette page." };
  }
  if (etat.etat === E.INITIAL_ARCHIVE) {
    return { ...base, texte: `${debut} de ${parentNom || etat.parentId} — chantier initial archivé`, lien: false,
      raison: "Le chantier initial est archivé : sa fiche ne s'ouvre plus depuis la liste des chantiers." };
  }
  if (etat.etat === E.INITIAL_INTROUVABLE) {
    return { ...base, texte: `${debut} — chantier initial introuvable`, lien: false,
      raison: "Le chantier initial n'existe plus ou n'a pas pu être lu." };
  }
  return { ...base, texte: etat.libelle, lien: false, raison: "Rattachement à corriger dans le bloc « Devis classique ou avenant »." };
}

/**
 * Liste « Avenants » de la fiche d'un chantier initial, dans l'ordre de leur
 * numéro (archivés compris, signalés) :
 *   [{ id, nom, numero, chantier, archive, lien }]
 * Vide pour un avenant (une seule profondeur de branche) ou sans avenant.
 */
export function listeAvenantsFiche(ch, tous, ouvrables = null) {
  if (!ch || !txt(ch.id) || estAvenant(ch)) return [];
  const ids = ensembleIds(ouvrables, tous);
  return avenantsDe(tous, ch.id).map((a, i) => ({
    id: a.id, nom: txt(a.nom) || txt(a.id), numero: i + 1, chantier: a,
    archive: !!a.archive_le, lien: !a.archive_le && ids.has(txt(a.id)),
  }));
}
