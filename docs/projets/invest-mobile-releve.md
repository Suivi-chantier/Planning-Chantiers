# Relevé de départ — Profero Invest sur téléphone (tâche 1)

Projet : `docs/projets/invest-mobile.md`. Relevé fait le 16/12/2026, au format
téléphone 390 × 844, sur la branche courante. Travail de lecture : aucun fichier
de `src/` modifié, aucune base touchée.

> **À lire avant tout.** Ce relevé s'appuie sur la lecture du code et sur des
> écrans affichés avec des **données fictives** (prospects « FICTIF1 », biens
> « 1 rue Fictive »…), sans connexion à la vraie base. Chaque mesure ou exemple
> venant de ces écrans porte la mention « exemple issu des tests, données
> fictives ». Aucun chiffre de ce document ne décrit un vrai prospect, un vrai
> client ou un vrai bien.

---

## Synthèse (une page)

**En une phrase.** Invest n'est pas « cassé partout » sur téléphone : toutes les
pages défilent et le CRM Clients est déjà correct. Mais les trois endroits les
plus utiles en déplacement — la fiche prospect, la fiche d'un bien (visite
terrain) et la liste des biens — sont ceux qui passent le plus mal, et la page
Prospection, priorité n° 1 du projet, est rangée derrière le bouton « Plus ».

### Les 10 problèmes les plus pénalisants

| # | Problème | Gravité | Où |
|---|---|---|---|
| 1 | **Le bouton rond « Profero AI » passe par-dessus toutes les fenêtres** : il recouvre « Sauvegarder » dans la fiche prospect, « Enregistrer » dans « Nouveau client » et « Nouveau bien », et les raccourcis de date de la fenêtre d'appel. | bloquant | toute l'application |
| 2 | **Visite terrain d'un bien** (l'onglet prévu pour le téléphone) : la zone de saisie et le bouton « Ajouter des photos » sont dans une colonne de droite **hors de l'écran** ; il faut faire glisser toute la page sur le côté. | bloquant | Biens → fiche → Visite terrain |
| 3 | **Liste des biens** : le tableau fait 1 240 px de large ; sur l'écran on voit la case « comparer », la date et un morceau d'adresse, rien d'autre (ni prix, ni statut). La carte Google Maps occupe tout le premier écran, avec une liste de biens réduite à une colonne de 86 px, illisible. | bloquant | Biens |
| 4 | **Fiche prospect** : une fenêtre qui contient l'équivalent de plus de 4 écrans à faire défiler ; le bloc « Ajouter un échange » (compte rendu d'appel) et l'historique y sont coupés à droite. | bloquant pour noter un échange depuis la fiche | Prospection → fiche |
| 5 | **Suivi financier** : deux des quatre onglets (« Décaissements », « Paramètres ») sont hors de l'écran et inatteignables. | bloquant pour ces 2 onglets | Suivi financier |
| 6 | **Prospection est cachée derrière « Plus »** (2 touches pour y arriver), alors que la barre du bas donne une place à « État des lieux ». Les libellés de la barre font 9 px et « Tableau de bord » y est coupé. | gênant | barre du bas |
| 7 | **Boutons trop petits pour le doigt** : sur les pages de travail (Tableau de bord, Prospection, CRM, Biens, Suivi financier), entre 6 et 9 boutons sur 10 font moins de 40 px de haut (27 à 36 px le plus souvent) ; les 6 icônes de la barre du haut font 32 px, déconnexion comprise, collée aux autres. | gênant | partout |
| 8 | **Les chiffres d'en-tête prennent la place du travail** : sur Prospection et CRM, le bandeau, 4 à 6 tuiles (dont le texte se casse un mot par ligne) et les filtres occupent 1 écran et demi avant la première fiche. | gênant | Prospection, CRM, Sourcing |
| 9 | **Fiche d'un bien et « Dossier investisseur »** : pages plus larges que l'écran (416 px et 842 px pour un écran de 390), 8 boutons d'action de 27 px en tête, dont « Supprimer » à côté de « Archiver ». | gênant (bloquant pour le Dossier investisseur) | Biens → fiche |
| 10 | **Quatre endroits différents pour « quoi faire aujourd'hui »** (Tableau de bord, « Ma journée » de Prospection, « Planning » de Prospection, « Actions & planning » du CRM) et des noms qui se ressemblent (« CRM Prospection » / « CRM Clients », trois « tableaux de bord »). | on s'y perd | navigation |

Mesures des lignes 2, 3, 5, 7 et 9 : exemple issu des tests, données fictives.

### Les 5 gestes les plus longs

Compte = touches + champs à remplir, depuis l'ouverture de l'application, tels
qu'ils sont dans le code aujourd'hui (détail au § 4).

| # | Geste | Étapes aujourd'hui | Ce qui allonge |
|---|---|---|---|
| 1 | **Enregistrer un bien repéré** | 9 à 10 (2 touches + 6 champs utiles + 1 à 2 choix) ; 15 et plus en passant par Sourcing | fenêtre de 12 champs ; Sourcing demande 10 champs, puis encore « Créer le bien » |
| 2 | **Créer un prospect** | 7 à 8 (3 touches pour ouvrir, nom, téléphone, source, enregistrer) | Prospection sous « Plus » ; formulaire long de 3 écrans ; « Sauvegarder » sous le bouton AI |
| 3 | **Ajouter une photo de visite** | 6 à 7, plus un glissement de page sur le côté | bouton photo hors écran ; pas d'ouverture directe de l'appareil photo |
| 4 | **Changer le statut d'un bien** | 6 | pas de changement depuis la liste : il faut ouvrir la fiche, « Modifier », choisir, enregistrer |
| 5 | **Noter un compte rendu d'appel depuis la fiche prospect** | 6, plus 3 écrans à faire défiler | bloc en bas de fiche, coupé à droite. (Le chemin court existe : « Ma journée » → « Appelé », 5 touches — mais seulement pour les prospects de la journée.) |

**Bonne surprise à exploiter.** Le chemin rapide voulu par le projet existe
déjà pour les prospects : la vue « Ma journée » de Prospection affiche pour
chaque prospect un bouton d'appel et un bouton « Appelé » qui ouvre une petite
fenêtre « résultat + note + prochaine action + date ». Il n'existe pas pour les
clients, ni depuis les autres vues. Le projet peut partir de là plutôt que de
l'inventer.

---

## 1. Méthode

### 1.1 Lecture du code

