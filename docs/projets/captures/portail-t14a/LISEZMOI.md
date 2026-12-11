exemple issu des tests, données fictives

# Aperçus — modèle unique des e-mails clients (portail client Invest, tâche 14a)

Chaque fichier de ce dossier est un e-mail produit par le nouveau modèle unique
(`supabase/functions/_partage/emailClientModele.mjs`), avec des **données
inventées** : « Alice Exemple », conseiller « Camille Exemple »,
06 00 00 00 00, liens « exemple-fictif ». Aucun e-mail n'a été envoyé, aucune
donnée d'un vrai client n'a été lue. Les e-mails réellement envoyés aujourd'hui
ne changent pas : ils passeront au modèle à la tâche 14b, avec démonstration.

Les textes sont une proposition (reformulation des e-mails actuels dans le
modèle), à confirmer en 14b.

| Fichiers | E-mail recensé à l'inventaire |
|---|---|
| `1-invitation` | Invitation à l'espace client — exemple issu des tests, données fictives |
| `2-nouvel-acces` | Invitation renvoyée (nouveau lien) — exemple issu des tests, données fictives |
| `3-pieces-a-transmettre` | Pièces à nous transmettre — exemple issu des tests, données fictives |
| `4-action-a-traiter` | « Action à traiter » d'une tâche « Client », version client (si 14b la couvre au lieu de l'interdire) — exemple issu des tests, données fictives |
| `5-rappel-echeance` | Relance d'une tâche échue « Client », version client (même remarque) — exemple issu des tests, données fictives |
| `6-confirmation-demande` | Confirmation « Je suis intéressé » à un prospect (ajoutée après l'inventaire, à trancher en 14b) — exemple issu des tests, données fictives |

Pour chacun : `.html` (le message exact), `.txt` (la version texte, avec
l'objet), `-telephone.png` (390 px de large) et `-ordinateur.png` (1280 px).
Captures prises avec Chromium le 11/12/2026, toute requête réseau bloquée :
c'est aussi le rendu quand la messagerie bloque les images (le modèle n'en
utilise aucune). Les polices des captures sont celles du poste ; une messagerie
sans la police Inter affiche Arial ou Helvetica.

Régénérer : `node scripts/apercu-emails-clients.mjs`.
