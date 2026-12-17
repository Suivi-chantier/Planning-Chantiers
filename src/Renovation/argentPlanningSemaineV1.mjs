// ─────────────────────────────────────────────────────────────────────────────
// Argent PRÉVU par le Planning semaine (demande de François du 04/12/2026).
//
// Pour chaque ligne de planning liée à une tâche du phasage :
//   argent prévu = valeur au devis de la tâche × part de la tâche posée ce jour
//   part posée   = heures de main-d'œuvre de la ligne (durée × nb d'ouvriers)
//                  ÷ heures prévues de la tâche,
//   plafonnée à ce qu'il reste à faire sur la tâche (100 % − avancement).
// Valeur au devis de la tâche : valeurDevisTache (chantierFinance.mjs), la
// MÊME pondération que la production réelle du Bilan (prix × avancement).
// C'est donc ce que la journée rapportera si le travail planifié est fait.
//
// Une impossibilité reste visible, jamais 0 € :
//   - ligne pas encore liée au phasage       → « non chiffrée » ;
//   - tâche introuvable / sans heures prévues → « non chiffrée » ;
//   - ligne sans durée                        → « non chiffrée » ;
//   - phasage du chantier illisible           → total inconnu.
// Rapportent 0 € pour de vrai (comme dans la production réelle) : les lignes
// libres (absence, trajet, « pas une tâche du chantier »), les tâches hors
// devis et les reprises.
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord.
// ─────────────────────────────────────────────────────────────────────────────

import { valeurDevisTache } from "../chantierFinance.mjs";
import { etatLiaisonLigne, lignesDeCellule } from "./liaisonPlanningV1.mjs";
import { EXPLICATION_PRODUCTION_SEMAINE, fmtEurJour } from "./productionJourneeV1.mjs";
import { complementSemaineSousTraitanceV1 } from "./productionSousTraiteeV1.mjs";

const round2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const str = v => (v == null ? "" : String(v).trim());

export const EXPLICATION_ARGENT_PREVU =
  "Argent prévu : ce que rapporteront les tâches planifiées si elles sont faites — la part du prix au devis "
  + "de chaque tâche du phasage correspondant aux heures posées (durée × nombre d'ouvriers ÷ heures prévues de la tâche), "
  + "sans dépasser ce qu'il reste à faire sur la tâche. Même calcul que la production du Bilan. "
  + "Une ligne pas encore liée au phasage ne peut pas être chiffrée : elle est comptée à part, jamais à 0 €. "
  + "Les lignes libres (absence, trajet…), les tâches hors devis et les reprises ne rapportent rien.";

export const fmtEur = v => {
  if (v == null) return "—";
  const r = Math.round(v);
  return `${r < 0 ? "−" : ""}${Math.abs(r).toLocaleString("fr-FR")} €`;
};

/** Index tache_id → { tache, ouvrage } des ouvrages d'un phasage. */
export function indexerTachesPhasage(ouvrages = []) {
  const idx = new Map();
  for (const o of Array.isArray(ouvrages) ? ouvrages : []) {
    for (const t of Array.isArray(o?.taches) ? o.taches : []) {
      if (t?.id != null && !idx.has(String(t.id))) idx.set(String(t.id), { tache: t, ouvrage: o });
    }
  }
  return idx;
}

/**
 * Argent prévu d'une ligne de planning.
 * @returns {{ statut: "chiffree"|"zero"|"non_liee"|"tache_introuvable"|"sans_heures"|"sans_duree", montant: number|null }}
 */
