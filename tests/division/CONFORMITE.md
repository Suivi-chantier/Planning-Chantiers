# Bilan de conformité — Division de bâtiments (Plan v2)

Bilan final de la tâche 18 : le moteur réécrit en JavaScript (dossier `src/Division/`)
comparé aux réponses du **vrai Profero Plan** (moteur Python, commit `ca7fb8a`, lancé
avec ses propres fonctions et, quand il le faut, sur une base SQLite temporaire).

- Tableau produit par `node scripts/verif-division-conformite.mjs --ecrire`, qui lance
  **tous** les contrôles `scripts/verif-division-*.mjs` et lit leur bilan ; le même
  script, sans `--ecrire`, tourne sur GitHub (workflow `verify-division-conformite.yml`)
  et passe au rouge dès qu'il reste un écart non expliqué.
- **Objectif : écarts non expliqués = 0.**
- Plans utilisés : les 6 plans DXF de test de Profero Plan (**exemple issu des tests,
  données fictives**) et un seul relevé réel, le relevé iMapper du dépôt
  (`scripts/fixtures/releve-imapper-reference.dxf`, plan G2, calque A-AREA = pièce).
- Comment lire les colonnes :
  - **Identiques** : même résultat que Profero Plan (nombres à 0,000001 près, les
    réponses de référence étant arrondies à 9 décimales ; les fichiers exportés, eux,
    sont comparés au caractère près) ;
  - **Écarts connus et bornés** : différence comptée à part, dont la cause est connue,
    expliquée ci-dessous et sans effet sur les surfaces, statuts ou scénarios ;
  - **Écarts non expliqués** : tout le reste — doit rester à 0.
- Les lignes « Écrans » et « Fichiers, base et accès » comptent des contrôles et non des
  cas de référence : elles vérifient que les écrans rejouent les références sans les
  modifier et que la base reste protégée.

## Tableau

<!-- tableau:debut -->

**Comparées au vrai Profero Plan**

| Famille de références | Contrôle | Nombre de cas | Identiques | Écarts connus et bornés | Écarts non expliqués |
|---|---|---:|---:|---:|---:|
| Écran Contraintes (étapes rejouées contre Profero Plan) | `verif-division-contraintes` | 599 contrôles | 599 | 0 | 0 |
| État du plan et versions (annuler, rétablir, jalons) | `verif-division-etat` | 443 contrôles | 443 | 0 | 0 |
| Exports de données (JSON, préparation 3D) | `verif-division-exports` | 158 fichiers et contrôles | 126 | 32 | 0 |
| Générateur de découpes mode A | `verif-division-generateur` | 164 cas | 164 | 0 | 0 |
| Géométrie (comparée à Shapely / GEOS) | `verif-division-geometrie` | 4 396 vérifications | 4 387 | 9 | 0 |
| Import DXF (unités, classement, reconstruction iMapper) | `verif-division-import` | 80 cas | 80 | 0 | 0 |
| Niveaux, validation de la géométrie, sortie paramétrique | `verif-division-niveaux` | 377 contrôles | 377 | 0 | 0 |
| Redécoupage mode B (opérations, gabarits, révisions) | `verif-division-redecoupage` | 58 cas | 58 | 0 | 0 |
| Contraintes, gammes, moteur de règles, règles PRO | `verif-division-regles` | 310 cas | 310 | 0 | 0 |
| Relevé technique (fiches A–F, équipements, bilan, métrés) | `verif-division-releve` | 877 cas | 877 | 0 | 0 |
| Usages (saisie, statuts, affectations) | `verif-division-usages` | 58 cas | 58 | 0 | 0 |

