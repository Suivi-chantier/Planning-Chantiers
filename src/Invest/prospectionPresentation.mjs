// src/Invest/prospectionPresentation.mjs — Présentation de la page Prospection
// (projet refonte-invest-audit, tâche 4). Module pur : aucune base, aucune
// horloge (le jour est passé en paramètre), aucune règle métier modifiée :
// ni le score, ni les statuts, ni les calculs des tuiles. Ne fait qu'expliquer,
// présenter et choisir des couleurs.
import { TONS, estNonDisponible } from "./styleRenovation.mjs";

/** Explication courte de chaque tuile (même texte à l'écran et dans les contrôles). */
export const EXPLICATIONS_TUILES = Object.freeze({
  actifs: "Prospects ni signés, ni perdus. L'onglet Analyse compte aussi les signés et les perdus : son total est donc plus grand.",
  relance: "Prospects dont l'étape est À relancer (1re, 2e ou 3e relance).",
  atraiter: "Prospects actifs dont la prochaine action est prévue aujourd'hui ou déjà en retard.",
  ca: "Somme du CA potentiel saisi sur les fiches (à défaut, des honoraires estimés), tous prospects confondus.",
});

/**
 * Valeurs affichées par les tuiles à partir des chiffres déjà calculés par la page.
 * - `chiffres` absent (liste pas encore chargée) -> tout « non disponible » (null) ;
 * - CA potentiel : « non disponible » si aucune fiche ne porte de montant (une somme
 *   vide n'est pas un vrai 0 €) ; sinon la somme, inchangée.
 */
export function valeursTuiles(chiffres) {
  if (!chiffres) return { actifs: null, relance: null, atraiter: null, ca: null };
  const ca = Number(chiffres.nbAvecMontant) > 0 ? chiffres.ca : null;
  return {
    actifs: chiffres.actifs,
    relance: chiffres.relancePipeline,
    atraiter: chiffres.today,
    ca: estNonDisponible(ca) ? null : ca,
  };
}

/** Décompte lisible pour la tuile « Prospects » de l'onglet Analyse : le total n'est pas les actifs. */
export function detailTotalProspects({ total, actifs, signes, perdus }) {
  return `${actifs} actifs · ${signes} signé(s) · ${perdus} perdu(s) (total ${total})`;
}

const PALETTE_CONSEILLERS = ["bleu", "vert", "violet", "orange", "rouge"];

/** Couleur stable d'un conseiller (même clé = même couleur). Sans conseiller : gris. */
export function couleurConseiller(cle) {
  const k = String(cle || "").trim();
  if (!k) return TONS.gris;
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return TONS[PALETTE_CONSEILLERS[h % PALETTE_CONSEILLERS.length]];
}

/** Jours de retard d'une date d'action ("AAAA-MM-JJ" ou ISO) par rapport au jour donné ; 0 si pas en retard ou date absente. */
export function joursDeRetard(dateAction, jour) {
  if (!dateAction || !jour) return 0;
  const a = Date.parse(String(dateAction).slice(0, 10));
  const j = Date.parse(String(jour).slice(0, 10));
  if (!Number.isFinite(a) || !Number.isFinite(j) || a >= j) return 0;
  return Math.round((j - a) / 86400000);
}

/**
 * Colonnes du pipeline : largeurs adaptatives pour que toutes les étapes utiles
 * (jusqu'à Signé) tiennent à l'écran d'un ordinateur sans défiler. La colonne
 * « Perdu » est plus étroite et reste en dernier.
 */
export function colonnesPipeline(ids, { etroites = ["perdu"], min = 124, minEtroite = 96 } = {}) {
  return ids.map((id) => (etroites.includes(id) ? `minmax(${minEtroite}px, .6fr)` : `minmax(${min}px, 1fr)`)).join(" ");
}

/** Étapes terminées, repliables dans le pipeline pour gagner de la place. */
export const ETAPES_TERMINEES = ["signe", "perdu"];

/**
 * Colonnes réellement affichées dans le pipeline. Quand les étapes terminées
 * sont masquées, « Signé » et « Perdu » disparaissent de l'écran ; les
 * prospects concernés restent en base, comptés dans les tuiles et visibles en
 * vue Liste.
 */
export function colonnesAffichees(colonnes, afficherTerminees) {
  if (afficherTerminees) return colonnes;
  return colonnes.filter((c) => !ETAPES_TERMINEES.includes(c?.statut?.id ?? c?.id ?? c));
}

/** Largeur minimale d'une colonne sur téléphone (défilement au doigt). */
export const LARGEUR_COLONNE_TELEPHONE = 264;

/** Alignement des seuils : le téléphone passe en défilement horizontal à 767 px (useIsMobile / feuille Invest). */
export const SEUIL_TELEPHONE = 767;
