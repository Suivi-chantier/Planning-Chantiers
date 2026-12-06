// src/Renovation/listeOperations.mjs — mise en forme de la LISTE des
// opérations (page d'accueil d'Opérations), projet
// refonte-page-operation-fiche-chantier, tâche 12 : « même présentation que
// Banque, Validation fin de journée et la page d'une opération », demande de
// François du 05/12/2026.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : listeOperations.js. Il ne calcule AUCUN chiffre nouveau :
//   - compteurs par statut  : repartirOperationsParOnglet(...).compteurs
//                             (navigationOperations.mjs, inchangé) ;
//   - totaux de l'onglet    : SOMMES des valeurs déjà affichées sur chaque
//                             carte d'opération (agg.vendu, agg.margeAvancement,
//                             nombre de logements — agregerOperation) ;
//   - avancement d'une carte: agg.avancement, avec la même règle
//                             « calculable » que la page d'une opération ;
//   - aperçu des logements  : les chantiers de l'opération, dans leur ordre.
// Une valeur absente n'est jamais un zéro : « … » pendant la lecture,
// « non renseigné », « non calculable », « aucune opération », et un total
// partiel le dit (« dont N opérations sans chiffrage »).
// Les montants sont mis en forme par la fonction passée en paramètre (celle
// des cartes) : ce module ne choisit aucun arrondi.
import { ONGLETS_OPERATIONS } from "./navigationOperations.mjs";

export const TONS_LISTE_OP = Object.freeze({
  NEUTRE: "neutre", OK: "ok", ATTENTION: "attention", ALERTE: "alerte", INCONNU: "inconnu",
});

export const ATTENTE = "…";

const T = TONS_LISTE_OP;
const s = (n) => (n > 1 ? "s" : "");
const nb = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * Une opération est « chiffrée » quand sa carte affiche un vendu HT
 * (même condition que la carte : agg.vendu > 0).
 */
export function estOperationChiffree(agg) {
  return !!agg && nb(agg.vendu) > 0;
}

/**
 * Avancement d'une carte : même règle que la page d'une opération (au moins
 * un logement chiffré et un vendu HT) ; sinon « non calculable », jamais 0 %.
 */
export function avancementCarteOperation(agg) {
  const a = agg || {};
  const calculable = nb(a.nbAvecPhasage) > 0 && nb(a.vendu) > 0;
  return calculable
    ? { calculable: true, texte: `${a.avancement}%`, barre: a.avancement }
    : { calculable: false, texte: "non calculable", barre: null };
}

/**
 * Cases « statut » du bandeau : une par onglet, avec le compteur déjà calculé.
 * compteurs = null → lecture en cours (« … »).
 * → [{ cle, libelle, valeur, actif }]
 */
export function tuilesStatutsOperations({ compteurs = null, ongletActif = null } = {}) {
  return ONGLETS_OPERATIONS.map((o) => ({
    cle: o.id,
    libelle: o.label,
    valeur: compteurs ? String(nb(compteurs[o.id])) : ATTENTE,
    actif: o.id === ongletActif,
  }));
}

/**
 * Cases « totaux » du bandeau pour l'onglet affiché.
 * @param {object}   p
 * @param {boolean}  p.charge    chiffres de la page chargés
 * @param {Array}    p.entrees   [{ op, chantiersOp, agg }] de l'onglet affiché (celles des cartes)
 * @param {Function} p.eur       mise en forme des montants des cartes
 * @param {string}   p.libelleOnglet  ex. « En cours » (pour les sous-titres)
 * @returns {Array<{cle, libelle, valeur, tonValeur, sous, tonSous}>}
 */
