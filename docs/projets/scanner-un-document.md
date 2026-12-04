# Projet : Scanner un document

Rédigé par Claude le 04/12/2026 à partir des décisions de François dans la
conversation (validées par lui le 04/12/2026 : nom « Scanner un document »,
factures de chantier scannables, frais généraux et factures réservés aux
administrateurs).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Un seul endroit, sur le téléphone, pour photographier toute pièce d'achat :
bon de livraison, ticket de caisse, facture, qu'elle concerne un chantier ou
les frais généraux. La page « Saisie commande » devient « Scanner un
document ». Les ouvriers et conducteurs continuent à scanner leurs BL et
tickets de chantier exactement comme aujourd'hui ; les administrateurs peuvent
en plus y scanner les factures (chantier et frais généraux) et les tickets de
frais généraux, au lieu de passer par « Rapprochement factures » sur
ordinateur.

## Règles et invariants

- Coûts chantier inchangés : tout BL ou ticket déjà enregistré garde
  exactement son montant ; les 34 chantiers doivent rester identiques au
  centime (requête de coût du projet banque-et-factures).
- Une facture scannée arrive dans « Rapprochement factures » comme une
  facture reçue par les moyens actuels : même table, même lecture
  automatique, mêmes règles de rapprochement ; aucun circuit parallèle.
- Frais généraux (tickets et factures) et factures de chantier : scan réservé
  aux administrateurs. Les autres rôles ne voient aucun nouveau choix.
- Les factures et tickets de frais généraux ne vont jamais dans l'encours
  fournisseurs ni dans un coût chantier.
- Qui voit la page ne change pas : seul son nom change.
- Valeur illisible signalée, jamais remplacée par 0.

## Hors périmètre

- Les encaissements clients, la page Banque, la liaison bancaire (déjà en
  ligne).
- La lecture automatique elle-même (même service, pas de nouveau modèle).
- Donner l'accès à la page à de nouveaux rôles.

## Description des étapes

1. Renommer « Saisie commande » en « Scanner un document » partout où
   l'utilisateur voit ce nom (menu bureau, menu mobile, titre de page, textes
   qui y renvoient).
2. Factures de chantier : quand un administrateur scanne une facture, l'écran
   propose de l'enregistrer comme facture ; elle arrive dans « Rapprochement
   factures ». Pour les autres rôles, rien ne change (message actuel, à
   adapter au nouveau nom).
3. Frais généraux : un administrateur choisit « Chantier » ou « Frais
   généraux » pour un ticket ou une facture ; frais généraux = même
   enregistrement que l'onglet « Tickets de caisse » / « Frais généraux » de
   Rapprochement factures. L'onglet « Tickets de caisse » de Rapprochement
   factures devient consultation seule (plus de bouton de scan), avec un renvoi
   vers « Scanner un document ».

## Validation automatique

Règle par défaut de `CLAUDE.md`. La restriction aux administrateurs des
nouveaux choix (étapes 2 et 3) et le renommage sont décidés par François le
04/12/2026 : ils ne nécessitent pas de nouvel arrêt tant qu'ils ne changent
pas qui voit quelle page.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Renommage « Saisie commande » → « Scanner un document » (libellés seulement, identifiant de page `capture-cmd` inchangé) | en ligne | contrôles verts | nouveau nom dans les menus ; mêmes rôles ayant accès (config en base inchangée) | #400 |
| 2 | Scan de facture de chantier par un administrateur, enregistrée dans Rapprochement factures | en ligne | contrôles verts (+ migration additive si nécessaire) | facture scannée visible dans Rapprochement factures ; coûts des 34 chantiers identiques | #401 |
| 3 | Choix Chantier / Frais généraux (admin) pour tickets et factures ; onglet Tickets de caisse en consultation seule | en ligne | contrôles verts | ticket et facture de frais généraux enregistrés depuis Scanner un document ; encours et coûts chantier inchangés | #402 |
| 4 | Refonte de l'interface de Scanner un document (ordinateur et téléphone) : bandeau comme Banque / Tableau de bord, bouton principal « Scanner un document » au lieu de « Nouvelle commande », historique lisible (type BL/ticket/facture, chantier, montant, état, filtres rapides), bouton de scan toujours accessible sur téléphone ; aucune fonctionnalité ni donnée changée | à faire | contrôles verts | page refaite sur ordinateur et téléphone ; mêmes enregistrements, mêmes chiffres | |

## Journal des décisions

