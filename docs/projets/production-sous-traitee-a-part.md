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
| 0 | Inventaire : tous les écrans et modules qui affichent ou calculent de l'argent généré / de la production, et ce que chacun doit montrer | en ligne (#798) | Auto (aucun code) | Liste complète écrite dans ce fichier (compte rendu « Tâche 0 ») | #798 |
| 1 | Module pur `productionSousTraitee.mjs` (+ façade `.js`) : pour une liste de montants par chantier (jour, semaine ou période), dit lesquels sont sous-traités d'après la marque `chantier_sous_traite` du relevé de fin (colonne `warnings` déjà écrite), et rend total / dont nos équipes / dont sous-traitance, détail par chantier, inconnus gardés à part ; € par heure « nos équipes » ; une seule explication (texte) réutilisée partout ; `verif-production-sous-traitee.mjs` branché dans `rapides-*`. Aucun écran | en ligne (#800) | Auto | Sur les vrais relevés (semaines 49 à 51, requête en lecture seule) : équipes + sous-traitance = total actuel au centime ; équipes = total − PROD'HOMME ; chantiers internes identiques |#800 |
| 2a | Validation fin de journée, tuile « Argent produit · semaine » : total inchangé, dessous « dont nos équipes X € / dont sous-traitance Y € » (lecture de `warnings` ajoutée aux relevés de la semaine) ; entrée `journalMaj.js` | en ligne (#803) | Auto | Tableau avant / après semaines 50 et 51 : total identique au centime, part sous-traitée = PROD'HOMME (10 404 € en S50 ; corrigé en tâche 1 : S50 0 €, S51 13 775,40 €) | #803 |
| 2b | Validation fin de journée, la journée : ligne « Sous-traitance » avec les chantiers sous-traités qui ont avancé ce jour-là (lus dans les relevés du jour, ils n'ont pas de compte rendu), le chiffre du jour de nos équipes reste inchangé, la ligne s'affiche à côté (décision du 17/12) | en ligne (#810) | Auto | Vraies journées du 12/12 et du 16/12 : ligne PROD'HOMME ; journée sans avancement sous-traité : « 0 € » seulement si les relevés sont lus | #810 |
| 3a | Bilan de période (écran) et bloc « Bilan de la semaine passée » de l'accueil : tuile « Production de la période » = total + « dont nos équipes / dont sous-traitance » ; « € produits / h » du bandeau calculé sur nos équipes (`bandeauV3`) ; mention « sous-traité » sur la ligne du chantier | en ligne (#816) | Auto (chiffres : tableau avant / après) | Vraies semaines 49 à 51 et mois de décembre : production totale identique au centime ; € / h équipes = production équipes ÷ heures ; chantiers internes inchangés | #816 |
| 3b | Exports du Bilan : PDF direction et détaillé (`bilanPdfV3`, bandeau et bloc « Généré cette semaine ») et notification push « synthèse de la semaine » (cron D3 : ajout de `warnings` aux colonnes lues) ; les Bilans déjà exportés restent figés | en ligne (#822) | Auto | PDF de la semaine 50 régénéré : mêmes chiffres que l'écran (3a) ; texte de la notification sur la semaine 50 | #822 |
| 4a | Planning semaine : tuile « Argent produit · semaine » total + « dont » ; pastille « Réel » du jour alignée sur la décision de la tâche 2b | en ligne (#825) | Auto | Semaines 50 et 51 : même total et même partage que la tuile de la Validation (même module) | #825 |
| 4b | Ancien Bilan, onglet « Détail des comptes rendus » : « Généré semaine », documents Word / PDF et résumé e-mail (« Valeur générée ») avec la part sous-traitée à part | abandonnée (François ne l'utilise plus, 17/12) | Auto ; **à confirmer** : ce chiffre est recalculé depuis le journal d'avancement et non lu dans les relevés (tension déjà existante, voir compte rendu) | Semaine 50 : total identique au centime, part sous-traitée = PROD'HOMME | — |

Aucune migration prévue : la marque « chantier sous-traité » est déjà écrite dans chaque relevé journalier et hebdomadaire d'un chantier sous-traité depuis le 12/12 (vérifié en base, voir compte rendu tâche 0).

## Journal des décisions

- 17/12/2026 — Projet proposé par Claude à partir de la demande de François ;
  sections de François rédigées en brouillon, en attente de sa validation.
- 17/12/2026 — Réponses de François : (1) affichage « Total + détail » : le
  chiffre principal reste le total ; en dessous « dont nos équipes X € / dont
  sous-traitance Y € » ; le € par heure (et tout ratio propre aux équipes) ne
  compte que nos équipes ; (2) « Oui, lance le projet » : sections et
  découpage validés, mode projet.
- 17/12/2026 — Plan révisé après l'inventaire (tâche 0). Les tâches 2 à 4
  sont coupées par écran (2a, 2b, 3a, 3b, 4a, 4b) pour rester petites ; la
  tâche « autres écrans » se limite au Planning semaine et à l'ancien Bilan
  « Détail des comptes rendus », seuls autres écrans qui additionnent de
  l'argent généré sur plusieurs chantiers. Écartés : fiche chantier,
  opération, Phasage, diagramme financier, exports d'opération, assistant
  (un seul chantier à la fois, donc tout l'un ou tout l'autre), tableau
  d'avancement des situations (facturation, hors périmètre), Bilans déjà
  exportés (figés). Aucune migration : la marque « chantier sous-traité » est
  déjà écrite dans les relevés. Critère retenu pour le module : la marque du
  relevé de fin (et non le réglage actuel du chantier), pour qu'un chantier
  qui change de mode ne réécrive pas le passé ; sur les vraies données les
  deux critères donnent aujourd'hui le même résultat. Tâche 2b suspendue à
  une question pour François (chiffre du jour).

- 17/12/2026 — Réponses de François aux questions de la tâche 0 : (1) il
  constate que l'argent de PROD'HOMME apparaît dans le total de la semaine
  (exact : c'est la tuile semaine, traitée en 2a) ; pour la journée, Claude
  retient l'option recommandée — chiffre du jour de nos équipes inchangé +
  ligne « Sous-traitance du jour » à côté — en le lui signalant, modifiable
  sur simple demande ; (2) ancien Bilan « Détail des comptes rendus » : il ne
  l'utilise plus → tâche 4b abandonnée.

- 17/12/2026 — Tâche 1 : la preuve de la tâche 2a (« PROD'HOMME 10 404 € en
  S50 ») venait du calcul simplifié de la tâche 0 (coupure au dimanche). Avec
  les vraies bornes de la semaine (fin = vendredi, aucun pointage le
  week-end), le relevé de PROD'HOMME du samedi 12/12 tombe en S51 : la part
  sous-traitée vaut 0 € en S50 et 13 775,40 € en S51 (au 16/12). La preuve de
  2a se lira donc sur le tableau de la tâche 1 (S50 : 0 € ; S51 : 13 775,40 €),
  pas sur 10 404 € en S50. Aucun changement de règle : c'est le chiffre
  qu'affiche déjà la tuile semaine. Le module s'appelle
  `productionSousTraiteeV1.mjs` (suffixe V1, comme les modules voisins).

- 17/12/2026 — Tâche 2a : la ligne « dont » de la tuile semaine ne s'affiche
  que si un chantier marqué sous-traité figure dans la semaine (même à 0 €) ou
  si la part sous-traitée est inconnue ; une semaine sans chantier sous-traité
  garde la case d'avant (0 € certain, total = nos équipes). Le Planning semaine
  n'est pas touché : autre hook (`useArgentPlanningSemaine.js`) et autre
  composant ; la tâche 4a réutilisera `separerProductionSemaineV1` et
  `afficherLigneDontV1`, ajoutés au module pour cela.

- 17/12/2026 — Tâche 2b : la sous-traitance du jour est une case à part
  du bandeau, « Sous-traitance du jour », placée juste après « Argent
  produit » (nos équipes, inchangé) ; elle existe même un jour sans compte
  rendu validé (ex. samedi 12/12). Un chantier y figure si son relevé du jour
  porte la marque « chantier sous-traité » et que son montant du jour n'est
  pas 0 € (« qui ont avancé ») ; un montant incalculable y figure toujours.
  Montant par chantier = `productionJourneeV1` (même calcul qu'un compte
  rendu, y compris « pas de relevé de départ ») ; les relevés viennent de la
  lecture déjà faite pour la semaine (avec `warnings`), aucune requête
  ajoutée. Relevés illisibles : case « inconnue » ; chargement : pas de case.

- 17/12/2026 — Tâche 3a : `bandeauV3` n'est pas modifié (il alimente aussi
  les PDF et la notification D3, tâche 3b) ; la séparation est un objet à
  part (`separerProductionBilanV1`) calculé par la page et par le bloc de
  l'accueil, passé aux tuiles. € / h de nos équipes = `bandeauV3` appliqué
  aux chantiers non sous-traités (même formule, aucun recalcul) : identique
  à l'ancien chiffre sans chantier sous-traité. Relevé de fin lu sans la
  colonne `warnings` (relecture complète en échec) → nature inconnue, jamais
  « nos équipes » par défaut. Mention « sous-traité » : à l'écran seulement
  (pas dans les mentions de la synthèse, que le PDF lit).

- 17/12/2026 — Tâche 3b : le PDF reprend les textes des tuiles de l'écran
  (`tuilesBandeauBilanV1` avec la séparation passée par la page) : une seule
  source pour « dont » et le € / h ; un PDF n'ayant pas d'info-bulle,
  l'explication unique et la liste des chantiers sous-traités vont dans une
  note sous le bandeau (seulement quand la ligne « dont » s'affiche). La
  notification D3 n'affichait aucun € / h : elle n'en affiche un (« N €/h
  produits par nos équipes ») que quand la ligne « dont » s'affiche ; sans
  chantier sous-traité, texte identique à avant. La séparation de D3 est
  calculée dans `syntheseSemaineD3V1` (module pur de `src/`) : le cron est
  une fonction Vercel qui importe déjà `src/`, donc une seule source, rien à
  copier dans `supabase/functions/_partage/`, aucune fonction Supabase à
  déployer.

- 17/12/2026 — Tâche 4a : la ligne « dont » et l'info-bulle de la case
  semaine viennent d'une seule fonction, `complementSemaineSousTraitanceV1`
  (module de la tâche 1), utilisée par la Validation et par le Planning ; la
  case de la Validation est identique au caractère près. Le chiffre principal
  du Planning garde son écriture (« X € + » quand un chantier est inconnu, au
  lieu de « X € * » sur la Validation : inchangé, hors tâche ; identique dès
  que tout est connu ; correction après le premier contrôle GitHub : le
  Planning écrivait « 24 366 € » avec une espace ordinaire avant « € », la
  Validation avec une espace insécable — le Planning prend désormais
  `fmtEurJour`, comme la Validation, différence invisible à l'écran). Jour : l'inventaire prévoyait « même règle que la
  Validation du jour » → pastille « Réel » (nos équipes) inchangée et petite
  pastille grise « Sous-traitance » à côté, textes de `sousTraitanceJourneeV1`
  (comme la case de la tâche 2b), seulement les jours où un sous-traité a
  avancé ; relevés illisibles : pas de pastille, la pastille « Réel » dit déjà
  « inconnu ». Le Planning n'affiche pas le samedi : l'avancement d'un samedi
  (ex. PROD'HOMME le 12/12) n'apparaît que dans le total de la semaine.

## Comptes rendus

### Tâche 0 — inventaire (17/12/2026)

Aucun code applicatif modifié. Données : requêtes en lecture seule sur la
base le 17/12/2026 (pas de fixture).

**Ce que dit la base.**

- 2 chantiers sous-traités, tous deux PROD'HOMME LES PONTS DE CE : le
  chantier principal (relevés du 11/12 : 0 € ; 12/12 : 10 404 € cumulés,
  77 % ; 16/12 : 13 120,20 €, 97 %) et le devis complémentaire (un seul
  relevé, 16/12 : 655,20 €, 100 %). 0 heure, 0 compte rendu, 0 pointage,
  24 lignes dans le journal d'avancement.
- Chaque relevé de ces chantiers qui porte de la production a la marque
  « chantier sous-traité » dans sa colonne `warnings` (déjà écrite par le
  serveur, relevés journaliers et hebdomadaires). Le seul relevé sans marque
  (11/12) vaut 0 €. La séparation des jours passés se fait donc **sans
  migration**, en lisant une colonne déjà écrite.
- Ordre de grandeur (calcul simplifié en lecture seule : dernier relevé de
  chaque chantier au dimanche, sans les règles de week-end ni la sélection
  du Bilan — ce ne sont pas les chiffres exacts de l'écran) :

  | Semaine | Nos équipes | Sous-traitance | Total | Heures | € / h total | € / h équipes |
  |---|---:|---:|---:|---:|---:|---:|
  | S50 (07–13/12) | 17 836 € | 10 404 € | 28 240 € | 234 h | 121 € | 76 € |
  | S51 (14–17/12) | 10 590 € | 3 371 € | 13 961 € | 189 h | 74 € | 56 € |

  Le € par heure affiché aujourd'hui est gonflé d'environ 60 % en S50 et 30 %
  en S51 par la production de PROD'HOMME.
- Bilans déjà exportés de la S50 : 4 exports ; un seul (14/12 à 07h35)
  contenait PROD'HOMME, les deux suivants ne le contiennent plus (case
  décochée à la main). Ils restent figés.

**Inventaire.**

| Écran | Chiffre affiché | Module source (chaîne jusqu'à la donnée) | Sous-traité inclus aujourd'hui ? | Ce qu'il faut changer | Besoin base ? |
|---|---|---|---|---|---|
| Validation fin de journée — pastille d'un compte rendu | Argent produit par le chantier ce jour-là | `Validation.jsx` → `productionJourneeV1` → relevés journaliers (`production_cumulee` du jour − veille) | Non : un chantier sous-traité n'a pas de compte rendu | Rien | Non |
| Validation — tuile « Argent produit » (jour) et résumé « N comptes rendus validés · X € produits » | Total du jour, chantiers ayant un compte rendu validé | `accueilValidation.mjs` (`tuilesValidationJournee`, `resumeValidesJournee`) → `productionJourneeV1` | **Non** : le chiffre du jour ne compte déjà que nos équipes ; l'avancement de PROD'HOMME (12/12, 16/12) n'apparaît nulle part sur la journée | Ajouter la ligne « Sous-traitance » et ses chantiers (étape 2), lue dans les relevés du jour des chantiers marqués ; **question à François** ci-dessous | Non (ajouter la lecture des relevés des chantiers sous-traités du jour) |
| Validation — tuile « Argent produit · semaine » | Total de la semaine, tous chantiers en cours | `productionSemaineV1` (`chantiersEnCoursBilanV1` → `estChantierActif`) → `productionEntreRelevesV3` → relevés | **Oui** (S50 : 10 404 € ; S51 : 3 371,40 €) | Total inchangé + « dont nos équipes / dont sous-traitance » | Non (ajouter `warnings` aux colonnes lues) |
| Planning semaine — tuile « Argent produit · semaine » | Même chiffre que la Validation | `useArgentPlanningSemaine.js` → `productionSemaineV1` (chantiers : tous) | **Oui** | Total + « dont » | Non (idem) |
| Planning semaine — pastille « Réel » par jour | Argent produit du jour (comptes rendus validés) | `useArgentPlanningSemaine.js` → `productionJourneeV1` | Non | Même règle que la Validation du jour (tâche 2b) | Non |
| Planning semaine — « Argent prévu » | Tâches planifiées × prix au devis | `argentPlanningSemaineV1.mjs` | Non : un chantier sous-traité n'a plus de ligne de planning | Rien ; noter que le prévu (équipes) se compare au « dont nos équipes » | Non |
| Bilan de période (Semaine / Mois / Dates libres) — tuile « Production de la période » | Somme des productions des chantiers cochés | `BilanPeriode.jsx` → `calculBilanPeriodeBaseV1` → `syntheseChantiersV3` → `bandeauV3` → `productionEntreRelevesV3` → relevés | **Oui** si PROD'HOMME est coché (présélectionné : il a de l'avancement au journal) | Total + « dont nos équipes / dont sous-traitance » | Non (`warnings` déjà lu dans les relevés complets des jours comparés) |
| Bilan — tuile « Heures validées » : « X €/h produits » | Production ÷ heures, tous chantiers cochés | `bandeauV3.eurParHeure` | **Oui, ratio faussé** : la production sous-traitée entre au numérateur, 0 heure au dénominateur | € / h sur nos équipes seulement | Non |
| Bilan — « devis X €/h » | Vendu ÷ heures prévues | `bandeauV3.eurParHeureDevis` | Non : écarté (0 heure prévue) | Rien | Non |
| Bilan — « Marge de la période » et son % de la production | Somme des marges de la période | `bandeauV3` | Oui (marge du sous-traité) | À garder sur le total : c'est une marge d'entreprise, pas un ratio d'équipe (la marge du sous-traité est déjà juste depuis le projet précédent) | Non |
| Bilan — tableau par chantier (Production, € produits / h) | Une ligne par chantier | `syntheseChantiersV3` | Oui, sur sa propre ligne ; € / h « — » (0 heure) | Mention « sous-traité » sur la ligne ; chiffres inchangés | Non |
| Accueil — bloc « Bilan de la semaine passée » | Mêmes tuiles que le Bilan | `BlocBilanSemainePassee.jsx` → `etatBlocBilanSemaineV1` → `tuilesBandeauBilanV1` | **Oui** (mêmes tuiles) | Suit automatiquement la tâche 3a (même module) | Non |
| Bilan — PDF direction / détaillé (« Généré cette semaine », bandeau, synthèse) | Mêmes chiffres que l'écran | `bilanPdfV3.mjs` (`bandeauHtml`, en-tête « Généré ») | **Oui** | Total + « dont » ; € / h équipes | Non |
| Bilan — archives (`bilans_exports`) et fiche chantier PDF | Chiffres figés à l'export | `bilanArchiveV3`, `bilanFicheV3` | Oui pour les exports passés | Rien sur les exports passés (figés) ; les nouveaux exports portent les nouveaux champs | Non |
| Notification push « synthèse de la semaine » (direction, D3) | « Production de la période X € · marge … · heures » | `api/_cron/cron-notifications-direction.js` → `notificationsDirectionV1.syntheseSemaineD3V1` → `bandeauV3` | **Oui** | Total + « dont sous-traitance » | Non (ajouter `warnings` aux colonnes lues par le cron) |
| Ancien Bilan, onglet « Détail des comptes rendus » — « Généré semaine », documents Word / PDF, résumé e-mail « Valeur générée » | Somme des gains positifs par chantier | `BilanSemaine.jsx` → `productionPeriode` (`chantierFinance.mjs`) **sur le journal d'avancement**, pas sur les relevés ; e-mail : `bilanSemaineEmailV1.mjs` | **Oui** (PROD'HOMME est dans les chantiers « actifs » : avancement entre 0 et 100 %) | Total + « dont » ; ratio à part : aucun € / h ici | Non |
| Fiche chantier, page Opération (courbe « Production générée »), Phasage, exports d'opération, assistant | Production d'un chantier ou d'une opération | `productionGeneree.mjs`, `chantierFinance.mjs`, `operationExportModele.mjs`, `api/_ia/renovation/outils.js` | Oui, mais un chantier est tout l'un ou tout l'autre | Rien (marges sous-traitées déjà en ligne, hors périmètre). Opération mixte : aucune aujourd'hui | Non |
| Tableau d'avancement des situations (« Production de la période ») | Facturation client | `TableauAvancementSituation.jsx`, `situationAvancement.mjs` | — | Hors périmètre (facturation) | Non |
| Objectifs de la semaine, seuil de prime | Objectifs en tâches (pas en €) ; prime = seuil de marge par chantier | `objectifsSemaine.mjs`, `chantierFinance.mjs` | Non (sous-traité déjà retiré des objectifs) | Rien : aucun objectif ni prime en € de production | Non |
| Points d'attention « production par heure aberrante » | Par chantier | `alertesMargesV2.mjs` | Non (0 heure : pas de ratio) | Rien | Non |
| Fonctions serveur Supabase (`supabase/functions`) | — | aucune ne calcule de production | — | Rien | Non |

**Tensions et points à décider.**

1. **Chiffre du jour (Validation, Planning) — question à François.**
   Aujourd'hui, l'« Argent produit » du jour ne compte que les chantiers
   ayant un compte rendu validé, donc déjà nos équipes seules. Appliquer
   « Total + détail » ferait monter le chiffre principal du jour quand
   PROD'HOMME avance (ex. 16/12 : + 2 716,20 € + 655,20 €), ce qui contredit
   la règle « le total général ne change pas ». Question : *« Sur la journée,
   on affiche Total = équipes + sous-traitance (le chiffre du jour augmente
   les jours où un sous-traitant avance), ou on garde le chiffre actuel
   (nos équipes) avec la ligne Sous-traitance à côté ? »* La semaine n'est
   pas concernée : son total contient déjà la sous-traitance et ne change pas.
2. **Critère « sous-traité ».** Proposé : la marque du relevé de fin
   (`warnings`, déjà écrite), pas le réglage actuel du chantier : un chantier
   qui changerait de mode ne réécrirait pas son passé. Sur les vraies
   données les deux critères donnent le même résultat. Conséquence : trois
   lectures doivent ajouter la colonne `warnings` (Validation semaine,
   Planning, cron D3). Le module de la tâche 1 est le seul à interpréter la
   marque (même chiffre = même service).
3. **Ancien Bilan « Détail des comptes rendus » (tension déjà existante).**
   Son « Généré semaine » et son e-mail recalculent la production depuis le
   journal d'avancement au lieu de lire les relevés : c'est un calcul
   parallèle à celui du Bilan de période. Le projet n'y touche pas ; pour y
   séparer la sous-traitance sans relevé, la tâche 4b utiliserait le réglage
   du chantier (seul critère disponible à cet endroit) — à confirmer, ou
   tâche 4b abandonnée si cet onglet est voué à disparaître.
4. **Devis complémentaire PROD'HOMME.** Son premier relevé (16/12) a déjà
   655,20 € : la semaine le compte (départ à 0, règle du Bilan) mais la
   journée dirait « pas de relevé de départ ». Le module de la tâche 1 garde
   ces deux règles telles qu'elles sont (aucun changement de chiffre).

### Tâche 1 — module de séparation (17/12/2026, demande de fusion #800)

**Ce qui est livré.** Module de calcul pur
`src/Renovation/productionSousTraiteeV1.mjs` (façade
`productionSousTraiteeV1.js`), branché dans aucun écran. Il ne recalcule
aucune production : il reçoit les montants déjà lus dans les relevés par les
modules des écrans (`productionJourneeV1`, `productionSemaineV1`,
`syntheseChantiersV3`) et les range.

- `separerProductionSousTraiteeV1({ lignes, heuresNosEquipes })` — lignes
  `{ chantierId, nom, montant, releveFin }` ; rend `total`, `nosEquipes`,
  `sousTraitance`, `natureInconnue` (chacun : montant — `null` si inconnu —,
  montant connu, nombre de chantiers, nombre d'inconnus, détail par
  chantier), `eurParHeureNosEquipes`, `texteDont` (« dont nos équipes X € ·
  dont sous-traitance Y € »), `texteSousTraitanceChantiers`, `explication`.
- `joindreRelevesFinV1({ lignes, releves, dateFin })` — joint à chaque ligne
  son relevé de fin (dernier relevé au plus tard à la fin, même règle que le
  Bilan). Les écrans devront lire la colonne `warnings` des relevés.
- `natureProductionReleveV1(releve)` — « sous-traitance » si la marque
  `chantier_sous_traite` est dans `warnings`, « nos équipes » sinon, inconnue
  sans relevé. La marque est lue par `sousTraitanceDuReleve`
  (chantierFinance), déjà utilisée par les marges : un seul interprète.
- `EXPLICATION_PRODUCTION_SOUS_TRAITEE` — l'explication unique.
- Impossibilités visibles : production inconnue → part « inconnue », jamais
  0 € ; chantier sans relevé de fin → rangé à part, et s'il a produit, les
  deux parts deviennent inconnues (le total reste juste).
- Critère retenu : celui de l'inventaire (marque du relevé de fin) ; aucune
  raison contraire trouvée.
- Vérification `scripts/verif-production-sous-traitee.mjs` (données
  fictives), étape du lot « rapides-3 ».
- Pas d'entrée dans `journalMaj.js` : rien ne change à l'écran ; elles
  viendront avec les tâches 2a à 4a.

**Preuve sur les vraies données** (export en lecture seule de la base le
17/12/2026 : relevés journaliers depuis le 15/10, chantiers, pointages du
week-end ; calcul par `productionSemaineV1` puis le module, script ponctuel
lancé une fois, non versé au dépôt). Semaines avec leurs vraies bornes (du
relevé du vendredi précédent au vendredi ; aucun pointage le week-end) ;
heures = heures réelles des relevés des mêmes chantiers ; S51 arrêtée au
dernier relevé disponible (16/12).

| Semaine | Total | Nos équipes | Sous-traitance | Heures | € / h actuel | € / h nos équipes |
|---|---:|---:|---:|---:|---:|---:|
| S49 (relevés 27/11 → 04/12, 10 chantiers) | 14 741,68 € | 14 741,68 € | 0,00 € | 234,04 h | 62,99 € | 62,99 € |
| S50 (04/12 → 11/12, 17 chantiers) | 18 644,69 € | 18 644,69 € | 0,00 € | 234,00 h | 79,68 € | 79,68 € |
| S51 (11/12 → 16/12, en cours, 7 chantiers) | 24 365,52 € | 10 590,12 € | 13 775,40 € | 188,87 h | 129,01 € | 56,07 € |

- Les trois semaines : nos équipes + sous-traitance = total au centime, et
  total du module = total de `productionSemaineV1` (le chiffre de la tuile
  semaine) au centime. Aucun chantier de nature inconnue.
- S51 : sous-traitance = PROD'HOMME LES PONTS DE CE 13 120,20 € + devis
  complémentaire 655,20 € ; nos équipes = total − PROD'HOMME ; montants des
  chantiers internes non modifiés (le module ne les touche pas).
- Écart avec l'inventaire : il plaçait 10 404 € de PROD'HOMME en S50 (calcul
  simplifié au dimanche). Le relevé du 12/12 est un samedi : avec les vraies
  bornes il tombe en S51. Noté au journal.
- Non vérifié : les chiffres exacts du Bilan de période (dépendent des
  chantiers cochés à l'écran) ; les relevés hebdomadaires n'ont pas été lus.

### Tâche 2a — tuile « Argent produit · semaine » de la Validation (17/12/2026, demande de fusion #803)

**Ce qui change à l'écran.** Validation fin de journée, case « Argent
produit · semaine N » : le chiffre principal reste le total ; dessous, après
la ligne des dates, une ligne « dont nos équipes 10 591 € · dont sous-traitance
13 775 € » (S51, vraies données ; arrondis recomposés, voir plus bas). Info-bulle : explication de la semaine, puis
l'explication unique de la sous-traitance, puis « Chantiers sous-traités de
la semaine : PROD'HOMME (DEVIS COMPLÉMENTAIRE) 655 € · PROD'HOMME LES PONTS DE
CE 13 120 €. »

- Branchement : `Validation.jsx` charge `warnings` avec les relevés de la
  semaine ; le total vient toujours de `productionSemaineV1`, puis
  `separerProductionSemaineV1` (nouveau, module de la tâche 1) range les mêmes
  montants ; `accueilValidation.mjs` affiche `texteDont` et l'explication du
  module (`afficherLigneDontV1` décide de la ligne). Aucun recalcul.
- Affichage de la ligne : dès qu'un chantier marqué sous-traité est dans la
  semaine (même à 0 €) ou que la part sous-traitée est inconnue (écrit
  « inconnue », jamais 0 €). Semaine sans chantier sous-traité : case
  identique à avant (0 € certain : la ligne n'apprendrait rien).
- Planning semaine : non touché (autre hook, autre composant) → tâche 4a.
- Vérification : `verif-production-sous-traitee.mjs` § 9 (données fictives).
  Entrée `journalMaj.js` du 17/12/2026.

**Preuve sur les vraies données** (relevés journaliers, chantiers et
pointages du week-end lus en lecture seule dans la base le 17/12/2026 ; calcul
par le code de la branche — `productionSemaineV1`, le module, puis la case —
dans un script ponctuel non versé au dépôt ; aucun pointage le week-end).

| Semaine (jour affiché) | Total avant | Total après | Dont nos équipes | Dont sous-traitance | Ligne « dont » |
|---|---:|---:|---:|---:|---|
| S50 (11/12 ; relevés 04/12 → 11/12, 17 chantiers) | 18 644,69 € | 18 644,69 € | 18 644,69 € | 0,00 € | non affichée |
| S51 (17/12 ; relevés 11/12 → 17/12, 7 chantiers) | 24 365,52 € | 24 365,52 € | 10 590,12 € | 13 775,40 € | affichée |

- Total identique au centime ; nos équipes + sous-traitance = total.
- S51 : sous-traitance = PROD'HOMME LES PONTS DE CE 13 120,20 € + devis
  complémentaire 655,20 €. Même résultat en affichant le 16/12.
- S50 : PROD'HOMME y figure à 0,00 € avec un relevé de fin (11/12) sans
  marque : classé « nos équipes » pour 0 €, d'où aucune ligne. Aucun chiffre
  n'en dépend.
- Arrondi d'affichage (correction avant fusion, demandée par la session
  principale) : les montants affichés à l'euro se recomposent. Total et
  sous-traitance arrondis à l'euro, nos équipes = total arrondi −
  sous-traitance arrondie : S51 « 24 366 € », « dont nos équipes 10 591 € ·
  dont sous-traitance 13 775 € » (10 591 + 13 775 = 24 366). Règle unique dans
  le module (`arrondisRecomposesV1`, texte « dont ») ; les montants au centime
  du module ne changent pas.
- Non vérifié : rendu réel de l'écran (pas de construction ni de navigateur
  en local ; la construction tourne sur GitHub).

### Tâche 2b — la journée sur la Validation (17/12/2026, demande de fusion #810)

**Ce qui change à l'écran.** Validation fin de journée, bandeau du haut :
une case « Sous-traitance du jour » s'ajoute juste après « Argent produit »
les jours où un chantier sous-traité a avancé. Valeur : le montant du jour ;
dessous : chaque chantier et son montant ; info-bulle : l'explication unique
de la sous-traitance, puis une phrase pour la journée (relevé du soir −
relevé d'avant ; ce montant n'entre pas dans « Argent produit », qui reste
nos équipes). La case « Argent produit » du jour n'est pas modifiée.

- Module : `sousTraitanceJourneeV1` et `EXPLICATION_SOUS_TRAITANCE_JOUR`
  ajoutés à `productionSousTraiteeV1.mjs` ; le montant de chaque chantier
  vient de `productionJourneeV1` (aucun recalcul). `Validation.jsx` passe les
  relevés déjà lus pour la semaine (colonne `warnings` déjà chargée en 2a) ;
  `accueilValidation.mjs` place la case avec les textes du module.
- Impossibilités : chantier sans relevé de départ → « pas de relevé de
  départ », total marqué « * » et « total incomplet » ; tout inconnu →
  « inconnue » ; relevés illisibles → case « inconnue » (jamais absente comme
  un 0 €).
- Vérification : `verif-production-sous-traitee.mjs` § 11 (données
  fictives) ; motif de `verif-validation-accueil.mjs` mis à jour (nouveau
  paramètre). Entrée `journalMaj.js` du 17/12/2026.

**Preuve sur les vraies données** (lecture seule de la base le 17/12/2026 :
relevés journaliers du 01/11 au 17/12 des chantiers ayant un compte rendu
validé ces jours-là et des deux chantiers PROD'HOMME, comptes rendus validés
avec leur heure de validation ; calcul par le code de `origin/main` (avant) et
de la branche (après) dans un script ponctuel hors dépôt).

| Journée | Comptes rendus validés | Argent produit (nos équipes) avant | après | Sous-traitance du jour (case) | Chantiers |
|---|---:|---:|---:|---|---|
| ven. 11/12 | 0 | pas de case | pas de case | pas de case | PROD'HOMME : relevé à 0 € sans marque (rien n'a avancé) |
| sam. 12/12 | 0 | pas de case | pas de case | 10 404 € | PROD'HOMME LES PONTS DE CE 10 404 € |
| mar. 15/12 (sans avancement sous-traité) | 20 | 4 247,45 € (« 4 247 € ») | 4 247,45 € | pas de case | aucun relevé sous-traité ce jour-là |
| mer. 16/12 | 17 | 3 450,00 € (« 3 450 € ») | 3 450,00 € | « 2 716 € * » — « * au moins 2 716 € : 1 chantier sans montant du jour (total incomplet) » | PROD'HOMME LES PONTS DE CE 2 716 € (2 716,20 €) · PROD'HOMME LES PONTS DE CE (DEVIS COMPLÉMENTAIRE) pas de relevé de départ |

- Les quatre journées : case « Argent produit » identique au centime et au
  caractère près, toutes les autres cases identiques.
- Devis complémentaire PROD'HOMME : son seul relevé (16/12, 655,20 €) n'a pas
  de relevé avant ; la journée l'écrit « pas de relevé de départ » et ne
  l'invente pas (la semaine, elle, le compte avec un départ à 0, règle du
  Bilan inchangée — d'où 13 775,40 € sur la semaine et « au moins 2 716 € »
  sur la journée du 16/12).
- Non vérifié : rendu réel de l'écran (pas de construction ni de navigateur
  en local) ; les noms affichés viennent de la liste des chantiers chargée par
  la page (repris ici à la main pour les deux PROD'HOMME).

### Tâche 3a — Bilan à l'écran (17/12/2026, demande de fusion #816)

**Ce qui change à l'écran.** Bilan de semaine (semaine, mois, dates libres)
et bloc « Bilan de la semaine passée » du tableau de bord :

- case « Production de la période » : le total reste le chiffre principal ;
  dessous « dont nos équipes 10 591 € · dont sous-traitance 13 775 € » (S51,
  vraies données) dès qu'un chantier sous-traité est coché ; info-bulle :
  explication unique + « Chantiers sous-traités de la période : PROD'HOMME
  LES PONTS DE CE 13 120 € · PROD'HOMME LES PONTS DE CE (DEVIS
  COMPLÉMENTAIRE) 655 €. » ;
- case « Heures validées » : « 56 €/h produits par nos équipes · devis … »
  (au lieu de « 129 €/h produits »), info-bulle : explication du € / h puis
  l'explication unique ;
- tableau des chantiers : pastille « sous-traité » sur la ligne des deux
  PROD'HOMME (chiffres de la ligne inchangés) ;
- sans chantier sous-traité : cases identiques au caractère près.

Module : `separerProductionBilanV1`, `MENTION_SOUS_TRAITE`,
`EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES` ajoutés à
`productionSousTraiteeV1.mjs`. `tuilesBandeauBilanV1(b, separation)` et
`etatBlocBilanSemaineV1({ …, separation })` : paramètre facultatif, sans lui
rien ne change. Relevés : ceux déjà chargés par le Bilan (relevés complets du
dernier jour retenu, avec `warnings`) ; aucune requête ajoutée. PDF,
archive et notification D3 : inchangés (ils lisent `bandeauV3` et la
synthèse, non modifiés) → tâche 3b. Vérification : § 12 de
`verif-production-sous-traitee.mjs` (données fictives) ; motifs de
`verif-bloc-bilan-semaine.mjs` et `verif-bilan-periode-accueil.mjs` adaptés
au nouveau paramètre des tuiles (aucun ne testait l'ancien € / h autrement
que via les tuiles sans séparation, toujours identiques). Entrée
`journalMaj.js` du 17/12/2026.

**Preuve sur les vraies données** (lecture seule de la base le 17/12/2026 :
jours pointés, chantiers en cours avec activité sur la période — heures,
comptes rendus, avancement, commandes —, et pour ces chantiers les relevés
journaliers au plus tard à chaque borne avec la marque « chantier
sous-traité » ; calcul par le code de `origin/main` (avant) et de la branche
(après) dans un script ponctuel hors dépôt). **Hypothèse : présélection par
défaut du Bilan** (chantiers en cours ayant eu une activité, aucune case
cochée ou décochée à la main ; c'est aussi ce qu'affiche le bloc de
l'accueil). S51 et décembre arrêtés au dernier relevé (16/12).

| Période (relevés comparés, chantiers) | Production avant | après | Dont nos équipes | Dont sous-traitance | € / h avant | € / h après | Heures |
|---|---:|---:|---:|---:|---:|---:|---:|
| S49 (27/11 → 04/12, 9) | 14 741,68 € | 14 741,68 € | 14 741,68 € | 0,00 € (ligne non affichée) | 62,99 | 62,99 | 234,04 h |
| S50 (04/12 → 11/12, 15) | 17 877,87 € | 17 877,87 € | 17 877,87 € | 0,00 € (ligne non affichée) | 76,40 | 76,40 | 234,00 h |
| S51 (11/12 → 18/12, 7) | 24 365,52 € | 24 365,52 € | 10 590,12 € | 13 775,40 € | 129,01 | 56,07 | 188,87 h |
| Décembre (30/11 → 16/12, 17) | 54 616,77 € | 54 616,77 € | 40 841,37 € | 13 775,40 € | 91,27 | 68,25 | 598,41 h |

- Affiché (S51) : « 24 366 € » ; « dont nos équipes 10 591 € · dont
  sous-traitance 13 775 € » ; « 56 €/h produits par nos équipes ».
  Décembre : « 54 617 € » ; « dont nos équipes 40 842 € · dont
  sous-traitance 13 775 € » ; « 68 €/h produits par nos équipes ».
- Production, heures et marges par chantier : identiques avant / après pour
  les quatre périodes (synthèse et bandeau non modifiés ; comparaison ligne
  à ligne de la synthèse). Aucun chantier ne varie.
- S50 : le total diffère de la tuile semaine de la Validation (18 644,69 €,
  tâche 2a) parce que le Bilan ne prend que les chantiers avec activité
  (15 au lieu de 17) ; règle du Bilan inchangée. PROD'HOMME y figure avec
  un relevé de fin (11/12) à 0 € sans marque : classé « nos équipes », aucune
  ligne « dont ».
- Non vérifié : rendu réel de l'écran (pas de construction ni de navigateur
  en local) ; le « devis X €/h » de la case heures n'a pas été recalculé ici
  (colonnes du devis non lues ; code non modifié) ; liste exacte des
  chantiers proposés si l'espace (Rénovation / Énergie) en filtre certains.

### Tâche 3b — PDF du Bilan et notification de la semaine (17/12/2026, demande de fusion #822)

**Ce qui change.**

- PDF du Bilan, versions direction et détaillée : sous « Généré cette
  semaine » (héros) et sous « Production de la période » (bandeau), la ligne
  « dont nos équipes X € · dont sous-traitance Y € » ; case « Heures
  validées » : « N €/h produits par nos équipes · devis … » ; note sous le
  bandeau : explication unique, chantiers sous-traités de la période,
  explication du € / h. Textes pris dans les tuiles de l'écran
  (`tuilesBandeauBilanV1`) et dans `separerProductionBilanV1` ;
  `BilanPeriode.jsx` passe `calcul.separation` à l'export. Sans chantier
  sous-traité : PDF identique au caractère près (seule une règle de style,
  sans effet, s'ajoute à la feuille de style). Les Bilans déjà archivés ne
  sont pas réécrits ; les nouveaux exports archivent le nouveau document.
- Notification D3 « Synthèse de la semaine » (lundi 8h30) :
  `syntheseSemaineD3V1` calcule la séparation (même module, mêmes relevés,
  même synthèse) ; le cron `api/_cron/cron-notifications-direction.js` lit
  la colonne `warnings` ; la réponse du cron (simulation comprise) donne
  aussi `sous_traitance`. Relevé lu sans `warnings` → « inconnue », jamais
  0 €.
- Déploiement : aucune fonction Supabase. La notification est calculée par
  la fonction Vercel du dispatcher des crons (job `synthese_semaine`),
  déployée avec l'application à la fusion. Aucune migration.
- Vérification : `verif-production-sous-traitee.mjs` § 13 (données
  fictives). Aucune assertion existante modifiée : `verif-bilan-periode`,
  `verif-bilan-fiche-detaillee` et `verif-notifications-direction` ne
  testent que des cas sans chantier sous-traité, inchangés. Entrée
  `journalMaj.js` du 17/12/2026.

**Preuve sur les vraies données** (lecture seule de la base le 17/12/2026 :
chantiers non archivés ayant eu une activité en S50 ou S51, pointages du
16/11 au 20/12, comptes rendus de S50 et S51, journal d'avancement, et pour
ces chantiers le dernier relevé journalier au plus tard au 04/12, 11/12 et
18/12, avec la marque « chantier sous-traité » ; calcul par
`syntheseSemaineD3V1` et `documentBilanV3` de `origin/main` (avant) et de la
branche (après) dans un script ponctuel hors dépôt ; présélection par
défaut, comme la notification).

| Semaine | Production | Dont nos équipes | Dont sous-traitance | € / h avant | € / h après | Heures | Chantiers |
|---|---:|---:|---:|---:|---:|---:|---:|
| S50 (04/12 → 11/12) | 17 877,87 € | 17 877,87 € | 0,00 € (ligne non affichée) | 76,40 | 76,40 | 234,00 h | 15 |
| S51 (11/12 → 18/12) | 24 365,52 € | 10 590,12 € | 13 775,40 € | 129,01 | 56,07 | 188,87 h | 7 |

Mêmes chiffres que l'écran (tableau de la tâche 3a). Textes produits :

- S51, notification avant : « Production de la période 24 366 € · marge de
  la période +16 410 € (67 % de la production) · 188,9 h validées,
  7 chantiers. Détail dans le Bilan semaine. »
- S51, notification après : « Production de la période 24 366 € (dont nos
  équipes 10 591 € · dont sous-traitance 13 775 €) · marge de la période
  +16 410 € (67 % de la production) · 188,9 h validées (56 €/h produits par
  nos équipes), 7 chantiers. Détail dans le Bilan semaine. »
- S50, notification avant = après : « Production de la période 17 878 € ·
  marge de la période +2 696 € (15 % de la production) · 234 h validées,
  15 chantiers. Détail dans le Bilan semaine. »
- S51, PDF (direction et détaillé) avant : héros « Généré cette semaine
  24 366 € » ; heures « 129 €/h produits · devis 133 €/h ». Après : héros
  « 24 366 € / dont nos équipes 10 591 € · dont sous-traitance 13 775 € » ;
  production « 24 366 € / dont nos équipes 10 591 € · dont sous-traitance
  13 775 € » ; heures « 56 €/h produits par nos équipes · devis 133 €/h » ;
  note : explication + « Chantiers sous-traités de la période : PROD'HOMME
  LES PONTS DE CE 13 120 € · PROD'HOMME LES PONTS DE CE (DEVIS
  COMPLÉMENTAIRE) 655 €. »
- S50, PDF : identique avant / après (comparaison du document entier, hors
  la règle de style ajoutée) ; « 17 878 € », « 76 €/h produits · devis
  143 €/h ».
- PDF S51 imprimé en local (Chrome sans interface) : mise en page correcte.
- Aucun chantier ne varie : production, heures et marges par chantier
  inchangées (synthèse et bandeau non modifiés).

Non vérifié : un export réel depuis l'application (pas de navigateur
connecté) ; l'envoi réel de la notification (prochain passage lundi 21/12 ;
le cron n'a pas été appelé, même en simulation) ; les cases de marge
(devis, terminaison, probable) du PDF de démonstration ne sont pas
représentatives (export réduit), mais elles sont identiques avant / après
et ne dépendent pas de cette tâche.

### Tâche 4a — Planning semaine (17/12/2026, demande de fusion #825)

**Ce qui change à l'écran.** Planning semaine, case « Argent produit ·
semaine » du bandeau : le total ne change pas ; dessous, après « comptes
rendus validés », la ligne « dont nos équipes 10 591 € · dont sous-traitance
13 775 € » (S51, vraies données) ; info-bulle : bornes de la semaine,
explication de la semaine, explication unique de la sous-traitance,
« Chantiers sous-traités de la semaine : PROD'HOMME LES PONTS DE CE
13 120 € · PROD'HOMME LES PONTS DE CE (DEVIS COMPLÉMENTAIRE) 655 €. ». La
pastille « Réel » de la semaine (vue mobile et en-tête de la grille) porte la
même info-bulle. Jours passés : pastille « Réel » inchangée ; pastille grise
« Sous-traitance » à côté les jours où un sous-traité a avancé. « Argent
prévu » inchangé.

- Branchement : `useArgentPlanningSemaine.js` lit `warnings` avec les
  relevés ; total toujours par `productionSemaineV1` (mêmes paramètres), puis
  `separerProductionSemaineV1` (même appel que la Validation) ; chaque jour
  passé : `sousTraitanceJourneeV1`. Textes : `reelSemainePlanningV1` et
  `sousTraitanceJourPlanningV1` (`argentPlanningSemaineV1.mjs`, purs), qui
  reprennent `complementSemaineSousTraitanceV1`, désormais aussi utilisé par
  `accueilValidation.mjs` (même sortie qu'avant). Aucune requête ajoutée.
- Vérification : `verif-production-sous-traitee.mjs` § 14 (données
  fictives) : même chiffre, même ligne « dont », même explication que la case
  de la Validation, y compris part inconnue et semaine sans sous-traité ;
  pastille du jour = case « Sous-traitance du jour » ; § 9 adapté au nouveau
  nom. Entrée `journalMaj.js` du 17/12/2026.

**Preuve sur les vraies données** (lecture seule de la base le 17/12/2026 :
chantiers, relevés journaliers du 01/12/2025 au 20/12/2026 avec `warnings`,
pointages du week-end ; filtrage des relevés comme le hook ; calcul par le
code de la branche, et pour « avant » la formule de l'ancien `Planning.jsx`,
dans un script ponctuel hors dépôt ; aujourd'hui = 17/12 ; aucun pointage le
week-end).

| Semaine (relevés comparés, chantiers) | Case avant | Case après | Ligne « dont » | Case de la Validation | Identique |
|---|---|---|---|---|---|
| S50 (04/12 → 11/12, 17) | 18 645 € (18 644,69 €) | 18 645 € | non affichée (sous-traitance 0,00 €) | 18 645 €, pas de ligne | oui |
| S51 (11/12 → 17/12, 7) | 24 366 € (24 365,52 €) | 24 366 € | dont nos équipes 10 591 € · dont sous-traitance 13 775 € (10 590,12 € + 13 775,40 €) | 24 366 €, même ligne | oui |

- Pastilles « Sous-traitance » du jour : S50 aucune (le samedi 12/12 n'est
  pas affiché) ; S51 mercredi 16/12 « 2 716 € * » (PROD'HOMME LES PONTS DE CE
  2 716 € · devis complémentaire « pas de relevé de départ » — même texte que
  la case de la Validation du 16/12, tâche 2b) ; autres jours aucune.
- Aucun chantier ne varie : total et montants par chantier lus par
  `productionSemaineV1`, non modifié.
- Non vérifié : rendu réel de l'écran (pas de construction ni de navigateur
  en local) ; la liste de chantiers passée au Planning est supposée être la
  liste complète de la base (97 chantiers), comme pour la Validation.

## Synthèse de fin de projet (17/12/2026)

Toutes les tâches sont en ligne : 0 (#798), 1 (#800), 2a (#803), 2b (#810),
3a (#816), 3b (#822), 4a (#825). La tâche 4b (ancien Bilan) est abandonnée :
François ne l'utilise plus. Aucune migration.

**Pour les conducteurs et le bureau**
- Validation fin de journée : la case « Argent produit · semaine » garde le
  total, avec dessous « dont nos équipes / dont sous-traitance ». Une case
  « Sous-traitance du jour » s'affiche à côté de l'argent produit par nos
  équipes, qui ne change pas.
- Planning semaine : même case semaine que la Validation ; une petite pastille
  « Sous-traitance » à côté du « Réel » du jour quand un sous-traitant a avancé.

**Pour la direction**
- Bilan (écran, bloc de l'accueil, PDF) : production totale inchangée, avec
  « dont nos équipes / dont sous-traitance » ; le « € produits / h » ne compte
  plus que nos équipes ; pastille « sous-traité » sur la ligne du chantier.
- Notification du lundi (synthèse de la semaine) : même séparation et € par
  heure de nos équipes.

**Chiffres avant / après (vraie base, 17/12/2026)**

| Période | Production (inchangée) | dont nos équipes | dont sous-traitance | € / h avant | € / h nos équipes |
|---|---:|---:|---:|---:|---:|
| S49 (Bilan) | 14 741,68 € | 14 741,68 € | — | 62,99 | 62,99 |
| S50 (Bilan) | 17 877,87 € | 17 877,87 € | — | 76,40 | 76,40 |
| S51 (Bilan) | 24 365,52 € | 10 590,12 € | 13 775,40 € | 129,01 | 56,07 |
| Décembre au 16/12 (Bilan) | 54 616,77 € | 40 841,37 € | 13 775,40 € | 91,27 | 68,25 |

Aucun chantier ne varie (production, heures, total au centime).

**Points en suspens**
- La marge de la période de S51 (+16 410 €, 67 %) compte la production de
  PROD'HOMME sans coût tant que les factures de NOVACAZA ne sont pas attribuées
  (règle de marge gardée par François).
- Le Planning n'affiche pas le samedi : l'avancement sous-traité d'un samedi
  n'apparaît que dans le total de la semaine.
- Montant inconnu : « X € + » dans le Planning, « X € * » dans la Validation
  (inchangé, noté).
- Premier envoi réel de la notification du lundi avec ce texte : 21/12/2026.

**Entrées ajoutées dans le journal des mises à jour**
- Validation fin de journée : l'argent produit par les sous-traitants apparaît à part dans le total de la semaine
- Validation fin de journée : une case « Sous-traitance du jour » à côté de l'argent produit par nos équipes
- Bilan de semaine : la production des sous-traitants à part, et le € par heure de nos équipes seulement
- PDF du Bilan et notification du lundi : la production des sous-traitants à part, le € par heure de nos équipes seulement
- Planning semaine : l'argent produit par les sous-traitants à part
