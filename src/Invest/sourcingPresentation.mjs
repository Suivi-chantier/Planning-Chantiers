// src/Invest/sourcingPresentation.mjs — Règles d'affichage pures de la page
// Sourcing (projet refonte-invest-audit, tâche 11). Aucun accès base, aucune
// horloge. Ne change ni le score ni les catégories : ces règles restent dans
// Sourcing.jsx (computeSourcingAnalysis, getCategory).

/** Les 5 onglets, en une seule barre. « Opportunités » est devenu « Annonces à qualifier »
 *  (pour ne pas le confondre avec la page Opportunités du menu). */
export const ONGLETS_SOURCING = Object.freeze([
  { id: "dashboard", label: "Vue d’ensemble" },
  { id: "annonces", label: "Annonces à qualifier" },
  { id: "recherches", label: "Recherches portails" },
  { id: "import", label: "Importer" },
  { id: "parametres", label: "Paramètres & historique" },
]);

export const NOM_ONGLET_ANNONCES = "Annonces à qualifier";
export const NOM_ONGLET_IMPORT = "Importer";
export const NOM_ONGLET_PARAMETRES = "Paramètres & historique";

/** Aucune collecte automatique n'existe : ces deux chiffres ne sont pas mesurés. */
export const TEXTE_SUIVI_NON_DISPONIBLE = "Suivi non disponible";
export const EXPLICATION_SUIVI =
  "Aucune collecte automatique des annonces : ce chiffre n'est pas mesuré.";

/** Les 4 étapes du bloc « Comment ça marche ». */
export const ETAPES_COMMENT_CA_MARCHE = Object.freeze([
  { n: 1, titre: "Mes recherches", texte: "Définir ce que je cherche (zones, budget, types de biens).", ton: "bleu", onglet: "parametres" },
  { n: 2, titre: "Ouvrir les portails", texte: "Générer les liens Leboncoin et SeLoger et les ouvrir.", ton: "vert", onglet: "recherches" },
  { n: 3, titre: "Coller les annonces", texte: "Coller les liens des annonces intéressantes.", ton: "violet", onglet: "import" },
  { n: 4, titre: "Qualifier", texte: "Lire la note, puis créer le bien ou écarter l'annonce.", ton: "orange", onglet: "annonces" },
]);

/** Couleur du trait selon la catégorie (A+ à D). */
export const TONS_CATEGORIE = Object.freeze({ "A+": "vert", A: "vert", B: "bleu", C: "orange", D: "gris" });
export function tonDeCategorie(categorie) {
  return TONS_CATEGORIE[categorie] || "gris";
}

/** Valeurs des 5 tuiles. null = « non disponible » (liste pas chargée) ; les deux dernières ne sont jamais chiffrées. */
export function valeursTuilesSourcing(stats) {
  if (!stats) return { total: null, hot: null, toContact: null };
  return { total: stats.total, hot: stats.hot, toContact: stats.toContact };
}

/** Action proposée sur une ligne : « Créer le bien » pour A et A+, « Qualifier » pour les autres. */
export function actionDeLigne(categorie, bienCree) {
  if (bienCree) return { type: "deja", libelle: "Bien créé" };
  if (categorie === "A+" || categorie === "A") return { type: "creer", libelle: "Créer le bien" };
  return { type: "qualifier", libelle: "Qualifier" };
}

/** Prix au m² : calculé seulement si prix et surface sont positifs, sinon null (affiché « — »). */
export function prixAuM2(prix, surface) {
  const p = Number(prix), s = Number(surface);
  return p > 0 && s > 0 ? Math.round(p / s) : null;
}

/** Texte de remplacement de la note tant que prix ET surface ne sont pas saisis. */
export const TEXTE_NOTE_EN_ATTENTE = "La note s'affichera dès que le prix et la surface seront saisis";
export function noteDisponible(prix, surface) {
  return Number(prix) > 0 && Number(surface) > 0;
}

/** Filtre de recherche de la liste : titre, ville, code postal. */
export function annonceCorrespond(annonce, recherche) {
  const q = String(recherche || "").trim().toLowerCase();
  if (!q) return true;
  const texte = `${annonce?.titre || ""} ${annonce?.ville || ""} ${annonce?.code_postal || ""}`.toLowerCase();
  return texte.includes(q);
}
