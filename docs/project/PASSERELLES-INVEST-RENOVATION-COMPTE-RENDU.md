# Passerelles Invest ↔ Rénovation — compte rendu

Projet mené avec points d'arrêt (cahier du 09/12/2026) : un lot = une demande de
fusion, aucune fusion sans le feu vert de François.

| Lot | Contenu | Statut |
|---|---|---|
| 0 | État des lieux en lecture seule | terminé, validé le 09/12/2026 |
| 1 | Une même personne des deux côtés | migration appliquée, mise en ligne en cours (accord de François du 09/12/2026) |
| 2 | Transmission d'un bien à la Rénovation | à faire |
| 3 | L'Invest suit les travaux | à faire |
| 4 | Budget Invest, devis et coût réel | à faire |

---

## Lot 0 — état des lieux (09/12/2026)

Rien n'a été écrit dans l'application ni dans la base : uniquement de la lecture
du code et des requêtes de consultation. **Tous les chiffres et noms ci-dessous
viennent de requêtes sur la vraie base du 09/12/2026.**

### En bref

1. Le cas **Montiliers est plus avancé que prévu** : l'opération Rénovation
   « Montilliers » (même adresse, 15 rue de l'École, 49310) a déjà **4 logements
   en travaux**, pour le client Rénovation **CHAIL'INVEST** (société). Côté
   Invest, le bien est toujours « En cours d'acquisition » et l'investisseur
   Marius Chaillou n'y est qu'en « intéressé ». Les statuts Invest sont donc en
   retard sur la réalité.
2. **Le montant « devis signé » n'existe pas comme chiffre unique** dans
   l'application : il y a trois façons de le calculer selon les écrans. Il faut
   choisir laquelle l'Invest affichera (question Q8).
3. **La date de fin prévue d'un chantier n'est enregistrée nulle part** : elle
   est recalculée à chaque ouverture du planning. La montrer côté Invest
   demande une décision (question Q9).
4. **Les notifications Rénovation ne savent viser qu'un rôle**, pas une personne
   précise. Prévenir « le chargé d'affaires de l'opération » demande d'ajouter
   cette possibilité au service d'envoi (lot 2).
5. **Les conseillers Invest sont écrits en texte libre** sur les biens
   (« Matthieu », « Matthieu Fumoleau », « TOM », « Tom Fourmond »…) et 55 biens
   sur 119 n'en ont pas. Une notification « au conseiller du bien » ne partira
   donc pas toujours.
6. Une opération **sans chantier s'affiche déjà correctement** : pas besoin de
   créer un chantier « fictif ».

### 1. Statuts du bien : qui les modifie

Le statut d'un bien change à quatre endroits :

| Où | Ce qui se passe |
|---|---|
| Fiche du bien → « Modifier » | Seul choix manuel du statut, dans une liste de 12 statuts |
| Mode visite terrain (enregistrement de la visite) | Le statut est proposé d'après la conclusion : « Offre à faire », « Abandonné », « À relancer » ou « Visité » |
| Tableau de bord Invest, décision rapide sur un bien | Écrit des statuts **absents de la liste officielle** : « Archivé », « À visiter », « Proposé à client », « À matcher », « À trier » |
| Sourcing (nouveau bien) | Crée le bien en « À analyser » |

Aucun automatisme en base ne change le statut. La liste officielle compte en
réalité **12 statuts** (dont « Agent contacté », « À relancer », « Proposé à un
client »), pas les 9 de la partie A1. Aujourd'hui : 89 « À analyser »,
8 « Visité », 5 « En cours d'acquisition », 5 « Abandonné », 4 « Offre refusée »,
3 « Offre à faire », 2 « Visite programmée », 1 « Offre acceptée »,
1 « Offre envoyée », 1 « À relancer ».

**Où brancher le bouton sans dupliquer la règle.** Il n'existe pas de liste des
statuts partagée : chaque écran a la sienne. La règle « le bien est en Offre
acceptée ou En cours d'acquisition » sera écrite une seule fois, dans le module
de calcul pur qui sait déjà lire les statuts du bien (`actionBien.mjs`), et la
fiche du bien l'interrogera. Même chose pour « le bien est abandonné ou l'offre
refusée » (lot 2, Q3).

### 2. Une opération sans chantier

**Elle s'affiche correctement**, c'est déjà prévu dans Opérations :
- elle a le statut « Sans chantier » et apparaît dans un onglet dédié
  « Sans chantier » (toujours visible), avec son compteur ;
- sa carte indique « 0 logement », un avancement « non calculable », un vendu
  et une marge « — » ;
- sa fiche affiche « Aucun chantier dans cette opération » et l'onglet
  « Client et chargé d'affaires » reste accessible ;
- ce cas est déjà couvert par deux scripts de vérification.

Non vérifié : les autres écrans qui listent les opérations (planning, chemin de
fer). Ils seront contrôlés au lot 2.

**Proposition : créer l'opération seule, sans chantier.** Le chantier naîtra
normalement au chiffrage, comme aujourd'hui. Créer un chantier « À l'étude »
d'avance ajouterait un faux chantier dans les compteurs et le Bilan. → **Q7**.

Aujourd'hui, aucune des 39 opérations n'est vide.

### 3. Devis signé, facturé, réglé d'un chantier

- **Facturé et encaissé : un service unique existe.** C'est celui du bandeau
  « Facturé / Encaissé / Reste à facturer » de la fiche chantier et de l'onglet
  Facturation de l'opération (`facturationOperation.mjs`, par logement et par
  opération). Il réunit les factures saisies à la main et celles de ProGBat.
  L'Invest lira ces chiffres là.
