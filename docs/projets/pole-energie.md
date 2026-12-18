# Projet : Pôle Énergie — climatisation (plan de lancement)

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Document source de François (fait foi pour le détail métier) :
`docs/projets/pole-energie-plan-lancement.pdf` (« Plan de lancement pôle
Énergie – climatisation », établi le 16/12/2026).
Projet précédent, en ligne : `docs/projets/profero-energie.md` (espace
Énergie, chantiers clim, fiche de mise en service signée + PDF).

> Sections de François rédigées par Claude à partir de son plan de lancement
> (partie 2, « Onglet Énergie de l'application »), **validées par François le
> 17/12/2026** (« Oui, valide et lance le parc d'équipements »). Claude ne les
> modifie plus.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Une seule saisie terrain (mise en service, entretien, contrôle, dépannage,
récupération) remplit tous les documents réglementaires et alimente un parc
d'équipements qui vit après le chantier : c'est la source des relances
d'entretien et du chiffre d'affaires récurrent. L'application sécurise aussi
l'audit de l'attestation de capacité (habilitations, outillage étalonné,
traçabilité des fluides) en bloquant les mises en service non conformes.

## Règles et invariants

- Ordre de développement du plan : 1. parc + interventions ; 2. fiche de mise
  en service + BSFF + étiquette ; 3. habilitations, outillage, stock de fluides
  + contrôles bloquants ; 4. entretien, contrats, relances ; 5. visite
  technique, dimensionnement, aides, tournées, indicateurs.
- Les briques existantes sont réutilisées (chantiers, clients, phasages,
  rapports, pointages, matériel, notifications, e-mails, ProGBat), pas
  dupliquées.
- Contrôles bloquants du plan :
  - technicien sans attestation d'aptitude valide : ni affectation à une
    intervention fluides, ni validation d'une mise en service ;
  - détecteur non étalonné ou attestation de capacité expirée : mise en
    service bloquée, alerte au responsable ;
  - fiche de mise en service incomplète : valeur et durée du tirage au vide,
    pression azote, kg chargés et 4 photos obligatoires avant clôture ;
  - charge incohérente (longueur de liaisons, notice) : alerte au-delà du
    seuil ;
  - dossier CEE : blocage si le devis est signé avant la date de l'offre CEE ;
  - TVA 5,5 % : seulement si le modèle coche les critères dans la
    bibliothèque.
- Une fiche ou une attestation signée ne se modifie plus (comme la fiche de
  mise en service actuelle).
- Les chiffres de Rénovation ne changent pas.

## Hors périmètre

- Les démarches hors application du plan (assurance, Kbis, formations,
  achats d'outillage, choix RGE, dépôt de l'attestation de capacité).
- Le formalisme exact des mentions de TVA réduite, la date limite de la
  déclaration annuelle et le montant des primes CEE : à confirmer par
  François avec l'expert-comptable, l'organisme agréé et les financeurs
  avant les tâches concernées.

## Description des étapes

1. **Parc d'équipements et interventions** — chaque unité d'une fiche de mise
   en service signée entre dans le parc (client, adresse, marque, modèle,
   n° de série, puissance, fluide, charge, t éq. CO₂ calculée, mise en
   service, fin de garantie) ; toute intervention (mise en service,
   entretien, contrôle d'étanchéité, dépannage, récupération) est rattachée à
   un équipement.
2. **Fiche de mise en service complète, BSFF et étiquette** — 4 photos et
   champs obligatoires avant clôture, étiquette fluide à imprimer, bordereau
   BSFF pré-rempli pour Trackdéchets.
3. **Habilitations, outillage, stock de fluides, contrôles bloquants** —
   fiche compétences par collaborateur, outillage fluides dans le module
   Matériel avec étalonnage, bouteilles suivies, coffre administratif
   (attestation de capacité, assurance, Kbis) avec échéances, blocages et
   registre / déclaration annuelle exportable.
4. **Entretien, contrats et relances** — contrats d'entretien, intervention
   d'entretien avec attestation envoyée par e-mail sous 15 jours, relances du
   plan (entretien à 23 mois, reconduction, contrôle d'étanchéité dû,
   étalonnage, attestations, assurance, CEE, fin de garantie).
5. **Visite technique, dimensionnement, aides, tournées, indicateurs** —
   visite sur mobile avec calcul de puissance, catalogue et ouvrages clim avec
   cadences (export ProGBat), dossiers d'aide CEE, tournées d'entretien par
   secteur, indicateurs du pôle.

## Validation automatique

Règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Premier découpage, à affiner au fil des lots. « Arrêt » = arrêt obligatoire
de CLAUDE.md (règle d'accès, stockage de fichiers, etc.).

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1.1 | Table du parc d'équipements + calcul t éq. CO₂ et fréquence du contrôle d'étanchéité (module pur) + page « Parc » dans Énergie | en ligne | Arrêt (règle d'accès de la nouvelle table + page) | Équipements listés avec t éq. CO₂ et prochain contrôle | n° 823 (fusionnée le 17/12/2026, migration appliquée) |
| 1.2 | À la signature d'une fiche de mise en service, ses unités entrent dans le parc (une seule fois) | en ligne | Contrôles verts | Fiche signée → équipements créés, sans doublon | n° 838 (fusionnée le 17/12/2026, migration appliquée) |
| 1.3a | Table des interventions rattachées au parc (mise en service, entretien, contrôle d'étanchéité, dépannage, récupération) ; la mise en service signée devient la première intervention ; saisie et validation au bureau | en ligne | Arrêt (règle d'accès de la nouvelle table) — accordé le 17/12 | Historique des interventions par équipement ; intervention « à valider » / « validée par le bureau » | n° 861 fusionnée (b82859f0), migration appliquée |
| 1.3b | Saisie des interventions par les techniciens sur téléphone (espace ouvrier), limitée aux équipements de leurs chantiers ; création seule, validation par le bureau | à faire (après 1.3a) | Arrêt (accès des ouvriers) | Un technicien ne voit que les équipements de ses chantiers et ne peut que créer | |
| A.1 | Ouvrir l'espace Énergie (et ses pages : Parc, interventions…) aux conducteurs | en ligne | Arrêt (droits d'accès) — accordé le 17/12 | Un conducteur ouvre Énergie et voit les chantiers clim et le parc ; commercial, comptable, chargé d'affaires : inchangé | n° 855 fusionnée (4a898698) ; seul Parc ouvert au conducteur |
| 2.1 | Photos obligatoires (4) et champs obligatoires avant signature de la fiche | en ligne | Arrêt (stockage des photos) | Signature impossible sans les 4 photos | n° 846 (fusionnée le 17/12/2026, migration additive appliquée) |
| 2.2 | Étiquette fluide à imprimer depuis la fiche signée | en ligne | Contrôles verts | Étiquette PDF conforme | n° 844 (fusionnée le 17/12/2026, sans migration) |
| 2.3 | BSFF pré-rempli et envoyé à Trackdéchets | à faire | Arrêt (accès réseau + clé Trackdéchets) | Bordereau créé dans Trackdéchets en bac à sable | |
| 3.1 | Fiche compétences par collaborateur (aptitude, catégorie, habilitation électrique, échéances, PDF) | en ligne | Arrêt (stockage des PDF, règle d'accès) — accordé le 17/12 | Technicien non habilité refusé sur une intervention fluides | n° 848 fusionnée (189d5c97), migration appliquée (renommée 20261217233100) |
| 3.2 | Outillage fluides dans le module Matériel (n° de série, étalonnage) | en ligne | Contrôles verts / migration additive | Détecteur non étalonné signalé | n° 845 (fusionnée le 17/12/2026, migration additive appliquée) |
| 3.3 | Coffre administratif (attestation de capacité, assurance, Kbis) avec échéances | en ligne | Arrêt (stockage, règle d'accès) — accordé le 17/12 | Attestation expirée → mise en service bloquée | n° 847 fusionnée (0e1b4239), migration appliquée (renommée 20261217233200) |
| B.1 | Contrôles bloquants sur la fiche de mise en service : signature refusée si technicien non habilité (3.1), outillage fluides non conforme (3.2) ou attestation de capacité expirée (3.3) ; motif affiché | en ligne | Contrôles verts (aucune règle d'accès nouvelle) | Fiche refusée avec le motif ; fiche conforme signable | n° 869 fusionnée (2f1cf603), sans migration |
| 3.4 | Stock de bouteilles de fluide (poids entrée / sortie, chantier, retour) | en ligne | Arrêt (règle d'accès) | Bilan par bouteille juste || n° 872 fusionnée (67fb77fe), migration appliquée (version 20261218010404) |
| 3.5 | Registre et déclaration annuelle des fluides (export) | en ligne | Contrôles verts | Export du cumul achetés / chargés / récupérés / stockés | n° 874 fusionnée (426c566b), sans migration |
| 4.1 | Contrats d'entretien (formule, prix, échéance, prochaine visite) | en ligne | Arrêt (règle d'accès) | Contrat lié aux équipements || n° 871 fusionnée (bc235a2a), migration appliquée (version 20261218032458) |
| 4.2 | Attestation d'entretien envoyée par e-mail sous 15 jours | en attente de François | Contrôles verts | E-mail envoyé à la clôture | n° 876 (17/17 verts, non fusionnée, migration 20261218120000 non appliquée) |
| 4.3 | Relances et notifications du plan | en ligne | Contrôles verts | Alertes aux bonnes échéances | n° 875 fusionnée (89a2650c), sans migration |
| 5.x | Visite technique, catalogue clim, dossiers CEE, tournées, indicateurs (découpage détaillé au lot 5) | à faire | — | — | |

## Journal des décisions

- **17/12/2026** — Projet proposé par Claude à partir du plan de lancement de
  François, après la fin du projet `profero-energie` (accord de François :
  « oui »). En attente de validation des sections de François et des
  réponses aux questions ci-dessous.
- **17/12/2026** — François valide le projet et lance la tâche 1.1 (« Oui,
  valide et lance le parc d'équipements »). Les trois questions (saisie
  technicien sur téléphone, accès à Énergie, compte Trackdéchets) restent sans
  réponse : en attendant, on garde l'existant — accès au parc pour le bureau,
  pas pour les ouvriers, espace Énergie réservé à l'admin. Les questions seront
  reposées avant les tâches qu'elles bloquent (1.3 pour la saisie technicien,
  2.3 pour Trackdéchets).

- **17/12/2026** — Tâche 1.1 préparée (demande de fusion n° 823), **non
  fusionnée, migration non appliquée** : arrêt obligatoire (règle d'accès de
  la nouvelle table). Vérifié sur la base en lecture seule : aucune table du
  parc n'existe ; 0 fiche de mise en service. Choix techniques :
  - table `energie_equipements` (pas « chantier_… » : le parc vit après le
    chantier ; famille des futures tables du pôle) ; une ligne par unité ;
    client = fiche `clients` facultative + nom affiché ; chantier et fiche de
    mise en service facultatifs, en `on delete restrict` ; rang de l'unité
    dans la fiche + index unique (une unité de fiche n'entre qu'une fois :
    préparé pour la tâche 1.2) ; t éq. CO₂ non stockée (calculée par le
    module pur) ; aucune suppression, « retiré du parc » = date + motif ;
  - module pur `src/Energie/parcEquipements.mjs` : nouveau dossier
    `src/Energie/` pour ce qui est propre à l'espace (comme `src/Division/`
    pour Profero Plan) ; PRP du règlement (UE) 517/2014 (valeurs du plan :
    R32 = 675) ; pour une unité intérieure sans charge, « non calculable »
    avec l'indication de saisir la charge du circuit sur l'unité extérieure ;
  - page : moyen trouvé **sans toucher `src/access.js` ni la base** — module
    `src/Energie/pagesEnergie.mjs` : la page « energie-parc » n'existe que
    dans l'espace Énergie et suit la règle d'entrée dans l'espace
    (`aAccesProferoEnergie`, admin seul) ; dans Rénovation elle est retirée
    de tous les menus et refusée, même si elle était enregistrée en base.
    Elle n'apparaît pas dans Réglages → Accès (matrice de Rénovation). C'est
    tout de même un nouveau droit d'ouverture de page : inclus dans la
    question à François ;
  - la page reçoit la liste des chantiers d'exploitation de l'espace
    (chantiers clim, terminés compris), règle `verif-chantier-actif` ;
  - filet `verif-division-page` adapté au nouveau `canAccess` (même règle
    pour Rénovation).

- **17/12/2026** — Réponse de François à la question de la tâche 1.1 :
  « Oui, applique la règle et mets en ligne ». Migration
  `energie_parc_equipements` appliquée telle quelle (table absente avant ;
  après : enregistrée, RLS active, 2 règles — `profero_collaborateurs_seulement`
  RESTRICTIVE, « parc equipements bureau » PERMISSIVE —, droits
  `authenticated=arw`, aucun droit anon, 0 ligne). Conflit sur le journal des
  mises à jour avec main résolu (entrées des deux côtés conservées), 18
  contrôles verts, demande de fusion n° 823 fusionnée, déploiement Vercel
  terminé, application en ligne (200).
- **17/12/2026** — Point à faire confirmer par François auprès de l'organisme
  agréé : valeurs de PRP à retenir (règlement 517/2014, celles du plan, ou
  règlement 2024/573). Une seule table à changer dans
  `src/Energie/parcEquipements.mjs`.

- **17/12/2026** — Tâche 1.2 en ligne (demande de fusion n° 838). Choix :
  **déclencheur ordinaire en base** (option b), pas d'ajout côté
  application : l'ajout au parc se fait dans la même transaction que la
  signature (tout ou rien), donc aucune perte possible en cas de coupure et
  aucun rattrapage à maintenir ; il s'exécute avec les droits de
  l'utilisateur, et la règle « bureau » qui autorise à signer est la même que
  celle qui autorise à écrire dans le parc. Aucune fonction SECURITY DEFINER,
  aucune règle d'accès, aucun droit ajouté. Fiche refaite : à la signature de
  la nouvelle fiche, les équipements de l'ancienne sont « retirés du parc »
  (logique proposée, retenue : l'historique reste, l'unité n'est comptée
  qu'une fois). Fin de garantie et puissance : absentes de la fiche, laissées
  vides. Migration renommée `20261217230000_…` (l'horodatage `200000` avait
  été pris sur main entre-temps). Contrôle `verif-relances-notification` (rouge
  aussi sur main, entrée du journal plus en tête) : corrigé par son
  propriétaire sur main, sa version reprise à la fusion.
- **17/12/2026** — Constat pendant la tâche 1.2 : une demande de fusion
  « Pôle Énergie, tâche 3.2 : outillage fluides avec étalonnage dans le
  Matériel » (n° 845) a été fusionnée sur main par une autre session, alors
  que le tableau indique 3.2 « à faire ». Statut non modifié ici : à vérifier
  par la session principale.

- **17/12/2026** — Décision de François : « Lance toutes les tâches qui
  peuvent être lancées en simultané pour gagner du temps ». Dérogation, pour ce
  projet, aux règles « une tâche à la fois » et « une tâche ne démarre que si
  la précédente est en ligne » de CLAUDE.md. Mise en œuvre : un sous-agent par
  tâche, chacun dans son propre espace de travail et sur sa propre branche
  (`claude/energie-<sujet>`), sans toucher aux fichiers projet (mis à jour par
  la session principale). Lancées en parallèle : 2.1, 2.2, 3.1, 3.2, 3.3 (1.2
  déjà en cours). Non lancées : 1.3 (réponse de François attendue sur la saisie
  technicien), 2.3 (compte et clé Trackdéchets), 3.4, 3.5, lots 4 et 5
  (dépendent des précédentes). Le branchement des contrôles bloquants sur la
  fiche de mise en service est reporté après 3.1, 3.2 et 3.3, pour éviter des
  modifications concurrentes de la fiche. Les questions d'accès (2.1, 3.1, 3.3)
  seront posées ensemble.
- **17/12/2026** — Tâche 3.2 en ligne (n° 845), vérifiée par la session
  principale (fusionnée, déploiement terminé, application 200). Le module
  Matériel existait (table `materiel`, 188 outils) : 5 colonnes ajoutées, aucune
  règle d'accès ni page nouvelle. `peutMettreEnService` (outillage) à brancher
  avec les contrôles bloquants. À faire par François : classer ses outils
  fluides réels (détecteur avec date d'étalonnage) dans la page Matériel.
- **17/12/2026** — Tâche 1.2 vérifiée en ligne par la session principale
  (n° 838, déploiement terminé, application 200). Le point « 3.2 à vérifier »
  noté par l'agent de la tâche 1.2 est levé : 3.2 a été lancée en parallèle par
  la session principale.

- **17/12/2026** — Tâche 2.2 en ligne (n° 844), vérifiée par la session
  principale (fusionnée, déploiement terminé, application 200). Étiquette PDF
  105 × 74 mm, une par unité extérieure, tirée du contenu signé ; avec plusieurs
  unités extérieures, la charge de chacune s'imprime « non renseigné » (la fiche
  n'a qu'une charge par installation : saisie d'une charge par circuit à
  envisager). À confirmer par François : raison sociale exacte à imprimer
  (aujourd'hui « Profero », fixé dans le code).

- **17/12/2026** — Réponses de François aux questions de la tâche 1.3 :
  1. les techniciens saisissent les interventions sur leur téléphone, et ne
     voient que les équipements de leurs chantiers ;
  2. une intervention saisie par un technicien est validée par le bureau ;
  3. les conducteurs ont aussi accès à l'espace Énergie.
  Conséquences sur le plan : 1.3 est découpée en 1.3a (interventions, bureau)
  et 1.3b (saisie technicien sur téléphone, après 1.3a) ; nouvelle tâche A.1
  (ouvrir Énergie aux conducteurs). 1.3a et A.1 sont lancées en parallèle ;
  toutes deux touchent aux droits d'accès : préparées, puis présentées à
  François avant mise en ligne (arrêt obligatoire). Rappel : depuis la
  tâche 3 du projet précédent, les chantiers clim ne sont plus visibles dans
  Rénovation ; A.1 les rend à nouveau visibles aux conducteurs, dans Énergie.

- **17/12/2026** — Coupure (limite d'utilisation atteinte) pendant le travail
  en parallèle ; reprise des cinq agents interrompus après vérification de
  l'état réel : la migration des photos (2.1) avait été appliquée avant la
  coupure ; contrôlée conforme par la session principale (colonne `photos` +
  déclencheur ordinaire non SECURITY DEFINER ; aucune règle d'accès nouvelle ;
  bucket `securite-preuves` réutilisé : bureau en lecture/ajout, ouvriers
  limités aux dossiers de la fiche sécurité, aucune suppression).
- **17/12/2026** — Tâche 2.1 en ligne (n° 846), vérifiée (fusionnée, incluse
  dans le déploiement réussi de main 48ad0a8a, application 200). À valider par
  François : la liste des 4 photos (unité extérieure, unité(s) intérieure(s),
  manomètre/vacuomètre pendant le tirage au vide, plaque signalétique ou
  étiquette fluide) — changer la liste demande une petite migration.
- **17/12/2026** — Prêtes, en attente de François (arrêt obligatoire) : 3.1
  habilitations (n° 848 : table + dossier privé `energie-habilitations` admin
  seul), 3.3 coffre (n° 847 : table + dossier privé `energie-coffre` bureau),
  A.1 conducteurs (n° 855 : aucun changement en base). Constat A.1 : aucun
  compte n'a aujourd'hui le rôle « conducteur » (4 admin, 5 commercial,
  1 comptable, 10 ouvrier, 1 agent_edl) : question à François.
  Point technique à l'application : 3.1 et 3.3 redéfinissent toutes deux la
  règle commune du stockage avec un garde-fou sur la liste exacte des
  dossiers ; la seconde appliquée devra inclure le dossier de la première. Les
  deux fichiers de migration portent le même horodatage (20261217233000) : à
  renuméroter avant fusion.

- **17/12/2026** — Tâche 1.3a prête (n° 861), en attente de François (table
  `energie_interventions`, règle bureau, verrou ordinaire, nouveau déclencheur
  « mise en service = première intervention », page Interventions admin).
  Vérifié par la session principale : la table n'existe pas en base (l'essai
  en transaction annulée de l'agent n'a pas abouti : à refaire avant
  d'application). Questions groupées posées à François pour 1.3a, 3.1, 3.3 et
  A.1, plus : rôle des conducteurs (aucun compte « conducteur »), kg chargés à
  la mise en service = complément de charge (à confirmer avec l'organisme
  agréé), 1.3b planning passé seul ou futur aussi.

- **17/12/2026** — Réponse de François aux questions groupées : « Oui,
  applique les quatre et mets en ligne » (1.3a interventions, 3.1
  habilitations, 3.3 coffre, A.1 conducteurs). Application dans l'ordre 1.3a,
  3.1, 3.3, A.1, une à la fois, avec vérification de la base avant / après.
  Restent sans réponse : rôle des conducteurs (aucun compte « conducteur »),
  kg chargés = complément de charge, 1.3b planning passé ou futur.

- 17/12/2026 — 1.3a, 3.1, 3.3 et A.1 mises en ligne dans cet ordre (n° 861, 848, 847, 855). Deux migrations renommées (233100, 233200) car leur horodatage 233000 était déjà pris sur main ; garde-fou de la migration coffre adapté (exige 7 buckets, recrée la règle avec 8, refuse de retirer energie-habilitations). Vérifié en base par la session principale : 3 tables avec RLS, chacune `profero_collaborateurs_seulement` (RESTRICTIVE) + règle bureau ; buckets energie-habilitations (admin seul, lecture + dépôt) et energie-coffre (bureau, lecture + dépôt) privés, sans modification ni suppression ; règle commune storage à 8 buckets ; aucune SECURITY DEFINER. src/access.js inchangé.

- 17/12/2026 — François : « D'accord, continue ». Ajout de la tâche B.1 (contrôles bloquants), qui relie 3.1, 3.2 et 3.3 à la fiche ; elle découle des preuves de réussite de 3.1 et 3.3 du tableau.

- 17/12/2026 — B.1 en ligne (n° 869) : contrôle à l'écran seulement, pas de garde-fou en base (il aurait fallu réécrire les règles des modules en SQL, recalcul parallèle interdit). Signataires = bureau, qui lit déjà les 4 tables concernées : aucun droit ouvert. Limite : la fiche n'enregistre pas le détecteur utilisé.
- 17/12/2026 — Lancement en parallèle (décision du 17/12) de 3.4 (stock de bouteilles) et 4.1 (contrats d'entretien) : nouvelles tables, donc arrêt avant application. 3.5 attend 3.4, 4.2 attend 4.1.

- 17/12/2026 — 4.1 prête (n° 871) : arrêt pour la règle d'accès de 2 nouvelles tables (energie_contrats_entretien, energie_contrats_equipements), même modèle que energie_equipements, page admin seul. Question posée à François avec celle de 3.4.

- 17/12/2026 — 3.4 prête (n° 872) : arrêt pour la règle d'accès de 2 nouvelles tables (energie_bouteilles, energie_bouteilles_mouvements), même modèle que energie_equipements, page « Stock fluides » admin seul. Limites : correction d'un mouvement pas encore à l'écran ; n° de bouteille non unique (relivraison possible).
- **Question en attente (17/12/2026)** : « J'applique pour le stock de bouteilles (n° 872) et les contrats d'entretien (n° 871) la même règle d'accès que pour le parc (bureau oui, ouvriers non, aucune suppression), avec les pages Stock fluides et Contrats visibles par vous seul, et je mets en ligne ? »

- 18/12/2026 — François : « Oui » à la question ci-dessus (règle d'accès bureau pour 3.4 et 4.1, pages admin seul, mise en ligne).

- 18/12/2026 — 3.4 et 4.1 en ligne. Vérifié par la session principale : 4 tables avec RLS, `profero_collaborateurs_seulement` + règle bureau, authenticated=arw, rien pour anon. Lancement en parallèle de 3.5 (registre annuel, s'appuie sur 3.4) et 4.3 (relances dans l'application) ; 4.2 (e-mail d'attestation) après 4.3.

- 18/12/2026 — 3.5 en ligne (n° 874) : bouton « Registre annuel » dans Stock fluides (pas de nouvelle page), source unique = pesées des bouteilles ; interventions sans sortie de bouteille listées « à rapprocher » sans être comptées. Questions à François : format accepté par l'organisme agréé (CSV ou PDF) ; source du chiffre « chargés » (pesées ou interventions).

- 18/12/2026 — 4.3 en ligne (n° 875) : tableau « À faire » en tête du Parc, filtré par les droits de pages existants. Délais du plan ; seul choix propre : contrôle d'étanchéité annoncé 1 mois avant. Questions à François : relance entretien 23 mois aussi sans contrat ? contrôle d'étanchéité 1 mois avant ou le jour même ? garder la ligne « fin de garantie à compléter » ? Lancement de 4.2.

- 18/12/2026 — 4.2 prête (n° 876) : e-mail via le relais existant /api/send-email (rien de nouveau) ; arrêt car l'intervention validée est verrouillée (1.3a), d'où une table nouvelle energie_attestations_entretien (registre des envois, insertion seule, déclencheur ordinaire de verrou) avec règle bureau = arrêt. Avant application : essai en transaction annulée sur la vraie base. Délai de 15 jours compté depuis la date de l'entretien. Envoi au clic, pas automatique.
- **Question en attente (18/12/2026)** : « J'applique au registre des envois d'attestations d'entretien la même règle d'accès que pour les interventions (bureau oui, ouvriers non, ni modification ni suppression) et je mets en ligne ? »

## Comptes rendus

### Avant lancement — questions à François (17/12/2026) — sans réponse au lancement, voir journal

1. Les techniciens saisissent-ils les interventions sur leur téléphone
   (espace ouvrier) ? Aujourd'hui, les ouvriers n'ont pas accès aux fiches de
   mise en service.
2. L'espace Énergie reste-t-il réservé à l'admin, ou faut-il l'ouvrir à
   d'autres rôles (lesquels) ?
3. Le compte Trackdéchets de Profero est-il créé ? Il faudra une clé d'accès
   pour la tâche 2.3.

### Tâche 1.1 — parc d'équipements clim (17/12/2026) — en ligne

- **Ce qui changera** : dans l'espace Profero Énergie, une entrée « Parc »
  dans le menu ouvre la page « Parc d'équipements » : une ligne par unité
  (client, adresse, marque et modèle, type d'unité, n° de série, puissance,
  fluide, charge, t éq. CO₂, fréquence et prochain contrôle d'étanchéité,
  garantie). Filtres : client ou adresse, fluide (dont « inconnu ou non
  renseigné »), « Contrôle dû », « Afficher les équipements retirés ».
  « Nouvel équipement » et « Modifier » ouvrent le formulaire (client
  existant ou nom saisi, adresse, chantier facultatif). Pas de suppression :
  case « Retiré du parc » avec date et motif obligatoires.
- **Calculs** (exemple issu des tests, données fictives) : 1 kg de R32 →
  « 0,675 t éq. CO₂ », « Aucun contrôle obligatoire » ; 2,4 kg de R410A →
  5,01 t, annuel ; 24 kg de R410A → semestriel ; 130 kg de R404A →
  trimestriel. Fluide inconnu ou charge vide → « t éq. CO₂ non calculable
  (…) », fréquence et prochain contrôle « inconnus », jamais « aucun ».
  Prochain contrôle = mise en service + 12, 6 ou 3 mois ; « Contrôle dû
  depuis le … » si la date est passée (aucun contrôle n'est encore
  enregistré : ce sera la tâche 1.3) ; date de mise en service vide →
  « prochain contrôle inconnu ».
- **Migration** `20261217180000_energie_parc_equipements` (écrite, **non
  appliquée**) : une table nouvelle `energie_equipements`, rien d'autre de
  modifié. Vérifié sur la base : la table n'existe pas.
- **Règle d'accès à valider** (identique à la fiche de mise en service) :
  aucun accès anonyme ; collaborateurs du bureau (tous sauf les ouvriers) :
  lire, créer, modifier ; personne ne peut supprimer ; ouvriers et comptes
  sans fiche collaborateur : rien.
- **Qui verra la page** : l'administrateur seul — non par l'auto-grant de
  `loadAccessConfig` (la page n'est pas dans `src/access.js`), mais parce
  qu'elle suit la règle d'entrée dans l'espace Énergie (admin seul). Autres
  rôles (conducteur, commercial, comptable, chargé d'affaires, super_admin,
  ouvrier) : non, quelle que soit la configuration en base
  (`planning_config.access_pages_renovation`, vérifiée : rôles admin,
  ouvrier, comptable, commercial, conducteur, super_admin, charge_affaires ;
  aucune page Énergie). Jamais dans Rénovation.
- **Non touché** : `src/access.js`, configuration en base, rôles, fonctions
  SECURITY DEFINER, règles existantes.
- **Contrôles** : `verif-energie-parc` (base embarquée, données fictives) ;
  18 contrôles GitHub verts sur la demande de fusion n° 823 (prête à
  fusionner, non fusionnée).
- **Journal des mises à jour** : « Profero Énergie : parc d'équipements
  clim ».
- **Pour la tâche 1.2** : remplir `mise_en_service_id` + `mise_en_service_unite`
  (rang de l'unité dans `contenu_signe`) — l'index unique empêche les
  doublons ; la fiche n'a qu'une charge pour tout le circuit : la porter sur
  l'unité extérieure, laisser les intérieures sans charge ; fluide « autre »
  → reprendre la précision ; client et adresse depuis le contenu signé ;
  la fin de garantie n'est pas sur la fiche (reste vide, « non
  renseignée »). Point à confirmer par François avec l'organisme agréé :
  PRP du règlement 517/2014 (ceux du plan) ou valeurs mises à jour du
  règlement 2024/573 (une seule table à changer).
- **Question à François** (réponse en une phrase) : **« J'applique la règle
  d'accès du parc (identique à la fiche de mise en service : bureau oui,
  ouvriers non, aucune suppression), j'ajoute la page « Parc » visible pour
  l'admin seul (dans l'espace Énergie uniquement) et je mets en ligne ? »**

### Tâche 1.2 — les unités d'une fiche signée entrent dans le parc (17/12/2026) — en ligne

- **Ce qui change** : quand le client signe une fiche de mise en service clim
  (espace Énergie, page Chantiers), chacune de ses unités apparaît dans la
  page « Parc », une seule fois, à partir du contenu signé (jamais du
  brouillon) : client, adresse, chantier, type d'unité, marque, modèle, n° de
  série, fluide (la précision pour un fluide « autre »), date de mise en
  service (date d'intervention, sinon date de signature). Puissance et fin de
  garantie ne sont pas sur la fiche : « non renseignées », à compléter avec
  « Modifier ». Mention « Issu d'une fiche de mise en service signée ».
- **Charge** : la charge du circuit (charge usine + complément) va sur l'unité
  extérieure ; les intérieures affichent « t éq. CO₂ non calculable — charge
  portée par l'unité extérieure » et « Contrôle d'étanchéité suivi sur l'unité
  extérieure du circuit ». Plusieurs unités extérieures : aucune ne reçoit la
  charge, bandeau « Charge du circuit à répartir » sur la page Parc.
- **Fiche refaite** : à la signature de la nouvelle fiche, les équipements de
  l'ancienne passent « Retiré du parc — Remplacé par la mise en service du
  JJ/MM/AAAA ». Un brouillon n'ajoute rien.
- **Client absent** : si ni la fiche ni le chantier ne donnent de client, le
  nom affiché est « Client non renseigné (chantier « … ») » (l'absence reste
  visible).
- **Migration** `20261217230000_energie_parc_alimentation` (enregistrée en base
  sous `20261217124429`) : une fonction de déclencheur ordinaire
  (`energie_parc_depuis_mise_en_service`, search_path vide, pas SECURITY
  DEFINER) et un déclencheur `chantier_mises_en_service_clim_vers_parc`.
  Vérifié : SQL relu (uniquement des créations) ; objets absents avant ; essai
  dans une transaction annulée sur la base (fiche d'essai : 2 équipements,
  1,5 kg sur l'extérieure, rien conservé) ; après : migration enregistrée,
  fonction non SECURITY DEFINER, déclencheur en place, règles d'accès (4 sur
  les deux tables) et droits du parc inchangés (`authenticated=arw`).
- **Base réelle** (requête du 17/12/2026) : 0 fiche de mise en service (donc
  0 signée), 0 équipement au parc. Aucune reprise de données nécessaire.
- **Qui voit quoi** : rien de changé (page Parc dans l'espace Énergie, admin
  seul ; table lisible et modifiable par le bureau). `src/access.js`, rôles et
  règles d'accès non touchés.
- **Contrôles** : 18 contrôles GitHub verts, dont la nouvelle vérification
  `verif-energie-parc-alimentation` (base embarquée, données fictives :
  signer crée les équipements, pas de doublon, charge sur l'extérieure,
  plusieurs extérieures, fluide « autre », fiche refaite, brouillon, ouvrier
  refusé, retour arrière). Déploiement Vercel terminé, application en ligne
  (200).
- **Journal des mises à jour** : « Profero Énergie : les unités d'une fiche de
  mise en service signée entrent dans le parc ».
- **Pour la tâche 1.3 (interventions)** :
  - la mise en service signée pourra devenir la première intervention de
    chaque équipement : même déclencheur (ajouter l'insertion de
    l'intervention) ou un second, ordinaire lui aussi ;
  - le prochain contrôle d'étanchéité devra partir du dernier contrôle
    (`prochainControle` accepte déjà `dateReference`) ;
  - **décisions de François nécessaires avant de coder** :
    1. les techniciens saisissent-ils les interventions sur leur téléphone
       (espace ouvrier) ? Aujourd'hui les ouvriers n'ont accès ni aux fiches
       de mise en service ni au parc (règle « bureau ») ; leur ouvrir la
       saisie veut dire une nouvelle règle d'accès (arrêt obligatoire) :
       lecture du parc limitée à leurs chantiers ou à tout le parc ? création
       d'interventions seulement, sans modification ni suppression ?
    2. qui valide une intervention saisie par un technicien (bureau ou
       signature du client sur place) ?
    3. l'espace Énergie reste-t-il réservé à l'admin (les conducteurs
       devront-ils voir le parc et les interventions) ?

### Tâches 1.3a, 3.1, 3.3, A.1 — interventions, habilitations, coffre, conducteurs (17/12/2026) — en ligne

- Interventions : chaque équipement du parc a son historique (mise en service, entretien, contrôle d'étanchéité, dépannage, récupération), à valider par le bureau. Page visible admin seul.
- Habilitations : fiche par collaborateur avec échéances et PDF. Page et documents admin seul.
- Coffre administratif : attestation de capacité, assurance, Kbis avec échéances. Page admin seul ; documents lisibles par le bureau.
- Conducteurs : ils entrent dans Énergie et ne voient que le Parc (aucun compte conducteur n'existe aujourd'hui).
- Base : 0 ligne dans les 3 nouvelles tables (rien à reprendre). Site en ligne, répond normalement.
- Reste à brancher : les contrôles bloquants sur la fiche de mise en service (habilitation, outillage, coffre).

### Tâche B.1 — contrôles bloquants avant signature (17/12/2026) — en ligne

- Encadré « Contrôles réglementaires avant signature » sur la fiche : habilitation A1 / A1 HC du technicien, au moins un détecteur de fuites étalonné à jour, attestation de capacité en vigueur.
- Chaque point : Conforme / Bloquant / Non renseigné / Lecture impossible, avec motif. Avertissement (sans blocage) si échéance proche.
- Contrôle à l'écran, refait juste avant l'enregistrement de la signature ; aucune migration, aucun droit ajouté.
- Base au 17/12 : 0 habilitation, 0 document au coffre, 0 outil fluides, 0 fiche. Dès la première fiche, la signature sera refusée tant que ces trois éléments ne sont pas saisis.
- Technicien retrouvé par son nom dans les collaborateurs du planning (8 ouvriers listés, 7 retrouvés).

### Tâches 3.4 et 4.1 — stock de bouteilles et contrats d'entretien (18/12/2026) — en ligne

- Stock fluides : bouteilles, mouvements pesés, kg restants calculés (« non calculable » si pesée manquante), stock par fluide, incohérences signalées. Page admin seul.
- Contrats d'entretien : formule, prix annuel, reconduction, équipements couverts, prochaine visite depuis le dernier entretien validé, total annuel (contrat sans prix compté à part). Page admin seul.
- Base : 4 nouvelles tables, 0 ligne ; règles identiques au parc ; aucune SECURITY DEFINER créée (115 avant et après).

### Tâche 3.5 — registre annuel des fluides (18/12/2026) — en ligne

- Par année et par fluide : achetés, chargés, récupérés, rendus au fournisseur, stock au 31/12 ; export CSV pour l'organisme agréé (mention « provisoire » si l'année n'est pas finie).
- Source unique : pesées des bouteilles (bilan de 3.4). Donnée manquante → « au moins … — partiel » avec bouteilles en cause, jamais 0.
- Base au 18/12 : 0 bouteille, registre 2026 vide.

### Tâche 4.3 — relances « À faire » (18/12/2026) — en ligne

- Tableau repliable en tête de la page Parc : contrôles d'étanchéité, fins de garantie (2 mois), contrats à reconduire (1 mois), entretiens dus (23 mois pour visite bisannuelle), habilitations et attestation de capacité (6 mois), étalonnages (1 mois), autres documents du coffre (60 jours), interventions à valider.
- Chacun ne voit que les rubriques des pages qu'il peut déjà ouvrir (conducteur : étanchéité et garanties).
- Aujourd'hui : 3 lignes « à compléter » pour l'admin (attestation de capacité, attestation d'aptitude, détecteur de fuites).
