---
name: portail-client
description: Règles du portail client Profero Invest (/espace-client) décidées par Matthieu. À charger AVANT toute modification de src/Portail/, des vues ou fonctions de base portail_*, des fonctions Edge portail-*, ou de tout e-mail envoyé à un client Invest (invitation, pièces demandées, récapitulatif, proposition).
---

# Portail client Profero Invest

Le portail (`/espace-client`) est le lieu unique d'échange entre un client
Profero Invest et son conseiller. Le client l'ouvre surtout sur son téléphone et
doit comprendre sans appeler : où en est son accompagnement, le travail fait
pour lui, les propositions qu'on lui fait, qui est son conseiller.

Le fichier projet `docs/projets/portail-client-invest.md` fait foi en cas de
doute ; cette skill en résume les règles permanentes.

## Fichiers à lire avant de toucher au portail

- `docs/projets/portail-client-invest.md` — projet en cours (version 2).
- `docs/project/PORTAIL-CLIENT-INVEST-PLAN.md` — historique de la version 1.
- `src/Portail/portailVue.mjs` — logique pure et vocabulaire client.
- `src/Portail/hierarchieVue.mjs` — organisation de l'espace (17/12/2026).
- `src/Portail/portailChamps.mjs`, `PortailClient.jsx`, `MonDossier.jsx`,
  `MesPieces.jsx` — écrans.
- `supabase/migrations/*portail*` — liaison compte/client, vues `portail_*`,
  fonctions `portail_*`, dépôts.
- `supabase/functions/portail-*` — invitation, dépôt, lien de document.
- `scripts/verif-portail-*.mjs` — bancs de contrôle existants.

## Visibilité : rien n'est montré par défaut

- Le client ne voit que ce que Profero a **choisi** de lui montrer : tâches,
  événements, documents, dossiers, biens marqués visibles. Une nouvelle colonne
  « visible client » est **fausse par défaut**.
- Ne fuit **jamais** vers le client, ni à l'écran, ni dans une vue, ni dans un
  e-mail, ni dans une réponse d'API :
  - honoraires internes ;
  - notes internes ;
  - vendeur ;
  - agence ;
  - lien d'annonce ;
  - historique de négociation ;
  - prix négocié.
- Biens : seulement ceux que Profero choisit de montrer, sans compteur de tous
  les biens étudiés. Un bien montré comme écarté porte **toujours** une raison.
- Critères de recherche : visibles, jamais modifiables par le client.
- Propositions : uniquement une version d'opportunité **validée** ; ses chiffres
  sont ceux de la version validée (même service, même explication), présentés
  comme estimations prévisionnelles non garanties. Adresse exacte seulement
  sous mission signée.
- Une vue client liste ses colonnes une par une (jamais `select *`) : une
  colonne ajoutée plus tard à la table ne doit pas apparaître toute seule.

## Le client n'écrit jamais en direct dans le dossier

Toute saisie du client (réponses, téléphone, dépôts de pièces, réponse à une
proposition, messages) passe par une **fonction de la base** (`portail_*`) ou
une fonction Edge `portail-*` qui contrôle et nettoie ce qui arrive. Elle
atterrit dans une table d'attente et arrive **« à vérifier »** côté bureau : un
collaborateur accepte ou refuse. Le client n'a aucun droit d'écriture sur les
tables du dossier ni sur le stockage.

## Sécurité

- Toute table de `public` et tout bucket portent la policy RESTRICTIVE
  `profero_collaborateurs_seulement` ; une nouvelle table la reçoit dans sa
  migration.
- L'ouverture au client se fait **table par table**, par des vues
  (`security_barrier`) ou fonctions dédiées, filtrées sur le client de la
  connexion (`portail_client_id()`), jamais sur un identifiant passé par
  l'écran.
