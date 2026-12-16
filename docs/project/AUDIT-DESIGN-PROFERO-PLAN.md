# Audit du design et de l'interface — Profero Plan

Audit réalisé le 16/12/2026 sur un banc local (exemple issu des tests, données fictives). Les captures citées ne sont pas conservées dans le dépôt.

Date : 16/12/2026. Rien n'a été modifié dans l'application ni dans la base.

> **Toutes les captures de ce document : exemple issu des tests, données fictives.**
> Elles viennent d'un banc d'aperçu monté hors de l'application. Il utilise une
> base simulée en mémoire, avec une opération, des biens et une étude inventés
> (« OPÉRATION DÉMO TILLEULS », « DEMO-BIEN-01 »…). Le plan est le fichier de test
> `plateau_m.dxf` (3 pièces), importé par le vrai moteur. Le calcul des découpes,
> du redécoupage, des usages et des exports a aussi tourné avec le vrai moteur.
> Deux raccourcis ont été pris sur le banc. Les 4 contraintes du parcours de test
> (entrée, couloir, 2 portes) ont été posées directement dans la base simulée,
> au lieu d'être dessinées à la souris. La réponse de l'assistant IA est un texte
> inventé, car aucun appel au vrai service IA n'a été fait.

Captures : `captures (non conservées) : `
(préfixe `L` = thème clair à 1440 px, `M` = téléphone 390 px, sans préfixe = sombre à 1440 px).

---

## 1. Ce qu'on voit en ouvrant Profero Plan

1. Accueil : un bandeau de présentation, puis une liste déroulante « Bien ou opération ».
   - `captures/01-accueil-dark.png`, `captures/01-accueil-light.png`
2. Liste des études du bien ou de l'opération choisi, avec le bouton « Nouvelle étude ».
   - `captures/02-liste-etudes-*.png`, `captures/03-nouvelle-etude-*.png`
3. Une étude ouverte, sur **une seule page qui défile**, de haut en bas :
   1. en-tête ;
   2. visite terrain ;
   3. tableau des bâtiments et niveaux ;
   4. « Plan du niveau », avec 5 onglets : Plan et import, Contraintes, Découpes (modes A et B), Usages, Exports ;
   5. « Relevé technique du niveau », avec 3 onglets ;
   6. Assistant IA.

   Une étude complète fait 3 000 à 4 400 px de haut sur ordinateur, et
   **près de 6 000 px sur téléphone** (`captures/M07-plan-tel-dark.png`).

---

## 2. Constats

Gravité : **bloquant** = empêche ou trompe l'utilisateur ; **gênant** = ralentit ou fait douter ;
**finition** = cosmétique.

### A. Parcours : par où commencer, et quelle est la suite ?

| # | Constat | Écran / capture | Gravité | Proposition |
|---|---|---|---|---|
| A1 | **Aucune indication d'étape.** Une étude est une suite logique : relevé, géométrie validée, contraintes, relevé technique, découpe, usages, export. Rien à l'écran ne dit où on en est, ni ce qu'il faut faire ensuite. Le bilan qui le sait (« À compléter en priorité ») est rangé tout en bas, dans le relevé technique. | `04-etude-sans-plan-light.png`, `07-plan-importe-dark.png` | bloquant | Ajouter une **barre d'avancement de l'étude** en haut, en 5 étapes : Plan → Vérification → Contraintes et relevé → Découpe → Export. Chaque étape a un état (fait / à faire / bloqué) et un bouton « Étape suivante ». Les états viennent des statuts déjà calculés (géométrie validée, bilan de préparation). |
| A2 | **La première action est cachée.** Sur une étude neuve, le geste utile est « Importer le relevé ». C'est un petit bouton gris, dans une cellule du tableau des niveaux. Sur téléphone, cette colonne sort de l'écran à droite : il faut faire défiler le tableau à l'horizontale pour la trouver. | `04-etude-sans-plan-light.png`, `M07-plan-tel-dark.png` (haut) | bloquant (téléphone), gênant (ordinateur) | Remplacer le tableau par une **carte par niveau** : nom, hauteur, état du plan, et un gros bouton principal « Importer le relevé » ou « Ouvrir le plan ». Afficher aussi un message d'accueil quand l'étude est vide : « Commencez par importer le relevé iMapper du premier niveau ». |
| A3 | **Une page trop longue, sans repères.** Plan, relevé technique et assistant s'empilent. Le relevé technique se répète sous chaque onglet du plan. On perd de vue l'onglet actif dès qu'on fait défiler la page. | toutes les captures 07 à 27 | gênant | Une étude = un écran à onglets **en haut de la page** : Niveaux, Plan, Relevé technique, Découpe, Usages, Exports. L'assistant devient un panneau latéral ou un bouton flottant. Ne montrer qu'un bloc à la fois. |
| A4 | **Paramètres par défaut qui mènent à un échec.** Le mode « Nombre exact : 3 logements » est choisi par défaut. Sur un plan de 2 grandes pièces, la recherche répond « Aucune découpe ne respecte les paramètres ». L'utilisateur doit deviner qu'il faut passer en « Exploration ». | `11-decoupes-avant-dark.png`, `11b-decoupes-parametres-exploration-dark.png` | gênant | Mettre **« Exploration » par défaut**. En cas d'échec, proposer un bouton « Relancer en exploration » plutôt qu'une liste de pistes. |
| A5 | **Empilement de petits boutons de même poids.** Après une découpe, on voit « Masquer », « Comparer », « Retenir pour édition » et « Modifier la distribution ». Le seul bouton coloré est « Masquer », le moins utile des quatre. | `12-decoupes-modeA-resultats-dark.png`, `L12-decoupes-light.png` | gênant | Un seul bouton principal par carte (« Retenir ce scénario »). Les autres actions passent en lien ou en menu « … ». |
| A6 | **Message vide présenté comme une action.** On voit un bouton « Confirmer les 0 usage(s) proposé(s) ». Le choix de la découpe propose deux fois « Variante de Scénario 1 · copie de travail », impossibles à distinguer. | `18-usages-dark.png` | gênant | Masquer le bouton quand il n'y a rien à confirmer. Numéroter ou dater les copies de travail (« Copie 2 — 16/12 10:42 »). |