- **Devis signé : pas de chiffre unique.** L'application ne garde pas le
  montant du devis signé. L'étape « devis signé » du cycle de vie ne garde
  qu'une date. Le « vendu » est recalculé depuis le phasage, de trois façons :
  1. somme des ouvrages du phasage (le « Vendu HT » de la fiche chantier) ;
  2. montant de référence de facturation (somme des ouvrages, sauf si un
     montant de référence a été saisi) : c'est la base du « Reste à
     facturer » ;
  3. le Bilan Semaine prend d'abord le prix saisi dans le plan de travaux, puis
     la somme des ouvrages (ordre inverse).

  ProGBat garde aussi le total de l'affaire, attaché aux factures.

  **Proposition : afficher côté Invest le montant de référence de facturation
  (n° 2)**, celui qui va avec « Facturé » et « Reste à facturer » sur le même
  écran Rénovation. Un chantier encore « À l'étude » afficherait « devis non
  signé », pas 0 €. → **Q8**.
- **Coût réel** : ce n'est pas un champ unique. C'est la somme main-d'œuvre +
  matériaux + frais généraux calculée par le module financier du chantier
  (`chantierFinance`). Ce calcul a besoin des pointages et des achats du
  chantier, donc de beaucoup de données à charger. À regarder de près au lot 4.

À noter en passant (rien à faire dans ce projet) : le « % facturé » des États
financiers est calculé autrement que le bandeau Facturation. Deux écrans
Rénovation peuvent donc déjà afficher des chiffres différents.

### 4. Date de fin prévue d'un chantier

- Elle est calculée par le module de fin prévisionnelle, à partir d'une
  simulation complète du planning (toutes équipes, tous chantiers). Ce module
  est déjà pur.
- Quand on ne peut pas la calculer, il affiche « Au-delà de l'horizon »
  (« pas avant le … · N h encore à placer »), ou « aucun travail restant au
  planning : fin non calculable ».
- **Elle n'est enregistrée nulle part** : il faut relancer la simulation à
  chaque affichage, ce qui demande de charger tout le planning. On la retrouve
  seulement dans les archives du Bilan Semaine.

**Proposition** : au lot 3, l'Invest affiche la fin prévue de la **dernière
archive du Bilan Semaine**, datée (« fin prévue au bilan du 07/12 : … »), avec
« au-delà de l'horizon » ou « pas encore calculée » quand c'est le cas. On ne
lance aucune simulation depuis l'Invest. → **Q9**.

**Avancement** : il existe un calcul unique par chantier (pondéré par le prix
des ouvrages) et un par opération (pondéré par le vendu). Les deux affichent
« non calculable » sans phasage.

### 5. Notifications

**Rénovation** (cloche et téléphone) :
- l'envoi passe par un service unique, qui gère les plages de silence
  (20 h – 7 h et le week-end par défaut), le regroupement et l'interrupteur
  général des notifications ;
