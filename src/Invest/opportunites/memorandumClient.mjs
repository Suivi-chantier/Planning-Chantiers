// src/Invest/opportunites/memorandumClient.mjs — mémorandum d'investissement PRÉSENTABLE au client, figé à
// l'envoi d'une proposition (tâche 9b du projet portail-client-invest).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Façade front : memorandumClient.js.
//
// Règle « même chiffre = même service » : le contenu est celui que le bureau imprime — il vient de
// construireDonneesMemorandum (donneesPubliques.mjs), le module du mémorandum du bureau, appliqué à la
// version VALIDÉE envoyée. Ce module ne calcule, n'arrondit ni ne reformate rien : il RECOPIE, champ par
// champ (liste blanche), les seules parties propres au mémorandum, et retire ce qui est interne :
//   - la ligne « dont honoraires Profero Invest » du plan de financement ;
//   - les références internes (référence de l'opportunité OPP-…, référence du bien PFI-…) ;
//   - les coordonnées du support (le client a la carte de SON conseiller dans son espace) ;
//   - les photos (servies à part, par liens temporaires) ; l'adresse (jamais dans le mémorandum) ;
//   - les alertes et tout le reste (vendeur, agence, annonce, prix, notes : absents de la liste blanche).
// Les champs communs à la fiche (titre, accroche, description, points forts, chiffres clés, mentions,
// ville, secteur, validité) ne sont PAS figés ici : le portail les lit dans portail_propositions (tâche 9a).
//
// La base (invest_figer_memorandum) vérifie à nouveau chaque ligne contre la version validée et refuse
// tout contenu différent : ce module ne fait que préparer, il ne décide pas.

import { construireDonneesMemorandum } from "./supports/donneesPubliques.mjs";

/** Clés du contenu figé (ordre de la base : triées). */
export const CLES_CONTENU = Object.freeze(["financement", "logements", "memo", "risques"]);
export const CLES_MEMO = Object.freeze(["accompagnement", "avant_apres", "caracteristiques", "division", "environnement", "exploitation",
  "hypotheses", "hypotheses_texte", "marge", "patrimoine", "programme"]);
const BLOCS_LIGNES = ["caracteristiques", "exploitation", "marge", "division", "patrimoine", "hypotheses"];

export const TEXTES_MEMO_ENVOI = Object.freeze({
  transmis: "mémorandum transmis",
  nonTransmis: "mémorandum non transmis",
  transmettre: "Transmettre le mémorandum",
  nonValidee: "Le mémorandum ne peut être transmis que pour une version validée.",
  alerte: "Mémorandum non transmis : une donnée confidentielle a été détectée dans ses textes.",
  indisponible: "Mémorandum au client pas encore disponible : la base n'est pas encore à jour (migration de la tâche 9b en attente de validation).",
});

const texte = (v) => (typeof v === "string" ? v : "");
const liste = (v) => (Array.isArray(v) ? v : []);

/** Une ligne de chiffre, recopiée telle quelle : { libelle, texte, nature, aConfirmer }. */
const ligne = (l) => ({ libelle: texte(l?.libelle), texte: texte(l?.texte), nature: typeof l?.nature === "string" ? l.nature : null, aConfirmer: l?.aConfirmer === true });
const estHonoraires = (l) => /honoraire/i.test(texte(l?.libelle));

/**
 * Contenu présentable à figer, à partir de l'objet de construireDonneesMemorandum (version validée).
 * @returns {{ financement, logements, risques, memo }}
 */
export function contenuMemorandumClient(memo) {
  const m = memo?.memo || {};
  const blocs = Object.fromEntries(BLOCS_LIGNES.map((cle) => [cle, liste(m[cle]).map(ligne)]));
  return {
    financement: liste(memo?.financement).filter((l) => !estHonoraires(l)).map(ligne),
    logements: liste(memo?.logements).map((l) => ({ libelle: texte(l?.libelle), type: texte(l?.type), loyer: texte(l?.loyer),
      nature: typeof l?.nature === "string" ? l.nature : null, aConfirmer: l?.aConfirmer === true })),
    risques: liste(memo?.risques).filter((r) => typeof r === "string"),
    memo: {
      environnement: texte(m.environnement), programme: texte(m.programme), hypotheses_texte: texte(m.hypotheses_texte),
      accompagnement: texte(m.accompagnement),
      avant_apres: liste(m.avant_apres).map((a) => ({ libelle: texte(a?.libelle), avant: ligne(a?.avant), apres: ligne(a?.apres) })),
      ...blocs,
    },
  };
}

/**
 * Mémorandum à figer pour la version VALIDÉE envoyée : même module que le bureau, puis liste blanche.
 * @param p.opportunite  ligne invest_opportunites
 * @param p.version      version validée (donnees, validee_le, numero, donnees_publiques)
 * @param p.bien         ligne invest_biens (sert au contrôle de confidentialité des textes)
 * @returns {{ ok: true, contenu } | { ok: false, raison }}
 */
export function memorandumAFiger({ opportunite, version, bien = null }) {
  if (!version?.validee_le) return { ok: false, raison: TEXTES_MEMO_ENVOI.nonValidee };
  const memo = construireDonneesMemorandum({ opportunite, version, bien, reglages: null, urlsPhotos: {}, contact: null });
  if (liste(memo.alertes).length > 0) return { ok: false, raison: TEXTES_MEMO_ENVOI.alerte };
  return { ok: true, contenu: contenuMemorandumClient(memo) };
}

/** La table ou la fonction de la tâche 9b n'existe pas encore (migration non appliquée). */
export function memorandumBaseNonAJour(erreur) {
  if (!erreur) return false;
  const code = String(erreur.code || "");
  const t = `${erreur.message || ""} ${erreur.details || ""} ${erreur.hint || ""}`;
  return ["42P01", "PGRST205", "PGRST202", "42883"].includes(code)
    || (/invest_opportunite_memorandums|invest_figer_memorandum/.test(t) && /does not exist|could not find|schema cache/i.test(t));
}
