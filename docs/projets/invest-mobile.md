# Projet : Profero Invest pensé pour le téléphone

Préparé par Claude le 16/12/2026 à la demande de Matthieu (« Peux-tu
travailler sur l'ergonomie de l'application Invest sur le téléphone portable.
Je veux que l'application soit intuitive et donne envie aux collaborateurs de
l'utiliser »). Sections ci-dessous rédigées par Claude d'après ses réponses du
16/12/2026, puis **validées par Matthieu le 16/12/2026** (« Oui je valide, tu
peux enchaîner ») : Claude ne les modifie plus.

---

<!-- Sections de Matthieu : Claude ne les modifie jamais une fois validées. -->

## Objectif métier

Les collaborateurs de Profero Invest (commerciaux, conseillers, direction)
doivent avoir envie d'ouvrir l'application sur leur téléphone : entre deux
rendez-vous, en visite dans un bien, en prospection. Aujourd'hui trois choses
les freinent : des écrans cassés (éléments coupés, boutons trop petits), trop
d'étapes pour une action simple, et trop de pages où l'on se perd.

But : sur téléphone, on sait tout de suite quoi faire, et les gestes de tous
les jours (appeler, noter un échange, relancer, enregistrer un bien, prendre
une photo) se font en quelques secondes, au pouce.

Pages repensées en priorité :

1. Prospection et CRM Clients ;
2. Sourcing, Biens, Opportunités ;
3. Visite sur place : État des lieux, photos de visite, Urbanisme.

Les autres pages (Tableau de bord, Simulateur, Finance, Suivi financier,
Actualités, Admin) sont rendues lisibles et utilisables, sans être repensées.

## Règles et invariants

- Aucun changement à l'affichage sur ordinateur, sauf correction d'un défaut
  évident (noté au journal).
- Aucun calcul, aucun chiffre, aucune donnée existante modifiés. Tout ce qui
  est possible sur ordinateur reste accessible sur téléphone.
- Aucune modification des droits d'accès : qui voit quelle page ne change pas.
- Ce qui existe déjà pour le téléphone (barre du bas, saisie de l'état des
  lieux avec photos) est conservé et sert de point de départ.
- Les raccourcis ajoutés (appel, saisie rapide, photo, dictée) enregistrent
  dans les mêmes fiches et les mêmes historiques que la saisie classique :
  pas de données en double.

## Hors périmètre

- Profero Rénovation (déjà traité en décembre 2026) et Profero Plan.
- Le portail client et les pages publiques d'opportunités.
- Toute nouvelle fonctionnalité autre que les raccourcis listés à l'étape 4.

## Description des étapes

1. **Relevé de départ** — chaque page Invest passée en revue au format
   téléphone : ce qui est cassé, le nombre d'étapes des gestes courants, les
   endroits où l'on se perd. Le relevé est présenté à Matthieu.
2. **Base commune** — plus rien de coupé, tout défile, boutons assez grands
   pour le doigt, fenêtres en plein écran, menu du bas clarifié.
3. **Accueil « ma journée »** — à l'ouverture sur téléphone : rendez-vous,
   relances et actions à faire aujourd'hui, avec accès direct à la fiche.
4. **Raccourcis du téléphone** :
   - appeler / SMS / e-mail en un geste depuis une fiche, puis noter le
     résultat aussitôt ;
   - bouton « + » toujours visible : nouveau prospect, compte rendu d'appel,
     relance, bien repéré, en quelques champs ;
   - photo et dictée vocale directement dans une fiche.
5. **Pages clés repensées, une par une** — Prospection, CRM Clients, Sourcing,
   Biens, Opportunités, État des lieux, Urbanisme : présentation en cartes,
   l'essentiel d'abord, le détail à la demande.
6. **Autres pages** — vérifiées lisibles et utilisables sur téléphone.

Chaque étape est mise en ligne séparément.

## Validation automatique

(vide : règle par défaut de `CLAUDE.md`)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.

Découpage affiné le 16/12/2026 d'après le relevé (`invest-mobile-releve.md`).
Ordre d'exécution (revu le 16/12/2026, Prospection d'abord) : 2a → 2b → 2c →
4a → 7a → 5a → 7b → 5b → 3 → 4b → 4c → 8 →
9a → 9b → 5c → 6a → 9c → 9d → 10a → 10b → 6b → 11a → 11b → 12.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Relevé de départ : toutes les pages Invest en 390 × 844 | en ligne (document) | présenté à Matthieu | `invest-mobile-releve.md` | — |
| 2a | Coque : bouton Profero AI qui ne recouvre plus les fenêtres, boutons et champs ≥ 40 px, barre du haut, libellés de la barre du bas, tuiles compactes | en ligne | automatique | Contrôles verts ; bloquant n° 1 du relevé levé | #734 |
| 2b | Règle unique « fenêtre plein écran sur téléphone » pour la trentaine de fenêtres Invest, tiroir « Traiter » du Tableau de bord ; + nouvel ordre de la barre du bas (2d) | en ligne | automatique | Contrôles verts ; fenêtres du relevé tenant dans 390 × 844 (rendu fictif) | #737 |
| 2c | Débordements : Suivi financier (onglets inatteignables), Urbanisme (en-tête), Admin, Finance, fiche bien | en ligne | automatique | Bloquant n° 5 levé | #744 |
| 2d | Ordre de la barre du bas : Accueil, Prospection, CRM, Biens, Plus (État des lieux dans « Plus ») | en ligne (avec 2b) | automatique | Prospection accessible sans passer par « Plus » | |
| 4a | Prospects : « Appelé » depuis la fiche et le pipeline, lien SMS (menée avec 7a) | en ligne | automatique | L'échange noté apparaît dans l'historique existant | #750 |
| 3 | Accueil « ma journée » = vue téléphone du Tableau de bord | en ligne | automatique ; arrêt si nouvelle page à déclarer dans les accès | Rendez-vous, relances et actions du jour depuis les données existantes | #766 |
| 7a | Prospection : listes repensées (en-tête compact, cartes) (menée avec 4a) | en ligne | automatique | Première fiche visible dès le premier écran | #750 |
| 5a | Regrouper les enregistrements création / appel / relance de Prospection dans un module commun (préalable au « + ») | en ligne | automatique | Contrôles verts ; aucun changement visible | #756 |
| 7b | Prospection : fiche prospect repensée (lot 1, avec 5b) | en ligne | automatique | Bloquant n° 4 levé | #762 |
| 5b | Bouton « + » en bas à droite : prospect, compte rendu d'appel, relance ; le bouton Profero AI lui laisse la place (barre du haut) | en ligne | automatique | Chaque saisie retrouvée dans la page classique | #762 |
| 4b | Clients : appel depuis la liste, puis note | en ligne | automatique | Idem 4a | #766 |
| 4c | Relance datée directement sur la fiche client | en ligne en partie ; reste en attente de Matthieu (client sans mission, « + » pour les clients) | automatique ; migration additive seulement si aucun rangement existant ne convient | Relance visible dans « ma journée » et dans les actions du CRM | #766 |
| 8 | CRM Clients : finitions | en ligne | automatique | Défauts du relevé levés | #766 |
| 9a | Biens : liste en cartes, statut modifiable depuis la liste | en ligne | automatique | Bloquant n° 3 levé | #767 |
| 9b | Biens : fiche et Visite terrain | en ligne | automatique | Bloquant n° 2 levé | #767 |
| 5c | Bouton « + » : bien repéré | en ligne | automatique | Bien retrouvé dans la page Biens | #767 |
| 6a | Photo dans une fiche bien (rangement existant) | en ligne | automatique | Photo retrouvée dans la fiche | #767 |
| 6c | Photo dans une fiche prospect et client : nouveau rangement de photos | en attente de Matthieu (arrêt après le lot 3) | migration additive + `profero_collaborateurs_seulement` vérifiée ; ARRÊT si une autre règle d'accès est nécessaire | Photo retrouvée dans la fiche |  |
| 9c | Dossier investisseur | en attente de Matthieu (arrêt après le lot 3) | automatique | Page tenant dans l'écran | |
| 9d | Sourcing et Opportunités | en attente de Matthieu (arrêt après le lot 3) | automatique | Défauts du relevé levés | |
| 10a | État des lieux : finitions | en attente de Matthieu (arrêt après le lot 3) | automatique | Idem | |
| 10b | Urbanisme | en attente de Matthieu (arrêt après le lot 3) | automatique | Idem | |
| 6b | Dictée vocale (repli : dictée du clavier si non fiable sur iPhone) | en attente de Matthieu (arrêt après le lot 3) | automatique | Note dictée enregistrée dans la fiche | |
| 11a | Tableau de bord, Actualités, Simulateur, Admin | en attente de Matthieu (arrêt après le lot 3) | automatique (Admin : lisibilité seulement, aucun droit modifié) | Plus aucun bloquant | |
| 11b | Finance et Suivi financier | en attente de Matthieu (arrêt après le lot 3) | automatique | Idem | |
| 12 | Synthèse de fin de projet | en attente de Matthieu (projet arrêté après le lot 3, état des lieux écrit en fin de fichier) | — | Synthèse écrite ici et dans la conversation | — |

