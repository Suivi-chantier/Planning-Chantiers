# Projet : Relevés d'heures individuels (contrôle de l'Inspection du travail)

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François recopiées depuis le mail de Camille (premier point) et
> les réponses de François du 25/11 et du 09/12/2026. Lancement demandé par
> François (« on peut attaquer maintenant le 1er point »).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

À la suite du contrôle de l'Inspection du travail, produire avec l'appli, pour
chaque ouvrier, un relevé individuel présentable lors d'un contrôle, au format
PDF, faisant apparaître :

- les heures de début et de fin de chaque période de travail ;
- les interruptions et pauses ;
- le nombre d'heures réellement effectuées chaque jour ;
- un récapitulatif hebdomadaire des heures de travail.

Premier besoin : relevés d'octobre et de novembre 2026.

## Règles et invariants

- Horaires collectifs successifs de l'entreprise (réponse de François, 09/12) :
  - **jusqu'au 30/08/2026** — semaine de 4 jours : lundi à mercredi
    7h30-12h / 12h30-18h ; jeudi 7h30-12h / 12h30-17h.
  - **du 31/08 au 04/10/2026** — alternance d'une semaine de 5 jours et d'une
    semaine de 4 jours :
    - 5 jours : lundi à jeudi 7h30-12h / 13h-16h30 ; vendredi 7h30-12h /
      13h-15h30 ;
    - 4 jours : lundi à mercredi 7h30-12h / 12h30-18h ; jeudi 7h30-12h /
      12h30-17h.
  - **du 05/10 au 18/10/2026** — alternance 5 jours (43 h) / 4 jours (35 h) :
    - 5 jours : lundi à jeudi 7h30-12h / 12h45-17h ; vendredi 7h30-12h /
      12h45-16h15 ;
    - 4 jours : lundi à jeudi 7h30-12h / 12h45-17h.
  - **depuis le 19/10/2026** — 4 jours seulement : lundi à jeudi 7h30-12h /
    12h45-18h.
- Les heures réellement effectuées viennent des comptes rendus validés de
  l'appli (aucun chiffre inventé).

## Hors périmètre

(à compléter par François si besoin)

## Description des étapes

1. Relevé PDF d'octobre et novembre 2026 par ouvrier.
2. Saisie des horaires réels (arrivée, départ, pauses) par les ouvriers à
   partir de maintenant.
3. Relevés complets avec les horaires réels quand ils existent.

## Validation automatique

Règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Module pur : calendrier des horaires collectifs (périodes + alternance 4j/5j), heures réelles par jour depuis les pointages, totaux semaine / mois, journées incomplètes signalées ; mise en page PDF individuelle mensuelle ; PDF d'octobre et novembre produits (hors appli) pour relecture par François | en ligne | Auto (aucune page) | Totaux des PDF = totaux de la base, ouvrier par ouvrier | #450 |
| 2 | Page bureau « Relevés d'heures » : choix du mois et de l'ouvrier, PDF un par un ou tous (ZIP) + entrée `journalMaj.js` | en ligne (fusion le 09/12/2026, 57 contrôles verts ; accès revérifié en base : page dans la liste comptable seulement, admin par auto-grant) | **Arrêt** : nouvelle page, qui la voit | Mêmes PDF que la tâche 1, depuis l'appli | #454 |
| 3 | Saisie des horaires réels (arrivée, départ, pauses) dans le compte rendu de l'ouvrier, validation bureau | abandonnée (décision de François du 09/12/2026 : tous les salariés suivent l'horaire collectif, pas de saisie des horaires réels) | Migration additive (colonnes) ; arrêt si droits | Un compte rendu avec horaires enregistré et relu | — |
| 4 | Relevés : horaires réels quand ils existent, horaire de référence sinon, mention claire | abandonnée (décision de François du 09/12/2026 : tous les salariés suivent l'horaire collectif, pas de saisie des horaires réels) | Auto | Relevé mixte d'une semaine de test | — |
| 2b | Relevés intégrés à « Heures des salariés » (onglet « Relevés » à côté de jour / semaine / mois) ; suppression de la page autonome « Relevés d'heures » (menu, route, `access.js`, aide) + entrée `journalMaj.js` | en ligne (fusion le 09/12/2026, 56 contrôles verts ; config en base appliquée après déploiement : comptable = « heures-salaries » au lieu de « releves-heures », 1 ligne, autres rôles inchangés) | **Arrêt** : droits (`access.js`, configuration des accès en base) | Onglet « Relevés » affichant les mêmes relevés ; plus aucune trace de `releves-heures` dans le code | #456 |

## Journal des décisions

**25/11/2026 — État constaté sur la base (requête réelle).** Octobre-novembre
2026 : 7 ouvriers, 208 jours avec compte rendu, 200 jours avec heures
pointées ; 8 jours avec compte rendu sans heures ; 13 comptes rendus en
attente de validation. Aucune journée au-delà de 10 h (maximum 9h45).
**Aucune heure de début ou de fin ni aucune pause n'est enregistrée dans
l'appli** : seuls des totaux d'heures par jour existent.

**25/11/2026 — Choix proposé à François.** Pour octobre-novembre, afficher
l'horaire collectif de l'entreprise en le nommant « horaire de référence »,
jamais comme un horaire pointé ; ne pas présenter d'horaires reconstitués
comme relevés.

**09/12/2026 — Alternance 4 j / 5 j déduite des pointages (à confirmer par
François).** Semaines avec du travail le vendredi : 28/09-02/10 (5 ouvriers
sur 6) et 12/10-16/10 (5 sur 7) ; aucune les semaines du 21/09 et du 05/10.
Donc semaines de 5 jours : 28/09 et 12/10 ; semaines de 4 jours : 21/09 et
05/10. Cohérent avec les horaires : 5 jours = 43 h, 4 jours = 35 h, depuis le
19/10 = 4 × 9h45 = 39 h.

**09/12/2026 — Réponses de François.** 1) Alternance confirmée : semaines de
5 jours = 28/09 et 12/10, semaines de 4 jours = 21/09 et 05/10 (passée en
paramètre `ALTERNANCE_CONFIRMEE` du module, pas codée dans la logique ; du 31/08
au 20/09 la parité reste « non déterminée » sauf vendredi pointé). 2) La future
page « Relevés d'heures » (tâche 2) sera visible par les admins et la
comptable.

**09/12/2026 — Tâche 1 : source des heures réutilisée.** Heures réellement
effectuées d'un jour = somme des lignes du registre `pointages` de l'ouvrier ce
jour-là (`sumHeures` de `src/chantierFinance.mjs`), exactement le chiffre de la
page « Heures des salariés » (`HeuresSalaries.jsx`, cellule ouvrier × jour et
total du mois). Ces lignes ne sont écrites qu'à la validation d'un compte rendu
(`Validation.jsx`) : un compte rendu en attente compte pour 0 h, comme sur
cette page. Aucun recalcul à partir des rapports.

**09/12/2026 — Question des trajets (constat, non tranché).** Le temps de
trajet EST inclus dans les heures pointées : à la validation, il est réparti en
lignes « indirect » au motif « Trajet » (`src/pointagesRapport.mjs`). Sur
octobre : 113,73 h de trajet sur 1 041,08 h (≈ 11 %) ; novembre : 108,97 h sur
1 074,50 h (≈ 10 %). Le relevé affiche le total trajet compris et une colonne
« dont trajet ». À trancher par François (avec le comptable) : le trajet
domicile-chantier / dépôt-chantier doit-il figurer dans les heures de travail
effectif du relevé ?