export function argentPrevuLigne({ ligne, ouvriersCase = [], index }) {
  const etat = etatLiaisonLigne(ligne);
  if (etat === "vide" || etat === "libre") return { statut: "zero", montant: 0 };
  if (etat === "a_lier") return { statut: "non_liee", montant: null };
  const e = index?.get(str(ligne.tache_id));
  if (!e) return { statut: "tache_introuvable", montant: null };
  const v = valeurDevisTache(e.tache, e.ouvrage);
  if (!v.compte) return { statut: "zero", montant: 0 };
  const duree = parseFloat(ligne.duree) || 0;
  if (duree <= 0) return { statut: "sans_duree", montant: null };
  if (!(v.heures > 0)) return { statut: "sans_heures", montant: null };
  const cibles = Array.isArray(ligne.ouvriers) && ligne.ouvriers.length > 0 ? ligne.ouvriers : (ouvriersCase || []);
  const heuresMO = duree * (cibles.length || 1);
  const resteFrac = Math.max(0, 100 - Math.max(0, Math.min(100, parseFloat(e.tache.avancement) || 0))) / 100;
  const frac = Math.min(heuresMO / v.heures, resteFrac);
  return { statut: "chiffree", montant: round2(v.valeur * frac) };
}

/**
 * Argent prévu d'un ensemble de cases (un jour, ou toute la semaine).
 * @param {Array}  args.cases     [{ chantierId, ouvriers, taches, planifie }]
 * @param {object} args.phasages  { [chantierId]: { ouvrages } } ; null = lecture impossible
 * @returns {{ total: number|null, totalConnu: number, nbNonChiffrees: number,
 *            chantiersIllisibles: number, texte: string, detail: string }}
 */
export function argentPrevuCases({ cases = [], phasages = null } = {}) {
  let totalConnu = 0, nbNonChiffrees = 0, nbChiffrees = 0, illisibles = new Set();
  const indexes = new Map();
  for (const c of Array.isArray(cases) ? cases : []) {
    const id = str(c?.chantierId);
    const lignes = lignesDeCellule(c);
    if (lignes.length === 0) continue;
    const aChiffrer = lignes.filter(l => etatLiaisonLigne(l) === "liee");
    let index = null;
    if (aChiffrer.length > 0) {
      if (phasages == null || !phasages[id]) {
        // Phasage absent ou illisible : chaque ligne liée reste non chiffrée.
        if (phasages == null) illisibles.add(id);
      } else {
        if (!indexes.has(id)) indexes.set(id, indexerTachesPhasage(phasages[id].ouvrages));
        index = indexes.get(id);
      }
    }
    for (const l of lignes) {
      const r = argentPrevuLigne({ ligne: l, ouvriersCase: c.ouvriers || [], index: index || new Map() });
      if (r.montant == null) nbNonChiffrees += 1;
      else { totalConnu = round2(totalConnu + r.montant); if (r.statut === "chiffree") nbChiffrees += 1; }
    }
  }
  const aDesLignes = (Array.isArray(cases) ? cases : []).some(c => lignesDeCellule(c).length);
  return resultatArgentPrevu({ totalConnu, nbNonChiffrees, nbChiffrees, chantiersIllisibles: illisibles.size, aDesLignes });
}

// Mise en forme commune d'un total d'argent prévu (une case, un jour, la
// semaine, ou un jour recomposé dans la fenêtre d'une case).
function resultatArgentPrevu({ totalConnu, nbNonChiffrees, nbChiffrees, chantiersIllisibles, aDesLignes }) {
  const total = chantiersIllisibles === 0 && nbNonChiffrees === 0 ? totalConnu : null;
  let texte;
  if (chantiersIllisibles > 0) texte = "prévu : phasage illisible";
  else if (nbChiffrees === 0 && nbNonChiffrees === 0) texte = totalConnu === 0 && aDesLignes ? fmtEur(0) : "—";
  else texte = fmtEur(totalConnu) + (nbNonChiffrees > 0 ? " +" : "");
  const detail = nbNonChiffrees > 0
    ? `${nbNonChiffrees} ligne${nbNonChiffrees > 1 ? "s" : ""} non chiffrée${nbNonChiffrees > 1 ? "s" : ""} (pas liée${nbNonChiffrees > 1 ? "s" : ""} au phasage ou sans durée) : le total est un minimum.`
    : "";
  return { total, totalConnu, nbNonChiffrees, nbChiffrees, chantiersIllisibles, aDesLignes, texte, detail };
}

