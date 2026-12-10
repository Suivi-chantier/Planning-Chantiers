# Passerelles Invest ↔ Rénovation — compte rendu

Projet mené avec points d'arrêt (cahier du 09/12/2026) : un lot = une demande de
fusion, aucune fusion sans le feu vert de François.

| Lot | Contenu | Statut |
|---|---|---|
| 0 | État des lieux en lecture seule | terminé, validé le 09/12/2026 |
| 1 | Une même personne des deux côtés | en ligne le 09/12/2026 |
| 2 | Transmission d'un bien à la Rénovation | en ligne le 09/12/2026 |
| 3 | L'Invest suit les travaux | en ligne le 09/12/2026 |
| 4 | Budget Invest, devis et coût réel | en ligne le 10/12/2026 (aucune migration) |

**Projet terminé le 10/12/2026.** Synthèse en fin de document. Interrupteur
« Passerelles Invest » sur « Admins seulement (tests) » depuis le 09/12/2026
(réglé par François ; base lue le 10/12/2026).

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

## Lot 2 — transmettre un bien acheté à la Rénovation (09/12/2026)

Statut : **en attente de François**. Le code est prêt ; la migration n'est pas
appliquée et le service d'envoi des notifications n'est pas encore mis à jour.
Rien ne change pour personne tant que l'interrupteur « Passerelles Invest »
reste sur « Coupé ».

### Ce qui change, une fois l'interrupteur ouvert

