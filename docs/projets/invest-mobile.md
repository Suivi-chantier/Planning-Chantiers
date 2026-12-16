# Projet : Profero Invest pensé pour le téléphone

Préparé par Claude le 16/12/2026 à la demande de Matthieu (« Peux-tu
travailler sur l'ergonomie de l'application Invest sur le téléphone portable.
Je veux que l'application soit intuitive et donne envie aux collaborateurs de
l'utiliser »). Sections ci-dessous rédigées par Claude d'après ses réponses du
16/12/2026, puis **validées par Matthieu le 16/12/2026** (« Oui je valide, tu
peux enchaîner ») : Claude ne les modifie plus.

---

<!-- Sections de Matthieu : Claude ne les modifie jamais une fois validées. -->

## Objectif métier

Les collaborateurs de Profero Invest (commerciaux, conseillers, direction)
doivent avoir envie d'ouvrir l'application sur leur téléphone : entre deux
rendez-vous, en visite dans un bien, en prospection. Aujourd'hui trois choses
les freinent : des écrans cassés (éléments coupés, boutons trop petits), trop
d'étapes pour une action simple, et trop de pages où l'on se perd.

But : sur téléphone, on sait tout de suite quoi faire, et les gestes de tous
les jours (appeler, noter un échange, relancer, enregistrer un bien, prendre
une photo) se font en quelques secondes, au pouce.

Pages repensées en priorité :

1. Prospection et CRM Clients ;
2. Sourcing, Biens, Opportunités ;
3. Visite sur place : État des lieux, photos de visite, Urbanisme.

Les autres pages (Tableau de bord, Simulateur, Finance, Suivi financier,
Actualités, Admin) sont rendues lisibles et utilisables, sans être repensées.

## Règles et invariants

- Aucun changement à l'affichage sur ordinateur, sauf correction d'un défaut
  évident (noté au journal).
- Aucun calcul, aucun chiffre, aucune donnée existante modifiés. Tout ce qui
  est possible sur ordinateur reste accessible sur téléphone.
- Aucune modification des droits d'accès : qui voit quelle page ne change pas.
- Ce qui existe déjà pour le téléphone (barre du bas, saisie de l'état des
  lieux avec photos) est conservé et sert de point de départ.
- Les raccourcis ajoutés (appel, saisie rapide, photo, dictée) enregistrent
  dans les mêmes fiches et les mêmes historiques que la saisie classique :
  pas de données en double.

## Hors périmètre

- Profero Rénovation (déjà traité en décembre 2026) et Profero Plan.
- Le portail client et les pages publiques d'opportunités.
- Toute nouvelle fonctionnalité autre que les raccourcis listés à l'étape 4.

## Description des étapes

1. **Relevé de départ** — chaque page Invest passée en revue au format
   téléphone : ce qui est cassé, le nombre d'étapes des gestes courants, les
   endroits où l'on se perd. Le relevé est présenté à Matthieu.
2. **Base commune** — plus rien de coupé, tout défile, boutons assez grands
   pour le doigt, fenêtres en plein écran, menu du bas clarifié.
3. **Accueil « ma journée »** — à l'ouverture sur téléphone : rendez-vous,
   relances et actions à faire aujourd'hui, avec accès direct à la fiche.
4. **Raccourcis du téléphone** :
   - appeler / SMS / e-mail en un geste depuis une fiche, puis noter le
     résultat aussitôt ;
   - bouton « + » toujours visible : nouveau prospect, compte rendu d'appel,
     relance, bien repéré, en quelques champs ;
   - photo et dictée vocale directement dans une fiche.
5. **Pages clés repensées, une par une** — Prospection, CRM Clients, Sourcing,
   Biens, Opportunités, État des lieux, Urbanisme : présentation en cartes,
   l'essentiel d'abord, le détail à la demande.
6. **Autres pages** — vérifiées lisibles et utilisables sur téléphone.

Chaque étape est mise en ligne séparément.

## Validation automatique

(vide : règle par défaut de `CLAUDE.md`)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.

Premier découpage, à affiner après le relevé (tâche 1).

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Relevé de départ : toutes les pages Invest en 390 × 844, défauts d'affichage + nombre d'étapes des gestes courants | en cours | présenté à Matthieu | Relevé écrit dans ce dossier, page par page | — |
| 2 | Base commune Invest (défilement, débordements, taille des boutons, fenêtres plein écran, menu du bas) | à faire | automatique | Contrôles verts ; plus aucun bloquant du relevé sur la base commune | |
| 3 | Accueil « ma journée » sur téléphone | à faire | automatique, sauf si une nouvelle page doit être déclarée dans les accès (arrêt obligatoire) | Contrôles verts ; rendez-vous, relances et actions du jour affichés depuis les données existantes | |
| 4 | Appeler / SMS / e-mail en un geste + note de résultat (Prospection, CRM) | à faire | automatique | Contrôles verts ; l'échange noté apparaît dans l'historique existant | |
| 5 | Bouton « + » de saisie rapide (prospect, compte rendu d'appel, relance, bien repéré) | à faire | automatique | Contrôles verts ; chaque saisie retrouvée dans la page classique | |
| 6 | Photo et dictée vocale dans une fiche | à faire | automatique ; migration seulement si un rangement de photos manque | Contrôles verts | |
| 7 | Prospection repensée | à faire | automatique | Défauts du relevé levés | |
| 8 | CRM Clients et fiche client repensés | à faire | automatique | Idem | |
| 9 | Sourcing, Biens, Opportunités repensés | à faire | automatique | Idem | |
| 10 | État des lieux et Urbanisme repensés | à faire | automatique | Idem | |
| 11 | Autres pages : Tableau de bord, Simulateur, Finance, Suivi financier, Actualités, Admin | à faire | automatique | Plus aucun bloquant au relevé | |
| 12 | Synthèse de fin de projet | à faire | — | Synthèse écrite ici et dans la conversation | — |

## Journal des décisions

- **16/12/2026** — Demande de Matthieu : ergonomie de Profero Invest sur
  téléphone, application intuitive qui donne envie. Demande trop grosse pour
  une session : transformée en fichier projet. Réponses de Matthieu aux
  questions de cadrage :
  - pages clés : Prospection et CRM Clients ; Sourcing, Biens, Opportunités ;
    visite sur place (État des lieux, photos, Urbanisme) ;
  - niveau de changement : repenser l'usage mobile (pas seulement adapter) ;
  - freins : affichage cassé, trop d'étapes, on s'y perd ;
  - raccourcis voulus : appel / SMS / e-mail en un geste, saisie rapide,
    photo et dictée.
- **16/12/2026** — Constat à la lecture du code : une barre du bas existe déjà
  sur téléphone (ordre de priorité propre au mobile), des liens d'appel
  existent dans Prospection, et l'État des lieux sait déjà prendre des photos.
  Le projet part de là, il ne repart pas de zéro.
- **16/12/2026** — Point d'attention : la session n'a pas d'identifiants pour
  ouvrir l'application connectée. Comme pour le projet mobile Rénovation, la
  vérification visuelle passe par la lecture du code et par des rendus avec
  données fictives, toujours présentés comme tels.
- **16/12/2026** — Point d'attention : l'accueil « ma journée » est prévu
  comme la vue téléphone du Tableau de bord existant, pour ne toucher à aucun
  droit d'accès. S'il fallait une page à part, c'est un arrêt obligatoire.
- **16/12/2026** — Plan et règles validés par Matthieu : « Oui je valide, tu
  peux enchaîner ». Les étapes 2 à 6 sont menées en autonomie une fois le
  relevé présenté ; les arrêts obligatoires de `CLAUDE.md` restent valables.
  Tâche 1 (relevé) lancée, livrable attendu : `invest-mobile-releve.md`.

## Comptes rendus

(aucun pour l'instant)
