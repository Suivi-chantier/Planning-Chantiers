# Revue de la partie Invest — rapport pour Matthieu

Travail de revue page par page (avis et conseils), demandé par Matthieu.
Les captures et maquettes de ce dossier sont des **exemples issus des tests,
données fictives** : l'écran vient du vrai code de l'application, mais les
clients, biens et chiffres affichés sont inventés.

## Suivi

| Page | État | Captures |
|---|---|---|
| 01 Tableau de bord | 2 maquettes faites, les deux retenues | `01-tableau-de-bord/` |
| 02 Prospection | 2 maquettes faites, préférence pour la 1 | `02-prospection/` |
| 03 CRM Clients | 2 maquettes + cloche de notifications | `03-crm-clients/` |
| 04 Sourcing | 2 maquettes faites | `04-sourcing/` |
| 05 Biens | 2 maquettes + fiche d'un bien | `05-biens/` |
| 06 Opportunités | Page jugée réussie, aucune proposition | `06-opportunites/` |

## 01 — Tableau de bord

**Remarques retenues par François (1 à 7) :**
1. Le même client apparaît deux fois (liste centrale et panneau « Dossiers Invest »).
2. Tous les biens ont la même action générique « Prévoir l'action suivante sur le bien ».
3. Trop de rouge : quand tout est urgent, rien ne ressort.
4. Valider une décision demande 5 champs obligatoires, dont un commentaire, même pour une décision simple.
5. Sur téléphone, 8 boutons avant le premier dossier.
6. Textes coupés (ex. « balle Pr… »), justement sur l'information utile.
7. Police « machine à écrire » dans les champs, différente du reste.

**Ajout de François :** interface trop chargée, peu intuitive, peu de contraste entre les lignes.

**Fichiers :**
- `actuel-*.png` : l'écran tel qu'il est aujourd'hui.
- `maquette1-*.png` : proposition 1, « Invest épuré » (même style, corrigé).
- `maquette2-*.png` : proposition 2, inspirée du tableau de bord Rénovation.
- `source/` : code des maquettes (pour la future réalisation).

## Rapport final (PDF)

Décision de François (02/12/2026) : à la fin de la revue, un PDF à la charte
Profero reprend toutes les pages, avec les visuels et les explications.

- `Revue_partie_Invest.pdf` : version en cours (couverture + page 01).
- `generer_rapport.py` : le script qui le produit. Ajouter un chapitre par page revue,
  puis relancer `python3 rapport-invest/generer_rapport.py`.

## 02 — Prospection

François retient 9 remarques (la remarque sur les noms de conseillers incohérents
est retirée à sa demande). Il préfère la proposition 1 et garde le score sur 100.
La proposition 2 a été refaite : même contenu que la page actuelle, seulement
habillée au style Rénovation (la première version transformait la page en
second tableau de bord et perdait des informations).
Question ouverte pour Matthieu : où un prospect doit-il être saisi (Prospection
seulement, ou aussi CRM Clients) ?



## 03 — CRM Clients

François retient les 11 remarques, dont ses trois propres : Avancement en premier,
notifications sur le modèle de la Rénovation, contraste entre les lignes.
Vérifié dans le code : le budget de la liste vient de la fiche client, celui de
la mission du questionnaire du dossier ; la « Capacité bancaire » de la mission
est vide en permanence (valeur écrite en dur). Notifications : en Invest, les
retards ne partent que par e-mail ; la cloche ne reçoit que les tâches confiées.



## 04 — Sourcing

François retient les 10 remarques. Vérifié dans le code : « Collecter » ne fait
que générer des liens de recherche ; aucune collecte automatique côté serveur.
Question pour Matthieu : collecte automatique voulue ou non ?



## 05 — Biens

François retient les 12 remarques, dont les siennes : contraste des lignes,
carte trop grande dans la fiche, actions rapides à remonter en haut.
Les vues téléphone de toutes les maquettes ont été vérifiées et corrigées.



## 06 — Opportunités

François trouve la page réussie et ne retient aucune remarque : pas de maquette.
Le chapitre du PDF montre les captures et le dit simplement.



## Fin de la revue (02/12/2026)

François n'a pas de remarque sur les pages 07 à 12 : la revue s'arrête là.
Le PDF se termine par une synthèse (constats communs, changements de
fonctionnement, questions pour Matthieu). Rapport final : `Revue_partie_Invest.pdf`.

Rapport limité aux 5 pages avec propositions (décision de François) : sommaire, couverture et synthèse ne mentionnent plus les autres pages ; le chapitre Opportunités est retiré (captures conservées dans `06-opportunites/`).
