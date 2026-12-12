# Relevé de départ — l'application bureau sur smartphone (tâche 1)

Projet : `docs/projets/appli-mobile-bureau.md`. Relevé fait le 12/12/2026 sur
la branche à jour de `main` (après le Planning mobile, PR #624).

## En bref (pour François)

- **33 pages bureau** passées en revue (toute la liste de `src/access.js`, sans
  l'espace ouvrier, Invest, Plan ni le portail client).
- **Bonne nouvelle : 30 pages sur 32 mesurées défilent déjà jusqu'en bas** sur
  téléphone. Le défaut « on ne peut pas descendre » ne touche plus que
  **2 pages** : *Suggestions de matériaux* et *Guide ouvrages*.
- **3 défauts bloquants** en tout : ces 2 pages, plus **la fiche d'un compte
  rendu dans « Validation fin de journée »** (le texte du compte rendu est
  écrasé par une colonne fixe et devient illisible sur téléphone).
- Le reste est **gênant** et commun à presque toutes les pages : boutons un peu
  trop petits pour le doigt (35 px au lieu de 40), petits textes, la bulle
  « Mes tâches » qui cache le bas de la page, et surtout **les fenêtres**
  (environ 144 dans l'application, aucune n'est prévue pour le téléphone sauf
  celle du Planning).
- On peut désormais **voir l'application en format téléphone sans se
  connecter**, avec des données inventées (méthode décrite plus bas). Les
  captures de ce relevé sont toutes de ce type : **exemples sur données
  fictives**, aucun vrai chantier.

---

## 1. Méthode

### 1.1 Lecture du code (toutes les pages)

Pour chaque page : composant trouvé dans `src/App.jsx` (lignes
`p==="<id>"`, l. 1150-1190), lecture du conteneur racine (la page porte-t-elle
son propre défilement ?), des blocs `@media (max-width:767px)` propres à la
page, de l'usage de `useIsMobile`, puis recherche systématique (scripts jetables,
non versionnés) de :

- fenêtres (`position: fixed` + `inset: 0`) sans hauteur maximale ni défilement
  propre ;
- largeurs fixes ≥ 400 px, grilles à colonnes fixes, tableaux sans défilement
  horizontal ;
- textes en 8-10 px écrits en dur.

Ces recherches sont des heuristiques : un « sans hauteur max » peut être une
petite fenêtre de confirmation qui tient très bien dans l'écran. Elles sont
notées « à vérifier » quand le contenu n'a pas été lu en détail.

### 1.2 Rendu réel en 390 px avec données fictives (32 pages)

**Faisable et fait.** L'application complète tourne dans Chromium (Playwright,
déjà installé) en 390 × 844 px, avec un **Supabase simulé** : aucune connexion,
aucun identifiant, aucune vraie donnée. Le faux Supabase renvoie un utilisateur
fictif (rôle admin), 3 opérations et 6 chantiers inventés, nommés « FICTIF … »,
et des tables vides pour le reste.

Mesures automatiques par page (après ouverture via `/#<id-page>`) :

- **défile ?** — un conteneur de la page défile verticalement, et aucun élément
  ne finit sous l'écran sans ancêtre défilant ;
- **second passage en 390 × 420 px** (écran volontairement très court) pour
  forcer le contenu à dépasser même quand les tables sont vides : c'est ce
  passage qui prouve que la structure de défilement est bonne ;
