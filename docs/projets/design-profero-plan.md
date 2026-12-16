# Projet : Design et interface de Profero Plan

Demande de François (16/12/2026) : « Revois pour commencer le design et
l'interface » de Profero Plan, l'outil de plan et découpe utilisé par les
équipes Invest (avant achat, sur un bien) et Réno (sur une opération).
Point de départ : l'audit `docs/project/AUDIT-DESIGN-PROFERO-PLAN.md`.

---

<!-- Sections de François : Claude ne les modifie jamais. -->
<!-- Rédigées par Claude le 16/12/2026 à partir de l'audit et des réponses de
     François (« Oui, comme la réno, en onglets, lance les correctifs »). -->

## Objectif métier

Un conseiller Invest ou un conducteur Réno ouvre une étude de découpe et
sait, sans formation : où il en est, quelle est l'étape suivante et quoi
cliquer. L'écran parle son langage (pas de codes techniques ni d'anglais),
ressemble au reste de l'application Rénovation (style dense, outil de
bureau) et une étude se lit en onglets, un sujet à la fois.

## Règles et invariants

- Les calculs ne changent pas : mêmes surfaces, mêmes statuts, mêmes
  réserves, mêmes scénarios que les réponses de référence de Profero Plan
  (`tests/division/`). Le projet ne touche que l'affichage et les réglages
  proposés par défaut.
- Une impossibilité reste visible : un vide, un inconnu ou un calcul qui
  n'aboutit pas ne s'affiche jamais comme un plein, un « conforme » ou un
  « fait ».
- Style : celui de Rénovation (dense, police étroite), couleur d'accent
  grise de Profero Plan ; les boutons principaux restent clairement visibles
  (pas d'aspect « désactivé »).
- Une étude = des onglets en haut de page.
- Captures de compte rendu : « exemple issu des tests, données fictives »
  tant qu'aucune vraie étude n'existe.

## Hors périmètre

- Le moteur de calcul (générateur, règles, géométrie).
- La structure de la base et les droits d'accès.
- La visite terrain côté Invest (onglet du bien).
- Les nouvelles fonctionnalités (exports PDF/DXF, 3D…).

## Description des étapes

1. Correctifs immédiats relevés par l'audit.
2. Boutons et couleurs cohérents.
3. Une étude en onglets.
4. Avancement de l'étude et « Étape suivante ».
5. Niveaux utilisables (y compris sur téléphone).
6. Vocabulaire métier partout.
7. Découpe plus simple à lancer.
8. Plan allégé.
9. Lisibilité alignée sur Rénovation.
10. Téléphone pour les conseillers (périmètre à confirmer par François).

## Validation automatique

Règle par défaut de `CLAUDE.md` (aucune migration ni chiffre financier
attendus), avec : une différence avec les réponses de référence de Profero
Plan est un contrôle rouge.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.
Repères C1, B3, A6… : constats de l'audit.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Correctifs immédiats : barres de complétude pleines à 0 % (C1), texte « Renseigner :e » (B3), bouton « Confirmer les 0 usage(s) » masqué et copies de travail distinguées (A6), « inconnu » en double dans les fiches A–F, sélecteur de fichier en français (B7) | en ligne | défaut | vérification : barre à 0 % = largeur nulle, libellés corrects ; réponses de référence inchangées | #781 |
| 2 | Boutons et couleurs : style « principal plein » / « secondaire », onglet actif marqué, bleu vif et couleurs codées en dur remplacés, couleurs d'état centralisées et lisibles en sombre (D1–D3) | en ligne | défaut | vérification : plus de couleur codée en dur dans `src/Division/ecrans` ; contraste ≥ 4,5:1 sur les pastilles | #784 |
| 3 | Une étude en onglets en haut de page (Niveaux, Plan, Relevé technique, Découpe, Usages, Export), assistant en panneau latéral (A3) | en ligne | défaut + captures dans le compte rendu | hauteur de page d'une étude divisée par ~3 ; chaque onglet en 1 geste | #785 |
| 4 | Avancement de l'étude et bouton « Étape suivante », message d'accueil sur étude vide (A1) | en ligne | défaut | parcours de test : étude vide → « Importer le plan » ; une étape bloquée s'affiche « bloqué : raison », jamais « fait » | #786 |
| 5 | Niveaux en cartes avec gros bouton « Importer le relevé / Ouvrir le plan » (A2, F2) | en ligne | défaut | capture 390 px : toutes les actions visibles sans défilement horizontal | #787 |
| 6 | Vocabulaire : codes 3A/3B/PRO/BEDROOM/UNKNOWN remplacés ou repliés dans « Détails techniques », une seule commande par question dans les fiches A–F (B1–B6) | en ligne | défaut + liste avant / après dans le compte rendu | vérification : codes listés absents hors « Détails techniques » | #788 |
| 7 | Découpe : « Exploration » par défaut, « Relancer en exploration » en cas d'échec, un bouton principal par scénario (A4, A5) | en ligne | défaut | sur le plan de test, la 1re recherche donne au moins un scénario ; scénarios identiques aux références | #789 |
| 8 | Plan allégé : bouton « Calques », légende courte, « Que voulez-vous placer ? », fond sombre du plan (E2–E4, D4) | en ligne | défaut | saisie d'une chute EU/EV en 2 clics au lieu de 3 | #790 |
| 9 | Lisibilité alignée sur Rénovation (D5, D6) | en ligne | défaut | texte courant ≥ 13 px, au plus 2 niveaux d'encadrés | #791 |
| 10a | Téléphone, consultation et relevé : sur 390 px, consulter l'étude (plan, scénario retenu, ce qui manque) et remplir le relevé technique une question par ligne (F3, F4) | en ligne | défaut | parcours conseiller sur 390 px capturé : aucune action hors écran, aucun défilement horizontal | #792 |
| 10b | Téléphone, pose des éléments ponctuels : viseur fixe au centre + bouton « Placer ici » après « Que voulez-vous placer ? » (chute EU/EV, arrivée d'eau, compteurs, entrée, tableau…), toucher un mur pour le marquer porteur ; zones et lignes réservées à l'ordinateur, dit clairement sur téléphone | en ligne | défaut | au banc tactile 390 px : un élément ponctuel posé en 3 gestes (choisir, glisser, « Placer ici »), même opération enregistrée qu'à l'ordinateur ; essai réel par un conseiller à prévoir | #794 |

## Journal des décisions

- 16/12/2026 — Audit de l'interface sur un banc local (exemple issu des
  tests, données fictives) : `docs/project/AUDIT-DESIGN-PROFERO-PLAN.md`.
- 16/12/2026 — Réponses de François : style « comme la Réno » (dense) ;
  étude « en onglets » ; « lance les correctifs ». Ordre revu par rapport à
  l'audit : les onglets (3) passent avant l'avancement (4) et les niveaux en
  cartes (5), qui s'y logent. Maquettes préalables non retenues : François
  a tranché la forme (onglets) ; les captures dans chaque compte rendu
  servent de contrôle.
- 16/12/2026 — Question encore ouverte (tâche 10) : sur téléphone, les
  conseillers doivent-ils seulement consulter et remplir le relevé, ou aussi
  dessiner les contraintes sur le plan ?
- 16/12/2026 — Tâche 1 : « Renseigner :e chute EU/EV confirmée » figure tel
  quel dans les réponses de référence de Profero Plan
  (`tests/division/releve/cas-releve.json`). Le bilan (`bilan.mjs`) n'est donc
  pas modifié ; le texte est corrigé à l'affichage (`libelleSuggestion`).
  Conséquence acceptée : « Renseigner : chute EU/EV confirmée » et
  « Renseigner : Chute EU/EV confirmée » peuvent apparaître tous deux (deux
  compléments distincts pour le bilan) ; le regroupement relèvera de la
  tâche 6 (vocabulaire).
- 16/12/2026 — Tâche 2 : en thème sombre, le bouton principal est gris clair
  #C4C9D0 avec texte foncé (le gris #5F6670 se confondait avec le fond
  sombre) ; en clair, gris foncé #4B5563 et texte blanc. Les couleurs vivent
  dans `src/Division/ecrans/couleursPlan.mjs` ; les petits éléments sans
  thème (pastilles, alertes, liens) les lisent par variables CSS posées sur la
  page. Les couleurs de dessin du plan (lots, types d'éléments, sélection,
  usages, cloisons) gardent leurs valeurs et sont regroupées dans ce même
  module (`DESSIN`), y compris celles des modules de calcul d'affichage
  (affichagePlan, decoupes, modeB, usagesEcran). « Réimporter un relevé »
  reste secondaire quand un plan existe ; « Retenir pour édition » devient
  le bouton principal d'une carte de scénario (la tâche 7 reverra la carte).
