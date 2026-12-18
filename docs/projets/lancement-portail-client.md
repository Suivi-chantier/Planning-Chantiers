# Projet : lancement du portail client Invest

Proposition rédigée par Claude le 15/12/2026, à la demande de Matthieu
(« Nous devons finaliser le portail client. Il faut que tout soit à jour et que
le portail client soit intéressant et ergonomique. Nous ne devons pas louper le
lancement du portail client à nos clients »). Les sections de François
ci-dessous ont été validées par Matthieu le 15/12/2026 : elles font foi.

Projet précédent, terminé : `docs/projets/portail-client-invest.md`.

---

<!-- Sections de François : Claude ne les modifie jamais (une fois validées). -->

## Objectif métier

Ouvrir le portail client à nos clients Invest sans faux départ. Le jour où un
client reçoit son invitation, il doit trouver un espace :

- **à jour** : l'étape de son accompagnement, la prochaine action et son
  échéance sont justes ; ses critères de recherche sont remplis ; les biens que
  nous avons étudiés pour lui sont triés (montrés ou écartés avec la raison) ;
  les pièces qu'on attend de lui sont listées ;
- **intéressant** : il a envie d'y revenir (avancement visible, travail fait
  pour lui, actualités, messages avec son conseiller) ;
- **ergonomique** : sur téléphone, il comprend en quelques secondes où il en
  est et ce qu'on attend de lui, sans appeler ;
- **bien accueilli** : une invitation claire, une première connexion simple,
  un conseiller qui l'a prévenu.

Le lancement se fait par vagues : d'abord quelques clients pilotes choisis par
Matthieu, puis les autres, avec un suivi de qui s'est connecté.

## Règles et invariants

- Aucun e-mail réel à un client sans accord explicite de Matthieu, vague par
  vague (le premier e-mail réel reste un arrêt obligatoire).
- Un client n'est invité que si sa fiche est « prête » selon la liste de
  contrôle de l'étape 1.
- Une impossibilité reste visible : une donnée manquante ne s'affiche jamais
  comme un résultat (pas de « aucun bien » si le tri n'a pas été fait).
- Les règles du skill `portail-client` et du projet précédent restent vraies :
  rien d'interne n'est montré au client (honoraires, remarques, urgence,
  préconisations fiscales, noms des valideurs…).
- Le récapitulatif hebdomadaire et la relance quotidienne restent coupés tant
  que Matthieu ne les ouvre pas.

## Hors périmètre

- Profero Rénovation et ses clients.
- Le site www.groupe-profero.com (sauf lien éventuel vers l'espace client).
- Les règles de facturation et les honoraires.
- La remise à jour des fiches elles-mêmes : c'est le travail des conseillers ;
  le projet leur donne la liste de ce qui manque et les outils pour le faire
  vite, il ne remplit pas les fiches à leur place.

## Description des étapes

1. **Prêt pour le portail** — pour chaque client Invest, une liste de contrôle
   visible au bureau (e-mail, étape en cours, prochaine action et échéance non
   dépassée, critères, biens triés, pièces demandées, conseiller avec carte
   complète) et un tableau « Préparation du lancement » qui dit, client par
   client, ce qui manque et qui doit le faire.
2. **Audit d'ergonomie** — parcours complet du portail sur téléphone et
   ordinateur avec les vraies données d'un client pilote (aperçu « Voir comme
   le client »), captures commentées, liste d'améliorations classées par
   importance. Démonstration à Matthieu, qui choisit ce qui est fait.
3. **Améliorations** — celles retenues à l'étape 2 (par exemple : première
   connexion guidée, frise d'avancement, états vides plus parlants, raccourci
   « Ajouter à l'écran d'accueil », notifications de nouveauté).
4. **Invitation et première connexion** — e-mail d'invitation final au modèle
   bleu nuit et or, page de création du mot de passe, mot d'accueil du
   conseiller ; essai complet sur les comptes internes. Démonstration à
   Matthieu.
5. **Vague pilote** — 2 à 5 clients choisis par Matthieu, fiches prêtes,
   invitations envoyées après son accord ; suivi des connexions et des retours
   pendant une à deux semaines ; corrections.
6. **Lancement général et suivi** — invitations par vagues, tableau d'adoption
   (invité, connecté, actif, messages), puis décision sur le récapitulatif
   hebdomadaire.

## Validation automatique

