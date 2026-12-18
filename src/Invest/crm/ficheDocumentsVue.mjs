// src/Invest/crm/ficheDocumentsVue.mjs — logique PURE de l'onglet « Documents » de la fiche client, maquette B
// (projet fiche-client-salesforce, tâche 6). Aucun accès Supabase, aucune horloge : les données arrivent en paramètre.
//
// L'onglet regroupe TOUTES les pièces du client, sans rien recalculer :
//   1. par mission (missions empilées comme l'onglet Dossier : missionsEmpilees) — l'acte authentique, lu par
//      acteSigneVue (signatureNotaire.mjs, le même libellé « Acte signé le … » que la fiche mission), et le décompte
//      des pièces de la mission par avancementPieces (piecesMission.mjs, le même « X / Y reçues » que l'onglet
//      Documents de la mission) ; le détail par catégorie est l'écran existant de la mission (DocumentsMission) ;
//   2. les pièces suivies du client (liste de strategie_data, écran existant FicheDocuments, déménagé tel quel) ;
//   3. les pièces demandées au client par son espace : celles de la collecte de l'étude patrimoniale que le client
//      voit (statut « Demandé ») ou a déjà renvoyées (« Reçu », « Validé », « À vérifier ») — même liste que la
//      fonction portail_pieces_demandees et que la liste « Prêt pour le portail » (STATUTS_PIECE_TRAITEE) — et ses dépôts ;
//   4. les fichiers du client (Drive), en lecture seule, comme avant.
// Une lecture impossible n'est jamais un vide : etat « illisible », texte « lecture impossible ».
import { acteSigneVue, CATEGORIE_ACTE } from "../dossiers/signatureNotaire.mjs";
import { avancementPieces, documentsProfero } from "../dossiers/piecesMission.mjs";
import { missionsEmpilees, NON_RENSEIGNE, LECTURE_IMPOSSIBLE } from "./ficheClientVue.mjs";
import { STATUTS_PIECE_TRAITEE } from "./pretPortail.mjs";

export const AUCUN_DOCUMENT = "aucun document";
export const AUCUN_ACTE = "aucun acte authentique rangé";

/** Sections de l'onglet, dans l'ordre d'affichage. Tout ce que montrait la partie « documents » de l'ancien onglet
 *  « Patrimoine & documents » est repris : pièces suivies, dépôts du client, pièces de l'étude, fichiers Drive. */
export const SECTIONS_DOCUMENTS = Object.freeze([
  { cle: "missions", libelle: "Documents des missions" },
  { cle: "pieces_suivies", libelle: "Pièces suivies du client" },
  { cle: "portail", libelle: "Pièces demandées dans l'espace client" },
  { cle: "drive", libelle: "Fichiers du client (Drive)" },
].map((s) => Object.freeze(s)));

/** Statut d'une pièce de la collecte, tel que le conseiller le lit dans l'onglet : demandé / reçu. */
export const ETATS_PIECE_PORTAIL = Object.freeze({
  "Demandé": { etat: "demande", libelle: "demandé" },
  "À vérifier": { etat: "a_verifier", libelle: "reçu, à vérifier" },
  "Reçu": { etat: "recu", libelle: "reçu" },
  "Validé": { etat: "recu", libelle: "reçu (validé)" },
});
/** Dépôts montrés : ceux que le client voit lui-même dans son espace (vue portail_depots). */
export const STATUTS_DEPOT_MONTRES = Object.freeze(["a_verifier", "accepte", "refuse"]);
export const LIBELLES_DEPOT = Object.freeze({ a_verifier: "à vérifier", accepte: "accepté", refuse: "refusé" });

const liste = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const texte = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * Documents de chaque mission du client.
 * @param p.dossiers  lignes invest_dossiers du client ; null = illisibles
 * @param p.pieces    lignes invest_dossier_pieces de ces missions ; null = illisibles
 * @returns {{ etat: "illisible"|"aucune_mission"|"ok", texte: string|null, missions: object[] }}
 */
