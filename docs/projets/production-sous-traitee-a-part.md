# Projet : l'argent généré par les sous-traitants, à part

Projet proposé par Claude le 17/12/2026 à partir de la demande de François :
« Il faudrait dans la page validation fin de journée que l'argent généré par
un sous-traitant soit mis à part du reste. Dans le Bilan pareil, et ailleurs
également si besoin. » Sections de François rédigées par Claude d'après cette phrase et validées
par François le 17/12/2026 (« Oui, lance le projet »).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Quand un chantier est sous-traité, l'argent qu'il produit (son avancement en
euros) ne vient pas du travail de nos équipes. Il doit apparaître à part,
partout où l'application montre l'argent généré : page de validation de fin
de journée, Bilan, et les autres écrans qui affichent de la production.
Ainsi, les chiffres de nos équipes (argent généré, € par heure, objectifs)
ne sont pas gonflés par le travail des sous-traitants.

## Règles et invariants

- Le total général ne change pas : production des équipes + production
  sous-traitée = total d'aujourd'hui, au centime près.
- Les chantiers faits par nos équipes ne changent pas, au centime près.
- Les ratios propres à nos équipes (€ par heure, objectifs, primes s'il y en
  a) se calculent sur la production de nos équipes seulement.
- Même chiffre = même service + même explication : la part sous-traitée vient
  d'un seul module de calcul, partout la même, avec la même explication.
- Une journée sans production sous-traitée affiche 0 € pour la sous-traitance
  seulement si c'est vrai ; une production inconnue reste affichée comme
  inconnue.

## Hors périmètre

- Les marges des chantiers sous-traités (déjà en ligne).
- La facturation client et les situations.
- L'espace du sous-traitant.

## Description des étapes

1. Un seul module de calcul qui sépare, pour une journée ou une période, la
   production de nos équipes et celle des sous-traitants (par chantier et en
   total).
2. Validation de fin de journée : argent généré par nos équipes, et à part une
   ligne « Sous-traitance » avec les chantiers concernés.
3. Bilan (semaine et période) : même séparation, € par heure calculé sur nos
   équipes seulement.
4. Autres écrans qui affichent de l'argent généré (planning semaine, accueil,
   relevés…) : même séparation là où c'est pertinent.

## Validation automatique

(vide : règle par défaut de CLAUDE.md ; tableau avant / après sur les vrais
chantiers pour chaque tâche qui touche un chiffre.)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Inventaire : tous les écrans et modules qui affichent ou calculent de l'argent généré / de la production, et ce que chacun doit montrer | à faire | Auto (aucun code) | Liste complète écrite dans ce fichier | — |
| 1 | Module pur de séparation équipes / sous-traitance (jour et période), avec ses vérifications | à faire | Auto | Total équipes + sous-traitance = total actuel sur les vrais chantiers, écart 0 € | — |
| 2 | Validation de fin de journée : production des équipes + ligne « Sous-traitance » | à faire | Auto | Tableau avant / après sur de vraies journées (dont celles de PROD'HOMME) | — |
| 3 | Bilan semaine et période : séparation, € par heure sur nos équipes | à faire | Auto | Tableau avant / après sur les vraies semaines | — |
| 4 | Autres écrans retenus à l'inventaire (une tâche par écran si besoin) | à faire | Auto | Selon l'écran | — |

## Journal des décisions

- 17/12/2026 — Projet proposé par Claude à partir de la demande de François ;
  sections de François rédigées en brouillon, en attente de sa validation.
- 17/12/2026 — Réponses de François : (1) affichage « Total + détail » : le
  chiffre principal reste le total ; en dessous « dont nos équipes X € / dont
  sous-traitance Y € » ; le € par heure (et tout ratio propre aux équipes) ne
  compte que nos équipes ; (2) « Oui, lance le projet » : sections et
  découpage validés, mode projet.

## Comptes rendus
