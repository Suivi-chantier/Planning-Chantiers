// supabase/functions/_partage/dureeLienPortail.mjs — durée de validité du lien personnel de l'espace client
// Profero Invest (lien d'invitation « Créer mon mot de passe » et nouveau lien « Choisir mon mot de passe »).
//
// SEUL endroit où cette durée s'écrit. Elle REFLÈTE un réglage fait dans Supabase, elle ne le fixe pas :
// réglage de Matthieu du 15/12/2026, Authentication → Email → « Email OTP Expiration » = 86 400 secondes
// (projet lancement-portail-client, journal du 15/12/2026). Si ce réglage change dans Supabase, changer les
// deux constantes ci-dessous ensemble (le contrôle scripts/verif-portail-premiere-connexion.mjs vérifie
// qu'elles disent la même chose).
//
// Lue par : l'e-mail d'invitation (fonction Edge portail-inviter-client, et son aperçu au bureau) et la page
// de première connexion (src/Portail/premiereConnexionVue.mjs). Module pur, partagé tel quel (Deno et Node).

/** Réglage Supabase « Email OTP Expiration », en secondes (15/12/2026). */
export const DUREE_LIEN_SECONDES = 86400;

/** La même durée, telle que le client la lit (« reste valable 24 heures »). */
export const DUREE_LIEN_INVITATION = "24 heures";
