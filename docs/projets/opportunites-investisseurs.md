# Projet : Opportunités investisseurs (Profero Invest)

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

Dossier de conception (audit, architecture, modèle de données, maquettes,
variantes graphiques, risques, plan) : https://claude.ai/artifact/QGMWjKBvnefqDjjhonnaJ1

> Les sections de Matthieu reprennent son cahier des charges du 30/11/2026 et
> ses réponses aux sept questions du dossier de conception, données le même
> jour. Matthieu a lu et validé le dossier de conception le 30/11/2026.

---

<!-- Sections de Matthieu : Claude ne les modifie jamais. -->

## Objectif métier

Les consultants de Profero Invest repèrent chaque jour des biens à potentiel.
Le module « Opportunités investisseurs » transforme un bien du stock en
opportunité commerciale : fiche commerciale, image de diffusion 1080×1350,
mémorandum PDF de 4 à 6 pages, texte de publication et, plus tard, une page
individuelle.

Ces supports sont diffusés dans des groupes et communautés d'investisseurs. Le
module sert à capter de nouveaux clients, et les investisseurs intéressés sont
rattachés au CRM existant, sans doublon.

Le travail fonctionne dans les deux sens :
- d'un client vers un bien ;
- d'un bien vers les investisseurs susceptibles d'être intéressés.

Le module est intégré à l'application Profero. Il est relié au stock, aux
analyses financières et au CRM, et il ne demande aucune double saisie.

## Règles et invariants

**Validation et diffusion**
- **Validation** : seuls les rôles **admin** et **direction** valident une
  opportunité. Commercial et conseiller la préparent. Celui qui prépare ne
  peut pas valider sa propre opportunité.
- **Versions figées** : ce qui est diffusé est une version validée, qui ne
  change jamais après validation. Un support déjà diffusé n'est jamais modifié
  en silence. Une modification du bien source fait passer l'opportunité en
  « à actualiser » et bloque toute nouvelle diffusion jusqu'à une nouvelle
  version validée. Chaque version a une date de validité.

**Confidentialité**
- **Trois niveaux** : interne, dossier investisseur qualifié, public. Les
  données publiques sont construites **côté serveur**, par liste blanche.
  Masquer une donnée à l'écran ne suffit jamais.
- **Adresse exacte** : jamais publique. Elle n'est communiquée qu'au stade
  « dossier investisseur qualifié », après un engagement de confidentialité
  ou une mission signée.
- **Jamais diffusés hors interne** : vendeur, agence, lien d'annonce,
  commentaires internes, historique de négociation, prix négocié.

**Chiffres**
- **Honoraires Profero Invest** : comptés dans les frais, donc dans
  l'investissement global affiché, sur une ligne distincte.
- **Aucun frais compté deux fois** : le frais d'agence suit le prix FAI ou net
  vendeur, et les imprévus restent dans les travaux.
- **Aucune donnée financière inventée** pour compléter un dossier. Une donnée
  absente s'affiche « à confirmer » et bloque la validation si elle doit
  figurer sur un support. Chaque donnée porte sa nature : réelle, estimée,
  calculée ou à confirmer.
- Rentabilités, marges et cash-flows sont présentés comme des **estimations
  prévisionnelles non garanties**, sur chaque support, sans possibilité de
  retirer cette mention.

**Charte et calcul**
- **Charte graphique** : bleu nuit et or du groupe. La variante **A Prestige**
  sert à l'image de diffusion, la variante **C Analyste** au mémorandum. Les
  consultants ne changent ni les couleurs, ni la typographie, ni la structure.
  Les modèles se règlent dans la configuration admin.
- **Moteur de calcul unique** : on extrait d'abord le moteur du Simulateur à
  l'identique (écart 0 € sur les vrais biens), puis on le complète. Règle
  `CLAUDE.md` : « même chiffre = même service ».

**Règles de `CLAUDE.md`**
- policy `profero_collaborateurs_seulement` sur toute nouvelle table ;
- modules purs `.mjs` ;
- scripts `verif-*.mjs` branchés dans un workflow ;
- entrée dans `journalMaj.js` ;
- page déclarée dans `src/access.js` ;
- aucun exemple fictif présenté comme réel.

## Hors périmètre

- Profero Rénovation et l'espace ouvrier : on ne les touche pas.
- Pas d'application indépendante, ni de modèles de documents externes.
- Aucune modification des fonctionnalités actuelles sans justification notée
  dans le journal. Les correctifs de la phase 1b sont justifiés dans le
  dossier de conception.
- Reportés à plus tard, mais l'architecture doit les permettre :
  - catalogue public ;
  - espace investisseur ;
  - campagnes ;
  - notifications aux investisseurs ;
  - rapprochement automatique ;
  - rédaction assistée par IA.

## Description des étapes

1. **Phase 1b · Socle**
   - Schéma des tables Invest d'origine décrit dans une migration, sans aucun
     changement en base.
   - Moteur de calcul unique `calculOperation.mjs`, extrait du Simulateur à
     l'identique, puis complété : frais d'agence, mobilier, vacance, assurance
     emprunteur, achat-revente, division.
   - Correctifs : le formulaire du bien n'écrase plus le coût total ; la fiche
     client ne transmet plus le prix négocié ni le budget travaux ; la
     normalisation du téléphone fonctionne.
2. **Phase 2 · Gestion des opportunités**
   - Tables, page « Opportunités » (cartes et tableau, filtres).
   - Bouton « Créer une opportunité investisseur » dans la fiche bien, avec
     pré-remplissage.
   - Statuts, checklist, validation, versions figées, détection des
     modifications du bien.
3. **Phase 3 · Générateur documentaire**
   - Photos retenues copiées dans un bucket ; éditeur avec aperçu ; réglages
     admin.
   - Fiche une page, mémorandum, image 1080×1350, texte de publication.
   - Registre des supports générés et des diffusions réelles.
4. **Phase 4 · Intégration CRM**
   - Intérêts investisseur × opportunité (plusieurs à plusieurs),
     rapprochement sans doublon avec les prospects et les clients.
   - Carte « Opportunités » dans les fiches prospect et client.
   - Recherche des investisseurs compatibles.
5. **Phase 5 · Commercialisation avancée**
   - Page individuelle `/o/:jeton`, activable et désactivable, avec aperçu
     WhatsApp.
   - Formulaire d'intérêt vers une table d'attente.
   - Tableau de bord commercial et statistiques.

## Validation automatique

- Règle par défaut de `CLAUDE.md`, avec les arrêts obligatoires.
- **Fin de chaque phase** : arrêt pour démonstration à Matthieu sur un vrai
  bien du stock, choisi par lui.
