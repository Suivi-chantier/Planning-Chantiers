// src/energieChantiers.mjs — à quel espace appartient un chantier : Profero
// Rénovation ou Profero Énergie (projet profero-energie, tâche 3 ;
// docs/projets/profero-energie.md).
//
// Décisions de François (16/12/2026) :
//   - dans l'espace Énergie, les pages de Rénovation ne montrent que les
//     chantiers clim (colonne chantiers.est_clim, cochée sur la fiche chantier) ;
//   - dans Rénovation, les chantiers clim disparaissent ;
//   - un chantier est soit Rénovation, soit Énergie : jamais compté deux fois,
//     jamais perdu (un chantier non coché reste dans Rénovation) ;
//   - pas de total groupe : les totaux de Rénovation baissent du montant des
//     chantiers clim, c'est voulu.
//
// Ce module ne fait que TRIER des listes : il ne calcule aucun montant, ne
// modifie aucun chantier (mêmes objets, même ordre) et ne lit aucune donnée
// lui-même. Module pur : ni base, ni réseau, ni horloge. Façade front :
// src/energieChantiers.js.
//
// Copie de secours : si la table des chantiers ne répond pas, l'application
// lit la copie planning_config « chantiers », qui ne contient pas est_clim
// (clé absente). Un tel chantier n'est jamais rangé en silence : il reste
// visible dans Rénovation (jamais perdu) et un bandeau dit que l'information
// clim est indisponible (invariant « une impossibilité doit rester visible »).

export const ESPACE_RENOVATION = "renovation";
export const ESPACE_ENERGIE = "energie";
export const ESPACE_INCONNU = "inconnu";

export const TEXTE_CLIM_INDISPONIBLE_RENOVATION =
  "Information clim indisponible (copie de secours) : les chantiers clim peuvent apparaître ici.";
export const TEXTE_CLIM_INDISPONIBLE_ENERGIE =
  "Information clim indisponible (copie de secours) : liste des chantiers clim incomplète.";
export const TEXTE_AUCUN_CHANTIER_CLIM =
  "Aucun chantier clim pour l'instant — cochez « Chantier clim » sur la fiche d'un chantier (page Chantiers, dans Rénovation).";
export const TEXTE_AUCUN_CHANTIER_LU =
  "Aucun chantier n'a pu être lu : la liste des chantiers clim est indisponible pour l'instant.";

const estEspace = (espace) => espace === ESPACE_ENERGIE ? ESPACE_ENERGIE : ESPACE_RENOVATION;

/** L'information clim est-elle connue pour ce chantier (clé est_clim présente) ? */
export function informationClimConnue(chantier) {
  return !!chantier && typeof chantier === "object" && Object.prototype.hasOwnProperty.call(chantier, "est_clim");
}

/**
 * Espace d'un chantier : « energie » (est_clim === true), « renovation »
 * (information connue, pas clim) ou « inconnu » (clé est_clim absente :
 * copie de secours).
 */
export function espaceDuChantier(chantier) {
  if (!informationClimConnue(chantier)) return ESPACE_INCONNU;
  return chantier.est_clim === true ? ESPACE_ENERGIE : ESPACE_RENOVATION;
}

/**
 * Le chantier appartient-il à la liste de cet espace ?
 * Énergie : est_clim === true. Rénovation : tout le reste, y compris un
 * chantier dont l'information clim est inconnue (jamais perdu).
 */
export function chantierDeLEspace(chantier, espace) {
  const clim = !!chantier && chantier.est_clim === true;
  return estEspace(espace) === ESPACE_ENERGIE ? clim : !clim;
}

/** Les chantiers de l'espace, dans le même ordre, objets inchangés. */
export function chantiersDeLEspace(chantiers, espace) {
  return (Array.isArray(chantiers) ? chantiers : []).filter((c) => chantierDeLEspace(c, espace));
}

/**
 * Identifiants des chantiers rangés dans L'AUTRE espace (ceux à retirer des
 * listes que les pages lisent elles-mêmes : relevés, comptes rendus…).
 * Rénovation : les chantiers clim. Énergie : tous les chantiers non clim
 * (information inconnue comprise : ils ne sont pas montrés dans Énergie).
 */
export function idsChantiersHorsEspace(chantiers, espace) {
  return (Array.isArray(chantiers) ? chantiers : [])
    .filter((c) => c && c.id != null && !chantierDeLEspace(c, espace))
    .map((c) => String(c.id));
}

/**
 * Retire d'une liste de lignes (relevés, comptes rendus…) celles des
 * chantiers d'un autre espace. Une ligne sans chantier, ou d'un chantier
 * inconnu de la liste, est gardée (comme avant).
 */
export function retirerLignesHorsEspace(lignes, idsHorsEspace, cle = "chantier_id") {
  if (!Array.isArray(lignes)) return lignes;
  const hors = idsHorsEspace instanceof Set ? idsHorsEspace : new Set((idsHorsEspace || []).map(String));
  if (!hors.size) return lignes;
  return lignes.filter((l) => !(l && l[cle] != null && hors.has(String(l[cle]))));
}