- **glissement horizontal** de la page entière (contenu plus large que l'écran) ;
- **cibles tactiles < 40 px** (boutons, liens, cases) ;
- **textes < 12 px**.

Limite : avec des tables presque vides, un tableau large ou une longue liste
n'apparaît pas toujours. Les défauts de ce type viennent donc de la lecture du
code (1.1). Les fenêtres ne sont pas ouvertes par le rendu automatique.

Recette complète en **annexe A** (à recréer dans `scripts/` si on veut la
versionner — voir la recommandation en 1.4).

### 1.3 Captures (données fictives)

Dans `docs/projets/captures/appli-mobile/`, toutes **issues du rendu avec
données fictives** (aucun vrai chantier, aucun vrai chiffre) :

- `operations-390px-fictif.png` — exemple sur données fictives : le titre
  « Opérations » est coupé, le bandeau occupe tout le premier écran, la bulle
  « Mes tâches » cache la première opération ;
- `heures-salaries-390px-fictif.png` — exemple sur données fictives : la bulle
  « Mes tâches » cache le bouton « Exporter le mois » ;
- `planning-mensuel-390px-fictif.png` — exemple sur données fictives : le
  calendrier en 7 colonnes de ~50 px, les chips d'événements sans texte.

### 1.4 Méthode recommandée pour la suite du projet

1. **Pendant le travail (sessions Claude)** : le rendu 390 px avec Supabase
   simulé (annexe A), avant / après sur la page touchée, captures nommées
   `*-fictif.png`. C'est un outil de contrôle visuel, pas un script `verif-*` :
   il ne contredit pas la règle « pas de scripts verif-* en local ».
2. **Sur GitHub (ce qui fait foi)** : un script **statique**
   `scripts/verif-mobile-socle.mjs` (tâche 2), sans navigateur : pour chaque
   page de `PAGES_RENOVATION`, le composant racine porte son défilement
   (`flex:1` + `overflowY:auto` ou équivalent), pas de `height:100vh`, pas de
   grille à colonne fixe > 300 px hors `@media`, `MobileTabs` ≥ 40 px, etc.
   Chaque tâche suivante y ajoute les contrôles de sa page.
3. Brancher Playwright sur GitHub est possible (rendu ci-dessus en mode
   contrôle), mais demande l'installation de Chromium à chaque exécution :
   à décider plus tard, une fois le projet `regroupement-verifications`
   fusionné (voir le journal du fichier projet).

---

## 2. Ce qui existe déjà pour le mobile

| Mécanisme | Où | Ce qu'il fait |
|---|---|---|
| Seuil téléphone **767 px** | `src/hooks.js:36` `useIsMobile()` (matchMedia `(max-width: 767px)`) ; ré-exporté par `src/Renovation/Navigation.jsx:773` | Le JSX sait s'il est sur téléphone. Le commentaire impose le même seuil que le CSS. |
| Feuille CSS mobile globale | `src/App.jsx:969-1076` (`@media (max-width: 767px)`), plus `@media (max-width: 380px)` l. 1078 | Masque la barre latérale, affiche la barre du bas (`.bottom-nav-mobile`, fixe, ~70 px) ; `.page-content-area` reçoit 70 px de marge basse ; `.page-padding` → 14 px / 12 px ; barre du haut compactée (`.topbar-*`, PR #624) ; `.page-header`/`.planning-header` passent à la ligne ; champs à 16 px et 42 px de haut ; `.btn-p/.btn-g/.btn-d` ≥ 40 px ; `.tabs-scroll`, `.table-scroll`, `.responsive-grid*`, `.responsive-row`, `.hide-on-mobile`, `.desktop-only/.mobile-only` ; fenêtres `.modal-backdrop/.modal-box` en feuille du bas ; blocs dédiés Dashboard, États financiers, Phasage (navigation en un panneau), Commandes, Bilan. |
| Kit visuel mobile | `src/mobileUI.jsx` : `MobileHero`, `MobileTabs` (l. 272), `MobileSection`, `MobileCard`, `MobileListItem`, `HeroTuile`… | Utilisé par 22 fichiers de `src/Renovation`. `MobileTabs` défile horizontalement mais ses boutons font **~35 px** de haut (padding 9 px, l. 280). |
| Blocs `@media` propres aux pages | 15 pages (Dashboard, Planning mensuel, Notes & To-do, Commandes, Équipe, Plans, Bibliothèques, Chiffrage, Réglages, États financiers, Bilan, Phasage, Opérations, fiche chantier) | Ajustements locaux, sous la classe racine de la page (`.pm-page`, `.eq-page`, `.admin-page`…). |
| Structure de l'écran | `src/App.jsx:1144` et `1149` | `.page-content-area` et chaque onglet ont `overflow:hidden` : **chaque page doit porter son propre défilement** (`flex:1; minHeight:0; overflowY:auto`). |
| Références corrigées | `Planning.jsx:479-483` (PR #624) ; `PageNotesOuvriers.jsx:197` (PR #568) | Toute la page défile d'un bloc ; mode « intégré » sans défilement propre quand la page est affichée dans une autre. |

**Écarts de seuil** (à aligner sur 767 px, sinon le JSX et le CSS se
contredisent entre 768 et 860 px) :

- `PagePlanningCommandes.jsx:44` : sa propre copie de `useIsMobile`, seuil **860 px** ;
- `PageOperations.jsx:629, 1159, 1452` et `PageChantiers.jsx:3297, 3514` : `@media (max-width:768px)` ;
- `PhasageV2.jsx:474` : `window.innerWidth < 768`, lu une seule fois (ne suit pas la rotation) ;
- `CheminDeFer.jsx:58` : 640 px sur `resize`.

---

## 3. Défauts communs à toute l'application (pour la tâche 2)

| # | Défaut | Gravité | Où | Effet sur téléphone |
|---|---|---|---|---|
| C1 | **Fenêtres non prévues pour le téléphone** : ~144 fenêtres dans 68 fichiers, chacune écrite à la main ; la règle CSS mobile `.modal-backdrop/.modal-box` n'est utilisée que par `CellModal.jsx` (Planning). Environ 70 sont centrées sans hauteur maximale ni défilement propre (heuristique). | gênant, **bloquant si le contenu dépasse** (clavier ouvert : l'écran utile tombe à ~400 px, le bouton « Enregistrer » sort de l'écran) | Pires fichiers : `Admin.jsx` (19), `PageInfoClient.jsx` (14, dont 11 sans hauteur max), `PhasageV2.jsx` (12), `PageChantiers.jsx` (6), `Validation.jsx` (5), `Plans.jsx` (5, dont 3 plus larges que l'écran : 580/500/540 px l. 3028, 3111, 3156) | Fenêtre plus haute que l'écran, impossible d'atteindre le bas |
| C2 | **Onglets `MobileTabs` à ~35 px** | gênant | `src/mobileUI.jsx:280` | Cible tactile sous 40 px sur ~15 pages |
| C3 | **Bulle « Mes tâches »** flottante en bas à droite | gênant | `BulleTodo.jsx` (rendue par `App.jsx:1202`) | Cache le dernier bouton ou la dernière ligne quand la page n'a pas ~100 px de marge basse (vu sur Heures, Opérations, États financiers, Planning mensuel — données fictives) |
| C4 | **Petits textes** écrits en dur (9-11 px) | gênant | partout ; record `PhasageV2.jsx` (69 occurrences ≤ 10 px), `Plans.jsx` (15), `PagePlanningCommandes.jsx` (15), `Validation.jsx` (14) | Lisibilité au soleil, sur chantier |
| C5 | **Boutons de navigation de période** (« précédent / suivant », « Cette semaine ») à 28-34 px | gênant | Retours du terrain, Qualité des CR, Heures, Planning mensuel, Tableau de bord (agenda), Validation | Cible tactile < 40 px |
| C6 | **Boutons de la barre du haut** à 36 px | gênant (mineur) | `App.jsx:998` (`min-height:36px`) | Juste sous 40 px |
| C7 | **Seuils mobiles divergents** (voir § 2) | gênant | 5 fichiers | Entre 768 et 860 px, JSX et CSS en désaccord |
| C8 | **Onglets `.atab` à 27 px** | gênant | `App.jsx:1020` (Réglages) | Cible tactile trop petite |

---

## 4. Tableau récapitulatif

« Défile ? » : mesuré sur le rendu 390 × 420 px (données fictives), sauf
mention « lecture » (page non rendue). Cibles < 40 px : nombre mesuré en
390 × 844 px sur ce qui s'affiche avec des tables presque vides.

| Page (id) | Type (étape) | Défile ? | Bloquants | Gênants |
|---|---|---|---|---|
| Opérations (`operations`) | chantier (3) | oui | 0 | 4 |
| Fiche chantier (`chantiers`) | chantier (3) | oui | 0 | 4 |
| Planning semaine (`planning`) | chantier (référence) | oui | 0 | 1 |
| Alertes (`alertes`) | chantier (3) | oui | 0 | 0 |
| Retours du terrain (`retours-terrain`) | chantier (3) | oui | 0 | 1 |
| Notes des ouvriers (`notes-ouvriers`) | chantier (3) | oui | 0 | 1 |
| Validation fin de journée (`validation`) | chantier (3) | oui | **1** | 3 |
| Heures des salariés (`heures-salaries`) | chantier (3) | oui | 0 | 3 |
| Bilan de semaine (`bilan-semaine`) | chantier (3) | oui | 0 | 2 |
| Tableau de bord (`dashboard`) | chantier (3) | oui | 0 | 2 |
| Notes & To-do (`notes-todo`) | chantier (3) | oui | 0 | 2 |
| Scanner un document (`capture-cmd`) | chantier (3) | oui | 0 | 1 |
| Planning mensuel (`planning-mensuel`) | chantier (3) | oui | 0 | 4 |
| Commandes (`commandes`) | bureau (4) | lecture : oui | 0 | 2 |
| Rapprochement factures (`rapprochement`) | bureau (4) | oui | 0 | 1 |
| Encours fournisseurs (`encours-fournisseurs`) | bureau (4) | oui | 0 | 1 |
| BL en attente de facture (`bl-en-attente`) | bureau (4) | oui | 0 | 1 |
| Banque (`banque`) | bureau (4) | oui | 0 | 2 |
| Planning commandes (`planning-commandes`) | bureau (4) | oui | 0 | 4 |
| Équipe (`equipe`) | bureau (4) | oui | 0 | 4 |
| Qualité des comptes rendus (`qualite-cr`) | bureau (4) | oui | 0 | 1 |
| Inventaire des équipes (`inventaire-equipes`) | bureau (4) | oui | 0 | 0 |
| Plans (`plans`) | bureau (4) | oui | 0 | 3 |
| Phasage (`phasage-v2`) | bureau (4) | oui | 0 | 4 |
| Justificatifs entreprise (`justificatifs-entreprise`) | bureau (4) | oui | 0 | 0 |
| Biblio. ouvrages (`bibliotheque`) | bureau (4) | oui | 0 | 2 |
| Biblio. matériaux (`biblio-materiaux`) | bureau (4) | oui | 0 | 1 |
| Suggestions de matériaux (`suggestions-mat`) | bureau (4) | **non** | **1** | 2 |
| Chiffrage (`info-client`) | bureau (4) | oui | 0 | 1 |
| États financiers (`etats-financiers`) | bureau (4) | oui | 0 | 2 |
| Guide ouvrages (`guide-ouvrages`) | bureau (4) | **en partie** | **1** | 0 |
| Journal des MAJ (`journal-maj`) | bureau (4) | oui | 0 | 1 |
| Réglages (`admin`) | bureau (4) | oui | 0 | 3 |
| **Total (33 pages)** | 13 chantier, 20 bureau | 31 oui, 2 non ou en partie | **3** | **63** |

Les défauts communs C1-C8 ne sont comptés dans une page que s'ils y ont été
constatés (fenêtres listées, cibles mesurées).

---

## 5. Relevé page par page

Notation : **B** bloquant, **G** gênant. Lignes = fichier de la page sauf
mention contraire. Mesures = rendu 390 px, données fictives.

### Pages du chantier (étape 3)

**Opérations** — `src/Renovation/PageOperations.jsx` (liste l. 623, détail l. 1153). Défile.
- G — la page entière glisse de **10 px** à l'horizontale (mesuré sur `.pops-list`) : un bloc dépasse l'écran.
- G — titre « Opérations » coupé dans le bandeau, à côté des boutons (capture `operations-390px-fictif.png`, données fictives) ; le bandeau (compteurs + tuiles) occupe tout le premier écran avant la liste.
- G — 7 cibles sur 15 sous 40 px (« Nouvelle opération » 31 px, onglets de statut 37 px).
- G — seuil 768 px au lieu de 767 (l. 629, 1159, 1452). Tableau du détail `minWidth: 850` (l. 1798) : il défile bien à l'horizontale.

**Fiche chantier** — `src/Renovation/PageChantiers.jsx` (fiche l. 2866+, onglets `MenuOngletsHorizontal` l. 3892). Défile (mesuré en ouvrant `/?page=chantiers&chantier=<id fictif>`).
- G — fil d'Ariane (« Retour à l'opération », « Opérations », nom de l'opération) en liens de **14 px** de haut ; 30 cibles sur 50 sous 40 px.
- G — fenêtres sans hauteur max (l. 1954, 3670 ; à vérifier) et fenêtres 560 px (l. 3808, 4716 : `maxWidth:560`, `width:100%` → tiennent dans l'écran).
- G — schéma `minWidth: 560` (l. 963) : à vérifier sur téléphone (le diagramme est déjà marqué secondaire, l. 1185).
- G — seuil 768 px (l. 3297, 3514).
- Déjà adapté : bandeau en 2 colonnes, sections repliées par défaut sur téléphone (`isMobileFiche`, l. 3647-4854).

**Planning semaine** — `src/Renovation/Planning.jsx:479`. Référence (PR #624). Défile.
- G — fenêtre du menu « déplacer » (l. 518) sans hauteur max ; boutons « Semaine précédente / Cette semaine » à 38 px.

**Alertes** — `src/Renovation/PageAlertes.jsx:154`. Défile (`flex:1; overflowY:auto`), largeur max 860 px, pas de tableau ni de fenêtre. **OK**.

**Retours du terrain** — `src/Renovation/RetoursTerrain.jsx:118`. Défile. Même structure qu'Alertes.
- G — flèches de semaine 34 × 30 px, « Cette semaine » 28 px de haut.

**Notes des ouvriers** — `src/Renovation/PageNotesOuvriers.jsx:197`. Corrigée (PR #568). Défile.
- G — filtres « À traiter / Traitées / Toutes » et « Actualiser » à 28-30 px.

**Validation fin de journée** — `src/Renovation/Validation.jsx:1505` (liste du jour : `ValidationJournee.jsx`, déjà adaptée au téléphone). Défile.
- **B — fiche d'un compte rendu** (`ModaleRapport`, plein écran) : grille `minmax(0, 1fr) 340px` + marges 22 px + écart 18 px (l. 2126). Sur 390 px, il ne reste **aucune largeur** pour la colonne principale (tâches, heures, photos) : la fiche est illisible, alors que c'est l'action principale de la page. Aucun `useIsMobile` dans `Validation.jsx`.
- G — grilles fixes dans la fiche : `1fr 90px 32px` (l. 2220), `1fr 80px 110px 60px` (l. 2400).
- G — 4 fenêtres sans hauteur max (l. 1643, 2091, 2823, 2967 ; à vérifier) ; « Clôturer la journée » à 29 px (l. ~1564) ; 14 textes ≤ 10 px.

**Heures des salariés** — `src/Renovation/HeuresSalaries.jsx:375`. Défile ; le tableau défile à l'horizontale (l. 566-568).
- G — 10 cibles sur 11 sous 40 px (flèches 34 px, onglets 35 px).
- G — 54 textes sous 12 px (cellules du tableau).
- G — la bulle « Mes tâches » cache « Exporter le mois » (capture `heures-salaries-390px-fictif.png`, données fictives).

**Bilan de semaine** — `src/Renovation/BilanPeriode.jsx:556` (onglets) → `BilanSemaine.jsx` ; vue période l. 829 (`flex:1; overflowY:auto`, l. 545). Défile.
- G — 2 fenêtres sans hauteur max (`BilanSemaine.jsx:2152`, `2200`).
- G — onglets à 35 px (16 cibles sur 23 sous 40 px). Les tableaux à l'écran défilent (les tableaux sans défilement relevés sont ceux du PDF, sans effet sur l'écran).

**Tableau de bord** — `src/Renovation/Dashboard.jsx` : version téléphone dédiée (l. 237-357), version ordinateur l. 358. Défile.
- G — agenda (`AgendaWidget`, l. 706) : flèches et « Rafraîchir » à **28 × 28 px**.
- G — 29 textes sous 12 px.

**Notes & To-do** — `src/Renovation/NotesEtTodo.jsx:927` (bloc `@media` l. 929). Défile.
- G — boutons de priorité « Haute / Normale / Basse » à **22 px** de haut.
- G — 14 textes sous 12 px.

**Scanner un document** — `src/Renovation/CaptureCommandeMobile.jsx:1837` (accueil) et étapes l. 1897-2298 ; conçue pour le téléphone (`useIsMobile` utilisé 22 fois, marge basse 150 px). Défile.
- G — onglets à 35 px (C2). Tableau `minWidth: 820` (l. 1747) dans un conteneur qui défile. Fenêtres l. 377 et 622 : `maxWidth: 620`, à vérifier en hauteur.

**Planning mensuel** — `src/Renovation/PlanningMensuel.jsx:463` (bloc `@media` l. 465-481), dans le conteneur d'onglets « Semaine · Mois » (`App.jsx:1152`). Défile.
- G — calendrier 7 colonnes de ~50 px ; sur téléphone, le texte des événements est masqué et les chips passent à 9 px (l. 476-477) : on voit qu'il y a un événement, pas lequel (capture `planning-mensuel-390px-fictif.png`, données fictives).
- G — fenêtre d'ajout (l. 76) centrée sans hauteur max.
- G — flèches de mois 32 px ; 10 cibles sur 11 sous 40 px.
- G — aucune gestion du toucher (0 gestionnaire `onTouch`/`onPointer`) : à vérifier si un geste d'ordinateur (glisser sur plusieurs jours) n'a pas d'équivalent.

### Pages de bureau (étape 4)

**Commandes** — `src/Renovation/Commandes.jsx:1314` (bloc `@media` l. 1316, tableau `.cmd-table-wrapper` géré dans `App.jsx:1065`). Retirée du menu par défaut (admin compris : non rendue, lecture seule). Défile.
- G — 3 fenêtres sans hauteur max (l. 421, 425, 1352).
- G — grille `28px 1fr 100px 80px 90px` (l. 664).

**Rapprochement factures** — `src/Renovation/RapprochementFactures.jsx:1757`. Adaptée (`useIsMobile`, 18 usages). Défile.
- G — onglets 35 px ; tableau `minWidth: 980` (l. 1699) dans un conteneur qui défile.

**Encours fournisseurs** — `src/Renovation/PageEncoursFournisseurs.jsx:358 / 781`. Adaptée (`useIsMobile`). Défile.
- G — onglets 35 px ; tableau `minWidth: 640` (l. 609) qui défile.

**BL en attente de facture** — `src/Renovation/PageBlEnAttente.jsx:135`. Défile.
- G — cases à cocher de **13 px** ; marges `SPACING.lg` non réduites sur téléphone.

**Banque** — `src/Renovation/PageBanque.jsx:446 / 709`. Adaptée (mouvements en cartes sur téléphone, `useIsMobile` l. 124 ; filtres en 2 colonnes, l. 314). Défile.
- G — puces de filtre à **28 px** (« Mois en cours », « Toute la période »), « Synchroniser maintenant » 33 px : 13 cibles sur 18 sous 40 px.
- G — marges de page 28 × 32 px non réduites (l. 274-276).

**Planning commandes** — `src/Renovation/PagePlanningCommandes.jsx:384`. Défile.
- G — seuil téléphone **860 px** dans sa propre copie de `useIsMobile` (l. 44).
- G — grille `minmax(340px, 1fr)` (l. 1578) : avec les marges de 28 px, plus large que l'écran de 6 px.
- G — 2 fenêtres (l. 1003, 1297) avec hauteur max mais sans défilement propre visible (à vérifier).
- G — 15 textes ≤ 10 px.

**Équipe** — `src/Renovation/Equipe.jsx:512` (bloc `@media` l. 514). Défile.
- G — compteurs en **5 colonnes** (`repeat(5,1fr)`, l. 798, classe `.eq-stats-grid` non reprise dans le `@media`) : ~58 px par case.
- G — fenêtre « Compte rendu client » : grille `1.4fr 1fr 110px` (l. 244).
- G — fenêtre l. 190 sans hauteur max.
- G — « Copier » 26 px ; 9 cibles sur 12 sous 40 px.

**Qualité des comptes rendus** — `src/Renovation/PageQualiteComptesRendus.jsx:253`. Défile ; tableaux (l. 295, 404) qui défilent.
- G — 9 cibles sur 9 sous 40 px (flèches 34 × 30, choix de période 28 px).

**Inventaire des équipes** — `src/Renovation/PageInventaireEquipes.jsx:374` (`useIsMobile`). Défile ; 0 cible sous 40 px mesurée. **OK** (fenêtres l. 779, 1125 avec hauteur max).

**Plans** — `src/Renovation/Plans.jsx:3391` (liste, bloc `@media` l. 3393) ; éditeur `PlanEditor` l. 549 (dessin sur canevas, toucher branché l. 3261). Défile.
- G — 3 fenêtres **plus larges que l'écran** : 580 px (l. 3028), 500 px (l. 3111), 540 px (l. 3156) ; 2 autres sans hauteur max (l. 3490, 3541).
- G — 15 textes ≤ 10 px.
- G — éditeur pensé pour la souris (barre d'outils, molette l. 2116) : utilisable au doigt pour consulter, pas pour dessiner. Hors objectif « lisible ».

**Phasage** — `src/Renovation/PhasageV2.jsx` ; navigation un panneau à la fois sur téléphone (`App.jsx:1053-1060`, `.p2-cols`). Défile.
- G — 12 fenêtres, dont 3 sans hauteur max (l. 2754, 6406, 6462 ; à vérifier).
- G — lignes d'articles en grille `24px 1fr 70px 70px 80px 110px` (l. 7604) et `1.4fr 1fr 0.8fr auto` (l. 4970) : trop serrées sur 390 px.
- G — **69 textes ≤ 10 px**.
- G — `window.innerWidth < 768` lu une seule fois (l. 474).

**Justificatifs entreprise** — `src/Renovation/PageJustificatifsEntreprise.jsx:109` (style l. 99). Défile ; tableau `minWidth: 640` (l. 209) qui défile. **OK**.

**Biblio. ouvrages** — `src/Renovation/Bibliotheque.jsx:1906` (bloc `@media` l. 1908 : lignes et grilles de tâches repliées). Défile.
- G — en-tête de grille sans classe (l. 1000 : `20px minmax(220px,1.4fr) 150px 190px 72px 26px`, ≥ 680 px), non repris par le `@media`.
- G — 2 fenêtres sans hauteur max (l. 2279, 2390).

**Biblio. matériaux** — `src/Renovation/PageBibliothequeMateriaux.jsx:1028` (bloc `@media` l. 1030 : tableau qui défile). Défile.
- G — fenêtre de confirmation l. 1046 sans hauteur max ; fenêtres l. 235 et 688 à vérifier.

**Suggestions de matériaux** — `src/Renovation/PageSuggestionsMateriaux.jsx:614`.
- **B — la page ne porte pas son propre défilement** : racine `display:flex; flexDirection:column; gap:14` sans `flex:1` ni `overflowY` (mesuré : seule page dont le conteneur racine n'a ni l'un ni l'autre). Dès que la liste dépasse l'écran, le bas est coupé (même défaut que les Notes des ouvriers avant la PR #568). La page sert aussi dans la fiche chantier (`chantierId`) : appliquer la même solution « intégré / autonome » que `PageNotesOuvriers.jsx:197`.
- G — aucune marge autour du contenu.
- G — filtres à 28 px ; fenêtre l. 451 sans hauteur max.

**Chiffrage** — `src/Renovation/PageInfoClient.jsx:1810` : mise en page téléphone dédiée (liste des projets en tiroir, `@media` l. 1882+). Défile.
- G — **14 fenêtres, dont 11 sans hauteur max** (l. 3499, 3551, 3681, 3696, 3718, 3749, 3795, 3835, 3875, 3920, 3959).

**États financiers** — `src/Renovation/EtatsFinanciers.jsx:791` (classes `.ef-kpis/.ef-grid-4` dans `App.jsx:1051-1052`). Défile ; tableaux `minWidth` 480 / 560 / 1550 (l. 1051, 1263, 1702) qui défilent.
- G — 7 cibles sur 7 sous 40 px (onglets 35 px, « SAUVEGARDER » 33 px).
- G — grilles `repeat(3, 1fr)` (l. 1008) et `repeat(4, minmax(180px, 1fr))` (l. 1612) : la seconde fait ≥ 720 px.

**Guide ouvrages** — `src/Renovation/PageGuideOuvrages.jsx:10` (page HTML `public/referentiel-chantier-profero.html` dans un cadre, elle-même prévue pour le téléphone).
- **B — hauteur `calc(100vh - 0px)`** : le cadre fait toute la hauteur de l'écran alors que la barre du haut (~54 px) et la barre du bas (~70 px) en prennent une partie. Mesuré : contenu de 898 px pour un écran de 844 px. Le bas du guide (~120 px) reste caché sous la barre du bas, quelle que soit la position du défilement.

**Journal des MAJ** — `src/Renovation/PageJournalMaj.jsx:83`. Défile.
- G — liens « ouvrir la page » de chaque entrée en petit texte (1 214 cibles mesurées sous 40 px, 540 textes sous 12 px : la liste complète est rendue d'un coup).

**Réglages** — `src/Renovation/Admin.jsx:4038` (bloc `@media` l. 4040). Défile.
- G — **19 fenêtres, aucune avec hauteur max** (l. 683, 1036, 1093, 1607, 1911, 4233…6402).
- G — onglets `.atab` à **27 px** (C8).
- G — tableau `minWidth: 600` (l. 6259) qui défile.

---

## 6. Proposition d'ajustement du découpage (tâches 2 à 13)

Constat principal : **le défilement est déjà réglé presque partout** (31 pages
sur 33). Le vrai chantier commun, ce sont **les fenêtres** (~144) et **la
taille des cibles**. Les pages du chantier sont pour la plupart déjà adaptées ;
quelques-unes n'ont que des finitions.

Le journal du projet (12/12/2026) lance les tâches 2 à 12 **en parallèle**, la
tâche 2 étant la seule à toucher `src/App.jsx` et les composants partagés. Les
propositions ci-dessous respectent ce partage : elles ne regroupent pas des
tâches déjà lancées, elles précisent ce que chacune doit traiter.

| Tâche | Proposition | Raison |
|---|---|---|
| 2 Base commune | Contenu précisé : `MobileTabs` ≥ 40 px (`src/mobileUI.jsx:280`), `.atab` ≥ 40 px (`App.jsx:1020`), barre du haut 40 px (`App.jsx:998`), bulle « Mes tâches » qui ne cache plus le bas des pages (marge basse commune ou bulle repliée sur téléphone, `BulleTodo.jsx`), seuils ramenés à 767 px (C7, dont `PagePlanningCommandes.jsx:44`) ; **une règle commune pour les fenêtres** (classe ou composant à poser, plein écran sous 640 px) livrée avec quelques fenêtres converties en exemple ; script `verif-mobile-socle.mjs`. « Toutes les pages défilent » : déjà vrai sauf 2 pages de bureau (voir 13a). | C2, C3, C6, C7, C8 se règlent en un seul endroit ; les ~144 fenêtres ne peuvent pas être toutes converties en une PR. |
| 3-4 Opérations et fiche | Ajouter : glissement de 10 px, titre coupé, fil d'Ariane à 14 px, fenêtres de `PageChantiers.jsx`. | Relevé § 5. |
| 5 Alertes | **Presque rien à faire** (page OK) : soit fusion avec la 6 si elle n'est pas encore partie, soit simple contrôle sur le rendu fictif. | Aucun défaut relevé. |
| 7 Validation + Heures | **Priorité** : seul bloquant des pages du chantier (fiche d'un compte rendu, `Validation.jsx:2126`). | Action principale de la page impossible sur téléphone. |
| 9, 10, 11 | Finitions seulement (cibles 22-28 px, petits textes) : peuvent être courtes. | Versions téléphone déjà présentes. |
| 12 Planning mensuel | Inchangée ; prévoir une réflexion d'affichage (liste des événements du mois sous le calendrier, ou vue liste). | Le calendrier en 7 colonnes de 50 px masque le texte des événements. |
| 13 Pages de bureau | **Découpée en 4** : **13a** les 2 bloquants (Suggestions de matériaux, Guide ouvrages) + Journal des MAJ, Justificatifs, Inventaire (déjà OK, contrôle seul) ; **13b** Réglages (19 fenêtres, onglets) ; **13c** Chiffrage + Biblio. ouvrages + Biblio. matériaux (fenêtres, grilles) ; **13d** Achats et finance (Commandes, Rapprochement, Encours, BL, Banque, États financiers) ; **13e** Équipe, Qualité des CR, Planning commandes, Phasage, Plans. | 20 pages et une centaine de fenêtres : trop pour une session. 13a est petite et lève les 2 derniers bloquants ; elle peut partir tout de suite (fichiers propres, rien de partagé). |

Les tâches 13b-13e qui convertissent des fenêtres doivent attendre la règle
commune de la tâche 2 (sinon chaque page réinvente sa fenêtre mobile).
Décision au pilote (mise à jour du tableau et du journal du fichier projet).

## Annexe A — recette du rendu 390 px avec Supabase simulé (données fictives)

Prérequis : `npm ci` (dépendances du projet), Playwright global
(`/opt/node-tools/node_modules/playwright`, Chromium préinstallé). Rien n'est
modifié dans `src/`. Fichiers à créer dans un dossier de travail (hors dépôt),
avec un lien `node_modules` vers celui du dépôt.

**1. `supabase-fictif.js`** — remplace `src/supabase.js` (même exports).
Données fictives uniquement :

```js
// Supabase SIMULÉ : données fictives, aucun accès réseau.
const PROFIL = { id: "u-fictif", email: "demo@fictif.test", nom: "Utilisateur fictif",
  role: "admin", branches: ["renovation"], actif: true };
const SESSION = { access_token: "e30.e30.sig", user: { id: "u-fictif", email: PROFIL.email } };
const OPS = [1,2,3].map(i => ({ id: `op-fictif-${i}`, nom: `FICTIF Opération ${i}`, adresse: "", couleur: "#4db8ff", ordre: i, donnees: {} }));
const CHS = [1,2,3,4,5,6].map(i => ({ id: `ch-fictif-${i}`, nom: `FICTIF Chantier ${i}`, couleur: "#FFC200",
  statut: i < 5 ? "en_cours" : "planifie", ordre: i, operation_id: `op-fictif-${(i%3)+1}`, donnees: {} }));
const FIXTURES = { operations: OPS, chantiers: CHS };
function builder(table) {          // chaîne .select().eq()… ; await → { data, error }
  let single = false;
  const res = () => table === "utilisateurs" ? { data: single ? PROFIL : [PROFIL], error: null }
    : single ? { data: null, error: null } : { data: FIXTURES[table] || [], error: null, count: 0 };
  const p = new Proxy(function () {}, { get(_, k) {
    if (k === "then") return (ok, ko) => Promise.resolve(res()).then(ok, ko);
    if (k === "single" || k === "maybeSingle") return () => { single = true; return p; };
    return () => p; }, apply() { return p; } });
  return p;
}
const chan = new Proxy({}, { get(_, k) { return k === "unsubscribe" ? async () => {} : () => chan; } });
export const supabase = {
  auth: { getSession: async () => ({ data: { session: SESSION } }), getUser: async () => ({ data: { user: SESSION.user } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
  from: (t) => builder(t), rpc: () => builder("rpc"), channel: () => chan, removeChannel: () => {},
  storage: { from: () => new Proxy({}, { get() { return async () => ({ data: null, error: null }); } }) },
  functions: { invoke: async () => ({ data: null, error: null }) },
};
export async function invoquerFonction() { return null; }
// + recopier tels quels getClientId, estUrlPdf, photoTransform de src/supabase.js
```

**2. `vite.mobile.config.mjs`** — serveur Vite sur le dépôt, `src/supabase.js`
remplacé, module PWA neutralisé :

```js
import { defineConfig } from "vite"; import react from "@vitejs/plugin-react"; import path from "node:path";
const RACINE = "/chemin/du/depot"; const FICTIF = path.resolve(import.meta.dirname, "supabase-fictif.js");
export default defineConfig({ root: RACINE, plugins: [react(), { name: "supabase-fictif", enforce: "pre",
  load(id) { if (id === "\0pwa-fictif") return "export function registerSW(){ return () => {}; }"; },
  async resolveId(src, importer) {
    if (src === "virtual:pwa-register") return "\0pwa-fictif";
    if (!importer || !/supabase(\.js)?$/.test(src) || src.startsWith("@")) return null;
    const r = path.resolve(path.dirname(importer), src.endsWith(".js") ? src : src + ".js");
    return r === path.join(RACINE, "src/supabase.js") ? FICTIF : null; } }],
  server: { port: 5199, strictPort: true, fs: { allow: [RACINE, import.meta.dirname] } } });
```

Lancement (depuis le dépôt) : `npx vite --config <dossier>/vite.mobile.config.mjs`.

**3. Mesure / capture (Playwright, CommonJS)** — par page :

```js
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pg = await ctx.newPage();
await pg.route("**/*", r => r.request().url().startsWith("http://localhost:5199") ? r.continue() : r.abort());
await pg.goto(`http://localhost:5199/#${idPage}`);          // ou /?page=chantiers&chantier=ch-fictif-1
await pg.locator(".portal-card").first().click();            // portail → Rénovation
await pg.waitForTimeout(2500);
// puis pg.evaluate(...) : onglet visible = enfant affiché de .page-content-area ;
// éléments sous l'écran sans ancêtre overflowY auto/scroll ; scrollWidth > clientWidth
// de la racine ; boutons/liens < 40 px ; textes < 12 px. Capture : pg.screenshot({ path: "<page>-fictif.png" }).
```

Refaire la mesure en 390 × 420 px pour éprouver le défilement avec peu de
contenu. Toute capture produite ainsi est nommée `*-fictif.png` et présentée
comme « exemple sur données fictives ».
