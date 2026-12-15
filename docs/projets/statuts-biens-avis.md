# Projet : statut d'un bien = l'avis du conseiller, avancement affiché à côté

Fichier rédigé par Claude le 15/12/2026 à partir des décisions de Matthieu,
prises en conversation le même jour, et validé par Matthieu le 15/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Le Stock de biens doit permettre de trier vite : quels biens valent le coup,
lesquels seulement si le prix baisse, lesquels écarter. Aujourd'hui (relevé du
15/12/2026, 122 biens) il y a 12 statuts, qui décrivent une étape du dossier
et pas un avis : 91 biens sont « À analyser », dont 61 ont pourtant déjà une
rentabilité calculée dans le Simulateur.

À la fin du projet :

- le statut d'un bien est **l'avis du conseiller**, en 4 valeurs :
  « À qualifier », « Intéressant », « À négocier », « Pas intéressant » ;
- **l'avancement** (pas encore visité, visite prévue, visité, proposé à un
  client, offre en préparation, offre envoyée, offre acceptée, offre refusée)
  s'affiche à côté du statut, **calculé automatiquement** à partir de ce qui
  est déjà saisi : rien à remplir en plus ;
- la liste se filtre par avis et par avancement.

## Règles et invariants

- **Le conseiller choisit l'avis.** L'application ne le change jamais seule :
  ni la visite terrain, ni le tableau de bord, ni le Simulateur.
- Sens des avis : « Intéressant » = rentable au prix affiché ; « À négocier »
  = rentable seulement si le prix baisse ; « Pas intéressant » = ne passe pas,
  même négocié ; « À qualifier » = personne ne s'est encore prononcé (un bien
  nouveau est « À qualifier », jamais un avis par défaut).
- **« Pas intéressant » reste visible** dans le Stock de biens (filtrable). Il
  n'est pas archivé automatiquement ; l'archivage reste un geste manuel.
- L'avancement ne se saisit pas : il se lit dans la date de visite, la visite
  terrain, les propositions aux clients et le statut de la carte « Offre
  d'achat ». Quand l'information manque, l'avancement le dit (« pas encore
  visité ») au lieu d'afficher une étape devinée.