/**
 * Une page a modifié la liste de son espace (`listeEspace`) : on remet les
 * chantiers de l'autre espace, que la page ne voyait pas, À LEUR PLACE dans
 * la liste complète `tous`, pour qu'ils ne disparaissent ni de la mémoire de
 * l'application ni de l'ordre enregistré (l'ordre d'un chantier n'est
 * réécrit que si l'ordre relatif change : voir calculerEcritures).
 *   - les places des chantiers de l'espace sont remplies, dans l'ordre de la
 *     page, par les chantiers de la page déjà connus ;
 *   - un chantier de l'espace que la page a retiré reste retiré ;
 *   - un chantier nouveau (inconnu de `tous`) va à la fin ;
 *   - une liste complète renvoyée par une page (relecture de la base) est
 *     gardée telle quelle.
 * Aucun chantier masqué → la liste de la page, inchangée.
 */
export function reintegrerChantiersMasques(tous, listeEspace, espace) {
  const liste = Array.isArray(listeEspace) ? listeEspace : [];
  const base = Array.isArray(tous) ? tous : [];
  const cle = (c) => (c && c.id != null ? String(c.id) : null);
  const dansListe = new Set(liste.map(cle).filter(Boolean));
  const estMasque = (c) => cle(c) != null && !chantierDeLEspace(c, espace) && !dansListe.has(cle(c));
  if (!base.some(estMasque)) return liste;
  const idsBase = new Set(base.map(cle).filter(Boolean));
  const connusDeLaPage = liste.filter((c) => idsBase.has(cle(c)));
  const nouveaux = liste.filter((c) => !idsBase.has(cle(c)));
  const resultat = [];
  let i = 0;
  base.forEach((c) => {
    if (estMasque(c)) resultat.push(c);
    else if (dansListe.has(cle(c))) resultat.push(connusDeLaPage[i++]);
  });
  return [...resultat, ...nouveaux];
}

/**
 * Bandeau de l'espace, ou null. `chantiers` = liste complète lue (tous
 * espaces), `lus` = la lecture a eu lieu.
 *   - information clim inconnue (copie de secours) : bandeau d'avertissement ;
 *   - Énergie sans aucun chantier lu : la liste est indisponible (pas « aucun
 *     chantier clim ») ;
 *   - Énergie sans chantier clim : message clair, pas une page vide ambiguë.
 */
export function bandeauEspaceChantiers({ espace, chantiers, lus }) {
  if (!lus) return null;
  const e = estEspace(espace);
  const liste = Array.isArray(chantiers) ? chantiers : [];
  if (liste.some((c) => !informationClimConnue(c))) {
    return { ton: "alerte", texte: e === ESPACE_ENERGIE ? TEXTE_CLIM_INDISPONIBLE_ENERGIE : TEXTE_CLIM_INDISPONIBLE_RENOVATION };
  }
  if (e !== ESPACE_ENERGIE) return null;
  if (!liste.length) return { ton: "alerte", texte: TEXTE_AUCUN_CHANTIER_LU };
  if (!chantiersDeLEspace(liste, e).length) return { ton: "info", texte: TEXTE_AUCUN_CHANTIER_CLIM };
  return null;
}

/**
 * Fiche d'un chantier demandée alors qu'il n'est pas dans la liste de
 * l'espace ouvert (case clim cochée / décochée à l'instant, ou lien venu
 * d'ailleurs). Renvoie null si le chantier est inconnu (comportement
 * habituel de la fiche), sinon { texte, remettre } :
 *   - texte : où le chantier est désormais suivi ;
 *   - remettre : libellé du bouton qui le remet dans l'espace ouvert (null
 *     si l'information clim est inconnue : rien à proposer).
 * `peutOuvrirEnergie` : le profil peut entrer dans l'espace Énergie.
 */
export function explicationChantierHorsEspace({ chantiers, id, espace, peutOuvrirEnergie = false }) {
  if (id == null) return null;
  const c = (Array.isArray(chantiers) ? chantiers : []).find((x) => x && String(x.id) === String(id));
  if (!c || chantierDeLEspace(c, espace)) return null;
  const nom = c.nom ? `« ${c.nom} »` : "Ce chantier";
  if (estEspace(espace) === ESPACE_ENERGIE) {
    if (!informationClimConnue(c)) {
      return { texte: `${nom} : information clim indisponible (copie de secours), impossible de savoir s'il s'agit d'un chantier clim. Il reste affiché dans Profero Rénovation.`, remettre: null };
    }
    return {
      texte: `${nom} n'est pas un chantier clim : il est suivi dans l'espace Profero Rénovation (bouton « Portail », puis Profero Rénovation).`,
      remettre: "C'est un chantier clim : le remettre dans Profero Énergie",
    };
  }
  return {
    texte: `${nom} est maintenant un chantier clim : il est suivi dans l'espace Profero Énergie`
      + (peutOuvrirEnergie ? " (bouton « Portail », puis Profero Énergie)." : ", ouvert pour l'instant aux administrateurs et aux conducteurs."),
    remettre: "Ce n'est pas un chantier clim : le remettre dans Profero Rénovation",
  };
}
