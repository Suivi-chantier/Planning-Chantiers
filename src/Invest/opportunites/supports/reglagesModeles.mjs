// src/Invest/opportunites/supports/reglagesModeles.mjs — réglages administrateur
// des modèles de supports (tâche 10).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `reglagesModeles.js`.
//
// Stockés dans `planning_config`, clé « opportunites_modeles » :
//   {
//     variante_fiche: "A" | "C",          // variante de la fiche commerciale
//     mentions_defaut: [texte],           // mentions ajoutées à tout support (en plus de la mention prévisionnelle)
//     coordonnees: { nom, telephone, email },  // affichées sur les supports
//     duree_validite_jours: 30,           // durée de validité d'une version validée
//   }
// Clé absente ou valeur illisible : valeurs par défaut (variante A, aucune
// mention, aucune coordonnée, 30 jours). Aucune coordonnée n'est inventée.
//
// La mention prévisionnelle obligatoire (MENTION_PREVISIONNELLE) n'est PAS un
// réglage : elle figure sur chaque support et ne peut pas être retirée. Si un
// réglage la contient, elle est écartée de la liste (pas de doublon).

import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.mjs";

export const CLE_REGLAGES_MODELES = "opportunites_modeles";
export const VARIANTES_FICHE = Object.freeze([
  { valeur: "A", libelle: "A · Prestige" },
  { valeur: "C", libelle: "C · Analyste" },
]);
export const DUREE_VALIDITE_DEFAUT = 30;
export const DUREE_VALIDITE_MIN = 1;
export const DUREE_VALIDITE_MAX = 365;
export const MAX_MENTIONS = 6;

const texte = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const cle = (s) => texte(s).toLowerCase().replace(/[.\s]+$/g, "");
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RE_TEL = /^[+()\d][\d\s.()+-]{5,}$/;

export const estMentionObligatoire = (m) => cle(m) === cle(MENTION_PREVISIONNELLE);

/** Liste de mentions propre : sans vide, sans doublon, sans la mention obligatoire. */
export function mentionsPropres(liste) {
  const vues = new Set();
  const sortie = [];
  for (const m of Array.isArray(liste) ? liste : []) {
    const t = texte(m);
    if (!t || estMentionObligatoire(t) || vues.has(cle(t))) continue;
    vues.add(cle(t));
    sortie.push(t);
  }
  return sortie.slice(0, MAX_MENTIONS);
}

export const reglagesParDefaut = () => ({
  variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "", telephone: "", email: "" }, duree_validite_jours: DUREE_VALIDITE_DEFAUT,
});

/** Lit une valeur enregistrée (ou absente) : toujours un réglage complet et sûr. */
export function normaliserReglages(brut) {
  const d = reglagesParDefaut();
  const b = brut && typeof brut === "object" && !Array.isArray(brut) ? brut : {};
  const c = b.coordonnees && typeof b.coordonnees === "object" ? b.coordonnees : {};
  const duree = Number(b.duree_validite_jours);
  return {
    variante_fiche: VARIANTES_FICHE.some((v) => v.valeur === b.variante_fiche) ? b.variante_fiche : d.variante_fiche,
    mentions_defaut: mentionsPropres(b.mentions_defaut),
    coordonnees: { nom: texte(c.nom), telephone: texte(c.telephone), email: texte(c.email) },
    duree_validite_jours: Number.isInteger(duree) && duree >= DUREE_VALIDITE_MIN && duree <= DUREE_VALIDITE_MAX ? duree : d.duree_validite_jours,
  };
}

/**
 * Contrôle une saisie avant enregistrement. Renvoie { ok, erreurs, valeur } ;
 * `valeur` est le réglage normalisé à écrire (seulement si ok).
 */
export function validerReglages(saisie) {
  const erreurs = [];
  const s = saisie && typeof saisie === "object" ? saisie : {};
  if (!VARIANTES_FICHE.some((v) => v.valeur === s.variante_fiche)) erreurs.push("Choisissez la variante de la fiche (A ou C).");
  const duree = Number(s.duree_validite_jours);
  if (!Number.isInteger(duree) || duree < DUREE_VALIDITE_MIN || duree > DUREE_VALIDITE_MAX) {
    erreurs.push(`La durée de validité est un nombre entier de jours, entre ${DUREE_VALIDITE_MIN} et ${DUREE_VALIDITE_MAX}.`);
  }
  const c = s.coordonnees && typeof s.coordonnees === "object" ? s.coordonnees : {};
  if (texte(c.email) && !RE_EMAIL.test(texte(c.email))) erreurs.push("L'adresse e-mail n'est pas valide.");
  if (texte(c.telephone) && !RE_TEL.test(texte(c.telephone))) erreurs.push("Le numéro de téléphone n'est pas valide.");
  const brutes = (Array.isArray(s.mentions_defaut) ? s.mentions_defaut : []).map(texte).filter(Boolean);
  if (brutes.some(estMentionObligatoire)) erreurs.push("La mention prévisionnelle est déjà ajoutée à chaque support : inutile de la saisir.");
  if (new Set(brutes.map(cle)).size < brutes.length) erreurs.push("Une mention est en double.");
  if (brutes.length > MAX_MENTIONS) erreurs.push(`Au plus ${MAX_MENTIONS} mentions par défaut.`);
  return { ok: erreurs.length === 0, erreurs, valeur: erreurs.length ? null : normaliserReglages(s) };
}

/** Durée de validité à appliquer à la prochaine validation (jours). */
export const dureeValiditeJours = (reglages) => normaliserReglages(reglages).duree_validite_jours;

/** Lecture d'une ligne planning_config : { error, data } → réglages (défaut si absent ou illisible). */
export function lireReglagesPlanningConfig(error, data) {
  if (error || !data) return { ...reglagesParDefaut(), disponible: !error };
  return { ...normaliserReglages(data.value), disponible: true };
}