### B. Vocabulaire

| # | Constat | Capture | Gravité | Proposition |
|---|---|---|---|---|
| B1 | **Jargon technique et codes partout.** On lit « débloque 3A / 3B / USAGES / PRO-002 », « usages BEDROOM, LIVING / BEDROOM », « générateur v3a.1.0 », « classifieur v0.2.0 », « schéma 0.1.0 », « Modèle paramétrique », « Graine du générateur », « Couverture 70 % », « Score 59,9/100 » (sans dire sur quoi), « Contours non reconnus », « Relevé brut — Faces de murs (traits source) ». | `07`, `10`, `12`, `14`, `22` | gênant | Une **passe de vocabulaire**. Remplacer « 3A » par « découpe par regroupement », « 3B » par « redécoupage » et « USAGES » par « usages des pièces ». Traduire BEDROOM par chambre et LIVING par séjour. Mettre les codes PRO-00x en infobulle, avec le texte de la règle. Ranger les numéros de version des moteurs dans un bloc « Détails techniques » replié. |
| B2 | **« Modes A et B » n'a pas de sens pour un conseiller.** Le choix est présenté comme « A — Regroupement » / « B — Redécoupage ». | `11-decoupes-avant-dark.png`, `16-modeB-parametres-dark.png` | gênant | Renommer l'onglet en « Découpe ». Proposer deux choix rédigés : « Garder les pièces existantes (regrouper) » / « Créer de nouvelles cloisons (redécouper) ». |
| B3 | **Faute de texte visible : « Renseigner :e chute EU/EV confirmée », « Renseigner :e fenêtre confirmée ».** Origine : dans `src/Division/releve/bilan.mjs` (ligne 161), le mot « Aucun » est remplacé à l'intérieur de « Aucune ». | `10-contraintes-dark.png`, `22-releve-comparaison-metres-dark.png` | gênant | Corriger le remplacement (« Aucune » d'abord, ou par mots entiers). Vérifier au passage qu'aucune réponse de référence ne dépend de ce texte. |
| B4 | **« inconnu » écrit deux fois par question.** Dans les fiches A–F, chaque question a une liste « valeur » (« inconnu ») et à côté une liste « état » (« Inconnu »). | `10-contraintes-dark.png` (bas), `M10-contraintes-tel-light.png` | gênant | Une seule commande par question. L'état « à confirmer » devient une case ou une pastille à côté de la valeur. Le visuel « inconnu » est gardé (gris italique). |
| B5 | **Abréviations sur le plan** : « PI », « COUL », « EN ». La liste des équipements les explique, mais pas l'onglet Contraintes. | `10-contraintes-dark.png`, `21-releve-equipements-dark.png` | finition | Ajouter une légende des symboles sous le plan des contraintes, ou des libellés complets au survol. |
| B6 | **Bloc « Assistant IA » technique** : pastille « Claude · claude-sonnet-5-5 », « 0 / 600 000 jetons ». Un bouton « Étude T2 » sans explication. | `04-etude-sans-plan-light.png`, `27-assistant-reponse-dark.png` | finition | Afficher seulement « Il vous reste X questions aujourd'hui ». Donner aux raccourcis des intitulés de question (« Que manque-t-il pour lancer une découpe ? »). |
| B7 | **Sélecteur de fichier brut du navigateur, en anglais** (« Choose Files / No file chosen »), dans l'onglet « Comparaison aux métrés ». | `22-releve-comparaison-metres-dark.png` | finition | Utiliser le même bouton « Importer… » que pour le relevé DXF. |

