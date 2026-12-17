// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — « Hauteurs par pièce » (onglet Plan › Contraintes, demande de
// François du 17/12/2026 : « il peut y avoir plusieurs hauteurs sous plafond
// dans un même étage »). Module PUR (aucune base, aucune horloge) ; façade
// hauteursPieces.js pour l'écran (BlocHauteursPieces.jsx).
//
// Rien n'est calculé ici :
// - pièces, noms et surfaces : resumePlan (affichagePlan.mjs), surfaces du moteur ;
// - hauteur propre d'une pièce : sa contrainte « Hauteur sous plafond »
//   rattachée (une seule par pièce, référentiel) ;
// - hauteur utilisée par la découpe : hauteurPiece du générateur
//   (generateur/hauteurs.mjs : hauteur propre CONFIRMÉE, sinon celle du niveau),
//   avec la hauteur du niveau au format du générateur (niveauGenerateur).
// Une hauteur absente s'écrit « non mesurée » : jamais une valeur par défaut
// présentée comme mesurée.
//
// Saisie : EXACTEMENT les opérations de la fiche de la pièce (outilsSaisie.mjs) :
// - pièce sans hauteur propre : « Ajouter une contrainte rattachée » (opRattacher)
//   puis « Enregistrer les valeurs » (opValeurs) sur la contrainte créée, dans
//   une seule version (une seule annulation) : l'identifiant de la contrainte
//   est fixé avant l'envoi ;
// - hauteur propre existante : « Enregistrer les valeurs » (opValeurs) ;
// - champ vidé : « Supprimer la contrainte » (opSupprimer) — retour à la hauteur
//   du niveau ;
// - état : liste « Confirmation » de la fiche (opConfirmation), mêmes libellés.
// ─────────────────────────────────────────────────────────────────────────────

import { BY_TYPE } from "../../regles/catalogue.mjs";
import { hauteurPiece } from "../../generateur/hauteurs.mjs";
import { contraintesDe } from "../../etat/operations.mjs";
import { LIBELLE_CONFIRMATION, opConfirmation, opRattacher, opSupprimer, opValeurs } from "../../contraintes/outilsSaisie.mjs";
import { resumePlan, texteSurface } from "../plan/affichagePlan.mjs";
import { niveauGenerateur } from "../decoupes/decoupes.mjs";

export const TYPE_HSP = "CEILING_HEIGHT";
export const CONFIRMEE = "CONFIRMED";
export const TITRE_HAUTEURS = "Hauteurs par pièce";
export const ANCRE_HAUTEURS = "plan-hauteurs-pieces";
export const NON_MESUREE = "non mesurée";
export const AIDE_RAMPANT = "Plafond en pente (combles) : dessinez un Rampant sur le plan (sur ordinateur).";
export const AIDE_CONFIRMATION = "Une hauteur saisie ici est « Confirmée », comme dans la fiche de la pièce. "
  + "Une hauteur à confirmer (observée, supposée ou inconnue) n'est pas utilisée par la découpe : elle prend alors la hauteur du niveau.";
export const AIDE_VIDER = "Champ vidé puis « Enregistrer » : la pièce reprend la hauteur du niveau (annulable).";
export { LIBELLE_CONFIRMATION };

/** Mètres → « 2,62 m » (deux décimales, virgule) ; null si absent. */
export function texteMetres(v) {
  if (v === null || v === undefined || v === "" || !Number.isFinite(Number(v))) return null;
  return `${Number(v).toFixed(2).replace(".", ",")} m`;
}
/** Valeur → texte du champ (« 2,62 ») ; vide si absente. */
export const saisieMetres = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

/** Texte saisi (format français « 2,62 » ou « 2.62 ») → { vide, valeur, texte, erreur }. */
export function lireHauteur(texte) {
  const brut = String(texte ?? "").trim().replace(/\s+/g, "");
  if (brut === "") return { vide: true, valeur: null, texte: "", erreur: null };
  if (!/^\d+([.,]\d+)?$/.test(brut)) return { vide: false, valeur: null, texte: brut, erreur: "Hauteur illisible : écrivez par exemple 2,62." };
  const valeur = Number(brut.replace(",", "."));
  if (!(valeur > 0)) return { vide: false, valeur: null, texte: brut, erreur: "La hauteur doit être supérieure à 0." };
  return { vide: false, valeur, texte: brut.replace(".", ","), erreur: null };
}

/** Hauteur du niveau telle que la lit la découpe (null = non mesurée). */
export const hauteurNiveau = (niveau) => niveauGenerateur(niveau, { version: null }).ceiling_height_m;

/**
 * Lignes du bloc : une par pièce du plan (ordre et noms du résumé du plan ; `noms` : noms du PDF iMapper).
 * → [{ id, nom, surface, propre: { id, valeur, confirmation, verrouillee } | null,
 *      source: "propre" | "niveau" | "non_mesuree", texte, etat, aConfirmer,
 *      decoupe (texte de la hauteur prise par la découpe), verrouillee }]
 */
