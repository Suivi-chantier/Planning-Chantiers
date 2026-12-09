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
//
// Tâche 3d (projet réseaux sociaux, 09/12/2026) : deux retours en arrière, à
// part de la marche avant (`TRANSITIONS` et `transitionAutorisee` restent la
// marche avant) : « Annuler la réservation » (réservée → en commercialisation)
// et « Retirer de la commercialisation » (en commercialisation → validée).
// Réservés aux rôles de validation (admin, super_admin, direction), motif
// obligatoire, tracés au journal (type « retour_arriere »). « Convertie »
// reste définitive.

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

/** Retours en arrière (tâche 3d) : un seul par statut de départ. */
export const RETOURS_ARRIERE = Object.freeze({
  reservee: Object.freeze({ vers: "en_commercialisation", cle: "annuler_reservation", libelle: "Annuler la réservation" }),
  en_commercialisation: Object.freeze({ vers: "validee", cle: "retirer_commercialisation", libelle: "Retirer de la commercialisation" }),
});
export const MOTIF_RETOUR_MIN = 5;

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

/** Retour en arrière ouvert entre ces deux statuts ? (seulement les deux de `RETOURS_ARRIERE`) */
export const estRetourArriere = (de, vers) => !!RETOURS_ARRIERE[de] && RETOURS_ARRIERE[de].vers === vers;

/** Motif nettoyé (espaces de bord retirés, espaces multiples réduits). */
export const motifNettoye = (motif) => String(motif ?? "").replace(/\s+/g, " ").trim();

/**
 * Contrôle d'un retour en arrière. Contexte : { opportunite, utilisateur: { role } }.
 * `motif` : texte libre obligatoire (au moins MOTIF_RETOUR_MIN caractères).
 * `{ sansMotif: true }` : contrôle du rôle et du statut seulement (bouton affiché
 * avant la saisie du motif). Renvoie { ok, raisons } : jamais un refus muet.
 */
export function verifierRetourArriere(ctx, vers, motif, { sansMotif = false } = {}) {
  const de = ctx?.opportunite?.statut;
  if (!estRetourArriere(de, vers)) {
    return { ok: false, raisons: [`Retour de « ${LIBELLES_STATUTS[de] ?? de} » à « ${LIBELLES_STATUTS[vers] ?? vers} » non autorisé.`] };
  }
  const raisons = [];
  if (!peutValider(ctx?.utilisateur?.role)) raisons.push("Réservé à l'administrateur et à la direction.");
  if (!sansMotif && motifNettoye(motif).length < MOTIF_RETOUR_MIN) raisons.push(`Indiquez le motif (au moins ${MOTIF_RETOUR_MIN} caractères) : il sera inscrit au journal.`);
  return { ok: raisons.length === 0, raisons };
}

/**
 * Rappels affichés après un retour en arrière réussi (rien n'est modifié
 * automatiquement). `nomsInteretsReserves` : noms des intéressés au statut
 * commercial « Réservé », ou null si la liste n'a pas pu être lue.
 */