- 16/12/2026 — Tâche 3 : libellés des onglets repris de l'existant
  (« Découpes », « Exports » au pluriel, comme les sous-onglets d'avant) ; la
  visite terrain du bien va dans l'onglet Niveaux. Le message « faire d'abord »
  renvoie à l'onglet Plan (c'est là qu'on importe le relevé), et à l'onglet
  Niveaux quand l'étude n'a aucun niveau. Le relevé technique reste accessible
  sans plan (les fiches A–F se remplissent avant l'import). Position (onglet,
  sous-onglet, niveau) mémorisée pour la session du navigateur, par étude :
  l'URL n'est pas utilisée (l'étude ouverte elle-même n'y figure pas). Assistant
  monté au premier clic, replié sans être démonté ; sur grand écran l'étude se
  décale pour rester lisible à côté.
- 16/12/2026 — Tâche 4 : 6 étapes (Niveaux et plan importé, Géométrie validée,
  Contraintes et relevé technique, Découpe (scénario retenu), Usages des pièces,
  Export), déduites sans nouveau calcul : statut du niveau (géométrie, validation
  technique), bilan de préparation calculé par le même `calculerBilan` que
  l'onglet Relevé technique (blocages de l'aptitude à la découpe, hors « plan
  importé » / « géométrie validée » déjà portés par les étapes 1–2), scénario
  retenu ou variante de redécoupage, saisie des usages de la dernière variante
  (`bilanSaisie`, compteur de l'onglet Usages). Choix : l'étape 3 est « faite »
  quand la validation technique vaut pour le plan courant (sans elle le
  générateur marque ses résultats « provisoires ») ; « en cours » si la découpe
  est possible sans elle. Une circulation sans statut enregistré ne compte pas
  comme usage manquant (copie de travail). L'export n'est jamais « fait » (aucune
  trace d'export en base) ; quand les étapes 1 à 5 sont faites, la barre dit
  « Étude : au mieux préfaisable à confirmer ». L'avancement est relu à chaque
  changement d'onglet (les actions faites dans un onglet s'y voient en changeant
  d'onglet).
- 16/12/2026 — Tâche 5 : résumé de carte limité à ce que l'écran lit déjà
  (origine et date de la version courante : « Relevé importé le … » / « Plan
  modifié le … »). Le nombre de pièces n'est pas affiché : il n'existe que dans
  le rapport de l'import, qui ne suit pas les modifications du plan faites
  ensuite, et la surface n'est stockée nulle part (il faudrait la recalculer).
  « Ajouter un bâtiment » / « Ajouter un niveau » sont pleins seulement quand
  c'est l'action attendue (étude sans bâtiment, bâtiment sans niveau), pour que
  l'« Étape suivante : Ajouter le bâtiment et ses niveaux » pointe vers un
  bouton visible ; secondaires sinon. Étude archivée ou versions illisibles :
  pas d'« Importer le relevé », simple bouton secondaire « Onglet Plan ».

- 16/12/2026 — Tâche 6 : une seule table de libellés d'affichage
  (`src/Division/ecrans/vocabulaire.mjs`) ; les textes produits par les modules
  (explications du bilan, réserves, raisons) sont traduits à l'affichage
  (`traduireTexte`), leurs sorties restent identiques aux références. Le libellé
  des aptitudes (« Découpes (regroupement) », « Affectations d'usages ») n'est
  pas changé : il est partagé avec la visite terrain Invest (hors périmètre).
  Fiches A–F : la liste d'état est remplacée par une case « à confirmer » à côté
  de la valeur (vide = « Inconnu ») ; seul l'état « Connu sans valeur » (incohérent,
  compté comme renseigné par le bilan) ne peut plus être créé ; s'il existe déjà,
  la valeur s'affiche « Inconnu (marqué « connu » sans valeur) ». « Graine du
  générateur » devient « Numéro de tirage ». B5 (abréviations PI, COUL sur le plan)
  laissé à la tâche 8 (légende courte). Raccourci de l'assistant « Étude T2 » →
  « Découpe en T2 ? » ; ses messages au modèle gardent leurs codes.

- 16/12/2026 — Tâche 7 : « Exploration » n'est proposée que pour une nouvelle
  recherche ; les défauts d'origine de Profero Plan (`SAISIE_PAR_DEFAUT`,
  3 logements) restent dans le code, comparés aux références. Les réglages ne
  sont pas enregistrés à part en base : « réglages enregistrés » = paramètres de
  la dernière recherche du niveau (`division_generations.parametres`, refus
  compris), relus tels quels dans le formulaire. « Relancer en exploration »
  reprend les réglages de la recherche affichée (pas ceux du formulaire) en
  exploration, et n'apparaît pas si elle était déjà en exploration ni sur une
  étude archivée. Une recherche refusée (préparation bloquée) garde son message
  actuel, sans bouton : l'exploration n'y changerait rien. « Afficher sur le
  plan » passe en bouton secondaire (le style « choisi » le faisait ressembler au
  bouton principal) ; libellé « Masquer du plan ». Typologies rangées dans
  « Réglages avancés » ; si aucune n'est cochée, l'avertissement s'affiche hors
  du bloc replié. Le menu « Plus… » s'ouvre vers le haut. L'export garde
  « (retenu pour édition) » dans sa liste (hors périmètre de la tâche).

- 16/12/2026 — Tâche 8 : fond sombre du plan obtenu par un filtre d'affichage
  (inversion des clartés, teinte conservée) posé sur le cadre du plan et les
  miniatures, plutôt qu'une seconde palette : les couleurs de DESSIN restent
  les mêmes et au même endroit ; `couleurAffichee()` calcule la couleur vue
  (vérifiée au banc : fond mesuré #191919 = calcul) et la vérification mesure
  le contraste dessus. Calques affichés par défaut : architecture seulement
  (« Textes et cotes » et « Autres traits » masqués) ; la légende cite les
  calques masqués non vides avec leur nombre, pour qu'aucun élément ne
  disparaisse sans le dire. « Mur porteur » de « Que voulez-vous placer ? » :
  un clic sur un mur applique la même opération que le bouton « Porteur » de la
  fiche (annulable par Ctrl+Z). Constat honnête sur « 2 clics au lieu de 3 » :
  la chute EU/EV était déjà le type proposé par défaut de l'outil « Point »
  (2 clics) ; le gain réel porte sur les autres éléments (arrivée d'eau,
  compteur, entrée… : 4 gestes avant, 2 maintenant). Le défilement interne de
  la bibliothèque d'équipements (onglet Relevé technique) n'est pas touché
  (hors des onglets visés).

- 16/12/2026 — Tâche 9 : échelle des tailles = celle de Rénovation (FONT.sm 12 px
  pour le secondaire, 13 px pour le courant, puis 14, 15…) ; FONT.xs (11 px) n'est
  plus utilisé dans Profero Plan (y compris les étiquettes en capitales : 12 px).
  Remplacement mécanique 10,5 / 11 / 11,5 → 12 ; 12,5 → 13 ; 13,5 → 14 ; 14,5 → 15.
  Exception documentée : les étiquettes dessinées sur le plan (Konva) gardent leur
  taille, elles suivent l'échelle du dessin (vérifiées par la tâche 8). Gris :
  T.textMuted (contraste 2,6 à 3:1) remplacé par T.textSub partout, sauf boutons et
  options désactivés (règle d'accessibilité : un élément inactif n'est pas tenu au
  4,5:1, et le gris pâle sert justement à le distinguer). Encadrés : le contenu d'un
  onglet n'est plus dans une carte (la barre d'onglets le délimite) et, dans Niveaux,
  le bâtiment devient une section titrée séparée par un trait. Espacements arrondis à
  la grille de 4 px (6 → 8, 10 → 8, 14 → 16, 18 → 16…), 0 à 2 px tolérés pour les
  ajustements fins (pastilles). Profondeur mesurée au banc plutôt que dans le code
  (les composants s'emboîtent à l'exécution).
- 16/12/2026 — Tâche 10 : François ne savait pas s'il fallait dessiner
  les contraintes sur téléphone et a demandé si c'était compliqué. Réponse
  donnée : les éléments posés en un point et la désignation d'un mur porteur
  se font bien au doigt (viseur fixe + « Placer ici ») ; tracer une zone ou
  une ligne précise serait lent et source d'erreurs, à laisser à
  l'ordinateur. Proposition : 10a (consultation + relevé) puis 10b (pose des
  éléments ponctuels au viseur). Réponse de François : « Oui ». Risque
  noté : ergonomie testée seulement en simulation ; essai réel par un
  conseiller à prévoir.

