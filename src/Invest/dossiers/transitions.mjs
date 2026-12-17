// src/Invest/dossiers/transitions.mjs — Gestes explicites sur une étape du
// Dossier Invest (Chantier 1.1, Tranche 2a).
//
// Module PUR : aucune dépendance Supabase, aucune horloge implicite (la date
// du jour est passée en paramètre), aucun effet de bord.
// La base applique les mêmes règles (supabase/migrations/…_invest_dossiers_tranche2a.sql) :
// ce module sert à n'afficher que les gestes possibles et à préparer la
// modification ; il ne remplace jamais le contrôle serveur.
//
// Règle absolue : rien ne fait avancer une étape sans geste d'un collaborateur.

import { STATUTS_AVEC_BALLE, ETAPES_PARCOURS } from "./parcours.mjs";

export const BALLES_AVEC_COLLABORATEUR = Object.freeze(["profero"]);
export const BALLES_AVEC_TIERS = Object.freeze(["banque", "notaire", "tiers"]);

// Enchaînements de statut autorisés (identiques au contrôle serveur).
// « → a_venir » (projet issue-projet-client, tâche 1 ; migration
// 20261217120000_invest_etapes_retour_a_venir.sql) : retour d'une étape à
// « À venir », TOUJOURS avec un motif (voir preparerRetourAVenir). Aucun geste
// du catalogue ni « Faire le point » ne le propose.
export const TRANSITIONS = Object.freeze({
  a_venir:        ["en_cours", "non_applicable"],
  en_cours:       ["en_attente", "bloquee", "terminee", "non_applicable", "a_venir"],
  en_attente:     ["en_cours", "bloquee", "terminee", "non_applicable", "a_venir"],
  bloquee:        ["en_cours", "en_attente", "a_venir"],
  terminee:       ["en_cours", "a_venir"],
  non_applicable: ["en_cours", "a_venir"],
});

/** Passages qui exigent un motif nouveau dans le commentaire (même contrôle que la base). */
export function exigeMotif(de, vers) {
  if (de === vers) return false;
  return vers === "non_applicable" || vers === "a_venir" || de === "terminee" || de === "non_applicable";
}

export function transitionAutorisee(de, vers) {
  if (de === vers) return true;
  return (TRANSITIONS[de] ?? []).includes(vers);
}

/**
 * Catalogue des gestes. `depuis` : statuts où le geste est proposé.
 * `vers` : statut obtenu (absent = le statut ne change pas).
 * `exige` : saisies obligatoires.
 */
