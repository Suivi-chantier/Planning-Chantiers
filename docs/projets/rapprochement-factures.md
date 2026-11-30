# Projet : Rapprochement factures fournisseurs

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Source : cahier de François du 28/11/2026, recopié tel quel en annexe A. Les
sections de François ci-dessous en sont des extraits mot pour mot ; Claude ne
les modifie pas.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

> Quand on scanne une facture fournisseur dans **Rapprochement factures**, l'appli
> retrouve seule les BL déjà saisis, les passe en `facture`, et ne demande une
> action humaine que pour les vrais problèmes (BL manquant, écart de prix, frais à
> ventiler).

## Règles et invariants

Repris du cahier (annexe A) :
- « Le socle est bon » : moteur déterministe `rapprocherFacture()`, jamais de liaison automatique ambiguë, validation atomique SQL.
- Frais causés par une livraison → chantier du BL ; frais liés au compte ou à la facture → frais généraux (§6 cas 7).
- Un bon de commande / accusé de réception est un engagement, pas un coût réel ; ses BL le consomment, jamais de double comptage (§6 cas 5).
- Rexel : ne rien changer au montant de référence (« Sous total HT BL » imprimé) (§4 P2).
- Rapprochement flou des références chantier : proposer, ne jamais imposer (§4 P3).

_(À compléter par François si besoin.)_

## Hors périmètre

_(À compléter par François.)_ Le cahier classe « Import automatique des factures PDF depuis la boîte mail compta » en « Plus tard ».

## Description des étapes

Ordre du cahier : §4 par priorité (P1, puis P2, puis P3), et les cas du §6 (P1).

## Validation automatique

_(Vide : règle par défaut de `CLAUDE.md`.)_

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Fait cette nuit (27–28/11/2026), hors mode projet, à la demande de François :

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0.1 | Normalisation Rexel « CL-<agence>- » / « … / <agence> » (§4 P1, §6 cas 4.3) | en ligne | contrôles verts + tests | 960676175 : 6 faux écarts repris en « rapproche », facture validable | #294 |
| 0.2 | Statut d'un BL = montants seulement ; proposition choisie au même montant = confirmée (§6 cas 4.1–4.2) | en ligne | contrôles verts + migration testée en transaction annulée | plus de « Écart de montant » à 0,00 € | #294 |
| 0.3 | Connexions base saturées : vignettes PDF (§6 hors rapprochement) | en ligne | contrôles verts | cause trouvée (229 miniatures PDF par ouverture de la Saisie commande) | #294 |
| 0.4 | « Saisir ce BL depuis la facture » : lignes réelles, date, n° commande, référence client, chantier proposé (§4 P3) | en ligne | contrôles verts + tests | commande créée avec ses articles | #295, #296 |
| 0.5 | « Compléter avec le PDF du BL » / « depuis la facture », sans doublon | en ligne | idem | lignes remplacées dans la même commande | #295, #296 |
| 0.6 | PDF refusé par l'IA → relu en images ; refus affiché en clair | en ligne | contrôles verts | Partedis 9302114 lisible | #297 |
| 0.7 | Rattacher un BL saisi après la facture | en ligne | contrôles verts + tests | Wurth 4335906658 rattachée | #298 |
| 0.8 | Partedis : montant du BL = Total HT − frais de facturation (§4 P2) | en ligne | contrôles verts + reprise testée | 9302111 : 52,61 = 52,61, frais de port supprimés | #299 |
| 0.9 | BL sans prix (Wurth) : prix repris de la facture | en ligne | contrôles verts + tests | 8172372177 : 33,84 € | #300 |
| 0.10 | Frais de facture en frais généraux, pré-choix, États financiers (§6 cas 7.1, 7.3) | en ligne | accord de François (option B) | essai 9302111 + 4,20 € : validée, 0 coût chantier | #301, #302 |
| 0.11 | Autres noms de fournisseur (alias) ; Cromology = ZOLPAN (§4 P1 partiel) | en ligne | contrôles verts + tests | 28746368 rattachée à ZOLPAN | #303 |

Découpage du reste (proposition, à valider par François) :

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Fournisseur reconnu par n° de TVA : extraction `tva_fournisseur`, TVA des 4 fournisseurs, ordre TVA → alias → nom ; plus de création automatique de fournisseur (liste déroulante) (§4 P1) | en ligne | migration 20261128030653 (4 lignes, sauvegarde) + analyse-facture v13 | à confirmer par François sur les 9 factures du test | #305 |
| 2 | Rexel « Notre Réf » = n° de commande ; « Votre commande » = référence client ; n° de commande comparé à `numero_commande_fournisseur` et aux `doc_numero` de forme commande Rexel → appariement automatique si montant égal (§6 cas 1.1) | en ligne | contrôles verts + tests sur les 29 n° de 961106792 | 960676175 : 383912 apparié sans confirmation | #306 |
| 3 | Würth : n° de facture essayé contre les tickets ; `numero_livraison` extrait (§4 P1) | en ligne | contrôles verts + tests | 4336131218 trouvée si le ticket est en base | #307 |
| 4 | Frais affectés automatiquement par fournisseur (`regles_frais` : P.F.A., Frais facturation, FFVDF → frais généraux ; port → chantier du BL) (§6 cas 7.2) | en ligne | migration 20261130065011 (3 lignes, sauvegarde) | prochaine facture Rexel / Partedis / Zolpan : frais « Affecté automatiquement » (les 3 factures citées sont déjà validées) | #308 |
| 5 | `numero_normalise` rempli à l'enregistrement et utilisé au rapprochement (§4 P1) | en ligne | **arrêt** : recalcul de l'existant = reprise de données | partie A en ligne ; reprise simulée : 281 lignes, 29/29 sur 961106792, aucun appariement changé |#318 (partie A) ; #321 (reprise appliquée) |
| 6 | Accusé de réception reconnu au scan (`doc_type = accuse_reception`, n° → `numero_commande_fournisseur`) ; alerte « ressemble à une facture » (§6 cas 1.3, §4 P3) | en ligne | contrôles verts + migration additive 20261130065854 + analyse-commande v29 | tests : accusé 000925398 rangé en « BL à venir » (absent de la base, à confirmer au prochain vrai scan) | #309 |
| 7 | Reprise : commandes dont `doc_numero` est un n° de commande Rexel (4900-000917429, 4900-000915728…) ; n° Partedis 92xxxxx saisis comme BL ; double saisie Würth possible (ticket 4336038499 de 163,26 € à côté du BL 8171878885 déjà facturé) (§6 cas 1.4, §3) | en ligne | **arrêt** : reprise de données | simulée : 3 commandes, 5 lignes retirées, 4 réaffectées ; seul MONTILLERS STUDIO −163,26 € |#319 (fichier préparé) ; #321 (reprise appliquée) |
| 8 | Bons de commande consommés par leurs BL : proposition au scan, reliquat au rapprochement (§6 cas 5.1–5.3) | en ligne | contrôles verts + migration additive 20261130071442 | tests : reliquat 54,78 € proposé (4900-000915728 déjà traité en base le 28/11 ; à confirmer au prochain bon livré en plusieurs fois) | #310 |
| 9 | Coûts chantier : un bon de commande n'entre plus du tout dans le coût chantier (décision du 28/11/2026, §6 cas 5.4) | en ligne | **arrêt** : chiffres financiers, tableau avant / après | aucun double comptage | #323 |
| 10 | Reprise des bons de commande ouverts (§6 cas 5.5) — au 30/11 : 4 ouverts (Partedis 17832006, ZOLPAN 19510596 / 19622740 / 19666302) + 2 doublons possibles (Partedis 17832006 / BL 12038265 332,32 € ; Leroy Merlin 476145 / ticket 1105426002907, facturé) | en ligne | **arrêt** : reprise de données | simulée : 2 doublons retirés (Partedis 17832006, Leroy Merlin 476145) ; FOURMOND 001 −1 670,40 € / +2,35 pts (au-delà des seuils : doublon saisi TTC) |#320 (fichier préparé) ; #321 (reprise appliquée) |
| 11 | Commandes multi-BL : regroupement proposé via n° de commande (§6 cas 1.2) | en ligne | contrôles verts + tests ; fonction `valider_rapprochement_facture` modifiée (non SECURITY DEFINER, droits inchangés) | tests : 5 BL regroupés (MONTILLERS T3 absent de la base : seul le BL 385852 y est) | #311 |
| 11b | Ancien regroupement « par montant » (2–3 BL) : ne plus y proposer de bon de commande / accusé de réception (sinon facture refusée à la validation ; décision du 28/11 : jamais dans le coût) | en ligne | contrôles verts + tests | aucun bon de commande proposé en regroupement, ni en correspondance, ni au rattachement après facture | #312 |
| 12 | Consignes de lecture par fournisseur injectées dans le prompt (§4 P2) | en ligne | migration 20261130092619 (colonne neuve, 4 lignes remplies) + analyse-facture v16 | premier vrai scan : journal de la fonction « consignes=oui » | #315 |
| 13 | Lecture de la couche texte des PDF avant l'IA (Cromology ligne machine, Rexel, Partedis, Würth) avec contrôle Σ BL + frais = Total HT (§4 P2) | en ligne | contrôles verts + tests | 8/9 lues sans IA sur les vrais PDF (mesure dans la session) ; Cromology 28746368 à confirmer au prochain scan | #316 |
| 14 | Rexel factures comptant 4900681xx traitées en `par_livraison` (§6 cas 2) | en ligne | contrôles verts + migration 20261130105619 (1 ligne, sauvegarde) | 490068119 / 122 / 127 absentes de la base ; lues sans IA et reconnues dans la session (PDF boîte mail) ; « BL manquant » + « Saisir ce BL depuis la facture » proposés | #317 |
| 15 | Écran « BL en attente de facture » par fournisseur, avec ancienneté (§4 P3) | en ligne | contrôles verts ; nouvelle page = droits d'accès → **arrêt** | liste à jour, > 45 j signalés | #322 |

