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
| 1 | Renommage « Saisie commande » → « Scanner un document » (libellés seulement, identifiant de page `capture-cmd` inchangé) | à faire | contrôles verts | nouveau nom dans les menus ; mêmes rôles ayant accès (config en base inchangée) | |
| 2 | Scan de facture de chantier par un administrateur, enregistrée dans Rapprochement factures | à faire | contrôles verts (+ migration additive si nécessaire) | facture scannée visible dans Rapprochement factures ; coûts des 34 chantiers identiques | |
| 3 | Choix Chantier / Frais généraux (admin) pour tickets et factures ; onglet Tickets de caisse en consultation seule | à faire | contrôles verts | ticket et facture de frais généraux enregistrés depuis Scanner un document ; encours et coûts chantier inchangés | |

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

## Comptes rendus

