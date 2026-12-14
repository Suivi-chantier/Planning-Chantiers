// src/Portail/actualitesVue.mjs — logique PURE de la rubrique « Actualités immobilières » de l'espace client
// (tâche 17 du projet portail-client-invest).
//
// Les articles viennent de la fonction de base portail_actualites (articles du quotidien au statut « valide »
// seulement, colonnes publiables seulement), lue par lectureActualites.js pour le client et pour l'aperçu admin.
// Ce module transforme sa réponse ({ data, error } de supabase-js) en état d'affichage.
// Aucun accès Supabase, aucune horloge, aucun effet de bord.
//
// Règles (décision de Matthieu : rien n'est montré aux clients tant qu'il ne l'a pas validé) :
//   - interrupteur planning_config « portail_actualites_clients », fermé par défaut : tant que la base ne dit pas
//     explicitement { visible: true }, le CLIENT ne voit rien de la rubrique (état « masque » : pas de carte vide) ;
//   - double filet : seul un article au statut « valide » est affiché, même si la base en renvoyait un autre ;
//   - chaque article porte la mention « Information générale, ne constitue pas un conseil personnalisé. » ;
//   - sources avec lien (http/https seulement) et date de publication, ou « date non indiquée par la source ».
//   - aperçu admin : la rubrique est montrée même fermée, avec un bandeau ; chargement, erreur et « pas encore
//     installée sur la base » y sont des états distincts (une impossibilité reste visible).
//     Côté client, une lecture impossible ne révèle pas la rubrique : la base n'a pas confirmé qu'elle est ouverte.

/** Clé planning_config de l'interrupteur (même forme « fermé par défaut » que portail_recap_hebdo). */
export const CLE_INTERRUPTEUR_ACTUALITES = "portail_actualites_clients";
/** Mention obligatoire, à l'identique de la contrainte de la table invest_quotidien_articles. */
export const MENTION_ACTUALITES = "Information générale, ne constitue pas un conseil personnalisé.";
/** Nombre d'articles servis au plus (même limite que la fonction de base). */
export const ARTICLES_MAX = 20;

export const TEXTES_ACTUALITES = Object.freeze({
  titre: "Actualités immobilières",
  intro: "Les nouvelles qui comptent pour un investisseur, expliquées simplement par Profero à partir des sources officielles.",
  vide: "Aucun article publié pour le moment. Les prochains paraîtront ici.",
  chargement: "Chargement des actualités…",
  erreur: "Impossible de charger les actualités pour le moment. Réessayez dans quelques instants.",
  indisponible: "La rubrique n'est pas encore installée sur la base : rien ne peut être montré pour l'instant.",
  bandeauFerme: "Aperçu réservé aux administrateurs : cette rubrique n'est pas encore visible des clients. Elle le sera quand Matthieu l'aura ouverte.",
  bandeauOuvert: "Rubrique visible des clients.",
  impact: "Ce que ça change pour un investisseur",
  lireSuite: "Lire l'article",
  sources: "Sources",
  sansDate: "date de publication non indiquée par la source",
});

const RUBRIQUES = Object.freeze({
  taux: "Taux",
  conditions_bancaires: "Conditions bancaires",
  lois: "Lois et réglementation",
  fiscalite: "Fiscalité",
  jurisprudence: "Jurisprudence",
  marche: "Marché",
  recap_week_end: "Récapitulatif du week-end",
});
/** Libellé de rubrique lisible ; une clé inconnue reste lisible (« Actualité »), jamais une clé technique. */
export const libelleRubrique = (sujet) => RUBRIQUES[sujet] || "Actualité";

/**
 * Lit l'interrupteur (même règle que la fonction de base) : ouvert seulement pour { visible_clients: true }.
 * @param {unknown} valeur  colonne value de planning_config (null si aucune ligne)
 */