**Écrans (références rejouées à travers l'écran, et code)**

| Famille de références | Contrôle | Nombre de cas | Identiques | Écarts connus et bornés | Écarts non expliqués |
|---|---|---:|---:|---:|---:|
| Assistant IA (outils, confirmations, plafond de coût, journal) | `verif-division-assistant` | 88 contrôles | 88 | 0 | 0 |
| Écran Découpes mode A | `verif-division-ecran-decoupes` | 190 contrôles | 190 | 0 | 0 |
| Écran d'import et affichage du plan | `verif-division-ecran-import` | 586 contrôles | 586 | 0 | 0 |
| Écran Découpes mode B | `verif-division-ecran-mode-b` | 148 contrôles | 148 | 0 | 0 |
| Écran du relevé technique | `verif-division-ecran-releve` | 101 contrôles | 101 | 0 | 0 |

**Fichiers, base et accès (pas de réponse de Profero Plan)**

| Famille de références | Contrôle | Nombre de cas | Identiques | Écarts connus et bornés | Écarts non expliqués |
|---|---|---:|---:|---:|---:|
| Page Plan v2 (accès, études, niveaux) | `verif-division-page` | 68 contrôles | 68 | 0 | 0 |
| Réponses de référence (fichiers, empreintes des DXF) | `verif-division-references` | 20 contrôles | 20 | 0 | 0 |
| Tables de la base (protection, accès) | `verif-division-tables` | 205 contrôles | 205 | 0 | 0 |

**Total : 8 926 cas et contrôles, 8 885 identiques, 41 écarts connus et bornés, écarts non expliqués : 0.**

<!-- tableau:fin -->

## Écarts connus et bornés (comptés dans le tableau)

| Famille | Nombre | Raison en une ligne | Journal des décisions |
|---|---:|---|---|
| Géométrie | 1 | Un identifiant de redécoupage tombe pile sur l'arrondi à 9 décimales des références ; retrouvé en essayant les deux côtés de l'égalité. | 09/12/2026 — Tâche 2 |
| Géométrie | 3 | Tampons (élargissement d'une forme) : un sommet d'arc diffère de moins de 0,000000000000001 m. | 09/12/2026 — Tâche 2 |
| Géométrie | 5 | Tampons dont les contours se recoupent : même forme et même surface, sommets dans un autre ordre. | 09/12/2026 — Tâche 2 |
| Exports | 8 | Ordre des clés seulement : rapport d'import relu en base, même contenu, mais la base (jsonb) range les clés du rapport par longueur puis ordre alphabétique. | 09/12/2026 — Ordre des clés jsonb (décision du pilote : `_ordre_cles` non étendu au rapport d'import) |
| Exports | 23 | Ordre des clés seulement : données de scénario relues en base, même contenu, clés de certains champs (score, surfaces…) rangées autrement par la base. | 09/12/2026 — Ordre des clés jsonb (décision du pilote : `_ordre_cles` non étendu aux scénarios) |
| Exports | 1 | Ordre des clés seulement : modèle paramétrique d'un niveau portant des contraintes (appartement de test) ; depuis le correctif `_ordre_cles` (`donnees/ordreCles.mjs`), l'ordre des ouvertures, escaliers, rampants et dimensions inconnues est celui de l'original ; seuls les champs de chaque ouverture (largeur, hauteur, allège, repris des valeurs de la contrainte) sortent dans un autre ordre. | 09/12/2026 — Ordre des clés jsonb |

Pour les exports, chaque fichier est produit deux fois par le contrôle : « moteur seul »
(tous identiques au caractère près à l'original : 53 fichiers) et « relu en base », comme
dans l'application (identifiants UUID, base simulée qui range les clés comme Postgres,
lecture par `src/Division/donnees/`). Les 32 écarts ci-dessus sont tous dans la seconde
façon et ne portent que sur l'ordre des clés : le contenu (valeurs, listes et leur ordre)
est identique ; un programme qui lit ces fichiers JSON n'est pas gêné.
Les identifiants et les dates propres à la base (`id`, `run_id`, `level_id`,
`source_file_id`, `created_at`) diffèrent par nature et sont mis de côté des deux côtés
(dates au format de Supabase, avec le fuseau `+00:00`).

## Écarts connus non comptés (références ou écrans volontairement différents)

| Sujet | Raison en une ligne | Journal des décisions |
|---|---|---|
| Arrondi des références | Les réponses de Profero Plan sont enregistrées à 9 décimales ; les comparaisons se font à 0,000001 près, jamais à l'égalité stricte. | 09/12/2026 — Tâche 1 (1) |
| Scénarios ex aequo (mode A) | CP-SAT choisissait au hasard parmi des scénarios à égalité ; règle « garder le meilleur » décidée par François ; 12 lancements de référence sur 43 recalculés avec cette règle (signalé dans les fichiers). | 09/12/2026 — Tâche 12 (deux entrées) |
| Solveur | CP-SAT remplacé par une recherche exacte ; limite de temps convertie en unités de travail fixes (même entrée, même sortie sur toute machine). | 09/12/2026 — Tâche 12 |
| Champs « à confirmer » du bilan | Leur ordre suit l'ordre des clés relues en base quand plusieurs champs sont à confirmer. | 09/12/2026 — Tâche 11a |
| Refus ajoutés | Trois cas où l'original plantait renvoient un refus clair (`BAD_OPERATION`, `LABEL_REQUIRED`). | 09/12/2026 — Tâche 9 |
| Accrochage sur un relevé iMapper | Portes, fenêtres et entrées accrochées aux contours de murs à 4 côtés (impossible dans l'original). | 09/12/2026 — Tâche 11b (réponse de François) |
| Écrans | Choix d'écran assumés (correspondance des calques en liste, refus affiché dans le bloc de validation, pas de bascule Étude / Expert, usage sans statut écrit « statut non enregistré »…). | 09/12/2026 — Tâches 6, 7, 10, 16 |
| Exports PDF et DXF | Affichés « À venir » dans l'original : non disponibles ici non plus. | Hors périmètre (fichier projet) |

## Ce que les références ne couvrent pas

- **Un seul relevé réel.** Tout le reste est fait sur les 6 plans de test de Profero Plan
  (exemple issu des tests, données fictives). Le relevé réel G2 a 2 contours invalides :
  sa géométrie ne peut pas être validée (comme dans l'original), donc **aucun scénario
  de découpe, aucune variante et aucun usage n'a été comparé sur un vrai relevé**.
- **L'assistant IA** : réponses non déterministes, aucune réponse de référence possible ;
  ses outils, confirmations, plafond de coût et journal sont contrôlés (`verif-division-assistant`,
  tâche 17), pas ses réponses.
- **La vraie base Supabase** : les contrôles passent par une base simulée (y compris le
  rangement des clés façon jsonb) ; seule la protection des tables est vérifiée sur un
  vrai moteur Postgres (`verif-division-tables`). L'ordre des contraintes de l'état du
  plan et des fiches du relevé est rétabli à la lecture (`_ordre_cles`) ; l'ordre des
  clés à l'intérieur des autres champs relus en base (valeurs d'une contrainte, rapport
  d'import, scénarios) ne l'est pas (décision du pilote : sans effet pour un lecteur).
- **L'apparence des écrans** : comparée à l'original sur captures, pas automatiquement.
- **Comparaison relevé / métrés iMapper** : seulement les 6 PDF du relevé G2.
- **Ce que Profero Plan ne faisait pas** : exports PDF et DXF, import PDF ou image, DWG,
  rendu 3D, redécoupage sur plusieurs niveaux.
- **Les temps de calcul** : mesurés (affichés par les contrôles), pas comparés à
  l'original.
