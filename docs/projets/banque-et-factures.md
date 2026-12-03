# Projet : Banque connectée et toutes les factures de l'entreprise

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Source : demande de François du 02/12/2026 (conversation). Les sections de François
ci-dessous ont été rédigées par Claude à partir de sa demande et validées par
François le 02/12/2026 (« 1 oui ») ; elles sont désormais les siennes.

---

<!-- Sections de François : Claude ne les modifie jamais (après validation). -->

## Objectif métier

> « Aujourd'hui nous saisissons uniquement les factures qui concernent les
> chantiers ; mon souhait est d'intégrer toutes les factures de l'entreprise
> dans l'application. Et au-delà de ça, j'aimerais que la banque soit connectée
> à l'appli pour que chaque transaction soit notée dans l'application, avec la
> possibilité d'y lier une facture ou un ticket de caisse. On utilise le Crédit
> Agricole et Qonto ; le compte du Crédit Agricole est déjà lié à Qonto ; on
> passe par l'API de Qonto pour tout connecter. » (François, 02/12/2026)

En clair, à la fin :
- chaque mouvement des comptes Qonto et Crédit Agricole apparaît dans
  l'application, sans saisie, mis à jour chaque jour ;
- chaque mouvement porte un état visible : justifié / à justifier / pas de
  justificatif attendu (virement interne, salaire, impôt…) ;
- toute facture de l'entreprise (chantier ou frais généraux : loyer,
  assurances, téléphone, carburant, logiciels…) et tout ticket de caisse peut
  être enregistré et lié au mouvement bancaire qui l'a payé ;
- l'application propose les liaisons évidentes (même montant, date proche,
  même fournisseur) ; l'humain confirme.

## Règles et invariants

- Lecture seule sur la banque : l'application ne lance jamais un paiement ni un
  virement.
- Proposer, jamais imposer : aucune liaison facture ↔ mouvement n'est faite
  seule quand il existe plus d'une possibilité (même règle que le
  Rapprochement factures).
- Le Rapprochement factures actuel (BL ↔ facture, coût chantier) ne change pas
  de comportement ; les factures hors chantier n'entrent jamais dans un coût
  chantier.
- Une impossibilité reste visible : un compte dont la synchronisation est
  interrompue s'affiche « synchronisation interrompue depuis le … », jamais
  comme « aucun mouvement ».
- Même chiffre = même service : le total des frais généraux réels sort d'un
  seul module ; le total mensuel saisi à la main dans les États financiers et
  le taux de frais généraux du chiffrage ne sont pas remplacés sans décision de
  François.
