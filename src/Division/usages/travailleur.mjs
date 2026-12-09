// Point d'entrée Web Worker du générateur d'affectations d'usages : le calcul (énumération des programmes
// puis évaluation des règles PRO) tourne hors du fil de l'interface. Aucun accès au DOM.
//   w.postMessage({ id, args: [plan, niveau, statut, parametresGeneration, gamme, survey, depart, options] })
//   → { id, ok, resultat } ou { id, ok: false, erreur }
// L'environnement est reconstruit ici (construireEnvironnement) : seules des données JSON traversent.

import { construireEnvironnement } from "../redecoupage/contexte.mjs";
import { proposerAffectations } from "./propositions.mjs";

export function traiterMessage(data) {
  const { id, args } = data ?? {};
  try {
    const [plan, niveau, statut, parametres, gamme, survey, depart, options] = args;
    const env = construireEnvironnement(plan, niveau, statut, parametres, gamme, survey ?? {});
    return { id, ok: true, resultat: proposerAffectations(depart, { ...options, env }) };
  } catch (e) {
    return { id, ok: false, erreur: e?.messages ? e.messages.join(" ; ") : String(e?.message ?? e) };
  }
}

if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  self.onmessage = (ev) => self.postMessage(traiterMessage(ev.data));
}