**Conseillers Invest (fiche d'un bien)**
- Un bouton « Transmettre à la Rénovation » apparaît quand le bien est
  « Offre acceptée » ou « En cours d'acquisition ».
- Il ouvre une fenêtre en 3 étapes :
  1. **Acquéreur.** Il est pré-choisi seulement s'il n'y a qu'une seule
     proposition « offre en cours » (Châteauneuf : LÉO et LÉA). Sinon on choisit
     soi-même ; l'application ne devine jamais.
  2. **Fiche client Rénovation.** On lie une fiche existante ou on en crée une,
     avec la même fenêtre qu'au lot 1.
  3. **Opération.** « Créer une opération » (nom et adresse du bien, sans
     chantier, sans chargé d'affaires) ou « Rattacher à une opération
     existante ».
     - Les opérations de la même ville ou du même code postal sont proposées
       en premier, même avec une orthographe proche (Montiliers / Montilliers).
     - Une opération déjà liée à un autre bien est affichée mais ne peut pas
       être choisie.
- Un récapitulatif s'affiche avant de valider : bien, acquéreur, fiche client,
  opération, budget transmis.
- Le budget transmis est le budget travaux du bien (même règle que la vue
  Mission). S'il est vide, la fenêtre affiche « budget non renseigné » et rien
  n'est enregistré à la place d'un montant.
- Après la transmission, la fiche affiche « Transmis à la Rénovation le … par
  … » et un bouton « Voir l'opération ». Le bouton de transmission disparaît.
  Une deuxième transmission est impossible : la base elle-même refuse deux
  opérations pour un même bien, même en cas de double clic.

**Chargés d'affaires et bureau Rénovation (page Opérations)**
- Une opération transmise sans chargé d'affaires porte le badge « Transmis par
  Invest ».
- La fiche de l'opération montre un bloc « Provenance Invest » en lecture
  seule :
  - le bien, sa photo, les données de visite, l'annonce et le dossier Drive ;
  - le budget transmis ;
  - les dates d'acquisition, « non renseignée » quand elles manquent ;
  - le conseiller Invest et l'acquéreur.
- **Budget figé (Q2).** Si le budget est modifié ensuite côté Invest, un
  bandeau « budget Invest modifié : X € → Y € » s'affiche. Le budget transmis
  ne change pas.
- **Abandon (Q3).** Si le bien est ensuite abandonné, refusé ou archivé côté
  Invest, un bandeau le signale avec un bouton vers « Marquer perdu ». Rien
  n'est changé automatiquement : ni statut, ni chantier.
- Une personne qui n'a pas accès aux pages Invest (par exemple la comptable)
  voit seulement : « Provenance Invest : transmis le … ; détails réservés à
  l'équipe Invest ».

**Notifications (Q1)**
- « Nouveau bien transmis par Invest » va au chargé d'affaires de l'opération.
- S'il n'y en a pas (cas d'une opération créée par la transmission), elle va
  au « Responsable des transmissions Invest ».
- Ce responsable se choisit dans les Réglages (Outils → Passerelles Invest),
  parmi les utilisateurs Rénovation actifs.
- Sans destinataire, l'application l'écrit en toutes lettres : « transmission
  sans destinataire : à désigner dans les Réglages ».
- « Bien transmis abandonné côté Invest » suit les mêmes règles de
  destinataire.
- Ces notifications respectent les règles des autres :
  - interrupteur général des notifications ;
  - heures de silence ;
  - préférences de chacun ;
  - une seule notification par opération.
- L'abandon est détecté par une tâche automatique, à un seul endroit :
  - elle tourne en semaine, la nuit et l'après-midi ;
  - elle profite des réveils déjà programmés, sans nouveau réveil ;
  - un même abandon n'est notifié qu'une fois.

### Qui voit quoi, selon l'interrupteur

| Position | Ce qu'on voit |
|---|---|
| Coupé | Application identique à aujourd'hui. Seule lecture ajoutée : celle de l'interrupteur, qui existait déjà au lot 1. Aucune notification, aucune tâche automatique ne fait quoi que ce soit |
| Admins seulement (tests) | Bouton, badge, bloc et notifications pour les administrateurs seulement. Un non-administrateur n'est jamais notifié, même s'il est chargé d'affaires ou responsable des transmissions |
| Tout le monde | Comme décrit ci-dessus. Le bloc détaillé est réservé à ceux qui ont accès aux pages Invest ; les autres voient la version courte |

Aucun droit d'accès n'a été modifié : pas de nouvelle règle d'accès, pas de
nouveau rôle, liste des pages inchangée.

### Migration (NON appliquée, numéro provisoire)

Fichier : `20261209153404_passerelles_transmission_invest.sql` (appliquée le 09/12/2026).

**Ce qu'elle ajoute**
- Sur les opérations, 5 informations facultatives, vides pour toutes les
  opérations existantes :
  - le bien Invest ;
  - l'acquéreur ;
  - la date de transmission ;
  - qui a transmis ;
  - le budget figé.
- Si un bien ou un client Invest est supprimé, seul le lien disparaît.
  L'opération et ses chantiers restent.
- Une règle « une seule opération par bien ».
- Les deux nouveaux types de notification (P1, P2) dans la liste des types
  acceptés. La liste existante est reprise telle quelle.

**Ce qu'elle ne fait pas**
- Rien n'est supprimé ni réécrit.
- Elle ne crée aucune table et ne touche à aucune règle d'accès.

**Vérifications faites sur la base (lecture seule, 09/12/2026)**
- Ces colonnes et cette règle n'existent pas encore.
- La liste actuelle des types de notification est C1 à D4, S1, S2 et test.

**Retour en arrière** : `sql/202612_passerelles_transmission_invest_rollback.sql`.

Tant que la migration n'est pas appliquée, avec l'interrupteur ouvert :
- la fiche du bien affiche « Transmission Invest indisponible : la mise à
  jour de la base (lot 2) n'est pas encore appliquée » ;
- la page Opérations fonctionne comme aujourd'hui.

### Service d'envoi des notifications à mettre à jour

Le service « send-push » doit être redéployé. Il gagne deux façons d'envoyer :
- **à une personne nommée**, utilisée par la tâche automatique des abandons ;
- **notification de transmission**, demandée par la fiche du bien juste après
  la transmission. C'est le service qui choisit le destinataire, jamais le
  navigateur.

Tant qu'il n'est pas redéployé :
- la transmission fonctionne ;
- la fenêtre affiche « service des notifications pas encore mis à jour
  (déploiement en attente) » ;
- aucune notification n'est envoyée.

### Choix faits (et comment revenir en arrière)

| Choix | Pourquoi | Retour en arrière |
|---|---|---|
| Un bien **archivé** côté Invest est traité comme abandonné (bandeau + notification) | Un bien archivé ne sera plus acheté ; ne rien dire laisserait l'opération en attente sans raison | Règle isolée dans le module des biens (une ligne) |
| La transmission ne crée **aucun chantier** et ne touche à aucun chantier existant (Q7) | Décision de François | — |
| Si la création échoue au moment de poser le lien (ex. : quelqu'un a transmis le même bien au même instant), l'opération vide qui vient d'être créée est archivée et un message l'explique | Ne pas laisser d'opération orpheline | — |
| Notifications de transmission et d'abandon : deux nouveaux types (P1, P2) adressés à une personne, à côté des notifications par rôle | Les notifications existantes vont à un rôle ; celles-ci vont à une personne précise | Couper l'interrupteur |
| Détection des abandons par une tâche automatique, au lieu d'un calcul à chaque ouverture de page | Un seul endroit décide d'envoyer, et un abandon n'est notifié qu'une fois | Couper l'interrupteur : la tâche ne lit plus rien |

### Plan de test du lot 2

À faire après la migration et la mise à jour du service d'envoi.

1. **Interrupteur sur « Coupé ».** Fiche du bien Châteauneuf et page
   Opérations : rien de nouveau, tout est identique à aujourd'hui.
2. **Interrupteur sur « Admins seulement », transmission de Châteauneuf.**
   - Le bouton « Transmettre à la Rénovation » est visible (le bien est
     « Offre acceptée »).
   - Étape 1 : LÉO et LÉA sont pré-choisis.
   - Étape 2 : lier ou créer la fiche client Rénovation.
   - Étape 3 : « Créer une opération ».
   - Le récapitulatif montre un budget de 101 918 €.
   - Après validation, la fiche affiche « Transmis à la Rénovation le … par … »
     et le bouton « Voir l'opération » ouvre la nouvelle opération, sans
     chantier, avec le badge « Transmis par Invest » et le bloc « Provenance
     Invest ».
3. **Deuxième transmission impossible.** Le bouton n'apparaît plus sur la
   fiche de Châteauneuf. Avec deux onglets ouverts, la seconde validation est
   refusée (« Ce bien a déjà été transmis à la Rénovation »).
4. **Montiliers, rattachement.** Le bien doit d'abord passer « Offre acceptée ».
   - Étape 3 : l'opération existante « Montilliers » est proposée en tête,
     malgré l'orthographe différente.
   - « Rattacher » ; ses chantiers, son statut et son chargé d'affaires (Loris
     Bessonneau) ne changent pas.
5. **Notification.**
   - Montiliers : notification reçue par le chargé d'affaires de l'opération.
   - Châteauneuf : par le responsable des transmissions choisi dans les
     Réglages.
   - Sans responsable désigné : message « transmission sans destinataire : à
     désigner dans les Réglages ».
6. **Abandon.**
   - Passer un bien transmis à « Abandonné » côté Invest.
   - Après le passage suivant de la tâche automatique, le chargé d'affaires
     (ou le responsable) reçoit une notification.
   - L'opération montre le bandeau d'abandon avec le bouton vers « Marquer
     perdu ».
   - Aucun statut ni chantier n'a changé.
7. **Budget.** Modifier le budget travaux du bien côté Invest : le bandeau
   « budget Invest modifié : 101 918 € → … » apparaît sur l'opération.
8. **Comptable.** Avec l'interrupteur sur « Tout le monde », la comptable ouvre
   l'opération : elle voit « Provenance Invest : transmis le … ; détails
   réservés à l'équipe Invest », sans message d'erreur.

---

## Lot 3 — l'Invest suit les travaux (09/12/2026)

**Statut : en ligne le 09/12/2026.** **Aucune migration**. Rien ne
change pour personne tant que l'interrupteur « Passerelles Invest » reste sur
« Coupé ».

### Ce qui change, une fois l'interrupteur ouvert

**Conseillers, commerciaux et direction Invest (fiche d'un bien transmis,
Stock de biens)** : nouvelle carte « Travaux Profero Rénovation », sous la
carte « Rénovation » du lot 2. Lecture seule. Elle montre :
- l'opération, son statut (« En cours », « Terminée »…) et le chargé
  d'affaires ;
- l'avancement de l'opération, ou « non calculable » ;
- pour chaque chantier : son statut, le **devis signé**, le **facturé**,
  l'**encaissé** et l'avancement ;
- le total de l'opération (devis signés, facturé, encaissé) ;
- à qui partent les notifications, ou « notification sans destinataire :
  conseiller non renseigné » ;
- les notifications déjà envoyées.

Bien non transmis : rien de nouveau (le bouton du lot 2 suffit).

**Dossier d'un client (CRM), onglet Travaux** : quand le bien de
l'acquisition a été transmis à la Rénovation :
- le champ « Chantier (nom) » est remplacé par un bouton « Voir l'opération »
  et la même carte ;
- ce qui avait été tapé dans ce champ n'est pas effacé : il reste en base et
  s'affiche « Ancienne saisie : … » ;
- quand tous les chantiers sont terminés, l'onglet propose « Fin des
  travaux : le … — Valider ». Rien n'est enregistré sans le clic. Les
  contrôles habituels des dates s'appliquent (par exemple « La fin des
  travaux suppose un début des travaux ») et leur message s'affiche si la
  date est refusée.

Interrupteur coupé, ou bien non transmis : onglet identique à avant.

**Bureau Rénovation, ouvriers** : rien ne change.

### Qui voit quoi

| Position de l'interrupteur | Ce qu'on voit |
|---|---|
| Coupé | Application identique. Aucune lecture nouvelle (sauf l'interrupteur, déjà lu depuis le lot 1). Aucune notification |
| Admins seulement (tests) | Carte et onglet Travaux pour les administrateurs seulement ; notifications seulement si le destinataire est administrateur |
| Tout le monde | Toute personne qui ouvre le Stock de biens (admin, direction, commercial, conseiller) voit la carte ; l'onglet Travaux, ceux qui ouvrent les dossiers du CRM |

Aucun droit n'a été modifié : pas de nouvelle règle d'accès, pas de fonction
de base, pas de rôle, liste des pages inchangée. Les tables lues côté
Rénovation (opérations, chantiers, phasages, cycle de vie, factures,
règlements) sont déjà lisibles par tout collaborateur qui n'est pas ouvrier.

### D'où vient chaque chiffre (aucun recalcul)

| Affiché côté Invest | Source côté Rénovation |
|---|---|
| Statut d'un chantier | Le même libellé et la même couleur que les pages Chantiers et Opérations |
| Statut de l'opération | Le même calcul que la page Opérations (déduit des chantiers) |
| Chargé d'affaires | Celui du chantier, sinon celui de l'opération (règle existante) |
| Devis signé (oui / non) | L'étape « Devis signé » du cycle de vie du chantier, lue comme la fiche chantier (décision Q8). Non validée : « devis non signé », jamais 0 € |
| Montant du devis signé | Le « Marché HT » de l'onglet Facturation : somme des ouvrages du phasage, ou montant saisi à la main. C'est la base du « Reste à facturer » (Q8) |
| Facturé, Encaissé | Le bloc « Facturation client » de chaque fiche chantier : factures saisies et ProGBat, règlements compris, en HT. Même lecture, même calcul et même mise en forme que l'onglet Facturation de l'opération |
| Totaux de l'opération | Le même total que l'onglet Facturation. S'il manque la facturation d'un chantier : « total incomplet » et le nom du chantier. Le total des devis signés ne compte que les chantiers signés et dit combien ne le sont pas |
| Avancement d'un chantier | Le chiffre « Par logement » de la page Opération. Chantier à l'étude, sans phasage ou sans ouvrage chiffré : « non calculable » |
| Avancement de l'opération | Le même chiffre que la page Opération (moyenne pondérée par le vendu HT de chaque logement), ou « non calculable » |

### Ce qui n'est jamais montré côté Invest

Heures, coût de main-d'œuvre, achats, marges, coût réel (décision Q5) : le
module de lecture ne les renvoie pas, et le script de vérification le
contrôle (aucune de ces valeurs dans ce que reçoit l'écran, aucune lecture
des pointages, commandes ou achats).

**Aucune date de fin prévue** (décision Q9) : ni planning, ni Bilan Semaine.

### Notifications (cloche Invest)

- Trois événements par opération transmise, **une seule fois chacun** :
  - devis signé (étape « Devis signé » validée sur au moins un chantier) ;
  - démarrage des travaux (au moins un chantier « En cours » ; un chantier en
    pause ou terminé compte aussi, il est forcément passé par « En cours ») ;
  - chantiers terminés (tous terminés, voir la règle ci-dessous).
- Destinataire (Q10) : le conseiller du bien ; s'il est vide ou si son nom ne
  correspond à aucun compte, le conseiller de l'acquéreur ; sinon personne,
  et la carte l'écrit : « notification sans destinataire : conseiller non
  renseigné ».
- Elles arrivent dans la cloche Invest, pas sur le téléphone (comme toutes
  les notifications Invest aujourd'hui). Un clic ouvre la fiche du bien.
- Détection par une tâche automatique, à un seul endroit, avec les réveils
  déjà programmés (pas de nouveau réveil, pas de nouvelle fonction en ligne).
  Interrupteur coupé : elle s'arrête sans rien lire.
- **Pas de rafale sur le passé** (décision de François du 09/12/2026). Un
  événement déjà atteint quand la tâche le découvre est **noté sans prévenir
  personne** ; seuls les événements atteints ensuite produisent une
  notification. Cela couvre trois cas :
  - le tout premier passage de la tâche (par exemple, un chantier déjà en
    cours ne déclenche pas « démarrage ») ;
  - une opération transmise plus tard alors qu'elle est déjà avancée ;
  - l'interrupteur coupé puis rouvert : ce qui s'est passé pendant la coupure
    est noté sans notification. Plus largement, chaque fois que le réglage de
    l'interrupteur est enregistré (changement de position ou de responsable
    des transmissions), le passage suivant sert de nouveau point de départ, en
    silence.
- Où c'est noté : une mémoire de la tâche dans les réglages de l'application
  (clé `passerelles_travaux_vus` : pour chaque opération transmise, les
  événements déjà vus). Pas de nouvelle table. Une opération transmise sans
  aucun événement est notée « rien vu » : son premier événement sera bien
  notifié. Une notification qui n'a pas pu partir (erreur, ou personne à
  prévenir) n'est pas notée : elle est retentée au passage suivant.
- « Une seule fois » est garanti deux fois : par cette mémoire, et par la base
  (mise à jour `20261209163456_invest_notifications_destinataire`, appliquée
  le 09/12/2026) qui refuse un second exemplaire de la même notification pour
  la même personne. Ce refus est compris comme « déjà notifié », jamais comme
  une erreur.

### Règle « tous les chantiers terminés »

Tous les chantiers non archivés de l'opération sont « Terminé », il y en a au
moins un, et les chantiers « Perdu » ne comptent pas. C'est exactement la
règle qui donne le statut « Terminée » à une opération sur la page
Opérations. Un chantier encore « À l'étude » (un devis complémentaire, par
exemple) ou sans statut empêche la proposition.

**Date proposée** : la date de réception la plus tardive (étape « Réception
+ PV » du cycle de vie, champ « Date de réception »), seulement si chaque
chantier terminé en a une. Sinon la date est à saisir, et l'onglet dit pour
quels chantiers elle manque. Le journal des statuts n'est pas utilisé : il ne
date pas le passage en « Terminé » (vérifié sur la base, voir ci-dessous).

**Début des travaux : pas de proposition.** Aucune donnée existante ne date
le passage d'un chantier en « En cours » (le journal des statuts ne contient
qu'une reprise de données du 25/11/2026 pour ce passage). Proposer une date
serait l'inventer. La date de démarrage reste à saisir à la main, comme avant.

### Constats sur la vraie base (requêtes du 09/12/2026)

- **Devis signé** : sur 46 chantiers planifiés, en cours ou terminés, **8
  seulement** ont l'étape « Devis signé » validée dans le cycle de vie. Les
  4 logements de **Montilliers** ne l'ont pas : la carte affichera
  « devis non signé » pour chacun, alors que les travaux sont en cours. C'est
  l'application stricte de Q8. Pour voir les montants, il faut valider
  l'étape « Devis signé » sur ces fiches chantier (import du devis signé).
  La notification « devis signé » ne partira pas non plus tant que ce n'est
  pas fait.
- **Journal des statuts** : il n'enregistre pas les changements de statut
  faits à la main (seulement « perdu », la bascule à la signature, la fiche
  sécurité, et une reprise de données du 25/11/2026). D'où le choix de la
  date de réception ci-dessus.
- **Dédoublonnage des notifications Invest** : la mise à jour de base
  prévue par le projet « refonte Invest » (destinataire par compte et « une
  seule fois » garanti par la base) n'était pas appliquée au moment du
  constat. **Elle l'a été le 09/12/2026** par la session principale (numéro
  d'origine 20261203120000, enregistrée sous 20261209163456, fichier
  renommé ; 3 colonnes et 2 index présents, 93 lignes existantes
  inchangées). La tâche remplit ces colonnes ; si elles manquaient, elle
  écrirait sans elles, comme avant. Les notifications du lot 3 sont rangées
  dans « Confié par un collègue » de la cloche.

