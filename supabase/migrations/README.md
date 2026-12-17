# Migrations Supabase

Ce dossier reflète **exactement** l'historique des migrations de la base de
production (`supabase_migrations.schema_migrations`). Aligné le 22/09/2026.

- **28 fichiers `.sql`**, dont **27** correspondent chacun à une migration
  réellement appliquée : même numéro de version, même nom (vérifié en base par
  Cowork le 26/09/2026, puis le 28/09/2026 pour la 27e).
- **Le 28e n'est pas appliqué** :
  `20260829210000_planning_replanning_apply_rpc_v1.sql` (chantier 05), la RPC
  `apply_planning_replanning_v1`. Cette fonction **n'existe pas en base**, et
  c'est voulu — l'écriture du planning replanifié est une décision séparée, à
  prendre explicitement. Ce fichier **sera renommé avant tout déploiement**, à
  l'étape 3. C'est le **seul** fichier dont la version n'est pas enregistrée en
  base.

20260924130000 appliquée par Cowork le 24/09/2026, contenu identique au fichier.

**Mise à jour du 30/09/2026 : 31 fichiers.** 30 sont appliqués (dont les trois
ci-dessous) ; 1 ne l'est pas : celui du chantier 05 (plus haut). La migration
de la PR #46 (20260930170000) a été appliquée le 01/10/2026 (voir plus bas).

`20260930190000_invest_dossiers_tranche1.sql` **appliquée le 30/09/2026**
(Chantier 1.1 Tranche 1 : Dossier Invest), seule (`supabase db query --linked -f …`
puis `migration repair`), jamais par `db push` ; la reprise des données est un
script séparé : `docs/project/DOSSIER-INVEST-TRANCHE1.md`.

`20260930150000_utilisateurs_champs_sensibles.sql` **appliquée le 30/09/2026**
: protection des champs sensibles de `utilisateurs` (chantier 1.0, sécurité).
Retour arrière : `sql/202609_utilisateurs_champs_sensibles_rollback.sql`.

`20260930210000_invest_dossiers_tranche2a.sql` — **appliquée en production le
30/09/2026** (Chantier 1.1 Tranche 2a : pilotage du Dossier Invest dans le CRM). Additive et courte : heure réelle du journal et numéro d'ordre
technique (colonne `ordre`, IDENTITY), libellé « balle
personne », événement « reprise confirmée », enchaînements de statut d'étape
contrôlés, motifs obligatoires (« non applicable », réouverture). S'applique
seule, jamais par `db push` : `docs/project/DOSSIER-INVEST-TRANCHE2A.md`.
Retour arrière non destructif : `sql/202609_invest_dossiers_tranche2a_rollback.sql`.

`20260930230000_invest_situation_patrimoniale_2c.sql` — **appliquée en
production le 30/09/2026** (Chantier 1.1 Tranche 2c : foyer et situation
patrimoniale). Additive : 5 tables rattachées au client (personnes, postes
financiers, engagements, actifs patrimoniaux, structures), types d'événements
`collecte_*`. Aucune reprise. S'applique seule, jamais par `db push` :
`docs/project/DOSSIER-INVEST-TRANCHE2C.md`. Retour arrière (destructif pour les
données 2c) : `sql/202609_invest_situation_patrimoniale_2c_rollback.sql`.

`20260930235000_invest_questionnaire_2d.sql` — **appliquée en production le
30/09/2026** (Chantier 1.1 Tranche 2d : questionnaire « Projet & situation »). Additive : colonnes questionnaire_* de invest_dossiers, types
d'événements questionnaire_*, deux compléments aux fonctions 2c. Aucune
reprise. S'applique seule, avant le front, jamais par `db push` :
`docs/project/DOSSIER-INVEST-TRANCHE2D.md`.

`20260930235500_invest_questionnaire_2d1_catalogue.sql` — **appliquée en
production le 30/09/2026** (mini-correctif 2d.1) : refuse une réponse dont la clé n'existe pas dans le
catalogue de la version du questionnaire. La liste des clés
(`invest_questionnaire_cles`) est générée par
`scripts/generer-questionnaire-cles-sql.mjs` depuis `questionnaireDossier.mjs`.
Aucune donnée modifiée. S'applique seule, jamais par `db push`.

`20261001100000_invest_missions_offres.sql` — **NON appliquée** (Invest V2,
chantier 9 : Missions Offre 2 / Offre 3). Additive : colonnes `restitution_le`,
`cadrage_statut`, `cadrage_le` de invest_dossiers (réservées à l'Offre 3),
types d'événements `offre_change`, `restitution_change`, `cadrage_change`,
journal du forfait et de la lettre de mission rédigé en français. Aucune donnée
modifiée. S'applique seule, AVANT le front, jamais par `db push` :
`docs/project/MISSIONS-OFFRES-V2.md`. Retour arrière :
`sql/202610_invest_missions_offres_rollback.sql`.

`20261001130000_invest_prospects_fermeture.sql` — **appliquée en production
le 01/10/2026 à 10:12 UTC** (chantier
22, sécurité) : ferme `invest_prospects` aux non-connectés (avant : lecture,
création, modification et suppression avec la clé publique). Aucune donnée
modifiée ; les leads Fluidify passent par la clé service_role. S'applique
seule, jamais par `db push`. Retour arrière (rouvre la table) :
`sql/202610_invest_prospects_fermeture_rollback.sql`.

`20261001150000_profero_collaborateurs_seulement.sql` — **appliquée en
production le 01/10/2026 à 10:57:19 UTC** (une première application à 10:46:55
avait été retirée par précaution à 10:48:47, sans écart constaté) (chantier 22, étape 3a, TRANSVERSE) : policy restrictive « réservé aux
collaborateurs » sur les 101 tables de public et storage.objects. Aucune policy
métier modifiée, aucune donnée. S'applique seule, jamais par `db push` :
`docs/project/SECURITE-3A-COLLABORATEURS-SEULEMENT.md`. Retour arrière :
`sql/202610_profero_collaborateurs_seulement_rollback.sql`.

**`20260930170000_acces_profero_hook_sessions.sql` — appliquée en production
le 01/10/2026, hook ACTIVÉ le 01/10/2026 vers 10:30 UTC** (préparée le
30/09/2026) : hook d'accès Profero et suppression des sessions à
la désactivation. S'applique seule (`supabase db query --linked -f …` puis
`supabase migration repair --status applied 20260930170000 --linked`), jamais
par `db push`. Le hook s'active ENSUITE à la main :
`docs/project/HOOK-ACCES-PROFERO.md`.