### C. Invariant « une impossibilité reste visible »

| # | Constat | Capture | Gravité | Proposition |
|---|---|---|---|---|
| C1 | **Les barres de complétude du bilan sont toujours pleines.** Une rubrique à « 0 % » s'affiche avec une barre bleue entière, comme une rubrique à 100 %. Cause : la largeur est écrite « 0 % » avec une espace, ce que le navigateur ignore (`src/Division/ecrans/releve/BilanReleve.jsx`, ligne 51). C'est le cas le plus net de « vide affiché comme plein ». | `07-plan-importe-dark.png` (bilan), `22-…`, `M12-decoupes-tel-dark.png` | **bloquant** | Écrire la largeur sans espace (`0%`). Ajouter une vérification qui contrôle la largeur affichée pour 0 % et 100 %. |
| C2 | Bon point : les valeurs inconnues sont bien marquées « inconnue » en italique gris (hauteurs, altitudes), et les statuts « inconnu » sont distincts de « ok ». | `04`, `10` | — | À conserver dans la refonte. |
| C3 | En revanche, la pastille « 0 » verte des « Informations indispensables à confirmer » ressemble au « 0 » vert des « Blocages ». Le chiffre « 0 » s'affiche de la même façon que l'information existe ou non. | `25-contraintes-validation-regles-dark.png` | finition | Écrire en toutes lettres « rien à confirmer » ou « non évalué ». |

### D. Hiérarchie visuelle, couleurs, cohérence

