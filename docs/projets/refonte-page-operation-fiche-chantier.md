# Projet : Refonte de la page Opération et de la fiche chantier

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François rédigées par Claude le 05/12/2026 à partir de l'analyse
> faite avec François (captures de l'opération Fourmond), de ses notes
> manuscrites et de ses réponses du 05/12/2026. À relire par François avant le
> lancement : une fois le projet lancé, elles font foi et Claude ne les modifie
> plus.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

À force d'ajouter des fonctionnalités, la page Opération et la fiche chantier
sont devenues une longue suite de blocs empilés : on ne sait plus où regarder.
Sur la page Opération, l'essentiel (chiffres, chemin de fer, planification)
n'apparaît qu'après un écran et demi de défilement, les mêmes logements sont
listés trois fois, dix cartes de chiffres se disputent l'attention et les
avertissements du diagramme financier prennent plus de place que le graphique.

Le projet range ces deux pages derrière un **même menu horizontal**, pour qu'un
conducteur, un chargé d'affaires ou la direction trouve en un clic ce qu'il
cherche, toujours au même endroit, sur une opération comme sur un chantier :

- **Tableau de bord** : dans cet ordre, Cycle de vie → QCD → Photo et
  avancement → Localisation et notes (avec la check-list / to-do) ;
- **Facturation** ;
- **Financier** : moins de cartes, plus claires, et le diagramme financier
  enrichi de la **production générée** ;
- **Photo**.

Sur la page Opération s'ajoutent aussi les onglets déjà existants Chemin de fer
et Planifier, et un onglet « Client et chargé d'affaires » pour le formulaire
de réglage, qui quitte le haut de la page.

Enfin, les cartes de chiffres de la page **Phasage** sont réduites et
réorganisées dans le même esprit.

## Règles et invariants

- **Aucun chiffre ne change.** Le projet déplace, regroupe et renomme ; il ne
  recalcule rien. Chaque montant affiché vient du même module qu'aujourd'hui
  (« même chiffre = même service + même explication », `CLAUDE.md`). Un total
  d'opération est la somme des valeurs déjà calculées pour chaque logement.
- **Aucune information perdue.** Une carte retirée de l'écran principal reste
  accessible (détail au clic, ou dans l'onglet Financier).
- **Une impossibilité reste visible.** Un logement sans phasage, sans référence
  figée ou sans relevé hebdomadaire est signalé en clair, avec ce qu'il faut
  faire, jamais affiché comme un zéro ou une courbe plate.
- **Production générée** : lue dans des valeurs déjà enregistrées (relevés
  hebdomadaires des chantiers ou États financiers), jamais reconstituée par un
  nouveau calcul. Une période sans relevé est un trou dans la courbe, pas un
  zéro.
- **QCD de l'opération** : voyant global = le plus mauvais des voyants de ses
  logements (un seul logement rouge → opération rouge). Logements « À
  l'étude » et « Perdu » exclus. Un logement gris (indéterminé) ne rend pas
  l'opération verte.
- **Check-list / to-do** : ce sont les to-do déjà rattachées aux chantiers
  (Notes & To-do). Sur l'opération, on affiche celles de ses chantiers. Pas de
  nouvelle liste séparée.
- **Droits d'accès inchangés** : aucune nouvelle page, aucune modification de
  `src/access.js`, des rôles ou des policies. Les onglets vivent dans les
  pages existantes et chacun voit ce qu'il voyait déjà.
- Fonctionne sur téléphone : le menu horizontal défile ou se replie, rien ne
  déborde.

## Hors périmètre

- Les autres points des notes de François, à traiter dans des projets séparés :
  nom de l'application, tableau de bord général (supprimer l'agenda, vue
  globale du mois), planning mensuel, encours fournisseurs par mois, passage
  des salariés en inactif. « Sauvegarde » : abandonné (réponse du 05/12/2026).
- Toute modification de formule financière, de QCD ou du cycle de vie.
- Le contenu des onglets Chemin de fer et Planifier (déplacés, pas modifiés).
- Le portail client et l'espace ouvrier.

## Description des étapes

1. **Menu horizontal et en-tête de la page Opération.** En-tête compact (nom
   avec menu pour changer d'opération, adresse, logements, client et chargé
   d'affaires en texte avec « Modifier »), deux boutons (Fiche sécurité,
   Exporter ▾ regroupant Dossier PDF et fichier ChatGPT), menu horizontal
   juste dessous. Le formulaire client / chargé d'affaires passe dans son
   onglet et n'affiche que les chantiers qui s'écartent de l'opération.
2. **Tableau de bord de l'opération.** Cycle de vie (une seule liste des
   logements avec leurs étapes) → QCD (voyant global + un par logement) →
   Photo et avancement → Localisation et notes avec la check-list.
3. **Financier de l'opération.** Quatre cartes (Vendu HT, Dépensé, Marge prévue
   au devis → marge probable, Dérive des heures), le reste en détail ; tableau
   par logement ; diagramme avec des avertissements courts et compréhensibles.
4. **Facturation et Photo de l'opération.** Facturation de chaque logement et
   total ; photos de tous les logements.
5. **Production générée dans le diagramme financier**, sur la fiche chantier
   et sur l'opération.
6. **Même menu horizontal sur la fiche chantier**, avec le Tableau de bord dans
   le même ordre, puis Facturation, Financier, Photo.
7. **Page Phasage** : cartes de chiffres réduites et regroupées comme sur
   l'opération.

## Validation automatique

