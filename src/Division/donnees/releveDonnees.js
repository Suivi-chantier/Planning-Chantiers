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
import { enregistrerFicheReleve, ficheLue, lireReglagesGammes, lireReglagesReglesPro } from "./reglagesDonnees.js";
import { lireVersion, lireVersionCourante, listerValidations } from "./planDonnees.js";
import { lireRevision, listerVariantes } from "./scenariosDonnees.js";
import { listerNiveaux } from "./etudesDonnees.js";
import { argumentsEnregistrement, lireFiche as lireFichePure, preparerAnnulerRetablir, preparerEnregistrement, vueFiche } from "../releve/fiches.js";
import { controlerDemandeRattachement } from "../releve/rattachement.js";

const COLS = "id, etude_id, portee, batiment_id, niveau_id, version, version_parent, pile_retablir, origine, donnees, rattachement, created_at";
export const MSG_CONFLIT_FICHE = "La fiche a été modifiée entre-temps : rechargez (rien n'a été écrasé).";

/** Historique complet d'une fiche (toutes les versions, données comprises) → { historique, erreur }. */
export async function lireHistoriqueFiche(client, { etudeId, portee, cibleId }) {
  let q = client.from("division_fiches_releve").select(COLS).eq("etude_id", etudeId).eq("portee", portee);
  q = portee === "BUILDING" ? q.eq("batiment_id", cibleId) : q.eq("niveau_id", cibleId);
  const { data, erreur } = await executer(q.order("version", { ascending: true }));
  return { historique: (data || []).map(ficheLue), erreur };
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
  for (const l of data || []) if (!parNiveau[l.niveau_id]) parNiveau[l.niveau_id] = vueFiche("LEVEL", l.niveau_id, ficheLue(l));
  return { parNiveau, erreur: null };
}

/**
 * Dernière variante (mode B) d'un niveau avec sa révision courante (_latest_variant + _revision de Profero Plan)
 * → { variante (ligne division_variantes) | null, revision (ligne division_revisions) | null, erreur }.
 * listerVariantes trie déjà comme list_variants (création décroissante, puis rang).
 */
async function derniereVarianteNiveau(client, niveauId) {
  const v = await listerVariantes(client, niveauId);
  if (v.erreur || !v.variantes.length) return { variante: null, revision: null, erreur: v.erreur };
  const variante = v.variantes[0];
  const r = await lireRevision(client, variante.id, variante.revision_courante);
  if (!r.erreur && !r.revision) return { variante, revision: null, erreur: "Révision courante de la variante introuvable." };
  return { variante, revision: r.revision, erreur: r.erreur };
}

/**
 * Entrées « mode B » du bilan (redecoupage/bilanModeB.mjs) : réglages des règles PRO, dernière variante du niveau
 * (révision courante et version du plan sur laquelle elle a été faite), dernières variantes des autres niveaux.
 * → { reglagesPro, variante, revision, planVariante, autres: [{ niveauId, variante, revision }], erreur }.
 */
export async function lireEntreesModeB(client, { etudeId, niveauId }) {
  const [pro, niv, ici] = await Promise.all([
    lireReglagesReglesPro(client, etudeId), listerNiveaux(client, etudeId), derniereVarianteNiveau(client, niveauId),
  ]);
  const autresNiveaux = (niv.niveaux || []).filter((n) => n.id !== niveauId);
  const autres = await Promise.all(autresNiveaux.map(async (n) => ({ niveauId: n.id, ...(await derniereVarianteNiveau(client, n.id)) })));
  let planVariante = null;
  let erreurPlan = null;
  if (ici.variante) {
    const pv = await lireVersion(client, niveauId, ici.variante.version_plan);
    planVariante = pv.version || null;
    erreurPlan = pv.erreur || (pv.version ? null : "Version du plan de la variante introuvable.");
  }
  const erreur = [pro.erreur, niv.erreur, ici.erreur, erreurPlan, ...autres.map((a) => a.erreur)].filter(Boolean)[0] || null;
  return { reglagesPro: pro.ligne ? pro.ligne.reglages : {}, variante: ici.variante, revision: ici.revision, planVariante,
    autres: autres.filter((a) => a.variante && a.revision), erreur };
}

/**
 * Tout ce que lit le bilan de préparation d'un niveau : fiches (niveau, bâtiment), version courante
 * du plan, validations du niveau, réglages des gammes → { fiches, version, validations, configGammes, erreur }.
 * Une lecture en échec n'est jamais confondue avec « aucune donnée » : `erreur` non vide.
 */
export async function lireEntreesBilan(client, { etudeId, niveauId, batimentId }) {
  const [fn, fb, v, val, g, mb] = await Promise.all([
    lireFiche(client, { etudeId, portee: "LEVEL", cibleId: niveauId }),
    lireFiche(client, { etudeId, portee: "BUILDING", cibleId: batimentId }),
    lireVersionCourante(client, niveauId),
    listerValidations(client, niveauId),
    lireReglagesGammes(client, etudeId),
    lireEntreesModeB(client, { etudeId, niveauId }),
  ]);
  const erreur = [fn, fb, v, val, g, mb].map((x) => x.erreur).filter(Boolean)[0] || null;
  return {
    fiches: { niveau: fn.fiche, batiment: fb.fiche }, version: v.version, validations: val.validations,
    configGammes: g.ligne ? g.ligne.config : null, modeB: mb, erreur,
  };
}
