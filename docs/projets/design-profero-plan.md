# Projet : Design et interface de Profero Plan

Demande de François (16/12/2026) : « Revois pour commencer le design et
l'interface » de Profero Plan, l'outil de plan et découpe utilisé par les
équipes Invest (avant achat, sur un bien) et Réno (sur une opération).
Point de départ : l'audit `docs/project/AUDIT-DESIGN-PROFERO-PLAN.md`.

---

<!-- Sections de François : Claude ne les modifie jamais. -->
<!-- Rédigées par Claude le 16/12/2026 à partir de l'audit et des réponses de
     François (« Oui, comme la réno, en onglets, lance les correctifs »). -->

## Objectif métier

Un conseiller Invest ou un conducteur Réno ouvre une étude de découpe et
sait, sans formation : où il en est, quelle est l'étape suivante et quoi
cliquer. L'écran parle son langage (pas de codes techniques ni d'anglais),
ressemble au reste de l'application Rénovation (style dense, outil de
bureau) et une étude se lit en onglets, un sujet à la fois.

## Règles et invariants

- Les calculs ne changent pas : mêmes surfaces, mêmes statuts, mêmes
  réserves, mêmes scénarios que les réponses de référence de Profero Plan
  (`tests/division/`). Le projet ne touche que l'affichage et les réglages
  proposés par défaut.
- Une impossibilité reste visible : un vide, un inconnu ou un calcul qui
  n'aboutit pas ne s'affiche jamais comme un plein, un « conforme » ou un
  « fait ».
- Style : celui de Rénovation (dense, police étroite), couleur d'accent
  grise de Profero Plan ; les boutons principaux restent clairement visibles
  (pas d'aspect « désactivé »).
- Une étude = des onglets en haut de page.
- Captures de compte rendu : « exemple issu des tests, données fictives »
  tant qu'aucune vraie étude n'existe.

## Hors périmètre

- Le moteur de calcul (générateur, règles, géométrie).
- La structure de la base et les droits d'accès.
- La visite terrain côté Invest (onglet du bien).
- Les nouvelles fonctionnalités (exports PDF/DXF, 3D…).

## Description des étapes

1. Correctifs immédiats relevés par l'audit.
2. Boutons et couleurs cohérents.
3. Une étude en onglets.
4. Avancement de l'étude et « Étape suivante ».
5. Niveaux utilisables (y compris sur téléphone).
6. Vocabulaire métier partout.
7. Découpe plus simple à lancer.
8. Plan allégé.
9. Lisibilité alignée sur Rénovation.
10. Téléphone pour les conseillers (périmètre à confirmer par François).

## Validation automatique

Règle par défaut de `CLAUDE.md` (aucune migration ni chiffre financier
attendus), avec : une différence avec les réponses de référence de Profero
Plan est un contrôle rouge.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.
Repères C1, B3, A6… : constats de l'audit.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Correctifs immédiats : barres de complétude pleines à 0 % (C1), texte « Renseigner :e » (B3), bouton « Confirmer les 0 usage(s) » masqué et copies de travail distinguées (A6), « inconnu » en double dans les fiches A–F, sélecteur de fichier en français (B7) | en ligne | défaut | vérification : barre à 0 % = largeur nulle, libellés corrects ; réponses de référence inchangées | #781 |
| 2 | Boutons et couleurs : style « principal plein » / « secondaire », onglet actif marqué, bleu vif et couleurs codées en dur remplacés, couleurs d'état centralisées et lisibles en sombre (D1–D3) | en ligne | défaut | vérification : plus de couleur codée en dur dans `src/Division/ecrans` ; contraste ≥ 4,5:1 sur les pastilles | #784 |
| 3 | Une étude en onglets en haut de page (Niveaux, Plan, Relevé technique, Découpe, Usages, Export), assistant en panneau latéral (A3) | à faire | défaut + captures dans le compte rendu | hauteur de page d'une étude divisée par ~3 ; chaque onglet en 1 geste | — |
| 4 | Avancement de l'étude et bouton « Étape suivante », message d'accueil sur étude vide (A1) | à faire | défaut | parcours de test : étude vide → « Importer le plan » ; une étape bloquée s'affiche « bloqué : raison », jamais « fait » | — |
| 5 | Niveaux en cartes avec gros bouton « Importer le relevé / Ouvrir le plan » (A2, F2) | à faire | défaut | capture 390 px : toutes les actions visibles sans défilement horizontal | — |
| 6 | Vocabulaire : codes 3A/3B/PRO/BEDROOM/UNKNOWN remplacés ou repliés dans « Détails techniques », une seule commande par question dans les fiches A–F (B1–B6) | à faire | défaut + liste avant / après dans le compte rendu | vérification : codes listés absents hors « Détails techniques » | — |
| 7 | Découpe : « Exploration » par défaut, « Relancer en exploration » en cas d'échec, un bouton principal par scénario (A4, A5) | à faire | défaut | sur le plan de test, la 1re recherche donne au moins un scénario ; scénarios identiques aux références | — |
| 8 | Plan allégé : bouton « Calques », légende courte, « Que voulez-vous placer ? », fond sombre du plan (E2–E4, D4) | à faire | défaut | saisie d'une chute EU/EV en 2 clics au lieu de 3 | — |
| 9 | Lisibilité alignée sur Rénovation (D5, D6) | à faire | défaut | texte courant ≥ 13 px, au plus 2 niveaux d'encadrés | — |
| 10 | Téléphone pour les conseillers (F3, F4) | en attente de François | question : consulter et remplir le relevé seulement, ou aussi dessiner les contraintes ? | parcours complet sur 390 px capturé | — |

## Journal des décisions

- 16/12/2026 — Audit de l'interface sur un banc local (exemple issu des
  tests, données fictives) : `docs/project/AUDIT-DESIGN-PROFERO-PLAN.md`.
