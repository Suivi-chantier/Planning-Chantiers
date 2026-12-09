// Sélection des lots du générateur 3A — solveur EXACT en JavaScript, en remplacement de CP-SAT
// (app/generator/search.py : solve). Module pur.
//
// Problème (identique au modèle CP-SAT de Profero Plan) : choisir EXACTEMENT n lots candidats deux à deux
// disjoints, et des pièces converties en circulation commune (« a »), avec :
//   - une pièce dans au plus un lot, ou convertie ;
//   - un lot sans accès direct ni circulation désignée exige une pièce convertie voisine (via_auto) ;
//   - une pièce convertie dessert au moins un lot choisi ;
//   - objectif = Σ (round(surface × 100) − pénalités des passages projetés) − Σ (300 + round(surface × 10))
//     des pièces converties ; à maximiser.
// Profero Plan demandait à CP-SAT jusqu'à `limit` ensembles de lots distincts, du meilleur au moins bon.
//
// Départage (décision de François du 09/12/2026, références régénérées en conséquence) : toutes les
// solutions strictement meilleures sont gardées ; dans le groupe à égalité coupé par la limite, on garde
// celles que le classement final mettrait devant (fonction `classer` fournie par le moteur : sans point
// bloquant d'abord, score le plus haut, moins de réserves, empreinte croissante). Pour un même ensemble
// de lots, à égalité de coût entre plusieurs choix de pièces converties : la plus petite liste triée.
//
// Méthode : recherche arborescente exacte par pièce (la plus petite pièce non décidée est couverte par un
// lot dont c'est la plus petite pièce, ou laissée hors lot : chaque ensemble de lots n'est vu qu'une fois),
// lots essayés par objectif décroissant, élagage par borne supérieure (somme des k meilleurs objectifs
// encore possibles). Pour chaque ensemble de lots, coût minimal des pièces converties par recherche exacte
// d'un ensemble couvrant. On garde en mémoire les `limit` meilleures solutions seulement.
// Limite DÉTERMINISTE en unités de travail (nœuds, lots examinés, scénarios construits pour départager) :
// time_limit_s × NOEUDS_PAR_SECONDE, partagées entre les nombres de lots explorés. Si elle est atteinte,
// la recherche s'arrête et est déclarée NON EXHAUSTIVE (jamais présentée comme complète).

import { pyRound } from "../regles/pyCompat.mjs";

export const NOEUDS_PAR_SECONDE = 10_000_000; // unités de travail (nœuds + lots examinés) par seconde de time_limit_s
const COUT_DEPARTAGE = 2000; // unités de travail comptées pour la construction d'un scénario à départager

const cmpListes = (a, b) => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return a.length - b.length;
};

/** Coefficient d'un lot candidat dans l'objectif. */
export function coefficientLot(c, connPenalty) {
  let p = 0;
  for (const k of c.planned) p += connPenalty.has(k) ? connPenalty.get(k) : 500;
  return pyRound(c.area * 100, 0) - p;
}

/**
 * Jusqu'à `limit` ensembles distincts de n lots. Renvoie { solutions: [{ units, auto_common }], exhaustive,
 * noeuds }. `classer(sol)` renvoie une clé de tri (tableau) pour départager un groupe d'égalité.
 */