export function interrupteurOuvert(valeur) {
  return !!valeur && typeof valeur === "object" && !Array.isArray(valeur) && valeur.visible_clients === true;
}

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})/;
/** "2026-12-14" → "14/12/2026" ; date absente ou illisible → "". */
export function dateCourte(iso) {
  const m = DATE_ISO.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Lien de source sûr : http(s) seulement (jamais javascript:, data:, etc.), sinon null. */
export function lienSourceSur(lien) {
  const t = String(lien ?? "").trim();
  if (!/^https?:\/\/[^\s<>"']+$/i.test(t)) return null;
  try { const u = new URL(t); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}

/** Paragraphes d'un texte (séparés par une ligne vide), sans paragraphe vide. */
export const paragraphes = (texte) => String(texte ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** Source mise en forme pour l'affichage. */
export function sourceClient(s) {
  const nom = String(s?.nom ?? "").trim() || "Source";
  const date = dateCourte(s?.date_publication);
  return { nom, lien: lienSourceSur(s?.lien), date: date ? `publié le ${date}` : TEXTES_ACTUALITES.sansDate };
}

/**
 * Article publiable, ou null s'il ne doit pas être affiché (statut autre que « valide », titre absent).
 * La mention affichée est TOUJOURS la mention obligatoire, quelle que soit la valeur reçue.
 */
export function articleClient(a) {
  if (!a || typeof a !== "object" || a.statut !== "valide") return null;
  const titre = String(a.titre ?? "").trim();
  if (!titre) return null;
  return {
    id: String(a.id ?? titre),
    titre,
    rubrique: libelleRubrique(a.sujet),
    edition: dateCourte(a.edition),
    chapo: String(a.chapo ?? "").trim(),
    corps: paragraphes(a.corps),
    impact: String(a.impact ?? "").trim(),
    sources: (Array.isArray(a.sources) ? a.sources : []).map(sourceClient),
    mention: MENTION_ACTUALITES,
  };
}

const fonctionAbsente = (e) => e?.code === "PGRST202" || e?.code === "42883"
  || /could not find the function|function .*portail_actualites.* does not exist/i.test(String(e?.message ?? ""));

/**
 * État d'affichage de la rubrique.
 * @param reponse  { data, error } de supabase.rpc("portail_actualites", …) ; undefined = chargement en cours
 * @param {{ apercu?: boolean }} o  apercu = aperçu « Voir comme le client » du bureau (administrateurs)
 * @returns {{ etat: "masque"|"chargement"|"erreur"|"indisponible"|"vide"|"pret", texte?: string,
 *            articles: object[], bandeau: string, ouvertAuxClients: boolean }}
 */
export function sectionActualites(reponse, { apercu = false } = {}) {
  const r = (etat, extra = {}) => ({ etat, texte: "", articles: [], bandeau: "", ouvertAuxClients: false, ...extra });
  if (reponse === undefined) return apercu ? r("chargement", { texte: TEXTES_ACTUALITES.chargement }) : r("masque");
  if (!reponse || reponse.error || !reponse.data || typeof reponse.data !== "object" || Array.isArray(reponse.data)) {
    if (!apercu) return r("masque");
    return fonctionAbsente(reponse?.error) ? r("indisponible", { texte: TEXTES_ACTUALITES.indisponible }) : r("erreur", { texte: TEXTES_ACTUALITES.erreur });
  }
  const d = reponse.data;
  if (d.visible !== true) return r("masque");
  const ouvertAuxClients = d.ouvert_aux_clients === true;
  // Côté client, la base ne sert la rubrique que si elle est ouverte : toute autre réponse ne montre rien.
  if (!apercu && !ouvertAuxClients) return r("masque");
  if (!Array.isArray(d.articles)) {
    return apercu ? r("erreur", { texte: TEXTES_ACTUALITES.erreur }) : r("masque");
  }
  const bandeau = apercu ? (ouvertAuxClients ? TEXTES_ACTUALITES.bandeauOuvert : TEXTES_ACTUALITES.bandeauFerme) : "";
  const articles = d.articles.map(articleClient).filter(Boolean).slice(0, ARTICLES_MAX);
  if (!articles.length) return r("vide", { texte: TEXTES_ACTUALITES.vide, bandeau, ouvertAuxClients });
  return r("pret", { articles, bandeau, ouvertAuxClients });
}