## Journal des décisions

- **16/12/2026** — Demande de Matthieu : ergonomie de Profero Invest sur
  téléphone, application intuitive qui donne envie. Demande trop grosse pour
  une session : transformée en fichier projet. Réponses de Matthieu aux
  questions de cadrage :
  - pages clés : Prospection et CRM Clients ; Sourcing, Biens, Opportunités ;
    visite sur place (État des lieux, photos, Urbanisme) ;
  - niveau de changement : repenser l'usage mobile (pas seulement adapter) ;
  - freins : affichage cassé, trop d'étapes, on s'y perd ;
  - raccourcis voulus : appel / SMS / e-mail en un geste, saisie rapide,
    photo et dictée.
- **16/12/2026** — Constat à la lecture du code : une barre du bas existe déjà
  sur téléphone (ordre de priorité propre au mobile), des liens d'appel
  existent dans Prospection, et l'État des lieux sait déjà prendre des photos.
  Le projet part de là, il ne repart pas de zéro.
- **16/12/2026** — Point d'attention : la session n'a pas d'identifiants pour
  ouvrir l'application connectée. Comme pour le projet mobile Rénovation, la
  vérification visuelle passe par la lecture du code et par des rendus avec
  données fictives, toujours présentés comme tels.
- **16/12/2026** — Point d'attention : l'accueil « ma journée » est prévu
  comme la vue téléphone du Tableau de bord existant, pour ne toucher à aucun
  droit d'accès. S'il fallait une page à part, c'est un arrêt obligatoire.
