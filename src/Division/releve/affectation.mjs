// Affectation optimale (problème d'affectation linéaire, matrice carrée de coûts entiers) — réécriture
// FIDÈLE de l'algorithme utilisé par Profero Plan : SimpleLinearSumAssignment d'OR-Tools 9.15
// (ortools/graph/assignment.cc + linear_assignment.h : « cost scaling » de Goldberg et Kennedy,
// double poussée, facteur de réduction alpha = 5, nœuds actifs en pile).
//
// Pourquoi pas un algorithme hongrois : quand plusieurs affectations ont le même coût optimal (pièces
// identiques), OR-Tools n'applique pas de règle simple de départage (ni la plus petite, ni la plus grande
// dans l'ordre lexicographique : vérifié sur 2 000 matrices). Seule la reproduction pas à pas de son
// algorithme donne la MÊME affectation dans tous les cas ; le résultat reste une affectation optimale.
// Calcul en entiers exacts (BigInt) comme les int64 d'OR-Tools ; les deux bornes calculées en flottants
// par OR-Tools le sont ici avec les mêmes flottants IEEE 754.
// Module pur : aucune base, aucune horloge.

const INT64_MAX = 9223372036854775807n;
const ALPHA = 5n;
const NIL = -1;

const big = (x) => (typeof x === "bigint" ? x : BigInt(x));
const absB = (x) => (x < 0n ? -x : x);
const maxB = (a, b) => (a > b ? a : b);
const minB = (a, b) => (a < b ? a : b);
/** static_cast<int64_t>(double) (troncature vers zéro). */
const versInt64 = (d) => BigInt(Math.trunc(d));

/**
 * Affectation de coût minimal d'une matrice carrée n × n (couts[i][j] : coût d'affecter la ligne i à la
 * colonne j ; entiers, Number ou BigInt) → { statut, affectation: [colonne de chaque ligne], cout_total }.
 * statut : « OPTIMAL », « POSSIBLE_OVERFLOW » (coûts trop grands) ou « INFEASIBLE ».
 * Les arcs sont créés ligne par ligne, colonne par colonne (même ordre que Profero Plan).
 */
export function affectationOptimale(couts) {
  const n = couts.length;
  if (n === 0) return { statut: "OPTIMAL", affectation: [], cout_total: 0 };
  // SimpleLinearSumAssignment::Solve — détection précoce des dépassements
  const maxSupporte = INT64_MAX / BigInt(n + 1);
  const brut = [];
  for (let i = 0; i < n; i += 1) {
    if (couts[i].length !== n) throw new Error("Matrice de coûts non carrée.");
    for (let j = 0; j < n; j += 1) brut.push(big(couts[i][j]));
  }
  if (brut.some((c) => c > maxSupporte)) return { statut: "POSSIBLE_OVERFLOW", affectation: [], cout_total: null };
  // arc k = i·n + j (ordre d'ajout) ; ListGraph : arcs sortants parcourus dans l'ordre INVERSE de l'ajout
  const head = (k) => n + (k % n);
  const sortants = (i) => { const l = []; for (let j = n - 1; j >= 0; j -= 1) l.push(i * n + j); return l; };
  const facteur = BigInt(n + 1);
  const cout = brut.map((c) => c * facteur);
  const plusGrand = cout.reduce((m, c) => maxB(m, absB(c)), 0n);
  const nbNoeuds = 2 * n;

  let enPlage = true;
  const borneVariationPrix = (ancien, nouveau, suivi) => {
    const r = Math.max(1, Math.trunc(nbNoeuds / 2) - 1) * (Number(ancien) + Number(nouveau));
    if (r > Number(INT64_MAX)) {
      if (suivi) enPlage = false;
      return INT64_MAX;
    }
    return versInt64(r);
  };
  const nouvelEpsilon = (e) => maxB(e / ALPHA, 1n);

  // FinalizeSetup
  let epsilon = maxB(plusGrand, 2n);
  const arcApparie = new Array(n).fill(NIL);
  const noeudApparie = new Array(nbNoeuds).fill(NIL);
  const prix = new Array(nbNoeuds).fill(0n);
  let borneBasse = 0.0;
  let ancien = epsilon;
  let nouveau;
  do {
    nouveau = nouvelEpsilon(ancien);
    borneBasse -= 2.0 * Number(borneVariationPrix(ancien, nouveau, true));
    ancien = nouveau;
  } while (nouveau !== 1n);
  let prixPlancher;
  if (borneBasse < -Number(INT64_MAX)) {
    enPlage = false;
    prixPlancher = -INT64_MAX;
  } else prixPlancher = versInt64(borneBasse);
  if (!enPlage) return { statut: "POSSIBLE_OVERFLOW", affectation: [], cout_total: null };

  let relabelLibre = 0n;
  let excedent = 0;
  const pile = [];
  const coutPartiel = (k) => cout[k] - prix[head(k)];

  const meilleurArc = (i) => {
    const arcs = sortants(i);
    let best = arcs[0];
    let min = coutPartiel(best);
    const ecartMax = relabelLibre - epsilon;
    let second = min + ecartMax;
    for (let t = 1; t < arcs.length; t += 1) {
      const c = coutPartiel(arcs[t]);
      if (c < second) {
        if (c < min) {
          best = arcs[t];
          second = min;
          min = c;
        } else second = c;
      }
    }
    return [best, minB(second - min, ecartMax)];
  };

  const doublePoussee = (source) => {
    const [best, ecart] = meilleurArc(source);
    const nouvelleCompagne = head(best);
    const aLiberer = noeudApparie[nouvelleCompagne];
    if (aLiberer !== NIL) {
      arcApparie[aLiberer] = NIL;
      pile.push(aLiberer);
    } else excedent -= 1;
    arcApparie[source] = best;
    noeudApparie[nouvelleCompagne] = source;
    const nouveauPrix = prix[nouvelleCompagne] - ecart - epsilon;
    prix[nouvelleCompagne] = nouveauPrix;
    return nouveauPrix >= prixPlancher;
  };

  const affiner = () => {
    excedent = 0;
    for (let i = 0; i < n; i += 1) {
      excedent += 1;
      if (arcApparie[i] !== NIL) {
        noeudApparie[head(arcApparie[i])] = NIL;
        arcApparie[i] = NIL;
      }
    }
    for (let i = 0; i < n; i += 1) if (arcApparie[i] === NIL) pile.push(i);
    while (excedent > 0) {
      const i = pile.pop();
      if (!doublePoussee(i)) return false;
    }
    return true;
  };

  // ComputeAssignment
  let ok = true;
  while (ok && epsilon > 1n) {
    const e = nouvelEpsilon(epsilon);
    relabelLibre = borneVariationPrix(epsilon, e, false);
    epsilon = e;
    ok = affiner();
  }
  if (!ok) return { statut: "INFEASIBLE", affectation: [], cout_total: null };
  const affectation = arcApparie.map((k) => k % n);
  const total = arcApparie.reduce((s, k) => s + brut[k], 0n);
  return { statut: "OPTIMAL", affectation, cout_total: total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : total };
}
