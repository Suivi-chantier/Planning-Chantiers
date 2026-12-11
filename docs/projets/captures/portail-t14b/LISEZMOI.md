exemple issu des tests, données fictives

# Avant / après — e-mails clients passés au modèle unique (portail client Invest, tâche 14b)

Chaque fichier de ce dossier est un e-mail fabriqué avec des **données
inventées** (« Alice Exemple », conseiller « Camille Exemple »,
06 00 00 00 00, jetons et liens « fictif »). Aucun e-mail n'a été envoyé,
aucune donnée d'un vrai client n'a été lue.

- `<id>-avant.*` : l'e-mail tel que l'envoie **le code en service aujourd'hui**
  (pour l'invitation : la version réellement déployée, gris / bleu nuit / or,
  pas celle du dépôt ; pour la relance quotidienne : le texte brut actuel,
  montré tel quel). Exemple issu des tests, données fictives.
- `<id>-apres.*` : l'e-mail produit par **le code migré** de cette tâche, en
  appelant les vraies fonctions de construction
  (`scripts/lib/emailsClientsReels.mjs`). Exemple issu des tests, données fictives.
- `<id>-avant-apres-telephone.png` : les deux côte à côte, sur téléphone.

| Fichiers | E-mail |
|---|---|
| `1-invitation-*` | Invitation à l'espace client — exemple issu des tests, données fictives |
| `2-nouvel-acces-*` | Invitation renvoyée (nouveau lien) — exemple issu des tests, données fictives |
| `3-pieces-a-transmettre-*` | Pièces à nous transmettre — exemple issu des tests, données fictives |
| `4-action-a-traiter-*` | Tâche dont le responsable est « Client » (bouton « Mail » ou tâche assignée au client) — exemple issu des tests, données fictives |
| `5-rappel-echeance-*` | Relance quotidienne d'une tâche « Client » échue — exemple issu des tests, données fictives |
| `6-confirmation-demande-*` | Confirmation « Je suis intéressé » au prospect — exemple issu des tests, données fictives |

Pour chacun : `.html` (le message exact), `.txt` (version texte, avec l'objet),
`-telephone.png` (390 px de large) et `-ordinateur.png` (1280 px). Captures
prises avec Chromium le 11/12/2026, toute requête réseau bloquée (rendu
« images bloquées » ; le modèle n'utilise aucune image). Les polices sont
celles du poste ; une messagerie sans la police Inter affiche Arial ou
Helvetica. Non vérifié : le rendu dans Gmail, Outlook et Apple Mail.

Régénérer les « après » : `node scripts/apercu-emails-clients.mjs 14b`
(captures si Playwright est disponible : variables `PLAYWRIGHT_MODULE` et
`CHROME_PATH`). Les « avant » ont été produits une fois, à partir de l'ancien
code, et ne se régénèrent pas.
