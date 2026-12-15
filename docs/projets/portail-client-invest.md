# Projet : Portail client Profero Invest — version 2

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Historique de la version 1 (7 étapes d'octobre 2026) : `docs/project/PORTAIL-CLIENT-INVEST-PLAN.md`.

> Les sections de Matthieu ci-dessous sont **rédigées par Claude le 09/12/2026 à
> partir des réponses de Matthieu (19 questions de cadrage, puis 6 questions
> complémentaires et la demande sur les e-mails, le même jour)**. **Validées par
> Matthieu le 09/12/2026** : elles font foi, Claude ne les modifie plus.

---

<!-- Sections de Matthieu : Claude ne les modifie jamais (une fois validées). -->

## Objectif métier

Le portail client (`/espace-client`) devient le lieu unique d'échange entre un
client Profero Invest et son conseiller. En l'ouvrant sur son téléphone, le
client doit comprendre sans appeler :

- où en est son accompagnement, ce qui se passe maintenant et ce qui vient ;
- le travail fait pour lui : les biens que Profero a choisi de lui montrer, y
  compris ceux écartés et pourquoi — c'est la preuve de l'exigence de Profero ;
- les propositions d'investissement qui lui sont faites, et y répondre ;
- qui est son conseiller et comment le joindre ;
- l'actualité immobilière du jour (taux, banques, lois, jurisprudence).

Il échange avec son conseiller par un fil de messages dans le portail au lieu
d'e-mails éparpillés. Un administrateur peut voir l'écran exact du client sans se
connecter à son compte, pour vérifier et ajuster ce qui est montré.

Le quotidien immobilier est aussi publié sur le site de Profero Groupe.

Tous les e-mails reçus par les clients ont le même style, quel que soit leur
objet (invitation, pièces demandées, récapitulatif, proposition…).

## Règles et invariants

**Image et ton**
- Charte **bleu nuit et or** du groupe (comme les supports Opportunités), à la
  place du fond crème actuel.
- Pensé **téléphone d'abord**, confortable aussi sur ordinateur.
- Ton **chaleureux** (« Votre projet avance »), vouvoiement, jamais de jargon
  interne (« balle », « bloquée », « non concerné »).

**Ce que voit le client — rien par défaut**
- Règles de la version 1 inchangées : seuls les tâches, événements, documents et
  dossiers **choisis par Profero** sont visibles ; jamais d'honoraires internes,
  de notes internes, de vendeur, d'agence, de lien d'annonce, d'historique de
  négociation.
- **Biens** : le client ne voit que les biens que Profero choisit de lui montrer.
  Pas de compteur de tous les biens étudiés.
- **Bien écarté** : la raison est affichée (liste de motifs + précision
  éventuelle). Un bien montré comme écarté doit avoir une raison.
- **Critères de recherche** (budget, zone, rendement visé…) : visibles, non
  modifiables par le client.
- **Propositions d'investissement** : uniquement une version d'opportunité
  **validée** (admin ou direction, règles du projet Opportunités). L'adresse
  exacte est visible pour un client sous mission signée.
- Les chiffres d'une proposition sont ceux de la version validée (même service,
  même explication), présentés comme estimations prévisionnelles non garanties.

**Réponse à une proposition**
- Le client répond « Intéressé », « J'ai une question » ou « Pas pour moi »
  (avec un motif).
- Délai de réponse : **3 jours** au plus.
- « Intéressé » crée **une tâche pour le conseiller** et propose au client de
  **choisir lui-même un créneau** sur la page de réservation Google Agenda de son
  conseiller (jamais le calendrier iPhone). **Rendez-vous téléphonique par
  défaut.**
- **Sans réponse après 3 jours** : la proposition passe « Sans réponse », le
  client ne peut plus y répondre dans le portail, le conseiller reçoit une tâche
  de relance et le **responsable d'équipe est notifié**. Si la relance reste sans
  suite, le responsable d'équipe peut **confier le client à un autre conseiller** :
  **jamais automatiquement**, toujours par sa décision (un clic + confirmation).
- Le **responsable d'équipe** est une personne désignée par un admin ou la
  direction (réglage modifiable), pas un rôle entier.

**Échanges et notifications**
- Un **fil de messages** par client avec son conseiller, dans le portail, avec
  l'engagement affiché : **« Réponse sous 72 h ouvrées »**.
- E-mail au client : **un récapitulatif hebdomadaire** (pas d'e-mail à chaque
  événement), par la messagerie Profero.
- **Un seul modèle d'e-mail client** (charte bleu nuit et or, logo, signature du
  conseiller, pied de page identique) pour tous les e-mails envoyés aux clients
  Invest, quel que soit le canal d'envoi.
- Carte du conseiller : photo, téléphone, WhatsApp, prise de rendez-vous.

**Quotidien immobilier**
- Publication **du lundi au vendredi**, brouillons prêts à 7 h ; le **lundi
  matin**, un **récapitulatif du week-end** en plus. Même contenu pour tous.
- **Rien n'est publié sans validation humaine** : taux et actualité générale
  validés par un conseiller ; loi, fiscalité et jurisprudence validées par
  Matthieu.
- Résumés rédigés par Profero avec lien vers la source ; jamais de recopie
  d'article de presse. Mention « Information générale, ne constitue pas un conseil
  personnalisé » sur chaque article.
- Publié aussi sur le **site de Profero Groupe** (seulement les articles validés).

**Mode aperçu « Voir comme le client »**
- **Administrateurs seulement**, **lecture seule**, même écran que le client.

**Règles de `CLAUDE.md`**
- `profero_collaborateurs_seulement` sur toute nouvelle table ; l'ouverture au
  client se fait table par table, par des vues ou fonctions dédiées.
- Une impossibilité reste visible : une erreur de chargement ne s'affiche jamais
  comme « rien à afficher ».

## Hors périmètre

- Portail des clients de Profero Rénovation (suivi de chantier).
- Modification par le client de ses critères de recherche.
- Saisie ou dépôt depuis le mode aperçu.
- Contenu du quotidien différent selon les clients.
- Application mobile installable (le portail reste une page web adaptée au
  téléphone).

## Description des étapes

1. **État réel** — vérifier ce qui est réellement en service (étapes 1 à 7 de la
   version 1), dont la saisie et le dépôt de pièces.
2. **Voir comme le client** — bouton sur la fiche client (admin), aperçu en
   lecture seule identique à l'écran du client.
3. **Nouvelle expérience** — charte bleu nuit et or, accueil « Où en est votre
   projet ? » (étape en cours expliquée, prochaine étape, qui agit), carte du
   conseiller, version téléphone.
4. **Recherche** — critères visibles, biens montrés avec leur statut, biens
   écartés avec la raison.
5. **Propositions** — envoi d'une opportunité validée, réponse du client en
   3 jours, tâche et rendez-vous après « Intéressé ».
6. **Messages** — fil de messages client ↔ conseiller, avec alerte côté bureau.
7. **E-mails clients** — un modèle unique appliqué à tous les e-mails clients
   existants, puis le récapitulatif hebdomadaire.
8. **Quotidien immobilier** — collecte et brouillons automatiques chaque matin,
   validation, publication dans le portail et sur le site de Profero Groupe.

## Validation automatique

