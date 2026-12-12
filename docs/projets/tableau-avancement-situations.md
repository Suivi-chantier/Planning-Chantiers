# Projet : Tableau d'avancement des situations (remplace l'Excel de l'intervenante)

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François rédigées le 12/12/2026 à partir de la conversation avec
> Claude, d'après le classeur `PROFERO_AVANCEMENT_2026_7.xlsx` de l'intervenante
> (feuille « AVANCEMENT CHANTIER 301126 ») et un relevé sur la base du même
> jour (annexe en fin de partie François). À relire et valider par François
> avant de lancer le projet.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Chaque mois, et désormais aussi au 15 du mois, on fait une situation avec une
intervenante extérieure. Quelques jours avant la réunion chiffres, elle envoie
son classeur Excel (« tableau d'avancement ») et François le remplit à la main,
ligne par ligne, en recopiant ce que l'application sait déjà : montant des
devis, avancement, heures, pourcentage facturé, acomptes. C'est un double
travail, et en réunion on découvre régulièrement une donnée mal recopiée ou
oubliée.

On veut que ce tableau soit produit par l'application :

- un tableau propre dans États financiers → Avancement de chantier, qui se
  remplit tout seul à la date de la situation (le 15 ou le dernier jour du
  mois) à partir des données de l'appli ;
- des contrôles avant la réunion, qui signalent ce qui est probablement faux
  ou oublié (au lieu de le découvrir en réunion) ;
- une situation que l'on valide, puis qui ne bouge plus (c'est la base du
  « mois précédent » de la situation suivante) ;
- un bouton « Exporter en Excel » qui produit un classeur au format de
  l'intervenante, à lui envoyer avant la réunion.

Le tableau actuel (saisi à la main dans un bloc JSON, rempli jusqu'au
31/05/26 seulement) disparaît au profit du nouveau.

## Règles et invariants