- **limite : ce service ne vise qu'un rôle** (« tous les conducteurs »…), pas
  une personne précise. Au lot 2, il faudra lui ajouter l'envoi à une personne
  nommée (le chargé d'affaires, ou le responsable des transmissions) ;
- chaque type de notification doit être déclaré en base, donc une petite
  migration additive au lot 2 ;
- seuls les utilisateurs qui ont la branche Rénovation peuvent recevoir.

**Invest** (cloche Invest) :
- une fonction existe déjà pour créer une notification, à partir du **nom** du
  destinataire (elle retrouve l'utilisateur d'après son nom) ;
- **les notifications Invest ne partent pas encore sur téléphone** : seulement
  dans la cloche.

**Destinataire « conseiller du bien »** :
- le conseiller est saisi en texte libre sur le bien. Aujourd'hui :
  « Tom Fourmond » (45 biens), « Matthieu Fumoleau » (10), « Matthieu » (5),
  « Benjamin Suaudeau » (3), « TOM » (1), et **personne sur 55 biens** ;
- quand le nom ne correspond à aucun utilisateur, la notification ne sera pas
  envoyée. Le bloc du bien affichera alors « notification sans destinataire :
  conseiller non renseigné » ;
- **proposition** : si le bien n'a pas de conseiller, utiliser le conseiller
  de l'acquéreur. → **Q10**.

### 6. Rôles et accès

- **Les 4 personnes qui ont les deux branches sont admin** : Camille Landais,
  François Huet, Loris Bessonneau, Matthieu Fumoleau.
- Tom Fourmond et Benjamin Suaudeau (commerciaux) n'ont que l'Invest.
  Maëlie Bessonneau (agent EDL) n'a que l'Invest. La comptable et les ouvriers
  n'ont que la Rénovation.
- **Pages Invest d'après la configuration en base** :
  - Stock de biens et CRM : admin, direction, commercial, conseiller ;
  - **Finance Invest : admin et direction seulement**.

  Conséquence : la page Finance Invest du lot 4 ne serait pas vue par Tom ni
  par Benjamin. → **Q11**.
- **Chargé d'affaires** : il est enregistré sur l'opération et sur chaque
  chantier (celui du chantier prime). Aujourd'hui 25 opérations ont
  Loris Bessonneau, **14 n'en ont aucun**. Aucun utilisateur actif n'a le rôle
  « Chargé d'affaires » (le rôle existe mais n'est attribué à personne).
- **Réglages** : les Réglages Invest n'ont pas d'interrupteur de
  fonctionnalité, seulement utilisateurs, accès et apparence. Les Réglages
  Rénovation en ont déjà (exemple : relances du cycle de vie).
  **Proposition** : l'interrupteur « Passerelles Invest ↔ Rénovation » et le
  choix du « Responsable des transmissions Invest » vont dans les Réglages
  Rénovation, réservés à l'admin. Ils sont enregistrés comme les autres
  réglages, désactivés par défaut.

### 7. Données existantes à rattacher (liste seulement, rien n'est écrit)

**Personnes présentes des deux côtés** (même e-mail) :

| Client Invest | Client Rénovation | Opérations Rénovation de ce client |
|---|---|---|
| Jules LANDAIS | Jules LANDAIS (particulier) | Communs (Belligné) |
| Fabien NORNIELLA | MAISON MONTAIGNE (société) | 7 opérations (Chalonnes, Ferdinand Vest, Saint Blaise…) |
| Raphaël SANYAS | SCI LM MOYA (société) | aucune |

**Probables, non détectés par l'e-mail** (à confirmer par François) :

| Client Invest | Client Rénovation probable | Indice |
|---|---|---|
| Marius CHAILLOU | CHAIL'INVEST (société) | E-mail Invest « sarlchailhome@… » ; CHAIL'INVEST est le client de l'opération Montilliers ; Chaillou est la seule proposition du bien de Montiliers |
| Arthur FOURMOND | aucun client Rénovation au nom d'Arthur | L'opération « Arthur » (Segré, 3 logements terminés) n'a pas de client. Le client Bruno FOURMOND est rattaché à l'opération « Fourmond » |
| Loris Bessonneau (client Invest) | — | C'est aussi le chargé d'affaires Rénovation. Il est proposé sur le bien de Challain-la-Potherie |

