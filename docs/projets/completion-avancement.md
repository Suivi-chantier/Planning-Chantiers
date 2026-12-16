# Projet : Compléter l'avancement d'un dossier en un geste

Demande de Matthieu du 16/12/2026 : « Je veux que l'on travaille sur la
complétion de l'avancement d'un dossier. J'ai voulu mettre à jour les données
dans le CRM client mais cela n'est pas intuitif du tout. » Plan en 4 étapes
proposé par Claude et validé par Matthieu le 16/12/2026 (« Oui, lance le projet
en 4 étapes »).

> Les sections de François ci-dessous ont été rédigées par Claude à partir de
> la demande et du plan validé par Matthieu le 16/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Aujourd'hui, mettre à jour une étape de mission depuis le CRM Clients demande
un bouton par information : jusqu'à 7 boutons sur une étape en cours
(Mettre en attente, Bloquer, Terminer, Non applicable, Changer la balle,
Prochaine action, Échéance), chacun avec son petit formulaire qui n'enregistre
qu'une chose. Faire le point après un appel = 3 allers-retours. Les tâches de
l'étape s'affichent sans pouvoir être cochées, terminer une étape ne propose
pas la suivante, et la fiche client garde d'anciens champs (étape, prochaine
action, date) qui ne suivent pas les étapes de la mission.

Objectif : **un conseiller fait le point d'un dossier en un seul geste, sur
place, avec ses mots.**

- Un formulaire « Faire le point » : où en est l'étape, qui doit agir,
  prochaine action et pour quand, ce qui a été fait (tâches cochées), une
  note — un seul « Enregistrer ».
- Terminer une étape propose de démarrer la suivante dans la foulée.
- Une seule réponse à « où en est ce client » : celle des étapes de la mission.

## Règles et invariants

- Rien n'avance sans geste d'un conseiller : la proposition de démarrer
  l'étape suivante est un choix explicite, jamais automatique.
- Les règles de pilotage de la base (`invest_etapes_regles_pilotage`,
  enchaînements de statuts autorisés) restent la référence : le formulaire
  n'écrit que ce qu'elles acceptent, et un refus s'affiche tel quel.
- Mêmes écritures que les gestes actuels (mêmes colonnes de
  `invest_dossier_etapes`, motif ajouté au commentaire sans écraser, tâches
  passées faites ou « non concerné », jamais supprimées). Le journal de
  l'étape continue de tout tracer.
- Aucun droit d'accès modifié, aucune fonction SECURITY DEFINER nouvelle.
- Une impossibilité reste visible : une écriture refusée ou à moitié faite
  (étape terminée mais suivante non démarrée) est dite clairement.
- Aucune donnée existante réécrite sans accord : si l'étape 4 demande de
  reprendre les anciens champs de la fiche client, on s'arrête et on demande.
- Les gestes rares (Non applicable, Rouvrir, Confirmer la reprise) restent
  accessibles.

## Hors périmètre

- Le contenu et l'ordre des étapes du parcours, les tâches modèles.
- Le portail client (`/espace-client`).
- La nouvelle disposition en cartes du tableau CRM (maquettes du 16/12/2026,
  décision de Matthieu en attente).
- Les missions Rénovation / opérations travaux (étapes liées à une opération).

## Description des étapes

1. **« Faire le point » en un seul formulaire.** Dans la ligne dépliée du
   tableau CRM, sur la fiche client et dans la mission, l'étape ouverte
   propose un bouton principal « Faire le point » : où en est l'étape
   (En cours · On attend quelqu'un · Bloquée · Terminée), qui doit agir,
   prochaine action, pour quand, note. Un seul « Enregistrer ». Mots du
   conseiller à la place de « balle ». Les gestes rares restent dans
   « Autres actions ».
2. **Tâches cochables sur place.** Dans l'étape ouverte et dans « Faire le
   point », les tâches de l'étape se cochent (faite) ou passent « non
   concerné » sans quitter l'écran.
3. **Terminer et démarrer la suivante.** Quand l'étape est déclarée
   « Terminée », le formulaire propose de démarrer l'étape suivante (qui
   agit, prochaine action, pour quand). Si la seconde écriture échoue, on le
   dit.
4. **Une seule source pour « où en est le client ».** La fiche client et le
   bandeau lisent l'étape, la prochaine action et l'échéance dans les étapes
   de la mission ; les anciens champs de la fiche ne sont plus présentés
   comme l'avancement. Si des valeurs anciennes doivent être reprises dans
   les étapes : arrêt et question à Matthieu.

## Validation automatique

