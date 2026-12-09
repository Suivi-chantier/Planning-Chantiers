// Point d'entrée Web Worker du générateur 3A : le calcul tourne hors du fil de l'interface (pas de page
// figée). Aucun accès au DOM. Utilisation (écran, tâche 13) :
//   const w = new Worker(new URL("./travailleur.mjs", import.meta.url), { type: "module" });
//   w.postMessage({ id: 1, type: "generer", args: [plan, niveau, statut, parametres, gamme, poids] });
//   w.onmessage = ({ data }) => data.ok ? data.resultat : data.erreur;
// type « preparation » : rapport de préparation seul (args : plan, niveau, statut, parametres, gamme).

import { generer, rapportPreparation } from "./generateur.mjs";

export function traiterMessage(data) {
  const { id, type, args } = data ?? {};
  try {
    if (type === "preparation") return { id, ok: true, resultat: rapportPreparation(...args) };
    if (type === "generer") return { id, ok: true, resultat: generer(...args) };
    return { id, ok: false, erreur: `Demande inconnue : ${type}` };
  } catch (e) {
    return { id, ok: false, erreur: e?.messages ? e.messages.join(" ; ") : String(e?.message ?? e) };
  }
}

if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  self.onmessage = (ev) => self.postMessage(traiterMessage(ev.data));
}