- 16/12/2026 — Réponses de François : style « comme la Réno » (dense) ;
  étude « en onglets » ; « lance les correctifs ». Ordre revu par rapport à
  l'audit : les onglets (3) passent avant l'avancement (4) et les niveaux en
  cartes (5), qui s'y logent. Maquettes préalables non retenues : François
  a tranché la forme (onglets) ; les captures dans chaque compte rendu
  servent de contrôle.
- 16/12/2026 — Question encore ouverte (tâche 10) : sur téléphone, les
  conseillers doivent-ils seulement consulter et remplir le relevé, ou aussi
  dessiner les contraintes sur le plan ?
- 16/12/2026 — Tâche 1 : « Renseigner :e chute EU/EV confirmée » figure tel
  quel dans les réponses de référence de Profero Plan
  (`tests/division/releve/cas-releve.json`). Le bilan (`bilan.mjs`) n'est donc
  pas modifié ; le texte est corrigé à l'affichage (`libelleSuggestion`).
  Conséquence acceptée : « Renseigner : chute EU/EV confirmée » et
  « Renseigner : Chute EU/EV confirmée » peuvent apparaître tous deux (deux
  compléments distincts pour le bilan) ; le regroupement relèvera de la
  tâche 6 (vocabulaire).
- 16/12/2026 — Tâche 2 : en thème sombre, le bouton principal est gris clair
  #C4C9D0 avec texte foncé (le gris #5F6670 se confondait avec le fond
  sombre) ; en clair, gris foncé #4B5563 et texte blanc. Les couleurs vivent
  dans `src/Division/ecrans/couleursPlan.mjs` ; les petits éléments sans
  thème (pastilles, alertes, liens) les lisent par variables CSS posées sur la
  page. Les couleurs de dessin du plan (lots, types d'éléments, sélection,
  usages, cloisons) gardent leurs valeurs et sont regroupées dans ce même
  module (`DESSIN`), y compris celles des modules de calcul d'affichage
  (affichagePlan, decoupes, modeB, usagesEcran). « Réimporter un relevé »
  reste secondaire quand un plan existe ; « Retenir pour édition » devient
  le bouton principal d'une carte de scénario (la tâche 7 reverra la carte).