**09/12/2026 — Anomalies constatées sur la base (requête réelle).**
- **Semaine du 28/09 : horaire de l'appli ≠ horaire collectif déclaré.**
  `src/rythmeSemaine.mjs` (cible des comptes rendus) ne passe aux horaires
  43 h / 35 h que le 05/10 ; avant, il applique 39 h (8/8/8/8/7 h en semaine
  de 5 jours, 10/10/10/9 h en semaine de 4 jours). Les ouvriers ont donc pointé
  8 h les 28/09 – 01/10 et 7 h le 02/10, alors que l'horaire collectif de
  François (depuis le 21/09) donne 8h45 et 8 h. Sur les relevés d'octobre :
  écart de −0h45 le 01/10 et −1 h le 02/10 pour chaque ouvrier présent. La
  semaine du 21/09 est dans le même cas (hors octobre-novembre). Le relevé
  suit l'horaire du fichier projet ; à confirmer par François : date réelle du
  passage aux horaires 43 h / 35 h (21/09 ou 05/10).
- **Jour férié travaillé : 11/11/2026** (Armistice, mercredi) — les 7 ouvriers
  ont des heures ce jour-là ; aucune exception de date n'est saisie dans
  `planning_config.heures_par_jour`. Signalé sur les relevés de novembre.
- **Compte rendu en attente :** 1 seul aujourd'hui (Mohamed, 11/11, sans
  heures ; un autre compte rendu validé du même jour porte 9h15). Les 13 du
  25/11 ont été validés depuis.
- **Compte rendu sans heures (journée entière) :** Steven, 10/11 (deux
  comptes rendus validés, aucune ligne de pointage).
- **Heures sans compte rendu, jour hors horaire collectif, > 10 h / jour,
  > 48 h / semaine :** aucun en octobre-novembre (maximum 9h45 par jour,
  43h22 par semaine, Mohamed semaine du 12/10).
- Constat : la quasi-totalité des journées vaut exactement la durée de
  référence (8h45 puis 9h45) : les comptes rendus sont saisis pour atteindre la
  cible de l'appli, trajet compris.

