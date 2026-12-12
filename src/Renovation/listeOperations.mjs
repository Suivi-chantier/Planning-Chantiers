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
// Projet avenants (tâche 3) : un avenant ne compte pas comme un logement ; il
// est signalé à part (« + 1 avenant ») et listé sous son chantier initial
// (avenants.mjs). Les montants, eux, restent avenants compris.
// Une valeur absente n'est jamais un zéro : « … » pendant la lecture,
// « non renseigné », « non calculable », « aucune opération », et un total
// partiel le dit (« dont N opérations sans chiffrage »).
// Les montants sont mis en forme par la fonction passée en paramètre (celle
// des cartes) : ce module ne choisit aucun arrondi.
import { ONGLETS_OPERATIONS } from "./navigationOperations.mjs";
import { estAvenant, logementsDe, ordonnerEnBranches, texteAvenantsEnPlus } from "./avenants.mjs";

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
  // Logements HORS avenants (avenants.mjs) ; avenants comptés à part.
  // « Sans phasage » : logements moins logements chiffrés (compteurs
  // d'agregerOperation) ; un agrégat sans ces compteurs garde l'ancien calcul.
  const nLogements = liste.reduce((t, e) => t + logementsDe(e.chantiersOp).length, 0);
  const nAvenants = liste.reduce((t, e) => t + (Array.isArray(e.chantiersOp) ? e.chantiersOp.filter(estAvenant).length : 0), 0);
  const nSansPhasage = liste.reduce((t, e) => {
    const n = logementsDe(e.chantiersOp).length;
    const chiffres = typeof e.agg?.nbLogementsChiffres === "number" ? e.agg.nbLogementsChiffres : nb(e.agg?.nbAvecPhasage);
    return t + Math.max(0, n - chiffres);
  }, 0);
  const nAvenantsSansPhasage = liste.reduce((t, e) => {
    if (typeof e.agg?.nbAvenants !== "number") return t;
    return t + Math.max(0, e.agg.nbAvenants - nb(e.agg.nbAvenantsChiffres));
  }, 0);

  const partiel = nSans > 0
    ? `dont ${nSans} opération${s(nSans)} sans chiffrage (hors total)`
    : `${nOps} opération${s(nOps)}, toutes chiffrées`;
  const tuiles = [];

  if (chiffrees.length === 0 && nLogements === 0 && nAvenants === 0) {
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

  const sousLogements = nSansPhasage > 0
    ? `dont ${nSansPhasage} sans phasage — hors chiffres`
    : nLogements > 0 ? "tous avec phasage" : "aucun logement rattaché";
  const sousAvenants = nAvenants > 0
    ? ` · ${texteAvenantsEnPlus(nAvenants)} (non compté${s(nAvenants)} comme logement${nAvenantsSansPhasage > 0 ? `, dont ${nAvenantsSansPhasage} sans phasage` : ""})`
    : "";
  tuiles.push({ cle: "logements", libelle: "Logements", valeur: String(nLogements), tonValeur: T.NEUTRE,
    sous: sousLogements + sousAvenants,
    tonSous: nSansPhasage > 0 || nAvenantsSansPhasage > 0 ? T.ATTENTION : undefined });

  return tuiles;
}

/**
 * Aperçu des logements d'une carte : les `max` premiers LOGEMENTS (ordre de
 * la page), chacun suivi de ses avenants en branche, puis le nombre restant.
 * Un logement sans nom s'écrit « sans nom ».
 * Projet avenants (tâche 3) : un avenant n'occupe pas une place de logement ;
 * il suit son chantier initial (niveau 1, mention « Avenant n »). Un avenant
 * dont le chantier initial n'est pas dans la liste est listé à sa place avec
 * sa mention (« Avenant — chantier initial archivé ou introuvable ») et
 * compte dans les places (il est en tête de branche).
 * → { visibles: [{ id, nom, statut, niveau, role, mention }], reste, resteAvenants }
 *   reste         : logements (et avenants orphelins) non affichés ;
 *   resteAvenants : avenants de ces logements non affichés.
 */
export function apercuLogements(chantiersOp = [], max = 4) {
  const liste = Array.isArray(chantiersOp) ? chantiersOp.filter(Boolean) : [];
  const m = Math.max(0, Math.floor(nb(max)));
  const branches = ordonnerEnBranches(liste);
  const visibles = [];
  let tetes = 0, reste = 0, resteAvenants = 0;
  branches.forEach((b) => {
    if (b.niveau === 0) {
      tetes += 1;
      if (tetes > m) { reste += 1; return; }
    } else if (tetes > m) { resteAvenants += 1; return; }
    const c = b.chantier;
    visibles.push({ id: c.id, nom: c.nom || "sans nom", statut: c.statut || null,
      niveau: b.niveau, role: b.role, mention: b.mention });
  });
  return { visibles, reste, resteAvenants };
}