## Journal des décisions

- 28/11/2026 — Fichier créé à partir du cahier de François. Les tâches 0.1 à 0.11 ont été faites avant, hors mode projet, à sa demande.
- 28/11/2026 — Alias fournisseur rangés dans `fournisseurs.regles_numero.alias` (tâche 0.11) plutôt qu'une colonne `alias text[]` ; la tâche 1 pourra créer la colonne si François le préfère.
- 28/11/2026 — Frais généraux (option B choisie par François) : bloc d'information dans les États financiers, non ajouté au total mensuel saisi à la main (risque de double comptage).
- 28/11/2026 — Question posée à François (tâche 9) : un bon de commande ouvert compte-t-il dans le coût chantier pour sa partie non livrée, ou pas du tout ?
- 28/11/2026 — Réponse de François : « pas du tout dans le coût ». Un bon de commande (ou accusé de réception) n'entre jamais dans le coût chantier ; seuls ses BL / la facture y entrent. La tâche 9 passe de « en attente de François » à « à faire » (elle reste un arrêt obligatoire : chiffres financiers, tableau avant / après).
- 28/11/2026 — Tâche 3 : Partedis est aussi « par_livraison » en base ; pour ne pas changer son ordre de recherche, la règle « n° de facture d'abord » est propre à Würth (`regles_numero.numero_facture_d_abord`). Double saisie Würth possible repérée → ajoutée à la tâche 7 (reprise, arrêt).
- 28/11/2026 — François : « oui lance le projet ». Mode projet ouvert sur ce fichier ; découpage accepté. Ordre retenu : tâches sans arrêt d'abord (1, 2, 3, 4, 6, 8, 11, 12, 13, 14), puis celles qui demandent son accord (5, 7, 9, 10, 15), préparées jusqu'au point d'arrêt.
- 30/11/2026 — Tâche 4 : les 3 P.F.A. Rexel déjà imputées à des chantiers (29,70 € au total, factures validées) ne sont pas reprises : reprise de données → ajoutée à la tâche 7 (arrêt).
- 30/11/2026 — Réponse de François : « oui reprends les 3 P.F.A. en frais généraux ». Fait le jour même : migration `20261130065736_reprise_pfa_rexel_frais_generaux`, 3 frais réécrits + 3 coûts chantier supprimés (FOURMOND 001, FOURMOND 101, TOURBOUTON 102 : −9,90 € chacun), sauvegarde `sauvegarde_20261130_pfa_rexel` (6 lignes, policy présente), essai en transaction annulée avant. Ce point sort de la tâche 7.
- 30/11/2026 — Tâche 6 : les articles d'un accusé de réception ne sont pas gardés en lignes (aucun coût possible) ; la tâche 8 doit en tenir compte (consommation par les BL sur le montant de l'en-tête).
- 30/11/2026 — Tâche 8 : la base a été reprise le 28/11 (bon Rexel 4900-000915728 remplacé, lignes retirées ; 9 bons facturés directement). Il ne reste que 4 bons de commande ouverts → périmètre de la tâche 10 réduit, 2 doublons possibles ajoutés. La preuve de la tâche 8 sur 4900-000915728 n'est plus observable : démontrée par les tests.
- 30/11/2026 — Le titre « Comptes rendus » avait été effacé par erreur lors de la mise à jour de la tâche 4 ; rétabli. Les comptes rendus des tâches 2 et suivantes sont en fin de fichier, après l'annexe.
- 30/11/2026 — Tâche 11 : question du sous-agent (exclure aussi les bons de commande de l'ancien regroupement par montant) tranchée sans François : c'est l'application directe de sa décision du 28/11 (un bon de commande n'est jamais un document de coût) et ça évite une facture refusée à la validation → tâche 11b ajoutée, lancée avant la 12. MONTILLERS T3 : commande 4900-000922180 absente ; le BL 385852 (667,42 €) saisi seul ferait double emploi si la commande était saisie un jour en un seul achat → à surveiller en tâche 7.
- 30/11/2026 — Tâche 11b : exception gardée pour un document typé « bon de commande » qui porte exactement le n° du BL (c'est un BL mal typé) ; aucun cas en base aujourd'hui. À traiter avec la reprise des documents mal typés (tâche 7) si besoin.
- 30/11/2026 — Tâche 12 : consignes injectées seulement quand le fournisseur est connu avant la lecture (choix manuel, lecture d'un BL ciblé) ; bouton « Relire avec les consignes » après choix manuel uniquement. La tâche 13 rendra l'injection automatique (TVA lue dans la couche texte → `fournisseurId`), ce qui règle la question du sous-agent sur la relecture après reconnaissance automatique. Colonne `fournisseurs.consignes_ia` (octobre, vide, jamais utilisée) laissée en place : sa suppression serait une migration destructive, à proposer à François en fin de projet.
- 30/11/2026 — Deux demandes de fusion hors projet (Phasage, #313 et #314) sont arrivées sur main pendant la tâche 12 ; branche remise au niveau de main (conflit du journal des MAJ résolu en gardant la version de main, qui contient les deux entrées).
- 30/11/2026 — Tâche 13 arrêtée avant mise en ligne : l'envoi de la branche (`git push`) est refusé par la configuration (« fuite d'informations sensibles ») car les jeux de test contiennent le texte, anonymisé, de 15 vraies factures récupérées dans la boîte mail compta. Aucun contournement. Question posée à François : A) autoriser l'envoi des textes anonymisés (il doit permettre l'envoi lui-même), ou B) les remplacer par des factures inventées de même format (recommandé : la vérification sur les vraies factures reste faite une fois, dans la session). Code prêt en local (commit non poussé).

- 30/11/2026 — Réponse de François : « b ». Les textes de vraies factures sont retirés du code et de l'historique local non envoyé ; remplacés par des factures inventées de même format. La mesure sur les vraies factures (8/9) reste celle faite dans la session.

- 30/11/2026 — Tâche 14 : série reconnue « 4900 + 5 chiffres » (plus large que 4900681xx, pour suivre les numéros suivants) — choix retenu sans François : les mensuelles commencent par 96 / 99, aucune n'est touchée, et le réglage est modifiable. Questions du sous-agent gardées pour le point d'arrêt final : (1) saisir l'accusé 4900-000925398 (consommé par 490068122 + 490068127, 1 727,14 €) ou s'en tenir aux deux BL ; (2) une facture comptant reste « à payer à 30 j fin de mois » dans l'encours fournisseurs → proposer une tâche 16 ; (3) avoir Rexel 490068128 (978,26 €, 18/11) dans la boîte compta, absent de la base.
- 30/11/2026 — Tâches sans arrêt terminées (1–4, 6, 8, 11, 11b, 12, 13, 14). Suite : préparation des tâches à arrêt (5, 7, 9, 10, 15) jusqu'au point d'arrêt, puis une seule série de questions à François.

- 30/11/2026 — Tâche 5 : partie A en ligne ; reprise de l'existant préparée (générateur `docs/projets/rapprochement-factures-reprises/tache5-numero-normalise.mjs`, SQL figé régénéré au moment d'appliquer), simulée, non appliquée → question à François au point d'arrêt. Ordre des tâches à arrêt revu : 7, 10, 15 puis 9 en dernier (la 9 modifie le calcul des coûts : sa demande de fusion restera ouverte, non fusionnée, en attente de François, pour ne pas bloquer la branche des autres).

