// src/Portail/memorandumVue.mjs — logique PURE des photos et du mémorandum d'une proposition (espace client, tâche 9b).
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. Les données arrivent en paramètre :
//   - le mémorandum figé de la version validée envoyée (vue portail_memorandums, ou clé « memorandums » de
//     portail_apercu_client pour l'aperçu du bureau) ;
//   - les liens temporaires des photos (fonction portail-proposition-photos : des liens, jamais un chemin).
//
// Règles (projet portail-client-invest, tâche 9b) :
//   - même chiffre = même service : le mémorandum affiche les lignes FIGÉES par le module du bureau
//     (memorandum.mjs) au moment de l'envoi, contrôlées par la base ; ce module ne recalcule rien ;
//   - les textes partagés avec la proposition (titre, accroche, description, points forts, chiffres clés, mentions,
//     ville, secteur, validité) viennent de la même ligne portail_propositions que la carte ;
//   - l'adresse exacte n'apparaît que si portail_propositions la fournit (client sous mission signée) ;
//   - un mémorandum absent (proposition envoyée avant la tâche 9b, ou base pas encore à jour) s'affiche
//     « mémorandum non disponible », jamais comme une erreur ni comme un mémorandum vide ;
//   - photos : chargement, erreur, aucune photo et « non disponibles » sont quatre états distincts.

export const TEXTES_MEMORANDUM = Object.freeze({
  bouton: "Voir le mémorandum",
  titre: "Mémorandum d'investissement",
  chargement: "Préparation du mémorandum…",
  erreur: "Impossible d'afficher le mémorandum pour le moment. Réessayez dans quelques instants.",
  indisponible: "Mémorandum non disponible pour cette proposition : votre conseiller peut vous le transmettre sur demande.",
  imprimer: "Imprimer / PDF",
  fermer: "Fermer",
});

export const TEXTES_PHOTOS = Object.freeze({
  titre: "Photos",
  chargement: "Chargement des photos…",
  erreur: "Impossible d'afficher les photos pour le moment. Réessayez dans quelques instants.",
  vide: "Aucune photo pour cette proposition.",
  indisponible: "Photos non disponibles pour le moment.",
  alt: "Photo du bien",
});

/** Colonnes lues dans la vue portail_memorandums (les seules que le client reçoit). */
export const COLONNES_MEMORANDUMS = Object.freeze(["envoi_id", "version_numero", "date_version", "contenu"]);

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const liste = (v) => (Array.isArray(v) ? v : []);
const objet = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
const dateIso = (v) => {
  const t = texte(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
};

// Base pas encore à jour : vue ou fonction inconnue (PostgREST / Postgres).
const CODES_ABSENT = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);

/**
 * Section « mémorandums » à partir de la réponse de lecture { data, error } (ou d'un tableau déjà lu pour l'aperçu).
 * Vue absente (migration pas encore appliquée) → section vide, donc « mémorandum non disponible ».
 * @returns {{ etat: "chargement" | "erreur" | "pret", lignes: object[] }}
 */
export function sectionMemorandums(reponse) {
  // Absente (aperçu d'une base pas encore à jour, ancien écran) : rien de figé, donc « non disponible ».
  if (reponse === undefined || reponse === null) return { etat: "pret", lignes: [] };
  if (Array.isArray(reponse)) return { etat: "pret", lignes: reponse };
  if (reponse.etat === "chargement") return { etat: "chargement", lignes: [] };
  if (reponse.error) {
    return CODES_ABSENT.has(String(reponse.error.code || "")) ? { etat: "pret", lignes: [] } : { etat: "erreur", lignes: [] };
  }
  return { etat: "pret", lignes: Array.isArray(reponse.data) ? reponse.data : [] };
}

/** Le mémorandum d'UNE proposition (envoi) : chargement, erreur, indisponible ou disponible. */
export function etatMemorandum(section, envoiId) {
  if (!section || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_MEMORANDUM.chargement };
  if (section.etat === "erreur") return { etat: "erreur", texte: TEXTES_MEMORANDUM.erreur };
  const ligne = liste(section.lignes).find((l) => l && l.envoi_id === envoiId);
  const contenu = objet(ligne?.contenu);
  if (!contenu || !objet(contenu.memo)) return { etat: "indisponible", texte: TEXTES_MEMORANDUM.indisponible };
  return { etat: "disponible", texte: TEXTES_MEMORANDUM.bouton, ligne };
}

const ligneFigee = (l) => (objet(l) ? { libelle: texte(l.libelle), texte: texte(l.texte), nature: texte(l.nature) || null, aConfirmer: l.aConfirmer === true } : null);
const lignes = (v) => liste(v).map(ligneFigee).filter((l) => l && l.libelle);

