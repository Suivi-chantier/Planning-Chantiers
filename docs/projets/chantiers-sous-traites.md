# Projet : Chantiers sous-traités

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François rédigées le 12/12/2026 à partir de la conversation avec
> Claude (cas déclencheur : opération PROD'HOMME LES PONTS DE CE, sous-traitée
> intégralement). À relire et valider par François avant de lancer le projet.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Certaines opérations, ou certains chantiers, sont confiés entièrement à un
sous-traitant. Exemple : PROD'HOMME LES PONTS DE CE (devis D-260231 de
13 500 € HT et devis complémentaire D-260305 de 655,20 € HT), réalisée par un
sous-traitant auto-entrepreneur.

Aujourd'hui l'application traite ces chantiers comme s'ils étaient faits par
nos équipes :

- les ouvrages ne sont pas dans notre bibliothèque, puisque ce ne sont pas
  nos ouvrages ;
- pour faire avancer le chantier, il faut créer à la main des tâches sans nom
  et les passer à 100 % ;
- le chantier apparaît dans des écrans qui ne le concernent pas : planning des
  ouvriers, heures, commandes à passer ;
- la marge prévue ne veut rien dire, car elle ne connaît pas le prix payé au
  sous-traitant.

On veut pouvoir dire « ce chantier est sous-traité, à tel sous-traitant, pour
tel montant ». Ensuite :

- l'avancement se saisit à la main, ouvrage par ouvrage, en % ;
- la marge prévue devient : vendu HT − montant sous-traité ;
- le chantier sort des écrans réservés à nos équipes ;
- les factures du sous-traitant sont les coûts réels du chantier.

Le sous-traitant a aussi son propre accès à l'application, avec un nouveau
rôle « Sous-traitant ». Sur ses chantiers seulement, il peut :

- voir le chantier ;
- saisir l'avancement ;
- envoyer des photos et des comptes rendus ;
- déposer ses factures et ses documents.

On crée un accès par sous-traitant depuis Réglages, comme pour un
collaborateur.

## Règles et invariants

- Respecter `CLAUDE.md` : modules de calcul purs `.mjs` avec leur façade
  `.js`, entrée dans `src/Renovation/journalMaj.js`, scripts `verif-*`.
- **Le réglage est porté par le chantier** : `Interne` (par défaut) ou
  `Sous-traité`. Sur l'opération, un raccourci « Tout sous-traiter » applique
  le réglage à tous ses chantiers. L'en-tête de l'opération affiche
  « Sous-traitée » ou « Partiellement sous-traitée ».
- **Chantiers internes inchangés.** Pour tout chantier `Interne`, tous les
  chiffres restent identiques au centime près : avancement, production, marges,
  relevés, Bilan. C'est le cas de tous les chantiers existants. Le tableau
  avant / après sur les vrais chantiers doit le montrer.
- **Avancement saisi à la main, par ouvrage, sans recalcul parallèle.** Le %
  saisi doit passer par le circuit existant : avancement des tâches, journal
  d'avancement daté, production, relevés. Ainsi la production du Bilan, la
  marge à l'avancement et la facturation restent justes, sans deuxième calcul.
  Piste à vérifier dans le code : une tâche unique par ouvrage, du type
  « Réalisé par le sous-traitant », gérée par l'application et invisible comme
  tâche. Le curseur de l'ouvrage écrit son avancement. C'est ce que François a
  fait à la main le 12/12 sur PROD'HOMME.
- **Sous-traitant = un fournisseur.** Il est rangé dans la table `fournisseurs`
  avec une marque « sous-traitant ». Toutes ses coordonnées sont facultatives :
  SIRET, contact, téléphone, e-mail. Un auto-entrepreneur peut n'avoir qu'un
  nom.
- **TVA du sous-traitant**, un réglage par sous-traitant :
  - `Franchise` : auto-entrepreneur non redevable, facture sans TVA ;
  - `Autoliquidation` : sous-traitant BTP redevable, facture HT avec la
    mention, TVA autoliquidée par Profero ;
  - `Normale`.

  Le rapprochement des factures ne doit pas signaler d'écart de TVA dans les
  deux premiers cas. La façon de comptabiliser est à faire confirmer par le
  comptable.
- **Montant du contrat** : saisi sur le chantier (HT), facultatif. Sans
  montant, la marge prévue s'affiche « montant sous-traité non renseigné »,
  jamais 0 € ni la marge actuelle (invariant « une impossibilité reste
  visible »).
- **Coûts réels** : les factures et lignes de commande en nature
  `sous_traitance`, qui existe déjà (`chantierFinance.mjs`,
  `saisieLotNature.mjs`). Pas de nouvelle nature.
- Chantier sous-traité : 0 heure vendue, 0 heure prévue. Aucun indicateur
  d'heures ne doit afficher de ratio ou de dérive dessus.
- Réutiliser l'existant quand il couvre déjà le besoin : équipe `eq_externe`,
  ouvrier « Externe », catégorie de bibliothèque `sous_traitant`. Ils restent
  la façon de sous-traiter un seul lot dans un chantier interne, et on ne les
  modifie pas.

### Accès sous-traitant

- **Un sous-traitant est un externe, pas un collaborateur.** Aujourd'hui, la
  base ne fait que deux cas, collaborateur actif ou non
  (`est_collaborateur_actif()`, policy `profero_collaborateurs_seulement`), et
  le rôle « Ouvrier » n'est limité que par les écrans. Un compte sous-traitant
  ne doit donc **jamais** être reconnu comme collaborateur actif. Son jeton est
  étiqueté comme celui des clients Invest (`client_invest`), et la base lui
  ouvre uniquement ce qui suit, table par table et explicitement, sur le
  modèle du portail client.
- Le rôle `sous_traitant` est rattaché à **une** fiche fournisseur
  sous-traitant. Il ne voit que les chantiers dont le sous-traitant est cette
  fiche. Les autres chantiers, opérations, clients et sous-traitants n'existent
  pas pour lui, ni à l'écran ni dans les réponses de la base.
- **Jamais de chiffres Profero.** Le sous-traitant ne voit ni les prix de
  vente, ni les marges, ni le montant du devis client, ni la facturation
  client, ni les coûts, ni les taux horaires. Pour les ouvrages, il voit le
  libellé, la quantité et l'unité. Il voit le montant de son propre contrat.
- **Ce qu'il peut faire, sur ses chantiers uniquement :**
  - voir le chantier : adresse, dates d'intervention, plans, consignes, photos,
    ouvrages sans les prix ;
  - saisir l'avancement en % par ouvrage. La saisie prend effet tout de suite,
    passe par le journal d'avancement avec son nom comme auteur, et le
    conducteur peut la corriger ;
  - envoyer des photos et un compte rendu de journée ;
  - déposer ses factures et ses documents (décennale, attestation URSSAF,
    Kbis). Ses factures arrivent dans le rapprochement des factures, rattachées
    à lui et au chantier.
- **Trois façons de se connecter**, toutes possibles, en réutilisant ce qui
  existe déjà pour les collaborateurs :
  - e-mail et mot de passe ;
  - lien de connexion envoyé par e-mail ;
  - identifiant sans e-mail, comme pour Jean Philippe VIOLLIN.
- Création depuis Réglages : rôle « Sous-traitant », choix de la fiche
  fournisseur. Désactiver le compte coupe l'accès immédiatement.
- **Preuve d'isolement obligatoire.** Un script `verif-*` se connecte comme
  un sous-traitant de test et vérifie qu'il ne lit rien en dehors de ses
  chantiers et des colonnes autorisées : aucune table financière, aucun autre
  chantier. Il tourne sur GitHub à chaque demande de fusion.

## Hors périmètre

- La sous-traitance d'un seul lot dans un chantier interne : elle reste comme
  aujourd'hui.
- Le suivi des documents de conformité du sous-traitant : dates de validité
  et alertes d'échéance de la décennale et de l'attestation de vigilance URSSAF.
  Projet suivant. Le dépôt des documents, lui, fait partie du projet.
- Le planning ouvriers et les tâches pour le sous-traitant : il ne voit pas le
  planning de nos équipes et n'a pas de tâches.
- Le contrat de sous-traitance (modèle, génération, signature).
- ProGBat : rien ne change pour le devis client et la facturation client.

## Description des étapes

**Étape 1 — Le réglage et le sous-traitant.**
Sur la fiche chantier : mode d'exécution (Interne / Sous-traité), choix ou
création rapide du sous-traitant (nom seul suffit), montant HT du contrat,
dates d'intervention prévues. Sur l'opération : raccourci « Tout sous-traiter »
et badge dans l'en-tête et la liste des opérations. Dans les fournisseurs :
marque sous-traitant et régime de TVA.
À la fin : on peut marquer les deux chantiers PROD'HOMME comme sous-traités et
le voir partout.

**Étape 2 — Avancement à la main dans le phasage.**
Pour un chantier sous-traité, le phasage affiche les ouvrages avec un curseur
ou une saisie de % par ouvrage. Pas de colonne Tâches, pas d'exigence de
bibliothèque, pas de « Préparer le chantier ». Le % passe par le journal
d'avancement (voir Règles).
À la fin : sur PROD'HOMME, on saisit 50 % sur la Peinture, et la production et
l'avancement du chantier et de l'opération bougent en conséquence.

