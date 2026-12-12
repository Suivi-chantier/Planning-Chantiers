// ─────────────────────────────────────────────────────────────────────────────
// reglageSousTraitance — écrans du réglage « Chantiers sous-traités »
// (tâche 2 de docs/projets/chantiers-sous-traites.md) :
//   - bloc « Exécution » de la fiche chantier (BlocExecutionChantier.jsx) ;
//   - indicateur « Sous-traité — <sous-traitant> » du bandeau de la fiche ;
//   - champs sous-traitant de Réglages > Fournisseurs (Admin.jsx).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : reglageSousTraitance.js. Les règles de fond (mode, montant,
// régimes de TVA) viennent de sousTraitance.mjs : rien n'est recréé ici.
//
// Retour en « Interne » : seul mode_execution est écrit. Sous-traitant,
// montant et dates restent en base (ignorés tant que le chantier est
// interne) : repasser en « Sous-traité » les retrouve, et aucun chiffre d'un
// chantier interne ne les lit.
// ─────────────────────────────────────────────────────────────────────────────

import {
  MODE_INTERNE, MODE_SOUS_TRAITE, normaliserModeExecution, normaliserMontantSousTraite,
  normaliserRegimeTva, estSousTraite,
} from "./sousTraitance.mjs";

const txt = (v) => (v == null ? "" : String(v));
const texteOuNull = (v) => { const s = txt(v).trim(); return s || null; };
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateOuNull = (v) => { const s = txt(v).trim().slice(0, 10); return RE_DATE.test(s) ? s : null; };

/** Montant affiché dans le champ (virgule décimale, vide si non renseigné). */
function montantVersSaisie(v) {
  const n = normaliserMontantSousTraite(v);
  return n == null ? "" : String(n).replace(".", ",");
}

/** Formulaire du bloc « Exécution » pré-rempli depuis le chantier. */
export function brouillonExecution(chantier) {
  const c = chantier && typeof chantier === "object" ? chantier : {};
  return {
    mode: normaliserModeExecution(c.mode_execution),
    sousTraitantId: txt(c.sous_traitant_id).trim(),
    montant: montantVersSaisie(c.montant_sous_traite_ht),
    debut: dateOuNull(c.intervention_debut) || "",
    fin: dateOuNull(c.intervention_fin) || "",
  };
}

export const MESSAGE_MONTANT_ILLISIBLE = "Montant du contrat illisible : saisis un nombre positif (ex. 13 500 ou 655,20), ou laisse vide.";
export const MESSAGE_DATES_INVERSEES = "La fin d'intervention est avant le début.";

/**
 * Contrôle du formulaire et champs du chantier à écrire.
 *   - Interne : { mode_execution: 'interne' } seulement (les autres champs
 *     restent en base, voir l'en-tête) ;
 *   - Sous-traité : les cinq champs ; tout est facultatif sauf la forme
 *     (montant lisible et >= 0, fin pas avant le début).
 * @returns {{ ok: boolean, erreurs: string[], champs: object|null }}
 */
export function validerExecution(brouillon) {
  const b = brouillon && typeof brouillon === "object" ? brouillon : {};
  const mode = normaliserModeExecution(b.mode);
  if (mode === MODE_INTERNE) return { ok: true, erreurs: [], champs: { mode_execution: MODE_INTERNE } };
  const erreurs = [];
  const saisieMontant = txt(b.montant).trim();
  const montant = saisieMontant ? normaliserMontantSousTraite(saisieMontant) : null;
  if (saisieMontant && montant == null) erreurs.push(MESSAGE_MONTANT_ILLISIBLE);
  const debut = dateOuNull(b.debut);
  const fin = dateOuNull(b.fin);
  if (debut && fin && fin < debut) erreurs.push(MESSAGE_DATES_INVERSEES);
  if (erreurs.length) return { ok: false, erreurs, champs: null };
  return {
    ok: true, erreurs: [],
    champs: {
      mode_execution: MODE_SOUS_TRAITE,
      sous_traitant_id: texteOuNull(b.sousTraitantId),
      montant_sous_traite_ht: montant,
      intervention_debut: debut,
      intervention_fin: fin,
    },
  };
}

/**
 * Sous-traitants proposés dans la liste : fournisseurs marqués sous-traitants,
 * triés par nom ; le sous-traitant déjà choisi reste proposé même s'il a
 * perdu sa marque (le choix enregistré ne disparaît jamais de l'écran).
 */