- **16/12/2026** — Plan et règles validés par Matthieu : « Oui je valide, tu
  peux enchaîner ». Les étapes 2 à 6 sont menées en autonomie une fois le
  relevé présenté ; les arrêts obligatoires de `CLAUDE.md` restent valables.
  Tâche 1 (relevé) lancée, livrable attendu : `invest-mobile-releve.md`.
- **16/12/2026** — Relevé terminé. Découpage affiné (tâches 2, 4, 5, 6, 7, 9,
  10, 11 scindées) et ordre revu : la coque d'abord, puis Prospection, car
  c'est la priorité n° 1 et la page la plus touchée. Raison de la tâche 5a :
  le bouton « + » doit écrire par le même chemin que la page, sinon on crée
  des doublons de logique.
- **16/12/2026** — Questions posées à Matthieu (réponses attendues) :
  1. barre du bas « Accueil, Prospection, CRM, Biens, Plus », État des lieux
     passant dans « Plus » ? 2. « visite sur place » = visite d'un bien à
  acheter, état des lieux d'un logement loué, ou les deux ? 3. photos sur les
  biens seulement, ou aussi sur prospects et clients ? 4. relance datée
  directement sur la fiche client ? 5. bouton AI ou bouton « + » en bas à
  droite ?
- **16/12/2026** — Réponses de Matthieu aux cinq questions :
  1. barre du bas « Accueil, Prospection, CRM, Biens, Plus » : oui ;
  2. « visite sur place » = visite d'un bien à acheter (Biens → Visite
     terrain). L'État des lieux (logement loué) n'est donc plus une page
     prioritaire : la tâche 10a reste en simples finitions ;
  3. photos aussi sur les fiches prospects et clients → tâche 6c ajoutée
     (nouveau rangement ; seule la pose de `profero_collaborateurs_seulement`
     peut se faire sans arrêt) ;
  4. relance datée sur la fiche client : oui → tâche 4c ajoutée ;
  5. le bouton « + » prend la place en bas à droite ; le bouton Profero AI
     se déplace (barre du haut sur téléphone).