/**
 * Total prévu de la JOURNÉE, tous chantiers, vu depuis la fenêtre d'une case
 * (demande de François du 17/12/2026) : les autres chantiers du jour tels
 * qu'enregistrés (argentPrevuCases, même chiffre que sous le jour dans la
 * grille) + la case en cours d'édition (brouillon). Une fois la case
 * enregistrée, c'est exactement le total affiché sous le jour.
 * @param {object|null|undefined} autres  argentPrevuCases des autres chantiers du jour (undefined = pas encore prêt)
 * @param {object|null} fenetre           argentPrevuFenetreV1(...)
 * @returns {null|object} null = chargement
 */
export function totalJourneeFenetreV1(args = {}) { return totalAvecFenetreV1(args); }

/**
 * Total prévu d'un ensemble de cases (journée ou SEMAINE, tous chantiers)
 * vu depuis la fenêtre d'une case : les autres cases telles qu'enregistrées
 * (argentPrevuCases, même chiffre que la grille) + la case en cours
 * d'édition. Semaine : ajouté le 17/12/2026 (demande de François).
 */
export function totalAvecFenetreV1({ autres, fenetre } = {}) {
  if (autres === undefined || !fenetre || fenetre.chargement || !fenetre.case) return null;
  if (autres === null) return { ...resultatArgentPrevu({ totalConnu: 0, nbNonChiffrees: 0, nbChiffrees: 0, chantiersIllisibles: 1, aDesLignes: true }) };
  const c = fenetre.case;
  return resultatArgentPrevu({
    totalConnu: round2((autres.totalConnu || 0) + (c.totalConnu || 0)),
    nbNonChiffrees: (autres.nbNonChiffrees || 0) + (c.nbNonChiffrees || 0),
    nbChiffrees: (autres.nbChiffrees || 0) + (c.nbChiffrees || 0),
    chantiersIllisibles: (autres.chantiersIllisibles || 0) + (c.chantiersIllisibles || 0),
    aDesLignes: !!(autres.aDesLignes || c.aDesLignes),
  });
}

// ── Argent RÉEL affiché par le Planning semaine (projet « production
// sous-traitée à part », tâche 4a). Aucun calcul ici : les chiffres viennent
// de productionSemaineV1 / productionJourneeV1 (useArgentPlanningSemaine.js)
// et la part sous-traitée du module productionSousTraiteeV1, exactement comme
// la case « Argent produit · semaine » de la Validation fin de journée :
// même ligne « dont nos équipes X € · dont sous-traitance Y € » (arrondis
// recomposés du module), même condition d'affichage, même explication.

/**
 * Case « Argent produit · semaine » et pastille « Réel » de la semaine.
 * @param {object} p
 * @param {string[]} p.joursPasses jours de la semaine déjà commencés
 * @param {object}   p.reel        reel de useArgentPlanningSemaine ({ charge, erreur, semaine })
 *                                 — semaine.separation = separerProductionSemaineV1(...)
 * @returns {null|{ texte: string, titre: string, dont: string|null }}
 */
export function reelSemainePlanningV1({ joursPasses = [], reel } = {}) {
  if (!Array.isArray(joursPasses) || joursPasses.length === 0) return null;
  if (!reel?.charge) return { texte: "…", titre: "Chargement de l'argent produit…", dont: null };
  if (reel.erreur || !reel.semaine) return { texte: "inconnu", titre: "Lecture des comptes rendus ou des relevés impossible.", dont: null };
  const s = reel.semaine;
  // fmtEurJour : même écriture que la case de la Validation (espace insécable avant « € »).
  const texte = s.nbChantiers === 0 ? "aucun relevé" : fmtEurJour(s.totalConnu) + (s.nbInconnus > 0 ? " +" : "");
  const c = complementSemaineSousTraitanceV1(s.separation);
  return {
    texte,
    titre: [s.texteBornes, s.texteInconnus, EXPLICATION_PRODUCTION_SEMAINE, c?.info].filter(Boolean).join("\n\n"),
    dont: c ? c.texteDont : null,
  };
}

