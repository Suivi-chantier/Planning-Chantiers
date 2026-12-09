// ─────────────────────────────────────────────────────────────────────────────
// productionGeneree — courbe « Production générée (relevés) » du diagramme
// financier (fiche chantier et page Opération).
//
// Module de calcul PUR : aucune lecture de base, aucune horloge, aucun effet de
// bord. Les relevés arrivent en paramètre ; le front importe la façade
// src/Renovation/productionGeneree.js.
//
// SOURCE UNIQUE : la colonne `production_cumulee` des relevés journaliers
// (chantier_releves_journaliers), écrite chaque jour par le serveur à partir de
// computeChantierFinance (productionCumulee : prix de chaque ouvrage × son
// avancement exact). C'est le même chiffre que la « Production » de la marge à
// l'avancement, de l'argent produit (Validation) et du Bilan semaine. Ce module
// ne recalcule RIEN : il choisit le dernier relevé de chaque mois et, pour une
// opération, additionne les valeurs déjà écrites de ses logements.
//
// Règles :
//  - une série par mois (clé "YYYY-MM") = le DERNIER relevé lisible du mois ;
//  - un mois sans relevé lisible entre le premier et le dernier point = TROU
//    (cumul null), jamais 0, jamais la valeur du mois précédent ;
//  - un relevé dont la production est vide (avancement inconnu ce jour-là)
//    n'est pas lisible ; un relevé marqué {code:"reconstitue"} est lisible
//    mais signalé (point.reconstitue, serie.reconstitue) ;
//  - opération : somme des logements uniquement les mois où CHAQUE logement
//    suivi a un point ; sinon trou + liste des logements manquants. Seule
//    exception : un logement terminé (avancement ≥ 100 à son dernier relevé)
//    garde sa production finale les mois suivants (elle ne peut plus bouger).
//    Un logement sans aucun relevé n'entre pas dans la somme et est listé.
// ─────────────────────────────────────────────────────────────────────────────

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const labelMoisProd = (mois) => {
  const m = /^(\d{4})-(\d{2})$/.exec(mois || "");
  return m ? `${MOIS_FR[parseInt(m[2], 10) - 1]} ${m[1]}` : String(mois || "");
};

/** Clé de la courbe dans les lignes du graphe (DiagrammeFinancierChart). */
export const CLE_PRODUCTION = "prodReel";
/** Couleur de la courbe (distincte des trois flux existants). */
export const COULEUR_PRODUCTION = "#8b5cf6";

// Colonnes numeric de Supabase : texte ou nombre ; vide = inconnu (null).
const nombreOuNull = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const dateDe = (r) => String(r?.date_releve ?? r?.date_snapshot ?? "").slice(0, 10);

const estReconstitue = (r) => {
  const w = r?.warnings;
  return Array.isArray(w) && w.some((x) => x && x.code === "reconstitue");
};

