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
| 1.1 | Table du parc d'équipements + calcul t éq. CO₂ et fréquence du contrôle d'étanchéité (module pur) + page « Parc » dans Énergie | en cours | Arrêt (règle d'accès de la nouvelle table) | Équipements listés avec t éq. CO₂ et prochain contrôle | |
| 1.2 | À la signature d'une fiche de mise en service, ses unités entrent dans le parc (une seule fois) | à faire | Contrôles verts | Fiche signée → équipements créés, sans doublon | |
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

## Comptes rendus

### Avant lancement — questions à François (17/12/2026) — sans réponse au lancement, voir journal

1. Les techniciens saisissent-ils les interventions sur leur téléphone
   (espace ouvrier) ? Aujourd'hui, les ouvriers n'ont pas accès aux fiches de
   mise en service.
2. L'espace Énergie reste-t-il réservé à l'admin, ou faut-il l'ouvrir à
   d'autres rôles (lesquels) ?
3. Le compte Trackdéchets de Profero est-il créé ? Il faudra une clé d'accès
   pour la tâche 2.3.