- 16/12/2026 — Tâche 10a : écran étroit = largeur ≤ 600 px, par une seule
  média-requête (`ecrans/telephone.mjs`) partagée par la feuille de style posée
  dans la coquille de l'espace et par le hook `useEcranEtroit` ; aucune détection
  d'appareil. Cibles de 44 px obtenues par cette feuille de style (règles
  « !important », seules capables de relever les tailles posées en ligne par les
  composants) plutôt que composant par composant : tout l'espace est couvert,
  l'ordinateur ne voit rien (vérifié au pixel près à 1 440 px). Onglets sur deux
  lignes de 4 cases et étapes en grille 3 × 2 au lieu de barres défilantes (un
  geste par onglet). Fiches A–F : l'état est écrit sous la valeur sur téléphone
  (l'infobulle ne s'affiche pas au doigt) ; « Connu » sans valeur s'écrit
  « Inconnu (marqué « connu » sans valeur) ». Outils de tracé retirés sur
  téléphone : « Que voulez-vous placer ? » en entier (la pose au viseur est la
  tâche 10b), linéaires et surfaces de la bibliothèque d'équipements, cloison /
  porte / circulation du redécoupage. Les éléments ponctuels et de paroi de la
  bibliothèque d'équipements gardent leur pose existante (choisir, puis toucher
  le plan, aperçu à valider). Le zoom au pincement existait déjà dans les trois
  plans (touch-action: none) : vérifié au banc, pas modifié. Deux tableaux
  techniques de l'import (correspondance des calques, plans détectés) gardent
  leur largeur minimale dans leur propre cadre défilant.

- 16/12/2026 — Tâche 10b : types proposés sur téléphone = types du référentiel
  qui admettent la géométrie « Point » (14, dont entrée, conduit, électricité,
  gaine technique, poteau, qui admettent aussi un tracé : sur téléphone ils se
  posent en un point) + « Mur porteur » ; dérivés du référentiel
  (`contraintes/viseur.mjs`), jamais recopiés. Le point posé est celui d'un clic
  d'ordinateur au centre du dessin, accrochage aux sommets compris (même
  tolérance de 10 px) : c'est ce qui garantit la même opération. Le viseur est
  décalé de 1 px (bordure du cadre) pour coïncider exactement avec ce centre
  (mesuré au banc : 195 / 583 px des deux côtés). Le mode reste actif après une
  pose (plusieurs chutes d'affilée), « Annuler » devient « Terminer ». À l'entrée
  du mode, la page défile juste assez pour montrer « Placer ici » (sinon un geste
  de plus). Le mur porteur reste au toucher direct, sans viseur (consigne de la
  tâche), annulable de la même façon. « Équipements sur le plan » (relevé
  technique) non modifié : ce n'est pas le même mécanisme (bibliothèque, accrochage
  aux parois, aperçu à valider avant toute écriture : un toucher accidentel n'y
  enregistre rien).

## Comptes rendus

### Tâche 1 — Correctifs immédiats (demande de fusion #781)

Ce qui change à l'écran (Profero Plan) :
- bilan du relevé : la barre d'une rubrique à 0 % est vide (elle était
  pleine) et suit le pourcentage ;
- « Renseigner : chute EU/EV confirmée » et « Renseigner : fenêtre
  confirmée » au lieu de « Renseigner :e … » ;
- Usages : « Confirmer les 0 usage(s) proposé(s) » n'apparaît plus quand il
  n'y a rien à confirmer ; deux copies de travail au même nom portent un
  numéro et leur date et heure de création dans la liste « Découpe » ;
- fiches A–F : « — choisir — » à côté de l'état « Inconnu » (au lieu de
  « inconnu » deux fois) ; si l'état dit autre chose alors que la réponse
  est vide, la réponse reste « inconnu » ;
