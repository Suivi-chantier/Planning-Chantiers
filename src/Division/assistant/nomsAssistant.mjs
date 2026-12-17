// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA : noms lisibles des pièces (demande de
// François du 17/12/2026 : « Fais que l'assistant IA utilise aussi les noms des
// pièces »). Module PUR (aucune base, aucune horloge) ; façade assistant.js.
//
// Les noms viennent du SEUL module qui nomme les pièces (ecrans/nomsPieces.mjs) :
// « Pièce N » du PDF iMapper du niveau quand il est joint (noms fournis par
// rapprocherPdfPlan), nom ou usage enregistré, sinon « Pièce à définir N ». Ce
// sont donc les mêmes noms que sur le plan, dans la liste et dans les fiches.
//
//   - Contexte envoyé au modèle : pour chaque pièce du niveau affiché, nom
//     lisible = identifiant technique (l'identifiant reste la cible de ses
//     propositions d'action), avec la consigne de parler des pièces par leur
//     nom. Quelques mots par pièce ; rien du tout sans pièce (sortie inchangée).
//   - Affichage : tout identifiant de pièce resté dans un message ou une carte
//     d'action est remplacé par le nom lisible.
// ─────────────────────────────────────────────────────────────────────────────
import { nomsPieces, PIECE_A_DEFINIR } from "../ecrans/nomsPieces.mjs";
import { nomPiecePropre as propre } from "./protocole.mjs";

/**
 * Pièces d'un état de plan, dans l'ordre stable des numéros → [{ id, nom }]
 * (bloc de contexte : blocPieces de protocole.mjs, module partagé avec le serveur).
 * `noms` : noms fournis (PDF iMapper du niveau), comme pour nomsPieces.
 */
export function piecesAssistant(etat, { noms = null } = {}) {
  return Object.values(nomsPieces(etat, { noms })).sort((a, b) => a.numero - b.numero).map((p) => ({ id: p.id, nom: propre(p.nom) }));
}

// Forme abrégée d'un identifiant long dans les aperçus d'action (outils.mjs, `court`).
const court = (id) => (String(id).length > 14 ? `${String(id).slice(0, 12)}…` : null);

/**
 * Table de remplacement pour l'affichage → { [texte à remplacer]: nom lisible }.
 * Clés : identifiant de chaque pièce (et sa forme abrégée), et l'ancien
 * « Pièce à définir N » quand la pièce a reçu depuis un autre nom (PDF joint
 * après coup) : une action proposée avant garde ainsi le nom du plan.
 */
export function tableNomsAffichage(etat, { noms = null } = {}) {
  const t = {};
  for (const p of Object.values(nomsPieces(etat, { noms }))) {
    const nom = propre(p.nom);
    t[p.id] = nom;
    if (court(p.id)) t[court(p.id)] = nom;
    if (p.aDefinir === false) t[`${PIECE_A_DEFINIR} ${p.numero}`] = nom;
  }
  return t;
}

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Remplace dans un texte les identifiants de pièces par leur nom lisible (table de tableNomsAffichage). */
export function remplacerNomsPieces(texte, table) {
  if (texte == null || !table) return texte;
  const cles = Object.keys(table).filter((k) => k && table[k] && table[k] !== k).sort((a, b) => b.length - a.length);
  if (!cles.length) return texte;
  const re = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${cles.map(echapper).join("|")})(?![\\p{L}\\p{N}_-])`, "gu");
  return String(texte).replace(re, (m) => table[m]);
}