export function documentsMissions({ dossiers = [], pieces = [], aujourdhui = null } = {}) {
  if (dossiers === null) return { etat: "illisible", texte: `Missions : ${LECTURE_IMPOSSIBLE}`, missions: [] };
  const pile = missionsEmpilees(dossiers, aujourdhui);
  if (!pile.length) return { etat: "aucune_mission", texte: "Aucune mission : aucun document de mission.", missions: [] };
  const illisibles = pieces === null;
  const missions = pile.map((m) => {
    const siennes = illisibles ? [] : liste(pieces).filter((p) => p.dossier_id === m.dossierId);
    // Acte : seulement par acteSigneVue (signatureNotaire.mjs), jamais recalculé ici.
    const vue = illisibles ? null : acteSigneVue(siennes.filter((p) => p.categorie === CATEGORIE_ACTE));
    const acte = illisibles ? { etat: "illisible", texte: `Acte authentique : ${LECTURE_IMPOSSIBLE}`, vue: null }
      : vue ? { etat: "ok", texte: vue.libelle, vue } : { etat: "absent", texte: AUCUN_ACTE, vue: null };
    const avancement = avancementPieces(siennes);
    return {
      ...m,
      modifiable: m.enCours,
      acte,
      etat: illisibles ? "illisible" : siennes.length ? "ok" : "vide",
      nombre: illisibles ? null : siennes.length,
      avancement: illisibles ? null : avancement,
      documentsProfero: illisibles ? null : documentsProfero(siennes).length,
      resume: illisibles ? `Documents : ${LECTURE_IMPOSSIBLE}`
        : !siennes.length ? AUCUN_DOCUMENT
        : avancement.total ? `${avancement.recues} / ${avancement.total} pièces reçues` : `${siennes.length} document${siennes.length > 1 ? "s" : ""}`,
    };
  });
  return { etat: "ok", texte: null, missions };
}

/**
 * Pièces demandées au client dans son espace (collecte de l'étude patrimoniale) et ses dépôts.
 * @param p.structuration          dernière étude patrimoniale ({ donnees }) ou null s'il n'y en a pas
 * @param p.structurationIllisible true si l'étude n'a pas pu être lue
 * @param p.depots                 lignes invest_portail_depots du client ; null = illisibles
 */
export function piecesPortail({ structuration = null, structurationIllisible = false, depots = [] } = {}) {
  const lignes = [];
  let pieces;
  if (structurationIllisible) pieces = { etat: "illisible", texte: `Étude patrimoniale : ${LECTURE_IMPOSSIBLE}` };
  else if (!structuration) pieces = { etat: "sans_etude", texte: "Pas d'étude patrimoniale : aucune pièce demandée dans l'espace client." };
  else {
    const docs = liste(structuration?.donnees?.collecte?.documents);
    for (const d of docs) {
      if (!STATUTS_PIECE_TRAITEE.includes(d.statut)) continue;
      const e = ETATS_PIECE_PORTAIL[d.statut];
      lignes.push({ id: texte(d.id) || null, libelle: texte(d.label) || `intitulé ${NON_RENSEIGNE}`, categorie: texte(d.categorie) || null,
        obligatoire: d.required === true, statut: d.statut, etat: e.etat, etatLibelle: e.libelle });
    }
    const aDemander = docs.filter((d) => d.statut === "À demander").length;
    pieces = lignes.length ? { etat: "ok", texte: null, aDemander }
      : { etat: "aucune", texte: "Aucune pièce demandée au client dans son espace.", aDemander };
  }
  const ordre = { demande: 0, a_verifier: 1, recu: 2 };
  lignes.sort((a, b) => ordre[a.etat] - ordre[b.etat] || a.libelle.localeCompare(b.libelle, "fr"));
  const depotsVue = depots === null ? { etat: "illisible", texte: `Dépôts du client : ${LECTURE_IMPOSSIBLE}`, lignes: [] } : (() => {
    const l = liste(depots).filter((d) => STATUTS_DEPOT_MONTRES.includes(d.statut))
      .sort((a, b) => String(b.depose_le || "").localeCompare(String(a.depose_le || "")))
      .map((d) => ({ id: d.id, libelle: texte(d.libelle) || `intitulé ${NON_RENSEIGNE}`, nomFichier: texte(d.nom_fichier) || null,
        statut: d.statut, statutLibelle: LIBELLES_DEPOT[d.statut], deposeLe: d.depose_le ? String(d.depose_le).slice(0, 10) : null,
        motif: d.statut === "refuse" ? texte(d.motif) || null : null }));
    return l.length ? { etat: "ok", texte: null, lignes: l } : { etat: "aucun", texte: "Aucun dépôt du client.", lignes: [] };
  })();
  return {
    pieces: { ...pieces, lignes },
    depots: depotsVue,
    demandees: lignes.filter((l) => l.etat === "demande").length,
    recues: lignes.filter((l) => l.etat !== "demande").length,
  };
}