export function tuilesTotauxOnglet({ charge = false, entrees = [], eur = String, libelleOnglet = "" } = {}) {
  const liste = Array.isArray(entrees) ? entrees.filter((e) => e && e.op) : [];
  const nOps = liste.length;
  const dansOnglet = libelleOnglet ? ` (${libelleOnglet.toLowerCase()})` : "";

  if (!charge) {
    return [
      { cle: "vendu", libelle: "Vendu HT", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…" },
      { cle: "marge", libelle: "Marge à l'avancement", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…" },
      { cle: "logements", libelle: "Logements", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…" },
    ];
  }
  if (nOps === 0) {
    const sous = `aucune opération dans cet onglet${dansOnglet}`;
    return [
      { cle: "vendu", libelle: "Vendu HT", valeur: "aucune opération", tonValeur: T.INCONNU, sous },
      { cle: "marge", libelle: "Marge à l'avancement", valeur: "aucune opération", tonValeur: T.INCONNU, sous },
      { cle: "logements", libelle: "Logements", valeur: "aucune opération", tonValeur: T.INCONNU, sous },
    ];
  }

  const chiffrees = liste.filter((e) => estOperationChiffree(e.agg));
  const nSans = nOps - chiffrees.length;
  const vendu = chiffrees.reduce((t, e) => t + nb(e.agg.vendu), 0);
  const marge = chiffrees.reduce((t, e) => t + nb(e.agg.margeAvancement), 0);
  const nLogements = liste.reduce((t, e) => t + (Array.isArray(e.chantiersOp) ? e.chantiersOp.length : 0), 0);
  const nSansPhasage = liste.reduce((t, e) => {
    const n = Array.isArray(e.chantiersOp) ? e.chantiersOp.length : 0;
    return t + Math.max(0, n - nb(e.agg?.nbAvecPhasage));
  }, 0);

  const partiel = nSans > 0
    ? `dont ${nSans} opération${s(nSans)} sans chiffrage (hors total)`
    : `${nOps} opération${s(nOps)}, toutes chiffrées`;
  const tuiles = [];

  if (chiffrees.length === 0 && nLogements === 0) {
    tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: "aucun logement", tonValeur: T.INCONNU,
      sous: "aucun logement rattaché : rien à chiffrer", tonSous: T.INCONNU });
    tuiles.push({ cle: "marge", libelle: "Marge à l'avancement", valeur: "non calculable", tonValeur: T.INCONNU,
      sous: "aucun logement rattaché", tonSous: T.INCONNU });
  } else if (chiffrees.length === 0) {
    tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: "non renseigné", tonValeur: T.INCONNU,
      sous: `aucune des ${nOps} opération${s(nOps)} n'est chiffrée (phasage avec prix de vente)`, tonSous: T.INCONNU });
    tuiles.push({ cle: "marge", libelle: "Marge à l'avancement", valeur: "non calculable", tonValeur: T.INCONNU,
      sous: "vendu HT non renseigné", tonSous: T.INCONNU });
  } else {
    tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: eur(vendu), tonValeur: T.NEUTRE,
      sous: partiel, tonSous: nSans > 0 ? T.ATTENTION : undefined });
    tuiles.push({ cle: "marge", libelle: "Marge à l'avancement", valeur: eur(marge),
      tonValeur: marge >= 0 ? T.OK : T.ALERTE,
      sous: nSans > 0 ? `somme des opérations chiffrées · ${partiel}` : "somme des cartes affichées",
      tonSous: nSans > 0 ? T.ATTENTION : undefined });
  }

  tuiles.push({ cle: "logements", libelle: "Logements", valeur: String(nLogements), tonValeur: T.NEUTRE,
    sous: nSansPhasage > 0
      ? `dont ${nSansPhasage} sans phasage — hors chiffres`
      : nLogements > 0 ? "tous avec phasage" : "aucun logement rattaché",
    tonSous: nSansPhasage > 0 ? T.ATTENTION : undefined });

  return tuiles;
}

/**
 * Aperçu des logements d'une carte : les `max` premiers (ordre de la page),
 * puis le nombre restant. Un logement sans nom s'écrit « sans nom ».
 * → { visibles: [{ id, nom, statut }], reste }
 */
export function apercuLogements(chantiersOp = [], max = 4) {
  const liste = Array.isArray(chantiersOp) ? chantiersOp.filter(Boolean) : [];
  const m = Math.max(0, Math.floor(nb(max)));
  return {
    visibles: liste.slice(0, m).map((c) => ({ id: c.id, nom: c.nom || "sans nom", statut: c.statut || null })),
    reste: Math.max(0, liste.length - m),
  };
}