export function lignesHauteurs(etat, niveau, { noms = null } = {}) {
  const hNiveau = hauteurNiveau(niveau);
  const tNiveau = texteMetres(hNiveau);
  return resumePlan(etat, null, { noms }).pieces.map((p) => {
    const o = etat.objects[p.id] || {};
    const [cid, c] = contraintesDe(etat, p.id, TYPE_HSP)[0] || [];
    const propre = cid ? { id: cid, valeur: c.values?.height_m ?? null, confirmation: c.confirmation, verrouillee: !!c.locked } : null;
    const tPropre = propre ? texteMetres(propre.valeur) : null;
    const source = tPropre ? "propre" : tNiveau ? "niveau" : "non_mesuree";
    const texte = source === "propre" ? tPropre : source === "niveau" ? `hauteur du niveau (${tNiveau})` : NON_MESUREE;
    const hDecoupe = hauteurPiece(etat, p.id, hNiveau);
    const aConfirmer = !!propre && propre.confirmation !== CONFIRMEE;
    return {
      id: p.id, nom: p.nom, surface: texteSurface(p.surface), propre, source, texte,
      etat: propre ? LIBELLE_CONFIRMATION[propre.confirmation] ?? propre.confirmation : null, aConfirmer,
      decoupe: texteMetres(hDecoupe) ?? NON_MESUREE,
      verrouillee: !!o.locked || !!propre?.verrouillee,
    };
  });
}

/** Résumé en tête du bloc : « 3 pièces · 1 hauteur propre · 2 à la hauteur du niveau ». */
export function resumeHauteurs(lignes) {
  const n = (k) => lignes.filter((l) => l.source === k).length;
  const parts = [`${lignes.length} pièce${lignes.length > 1 ? "s" : ""}`];
  if (n("propre")) parts.push(`${n("propre")} hauteur${n("propre") > 1 ? "s" : ""} propre${n("propre") > 1 ? "s" : ""}`);
  if (n("niveau")) parts.push(`${n("niveau")} à la hauteur du niveau`);
  if (n("non_mesuree")) parts.push(`${n("non_mesuree")} ${NON_MESUREE}${n("non_mesuree") > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

const pieces = (n) => `${n} pièce${n > 1 ? "s" : ""}`;

/**
 * Compteur des hauteurs de la colonne de droite du plan et de la revue (tâche 1 du projet
 * plan-decoupe-premiers-retours) : la revue du moteur compte les pièces SANS hauteur propre
 * (revue.rooms_without_ceiling_height, sortie inchangée) ; l'écran dit ce que cela veut dire.
 * Une pièce sans hauteur propre prend celle du niveau : « 6 pièces à la hauteur du niveau (2,67 m) » ;
 * niveau sans hauteur : « 6 pièces : hauteur non mesurée » ; les autres : « 1 pièce avec sa propre hauteur ».
 * → [{ cle: "niveau" | "non_mesuree" | "propre", texte }] (vide s'il n'y a aucune pièce).
 */
export function compteHauteurs({ nbPieces, sansHauteurPropre, niveau }) {
  const sans = Math.max(0, Math.min(nbPieces, sansHauteurPropre));
  const avec = nbPieces - sans;
  const h = texteMetres(hauteurNiveau(niveau || {}));
  const out = [];
  if (sans) out.push(h ? { cle: "niveau", texte: `${pieces(sans)} à la hauteur du niveau (${h})` } : { cle: "non_mesuree", texte: `${pieces(sans)} : hauteur ${NON_MESUREE}` });
  if (avec) out.push({ cle: "propre", texte: `${pieces(avec)} avec ${avec > 1 ? "leur" : "sa"} propre hauteur` });
  return out;
}

/**
 * Opérations d'une saisie de hauteur dans la ligne (mêmes opérations que la fiche).
 * `nouvelId` : identifiant donné à la contrainte créée (pièce sans hauteur propre).
 * → { ops: [...], nouvelId (si création) } | { ops: [] } (rien à faire)
 *   | { refus: "…" } (lecture seule, pièce verrouillée, saisie illisible).
 */
export function operationsSaisie(ligne, texte, { lectureSeule = false, nouvelId = null } = {}) {
  if (lectureSeule) return { refus: "Consultation seule : la hauteur ne peut pas être modifiée." };
  if (ligne.verrouillee) return { refus: "Pièce ou hauteur verrouillée : déverrouillez-la dans sa fiche pour la modifier." };
  const h = lireHauteur(texte);
  if (h.erreur) return { refus: h.erreur };
  const p = ligne.propre;
  if (h.vide) return { ops: p ? [opSupprimer(p.id)] : [] };
  if (p && Number(p.valeur) === h.valeur) return { ops: [] };
  const saisie = { height_m: h.texte };
  if (p) return { ops: [opValeurs(p.id, TYPE_HSP, saisie)] };
  if (!nouvelId) return { refus: "Identifiant de la nouvelle hauteur manquant." };
  return { ops: [opRattacher(ligne.id, TYPE_HSP), opValeurs(nouvelId, TYPE_HSP, saisie)], nouvelId };
}

/** Changement d'état (liste « Confirmation » de la fiche). */
export function operationsConfirmation(ligne, valeur, { lectureSeule = false } = {}) {
  if (lectureSeule || ligne.verrouillee || !ligne.propre) return { refus: "La confirmation ne peut pas être modifiée ici." };
  if (!(valeur in LIBELLE_CONFIRMATION) || valeur === ligne.propre.confirmation) return { ops: [] };
  return { ops: [opConfirmation(ligne.propre.id, valeur)] };
}

/** Libellé du type, lu dans le référentiel (« Hauteur sous plafond »). */
export const LIBELLE_HSP = BY_TYPE[TYPE_HSP].label;
