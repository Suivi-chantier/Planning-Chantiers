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
| 1 | Module pur : calendrier des horaires collectifs (périodes + alternance 4j/5j), heures réelles par jour depuis les pointages, totaux semaine / mois, journées incomplètes signalées ; mise en page PDF individuelle mensuelle ; PDF d'octobre et novembre produits (hors appli) pour relecture par François | à faire | Auto (aucune page) | Totaux des PDF = totaux de la base, ouvrier par ouvrier | — |
| 2 | Page bureau « Relevés d'heures » : choix du mois et de l'ouvrier, PDF un par un ou tous (ZIP) + entrée `journalMaj.js` | à faire | **Arrêt** : nouvelle page, qui la voit | Mêmes PDF que la tâche 1, depuis l'appli | — |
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

## Comptes rendus
