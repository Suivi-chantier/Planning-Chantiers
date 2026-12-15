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
| 1 | Mission en accès direct depuis le tableau CRM, fil d'Ariane CRM › Client › Mission (`CrmV2.jsx`, `FicheClientV2.jsx`) | en attente de François | contrôles verts | un clic sur une ligne Avancement ouvre la mission ; lien `?crm_client=…&mission=…` toujours valide | — |
| 2 | Fiche client 5 → 3 onglets, `ongletValide` redirige les anciens noms (`crmV2Vue.mjs`) | à faire | contrôles verts | anciens onglets → nouvel onglet (filet `verif-*`) | — |
| 3 | Panneau latéral pour Compléter / Demander / tuiles / activité (`FicheEnsemble.jsx`) | à faire | contrôles verts | plus aucun `onOnglet(...)` dans la Vue d'ensemble | — |
| 4 | Mission 9 → 5 onglets regroupés (`ficheDossierVue.mjs`, `FicheDossier.jsx`) | à faire | contrôles verts | les 9 blocs restent présents ; anciens noms redirigés | — |
| 5 | Entrée `journalMaj.js` + synthèse de fin | à faire | contrôles verts | entrée en langage métier | — |

## Journal des décisions

- 15/12/2026 — Matthieu : points gênants = mission trop profonde, trop
  d'onglets, boutons qui renvoient ailleurs. Méthode choisie : fichier projet.
- 15/12/2026 — Claude : brouillon rédigé, en attente de validation avant de
  démarrer la tâche 1.

## Comptes rendus

_Aucun pour l'instant._
