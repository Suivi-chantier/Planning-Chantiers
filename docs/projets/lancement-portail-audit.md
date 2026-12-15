# Audit d'ergonomie de l'espace client — client pilote « FRANÇOIS TEST »

Tâche 3 du projet `docs/projets/lancement-portail-client.md` (étape 2 « Audit
d'ergonomie »). Rédigé le 15/12/2026 pour Matthieu. Lecture seule : rien n'a été
modifié dans l'application ni dans la base, aucun e-mail envoyé.

Le but : regarder l'espace client comme le client le verrait le jour de son
invitation, sur téléphone puis sur ordinateur, dire ce qui est clair et ce qui
gêne, puis proposer une liste d'améliorations classées. **C'est Matthieu qui
choisit ce qui sera fait** (étape 3 du projet).

---

## 1. En une minute

1. **Aujourd'hui, FRANÇOIS TEST ouvrirait un espace presque vide.** Sur 13
   rubriques, 9 disent « pas encore » ; seules la carte du conseiller et les
   actualités immobilières ont un vrai contenu. Ce n'est pas un défaut de
   l'écran : son dossier n'est pas montré au client, ses critères ne sont pas
   remplis, aucune prochaine action, aucun bien, aucune pièce demandée (les 4
   manques du tableau « Préparation du lancement »).
2. **Même avec des fiches à jour, l'écran empile les rubriques vides** : la page
   fait 9 à 10 écrans de téléphone, et ce qui intéresse le client (l'avancement,
   les actualités) est soit en haut soit tout en bas, séparé par une suite de
   cartes « rien pour l'instant ». C'est le premier chantier d'ergonomie.
3. **Deux messages se contredisent** : « Vous n'avez rien à faire pour le
   moment » en haut, puis un grand formulaire « Vos informations — 0 partie sur
   5 envoyée » plus bas. Un client ne sait pas s'il doit le remplir.
4. **La carte du conseiller est le point fort** (photo, prise de rendez-vous,
   appel, WhatsApp) ; la connexion et la première connexion sont propres et
   rassurantes. Petits défauts : numéro non espacé, « mot de passe oublié »
   sans moyen de contact.
5. **Le raccourci « Ajouter à l'écran d'accueil » n'est pas prêt** : un client
   qui le ferait aujourd'hui obtiendrait une icône nommée « Profero Planning »
   (le nom de l'application des collaborateurs) qui risque d'ouvrir la page de
   connexion du bureau. À corriger avant de le conseiller.

---

## 2. Méthode (comment ces écrans ont été obtenus)

- **Vraies données de FRANÇOIS TEST**, lues le 15/12/2026 dans la base, en
  lecture seule :
  - avec la fonction qui sert à l'aperçu « Voir comme le client » du bureau
    (elle lit exactement ce que la base sert au client, sous l'identité de son
    accès au portail) ;
  - les actualités avec la fonction qui les sert au client (rubrique ouverte
    aux clients, 6 articles validés ce jour-là).
- **Vrai écran du client** : la page `/espace-client` de l'application (le code
  actuellement en ligne), ouverte dans un navigateur sur cet ordinateur de
  travail. La connexion à la base a été remplacée par une adresse fictive :
  chaque demande de l'écran a reçu la réponse réelle lue ci-dessus. Aucune
  demande n'a atteint la vraie base, et aucune écriture n'a été tentée par
  l'écran pendant les captures (contrôlé).
- Formats : **iPhone 13** (390 px de large) et **ordinateur 1440 px**, en haute
  définition (×2). Les pages entières sont réduites de moitié pour rester
  lisibles en une image.
- **Deux situations** :
  - **« Aujourd'hui »** : exactement ce que FRANÇOIS TEST verrait s'il se
    connectait maintenant ;
  - **« Dossier montré »** : les mêmes données réelles, plus son vrai dossier
    INV-2026-0026 et ses 11 vraies étapes, comme si la case « Montrer au
    client » de sa mission était cochée. Rien n'a été coché en base : c'est une
    simulation de cette seule case, pour voir l'écran d'avancement.
- Pour les articles d'actualité non dépliés, seul le texte visible (titre,
  résumé, sources) a été repris ; le premier article, déplié sur une capture,
  est complet.
- Ce que l'audit ne couvre pas, faute de données réelles pour ce client : un
  bien montré ou écarté, une proposition d'investissement, un fil de messages,
  une pièce demandée, une prochaine action datée. Ces rubriques ont été vérifiées
  lors du projet précédent avec des données fictives.

Toutes les captures sont dans `docs/projets/captures/lancement-t3/`.