- **16/12/2026** — Tâche 2d regroupée avec 2b : trop petite (un ordre de
  liste) pour justifier un cycle complet de contrôles à elle seule.
- **16/12/2026** — Reports issus de la tâche 2a : tiroir « Traiter » du
  Tableau de bord → 2b ; boutons écrits à la main dans les pages (hors base
  commune) → tâches de pages (7a, 7b…) ; tuiles à long texte encore hautes →
  7a, 8, 9d ; réserve de bas de page à augmenter quand le « + » arrive → 5b ;
  tableaux étroits du Simulateur à regarder → 11a.
- **16/12/2026** — Après une fusion, la branche de travail est remise à jour
  en y intégrant `main` (pas de réécriture d'historique : refusée par la
  configuration).
- **16/12/2026** — Reports issus de la tâche 2b : marges intérieures des
  fenêtres et formulaires à deux colonnes (« Nouveau contact », « Nouveau
  bien ») → tâches de pages (8, 9a) ; bouton « Fermer » étiré et lien d'appel
  du tiroir « Traiter » → 3 ; bouton « + » à coordonner avec le masquage du
  menu du bas quand une fenêtre est ouverte → 5b. D'autres sessions fusionnent
  en parallèle (CRM) : conflits attendus sur le Journal des MAJ, résolus en
  gardant toutes les entrées.
- **16/12/2026** — Demande de Matthieu : « Continue avec Prospection ».
  Ordre revu : après 2c, tout Prospection s'enchaîne (4a, 7a, 5a, 7b, 5b) ;
  l'accueil « ma journée » (3) passe après.
- **16/12/2026** — Tâches 4a et 7a menées ensemble (une seule demande de
  fusion) : elles touchent les mêmes listes de `Prospection.jsx`, et 4a est
  à moitié faite (le bouton « Appelé » existe déjà dans « Ma journée »).
- **16/12/2026** — Reports issus de la tâche 2c : ligne d'aide « tableau
  large » affichée même quand le tableau tient dans l'écran → 11b ; ligne
  d'une offre dans Finance corrigée à la lecture du code, non affichée (aucune
  offre fictive) → à regarder en 11b ; grille des simulations d'un bien → 9b.
- **16/12/2026** — Coupure technique pendant 4a + 7a (exécution du
  sous-agent interrompue au milieu des modifications). État réel vérifié :
  rien de commité ni poussé, modifications intactes ; tâche reprise par le
  même sous-agent et menée à terme.
- **16/12/2026** — Reports issus de 4a + 7a : pied collant de la fiche
  prospect trop haut (~200 px) et message « Fiche modifiée » → 7b ; barre des
  vues flottante qui recouvre le bas d'une carte, titre « Prospection » collé
  au bouton « Actions » (constatés sur les captures fictives) → 7b ; bouton
  « + » à coordonner avec la barre des vues et le bandeau « noter l'appel »
  → 5b. Question ouverte pour Matthieu, non bloquante : « Remise à plat » est
  derrière « Actions » sur téléphone, à laisser ainsi ?
- **16/12/2026** — Réponse de Matthieu : « Remise à plat » rangé derrière
  « Actions » sur téléphone, « Oui ça me convient, continue ». Question close.