- Toute nouvelle ouverture au client est un **arrêt obligatoire** (droits
  d'accès) : on montre la vue à Matthieu avant de l'appliquer.
- **Test d'étanchéité** obligatoire pour toute nouvelle vue ou fonction client :
  deux clients fictifs, aucun ne voit les données de l'autre ni le bureau
  (modèle : `scripts/verif-portail-client-invest.mjs`).
- **Mode aperçu « Voir comme le client »** : administrateurs seulement,
  **lecture seule**, mêmes composants que l'écran du client. Aucun bouton
  d'écriture, aucune saisie, aucun dépôt depuis l'aperçu.

## Image : habillage « Clarté Profero », téléphone d'abord

**16/12/2026 — choix de Matthieu : D Clarté Profero** (sur maquettes, parmi cinq
directions). Fond ivoire très pâle, cartes blanches arrondies à ombre douce,
bandeau bleu nuit à filet or, or pour l'étape en cours. Couleurs et polices :
`src/Portail/portailCharte.mjs` (seule source, l'importer plutôt que recopier
les codes) ; habillage : `src/Portail/habillage.mjs`, ajouté après les styles
de mise en page (`CSS_ESPACE`). Le bleu nuit et l'or viennent toujours de
`CHARTE_FICHE` (`src/Invest/charteFiche.mjs`).

| Rôle | Clé (`C`) | Code |
|------|-----------|------|
| Fond de page (ivoire) | `fond` | `#faf7f1` |
| Cartes | `carte` | `#ffffff` |
| Encadrés sable | `creme` | `#f5efe3` |
| Texte | `texte` | `#161b26` |
| Texte discret | `doux` | `#5b6170` |
| Bleu nuit (bandeau, titres, bouton principal) | `marine` | `#071426` |
| Or : en aplat ou en trait SEULEMENT | `or` | `#d6a84c` |
| Or foncé : tout petit texte or | `orTexte` | `#7f5b1d` |
| Pastille or | `orPale` | `#f4e9d2` |
| Bouton secondaire | `secondaire` | `#f1ebdf` |

- Lisibilité WCAG AA (4,5:1) pour tout texte : jamais l'or clair en texte sur
  fond clair. Contrôle : `scripts/verif-portail-habillage.mjs`.
- Police : **Manrope** (titres et texte), servie par l'application (paquet
  `@fontsource/manrope`, `src/Portail/polices.js`) : jamais Google Fonts.
- Styles limités aux classes `pc-*` : le bureau ne change pas d'apparence.
  L'aperçu « Voir comme le client » a le même habillage (même `CSS_ESPACE`).
- L'espace sous-traitant garde l'ancienne palette bleu nuit (`CHARTE_NUIT`).
- **Les e-mails aux clients gardent leur modèle** (modèle unique bleu nuit et
  or, voir plus bas) : l'habillage ne concerne que l'espace client.

On conçoit d'abord pour un téléphone (une colonne, boutons larges, textes
lisibles sans zoom), puis on vérifie le confort sur ordinateur.

## Organisation de l'espace : l'essentiel d'abord

**17/12/2026 — organisation validée par Matthieu** sur maquettes (« Oui, mets en
place avec le bouton fixe et la date »). Ordre sur téléphone (logique :
`src/Portail/hierarchieVue.mjs`, module pur ; écran : `EspaceClientEcran` dans
`PortailEcran.jsx`) :

- **A. En-tête personnalisé** : « Bonjour … », puis une phrase construite à
  partir de l'étape (« Votre projet en est à l'étape « Signature de la
  mission ». Prochaine étape : « Collecte de vos informations ». ») et
  « Dernière mise à jour le JJ/MM/AAAA » = la plus récente des dates de
  modification des étapes du dossier montré (colonne `updated_at` de la vue
  `portail_etapes`). Sans date reçue : rien, jamais une date inventée.
- **B. « À faire de votre côté »** : pièces demandées, proposition qui attend
  une réponse, informations à compléter quand l'étape le demande, étape qui
  attend le client, nouveau message du conseiller ; chaque ligne a son bouton.
  Sinon une ligne : « Rien à faire pour le moment : votre conseiller s'en
  occupe. » Une incertitude (lecture impossible) n'est jamais « rien à faire ».
