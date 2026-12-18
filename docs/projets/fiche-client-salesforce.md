# Projet : Fiche client — refonte style « Salesforce » (maquette B)

Demande de Matthieu du 17/12/2026 : « Il faut travailler sur la fiche client.
Il nous faut un travail de fond et de forme comme la page CRM client. »
Questions posées par Claude, réponses de Matthieu le 17/12/2026, deux
maquettes présentées (https://claude.ai/artifact/GXNw5i6o6maKRBFD4DmLTb),
choix : « Je prends la maquette style Salesforce pour la fiche client ».

> Les sections de François ci-dessous ont été rédigées par Claude à partir des
> réponses de Matthieu du 17/12/2026 et de la maquette B qu'il a choisie.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

La fiche client sert d'abord à **faire avancer le dossier** : c'est le poste
de travail du conseiller. Aujourd'hui elle montre trop d'informations au même
niveau, il en manque d'utiles (profil investisseur, financement, biens
visités), elle est peu lisible et la saisie demande trop de clics.

Disposition retenue (maquette B, style Salesforce) :

- **En-tête chiffré**, toujours visible : nom, référence ; budget, apport,
  capacité d'emprunt, conseiller, qui agit, prochaine action (rouge si en
  retard) ; boutons Appeler · E-mail · Décaler · plus.
- **Chemin des 4 phases en chevrons** (Mission & stratégie · Recherche · Achat
  · Suivi) avec un bouton « Cocher « <jalon en cours> » » ; dessous, les jalons
  de la phase et le dernier échange (date, type, résumé).
- **Onglets** : Dossier (par défaut) · Biens · Documents · Profil.
  - Dossier : toutes les missions empilées (la plus récente en haut, les
    anciennes repliées) ; blocs repliables « Informations de la mission »
    (modifiables sur place, crayon ✎), « Financement » dès la phase Achat
    (banques, statut, montant, taux, courtier, accord de principe, offre de
    prêt — il coche les jalons « Dossier bancaire » et « Offre de prêt »),
    « Tâches de l'étape ».
  - Biens : biens proposés et visités, avis du client, raison d'un refus.
  - Documents : pièces du dossier et acte authentique.
  - Profil : profil investisseur (situation, revenus, épargne, apport,
    capacité d'emprunt, objectifs). Rempli par le client sur son portail
    (questionnaire), complété et validé par le conseiller.
- **Colonne de droite « Activité »** : saisie rapide d'un échange (type,
  compte rendu, prochaine action + date), « À venir », « Passé » (derniers
  événements) ; onglet « Historique » pour tout l'historique.
- **Saisie** : modifier sur place (clic sur la valeur, enregistrement
  immédiat).

## Règles et invariants

- Même chiffre = même service : phase, jauge, prochaine action, retard, qui
  agit, acte signé, décalage viennent des modules déjà en ligne
  (`phasesCrm.mjs`, `jalonsCoches.mjs`, `lignesAvancement` / `ouEnEstOn`,
  `signatureNotaire.mjs`, `decalageDossier.mjs`) ; aucun recalcul parallèle.
- Une impossibilité reste visible : une donnée absente s'affiche « non
  renseigné », jamais 0 € ni une valeur inventée.
- Rien n'est supprimé ; une modification sur place est tracée (auteur, date)
  là où l'application trace déjà.
- Les honoraires restent réservés à la direction (projet
  `crm-frise-4-phases`, tâche 6).
- Le questionnaire du portail donne au client un droit d'écriture : toute
  modification de droits est soumise à l'accord de Matthieu.

## Hors périmètre

- La frise du CRM (projet `crm-frise-4-phases`).
- La page Prospection.
- Les fiches de Profero Rénovation.

## Description des étapes

1. Inventaire de la fiche actuelle et des sources de chaque information ;
   module pur de la nouvelle fiche (en-tête chiffré, chemin, dernier échange).
2. En-tête chiffré + chemin des 4 phases en chevrons + bouton du jalon en
   cours, à la place du bandeau actuel.
3. Onglet Dossier : missions empilées, blocs repliables, modification sur
   place, bloc Financement branché sur les données de financement existantes.
4. Colonne Activité (saisie, À venir, Passé) + onglet Historique.
5. Onglet Biens (proposés, visités, avis, raison du refus).
6. Onglet Documents.
7. Onglet Profil, saisie conseiller (nouveaux champs si besoin).
8. Questionnaire du profil sur le portail client, validé par le conseiller.
9. Journal des mises à jour et guide du conseiller.

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet). Arrêts obligatoires
maintenus, notamment l'étape 8 (droits du portail client).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Inventaire des données de la fiche (requête réelle, lecture seule) + module pur `ficheClientVue.mjs` | en ligne | contrôles verts | tableau source par information ; « non renseigné » jamais 0 | #879 fusionnée le 18/12/2026 (commit f1c995b3, déploiement vérifié) |
| 2 | En-tête chiffré + chemin en chevrons + bouton jalon | en ligne | contrôles verts | verif : mêmes chiffres que la frise | #881 fusionnée le 18/12/2026 (commit 3af3295d, déploiement vérifié) |
| 3 | Onglet Dossier (missions empilées, blocs repliables, saisie sur place, Financement) | en ligne | contrôles verts + migration additive vérifiée (colonne courtier, appliquée) | verif : Financement coche les jalons ; rien supprimé | #883 fusionnée le 18/12/2026 (commit 43d61e53, déploiement vérifié, migration 20261218111113 appliquée) |
| 4 | Colonne Activité + onglet Historique | en ligne | contrôles verts | verif : saisie en une fois, À venir / Passé | #885 fusionnée le 18/12/2026 (commit 2505bb4a, déploiement vérifié) |
| 5 | Onglet Biens | en ligne | contrôles verts + migration additive vérifiée (avis_client, visite_le, appliquée) | verif : statuts et avis des propositions ; « visité » coche Visites | #887 fusionnée le 18/12/2026 (commit 20b3f10b, déploiement vérifié, migration 20261218204432 appliquée) |
| 6 | Onglet Documents | en ligne | contrôles verts | verif : acte via `signatureNotaire.mjs` ; toutes les pièces reprises ; aucune suppression nouvelle | #888 fusionnée le 18/12/2026 (commit bc755942, déploiement vérifié) |
| 7 | Onglet Profil (saisie conseiller) | en ligne | contrôles verts + migration additive vérifiée (validation du profil, appliquée) | verif : « non renseigné » visible ; mêmes champs que l'en-tête ; validation ; Suivi sans perte | #889 fusionnée le 18/12/2026 (commit 9e1cdd66, déploiement vérifié, migration 20261218212351 appliquée) |
| 8 | Questionnaire du profil sur le portail client | en attente de François | **arrêt : droits du portail** | verif d'étanchéité à deux clients | — |
| 9 | Journal + guide du conseiller | à faire | contrôles verts | entrée `journalMaj.js` ; guide à jour | — |