- **16/12/2026** — Décision de Matthieu : « Raccourcis le travail sur
  sous-agent, je n'aurai pas assez de limite de travail sinon ». Dérogation,
  pour ce projet, à la règle « la session principale pilote et ne code pas » :
  - les tâches restantes sont regroupées en lots plus gros (moins de cycles) ;
  - consignes courtes, pas de rendu fictif systématique : seulement quand une
    page est repensée et qu'une capture est utile à Matthieu ;
  - rapports courts ; les petites tâches sont faites directement par la
    session principale ;
  - la tâche 5a en cours est terminée au plus court (sans composants
    réutilisables si ce n'est pas déjà fait).
  Contrepartie assumée : moins de vérification à l'écran avant mise en ligne ;
  les contrôles GitHub restent la règle, et le retour de Matthieu sur un vrai
  téléphone compte davantage.
- **16/12/2026** — Décision de Matthieu : « Arrête-toi après le lot 3 ».
  Lots restants : lot 1 = 7b + 5b (fiche prospect, bouton « + ») ; lot 2 =
  3 + 4b + 4c + 8 (accueil « ma journée », appel et relance datée client,
  finitions CRM) ; lot 3 = 9a + 9b + 5c + 6a (Biens : liste, fiche, Visite
  terrain, « + » bien repéré, photos sur un bien). ARRÊT après le lot 3 :
  les tâches 6b, 6c, 9c, 9d, 10a, 10b, 11a, 11b passent « en attente de
  Matthieu » et ne sont pas commencées sans nouvelle demande de sa part.
- **16/12/2026** — Reports issus du lot 1 : le « + » ne propose que les
  prospects en cours (pas les clients du CRM) → lot 2 (appel et relance
  client) ; « + » qui recouvre le coin d'une carte pendant le défilement,
  case vide dans les boutons de tête de fiche, compteur d'historique qui
  affiche 5 au lieu du total → finitions, non planifiées (à signaler dans la
  synthèse).
- **16/12/2026** — Lot 2 : la relance datée (4c) est rangée dans les actions
  existantes de la mission en cours (`invest_mission_actions`), sans
  migration. Deux restes, qui demandent une décision de Matthieu et ne sont
  pas traités : (a) relance pour un client SANS mission en cours — la règle
  existante veut qu'une action appartienne à une mission ; l'autoriser
  demande soit de lever cette règle, soit un nouveau rangement (migration) ;
  (b) bouton « + » étendu aux clients. Autres reports : liste Synthèse du CRM
  qui commence loin (~1 200 px en rendu fictif) ; accueil limité aux 1 000
  prospects les plus récents et 700 actions lus par le Tableau de bord (non
  mesuré sur la base) ; ordre des prospects de l'accueil sans le score de
  priorité de Prospection ; `crm/CrmCartes.jsx` n'est plus utilisé.
- **16/12/2026** — Correction après le lot 3, faite par la session
  principale : le statut changé depuis une carte de bien réécrivait toute la
  fiche (adresse regéocodée, prix, notes) à partir de la carte affichée, au
  risque d'écraser une modification récente d'un collègue. C'était la
  consigne donnée (« même enregistrement que la fiche »), et elle était
  mauvaise. Désormais `changerStatutBien` n'écrit que le statut (et garde
  l'étape d'offre d'un ancien statut, comme le formulaire). Le contrôle
  `verif-mobile-invest-biens` a été adapté et lancé une fois en local pour
  cette correction.
- **16/12/2026** — ARRÊT du projet après le lot 3, comme décidé par Matthieu.
  Rien n'est repris sans nouvelle demande. État des lieux en fin de fichier.

## Comptes rendus

### Tâche 1 — Relevé de départ (16/12/2026)

Relevé complet dans `invest-mobile-releve.md`. Méthode : lecture du code et
affichage en 390 × 844 avec données fictives (toutes les mesures sont des
exemples issus des tests, données fictives). Non vérifié : vraies données,
autres rôles qu'admin, vrai téléphone.

Principaux constats : toutes les pages défilent et le CRM Clients est déjà
correct ; cinq bloquants (bouton Profero AI par-dessus les boutons
d'enregistrement, Visite terrain hors écran, liste des biens de 1 240 px de
large, fiche prospect de plus de 4 écrans, onglets du Suivi financier
inatteignables) ; Prospection rangée derrière « Plus » ; 6 à 9 boutons sur 10
de moins de 40 px. Gestes les plus longs : enregistrer un bien repéré (9 à 15
étapes), créer un prospect (7 à 8), ajouter une photo de visite (6 à 7),
changer le statut d'un bien (6), noter un appel depuis la fiche prospect (6).

### Tâche 2a — Coque (16/12/2026) — en ligne, demande de fusion #734

Sur téléphone seulement : le bouton rond Profero AI n'est plus affiché
(Profero AI s'ouvre par l'icône de la barre du haut), le coin bas-droite est
libre pour le futur « + » ; boutons et champs de la base commune à 40 px ;
champs à 16 px ; icônes du haut à 40 px ; libellés du menu du bas à 11 px,
plus aucun coupé ; tuiles d'en-tête compactes. Aucun calcul, donnée, droit ni
migration.

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Vérifié
en rendu fictif 390 × 844 (exemple issu des tests, données fictives) : 0 bouton
ni champ de la base commune sous 40 px sur les pages mesurées, aucune page
élargie. Non vérifié : vrai téléphone (effet anti-zoom iPhone), vraies données,
autres rôles qu'admin, application ouverte connectée.

### Tâche 2b (+ 2d) — Fenêtres et menu du bas (16/12/2026) — en ligne, demande de fusion #737

Sur téléphone seulement : 25 fenêtres Invest s'ouvrent en plein écran, leur
contenu défile, les boutons d'action ne sont plus masqués ; le menu du bas
s'efface tant qu'une fenêtre est ouverte ; le tiroir « Traiter » du Tableau de
bord ne passe plus sous le menu. Menu du bas : Accueil (= Tableau de bord),
Prospection, CRM Clients, Biens, Plus ; État des lieux dans « Plus ». Aucun
calcul, donnée, droit ni migration. La fenêtre de suivi de Prospection, qui
sert aussi d'écran de blocage des commerciaux, passe en plein écran et reste
non fermable (comportement inchangé).

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Vérifié
en rendu fictif 390 × 844 (exemple issu des tests, données fictives) : menu du
bas dans le nouvel ordre ; 6 fenêtres ouvertes, toutes en 390 × 844, défilent,
aucun bouton recouvert. Non vérifié : les 19 autres fenêtres à l'écran (même
règle, tenue par le contrôle automatique), vrai téléphone, vraies données,
autres rôles qu'admin.