- 30/11/2026 — Tâche 7 préparée (fichier `docs/projets/rapprochement-factures-reprises/tache7-documents-mal-saisis.sql`, simulé, non appliqué). Partedis 9246803 / 9246807 (n° de facture saisis comme BL) laissés tels quels dans la proposition : la tâche 3 les retrouvera par n° de facture. Cas repérés hors périmètre, à signaler à François : ZOLPAN 28516525 (n° de facture Cromology saisi comme BL), ZOLPAN 19263276 / 19265201 (forme n° de commande), Würth 8160280974 / 8160735781 (même article, même montant, 1 min 30 d'écart, n° de BL distincts : probablement deux achats).

- 30/11/2026 — Tâche 10 préparée (`docs/projets/rapprochement-factures-reprises/tache10-bons-de-commande.sql`, simulé, non appliqué). **Découverte qui touche la tâche 9** : 8 bons de commande cochés « payé » n'ont aucun autre document et sont la seule trace d'achats réels (5 176,84 € : fenetre24, Le Joly, Gefradis, Chausson, Loxam, Avosdim, Amazon, Sider). Appliquer « un bon n'entre jamais dans le coût » à la lettre les ferait disparaître du coût. Tâche 9 mise en attente de François (question 9 ci-dessous) avant tout développement.
- 30/11/2026 — Tâche 15 : l'écran est une nouvelle page (droits d'accès = arrêt). Aujourd'hui « Rapprochement factures » n'est donné qu'à admin (liste en base ; admin le reçoit aussi par auto-grant). Question posée sur qui doit voir le nouvel écran, avant de le construire.
- 30/11/2026 — **Point d'arrêt : questions posées à François** (réponse en une phrase chacune) :
  1. Tâche 5 — remplir le n° normalisé des 281 achats déjà saisis (simulé : 29/29, aucun rapprochement changé) ?
  2. Tâche 7 — Rexel 4900-000917429 devient le BL 383912 (n° de commande gardé à part), bon 4900-000915728 rangé en n° de commande ?
  3. Tâche 7 — doublon Würth (ticket 4336038499 = BL 8171878885) : retirer le ticket ; répartition A (celle du ticket, 5 chantiers) ou B (tout sur MONTILLERS STUDIO) ?
  4. Tâche 7 — Partedis 9246803 / 9246807 : les laisser tels quels ?
  5. Tâche 10 — Partedis bon 17832006 retiré, BL 12038265 gardé (TOM & CAMILLE R+2 −327,44 €) ?
  6. Tâche 10 — Leroy Merlin bon 476145 (saisi TTC) retiré, ticket 1105426002907 à 1 560,75 € HT gardé (FOURMOND 001 −1 670,40 €, FOURMOND 102 −202,50 €) ?
  7. Tâche 10 — Zolpan 19510596 (2 187,90 €, dépôt), 19622740, 19666302 (bâches Fourmond, 127,55 €) : livrées (réclamer les BL) ou annulées ?
  8. Tâche 9 — les 8 bons « payé » sans autre document (5 176,84 €) : vrais achats à garder dans le coût (traités comme des tickets) ? Recommandation : oui ; la règle « jamais dans le coût » ne viserait alors que les bons dont un BL / ticket / facture existe ou est attendu.
  9. Tâche 15 — l'écran « BL en attente de facture » : visible pour admin seulement (comme Rapprochement factures), ou aussi pour d'autres rôles ?
  10. Hors projet (tâche 14) — saisir l'accusé Rexel 4900-000925398 ; l'avoir Rexel 490068128 (978,26 €) ; une facture comptant reste « à payer à 30 j » dans l'encours : ajouter une tâche ?

- 30/11/2026 — **Réponses de François** : « 1 oui, 2 oui, 3 A, 4 oui, 5 oui, 6 oui, 7 Oui il faut rentrer les BL, 8 oui les garder comme tickets pour garder le cout, 9 seulement admin pour l'instant, 10. je m'en occuperai moi meme plus tard ».
  - Reprises 5, 7 (option A, Partedis 9246803 / 9246807 laissés) et 10 (Partedis 17832006, Leroy Merlin 476145) : à appliquer.
  - Zolpan 19510596 / 19622740 / 19666302 : livrées ; François saisira les BL (la tâche 8 proposera « Ce BL livre la commande X »). Bons laissés ouverts.
  - 8 bons « payé » sans autre document (5 176,84 €) : retypés en ticket (reprise, accord donné par la réponse 8) pour rester dans le coût. La tâche 9 applique ensuite la règle sans exception : un bon de commande / accusé n'entre jamais dans le coût.
  - Tâche 15 : écran visible pour admin seulement.
  - Point 10 (accusé 4900-000925398, avoir 490068128, encours des factures comptant) : François s'en occupe lui-même, hors projet.
  - Ordre : reprises (5, 7, 10, retypage des 8 bons), puis 15, puis 9. Pour la 9 : tant que les BL Zolpan ne sont pas saisis, retirer les 3 bons Zolpan du coût fera varier DÉPOT de −2 187,90 € (au-delà du seuil de 500 €) ; si c'est encore le cas au moment de la tâche 9, tableau présenté à François avant fusion.