---

## 3. Parcours écran par écran

### 3.1 Page de connexion

![Connexion sur téléphone](captures/lancement-t3/01-connexion-telephone.png)

- **Clair** : titre « Bienvenue », une phrase qui dit à quoi sert l'espace, deux
  champs, un gros bouton or. Sur téléphone, le clavier e-mail s'ouvre
  directement et l'adresse est remplie automatiquement par le téléphone.
- **Gêne** : « Mot de passe oublié ou difficulté pour vous connecter ? Écrivez
  simplement à votre conseiller » — mais la page ne dit ni qui est son
  conseiller ni comment le joindre (le client n'est pas connecté). Pas de bouton
  pour afficher le mot de passe tapé.
- Sur ordinateur, même page centrée, rien à redire :
  ![Connexion sur ordinateur](captures/lancement-t3/01b-connexion-ordinateur.png)

exemple issu des tests, données fictives (adresse et mot de passe tapés pour l'essai)
![Connexion refusée](captures/lancement-t3/02-connexion-erreur-telephone.png)

- **Clair** : en cas d'erreur, un message en rouge, poli, qui ne dit pas si c'est
  l'adresse ou le mot de passe (c'est voulu, pour la sécurité).

### 3.2 Première connexion (lien reçu par e-mail)

![Choix du mot de passe](captures/lancement-t3/03-premiere-connexion-telephone.png)

- **Clair** : « Bienvenue chez Profero Invest — Une dernière étape : choisissez
  votre mot de passe ». Un seul geste demandé, bouton « Enregistrer et accéder à
  mon espace ».
- **Gêne** : la règle (8 caractères) n'apparaît qu'au-dessus du champ ; l'erreur
  s'affiche sous les champs, et sur un petit téléphone le bouton passe sous le
  bord de l'écran. Aucun visage ni nom du conseiller à ce moment-clé : le client
  ne sait pas encore « qui » l'accueille.

exemple issu des tests, données fictives (mot de passe trop court tapé pour l'essai)
![Mot de passe trop court](captures/lancement-t3/03b-premiere-connexion-mot-de-passe-trop-court-telephone.png)

![Lien expiré](captures/lancement-t3/04-lien-expire-telephone.png)

- **Clair** : un lien déjà utilisé ou expiré donne un message rassurant (« Pas
  d'inquiétude… ») et un bouton vers la connexion. Bon.

### 3.3 L'espace, premier écran (« Aujourd'hui »)

![Premier écran téléphone](captures/lancement-t3/10-aujourdhui-premier-ecran-telephone.png)

- **Clair** : « Bonjour FRANÇOIS », un mot d'accueil honnête (« Vous y suivrez
  pas à pas l'avancement de votre projet »), puis « Où en est votre projet ? —
  Votre projet va bientôt démarrer — Votre conseiller s'en occupe ». En trois
  secondes, le client comprend qu'il n'a rien à faire.
- **Gêne** : le prénom s'affiche en majuscules parce qu'il est saisi ainsi dans
  la fiche (« FRANÇOIS ») — à surveiller pour les vrais clients. Le bouton « Se
  déconnecter » occupe la place la plus visible de l'en-tête sur téléphone.
- **Données** : « va bientôt démarrer » vient de ce que le dossier n'est pas
  montré au client (case « Montrer au client »), alors que la mission est
  ouverte depuis le 10/12 et l'étape « Signature de la mission » en cours.

Sur ordinateur, le même contenu dans une colonne étroite (760 px) au centre d'un
écran de 1440 px :

![Premier écran ordinateur](captures/lancement-t3/10b-aujourdhui-premier-ecran-ordinateur.png)

### 3.4 Votre conseiller

![Carte du conseiller](captures/lancement-t3/12-aujourdhui-conseiller.png)

- **Clair** : photo, nom, « Votre conseiller Profero Invest », trois boutons
  larges (rendez-vous en or, appeler, WhatsApp), « rendez-vous par téléphone ».
  C'est la carte la plus réussie de l'espace.
- **Gêne** : le numéro s'affiche « 0687634856 », sans espaces : difficile à lire
  ou à recopier.

### 3.5 Votre recherche, biens, propositions

![Votre recherche](captures/lancement-t3/13-aujourdhui-recherche.png)
![Biens sélectionnés](captures/lancement-t3/14-aujourdhui-biens.png)
![Propositions](captures/lancement-t3/15-aujourdhui-propositions.png)

- **Données** : aucun critère rempli pour ce client (budget, zone, apport,
  stratégie, travaux, rendement : tous vides), aucun bien, aucune proposition.
- **Gêne (écran)** : « Votre conseiller sélectionne des biens pour vous… »
  laisse croire qu'une recherche est en cours, alors que pour ce client elle
  n'a pas commencé (étape « Recherche de biens » à venir, critères vides). La
  règle du projet : une absence ne doit pas ressembler à un résultat ni à un
  travail en cours.
- **Gêne (écran)** : trois cartes à la suite qui disent « plus tard ». Sur
  téléphone, c'est un écran entier de « rien ».

### 3.6 Messages

![Messages](captures/lancement-t3/16-aujourdhui-messages.png)

- **Clair** : l'engagement « Réponse sous 72 h ouvrées » est bien visible, la
  zone d'écriture est grande, le bouton est explicite.
- **Gêne** : la phrase « Sans adresse e-mail ni lien » est juste mais un peu
  sèche pour un premier contact. Aucun message d'accueil du conseiller : un fil
  vide est moins engageant qu'un premier mot de Matthieu (prévu à l'étape 4 du
  projet, « mot d'accueil du conseiller »).

### 3.7 Votre projet, Ce qui vous concerne

![Votre projet (vide)](captures/lancement-t3/17-aujourdhui-votre-projet.png)
![Ce qui vous concerne](captures/lancement-t3/18-aujourdhui-ce-qui-vous-concerne.png)

- **Gêne (écran)** : ces deux cartes répètent ce que « Où en est votre
  projet ? » a déjà dit tout en haut (« votre conseiller prépare votre
  dossier », « rien à faire »).
- **Données** : aucune prochaine action visible du client (le tableau de
  préparation indique « prochaine action et échéance : manque »).

### 3.8 Vos informations

![Vos informations](captures/lancement-t3/19-aujourdhui-vos-informations.png)

- **Clair** : 5 parties, un état par partie (« À compléter »), « des montants
  approximatifs suffisent », « votre conseiller relit avant d'intégrer ».
- **Gêne (écran), importante** : c'est le plus long bloc de l'espace (trois
  écrans de téléphone), il s'ouvre directement sur des listes déroulantes
  vides, et il contredit le haut de page (« Vous n'avez rien à faire »). Un
  client ne sait pas si on attend qu'il le remplisse maintenant. Le champ
  « Votre téléphone » est vide pour ce client (donnée manquante dans sa fiche).

### 3.9 Documents à nous transmettre, documents du conseiller, nouvelles

![Documents à transmettre](captures/lancement-t3/20-aujourdhui-documents-a-transmettre.png)
![Documents du conseiller](captures/lancement-t3/21-aujourdhui-documents-du-conseiller.png)
![Dernières nouvelles](captures/lancement-t3/22-aujourdhui-dernieres-nouvelles.png)

- **Clair** : « Une photo prise avec votre téléphone convient », « Seul votre
  conseiller peut les voir » : rassurant.
- **Données** : aucune pièce demandée (le tableau de préparation indique
  « pièces : manque »), aucun document partagé, aucune nouvelle. Rappel de la
  tâche 1 : les pièces notées dans l'onglet « Documents » d'une mission ne sont
  pas lues par l'espace client ; seules celles de la collecte de l'étude
  patrimoniale le sont.
- **Gêne (écran)** : encore trois cartes vides à la suite. « Les dernières
  nouvelles » et « Actualités immobilières » ont des noms proches pour des
  choses très différentes (nouvelles du dossier / actualité du marché).

### 3.10 Actualités immobilières

![Actualités](captures/lancement-t3/23-aujourdhui-actualites-debut.png)

- **Clair** : vrai contenu, utile, sourcé, avec « Ce que ça change pour un
  investisseur » quand on déplie l'article ; c'est aujourd'hui la seule raison
  de revenir dans l'espace.
- **Gêne** : la rubrique est tout en bas (après 8 écrans de téléphone), et les
  6 articles affichent chacun un long résumé en gras : près de 4 écrans de
  texte serré.

![Article déplié](captures/lancement-t3/24-aujourdhui-actualite-ouverte.png)

### 3.11 La page entière

Téléphone : 9,4 écrans de haut. Ordinateur : une seule colonne étroite, beaucoup
de vide sur les côtés.

![Page entière téléphone](captures/lancement-t3/00-aujourdhui-page-entiere-telephone.png)
![Page entière ordinateur](captures/lancement-t3/00b-aujourdhui-page-entiere-ordinateur.png)

### 3.12 Simulation « Dossier montré » (vraies données, case « Montrer au client » supposée cochée)

![Premier écran, dossier montré](captures/lancement-t3/30-dossier-montre-premier-ecran-telephone.png)
![Où en est, dossier montré](captures/lancement-t3/31-dossier-montre-ou-en-est.png)

- **Clair** : c'est là que l'espace prend tout son sens. « En ce moment :
  Signature de la mission — En cours depuis le 10/12/2026 », une phrase qui
  explique l'étape, « Prochaine étape : Collecte de vos informations ». En
  quelques secondes, le client sait où il en est.
- **Gêne** : on ne voit pas « où on en est sur l'ensemble » (étape 1 sur 11) :
  la liste complète des étapes n'arrive que bien plus bas, dans « Votre
  projet ».

![Étapes du projet](captures/lancement-t3/32-dossier-montre-votre-projet-etapes.png)

- **Clair** : 11 étapes lisibles, « En cours » / « À venir ».
- **Gêne** : 11 pavés identiques couleur crème, sans repère de progression ;
  « Lettre de mission : en préparation » est noyé dans une ligne grise.

Sur ordinateur :

![Premier écran ordinateur, dossier montré](captures/lancement-t3/30b-dossier-montre-premier-ecran-ordinateur.png)

Page entière (10,5 écrans de téléphone) :
![Page entière, dossier montré](captures/lancement-t3/33-dossier-montre-page-entiere-telephone.png)

---

## 4. Ce qui vient des données, ce qui vient de l'écran

| Ce que voit FRANÇOIS TEST | Cause | Lien avec le tableau « Préparation du lancement » |
|---|---|---|
| « Votre projet va bientôt démarrer », aucune étape | Données : dossier non montré au client | « Dossier montré » : manque |
| « Vos critères seront précisés avec votre conseiller » | Données : aucun critère rempli | « Critères » : manque |
| « Rien à faire de votre côté », aucune échéance | Données : aucune prochaine action visible du client | « Prochaine action et échéance » : manque |
| « Votre conseiller ne vous a pas demandé de document » | Données : aucune pièce demandée dans la collecte | « Pièces » : manque |
| Pas de bien, pas de proposition | Normal à ce stade (recherche à venir) | « Biens » : pas encore attendu |
| Champ téléphone vide | Données : téléphone absent de la fiche | (non contrôlé par le tableau) |
| Pas de message, pas de document partagé, pas de nouvelle | Normal pour un client qui démarre | — |
| Neuf cartes « vides » empilées, page de 9 à 10 écrans | **Écran** | — |
| « Rien à faire » en haut / formulaire à remplir plus bas | **Écran** | — |
| « Votre conseiller sélectionne des biens… » alors que rien n'a commencé | **Écran** | — |
| Numéro non espacé, colonne étroite sur ordinateur, actualités tout en bas | **Écran** | — |

Lecture : remplir la fiche de FRANÇOIS TEST (4 manques) changerait déjà
beaucoup l'accueil, mais ne suffirait pas : même pour un client « prêt »,
la moitié des rubriques reste vide au début de l'accompagnement. C'est l'écran
qui doit le gérer.

---

## 5. Améliorations proposées, classées

Effort : petit (moins d'une demi-journée), moyen (une tâche), gros (plusieurs
tâches). « Arrêt » = touche aux droits d'accès ou à la base, donc demande l'accord
de Matthieu avant application.

### Indispensable avant lancement

| N° | Ce que voit le client aujourd'hui | Ce qu'on propose | Effort | Droits / base |
|---|---|---|---|---|
| I1 | 13 rubriques dans un ordre fixe ; jusqu'à 9 cartes « pas encore » empilées ; page de 9 à 10 écrans | Montrer d'abord ce qui a du contenu ; regrouper les rubriques vides dans un seul bloc court « Bientôt dans votre espace » (une ligne par rubrique, dépliable) ; plus de doublon entre « Où en est », « Votre projet » et « Ce qui vous concerne » | moyen | non |
| I2 | « Vous n'avez rien à faire » puis un long formulaire « 0 partie sur 5 » ouvert | Replier « Vos informations » par défaut et lui donner une phrase qui suit l'étape : facultatif tant que la collecte n'a pas commencé (« Vous pourrez compléter… quand votre conseiller vous le proposera »), mis en avant quand elle commence | petit | non |
| I3 | « Votre conseiller sélectionne des biens pour vous… » alors que la recherche n'a pas commencé | Texte d'attente qui suit l'étape réelle : « La recherche de biens commencera après la définition de votre stratégie » ; « sélectionne… » seulement pendant l'étape Recherche | petit | non (l'étape est déjà lue par l'écran) |
| I4 | « Ajouter à l'écran d'accueil » donne une icône « Profero Planning » qui risque d'ouvrir la connexion du bureau | Nom et point d'entrée propres à l'espace client (« Profero Invest », ouverture sur `/espace-client`) ; à vérifier sur un vrai iPhone et un vrai Android avant d'en parler aux clients | moyen | non |
| I5 | Données : dossier non montré, critères, action, pièces manquants | Pas de travail d'écran : c'est la fiche à compléter par le conseiller (tableau « Préparation du lancement ») avant toute invitation | — | — |

### Utile

| N° | Ce que voit le client aujourd'hui | Ce qu'on propose | Effort | Droits / base |
|---|---|---|---|---|
| U1 | L'étape en cours en haut, la liste des 11 étapes 6 écrans plus bas | **Frise d'avancement** dans « Où en est votre projet ? » : « Étape 1 sur 11 », barre de progression, étapes faites / en cours / à venir en une ligne ; la liste détaillée reste plus bas. Jugée utile sur pièces : l'écran actuel ne montre pas la progression d'ensemble | moyen | non |
| U2 | Après le mot de passe, arrivée directe sur la page | **Première connexion guidée**, courte : un écran « Bienvenue, Matthieu Fumoleau est votre conseiller » (photo), ce que le client trouvera ici en 3 points, et l'invitation à ajouter l'espace à l'écran d'accueil. Une seule fois (mémorisé sur le téléphone, rien en base) | moyen | non |
| U3 | « Mot de passe oublié ? Écrivez à votre conseiller », sans contact | Sur la page de connexion, un moyen de contact Profero (téléphone ou adresse générique) ; un vrai « mot de passe oublié » qui envoie un lien serait mieux mais c'est un e-mail aux clients (à traiter avec l'étape 4) | petit (contact) / moyen (lien) | lien : e-mail client, arrêt au premier envoi |
| U4 | Fil de messages vide | Le mot d'accueil du conseiller en premier message (déjà prévu à l'étape 4 du projet) | moyen | écrit un message en base : à voir avec l'étape 4 |
| U5 | Actualités tout en bas, 6 longs résumés | Remonter un aperçu « Les actualités de la semaine » (2 ou 3 titres) plus haut ; résumés raccourcis, la suite au clic | petit | non |
| U6 | Numéro « 0687634856 » | « 06 87 63 48 56 » | petit | non |
| U7 | « Les dernières nouvelles » et « Actualités immobilières » | Renommer « Les nouvelles de votre dossier » | petit | non |

### Confort

| N° | Ce que voit le client aujourd'hui | Ce qu'on propose | Effort | Droits / base |
|---|---|---|---|---|
| C1 | Sur ordinateur, une colonne de 760 px au centre d'un écran de 1440 px | Deux colonnes au-delà de 1100 px : avancement et propositions à gauche, conseiller et recherche à droite | moyen | non |
| C2 | Gros bouton « Se déconnecter » en haut à droite sur téléphone | Le déplacer en bas de page (ou dans un petit menu) | petit | non |
| C3 | Pas de bouton pour voir le mot de passe tapé | Bouton « afficher » sur les champs mot de passe | petit | non |
| C4 | Prénom affiché tel que saisi (« FRANÇOIS ») | Mettre en forme le prénom à l'affichage (« François ») | petit | non |
| C5 | Le client doit revenir de lui-même pour voir une nouveauté | **Notifications de nouveauté** : sur pièces, pas prioritaire tant que l'espace a peu de contenu ; un récapitulatif hebdomadaire existe déjà (coupé, décision de Matthieu). Une pastille « Nouveau » sur les rubriques changées depuis la dernière visite suffirait au début | moyen | pastille : non ; notification par e-mail ou sur le téléphone : arrêt (e-mails clients) |

Idées du fichier projet, jugées sur pièces :
- première connexion guidée → retenue en « utile » (U2), courte ;
- frise d'avancement → retenue en « utile » (U1), c'est le manque le plus net
  quand le dossier est montré ;
- états vides plus parlants → retenue en « indispensable » (I1, I2, I3), c'est
  le premier problème constaté ;
- raccourci « Ajouter à l'écran d'accueil » → **à corriger avant d'en parler**
  (I4), puis à proposer dans la première connexion (U2) ;
- notifications de nouveauté → « confort » (C5) : peu utile tant que les
  rubriques sont vides.

Aucune de ces améliorations ne demande de modifier les droits d'accès ni de
migration de base, sauf ce qui envoie un e-mail à un client (U3 lien, C5
notification par e-mail) ou écrit un message (U4), à traiter avec l'étape 4.