- comparaison aux métrés : bouton « Choisir les métrés (PDF ou JSON) » en
  français et « Aucun fichier choisi », au lieu du sélecteur anglais.

Aucune migration, aucun droit d'accès, aucun chiffre financier. Réponses de
référence de Profero Plan inchangées (bilan non modifié). Vérification
`scripts/verif-plan-design-correctifs.mjs` (lot rapides-2). Entrée au
journal des mises à jour. Captures avant / après (exemple issu des tests,
données fictives) : `/tmp/claude-0/s/035559896740/scratchpad/design-t1/`.

### Tâche 2 — Boutons et couleurs (demande de fusion #784)

Ce qui change à l'écran (Profero Plan) :
- l'action attendue de chaque zone est un bouton plein : gris foncé et texte
  blanc en clair, gris clair et texte foncé en sombre (Nouvelle étude, Créer
  l'étude, Ajouter un bâtiment, Importer le relevé, Lancer l'import, Valider
  la géométrie, Lancer la recherche / le redécoupage, Retenir pour édition,
  Enregistrer…) ; les autres boutons sont entourés, texte normal ; un bouton
  indisponible a un contour en pointillés et un texte grisé ;
- onglets (Plan et import… Exports ; Fiches / Équipements / Métrés ;
  Paramètres / Résultats) : l'onglet ouvert est souligné et surligné ;
  outils et bascules (Sélection, Mesure, Afficher sur le plan / Masquer,
  modes de la variante) : l'option retenue est surlignée en gris ;
- plus de bleu vif : « Masquer », liens « Localiser », barres de complétude,
  bandeaux et bulles de l'assistant passent au gris de Profero Plan ;
- couleurs d'état (vert / ambre / rouge / gris) centralisées, avec une
  variante sombre : l'ambre « Conditionnel » est lisible en sombre ;
- le plan lui-même (lots, murs, portes, fenêtres, sélection) ne change pas.

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié. Vérification `scripts/verif-plan-design-couleurs.mjs` (lot
rapides-2) : aucune couleur codée en dur dans `src/Division/ecrans` hors
`couleursPlan.mjs` ; contraste mesuré en clair et en sombre — pastilles
d'état ≥ 5,3:1 (clair) et ≥ 6,5:1 (sombre), bouton principal 7,6:1 (clair) et
9,9:1 (sombre). Entrée au journal des mises à jour. Captures avant / après
(exemple issu des tests, données fictives), clair et sombre, 1440 px :
`/tmp/claude-0/s/035559896740/scratchpad/design-t2/` (liste des études,
étude avec niveaux, plan et import, bilan du relevé, onglets du relevé,
découpes paramètres et résultats, usages).

### Tâche 3 — Une étude en onglets (demande de fusion #785)

Ce qui change à l'écran (Profero Plan) :
- en-tête d'étude compact (retour, nom, bien ou opération, adresse, archiver),
  puis une barre d'onglets : Niveaux, Plan, Relevé technique, Découpes, Usages,
  Exports ; un seul contenu affiché à la fois ; la barre reste en haut quand on
  fait défiler, et défile de côté sur téléphone (390 px : aucun débordement de
  la page) ;
- Niveaux : visite terrain du bien et tableau des bâtiments et niveaux ; sur un
  niveau sans plan, « Importer le relevé » est un bouton plein qui ouvre
  l'onglet Plan de ce niveau ;
- Plan : sous-onglets « Plan et import » et « Contraintes » ; Découpes, Usages,
  Exports : la vue du plan correspondante, sans sous-onglets ;
- sélecteur de niveau en tête des onglets d'un niveau (« RDC — plan version 2 »,
  « R+1 — aucun plan »), le même d'un onglet à l'autre ;
- sans niveau : « Aucun niveau dans cette étude. Ajoutez d'abord un bâtiment et
  ses niveaux dans l'onglet Niveaux » + bouton « Aller à l'onglet Niveaux » ;
  niveau sans plan (Découpes, Usages, Exports) : « Ce niveau n'a pas encore de
  plan. Importez d'abord le relevé du niveau dans l'onglet Plan » + bouton
  « Aller à l'onglet Plan » ; plans pas encore lus ou illisibles : jamais
  « aucun plan » affirmé ;
- bouton « Assistant » dans la barre d'onglets : panneau à droite (plein écran
  sur téléphone), « Replier » garde la conversation ; contexte = niveau courant ;
- rouvrir une étude (même session du navigateur) ramène à l'onglet et au niveau
  où on l'avait laissée.

Hauteur de page d'une étude (exemple issu des tests, données fictives, banc
local, hauteur de défilement mesurée) :

| Écran | Avant | Après |
|-------|-------|-------|
| 1 440 px, sombre | 3 418 px (étude ouverte, plan et import ; 2 526 à 3 493 selon le sous-onglet) | Niveaux 834 · Plan 1 697 · Relevé technique 1 328 · Découpes 1 191 · Usages 1 203 · Exports 834 (moyenne 1 181, ÷ 2,9) |
| 390 px, sombre | 5 843 px (4 032 à 5 843) | Niveaux 819 · Plan 3 101 · Découpes 1 861 |

834 et 819 px = hauteur de l'écran : l'onglet tient sans défiler.

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié (blocs déplacés tels quels). Vérification
`scripts/verif-plan-design-onglets.mjs` (lot rapides-2) ; scripts existants mis
à jour pour la nouvelle place de l'assistant, du relevé et de l'import
(verif-division-assistant, -ecran-releve, -ecran-import). Entrée au journal des
mises à jour. Captures avant / après (exemple issu des tests, données
fictives) : `/tmp/claude-0/s/035559896740/scratchpad/design-t3/` (chaque onglet
en sombre 1 440 px, Niveaux et Découpes en clair, Niveaux / Plan / Découpes en
390 px, assistant ouvert en 1 440 et 390 px, étude vide, niveau sans plan).
Point en suspens : la remise en état automatique du banc local a été refusée
par le mode automatique ; sa sauvegarde est dans `design-t3/sauvegarde-banc/src`.

### Tâche 4 — Avancement de l'étude et « Étape suivante » (demande de fusion #786)

Ce qui change à l'écran (Profero Plan) :
- sous l'en-tête d'une étude, une barre d'avancement en 6 étapes : 1. Plan
  (niveaux et plan importé), 2. Géométrie, 3. Contraintes (et relevé
  technique), 4. Découpe (scénario retenu), 5. Usages des pièces, 6. Export ;
- chaque étape porte un état : fait (coche verte), en cours (horloge ambre),
  à faire (cercle gris), bloqué (rouge, raison écrite en toutes lettres sous la
  barre), non lu (donnée pas encore lue ou illisible, jamais « fait ») ;
