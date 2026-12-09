// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran mode B (tâche 15) : lectures et écritures des
// variantes redécoupées et de leurs révisions, en complément de
// scenariosDonnees.js (creerVariante, ajouterRevision, listerVariantes).
//
// - Révisions en ajout seul (division_revisions) : jamais modifiées.
// - Variante (division_variantes) : seul le « pointeur » change (révision
//   courante, pile « rétablir », révision enregistrée, nom, version du plan),
//   avec verrou optimiste sur `version` : si une autre action est passée
//   entre-temps, rien n'est écrit et l'écran propose de recharger.
// - Contexte du calcul (lecture seule) : réglages des gammes et des règles PRO,
//   validations et versions du plan, fiches du relevé technique (niveau,
//   bâtiment, autres niveaux de l'étude).
// Aucune écriture hors des tables division_*. Le plan source n'est jamais modifié.
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";
import { creerVariante } from "./scenariosDonnees.js";
import { listerValidations, listerVersions, lireVersion } from "./planDonnees.js";
import { ficheLue, lireFicheReleve, lireReglagesGammes, lireReglagesReglesPro } from "./reglagesDonnees.js";
import { listerNiveaux } from "./etudesDonnees.js";

const COLS_VARIANTE = "id, etude_id, niveau_id, scenario_source_id, version_plan, version_etat, libelle, origine, lot_generation_id, rang, parametres, gabarit, version, revision_courante, pile_retablir, revision_enregistree, cree_par, created_at, updated_at";
const COLS_REVISION_LEGERE = "id, variante_id, revision, revision_parent, operation, problemes, base, created_at";
const COLS_REVISION = `${COLS_REVISION_LEGERE}, etat, evaluation`;
const MSG_VARIANTE = "La variante a changé entre-temps : rechargez, rien n'a été écrasé.";
const CHAMPS_POINTEUR = ["revision_courante", "pile_retablir", "revision_enregistree", "libelle", "version_plan", "version_etat"];

/**
 * Tout ce que le calcul d'une variante lit en base pour un niveau
 * → { reglagesGammes, reglagesPro, validations, versions, ficheNiveau, ficheBatiment, niveaux, erreur }.
 * niveaux : niveaux de l'étude, chacun avec sa fiche de relevé en vigueur (`fiche`, null = aucune).
 */
export async function lireContexteModeB(client, { etudeId, niveau }) {
  const [g, p, val, ver, fn, fb, nv] = await Promise.all([
    lireReglagesGammes(client, etudeId), lireReglagesReglesPro(client, etudeId), listerValidations(client, niveau.id), listerVersions(client, niveau.id),
    lireFicheReleve(client, { etudeId, portee: "LEVEL", cibleId: niveau.id }),
    niveau.batiment_id ? lireFicheReleve(client, { etudeId, portee: "BUILDING", cibleId: niveau.batiment_id }) : Promise.resolve({ ligne: null, erreur: null }),
    listerNiveaux(client, etudeId),
  ]);
  const erreur = g.erreur || p.erreur || val.erreur || ver.erreur || fn.erreur || fb.erreur || nv.erreur || null;
  if (erreur) return { erreur };
  const fiches = await Promise.all(nv.niveaux.map((n) => (n.id === niveau.id ? Promise.resolve({ ligne: fn.ligne, erreur: null })
    : lireFicheReleve(client, { etudeId, portee: "LEVEL", cibleId: n.id }))));
  const e2 = fiches.find((f) => f.erreur)?.erreur;
  if (e2) return { erreur: e2 };
  return {
    reglagesGammes: g.ligne, reglagesPro: p.ligne, validations: val.validations, versions: ver.versions, ficheNiveau: fn.ligne, ficheBatiment: fb.ligne,
    niveaux: nv.niveaux.map((n, i) => ({ ...n, fiche: fiches[i].ligne })), erreur: null,
  };
}

