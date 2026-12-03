# Projet : Refonte de la partie Invest (suite de la revue de François)

Source : document « Revue de la partie Invest » (décembre 2026), 5 pages, 10 propositions.
Les maquettes y sont des images pour discuter : elles ne sont pas dans le code.
Les noms et chiffres des maquettes sont fictifs (exemple issu des tests, données fictives).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Rendre les cinq pages d'Invest plus lisibles et plus rapides à utiliser, au bureau
comme sur téléphone, en reprenant le style du tableau de bord Rénovation (bandeau,
tuiles de chiffres, cartes et blocs colorés, lignes bien contrastées).
Pour chaque page, c'est la **proposition 2 (style Rénovation)** qui est retenue.

## Règles et invariants

- Page par page, proposition 2 de l'audit, y compris ses « changements de fonctionnement ».
- Même chiffre = même service + même explication (voir CLAUDE.md). Une donnée
  impossible à calculer s'affiche « non disponible », jamais « 0 ».
- Aucun chiffre financier existant ne change (rendement, cash-flow, score, honoraires).
- **Tableau de bord** : bandeau « Bonjour … », 4 tuiles (En retard, Aujourd'hui, Confié à
  l'équipe, Traité), cartes colorées par type (client bleu, bien vert, prospect violet),
  deux niveaux d'urgence, plus de doublon client, une action précise par bien,
  validation en un clic (note facultative sauf « Abandonner »), même police partout.
- **Prospection** : Relance, Relance 1, Relance 2 deviennent une seule étape « À relancer »
  avec un compteur de relances. Le score sur 100 est conservé et une phrase explique
  pourquoi le prospect est chaud, tiède ou froid. **Un prospect peut aussi être saisi
  dans le CRM Clients** (décision de François) : pas de doublon entre les deux.
- **CRM Clients** : Avancement en premier, 11 étapes visibles, une seule frise d'étapes,
  une seule source pour le budget, capacité bancaire branchée sur la donnée réelle,
  un seul statut par document, « Ancienne vue CRM » retirée, notifications automatiques
  Invest (retards, blocages, échéances du jour, aussi sur téléphone, heures de silence 20 h–7 h).
- **Sourcing** : cinq onglets conservés, tuiles « Suivi non disponible » pour les baisses de
  prix et +45 jours, onglet « Opportunités » renommé (ex. « Annonces à qualifier »),
  fréquence et score d'alerte enregistrés et affichés.
- **Biens** : liste dans un bloc avec filtres, carte en dessous, un seul verdict par bien,
  barres renommées « note de rentabilité », matching clients filtré (budget + stratégie),
  actions en haut de la fiche, chaque chiffre une seule fois, cartes sur téléphone.
- Le portail client et la partie Rénovation ne changent pas d'apparence.

## Hors périmètre

- Collecte automatique des annonces (Sourcing) : question restée ouverte, non décidée.
  On n'ajoute pas de collecte ; on retire seulement les mentions trompeuses si François le décide.
- Proposition 1 (Invest épuré) : non retenue.
- Pages Invest non auditées (Opportunités, État des lieux, Urbanisme, Simulateur, Finance, Suivi financier, Admin).
- Partie Rénovation.

## Description des étapes

1. Socle commun : composants style Rénovation partagés (tuile, bloc, ligne alternée, police des champs).
2. Tableau de bord, puis Prospection, puis CRM Clients, puis Sourcing, puis Biens.
3. Pour chaque page : présentation d'abord, puis changements de fonctionnement.
4. Chaque page doit s'afficher correctement sur téléphone à la fin de son étape.

## Validation automatique

Règle par défaut de CLAUDE.md. Les arrêts obligatoires s'appliquent, en particulier :
notifications Invest (droits d'accès, fonctions SECURITY DEFINER) et regroupement des
relances si cela réécrit des données (sauvegarde datée avant).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Socle commun style Rénovation (tuile, bloc, lignes contrastées, police des champs) | en ligne | contrôles verts | composants réutilisés par les tâches suivantes | #383 |
| 2 | Tableau de bord : présentation (bandeau, tuiles, cartes colorées, 2 niveaux d'urgence, plus de doublon, mobile) | en ligne | contrôles verts | page ouverte, un client = une ligne | #384 |
| 3 | Tableau de bord : action précise par bien + validation en un clic | en ligne | contrôles verts | décision enregistrée sans note | #385 |
| 4 | Prospection : présentation (tuiles, barre unique, 6 colonnes visibles, mobile) | en ligne | contrôles verts | Proposition et Signé visibles sans défiler #386 |
| 5 | Prospection : étape « À relancer » unique + compteur de relances | en ligne | migration réécrivant des données : sauvegarde datée, nombre de lignes | compte des prospects identique avant / après | #387 |
| 6 | Prospection : score expliqué en une phrase | en ligne | contrôles verts | phrase affichée sur carte et fiche | #389 |
| 7 | Saisie d'un prospect aussi dans le CRM Clients, sans doublon | en ligne | contrôles verts (+ migration additive si besoin) | un prospect saisi d'un côté apparaît de l'autre une seule fois | #391 |
| 8 | CRM Clients : présentation, Avancement en premier, 11 étapes, filtres rangés, mobile | en ligne | contrôles verts | 11 étapes visibles | #393 |
| 9 | CRM Clients : frise unique, budget une source, capacité bancaire, statut document unique, retrait « Ancienne vue CRM » | en ligne | contrôles verts | fiche et Avancement placent le dossier à la même étape | #395 |
| 10 | CRM Clients : notifications automatiques Invest (cloche + téléphone) | à faire | ARRÊT obligatoire avant tout changement de droits | cloche remplie sans saisie manuelle | |
| 11 | Sourcing : présentation, onglet renommé, « Suivi non disponible » | à faire | contrôles verts | plus de « 0 » trompeur | |
| 12 | Sourcing : fréquence et score d'alerte enregistrés et affichés | à faire | contrôles verts (+ migration additive si besoin) | valeur saisie visible au réaffichage | |
| 13 | Biens : liste + filtres en bloc, carte dessous, cartes sur téléphone | à faire | contrôles verts | premier bien visible sans défiler | |
| 14 | Biens : fiche (actions en haut, un verdict, barres renommées, matching filtré) | à faire | contrôles verts | chaque chiffre une seule fois | |

## Journal des décisions

- 03/12/2026 — François retient la proposition 2 (style Rénovation) pour les cinq pages.
- 03/12/2026 — Prospection : relances regroupées, score expliqué, saisie du prospect aussi dans le CRM Clients.
- 03/12/2026 — Découpage initial en 14 tâches. Les notifications (tâche 10) suivent la proposition 2 du CRM
  (« créer des notifications automatiques Invest ») ; à confirmer par François.
- 03/12/2026 — Collecte automatique du Sourcing : non tranchée, hors périmètre.

- 03/12/2026 — Tâche 1 : composants dans `src/Invest/styleRenovation.jsx` (rendu) et `styleRenovation.mjs` (règles pures, vérifiables) ; jetons repris du tableau de bord Rénovation (tuile 16 px, titre en capitales). Police des champs : règle limitée à `.inv` (Invest seul), `.inv-inp` passe de la police à chasse fixe à Inter avec chiffres alignés. Les pages utilisent les composants en passant le thème Invest (`T`).

- 03/12/2026 — Tâche 2 : le regroupement d'affichage vit dans `src/Invest/dashboardPresentation.mjs` (pur, vérifiable) ; le classement de `tableauBord.mjs` (partagé avec le mail du matin) n'est pas touché. « En retard ou bloqué » = dossiers de la colonne « à décider » ayant une alerte de retard, de blocage ou une échéance passée ; « Prévu aujourd'hui » = le reste de « à décider » + les dossiers surveillés dont l'échéance est aujourd'hui ; le reste (surveillés autre jour, confiés) est replié. Les tuiles et la phrase comptent tous les dossiers, le filtre « Mes dossiers » / type ne change que la liste. Le panneau « Dossiers Invest en cours » devient « Où en sont les dossiers » (qui a la main + avancement par étape, sans ligne par client). Le bouton « Traiter » ouvre le volet de décision existant (validation en un clic = tâche 3).

- 03/12/2026 — Tâche 3 : l'action du bien vient de `src/Invest/actionBien.mjs` (statuts réels de `Biens.jsx`), utilisée aussi par le mail du matin (même texte). Réponses du volet dans `validationUnClic.mjs`. Ce qui est enregistré : mêmes colonnes ; « Abandonner » reprend les décisions existantes (Passer perdu / Clôturer / Archiver) pour garder leur effet ; les cinq autres enregistrent leur libellé. La note vide est remplacée par la réponse choisie dans la colonne commentaire (le schéma de `invest_morning_routine_items` n'est pas versionné : on évite ainsi une éventuelle règle « non vide »). Les champs « client à matcher », « montant de l'offre » et « validation forcée » disparaissent du volet. Aucune migration, aucun droit modifié.

- 03/12/2026 — Tâche 4 : module pur `src/Invest/prospectionPresentation.mjs` (explications des tuiles, « non disponible », couleur de conseiller, jours de retard, largeurs de colonnes). Aucune règle de comptage, aucun score ni statut modifié. Incohérence « 13 actifs / 16 prospects » : ce n'était pas un écart de règle (Prospects actifs = ni signés ni perdus ; Analyse « Prospects » = tous), donc expliquée et non changée : la tuile Analyse devient « Prospects (total) » avec le détail « 13 actifs · x signé(s) · y perdu(s) », et la tuile « Prospects actifs » dit que l'Analyse compte aussi signés et perdus. Constat non corrigé (règle métier) : le filtre rapide « En retard » compte aussi les prospects « signé » en retard, alors que « À traiter » et l'Analyse les excluent ; à trancher par François si besoin. Pipeline : 9 étapes existent (dont Perdu), pas 6 ; Perdu est une colonne étroite placée en dernier pour que Signé tienne sans défiler. Relance / Relance 1 / Relance 2 non fusionnées (tâche 5). CA potentiel : « non disponible » si aucune fiche ne porte de montant. Sur téléphone le glisser-déposer est coupé (il gênait le défilement au doigt) : le changement d'étape passe par la fiche ou la vue Liste. `TuileChiffre` reçoit une option `explication`. Le texte d'aide d'import vit dans une petite fenêtre « Importer » (et dans « Coller une liste »).

- 03/12/2026 — Tâche 5 : AUCUNE migration. Regroupement à l'affichage seul : les valeurs stockées (relance, relance_1, relance_2) restent, le compteur en est déduit (1re, 2e, 3e relance) dans `src/Invest/prospectionRelances.mjs`. Score (pénalité « 3e relance sans RDV »), alerte de l'Analyse, tuiles, filtres, import et collage gardent les mêmes valeurs ; mail du matin et relances.mjs ne lisent pas ces statuts (rien trouvé dans le dépôt). Choisir « À relancer » pour un prospect déjà en relance garde son compteur. Comptes réels avant / après par étape non relevés : l'accès à la base (connecteur Supabase) a été refusé, je ne l'ai pas contourné.

- 03/12/2026 — Tâche 6 : module pur `src/Invest/prospectionScoreExplication.mjs` (façade `.js`). La phrase est construite à partir des raisons et du détail par famille déjà calculés ; score, seuils (70 / 40) et pondérations non touchés. Elle dit la famille qui pèse le plus (ex. le RDV pèse 35 points, la proposition envoyée 25), ce qui explique l'écart RDV 91 / proposition 74 sans changer le score. Les textes de raisons sont reliés à leur formulation par un tableau ; le script vérifie que chaque raison du code en a une (une nouvelle raison oubliée fait échouer le contrôle). Pas de « aucun contact depuis X jours » : aucune donnée de dernier contact n'entre dans le score et le module n'a pas d'horloge. Planning : la phrase passe à la ligne (le contrôle de la tâche 4 interdit les textes coupés) ; carte pipeline et liste : une ligne coupée avec la phrase complète en infobulle. Barre qui recouvrait : le bandeau récapitulatif du haut de la fiche était collé en haut et la barre de boutons du bas translucide ; le premier n'est plus collé, le second garde sa place en bas mais avec un fond plein aligné sur le bord.

- 03/12/2026 — Tâche 7 : AUCUNE migration, aucune donnée copiée ni fusionnée. Constat : deux tables distinctes (`invest_prospects` pour Prospection, `invest_clients` pour le CRM, statut « Prospect »), liées seulement à la conversion (`converted_client_id` côté prospect, `strategie_data.prospect_id` côté client). Le script racine `fusion-doublons-prospects.sql` cité dans la demande est introuvable dans le dépôt (ni à la racine ni dans `sql/`) : je n'ai donc pas pu lire ce qu'il dit des doublons passés. Choix : chaque personne reste là où elle a été saisie, et chaque écran montre l'autre côté en lecture seule (module pur `src/Invest/prospectsUnifies.mjs`, qui réutilise `crm/rapprochement.mjs` déjà existant). Règle de doublon : même e-mail ou téléphone = création refusée avec proposition d'ouvrir l'existant ; même nom + prénom seulement = on propose d'ouvrir, mais on peut créer quand même (homonyme). Nom seul (sans prénom) n'est pas un critère : trop de faux positifs. Tableau de bord : `consolidateData` écarte un prospect de la table qui est déjà une fiche CRM, un client en cours ou un prospect déjà gardé (le mail du matin utilise le même moteur, donc le même chiffre). Limite connue : l'arrivée automatique des leads Fluidify (clé de service, hors écran) n'est pas contrôlée ; deux conjoints partageant le même téléphone seront vus comme une seule personne au tableau de bord et à la saisie.

- 03/12/2026 — Tâche 8 : module pur `src/Invest/crm/crmPresentation.mjs` (ordre des vues, tuiles, « Où en est-on », échéance en clair, colonnes de la Synthèse, trait d'urgence) ; aucune règle de pilotage ni de comptage modifiée (tout vient de `avancementVue.mjs` / `crmV2Vue.mjs`). Les filtres, auparavant propres à chaque vue, sont remontés dans `CrmV2.jsx` et partagés entre Avancement et Synthèse (une seule barre `CrmBarreOutils.jsx`) ; Planning garde ses trois filtres (Collaborateur en bouton, Mission et Client derrière « Filtres »). Les tuiles comptent les clients du périmètre (Mes dossiers + filtres communs) ; elles ne filtrent que dans la Synthèse (clic). L'onglet « Actions & planning » affiche le nombre d'ACTIONS en retard, la tuile « Actions en retard » compte les CLIENTS concernés : l'explication de la tuile le dit. Colonnes Objectif, Secteur, Dernier échange : masquées par défaut, cases dans « Filtres » (rien n'est supprimé). « Mes clients » (Synthèse) devient « Mes dossiers » partout. Avancement : Budget et Statut ne sont plus des colonnes à part mais sous le nom du client (pour que les 11 étapes tiennent sans défilement) ; nom des étapes écrit à la verticale dans l'en-tête ; sous 1280 px chaque dossier devient une carte avec les 11 étapes sur une rangée. Le trait orange à gauche signifie désormais « échéance aujourd'hui » (avant : orange aussi pour « sans action » et « inactif », qui restent écrits dans la ligne). Les deux contrôles existants `verif-invest-crm-v2` et `verif-invest-avancement` ont été ajustés (vue par défaut, plus de défilement latéral).

- 03/12/2026 — Tâche 9 : AUCUNE migration, aucune donnée copiée ni réécrite, aucun droit modifié. Frise : nouvelle fonction `friseDossier` (ficheOffres.mjs) qui lit les 11 étapes via `etapeCourante`, la même fonction que `lignesAvancement` ; les cartes de mission de la fiche l'utilisent (l'ancienne `friseOffre2` à 7 étapes reste dans le module mais n'est plus affichée). Autres endroits corrigés : « Étape » de la liste des missions, étape actuelle de l'en-tête de mission (maintenant l'étape principale du pilotage), cartes de l'onglet Actions & planning (nouveau champ `etapeDossier`). NON changé : la frise à 8 jalons (Projet → Transmission) à l'intérieur de la mission ouverte, qui sert de navigation entre onglets (à trancher par François : la garder, ou la remplacer par les 11 étapes). Budget : source unique = fiche client (`besoinClient`, celle de la liste : budget maximum du dossier investisseur, à défaut la colonne budget). Il est lu par la carte de mission, la grille Projet, la vue d'ensemble de la mission et le résumé de « Projet & situation », avec la mention « Repris de la fiche client ». Le budget du questionnaire du dossier reste stocké et modifiable dans le questionnaire, mais n'est plus affiché comme « le budget » : si les deux valeurs diffèrent, c'est la fiche qui fait foi (écart non recensé sur les vraies données, accès base non utilisé). L'apport garde son double (fiche / questionnaire) : hors demande, à traiter si besoin. Capacité bancaire : la seule saisie qui existe est « Capacité bancaire / refinancement » de l'étude patrimoniale (texte libre, `analyse.analyse_bancaire`, à défaut `analyse.capacite_emprunt`) ; la case l'affiche (coupée à 90 caractères, texte complet au survol) ou « Non renseignée ». Elle est distincte de la « Capacité d'investissement indicative » calculée dans la mission (revenus, charges, crédits) : deux notions, deux libellés. Documents : une seule liste déroulante colorée par pièce (plus d'étiquette en double) ; passer à « Demandé » note la date du jour sans écraser une date existante ; une demande ancienne sans date affiche « Date de la demande inconnue ». Prochaine action : la première de « À faire maintenant » (déjà triée par urgence), encadrée en haut ; « C'est fait » et « Reporter » existent quand c'est une tâche (même mise à jour qu'avant) ; quand c'est l'action d'une étape ou une pièce à demander, ce sont les boutons habituels (Ouvrir, Définir, Demander) : « C'est fait » sur une étape demanderait de changer le statut de l'étape, non fait. « Ancienne vue CRM » : bouton, propriété, mémorisation du choix et accès retirés ; la fonction `CRMAncien` (≈1 100 lignes) n'est plus appelée mais N'EST PAS supprimée : six contrôles historiques lisent `CRM.jsx` et je ne peux pas les relancer en local ; à supprimer dans une tâche à part avec ces contrôles. Style : en-tête en bandeau bleu nuit, blocs `SectionBloc` (BlocCarte) à la place des titres nus, tuiles `TuileChiffre` pour « État du dossier ».

## Comptes rendus

### Tâche 1 — Socle commun style Rénovation (en ligne, demande de fusion #383)

Fait : les briques communes existent, aucune page n'a changé. Tuile de chiffre (six couleurs, état « non disponible » distinct de 0), bloc avec titre en capitales et zone d'actions, bandeau d'accueil bleu nuit, tableau contrasté (en-tête bleu nuit, une ligne sur deux teintée, trait coloré à gauche selon l'urgence : retard rouge, aujourd'hui orange), étiquettes par type (client bleu, bien vert, prospect violet, équipe gris). Seul changement visible : les champs de saisie d'Invest n'ont plus l'aspect « machine à écrire » (entrée ajoutée au journal des mises à jour). Rénovation et portail client inchangés.
Contrôles : tous verts (29), contrôle ajouté `scripts/verif-invest-style-renovation.mjs`. Conflit sur le journal des mises à jour résolu (entrées des deux côtés conservées). Fusionné, déploiement terminé.
Pour les tâches suivantes : importer depuis `src/Invest/styleRenovation.jsx`.

### Tâche 2 — Tableau de bord : présentation (en ligne, demande de fusion #384)

Fait : le tableau de bord Invest prend le style Rénovation. Bandeau « Bonjour <prénom> » avec une phrase de la journée (dossiers à traiter dont en retard, dossiers chez une banque ou un notaire, dossiers Invest en cours) ; quatre tuiles (En retard, Aujourd'hui, Confié à l'équipe, Traité aujourd'hui x / total) ; bloc « À traiter maintenant » avec Tous / Mes dossiers et un bouton « Filtres » pour le type, deux niveaux (en retard ou bloqué en rouge, prévu aujourd'hui en orange), le reste de la semaine replié ; cartes colorées par type avec trait d'urgence à gauche, prochaine action, étiquette « la main : Banque » et bouton Traiter (volet de décision existant). Un client = une ligne. Colonne de droite : priorités du jour, où en sont les dossiers, équipe (charge par personne). Plus de texte coupé ; sur téléphone, compteurs sur deux colonnes et filtres dans un seul bouton. Un chiffre non calculable s'affiche « non disponible », jamais 0. Aucune règle de classement ni donnée modifiée. Pas de migration, pas de changement de droits d'accès.
Contrôles : script `scripts/verif-invest-tableau-bord-presentation.mjs` (workflow dédié) ; le contrôle du socle a été ajusté (le tableau de bord utilise désormais le socle). Un premier passage a échoué sur la compilation (mauvais chemin d'import), corrigé avant fusion. Rendu à l'écran non vérifié visuellement en local (pas de compilation locale) : à regarder sur téléphone et bureau.
Pour la tâche 3 : le bouton Traiter appelle `openDecision` dans `Dashboard.jsx` (volet `DecisionDrawer`) ; les cartes sont dans `DashboardVue.jsx` (`CarteDossier`).

### Tâche 3 — Tableau de bord : action précise et validation en un clic (en ligne, demande de fusion #385)

Fait : chaque bien affiche l'action qui correspond à son état, au lieu du texte unique d'avant. Exemples (issus des tests, données fictives) : « Envoyer l'offre au vendeur » (offre à faire), « Lancer l'analyse du bien » (à analyser), « Obtenir la réponse du client sur la proposition » (proposé à un client) ; si l'échéance est dépassée, l'action devient une relance. Bien abandonné, archivé ou vendu : « Aucune action : bien abandonné » ; statut inconnu : « Aucune action proposée pour le statut … : à vérifier ». Le même texte sert dans le mail du matin.
Le volet « Décider » devient « Qu'est-ce qui a été fait ? » : six gros boutons (Fait, Relancé j'attends, Reporter, Confié à quelqu'un, Bloqué, Abandonner). On choisit, la suite (qui, prochaine action, pour quand) est déjà remplie et modifiable, puis « Valider » : deux gestes au lieu de cinq champs. « Confié » demande de choisir la personne. Note facultative, obligatoire seulement pour « Abandonner » (qui ne crée pas de tâche). Tout le volet est dans la même police.
Enregistrement : mêmes colonnes. Point à savoir : la note vide est remplacée par la réponse choisie (jamais de vide en base). Le schéma de cette table n'étant pas dans le dépôt, je n'ai pas pu vérifier s'il impose un commentaire ; aucune règle côté serveur n'a été touchée, aucune migration. Les champs spécifiques aux biens (client à proposer, montant d'offre) ne sont plus demandés. Et les anciens libellés (« Faire offre », « Proposer à un client »…) ne changent plus le statut du bien : seul « Abandonner » l'archive.
Contrôles : script `scripts/verif-invest-tableau-bord-decision.mjs` (workflow dédié), tous verts. Rendu non vérifié à l'écran en local (pas de compilation locale) : à regarder sur téléphone et bureau.

### Tâche 4 — Prospection : présentation (en ligne, demande de fusion #386)

Fait : la page Prospection prend le style Rénovation. En-tête bleu nuit « CRM Prospection » avec Actualiser, Importer, Coller une liste, Nouveau prospect. Le texte « Import accepté : CSV, JSON… » n'est plus affiché en permanence : il apparaît quand on clique sur Importer (petite fenêtre avec « Choisir un fichier ») et dans la fenêtre Coller une liste. Quatre tuiles (Prospects actifs, En relance, À traiter, CA potentiel), chacune avec une phrase qui explique comment elle est comptée ; un chiffre impossible à calculer affiche « non disponible » (liste pas chargée, ou CA sans aucun montant saisi). Les 13 actifs / 16 prospects ne sont pas une erreur : « actifs » exclut signés et perdus, le total de l'Analyse les inclut ; c'est maintenant écrit sur les deux tuiles. Une seule barre dans un bloc « Vues et filtres » : les cinq vues, la recherche, le conseiller, Tous / À traiter / En retard / RDV / Chauds.
Pipeline : chaque colonne est un bloc (titre en capitales, icône, compteur), les cartes sont teintées selon l'étape, le conseiller est une étiquette colorée, avec prochaine relance, retard en jours et température sur 100 ; colonnes adaptatives, Perdu étroite en dernier : Proposition et Signé se voient sans défiler sur un écran d'ordinateur courant. Planning : noms à la ligne (plus coupés), tous les prospects en retard listés avec leur retard. Téléphone : boutons du haut sur deux colonnes sans débordement, plus de grand cadre vide, colonnes qui défilent au doigt (glisser-déposer désactivé sur téléphone), liste défilante. Police des champs et compteurs : plus de chasse fixe sur cette page. Aucune règle, aucun score, aucune donnée modifiés ; pas de migration ni de droits changés. Accès : page « prospection » déjà enregistrée, rien ne change.
Contrôles : script `scripts/verif-invest-prospection-presentation.mjs` (workflow dédié) ; le contrôle du socle a été ajusté (Prospection utilise désormais le socle). Un premier passage a échoué sur la compilation (import sans extension .jsx), corrigé ; ensuite tous les contrôles verts (30). Entrée ajoutée au journal des mises à jour. Rendu non vérifié visuellement (pas de compilation locale) : à regarder sur ordinateur et téléphone, surtout la largeur des colonnes.
Pour la tâche 5 : étapes dans `STATUTS` de `Prospection.jsx` ; colonnes dans `PipelineColumn`, largeurs dans `colonnesPipeline` (module de présentation).

### Tâche 5 — Prospection : étape « À relancer » + compteur (en ligne, demande de fusion #387)

Fait : les colonnes Relance, Relance 1 et Relance 2 sont devenues une seule colonne « À relancer ». Chaque carte (pipeline, planning, liste) et la fiche montrent « 1re relance », « 2e relance » ou « 3e relance » ; dans la fiche, un sélecteur « Compteur » permet de le régler. Aucune donnée réécrite, aucune migration, aucun droit modifié : seul l'affichage regroupe. Équivalences : une ancienne Relance = 1re, Relance 1 = 2e, Relance 2 = 3e. La pénalité de score et l'alerte de l'Analyse (devenue « 3e relance ») portent sur les mêmes prospects qu'avant ; tuiles, filtres, import et collage inchangés. L'historique d'un changement d'étape écrit aussi le compteur. Dans l'Analyse, le graphique par étape a une ligne « À relancer » au lieu de trois.
Comptes avant / après : le regroupement ne peut que sommer les trois anciennes étapes (vérifié par le script sur un exemple fictif) ; les comptes réels n'ont pas pu être relevés (accès base refusé). À lire à l'écran : total des trois anciennes colonnes = nouvelle colonne.
Contrôles : script `scripts/verif-invest-prospection-relances.mjs` (workflow dédié), tous verts (31), fusionné, déploiement en ligne. Entrée ajoutée au journal des mises à jour. Rendu non vérifié visuellement.

### Tâche 6 — Prospection : score expliqué en une phrase (en ligne, demande de fusion #389)

Fait : chaque prospect affiche une phrase qui dit pourquoi il est chaud, tiède ou froid. Exemples (issus des tests, données fictives) : « Chaud : RDV pris et étape RDV atteinte » ; « Froid : aucune prochaine action planifiée et relance en retard ; acquis : nouveau contact à traiter ». Le score sur 100 et la température ne changent pas. La phrase est sur les cartes du pipeline (une ligne discrète, complète au survol), du planning (à la ligne) et de la liste, et en haut de la fiche : le gros bloc du score est remplacé par une version compacte (score sur 100, phrase, « ce qui pèse le plus » avec ses points, barre) ; le détail du score se déplie avec « Voir le détail du score ».
Incohérence de l'audit : un simple RDV est « Chaud 91 » et une proposition envoyée 74, parce que le RDV vaut jusqu'à 35 points d'intention (+15 de suivi) et la proposition 25 d'étape. La phrase le dit honnêtement (« ce qui pèse le plus : l'intention, 35 points sur 35 ») ; la règle de calcul n'est pas changée, c'est à François de décider si elle doit l'être.
Correction : dans la fiche, le bandeau du haut n'est plus collé et la barre de boutons du bas n'est plus translucide ni décalée (fond plein, au ras du bord), elle ne recouvre plus le contenu.
Limite : pas de phrase du type « aucun contact depuis 15 jours » (aucune date de dernier contact n'entre dans le score).
Contrôles : script `scripts/verif-invest-prospection-score-explique.mjs` (workflow dédié). Un premier passage a échoué : le contrôle de la tâche 4 interdit les textes coupés dans le planning ; corrigé (phrase à la ligne). Ensuite tous verts, fusionné. Entrée ajoutée au journal des mises à jour. Rendu non vérifié visuellement (pas de compilation locale) : à regarder la fiche sur ordinateur et téléphone.

### Tâche 7 — Un prospect saisi dans Prospection ou dans le CRM Clients, sans doublon (en ligne, demande de fusion #391)

Fait : une fiche client au statut « Prospect » apparaît maintenant dans Prospection (colonne Nouveau, planning, liste, tuiles), avec l'étiquette « Fiche CRM Clients » ; un clic ouvre la fiche dans le CRM (statut et conseiller se changent là-bas, le glisser-déposer est refusé avec un message). Dans le CRM, un bloc « Prospects de la page Prospection » (replié, en haut de la Synthèse) liste les prospects de Prospection qui ne sont ni convertis, ni perdus, ni déjà clients, avec « Ouvrir dans Prospection ». Doublons : à la création d'un prospect, d'un client (nouveau contact) et à l'import / liste collée, la base est relue et on compare e-mail, téléphone (écrit de n'importe quelle façon) et nom + prénom. Même e-mail ou téléphone : création refusée, message « X existe déjà dans le CRM Clients / dans Prospection (le même e-mail) » avec proposition d'ouvrir l'existant. Même nom + prénom seulement : on propose d'ouvrir, ou de créer quand même. À l'import, les personnes déjà connues sont écartées et comptées dans le message. Tableau de bord : une personne présente des deux côtés (ou déjà client en cours) n'est comptée qu'une fois.
Aucune migration, aucun droit modifié, aucune donnée existante touchée ; donc pas de simulation ni de sauvegarde à prévoir. Les doublons déjà présents en base ne sont pas supprimés (cela demanderait une fusion de données, soumise à l'arrêt obligatoire) : seul l'affichage les écarte (Prospection n'affiche pas une fiche CRM qui a déjà une ligne prospect, le tableau de bord ne compte qu'une fois). Comptes réels de doublons existants non relevés (accès base refusé aux sessions précédentes, non contourné). Si François veut nettoyer les doublons passés : à décider séparément.
Contrôles : script `scripts/verif-invest-prospect-sans-doublon.mjs` (workflow dédié). Un premier passage a échoué : le contrôle de la tâche 4 exige `draggable={glisser}` tel quel ; le refus du glisser se fait donc dans le gestionnaire. Ensuite 39 contrôles verts, fusionné, déploiement terminé. Deux workflows (verify-organisation-jour, verify-refonte-lot4) échouent sur les envois directs, y compris sur main, avant cette tâche : pas liés. Entrée ajoutée au journal des mises à jour. Rendu non vérifié à l'écran en local.
Pour la tâche 8 : `CRM.jsx` reçoit maintenant `onNavigate` ; `FormulaireClient` accepte `onOuvrirExistant` ; le bloc est `src/Invest/crm/CrmProspectsProspection.jsx`.

### Tâche 8 — CRM Clients : présentation (en ligne, demande de fusion #393)

Fait : le CRM Clients prend le style Rénovation et s'ouvre sur l'Avancement (puis Synthèse, puis Actions & planning, avec le nombre d'actions en retard sur ce dernier onglet). Bandeau bleu nuit « CRM Clients » (Actualiser, Ancienne vue CRM, Nouveau client inchangés), six tuiles (Clients, Actifs, En recherche, En attente / pause, Dossiers terminés, Actions en retard) avec une phrase d'explication ; « non disponible » si les dossiers ou les actions n'ont pas pu être lus. Une seule barre d'outils : les trois vues, la recherche, Mes dossiers, quatre petits filtres (Conseiller, Étape, Budget, Alertes) et un bouton « Filtres (n) » qui range les autres listes dans un panneau qui défile (jamais plus de la moitié de l'écran sur téléphone).
Avancement : bloc « Avancement des dossiers » avec légende (vert, bleu, violet, rouge, gris), en-tête bleu nuit, lignes teintées en alternance avec trait rouge (retard ou blocage) ou orange (échéance aujourd'hui), les 11 étapes toutes visibles et reliées par un fil, à droite « Où en est-on » en trois lignes (étape et qui a la main, prochaine action, échéance en clair comme « en retard de 3 jours »). Synthèse : prochaine action à la ligne (jamais coupée) ; Objectif, Secteur et Dernier échange masqués par défaut, à cocher dans « Filtres ». Lignes plus contrastées dans tous les tableaux (y compris Actions & planning). Téléphone : barre compacte, tuiles sur deux colonnes, chaque dossier en carte avec ses 11 étapes sur une rangée.
Non touché : fiche client et sa frise, budget, documents, bouton « Ancienne vue CRM » (tâche 9), notifications (tâche 10). Aucune règle, aucune donnée, aucune migration, aucun droit modifié. Accès : page « crm » déjà enregistrée, rien ne change.
Contrôles : script `scripts/verif-invest-crm-presentation.mjs` (workflow dédié, 18 vérifications) ; tous les contrôles GitHub verts, fusionné, déploiement terminé. Deux contrôles anciens ajustés (voir journal). Entrée ajoutée au journal des mises à jour. Rendu NON vérifié visuellement (pas de compilation locale) : à regarder sur ordinateur (largeur des 11 étapes, en-tête à écriture verticale) et sur téléphone.
Pour la tâche 9 : la frise de la fiche et celle de l'Avancement doivent placer le dossier à la même étape ; l'étape actuelle de l'Avancement vient de `etapeCourante` (`lignesAvancement`). Le bouton « Ancienne vue CRM » est dans `CrmV2.jsx` (bandeau).

### Tâche 9 — CRM Clients : cohérence de la fiche client (en ligne, demande de fusion #395)

Fait : la fiche client dit la même chose que l'Avancement. (1) Frise : les 11 étapes du dossier, et la même étape actuelle (exemple issu des tests, données fictives : un dossier dont Financement est en cours est à « Financement, 8 sur 11 » dans la fiche comme dans l'Avancement, au lieu de « Offre » avant). (2) Budget : une seule source, la fiche client, la même que la liste ; la mission, sa grille Projet et son résumé la lisent et écrivent « Repris de la fiche client ». Capacité bancaire : branchée sur la saisie « Capacité bancaire / refinancement » de l'étude patrimoniale ; vide, elle dit « Non renseignée » et où la saisir. (3) Documents : un seul statut par pièce, modifiable d'un clic, avec « Demandé le … ». (4) Prochaine action encadrée en haut de la fiche, avec « C'est fait » et « Reporter » (tâches). (5) « Ancienne vue CRM » retiré. (6) Fiche en style Rénovation : bandeau, blocs, tuiles.
Aucune migration, aucune donnée existante touchée, aucun droit modifié, donc ni simulation ni sauvegarde. Pas de chiffre financier concerné.
Points à décider (François) : garder ou remplacer par les 11 étapes la frise à 8 jalons dans la mission ouverte ; si le budget du questionnaire et celui de la fiche diffèrent sur des vrais dossiers, la fiche gagne (écarts non relevés) ; l'apport a le même double saisie ; suppression du code mort de l'ancienne vue (`CRMAncien`) à faire à part.
Contrôles : script `scripts/verif-invest-crm-fiche-coherence.mjs` (workflow dédié, 9 vérifications) ; trois anciens contrôles ajustés (`verif-invest-crm-v2`, `verif-invest-crm-presentation`, `verif-fiche-client-v1`). Entrée ajoutée au journal des mises à jour. Rendu non vérifié visuellement (pas de compilation locale) : à regarder la fiche sur ordinateur et téléphone (frise à 11 étapes qui passe à la ligne, bandeau).
Pour la tâche 10 : rien de cette tâche ne touche les notifications ni les droits.
