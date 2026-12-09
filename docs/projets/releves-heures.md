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
  - **du 31/08 au 20/09/2026** — alternance d'une semaine de 5 jours et d'une
    semaine de 4 jours :
    - 5 jours : lundi à jeudi 7h30-12h / 13h-16h30 ; vendredi 7h30-12h /
      13h-15h30 ;
    - 4 jours : lundi à mercredi 7h30-12h / 12h30-18h ; jeudi 7h30-12h /
      12h30-17h.
  - **du 21/09 au 18/10/2026** — alternance 5 jours (43 h) / 4 jours (35 h) :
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
| 2 | Page bureau « Relevés d'heures » : choix du mois et de l'ouvrier, PDF un par un ou tous (ZIP) + entrée `journalMaj.js` | en attente de François | **Arrêt** : nouvelle page, qui la voit | Mêmes PDF que la tâche 1, depuis l'appli | — |
| 3 | Saisie des horaires réels (arrivée, départ, pauses) dans le compte rendu de l'ouvrier, validation bureau | à faire | Migration additive (colonnes) ; arrêt si droits | Un compte rendu avec horaires enregistré et relu | — |
| 4 | Relevés : horaires réels quand ils existent, horaire de référence sinon, mention claire | à faire | Auto | Relevé mixte d'une semaine de test | — |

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