**09/12/2026 — Tâche 1 en ligne** (#450 fusionnée, 20 contrôles verts).

**09/12/2026 — Tâche 2 arrêtée avant de coder : la comptable ne peut pas lire
les noms complets des ouvriers.** Essai en transaction annulée, en se faisant
passer pour la comptable (rôle `authenticated`, identifiant et e-mail du
compte) : elle lit les pointages (1 290 lignes en octobre-novembre), les
comptes rendus, les ressources du planning et la configuration des accès ; mais
dans `utilisateurs` elle ne voit QUE sa propre ligne (policy
`utilisateurs_select` : soi-même ou admin). Or le nom complet de l'ouvrier
(« Davy BRUNETEAU ») n'existe que dans `utilisateurs` ; le planning ne connaît
que le prénom (« Davy »). Ouvrir la page à la comptable sans rien changer
donnerait des relevés au seul prénom pour elle (et au nom complet pour un
admin) : deux documents différents pour le même relevé. Aucune policy n'a été
touchée, la configuration des accès n'a pas été modifiée.
Constat annexe : la liste enregistrée en base pour le rôle comptable ne
contient pas « Heures des salariés » (la liste par défaut du code la contient,
mais la base la remplace) : la comptable ne voit pas cette page aujourd'hui.
Question à François : « Pour que la comptable sorte les relevés au nom
complet, on lui ouvre la lecture des noms des ouvriers (nom + rôle seulement,
pas les e-mails), ou les relevés gardent le prénom seul ? »

**09/12/2026 — Réponses de François (suite).**
1. **Trajet : compté** dans les heures du relevé (total trajet compris + colonne
   « dont trajet »). Question close.
2. **Correction des dates de l'horaire collectif** — l'alternance 43 h / 35 h a
   commencé le **05/10**, et non le 21/09 : du 31/08 au 04/10, première
   alternance (5 j : lun-jeu 7h30-12h / 13h-16h30, ven 7h30-12h / 13h-15h30 ;
   4 j : lun-mer 7h30-12h / 12h30-18h, jeu 7h30-12h / 12h30-17h) ; du 05/10 au
   18/10, alternance 43 h / 35 h ; depuis le 19/10, 4 jours 7h30-12h /
   12h45-18h. Semaines de 5 jours : 28/09 et 12/10 ; de 4 jours : 21/09 et
   05/10. **La section « Règles et invariants » de François indique encore
   « du 21/09 au 18/10 » : elle n'est pas modifiée (section de François),
   c'est cette réponse qui fait foi.** Conséquence : les 01/10 (8 h) et 02/10
   (7 h) tombent à écart 0 ; l'anomalie « semaine du 28/09 » notée plus haut
   est levée (l'appli et l'horaire collectif concordent).
3. **11/11 travaillé** : affiché « jour férié travaillé » en information, pas
   comme une anomalie.
4. **Employeur** : PROFERO RENOVATION REHABILITATION, SAS, siège Rue Paul
   Langevin, 49240 Avrillé (numéro de rue non confirmé, donc absent), SIRET
   921 024 584 00028, RCS Angers. Une seule configuration :
   `ENTREPRISE_RELEVES` dans `relevesHeures.mjs`.
5. **Accord : la comptable lit les noms des ouvriers** (nom et rôle, pas les
   e-mails ni le reste de `utilisateurs`).
6. **Page « Relevés d'heures » visible par admin et comptable**.
   « Heures des salariés » pour la comptable : pas de réponse, non touché.
7. **Tous les salariés suivent le même horaire collectif** : les relevés
   restent définitivement sur l'horaire collectif, pas de saisie des horaires
   réels (tâches 3 et 4 abandonnées). **Zone de signatures supprimée.**
   Mention reformulée : « Horaires de début et de fin, et pauses : horaire
   collectif applicable à l'ensemble des salariés de l'entreprise sur la
   période. Heures effectuées : relevé quotidien des heures de travail
   (comptes rendus journaliers validés, temps de trajet compris). » Colonnes
   renommées « Horaire collectif ».

**09/12/2026 — Migration `20261209121141_noms_ouvriers_releves` (droits,
accord de François).** Fonction de lecture `noms_ouvriers_releves()` : renvoie
id, nom, prénom planning, rôle des utilisateurs de rôle ouvrier, seulement à
un collaborateur actif (`est_collaborateur_actif()`) de rôle admin ou
comptable ; SECURITY DEFINER, `search_path` vide, STABLE, aucune écriture,
jamais `invest_dossier_etapes` ; exécution retirée à public et anon. Aucune
table ni policy modifiée. Essai en transaction annulée avant application :
comptable → 10 noms d'ouvriers, toujours 1 seule ligne lisible directement
dans `utilisateurs` (la sienne), aucun autre e-mail ; ouvrier (Davy) → 0 nom,
rien de plus qu'avant ; admin → 10 noms ; anon → pas d'exécution. Appliquée
(version 20261209121141, fichier aligné). Conseiller sécurité Supabase : la
fonction n'apparaît que dans l'avertissement générique « fonction SECURITY
DEFINER exécutable par un utilisateur connecté » (comme 43 autres), pas dans
celui des fonctions exécutables sans connexion.

**09/12/2026 — Accès à la page (configuration en base modifiée).**
`planning_config.access_pages_renovation`, rôle comptable, AVANT :
`["dashboard","chantiers","biblio-materiaux","phasage","etats-financiers","dashboard-analyse","info-client","visite","bibliotheque","phasage-v2","plans","equipe","planning-commandes","notes-todo","planning-mensuel","planning","notes-ouvriers","operations"]`.
APRÈS : même liste + `"releves-heures"` en dernier. Les autres rôles sont
inchangés (vérifié dans la même requête). Admin : la page est dans sa liste
par défaut du code, il la reçoit par l'ajout automatique de fin de
`loadAccessConfig` (sa liste en base ne la contient pas). Conducteur,
commercial, chargé d'affaires, super_admin (liste en base sans la page) : ne
la voient pas.

**09/12/2026 — Rendu PDF dans l'appli vérifié hors navigateur de
l'utilisateur.** Même code et mêmes options que `rendrePdfBlob` (html2pdf
0.14.0, version de l'appli), dans Chrome sans interface, polices Barlow et logo
servis comme dans l'appli : Barlow et Barlow Condensed chargées, logo présent
(relevés réels de Davy, octobre, et Mohamed, novembre). Un cadre autour des
mentions laissait un cadre vide en bas de page 1 avec html2pdf : corrigé
(liste sans cadre). Les PDF produits par html2pdf sont des images (texte non
sélectionnable), comme les autres PDF de l'appli.

**09/12/2026 — Nouvelle demande de François (tâche 2b).** « Au lieu de créer
une nouvelle page Relevés d'heures, intègre cela dans la page Heures des
salariés, via un nouvel onglet ou autre. » Les relevés deviennent l'onglet
« Relevés » de « Heures des salariés » ; la page autonome est retirée (menu,
route, `access.js` et défauts par rôle, aide). Conséquence : la comptable, qui
voyait « Relevés d'heures » par la liste en base, ne voit plus les relevés tant
que « heures-salaries » n'est pas ajouté à son rôle en base (sa liste en base
remplace la liste par défaut du code). Admin : « heures-salaries » est dans sa
liste en base (et dans sa liste par défaut, auto-grant). Conducteur,
commercial, chargé d'affaires, super_admin : « heures-salaries » absent de
leur liste en base, ils ne voient ni la page ni l'onglet.