/** Une version précise d'une fiche du relevé (comparaison avec le dernier relevé) → { ligne, erreur }. */
export async function lireFicheVersion(client, { etudeId, portee, cibleId, version }) {
  let q = client.from("division_fiches_releve").select("id, version, donnees, rattachement").eq("etude_id", etudeId).eq("portee", portee)
    .eq(portee === "BUILDING" ? "batiment_id" : "niveau_id", cibleId).eq("version", version);
  const { data, erreur } = await executer(q.maybeSingle());
  return { ligne: ficheLue(data), erreur }; // ordre de saisie des champs rétabli (_ordre_cles)
}

/** État du plan à une version donnée (plan de la recherche 3A ou de la variante) → { etat, erreur }. */
export async function lireEtatPlan(client, niveauId, numero) {
  const r = await lireVersion(client, niveauId, numero);
  if (r.erreur) return { etat: null, erreur: r.erreur };
  if (!r.version) return { etat: null, erreur: `version ${numero} du plan introuvable` };
  return { etat: r.version.etat, version: r.version, erreur: null };
}

/**
 * Variante et ses révisions → { ligne, revisions, erreur }. Révisions
 * « légères » (sans état ni évaluation), sauf la révision courante, complète.
 */
export async function lireVariante(client, varianteId) {
  const { data: ligne, erreur } = await executer(client.from("division_variantes").select(COLS_VARIANTE).eq("id", varianteId).maybeSingle());
  if (erreur) return { ligne: null, revisions: [], erreur };
  if (!ligne) return { ligne: null, revisions: [], erreur: "Variante introuvable." };
  const [leg, cur] = await Promise.all([
    executer(client.from("division_revisions").select(COLS_REVISION_LEGERE).eq("variante_id", varianteId).order("revision")),
    executer(client.from("division_revisions").select(COLS_REVISION).eq("variante_id", varianteId).eq("revision", ligne.revision_courante).maybeSingle()),
  ]);
  if (leg.erreur || cur.erreur) return { ligne, revisions: [], erreur: leg.erreur || cur.erreur };
  if (!cur.data) return { ligne, revisions: [], erreur: "Révision introuvable." };
  return { ligne, revisions: (leg.data || []).map((r) => (r.revision === cur.data.revision ? cur.data : r)), erreur: null };
}

/**
 * Déplace le pointeur d'une variante (annuler, rétablir, enregistrer, nom,
 * version du plan) avec verrou optimiste → { ligne, conflit, erreur }.
 * `incrementer` : la version de la variante avance d'un cran (toute action
 * de l'utilisateur) ; faux pour compléter une révision tout juste ajoutée.
 */
export async function modifierPointeurVariante(client, { varianteId, versionAttendue, champs, incrementer = true }) {
  const maj = {};
  for (const [k, v] of Object.entries(champs || {})) {
    if (!CHAMPS_POINTEUR.includes(k)) return { ligne: null, conflit: false, erreur: `Champ non modifiable : ${k}` };
    maj[k] = v;
  }
  if (incrementer) maj.version = versionAttendue + 1;
  if (!Object.keys(maj).length) return { ligne: null, conflit: false, erreur: null };
  const { data, erreur } = await executer(client.from("division_variantes").update(maj).eq("id", varianteId).eq("version", versionAttendue).select(COLS_VARIANTE));
  if (erreur) return { ligne: null, conflit: false, erreur };
  if (!data?.length) return { ligne: null, conflit: true, erreur: MSG_VARIANTE };
  return { ligne: data[0], conflit: false, erreur: null };
}

/**
 * Variantes d'un même lot (générateur mode B) : une variante et sa révision 1
 * à la fois (chacune tout ou rien) → { ids, erreur }. En cas d'échec, les
 * variantes déjà créées restent (elles sont listées) et l'erreur est affichée.
 */
export async function creerVariantesLot(client, lignes) {
  const ids = [];
  for (const { variante, revision } of lignes) {
    const r = await creerVariante(client, variante, revision);
    if (r.erreur) return { ids, erreur: r.erreur };
    ids.push(r.varianteId);
  }
  return { ids, erreur: null };
}
