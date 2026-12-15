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
| 4 | Mission 9 → 5 onglets regroupés + **chemin d'étapes** (pastilles horizontales, étape en cours en évidence, clic = panneau d'étape) en tête de mission (`ficheDossierVue.mjs`, `FicheDossier.jsx`) | en cours | contrôles verts | les 9 blocs restent présents ; anciens noms redirigés | — |
| 5 | Entrée `journalMaj.js` + synthèse de fin | à faire | contrôles verts | entrée en langage métier | — |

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