- bouton plein « Étape suivante : … » (« Importer le relevé (R+1) », « Valider
  la géométrie », « Compléter et valider les contraintes », « Lever le
  blocage », « Retenir un scénario », « Affecter les usages des pièces »,
  « Exporter l'étude ») qui ouvre l'onglet, le sous-onglet du plan et le niveau
  où agir ; cliquer une étape ouvre aussi son onglet ; « Détail » déplie l'état
  de chaque niveau ;
- plusieurs niveaux : « 1/2 » sur l'étape, l'étape suivante vise le premier
  niveau en retard ;
- étude sans niveau : « Pour commencer : 1. Ajoutez le bâtiment et ses niveaux,
  puis importez le relevé iMapper de chaque niveau. » + « Étape suivante :
  Ajouter le bâtiment et ses niveaux » ;
- au mieux « Étude : au mieux préfaisable à confirmer » ; l'export n'est
  jamais « fait » ;
- une ligne sur ordinateur ; en 390 px les étapes défilent de côté, « Détail »
  et le bouton passent dessous (aucun débordement de la page).

Exemple issu des tests, données fictives (banc local) : étude démo à 2
niveaux → « 1. Plan 1/2 · 2. Géométrie 1/2 · 3. Contraintes en cours »,
« Étape suivante : Importer le relevé (R+1) » ; RDC seul géométrie validée →
« Compléter et valider les contraintes » (onglet Plan › Contraintes) ; scénario
retenu → « Affecter les usages des pièces » ; entrée retirée du plan →
« 3. Contraintes — bloqué : Aucune entrée confirmée : aucun lot ne peut être
déclaré accessible, aucune découpe ne peut aboutir ».

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié : déduction dans le module pur `etude/avancementEtude.mjs` à partir des
statuts existants. Vérification `scripts/verif-plan-design-avancement.mjs`
(lot rapides-2, 44 contrôles). Un contrôle rouge au premier passage
(`EcranEtude.jsx` à 200 lignes, limite « composant court » de la tâche 3) :
corrigé en retirant deux lignes vides. Entrée au journal des mises à jour.
Captures (exemple issu des tests, données fictives) :
`/tmp/claude-0/s/035559896740/scratchpad/design-t4/` (étude vide, mi-parcours
2 niveaux et 1 niveau, scénario retenu, bloqué, en sombre 1 440 px, avec
« Détail » ouvert et après clic sur « Étape suivante » ; mi-parcours en clair ;
scénario retenu en 390 px). Graines du banc ajoutées dans `audit-plan/etats/`
(t4-*.json, données fictives) ; fichiers de la branche recopiés dans le banc.

### Tâche 5 — Niveaux en cartes (demande de fusion #787)

Ce qui change à l'écran (Profero Plan, onglet Niveaux d'une étude) :
- le tableau des niveaux est remplacé par une carte par niveau, rangée sous
  son bâtiment : nom, altitude, épaisseur de plancher, hauteur sous plafond
  (« inconnue » quand la valeur n'est pas saisie), état du plan (« Aucun plan »
  ou « Plan version N » + pastille de géométrie), date du dernier import ou de
  la dernière modification du plan ;
- un seul gros bouton plein (44 px) : « Importer le relevé » (aucun plan) ou
  « Ouvrir le plan » ; « Modifier » en secondaire ; « Ajouter un bâtiment » /
  « Ajouter un niveau » pleins seulement quand c'est l'action attendue ;
- grille sur ordinateur (3 cartes par ligne à 1 440 px), une colonne sur
  téléphone ; la visite terrain reste en tête de l'onglet.

Mesures au banc local (exemple issu des tests, données fictives, étude démo à
2 niveaux, RDC avec plan, R+1 sans plan) : 390 px sombre et clair — largeur de
page 390 px, aucun élément de l'onglet hors écran, boutons d'action 272 × 44 px
(bord droit à 331 px) ; 1 440 px — aucun débordement ; 3 hauteurs « inconnue »
sur R+1 ; « Étape suivante : Importer le relevé (R+1) » et le bouton de la
carte R+1 mènent tous deux à l'onglet Plan du R+1.

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié : contenu rangé par le module pur `etude/carteNiveau.mjs` à partir des
versions et statuts déjà lus. Vérification `scripts/verif-plan-design-niveaux.mjs`
(lot rapides-2) ; verif-plan-design-onglets, -couleurs et verif-division-niveaux
mises à jour (elles lisaient le tableau). Entrée au journal des mises à jour.
Captures (exemple issu des tests, données fictives) :
`/tmp/claude-0/s/035559896740/scratchpad/design-t5/` (onglet Niveaux en 1 440 et
390 px, sombre et clair ; formulaire « Modifier » ouvert en 390 px).

### Tâche 6 — Vocabulaire métier (demande de fusion #788)

Ce qui change à l'écran (Profero Plan) — liste avant / après :

