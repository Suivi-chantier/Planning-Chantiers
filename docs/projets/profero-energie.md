# Projet : Profero Énergie — pose et mise en service de climatisation

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François rédigées par Claude d'après ses réponses du 16/12/2026,
> **validées par François le 16/12/2026** (« Oui », voir le journal). Claude ne
> les modifie plus.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Profero Énergie est une branche de Profero Rénovation, réservée à la pose et à
la mise en service de climatisations.

- Elle s'ouvre depuis la carte « Profero Énergie » du portail (déjà en ligne,
  marquée « Bientôt disponible »).
- On y retrouve les mêmes outils que dans Rénovation (planning, commandes,
  équipe, comptes rendus…), mais uniquement pour les chantiers marqués
  « clim ». Un chantier clim n'apparaît plus dans Rénovation.
- Chaque pose se termine par une fiche de mise en service propre à la clim
  (matériel posé, fluide, charge, contrôle d'étanchéité, mesures), signée par le
  client et exportée en PDF à la charte Profero.
- Pour l'instant, seul l'administrateur peut entrer dans l'espace Énergie.

## Règles et invariants

- Aucun calcul de Rénovation ne change : les chiffres d'un chantier (marge,
  heures, commandes) restent identiques, qu'il soit affiché dans Rénovation ou
  dans Énergie. Les outils d'Énergie lisent les mêmes données avec le même
  code, sans recalcul parallèle.
- Un chantier est soit Rénovation, soit Énergie : jamais compté deux fois,
  jamais perdu (un chantier non marqué reste dans Rénovation).
- Accès à Énergie : admin seulement. Les autres rôles continuent de voir la
  carte « Bientôt disponible », sans pouvoir l'ouvrir.