## Comptes rendus

### Tâche 1 — Correctifs immédiats (demande de fusion #781)

Ce qui change à l'écran (Profero Plan) :
- bilan du relevé : la barre d'une rubrique à 0 % est vide (elle était
  pleine) et suit le pourcentage ;
- « Renseigner : chute EU/EV confirmée » et « Renseigner : fenêtre
  confirmée » au lieu de « Renseigner :e … » ;
- Usages : « Confirmer les 0 usage(s) proposé(s) » n'apparaît plus quand il
  n'y a rien à confirmer ; deux copies de travail au même nom portent un
  numéro et leur date et heure de création dans la liste « Découpe » ;
- fiches A–F : « — choisir — » à côté de l'état « Inconnu » (au lieu de
  « inconnu » deux fois) ; si l'état dit autre chose alors que la réponse
  est vide, la réponse reste « inconnu » ;
- comparaison aux métrés : bouton « Choisir les métrés (PDF ou JSON) » en
  français et « Aucun fichier choisi », au lieu du sélecteur anglais.

Aucune migration, aucun droit d'accès, aucun chiffre financier. Réponses de
référence de Profero Plan inchangées (bilan non modifié). Vérification
`scripts/verif-plan-design-correctifs.mjs` (lot rapides-2). Entrée au
journal des mises à jour. Captures avant / après (exemple issu des tests,
données fictives) : `/tmp/claude-0/s/035559896740/scratchpad/design-t1/`.

### Tâche 2 — Boutons et couleurs (demande de fusion #784)

Ce qui change à l'écran (Profero Plan) :
- l'action attendue de chaque zone est un bouton plein : gris foncé et texte
  blanc en clair, gris clair et texte foncé en sombre (Nouvelle étude, Créer
  l'étude, Ajouter un bâtiment, Importer le relevé, Lancer l'import, Valider
  la géométrie, Lancer la recherche / le redécoupage, Retenir pour édition,
  Enregistrer…) ; les autres boutons sont entourés, texte normal ; un bouton
  indisponible a un contour en pointillés et un texte grisé ;
- onglets (Plan et import… Exports ; Fiches / Équipements / Métrés ;
  Paramètres / Résultats) : l'onglet ouvert est souligné et surligné ;
  outils et bascules (Sélection, Mesure, Afficher sur le plan / Masquer,
  modes de la variante) : l'option retenue est surlignée en gris ;
- plus de bleu vif : « Masquer », liens « Localiser », barres de complétude,
  bandeaux et bulles de l'assistant passent au gris de Profero Plan ;
- couleurs d'état (vert / ambre / rouge / gris) centralisées, avec une
  variante sombre : l'ambre « Conditionnel » est lisible en sombre ;
- le plan lui-même (lots, murs, portes, fenêtres, sélection) ne change pas.

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié. Vérification `scripts/verif-plan-design-couleurs.mjs` (lot
rapides-2) : aucune couleur codée en dur dans `src/Division/ecrans` hors
`couleursPlan.mjs` ; contraste mesuré en clair et en sombre — pastilles
d'état ≥ 5,3:1 (clair) et ≥ 6,5:1 (sombre), bouton principal 7,6:1 (clair) et
9,9:1 (sombre). Entrée au journal des mises à jour. Captures avant / après
(exemple issu des tests, données fictives), clair et sombre, 1440 px :
`/tmp/claude-0/s/035559896740/scratchpad/design-t2/` (liste des études,
étude avec niveaux, plan et import, bilan du relevé, onglets du relevé,
découpes paramètres et résultats, usages).
