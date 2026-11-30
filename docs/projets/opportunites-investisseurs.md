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
| 3 | Compléments du moteur : frais d'agence (FAI / net vendeur), mobilier, vacance, assurance emprunteur, achat-revente, division ; nature de chaque donnée | à faire | auto | tests des formules ; « donnée absente = non évaluable » ; écarts expliqués ligne par ligne | |
| 4 | Correctifs : `cout_total` non écrasé, fiche client sans prix négocié ni travaux, normalisation du téléphone | à faire | auto, avec tableau avant / après | tableau avant / après ; test du téléphone sur plusieurs formats | |
| — | **Démonstration fin de phase 1b** | à faire | arrêt | | |
| 5 | Tables `invest_opportunites`, `_versions` et journal, policies, page dans `access.js` | à faire | **arrêt obligatoire (droits)** | PGlite : un compte portail ne lit rien ; une version validée refuse toute modification | |
| 6 | Liste des opportunités (cartes, tableau, filtres) | à faire | auto | | |
| 7 | Bouton dans la fiche bien et pré-remplissage avec la nature de chaque donnée | à faire | auto | | |
| 8 | Transitions, checklist, validation (admin, direction, pas le préparateur), empreinte et écarts | à faire | auto | tests des transitions ; modifier les travaux fait passer en « à actualiser » | |
| — | **Démonstration fin de phase 2** | à faire | arrêt | | |
| 9 | Photos retenues copiées dans le bucket `invest-opportunites` | à faire | auto (bucket avec la policy) | | |
| 10 | Éditeur, aperçu en direct, réglages admin des modèles | à faire | auto | | |
| 11 | Fiche une page et mémorandum (impression A4, variante C) | à faire | auto | mémorandum de 4 à 6 pages ; aucune clé interdite | |
| 12 | Image 1080×1350 (variante A) et texte de publication | à faire | auto | PNG de 1080×1350 exactement | |
| 13 | Registre des supports générés et des diffusions | à faire | auto | régénérer ne remplace pas l'ancien fichier | |
| — | **Démonstration fin de phase 3** | à faire | arrêt | | |
| 14 | Table des intérêts et fonction de rapprochement commune (e-mail, téléphone, nom ; prospects et clients) | à faire | auto | deux intérêts saisis dans des formats différents ne créent qu'une fiche | |
| 15 | Carte « Opportunités » dans les fiches prospect et client, prochaine action, historique | à faire | auto | | |
| 16 | Recherche des investisseurs compatibles (budget, zone, objectif) | à faire | auto | | |
| — | **Démonstration fin de phase 4 et confirmation de l'avis juridique** | à faire | arrêt | | |
| 17 | Page `/o/:jeton`, fonction serveur de lecture, aperçu WhatsApp | à faire | **arrêt obligatoire (surface publique, droits)** | un appel anonyme ne renvoie que la version publique ; une page désactivée répond « introuvable » | |
| 18 | Formulaire d'intérêt vers la table d'attente (anti-spam, consentement) | à faire | auto | | |
| 19 | Tableau de bord commercial | à faire | auto | mêmes requêtes que les listes | |
| 20 | Analyses par consultant, canal, stratégie et période | à faire | auto | | |

## Journal des décisions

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