- Données bancaires : tables réservées aux collaborateurs (policy
  `profero_collaborateurs_seulement`) ; qui voit la banque dans l'application
  est décidé par François (droits d'accès = arrêt obligatoire).

## Hors périmètre

- Paiements et virements depuis l'application.
- Comptabilité (écritures, plan comptable, TVA déclarée) : l'application
  prépare les justificatifs, le comptable reste l'outil de référence.
- Lecture automatique de la boîte mail compta (déjà classée « Plus tard » dans
  le projet Rapprochement factures).
- Remplacement du total mensuel des frais généraux saisi à la main.
- Encaissements clients liés aux factures clients des chantiers (« plus tard »,
  François, 02/12/2026).

## Description des étapes

1. **Vérifier ce que Qonto donne vraiment** : avec la clé API, lister les
   comptes (Qonto et Crédit Agricole) et compter les mouvements lisibles. Point
   critique : la documentation de Qonto permet de lister le compte externe
   (Crédit Agricole), mais ne garantit pas que ses mouvements sont lisibles par
   l'API. Si ce n'est pas le cas, on s'arrête et on propose une autre voie.
2. **Mouvements bancaires dans l'application** : import quotidien, page
   « Banque » avec filtres et état de chaque mouvement.
3. **Toutes les factures** : factures hors chantier (frais généraux, avec
   catégorie) et tickets de caisse scannés depuis le téléphone, en réutilisant
   la lecture automatique existante.
4. **Liaison** mouvement ↔ facture / ticket : manuelle d'abord, puis
   propositions automatiques ; récupération des justificatifs déjà déposés dans
   Qonto.
5. **Exploitation** : facture marquée payée par la banque, frais généraux réels
   par mois et par catégorie (à côté du total saisi à la main, sans le
   remplacer).

## Validation automatique

_(Vide : règle par défaut de `CLAUDE.md`.)_

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Découpage validé par François le 02/12/2026 (tâche 1 précisée par sa réponse 5 B) :

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Connexion Qonto : écran admin où François colle lui-même son identifiant et sa clé API (jamais relisibles depuis le navigateur, rangés côté serveur) ; bouton « Tester la connexion » qui liste les comptes (y compris externes) et compte les mouvements des 30 derniers jours, sans rien enregistrer | en ligne | **arrêt** : droits d'accès (stockage de la clé, fonction réservée à admin) puis résultat présenté à François (Crédit Agricole lisible ou non) | nombre de comptes et de mouvements lus, comparé à ce que François voit dans Qonto | #370 |
| 2+3 | Tables `comptes_bancaires`, `transactions_bancaires` (identifiant Qonto unique, montant, date, libellé, contrepartie, catégorie Qonto, compte), policy collaborateurs | en ligne | migrations additives vérifiées | 1 338 mouvements, 6 comptes, 0 doublon (réunie avec la 3) | #371 |
| (3) | Import des mouvements : fonction serveur + passage toutes les 15 min (demande de François du 02/12), sans doublon, date de dernière synchronisation par compte ; reprise de l'historique depuis la date choisie par François | à faire | contrôles verts ; import réel = données venues de la banque (pas une reprise de nos données) | nombre de mouvements en base = nombre dans Qonto sur la période | |
| 4 | Page « Banque » (admin seulement, décision du 02/12) : mouvements par compte, filtres (période, compte, état, montant), état justifié / à justifier / non requis, alerte « synchronisation interrompue » | en ligne | **arrêt** : nouvelle page = droits d'accès | page ouverte sur les vrais mouvements | #372 |
| 5 | Mouvements « pas de justificatif attendu » : règles par contrepartie (virements internes Qonto ↔ Crédit Agricole, salaires, URSSAF, impôts…) proposées puis confirmées | en ligne | contrôles verts + tests (module pur) | part des mouvements « à justifier » réduite aux vrais cas | #373 |
| 6 | Factures hors chantier : une facture peut être « frais généraux » avec une catégorie (loyer, assurance, téléphone, carburant, logiciel, banque…), sans BL ni chantier ; scan via la lecture existante | en ligne | contrôles verts + migration additive ; aucun coût chantier ne bouge (tableau avant / après) | une facture de loyer enregistrée, 0 € sur les chantiers | #374 |
| 7 | Tickets de caisse : photo depuis le téléphone (admins seulement, décision du 02/12), lecture montant / date / commerçant, chantier ou frais généraux | en ligne | contrôles verts | ticket enregistré depuis un téléphone | #375 |
| 8 | Liaison mouvement ↔ factures / tickets (plusieurs factures pour un paiement, plusieurs paiements pour une facture, montants liés), manuelle | en ligne | contrôles verts + migration additive | mouvement passe « justifié » quand le total lié = son montant | #376 |
| 9 | Propositions automatiques de liaison (montant, date, fournisseur reconnu) — module pur, jamais de liaison ambiguë | en ligne | contrôles verts + tests | taux de propositions justes mesuré sur les vrais mouvements | #377 |
| 10 | Justificatifs déjà déposés dans Qonto récupérés et rangés comme pièces du mouvement | en ligne | contrôles verts | justificatifs Qonto visibles dans l'application | #378 |
| 11 | Facture « payée » quand elle est liée à un mouvement ; encours fournisseurs à jour pour les factures de chantier seulement (les frais généraux n'y entrent jamais, décision du 02/12) | en ligne | contrôles verts ; arrêt si un chiffre financier affiché change | encours = factures non liées | #379 |
| 11b | Factures d'avant le 01/12/2026 : « Paiement antérieur au suivi bancaire » au lieu de « Non payée » | en ligne | contrôles verts | les 15 factures existantes affichées ainsi ; encours inchangé | #380 |
| 12 | Frais généraux réels par mois et par catégorie dans les États financiers, à côté du total saisi à la main (même module pour tout affichage) | en ligne | contrôles verts | tableau mensuel sur les vraies factures | #381 |

## Journal des décisions

- 02/12/2026 — Fichier créé (brouillon) à partir de la demande de François.
  Constat sur la base : 16 factures fournisseurs saisies (30/06 au 31/10/2026),
  toutes liées aux chantiers ; 5 frais de facture en frais généraux.
- 02/12/2026 — Point critique repéré avant tout développement : l'API de Qonto
  sait lister un compte externe connecté (option `include_external_accounts`),
  mais sa documentation ne dit pas que les mouvements de ce compte sont
  lisibles par l'API. D'où la tâche 1, qui vérifie sur le vrai compte avant de
  construire le reste.

- 02/12/2026 — **Réponses de François** : « 1 oui, 2 admin seulement, 3 oui,
  4 plus tard, 5 B ». Mode projet ouvert sur ce fichier. Page Banque : admin
  seulement. Historique bancaire repris depuis le 01/01/2026. Encaissements
  clients : hors périmètre pour l'instant. Clé Qonto : saisie par François dans
  un écran admin (option B) → la tâche 1 inclut cet écran ; elle touche aux
  droits d'accès, donc sa demande de fusion attend l'accord de François avant
  fusion.

- 02/12/2026 — Tâche 1 prête (#370, contrôles verts, non fusionnée). Question
  posée à François : « Je mets en ligne la connexion Qonto (clé rangée côté
  serveur dans une table fermée au navigateur, bloc visible et utilisable par
  admin seulement) ? »

- 02/12/2026 — Réponse de François : « oui mets en ligne ». Migration
  appliquée (version 20261202101044 ; fichier renommé pour correspondre),
  fonction déployée, #370 fusionnée. Tâche 2 en attente du résultat du test
  réel (point 1 de la description des étapes).

- 02/12/2026 — **Test réel de François (capture d'écran)** : Qonto répond
  (organisation « Profero rénovation réhabilitation »), 6 comptes, 111
  mouvements sur 30 jours (02/11 → 02/12, mouvements passés en banque) :
  Compte Courant Qonto 16, Epargne PRR 0, Matériaux 0, PROFERO ENERGIE 1,
  TVA + Cotisation 0, et le compte externe « Compte courant S.A.S. PROFERO
  RENOVATION REHABILITATION » (Crédit Agricole, IBAN ••••4888) **94
  mouvements**. Le Crédit Agricole est lisible par l'API : le point critique
  est levé, le projet continue sans changement d'objectif. L'écran s'ouvre
  (confirmé par la capture).
- 02/12/2026 — François : « Seulement 1 MAJ par nuit ? … (voir instantané) ».
  Synchro passée à toutes les 15 minutes + bouton « Synchroniser maintenant »
  prévu dans la page Banque (tâche 4). Le Crédit Agricole reste au rythme où
  Qonto le récupère lui-même. Webhooks Qonto (vrai instantané) : semblent
  exiger une application partenaire OAuth, pas la clé API — non confirmé
  (documentation Qonto bloquée par le réseau de la session) ; non mis en place.
- 02/12/2026 — Plan : tâches 2 (tables) et 3 (import) réunies en une seule
  demande de fusion — des tables vides seules ne prouvent rien et l'ensemble
  tient dans une session.
- 02/12/2026 — Tâche 4 prête (#372, contrôles verts 35/35, non fusionnée,
  migration non appliquée). Question posée à François : « Je mets en ligne la
  page Banque, lisible par les admins seulement ? »
- 02/12/2026 — Réponse de François : « oui mets en ligne » (page Banque,
  admins seulement). Migration appliquée (version 20261202110056, fichier
  renommé) ; vérifié : policies de lecture admin posées, restrictive gardée,
  aucune écriture ni lecture anon, clé et verrou toujours fermés.
- 02/12/2026 — François : « Il va falloir rendre la page plus jolie
  également, dans le design habituel ». Refonte visuelle de la page Banque
  ajoutée à la tâche 5 (même fichier, même demande de fusion), sur le modèle
  des pages récentes de l'application.
- 02/12/2026 — Tâche 5 prête (#373, contrôles verts, non fusionnée ;
  migration des tables appliquée, migration d'écriture admin non appliquée).
  Questions posées à François : (1) ouvrir aux admins l'écriture des règles et
  décisions puis mettre en ligne ; (2) frais bancaires inscrits par la banque
  (7) classés sans confirmation ; (3) 27 commissions carte étranger (44 €)
  automatiques ; (4) 24 effets domiciliés (88 k€) restent « à justifier ».
- 02/12/2026 — **Réponses de François** : « 1 oui, 2 oui, 3 oui, en revanche
  on ne commence les justificatifs à fournir qu'à partir de ce mois-ci ».
  Écriture admin des règles et décisions : accordée. Frais inscrits par la
  banque : automatiques (déjà le cas). Commissions carte étranger : rendues
  automatiques. Justificatifs exigés à partir du 01/12/2026 : les débits
  antérieurs prennent un état distinct « avant le suivi (01/12/2026) », jamais
  présenté comme justifié (invariant « une impossibilité reste visible ») ;
  date réglable. Ajouté à #373 avant mise en ligne.
- 02/12/2026 — Compléments de la tâche 5 faits (date de début du suivi dans
  `planning_config.banque_debut_suivi_justificatifs` = 2026-12-01 ; migration
  `20261202113811_banque_commission_carte_automatique` : 1 ligne, sauvegarde
  `sauvegarde_20261202_banque_regle_commission_carte` ; migration additive
  `20261202113819_banque_debut_suivi_justificatifs`). Migration d'écriture
  admin appliquée (version 20261202123929) ; vérifié : 10 policies, la
  restrictive gardée sur les 2 tables, rien pour anon, mouvements toujours non
  modifiables. Point noté : la date de début du suivi est modifiable par tout
  utilisateur bureau (policy existante de `planning_config`, comme les autres
  réglages).
- 02/12/2026 — Tâche 6 : catégories en liste fermée (14 valeurs) plutôt
  qu'une table (évite une table et des policies nouvelles) ; catégorie
  proposée = celle de la dernière facture FG du fournisseur. Factures FG
  exclues de l'encours fournisseurs pour l'instant (écran inchangé) ; question
  posée à François : les y ajouter maintenant ou à la tâche 11.
- 02/12/2026 — **Réponses de François** : « Elles ne doivent pas apparaître
  dans les encours fournisseur, c'est réservé aux chantiers. Et seulement les
  admins pour l'instant. » → Les factures de frais généraux restent hors de
  l'encours fournisseurs, définitivement (la tâche 11 ne touche l'encours que
  pour les factures de chantier). Tickets de caisse (tâche 7) : admins
  seulement.
- 02/12/2026 — Écart LAMARTINE signalé par la tâche 7 (120,86 au relevé de
  la tâche 6, 60,43 ensuite) : vérifié par la session principale. LAMARTINE
  n'a qu'une fiche ; ses 8 lignes d'achat datent de juin et septembre 2026 et
  totalisent 60,43 € ; aucune commande modifiée ou créée depuis 11 h 30 UTC.
  120,86 = exactement le double : erreur de comptage dans la requête du relevé
  de la tâche 6 (même requête avant et après, donc la comparaison « identique »
  de la tâche 6 reste valable). Le bon chiffre est 60,43 €.
- 02/12/2026 — Pour la tâche 8 : la « Saisie commande » n'enregistre pas le
  TTC ; les tickets saisis par cet écran n'auront pas de TTC pour la liaison
  bancaire → à traiter dans la tâche 8.
- 02/12/2026 — Tâche 8 prête (#376, 25/25 verts, non fusionnée). Le
  sous-agent n'a pas pu appliquer la migration additive (demande de
  confirmation du connecteur restée sans réponse) ; appliquée par la session
  principale après relecture (version 20261202141333) ; vérifié : RLS, seule
  policy restrictive, aucun droit navigateur ; coûts des 34 chantiers
  identiques après. Questions posées à François : (1) ouvrir aux admins la
  liaison (voir, lier, délier, accepter un écart avec motif) et mettre en
  ligne ; (2) un débit « pas de justificatif attendu » ensuite lié à une pièce
  passe « justifié ».
- 02/12/2026 — Réponses de François : « 1 oui, 2 oui ». Migration B
  appliquée (version 20261202141531) ; vérifié : 4 policies admin + la
  restrictive, rien pour anon, mouvements toujours non modifiables.
- 02/12/2026 — Tâche 9 prête (#377, 25/25 verts, non fusionnée) : « Ignorer »
  une proposition exige une table nouvelle (`banque_propositions_ignorees`,
  appliquée, fermée) et une policy d'écriture admin (non appliquée) → arrêt.
  Questions posées à François : (1) mettre en ligne en ouvrant « Ignorer » aux
  admins ; (2) proposer aussi des pièces pour les débits d'avant le 01/12.
- 02/12/2026 — Réponses de François : « 1 oui, 2 non ». « Ignorer » ouvert
  aux admins (migration 20261202150050 appliquée ; vérifié : 3 policies admin
  + la restrictive, pas de modification possible, rien pour anon). Pas de
  propositions pour les débits d'avant le 01/12/2026.
- 02/12/2026 — Tâche 11 : les 15 factures d'avant le 01/12 s'affichent
  « Non payée (aucun paiement bancaire lié) » alors qu'elles ont été payées
  avant le suivi bancaire. Contraire à l'invariant « une impossibilité reste
  visible » (inconnu présenté comme un résultat) : corrigé sans demander à
  François (tâche 11b) — « Paiement antérieur au suivi bancaire (01/12/2026) ».
  Note : l'encours vu par un non-admin ne déduit pas les paiements bancaires
  et le dit à l'écran (« Paiements bancaires non pris en compte ») ; le mail du
  vendredi, calculé côté serveur, les déduit.
- 02/12/2026 — François : « Retire également les comptes clôturés de la
  page ». 3 comptes Qonto clôturés en base (Epargne PRR, Matériaux, TVA +
  Cotisation ; solde 0 ; 53 mouvements, le dernier le 28/03/2026). Masqués de
  la page Banque (cartes, filtre, liste, indicateurs), avec la mention
  « 3 comptes clôturés masqués » ; rien supprimé en base, synchro et
  reconnaissance des virements internes inchangées. Ajouté à la tâche 12.
- 02/12/2026 — Tâche 12 en ligne (#381). Question ouverte pour François,
  sans bloquer : le total mensuel des frais généraux saisi à la main est-il
  HT ou TTC ? (l'écran le dit « non précisé » en attendant). Fin de projet.

## Comptes rendus

### Tâche 1 — Connexion Qonto (en ligne le 02/12/2026, #370)
- Écran : Réglages → Outils → Maintenance, bloc « Connexion Qonto », sous
  ProGBat. Affiché pour le rôle admin seulement ; la fonction refuse tout autre
  rôle. Aucune nouvelle page, `src/access.js` inchangé (la page Réglages
  s'ouvre pour admin et super_admin ; super_admin ne voit pas le bloc).
- Migration `20261202101044_qonto_connexion` (appliquée le 02/12 ; vérifié : enregistrée, RLS active, seule policy = la restrictive, aucun droit pour le navigateur) : crée la seule
  table `qonto_connexion` (1 ligne : identifiant, clé, date, auteur), sécurité
  par ligne, policy `profero_collaborateurs_seulement`, aucune policy
  permissive, droits du navigateur retirés. Aucun SECURITY DEFINER. Relue par
  la session principale. Retour arrière : `sql/202612_qonto_connexion_rollback.sql`.
  La clé est en clair dans cette table fermée (pas chiffrée).
- Fonction `qonto-connexion` (déployée le 02/12, vérification du jeton activée) : actions état / enregistrer /
  tester ; le test ne fait que lire chez Qonto et n'enregistre rien. Un compte
  illisible s'affiche avec l'erreur de Qonto, jamais « 0 mouvement ».
- Contrôles : tous verts (1 correction du nouveau script de vérification).
- Incertitude : documentation Qonto inaccessible depuis la session ; lecture
  des comptes externes codée défensivement. Le test réel tranchera.
- Mise en ligne : #370 fusionnée (contrôles verts, 28/28), déploiement
  Vercel de production terminé avec succès. L'ouverture de l'application n'a
  pas pu être vérifiée depuis la session (site bloqué par le réseau de la
  session) : à confirmer par François en ouvrant Réglages.
- Suite : François crée la clé dans Qonto, la colle et lance le test ; le
  résultat (Crédit Agricole lisible ou non) décide de la tâche 2.

### Tâches 2+3 — Mouvements bancaires importés (en ligne le 02/12/2026, #371)
- Migrations appliquées : `20261202102230_banque_comptes_transactions`
  (tables `comptes_bancaires`, `transactions_bancaires`, `qonto_synchro_verrou` ;
  RLS + seule policy `profero_collaborateurs_seulement` ; aucun droit pour le
  navigateur ; aucun SECURITY DEFINER) et `20261202103201_qonto_synchro_planifiee`
  (planification pg_cron `*/15 * * * *` seulement). Retour arrière :
  `sql/202612_banque_comptes_transactions_rollback.sql`.
- Fonction `qonto-synchro` : lecture seule chez Qonto, aucune suppression,
  premier passage depuis le 01/01/2026 puis relecture depuis la dernière
  synchro complète − 3 jours ; verrou (un passage à la fois) ; erreur notée par
  compte. Déclenchée par pg_cron + pg_net avec le secret du cron ProGBat
  (réutilisé, pas de nouveau secret) ou par un admin actif.
- Résultat réel (vérifié par la session principale) : Crédit Agricole 915,
  Compte Courant 369, Matériaux 37, Epargne PRR 10, TVA + Cotisation 6,
  PROFERO ENERGIE 1 → 1 338 mouvements, 0 doublon, du 01/01 au 01/12/2026.
  Sur la fenêtre du test de François : 16 / 1 / 94 / 0 identiques. Passage
  automatique de 10 h 45 UTC réussi, total inchangé.
- Non importés : mouvements « en attente » chez Qonto (arrivent une fois
  passés en banque).
- Contrôles 27/27 verts ; déploiement de production en succès.
- Suite : tâche 4, page « Banque » (arrêt : droits d'accès).

### Tâche 4 — Page Banque (en ligne le 02/12/2026, #372)
- Migration `20261202110056_banque_lecture_admin` (non appliquée) : lecture
  seule de `comptes_bancaires` et `transactions_bancaires` pour les admins
  actifs (fonction existante `is_admin()`, aucune nouvelle fonction) ; la
  policy restrictive reste ; verrou et clé Qonto restent fermés ; aucune
  écriture depuis le navigateur. Retour arrière :
  `sql/202612_banque_lecture_admin_rollback.sql`.
- Page « Banque » : admin seulement (liste par défaut admin + auto-grant ;
  aucun autre rôle en base, super_admin compris). Cartes par compte avec état
  de synchro (« synchronisation interrompue depuis le … » si erreur ou > 1 h),
  bouton « Synchroniser maintenant », mouvements filtrables, totaux,
  colonne justificatif (« à justifier » / « justificatif dans Qonto » : 82
  mouvements réels en ont un).
- Mise en ligne : migration appliquée (20261202110056), puis #372 fusionnée
  (35/35 verts), déploiement de production en succès. Ouverture de la page à
  confirmer par François (site inaccessible depuis la session).
- Suite : tâche 5 (mouvements sans justificatif attendu).

### Tâche 5 — Mouvements sans justificatif attendu + refonte visuelle (en ligne le 02/12/2026, #373)
- Migration `20261202110931_banque_justificatif_regles_decisions` appliquée
  (purement additive) : tables `banque_regles_justificatif` (20 règles
  génériques, 2 automatiques : frais inscrits par la banque) et
  `banque_justificatif_decisions` ; policy restrictive seule, aucun droit
  navigateur. Migration `20261202123929_banque_justificatif_ecriture_admin`
  NON appliquée (lecture + écriture admin via `is_admin()`, chacun signe en son
  nom). À appliquer AVANT la fusion.
- Débits réels (1 127, du 01/01 au 01/12/2026 ; requête SQL reproduisant les
  règles) : à justifier 1 046 → 762 (388 143 €) ; justificatif Qonto 81 → 81 ;
  sans justificatif automatique 0 → 47 (virements internes prouvés par IBAN
  40, frais bancaires 7) ; à confirmer 0 → 237 (salaires 111, caisses BTP 31,
  emprunt 24, commissions carte 27, DGFIP 17, URSSAF 14, interne probable 7,
  retraite 5, prévoyance 1).
- Refonte visuelle sur le modèle d'Encours fournisseurs, BL en attente et
  États financiers : cartes de comptes, 5 indicateurs, onglets par état,
  tableau avec actions Confirmer / Refuser / « Pas de justificatif attendu ».
- Mise en ligne : #373 fusionnée (25/25 verts), déploiement de production en
  succès. État réel au 02/12 13 h 43 : 4 débits depuis le 01/12/2026 (2 à
  justifier, 2 frais Qonto automatiques), le reste « avant le suivi » ;
  synchro toutes les 15 min sans erreur sur les 6 comptes. Affichage à
  confirmer par François.
- Suite : tâche 6 (factures hors chantier).

### Tâche 6 — Factures de frais généraux (en ligne le 02/12/2026, #374)
- Migration additive `20261202125521_factures_frais_generaux` (appliquée sans
  demander, mode projet) : `factures.nature` (chantier par défaut, 16
  factures existantes) et `factures.categorie_fg` (liste fermée de 14) ;
  déclencheurs (non SECURITY DEFINER) qui refusent BL, frais, coût chantier ou
  avoir sur une facture FG. Aucune table, policy ni droit nouveau. Essai en
  transaction annulée avant. Retour arrière :
  `sql/202612_factures_frais_generaux_rollback.sql`.
- Écran : page « Rapprochement factures » (admin seulement en base + auto-grant),
  onglets « Factures de chantier » (inchangé) / « Frais généraux » ; choix au
  début d'une nouvelle facture ; lecture automatique réutilisée ; liste par
  mois avec totaux par catégorie et filtres.
- Coûts chantier : tableau avant / après sur les 34 vrais chantiers (service
  `donneesFinanceChantiers` + `chantierFinance`) : **identiques au centime**
  (ex. FOURMOND 001 8 487,23 / 8 487,23 ; TOM & CAMILLE R+1 8 589,18 /
  8 589,18 ; DÉPOT 5 782,27 / 5 782,27). Tableau complet dans le compte rendu
  de la session du 02/12.
- Contrôles verts (Invest T17 relancé après une coupure réseau npm, sans
  correction), fusionnée, déploiement de production en succès.
- Preuve à faire par François : saisir une vraie facture de frais généraux.
- Suite : tâche 7 (tickets de caisse).

### Tâche 7 — Tickets de caisse (en ligne le 02/12/2026, #375)
- Ticket de chantier = ticket de la Saisie commande (table `commandes`,
  doc_type ticket, mêmes règles, même lecture `analyse-commande`) : un seul
  circuit, même coût. Ticket de frais généraux = facture `nature =
  frais_generaux`, `type_document = ticket`, validé directement ; jamais dans
  l'encours, le rapprochement ni un coût chantier.
- Commerçant inconnu : nom gardé tel quel, aucun fournisseur créé. Photos dans
  les buckets existants. TTC obligatoire ; valeur illisible signalée, jamais 0.
- Migration additive `20261202134041_tickets_caisse` (`commandes.montant_ttc`,
  `commandes.montant_tva`, contrainte ticket ⇒ frais généraux dans `factures`) ;
  essai en transaction annulée ; policies inchangées. `analyse-commande`
  redéployée (version 30 : renvoie aussi TTC et TVA).
- Écran : Rapprochement factures → onglet « Tickets de caisse » (admin
  seulement, vérifié en base + auto-grant).
- Coûts chantier : 34 chantiers identiques au centime avant / après
  (empreinte des 1 973 lignes de coût identique).
- Contrôles 28/28 verts, fusionnée, déploiement de production en succès.
- Preuve à faire par François : un vrai ticket photographié.
- Suite : tâche 8 (liaison mouvement ↔ factures / tickets).

### Tâche 8 — Liaison mouvement ↔ factures / tickets (en ligne le 02/12/2026, #376)
- Migration A `20261202141333_banque_liens_justificatifs` (appliquée) : table
  `banque_liens_justificatifs` (mouvement par identifiant Qonto ; facture OU
  ticket de la Saisie commande, clés étrangères ; montant affecté > 0 ; écart
  accepté avec motif obligatoire ; pas de double lien) + déclencheur de
  contrôle non SECURITY DEFINER (débit seulement, pas d'avoir, total lié ≤
  débit). Fermée au navigateur.
- Migration B `20261202141531_banque_liens_ecriture_admin` (NON appliquée) :
  lecture / ajout / suppression pour les admins actifs (`is_admin()`),
  modification limitée à l'écart, au motif, à l'auteur et à la date ; chacun
  signe en son nom.
- Page Banque : bouton « Lier une facture / un ticket… », pièces liées,
  « Délier », écart accepté avec motif, recherche (fournisseur, n°, montant,
  type) ; onglets « Justifiés » / « Partiellement justifiés ». Rapprochement
  factures : chaque pièce affiche « Payée le … (compte) » ou « Non liée ».
- Saisie commande : champ « TTC payé » pour les tickets (coût chantier
  inchangé, toujours en HT). Les 127 tickets de chantier existants
  s'afficheront « TTC inconnu ».
- Coûts chantier : 34 chantiers identiques avant / après la migration A
  (LAMARTINE 60,43 ; FOURMOND 001 8 487,23 ; DÉPOT 5 782,27…).
- Mise en ligne : migration B appliquée après accord, #376 fusionnée (25/25
  verts), déploiement de production en succès. Preuve à faire par François :
  une vraie liaison sur un débit de décembre.
- Suite : tâche 9 (propositions automatiques de liaison).

### Tâche 9 — Propositions de liaison (en ligne le 02/12/2026, #377)
- Module pur `banquePropositions.mjs` (réutilise `banqueLiaison.mjs` et les
  autres noms des fournisseurs) : montant au centime (ou somme de 2–3 pièces
  du même fournisseur), date −5 / +60 j, fournisseur dans le libellé, n° dans
  la référence ; paiement à l'échéance ± 3 j compté « probable » (effets
  domiciliés) ; niveaux sûr / probable / possible ; plusieurs pièces aussi
  probables toutes affichées ; jamais de liaison automatique.
- Migration `20261202142530_banque_propositions_ignorees` appliquée
  (additive, fermée). Migration `20261202150050_banque_propositions_ecriture_admin`
  NON appliquée (lecture / ajout / suppression admin via `is_admin()`).
- Mesure réelle (requête reproduisant les règles ; pas une justesse confirmée
  par un humain) : depuis le 01/12, 0 débit sur 4 avec proposition (aucune
  pièce saisie après le 10/11). Sur l'année, à titre indicatif : 134 débits
  sur 1 123 (0 sûr, 4 probables vérifiés cohérents à la main, 130 possibles,
  surtout d'anciens tickets sans TTC).
- Mise en ligne : #377 fusionnée (25/25 verts), déploiement de production en
  succès.
- Suite : tâche 10 (justificatifs déjà déposés dans Qonto).

### Tâche 10 — Voir les justificatifs déposés dans Qonto (en ligne le 02/12/2026, #378)
- Fonction `qonto-justificatif` (version 1, jeton vérifié, admins actifs
  seulement) : ne sert que les pièces enregistrées sur le mouvement demandé,
  lit la pièce chez Qonto (lecture seule) et renvoie un lien temporaire ;
  rien n'est enregistré. Appel sans jeton refusé (401, testé).
- Page Banque : bouton « Voir le justificatif (Qonto) », « Lien expiré » /
  « Recharger », erreur affichée telle quelle. Fenêtre de liaison : mention
  « déjà un justificatif dans Qonto ».
- Aucune migration, policy, page ni rôle. 25/25 verts, déploiement de
  production en succès.
- Incertitude : forme exacte de la réponse Qonto non confirmée (documentation
  inaccessible) ; preuve à faire par François sur un des 82 mouvements.
- Suite : tâche 11 (facture payée, encours des factures de chantier).

### Tâche 11 — Factures payées par la banque (en ligne le 02/12/2026, #379)
- Statut calculé dans un seul module pur `facturesPayees.mjs` (aucune
  colonne ajoutée) : payée le … (compte) / payée en partie, reste … / non
  payée / payée (montant de référence inconnu). Même phrase dans
  Rapprochement factures et sur la page Banque.
- Encours fournisseurs (même service pour la page, le bloc du jour, le PDF,
  le mail du vendredi) : facture de chantier payée en entier → sort du « à
  payer » ; en partie → reste dû (HT au prorata) ; sans TTC → reste en entier.
  Frais généraux toujours exclus. Lecture bancaire en échec → encours non
  affiché, mail non envoyé.
- Encours avant / après sur les vraies données (0 lien en base) : identique —
  REXEL 14 839,36 ; ZOLPAN 2 515,74 ; Partedis 1 674,57 ; YESSS ELECTRIQUE
  447,64 ; WURTH 373,06 ; total 19 850,37 ; décembre 1 766,11. Coûts chantier
  identiques (34 chantiers).
- 24/24 verts après 2 corrections (garde de la tâche 8 resserré aux coûts
  chantier ; test trop large), fusionnée, déploiement de production en succès.
  Aucune migration ni fonction Edge.

### Tâche 11b — Paiements antérieurs au suivi bancaire (en ligne le 02/12/2026, #380)
- Pièce sans lien datée d'avant le début du suivi (réglage de la page Banque,
  pas de date en dur) : « Paiement antérieur au suivi bancaire (01/12/2026) —
  non vérifié », en gris ; date illisible → « Statut de paiement
  indisponible », jamais « Non payée ».
- Pièces réelles concernées : 142 (16 factures de chantier, 126 tickets de
  chantier).
- Encours identique (total 19 850,37 ; décembre 1 766,11) ; coûts chantier
  identiques. 23/23 verts, fusionnée, déploiement de production en succès.
- Suite : tâche 12 (frais généraux réels par mois et catégorie).

### Tâche 12 — Frais généraux réels + comptes clôturés masqués (en ligne le 02/12/2026, #381)
- États financiers, onglet « Frais généraux » : tableau « Frais généraux réels
  enregistrés » par mois et catégorie (factures FG, tickets FG, frais de
  factures fournisseurs classés FG), pièces validées seulement, HT ; pièces à
  valider, sans HT ou sans date signalées, jamais comptées 0 ; mois vide =
  « aucune pièce enregistrée ». Total saisi à la main affiché à côté, sans
  calcul d'écart. Module existant `fraisGenerauxFactures.mjs` étendu ; ancien
  bloc intégré, mêmes chiffres (9,90 / 9,90 / 15,44 € ; total 35,24 €).
- Total saisi à la main, taux FG du chiffrage, marges : inchangés. Accès à
  l'onglet inchangé (admin, comptable, super_admin).
- Page Banque : 3 comptes clôturés masqués (cartes, filtre, liste,
  indicateurs, propositions), mention visible ; classement inchangé.
- 23/23 verts après 1 correction, fusionnée, déploiement de production en
  succès. Aucune migration.

## Synthèse finale du projet (02/12/2026)

**Ce qui a changé**
- Direction (admins) : la page « Banque » montre les comptes Qonto et le
  compte Crédit Agricole (relié à Qonto), mis à jour toutes les 15 minutes
  (bouton « Synchroniser maintenant »). Chaque sortie d'argent depuis le
  01/12/2026 porte un état : à justifier, justifiée, partiellement justifiée,
  rien à fournir (virements internes, frais bancaires automatiques ; salaires,
  URSSAF, impôts, emprunt… proposés à confirmer), justificatif dans Qonto
  (consultable). Une dépense se lie à ses factures et tickets, avec
  propositions automatiques à confirmer d'un clic.
- Toutes les factures de l'entreprise : factures de frais généraux (14
  catégories) et tickets de caisse photographiés (chantier ou frais généraux)
  dans Rapprochement factures (admins).
- Factures « payées » par la banque ; l'encours fournisseurs (chantiers
  seulement) retire ce qui est payé. Frais généraux réels par mois et
  catégorie dans les États financiers.
- Conducteurs et ouvriers : rien ne change (tout est réservé aux admins).

**Chiffres avant / après** : coûts des 34 chantiers identiques à chaque étape ;
encours fournisseurs identique (19 850,37 € ; 0 liaison bancaire à ce jour) ;
1 338 mouvements importés du 01/01 au 01/12/2026, aucun doublon ; au
02/12 : 2 dépenses de décembre à justifier (1 348,18 €).

**Points en suspens**
- À tester par François : saisie d'une facture de frais généraux, d'un
  ticket photographié, d'une liaison ; ouverture d'un justificatif Qonto
  (forme exacte de la réponse Qonto non confirmée).
- Total des frais généraux saisi à la main : HT ou TTC ?
- La date de début du suivi (01/12/2026) est modifiable par tout utilisateur
  bureau (règle commune des réglages) ; la réserver aux admins serait un
  changement de droits.
- Synchronisation instantanée (webhooks Qonto) : semble demander une
  application partenaire OAuth ; non faite.
- Le cron de synchro réutilise le secret du cron ProGBat.
- Encaissements clients : hors périmètre (« plus tard »).

**Entrées ajoutées dans `src/Renovation/journalMaj.js`** : connexion Qonto ;
mouvements Qonto et Crédit Agricole dans l'application ; page Banque ;
mouvements sans facture attendue + page plus lisible ; factures hors chantier
en frais généraux ; tickets de caisse ; lier un paiement à ses factures et
tickets ; propositions automatiques ; justificatifs Qonto ; factures payées
par la banque ; frais généraux réels par mois et catégorie.