export function resoudre(inp, params, cands, auto, n, limit, connPenalty, classer, budget = null) {
  if (!cands.length || n > cands.length) return { solutions: [], exhaustive: true, noeuds: 0 };
  if (budget === null) budget = Math.max(1, Math.round(params.time_limit_s * NOEUDS_PAR_SECONDE));
  const pieces = [...new Set([...cands.flatMap((c) => c.rooms), ...auto])].sort();
  const idxPiece = new Map(pieces.map((p, i) => [p, i]));
  const coutAuto = new Map(auto.map((r) => [r, 300 + pyRound(inp.rooms[r].area_m2 * 10, 0)]));
  const lots = cands.map((c, i) => ({
    i, coef: coefficientLot(c, connPenalty), pieces: c.rooms.map((r) => idxPiece.get(r)),
    besoin: !c.direct && !c.via_designated.length, via: c.via_auto.filter((r) => coutAuto.has(r)),
  }));
  const ordre = [...lots].sort((a, b) => b.coef - a.coef || a.i - b.i);
  // pièces des lots en masques de bits (W mots de 32 bits) : test de compatibilité rapide
  const W = Math.max(1, Math.ceil(pieces.length / 32));
  const masques = new Uint32Array(ordre.length * W);
  ordre.forEach((l, j) => { for (const p of l.pieces) masques[j * W + (p >>> 5)] |= 1 << (p & 31); });
  const occ = new Uint32Array(W);
  const occupe = { has: (p) => (occ[p >>> 5] >>> (p & 31)) & 1 };
  const compatibleJ = (j) => {
    for (let w = 0; w < W; w += 1) if (masques[j * W + w] & occ[w]) return false;
    return true;
  };
  const poser = (j, signe) => { for (let w = 0; w < W; w += 1) occ[w] = signe ? occ[w] | masques[j * W + w] : occ[w] & ~masques[j * W + w]; };
  let noeuds = 0;
  let coupe = false;
  // Les `limit` meilleures solutions trouvées, triées par (objectif décroissant, clé de départage) : la clé
  // (construction du scénario) n'est calculée que pour départager deux solutions de même objectif.
  const garde = [];
  let seuil = -Infinity;
  const versSolution = (e) => ({ units: e.ys.map((i) => cands[i]), auto_common: e.auto_common });
  const cle = (e) => {
    if (!e.cle) {
      e.cle = classer(versSolution(e));
      noeuds += COUT_DEPARTAGE;
    }
    return e.cle;
  };
  const avant = (x, y) => (x.valeur !== y.valeur ? x.valeur > y.valeur : cmpListes(cle(x), cle(y)) < 0);
  const garder = (e) => {
    if (garde.length === limit && !avant(e, garde[limit - 1])) return;
    let i = garde.length;
    while (i > 0 && avant(e, garde[i - 1])) i -= 1;
    garde.splice(i, 0, e);
    if (garde.length > limit) garde.pop();
    if (garde.length === limit) seuil = garde[limit - 1].valeur;
  };

  // Coût minimal des pièces converties pour un ensemble de lots (ensemble couvrant exact).
  const circulations = (choisis) => {
    const besoin = choisis.filter((l) => l.besoin);
    if (!besoin.length) return { cout: 0, liste: [] };
    let meilleur = null;
    const pris = new Set();
    const chercher = (cout) => {
      noeuds += 1;
      if (meilleur && cout > meilleur.cout) return;
      const nonCouvert = besoin.find((l) => !l.via.some((r) => pris.has(r)));
      if (!nonCouvert) {
        const liste = [...pris].sort();
        if (!meilleur || cout < meilleur.cout || cmpListes(liste, meilleur.liste) < 0) meilleur = { cout, liste };
        return;
      }
      for (const r of nonCouvert.via) {
        if (occupe.has(idxPiece.get(r))) continue;
        pris.add(r);
        chercher(cout + coutAuto.get(r));
        pris.delete(r);
      }
    };
    chercher(0);
    return meilleur;
  };

  const feuille = (choisis, somme) => {
    const a = circulations(choisis);
    if (!a) return;
    const valeur = somme - a.cout;
    if (valeur < seuil) return;
    garder({ ys: choisis.map((l) => l.i).sort((x, y) => x - y), auto_common: a.liste, valeur, cle: null });
  };

  // Recherche par pièce : la plus petite pièce non encore décidée est soit couverte par un lot dont c'est la
  // plus petite pièce, soit laissée hors lot. Chaque ensemble de lots disjoints est vu une seule fois.
  const R = pieces.length;
  const parMin = Array.from({ length: R }, () => []);
  ordre.forEach((l, j) => parMin[Math.min(...l.pieces)].push(j)); // par objectif décroissant
  // T[r][k] : somme des k meilleurs objectifs parmi les lots dont la plus petite pièce est ≥ r (borne supérieure)
  const T = Array.from({ length: R + 1 }, () => new Float64Array(n + 1).fill(-Infinity));
  const suffixe = [];
  T[R][0] = 0;
  for (let r = R - 1; r >= 0; r -= 1) {
    if (parMin[r].length) {
      const v = ordre[parMin[r][0]].coef;
      let i = suffixe.length;
      while (i > 0 && suffixe[i - 1] < v) i -= 1;
      suffixe.splice(i, 0, v);
    }
    T[r][0] = 0;
    let somme = 0;
    for (let k = 1; k <= n && k <= suffixe.length; k += 1) {
      somme += suffixe[k - 1];
      T[r][k] = somme;
    }
  }
  const choisis = [];
  // Unités de travail : un nœud de recherche ou un lot examiné (limite déterministe).
  const explorer = (r, k, somme) => {
    if (coupe) return;
    noeuds += 1;
    if (noeuds > budget) {
      coupe = true;
      return;
    }
    if (k === 0) {
      feuille(choisis, somme);
      return;
    }
    while (r < R && occupe.has(r)) r += 1;
    if (r >= R || somme + T[r][k] < seuil) return;
    for (const j of parMin[r]) {
      const l = ordre[j];
      if (somme + l.coef + T[r + 1][k - 1] < seuil) break; // objectifs décroissants
      noeuds += 1;
      if (!compatibleJ(j)) continue;
      poser(j, true);
      choisis.push(l);
      explorer(r + 1, k - 1, somme + l.coef);
      choisis.pop();
      poser(j, false);
      if (coupe) return;
    }
    explorer(r + 1, k, somme); // pièce r hors lot
  };
  explorer(0, n, 0);

  return { solutions: garde.map(versSolution), exhaustive: !coupe, noeuds };
}