Le client Rénovation **PROFERO INVEST** (société) porte 5 opérations, dont
Aristide Briand à Sablé et Laverie : des projets du groupe, sans investisseur
Invest à relier.

**Biens et opérations** :

| Bien Invest | Statut | Opération Rénovation probable |
|---|---|---|
| Montiliers, 15 rue de l'École | En cours d'acquisition | **Montilliers**, même adresse, 4 logements en cours + 1 devis complémentaire **sans statut** |
| Baugé, 19 place du Marché | En cours d'acquisition | aucune |
| Challain-la-Potherie, 16 rue de la Fontaine | En cours d'acquisition | aucune |
| Les Rairies, 27 rue Charles de Gaulle | En cours d'acquisition | aucune |
| Pouancé, 1 place Duguesclin | En cours d'acquisition | aucune |
| Châteauneuf-sur-Sarthe, 15 rue Nationale | Offre acceptée | aucune |

**Acquéreur pré-sélectionnable** (une seule proposition « offre en cours ») :
- Baugé : MAËLYS et LUCAS ;
- Châteauneuf : LÉO et LÉA ;
- Pouancé : Thibault MARTIN.

Pour Challain (Loris Bessonneau, « proposé »), Les Rairies (Raphaël Sanyas,
« intéressé ») et Montiliers (Marius Chaillou, « intéressé »), l'acquéreur
devra être choisi à la main.

### 8. Ce qui contredit ou complète la partie A1

1. **Comptes** : 39 opérations (et non 38), 79 chantiers (et non 77).
   Répartition : 32 « À l'étude », 10 « Planifié », 19 « En cours »,
   17 « Terminé », **aucun « Perdu »**, et **1 sans statut**
   (« MONTILLERS (DEVIS COMPLÉMENTAIRE) »).
2. **Statuts du bien** : 12 statuts officiels, plus 5 statuts « hors liste »
   que le tableau de bord peut écrire (voir § 1).
3. **Montiliers** : les travaux ont déjà commencé (voir § 7). Le cas de test
   n° 5 reste valable : rattacher le bien à l'opération existante sans toucher
   aux chantiers. Mais l'opération est en cours, pas à venir.
4. **Couples enregistrés comme un seul client Invest** : « MAËLYS et LUCAS »,
   « LÉO et LÉA », « ALEX et DELPHINE » ont un nom sans prénom. La fiche client
   Rénovation exige un nom ET un prénom pour un particulier. Le pré-remplissage
   « en son nom » laissera donc le prénom à saisir. Ce sera visible, pas
   deviné.
5. **Fiche client Rénovation** : les champs obligatoires sont nom, prénom,
   adresse, code postal, ville, pays, e-mail et téléphone pour un particulier.
   Pour une société : raison sociale et nom du contact à la place du nom et du
   prénom. Ces règles sont déjà partagées (une seule liste) et seront réutilisées
   telles quelles. La **recherche de ressemblances n'existe aujourd'hui que
   face à ProGBat**, pas face aux autres fiches clients Rénovation. Le lot 1
   l'ajoute.
6. **Prospects Invest : il n'existe pas de règle d'attribution automatique.**
   Le responsable est le créateur. Sans responsable, le prospect va dans la
   colonne « À attribuer » du tableau par conseiller. **Proposition** : un
   prospect créé par « Proposer à Invest » arrive sans responsable, donc
   « À attribuer », avec la source « Client Rénovation ». → **Q12**.
7. **Date « offre acceptée »** : elle n'est pas enregistrée sur le bien,
   seulement dans le suivi d'acquisition, qui est vide. Sur la fiche de
   passation, elle s'affichera donc « non renseignée » pour tous les biens
   actuels.
8. **Onglet Travaux d'un dossier** : le nom du chantier tapé à la main est
   rangé dans le suivi du dossier, pas dans le suivi d'acquisition. Il sera
   conservé et affiché en « ancienne saisie » comme prévu.

---

## Lot 1 — une même personne des deux côtés (09/12/2026)