| # | Constat | Capture | Gravité | Proposition |
|---|---|---|---|---|
| D1 | **Le bouton principal ne se distingue pas.** Avec l'accent gris, le style « bouton actif » (fond gris très léger, texte gris) ressemble à un bouton désactivé. C'est vrai pour « Nouvelle étude », « Ajouter un bâtiment », « Lancer la recherche », « Enregistrer » et pour l'onglet sélectionné. | `02-liste-etudes-light.png`, `04-…-light.png`, `11-…` | gênant | Définir **un bouton principal plein** (fond gris foncé #4B5563 et texte blanc en clair, gris clair et texte foncé en sombre). Le style actuel est gardé pour les boutons secondaires. Un onglet actif est marqué par un soulignement. |
| D2 | **Bleu vif hors charte.** Le bouton « Masquer » des scénarios, les barres du bilan, les liens « Localiser » et les pastilles « info » utilisent un bleu vif codé en dur (#2563eb, 14 endroits). Ce bleu est la seule couleur forte de l'écran. | `12-…`, `L12-…`, `07-…` | gênant | Passer ces éléments à l'accent gris de Profero Plan. Garder les couleurs seulement pour les statuts (vert / ambre / rouge) et pour les lots sur le plan. |
| D3 | **Restes d'orange** : pas de reste de l'ancien orange de marque. L'orange-ambre qu'on voit (« Conditionnel », « possible avec réserves », « limitée », portes en orange sur le plan) est une couleur d'état « réserve », codée en dur (#b45309 / #d97706, ~15 endroits). En thème sombre, le texte brun #92400e des pastilles « Conditionnel » est peu lisible. | `12-…`, `17-modeB-resultats-dark.png`, `10-…` | finition | Centraliser les couleurs d'état dans un seul fichier, avec une variante pour chaque thème (ambre clair sur fond sombre). Les écrans ne codent plus de couleur en dur (~50 couleurs aujourd'hui dans `src/Division/ecrans`). |
| D4 | **Le plan reste blanc en thème sombre.** Le cadre du plan est blanc, ainsi que les vignettes des scénarios. Sur fond sombre, cela fait un gros aplat éblouissant. | `07-…-dark`, `12-…-dark`, `17-…-dark` | finition | Proposer un fond de plan gris très foncé en thème sombre. On peut aussi garder le blanc volontairement (« feuille de papier »), mais avec une bordure et une ombre. |
| D5 | **Typographie serrée et petite.** La police est la Barlow Condensed (étroite), comme Rénovation. Beaucoup de textes font 11 à 12,5 px, en gris clair sur gris (aides, sous-titres, versions). C'est difficile à lire sur le terrain. Le portail client utilise une police plus lisible (Manrope). | toutes | gênant | Taille minimale de 13 px pour le texte courant. Gris secondaire plus contrasté. Décider de la police (voir question 2). |
| D6 | **Cartes et encadrés imbriqués** (jusqu'à 4 niveaux : carte, carte, bloc, encadré) et nombreux « ▸ » repliables. La densité est celle d'un outil d'ingénieur. | `07-…`, `14-…` | gênant | Au plus 2 niveaux d'encadrement. Le détail technique est replié par défaut dans un seul « Détails ». |

### E. Le plan (canvas)

| # | Constat | Capture | Gravité | Proposition |
|---|---|---|---|---|
| E1 | Le plan lui-même est lisible : surfaces au centre des pièces, échelle graphique, lots colorés et nommés (« Lot A · T1 · 70,0 m² »). C'est le point fort de l'outil. | `12-…`, `13-…` | — | À garder. |
| E2 | **13 cases de calques** (Enveloppe, Pièces, Murs, Ouvertures, Contours non reconnus, Textes et cotes, Faces de murs, Autres traits, Points de relevé, Stations de scan…) sous chaque plan, y compris dans Découpes et Usages. Elles ne servent qu'à un expert. | `07-…`, `12-…`, `18-…` | gênant | Ranger ces cases dans un bouton « Calques ». Ne garder la légende visible qu'avec 3 lignes : Identifié / À confirmer / Inconnu. |
| E3 | Outils de saisie (Sélection, Point, Ligne, Zone, Mesure) : de simples mots, sans aide visible sur ce que chaque outil dessine. Le choix du type (gaine, chute, mur porteur…) n'apparaît qu'après avoir choisi l'outil. | `24-contraintes-outil-point-dark.png` | gênant | Inverser l'ordre : « Que voulez-vous placer ? » (liste illustrée : entrée, chute EU/EV, mur porteur, fenêtre…). L'outil (point, ligne, zone) en découle tout seul. |
| E4 | Dans l'onglet Contraintes, le panneau de droite (revue, validation, règles) est coupé en bas par une hauteur fixe qui fait défiler une zone dans la page. | `25-contraintes-validation-regles-dark.png` | finition | Supprimer le défilement imbriqué. |

### F. Téléphone (390 px)

| # | Constat | Capture | Gravité | Proposition |
|---|---|---|---|---|
| F1 | Accueil et liste des études : **utilisables**. | `M01-*`, `M02-*` | — | — |
| F2 | Étude : **tableau des niveaux coupé**, la colonne « Plan » et ses boutons sortent de l'écran (A2). | `M07-plan-tel-dark.png` | bloquant | Cartes par niveau (A2). |
| F3 | **Onglets du plan sur 3 lignes** (« Plan / et / import », « Découpes / (modes A / et B) »), « Exports » coupé à droite. | `M07-plan-tel-dark.png` | gênant | Onglets courts et défilants (« Plan », « Contraintes », « Découpe », « Usages », « Export »). |
| F4 | Plan, découpes et usages s'affichent, mais l'étude fait ~6 000 px de haut. Les outils de saisie de contraintes au doigt sont minuscules. Le formulaire du relevé technique (deux listes par question) est serré. | `M10-*`, `M12-*`, `M18-*` | gênant | Sur téléphone, viser la **consultation** (plan, scénario retenu, ce qui manque) et la saisie du relevé technique, une question par ligne. La saisie fine sur le plan est annoncée comme réservée à l'ordinateur. |
| F5 | En-tête : logo vertical et 3 icônes. Correct. | `M01-*` | — | — |

### G. Cohérence avec le reste de l'application

- Même coquille et même police que Rénovation. Le portail client « Clarté Profero » a une charte plus aérée : police Manrope, grandes cartes, un seul bouton principal par écran. Profero Plan est aujourd'hui l'espace le plus dense de l'application.
- L'accent gris (#5F6670) est bien appliqué au liseré d'en-tête et au logo. Dans les écrans, il ne sert qu'aux contours de boutons (D1).

---

## 3. Découpage proposé (une tâche = une demande de fusion autonome)

Classé par valeur pour les utilisateurs.

| N° | Tâche | Ce qui prouvera qu'elle est réussie |
|---|---|---|
| 1 | **Correctifs immédiats** : barres de complétude (C1), texte « Renseigner :e » (B3), bouton « Confirmer les 0 usage(s) » masqué (A6), copies de travail distinguées (A6), sélecteur de fichier en français (B7). | Captures avant / après. Une vérification : barre à 0 % = largeur nulle. Aucune réponse de référence modifiée. |
| 2 | **Bouton principal et couleurs** : un style « principal plein » et un style « secondaire », onglet actif souligné, bleu vif remplacé par l'accent gris, couleurs d'état centralisées et lisibles en sombre (D1–D3). | Une vérification interdit les couleurs codées en dur dans `src/Division/ecrans`. Captures clair / sombre de chaque écran. Contraste du texte ≥ 4,5:1 mesuré sur les pastilles d'état. |
| 3 | **Barre d'avancement de l'étude** (A1), branchée sur les statuts existants, avec bouton « Étape suivante ». Message d'accueil sur étude vide. | Sur les parcours de test : étude vide → « 1. Importer le plan » ; géométrie validée → étape 3 ; scénario retenu → étape 5. Une impossibilité s'affiche « bloqué : raison », jamais « fait ». |
| 4 | **Niveaux en cartes** à la place du tableau (A2, F2), avec un gros bouton « Importer le relevé / Ouvrir le plan ». | Capture 390 px : toutes les actions visibles sans défilement horizontal. |
| 5 | **Une étude = onglets en haut de page** (A3) : Niveaux, Plan, Relevé technique, Découpe, Usages, Export. Assistant en panneau latéral. Un seul bloc affiché à la fois. | Hauteur de page d'une étude ÷ 3 environ. Chaque onglet atteint en 1 geste sur téléphone. |
| 6 | **Passe de vocabulaire** (B1, B2, B4, B5, B6) : codes 3A/3B/PRO/BEDROOM remplacés, détails techniques repliés, choix « regrouper / redécouper » en clair, une seule commande par question dans les fiches A–F. | Une vérification interdit l'affichage des codes listés (UNKNOWN, PASS, BEDROOM, 3A…) en dehors d'un bloc « Détails techniques ». Relecture par François d'une liste avant / après. |
| 7 | **Découpe plus simple** : « Exploration » par défaut, « Relancer en exploration » en cas d'échec, un seul bouton principal par scénario (A4, A5). | Sur `plateau_m.dxf` (exemple issu des tests), la première recherche donne au moins un scénario. Scénarios identiques aux références. |
| 8 | **Plan allégé** : calques dans un bouton « Calques », légende courte, « Que voulez-vous placer ? » avant l'outil, fond sombre du plan, fin du défilement imbriqué (E2–E4, D4). | Captures. Saisie d'une chute EU/EV en 2 clics au lieu de 3. |
| 9 | **Lisibilité / police** (D5, D6), selon la réponse à la question 2. | Texte courant ≥ 13 px. Au plus 2 niveaux d'encadrés. |
| 10 | **Téléphone** : mode consultation (plan, scénario retenu, ce qui manque) et relevé technique une question par ligne (F3, F4). | Parcours complet d'un conseiller sur 390 px, rejoué au banc et capturé. |

Les tâches 1 et 2 sont petites et indépendantes. Les tâches 3 à 5 changent le parcours et
gagnent à être validées sur maquette par François avant le code.

---

## 4. Questions de direction pour François

1. **Style visé :** garder le style « outil de bureau » de Rénovation (dense, police étroite),
   ou aller vers le style aéré du portail client « Clarté Profero » ? (réponse : Rénovation / Portail)
2. **Téléphone :** sur téléphone, les conseillers doivent-ils seulement *consulter* et remplir
   le relevé technique, ou aussi *dessiner* les contraintes sur le plan ? (consulter / tout faire)
3. **Une page ou des onglets :** préférez-vous une étude en onglets (un sujet à la fois),
   ou une seule longue page comme aujourd'hui ? (onglets / page unique)

---

## 5. Limites de l'audit

- Toutes les captures : **exemple issu des tests, données fictives**. Rien n'a été vu sur les vraies données.
- **Non affichés pour de vrai :**
  - les états d'erreur de lecture de la base ;
  - un relevé à plusieurs plans (choix G1–G4) et la demande d'unité ;
  - la reprise réelle d'une visite terrain (le bien fictif n'avait ni relevé technique ni relevé laser) ;
  - une proposition d'action de l'assistant, avec confirmation (réponse simulée sans action) ;
  - les écrans de l'éditeur de variante après une transformation (diviser / fusionner une pièce).

  Ces écrans ont été jugés à la lecture du code seulement.
- Le placement des contraintes à la souris n'a pas été rejoué : elles ont été injectées
  depuis le parcours de test de référence.
- Banc d'aperçu (à jeter) : `/tmp/claude-0/s/035559896740/scratchpad/audit-plan/repo/banc/`.
  Scripts de capture : `/tmp/claude-0/s/035559896740/scratchpad/audit-plan/scripts/`.