- La fiche de mise en service signée ne se modifie plus après signature (on
  peut en refaire une nouvelle, l'ancienne reste consultable).

## Hors périmètre

- Les chantiers et outils de Profero Invest et Profero Plan.
- Le portail client (/espace-client) : rien n'est montré aux clients dans ce
  projet, hormis la signature de la fiche sur place.
- La déclaration réglementaire des fluides frigorigènes auprès d'organismes
  extérieurs.

## Description des étapes

1. **Marquer un chantier « clim ».** Sur la fiche d'un chantier, une case
   « Chantier clim — Profero Énergie ». À la fin : on peut cocher / décocher, et
   la liste des chantiers clim est visible par l'admin.
2. **Ouvrir l'espace Énergie à l'admin.** La carte du portail s'ouvre pour
   l'admin, avec le logo orange en en-tête. À la fin : l'admin entre dans
   Énergie et revient au portail ; les autres rôles ne peuvent pas entrer.
3. **Mêmes outils, chantiers clim seulement.** Dans Énergie, les pages de
   Rénovation ne montrent que les chantiers clim ; dans Rénovation, les
   chantiers clim disparaissent. À la fin : chaque chantier apparaît dans un
   seul des deux espaces, avec les mêmes chiffres qu'avant.
4. **Fiche de mise en service.** Saisie depuis le chantier clim : matériel
   (marque, modèle, numéros de série des unités intérieures et extérieures),
   fluide (type, charge usine, complément de charge), essai d'étanchéité,
   tirage au vide, mesures de fonctionnement, technicien et son attestation.
5. **Signature du client et PDF.** Signature du client à l'écran, fiche
   verrouillée, PDF à la charte Profero téléchargeable depuis le chantier.

## Validation automatique

Règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Colonne « chantier clim » sur les chantiers + case à cocher dans la fiche chantier | en ligne | Migration purement additive (automatique) ; mise en ligne si contrôles verts | La case s'enregistre et se relit ; aucun chantier existant n'est marqué | n° 796 |
| 2 | Branche « énergie » ouverte au seul admin (règle dans `src/espacesPortail.mjs`, comme Profero Plan) ; carte du portail cliquable pour l'admin | en ligne | **Arrêt obligatoire** (droits d'accès) : présenter le changement à François avant mise en ligne | L'admin ouvre Énergie ; un conducteur voit toujours « Bientôt disponible » | n° 797 (fusionnée le 17/12/2026) |
| 3 | Espace Énergie = les outils de Rénovation, filtrés sur les chantiers clim ; Rénovation exclut les chantiers clim ; logo et couleur orange | en ligne | Tableau avant / après sur les vrais chantiers (chiffres par chantier identiques) ; totaux de Rénovation comparés | Chaque chantier présent dans un seul espace ; écart nul par chantier | n° 807 (fusionnée le 17/12/2026) |
| 4 | Table des fiches de mise en service (avec `profero_collaborateurs_seulement`) + écran de saisie depuis un chantier clim | en ligne | **Arrêt obligatoire** (règle d'accès de la nouvelle table, voir journal) ; ensuite migration + mise en ligne | Une fiche se crée, s'enregistre et se relit sur un chantier clim | n° 812 (fusionnée le 17/12/2026, migration appliquée) |
| 5 | Signature client, verrouillage, PDF à la charte Profero | en ligne | Contrôles verts ; migration (contrainte remplacée + colonnes + déclencheurs ordinaires, 0 ligne) appliquée sans demander après vérification | Fiche signée non modifiable ; PDF conforme au modèle | n° 819 (fusionnée le 17/12/2026, migration appliquée) |

## Journal des décisions

- **16/12/2026** — Carte « Profero Énergie » ajoutée au portail (logo Profero
  en orange, « Bientôt disponible », ne s'ouvre pas), en ligne.
- **16/12/2026** — Réponses de François : Énergie est une branche de
  Rénovation réservée à la pose et mise en service de clim ; « mêmes outils,
  chantiers clim » (un chantier clim quitte Rénovation) ; accès admin
  uniquement pour l'instant ; fiche de mise en service dès la première version.
- **16/12/2026** — Questions ouvertes posées à François (voir Comptes rendus).
- **16/12/2026** — Réponses de François : fichier projet validé et lancé
  (« Oui ») ; mêmes ouvriers que Rénovation (même liste, même espace ouvrier) ;
  pas de total groupe Rénovation + Énergie ; pas de modèle papier : la fiche de
  mise en service suit le contenu de l'étape 4. Conséquence : les totaux de
  Rénovation baisseront du montant des chantiers clim, c'est voulu ; à la
  tâche 3, seul l'écart **par chantier** doit être nul.
- **16/12/2026** — Tâche 1 en ligne (demande de fusion n° 796). Colonne
  nommée `est_clim` (comme `est_sous_traitant` des fournisseurs). Migration
  appliquée sans demander (mode projet, purement additive, vérifiée).
  Un premier passage des contrôles GitHub a échoué pour une raison extérieure
  au projet (paquet momentanément introuvable sur le registre npm) ; relancés
  sans modification quelques minutes plus tard : tous verts.
- **16/12/2026** — Tâche 2 préparée (demande de fusion n° 797), contrôles
  verts, **non fusionnée** : arrêt obligatoire de CLAUDE.md (droits d'accès).
  Choix techniques : la règle d'accès vit dans `src/espacesPortail.mjs`
  (admin seul), comme Profero Plan, sans rien écrire en base ni dans
  `src/access.js`. L'espace Énergie réutilise la coquille de Rénovation
  (`MainApp`) avec un paramètre `espace` qui ne change que l'habillage (logo,
  couleur, bandeau) ; les pages reçoivent toujours `branch="renovation"`,
  pour ne changer ni les droits des pages ni les données (l'agenda du tableau
  de bord filtre l'équipe sur la branche : lui passer « energie » l'aurait
  vidé). Bandeau « Espace Énergie en construction » tant que la tâche 3 n'a
  pas séparé les chantiers clim.

- **17/12/2026** — Réponse de François à la question de la tâche 2 :
  « Oui, mets en ligne ». Demande de fusion n° 797 fusionnée (18 contrôles
  verts), déploiement Vercel terminé, application en ligne (200) ; le bandeau
  « Espace Énergie en construction » est bien présent dans la version servie.
- **17/12/2026** — Tâche 3 en ligne (demande de fusion n° 807, 18 contrôles
  verts, fusionnée, déploiement Vercel terminé, application en ligne (200)).
  Choix techniques : tri dans un module pur `src/energieChantiers.mjs` ;
  `MainApp` garde la liste complète et ne transmet aux pages que la liste de
  l'espace ouvert (`branch` reste « renovation ») ; quand une page
  enregistre, les chantiers de l'autre espace sont remis à leur place (ni
  perdus, ni réordonnés en base). Alertes, Tournée des chantiers et Bilan
  semaine lisent leurs propres lignes : celles des chantiers de l'autre
  espace sont retirées avant le calcul. Copie de secours (sans `est_clim`,
  vérifié : 87 chantiers, aucun avec l'information) : chantiers gardés dans
  Rénovation + bandeau ; aucune migration du miroir appliquée. Un conflit sur
  le journal des mises à jour (entrée d'une autre branche) a été résolu en
  gardant les deux entrées.

- **17/12/2026** — Tâche 4 préparée (demande de fusion n° 812), **non
  fusionnée, migration non appliquée** : arrêt obligatoire de CLAUDE.md.
  Une policy RESTRICTIVE seule ne donne aucun accès : vérifié sur la base,
  les tables comparables (`securite_fiches`, `securite_operations`,
  `chantiers`) ont toutes, en plus de `profero_collaborateurs_seulement`,
  une policy permissive « bureau » `(select not public.est_ouvrier())` et des
  droits réduits (anon : aucun ; authenticated : lecture, ajout,
  modification). La nouvelle table reçoit exactement ce schéma (sans accès
  ouvrier) : c'est une règle d'accès nouvelle, donc à valider. Le
  changement de plan : la tâche 4 passe de « migration automatique » à
  « arrêt obligatoire ». Choix techniques : clé chantier en `on delete
  restrict` (convention `securite_fiches`, `division_*`) ; contenu en jsonb
  (liste d'unités de longueur variable, groupes fluide / essais / mesures /
  technicien, comme `securite_fiches`) pour que la tâche 5 fige une fiche en
  un bloc ; plusieurs fiches par chantier ; statut limité à « brouillon »
  (la tâche 5 élargira la contrainte). Date de mise à jour par la fonction
  existante `set_updated_at()` (ordinaire). Le n° d'attestation de capacité
  de l'entreprise est lu dans `planning_config.societe` (clé
  `attestation_capacite_fluides`) : absente aujourd'hui, champ signalé « à
  renseigner ».

- **17/12/2026** — Réponse de François à la question de la tâche 4 : « Oui,
  applique la règle et mets en ligne ». Migration `energie_mise_en_service_clim`
  appliquée telle quelle (table absente avant ; après : enregistrée comme
  appliquée, RLS active, 2 règles — `profero_collaborateurs_seulement`
  RESTRICTIVE et « mise en service clim bureau » PERMISSIVE —, droits
  `authenticated=arw`, aucun droit anon, 0 ligne). Demande de fusion n° 812
  fusionnée (18 contrôles verts), déploiement Vercel terminé, application en
  ligne (200).
- **17/12/2026** — Reste à fournir par François avant les premières
  signatures : numéro d'attestation de capacité de l'entreprise (fluides).
  Point de la tâche 5 : signature client stockée (bucket ou table) = nouvelles
  règles d'accès → arrêt obligatoire prévu.

- **17/12/2026** — Tâche 5 : **pas d'arrêt obligatoire**, contrairement à ce
  que le journal prévoyait. L'image de signature est stockée dans la ligne de
  la fiche elle-même (image PNG en texte, quelques dizaines de Ko, bornée à
  400 Ko par signature) : ni bucket, ni table, ni règle d'accès nouvelle. La
  fiche sécurité, elle, range ses signatures dans un bucket ; le réutiliser
  aurait demandé de nouvelles règles. Le PDF n'est pas stocké : il est refait
  à la demande à partir du contenu figé, qui ne peut plus changer. Choix
  techniques : fenêtre de signature de la fiche sécurité réutilisée
  (`SignatureFicheSecurite.jsx`, quatre réglages facultatifs ajoutés, rien
  changé pour la fiche sécurité) ; empreinte calculée par le même service que
  la fiche sécurité (`sha256Hex`, `serialisationCanonique`) ; déclencheur
  ordinaire `mise_en_service_clim_verrou` (pas SECURITY DEFINER) qui vérifie
  aussi que le contenu figé est bien celui de la ligne et pose lui-même
  l'heure de signature ; « Refaire une mise en service » reprend matériel,
  fluide et technicien et remet à blanc date, essais et mesures. Le n°
  d'attestation de capacité restant obligatoire pour signer (règle de la
  tâche 4), aucune fiche ne pourra être signée tant qu'il n'est pas saisi.
  Champ Admin pour ce numéro : non fait (aucun écran Admin de la
  configuration « société » n'existe).
- **17/12/2026** — Tâche 5 en ligne (demande de fusion n° 819, 18 contrôles
  verts, migration appliquée avant la fusion, déploiement Vercel terminé,
  application en ligne (200), nouvelle version servie). Projet terminé.

- **17/12/2026** — François transmet son « Plan de lancement pôle Énergie –
  climatisation » (16/12/2026, rangé dans
  `docs/projets/pole-energie-plan-lancement.pdf`), plus large que ce projet
  (5 lots : parc d'équipements, BSFF, habilitations, entretien, visite
  technique). Proposition acceptée par François (« oui ») : terminer la
  tâche 5, puis ouvrir un second projet `docs/projets/pole-energie.md` à
  partir de ce plan, soumis à sa validation avant tout lancement.
- **17/12/2026** — Les cinq tâches de ce projet sont en ligne, vérifiées par la
  session principale (demandes de fusion fusionnées, déploiement terminé,
  application 200 ; table des fiches : 2 règles d'accès, droits
  `authenticated=arw`, 3 déclencheurs, aucune fonction SECURITY DEFINER,
  0 fiche). Projet terminé.

## Comptes rendus

### Avant lancement — questions à François (16/12/2026) — répondues, voir journal

1. Les totaux de Rénovation (Bilan semaine, bilans de période, tableau de
   bord) n'incluront plus les chantiers clim : d'accord, ou faut-il garder un
   total groupe Rénovation + Énergie quelque part ?
2. Les ouvriers qui posent les clims sont-ils les mêmes équipes que
   Rénovation (même liste d'ouvriers, même espace ouvrier sur téléphone) ?
3. Avez-vous un modèle papier de fiche de mise en service à reproduire ? Sinon,
   le contenu de l'étape 4 sert de modèle.

### Tâche 1 — case « Chantier clim » (16/12/2026) — en ligne

- **Ce qui change pour les utilisateurs** : sur la fiche d'un chantier (page
  Chantiers, ouvrir un chantier), sous les blocs « Devis classique ou avenant »
  et « Exécution », un nouveau bloc « Profero Énergie » contient la case
  « Chantier clim — Profero Énergie », avec l'aide « Le chantier sera suivi
  dans l'espace Profero Énergie (pose et mise en service de clim). ». On coche
  ou décoche : c'est enregistré tout de suite, un message vert le confirme, et
  la case est retrouvée cochée à la réouverture. Rien d'autre ne bouge : aucune
  liste n'est filtrée, aucun accès n'a changé, les chiffres sont les mêmes.
- **Migration** `20261216230557_energie_chantier_clim` : ajoute à la table des
  chantiers une seule information « chantier clim : oui / non », « non » par
  défaut. Vérifié avant : l'information n'existait pas. Vérifié après :
  migration enregistrée comme appliquée, colonne présente (oui/non, « non »
  par défaut), 90 chantiers en base, **0 coché**. Aucune donnée réécrite,
  aucune règle d'accès touchée.
- **Contrôles** : 18 contrôles GitHub verts (après une relance due à une panne
  passagère du registre npm), fusion, déploiement terminé, l'application
  répond.
- **Journal des mises à jour** : entrée « Fiche chantier : nouvelle case
  « Chantier clim — Profero Énergie » ».
- **Pour la tâche 2/3** : la copie de secours des chantiers (bloc
  planning_config, utilisée seulement si la table ne répond pas) ne contient
  pas cette information ; à la tâche 3, un chantier lu par ce secours serait
  vu comme « non clim » — à traiter (afficher l'impossibilité plutôt que le
  ranger dans Rénovation).

### Tâche 2 — espace Énergie ouvert au seul admin (16/12/2026) — en ligne le 17/12/2026

- **Ce qui change** : sur le portail, la carte « Profero Énergie » affiche
  « Accéder → » en orange pour l'administrateur et ouvre l'espace Énergie.
  On y retrouve les mêmes outils que Rénovation, avec le logo et la couleur
  orange d'Énergie dans le menu et en haut de l'écran, et un bandeau visible
  « Espace Énergie en construction : les chantiers affichés sont encore ceux
  de Rénovation. ». Le bouton « Portail » ramène au choix des espaces.
- **Qui pourra entrer** : l'administrateur seulement. Conducteur, commercial,
  comptable, chargé d'affaires : la carte reste « Bientôt disponible »,
  grisée, sans clic (même si « energie » était saisi à la main dans leur
  fiche utilisateur, c'est ignoré). Ouvrier : aucun changement, pas d'accès.
  Rien ne change dans Rénovation, Invest ni Plan.
- **Non touché** : `src/access.js`, règles de sécurité de la base, fonctions
  SECURITY DEFINER, base de données.
- **Contrôles** : 18 contrôles GitHub verts, dont la nouvelle vérification
  `verif-energie-acces` (profils fictifs).
- **Journal des mises à jour** : entrée « Portail : l'administrateur peut
  ouvrir l'espace Profero Énergie (espace en construction) ».
- **Pour la tâche 3** : les pages reçoivent `branch="renovation"` ; le
  filtrage clim devra se faire sur la liste des chantiers transmise par
  `MainApp` selon `espace`, pas en changeant `branch` (l'agenda du tableau
  de bord et la bulle « Mes tâches » utilisent `branch`). Penser aussi à la
  copie de secours des chantiers sans `est_clim` (voir tâche 1).
- **Question à François** (réponse en une phrase) : **« Je mets en ligne
  l'accès admin à l'espace Énergie ? »**

### Tâche 3 — mêmes outils, chantiers clim seulement (17/12/2026) — en ligne

- **Ce qui change** : dans l'espace Énergie, toutes les pages de Rénovation
  ne montrent que les chantiers cochés « Chantier clim » ; dans Rénovation,
  ils n'apparaissent plus. Le bandeau « Espace Énergie en construction » est
  retiré. Tant qu'aucun chantier n'est coché, Énergie affiche « Aucun
  chantier clim pour l'instant — cochez « Chantier clim » sur la fiche d'un
  chantier (page Chantiers, dans Rénovation). ». Cocher / décocher la case
  fait passer le chantier d'un espace à l'autre : la fiche dit alors où il
  est suivi, avec « Revenir à la liste des chantiers » et un bouton pour le
  remettre dans l'espace ouvert (erreur de case).
- **Filtré** : liste principale transmise par `MainApp` (Chantiers,
  Opérations, Chiffrage, Administration, et toutes les pages d'exploitation :
  planning, tableau de bord, commandes, équipe, validation, bilans, phasage,
  plans, notes…) ; page Alertes, bloc « Tournée des chantiers », Bilan
  semaine (relevés et comptes rendus lus par la page).
- **Non filtré, volontairement** : espace ouvrier sur téléphone (mêmes
  ouvriers, décision de François) ; listes relues par certaines pages pour
  retrouver un nom ou rattacher une pièce à n'importe quel chantier
  (Rapprochement factures, Encours fournisseurs, BL en attente, création
  d'un chantier, avancement des situations, sécurité par opération) ;
  simulation de planning « semaine qui vient » (mêmes ouvriers pour les deux
  espaces) ; tâches et e-mails envoyés par le serveur (ils ne connaissent
  pas d'espace) ; portail client Invest (hors périmètre).
- **Copie de secours** : vérifié en base, la copie contient 87 chantiers,
  aucun avec l'information clim. Si l'application doit la lire, les
  chantiers restent dans Rénovation avec le bandeau « Information clim
  indisponible (copie de secours) : les chantiers clim peuvent apparaître
  ici. » ; dans Énergie : « … liste des chantiers clim incomplète. ».
- **Tableau avant / après (requête sur la base du 17/12/2026, vrais
  chantiers)** :

  | | Avant | Après |
  |---|---|---|
  | Chantiers en base (non archivés) | 90 (87) | 90 (87) |
  | Chantiers clim cochés | 0 | 0 |
  | Chantiers affichés dans Rénovation (non archivés) | 87 | 87 |
  | Chantiers affichés dans Énergie | 87 (copie de Rénovation, tâche 2) | 0 |
  | Écart par chantier (montant, marge) | — | 0 € / 0 point sur chacun |

  Aucun module de calcul n'a été modifié : les pages lisent les mêmes
  objets chantier, filtrés, avec le même code. Aucun chantier ne varie de
  plus de 500 € ni de 2 points de marge. Les totaux de Rénovation ne
  baisseront que lorsque des chantiers seront cochés clim (voulu, pas de
  total groupe).
- **Non touché** : `src/access.js`, règles de sécurité, fonctions SECURITY
  DEFINER, rôles, base de données.
- **Contrôles** : 18 contrôles GitHub verts, dont `verif-energie-espaces`
  (données fictives).
- **Journal des mises à jour** : « Profero Énergie : les chantiers clim ont
  leur propre espace ».
- **Points d'attention** : tout rôle qui a la fiche chantier peut cocher la
  case ; un conducteur qui coche fait passer le chantier dans Énergie, qu'il
  ne voit pas (la fiche le lui dit et propose de le remettre). Un chantier
  créé depuis Énergie naît « non clim » et part dans Rénovation tant qu'on
  ne l'a pas coché. D'autres blocs du tableau de bord qui lisent eux-mêmes
  la base (commandes à saisir, matériaux à commander…) ne sont pas encore
  filtrés : sans effet tant qu'aucun chantier n'est clim, à reprendre si un
  chantier clim y apparaît.

### Tâche 4 — fiche de mise en service clim (17/12/2026) — en ligne

- **Ce qui changera** : dans l'espace Énergie, page Chantiers, sur la fiche
  d'un chantier clim, un bloc « Mise en service clim » sous la case
  « Chantier clim ». « Nouvelle fiche de mise en service » ouvre la saisie :
  date d'intervention ; matériel (unités intérieures / extérieures : marque,
  modèle, n° de série, pièce desservie) ; fluide (R32, R410A, R290, autre +
  précision ; charge usine, complément, charge totale calculée, « non
  renseignée » tant qu'un des deux manque — saisir « 0 » s'il n'y a pas de
  complément) ; essai d'étanchéité à l'azote (pression, durée, OK / non OK,
  alerte si non OK) ; tirage au vide (mbar ou Pa, durée) ; mesures en froid
  et / ou en chaud, observations ; technicien choisi dans la liste des
  ouvriers, n° d'attestation d'aptitude, n° d'attestation de capacité de
  l'entreprise (« à renseigner » : aucune valeur en configuration).
  « Enregistrer le brouillon », puis les fiches sont listées et se
  rouvrent. En bas : « À compléter avant signature : … ».
- **Migration** `20261217094423_energie_mise_en_service_clim` (écrite, **non
  appliquée**) : une table nouvelle `chantier_mises_en_service_clim`, rien
  d'autre de modifié. Vérifié sur la base : la table n'existe pas.
- **Règle d'accès à valider** (identique à la fiche sécurité, partie bureau) :
  aucun accès anonyme ; collaborateurs du bureau (tous sauf les ouvriers) :
  lire, créer, modifier ; personne ne peut supprimer une fiche ; ouvriers et
  comptes sans fiche collaborateur : rien.
- **Non touché** : `src/access.js`, rôles, fonctions SECURITY DEFINER, règles
  existantes.
- **Contrôles** : `verif-energie-mise-en-service` (base embarquée, données
  fictives) ; 18 contrôles GitHub verts sur la demande de fusion n° 812
  (prête à fusionner, non fusionnée).
- **Journal des mises à jour** : « Profero Énergie : fiche de mise en service
  clim (saisie) ».
- **Question à François** (réponse en une phrase) : **« J'applique la règle
  d'accès de la fiche de mise en service (identique à celle de la fiche
  sécurité : bureau oui, ouvriers non, aucune suppression) et je mets en
  ligne ? »**

### Tâche 5 — signature du client, verrouillage, PDF (17/12/2026) — en ligne

- **Ce qui change** : dans le bloc « Mise en service clim » d'un chantier
  clim (espace Énergie, page Chantiers) :
  - « Faire signer le client » ne s'active que lorsque la fiche **enregistrée**
    est complète ; sinon, la liste de ce qui manque reste affichée sous le
    bouton (et « À compléter avant signature » en bas de la fiche) ;
  - le client signe à l'écran (au doigt, au stylet ou à la souris), avec son
    nom ; la date et l'heure sont posées par la base au moment de la
    signature ; si la case « Le technicien signe aussi » est cochée, le
    technicien signe ensuite ;
  - essai d'étanchéité « non OK » : la signature reste possible, l'alerte est
    affichée à l'écran et imprimée en rouge sur le PDF ;
  - une fiche signée passe en lecture seule, avec un bandeau « Fiche signée le
    … par … » et les images des signatures ; « Télécharger le PDF » et
    « Refaire une mise en service » (nouvelle fiche ; l'ancienne reste dans la
    liste, consultable).
- **PDF** à la charte Profero : chantier, client et adresse, unités, fluide et
  charge totale, étanchéité, tirage au vide, mesures, technicien, attestation
  de capacité de l'entreprise, signatures, empreinte. Tout champ vide
  s'affiche « non renseigné » (jamais vide ni 0) ; attestation de capacité
  absente : encadré rouge.
- **Où est la signature** : dans la ligne de la fiche (colonnes
  `signature_client`, `signature_technicien`). Aucun bucket, aucune table,
  aucune règle d'accès nouvelle → pas d'arrêt obligatoire.
- **Migration** `20261217160000_energie_mise_en_service_signature`
  (enregistrée en base sous `20261217103857`) : 7 colonnes (contenu figé,
  empreinte, deux signatures, heure, auteur, fiche refaite) ; contrôle de
  statut remplacé (« brouillon » seul → « brouillon » ou « signée ») ;
  contrôles de complétude d'une fiche signée ; déclencheurs ordinaires. Ce
  qui a été vérifié : SQL relu ; **0 ligne** dans la table avant (aucune
  donnée réécrite, donc pas de sauvegarde datée) ; essai complet dans une
  transaction annulée ; après application : migration enregistrée, contrôle
  « brouillon / signée » en place, 3 déclencheurs (date de mise à jour,
  verrou, anti-effacement en bloc), fonction non SECURITY DEFINER, règles
  d'accès et droits inchangés (2 règles, authenticated = lecture, ajout,
  modification), toujours 0 ligne ; essai réel du verrou dans une transaction
  annulée (fiche créée, signée, modification refusée, rien d'écrit).
- **Qui voit quoi** : rien de changé. Le bloc est dans l'espace Énergie,
  ouvert à l'administrateur seul ; la table reste lisible et modifiable par
  le bureau (tous sauf les ouvriers), comme décidé à la tâche 4.
  `src/access.js`, rôles et règles d'accès non touchés.
- **Contrôles** : 18 contrôles GitHub verts, dont la nouvelle vérification
  `verif-energie-signature-mes` (base embarquée, données fictives : signature
  impossible avec des champs manquants, fiche signée non modifiable ni
  supprimable même par l'administrateur de la base, « Refaire » crée une
  nouvelle fiche, PDF avec « non renseigné », alerte d'étanchéité et
  empreinte).
- **Journal des mises à jour** : « Profero Énergie : signature du client et
  PDF de la fiche de mise en service clim ».

## Synthèse finale du projet (17/12/2026)

Projet terminé : les cinq tâches sont en ligne (demandes de fusion n° 796,
797, 807, 812, 819).

**Ce qui a changé**

- **Pour la direction (administrateur)** : la carte « Profero Énergie » du
  portail s'ouvre ; on y retrouve tous les outils de Rénovation (planning,
  chantiers, commandes, équipe, bilans, alertes…), avec le logo et la couleur
  orange, mais seulement pour les chantiers cochés « Chantier clim ». Les
  totaux de Rénovation ne comptent plus ces chantiers (pas de total commun,
  décision du 16/12/2026). Chaque pose se termine par une fiche de mise en
  service signée par le client et téléchargeable en PDF à la charte Profero ;
  une fiche signée ne peut plus être modifiée.
- **Pour les conducteurs** : une case « Chantier clim — Profero Énergie » sur
  la fiche chantier. Un chantier coché part dans l'espace Énergie, qu'ils ne
  voient pas encore ; la fiche le leur dit et propose de le remettre.
- **Pour les ouvriers** : rien ne change (même liste, même espace sur
  téléphone) ; le technicien qui pose la clim est choisi dans cette liste et
  peut signer la fiche de mise en service.

**Chiffres avant / après** (tableau de la tâche 3, requête sur la base du
17/12/2026, vrais chantiers) : 90 chantiers en base (87 non archivés) avant
et après ; 0 chantier coché clim ; 87 affichés dans Rénovation avant et après ;
écart par chantier (montant, marge) : 0 € / 0 point sur chacun. Fiches de mise
en service en base : 0.

**Points en suspens**

- **Attestation de capacité de l'entreprise (fluides)** : numéro à fournir par
  François. Tant qu'il n'est saisi ni en configuration ni sur la fiche, aucune
  fiche ne peut être signée (la case est obligatoire) et il apparaîtrait
  « non renseigné » en rouge sur le PDF. Il n'existe pas d'écran Admin pour
  l'enregistrer en configuration : à saisir sur chaque fiche, ou à ajouter
  dans la configuration « société ».
- **Encadrés du tableau de bord** qui lisent eux-mêmes la base (commandes à
  saisir, matériaux à commander…) : pas encore triés Rénovation / Énergie ;
  sans effet tant qu'aucun chantier n'est clim.
- **Cochage de la case « Chantier clim »** possible par tous les rôles qui ont
  la fiche chantier, alors que seul l'administrateur voit l'espace Énergie.
- Un chantier créé depuis Énergie naît « non clim » et part dans Rénovation
  tant qu'on ne l'a pas coché.
- La copie de secours des chantiers ne connaît pas l'information clim (bandeau
  affiché si elle est utilisée).
- Accès à Énergie réservé à l'administrateur : à élargir plus tard si
  d'autres rôles doivent y entrer (décision de François).

**Entrées ajoutées dans le journal des mises à jour**

- « Portail : nouvelle carte « Profero Énergie » » (16/12/2026) ;
- « Fiche chantier : nouvelle case « Chantier clim — Profero Énergie » » ;
- « Portail : l'administrateur peut ouvrir l'espace Profero Énergie (espace en
  construction) » ;
- « Profero Énergie : les chantiers clim ont leur propre espace » ;
- « Profero Énergie : fiche de mise en service clim (saisie) » ;
- « Profero Énergie : signature du client et PDF de la fiche de mise en
  service clim ».