**Statut : en attente de François.** Le code est prêt dans une demande de
fusion, **non fusionnée**. La migration (une colonne) est écrite mais **pas
appliquée** sur la base. Tant que l'interrupteur des Réglages est coupé (c'est
le cas par défaut), l'application se comporte exactement comme avant.

### Ce qui change, une fois l'interrupteur ouvert

**Administrateurs (Réglages Rénovation)** : nouvel onglet Outils →
« Passerelles Invest ». Un interrupteur à **trois positions** (décision Q6) :
- « Coupé » (par défaut) : aucun bouton, aucun bloc, aucune lecture du lien
  Invest, pour personne ;
- « Admins seulement (tests) » : seuls les administrateurs (rôle admin de
  leur profil) voient les nouveautés décrites ci-dessous ; pour tous les
  autres, l'application reste comme avant ;
- « Tout le monde » : chacun voit ce que ses accès lui permettent (tableau
  « Qui voit quoi »). Les liens
déjà posés restent enregistrés, simplement plus affichés. Le « responsable des
transmissions » (lot 2) est déjà prévu dans le réglage, sans écran pour
l'instant.

**Conseillers et commerciaux Invest (fiche client du CRM, Vue d'ensemble)** :
nouveau bloc « Rénovation » :
- la liste des clients Rénovation liés (la personne elle-même, sa ou ses
  sociétés), avec leurs opérations, le statut de chaque opération et de
  chaque chantier, tels qu'ils s'affichent dans la Rénovation (mêmes
  libellés, mêmes couleurs). Lecture seule ;
- « Créer le client Rénovation » : choix « En son nom » ou « Via une
  société ». L'application montre d'abord les fiches Rénovation qui
  ressemblent (même e-mail, même téléphone, même nom) : « C'est lui, lier »
  ou « Créer une nouvelle fiche ». La nouvelle fiche s'ouvre dans le
  formulaire client Rénovation habituel, avec les mêmes champs obligatoires :
  - en son nom : nom, prénom, e-mail et téléphone repris. Pour un couple
    enregistré sans prénom (« LÉO et LÉA »), le prénom reste vide et le
    formulaire le réclame : rien n'est deviné ;
  - via une société : raison sociale et adresse à saisir, nom du contact,
    e-mail et téléphone repris ;
  - l'adresse de facturation n'existe pas côté Invest : elle est toujours à
    saisir ;
- « Lier un client Rénovation existant » : recherche par nom, société,
  e-mail, téléphone ou ville, puis « Lier » ;
- « Délier » sur chaque fiche liée, après confirmation. La fiche
  Rénovation n'est ni modifiée ni supprimée, seul le lien disparaît ;
- une fiche Rénovation déjà liée à un **autre** investisseur n'est jamais
  re-liée d'office : il faut d'abord la délier depuis la fiche de cet
  investisseur.

**Bureau Rénovation (fiche client, « Modifier la fiche »)** :
- fiche liée : « Investisseur suivi par [conseiller] » et un lien « Ouvrir la
  fiche Invest » (nouvel onglet). Pour qui n'a pas accès aux pages Invest
  (la comptable par exemple), simplement « Investisseur suivi par Profero
  Invest », sans lien et sans message d'erreur ;
- fiche non liée : bouton « Proposer à Invest », visible seulement pour qui
  peut créer un prospect Invest (pages Prospection ou CRM ; aujourd'hui les
  4 administrateurs qui ont les deux branches). Il vérifie d'abord que la
  personne n'existe pas déjà dans Prospection ou le CRM (même e-mail ou
  téléphone : création refusée ; même nom seulement : « Créer quand même »
  proposé), puis crée un prospect **sans conseiller**, qui arrive dans la
  colonne « À attribuer » de Prospection, avec la nouvelle source « Client
  Rénovation ». La fiche Rénovation d'origine est mémorisée dans le prospect
  (sans nouvelle colonne) : la même fiche ne peut pas être proposée deux
  fois.

**Ouvriers** : rien ne change.

### Qui voit quoi

Tableau valable en position « Tout le monde ». En position « Admins
seulement (tests) », seule la ligne Admin s'applique : tous les autres ne
voient rien de changé.