- 04/12/2026 — François : « Ah je pense plutôt que ça devrait être dans
  saisie commande ? Qu'on renommerait Scan BL / Tickets / Factures ou un truc
  dans le style ? » puis « Scanner un document, et oui » (nom retenu ; scan de
  factures de chantier réservé aux administrateurs) ; frais généraux réservés
  aux administrateurs (« oui », confirmant la décision du 02/12/2026).
- 04/12/2026 — Constat en base (`planning_config.access_pages_renovation`) :
  sur ordinateur, la page `capture-cmd` n'est attribuée qu'au rôle admin (plus
  l'auto-grant admin). Les ouvriers scannent depuis l'application mobile : la
  tâche 1 vérifie et renomme aussi ce point d'entrée, sans changer qui y a
  accès.

- 04/12/2026 — Tâche 1 : l'espace ouvrier (EspaceOuvrier) n'a aucun écran
  de scan de BL/ticket (seulement « Commande » = demandes de matériel). Le
  seul point d'entrée « téléphone » est la barre du bas des pages bureau
  (libellé court « Scanner »). Rien à renommer côté ouvrier. Le message
  « ressemble à une facture » ne cite pas « Saisie commande » : laissé tel
  quel, il sera adapté par la tâche 2.

- 04/12/2026 — François (capture de la page) : « J'aimerais bien également
  qu'on revoie l'interface et le design de cette page, il faut qu'elle reste
  aussi fonctionnelle et claire, et regarder également l'interface en version
  smartphone » → tâche 4 ajoutée, après la tâche 3 car les tâches 2 et 3
  modifient la même page.
- 04/12/2026 — Tâche 3 : doublon d'un ticket de frais généraux = message,
  rien n'est créé au premier appui ; un second appui « Enregistrer quand
  même » reste possible (règle existante de ticketsCaisse.mjs « proposer,
  jamais imposer » : deux pleins le même jour au même montant existent).
  Une facture de frais généraux en double (même fournisseur, même n°) reste
  refusée sans exception (règle existante). Sur téléphone, pas de création
  de fournisseur pour une facture de frais généraux (comme la tâche 2) :
  elle se fait depuis Rapprochement factures sur ordinateur.

## Comptes rendus

### Tâche 1 — Renommage (04/12/2026) — demande de fusion #400

- Renommé : libellé de la page dans Réglages → Accès (`src/access.js`, seul le
  texte change) ; barre latérale (« Scanner un document ») ; barre du bas sur
  téléphone (« Scanner », titre long « Scanner un document ») ; titre de la
  page ; titre de son aide ; messages qui y renvoyaient (Rapprochement
  factures, onglet Tickets de caisse ×4, erreur d'enregistrement d'un ticket,
  Commandes à passer ×2). Aucune occurrence visible dans `api/` ni
  `supabase/functions/`.
- Accès inchangé : identifiant `capture-cmd`, listes par défaut et
  configuration en base non touchées. En base, seule la liste du rôle admin
  contient `capture-cmd` (admin la reçoit aussi par l'auto-grant de fin de
  `loadAccessConfig`) ; conducteur, comptable, commercial, chargé d'affaires,
  super_admin et ouvrier ne l'ont pas.
- Contrôle ajouté : `scripts/verif-scanner-document.mjs` (workflow
  factures-v2) — nom visible, accès par défaut inchangé (admin + conducteur
  dans le code), plus de « Saisie commande » visible, entrée au journal.
- Journal des MAJ : entrée du 04/12/2026.
- Pour les tâches 2 et 3 : le rôle est connu dans CaptureCommandeMobile par
  `profil.role` (prop `profil` déjà passée par App.jsx, non utilisée pour
  l'instant ; App.jsx : `role = profil?.role || "commercial"`). Une facture de
  chantier s'enregistre dans RapprochementFactures.jsx (`confirmer`) :
  fichiers dans le bucket privé `factures-privees` (dossier factures/), ligne
  `factures` (statut `a_rapprocher`, `extraction` = lecture, `fichiers`),
  puis `facture_bl` et `facture_frais` ; lecture par `lireFacture`
  (couche texte puis IA `analyse-facture`, repli PDF → images).

### Tâche 2 — Scan des factures de chantier (admin) (04/12/2026) — demande de fusion #401

- Scanner un document (téléphone), administrateurs seulement
  (`profil.role === "admin"`) : choix « BL, ticket, commande » / « Facture »
  en haut de l'écran ; avec « Facture », lecture de la facture puis écran
  « Vérifier la facture » (fournisseur, n°, date, montant HT modifiables ; TVA
  et TTC affichés ; valeurs non lues signalées « illisible », jamais 0) et
  bouton « Enregistrer comme facture ». L'alerte « Ce document ressemble à une
  facture » propose aussi ce bouton aux admins. Après enregistrement :
  « Facture enregistrée — à rapprocher dans « Rapprochement factures » ».
  Facture déjà existante (même fournisseur, même n°) : message, rien créé.
- Autres rôles : aucun nouveau choix, message de l'alerte inchangé.
- Module partagé : `src/Renovation/factureScannee.mjs` (+ façade `.js`) et
  `src/Renovation/factureScanneeDonnees.js` (dépôt dans `factures-privees`,
  lecture couche texte puis IA, refus du doublon, insertion « à rapprocher »).
  Rapprochement factures (`confirmer`) appelle désormais le même module.
- Aucune migration, aucune policy, aucune fonction SECURITY DEFINER, aucun
  changement de `src/access.js`.
- Coûts chantier « avant » (requête sur la base réelle, 04/12/2026 : somme de
  `commande_lignes.prix_total` par chantier, hors bons de commande et accusés
  de réception) : 34 chantiers + 9 lignes sans chantier (244,83 €) ; ex.
  FOURMOND 001 8 487,23 ; TOM & CAMILLE R+1 8 589,18 ; DÉPOT 5 782,27. Le
  code ne touche ni `commandes`, ni `commande_lignes`, ni `facture_bl` /
  `facture_frais` ; recontrôle « après » dans le compte rendu de session.
- Coûts chantier « après » (requête sur la base réelle, relevé après la
  fusion de #401, même requête) : identiques au centime pour les 34
  chantiers et les 9 lignes sans chantier (244,83 / 244,83). Total
  85 628,71 / 85 628,71.

| Chantier | Avant (€) | Après (€) |
|---|---:|---:|
| (sans chantier) | 244,83 | 244,83 |
| 14 BOULEVARD DU ROI RENÉ | 2 092,55 | 2 092,55 |
| 8 RUE SAINT BLAISE - ENEDIS | 377,26 | 377,26 |
| ARTHUR - R+1 | 2 300,33 | 2 300,33 |
| ARTHUR - R+2 | 2 917,97 | 2 917,97 |
| ARTHUR - RDC | 1 141,93 | 1 141,93 |
| BRIOLLAY | 4 788,85 | 4 788,85 |
| BRIOLLAY APPT 1 | 106,23 | 106,23 |
| BRIOLLAY APPT 2 | 1 381,65 | 1 381,65 |
| BRIOLLAY APPT 3 | 456,01 | 456,01 |
| BRIOLLAY APPT 4 | 273,02 | 273,02 |
| BRIOLLAY APPT 5 | 282,51 | 282,51 |
| CHALONNES ENEDIS | 1 554,68 | 1 554,68 |
| DÉPOT | 5 782,27 | 5 782,27 |
| FOURMOND 001 | 8 487,23 | 8 487,23 |
| FOURMOND 101 | 7 447,32 | 7 447,32 |
| FOURMOND 102 | 5 162,99 | 5 162,99 |
| FOURMOND COMMUNS | 206,42 | 206,42 |
| GILDAS BAUGE 2 | 924,49 | 924,49 |
| KATHLEEN T2 | 2 828,15 | 2 828,15 |
| LAMARTINE | 60,43 | 60,43 |
| MAUDUIT | 4 792,49 | 4 792,49 |
| METOIS | 2 067,74 | 2 067,74 |
| MONTILLERS APPT 1 (T3) | 1 346,92 | 1 346,92 |
| MONTILLERS APPT 2 (T2) | 39,20 | 39,20 |
| MONTILLERS APPT 3 (STUDIO) | 74,81 | 74,81 |
| MONTILLERS APPT 4 (T2) | 87,29 | 87,29 |
| ROLAND | 136,16 | 136,16 |
| ROLAND - PLANCHER | 362,38 | 362,38 |
| TOM & CAMILLE R+1 | 8 589,18 | 8 589,18 |
| TOM & CAMILLE R+2 | 7 364,60 | 7 364,60 |
| TOM & CAMILLE RDC | 8 157,16 | 8 157,16 |
| TOURBOUTON 101 | 1 487,05 | 1 487,05 |
| TOURBOUTON 102 | 1 939,81 | 1 939,81 |
| TOURBOUTON CO-LIVING | 366,80 | 366,80 |
- Contrôle : `scripts/verif-scanner-document.mjs` (cas 7 à 12, données
  fictives) ; `verif-analyse-facture.mjs` lit aussi le module partagé.
- Journal des MAJ : entrée du 04/12/2026 « Scanner un document : les
  administrateurs peuvent scanner une facture de chantier ».
- Pour la tâche 3 : le choix « Document » (état `typeScan`) est l'endroit où
  ajouter « Chantier / Frais généraux » pour tickets et factures ;
  `enregistrerFactureFraisGeneraux` (facturesFraisGenerauxDonnees.js) et
  `lireFacture` / `deposerFichierFacture` (factureScanneeDonnees.js) sont
  réutilisables tels quels. L'onglet Tickets de caisse
  (`OngletTicketsCaisse.jsx`) a encore son propre bouton de scan.

### Tâche 3 — Frais généraux (admin) ; onglet Tickets de caisse en consultation (04/12/2026) — demande de fusion #402

- Scanner un document (téléphone), administrateurs seulement : sous le
  choix « BL, ticket, commande » / « Facture », nouveau choix « Concerne :
  Chantier / Frais généraux » (module pur `circuitScan` dans
  `factureScannee.mjs` ; non-admin → toujours le circuit habituel).
  - « BL, ticket, commande » + « Frais généraux » = ticket de frais
    généraux : écran `SaisieTicketFraisGeneraux.jsx`, c'est le code de
    l'ancien bouton de l'onglet Tickets de caisse (archivage
    `archiverPhotoFg`, lecture `analyse-facture`, règles `ticketsCaisse.mjs`,
    enregistrement `enregistrerTicketFg`). TTC obligatoire, catégorie
    proposée d'après le dernier ticket / facture du commerçant, valeur non
    lue « illisible » (jamais 0). Doublon possible : message, rien créé au
    premier appui, « Enregistrer quand même » au second.
  - « Facture » + « Frais généraux » : même lecture et mêmes fichiers que la
    tâche 2, puis l'écran de vérification de Rapprochement factures
    (`RevueFactureFraisGeneraux`) : fournisseur, n°, date, échéance, HT,
    TVA, TTC, catégorie (proposée d'après la dernière facture FG du
    fournisseur), note ; « Enregistrer et valider » ou « Enregistrer sans
    valider » → `enregistrerFactureFraisGeneraux` (doublon même
    fournisseur + même n° refusé, « Rien n'a été créé »). Les valeurs lues
    viennent de `valeursFactureFgDepuisLecture`, aussi utilisée par
    Rapprochement factures.
  - Ticket ou BL de chantier, facture de chantier : inchangés.
- Rapprochement factures, onglet Tickets de caisse : plus de bouton ni
  d'appareil photo ; liste, filtres et détail conservés ; encadré « Pour
  enregistrer un ticket : Scanner un document ». Code de saisie retiré de
  l'onglet (déplacé). Les fonctions « ticket de chantier » de
  `ticketsCaisseDonnees.js` (lecture analyse-commande, photo, enregistrement)
  ne sont plus appelées par aucun écran : laissées en place (module de
  données, contrôlé par verif-tickets-caisse), à retirer plus tard si
  François le souhaite.
- Aucune migration, aucune policy, aucune fonction SECURITY DEFINER,
  `src/access.js` inchangé.
- Coûts chantier (requête sur la base réelle, même requête que la tâche 2) :
  avant 85 628,71 € (34 chantiers + 9 lignes sans chantier 244,83) ; après
  (relevé une fois le code terminé, avant fusion) : identiques au centime,
  chantier par chantier. Recontrôle après fusion dans le compte rendu de
  session.
- Encours fournisseurs (calcul réel `encoursDuMailV2` exécuté sur les
  lectures de la base réelle, mêmes filtres que
  `encoursFournisseursLecture.mjs`) : avant total 19 850,37 € (REXEL
  14 839,36 ; ZOLPAN 2 515,74 ; Partedis 1 674,57 ; YESSS ELECTRIQUE
  447,64 ; WURTH 373,06 ; décembre 1 766,11). Recontrôle après fusion dans
  le compte rendu de session.
- Contrôles : `verif-tickets-caisse.mjs` (l'onglet ne scanne plus ; le scan
  des tickets FG passe par Scanner un document avec les mêmes règles ;
  message de doublon) et `verif-scanner-document.mjs` (cas 13 à 15, données
  fictives).
- Journal des MAJ : entrée du 04/12/2026 « Scanner un document : tickets et
  factures de frais généraux (administrateurs) ».
- Pour la tâche 4 : voir le compte rendu de session (structure de la page,
  composants réutilisables, pièges).