- **C. « Votre avancement »** : frise, « En ce moment », « Prochaine étape » ;
  la liste des 11 étapes et la référence du dossier repliées derrière « Voir
  toutes les étapes » / « Masquer les étapes ». Puis les cartes où le client a
  une action (documents à transmettre, actions, informations demandées).
- **D. « Préparé pour vous »** : critères, biens, propositions, documents du
  conseiller, nouvelles du dossier — seulement ce qui a du contenu (pastille
  « Nouveau » conservée).
- **E. Conseiller compact** (photo, nom, rôle, **numéro écrit en toutes
  lettres**) : « Prendre rendez-vous » en principal, puis Appeler, WhatsApp,
  Écrire (mène aux messages) ; les messages juste après.
- **F. « Vos informations »** (règle 4i inchangée). **G. Actualités courtes** :
  3 titres dépliables, la mention « Information générale, ne constitue pas un
  conseil personnalisé » dans chaque article déplié et une fois sous la liste.
  **H. « Bientôt dans votre espace »** en dernier, replié (« Voir les N
  rubriques à venir »).
- **Bouton fixe « Contacter <prénom> »** (« Contacter votre conseiller » sans
  prénom) en bas de l'écran du téléphone : Prendre rendez-vous, Appeler,
  WhatsApp, Écrire, Fermer. Jamais sur ordinateur, dans l'aperçu « Voir comme
  le client », pendant la présentation de première connexion ni pendant une
  saisie ; un espace est réservé en bas de page ; fenêtre accessible (Échap,
  focus gardé puis rendu au bouton).
- **Ordinateur** : colonne gauche A, B, C, D, G ; colonne droite conseiller,
  messages, « Vos informations », H.
- L'aperçu « Voir comme le client » (fonction `portail_apercu_client`, non
  modifiée) ne reçoit pas la date : la ligne « Dernière mise à jour » n'y
  apparaît pas.
- Contrôle : `scripts/verif-portail-hierarchie.mjs` ; étanchéité de la date à
  deux clients : `scripts/verif-portail-apercu.mjs` (10b2, 10b3).

## Ton et vocabulaire client

Ton chaleureux (« Votre projet avance »), vouvoiement, phrases courtes. Jamais
de jargon interne. Correspondances déjà en place dans `portailVue.mjs` :

| Interne | Ce que lit le client |
|---------|----------------------|
| `bloquee` | « En attente » |
| `en_attente` | « En attente » |
| `a_venir` / `en_cours` / `terminee` | « À venir » / « En cours » / « Terminée » |
| `non_applicable` | « Sans objet » |
| tâche `non_concerne` | n'est pas affichée |
| lettre `a_emettre` / `envoyee` / `signee` | « En préparation » / « Envoyée » / « Signée » |
| dossier `clos` / `abandonne` | « Terminé » / « Arrêté » |
| « balle » (qui doit agir) | jamais affiché : dire en clair qui agit (formulation à valider à la tâche 5) |

Une clé ou un statut inconnu reste lisible (jamais vide, jamais « Terminé » par
défaut). Les noms d'étapes viennent de `libelleEtape()` : on les réutilise.

## Une erreur n'est jamais « rien à afficher »

Chaque section distingue trois états : chargé, vide, **erreur** (voir
`etatSection()` dans `portailVue.mjs`). Une erreur de chargement affiche un
message d'erreur clair (« Impossible de charger … pour le moment »), jamais
« Aucun document » ou un écran vide. Un conseiller sans photo ou sans lien de
rendez-vous : affichage propre et message clair, jamais un bouton mort.

## E-mails aux clients

- **Un seul modèle** pour tous les e-mails envoyés aux clients Invest, quel que
  soit l'objet et le canal d'envoi (Resend via `api/send-email.js` ou messagerie
  Profero) : charte bleu nuit et or, logo, signature du conseiller, pied de page
  identique. Le modèle est un module pur partagé ; aucun e-mail client ne
  construit son propre HTML.
- Pas d'e-mail à chaque événement : un récapitulatif hebdomadaire
  (`supabase/functions/_partage/portailRecapHebdo.mjs`, fonction Edge
  `portail-recap-hebdo`, vendredi 16 h 05).
