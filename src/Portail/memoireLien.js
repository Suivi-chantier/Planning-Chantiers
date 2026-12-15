// src/Portail/memoireLien.js — LECTURE / ÉCRITURE, sur le téléphone du client, de ce qu'est devenu un lien
// d'invitation (lancement du portail, tâche 5b) : « ouvert » (vérifié) puis « cree » (mot de passe créé).
// Sert à dire « Ce lien a déjà servi » au client qui rappuie sur le bouton de l'e-mail, au lieu d'un
// message d'erreur générique. Partie chargement de l'espace client seulement.
//
// Seule une EMPREINTE du jeton sert de clé (cleMemoireLien, premiereConnexionVue.mjs) : le jeton lui-même
// n'est jamais mémorisé. Stockage local du navigateur uniquement : rien en base, aucun e-mail. Un stockage
// refusé n'est jamais une panne : la lecture répond { ok: false } et le parcours habituel s'applique.

/** { ok: true, valeur } (valeur null si rien d'écrit) ou { ok: false } (stockage indisponible, clé absente). */
export function lireMemoireLienBrute(cle) {
  if (!cle) return { ok: false };
  try { return { ok: true, valeur: window.localStorage.getItem(cle) }; } catch { return { ok: false }; }
}

/** Mémorise l'étape ; un échec est sans conséquence (le message générique s'appliquera). */
export function ecrireMemoireLien(cle, valeur) {
  if (!cle || typeof valeur !== "string") return;
  try { window.localStorage.setItem(cle, valeur); } catch { /* stockage indisponible : rien à faire */ }
}