Règle par défaut de `CLAUDE.md`. Arrêts supplémentaires proposés :
- démonstration à Matthieu à la fin des étapes 2 et 4 ;
- tout envoi réel d'invitation, vague par vague ;
- toute ouverture du récapitulatif hebdomadaire ou de la relance quotidienne.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Premier découpage, à revoir après la validation de Matthieu.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Validation de ce fichier par Matthieu | en ligne (validé le 15/12/2026) | arrêt | « Oui, je valide le plan, lance le projet » | #681 |
| 1 | Liste de contrôle « Prêt pour le portail » (module pur) et pastille sur la fiche client | en ligne (15/12/2026) | auto | 18 contrôles verts ; module = requête SQL indépendante, client par client (21/21) ; application et `/espace-client` ouvertes après déploiement | #686 |
| 2 | Tableau « Préparation du lancement » : clients × points manquants, responsable, lien vers la fiche | en ligne (15/12/2026) | auto (aucune nouvelle page : placé dans « CRM Clients », droits inchangés) | 18 contrôles verts ; tableau réel identique point par point à la tâche 1 ; application et `/espace-client` ouvertes après déploiement | #689 |
| 3 | Audit d'ergonomie sur le client pilote : captures téléphone / ordinateur commentées, liste classée | en ligne (15/12/2026) | auto (lecture seule) | `docs/projets/lancement-portail-audit.md` + 29 captures (`captures/lancement-t3/`), vraies données de FRANÇOIS TEST | #692 |
| — | **Démonstration étape 2** | en ligne (15/12/2026) | arrêt | « OUI, lance toutes les améliorations » | |
| 4a | Textes et petites corrections : I2 « Vos informations » replié et cohérent, I3 textes qui suivent l'étape réelle, U6 numéro mis en forme, U7 « Les nouvelles de votre dossier », C4 prénom mis en forme | en ligne (15/12/2026) | auto | 17 contrôles verts ; 18 captures avant / après (`captures/lancement-t4a/`) ; application ouverte après déploiement | #696 |
| 4b | I1 rubriques vides regroupées « Bientôt dans votre espace », contenu d'abord ; U5 actualités remontées, résumés plus courts | en ligne (15/12/2026) | auto | 17 contrôles verts ; téléphone 8,2 → 4,7 écrans (dossier montré : 9,3 → 6,0) ; application ouverte après déploiement | #698 |
| 4c | U1 frise d'avancement « Étape N sur M » | en ligne (15/12/2026) | auto | 17 contrôles verts ; captures téléphone / ordinateur (`captures/lancement-t4c/`) ; application ouverte après déploiement | #700 |
| 4d | I4 icône « écran d'accueil » propre à l'espace client (nom, point d'entrée `/espace-client`) | en ligne (15/12/2026) — essai sur iPhone à faire par Matthieu | auto | 18 contrôles verts ; manifeste servi en production vérifié (`/espace-client` → « Profero Invest », ouverture `/espace-client` ; bureau inchangé) | #703 |
| 4e | Page de connexion : U3 contact Profero (sans « mot de passe oublié » par e-mail), C3 afficher le mot de passe ; C2 « Se déconnecter » en bas de page | en ligne (15/12/2026) | auto | 18 contrôles verts ; captures (`captures/lancement-t4e/`) ; application ouverte après déploiement | #704 |
| 4f | U2 première connexion guidée (mémorisée sur le téléphone, rien en base) | en ligne (15/12/2026) | auto | 18 contrôles verts ; captures (`captures/lancement-t4f/`) ; application ouverte après déploiement | #705 |
| 4g | C1 deux colonnes sur ordinateur | en ligne (15/12/2026) | auto | 17 contrôles verts ; téléphone identique au pixel près ; captures 1440 / 1280 px (`captures/lancement-t4g/`) ; application ouverte après déploiement | #707 |
| 4h | C5 pastille « Nouveau » sur les rubriques changées (mémorisée sur le téléphone, aucun e-mail) | en ligne (15/12/2026) | auto | 18 contrôles verts ; captures (`captures/lancement-t4h/`) ; application ouverte après déploiement | #709 |
| 4i | « Vos informations » ouverte d'office pendant la collecte (réponse de Matthieu) | en ligne (15/12/2026) | auto | 17 contrôles verts ; captures réel + simulation collecte (`captures/lancement-t4i/`) ; application ouverte après déploiement | #715 |
| 5a | E-mail d'invitation final au modèle bleu nuit et or (modèle unique des e-mails clients) ; aperçu au bureau ; un e-mail d'essai à l'adresse Profero de Matthieu seulement, sans lien d'invitation valable | en ligne (15/12/2026) — fonction d'invitation redéployée le 16/12 (v4) ; e-mail d'essai non envoyé (voir compte rendu) | auto, envoi à un client ou invitation réelle = arrêt | 17 contrôles verts ; captures de l'e-mail (`captures/lancement-t5a/`) | #718 |
| 5b | Page de première connexion (création du mot de passe depuis le lien d'invitation) : relue et finalisée, cas lien expiré / déjà utilisé | en ligne (15/12/2026) | auto | 18 contrôles verts ; captures (`captures/lancement-t5b/`) ; application ouverte après déploiement | #722 |
| 5c | Mot d'accueil du conseiller (U4) : premier message affiché à la première connexion | en ligne (15/12/2026) — fonction d'invitation redéployée le 16/12 (v4) | auto (aucune migration nécessaire) | 18 contrôles verts ; captures (`captures/lancement-t5c/`) ; application ouverte après déploiement | #726 |
| — | **Démonstration étape 4** | faite (16/12/2026) — essai réel non retenu par Matthieu ; fonction d'invitation redéployée (v4) avec son accord | arrêt | essai complet d'invitation sur une fiche d'essai, e-mail reçu par Matthieu seulement | |
| 4j | Habillage « D — Clarté Profero » de l'espace client (choix de Matthieu et François sur maquettes) : fond ivoire pâle, cartes blanches arrondies, bandeau bleu nuit à filet or, or pour l'étape en cours, police Manrope installée avec l'application ; textes et règles d'affichage inchangés | en ligne (16/12/2026) | auto | 18 contrôles verts ; captures avant / après sur FRANÇOIS TEST (`captures/lancement-t4j/`) ; en production : police Manrope et fond ivoire constatés sur `/espace-client` ; application ouverte, 0 erreur | #749 |
| 4k | Engagement de réponse aux messages ramené de 72 h à 24 h ouvrées : texte affiché au client, échéance et alertes du bureau, texte de la notification (fonction `invest_portail_messages_alerte`, non SECURITY DEFINER, texte seul) | en ligne (17/12/2026) — fonctions d'e-mail redéployées le 18/12 (invitation v7, récapitulatif v3, texte seul) | auto (migration de texte vérifiée) | 18 contrôles verts ; migration `20261217233000_portail_messages_engagement_24h_ouvrees` appliquée, fonction identique hormis le texte, toujours non SECURITY DEFINER ; captures (`captures/lancement-t4k/`) ; application ouverte après déploiement | #859 |
| 4l | Nouvelle organisation de l'espace client (maquettes du 17/12) : en-tête personnalisé avec « Dernière mise à jour », bloc « À faire de votre côté », « Votre avancement » avec les 11 étapes repliées, « Préparé pour vous », conseiller compact et bouton fixe « Contacter … » sur téléphone, actualités courtes, « Bientôt » replié en dernier ; ajout de la date de mise à jour des étapes à la vue client `portail_etapes` (droits : accord de Matthieu du 17/12) | en ligne (18/12/2026) | arrêt levé par l'accord du 17/12 pour la date ; auto pour le reste | contrôles verts dont étanchéité à deux clients ; captures avant / après ; longueur téléphone mesurée | #878 |
| 4m | Récapitulatif hebdomadaire : modèle d'e-mail actuel (téléphone du conseiller mis en forme) ; semaine sans nouveauté sur le dossier → e-mail qui met en avant l'actualité économique et immobilière validée (3 articles au plus) ; ni nouveauté ni article → aucun e-mail ; envoi réel toujours coupé | en ligne (18/12/2026) — fonction `portail-recap-hebdo` redéployée (v4, identique à main) ; envoi réel toujours coupé | auto ; arrêt si la lecture des actualités touche aux droits ; redéploiement approuvé par Matthieu le 18/12 | contrôles verts ; aperçus des deux versions de l'e-mail ; fonction redéployée identique à main | #882 |
| 6 | Suivi d'adoption : invité / connecté / actif / messages, par client | à faire | auto | | |
| 7 | Vague pilote (2 à 5 clients choisis par Matthieu) | à faire | arrêt (envoi réel) | connexions des pilotes constatées | |
| 8 | Lancement général par vagues | à faire | arrêt par vague | tableau d'adoption | |

## Journal des décisions

- **15/12/2026** — Projet proposé par Claude (demande trop grosse pour une
  session : transformée en fichier projet, règle « Hors mode projet » de
  `CLAUDE.md`).
- **15/12/2026** — Matthieu : « Oui, je valide le plan, lance le projet ».
  Le projet est mené dans une conversation Claude séparée, à sa demande
  (« Peux tu lancer le plan dans une autre page claude ? »). Prochaine tâche : 1.
- **15/12/2026** — Tâche 1 en ligne (#686). Choix faits par Claude, que
  Matthieu peut revoir à la démonstration de l'étape 2 :
  - un 8e point « dossier montré au client » (case « Montrer au client » de la
    mission) a été ajouté à la liste de l'étape 1 : sans elle, le client ne
    voit ni étapes ni avancement. Il peut être retiré si ce geste doit se faire
    au moment de l'invitation ;
  - critères « remplis » = budget + zone + au moins un critère de type
    (stratégie, travaux acceptés ou rendement visé) ; l'apport n'est pas exigé ;
  - pièces : seules les pièces obligatoires pour ce client (règle de l'étude
    patrimoniale) doivent être demandées ou réglées ;
  - un point impossible à trancher (aucun bien enregistré alors que la
    recherche a commencé, pas de liste de pièces après la collecte) s'affiche
    « à confirmer », jamais « fait ».
  Découvertes pour la suite : (a) rien ne permet encore d'enregistrer
  « confirmé : rien à montrer pour l'instant » (il faudrait une colonne, donc
  une migration) ; (b) l'onglet Documents d'une mission (22 pièces « à
  demander » pour 2 clients) n'est pas lu par le portail, qui ne montre que la
  collecte de l'étude patrimoniale : un conseiller peut croire avoir demandé
  une pièce que le client ne verra jamais ; (c) seul un administrateur peut
  lire la carte du conseiller : pour les autres rôles, ce point reste « non
  vérifiable ». Prochaine tâche : 2.
- **15/12/2026** — Tâche 2 en ligne (#689). Le tableau est placé dans la page
  existante « CRM Clients » (bouton « Préparation du lancement ») plutôt que
  dans une nouvelle page : une nouvelle page aurait modifié `src/access.js`,
  arrêt obligatoire. La pastille et le tableau lisent désormais les données au
  même endroit (`pretPortailChargement.js`). Le sous-agent a lancé en local le
  script `verif-portail-pret-lancement` pour mettre au point ses tests, contre
  la règle « pas de vérifications en local » : signalé, sans conséquence.
  Questions pour Matthieu notées (réponse attendue avant la tâche 3) :
  (1) les clients de test « NE PAS UTILISER RECETTE-T2A » et « FRANÇOIS TEST »
  sont comptés parmi les 21 clients concernés — à exclure ou à clore ;
  (2) quel client sert de pilote à l'audit d'ergonomie (proposition : Paul
  Bossard, le plus proche d'être prêt, 2 manques). Prochaine tâche : 3.
- **15/12/2026** — Réponse de Matthieu : « Non prends François TEST comme
  pilote de l'audit ». Le client pilote de l'audit (tâche 3) est donc
  « FRANÇOIS TEST » (conseiller : Matthieu Fumoleau ; 4 manques au tableau).
  Les clients de test restent dans le tableau (pas de réponse sur leur
  exclusion ; FRANÇOIS TEST doit y rester puisqu'il sert de pilote).
- **15/12/2026** — Tâche 3 en ligne (#692, documentation seule). Méthode : le
  vrai écran `/espace-client` rendu en local, alimenté par les vraies lignes de
  FRANÇOIS TEST lues en base (lectures seules ; les appels de fonctions faits
  dans des transactions en lecture seule annulées, aucune écriture). Une
  seconde série simule la case « Montrer au client » cochée (non cochée en
  base). Arrêt : démonstration de l'étape 2, Matthieu choisit les
  améliorations (I1 à I4, U1 à U7, C1 à C5 de l'audit).
- **15/12/2026** — Démonstration de l'étape 2. Claude recommandait I1 à I4,
  U1, U3, U5, U6, U7, C4. Réponse de Matthieu : « OUI, lance toutes les
  améliorations ». Toutes sont donc retenues, découpées en tâches 4a à 4h.
  U4 (mot d'accueil du conseiller) est rattachée à la tâche 5 (étape 4), comme
  prévu par l'audit. Garde-fous maintenus : U3 sans envoi d'e-mail de « mot de
  passe oublié » (un envoi réel reste un arrêt) ; U2 et C5 mémorisés sur le
  téléphone du client, sans migration ni e-mail. Prochaine tâche : 4a.
- **15/12/2026** — Matthieu : « continue jusqu'à la tâche 4h ». Tâche 4a en
  ligne (#696). Choix laissés ouverts pour la démonstration de l'étape 4 :
  « Vos informations » reste repliée même pendant la collecte (mise en avant
  par un bouton or ; l'audit suggérait de l'ouvrir d'office) ; quand le
  dossier n'est pas montré, l'écran dit « La recherche de biens n'a pas encore
  commencé » (vrai du point de vue du client). Prochaine tâche : 4b.
- **15/12/2026** — Tâche 4b en ligne (#698). Choix : « Messages » et « Vos
  informations » restent des cartes même sans contenu (le client peut y agir) ;
  une erreur sur le dossier s'affiche en haut et sur « Votre projet » (doublon
  gardé par prudence). Prochaine tâche : 4c.
- **15/12/2026** — Tâche 4c en ligne (#700). Choix : les étapes « Sans objet »
  ne sont pas comptées dans « Étape N sur M » (elles restent dans la liste,
  grisées) ; sans étape actuelle connue, la frise ne devine pas de numéro.
  Écart de mesure à éclaircir : la 4c mesure 6,0 écrans (aujourd'hui) et
  7,6 (dossier montré) AVANT son changement, là où la 4b annonçait 4,7 et 6,0
  après le sien ; demandé à la tâche 4d de remesurer et d'expliquer.
  Prochaine tâche : 4d.
- **15/12/2026** — Tâche 4d en ligne (#703). Écart de mesure expliqué : aucun
  recul, la 4c divisait la hauteur de la page par 664 px (partie visible dans
  Safari) et les tâches précédentes par 844 px (écran entier) ; mêmes pixels
  (3 990 px aujourd'hui, 5 053 px dossier montré avant la frise, 5 209 px
  après). Décision du pilote : désormais 664 px, valeur en pixels donnée en
  plus. Icône : symbole or du groupe sur fond bleu nuit (le logo « PROFERO
  INVEST » complet est illisible à cette taille) ; essai sur iPhone à faire
  par Matthieu (4 gestes dans le compte rendu). Prochaine tâche : 4e.
- **15/12/2026** — Tâche 4e en ligne (#704). Contact affiché sur la page de
  connexion : contact@groupe-profero.com (seule adresse générique existante,
  déjà destinataire des demandes Invest ; partagée avec l'urbanisme). Aucun
  numéro affiché : le seul numéro « Profero Invest » trouvé en base est le
  portable de Matthieu (06 87 63 48 56) et la page de connexion est publique.
  Questions pour Matthieu (non bloquantes, à poser à la démonstration de
  l'étape 4) : afficher ce numéro sur la page de connexion ? une boîte e-mail
  propre à Invest est-elle prévue ? Prochaine tâche : 4f.
- **15/12/2026** — Tâche 4f en ligne (#705, après résolution d'un conflit
  avec une autre demande fusionnée entre-temps dans le journal des mises à
  jour). Choix : la présentation est marquée « vue » dès son ouverture (aucune
  boucle possible ; lien « Revoir la présentation » en bas de page) ; sur un
  téléphone qui ne peut rien mémoriser, elle ne s'ouvre qu'après la création
  du mot de passe depuis l'invitation. Prochaine tâche : 4g.
- **15/12/2026** — Tâche 4g en ligne (#707). Choix : seuil de 940 px de place
  réellement disponible (et non 1 024) pour que l'aperçu « Voir comme le
  client » sur un écran de 1 280 px montre la même mise en page que le
  client ; ordre de lecture au clavier : colonne de gauche (le projet) puis de
  droite (conseiller, messages, actualités). Prochaine tâche : 4h.
- **15/12/2026** — Tâche 4h en ligne (#709). Les améliorations 4a à 4h sont
  toutes en ligne : arrêt demandé par Matthieu (« continue jusqu'à la tâche
  4h »). Prochaine tâche : 5 (invitation finale, page de première connexion,
  mot d'accueil du conseiller — U4 —, essai sur les comptes internes ; envoi
  réel = arrêt), puis démonstration de l'étape 4. Questions à poser à cette
  démonstration : ouvrir « Vos informations » d'office pendant la collecte ?
  afficher le 06 87 63 48 56 sur la page de connexion ? boîte e-mail propre à
  Invest ? Essai de l'icône sur iPhone par Matthieu.
- **15/12/2026** — Réponses de Matthieu : « Oui, lance la tâche 5 » ;
  « Vos informations » ouverte d'office pendant la collecte : « OUI » ;
  afficher son portable sur la page de connexion : « NON » ; adresse e-mail
  propre à Invest : « NON c'est la même adresse » (contact@groupe-profero.com
  reste le contact de la page de connexion). Ajout de la petite tâche 4i
  (ouverture d'office) avant la tâche 5. Prochaine tâche : 4i, puis 5.
- **15/12/2026** — Tâche 4i en ligne (#715) : « Vos informations » ouverte
  d'office quand le haut de page dit « Nous avons besoin de vous » ; le client
  peut la replier, son choix est respecté. Tâche 5 découpée en 5a (e-mail
  d'invitation), 5b (page de première connexion), 5c (mot d'accueil du
  conseiller). L'essai complet d'une invitation, même sur un compte interne,
  est réservé à la démonstration de l'étape 4 (arrêt « tout envoi
  d'invitation ») ; en 5a, seul un e-mail d'essai sans lien valable part, vers
  l'adresse Profero de Matthieu. Prochaine tâche : 5a.
- **15/12/2026** — Matthieu : « continue jusqu'à la tâche 5c ». Tâche 5a en
  ligne (#718) ; contrôles d'accès de `portail-inviter-client` relus par le
  pilote : inchangés (seules des lectures ajoutées, avant toute création de
  compte). Restent pour la démonstration de l'étape 4 : (1) redéployer la
  fonction Edge `portail-inviter-client` (aucun déploiement automatique ;
  tant qu'elle n'est pas redéployée, une invitation réelle partirait avec
  l'ancien texte) ; (2) l'e-mail d'essai n'a pas pu partir (canal d'envoi
  protégé par des secrets que la session n'a pas) ; (3) durée de validité du
  lien d'invitation, réglée dans Supabase (probablement 1 heure par défaut) :
  proposition 24 heures. Prochaine tâche : 5b.
- **15/12/2026** — Matthieu : « OK, passe la durée du lien à 24 heures ».
  Réglage hors de portée des outils de la session (paramètres
  d'authentification Supabase) : Matthieu l'a fait lui-même (Authentication →
  Email → Email OTP Expiration = 86400 s) — « C'est fait. » (non vérifiable
  par Claude ; l'essai de la démonstration le confirmera). L'e-mail
  d'invitation dira « reste valable 24 heures » (ligne ajoutée en 5c).
- **15/12/2026** — Tâche 5b en ligne (#722, après résolution d'un conflit dans
  le journal des mises à jour). Prochaine tâche : 5c.
- **15/12/2026** — Tâche 5c en ligne (#726) ; contrôles d'accès de
  `portail-inviter-client` relus par le pilote : inchangés (seules des
  écritures du mot d'accueil ajoutées, par le service, après ouverture de
  l'accès). Arrêt : démonstration de l'étape 4. Question à Matthieu : accord
  pour (1) redéployer la fonction `portail-inviter-client` (5 fichiers),
  (2) créer une fiche d'essai « ESSAI PORTAIL » avec l'alias
  `…+portail-essai@groupe-profero.com` de Matthieu et un dossier dont il est
  le conseiller, (3) lui envoyer une invitation (seul e-mail, vers sa propre
  boîte), puis révoquer l'accès. FRANÇOIS TEST est écarté de l'essai : sa
  fiche porte une adresse personnelle externe.
- **16/12/2026** — Réponse de Matthieu : « l'adresse mail
  matthieu.fumoleau+portail-essai@groupe-profero.com n'existe pas. Je pense
  que ce n'est pas nécessaire ». L'essai réel d'invitation est abandonné ; le
  parcours reste couvert par les contrôles automatiques (dont un banc sur base
  embarquée pour le mot d'accueil) et les captures. Conséquence : la première
  vraie invitation (vague pilote, étape 5) sera le premier essai réel ; elle
  reste un arrêt obligatoire. Le redéploiement de la fonction Edge
  `portail-inviter-client` (v3 en ligne, ancien texte) a été bloqué par le
  mode automatique de la session : il attend l'accord explicite de Matthieu.
  Sans lui, une invitation partirait avec l'ancien e-mail, sans mot d'accueil.
- **16/12/2026** — Réponse de Matthieu : « Oui, mets à jour la fonction
  d'invitation ». `portail-inviter-client` redéployée : version 4, active,
  contrôle du jeton conservé, 5 fichiers identiques octet pour octet à `main`
  (commit 689cda7), la fonction répond (OPTIONS 200). Aucun POST, aucune
  invitation, aucun e-mail. Une invitation partirait désormais avec le nouvel
  e-mail (conseiller, « 24 heures ») et le mot d'accueil. Étape 4 close ;
  prochaine tâche : 6 (suivi d'adoption), à lancer sur accord de Matthieu.
- **16/12/2026** — Décision de Matthieu : « Ne lance aucune invitation. Je
  veux que tout soit parfait avant. Notamment que les avancements soient à
  jour et que toutes les données clients soient complétées. » Constat présenté
  (base, lecture seule, 19 vrais clients) : 14 dossiers sans mise à jour
  d'étape depuis début octobre, 13 avec une échéance dépassée, 17 avec des
  étapes « reprise à confirmer », Louison Pelletreau sans étape en cours,
  2 sans e-mail (CGP49 Marius and co, Loris Bessonneau), aucun dossier montré.
  Réponse : « Ok, nous allons compléter les informations » — complétion faite
  par l'équipe. Les tâches 6 à 8 restent à faire ; aucune invitation sans
  accord explicite. Propositions en attente de réponse : compléments au
  portail (mise à jour datée, dates clés, financement, documents de la
  mission) et affichage des honoraires.
- **16/12/2026** — Matthieu : « En attendant, peux-tu travailler sur le design
  de l'application. Je veux quelque chose qui reflète la qualité du groupe. »
  Périmètre choisi : l'espace client, maquettes d'abord. Directions
  présentées sur les vrais écrans (FRANÇOIS TEST) : A Signature, B Clarté,
  C Banque privée (écartée), puis D Clarté Profero et E Clarté Signature.
  Choix de Matthieu : « D Clarté Profero ». Tâche 4j ajoutée.
- **16/12/2026** — Tâche 4j en ligne (#749). Le sous-agent a été interrompu
  une fois par une erreur d'accès à l'API, puis relancé sur son travail
  conservé. Relu par le pilote : rien dans `supabase/`, `src/access.js` ni les
  droits. `App.jsx` ne gagne qu'une ligne (déclaration de la police, pour
  l'aperçu « Voir comme le client »). L'espace sous-traitant garde
  l'ancienne palette (`CHARTE_NUIT`). Les e-mails clients sont inchangés.
  Reste : `index.html` charge encore Barlow et Inter depuis Google pour
  toute l'application (bureau compris), sans usage par le portail.

- **17/12/2026** — Matthieu : « Peux-tu retravailler ce que le client voit.
  Je pense qu'il faut mettre en avant les bonnes informations, les plus
  importantes ». Maquettes présentées (FRANÇOIS TEST réel + « client
  avancé », exemple issu des tests, données fictives) : téléphone 8,2 → 4,7
  écrans. Réponse : « Oui, mets en place avec le bouton fixe et la date ».
  L'accord vaut pour la modification de droits liée à la date (ajout de la
  date de mise à jour des étapes à la vue client). Le numéro du conseiller,
  sur lequel Matthieu ne s'est pas prononcé, reste écrit en toutes lettres
  (comportement actuel conservé). Même message : « J'aimerais que l'on
  réduise à 24h ouvré (réponse) » : l'engagement de réponse aux messages
  passe de 72 h à 24 h ouvrées. Le délai de réponse du client à une
  proposition d'investissement (72 heures, contrainte en base) n'est pas
  concerné. Tâches 4k et 4l ajoutées, 4k d'abord (plus petite).

- **17/12/2026** — Matthieu : « Non, garde 72 h pour les propositions ».
  Tâche 4k en ligne (#859). Seuil « échéance proche » du bureau : moins de
  4 h ouvrées (avant : moins d'un jour ouvré, sans objet avec 24 h).
  Redéploiement de `portail-inviter-client` et `portail-recap-hebdo` (texte
  « 24 h ouvrées » dans les e-mails) bloqué par le mode automatique de la
  session : accord demandé à Matthieu. Tant qu'il n'est pas donné, une
  invitation dirait encore « 72 h ouvrées ». Aucune invitation n'est prévue
  d'ici là. Tâche 4l lancée.

- **18/12/2026** — Matthieu : « Oui, mets à jour les deux fonctions
  d'e-mail ». Avant déploiement, écart constaté : `portail-recap-hebdo` (v2)
  tournait avec un `emailClientModele.mjs` plus ancien que le dépôt. Décision
  du pilote : s'en tenir au changement de texte approuvé. Invitation v6 → v7
  (5 fichiers identiques à main), récapitulatif v2 → v3 (seul
  `portailRecapHebdo.mjs` changé, ancien modèle conservé à l'octet près).
  Aucun POST, aucun e-mail.
- **18/12/2026** — Tâche 4l en ligne (#878). Migration
  `portail_etapes_date_mise_a_jour` appliquée : une colonne `updated_at`
  ajoutée à la fin de `portail_etapes`, droits inchangés (vérifiés par le
  pilote : SELECT pour authenticated seulement), étanchéité testée à deux
  clients. Téléphone, dossier réel : 8,2 → 5,0 écrans. En suspens :
  (a) l'aperçu « Voir comme le client » n'affiche pas la date (il passe par
  une fonction SECURITY DEFINER, non touchée) ; (b) un dossier en pause garde
  la phrase « Votre projet en est à l'étape … » en tête, le texte de pause
  n'apparaissant que dans la carte d'avancement.
- **18/12/2026** — Matthieu : « OUI, pour l'e-mail de récap hebdo, il faut
  mettre en avant l'actualité économique et immobilière si jamais nous n'avons
  pas de nouvelles à apporter sur le dossier du client ». Règle proposée
  (semaine avec nouveauté : inchangé ; sans nouveauté : actualités validées,
  3 au plus, et une ligne sur l'étape et la prochaine action ; ni l'un ni
  l'autre : aucun e-mail ; erreur : aucun e-mail) et acceptée : « OK, ça me
  va ». Elle remplace, pour ce cas, la règle « une semaine sans nouveauté
  n'envoie pas d'e-mail vide ». Tâche 4m ajoutée.

- **18/12/2026** — Tâche 4m en ligne (#882), fonction `portail-recap-hebdo`
  redéployée v3 → v4, 5 fichiers identiques à main, modèle d'e-mail actuel.
  Actualités lues par la fonction en SELECT avec la clé de service, mêmes
  filtres que l'espace client : aucun droit touché. Fenêtre : articles
  validés pendant la semaine du récapitulatif. Points relevés sur l'aperçu :
  titre et résumé de chaque article au même style (le modèle n'a pas de
  gras) ; ligne « Votre prochaine action : faire les actions qui vous
  attendent dans votre espace client » peu naturelle.

## Comptes rendus

### Tâche 4j — habillage « Clarté Profero » (16/12/2026, en ligne)

- **Ce qui change pour le client :** fond ivoire très pâle, cartes blanches
  arrondies, bandeau bleu nuit fermé par un filet or, or pour l'étape en
  cours et les petits titres, police Manrope servie par l'application.
- **Ce qui ne change pas :** aucun texte, aucune rubrique, aucune règle
  d'affichage.
- **Lisibilité :** chaque couleur de texte atteint le contraste AA. Le vert des
  messages de réussite est foncé (`#166534`), car l'ancien n'atteignait que
  4,38 sur sable. Sur fond sable, les boutons secondaires sont blancs.
- **Aperçu « Voir comme le client » :** même habillage. Le bureau et
  l'espace sous-traitant ne changent pas d'apparence.
- **Contrôles :** contrôle 18 de `verif-portail-ecran` réécrit pour la nouvelle
  charte ; nouveau contrôle `verif-portail-habillage` (lot `construction`).
  Skill portail-client mis à jour.
- **Captures :** `captures/lancement-t4j/` (avant / après et écrans annexes).
  La capture de réponse à une proposition utilise une proposition d'exemple,
  données fictives : FRANÇOIS TEST n'en a reçu aucune.

### État des lieux du 15/12/2026 (requêtes sur la base, lecture seule)

| Point | Constat |
|-------|---------|
| Clients Invest | 28 : 19 actifs, 2 prospects, 1 en pause, 2 inactifs, 4 terminés |
| E-mail renseigné | 24 sur 28 (téléphone : 23) |
| Dossiers | 21 clients avec un dossier ouvert ou actif (16 actifs, 4 ouverts, 1 suspendu, 5 clos) ; tous ont un conseiller |
| Accès au portail | 2 comptes actifs, tous deux internes ; aucun vrai client invité ; 1 seul dossier marqué visible dans le portail |
| Étapes en cours | 28 ; 15 ont une échéance dépassée ; 12 n'ont pas de prochaine action écrite |
| Biens montrés au client | aucun client : les 14 biens proposés ne sont ni « montrés » ni « écartés avec motif » (le client verrait une rubrique vide) |
| Critères de recherche | budget rempli pour 26 clients ; zones, apport, stratégie très peu remplis (cf. tâche 7 du projet précédent) |
| Cartes conseiller | les 2 conseillers qui ont des dossiers actifs ont une carte complète (photo, téléphone, WhatsApp, lien de rendez-vous) |
| Messages | aucun échangé |

Lecture : le portail fonctionne, mais lancé aujourd'hui, la plupart des clients
verraient une étape en retard, sans prochaine action, et une rubrique « biens
étudiés » vide. L'étape 1 (préparation des fiches) est la condition du
lancement.

### Tâche 1 — liste de contrôle « Prêt pour le portail » (15/12/2026, en ligne)

Demande de fusion #686, 18 contrôles verts, fusionnée ; déploiement terminé ;
page de connexion du bureau et `/espace-client` ouvertes sans erreur.

- **Ce qui change** : sur la fiche d'un client (page « CRM Clients » de
  l'espace Invest), une ligne « Portail client » affiche « Prêt pour le
  portail », « N points manquants », « N points à confirmer » ou « Pas de
  dossier en cours », et déplie la liste : ce qui manque, qui doit agir, où
  corriger. Visible des rôles qui ont déjà la page : administrateur (aussi par
  l'auto-grant), direction, commercial, conseiller. `src/access.js` non touché.
  Le client ne voit jamais cette liste.
- **Points contrôlés** : e-mail ; étape en cours ; prochaine action et
  échéance non dépassée ; critères ; biens triés ; pièces demandées ; carte du
  conseiller ; dossier montré au client (point ajouté, voir le journal).
- **Fichiers** : `src/Invest/crm/pretPortail.mjs` (+ façade `.js`),
  `src/Invest/crm/PretPortailClient.jsx`, `src/Invest/crm/FicheClientV2.jsx`,
  `scripts/verif-portail-pret-lancement.mjs` (16 contrôles, lot `rapides-3`),
  `src/Renovation/journalMaj.js`.
- Pas de migration, pas de changement de droits, aucun e-mail.

Chiffres réels (requête sur la base en lecture seule, 15/12/2026 ; identiques
client par client entre le module et une requête SQL écrite à part) :

| | Clients |
|---|---|
| Clients Invest | 28 |
| Hors lancement (aucun dossier ouvert, actif ou en pause) | 7 |
| Concernés | 21 |
| Prêts | 0 |
| Pas prêts | 21 |

| Point (sur 21 clients) | Manque | À confirmer | Rempli ou pas encore attendu |
|---|---|---|---|
| E-mail | 2 | 0 | 19 |
| Étape en cours | 1 | 0 | 20 |
| Prochaine action et échéance | 21 | 0 | 0 |
| Critères | 20 | 0 | 1 |
| Biens | 9 | 7 | 5 (pas encore attendus) |
| Pièces | 8 | 13 | 0 |
| Carte du conseiller | 0 | 0 | 21 |
| Dossier montré au client | 20 | 0 | 1 |

### Tâche 2 — tableau « Préparation du lancement » (15/12/2026, en ligne)

Demande de fusion #689, 18 contrôles verts, fusionnée ; déploiement terminé ;
page de connexion du bureau et `/espace-client` ouvertes sans erreur.

- **Où** : page « CRM Clients » de l'espace Invest, bouton « Préparation du
  lancement » à côté de « Actualiser ». Une ligne par client concerné, une case
  par point (Fait, Manque, À confirmer, Pas encore attendu, Non vérifiable),
  qui doit agir, « Ce qui manque » déplie le même texte que la pastille ; clic
  sur le nom = fiche du client. Tri : les plus proches d'être prêts en premier ;
  boutons « Regrouper par conseiller » et « Mes clients ». Sur téléphone, une
  carte par client. Chargement, erreur et liste vide distincts.
- **Qui le voit** : les rôles qui ont déjà « CRM Clients » — administrateur
  (aussi par l'auto-grant), direction, commercial, conseiller, super
  administrateur (configuration en base vérifiée). `src/access.js` non touché.
  Hors administrateur, « Carte du conseiller » s'affiche « Non vérifiable ».
- **Fichiers** : `src/Invest/crm/preparationLancement.mjs` (+ façade),
  `pretPortailChargement.js` (lecture partagée pastille / tableau),
  `PreparationLancement.jsx`, `CrmV2.jsx`, `PretPortailClient.jsx`,
  `FicheClientV2.jsx`, `pretPortail.mjs` (libellés communs, aucune règle
  changée), `scripts/verif-portail-pret-lancement.mjs` (25 contrôles),
  `src/Renovation/journalMaj.js`.
- Petite correction : la pastille prend désormais la même étude patrimoniale
  que l'espace client (la plus récemment créée) ; sans effet aujourd'hui.
- Pas de migration, pas de changement de droits, aucun e-mail.

Tableau réel (requête sur la base, lecture seule, vue administrateur,
15/12/2026) : 28 clients, 7 hors lancement, 21 concernés, 0 prêt. Ratés par
point identiques à la tâche 1. Colonnes : e-mail / étape / action et échéance /
critères / biens / pièces / carte / dossier montré.

**Matthieu Fumoleau** (16 clients, 0 prêt)

| Client | Manques | e-mail | étape | action | critères | biens | pièces | carte | montré |
|---|---|---|---|---|---|---|---|---|---|
| NE PAS UTILISER RECETTE-T2A | 3 | fait | fait | MANQUE | MANQUE | pas encore | MANQUE | fait | fait |
| MATHIEU RABINEAU | 3 | fait | fait | MANQUE | MANQUE | à conf. | à conf. | fait | MANQUE |
| FRANÇOIS TEST | 4 | fait | fait | MANQUE | MANQUE | pas encore | MANQUE | fait | MANQUE |
| Laurent Martin | 4 | fait | fait | MANQUE | MANQUE | pas encore | MANQUE | fait | MANQUE |
| FABIEN NORNIELLA | 4 | fait | fait | MANQUE | MANQUE | à conf. | MANQUE | fait | MANQUE |
| JULES LANDAIS | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |
| MARTIN LUCIENNE | 4 | fait | fait | MANQUE | MANQUE | à conf. | MANQUE | fait | MANQUE |
| RAPHAEL SANYAS | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |
| Stéphane MARET | 4 | fait | fait | MANQUE | MANQUE | à conf. | MANQUE | fait | MANQUE |
| THIBAULT MARTIN | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |
| WILLIAM ANITEI | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |
| CGP49 Marius and co | 4 | MANQUE | fait | MANQUE | MANQUE | à conf. | à conf. | fait | MANQUE |
| LOUISON PELLETREAU | 4 | fait | MANQUE | MANQUE | MANQUE | à conf. | à conf. | fait | MANQUE |
| LEO et LEA | 5 | fait | fait | MANQUE | MANQUE | MANQUE | MANQUE | fait | MANQUE |
| MAËLYS et LUCAS | 5 | fait | fait | MANQUE | MANQUE | MANQUE | MANQUE | fait | MANQUE |
| Loris Bessonneau | 5 | MANQUE | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |

**Tom Fourmond** (5 clients, 0 prêt)

| Client | Manques | e-mail | étape | action | critères | biens | pièces | carte | montré |
|---|---|---|---|---|---|---|---|---|---|
| Paul Bossard | 2 | fait | fait | MANQUE | fait | pas encore | à conf. | fait | MANQUE |
| Quentin Marcheix | 3 | fait | fait | MANQUE | MANQUE | pas encore | à conf. | fait | MANQUE |
| THOMAS LEGAULT | 3 | fait | fait | MANQUE | MANQUE | à conf. | à conf. | fait | MANQUE |
| ALEX et DELPHINE | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |
| PIERRE POILVILAIN | 4 | fait | fait | MANQUE | MANQUE | MANQUE | à conf. | fait | MANQUE |

Hors lancement (aucun dossier en cours) : 49 CGP, ARTHUR FOURMOND,
Jean-Baptiste Voisin, LOU ERCEAU, MARIUS CHAILLOU, NE PAS UTILISER RECETTE-T1,
TOM et CAMILLE.

### Tâche 3 — audit d'ergonomie (15/12/2026, en ligne)

Demande de fusion #692 (document + captures, aucune modification de
l'application), 17 contrôles verts, fusionnée. Détail :
`docs/projets/lancement-portail-audit.md`.

Constats principaux : (1) aujourd'hui FRANÇOIS TEST verrait 9 rubriques sur 13
« pas encore » — cause : ses données (dossier non montré, critères vides,
aucune prochaine action, aucune pièce demandée) ; (2) même avec une fiche
complète, la page empile les cartes vides (9 à 10 écrans de téléphone), les
actualités tout en bas ; (3) « Vous n'avez rien à faire » contredit le
formulaire « Vos informations » ; (4) dossier montré : « Où en est votre
projet ? » est clair, la carte du conseiller est le point fort, il manque une
vue d'ensemble (« étape 1 sur 11 ») ; (5) le raccourci « Ajouter à l'écran
d'accueil » s'appelle « Profero Planning » et ouvrirait probablement la
connexion du bureau.

Améliorations proposées (aucune ne demande de migration ni de changement de
droits) — indispensables : I1 rubriques vides regroupées, I2 « Vos
informations » replié et cohérent, I3 textes qui suivent l'étape réelle, I4
raccourci propre à l'espace client ; utiles : U1 frise d'avancement, U2
première connexion guidée, U3 contact sur la page de connexion, U4 mot
d'accueil du conseiller (étape 4), U5 actualités remontées, U6 numéro mis en
forme, U7 « Les nouvelles de votre dossier » ; confort : C1 deux colonnes sur
ordinateur, C2 déconnexion en bas, C3 afficher le mot de passe, C4 prénom mis
en forme, C5 pastille « Nouveau ».

### Tâche 4a — textes et petites corrections (15/12/2026, en ligne)

Demande de fusion #696, 17 contrôles verts (une correction : une importation
interdite dans un module pur), fusionnée ; déploiement terminé ; application
et `/espace-client` ouvertes sans erreur. Aucune migration, aucun droit
modifié, aucun e-mail.

- I2 : « Vos informations » repliée, phrase selon l'étape (facultatif avant la
  collecte ; mise en avant avec bouton or quand le haut de page dit « Nous
  avons besoin de vous » ; remerciement quand tout est envoyé). « Ce qui vous
  concerne » ne dit plus « Rien à faire » quand on attend le client.
- I3 : biens, critères et propositions ont un texte selon l'étape réelle ;
  étape inconnue → texte neutre.
- U6 : « 06 87 63 48 56 » (ou « +33 6 … ») ; autre format affiché tel quel.
- U7 : « Les nouvelles de votre dossier ».
- C4 : « Bonjour François » (aussi Jean-Baptiste, « Leo et Lea »).
- Page sur téléphone, vraies données de FRANÇOIS TEST : 9,4 → 8,2 écrans
  (dossier montré, simulation : 10,5 → 9,3).

### Tâche 4b — rubriques vides regroupées, actualités remontées (15/12/2026, en ligne)

Demande de fusion #698, 17 contrôles verts (une correction : liste des
fichiers autorisés de l'écran du portail complétée), fusionnée ; déploiement
terminé ; application et `/espace-client` ouvertes sans erreur. Aucune
migration, aucun droit modifié, aucun e-mail.

- Ordre : où en est mon projet → ce qu'on attend de moi → conseiller → ce qui
  a du contenu → actualités → « Bientôt dans votre espace ».
- Rubriques sans contenu regroupées dans « Bientôt dans votre espace » (une
  ligne chacune, textes de la 4a) ; une erreur de chargement n'y est jamais
  rangée ; une rubrique où le client a une action reste en haut.
- Doublons supprimés entre « Où en est », « Votre projet » et « Ce qui vous
  concerne ».
- Actualités : 3 articles récents, résumés courts sans mot coupé, « Voir
  toutes les actualités ».

| Vraies données de FRANÇOIS TEST, iPhone 13 | Avant | Après |
|---|---|---|
| Aujourd'hui : longueur de la page | 8,2 écrans | 4,7 écrans |
| Dossier montré (simulation) | 9,3 écrans | 6,0 écrans |
| Début des actualités (aujourd'hui) | 3,9 écrans | 2,1 écrans |

### Tâche 4c — frise d'avancement (15/12/2026, en ligne)

Demande de fusion #700, 17 contrôles verts (une correction : texte de 12 px
sous le minimum, nom interne d'une étape inconnue lu par les lecteurs
d'écran), fusionnée ; déploiement terminé ; application et `/espace-client`
ouvertes sans erreur. Aucune migration, aucun droit modifié, aucun e-mail.

- « Où en est votre projet ? » commence par « Étape 1 sur 11 » et une barre
  de cases (or = terminée, bleu nuit entouré d'or = actuelle, rayé = en
  attente, gris = à venir) avec une légende ; même calcul d'étape actuelle que
  le haut de page.
- « Votre projet » : étapes numérotées comme la frise, coche or pour les
  terminées, étape actuelle encadrée ; deux colonnes sur ordinateur.
- Pas de frise sans dossier montré, pour un dossier arrêté ou en erreur ;
  jamais « Étape 0 sur 0 » ; dossier clos → « Accompagnement terminé ».
- Captures : vraies données de FRANÇOIS TEST en simulation « dossier montré »
  (01 à 04) ; 05 et 06 = exemple issu des tests, données fictives (frise à
  mi-parcours).

### Tâche 4d — icône « écran d'accueil » de l'espace client (15/12/2026, en ligne)

Demande de fusion #703, 18 contrôles verts (dont la nouvelle étape
« Raccourci écran d'accueil »), fusionnée ; déploiement terminé ; application
et `/espace-client` ouvertes sans erreur ; balises vérifiées sur le site en
ligne : `/espace-client` annonce « Profero Invest » et son propre manifeste
(ouverture et périmètre `/espace-client`), `/` garde « Profero Planning ».
Aucune migration, aucun droit modifié, aucun e-mail.

- Avant : l'icône ajoutée depuis l'espace client s'appelait « Profero
  Planning » et ouvrait la connexion du bureau.
- Après : « Profero Invest », symbole or sur fond bleu nuit, ouvre l'espace
  client en plein écran ; bureau identique au caractère près.
- `/espace-client` a sa propre page d'entrée (`espace-client.html`, fabriquée
  à partir de `index.html` à la construction) ; contrôle
  `scripts/verif-portail-raccourci.mjs` (lot construction).

Essai sur iPhone (Matthieu) : 1. ouvrir `…/espace-client` dans Safari ;
2. Partager → « Sur l'écran d'accueil » : symbole or sur bleu nuit, nom
« Profero Invest » ; 3. « Ajouter » ; 4. ouvrir l'icône : l'espace client
s'ouvre en plein écran, jamais la connexion du bureau (l'iPhone peut
redemander l'e-mail et le mot de passe la première fois : normal).

Longueurs de page remesurées (vraies données de FRANÇOIS TEST, iPhone 13,
écrans de 664 px visibles dans Safari) : aujourd'hui 3 990 px = 6,0 écrans
(10,5 avant la 4b) ; dossier montré (simulation) 5 209 px = 7,8 écrans avec la
frise (11,8 avant la 4b).

### Tâche 4e — page de connexion et déconnexion (15/12/2026, en ligne)

Demande de fusion #704, 18 contrôles verts (une correction : nouveau module
ajouté à la liste des fichiers autorisés de l'écran), fusionnée ; déploiement
terminé ; application et `/espace-client` ouvertes sans erreur. Aucune
migration, aucun droit modifié, aucun e-mail envoyé.

- U3 : sous « Se connecter », encadré « Un souci pour vous connecter ? » :
  contacter son conseiller, ou écrire à contact@groupe-profero.com (ouvre la
  messagerie du client, l'application n'envoie rien). Pas de « mot de passe
  oublié » par e-mail (il n'y en avait pas).
- C3 : bouton « Afficher / Masquer » sur les 3 champs mot de passe (connexion,
  première connexion : nouveau mot de passe et confirmation).
- C2 : « Se déconnecter » retiré de l'en-tête, placé en bas de page (client
  connecté seulement ; jamais dans l'aperçu « Voir comme le client »).
- Page sur téléphone (FRANÇOIS TEST) : 3 990 → 4 073 px (6,0 → 6,1 écrans de
  664 px), le bas de page.
- Contrôle `scripts/verif-portail-connexion.mjs` (lot `rapides-3`).

### Tâche 4f — première connexion guidée (15/12/2026, en ligne)

Demande de fusion #705, 18 contrôles verts (une correction, puis un conflit
avec main résolu en gardant les deux entrées du journal), fusionnée ;
déploiement terminé ; application et `/espace-client` ouvertes sans erreur.
Aucune migration, aucun droit modifié, aucun e-mail, rien en base.

- À la première ouverture : présentation de 3 écrans au plus (« Passer »,
  « Commencer », Échap) : 1. « Bienvenue François » + carte du conseiller
  (mêmes règles que la carte existante, jamais un bouton mort) ; 2. « Votre
  espace en 3 points » (avancement, ce que nous attendons de vous, messages
  « Réponse sous 72 h ouvrées ») ; 3. ajouter l'espace à l'écran d'accueil
  (gestes iPhone / Android ; écran masqué si l'espace est déjà ouvert depuis
  l'icône).
- Mémorisé sur le téléphone par compte de connexion ; « Revoir la
  présentation » en bas de page.
- Aperçu « Voir comme le client » : jamais d'ouverture automatique ; bouton
  « Voir l'accueil de la première connexion », sans écriture.
- Chaque écran tient sans défilement sur iPhone 13 (565, 610, 635 px sur 664).
- Contrôle `scripts/verif-portail-accueil.mjs` (lot `rapides-3`).

### Tâche 4g — deux colonnes sur ordinateur (15/12/2026, en ligne)

Demande de fusion #707, 17 contrôles verts (une série de corrections),
fusionnée ; déploiement terminé ; application et `/espace-client` ouvertes
sans erreur. Aucune migration, aucun droit modifié, aucun e-mail.

- À partir de 940 px de place : contenu sur 1 200 px, à gauche le projet (où
  en est + frise, ce que nous attendons de vous, votre projet, vos
  informations, documents, « Bientôt »), à droite le conseiller, les messages
  et les actualités.
- Téléphone et tablette en hauteur identiques au pixel près (iPhone 13 :
  4 106 px aujourd'hui, 5 325 px dossier montré).
- Ordinateur 1 440 px, vraies données de FRANÇOIS TEST : aujourd'hui
  3 249 → 2 538 px ; dossier montré (simulation) 4 092 → 2 562 px.
- La bascule de mise en page est bloquée pendant une saisie en cours (message
  ou réponse non envoyés).

### Tâche 4h — pastille « Nouveau » (15/12/2026, en ligne)

Demande de fusion #709, 18 contrôles verts (une correction), fusionnée ;
déploiement terminé ; application et `/espace-client` ouvertes sans erreur.
Aucune migration, aucun droit modifié, aucun e-mail, rien en base.

- Pastille or « Nouveau » sur le titre des rubriques qui ont changé depuis la
  visite précédente et sur l'élément précis : étape commencée ou terminée,
  bien sélectionné, proposition reçue, message du conseiller, document
  partagé, nouvelle du dossier, actualité publiée.
- Dernière visite mémorisée sur le téléphone (par compte), enregistrée à
  l'ouverture ; une visite dure 30 minutes (un rechargement ne fait pas
  disparaître les pastilles). Première visite ou mémoire indisponible : aucune
  pastille. Jamais sur ce que le client a fait lui-même. Aucune dans l'aperçu.
- Sans pastille faute de date fiable : carte du conseiller, critères, « Ce
  qui vous concerne », « Vos informations », documents demandés, changement de
  statut d'un bien ou d'un envoi.
- Captures 01 à 04 : vraies données de FRANÇOIS TEST avec une dernière visite
  simulée ; 05 à 07 : exemple issu des tests, données fictives (FRANÇOIS TEST
  n'a ni message, ni document, ni bien).

### Bilan des améliorations 4a à 4h (15/12/2026)

Espace de FRANÇOIS TEST sur iPhone 13 (vraies données, écrans de 664 px
visibles dans Safari) : 10,5 écrans avant les améliorations → 6,2 aujourd'hui ;
dossier montré (simulation) 11,8 → 8,1 avec la frise. Sur ordinateur : deux
colonnes. Le client a désormais une présentation à la première connexion, une
frise « Étape N sur M », une icône « Profero Invest » pour son écran
d'accueil, de l'aide sur la page de connexion et des pastilles « Nouveau ».

### Tâche 4i — « Vos informations » ouverte pendant la collecte (15/12/2026, en ligne)

Demande de fusion #715, 17 contrôles verts (une correction), fusionnée ;
déploiement terminé ; application et `/espace-client` ouvertes sans erreur.
Aucune migration, aucun droit modifié, aucun e-mail.

- Ouverte d'office exactement quand la 4a la met en avant (collecte en cours
  ou partie à revoir) ; repliée sinon. Le client peut la replier ou la
  rouvrir ; son choix est gardé, même au passage une / deux colonnes ; une
  saisie en cours n'est pas perdue en repliant.
- FRANÇOIS TEST (étape Signature) : inchangé au pixel près. Simulation
  « collecte en cours » sur ses vraies données : 8,2 → 10,1 écrans sur iPhone
  (le formulaire ouvert).
- Risque hérité de la 4g, signalé : une saisie faite puis quittée sans
  enregistrer peut être perdue si la tablette est tournée au-delà du seuil
  des deux colonnes.

### Tâche 5a — e-mail d'invitation final (15/12/2026, en ligne)

Demande de fusion #718, 17 contrôles verts, fusionnée ; déploiement de
l'application terminé ; application et `/espace-client` ouvertes sans erreur.
Aucune migration, aucun droit modifié, aucune écriture en base, aucun e-mail
envoyé.

- Avant : e-mail générique au modèle unique (« Votre conseiller Profero Invest
  vous ouvre votre espace client »), signé « L'équipe Profero Invest », prénom
  en majuscules, sans conseiller ni contact.
- Après : objet « Matthieu Fumoleau vous ouvre votre espace client Profero
  Invest » ; « Bonjour François, » ; le conseiller nommé ; 3 points (avancement,
  biens et propositions, documents et messages « réponse sous 72 h
  ouvrées ») ; bouton or « Créer mon mot de passe » ; lien personnel, à usage
  unique, durée limitée, sinon conseiller ou contact@groupe-profero.com ;
  astuce écran d'accueil ; carte du conseiller ; version texte. Sans
  conseiller actif : formulation neutre.
- Aperçu au bureau : fiche client → « ••• » → « Gérer l'accès au portail » →
  « Voir l'e-mail d'invitation » (n'envoie rien, ne crée aucun lien).
- Numéro de téléphone affiché lisiblement dans tous les e-mails clients
  (modèle unique).
- Canal d'envoi : messagerie Profero (Google Apps Script), expéditeur
  og@groupe-profero.com ; la fonction Edge en ligne (v3) a encore l'ancien
  texte : à redéployer avant toute vraie invitation.
- Captures : vraies coordonnées du conseiller Matthieu Fumoleau, client
  fictif « FRANÇOIS TEST », bouton sans jeton.
- Écart signalé : le sous-agent a lancé deux scripts de vérification en local
  pour mettre au point ses tests.

### Tâche 5b — page de première connexion (15/12/2026, en ligne)

Demande de fusion #722, 18 contrôles verts (une correction, puis un conflit
avec main résolu), fusionnée ; déploiement terminé ; application et
`/espace-client` ouvertes sans erreur. Aucune migration, aucun droit modifié,
aucun e-mail, aucun compte créé ; fonction d'invitation et réglages Supabase
non touchés.

- « Créez votre mot de passe » (ou « Choisissez un nouveau mot de passe ») :
  adresse de connexion rappelée, règles affichées avant la saisie et cochées
  au fil de la frappe ; écran « Votre mot de passe est créé » puis
  « Découvrir mon espace » (présentation 4f).
- Chaque erreur a un message clair en français et une issue (nouveau lien
  auprès du conseiller, contact@groupe-profero.com, ou « Aller à la
  connexion ») : lien expiré ou déjà utilisé, lien incomplet, erreur renvoyée
  dans l'adresse, autre compte connecté sur le téléphone, mot de passe trop
  court / différent / refusé, réseau coupé (le lien n'a pas servi, la saisie
  est conservée), service indisponible.
- Le jeton est retiré de la barre d'adresse avant toute vérification et n'est
  jamais enregistré.
- Captures : exemple issu des tests, données fictives (client
  client@exemple.invalid, réponses d'authentification simulées) ; l'espace
  ouvert à la fin montre les vraies données de FRANÇOIS TEST.

### Tâche 5c — mot d'accueil du conseiller, lien 24 heures (15/12/2026, en ligne)

Demande de fusion #726, 18 contrôles verts (une correction dans les scripts de
contrôle), fusionnée ; déploiement de l'application terminé ; application et
`/espace-client` ouvertes sans erreur. Aucune migration, aucun droit modifié,
aucun e-mail, aucun message inséré, fonction Edge non déployée.

- À l'invitation, le collaborateur voit un mot d'accueil déjà rédigé
  (prénom mis en forme, conseiller du dossier), modifiable, avec aperçu
  identique à l'espace client et une case pour ne pas l'envoyer. Il devient le
  premier message du fil (seulement si le fil est vide : pas de doublon en
  renvoyant un lien) ; aucune alerte bureau ni e-mail en plus.
- L'e-mail d'invitation et la page « Ce lien n'est plus valable » disent
  « 24 heures » ; la durée vient d'une seule constante
  (`supabase/functions/_partage/dureeLienPortail.mjs`), reflet du réglage
  Supabase fait par Matthieu.
- À déployer : `portail-inviter-client` (index.ts, invitation.mjs,
  motAccueil.mjs) + `_partage/emailClientModele.mjs` et
  `_partage/dureeLienPortail.mjs`.
- Captures : message d'accueil simulé dans l'espace de FRANÇOIS TEST (aucun
  mot d'accueil en base), champ du bureau, e-mail « 24 heures ».
- Limite connue : deux invitations lancées au même instant pourraient créer
  deux mots d'accueil (l'empêcher demanderait une migration).

### Démonstration de l'étape 4 — clôture (16/12/2026)

Essai réel non retenu par Matthieu (l'alias d'essai n'existe pas). Fonction
d'invitation redéployée avec son accord : version 4, active, contrôle du jeton
conservé, 5 fichiers identiques au dépôt, réponse de la fonction vérifiée sans
envoi. La première vraie invitation (vague pilote) sera le premier essai réel.

Plan d'essai initial, conservé pour mémoire :

1. Redéployer `portail-inviter-client` (5 fichiers ci-dessus).
2. Créer une fiche client d'essai « ESSAI PORTAIL » avec un alias de
   l'adresse Profero de Matthieu (`…+portail-essai@groupe-profero.com` ;
   l'adresse exacte est refusée car c'est celle d'un collaborateur) et un
   dossier dont Matthieu est le conseiller.
3. Fiche d'essai → « ••• » → « Gérer l'accès au portail » : relire le mot
   d'accueil, « Voir l'e-mail d'invitation » (« 24 heures »), puis « Inviter
   au portail » ; le bureau doit afficher « Mot d'accueil enregistré ».
4. Matthieu ouvre l'e-mail, crée son mot de passe, découvre la présentation,
   le mot d'accueil « Nouveau » dans « Messages », ajoute l'icône sur son
   iPhone.
5. Contrôles : aucune alerte « message client » au bureau ; « Renvoyer le
   lien » ne crée pas de second mot d'accueil ; une réponse du client alerte
   le conseiller.
6. Révoquer l'accès de la fiche d'essai.