- **18/12/2026 — règle de Matthieu** (« il faut mettre en avant l'actualité
  économique et immobilière si jamais nous n'avons pas de nouvelles à apporter
  sur le dossier du client » ; « OK, ça me va »). Elle remplace, pour la
  semaine sans nouveauté, l'ancienne règle « une semaine sans nouveauté
  n'envoie pas d'e-mail vide » :
  - semaine **avec** nouveauté sur le dossier : e-mail inchangé (« Cette
    semaine pour vous », « Ce qui vous attend ») ;
  - semaine **sans** nouveauté : e-mail « L'actualité de la semaine » : au plus
    **3 articles** du quotidien immobilier **validés** pendant la période du
    récapitulatif (les 7 jours qui précèdent le calcul), choisis parmi ceux que
    l'espace client affiche (statut « valide », rubrique ouverte aux clients
    par `portail_actualites_clients`, les 20 plus récents) ; pour chacun
    rubrique, date, titre et résumé court, puis le bouton vers l'espace client
    (aucun lien externe, ni corps ni sources) ; la mention « Information
    générale, ne constitue pas un conseil personnalisé. » ; une ligne sur le
    dossier (étape en cours et prochaine action), **omise** si l'étape en cours
    n'est pas connue ;
  - ni nouveauté ni article : aucun e-mail (`rien_a_dire`, motif dit pourquoi) ;
  - donnée manquante ou illisible (dossier, ou actualités quand il faut s'en
    servir) : `erreur`, aucun e-mail. Jamais « rien de nouveau ».
  - Lecture des actualités : la fonction Edge lit en SELECT, avec la clé de
    service, l'interrupteur et `invest_quotidien_articles` (mêmes filtres que
    `portail_actualites`) ; aucune policy, vue ni fonction SECURITY DEFINER.
  - Contrôle : `scripts/verif-portail-recap-hebdo.mjs`.
- Tout **premier envoi réel** d'un e-mail à un client est un arrêt : on attend
  le feu vert de Matthieu.

## Échanges et rendez-vous

- Fil de messages client ↔ conseiller dans le portail, avec l'engagement
  affiché : **« Réponse sous 24 h ouvrées »** (décision de Matthieu du
  17/12/2026 : « J'aimerais que l'on réduise à 24h ouvré (réponse) » ; 72 h
  ouvrées auparavant). 24 h ouvrées = 1 jour ouvré plein, week-ends et jours
  fériés exclus ; le bandeau du bureau passe orange à moins de 4 h ouvrées de
  l'échéance. Ce délai est écrit dans `ENGAGEMENT` (`messagesVue.mjs`),
  `ENGAGEMENT_HEURES_OUVREES` (`alerteMessages.mjs`), la notification de la
  base (`invest_portail_messages_alerte`) et les e-mails (invitation, mot
  d'accueil, récapitulatif) : les changer ensemble. Ne pas confondre avec le
  délai de réponse du client à une proposition (72 heures, ci-dessous).
- Rendez-vous : le client choisit lui-même un créneau sur la **page de
  réservation Google Agenda de son conseiller** (jamais le calendrier iPhone,
  jamais un rendez-vous créé à l'aveugle). **Rendez-vous téléphonique par
  défaut.**
- Réponse à une proposition : « Intéressé », « J'ai une question » ou « Pas
  pour moi » (avec motif), sous 3 jours ; ensuite « Sans réponse ». Une
  réattribution à un autre conseiller n'est **jamais automatique**.

## Avant de rendre un travail sur le portail

- Aucun champ interdit dans les vues, écrans, e-mails ajoutés.
- Nouvelle table : `profero_collaborateurs_seulement` présente.
- Nouvelle vue ou fonction client : test d'étanchéité deux clients branché
  dans un `scripts/verif-*.mjs` et un workflow.
- États erreur / vide / chargé distincts à l'écran.
- Exemples tirés des tests signalés « exemple issu des tests, données
  fictives ».