- Transmission à Profero Rénovation : possible quand l'offre est
  « Acceptée » (carte « Offre d'achat »), à la place des anciens statuts
  « Offre acceptée » / « En cours d'acquisition ».
- Côté Rénovation, le bandeau « le bien a été abandonné côté Invest » (avec
  « Marquer perdu ») continue de s'afficher : avis « Pas intéressant », offre
  « Refusée » ou « Abandonnée », ou bien archivé.
- Aucun chiffre financier ne change (prix, travaux, rentabilité).

## Hors périmètre

- Les statuts des propositions aux clients et du portail client.
- Les étapes du Dossier Invest.
- Le contenu de la carte « Offre d'achat » (ses statuts restent les mêmes).

## Description des étapes

1. Nouveaux statuts et avancement visibles dans le Stock de biens et la fiche
   (liste, filtres, formulaire, carte), l'ancien statut d'un bien encore non
   repris étant traduit à l'affichage.
2. Le reste de l'application lit l'avis et l'avancement : tableau de bord
   (actions, score, alertes), suivi financier Invest (offres envoyées /
   acceptées), transmission à la Rénovation et bandeau d'abandon.
3. Reprise des 122 biens existants (avec sauvegarde), selon la correspondance
   validée par Matthieu.

## Validation automatique

Règle par défaut de `CLAUDE.md`. La reprise des biens existants (étape 3)
attend l'accord de Matthieu (arrêt obligatoire).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Module pur `statutBien.mjs` (4 avis, avancement calculé, traduction des anciens statuts) ; Stock de biens : liste avec avis + avancement, filtres avis / avancement, formulaire à 4 avis, carte, fiche ; la visite terrain n'écrit plus le statut ; `actionBien.mjs` (action selon avis + avancement), transmission à la Rénovation (offre « Acceptée ») et bandeau d'abandon | en ligne | contrôles verts | `verif-invest-statut-bien` vert ; vérifications tableau de bord (décision) et passerelles lots 2 à 4 vertes, adaptées ; un bien « Offre envoyée » non repris s'affiche « Intéressant · Offre envoyée » | Suivi-chantier/Planning-Chantiers#710 |
| 2 | Autres lecteurs : `tableauBord.mjs` (score, alertes), `Finance.jsx` (offres envoyées / acceptées), décisions du tableau de bord (n'écrivent plus le statut ; « Archiver » pose `archive_le`) | en ligne | contrôles verts | vérifications tableau de bord vertes, adaptées ; les compteurs d'offres du suivi financier lisent l'avancement | Suivi-chantier/Planning-Chantiers#714 |
| 3 | Reprise des biens existants : table de sauvegarde datée (avec `profero_collaborateurs_seulement`), réécriture du statut et, si vide, du statut de la carte « Offre d'achat » | en ligne | **accord de Matthieu** | comptes avant / après = prévus ; plus aucun ancien statut en base | (cette demande de fusion : migration et clôture) |

### Correspondance proposée pour la reprise (étape 3, relevé du 15/12/2026)

| Ancien statut | Biens | Nouvel avis | Statut de l'offre écrit (seulement si vide) |
|---|---|---|---|
| À analyser | 91 | À qualifier | — |
| Visité | 8 | À qualifier | — |
| Visite programmée | 2 | À qualifier | — |
| À relancer | 1 | À qualifier | — |
| Offre à faire | 3 | Intéressant | À préparer |
| Offre envoyée | 1 | Intéressant | Envoyée |
| Offre acceptée | 1 | Intéressant | Acceptée |
| En cours d'acquisition | 4 | Intéressant | Acceptée |
| Offre refusée | 4 | À qualifier | Refusée |
| Abandonné | 7 (dont 3 archivés) | Pas intéressant | — |

« Offre refusée » passe en « À qualifier » : un refus du vendeur ne dit pas si
le bien est intéressant ; le conseiller décide (nouvelle offre ou abandon).

## Journal des décisions

- 15/12/2026 — Matthieu refuse les 4 statuts d'étape proposés (À analyser,
  Visité, Offre en cours, Offre acceptée) : il veut un statut d'avis, du type
  « Intéressant / À négocier / Pas intéressant ».
- 15/12/2026 — Réponses de Matthieu : « Pas intéressant » reste visible ; le
  conseiller choisit l'avis ; l'avancement est affiché.
- 15/12/2026 — Claude ajoute « À qualifier » (bien sans avis) : sans lui, un
  bien nouveau porterait un avis que personne n'a donné.
- 15/12/2026 — Matthieu valide le projet tel quel (avis, avancement,
  transmission sur offre « Acceptée », correspondance de reprise) et demande
  de lancer l'étape 1. Mode projet.
- 15/12/2026 — Découpage revu avant de coder : `actionBien.mjs` et la
  transmission à la Rénovation passent de la tâche 2 à la tâche 1. Raison :
  dès que le formulaire propose les 4 avis, un conseiller peut passer un bien
  « Offre acceptée » en « Intéressant » ; sans la nouvelle règle, ce bien ne
  pourrait plus être transmis, et la vérification du tableau de bord exige une
  action pour chaque statut de la liste.
- 15/12/2026 — Tâche 1 : un contrôle a échoué après l'arrivée sur `main` du
  blocage des commerciaux (CRM 3b), dont la vérification exigeait que son
  entrée reste la première du Journal des MAJ. Correction : elle vérifie
  désormais que l'entrée est présente (même règle que la vérification des
  notifications Invest).
- 15/12/2026 — Choix faits pendant la tâche 1, signalés à Matthieu (sans
  réponse à ce jour, laissés tels quels) : textes des prochaines actions par
  avis ; la carte « Offre d'achat » vide se pré-remplit avec l'étape de
  l'ancien statut ; « Proposé à un client » passe avant « Visité » ; un bien
  à l'offre « Acceptée » passé en « Pas intéressant » reste transmissible et
  fait aussi apparaître le bandeau d'abandon côté Rénovation.
