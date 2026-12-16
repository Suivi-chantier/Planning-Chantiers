# Projet : Simplification de la page CRM Clients

Demande de Matthieu du 15/12/2026 : « Simplifier la page CRM client. Trop de
redirections. » Points retenus : mission trop profonde, trop d'onglets, boutons
qui renvoient ailleurs. Les sorties vers d'autres pages (Prospection,
Préparation du lancement) ne sont pas visées.

> **Brouillon proposé par Claude, à valider.** Les sections de François
> ci-dessous ont été pré-remplies à partir de la demande ; elles ne font foi
> qu'une fois validées (ou corrigées) par François / Matthieu.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Aujourd'hui, pour travailler sur une mission, un conseiller passe par quatre
niveaux : tableau CRM → fiche client (5 onglets) → onglet Missions → mission
(9 onglets de plus) → panneau de l'étape. La vue d'ensemble du client renvoie
en plus sans cesse vers d'autres onglets (Patrimoine, Documents, Missions,
Activité).

Objectif : **arriver au travail en un clic, et le faire sur place.**

- Un clic sur un dossier dans le tableau CRM ouvre directement la mission.
- Moins d'onglets : 3 sur la fiche client, 5 sur la mission.
- Les boutons « Compléter », « Demander », « Voir toute l'activité » et les
  tuiles agissent sur place (panneau qui s'ouvre sur le côté) au lieu de
  changer d'onglet.

## Règles et invariants

- Aucune donnée modifiée, aucune migration, aucun calcul changé : c'est de la
  présentation. Les chiffres affichés restent identiques.
- Aucun droit d'accès modifié (`src/access.js`, policies, rôles).
- Les liens existants continuent de fonctionner : notifications, tableau de
  bord, lien direct `?crm_client=`, anciens noms d'onglets (« structuration »,
  « documents », « patrimoine »…) — ils mènent au nouvel emplacement.
- Rien n'est supprimé de l'écran : chaque bloc d'aujourd'hui reste accessible,
  seulement regroupé ou ouvert sur place.
- Une impossibilité reste visible (lecture impossible ≠ 0).

## Hors périmètre

- Les trois vues du tableau CRM (Avancement, Synthèse, Actions & planning) et
  leurs filtres.
- Le contenu des étapes et du panneau d'étape.
- Le portail client (`/espace-client`).
- Les liens qui quittent la page (« Ouvrir dans Prospection », « Préparation du
  lancement »).

## Description des étapes

1. **Mission en accès direct.** Depuis le tableau CRM (Avancement, Actions &
   planning), un clic sur un dossier ouvre la mission en pleine page, avec un
   fil d'Ariane « CRM › Client › Mission » : un clic ramène au client ou au
   tableau. Plus de mission « rangée » à l'intérieur de l'onglet Missions.
2. **Fiche client en 3 onglets.** « Suivi » (vue d'ensemble + liste des
   missions), « Patrimoine & documents », « Activité ».
3. **Actions sur place dans le Suivi.** « Compléter » (patrimoine),
   « Demander » (pièces), les tuiles État du dossier et « Voir toute
   l'activité » ouvrent un panneau latéral au lieu de changer d'onglet.
4. **Mission en 5 onglets.** Vue d'ensemble · Préparation (projet, situation
   patrimoniale, documents) · Étude (analyse, stratégie) · Recherche
   (opportunités) · Achat (financement, acquisition).
5. **Journal des mises à jour** et filet de vérification (nombre d'onglets,
   anciens liens redirigés).

## Validation automatique

