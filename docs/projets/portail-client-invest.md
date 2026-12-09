# Projet : Portail client Profero Invest — version 2

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Historique de la version 1 (7 étapes d'octobre 2026) : `docs/project/PORTAIL-CLIENT-INVEST-PLAN.md`.

> Les sections de Matthieu ci-dessous sont **rédigées par Claude le 09/12/2026 à
> partir des réponses de Matthieu aux 19 questions du même jour**. Elles ne font
> foi qu'une fois relues et validées par Matthieu (voir « Questions ouvertes » en
> fin de fichier). Après validation, Claude ne les modifie plus.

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

Le quotidien immobilier sert aussi au marketing (site, LinkedIn).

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
- « Intéressé » crée **une tâche pour le conseiller ET une prise de rendez-vous**
  (Google Agenda, jamais le calendrier iPhone).

**Échanges et notifications**
- Un **fil de messages** par client avec son conseiller, dans le portail.
- E-mail au client : **un récapitulatif hebdomadaire** (pas d'e-mail à chaque
  événement), par la messagerie Profero.
- Carte du conseiller : photo, téléphone, WhatsApp, prise de rendez-vous.

**Quotidien immobilier**
- Publication **chaque jour**, même contenu pour tous les clients.
- **Rien n'est publié sans validation humaine.** Le valideur dépend de
  l'importance du sujet (voir questions ouvertes).
- Résumés rédigés par Profero avec lien vers la source ; jamais de recopie
  d'article de presse. Mention « Information générale, ne constitue pas un conseil
  personnalisé » sur chaque article.
- Réutilisable pour le marketing (site, LinkedIn).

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
7. **Récapitulatif hebdomadaire** par e-mail.
8. **Quotidien immobilier** — collecte et brouillons automatiques chaque matin,
   validation, publication dans le portail, export marketing.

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
| 0 | Validation de ce fichier par Matthieu | en attente de Matthieu | arrêt | réponses aux questions ouvertes notées dans le journal | |
| 1 | État réel : migrations portail appliquées ou non, fonctions déployées, essai avec un compte de démonstration | à faire | auto (lecture seule) | tableau « construit / en service » dans le compte rendu | |
| 2 | Écran du portail découpé : affichage séparé du chargement des données (prérequis de l'aperçu) | à faire | auto | écran client identique (contrôle `verif-portail-ecran`) | |
| 3 | « Voir comme le client » : lecture des données d'un client par un admin, aperçu en lecture seule dans le bureau | à faire | **arrêt obligatoire (droits)** | un non-admin est refusé ; aperçu = écran client (même composants) ; aucun bouton d'écriture | |
| 4 | Charte bleu nuit et or, mise en page téléphone d'abord, ton chaleureux | à faire | auto | captures téléphone et ordinateur | |
| 5 | Accueil « Où en est votre projet ? » : étape expliquée, prochaine étape, qui agit | à faire | auto | contrôle des textes par étape ; étape inconnue lisible | |
| 6 | Carte du conseiller : photo, téléphone, WhatsApp, lien de prise de rendez-vous (réglés dans la fiche collaborateur) | à faire | auto + migration additive | conseiller sans photo / sans lien : affichage propre, jamais vide | |
| — | **Démonstration étape 3** | à faire | arrêt | | |
| 7 | Critères de recherche visibles (lecture seule) | à faire | auto + migration additive | aucun champ interne exposé | |
| 8 | Biens montrés : case « Montrer au client » et motif d'écart sur la recherche (`invest_propositions`) ; vue client | à faire | arrêt droits (nouvelle vue client) | bien non coché invisible ; écarté sans motif refusé ; banc étanchéité deux clients | |
| 9 | Envoi d'une opportunité validée au client ; fiche et mémorandum dans le portail | à faire | arrêt droits | version non validée impossible à envoyer ; aucun champ interdit | |
| 10 | Réponse du client (3 choix, motif, délai 3 jours, « Sans réponse » après) | à faire | auto + migration additive | réponse après délai refusée ; tâche conseiller créée | |
| 11 | « Intéressé » → tâche conseiller + prise de rendez-vous Google Agenda | à faire | auto | voir question ouverte 3 | |
| — | **Démonstration étape 5** | à faire | arrêt | | |
| 12 | Fil de messages (table, écriture par fonction de la base, côté client et côté fiche client) | à faire | arrêt droits | banc étanchéité ; message vide / trop long refusé | |
| 13 | Alerte conseiller à chaque message client (bandeau fiche + notification) | à faire | auto | | |
| 14 | Récapitulatif hebdomadaire par e-mail (contenu, tâche planifiée) | à faire | arrêt (premier envoi réel) | aperçu de l'e-mail ; semaine sans nouveauté = pas d'e-mail vide | |
| 15 | Quotidien : sources et collecte automatique chaque matin (taux Banque de France, Légifrance, Judilibre, BOFiP…) | à faire | auto | collecte en échec visible, jamais « pas d'actualité » | |
| 16 | Quotidien : brouillons rédigés par l'IA, file de validation dans le bureau | à faire | auto + migration additive | aucun article publié sans validation | |
| 17 | Quotidien : rubrique dans le portail + export marketing (texte LinkedIn, page publique) | à faire | arrêt (page publique) | | |
| — | **Démonstration étape 8 — fin de projet** | à faire | arrêt | | |

## Journal des décisions

- **09/12/2026 — Réponses de Matthieu aux 19 questions de cadrage.** Bleu nuit et
  or ; téléphone d'abord ; photo et coordonnées du conseiller ; ton chaleureux ;
  seuls les biens choisis sont montrés ; raison d'écart affichée ; critères
  visibles non modifiables ; proposition = opportunité validée ; adresse exacte
  possible sous mission signée ; « Intéressé » = tâche + rendez-vous ; 3 jours
  pour répondre ; fil de messages ; récapitulatif hebdomadaire ; quotidien
  vraiment quotidien, même contenu pour tous, aussi pour le marketing ; valideur
  « selon importance » (à préciser) ; aperçu admin seulement, lecture seule.
- **09/12/2026 — Constat technique.** La recherche d'un client repose déjà sur
  `invest_propositions` (statuts À analyser, Proposé, Visite prévue, Visité,
  Refusé, Retenu) : les tâches 7-8 s'y appuient au lieu de créer un second
  suivi. L'application dispose déjà d'un service d'IA (`api/ai.js`), de tâches
  planifiées (`api/cron-dispatcher.js`) et d'une lecture de l'agenda d'équipe
  (`list-team-calendar-events`) : réutilisés pour les tâches 11 et 15-16.

## Questions ouvertes (à trancher avant la tâche concernée)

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

## Comptes rendus

(aucun pour l'instant)
