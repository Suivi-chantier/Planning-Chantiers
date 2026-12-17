// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — contenu d'une carte de niveau de l'onglet « Niveaux » (projet
// design-profero-plan, tâche 5, constats A2 et F2 de l'audit).
// Module pur : aucune base, aucune horloge, aucun effet de bord. Tout arrive en
// paramètre, déjà lu par l'écran de l'étude :
//   - le niveau (division_niveaux : libellé, étage, altitude, plancher, hauteur sous plafond) ;
//   - les versions courantes des plans (importDonnees, versionsCourantesEtude) ;
//   - les statuts de la géométrie (niveauxDonnees, statutsNiveauxEtude).
// Rien n'est recalculé : on range ces valeurs pour l'affichage.
//
// Une impossibilité reste visible : une hauteur vide est « inconnue » (jamais
// vide ni 0) ; des versions pas encore lues ou illisibles ne s'affichent jamais
// « aucun plan » ; un statut de géométrie illisible est « statut inconnu ».
// Action principale selon l'état : « Importer le relevé » (aucun plan),
// « Ouvrir le plan » (plan importé) ; sinon un simple lien vers l'onglet Plan.
// ─────────────────────────────────────────────────────────────────────────────
import { afficherMetres } from "../saisieNiveau.mjs";
import { etageOuNull, libelleEtage } from "../vocabulaire.mjs";

export const HAUTEURS_NIVEAU = Object.freeze([
  Object.freeze({ cle: "altitude_m", libelle: "Altitude Z", vide: "inconnue" }),
  Object.freeze({ cle: "epaisseur_plancher_m", libelle: "Épaisseur plancher", vide: "inconnue" }),
  // La hauteur sous plafond se mesure à la visite : vide = « non mesurée » (jamais une valeur par défaut).
  Object.freeze({ cle: "hsp_m", libelle: "Hauteur sous plafond", vide: "non mesurée" }),
]);

/** Hauteurs d'un niveau → [{ cle, libelle, valeur }], valeur « inconnue » (HSP : « non mesurée ») quand vide. */
export function hauteursNiveau(niveau) {
  return HAUTEURS_NIVEAU.map((h) => {
    const v = afficherMetres(niveau?.[h.cle]);
    return { cle: h.cle, libelle: h.libelle, valeur: v ?? h.vide, inconnue: v === null };
  });
}

/** Étage d'un niveau → { valeur: « 1er étage »… ou « étage inconnu », inconnu }. */
export function etageCarte(niveau) {
  const inconnu = etageOuNull(niveau?.etage) === null;
  return { valeur: libelleEtage(niveau?.etage), inconnu };
}

// « 2026-12-16T10:42:00Z » → « 16/12/2026 » (sans horloge ni fuseau : la date écrite en base).
const dateCourte = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};

/** Résumé de la version courante, lu tel quel : origine et date. null si rien à dire. */
export function resumeVersion(version) {
  if (!version) return null;
  const d = dateCourte(version.created_at);
  const quoi = version.origine === "IMPORT" ? "Relevé importé" : "Plan modifié";
  return d ? `${quoi} le ${d}` : quoi;
}

/**
 * État d'une carte de niveau.
 * plans : { charge, parNiveau, erreur } ; statuts : { charge, parNiveau, erreur } (ou null).
 * → { plan: { etat: "lecture"|"illisible"|"aucun"|"present", texte, version },
 *     geometrie: null | { etat: "lecture"|"inconnu"|"statut", statut },
 *     resume, action: { cle: "importer"|"ouvrir"|"onglet", libelle, principal } }
 */
export function etatCarteNiveau({ niveau, plans, statuts = null, lectureSeule = false }) {
  const id = niveau?.id;
  let plan;
  if (!plans || !plans.charge) plan = { etat: "lecture", texte: "Plan : lecture en cours…", version: null };
  else if (plans.erreur) plan = { etat: "illisible", texte: "Plan : état inconnu (versions illisibles)", version: null };
  else if (plans.parNiveau?.[id]) plan = { etat: "present", texte: `Plan version ${plans.parNiveau[id].version}`, version: plans.parNiveau[id] };
  else plan = { etat: "aucun", texte: "Aucun plan", version: null };

  let geometrie = null;
  if (plan.etat === "present") {
    if (!statuts || !statuts.charge) geometrie = { etat: "lecture", statut: null };
    else if (statuts.erreur || !statuts.parNiveau?.[id]?.geometry?.status) geometrie = { etat: "inconnu", statut: null };
    else geometrie = { etat: "statut", statut: statuts.parNiveau[id].geometry.status };
  }

  let action;
  if (plan.etat === "present") action = { cle: "ouvrir", libelle: "Ouvrir le plan", principal: true };
  else if (plan.etat === "aucun" && !lectureSeule) action = { cle: "importer", libelle: "Importer le relevé", principal: true };
  else action = { cle: "onglet", libelle: "Onglet Plan", principal: false };

  return { plan, geometrie, resume: resumeVersion(plan.version), action };
}