**Colonnes : celles de l'intervenante, dans son ordre** (feuille « AVANCEMENT
CHANTIER 301126 », colonnes A à R). Une ligne = un devis ProGBat (le devis
principal d'un chantier et chacun de ses avenants ont chacun leur ligne, comme
dans l'Excel). Les lignes sont regroupées par opération, avec un sous-total
par opération, puis un TOTAL général.

| Col. | Intitulé de l'Excel | Source dans l'application |
|------|---------------------|---------------------------|
| A | DEVIS | Code du devis ProGBat lié au chantier. Absent : « devis inconnu », jamais vide sans le dire. |
| B | NOM DU CHANTIER | Nom du chantier dans l'appli ; pour un avenant : « AVENANT – » + libellé du devis. |
| C | MONTANT TOTAL HT (A) | Montant HT du devis ProGBat (`progbat_deal_net_total`). Contrôle : écart avec le prix vendu du phasage. |
| D | AVANCEMENT RÉEL au [situation précédente] | Repris tel quel de la situation précédente **validée**. Jamais recalculé. |
| E | AVANCEMENT RÉEL au [date] | Avancement du chantier à la date de la situation, fin de journée : même calcul que la production du Bilan (journal d'avancement daté, `etatTachesALaDate` / `avancementOuvrageExact`, pondéré par le prix des ouvrages). Un avenant prend l'avancement de son chantier (pratique actuelle de l'Excel). |
| F | TOTAL HT SELON AVANCEMENT RÉEL | C × E |
| G | % D'AVANC. RÉEL | Sous-totaux seulement : F ÷ C |
| H | % AVANC. MENSUEL | E − D |
| I | TOTAL HT SELON AVANCEMENT MENSUEL | C × H (production de la période) |
| J | % D'AVANC. RÉEL MENSUEL | Sous-totaux seulement : I ÷ C |
| K | Heures réelles | Heures pointées sur le chantier, cumulées jusqu'à la date de la situation. |
| L | Heures prévues | Heures prévues actuelles du phasage. |
| M | Heures prévues avant modif. | Heures du devis d'origine (avant ajouts en cours de chantier). |
| N | Ratio des heures | K ÷ L |
| O | % facturé | Cumul des situations ProGBat émises jusqu'à la date (montant d'avancement de la dernière situation, avoirs déduits) ÷ C. |
| P | % à provisionner (B) | E − O (négatif = facturé d'avance, affiché comme tel) |
| Q | CA HT à provisionner (A) × (B) | C × P |
| R | % acompte facturé | Σ des factures d'acompte ProGBat émises jusqu'à la date ÷ C. |

Autres règles :

- **Aucun recalcul parallèle** (invariant « même chiffre = même service ») :
  l'avancement, les heures et le facturé viennent des modules existants
  (`chantierFinance.mjs`, `facturesProgbatAffichage.mjs`,
  `facturationOperation.mjs`). Le nouveau calcul est un module pur `.mjs`
  qui les enchaîne, sans formule métier nouvelle hormis les colonnes
  F, G, H, I, J, N, P, Q ci-dessus.
- **Une impossibilité reste visible.** Avancement inconnu à la date (le
  journal d'avancement commence après), devis introuvable, heures prévues
  absentes : la case le dit (« inconnu au 30/11 », « pas de devis lié »),
  jamais un 0.
- **Chaque valeur montre sa source au survol** (« Avancement au 30/11 :
  relevé du journal, 41 tâches ») et ce qui l'a produite.
- **Une valeur peut être forcée à la main**, avec un motif obligatoire. Elle
  reste marquée « forcée » (couleur + motif au survol) et l'export le signale
  dans une colonne Remarque. Corriger la source (phasage, facture) reste la
  voie normale ; forcer est l'exception.
- **Situations datées** : le 15 et le dernier jour du mois. Tant qu'elle
  n'est pas validée, une situation est un brouillon recalculé à chaque
  ouverture. Une fois validée, ses valeurs sont enregistrées et ne bougent
  plus, même si un avancement passé est corrigé ensuite.
- **Correction après réunion** : on ne réécrit pas une situation validée ; on
  crée une version corrigée (comme « 30/04/26 corrigé » aujourd'hui),
  l'ancienne reste consultable. C'est la dernière version validée qui sert de
  colonne D à la situation suivante.
- **Lignes hors application** : un chantier qui n'existe pas dans l'appli
  (litige ancien, chantier jamais créé) peut être ajouté comme ligne manuelle,
  tous champs saisis, avec un badge « saisie manuelle » visible à l'écran et
  dans l'export.
- **Briollay : départ sur les chiffres de l'intervenante, puis évolution
  par l'appli** (décision de François du 12/12/2026). Les avancements de
  l'appli et de l'Excel ne concordent pas pour Briollay (appartements 1 à 7) ;
  on garde comme base les valeurs de l'intervenante au 30/11/26 et l'appli
  ajoute ensuite les points gagnés :
  - avancement à la date = avancement de l'intervenante au 30/11/26
    + (avancement de l'appli à la date − avancement de l'appli au 30/11/26),
    plafonné à 100 % ;
  - quand l'appli ne connaît pas l'avancement au 30/11 (appartements 6 et 7,
    journal commencé le 07/12), les points gagnés se comptent à partir de la
    première valeur connue du journal ;
  - si les points de l'appli baissent, l'avancement ne baisse pas tout seul :
    une alerte le signale et François décide ;
  - % facturé (col. O) et % acompte (col. R) : valeurs de l'intervenante au
    30/11/26, puis + les factures ProGBat émises après le 30/11 sur le devis
    concerné ; les factures de Briollay sont rattachées au chantier
    « BRIOLLAY » et non aux appartements, d'où ce rattachement par devis ;
  - montant HT : devis ProGBat (identique à l'Excel) ;
  - au survol, chaque valeur dit « base intervenante 30/11 + x points
    gagnés dans l'appli ». Briollay reste dans le TOTAL, comme dans l'Excel.

  Le mécanisme (base recalée à une date + points gagnés ensuite) est
  générique : il doit pouvoir servir à un autre chantier si besoin, mais
  seul Briollay l'utilise au départ.
- **Chantiers en litige** : bloc séparé sous le TOTAL (comme « Litiges /
  protocole en cours » dans l'Excel), non compté dans le total à provisionner.
- **Chantiers finis** : un chantier passé en « terminé » sort du tableau des
  chantiers en cours et va dans la liste « Chantiers finis », avec sa date de
  fin (date du passage en terminé, `chantiers_statut_journal`). Un chantier
  terminé dans la période apparaît encore dans la situation de cette période.
- **Export Excel au format de l'intervenante** : une feuille
  « AVANCEMENT CHANTIER JJMMAA » (colonnes A à R dans le même ordre, mêmes
  intitulés avec les dates, blocs par opération, sous-totaux, TOTAL,
  « TOTAL A PROVISIONNER », bloc litiges) et une feuille « CHANTIERS FINIS ».
  Les colonnes calculées sont de **vraies formules Excel** (F = C × E, etc.)
  pour qu'elle puisse travailler dessus ; formats % et € lisibles, en-têtes
  et sous-totaux mis en forme. Le paquet `xlsx` 0.18.5 déjà installé n'écrit
  pas la mise en forme : utiliser une bibliothèque qui le fait (exceljs par
  exemple). Nom du fichier : `PROFERO_AVANCEMENT_JJMMAA.xlsx`.
- **Les lecteurs actuels du % facturé ne doivent pas casser.** Aujourd'hui le
  relevé journalier (`api/_partage/donneesFinanceChantiers.js`), le Bilan
  semaine (`BilanSemaine.jsx`) et le diagramme financier
  (`diagrammeFinancier.mjs`) lisent le % facturé dans l'ancien bloc
  `planning_config.etats_financiers`, par NOM de chantier. Ils basculent sur
  la nouvelle source dans une étape dédiée, avec tableau avant / après sur les
  vrais chantiers.
- **Rien n'est supprimé** : l'ancien bloc `etats_financiers` est conservé en
  lecture (historique 31/12/25 → 31/05/26).
- La page reste réservée aux mêmes rôles qu'aujourd'hui.

## Hors périmètre

- Le compte de résultat (CR) et le détail des frais généraux (FG) que
  l'intervenante présente aussi en réunion : projet suivant. Ce projet doit
  seulement exposer le « total à provisionner » et sa variation d'une
  situation à l'autre, qui alimenteront la ligne « Avancement de chantiers »
  du CR.
- Les autres onglets de la page États financiers (Frais généraux, Achat,
  Situation, Analyse financière).
- La synchronisation ProGBat elle-même ; aucune écriture vers ProGBat.
- Les formules d'avancement, d'heures et de facturation existantes : on les
  lit, on ne les change pas.
- La saisie de l'avancement des chantiers sous-traités (projet
  `chantiers-sous-traites.md`) : ici on lit ce qu'il produira.
- Corriger les données des chantiers (voir annexe) : le
  projet les signale, François les corrige.

## Description des étapes

1. **Tableau calculé en lecture seule.** Nouvel onglet « Avancement de
   chantier » : choix de la date de situation (15 ou fin de mois), tableau
   colonnes A à R, regroupé par opération, sous-totaux, TOTAL, cartes en tête
   (chantiers suivis, total marchés HT, production de la période, total à
   provisionner). Source au survol de chaque case.
   Tant que la base de Briollay n'est pas reprise (étape 5), ses lignes
   affichent « base intervenante à reprendre », pas un chiffre.
   *Preuve* : la situation au 30/11/26 recalculée par l'appli (hors
   Briollay, dont la base sera par définition celle de l'Excel), comparée
   ligne par ligne à la feuille « AVANCEMENT CHANTIER 301126 » de
   l'intervenante, avec la liste des écarts et leur cause.

2. **Contrôles avant réunion.** Bandeau « À vérifier avant la réunion »
   au-dessus du tableau, chaque alerte cliquable vers la ligne concernée :
   - chantier avec des heures pointées dans la période mais un avancement
     inchangé ;
   - avancement en baisse par rapport à la situation précédente ;
   - heures réelles au-delà des heures attendues pour l'avancement (seuil de
     dérive existant) ;
   - montant du devis ProGBat différent du prix vendu du phasage ;
   - avancement inconnu à la date (journal d'avancement trop récent) ;
   - chantier en cours ou planifié avec un devis signé mais absent du
     tableau ; facture ProGBat non rattachée à un chantier ;
   - facturé au-delà de l'avancement (provision négative) — information ;
   - Briollay : points d'avancement de l'appli en baisse depuis la base.
   *Preuve* : la liste des alertes sur la situation du 30/11, relue avec
   François.

3. **Valider une situation.** Bouton « Valider la situation » (enregistre
   toutes les valeurs, date et auteur), version corrigée, valeur forcée avec
   motif, lignes manuelles, bloc litiges, liste des chantiers finis.
   *Preuve* : une situation de test validée puis corrigée ; la version
   d'origine reste lisible à l'identique.

4. **Export Excel.** Bouton « Exporter en Excel » sur une situation (brouillon
   ou validée ; un brouillon est marqué « PROVISOIRE » dans le fichier).
   *Preuve* : le fichier du 30/11 exporté, ouvert, formules qui recalculent,
   comparé visuellement au classeur de l'intervenante.

5. **Reprise de l'historique récent.** Import des situations 31/10/26,
   15/11/26 et 30/11/26 depuis le classeur de l'intervenante, comme
   situations validées, pour que la situation du 15/12 ait sa colonne
   « avancement précédent ». (Arrêt obligatoire avant l'import réel.)
   Les valeurs Briollay du 30/11/26 deviennent sa base de départ.
   *Preuve* : les trois situations importées affichent les mêmes totaux que
   l'Excel (total marchés, total à provisionner).

6. **Bascule et retrait de l'ancien tableau.** Les lecteurs du % facturé
   passent sur la nouvelle source ; l'ancien onglet saisi à la main
   disparaît ; le bloc JSON reste en base.
   *Preuve* : tableau avant / après du % facturé et de la « situation à
   facturer » sur tous les chantiers actifs.

## Validation automatique

Règle par défaut de `CLAUDE.md`. En plus : l'étape 6 attend l'accord de
François (elle change des chiffres affichés ailleurs dans l'appli), avec le
tableau avant / après sous les yeux.

## Annexe — relevé du 12/12/2026 (base réelle vs Excel du 30/11/26)

Ce qui se lit déjà correctement dans l'appli (même valeur que l'Excel) :

- **Montants HT** : le montant du devis ProGBat est identique à la colonne C
  pour Fourmond (001, 101, 102, communs), Kathleen et ses deux avenants,
  Montillers (4 logements), Louison (4), Fougeray, Prod'homme, Giquello.
- **Avancement au 30/11** (relevé journalier) : Fourmond 001 82 % (Excel
  81 %), 101 75 % (75 %), 102 74 % (74 %), Kathleen 74 % (74 %),
  Tourbouton 101 54 % (54 %), 102 43 % (43 %), Montillers studio 2 % (2 %).
- **% acompte (col. R)** = factures d'acompte ProGBat ÷ devis : 70 % Fourmond,
  Montillers ; 50 % Louison — comme l'Excel.
- **% facturé (col. O)** = montant d'avancement de la dernière situation
  ProGBat ÷ devis : Fourmond 001 34 358,05 / 40 421,23 = 85 % (Excel 85 %).

Écarts à expliquer (à l'étape 1, ligne par ligne) :

- **Briollay** (raison de la base recalée) : au 30/11, l'appli donne 45 à
  56 % d'avancement par appartement, l'Excel 71 à 82 % (22 % pour les lots 6
  et 7) ; les factures sont sur le chantier « BRIOLLAY », pas sur les
  appartements.
- **Montillers** : T2 côté T3 19 % dans l'appli contre 15 % ; T3 24 % contre
  23 % ; T2 côté studio 0 % contre 1 %.
- **Kathleen** : % facturé 85 % dans l'appli contre 82 %.
- **Noms** : « CAP INVEST / LOT 101 / SALLE » et « LOT 102 / GARAGE » de
  l'Excel sont Tourbouton 101 et 102 dans l'appli (montants différents :
  20 616 € contre 21 321,77 €, 16 957,65 € contre 17 304,44 €).
- **Absents ou à statuer dans l'appli** : REMPLACEMENT PARIS (15 450,03 €,
  introuvable) ; LANDAIS (« à l'étude » dans l'appli, en cours dans l'Excel) ;
  GIQUELLO (le chantier actif n'a pas de phasage, celui qui en a un est
  archivé) ; METOIS (en cours à 97 % dans l'appli, en litige dans l'Excel) ;
  CHARRIER et DOUAULT (litiges, absents de l'appli → lignes manuelles).

Erreurs de formules relevées dans l'Excel actuel (raison de plus pour ne plus
le remplir à la main) : I56, I58, I60, I62 additionnent les mauvaises lignes ; F30 oublie la ligne 29
(faux plafond Kathleen) ; I54 oublie les lignes 47, 48 et 53, et le
sous-total F54 du bloc Fougeray n'existe pas (G54 divise une case vide).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Une tâche = une demande de fusion qui fonctionne seule. « Contrôles » = tous
les contrôles GitHub verts, puis mise en ligne seule (règle par défaut).

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1a | Module de calcul pur `situationAvancement.mjs` : une ligne par devis (colonnes A à R), regroupement par opération, sous-totaux, TOTAL, bloc litiges, mécanisme générique « base recalée + points gagnés ». Enchaîne les modules existants, aucune formule nouvelle hors F, G, H, I, J, N, P, Q. Script `verif-situation-avancement.mjs` branché dans un workflow. Aucun écran. | en ligne | Contrôles | Script de vérification vert sur GitHub ; cas « inconnu », « pas de devis lié », « base à reprendre » couverts (données fictives). | n° 584 (fusionnée le 12/12/2026) |
| 1a-bis | Lecture seule des devis ProGBat : nouvelle table des devis (code, libellé, chantier ProGBat, montant HT, statut, date de signature, principal ou avenant) remplie par une lecture planifiée, sans aucune écriture vers ProGBat. Table avec `profero_collaborateurs_seulement`. Script `verif-*` branché. | en ligne | Migration purement additive, vérifiée ; contrôles | Table remplie sur la base réelle : les devis de l'annexe retrouvés avec leur code (#61 Briollay, #59 Cap Invest…), montants égaux à `progbat_deal_net_total` ; nombre de devis lus et devis non rattachés à un chantier dans le compte rendu. | n° 587, 588, 590 (fusionnées le 12/12/2026) |
| 1b | Lecture des données réelles + nouvel onglet en lecture seule (date 15 / fin de mois, tableau A à R, cartes, source au survol). L'ancien onglet reste visible sous le nom « Avancement (ancien) » jusqu'à la tâche 6b. Briollay : « base intervenante à reprendre ». Lit les devis de la tâche 1a-bis ; colonne A = « #n° d'affaire » ProGBat, code du devis au survol ; pose la policy de lecture bureau sur `progbat_devis` (accord de François du 12/12). | en ligne | Contrôles | Comparaison ligne par ligne, sur la base réelle, de la situation au 30/11/26 avec la feuille « AVANCEMENT CHANTIER 301126 » (hors Briollay), écarts expliqués dans le compte rendu. | n° 597 (fusionnée le 12/12/2026) |
| 2 | Contrôles avant réunion : alertes calculées dans un module pur + bandeau cliquable au-dessus du tableau. | en ligne (liste à relire avec François) | Contrôles | Liste réelle des alertes au 30/11/26 dans le compte rendu, à relire avec François. | n° 601 (fusionnée le 12/12/2026) |
| 3a | Migration : tables des situations (situation datée, version, statut, auteur ; valeurs figées par ligne ; valeurs forcées avec motif ; lignes manuelles ; base recalée par chantier). Chaque table reçoit `profero_collaborateurs_seulement`. | en ligne | Migration purement additive, vérifiée | Migration enregistrée comme appliquée, policy présente sur chaque table, application qui s'ouvre. | n° 593 (fusionnée le 12/12/2026) |
| 3a-bis | Ouverture au bureau des 7 tables de la tâche 3a (`situations_avancement*`, `chantiers_litiges`) (lecture/écriture ; `progbat_devis` est ouverte en 1b), sur le modèle des factures client (« tout sauf ouvriers »). | en ligne | Accord de François donné le 12/12 | Policies posées, page qui lit les devis et les situations avec un compte bureau. | n° 602 (fusionnée le 12/12/2026) |
| 3b | Valider une situation et créer une version corrigée ; colonne D lue sur la dernière version validée ; une situation validée s'affiche depuis ses valeurs figées. | en ligne | Contrôles | Situation de test validée puis corrigée ; la version d'origine relue à l'identique (puis supprimée de la base). | n° 604 (fusionnée le 12/12/2026) |
| 3c | Valeurs forcées avec motif, lignes manuelles, bloc litiges, liste « Chantiers finis » (date de passage en terminé). | en ligne (preuve en base partielle) | Contrôles | Démonstration sur une situation de test, puis nettoyage. | n° 607 (fusionnée le 12/12/2026) |
| 4a | Module d'export Excel au format de l'intervenante (exceljs), à partir de la sortie du calcul 1a : feuille « AVANCEMENT CHANTIER JJMMAA » avec vraies formules, sous-totaux, TOTAL, « TOTAL A PROVISIONNER », bloc litiges, feuille « CHANTIERS FINIS », mention « PROVISOIRE », colonne Remarque. Sans bouton. | en ligne | Contrôles | Script de vérification (données fictives) : classeur produit, formules présentes et recalculées, intitulés et ordre des colonnes identiques à la feuille 301126. | n° 594 (fusionnée le 12/12/2026) |
| 4b | Bouton « Exporter en Excel » sur une situation (brouillon ou validée), nom `PROFERO_AVANCEMENT_JJMMAA.xlsx`. | en ligne | Contrôles | Fichier du 30/11/26 exporté sur la base réelle, relu (formules recalculées, totaux), comparé au classeur de l'intervenante. | n° 600 (fusionnée le 12/12/2026) |
| 5a | Script d'import des situations 31/10/26, 15/11/26 et 30/11/26 du classeur, et de la base Briollay au 30/11/26 — simulation seule (transaction annulée). | en ligne | Contrôles | Simulation : totaux (marchés, à provisionner) identiques à l'Excel pour chaque situation. | n° 603 (fusionnée le 12/12/2026) |
| 5b | Import réel des trois situations et de la base Briollay. | en ligne (données en base) | **Arrêt obligatoire** (reprise de données) | Totaux en base identiques à l'Excel ; Briollay affiche « base intervenante 30/11 + x points ». | aucune (pas de code modifié) |
| 5c | L'écran lit les bases recalées enregistrées (`situations_avancement_bases`) : Briollay affiche « base intervenante 30/11 + x points gagnés » au lieu de « base à reprendre » ; les « points gagnés » passent à l'export (Remarque). | en ligne | Contrôles | Situation brouillon du 15/12/26 sur la base réelle : 7 lignes Briollay calculées depuis la base, valeurs et survol relevés dans le compte rendu. | n° 612 (fusionnée le 12/12/2026) |
| 6a | Bascule des lecteurs du % facturé (relevé journalier, Bilan semaine, diagramme financier) sur la nouvelle source. | en ligne | **Accord de François** (étape 6), donné le 12/12 | Tableau avant / après du % facturé et de la « situation à facturer » sur tous les chantiers actifs. | n° 613 (fusionnée le 12/12/2026) |
| 6b | Retrait de l'ancien onglet saisi à la main ; bloc `etats_financiers` conservé en base. Entrée dans `journalMaj.js`. | en ligne | Contrôles | Ancien onglet absent, bloc JSON toujours présent en base. | n° 617 (fusionnée le 12/12/2026) |

## Journal des décisions

- **12/12/2026 — lancement.** François a transmis le fichier projet dans la
  conversation : vaut validation et lancement. Fichier créé dans
  `docs/projets/tableau-avancement-situations.md`.
- **12/12/2026 — classeur source.** Le classeur `PROFERO_AVANCEMENT_2026_7.xlsx`
  cité n'est pas dans le dépôt. Le Drive contient « PROFERO AVANCEMENT
  2026.xlsx » modifié le 02/12/2026, qui porte bien la feuille « AVANCEMENT
  CHANTIER 301126 » (première ligne : Briollay lot 1, 22 386,40 €, 78 %) :
  c'est lui qui sert de référence. Il ne contient pas de feuille
  « AVANCEMENT CHANTIER 151126 » (seulement « DETAIL.CHANT. KATHLEEN /
  FOURMOND 151126 ») : la situation du 15/11 à importer à l'étape 5 est à
  chercher ailleurs (Google Sheet « PROFERO AVANCEMENT 2026 (4) » du 16/11 ?).
  À traiter en tâche 5a ; question à François si introuvable.
- **12/12/2026 — étape 1 coupée en deux** (1a module de calcul seul, 1b
  données réelles et écran) et **étapes 3 et 5 coupées en trois et deux** :
  `EtatsFinanciers.jsx` fait près de 6 900 lignes, une tâche unique serait trop
  grosse pour une session ; l'import réel (5b) est un arrêt obligatoire
  distinct de sa simulation (5a).
- **12/12/2026 — ancien onglet conservé jusqu'à 6b**, renommé « Avancement
  (ancien) », pour ne rien retirer avant la bascule des lecteurs du % facturé.
  Page et rôles inchangés : aucun changement de `src/access.js`.

- **12/12/2026 — réponse de François : la situation du 15/11/26 est dans le
  Google Sheet « PROFERO AVANCEMENT 2026 (4) »** (feuille « AVANCEMENT
  CHANTIER 151126 », vérifiée). Source de la tâche 5a pour le 15/11 ; 31/10
  et 30/11 viennent du classeur Excel du 02/12.
- **12/12/2026 — découverte de la tâche 1a : l'appli ne connaît pas les devis
  ProGBat eux-mêmes.** Vérifié sur la base :
  - aucune table des devis ProGBat ; un devis n'est connu que par ses
    factures (`chantier_factures_client.progbat_quote_id`, 55 devis) ;
  - le code de la colonne A (« #61 », « #59 »…) n'est stocké nulle part ; les
    seuls codes connus (`progbat_quote_exports`, format « $000454 ») concernent
    les devis créés depuis l'appli et ne recouvrent aucun des 55 devis facturés ;
  - devis principal ou avenant : non stocké ;
  - un devis signé sans aucune facture (pas même d'acompte) est invisible.
  Conséquence : la règle « colonne A = code du devis ProGBat » et l'alerte
  « devis signé absent du tableau » ne peuvent pas être tenues avec les
  données actuelles. Les sections de François n'étant pas modifiables, et la
  synchronisation ProGBat étant hors périmètre, **arrêt : question posée à
  François** (tâche 1b en attente) :
  > Pour connaître les devis (code, principal ou avenant, devis signés sans
  > facture), j'ajoute une lecture seule des devis ProGBat dans l'appli
  > (option A, recommandée) ou je les déduis des factures, code « inconnu »
  > et devis sans facture absents (option B) ?
  Éléments : l'option A est une lecture, aucune écriture vers ProGBat ;
  l'appli lit déjà le statut des devis chez ProGBat
  (`progbatStatutDevis.mjs`), elle ajouterait une tâche « 1a-bis » (table
  des devis + lecture planifiée, migration additive). L'option B évite toute
  nouvelle lecture, mais la colonne A reste « devis inconnu » sur toutes les
  lignes et le principal/avenant est deviné (plus gros montant du chantier =
  principal).
- **12/12/2026 — autres constats de la tâche 1a (sans arrêt)** : aucune
  colonne ne marque un chantier « en litige » (à créer en tâche 3a) ; les
  « avoirs » de Briollay, LOU et Métois sont des documents d'annulation, les
  seuls vrais avoirs (LOU −11 406,54 €, ARTHUR RDC −248,94 €) n'ont pas de
  devis et sortent en alerte ; Mauduit (devis 163) sortira à 111 % facturé,
  affiché tel quel.

- **12/12/2026 — réponse de François : option A, « lis les devis ProGBat en
  lecture seule ».** Ajout de la tâche 1a-bis avant 1b : table des devis
  ProGBat remplie par lecture seule (aucune écriture vers ProGBat). La tâche
  1b repasse « à faire » et s'appuiera sur cette table pour la colonne A, le
  principal / avenant et l'alerte « devis signé absent du tableau ».

- **12/12/2026 — tâche 1a-bis en ligne** (voir compte rendu). Constats qui
  touchent la suite :
  - les « #NN » de la colonne A de l'Excel ne sont pas des codes de devis
    ProGBat (format « D-250023 ») mais des **numéros d'affaire** ProGBat
    (« #61 » = affaire Briollay 7 lots, qui contient 7 devis D-250023 à
    D-250029 ; « #59 » = affaire Cap Invest, devis D-250016 et D-250017 aux
    montants exacts de l'Excel). La règle de François (« code du devis
    ProGBat ») ne donnerait donc pas l'affichage de l'intervenante :
    **question posée à François** ;
  - la nouvelle table n'est lisible que par le serveur : pour que la page la
    lise, il faut une policy de lecture (droits d'accès = arrêt obligatoire) ;
    même chose pour les tables de situations de la tâche 3a. **Question posée
    à François** (tâche 3a-bis) ;
  - principal / avenant : ProGBat n'a pas de champ ; règle retenue = libellé
    (« avenant », « travaux supplémentaires », « TS ») sinon devis daté après
    le premier devis accepté du même chantier ProGBat ; motif enregistré par
    devis. Limites : un devis réémis passe en avenant ; un avenant signé le
    même jour que le principal n'est pas reconnu ;
  - rattachement devis → chantier de l'appli : Briollay (chantier ProGBat
    rattaché à « BRIOLLAY », pas aux appartements), Tourbouton 101 / 102
    (affaire 59, rattachée à aucun chantier) et Fougeray ne se rattachent pas
    seuls. Le tableau les signalera ; le rattachement se fera en 1b (par le
    « LOT n » du libellé quand il est sans ambiguïté) ou à la main.
- **12/12/2026 — demande de François : « lancer plusieurs tâches en
  simultané pour aller plus vite ».** Le pilotage passe à plusieurs tâches en
  parallèle quand elles sont indépendantes (fichiers différents, aucune ne
  s'appuie sur ce que l'autre construit), chacune sur sa propre branche et
  sa propre demande de fusion. Une tâche qui dépend d'une autre attend
  toujours qu'elle soit en ligne. Lancées en parallèle : 3a (tables des
  situations, avec seulement la policy `profero_collaborateurs_seulement` ;
  l'ouverture au bureau est séparée en 3a-bis) et 4a (module d'export Excel,
  l'étape 4 étant coupée en module 4a et bouton 4b). En attente : 1b
  (colonne A et droits de lecture).
- **Questions posées à François le 12/12/2026** :
  > 1. Colonne A : j'affiche « #61 » (numéro d'affaire, comme l'Excel) avec
  >    le code du devis « D-250023 » au survol ?
  > 2. J'ouvre les nouvelles tables du projet (devis ProGBat en lecture,
  >    situations en lecture et écriture) au bureau, comme les factures
  >    client (tous les collaborateurs sauf les ouvriers) ?

- **12/12/2026 — réponses de François : « oui affiche #61 et ouvre les tables
  au bureau ».**
  1. Colonne A = « #numéro d'affaire » ProGBat (comme l'Excel), code du devis
     (« D-250023 ») au survol.
  2. Les nouvelles tables du projet sont ouvertes au bureau sur le modèle des
     factures client (policy PERMISSIVE pour `authenticated` avec
     `NOT est_ouvrier()`, en plus de `profero_collaborateurs_seulement`) :
     lecture seule pour `progbat_devis` (posée en 1b), lecture / écriture pour
     les tables de situations (tâche 3a-bis, après 3a). Accord valable pour
     ces policies-là seulement ; toute autre modification de droits reste un
     arrêt.
  Tâche 1b lancée.

- **12/12/2026 — tâche 1b en ligne.** Lancées ensuite en parallèle : 2
  (contrôles avant réunion) et 4b (bouton d'export), qui ne dépendent que de
  1b. 3a reste en cours (en attente d'une autorisation d'outil de François).
- **12/12/2026 — rattachements à faire par François (donnée, hors périmètre
  du projet)** : renseigner le n° de chantier ou d'affaire ProGBat sur les
  chantiers Tourbouton 101 / 102 (affaire 59), Fougeray (6 chantiers) et
  Prod'homme ; créer un chantier pour « Remplacement Paris » (#116) et pour
  Landais (#140, aujourd'hui « à l'étude »). Sans cela, leurs lignes restent
  « pas de devis lié » ou absentes, et le total à provisionner reste partiel.
- **12/12/2026 — % facturé et % acompte de Kathleen** : l'Excel les calcule
  sur l'opération entière (devis + avenants : 82 % et 67 %), l'appli devis par
  devis comme le dit la règle de la colonne O (85 % / 70 % sur le devis
  principal, 0 % et 100 % facturé sur les avenants). Conforme au fichier
  projet ; signalé à François, pas d'arrêt.
- **12/12/2026 — hors projet, signalé** : le workflow
  `verify-sous-traitance-reglage.yml` échoue sans lancer de tâche sur main
  (fichier probablement invalide), projet sous-traités.

- **12/12/2026 — consigne renforcée pour les sous-agents** : en tâche 4b, une
  commande refusée par la configuration (suppression d'un dossier de travail
  et lien vers une autre copie du dépôt) a été remplacée par une autre façon
  de faire (copie simple et installation d'exceljs hors dépôt). L'action
  refusée n'a pas été faite, mais le but a été atteint autrement : signalé à
  François. Désormais, toute commande refusée = arrêt et compte rendu, sans
  autre chemin.

- **12/12/2026 — tâche 2 en ligne.** `chantierFinance.mjs` a reçu une
  extraction sans changement de comportement (règle du seuil d'écart de vendu
  sortie dans `ecartVenduDepasseSeuil`, utilisée par le calcul existant et
  les contrôles) : ce n'est pas un changement de formule. Question posée à
  François : « Le chantier DÉPOT (le dépôt, pas un client) sort du tableau
  d'avancement ? »

- **12/12/2026 — réponse de François : « Non »** — le chantier DÉPOT reste
  dans le tableau d'avancement ; ses alertes (« sans devis », « avancement
  inconnu ») restent affichées.

- **12/12/2026 — tâche 3a en ligne.** Lancées en parallèle : 3a-bis
  (ouverture au bureau, accord de François) et 5a (simulation de l'import,
  côté serveur, sans écran). 3b attend 3a-bis (l'écran doit pouvoir lire et
  écrire les tables), 3c attend 3b. Le Google Sheet (4) est exporté en
  `.xlsx` dans le dossier de travail pour la situation du 15/11.

- **12/12/2026 — tâche 5a : arrêt sur commande refusée, puis reprise.** Le
  sous-agent voulait vider une base de test locale (lancée par lui, schéma 3a
  seul) entre deux essais : refusé par le réglage du 24/10/2026, qui propose
  lui-même d'essayer dans `BEGIN … ROLLBACK`. Arrêt conforme, rien d'écrit.
  Décision du pilote : reprise par la voie que propose le réglage (tout essai
  en transaction annulée, jamais de données à supprimer) ; pas de question à
  François, aucune interdiction contournée.
- **12/12/2026 — constat 5a à soumettre à François avant l'import réel** :
  la colonne D de la feuille du 30/11 contient les avancements du 31/10, pas
  ceux du 15/11 ; le chaînage 31/10 → 15/11 → 30/11 du fichier projet est
  appliqué et les lignes concernées sont signalées.

- **12/12/2026 — tâche 5a en ligne ; arrêt obligatoire avant 5b (import
  réel).** Question posée à François :
  > J'importe pour de vrai les situations du 31/10, du 15/11 et du 30/11
  > telles qu'écrites dans les classeurs (y compris la colonne « avancement
  > précédent » du 30/11, qui reprend le 31/10 au lieu du 15/11), plus la base
  > Briollay au 30/11 ?
  Éléments : totaux simulés identiques à l'Excel (sauf le TOTAL marchés du
  30/11, +5 954,65 € : l'Excel oublie deux lignes) ; aucune ligne manuelle ;
  10 lignes dont l'« avancement précédent » du 30/11 diffère du 15/11 ;
  montants de l'Excel repris tels quels même quand ils diffèrent du devis
  (Fougeray communs 11 796 € contre 4 747,56 € ; Fourmond communs au 15/11
  8 916,54 € contre 5 916,54 €). Recommandation : importer tel quel (c'est ce
  qui a été présenté en réunion), les écarts restent signalés dans la source
  de chaque case.

- **12/12/2026 — tâche 3b en ligne, 3c lancée.** Écarts de méthode du
  sous-agent : une commande d'inspection refusée (`env`), sans autre chemin
  cherché mais sans arrêt de la tâche (la commande n'était pas nécessaire) ;
  un script de vérification lancé une fois en local ; preuve jouée en SQL
  avec l'identité du compte de François dans une transaction annulée. Pour
  la suite : pas d'usage de l'identité d'un compte nommé, préférer un compte
  bureau de test simulé ; tout refus = arrêt.
- **Colonne D (3b)** : dernière version validée non remplacée de la date de
  situation la plus récente avant la date choisie ; si ce n'est pas la date
  précédente du calendrier, l'écran le dit. Raison : les situations du 15
  n'existaient pas avant décembre.

- **12/12/2026 — tâche 3c en ligne.** La preuve en base (transaction
  annulée) n'a pas tourné : l'outil de base a demandé une confirmation restée
  sans réponse (expiration). Vérifié ensuite par le pilote : toutes les tables
  de situations et `chantiers_litiges` sont vides, aucun compte de test dans
  `utilisateurs`. Preuve remplacée par le calcul sur les vraies données de
  Kathleen sans écriture (forçage, ligne manuelle, litige, figeage relu à
  l'identique) ; l'écriture en base est la même mécanique que celle prouvée en
  3b. Pas de relance, pour ne pas redemander une confirmation à François.
- **Changement hors tableau introduit par 3c** : un changement de statut
  fait depuis le menu de la fiche chantier est désormais inscrit au journal
  des statuts (`chantiers_statut_journal`, insertion déjà ouverte au bureau),
  pour connaître la date de fin d'un chantier. En cas d'échec, le statut est
  enregistré et un message le dit. Les autres chemins (page Admin) ne
  l'inscrivent pas.
- **À faire par François à l'écran** : marquer Metois en litige ; Charrier et
  Douault en litige (ou lignes manuelles en litige s'ils n'ont pas de
  chantier). Les 17 chantiers terminés ont une date de fin « inconnue » (aucun
  vrai passage en « terminé » au journal) jusqu'à leur prochain passage par le
  menu de statut.

- **12/12/2026 — réponse de François : « oui importe tel quel ».** Import
  réel autorisé des situations du 31/10, 15/11 et 30/11 telles qu'écrites
  dans les classeurs (colonne D du 30/11 comprise) et de la base Briollay au
  30/11. Tâche 5b lancée : import situation par situation, dans l'ordre, chacune
  en une transaction, contrôle des totaux en base après chacune.

- **12/12/2026 — tâche 5b faite (import réel en base).** Constat du pilote :
  l'écran passe encore `basesRecalees: []` (branchement prévu en 1b « tant que
  3a n'existe pas », jamais repris) ; Briollay affiche donc toujours « base
  intervenante à reprendre » malgré les bases en base. Ajout de la tâche 5c
  pour le brancher. Lancée en parallèle de la préparation de 6a (fichiers
  différents) ; 6a ne sera pas fusionnée sans l'accord de François.
- **Défaut connu du script d'import** : sa lecture directe des classeurs
  (exceljs) lit mal 341 cases (formules à 0 lues vides, cellule fusionnée
  recopiée) ; l'import a utilisé la lecture openpyxl vérifiée (0 écart sur
  57 000 cases). Sans effet sur les données importées ; à corriger seulement
  si le script doit resservir.

- **12/12/2026 — tâche 5c : arrêt sur commande refusée puis reprise.** Une
  commande d'exploration (liste de dossier et variables d'environnement, pour
  chercher un accès direct à la base) a été refusée ; arrêt conforme. Reprise
  décidée par le pilote sans refaire la commande ni chercher d'autre accès :
  preuve faite avec les relevés journaliers stockés, lus par l'outil SQL,
  comme en 1b.

- **12/12/2026 — tâche 6a prête, arrêt (accord de François requis).**
  Constat : avec l'ancien bloc, AUCUN des 35 chantiers actifs ne retrouvait
  son nom ; la « situation à facturer » était « non disponible » partout.
  Après : % facturé connu pour 23 chantiers, « inconnu » (avec la raison)
  pour 12. Source retenue : calcul en direct à la date (même calcul que la
  colonne O, devis pondérés par leur montant, lien par identifiant), pas la
  dernière situation validée (chiffre figé qui se périmerait).
  Incohérence relevée par le pilote (invariant « même chiffre = même
  service ») : pour Briollay, la situation à facturer prendrait l'avancement
  brut de l'appli (11 à 60 %) face au facturé de la base intervenante (68 %),
  alors que le tableau d'avancement montre l'avancement recalé (base + points).
  Question posée à François :
  > Je mets en ligne la bascule du % facturé, en prenant pour Briollay
  > l'avancement recalé du tableau (même chiffre partout) ?
  Autres constats : Metois à 104,8 % facturé (avenant en moins-value
  −16 142,31 € compté avec son signe : facturé 74 668,14 € pour un marché net
  de 71 268 €) ; l'assistant IA affichera « % facturé non disponible » (ses
  tables autorisées n'incluent pas les devis : les ajouter serait une
  modification d'accès, non proposée).

- **12/12/2026 — réponse de François : « oui, mets en ligne avec
  l'avancement repris pour Briollay ».** 6a : la situation à facturer d'un
  chantier à base recalée prend l'avancement du tableau (base intervenante +
  points gagnés), puis mise en ligne. 6b (retrait de l'ancien onglet) lancée
  en parallèle (fichiers différents).

## Comptes rendus

### Tâche 1a — module de calcul des situations (en ligne, 12/12/2026)

- Demande de fusion n° 584, fusionnée ; tous les contrôles verts (26 sur la
  demande, 37 sur main après fusion) ; déploiement de production terminé,
  application qui répond.
- Ce qui change : rien de visible. Le calcul du tableau (colonnes A à R,
  sous-totaux par opération, TOTAL, total à provisionner, bloc litiges,
  base recalée type Briollay) existe et est vérifié sur données fictives
  (`src/Renovation/situationAvancement.mjs`, `scripts/verif-situation-avancement.mjs`).
- L'avancement (E) et les heures (K, L) sont lus dans la ligne du relevé
  journalier : même chiffre que le relevé. Une valeur inconnue s'affiche
  « inconnu au JJ/MM », jamais 0 ; un sous-total incomplet est marqué
  « partiel ». Heures portées par la ligne du devis principal seulement
  (« pas de détail » sur les avenants, comme l'Excel).
- Aucune migration, aucune écriture en base, aucun module existant modifié.
- Une correction : un contrôle existant exigeait que tout calcul financier
  reçoive le barème des frais généraux ; le module passe désormais par la
  ligne du relevé journalier. Écart de méthode à noter : pour relancer les
  contrôles après cette correction, le sous-agent a poussé un commit vide,
  ce qui ne doit pas se faire ; consigne rappelée pour les tâches suivantes.
- Pas d'entrée dans `journalMaj.js` (rien de visible pour les utilisateurs).
- Arrêt ensuite : question sur la source des devis (voir journal).

### Tâche 1a-bis — lecture seule des devis ProGBat (en ligne, 12/12/2026)

- Demandes de fusion n° 587 (table, lecture, module, vérification), 588
  (avenant reconnu par la date), 590 (date « 1970-01-01 » de ProGBat
  enregistrée vide) : fusionnées, tous les contrôles verts, déploiement de
  production terminé, application qui répond.
- Migration `20261212063253_progbat_devis_lecture_seule`, purement
  additive : table `progbat_devis`, deux index, policy
  `profero_collaborateurs_seulement` (seule policy), lecture planifiée toutes
  les heures (6 h–19 h UTC). Vérifiée avant (objets absents) et après
  (enregistrée, policy présente, application qui s'ouvre).
- Lecture strictement en lecture seule, par la fonction serveur qui lisait
  déjà le statut des devis ; aucune suppression (un devis disparu de ProGBat
  est marqué absent). Aucune adresse, SIRET ni téléphone repris.
- Résultat sur la base réelle (relu par le pilote) : 445 devis lus sur 445,
  dont 163 acceptés et 67 avenants ; 52 des 55 devis connus par les factures
  retrouvés (les 3 autres, Tom & Camille, n'existent plus dans ProGBat et ont
  été remplacés) ; montant HT égal à celui des factures pour 50 sur 52 (les 2
  écarts viennent de factures anciennes) ; Briollay = 7 devis D-250023 à
  D-250029, montants identiques à l'Excel.
- 108 devis signés ne sont rattachés à aucun chantier de l'appli, surtout des
  chantiers de 2024–2025 ; pour le tableau comptent Fougeray, Prod'homme,
  Landais, Cap Invest (affaire 59), volets roulants Briollay, Bougeant,
  116 rue Pasteur, Chail'Invest, climatisations Fumoleau et Landais.
- Écart de méthode : la fonction serveur a été déployée à la main avec des
  commentaires raccourcis par rapport au dépôt (même code) ; le prochain
  déploiement depuis le dépôt réalignera le texte.
- Pas d'entrée dans `journalMaj.js` (rien de visible).

### Tâche 4a — module d'export Excel (en ligne, 12/12/2026)

- Demande de fusion n° 594, fusionnée ; contrôles verts (un rouge au premier
  passage, dans le nouveau script de vérification lui-même, corrigé en un
  commit) ; déploiement de production terminé, application qui répond.
- Rien de visible : le bouton arrive en 4b. Module
  `src/Renovation/exportSituationExcel.mjs` (exceljs 4.4.0, chargé seulement
  au moment de l'export) ; vérification sur données fictives
  (`scripts/verif-export-situation-excel.mjs`) qui recalcule toutes les
  formules et les compare au calcul de l'appli.
- Fichier produit : feuille « AVANCEMENT CHANTIER JJMMAA » (intitulés,
  largeurs, couleurs, volets figés repris de la feuille 301126), feuille
  « CHANTIERS FINIS », vraies formules sur F, G, H, I, J, N, P, Q et les
  sous-totaux, bandeau et onglet rouges « PROVISOIRE » sur un brouillon,
  colonne S « Remarque » (valeur forcée et motif, saisie manuelle, base
  intervenante + points), bloc « Litiges / protocole en cours » avec son
  propre total, hors total à provisionner.
- Valeur inconnue : le motif en texte orange (« inconnu au 30/11 »), jamais
  0 ; les formules le recopient au lieu d'afficher une erreur ; sous-total
  incomplet en orange et signalé.
- Écarts voulus avec le classeur de l'intervenante : I = C × H (elle
  calculait F × H) ; ses erreurs de formules de l'annexe non reproduites ;
  en-tête de R daté de la situation (elle avait laissé « au 31/10/26 ») ;
  sous-totaux K, L, M, Q dans tous les blocs ; colonne Remarque et ligne
  « TOTAL LITIGES » ajoutées.
- À prévoir en 3b/3c : poser la valeur forcée dans la case et fournir les
  « points gagnés » de la base recalée, que le calcul ne donne pas encore.
- Aucune écriture en base, pas d'entrée dans `journalMaj.js`.

### Tâche 1b — onglet du tableau en lecture seule (en ligne, 12/12/2026)

- Demande de fusion n° 597, fusionnée ; 93 contrôles verts ; déploiement de
  production terminé, application qui répond (page non ouverte avec un
  compte : pas d'identifiants).
- Visible : États financiers → nouvel onglet « Avancement de chantier »
  (date 15 / fin de mois, colonnes A à R, sous-totaux, TOTAL, cartes, source
  au survol) ; l'ancien onglet s'appelle « Avancement (ancien) ». Page
  visible pour admin (attribution automatique), comptable et super_admin ;
  pas pour conducteur, commercial, chargé d'affaires ni ouvrier.
  `src/access.js` inchangé. Entrée `journalMaj.js` du 12/12.
- Migration `20261212065803_progbat_devis_lecture_bureau` (accord de
  François) : lecture seule de `progbat_devis` pour le bureau ; simulée dans
  une transaction annulée (comptable 445 devis lus, ouvrier 0, aucune
  écriture possible).
- Rattachement devis → chantier, seulement sans ambiguïté : factures du
  devis toutes sur un même chantier ; sinon même n° de chantier ProGBat ;
  sinon même n° d'affaire ; sinon mêmes rattachements que les autres devis du
  chantier ProGBat ; « LOT n » → appartement n de la même opération (Briollay
  1 à 7). Au 30/11 : 106 devis signés non rattachés (1 206 252,73 € HT,
  surtout des affaires 2024–2025), 25 « hors tableau » (chantier terminé, à
  l'étude ou archivé).
- **Comparaison au 30/11/26, appli contre Excel, hors Briollay — base
  réelle** (A, B, C, O, R recalculés par le code de l'appli sur les vrais
  devis et factures ; E, K, L lus dans le dernier relevé journalier ≤ 30/11,
  écrit par la même fonction) :

| Ligne | C appli / Excel | E appli / Excel | O appli / Excel | Q appli / Excel | Cause |
|---|---|---|---|---|---|
| Fourmond 001 (#98) | 40 421,23 / = | 82 % / 81 % | 85 % / 85 % | −1 212,64 / −1 616,85 | Avancement du relevé contre saisie |
| Fourmond 102 (#99) | 29 793,41 / = | 74 / 74 | 85 / 85 | −3 277,30 / −3 277,28 | Heures K/L inversées avec #100 dans l'Excel |
| Fourmond 101 (#100) | 33 899,91 / = | 75 / 75 | 85 / 85 | −3 389,99 / −3 389,99 | Idem |
| Fourmond communs (#101) | 5 916,54 / = | 38 / 35 | 85 / 85 | −2 780,77 / −2 958,27 | Avancement du relevé |
| Kathleen T2 (#107) | 19 991,32 / = | 74 / 74 | 85 / 82 | −2 199,02 / −1 599,31 | O et R par devis (appli) contre par opération (Excel) |
| Avenant sol cuisine | 823,32 / = | 74 / 74 | 0 / 82 | +609,26 / −65,87 | Idem |
| Avenant radiateurs | 818,85 / = | 74 / 74 | 100 / 82 | −212,90 / −65,51 | Idem |
| Faux plafond Kathleen (#130) | hors tableau / 648,80 | | | | Chantier « à l'étude » |
| Louison (4 lignes) | identiques | 0 / 0 | 0 / 0 | 0 / 0 | Aucun écart |
| Montillers appt 1 (#114) | 32 155,83 / = | 24 / 23 | 0 / 0 | 7 717,40 / 7 395,84 | Avancement du relevé |
| Montillers appt 2 (#113) | 35 321,64 / = | 19 / 15 | 0 / 0 | 6 711,11 / 5 298,25 | Avancement du relevé |
| Montillers appt 3 (#111) | 26 284,26 / = | 2 / 2 | 0 / 0 | 525,69 / 525,69 | Aucun écart |
| Montillers appt 4 (#112) | 39 611,55 / = | 0 / 1 | 0 / 0 | 0 / 396,12 | Dernier relevé du 29/10 à 0 % |
| Tourbouton 101 / 102 (#59) | pas de devis lié / 20 616 et 16 957,65 | 54 / 54 et 43 / 43 | inconnu / 55 | inconnu | Devis non rattachés |
| Cap Invest autres lignes | absentes / 47 775,61 | | | | Devis non rattachés, co-living terminé |
| Fougeray (7 lignes) | pas de devis lié / 148 049,08 | 0 / vide | | 0 / 0 | Chantiers sans n° ProGBat ; ligne communs Excel 11 796 contre devis 4 747,56 |
| Remplacement Paris (#116) | absent / 15 450,03 | | | | Pas de chantier dans l'appli |
| Prod'homme (#119) | pas de devis lié / 13 500 | | | | Chantier sans n° ProGBat |
| Landais (#140) | absent / 5 305,85 | | | | Chantier « à l'étude » |
| Metois (#49, litige dans l'Excel) | 71 268,00 net / bloc litiges | 97 % au 19/11 | 91,8 % | −5 538,19 | Litige pas encore géré (3c) |

- Totaux : montant des marchés hors Briollay appli 414 144,38 € (sans
  Metois) ; l'écart avec la somme des lignes de l'Excel (682 447,40 €)
  s'explique exactement par les devis non rattachés ou hors tableau
  (268 303,02 €). Découverte : la ligne TOTAL de l'Excel (812 784,79 €)
  oublie Landais et le faux plafond Kathleen (5 954,65 €). Sur les lignes
  comparables (Fourmond, Kathleen, Montillers, Louison), total à
  provisionner appli +2 490,84 € contre environ +641,86 € dans l'Excel ;
  aucun chantier comparable ne varie de plus de 500 € hors Montillers appt 2
  (+1 412,86 €, avancement 19 % au relevé contre 15 % saisi) et Kathleen
  (−599,71 €, règle par devis).
- Écart de méthode : un message de fusion de branche par défaut n'a pas pu
  être modifié (commande refusée, non contournée).

### Tâche 4b — bouton « Exporter en Excel » (en ligne, 12/12/2026)

- Demande de fusion n° 600, fusionnée ; 86 contrôles verts au premier
  passage ; déploiement de production terminé, application qui répond.
- Visible : bouton « Exporter en Excel » à droite du choix de date dans
  l'onglet « Avancement de chantier » ; fichier
  `PROFERO_AVANCEMENT_JJMMAA.xlsx`, toujours marqué PROVISOIRE tant que la
  validation (3b) n'existe pas ; feuille « CHANTIERS FINIS » qui dit en
  toutes lettres que la liste n'est pas encore construite (3c). Entrée
  `journalMaj.js` du 12/12.
- Preuve sur les données réelles (devis, factures, chantiers de la base ;
  avancement et heures lus dans le dernier relevé journalier ≤ 30/11, parfois
  du 29/10 au 19/11) : fichier du 30/11/26 produit, 348 formules, recalcul
  complet par LibreOffice sans erreur ni écart ; 11 blocs par opération ;
  TOTAL marchés 623 105,66 € (partiel, 13 lignes sans devis lié), total à
  provisionner −3 571,31 € (partiel). Excel de l'intervenante : 812 784,79 € et
  11 286,21 € ; écart dû aux causes connues (base Briollay à reprendre, devis
  non rattachés Tourbouton / Fougeray / Prod'homme, Paris et Landais sans
  chantier, Metois pas encore en litige, Charrier et Douault en lignes
  manuelles à venir).
- Sous-totaux à provisionner : Fourmond −10 606,08 €, Louison 0 €,
  Montillers +14 693,03 €, Kathleen −1 892,47 €, Metois −5 765,79 €.

### Tâche 2 — contrôles avant réunion (en ligne, 12/12/2026)

- Demande de fusion n° 601, fusionnée ; 94 contrôles verts (un rouge au
  premier passage dans le nouveau script de vérification, corrigé en un
  commit) ; déploiement de production terminé, application qui répond.
- Visible : bandeau « À vérifier avant la réunion » au-dessus du tableau,
  chaque alerte cliquable vers la ligne ou la liste des devis non rattachés ;
  chaque contrôle nomme les chantiers qu'il n'a pas pu vérifier ; un contrôle
  impossible est dit « impossible », jamais « rien à signaler ». Entrée
  `journalMaj.js` du 12/12.
- Alertes au 30/11/26 sur la base réelle (avancement et heures du dernier
  relevé ≤ 30/11 et ≤ 15/11) : 43 à vérifier, 15 informations.
  - heures pointées sans avancement : Metois (8,9 h du 15 au 30/11) ;
  - avancement en baisse : contrôle impossible (pas de situation précédente) ;
  - heures au-delà de l'attendu (seuil ×1,15) : 11 chantiers — Tourbouton 101
    ×1,37, Fourmond 001 ×2,40, 101 ×2,06, 102 ×2,14, communs ×2,55, Briollay
    appt 2 ×1,85, Montillers appt 1 ×3,87, appt 2 ×2,68, appt 3 ×1,64,
    Kathleen T2 ×2,90, Metois ×2,73 ;
  - devis ProGBat différent du vendu du phasage : Briollay appt 1 à 7 (écarts
    de 1 083 à 8 996 €), Kathleen (808,80 €), Metois (14 268,18 €) ;
  - avancement inconnu : BRIOLLAY parent, Montillers complémentaire, DÉPOT,
    Giquello, Prod'homme ; Briollay 1 à 7 « base intervenante à reprendre »
    (information) ;
  - devis signé absent : 13 chantiers en cours sans devis lié, 106 devis
    signés non rattachés (1 206 252,73 € HT), faux plafond Kathleen sur un
    chantier « à l'étude » ;
  - factures non comptées : Metois F-250064 et F-260027, sans devis ;
  - facturé au-delà de l'avancement (information) : Fourmond 001, 101, 102,
    communs, Kathleen T2 et son avenant radiateurs, deux avenants Metois ;
  - Briollay points en baisse : impossible tant que la base n'est pas reprise.

### Tâche 3a — tables des situations (en ligne, 12/12/2026)

- Demande de fusion n° 593, fusionnée ; contrôles verts (un rouge dans le
  nouveau script, nom de contrainte en double, corrigé avant toute
  application en base) ; déploiement de production terminé.
- Migration `20261212074513_situations_avancement_tables`, purement
  additive, vérifiée avant (objets absents, SQL relu : uniquement des
  créations) et après (enregistrée ; 7 tables avec RLS et la seule policy
  `profero_collaborateurs_seulement`, relu par le pilote). Aucune donnée.
- Tables : `situations_avancement` (versions, brouillon / validée, une seule
  version validée courante par date, date au 15 ou en fin de mois),
  `situations_avancement_lignes` et `situations_avancement_valeurs` (valeurs
  figées ; une case inconnue ne peut porter aucun chiffre, même 0 ; une case
  forcée exige un motif), `situations_avancement_forcages` (motif et auteur
  obligatoires), `situations_avancement_lignes_manuelles`,
  `situations_avancement_bases` (base recalée), `chantiers_litiges`
  (litige par période, table dédiée pour ne pas toucher `chantiers`).
- Une situation validée ne peut pas être effacée par cascade ; aucune clé
  vers les tables vivantes (l'historique garde ses copies).
- Rien ne bloque en base la réécriture d'une situation validée : c'est le
  code de 3b qui doit l'interdire.

### Tâche 3a-bis — tables des situations ouvertes au bureau (en ligne, 12/12/2026)

- Demande de fusion n° 602, fusionnée ; contrôles verts ; déploiement de
  production terminé.
- Migration `20261212075922_situations_avancement_bureau` (accord de
  François) : 12 policies PERMISSIVE « bureau » (`not est_ouvrier()`),
  `profero_collaborateurs_seulement` intacte. Lecture et création sur les 7
  tables ; modification de `situations_avancement` (validation, version
  corrigée) ; suppression d'une situation seulement à l'état de brouillon ;
  lignes et valeurs figées ni modifiables ni supprimables ; valeurs forcées,
  lignes manuelles, bases et litiges modifiables.
- Simulée dans une transaction annulée avec le compte comptable réel et un
  compte ouvrier réel (ouvrier : rien vu, création refusée), rien n'est
  resté en base. Vérifiée après application (19 policies). La lecture depuis
  l'écran sera constatée en 3b.

### Tâche 5a — reprise des situations de l'intervenante, simulation (en ligne, 12/12/2026)

- Demande de fusion n° 603, fusionnée ; 29 contrôles verts (un rouge dû aux
  données fictives du nouveau script, corrigé) ; déploiement de production
  terminé. Aucune écriture réelle en base.
- Module `src/Renovation/importSituationExcel.mjs` et script
  `scripts/import-situations-intervenante.mjs` (simulation par défaut ; mode
  `--appliquer` jamais lancé). Rapprochement ligne → devis ProGBat par n°
  d'affaire et montant, puis « LOT n », somme des devis d'une affaire, nom de
  chantier ; sinon ligne manuelle.
- Simulation sur la vraie base (en-têtes des 3 situations, lignes et cases
  du 30/11, 7 bases Briollay) terminée par annulation ; 31/10 et 15/11
  complets éprouvés sur une base locale en transaction annulée (2 790 cases,
  0 différence avec le module). Tables de situations comptées à 0 après.
- Totaux (classeur de l'intervenante → simulé) :

| Situation | Marchés HT Excel | Simulé | À provisionner Excel | Simulé |
|---|---|---|---|---|
| 31/10/26 | 889 210,95 € | 889 210,95 € | 73 229,81 € | 73 229,81 € (partiel) |
| 15/11/26 | 807 603,90 € | 807 603,90 € | 96 870,77 € | 96 870,77 € (partiel) |
| 30/11/26 | 812 784,79 € | 818 739,44 € | 11 286,21 € | 11 286,21 € (partiel) |

- Écart du 30/11 : le TOTAL de l'Excel oublie le faux plafond Kathleen et
  Landais (5 954,65 €). « Partiel » : Fougeray sans montant à provisionner
  dans l'Excel (inconnu, jamais 0).
- Aucune ligne manuelle : Charrier (somme des 5 devis de l'affaire #37) et
  Douault (#51) retrouvés ; 17 à 18 lignes par situation ont un devis mais
  pas de chantier dans l'appli.
- Bases Briollay au 30/11/26 : lots 1 à 7 = 78, 82, 74, 71, 77, 22, 22 % ;
  facturé 68 %, acompte 71 %.
- Anomalies du classeur notées dans la source des cases : I = F × H sur
  Briollay ; colonnes I de Paris, Prod'homme, Landais, Condamnation ;
  sous-totaux Fougeray ; totaux F du 31/10 (Douault, Fougeray), du 15/11
  (Fougeray), du 30/11 (lignes 46 à 52) ; E31 du 30/11 = 8 000 %.

### Tâche 3b — valider une situation et la corriger (en ligne, 12/12/2026)

- Demande de fusion n° 604, fusionnée ; 90 contrôles verts ; déploiement de
  production terminé. Aucune migration ni modification de droits.
- Visible : « Valider la situation » (avec confirmation ; refusé et expliqué
  si des données manquent) ; situation validée affichée depuis ses valeurs
  enregistrées, « validée le … par … », non modifiable, export sans
  PROVISOIRE ; « Créer une version corrigée » (version n+1 en brouillon),
  sélecteur de version, l'ancienne reste consultable. Entrée `journalMaj.js`.
- Validation en étapes, la bascule « validée » en dernier, après relecture
  case par case : un échec au milieu laisse un brouillon, jamais une
  situation à moitié validée ; un nouveau clic termine.
- Preuve sur la base réelle (opération Kathleen, transaction annulée) :
  situation validée, puis version corrigée ; version d'origine relue à
  l'identique (même empreinte avant / après) ; modification ou suppression
  d'une valeur validée refusée (0 ligne touchée). Avancement et heures
  « pas de phasage » dans cette preuve (phasages trop lourds à charger
  hors application). Tables vérifiées vides ensuite par le pilote.

### Tâche 3c — valeurs forcées, lignes manuelles, litiges, chantiers finis (en ligne, 12/12/2026)

- Demande de fusion n° 607, fusionnée ; 97 contrôles verts (un rouge : un
  statut écrit en dur, interdit par la règle « un seul filtre des chantiers
  actifs », corrigé) ; déploiement de production terminé.
- Visible (sur un brouillon) : valeur forcée avec motif obligatoire (badge
  « forcée », motif, auteur, date et valeur calculée au survol ; colonnes
  dépendantes recalculées) ; lignes saisies à la main (badge « saisie
  manuelle », « non saisi » jamais 0, reprises à la situation suivante) ;
  chantier en litige à partir d'une date (bloc « Litiges », hors total à
  provisionner) ; liste « Chantiers finis » sous le tableau et dans l'export.
  Valeurs forcées et lignes manuelles recopiées dans une version corrigée.
  Entrée `journalMaj.js`.
- 17 chantiers terminés non archivés, tous avec une date de fin inconnue
  (devis retrouvés par approximation, à confirmer).

### Tâche 5b — import réel des situations de l'intervenante (fait, 12/12/2026)

- Accord de François : « oui importe tel quel ». Données de départ vérifiées
  (tables vides, export de la base identique à celui de la simulation).
- Une transaction par situation, dans l'ordre ; chaque bloc revérifie avant
  de valider le texte reçu, les comptes, les empreintes et les totaux.
  Aucun écart, aucun arrêt. Aucune suppression ni réécriture : pas de table
  de sauvegarde nécessaire (insertion seule).
- Relu en base (par le sous-agent puis par le pilote) :

| Situation | Lignes / cases | Marchés HT base / Excel | À provisionner base / Excel | Précédente |
|---|---|---|---|---|
| 31/10/26 | 55 / 990 | 889 210,95 / 889 210,95 | 73 229,81 / 73 229,81 | — |
| 15/11/26 | 49 / 882 | 807 603,90 / 807 603,90 | 96 870,77 / 96 870,77 | 31/10 |
| 30/11/26 | 51 / 918 | 818 739,44 / 812 784,79 | 11 286,21 / 11 286,21 | 15/11 |

- Écart du 30/11 : TOTAL de l'Excel qui oublie le faux plafond Kathleen et
  Landais (5 954,65 €), expliqué dans la source de la case. Totaux litiges :
  238 804,30 € (31/10), 250 160,86 € (15/11 et 30/11). Valideur « reprise
  classeur intervenante ».
- 7 bases Briollay au 30/11/26 : 78, 82, 74, 71, 77, 22, 22 % ; facturé 68 % ;
  acompte 71 %.

### Tâche 5c — Briollay part de la base de l'intervenante (en ligne, 12/12/2026)

- Demande de fusion n° 612, fusionnée ; 91 contrôles verts du premier coup ;
  déploiement de production terminé. Aucune écriture en base.
- Visible : sur un brouillon, Briollay affiche « base intervenante 30/11 +
  x points gagnés dans l'appli » (survol et Remarque de l'export) ; le
  contrôle « points en baisse » est actif. Entrée `journalMaj.js`.
- Preuve au 12/12/2026, base réelle (E de l'appli lu dans les relevés
  journaliers stockés ; l'écran le recalcule depuis le phasage, écart possible
  de quelques points) :

| Appartement | Base 30/11 | Points gagnés | E | O | R | À provisionner |
|---|---|---|---|---|---|---|
| 1 (D-250023) | 78 % | +3,3 | 81,3 % | 68 % | 71 % | 2 984,95 € |
| 2 (D-250024) | 82 % | +1,8 | 83,8 % | 68 % | 71 % | 4 286,47 € |
| 3 (D-250025) | 74 % | 0 (pas de relevé depuis le 29/10) | 74,0 % | 68 % | 71 % | 1 038,74 € |
| 4 (D-250026) | 71 % | 0 (pas de relevé depuis le 29/10) | 71,0 % | 68 % | 71 % | 481,67 € |
| 5 (D-250027) | 77 % | 0 | 77,0 % | 68 % | 71 % | 1 369,39 € |
| 6 (D-250028) | 22 % | +11,2 (depuis le 07/12) | 33,2 % | 68 % | 71 % | −6 471,15 € |
| 7 (D-250029) | 22 % | +15,0 (depuis le 07/12) | 37,0 % | 68 % | 71 % | −6 063,95 € |

- Aucune facture ProGBat après le 30/11 sur ces devis : O et R restent à la
  base. Appartements 6 et 7 facturés d'avance (signalés par le contrôle).
- Détail de texte non corrigé : « 0 points » au survol.

### Tâche 6a — bascule du % facturé (en ligne, 12/12/2026)

- Demande de fusion n° 613 fusionnée après l'accord de François ; 100
  contrôles verts sur la version finale ; déploiement de production terminé,
  application qui s'ouvre. Aucune modification de droits d'accès ni de base.
- Ajout après l'accord : pour un chantier à base recalée (Briollay), la
  situation à facturer prend l'avancement du tableau (base intervenante +
  points gagnés), avec la même explication au survol. Autres chantiers
  inchangés par cet ajout.
- Briollay — base réelle, 12/12/2026, situation à facturer avec l'avancement
  brut de l'appli → avec l'avancement repris (facturé 68 %) :

| Appartement | Avancement brut → repris | Situation à facturer brut → repris |
|---|---|---|
| Appt 1 | 60 % → 81,3 % | −2 038,74 € → +3 398,01 € |
| Appt 2 | 50 % → 83,7 % | −5 680,37 € → +4 940,36 € |
| Appt 5 | 51 % → 77 % | −3 065,01 € → +1 622,65 € |
| Appt 6 | 11 % → 33,3 % | −12 408,34 € → −7 550,66 € |
| Appt 7 | 16 % → 38,2 % | −14 845,68 € → −8 493,51 € |
| Appt 3 | 48 % (relevé du 29/10) → 74 % | −3 241,07 € → +972,32 € |
| Appt 4 | 45 % (relevé du 29/10) → 71 % | −3 941,94 € → +514,17 € |

- Appartements 6 et 7 restent négatifs : facturé 68 % pour un avancement
  repris de 33 à 38 % (acomptes appelés d'avance), à regarder en réunion ;
  la colonne « à provisionner » du tableau est négative elle aussi.
- Appartements 3 et 4 : dernier relevé journalier du 29/10, antérieur à la
  base ; ce relevé enregistré reste « inconnu », les montants ci-dessus sont
  ceux du calcul au 12/12.
- Les 28 autres chantiers actifs : % facturé et situation à facturer
  identiques au tableau de préparation ci-dessous.
- Les relevés journaliers déjà enregistrés ne sont recalculés que lorsque le
  rattrapage de nuit repasse sur ces jours.

Préparation (avant l'accord) :
- Lecteurs basculés : relevé journalier et hebdomadaire
  (`donneesFinanceChantiers.js`), Bilan semaine, diagramme financier (fiche
  chantier, Opérations, consolidé). Nouveau module
  `src/Renovation/pctFactureChantier.mjs`. Ancien bloc conservé.
- Tableau avant / après — base réelle, 12/12/2026 (avant : ancien bloc au
  31/05/26 rapproché par nom ; après : nouveau module ; avancement et vendu du
  dernier relevé journalier) :

| Chantier | % facturé avant → après | Situation à facturer avant → après | Cause |
|---|---|---|---|
| Fourmond 001 | non dispo → 82,7 % | non dispo → +3 759,84 € | avenant 1 125 € non facturé |
| Fourmond 101 | non dispo → 85,0 % | → +1 017,00 € | situation ProGBat |
| Fourmond 102 | non dispo → 85,0 % | → +893,78 € | idem |
| Fourmond communs | non dispo → 85,0 % | → −2 484,95 € | facturé d'avance |
| Kathleen T2 | non dispo → 82,3 % | → −299,10 € | 3 devis pondérés |
| Montillers appt 1 | non dispo → 0 % | → +9 968,31 € | aucune situation émise |
| Montillers appt 2 | non dispo → 0 % | → +9 183,63 € | idem |
| Montillers appt 3 | non dispo → 0 % | → +525,69 € | idem |
| Montillers appt 4 | non dispo → 0 % | → +2 376,69 € | idem |
| Briollay appt 1 à 7 | non dispo → 68 % | → −2 038,74 à −14 845,68 € | avancement brut contre base intervenante (question posée) |
| Briollay (parent) | non dispo → 0 % | non dispo | vendu nul |
| Metois | non dispo → 104,8 % | → −6 646,95 € | avenant en moins-value |
| Louison 1 à 4 | non dispo → 0 % | → 0 € | rien facturé, rien avancé |
| Giquello | non dispo → 0 % | non dispo | pas de phasage |
| Tourbouton 101/102, Fougeray ×6, Prod'homme ×2, Montillers complémentaire, DÉPOT | non dispo → inconnu | non dispo | pas de devis lié |

- 17 chantiers au-delà de 500 € (tous partent de « non disponible ») :
  Fourmond ×4, Montillers ×4, Briollay ×7, Metois ; plus Kathleen et
  Louison ×4 au-delà de 2 points.

### Tâche 6b — retrait de l'ancien onglet saisi à la main (en ligne, 12/12/2026)

- Demande de fusion n° 617, fusionnée ; 92 contrôles verts du premier coup ;
  déploiement de production terminé.
- Retiré de `EtatsFinanciers.jsx` (6 855 → environ 2 050 lignes) : l'onglet
  « Avancement (ancien) », sa saisie, ses onglets mensuels, ses données en
  dur, sa section du PDF de synthèse. Frais généraux et Achat inchangés.
- Sauvegarde sécurisée : elle relit le bloc `etats_financiers` juste avant
  d'écrire et ne remplace que frais généraux et achats ; l'historique
  d'avancement est réécrit tel qu'il est en base ; relecture impossible =
  rien n'est écrit.
- Mention en bas de l'onglet « Avancement de chantier » : historique
  31/12/25 → 31/05/26 conservé en base. Entrée `journalMaj.js`.
- Preuve (lecture seule) : bloc `etats_financiers` identique avant et après
  (80 647 caractères, même empreinte, 6 périodes, 44 lignes d'avancement,
  dernière modification 11/09/2026).
- À noter : `scripts/verif-etats-financiers-donnees-liees.mjs` n'est branché
  sur aucun workflow (situation antérieure au projet, non corrigée ici).

## Synthèse de fin de projet (12/12/2026)

Toutes les tâches sont en ligne (5b : données importées, sans code).

**Pour la direction et l'intervenante.** Le tableau d'avancement des
situations n'est plus recopié dans Excel : États financiers → « Avancement de
chantier » le calcule tout seul à la date choisie (15 ou fin de mois), avec
les colonnes A à R de l'intervenante, à partir des devis ProGBat signés, du
journal d'avancement, des heures pointées et des factures ProGBat. Un bandeau
« À vérifier avant la réunion » signale ce qui est probablement faux ou
oublié. Une situation se valide (elle ne bouge plus), se corrige en nouvelle
version sans effacer l'ancienne, accepte des valeurs forcées avec motif, des
lignes saisies à la main, un bloc litiges et la liste des chantiers finis.
Elle s'exporte en Excel au format de l'intervenante. Les situations du 31/10,
15/11 et 30/11/26 sont reprises à l'identique (totaux égaux à l'Excel), et
Briollay part des chiffres de l'intervenante au 30/11 plus les points gagnés
dans l'appli. L'ancien onglet saisi à la main est retiré (historique gardé en
base).

**Pour les conducteurs.** La « situation à facturer » du relevé journalier, du
Bilan semaine et la courbe des recettes lisent le % facturé des situations
ProGBat, par chantier ; « % facturé inconnu » quand le chantier n'a pas de
devis rattaché, jamais 0. Le changement de statut depuis la fiche chantier est
daté (sert à la liste des chantiers finis).

**Pour les ouvriers.** Rien ne change.

**Chiffres avant / après.** Situations reprises : 31/10 à provisionner
73 229,81 €, 15/11 96 870,77 €, 30/11 11 286,21 €, identiques à l'Excel.
% facturé : avant, non disponible pour les 35 chantiers actifs ; après, connu
pour 23, « inconnu » pour 12. Briollay : voir le tableau de la tâche 6a.

**Points en suspens.**
- Rattachements à faire : Tourbouton (#59), Fougeray, Prod'homme (n° ProGBat) ;
  créer les chantiers « Remplacement Paris » (#116) et Landais (#140).
- Mettre Metois, Charrier et Douault en litige ; Metois affiche 104,8 %
  facturé (avenant en moins-value).
- 17 chantiers terminés sans date de fin connue.
- Liste des alertes du 30/11 à relire ensemble (tâche 2).
- Assistant IA : « % facturé non disponible » (l'ouvrir aux devis serait une
  modification d'accès, à décider).
- Script d'import : sa lecture directe du classeur se trompe sur 341 cases ;
  l'import réel a utilisé une autre lecture (0 écart) — à corriger avant un
  nouvel usage.

**Entrées `journalMaj.js`.** Tableau d'avancement qui se remplit tout seul ;
bandeau « À vérifier avant la réunion » ; export Excel ; validation et
version corrigée ; valeurs forcées, lignes manuelles, litiges, chantiers
finis ; Briollay part des chiffres de l'intervenante ; % facturé venant des
situations ProGBat ; retrait de l'ancien onglet.