Règle par défaut de `CLAUDE.md` : mise en ligne seule si tous les contrôles
GitHub sont verts. Aucune migration attendue.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Mission en accès direct depuis le tableau CRM, fil d'Ariane CRM › Client › Mission (`CrmV2.jsx`, `FicheClientV2.jsx`) | en ligne | contrôles verts | un clic sur une ligne Avancement / Planning ouvre la mission ; liens `?crm_client=…` et notifications toujours valides | n° 717 — en ligne |
| 2 | Fiche client en 3 onglets (Suivi · Patrimoine & documents · Activité) + **bandeau clés façon Salesforce** : statut, conseiller, téléphone et e-mail cliquables, budget, étape en cours, prochaine action + échéance ; boutons rapides Appeler · E-mail · Note · Nouvelle mission. Anciens noms d'onglets redirigés (`ongletValide`) | en ligne | contrôles verts | filet `verif-*` : 3 onglets, anciens noms → nouvel onglet, coordonnées en `tel:` / `mailto:` | n° 721 — en ligne |
| 3 | **Colonne de droite permanente « À faire & activité »** (saisie rapide de note / appel / RDV, prochaines actions, fil récent) + Compléter / Demander / tuiles ouverts en panneau sur place (`FicheEnsemble.jsx`) | en ligne | contrôles verts | plus aucun `onOnglet(...)` dans la vue Suivi | n° 723 — en ligne |
| 4 | Mission 9 → 5 onglets regroupés + **chemin d'étapes** (pastilles horizontales, étape en cours en évidence, clic = panneau d'étape) en tête de mission (`ficheDossierVue.mjs`, `FicheDossier.jsx`) | en ligne | contrôles verts | les 9 blocs restent présents ; anciens noms redirigés | n° 724 — en ligne |
| 5 | Entrée `journalMaj.js` + synthèse de fin | en ligne | contrôles verts | entrée en langage métier | n° 725 — en ligne |
| 6 | Écran mission : un clic sur une étape du chemin ouvre une **sous-section dépliée sous le chemin** (statut, balle, prochaine action, informations clés de l'étape, boutons pour agir) au lieu de changer d'onglet ou de page ; second clic = refermer | en ligne | contrôles verts | plus aucun clic du chemin ne change d'onglet ; chaque étape a son contenu déplié | n° 733 — en ligne |
| 7 | Vue d'ensemble de la mission allégée : suppression de la grille « Avancement » (doublon du chemin), regroupement des blocs Projet / Recherche / État du dossier qui répètent le chemin ; garder « À faire maintenant » et les alertes | en ligne | contrôles verts | un seul affichage de l'avancement ; aucune information perdue | n° 735 — en ligne |
| 8 | Vue « Avancement » du tableau CRM simplifiée : une ligne lisible par dossier (client, mission, barre de progression compacte avec l'étape en cours nommée, qui a la main, prochaine action + échéance, alerte) au lieu des 11 colonnes ; un clic sur la ligne déplie sous elle le chemin de la mission et l'étape choisie s'ouvre sur place (plus de panneau latéral) ; « Ouvrir la mission » pour la pleine page | en ligne | contrôles verts | plus de grille à 11 colonnes ; plus de panneau latéral depuis l'Avancement ; mêmes données (même service) | n° 746 — en ligne |
| 9 | **Fiche client d'abord** : depuis le tableau CRM (Avancement, Synthèse, Actions & planning), un clic sur un dossier ouvre la fiche client (Suivi) avec la mission concernée mise en avant, au lieu de la mission ; dans la fiche client, chaque mission se lit sur place (carte dépliable : chemin d'étapes + étape en cours ouverte), « Voir la mission complète » pour la pleine page (fil CRM › Client › Mission) | en ligne | contrôles verts | aucun clic du tableau n'ouvre directement la mission ; mission lisible et dépliable depuis la fiche client | n° 753 — en ligne |

## Journal des décisions

- 15/12/2026 — Matthieu : points gênants = mission trop profonde, trop
  d'onglets, boutons qui renvoient ailleurs. Méthode choisie : fichier projet.
- 15/12/2026 — Claude : brouillon rédigé, en attente de validation avant de
  démarrer la tâche 1.
- 15/12/2026 — Matthieu : plan validé, « mène les 5 étapes ». Consigne ajoutée :
  penser comme un commercial qui doit tout avoir à portée de main en visuel
  rapide, à la manière de Salesforce ; le CRM doit être intuitif et donner
  envie aux collaborateurs de l'utiliser.
- 15/12/2026 — Claude : plan enrichi en conséquence, sans changer l'objectif
  (« arriver au travail en un clic, et le faire sur place ») : tâche 2 reçoit
  un bandeau clés (équivalent des « highlights » Salesforce), tâche 3 devient
  une colonne de droite permanente (équivalent du panneau activité Salesforce),
  tâche 4 reçoit un chemin d'étapes (équivalent du « path » Salesforce).
- 15/12/2026 — La fusion automatique a été bloquée par le mode automatique
  de la session ; Matthieu a donné son accord écrit : « tu as mon accord pour
  fusionner chaque étape ». Chaque tâche est donc fusionnée dès que ses
  contrôles sont verts.
- 15/12/2026 — La remise à zéro forcée de la branche de travail étant
  refusée, chaque tâche suivante part d'une nouvelle branche créée depuis main.
- 15/12/2026 — Tâche 4 : les missions Offre 2 (24 des 26 missions en base)
  avaient leurs propres 7 onglets ; ramenées aussi à 5 avec des noms adaptés
  à l'offre (Vue d'ensemble · Projet · Recherche & biens · Achat · Travaux &
  transmission). « Recherche & biens » est gardé car l'aide du « Prêt au
  lancement » le cite déjà. Le filet sur le nombre d'onglets prévu en tâche 5
  est déjà couvert par les filets des tâches 2 et 4 : la tâche 5 se limite au
  journal des mises à jour et à la synthèse.
