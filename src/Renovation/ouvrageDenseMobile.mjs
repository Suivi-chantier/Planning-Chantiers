// ─────────────────────────────────────────────────────────────────────────────
// Ouvrage « dense » sur téléphone (projet « Phasage sur téléphone, interface
// repensée (v2) », tâche 1 ; docs/projets/phasage-mobile-v2.md).
//
// Une tâche = une ligne fine. Ce module range les tâches d'un ouvrage en
// deux groupes — à faire (avancement < 100) en haut, finies en dessous — et
// calcule les compteurs des filtres « À faire · N », « Dépassées · N »,
// « Finies · N ». Il ne calcule AUCUN chiffre nouveau :
//   - avancement affiché : même lecture que la carte et la ligne ordinateur
//     (entier borné à 0-100, un avancement jamais saisi reste 0 %) ;
//   - dépassement : la règle de couleur de l'écran, couleurDepassement
//     (src/chantierFinance.mjs), appliquée aux heures réelles / prévues que
//     l'écran lit déjà (tacheHeuresReelles / tacheHeuresVendues) ; une tâche
//     hors devis n'est jamais comparée ; sans heures prévues, jamais un
//     dépassement (« — ») ;
//   - ordre : celui du phasage, inchangé à l'intérieur de chaque groupe.
//
// Module PUR (façade ouvrageDenseMobile.js) : aucun accès Supabase, aucune
// horloge, aucun effet de bord. Les données arrivent en paramètre : pour
// chaque tâche, les heures déjà lues par l'écran.
// ─────────────────────────────────────────────────────────────────────────────

import { couleurDepassement, fmtH } from "../chantierFinance.mjs";

export const FILTRE_A_FAIRE = "a-faire";
export const FILTRE_DEPASSEES = "depassees";
export const FILTRE_FINIES = "finies";
export const FILTRES_OUVRAGE_DENSE = [FILTRE_A_FAIRE, FILTRE_DEPASSEES, FILTRE_FINIES];

// Préférence locale « tâches finies dépliées » (dépliées par défaut).
export const CLE_FINIES_DEPLIEES = "p2_finies_depliees";
export const lireFiniesDepliees = (valeur) => valeur !== "0";

/** Avancement affiché d'une tâche : même lecture que la carte et l'ordinateur. */
export const avancementLigne = (t) => Math.max(0, Math.min(100, parseInt(t?.avancement) || 0));

/** Heures arrondies à 0,1 h pour l'affichage (même arrondi que la carte). */
export const heureCourte = (h) => fmtH(Math.round((parseFloat(h) || 0) * 10) / 10);

/**
 * Situation des heures d'une tâche.
 * @param {{ heuresReelles:number, heuresVendues:number, horsDevis:boolean }} m
 * @returns {{ cas:"hors-devis"|"comparees"|"sans-prevu"|"aucune", couleur:string|null, depassee:boolean }}
 */
export function heuresLigne(m) {
  const hr = parseFloat(m?.heuresReelles) || 0;
  const hv = parseFloat(m?.heuresVendues) || 0;
  if (m?.horsDevis) return { cas: "hors-devis", couleur: null, depassee: false };
  if (!(hr > 0 || hv > 0)) return { cas: "aucune", couleur: null, depassee: false };
  const couleur = couleurDepassement(hr, hv);
  return { cas: hv > 0 ? "comparees" : "sans-prevu", couleur, depassee: couleur != null };
}

/**
 * Libellé court des heures d'une ligne : « 2,1 / 3,0 h », « 1,5 / — h » sans
 * prévu, « 1,5 h · hors devis », rien (null) quand la tâche n'a aucune heure.
 */
export function libelleHeuresLigne(m) {
  const hr = parseFloat(m?.heuresReelles) || 0;
  const hv = parseFloat(m?.heuresVendues) || 0;
  const h = heuresLigne(m);
  if (h.cas === "hors-devis") return `${hr > 0 ? `${heureCourte(hr)} h · ` : ""}hors devis`;
  if (h.cas === "aucune") return null;
  return `${heureCourte(hr)} / ${hv > 0 ? heureCourte(hv) : "—"} h`;
}