### Choix faits (et comment revenir en arrière)

| Choix | Pourquoi | Retour en arrière |
|---|---|---|
| « Encaissé » (et non « Réglé ») | Même libellé que la Rénovation, demandé par le cahier (même chiffre, même explication) | Libellé isolé dans le module |
| Total « devis signé » = seulement les chantiers signés, avec le nombre de non signés | Ne pas présenter un devis non signé comme signé, ni le cacher | Règle isolée dans le module |
| Date de fin proposée = date de réception la plus tardive | Seule donnée existante qui date la fin d'un chantier | Règle isolée dans le module |
| Pas de proposition de date de début | Aucune donnée existante ne la date | — |
| Notifications : une tâche automatique, cloche seulement | Un seul endroit décide ; pas de téléphone pour l'Invest aujourd'hui | Couper l'interrupteur |
| Carte de la fiche du bien sans second bouton « Voir l'opération » | Celui de la carte du lot 2 est juste au-dessus | — |

### Plan de test du lot 3

1. **Interrupteur sur « Coupé ».** Fiche d'un bien et onglet Travaux d'un
   dossier : identiques à aujourd'hui.
2. **Interrupteur sur « Admins seulement », connecté en admin.** Transmettre
   le bien de Montiliers à l'opération Montilliers (plan de test du lot 2,
   étape 4).