20260928191112 appliquée le 28/09/2026 depuis une autre session : règle
d'accès de `materiaux_bibliotheque` à effet identique, évaluée une fois par
requête (2,5 s → 17 ms). Le fichier, d'abord préparé sous
`20260928190000_materiaux_bibliotheque_rls_une_verification.sql`, a été renommé
au numéro et au nom enregistrés en base (règle 3), et reprend le SQL enregistré
mot pour mot (drop + create au lieu d'alter : même règle).

## Pourquoi cet alignement

Avant le 22/09/2026, les fichiers portaient des numéros que la base ne
connaissait pas : ils étaient écrits à la main, puis appliqués par un outil qui
leur attribuait un autre horodatage. La base comptait 24 migrations, le dépôt
17 fichiers, et **aucun numéro ne coïncidait**.

Rien n'était cassé — toutes les tables existaient bien. Mais un
`supabase db push` aurait cru que 15 migrations restaient à appliquer et aurait
tenté de les rejouer sur la production.

Deux anomalies ont été corrigées au passage :

- 6 migrations appliquées n'avaient aucun fichier ; elles ont été réécrites
  depuis le SQL conservé en base.
- `progbat_library_category_dispatch` avait été passée **à la main dans
  l'éditeur SQL** : ses 2 tables, 4 index et 2 déclencheurs existaient en
  production sans qu'aucune migration ne les déclare. Elle a été inscrite comme
  appliquée (écriture de comptabilité uniquement, aucun changement de schéma).

`20261014073919_notes_ouvriers.sql` — **appliquée en production le
14/10/2026** (par Claude, via le connecteur Supabase ; le fichier a été renommé
au numéro attribué par la base ; seuls les commentaires d'en-tête diffèrent du
SQL enregistré). Notes des ouvriers : 3 tables (`notes_ouvriers`, réponses,
lectures), le bucket privé `notes-ouvriers`, la RPC `notes_destinataires`.
Additive, rejouable, s'applique seule (jamais par `db push`). Retour arrière : `sql/202610_notes_ouvriers_rollback.sql`.
Vérification : `node scripts/verif-notes-ouvriers.mjs`.

`20261021120000_multi_ouvrages_chiffrage.sql` — **appliquée en production le
21/10/2026** (accord de Loris ; le connecteur Supabase refusant l'écriture,
appliquée par la CLI liée : `supabase db query --linked -f …`, puis
`migration repair --status applied 20261021120000`). Multi-ouvrages du
chiffrage : table `profero_multi_ouvrages`, colonne
`profero_ouvrages_selectionnes.multi_ouvrage_id`, garde (même projet, même
zone), RPC `creer_multi_ouvrage`. Additive, rejouable, s'applique seule.
Retour arrière : `sql/202610_multi_ouvrages_chiffrage_rollback.sql`.
Vérification : `node scripts/verif-multi-ouvrages.mjs`.

Refonte du Bilan semaine, étape 1 — **trois migrations appliquées en
production le 24/10/2026** (accord de Loris), chacune par la CLI liée
(`supabase db query --linked -f …`, puis `migration repair --status applied`),
avant la fusion de sa demande de fusion. Toutes additives et rejouables.
- `20261024120000_nature_couts_achats_lots.sql` (1B) : colonne
  `commande_lignes.nature` (1 692 lignes « materiaux »), table
  `achats_lots_termines`.
- `20261024130000_journal_avancement.sql` (1C) : tables `avancement_journal` et
  `avancement_journal_controles`, déclencheur sur `phasages`, fonctions
  d'enregistrement du phasage avec contexte du journal (corps comparé à la
  production avant application : identique hors contexte). Initialisation :
  3 151 lignes « initial ». Reconstitution du passé appliquée ensuite, à part,
  après simulation : 4 796 lignes « reconstitution » (45 chantiers, du
  12/05/2026 au 24/10/2026). Retour arrière :
  `sql/202610_journal_avancement_rollback.sql`.
- `20261024140000_releves_journaliers.sql` (1D) : table
  `chantier_releves_journaliers`.
- `20261024160000_releves_trois_marges.sql` (refonte des marges, étape 2) :
  colonnes des trois marges sur `chantier_releves_journaliers`
  (production_cumulee, marge_avancement, materiaux_imputes,
  materiaux_en_avance, marge_probable, budget_restant, heures_sans_lot,
  pct_sans_lot, chantier_repris). Purement additive, appliquée le 24/10/2026
  par la CLI liée avant la fusion.
- `20261024170000_releves_couts_par_nature.sql` (refonte du Bilan, étape
  3.4) : colonne `couts_par_nature` (jsonb) sur
  `chantier_releves_journaliers`. Purement additive, appliquée le 24/10/2026
  par la CLI liée avant la fusion.
- `20261024180000_bilans_exports.sql` (refonte du Bilan, étape 3.5) : table
  `bilans_exports` (bilans figés), règles bureau + « réservé aux
  collaborateurs » (accord de Loris du 24/10/2026). **NON appliquée** :
  à appliquer avant la fusion de 3.5.