Toutes les pages déclarées dans `src/Invest/PageInvest.jsx:43-58` (13 pages),
la coque (barre du haut, barre du bas, feuille « Plus », cloche, bouton AI), et
leurs fenêtres. Recherche systématique (script jetable, non versionné) dans les
113 fichiers `.jsx` de `src/Invest/` : fenêtres plein écran sans hauteur maximale
ni défilement, largeurs fixes de 360 px et plus, grilles à colonnes fixes,
textes de moins de 12 px, liens d'appel et d'e-mail, prises de photo, dictée.

### 1.2 Affichage réel en 390 px avec données fictives

**Faisable et fait**, avec la recette du projet mobile Rénovation
(`docs/projets/appli-mobile-bureau-releve.md`, annexe A) : l'application tourne
dans Chromium (Playwright déjà installé) en 390 × 844, avec une base simulée
qui ne répond que des données inventées — un utilisateur fictif de rôle admin,
6 prospects, 4 clients et 5 biens nommés « FICTIF », des tables vides pour le
reste. Aucun identifiant, aucun accès réseau, aucune vraie donnée.

Ce qui a été affiché et mesuré (exemple issu des tests, données fictives) :

- les 13 pages : hauteur de page, débordement horizontal, boutons de moins de
  40 px, textes de moins de 12 px ;
- les fenêtres et écrans : nouveau prospect, fiche prospect, « Ma journée »,
  fenêtre d'appel, nouveau client, fiche client (3 onglets), nouveau bien,
  fiche bien (Fiche, Visite terrain, Dossier investisseur), ajout d'annonce
  Sourcing, nouvel état des lieux, nouvelle demande d'urbanisme, tiroir
  « Traiter » du Tableau de bord, feuille « Plus », volet Profero AI.

Une installation des dépendances (`npm ci`) a été nécessaire pour cet
affichage ; elle ne modifie aucun fichier suivi par le dépôt. Aucun script
`verif-*` ni construction de l'application n'a été lancé.

Les captures n'ont pas été versionnées (consigne : n'écrire que ce fichier).
Elles se refont en quelques minutes avec la recette de l'annexe B.

### 1.3 Ce qui n'a pas pu être vérifié

- **Aucune vraie donnée** : longueur réelle des listes, noms longs, fiches très
  remplies. Un tableau vide cache des défauts ; ils viennent alors de la
  lecture du code et sont notés « lecture ».
- **Un seul rôle affiché (admin fictif)**. Ce que voit un commercial (arrivée
  sur « À mettre à jour », écran de blocage) n'a été que lu dans le code.
- **Pas de vrai téléphone** : clavier ouvert, zone basse des iPhone, zoom
  automatique d'iOS sur les champs (les champs Invest sont en 13 px ; iOS
  agrandit l'écran sous 16 px — à vérifier sur un appareil).
- **Écrans non ouverts** : saisie d'un état des lieux et fiche d'une demande
  d'urbanisme (leur création écrit en base), détail d'une opportunité, mission
  en pleine page et Structuration (onglets de la fiche client), Simulateur avec
  un projet ouvert, Google Maps (pas de clé dans le rendu), conversation avec
  Profero AI.
- Le nombre d'étapes est compté dans le code et sur les écrans fictifs, pas
  chronométré sur le terrain.

---

## 2. Ce qui existe déjà et peut servir

| Élément | État aujourd'hui | Référence |
|---|---|---|
| **Barre du bas** | 4 entrées + « Plus » : Tableau de bord, CRM Clients, Biens, État des lieux. « Plus » ouvre une feuille « Autres onglets » (9 lignes pour un admin : Prospection, Sourcing, Opportunités, Urbanisme, Simulateur, Finance, Suivi financier, Actualités, Admin). Quand la page courante est dans « Plus », son nom remplace « Plus ». Respecte les droits (même liste que le menu). | `PageInvest.jsx:83-101`, `187-301` |
| **Marge basse des pages** | 62 px réservés sous chaque page : rien n'est caché par la barre du bas. | `_shared.jsx:372-379` |
| **Seuil téléphone** | 767 px, une seule définition (`useIsMobile`). | `src/hooks.js:36` |
| **Bouton Profero AI** | Rond de 52 px, déplaçable au doigt, position mémorisée ; placé au-dessus de la barre du bas. | `AI/BoutonAIFlottant.jsx:7`, `20`, `53` |
| **Appel et e-mail, prospects** | Lien d'appel dans « Ma journée », dans la fenêtre d'appel et au pied de la fiche ; e-mail et WhatsApp au pied de la fiche ; 3 messages prêts à copier (relance, confirmation de RDV, proposition). | `Prospection.jsx:2758`, `2864`, `5569-5570`, pied de fiche ~`6355` |
| **Appel et e-mail, clients** | Boutons « Appeler » et « E-mail » en tête de fiche client, numéro et adresse cliquables. | `crm/FicheEntete.jsx:63-64`, `83-88` ; `crm/ficheOffres.mjs:434-439` |
| **SMS** | Rien : aucun lien SMS dans Invest. | recherche `sms:` : 0 résultat |
| **Saisie rapide d'un appel** | Existe pour les prospects : « Ma journée » → « Appelé » → résultat (5 choix en gros boutons de 44 px), note facultative, prochaine action (raccourcis), date (Aujourd'hui, J+2, J+7, J+15). Écrit dans l'historique existant. | `Prospection.jsx:2734-2766`, `2833-2917`, `4971` |
| **« Ma journée » des prospects** | En retard / Aujourd'hui / 7 prochains jours, RDV du jour signalé. Vue d'arrivée des commerciaux ; les autres rôles arrivent sur le pipeline. | `supabase/functions/_partage/prospectionSuivi.mjs:514-519`, `528-532`, `599` |
| **Note sur une fiche client** | « ＋ Note » en tête de fiche, types Note / Appel / Rendez-vous / Relance / Document / Autre. | `crm/FicheEntete.jsx:62`, `crm/FicheActivite.jsx:29-52` |
| **Photos — état des lieux** | Ouvre directement l'appareil photo arrière ; les photos restent sur l'appareil jusqu'à l'archivage. Page déjà pensée pour le téléphone (ses propres styles, seuil 640 px). | `EtatDesLieux.jsx:1868`, `632` |
| **Photos — visite d'un bien** | Bouton « Ajouter des photos » (choix appareil photo ou galerie, plusieurs à la fois), rangées par point de contrôle. Rangement existant, pas de nouvelle table. | `Biens.jsx:672`, `828` ; `visiteTerrainPhotos.mjs` |
| **Photos — opportunité, urbanisme** | Dépôt de photos sur une opportunité ; pièces (image ou PDF) sur une demande d'urbanisme. | `opportunites/PhotosOpportunite.jsx`, `Urbanisme.jsx:1465` |
| **Dictée vocale** | Rien dans Invest (ni dans le kit mobile partagé). La dictée du clavier du téléphone fonctionne dans tous les champs sans rien développer. | recherche `SpeechRecognition` : 0 résultat |
| **Partage depuis le téléphone** | Existe pour publier une opportunité (« Partager depuis le téléphone », copie du texte). | `opportunites/PublierOpportunite.jsx:6`, `188` |
| **Kit mobile partagé** | `MobileHero`, `MobileTabs`, `MobileSection`, `MobileCard`, `MobileListItem` : utilisés par Rénovation, **pas encore par Invest**. | `src/mobileUI.jsx` |
| **Pages déjà adaptées** | CRM Clients (listes repliées en cartes sous 1 100 px), Sourcing (onglets défilants), Prospection (pipeline à faire glisser, glisser-déposer coupé sur téléphone), Opportunités (cartes), État des lieux. | `crm/CrmV2.jsx:44-46`, `Sourcing.jsx:2012-2017`, `Prospection.jsx:5646-5660` |

