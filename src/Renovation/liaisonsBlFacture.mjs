// ─────────────────────────────────────────────────────────────────────────────
// liaisonsBlFacture — état des BL liés à une facture (table facture_bl), en
// mots. RÈGLE UNIQUE partagée par (MÊME CHIFFRE = MÊME SERVICE) :
//   - la fiche d'une facture (RapprochementFactures.jsx, HistoDetail : badge
//     de chaque BL, phrase quand aucun BL n'est rattaché) ;
//   - la colonne « BL liés » de la liste « Factures de chantier » (demande de
//     François du 04/12/2026) et sa pastille de filtre.
// Aucun recalcul : le statut d'un BL est la colonne facture_bl.statut écrite
// au rapprochement (rapproche / ecart / manquant), la résolution d'un écart
// la colonne facture_bl.resolution (accepte / conteste). Un statut inconnu
// est dit comme tel, jamais rangé dans « rapproché ».
//
// Une impossibilité reste visible : lecture des liaisons en échec →
// « BL : lecture impossible » (jamais « aucun BL lié ») ; facture archivée
// sans rapprochement → « archivée sans BL » ; reçu, ticket, avoir → « — ».
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : liaisonsBlFacture.js. Lecture : rapprochementDonnees.js
// (lireLiaisonsBlFactures). Vérifié par scripts/verif-rapprochement-accueil.mjs.
// ─────────────────────────────────────────────────────────────────────────────

/** Statut d'une ligne facture ↔ BL, en mots (les valeurs enregistrées ne changent pas). */
export const LIBELLE_STATUT_BL = Object.freeze({ rapproche: "Rapproché", ecart: "Écart", manquant: "Manquant" });

/** Ton (clé de SEMANTIC) du badge d'un BL : même couleur dans la fiche et la liste. */
export function tonStatutBl(statut) {
  if (statut === "rapproche") return "success";
  if (statut === "ecart") return "warning";
  return "danger";
}

/** Libellé du badge d'un BL ; statut inconnu dit comme tel. */
export function libelleStatutBl(statut) {
  return LIBELLE_STATUT_BL[statut] || `Statut inconnu (${statut ?? "vide"})`;
}

/** Phrase de la fiche quand aucun BL n'est rattaché à la facture. */
export function libelleAucunBlFiche(statutFacture) {
  return statutFacture === "archivee"
    ? "Aucun BL rattaché (facture archivée sans rapprochement)."
    : "Aucun BL rattaché.";
}

/**
 * Le document de l'historique a-t-il des BL ? Non pour un reçu comptant /
 * facture directe 30j (kind « recu ») et pour un avoir fournisseur : « — ».
 */
export function blSansObjet(it) {
  return it?.kind !== "facture" || it?.raw?.type_document === "avoir";
}

/** Lignes facture_bl regroupées par facture_id (Map facture_id → lignes). */
export function regrouperLiaisonsParFacture(lignes = []) {
  const m = new Map();
  for (const l of lignes || []) {
    if (l?.facture_id == null) continue;
    const k = String(l.facture_id);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(l);
  }
  return m;
}

/** Comptes par état des lignes d'une facture (mêmes statuts que la fiche). */
export function compterEtatsBl(lignes = []) {
  const c = { nb: 0, rapproches: 0, ecarts: 0, ecartsAcceptes: 0, manquants: 0, inconnus: 0 };
  for (const b of lignes || []) {
    c.nb += 1;
    if (b?.statut === "rapproche") c.rapproches += 1;
    else if (b?.statut === "ecart") { if (b.resolution === "accepte") c.ecartsAcceptes += 1; else c.ecarts += 1; }
    else if (b?.statut === "manquant") c.manquants += 1;
    else c.inconnus += 1;
  }
  return c;
}

const pl = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;

/**
 * Résumé « BL liés » d'un document de l'historique.
 * @param {object} it document (construireHistoriqueRapprochement)
 * @param {{ parFacture?: Map|null, erreur?: string|null, chargement?: boolean }} lecture
 *   résultat de la lecture groupée des liaisons
 * @returns {{ etat: string, texte: string, ton: string|null, comptes?: object }}
 *   etat : sans_objet | chargement | lecture_impossible | archivee_sans_bl |
 *   aucun | rapproches | anomalies
 */
export function resumeBlFacture(it, lecture = {}) {
  if (blSansObjet(it)) return { etat: "sans_objet", texte: "—", ton: null };
  if (lecture?.erreur) return { etat: "lecture_impossible", texte: "BL : lecture impossible", ton: "danger" };
  if (lecture?.chargement || !lecture?.parFacture) return { etat: "chargement", texte: "…", ton: null };
  const lignes = lecture.parFacture.get(String(it.id)) || [];
  const comptes = compterEtatsBl(lignes);
  if (comptes.nb === 0) {
    return it.statut === "archivee"
      ? { etat: "archivee_sans_bl", texte: "archivée sans BL", ton: "info", comptes }
      : { etat: "aucun", texte: "aucun BL lié", ton: null, comptes };
  }
  const parts = [];
  if (comptes.ecarts) parts.push(pl(comptes.ecarts, "écart"));
  if (comptes.manquants) parts.push(pl(comptes.manquants, "manquant"));
  if (comptes.inconnus) parts.push(pl(comptes.inconnus, "statut inconnu", "statuts inconnus"));
  if (comptes.ecartsAcceptes) parts.push(pl(comptes.ecartsAcceptes, "écart accepté", "écarts acceptés"));
  const anomalie = comptes.ecarts + comptes.manquants + comptes.inconnus;
  if (!parts.length) {
    return { etat: "rapproches", texte: `${comptes.nb} BL · ${comptes.nb > 1 ? "rapprochés" : "rapproché"}`, ton: "success", comptes };
  }
  const ton = comptes.manquants || comptes.inconnus ? "danger" : comptes.ecarts ? "warning" : "success";
  return { etat: anomalie ? "anomalies" : "rapproches", texte: `${comptes.nb} BL · ${parts.join(" · ")}`, ton, comptes };
}

/**
 * Filtre « Écart ou BL manquant » : au moins un BL en écart non accepté,
 * manquant ou de statut inconnu (état « anomalies » du résumé). Lecture
 * indisponible : faux (la page le dit, le compte affiché est « — »).
 */
export function aEcartBl(it, lecture = {}) {
  return resumeBlFacture(it, lecture).etat === "anomalies";
}

/** Vrai quand la lecture des liaisons ne permet pas de compter (erreur ou en cours). */
export function lectureBlIndisponible(lecture = {}) {
  return !!lecture?.erreur || !!lecture?.chargement || !lecture?.parFacture;
}
