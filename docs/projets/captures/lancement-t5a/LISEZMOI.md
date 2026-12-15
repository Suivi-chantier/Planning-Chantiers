# Tâche 5a — e-mail d'invitation à l'espace client (avant / après)

Rendus produits par le vrai module (`supabase/functions/portail-inviter-client/invitation.mjs`,
modèle unique `_partage/emailClientModele.mjs`), le 15/12/2026.

- **Conseiller : vraies coordonnées** de Matthieu Fumoleau (nom, téléphone pro, WhatsApp, page de
  réservation), lues en base (lecture seule) sur sa carte « conseiller ».
- **Client : fictif** — « FRANÇOIS TEST » (client de test de la base, aucun vrai client).
- **Bouton : lien sans jeton** (`https://planning-chantiers.vercel.app/espace-client`) ; le vrai
  e-mail contient un lien personnel créé au moment de l'envoi.
- « avant » = e-mail actuellement envoyé (version en ligne de la fonction) ; « après » = nouvel e-mail.
- Téléphone : 390 px de large ; ordinateur : 1 280 px.