### Tâche 2c — Débordements (16/12/2026) — en ligne, demande de fusion #744

Sur téléphone seulement : les quatre onglets du Suivi financier sont
atteignables (même règle pour le Simulateur) ; en-tête d'Urbanisme, Finance,
Admin et fiche d'un bien tiennent dans l'écran ; les grands tableaux de
chiffres restent dans un cadre à faire glisser, signalé par une ligne d'aide.
Admin, onglet Accès : affichage seulement, aucun droit modifié. Aucun calcul,
chiffre, donnée ni migration.

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Vérifié
en rendu fictif 390 × 844 avant / après (exemple issu des tests, données
fictives) : Admin 492 px → 390, fiche bien 416 px → 390, onglets du Suivi
financier cliqués un par un. Non vérifié : vrai téléphone, vraies données
(noms longs, nombreuses offres), autres rôles qu'admin, Simulateur avec un
projet ouvert, ligne d'une offre dans Finance.

### Tâches 4a + 7a — Prospection : appel, SMS, listes (16/12/2026) — en ligne, demande de fusion #750

Sur téléphone seulement : sous chaque prospect de toutes les vues, boutons
Appeler, SMS, E-mail, Appelé (44 px) ; « Appelé » ouvre la fenêtre existante
et enregistre par la fonction existante (aucun nouveau chemin d'écriture) ;
sans numéro, case inactive « Pas de numéro » ; bandeau facultatif « noter le
résultat ? » après un appel ; en-tête compact (4 chiffres sur une ligne,
explication dépliable, « non dispo. » pour une valeur absente) ; recherche
toujours visible, bouton « Filtres (n) » ; vue Liste en cartes ; barre des
vues en bas (Ma journée, Pipeline, Liste, Planning, Autres). Aucun calcul,
donnée, droit ni migration.

Étapes : appeler un prospect 2 → 1 depuis n'importe quelle carte ; noter un
appel 6 + trois écrans de défilement → 5 ; SMS impossible → 1.

Rendu fictif 390 × 844 (exemple issu des tests, données fictives) : distance
du haut de page au premier prospect, Pipeline 988 px → 276 px, Ma journée
860 px → 265 px, Liste 172 px ; boutons de moins de 40 px, 13 sur 28 → 0 sur
45. Captures : `captures/invest-mobile/prospection-*-fictif.png`.

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Non
vérifié : enregistrement réel d'un appel (chemin existant inchangé), vrai
téléphone, vraies données, rôle commercial, vues Planning et Par conseiller à
l'écran.

### Tâche 5a — Enregistrements de Prospection regroupés (16/12/2026) — en ligne, demande de fusion #756

Rien de visible. Création d'un prospect, compte rendu d'appel, relance,
changement d'étape, classement perdu et historique sortis de `Prospection.jsx`
vers `prospectionSaisie.mjs` (règles) et `prospectionEnregistrements.js`
(écritures). Preuve : contrôle de 22 vérifications ; comparaison avant / après
de 23 gestes sur ordinateur en affichage fictif, mêmes écritures dans le même
ordre (exemple issu des tests, données fictives). Non comparés au format
téléphone : création et « Appelé ». 18 contrôles verts, déploiement terminé.

Pour 5b : `enregistrerFicheProspect`, `enregistrerAppelProspect`,
`planifierRelanceProspect`, `classerPerduProspect` (contexte `{ supabase,
profil }`), composants `FenetreAppel` et `FenetrePerte`. Points laissés tels
quels : messages d'erreur qui citent des « blocs de la fiche » ; une relance
réécrit toute la fiche à partir de la ligne affichée (comportement existant).

### Lot 1 — Fiche prospect et bouton « + » (7b + 5b) (16/12/2026) — en ligne, demande de fusion #762

Sur téléphone seulement. Fiche prospect : étape, prochaine action, boutons
d'appel en tête ; « Ajouter un échange » et 5 derniers échanges ; 9 blocs
repliés ; pied sur une ligne. Bouton « + » sur toutes les pages Invest (si
l'utilisateur a déjà accès à Prospection) : nouveau prospect en 6 gestes,
noter un appel, planifier une relance, par les fonctions de la tâche 5a (aucun
nouveau chemin d'écriture) ; un doublon n'est jamais créé sans confirmation.
Aucun droit, calcul ni migration.

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Rendu
fictif 390 × 844 (exemple issu des tests, données fictives) : fiche de 1,6
écran (plus de 4 avant), « Ajouter un échange » à 450 px du haut, aucun bouton
sous 40 px. Non vérifié : aucun enregistrement réel par le « + », vrai
téléphone, rôle commercial. Captures : `captures/invest-mobile/fiche-prospect-*`
et `saisie-rapide-*` (fictif).

### Lot 2 — Accueil « ma journée » et CRM Clients (3 + 4b + 4c + 8) (16/12/2026) — en ligne, demande de fusion #766

Sur téléphone seulement (sauf le bouton « Fermer » du tiroir « Traiter »,
corrigé aussi sur ordinateur : défaut évident). Accueil : « Bonjour … » puis
« À faire aujourd'hui » (rendez-vous, relances prospects, actions clients en
retard ou dus aujourd'hui), avec Appeler et accès à la fiche ; le Tableau de
bord existant suit. Lignes issues des règles existantes (`journeeConseiller`,
`planningActions`, `prospectionRelances.mjs`), réunies dans
`accueilJournee.mjs`, sans recalcul. CRM Clients : Appeler / SMS / E-mail sur
chaque ligne, puis « Noter l'échange » par la saisie de note existante ;
« ＋ Relance datée » sur la fiche client (mission en cours requise) ;
finitions (tuiles, boutons ≥ 40 px, « Nouveau contact » sur une colonne).
Appeler un client : 2 étapes → 1. Aucune migration, aucun droit.

Vérifié pour de vrai : 18 contrôles verts après une correction (3 contrôles
CRM rouges au premier passage), fusion, déploiement terminé. Rendu fictif
390 × 844 (exemple issu des tests, données fictives) : 6 lignes à l'accueil,
aucun bouton sous 40 px, aucun débordement. Non vérifié : enregistrement réel
d'une relance ou d'une note, vrai téléphone, vraies données, rôle commercial.
Captures : `captures/invest-mobile/accueil-ma-journee-fictif.png`,
`crm-clients-appel-fictif.png`.

### Lot 3 — Biens (9a + 9b + 6a + 5c) (16/12/2026) — en ligne, demande de fusion #767, puis correction du statut

Sur téléphone seulement. Liste des biens en cartes (recherche, « Filtres (n) »,
carte Google Maps repliée derrière « Carte »), statut modifiable sur la carte ;
fiche : « Photo », « Modifier », « ••• » (« Supprimer » à part, toujours
confirmé) ; Visite terrain et simulations sur une colonne ; « Photo » ouvre
l'appareil photo et range la photo par l'envoi existant des photos de visite ;
« Bien repéré » dans le « + » (création comme « Nouveau bien », statut « À
qualifier »), visible pour qui a déjà la page Biens. Enregistrement d'un bien
sorti à l'identique dans `bienEnregistrement.js`. Aucune migration, aucun droit.

Étapes : enregistrer un bien repéré 9 à 10 → 5 à 6 ; changer le statut 6 → 3 ;
ajouter une photo de visite 6 à 7 → 4.

Vérifié pour de vrai : 18 contrôles verts, fusion, déploiement terminé. Rendu
fictif 390 × 844 (exemple issu des tests, données fictives) : 5 cartes, rien
hors écran, aucun bouton sous 40 px. Non vérifié : aucun enregistrement réel
(statut, bien repéré, photo), appareil photo d'un vrai téléphone, rôle
commercial, carte Google Maps ouverte. Non fait : tableau de lots de l'onglet
Simulateur de la fiche (défile dans son cadre). Défaut existant laissé : sur
ordinateur, une liste de biens illisible s'affiche « Aucun bien trouvé ».
Captures : `captures/invest-mobile/biens-*-fictif.png`.

### État des lieux à l'arrêt du projet (16/12/2026)

Le projet est arrêté après le lot 3 à la demande de Matthieu ; ce n'est pas
une fin de projet.

**En ligne (téléphone seulement, sauf mention)** — demandes de fusion #734,
#737, #744, #750, #756, #762, #766, #767 :
- coque : boutons et champs à la taille du doigt, Profero AI en barre du haut,
  fenêtres en plein écran, plus de page qui déborde ;
- menu du bas : Accueil, Prospection, CRM Clients, Biens, Plus ;
- accueil « ma journée » ;
- Prospection : appel, SMS, « Appelé » sur chaque prospect, listes en cartes,
  fiche repensée ;
- bouton « + » : nouveau prospect, noter un appel, planifier une relance,
  bien repéré ;
- CRM Clients : appel en une touche, note, relance datée (mission en cours) ;
- Biens : liste en cartes, statut sur la carte, fiche, Visite terrain, photo
  en un geste.

**Gestes (comptés dans le code et en rendu fictif, non chronométrés)** :
appeler un prospect 2 → 1 ; appeler un client 2 → 1 ; créer un prospect 7 à 8
→ 6 ; noter un appel depuis la fiche 6 + défilement → 5 ; enregistrer un bien
repéré 9 à 10 → 5 à 6 ; changer le statut d'un bien 6 → 3 ; photo de visite
6 à 7 → 4 ; SMS impossible → 1.

**Jamais vérifié** : aucun enregistrement réel depuis les nouveaux raccourcis,
aucun vrai téléphone, aucun autre rôle qu'admin, aucune vraie donnée. La
session n'a pas d'identifiants ; tout l'affichage constaté l'a été sur données
fictives.

**En attente de Matthieu** : relance pour un client sans mission en cours ;
« + » étendu aux clients ; photos sur fiches prospects et clients (6c) ;
dictée vocale (6b) ; Dossier investisseur (9c) ; Sourcing et Opportunités
(9d) ; État des lieux (10a) ; Urbanisme (10b) ; Tableau de bord, Actualités,
Simulateur, Admin (11a) ; Finance et Suivi financier (11b).

**Défauts connus non traités** : le « + » recouvre le coin d'une carte ou un
bouton Appeler pendant le défilement ; liste Synthèse du CRM qui commence
loin ; accueil limité aux 1 000 prospects et 700 actions lus par le Tableau
de bord ; ordre des prospects de l'accueil sans le score de priorité ; case
vide dans les boutons de tête de fiche prospect ; compteur d'historique qui
affiche 5 au lieu du total ; ligne d'aide « tableau large » affichée même
quand le tableau tient ; `crm/CrmCartes.jsx` inutilisé.

**Entrées du Journal des MAJ** : une par mise en ligne visible (#734, #737,
#744, #750, #762, #766, #767).
