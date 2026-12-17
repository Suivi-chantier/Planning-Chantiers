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
| 3 | Espace Énergie = les outils de Rénovation, filtrés sur les chantiers clim ; Rénovation exclut les chantiers clim ; logo et couleur orange | à faire | Tableau avant / après sur les vrais chantiers (chiffres par chantier identiques) ; totaux de Rénovation comparés | Chaque chantier présent dans un seul espace ; écart nul par chantier | |
| 4 | Table des fiches de mise en service (avec `profero_collaborateurs_seulement`) + écran de saisie depuis un chantier clim | à faire | Migration purement additive (automatique) | Une fiche se crée, s'enregistre et se relit sur un chantier clim | |
| 5 | Signature client, verrouillage, PDF à la charte Profero | à faire | Contrôles verts | Fiche signée non modifiable ; PDF conforme au modèle | |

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