export const GESTES = Object.freeze([
  { cle: "demarrer",           libelle: "Démarrer",                depuis: ["a_venir"],                         vers: "en_cours",       exige: ["balle"] },
  { cle: "mettre_en_attente",  libelle: "Mettre en attente",       depuis: ["en_cours"],                        vers: "en_attente",     exige: ["balle"] },
  { cle: "reprendre",          libelle: "Reprendre",               depuis: ["en_attente"],                      vers: "en_cours",       exige: ["balle"] },
  { cle: "bloquer",            libelle: "Bloquer",                 depuis: ["en_cours", "en_attente"],          vers: "bloquee",        exige: ["balle", "motif"] },
  { cle: "debloquer",          libelle: "Débloquer",               depuis: ["bloquee"],                         vers: "en_cours",       exige: ["balle"] },
  { cle: "terminer",           libelle: "Terminer",                depuis: ["en_cours", "en_attente"],          vers: "terminee",       exige: [] },
  { cle: "non_applicable",     libelle: "Non applicable",          depuis: ["a_venir", "en_cours", "en_attente"], vers: "non_applicable", exige: ["motif"] },
  { cle: "rouvrir",            libelle: "Rouvrir",                 depuis: ["terminee", "non_applicable"],      vers: "en_cours",       exige: ["balle", "motif"] },
  { cle: "changer_balle",      libelle: "Changer la balle",        depuis: STATUTS_AVEC_BALLE,                  exige: ["balle"] },
  { cle: "prochaine_action",   libelle: "Prochaine action",        depuis: ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"], exige: [] },
  { cle: "echeance",           libelle: "Échéance",                depuis: ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"], exige: [] },
  { cle: "confirmer_reprise",  libelle: "Confirmer la reprise",    depuis: ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"], exige: [], seulementReprise: true },
]);

const parCle = Object.fromEntries(GESTES.map((g) => [g.cle, g]));

/** Gestes proposés pour une étape (dans l'ordre du catalogue). */
export function gestesDisponibles(etape) {
  if (!etape || etape.operation_id) return [];
  return GESTES.filter((g) => g.depuis.includes(etape.statut) && (!g.seulementReprise || etape.reprise_a_confirmer === true));
}

const texte = (v) => String(v ?? "").trim();

function balleDepuisSaisie(saisie, erreurs) {
  const balle = texte(saisie.balle);
  if (!balle) { erreurs.push("Indiquez qui a la balle."); return {}; }
  if (!["client", "profero", "banque", "notaire", "tiers"].includes(balle)) { erreurs.push("Balle inconnue."); return {}; }
  return {
    balle,
    balle_utilisateur_id: BALLES_AVEC_COLLABORATEUR.includes(balle) ? (texte(saisie.balle_utilisateur_id) || null) : null,
    balle_tiers_libelle: BALLES_AVEC_TIERS.includes(balle) ? (texte(saisie.balle_tiers_libelle) || null) : null,
  };
}

/** Ajoute un motif daté au commentaire existant (jamais d'écrasement). */
export function commentaireAvecMotif(ancien, libelleGeste, motif, dateIso) {
  const date = String(dateIso ?? "").slice(0, 10).split("-").reverse().join("/");
  const ligne = `${date} · ${libelleGeste} : ${texte(motif)}`;
  return texte(ancien) ? `${texte(ancien)}\n${ligne}` : ligne;
}

/**
 * Prépare la modification d'une étape pour un geste.
 * @param {object} etape      ligne invest_dossier_etapes actuelle
 * @param {string} cleGeste
 * @param {object} saisie     { balle, balle_utilisateur_id, balle_tiers_libelle, motif, prochaine_action, prochaine_action_id, echeance }
 * @param {string} aujourdhui date AAAA-MM-JJ (fournie par l'appelant)
 * @returns {{ patch: object|null, erreurs: string[] }}
 */
export function preparerGeste(etape, cleGeste, saisie = {}, aujourdhui = "") {
  const erreurs = [];
  const g = parCle[cleGeste];
  if (!g) return { patch: null, erreurs: ["Geste inconnu."] };
  if (!gestesDisponibles(etape).some((x) => x.cle === cleGeste)) {
    return { patch: null, erreurs: [`« ${g.libelle} » n'est pas possible depuis cet état.`] };
  }
  let patch = {};
  if (g.exige.includes("balle")) patch = { ...patch, ...balleDepuisSaisie(saisie, erreurs) };
  if (g.exige.includes("motif") && !texte(saisie.motif)) erreurs.push("Un motif est obligatoire.");

  switch (cleGeste) {
    case "demarrer":
    case "reprendre":
    case "mettre_en_attente":
    case "debloquer":
      patch.statut = g.vers;
      if (texte(saisie.prochaine_action)) patch.prochaine_action = texte(saisie.prochaine_action);
      if (texte(saisie.echeance)) patch.echeance = texte(saisie.echeance);
      if (texte(saisie.motif)) patch.commentaire = commentaireAvecMotif(etape.commentaire, g.libelle, saisie.motif, aujourdhui);
      break;
    case "bloquer":
      patch.statut = "bloquee";
      patch.blocage_motif = texte(saisie.motif);
      break;
    case "terminer":
      patch.statut = "terminee";
      if (texte(saisie.motif)) patch.commentaire = commentaireAvecMotif(etape.commentaire, g.libelle, saisie.motif, aujourdhui);
      break;
    case "non_applicable":
    case "rouvrir":
      patch.statut = g.vers;
      patch.commentaire = commentaireAvecMotif(etape.commentaire, g.libelle, saisie.motif, aujourdhui);
      break;
    case "changer_balle":
      break;
    case "prochaine_action":
      patch.prochaine_action = texte(saisie.prochaine_action) || null;
      patch.prochaine_action_id = texte(saisie.prochaine_action_id) || null;
      break;
    case "echeance":
      patch.echeance = texte(saisie.echeance) || null;
      if (patch.echeance && !/^\d{4}-\d{2}-\d{2}$/.test(patch.echeance)) erreurs.push("Date d'échéance invalide.");
      break;
    case "confirmer_reprise":
      patch.reprise_a_confirmer = false;
      break;
    default:
      break;
  }
  if (patch.statut && !transitionAutorisee(etape.statut, patch.statut)) erreurs.push("Enchaînement de statut interdit.");
  return erreurs.length ? { patch: null, erreurs } : { patch, erreurs: [] };
}

// ── Retour à « À venir » (projet issue-projet-client, tâche 1) ─────────────
// Préparation pure du passage d'une étape à « À venir », utilisée par le geste
// « Le projet ne se fait pas → retour à la recherche » (tâche 2). Ce n'est PAS
// un geste du catalogue : il n'apparaît ni dans gestesDisponibles, ni dans
// « Faire le point ». La base exige le même motif et remet elle aussi les
// dates à vide (une étape à venir n'a ni début ni fin) ; le blocage et la
// balle sont remis à vide par la base comme pour tout statut inactif.

export const LIBELLE_RETOUR_A_VENIR = "Remise à venir";

/**
 * @param {object} etape      ligne invest_dossier_etapes actuelle
 * @param {string} motif      motif saisi par le conseiller (obligatoire)
 * @param {string} aujourdhui date AAAA-MM-JJ (fournie par l'appelant)
 * @returns {{ patch: object|null, erreurs: string[] }}
 */
export function preparerRetourAVenir(etape, motif, aujourdhui = "") {
  if (!etape) return { patch: null, erreurs: ["Étape introuvable."] };
  if (etape.operation_id) return { patch: null, erreurs: ["Étape d'opération : non concernée."] };
  if (etape.statut === "a_venir") return { patch: null, erreurs: ["L'étape est déjà « à venir »."] };
  const erreurs = [];
  if (!transitionAutorisee(etape.statut, "a_venir")) erreurs.push("Enchaînement de statut interdit.");
  if (!texte(motif)) erreurs.push("Un motif est obligatoire.");
  if (erreurs.length) return { patch: null, erreurs };
  return {
    patch: {
      statut: "a_venir",
      commentaire: commentaireAvecMotif(etape.commentaire, LIBELLE_RETOUR_A_VENIR, motif, aujourdhui),
      date_debut: null,
      date_fin: null,
    },
    erreurs: [],
  };
}

// ── « Faire le point » (projet completion-avancement, tâche 1) ──────────────
// Un seul formulaire remplace la rangée de gestes : où en est l'étape, qui doit
// agir, prochaine action, pour quand, note. UNE seule modification, préparée en
// réutilisant preparerGeste : chaque changement de statut produit exactement le
// patch du geste correspondant (mêmes colonnes ; les dates date_debut, date_fin,
// bloquee_depuis sont posées par la base, comme pour les gestes).

/** Mots du conseiller pour « qui a la balle ». */
export const LIBELLES_QUI_AGIT = Object.freeze({
  profero: "Moi / un collègue",
  client:  "Le client",
  banque:  "La banque",
  notaire: "Le notaire",
  tiers:   "Un tiers",
});

/** Mots du conseiller pour le statut visé. */
export const LIBELLES_POINT = Object.freeze({
  a_venir:        "À venir (pas encore démarrée)",
  en_cours:       "En cours",
  en_attente:     "On attend quelqu'un",
  bloquee:        "Bloquée",
  terminee:       "Terminée",
  non_applicable: "Non applicable",
});

/** Gestes rares, rangés derrière « Autres actions » (fonctionnement inchangé). */
export const GESTES_RARES = Object.freeze(["non_applicable", "rouvrir", "confirmer_reprise"]);

// Changement de statut proposé dans « Faire le point » → geste existant qui l'écrit.
const GESTE_DU_POINT = Object.freeze({
  "a_venir>en_cours":      "demarrer",
  "en_cours>en_attente":   "mettre_en_attente",
  "en_cours>bloquee":      "bloquer",
  "en_cours>terminee":     "terminer",
  "en_attente>en_cours":   "reprendre",
  "en_attente>bloquee":    "bloquer",
  "en_attente>terminee":   "terminer",
  "bloquee>en_cours":      "debloquer",
});

/** Geste correspondant à un passage de statut dans « Faire le point » (null = statut inchangé ou passage non proposé). */
export function gesteDuPoint(de, vers) {
  return GESTE_DU_POINT[`${de}>${vers}`] ?? null;
}

/**
 * Choix « Où en est l'étape ? » : le statut actuel, puis les statuts atteignables
 * par un geste disponible (jamais une transition refusée par TRANSITIONS).
 * @returns {{ statut: string, libelle: string, geste: string|null }[]}
 */
export function statutsPoint(etape) {
  const dispo = gestesDisponibles(etape);
  if (!dispo.length) return [];
  const cles = new Set(dispo.map((g) => g.cle));
  const choix = [{ statut: etape.statut, libelle: LIBELLES_POINT[etape.statut] ?? etape.statut, geste: null }];
  for (const vers of TRANSITIONS[etape.statut] ?? []) {
    const geste = gesteDuPoint(etape.statut, vers);
    if (!geste || !cles.has(geste) || !transitionAutorisee(etape.statut, vers)) continue;
    choix.push({ statut: vers, libelle: geste === "demarrer" ? "En cours (démarrer)" : LIBELLES_POINT[vers], geste });
  }
  return choix;
}

/** Gestes rares disponibles pour l'étape (« Autres actions »). */
export function gestesRares(etape) {
  return gestesDisponibles(etape).filter((g) => GESTES_RARES.includes(g.cle));
}

/**
 * Ouverture demandée par un geste (paramètre `gesteInitial` de la mission) :
 * un geste rare ouvre son formulaire, tout autre geste ouvre « Faire le point »
 * (statut pré-choisi pour un geste de statut, champ mis en avant sinon).
 * @returns {{ mode: "geste", cle: string } | { mode: "point", statut: string, focus: string|null } | null}
 */
export function ouvertureDepuisGeste(etape, cleGeste) {
  if (!etape || !gestesDisponibles(etape).some((g) => g.cle === cleGeste)) return null;
  if (GESTES_RARES.includes(cleGeste)) return { mode: "geste", cle: cleGeste };
  const cible = statutsPoint(etape).find((c) => c.geste === cleGeste);
  const focus = { prochaine_action: "prochaine_action", echeance: "echeance", changer_balle: "balle", bloquer: "note" }[cleGeste] ?? null;
  return { mode: "point", statut: cible ? cible.statut : etape.statut, focus };
}

const dateCourte = (v) => String(v ?? "").slice(0, 10);
const memeBalle = (etape, b) => (etape.balle ?? null) === (b.balle ?? null)
  && (etape.balle_utilisateur_id ?? null) === (b.balle_utilisateur_id ?? null)
  && (etape.balle_tiers_libelle ?? null) === (b.balle_tiers_libelle ?? null);

/**
 * Prépare l'unique modification de « Faire le point ».
 * @param {object} etape   ligne invest_dossier_etapes actuelle
 * @param {object} saisie  { statut, balle, balle_utilisateur_id, balle_tiers_libelle, prochaine_action, prochaine_action_id, echeance, note }
 * @param {string} aujourdhui date AAAA-MM-JJ (fournie par l'appelant)
 * @returns {{ patch: object|null, erreurs: string[], geste: string|null }}
 */
export function preparerPoint(etape, saisie = {}, aujourdhui = "") {
  if (!etape) return { patch: null, erreurs: ["Étape introuvable."], geste: null };
  const vers = texte(saisie.statut) || etape.statut;
  const choix = statutsPoint(etape).find((c) => c.statut === vers);
  if (!choix) return { patch: null, erreurs: [`« ${LIBELLES_POINT[vers] ?? vers} » n'est pas possible depuis cet état.`], geste: null };
  const erreurs = [];
  const note = texte(saisie.note);
  const geste = choix.geste;
  let patch = {};

  if (geste) {
    if (geste === "bloquer" && !note) erreurs.push("Indiquez le motif du blocage (note).");
    const r = preparerGeste(etape, geste, { ...saisie, motif: note }, aujourdhui);
    if (r.erreurs.length) erreurs.push(...r.erreurs.filter((e) => !(geste === "bloquer" && e === "Un motif est obligatoire.")));
    else patch = { ...r.patch };
  } else {
    if (STATUTS_AVEC_BALLE.includes(vers)) {
      const b = balleDepuisSaisie(saisie, erreurs);
      if (b.balle && !memeBalle(etape, b)) patch = { ...patch, ...b };
    }
    if (note) patch.commentaire = commentaireAvecMotif(etape.commentaire, "Point", note, aujourdhui);
  }

  const actionChangee = texte(saisie.prochaine_action) !== texte(etape.prochaine_action)
    || texte(saisie.prochaine_action_id) !== texte(etape.prochaine_action_id);
  if (actionChangee) {
    const r = preparerGeste(etape, "prochaine_action", saisie, aujourdhui);
    if (r.erreurs.length) erreurs.push(...r.erreurs); else Object.assign(patch, r.patch);
  }
  if (texte(saisie.echeance) !== dateCourte(etape.echeance)) {
    const r = preparerGeste(etape, "echeance", saisie, aujourdhui);
    if (r.erreurs.length) erreurs.push(...r.erreurs); else Object.assign(patch, r.patch);
  }

  if (!erreurs.length && !Object.keys(patch).length) erreurs.push("Rien à enregistrer : aucune information n'a changé.");
  if (patch.statut && !transitionAutorisee(etape.statut, patch.statut)) erreurs.push("Enchaînement de statut interdit.");
  return erreurs.length ? { patch: null, erreurs: [...new Set(erreurs)], geste } : { patch, erreurs: [], geste };
}

// ── « Terminée » → démarrer l'étape suivante (projet completion-avancement, tâche 3) ──
// Choix explicite du conseiller (case décochée par défaut). TROISIÈME écriture,
// distincte : après l'étape terminée (1) et les tâches cochées (2). Le patch est
// celui de « Faire le point » sur la ligne suivante avec le statut « en cours »,
// c'est-à-dire exactement le geste « demarrer » (qui agit) + prochaine action +
// échéance. Aucune fonction serveur : les règles de la base restent la référence.

/** Saisie de départ pour démarrer la suivante : reprend ce que la ligne porte déjà (rien n'est effacé sans le vouloir). */
export function saisieDemarrageSuivante(suivante, monId = "") {
  const l = suivante ?? {};
  return {
    statut: "en_cours",
    balle: l.balle || "profero",
    balle_utilisateur_id: l.balle_utilisateur_id || (l.balle ? "" : monId),
    balle_tiers_libelle: l.balle_tiers_libelle || "",
    prochaine_action: l.prochaine_action || "", prochaine_action_id: l.prochaine_action_id || "",
    echeance: l.echeance ? String(l.echeance).slice(0, 10) : "", note: "",
  };
}

/**
 * Prépare le démarrage de l'étape suivante.
 * @param {object} suivante  ligne invest_dossier_etapes « à venir » (etapeSuivante().ligne)
 * @param {object} saisie    { balle, balle_utilisateur_id, balle_tiers_libelle, prochaine_action, prochaine_action_id, echeance }
 * @param {string} aujourdhui date AAAA-MM-JJ (fournie par l'appelant)
 * @returns {{ patch: object|null, erreurs: string[] }}
 */
export function preparerDemarrageSuivante(suivante, saisie = {}, aujourdhui = "") {
  if (!suivante) return { patch: null, erreurs: ["Aucune étape suivante à démarrer."] };
  if (suivante.operation_id) return { patch: null, erreurs: ["Étape d'opération : non concernée."] };
  if (suivante.statut !== "a_venir") return { patch: null, erreurs: ["L'étape suivante n'est plus « à venir » : rechargez l'écran."] };
  const r = preparerPoint(suivante, { ...saisie, statut: "en_cours", note: "" }, aujourdhui);
  if (r.erreurs.length) return { patch: null, erreurs: r.erreurs.map((e) => `Étape suivante : ${e}`) };
  return { patch: r.patch, erreurs: [] };
}

const nomEtape = (cle) => {
  const ref = ETAPES_PARCOURS.find((e) => e.cle === cle);
  return ref ? `${ref.numero}. ${ref.libelle}` : String(cle ?? "");
};

/** Écriture à moitié faite : l'étape est terminée, la suivante n'a pas démarré. Dit clairement. */
export function messageEchecSuivante(cleCourante, cleSuivante, raison) {
  const r = texte(raison).replace(/[.\s]+$/, "") || "raison inconnue";
  return `L'étape ${nomEtape(cleCourante)} est terminée, mais l'étape ${nomEtape(cleSuivante)} n'a pas pu être démarrée : ${r}. Démarrez-la depuis le chemin.`;
}