**Étape 3 — La marge du sous-traité.**
Marge prévue = vendu HT − montant sous-traité. Marge réelle = production −
coûts `sous_traitance` imputés. Mêmes chiffres partout (fiche chantier,
opération, Bilan, relevés), depuis le même module.
À la fin : PROD'HOMME affiche une marge prévue qui correspond au montant saisi,
et « montant sous-traité non renseigné » tant qu'il ne l'est pas.

**Étape 4 — Sortir le chantier des écrans de nos équipes.**
Un chantier sous-traité n'apparaît plus dans :
- le planning semaine et le planning mensuel des ouvriers, où il est remplacé
  par une barre « Sous-traitant X » sur les dates d'intervention ;
- la validation de fin de journée et les objectifs de la semaine ;
- les heures des salariés et les pointages ;
- les commandes à passer.

Il reste visible dans les opérations, la facturation, les visites de chantier
et le Bilan, avec ses chiffres propres et sans ligne d'heures.
À la fin : PROD'HOMME n'apparaît plus dans le planning ouvriers.

**Étape 5 — Factures du sous-traitant.**
Le rapprochement des factures reconnaît un sous-traitant : nature
`sous_traitance` proposée par défaut, imputation au chantier, et pas d'alerte
de TVA en franchise ou en autoliquidation.
À la fin : une facture du sous-traitant de PROD'HOMME s'impute au bon chantier
en sous-traitance, sans écart signalé.

**Étape 6 — Reprise de PROD'HOMME.**
Passer les deux chantiers PROD'HOMME en sous-traité. Remplacer les tâches sans
nom créées à la main le 12/12 (8 ouvrages sur 9 à 100 %) par l'avancement
manuel, en gardant exactement les mêmes % (77 % aujourd'hui, 10 404 € de
production). C'est une reprise de données : arrêt obligatoire avant de
l'appliquer pour de vrai.

**Étape 7 — Le rôle et l'accès sous-traitant (base).**
Le rôle `sous_traitant`, le rattachement du compte à une fiche fournisseur,
l'étiquette du jeton qui l'exclut des collaborateurs, puis l'ouverture table
par table de ses seuls chantiers, sans les prix. Le script de preuve
d'isolement est livré dans la même demande de fusion. C'est une modification
des droits d'accès : arrêt obligatoire. Claude présente ce qui s'ouvre, table
par table, et le résultat du script d'isolement, avant d'appliquer.
À la fin : un sous-traitant de test ne peut rien lire en dehors de son
chantier, et ne voit aucun montant à part celui de son contrat.

**Étape 8 — Créer les accès depuis Réglages.**
Rôle « Sous-traitant » dans la liste des rôles, choix de la fiche fournisseur
et trois modes de connexion : e-mail et mot de passe, lien par e-mail,
identifiant sans e-mail.
À la fin : on crée l'accès du sous-traitant de PROD'HOMME, qui peut se
connecter par chacun des trois modes.

**Étape 9 — L'espace sous-traitant.**
Un espace à part, comme l'espace ouvrier, pensé pour le téléphone : liste de
ses chantiers, puis pour chacun la fiche (adresse, dates, plans, consignes,
photos, ouvrages sans prix), la saisie de l'avancement par ouvrage, l'envoi de
photos et d'un compte rendu, et le dépôt de factures et de documents.
À la fin : connecté comme sous-traitant de PROD'HOMME, on passe la Peinture à
50 %. Le chantier et l'opération bougent côté Profero, avec son nom dans le
journal d'avancement. Une facture déposée apparaît dans le rapprochement des
factures.

## Validation automatique