| Où | Avant | Après |
|----|-------|-------|
| Onglets de l'étude | Découpes · Exports | Découpe · Export |
| Bilan, à compléter | Renseigner : chute EU/EV confirmée — débloque USAGES | Renseigner : chute EU/EV confirmée — débloque : les usages des pièces |
| Bilan, à compléter | Compléter : usages LIVING / BEDROOM — débloque PRO-003 | Compléter : usages Séjour / Chambre — débloque : la règle « Lumière naturelle » |
| Bilan, à compléter | Confirmer 1 élément(s) … : SOIL_STACK | Confirmer 1 élément(s) … : Colonne d'évacuation EU/EV |
| Bilan, à compléter | « Renseigner : chute EU/EV confirmée » et « Renseigner : Chute EU/EV confirmée » | une seule ligne (ce qu'elles débloquent est réuni) |
| Bilan, indispensable | ☐ Type de bâtiment (A · 3A) ; Référentiel altimétrique (A · 3D) | ☐ Type de bâtiment (rubrique A · utile pour : la découpe (regroupement des pièces)) ; … (utile pour : la préparation 3D) |
| Bilan, aptitude | … PRO-002 non évaluable ; … inconnu (PRO-003) | … règle « Proximité des évacuations EU/EV » non évaluable ; … (règle « Lumière naturelle ») |
| Bilan, aptitude redécoupage | Aucune variante de redécoupage (mode B) … onglet « Découpes (modes A et B) » | Aucun redécoupage pour ce niveau … onglet « Découpe » |
| Bilan, règles | Règles Profero non évaluables : PRO-003 Lumière naturelle | Règles d'aménagement Profero non évaluables : Lumière naturelle (codes dans « Détails techniques ») |
| Fiches A–F | liste « — choisir — » + liste d'état Connu / À confirmer / Inconnu | une liste (vide = « Inconnu », en gris) + case « à confirmer » |
| Relevé, rattachement | PRO-008 reste non évaluable | la règle « Mutualisation verticale » … reste non évaluable |
| Relevé, en-tête | Fiche du niveau v0 · fiche du bâtiment v0 | Fiche du niveau : version 0 · fiche du bâtiment : version 0 |
| Contraintes | Règles Profero PRO-001 à 010 (colonne des codes) | Règles d'aménagement Profero (10), titres seuls (codes dans « Détails techniques ») |
| Découpe, paramètres | Mode de génération : A — Regroupement / B — Redécoupage | Type de découpe : Regrouper les pièces / Redécouper avec de nouvelles cloisons |
| Découpe, paramètres avancés | Graine du générateur | Numéro de tirage |
| Découpe, résultats | 1 scénario(s) · générateur v3a.1.0 · plan v2 · 127 ms | 1 scénario(s) · plan version 2 (+ « Détails techniques » : version du générateur, durée) |
| Redécoupage | Redécoupage (mode B) · générateur v… ; bandeau « base : scénario 3A », « plan v2 » | Redécoupage (version dans « Détails techniques ») ; « base : scénario de regroupement », « plan version 2 » |
| Redécoupage, règles | pastille PRO-003 ; statut technique conditionnel/prefaisable_a_confirmer | pastille « satisfaite / non satisfaite… » + titre ; statut en clair |
| Usages | Redécoupage 5 · redécoupage · plan v2 ; « calcul 42 ms » | … · plan version 2 ; durée dans « Détails techniques » |
| Plan, rapport d'import | (classifieur v0.2.0) ; calques « ROOM:PROPOSED × 1 » | version dans « Détails techniques » ; « Pièce (proposé) × 1 » |
| Plan, modèle paramétrique | Préparation 3D (schéma 0.1.0) | Préparation 3D (version du format dans « Détails techniques ») |
| Plan, fiche d'un mur | Nature du mur : BEARING | Nature du mur : Porteur |
| Assistant | pastille « Claude · claude-… » ; appels · jetons · coût ; ligne de jetons sous chaque réponse | « Utilisation du jour : 3 / 300 appels » ; modèle, jetons et coût dans « Détails techniques » |
| Assistant | raccourci « Étude T2 » ; « résultats dans l'onglet « Découpes (mode A) » » | « Découpe en T2 ? » ; « … dans l'onglet « Découpe » » |

Une seule table de libellés d'affichage (`src/Division/ecrans/vocabulaire.mjs`,
module pur + façade), reprise par l'écran du relevé (options et états partagés
avec la visite terrain Invest : mêmes objets) et l'écran de redécoupage (usages).
Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
modifié : aucun module de calcul n'utilise la table, sorties identiques aux
références. Vérification `scripts/verif-plan-design-vocabulaire.mjs` (lot
rapides-2) ; vérifications mises à jour pour les nouveaux libellés
(verif-plan-design-correctifs, -onglets, verif-division-ecran-decoupes,
-ecran-mode-b, -exports). Entrée au journal des mises à jour. Captures (exemple
issu des tests, données fictives), sombre 1 440 px :
`/tmp/claude-0/s/035559896740/scratchpad/design-t6/` (bilan du relevé, fiche A,
découpe paramètres et résultats, usages ; texte affiché avant / après).

### Tâche 7 — Découpe plus simple à lancer (demande de fusion #789)

Ce qui change à l'écran (Profero Plan, onglet « Découpe ») :
- première recherche sur un niveau : « Exploration » proposée (le générateur
  propose les meilleures découpes pour chaque nombre de logements possible) au
  lieu de « 3 logements exacts » ; si le niveau a déjà une recherche
  enregistrée, ses réglages sont repris tels quels ;
- paramètres visibles : type de découpe, nombre de logements (Exploration /
  Nombre exact), gamme de travaux ; typologies, surfaces de confort,
  circulations et numéro de tirage rangés dans « Réglages avancés », replié ;
- recherche sans découpe : « Aucune découpe ne respecte les paramètres et les
  données » (ou « Recherche arrêtée par sa limite de temps (10 s) avant d'avoir
  trouvé une découpe (d'autres découpes peuvent exister) »), raisons du
  générateur, puis « Relancer en exploration » quand la recherche visait un
  nombre exact ;
- carte de scénario : un seul bouton plein « Retenir ce scénario » ; une fois
  retenu, pastille « ✓ Retenu » en tête de carte ; « Afficher sur le plan /
  Masquer du plan » en secondaire ; « Comparer » et « Modifier la
  distribution » dans le menu « Plus… » ; pastille « à comparer » sur une
  carte cochée.

Exemple issu des tests, données fictives (plan de test plateau_m.dxf, vrai
générateur) : ancien défaut (3 logements exacts) → aucune découpe ; réglages
proposés (exploration) → 1 scénario (2 lots) ; pour les paramètres des 9
réponses de référence (plateau_m, enfilade_m), scénarios identiques.

Aucune migration, aucun droit d'accès, aucun chiffre financier, générateur non
modifié. Vérification `scripts/verif-plan-design-decoupe.mjs` (lot rapides-2) ;
`verif-plan-design-couleurs` mise à jour (« Afficher sur le plan » devenu
secondaire). Entrée au journal des mises à jour. Captures (exemple issu des
tests, données fictives), sombre :
`/tmp/claude-0/s/035559896740/scratchpad/design-t7/` (paramètres avancés
repliés et ouverts, aucun scénario, résultats, menu « Plus… », carte retenue en
1 440 px ; paramètres en 390 px).

### Tâche 8 — Plan allégé (demande de fusion #790)

Ce qui change à l'écran (Profero Plan, onglets Plan, Contraintes, Découpe) :
- les 10 cases de calques sous chaque plan sont rangées derrière un bouton
  « Calques (5/10) » ; par défaut, seuls enveloppe, pièces, murs, ouvertures et
  contours non reconnus sont dessinés ; « Calques utiles seulement » y ramène ;
- sous le plan, une ligne : Identifié / Proposé, à confirmer / Inconnu, et
  « Masqués : Textes et cotes (n), … » dès qu'un calque masqué contient quelque chose ;
- sous le plan des contraintes : « Sur le plan : EU Colonne d'évacuation EU/EV ·
  ENT Entrée · PI Porte intérieure / passage · COUL Couloir · ? non confirmée » ;
- thème sombre : plan, plan des contraintes, plan du redécoupage et miniatures
  des scénarios sur fond gris très foncé ; un mur reste gris, une fenêtre bleue,
  une porte orange, chaque logement sa couleur ; thème clair inchangé ;
- onglet Contraintes : ligne « Que voulez-vous placer ? » (Chute EU/EV, Arrivée
  d'eau, Compteur d'eau, Entrée, Porte intérieure, Mur porteur, Fenêtre, Couloir,
  Zone interdite, « Autre… » avec les 35 types qui se dessinent) ; l'outil point /
  ligne / zone est choisi tout seul ; restent les boutons Sélection et Mesure ;
- plus de zone qui défile dans la page (panneau de droite des contraintes) ; plan
  à hauteur fixe adaptée à l'écran (558 px pour un écran de 900 px) ; ouvrir ou
  fermer l'assistant recadre le plan.

Mesures au banc (exemple issu des tests, données fictives, plan de test
plateau_m.dxf) : chute EU/EV posée en 2 clics (« Chute EU/EV », puis le plan ;
contraintes dessinées 4 → 5, opération identique à la réponse de référence) ;
fond du plan affiché #191919 en sombre ; contraste en sombre : textes ≥ 6,7:1,
traits ≥ 4,2:1 ; largeur du plan 615 → 444 px à l'ouverture de l'assistant,
plan recadré ; aucune zone à défilement interne dans l'onglet Contraintes.

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul ni
donnée enregistrée modifiés. Vérification `scripts/verif-plan-design-plan.mjs`
(lot rapides-2). Entrée au journal des mises à jour. Captures (exemple issu des
tests, données fictives) : `/tmp/claude-0/s/035559896740/scratchpad/design-t8/`
(plan sombre et clair 1 440 px, calques ouverts, assistant ouvert, contraintes
avec « Que voulez-vous placer ? », plan 390 px ; LISEZMOI.txt).

### Tâche 9 — Lisibilité alignée sur Rénovation (demande de fusion #791)

Ce qui change à l'écran (Profero Plan, tous les onglets d'une étude) :
- plus aucun texte de 11 px : texte courant à 13 px et plus (boutons, onglets,
  messages, tableaux, champs), textes secondaires (aides, dates, sous-titres,
  étiquettes en capitales) à 12 px ; mêmes tailles et graisses que Rénovation ;
- les gris pâles (aides, versions, compteurs, « Toutes les études », « Masquer »)
  passent au gris secondaire lisible ; seuls les boutons indisponibles restent pâles ;
- le contenu des onglets Plan, Relevé technique, Découpe, Usages et Export n'est plus
  enfermé dans un grand cadre ; dans Niveaux, chaque bâtiment est un titre séparé
  par un trait, suivi des cartes de ses niveaux ; une étude archivée de la liste a un
  contour en tirets au lieu d'être toute pâlie ;
- espacements alignés sur la grille de 4 px.

Mesures au banc (exemple issu des tests, données fictives, étude démo, 8 écrans :
Niveaux, Plan, Contraintes, bilan et fiche A du relevé, Découpe, Usages, Export) :

| Mesure | Avant | Après |
|--------|-------|-------|
| Plus petite taille de texte rendue | 11 px (11,5 px sur Niveaux) | 12 px |
| Part du texte affiché sous 13 px (sombre 1 440) | 83 % | 38 % (tout à 12 px, textes secondaires) |
| Contraste minimal mesuré, sombre | 2,11:1 (« Masquer ») | 5,22:1 |
| Contraste minimal mesuré, clair | 2,51:1 | 5,85:1 |
| Profondeur maximale d'encadrés | 3 (Niveaux ; Découpe) | 2 (aussi avec tous les blocs repliables ouverts) |

En 390 px : mêmes mesures (12 px, 5,22:1, profondeur 2), aucune page plus large que
l'écran. Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul
ni libellé modifié. Vérification `scripts/verif-plan-design-lisibilite.mjs` (lot
rapides-2). Entrée au journal des mises à jour. Captures avant / après (exemple issu
des tests, données fictives) : `/tmp/claude-0/s/035559896740/scratchpad/design-t9/`
(sombre 1 440 : 8 écrans ; clair 1 440 et sombre 390 : Niveaux, bilan du relevé,
Découpe ; LISEZMOI.txt).

### Tâche 10a — Téléphone : consultation et relevé (demande de fusion #792)

Ce qui change à l'écran (Profero Plan, sur un écran de 600 px de large ou moins ;
rien ne change sur ordinateur) :
- tous les boutons, listes, champs, cases (et leur libellé) et blocs repliables
  font au moins 44 px de haut ;