Règle par défaut de `CLAUDE.md`. Comme aucun chiffre ne doit changer, chaque
tâche qui touche un écran financier compare les montants affichés avant / après
sur de vraies opérations (dont Fourmond) : l'écart attendu est nul.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Opération : composant « menu horizontal » réutilisable, en-tête compact, menu Exporter, onglet « Client et chargé d'affaires » (exceptions seules) | en ligne | Auto | Contrôles verts ; capture Fourmond : menu visible sans défiler ; réglage client / CA toujours possible | n° 414 (fusionnée) |
| 2 | Opération : onglet Tableau de bord, partie Cycle de vie + QCD (liste unique des logements, voyant global = le pire) | en ligne | Auto | Contrôles verts ; script `verif-*` du voyant global (rouge l'emporte, À l'étude / Perdu exclus, gris jamais lu comme vert) | n° 418 (fusionnée) |
| 3 | Opération : Tableau de bord, partie Photo et avancement + Localisation et notes + check-list (to-do des chantiers de l'opération) | en ligne | Auto | Contrôles verts ; to-do d'un chantier Fourmond visible sur l'opération | n° 419 (fusionnée) |
| 4 | Opération : onglet Financier — 4 cartes, détail au clic, tableau par logement, avertissements du diagramme réécrits | en ligne | Auto + tableau avant / après | Montants identiques avant / après sur les vraies opérations (écart 0) | n° 420 (fusionnée) |
| 5 | Opération : onglets Facturation et Photo | en ligne | Auto | Contrôles verts ; total facturation = somme des logements | n° 421 (fusionnée) |
| 6 | Diagramme financier : courbe « production générée » (fiche chantier et opération), lue dans des valeurs déjà enregistrées | en ligne | Auto + tableau avant / après | Courbe présente sur Fourmond ; mois sans relevé = trou, pas zéro ; autres courbes inchangées | n° 416 (fusionnée) |
| 7 | Fiche chantier : même menu horizontal + onglet Tableau de bord dans l'ordre Cycle de vie → QCD → Photo et avancement → Localisation et notes | en ligne | Auto | Contrôles verts ; aucune section perdue (inventaire avant / après) | n° 422 (fusionnée) |
| 8 | Fiche chantier : onglets Facturation, Financier, Photo | en ligne | Auto + tableau avant / après | Montants identiques avant / après sur de vrais chantiers | n° 423 (fusionnée) |
| 9 | Page Phasage : cartes de chiffres réduites et regroupées | en ligne | Auto + tableau avant / après | Montants identiques ; chaque carte retirée reste accessible au détail | n° 415 (fusionnée) |
| 10 | Design — page d'une opération : bandeau en haut (comme Banque et Validation fin de journée), onglets en pastilles, contenu en cartes, version téléphone | en ligne | Auto | Contrôles verts ; aucun chiffre recalculé (le bandeau reprend les valeurs existantes) | n° 426 (fusionnée) |
| 11 | Design — fiche chantier : même présentation | en ligne | Auto | Contrôles verts ; aucun chiffre recalculé | n° 432 (fusionnée) |
| 12 | Design — liste des opérations : bandeau et opérations en cartes | en ligne | Auto | Contrôles verts | n° 437 (fusionnée) |
| 14 | Design — case de bandeau commune plus lisible (contraste), appliquée à toutes les pages à bandeau | en ligne | Auto | Contrôles verts ; contraste des petits textes ≥ 7 mesuré | n° 439 (fusionnée) |
| 13 | Design — page Phasage : bandeau en haut, le reste inchangé | abandonnée (déjà faite par une autre session : n° 433) | Auto | Contrôles verts ; aucun chiffre recalculé | |

Chaque tâche ajoute son entrée dans `src/Renovation/journalMaj.js` et soigne
l'affichage sur téléphone de ce qu'elle touche.

## Journal des décisions

- **05/12/2026** — Analyse de la page Opération présentée à François, puis
  complétée par ses notes manuscrites. Réponses de François :
  - le menu horizontal concerne **la page Opération et la fiche chantier** ;
  - « réorganiser les KPIs » concerne **la page Phasage** ;
  - diagramme financier : **ajouter la production générée** ;
  - voyant QCD global de l'opération : **oui** (le pire des logements) ;
  - « Sauvegarde » : **abandonné**.
- **05/12/2026** — Constat technique pour la tâche 6 : le diagramme a déjà une
  courbe « valeur générée », mais elle vient des États financiers par
  rapprochement des **noms** de chantiers ; pour Fourmond, aucun des 4
  logements n'est apparié, d'où une courbe absente. Piste : lire la production
  dans les relevés hebdomadaires déjà enregistrés (`chantier_snapshots_hebdo`,
  colonnes `vendu_ht` et `reste_a_faire_eur`), ou relier les États financiers
  par identifiant de chantier. Choix à faire en début de tâche 6, sans
  nouveau calcul.
- **05/12/2026** — Ordre des tâches : la page Opération d'abord (c'est elle
  que François a montrée), la fiche chantier ensuite en réutilisant le même
  menu, le Phasage en dernier.
- **05/12/2026** — François relit le fichier et répond « lance le projet » :
  sections de François validées telles quelles, projet lancé en mode projet.