- `20261025090000_cr3_parcours_ouvrier.sql` (refonte des comptes rendus,
  CR-3) : `ouvrier_mes_phases` et `ouvrier_taches_actives` = corps de
  production + ajouts seulement (noms personnalisés, pièces, lots) ; nouvelle
  fonction lecture seule `ouvrier_journee_cr` (journée prévue, déclarations
  du jour des collègues, réglage du parcours), droits authenticated seulement.
  Accord de Loris du 24/10/2026. Appliquée le 25/10/2026 par la CLI liée
  avant la fusion, enregistrée par `migration repair`.
- `20261025120000_cr4_dictee_photo_fin.sql` (refonte des comptes rendus,
  CR-4) : deux colonnes facultatives sur `rapports` — `dictee` (texte dicté
  d'origine + remarque reformulée) et `photos_fin_journee`. Purement
  additive, aucun droit modifié. Appliquée le 25/10/2026 par la CLI liée
  avant la fusion, enregistrée par `migration repair`.
- `20261029120000_ouvrier_mes_phases_base_heures.sql` (base d'heures unique,
  29/10/2026) : `ouvrier_mes_phases` = corps de production du 29/10 + deux
  ajouts (somme des % des tâches d'origine devis par ouvrage ; heures prévues
  de chaque tâche = part de l'ouvrage, comme `heuresPrevuesTache` du bureau).
  Aucun champ nouveau, jamais de % ni de montant renvoyés, mêmes droits.
  Accord de Loris du 29/10/2026. Appliquée par la CLI liée avant la fusion,
  enregistrée par `migration repair`.
- `20261106120000_ouvrier_mes_phases_pieces_consignes.sql` (projet « Préparer
  le chantier », tâche 4, 06/11/2026) : `ouvrier_mes_phases` = corps de
  production du 06/11 + ajouts seulement (`mur` et `quantite_part` par tâche ;
  `consigne`, `consignes_murs` [{mur, texte}] et `photos` par pièce ;
  `ouvrages_logement`). Jamais de % ni de montant, mêmes contrôles d'accès,
  mêmes droits (ré-énoncés). Accord de Loris du 06/11/2026. **Appliquée** le 06/11/2026
  (migration `ouvrier_mes_phases_pieces_consignes`), droits vérifiés identiques.

## Règles

1. **Ne jamais exécuter de SQL directement dans l'éditeur Supabase.** Toute
   modification de schéma passe par un fichier de ce dossier. C'est ce qui a
   produit la seule anomalie invisible du lot.
2. **Ne jamais lancer `supabase db push` sans vérifier la liste ci-dessus** :
   il déploierait la migration en attente du chantier 05.
3. Après avoir appliqué une migration, **vérifier que le fichier porte bien le
   numéro enregistré en base**. Si l'outil en attribue un autre, renommer le
   fichier pour qu'il corresponde.
4. Aucun workflow CI ni Vercel n'exécute de migration : le déploiement est
   toujours un geste manuel et délibéré.

## Contenu des fichiers

Les fichiers repris du dépôt contiennent le SQL appliqué **plus les commentaires
d'explication** qui les accompagnaient — ils sont donc un peu plus longs que ce
que la base a enregistré, sans différence d'effet. Ceux qui ont été reconstitués
depuis la base reprennent son SQL mot pour mot.

`20261106045027_refonte_operations_lot1.sql` **appliquée le 06/11/2026**
(Refonte Opérations, lot 1 : tables `operations` et `chantiers`, reprise des
blocs `planning_config`, synchronisation dans les deux sens), après essai dans
une transaction annulée. Re-synchronisation idempotente :
`select public.refonte_resynchroniser_depuis_config();`. Retour arrière :
`sql/202611_refonte_operations_lot1_rollback.sql`.

`20261109165323_rls_bureau_role_verifie_une_fois.sql` **appliquée le 09/11/2026**
(accord de Loris) : les 71 règles « réservé au bureau » de 60 tables vérifient
le rôle une fois par requête au lieu d'une fois par ligne. Mêmes droits
(vérifié : 60 tables × 5 rôles, 0 différence), après essai dans une transaction
annulée. Retour arrière : `sql/202611_rls_bureau_role_verifie_une_fois_rollback.sql`.

`20261125093119_plans_v2.sql` puis `20261125093401_plans_v2_retrait.sql`
**appliquées le 25/11/2026** (projet « nouvel éditeur de plans », annulé par
Loris le jour même) : la première crée la table `plans_v2`, la seconde la
retire, vide (0 ligne), après essai dans une transaction annulée. Les deux
restent ici parce que la base les a enregistrées toutes les deux ; la table
n'existe plus. Le script et le retour arrière cités dans les commentaires de
la première n'ont jamais été mis en ligne. Détail :
`docs/projets/editeur-plans.md`, « Arrêt du projet ».

`20261125121322_securite_fiches_chantier.sql` **appliquée le 25/11/2026**
(projet « fiche de préparation sécurité chantier », tâche 1, accord de
François) : 5 tables `securite_`, 2 vues, immuabilité des versions et
signatures, buckets privés `securite-confidentiel` et `securite-preuves`
ajoutés au verrou `profero_collaborateurs_seulement`. Appliquée par
`apply_migration` (version enregistrée 20261125121322 ; le fichier, préparé
sous 20261125114305, a été renommé pour correspondre). Essayée avant dans des
transactions annulées. Détail : `docs/projets/fiche-securite-chantier.md`.

`20261202101044_qonto_connexion.sql` — **appliquée le 02/12/2026** (projet « Banque
connectée et toutes les factures », tâche 1) : table `qonto_connexion` (une
ligne : identifiant et clé de l'API Qonto), fermée au navigateur (aucune
policy permissive, droits d'anon et authenticated retirés) + policy
`profero_collaborateurs_seulement`. Lue uniquement par la fonction Edge
`qonto-connexion` (clé service role, administrateurs actifs). Purement
additive, aucun SECURITY DEFINER. Touche aux droits d'accès : appliquée après
accord de François. Retour arrière : `sql/202612_qonto_connexion_rollback.sql`.

`20261202102230_banque_comptes_transactions.sql` — **appliquée le 02/12/2026**
(projet « Banque connectée et toutes les factures », tâches 2+3, mode projet,
migration purement additive) : tables `comptes_bancaires`,
`transactions_bancaires` (identifiant Qonto unique, montant signé en euros,
réponse Qonto brute conservée) et `qonto_synchro_verrou` (une ligne : un seul
passage de synchronisation à la fois), 2 index (compte + date). Fermées au
navigateur (aucune policy permissive, droits d'anon et authenticated retirés)
+ policy `profero_collaborateurs_seulement`. Aucun SECURITY DEFINER. Écrites
uniquement par la fonction Edge `qonto-synchro` (clé service role).
Vérifié avant : aucun des objets n'existait ; après : migration enregistrée,
RLS active, seule policy = la restrictive, aucun droit anon/authenticated.
Fichier préparé sous 20261202150000, renommé pour correspondre à la version
enregistrée. Retour arrière : `sql/202612_banque_comptes_transactions_rollback.sql`.

`20261202103201_qonto_synchro_planifiee.sql` — **appliquée le 02/12/2026**
(même projet) : uniquement la planification pg_cron `qonto-synchro`, toutes
les 15 minutes, même mécanisme que `progbat-devis-statut` (pg_net + secret
Vault `progbat_billing_cron_secret`). Aucune table, policy, fonction ni droit.
Fichier préparé sous 20261202160000, renommé pour correspondre.

`20261202110056_banque_lecture_admin.sql` — **appliquée le 02/12/2026** (projet
« Banque connectée et toutes les factures », tâche 4) : lecture seule de
`comptes_bancaires` et `transactions_bancaires` pour les admins actifs
(`is_admin()` existante) ; aucune écriture depuis le navigateur. Appliquée
après accord de François. Retour arrière : `sql/202612_banque_lecture_admin_rollback.sql`.

`20261202110931_banque_justificatif_regles_decisions.sql` — **appliquée le
02/12/2026** (projet « Banque connectée et toutes les factures », tâche 5,
mode projet, migration purement additive) : tables `banque_regles_justificatif`
(règles « pas de justificatif attendu », modifiables, 20 règles génériques
initiales : 2 automatiques pour les frais posés par la banque, 18 propositions)
et `banque_justificatif_decisions` (décision humaine par mouvement, rattachée à
l'identifiant Qonto, à part de `transactions_bancaires` que la synchro
réécrit). Fermées au navigateur + policy `profero_collaborateurs_seulement`.
Aucun SECURITY DEFINER. Vérifié avant : aucun des objets n'existait ; après :
migration enregistrée, RLS active, seule policy = la restrictive, aucun droit
anon/authenticated. Fichier préparé sous 20261202170000, renommé pour
correspondre. Retour arrière : `sql/202612_banque_justificatif_regles_decisions_rollback.sql`.

`20261202123929_banque_justificatif_ecriture_admin.sql` — **appliquée le 02/12/2026 (accord de François)**
(même projet, tâche 5 ; droits d'accès = accord de François requis) : lecture
et écriture des règles et des décisions pour les admins actifs (`is_admin()`
existante, `decide_par` = utilisateur connecté). Les mouvements et comptes
restent en lecture seule. Retour arrière :
`sql/202612_banque_justificatif_ecriture_admin_rollback.sql`.

`20261202113811_banque_commission_carte_automatique.sql` — **appliquée le
02/12/2026** (projet « Banque connectée et toutes les factures », tâche 5,
mode projet, réécriture d'une donnée) : la règle « FRAIS CARTE A L ETRANGER »
de `banque_regles_justificatif` passe de « proposition » à « automatique »
(décision de François du 02/12/2026). Compte d'abord la ligne visée et
s'arrête si ce n'est pas exactement une. Vérifié avant : 1 ligne visée, essai
dans une transaction annulée ; après : 1 ligne mise à jour, 3 règles
automatiques sur 20. Sauvegarde : `sauvegarde_20261202_banque_regle_commission_carte`
(1 ligne ; RLS + seule policy `profero_collaborateurs_seulement`, aucun droit
anon/authenticated). Retour arrière : dans l'en-tête du fichier. Fichier
préparé sous 20261202190000, renommé pour correspondre.

`20261202113819_banque_debut_suivi_justificatifs.sql` — **appliquée le
02/12/2026** (même projet, tâche 5, purement additive) : une ligne de réglage
`planning_config` `banque_debut_suivi_justificatifs` = `"2026-12-01"`
(justificatifs exigés à partir du 01/12/2026 ; les débits antérieurs
s'affichent « avant le suivi »). `on conflict do nothing` ; aucune table,
policy ni fonction ; la lecture par les admins passe par la policy existante
de `planning_config` (bureau). Vérifié avant : clé absente ; après : migration
enregistrée, valeur lue. Fichier préparé sous 20261202190100, renommé.

`20261202125521_factures_frais_generaux.sql` — **appliquée le 02/12/2026**
(projet « Banque connectée et toutes les factures », tâche 6, mode projet,
purement additive) : colonnes `factures.nature` (`chantier` par défaut —
valeur des 16 factures existantes — ou `frais_generaux`) et
`factures.categorie_fg` (liste fermée : loyer, assurance, téléphone /
internet, carburant, logiciel / abonnement, banque, honoraires, véhicule,
énergie, fournitures de bureau, formation, publicité, outillage, autre ;
obligatoire pour les frais généraux, vide sinon), index (nature, date), et
déclencheurs (fonctions NON SECURITY DEFINER) qui refusent toute liaison BL,
tout frais, tout coût chantier et toute imputation d'avoir sur une facture de
frais généraux, et le passage en frais généraux d'une facture déjà liée.
Aucune table, policy ni droit nouveaux : les colonnes suivent les policies de
`factures`. Vérifié avant : objets absents, essai complet dans une
transaction annulée (16/16 factures « chantier », 4 refus attendus) ; après :
migration enregistrée, 5 déclencheurs, policies de `factures` inchangées.
Fichier préparé sous 20261202200000, renommé pour correspondre. Retour
arrière : `sql/202612_factures_frais_generaux_rollback.sql`.

`20261202134041_tickets_caisse.sql` — **appliquée le 02/12/2026** (projet
« Banque connectée et toutes les factures », tâche 7, mode projet, purement
additive) : colonnes `commandes.montant_ttc` et `commandes.montant_tva`
(totaux lus sur un ticket de chantier, vides si illisibles, jamais 0 ; le coût
chantier ne les lit pas) et contrainte `factures_ticket_frais_generaux_check`
(un document `factures` de type « ticket » est toujours de nature
`frais_generaux` ; un ticket de chantier va dans `commandes`). Aucune table,
policy, fonction ni droit nouveaux. Vérifié avant : objets absents, essai
complet dans une transaction annulée (506 commandes / 16 factures inchangées,
ticket de frais généraux accepté, ticket « chantier » dans `factures`
refusé) ; après : migration enregistrée, 2 colonnes, contrainte posée,
policies de `commandes` et `factures` inchangées (4), empreinte des lignes de
coût identique. Fichier préparé sous 20261202210000, renommé pour
correspondre. Retour arrière : `sql/202612_tickets_caisse_rollback.sql`.
Fonction `analyse-commande` redéployée (version 30) : la lecture renvoie aussi
`montant_ttc` et `montant_tva`, recopiés tels qu'imprimés.

`20261202141333_banque_liens_justificatifs.sql` — **appliquée le 02/12/2026** (projet
« Banque connectée et toutes les factures », tâche 8, purement additive ;
version provisoire, à renommer à la version enregistrée lors de
l'application) : table `banque_liens_justificatifs` (débit désigné par son
identifiant Qonto, pièce = facture OU ticket de chantier par deux clés
étrangères et un contrôle « exactement une », montant affecté > 0, écart
accepté avec motif obligatoire, auteur et date), index uniques (jamais deux
fois la même pièce sur le même débit), déclencheur de contrôle NON SECURITY
DEFINER (débit seulement, pas d'avoir, commande = ticket, somme des liens ≤
montant du débit), RLS + seule policy `profero_collaborateurs_seulement`,
aucun droit anon/authenticated. Ne modifie aucune pièce ni aucun mouvement ;
clés étrangères en ON DELETE RESTRICT. Retour arrière :
`sql/202612_banque_liens_justificatifs_rollback.sql`.

`20261202141531_banque_liens_ecriture_admin.sql` — **appliquée le 02/12/2026 (accord de François), droits
d'accès : accord de François requis** (même projet, tâche 8) : lecture,
ajout, acceptation d'un écart (mise à jour limitée à `ecart_accepte`,
`motif_ecart`, `lie_par`, `lie_le`) et suppression des liens pour les admins
actifs (`is_admin()` existante, `lie_par` = utilisateur connecté). Aucune
fonction nouvelle ; mouvements, comptes, factures et commandes inchangés.
Retour arrière : `sql/202612_banque_liens_ecriture_admin_rollback.sql`.

`20261202142530_banque_propositions_ignorees.sql` — **appliquée le 02/12/2026** (projet
« Banque connectée et toutes les factures », tâche 9, purement additive ;
essai en transaction annulée avant) : table `banque_propositions_ignorees`
(« cette pièce n'est plus proposée pour ce débit » : identifiant Qonto du
débit, facture OU ticket de chantier, auteur, date ; jamais deux fois le même
couple ; clés étrangères en ON DELETE CASCADE), RLS + seule policy
`profero_collaborateurs_seulement`, aucun droit anon/authenticated, aucune
fonction. Table à part plutôt que `banque_justificatif_decisions` (une seule
décision par mouvement, qui change son classement). Retour arrière :
`sql/202612_banque_propositions_ignorees_rollback.sql`.

`20261202150050_banque_propositions_ecriture_admin.sql` — **appliquée le 02/12/2026 (accord de François), droits
d'accès : accord de François requis** (même projet, tâche 9) : lecture, ajout
et suppression des propositions ignorées pour les admins actifs
(`is_admin()` existante, `ignore_par` = utilisateur connecté), aucune
modification. Aucune fonction nouvelle ; aucune autre table. Version
provisoire, à renommer à la version enregistrée lors de l'application.
Retour arrière : `sql/202612_banque_propositions_ecriture_admin_rollback.sql`.

`20261209132742_division_batiments.sql` — **appliquée le 09/12/2026** (projet
« Division de bâtiments », page Plan v2, tâche 3 ; mode projet, migration
purement additive vérifiée ; droits « bureau oui, ouvriers non » accordés par
François). 20 tables `division_*` rattachées à `chantiers`, RLS +
`profero_collaborateurs_seulement` + `bureau_all`, ajout seul par déclencheur
sur 13 tables, 6 fonctions sans security definer. Fichier renommé à la version
enregistrée lors de l'application (numéro provisoire 20261209140000).
Retour arrière : `sql/202612_division_batiments_rollback.sql`.

`20261209144601_passerelles_clients_invest.sql` — appliquée le 09/12/2026
(projet « Passerelles Invest ↔ Rénovation », lot 1 ; accord de François du
09/12/2026, par Claude via le connecteur Supabase). Purement additive : colonne facultative `clients.invest_client_id`
(uuid, référence `invest_clients(id)` ON DELETE SET NULL) et son index. Aucune
table, aucune donnée, aucune policy, aucune fonction modifiée. Le front ne lit
ni n'écrit cette colonne tant que l'interrupteur des Réglages est coupé.
Vérifié avant : colonne et index absents. Vérifié après : version
20261209144601 enregistrée, colonne présente, 15 fiches clients, 0 liée.
Fichier renommé à la version enregistrée (numéro provisoire 20261209170000).
Retour arrière : `sql/202612_passerelles_clients_invest_rollback.sql`.

`20261209153404_passerelles_transmission_invest.sql` — appliquée le 09/12/2026
(projet « Passerelles Invest ↔ Rénovation », lot 2 : transmission
d'un bien à la Rénovation ; accord de François du 09/12/2026, par Claude via le
connecteur Supabase ; numéro provisoire 20261209180000, fichier renommé à la
version enregistrée). Purement
additive : cinq colonnes facultatives sur `operations` (`invest_bien_id`,
`invest_client_id` en référence ON DELETE SET NULL, `invest_transmis_le`,
`invest_transmis_par`, `invest_budget_transmis`), un index UNIQUE partiel
`operations_invest_bien_id_uniq` (une seule opération par bien), et les types
de notification P1 / P2 ajoutés aux contrôles de type de `notifications` et
`notifications_etat` (liste complète reprise de la base, seulement élargie).
Aucune table, aucune donnée, aucune policy, aucune fonction, aucun droit.
Vérifié en lecture le 09/12/2026 : colonnes et index absents ; contrôles de
type actuels = C1…D4, S1, S2 (+ test). Le front ne lit ni n'écrit ces colonnes
tant que l'interrupteur des Réglages est coupé, et affiche un message lisible
s'il est ouvert sans la migration.
Vérifié après : version 20261209153404 enregistrée, 5 colonnes et index
présents, 39 opérations, 0 liée, contrôle de type = liste précédente + P1, P2.
Edge Function send-push redéployée (version 9), fichiers relus identiques.
Retour arrière : `sql/202612_passerelles_transmission_invest_rollback.sql`.

`20261209163456_invest_notifications_destinataire.sql` — appliquée le 09/12/2026
(projet « Refonte Invest », tâche 10 ; appliquée par la session principale
pendant le lot 3 des Passerelles). Numéro d'origine 20261203120000, fichier
renommé à la version enregistrée. Purement additive : trois colonnes
facultatives sur `invest_action_notifications` (`destinataire_id`, `categorie`,
`cle_etat`), un index (destinataire_id, created_at) et un index UNIQUE partiel
(destinataire_id, cle_etat) là où cle_etat est renseignée. Aucune donnée
réécrite, aucune policy, aucune fonction, aucun droit. Vérifié après : version
20261209163456 enregistrée, 3 colonnes et 2 index présents, les 93 lignes
existantes inchangées. Un conflit sur l'index unique (erreur 23505) signifie
« déjà notifié » : la cloche et la tâche `passerelles_travaux` le traitent
comme tel, pas comme une erreur.

`20261212051647_chantiers_sous_traitance.sql` — **appliquée le 12/12/2026**
(projet « Chantiers sous-traités », tâche 1, mode projet, purement additive) :
colonnes `chantiers.mode_execution` (`interne` par défaut, ou `sous_traite`),
`sous_traitant_id` (→ `fournisseurs`), `montant_sous_traite_ht`,
`intervention_debut`, `intervention_fin` ; colonnes `fournisseurs.est_sous_traitant`
(faux par défaut), `regime_tva` (franchise, autoliquidation, normale), `siret`,
`contact`, `telephone` ; un index. Aucune table, policy, fonction ni droit.
Vérifié avant : colonnes, contraintes et index absents. Après : version
enregistrée, 88 chantiers sur 88 en `interne`, aucun fournisseur sous-traitant.
Fichier préparé sous 20261212090000, renommé pour correspondre.

`20261212065940_acces_sous_traitant.sql` — **appliquée le 12/12/2026**
(projet « Chantiers sous-traités », tâche 10, modification des droits
d'accès, **accord de François du 12/12/2026** : « oui à tout ») : table
`sous_traitant_comptes` (RLS, admin seulement, + `profero_collaborateurs_seulement`) ;
hook `acces_profero_hook` : branche sous-traitant, étiquette `client_invest`
(collaborateurs et clients Invest inchangés ; une identité dans deux
populations est refusée) ; fonctions SECURITY DEFINER `sous_traitant_moi`,
`sous_traitant_mes_chantiers`, `sous_traitant_chantier`, `sous_traitant_plan`,
`sous_traitant_saisir_avancement`, `sous_traitant_fournisseur_id` et le
déclencheur `sous_traitant_comptes_revoquer_sessions` (search_path vide,
contrôle d'identité en tête ; écritures limitées à `phasages.ouvrages` et
`auth.sessions` ; jamais `invest_dossier_etapes`). Vérifié avant : objets
absents, dépendances présentes (`_avancement_valeur`, `is_admin`,
`invest_portail_comptes`, `plans`), attributs du hook identiques ; preuve
d'isolement verte sur GitHub. Après : version enregistrée ; hook rejoué sur
les vrais comptes : 16 collaborateurs sur 16 et 2 clients Invest sur 2
reçoivent la même étiquette qu'avant ; faux jeton sous-traitant sans compte
(transaction annulée) : 0 chantier, 0 phasage, 0 fournisseur lus, fonctions
refusées (42501). Aucun compte sous-traitant créé. Retour arrière :
`sql/202612_acces_sous_traitant_rollback.sql`. Fichier préparé sous
20261212140000, renommé.

`20261212062423_miroir_chantiers_mode_execution.sql` — **appliquée le
12/12/2026** (projet « Chantiers sous-traités », tâche 6b, mode projet ; réécrit deux fonctions et la
copie planning_config « chantiers ») : la copie des chantiers tenue par la
base porte `mode_execution` quand il ne vaut pas `interne` (copie identique
pour les chantiers internes) ; `refonte_appliquer_chantiers` ne reprend
jamais `mode_execution` de la copie (ni dans `donnees`, ni dans la colonne).
Fonctions non SECURITY DEFINER, mêmes propriétaire, search_path et droits.
Sauvegarde : `sauvegarde_20261212_miroir_chantiers` (1 ligne). Essai en
transaction annulée : `sql/202612_miroir_chantiers_mode_execution_essai.sql`.
Retour arrière : `sql/202612_miroir_chantiers_mode_execution_rollback.sql`.
Vérification : `node scripts/verif-miroir-chantiers-mode-execution.mjs`.
Vérifié avant : corps identiques à la production hors ajout de
`mode_execution` ; essai annulé confirmé par François : sauvegarde 1 ligne
identique, copie, chantiers, opérations et autres réglages inchangés, droits
des fonctions identiques, PROD'HOMME simulé sous-traité seul porteur de la
clé, resynchronisation sans retour dans `donnees`. Après : version
enregistrée, sauvegarde 1 ligne (RLS + `profero_collaborateurs_seulement`,
aucun droit anon), copie identique à la sauvegarde (0 ligne réécrite :
tous les chantiers internes). Fichier préparé sous 20261212150000, renommé.

`20261212074514_chantiers_consignes_sous_traitant.sql` — appliquée le
12/12/2026 (projet « Chantiers sous-traités », tâche 12 ; purement additive) :
colonne `chantiers.consignes_sous_traitant` (texte, 4 000 caractères au plus).
À appliquer AVANT la mise en ligne de la tâche 12 : l'application lit cette
colonne avec les autres colonnes des chantiers. Aucune table, policy, fonction
ni droit. Fichier préparé sous 20261212160000, renommé.

`20261212092631_sous_traitant_chantier_consignes.sql` — appliquée le
12/12/2026 après accord de François (droits d'accès) : redéfinit la fonction SECURITY DEFINER
`sous_traitant_chantier` pour renvoyer aussi les consignes au sous-traitant.
Corps identique à la version en base (copie :
`scripts/fixtures/sous-traitant-chantier-prod-20261212.sql`) + le seul champ
`consignes`. Fichier préparé sous 20261212160100, renommé.

`20261212092146_reprise_prodhomme_sous_traite.sql` — appliquée le 12/12/2026
après accord de François (projet « Chantiers sous-traités », tâche 9 ;
reprise de données, arrêt obligatoire). Passe les deux chantiers PROD'HOMME en
`sous_traite` et remplace, dans le phasage du chantier principal, les 8 tâches
sans nom créées à la main le 12/12 par la tâche gérée « Réalisé par le
sous-traitant » au même avancement (100 %) ; Peinture inchangée (sans tâche).
Avancement 77 % et production 10 404 € identiques. Les 8 lignes de journal
écrites par le déclencheur sont datées du 12/12 et passées en source
`reconstitution` (pas un mouvement). S'arrête si l'état en base n'est pas
exactement celui attendu. Sauvegardes : `sauvegarde_20261212_reprise_prodhomme_chantiers`
(2 lignes) et `sauvegarde_20261212_reprise_prodhomme_phasages` (1 ligne), RLS +
`profero_collaborateurs_seulement`, aucun droit anon / authenticated. Essai en
transaction annulée : `sql/202612_reprise_prodhomme_sous_traite_essai.sql`.
Retour arrière : `sql/202612_reprise_prodhomme_sous_traite_rollback.sql`.
Vérification : `node scripts/verif-reprise-prodhomme.mjs`. Simulation avec les
modules de calcul : `scripts/simulation-reprise-prodhomme.mjs` (ponctuel).
Fichier préparé sous 20261212170000, renommé.

`20261212092942_sous_traitant_envois.sql` — appliquée le 12/12/2026 après
accord de François (droits d'accès) (projet « Chantiers sous-traités », tâche 13) : envois du
sous-traitant (photos, compte rendu de journée, factures, documents). Crée
`sous_traitant_depots` et `sous_traitant_comptes_rendus` (RLS +
`profero_collaborateurs_seulement`, lecture par les collaborateurs hors
ouvriers, aucune écriture directe), ajoute 3 colonnes à `factures_a_attribuer`
(`origine` = 'import' par défaut, `chantier_propose_id`,
`sous_traitant_depot_id`), et 4 fonctions SECURITY DEFINER
(`sous_traitant_preparer_depot`, `sous_traitant_envoyer_compte_rendu`,
`sous_traitant_mes_envois` pour les sous-traitants ;
`sous_traitant_confirmer_depot` pour le serveur seulement). Aucun bucket,
aucune policy de stockage, aucune policy existante modifiée. Va avec la
fonction serveur `sous-traitant-depot` (déployée le 12/12/2026).
Retour arrière : `sql/202612_sous_traitant_envois_rollback.sql`.
Vérification : `node scripts/verif-envois-sous-traitant.mjs`.
Fichier préparé sous 20261212180000, renommé.

`20261212100711_collaborateurs_seulement_4_tables.sql` — appliquée le
12/12/2026 après accord de François (droits d'accès) : pose
`profero_collaborateurs_seulement` sur les 4 tables qui ne l'avaient pas
(`facture_couts_chantiers`, `avoirs_fournisseurs_imputations`,
`_tmp_import_combree`, `planning_cells_sauvegarde_w51_20261211`) et retire
les droits d'anon et authenticated sur les deux dernières (tables de travail).
Aucune donnée modifiée. Vérifié après : plus aucune table de public sans la
policy. Retour arrière : `sql/202612_collaborateurs_seulement_4_tables_rollback.sql`.
Vérification : `node scripts/verif-collaborateurs-seulement-4-tables.mjs`.
Fichier préparé sous 20261212200000, renommé.

`20261216125301_division_etudes_bien_invest.sql` — **appliquée le 16/12/2026
après accord de Matthieu** (préparée sous 20261216120000, renommée ; projet « Visite terrain → Plan et Découpe », tâche 5 ;
arrêt obligatoire : structure de Profero Plan). Étude de découpe d'un bien
AVANT l'achat : colonne facultative `division_etudes.invest_bien_id`
(→ `invest_biens(id)`, ON DELETE RESTRICT) et son index partiel ;
`chantier_id` n'est plus obligatoire ; contrainte
`division_etudes_rattachement` (au moins un des deux renseigné, les deux
possibles). Aucune policy, aucun droit, aucune fonction, aucune donnée
modifiés. Le front fonctionne avant comme après (message « Étude avant achat :
en attente de mise à jour de la base » tant qu'elle manque). Numéro
provisoire, à renommer à la version enregistrée lors de l'application.
Retour arrière : `sql/202612_division_etudes_bien_invest_rollback.sql`.
Vérification : `node scripts/verif-plan-etude-bien-base.mjs`.

`20261216141058_division_etudes_operation.sql` — **appliquée le 16/12/2026**
(préparée sous 20261216180000, renommée) — projet « Visite terrain →
Plan et Découpe », tâche 5a (décision de François du 16/12/2026 ; mode
projet : appliquée sans arrêt une fois vérifiée). Une étude de découpe est
rattachée à un BIEN Invest ou à une OPÉRATION Réno, exactement l'un des deux,
plus jamais à un chantier : colonne `division_etudes.operation_id`
(→ `operations(id)`, ON UPDATE CASCADE, ON DELETE RESTRICT) et son index ;
contrainte `division_etudes_rattachement` remplacée par
`num_nonnulls(invest_bien_id, operation_id) = 1` ; `chantier_id` conservé
pour l'historique. Réécrit 1 ligne (étude « TEST » : chantier DÉPOT →
opération DÉPOT), après sauvegarde dans `division_etudes_sauvegarde_20261216`
(RLS + seule policy `profero_collaborateurs_seulement`, aucun droit anon /
authenticated). Aucune autre policy, aucun droit, aucune fonction. Vérifié
avant : colonne absente, 1 ligne à réécrire, essai dans une transaction
annulée. Retour arrière : `sql/202612_division_etudes_operation_rollback.sql`.
Vérification : `node scripts/verif-plan-etude-operation-base.mjs`.
Vérifié après : migration enregistrée, étude « TEST » sur l'opération DÉPOT,
sauvegarde 1 ligne, policies de `division_etudes` inchangées.

`20261217091513_notification_facture_sous_traitant.sql` — appliquée le
17/12/2026 (fichier préparé sous 20261217120000, renommé) — projet « Espace sous-traitant, suite »,
tâche 3. Élargit le contrôle de type de `public.notifications` au type F3
« Facture déposée par un sous-traitant » (administrateurs seulement), envoyé
par la fonction serveur sous-traitant-depot via send-push. Aucune ligne lue ni
réécrite, aucune table, aucune policy, aucun droit, aucune fonction.
`notifications_etat` inchangée. Tant qu'elle manque, le dépôt de facture
fonctionne comme avant : seule la notification échoue (journalisée).
Retour arrière : `sql/202612_notification_facture_sous_traitant_rollback.sql`.
Vérification : `node scripts/verif-notification-facture-sous-traitant.mjs`.

`20261217100548_sous_traitant_contrat.sql` — appliquée le 17/12/2026 après
accord de François (changement de droits ; préparée sous 20261217180000) — projet « Espace
sous-traitant, suite », tâche 4. Crée la fonction protégée
`public.sous_traitant_contrat_chantier(text)` (SECURITY DEFINER, lecture seule,
search_path vide, identité en tête par `sous_traitant_fournisseur_id()`,
42501 sinon) : rend au sous-traitant le chemin du contrat de SON chantier
sous-traité, et seulement s'il est rangé dans `sous-traitance-contrat/<chantier>/`
(jamais le devis du sous-traitant ni un autre fichier). Exécution : authenticated
seulement. Aucune table, aucune policy, aucun bucket, aucune écriture. Le fichier
est servi par la fonction serveur sous-traitant-depot (action « contrat_url »,
adresse signée de 5 minutes). Tant qu'elle manque, l'espace sous-traitant affiche
« Bientôt disponible ».
Retour arrière : `sql/202612_sous_traitant_contrat_rollback.sql`.
Vérification : `node scripts/verif-contrat-sous-traitance.mjs`.

`20261217220000_notification_relances_cycle_vie.sql` — projet « Relances du
cycle de vie vers un responsable », tâche 4. Élargit le contrôle de type de
`public.notifications` au type R1 « Relances du cycle de vie » (notification
sur téléphone au responsable Devis / Facturation / Phasage, en plus de
l'e-mail). Aucune ligne touchée, aucune table, aucune policy, aucun droit.
Retour arrière : `sql/202612_notification_relances_cycle_vie_rollback.sql`.
Vérification : `node scripts/verif-relances-notification.mjs`.

`20261217150458_invest_dossiers_decalage.sql` — projet « CRM Clients — frise en
4 phases », tâche 3b. Ajoute sept colonnes facultatives à `public.invest_dossiers`
pour « Décaler le dossier » : date de reprise prévue, motif (interne, 500
caractères au plus), qui et quand, statut d'avant le décalage, et qui / quand
pour la reprise. Le dossier décalé utilise le statut existant « suspendu ».
Purement additive : aucune ligne touchée, aucune policy, aucun droit, aucune
vue, aucune fonction. Le portail client ne lit pas ces colonnes.
Retour arrière : `sql/202612_invest_dossiers_decalage_rollback.sql`.
Vérification : `node scripts/verif-crm-decalage.mjs`.
