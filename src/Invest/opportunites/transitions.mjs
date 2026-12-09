// src/Invest/opportunites/transitions.mjs — statuts d'une opportunité et
// enchaînements autorisés (tâche 8). Modèle : src/Invest/dossiers/transitions.mjs.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : `transitions.js`.
// La base ne contrôle que la validation d'une version (déclencheur de la
// migration 20261130170000) ; ce module décide des gestes proposés à l'écran
// et prépare la modification.
//
// Chaîne : à préparer → en préparation → en attente de validation → validée →
// en commercialisation → réservée → convertie. « Suspendue » et « archivée »
// sont possibles depuis tout statut (sauf d'une suspendue vers elle-même et
// depuis une archivée, définitive). La reprise d'une suspension ramène au
// statut d'avant (`statut_avant_suspension`). Un refus de validation renvoie en
// préparation.

export const STATUTS = Object.freeze([
  "a_preparer", "en_preparation", "en_attente_validation", "validee",
  "en_commercialisation", "reservee", "convertie", "suspendue", "archivee",
]);

export const LIBELLES_STATUTS = Object.freeze({
  a_preparer: "À préparer", en_preparation: "En préparation", en_attente_validation: "En attente de validation",
  validee: "Validée", en_commercialisation: "En commercialisation", reservee: "Réservée", convertie: "Convertie",
  suspendue: "Suspendue", archivee: "Archivée",
});

export const ROLES_VALIDATION = Object.freeze(["admin", "super_admin", "direction"]);
export const DUREE_VALIDITE_JOURS = 30;

export const TRANSITIONS = Object.freeze({
  a_preparer:            ["en_preparation", "suspendue", "archivee"],
  en_preparation:        ["en_attente_validation", "suspendue", "archivee"],
  en_attente_validation: ["validee", "en_preparation", "suspendue", "archivee"],
  validee:               ["en_commercialisation", "suspendue", "archivee"],
  en_commercialisation:  ["reservee", "suspendue", "archivee"],
  reservee:              ["convertie", "suspendue", "archivee"],
  convertie:             ["suspendue", "archivee"],
  suspendue:             ["archivee"], // + la reprise vers statut_avant_suspension
  archivee:              [],
});

const STATUTS_REPRISE_POSSIBLE = STATUTS.filter((s) => s !== "suspendue" && s !== "archivee");

export const normaliserRole = (role) => String(role ?? "").trim().toLowerCase().replace(/\s+/g, "_");
export const ROLES_ADMIN = Object.freeze(["admin", "super_admin"]);
export const estAdmin = (role) => ROLES_ADMIN.includes(normaliserRole(role));
export const peutValider = (role) => ROLES_VALIDATION.includes(normaliserRole(role));

/** Enchaînement autorisé ? `statutAvantSuspension` sert à la reprise. */
export function transitionAutorisee(de, vers, { statutAvantSuspension = null } = {}) {
  if (de === vers) return false;
  if ((TRANSITIONS[de] ?? []).includes(vers)) return true;
  if (de === "suspendue") return vers === statutAvantSuspension && STATUTS_REPRISE_POSSIBLE.includes(vers);
  return false;
}

// ─── Dates (chaînes AAAA-MM-JJ, sans horloge) ────────────────────────────────
const jourDe = (iso) => String(iso ?? "").slice(0, 10);
export function ajouterJours(dateIso, n) {
  const [a, m, j] = jourDe(dateIso).split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j + n));
  return d.toISOString().slice(0, 10);
}
export function joursEntre(debutIso, finIso) {
  const t = (iso) => { const [a, m, j] = jourDe(iso).split("-").map(Number); return Date.UTC(a, m - 1, j); };
  return Math.round((t(finIso) - t(debutIso)) / 86400000);
}

/** Version validée ? */
export const versionValidee = (version) => !!(version && version.validee_le);

/** Version expirée : `valide_jusquau` est inclus (valide jusqu'à ce jour). */
export function versionExpiree(version, aujourdhui) {
  if (!versionValidee(version)) return false;
  if (!version.valide_jusquau) return true; // pas de date de validité : jamais diffusable
  return jourDe(version.valide_jusquau) < jourDe(aujourdhui);
}

// ─── Contrôle d'une transition ───────────────────────────────────────────────
/**
 * Contexte : { opportunite, version (version courante), versionATravailler
 * (brouillon à valider, si vers « validée »), utilisateur: { id, role },
 * checklist: résultat de evaluerChecklist, aujourdhui }.
 * Renvoie { ok, raisons } : toutes les raisons de refus, jamais un refus muet.
 */