- 15/12/2026 — Tâche 2 : choix faits et signalés à Matthieu : « À qualifier »
  garde le même bonus de score que « Intéressant » (+12) ; une acquisition en
  cours compte comme offre acceptée (suivi financier : 1 → 5) ; « Archiver »
  depuis le tableau de bord pose `archive_le` sans toucher à l'avis ; les biens
  archivés sortent du tableau de bord ; les relances du matin ignorent les
  biens « Pas intéressant » et archivés ; un bien créé depuis le Sourcing
  arrive « À qualifier ».
- 15/12/2026 — Tâche 3 : ajout au périmètre de la valeur par défaut de la
  colonne `statut` (« À analyser » → « À qualifier »), repérée en tâche 2.
  Migration écrite et simulée dans une transaction annulée ; arrêt
  obligatoire (reprise de données) : accord de Matthieu demandé.
- 15/12/2026 — Réponse de Matthieu : « Oui, applique la reprise des 122
  biens ». Comptes vérifiés juste avant (122 biens, 12 cartes offre,
  identiques à la simulation), migration appliquée (version enregistrée
  20261215172529 ; fichier renommé en conséquence).

## Comptes rendus

### Tâche 1 — en ligne le 15/12/2026 (Suivi-chantier/Planning-Chantiers#710)

- Stock de biens : le statut affiché est l'avis (À qualifier, Intéressant, À
  négocier, Pas intéressant), avec l'avancement calculé en dessous ; filtres
  par avis et par avancement ; formulaire, fiche, carte et comparateur passés
  aux avis. Les biens non repris affichent la traduction de leur ancien
  statut ; rien n'est réécrit en base tant qu'un conseiller n'enregistre pas
  le formulaire du bien.
- La visite terrain n'écrit plus le statut.
- Prochaine action proposée selon l'avis et l'avancement (`actionBien.mjs`).
- Transmission à la Rénovation : offre « Acceptée » (carte « Offre
  d'achat »), ou ancien statut « Offre acceptée » / « En cours
  d'acquisition ». Bandeau d'abandon : avis « Pas intéressant », offre
  refusée ou abandonnée, ou bien archivé ; la tâche planifiée des abandons
  lit aussi le statut de l'offre.
- Aucune migration, aucun chiffre financier touché.
- Vérifications : 18 contrôles verts ; déploiement terminé, l'application
  s'ouvre (page de connexion, aucune erreur).


### Tâche 2 — en ligne le 15/12/2026 (Suivi-chantier/Planning-Chantiers#714)

- Tableau de bord Invest : avis + avancement par bien, score et alertes selon
  l'avis et l'avancement, biens archivés retirés ; un bien sans avis est
  signalé « Avis non donné : à qualifier ». Les décisions n'écrivent plus le
  statut ; « Archiver » archive le bien.
- Suivi financier Invest : offres comptées par l'avancement
  (`compterOffresBiens`, même module que le Stock de biens).
- Sourcing : un bien créé arrive « À qualifier ». Relances du matin : biens
  « Pas intéressant » et archivés ignorés.
- Avant / après sur les vrais biens (requête en lecture, 122 biens) :

| Chiffre | Avant | Après |
|---|---|---|
| Offres envoyées | 1 | 1 |
| Offres acceptées | 1 | 5 |
| Taux offre → acceptée | 50 % | 83 % |
| Offres actives | 92 | 92 |
| Montant des offres actives | 10 074 464 € | 10 074 464 € |
| Biens abandonnés | 11 | 11 |
| Biens au tableau de bord | 122 | 119 |
| Alertes « Action à prévoir » | 99 | 112 |
| Alertes « Offre en cours » | 5 | 4 |

  CA et honoraires prévus inchangés. Aucun chantier Rénovation touché.
- 17 contrôles verts ; déploiement terminé, l'application s'ouvre.

### Tâche 3 — en attente de Matthieu (reprise de données)

Migration `supabase/migrations/20261215180000_invest_biens_statut_avis.sql`,
NON appliquée. Simulée le 15/12/2026 dans une transaction annulée (vérifié
après coup : aucune table de sauvegarde, aucun bien modifié, valeur par défaut
inchangée). Résultat de la simulation sur les vrais biens :

| Ancien statut | Biens | Nouvel avis | Carte « Offre d'achat » écrite |
|---|---|---|---|
| À analyser | 91 | À qualifier | — |
| Visité | 8 | À qualifier | — |
| Visite programmée | 2 | À qualifier | — |
| À relancer | 1 | À qualifier | — |
| Offre refusée | 4 | À qualifier | Refusée (4) |
| Offre à faire | 3 | Intéressant | À préparer (3) |
| Offre envoyée | 1 | Intéressant | Envoyée (1) |
| Offre acceptée | 1 | Intéressant | Acceptée (1) |
| En cours d'acquisition | 4 | Intéressant | Acceptée (3 ; la 4e l'était déjà) |
| Abandonné (dont 3 archivés) | 7 | Pas intéressant | — |

