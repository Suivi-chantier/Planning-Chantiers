exemple issu des tests, données fictives

# Aperçus — récapitulatif hebdomadaire par e-mail (portail client Invest, tâche 14)

Chaque fichier de ce dossier est produit par le vrai code de la tâche 14
(`supabase/functions/_partage/portailRecapHebdo.mjs`, modèle unique des e-mails
clients, et le vrai bloc de la fiche client `src/Invest/crm/RecapHebdoEcran.jsx`)
avec des **données inventées** : « Alice Exemple », conseillère « Camille
Exemple », 06 00 00 00 00, « Immeuble de rapport fictif » à « Villefictive ».
Aucun e-mail n'a été envoyé, aucune donnée d'un vrai client n'a été lue.
Date du calcul simulée : vendredi 18/12/2026 à 16 h 05 (heure de Paris).

| Fichiers | Cas |
|---|---|
| `1-semaine-chargee` | Semaine chargée : étape terminée, nouvelle étape, proposition à laquelle répondre avec l'échéance, messages du conseiller, documents partagés, pièces demandées, prochaine action — exemple issu des tests, données fictives |
| `2-semaine-legere` | Semaine légère : un document partagé, rien à faire pour le client — exemple issu des tests, données fictives |
| `3-sans-nouveaute-bureau` | Semaine sans nouveauté : **aucun e-mail** ; la fiche client du bureau l'indique (« rien de nouveau pour ce client, aucun e-mail envoyé »). À la suite, les autres états du même bloc : envoyé, prêt mais non envoyé (interrupteur coupé), erreur de lecture, envoi interrompu, journal illisible — exemple issu des tests, données fictives |

Pour les e-mails : `.html` (le message exact), `.txt` (version texte, avec
l'objet). Pour chacun : `-telephone.png` (390 px) et `-ordinateur.png`
(1280 px), pris avec Chromium le 11/12/2026, toute requête réseau bloquée.

Régénérer : `node scripts/apercu-portail-recap-hebdo.mjs` (après `npm ci`).