- **Avant la phase 5** : arrêt pour confirmer que l'avis juridique sur la
  diffusion publique est réglé. Réponse de Matthieu du 30/11/2026 : « RAS,
  OK ».

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Schéma d'origine décrit dans une migration (`invest_biens`, `invest_propositions`, `invest_prospects`, `invest_clients`), par introspection | en ligne | auto (description sans effet en base) | fichier dans `sql/` (voir journal) ; tables créées sur PGlite ; `verif` vert | #324 |
| 2 | `calculOperation.mjs` extrait du Simulateur à l'identique ; Simulateur branché dessus | en ligne | auto | tableau avant / après sur tous les vrais biens : 0 € d'écart (225 simulations, 92 biens) | #327 |
| 3 | Compléments du moteur : frais d'agence (FAI / net vendeur), mobilier, vacance, assurance emprunteur, achat-revente, division ; nature de chaque donnée | en ligne | auto | tests des formules ; « donnée absente = non évaluable » ; écarts expliqués (225 simulations réelles : 155 identiques, 70 expliquées, 0 inexpliquée) | #329 |
| 4 | Correctifs : `cout_total` non écrasé, fiche client sans prix négocié ni travaux, normalisation du téléphone | en ligne | auto, avec tableau avant / après | tableau avant / après (92 biens : 87 auraient été écrasés, 0 chiffre modifié) ; téléphone testé sur 12 formats français + étrangers | #332 |
| 4b | Réponses de Matthieu du 30/11/2026 appliquées au calcul des opportunités : honoraires, raccordements et loyer de lot à 0 → « à confirmer » ; aucune valeur de départ pour la vacance et l'assurance emprunteur | en ligne | auto | tests fictifs des trois réponses ; export réel : 225 simulations, 154 identiques, 71 expliquées, 0 inexpliquée | #333 |
| — | **Démonstration fin de phase 1b** | en ligne (faite le 30/11/2026) | arrêt | Matthieu a vu la démonstration ; demande une fiche client plus esthétique (tâche 4c) | |
| 4c | Refonte esthétique de la fiche client du Simulateur selon la charte du groupe ; base réutilisable pour les supports de la phase 3 | en ligne | auto | aperçu validé par Matthieu ; contrôle `verif-invest-fiche-client` vert | #334 |
| 5 | Tables `invest_opportunites`, `_versions` et journal, policies, page dans `access.js` | en ligne | **arrêt obligatoire (droits)** | PGlite : un compte portail ne lit rien ; une version validée refuse toute modification | #335 |
| 6 | Liste des opportunités (cartes, tableau, filtres) | en ligne | auto | contrôle `verif-invest-opportunites-liste` (données fictives) ; page affichée en production | #336 |
| 7 | Bouton dans la fiche bien et pré-remplissage avec la nature de chaque donnée | en ligne | auto | contrôle `verif-invest-opportunites-creation` vert (données fictives) ; création à essayer par Matthieu sur un vrai bien | #337 |
| 8 | Transitions, checklist, validation (admin, direction, pas le préparateur), empreinte et écarts | en ligne (SQL appliqué par Matthieu, trigger vérifié) | auto + arrêt droits | contrôle `verif-invest-opportunites-validation` (28 contrôles, données fictives) ; modifier les travaux fait passer en « à actualiser » | #338 |
| 8b | Décision de Matthieu du 30/11/2026 : un admin peut valider sa propre version (confirmation à l'écran + événement `validation_par_preparateur`) ; direction toujours soumise à la règle | en ligne (SQL appliqué par Matthieu, fonction vérifiée sans SECURITY DEFINER, règle présente) | auto + arrêt droits | contrôle `verif-invest-opportunites-validation` étendu (admin préparateur OK ; direction, commercial, conseiller refusés) | #339 |
| 8c | Retour de démonstration du 30/11/2026 : message et bouton vers le Simulateur quand logements / loyers manquent ; « Reprendre les chiffres de la simulation » sur un brouillon ; boutons d'action sur une ligne | en ligne | auto | contrôle `verif-invest-opportunites-reprise` (données fictives) ; aucun SQL | #341 |
| 8d | Retour de démonstration du 30/11/2026 : envoi en validation refusé si la checklist est incomplète ; bandeau « la simulation a changé depuis ce brouillon » ; reprise permise en attente de validation (retour automatique en préparation) | en ligne | auto | contrôle `verif-invest-opportunites-reprise` étendu (13 contrôles, données fictives) ; aucun SQL | #346 |
| — | **Démonstration fin de phase 2** | en ligne : réussie le 30/11/2026 (création, complément, validation sur un vrai bien) ; le bandeau « à actualiser » n'a pas encore été vérifié par Matthieu | arrêt | | |
| 9 | Photos retenues copiées dans le bucket `invest-opportunites` | en ligne (SQL appliqué par Matthieu le 30/11/2026 : bucket privé, 4 policies, restrictive ; migration `20261130190000` enregistrée) | auto + arrêt droits | contrôle `verif-invest-opportunites-photos` (bucket privé, policies, aucun accès client ni anonyme, règles de sélection ; données fictives) | #340 |
| 10 | Éditeur, aperçu en direct, réglages admin des modèles ; photos figées dans la version validée | en ligne | auto | contrôle `verif-invest-opportunites-editeur` (33 contrôles, données fictives : liste blanche avec données pièges, mention obligatoire, indicateurs à confirmer non sélectionnables, photos figées, HTML sans donnée interdite) ; aperçu fiche A et image hors dépôt | #343 | |
| 11 | Fiche une page et mémorandum (impression A4, variante C) | en ligne | auto | mémorandum de 4 à 6 pages ; aucune clé interdite ; filigrane brouillon ; règles de diffusabilité (contrôle `verif-invest-opportunites-memorandum`, 28 contrôles, données fictives) | #345 |
| 12b | Décision de Matthieu du 30/11/2026 : fiches simplifiées (un bouton par usage : Fiche d'analyse, Fiche client, Commercialiser ce bien) et parcours guidé en six étapes dans l'opportunité | en ligne | auto | contrôle `verif-invest-opportunites-parcours` (données fictives) ; anciens boutons absents de la fiche bien ; aucun SQL | #347 |
| 12 | Image 1080×1350 (variante A) et texte de publication | en ligne | auto | PNG de 1080×1350 exactement (essai de rendu hors dépôt dans Chrome, données fictives) ; contrôle `verif-invest-opportunites-image-texte` (20 contrôles, données fictives) | #348 |
| 13 | Registre des supports générés et des diffusions | en ligne (SQL appliqué par Matthieu le 01/12/2026 : 2 tables, 2 policies restrictives et 2 permissives ; migration `20261130210000` enregistrée) | auto + arrêt droits | contrôle `verif-invest-opportunites-registre` (11 contrôles, données fictives) ; registre en ajout seul : régénérer n'écrase jamais une ligne | #351 |
| 13b | Décision de Matthieu du 01/12/2026 : conserver aussi les fichiers des supports diffusables (PDF, PNG, texte) dans le bucket ; lien « Ouvrir le fichier figé » | en ligne (SQL appliqué par Matthieu le 01/12/2026, vérification OK ; migration `20261201100000` enregistrée) | auto + arrêt (configuration de stockage) | contrôle `verif-invest-opportunites-fichiers` (12 contrôles, données fictives) ; aucune policy modifiée | #352 |
| — | **Démonstration fin de phase 3** | en ligne : Matthieu indique le 01/12/2026 « c'est ok pour le reste de mon côté » et demande de lancer la phase 4 | arrêt | | |
| 14 | Table des intérêts et fonction de rapprochement commune (e-mail, téléphone, nom ; prospects et clients) ; section « Investisseurs intéressés » dans l'opportunité ; compteur de la liste | en ligne (SQL appliqué par Matthieu le 01/12/2026, vérification OK ; migration `20261201150000` enregistrée) | auto + arrêt droits | contrôle `verif-invest-opportunites-interets` (18 contrôles, données fictives) : deux saisies dans des formats différents ne créent qu'une fiche ; un seul des deux (prospect / client) ; unicité par opportunité | #353 |
| 15 | Carte « Opportunités » dans les fiches prospect et client, prochaine action, historique ; rattachement des intérêts du prospect au client à la conversion | en ligne | auto | contrôle `verif-invest-opportunites-carte-crm` (données fictives) : la mise à jour prospect → client respecte « un seul des deux » et l'unicité ; doublon = celui du client conservé et signalé ; aucun SQL | #354 |
| 16 | Recherche des investisseurs compatibles (budget, zone, objectif) | en ligne | auto | contrôle `verif-invest-opportunites-compatibles` (données fictives) : aucun score sur une donnée absente ; fourchette ±15 % ; exclusions ; « Proposer » crée l'intérêt et l'historique ; aucun SQL | #357 | |
| — | **Démonstration fin de phase 4 et confirmation de l'avis juridique** | en ligne : phase 4 terminée (#354, #357) ; avis juridique confirmé par Matthieu le 01/12/2026 (voir journal) | arrêt | | |
| 17 | Page `/o/:jeton`, fonction serveur de lecture, aperçu WhatsApp | en ligne (#361 ; accord de Matthieu le 01/12/2026 sur la liste des champs publics ; vérification en production : un jeton inconnu répond « introuvable » (404)) | **arrêt obligatoire (surface publique, droits)** | un appel anonyme ne renvoie que la version publique ; une page désactivée répond « introuvable » (contrôle `verif-invest-opportunites-page-publique`, 28 contrôles, données fictives) | #361 |
| 18 | Formulaire d'intérêt vers la table d'attente (anti-spam, consentement) ; section « Demandes reçues » avec « Rapprocher » / « Ignorer » | en ligne (SQL appliqué par Matthieu le 01/12/2026, vérifications OK : RLS, 1 RESTRICTIVE + 1 PERMISSIVE, aucun droit anon ; migration 20261201170000 enregistrée ; secrets OPPORTUNITE_HMAC_SECRET et OPPORTUNITE_IP_SEL créés dans Vercel ; vérif prod : jeton inconnu → 404 sur la lecture et sur le formulaire) | **arrêt obligatoire (surface publique, droits, nouvelle table)** | contrôle `verif-invest-opportunites-formulaire` (27 contrôles, données fictives) : aucun accès anonyme à la table ; pièges, délai, consentement, limites, 404 identiques, rapprochement sans doublon | #363 |
| 19 | Tableau de bord commercial | en ligne | auto | contrôle `verif-invest-opportunites-tableau-bord` (données fictives) : mêmes lignes que la liste, « — » pour une lecture en échec ; aucun SQL | #359 |
| 20 | Analyses par consultant, canal, stratégie et période | en ligne | auto | contrôle `verif-invest-opportunites-analyses` (données fictives) : la somme d'une colonne retrouve l'indicateur du tableau de bord ; « non disponible » / « — » ; aucun SQL | #362 |
| 21 · correctif | Décision de Matthieu du 01/12/2026 : ne plus reprendre les textes du Simulateur (description, atouts, travaux, note interne) ni du dossier investisseur dans les textes publics ; avertissement à la nouvelle version ; point « Textes rédigés pour l'investisseur » dans la checklist | en ligne | auto | contrôles `verif-invest-opportunites-creation`, `-reprise`, `-validation` adaptés (données fictives) ; aucun SQL | #366 |
| 22 · logo | Demande de Matthieu du 01/12/2026 : logo du Groupe Profero (symbole doré + trois lignes de texte) à la place de l'ancien logo dans les documents Invest (fiche client, fiches A et C, mémorandum, image de diffusion, page publique, fichiers figés) | en ligne | auto | symbole extrait en taille native (241 × 220 px) de `groupe-profero-h.png` ; module pur `logoGroupe.mjs` (variantes foncé / clair, version courte sous 44 px) ; contrôles des supports adaptés (données fictives) ; aperçu hors dépôt validé à l'oeil ; aucun SQL | à renseigner |

## Journal des décisions
- **01/12/2026 — Tâche 22 (logo, demande de Matthieu).** Le logo « Groupe Profero » remplace le logo Profero Invest dans les documents Invest. Choix : le symbole « P » est recadré dans `groupe-profero-h.png` (seul fichier haute définition disponible : 241 × 220 px, pas de ré-agrandissement) ; les trois lignes sont du texte (nettes à toute taille). Fond foncé → variante foncée ; fond clair → variante claire. Les pastilles blanches derrière l'ancien logo (fiche A, image) disparaissent : le logo est posé directement sur le bleu nuit. Sous 44 px de haut, version courte « PROFERO GROUPE » (fiche client, mémorandum). Le logo de l'application et de la navigation, et Rénovation, ne changent pas. Les fichiers déjà figés ne sont pas réécrits.
- **01/12/2026 — Correctif 21 (décision de Matthieu, d'après une capture).** La description d'une
  opportunité reprenait le champ « description » de la simulation, que les consultants utilisent comme note
  interne ; le contrôle de confidentialité ne pouvait pas la reconnaître. Décisions : (1) plus AUCUNE reprise
  automatique des textes du Simulateur (description, atouts, travaux, note interne) ni du dossier investisseur ;
  description, points forts et risques restent vides, invite « À rédiger pour l'investisseur ». (2) Les textes
  des opportunités déjà créées ne sont pas modifiés (pas de reprise de données). (3) À la préparation d'une
  nouvelle version, avertissement si la description est identique à un texte de la source. (4) Neuvième point
  de checklist, automatique : « Textes rédigés pour l'investisseur ». Précisions de mise en oeuvre : la
  comparaison ignore casse, accents et espaces ; elle porte sur titre, accroche et description ; sans
  simulation disponible, seules les règles de contenu (vide, « TEST », moins de 10 caractères) s'appliquent.


- **30/11/2026** — Réponses de Matthieu aux questions du dossier de conception :
  1. Admin et direction valident.
  2. Cadre juridique : « RAS, OK ».
  3. Honoraires Profero comptés dans les frais.
  4. Phase 1b acceptée.
  5. Variantes A (image) et C (mémorandum).
  6. Adresse exacte seulement au stade qualifié.
  7. Fichier projet créé.
- **30/11/2026** — Constats de l'audit, vérifiés dans le code :
  - `FormulaireBien` réécrit `cout_total = prix_vente + prix_travaux` (`Biens.jsx:1641`, `:1655`) ;
  - `genererFicheClient` transmet `prixNegocie` et `budgetTravaux` malgré son commentaire (`Simulateur.jsx:727` contre `:751`) ;
  - `findExistingClient` : la normalisation du téléphone est sans effet (`Prospection.jsx:4288`).

- **30/11/2026** — Tâche 1 débloquée : Matthieu a lancé lui-même la requête
  d'introspection (lecture seule) et fourni le résultat ; Claude n'accède pas à
  la base.
- **30/11/2026** — Décision de pilotage (tâche 1) : la description du schéma
  d'origine va dans `sql/202611_invest_schema_origine_description.sql`, et non
  dans `supabase/migrations/`. Raison : ces tables existent déjà en production
  et le fichier est sans effet ; il n'y a donc rien à appliquer ni à
  enregistrer en production, et aucun besoin de la CLI Supabase. La preuve de
  réussite « migration enregistrée » de la tâche 1 est remplacée par « fichier
  dans `sql/`, vérifié sur PGlite ».

- **30/11/2026** — Tâche 2 : l'export réel des simulations (92 biens, requête
  en lecture seule lancée par Matthieu, fichier gardé hors du dépôt) a été
  fourni pendant la tâche ; la preuve avant / après a donc été faite en local
  avant fusion (exception à « pas de script local » : ces données ne peuvent
  pas tourner sur GitHub).
- **30/11/2026** — Tâche 2 : pas d'entrée dans `journalMaj.js` (le journal ne
  recense que les changements visibles par les utilisateurs ; celui-ci ne
  l'est pas).

- **30/11/2026** — Tâche 3 : le calcul des opportunités vit dans un module
  voisin, `src/Invest/calcul/calculOpportunite.mjs`, et non dans
  `calculOperation.mjs`. Raison : `calculOperation.mjs` est la copie prouvée à
  l'identique du Simulateur (avec ses valeurs par défaut), alors que le calcul
  des opportunités applique la règle « aucune donnée inventée ». Les deux
  partagent les mêmes briques (mensualité, lots, barème de gestion). Le
  Simulateur n'est pas modifié.
- **30/11/2026** — Tâche 3 : deux familles de données. Les données de base
  (prix, notaire, travaux, honoraires, raccordements, loyers, taxe foncière,
  assurance, gestion, provision, comptabilité, financement…) rendent
  l'indicateur « non évaluable » quand elles manquent. Les postes qui peuvent
  ne pas exister dans une opération (frais d'agence, mobilier, frais
  financiers, vacance, charges non récupérables, assurance emprunteur) ne sont
  pas comptés quand ils manquent, mais restent signalés « à confirmer » sur
  chaque indicateur qui en dépend ; la checklist de validation (tâche 8) devra
  les exiger (0 s'il n'y en a pas). Raison : sans cela, aucune simulation
  existante (qui ne connaît pas ces postes) n'aurait d'investissement global,
  et le coût total du Simulateur ne serait plus retrouvé.
- **30/11/2026** — Tâche 3 : l'export réel du 30/11/2026 a de nouveau servi en
  local (résultat détaillé hors dépôt). Pas d'entrée dans `journalMaj.js` :
  rien de visible pour les utilisateurs.

- **30/11/2026** — Tâche 4, coût total : le formulaire « Modifier le bien »
  n'a **aucun champ** de saisie du coût total, du rendement brut ni du
  cash-flow (il ne faisait que renvoyer la valeur chargée, ou recalculer le
  coût total). Choix : il ne les envoie plus du tout, ni ne recalcule. La règle
  `doitEcrireCoutTotal` (`src/Invest/calcul/ecritureChiffresBien.mjs`) prévoit
  déjà le cas d'une future saisie manuelle : écrite seulement s'il n'y a
  aucune simulation sur le bien. Rendement brut et cash-flow suivent la même
  règle (même risque : une valeur chargée ou un brouillon ancien écrasait le
  Simulateur). Conséquence : un bien créé sans simulation garde un coût total
  à 0 jusqu'à la première simulation ou analyse rapide (plus de « prix +
  travaux » trompeur).
- **30/11/2026** — Tâche 4, analyse rapide : elle relisait les valeurs du bien
  mais, quand le rendement brut ou le cash-flow enregistrés valaient 0, les
  remplaçait par une estimation tirée de la visite. Elle n'écrit désormais ces
  trois chiffres que pour un bien **sans simulation** (simulation = au moins
  une simulation nommée, ou une simulation active avec des données). La
  visite terrain crée elle aussi une simulation active : pour ces biens, c'est
  le Simulateur qui fait foi.
- **30/11/2026** — Tâche 4, fiche client : `openFicheClientInvestisseurPDF`
  n'a qu'un appelant (le Simulateur) ; le retrait vaut pour lui. Le HTML est
  construit par `src/Invest/ficheClientInvestisseur.mjs`, qui ignore le prix
  d'achat / négocié et le budget travaux même s'ils sont transmis. Le texte
  par défaut « Travaux prévus » citait aussi le montant des travaux : retiré.
  Repéré sans corriger : `openFicheClientInvestisseurPDFAvecMap`
  (`Biens.jsx`) imprime prix d'achat et budget travaux, mais n'est appelée
  nulle part (code mort) ; à traiter avec le générateur documentaire (phase 3).
- **30/11/2026** — Tâche 4, doublons : l'e-mail est comparé sans tenir compte
  de la casse, mais pas des espaces enregistrés autour en base (ils ne sont pas
  réécrits). Le téléphone est comparé côté application après lecture des
  clients qui ont un numéro (table petite). Module
  `src/Invest/crm/rapprochement.mjs`, prévu pour la tâche 14.
- **30/11/2026** — Tâche 4 : l'export réel du 30/11/2026 a servi en local au
  tableau avant / après (détail hors dépôt, `tache4-cout-total.md`).
- **30/11/2026** — Questions de la tâche 3 posées à Matthieu le 30/11/2026,
  réponse attendue :
  1. Honoraires ou raccordements à 0 dans une simulation : vrai 0, ou « à
     confirmer » ?
  2. Valeur de départ à proposer pour la vacance locative et l'assurance
     emprunteur ?
  3. Loyer d'un lot à 0 : garder 0, ou « à confirmer » ?
- **30/11/2026** — Phase 1b terminée (tâches 1 à 4 en ligne) : démonstration
  à Matthieu sur un vrai bien de son choix, en attente.
- **30/11/2026** — Réponses de Matthieu aux questions de la tâche 3 et à la
  démonstration de fin de phase 1b :
  1. Honoraires et raccordements (Enedis) à 0 dans une simulation : « à
     confirmer », pas un vrai 0. Le consultant devra saisir explicitement 0
     dans l'opportunité s'il n'y en a pas.
  2. Vacance locative et assurance emprunteur : aucune valeur de départ ; elles
     restent vides / « à confirmer » tant qu'elles ne sont pas saisies.
  3. Lot avec un loyer à 0 : « à confirmer », pas 0.
  4. Démonstration de fin de phase 1b faite. Matthieu demande une fiche client
     plus esthétique : nouvelle tâche 4c (refonte selon la charte du groupe,
     base réutilisable pour les supports de la phase 3). Raison de l'ajout au
     plan : demande directe de Matthieu.
  5. Migrations : Matthieu applique lui-même les scripts SQL dans le SQL
     Editor de Supabase. Pour les tâches 5, 9 et 14 : le sous-agent prépare le
     SQL, Matthieu l'applique et confirme, puis on enregistre et on vérifie.
- **30/11/2026** — Tâche 4b ajoutée au plan pour appliquer les réponses 1 à 3
  (calcul des opportunités seulement ; Simulateur inchangé). Réponse 1 : déjà
  le comportement de l'adaptateur depuis la tâche 3, désormais prouvé par
  test. Réponse 3 : nouveau. Pas d'entrée dans `journalMaj.js` (rien de
  visible). L'export réel du 30/11/2026 a de nouveau servi en local (détail
  hors dépôt, `tache4b-ecarts.md`).
- **30/11/2026** — Tâche 4c : Matthieu valide l'aperçu de la nouvelle fiche
  client et demande d'ajouter une carte de la ville du bien. Choix : la carte
  montre la commune (zoom ville), sans repère sur la rue, comme la future
  fiche commerciale. Elle reprend l'iframe Google Maps déjà utilisée dans
  l'application, sans clé d'API. Ville introuvable : « Localisation non
  renseignée ». Le sous-agent s'est arrêté (limite d'utilisation) après
  l'ouverture de #334 ; la session principale a relu le diff (7 fichiers
  attendus, aucune clé ni accès à la base), constaté les contrôles verts,
  puis mis à jour ce fichier et fusionné.

