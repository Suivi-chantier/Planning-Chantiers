# Projet : regroupement des vérifications automatiques

Préparé par Claude le 12/12/2026 à la demande de François (« prépare le projet
de regroupement »). Sections de François rédigées par Claude puis **validées
par François le 12/12/2026** : Claude ne les modifie plus.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Une correction ou une nouveauté doit être mise en ligne plus vite après avoir
été terminée. Aujourd'hui, chaque fonctionnalité ajoute sa propre série de
vérifications, lancée séparément : une correction en déclenche jusqu'à une
centaine, qui font la queue (20 à la fois au maximum). L'attente est passée
d'environ 1 min 40 fin novembre à environ 4 minutes aujourd'hui, et continue
de grandir à chaque nouvelle fonctionnalité.

But : ramener ces séries à une dizaine de lots, pour que l'attente redescende
autour d'une à deux minutes et cesse de grandir à chaque nouveauté, **sans
retirer une seule vérification**.

## Règles et invariants

- Aucune vérification perdue : tout script `verif-*` lancé aujourd'hui
  continue d'être lancé, avec la même commande. Un contrôle automatique le
  prouve à chaque modification.
- Aucune vérification affaiblie : on ne désactive, n'ignore ni n'assouplit
  aucun test pour gagner du temps. Un script en échec fait toujours échouer
  le contrôle.
- Quand un contrôle échoue, on doit toujours voir **quelle vérification** a
  échoué (son nom métier), pas seulement « le lot a échoué ».
- `main` continue de refuser une fusion tant que les vérifications ne sont
  pas vertes. À aucun moment du projet une fusion ne doit pouvoir passer
  sans vérification.
- Aucun changement dans l'application elle-même : ni écran, ni calcul, ni
  base de données.

## Hors périmètre

- Les tâches planifiées (`cron-*`) et les lancements à la main : on n'y touche
  pas.
- Les ~40 scripts `verif-*` qui existent mais ne sont lancés par aucun
  workflow aujourd'hui : on ne les branche pas dans ce projet (ils seront
  listés dans le compte rendu final, pour décision ultérieure).
- Les trois scripts qui échouent sous Windows (`verif-composants-internes`,
  `verif-progbat-yards-ecran`, `verif-urbanisme`) : ne pas les « réparer ».
- Le contenu des vérifications : on déplace, on ne réécrit pas.

## Description des étapes

1. **Inventaire et filet de sécurité** — la liste exacte de ce qui tourne
   aujourd'hui (quel script, quelle préparation : base embarquée,
   installation complète, construction de l'application), et un contrôle qui
   échoue si un script de cette liste n'est plus lancé nulle part.