export function optionsSousTraitants(fournisseurs, idActuel = "") {
  const liste = Array.isArray(fournisseurs) ? fournisseurs : [];
  const id = txt(idActuel).trim();
  return liste
    .filter((f) => f && f.id != null && (f.est_sous_traitant === true || (id && String(f.id) === id)))
    .map((f) => ({ id: String(f.id), nom: txt(f.nom).trim() || "(sans nom)" }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/**
 * Indicateur du bandeau de la fiche : null pour un chantier interne, sinon
 * « Sous-traité — <nom> ». Un sous-traitant absent ou introuvable est dit
 * tel quel, jamais masqué (« une impossibilité reste visible »).
 */
export function libelleIndicateurSousTraite(chantier, fournisseurs = []) {
  if (!estSousTraite(chantier)) return null;
  const id = txt(chantier.sous_traitant_id).trim();
  if (!id) return "Sous-traité — sous-traitant non renseigné";
  const f = (Array.isArray(fournisseurs) ? fournisseurs : []).find((x) => x && String(x.id) === id);
  if (!f) return "Sous-traité — sous-traitant introuvable";
  return `Sous-traité — ${txt(f.nom).trim() || "(sans nom)"}`;
}

// ─── Réglages > Fournisseurs ────────────────────────────────────────────────
export const MESSAGE_SIRET_INVALIDE = "Le SIRET doit compter 14 chiffres (ou rester vide).";

/** Champs sous-traitant du formulaire fournisseur, pré-remplis. */
export function brouillonFournisseurSousTraitance(f) {
  const x = f && typeof f === "object" ? f : {};
  return {
    est_sous_traitant: x.est_sous_traitant === true,
    regime_tva: normaliserRegimeTva(x.regime_tva) || "",
    siret: txt(x.siret),
    contact: txt(x.contact),
    telephone: txt(x.telephone),
  };
}

/**
 * Champs sous-traitant à écrire dans `fournisseurs` (tous facultatifs).
 * SIRET : espaces retirés, 14 chiffres ou vide. Le régime de TVA est gardé
 * même si la case est décochée (comme le chantier repassé en interne).
 * @returns {{ ok: boolean, erreur: string|null, champs: object|null }}
 */
export function champsFournisseurSousTraitance(brouillon) {
  const b = brouillon && typeof brouillon === "object" ? brouillon : {};
  const siret = txt(b.siret).replace(/[\s.]/g, "");
  if (siret && !/^\d{14}$/.test(siret)) return { ok: false, erreur: MESSAGE_SIRET_INVALIDE, champs: null };
  return {
    ok: true, erreur: null,
    champs: {
      est_sous_traitant: b.est_sous_traitant === true,
      regime_tva: normaliserRegimeTva(b.regime_tva),
      siret: siret || null,
      contact: texteOuNull(b.contact),
      telephone: texteOuNull(b.telephone),
    },
  };
}

// ─── Consignes pour le sous-traitant (tâche 12) ─────────────────────────────
// Texte libre écrit par Profero, lu par le sous-traitant dans son espace.
// Rien d'interne ici : le libellé du champ le rappelle à la saisie.
export const CONSIGNES_LONGUEUR_MAX = 4000;
export const MESSAGE_CONSIGNES_TROP_LONGUES = `Consignes trop longues : ${CONSIGNES_LONGUEUR_MAX} caractères au plus.`;

/** Valeur du champ « consignes » pré-remplie depuis le chantier. */
export function brouillonConsignes(chantier) {
  return txt(chantier && typeof chantier === "object" ? chantier.consignes_sous_traitant : "");
}

/**
 * Contrôle des consignes et champ du chantier à écrire.
 * Vide → null (le sous-traitant lit « aucune consigne particulière »).
 * @returns {{ ok: boolean, erreurs: string[], champs: object|null }}
 */
export function validerConsignes(saisie) {
  const t = txt(saisie).replace(/\r\n?/g, "\n").trim();
  if (t.length > CONSIGNES_LONGUEUR_MAX) return { ok: false, erreurs: [MESSAGE_CONSIGNES_TROP_LONGUES], champs: null };
  return { ok: true, erreurs: [], champs: { consignes_sous_traitant: t || null } };
}
