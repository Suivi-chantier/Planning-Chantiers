// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — blocages actionnables de la barre d'avancement (projet
// plan-decoupe-premiers-retours, tâche 1 ; question de François du 17/12/2026
// devant « Étape suivante : Lever le blocage » : « Que suis-je censé faire ? »).
// Module PUR (aucune base, aucune horloge) ; façade blocagesActions.js.
//
// Chaque blocage du bilan de préparation (texte inchangé, releve/bilan.mjs)
// reçoit, quand on sait quoi faire, un bouton qui mène à l'action :
//   - « Aucune entrée confirmée… » → « Placer l'entrée » : onglet Plan ›
//     Contraintes, « Que voulez-vous placer ? » avec Entrée présélectionnée ;
//   - « N paire(s) de pièces se chevauchent » (rapport de préparation, code
//     ROOMS_OVERLAP, pièces en cause dans `refs`) → « Voir les pièces qui se
//     recouvrent » : onglet Plan, les pièces mises en évidence, avec
//     « Pièce à définir 2 et Pièce à définir 3 se recouvrent sur environ 45 m² ».
//     Tâche 4 : l'onglet Plan ouvre alors les corrections de la paire
//     (plan/CorrectionRecouvrement.jsx), sans retoucher iMapper ni le DXF.
//     Le rapport ne garde pas la surface recouverte : elle vient de
//     contraintes/chevauchements.mjs (mêmes fonctions et même tolérance que la
//     préparation), pour l'affichage seulement ;
//   - un blocage sans action connue garde son texte, sans bouton.
// Correctif du 18/12/2026 : chaque bouton nomme l'élément d'action atteint à
// l'arrivée (cible.action, ciblesAction.mjs : « Que voulez-vous placer ? »,
// panneau de correction des pièces qui se recouvrent).
// Les noms des pièces viennent de nomsPieces.mjs (les mêmes partout).
// ─────────────────────────────────────────────────────────────────────────────
import { NO_ENTRANCE_MSG } from "../../releve/bilan.mjs";
import { chevauchementsPieces } from "../../contraintes/chevauchements.mjs";
import { nomsPieces } from "../nomsPieces.mjs";
import { CIBLES_ACTION } from "./ciblesAction.mjs";

export const ACTION_ENTREE = Object.freeze({
  cle: "placer_entree",
  libelle: "Placer l'entrée",
  aide: "Onglet Plan › Contraintes : « Entrée » est déjà choisie, cliquez sur le plan à l'endroit de l'entrée, puis vérifiez dans sa fiche qu'elle est confirmée.",
});
export const ACTION_CHEVAUCHEMENT = Object.freeze({
  cle: "voir_chevauchement",
  libelle: "Voir les pièces qui se recouvrent",
  aide: "Corrigez-les ici, sans retoucher iMapper ni le DXF : la zone commune appartient à l'une des pièces, devient une pièce à part, ou les deux pièces sont réunies (aperçu sur le plan, puis « Confirmer »).",
});

/** Surface recouverte → « environ 45 m² » (≥ 10 m² : entier ; sinon une décimale). */
export function texteEnviron(m2) {
  if (!Number.isFinite(m2)) return null;
  const v = m2 >= 10 ? String(Math.round(m2)) : (Math.round(m2 * 10) / 10).toFixed(1).replace(".", ",").replace(/,0$/, "");
  return `environ ${v} m²`;
}

/**
 * Blocages de l'étape « Contraintes » d'un niveau → [{ texte, action }] (même ordre).
 * blocages : textes du bilan ; preparation : rapport de préparation ({ blockers: [{ code, message, refs }] }) ;
 * plan : état du plan ({ objects }) ; noms : noms fournis (nomsPieces). action = null si aucune action connue,
 * sinon { cle, libelle, aide, demande } (demande : ce que l'écran d'arrivée doit faire).
 */
export function actionsBlocages({ blocages = [], preparation = null, plan = null, noms = null } = {}) {
  const pieces = plan ? nomsPieces(plan, { noms }) : {};
  const nom = (id) => pieces[id]?.nom ?? "une pièce";
  return blocages.map((texte) => {
    if (texte === NO_ENTRANCE_MSG) {
      return { texte, action: { ...ACTION_ENTREE, demande: { type: "placer", choix: "ENTRANCE" }, cible: { onglet: "plan", vuePlan: "contraintes", action: [CIBLES_ACTION.placerEntree] } } };
    }
    const b = (preparation?.blockers || []).find((x) => x.code === "ROOMS_OVERLAP" && x.message === texte);
    if (!b) return { texte, action: null };
    const paires = plan ? chevauchementsPieces(plan, b.refs || null) : [];
    const detail = paires.map((p) => `${nom(p.a)} et ${nom(p.b)} se recouvrent sur ${texteEnviron(p.surface_m2)}`).join(" ; ");
    const ids = paires.length ? [...new Set(paires.flatMap((p) => [p.a, p.b]))] : [...(b.refs || [])];
    if (!ids.length) return { texte, action: null };
    const message = detail || texte;
    return { texte: message, action: { ...ACTION_CHEVAUCHEMENT, demande: { type: "localiser", ids, message, aide: ACTION_CHEVAUCHEMENT.aide },
      cible: { onglet: "plan", vuePlan: "plan", action: [CIBLES_ACTION.corrigerRecouvrement, CIBLES_ACTION.planRecouvrement] } } };
  });
}