| Qui | Réglage | Bloc « Rénovation » (fiche Invest) | Mention sur la fiche Rénovation | « Proposer à Invest » |
|---|---|---|---|---|
| Admin (Camille, François, Loris, Matthieu) | oui | oui | oui, avec le conseiller et le lien | oui |
| Commerciaux Invest (Tom, Benjamin), conseillers, direction Invest | non | oui | — (pas d'accès à la fiche Rénovation) | — |
| Bureau Rénovation sans Invest (comptable, conducteurs) | non | — | oui, « suivi par Profero Invest » | non (masqué) |
| Ouvriers | non | non | non | non |

Les droits n'ont pas été modifiés : aucune policy, aucune fonction de base,
aucun rôle, `src/access.js` inchangé. Vérifié sur la base le 09/12/2026 :
- la fiche client Rénovation est lisible et modifiable par tout collaborateur
  qui n'est pas ouvrier (commerciaux Invest compris) ;
- les opérations et chantiers sont lisibles par les mêmes ;
- le réglage (`planning_config`) est lisible par tous les non-ouvriers :
  les commerciaux Invest-seuls lisent donc l'interrupteur ; la liste blanche
  ne concerne que les ouvriers et les visiteurs non connectés ;
- la création d'un prospect Invest est réservée aux pages Prospection ou
  CRM : le bouton pose exactement cette question à la fonction de base
  existante (`invest_peut_voir`) ;
- les clients Invest ne sont lisibles que par les utilisateurs qui ont des
  pages Invest : d'où la mention simple pour les autres.

### Migration (appliquée le 09/12/2026)

`supabase/migrations/20261209144601_passerelles_clients_invest.sql` :
- **crée** une colonne facultative sur la fiche client Rénovation : le client
  Invest correspondant. Vide pour toutes les fiches existantes. Si un client
  Invest est supprimé, le lien est simplement effacé (la fiche Rénovation
  reste) ;
- **crée** un index sur cette colonne ;
- ne crée aucune table, ne modifie aucune donnée, aucune policy, aucune
  fonction, aucun droit.

Vérifié avant : la colonne et l'index n'existent pas sur la base ; aucune
table nouvelle, donc pas de policy `profero_collaborateurs_seulement` à
poser (la colonne est couverte par celles de la table clients). Retour en
arrière : `sql/202612_passerelles_clients_invest_rollback.sql` (retire la
colonne, donc les liens posés ; le plus simple reste de couper
l'interrupteur).

**Ordre conseillé** : appliquer la migration, puis passer l'interrupteur sur
« Admins seulement (tests) », puis « Tout le monde ». Ouvert sans la migration, rien ne casse : le bloc affiche « Liens Rénovation
illisibles » et la fiche Rénovation « Lien Invest illisible ».

### Reprise des données

Aucune liaison automatique. À lier à la main par François, avec le bouton,
une fois l'interrupteur ouvert (liste du lot 0, § 7) :

| Client Invest | Client Rénovation | Indice |
|---|---|---|
| Jules LANDAIS | Jules LANDAIS (particulier) | même e-mail |
| Fabien NORNIELLA | MAISON MONTAIGNE (société) | même e-mail |
| Raphaël SANYAS | SCI LM MOYA (société) | même e-mail |
| Marius CHAILLOU | CHAIL'INVEST (société) | probable, à confirmer |

### Plan de test du lot 1

1. **Interrupteur coupé (par défaut) : pages identiques.** Fiche client du CRM
   Invest : pas de bloc « Rénovation ». Fiche client Rénovation (« Modifier
   la fiche ») : ni mention Invest, ni « Proposer à Invest ». Création d'un
   client Rénovation (Chiffrage, Opérations) : inchangée.
2. Migration appliquée, interrupteur sur « Admins seulement (tests) »
   (Réglages → Outils → Passerelles Invest). **Connecté comme un commercial
   Invest (Tom ou Benjamin)** : la fiche client du CRM n'a pas de bloc
   « Rénovation ». Connecté comme la comptable : la fiche client Rénovation
   n'a ni mention Invest ni bouton. Connecté comme admin : tout apparaît. Les
   étapes 3 à 13 se font en admin dans cette position ; l'étape 11 demande la
   position « Tout le monde ».
3. Fiche Invest de **Jules LANDAIS** → « Lier un client Rénovation
   existant » → chercher « Landais » → « Lier ». Le bloc montre la fiche et
   l'opération « Communs (Belligné) » avec le statut de ses chantiers.
4. Fiche Invest de **Fabien NORNIELLA** → lier **MAISON MONTAIGNE** : ses
   7 opérations apparaissent.
5. Fiche Invest de **Raphaël SANYAS** → lier **SCI LM MOYA** : « Aucune
   opération Rénovation pour cette fiche ».
6. Fiche Invest de **Marius CHAILLOU** → si François confirme, lier
   **CHAIL'INVEST** : l'opération « Montilliers » apparaît.
7. Sur un client Invest sans fiche Rénovation : « Créer le client
   Rénovation » → « En son nom » : la liste des ressemblances s'affiche
   (ou « aucun client ne ressemble ») ; « Créer une nouvelle fiche » ouvre le
   formulaire pré-rempli ; enregistrer refuse tant que l'adresse manque ;
   après enregistrement, la fiche apparaît dans le bloc.
8. Même chose « Via une société » : raison sociale vide à saisir, contact
   pré-rempli.
9. Un couple sans prénom (« LÉO et LÉA ») : « En son nom » laisse le prénom
   vide et le formulaire le réclame.
10. Fiche Rénovation de Jules LANDAIS (« Modifier la fiche ») : « Investisseur
    suivi par … » et « Ouvrir la fiche Invest ».
11. Connecté comme la comptable : même fiche → « Investisseur suivi par
    Profero Invest », sans erreur, sans bouton.
12. Fiche Rénovation non liée → « Proposer à Invest » → prospect créé dans
    Prospection, colonne « À attribuer », source « Client Rénovation ». Un
    second clic sur la même fiche est refusé (« déjà proposée »).
13. « Délier » : confirmation, le lien disparaît, la fiche Rénovation reste.
14. Repasser sur « Coupé » : tout disparaît pour tout le monde, les liens
    restent en base.

---

## Questions pour François

**Réponses de François du 09/12/2026 (voir le journal) : propositions retenues
pour Q1 à Q7 et Q10 à Q12. Q8 modifiée : un devis est signé dès que l'étape
« Devis signé » du cycle de vie est validée ; montant affiché = montant de
référence de facturation. Q9 : pas de date de fin prévue côté Invest pour
l'instant.** Tableau d'origine conservé ci-dessous pour mémoire :

| # | Question | Ma proposition |
|---|---|---|
| Q7 | Une transmission crée-t-elle l'opération **seule**, sans chantier ? | Oui, l'écran le gère déjà (onglet « Sans chantier ») |
| Q8 | Quel « devis signé » affiche l'Invest ? | Le montant de référence de facturation, celui qui va avec « Facturé » et « Reste à facturer » |
| Q9 | D'où vient la « fin prévue » côté Invest ? | De la dernière archive du Bilan Semaine, datée. Sinon « pas encore calculée » |
| Q10 | Bien sans conseiller : à qui va la notification Invest ? | Au conseiller de l'acquéreur. À défaut, message visible « sans destinataire » |
| Q11 | La page Finance Invest (lot 4) doit-elle être vue par les commerciaux (Tom, Benjamin) ? | Non, admin et direction comme aujourd'hui. Les trois chiffres restent visibles sur la fiche du bien pour tous |
| Q12 | « Proposer à Invest » : à qui est attribué le prospect ? | À personne : colonne « À attribuer » |

Réponse possible en une ligne, par exemple : « OK pour toutes les propositions »
ou « OK sauf Q11 : oui pour les commerciaux ».

## Journal des décisions

| Date | Décision | Retour en arrière |
|---|---|---|
| 09/12/2026 | Lot 0 rendu, arrêt en attente de François | — |
| 09/12/2026 | Réponse de François : « OK pour tout sauf Q8 ; Q9 : ne pas se baser dessus pour l'instant ». Q1 à Q7 et Q10 à Q12 : propositions retenues | — |
| 09/12/2026 | Q8 : un devis est **signé** dès que l'étape « Devis signé » du cycle de vie est validée (import du devis signé). Avant, l'Invest affiche « devis non signé ». Reste à confirmer le **montant** affiché (aucun montant n'est enregistré à l'import, seulement la date) | Règle isolée dans le module de lecture du lot 3 |
| 09/12/2026 | Q9 : **pas de date de fin prévue côté Invest** pour l'instant. Retiré du lot 3 ; seul le statut des chantiers indique où en sont les travaux | À rouvrir plus tard |
| 09/12/2026 | François demande dans quel cas « Proposer à Invest » servirait. Explication donnée. Réponse : **on garde** le bouton au lot 1 | — |
| 09/12/2026 | Q8, montant : **montant de référence de facturation**, affiché seulement une fois l'étape « Devis signé » validée. Lot 1 lancé | — |
| 09/12/2026 | Lot 1 : tout passe par un interrupteur des Réglages Rénovation (onglet Outils → « Passerelles Invest »), coupé par défaut | Couper l'interrupteur |
| 09/12/2026 | Lot 1 : le lien est une colonne facultative de la fiche client Rénovation (plusieurs fiches pour un même investisseur), écrite seulement par le module des fiches clients | Couper l'interrupteur ; sinon script de retour en arrière (retire la colonne) |
| 09/12/2026 | Lot 1 : une fiche déjà liée à un autre investisseur n'est jamais re-liée d'office, il faut d'abord la délier | Règle isolée dans le module des passerelles |
| 09/12/2026 | Lot 1 : ressemblances = même e-mail, même téléphone ou même nom (le nom peut figurer dans le contact ou la raison sociale d'une société). Le prénom n'est pas exigé, à cause des couples | Règle isolée dans le module des passerelles |
| 09/12/2026 | Lot 1 : « Via une société » reprend aussi l'e-mail et le téléphone de l'investisseur (en plus du nom du contact) ; modifiables avant d'enregistrer | Modifier le pré-remplissage |
| 09/12/2026 | Lot 1 : « Proposer à Invest » masqué quand la fiche est déjà liée à un investisseur ; la provenance est gardée dans les données du prospect, sans nouvelle colonne, ce qui empêche de proposer deux fois la même fiche | — |
| 09/12/2026 | Lot 1 : aucun e-mail ni notification à la création d'un prospect par « Proposer à Invest » (le prospect apparaît « À attribuer ») | Ajouter une notification au lot 2 si souhaité |
| 09/12/2026 | Lot 1 rendu, arrêt en attente de François : feu vert pour la migration et la fusion | — |
| 09/12/2026 | Lot 1 corrigé : interrupteur à **3 positions** (« Coupé », « Admins seulement (tests) », « Tout le monde ») au lieu de 2. Raison : décision Q6 de François (« fonction livrée désactivée, réservée à l'admin pour les tests, puis ouverte à tous »). « Admin » = rôle admin du profil, notion déjà en place ; aucun droit modifié. Une ancienne valeur « activé » sans position est lue « Tout le monde » | Mettre l'interrupteur sur « Coupé » |
| 09/12/2026 | François : « oui aux deux ». Migration appliquée (version 20261209144601, fichier renommé) et lot 1 mis en ligne, interrupteur laissé sur « Coupé » | `sql/202612_passerelles_clients_invest_rollback.sql` ; interrupteur sur « Coupé » |

## Migrations

| Lot | Fichier | Contenu | Statut |
|---|---|---|---|
| 1 | `20261209144601_passerelles_clients_invest.sql` | Colonne facultative « client Invest » sur la fiche client Rénovation + index | **appliquée le 09/12/2026** (accord de François). Avant : colonne et index absents. Après : version 20261209144601 enregistrée, colonne présente, 15 fiches, 0 liée |

## Ce qui reste à faire par François

- **Lot 1** : autoriser l'application de la migration, puis la fusion de la
  demande de fusion ; ouvrir l'interrupteur (admins, puis tout le monde) quand il le souhaite ; lier à la
  main les quatre doublons (section Lot 1, « Reprise des données »).

- Répondre aux questions Q1 à Q12 (ou valider les propositions).
- Confirmer les rapprochements probables du § 7 (Chaillou ↔ CHAIL'INVEST,
  Arthur Fourmond). Ils seront faits à la main au lot 1, avec le bouton.

## Plan de test

Lot 0 : rien à tester, aucune modification.

Lot 1 : voir « Plan de test du lot 1 » dans la section du lot 1.
