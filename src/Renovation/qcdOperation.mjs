// ─────────────────────────────────────────────────────────────────────────────
// qcdOperation — voyants QCD d'une OPÉRATION (projet refonte-page-operation-
// fiche-chantier, tâche 2).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Le
// front importe la façade qcdOperation.js.
//
// Rien n'est recalculé ici : le QCD de chaque logement est celui de sa fiche
// chantier (qcdDepuisFinance du module qcd.mjs, mêmes entrées) avec ses
// corrections manuelles (lireOverridesQCD). Ce module ne fait que :
//   1. dire, pour chaque logement, le statut EFFECTIF de chaque sommet
//      (le statut forcé à la main prime, comme sur la fiche) ;
//   2. prendre le PLUS MAUVAIS des logements, sommet par sommet et au global.
//
// Règles du fichier projet :
//   - rouge > orange > vert ; gris = indéterminé ;
//   - logements « À l'étude » et « Perdu » exclus (règle unique
//     estChantierActif, terminés compris) ;
//   - un logement gris ne rend JAMAIS l'opération verte : si tous les autres
//     sont verts, l'opération est grise (« incomplet ») et le logement est
//     nommé ;
//   - opération sans logement actif : état explicite « aucun », jamais vert.
// ─────────────────────────────────────────────────────────────────────────────
import { qcdDepuisFinance, lireOverridesQCD, QCD_VERT, QCD_ORANGE, QCD_ROUGE, QCD_GRIS } from "./qcd.mjs";
import { estChantierActif } from "./chantierActif.mjs";

export const AXES_QCD = Object.freeze(["qualite", "cout", "delai"]);

// Gravité pour « le plus mauvais » parmi les statuts CONNUS.
const GRAVITE = { [QCD_VERT]: 0, [QCD_ORANGE]: 1, [QCD_ROUGE]: 2 };
const STATUTS_VALIDES = [QCD_VERT, QCD_ORANGE, QCD_ROUGE, QCD_GRIS];

/**
 * QCD d'un logement, avec EXACTEMENT les entrées de la fiche chantier.
 *   brut       : finance.brut de computeChantierFinance (null = pas de finance)
 *   qualiteCtx : { reserves, controles, todayISO } — lignes des tables
 *                reserves / controles_groupe, comme la fiche
 *   meta       : phasage.plan_travaux.meta (corrections manuelles)
 *   indisponible : raison (texte) quand on ne peut pas garantir le même
 *                résultat que la fiche → aucun voyant calculé.
 * Renvoie { disponible, raison, qcd, overrides }.
 */
export function qcdLogement({ brut = null, qualiteCtx = {}, meta = null, indisponible = null } = {}) {
  if (indisponible) return { disponible: false, raison: String(indisponible), qcd: null, overrides: lireOverridesQCD(null) };
  if (!brut) return { disponible: false, raison: "Chiffres du logement absents.", qcd: null, overrides: lireOverridesQCD(null) };
  return { disponible: true, raison: null, qcd: qcdDepuisFinance(brut, qualiteCtx), overrides: lireOverridesQCD(meta) };
}

/** Statut effectif d'un sommet : le forcé à la main prime ; indisponible = gris. */
export function statutEffectif(qcdLog, axe) {
  if (!qcdLog || !qcdLog.disponible) return QCD_GRIS;
  const ov = qcdLog.overrides?.[axe];
  if (ov && STATUTS_VALIDES.includes(ov.statut)) return ov.statut;
  const s = qcdLog.qcd?.[axe]?.statut;
  return STATUTS_VALIDES.includes(s) ? s : QCD_GRIS;
}

/** Le plus mauvais d'une liste de statuts : rouge > orange ; gris empêche le vert. */
export function pireStatut(statuts) {
  const liste = (statuts || []).filter((s) => STATUTS_VALIDES.includes(s));
  if (!liste.length) return QCD_GRIS;
  const connus = liste.filter((s) => s !== QCD_GRIS);
  if (connus.length) {
    const pire = connus.reduce((a, b) => (GRAVITE[b] > GRAVITE[a] ? b : a));
    if (pire !== QCD_VERT) return pire;
  }
  // Que du vert et du gris (ou que du gris) : jamais vert s'il reste un gris.
  return liste.includes(QCD_GRIS) ? QCD_GRIS : QCD_VERT;
}

const nomLogement = (l) => ({ id: l.id, nom: l.nom });

/**
 * Agrégat de l'opération.
 *   logements : [{ id, nom, statut, archive_le?, qcd: résultat de qcdLogement }]
 * Renvoie {
 *   etat: "aucun" | "calcule",
 *   pris: [{ id, nom, statuts: { qualite, cout, delai, global } }],
 *   exclus: [{ id, nom }],
 *   axes: { qualite|cout|delai: { statut, determinants, incomplets } },
 *   global: { statut, determinants, incomplets },
 * }
 * determinants = logements qui donnent ce statut (rouge → les rouges, etc.) ;
 * incomplets = logements gris sur ce sommet (toujours listés, même quand un
 * autre logement est orange ou rouge : leur état réel n'est pas connu).
 */
export function agregerQCDOperation(logements = []) {
  const liste = Array.isArray(logements) ? logements : [];
  const actifs = liste.filter((l) => estChantierActif(l, { inclureTermines: true }));
  const exclus = liste.filter((l) => !estChantierActif(l, { inclureTermines: true })).map(nomLogement);

  const pris = actifs.map((l) => {
    const statuts = {};
    AXES_QCD.forEach((a) => { statuts[a] = statutEffectif(l.qcd, a); });
    statuts.global = pireStatut(AXES_QCD.map((a) => statuts[a]));
    return { ...nomLogement(l), disponible: !!l.qcd?.disponible, raison: l.qcd?.raison || null, statuts };
  });

  const vide = { statut: null, determinants: [], incomplets: [] };
  if (!pris.length) {
    return {
      etat: "aucun", pris, exclus,
      axes: Object.fromEntries(AXES_QCD.map((a) => [a, { ...vide }])),
      global: { ...vide },
    };
  }

  const resumer = (cle) => {
    const statut = pireStatut(pris.map((p) => p.statuts[cle]));
    return {
      statut,
      determinants: pris.filter((p) => p.statuts[cle] === statut).map(nomLogement),
      incomplets: pris.filter((p) => p.statuts[cle] === QCD_GRIS).map(nomLogement),
    };
  };
  return {
    etat: "calcule", pris, exclus,
    axes: Object.fromEntries(AXES_QCD.map((a) => [a, resumer(a)])),
    global: resumer("global"),
  };
}