**09/12/2026 — Ce que montre « Heures des salariés » (vérifié dans le code et
en base, pour la décision sur la comptable).**
- À l'écran : heures validées par salarié et par jour / semaine / mois, tous
  les salariés (pas seulement soi), chantiers de chaque journée (nom et
  couleur), détail d'une case (tâches, heures indirectes avec leur motif, ex.
  « Trajet »), comptes rendus en attente (nom + date), heures attendues avec
  les absences saisies dans Réglages → Ressources : la case affiche « absent »
  ou « abs. Xh » et l'infobulle reprend le **motif saisi** de l'absence (texte
  libre). Export CSV des heures du mois. Lien vers la page Validation.
- **Aucun taux horaire, coût ni salaire affiché.** La page reçoit
  `tauxHoraires` en paramètre mais ne s'en sert pas. Les lignes de pointage
  sont lues en entier (`select("*")`, colonne `taux_horaire` comprise) mais ce
  taux n'est jamais affiché ; c'est la même lecture que l'onglet « Relevés »
  (et que l'ancienne page déjà ouverte à la comptable).
- Lecture de la comptable vérifiée en base (transaction annulée, en se faisant
  passer pour son compte) : pointages (569 lignes en novembre), comptes rendus,
  planning (`planning_cells`), ressources et absences
  (`planning_resource_events`, 26 lignes actives), configuration des heures —
  tout est lisible ; `utilisateurs` : sa seule ligne. Les noms complets de
  l'onglet passent toujours par `noms_ouvriers_releves()` (migration
  `20261209121141_noms_ouvriers_releves`), appelée par
  `relevesHeuresDonnees.js`, inchangé.