Règle par défaut de `CLAUDE.md`. Arrêts supplémentaires demandés :
- démonstration à Matthieu à la fin des étapes 3, 5 et 8 ;
- tout premier envoi réel d'un e-mail à un client.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de Matthieu, en ligne, bloquée, abandonnée.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Validation de ce fichier par Matthieu | en ligne (validé le 09/12/2026) | arrêt | réponses aux questions ouvertes notées dans le journal | |
| 0b | Skills Profero `portail-client` et `quotidien-immobilier` (`.claude/skills/`) | en ligne | auto | 44 contrôles verts ; skills listées par la session du 09/12 après fusion | #447 |
| 1 | État réel : migrations portail appliquées ou non, fonctions déployées, essai avec un compte de démonstration | en ligne (compte rendu du 09/12) | auto (lecture seule) | tableau « construit / en service » dans le compte rendu | — |
| 1b | Étapes 6 et 7 de la version 1 (le client renseigne ses informations, dépose ses pièces) : présentes à l'écran mais absentes de la base | en ligne | arrêt droits (accord de Matthieu le 09/12) | migrations appliquées (20261209121847, 20261209121936) ; fonction `portail-depot-document` v1 déployée ; banc d'étanchéité deux clients vert ; 47 contrôles verts | #453 |
| 1c | Téléphone saisi par le client : en attente de validation du conseiller (Accepter / Refuser sur la fiche client) | en ligne | arrêt droits (accord de Matthieu le 09/12) | migration appliquée (20261209151735) ; banc deux clients 26/26 ; 54 contrôles verts | #474 |
| 2 | Écran du portail découpé : affichage séparé du chargement des données (prérequis de l'aperçu) | en ligne | auto | 20 contrôles verts (dont `verif-portail-ecran`, 16 points) ; application et `/espace-client` ouvertes après déploiement | #449 |
| 3 | « Voir comme le client » : lecture des données d'un client par un admin, aperçu en lecture seule dans le bureau | en ligne | arrêt droits (accord de Matthieu le 09/12) | fonction appliquée (20261209144706) ; visiteur et non-admin refusés après application ; 52 contrôles verts | #458 |
| 4 | Charte bleu nuit et or, mise en page téléphone d'abord, ton chaleureux | en ligne | auto | captures téléphone et ordinateur (`docs/projets/captures/portail-t4/`, données fictives) ; 59 contrôles verts ; écran de connexion en ligne vérifié | #479 |
| 5 | Accueil « Où en est votre projet ? » : étape expliquée, prochaine étape, qui agit | en ligne | auto | 11 étapes du référentiel couvertes, étape inconnue lisible, 7 cas « rien en cours » distincts (`verif-portail-ou-en-est`) ; 56 contrôles verts | #489 |
| 6 | Carte du conseiller : photo, téléphone, WhatsApp, lien de prise de rendez-vous (réglés dans la fiche collaborateur) | en ligne | arrêt droits (accord de Matthieu le 09/12) | migration appliquée (20261209181000) ; visiteur et compte sans portail refusés après application ; 63 contrôles verts | #497 |
| 5b | Indication « vous devez agir » quand le bureau marque une étape comme attendant le client | en ligne | arrêt droits (accord de Matthieu le 09/12) | migration appliquée (20261209182731) ; banc deux clients vert ; 67 contrôles verts | #502 |
| — | **Démonstration étape 3** | validée par Matthieu le 10/12/2026 | arrêt | « démonstration validée » | |
| 7 | Critères de recherche visibles (lecture seule) | en ligne | arrêt droits (accord de Matthieu le 10/12) | vue appliquée (20261210080649) ; 6 colonnes ; visiteur et compte sans portail refusés après application ; 68 contrôles verts | #506 |
| 8 | Biens montrés : case « Montrer au client » et motif d'écart sur la recherche (`invest_propositions`) ; vue client | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210094348) ; 14 propositions, 0 montrée ; 4 contraintes ; visiteur et compte sans portail refusés après application ; 70 contrôles verts | #513 |
| 9a | Envoi d'une opportunité validée au client ; liste et fiche (textes et chiffres de la version validée) dans le portail | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210104716) ; 0 envoi ; visiteur, compte sans portail refusés après application ; envoi et aperçu refusés hors droits ; banc 25 tests vert ; contrôles verts | #518 |
| 9b | Photos (liens temporaires) et mémorandum figé de la version validée dans le portail | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210141628), fonction Edge portail-proposition-photos déployée (v1, refuse sans connexion) ; vue, photos, figeage et chemins refusés hors droits après application ; banc 65/65 ; 94 contrôles verts après la 3e correction autorisée | #526 |
| 10 | Réponse du client (3 choix, motif, délai 3 jours, « Sans réponse » après) | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210154335) ; visiteur et compte sans portail refusés après application ; banc 45/45 ; 94 contrôles verts | #532 |
| 6b | Lien de réservation Google Agenda du conseiller (rendez-vous téléphonique par défaut) dans sa fiche | en ligne (avec la tâche 6) | auto + migration additive | seuls les liens Google Agenda acceptés par la base ; sans lien : pas de bouton | #497 |
| 11 | « Intéressé » → tâche conseiller + page de réservation du conseiller | en ligne | auto | double clic : 1 envoi à l'écran, 1 tâche en base (banc sur la vraie base, annulé) ; aucune migration ; 73 contrôles verts | #535 |
| 11a | Réglage « Responsable d'équipe » (choisi par admin / direction) | en ligne (personne à désigner depuis l'écran) | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210195820) ; visiteur et compte sans droits refusés après application ; banc 30/30 ; 78 contrôles verts | #540 |
| 11b | Délai dépassé : « Sans réponse », tâche de relance, notification au responsable d'équipe ; bouton « Confier à un autre conseiller » pour lui seul | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210204156) ; tâche planifiée active (minute 23) ; passage à vide : 0 / 0 ; fonctions refusées hors droits après application ; 80 contrôles verts | #544 |
| — | **Démonstration étape 5** | validée par Matthieu le 10/12/2026 | arrêt | « démonstration validée » | |
| 12 | Fil de messages (table, écriture par fonction de la base, côté client et côté fiche client) | en ligne | arrêt droits (accord de Matthieu le 10/12) | migration appliquée (20261210213136) ; banc 71/71 ; compte inconnu refusé après application ; 82 contrôles verts | #549 |
| 13 | Alerte conseiller à chaque message client (bandeau fiche + notification) | en ligne | auto (aucun changement de droits) | migration appliquée (20261211064929) ; essai annulé sur la vraie base : message client → 1 notification ; banc 10/10 ; 84 contrôles verts | #555 |
| 14a | Modèle unique d'e-mail client (module pur partagé) ; inventaire des e-mails clients existants | en ligne | auto (aucune migration) | 6 aperçus téléphone et ordinateur (`docs/projets/captures/portail-t14a/`, données fictives) ; contrôle `verif-email-client-modele` 257/257, en mode inventaire (5 envois à migrer) ; 79 contrôles verts | #558 |
| 14b | Application du modèle aux e-mails existants : invitation au portail, pièces à transmettre, autres trouvés à l'inventaire | en ligne | arrêt (démonstration validée par Matthieu le 11/12) | 100 contrôles verts ; fonctions redéployées (send-mission-daily-reminders v16, portail-inviter-client v3) et démarrant ; e-mail de test (données fictives) envoyé sur l'adresse Profero de Matthieu | #561 |
| 14 | Récapitulatif hebdomadaire par e-mail (contenu, tâche planifiée), au modèle unique | en service, envoi réel coupé (attend le feu vert de Matthieu sur l'aperçu) | arrêt (premier envoi réel) | aperçu de l'e-mail ; semaine sans nouveauté = pas d'e-mail vide | |
| 14c | Relance quotidienne aux clients coupée tant que tout n'est pas prêt (interrupteur `relance_quotidienne_clients`, fermé par défaut) | en ligne | auto (aucune migration, aucun droit) | 81 contrôles verts ; send-mission-daily-reminders v17 déployée, démarrage vérifié (OPTIONS) ; réglage absent en base = coupé | #571 |
| 15 | Quotidien : sources et collecte automatique du lundi au vendredi (taux Banque de France, Légifrance, Judilibre, BOFiP…), week-end collecté pour le récap du lundi | en ligne | arrêt (droits) — accord de Matthieu du 14/12 | migration appliquée (20261214113706) ; 1er passage manuel réel : 4 sources lues, 18 éléments, 3 non configurées (clés) | #572 |
| 15b | Page « Actualités immobilières » dans la barre principale de l'espace Invest, tous les rôles Invest ; état technique des sources réservé aux administrateurs | en ligne | arrêt (droits) — « Ok pour tous les rôles dans profero invest » (14/12) | 18 contrôles verts ; sauvegarde `sauvegarde_20261214_access_pages_invest` (1 ligne) ; 11 rôles Invest reçoivent la page | #653 |
| 15c | Filtre immobilier Légifrance (pagination), nettoyage de 44 textes hors sujet | en ligne | auto + réécriture sauvegardée | essai annulé ; 44 lignes sauvegardées (`sauvegarde_20261214_quotidien_elements`) ; 75 lus, 6 retenus | #657 |
| 15d | Taux Banque de France via la BCE (au lieu de Webstat) | en ligne | auto | octobre 2026 : 3,23 % collecté | #659 |
| 15e | Indicateurs INSEE + presse immobilière avec visuels (Figaro, BFM, 20 Minutes, Journal de l'Agence) | en ligne | migration additive (20261214140823) | 17/17 sources lues ; 72 éléments, 26 visuels | #661 |
| 15f | Taux Crédit Logement / CSA + Euribor 3 mois (moyenne BCE) + bouton EMMI | en ligne | auto | 19/19 sources ; 3,66 % (nov.) et 2,79 % (nov.) collectés | #663 |
| 15g | Corrections : étiquette week-end, tri service-public, « Voir plus » | en ligne | réécriture sauvegardée | essai annulé conforme ; 53 étiquettes corrigées (`sauvegarde_20261214_quotidien_periode`), 12 textes retirés (`sauvegarde_20261214_quotidien_elements`, 56 lignes au total) ; 62 éléments ; passage réel 19/19 | #665 |
| 16 | Quotidien : brouillons rédigés par l'IA prêts à 7 h ; file de validation (conseiller ou Matthieu selon la rubrique) | en ligne | arrêt (droits) — « Oui, mets en ligne avec ces règles » (14/12) | aucun article publié sans validation ; un article de loi ne peut pas être validé par un conseiller ; migration `quotidien_brouillons` appliquée ; essai réel : 6 brouillons, 0 échec, e-mail reçu par Matthieu seul | #668 |
| 17 | Quotidien : rubrique dans le portail | en ligne | arrêt (droits) — « Oui, mets en ligne en la laissant fermée » (14/12) | migration `portail_client_invest_actualites` appliquée ; interrupteur `portail_actualites_clients` absent = fermé | #672 |
| 17b | Quotidien : rubrique « Actualités » sur www.groupe-profero.com (dépôt `profero-site`) | en ligne (ouverte le 15/12) | arrêt (page publique) — ouverture demandée par Matthieu le 15/12 | seuls les articles validés sont publics ; page lisible par les moteurs de recherche ; #675 et profero-site #1 fusionnés, #2 (menu) en attente ; interrupteur `site_actualites_public` absent = fermé (404) | Planning-Chantiers #675 ; profero-site #1, #2 |
| — | **Démonstration étape 8 — fin de projet** | réalisée le 15/12/2026 (vérification sur données réelles, à la demande de Matthieu) | arrêt | chaîne automatique du 15/12 vérifiée ; compte client de démonstration : 6 articles validés, aucun refusé ; site public indexable | |

## Journal des décisions

- **09/12/2026 — Réponses de Matthieu aux 19 questions de cadrage.** Bleu nuit et
  or ; téléphone d'abord ; photo et coordonnées du conseiller ; ton chaleureux ;
  seuls les biens choisis sont montrés ; raison d'écart affichée ; critères
  visibles non modifiables ; proposition = opportunité validée ; adresse exacte
  possible sous mission signée ; « Intéressé » = tâche + rendez-vous ; 3 jours
  pour répondre ; fil de messages ; récapitulatif hebdomadaire ; quotidien
  vraiment quotidien, même contenu pour tous, aussi pour le marketing ; valideur
  « selon importance » (à préciser) ; aperçu admin seulement, lecture seule.
- **10/12/2026 — Tâche 9 découpée en 9a / 9b.** Le mémorandum n'est pas un
  fichier enregistré : il est fabriqué à la demande dans le bureau à partir du
  calcul interne. Le servir au client demande de le figer (ou de le
  reconstruire côté serveur) : tâche 9b, avec les photos.
- **09/12/2026 — Constat technique.** La recherche d'un client repose déjà sur
  `invest_propositions` (statuts À analyser, Proposé, Visite prévue, Visité,
  Refusé, Retenu) : les tâches 7-8 s'y appuient au lieu de créer un second
  suivi. L'application dispose déjà d'un service d'IA (`api/ai.js`), de tâches
  planifiées (`api/cron-dispatcher.js`) et d'une lecture de l'agenda d'équipe
  (`list-team-calendar-events`) : réutilisés pour les tâches 11 et 15-16.

## Questions ouvertes (à trancher avant la tâche concernée)

**Tranchée le 11/12/2026 :** envois aux clients — « N'envoie rien à des
clients dans la réalité. Tu peux m'envoyer des tests sur mon mail personnel. »
Conséquences : l'interrupteur du récapitulatif reste à `{"envoi_reel": false}`
(ne jamais l'activer) ; tout essai d'e-mail part vers une adresse de Matthieu,
jamais vers un client. Adresse personnelle de Matthieu : à obtenir (le mode
aperçu n'accepte aujourd'hui qu'une adresse @groupe-profero.com).

**Tranchée le 11/12/2026 :** relance quotidienne aux clients — « Oui le rappel
quotidien ne devra être envoyé que lorsque tout sera fin prêt. Pour l'adresse
utilise mon adresse pro Profero. » Coupée (tâche 14c) : réglage
`relance_quotidienne_clients` absent = coupé ; ne jamais l'ouvrir sans nouvel
accord. Les essais partent vers l'adresse Profero de Matthieu.

**Tranchée le 11/12/2026 :** quotidien — « Envoie moi le quotidien sur mon
adresse Profero. Je veux tester sur mon adresse avant de la tester sur les
clients. » Tâche 16 : chaque matin, les brouillons partent par e-mail vers la
seule adresse Profero de Matthieu ; rien n'est montré ni envoyé aux clients
(tâche 17 incluse) avant sa validation.

**Tranchée le 14/12/2026 :** « Oui » — mise en ligne sans Le Monde ni Google Actualités (donc sans rubrique Angers). Conditions d'utilisation
des flux de presse. Matthieu : « J'aimerais bien avoir des news sur le marché
immobilier » ; « Oui, ajoute aussi les titres de la presse immobilière. Si tu
as les visuels en plus… » ; « ajoute aussi Ouest-France Angers si possible et
les journaux immobilier de région ». #661 prête (18 contrôles verts, migration
`20261214130000_quotidien_visuels.sql` additive non appliquée). Mentions lues
dans les flux : Le Monde — « usage strictement personnel, non professionnel et
non collectif… autorisation et rémunération » (syndication@lemonde.fr) ; Google
Actualités — lecteur personnel non commercial ; Figaro — « droits de
reproduction et de diffusion réservés » ; BFMTV, 20 Minutes — copyright simple ;
Journal de l'Agence — aucune mention. Question : brancher seulement INSEE +
Figaro, BFM, 20 Minutes, Journal de l'Agence (titres + lien), sans Le Monde ni
Google Actualités (donc sans Angers/région) ?

**Euribor 3 mois (14/12/2026) :** Matthieu veut « le taux du jour ». Licence
EMMI requise pour un usage commercial (gratuit = 24 h de décalage, non
commercial ; barème vendeur ≈ 12 000 €/an, à confirmer). Proposé : moyenne
mensuelle BCE + lien vers la page officielle EMMI + e-mail de demande de tarif.
Tranchée : « Oui, moyenne BCE et bouton EMMI, prépare l'e-mail ». Brouillon
Gmail à subscriptions@emmi-benchmarks.eu préparé (non envoyé, à Matthieu de
l'envoyer). Moyenne BCE, bouton EMMI et Crédit Logement / CSA en ligne (#663).
Décision du 14/12/2026 : « Pas besoin de la licence de l'euribor à EMMI ». Pas
de demande de licence ; on garde la moyenne mensuelle BCE et le bouton vers la
page EMMI, sans taux quotidien. Brouillon d'e-mail supprimé sans envoi.

**Tranchée le 14/12/2026 :** rôles de la page Actualités — « Ok pour tous les rôles dans profero invest ». Rien côté Rénovation.

**Était ouverte (14/12/2026) :** demande de Matthieu —
« Peux-tu mettre l'onglet quotidien dans la barre principale de l'application, et
non plus dans les réglages de l'Invest. Cela permettra de donner l'accès aux
collaborateurs de voir les news liées à l'immobilier. » Nouvelle page de menu =
modification des droits (`src/access.js`) → arrêt. Question posée : quels rôles
(Rénovation et Invest) voient la page « Actualités immobilières » ? Proposition :
les actualités pour tous les collaborateurs ; l'état technique des sources reste
réservé aux administrateurs. La règle de lecture de la migration 15 deviendrait
« tout collaborateur actif » au lieu de « CRM ou Structuration » (remplace la
question ci-dessous). Clés PISTE et Webstat : Matthieu veut les créer avec Claude,
pas à pas.

**Ouverte (bloque l'application de la migration 15) :** la migration de la
tâche 15 crée 3 tables et leur donne, en plus de
`profero_collaborateurs_seulement`, une règle de lecture pour les
collaborateurs Invest ayant la page CRM ou Structuration (même règle que le
journal du récapitulatif). C'est une règle d'accès : accord de Matthieu requis.

**En cours (14/12/2026) :** codes PISTE rangés par Matthieu dans Vercel (« C'est ok ») ; Webstat reste à faire. Clés des sources — PISTE (Légifrance, Judilibre :
`PISTE_CLIENT_ID`, `PISTE_CLIENT_SECRET`) et Webstat Banque de France
(`WEBSTAT_API_KEY`), à créer par Matthieu (gratuit) et ranger dans Vercel. Sans
elles, ces 3 sources s'affichent « NON CONFIGURÉE », jamais « rien de nouveau ».

**Tranchée le 11/12/2026 :** tâche 14 — « Oui » : mise en service envoi coupé,
vendredi 16 h, pièces et actions en attente annoncées au premier récap,
interrupteur laissé modifiable par le bureau, aperçu sur l'adresse Profero de
Matthieu.

**Ouverte (non bloquante) :** adresse réelle de l'espace client. Matthieu ne
sait pas si `PORTAIL_SITE_URL` (secrets des fonctions Supabase) et
`APP_BASE_URL` (variables Vercel) sont réglées. Tout le dépôt n'utilise que
`planning-chantiers.vercel.app` (valeur par défaut). Si une autre adresse était
réglée : invitation refusée avant toute création de compte, confirmation au
prospect non envoyée avec la raison notée — visible, sans e-mail erroné.
Vérification simple : le bouton d'une invitation déjà reçue mène-t-il à
planning-chantiers.vercel.app ?

**Tranchée le 11/12/2026 :** tâche 14b — « oui, valide les 5 e-mails » (choix
proposés acceptés).

**Ouverte (non bloquante) :** qui désigner comme responsable d'équipe ? La
désignation se fait par un administrateur dans Réglages Invest → Utilisateurs.
Tant que personne n'est désigné, la tâche 11b doit l'afficher clairement.

**Tranchée le 10/12/2026 :** tâche 12, fil de messages (réponse pour tout
collaborateur Invest avec CRM ou Structuration, téléphone accepté, e-mails et
liens refusés, 2 000 caractères, 30 messages par heure) — « oui, applique-la ».

**Tranchée le 10/12/2026 :** démonstration de l'étape 5 — « démonstration validée, passe à la tâche 12 ».

**Tranchée le 10/12/2026 :** tâche 11b — « oui, applique-la ».

**Tranchée le 10/12/2026 :** tâche 11a, réglage « Responsable d'équipe » —
« oui, applique-la » (la personne à désigner n'a pas été précisée).

**Tranchée le 10/12/2026 :** tâche 10, réponse du client avec les 7 motifs
proposés — « Oui ».

**Tranchée le 10/12/2026 :** tâche 9b — « oui, applique-la » : 3e correction du
script de test autorisée, migration et fonction Edge mises en service ; montrés
au client : total « Investissement global (honoraires inclus) » sans détail,
typologie, lots avant / après, texte d'accompagnement du conseiller.

**Tranchée le 10/12/2026 :** tâche 9a, envoi des propositions — « oui, applique-la ».

**Tranchée le 10/12/2026 :** tâche 8, biens montrés — « oui, applique-la ».

**Tranchée le 10/12/2026 :** tâche 7, critères de recherche — « oui, active-la ».

**Tranchée le 10/12/2026 :** démonstration de l'étape 3 — validée.

**Tranchées le 09/12/2026 :** tâche 6, carte du conseiller — oui ; tâche 5b,
indication « vous devez agir » — oui.
**Tranchée le 09/12/2026 :** tâche 1b, étapes 6 et 7 — mises en service.

Historique ci-dessous.

**Tranchées le 09/12/2026 (second tour, voir journal)**

A. **Réattribution** — « si pas de réponse, envoyer à un autre conseiller » :
   compris comme « si la relance du conseiller reste sans réponse du client
   pendant N jours, le client est confié à un autre conseiller ». Combien de
   jours, et la réattribution est-elle automatique ou décidée par le
   responsable d'équipe (recommandé : décidée par lui, en un clic) ?
B. **Responsable d'équipe** — qui est-ce (une personne nommée, ou le rôle
   « direction ») ?
C. **Site de Profero Groupe** — sur quel outil est-il fait (WordPress, Wix,
   Webflow, autre) et qui y a accès ? Cela décide si le quotidien y est envoyé
   automatiquement ou affiché par une page de l'application intégrée au site.

**Tranchées le 09/12/2026 (voir journal)**

1. **Valideur du quotidien** — proposition : taux et actualité générale validés
   par un conseiller ; loi, fiscalité et jurisprudence validés par Matthieu.
   D'accord ?
2. **Jours de publication** — du lundi au vendredi (brouillons prêts à 7 h), ou
   aussi le week-end ?
3. **Rendez-vous après « Intéressé »** — proposition : le client choisit un
   créneau sur la page de réservation Google Agenda de son conseiller (simple,
   fiable), plutôt qu'un rendez-vous créé automatiquement à l'aveugle. D'accord ?
4. **Proposition sans réponse après 3 jours** — elle passe « Sans réponse » et le
   conseiller reçoit une tâche de relance ; le client ne peut plus répondre dans
   le portail. D'accord ?
5. **Délai de réponse du conseiller aux messages** — affiche-t-on un engagement
   (« réponse sous 24 h ouvrées ») ?
6. **Marketing** — le quotidien doit-il être publié sur une page publique du
   site Profero, ou seulement fourni en texte prêt à copier pour LinkedIn ?

- **09/12/2026 — Réponses de Matthieu aux 6 questions complémentaires.** (1)
  Valideurs du quotidien : OK (conseiller pour taux et actualité générale,
  Matthieu pour loi, fiscalité, jurisprudence). (2) Lundi au vendredi, avec un
  récapitulatif du week-end le lundi matin. (3) Réservation par le client sur la
  page Google Agenda du conseiller : OK, rendez-vous téléphonique par défaut.
  (4) « Sans réponse » + tâche de relance : OK, et notifier le responsable
  d'équipe, puis confier le client à un autre conseiller si toujours sans
  réponse. (5) Afficher « Réponse sous 72 h ouvrées ». (6) Quotidien publié sur
  le site de Profero Groupe.
- **09/12/2026 — Nouvelle demande : un style unique pour tous les e-mails
  clients.** Ajout des tâches 14a et 14b. Constat : les e-mails clients partent
  aujourd'hui par deux canaux (Resend via `api/send-email.js`, et la messagerie
  Profero Apps Script pour l'invitation au portail) avec deux styles différents
  (texte simple pour les pièces à transmettre, fond crème pour l'invitation). Le
  modèle unique sera un module pur utilisé par les deux canaux.
- **09/12/2026 — Accès à la base.** Cette session n'a pas d'accès à la base
  Supabase : la tâche 1 (état réel) et toute migration demandent une session qui
  l'a, ou une vérification faite par Matthieu.

- **09/12/2026 — Réponses de Matthieu (A, B, C).** (A) Réattribution : validation
  humaine indispensable, jamais automatique. (B) Responsable d'équipe : une
  personne choisie par la direction ou un admin. (C) Site de Profero Groupe :
  fait par IA, Matthieu y accède par GitHub. Constat : dépôt
  `Suivi-chantier/profero-site`, pages HTML statiques hébergées chez Vercel,
  domaine www.groupe-profero.com. Piste retenue pour 17b, à confirmer au moment
  de la tâche : une rubrique « Actualités » du site servie par l'application
  (renvoi Vercel), pour ne pas modifier le site chaque jour et rester lisible par
  les moteurs de recherche.

- **09/12/2026 — Fichier validé par Matthieu (« c'est ok »).** Mode projet.
  Ajout de la tâche 0b (skills, demandée dans la première discussion). Ordre
  modifié : la tâche 1 demande l'accès à la base, absent de cette session ; les
  tâches 0b et 2 n'en ont pas besoin et passent devant. Raison : avancer sans
  attendre le connecteur ; aucune des deux ne dépend du résultat de la tâche 1.

- **09/12/2026 — Connecteur Supabase.** Matthieu a autorisé le connecteur
  Claude.ai Supabase (compte suivi.chantier@, tous les projets de
  l'organisation, lecture-écriture sur la base et les fonctions). Il n'est
  visible que dans une session démarrée après l'autorisation. Les commandes
  `claude mcp add` proposées par Supabase n'ont pas été utilisées (prévues pour
  un poste local ; doublon du connecteur). Proposition en attente de réponse :
  relire les « Agent Skills » de Supabase avant de les ajouter éventuellement.

- **09/12/2026 — Accès à la base rétabli.** Le connecteur Supabase de claude.ai
  est disponible dans la session ; essai de lecture réussi. Un environnement
  cloud « Planning-Chantiers » a aussi été créé (accès à `mcp.supabase.com` et à
  la base), utile seulement si on le choisit pour une prochaine session.
- **09/12/2026 — Travail en parallèle (accord de Matthieu, « oui »).** Exception
  à « une tâche à la fois » : la tâche 1 (état réel) et l'inventaire des e-mails
  clients (première moitié de 14a) tournent pendant la tâche 2. Raison : ce sont
  des lectures seules, sans code ni demande de fusion, qui ne dépendent pas de
  la tâche 2. Les tâches qui modifient l'écran restent une à une.
- **09/12/2026 — Découverte de la tâche 1 : étapes 6 et 7 de la version 1 hors
  service.** Les migrations `20261002180000` (réponses du client) et
  `20261002200000` (dépôt de pièces) ne sont pas appliquées, la fonction
  `portail-depot-document` n'est pas déployée ; l'écran client affiche pourtant
  ces deux blocs (vérifié par une seconde requête : tables, fonctions et
  migrations absentes). Ajout de la tâche 1b, arrêt obligatoire (ces migrations
  ouvrent des fonctions au client). Les tâches 3 et suivantes attendent la
  réponse, car l'aperçu doit montrer l'écran réel du client.
- **09/12/2026 — Corrections du plan après l'inventaire.** Trois canaux d'envoi
  aux clients (Resend, messagerie Apps Script, API Gmail de la relance
  quotidienne), pas deux. L'invitation en ligne n'est pas celle du dépôt (à
  redéployer en 14b). Aucun journal pour les envois Apps Script et Gmail : à
  ajouter avant le premier envoi du récapitulatif (tâche 14). La fonction
  `list-team-calendar-events` n'est pas déployée (tâches 11, 15-16).
- **09/12/2026 — Réponse de Matthieu sur la tâche 1b : « oui, mets-les en
  service ».** Migrations des étapes 6 et 7 relues, essayées dans une
  transaction annulée, appliquées ; fonction de dépôt déployée ; banc
  d'étanchéité sur les deux vrais comptes portail (annulé, comptes inchangés).
  Versions réelles des migrations différentes de celles du dépôt (appliquées le
  09/12). Réserve remontée à Matthieu : correction du téléphone écrite
  directement dans la fiche client.
- **09/12/2026 — Réponses de Matthieu : (1) « oui » à la fonction d'aperçu
  `portail_apercu_client` ; (2) « OK pour la validation du conseiller » pour le
  téléphone.** Tâche 1c ajoutée. Fusion de #458 retardée par trois conflits
  successifs avec d'autres projets fusionnés le même jour (journal des mises à
  jour, `FicheClientV2.jsx`) : résolus en gardant les deux côtés.
- **09/12/2026 — Point signalé, non traité (droits) :** un collaborateur peut
  encore passer une demande de téléphone à « validé » par écriture directe en
  table (policy UPDATE existante sur `invest_portail_reponses`), sans que le
  téléphone change. Sans gravité (aucune fuite) ; à resserrer avec la tâche 12
  si Matthieu le souhaite.
- **09/12/2026 — Réponses de Matthieu : « 1. oui 2. oui »** (carte du conseiller ;
  indication « vous devez agir »). Tâche 5b ajoutée. Migrations appliquées après
  vérification, chacune suivie d'un contrôle des refus (visiteur, compte sans
  portail).
- **10/12/2026 — Démonstration de l'étape 3 validée par Matthieu** (« démonstration
  validée, passe à l'étape 4 ; nous reviendrons sur des points si nécessaire
  ultérieurement »). Reprise avec la tâche 7.
- **10/12/2026 — Contrôles Division rouges sur `main`.** Le contrôle de
  l'assistant Division datait ses données de test du 09/12 alors que le
  compteur « du jour » lit la vraie date : rouge depuis le 10/12, il bloquait la
  tâche 7 (qui touche le journal des mises à jour). Corrigé (#508) ; une autre
  session avait fait la même correction en parallèle (#507), d'où une
  déclaration en double, retirée aussitôt (#509). Script de contrôle seulement,
  aucun changement de l'application.
- **10/12/2026 — Réponse de Matthieu sur la tâche 7 : « oui, active-la ».** Vue
  `portail_recherche` et aperçu appliqués (version 20261210080649), refus
  vérifiés après application, #506 fusionnée.
- **10/12/2026 — Réponse de Matthieu sur la tâche 8 : « oui, applique-la ».**
  Migration appliquée (20261210094348) : 3 colonnes et 4 contraintes sur
  `invest_propositions` (14 lignes, aucune montrée), vue `portail_biens`, aperçu
  mis à jour ; refus vérifiés après application ; #513 fusionnée.

## Comptes rendus

**Tâche 0b — skills (en ligne, #447).** Deux skills ajoutées dans
`.claude/skills/` : `portail-client` (visibilité, sécurité, charte : bleu nuit
`#071426`, or `#d6a84c`, reprise de `CHARTE_FICHE` dans
`src/Invest/ficheClientInvestisseur.mjs` ; vocabulaire client, e-mails,
messages 72 h, rendez-vous Google Agenda) et `quotidien-immobilier` (rubriques,
rythme, valideurs, sources, format d'article, interdits). `.gitignore` modifié
pour versionner `.claude/skills/`. Entrée ajoutée dans le journal des mises à
jour. Règles ajoutées par Claude, signalées à Matthieu : toute nouvelle
ouverture au client = arrêt ; un article multi-rubriques suit la validation la
plus stricte ; pas de publication le week-end ; une vue client liste ses
colonnes une par une. Aucun code applicatif modifié.

**Tâche 2 — écran du portail découpé (en ligne, #449).** L'écran du client est
séparé en deux : une partie qui affiche (`PortailEcran.jsx`,
`MonDossierEcran.jsx`, `MesPiecesEcran.jsx`, aucun accès à la base) et une
partie qui charge les données (`PortailClient.jsx`, hooks `useMonDossier`,
`useMesPieces`). Un mode `lectureSeule` masque tous les boutons d'écriture
(déconnexion, brouillon, envoi, téléphone, dépôt, téléchargement) et désactive
les champs : c'est la base de l'aperçu admin (tâche 3), qui n'aura qu'à fournir
ses propres données à `EcranPortail` (ou `EspaceClientEcran`, sans en-tête ni
CSS plein écran, plus adapté au bureau). Contrôle `verif-portail-ecran` porté à
16 points (aucun appel à la base dans l'affichage ; lecture seule sans action ;
chargement / erreur / vide distincts). Un contrôle rouge au premier passage
(résolution des fichiers `.mjs`), corrigé en une fois. Après fusion :
déploiement Vercel terminé, page de connexion du bureau et `/espace-client`
ouvertes sans erreur. Écran client non comparé visuellement avant / après : à
regarder lors de la démonstration de l'étape 3. Pas d'entrée dans le journal
des mises à jour (rien de visible pour les utilisateurs).

**Tâche 1 — état réel (lecture seule, 09/12).** Chiffres issus de requêtes sur
la base de production, aucune modification.

| Étape v1 | Code | En service | Remarques |
|---|---|---|---|
| 1. Compte client ↔ client Invest, contrôle d'accès | oui | oui | 2 comptes portail actifs (dont 1 adresse Profero, probablement de démonstration), sur 28 clients Invest |
| 2. Vues de lecture (dossier, étapes, tâches, événements) | oui | oui | 5 tâches visibles client, 0 événement |
| 3. Documents partagés | oui | oui | 2 documents partagés |
| 4. Écran `/espace-client` | oui | oui | |
| 5. Invitation | oui | oui | 2 invitations (02/10 et 09/12) ; **version en ligne ≠ version du dépôt** |
| 6. Le client renseigne ses informations | oui | **non** | migration non appliquée ; « Mes informations » ne peut pas fonctionner |
| 7. Le client dépose ses pièces | oui | **non** | migration non appliquée, fonction de dépôt non déployée ; 0 fichier déposé |

Autres constats : la fiche client du bureau affiche « 0 réponse / 0 pièce » au
lieu d'une erreur (`FicheClientV2.jsx`, contraire à l'invariant « une
impossibilité reste visible ») ; le plan d'octobre dit les étapes 2 à 5 non
appliquées, elles le sont. Hors projet, signalés seulement : 3 tables sans
`profero_collaborateurs_seulement` (`facture_couts_chantiers`,
`avoirs_fournisseurs_imputations`, `_tmp_import_combree`) ; des fonctions
déployées sans code dans le dépôt (`send-mission-daily-reminders`,
`create-mission-calendar-event`, etc.).

**Inventaire des e-mails clients (première moitié de 14a).**

| E-mail | Canal | Style actuel | Envois réels |
|---|---|---|---|
| Invitation à l'espace client | fonction `portail-inviter-client` → messagerie Apps Script | HTML gris / bleu nuit / or (en ligne) ; crème dans le dépôt | ≥ 2 (pas de journal) |
| Pièces à nous transmettre | Resend (`api/send-email.js`) | HTML très simple, sans charte | 4 (journal, le 09/12) |
| « Action à traiter » d'une tâche dont le responsable est « Client » | fonction `send-mission-email` (Apps Script) | e-mail interne, tutoiement | 0 (aucune tâche Client avec adresse) — **risque** |
| Relance quotidienne d'une tâche échue « Client » | `send-mission-daily-reminders` (API Gmail, code absent du dépôt) | texte brut interne | 0 — **risque** |
| Récapitulatif des échéances | Resend, tâche planifiée | interne | probablement 0 vers un client (destinataire exact non vérifiable) |

Le modèle unique (14a) doit couvrir ou interdire les deux e-mails internes qui
peuvent partir vers un client.

**Tâche 1b — étapes 6 et 7 en service (en ligne, #453).** Relecture : aucun
objet préexistant, dépendances présentes, nouvelles tables
(`invest_portail_reponses`, `invest_portail_depots`) avec
`profero_collaborateurs_seulement`, fonctions SECURITY DEFINER filtrées sur
`portail_client_id()` avec `search_path` vide, aucune écriture dans
`invest_dossier_etapes`, aucune donnée supprimée ni réécrite. Essai à blanc
puis application (versions 20261209121847 et 20261209121936, vérifiées dans la
liste des migrations). Fonction `portail-depot-document` v1 active, contrôle du
jeton comme les autres fonctions portail. Banc d'étanchéité sur les 2 comptes
réels, dans une transaction annulée : chaque client ne voit et ne modifie que
ses propres lignes ; un compte sans portail, un jeton sans population client et
un visiteur anonyme ne voient rien ; écriture directe dans les tables refusée.
Comptes avant / après identiques (28 clients, 2 comptes portail, 275 étapes de
dossier, 436 fichiers). Code : la fiche client affiche « lecture impossible »
au lieu de « 0 » ; entrée ajoutée au journal des mises à jour (CRM Clients) ;
plan d'octobre remis à jour. 47 contrôles verts ; déploiement terminé ;
application et `/espace-client` ouvertes sans erreur. Non vérifié : un vrai
dépôt de pièce et une vraie saisie depuis un compte client (à faire lors de la
démonstration de l'étape 3).

**Tâche 3 — Voir comme le client (en ligne, #458).** Fonction appliquée après
accord de Matthieu (version 20261209144706) ; après application, refus vérifié
pour un visiteur et pour un compte non administrateur. Une
seule fonction de base, `portail_apercu_client(client)`
(`supabase/migrations/20261209160000_portail_client_invest_apercu.sql`, retour
arrière dans `sql/202612_portail_client_invest_apercu_rollback.sql`). Elle
vérifie que l'appelant est un administrateur actif, puis lit les mêmes vues
`portail_*` que le client, sous l'identité de son compte portail, le temps de la
lecture (aucun filtre recopié : l'aperçu suit toute future règle de
visibilité). Fonction en lecture seule (STABLE : toute écriture refusée par la
base). Banc sur la base réelle dans une transaction annulée : aperçu identique
à l'écran client pour les 2 comptes (client 1 : 1 dossier, 11 étapes,
5 tâches, 1 document, 3 pièces demandées ; client 2 : rien de visible) ;
commercial, comptable, client, jeton mélangé et visiteur refusés ; comptes de
la base inchangés. Bouton « Voir comme le client » dans le menu « ••• » de la
fiche client, rôle admin seulement (4 administrateurs actifs) ; pas de nouvelle
page, `src/access.js` inchangé. Non vérifié : aperçu dans le vrai bureau (la
fonction n'est pas en base). Hors tâche : deux workflows
(`verify-refonte-lot4`, `verify-organisation-jour`) échouent aussi sur `main`.

**Tâche 1c — téléphone à valider (en ligne, #474).** Réutilise les réponses du
portail (section `telephone`), sans nouvelle table. Le client saisit : la fiche
garde l'ancien numéro, une seule demande en attente (la dernière remplace la
précédente ; saisir son numéro actuel n'en crée pas). Le conseiller (page CRM ou
Structuration) accepte ou refuse sur la fiche client ; le client voit « en cours
de vérification », puis « vérifié » ou « refusé » avec le motif ; l'aperçu admin
montre la même chose. Migration (version 20261209151735) : 0 ligne touchée,
retour arrière dans `sql/202612_portail_client_invest_telephone_rollback.sql`.
Banc sur les 2 comptes réels, annulé : 26/26 (client refusé à la validation,
autre client sans visibilité, comptable et visiteur refusés, numéro invalide
refusé) ; comptes et empreinte des téléphones identiques avant / après.
54 contrôles verts ; déploiement terminé ; application ouverte. Non vérifié :
essai depuis un vrai compte client et dans le vrai bureau (démonstration de
l'étape 3).

**Tâche 4 — charte bleu nuit et or (en ligne, #479).** Fond bleu nuit, en-tête
avec le symbole doré, cartes blanches à liseré or, boutons or ; une colonne sur
téléphone, zones tactiles ≥ 44 px, texte 16 px, aucun débordement (mesuré à
360, 390 et 1366 px). Écrans de connexion, mot de passe, lien expiré et accès
refusé à la même charte. Libellés réécrits au ton chaleureux (« Votre projet
avance », « Vos informations », « Documents à nous transmettre », « Bien reçu,
votre conseiller le vérifie »…), liste complète dans #479. Couleurs tirées d'un
module de charte unique (`src/Invest/charteFiche.mjs`, `CHARTE_FICHE` déplacée
sans changement pour le bureau). Nouveau contrôle : aucun mot interdit de la
skill dans l'écran client, dans tous les états. Captures (exemple issu des
tests, données fictives) dans `docs/projets/captures/portail-t4/`. Après
déploiement, la nouvelle page de connexion `/espace-client` est en ligne, sans
erreur. Non vérifié : vrai téléphone, vrai compte client.

**Tâche 5 — « Où en est votre projet ? » (en ligne, #489).** Bloc juste après
« Bonjour … » : étape en cours expliquée, prochaine étape, et « Votre conseiller
s'en occupe » ou « Nous avons besoin de vous » avec un lien vers la rubrique
(tâche à faire, document demandé, information à revoir ou à compléter pendant
Collecte / Documents). Textes dans un module pur (`src/Portail/ouEnEst.mjs`),
un par étape du référentiel (11) ; étape inconnue, tout terminé, pas commencé,
entre deux étapes, en pause, arrêté et données indisponibles affichés
distinctement. Plusieurs étapes en cours (9 dossiers sur 25) : la première du
parcours est expliquée, les autres citées « En parallèle ». Un seul dossier
affiché (la base n'autorise qu'un dossier non clos par client). Captures
(exemple issu des tests, données fictives) dans
`docs/projets/captures/portail-t5/`. 2 corrections utilisées (contrôles de la
tâche, puis ordre du journal partagé avec un autre projet). Déploiement
terminé, application ouverte. Limite : voir la question 5b.

**Tâche 6 et 6b — carte du conseiller (en ligne, #497 ; migration 20261209181000).**
Le conseiller présenté est celui du dossier Invest du client (dossier non clos,
sinon le plus récent), jamais un collaborateur désactivé ; le champ texte libre
« conseiller » de la fiche client n'est pas utilisé (8 dossiers sur 25 ne
concordent pas). Nouvelle table `invest_conseiller_cartes` (photo réduite à
320 px rangée dans la ligne, téléphone pro, WhatsApp, lien de réservation),
avec `profero_collaborateurs_seulement` et accès administrateurs seulement ;
contraintes : liens Google Agenda uniquement, WhatsApp au format international.
Vue client `portail_conseiller` (5 colonnes : nom, photo, téléphone, WhatsApp,
lien). Aperçu admin mis à jour. Réglage dans Réglages Invest → Utilisateurs →
« Carte espace client » (administrateurs). Banc sur la base réelle, annulé :
chaque client ne voit que son conseiller, aucune colonne non publique,
visiteur, compte sans portail et collaborateur non admin refusés, aperçu égal à
l'écran client ; comptages identiques. Comptages : 28 clients dont 3 sans
conseiller attribué ; 2 conseillers ; aucun téléphone de conseiller saisi
aujourd'hui. « Réponse sous 72 h ouvrées » non affiché sur la carte : il
porte sur le fil de messages (tâche 12). Captures (exemple issu des tests,
données fictives) dans `docs/projets/captures/portail-t6/`. Vérifié au passage :
la table `utilisateurs` est protégée par le déclencheur
`utilisateurs_proteger_champs_sensibles`.

**Tâche 5b — « vous devez agir » (en ligne, #502).** La vue client des étapes
reçoit une seule colonne oui / non, `client_doit_agir`, vraie quand le bureau a
désigné le client sur l'étape (`balle = 'client'`) ; aucune autre valeur
interne (Profero, banque, notaire, tiers, collaborateur désigné) n'est exposée.
En base : 2 étapes en cours attendent le client sur 275, dont 1 chez un client
qui a un accès portail. Le bloc « Où en est votre projet ? » affiche alors
« Nous avons besoin de vous » avec une phrase propre à l'étape et un lien vers
la carte du conseiller (seulement si un conseiller est affiché). Migration
20261209182731 ; aperçu admin mis à jour et toujours égal à l'écran client.
Banc sur les 2 comptes réels, annulé : lignes et colonnes inchangées, aucune
valeur interne visible, visiteur et compte sans portail refusés ; 275 étapes
avant / après, empreinte identique. 67 contrôles verts, déploiement terminé.

**Démonstration de l'étape 3 — déroulé proposé à Matthieu.**
1. Réglages Invest → Utilisateurs → « Carte espace client » : remplir la carte
   d'un conseiller (photo, téléphone, WhatsApp, lien Google Agenda).
2. CRM → fiche du client qui a un accès portail → menu « ••• » → « Voir comme
   le client » : nouvelle charte, « Où en est votre projet ? », carte du
   conseiller, informations, documents à transmettre.
3. Avec le compte client de démonstration (adresse Profero), sur téléphone,
   ouvrir `/espace-client` : même écran ; corriger le téléphone → « en cours de
   vérification » ; déposer une pièce.
4. Retour sur la fiche client : accepter le téléphone, vérifier la pièce.
Points jamais vus en conditions réelles jusqu'ici : dépôt réel d'une pièce,
saisie réelle du téléphone, aperçu dans le vrai bureau.

**Tâche 7 — « Votre recherche » (en ligne, #506 ; migration 20261210080649).** Source
unique : la carte « Dossier investisseur » de la fiche client
(`invest_clients.budget` et `strategie_data`), déjà utilisée par le bureau.
Remplissage (28 clients) : budget 23, zones 1, apport 1, travaux acceptés 2,
rendement visé 0, stratégie 0. Montrés : budget, apport, rendement visé, zones
(texte libre, 200 caractères), stratégie et travaux acceptés (valeurs de liste
seulement, jamais de texte libre ; « À préciser » = vide). Internes, jamais
montrés : remarques, honoraires, responsable, urgence (sert au score
commercial), fiscalité (préconisation Profero), ancienne clé `strategie`, etc.
Type de bien : n'existe pas dans la fiche, non affiché. Questionnaire du dossier
(1 sur 26 rempli) non utilisé, pour garder une seule source. Vue client
`portail_recherche` (6 colonnes) et aperçu admin mis à jour ; migration
`20261210090000_portail_client_invest_recherche.sql`, retour arrière dans
`sql/`. Banc sur les 2 comptes réels, annulé : chacun ne voit que ses critères,
aucun champ interne, visiteur / compte sans portail / non-admin refusés, aperçu
égal à l'écran ; comptages et empreintes identiques. Captures (exemple issu des
tests, données fictives) dans `docs/projets/captures/portail-t7/`. Non fusionnée
avant l'accord : sans la vue, la carte afficherait une erreur aux clients.

**Tâche 8 — biens montrés (en ligne, #513 ; migration 20261210094348).** Sur
`invest_propositions` (14 lignes, 10 clients ; statuts réels : proposé 5, offre
en cours 4, intéressé 3, refusé 2) : 3 colonnes (`montrer_client`, décochée
par défaut ; motif d'écart ; précision) et 4 contraintes (bien montré et écarté
⇒ motif ; « Autre » ⇒ précision ; précision ≤ 300 caractères, sans vendeur,
agence, honoraires, négociation, lien ni e-mail). Motifs : prix trop élevé,
rentabilité insuffisante, travaux trop lourds, emplacement, état / diagnostics,
copropriété, vendu entre-temps, autre. Vue client `portail_biens` (9 colonnes :
type, ville, surface, prix affiché, statut traduit, motif, précision, date,
identifiant). Internes, jamais exposés : adresse, code postal (cas douteux),
vendeur et son téléphone, agence, lien d'annonce, notes, offre (prix négocié),
travaux, coût, rendement et cash-flow (non validés, prévus en tâche 9),
coordonnées GPS, référence interne. Photos non exposées (peuvent montrer la
façade). Bureau : case et motif dans l'onglet Biens de la mission, case grisée
tant que la base n'est pas à jour. Banc dans une transaction annulée (lignes
fictives, les 2 comptes portail n'ayant aucune proposition) : 36/36, comptages
et empreintes identiques. Retour arrière avec table de sauvegarde datée.
Captures (exemple issu des tests, données fictives) dans
`docs/projets/captures/portail-t8/`.

### Tâche 9a — envoi d'une opportunité validée (10/12/2026, en ligne)

Demande de fusion #518 (contrôles verts), migration
`20261210150000_portail_client_invest_propositions.sql`, appliquée le 10/12
(version 20261210104716) après accord de Matthieu ; vérifiée après
application (policies, aucun droit visiteur, compte sans portail : 0 ligne,
envoi et aperçu refusés) ; fusionnée, déploiement terminé, application ouverte.
Règles reprises du projet Opportunités : seule une version validée (admin,
super admin, direction), non remplacée, opportunité non « à actualiser ».
Le client voit : titre, accroche, description, stratégie, ville, secteur,
points forts et de vigilance, mentions, validité, chiffres clés tels que
validés (nature réel / estimé / calculé), plan de financement sans la ligne
« honoraires Profero Invest », logements ; adresse exacte seulement sous
mission signée. Jamais : calcul complet, vendeur, agence, annonce, notes,
offre, GPS, référence interne, auteurs. Table `invest_opportunite_envois`
(réservée aux collaborateurs, aucune écriture directe), fonctions
`invest_envoyer_opportunite` / `invest_retirer_envoi_opportunite`
(SECURITY DEFINER, search_path vide, Opportunités + CRM requis, aucune
écriture dans `invest_dossier_etapes`), vue `portail_propositions`, aperçu admin
avec clé `propositions`. Délai de réponse 72 h préparé pour la tâche 10. Banc
dans une transaction annulée : 25 tests verts, comptages et empreintes
identiques. Base : 3 opportunités, 4 versions toutes validées, 14 dossiers
sous mission signée, 2 comptes portail. Captures (exemple issu des tests,
données fictives) dans `docs/projets/captures/portail-t9/`.

### Tâche 9b — photos et mémorandum (10/12/2026, en ligne)

Demande de fusion #526 (branche `claude/portail-t9b-memorandum-202612101053`),
migration `20261210170000_portail_client_invest_photos_memorandum.sql` et
fonction Edge `portail-proposition-photos` **non appliquées / non déployées**.
Mémorandum figé une fois par version à l'envoi (`invest_figer_memorandum`),
contrôlé en base (`invest_memorandum_controle` : chiffres = version validée,
aucune donnée interne ni adresse), non réécrivable ; blocs dépubliés (tâche
3l) absents. Photos : celles de la version validée, seulement si le point de
check-list « aucune photo ne permet de retrouver l'adresse » est coché ;
liens signés 30 min par la fonction Edge, chemins jamais exposés ; envoi
retiré = plus rien servi. Banc sur la vraie base (transaction annulée, 2
comptes portail réels, données fictives) : 65/65, base intacte. Arrêt : le
contrôle « Verify Portail client Invest » reste rouge après 2 corrections
(nouveau script `verif-portail-photos-memorandum`, cas 11, 14, 18 : base de
test incomplète et options de compilation manquantes — défaut du script, pas
du produit). Cas douteux listés dans la question en attente.

Suite (10/12) : 3e correction limitée au script de test (base de test complète,
options de compilation) → 94 contrôles verts. Les 4 éléments retenus étaient
déjà montrés : aucun changement de migration. Une migration d'une autre
session (20261210104904, suivi des demandes d'opportunités) appliquée entre-temps
ne touche pas le portail (vérifié). Migration appliquée (20261210141628) ;
fonction Edge déployée ; après application : protection « réservé aux
collaborateurs » en place, aucun droit visiteur, compte sans portail : 0 ligne,
photos / figeage / chemins refusés ; #526 fusionnée, déploiement terminé,
application ouverte sans erreur.

### Tâche 10 — réponse du client (10/12/2026, en ligne)

Demande de fusion #532 (94 contrôles verts), migration
`20261210190000_portail_client_invest_reponse_proposition.sql` **non
appliquée**. Colonnes de réponse ajoutées à `invest_opportunite_envois` (une
réponse par envoi) ; fonction `portail_repondre_proposition` (SECURITY DEFINER,
search_path vide, client propriétaire, envoi actif, dans le délai, une seule
fois, jamais `invest_dossier_etapes`) ; « Sans réponse » calculé à la lecture ;
vue bureau `invest_opportunite_envois_suivi` (droits du lecteur) ; tâche
conseiller dans `invest_mission_actions` (étape Opportunités, invisible du
client, sans relance e-mail, une seule par réponse). Motifs « Pas pour moi »
proposés : au-dessus de mon budget, rentabilité insuffisante pour moi,
emplacement, trop de travaux, type de bien, pas le bon moment, autre (précision
obligatoire). Message libre 500 caractères, sans e-mail, lien, téléphone ni
balise. Banc sur la vraie base (transaction annulée) : 45/45, comptages et
empreintes identiques. Non vérifié : rattachement de la tâche au dossier par
le déclencheur existant, comportement de `cron-invest-echeances` sur ces
tâches. Hors tâche : page de réservation (11), réattribution (11a/11b),
e-mails (14).

Mise en service (10/12) : migration appliquée (20261210154335), rien d'autre
appliqué entre-temps sur le portail ; après application : 22 colonnes dans la
vue client, aucune policy ajoutée, aucun droit visiteur ni d'écriture directe,
compte sans portail : 0 ligne et réponse refusée ; #532 fusionnée, déploiement
terminé, application ouverte sans erreur.

### Tâche 11 — « Intéressé » → rendez-vous (10/12/2026, en ligne)

Après « Intéressé », bloc « Prenez rendez-vous avec votre conseiller » avec le
lien de réservation de la carte conseiller (même lecture, aucun recalcul) ;
sans lien : « Votre conseiller vous recontacte rapidement » avec téléphone /
WhatsApp s'ils existent ; aucun conseiller : message sans bouton ; carte
illisible : erreur distincte ; aperçu admin : bouton désactivé. Défaut trouvé
et corrigé : un double clic envoyait deux demandes (la base refusait déjà la
seconde) ; garde « un seul envoi à la fois » ajoutée. Aucune migration ni
changement de droits. Banc double clic sur la vraie base (transaction annulée,
2 comptes réels) : 1 tâche par client, base intacte. Nouveau contrôle
`verif-portail-interesse-rdv`. #535 fusionnée, déploiement terminé, application
ouverte sans erreur. Captures (exemple issu des tests, données fictives) dans
`docs/projets/captures/portail-t11/`.

### Tâche 11a — responsable d'équipe (10/12/2026, en ligne)

Demande de fusion #540 (78 contrôles verts), migration
`20261210200000_invest_responsable_equipe.sql` **non appliquée**. Existant :
pas de table de réglages Invest, aucune notion d'équipe, aucun compte
« direction » (4 admins, 2 commerciaux Invest actifs). Modèle : une seule
personne pour tout Invest (collaborateur Invest actif), tables
`invest_responsable_equipe` et `..._historique` (réservées aux collaborateurs,
aucune écriture directe), fonctions `invest_designer_responsable_equipe`
(admin, super admin, direction — même règle que la validation des
opportunités), `invest_responsable_equipe_lire` (pour la 11b),
`invest_responsable_equipe_candidats`. Écran : Réglages Invest → Utilisateurs,
visible des seuls administrateurs (Admin.jsx n'ouvre qu'au rôle exact
« admin » ; direction et Super Admin ne voient pas la page — l'ouvrir serait un
changement de droits, non fait). Banc sur la vraie base (transaction annulée,
direction simulée) : 30/30, base intacte.

Mise en service (10/12) : migration appliquée (20261210195820) ; après
application : 4 policies (dont 2 `profero_collaborateurs_seulement`), aucun
droit visiteur ni d'écriture directe, 3 fonctions à search_path vide, compte
sans droits refusé ; 0 désignation ; #540 fusionnée, déploiement terminé,
application ouverte sans erreur.

### Tâche 11b — sans réponse, relance, réattribution (10/12/2026, en ligne)

Demande de fusion #544 (80 contrôles verts), migration
`20261210210000_portail_client_invest_sans_reponse.sql` **non appliquée**.
Tâche planifiée de la base `invest_propositions_sans_reponse` (minute 23 de
chaque heure) → `invest_traiter_propositions_sans_reponse(now())` (idempotent,
rattrapage, non appelable par l'application) : une relance par envoi expiré
(`invest_mission_actions`, `source_module='portail_relance_sans_reponse'`,
invisible du client, sans e-mail) et une notification dans la cloche Invest
(`invest_action_notifications`, catégorie retard) au responsable ; sans
responsable : pas de notification, bandeau rouge sur la fiche client, rattrapage
après désignation. « Confier à un autre conseiller »
(`invest_confier_client_conseiller`, SECURITY DEFINER, search_path vide) :
réservé au responsable désigné (un admin non responsable est refusé), client
avec au moins une proposition sans réponse, cible collaborateur Invest actif ;
réécrit `invest_dossiers.conseiller_id` (mission lue par la carte
conseiller), `invest_clients.conseiller` et les tâches ouvertes de
relance / réponse ; historique dans `invest_conseiller_reattributions`
(réservée aux collaborateurs, sans écriture directe). Jamais
`invest_dossier_etapes`. Banc sur la vraie base (transaction annulée) conforme,
base intacte. Non vérifié : passage réel de la tâche planifiée, e-mail interne
du matin `cron-invest-echeances` sur ces relances ; un profil « agent EDL »
Invest actif peut être choisi comme conseiller.

Mise en service (10/12) : migration appliquée (20261210204156) ; après
application : tâche planifiée active (12 tâches planifiées au total), table
d'historique avec `profero_collaborateurs_seulement`, traitement non exécutable
par authenticated ni service_role, réattribution et contexte refusés à un
compte sans droits ; passage à vide du traitement : 0 relance, 0 notification
(aucun envoi réel) ; #544 fusionnée, déploiement terminé, application ouverte
sans erreur.

Démonstration de l'étape 5 validée par Matthieu le 10/12/2026.

### Tâche 12 — fil de messages (en ligne)

Demande de fusion #549, branche `claude/portail-t12-messages-202612102050`,
81/81 contrôles verts du premier coup. Migration
`20261210220000_portail_client_invest_messages.sql` NON appliquée (arrêt
droits : le client reçoit un droit d'écriture). Une table
`invest_portail_messages` (un fil par client, `profero_collaborateurs_seulement`,
aucune écriture directe, message non modifiable), vue client 6 colonnes (sans
identifiant ni e-mail du collaborateur), 4 fonctions SECURITY DEFINER
(search_path vide, aucune écriture dans `invest_dossier_etapes`) : envoi et
« marquer lu » côté client (30 messages / heure, doublon de moins de 30 s
ignoré), réponse et « marquer lu » côté bureau (collaborateur Invest actif avec
CRM ou Structuration ; refus si le client n'a pas d'accès portail actif).
Texte : 1 à 2 000 caractères, balises, caractères de contrôle et invisibles,
e-mails et liens refusés, téléphone accepté. Colonnes de lecture prêtes pour la
tâche 13. `portail_apercu_client` redéfinie depuis la base (fil en lecture
seule, ne marque rien comme lu). Validation du téléphone
(`invest_portail_reponses`) laissée telle quelle : à traiter à part si
souhaité. Banc sur la vraie base (transaction annulée) : 71/71, base intacte.
Retour arrière : `sql/202612_portail_client_invest_messages_rollback.sql`.
Captures (exemple issu des tests, données fictives) :
`docs/projets/captures/portail-t12/`.

Mise en service (10/12) : validée par Matthieu (« oui, applique-la »). Avant
application : aucune migration intervenue depuis 20261210204156, objets
absents, aperçu en base identique à celui repris par la migration (empreinte
comparée). Les caractères invisibles de la règle de texte ont été réécrits en
échappements lisibles (`\u200b`…, même règle), contrôles verts (82/82).
Migration appliquée (20261210213136) ; après application : policies
`profero_collaborateurs_seulement` (restrictive) et lecture posées, aucune
écriture directe pour authenticated, rien pour anon, 4 fonctions SECURITY
DEFINER à search_path vide, caractère invisible et inversion de sens refusés,
téléphone accepté, 0 message ; compte inconnu : vue 0 ligne, envoi, réponse,
« marquer lu » et écriture directe refusés. #549 fusionnée, déploiement
terminé, application ouverte sans erreur. Non vérifié : un vrai message depuis
un téléphone client et une vraie réponse du bureau.

### Tâche 13 — alerte au bureau à chaque message client (en ligne)

Aucun changement de droits (ni fonction SECURITY DEFINER, ni policy, ni GRANT,
ni table). Déclencheur avant insertion sur `invest_portail_messages` (pas
SECURITY DEFINER : il s'exécute sous `portail_envoyer_message`) : notification
dans la cloche Invest (catégorie « message », `source_module='portail_message'`)
au conseiller actif du dossier, sinon au responsable d'équipe, sinon personne
(bandeau explicite). Au plus une notification non lue par client et
destinataire (index unique partiel), mise à jour en cas de rafale. Une panne de
notification n'empêche jamais l'enregistrement du message : trace
`alerte_statut='erreur'` + `alerte_erreur`, avertissement au journal, bandeau
« prévenez le conseiller directement ». Second déclencheur : notification
passée lue quand le bureau répond ou marque lus. Bandeau sur la fiche client :
non lus, ancienneté, échéance 72 h ouvrées (3 jours ouvrés, heure de Paris,
week-ends et fériés exclus via `joursFeriesFrance`, hors Alsace-Moselle), qui a
été prévenu ; états chargement / erreur / base pas à jour / aucun / non lus
distincts. Module pur `src/Invest/crm/alerteMessages.mjs`. Jamais
`invest_dossier_etapes`. Banc du sous-agent sur la vraie base (annulé) : 10/10,
base intacte. Une correction des scripts de contrôle (2 rouges au premier
passage, fautes dans les scripts eux-mêmes).

Mise en service (11/12) : migration intercalée d'une autre session
(20261210215955 `invest_opportunites_canaux_reseaux`) vérifiée : ne touche ni
les messages ni les notifications. Migration appliquée (20261211064929) ; après
application : 5 colonnes, 3 déclencheurs, index présent, aucune fonction
SECURITY DEFINER ajoutée, pas d'écriture directe pour authenticated,
notifications toujours 96. Essai annulé avec un vrai compte portail : message
enregistré, statut « notifie », 1 notification « message ». #555 fusionnée,
déploiement terminé, application ouverte sans erreur. Non vérifié : un vrai
message depuis un téléphone client et l'affichage réel dans la cloche ;
compteur de non lus dans la liste CRM non fait (optionnel).

### Tâche 14a — modèle unique des e-mails clients (en ligne)

Module pur `supabase/functions/_partage/emailClientModele.mjs` (précédent
suivi : `notificationsPushV1.mjs`, lisible par les fonctions Edge, `api/` et
l'écran), façade `src/Portail/emailClientModele.js`. `construireEmailClient`
rend objet, HTML et texte ; refuse de fabriquer un e-mail incomplet
(`ErreurModeleEmail`). Boutons : https seulement vers
`planning-chantiers.vercel.app`, `calendar.app.google`, `calendar.google.com`.
Aucune image (rendu identique images bloquées). Charte et règles de liens du
conseiller recopiées, le contrôle vérifie qu'elles restent identiques.
Aperçus (exemple issu des tests, données fictives) : invitation, invitation
renvoyée, pièces à transmettre (bouton « Déposer mes pièces » proposé), « Action
à traiter » et relance d'une tâche « Client », confirmation « Je suis
intéressé » au prospect (ajoutée le 10/12 par le projet Opportunités, absente de
l'inventaire du 09/12). Contrôle `scripts/verif-email-client-modele.mjs` en mode
inventaire, 5 envois restant à migrer : `portail-inviter-client`,
`FicheDocuments.jsx`, `send-mission-email` (depuis `CRM.jsx`),
`send-mission-daily-reminders` (déployée sans code dans le dépôt),
`emailsDemande.mjs`. Interrupteur `EMAIL_CLIENT_BLOQUANT` à passer à `true` à
la fin de 14b. Non vérifié : rendu dans Gmail / Outlook / Apple Mail ;
valeurs de `PORTAIL_SITE_URL` et `APP_BASE_URL` en production. #558 fusionnée,
déploiement terminé, application ouverte sans erreur.

### Tâche 14b — e-mails clients au modèle (en ligne)

#561 (« NE PAS FUSIONNER AVANT DÉMONSTRATION »), 100/100 contrôles verts après
1 correction des tests. Aucune migration, rien déployé ni envoyé. 5 e-mails :
invitation (`portail-inviter-client`, partie de la version déployée v2 dont
seules les couleurs différaient), pièces à transmettre (`emailPieces.mjs`),
tâche « Client » (`_partage/emailsMissionClient.mjs` dans `CRM.jsx` —
**découverte : aujourd'hui le client reçoit l'e-mail interne** « Bonjour
Client », tutoiement, lien vers le bureau, par deux chemins : bouton « Mail » et
« Assigner une tâche »), relance quotidienne (`send-mission-daily-reminders` v15
rapatriée à l'identique puis migrée ; même défaut : e-mail interne au client),
confirmation au prospect (`emailsDemande.mjs`). Contrôle
`verif-email-client-modele` en mode bloquant. Mise en ligne après accord :
fusion (Vercel), puis redéployer `send-mission-daily-reminders` puis
`portail-inviter-client`. Autres constats non traités : bouton « Agenda » d'une
tâche « Client » invite le client avec une description interne
(`create-mission-calendar-event`) ; `api/send-email.js` n'envoie pas la version
texte ; relance envoyée à l'adresse saisie sur la tâche. Non vérifié : rendu
Gmail / Outlook / Apple Mail, envoi réel, valeurs de `PORTAIL_SITE_URL` et
`APP_BASE_URL` en production.

Mise en service (11/12) : validée par Matthieu. #561 fusionnée (100/100),
déploiement Vercel terminé, application ouverte sans erreur. Fonctions Edge
redéployées depuis le dépôt : `send-mission-daily-reminders` v16 (en premier),
puis `portail-inviter-client` v3, chacune avec `_partage/` ; démarrage vérifié
sans effet (invitation : 401 « Connexion requise » avec la clé publique ;
relance : réponse à OPTIONS, la relance elle-même n'a pas été déclenchée pour
ne rien envoyer). E-mail de test « Une action vous attend » construit par le
vrai module (données fictives) envoyé à l'adresse Profero de Matthieu. Non
vérifié : rendu Outlook / Apple Mail, première relance réelle (prochain passage
de la tâche planifiée).

### Tâche 14 — récapitulatif hebdomadaire (en service, envoi réel coupé)

#566 (« Migration NON appliquée — envoi réel désactivé »), 93/93 contrôles verts
après 1 correction du nouveau script. Module pur
`_partage/portailRecapHebdo.mjs` ; fonction Edge `portail-recap-hebdo` (non
déployée) appelée par `api/cron-dispatcher?job=portail_recap_hebdo` (pg_cron
14 h 05 et 15 h 05 UTC, n'agit qu'à 16 h heure de Paris le vendredi) ; journal
`invest_portail_recaps` (unicité client × semaine, statuts envoye / rien_a_dire
/ erreur / bloque / en_cours) ; `portail_recap_donnees(uuid)` exécutable par le
service_role seulement, pas SECURITY DEFINER ; interrupteur
`planning_config.portail_recap_hebdo = {"envoi_reel": false}` ; mode aperçu
`job=portail_recap_apercu` vers une adresse @groupe-profero.com d'un
collaborateur actif. Contenu : nouveautés de la semaine et ce qui attend le
client, sans texte des messages, nom de document, montant, honoraires, note
interne ni autre collaborateur. Semaine sans nouveauté : pas d'e-mail
(`rien_a_dire`). Banc (annulé) : client 1 → un récap partirait (pièces et
actions en attente comptées comme nouvelles au premier passage) ; client 2 →
rien à dire. Ordre de mise en service : fusion, déploiement de la fonction
Edge, migration, aperçu, puis interrupteur après feu vert.

Mise en service (11/12) : migration intercalée d'une autre session
(20261211065857 `invest_opportunite_demandes_canal`) vérifiée sans lien. #566
fusionnée, déploiement Vercel terminé, application ouverte sans erreur. Fonction
Edge `portail-recap-hebdo` v1 déployée depuis le dépôt (démarrage vérifié :
GET → 405). Migration appliquée (20261211121522) ; après application : 2
policies dont `profero_collaborateurs_seulement`, aucune écriture pour
authenticated, rien pour anon, `portail_recap_donnees` non exécutable par
authenticated ni anon et pas SECURITY DEFINER, interrupteur
`{"envoi_reel": false}`, tâche planifiée active (13 au total), journal vide.
Aperçus réels envoyés à l'adresse Profero de Matthieu pour les 2 clients à
accès actif : client 1 → e-mail « [Aperçu] » envoyé (2 nouveautés, semaine
2026-W50) ; client 2 → rien à dire, aucun e-mail. Journal toujours vide (l'aperçu
n'y écrit rien). Non vérifié : premier passage réel du vendredi 16 h 05.

### Tâche 14c — relance quotidienne aux clients coupée (11/12/2026, en ligne)

#571 fusionnée (81 contrôles verts). `send-mission-daily-reminders` lit le réglage
`relance_quotidienne_clients` avant toute lecture des tâches : seule la valeur
exacte `{"envoi_reel": true}` ouvre l'envoi aux clients. Coupé : les tâches
« Client » ne sont ni envoyées, ni marquées relancées, ni en erreur ; elles sont
comptées dans la réponse (`bloque_clients`, motif). Relance aux collaborateurs
inchangée. Fonction redéployée en v17, démarrage vérifié par OPTIONS seulement
(aucun appel qui enverrait). Réglage absent en base = coupé (vérifié).

### Tâche 15 — collecte des sources du quotidien (11/12/2026, en attente de Matthieu)

#572 fusionnée (91 contrôles verts au premier passage, aucune correction) ;
déploiement Vercel terminé, application ouverte sans erreur. Livré : module pur
`src/Invest/quotidien/quotidienCollecte.mjs`, tâche du dispatcher
`quotidien_collecte` (sources en parallèle, 20 s max chacune, une ligne par
source et par passage : réussie / échec avec motif / non configurée), onglet
« 📰 Quotidien » dans les Réglages Invest (admin ; `src/access.js` inchangé),
contrôle `verif-quotidien-collecte` (échantillons figés, données fictives),
retour arrière `sql/202612_quotidien_collecte_rollback.sql`. Migration
`20261211130000_quotidien_collecte.sql` relue en entier : purement additive (3
tables, 3 index, tâche planifiée du lundi au vendredi 6 h 15 Paris), aucune
fonction ; vérifié sur la base que rien n'existe encore. **Non appliquée** : elle
ajoute une règle de lecture (CRM ou Structuration) sur les 3 tables → arrêt
obligatoire. Tant qu'elle n'est pas appliquée, l'onglet affiche « La collecte
n'est pas encore installée sur la base ». Sources attendues : BOFiP,
service-public.fr, ANIL, INSEE lues depuis la session (accès depuis Vercel non
vérifié) ; Banque de France, Légifrance, Judilibre : clés à obtenir.

### Tâche 15b — page « Actualités immobilières » (14/12/2026, en ligne)

#653 fusionnée (18 contrôles verts, aucune correction) ; déploiement terminé,
application ouverte sans erreur. Page `actualites` dans PAGES_INVEST et les listes
par défaut Invest ; onglet retiré des Réglages Invest ; détail technique des
sources visible des seuls administrateurs. Migration 15 modifiée avant
application (lecture via `invest_peut_voir('actualites')`) puis appliquée
(20261214113706). Avant : essai dans une transaction annulée — 1 ligne de
réglage, 11 rôles reçoivent la page, aucun autre changement. Sauvegarde :
`sauvegarde_20261214_access_pages_invest` (1 ligne). Après : 6 policies dont 3
`profero_collaborateurs_seulement` restrictives, aucun droit pour anon, aucune
écriture pour authenticated, sauvegarde illisible pour authenticated ; faux
utilisateur : 0 ligne, écriture refusée ; tâche planifiée active (15 au total).
Visible : admin (auto-grant + base) et les 11 rôles enregistrés dans
`access_pages_invest` ; rien côté Rénovation.

Premier passage manuel réel (14/12, 11 h 37 UTC, 4 s) : ANIL réussie (15 lus, 4
retenus), service-public réussie (22 lus, 13 retenus), BOFiP réussie (1), INSEE
réussie (105 lus, 0 retenu), Banque de France / Légifrance / Judilibre non
configurées. 18 éléments enregistrés (17 lois, 1 fiscalité), marqués week-end
(passage du lundi). Les codes PISTE ont été rangés après le début du
déploiement : nouvelle mise en ligne puis nouveau passage pour les prendre en
compte.

### Tâches 15c à 15f — page Actualités enrichie (14/12/2026, en ligne)

15c (#657) : filtre immobilier et pagination Légifrance ; nettoyage par migration
(le hook interdit les suppressions hors migration) après essai annulé : 44 lignes
sauvegardées puis retirées, 6 textes gardés. 15d (#659) : Banque de France via
BCE, sans clé. 15e (#661) : 6 séries INSEE (IRL, prix anciens France et
province, ICC, BT01, ILC ; aucun indice Angers/région n'existe) et presse
(Figaro Immobilier, BFM Immo, 20 Minutes filtré, Journal de l'Agence), titre +
lien + visuel de l'éditeur seulement ; Le Monde et Google Actualités exclus
(conditions d'utilisation) avec contrôle anti-retour ; migration additive
`quotidien_visuels` appliquée (20261214140823). 15f (#663) : Crédit Logement /
CSA (lecture de la page, échec visible si elle change) et Euribor 3 mois
(moyenne mensuelle BCE) + bouton vers la page EMMI ; aucun taux quotidien
recopié. Passage réel après 15f : 19 sources sur 19 réussies. Capture envoyée à
Matthieu (rendu du vrai écran avec les vraies données, hors menu).

### Tâche 15g — corrections (14/12/2026, en ligne)

#665 : « week-end » seulement pour une date de publication samedi ou dimanche ;
filtre immobilier sur service-public (ANIL non filtrée) ; bouton « Voir plus
d'articles » (lecture jusqu'à 300 articles de presse, 200 éléments officiels).
Deux migrations appliquées après essai annulé conforme, dans l'ordre :
`quotidien_periode_correction` (53 éléments repassés de week-end à jour,
sauvegardés dans `sauvegarde_20261214_quotidien_periode`, policy restrictive,
illisible par authenticated) puis `quotidien_nettoyage_service_public` (12
textes hors sujet sauvegardés dans `sauvegarde_20261214_quotidien_elements`,
qui compte désormais 56 lignes, puis retirés). Après : 7 week-end, 1
service-public, 62 éléments. Passage réel ensuite : 19/19 sources, 0 nouveau
(les textes retirés ne reviennent pas). Écartés par le filtre et discutables :
« Chèque énergie » et « Ce qui change en décembre 2026 » (un mot-clé suffirait
à les garder si Matthieu le souhaite).

### Tâche 16 — brouillons IA (14/12/2026, en attente de Matthieu)

PR #668 verte (18/18), non fusionnée ; migration
`20261214180000_quotidien_brouillons.sql` non appliquée. Elle crée deux tables
(`invest_quotidien_redactions`, `invest_quotidien_articles`, policy restrictive,
lecture `invest_peut_voir('actualites')`, écriture service_role seulement), le
job pg_cron `quotidien_brouillons` (6 h 45 Paris, jours ouvrés) et la fonction
SECURITY DEFINER `invest_quotidien_decider_article` (seule voie pour valider ou
refuser ; ne touche jamais `invest_dossier_etapes`). E-mail figé sur
matthieu.fumoleau@groupe-profero.com (sujet « [Essai interne] »), contrôle
`verif-quotidien-brouillons`. Matière : sources officielles et INSEE, sans presse
ni « reference ». IA : SDK Anthropic et clé déjà en place, coupe-circuit et
plafond mensuel de `api/ai.js`.

Arrêt obligatoire (droits). Question posée à Matthieu : accord pour la fonction
de validation, avec ces règles — lois, fiscalité, jurisprudence validées par
Matthieu seul (les autres administrateurs ne le peuvent pas) ; taux, conditions
bancaires et marché validables aussi par les rôles Invest conseiller,
commercial, direction, admin, super_admin (aucun compte n'a le rôle
« conseiller » ; les conseillers sont en « commercial »).

**Réponse de Matthieu (14/12/2026) :** « Oui, mets en ligne avec ces règles ».
Migration `quotidien_brouillons` appliquée (2 tables avec policy restrictive,
aucune écriture pour authenticated ni anon, fonction SECURITY DEFINER exécutable
par authenticated seulement, job pg_cron actif : 16 jobs). #668 fusionnée,
déploiement réussi, application ouverte sans erreur. Essai manuel réel :
6 brouillons (taux, lois, fiscalité, jurisprudence, marché, récap week-end),
0 échec, 40 articles de presse et 2 références écartés de la matière ; e-mail
« [Essai interne] … 6 brouillons à valider » reçu dans la boîte de Matthieu, seul
destinataire.

### Tâche 17 — rubrique « Actualités » du portail (14/12/2026, en attente de Matthieu)

PR #672 verte (18/18), non fusionnée. Migration non appliquée : une seule
fonction `portail_actualites(p_apercu)`, SECURITY DEFINER mais STABLE (aucune
écriture possible), search_path vide, exécutable par authenticated seulement.
Elle sert, à un client du portail connecté, les 20 derniers articles au statut
« valide » (colonnes publiables seulement, sources réduites à nom / lien /
date), et SEULEMENT si `planning_config.portail_actualites_clients` vaut
`{"visible_clients": true}` (absent aujourd'hui = fermé : le client ne voit
rien). Aperçu « Voir comme le client » pour les administrateurs, même fermé.
Base vérifiée en lecture : fonction absente, réglage absent, 6 articles tous en
brouillon.

Arrêt obligatoire (droits). Question posée à Matthieu : accord pour appliquer la
fonction et mettre l'écran en ligne, interrupteur laissé fermé.

**Réponse de Matthieu (14/12/2026) :** « Oui, mets en ligne en la laissant
fermée ». Migration `portail_client_invest_actualites` appliquée (fonction
SECURITY DEFINER STABLE, exécution authenticated seulement, anon refusé). #672
fusionnée, déploiement réussi, application et espace client ouverts sans
erreur. Interrupteur `portail_actualites_clients` toujours absent : rubrique
fermée aux clients.

### Tâche 17b — page publique (15/12/2026, préparée, en attente de Matthieu)

Accord pour préparer sans publier. Rien fusionné, aucune migration, aucun droit
`anon`. Planning-Chantiers #675 (18/18 verts) : la route publique existante
`api/opportunite-publique?actualites=1` sert, côté serveur avec la clé de
service, les articles « valide » seulement (liste blanche de colonnes), et
seulement si `planning_config.site_actualites_public` vaut
`{"visible_public": true}` (absent = fermé). profero-site #1 : pages rendues
côté serveur (`/actualites/`, une adresse par article, sitemap dédié, données
structurées), 404 tant que c'est fermé, charte des pages guides. profero-site
#2 : lien de menu, `sitemap.xml`, `robots.txt` — à fusionner en dernier.
Captures (vrais brouillons forcés « valide » dans le seul script de capture,
bandeau « Aperçu — non publiés ») envoyées à Matthieu.

Ordre de publication : #675 → vérifier `{"ouvert":false}` → profero-site #1 →
valider au moins un article → ouvrir l'interrupteur (décision de Matthieu) →
profero-site #2 → Search Console (facultatif).

**Réponse de Matthieu (15/12/2026) :** « Oui, mets en ligne en laissant la
rubrique fermée ». #675 fusionnée, déploiement réussi :
`api/opportunite-publique?actualites=1` répond `{"ouvert":false,"articles":[]}`.
profero-site #1 fusionnée, déploiement réussi : `/actualites/`, son sitemap et
une adresse d'article répondent 404 « introuvable » + noindex ; accueil et pages
guides 200 ; menu inchangé. Interrupteur `site_actualites_public` absent.
profero-site #2 (menu, sitemap, robots) NON fusionnée : à faire seulement après
ouverture de la rubrique, sur décision de Matthieu.

### Ouverture et démonstration de l'étape 8 (15/12/2026)

Matthieu (15/12) : « J'ai validé des articles » (6 validés, 1 refusé) ; ouverture
de la rubrique de l'espace client et du site ; lien de menu (« tu peux le
faire ») ; puis démonstration et synthèse. Réglages créés :
`portail_actualites_clients = {"visible_clients": true}` et
`site_actualites_public = {"visible_public": true}` (aucun e-mail ne lit ces
réglages). profero-site #2 fusionnée (menu, sitemap, robots). Défaut trouvé :
avec 7 liens, le bouton « Étudier mon projet » débordait du menu de l'accueil
sur ordinateur (34 à 83 px) ; corrigé par profero-site #3 (marge de 19 px
mesurée de 1121 à 1440 px ; pages guides déjà correctes).

Démonstration sur données réelles :
- chaîne automatique du 15/12 : collecte 6 h 15 (19/19 sources, 4 nouveaux),
  rédaction 6 h 45 (1 brouillon, 0 échec), e-mail envoyé à Matthieu seul ;
- espace client, simulé avec le compte portail de démonstration
  (suivi-location@, transaction annulée) : rubrique visible, 6 articles, l'article
  refusé absent, aucune colonne interne servie ;
- site : `/actualites/` 200, indexable, sitemap dédié à 7 adresses, page article
  avec canonical et données structurées ; source publique
  `{"ouvert": true}`, 6 articles, aucun champ privé.

Qui reçoit quoi : 2 comptes portail actifs, tous deux internes
(suivi-location@groupe-profero.com, adresse personnelle de François) ; aucun
client réel n'est invité. Récapitulatif hebdo : `envoi_reel: false`. Relance
quotidienne aux clients : réglage absent (= coupée).

## Synthèse de fin de projet (15/12/2026)

**Pour les clients Invest (dès qu'ils seront invités dans leur espace)** : un
espace aux couleurs du groupe, pensé pour le téléphone, qui répond à « Où en
est votre projet ? » ; carte du conseiller (photo, téléphone, WhatsApp, prise de
rendez-vous) ; critères de recherche ; biens montrés et biens écartés avec la
raison ; propositions d'investissement avec photos et mémorandum, réponse en
3 jours (« Intéressé » → réservation d'un rendez-vous) ; fil de messages avec
le conseiller ; dépôt de pièces ; actualités immobilières validées.

**Pour les conseillers et la direction** : « Voir comme le client » ; alerte à
chaque message client ; tâche de relance quand une proposition reste sans
réponse, responsable d'équipe prévenu ; page « Actualités immobilières » pour
tous les rôles Invest (19 sources lues chaque matin, taux Crédit Logement /
BCE, Euribor 3 mois, INSEE, presse) ; brouillons d'articles par l'IA chaque
matin, validés par un conseiller (taux, marché) ou par Matthieu seul (lois,
fiscalité, jurisprudence) ; e-mails clients au même modèle bleu nuit et or.

**Pour le site du groupe** : rubrique « Actualités » publique, une page par
article, lisible par Google, mise à jour automatiquement à chaque validation.

**Chiffres** : aucun chiffre financier de chantier touché. Actualités : 66
éléments en base, 19 sources sur 19 lues, 7 articles rédigés, 6 publiés.
Sauvegardes de nettoyage : `sauvegarde_20261214_quotidien_elements` (56 lignes),
`sauvegarde_20261214_quotidien_periode` (53), `sauvegarde_20261214_access_pages_invest` (1).

**Points en suspens (décisions de Matthieu)** :
1. inviter les premiers vrais clients dans leur espace ;
2. récapitulatif hebdomadaire : feu vert sur l'aperçu, puis `envoi_reel: true` ;
3. relance quotidienne aux clients : coupée jusqu'à « tout sera fin prêt » ;
4. « Chèque énergie » et « Ce qui change en décembre 2026 » écartés par le
   filtre service-public (un mot-clé suffirait à les garder) ;
5. actualité locale d'Angers : aucune source autorisée trouvée (Ouest-France
   sans flux par ville, presse régionale refusée) ;
6. aucun compte n'a le rôle « conseiller » (les conseillers sont en
   « commercial »).

**Entrées du journal des mises à jour** : 24 entrées du 09/12 au 15/12 (portail
client, messages, propositions, e-mails, actualités), dont la dernière
« Actualités immobilières ouvertes : dans l'espace client et sur
www.groupe-profero.com ».

**Statut du projet : terminé.**