/**
 * Données du mémorandum pour le module du bureau (construireMemorandum, option client) :
 * lignes figées du mémorandum + textes partagés de la proposition + liens des photos.
 * Jamais de référence interne, de coordonnées du support ni d'adresse hors mission signée.
 */
/** Blocs retirables servis par la vue portail_memorandums (clé `informations` du contenu). */
export const INFORMATIONS_MEMO = Object.freeze(["financement", "logements", "carte_ville", "points_forts", "projet"]);

export function donneesMemorandumClient({ proposition = {}, ligne = {}, photos = [] } = {}) {
  const c = objet(ligne.contenu) || {};
  const memo = objet(c.memo) || {};
  const p = proposition || {};
  const ville = texte(p.ville);
  const secteur = texte(p.secteur);
  const jusquau = dateIso(p.valide_jusquau);
  const numero = Number.isInteger(ligne.version_numero) ? ligne.version_numero : null;
  return {
    titre: texte(p.titre),
    accroche: texte(p.accroche),
    description: texte(p.description),
    strategie: texte(p.strategie),
    ville,
    secteur,
    localisation: { ville, secteur },
    points_forts: liste(p.points_forts).map(texte).filter(Boolean),
    indicateurs: liste(p.indicateurs).map(ligneFigee).filter((l) => l && l.libelle),
    mentions: liste(p.mentions).map(texte).filter(Boolean),
    validite: jusquau ? { validee: true, jusquau } : null,
    photos: liste(photos).filter((x) => x && typeof x.url === "string" && x.url).map((x) => ({ url: x.url })),
    financement: lignes(c.financement),
    logements: liste(c.logements).filter(objet).map((l) => ({ libelle: texte(l.libelle), type: texte(l.type), loyer: texte(l.loyer), nature: texte(l.nature) || null, aConfirmer: l.aConfirmer === true })),
    risques: liste(c.risques).map(texte).filter(Boolean),
    // Informations publiées de la version (tâche 3l réseaux) : un bloc retiré reste absent.
    informations: Object.fromEntries(INFORMATIONS_MEMO.map((k) => [k, objet(c.informations)?.[k] !== false])),
    reference: "",
    coordonnees: {},
    version: numero ? { numero } : null,
    date_version: dateIso(ligne.date_version),
    memo: {
      environnement: texte(memo.environnement),
      programme: texte(memo.programme),
      hypotheses_texte: texte(memo.hypotheses_texte),
      accompagnement: texte(memo.accompagnement),
      caracteristiques: lignes(memo.caracteristiques),
      avant_apres: liste(memo.avant_apres).filter(objet).map((l) => ({ libelle: texte(l.libelle), avant: ligneFigee(l.avant) || { aConfirmer: true }, apres: ligneFigee(l.apres) || { aConfirmer: true } })),
      exploitation: lignes(memo.exploitation),
      marge: lignes(memo.marge),
      division: lignes(memo.division),
      patrimoine: lignes(memo.patrimoine),
      hypotheses: lignes(memo.hypotheses),
    },
  };
}

/** Adresse à passer au mémorandum : seulement celle que la base a fournie (mission signée). */
export const adresseMemorandum = (proposition) => texte(proposition?.adresse);

/**
 * Photos d'une proposition à partir de la réponse de la fonction portail-proposition-photos.
 * @param reponse undefined (chargement) | { indisponible: true } | { data, error }
 * @returns {{ etat: "chargement" | "erreur" | "vide" | "indisponible" | "pret", texte?: string, photos: {url, principale}[] }}
 */
export function etatPhotos(reponse) {
  if (reponse === undefined) return { etat: "chargement", texte: TEXTES_PHOTOS.chargement, photos: [] };
  if (!reponse || reponse.indisponible) return { etat: "indisponible", texte: TEXTES_PHOTOS.indisponible, photos: [] };
  if (reponse.error || reponse.data?.ok !== true) {
    // Fonction pas encore en service (404) : « non disponibles » ; toute autre panne : une erreur.
    const statut = Number(reponse.error?.context?.status || reponse.statut || 0);
    return statut === 404
      ? { etat: "indisponible", texte: TEXTES_PHOTOS.indisponible, photos: [] }
      : { etat: "erreur", texte: TEXTES_PHOTOS.erreur, photos: [] };
  }
  const photos = liste(reponse.data.photos)
    .filter((x) => x && typeof x.url === "string" && /^https:\/\//.test(x.url))
    .slice(0, 20)
    .map((x, i) => ({ url: x.url, principale: i === 0 }));
  return photos.length ? { etat: "pret", photos } : { etat: "vide", texte: TEXTES_PHOTOS.vide, photos: [] };
}