122 biens réécrits, 12 cartes offre complétées, sauvegarde
`sauvegarde_20261215_invest_biens_statut` (122 lignes, policy
`profero_collaborateurs_seulement`), valeur par défaut « À qualifier ». Aucun
déclencheur sur les mises à jour de `invest_biens`. Retour arrière écrit en
tête de la migration. Si un conseiller enregistre un bien d'ici
l'application, les comptes attendus seront recalculés avant de l'appliquer.

Question à Matthieu : « J'applique la reprise des 122 biens ? » — réponse :
oui (15/12/2026).

**Appliquée le 15/12/2026** (version 20261215172529). Contrôle après coup sur
la base : 122 biens repris, exactement selon le tableau ci-dessus ; 12 cartes
« Offre d'achat » complétées ; 122 lignes dans
`sauvegarde_20261215_invest_biens_statut` (policy
`profero_collaborateurs_seulement` présente) ; valeur par défaut
« À qualifier » ; plus aucun ancien statut en base. L'application s'ouvre.
Aucun chiffre financier réécrit (prix, travaux, rentabilité, offres : seuls
le statut et l'étape de la carte offre changent).

## Synthèse du projet — terminé le 15/12/2026

**Ce qui a changé**

- Pour les conseillers et commerciaux Invest : le statut d'un bien est leur
  avis (À qualifier, Intéressant, À négocier, Pas intéressant), choisi à la
  main ; l'application ne le change plus seule (ni la visite terrain, ni le
  tableau de bord). L'avancement (pas encore visité → offre acceptée)
  s'affiche à côté, calculé à partir de ce qui est déjà saisi. Filtres par
  avis et par avancement dans le Stock de biens.
- Pour la direction : tableau de bord Invest et suivi financier lisent l'avis
  et l'avancement ; une acquisition en cours compte comme offre acceptée ;
  les biens archivés sortent du tableau de bord ; un bien sans avis est
  signalé.
- Côté Rénovation : un bien se transmet quand son offre est « Acceptée »
  (carte « Offre d'achat ») ; le bandeau « abandonné côté Invest » suit
  l'avis « Pas intéressant », l'offre refusée / abandonnée ou l'archivage.

**Chiffres avant / après (vrais biens)** : 12 statuts → 4 avis ; 122 biens
repris (102 + 4 « À qualifier », 9 « Intéressant », 7 « Pas intéressant ») ;
offres acceptées au suivi financier 1 → 5, taux 50 % → 83 % ; montant des
offres actives inchangé (10 074 464 €) ; CA et honoraires prévus inchangés.

**Points en suspens** : les biens « À qualifier » (106) attendent l'avis des
conseillers ; les choix signalés en cours de route (textes d'actions, ordre
de l'avancement, cas « Pas intéressant » avec offre acceptée) restent tels
quels faute de retour contraire.

**Entrées du Journal des MAJ** (`src/Renovation/journalMaj.js`, 15/12/2026) :
« Stock de biens : le statut devient l'avis du conseiller, l'avancement
s'affiche tout seul » ; « Tableau de bord et suivi financier Invest : l'avis
et l'avancement des biens remplacent les anciens statuts » ; « Stock de
biens : les biens existants sont passés aux nouveaux avis ».