- **30/11/2026** — Tâche 5 préparée par un sous-agent, sans accès à la base
  (arrêt obligatoire « droits d'accès » : policies et `src/access.js`). Deux
  SQL à appliquer par Matthieu dans le SQL Editor, dans cet ordre :
  1. `supabase/migrations/20261130150000_invest_opportunites.sql` (tables) ;
  2. `sql/2026xx_invest_opportunites_acces.sql` (accès à la page).
  Décisions : (a) le fichier d'accès ajoute `opportunites` aussi à admin
  (`admin`, `Admin`, `super_admin`, `Super Admin` s'ils existent), pas
  seulement à direction, commercial et conseiller. Raison : l'auto-grant de
  `loadAccessConfig` ne vaut que pour l'affichage du menu ; la base
  (`invest_peut_voir('opportunites')`) lit la configuration brute et refuserait
  l'administrateur sinon. (b) Référence `OPP-AAAA-NNNN` : l'année est celle de
  la création, le compteur NNNN ne repart pas à 0 chaque année (séquence
  unique). (c) Version validée : aucune exception, même pour le propriétaire de
  la base ; supprimer une opportunité qui a une version validée est donc
  refusé aussi (archiver à la place). (d) Le journal des événements n'est pas
  rendu immuable (non demandé). (e) Retour arrière :
  `sql/202611_invest_opportunites_rollback.sql`.

- **30/11/2026** — Tâche 8 préparée par un sous-agent, sans accès à la base
  (arrêt obligatoire « droits d'accès » : déclencheur de validation). Un SQL à
  appliquer par Matthieu : `supabase/migrations/20261130170000_invest_opportunites_validation.sql`
  (retour arrière : `sql/202611_invest_opportunites_validation_rollback.sql`).
  Décisions : (a) le déclencheur refuse de poser `validee_le` si l'appelant
  n'est pas admin, super_admin ou direction (via `invest_role_courant()`,
  existant), si `validee_par` n'est pas lui, ou s'il est `preparee_par` ; sans
  SECURITY DEFINER ; sans session utilisateur (éditeur SQL, clé de service) il
  ne contrôle pas. (b) Format n°1 de `donnees` complété de deux clés
  facultatives, sans changer le numéro de format : `source_champs` (relevé de la
  source) et `valeurs_lots` (valeur par lot, division). Les versions créées en
  tâche 7 n'ont pas `source_champs` : on relit alors `entrees` et seuls les
  champs de la simulation sont comparés. (c) Le relevé de la source exclut les
  postes saisis (honoraires, raccordements…), qui écrasent la simulation dans la
  version. (d) « Préparer une nouvelle version » crée la version n+1 brouillon,
  garde la version validée comme version courante (la liste continue d'afficher
  ses chiffres) et renvoie le statut en « en préparation » : la diffusion reste
  bloquée par `a_actualiser`, levé seulement à la validation de la nouvelle
  version (qui marque l'ancienne « remplacée par »). (e) Ajout d'un retour
  « en attente de validation → en préparation » (refus). (f) Les textes de
  l'opportunité (titre, accroche, description, points forts, risques, secteur)
  sont modifiables dans l'écran détail jusqu'à « en attente de validation » :
  sans cela le consultant ne pourrait ni corriger une donnée confidentielle
  repérée par la checklist, ni saisir les risques. Ils vivent dans
  `invest_opportunites` (non figés par la base) : verrouillés par l'écran après
  validation seulement. (g) « Disponibilité vérifiée depuis moins de 7 jours » :
  moins de 7 jours révolus (6 jours OK, 7 jours refusé). La date de validité
  est incluse (valable jusqu'au 30e jour).

- **30/11/2026 — décision de Matthieu (option C), qui assouplit la règle « celui qui
  prépare ne peut pas valider » de ses sections (non modifiées).** Matthieu est le
  seul compte admin/direction. Un **admin** peut valider une version qu'il a
  lui-même préparée, avec une trace « validation par le préparateur » (événement
  `validation_par_preparateur` + confirmation explicite à l'écran). Un compte
  **direction** reste soumis à la règle (préparateur ≠ validateur) ;
  commercial et conseiller ne valident jamais. Mise en œuvre : tâche 8b.
  Rôles admin reconnus par la base (comparaison sans casse, espaces → « _ ») :
  admin, super_admin (donc « Admin » et « Super Admin »).

- **30/11/2026** — Tâche 8b en ligne (#339) : SQL appliqué par Matthieu,
  vérification faite (fonction sans SECURITY DEFINER, règle présente),
  migration `20261130180000` enregistrée. Démonstration de fin de phase 2 :
  non faite, Matthieu a demandé de lancer la phase 3 sans retour de
  démonstration.
- **30/11/2026** — Décisions de pilotage (tâche 9) :
  1. La policy restrictive `profero_collaborateurs_seulement` de `storage.objects`
     ne couvre que les buckets d'une liste ; elle est donc recréée avec
     `invest-opportunites` en plus (même nom, même forme, les cinq buckets
     actuels conservés), avec un garde-fou : si la définition en base n'est pas
     celle attendue, la migration s'arrête sans rien modifier.
  2. Les deux points de checklist « photos sélectionnées » et « droits
     vérifiés » passent de cases à cocher à des contrôles automatiques lus dans
     la sélection (la checklist garde 8 points). Les anciennes cases cochées de
     versions brouillon sont ignorées.
  3. Chaque photo de la sélection porte en plus une clé `source` (la photo
     d'origine dans le bien) pour ne pas la copier deux fois ; elle ne contient
     ni adresse ni nom d'agence.
  4. La sélection est sur l'opportunité, pas sur la version : elle n'est pas
     figée à la validation. À trancher avant la phase 3 si les supports doivent
     figer les photos diffusées.
- **30/11/2026 — retour de démonstration de Matthieu (capture).** Sur une
  opportunité de test dont la simulation n'a aucun logement (un lot « Sélectionner »,
  loyer 0), la checklist bloque à juste titre, mais l'écran « Compléter les postes
  manquants » affichait « Encore à compléter : Lots » sans moyen d'agir ; les lots
  et loyers ne se saisissent que dans le Simulateur. Les boutons d'action étaient
  empilés. Réponse : tâche 8c (message, bouton vers le Simulateur, reprise des
  chiffres, boutons alignés). Aucune section de Matthieu modifiée.

- **30/11/2026 — démonstration de fin de phase 2 réussie (Matthieu).** Création,
  complément et validation sur un vrai bien : réussies. Le bandeau « à actualiser »
  (bien modifié après validation) n'a pas encore été vérifié par Matthieu. Au
  passage, trois failles ont été relevées : l'opportunité OPP-2026-0001, créée
  alors que la simulation n'avait pas de logements, a pu être « envoyée en
  validation » avec une checklist incomplète ; après saisie des logements dans le
  Simulateur, rien ne signalait que la simulation avait changé ; en « en attente de
  validation », « Reprendre les chiffres de la simulation » était caché (déblocage
  en repassant en préparation). Réponse : tâche 8d.

- **30/11/2026 — décision de Matthieu (tâche 10).** La sélection de photos est
  FIGÉE dans la version au moment de la validation (elle remplace la décision de
  pilotage n°4 de la tâche 9, qui laissait la question ouverte). Mise en œuvre :
  `donnees.photos` (copie de `selection.photos`, clé facultative du format
  n°1) ; les supports et la liste lisent les photos de la version validée en
  priorité ; un fichier figé dans une version validée (courante ou remplacée)
  n'est jamais supprimé du bucket : retirer la photo de la sélection ne la retire
  que de la sélection courante. Les versions validées avant la tâche 10 n'ont pas
  `donnees.photos` : la sélection courante sert alors de repli.
- **30/11/2026 — décisions de pilotage (tâche 10).**
  1. Configuration du consultant dans `invest_opportunites.selection.presentation`
     (brouillon), figée à la validation dans `donnees.presentation` avec un
     instantané des réglages admin (`modele` : variante, mentions par défaut,
     coordonnées, durée de validité) : un support diffusé ne change pas si
     l'administrateur modifie les réglages ensuite.
  2. Réglages admin : `planning_config`, clé `opportunites_modeles`, lus et écrits
     comme `Bibliotheque.jsx` (upsert, `marquerEcritureConfig`). La policy
     existante `config_bureau_all` autorise déjà tout compte du bureau : aucune
     policy nouvelle. Limite : la base ne distingue pas l'admin des autres
     comptes du bureau pour cette table ; seul l'écran est réservé à l'admin.
     Écran : bouton « Réglages des modèles » en haut de la page Opportunités
     (visible si le rôle est admin ou super_admin).
  3. La durée de validité de la version vient des réglages (30 jours par défaut).
     Si les réglages ne peuvent pas être lus au moment de valider, la validation
     est refusée (rien n'est figé avec des valeurs par défaut en silence).
  4. Données publiques : module `donneesPubliques.mjs`, objet construit champ par
     champ (liste blanche). Le financement public ne montre ni prix d'acquisition
     ni budget travaux : investissement global, honoraires Profero Invest (ligne
     distincte), apport, emprunt, mensualité. Pas de code postal ni de carte :
     ville et secteur public seulement (adresse communiquée aux investisseurs
     qualifiés, mention affichée).
  5. Un indicateur dont des postes restent « à confirmer » est non sélectionnable,
     comme celui dont la valeur est absente. La première photo choisie est la
     photo principale du support.
  6. Les textes de l'éditeur sont contrôlés par la checklist de confidentialité
     (quand l'éditeur a été utilisé) ; l'éditeur affiche aussi l'alerte, sans
     recopier la donnée. Le contrôle « 3 à 6 points forts, 4 à 6 indicateurs »
     s'affiche dans l'éditeur ; il ne bloque pas la validation (la checklist garde
     ses 8 points) et sera exigé par les rendus définitifs des tâches 11 et 12.
  7. Les styles des rendus reprennent la charte de `ficheClientInvestisseur.mjs`
     (couleurs, polices, logo, mention) importée, sans modifier ce fichier.

- **30/11/2026 — Tâche 11, décisions.** (1) La référence de l'opportunité
  (commerciale, sans lien avec l'adresse) figure sur la fiche et en pied de chaque
  page du mémorandum, comme demandé ; elle est passée en option du rendu, la liste
  blanche de la fiche publique est inchangée. (2) Le total des travaux et le prix
  d'acquisition restent hors des supports (liste blanche) : le mémorandum dit que
  le budget n'est pas détaillé poste par poste, son total étant compris dans
  l'investissement global. (3) Le mémorandum ignore les « blocs visibles » de la
  fiche : plan de financement, logements, risques et localisation y figurent
  toujours. (4) Trois textes facultatifs ajoutés à la configuration de
  présentation (environnement, programme, hypothèses), car le dossier n'en
  contient pas : sans eux la page affiche « à compléter ». (5) Règle de
  diffusabilité complétée par une règle de confidentialité (aucune alerte sur les
  textes). (6) Pages « bien » et « stratégie » omises sans contenu : 4 à 6 pages.

- **30/11/2026** — Décision de Matthieu (tâche 12b) : trop de fiches se
  recoupent ; trois usages, un bouton chacun. (1) Analyser en interne :
  « Fiche d'analyse » du Simulateur (l'ancien `genererFiche`, renommé).
  (2) Présenter à un client accompagné : un seul « Fiche client » (fiche 4c),
  dans le Simulateur et dans la fiche bien. (3) Commercialiser auprès
  d'investisseurs : uniquement depuis l'opportunité. Matthieu accepte de retirer
  de la fiche bien les six boutons « Fiche 1 page avec adresse », « Fiche
  communauté », « Dossier complet PDF », « Fiche client Profero » (et sa version
  sans adresse), « Fiche investisseur 1 page » et « Fiche communauté sans
  adresse » ; le mémorandum remplace le dossier complet. Justification de la
  modification de fonctionnalités actuelles exigée par « Hors périmètre ».

- **30/11/2026 — Tâche 12, décisions.** (1) html2canvas ajouté explicitement aux
  dépendances (`^1.4.1`, version déjà installée avec html2pdf.js, aucune nouvelle
  version), chargé à la demande. (2) Les photos sont converties en données locales
  avant la capture ; si une photo ne peut pas être lue, l'image est produite sans
  elle et l'écran le dit (jamais en silence). (3) Le texte de publication se
  construit depuis `construireDonneesPubliques` (la référence est passée en
  option) : le bloc « localisation » décoché masque aussi la ville dans le texte,
  ce que le mémorandum ne fait pas par construction. (4) Un texte non diffusable
  commence par « [BROUILLON — non diffusable] » (même règle que l'image). (5) Le
  format « texte » n'est plus « à venir » : les deux contrôles de la tâche 10 et 11
  qui attendaient ce message ont été adaptés.

- **30/11/2026 — Décisions de Matthieu (texte de publication).** (1) Garder
  « (estimé) » / « (calculé) » après chaque chiffre du texte de publication.
  (2) Garder « [BROUILLON — non diffusable] » en tête d'un texte non diffusable.

- **01/12/2026 — Tâche 13, décisions.** (1) Registre en ajout seul (déclencheur
  sans SECURITY DEFINER) : une ligne enregistrée ne se modifie ni ne se supprime,
  ce qui garantit qu'un support déjà enregistré n'est jamais écrasé. (2) Fichier
  non copié dans le stockage : le PDF sort par la fenêtre d'impression (aucun
  fichier à récupérer), le texte par le presse-papiers, et le bucket
  `invest-opportunites` n'accepte que du JPEG (déposer un PNG exigerait de
  modifier ses règles : arrêt obligatoire). `chemin` reste nul ; limite notée.
  (3) Seuls les supports diffusables de la version courante sont proposés à la
  diffusion ; diffusion refusée si l'opportunité n'est pas validée ou en
  commercialisation, si elle est à actualiser, ou si la version a expiré. (4) La
  première diffusion d'une opportunité validée propose le passage « en
  commercialisation » par la transition existante, avec ses règles. (5) Une
  diffusion déclarée écrit aussi un événement « diffusion » au journal.

- **01/12/2026 — Décision de Matthieu (tâche 13b).** Conserver aussi les FICHIERS des
  supports diffusables (« ne prenons pas le risque »). Elle remplace la limite notée
  à la tâche 13 (décision 2 : fichier non conservé).
- **01/12/2026 — Tâche 13b, décisions.** (1) Bucket : 5 Mo → 15 Mo (limite unique
  pour tout le bucket, les photos restent redimensionnées côté application) ; types
  JPEG + PNG + PDF + texte ; aucune policy modifiée ; garde-fou si la configuration
  actuelle n'est pas celle attendue. (2) Chemin
  `{opportunite_id}/supports/{support_id}.{pdf|png|txt}` ; l'identifiant du support est
  choisi avant l'insertion, car le registre est en ajout seul (pas de mise à jour du
  chemin après coup). (3) Ordre : fabriquer, déposer, puis insérer la ligne ; si le
  dépôt échoue, la ligne est quand même enregistrée, `chemin` nul, avec avertissement.
  (4) Brouillon : jamais de fichier. (5) PDF conservé = image fidèle du rendu (html2pdf.js,
  échelle 2, A4) ; l'impression du navigateur reste proposée (texte net). (6) Le ménage
  des photos ne supprime jamais un chemin de `supports/`. (7) Un fichier déposé dont la
  ligne du registre serait ensuite refusée reste dans le bucket (jamais supprimé).

- **01/12/2026 — Décisions de Matthieu (fin de phase 3).** Tâche 13b en ligne
  (SQL appliqué par Matthieu le 01/12/2026, vérification OK, migration
  `20261201100000` enregistrée). Démonstration de fin de phase 3 : Matthieu
  indique « c'est ok pour le reste de mon côté » et demande de lancer la phase 4
  (noté tel quel, sans affirmer de vérification détaillée de sa part).
- **01/12/2026 — Tâche 14, décisions.** (1) Rapprochement : trois critères,
  classés même e-mail (rang 1) > même téléphone (2) > même nom + prénom (3) ;
  nom comparé sans casse, sans accents, ponctuation ramenée à un espace ; ordre
  nom / prénom inversé toléré ; un nom seul n'est jamais un doublon. Comparaison
  côté application (prospects non supprimés ET clients lus par pages de 1000) ;
  une lecture en échec bloque la création au lieu de conclure « aucun doublon ».
  (2) Un prospect déjà converti reste proposé comme candidat. (3) Historique CRM :
  prospect → `invest_prospect_actions` (type « opportunité ») ; client →
  `invest_notes` (la table de l'onglet Activité de la fiche client), type
  « commentaire ». (4) « Nouvelle personne » : prospect avec nom, prénom, e-mail,
  téléphone, source = libellé du canal, responsable = nom du consultant, budget
  global et commentaire seulement s'ils sont saisis ; aucun autre champ. (5) Un
  intérêt supprime avec le prospect ou le client (cascade, comme les actions du
  prospect) ; l'opportunité, elle, reste protégée. (6) Canal « page » accepté par
  la base (phase 5) mais non proposé à la saisie. (7) Compteur de la liste : lu en
  une requête ; en cas d'échec il reste « — », jamais 0. (8) Pas de déclencheur
  `updated_at` (aucune fonction ajoutée) : l'application l'écrit.

- **01/12/2026 — Décision de Matthieu (canaux et sources).** Ne pas ajouter pour l'instant les
  canaux (WhatsApp, Groupe, E-mail, Salon…) à la liste des sources de la Prospection.
- **01/12/2026 — Tâche 14 en ligne.** SQL appliqué par Matthieu (vérification OK, migration
  `20261201150000` enregistrée).
- **01/12/2026 — Tâche 15, décisions.** (1) Mise à jour de rattachement en une seule
  instruction (prospect_id → null et client_id → client) : changer un seul des deux est refusé
  par la contrainte. (2) Doublon : on garde l'intérêt du client (consigne de Matthieu) ; celui
  du prospect est retiré seulement après avoir été noté dans l'historique du client, et il
  reste en place si la note échoue (aucune perte silencieuse). (3) Proposition : canal
  « Autre », par la fonction d'ajout de la tâche 14 (même historique). (4) Carte visible
  seulement avec le droit « opportunités » ; carte du client dans la Vue d'ensemble.
- **01/12/2026 — Tâche 16, décisions.** (1) Score sur 100 calculé SEULEMENT sur les critères comparés
  (poids : budget 40, zone 25, stratégie 15, type de bien 10, apport + capacité 10) ; une donnée absente
  côté personne = « non renseigné », absente côté opportunité (investissement non confirmé, bien sans
  ville) = « non évaluable » ; ni l'une ni l'autre ne compte. Aucun critère comparé = pas de score
  (jamais 0) ; un seul critère = « indicatif ». (2) Budget : ±15 % = fort ; au-dessus = moyen ; 15 à
  30 % en dessous = moyen ; plus bas = faible. Apport + capacité d'emprunt : comparés seulement si les
  deux sont connus (leur somme contre l'investissement). (3) Investissement = `chiffresOpportunite`
  (version courante VALIDÉE ; sinon « à confirmer », même chiffre que la liste). (4) Zone : texte libre
  de la personne contre ville et code postal du bien (ville ou code postal = fort, département =
  moyen, « France entière » = moyen) ; les noms de département et de région ne sont pas reconnus.
  (5) Prospects : exclus si supprimés, perdus, convertis, signés ou déjà reliés à un client ; clients :
  « actifs » = tous sauf Inactif et Terminé (Prospect, Actif, En attente et En pause restent). Le
  prospect n'a pas de champ « capacité » côté client : non renseigné. (6) Recherche lancée à la demande
  (elle lit tous les prospects et clients, par pages de 1000). (7) « Proposer » : même fonction que la
  tâche 15 (canal « Autre », historique) ; disponible pour les opportunités validées ou en
  commercialisation. (8) Aucun SQL, aucune policy.
- **01/12/2026** — Phase 5 lancée. Matthieu confirme l'avis juridique sur la diffusion
  publique (« OK pour lancer la phase 5 »), après rappel de la loi Hoguet et des
  règles de publicité. Phase 4 terminée (#354, #357).
- **01/12/2026 — Choix techniques de la tâche 17.** (1) Pas de CLI Supabase : pas
  d'Edge Function ; la lecture publique passe par une route serveur Vercel
  (`api/opportunite-publique.js`), qui utilise la clé de service déjà configurée pour
  `api/send-email.js` (`SUPABASE_SERVICE_ROLE_KEY`). (2) La page publique n'a aucune
  policy SQL : les tables restent réservées aux collaborateurs, seule la route
  serveur lit. (3) `donnees_publiques` est remplie à la validation (liste blanche) ;
  une version validée avant la tâche 17 a cette colonne vide et ne peut pas être
  corrigée (version figée) : il faut une nouvelle version pour activer sa page.
  (4) Refus supplémentaire décidé par prudence : opportunité « à actualiser » ou
  contenu avec alerte de confidentialité = « introuvable ». (5) Activation exigeant
  au moins une photo figée. (6) Aperçu de lien : règle `vercel.json` par robot
  (WhatsApp, Facebook, LinkedIn, X, Telegram, Slack, Discord) vers la même fonction ;
  les navigateurs reçoivent l'application normale. (7) Limitation de débit en mémoire
  (60 requêtes par minute et par IP, par instance) : limite connue.
- **01/12/2026 — Matthieu valide la tâche 17.** Accord de Matthieu sur la liste exacte des
  champs rendus publics (voir compte rendu de la tâche 17). Vérification en production après
  fusion : un jeton inconnu donne « introuvable » (404). Tâche 17 en ligne.
- **01/12/2026 — Règle de Matthieu sur les honoraires à 0 (tâches 19 et 20).** Un 0 venu de la
  SIMULATION = « à confirmer » ; un 0 SAISI dans l'opportunité = vrai 0. Vérification faite : le
  tableau de bord respecte déjà cette règle (la chaîne simulation → source → ligne → tableau de
  bord a été essayée avec les deux cas) ; c'est le compte rendu de la tâche 19 qui était mal
  rédigé (« un 0 saisi compte comme à confirmer » : faux). Texte corrigé ; aucun code de calcul
  modifié ; un contrôle (9b de `verif-invest-opportunites-tableau-bord`) verrouille la règle.
- **01/12/2026 — Choix techniques de la tâche 18.** (1) Table d'attente
  `invest_opportunite_demandes` fermée aux anonymes (aucune policy, droits retirés au rôle
  anonyme) : l'insertion passe UNIQUEMENT par la route serveur, avec la clé de service.
  (2) Pas de nouvelle fonction Vercel : le formulaire est branché PAR MÉTHODE HTTP dans
  `api/opportunite-publique.js` (POST, et GET avec `formulaire=1`). Raison : le dépôt garde
  une place libre sur les 12 du plan (contrôle `verif-send-email` : exactement 11 fonctions) ;
  l'adresse demandée `/api/opportunite-interet` n'existe donc pas. (3) Délai minimal de 4 s
  mesuré par un horodatage signé (HMAC) remis à l'ouverture du formulaire ; champ piège
  caché ; plafond de 3 envois par IP et par opportunité par heure, 30 par opportunité (comptés
  dans la table, donc fiables d'une instance à l'autre) ; limite en mémoire de 20 requêtes
  par minute et par IP en plus. (4) IP : jamais conservée en clair, seulement une empreinte
  HMAC-SHA256 salée. (5) Un doublon en attente (même e-mail ou même téléphone) n'ajoute pas de
  ligne mais reçoit la même réponse : aucune information sur l'existence d'une personne.
  (6) Notification du consultant : ligne dans la cloche existante (table
  `invest_action_notifications`) écrite côté serveur, sans donnée du visiteur ; aucun e-mail
  sortant (le mécanisme d'`api/send-email.js` est réservé aux collaborateurs et aux crons).
  (7) Le formulaire n'est proposé que si les coordonnées commerciales ont un e-mail (droit
  d'accès et de suppression) ; sinon la page garde les liens e-mail / téléphone.

- **01/12/2026** — Tâche 18 : accord de Matthieu sur le texte du consentement et
  application du SQL. Les deux secrets ont d'abord été créés dans le projet Vercel
  « profero-site » par erreur (formulaire en 503) ; recréés dans « planning-chantiers »,
  redéploiement fait par Matthieu, puis supprimés de « profero-site ». Formulaire
  vérifié en production (404 identique pour un jeton inconnu).
- **01/12/2026** — Projet terminé. Points ouverts : purge automatique des demandes à
  3 ans (engagement du consentement) ; vérification par Matthieu du bandeau
  « à actualiser » ; contrôle nocturne des écarts (aujourd'hui détectés à l'ouverture) ;
  PR #358 d'une autre session (conversion prospect) non traitée par ce projet.
## Comptes rendus

### Tâche 1 — 30/11/2026 — en ligne (#324)

- **Ce qui a été fait.** Les cinq tables Invest d'origine (`invest_clients`,
  `invest_biens`, `invest_propositions`, `invest_prospects`,
  `invest_prospect_actions`) sont décrites colonne par colonne dans
  `sql/202611_invest_schema_origine_description.sql`, à partir de la requête
  de lecture seule lancée par Matthieu le 30/11/2026 sur la production.
  Aucune modification de la base : le fichier n'est pas appliqué, et il ne
  changerait rien s'il l'était (tout est en « si n'existe pas déjà »).
- **Pourquoi `sql/` et pas une migration.** Les tables existent déjà en
  production : il n'y a rien à appliquer ni à enregistrer. Le fichier rejoint
  les SQL historiques de `sql/`, ce qui évite aussi tout besoin de la CLI
  Supabase (voir journal).
- **Non repris** : les policies (déjà en place) et les deux déclencheurs
  automatiques `trg_set_invest_bien_reference` et
  `trg_invest_prospects_updated_at`, dont le contenu n'a pas été relevé — on ne
  les invente pas.
- **Ce qui a été vérifié (sur GitHub, base de test en mémoire, données
  fictives)** : nouveau contrôle `verif-invest-schema-origine` — colonnes et
  types clés, nombre de colonnes identique à la production (30, 24, 62),
  clés étrangères et suppressions en cascade, 17 index, deuxième application
  sans erreur ni changement, compatibilité avec les tables réduites du banc de
  test. Le banc de test Invest charge désormais ce fichier : les contrôles
  existants qui l'utilisent (stratégie, financement, acquisition, analyse de
  mission, dossiers T1, portail client) sont tous repassés au vert.
- **Constats utiles pour la suite** (non corrigés) :
  - `invest_biens` n'a ni `surface`, ni `surface_totale`, ni `photo_url`, alors
    que `Biens.jsx` les lit (lignes 158, 2757, 3137, 3542, 3635) : ces
    lectures sont toujours vides. À garder en tête pour le pré-remplissage
    d'une opportunité (tâche 7).
  - Les prospects ont **déjà** `apport`, `capacite_emprunt`, `budget_global`,
    `budget_travaux`, `strategie`, `type_bien`, `zone_recherche` — l'audit
    initial disait le contraire. Utile pour la recherche des investisseurs
    compatibles (phase 4).
  - Deux index identiques sur `invest_biens.visite_data` (doublon sans
    conséquence fonctionnelle).
  - Aucune règle n'empêche de proposer deux fois le même bien au même client
    (`invest_propositions`).
  - `invest_prospects.converted_client_id` n'est pas relié formellement à la
    fiche client (pas de clé étrangère).
  - `invest_clients` n'a pas de `conseiller_id` (seulement un nom de
    conseiller en texte).
- Fichiers : `sql/202611_invest_schema_origine_description.sql`,
  `sql/README-schema.md`, `scripts/lib/banc-invest.mjs`,
  `scripts/verif-invest-schema-origine.mjs`,
  `.github/workflows/verify-invest-schema-origine.yml` (et déclencheurs
  ajoutés aux workflows qui utilisent le banc).

### Tâche 2 — 30/11/2026 — en ligne (#327)

- **Ce qui a été fait.** Le calcul du Simulateur de rentabilité est sorti de
  l'écran et vit désormais dans un module unique,
  `src/Invest/calcul/calculOperation.mjs` (façade `calculOperation.js`) :
  - `calculerSimulation(donnees)` : prend une simulation enregistrée et renvoie
    les chiffres que le Simulateur affiche à son ouverture ;
  - `lireEntreesSimulation(donnees)` : les valeurs que prend chaque champ à
    l'ouverture (valeurs par défaut de l'écran comprises) ;
  - `calculerEntrees(entrees)` : le calcul lui-même, sur les valeurs à l'écran
    (c'est ce qu'appelle le Simulateur à chaque saisie).
  Les constantes (prix de gestion par type de lot, lots par défaut, budget
  travaux détaillé, calcul de mensualité) sont déplacées telles quelles dans
  `src/Invest/calcul/constantesSimulation.mjs` et réexportées par
  `_shared.jsx` sous les mêmes noms : les autres écrans ne voient rien.
  Aucun changement visible ; aucune formule modifiée.
- **Ce qui est prouvé sur les cas fictifs (sur GitHub, données fictives).**
  `scripts/verif-invest-calcul-operation.mjs` contient une copie figée de
  l'ancien calcul (Simulateur au commit 5363149) et compare chaque sortie à
  l'égalité stricte sur 70 cas (40 générés + 30 cas limites : lots vides,
  prix 0, frais de notaire manuels, taux 0, durée 0, IS/IR/LMNP et TMI,
  gestion active ou non, imprévus, budget détaillé, valeurs en texte…),
  chacun à l'ouverture et à l'écran : 140 comparaisons, 0 écart. Le script
  vérifie aussi que le Simulateur n'a plus de calcul parallèle.
- **Tableau avant / après sur les vrais biens** (export du 30/11/2026, en
  local, ancien calcul contre nouveau module, mêmes données) :

  | | Résultat |
  |---|---|
  | Biens | 92 |
  | Simulations comparées | 225 (92 simulations actives + 133 simulations nommées) |
  | Écart maximal (coût total, rendements brut et net, cash-flow S1 et S2, et toutes les autres sorties) | 0 € |

  Tableau détaillé conservé hors dépôt (données réelles), fourni à Matthieu.
  Pour le refaire : `node scripts/verif-invest-calcul-operation.mjs --export <fichier>`.
- **Pour information (non corrigé)** : sur 8 biens sur 92, les chiffres
  enregistrés sur la fiche du bien (coût total, rendement brut ou cash-flow)
  diffèrent de ce qu'affiche le Simulateur pour la simulation active. Cause
  connue : réécriture du coût total par la fiche du bien, et valeurs par
  défaut appliquées à la réouverture (voir ci-dessous). Traité en tâche 4.
- **Incohérences rencontrées dans le calcul existant (non corrigées, à
  traiter en tâche 3)** :
  - à l'ouverture d'une simulation, toute valeur à 0 est remplacée par la
    valeur par défaut de l'écran (prix négocié 250 000 €, taxe foncière
    1 000 €, assurance 600 €, comptabilité 800 €, apports 20 000 €, taux 4,32 /
    3,14 %, durées 20 / 25 ans, TMI 30 %, imprévus 10 %) : une valeur
    volontairement à 0 ne survit pas à la réouverture, alors que les chiffres
    enregistrés sur le bien ont été calculés avec 0 ;
  - un lot sans loyer rend tous les chiffres de loyer « non calculables » (NaN)
    au lieu de le signaler ;
  - 31 simulations sur 225 ont un rendement brut de 0 % (aucun loyer saisi) mais
    affichent quand même un cash-flow fortement négatif, sans mention de
    donnée manquante ;
  - un scénario sélectionné enregistré en texte (« 1 ») ferait basculer le
    cash-flow retenu sur le scénario 2 (comparaison stricte au nombre 1) ;
    `getSimulationMetricsFromBien` le lit correctement ; sans effet constaté
    sur l'export ;
  - le mode de détention inconnu est traité comme LMNP (branche « sinon ») ;
  - l'apport supérieur au coût total donne une mensualité négative (pas de
    plancher à 0, contrairement à `Biens.jsx` et `Finance.jsx`).
- **Calculs similaires ailleurs (non modifiés, à rebrancher plus tard)** :
  `getSimulationMetricsFromBien` (`Biens.jsx`) et `getProjetSimFinance`
  (`Finance.jsx`) refont une partie du calcul du Simulateur (frais de notaire,
  coût total, loyers, charges, gestion, mensualité, rendements, cash-flow)
  avec des conventions différentes (montant financé plancher à 0, valeurs
  par défaut différentes, repli sur les chiffres du bien). Ce ne sont pas des
  copies strictes : non touchés ici, à brancher sur le moteur unique plus tard
  (règle « même chiffre = même service »).
- Fichiers : `src/Invest/calcul/calculOperation.mjs`,
  `src/Invest/calcul/calculOperation.js`,
  `src/Invest/calcul/constantesSimulation.mjs`, `src/Invest/Simulateur.jsx`,
  `src/Invest/_shared.jsx`, `scripts/verif-invest-calcul-operation.mjs`,
  `.github/workflows/verify-invest-calcul-operation.yml`.

### Tâche 3 — 30/11/2026 — en ligne (#329)

- **Ce qui a été fait.** Nouveau module de calcul
  `src/Invest/calcul/calculOpportunite.mjs` (façade `calculOpportunite.js`),
  qui servira aux opportunités. Le Simulateur et ses chiffres ne changent pas.
  - `calculerOperation(entrees)` : chaque donnée arrive avec sa nature
    (réelle, estimée, calculée, à confirmer). Une donnée absente n'est jamais
    remplacée par 0 ni par une valeur par défaut : l'indicateur devient « non
    évaluable » avec la liste des données manquantes. Un 0 déclaré par le
    consultant vaut bien 0.
  - Investissement ligne par ligne (plan de financement) : prix retenu, frais
    d'agence, notaire, travaux (imprévus compris, aucune ligne en plus),
    honoraires Profero Invest (ligne distincte), mobilier, raccordements,
    frais financiers ; investissement global = somme des lignes.
  - Frais d'agence : prix « frais d'agence inclus » → affichés pour
    information, pas ajoutés ; prix net vendeur → ajoutés ; montant saisi sans
    préciser → non évaluable (risque de double compte).
  - Notaire : montant saisi s'il existe, sinon taux × prix **hors frais
    d'agence**.
  - Exploitation : loyers par lot, vacance (% des loyers), charges
    (taxe foncière, assurance, gestion, charges non récupérables, provision,
    comptabilité), rentabilités brute et nette avant financement et fiscalité.
  - Financement : emprunt = investissement − apport (apport supérieur → non
    évaluable avec motif, plus de mensualité négative), mensualité, assurance
    emprunteur, cash-flow mensuel avant fiscalité. Un prêt à 0 % est
    remboursé en parts égales.
  - Achat-revente (coût de revient, marge en € et en %, capitaux mobilisés,
    durée), division (lots créés, coût de transformation, valeur finale,
    création de valeur), patrimonial (prix au m², valeur patrimoniale,
    potentiel de valorisation).
  - `indicateursParStrategie(resultat, strategie)` : les 4 à 6 chiffres à
    mettre en avant pour locatif, achat-revente, division, patrimonial
    (liste du dossier de conception) ; ceux qui ne sont pas évaluables sont
    rendus à part, « à confirmer » ; les éléments non chiffrés (risques,
    emplacement, qualité de l'actif) sont signalés comme à rédiger.
  - `entreesDepuisSimulation(donnees)` : convertit une simulation
    enregistrée. Prix affiché « réel », autres champs « estimés » ; une valeur
    que le Simulateur remplace par sa valeur par défaut (champ à 0 ou absent)
    devient « à confirmer » ; les postes que le Simulateur ne connaît pas sont
    absents.
- **Ce qui est prouvé sur GitHub (données fictives)** :
  `verif-invest-calcul-opportunite` — 16 contrôles verts : chaque formule,
  pas de double comptage (prix FAI ou net vendeur donnent le même total ;
  imprévus jamais ajoutés deux fois), donnée absente → non évaluable, 0
  déclaré → 0, apport supérieur à l'investissement, les 4 stratégies,
  l'adaptateur, et sur 40 simulations fictives sans valeur à 0 :
  investissement global = coût total du Simulateur au centime et rentabilité
  brute identique. Le contrôle d'identité de la tâche 2 est resté vert.
- **Comparaison sur les vraies simulations** (export du 30/11/2026, en local ;
  détail hors dépôt) — investissement global et rentabilité brute du nouveau
  calcul contre coût total et rendement brut du Simulateur :

  | Catégorie | Simulations |
  |---|---|
  | (a) identiques | 155 |
  | (b) différentes car une donnée est désormais « à confirmer » au lieu d'une valeur par défaut | 70 |
  | (c) différences inexpliquées | 0 |
  | **Total** | **225** |

  Données « à confirmer » en cause dans la catégorie (b) (une simulation peut
  en compter plusieurs) : honoraires à 0 (56), raccordements à 0 (56), aucun
  lot renseigné (29), travaux à 0 (21), prix négocié à 0 (2).
- **Questions pour Matthieu** (aucune valeur inventée dans le code) :
  1. Honoraires ou raccordements à 0 dans une simulation : faut-il les lire
     comme « aucun » (0 réel) ou « pas encore saisis » (à confirmer, comme
     aujourd'hui) ?
  2. Faut-il proposer au consultant une valeur de départ pour la vacance
     locative et l'assurance emprunteur (par exemple un pourcentage) ? Sans
     réponse, elles restent « à confirmer ».
  3. Un lot avec un loyer à 0 est aujourd'hui gardé à 0 (le Simulateur ne le
     remplace pas) : à garder, ou à traiter comme « à confirmer » ?
- Fichiers : `src/Invest/calcul/calculOpportunite.mjs`,
  `src/Invest/calcul/calculOpportunite.js`,
  `scripts/verif-invest-calcul-opportunite.mjs`,
  `.github/workflows/verify-invest-calcul-opportunite.yml`,
  ce fichier.

### Tâche 4 — 30/11/2026 — en ligne (#332)

- **Ce qui a été fait.**
  - **Coût total d'un bien** : « Modifier le bien » ne recalcule et
    n'enregistre plus le coût total (il le remplaçait par prix affiché +
    travaux, sans notaire ni honoraires), ni le rendement brut ni le cash-flow.
    L'« Analyse rapide du bien » ne les enregistre plus que pour un bien sans
    simulation. Règle : `src/Invest/calcul/ecritureChiffresBien.mjs`.
  - **Fiche client du Simulateur** : plus de prix négocié, ni de budget
    travaux (ni le chiffre, ni la phrase « Budget travaux estimé : … » du
    cadre « Travaux prévus »). La carte « Description du projet » montre
    surface, logements, coût total de l'opération et coût au m². Le reste
    (rendements, cash-flow, loyers, financement S1) est inchangé.
  - **Client déjà existant** (Prospection → convertir en client) : le même
    numéro écrit autrement (espaces, points, tirets, +33, 0033, « (0) ») et le
    même e-mail avec d'autres majuscules sont reconnus.
- **Aucune donnée en base modifiée** ; seul l'enregistrement futur change.
- **Ce qui est prouvé sur GitHub (données fictives)** :
  `verif-invest-correctifs-t4` — 19 contrôles : règle du coût total (formulaire
  jamais, analyse rapide seulement sans simulation, saisie manuelle future
  seulement sans simulation), fiche client générée sans prix négocié ni budget
  travaux mais avec le coût total, 12 formats de téléphone français ramenés au
  même numéro, numéros étrangers, vides, e-mails (casse, espaces). Les
  contrôles des tâches 2 et 3 sont restés verts.
- **Tableau avant / après sur les vrais biens** (export du 30/11/2026, en
  local ; détail hors dépôt) — coût total enregistré contre ce que l'ancien
  formulaire aurait réécrit au prochain enregistrement :

  | | Biens |
  |---|---|
  | Biens dans l'export (tous avec une simulation) | 92 |
  | Coût total qui aurait été écrasé à la prochaine modification du bien | 87 |
  | dont écart supérieur à 500 € | 83 |
  | Coût total inchangé par l'ancien formulaire | 5 |
  | Chiffres modifiés par le nouveau code | 0 |

  Les 87 écarts sont ceux que le correctif évite : aucun chiffre ne bouge
  aujourd'hui. Les quelques biens dont le coût total a déjà été écrasé avant
  le correctif (voir tâche 2 : 8 biens ne correspondent pas au Simulateur) se
  corrigent en réenregistrant leur simulation dans le Simulateur ; rien n'est
  réécrit automatiquement.
- **Autre fiche repérée (non corrigée)** : `openFicheClientInvestisseurPDFAvecMap`
  dans `Biens.jsx` imprime prix d'achat et budget travaux, mais n'est
  utilisée nulle part.
- **À tester à l'écran** : Simulateur → « Fiche client » (plus de prix
  négocié ni de budget travaux) ; Biens → « Modifier le bien » → Enregistrer
  (le coût total affiché dans la liste ne change pas) ; Prospection →
  convertir un prospect dont le numéro est écrit autrement qu'un client
  existant (l'appli propose de le rattacher).
- Fichiers : `src/Invest/calcul/ecritureChiffresBien.mjs` (+ `.js`),
  `src/Invest/ficheClientInvestisseur.mjs` (+ `.js`),
  `src/Invest/crm/rapprochement.mjs` (+ `.js`), `src/Invest/Biens.jsx`,
  `src/Invest/Simulateur.jsx`, `src/Invest/_shared.jsx`,
  `src/Invest/Prospection.jsx`, `src/Renovation/journalMaj.js`,
  `scripts/verif-invest-correctifs-t4.mjs`,
  `.github/workflows/verify-invest-correctifs-t4.yml`, ce fichier.

### Tâche 4b — 30/11/2026 — en ligne (#333)

- **Ce qui a été fait.** Les réponses de Matthieu du 30/11/2026 sont
  appliquées au calcul des opportunités
  (`src/Invest/calcul/calculOpportunite.mjs`, conversion d'une simulation) :
  - honoraires et raccordements à 0 dans une simulation → « à confirmer » :
    l'investissement global est non évaluable avec ces données listées
    (c'était déjà le cas depuis la tâche 3, c'est désormais prouvé par test) ;
    un 0 saisi explicitement dans l'opportunité vaut bien 0 ;
  - lot renseigné avec un loyer à 0 ou absent → loyer « à confirmer » pour ce
    lot ; loyers, vacance, revenu net, rentabilités brute et nette et cash-flow
    deviennent non évaluables avec le lot en cause ; l'investissement et la
    mensualité restent calculés ;
  - vacance locative et assurance emprunteur : aucune valeur de départ, ni à la
    conversion d'une simulation, ni dans le module ; elles restent signalées
    « à confirmer » sur la rentabilité nette et le cash-flow.
- Le Simulateur et `calculOperation.mjs` ne changent pas.
- **Ce qui est prouvé sur GitHub (données fictives)** :
  `verif-invest-calcul-opportunite` complété de trois contrôles, un par
  réponse (honoraires et raccordements à 0 en nombre ou en texte, 0 saisi
  explicitement ; vacance et assurance emprunteur jamais pré-remplies ; loyer
  à 0, « 0 », vide, absent, tous les loyers à 0). Le contrôle d'identité de la
  tâche 2 est resté vert.
- **Comparaison sur les vraies simulations** (export du 30/11/2026, en local ;
  détail hors dépôt) :

  | Catégorie | Simulations |
  |---|---|
  | (a) identiques | 154 |
  | (b) différentes car une donnée est désormais « à confirmer » | 71 |
  | (c) différences inexpliquées | 0 |
  | **Total** | **225** |

  Par rapport à la tâche 3 (155 / 70 / 0), une simulation passe de (a) à (b) :
  elle a un lot avec un loyer à 0. Au total, 3 simulations ont au moins un
  lot dont le loyer est désormais « à confirmer ».
- Fichiers : `src/Invest/calcul/calculOpportunite.mjs`,
  `scripts/verif-invest-calcul-opportunite.mjs`, ce fichier.

### Tâche 4c — Nouvelle présentation de la fiche client (#334)
- La « Fiche client » du Simulateur passe à la charte Profero Invest : vrai
  logo, bleu nuit et or, Barlow Condensed et Inter, plus d'émojis, bandeau
  de cinq chiffres clés, loyers en barres horizontales, mention
  « estimations prévisionnelles, non garanties ».
- Nouvel encart « Localisation » : ville, code postal et carte de la
  commune. Limite connue : sous Firefox, la carte peut sortir blanche à
  l'impression (Chrome et Edge fonctionnent).
- Toujours absents : prix négocié et budget travaux. Donnée manquante :
  « non renseigné ». Une page A4, testée jusqu'à 10 logements.
- Contrôle `verif-invest-fiche-client` (données fictives) branché ; tous
  les contrôles sont verts. Entrée ajoutée dans `journalMaj.js`.
- Fichiers : `src/Invest/ficheClientInvestisseur.mjs`, `_shared.jsx`,
  `Simulateur.jsx`, `scripts/verif-invest-fiche-client.mjs`,
  `scripts/verif-invest-correctifs-t4.mjs`, le workflow, `journalMaj.js`.

### Tâche 5 — 30/11/2026 — en ligne (#335)

- **Ce qui est prêt.** Trois tables (`invest_opportunites`,
  `invest_opportunite_versions`, `invest_opportunite_evenements`) avec la
  policy `profero_collaborateurs_seulement` et une policy adossée à
  `invest_peut_voir('opportunites')`, aucune fonction SECURITY DEFINER ; une
  version validée ne peut plus être modifiée ni supprimée (seul « remplacée
  par » peut changer) ; une page « Opportunités » (groupe Biens), pour
  l'instant un simple écran « en construction ».
- **À appliquer par Matthieu, dans cet ordre.** 1) la migration
  `supabase/migrations/20261130150000_invest_opportunites.sql` ; 2)
  `sql/2026xx_invest_opportunites_acces.sql`. Après application, on
  enregistre la migration comme appliquée puis on fusionne.
- **Qui verra la page.** Admin : oui, par auto-grant (affichage), et en base
  après le second SQL. Direction, commercial, conseiller : seulement après le
  second SQL (la configuration enregistrée remplace la liste par défaut).
  Les autres rôles (agent_edl…) : non.
- **Vérifié (sur GitHub, base de test en mémoire, données fictives).** Contrôle
  `verif-invest-opportunites-t5` : tables créées, policy restrictive sur les
  trois, compte portail client sans aucune lecture ni écriture, version validée
  refusant modification et suppression, contraintes de statut et de stratégie,
  référence unique, fichier d'accès sans retrait.

- **Mise à jour du 30/11/2026 : en ligne.** Matthieu a appliqué les deux SQL le
  30/11/2026 et enregistré la migration manuellement. Vérification : 3
  policies restrictives, 3 policies métier, page attribuée à admin, direction,
  commercial, conseiller et leurs variantes.

### Tâche 6 — 30/11/2026 — en ligne (#336)

- **Ce qui change.** La page « Opportunités » (Invest, groupe Biens) affiche la
  vraie liste, en cartes ou en tableau triable (la bascule est mémorisée dans
  le navigateur). Chaque ligne : référence, ville et code postal, stratégie,
  investissement global, rentabilité nette (marge pour l'achat-revente),
  cash-flow, statut en pastille, consultant, date de mise à jour, nombre
  d'intéressés. Filtres : ville, fourchette d'investissement, stratégie,
  rentabilité minimale, statut (toutes sauf archivée par défaut), consultant.
- **Aucun faux chiffre.** Les chiffres viennent de la version courante, et
  seulement si elle est validée ; sinon « à confirmer ». Un chiffre « à
  confirmer » ne passe pas un filtre de budget ou de rentabilité. Le nombre
  d'intéressés affiche « — » (la table des intérêts arrive en tâche 14).
- **Ce que Matthieu voit.** La liste est vide tant qu'aucune opportunité n'est
  créée : message « Aucune opportunité pour l'instant — créez-en une depuis la
  fiche d'un bien » (le bouton arrive en tâche 7). Visible par les rôles qui
  ont la page (admin, direction, commercial, conseiller) ; aucun changement
  de droits dans cette tâche.
- **Pour la tâche 7 (contrat de lecture).** Les chiffres sont lus dans
  `invest_opportunite_versions.donnees`, soit sous la forme du résultat de
  `calculerOperation` (`donnees.resultat`), soit à plat
  (`donnees.indicateurs.investissementGlobal`, `rentabiliteNette`,
  `margePct`, `cashflowMensuel`), chacun nombre ou `{ valeur, nature }`. La
  photo principale vient de `invest_biens.visite_data.photo_principale_url`
  (visuel neutre sinon). Si la tâche 7 choisit une autre forme, adapter
  `chiffreVersion` dans `listeOpportunites.mjs`.
- **Vérifié.** Contrôle `verif-invest-opportunites-liste` (sur GitHub,
  exemple issu des tests, données fictives) : chiffres par stratégie, version
  non validée sans chiffre, vrai zéro conservé, « — » pour les intéressés,
  filtres, tri avec valeurs absentes en fin. L'écran lui-même n'a pas été
  essayé sur de vraies données (aucune opportunité n'existe encore).

### Tâche 7 — 30/11/2026 — en ligne (#337)

- **Ce qui change.** Dans la fiche d'un bien (colonne de droite), un bouton
  « Créer une opportunité investisseur » et une carte « Opportunités » (liste
  des opportunités du bien, bouton vers la page Opportunités). Visibles
  seulement pour les rôles qui ont la page Opportunités. L'écran de création :
  choix de la simulation (l'active proposée) et de la stratégie ; récapitulatif
  des données reprises, chacune avec sa pastille de nature (réel, estimé,
  calculé, à compléter en rouge) ; saisie du titre, de l'accroche et du secteur
  public ; postes à compléter (prix FAI ou net vendeur, frais d'agence,
  honoraires, mobilier, raccordements, frais financiers, vacance, charges non
  récupérables, assurance emprunteur, et selon la stratégie prix de revente,
  durée, lots et surfaces, valeur patrimoniale). Un champ vide reste « à
  compléter », un 0 saisi est un vrai 0.
- **Secteur public.** Refusé s'il contient un chiffre, un mot de voie (rue,
  avenue…), l'adresse ou un mot significatif de l'adresse du bien. Il est
  proposé avec la ville du bien.
- **Enregistrement.** Une opportunité (statut « en préparation », consultant =
  utilisateur connecté, bien, simulation, stratégie, titre, accroche, secteur,
  description / atouts / risques repris s'ils existent), une version brouillon
  n°1 non validée, un événement « creation ». Si une étape échoue, l'opportunité
  créée est supprimée (pas d'opportunité à moitié créée).
- **Format de `donnees` (format n°1, fixé dans `sourceOpportunite.mjs`,
  constante `FORMAT_DONNEES`).** `format`, `strategie`, `source` (bien,
  simulation), `bien` (ville, code postal, nombre de lots, surface, types de
  lots : jamais l'adresse), `textes`, `saisies`, `entrees`, `resultat` (résultat
  complet de `calculerOperation`), `indicateurs` (vue par stratégie),
  `manquants`. Texte complet en tête du module.
- **`chiffreVersion` adapté.** Pour le format 1, lecture stricte dans
  `resultat` ; un indicateur dont des postes sont encore « à confirmer » n'est
  pas affiché comme un chiffre. Correction au passage : le moteur renvoie les
  rentabilités et marges en ratio (0,072) ; la liste de la tâche 6 attendait
  des pourcentages (7,2) : pour le format 1 la valeur est multipliée par 100.
  Les anciennes formes restent lues telles quelles.
- **Limites connues.** (1) Un bien sans simulation enregistrée ne peut pas
  servir de source (aucune simulation n'est fabriquée). (2) En division, la
  valeur finale demande la valeur de chaque lot, qu'aucun champ de l'écran ne
  saisit : elle reste « à compléter » (tâche à prévoir si besoin). (3) La
  navigation vers la page Opportunités passe par `NAV_TABS` (`_shared.jsx`,
  « opportunites » ajouté). (4) Aucun changement de droits ni de base.
- **Vérifié.** Contrôle `verif-invest-opportunites-creation` sur GitHub
  (exemple issu des tests, données fictives). L'écran n'est pas essayé sur de
  vraies données : à tester par Matthieu.

### Tâche 8 — 30/11/2026 — en ligne (#338, SQL appliqué par Matthieu)

- **Ce qui change pour les utilisateurs.** Cliquer une opportunité (liste ou
  carte de la fiche bien) ouvre sa fiche détail : statut et actions possibles
  (un geste impossible reste visible avec sa raison), checklist, postes à
  compléter (nouveau : valeur de revente de chaque lot en division, ce qui
  comble la limite de la tâche 7), textes, journal. Validation : admin ou
  direction seulement, jamais la personne qui a préparé la version ; la
  version validée est figée (validateur, date, valable 30 jours, empreinte de la
  source, checklist). « En commercialisation » exige une version validée, non
  expirée, sans écart.
- **Écarts avec le bien.** À l'ouverture d'une opportunité validée ou en
  commercialisation, la source (prix et travaux de la fiche bien, prix, travaux,
  lots et loyers, financement de la simulation, statut du bien) est comparée à
  ce que la version a retenu. Un écart passe l'opportunité « à actualiser »,
  écrit la liste, ajoute l'événement « ecart_detecte » et affiche un bandeau
  rouge ; « Préparer une nouvelle version » recalcule une version n+1 brouillon.
  **Limite : le contrôle nocturne n'est pas fait** (hors de cette tâche) ; sans
  ouverture de la fiche, un changement du bien n'est pas détecté.
- **Checklist (8 points).** Données financières cohérentes ; postes optionnels
  tous renseignés (0 accepté) ; hypothèses locatives (non applicable à
  l'achat-revente ; en division, loyers ou prix de revente) ; risques saisis ;
  aucune donnée confidentielle dans les textes (adresse, numéro de rue,
  téléphone, e-mail, agence, lien : le résultat dit où et de quel type, sans
  recopier la donnée) ; trois cases à cocher (photos, droits, disponibilité
  datée, moins de 7 jours).
- **Contrôle en base (arrêt obligatoire : règle d'accès).**
  - SQL à appliquer par Matthieu (SQL Editor) :
    `supabase/migrations/20261130170000_invest_opportunites_validation.sql`.
  - Ce qu'il fait : une version ne peut recevoir une date de validation que si
    l'utilisateur connecté est admin ou direction, est bien le validateur
    enregistré, et n'est pas celui qui a préparé la version. Purement additif
    (une fonction et un déclencheur, sans SECURITY DEFINER, aucune table ni
    donnée touchée). Retour arrière : `sql/202611_invest_opportunites_validation_rollback.sql`.
  - Vérification après application (doit renvoyer 1 ligne, `false` en second) :
    `select t.tgname, p.prosecdef from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgname = 'invest_opportunite_versions_validation' and not t.tgisinternal;`
    Dépendance à vérifier avant : `select public.invest_role_courant();` ne doit pas échouer.
  - Rappel : sans session utilisateur (éditeur SQL, clé de service) le contrôle
    ne s'applique pas.
- **Visibilité.** Aucun changement de page ni de droits d'accès (`src/access.js`
  non modifié) : l'écran est ouvert depuis la page Opportunités (admin par
  auto-grant, direction, commercial, conseiller si configurés en tâche 5).
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-validation`, 28 contrôles : transitions (chaîne,
  sauts refusés, suspension et reprise, archivée définitive), checklist point
  par point, disponibilité à 6 et 7 jours, confidentialité (6 types), rôles
  (admin, direction, Super Admin acceptés ; commercial, conseiller, ouvrier
  refusés), préparateur ≠ validateur, version figée (+30 jours, empreinte),
  commercialisation refusée si non validée, expirée ou à actualiser,
  empreinte stable, travaux modifiés (fiche bien ou simulation) → écart →
  « à actualiser », versions anciennes sans relevé, valeur par lot en division,
  nouvelle version n+1, et sur base PostgreSQL de test : refus par le
  déclencheur pour commercial et conseiller, pour le préparateur (même admin),
  pour un validateur usurpé, acceptation admin/direction, version validée
  toujours figée, retour arrière propre. Les contrôles des tâches 6 et 7
  restent verts. L'écran n'a pas été essayé sur de vraies données.
- **Après fusion, Matthieu pourra tester** (après avoir appliqué le SQL) : créer
  une opportunité (tâche 7), la compléter, cocher les cases, « Envoyer en
  validation », puis se connecter avec un autre compte admin ou direction pour
  valider (le préparateur est refusé) ; modifier le prix des travaux du bien ou de
  la simulation, rouvrir l'opportunité : bandeau rouge « à actualiser » ;
  « Préparer une nouvelle version ».
- Fichiers : `src/Invest/opportunites/{transitions,checklist,empreinte,validation}.mjs`
  (+ façades `.js`), `detailOpportunite.js`, `DetailOpportunite.jsx`,
  `sourceOpportunite.mjs`, `Opportunites.jsx`, `OpportunitesDuBien.jsx`,
  `src/Invest/PageInvest.jsx`, `src/Invest/Biens.jsx`, `src/Renovation/journalMaj.js`,
  la migration et son retour arrière, `scripts/verif-invest-opportunites-validation.mjs`,
  son workflow, ce fichier.

### Tâche 8b — 30/11/2026 — en ligne (#339, SQL appliqué par Matthieu)

- **Ce qui change.** Un administrateur peut valider une version qu'il a préparée
  lui-même. L'écran affiche « Vous avez préparé cette version : la valider vous-même
  sera tracé dans le journal » et demande une confirmation ; le journal de
  l'opportunité porte l'événement « Validation par le préparateur ». La direction
  reste refusée si elle a préparé la version ; commercial et conseiller ne valident
  jamais.
- **Contrôle en base (arrêt obligatoire : règle d'accès).**
  - SQL à appliquer par Matthieu : `supabase/migrations/20261130180000_invest_opportunites_autovalidation.sql`.
  - Ce qu'il change : la fonction du déclencheur de la tâche 8 accepte « préparateur = validateur » seulement si le rôle connecté est admin (admin, Admin, super_admin, Super Admin) ; sans SECURITY DEFINER, aucune table ni donnée touchée. Retour arrière : `sql/202611_invest_opportunites_autovalidation_rollback.sql` (remet la règle de la tâche 8).
  - Vérification après application : `select p.prosecdef, pg_get_functiondef(p.oid) like '%super_admin%préparé%' as regle_8b from pg_proc p where p.proname = 'invest_opportunite_version_validation';` (1 ligne, `false` en premier ; ou lire la fonction et y retrouver « seul l'administrateur le peut »).
  - Enregistrement : `insert into supabase_migrations.schema_migrations (version, name) values ('20261130180000', 'invest_opportunites_autovalidation');`
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-validation` étendu : admin et Super Admin préparateurs
  acceptés (écran : confirmation requise ; base : acceptés), direction, commercial
  et conseiller préparateurs refusés, sans confirmation refusé, fonction sans
  SECURITY DEFINER, retour arrière = règle de la tâche 8. L'écran n'a pas été essayé
  sur de vraies données.
- Fichiers : `transitions.mjs`, `validation.mjs`, `detailOpportunite.js`,
  `DetailOpportunite.jsx`, `journalMaj.js`, la migration et son retour arrière, le
  script de contrôle et son workflow, ce fichier.

- **Mise à jour du 30/11/2026 : en ligne.** Matthieu a appliqué le SQL ;
  vérification : fonction sans SECURITY DEFINER, règle présente ; migration
  `20261130180000` enregistrée.

### Tâche 9 — 30/11/2026 — en ligne (#340, SQL appliqué par Matthieu)

- **Ce qui change pour les utilisateurs.** Dans la fiche d'une opportunité, une
  section « Photos » : choisir parmi les photos et plans du bien (dossier
  investisseur et fichiers du bien), les ordonner, désigner la photo
  principale, cocher « droits de diffusion vérifiés » photo par photo et noter
  l'origine (propre, agence, autre). À la sélection, la photo est copiée,
  réduite à 2000 pixels au plus en JPEG, dans un espace de stockage privé
  propre à l'opportunité ; l'original du bien n'est jamais touché. Affichage
  par liens temporaires. La checklist lit cette sélection (photos choisies avec
  une principale ; droits vérifiés et origine notée pour chaque photo). La
  liste des opportunités affiche la photo principale de la sélection en
  priorité, sinon celle du bien. Retirer une photo supprime sa copie.
- **Qui voit quoi.** Aucune page nouvelle, `src/access.js` inchangé. Les rôles
  qui ont la page Opportunités (admin, direction, commercial, conseiller) lisent
  et écrivent ces photos ; un compte client du portail et tout accès anonyme
  n'ont rien.
- **Stockage (arrêt obligatoire : policies de stockage).**
  - SQL à appliquer par Matthieu : `supabase/migrations/20261130190000_invest_opportunites_bucket.sql`.
  - Ce qu'il fait : crée l'espace privé `invest-opportunites` (5 Mo par fichier,
    JPEG), l'ajoute à la règle « réservé aux collaborateurs », et donne
    lecture / ajout / modification / suppression aux seuls comptes ayant le
    droit sur « opportunités ». Aucune lecture anonyme ; aucune fonction
    SECURITY DEFINER ; aucune donnée touchée. Retour arrière :
    `sql/202611_invest_opportunites_bucket_rollback.sql` (ne supprime le bucket
    que s'il est vide).
  - Vérification après application :
    `select id, public from storage.buckets where id = 'invest-opportunites';`
    (1 ligne, `public` = false) puis
    `select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'invest_opportunites_photos_%';`
    (4) et
    `select permissive from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'profero_collaborateurs_seulement';`
    (RESTRICTIVE).
  - Enregistrement : `insert into supabase_migrations.schema_migrations (version, name) values ('20261130190000', 'invest_opportunites_bucket') on conflict (version) do nothing;`
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-photos` : photos proposées, ordre, principale
  unique, droits et origine, plafond de 20 photos, chemins et dimensions,
  checklist, photo de la liste, et sur base PostgreSQL de test : bucket privé,
  policy restrictive sur les six buckets, quatre policies limitées au bucket,
  accès refusé au client du portail, au jeton falsifié, au compte inconnu et à
  l'anonyme, garde-fou et retour arrière. Le contrôle des tâches 8 est adapté
  (la checklist lit la sélection). L'écran, la copie réelle et les liens
  signés n'ont pas été essayés sur de vraies données.
- Fichiers : `photosOpportunite.mjs` (+ façade), `photosSupabase.js`,
  `PhotosOpportunite.jsx`, `checklist.mjs`, `listeOpportunites.mjs`,
  `Opportunites.jsx`, `DetailOpportunite.jsx`, `journalMaj.js`, la migration et
  son retour arrière, le script de contrôle, son workflow, le script des
  tâches 8, ce fichier.
### Tâche 8c — 30/11/2026 — en ligne (#341)

- **Ce qui change.**
  1. Logements ou loyers manquants : dans la fiche de l'opportunité, un encadré
     orange dit « Les logements et leurs loyers se saisissent dans le Simulateur du
     bien » et propose « Ouvrir la simulation dans le Simulateur » (ouvre la fiche
     du bien sur l'onglet Simulateur, sur la simulation source). Même message dans
     l'écran de création quand la simulation choisie n'a pas de logements. Le
     bouton est caché si le rôle n'a pas accès à la page Biens.
  2. « Reprendre les chiffres de la simulation » (brouillon seulement) : relit le
     bien et la simulation source actuels, recalcule, et conserve tout ce qui a été
     complété à la main (postes, valeurs de revente par lot ; une saisie l'emporte
     sur la simulation). Événement « reprise_source » au journal. Refusé sur une
     version validée (utiliser « Préparer une nouvelle version »). Si le nombre de
     logements a changé, un avertissement invite à revoir les valeurs par lot.
  3. Boutons d'action de la section « Statut et actions » sur une ligne, à la suite.
- **Pour finir la démonstration (Matthieu).** Ouvrir l'opportunité de test, cliquer
  « Ouvrir la simulation dans le Simulateur », saisir les logements et loyers,
  enregistrer la simulation, rouvrir l'opportunité, cliquer « Reprendre les chiffres
  de la simulation », puis compléter les postes restants et la checklist.
- Aucun SQL, aucun changement de droits. Contrôle : `verif-invest-opportunites-reprise`
  (9 contrôles, exemple issu des tests, données fictives). Écran non essayé sur de
  vraies données.
- Fichiers : `repriseSource.mjs` (+ façade), `detailOpportunite.js`,
  `DetailOpportunite.jsx`, `CreerOpportunite.jsx`, `Opportunites.jsx`,
  `OpportunitesDuBien.jsx`, `PageInvest.jsx`, `Biens.jsx`, `journalMaj.js`, script
  et workflow.

### Tâche 10 — 30/11/2026 — en ligne (#343)

- **Ce qui change.** (1) Photos figées : à la validation, la sélection de photos
  est copiée dans la version ; la liste et les supports lisent ces photos ; une
  photo d'une version validée n'est jamais supprimée du stockage. (2) Dans la fiche
  d'une opportunité, bouton « Préparer les supports » : réglages à gauche (format,
  titre, accroche, description, 3 à 6 points forts, photos choisies et ordonnées,
  4 à 6 indicateurs, blocs visibles, mentions complémentaires), aperçu à droite
  qui se met à jour en direct. Seuls « fiche » (variantes A et C) et « image »
  (1080 × 1350, variante A) ont un rendu ; « mémorandum » et « texte de
  publication » affichent « arrive en tâche 11 / 12 ». La mention prévisionnelle
  est affichée en permanence et n'est pas retirable. (3) Réglages admin (variante
  de la fiche, mentions par défaut, coordonnées, durée de validité).
- **Format `donnees` (format n°1, clés facultatives ajoutées).** `photos` : copie
  de `selection.photos` ; `presentation` : configuration figée + `modele`.
  Documenté en tête de `presentation.mjs` et `photosOpportunite.mjs`.
- **Droits / SQL.** Aucun SQL, aucune policy nouvelle, `src/access.js` inchangé.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).**
  `verif-invest-opportunites-editeur` (33 contrôles). Écrans non essayés sur de
  vraies données.
- **Fichiers.** `src/Invest/opportunites/supports/` (reglagesModeles,
  presentation, indicateursPublics, donneesPubliques, commun, ficheCommerciale,
  imageDiffusion, reglagesSupabase, EditeurSupports, ReglagesModeles),
  `photosOpportunite.mjs`, `photosSupabase.js`, `validation.mjs`, `checklist.mjs`,
  `listeOpportunites.mjs`, `detailOpportunite.js`, `DetailOpportunite.jsx`,
  `Opportunites.jsx`, `PhotosOpportunite.jsx`, `journalMaj.js`, script et workflow.

### Tâche 11 — 30/11/2026 — en ligne (#345)

- **Ce qui change.** Dans « Préparer les supports » : bouton « Télécharger en PDF »
  (fiche et mémorandum) : le document s'ouvre dans une fenêtre et l'impression se
  lance une fois polices et images chargées (même méthode que la fiche client).
  Fiche : ajout de la référence, de la typologie et stratégie, d'un appel à
  l'action ; variante active des réglages admin ; lisible sur téléphone (même HTML,
  colonnes empilées hors impression). Mémorandum variante C de 4 à 6 pages A4
  (synthèse, bien et environnement, stratégie, analyse financière, analyse
  patrimoniale et risques, accompagnement), sauts de page, « Page n / N »,
  référence, version et date en pied, mention prévisionnelle sur chaque page.
  Réglages admin : nouveau texte « Accompagnement Profero Invest » (défaut sobre,
  sans promesse). Un support est diffusable si la version est validée, non
  expirée, sans écart, avec 3 à 6 points forts et 4 à 6 indicateurs ; sinon
  filigrane « BROUILLON — non diffusable » sur chaque page.
- **Droits / SQL.** Aucun SQL, aucune policy, `src/access.js` inchangé. Visible
  comme l'éditeur de la tâche 10 (rôles ayant la page Opportunités).
- **Vérifié (exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-memorandum` (28 contrôles) ; contrôle de la tâche 10
  adapté. Essai de rendu hors dépôt : mémorandum de 6 pages et fiche d'une page à
  l'impression Chrome. Écrans non essayés sur de vraies données.
- **Fichiers.** `supports/memorandum.mjs`, `diffusabilite.mjs`, `impression.mjs`
  (+ façades), `donneesPubliques.mjs`, `ficheCommerciale.mjs`, `commun.mjs`,
  `presentation.mjs`, `reglagesModeles.mjs`, `EditeurSupports.jsx`,
  `ReglagesModeles.jsx`, `journalMaj.js`, scripts et workflow.

### Tâche 8d — 30/11/2026 — en ligne (#346)

- **Ce qui change.**
  1. « Envoyer en validation » exige la checklist complète (les huit mêmes points
     que la validation). Sinon le bouton reste grisé et l'écran liste les points
     manquants.
  2. Bandeau orange « La simulation a changé depuis ce brouillon : reprenez les
     chiffres », avec le bouton « Reprendre les chiffres de la simulation » mis en
     avant. Comparaison de l'empreinte de la simulation et du bien actuels à celle
     enregistrée dans le brouillon (`donnees.source_empreinte`, ajoutée à la
     création, à la reprise et à une nouvelle version). Brouillon ancien sans
     empreinte : comparaison du relevé gardé, sinon des entrées reprises. Simulation
     introuvable : aucun bandeau (la reprise est impossible aussi).
  3. Reprise permise aussi en « en attente de validation » : l'opportunité repasse
     automatiquement en « en préparation » (événements « statut » puis
     « reprise_source »). Toujours interdite sur une version validée.
- **Droits / SQL.** Aucun SQL, aucune policy, `src/access.js` inchangé.
- **Vérifié (exemple issu des tests, données fictives).**
  `verif-invest-opportunites-reprise` étendu (13 contrôles). Écran non essayé sur de
  vraies données. Le cas d'OPP-2026-0001 se rejoue ainsi : simulation sans
  logement, puis logements saisis, ouverture de la fiche : bandeau orange.
- **Fichiers.** `transitions.mjs`, `empreinte.mjs`, `repriseSource.mjs`,
  `sourceOpportunite.mjs`, `detailOpportunite.js`, `DetailOpportunite.jsx`,
  `journalMaj.js`, script de contrôle.

### Tâche 12b — 30/11/2026 — en ligne (#347)

- **Ce qui change.**
  1. Fiche bien : les six boutons de fiches sont retirés et remplacés par
     « Commercialiser ce bien » (crée l'opportunité via l'écran de création, ou
     ouvre l'opportunité non archivée ; liste si plusieurs) et « Fiche client »
     (fiche 4c). Si la simulation active n'a pas de prix ou de loyer, un message
     clair l'explique. Un seul constructeur de données (`donneesFicheClient.mjs`)
     sert le Simulateur et la fiche bien : même chiffre, même service.
  2. Simulateur : nouveau bouton « Fiche d'analyse » (ancien `genererFiche`, qui
     n'avait plus de bouton) à côté de « Fiche client ».
  3. Onglet « Dossier investisseur » : boutons d'export retirés, phrase « Ces
     textes sont repris dans les supports de l'opportunité ».
  4. Code mort supprimé après recherche d'autres appelants (aucun) :
     `openFicheInvestisseurUnePage`, `openDossierPresentationInvestisseurPDF`,
     `openFicheClientInvestisseurPDFAvecMap`, `genererPresentationClientPDF`,
     `genererFicheBienPDF` et leurs aides.
  5. Parcours guidé en tête de l'opportunité (`ParcoursOpportunite.jsx`,
     `parcours.mjs`) : six étapes faite / en cours / à faire avec ce qui manque,
     bouton unique « Étape suivante », une étape n'est faite que si la précédente
     l'est. Lit la checklist existante sans la modifier.
- **Droits / SQL.** Aucun SQL, `src/access.js` inchangé. Le contrôle `verif-invest-correctifs-t4` a été adapté (le Simulateur passe maintenant par le constructeur commun ; la règle « ni prix négocié ni travaux » reste vérifiée).
- **Fichiers de la tâche 8d non touchés** : `transitions.mjs`,
  `repriseSource.*`, `empreinte.mjs` ; `DetailOpportunite.jsx` : composant
  inséré en tête, attributs `data-section` pour le défilement.
- **Vérifié (exemple issu des tests, données fictives).**
  `verif-invest-opportunites-parcours` ; recherche textuelle : les libellés
  retirés n'existent plus dans `Biens.jsx`. Écran non essayé sur de vraies
  données.

### Tâche 12 — 30/11/2026 — en ligne (#348)

- **Ce qui change.** Dans « Préparer les supports » : (1) format « Image de
  diffusion » : bouton « Télécharger l'image (PNG) », fichier
  `OPP-AAAA-NNNN-image.png` de 1080 × 1350 exactement, polices et photos attendues
  avant la capture, filigrane « BROUILLON — non diffusable » si le support n'est
  pas diffusable (règle de la tâche 11). (2) Format « Texte de publication » : deux
  versions (WhatsApp avec gras et 📍 📈 📞 seulement ; LinkedIn / e-mail en texte
  brut) avec accroche, localisation, stratégie, chiffres clés choisis, trois
  avantages, contact des réglages admin, référence et mention prévisionnelle
  courte ; bouton « Copier » (si le navigateur refuse, le texte est sélectionné pour
  une copie manuelle). Données publiques uniquement, pas d'IA.
- **Droits / SQL.** Aucun SQL, `src/access.js` inchangé, mêmes rôles que l'éditeur.
- **Vérifié (exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-image-texte` (20 contrôles : aucune donnée interdite,
  mention présente, aucun « à confirmer » présenté comme un chiffre, WhatsApp sous
  1 500 caractères, emojis limités, dimensions et filigrane de l'image). Essai
  hors dépôt dans Chrome : capture de 1080 × 1350 avec polices, photo et filigrane.
  Exemple de texte : `/private/tmp/claude-501/-Users-matthieufumoleau-Desktop-Profero-app/dca58f9b-9331-431f-a17c-ebdf12267ef2/scratchpad/exemple-texte-t12.txt`.
  Écran non essayé sur de vraies données.
- **Limites.** Photos du stockage (autre domaine) : lecture par le navigateur, qui
  suppose que le stockage autorise la lecture depuis l'application ; sinon l'image
  sort sans photo, avec un avertissement. Image non encore enregistrée dans un
  registre (tâche 13).
- **Fichiers.** `supports/textePublication.mjs` (+ façade), `imagePng.js`,
  `imageDiffusion.mjs`, `presentation.mjs`, `EditeurSupports.jsx`, `package.json`
  et verrou, `journalMaj.js`, script et workflow ; contrôles des tâches 10 et 11
  adaptés.

### Tâche 13 — 01/12/2026 — en attente de Matthieu (#351, contrôles verts, non fusionnée)

- **Ce qui change.** (1) Chaque téléchargement PDF ou PNG et chaque copie de texte
  depuis « Préparer les supports » ajoute une ligne au registre des supports
  (type, variante, diffusable ou non, auteur, date) ; un brouillon est noté non
  diffusable. (2) Dans le détail de l'opportunité, section « Diffusions » : bouton
  « J'ai diffusé » (canal, groupe ou destinataire, date, support diffusable utilisé,
  commentaire), grisé avec sa raison s'il n'existe aucun support diffusable ; liste
  chronologique ; deux compteurs séparés (supports générés, diffusions réelles).
  (3) La première diffusion d'une opportunité validée propose de la passer en
  commercialisation.
- **Limite.** Les fichiers ne sont pas conservés (voir journal) : le registre garde
  la trace, pas le fichier.
- **Droits / SQL (arrêt obligatoire : nouvelles policies).**
  `supabase/migrations/20261130210000_invest_opportunites_registre.sql` crée deux
  tables de registre en ajout seul, réservées aux collaborateurs ayant le droit
  « opportunités » ; retour arrière `sql/202611_invest_opportunites_registre_rollback.sql`.
  `src/access.js` inchangé.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-registre`. Écrans non essayés sur de vraies données.
- **Fichiers.** `registre.mjs` (+ façade), `registreSupabase.js`,
  `DiffusionsOpportunite.jsx`, `DetailOpportunite.jsx`, `EditeurSupports.jsx`,
  `journalMaj.js`, migration, retour arrière, script et workflow.

### Tâche 13b — 01/12/2026 — en attente de Matthieu (SQL à appliquer, non fusionnée)

- **Ce qui change.** Un support diffusable (PDF, image, texte) est conservé en fichier
  figé, en plus de sa ligne au registre. Un brouillon n'a jamais de fichier. Dans la
  section « Diffusions », chaque support diffusable avec fichier a « Ouvrir le fichier
  figé » ; sans fichier, la ligne le dit (« trace seule »).
- **SQL (arrêt : configuration de stockage existante).**
  `supabase/migrations/20261201100000_invest_opportunites_bucket_fichiers.sql`, retour
  arrière `sql/202611_invest_opportunites_bucket_fichiers_rollback.sql`. Avant : 5 Mo,
  JPEG seul. Après : 15 Mo, JPEG + PNG + PDF + texte. Aucune policy touchée.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-fichiers` : chemin, ordre dépôt puis insertion, brouillon
  sans fichier, échec de dépôt, ménage des photos qui épargne `supports/`, avant / après du
  bucket. **Non essayé dans un navigateur** : le rendu réel du PDF (pagination) et le dépôt
  réel dans le stockage ne le seront qu'après application du SQL.
- **Fichiers.** `supports/fichiersSupports.mjs` (+ façade), `supports/pdfSupport.js`,
  `fichiersSupabase.js`, `registre.mjs`, `photosOpportunite.mjs`, `EditeurSupports.jsx`,
  `DiffusionsOpportunite.jsx`, `journalMaj.js`, migration, retour arrière, script et workflow.

### Tâche 14 — 01/12/2026 — en ligne (#353 ; SQL appliqué par Matthieu le 01/12/2026, vérification OK ; migration `20261201150000` enregistrée)

- **Ce qui change.** (1) Dans le détail d'une opportunité, section « Investisseurs
  intéressés » : « Ajouter un intéressé » (nom, prénom, e-mail, téléphone, canal,
  diffusion liée parmi les diffusions déclarées, budget, financement, commentaire).
  Avant toute création, l'application cherche la personne dans les prospects et les
  clients et propose « C'est cette personne » (rattache) ou « Nouvelle personne »
  (crée un prospect). (2) Liste des intéressés : statut commercial et prochaine
  action modifiables ; chaque ajout ou changement écrit une ligne dans l'historique
  du prospect (actions) ou du client (notes). (3) Le compteur « Intéressés » de la
  liste des opportunités affiche le vrai nombre (« — » si la lecture échoue).
  Tant que le SQL n'est pas appliqué, la section affiche « Liste illisible » et le
  compteur reste « — ». (SQL appliqué le 01/12/2026 : la section lit désormais la table.)
- **Droits / SQL (arrêt obligatoire : nouvelles policies).**
  `supabase/migrations/20261201150000_invest_opportunite_interets.sql` crée la table
  `invest_opportunite_interets` (prospect OU client, un seul intérêt par personne et
  par opportunité), réservée aux collaborateurs ayant le droit « opportunités » ;
  retour arrière `sql/202611_invest_opportunite_interets_rollback.sql`. Aucune
  fonction, aucun SECURITY DEFINER. `src/access.js` inchangé.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-interets` : table, policies (1 restrictive + 1
  permissive), contrainte « un seul des deux », unicité, canaux, financements,
  statuts, retour arrière ; doublons (téléphone écrit de cinq façons, e-mail avec
  une autre casse, prospect et client), classement, nom sans accents ; parcours avec
  accès base simulé (rattachement sans création, nouvelle personne, historique,
  statut). **Écrans non essayés sur de vraies données.**
- **Limites.** Le champ « source » du prospect créé reprend le libellé du canal
  (« WhatsApp », « Groupe / communauté »…) : seuls « LinkedIn » et « Autre » figurent
  dans la liste déroulante actuelle de la fiche prospect, les autres libellés ne
  s'y afficheront peut-être pas tels quels (décision de Matthieu du 01/12/2026 : on
  n'ajoute pas pour l'instant les canaux à la liste des sources de la Prospection). Pas de fusion automatique de fiches
  déjà en double dans le CRM.
- **Fichiers.** `crm/rapprochement.mjs`, `opportunites/interets.mjs` (+ façade),
  `interetsSupabase.js`, `InteressesOpportunite.jsx`, `DetailOpportunite.jsx`,
  `Opportunites.jsx`, `listeOpportunites.mjs` (commentaire), `journalMaj.js`,
  migration, retour arrière, script et workflow.

### Tâche 15 — 01/12/2026 — en ligne (#354)

- **Ce qui change.** (1) Carte « Opportunités » dans la fiche prospect (Prospection, sous
  la note de synthèse) et dans la Vue d'ensemble de la fiche client (CRM) : liste des
  intérêts de la personne (référence, ville, stratégie, canal, statut commercial, prochaine
  action), lien vers l'opportunité (ouvre son détail), statut et prochaine action modifiables
  avec la même écriture d'historique que la tâche 14 (mêmes fonctions). (2) « Proposer une
  opportunité » : liste des seules opportunités en commercialisation que la personne n'a pas
  déjà ; crée l'intérêt avec le canal « Autre » et écrit l'historique CRM. (3) À la
  conversion d'un prospect en client (création ou rattachement à un client existant), ses
  intérêts passent au client. Doublon (le client a déjà un intérêt pour la même
  opportunité) : celui du client est conservé, celui du prospect est retiré APRÈS avoir
  été consigné dans une note du client, et le message de conversion le dit.
- **Droits.** Aucun SQL, aucune policy, `src/access.js` inchangé. La carte n'apparaît que si
  le rôle a la page « opportunités » (`canSee("opportunites")`) ; elle s'appuie sur les
  policies existantes de la table des intérêts.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-carte-crm` : sur PostgreSQL en mémoire, le déplacement
  prospect → client passe en une seule mise à jour, change d'un seul côté est refusé
  (contrainte), le doublon est refusé (unicité) ; règles pures ; parcours avec accès base
  simulé ; branchements dans les écrans. **Écrans non essayés sur de vraies données.**
- **Limites.** (a) Si la personne qui convertit n'a pas le droit « opportunités », le
  rattachement n'est pas tenté (la lecture serait vide) : les intérêts restent sur la fiche
  prospect, et le bouton « Rattacher au client » de la carte du prospect converti permet de
  le refaire. (b) Les deux écritures de la conversion ne sont pas dans une transaction :
  un échec du rattachement n'annule pas la conversion, il est affiché. (c) L'ancienne vue
  du CRM n'a pas la carte.
- **Fichiers.** `opportunites/carteCrm.mjs` (+ façade), `carteCrmSupabase.js`,
  `CarteOpportunitesCrm.jsx`, `InteressesOpportunite.jsx` (ligne d'intérêt réutilisable),
  `Prospection.jsx`, `crm/FicheClientV2.jsx`, `crm/CrmV2.jsx`, `CRM.jsx`, `PageInvest.jsx`,
  `journalMaj.js`, script et workflow.

### Tâche 16 — 01/12/2026 — en ligne (#357)

- **Ce qui change.** Dans le détail d'une opportunité, section « Investisseurs compatibles »
  (bouton « Chercher les investisseurs compatibles ») : liste triée des prospects et des clients actifs
  avec score sur 100, niveau, nombre de critères comparés, une pastille par critère (budget, apport et
  capacité d'emprunt, zone, stratégie, type de bien : « Correspond », « Plutôt », « Écart », « Non
  renseigné », « Non évaluable ») et le détail des raisons. Exclus : prospects supprimés, perdus,
  convertis ; clients inactifs ou terminés ; personnes déjà intéressées par l'opportunité (leur nombre
  est affiché). « Proposer » crée l'intérêt (canal « Autre ») et l'historique CRM ; la personne sort de
  la liste et la section « Investisseurs intéressés » se relit.
- **Droits.** Aucun SQL, aucune policy, `src/access.js` inchangé. Lecture seule des prospects et des
  clients (déjà lus par la tâche 14) ; l'adresse du bien n'est jamais lue.
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-compatibles` : bornes de la fourchette, critères absents jamais notés,
  zones (ville, abréviation, code postal, département, Corse), exclusions, tri, lectures en échec,
  proposition. **Écrans non essayés sur de vraies données.**
- **Limites.** Noms de département et de région non reconnus dans la zone ; stratégie des prospects
  et des clients reconnue par mots-clés (locatif, achat-revente, division, patrimonial) ; les fiches
  prospect actuelles n'ont pas de champ « type de bien » ni « stratégie » à la saisie : ces critères
  seront le plus souvent « non renseigné » ; aucun rapprochement entre un prospect et un client qui
  seraient la même personne (la personne peut apparaître deux fois) ; budget et financement non
  comparés tant que la version n'est pas validée.
- **Fichiers.** `opportunites/compatibilite.mjs` (+ façade), `compatiblesSupabase.js`,
  `InvestisseursCompatibles.jsx`, `DetailOpportunite.jsx`, `interetsSupabase.js` (export de la
  lecture par pages), `journalMaj.js`, script et workflow.

### Tâche 17 — 01/12/2026 — en ligne (#361 ; liste des champs publics validée par Matthieu le 01/12/2026 ; jeton inconnu → 404 vérifié en production)

- **Ce qui change.** (1) Route serveur `GET /api/opportunite-publique?jeton=…` : lit
  seulement le contenu public figé dans la version validée courante, non expirée, d'une
  opportunité en commercialisation dont la page est activée ; la réponse est reconstruite
  champ par champ (liste blanche), même si la colonne contenait plus ; photos en liens
  signés de 30 minutes, seulement celles figées dans la version ; le même « introuvable »
  pour un jeton inconnu, une page désactivée, non commercialisée, à actualiser, expirée
  ou sans contenu ; limitation à 60 requêtes par minute et par IP ; `X-Robots-Tag:
  noindex`, `Cache-Control` de 30 secondes. (2) La validation remplit maintenant la
  colonne `donnees_publiques`. (3) Page `/o/:jeton` : ville et secteur, photos, chiffres
  clés avec leur nature, points forts, mention prévisionnelle, boutons « Recevoir le
  dossier complet » et « Prendre rendez-vous » (e-mail ou téléphone des coordonnées
  commerciales ; le formulaire arrive en tâche 18). (4) Aperçu de lien : les robots
  d'aperçu reçoivent l'application avec le titre, la ville et la photo principale ; les
  navigateurs, l'application normale. (5) Détail de l'opportunité : section « Page
  publique » (interrupteur, copier le lien, régénérer le lien ; activation seulement en
  commercialisation avec une version diffusable et au moins une photo).
- **Ce qui devient public, exactement.** titre, accroche, description, stratégie, ville,
  secteur ; points forts ; risques ; 4 à 6 chiffres clés (libellé, valeur, nature) ;
  plan de financement estimé (investissement global, honoraires Profero Invest, apport,
  emprunt, mensualité) ; logements (type, loyer estimé) ; photos choisies (liens signés) ;
  mentions (dont la mention prévisionnelle, toujours) ; coordonnées commerciales (nom,
  téléphone, e-mail des réglages) ; date de fin de validité. Jamais : adresse, vendeur,
  agence, lien d'annonce, prix négocié ou d'acquisition, budget travaux, postes de coût,
  notes, historique de négociation, référence, identifiants, chemins de stockage.
- **Droits.** Aucun SQL, aucune policy, `src/access.js` inchangé. Toute lecture passe
  par la clé de service côté serveur ; le navigateur du visiteur ne parle jamais à la base.
  Variables Vercel : `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_URL` (ou `VITE_SUPABASE_URL`),
  déjà utilisées par `api/send-email.js` : à vérifier qu'elles existent aussi en
  environnement Aperçu (Preview).
- **Limites connues.** Les versions validées avant cette tâche ont une colonne publique
  vide : leur page n'est activable qu'après une nouvelle version. Limitation de débit
  par instance. Un lien désactivé ou régénéré peut rester servi jusqu'à 30 secondes par
  le cache ; une photo déjà chargée reste visible jusqu'à 30 minutes. Tâches existantes
  `verif-send-email` et `verif-portail-ecran` adaptées (liste d'exclusion du service
  worker, `initPWA`). **Écran et route non essayés sur de vraies données ni sur
  l'aperçu Vercel.**
- **Arrêt obligatoire (surface publique) : levé.** Matthieu a donné son accord le 01/12/2026
  sur la liste exacte des champs publics ci-dessus ; après fusion, un jeton inconnu répond
  bien « introuvable » (404) en production.
- Fichiers : `api/opportunite-publique.js`, `api/_lib/opportunitePublique.js`,
  `api/_lib/limiteDebit.js`, `src/Invest/opportunites/pagePublique.mjs`,
  `pagePubliqueFigee.mjs` (+ façades), `PagePubliqueOpportunite.jsx`, `validation.mjs`,
  `DetailOpportunite.jsx`, `src/PagePublique/PageOpportunitePublique.jsx`,
  `src/main.jsx`, `vite.config.js`, `vercel.json`, `journalMaj.js`, script et workflow.
### Tâche 19 — 01/12/2026 — en ligne (#359)

- **Ce qui change.** La page « Opportunités » a deux onglets : « Opportunités » (la liste) et « Tableau de
  bord ». Le tableau de bord affiche douze chiffres, avec choix de la période (30 jours, 90 jours, année en
  cours, depuis le début, 90 jours par défaut) : opportunités commercialisables, nouvelles opportunités,
  supports générés (diffusables / brouillons), diffusions réelles, prospects générés, qualifiés, rendez-vous,
  réservations, nouveaux clients, taux de conversion, chiffre d'affaires potentiel et réellement généré.
  Survol d'un chiffre = son explication.
- **Règles retenues (à valider par Matthieu).** (1) « Commercialisable » = statut en commercialisation ET
  version validée non expirée. (2) Qualifiés, rendez-vous, réservations = intéressés ayant atteint AU MOINS
  l'étape d'après leur statut actuel ; un « perdu » n'est dans aucune étape (l'historique des statuts n'est pas
  conservé). (3) Nouveaux clients = intérêts « Converti ». (4) Taux = convertis ÷ intéressés de la période ;
  sans intéressé : « — ». (5) Chiffre d'affaires potentiel = honoraires de la version validée des opportunités
  en commercialisation ou réservées ; réel = opportunités converties. Ces deux montants et « commercialisables »
  sont un état actuel, indépendant de la période (aucune date de conversion n'est enregistrée sur l'opportunité).
  Une opportunité sans honoraires confirmés n'est pas comptée et le montant le signale ; si aucune n'en a :
  « à confirmer ».
- **Aucun faux zéro.** Une lecture en échec (opportunités, versions, intérêts, supports, diffusions) donne « — »
  sur les chiffres concernés, avec un message ; seul un vrai zéro s'affiche 0.
- **Même chiffre = même service.** Module pur `tableauBordOpportunites.mjs` ; les lignes viennent de la même
  lecture que la liste (`listeSupabase.js`, extraite de `Opportunites.jsx`), les compteurs de supports et de
  diffusions de `compteurs` (registre.mjs).
- **Droits.** Aucun SQL, aucune policy, `src/access.js` inchangé : visible avec la page « opportunités » (admin
  par auto-grant ; les autres rôles selon la configuration existante de cette page).
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-tableau-bord` : périodes, douze indicateurs, honoraires, lectures en échec, pureté.
  **Écran non essayé sur de vraies données.**
- **Limites.** Les honoraires ne figurent que dans les versions validées ; la valeur « honoraires » reprend la
  donnée de la version. Règle de Matthieu (rappelée le 01/12/2026) : un 0 venu de la simulation = « à confirmer »
  (la conversion le laisse absent), un 0 SAISI dans l'opportunité = vrai 0 (compté, sans mention « à confirmer »).
  Correction du 01/12/2026 : ce compte rendu disait par erreur qu'un 0 saisi comptait comme « à confirmer » ; le
  code respectait déjà la règle, et le contrôle 9b de `verif-invest-opportunites-tableau-bord` la verrouille.
- **Fichiers.** `tableauBordOpportunites.mjs` (+ façade), `tableauBordSupabase.js`, `listeSupabase.js`,
  `TableauBordOpportunites.jsx`, `Opportunites.jsx`, `listeOpportunites.mjs` (honoraires, date de création,
  validité), `journalMaj.js`, script et workflow.

### Tâche 20 — 01/12/2026 — en ligne (#362)

- **Ce qui change.** Dans l'onglet « Tableau de bord », une zone « Analyses » : cinq découpages (consultant,
  opportunité, stratégie, canal de diffusion, période par mois), chacun avec un tableau triable (clic sur le
  titre de colonne, second clic = ordre inverse) et des barres simples en HTML pour la colonne choisie. La
  période choisie en haut s'applique aussi aux analyses. Colonnes : nouvelles opportunités, supports,
  diffusions, intéressés, qualifiés, rendez-vous, réservations, convertis, taux de conversion, chiffre
  d'affaires potentiel et réel (selon le découpage).
- **Règles retenues (à valider par Matthieu).** (1) Intéressés, supports et diffusions sont rattachés au
  consultant de l'opportunité (pas à celui qui a saisi l'intérêt). (2) Canal d'un intéressé = celui noté à sa
  saisie ; la colonne « dont liés à une diffusion » compte ceux rattachés à une diffusion précise ; « Intéressés
  par diffusion » = intéressés ÷ diffusions du canal, « non disponible » quand le canal n'a aucune diffusion.
  (3) La page individuelle (canal « page », phase 5) n'a pas de diffusion : « non disponible ». (4) Supports,
  nouvelles opportunités et chiffre d'affaires n'ont pas de canal : absents de cette analyse. (5) Le chiffre
  d'affaires n'est pas ventilé par mois (aucune date de conversion enregistrée). (6) Un intérêt dont
  l'opportunité n'a pas été lue apparaît sur une ligne « Opportunité non lue » au lieu d'être perdu.
- **Même chiffre = même service.** Mêmes fonctions de comptage que les indicateurs de la tâche 19 ; le contrôle
  vérifie que la somme d'une colonne sur toutes les lignes retrouve l'indicateur, pour chaque période.
- **Aucun faux zéro.** « non disponible » = la donnée n'existe pas pour ce découpage ; « — » = non lue ou non
  calculable (ex. taux sans intéressé) ; « à confirmer » = honoraires non confirmés ; un 0 est un vrai zéro.
- **Droits.** Aucun SQL, aucune policy, `src/access.js` inchangé (même visibilité que la page « opportunités »).
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-analyses` (12 contrôles). **Écran non essayé sur de vraies données.**
- **Fichiers.** `tableauBordOpportunites.mjs` (analyses), `AnalysesOpportunites.jsx`, `TableauBordOpportunites.jsx`,
  `journalMaj.js`, script et workflow.

### Tâche 18 — 01/12/2026 — en attente de Matthieu (#363, contrôles verts, non fusionnée, SQL à appliquer)

- **Ce qui change.** (1) Table d'attente `invest_opportunite_demandes` : une demande = ce que le
  visiteur a saisi, le texte de consentement exact et la date d'accord, une empreinte de l'IP
  (jamais l'IP en clair), un user-agent raccourci, l'état (nouvelle, rapprochée, ignorée),
  `interet_id` rempli au rapprochement. (2) Route serveur, dans `api/opportunite-publique.js`
  par méthode HTTP : `GET …?jeton=…&formulaire=1` (horodatage signé + texte de consentement) et
  `POST` (enregistrement). Même contrôle du jeton que la lecture publique, même 404 ;
  validation stricte ; réponse générique « Merci, nous revenons vers vous. » ; anti-spam (champ
  piège, délai minimal de 4 s, 3 envois par IP et par opportunité par heure, 30 par opportunité).
  (3) Page publique : formulaire « Je suis intéressé » (nom, prénom, e-mail, téléphone, budget
  envisagé, message, case de consentement) ; « Recevoir le dossier complet » et « Prendre
  rendez-vous » l'ouvrent avec l'objet prérempli dans le message. (4) Application : section
  « Demandes reçues » dans l'opportunité (« Rapprocher » : même recherche de doublons que la
  tâche 14, rattache la personne ou crée un prospect source « Page opportunité », crée l'intérêt
  canal « page » et lie la demande ; « Ignorer » : spam, rien créé) et colonne / mention « Demandes
  à traiter » dans la liste. Rien n'entre dans le CRM sans ce geste.
- **Texte de consentement affiché (figé côté serveur).** « J'accepte que Profero Invest utilise
  les informations saisies dans ce formulaire pour me recontacter au sujet de cette opportunité.
  Elles sont conservées 3 ans après notre dernier contact, puis supprimées. Je peux demander
  l'accès à mes données ou leur suppression à tout moment en écrivant à {e-mail des réglages}. »
- **Prévenir le consultant : notification interne.** Ligne dans la cloche existante
  (`invest_action_notifications`), écrite côté serveur pour le consultant de l'opportunité, sans
  aucune donnée du visiteur. Pas d'e-mail (le mécanisme d'envoi est réservé aux collaborateurs et
  aux crons). Sans consultant attribué : seulement la section « Demandes reçues » et le compteur.
- **Droits / SQL (arrêt obligatoire : nouvelle table, surface publique).** Migration
  `supabase/migrations/20261201170000_invest_opportunite_demandes.sql` (retour arrière :
  `sql/202611_invest_opportunite_demandes_rollback.sql`), purement additive : la table, deux
  index, RLS, RESTRICTIVE `profero_collaborateurs_seulement`, permissive
  `invest_peut_voir('opportunites')`, droits du rôle anonyme retirés. `src/access.js` inchangé.
  Variables Vercel à créer par Matthieu (noms seulement) : `OPPORTUNITE_HMAC_SECRET`,
  `OPPORTUNITE_IP_SEL` (sans elles la route répond 503, jamais de valeur par défaut).
- **Vérifié (sur GitHub, exemple issu des tests, données fictives).** Contrôle
  `verif-invest-opportunites-formulaire` (27 contrôles) : aucun accès anonyme à la table (deux
  verrous indépendants), pièges, délai, consentement manquant, limites, 404 identiques à la
  lecture publique, aucune IP en clair, aucune information sur l'existence d'une personne,
  rapprochement sans doublon. **Écran et route non essayés sur de vraies données.**
- **Limites.** (a) Aucune purge automatique à 3 ans : la promesse du consentement reste à tenir
  par une purge à prévoir (tâche à décider). (b) Une demande « ignorée » conserve ses données
  (3 ans) ; la suppression sur demande se fait à la main. (c) Le délai minimal protège contre les
  robots simples, pas contre un robot qui attend 4 s. (d) Pas d'adresse `/api/opportunite-interet` :
  le formulaire partage la fonction de lecture (voir journal).
- **Arrêt obligatoire.** Question pour Matthieu : « Peut-on appliquer le SQL, créer les deux
  variables dans Vercel et fusionner la tâche 18 (formulaire d'intérêt public) ? »
- **Fichiers.** Migration et rollback ; `api/opportunite-publique.js`,
  `api/_lib/opportuniteInteretRoute.js`, `api/_lib/opportuniteInteret.js`,
  `api/_lib/opportunitePublique.js` ; `demandePublique.mjs` (+ façade), `demandesSupabase.js`,
  `DemandesOpportunite.jsx`, `DetailOpportunite.jsx`, `Opportunites.jsx`, `listeSupabase.js`,
  `listeOpportunites.mjs`, `interets.mjs` (source du prospect), `PageOpportunitePublique.jsx`,
  `journalMaj.js`, script et workflow ; contrôles `page-publique` (méthodes) et `tableau-bord`
  (règle des honoraires) adaptés.

## Synthèse finale — 01/12/2026

**Ce qui a changé pour l'équipe.** Un bien du stock devient une opportunité en un clic
(« Commercialiser ce bien »). Un parcours en six étapes guide le collaborateur : source,
chiffres, photos, textes et checklist, validation, supports. Les chiffres viennent d'un
moteur de calcul unique, chaque donnée porte sa nature (réel, estimé, calculé, à
confirmer) et rien n'est inventé. La validation fige une version (photos comprises,
30 jours) ; une modification du bien la signale « à actualiser ». Les supports sont
produits depuis une seule source et une charte fixe : fiche commerciale, mémorandum,
image 1080×1350, texte WhatsApp et LinkedIn, avec registre des supports générés, fichiers
figés et diffusions réelles. Les intéressés sont rattachés au CRM sans doublon ; les
investisseurs compatibles sont proposés à partir de leur budget et de leur zone. Une page
publique par lien secret et un formulaire alimentent une liste d'attente que le
collaborateur rapproche du CRM. Un tableau de bord et des analyses suivent la
commercialisation.

**Ce qui a changé pour la direction.** Validation réservée à l'admin et à la direction
(un admin peut valider ce qu'il a préparé, avec trace). Sept boutons de fiches
redondants retirés au profit de trois usages. Données publiques filtrées côté serveur
par liste blanche ; adresse, vendeur, agence, prix négocié et notes jamais diffusés.

**Chiffres avant / après.** Extraction du moteur : 0 € d'écart sur 225 simulations
réelles (92 biens). Correctif du coût total : 87 biens sur 92 auraient été écrasés à la
prochaine modification de leur fiche (83 avec un écart de plus de 500 €) ; aucun ne
l'est plus. Détails hors dépôt (données réelles).

**Points en suspens.** Purge à 3 ans des demandes ; vérification du bandeau
« à actualiser » ; contrôle nocturne des écarts ; noms de départements et régions dans
la compatibilité ; champs stratégie et type de bien absents des fiches prospect.

**Entrées ajoutées dans `src/Renovation/journalMaj.js`.** Une par tâche visible :
correctifs (tâche 4), fiche client (4c), liste, création, validation, garde-fous,
photos, éditeur, fiche et mémorandum, image et texte, fiches simplifiées et parcours,
registre et fichiers figés, intérêts, carte CRM, compatibles, page publique,
formulaire, tableau de bord, analyses.

### Tâche 21 · correctif — 01/12/2026 — en ligne (#366)

- **Ce qui change.** Créer une opportunité ou reprendre les chiffres ne recopie plus aucun texte du Simulateur
  (description, atouts, travaux, note interne) ni du dossier investisseur : description, points forts et risques
  restent vides, avec l'invite « À rédiger pour l'investisseur ». À la préparation d'une nouvelle version, un
  avertissement « Ce texte vient du Simulateur : relisez-le avant diffusion » s'affiche si la description est
  identique à un texte de la source. La checklist compte un neuvième point automatique, « Textes rédigés pour
  l'investisseur » : en échec si titre, accroche ou description est vide, si la description vaut « TEST » ou fait
  moins de 10 caractères, ou si l'un des trois est identique à un texte de la simulation (casse, accents et
  espaces ignorés).
- **Inchangé.** Les textes des opportunités déjà créées ne sont pas modifiés : ceux qui viennent du Simulateur
  seront signalés à la prochaine nouvelle version et bloqueront l'envoi en validation. Aucun SQL.
- **Vérifié (sur GitHub, exemples issus des tests, données fictives).** Contrôles création, reprise, validation
  (30/30), photos et parcours adaptés, tous verts. **Écran non essayé sur de vraies données.**
- **Fichiers.** `sourceOpportunite.mjs`, `repriseSource.mjs`, `checklist.mjs`, `detailOpportunite.js`,
  `DetailOpportunite.jsx`, `CreerOpportunite.jsx`, `journalMaj.js`, scripts de contrôle.