### Données déjà disponibles pour un accueil « ma journée » (sans nouvelle table)

| Besoin | Source existante |
|---|---|
| Relances et rendez-vous prospects du jour, en retard, à 7 jours | `journeeConseiller` (`prospectionSuivi.mjs:599`), colonnes `date_prochaine_action` et `date_rdv` de `invest_prospects` ; même règle que le rappel du matin |
| Compteur de relances (1re, 2e, 3e) | `prospectionRelances.mjs` |
| Actions clients en retard / aujourd'hui / 7 jours / 30 jours | `planningActions` (utilisé par `crm/CrmV2.jsx:215`), table `invest_mission_actions` |
| Relances de pièces et d'actions de mission | `relances.mjs` (`relanceDue`, l. 124) |
| Dossiers à traiter, en retard, confiés à l'équipe, traités aujourd'hui ; phrase d'accueil | `Dashboard.jsx:124-140` (clients, prospects, biens, propositions, planning, actions, notifications déjà chargés), `dashboardPresentation.mjs:76`, `117`, `tableauBord.mjs` |
| Biens à relancer | `date_relance` de `invest_biens` (compteur « à relancer » déjà affiché sur Biens) |
| Notifications | cloche `notifications.jsx`, rappel du matin `notificationsInvest.mjs` |

Le Tableau de bord affiche déjà à l'ouverture « Bonjour …, N dossiers à
traiter dont N en retard » et une liste « À traiter maintenant » avec un bouton
« Traiter » par ligne : c'est la base naturelle de l'accueil « ma journée ».

---

## 3. Défauts d'affichage

