// src/Portail/rechercheVue.mjs — logique PURE de la carte « Votre recherche » de l'espace client.
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. La ligne arrive de la vue
// portail_recherche (champs présentables seulement : budget, apport, rendement_vise, zones,
// strategie, travaux_acceptes), lue par PortailClient.jsx pour le client, ou par
// portail_apercu_client pour l'aperçu du bureau ; elle est passée par etatSection() (portailVue.mjs).
//
// Règles (projet portail-client-invest, tâche 7) :
//   - critères définis avec le conseiller, en LECTURE SEULE : le client ne les modifie pas ;
//   - un critère absent n'est pas affiché : ni « — », ni « 0 € », ni ligne vide ;
//   - aucun critère renseigné : « Vos critères seront précisés avec votre conseiller » ;
//   - erreur de lecture : affichée comme une erreur, jamais comme une carte vide ;
//   - montants au format français (« 250 000 € »), pourcentages avec virgule (« 6,5 % »).

/** Colonnes lues dans la vue portail_recherche : les seules que le client peut recevoir. */
export const COLONNES_RECHERCHE = Object.freeze(["budget", "apport", "rendement_vise", "zones", "strategie", "travaux_acceptes"]);

export const TEXTES_RECHERCHE = Object.freeze({
  titre: "Votre recherche",
  intro: "Les critères définis avec votre conseiller.",
  chargement: "Chargement de vos critères de recherche…",
  erreur: "Impossible d'afficher vos critères de recherche pour le moment. Réessayez dans quelques instants.",
  vide: "Vos critères seront précisés avec votre conseiller.",
  changement: "Un changement ? Parlez-en à votre conseiller.",
  lienConseiller: "Contacter votre conseiller",
});

/** Travaux acceptés : valeurs de la fiche client → libellé lu par le client. */
const TRAVAUX = Object.freeze({
  "Léger": "Travaux légers",
  "Moyen": "Travaux moyens",
  "Lourd": "Travaux lourds",
  "Création de lots": "Création de lots",
  "À éviter": "Sans travaux",
});

const texte = (v) => (typeof v === "string" ? v.trim() : "");
/** Nombre strictement positif, sinon null (vide, 0, négatif, illisible). */
const positif = (v) => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** « 250 000 € » (espaces insécables, comme le reste de l'espace). null si absent ou nul. */
export function montantFr(v) {
  const n = positif(v);
  if (n === null) return null;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(n))} €`;
}

/** « 6,5 % » ; null si absent, nul ou supérieur à 100 (valeur incohérente : non affichée). */
export function pourcentageFr(v) {
  const n = positif(v);
  if (n === null || n > 100) return null;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n)} %`;
}

/**
 * Critères à afficher.
 * @param section  résultat d'etatSection() sur la vue portail_recherche ; undefined = encore en chargement.
 * @returns { etat: "chargement" | "erreur" | "vide", texte }
 *        | { etat: "pret", criteres: [{ cle, libelle, valeur }…] } — seulement les critères renseignés.
 */
export function criteresRecherche(section) {
  if (section === undefined || section === null || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_RECHERCHE.chargement };
  if (section.etat === "erreur" || !Array.isArray(section.lignes)) return { etat: "erreur", texte: TEXTES_RECHERCHE.erreur };
  const l = section.lignes[0] || {};
  const travaux = texte(l.travaux_acceptes);
  const candidats = [
    ["budget", "Budget", montantFr(l.budget)],
    ["zones", "Zone recherchée", texte(l.zones) || null],
    ["rendement_vise", "Rendement visé", pourcentageFr(l.rendement_vise) && `${pourcentageFr(l.rendement_vise)} minimum`],
    ["strategie", "Stratégie", texte(l.strategie) || null],
    ["travaux_acceptes", "Travaux", travaux ? (TRAVAUX[travaux] || travaux) : null],
    ["apport", "Apport prévu", montantFr(l.apport)],
  ];
  const criteres = candidats.filter(([, , valeur]) => valeur).map(([cle, libelle, valeur]) => ({ cle, libelle, valeur }));
  if (!criteres.length) return { etat: "vide", texte: TEXTES_RECHERCHE.vide };
  return { etat: "pret", criteres };
}
