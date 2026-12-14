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
| 1 | Inventaire (fichier généré : workflow → scripts → préparation) + script `verif-regroupement-verifications.mjs` qui échoue si un script inventorié n'est plus lancé | en ligne | automatique | Contrôle vert ; 346 scripts `verif-*` inventoriés | #626 |
| 2 | Vérifier comment `main` bloque la fusion (contrôles exigés nommément ou non) | en ligne | automatique, arrêt si la règle de blocage doit changer | Constat au journal (12/12/2026) : aucun changement de réglage nécessaire | — (enquête) |
| 3 | Série unique « Vérifications » : travaux `rapides-1/2/3` (une étape nommée par script) + travail final `verify` qui échoue si un travail a échoué ou a été ignoré ; essai d'un lot volontairement rouge ; filet adapté ; retrait des séries « sans préparation » remplacées | en ligne | automatique | Filet vert ; essai rouge = fusion bloquée ; 115 séries retirées | #634 |
| 4 | Travail `base-embarquee` (une installation PGlite partagée) dans la série unique ; retrait des séries remplacées | en ligne | automatique | Idem | #640 |
| 5 | Travail `construction` (un seul `npm ci` + une seule construction, + scripts qui ont besoin de `npm ci`) ; retrait des séries remplacées | en ligne | automatique | Idem | #641 |
| 6 | Cas particuliers restants (factures v2, copies des Edge Functions, `git fetch`…) et code mort (étape passerelles lot 4 liée à une ancienne branche) ; regroupement des séries arrivées pendant le projet (9 `verify-mobile-*`…) et ajout de leurs commandes à l'inventaire | en ligne | automatique | Plus aucune série isolée hors cas justifiés au journal | #644 |
| 7 | Nouvelle règle dans `CLAUDE.md` et `docs/projets/_modele.md` | en ligne | François | Accord de François noté au journal | #647 |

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

- 12/12/2026 — Tâche 2 (enquête) : `main` exige un seul contrôle, nommé
  exactement `verify` ; rien d'autre (pas de relecture, pas de ruleset). Une
  demande sans aucun `verify` est bloquée (#356, #358). Aucune demande des
  300 dernières n'a été fusionnée avec un `verify` rouge, mais rien ne prouve
  que GitHub exige TOUS les contrôles `verify` quand plusieurs portent ce nom.
  Décision : au lieu de plusieurs séries nommées `verify`, une **série
  unique** dont les travaux (rapides, base embarquée, construction) tournent
  en parallèle, suivie d'un travail final `verify` qui n'est vert que si tous
  les autres ont réussi. À terme il n'y aura plus qu'un seul contrôle
  `verify` : plus d'ambiguïté. La série unique se lance sur toutes les
  demandes de fusion, sans filtre de chemins. Aucun réglage de `main` à
  changer : pas d'arrêt. Le filet de la tâche 1 sera adapté (il exige
  aujourd'hui que tout travail s'appelle `verify`).
- 12/12/2026 — Ordre revu : la tâche 3 crée la série unique et doit être en
  ligne avant 4 et 5 (même fichier). 4 et 5 partent ensuite en parallèle,
  fusionnées l'une après l'autre. Les 6 séries sans filtre de chemins ne sont
  retirées qu'une fois la série unique en place.

- 12/12/2026 — Tâche 3 : chaque étape d'un lot porte `if: !cancelled()`
  (toutes les vérifications tournent même après un échec, pour voir d'un coup
  toutes celles qui échouent ; le lot reste rouge). Accepté. 28 scripts
  `verif-*` qui vérifiaient eux-mêmes leur branchement en lisant leur ancienne
  série lisent désormais `verifications.yml` (seul changement).