export function rappelsRetourArriere(de, vers, { nomsInteretsReserves = [] } = {}) {
  if (!estRetourArriere(de, vers)) return [];
  const rappels = [];
  if (de === "reservee") {
    if (nomsInteretsReserves === null) rappels.push("Liste des intéressés illisible : vérifiez à la main si un intéressé est encore marqué « Réservé ».");
    else for (const nom of nomsInteretsReserves) rappels.push(`Pensez à mettre à jour l'intérêt de ${nom} (encore marqué « Réservé »).`);
  }
  if (de === "en_commercialisation") {
    rappels.push("La page publique n'est plus visible (lien introuvable) ; l'interrupteur et le lien sont conservés. Elle redeviendra visible à la remise en commercialisation si la version est toujours valable.");
    rappels.push("Les diffusions et supports déjà enregistrés restent dans l'historique.");
  }
  return rappels;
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
  const gestes = cibles.map((vers) => {
    const r = verifierTransition(vers === "validee" ? { ...ctx, confirmationPreparateur: true } : ctx, vers);
    const confirmationRequise = vers === "validee" && r.ok && validationParPreparateur(ctx.versionATravailler || ctx.version, ctx.utilisateur);
    const reprise = opp.statut === "suspendue" && vers === opp.statut_avant_suspension;
    return { vers, libelle: reprise ? `Reprendre (retour à « ${LIBELLES_STATUTS[vers]} »)` : opp.statut === "a_preparer" && vers === "en_preparation" ? "Commencer la préparation" : LIBELLES_GESTES[vers] ?? LIBELLES_STATUTS[vers], reprise, possible: r.ok, raisons: r.raisons, confirmationRequise };
  });
  // Tâche 3d : le retour en arrière, après la marche avant ; motif demandé à la confirmation.
  const retour = RETOURS_ARRIERE[opp.statut];
  if (retour) {
    const r = verifierRetourArriere(ctx, retour.vers, null, { sansMotif: true });
    gestes.push({ vers: retour.vers, cle: retour.cle, libelle: retour.libelle, reprise: false, retourArriere: true, motifRequis: true, possible: r.ok, raisons: r.raisons, confirmationRequise: false });
  }
  return gestes;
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

/** Événement du journal pour une transition. Retour en arrière : type « retour_arriere », motif dans le détail. */
export function evenementTransition(opp, vers, auteurId, { motif = null } = {}) {
  if (estRetourArriere(opp.statut, vers)) {
    return {
      opportunite_id: opp.id, type: "retour_arriere",
      detail: { de: opp.statut, vers, geste: RETOURS_ARRIERE[opp.statut].cle, motif: motifNettoye(motif) }, auteur: auteurId ?? null,
    };
  }
  return {
    opportunite_id: opp.id, type: vers === "suspendue" ? "suspension" : opp.statut === "suspendue" && vers !== "archivee" ? "reprise" : "statut",
    detail: { de: opp.statut, vers }, auteur: auteurId ?? null,
  };
}

// ─── Nouvelle version ────────────────────────────────────────────────────────
// Deux cas, mêmes statuts de départ (validée, en commercialisation) :
// - « actualisation » : le bien ou la simulation a changé (`a_actualiser`) ;
//   ouvert comme avant la tâche 3e (aucun contrôle de rôle ajouté) ;
// - « à la demande » (tâche 3e, projet réseaux sociaux, 09/12/2026) : sans
//   changement du bien, pour ajouter des photos ou profiter des nouveaux
//   supports ; réservé aux rôles de validation (admin, super_admin, direction).
// Dans les deux cas la version validée reste figée ; la nouvelle repart du bien
// et de la simulation actuels ; l'opportunité repasse en préparation (page
// publique et diffusions bloquées jusqu'à la validation de la nouvelle version).
export const STATUTS_NOUVELLE_VERSION = Object.freeze(["validee", "en_commercialisation"]);
export const MOTIFS_NOUVELLE_VERSION = Object.freeze({ actualisation: "actualisation", a_la_demande: "a_la_demande" });
export const LIBELLES_MOTIFS_NOUVELLE_VERSION = Object.freeze({ actualisation: "actualisation (le bien a changé)", a_la_demande: "à la demande" });

/**
 * Peut-on préparer une nouvelle version ? Renvoie { ok, motif, raisons } :
 * motif « actualisation » ou « a_la_demande » si ok, raisons lisibles sinon.
 */
export function verifierNouvelleVersion(opp, { role = null } = {}) {
  if (!opp) return { ok: false, motif: null, raisons: ["Opportunité introuvable."] };
  if (!STATUTS_NOUVELLE_VERSION.includes(opp.statut)) {
    return { ok: false, motif: null, raisons: [`Une nouvelle version se prépare depuis une opportunité validée ou en commercialisation (statut actuel : « ${LIBELLES_STATUTS[opp.statut] ?? opp.statut ?? "inconnu"} »).`] };
  }
  if (opp.a_actualiser === true) return { ok: true, motif: MOTIFS_NOUVELLE_VERSION.actualisation, raisons: [] };
  if (!peutValider(role)) return { ok: false, motif: null, raisons: ["Préparer une nouvelle version sans changement du bien est réservé à l'administrateur et à la direction."] };
  return { ok: true, motif: MOTIFS_NOUVELLE_VERSION.a_la_demande, raisons: [] };
}

/** « Préparer une nouvelle version » possible ? (sans rôle : seul le cas « à actualiser » est ouvert, comme avant). */
export const peutPreparerNouvelleVersion = (opp, ctx = {}) => verifierNouvelleVersion(opp, ctx).ok;

/** Détail de l'événement « nouvelle_version » du journal. */
export const detailEvenementNouvelleVersion = ({ opp, numero, depuis = null, motif }) =>
  ({ version: numero, depuis, motif, statut_avant: opp?.statut ?? null });

/**
 * Texte de confirmation avant « Préparer une nouvelle version » (à la demande).
 * `nomsInteressesActifs` : noms des intéressés encore actifs, ou null si la
 * liste n'a pas pu être lue (dit, jamais lu comme « aucun »).
 */
export function confirmationNouvelleVersion(opp, { nomsInteressesActifs = [] } = {}) {
  const lignes = [
    "Préparer une nouvelle version ?",
    "La version validée reste intacte (chiffres, supports et fichiers déjà générés ne changent pas). La nouvelle version repart du bien et de la simulation actuels ; textes, photos et configuration des supports sont repris.",
    "L'opportunité repassera « En préparation » : aucune nouvelle diffusion jusqu'à la validation de la nouvelle version.",
  ];
  if (opp?.statut === "en_commercialisation") {
    lignes.push("Attention : la commercialisation est interrompue jusqu'à la validation de la nouvelle version (page publique non visible, lien conservé). Après validation, il faudra repasser en commercialisation.");
    if (nomsInteressesActifs === null) lignes.push("Liste des intéressés illisible : vérifiez-la à la main.");
    else if (nomsInteressesActifs.length > 0) lignes.push(`Intéressés actifs (${nomsInteressesActifs.length}) : ${nomsInteressesActifs.join(", ")}.`);
    else lignes.push("Aucun intéressé actif.");
  }
  return lignes.join("\n\n");
}

/** Rappels affichés après la création d'une nouvelle version. */
export function rappelsNouvelleVersion(opp, numero) {
  const r = [`Version ${numero} en préparation : complétez-la puis faites-la valider. La version validée précédente reste intacte.`];
  if (opp?.statut === "en_commercialisation") r.push("Commercialisation interrompue : la page publique n'est plus visible et aucune diffusion n'est possible jusqu'à la validation. Ensuite, repassez en commercialisation.");
  return r;
}
/** Statut après création d'une nouvelle version : retour en préparation (la diffusion est bloquée). */
export const STATUT_APRES_NOUVELLE_VERSION = "en_preparation";