2. **Premier lot : les vérifications rapides** (celles qui n'ont besoin
   d'aucune installation, la majorité) regroupées dans un seul lot ; les
   anciennes séries correspondantes retirées. On doit voir une correction
   passer avec moins de lots, et le même nombre de vérifications.
3. **Lot « base embarquée »** : les vérifications qui installent une base de
   données de test (une trentaine, ~17 s d'installation chacune) partagent
   une seule installation.
4. **Lot « construction de l'application »** : les vérifications qui
   construisent l'application (une vingtaine, ~40 s chacune) la construisent
   une seule fois.
5. **Le reste et la règle pour la suite** : les cas particuliers, puis la
   nouvelle règle écrite pour les prochaines fonctionnalités (« ajouter sa
   vérification au lot qui convient » au lieu de « créer une nouvelle
   série »), dans `CLAUDE.md`.

## Validation automatique

Règle par défaut de `CLAUDE.md`, plus :

- étape 5 : la modification de `CLAUDE.md` attend l'accord de François ;
- tout changement de la règle qui bloque la fusion sur `main` attend l'accord
  de François.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Validation des sections de François | en ligne | François | Réponse de François notée au journal (12/12/2026) | — |
| 1 | Inventaire (fichier généré : workflow → scripts → préparation) + script `verif-regroupement-verifications.mjs` qui échoue si un script inventorié n'est plus lancé | en cours | automatique | Contrôle vert ; l'inventaire compte 346 scripts lancés aujourd'hui | — |
| 2 | Vérifier comment `main` bloque la fusion (contrôles exigés nommément ou non) sur une demande de fusion d'essai | en cours | automatique, arrêt si la règle de blocage doit changer | Constat écrit au journal : un lot renommé reste-t-il bloquant ? | — |
| 3 | Lot « rapides » : un seul lot, chaque script = une étape nommée ; retrait des séries remplacées | à faire | automatique | Inventaire inchangé (filet vert), nombre de lots en baisse, durée avant / après relevée | — |
| 4 | Lot « base embarquée » (une installation PGlite partagée) | à faire | automatique | Idem, + durée du lot relevée | — |
| 5 | Lot « construction de l'application » (un seul `npm ci` + une seule construction) | à faire | automatique | Idem | — |
| 6 | Cas particuliers restants (copies des Edge Functions, factures v2…) | à faire | automatique | Plus aucune série isolée hors cas justifiés au journal | — |
| 7 | Nouvelle règle dans `CLAUDE.md` et `docs/projets/_modele.md` | à faire | François | Accord de François noté au journal | — |

Points d'attention relevés en préparant (12/12/2026) :

- Aujourd'hui une série ne se lance que si la correction touche les fichiers
  qu'elle surveille. Dans un lot, le plus simple et le plus sûr est de tout
  lancer à chaque fois (la plupart des scripts prennent 0 à 2 s). À mesurer à
  la tâche 3 : si le lot complet devient plus long que l'attente actuelle, on
  garde un découpage par domaine.
- La façon dont `main` bloque la fusion n'est pas lisible depuis cette
  session (accès refusé aux réglages). Si elle exige chaque série par son
  nom, renommer les séries peut soit bloquer toutes les fusions, soit en
  laisser passer sans vérification : c'est l'objet de la tâche 2, avant tout
  regroupement.

## Journal des décisions

- 12/12/2026 — Projet préparé à la demande de François. Mesures de départ
  (demandes de fusion réelles) : #300 du 28/11, 22 séries, ~1 min 40 ;
  #400 du 04/12, 44 séries, ~2 min 30 ; #500 du 09/12, 81 séries, ~3 min 15 ;
  #624 du 12/12, 100 séries, ~4 min. Dépôt : 177 séries `verify-*`,
  388 scripts `verif-*` dont 346 lancés par une série. Dans une série typique,
  la vérification elle-même dure 0 à 2 s ; le reste est de la préparation
  (machine, installation PGlite ~17 s dans 32 séries, construction de
  l'application ~40 s dans 19 séries) et de l'attente dans la file.

- 12/12/2026 — Réponse de François : « Oui, si des tâches peuvent être faites
  simultanément, fais le ». Sections validées. Conséquence sur le pilotage :
  les tâches indépendantes sont confiées à des sous-agents en parallèle
  (dérogation, voulue par François, à « une tâche à la fois »). Tâches 1 et 2
  lancées ensemble (aucun fichier commun). Les tâches 3, 4 et 5 touchent des
  séries différentes et pourront partir ensemble une fois 1 et 2 en ligne ;
  leurs fusions restent faites une par une, chacune sur un `main` à jour.
- 12/12/2026 — Constat préalable à la tâche 2 : la protection de `main` exige
  un contrôle nommé `verify` (nom du travail dans chaque série, pas nom de la
  série). Conséquence : chaque lot regroupé doit garder un travail nommé
  `verify`, sinon il ne serait plus bloquant. La tâche 2 vérifie en plus que
  TOUS les contrôles `verify` doivent être verts (et pas seulement un).

## Comptes rendus

(aucun pour l'instant)