export function verifierTransition(ctx, vers) {
  const { opportunite: opp, version, versionATravailler, utilisateur, checklist, aujourdhui } = ctx;
  const raisons = [];
  const de = opp?.statut;
  if (!transitionAutorisee(de, vers, { statutAvantSuspension: opp?.statut_avant_suspension })) {
    return { ok: false, raisons: [`Passage de « ${LIBELLES_STATUTS[de] ?? de} » à « ${LIBELLES_STATUTS[vers] ?? vers} » non autorisé.`] };
  }
  if (vers === "validee") {
    const v = versionATravailler || version;
    if (!peutValider(utilisateur?.role)) raisons.push("Seuls l'administrateur et la direction valident une opportunité.");
    // Décision de Matthieu du 30/11/2026 : un admin peut valider sa propre version
    // (avec confirmation et trace) ; la direction reste soumise à la règle.
    if (v && utilisateur?.id && v.preparee_par && String(v.preparee_par) === String(utilisateur.id)) {
      if (!estAdmin(utilisateur?.role)) raisons.push("Vous avez préparé cette version : une autre personne (admin ou direction) doit la valider.");
      else if (ctx.confirmationPreparateur !== true) raisons.push("Vous avez préparé cette version : confirmez que vous la validez vous-même (ce sera tracé dans le journal).");
    }
    if (!v) raisons.push("Aucune version à valider.");
    if (versionValidee(v)) raisons.push("Cette version est déjà validée.");
    if (!checklist) raisons.push("Checklist non évaluée.");
    else if (!checklist.complete) raisons.push(`Checklist incomplète : ${checklist.manquants.join(" ; ")}.`);
  }
  if (vers === "en_attente_validation") {
    // Tâche 8d : mêmes points que la validation (dix depuis le 09/12/2026). On n'envoie pas en validation un brouillon incomplet.
    if (!checklist) raisons.push("Checklist non évaluée.");
    else if (!checklist.complete) raisons.push(`Checklist incomplète : ${checklist.manquants.join(" ; ")}.`);
  }
  if (vers === "en_commercialisation") {
    if (!versionValidee(version)) raisons.push("Aucune version validée.");
    else if (versionExpiree(version, aujourdhui)) raisons.push("La version validée a expiré : préparez et validez une nouvelle version.");
    if (opp?.a_actualiser || (opp?.ecarts || []).length > 0) raisons.push("L'opportunité est à actualiser (le bien a changé) : validez d'abord une nouvelle version.");
  }
  return { ok: raisons.length === 0, raisons };
}

/** Le validateur est-il aussi le préparateur de la version ? (admin seulement : sinon la validation est refusée.) */
export const validationParPreparateur = (version, utilisateur) =>
  !!(version && utilisateur?.id && version.preparee_par && String(version.preparee_par) === String(utilisateur.id) && estAdmin(utilisateur.role));

/** Cibles proposées à l'écran avec leur faisabilité (un geste impossible reste visible, avec sa raison). */
export function gestesDisponibles(ctx) {
  const opp = ctx.opportunite;
  if (!opp) return [];
  const cibles = [...(TRANSITIONS[opp.statut] ?? [])];
  if (opp.statut === "suspendue" && opp.statut_avant_suspension && STATUTS_REPRISE_POSSIBLE.includes(opp.statut_avant_suspension)) cibles.unshift(opp.statut_avant_suspension);
  return cibles.map((vers) => {
    const r = verifierTransition(vers === "validee" ? { ...ctx, confirmationPreparateur: true } : ctx, vers);
    const confirmationRequise = vers === "validee" && r.ok && validationParPreparateur(ctx.versionATravailler || ctx.version, ctx.utilisateur);
    const reprise = opp.statut === "suspendue" && vers === opp.statut_avant_suspension;
    return { vers, libelle: reprise ? `Reprendre (retour à « ${LIBELLES_STATUTS[vers]} »)` : opp.statut === "a_preparer" && vers === "en_preparation" ? "Commencer la préparation" : LIBELLES_GESTES[vers] ?? LIBELLES_STATUTS[vers], reprise, possible: r.ok, raisons: r.raisons, confirmationRequise };
  });
}

const LIBELLES_GESTES = {
  en_preparation: "Renvoyer en préparation", en_attente_validation: "Envoyer en validation", validee: "Valider",
  en_commercialisation: "Passer en commercialisation", reservee: "Marquer réservée", convertie: "Marquer convertie",
  suspendue: "Suspendre", archivee: "Archiver",
};

/** Modifications à écrire dans `invest_opportunites` pour une transition. */
export function patchTransition(opp, vers) {
  return { statut: vers, statut_avant_suspension: vers === "suspendue" ? opp.statut : null };
}

/** Événement du journal pour une transition. */
export function evenementTransition(opp, vers, auteurId) {
  return {
    opportunite_id: opp.id, type: vers === "suspendue" ? "suspension" : opp.statut === "suspendue" && vers !== "archivee" ? "reprise" : "statut",
    detail: { de: opp.statut, vers }, auteur: auteurId ?? null,
  };
}

// ─── Nouvelle version ────────────────────────────────────────────────────────
/** « Préparer une nouvelle version » : seulement quand l'opportunité est à actualiser et déjà validée. */
export const peutPreparerNouvelleVersion = (opp) =>
  !!opp && opp.a_actualiser === true && ["validee", "en_commercialisation"].includes(opp.statut);
/** Statut après création d'une nouvelle version : retour en préparation (la diffusion est bloquée). */
export const STATUT_APRES_NOUVELLE_VERSION = "en_preparation";