/** Libellé complet (infobulle, lecteur d'écran) : « 2,1 h faites / 3 h prévues ». */
export function libelleHeuresComplet(m) {
  const hr = parseFloat(m?.heuresReelles) || 0;
  const hv = parseFloat(m?.heuresVendues) || 0;
  const h = heuresLigne(m);
  if (h.cas === "hors-devis") return `${hr > 0 ? `${heureCourte(hr)} h faites · ` : ""}hors devis`;
  if (h.cas === "aucune") return null;
  return `${heureCourte(hr)} h faites / ${hv > 0 ? `${heureCourte(hv)} h prévues` : "— h prévues"}${h.depassee ? " (dépassé)" : ""}`;
}

/**
 * Lignes de l'ouvrage, dans l'ordre reçu.
 * @param {Array<{ tache:object, heuresReelles:number, heuresVendues:number, horsDevis:boolean }>} entrees
 */
export function lignesOuvrage(entrees) {
  return (entrees || []).map((e) => {
    const avancement = avancementLigne(e.tache);
    const heures = heuresLigne(e);
    return { ...e, avancement, finie: avancement >= 100, depassee: heures.depassee, heures };
  });
}

/** Compteurs des filtres, sur les mêmes lignes que l'affichage. */
export function compteursOuvrage(lignes) {
  let aFaire = 0, depassees = 0, finies = 0;
  for (const l of lignes || []) {
    if (l.finie) finies += 1; else aFaire += 1;
    if (l.depassee) depassees += 1;
  }
  return { [FILTRE_A_FAIRE]: aFaire, [FILTRE_DEPASSEES]: depassees, [FILTRE_FINIES]: finies };
}

/** Un appui active le filtre ; un second appui sur le même revient à la vue normale. */
export const basculerFiltre = (actuel, touche) => (actuel === touche ? null : touche);

/**
 * Ce que montre l'écran.
 *   - vue normale (filtre null) : à faire en haut (lignes pleines), puis le
 *     repli « Finies · N » et, s'il est déplié, les finies (lignes fines) ;
 *   - « À faire » : les seules tâches à faire ;
 *   - « Dépassées » : les tâches dépassées, à faire puis finies ;
 *   - « Finies » : les seules tâches finies (lignes fines), sans repli.
 * @returns {{ compteurs, pleines:Array, finies:Array, repli:null|{ nombre:number, deplie:boolean }, vide:null|string }}
 */
export function vueOuvrageDense(entrees, { filtre = null, finiesDepliees = true } = {}) {
  const lignes = lignesOuvrage(entrees);
  const compteurs = compteursOuvrage(lignes);
  const aFaire = lignes.filter((l) => !l.finie);
  const finies = lignes.filter((l) => l.finie);
  let vue;
  if (filtre === FILTRE_A_FAIRE) {
    vue = { pleines: aFaire, finies: [], repli: null, vide: aFaire.length ? null : "Aucune tâche à faire dans cet ouvrage." };
  } else if (filtre === FILTRE_DEPASSEES) {
    const p = aFaire.filter((l) => l.depassee);
    const f = finies.filter((l) => l.depassee);
    vue = { pleines: p, finies: f, repli: null, vide: p.length + f.length ? null : "Aucune tâche dépassée dans cet ouvrage." };
  } else if (filtre === FILTRE_FINIES) {
    vue = { pleines: [], finies, repli: null, vide: finies.length ? null : "Aucune tâche finie dans cet ouvrage." };
  } else {
    vue = {
      pleines: aFaire,
      finies: finiesDepliees ? finies : [],
      repli: finies.length ? { nombre: finies.length, deplie: !!finiesDepliees } : null,
      vide: aFaire.length || !lignes.length ? null : "Toutes les tâches de cet ouvrage sont finies.",
    };
  }
  return { compteurs, ...vue };
}