**09/12/2026 — Réponse de François (transmise par la session principale) :
« Oui, ouvre Heures des salariés à la comptable. »** À appliquer en base
seulement APRÈS la fusion et la mise en ligne de la tâche 2b (sinon la
comptable perdrait les relevés entre les deux, ou garderait une entrée de menu
disparue). Requête préparée, **non exécutée** (la session principale
l'applique) — valeur actuelle lue en base le 09/12/2026, rôle comptable :
`["dashboard","chantiers","biblio-materiaux","phasage","etats-financiers","dashboard-analyse","info-client","visite","bibliotheque","phasage-v2","plans","equipe","planning-commandes","notes-todo","planning-mensuel","planning","notes-ouvriers","operations","releves-heures"]`.

```sql
-- Rôle comptable : + heures-salaries, − releves-heures. Autres rôles inchangés.
-- Ne s'applique que si la liste n'a pas bougé depuis la lecture (attendu : 1 ligne).
update public.planning_config
set value = jsonb_set(value, '{comptable}',
  '["dashboard","chantiers","biblio-materiaux","phasage","etats-financiers","dashboard-analyse","info-client","visite","bibliotheque","phasage-v2","plans","equipe","planning-commandes","notes-todo","planning-mensuel","planning","notes-ouvriers","operations","heures-salaries"]'::jsonb)
where key = 'access_pages_renovation'
  and value->'comptable' = '["dashboard","chantiers","biblio-materiaux","phasage","etats-financiers","dashboard-analyse","info-client","visite","bibliotheque","phasage-v2","plans","equipe","planning-commandes","notes-todo","planning-mensuel","planning","notes-ouvriers","operations","releves-heures"]'::jsonb;
```

Après : relire `value->'comptable'` et vérifier que les autres rôles sont
identiques.

## Comptes rendus

**09/12/2026 — Tâche 1 (module + PDF d'octobre et novembre).**
- Module pur `src/Renovation/relevesHeures.mjs` (+ façade `.js`) : calendrier
  des 4 horaires collectifs, alternance en paramètre, une ligne par jour
  travaillé (horaire de référence, pause, durée de référence, heures
  effectuées, dont trajet, écart, observations), récapitulatif par semaine ISO
  (semaine complète et part du mois), total du mois, drapeaux et alertes
  10 h / 48 h, mention « Horaire de référence (horaire collectif de
  l'entreprise) — les heures de début et de fin n'étaient pas enregistrées
  individuellement à cette date » en tête et dans les mentions, signatures
  salarié / employeur, pied de page Profero.
- Contrôle : `scripts/verif-releves-heures.mjs` (19 vérifications, exemples
  issus des tests, données fictives), workflow `verify-releves-heures.yml`.
- 14 PDF produits HORS APPLI à partir des vraies données (lecture de la base
  le 09/12/2026, rendu Chrome sans interface du HTML du module ; dans l'appli,
  la tâche 2 utilisera html2pdf comme les autres PDF). Tableau de contrôle
  (total PDF lu dans le PDF = somme des pointages du mois en base) :

| Ouvrier | Mois | Jours travaillés | Total PDF | Total base | Drapeaux |
|---|---|---|---|---|---|
| Davy | oct. | 19 | 171,00 h | 171,00 h | — |
| Kev | oct. | 17 | 154,86 h | 154,86 h | — |
| Margaux | oct. | 10 | 91,18 h | 91,18 h | — |
| Mohamed | oct. | 13 | 115,96 h | 115,96 h | — |
| Selman | oct. | 19 | 171,00 h | 171,00 h | — |
| Steven | oct. | 19 | 166,19 h | 166,19 h | — |
| Venceslas | oct. | 19 | 170,89 h | 170,89 h | — |
| Davy | nov. | 17 | 165,75 h | 165,75 h | férié 11/11 |
| Kev | nov. | 17 | 165,75 h | 165,75 h | férié 11/11 |
| Margaux | nov. | 16 | 156,00 h | 156,00 h | férié 11/11 |
| Mohamed | nov. | 13 | 122,25 h | 122,25 h | férié 11/11 ; CR en attente 11/11 |
| Selman | nov. | 15 | 146,25 h | 146,25 h | férié 11/11 |
| Steven | nov. | 16 | 152,75 h | 152,75 h | férié 11/11 ; CR sans heures 10/11 |
| Venceslas | nov. | 17 | 165,75 h | 165,75 h | férié 11/11 |

  14 / 14 identiques. Écart de référence −0h45 / −1 h les 01 et 02/10 sur tous
  les relevés d'octobre (voir journal). Aucune alerte 10 h / 48 h.
- Non vérifié : rendu html2pdf dans l'appli (tâche 2) ; police Barlow (le
  rendu hors appli a pu retomber sur une police de repli) ; numéros de page.

**09/12/2026 — Tâche 2 (page « Relevés d'heures » + corrections de François).**
- Page bureau « Relevés d'heures » (`PageRelevesHeures.jsx`) : choix du mois
  (mois précédent par défaut) et de l'ouvrier (ou tous), aperçu du relevé,
  PDF d'un ouvrier, ou tous les relevés du mois en ZIP
  (`releves-heures-AAAA-MM.zip`). Lecture seule. Heures lues par
  `fetchPointages`, la même fonction que « Heures des salariés » ; noms complets
  par `noms_ouvriers_releves()` (si illisibles : prénom + « nom complet non
  disponible », visible). PDF : `rendrePdfBlob` (html2pdf) de la fiche
  sécurité ; ZIP : `zipStocke` du dossier de contrôle sécurité.
- **Qui voit la page** : admin (ajout automatique, liste par défaut du code)
  et comptable (liste en base, ajout du 09/12 ci-dessus). Personne d'autre.
- Module : calendrier corrigé (05/10), férié en information, employeur
  configuré une fois, mention reformulée, colonnes « Horaire collectif »,
  signatures supprimées. Script `verif-releves-heures.mjs` : 23 vérifications
  (exemples issus des tests, données fictives), lancé en local.
- Entrée `journalMaj.js` du 09/12/2026 ; aide de la page dans `PageAide.jsx`.
- 14 relevés d'octobre et novembre régénérés (données réelles extraites le
  09/12/2026, totaux recontrôlés en base après régénération) :

| Ouvrier | Mois | Jours travaillés | Total PDF | Total base | Signalé | Information |
|---|---|---|---|---|---|---|
| Davy | oct. | 19 | 171,00 h | 171,00 h | — | — |
| Kev | oct. | 17 | 154,86 h | 154,86 h | — | — |
| Margaux | oct. | 10 | 91,18 h | 91,18 h | — | — |
| Mohamed | oct. | 13 | 115,96 h | 115,96 h | — | — |
| Selman | oct. | 19 | 171,00 h | 171,00 h | — | — |
| Steven | oct. | 19 | 166,19 h | 166,19 h | — | — |
| Venceslas | oct. | 19 | 170,89 h | 170,89 h | — | — |
| Davy | nov. | 17 | 165,75 h | 165,75 h | — | férié 11/11 |
| Kev | nov. | 17 | 165,75 h | 165,75 h | — | férié 11/11 |
| Margaux | nov. | 16 | 156,00 h | 156,00 h | — | férié 11/11 |
| Mohamed | nov. | 13 | 122,25 h | 122,25 h | CR en attente 11/11 | férié 11/11 |
| Selman | nov. | 15 | 146,25 h | 146,25 h | — | férié 11/11 |
| Steven | nov. | 16 | 152,75 h | 152,75 h | CR sans heures 10/11 | férié 11/11 |
| Venceslas | nov. | 17 | 165,75 h | 165,75 h | — | férié 11/11 |

  14 / 14 identiques. Les écarts des 01 et 02/10 sont maintenant à 0. Aucune
  alerte 10 h / 48 h.
- Non vérifié : la page ouverte dans l'appli par un vrai compte comptable
  (vérifié en base : la comptable lit pointages, comptes rendus et noms) ; le
  bouton ZIP n'a pas été cliqué dans un navigateur connecté.

### 09/12/2026 — Synthèse finale du projet

**Projet terminé** : tâches 1 et 2 en ligne (#450, #454) ; tâches 3 et 4
abandonnées sur décision de François (horaire collectif pour tous, pas de
saisie d'horaires par les ouvriers).

**Ce qui a changé**

- *Direction et comptable* : page « Relevés d'heures » (admin par
  auto-grant, comptable par la configuration en base). Pour un mois : relevé
  individuel PDF par ouvrier (horaire collectif de la période avec pause,
  heures effectuées par jour, dont trajet, récapitulatif hebdomadaire, total
  du mois, contrôle 10 h / 48 h), un par un ou tous en ZIP. En-tête : PROFERO
  RENOVATION REHABILITATION, SAS, siège rue Paul Langevin 49240 Avrillé,
  SIRET 921 024 584 00028, RCS Angers.
- *Droits* : la comptable lit le nom et le rôle des ouvriers par une fonction
  de lecture dédiée (migration `20261209121141_noms_ouvriers_releves`,
  accord de François) ; aucune autre donnée des comptes.
- Hors appli : modèle d'affichage de l'horaire collectif en vigueur depuis
  le 19/10 remis à François (sans la partie « copie à l'inspection », à sa
  demande ; l'obligation d'envoi lui a été rappelée).

**Chiffres (vraie base)** : 14 relevés octobre-novembre 2026, 7 ouvriers ;
total du PDF = total de la base pour les 14. Aucun dépassement 10 h / 48 h.
Aucun chiffre financier touché.

**Points en suspens**

- Mohamed, 11/11 : compte rendu sans heures en attente de validation.
- Steven, 10/11 : deux comptes rendus validés sans heures enregistrées.
- La comptable ne voit pas « Heures des salariés » (question posée, sans
  réponse ; rien changé).
- Aucun test de la page dans un navigateur connecté depuis l'environnement
  de Claude.

**Entrée ajoutée dans `src/Renovation/journalMaj.js`** : « Relevés
d'heures : le relevé individuel mensuel de chaque ouvrier, en PDF, pour un
contrôle de l'Inspection du travail » (09/12/2026).

**09/12/2026 — Tâche 2b (relevés intégrés à « Heures des salariés »).**
- Écran : la page « Heures des salariés » a un 4ᵉ onglet « Relevés », à côté
  de Jour / Semaine / Mois. Il contient tout l'ancien écran « Relevés
  d'heures » (mois, ouvrier, aperçu, PDF, ZIP, « Comment lire ces
  relevés ») ; ses trois chiffres (heures du mois, nombre de relevés, jours
  signalés) sont en cases sous les onglets. Sur cet onglet, le bandeau garde le
  titre « Heures des salariés » sans la navigation de période ni les chiffres
  de la grille, et le bouton « Vue détaillée » est masqué. Les vues jour /
  semaine / mois ne changent pas.
- Code : `PageRelevesHeures.jsx` renommé `OngletRelevesHeures.jsx` (sans
  en-tête de page), chargé à l'ouverture de l'onglet ; page autonome retirée
  de `App.jsx`, `Navigation.jsx` (menus bureau et mobile, listes par rôle),
  `access.js` (enregistrement et défauts admin / comptable) ; aide déplacée
  dans celle de « Heures des salariés » ; entrée `journalMaj.js`
  (amélioration) ; le lien de l'entrée du 09/12 pointe maintenant vers
  « Heures des salariés ».
- Vérifié en local : `verif-releves-heures` (23 vérifications, exemples issus
  des tests, données fictives), scripts qui lisent `access.js`,
  `Navigation.jsx`, `App.jsx`, `PageAide.jsx`, `journalMaj.js` ou
  `HeuresSalaries.jsx` : verts, sauf `verif-organisation-jour`,
  `verif-acces-profero-hook` et `verif-utilisateurs-champs-sensibles`, en échec
  à l'identique AVANT le changement (dépendance absente en local / cas déjà
  rouge) ; compilation (`vite build`) réussie.
- Non vérifié : l'onglet ouvert dans un navigateur connecté ; configuration
  d'accès en base non modifiée (requête préparée au journal).