3. **Fiche du bien de Montiliers** : carte « Travaux Profero Rénovation ».
   Comparer avec la page Opérations → Montilliers :
   - statut de l'opération et de chaque chantier identiques ;
   - chargé d'affaires : Loris Bessonneau ;
   - avancement de l'opération et de chaque logement : mêmes chiffres que
     « Avancement de l'opération » et « Par logement » ;
   - facturé et encaissé de chaque logement et du total : mêmes chiffres que
     l'onglet Facturation ;
   - devis signé : « devis non signé » sur chaque logement tant que l'étape
     n'est pas validée (voir les constats) ;
   - aucune heure, aucun coût, aucune marge, aucune date de fin.
4. **Devis signé.** Valider l'étape « Devis signé » d'un logement sur sa
   fiche chantier : la carte affiche alors son « Marché HT » de l'onglet
   Facturation, et le total des devis signés le compte.
5. **Connecté comme un commercial (Tom ou Benjamin)**, interrupteur sur
   « Tout le monde » : même carte, mêmes chiffres, sans message d'erreur.
6. **Onglet Travaux** du dossier dont l'acquisition porte ce bien : le
   champ « Chantier (nom) » a disparu au profit de « Voir l'opération » et de
   la carte ; un nom saisi auparavant apparaît en « Ancienne saisie : … ».
   Couper l'interrupteur : le champ revient avec son texte.
