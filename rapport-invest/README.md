# Revue de la partie Invest — rapport pour Matthieu

Travail de revue page par page (avis et conseils), demandé par Matthieu.
Les captures et maquettes de ce dossier sont des **exemples issus des tests,
données fictives** : l'écran vient du vrai code de l'application, mais les
clients, biens et chiffres affichés sont inventés.

## Suivi

| Page | État | Captures |
|---|---|---|
| 01 Tableau de bord | 2 maquettes faites, les deux retenues | `01-tableau-de-bord/` |
| 02 Prospection | 2 maquettes faites | `02-prospection/` |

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

François retient les 10 remarques (voir le chapitre 02 du PDF) et demande deux
propositions : `maquette1-*` (Invest épuré) et `maquette2-*` (style Rénovation).
Question ouverte pour Matthieu : où un prospect doit-il être saisi (Prospection
seulement, ou aussi CRM Clients) ?

Prochaine page : 03 CRM Clients.
