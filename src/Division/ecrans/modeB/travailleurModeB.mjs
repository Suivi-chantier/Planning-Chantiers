// Point d'entrée Web Worker de l'écran mode B (tâche 15) : création d'une
// variante, générateur à gabarits, aperçu et application d'une opération,
// comparaison et actualisation sur le dernier relevé, verdicts des règles
// PRO — hors du fil de la page.
// Aucun accès au DOM ni à la base. Message : { id, type, args } → réponse
// { id, ok: true, resultat } ou { id, ok: false, erreur } (erreur technique).
// Les refus « métier » (opération refusée, géométrie non validée…) sont dans
// `resultat` ({ ok: false, erreur: { code, message, refs } }).
import { apercuOperation, apercuRebasage, appliquerOperation, creerDepuisScenario, genererLot, rebaser, reglesPro } from "./serviceModeB.mjs";

const TRAITEMENTS = {
  creer: creerDepuisScenario, generer: genererLot, apercu: apercuOperation, appliquer: appliquerOperation,
  apercu_rebasage: apercuRebasage, rebaser, regles_pro: reglesPro,
};

export function traiterMessage(data) {
  const { id, type, args } = data ?? {};
  const f = TRAITEMENTS[type];
  if (!f) return { id, ok: false, erreur: `Demande inconnue : ${type}` };
  try {
    return { id, ok: true, resultat: f(args) };
  } catch (e) {
    return { id, ok: false, erreur: String(e?.message ?? e) };
  }
}

if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  self.onmessage = (ev) => self.postMessage(traiterMessage(ev.data));
}
