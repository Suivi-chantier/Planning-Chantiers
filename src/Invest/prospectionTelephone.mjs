// src/Invest/prospectionTelephone.mjs — Prospection sur téléphone (projet
// invest-mobile, tâches 4a et 7a). Module PUR de présentation : aucun accès
// Supabase, aucune horloge, aucun effet de bord, aucun calcul métier (ni score,
// ni relance, ni tri). Il ne fait que dire quoi afficher sur un petit écran :
// liens d'appel / SMS / e-mail d'une fiche, libellés courts, répartition des
// vues dans la barre du bas de page, nombre de filtres actifs.

/**
 * Numéro que le téléphone peut composer : chiffres, avec le « + » de tête
 * s'il existe. Renvoie "" quand la fiche n'a pas de numéro exploitable (champ
 * vide, ou texte sans numéro du type « à demander ») : l'écran affiche alors
 * « Pas de numéro » au lieu d'un bouton qui n'appellerait personne.
 */
export function numeroComposable(telephone) {
  const brut = String(telephone ?? "").trim();
  if (!brut) return "";
  const chiffres = brut.replace(/\D/g, "");
  if (chiffres.length < 6) return "";
  return (brut.startsWith("+") ? "+" : "") + chiffres;
}

/** Adresse utilisable dans un lien d'e-mail, ou "" . */
export function adresseEmail(email) {
  const brut = String(email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(brut) ? brut : "";
}

/**
 * Liens de contact d'une fiche. Chaque lien vaut null quand la donnée manque :
 * l'appelant n'affiche alors pas le bouton (ou l'affiche inactif, avec la
 * raison). Un lien ne vaut jamais "tel:" ou "sms:" tout court.
 */
export function liensContact(fiche) {
  const numero = numeroComposable(fiche?.telephone);
  const email = adresseEmail(fiche?.email);
  return {
    numero,
    appel: numero ? `tel:${numero}` : null,
    sms: numero ? `sms:${numero}` : null,
    email: email ? `mailto:${email}` : null,
  };
}

/** Texte affiché à la place des boutons Appeler / SMS quand le numéro manque. */
export const TEXTE_SANS_NUMERO = "Pas de numéro";

/**
 * Tuiles d'en-tête sur téléphone : chiffre + libellé court. `cle` renvoie aux
 * valeurs déjà calculées pour l'ordinateur (valeursTuiles) et à leur
 * explication (EXPLICATIONS_TUILES) : même chiffre, même explication, dépliée
 * à la demande.
 */
export const TUILES_TELEPHONE = [
  { cle: "actifs", court: "Actifs", libelle: "Prospects actifs" },
  { cle: "relance", court: "En relance", libelle: "En relance" },
  { cle: "atraiter", court: "À traiter", libelle: "À traiter" },
  { cle: "ca", court: "CA potentiel", libelle: "CA potentiel" },
];

/** Texte court d'une valeur indisponible (jamais 0, jamais vide). */
export const TEXTE_INDISPONIBLE_COURT = "non dispo.";

/** Vues toujours présentes dans la barre des vues, dans cet ordre. */
export const VUES_BARRE_TELEPHONE = ["journee", "pipeline", "liste", "planning"];

/** Libellés courts de la barre des vues (téléphone seulement). */
export const LIBELLES_COURTS_VUES = {
  journee: "Ma journée",
  pipeline: "Pipeline",
  liste: "Liste",
  planning: "Planning",
  conseillers: "Conseillers",
  analyse: "Analyse",
  discipline: "Discipline",
};

/**
 * Répartit les vues disponibles (déjà filtrées par l'appelant) entre la barre
 * et le bouton « Autres vues ». Aucune vue n'est retirée : ce qui n'est pas
 * dans la barre est dans `autres`.
 */
export function repartirVues(vues) {
  const liste = Array.isArray(vues) ? vues : [];
  const barre = VUES_BARRE_TELEPHONE.map((id) => liste.find((v) => v.id === id)).filter(Boolean);
  const autres = liste.filter((v) => !barre.includes(v));
  return { barre, autres };
}

/**
 * Nombre de filtres actifs derrière le bouton « Filtres » (la recherche,
 * toujours visible, n'est pas comptée).
 */
export function nombreFiltresActifs({ conseiller = "all", rapide = "all" } = {}) {
  return (conseiller && conseiller !== "all" ? 1 : 0) + (rapide && rapide !== "all" ? 1 : 0);
}

/** Libellé du bouton « Filtres » : dit toujours s'il y a des filtres actifs. */
export function libelleBoutonFiltres(nombre) {
  return nombre > 0 ? `Filtres (${nombre})` : "Filtres";
}