Règle par défaut de `CLAUDE.md`, avec une précision : pour les chantiers
internes, l'écart toléré est **0 €** et **0 point de marge** (le projet ne doit
pas les toucher). Tout écart sur un chantier interne est un arrêt.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Base : colonnes du chantier (mode d'exécution, sous-traitant, montant HT du contrat, dates d'intervention) et du fournisseur (marque sous-traitant, régime de TVA, SIRET, contact, téléphone) ; lecture / écriture dans `chantiersTables.mjs` ; module pur `sousTraitance.mjs` (chantier sous-traité ?, état de l'opération : Interne / Partiellement sous-traitée / Sous-traitée) + `verif-sous-traitance.mjs` | en ligne (12/12/2026 : migration 20261212051647 appliquée, 40 contrôles verts, fusion, déploiement Vercel réussi, application ouverte) | Migration additive (auto) ; aucun écran | Colonnes présentes en base ; tous les chantiers existants lus `Interne` ; contrôles verts | #576 |
| 2 | Écrans du réglage : bloc « Exécution » de la fiche chantier (mode, choix ou création rapide du sous-traitant par le nom, montant, dates) ; onglet Fournisseurs de Réglages (marque, régime de TVA, coordonnées facultatives) ; entrée `journalMaj.js` | en ligne (12/12/2026 : 88 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | PROD'HOMME peut être marqué sous-traité depuis la fiche ; chiffres des chantiers internes inchangés | #577 |
| 3 | Opération : raccourci « Tout sous-traiter », badge « Sous-traitée / Partiellement sous-traitée » dans l'en-tête et la liste des opérations | en ligne (12/12/2026 : 86 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | Badge visible sur PROD'HOMME (fin de l'étape 1) | #579 |
| 4 | Phasage d'un chantier sous-traité : % saisi par ouvrage, écrit par une tâche unique gérée par l'application et le circuit existant (sauvegarde du phasage, journal d'avancement) ; pas de colonne Tâches ni de « Préparer le chantier » ; `verif-*` + entrée `journalMaj.js` | en ligne (12/12/2026 : 90 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto ; arrêt si la contrainte `source` du journal doit changer de sens | Production et avancement calculés par les modules existants bougent comme attendu (étape 2) | #581 |
| 5 | Marge du sous-traité dans `chantierFinance.mjs` (prévue = vendu HT − contrat, « montant sous-traité non renseigné » sinon ; réelle = production − coûts `sous_traitance`) et branchement fiche, opération, Bilan, relevés ; 0 heure vendue / prévue sans ratio | en ligne (12/12/2026 : tableau avant / après 0 € et 0 point sur les 85 chantiers, 100 contrôles verts, fusion, déploiement réussi, application ouverte) | Chiffres financiers : tableau avant / après, **0 € et 0 point** sur les chantiers internes | Tableau avant / après sur les vrais chantiers (étape 3) | #591 |
| 6 | Règle « réservé à nos équipes » à côté de `chantierActif.mjs` : chantier sous-traité retiré de la validation de fin de journée, des objectifs de la semaine, des heures et pointages, des commandes à passer, de l'espace ouvrier | en ligne (12/12/2026 : 90 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | Chantier sous-traité absent de ces écrans, présent dans opérations / facturation / visites / Bilan | #580 |
| 6b | Copie des chantiers tenue par la base pour l'espace ouvrier (`refonte_miroir_chantiers`, liste de « J'ai fait autre chose » et « Heures indirectes ») : y ajouter le mode d'exécution, pour que le chantier sous-traité en sorte aussi | en ligne (12/12/2026 : migration 20261212062423 appliquée après essai annulé, 38 contrôles verts, fusion, déploiement réussi, application ouverte) | Migration qui réécrit une fonction (non SECURITY DEFINER) et la copie : vérifications et sauvegarde de CLAUDE.md | Chantier sous-traité absent de ces deux listes | #586 |
| 7 | Planning semaine et mensuel : barre « Sous-traitant X » sur les dates d'intervention à la place du chantier | en ligne (12/12/2026 : 87 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | PROD'HOMME absent du planning ouvriers, barre visible (fin de l'étape 4) | #585 |
| 8 | Rapprochement des factures : fournisseur sous-traitant → nature `sous_traitance` proposée, imputation au chantier, aucune alerte de TVA en franchise ou autoliquidation | en ligne (12/12/2026 : 85 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | Facture d'essai du sous-traitant de PROD'HOMME imputée sans écart (étape 5) | #582 |
| 9 | Reprise de PROD'HOMME : passage en sous-traité des deux chantiers, remplacement des tâches sans nom par l'avancement manuel aux mêmes % ; simulation puis **arrêt** | en ligne (#595) ; reprise appliquée le 12/12 ; sous-traitant et montant à saisir (Loris) | **Arrêt** : reprise de données | Simulation : 77 % et 10 404 € de production identiques avant / après | — |
| 10 | Base : rôle `sous_traitant`, comptes rattachés à une fiche fournisseur, étiquette du jeton hors collaborateurs, ouverture table par table sans les prix ; `verif-isolement-sous-traitant.mjs` | en ligne (12/12/2026 : accord de François, migration 20261212065940 appliquée, 21 contrôles verts dont l'isolement, fusion, déploiement réussi, application ouverte) | **Arrêt** : droits d'accès | Script d'isolement vert, présenté à François avant application | #589 |
| 11 | Réglages : création des accès sous-traitant (rôle, fiche fournisseur, trois modes de connexion), désactivation immédiate | en ligne (#596) | **Arrêt** : rôles / `access.js` | Accès du sous-traitant de PROD'HOMME créé, connexion par les trois modes | — |
| 12 | Espace sous-traitant (téléphone) : liste de ses chantiers, fiche sans prix, saisie de l'avancement | en ligne (#599) ; consignes visibles par le sous-traitant depuis le 12/12 | Auto (arrêt si droits) | Peinture à 50 % saisie par le sous-traitant, son nom au journal | — |
| 13 | Espace sous-traitant : photos et compte rendu de journée, dépôt de factures et documents (arrivée dans le rapprochement) | en ligne (#606) | Arrêt si nouveau bucket ou policy | Facture déposée visible dans le rapprochement (fin de l'étape 9) | — |

## Journal des décisions

- 12/12/2026 — Décisions de François prises en conversation : avancement saisi
  à la main par ouvrage ; sous-traitant de PROD'HOMME = auto-entrepreneur dont
  on n'a pas les coordonnées (champs facultatifs) ; réglage au niveau du
  chantier avec raccourci sur l'opération.
- 12/12/2026 — Ajout demandé par François : un accès et un rôle
  « Sous-traitant ». Droits choisis : voir le chantier, saisir l'avancement,
  photos et comptes rendus, dépôt de factures et documents. Connexion : les
  trois modes (e-mail et mot de passe, lien par e-mail, identifiant sans
  e-mail). Constat dans `docs/project/SECURITE-3A-COLLABORATEURS-SEULEMENT.md` :
  tout compte actif est collaborateur en base, et le rôle ouvrier n'est limité
  que par les écrans. Le sous-traitant doit donc être traité en externe,
  comme le portail client (étapes 7 à 9).
- 12/12/2026 — Constat sur la base (requête, pas une fixture) : le chantier
  `prodhomme-les-ponts-de-ce-1796977480088` a, depuis le 12/12 à 05h54, une
  tâche sans nom à 100 % sur 8 de ses 9 ouvrages (tous sauf la Peinture,
  3 096 €). D'où l'avancement de 77 % et la production de 10 404 € du relevé
  du 12/12. Ce n'est pas un défaut de calcul : `avancementOuvrage` renvoie
  bien 0 pour un ouvrage sans tâche.
- 12/12/2026 — Réponse de François : « oui, lance le projet ». Sections de
  François validées telles quelles ; passage en mode projet.
- 12/12/2026 — Découpage en 13 tâches (une demande de fusion chacune). Les
  étapes 1 et 4 sont coupées en deux ou trois tâches pour rester petites. Les
  nouveaux réglages du chantier vont dans de vraies colonnes de `chantiers`
  (et non dans le fourre-tout `donnees`) pour pouvoir filtrer côté base, ce
  dont l'accès sous-traitant (tâche 10) aura besoin. Constat : aucune
  vérification `verif-*` ne se connecte à la vraie base sur GitHub ; la preuve
  d'isolement suivra le modèle du portail client (copie de la structure de
  production en mémoire, faux jetons).
- 12/12/2026 — Pour vérifier que l'application s'ouvre après chaque mise en
  ligne, la session passe sur un environnement « planning-chantiers » qui
  autorise le site de l'application (accepté par François). La base
  Supabase n'y est pas joignable depuis le navigateur de test : la
  vérification se limite à l'ouverture de la page de connexion sans erreur.
- 12/12/2026 — Décision de François : « Si tu peux lancer des tâches en
  simultané pour aller plus vite, fais-le. » Dérogation à la règle « une
  tâche à la fois » de CLAUDE.md pour ce projet. Les tâches indépendantes
  (fichiers différents) tournent en parallèle, chacune sur sa propre branche
  et sa propre demande de fusion : 2, 3, 4, 6 et 8 en même temps. Restent en
  série : 5 après 4 (même circuit d'avancement), 7 après 6 (même règle
  d'exclusion), 9 après 2 à 5, 11 à 13 après 10. Les arrêts obligatoires
  (tâches 9, 10, 11) ne changent pas.
- 12/12/2026 — Ajout de la tâche 6b : la tâche 6 a montré que les listes
  « J'ai fait autre chose » et « Heures indirectes » de l'espace ouvrier lisent
  une copie des chantiers tenue par la base (`refonte_miroir_chantiers`), qui
  ne porte pas le mode d'exécution. Il faut la compléter par une migration.
  La fonction n'est pas SECURITY DEFINER (vérifié en base) : ce n'est pas un
  arrêt pour les droits, mais les vérifications et la sauvegarde d'une
  migration qui réécrit s'appliquent.
- 12/12/2026 — Tâche 6b : le formulaire public de compte rendu (`/rapport`,
  sans connexion) ne lit que la copie des chantiers ; une modification du
  seul écran ne suffisait pas, d'où la migration. Le premier essai en
  transaction annulée n'a pas tourné (confirmation Supabase restée sans
  réponse) ; réponse de François : « oui, relance l'essai, je confirme ».
  Essai concluant, puis migration appliquée. Le mode d'exécution d'un
  chantier sous-traité devient lisible dans cette copie (jamais un montant).
- 12/12/2026 — Réponse de François aux 6 questions : « oui à tout, garde la
  règle de marge actuelle ». Donc : (1) accès sous-traitant appliqué en base
  tel que décrit, étiquette « client Invest » ; (2) un sous-traitant n'a
  jamais de fiche dans la liste des utilisateurs, ses accès se créent à part
  (tâche 11) ; (3) un champ « consignes pour le sous-traitant » est créé sur
  le chantier (ajouté à la tâche 12) ; (4) il voit les plans de ses
  chantiers ; (5) ses chantiers archivés restent visibles, marqués archivés ;
  (6) la marge à l'avancement reste production − coûts réels imputés.
- 12/12/2026 — Réponse de François : « oui aux trois ». (1) Appliquer la
  reprise de PROD'HOMME (tâche 9) ; (2) ajouter les consignes à ce que voit le
  sous-traitant (tâche 12) ; (3) appliquer la migration des envois, déployer
  la fonction serveur `sous-traitant-depot` et mettre en ligne (tâche 13).
  Le nom du sous-traitant (Mickaël) et le montant de son contrat seront
  demandés à Loris par François : sous-traitant et montant restent vides
  jusque-là. Recherche faite dans la boîte « suivi chantier » et le Drive :
  aucun e-mail ni devis du sous-traitant ; seul le tableau de Nadine indique
  #119, 13 500 € HT vendus, sous-traitance, 50 % d'acompte client facturé.

- 12/12/2026 — François identifie le sous-traitant de PROD'HOMME : société
  NOVACAZA (SAS, SIRET 998 942 650 00016, TVA FR61998942650, 20 rue du Courtil
  du Bois, 35890 Laillé), dirigeant Michaël OWANGA. Fiche fournisseur créée,
  marquée « Sous-traitant », et rattachée aux deux chantiers PROD'HOMME. Le
  régime de TVA reste vide en attendant la réponse de François, tout comme le
  montant du contrat. Accès à son espace : pas encore créé (il faut son e-mail ou un
  identifiant).

- 16/12/2026 — Réponse de François : régime de TVA de NOVACAZA passé en
  « autoliquidation » (fiche fournisseur). Ses factures sans TVA ne
  déclencheront pas d'alerte au rapprochement.

## Comptes rendus

### Tâche 1 — en ligne le 12/12/2026 (demande de fusion #576)

- Ce qui change : la base sait désormais qu'un chantier est « Interne » ou
  « Sous-traité », à quel sous-traitant, pour quel montant HT et à quelles
  dates ; une fiche fournisseur peut porter la marque « sous-traitant », son
  régime de TVA et des coordonnées facultatives. Aucun écran ne change encore.
- Migration `20261212051647_chantiers_sous_traitance` : purement additive
  (10 colonnes, 1 index, aucune table, policy, fonction ni droit). Vérifié
  avant : SQL relu en entier, colonnes et contraintes absentes en base. Vérifié
  après : migration enregistrée, 88 chantiers sur 88 en « Interne », aucun
  fournisseur marqué sous-traitant.
- Contrôles : 40 sur 40 verts, dont le nouveau `verif-sous-traitance`.
- Mise en ligne : fusion, déploiement Vercel réussi, page de connexion
  ouverte sans erreur.
- Aucun chiffre touché (aucun calcul ne lit encore ces champs) : pas de
  tableau avant / après pour cette tâche.

### Tâche 2 — en ligne le 12/12/2026 (demande de fusion #577)

- Fiche chantier, onglet Tableau de bord : bloc « Exécution » (Interne /
  Sous-traité, choix ou création rapide du sous-traitant par le nom seul,
  montant HT, dates d'intervention). Pastille « Sous-traité — nom » dans le
  bandeau. Repasser en Interne garde les autres réglages en base, sans effet.
- Réglages > Fournisseurs : case « Sous-traitant », régime de TVA, SIRET,
  contact, téléphone, tous facultatifs.
- Aucune migration, aucun droit modifié ; aucun calcul ne lit encore ces
  réglages : chiffres inchangés. Chantiers PROD'HOMME en base :
  `prodhomme-les-ponts-de-ce-1796977480088` et
  `prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558`, encore
  « Interne ».
- Contrôles : 88 sur 88 verts. Fusion, déploiement réussi, application ouverte.

### Tâche 6 — en ligne le 12/12/2026 (demande de fusion #580)

- Nouvelle règle « chantier de nos équipes » (actif ET non sous-traité),
  à côté de la règle des chantiers actifs, qui reste inchangée.
- Un chantier sous-traité n'est plus proposé : dans la validation de fin de
  journée (correction du chantier d'un compte rendu, bascule d'heures) ; dans
  les objectifs de la semaine ; dans les commandes à passer (page, blocs du
  jour, mail du vendredi, notification du matin) ; dans l'espace ouvrier
  (liste des chantiers, « Mes phases », demande de matériel, notes).
- Inchangés volontairement : planning (tâche 7), opérations, facturation,
  visites, Bilan, fiche chantier, assistant. Heures des salariés et
  pointages : pas de choix de chantier, rien à retirer. Les données déjà
  saisies gardent leur chantier.
- Reste : « J'ai fait autre chose » et « Heures indirectes » (tâche 6b).
- Chantiers internes : comportement identique ; aucun chiffre touché.
- Contrôles : 90 sur 90 verts. Fusion, déploiement réussi, application ouverte.

### Tâche 3 — en ligne le 12/12/2026 (demande de fusion #579)

- Badge « Sous-traitée » / « Partiellement sous-traitée » dans l'en-tête de
  l'opération et sur sa carte dans la liste (rien pour une opération interne).
- Boutons « Tout sous-traiter » et « Tout repasser en interne », avec
  confirmation, pour ceux qui peuvent déjà ajouter un chantier (admin,
  conducteur, chargé d'affaires) : seul le mode d'exécution change ; les
  chantiers à l'étude, perdus ou archivés ne sont pas touchés. Le
  sous-traitant et le montant se règlent sur la fiche de chaque chantier.
- Aucun droit ni chiffre modifié. Contrôles : 86 sur 86 verts ; fusion,
  déploiement réussi, application ouverte.
- Organisation : les demandes de fusion menées en parallèle se gênent sur le
  journal des mises à jour (chacune y ajoute son entrée en tête) ; chaque
  fusion oblige les autres à repasser leurs contrôles. Elles sont désormais
  mises en ligne l'une après l'autre.

### Tâche 4 — en ligne le 12/12/2026 (demande de fusion #581)

- Phasage d'un chantier sous-traité : vue Liste seule, curseur et case en %
  par ouvrage ; pas de colonne Tâches ni de « Préparer le chantier ».
  Enregistrement automatique par la sauvegarde habituelle du phasage, source
  « phasage », auteur = la personne connectée, daté du jour.
- Mécanisme : un ouvrage sans tâche reçoit une tâche unique « Réalisé par le
  sous-traitant » gérée par l'application (0 heure prévue, 0 heure vendue,
  aucun ouvrier) dont l'avancement est le % saisi ; les calculs existants
  donnent exactement ce % à l'ouvrage. Aucun calcul parallèle.
- Ouvrages qui ont déjà des tâches (PROD'HOMME, 8 tâches sans nom à 100 %) :
  le % affiché est l'avancement actuel (100 %), une saisie met ces tâches au
  nouveau % ; rien n'est supprimé. Leur remplacement : tâche 9.
- Chantier interne : rien ne change. Aucun chiffre de chantier interne
  touché (aucune modification de `chantierFinance.mjs`).
- Contrôles : 90 sur 90 verts. Fusion, déploiement réussi, application ouverte.

### Tâche 8 — en ligne le 12/12/2026 (demande de fusion #582)

- Facture d'un sous-traitant sans bon de livraison : carte « Prestation
  sous-traitée » avec « Imputer au chantier (sous-traitance) » (une ligne au
  HT, nature sous-traitance, chantier proposé s'il n'y en a qu'un en cours).
- Franchise ou autoliquidation : mention sur la facture ; les remarques de
  la lecture automatique sur l'absence de TVA sont écartées ; TVA non lue =
  0 €, TTC = HT. Aucun contrôle HT + TVA = TTC n'existait sur les factures
  de chantier.
- Autres fournisseurs : rien ne change. Pas encore essayé sur de vraies
  données (aucun fournisseur marqué sous-traitant). « Scanner un document »
  (téléphone) non adapté. Comptabilisation à confirmer par le comptable.
- Contrôles : 85 sur 85 verts. Fusion, déploiement réussi, application ouverte.

### Tâche 6b — en ligne le 12/12/2026 (demande de fusion #586)

- La copie des chantiers tenue par la base (lue par « J'ai fait autre
  chose », « Heures indirectes » et le formulaire public `/rapport`) porte
  désormais le mode d'exécution d'un chantier sous-traité ; ces listes ne le
  proposent plus. Rien ne change pour un chantier interne (copie identique).
- Migration `20261212062423_miroir_chantiers_mode_execution` (réécrit deux
  fonctions non SECURITY DEFINER et la copie). Vérifié avant : corps
  identiques à la production hors ajout du mode d'exécution ; essai en
  transaction annulée (confirmé par François) : sauvegarde identique, copie,
  chantiers, opérations, autres réglages et droits inchangés ; simulation de
  PROD'HOMME sous-traité : seul porteur de la marque ; resynchronisation sans
  retour dans les données libres. Rien de resté en base après l'essai.
- Après : migration enregistrée ; **lignes touchées : 0 réécrite** (tous les
  chantiers internes), 1 ligne sauvegardée dans
  `sauvegarde_20261212_miroir_chantiers` (RLS + `profero_collaborateurs_seulement`,
  aucun droit anon). Retour arrière :
  `sql/202612_miroir_chantiers_mode_execution_rollback.sql`.
- Contrôles : 38 sur 38 verts ; fusion, déploiement réussi, application ouverte.

### Tâche 7 — en ligne le 12/12/2026 (demande de fusion #585)

- Planning semaine et mois : un chantier sous-traité n'a plus de ligne
  d'affectation ni de place dans « À planifier » ; une barre hachurée en
  lecture seule « Sous-traitant <nom> — <chantier> » couvre ses dates
  d'intervention. Date manquante ou incohérente : pas de barre, et une ligne
  discrète sous le planning dit pourquoi. Sans sous-traitant : « Sous-traitant
  non renseigné ».
- Historique : une semaine qui avait déjà des cases remplies garde sa ligne
  (« sous-traité · historique ») ; heures et montants inchangés. Point
  laissé ouvert : depuis une case déjà remplie, on peut encore ajouter un
  ouvrier (pour corriger ou vider).
- PROD'HOMME : pas encore de dates ni de planning, barre visible après la
  tâche 9 ou la saisie des dates.
- Chantiers internes : planning identique. Contrôles : 87 sur 87 verts ;
  fusion, déploiement réussi, application ouverte.

### Tâche 10 — en ligne le 12/12/2026 (demande de fusion #589)

Arrêt obligatoire : modification des droits d'accès. Rien n'est appliqué en
base, rien n'est fusionné.

- Étiquette du jeton : `client_invest`, comme décidé. Vérifié sur la vraie
  base en lecture seule avec un faux jeton client sans lien vers le portail
  (état d'un sous-traitant) : 0 ligne sur 188 tables et 19 vues, 0 fichier ;
  seule exception, le catalogue de matériaux sans prix, public par
  conception. Une étiquette séparée obligerait à modifier
  `est_collaborateur_actif()`, dont dépendent 485 règles : écartée.
- Ce qui s'ouvre au sous-traitant (rien d'autre) :

  | Objet | Il peut | Il ne voit pas |
  |---|---|---|
  | Toutes les tables, vues, dossiers de fichiers | rien | tout |
  | `sous_traitant_comptes` (nouvelle) | rien (gérée par l'admin) | même pas sa ligne |
  | `sous_traitant_moi()` | son nom et son entreprise | — |
  | `sous_traitant_mes_chantiers()` | ses chantiers sous-traités : nom, opération, adresse, statut, dates d'intervention, montant de son contrat | chantiers internes et des autres |
  | `sous_traitant_chantier(id)` | ouvrages (libellé, quantité, unité, %), liste des plans | prix, coûts, heures, devis, marges, matériaux |
  | `sous_traitant_plan(id)` | un plan d'un de ses chantiers | les autres plans |
  | `sous_traitant_saisir_avancement` | le % d'un ouvrage, même règle que l'écran du conducteur, son nom au journal | — |

- Fonctions SECURITY DEFINER (8) : le hook de connexion (seul ajout : la
  branche sous-traitant ; collaborateurs et clients Invest inchangés ; une
  identité dans deux populations est refusée), les 6 fonctions
  `sous_traitant_*`, le déclencheur qui coupe les sessions à la
  désactivation. `search_path` vide, contrôle d'identité en premier ;
  écritures limitées à `phasages.ouvrages` et `auth.sessions` ; jamais
  `invest_dossier_etapes`.
- Preuve d'isolement `verif-isolement-sous-traitant` : 27 contrôles sur 27
  verts en local (2 100 lectures de tables par des comptes externes, toutes
  vides ou refusées ; droits des collaborateurs identiques ; calcul
  d'avancement base = écran sur 132 cas ; désactivation immédiate ; retour
  arrière). Le script détecte une fuite volontaire (prix des ouvrages,
  chantiers des autres). Exemple issu des tests, données fictives.
- Pour la tâche 13 (fichiers) : photos hors du dossier public `photos` ;
  dépôts via une fonction serveur et une file « à vérifier » dans
  `chantier-documents/sous-traitants/<fiche>/<chantier>/` ; factures vers
  `factures-privees` et le rapprochement ; documents rattachés à la fiche
  fournisseur ; nouvelle table pour les comptes rendus du sous-traitant.
- Constat hors projet : 4 tables sans la règle « réservé aux collaborateurs »
  (`_tmp_import_combree`, `planning_cells_sauvegarde_w51_20261211`,
  `avoirs_fournisseurs_imputations`, `facture_couts_chantiers`), fermées
  quand même.

Questions à François :
1. Appliquer cet accès en base tel que décrit ? (étiquette « client Invest »)
2. Un sous-traitant n'a jamais de fiche dans la liste des utilisateurs (sinon
   il est refusé) : la tâche 11 crée ses accès à part. D'accord ?
3. Créer un champ « consignes pour le sous-traitant » sur le chantier (les
   notes actuelles sont internes) ?
4. Il voit les plans de ses chantiers : d'accord ?
5. Ses chantiers archivés restent visibles, marqués archivés : d'accord ?
6. (tâche 5) Sans facture du sous-traitant, la marge à l'avancement d'un
   chantier sous-traité vaut toute la production (10 404 € sur PROD'HOMME) :
   garder cette règle, ou compter « contrat × avancement » comme coût tant
   que les factures n'arrivent pas ?

### Tâche 5 — en ligne le 12/12/2026 (demande de fusion #591)

- Dans `chantierFinance.mjs` (aucun module parallèle), pour un chantier
  sous-traité : marge prévue = vendu HT − montant sous-traité ; sans montant :
  « montant sous-traité non renseigné » (jamais 0 €) ; marge à l'avancement =
  production − coûts réels imputés (factures de sous-traitance comprises) ;
  marge probable / à terminaison = vendu − coûts réels − part du contrat pas
  encore facturée ; heures : « sans objet — chantier sous-traité ». Même
  explication partout (fiche, opération, Bilan, relevés, Phasage, export).
  Un total d'opération devient « inconnu » si un de ses chantiers
  sous-traités n'a pas de montant, avec la raison affichée.
- Le relevé n'a pas de colonne pour la sous-traitance (pas de migration) :
  le montant du contrat y est porté dans les avertissements ; il n'y apparaît
  qu'au prochain recalcul du chantier (la tâche 9 le déclenchera pour
  PROD'HOMME).
- Simulation en mémoire de PROD'HOMME (aucune écriture ; 9 000 € HT est un
  **montant fictif de test**) : interne 13 500 € de marge prévue ; sous-traité
  sans montant « montant sous-traité non renseigné » ; avec 9 000 € (fictif)
  4 500 €. Production 10 404 € dans les trois cas.
- Non branchés : diagramme financier consolidé (affiché nulle part) ;
  lectures Invest si l'appelant ne transmet pas le mode d'exécution ;
  l'assistant IA ne lit pas la table `chantiers` (l'y ouvrir serait une
  décision de droits, non prise).
- Question 6 posée à François (voir tâche 10) : marge à l'avancement sans
  facture du sous-traitant = toute la production.
- Contrôles : 100 sur 100 verts ; fusion, déploiement réussi, application
  ouverte.

**Tableau avant / après sur les vrais chantiers** (requête sur la base,
lecture seule, 12/12/2026 ; script `scripts/tableau-marges-sous-traitance.mjs`) :

Données réelles : export en lecture seule de la base du 2026-12-12 (85 chantiers non archivés, 51 avec un phasage). Avant = module en ligne (origin/main) ; après = module de la branche. Aucune écriture en base.

- Chantiers internes : 85 / 85.
- Résultat complet de computeChantierFinance identique (tous indicateurs, textes, ventilations) : 51 / 51.
- Relevé journalier du jour identique (toutes colonnes) : 51 / 51.
- Bilan, marge devis relue dans le dernier relevé réel : identique pour 49 / 49 relevés.
- Totaux d'opération identiques : 20 / 20 opérations.
- Écart maximal : 0 € et 0 point de marge.

| Chantier | Mode | Marge prévue avant | après | Marge à l'avancement avant | après | Production avant | après | Marge probable avant | après | Écart |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 14 BOULEVARD DU ROI RENÉ | interne | 6 869,91 € | 6 869,91 € | 5 298,97 € | 5 298,97 € | 13 348,53 € | 13 348,53 € | 5 298,97 € | 5 298,97 € | 0 € / 0 pt |
| 5 rue de la Roë - Angers — Angers Roë – R+1 | interne | pas de phasage | | | | | | | | — |
| 5 rue de la Roë - Angers — Angers Roë – RDC | interne | pas de phasage | | | | | | | | — |
| 8 RUE SAINT BLAISE - ENEDIS | interne | 1 326,42 € | 1 326,42 € | 1 110,65 € | 1 110,65 € | 1 682,10 € | 1 682,10 € | 1 110,65 € | 1 110,65 € | 0 € / 0 pt |
| Aristide Briand – RDC Studio (gauche) | interne | pas de phasage | | | | | | | | — |
| Aristide Briand – RDC T2 (droite) | interne | pas de phasage | | | | | | | | — |
| ARTHUR - R+1 | interne | 17 303,49 € | 17 303,49 € | 7 123,14 € | 7 123,14 € | 24 503,20 € | 24 503,20 € | 7 123,14 € | 7 123,14 € | 0 € / 0 pt |
| ARTHUR - R+2 | interne | 16 813,06 € | 16 813,06 € | -2 634,99 € | -2 634,99 € | 28 007,62 € | 28 007,62 € | -2 634,99 € | -2 634,99 € | 0 € / 0 pt |
| ARTHUR - RDC | interne | 6 264,48 € | 6 264,48 € | 710,64 € | 710,64 € | 10 506,43 € | 10 506,43 € | 710,64 € | 710,64 € | 0 € / 0 pt |
| BRIOLLAY | interne | 0,00 € | 0,00 € | -73 469,72 € | -73 469,72 € | 0,00 € | 0,00 € | -74 620,16 € | -74 620,16 € | 0 € / 0 pt |
| BRIOLLAY APPT 1 | interne | 19 119,45 € | 19 119,45 € | 13 582,77 € | 13 582,77 € | 15 210,32 € | 15 210,32 € | 21 585,60 € | 21 585,60 € | 0 € / 0 pt |
| BRIOLLAY APPT 2 | interne | 27 083,53 € | 27 083,53 € | 10 262,66 € | 10 262,66 € | 15 735,79 € | 15 735,79 € | 22 012,88 € | 22 012,88 € | 0 € / 0 pt |
| BRIOLLAY APPT 3 | interne | 13 004,22 € | 13 004,22 € | 6 023,40 € | 6 023,40 € | 7 722,61 € | 7 722,61 € | 12 631,89 € | 12 631,89 € | 0 € / 0 pt |
| BRIOLLAY APPT 4 | interne | 13 600,78 € | 13 600,78 € | 6 322,20 € | 6 322,20 € | 7 692,57 € | 7 692,57 € | 13 633,66 € | 13 633,66 € | 0 € / 0 pt |
| BRIOLLAY APPT 5 | interne | 14 491,37 € | 14 491,37 € | 7 535,88 € | 7 535,88 € | 9 111,76 € | 9 111,76 € | 14 435,56 € | 14 435,56 € | 0 € / 0 pt |
| BRIOLLAY APPT 6 | interne | 14 885,29 € | 14 885,29 € | 1 236,57 € | 1 236,57 € | 2 463,08 € | 2 463,08 € | 14 123,36 € | 14 123,36 € | 0 € / 0 pt |
| BRIOLLAY APPT 7 | interne | 20 248,19 € | 20 248,19 € | 3 901,28 € | 3 901,28 € | 4 639,21 € | 4 639,21 € | 20 603,17 € | 20 603,17 € | 0 € / 0 pt |
| Chalonnes - 7 rue thiers — Lot 5 - T2 1er étage | interne | pas de phasage | | | | | | | | — |
| Chalonnes - 7 rue thiers — Lot 6 - T2 1er étage | interne | pas de phasage | | | | | | | | — |
| Chalonnes - 7 rue thiers — Lots 5 & 6 - Chauffe-eau, VMC, faux-plafonds | interne | pas de phasage | | | | | | | | — |
| CHALONNES ENEDIS | interne | 1 032,50 € | 1 032,50 € | 268,97 € | 268,97 € | 2 881,44 € | 2 881,44 € | 268,97 € | 268,97 € | 0 € / 0 pt |
| Clim Jany Verron | interne | pas de phasage | | | | | | | | — |
| Clime KALFF | interne | pas de phasage | | | | | | | | — |
| Communs — Belligné – R+1 | interne | pas de phasage | | | | | | | | — |
| Communs — Belligné – R+2 | interne | pas de phasage | | | | | | | | — |
| Communs — Belligné – RDC | interne | pas de phasage | | | | | | | | — |
| DÉPOT | interne | 0,00 € | 0,00 € | -6 917,39 € | -6 917,39 € | 0,00 € | 0,00 € | -6 917,39 € | -6 917,39 € | 0 € / 0 pt |
| ENEDIS - FERDINAND VEST — Communs - ENEDIS | interne | pas de phasage | | | | | | | | — |
| FOUGERAY APPT 001 (T2 RDC) | interne | 12 811,88 € | 12 811,88 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 12 723,13 € | 12 723,13 € | 0 € / 0 pt |
| FOUGERAY APPT 101 (STUDIO 3 R+1) | interne | 7 331,79 € | 7 331,79 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 7 087,75 € | 7 087,75 € | 0 € / 0 pt |
| FOUGERAY APPT 102 (STUDIO 4 R+1) | interne | 7 164,13 € | 7 164,13 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 7 057,19 € | 7 057,19 € | 0 € / 0 pt |
| FOUGERAY APPT 201 (STUDIO 5 R+2) | interne | 7 017,06 € | 7 017,06 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 6 721,55 € | 6 721,55 € | 0 € / 0 pt |
| FOUGERAY APPT 202 (STUDIO 6 R+2) | interne | 6 345,79 € | 6 345,79 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 5 773,40 € | 5 773,40 € | 0 € / 0 pt |
| FOUGERAY COMMUN | interne | 5 348,60 € | 5 348,60 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 5 250,99 € | 5 250,99 € | 0 € / 0 pt |
| Fourmond — Communs - ENEDIS | interne | pas de phasage | | | | | | | | — |
| FOURMOND 001 | interne | 15 702,55 € | 15 702,55 € | 2 527,25 € | 2 527,25 € | 37 031,55 € | 37 031,55 € | 1 927,12 € | 1 927,12 € | 0 € / 0 pt |
| FOURMOND 101 | interne | 12 923,41 € | 12 923,41 € | 7 116,70 € | 7 116,70 € | 29 966,69 € | 29 966,69 € | 6 792,70 € | 6 792,70 € | 0 € / 0 pt |
| FOURMOND 102 | interne | 11 075,12 € | 11 075,12 € | 5 430,58 € | 5 430,58 € | 26 140,29 € | 26 140,29 € | 3 922,66 € | 3 922,66 € | 0 € / 0 pt |
| FOURMOND COMMUNS | interne | 2 332,81 € | 2 332,81 € | 141,03 € | 141,03 € | 2 540,47 € | 2 540,47 € | -220,55 € | -220,55 € | 0 € / 0 pt |
| GILDAS BAUGE 2 | interne | 53 943,54 € | 53 943,54 € | 40 520,84 € | 40 520,84 € | 63 921,02 € | 63 921,02 € | 45 803,91 € | 45 803,91 € | 0 € / 0 pt |
| GIQUELLO JACQUES-ARMEL -  61 RUE HAUTE DE RECULÉE | interne | pas de phasage | | | | | | | | — |
| Kathleen BILLAUD — Faux plafond entrée | interne | pas de phasage | | | | | | | | — |
| KATHLEEN T2 | interne | 10 699,73 € | 10 699,73 € | 3 896,51 € | 3 896,51 € | 18 239,60 € | 18 239,60 € | 5 845,68 € | 5 845,68 € | 0 € / 0 pt |
| LAMARTINE | interne | 0,00 € | 0,00 € | -602,06 € | -602,06 € | 0,00 € | 0,00 € | -602,06 € | -602,06 € | 0 € / 0 pt |
| LANDAIS - Communs - 10 Rue de l'Auxence BELLIGNE | interne | pas de phasage | | | | | | | | — |
| Laverie | interne | pas de phasage | | | | | | | | — |
| LOU | interne | 0,00 € | 0,00 € | -15,32 € | -15,32 € | 0,00 € | 0,00 € | -15,32 € | -15,32 € | 0 € / 0 pt |
| LOUISON APPT 1 (T2) | interne | 9 061,04 € | 9 061,04 € | -89,21 € | -89,21 € | 0,00 € | 0,00 € | 8 863,69 € | 8 863,69 € | 0 € / 0 pt |
| LOUISON APPT 2 (T2) | interne | 10 375,75 € | 10 375,75 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 10 192,73 € | 10 192,73 € | 0 € / 0 pt |
| LOUISON APPT 3 (T4) | interne | 9 761,86 € | 9 761,86 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 9 347,43 € | 9 347,43 € | 0 € / 0 pt |
| LOUISON APPT 4 (STUDIO) | interne | 6 883,07 € | 6 883,07 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 8 193,47 € | 8 193,47 € | 0 € / 0 pt |
| MAUDUIT | interne | 18 262,44 € | 18 262,44 € | 1 996,12 € | 1 996,12 € | 28 722,43 € | 28 722,43 € | 1 973,66 € | 1 973,66 € | 0 € / 0 pt |
| METOIS | interne | 83 589,30 € | 83 589,30 € | 75 492,55 € | 75 492,55 € | 82 696,92 € | 82 696,92 € | 77 974,64 € | 77 974,64 € | 0 € / 0 pt |
| MONTILLERS (DEVIS COMPLÉMENTAIRE) | interne | 11 304,72 € | 11 304,72 € | -327,30 € | -327,30 € | -221,68 € | -221,68 € | 10 677,19 € | 10 677,19 € | 0 € / 0 pt |
| MONTILLERS APPT 1 (T3) | interne | 14 751,39 € | 14 751,39 € | -5 548,75 € | -5 548,75 € | 10 007,92 € | 10 007,92 € | 1 465,32 € | 1 465,32 € | 0 € / 0 pt |
| MONTILLERS APPT 2 (T2) | interne | 16 034,09 € | 16 034,09 € | 1 106,15 € | 1 106,15 € | 9 039,16 € | 9 039,16 € | 9 775,22 € | 9 775,22 € | 0 € / 0 pt |
| MONTILLERS APPT 3 (STUDIO) | interne | 10 017,08 € | 10 017,08 € | 177,79 € | 177,79 € | 606,49 € | 606,49 € | 9 794,54 € | 9 794,54 € | 0 € / 0 pt |
| MONTILLERS APPT 4 (T2) | interne | 16 083,93 € | 16 083,93 € | 1 107,53 € | 1 107,53 € | 2 516,77 € | 2 516,77 € | 16 293,68 € | 16 293,68 € | 0 € / 0 pt |
| OBRAS - Communs - 7 Rue Fontevrault La Flèche | interne | pas de phasage | | | | | | | | — |
| PAC SST - 21 Rue de la Mare 49620 Mauges-sur-loire | interne | pas de phasage | | | | | | | | — |
| Parties communes — Communs | interne | pas de phasage | | | | | | | | — |
| PASSAGE CÂBLE | interne | 338,40 € | 338,40 € | 659,66 € | 659,66 € | 900,00 € | 900,00 € | 659,66 € | 659,66 € | 0 € / 0 pt |
| PROD'HOMME LES PONTS DE CE | interne | 13 500,00 € | 13 500,00 € | 10 404,00 € | 10 404,00 € | 10 404,00 € | 10 404,00 € | 13 500,00 € | 13 500,00 € | 0 € / 0 pt |
| PROD'HOMME LES PONTS DE CE (DEVIS COMPLÉMENTAIRE) | interne | 655,20 € | 655,20 € | 0,00 € | 0,00 € | 0,00 € | 0,00 € | 655,20 € | 655,20 € | 0 € / 0 pt |
| R+1 T2 — Aristide Briand – R+1 | interne | pas de phasage | | | | | | | | — |
| R+2 T2 — Aristide Briand – R+2 | interne | pas de phasage | | | | | | | | — |
| RDC - T2 — Aristide Briand – RDC | interne | pas de phasage | | | | | | | | — |
| Réhabilitation Appartement | interne | pas de phasage | | | | | | | | — |
| Rénovation parties communes — Communs | interne | pas de phasage | | | | | | | | — |
| Rénovation T2 — Rénovation T2 Saint Blaise | interne | pas de phasage | | | | | | | | — |
| ROLAND | interne | 345,61 € | 345,61 € | 500,31 € | 500,31 € | 813,71 € | 813,71 € | 500,31 € | 500,31 € | 0 € / 0 pt |
| ROLAND - PLANCHER | interne | 1 367,53 € | 1 367,53 € | 2 127,10 € | 2 127,10 € | 3 606,24 € | 3 606,24 € | 2 127,10 € | 2 127,10 € | 0 € / 0 pt |
| Sablé Île – R+2 appartement 1 (lot 06) - 43 rue de l'Île | interne | pas de phasage | | | | | | | | — |
| Sablé Île – R+2 appartement 1 (lot 06) – reprise en T2 | interne | pas de phasage | | | | | | | | — |
| Sablé Île – R+2 appartement 2 (lot 05) - 43 rue de l'Île | interne | pas de phasage | | | | | | | | — |
| Sablé Île – RDC (lot 02) - 43 rue de l'Île | interne | pas de phasage | | | | | | | | — |
| Studio — Studio | interne | pas de phasage | | | | | | | | — |
| Studio Saint Blaise | interne | pas de phasage | | | | | | | | — |
| TOM & CAMILLE R+1 | interne | 14 499,60 € | 14 499,60 € | -3 231,55 € | -3 231,55 € | 21 044,11 € | 21 044,11 € | -3 286,78 € | -3 286,78 € | 0 € / 0 pt |
| TOM & CAMILLE R+2 | interne | 14 186,57 € | 14 186,57 € | -3 711,39 € | -3 711,39 € | 28 434,74 € | 28 434,74 € | -5 396,71 € | -5 396,71 € | 0 € / 0 pt |
| TOM & CAMILLE RDC | interne | 13 384,00 € | 13 384,00 € | -4 819,02 € | -4 819,02 € | 22 593,87 € | 22 593,87 € | -6 714,10 € | -6 714,10 € | 0 € / 0 pt |
| TOURBOUTON 101 | interne | 10 924,39 € | 10 924,39 € | 5 322,87 € | 5 322,87 € | 11 548,34 € | 11 548,34 € | 9 212,89 € | 9 212,89 € | 0 € / 0 pt |
| TOURBOUTON 102 | interne | 8 142,11 € | 8 142,11 € | 4 392,96 € | 4 392,96 € | 7 384,32 € | 7 384,32 € | 9 067,89 € | 9 067,89 € | 0 € / 0 pt |
| TOURBOUTON CO-LIVING | interne | 0,00 € | 0,00 € | -2 123,62 € | -2 123,62 € | 0,00 € | 0,00 € | -2 132,04 € | -2 132,04 € | 0 € / 0 pt |
| VERRON Jean-René — Clim salon | interne | pas de phasage | | | | | | | | — |

## Simulation PROD'HOMME LES PONTS DE CE (en mémoire, rien n'est écrit)

Le chantier est aujourd'hui « Interne » en base. On le calcule comme s'il était « Sous-traité ». Le montant de 9 000,00 € HT est un **montant fictif de test**, pas le contrat réel.

| Cas | Vendu HT | Heures prévues | Marge prévue | Production | Marge à l'avancement | Marge à terminaison | Marge probable |
|---|---:|---:|---|---:|---:|---|---|
| Interne (réel, aujourd'hui) | 13 500,00 € | 0h | +13 500 € | 10 404,00 € | 10 404,00 € | +13 500 € | +13 500 € |
| Sous-traité, sans montant (simulation) | 13 500,00 € | sans objet — chantier sous-traité | montant sous-traité non renseigné | 10 404,00 € | 10 404,00 € | montant sous-traité non renseigné | montant sous-traité non renseigné |
| Sous-traité, montant fictif de test 9 000,00 € (simulation) | 13 500,00 € | sans objet — chantier sous-traité | +4 500 € | 10 404,00 € | 10 404,00 € | +4 500 € | +4 500 € |

Explication affichée (sous-traité, montant fictif) : 13 500 € − 9 000 € (montant sous-traité) = 4 500 €
Alerte sans montant : Chantier sous-traité : montant sous-traité non renseigné. Marge prévue, à terminaison et probable non calculables.

Suite de la tâche 10 (12/12/2026, après l'accord de François) :
- Vérifié avant : objets absents en base, dépendances présentes, attributs
  du hook de connexion identiques à la production ; SQL relu en entier.
- Migration `20261212065940_acces_sous_traitant` appliquée. Après : version
  enregistrée ; hook rejoué sur les vrais comptes : 16 collaborateurs sur 16
  et 2 clients Invest sur 2 reçoivent la même étiquette qu'avant ; faux jeton
  sous-traitant sans compte (transaction annulée) : 0 chantier, 0 phasage,
  0 fournisseur lus, fonctions refusées. Aucun compte sous-traitant créé.
- Contrôles : 21 sur 21 verts, dont la preuve d'isolement ; fusion,
  déploiement réussi, application ouverte.

### Tâche 11 — en ligne le 12/12/2026 (demande de fusion #596)

- Nouvel onglet Réglages > Personnes & accès > « Accès sous-traitants » (réservé aux administrateurs) : créer un accès rattaché à une fiche fournisseur marquée sous-traitant, avec l'un des trois modes (e-mail + mot de passe, lien envoyé par e-mail, identifiant sans e-mail) ; désactiver / réactiver ; redéfinir le mot de passe.
- Aucune ligne n'est créée dans la liste des utilisateurs (décision de François). Une adresse déjà utilisée par un collaborateur, un client Invest ou un autre compte est refusée.
- Ni `src/access.js` ni les rôles ni les policies n'ont été modifiés : pas d'arrêt nécessaire. Les droits en base avaient été posés et validés à la tâche 10.
- Fonction serveur `admin-sous-traitants` déployée sur Supabase le 12/12/2026 (contrôle du jeton activé, réservée aux administrateurs actifs, même contrôle que la gestion des collaborateurs).
- Vérifié : tous les contrôles GitHub verts, déploiement terminé, l'application s'ouvre (page de connexion).
- Limites connues : un sous-traitant ne peut pas encore entrer dans l'application tant que la tâche 12 (son espace) n'est pas en ligne — l'écran de connexion le cherche aujourd'hui dans la liste des collaborateurs. Le « lien par e-mail » utilise l'invitation Supabase standard. À vérifier hors projet : l'envoi d'e-mail du bouton « réinitialiser le mot de passe » des collaborateurs.
- Aucun accès sous-traitant réel n'a encore été créé : le critère « accès du sous-traitant de PROD'HOMME créé » sera rempli quand François aura créé la fiche et l'accès, après la tâche 12.

### Tâche 9 — en ligne le 12/12/2026 (demande de fusion #595), reprise appliquée

- État réel en base (12/12) : les 2 chantiers PROD'HOMME sont « interne ». Le principal a 9 ouvrages : 8 portent une tâche sans nom à 100 %, la Peinture (3 096 €) n'en a aucune. Aucun pointage. Le complémentaire n'a aucune tâche. Aucune fiche fournisseur n'est marquée sous-traitant.
- Ce que fera la reprise : sauvegarde (`sauvegarde_20261212_reprise_prodhomme_chantiers`, 2 lignes ; `sauvegarde_20261212_reprise_prodhomme_phasages`, 1 ligne) ; passage des 2 chantiers en « sous-traité » ; sur les 8 ouvrages, la tâche sans nom est remplacée par « Réalisé par le sous-traitant » au même pourcentage ; la Peinture reste à 0 %. Sous-traitant et montant restent vides tant que François ne les a pas donnés.
- Essai sur la vraie base, en transaction annulée (12/12) : concluant. 2 chantiers, 1 phasage, 8 lignes de journal (classées « reconstitution », hors mouvements du Bilan), 1 ligne d'historique. Avancement 77 % → 77 % ; production 10 404 € → 10 404 € (au 11/12 : 0 € → 0 €) ; complémentaire 0 % → 0 %. Autres chantiers, phasages, journal, fournisseurs, opérations, réglages, pointages : identiques. Sauvegardes protégées (réservées aux collaborateurs). Vérifié ensuite : rien n'est resté en base.
- Effet attendu : la marge prévue des deux chantiers affichera « montant sous-traité non renseigné » tant que le montant n'est pas saisi.
- Retour arrière prêt : `sql/202612_reprise_prodhomme_sous_traite_rollback.sql`.
- Appliquée le 12/12 après accord de François (migration `20261212092146_reprise_prodhomme_sous_traite`). Avant : état identique à l'essai (2 chantiers « interne », pas de sauvegarde). Contenu identique au bloc essayé.
- Après, vérifié sur la base : 2 chantiers « sous-traité » ; 1 phasage modifié ; journal PROD'HOMME 16 lignes dont 8 « reconstitution » (+8) ; sauvegardes `sauvegarde_20261212_reprise_prodhomme_chantiers` (2 lignes) et `sauvegarde_20261212_reprise_prodhomme_phasages` (1 ligne) ; copie des chantiers dans les réglages à jour.
- Tableau avant / après (vraie base) : PROD'HOMME LES PONTS DE CE, avancement 77 % → 77 %, production 10 404,00 € → 10 404,00 € ; complémentaire 0 % → 0 %. Aucun autre chantier touché.
- Reste à faire : nom du sous-traitant (Mickaël) et montant HT de son contrat, que François demande à Loris. D'ici là, la marge prévue affiche « montant sous-traité non renseigné ».
- Vérifié : contrôles GitHub verts, déploiement terminé, l'application s'ouvre.

### Tâche 12 — en ligne le 12/12/2026 (demande de fusion #599)

- À la connexion, un sous-traitant est reconnu et envoyé vers son espace (`/espace-sous-traitant`), pensé pour le téléphone ; il ne peut ouvrir aucun écran collaborateur. Les clients Invest vont toujours sur leur espace client ; les collaborateurs ne voient aucun changement. `src/access.js` n'est pas modifié.
- Il y voit ses chantiers en cours, puis ses archivés marqués « Archivé ». Pour chacun : adresse, dates d'intervention, montant de son contrat, plans, ouvrages avec quantité. Aucun prix Profero.
- Il saisit l'avancement par ouvrage (curseur ou %), enregistré avec son nom au journal. « À confirmer » si l'avancement n'est pas connu ; explication si les ouvrages ne sont pas prêts. Saisie fermée sur un chantier archivé.
- Fiche chantier, bloc « Exécution » : nouveau champ « Consignes pour le sous-traitant ». Colonne `chantiers.consignes_sous_traitant` ajoutée en base (migration purement additive `20261212074514_chantiers_consignes_sous_traitant`, vérifiée avant : colonne absente ; après : enregistrée comme appliquée, l'application s'ouvre).
- Appliquée le 12/12 après accord de François (`20261212092631_sous_traitant_chantier_consignes`, fichier renommé avec la #606). Vérifié après : fonction protégée inchangée dans ses droits (propriétaire postgres, aucun accès anonyme), renvoie désormais les consignes. Avant accord : `20261212160100_sous_traitant_chantier_consignes.sql` modifie la fonction protégée qui montre sa fiche au sous-traitant, pour y ajouter les consignes. Vérifié le 12/12 contre la version en base : seuls ajouts, la lecture de la colonne consignes et le champ « consignes » dans la réponse ; mêmes contrôles d'identité, mêmes filtres, aucun prix, mêmes droits. Tant qu'elle n'est pas appliquée, l'espace affiche « consignes bientôt disponibles ».
- Vérifié : tous les contrôles GitHub verts, déploiement terminé, l'application s'ouvre (page de connexion).
- Points d'attention : les liens de connexion envoyés depuis Réglages arrivent sur la page d'accueil, qui aiguille le sous-traitant vers son espace. Le formulaire public `/rapport` reste ouvert sans connexion, comme aujourd'hui.

### Tâche 13 — en ligne le 12/12/2026 (demande de fusion #606)

- Prêt : dans son espace, le sous-traitant envoie un compte rendu de journée (date, texte, jusqu'à 20 photos), dépose ses factures (PDF ou photo) et ses documents (décennale, URSSAF, Kbis…). Il voit l'historique de ses envois, sans montant. Côté Profero : bloc « Envois du sous-traitant » sur la fiche chantier.
- Chemin d'une facture : dépôt dans le dossier privé des factures existant → contrôle du fichier par la fonction serveur → entrée dans « À attribuer » du rapprochement, chantier et nature « sous-traitance » proposés. Doublon refusé.
- Aucun nouveau dossier de fichiers ni règle Storage modifiée. Aucune écriture dans invest_dossier_etapes.
- Changements de droits à valider : 2 tables (`sous_traitant_depots`, `sous_traitant_comptes_rendus`) réservées aux collaborateurs ; 3 colonnes sur la liste « À attribuer » ; 4 fonctions protégées limitées aux chantiers du sous-traitant (`sous_traitant_preparer_depot`, `sous_traitant_confirmer_depot` appelable par le serveur seulement, `sous_traitant_envoyer_compte_rendu`, `sous_traitant_mes_envois`) ; fonction serveur `sous-traitant-depot`.
- Fichiers : migration `20261212092942_sous_traitant_envois.sql` (préparée sous 20261212180000), retour arrière `sql/202612_sous_traitant_envois_rollback.sql`.
- 106 contrôles GitHub verts. Pas d'essai sur données réelles : aucun compte sous-traitant n'existe encore.
- Appliquée le 12/12 après accord de François. Avant : vérifié que les 2 tables, les 3 colonnes et les 4 fonctions n'existaient pas, et que tout ce qu'elles utilisent existe. Après, vérifié sur la base : migration enregistrée (20261212092942) ; les 2 tables portent `profero_collaborateurs_seulement` (restrictive) et la lecture bureau ; aucun droit d'écriture directe ; les 4 fonctions protégées ont un chemin de recherche vide, aucune n'est ouverte aux visiteurs anonymes, `sous_traitant_confirmer_depot` n'est appelable que par le serveur ; les 47 factures « À attribuer » existantes sont marquées « import ».
- Fonction serveur `sous-traitant-depot` déployée (connexion obligatoire).
- Vérifié : contrôles GitHub verts, déploiement terminé, l'application s'ouvre.
- Non testé sur données réelles : aucun compte sous-traitant n'existe encore (il sera créé quand le nom du sous-traitant de PROD'HOMME sera connu).

## Synthèse de fin de projet (12/12/2026)

Toutes les tâches (1 à 13, et 6b) sont en ligne.

**Pour les conducteurs de travaux et le bureau**
- Un chantier peut être marqué « Sous-traité » sur sa fiche, bloc « Exécution » : sous-traitant, montant HT du contrat, dates d'intervention, consignes. Sur une opération, « Tout sous-traiter » le fait en une fois, et un badge « Sous-traitée » s'affiche.
- L'avancement d'un chantier sous-traité se saisit en % sur chaque ouvrage, dans le Phasage. Plus besoin de tâches sans nom.
- Dans le planning, le chantier sous-traité devient une barre « Sous-traitant » aux dates d'intervention. On ne peut plus y placer nos ouvriers.
- Les factures d'un sous-traitant s'imputent à son chantier en « Sous-traitance », sans fausse alerte de TVA. Une facture déposée par le sous-traitant arrive dans « À attribuer » avec le chantier proposé.
- La fiche chantier montre les envois du sous-traitant : comptes rendus, photos, factures, documents.

**Pour les ouvriers**
- Un chantier sous-traité n'apparaît plus dans leur espace : ni chantiers, ni phases, ni demandes de matériel, ni « J'ai fait autre chose ». Il n'apparaît plus non plus dans les commandes ni dans les objectifs de la semaine. Les heures déjà saisies restent comptées.

**Pour le sous-traitant (nouveau)**
- Un accès se crée dans Réglages > Personnes & accès > Accès sous-traitants. Il est réservé aux administrateurs.
- Sur son téléphone, le sous-traitant voit ses seuls chantiers, sans aucun prix Profero. Il y lit les consignes et les plans, saisit son avancement et envoie un compte rendu de journée avec photos. Il y dépose aussi ses factures et ses documents (décennale, URSSAF, Kbis…).

**Pour la direction**
- Marge prévue d'un chantier sous-traité = vendu HT − montant du contrat. Sans montant saisi, l'application écrit « montant sous-traité non renseigné », jamais 0 €.
- Les chiffres sont les mêmes sur la fiche, l'opération, le Bilan, les relevés et le Phasage.

**Chiffres avant / après (vraie base)**
- 85 chantiers internes : écart 0 € et 0 point de marge sur tous les indicateurs (tableau complet à la tâche 5).
- PROD'HOMME LES PONTS DE CE : avancement 77 % → 77 %, production 10 404,00 € → 10 404,00 €. La marge prévue passe de 13 500 € (calcul « interne », sans coût) à « montant sous-traité non renseigné », en attendant le montant du contrat.

**Points en suspens**
- Sous-traitant de PROD'HOMME : NOVACAZA (Michaël OWANGA), fiche créée et rattachée le 12/12. Régime de TVA : autoliquidation (16/12). Restent : montant HT de son contrat, création de son accès.
- Deux critères pas encore testés sur données réelles, faute de compte sous-traitant : « Peinture à 50 % saisie par le sous-traitant » et « facture déposée visible dans le rapprochement ».
- Constat hors projet corrigé le 12/12 avec l'accord de François : les 4 tables sans protection « réservé aux collaborateurs » l'ont reçue (migration `20261212100711_collaborateurs_seulement_4_tables`). Plus aucune table n'en manque.
- Comptabilisation de la franchise et de l'autoliquidation de TVA : à faire confirmer par le comptable.

**Entrées ajoutées dans le journal des mises à jour**
- Chantiers sous-traités : on peut indiquer qu'un chantier est confié à un sous-traitant
- Chantiers sous-traités : ils ne sont plus proposés à nos équipes
- Opérations : badge « Sous-traitée » et bouton « Tout sous-traiter »
- Chantier sous-traité : l'avancement se saisit en % directement sur chaque ouvrage
- Rapprochement factures : la facture d'un sous-traitant s'impute à son chantier, sans fausse alerte de TVA
- Planning : un chantier sous-traité devient une barre « Sous-traitant »
- Chantier sous-traité : la marge se lit contre le montant payé au sous-traitant
- Réglages : créer et couper les accès des sous-traitants
- Espace sous-traitant : le sous-traitant suit ses chantiers et saisit son avancement depuis son téléphone
- Espace sous-traitant : photos, compte rendu de journée, dépôt des factures et des documents
