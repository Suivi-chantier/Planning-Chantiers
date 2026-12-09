// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — relevé technique (tâche 11b) : fiches A–F
// versionnées et lectures du bilan de préparation.
//
// Fiches : table division_fiches_releve, en ajout seul. Enregistrer, annuler ou
// rétablir AJOUTE la version suivante (calcul pur : src/Division/releve/fiches.mjs,
// écriture : enregistrerFicheReleve de reglagesDonnees.js). Verrou optimiste :
// si une autre saisie a pris le numéro entre-temps, rien n'est écrit et la
// réponse porte `conflit: true` (l'écran recharge).
//
// Les équipements posés sur le plan sont des contraintes du plan : ils passent
// par executerActionPlan (editionPlanDonnees.js), pas par ce fichier.
// Aucune autre table que division_* ; la base n'est pas modifiée.
// Chaque fonction renvoie { …, erreur } et ne lève pas (convention de commun.js).
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";
import { enregistrerFicheReleve, lireReglagesGammes } from "./reglagesDonnees.js";
import { lireVersionCourante, listerValidations } from "./planDonnees.js";
import { argumentsEnregistrement, lireFiche as lireFichePure, preparerAnnulerRetablir, preparerEnregistrement, vueFiche } from "../releve/fiches.js";
import { controlerDemandeRattachement } from "../releve/rattachement.js";

const COLS = "id, etude_id, portee, batiment_id, niveau_id, version, version_parent, pile_retablir, origine, donnees, rattachement, created_at";
export const MSG_CONFLIT_FICHE = "La fiche a été modifiée entre-temps : rechargez (rien n'a été écrasé).";

/** Historique complet d'une fiche (toutes les versions, données comprises) → { historique, erreur }. */
export async function lireHistoriqueFiche(client, { etudeId, portee, cibleId }) {
  let q = client.from("division_fiches_releve").select(COLS).eq("etude_id", etudeId).eq("portee", portee);
  q = portee === "BUILDING" ? q.eq("batiment_id", cibleId) : q.eq("niveau_id", cibleId);
  const { data, erreur } = await executer(q.order("version", { ascending: true }));
  return { historique: data || [], erreur };
}

/**
 * Fiche telle que l'écran l'affiche (version, données, rattachement, annuler / rétablir) → { fiche, code, erreur }.
 * Une cible hors de l'étude (`niveauxEtude` / `batimentsEtude`) est refusée (NOT_FOUND), comme dans l'original.
 */
export async function lireFiche(client, { etudeId, portee, cibleId, niveauxEtude = null, batimentsEtude = null }) {
  const h = await lireHistoriqueFiche(client, { etudeId, portee, cibleId });
  if (h.erreur) return { fiche: null, code: null, erreur: h.erreur };
  const r = lireFichePure({ historique: h.historique, portee, cibleId, niveauxEtude, batimentsEtude });
  return r.erreur ? { fiche: null, code: r.erreur.code, erreur: r.erreur.message } : { fiche: r.fiche, code: null, erreur: null };
}

async function ecrire(client, { etudeId, portee, cibleId, prepare }) {
  const h = await lireHistoriqueFiche(client, { etudeId, portee, cibleId });
  if (h.erreur) return { fiche: null, conflit: false, code: null, erreur: h.erreur };
  const p = prepare(h.historique);
  if (p.erreur) {
    const conflit = p.erreur.code === "VERSION_CONFLICT";
    return { fiche: null, conflit, code: p.erreur.code, erreur: p.erreur.message };
  }
  const r = await enregistrerFicheReleve(client, argumentsEnregistrement({ etudeId, portee, cibleId, ligne: p.ligne }));
  if (r.erreur) return { fiche: null, conflit: r.conflit, code: r.conflit ? "VERSION_CONFLICT" : null, erreur: r.conflit ? MSG_CONFLIT_FICHE : r.erreur };
  return { fiche: vueFiche(portee, cibleId, r.ligne), conflit: false, code: null, erreur: null };
}

/**
 * Enregistrement progressif d'une fiche (champs fournis seulement ; tout ou rien) → { fiche, conflit, code, erreur }.
 * `data` : { cle: { value, status } } ; `alignment` : demande de rattachement (niveau) ou null.
 * `niveauxEtude` / `batimentsEtude` : identifiants de l'étude (une cible ou une référence d'ailleurs est refusée).
 */
export function enregistrerFiche(client, { etudeId, portee, cibleId, versionBase, data = null, alignment = null,
  niveauxEtude = null, batimentsEtude = null }) {
  const borne = alignment ? controlerDemandeRattachement(alignment) : null; // bornes de l'API de Profero Plan
  if (borne) return Promise.resolve({ fiche: null, conflit: false, code: borne.code, erreur: borne.message });
  return ecrire(client, { etudeId, portee, cibleId,
    prepare: (historique) => preparerEnregistrement({ historique, portee, cibleId, versionBase, data, alignment, niveauxEtude, batimentsEtude }) });
}

/** Annuler (redo = false) ou rétablir (redo = true) la dernière saisie d'une fiche → { fiche, conflit, code, erreur }. */
export const annulerRetablirFiche = (client, { etudeId, portee, cibleId, versionBase, redo, niveauxEtude = null, batimentsEtude = null }) =>
  ecrire(client, { etudeId, portee, cibleId,
    prepare: (historique) => preparerAnnulerRetablir({ historique, portee, cibleId, versionBase, redo, niveauxEtude, batimentsEtude }) });

/** Fiches en vigueur de tous les niveaux de l'étude (rattachements, projection) → { parNiveau: { id: fiche }, erreur }. */
export async function lireFichesNiveaux(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_fiches_releve").select(COLS)
    .eq("etude_id", etudeId).eq("portee", "LEVEL").order("version", { ascending: false }));
  if (erreur) return { parNiveau: {}, erreur };
  const parNiveau = {};
  for (const l of data || []) if (!parNiveau[l.niveau_id]) parNiveau[l.niveau_id] = vueFiche("LEVEL", l.niveau_id, l);
  return { parNiveau, erreur: null };
}

/**
 * Tout ce que lit le bilan de préparation d'un niveau : fiches (niveau, bâtiment), version courante
 * du plan, validations du niveau, réglages des gammes → { fiches, version, validations, configGammes, erreur }.
 * Une lecture en échec n'est jamais confondue avec « aucune donnée » : `erreur` non vide.
 */
export async function lireEntreesBilan(client, { etudeId, niveauId, batimentId }) {
  const [fn, fb, v, val, g] = await Promise.all([
    lireFiche(client, { etudeId, portee: "LEVEL", cibleId: niveauId }),
    lireFiche(client, { etudeId, portee: "BUILDING", cibleId: batimentId }),
    lireVersionCourante(client, niveauId),
    listerValidations(client, niveauId),
    lireReglagesGammes(client, etudeId),
  ]);
  const erreur = [fn, fb, v, val, g].map((x) => x.erreur).filter(Boolean)[0] || null;
  return {
    fiches: { niveau: fn.fiche, batiment: fb.fiche }, version: v.version, validations: val.validations,
    configGammes: g.ligne ? g.ligne.config : null, erreur,
  };
}