7. **Fin des travaux.** Sur une opération dont tous les chantiers sont
   terminés (« Fin des travaux : le … — Valider ») : avec une date de
   réception sur chaque chantier, elle est pré-remplie ; sinon l'onglet dit
   pour quels chantiers elle manque. Sans date de début saisie, « Valider »
   affiche « La fin des travaux suppose un début des travaux. ».
8. **Notifications.** Lancer la tâche en simulation
   (`?job=passerelles_travaux&simulation=1`) : elle liste qui recevrait quoi,
   ou « notification sans destinataire : conseiller non renseigné », et ce
   qui serait noté sans notification (« memorises_sans_notification »). Le
   premier passage en vrai n'envoie rien pour ce qui est déjà atteint
   (« passage_de_reference »). Faire ensuite avancer un chantier (par exemple
   le passer « En cours ») : au passage suivant, la notification apparaît
   dans la cloche Invest du conseiller ; un passage de plus n'envoie rien.
   Couper puis rouvrir l'interrupteur : aucune notification pour ce qui
   s'est passé pendant la coupure.

## Lot 4 — budget Invest, devis et coût réel (10/12/2026)

**Statut : en ligne le 10/12/2026** (feu vert de François du 10/12/2026).
**Aucune migration**, aucun droit modifié (ni
règle d'accès, ni rôle, ni liste des pages). Tout dépend de l'interrupteur
« Passerelles Invest » : coupé, l'application est identique à aujourd'hui,
**sauf un libellé** (voir plus bas).

Décisions de François du 10/12/2026 : « A et 1, oui pour le libellé TTC » :

- **A** : le coût réel affiché côté Invest est lu exactement comme la page
  Opération de la Rénovation le lit (même chargement des données, mis en
  commun, puis même calcul) ;
- **1** : le budget Invest est montré en TTC **et** en « HT estimé »
  (TTC ÷ 1,10, la TVA de 10 % utilisée par le Simulateur). Les écarts sont
  calculés en HT ;
- **libellé TTC** : sur la fiche d'un bien Invest, le champ « Travaux estimés
  (€) » devient « Travaux estimés TTC (€) ».

### Ce qui change, une fois l'interrupteur ouvert

1. **Au chiffrage** (Rénovation, onglet des ouvrages, sous les totaux), pour
   un chantier dont l'opération vient d'un bien transmis : un encart
   « Budget Invest de l'opération : X € TTC (Y € HT estimé) — devis de
   l'opération : Z € HT ». Il passe **en orange** quand le devis dépasse le
   budget HT estimé. **Rien n'est bloqué**, l'encart informe seulement.
2. **Fiche du bien (Invest)** : une carte « Budget Invest, devis et coût
   réel », sous la carte « Travaux Profero Rénovation » du lot 3.
3. **Fiche Opération (Rénovation)**, dans le bloc « Provenance Invest » : le
   même tableau à trois colonnes.
4. **Page Finance (Invest)** : une liste « Biens transmis à la Rénovation :
   budget, devis et coût réel », avec les trois chiffres et les écarts en %.

### D'où vient chaque chiffre (aucun recalcul)

| Chiffre | Unité | Origine |
|---|---|---|
| Budget Invest transmis | TTC, puis « HT estimé » | Le budget figé au moment de la transmission (lot 2, décision Q2). Si le budget du bien a changé depuis, le bandeau du lot 2 le signale (« montants TTC ») |
| HT estimé | HT | Budget TTC ÷ 1,10. Le 1,10 est le coefficient du Simulateur Invest, lu au même endroit que lui (une seule valeur, pas de copie). Mention affichée : « HT estimé, TVA 10 % du Simulateur » |
| Devis signés | HT | Le total « devis signés » du lot 3 (montant de référence de facturation, étape « Devis signé » validée), avec le nombre de devis non signés |
| Coût réel | HT | Le **coût total réel** de la page Opération de la Rénovation (main-d'œuvre + matériaux + frais généraux, additionnés exactement comme sur cette page et sur la fiche chantier). Affiché seulement quand **tous** les chantiers de l'opération sont terminés (règle du lot 3) ; avant : « disponible à la fin des travaux » |
| Devis de l'opération (au chiffrage) | HT | Total HT du chiffrage ouvert + montant vendu HT des **autres** chantiers de l'opération (le même « vendu » que la page Opération). Le chantier du chiffrage ouvert n'est pas compté deux fois. Les chantiers à l'étude, perdus ou sans chiffrage validé ne sont pas comptés, et l'encart les nomme |
| Écarts | % | Toujours en HT : devis HT ou coût réel HT comparé au budget HT estimé |

Budget absent : « budget non renseigné », et aucun écart n'est calculé.

### Qui voit quoi

- **Interrupteur coupé** : personne ne voit rien de nouveau.
- **Encart du chiffrage** : toute personne qui ouvre le chiffrage d'un
  chantier d'une opération transmise.
- **Fiche du bien** : toute personne qui voit déjà la carte du lot 3.
- **Fiche Opération** : les personnes qui voient la page Opérations et qui
  peuvent lire le bien Invest (bloc « Provenance Invest » détaillé).
- **Page Finance Invest** : **admin et direction seulement**, comme
  aujourd'hui (décision Q11, liste des pages inchangée).
- Constat sur les droits (lecture de la base, 10/12/2026) : les données de
  coût (pointages, commandes, chiffrages, réglages) sont lisibles par tout
  collaborateur actif qui n'est pas ouvrier. Une personne uniquement Invest
  (commercial, direction) peut donc voir le coût réel total : aucun message
  « réservé » n'est nécessaire.

### Ce qui n'est jamais montré côté Invest

Jamais d'heures, de coût de main-d'œuvre, de matériaux, de frais généraux
séparés, ni de marge : **seulement le coût réel total**, et seulement à la
fin des travaux. Le contrôle automatique du lot 4 le vérifie dans les écrans
et dans les résultats des calculs.

### Le libellé « Travaux estimés TTC (€) » (hors interrupteur)

Sur la fiche d'un bien Invest, le champ s'appelle désormais « Travaux
estimés TTC (€) ». Ce changement **n'est pas soumis à l'interrupteur** : il
est visible de tous dès la mise en ligne. Rien d'autre ne change dans ce
formulaire (même champ, même valeur enregistrée). Raison : le montant saisi
est un TTC (c'est celui que produit le Simulateur) ; l'ancien libellé laissait
penser à un HT.

### Preuve sur les vrais chantiers : le coût réel ne change pas

Pour lire le coût réel côté Invest comme la page Opération, le chargement des
données de cette page a été mis en commun. Pour prouver que rien ne bouge, le
coût total réel, le vendu et l'avancement ont été calculés de trois façons
sur **les vraies données de la base, lues le 10/12/2026** (40 opérations en
cours, 83 chantiers, dont 45 chiffrés) : avec l'ancien code de la page
Opérations, avec le nouveau chargement sans filtre (page Opérations), et avec
le nouveau chargement limité aux chantiers de l'opération (côté Invest).

**Résultat : 0,00 € d'écart, sur chaque chantier et chaque opération**, et
avancement identique. Coût total réel HT : **429 997,30 €** dans les trois
cas ; vendu HT : 1 060 555,32 €.

Données réelles lues le 10/12/2026 :

| Opération | Chantiers (dont chiffrés) | Coût total réel HT — ancien | — nouveau, non filtré | — nouveau, filtré | Vendu HT (ancien = filtré) | Avancement | Écart |
|---|---|---|---|---|---|---|---|
| 14 BOULEVARD DU ROI RENÉ | 1 (1) | 8 049,56 € | 8 049,56 € | 8 049,56 € | 13 348,53 € | 100 % | 0,00 € |
| 3 Aristide Briand - Sablé-sur-sarthe | 2 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| 43 rue de l'île - Sablé sur Sarthe | 4 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| 5 rue de la Roë - Angers | 2 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Appartement de 68m² | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Arthur | 3 (3) | 57 818,46 € | 57 818,46 € | 57 818,46 € | 63 017,25 € | 100 % | 0,00 € |
| Briollay | 6 (6) | 83 451,76 € | 83 451,76 € | 83 451,76 € | 108 415,51 € | 50 % | 0,00 € |
| Chalonnes - 7 rue thiers | 5 (2) | 2 852,81 € | 2 852,81 € | 2 852,81 € | 3 781,44 € | 100 % | 0,00 € |
| Clim Janny VERRON | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Clim KALFF | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Communs | 4 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| DÉPOT | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| ENEDIS - FERDINAND VEST | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| ENEDIS 8 rue Saint Blaise | 1 (1) | 571,45 € | 571,45 € | 571,45 € | 1 682,10 € | 100 % | 0,00 € |
| FOUGERAY | 6 (6) | 0,00 € | 0,00 € | 0,00 € | 142 511,63 € | 0 % | 0,00 € |
| Fourmond | 5 (4) | 80 451,11 € | 80 451,11 € | 80 451,11 € | 110 031,09 € | 84 % | 0,00 € |
| GILDAS BAUGE 2 | 1 (1) | 23 400,18 € | 23 400,18 € | 23 400,18 € | 70 050,23 € | 91 % | 0,00 € |
| Giquello | 3 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Kathleen BILLAUD | 2 (1) | 14 414,40 € | 14 414,40 € | 14 414,40 € | 22 442,29 € | 81 % | 0,00 € |
| La flèche - OBRAS | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| LAMARTINE | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Laverie | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| LOU | 1 (1) | 15,32 € | 15,32 € | 15,32 € | 0,00 € | 0 % | 0,00 € |
| Louison | 4 (4) | 89,21 € | 89,21 € | 89,21 € | 149 106,52 € | 0 % | 0,00 € |
| MAUDUIT | 1 (1) | 26 726,31 € | 26 726,31 € | 26 726,31 € | 28 722,43 € | 100 % | 0,00 € |
| METOIS | 1 (1) | 7 204,37 € | 7 204,37 € | 7 204,37 € | 85 536,18 € | 97 % | 0,00 € |
| Montilliers | 5 (5) | 27 905,93 € | 27 905,93 € | 27 905,93 € | 146 791,24 € | 15 % | 0,00 € |
| PAC - 21 Rue de la Mare 49620 | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Parties communes | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| PLANCHER ROLAND | 2 (2) | 1 792,55 € | 1 792,55 € | 1 792,55 € | 4 419,95 € | 100 % | 0,00 € |
| R+1 T2 | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| R+2 T2 | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| RDC - T2 | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Rénovation parties communes | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Rénovation T2 | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Studio | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Studio - Saint Blaise | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| Tom & Camille | 3 (3) | 83 834,68 € | 83 834,68 € | 83 834,68 € | 72 072,72 € | 100 % | 0,00 € |
| Tourbouton | 3 (3) | 11 419,20 € | 11 419,20 € | 11 419,20 € | 38 626,21 € | 49 % | 0,00 € |
| VERRON Jean-René | 1 (0) | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 0 % | 0,00 € |
| **Total (40 opérations)** | 83 (45) | 429 997,30 € | 429 997,30 € | 429 997,30 € | 1 060 555,32 € | — | 0,00 € |

### Plan de test du lot 4

1. **Interrupteur coupé** : ouvrir un chiffrage, la fiche d'un bien, une
   fiche Opération et la page Finance Invest : rien de nouveau (seul le
   libellé « Travaux estimés TTC (€) » change sur la fiche du bien).
2. Mettre l'interrupteur sur « Admins seulement (tests) », transmettre le
   bien de Montilliers (lot 2), puis ouvrir le chiffrage d'un chantier de
   Montilliers : l'encart montre le budget (TTC et HT estimé) et le devis de
   l'opération ; il passe en orange si le devis dépasse le budget HT estimé.
   Rien n'est bloqué.
3. Fiche du bien et fiche Opération : le tableau à trois colonnes ; le coût
   réel indique « disponible à la fin des travaux » tant qu'un chantier
   n'est pas terminé.
4. Page Finance Invest : la liste des biens transmis, visible seulement pour
   admin et direction.
5. Sur une opération dont tous les chantiers sont terminés : le coût réel
   affiché côté Invest est identique au coût total réel de la page Opération
   de la Rénovation.

### Points en suspens

- **Avoirs fournisseurs** : le chargement des coûts utilisé côté serveur
  (exports, résumés) tient compte des avoirs fournisseurs imputés aux
  chantiers ; les écrans (page Opération, fiche chantier, et donc le lot 4)
  ne les lisent pas. Aucun avoir n'est imputé aujourd'hui (base lue le
  10/12/2026), donc aucun écart réel ; mais dès qu'il y en aura, écrans et
  exports pourront différer. Non traité ici : la façon de compter les avoirs
  n'a pas été modifiée.
- Aucun bien n'est encore transmis dans la base : les écrans du lot 4
  n'afficheront rien avant la première transmission.
- Un chantier encore « à l'étude » n'entre pas dans le « devis de
  l'opération » de l'encart (il est nommé comme non compté).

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
| 09/12/2026 | Lot 1 en ligne (migration version 20261209144601), interrupteur sur « Coupé ». Lot 2 lancé avec les réponses Q1 (destinataire : chargé d'affaires, sinon responsable des transmissions choisi dans les Réglages, sinon « sans destinataire » affiché), Q2 (budget figé, bandeau si modifié), Q3 (abandon : bandeau et notification, aucun changement automatique) | — |
| 09/12/2026 | Lot 2 : un bien archivé côté Invest est traité comme abandonné | Règle isolée dans le module des biens |
| 09/12/2026 | Lot 2 rendu, arrêt en attente de François : feu vert pour la migration, la mise à jour du service d'envoi des notifications et la fusion | — |
| 09/12/2026 | François : « oui aux trois ». Migration appliquée (version 20261209153404, fichier renommé), send-push redéployée (version 9, fichiers relus identiques), lot 2 mis en ligne, interrupteur inchangé | `sql/202612_passerelles_transmission_invest_rollback.sql` ; send-push : redéployer la version de main ; interrupteur sur « Coupé » |
| 09/12/2026 | Lot 2 en ligne. Lot 3 lancé avec Q5, Q8, Q9, Q10 | — |
| 09/12/2026 | Lot 3 : un seul module de lecture pour la fiche du bien et l'onglet Travaux ; chaque chiffre vient d'une fonction Rénovation existante (facturation de l'onglet Facturation, avancement de la page Opération, statuts) | Couper l'interrupteur |
| 09/12/2026 | Lot 3 : « tous terminés » = règle existante du statut « Terminée » d'une opération (perdus exclus, au moins un chantier) ; date proposée = date de réception la plus tardive, sinon saisie libre. Pas de proposition de date de début (aucune donnée ne la date) | Règle isolée dans le module |
| 09/12/2026 | Lot 3 : notifications par une tâche du dispatcher, dans la cloche Invest, une fois par événement et par opération (clé dans la notification). Constat : la migration 20261203120000 (dédoublonnage par la base) n'est pas appliquée ; le lot 3 fonctionne sans elle | Couper l'interrupteur |
| 09/12/2026 | Lot 3 : constat sur la base, 8 chantiers sur 46 (planifiés, en cours, terminés) ont l'étape « Devis signé » validée, aucun à Montilliers : la règle Q8 affichera « devis non signé » pour ces logements | À décider par François (valider les étapes, ou revoir Q8) |
| 09/12/2026 | Lot 3 rendu, arrêt en attente de François : feu vert pour la fusion (aucune migration) | — |
| 09/12/2026 | François garde la règle stricte (option A) : l'équipe Rénovation importera les devis signés manquants (8 logements sur 46 démarrés ont l'étape validée au 09/12) | — |
| 09/12/2026 | François : pas de notification pour le passé. Mécanisme : mémoire de la tâche dans les réglages (`passerelles_travaux_vus`), sans nouvelle table. Un événement déjà atteint au premier passage, pour une opération transmise déjà avancée, ou après un nouvel enregistrement du réglage de l'interrupteur (coupé puis rouvert) est noté sans notification. Limite assumée : changer la position ou le responsable des transmissions fait aussi un passage silencieux | Supprimer la clé `passerelles_travaux_vus` : le passage suivant redevient un point de départ silencieux |
| 09/12/2026 | Migration `20261203120000_invest_notifications_destinataire` appliquée par la session principale : version 20261209163456, fichier renommé, références mises à jour. Un refus de doublon par la base (erreur 23505) = « déjà notifié » | Repli sans les colonnes conservé dans la tâche |
| 09/12/2026 | Lot 3 en ligne. Lot 4 lancé | — |
| 10/12/2026 | Lot 4 : arrêt avant code, aucun moyen de lire le coût réel côté Invest sans recalcul ; options proposées (A : mettre en commun le chargement de la page Opérations) et question HT/TTC du budget | — |
| 10/12/2026 | François : « A et 1, oui pour le libellé TTC ». A : le chargement des coûts de la page Opérations est mis en commun et réutilisé côté Invest, limité aux chantiers de l'opération. 1 : budget en TTC et HT estimé (÷ 1,10 du Simulateur), écarts en HT. Libellé « Travaux estimés TTC (€) » sur la fiche du bien, hors interrupteur | Couper l'interrupteur (le libellé : revenir à l'ancien texte) |
| 10/12/2026 | Lot 4 : preuve sur les vraies données (lues le 10/12/2026) : coût total réel identique au centime avant / après mise en commun, limité ou non (40 opérations, 83 chantiers, total 429 997,30 €) | — |
| 10/12/2026 | Lot 4 : découverte, le chargement des coûts côté serveur (exports) compte les avoirs fournisseurs, les écrans non. 0 avoir imputé aujourd'hui. Laissé tel quel (hors périmètre), noté en point en suspens | — |
| 10/12/2026 | Lot 4 : l'entrée du journal des mises à jour est placée sous les entrées du 09/12 du Plan v2, et non tout en haut, parce que des contrôles existants exigent que ces entrées ne soient précédées que d'entrées du même jour | Déplacer l'entrée |
| 10/12/2026 | Lot 4 rendu, arrêt en attente de François : feu vert pour la fusion (aucune migration) | — |
| 10/12/2026 | Deux contrôles rouges sans lien avec le lot 4 (test de l'assistant Division daté en dur du 09/12). François : « oui aux deux » (corriger le test, puis mettre en ligne). Le même correctif était entre-temps arrivé sur la version principale : c'est lui qui est gardé | — |
| 10/12/2026 | L'entrée du lot 4 dans le journal des mises à jour est déplacée juste après l'entrée « Opportunités : e-mail de confirmation… » du 10/12, dont le contrôle exige qu'elle suive l'entrée Plan v2 « contraintes » | Déplacer l'entrée |
| 10/12/2026 | Lot 4 en ligne (tous les contrôles verts, déploiement terminé). Projet terminé | — |

## Migrations

| Lot | Fichier | Contenu | Statut |
|---|---|---|---|
| 1 | `20261209144601_passerelles_clients_invest.sql` | Colonne facultative « client Invest » sur la fiche client Rénovation + index | **appliquée le 09/12/2026** (accord de François). Avant : colonne et index absents. Après : version 20261209144601 enregistrée, colonne présente, 15 fiches, 0 liée |
| 2 | `20261209153404_passerelles_transmission_invest.sql` | 5 colonnes facultatives « provenance Invest » sur les opérations, règle « une opération par bien », types de notification P1 et P2 | **appliquée le 09/12/2026** (accord de François). Avant : colonnes et index absents, types existants tous dans la nouvelle liste. Après : version enregistrée, 5 colonnes + index, 39 opérations, 0 liée. send-push redéployée (version 9) |
| 3 (réutilisée) | `20261209163456_invest_notifications_destinataire.sql` (projet « refonte Invest », numéro d'origine 20261203120000) | 3 colonnes facultatives et 2 index sur les notifications Invest (destinataire par compte, « une seule fois » garanti par la base) | **appliquée le 09/12/2026** par la session principale : version 20261209163456, 3 colonnes + 2 index, 93 lignes existantes inchangées ; fichier renommé |

## Ce qui reste à faire par François

- Tester en « Admins seulement » (réglage actuel), puis passer l'interrupteur
  « Passerelles Invest » sur « Tout le monde » quand il le souhaite. Le
  « Responsable des transmissions Invest » est déjà choisi.
- Lier à la main les doublons repérés (section Lot 1, « Reprise des
  données »), avec le bouton prévu.
- Faire importer côté Rénovation les devis signés manquants (règle stricte du
  devis signé, lot 3 ; dont les 4 logements de Montilliers).

## Plan de test

Lot 0 : rien à tester, aucune modification.

Lot 1 : voir « Plan de test du lot 1 » dans la section du lot 1.

Lot 2 : voir « Plan de test du lot 2 » dans la section du lot 2.

Lot 3 : voir « Plan de test du lot 3 » dans la section du lot 3.

Lot 4 : voir « Plan de test du lot 4 » dans la section du lot 4.

## Synthèse de fin de projet (10/12/2026)

Tout le projet est derrière l'interrupteur « Passerelles Invest » (Réglages
Rénovation, onglet Outils) : « Coupé », « Admins seulement (tests) » ou
« Tout le monde ». Coupé, l'application reste comme avant, à une exception
près : le libellé « Travaux estimés TTC (€) » de la fiche du bien (lot 4).

### Ce qui change pour les conducteurs et chargés d'affaires (Rénovation)

- Une fiche client Rénovation peut être reliée à l'investisseur Invest
  correspondant (lot 1), et une fiche peut être proposée à l'Invest.
- Un bien acheté côté Invest arrive dans la Rénovation sous forme
  d'opération, avec sa provenance (bien, budget figé, acquéreur) et une
  notification au chargé d'affaires (lot 2).
- Au chiffrage, un encart rappelle le budget Invest de l'opération et passe
  en orange si le devis le dépasse, sans rien bloquer (lot 4).

### Ce qui change pour l'équipe Invest

- Sur la fiche du bien : l'avancement des travaux, les devis signés, ce qui
  est facturé et réglé, avec des notifications aux étapes clés (lot 3).
- Le budget transmis, les devis signés et, à la fin des travaux, le coût réel
  total, avec les écarts au budget (lot 4). Jamais d'heures, de détail des
  coûts ni de marge.

### Ce qui change pour la direction

- Page Finance Invest (admin et direction) : la liste des biens transmis avec
  budget, devis et coût réel, et les écarts en % (lot 4).

### Chiffres avant / après

- Coût réel des opérations (page Opérations), recalculé avant et après la
  mise en commun du chargement (lot 4), sur les vraies données lues le
  10/12/2026 : 40 opérations, 83 chantiers, total 429 997,30 € avant comme
  après, 0,00 € d'écart sur chaque chantier.
- Base au 10/12/2026 : aucun bien encore transmis, aucune fiche client
  encore reliée : les écrans des passerelles n'affichent rien de réel avant
  la première utilisation.
- Seuls 8 des 46 chantiers démarrés ont l'étape « Devis signé » validée
  dans leur cycle de vie (requête du 09/12/2026).

### Points en suspens

- Faire importer les devis signés manquants côté Rénovation (règle stricte
  du devis signé, lot 3).
- Avoirs fournisseurs : comptés dans les exports, pas dans les écrans (lot 4).
- Interrupteur sur « Admins seulement (tests) » : passer à « Tout le monde »
  après les essais.

### Entrées du journal des mises à jour

- Lot 1 : « Passerelles Invest ↔ Rénovation : relier une même personne des
  deux côtés (désactivé par défaut) »
- Lot 2 : « Passerelles Invest ↔ Rénovation : transmettre un bien acheté à
  la Rénovation (désactivé par défaut) »
- Lot 3 : « Passerelles Invest ↔ Rénovation : l'Invest suit les travaux d'un
  bien transmis (désactivé par défaut) »
- Lot 4 : « Passerelles Invest ↔ Rénovation : budget Invest, devis et coût
  réel d'un bien transmis (désactivé par défaut) »