- 16/12/2026 — Matthieu : « l'étape du bandeau doit suivre le chemin pour
  l'Offre 3 » : fait hors tâches (n° 731, en ligne). Pour INV-2026-0023 le
  bandeau affiche « Analyse », pour INV-2026-0025 « Recherche » (valeurs
  issues des étapes réelles en base).
- 16/12/2026 — Matthieu (capture de l'écran mission à l'appui) : un clic sur
  une étape ne doit pas emmener ailleurs, une sous-section doit s'ouvrir ;
  les sections de l'avancement sont à revoir ; penser comme un conseiller qui
  a besoin de simplification. Projet rouvert avec les tâches 6 et 7, validées
  par Matthieu (« mène les deux étapes »). Même objectif : « arriver au
  travail en un clic, et le faire sur place ».
- 16/12/2026 — Claude : tâche 7 élargie, sans changer l'objectif : les
  autres entrées vers une étape (« À faire maintenant », « Définir la
  prochaine action », phases de l'offre…) ouvrent aussi l'étape sur place
  sous le chemin au lieu du panneau latéral, pour un seul geste partout.
  L'entrée du journal des mises à jour couvre les tâches 6 et 7.
- 16/12/2026 — Matthieu : « change aussi les boutons Ouvrir de l'Offre 3 ».
  Fait hors tâches : « Ouvrir » Projet et Situation patrimoniale de la vue
  d'ensemble Offre 3 déplient l'étape Collecte sur place. Le point en suspens
  de la tâche 7 est levé.
- 16/12/2026 — Matthieu : « simplifie aussi la vue Avancement du tableau
  CRM ». Tâche 8 ajoutée, même objectif et même geste que l'écran mission
  (une étape s'ouvre sur place, sous la ligne).
- 16/12/2026 — Matthieu : « La fiche client doit être accessible plus tôt
  dans le processus. Là nous avons la mission puis la fiche client ; c'est
  l'inverse qui doit être vrai : la fiche client, qui ensuite nous laisse
  lire une mission et son détail. » Revient sur l'accès direct à la mission
  de la tâche 1 (le fil d'Ariane et la mission pleine page restent). Tâche 9
  ajoutée.

## Comptes rendus

### Tâche 1 — Mission en accès direct (en ligne, n° 717, 15/12/2026)

- Dans les vues Avancement et Actions & planning, un clic sur un dossier ouvre
  directement la mission en pleine page.
- Fil d'Ariane « CRM › Client › Mission » : retour en un clic au tableau ou à
  la fiche client. Même écran depuis la fiche client et pour l'étude
  patrimoniale.
- Anciens liens (tableau de bord, notifications, `?crm_client=`, ancien onglet
  « structuration ») conservés.
- Contrôles : 18/18 verts. Déploiement Vercel réussi, l'application répond.
- Aucune donnée, aucun droit, aucune migration touchés. Pas de chiffre
  financier concerné.

### Tâche 2 — Fiche client en 3 onglets + bandeau clés (en ligne, n° 721, 15/12/2026)

- Fiche client : Suivi (vue d'ensemble + liste des missions) · Patrimoine &
  documents · Activité. Tous les anciens noms d'onglets redirigent vers le
  bon onglet et le bon bloc (ex. « documents » → Patrimoine & documents, bloc
  Documents).
- Bandeau clés en tête : téléphone et e-mail cliquables, budget, étape en
  cours, prochaine action + échéance (rouge si en retard). Donnée absente :
  « Non renseigné » ; lecture impossible : « Missions illisibles ».
- Boutons rapides : Nouvelle mission · Note · Appeler · E-mail (grisés avec
  explication si la coordonnée manque).
- Valeurs relues des calculs existants, aucun recalcul. Aucune donnée, aucun
  droit, aucune migration. Pas de chiffre financier concerné.
- Contrôles : 18/18 verts. Déploiement Vercel réussi, l'application répond.
- Reste pour la tâche 3 : les missions en cours apparaissent deux fois dans le
  Suivi (cartes en haut + liste) ; « Note » bascule encore sur Activité.

### Tâche 3 — Colonne « À faire & activité » + actions sur place (en ligne, n° 723, 15/12/2026)

- Colonne de droite permanente (onglets Suivi et Patrimoine & documents) :
  saisie rapide (Note, Appel, Rendez-vous, Relance, Document, Autre — même
  écriture que l'onglet Activité), prochaine action, À faire maintenant,
  activité récente avec « Tout voir » sur place. Passe sous le contenu sous
  1100 px.
- « ＋ Note » place le curseur dans la saisie rapide, sans changer d'onglet.
- « Compléter », « Demander », tuiles Patrimoine / Documents : panneau
  latéral sur place (Fermer, Échap ou clic à côté), fiche relue à la
  fermeture.
- Missions en cours affichées une seule fois, en cartes ; préconisations et
  missions terminées repliées dessous.
- Aucune donnée, aucun droit, aucune migration, aucun calcul modifié.
- Contrôles : 18/18 verts. Déploiement Vercel réussi, l'application répond.

### Tâche 4 — Mission en 5 onglets + chemin d'étapes (en ligne, n° 724, 15/12/2026)

- Mission Offre 3 et autres : Vue d'ensemble · Préparation (projet,
  situation, documents) · Étude (analyse, stratégie) · Recherche
  (opportunités) · Achat (financement, acquisition).
- Mission Offre 2 (7 → 5) : Vue d'ensemble · Projet · Recherche & biens ·
  Achat (offre & acquisition, financement) · Travaux & transmission.
- Tous les blocs restent, empilés avec titre et ancre ; les anciens liens
  ouvrent le bon onglet et défilent jusqu'au bon bloc.
- Chemin d'étapes en tête : fait = vert, en cours = bleu marque, bloqué =
  rouge, à venir = gris ; clic = panneau de l'étape. Remplace l'ancienne
  frise Offre 2 et la grille des 11 étapes (pas de doublon). Phases et jalons
  de l'offre repliés sous « Phases et jalons de l'offre ».
- Même étape en cours que le bandeau client (même fonction). Exception déjà
  existante : pour les 2 missions Offre 3, le bandeau lit l'avancement de
  l'étude patrimoniale.
- En-tête allégé : le nom du client n'est plus répété.
- Aucune donnée, aucun droit, aucune migration, aucun calcul modifié.
- Contrôles : 18/18 verts. Déploiement Vercel réussi, l'application répond.

### Tâche 5 — Journal des mises à jour (en ligne, n° 725, 15/12/2026)

- Entrée ajoutée dans `src/Renovation/journalMaj.js` : « CRM Clients
  simplifié : tout le suivi d'un client à portée de main » (page CRM
  Clients, 15/12/2026).
- Contrôles : 17/17 verts (le contrôle du regroupement des vérifications ne
  se lance que si les workflows changent). Déploiement réussi, l'application
  répond.

## Synthèse du projet (15/12/2026) — Projet terminé

**Pour les commerciaux / conseillers Invest**
- Une mission s'ouvre en un clic depuis le tableau CRM (avant : 4 niveaux —
  tableau, fiche client, onglet Missions, mission).
- Fiche client : 5 → 3 onglets, bandeau clés (coordonnées cliquables,
  budget, étape, prochaine action), boutons Appeler · E-mail · Note ·
  Nouvelle mission.
- Colonne « À faire & activité » toujours visible : on note un appel ou un
  rendez-vous sans changer d'écran.
- Compléter / Demander s'ouvrent sur place, dans un panneau latéral.
- Mission : 9 → 5 onglets (Offre 2 : 7 → 5), chemin d'étapes cliquable en
  tête.

**Pour les conducteurs et les ouvriers** : rien ne change (CRM Invest
uniquement).

**Pour la direction** : un CRM plus direct, pensé pour être ouvert tous les
jours ; aucun chiffre ni calcul modifié, aucune donnée, aucun droit, aucune
migration.

**Points en suspens**
- Pour les 2 missions Offre 3, le bandeau client suit l'avancement de l'étude
  patrimoniale alors que le chemin de la mission suit ses 11 étapes : l'étape
  affichée peut différer (comportement antérieur, conservé).
- Les anciens liens ont été vérifiés par des contrôles automatiques sur le
  code, pas encore par un parcours réel dans l'application.

**Journal des mises à jour** : 1 entrée (« CRM Clients simplifié : tout le
suivi d'un client à portée de main »).

### Tâche 6 — Étape dépliée sur place (en ligne, n° 733, 16/12/2026)

- Un clic sur une étape du chemin (et sur une carte de la grille Avancement)
  ouvre une sous-section sous le chemin : statut, balle, prochaine action et
  échéance (rouge si dépassée), blocage, gestes de l'étape (même panneau
  qu'avant, affiché sur place), informations clés de l'étape. Second clic ou
  « Fermer » pour refermer ; une seule ouverte à la fois.
- Offre, Travaux, Transmission (sans étape de parcours) : leurs informations
  s'affichent au lieu de changer d'onglet. Étape absente : « Étape absente ».
- Aucune donnée, aucun droit, aucune migration, aucun calcul modifié.
- Contrôles : 18/18 verts. Déploiement réussi, l'application répond.

### Tâche 7 — Vue d'ensemble de la mission allégée (en ligne, n° 735, 16/12/2026)

- Grille « Avancement » supprimée : le chemin d'étapes est le seul affichage
  de l'avancement (résumé de chaque jalon dans l'étape ouverte).
- Vue d'ensemble : À faire maintenant · Points d'attention (Patrimoine,
  Documents, Financement, Acquisition + alertes) · En bref (objectif, budget,
  zone, bien retenu et prix) · Activité récente.
- Tous les boutons menant à une étape l'ouvrent sur place sous le chemin
  (« À faire maintenant », « Définir la prochaine action » avec le formulaire
  déjà ouvert, tuiles, « Voir » des alertes, analyse, opportunités, phases de
  l'offre). Plus de panneau latéral dans la mission ; « Voir le patrimoine » et
  « Voir les documents » ouvrent la fiche du client.
- Conflit avec une autre entrée du journal publiée entre-temps : les deux
  entrées conservées.
- Contrôles : 18/18 verts. Déploiement réussi, l'application répond.
- Reste : sur les 2 missions Offre 3, les « Ouvrir » des cartes Projet et
  Situation patrimoniale mènent au bloc complet (édition) sur la même page.

## Synthèse complémentaire (16/12/2026) — Projet terminé

- Écran mission : un clic sur une étape ouvre son détail sur place ; aucun
  bouton de la mission ne change plus d'onglet ni n'ouvre de panneau latéral.
- Avancement affiché une seule fois (chemin d'étapes), vue d'ensemble en 4
  blocs.
- Bandeau client aligné sur le chemin pour l'Offre 3.
- Aucune donnée, aucun droit, aucune migration, aucun calcul modifié.
- Journal des mises à jour : 2 nouvelles entrées (bandeau Offre 3 ; mission
  plus simple, chaque étape s'ouvre sur place).

### Hors tâches — Offre 3 (16/12/2026)

- n° 731 : l'étape du bandeau client suit le chemin de la mission (Offre 3).
- n° 738 : « Ouvrir » Projet et Situation patrimoniale (vue d'ensemble Offre 3)
  déplie l'étape Collecte sur place.

### Tâche 8 — Vue Avancement du tableau CRM simplifiée (en ligne, n° 746, 16/12/2026)

- Une ligne par dossier : client, référence · offre · conseiller ; barre de
  progression compacte avec l'étape en cours nommée et « x/y étapes » ; qui a
  la main, prochaine action, échéance (rouge dépassée, orange aujourd'hui),
  alerte. Plus de grille à 11 colonnes ni de titres verticaux.
- Clic sur la ligne : dépliée sur place (une seule à la fois) avec le chemin
  de la mission et l'étape en cours ouverte (mêmes boutons que la mission).
  Plus de panneau latéral ; « Ouvrir la mission » est la seule navigation.
- Choix : pour l'Offre 2, la barre suit les 11 étapes du parcours (les 8
  jalons demandent des données que le tableau ne lit pas : pas de calcul en
  double).
- Filtres, tuiles, compteurs, tri inchangés. Aucune donnée, aucun droit,
  aucune migration, aucun calcul.
- Contrôles : 18/18 verts. Déploiement réussi, l'application répond.

### Tâche 9 — Fiche client d'abord (en ligne, n° 753, 16/12/2026)

- Avant : tableau → mission pleine page → fil d'Ariane → fiche client.
- Après : tableau → fiche client (Suivi), mission cliquée dépliée d'office →
  « Voir la mission complète » seulement si besoin.
- Dans la fiche, une carte de mission se déplie (clic ou « Lire la
  mission ») : chemin d'étapes cliquable + étape en cours ouverte ; une seule
  à la fois. Même composant que la ligne dépliée de l'Avancement
  (`MissionSurPlace.jsx`), sans copie.
- Notification ou lien sur une action : fiche client avec la mission de
  l'action dépliée ; mission introuvable signalée à l'écran.
- Avancement : « Ouvrir la mission » devient « Ouvrir la fiche client ».
- Aucune donnée, aucun droit, aucune migration, aucun calcul.
- Contrôles : 18/18 verts. Déploiement réussi, l'application répond.

