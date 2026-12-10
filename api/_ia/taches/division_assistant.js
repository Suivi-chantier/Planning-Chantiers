// api/_ia/taches/division_assistant.js — Assistant IA de l'espace « Profero Plan »
// (division de bâtiments, tâche 17), repris de l'assistant de Profero Plan.
//
// Une seule tâche pour toute la conversation : chaque appel reçoit l'historique
// déjà réduit par l'écran et renvoie UN tour du modèle, sous la forme
// { texte, appels: [{ outil, arguments }] }. Les outils sont exécutés par
// l'écran, avec les droits de l'utilisateur (lecture des tables division_*) :
//   - outils de LECTURE : résultats renvoyés au tour suivant ;
//   - outils de PROPOSITION : une action en attente, appliquée seulement après
//     la confirmation explicite de l'utilisateur, par les fonctions existantes
//     de l'application. Le modèle n'écrit jamais rien.
//
// Le texte de l'instruction système, le catalogue des outils et le contrôle de
// la forme des réponses viennent du module pur partagé
// src/Division/assistant/protocole.mjs (une seule source pour l'écran et le
// serveur) ; il est chargé une fois, au premier appel (import dynamique, comme
// les crons de api/_cron/).
//
// Plafonds : ceux de /api/ai (par utilisateur et global) + le plafond de coût
// par appel ci-dessous ; le plafond par étude et par jour est contrôlé par
// l'écran avant chaque appel, dans le journal division_assistant_appels.

let _protocole = null;
async function protocole() {
  if (!_protocole) _protocole = await import("../../../src/Division/assistant/protocole.mjs");
  return _protocole;
}

module.exports = {
  id: "division_assistant",
  libelle: "Assistant de l'espace Profero Plan (division de bâtiments)",
  // Assistant réservé aux administrateurs et aux conducteurs, même si l'espace
  // Profero Plan est ouvert à tout le bureau (ROLES_ASSISTANT de protocole.mjs :
  // l'écran affiche « réservé » aux autres rôles au lieu d'appeler le serveur).
  roles: ["admin", "conducteur"], // DÉCISION DE FRANÇOIS (09/12/2026) : accès admin + conducteurs conservé.
  // Même modèle que les Copilotes Invest et Rénovation. Valeurs reprises de
  // protocole.mjs (MODELE, MAX_JETONS_SORTIE, COUT_MAX_APPEL_EUR) : le script
  // de vérification contrôle qu'elles sont identiques.
  modele: "claude-sonnet-5-5",
  effort: "medium",
  max_tokens: 16000,
  cout_max_eur: 0.25,
  sensible: false,

  schema_entree(entree) {
    // Contrôle synchrone minimal ; le contrôle complet est refait dans
    // construire_prompt avec le module partagé.
    if (!entree || typeof entree !== "object") return "l'entrée doit être un objet";
    if (!Array.isArray(entree.messages) || !entree.messages.length) return "messages doit être une liste non vide";
    return true;
  },

  async construire_prompt(entree) {
    const P = await protocole();
    const v = P.validerEntree(entree);
    if (v !== true) throw new Error(`Entrée invalide : ${v.join(" ; ")}`);
    return {
      system: P.instructionSysteme(),
      messages: entree.messages.map((m) => ({ role: m.role, content: m.texte })),
    };
  },

  parser_sortie(texte) {
    // construire_prompt a toujours chargé le module avant cet appel.
    return _protocole ? _protocole.lireSortie(texte) : { texte: String(texte || ""), appels: null };
  },

  schema_sortie(resultat) {
    return _protocole ? _protocole.validerSortie(resultat) : ["module du protocole non chargé"];
  },
};
