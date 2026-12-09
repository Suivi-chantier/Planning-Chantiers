// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — validation de la géométrie d'un niveau et statut du
// niveau (module pur : aucun accès Supabase, aucune horloge, aucun effet de bord).
//
// Réécriture de Profero Plan, `persistence/validation.py` :
//   - validate_geometry : blocages de la géométrie (blocagesGeometrie du module
//     d'import, déjà vérifié), échelle confirmée par l'utilisateur, cote de
//     contrôle facultative (écart toléré 1 %) → VALIDATED ou REFUSED ;
//   - level_status : statut Géométrie / Technique d'un niveau d'après la
//     dernière validation de chaque type et l'état COURANT du plan
//     (NONE, VALIDATED, VALIDATED_WITH_RESERVES, REFUSED, STALE = « à revalider »).
// Une validation porte sur un état précis du plan (version_etat) : toute
// modification la rend caduque ; annuler la modification la rend de nouveau
// valable (même état). Vérifié par scripts/verif-division-niveaux.mjs contre
// les réponses du vrai Profero Plan (tests/division/niveaux/).
// ─────────────────────────────────────────────────────────────────────────────
import { blocagesGeometrie } from "../import/etatPlan.mjs";
import { dist } from "../import/python.mjs";
import { pyFixed } from "../regles/pyCompat.mjs";

/** Écart toléré entre une cote de référence saisie et la mesure du plan (1 %). */
export const TOLERANCE_ECHELLE = 0.01;

export const LIBELLES_STATUT = Object.freeze({
  NONE: "non validée",
  VALIDATED: "validée",
  VALIDATED_WITH_RESERVES: "validée avec réserves",
  REFUSED: "refusée",
  STALE: "à revalider (plan modifié)",
});

/**
 * Demande de validation de la géométrie sur l'état `etat` du plan.
 * reference : { a: [x, y], b: [x, y], expected_m } (cote de contrôle, facultative).
 * → { type: "GEOMETRY", statut, bloquants, reserves: [], details, note }.
 */
export function validerGeometrie(etat, { echelleConfirmee = false, reference = null, note = null } = {}) {
  const { blocages, details } = blocagesGeometrie(etat);
  const bloquants = [...blocages];
  const det = { ...details };
  if (!echelleConfirmee) bloquants.push({ code: "SCALE_NOT_CONFIRMED", message: "Échelle non confirmée par l'utilisateur.", refs: [] });
  if (reference) {
    const mesuree = dist(reference.a, reference.b);
    const attendue = Number(reference.expected_m);
    const rapport = attendue > 0 ? mesuree / attendue : Infinity;
    det.scale_check = { measured_m: mesuree, expected_m: attendue, ratio: rapport };
    if (Math.abs(rapport - 1) > TOLERANCE_ECHELLE) {
      bloquants.push({
        code: "SCALE_MISMATCH",
        message: `Cote de contrôle : ${pyFixed(mesuree, 3)} m mesurés pour ${pyFixed(attendue, 3)} m attendus (écart ${pyFixed(Math.abs(rapport - 1) * 100, 1)} % > 1 %).`,
        refs: [],
      });
    }
  }
  return { type: "GEOMETRY", statut: bloquants.length ? "REFUSED" : "VALIDATED", bloquants, reserves: [], details: det, note };
}

/** Message de refus tel que l'API d'origine le renvoyait (VALIDATION_REFUSED) ; null si validée. */
export function messageRefus(validation) {
  if (!validation || validation.statut !== "REFUSED") return null;
  return validation.bloquants.map((b) => b.message).join("; ");
}

/** Refus de conflit : la validation est demandée sur une version qui n'est plus la dernière. */
export function conflitVersion(versionBase, versionCourante) {
  if (versionCourante === versionBase) return null;
  return { code: "VERSION_CONFLICT", message: `Validation demandée sur v${versionBase}, dernière version v${versionCourante}.` };
}

const numeroEtat = (v) => v.version_etat ?? v.version;

/** Dernière validation d'un type (la plus récente ; à égalité de date, identifiant croissant). */
export function derniereValidation(validations, type) {
  const liste = (validations || []).filter((v) => v.type === type);
  liste.sort((x, y) => (String(y.created_at) > String(x.created_at) ? 1 : String(y.created_at) < String(x.created_at) ? -1
    : String(x.id) < String(y.id) ? -1 : String(x.id) > String(y.id) ? 1 : 0));
  return liste[0] || null;
}

/** Une validation vaut pour l'état courant du plan (même état, non refusée). */
export const estCourante = (v, versionCourante) => !!v && !!versionCourante && v.statut !== "REFUSED" && v.version_etat === numeroEtat(versionCourante);

function etatValidation(v, courante) {
  const ok = estCourante(v, courante);
  return { status: ok ? v.statut : v && v.statut !== "REFUSED" ? "STALE" : v ? v.statut : "NONE", validated_version: v ? v.version_plan : null };
}

/**
 * Statut d'un niveau (level_status) : versionCourante = { version, version_etat } (null = aucun
 * plan → null, l'écran affiche « à importer ») ; validations = lignes division_validations_niveau.
 */
export function statutNiveau(versionCourante, validations) {
  if (!versionCourante) return null;
  const g = derniereValidation(validations, "GEOMETRY");
  const t = derniereValidation(validations, "TECHNICAL");
  return {
    plan_version: versionCourante.version,
    state_version: numeroEtat(versionCourante),
    geometry: etatValidation(g, versionCourante),
    technical: etatValidation(t, versionCourante),
    available_for_generator: estCourante(g, versionCourante),
    technically_validated: estCourante(t, versionCourante),
  };
}

/**
 * Longueur réelle saisie pour la cote de contrôle (texte, virgule acceptée)
 * → { valeur (null = pas de cote), erreur }. Comme l'API d'origine, une longueur
 * nulle, négative ou illisible est refusée (rien n'est enregistré).
 */
export function lireLongueurReelle(texte) {
  const brut = String(texte ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  if (brut === "") return { valeur: null, erreur: null };
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(brut) || !(Number(brut) > 0)) return { valeur: null, erreur: "Longueur réelle : nombre positif attendu (ex. 3,40)." };
  return { valeur: Number(brut), erreur: null };
}