/**
 * Pastille « Sous-traitance » d'un jour, à côté de la pastille « Réel » (nos
 * équipes, inchangée) : décision de la tâche 2b, mêmes textes que la case
 * « Sous-traitance du jour » de la Validation (sousTraitanceJourneeV1).
 * null quand aucun chantier sous-traité n'a avancé ce jour-là.
 * @returns {null|{ texte: string, titre: string }}
 */
export function sousTraitanceJourPlanningV1(stj) {
  if (!stj?.afficher) return null;
  return { texte: stj.texteValeur, titre: [stj.texteChantiers, stj.texteIncomplet, stj.explication].filter(Boolean).join("\n\n") };
}

// ── Fenêtre d'une case du Planning semaine (demande de François du
// 17/12/2026) : l'argent prévu de chaque tâche posée et de la case, avec
// EXACTEMENT les fonctions ci-dessus (argentPrevuLigne / argentPrevuCases),
// sur le brouillon en cours d'édition : le montant suit les heures et les
// ouvriers modifiés, et vaut celui de la grille une fois enregistré.

/**
 * Texte de l'argent prévu d'une ligne (null : rien à afficher — ligne vide
 * ou ligne libre, déjà expliquée par la fenêtre).
 * @param {{statut:string, montant:number|null}} r  argentPrevuLigne(...)
 * @param {object} ligne
 */
export function texteArgentLigneV1(r, ligne) {
  if (!r) return null;
  const etat = etatLiaisonLigne(ligne);
  if (etat === "vide" || etat === "libre") return null;
  switch (r.statut) {
    case "chiffree": return { texte: `prévu ${fmtEur(r.montant)}`, chiffre: true };
    case "zero": return { texte: "prévu 0 € (hors devis ou reprise)", chiffre: true };
    case "non_liee": return { texte: "prévu : non chiffrée (pas liée au phasage)", chiffre: false };
    case "tache_introuvable": return { texte: "prévu : non chiffrée (tâche introuvable dans le phasage)", chiffre: false };
    case "sans_heures": return { texte: "prévu : non chiffrée (tâche sans heures prévues)", chiffre: false };
    case "sans_duree": return { texte: "prévu : non chiffrée (indiquer une durée)", chiffre: false };
    default: return null;
  }
}

/**
 * Argent prévu d'une case en cours d'édition.
 * @param {object} p
 * @param {string} p.chantierId
 * @param {object} p.draft          brouillon de la case { ouvriers, taches, planifie }
 * @param {object|null|undefined} p.phasage  { ouvrages } ; undefined = pas encore chargé ; null = illisible
 * @returns {{ chargement: boolean, case: object|null, parLigne: Function }}
 */
export function argentPrevuFenetreV1({ chantierId, draft, phasage } = {}) {
  const id = str(chantierId);
  const cell = { chantierId: id, ouvriers: draft?.ouvriers || [], taches: draft?.taches, planifie: draft?.planifie };
  const aLier = lignesDeCellule(cell).some(l => etatLiaisonLigne(l) === "liee");
  if (aLier && phasage === undefined) return { chargement: true, case: null, parLigne: () => null };
  const index = phasage ? indexerTachesPhasage(phasage.ouvrages) : new Map();
  const res = argentPrevuCases({ cases: [cell], phasages: phasage === null ? null : { [id]: phasage || { ouvrages: [] } } });
  return {
    chargement: false,
    case: res,
    parLigne: ligne => (phasage === null && etatLiaisonLigne(ligne) === "liee"
      ? { texte: "prévu : non chiffrée (phasage illisible)", chiffre: false }
      : texteArgentLigneV1(argentPrevuLigne({ ligne, ouvriersCase: cell.ouvriers, index }), ligne)),
  };
}