// Tous les mois de `debut` à `fin` inclus ("YYYY-MM").
function moisEntre(debut, fin) {
  const out = [];
  let [y, m] = debut.split("-").map(Number);
  const [yf, mf] = fin.split("-").map(Number);
  while (y < yf || (y === yf && m <= mf)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/**
 * Série mensuelle cumulée d'UN chantier.
 * @param {Array} releves lignes { date_releve, production_cumulee, avancement?, warnings? }
 * @returns {{ renseigne, raison?, points: [{mois,label,cumul,date,avancement,reconstitue}],
 *            trous: string[], reconstitue: boolean, nbReleves: number }}
 *   points contient AUSSI les mois-trous (cumul null), du premier au dernier mois lisible.
 */
export function serieProductionGeneree(releves = []) {
  const lignes = (Array.isArray(releves) ? releves : []).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(dateDe(r)));
  // Dernier relevé LISIBLE de chaque mois (à date égale, le dernier rencontré).
  const parMois = new Map();
  lignes.forEach((r) => {
    const cumul = nombreOuNull(r.production_cumulee);
    if (cumul === null) return;
    const date = dateDe(r);
    const mois = date.slice(0, 7);
    const cur = parMois.get(mois);
    if (!cur || date >= cur.date) {
      parMois.set(mois, { date, cumul, avancement: nombreOuNull(r.avancement), reconstitue: estReconstitue(r) });
    }
  });
  if (parMois.size === 0) {
    return {
      renseigne: false, points: [], trous: [], reconstitue: false, nbReleves: lignes.length,
      raison: lignes.length === 0
        ? "Aucun relevé enregistré pour ce chantier."
        : "Relevés sans production lisible (avancement inconnu).",
    };
  }
  const connus = [...parMois.keys()].sort();
  const points = [];
  const trous = [];
  moisEntre(connus[0], connus[connus.length - 1]).forEach((mois) => {
    const p = parMois.get(mois);
    if (p) points.push({ mois, label: labelMoisProd(mois), ...p });
    else {
      trous.push(mois);
      points.push({ mois, label: labelMoisProd(mois), cumul: null, date: null, avancement: null, reconstitue: false });
    }
  });
  return {
    renseigne: true, points, trous,
    reconstitue: points.some((p) => p.reconstitue),
    nbReleves: lignes.length,
  };
}

/**
 * Production générée d'une opération = somme des logements, mois par mois.
 * @param {Array} entrees [{ chantierId, nom, serie }] (serie = serieProductionGeneree)
 * @returns {{ renseigne, raison?, points, moisIncomplets: [{mois,label,manquants}],
 *            sansReleve: [{id,nom}], reconstitue, nbLogements }}
 */
export function consoliderProductionGeneree(entrees = []) {
  const liste = Array.isArray(entrees) ? entrees : [];
  const suivis = liste.filter((e) => e?.serie?.renseigne && (e.serie.points || []).some((p) => p.cumul != null));
  const sansReleve = liste.filter((e) => !suivis.includes(e)).map((e) => ({ id: e?.chantierId, nom: e?.nom }));
  if (suivis.length === 0) {
    return { renseigne: false, points: [], moisIncomplets: [], sansReleve, reconstitue: false, nbLogements: 0,
      raison: "Aucun logement n'a de relevé de production." };
  }
  const infos = suivis.map((e) => {
    const pts = e.serie.points.filter((p) => p.cumul != null);
    const dernier = pts[pts.length - 1];
    return {
      nom: e.nom || String(e.chantierId || ""),
      map: new Map(pts.map((p) => [p.mois, p])),
      dernier,
      termine: dernier.avancement != null && dernier.avancement >= 100,
    };
  });
  const tous = infos.flatMap((i) => [...i.map.keys()]).sort();
  const points = [];
  const moisIncomplets = [];
  let reconstitue = false;
  moisEntre(tous[0], tous[tous.length - 1]).forEach((mois) => {
    let somme = 0;
    const manquants = [];
    let reconstitueMois = false;
    infos.forEach((i) => {
      const p = i.map.get(mois);
      if (p) { somme += p.cumul; if (p.reconstitue) reconstitueMois = true; return; }
      // Logement terminé : sa production finale ne bouge plus.
      if (i.termine && mois > i.dernier.mois) { somme += i.dernier.cumul; return; }
      manquants.push(i.nom);
    });
    const label = labelMoisProd(mois);
    if (manquants.length > 0) {
      moisIncomplets.push({ mois, label, manquants });
      points.push({ mois, label, cumul: null, manquants, reconstitue: false });
    } else {
      if (reconstitueMois) reconstitue = true;
      points.push({ mois, label, cumul: Math.round(somme * 100) / 100, manquants: [], reconstitue: reconstitueMois });
    }
  });
  const renseigne = points.some((p) => p.cumul != null);
  return {
    renseigne, points, moisIncomplets, sansReleve, reconstitue, nbLogements: suivis.length,
    ...(renseigne ? {} : { raison: "Aucun mois où tous les logements ont un relevé." }),
  };
}

/**
 * Ajoute la courbe aux lignes du graphe (sortie de fusionnerSeriesPourGraphe)
 * SANS modifier les autres courbes : un mois présent seulement dans la
 * production est inséré avec la dernière valeur connue des autres séries
 * (même règle de report que fusionnerSeriesPourGraphe, null avant leur premier
 * point). La production n'est jamais reportée : un mois sans relevé reste null.
 */
export function ajouterProductionAuGraphe(rows = [], serie = null) {
  const base = Array.isArray(rows) ? rows : [];
  const pts = (serie?.renseigne !== false && Array.isArray(serie?.points)) ? serie.points : [];
  if (pts.length === 0) return base.map((r) => ({ ...r, [CLE_PRODUCTION]: null }));
  const prod = new Map(pts.map((p) => [p.mois, p.cumul ?? null]));
  const parMois = new Map(base.map((r) => [r.mois, r]));
  const mois = [...new Set([...parMois.keys(), ...prod.keys()])].sort();
  const cles = base.length > 0 ? Object.keys(base[0]).filter((k) => k !== "mois" && k !== "label") : [];
  let precedent = null;
  return mois.map((m) => {
    let row = parMois.get(m);
    if (!row) {
      row = { mois: m, label: labelMoisProd(m) };
      cles.forEach((k) => { row[k] = precedent ? precedent[k] : null; });
    }
    precedent = row;
    return { ...row, [CLE_PRODUCTION]: prod.has(m) ? prod.get(m) : null };
  });
}

/** Phrase courte des mois incomplets d'une opération (avertissement). */
export function texteMoisIncomplets(moisIncomplets = []) {
  if (!Array.isArray(moisIncomplets) || moisIncomplets.length === 0) return "";
  return moisIncomplets.map((m) => `${m.label} (sans relevé : ${m.manquants.join(", ")})`).join(" · ");
}

/**
 * Restreint les avertissements « mois » (trous d'un chantier, mois incomplets
 * d'une opération) aux mois réellement affichés par le graphe (fenêtre
 * « 12 / 24 derniers mois »), pour ne jamais citer un mois hors de l'écran.
 * La courbe elle-même n'est pas touchée. moisVisibles absent → inchangé.
 * (Tâche 4 du projet « Refonte de la page Opération », 05/12/2026.)
 */
export function limiterAuxMoisVisibles(production, moisVisibles) {
  if (!production || moisVisibles == null) return production;
  const vus = new Set(moisVisibles);
  return {
    ...production,
    trous: (production.trous || []).filter((m) => vus.has(m)),
    moisIncomplets: (production.moisIncomplets || []).filter((m) => vus.has(m.mois)),
  };
}