Règle par défaut de `CLAUDE.md` : mise en ligne seule si tous les contrôles
GitHub sont verts (accord de Matthieu pour fusionner chaque étape). Aucune
migration attendue ; toute reprise de données appliquée pour de vrai = arrêt.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | « Faire le point » : formulaire unique (statut, qui agit, prochaine action, échéance, note) dans le panneau d'étape partagé ; gestes rares dans « Autres actions » ; vocabulaire conseiller | en ligne | contrôles verts | `verif-crm-faire-le-point` : un seul Enregistrer écrit statut + balle + action + échéance en une mise à jour ; transitions refusées non proposées ; module pur testé | #758 |
| 2 | Tâches de l'étape cochables sur place (faite / non concerné / rouvrir), dans le panneau et dans « Faire le point » | en ligne | contrôles verts | `verif-crm-taches-sur-place` : mêmes écritures que la mission complète, aucune suppression | #763 |
| 3 | « Terminée » propose de démarrer l'étape suivante (choix explicite) ; échec de la seconde écriture affiché | en ligne | contrôles verts | `verif-crm-terminer-suivante` : suivante = prochaine étape « à venir » du parcours ; jamais sans choix | #765 |
| 4 | Fiche client et bandeau lisent l'avancement dans les étapes de mission ; anciens champs plus présentés comme avancement ; mesure des écarts sur la base ; journal des mises à jour | en ligne | contrôles verts ; arrêt si reprise de données | `verif-crm-avancement-source-unique` + tableau des écarts sur les vrais dossiers | #768 |

## Journal des décisions

- 16/12/2026 — Projet lancé sur accord de Matthieu (« Oui, lance le projet en
  4 étapes »). Accord déjà donné de fusionner chaque étape une fois les
  contrôles verts.
- 16/12/2026 — Constat de départ vérifié dans le code : `PanneauEtape`
  (`src/Invest/dossiers/DossierInvestCard.jsx`) propose un bouton par geste
  (`GESTES`, `src/Invest/dossiers/transitions.mjs`), chaque geste écrit une
  seule chose ; la liste des tâches y est en lecture seule. Exemple réel :
  LANDAIS Jules (INV-2026-0014) a « 6 Offre d'achat » dans la fiche client et
  l'étape « Acquisition » en cours dans sa mission.
- 16/12/2026 — Choix : « Terminer et démarrer la suivante » = deux mises à
  jour successives depuis l'application, pas de fonction serveur nouvelle
  (une fonction SECURITY DEFINER serait un arrêt obligatoire). L'échec de la
  seconde est affiché.

- 16/12/2026 — Tâche 4 : aucune reprise de données faite. 5 anciennes
  informations de fiche client pourraient être recopiées dans les étapes
  (voir compte rendu tâche 4) ; toutes datées de juillet à septembre 2026,
  donc probablement périmées. Recommandation de Claude : ne pas les reprendre,
  faire « Faire le point » sur ces dossiers. Question posée à Matthieu ; une
  reprise réelle serait un arrêt obligatoire.

- 16/12/2026 — Réponse de Matthieu : « Oui, pas de reprise ». Les 5 anciennes
  informations restent dans la fiche (en gris), rien n'est recopié dans les
  étapes. Suite : projet `docs/projets/crm-frise-cartes.md` (option C).

## Comptes rendus

### Tâche 1 — « Faire le point » (en ligne, #758, 16/12/2026)

- Ce qui change pour le conseiller : sur une étape (ligne dépliée du tableau
  Avancement, fiche client, mission), la rangée de 5 à 7 boutons est remplacée
  par « Faire le point » : où en est l'étape (seuls les choix permis), qui doit
  agir, prochaine action, pour quand, note (obligatoire seulement pour
  « Bloquée ») — un seul « Enregistrer », une seule mise à jour, identique à
  celle de l'ancien bouton pour chaque statut. « Autres actions » regroupe
  Non applicable, Rouvrir, Confirmer la reprise. « Balle » devient « Qui doit
  agir » à l'écran.
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Points laissés ouverts : « Bloquée → On attend quelqu'un » (autorisé par la
  base, jamais proposé avant) non ajouté ; une étape terminée ne propose
  aucun autre statut dans « Faire le point » (Rouvrir reste dans « Autres
  actions »).
- Aucun chiffre financier touché, aucune migration.

### Tâche 2 — tâches cochables sur place (en ligne, #763, 16/12/2026)

- Ce qui change pour le conseiller : dans une étape ouverte (tableau
  Avancement, fiche client, mission), chaque tâche ouverte a une case « faite »
  et un bouton « Non concerné » ; une tâche faite se décoche, une tâche non
  concernée se rouvre. Dans « Faire le point », une rubrique « Ce qui a été
  fait » permet de cocher les tâches en même temps ; l'étape est écrite
  d'abord, les tâches ensuite, et un échec des tâches est dit en rouge.
- Mêmes écritures que la mission complète, désormais par le même module
  (`src/Invest/crm/tacheEtat.mjs`) : « fait » pose la date de réalisation,
  rouvrir la vide. Aucune suppression. Droits vérifiés en lecture sur la base
  (policy existante, aucun changement).
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Points ouverts : l'e-mail « Tâche complétée » envoyé par la mission complète
  n'est pas envoyé depuis le panneau (le déclencheur de notification de la
  base reste) ; « C'est fait » de la vue d'ensemble client
  (`FicheEnsemble.jsx`) écrit encore « fait » sans date de réalisation
  (écart antérieur au projet, non corrigé ici).

### Tâche 3 — terminer et démarrer la suivante (en ligne, #765, 16/12/2026)