## Journal des décisions

- 17/12/2026 — Réponses de Matthieu : rôle = faire avancer le dossier ; haut
  de fiche = phase + jauge, prochaine action + qui agit, dernier échange ;
  onglets revus Dossier · Biens · Documents · Profil ; manquent profil
  investisseur, suivi du financement, biens visités et avis ; saisie sur
  place ; colonne de droite gardée, allégée ; Financement dans Dossier dès la
  phase Achat ; missions toutes empilées ; profil = saisie conseiller +
  formulaire client ; maquette demandée avant de coder.
- 17/12/2026 — Deux maquettes présentées (A style frise, B style
  Salesforce). Choix de Matthieu : « Je prends la maquette style Salesforce
  pour la fiche client ».
- 17/12/2026 — Ordre : le projet démarre quand les tâches en cours du projet
  `crm-frise-4-phases` (archive, date de reprise sur le portail) sont en
  ligne ; la vue direction et les honoraires de ce projet passent après la
  fiche client (la fiche est l'outil quotidien des conseillers).
- 18/12/2026 — Questions de la tâche 1 posées à Matthieu ; en attendant,
  l'en-tête prend l'apport de la fiche client (question 1, choix par défaut).
- 18/12/2026 — Réponses de Matthieu aux questions de la tâche 1 : (1) apport :
  celui de la fiche client, confirmé (rien à changer) ; (2) courtier : « ajoute
  le champ courtier » → colonne facultative `courtier` ajoutée à
  `invest_dossier_financements` (migration additive, tâche 3), modifiable sur
  place dans le bloc Financement ; si elle est vide, le courtier du
  questionnaire de mission est montré en suggestion, jamais recopié ; (3)
  échanges notés ailleurs : « Non » → la règle du dernier échange (notes appel /
  rendez-vous / relance) reste telle quelle.
- 18/12/2026 — Rendez-vous à venir : l'application n'a pas d'agenda, aucune note
  de rendez-vous datée dans le futur ; la ligne n'apparaît pas pour l'instant
  (point à revoir plus tard).
- 18/12/2026 — Tâche 5 : colonnes facultatives `avis_client` et `visite_le`
  ajoutées à `invest_propositions` (migration additive 20261218204432) ; la
  raison du refus reprend le motif d'écart existant (liste partagée avec
  l'espace client). Le jalon « Visites » lit `visite_le` (première date).
- 18/12/2026 — Tâche 6 : l'onglet « Documents » reprend toute la partie documents
  de « Patrimoine & documents », qui devient « Patrimoine » (clé conservée) en
  attendant l'onglet Profil (tâche 7). Dans la fiche client, l'écran Documents de
  la mission est montré sans Remplacer / Retirer le fichier / Supprimer la ligne
  (aucune suppression nouvelle) ; ces gestes restent dans la fiche mission.
- 18/12/2026 — Tâche 7 : onglets Dossier · Biens · Documents · Profil. Le Profil édite les
  MÊMES champs que l'en-tête (budget / apport dans `strategie_data`, capacité d'emprunt
  structurée dans la nouvelle clé `strategie_data.capacite_emprunt`, repli sur le texte libre
  de l'étude affiché tel quel) ; la validation et la source de chaque champ sont dans 4
  colonnes facultatives de `invest_clients` (migration additive 20261218212351). L'onglet
  Suivi est retiré : tout son contenu est dans Dossier (aucune fonction perdue).

- 18/12/2026 — **Arrêt avant la tâche 8 (droits du portail client).** Fait :
  tâches 1 à 7 en ligne. Ce qui existe : le questionnaire du portail (5
  sections foyer, flux, patrimoine, dettes, objectifs) ; le client écrit ses
  réponses dans `invest_portail_reponses` (statut « soumis »), un
  collaborateur valide, puis la réponse est recopiée dans l'étude. Ce qui
  manque : les champs du Profil (budget, apport, capacité d'emprunt, horizon,
  type de bien, délai, fiscalité…) ne sont pas dans le questionnaire. Il faut
  étendre la fonction de base `portail_schema_reponses()` (section « profil »)
  et `src/Portail/portailChamps.mjs` : c'est une modification des droits
  d'écriture du client, donc soumise à l'accord de Matthieu. Proposition : le
  client n'écrit jamais directement dans la fiche ; sa réponse reste « à
  valider » et n'est recopiée dans le Profil (origine « client », date)
  qu'après validation par le conseiller. Question posée : « J'ouvre au client
  la section Profil du questionnaire, recopiée seulement après votre
  validation ? »

## Comptes rendus
- 18/12/2026 — Matthieu : « ok, enchaîne avec la fiche client ». Tâche 1
  lancée pendant que la tâche 3c du projet `crm-frise-4-phases` (portail)
  finit ses contrôles : la tâche 1 est en lecture seule et ne touche que de
  nouveaux fichiers, aucun risque de collision.

### Tâche 1 — 18/12/2026 (sous-agent)

- Demande de fusion #879, branche `claude/fiche-client-t1-1797583314`. Aucune
  migration, aucune écriture en base, aucun droit modifié, `src/access.js`
  inchangé, **rien de visible** (le module n'est branché nulle part : tâche 2).
  Pas d'entrée `journalMaj.js` (rien de visible).
- Fichiers : `src/Invest/crm/ficheClientVue.mjs` (+ façade `.js`, module pur),
  `scripts/verif-fiche-client-vue.mjs` (7 contrôles, lot `rapides-3`, après
  l'archive). En local : `verif-fiche-client-vue` 7/7, `verif-crm-frise-cartes`,
  `verif-crm-phases` 10/10, `verif-regroupement-verifications` verts.

**Fiche actuelle (inventaire)** — `FicheClientV2.jsx` charge `invest_clients`,
`invest_dossiers`, `utilisateurs`, `invest_mission_actions`, `invest_notes`,
`invest_dossier_evenements`, `invest_structuration_patrimoniale`,
`invest_dossier_acquisitions`, les 5 tables du patrimoine (`invest_personnes`,
`invest_postes_financiers`, `invest_engagements`, `invest_actifs_patrimoniaux`,
`invest_structures`), les étapes, et à part les réponses / dépôts / téléphone du
portail. Affichage :
- bandeau `FicheEntete` (`bandeauClient`, `ficheOffres.mjs`) : téléphone,
  e-mail, budget, étape en cours + qui doit agir, prochaine action + échéance ;
  gestes Nouvelle mission, Note, Appeler, E-mail, ••• ;
- onglet Suivi : missions (`FicheMissions` : chemin d'étapes, étape sur place,
  champs `champsOffre2` : projet, bien, budget, apport, capacité bancaire,
  secteur, objectif, prix ; missions terminées repliées), `FicheEnsemble`
  (commentaire général, tuiles patrimoine / documents / portail),
  opportunités, propositions envoyées, sans réponse, messages, récapitulatif
  hebdomadaire, bloc Rénovation ;
- onglet Patrimoine & documents : `FichePatrimoine` (tables du patrimoine),
  `FicheDocuments` (liste de pièces de `strategie_data.documents_checklist`) ;
- onglet Activité : historique (notes + journal des missions) ;
- colonne de droite `FicheColonneActivite` : saisie rapide d'une note,
  « À faire » (`actionsAFaire`), activité récente.
- Aujourd'hui, la fiche ne montre **ni la phase / les jalons, ni le
  financement (banques), ni les biens proposés au client** (les biens sont sur la
  page Recherche ; seules les « propositions envoyées » du portail y sont).

**Source de chaque information de la maquette B** (✓ existe ; ✗ n'existe pas)

| Élément | Source | Tâche |
|---|---|---|
| Nom, référence | ✓ `invest_clients.nom/prenom`, `invest_dossiers.reference` | 2 |
| Budget | ✓ `besoinClient` : `strategie_data.budget_max`, sinon `invest_clients.budget` (0 = non renseigné) | 2 |
| Apport | ✓ `besoinClient` : `strategie_data.apport` (voir question 1) | 2 |
| Capacité d'emprunt | ✓ `capaciteBancaire` : étude patrimoniale, `analyse.analyse_bancaire` / `capacite_emprunt` (texte libre) | 2 (saisie : 7) |
| Conseiller | ✓ carte de la frise (`lignesAvancement` : conseiller de la mission) | 2 |
| Qui agit | ✓ carte de la frise (`ouEnEstOn` : « balle » de l'étape en cours) | 2 |
| Prochaine action + retard | ✓ carte de la frise (`lignesAvancement` → `missionPilotee`) ; jours de retard `joursDeRetard` | 2 |
| Bouton Décaler | ✓ `decalageDossier.mjs` (déjà en ligne) | 2 |
| Chemin des 4 phases, jalon en cours, jauge | ✓ `vueJalons` → `jaugePhase` (`invest_dossier_jalons` + 8 sources) ; archivé : `lignesArchive` | 2 |
| Bouton « Cocher « jalon » » | ✓ `jalonCochable` + `preparerJalon` (`invest_dossier_jalons`) | 2 |
| Dernier échange | ✓ `invest_notes` de type appel / rendez-vous / relance (`derniersContacts`, même date que la Synthèse) | 2 |
| Dossier : informations de la mission (projet, signée le, compromis, prochaine action, échéance) | ✓ `invest_dossiers.libelle`, `type_mission`, `lettre_mission_signee_le` ; `invest_dossier_acquisitions.compromis_signe_le` ; étape en cours | 3 |
| Modification sur place tracée | ✓ déclencheur de journal `invest_dossiers_journal` (dossier) ; ✗ aucun journal sur `invest_clients` (budget, apport) ni sur `invest_dossier_banques` / `invest_dossier_financements` (vérifié sur les déclencheurs de la base) | 3 / 7 |
| Financement : banques, statut, montant, taux, depuis | ✓ `invest_dossier_banques` (banque, statut dont « accord de principe » / « offre reçue », montant demandé / accordé, taux_pct, demande_le / reponse_le) | 3 |
| Financement : statut du dossier bancaire | ✓ `invest_dossier_financements.dossier_statut`, `transmis_le` | 3 |
| Financement : courtier | ✓ seulement dans le questionnaire de la mission (`questionnaire_data.banque__courtier`, `banque__courtier_nom`) ; ✗ aucune colonne dans le financement | 3 (question 2) |
| Accord de principe / offre de prêt | ✓ statut de chaque banque (`accord_principe`, `offre_recue`, `offre_acceptee`), date `reponse_le`, validité `validite_offre_le` | 3 |
| Tâches de l'étape | ✓ `invest_mission_actions` (`etape`, `status`, `due_date`) | 3 |
| Missions empilées + motif de clôture | ✓ `invest_dossiers` (statut, dates, `motif_cloture`) via `lignesArchive` / `categorieMotif` | 3 |
| Biens proposés | ✓ `invest_propositions` (+ `invest_biens`) | 5 |
| Biens visités | ✓ statut « visité » de `invest_propositions` (via `statutBien`) — 0 aujourd'hui | 5 |
| Avis du client | ✓ en partie : `invest_propositions.commentaire` (note du conseiller), réponse du client aux envois du portail (`invest_opportunite_envois_suivi`) ; ✗ pas de champ « avis du client » par bien | 5 |
| Raison du refus | ✓ `invest_propositions.motif_ecart` / `motif_ecart_precision` | 5 |
| Documents de la mission, acte authentique | ✓ `invest_dossier_pieces` ; acte : `acteSigneVue` (`signatureNotaire.mjs`) ; liste de pièces du client : `strategie_data.documents_checklist` | 6 |
| Profil : situation | ✓ `invest_personnes` (étude patrimoniale) | 7 |
| Profil : revenus, épargne | ✓ `invest_postes_financiers` (calculés par `calculerSituation`) | 7 |
| Profil : apport, capacité d'emprunt, objectifs | ✓ en partie : `strategie_data` (apport, objectif, zones, rendement_min), questionnaire de la mission ; capacité en texte libre ; ✗ pas de profil investisseur structuré ni validé par le conseiller | 7 (+ 8 portail) |
| Activité : saisie (type, compte rendu) | ✓ `invest_notes` (type, contenu, auteur, date) | 4 |
| Activité : saisie « prochaine action + date » | ✓ étape en cours (`prochaine_action`, `echeance`, geste « Faire le point ») — même source que la frise | 4 |
| Activité : À venir | ✓ prochaine action de l'étape + `invest_mission_actions` datées | 4 |
| Activité : Passé | ✓ `historiqueClient` (notes + `invest_dossier_evenements`) ; jalons cochés : `invest_dossier_jalons` | 4 |

**Taux de remplissage réels** (lecture seule du 18/12/2026, 19 vrais dossiers
non clos ; dossiers de test INV-2026-0023 et 0026 à part)

| Information | Dossiers renseignés |
|---|---|
| Budget (> 0) | 17 / 19 (manquent : Bessonneau, budget 0 ; Marcheix, vide) |
| Apport | 1 / 19 (LUCIENNE MARTIN, 10 000 €) ; questionnaire de mission : 0 |
| Capacité d'emprunt | 0 / 19 (5 clients ont une étude patrimoniale, aucune capacité saisie) |
| Conseiller de la mission | 19 / 19 |
| Lettre de mission signée avec date | 12 / 21 (tous dossiers non clos) |
| Dernier échange (appel / rendez-vous / relance noté) | 15 / 19 ; le plus récent du 29/09/2026 (MARTIN Thibault) ; aucun noté depuis le 30/09 sur ces 19 dossiers ; aucun pour Martin Laurent, Marcheix, Marius and co, MARET |
| Financement : dossier bancaire | 0 / 19 |
| Financement : banque | 0 / 19 |
| Courtier (questionnaire) | 0 / 19 |
| Acquisition (compromis, acte…) | 0 / 19 |
| Biens proposés | 9 / 19 (15 biens : 4 proposés, 2 intéressé, 4 offre en cours, 5 refusés ; 0 « visité ») ; avec commentaire : 8 biens ; motif de refus renseigné : 0 |
| Documents de mission (`invest_dossier_pieces`) | 1 / 19 ; liste de pièces du client : 5 / 19 |
| Jalons cochés à la main | 0 / 19 |
| Tâches de mission | 10 / 19 |
| Profil : situation, revenus, épargne (patrimoine) | 0 / 19 |
| Dossier décalé | 1 / 19 (RABINEAU, sans date de reprise) |

**Choix faits**

- Prochaine action, échéance, retard, qui agit, conseiller, décalage : le
  module appelle `friseCartes` sur la seule ligne du dossier et relit la carte :
  la fiche affiche exactement la carte de la frise (vérifié par la
  vérification, carte identique). Le retard vient de `joursDeRetard`.
- Apport : `besoinClient` (fiche client), comme le budget ; la carte de mission
  actuelle lit l'apport du questionnaire (`champsOffre2`) : deux sources
  aujourd'hui (question 1).
- Bouton « Cocher « jalon » » : affiché seulement si le dossier est en cours,
  non décalé, phase lisible et déterminée, un jalon de la phase reste à
  atteindre et `jalonCochable` le permet (pas déjà prouvé par les données).
  Absent pour un dossier décalé (à reprendre d'abord), clos ou abandonné
  (consultation seule), hors frise, phase indéterminée ou illisible ; le motif
  d'absence est rendu (`boutonAbsent`) pour l'infobulle.
- Dossier décalé : garde sa phase dans le chemin (comme la carte grisée dans sa
  colonne). Dossier archivé : phase atteinte figée, par `lignesArchive`.
- Dernier échange : seules les notes appel / rendez-vous / relance (même date
  que la colonne « Dernier échange » de la Synthèse) ; une note interne n'est
  pas un échange ; résumé = première ligne, 80 caractères au plus.
- Missions empilées : en cours d'abord, la plus récente (date d'ouverture) en
  haut, dépliées ; puis archivées, repliées, clôture la plus récente d'abord,
  avec motif et « date de clôture non renseignée » si absente.
- En-tête sans mission en cours : « aucune mission en cours » ; lecture
  impossible : « lecture impossible » ; budget / apport / capacité absents :
  « non renseigné » (un budget à 0 compte comme absent).

**Questions pour Matthieu** (ne bloquent pas la tâche 2)

1. L'apport est noté à deux endroits (fiche client et questionnaire de la
   mission) : l'en-tête prend celui de la fiche client, d'accord ?
2. Le courtier n'existe que dans le questionnaire de la mission : on ajoute un
   champ « courtier » au bloc Financement (tâche 3) ?
3. Aucun échange n'est noté depuis le 30/09 sur les dossiers en cours : les
   échanges sont-ils notés ailleurs (commentaire d'étape, « Faire le point ») et
   faut-il les compter comme « dernier échange » ?

### Tâche 2 — 18/12/2026 (sous-agent)

- Demande de fusion #881, branche `claude/fiche-client-t2-1797585259`. Aucune migration, aucune
  écriture nouvelle en base, aucun droit modifié, `src/access.js` inchangé
  (la fiche client est dans la page « CRM Clients », déjà ouverte aux mêmes
  personnes qu'avant).
- Ce que voit le conseiller en ouvrant un client : en haut, le nom, « Client ·
  référence de la mission », le statut, le téléphone et l'e-mail cliquables ;
  boutons Appeler · E-mail · Décaler · ••• ; puis les 6 chiffres (budget,
  apport, capacité d'emprunt, conseiller, qui agit + étape, prochaine action
  sur fond rouge avec « retard N j ») ; puis le chemin des 4 phases en chevrons
  (phases faites en vert, phase en cours en bleu avec sa jauge « 1/4 »), le
  bouton « ✓ Cocher « jalon en cours » » (date, commentaire facultatif), les
  jalons de la phase (✓ fait avec date, ● en cours, ○ à venir) et le dernier
  échange. Une donnée absente est écrite « non renseigné » en orange ; un
  bouton absent est grisé, la raison en infobulle.
- Fichiers : `src/Invest/crm/FicheEntete.jsx` (réécrit : nouvel en-tête),
  `FicheClientV2.jsx` (choix de la mission montrée, lecture des phases par
  `chargerSourcesPhases` pour cette seule mission, branchement),
  `ficheClientVue.mjs` (`dossierDeLaFiche`, `ligneDuDossier`,
  `autresMissionsTexte`, `cochage` dans `cheminFiche`, `SOURCE_APPORT`),
  `jalonsEcriture.js` (nouveau : le geste « cocher un jalon » sorti de
  `JalonsDossier.jsx`, partagé), `JalonsDossier.jsx` (l'utilise),
  `DecalageDossier.jsx` / `ClotureDossier.jsx` (propriétés facultatives
  `modeInitial` / `onFermer` pour ouvrir le formulaire directement),
  `scripts/verif-fiche-client-entete.mjs` (nouveau, lot `rapides-3`),
  entrée `journalMaj.js`. Vérifications de l'ancien bandeau mises à jour
  (`verif-crm-fiche-client-bandeau`, `verif-crm-avancement-source-unique`,
  `verif-fiche-client-v1`, `verif-crm-suivi-sur-place`, `verif-crm-phases`,
  `verif-crm-jalons-coches`).

**Choix faits**

- Mission montrée : celle mise en avant (clic sur une carte du CRM,
  notification) si elle est en cours ; sinon la plus récente en cours ; sinon
  la dernière close (chemin en lecture seule, « aucune mission en cours »).
  Plusieurs missions en cours : « + N autre(s) mission(s) en cours » et une
  liste pour choisir.
- Apport : celui de la fiche client (`invest_clients.strategie_data`), que le
  module lisait déjà ; libellé de source aligné (« fiche client ») et décision
  documentée dans le module. Le questionnaire de la mission n'est pas lu par
  l'en-tête.
- Mêmes chiffres que la frise : la fiche calcule la ligne de la mission par
  `lignesAvancement` et sa phase par le même chargement que la frise
  (`chargerSourcesPhases` → `donneesPhasesParDossier`), puis `enTeteFiche`
  relit la carte de `friseCartes`.
- Cocher : un seul geste d'écriture pour le bloc « Jalons » de la fiche dossier
  et le bouton de l'en-tête (`enregistrerJalon` → `preparerJalon`) ; la date
  est demandée (aujourd'hui par défaut), comme dans le bloc « Jalons ».
- Décaler : ouvre directement le formulaire existant (ou « Reprendre » si le
  dossier est déjà décalé) ; bouton grisé avec la raison pour une mission close.
- Menu ••• : Nouvelle mission, Note (curseur dans la saisie rapide),
  Clôturer le dossier (motifs existants : projet terminé, client renonce,
  projet abandonné, autre), puis les entrées d'avant (Modifier le client,
  accès au portail, Voir comme le client, Journal système, Archiver le client).
- Rien de l'ancien bandeau n'est perdu : téléphone, e-mail, statut, budget,
  conseiller, qui agit, étape, prochaine action, « autres missions ». Les
  onglets (Suivi · Patrimoine & documents · Activité) et la colonne de droite
  sont inchangés jusqu'aux tâches 3 à 7.
- Notes illisibles : « Dernier échange : lecture impossible », jamais « aucun
  échange noté ».

**Points en suspens** : questions 1 à 3 de la tâche 1 (Matthieu). Si la
réponse à la question 1 change la source de l'apport, seul `besoinClient` /
`SOURCE_APPORT` est à revoir.

### Tâche 3 — 18/12/2026 (sous-agent)

- Demande de fusion #883, branche `claude/fiche-client-t3-1797586524`. `src/access.js`
  inchangé, aucune policy ni fonction SECURITY DEFINER touchée (la fiche est dans la
  page « CRM Clients », mêmes personnes qu'avant).
- **Migration** `20261218111113_fiche_client_courtier_financement` (purement additive) :
  colonne facultative `courtier` (texte) sur `invest_dossier_financements`. Vérifié
  avant : SQL relu (un seul `alter table … add column if not exists` + un commentaire),
  colonne absente, policies de la table existantes (`invest_dossier_financements_crm`
  + `profero_collaborateurs_seulement`) ; essai dans une transaction annulée ;
  `apply_migration` ; version 20261218111113 lue dans
  `supabase_migrations.schema_migrations` ; fichier renommé. Aucune reprise de données :
  le courtier du questionnaire n'est pas recopié.
- Ce que voit le conseiller : la fiche s'ouvre sur l'onglet « Dossier » (onglets :
  Dossier · Suivi · Patrimoine & documents · Activité). Missions empilées (en cours
  d'abord, la plus récente en haut, dépliées ; archivées repliées avec date et motif) ;
  blocs repliables « Informations de la mission » (projet, lettre signée le, compromis,
  étape en cours, prochaine action, échéance — clic ou ✎, Entrée enregistre),
  « Financement » (dossier bancaire, courtier, banques, accord de principe, offre de
  prêt, jalons) et « Tâches de l'étape » (case à cocher).
- Fichiers : `OngletDossierFiche.jsx` (nouveau, écran), `ficheDossierEcriture.js`
  (nouveau, écritures), `ficheClientVue.mjs` (`informationsMission`,
  `preparerChampMission`, `financementMission`, `courtierFinancement`, `preparerBanque`,
  `preparerFinancement`, `tachesEtape`), `crmV2Vue.mjs` (onglet Dossier par défaut),
  `FicheClientV2.jsx` (branchement ; phases lues pour toutes les missions du client),
  `sourcesPhases.mjs` (colonnes financement / banques élargies, dont `courtier`),
  `calculFinancement.mjs` (`ligneBanqueAEcrire`, utilisée aussi par
  `FinancementMission.jsx`), migration, `scripts/verif-fiche-client-dossier.mjs`
  (8 contrôles, lot `rapides-3`), entrée `journalMaj.js`. Vérifications adaptées :
  `verif-crm-fiche-client-bandeau`, `verif-invest-crm-v2`, `verif-fiche-client-v1`,
  `verif-fiche-client-entete`, `verif-fiche-client-vue`, `verif-invest-financement-ecran`.

**Choix faits**

- Jalons du financement : rien de nouveau, phasesCrm les déduisait déjà (dossier
  « prêt » / « transmis » → Dossier bancaire ; banque « offre reçue » / « offre
  acceptée » → Offre de prêt). Le bloc affiche les lignes lues par le chargement des
  phases (colonnes élargies) et relit les jalons par `vueJalons` ; après chaque
  enregistrement la fiche relit tout. Aucun cochage par `jalonsEcriture.js`.
- Financement visible à partir de la phase Achat du chemin ; avant Achat il reste
  visible si des données existent déjà (rien n'est caché), sinon une ligne dit
  pourquoi il est masqué. Lecture impossible ≠ absence.
- Prochaine action / échéance : celles de l'étape où agir (`etapeAAgir`), la même
  étape dont la carte de la frise tire sa prochaine action ; modification par le geste
  d'étape `preparerGeste`. Compromis : le jalon « Compromis signé » (lecture seule,
  saisie dans l'onglet Acquisition de la mission). Projet : `libelle` de la mission
  (tracé par le journal existant des missions). Une valeur vide est refusée : rien
  n'est effacé.
- Banques : modification ligne par ligne (nom, statut, demandé, accordé, taux, date de
  réponse) et ajout ; seules ces colonnes sont envoyées, contact / garantie /
  conditions restent intacts. Pas de retrait depuis la fiche. Plan de financement,
  garanties, conditions : « Saisie détaillée dans la mission ».
- Trace : `updated_by` / `updated_at` du financement (comme l'onglet Financement) ;
  journal existant pour missions et étapes ; aucune nouvelle trace créée.
- L'onglet Suivi garde la liste des missions (formulaire « Nouvelle mission »,
  préconisations Offre 3, lecture des étapes) tant que son contenu n'a pas déménagé.

### Tâche 4 — 18/12/2026 (sous-agent)

- Demande de fusion #885, branche `claude/fiche-client-t4-1797593395`. Aucune migration, aucune écriture
  nouvelle (deux chemins existants réutilisés), aucun droit modifié, `src/access.js` inchangé (fiche dans la page
  « CRM Clients », mêmes personnes qu'avant).
- Ce que voit le conseiller : la colonne de droite a deux onglets. « Activité » : « Noter un échange » (type appel,
  rendez-vous, relance, note interne, document, autre ; compte rendu ; prochaine action + « Pour le » ; un seul
  « Enregistrer »), puis « À venir » (prochaine action des missions, tâches ouvertes, pièces à demander,
  vérifications, rendez-vous notés à une date future ; gestes C'est fait / Reporter / Ouvrir / Demander) et « Passé »
  (5 derniers événements, « Tout l'historique »). « Historique » : tout l'historique du plus récent au plus ancien
  (notes, événements des missions, jalons atteints), filtres Tout / Notes / Appels / Emails / RDV / Missions,
  « Journal système », « Afficher plus ». L'onglet « Activité » du bas disparaît (onglets : Dossier · Suivi ·
  Patrimoine & documents).
- Fichiers : `FicheColonneActivite.jsx` (réécrit : onglets, saisie d'un échange, À venir, Passé),
  `FicheActivite.jsx` (devient `HistoriqueFiche` + `ecrireNote`, seule écriture de note ; `SaisieNote` retirée),
  `FicheClientV2.jsx` (colonne à côté de tous les onglets, `historiqueFiche`, état de l'onglet de colonne, « ＋ Note »
  et « Journal système »), `ficheClientVue.mjs` (`TYPES_SAISIE`, `estEchange`, `cibleProchaineAction`,
  `preparerEchange`, `aVenirFiche`, `historiqueFiche`, `passeFiche`), `ficheDossierEcriture.js`
  (`enregistrerEtapeEchange`), `crmV2Vue.mjs` (onglet Activité retiré ; anciennes clés `activite` / `historique` →
  onglet Dossier, colonne « Historique » : `COLONNE_ONGLET`), `scripts/verif-fiche-client-activite.mjs` (8 contrôles,
  lot `rapides-3`), entrée `journalMaj.js`. Vérifications adaptées : `verif-crm-suivi-sur-place`,
  `verif-crm-fiche-client-bandeau`, `verif-invest-crm-v2`, `verif-invest-crm-fiche-coherence`,
  `verif-fiche-client-v1`, `verif-fiche-client-entete`. En local : ces scripts, les autres verifs CRM / fiche et
  `verif-regroupement-verifications` verts.

**Choix faits**

- Saisie en une fois : `preparerEchange` prépare tout avant d'écrire (un refus n'écrit rien) ; la note est écrite par
  `ecrireNote` (mêmes colonnes qu'avant : client, auteur, type, contenu), puis la prochaine action et la date par
  `preparerChampMission` → `preparerGeste` (gestes « prochaine_action » et « echeance » de l'étape où agir), le
  chemin des Informations de la mission de l'onglet Dossier : même ligne, même journal d'étape. Les deux patchs de la
  même ligne sont réunis en une mise à jour. Note écrite mais étape refusée : « Compte rendu enregistré. Prochaine
  action non enregistrée : … », la fiche est relue.
- Mission visée : celle de l'en-tête (mission montrée) si elle est en cours ; sinon les champs prochaine action sont
  grisés avec la raison (aucune mission en cours, mission close, aucune étape en cours, lecture impossible). Prochaine
  action laissée vide : rien ne change, rien n'est effacé. On peut aussi n'écrire que la prochaine action.
- Type par défaut : « Appel » (le type présélectionné par « Noter l'échange » sur téléphone est gardé). « Note » est
  renommée « Note interne » (même valeur `commentaire`) ; sous le compte rendu, une ligne rappelle qu'une note
  interne, un document ou « autre » ne compte pas comme échange. Règle du dernier échange inchangée (vérifiée :
  `estEchange` = `derniersContacts` de la Synthèse).
- À venir : les actions de `actionsAFaire` telles quelles (déjà calculées, mêmes gestes). Rendez-vous à venir :
  l'application n'a pas d'agenda ; seuls les rendez-vous notés à une date future seraient montrés — il n'y en a aucun
  en base (lecture du 18/12/2026) et la saisie ne permet pas de dater une note dans le futur, la ligne n'apparaît donc
  pas aujourd'hui.
- Colonne allégée : le bloc « Prochaine action » mis en évidence est retiré (l'en-tête la montre déjà, en rouge si
  en retard) ; elle reste en tête de « À venir » avec ses boutons (« Terminer » au lieu de « C'est fait »). Le grand
  formulaire « Ajouter une note » de l'ancien onglet est remplacé par la saisie de la colonne.
- Historique : `historiqueClient` (notes + événements des missions, inchangé) + un élément « Jalon » par jalon atteint
  de chaque mission, lu par `vueJalons` (mêmes états et dates que le chemin des 4 phases) ; jalon atteint sans date
  rangé en dernier. Jalons illisibles : « Jalons des missions : lecture impossible » ; notes illisibles : signalé.
- « ••• → Journal système » ouvre l'onglet Historique avec les événements techniques ; « ＋ Note » revient sur
  Activité et place le curseur dans le compte rendu ; un lien ancien vers l'onglet « activite » / « historique » ouvre
  la fiche sur Dossier, colonne sur Historique.

**Points en suspens** : aucun pour Matthieu. Les rendez-vous à venir n'ont pas de source réelle (pas d'agenda) :
à décider plus tard si besoin (date d'une note de rendez-vous, ou tâche datée).

### Tâche 5 — 18/12/2026 (sous-agent)

- Demande de fusion #887, branche `claude/fiche-client-t5-1797594565`. `src/access.js` inchangé, aucune policy ni
  fonction SECURITY DEFINER touchée (la fiche est dans la page « CRM Clients », mêmes personnes qu'avant).
- **Migration** `20261218204432_fiche_client_biens_avis_visite` (purement additive) : colonnes facultatives
  `avis_client` (texte) et `visite_le` (date) sur `invest_propositions`. Vérifié avant : SQL relu (deux
  `alter table … add column if not exists` + deux commentaires), colonnes absentes, policies existantes de la table
  (`invest_propositions_membres` + `profero_collaborateurs_seulement`), aucun déclencheur ; seule vue dépendante
  `portail_biens`, qui liste ses colonnes (le client ne voit pas les nouveaux champs) ; essai dans une transaction
  annulée ; `apply_migration` ; version 20261218204432 lue dans `supabase_migrations.schema_migrations` ; fichier
  renommé. Aucune reprise de données.
- Ce que voit le conseiller : onglets Dossier · **Biens** · Suivi · Patrimoine & documents. Biens rangés par statut
  (À analyser, Proposé, Visite prévue, Visité, Retenu, Refusé), filtre avec compteurs ; par bien : adresse, prix,
  rentabilité (rendement du Stock, lu), mission, proposé le, visité le, avis du client (modifiable sur place), raison
  du refus (biens refusés : motif + précision, modifiable), commentaire du conseiller, réponse dans son espace.
  « Changer le statut… » : un clic pour les statuts simples ; « Visité » demande la date (aujourd'hui par défaut,
  jamais dans le futur) ; « Refusé » propose la raison (obligatoire si le bien est montré au client).
- Fichiers : `OngletBiensFiche.jsx` (nouveau, écran), `ficheBiensVue.mjs` (+ façade, module pur),
  `src/Invest/dossiers/propositionsEcriture.js` (nouveau : seule écriture des propositions), `MissionBiens.jsx`
  (l'utilise ; affiche « visité le »), `offre2Vue.mjs` (`lignesRecherche` : `visiteLe`, `avisClient`), `phasesCrm.mjs`
  (jalon Visites : `visite_le`), `sourcesPhases.mjs` (colonne `visite_le` lue), `crmV2Vue.mjs` (onglet Biens),
  `FicheClientV2.jsx`, `OngletDossierFiche.jsx` (`ValeurModifiable` exportée), migration,
  `scripts/verif-fiche-client-biens.mjs` (9 contrôles, lot `rapides-3`), entrée `journalMaj.js`. Vérifications
  adaptées : `verif-crm-fiche-client-bandeau`, `verif-fiche-client-v1`, `verif-invest-crm-v2`,
  `verif-fiche-client-dossier`, `verif-portail-biens`.

**Choix faits**

- Statuts : ceux de la recherche de la mission (`STATUTS_BIEN_MISSION`) ; les anciennes valeurs restent lues comme
  avant (« intéressé » → Proposé, « offre en cours » → Retenu) et la valeur d'origine est montrée entre parenthèses.
  Un seul bien « Retenu » : en retenir un autre fait repasser l'ancien « à analyser », après confirmation (même règle
  que la mission, désormais dans l'écriture partagée).
- Jalon Visites : `phasesCrm` le déduisait déjà du statut « visité » (date de proposition). Il lit maintenant aussi
  `visite_le` : date = première visite ; un bien visité puis retenu ou refusé reste visité (la date n'est jamais
  effacée) ; ancien « visité » sans date : date de proposition, comme avant. Aucune écriture de jalon.
- Raison du refus : motif d'écart existant (`motif_ecart` / précision, liste partagée avec l'espace client, lue par
  le client si le bien lui est montré) ; aucune colonne ajoutée pour elle.
- Mission : une proposition est rattachée au client, pas à une mission. Un client à une mission : sa référence ;
  plusieurs : « commun aux N missions du client » (aujourd'hui, les 10 clients qui ont des biens n'ont qu'une mission).
- Réponse dans l'espace client : envoi d'une proposition d'investissement portant sur le même bien (opportunité →
  `bien_id`), le plus récent ; même composant que « Propositions envoyées ». 0 envoi en base aujourd'hui.
- Pas d'ajout de bien depuis la fiche (il reste dans la mission) ; pas de suppression.

**Points en suspens** : aucun pour Matthieu.

### Tâche 6 — 18/12/2026 (sous-agent)

- Demande de fusion #888, branche `claude/fiche-client-t6-1797627520`. Aucune migration, aucune écriture
  nouvelle, aucun droit modifié, `src/access.js` inchangé (fiche dans la page « CRM Clients », mêmes personnes
  qu'avant).
- Ce que voit le conseiller : onglets Dossier · Biens · **Documents** · Suivi · **Patrimoine**. Documents :
  (1) « Documents des missions » : une carte par mission (en cours dépliée, closes repliées, consultation seule),
  ligne « Acte authentique » (« Acte signé le … » + lien, sinon « aucun acte authentique rangé »), puis les pièces du
  client et documents Profero par catégorie — l'écran Documents de la mission (déposer, ouvrir, statut, partager,
  préparer la liste standard) ; (2) « Pièces suivies » du client (liste de `strategie_data`, « Demander », dépôts à
  vérifier, pièces de l'étude, fichiers Drive) déplacées telles quelles ; (3) « Pièces demandées dans l'espace
  client » (collecte de l'étude : demandé / reçu / reçu, à vérifier / reçu (validé)) et « Dépôts du client » (à
  vérifier / accepté / refusé + motif), bouton vers l'étude pour demander ou valider. Lecture impossible en rouge.
- Fichiers : `ficheDocumentsVue.mjs` (+ façade, module pur : `documentsMissions`, `piecesPortail`),
  `OngletDocumentsFiche.jsx` (nouveau, écran), `DocumentsMission.jsx` (propriété `suppression`, vraie par défaut :
  la fiche mission ne change pas), `crmV2Vue.mjs` (onglet Documents, « Patrimoine », clé « documents » → Documents),
  `FicheClientV2.jsx` (branchement ; Patrimoine seul), commentaires de `FicheDocuments.jsx` / `FichePatrimoine.jsx`,
  `scripts/verif-fiche-client-documents.mjs` (8 contrôles, lot `rapides-3`), entrée `journalMaj.js`. Vérifications
  adaptées : `verif-crm-fiche-client-bandeau`, `verif-crm-suivi-sur-place`, `verif-invest-crm-v2`,
  `verif-fiche-client-v1`, `verif-crm-mission-ensemble-allegee`, `verif-fiche-client-dossier`. En local : ces
  scripts, `verif-fiche-client-biens`, `verif-invest-documents-ecran`, `verif-invest-signature-notaire` et
  `verif-regroupement-verifications` verts.

**Choix faits**

- Acte : `acteSigneVue` sur les lignes « Acte authentique » de chaque mission, lues en une seule requête pour toutes
  les missions ; lien signé de 5 minutes sur le même bucket que `ActeSigne.jsx`. Aucun libellé recalculé.
- Avancement « X / Y pièces reçues » par `avancementPieces` (l'acte n'y entre pas, comme dans la mission).
- Aucune suppression nouvelle : dans la fiche client, Remplacer (qui efface l'ancien fichier), Retirer le fichier et
  Supprimer la ligne sont masqués ; ils restent dans la fiche mission.
- Pièces demandées dans l'espace client : celles de la collecte de l'étude au statut Demandé / Reçu / Validé /
  À vérifier (mêmes statuts que « Prêt pour le portail », le client voit les « Demandé ») ; les « À demander » ne sont
  pas montrées comme demandées. Dépôts : ceux que le client voit lui-même (à vérifier, accepté, refusé).
- Le panneau latéral « Documents du client » du Suivi reste ; depuis l'onglet Documents, la fiche s'y place.
- Données réelles (lecture seule du 18/12/2026) : 24 lignes de pièces sur 2 missions, 0 acte authentique, 0 dépôt du
  client, 6 clients avec une liste de pièces suivies, 1 client avec des pièces demandées dans son espace (3 demandées,
  11 reçues).

**Points en suspens** : aucun pour Matthieu.

### Tâche 7 — 18/12/2026 (sous-agent)

- Demande de fusion #889, branche `claude/fiche-client-t7-1797628701`. `src/access.js` inchangé, aucune policy ni
  fonction SECURITY DEFINER touchée, `src/Portail/` intact, rien d'ouvert au client (la fiche est dans la page
  « CRM Clients », mêmes personnes qu'avant).
- **Migration** `20261218212351_fiche_client_profil_validation` (purement additive) : colonnes facultatives
  `profil_valide_le` (timestamptz), `profil_valide_par_id` (uuid), `profil_valide_contenu` (jsonb, photo du profil
  validé) et `profil_sources` (jsonb, qui a saisi chaque champ) sur `invest_clients`. Vérifié avant : SQL relu (quatre
  `alter table … add column if not exists` + commentaires), colonnes absentes, policies existantes de la table
  (`invest_clients_membres` + `profero_collaborateurs_seulement`), aucun déclencheur ; vues dépendantes
  `portail_client` / `portail_recherche` / `invest_controle_dossiers` : les vues portail listent leurs colonnes (le
  client ne voit rien de nouveau) ; essai dans une transaction annulée (colonnes absentes après) ; `apply_migration` ;
  version 20261218212351 lue dans `supabase_migrations.schema_migrations` ; fichier renommé. Aucune reprise de données.
- Ce que voit le conseiller : onglets Dossier · Biens · Documents · **Profil**. Profil : bandeau de validation
  (« Profil validé le … par … » en vert ; « … — modifié depuis la validation » en orange avec « Modifié depuis :
  Apport, … » ; « Profil jamais validé ») et bouton « Valider le profil » ; « Projet et financement » (budget, apport,
  capacité d'emprunt) ; « Objectifs » (objectif, rendement minimum, horizon de détention, délai pour acheter, type de
  bien, secteur, travaux acceptés, fiscalité, freins / remarques) ; « Situation » (familiale, professionnelle, revenus,
  épargne, en lecture avec lien vers le patrimoine ou l'étude) ; sous chaque valeur, sa source (fiche client, étude,
  patrimoine) et qui l'a saisie ; puis le patrimoine, repris tel quel. Dossier : en haut « Nouvelle mission »,
  étude patrimoniale sans mission, préconisations ; dans chaque mission un bloc « Étapes et résumé de la mission »
  (champs de l'ancienne carte + chemin d'étapes lu sur place, déplié d'office pour la mission mise en avant) ; en bas
  les blocs de relation client de l'ancien Suivi.
- Fichiers : `ficheProfilVue.mjs` (+ façade, module pur), `profilEcriture.js` (écritures, une table),
  `OngletProfilFiche.jsx` (écran), `ficheOffres.mjs` (`capaciteEmprunt`, partagée), `ficheClientVue.mjs` (en-tête :
  `capaciteEmprunt`), `crmV2Vue.mjs` (onglets, redirections), `FicheClientV2.jsx`, `OngletDossierFiche.jsx` (bloc
  Étapes, listes de choix dans `ValeurModifiable`), `FicheMissions.jsx` (`sansCartes`), `pretPortail.mjs` (texte
  d'aide « onglet Dossier »), migration, `scripts/verif-fiche-client-profil.mjs` (8 contrôles, lot `rapides-3`), entrée
  `journalMaj.js`. Vérifications adaptées : `verif-crm-fiche-client-bandeau`, `verif-crm-fiche-client-dabord`,
  `verif-crm-mission-ensemble-allegee`, `verif-crm-suivi-sur-place`, `verif-fiche-client-biens`,
  `verif-fiche-client-documents`, `verif-fiche-client-dossier`, `verif-fiche-client-v1`, `verif-fiche-client-vue`,
  `verif-invest-crm-v2`, `verif-passerelles-lot1`, `verif-portail-messages`, `verif-portail-recap-hebdo`,
  `verif-portail-reponse-proposition`, `verif-portail-sans-reponse`.

**Choix faits**

- Champs réutilisés : budget (`budget_max`, et la colonne `budget` comme le « Dossier investisseur » du CRM), apport,
  objectif, rendement minimum, secteur (`zones`), délai (`urgence`), travaux, fiscalité, remarques : clés existantes de
  `strategie_data`, mêmes listes de choix que le « Dossier investisseur ». Nouvelles clés (sans migration, même objet) :
  `capacite_emprunt` (euros), `horizon`, `type_bien`. Chaque écriture relit la ligne fraîche et ne change que sa clé.
- Capacité d'emprunt : `capaciteEmprunt` (ficheOffres.mjs) est la seule lecture, pour l'en-tête, le Profil et la carte
  de mission ; champ structuré prioritaire, sinon texte libre de l'étude affiché tel quel (jamais converti) ; l'étude
  n'est pas modifiée.
- Situation, revenus, épargne : jamais recopiés (sinon deux chiffres pour la même chose). Revenus / épargne = patrimoine
  (mêmes montants que le bloc Patrimoine), sinon valeurs déclarées dans l'étude ; situation = étude, sinon la personne
  principale du patrimoine. Total incomplet : « total incomplet », jamais un montant.
- « Modifié depuis la validation » : photo des valeurs affichées au moment de la validation, comparée au profil
  actuel ; détecte une modification venue de n'importe quel écran (Profil, Dossier investisseur, patrimoine, étude).
  Une partie illisible n'est ni comptée comme modifiée ni validable.
- Valeur vide refusée (rien n'est effacé), 0 € refusé (absent = « non renseigné »).
- Suivi : retiré car tout a une place (voir ci-dessus) ; `FicheMissions` monté sans ses cartes (`sansCartes`) pour
  ne pas montrer deux fois les missions.

**Pour la tâche 8 (questionnaire du portail)** : le portail a déjà un questionnaire en 5 sections (`foyer`, `flux`,
`patrimoine`, `dettes`, `objectifs`, `src/Portail/portailChamps.mjs`) écrit dans `invest_portail_reponses`, validé par un
collaborateur puis appliqué à l'étude (`appliquerSection` → `invest_structuration_patrimoniale.donnees.collecte`) ;
réponses réelles : 2 (sections foyer et téléphone). Le Profil lit déjà la situation à ces chemins. Il manque, côté
client, les champs du Profil qui vivent dans `strategie_data` (budget, apport, capacité, horizon, type de bien, délai,
fiscalité…) : à ajouter au schéma `portail_schema_reponses()` (nouvelle section « profil » ou extension
d'« objectifs ») — c'est une modification de fonction de base côté portail, donc un arrêt pour Matthieu. Le client lit
déjà son budget, apport, objectif, secteur, rendement et travaux par la vue `portail_recherche`. À l'application d'une
réponse validée : écrire `profil_sources[champ] = { source: "client", le, par_id: <conseiller qui valide> }` (texte
« saisi par le client dans son espace » déjà prévu) ; aucune écriture directe du client dans `invest_clients`.

**Points en suspens** : aucun pour Matthieu dans cette tâche.
