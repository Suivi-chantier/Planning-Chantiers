# Phasage sur téléphone (v2) — tâche 1 : un ouvrage dense (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement, code de la branche pour « après », code de
`main` avant la tâche pour « avant ») avec une base Supabase **simulée** (recette : annexe A
de `docs/projets/appli-mobile-bureau-releve.md`, comme les tâches du projet précédent).
Chantier « FICTIF Chantier 1 », ouvrage inventé « FICTIF Salle de bain complète — logement 2 »
de 40 tâches inventées : 4 non finies (60 %, 40 %, 20 %, 0 %) et 36 finies, dont 5 avec plus
d'heures faites que prévues ; ouvriers et pièces inventés (« Véronique FICTIF »,
« FICTIF Salle de bain »…). Aucune requête vers la vraie base. La pastille « Erreur » de
sauvegarde vient de la base simulée (aucune écriture possible), pas de la tâche.

Téléphone : 390 × 844 px, facteur 1, barre du bas de l'application visible ;
ordinateur : 1 280 × 800 px.

- **01** : téléphone avant — cartes d'environ 140 px : **2 tâches** entièrement visibles
  (2 au mieux en faisant défiler la liste).
- **02** : téléphone après, à l'ouverture de l'ouvrage — **8 tâches** entièrement visibles
  (les 4 à faire, le repli « Finies · 36 — masquer », 4 finies).
- **03** : téléphone après, en faisant défiler : l'en-tête du Phasage et le bandeau
  d'avancement s'effacent, le chemin et les pastilles restent collés en haut —
  **12 tâches** entièrement visibles (4 à faire + repli + 8 finies).
- **04** : pastille « Dépassées · 5 » touchée : les 5 tâches dont les heures faites dépassent
  les prévues, en rouge (même règle qu'avant). Un second appui revient à la vue complète.
- **05** : « Finies · 36 — afficher » : finies repliées ; ce choix est gardé par le téléphone
  (vérifié en rouvrant la page).
- **06** : ligne « FICTIF Pose receveur extra-plat » touchée : la feuille « mise à jour rapide »
  existante s'ouvre (avancement, heures, ouvriers ; comptes rendus et « Modifier tout » quand
  ils existent).
- **07** : ordinateur avant / après — images identiques pixel pour pixel, à l'exception de
  l'indicateur « En ligne » en bas du menu (point vert animé, 8 × 8 px).
- **08** : « Choisir plusieurs » (dans « Pièces ») : une case à cocher sur chaque ligne,
  toucher une ligne la coche (2 tâches choisies) ; la barre « Rattacher à une pièce » est
  celle d'avant.
- **09** : « Grouper » coché : mêmes groupes par pièce qu'à l'ordinateur.

## Mesures (390 × 844 px, Playwright, facteur 1)

Une tâche compte comme visible si elle est entière, au-dessus de la barre du bas, et non
cachée par un élément collé.

| Mesure | Avant | Après |
|---|---|---|
| Tâches visibles à l'ouverture de l'ouvrage | 2 | 8 |
| Tâches visibles en faisant défiler (meilleur cas) | 2 | 12 |
| Hauteur d'une tâche | 142 px | 50 px (à faire), 44 px (finie) |
| Débordement horizontal | aucun | aucun |
| Compteurs affichés | — | À faire · 4, Dépassées · 5, Finies · 36 |