- 30/11/2026 — Reprises appliquées (PR #321, migrations 20261130122944, 20261130123834, 20261130124011, 20261130124926) : tâche 5 (281 achats, sauvegarde `sauvegarde_20261130_commandes_numero_normalise`), tâche 7 option A (12 lignes, `sauvegarde_20261130_tache7_documents`), tâche 10 (13 lignes, `sauvegarde_20261130_tache10_bons_commande`), 9 bons payés → tickets (9 lignes, `sauvegarde_20261130_bons_payes_tickets`). Comptes conformes aux prévisions ; vérifié par la session principale (migrations enregistrées, sauvegardes et policies présentes). Marge du STUDIO MONTILLERS +15,57 pts (+63,67 € seulement, chantier à 409 € produit) : variation en points au-delà de 2 pts mais montant approuvé (doublon Würth −163,26 €) — signalé à François. Suite : tâche 15 puis tâche 9.
- 30/11/2026 — Tâche 15 en ligne (PR #322, commit 5cde8ce) : page « BL en attente de facture », admin seulement (liste par défaut admin + auto-grant ; aucun autre rôle en base ni par défaut, vérifié). Découverte : 225 des 307 documents en attente sont d'anciennes saisies sans date (reprises de l'ancien outil), 104 sans montant — affichées « date inconnue », décision (annuler / compléter) laissée à François hors projet. Lancement de la tâche 9.
- 30/11/2026 — Tâche 9 : PR #323 prête (contrôles verts), NON fusionnée : DÉPOT −2 187,90 € de matériaux (bon Zolpan 19510596 ouvert, BL non saisi), au-delà du seuil de 500 €. FOURMOND 001/101/102 −24,99 / −51,28 / −51,28 € (bons Zolpan 19622740 et 19666302). Aucun autre chantier ne bouge ; marge à terminaison inchangée (le bon remonte dans le reste à commander). Question posée à François : fusionner maintenant, ou attendre la saisie des BL Zolpan (alors plus aucun écart).
- 30/11/2026 — Réponse de François : « oui mets en ligne maintenant » (tâche 9, DÉPOT −2 187,90 € en attendant la saisie des BL Zolpan). PR #323 fusionnée (commit 136e34f), contrôles verts. Toutes les tâches sont en ligne : fin de projet.

## Comptes rendus

### Tâche 1 — Fournisseur reconnu par n° de TVA (en ligne le 28/11/2026, #305)
- Base : colonne `fournisseurs.tva_intracom` (unique), TVA des 4 fournisseurs principaux ; autres noms complétés dans `regles_numero.alias` (REXEL France ; Würth France, WURTH PROXI SHOP ; CROMOLOGY, CROMOLOGY DISTRIBUTION, TOLLENS). Migration `20261128030653`, 4 lignes sur 27, sauvegarde `sauvegarde_20261128_fournisseurs_tva_alias` (4 lignes, policy `profero_collaborateurs_seulement`), essayée d'abord en transaction annulée.
- analyse-facture v13 : extrait `tva_fournisseur` (jamais notre n° FR52921024584).
- Écran : reconnaissance TVA → autres noms → nom ; liste déroulante des fournisseurs ; plus aucune création automatique (bouton « Créer le fournisseur » volontaire) ; enregistrement bloqué sans fournisseur.
- Contrôles : 23/23 verts ; tests `fournisseursNoms` 6/6 (données fictives) ; `verif-analyse-facture` 15/15.
- Pas de chiffre financier touché.
- À vérifier par François : les 9 factures du test reconnues sans saisie (Zolpan 28746368 → « ZOLPAN, reconnu par son n° de TVA »).

---

## Annexe A — Cahier de François du 28/11/2026 (recopié tel quel)

> Objectif : quand on scanne une facture fournisseur dans **Rapprochement factures**, l'appli retrouve seule les BL déjà saisis, les passe en `facture`, et ne demande une action humaine que pour les vrais problèmes (BL manquant, écart de prix, frais à ventiler).
>
> Ce cahier part de l'existant (`RapprochementFactures.jsx`, `rapprochementFactures.mjs`, Edge Function `analyse-facture`) et d'un **test réel** : 9 factures d'octobre 2026 (Rexel, Partedis ×6, Würth, Cromology/Zolpan) confrontées à la table `commandes`.
>
> **Mise à jour 28/11/2026** : retours du test utilisateur dans l'appli (factures Rexel de septembre/octobre) et comparaison extranet Rexel ↔ boîte compta ↔ appli → voir **§6** (cas à traiter, à compléter au fil des tests).

### 1. Ce qui existe déjà (à garder)

- Scan multi-pages → Edge Function `analyse-facture` (Claude) → JSON `{fournisseur, numero, montant_ht, bls[], frais[]}`.
- Moteur déterministe `rapprocherFacture()` : par n° de BL, puis n° de commande, puis n° de facture ; propositions par montant (±3 j) et regroupements de 2–3 BL ; jamais de liaison automatique ambiguë.
- `fournisseurs.regles_numero`, `tolerance_ht`, `type_facturation` (`recapitulative` / `par_livraison`).
- Validation atomique SQL qui passe les `commandes` en `statut_facturation = 'facture'` + `facture_id`.
- Gestion écarts, frais à affecter à un chantier, avoirs.

**Le socle est bon. Le problème est la reconnaissance : sur les 4 fournisseurs principaux, 3 ne seraient pas (ou mal) reconnus aujourd'hui.**

### 2. Résultat du test sur les vraies factures

| Fournisseur | Facture | BL sur facture | Reconnus auto aujourd'hui | Problème |
|---|---|---|---|---|
| Rexel | 961106792 (31/10, 9 p., 6 619,44 € HT) | 29 | 19 | 8 BL « CL-… » présents en base mais **non reconnus par numéro** (bug de normalisation) ; 2 BL absents de la base |
| Partedis | 9302109 → 9302114 (6 factures) | 1 par facture | numéro OK | **Écart systématique** : le BL saisi = Total HT facture, l'IA compare au SOUS-TOTAL |
| Würth | 4336131218 (29/10, 61,08 € HT) | 1 | 0 | La clé Würth est le **n° de facture = n° de ticket comptoir**, le moteur ne l'essaie jamais |
| Cromology (Zolpan) | 28746368 (31/10, 200,29 € HT) | 1 | 0 | Le nom imprimé est « CROMOLOGY DISTRIBUTION » → **pas reconnu comme ZOLPAN**, l'appli crée un nouveau fournisseur |

BL Rexel absents de la base (à saisir, référence client imprimée sur la facture) :
- `CL-4900-619451058-01` — 23/10 — 1 200,75 € HT — « FOURMOND Chantier n° TLV »
- `CL-4903-619509012-01` — 16/10 — 21,40 € HT — « TROTTIER »

Contrôle Rexel : Σ sous-totaux BL = 6 609,54 € ; total HT = 6 619,44 € → 9,90 € de frais en pied de facture.

### 3. Fiche « comment lire » par fournisseur

#### REXEL — facture récapitulative mensuelle (+ factures comptant à l'unité)
- En-tête : `FACTURE 961106792`, date, n° client `6477761`, échéance, LCR. TVA fournisseur **FR26309304616**.
- Corps : blocs répétés
  - `Votre commande FOURMOND [Chantier n° TLV]` ← **référence chantier saisie au comptoir**
  - `Notre Réf: 4900000917429 du 22/09/2026` ← **n° de commande Rexel** (agence 4900 + n° de commande sur 9 chiffres = `4900-000917429` sur l'extranet et sur l'accusé de réception)
  - `Notre BL n° 000384456 expédié le 02/10/2026`
  - `Agence: REXEL ANGERS` / `REXEL ANGERS BEAUCOUZE`
  - lignes (`0010 REF prix_brut remise prix_net qté U total code_tva`), lignes DEEE sans n° de ligne (à garder dans le BL)
  - `Sous Total HT BL n° 000384456 116,71` ← **montant de référence du BL**
- Deux formats de n° de BL : `000384456` (agence 4900) / `000147645` (agence 4903) **et** `CL-4900-619454142-01` (commandes web / plateforme, suffixe `-01`, `-02` = livraisons partielles d'une même commande).
- **Une commande peut avoir plusieurs BL** (ex. commande `4900-000922180` MONTILLERS T3 → BL `619566072-01/-02/-03`, `960608109-01`, `385852`).
- Le « PORT/BON DE LIV. » est **dans** le sous-total du BL (déjà dans le montant saisi).
- Pied : base / DEEE / total HT / frais / TVA / TTC sur la dernière page.
- En base, les BL sont saisis `384456 / 4900` et `619454142-01 / 4900`.
- **Factures comptant à l'unité** (série `4900681xx`, vues en novembre) : 1 facture = 1 BL, mention « Paiement au comptant. Tient lieu de bon de livraison », même structure de bloc. À traiter comme `par_livraison`.
- **Accusé de réception de commande** (`ACCUSE DE RECEPTION N° 000925398`, PDF `EMP_000925398_4900.PDF`) : ce n'est **pas** un BL. Son numéro est le n° de commande.

#### PARTEDIS — 1 facture = 1 livraison
- En-tête : `Facture 9302110 / 571678 du 31.10.2026` (571678 = notre n° client, pas un n° de BL). TVA **FR57467200515**.
- Ligne BL : `Cde No 18046692 Livraison No 12196097 du 16.10.26 V/ref client : KATELINE`
  - n° BL = `Livraison No`, n° commande = `Cde No`, **référence chantier** = `V/ref client`.
- Lignes + « éco-contribution PMCB » (à garder dans le BL).
- Pied : `SOUS-TOTAL` articles, puis cases Part. frais port / Frais facturation / Energ. / Eco Taxe, puis `TOTAL HORS TAXE`.
- **Constat clé** : dans 5 cas sur 6, le montant du BL saisi en base = `TOTAL HORS TAXE` de la facture (le BL Partedis est valorisé avec énergie/port). Seuls les « Frais facturation » (ex. 4,20 €) n'y sont pas.
- En base, BL saisis `12196097/ 571678` → règle `retirerClient` OK.
- ⚠️ Des lignes `9246803/571678`, `9246807/571678` en base sont des **n° de facture** saisis comme BL (format 92xxxxx) → à nettoyer.
- Partedis envoie aussi **chaque bon d'emporte par mail** à comptabilite@ (« Votre bon », PDF `EMPORTE_<n°BL>_….PDF`, `BON D'EMPORTE12353857/ 571678`, `Réf client : Kateline`).

#### WÜRTH — achat comptoir Proxi Shop, 1 facture par passage
- En-tête : `N° de facture 4336131218`, `N° client 1071124672`. TVA **FR57668502966**.
- `Commande 2283584033`, `Votre n° de cde STOCK`, `Livraison/Date 8173115263/ 29.10.2026`.
- **Le ticket comptoir porte le même n° que la facture (4336…)** : c'est ce n° qui est saisi en base (`doc_type = ticket`). Parfois c'est le bon de livraison `81…` qui est scanné.
- Montant : `Montant net 61,08` (HT).

#### CROMOLOGY DISTRIBUTION (= ZOLPAN / TOLLENS)
- Nom imprimé : « CROMOLOGY DISTRIBUTION CENTRE OUEST ». TVA **FR28306289307**.
- **Ligne machine en tête de PDF** (couche texte) : `#Facture#28746368#31-10-2026#17037178#00100-RCO#30-11-2026#1#200.29#40.06#240.35#EUR#` → n°, date, code client, échéance, HT, TVA, TTC lisibles sans IA.
- Ligne BL : `N° BL : 15805160 - Expédié le 19/10/2026 (ZANS - ANGERS) - N° Cde : 19879680 du 19/10/2026` puis `Réf. de cde client : MONTILLERS`.
- Lignes articles, puis `FFVDF FRAIS DE FACTURATION AFFAIRE VDF 1,34` → **frais**, pas article.
- Pas de sous-total par BL : somme des montants de ligne du BL (168,95 + 30,00 = 198,95 = montant en base ✔).

### 4. Corrections à faire (par priorité)

#### P1 — Identifier le fournisseur par n° de TVA, puis par alias
1. Ajouter à `fournisseurs` : `tva_intracom text`, `alias text[]`.
2. Renseigner :
   - REXEL : `FR26309304616`, alias `{REXEL France}`
   - Partedis : `FR57467200515`
   - WURTH : `FR57668502966`, alias `{Würth France, WURTH PROXI SHOP}`
   - ZOLPAN : `FR28306289307`, alias `{CROMOLOGY, CROMOLOGY DISTRIBUTION, TOLLENS}`
3. Prompt `analyse-facture` : extraire `tva_fournisseur` (le n° TVA **du fournisseur**, pas le nôtre `FR52921024584`).
4. Ordre de reconnaissance : TVA exacte → alias → `matchFournisseur` actuel. **Ne plus créer de fournisseur automatiquement** depuis une facture : proposer une liste déroulante.

#### P1 — Bug normalisation Rexel « CL- »
`normaliserNumero("619454142-01 / 4900", {retirerAgence:true})` renvoie `619454142-01/4900` alors que la facture donne `619454142-01` → pas d'appariement.
- Corriger la regex `retirerAgence` : accepter tirets/lettres avant `/agence` (ex. `/^[\w-]+\/\d{4}$/`).
- Gérer aussi la forme `4900-000917429` (agence en préfixe) vue en base — **attention : cette forme est un n° de commande, pas un n° de BL (voir §6, cas 1)**.
- Mieux : la colonne `commandes.numero_normalise` (+ index) existe déjà (migration `20261015_rapprochement_factures_v2.sql`) mais n'est remplie ni utilisée nulle part : la calculer à l'enregistrement du BL avec les règles du fournisseur, la recalculer pour l'existant, et rapprocher dessus. Tests unitaires avec les 29 n° de la facture Rexel 961106792.

#### P1 — Würth : essayer le n° de facture contre les tickets
- Dans `matchBls`, passer `facture_numero: p.numero` sur chaque livraison (le moteur sait déjà l'utiliser en 3e recours) — ou, pour `type_facturation = par_livraison`, essayer le n° de facture **en premier**.
- Extraire aussi `numero_livraison` (8173115263) et `commande_numero` (2283584033) : les trois clés sont comparées à `doc_numero` et `numero_commande_fournisseur`.

#### P2 — Partedis : comparer au bon montant
- Nouvelle règle fournisseur `montant_bl: "total_ht_facture"` (Partedis) vs `"sous_total_bl"` (défaut).
- Si une facture `par_livraison` ne contient qu'un BL : comparer le BL au **Total HT facture moins les frais de facturation** ; énergie/port/éco-taxe restent dans le BL.
- Les « Frais facturation » restent en `frais` et vont en **frais généraux** (règle §6 cas 7), pas sur le chantier du BL.

#### P2 — Consignes IA par fournisseur
- Ajouter `fournisseurs.consignes_lecture text` (le contenu des fiches §3) et l'injecter dans le prompt quand le fournisseur est pré-identifié (TVA lue dans la couche texte, ou choix manuel).
- Champs supplémentaires par BL : `reference_client` (« FOURMOND Chantier n° TLV », « KATELINE », « MONTILLERS »), `numero_livraison`, `commande_numero`.

#### P2 — Lire la couche texte des PDF avant l'IA
Les factures reçues par mail sont des PDF texte (Rexel est « envoi dématérialisé »). Pour Rexel, Partedis, Würth, Cromology, un parseur déterministe (regex sur le texte du PDF) donne n° BL, sous-totaux et totaux **sans erreur et sans coût IA**. L'IA reste le repli pour les photos ou un fournisseur inconnu.
- Contrôle de cohérence obligatoire : Σ BL + frais = Total HT (sinon → IA ou revue).

#### P3 — BL manquant : pré-remplir le chantier
Quand un BL de la facture n'existe pas en base, utiliser `reference_client` pour proposer le chantier (rapprochement flou sur nom de chantier / client : « KATHLEEN », « FOURMOND », « TROTTIER »…) au lieu de créer une commande avec `chantier_id = null`. Créer les lignes à partir des lignes de la facture (désignation, qté, montant) → le coût arrive directement sur le bon chantier.
- Les références saisies au comptoir sont très variables pour un même chantier : `MONTILLER` / `MONTILLERS` / `MONTILLIERS` / `MONTILLERS T3`, `KATELEEN` / `KATHLEEN` / `Kateline` / `KATHELEEN`, `FOURMOND` / `FOURMONT` / `FOURMOND GAINE`, `TOURBOUTON` / `TOUR BOUTON`. Le rapprochement flou doit tolérer fautes, espaces et suffixes ; proposer, ne jamais imposer.

#### P3 — Côté scan BL (amont)
- Capturer `numero_commande_fournisseur` et `reference_client` dès le scan du BL.
- Alerte si le document scanné ressemble à une facture (ex. Partedis `93xxxxx / 571678`).
- Alerte si le document scanné est un **accusé de réception de commande** (voir §6, cas 1).

#### P3 — Suivi des BL non facturés
Écran « BL en attente de facture » par fournisseur, avec ancienneté. Exemples actuels : 7 lignes Zolpan issues de la migration sans n° ni date ; BL Würth de juillet ; Rexel du 22–24/09 non vus sur la facture d'octobre. Au-delà de 45 jours → à réclamer au fournisseur ou à annuler.

#### Plus tard
Import automatique des factures PDF depuis la boîte mail compta (pièce jointe → rapprochement pré-calculé → il ne reste qu'à valider).

### 5. Critères d'acceptation (avec les 9 factures du test)
- Rexel 961106792 : fournisseur reconnu par TVA ; 27 BL rapprochés automatiquement (19 numérotés + 8 « CL- ») ; 2 BL signalés manquants avec chantier proposé (FOURMOND/TLV, TROTTIER) ; 9,90 € de P.F.A. affectés automatiquement aux frais généraux ; Σ = 6 619,44 €.
- Partedis 9302110–9302114 : rapprochés sans écart ; 9302109 : BL rapproché + 4,20 € de frais de facturation affectés automatiquement aux frais généraux.
- Würth 4336131218 : trouvé via n° de facture si le ticket 4336131218 est en base, sinon signalé manquant (pas d'écart fantôme).
- Cromology 28746368 : rattachée à ZOLPAN (pas de nouveau fournisseur) ; BL 15805160 rapproché (198,95 €) ; FFVDF 1,34 € en frais → frais généraux.
- Rexel 961106792 — **testé le 28/11/2026 dans l'appli : conforme** (27 BL appariés, 2 manquants `CL-4900-619451058-01` et `CL-4903-619509012-01`, P.F.A. 9,90 €, écart 0,00 €).
- Rexel 960676175 (septembre) : BL `000383912` (33,66 €) rapproché **automatiquement** avec la commande saisie `4900-000917429` via « Notre Réf » (voir §6, cas 1).

### 6. Retours du test utilisateur — cas à traiter (journal, à compléter)

> Test lancé le 27–28/11/2026 dans l'appli sur les factures Rexel de septembre (960676175) et octobre (961106792). Chaque nouveau cas rencontré est ajouté ici avant d'être corrigé.

#### Cas 1 — Un accusé de réception de commande saisi à la place du BL (P1)
**Constat.** Facture Rexel 960676175 : `BL n° 000383912 — 33,66 € HT` ressort en **« BL manquant »** ; l'appli propose `4900-000917429 — 33,66 € HT (montant)`.
Ce n'est pas Rexel qui imprime un mauvais n° : `4900-000917429` est le **n° de commande** (accusé de réception transféré par mail le 22/09), saisi en base comme `doc_numero`. Le bloc facture contient les deux :
```
Votre commande : TOUR BOUTON
Notre Réf: 4900000917429 du 22/09/2026
Notre BL n° 000383912 expédié le 22/09/2026
Sous total HT BL 000383912 ........ 33,66
```
La proposition par montant est juste, mais elle demande une confirmation manuelle qui ne devrait pas être nécessaire.

**Corrections.**
1. **Rapprochement :** extraire `Notre Réf` de chaque bloc BL Rexel → `commande_numero` normalisé (`4900000917429` → agence `4900` + commande `917429`). Comparer ce n° :
   - à `commandes.numero_commande_fournisseur`,
   - **et** à `commandes.doc_numero` quand celui-ci a la forme d'un n° de commande Rexel (`^\d{4}-0009\d{5}$` ou `^0009\d{5}$`).
   Égalité n° de commande + montant égal (± tolérance) → **appariement automatique** (badge « Apparié via n° de commande »). Égalité n° de commande mais montant différent → proposition, comme aujourd'hui.
   - ⚠️ Constaté sur 961106792 : l'IA range aujourd'hui « Votre commande » (FOURMOND, KATHLEEN…) dans `commande_numero`. C'est la **référence client** (→ `reference_client`), pas le n° de commande fournisseur ; le vrai n° de commande est « Notre Réf ». À corriger dans le prompt `analyse-facture` / le parseur, sinon l'appariement « via n° de commande » compare des noms de chantier.
2. **Commandes multi-BL :** si une commande saisie par son n° de commande correspond à **plusieurs** BL de la facture, proposer le regroupement (somme des BL = montant saisi) au lieu de « BL manquant » sur chacun.
3. **Au scan (amont) :** reconnaître un accusé de réception (`ACCUSE DE RECEPTION N°`, `Nous accusons réception de votre commande`, PDF `EMP_…`) :
   - ranger le n° dans `numero_commande_fournisseur`, laisser `doc_numero` vide ;
   - `doc_type = 'accuse_reception'`, statut « BL à venir » ;
   - quand le BL ou la facture arrive avec le même n° de commande, compléter la même commande (pas de doublon).
4. **Reprise de l'existant :** lister les `commandes` dont `doc_numero` a la forme d'un n° de commande Rexel et les basculer (n° → `numero_commande_fournisseur`). Au moins : `4900-000917429` (TOUR BOUTON, 33,66 €, = BL 383912) et `4900-000915728` (CHALONNE — commande qui a **2 BL** chez Rexel : `383448` 423,67 € et `619391060-01` 54,78 € → vérifier lequel la ligne représente).

#### Cas 2 — Factures Rexel comptant à l'unité (série 4900681xx)
**Constat.** En novembre, Rexel émet des factures à l'unité, le lendemain de l'achat (`490068119`, `490068122`, `490068127`), « Paiement au comptant. Tient lieu de bon de livraison ». Même structure de bloc que la facture mensuelle (`Votre commande`, `Notre Réf`, `Notre BL n°`, `Sous total HT BL`).
**À faire.** Les traiter comme `par_livraison` (1 facture = 1 BL), avec la même lecture que la mensuelle. Elles serviront aussi de source pour créer le BL s'il manque (cas fréquent : aucun BL papier n'est remis).

#### Cas 3 — BL connus de Rexel mais absents de l'appli (pour mémoire)
Comparaison extranet Rexel (page « Bons de livraison ») ↔ boîte compta ↔ appli au 28/11/2026, sur 53 BL lus : **19 BL absents de l'appli (~5 700 € HT)**, + `CL-4900-619621425-01` (MONTILLER, 1 394,20 €, facture 490068127). Les BL « Retiré » de novembre n'apparaissent dans aucun mail avant la facture mensuelle. Deux BL « Facturé » (`619566072-01` 1 542,11 € et `619566066-01` 32,45 €) n'ont pas de facture dans la boîte compta → à vérifier dans « Mes factures » sur rexel.fr.
Ces cas sont le jeu de test du flux **« BL manquant → création avec chantier proposé »** (§4 P3) à la réception de la facture mensuelle de novembre.

#### Cas 4 — « Écart de montant » affiché alors que les montants sont identiques (P1)
**Constat.** Facture Rexel 960676175 : `000383912` (33,66 = 33,66), `CL-4900-619330811-02` (182,83 = 182,83), `CL-4900-619348240-01`, `CL-4900-619366870-01`, `CL-4900-619380824-01`, `CL-4900-619429149-01` → badge orange **« Écart de montant »** alors que facture = commande au centime.

**Cause (code).** Dans `RapprochementFactures.jsx` :
- `blStatut()` renvoie `"ecart"` **dès que** `mode_rapprochement` vaut `montant`, `numero_ambigu` ou `regroupement`, sans regarder les montants ;
- le choix d'une proposition dans la liste déroulante force aussi `statut: "ecart"`.
Le statut « ecart » sert donc à deux choses différentes : « montants différents » et « appariement à confirmer ». Le libellé affiché est toujours « Écart de montant » → trompeur, et la validation « Valider les correspondances conformes » reste bloquée.

Pourquoi ces BL passent par une proposition : les « CL- » à cause du bug de normalisation (§4 P1 : `619330811-02 / 4900` ≠ `CL-4900-619330811-02`), et `383912` parce que la commande est saisie avec son n° de commande (cas 1).

**Corrections.**
1. Séparer deux statuts : `ecart` (montants différents au-delà de la tolérance) et `a_confirmer` (appariement trouvé autrement que par n° exact, montants égaux). Libellés : « Écart de montant » / « À confirmer — même montant ».
2. Quand l'utilisateur **choisit** une proposition dont le montant est égal (± tolérance), le statut devient `rapproche` (le choix humain vaut confirmation). Garder `mode_rapprochement` (`montant`, `commande`…) pour la traçabilité.
3. Corriger la normalisation « CL- » (§4 P1) et la lecture de « Notre Réf » (cas 1) : ces BL doivent être appariés par numéro, sans proposition.
4. Critère d'acceptation : sur 960676175, plus aucun badge « Écart de montant » quand facture = commande ; les 5 BL « CL- » en « Apparié » directement.

#### Cas 5 — Bon de commande + BL saisis tous les deux → coût compté deux fois ; reliquat de livraison (P1)
**Constat.** Commande Rexel `4900-000915728` (CHALONNE, 14/09/2026) :
- en base, **deux** documents : le **bon de commande** `4900-000915728` (`doc_type = bon_commande`, 478,45 €, 7 lignes, saisi par Loris le 16/09) **et** le **BL** `383448 / 4900` (423,67 €, saisi par François le 16/10) ;
- chez Rexel, la commande a été livrée en **deux BL** le même jour : `383448` (423,67 €, comptoir — le BL indique « quantité commandée 3 / livrée 2 / reste à livrer 1 » sur BIZ301612 et BIZ301613) puis le **reliquat** `CL-4900-619391060-01` (54,78 € = 1 × 33,45 + 1 × 21,33).
- 478,45 = 423,67 + 54,78 : le bon de commande couvre les deux BL. Résultat : **423,67 € comptés deux fois** sur le chantier, et le reliquat ressort « BL manquant » (le bon de commande n'est pas proposé car son montant ≠ 54,78).

**Ampleur.** 13 documents `bon_commande` depuis juillet sont toujours `en_attente_facture` et **aucun** n'a `remplace_par_id` (Partedis, fenetre24, Loxam, Zolpan ×3, Chausson, Amazon ×2, Avosdim, Rexel, Sider, Gefradis — ~6 900 € HT). À contrôler un par un : risque de double comptage dès qu'un BL du même achat a aussi été saisi.

**Règle métier à implémenter.** Un bon de commande / accusé de réception est un **engagement**, pas un coût réel. Quand les BL (ou la facture) de cette commande arrivent, ils **consomment** le bon de commande :
1. Au scan d'un BL : chercher un `bon_commande` ouvert du même fournisseur avec le même n° de commande (ex. BL Rexel : `Commande N° 000915728 / 4900`) ou les mêmes articles ; proposer « Ce BL livre la commande X ».
2. Livraison partielle : le bon de commande garde le **reste à livrer** (lignes commandées − lignes livrées) ; dès qu'il est soldé, `remplace_par_id` / statut `solde` → il sort des coûts chantier et du rapprochement.
3. Au rapprochement : un BL de facture qui correspond au **reste** d'un bon de commande ouvert (même n° de commande dans « Notre Réf », montant = reste) → proposition « reliquat de la commande X ».
4. Coûts chantier : ne compter un `bon_commande` que pour sa partie non encore livrée (ou pas du tout, selon le choix métier) — jamais en plus de ses BL.
5. Reprise : traiter les 13 bons de commande ouverts ; pour `4900-000915728` → le transformer en BL `CL-4900-619391060-01` (54,78 €, 2 lignes) ou le marquer remplacé par `383448` + créer le reliquat.

#### Cas 7 — Frais de facture : chantier ou frais généraux ? (P1)
**Constat.** Facture Rexel 960676175 : ligne « P.F.A. — 9,90 € HT » (participation forfaitaire aux frais, mensuelle). L'écran impose « Affectation manuelle à un chantier présent dans les achats » + motif de 12 caractères : on finit par l'affecter arbitrairement au plus gros chantier, ce qui fausse son coût.

**Règle métier retenue.**
- Frais **causés par une livraison** (port, livraison chantier, emballage, éco-participation sur une livraison) → **chantier du BL** concerné. Chez Rexel ils sont déjà inclus dans le sous-total du BL.
- Frais **liés au compte ou à la facture** (P.F.A. Rexel, « Frais facturation » Partedis, `FFVDF` Zolpan, frais de relance, pénalités, escompte) → **frais généraux**. Ils sont couverts par le coefficient de frais généraux des chiffrages, pas par le coût d'un chantier.

**À faire.**
1. Écran « Frais de facture » : ajouter le choix **« Frais généraux »** dans la liste (pas de motif obligatoire pour ce choix ; motif toujours obligatoire pour une affectation chantier manuelle).
2. Affectation **automatique** par type de frais et par fournisseur : table ou champ `fournisseurs.regles_frais` (ex. `{"P.F.A.": "frais_generaux", "PORT": "chantier_bl", "FRAIS FACTURATION": "frais_generaux", "FFVDF": "frais_generaux"}`), avec repli « frais généraux » pour un libellé inconnu de type facturation/administratif et « à affecter » sinon.
3. Les frais généraux doivent être stockés de façon exploitable (catégorie, fournisseur, mois) pour alimenter la future gestion des frais généraux dans l'appli (voir projet « Frais généraux / import des factures »).
4. Critère d'acceptation : 960676175 → P.F.A. 9,90 € en frais généraux sans action ; Partedis 9302109 → 4,20 € en frais généraux ; Zolpan 28746368 → 1,34 € en frais généraux.

#### Hors rapprochement — à signaler
- 28/11/2026 ~00h : la base Supabase a refusé une connexion (`remaining connection slots are reserved for roles with the SUPERUSER attribute`) → pool de connexions saturé. Vérifier les fonctions qui ouvrent des connexions sans les fermer (Edge Functions, crons) et l'usage du pooler.

### Tâche 2 — Rexel « Notre Réf » = n° de commande (en ligne le 28/11/2026, #306)
- analyse-facture v14 : chez Rexel, `commande_numero` = « Notre Réf » (sans la date) ; « Votre commande … (Chantier n° …) » → `reference_client` ; un nom de chantier ne va jamais en n° de commande.
- Moteur : n° de commande Rexel normalisé (4900000917429 = 4900-000917429 = 000917429 / 4900 = 917429/4900, agence comprise) et comparé à `numero_commande_fournisseur` et à `doc_numero` ; montant égal → appariement « via n° de commande » sans confirmation ; montant différent → proposition. Le n° de BL reste prioritaire.
- Formats réels vus en base (lecture seule) : `4900-000917429`, `4900-000915728`, `000918754 / 4900`, `000247142 / 4903` — le motif `0009xxxxx` du cahier aurait exclu l'agence 4903, il n'est pas utilisé.
- Contrôles : 19/19 verts ; tests rapprochement 21/21 (données fictives) ; `verif-analyse-facture` 15/15. Aucune migration, aucun chiffre financier touché.
- Note : sur 960676175, la commande `4900-000917429` est déjà « facturée » (reliée lors de la reprise du 28/11) : l'appariement automatique vaudra pour les prochaines factures.
- Non fait : test sur les 29 n° de 961106792 (liste absente du fichier projet).

### Tâche 3 — Würth : ticket retrouvé par le n° de facture (en ligne le 28/11/2026, #307)
- Moteur : trois clés comparées (n° de BL/livraison, n° de commande, n° de facture) à `doc_numero` et `numero_commande_fournisseur` ; Würth essaie le n° de facture d'abord, puis livraison, puis commande ; seul un n° de BL identique apparie sans regarder le montant, sinon montant égal exigé (± 0,05 €) ou simple proposition.
- analyse-facture v15 : extrait `numero_livraison` (Würth « Livraison/Date 81… », Partedis « Livraison No ») et le n° de commande Würth.
- Base : migration `20261128033058_wurth_numero_facture_d_abord` (1 ligne, WURTH), sauvegarde `sauvegarde_20261128_fournisseur_wurth_regles` (1 ligne), essayée d'abord en transaction annulée.
- Données réelles (lecture seule) : le ticket 4336131218 n'existe pas, l'achat a été saisi comme BL 8173115263 (61,08 €), déjà relié à sa facture. Possible double saisie : ticket 4336038499 (163,26 €, 19/10, en attente de facture) à côté du BL 8171878885 déjà facturé sur la facture 4336038499 (165,08 €) → tâche 7. Achats Würth en attente depuis mai–juillet : tickets 4335191578, 4335002762, 4335002763, 4334918826 ; BL 8160735781, 8160280974 (→ tâche 15).
- Contrôles : 21/21 verts ; tests rapprochement 29/29 (données fictives) ; `verif-analyse-facture` 15/15. Aucun chiffre financier modifié.

### Tâche 4 — Frais affectés automatiquement (en ligne le 30/11/2026, #308)
- À l'enregistrement d'une facture, chaque frais est classé : règle du fournisseur d'abord, sinon libellé. Facturation, P.F.A., frais de dossier, relance, pénalité, escompte, FFVDF → frais généraux ; port, livraison, transport, emballage → chantier du BL si la facture ne touche qu'un chantier ; sinon « à affecter » (choix manuel). Mention « Affecté automatiquement » + motif, bouton « Modifier » tant que la facture est à rapprocher. Fonctions SQL existantes inchangées.
- Module pur `src/Renovation/classementFrais.mjs` (+ façade), 9 tests (données fictives) branchés dans factures-v2.yml.
- Base : migration `20261130065011_fournisseurs_regles_frais` (3 lignes : REXEL, Partedis, ZOLPAN), sauvegarde `sauvegarde_20261128_fournisseurs_regles_frais` (3 lignes, policy présente), essayée en transaction annulée. Vérifié après fusion : migration enregistrée, 3 règles en place.
- Frais existants (lecture seule) : 3 P.F.A. Rexel imputées à des chantiers → tâche 7 ; Partedis 9302109 et Zolpan 28746368 déjà en frais généraux.
- Contrôles : 21/21 verts, déploiement terminé. Aucun chiffre financier modifié.

### Tâche 6 — Accusé de réception reconnu au scan (en ligne le 30/11/2026, #309)
- Reconnu par « ACCUSE DE RECEPTION N° … », « Nous accusons réception de votre commande » ou un fichier `EMP_<n°>_<agence>.PDF` ; enregistré `doc_type = 'accuse_reception'`, rangé en commande « BL à venir », n° → `numero_commande_fournisseur` (ex. `4900-000925398`), pas de n° de BL. Aucune ligne de coût créée ; tenu à l'écart des achats par mois, de l'encours, de l'historique du rapprochement et des BL proposés. Choix possible à la main dans « Type doc. ».
- Alerte orange « Ce document ressemble à une facture » (signal IA ou n° de forme facture Partedis), non bloquante. Pour un BL, le n° de commande imprimé est gardé.
- Module pur `src/Renovation/documentAchatScanne.mjs`, 8 tests (données fictives). analyse-commande v28 → v29.
- Base : migration additive `20261130065854_commandes_doc_type_accuse_reception` (0 ligne). La même demande de fusion a emporté la reprise P.F.A. (`20261130065736`, déjà appliquée).
- Lecture seule (→ tâche 7) : `4900-000915728` (REXEL, bon de commande, 478,45 €, doublon noté des BL 383448 / CL-4900-619391060-01) ; `4900-000917429` (REXEL saisi comme BL, 33,66 €, facturé, TOUR BOUTON).
- Contrôles : 21/21 verts ; `verify-organisation-jour` et `verify-refonte-lot4` rouges aussi sur main, hors demande de fusion, antérieurs.

### Tâche 8 — Bons de commande consommés par leurs BL (en ligne le 30/11/2026, #310)
- Saisie commande : après lecture d'un BL, proposition « Ce BL livre la commande X ? » (même n° de commande, sinon mêmes articles), avec reste avant / après ; rien sans « Oui ». Livraison partielle : reste = commandé − livré (ou montant de l'accusé − BL rattachés ; « reste inconnu » si montant absent, jamais 0). Soldé → `remplace_par_id` = BL qui solde.
- Rapprochement : BL manquant dont « Notre Réf » = n° d'un bon ouvert et montant = reste → « Reliquat de la commande X », bouton « Saisir ce BL comme reliquat de cette commande ». Proposition seulement.
- Module pur `src/Renovation/bonsCommandeConsommes.mjs`, 14 tests (données fictives). Pas d'edge function modifiée.
- Base : migration additive `20261130071442_commandes_livre_bon_commande` (colonne `livre_bon_commande_id` + index, 0 ligne). Coût chantier non touché (tâche 9) : un bon livré en partie reste compté en entier tant que la tâche 9 n'est pas faite.
- Lecture seule : 4 bons ouverts, 2 doublons possibles (voir tâche 10).
- Contrôles : tous verts (hors `verify-organisation-jour` / `verify-refonte-lot4`, rouges aussi sur main).

### Tâche 11 — Commandes multi-BL regroupées via n° de commande (en ligne le 30/11/2026, #311)
- Rapprochement : quand plusieurs BL de la facture portent le n° de commande d'un achat saisi en une fois et que leur somme = montant saisi, badge « Regroupement proposé », bouton « Regrouper ces N BL sur cet achat », « Défaire ce regroupement » avant enregistrement. Rien de lié sans confirmation ; aucune proposition si somme fausse ou ambiguë. Bons de commande / accusés jamais proposés. Règle de la tâche 2 inchangée.
- Base : migration `20261130073624_validation_regroupement_bl_commande` : `valider_rapprochement_facture` accepte plusieurs BL sur un même achat (tous appariés, somme = montant à la tolérance près, écart compté une fois). Vérifié : non SECURITY DEFINER, propriétaire postgres, droits authenticated / service_role inchangés. Essai en transaction annulée (3 cas). `comptabiliser_couts_facture` non modifiée.
- Tests : rapprochement 36/36 (7 nouveaux, données fictives). Aucune facture existante touchée.
- Contrôles : tous verts (hors `verify-organisation-jour` / `verify-refonte-lot4`, rouges aussi sur main).

### Tâche 11b — Plus de bon de commande proposé comme BL (en ligne le 30/11/2026, #312)
- Critère unique `estEngagement` (bon_commande, accuse_reception) dans `rapprochementFactures.mjs`, réutilisé par le module de la tâche 8. Exclus : regroupement « par montant », « Correspondances possibles » d'un BL manquant (qui pouvait même apparier automatiquement un bon au même n° de commande et montant), « Rattacher un BL saisi après la facture ». Exception : document portant exactement le n° du BL.
- 6 tests nouveaux (données fictives) ; un test de la tâche 8 ajusté à la nouvelle règle. Pas de migration ni de fonction SQL.
- Lecture seule : aucune facture « à rapprocher » aujourd'hui ; aucune liaison existante vers un bon. Contrôles verts.

### Tâche 12 — Consignes de lecture par fournisseur (en ligne le 30/11/2026, #315)
- Colonne `fournisseurs.consignes_lecture` (≤ 4000 car.), remplie pour REXEL, Partedis, WURTH, ZOLPAN (résumé opérationnel des fiches §3 + n° de TVA attendu). Modifiable dans Réglages → Fournisseurs (formulaire existant, pas de nouvelle page).
- analyse-facture v15 → v16 : reçoit l'id du fournisseur, relit ses consignes avec le client de l'utilisateur (pas de service role) et les ajoute à la fin de la consigne ; sans fournisseur connu, consigne inchangée. Utilisé pour « Saisir ce BL depuis la facture », « Compléter depuis la facture » et le bouton « Relire la facture avec les consignes de … » après choix manuel. Point d'entrée tâche 13 : `analyserFactureAvecRepli(…, { fournisseurId })`.
- Module pur `supabase/functions/analyse-facture/consignes.mjs`, 9 tests ; `verif-analyse-facture` 16/16 sur GitHub.
- Migration `20261130092619_fournisseurs_consignes_lecture` : essai en transaction annulée, 4 lignes sur 27, vérifiée après (migration enregistrée, 4 fournisseurs remplis). Contrôles verts.

### Tâche 13 — Lecture du texte des PDF sans IA (en ligne le 30/11/2026, #316)
- Fait en local, non poussé : module `src/Renovation/lecturePdfTexte.mjs` (Rexel, Partedis, Würth, Cromology/Zolpan), extraction du texte via pdf.js, reconnaissance par TVA → `fournisseurId` (consignes tâche 12), double contrôle (totaux imprimés propres au fournisseur, puis Σ BL + frais = Total HT), repli IA au moindre écart, mention « Lu sans IA », trace dans `factures.extraction.lecture_texte`, mode observation par fournisseur. Pas de migration, pas d'edge function.
- Mesuré sur vraies factures (texte récupéré dans la boîte mail compta) : 8 des 9 factures du test lues sans IA, valeurs identiques à la base (Rexel 961106792 : 29/29 BL, P.F.A. 9,90 €, 6 619,44 € ; Partedis 9302109–9302114 ; Würth 4336131218). Cromology 28746368 non mesurée (PDF absent de la boîte mail). 7 autres vraies factures concordantes. Tests locaux 25/25 + 42/42.
- Blocage : envoi refusé (voir journal). Réserve : Cromology testé sur une seule vraie facture (28516525).
- Mise en ligne après réponse « b » : commit contenant les vrais textes jamais envoyé (`reset --soft`, vérifié absent du distant) ; jeux de test remplacés par `tests/fixtures/factures-texte/facturesFictives.mjs` (9 factures inventées, données fictives) ; aucun n° réel dans les fichiers ajoutés. Lecture sans IA activée pour les 4 fournisseurs (Cromology : 28516525 passe le double contrôle ; 28746368 non vue). Lecture d'un BL seul toujours par l'IA (besoin des lignes). Contrôles verts, tests 26/26 + 42/42.

### Tâche 14 — Factures Rexel comptant à l'unité (en ligne le 30/11/2026, #317)
- Reconnaissance par n° (`regles_numero.factures_unitaires` de REXEL : 4900 + 5 chiffres) ou, à défaut, « Paiement au comptant » + un seul BL ; module pur `src/Renovation/factureUnitaire.mjs`. Traitée en « par livraison » : plus de faux « absents de cette facture », message « 1 facture = 1 BL », invitation à « Saisir ce BL depuis la facture ». Achats par mois : une facture comptant ne fait plus passer les BL du mois en « absent ».
- Migration `20261130105619_rexel_factures_unitaires` : 1 ligne (REXEL), sauvegarde `sauvegarde_20261130_fournisseur_rexel_unitaires` (1 ligne, policy présente), essai en transaction annulée ; vérifiée après.
- Vraies factures (boîte mail, lecture seule) : 490068119 (BL CL-4900-619614997-01, 221,73 € + P.F.A. 3,60 €), 490068122 (000386685, 332,94 € + 3,60 €), 490068127 (CL-4900-619621425-01, 1 394,20 €) ; aucune en base, aucun achat correspondant.
- Contrôles 21/21 verts ; tests 11/11 + 68/68.

### Tâche 5 — N° normalisé enregistré à la saisie (partie A en ligne le 30/11/2026, #318 ; partie B en attente de François)
- Constat : seule `commandes.numero_normalise` existe (index, migration du 15/10), vide (0 / 506), écrite par personne.
- Partie A : `numeroNormalise` (même `normaliserNumero` + règles fournisseur) rempli à la saisie (Saisie commande mobile / bureau, « Saisir ce BL depuis la facture ») ; `cleNumeroDocument` lit la colonne sinon calcule à la volée (même résultat) ; regroupement de fournisseurs (Administration) efface la valeur. Pas de trigger SQL (éviter une copie de la logique). « Rattacher un BL après facture » et « Achats par mois » inchangés (réglages de normalisation différents). Tests 48/48 + 4/4. Pas de migration.
- Partie B préparée : générateur JS → SQL figé `update … from (values …)`, sauvegarde datée (policies `profero_collaborateurs_seulement` + `sauvegarde_lecture_bureau`, comme les sauvegardes précédentes), contrôle d'empreinte par ligne, garde-fous. Simulation (rollback) : 281 lignes, empreinte identique au calcul JS, 29/29 sur 961106792, aucun appariement changé (15 factures, 61 liaisons rejouées avec et sans la colonne). Rien n'est resté après la simulation.
- À noter : si les règles de n° d'un fournisseur changent par migration, relancer le générateur pour ce fournisseur.

### Tâche 7 — Documents mal saisis (préparée le 30/11/2026, #319 ; en attente de François)
- Rexel 4900-000917429 (TOURBOUTON 101, 33,66 €, facturé) → n° de BL « 383912 / 4900 », n° de commande gardé à part. Bon 4900-000915728 (déjà remplacé, 0 ligne) → n° rangé en n° de commande, BL « en attente » (mise en ordre, sans effet sur les coûts).
- Würth : ticket 4336038499 (163,26 €) = BL 8171878885 (165,08 € = 163,26 + 1,82 éco-participation, facturé) : mêmes 5 articles, même date. Ticket marqué remplacé, 5 lignes retirées ; option A (proposée) : les lignes du BL reprennent la répartition du ticket sur 5 chantiers ; option B : tout sur MONTILLERS STUDIO.
- Partedis 9246803 / 9246807 : laissés tels quels. MONTILLERS T3 : aucun risque aujourd'hui.
- Simulation (rollback) : 12 lignes sauvegardées ; 3 commandes modifiées, 5 lignes retirées, 4 réaffectées ; coûts chantier : MONTILLERS APPT 3 (STUDIO) 238,07 → 74,81 € (−163,26 €), tous les autres chantiers inchangés (option A). Option B (calculée, pas simulée) : STUDIO −5,41, APPT 2 −5,41, APPT 4 −57,29, FOURMOND 001 −39,05, FOURMOND 101 −56,10 (total −163,26 €). Rien n'est resté après la simulation.

### Reprises 5, 7, 10 et bons payés → tickets (30/11/2026) — en ligne

- Tâche 5 : 281 achats reçoivent leur n° normalisé ; coûts inchangés. Sauvegarde `sauvegarde_20261130_commandes_numero_normalise` (281).
- Tâche 7 (option A) : 12 lignes touchées (3 documents, 9 lignes d'articles ; 5 retirées, 4 réaffectées). Sauvegarde `sauvegarde_20261130_tache7_documents` (12).
  MONTILLERS APPT 3 (STUDIO) : matériaux 238,07 € → 74,81 € (−163,26 €), marge 4,26 % → 19,83 % (+63,67 €). Autres chantiers inchangés.
- Tâche 10 : 13 lignes touchées (4 documents, 9 lignes retirées). Sauvegarde `sauvegarde_20261130_tache10_bons_commande` (13).
  FOURMOND 001 : 10 182,62 € → 8 512,22 € (−1 670,40 €, marge −2,42 % → −0,07 %) ; FOURMOND 102 : −202,50 € (12,23 % → 13,15 %) ; TOM & CAMILLE R+2 : −327,44 € (−14,20 % → −13,05 %).
- Bons payés → tickets : 9 documents (5 176,84 €), seul le type change ; empreinte des coûts identique avant / après. Sauvegarde `sauvegarde_20261130_bons_payes_tickets` (9).
- Restent 6 bons de commande : 4900-000915728, 476145, 17832006 (sans lignes) et les 3 Zolpan (en attente des BL saisis par François).
- Signalé, non corrigé : écarts en-tête / lignes fenetre24 4177963 (+440,27 €) et Gefradis C258281 (−62,50 €).

### Tâche 15 — écran « BL en attente de facture » (30/11/2026) — en ligne

- PR #322, 27 contrôles verts (hors les 2 rouges déjà rouges sur main), déploiement terminé.
- Visible : admin (auto-grant) uniquement ; aucun autre rôle.
- Chiffres réels (base, 30/11/2026) : 307 documents en attente pour 29 442,86 € HT (hors 104 sans montant) ; 73 de plus de 45 jours (15 688,17 €) ; 225 sans date (anciennes saisies). Plus ancien : 216 jours (Rexel).
- Par fournisseur : Partedis 74 (33 > 45 j), Rexel 152 (25), Zolpan 15 (8), Würth 6 (6), Yesss 2 (1), Leroy Merlin 27, Sider 20, non renseigné 11.

### Tâche 9 — bons de commande hors coût chantier (30/11/2026) — en attente de François

- Règle unique `lignesCoutChantier.mjs` (critère `estEngagement`) appliquée dans `chantierFinance.mjs` et `diagrammeFinancier.mjs` ; type du document lu par tous les écrans et API qui calculent un coût ; contrôle `verif-cout-chantier-engagements.mjs`. PR #323, contrôles verts, non fusionnée.
- Tableau avant / après (base réelle, 30/11/2026) :

| Chantier | Matériaux avant | Matériaux après | Marge avancement avant | après |
|---|---|---|---|---|
| DÉPOT | 7 970,17 € | 5 782,27 € (−2 187,90) | pas de prix de vente | — |
| FOURMOND 001 | 8 512,22 € | 8 487,23 € (−24,99) | −0,07 % | 0,01 % |
| FOURMOND 101 | 7 498,60 € | 7 447,32 € (−51,28) | 17,48 % | 17,68 % |
| FOURMOND 102 | 5 214,27 € | 5 162,99 € (−51,28) | 13,15 % | 13,38 % |

- Les écarts = articles des 3 bons Zolpan encore ouverts ; aucun BL Zolpan saisi (dernière saisie Zolpan : 20/10/2026).
- Question à François : « Mettre en ligne maintenant (DÉPOT −2 187,90 € en attendant vos BL Zolpan), ou attendre que vous ayez saisi les BL ? » → « oui mets en ligne maintenant ». Fusionnée (#323, commit 136e34f) le 30/11/2026.

## Synthèse de fin de projet (30/11/2026)

**Ce qui a changé pour la direction et le bureau (Rapprochement factures)**
- Le fournisseur d'une facture scannée est reconnu par son n° de TVA puis ses autres noms ; plus de fournisseur créé par erreur.
- Les PDF Rexel, Partedis, Würth et Zolpan/Cromology sont d'abord lus directement (texte du PDF), avec un contrôle « somme des BL + frais = total HT » ; l'IA ne sert qu'en secours, avec des consignes propres à chaque fournisseur.
- Les BL déjà saisis sont retrouvés seuls (n° normalisé, n° de commande Rexel, tickets Würth, plusieurs BL d'une même commande regroupés), et les factures comptant Rexel sont traitées BL par BL.
- Les frais (P.F.A., frais de facturation, port) sont affectés automatiquement : compte → frais généraux, livraison → chantier du BL.
- Les accusés de réception sont reconnus au scan ; un BL qui livre un bon de commande est proposé comme tel.
- Nouvel écran « BL en attente de facture » (admin seulement) : 307 documents au 30/11, 73 de plus de 45 jours.

**Pour les conducteurs : coût chantier**
- Un bon de commande ou un accusé de réception ne compte plus jamais dans le coût chantier (il remonte dans le « reste à commander ») ; doublons supprimés.
- Chiffres avant / après (base réelle) : FOURMOND 001 −1 695,39 € de matériaux (marge à l'avancement −2,42 % → 0,01 %), FOURMOND 101 −51,28 €, FOURMOND 102 −253,78 €, TOM & CAMILLE R+2 −327,44 €, MONTILLERS STUDIO −163,26 €, DÉPOT −2 187,90 € (provisoire, jusqu'à la saisie des BL Zolpan).

**Pour les ouvriers** : rien ne change.

**Points en suspens**
- Saisir les BL des 3 bons Zolpan (19510596, 19622740, 19666302) — François.
- Accusé 4900-000925398, avoir 490068128, encours des factures comptant — François, hors projet.
- 225 anciennes saisies sans date ni n° dans « BL en attente » (compléter ou annuler) ; écarts en-tête / lignes fenetre24 4177963 (+440,27 €) et Gefradis C258281 (−62,50 €).
- Colonne inutilisée `fournisseurs.consignes_ia` : suppression possible, à demander.
- À confirmer aux prochains vrais scans : Cromology 28746368 lue sans IA, accusé de réception, consignes appliquées.

**Journal des mises à jour** : une entrée par livraison dans `src/Renovation/journalMaj.js` (tâches 1 à 15 et reprises du 30/11).
