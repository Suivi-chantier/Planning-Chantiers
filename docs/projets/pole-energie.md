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
| 1.2 | À la signature d'une fiche de mise en service, ses unités entrent dans le parc (une seule fois) | en cours | Contrôles verts | Fiche signée → équipements créés, sans doublon | |
| 1.3 | Table des interventions rattachées au parc ; la mise en service devient une intervention ; saisie entretien / contrôle / dépannage / récupération | à faire | Arrêt (règle d'accès) | Historique des interventions par équipement | |
| 2.1 | Photos obligatoires (4) et champs obligatoires avant signature de la fiche | à faire | Arrêt (stockage des photos) | Signature impossible sans les 4 photos | |
| 2.2 | Étiquette fluide à imprimer depuis la fiche signée | à faire | Contrôles verts | Étiquette PDF conforme | |
| 2.3 | BSFF pré-rempli et envoyé à Trackdéchets | à faire | Arrêt (accès réseau + clé Trackdéchets) | Bordereau créé dans Trackdéchets en bac à sable | |
| 3.1 | Fiche compétences par collaborateur (aptitude, catégorie, habilitation électrique, échéances, PDF) | à faire | Arrêt (stockage des PDF, règle d'accès) | Technicien non habilité refusé sur une intervention fluides | |
| 3.2 | Outillage fluides dans le module Matériel (n° de série, étalonnage) | à faire | Contrôles verts / migration additive | Détecteur non étalonné signalé | |
| 3.3 | Coffre administratif (attestation de capacité, assurance, Kbis) avec échéances | à faire | Arrêt (stockage, règle d'accès) | Attestation expirée → mise en service bloquée | |
| 3.4 | Stock de bouteilles de fluide (poids entrée / sortie, chantier, retour) | à faire | Arrêt (règle d'accès) | Bilan par bouteille juste | |
| 3.5 | Registre et déclaration annuelle des fluides (export) | à faire | Contrôles verts | Export du cumul achetés / chargés / récupérés / stockés | |
| 4.1 | Contrats d'entretien (formule, prix, échéance, prochaine visite) | à faire | Arrêt (règle d'accès) | Contrat lié aux équipements | |
| 4.2 | Attestation d'entretien envoyée par e-mail sous 15 jours | à faire | Contrôles verts | E-mail envoyé à la clôture | |
| 4.3 | Relances et notifications du plan | à faire | Contrôles verts | Alertes aux bonnes échéances | |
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
