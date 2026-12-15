// src/Portail/memoireVisite.js — LECTURE / ÉCRITURE de la « dernière visite » sur le téléphone du client
// (lancement du portail, tâche 4h : pastille « Nouveau »). Partie chargement de l'espace client seulement :
// jamais importé par l'affichage ni par l'aperçu « Voir comme le client ».
//
// Stockage local du navigateur uniquement : rien en base, aucun e-mail. Un stockage refusé (navigation privée
// stricte, réglage du téléphone) n'est jamais une panne : la lecture répond { ok: false } et l'écran n'affiche
// alors aucune pastille (règles dans nouveautesVue.mjs).

/** { ok: true, valeur } (valeur null si rien d'écrit) ou { ok: false } (stockage indisponible, clé absente). */
export function lireMemoireVisite(cle) {
  if (!cle) return { ok: false };
  try { return { ok: true, valeur: window.localStorage.getItem(cle) }; } catch { return { ok: false }; }
}

/** Mémorise la visite ; un échec est sans conséquence (prochaine visite traitée comme une première). */
export function ecrireMemoireVisite(cle, valeur) {
  if (!cle || typeof valeur !== "string") return;
  try { window.localStorage.setItem(cle, valeur); } catch { /* stockage indisponible : rien à faire */ }
}
