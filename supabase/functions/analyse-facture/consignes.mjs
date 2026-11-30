// ─────────────────────────────────────────────────────────────────────────────
// analyse-facture — CONSIGNES DE LECTURE PAR FOURNISSEUR, PURES.
//
// Projet « Rapprochement factures », tâche 12 (cahier §4 P2) : quand le
// fournisseur est DÉJÀ CONNU au moment de la lecture (choisi à la main, ou
// lecture ciblée d'un BL sur une facture dont le fournisseur est retenu), ses
// consignes (`fournisseurs.consignes_lecture`, résumé de sa fiche « comment
// lire » §3) sont ajoutées à la fin de la consigne envoyée à l'IA.
// Sans fournisseur connu, ou sans consignes : la consigne est inchangée, à
// l'octet près.
//
// Aucun réseau, aucune base, aucune horloge : index.ts relit la ligne
// `fournisseurs` avec le client de l'utilisateur (RLS), ce module décide du
// texte. Testé dans tests/analyseFactureConsignes.test.mjs (données fictives).
//
// POINT D'ENTRÉE POUR LA TÂCHE 13 (lecture de la couche texte du PDF) : il
// suffit que le navigateur transmette `fournisseur_id` — par exemple celui
// retrouvé grâce au n° de TVA lu dans la couche texte (reconnaitreFournisseur,
// src/fournisseursNoms.mjs) — via analyserFactureAvecRepli(…, { fournisseurId }).
// Rien d'autre n'est à changer ici.
// ─────────────────────────────────────────────────────────────────────────────

/** Longueur maximale des consignes (contrainte de la colonne en base). */
export const CONSIGNES_LONGUEUR_MAX = 4000;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Identifiant du fournisseur transmis par le navigateur, ou null.
 * Seul un UUID passe : la valeur sert de filtre à une lecture en base.
 * @param {unknown} corps
 * @returns {string | null}
 */
export function lireFournisseurId(corps) {
  const v = corps && typeof corps === "object" ? /** @type {{ fournisseur_id?: unknown }} */ (corps).fournisseur_id : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  return RE_UUID.test(s) ? s.toLowerCase() : null;
}

// Caractères de contrôle retirés (tabulation et retour à la ligne gardés).
// eslint-disable-next-line no-control-regex
const nettoyer = (s) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();

/**
 * Bloc de consignes d'un fournisseur, prêt à ajouter à la consigne de base.
 * @param {{ nom?: string | null, consignes_lecture?: string | null } | null | undefined} fournisseur
 * @returns {string} texte, ou "" si rien à ajouter
 */
export function blocConsignesFournisseur(fournisseur) {
  if (!fournisseur || typeof fournisseur !== "object") return "";
  const consignes = nettoyer(fournisseur.consignes_lecture).slice(0, CONSIGNES_LONGUEUR_MAX).trim();
  if (!consignes) return "";
  const nom = nettoyer(fournisseur.nom).replace(/\s+/g, " ").slice(0, 120) || "ce fournisseur";
  return `Consignes de lecture propres au fournisseur ${nom} (fournisseur déjà identifié avant la lecture) :
${consignes}
Ces consignes complètent les règles ci-dessus et priment en cas de contradiction, sauf deux règles qui restent absolues : répondre uniquement par l'objet JSON demandé, et ne jamais inventer un numéro ou un montant. Dans la lecture d'un seul BL, date_livraison correspond à date_bl. Si le document n'est manifestement pas une facture de ${nom}, ignore ces consignes et signale-le dans incertitudes.`;
}

/**
 * Consigne finale envoyée à l'IA.
 * @param {string} consigneBase  consigne générale (facture entière ou BL ciblé)
 * @param {{ fournisseur?: { nom?: string | null, consignes_lecture?: string | null } | null }} [contexte]
 *        fournisseur connu, ou null
 * @returns {string}
 */
export function assemblerConsigne(consigneBase, { fournisseur = null } = {}) {
  const bloc = blocConsignesFournisseur(fournisseur);
  return bloc ? `${consigneBase}\n\n${bloc}` : consigneBase;
}