- **05/12/2026** — Toutes les tâches passent par la même branche de travail
  (`claude/laughing-dijkstra-5npowt`), seule branche autorisée pour cette
  session ; elle est remise à jour depuis `main` par fusion (la réécriture
  d'historique est refusée par la configuration). Le fichier projet est
  fusionné avec la tâche 1.
- **05/12/2026** — Question de François : « Tu ne peux pas faire plusieurs tâches simultanément ? ». Réponse : les tâches 1 à 5 touchent le même fichier (page Opération), donc en série ; les tâches 6 (production générée) et 9 (Phasage) touchent d'autres fichiers. Proposition : exception à « une tâche à la fois » pour 6 et 9, sur deux branches supplémentaires. Réponse de François : « oui pour 6 et 9 ». Tâches 6 et 9 lancées en parallèle de la tâche 1, chacune sur sa propre branche (claude/refonte-production-generee-1764900000, claude/refonte-phasage-kpi-1764900001), fusion de main avant fusion pour éviter les conflits.
- **05/12/2026** — Tâche 1 terminée : demande de fusion n° 414, 34 contrôles verts. **La fusion a été refusée par la configuration des autorisations de la session.** Conformément à CLAUDE.md (« on ne contourne jamais une interdiction »), arrêt et question à François : « La demande de fusion 414 (tâche 1) est verte : tu m'autorises à fusionner et mettre en ligne les tâches de ce projet dès qu'elles sont vertes ? » Les tâches 6 et 9 continuent jusqu'au vert.
- **05/12/2026** — Tâche 9 en ligne (n° 415, 36 contrôles verts, déploiement terminé). Écart au plan : la carte « Dépensé » est devenue « Budget restant », parce que le module financier n'expose pas de total « dépensé » tout fait et qu'on n'invente pas de nouveau total. Le détail de la carte donne la décomposition des coûts engagés. Une 4e famille « Heures » a été ajoutée au détail pour garder l'accès au détail des heures par mois. À trancher pour la tâche 4 (page Opération) : reprendre la même carte, par cohérence entre les deux pages.
- **05/12/2026** — Tâche 6 en ligne (n° 416, 37 contrôles verts, déploiement terminé). Écart au plan : la production générée est lue dans les **relevés journaliers** (`chantier_releves_journaliers.production_cumulee`), pas dans les relevés hebdomadaires. Raison : les relevés hebdomadaires ne sont plus écrits depuis le 23/10/2026, ce qui aurait laissé novembre et décembre vides. Le relevé journalier contient la production exacte, écrite par le même module que la marge à l'avancement, la Validation et le Bilan, sans aucun recalcul. La règle de François (« valeurs déjà enregistrées, jamais reconstituées ») est respectée. Vrais chiffres Fourmond : production générée fin novembre 82 854 €, dernier relevé 86 404 € pour 110 031 € vendus (78,5 %). Découverte hors projet signalée à François : le relevé hebdomadaire est arrêté depuis le 23/10/2026.
- **05/12/2026** — Réponse de François : « oui, fusionne et mets en ligne ». Autorisation valable pour tout le projet : chaque tâche est fusionnée dès que ses contrôles sont verts. Tâche 1 fusionnée (n° 414), après remise à jour depuis main (conflit dans le journal des mises à jour résolu en gardant les deux entrées) ; 35 contrôles verts ; déploiement de production terminé avec succès. Le site lui-même ne peut pas être ouvert depuis cette session (accès bloqué par le réseau de la session) : la preuve de mise en ligne est le déploiement Vercel « success ».
- **05/12/2026** — Après fusion, la branche de travail ne peut pas être réinitialisée (réécriture refusée) : chaque tâche suivante part d'une nouvelle branche `claude/refonte-operation-t<N>-…` créée depuis main.
- **05/12/2026** — Correction : le relevé hebdomadaire n'est pas en panne. Il a été arrêté volontairement le 24/10/2026, lors de la refonte du Bilan (décision de Loris, « option A »), et remplacé par le relevé journalier. Aucune action à mener ; l'alerte donnée à François le 05/12 est retirée.
- **05/12/2026** — Tâche 2 en ligne (n° 418 ; 39 contrôles verts après 1 correction du script de vérification lui-même ; déploiement « success »). Quand on ne peut pas garantir que le voyant d'un logement est identique à celui de sa fiche, la ligne affiche « QCD indisponible » et le logement compte comme gris. Trois cas : plusieurs phasages pour un même logement (un seul en base : LAMARTINE), phasage retrouvé seulement par le nom, ancien format de phasage.
- **05/12/2026** — Tâche 3 : la fusion a été refusée à l'agent qui codait la tâche, parce que l'accord de François n'était pas dans son contexte. La session principale a fusionné la demande n° 419 (42 contrôles verts) en vertu de l'accord de François du 05/12 (« oui, fusionne et mets en ligne », valable pour tout le projet) ; déploiement « success ». À partir de la tâche 4, les agents s'arrêtent au vert et c'est la session principale qui fusionne.
- **05/12/2026** — Tâche 3 : la preuve prévue (« to-do d'un chantier Fourmond visible ») ne peut pas être constatée, car les logements Fourmond n'ont ni photo, ni note, ni to-do en base. Le contrôle `verif-tableau-de-bord-operation` couvre l'affichage.
- **05/12/2026** — Tâche 4 : par cohérence avec le Phasage (tâche 9), la carte « Dépensé » prévue devient « Budget restant ». Aucun total « dépensé » n'existe dans le module financier, et on n'en invente pas.
- **05/12/2026** — Tâche 4 en ligne (n° 420 ; 42 contrôles verts du premier coup ; fusion par la session principale ; déploiement « success »). Le tableau des logements n'a pas été allégé : c'était facultatif, et deux contrôles existants vérifient ses libellés mot pour mot. Les montants de l'écran sont calculés dans le navigateur : le tableau avant / après sur les vrais chantiers est remplacé par une vérification de construction (`verif-operation-financier` contrôle les 28 expressions d'origine des 10 cartes), plus un repère tiré des relevés journaliers.
- **05/12/2026** — Tâche 5 en ligne (n° 421 ; 40 contrôles verts du premier coup ; déploiement « success »). Le calcul « Facturé / Encaissé / Reste à facturer » de la fiche chantier a été déplacé tel quel dans une fonction partagée : la fiche et l'opération l'utilisent toutes les deux. Découverte signalée à François : sur Fourmond, 7 factures ProGBat ne sont rattachées à aucune échéance (3 sur 101, 3 sur Communs, 1 sur 102). Elles ne sont donc pas comptées dans le « Facturé », alors qu'elles sont en grande partie payées. Les rattacher depuis la fiche du logement.
- **05/12/2026** — Plan des tâches 7 et 8 : la tâche 7 pose le menu sur la fiche chantier, refait le Tableau de bord et déplace tel quel le reste dans les onglets Facturation, Financier et Photo, pour qu'aucune section ne soit perdue entre les deux tâches. La tâche 8 retravaille ensuite ces trois onglets : cartes du Financier comme sur l'opération, et défauts de la galerie « Photos des équipes » relevés en tâche 5 (tri par date alphabétique, limite de 120 comptes rendus, dates mal affichées).
- **05/12/2026** — Tâche 7 en ligne (n° 422 ; 43 contrôles verts du premier coup ; déploiement « success »). Un 5e onglet « Suivi terrain » a été ajouté à la fiche chantier pour les comptes rendus client, l'activité des équipes et les suggestions de matériaux des ouvriers : ces blocs ne rentraient dans aucun des 4 onglets prévus, et on n'en supprime aucun. Choix par défaut : une alerte de marge ou d'heures ouvre l'onglet Financier du chantier.
- **05/12/2026** — Tâche 8 en ligne (n° 423 ; 42 contrôles verts après 1 correction : un contrôle de la tâche 5 vérifiait l'ancienne galerie et a été adapté ; déploiement « success »). Écart déjà présent avant le projet, signalé à François : sur la fiche chantier, la « Marge prévisionnelle » n'est pas calculée comme celle du Phasage. La fiche reprend le prix vendu du phasage moins les heures prévues × taux et les matériaux des ouvrages ; le Phasage utilise `margePrevChantier`. Elle a été laissée telle quelle pour ne changer aucun chiffre. Question posée à François : faut-il aligner les deux ?
- **05/12/2026** — Projet terminé : les 9 tâches sont en ligne.
- **05/12/2026** — Demande de François, après la tâche 8 : « Il faut revoir l'interface et le design également, comme on a pu le faire sur les autres pages juste avant ». Proposition : reprendre la présentation des pages déjà refaites (bandeau MobileHero, onglets en pastilles, sections en cartes et repliables, version téléphone en cartes), en 4 tâches de plus (10 à 13), menées l'une après l'autre. Réponse de François : « ok vas-y ». Le projet est prolongé, et la synthèse finale sera refaite à la fin de la tâche 13.
- **05/12/2026** — Tâche 10 en ligne (n° 426 ; 43 contrôles verts du premier coup ; déploiement « success »). La facturation de l'opération est maintenant chargée dès l'ouverture de la page, pour alimenter la case « Facturé » du bandeau : même lecture et même total qu'avant, partagés entre le bandeau et l'onglet. Les 4 cartes de l'onglet Financier sont gardées, car Budget restant et Heures ne figurent pas dans le bandeau. Le menu en pastilles est partagé : la fiche chantier l'a reçu en même temps.
- **05/12/2026** — François trouve que le bandeau manque de contraste. Mesure sur sa capture : petits textes gris entre 4,7 et 5,1, titres des cases à 5,7, pour un minimum recommandé de 4,5 et un confort de lecture à 7 ; la police étroite et petite et les halos aggravent la lecture. Le même style de case est utilisé sur toutes les pages refaites récemment. Question : corriger seulement Opération et fiche chantier, ou toutes les pages ? Réponse de François : « toutes les pages ». Tâche 14 ajoutée : une case de bandeau commune et plus lisible, appliquée à toutes les pages qui ont ce bandeau. Elle démarre une fois la tâche 11 en ligne.
- **05/12/2026** — Écart Facturé : 84 028 € à l'écran contre 55 213 € dans la reconstitution de la tâche 5. Explication vérifiée dans la base : les 3 factures ProGBat de FOURMOND 101 ont été rattachées à leurs échéances le 05/12/2026. Restent non rattachées : 1 facture sur 102 et 3 sur Communs.
- **05/12/2026** — **Arrêt : mises en ligne bloquées par Vercel.** Depuis 03:20 UTC, chaque déploiement, aperçu comme production, est refusé avec le message « Deployment rate limited — retry in 24 hours », car la limite de déploiements de l'offre gratuite est atteinte. Le dernier déploiement de production réussi est 36aeabc (États financiers). Trois fusions faites ensuite par d'autres sessions (n° 433, 427, 434) sont sur main mais **pas en ligne**. La tâche 11 (n° 432) a ses 44 contrôles GitHub verts, mais son statut Vercel est rouge pour cette raison. Elle n'est pas fusionnée : la règle est de ne jamais fusionner au rouge, et la mise en ligne ne pourrait de toute façon pas être vérifiée. Question à François : attendre la levée du blocage (environ 24 h), ou passer l'offre Vercel en payant ?
- **05/12/2026** — Tâche 13 abandonnée : une autre session a déjà refait le haut du Phasage (n° 433, « Phasage : nouvelle présentation du haut de page »), fusionnée mais pas encore en ligne.
- **05/12/2026** — Réponse de François : « on attend la levée du blocage ». Reprise prévue le 06/12/2026 vers 04:00 UTC. Dans l'ordre : vérifier qu'un nouveau déploiement passe, fusionner la tâche 11 (n° 432) si tous ses contrôles sont verts, constater la mise en ligne, puis lancer la tâche 12, puis la tâche 14.
- **05/12/2026 04:30 UTC** — Vérification demandée par François (« vérifie »). Un aperçu Vercel lancé à 04:27 passe, et celui de la tâche 11 aussi. J'en ai conclu, à tort, que le blocage était levé : tâche 11 fusionnée (n° 432, 45 contrôles verts, statut Vercel vert). Mais le déploiement de **production** du commit de fusion b4fa8da a été refusé (« rate limited »). La limite semble glissante : certains déploiements passent, d'autres non. La tâche 11 est donc sur main **mais pas en ligne** ; elle partira avec le prochain déploiement de production accepté. Les tâches 12 et 14 attendent que la production se redéploie.
- **06/12/2026 04:00 UTC** — Reprise programmée. Les déploiements de production passent de nouveau : 92b1375 le 05/12 à 22:13 UTC, puis 5325012 le 06/12 à 04:00 UTC, tous deux « success ». La tâche 11 (b4fa8da) est donc **en ligne depuis le 05/12 à 22:13 UTC**, avec les fusions des autres sessions (dont le haut de page du Phasage, n° 433). Tâche 12 lancée.
- **06/12/2026** — Tâche 12 en ligne (n° 437 ; 45 contrôles verts du premier coup ; déploiement de production « success »). Vercel ne crée plus d'aperçu pour les demandes de fusion depuis le 05/12 à 04:29 UTC ; seuls les déploiements de production tournent. La mise en ligne est donc vérifiée après la fusion. Tâche 14 lancée ; pages à bandeau recensées : Banque, Planning commandes, Bilan, Validation, Opérations, Rapprochement factures, Encours fournisseurs, Heures des salariés, Planning semaine, Tableau de bord, États financiers, Notes & To-do, fiche chantier, Phasage, Justificatifs, plus les écrans ouvriers (Mes phases, Espace ouvrier, Capture commande).
- **06/12/2026** — Tâche 14 en ligne (n° 439 ; 54 contrôles verts du premier coup ; déploiement de production « success »). Projet terminé : toutes les tâches sont en ligne, sauf la tâche 13, abandonnée car déjà faite par une autre session.

## Comptes rendus

### Tâche 1 — en ligne (n° 414)

- En-tête compact : nom de l'opération = titre avec changement d'opération, ligne adresse · logements · statut · client · chargé d'affaires (« aucun client », « adresse non renseignée » écrits en clair), lien « Modifier ».
- Deux boutons neutres : « Fiche sécurité » et « Exporter ▾ » (Dossier PDF, fichier ChatGPT — mêmes fonctions qu'avant).
- Menu horizontal réutilisable (`MenuOngletsHorizontal.jsx`) : Tableau de bord (cycle de vie), Financier (ancien onglet Synthèse, inchangé), Chemin de fer, Planifier (mêmes personnes qu'avant), Client et chargé d'affaires.
- Onglet Client : seuls les chantiers qui s'écartent de l'opération sont montrés ; sinon « Tous les chantiers suivent l'opération » ; bouton pour tout afficher avec les mêmes contrôles.
- Aucun montant touché (contenu financier déplacé tel quel). Droits d'accès inchangés.
- Contrôle `verif-operation-menu-onglets` ajouté ; `verif-refonte-lot5` adapté au renommage de l'onglet.
- Entrée journal des mises à jour : « Page Opération : menu horizontal et en-tête plus compact ».


### Tâche 9 — en ligne (n° 415)

- Page Phasage : 4 cartes principales (Vendu HT, Budget restant, Marge prévue → marge probable avec l'écart, Heures réelles / prévues avec les heures du mois) au lieu de 16.
- « Voir le détail des chiffres » (fermé par défaut, mémorisé) : familles Prévu au devis, Dépensé, Marges, Heures ; chaque carte garde son clic et son explication.
- Seul chiffre nouveau : l'écart marge probable − marge prévue (deux valeurs déjà calculées) ; « Écart non calculable » si l'une manque.
- Aucun montant changé : mêmes expressions recopiées, contrôlé par `verif-phasage-kpi`. Pas de tableau sur les vrais chantiers : ces montants sont calculés dans le navigateur et ne sont pas lisibles par une requête ; l'absence d'écart est garantie par construction.
- Entrée : « Phasage : moins de cartes de chiffres, rangées par famille ».

### Tâche 6 — en ligne (n° 416)

- Courbe violette « Production générée (relevés) » sur le diagramme de la fiche chantier et de la page Opération, masquable par la légende ; dernier relevé de chaque mois ; mois sans relevé = trou.
- Opération : somme des logements seulement quand chacun a un relevé ce mois-là (sinon trou + phrase qui cite les logements manquants) ; logement terminé = production finale conservée.
- Source : relevés journaliers (`production_cumulee`), voir journal.
- Vrais chiffres, opération Fourmond (requête sur la base) :

| Mois | Production générée (opération) |
|---|---|
| Juillet | trou (seul FOURMOND 001 a un relevé) |
| Août | 0 € |
| Septembre | 12 890 € |
| Octobre | 57 689 € |
| Novembre | 82 854 € |
| Décembre (04-05/12) | 86 404 € |

Par logement au dernier relevé : 001 = 33 907 € / 40 421 € vendus ; 101 = 26 742 € / 33 900 € ; 102 = 23 216 € / 29 793 € ; Communs = 2 540 € / 5 917 €. Total 86 404 € / 110 031 € = 78,5 %, cohérent avec l'avancement affiché (78 %).
- Les six courbes existantes sont inchangées (vérifié par `verif-production-generee`).
- Entrée : « Diagramme financier : nouvelle courbe « Production générée » ».

### Tâche 2 — en ligne (n° 418)

- Onglet Tableau de bord : une seule liste « Logements et cycle de vie » (étapes, avancement — même chiffre que l'onglet Financier — et voyants Q · C · D de chaque logement ; pointillés si forcé à la main).
- Bandeau « Pilotage QCD de l'opération » : voyant global et par sommet = le plus mauvais des logements, avec les logements responsables cliquables ; gris jamais lu comme vert (« Incomplet ») ; À l'étude / Perdu / archivés exclus ; « Aucun logement en cours » si rien d'actif.
- Même calcul que la fiche chantier (même module, mêmes contrôles et réserves, mêmes corrections manuelles) ; sinon « QCD indisponible ».
- Vraies données Fourmond (base) : 4 logements en cours, 1 phasage chacun, **aucun contrôle de fin de groupe ni réserve** → Qualité « Non évaluée » sur les 4 ; le voyant global ne peut donc pas être vert tant qu'aucun contrôle n'est fait. ENEDIS (à l'étude) exclu.
- Aucun montant touché. Contrôle `verif-qcd-operation` ajouté.
- Entrée : « Page Opération : tableau de bord avec le cycle de vie et les voyants QCD ».

### Tâche 3 — en ligne (n° 419)

- Onglet Tableau de bord, après le cycle de vie et le QCD :
  - **Photo et avancement** : photo de la fiche du premier logement qui en a une (« Photo de … »), sinon « Pas encore de photo du bâtiment » avec un lien vers une fiche ; barre d'avancement de l'opération (même valeur que l'onglet Financier) et une barre par logement ; « Avancement non calculable » si aucun logement n'est chiffré.
  - **Localisation et notes** : carte et itinéraire de l'adresse de l'opération (même composant que la fiche, désormais partagé) ; notes de chaque logement en lecture avec « Modifier sur la fiche ».
  - **Check-list** : to-do des logements de l'opération (en retard, puis priorité, puis échéance) ; on peut les cocher ou en ajouter, avec les mêmes fonctions que Notes & To-do ; visible seulement pour ceux qui ont déjà accès à Notes & To-do (par défaut admin et conducteur). Aucun droit modifié.
- Vraies données Fourmond (base) : aucune photo, aucune note, aucune to-do sur les 4 logements → la page affiche les trois messages « pas encore… / aucune… ». Dans toute la base : 103 to-do (13 rattachées à un chantier), 12 photos, aucune note de chantier.
- Effet de bord : la bulle « Mes tâches » relit la liste juste avant d'écrire, et la recharge si un enregistrement échoue.
- Entrée : « Page Opération : tableau de bord — photo, avancement, localisation, notes et to-do ».

### Tâche 4 — en ligne (n° 420)

- Onglet Financier de l'opération : 4 cartes (Vendu HT, Budget restant, Marge prévue → marge probable avec l'écart, Heures = dérive avec heures réelles / prévues), même modèle que le Phasage (carte partagée).
- « Voir le détail des chiffres » : les 10 cartes d'avant, rangées par famille (Prévu au devis, Dépensé, Marges, Heures), avec les mêmes valeurs, explications et clics.
- Avertissements du diagramme en phrases courtes, à déplier pour voir les logements concernés. Aucun avertissement retiré. La phrase sur la production générée ne cite plus que les mois affichés.
- Aucun montant changé, vérifié par construction (`verif-operation-financier`).
- Repère, opération Fourmond, dernier relevé journalier (04/12 et 05/12) ; ce n'est pas une capture d'écran :

| Logement | Vendu HT | Budget restant | Marge à l'avancement | Marge à terminaison | Marge probable | Heures réelles / prévues |
|---|---|---|---|---|---|---|
| FOURMOND 001 | 40 421 € | 7 460 € | 945 € | 2 034 € | 1 001 € | 658 / 328 h |
| FOURMOND 101 | 33 900 € | 11 476 € | 5 498 € | 8 123 € | 7 721 € | 397 / 253 h |
| FOURMOND 102 | 29 793 € | 10 425 € | 3 848 € | 4 731 € | 3 687 € | 372 / 233 h |
| FOURMOND COMMUNS | 5 917 € | 3 517 € | 141 € | 924 € | −230 € | 58 / 50 h |
| **Total** | **110 031 €** | **32 878 €** | **10 432 €** | **15 812 €** | **12 179 €** | **1 485 / 864 h** |

- Entrée : « Page Opération : onglet Financier — 4 cartes, détail par famille, avertissements du diagramme clarifiés ».

### Tâche 5 — en ligne (n° 421)

- Nouveaux onglets de l'opération, dans l'ordre : Tableau de bord · **Facturation** · Financier · **Photo** · Chemin de fer · Planifier · Client et chargé d'affaires. Ils sont visibles pour ceux qui peuvent ouvrir les fiches chantier (même règle qu'avant ; aucun droit modifié).
- **Facturation** (lecture seule) : une ligne par logement (marché HT, facturé, encaissé, reste à facturer, % facturé, prochaine échéance, « Gérer sur la fiche ») et le total. « Total incomplet » avec les logements concernés si une valeur manque ; « Facturation illisible » si la lecture échoue, jamais des zéros. Les factures ProGBat non rattachées sont signalées sous le logement.
- **Photo** : photo du bâtiment, photos des équipes et preuves en image du cycle de vie, regroupées par logement puis par jour ; agrandissement au clic.
- Fourmond, reconstitution à partir de la base : vraies factures et vrais règlements passés dans les fonctions de la page, avec le vendu et l'avancement du relevé du 04/12. **À vérifier à l'écran** :

| Logement | Marché HT | Facturé HT | Encaissé | Reste à facturer | % facturé |
|---|---|---|---|---|---|
| FOURMOND 001 | 40 421 € | 34 358 € | 28 295 € | 6 063 € | 85 % |
| FOURMOND 101 | 33 900 € | 0 € (3 factures non rattachées) | 0 € | 33 900 € | 0 % |
| FOURMOND 102 | 29 793 € | 20 855 € | 20 855 € | 8 938 € | 70 % |
| FOURMOND COMMUNS | 5 917 € | 0 € (3 factures non rattachées) | 0 € | 5 917 € | 0 % |
| **Total** | **110 031 €** | **55 213 €** | **49 150 €** | **54 818 €** | — |

- Photos Fourmond : aucune photo du bâtiment, aucune preuve en image ; environ 1 332 photos des équipes (001 : 663, 101 : 212, 102 : 408, Communs : 49).
- Entrée : « Page Opération : onglets Facturation et Photo ».

### Tâche 7 — en ligne (n° 422)

- Fiche chantier : même menu que l'opération, sur ordinateur et sur téléphone. Onglets : Tableau de bord · Facturation · Financier · Photo · Suivi terrain. Les anciens onglets réservés au téléphone sont supprimés.
- Restent au-dessus du menu, quel que soit l'onglet : nom, statut, Marquer perdu, Préparation PDF, bandeau de la fiche sécurité.
- Tableau de bord dans l'ordre de François : Cycle de vie → QCD (passé sous la frise) → Photo et avancement → Localisation, notes du chantier, check-list des to-do du chantier, notes du terrain.
- Facturation, Financier et Photo : blocs d'origine déplacés tels quels (à retravailler en tâche 8). Nouveau : « Facturation indisponible » avec la marche à suivre si aucun phasage n'est lié.
- Inventaire avant / après : 19 sections, aucune perdue (détail dans la demande de fusion n° 422).
- Les liens arrivent sur le bon onglet : « Gérer sur la fiche » ouvre Facturation, la page Photo de l'opération ouvre Photo, les alertes ouvrent Financier, la notification « facture à émettre » ouvre Facturation.
- Aucun montant ni droit modifié. Entrée : « Fiche chantier : menu horizontal et tableau de bord ».

### Tâche 8 — en ligne (n° 423)

- Fiche chantier, onglet **Financier**, de haut en bas : 4 cartes (Vendu HT, Budget restant, Marge prévue → probable, Heures) avec « Voir le détail des chiffres » ; diagramme avec des avertissements courts ; budget et suivi des coûts, heures par ouvrage ; référence figée. Affiche « Chiffres indisponibles » au lieu d'un écran vide. Seul chiffre nouveau sur la fiche : le Budget restant, déjà calculé par le même module que le Phasage et l'opération.
- Onglet **Photo** : la galerie de l'opération, limitée au chantier. Tous les comptes rendus sont lus et triés sur la vraie date. FOURMOND 001 (base) : 132 comptes rendus et 663 photos ; l'ancienne galerie en montrait 120 et 621, et il manquait ceux du 01/10 au 02/11 à cause d'un tri alphabétique des dates. « Activité équipe récente » montre maintenant vraiment les derniers comptes rendus (du 03/12 au 25/11, au lieu de 30/11, 30/09, 29/10).
- Onglet **Facturation** : « Facturation illisible » avec un bouton « Réessayer » si la lecture échoue, au lieu d'un faux « aucune facture ».
- Aucun montant changé (vérifié par `verif-fiche-chantier-onglets-t8`). Entrée : « Fiche chantier : onglets Financier, Photo et Facturation retravaillés ».

### Tâche 10 — en ligne (n° 426)

- Bandeau sombre en haut de la page d'une opération, comme sur la Banque et la Validation : retour, nom (avec changement d'opération), adresse, logements, statut, Fiche sécurité, Exporter, client et chargé d'affaires.
- Six cases cliquables, qui ouvrent chacune leur onglet : Vendu HT, Avancement, Production générée (dernier mois lisible), Marge prévue → probable, Facturé / reste à facturer, voyant QCD. Elles affichent « … » pendant le chargement, et « incomplet », « illisible » ou « non calculable » si la donnée manque, jamais 0.
- Onglets en pastilles (partagés avec la fiche chantier) ; contenus en cartes ; sur téléphone, tableaux des logements et de la facturation affichés en cartes.
- Aucun chiffre recalculé : le bandeau range des valeurs déjà calculées (`verif-bandeau-operation`) ; `verif-operation-financier` passe sans modification.
- Entrée : « Page Opération : nouvelle présentation ».

### Tâche 11 — en ligne (n° 432)

- Fiche chantier : bandeau sombre (retour à l'opération, chemin, nom, statut, Marquer perdu, phasage lié, Préparation PDF), puis le bandeau de la fiche sécurité sur tous les onglets.
- Six cases cliquables : Vendu HT, Avancement, Production générée, Marge prévue → probable (la marge prévue de la fiche), Facturé, QCD du chantier (« forcé » si corrigé à la main). Pendant le chargement « … » ; si une donnée manque, le texte le dit, jamais 0.
- Contenus en cartes ; les sections secondaires sont repliables (ouvertes sur ordinateur, repliées sur téléphone) ; tableau des matériaux en cartes sur téléphone. Aucune section ne disparaît.
- La lecture de la facturation et des relevés est faite une seule fois puis partagée entre le bandeau et les onglets, sans requête supplémentaire. Aucun chiffre recalculé (`verif-bandeau-fiche-chantier`).
- Mise en ligne retardée par la limite de déploiements de Vercel : fusion le 05/12 à 04:29 UTC, en ligne le 05/12 à 22:13 UTC.
- Entrée : « Fiche chantier : nouvelle présentation ».

### Tâche 12 — en ligne (n° 437)

- Page d'accueil d'Opérations : bandeau sombre (explication, compteurs, « Ouvrir les Réglages » pour ceux qui y avaient droit), 5 cases de statut cliquables (À l'étude, En cours, Terminées, Perdues, Sans chantier), 3 cases pour l'onglet affiché (Vendu HT, Marge à l'avancement, Logements, avec « dont N sans chiffrage (hors total) »).
- Onglets en pastilles avec compteur ; une carte par opération (statut, logements, avancement — « non calculable » au lieu de 0 % —, vendu, marge à l'avancement, premiers logements).
- Aucun chiffre recalculé (`verif-liste-operations`). Entrée : « Opérations : nouvelle présentation de la liste ».

### Tâche 14 — en ligne (n° 439)

- Une case et une pastille de bandeau communes, utilisées par les 18 pages à bandeau sombre : Banque, Commandes à passer, Bilan, Validation, Opérations (liste et détail), Rapprochement factures, Encours fournisseurs, Heures des salariés, Planning semaine, fiche chantier, Justificatifs, Scanner un document, Tableau de bord, Notes & To-do, Espace ouvrier, États financiers, Phasage, Mes phases.
- La case est plus sombre que le fond, les petits textes sont presque blancs et un peu plus grands, les textes en couleur sont éclaircis et les halos de couleur atténués.
- Contraste mesuré, sans halo : petits textes de 4,5–4,7 à 11,6–12,1 ; titres des cases de 5,0–5,3 à 10,7–11,2 ; petits textes rouges de 3,3–3,6 à 9,6–10,1. Même dans le pire cas, les deux halos superposés au maximum, tout reste au-dessus de 7. Le contrôle `verif-contraste-bandeau` vérifie ces seuils.
- Aucun chiffre, texte ni clic modifié. Entrée : « Bandeaux : textes plus lisibles sur toutes les pages ».

## Synthèse du projet

**Ce qui a changé**
- **Page Opération** : un bandeau sombre en haut, avec 6 cases cliquables (Vendu, Avancement, Production générée, Marge prévue → probable, Facturé, voyant QCD), puis un menu en pastilles. Onglets : Tableau de bord (cycle de vie → QCD → photo et avancement → localisation, notes et check-list) · Facturation · Financier · Photo · Chemin de fer · Planifier · Client et chargé d'affaires. Les logements n'apparaissent plus trois fois. Sur téléphone, les tableaux s'affichent en cartes.
- **Liste des opérations** : bandeau, cases par statut, une carte par opération.
- **Fiche chantier** : le même bandeau, le même menu (Tableau de bord, Facturation, Financier, Photo, Suivi terrain) et le même ordre dans le tableau de bord ; les sections secondaires sont repliables.
- **Phasage** : 4 cartes de chiffres au lieu de 16, le reste dans le détail.
- **Diagramme financier** : nouvelle courbe « Production générée », issue des relevés journaliers.
- **Toutes les pages à bandeau (18 pages)** : textes du bandeau nettement plus lisibles (contraste des petits textes passé d'environ 4,6 à environ 12).
- **Pour les conducteurs** : tout se trouve au même endroit sur l'opération et sur le chantier, avec la check-list des to-do sur les deux pages ; bandeaux lisibles sur téléphone, y compris sur les écrans ouvriers.
- **Pour la direction** : les chiffres clés sont en haut de chaque opération et de chaque chantier ; un voyant QCD de l'opération (le plus mauvais de ses logements) ; la facturation de toute l'opération sur un seul tableau.
- **Aucun montant recalculé, aucun droit d'accès modifié, aucune migration.**

**Principaux chiffres (opération Fourmond, lus dans la base)** : production générée 86 404 € pour 110 031 € vendus (78,5 %) ; facturé 84 028 € à l'écran, après le rattachement des factures de FOURMOND 101 le 05/12 ; marge probable 12 179 € au relevé du 04/12.

**Points en suspens**
1. 4 factures ProGBat de Fourmond ne sont toujours rattachées à aucune échéance (1 sur 102, 3 sur Communs) : à rattacher depuis les fiches.
2. La marge prévisionnelle de la fiche chantier et celle du Phasage ne sont pas calculées de la même façon (écart antérieur au projet) : faut-il les aligner ?
3. Fourmond n'a aucun contrôle de fin de groupe : la qualité est donc « non évaluée » et le voyant global ne peut pas être vert.
4. Choix pris par défaut : une alerte de marge ou d'heures ouvre l'onglet Financier du chantier.
5. Le rendu des bandeaux n'a pas pu être regardé à l'œil depuis la session : à valider sur un téléphone.

**Entrées ajoutées dans le journal des mises à jour** :
- « Page Opération : menu horizontal et en-tête plus compact »
- « Phasage : moins de cartes de chiffres, rangées par famille »
- « Diagramme financier : nouvelle courbe « Production générée » »
- « Page Opération : tableau de bord avec le cycle de vie et les voyants QCD »
- « Page Opération : tableau de bord — photo, avancement, localisation, notes et to-do »
- « Page Opération : onglet Financier — 4 cartes, détail par famille, avertissements du diagramme clarifiés »
- « Page Opération : onglets Facturation et Photo »
- « Fiche chantier : menu horizontal et tableau de bord »
- « Fiche chantier : onglets Financier, Photo et Facturation retravaillés »
- « Page Opération : nouvelle présentation »
- « Fiche chantier : nouvelle présentation »
- « Opérations : nouvelle présentation de la liste »
- « Bandeaux : textes plus lisibles sur toutes les pages »