- Ce qui change pour le conseiller : dans « Faire le point », choisir
  « Terminée » fait apparaître « Et ensuite ? » avec une case décochée par
  défaut « Démarrer l'étape suivante : N. Libellé » ; cochée, on indique qui
  doit agir, la prochaine action et pour quand. Trois écritures : étape
  terminée, tâches cochées, étape suivante démarrée (même écriture que
  « Démarrer »). Si le démarrage échoue, un encadré rouge dit que l'étape est
  terminée mais que la suivante reste à démarrer. Si tout réussit, l'étape
  suivante s'ouvre. S'il n'y a rien à démarrer, c'est écrit.
- Suivante = prochaine étape « à venir » du même dossier dans l'ordre du
  parcours (fonction pure `etapeSuivante`, `parcours.mjs`). Les règles de la
  base n'imposent aucun ordre entre étapes (vérifié).
- Vérifié : 18 contrôles GitHub verts (une correction : liste de paramètres
  attendue par `verif-crm-etape-depliee`, mise à jour sans affaiblir),
  fusion, déploiement Vercel terminé, application répond. Écran non ouvert
  dans un navigateur connecté.
- Point ouvert : dans la mission Offre 2, l'ouverture automatique de l'étape
  suivante n'a pas d'effet (le démarrage, lui, fonctionne).

### Tâche 4 — une seule source d'avancement (en ligne, #768, 16/12/2026)

- Ce qui change pour le conseiller : en tête de fiche client, « Étape en
  cours » et « Prochaine action » viennent de l'étape de mission (avec « Qui
  doit agir » et « + N autre(s) mission(s) ») ; sans mission : « Pas encore de
  mission » (aussi dans la Synthèse) ; missions toutes terminées : « Aucune
  mission en cours ». Dans « Modifier le client », un client avec mission a un
  bouton « Faire le point dans la mission » au lieu de l'ancienne saisie ; un
  prospect ou client sans mission garde la saisie, renommée « Relance
  commerciale ». Les anciennes notes restent visibles en gris (« Ancienne note
  d'avancement (avant les missions) »). Rien n'est vidé en base.
- Non touchés (servent ailleurs) : Prospection, saisie rapide, rappel du
  matin, tableau de bord (prospects), `Finance.jsx` (prévisions lisant encore
  l'ancienne étape — à revoir à part).
- Mesure sur la vraie base (lecture seule, 16/12/2026), 19 clients avec une
  mission ouverte, hors clients test :

  | Prochaine action et date | Clients |
  |---|---|
  | Identiques | 4 |
  | Différentes | 5 |
  | Ancienne action vide | 7 |
  | Ancienne action remplie, étape sans action | 2 (Bessonneau, Sanyas) |
  | Mission sans étape active | 1 (Pelletreau) |

  | Étape | Clients |
  |---|---|
  | Concorde | 15 |
  | Différente | 1 (MARTIN Thibault : ancienne « 8 Compromis », mission Financement bloquée) |
  | Ancienne étape vide | 2 |
  | Pas d'étape active | 1 (Pelletreau) |

- Reprise possible, NON faite (question à Matthieu) : Bessonneau
  « En cours de financement + Urba » (01/09) ; Sanyas « En attente proposition
  CA » (31/08) ; Rabineau date du 31/08 absente de l'étape ; MARTIN Thibault
  « Faire une visite avec Famille de Thibault » (15/07) ; MARTIN Lucienne
  « Ou en sommes nous ? » (15/07).
- Journal des mises à jour : une entrée du 16/12/2026 (page CRM Clients)
  couvrant tout le projet.
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Défauts repérés hors périmètre : assistant IA, ligne « Étape actuelle »
  toujours « — » ; Pelletreau a un dossier actif sans étape active.

## Synthèse du projet (16/12/2026)

**Pour les conseillers.** Mettre à jour un dossier se fait en un geste :
« Faire le point » remplace la rangée de 5 à 7 boutons (où en est l'étape, qui
doit agir, prochaine action, pour quand, note, tâches faites — un seul
« Enregistrer »). Les tâches se cochent sur place. Terminer une étape propose
de démarrer la suivante (case à cocher, jamais automatique). La fiche client
ne montre plus qu'un avancement : celui de la mission.

**Pour la direction.** Une seule source d'avancement : les chiffres du tableau
CRM, de la fiche et de la Synthèse disent la même chose. Les échéances et
prochaines actions sont plus faciles à tenir à jour, donc les retards affichés
(11 dossiers sur 19 au 16/12/2026) deviendront fiables.

**Chiffres.** Aucun chiffre financier touché, aucune migration, aucun droit
modifié. 4 demandes de fusion (#758, #763, #765, #768), toutes vertes.

**En suspens.** Reprise des 5 anciennes informations (recommandation : non) ;
e-mail « Tâche complétée » non envoyé depuis le panneau ; « C'est fait » de la
vue d'ensemble sans date de réalisation ; ouverture auto de l'étape suivante
sans effet dans la mission Offre 2 ; `Finance.jsx` lit l'ancienne étape ;
assistant IA « Étape actuelle » vide ; dossier Pelletreau à clôturer ?
Nouvelle disposition « frise + cartes » (option C des maquettes) : décision de
Matthieu attendue.