- les 6 onglets de l'étude et « Assistant » tiennent sur deux lignes en haut de
  l'écran, toujours visibles ; les 6 étapes de l'avancement en grille 3 × 2 ;
- plan : aide « Pincer : zoom · glisser un doigt : déplacer · toucher : détail » ;
- fiches A–F : une question par ligne en pleine largeur, dessous la case « à
  confirmer » et « État : Connu / À confirmer / Inconnu » ; « Enregistrer la
  rubrique » collé en bas de l'écran tant que la rubrique est ouverte ;
- onglet Contraintes : à la place de « Que voulez-vous placer ? », l'indication
  « Le tracé des zones et des lignes se fait sur ordinateur. » (le plan se
  consulte, Sélection et Mesure restent) ; Équipements sur le plan : linéaires et
  surfaces remplacés par la même indication ; redécoupage, « Tous les outils » :
  cloison, porte et circulation retirées, même indication.

Mesures au banc (exemple issu des tests, données fictives ; émulation 390 × 844
tactile, thème sombre, 12 écrans du parcours : liste des études, étude, Niveaux,
Plan, Contraintes, bilan et fiche A du relevé, Équipements, Découpe, Usages,
Export) :

| Mesure | Avant | Après |
|--------|-------|-------|
| Largeur de page / bord droit le plus loin | 390 / 390 px | 390 / 390 px |
| Éléments hors écran | 0 | 0 |
| Cibles sous 44 px (7 onglets mesurés) | 21 à 56 par onglet (onglets 34 px, étapes 30 px, cases 19 px, en-têtes de rubrique 22 px…) | 0 (cible la plus basse : 44 px) |
| Onglets visibles en entier sans défiler | 3 sur 6 | 6 sur 6 |
| Pincement sur le plan | — | plan zoomé (échelle 5 m → 2 m), défilement de la page inchangé (663 → 663 px), zoom de la page 1 |
| Fiche A, bouton d'enregistrement | sous la dernière question | collé en bas de l'écran (783 → 844 px) |
| Ordinateur 1 440 px (liste, étude, fiche A) | — | captures identiques au pixel près |

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul ni
libellé de données modifié. Vérification `scripts/verif-plan-design-telephone.mjs`
(lot rapides-2) ; `verif-plan-design-onglets` et `-couleurs` mises à jour (barre
d'onglets et bouton « Enregistrer la rubrique » sur téléphone). Entrée au journal
des mises à jour. Captures (exemple issu des tests, données fictives) :
`/tmp/claude-0/s/035559896740/scratchpad/design-t10a/` (12 écrans en 390 px dont
le plan zoomé au pincement et la fiche A remplie ; 1 440 px avant / après ;
LISEZMOI.txt). Point en suspens : essai réel au doigt par un conseiller (la
simulation ne remplace pas un vrai téléphone, notamment iPhone / Safari).

### Tâche 10b — Téléphone : pose des éléments ponctuels au viseur (demande de fusion #794)

Ce qui change à l'écran (Profero Plan, onglet Plan › Contraintes, sur un écran de
600 px de large ou moins ; rien ne change sur ordinateur) :
- « Que voulez-vous placer ? » revient sur téléphone, limité aux éléments posés en
  un point : Chute EU/EV, Arrivée d'eau, Compteur d'eau, Entrée, Mur porteur, et dans
  « Autre… » les 14 types ponctuels (poteau, disconnecteur, vanne, chute EP, conduit,
  gaine technique, ventilation, électricité, accès à préserver, hauteur ponctuelle…) ;
  au-dessus, « Le tracé des zones et des lignes se fait sur ordinateur. » ;
- élément ponctuel choisi : viseur fixe au centre du plan, on fait glisser (ou pince)
  le plan dessous, gros bouton « Placer ici : Chute EU/EV » collé en bas du plan,
  « Annuler » pour sortir ; un toucher sur le plan ne pose rien ;