- 12/12/2026 — Pendant le projet, d'autres demandes de fusion continuent de
  créer des séries isolées (9 `verify-mobile-*`, #628 et #638). Elles sont
  ajoutées au périmètre de la tâche 6. La tâche 7 (nouvelle règle dans
  `CLAUDE.md`) devient d'autant plus utile : sans elle, le nombre de séries
  remonte.
- 12/12/2026 — Tâches 4 et 5 lancées en parallèle, chacune dans une copie
  séparée du dépôt (elles modifient toutes deux `verifications.yml`).

- 12/12/2026 — Tâches 4 et 5 : une commande lancée par plusieurs séries
  n'est plus lancée qu'une fois (23 doublons). Quelques commandes qui
  tournaient avant l'installation de leur série tournent maintenant après :
  sans effet sur ce qu'elles vérifient.
- 12/12/2026 — Mesure sur `main` après la tâche 5 : la série unique prend
  3 min 17, sans attente dans la file. Le plus long lot (187 s) fixe la durée
  totale. Ajout à la tâche 6 : couper les lots de plus de ~110 s pour viser
  ~2 min, en restant sous 20 travaux (la limite de GitHub en parallèle).

- 12/12/2026 — Tâche 6 : `verif-invest-dossiers-t1` est une seule
  vérification de 84 à 111 s : le lot qui la contient ne peut pas descendre
  sous ~2 min sans toucher au script (hors périmètre : on déplace, on ne
  réécrit pas). Objectif « 1 à 2 min » donc atteint à ~2 min 20 – 2 min 40,
  avec ~30 % de variation d'une exécution à l'autre.
- 12/12/2026 — Question posée à François pour la tâche 7 (voir compte rendu
  de la tâche 6).

- 14/12/2026 — Réponse de François à la question de la tâche 7 : « Oui,
  vas-y pour la règle dans CLAUDE.md ». Compris comme valant pour la règle
  écrite ET pour le filet qui la fait respecter (les deux étaient dans la
  question) ; signalé à François.

## Comptes rendus

**Tâche 1 — en ligne (#626).** Inventaire : 179 séries déclenchées sur une
demande de fusion, 365 commandes uniques (346 scripts `verif-*`). Préparation
par série : aucune 116, base embarquée seule 28, `npm ci` seul 11, `npm ci` +
base embarquée 4, construction de l'application 19, autre 1. Le filet échoue
si une commande disparaît, si un travail n'est pas nommé `verify`, ou si une
étape est marquée « continuer en cas d'échec » ; essais faits (retrait d'une
commande, renommage, etc.). Anomalies : 6 séries sans filtre de chemins ;
une étape de `verify-passerelles-lot4` ne tourne que sur une ancienne
branche (code mort) ; `verify-planning-baseline-v1` installe PGlite 0.3 au
lieu de 0.5.8.

**Tâche 2 — en ligne (enquête, aucun fichier).** Voir journal du 12/12/2026.

**Tâche 3 — en ligne (#634).** Série unique « Vérifications » (sans filtre
de chemins) : 134 commandes reprises dans 3 lots parallèles + contrôle final
`verify`. 115 séries retirées ; 74 séries restent sur une demande de fusion
(au lieu de 179). Essai d'un lot volontairement rouge : contrôle final rouge,
fusion **bloquée**, alors que les 7 autres contrôles `verify` étaient verts —
un seul `verify` rouge suffit à bloquer. Durée totale sur la tête finale :
2 min 03 s avec 8 séries (contre 2 min 50 s avec 100 séries sur #624 mesuré
de la même façon) ; la série « Vérifications » seule prend 1 min 36 s, le
reste attend les tâches 4 et 5.

**Tâche 4 — en ligne (#640).** 28 séries « base embarquée » retirées,
46 commandes reprises dans 5 lots (une installation PGlite par lot au lieu
d'une par série). 3 scripts adaptés. `verify-planning-baseline-v1` (PGlite
0.3) laissée pour la tâche 6.

**Tâche 5 — en ligne (#641).** 32 séries `npm ci` / construction retirées,
154 commandes reprises dans 3 lots (`construction` : une seule installation
et une seule construction de l'application au lieu de 19 ; `dependances-1`
et `-2`). 20 scripts adaptés. Il reste 14 séries déclenchées sur une demande
de fusion (contre 179 au départ). Mesure sur `main` (push 49de9b0) :
« Vérifications » 3 min 17, 12 lots en parallèle sans attente ; toutes les
vérifications tournent désormais sur chaque demande de fusion (avant :
seulement celles dont les fichiers étaient touchés).

**Tâche 6 — en ligne (#644).** 19 séries de plus regroupées (factures v2,
planning baseline v1 avec sa base de test en version 0.3 dans un lot à part,
passerelles lot 4, et 16 séries « téléphone » arrivées pendant le projet,
dont 7 pendant la tâche elle-même). 16 commandes ajoutées à l'inventaire
(381 au total), 8 scripts adaptés. Lots rééquilibrés : 16 lots + le contrôle
final. Il ne reste que deux séries déclenchées sur une demande de fusion :
« Vérifications » et le filet. Durée de la série complète : 2 min 37 s
(2 min 23 s sur la tête précédente), contre 3 min 17 s après la tâche 5.
L'étape « passerelles lot 4 » liée à une ancienne branche (code mort) est
recopiée telle quelle et toujours protégée par le filet.

**Arrêt — tâche 7 en attente de François.** Pendant le projet, 16 nouvelles
séries isolées sont arrivées par d'autres travaux : sans règle écrite, le
nombre remontera. Proposition :
- dans `CLAUDE.md`, section « Conventions », remplacer « branchés dans un
  workflow de `.github/workflows/` » par « branchés comme une étape de
  `.github/workflows/verifications.yml`, dans le lot qui convient (rapides,
  base embarquée, dépendances, construction) ; on ne crée plus de nouvelle
  série de vérification » ;
- même phrase dans `docs/projets/_modele.md` si besoin ;
- le filet échoue si une nouvelle série `verify-*` apparaît, avec un message
  qui dit où ajouter la vérification.

Question : « D'accord pour écrire cette règle dans CLAUDE.md et la faire
respecter par le filet ? » (oui / non).

**Tâche 7 — en ligne (#647).** Nouvelle règle dans `CLAUDE.md`
(Conventions) : une nouvelle vérification s'ajoute comme étape de
`verifications.yml`, dans le lot qui convient ; on ne crée plus de série. Le
filet échoue si une nouvelle série apparaît, avec un message qui dit où
ajouter la vérification (essai fait). Entrée ajoutée dans le Journal des MAJ.
« Vérifications » sur la tête finale : 2 min 26.

## Synthèse de fin de projet (14/12/2026)

**Ce qui a changé.** Rien pour les conducteurs, les ouvriers ou la
direction dans l'application. Pour la mise en ligne des corrections :
l'attente des vérifications automatiques ne grandit plus à chaque nouvelle
fonctionnalité, et toutes les vérifications tournent à chaque correction
(avant, seulement celles dont les fichiers étaient touchés).

**Chiffres avant / après** (mesures sur de vraies demandes de fusion) :

| | Avant (#624, 12/12) | Après (#647, 14/12) |
|---|---|---|
| Séries déclenchées par une correction | jusqu'à 179 (100 sur #624) | 2 |
| Vérifications lancées | celles des fichiers touchés | toutes (381 commandes) |
| Durée de la série la plus longue / totale | ~4 min au départ (2 min 50 mesuré comme aujourd'hui) | ~2 min 30 (2 min 26 sur #647) |
| Installations de la base de test par correction | jusqu'à 32 | 9 (une par lot) |
| Constructions de l'application par correction | jusqu'à 19 | 2 |

Aucune vérification retirée : le filet prouve à chaque correction que les
381 commandes inventoriées tournent toujours, et un essai a montré qu'un seul
lot rouge bloque la mise en ligne.

**Points en suspens.**
- Objectif « 1 à 2 min » atteint à ~2 min 30 seulement : une vérification
  (`verif-invest-dossiers-t1`) dure à elle seule jusqu'à ~2 min. La
  raccourcir demanderait de modifier le script (hors périmètre).
- ~~Code mort recopié tel quel : étape « passerelles lot 4 » conditionnée à
  une ancienne branche.~~ Retirée le 14/12/2026 à la demande de François,
  avec son entrée de l'inventaire (380 commandes). La vérification principale
  du lot 4 continue de tourner.
- Scripts `verif-*` lancés par aucune série (hors périmètre, pour décision
  ultérieure) : 42 sur 405 — verif-analyse-commande-session, auth-lien,
  code-ouvrage, coefficients-vente, composants-internes, conditions-chiffrage,
  conditions-ligne, cron-invest, css-invest, diagramme-financier(-fixtures),
  etats-financiers-donnees-liees, factures-progbat-affichage,
  hors-devis-calculs, imports-invest, materiaux-liens, operation-doc,
  operation-markdown, ouvrier-operations, phasage-ecriture,
  phasage-sauvegarde, portees, preparation-chantier-doc, progbat-ambiguities,
  progbat-billing-dry-run, progbat-billing-sync(-cron),
  progbat-cadences(-serveur), progbat-category-dispatch, progbat-facturation,
  progbat-inventaire, progbat-library-sync, progbat-yards(-ecran), relances,
  rls-invest, send-email, suggestions-conducteur, suggestions-materiaux,
  taux-horaires-vente, urbanisme.

**Journal des MAJ.** Une entrée du 14/12/2026 : « Mises en ligne plus
rapides : les vérifications automatiques sont regroupées ».