Gravité : **B** bloquant (on ne peut pas faire l'action), **G** gênant,
**M** mineur. Mesures : exemple issu des tests, données fictives, sauf mention
« lecture ».

### 3.1 La coque (commune à toutes les pages)

- **B — Le bouton Profero AI recouvre les fenêtres.** Il est au niveau 11 000
  alors que les fenêtres sont entre 300 et 10 000 : il reste affiché par-dessus
  et tombe sur les boutons de validation en bas à droite (« Sauvegarder » de la
  fiche prospect, « Enregistrer » de Nouveau client et Nouveau bien, raccourci
  « J+2 » de la fenêtre d'appel). On peut le déplacer à la main, mais rien ne
  le dit. `AI/BoutonAIFlottant.jsx:53` ; fenêtres `Prospection.jsx:2331`
  (10 000), ~`6052` (9 999), `Biens.jsx:1961` (300), `CRM.jsx:1700` (300).
- **G — Barre du haut : 6 icônes de 32 × 32 px** serrées (cloche,
  notifications du téléphone, AI, portail, thème, déconnexion). Risque de
  toucher « Se déconnecter » en visant le thème. Sans libellé.
  `PageInvest.jsx:359-364`, `_shared.jsx:384-389`.
- **G — Barre du bas : libellés en 9 px**, majuscules, « TABLEAU DE … » coupé.
  `PageInvest.jsx:269-274`.
- **G — Ordre de la barre du bas** : Prospection (priorité 1 du projet),
  Sourcing et Opportunités (priorité 2), Urbanisme (priorité 3) sont dans
  « Plus ». `PageInvest.jsx:83`.
- **G — Tiroir « Traiter » du Tableau de bord** : plein écran mais placé sous
  la barre du bas (niveau 80 contre 200) : son bas est recouvert par la barre.
  `Dashboard.jsx:106`.
- **G — Boutons standards trop petits** : le bouton courant fait 34 px de haut,
  le « petit bouton » 27 px ; ce dernier est le plus utilisé (environ
  500 emplois). Champs de saisie à 32-34 px. `_shared.jsx:262`, `269`, `234`.
- **G — Fenêtres sans règle commune** : une trentaine de fenêtres écrites une
  par une ; sur téléphone elles gardent une marge de 18 px et un cadre arrondi
  au lieu du plein écran. Fenêtres sans hauteur maximale ni défilement (lecture,
  à vérifier une par une) : `Prospection.jsx:6612`, `6652` ; `CRM.jsx:1583`,
  `4091` ; `Biens.jsx:4897` ; `Urbanisme.jsx:216` ; `Structuration.jsx:860` ;
  `Simulateur.jsx:739`, `1427` ; `Admin.jsx:368` ;
  `opportunites/DetailOpportunite.jsx:440` ;
  `opportunites/CommercialiserBien.jsx:36` ; `crm/CrmEtapePanneau.jsx:75` ;
  `opportunites/supports/EditeurSupports.jsx:445`.
- **M — Petits textes** : 11 px pour les libellés de tuiles et d'aide sur
  toutes les pages ; 10 px sur Urbanisme et Finance. Fichiers les plus
  concernés (lecture) : `CRM.jsx` (120 textes sous 12 px), `Prospection.jsx`
  (86), `Biens.jsx` (29), `dossiers/FicheDossier.jsx` (26).
- **M — Onglets multiples du navigateur** (barre d'onglets en haut du contenu) :
  pensée pour l'ordinateur ; à vérifier qu'elle ne prend pas de place sur
  téléphone. `PageInvest.jsx:852`.
- Bon point : la feuille « Plus » et le volet Profero AI sont corrects (lignes
  de 50 px, plein écran, fermeture claire).

### 3.2 Tableau récapitulatif des pages

| Page | Défile ? | Déborde sur le côté ? | Boutons < 40 px | Bloquants | Gênants |
|---|---|---|---|---|---|
| Tableau de bord | oui | non | 31 sur 37 | 0 | 2 |
| Prospection | oui | non (pipeline à glisser, voulu) | 20 sur 34 | 1 (fiche) | 4 |
| CRM Clients | oui | non | 13 sur 19 | 0 | 2 |
| Sourcing | oui | non | 9 sur 19 | 0 | 2 |
| Biens | oui | **oui** (fiche 416 px, Visite terrain 664 px, Dossier 842 px) | 28 sur 39 | 3 | 3 |
| Opportunités | oui | non (lecture : tableau de 960 px dans la vue Tableau) | 5 sur 11 | 0 | 1 |
| État des lieux | oui | non | 1 sur 7 | 0 | 1 |
| Urbanisme | oui | **oui** (en-tête de liste) | 8 sur 14 | 0 | 3 |
| Simulateur (liste) | oui | non | 0 sur 8 | non vérifié (projet ouvert) | — |
| Finance | oui | léger (10 px) | 1 sur 7 | 0 | 2 |
| Suivi financier | oui | **oui** (onglets) | 40 sur 46 | 1 | 2 |
| Actualités | oui | non | 2 sur 8 | 0 | 0 |
| Admin | oui | **oui** (492 px) | 11 sur 17 | 0 | 2 |

Boutons : comptés hors les 6 icônes de la barre du haut (toutes à 32 px).
Exemple issu des tests, données fictives.

### 3.3 Page par page

**Tableau de bord** — `Dashboard.jsx`, `DashboardVue.jsx`. Trois vues :
Pilotage, Vue métier, Équipe.
- G — tous les boutons du haut à 27 px (« Pilotage », « Vue métier »,
  « Équipe », « Actualiser », « Plan PDF », filtres « Tous / Mes dossiers /
  Filtres »).
- G — tiroir « Traiter » sous la barre du bas (voir 3.1).
- M — la vue métier fait 4 900 px de haut (6 écrans) avec les seules données
  fictives : cartes hautes, une information par ligne.
- Bon point : l'ouverture dit quoi faire (phrase + « À traiter maintenant »).

**Prospection** — `Prospection.jsx` (6 740 lignes). Sept vues : Ma journée,
Pipeline, Par conseiller, Liste, Planning, Analyse, Discipline CRM (direction).
- **B — Fiche prospect** : fenêtre de 354 × 776 px dont le contenu fait
  3 159 px (plus de 4 écrans) ; pour un nouveau prospect, 2 400 px. Le bloc
  « Ajouter un échange à l'historique » est en trois colonnes fixes
  (130 px + champ + 118 px) et sort de l'écran ; l'historique aussi.
  `Prospection.jsx:~6062` (fenêtre), `6509` (bloc échange), `5681-5685`
  (grille à colonne de 380 px, repliée seulement sous 1 080 px).
- G — premier écran : bandeau avec 5 boutons (« Remise à plat », « Actualiser »,
  « Importer », « Coller une liste », « Nouveau prospect ») puis 4 tuiles dont
  le texte d'explication se casse un mot par ligne ; la première fiche apparaît
  après 1 écran et demi. `Prospection.jsx:5727-5777`, `5810-5815`.
- G — barre des vues à faire glisser sur le côté (792 px pour 300 visibles) :
  « Liste », « Planning », « Analyse » invisibles au premier coup d'œil.
  `Prospection.jsx:5657`.
- G — vue « Liste » : tableau de 760 px de large (lecture). `Prospection.jsx:2142`.
- G — fenêtre d'appel : le numéro s'affiche en bleu foncé sur fond sombre,
  presque illisible ; champs « prochaine action » et date à 34 px.
  `Prospection.jsx:2864`, `2390`, `2410`.
- M — importer un fichier ou coller une liste : fonctions d'ordinateur, à
  retirer du premier écran sur téléphone (elles restent accessibles ailleurs).
- Bon point : dans « Ma journée », les boutons d'appel et « Appelé » font 40 px.

**CRM Clients** — `CRM.jsx` (coque) + `crm/CrmV2.jsx`, `crm/FicheClientV2.jsx`.
Trois vues : Avancement, Synthèse, Actions & planning ; fiche client à 3 onglets
(Suivi, Patrimoine & documents, Activité) ; missions en pleine page.
- G — 6 tuiles avant les filtres : 1 écran complet avant la liste.
  `crm/CrmV2.jsx:33`, `46`.
- G — boutons de vue et de filtre à 25-28 px ; champ de recherche à 32 px.
  `crm/CrmBarreOutils.jsx`.
- G — fenêtre « Nouveau contact » : tient dans l'écran (351 × 640 px), mais
  « Enregistrer » est sous le bouton AI. `CRM.jsx:1700`.
- M — menu « ••• » de la fiche : lignes de 30 px environ.
  `crm/FicheEntete.jsx:66-78`.
- Lecture — anciennes fenêtres de `CRM.jsx` : grilles de 1 180 et 1 280 px
  (l. 1180, 1277), colonnes à 290 px par statut (l. 1356). À vérifier si elles
  sont encore affichées depuis que le CRM v2 a pris le relais (`CRM.jsx:467`).
- Bon point : listes déjà en cartes, fiche lisible, « Appeler », « E-mail » et
  « ＋ Note » en tête de fiche.

**Sourcing** — `Sourcing.jsx`. Cinq onglets : Vue d'ensemble, Annonces à
qualifier, Recherches portails, Importer, Paramètres & historique. Page absente
des pages par défaut des commerciaux et conseillers (`src/access.js:262-302`).
- G — 5 tuiles dont 2 affichent « Suivi non disponible » avec un long texte
  qui se casse un mot par ligne ; 1 écran avant le contenu. `Sourcing.jsx:2013`.
- G — onglets à faire glisser (754 px pour 308 visibles) ; boutons à 30-36 px.
- Lecture — tableau sans défilement horizontal propre. `Sourcing.jsx:2883`.
- M — le formulaire « Ajouter une annonce manuellement » (10 champs) est sous
  l'onglet « Importer », pas derrière un bouton visible dans la liste.

**Biens** — `Biens.jsx` (4 936 lignes). Liste + carte ; fiche à 4 onglets
(Fiche bien, Visite terrain, Simulateur, Dossier investisseur) ; le Dossier
investisseur a 8 rubriques.
- **B — Liste** : tableau de 1 240 px à faire glisser ; à l'écran, la case
  « Comparer », la date d'entrée et le début de l'adresse. Prix, statut,
  rendement et relance sont hors écran. `Biens.jsx:1694`.
- **B — Visite terrain** : mise en page en deux colonnes « 300 px + le reste » ;
  sur téléphone la colonne de gauche (avancement, décision, liste « À
  compléter ») remplit l'écran et la saisie part à droite ; la page fait
  664 px de large et glisse en entier. 71 boutons sur 154 font moins de 40 px.
  Le texte de la page dit pourtant « les boutons sont pensés pour une saisie
  rapide sur téléphone ». `Biens.jsx:671` ; grilles internes l. 618, 732-753.
- **B — Dossier investisseur** : même mise en page, page de 842 px.
  `Biens.jsx:2867`, `4037` (« 260 px + reste + 320 px »).
- G — carte Google Maps : deux colonnes côte à côte, la liste des biens fait
  86 px de large (un mot par ligne) ; la carte occupe tout le premier écran
  avant la recherche et la liste. `Biens.jsx:1271-1290`.
- G — fiche bien : page de 416 px (colonne fixe de 360 px) ; 8 boutons de 27 px
  en tête sur trois lignes, « Supprimer » à côté de « Archiver ».
  `Biens.jsx:4807`, `4644-4677`.
- G — filtres : 5 champs et listes empilés (un écran) avant le tableau.
- Lecture — comparateur : colonnes de 220 px par bien (l. 3435) ; grille de
  lots de 610 px (l. 2676).
- Bon point : la fenêtre « Nouveau bien » tient dans l'écran et défile.

**Opportunités** — `opportunites/Opportunites.jsx`. Deux onglets (Opportunités,
Tableau de bord), deux vues (Cartes, Tableau). Page vide dans le rendu fictif :
« Créez-en une depuis la fiche d'un bien ».
- G — boutons à 31 px. Lecture — vue Tableau de 960 px (l. 102) ; détail d'une
  opportunité en fenêtre, à vérifier (`DetailOpportunite.jsx:466`, fenêtres de
  confirmation l. 440, 468).

**État des lieux** — `EtatDesLieux.jsx`. Déjà conçu pour le téléphone (thème
clair propre, barre d'action fixe en bas, appareil photo direct).
- G — « + Nouvel état des lieux » à 29 px.
- Non vérifié : l'écran de saisie lui-même (barre fixe en bas à comparer avec
  la barre du bas de l'application et le bouton AI, `EtatDesLieux.jsx:528`,
  `541`).
- Attention au nom : cette page sert aux **baux et locations** (entrée /
  sortie d'un locataire). Ce n'est pas la visite d'un bien à acheter, qui se
  trouve dans Biens → Visite terrain.

**Urbanisme** — `Urbanisme.jsx`. Liste de demandes + fiche à 5 onglets
(Demande, Projet, Pièces, Rétroplanning, Process).
- G — en-tête de la liste : le compteur, « Actualiser » et « Nouvelle FDU »
  sortent de l'écran (bouton coupé à droite). `Urbanisme.jsx:390-397`.
- G — 6 tuiles empilées (un écran entier) avant la liste ; boutons à 27 px,
  case à cocher de 13 px.
- G (lecture) — tableaux très larges : liste 1 080 px (l. 466), pièces 900 px
  (l. 1318), 720 px (l. 1393), grille des façades **2 080 px** (l. 1648). Ils
  défilent sur le côté, mais la saisie d'une ligne de façade sur téléphone
  demande de glisser sur 5 largeurs d'écran.
- G (lecture) — fenêtre « Relancer le conseiller » sans hauteur maximale
  (l. 216).

**Simulateur** — liste des projets : rien à signaler. Le simulateur ouvert
(plein écran, `PageInvest.jsx:837-845`) n'a pas été affiché ; lecture : grilles
à 5 colonnes (`Simulateur.jsx:275`, `875`), tableaux de lots de 680 px
(`_shared.jsx:409`), 4 fenêtres dont 2 sans hauteur maximale.

**Finance** — `Finance.jsx`.
- G — blocs en deux colonnes côte à côte : textes coupés (« Prévision 3… »,
  « Honoraires fixes pipeline brut ») et chiffres tronqués. `Finance.jsx:564`,
  `589` ; ligne « 170 px + reste + 110 px » l. 457.
- G — 74 textes sur 146 sous 12 px. Page de 4 000 px de haut.

**Suivi financier** — `SuiviFinancier.jsx`.
- **B — onglets** : « Décaissements » et « Paramètres » sont hors de l'écran et
  le bandeau d'onglets ne défile pas (son style le lui interdit).
  `SuiviFinancier.jsx:2000`.
- G — 40 boutons sur 46 sous 40 px (choix de mois, trimestres, années à
  27 px) ; 289 textes sur 353 sous 12 px ; tableau de synthèse de 1 434 px qui
  défile.

**Actualités immobilières** — `quotidien/ActualitesEcran.jsx`. Lisible, rien
de bloquant ; un bouton à 28 px.

**Admin** — `Admin.jsx`. Trois onglets (Utilisateurs, Accès, Apparence).
- G — ligne d'un collaborateur : les boutons « Modifier », « Carte espace
  client », « Réinit. », « Désactiver » sortent de l'écran ; la page fait
  492 px de large. `Admin.jsx:~350`.
- G — onglets à 33 px, boutons à 27 px. Lecture — fenêtre l. 368 sans hauteur
  maximale ; l'onglet Accès (tableau de droits) n'a pas été ouvert.

---

## 4. Nombre d'étapes des gestes courants

Compté depuis l'application ouverte sur son écran d'arrivée (Tableau de bord).
« Touche » = un appui ; « champ » = une saisie au clavier ou un choix dans une
liste. Écrans : exemple issu des tests, données fictives.

| Geste | Chemin réel aujourd'hui | Étapes |
|---|---|---|
| **Créer un prospect** | Plus → Prospection → « Nouveau prospect » → nom (ou prénom, ou société : un des trois obligatoire) → téléphone → source (obligatoire) → « Sauvegarder ». Conseiller et prochaine action (« Appeler », aujourd'hui) déjà remplis. | **7 à 8** (4 touches, 3 champs ; + déplacer le bouton AI qui cache « Sauvegarder ») |
| **Noter un compte rendu d'appel — prospect, chemin court** | Plus → Prospection → « Ma journée » → « Appelé » → résultat (obligatoire) → note (facultative) → prochaine action (raccourci) → date (raccourci) → « Enregistrer l'appel ». | **7 à 8** depuis l'accueil, **5** une fois dans « Ma journée » |
| **Noter un compte rendu d'appel — prospect, depuis sa fiche** | Ouvrir la fiche → défiler 3 écrans → type d'échange (2 touches) → texte → « Ajouter ». Bloc coupé à droite. | **6** + long défilement |
| **Noter un compte rendu d'appel — client** | CRM → « Synthèse » → client → « ＋ Note » → type « Appel » → texte → « Enregistrer ». | **7** |
| **Planifier une relance — prospect** | Ouvrir la fiche → défiler jusqu'à « Suivi des actions » → action (raccourci) → date (J+2, J+7, J+15) → « Sauvegarder ». | **4** après ouverture de la fiche, + défilement |
| **Planifier une relance — client** | Pas de champ « prochaine relance » sur la fiche client : la prochaine action est celle de l'étape de mission en cours (panneau d'étape) ; sans mission, seule une note de type « Relance » est possible, sans date. | **non direct** (à confirmer avec Matthieu) |
| **Appeler un prospect** | Depuis « Ma journée » : 1 touche sur le numéro. Depuis le pipeline : ouvrir la fiche puis « Appeler » au pied de la fiche. | **1** ou **2** |
| **Appeler un client** | CRM → « Synthèse » → client → « Appeler ». Aucun appel possible depuis la liste. Rien ne propose ensuite de noter l'appel. | **4** |
| **Envoyer un SMS** | Impossible depuis l'application (aucun lien SMS). | — |
| **Enregistrer un bien repéré — Biens** | Biens → « Nouveau bien » → adresse, ville, code postal, prix, source, conseiller (12 champs proposés, aucun bloquant relevé dans l'enregistrement) → « Enregistrer ». | **9 à 10** |
| **Enregistrer un bien repéré — Sourcing** | Plus → Sourcing → « Ajouter des annonces » → 10 champs → « Ajouter et analyser » → puis « Créer le bien » sur l'annonce. | **15 et plus** |
| **Changer le statut d'un bien** | Biens → trouver le bien (tableau à faire glisser) → « Modifier » → liste « Statut » (2 touches) → « Enregistrer ». Aucun changement depuis la liste. | **6** |
| **Ajouter une photo de visite** | Biens → bien → « Visite terrain » → glisser la page vers la droite → « Ajouter des photos » → choisir appareil photo ou galerie → prendre la photo. | **6 à 7** + glissement |
| **Démarrer un état des lieux** | État des lieux → « + Nouvel état des lieux » → intitulé → adresse (ou choix d'un bien du stock) → type → « Créer et commencer la saisie ». Date déjà remplie. | **6** |
| **Montrer une opportunité à un client** | Depuis la fiche client ou prospect : carte « Opportunités » → « Proposer une opportunité » → choisir → « Proposer » (envoi dans l'espace du client). Pour la montrer à l'écran pendant un rendez-vous : Plus → Opportunités → carte → détail (non affiché dans ce relevé). | **4** pour proposer ; **3** pour ouvrir le détail (lecture) |

Références : création de prospect `Prospection.jsx:4270-4285`, `4440-4463`,
`prospectionSources.mjs:72` ; appel `Prospection.jsx:2833-2917` ; échange
depuis la fiche `Prospection.jsx:5069-5095`, `6509` ; relance
`Prospection.jsx:~6200-6240` ; note client `crm/FicheActivite.jsx:29` ;
nouveau bien `Biens.jsx:1896-1961` ; statut `Biens.jsx:1976`, `4658` ; photo de
visite `Biens.jsx:408`, `828` ; état des lieux `EtatDesLieux.jsx:2032` ;
création du bien depuis une annonce `Sourcing.jsx:1612-1660`, `2179` ;
proposition d'opportunité `opportunites/CarteOpportunitesCrm.jsx:87-104`.

---

## 5. « On s'y perd »

### 5.1 Combien d'écrans

- **13 pages** dans le menu (9 par défaut pour un commercial ou un conseiller :
  ni Sourcing, ni Finance, ni Suivi financier, ni Admin — `src/access.js:262-302` ;
  la liste réelle par rôle est celle enregistrée en base, non consultée ici).
- **Une quarantaine de vues et d'onglets** à l'intérieur : Tableau de bord 3,
  Prospection 7, CRM 3 + fiche client 3 (+ missions, étude patrimoniale),
  Sourcing 5, Biens fiche 4 (+ 8 rubriques du Dossier investisseur),
  Opportunités 2 onglets × 2 vues, Urbanisme fiche 5, Suivi financier 4,
  Admin 3.
- Sur téléphone, 4 pages sont dans la barre du bas, les 9 autres derrière
  « Plus ».

### 5.2 Noms ambigus

- La page **Prospection** s'intitule « CRM Prospection », juste à côté de
  « CRM Clients ».
- **Trois « tableaux de bord »** : la page Tableau de bord, l'onglet « Tableau
  de bord » d'Opportunités, le « Dashboard Financier » (page Finance) — plus la
  « Vue d'ensemble » de Sourcing.
- **État des lieux** (baux, entrée / sortie) se lit comme « visite du bien »,
  alors que la visite d'un bien à acheter est dans Biens → « Visite terrain ».
- **Statut d'un bien** : la fiche affiche « À qualifier · Visité » — un avis
  choisi par le conseiller et un avancement calculé, dans la même pastille.
- **Sourcing, Biens, Opportunités** : trois pages pour le même bien à trois
  moments (annonce repérée, bien du stock, bien proposé aux investisseurs),
  sans indication du passage de l'une à l'autre sur téléphone.
- Tableau de bord : boutons « Traiter », « Décider », « Fiche » sur des cartes
  voisines ; pastilles « Urgent », « Attention », « Lecture seule ».
- « FDU » (Urbanisme), « Remise à plat », « Discipline CRM » : vocabulaire
  interne sans explication à l'écran sur téléphone.

### 5.3 Doublons (même information à deux endroits)

- **Quoi faire aujourd'hui** : Tableau de bord (« À traiter maintenant »),
  Prospection (« Ma journée »), Prospection (« Planning »), CRM (« Actions &
  planning »). Quatre listes, quatre présentations.
- **Prospects** : la Synthèse du CRM affiche un bloc « Prospects de la page
  Prospection — pas encore clients » ; à l'inverse le pipeline de Prospection
  affiche des clients avec l'étiquette « Fiche CRM Clients ».
- **Photos d'un bien** : Visite terrain, Documents de la fiche bien (rubrique
  « Photos »), Dossier investisseur (« Photos & plans »), Opportunité.
- **Chiffres d'un bien** : « Synthèse rapide » et « Budget rapide » sur la même
  fiche, puis Simulateur.
- **Notifications** : deux icônes voisines en haut (cloche, et « notifications
  sur ce téléphone »).

### 5.4 Ce que voit l'utilisateur à l'ouverture

- **Tous les rôles sauf cas ci-dessous** : Tableau de bord, vue Pilotage. La
  date, « Bonjour … », une phrase de résumé, 4 chiffres, puis « À traiter
  maintenant ». Sur le premier écran on voit la première carte à traiter, avec
  son bouton. **Cela dit quoi faire** ; c'est le meilleur écran d'arrivée de
  l'application. Manquent : les rendez-vous du jour mis en avant, l'appel en
  une touche (le tiroir « Traiter » affiche le téléphone sans lien d'appel).
- **Commercial ayant des prospects en retard** : conduit sur Prospection
  (écran « À mettre à jour »), puis sur « Ma journée » (lecture du code :
  `PageInvest.jsx:729-733`, `prospectionSuivi.mjs:517`). Dans Prospection, la
  liste « Ma journée » commence après le bandeau et les 4 tuiles : il faut
  défiler d'environ 500 px pour voir le premier prospect.
- **CRM Clients** : s'ouvre sur « Avancement », une liste de dossiers
  (missions), pas de clients. Un client sans mission n'y apparaît pas ; il faut
  passer sur « Synthèse » pour le trouver (constaté avec 4 clients fictifs sans
  mission : exemple issu des tests, données fictives).
- **Biens** : s'ouvre sur la carte Google Maps.

---

## 6. Proposition d'affinage des tâches 2 à 11

Décision au pilote ; le fichier projet n'a pas été modifié.

### 6.1 Constats qui changent le découpage

1. Le socle est plus sain que prévu (tout défile, la barre du bas existe). Le
   travail commun porte sur : le bouton AI, les fenêtres, la taille des
   boutons, les tuiles d'en-tête.
2. Les bloquants sont concentrés sur **Biens** et sur la **fiche prospect**.
3. La tâche 4 est à moitié faite pour les prospects (« Ma journée » +
   « Appelé ») : il s'agit de l'étendre, pas de la créer.
4. Les fonctions d'enregistrement de Prospection (création, appel, relance)
   vivent à l'intérieur d'un composant de 6 740 lignes. Le bouton « + » (tâche
   5) doit les réutiliser sans les recopier (règle « pas de données en
   double ») : il faut d'abord les sortir du composant.

### 6.2 Découpage proposé

| N° | Tâche | Contenu | Taille | Points d'attention |
|---|---|---|---|---|
| 2a | Base commune : coque | Bouton AI masqué quand une fenêtre est ouverte ; boutons et champs ≥ 40 px sur téléphone (règle commune dans `_shared.jsx`) ; barre du haut à 40 px avec déconnexion écartée ; libellés de la barre du bas à 11 px ; tiroir « Traiter » au-dessus de la barre ; tuiles d'en-tête compactes ; script `verif-mobile-invest-socle.mjs` branché dans un lot `rapides-*`. | 1 session | Touche `_shared.jsx` : aucune autre tâche en parallèle. |
| 2b | Base commune : fenêtres | Une règle unique « plein écran sur téléphone » posée sur les fenêtres Invest (une trentaine), avec pied d'action toujours visible. | 1 session | Dépend de 2a. Risque : fenêtres écrites une par une, à convertir par lot. |
| 2c | Base commune : débordements bloquants | Suivi financier (onglets), Urbanisme (en-tête), Admin (ligne collaborateur), Finance (colonnes), fiche bien (416 px). Corrections courtes, sans refonte. | 1 session | — |
| 2d | Menu du bas | Ordre proposé : Accueil, Prospection, CRM, Biens, Plus. | petite | **Question à Matthieu** (choix métier, une phrase). N'est pas un droit d'accès : l'ordre est dans `PageInvest.jsx:83`, la liste reste filtrée par les droits. |
| 3 | Accueil « ma journée » | Vue téléphone du Tableau de bord : rendez-vous du jour, relances prospects (`journeeConseiller`), actions clients (`planningActions`), biens à relancer ; appel en une touche ; lien vers la fiche. | 1 session | **Arrêt obligatoire** s'il faut une nouvelle page (`src/access.js`). Ne pas toucher à l'arrivée des commerciaux sur « À mettre à jour » ni au blocage (`PageInvest.jsx:592-622`, `729-733`) : règle métier existante. Question possible : pour un commercial, l'accueil est-il le Tableau de bord ou « Ma journée » de Prospection ? |
| 4a | Appel / e-mail / SMS, prospects | Fenêtre « Appelé » ouvrable depuis la fiche et depuis les cartes du pipeline ; lien SMS ; numéro lisible. | petite | Réutilise `enregistrerAppel`. |
| 4b | Appel / e-mail / SMS, clients | Appel depuis la liste Synthèse ; après l'appel, proposition de noter (note de type « Appel » dans `invest_notes`, historique existant). | 1 session | Relance datée d'un client : voir question ci-dessous. |
| 5a | Préparation du « + » | Sortir de `Prospection.jsx` les enregistrements (création, appel, relance) dans un module partagé, sans changer le comportement. | 1 session | **Risque le plus élevé du projet** (gros fichier, règles de suivi nombreuses). Les scripts `verif-invest-prospection-*` existants servent de filet. |
| 5b | Bouton « + » : prospect, compte rendu d'appel, relance | Bouton toujours visible ; 3 à 4 champs par saisie. | 1 session | Emplacement à décider avec le bouton AI (deux boutons flottants = un de trop). |
| 5c | Bouton « + » : bien repéré | Adresse, prix, source, note, photo. | 1 session | Écrit dans `invest_biens` comme « Nouveau bien ». Sourcing n'est pas ouvert aux commerciaux par défaut : le « + » crée un bien, pas une annonce. |
| 6a | Photo dans une fiche | Bien : bouton photo visible dès l'ouverture (rangement existant). Prospect / client : **aucun rangement de photos n'existe**. | 1 session | **Point d'arrêt probable** : photos sur une fiche prospect ou client = nouvelle table ou nouveau dossier de stockage, donc migration et règle « réservé aux collaborateurs ». À confirmer avec Matthieu avant de commencer : en a-t-il besoin ailleurs que sur les biens ? |
| 6b | Dictée vocale | Bouton micro sur les champs de note. | petite | Risque : la dictée du navigateur n'est pas fiable sur tous les téléphones (iPhone en particulier), non vérifiable ici. Solution de repli sans développement : la dictée du clavier. |
| 7a | Prospection : listes | En-tête réduit, « Ma journée » en premier, pipeline et liste en cartes, import retiré du premier écran. | 1 session | — |
| 7b | Prospection : fiche | Fiche plein écran, l'essentiel d'abord (contact, prochaine action, dernier échange), le reste replié. | 1 session | Dépend de 2b et 5a. |
| 8 | CRM Clients | Finitions : tuiles réduites, recherche et filtres ≥ 40 px, client sans mission trouvable dès l'ouverture, fiche (menu « ••• »). | petite à 1 session | Déjà en bon état. Mission en pleine page et Structuration à vérifier à l'écran. |
| 9a | Biens : liste | Cartes à la place du tableau ; carte Google Maps repliée ; statut modifiable depuis la carte. | 1 session | — |
| 9b | Biens : fiche et Visite terrain | Une colonne ; photo et décision en haut ; actions regroupées, « Supprimer » isolé. | 1 session | Bloquant n° 2 du relevé. |
| 9c | Biens : Dossier investisseur | Lisible et utilisable (pas repensé). | petite | — |
| 9d | Sourcing et Opportunités | Cartes, onglets ; détail d'une opportunité plein écran pour la montrer à un client. | 1 session | Détail d'opportunité non affiché dans ce relevé : commencer par le regarder. |
| 10a | État des lieux | Finitions : bouton de création, cohabitation de sa barre fixe avec la barre du bas et le bouton AI. | petite | Écran de saisie non affiché dans ce relevé. |
| 10b | Urbanisme | Liste en cartes ; fiche : onglets, tableaux de pièces ; grille des façades (2 080 px) en fiche par ligne. | 1 à 2 sessions | La plus grosse refonte après Prospection. |
| 11a | Autres pages (1) | Tableau de bord (vues Métier et Équipe), Actualités, Simulateur, Admin. | 1 session | Simulateur ouvert non affiché dans ce relevé. Admin : onglet Accès = écran de droits, à rendre lisible **sans rien changer aux droits**. |
| 11b | Autres pages (2) | Finance, Suivi financier. | 1 session | Lecture seule des chiffres : aucun calcul touché. |

### 6.3 Ordre conseillé

2a → 2b → 2c → 2d → 4a → 3 → 7a → 5a → 7b → 5b → 4b → 8 → 9a → 9b → 5c → 6a →
9c → 9d → 10a → 10b → 6b → 11a → 11b.

Raison : la base commune d'abord ; puis ce qui se voit tout de suite pour les
commerciaux (appel, accueil, Prospection) ; le bouton « + » après l'extraction
des enregistrements ; Biens ensuite ; les pages peu utilisées en déplacement à
la fin.

### 6.4 Points d'arrêt repérés

- **Nouvelle page pour l'accueil** (tâche 3) : `src/access.js`. Évitable en
  restant une vue du Tableau de bord.
- **Photos sur une fiche prospect ou client** (tâche 6a) : migration + règle
  d'accès sur le nouveau rangement.
- **Aucune des autres tâches** ne demande de toucher à `src/access.js`, à une
  policy ou à une fonction de base, d'après ce relevé.
- À ne pas modifier en passant : l'arrivée et le blocage des commerciaux
  (`PageInvest.jsx:592-622`), le filtrage du menu par les droits
  (`PageInvest.jsx:132-184`).

### 6.5 Questions pour Matthieu (une phrase chacune)

1. Barre du bas : d'accord pour « Accueil, Prospection, CRM, Biens, Plus »
   (État des lieux passe dans « Plus ») ?
2. « Visite sur place » : parle-t-on de la **visite d'un bien à acheter**
   (Biens → Visite terrain) ou de l'**état des lieux d'un logement loué** — ou
   des deux ?
3. Photos : seulement sur les biens, ou aussi sur les fiches prospects et
   clients (ce qui demande un nouveau rangement) ?
4. Relance d'un client : faut-il une « prochaine relance » datée directement
   sur la fiche client, comme pour les prospects ?
5. Deux boutons flottants (AI et « + ») : lequel garde la place en bas à
   droite ?

---

## Annexe A — Références principales

| Sujet | Fichier : ligne |
|---|---|
| Liste des pages, groupes du menu | `src/Invest/PageInvest.jsx:43-67` |
| Ordre de la barre du bas, feuille « Plus » | `src/Invest/PageInvest.jsx:83-101`, `187-301` |
| Styles téléphone communs | `src/Invest/_shared.jsx:335-418` |
| Boutons et champs standards | `src/Invest/_shared.jsx:234`, `262`, `269` |
| Bouton AI | `src/Invest/AI/BoutonAIFlottant.jsx:7-20`, `53` |
| Styles téléphone de Prospection | `src/Invest/Prospection.jsx:5640-5716` |
| Fenêtres de Prospection | `src/Invest/Prospection.jsx:2325-2346`, `~6052`, `6612`, `6652` |
| « Ma journée », fenêtre d'appel | `src/Invest/Prospection.jsx:2734-2917` |
| Règles de la journée | `supabase/functions/_partage/prospectionSuivi.mjs:514-620` |
| CRM v2 | `src/Invest/crm/CrmV2.jsx:28-49`, `136-203` |
| Fiche client | `src/Invest/crm/FicheClientV2.jsx:181-236`, `crm/FicheEntete.jsx:57-105` |
| Biens : carte, tableau, fenêtre, fiche | `src/Invest/Biens.jsx:1271`, `1694`, `1961`, `4643-4700`, `4807` |
| Biens : Visite terrain, photos | `src/Invest/Biens.jsx:385-408`, `671-700`, `828` |
| État des lieux : photo, styles téléphone | `src/Invest/EtatDesLieux.jsx:632`, `1868` |
| Urbanisme : tableaux | `src/Invest/Urbanisme.jsx:466`, `1318`, `1393`, `1648` |
| Suivi financier : onglets | `src/Invest/SuiviFinancier.jsx:2000-2002` |
| Pages par défaut des rôles | `src/access.js:248-316` |

## Annexe B — Refaire l'affichage 390 px avec données fictives

Même recette que `docs/projets/appli-mobile-bureau-releve.md`, annexe A, avec
trois différences pour Invest :

1. le profil fictif porte `branches: ["renovation", "invest"]` ;
2. la base simulée renvoie des lignes fictives pour `invest_prospects`
   (6 lignes, statuts `nouveau`, `contact`, `relance`, `rdv`), `invest_clients`
   (4 lignes) et `invest_biens` (5 lignes), toutes nommées « FICTIF » ; une
   lecture « une seule ligne » renvoie la première ligne de la table ;
3. après l'ouverture, cliquer la carte `.portal-card-invest`, puis naviguer par
   la barre du bas (`.inv-bottom-nav button[aria-label="…"]`) ou par « Plus ».

Le conteneur qui défile est `.inv-content`. Les fenêtres se repèrent comme les
éléments en position fixe couvrant l'écran. Toute capture produite ainsi est
nommée `*-fictif.png` et présentée comme « exemple issu des tests, données
fictives ».