- après la pose : « ✓ Contrainte ajoutée : Colonne d'évacuation EU/EV. Version n. »
  dans la barre, avec « Annuler la pose » (même annulation que Ctrl+Z ou le bouton
  « Annuler » des versions) ; « Terminer » sort du mode ;
- « Mur porteur » : toucher le mur, comme à l'ordinateur.

Mesures au banc (exemple issu des tests, données fictives ; émulation 390 × 844
tactile, thème sombre, plan de test plateau_m.dxf ; un mur extérieur fictif ajouté
à la base simulée pour essayer « Mur porteur », le plan de test n'en ayant aucun) :

| Mesure | Résultat |
|--------|----------|
| Chute EU/EV posée | 3 gestes : toucher « Chute EU/EV », glisser le plan, « Placer ici » (une fois la ligne des choix à l'écran : un défilement depuis le haut de l'onglet) ; la barre « Placer ici » apparaît sans défiler |
| Toucher simple en mode viseur | rien de posé (4 → 4 contraintes dessinées, version 2 → 2) |
| Bon endroit | centre du viseur = centre du dessin (195 ; 583 px) ; hors du mode, toucher ce centre ouvre la fiche de la chute posée |
| Opération enregistrée | `add_constraint`, type SOIL_STACK, géométrie Point : la forme de la pose à l'ordinateur ; contraintes 4 → 5, version 2 → 3 |
| Glisser de 80 px puis poser | point décalé de 80 px / échelle, même ordonnée |
| « Annuler la pose » | nouvelle version d'origine « annulation » (UNDO), contraintes 6 → 5 |
| Mur porteur | toucher le mur → `set_wall_structure` BEARING sur ce mur, sans viseur ; 2 gestes quand le mur est à l'écran (ici + défiler et glisser jusqu'au mur) |
| Largeur de page | 390 px |
| Ordinateur 1 440 px (Contraintes ; Chute EU/EV choisie) | captures identiques octet pour octet |

Aucune migration, aucun droit d'accès, aucun chiffre financier, aucun calcul ni
écriture nouvelle : la pose au viseur passe par le même chemin que le clic
d'ordinateur (module pur `contraintes/viseur.mjs`, composant `ViseurPlan.jsx`).
Vérification `scripts/verif-plan-design-viseur.mjs` (lot rapides-2) : types proposés
dérivés du référentiel, viseur → plan juste sur 60 cas (zooms, déplacements,
pincement), « Placer ici » = clic d'ordinateur = réponses de référence, toucher sans
effet ; `verif-plan-design-telephone` et `-plan` mises à jour. Entrée au journal des
mises à jour. Captures (exemple issu des tests, données fictives) :
`/tmp/claude-0/s/035559896740/scratchpad/design-t10b/` (7 écrans en 390 px ; 1 440 px
avant / après ; LISEZMOI.txt). Points en suspens : essai réel au doigt par un
conseiller ; « Équipements sur le plan » garde sa pose « choisir puis toucher » (avec
aperçu à valider), non passée au viseur.

## Synthèse finale (16/12/2026)

Projet terminé : les 11 tâches sont en ligne (#781, #784, #785, #786, #787,
#788, #789, #790, #791, #792, #794). Aucun calcul, aucune donnée, aucune
migration, aucun droit d'accès modifié ; les scénarios de découpe restent
identiques aux réponses de référence de Profero Plan.

Ce qui a changé pour les conseillers Invest et les conducteurs Réno :
- une étude se lit en onglets (Niveaux, Plan, Relevé technique, Découpe,
  Usages, Export), page environ 3 fois moins haute ; l'assistant s'ouvre
  dans un panneau latéral ;
- une barre d'avancement en 6 étapes dit où en est l'étude et propose
  « Étape suivante » ; une étape bloquée ou non lue est dite comme telle ;
  au mieux « préfaisable à confirmer », jamais « terminé » ;
- niveaux en cartes avec un gros bouton « Importer le relevé » / « Ouvrir
  le plan » ;
- langage métier : plus de codes (PRO-003, 3A, BEDROOM, jetons, versions)
  à l'écran, rangés dans « Détails techniques » ; fiches A–F avec une
  seule liste par question ;
- découpe : « Exploration » par défaut (sur le plan de test, 0 → 1
  scénario à la première recherche), « Relancer en exploration », un seul
  bouton par scénario, réglages avancés repliés ;
- plan allégé : « Calques » repliés, abréviations expliquées, fond sombre en
  thème sombre, « Que voulez-vous placer ? » qui choisit l'outil ;
- boutons pleins bien visibles, couleurs d'état lisibles en clair comme en
  sombre, textes ≥ 12 px (contraste minimal 2,1 → 5,2 en sombre) ;
- téléphone : consultation de l'étude, fiches A–F une question par ligne,
  pose des éléments ponctuels au viseur (« Placer ici ») et mur porteur au
  toucher ; zones et lignes réservées à l'ordinateur, et le téléphone le
  dit.
- Correctifs : barres du bilan pleines à 0 %, « Renseigner :e », bouton
  « Confirmer les 0 usage(s) », variantes au même nom.

Chiffres financiers : aucun concerné.

Points en suspens :
- tout a été vérifié sur des données fictives (aucune vraie étude n'existe
  encore, seulement « TEST ») : le premier essai réel d'un conseiller ou
  d'un conducteur reste à faire, en particulier au doigt sur iPhone ;
- « Équipements sur le plan » (relevé technique) n'utilise pas le viseur ;
- les cartes de niveau n'affichent ni nombre de pièces ni surface (donnée
  non enregistrée, il faudrait un calcul) ;
- les étiquettes dessinées sur le plan restent petites (échelle du dessin) ;
- les intitulés partagés avec la visite terrain Invest (« Affectations
  d'usages »…) n'ont pas changé (hors périmètre).

Entrées du Journal des MAJ (16/12/2026) :
- « Profero Plan : cinq défauts d'affichage corrigés (barres de complétude,
  textes, boutons) »
- « Profero Plan : boutons et couleurs plus lisibles, en clair comme en
  sombre »
- « Profero Plan : une étude se lit en onglets, un sujet à la fois »
- « Profero Plan : chaque étude montre où elle en est et l'étape suivante »
- « Profero Plan : les niveaux d'une étude en cartes, utilisables sur
  téléphone »
- « Profero Plan parle le langage des conseillers et des conducteurs : plus
  de codes techniques à l'écran »
- « Profero Plan : la découpe se lance plus simplement, un seul bouton par
  scénario »
- « Profero Plan : un plan plus léger à lire, sur fond sombre en thème
  sombre, et des éléments posés en deux clics »
- « Profero Plan : des écrans plus lisibles, textes plus grands et moins de
  cadres dans les cadres »
- « Profero Plan sur téléphone : consulter une étude et remplir les fiches A
  à F sur place, d'une main »
- « Profero Plan : poser une chute, une arrivée d'eau ou un compteur au
  viseur, depuis un téléphone »
