# Projet : l'application bureau pensée pour le smartphone

Préparé par Claude le 12/12/2026 à la demande de François (« Il faut vraiment
qu'on revoie les pages de l'appli sur mobile, comme on vient de le faire pour
le planning. Il faut que l'appli soit ergonomique et réfléchie pour un usage
smartphone »). Découpage proposé dans la conversation, puis **validé par
François le 12/12/2026** (« Seulement bureau, ça me convient, tu peux le
faire ») : sections de François rédigées par Claude d'après cette réponse ;
Claude ne les modifie plus.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Les conducteurs de travaux et la direction utilisent l'application bureau
(Rénovation) depuis leur téléphone, sur le chantier et en déplacement.
Aujourd'hui, plusieurs pages y sont pénibles ou inutilisables : impossible de
descendre jusqu'en bas (cas du Planning et des Notes des ouvriers, corrigés
les 11 et 12/12/2026), boutons et filtres qui débordent de l'écran, boutons
trop petits pour le doigt, fenêtres qui ne tiennent pas dans l'écran.

But : chaque page bureau doit s'utiliser confortablement au doigt sur un
smartphone. Les pages dont on se sert sur le chantier sont repensées pour le
téléphone ; les pages de bureau restent au minimum lisibles et utilisables.

## Règles et invariants

- Aucun changement à l'affichage sur ordinateur, sauf correction d'un défaut
  évident (le noter au journal).
- Aucun calcul, aucun chiffre, aucune donnée modifiés : on change la façon
  d'afficher, pas ce qui est affiché. Mêmes informations, mêmes actions
  possibles sur téléphone que sur ordinateur (rien ne disparaît sur mobile
  sans être accessible autrement).
- Aucune modification des droits d'accès : qui voit quelle page ne change
  pas.
- Tout ce qui existe déjà pour le mobile (Planning semaine, barre du haut)
  est conservé et sert de référence.

## Hors périmètre

- L'espace ouvrier (pages `ouvrier-*`).
- Profero Invest et Profero Plan (division de bâtiments).
- Le portail client.
- Toute nouvelle fonctionnalité : on adapte l'existant au téléphone.

## Description des étapes

1. **Relevé de départ** — chaque page bureau passée en revue en format
   téléphone ; liste de ce qui bloque, page par page (on ne peut pas
   descendre, élément coupé, bouton trop petit, texte illisible).
2. **Base commune à toute l'application** — toutes les pages défilent, en-têtes
   et filtres passent à la ligne, boutons assez grands pour le doigt, fenêtres
   en plein écran sur téléphone, menu. Une seule correction qui règle une
   bonne partie des problèmes partout.
3. **Pages du chantier, repensées une par une pour le téléphone** :
   Opérations et fiche chantier (en deux temps), Alertes, Retours du terrain
   et Notes des ouvriers, Validation fin de journée et Heures des salariés,
   Bilan de semaine, Tableau de bord, Notes & To-do, Scanner un document,
   Planning mensuel.
4. **Pages de bureau** (chiffrage, états financiers, bibliothèques, banque,
   rapprochement, réglages…) — vérifiées lisibles et utilisables sur
   téléphone, sans être repensées.

Chaque étape est mise en ligne séparément.

## Validation automatique

(vide : règle par défaut de `CLAUDE.md`)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Fichier projet et validation des sections de François | en ligne | François | Réponse de François notée au journal (12/12/2026) | — |
| 1 | Relevé de départ : chaque page bureau examinée en format téléphone (390 px), défauts classés par page dans `docs/projets/appli-mobile-bureau-releve.md` ; le découpage des étapes 3 et 4 est ajusté d'après ce relevé | en ligne (avec le lot) | automatique (document seul) | Relevé couvrant toutes les pages bureau de `src/access.js` ; méthode de vérification visuelle retenue pour la suite, notée au journal | #638 |
| 2 | Base commune : défilement de toutes les pages, en-têtes / filtres qui passent à la ligne, cibles tactiles ≥ 40 px, fenêtres plein écran sous 640 px ; script `verif-mobile-socle.mjs` | en ligne | automatique | Contrôles verts ; chaque page du relevé marquée « défile » ; affichage ordinateur inchangé | #636 → lot #638 |
| 3 | Opérations : liste et accès à la fiche chantier sur téléphone | en ligne | automatique | Contrôles verts ; défauts du relevé pour cette page levés | #635 → lot #638 |
| 4 | Fiche chantier : onglets et blocs utilisables au doigt | en ligne | automatique | Idem | #635 → lot #638 |
| 5 | Alertes | en ligne | automatique | Idem | #628 |
| 6 | Retours du terrain et Notes des ouvriers | en ligne | automatique | Idem | #630 → lot #638 |
| 7 | Validation fin de journée et Heures des salariés | en ligne | automatique | Idem | #637 → lot #638 |
| 8 | Bilan de semaine | en ligne | automatique | Idem | #633 → lot #638 |
| 9 | Tableau de bord | en ligne | automatique | Idem | #631 → lot #638 |
| 10 | Notes & To-do | en ligne | automatique | Idem | #632 → lot #638 |
| 11 | Scanner un document | en ligne | automatique | Idem | #632 → lot #638 |
| 12 | Planning mensuel | en ligne | automatique | Idem | #629 → lot #638 |
| 4b | Fiche chantier et Opérations, onglets non revus : Financier, Facturation (fiche) ; Facturation, Chemin de fer, Planifier, Client (opération) ; blocs Exécution / Avenant / Check-list / Fiche sécurité | en ligne | automatique | Contrôles verts ; onglets listés traités | lot 2 #642 |
| 2b | Fenêtres : règle commune « plein écran sous 640 px » pour les ~70 fenêtres sans hauteur maximale ni défilement (relevé §fenêtres), conversion par lots de pages ; seuils mobiles alignés sur `useIsMobile` (860 px Planning commandes) | en ligne | automatique | Contrôles verts ; fenêtres du relevé tenant dans 390 × 844 (rendu fictif) | lot 2 #642 |
| 13a | Pages de bureau : Journal des MAJ, Justificatifs, Inventaire (contrôle) + défauts ordinateur de Suggestions de matériaux (ne défile pas) et Guide ouvrages (bas coupé) | en ligne | automatique | Plus aucun bloquant au relevé | lot 2 #642 |
| 13b | Réglages (onglets `.atab` 27 px, 19 fenêtres) | en ligne | automatique | Défauts du relevé levés | lot 2 #642 |
| 13c | Chiffrage et bibliothèques | en ligne | automatique | Idem | lot 2 #642 |
| 13d | Achats et finance (Commandes, Rapprochement, Encours, BL, Banque, États financiers) | en ligne | automatique | Idem | lot 2 #642 |
| 13e | Équipe, Qualité des comptes rendus, Planning commandes, Phasage, Plans | en ligne | automatique | Idem | lot 2 #642 |
| 14 | Synthèse de fin de projet | en ligne | — | Synthèse écrite ici et dans la conversation | — |

## Journal des décisions

- **12/12/2026** — Demande de François : revoir toutes les pages de
  l'application pour le smartphone, comme le Planning (PR #624). Demande trop
  grosse pour une session : découpage proposé en 4 étapes (relevé, base
  commune, pages chantier, pages bureau). Réponse de François : « Seulement
  bureau, ça me convient, tu peux le faire ». Périmètre : Rénovation bureau
  seulement (ni espace ouvrier, ni Invest, ni Plan, ni portail client).
- **12/12/2026** — Projet mené en parallèle : `regroupement-verifications.md`
  (réorganise les workflows de `.github/workflows/`). Chaque tâche de ce
  projet qui ajoute un script `verif-*` vérifie d'abord, sur `main`, comment
  ce projet-là range les vérifications (lot existant ou workflow dédié), pour
  ne pas défaire son travail.
- **12/12/2026** — Point d'attention : la vérification visuelle demande
  normalement d'ouvrir l'application connectée ; la session n'a pas
  d'identifiants. La tâche 1 choisit et note la méthode (lecture du code,
  rendu de composants avec données fictives comme les scripts `*-ecran`
  existants, etc.). Toute capture issue de données fictives est présentée
  comme telle.

- **12/12/2026** — Décision de François : « Toutes les tâches que tu peux
  faire en même temps, fais-le pour gagner du temps ». Dérogation à la règle
  « une tâche à la fois » de `CLAUDE.md` pour ce projet. Les tâches 2 à 12
  touchent des pages différentes et sont lancées en parallèle, chacune dans
  sa propre copie du dépôt et sa propre demande de fusion. Partage pour
  éviter les chevauchements : la tâche 2 (base commune) est la seule à
  modifier `src/App.jsx` et les composants partagés ; les tâches 3 à 12 ne
  modifient que les fichiers de leurs propres pages. Les tâches 3 et 4
  (Opérations et fiche chantier) sont confiées ensemble, car elles touchent
  les mêmes fichiers. Les fusions se font l'une après l'autre, chacune une
  fois ses contrôles verts ; les conflits sur le Journal des MAJ sont
  résolus à la fusion. La tâche 13 attend le relevé (tâche 1).

- **12/12/2026** — Les demandes de fusion des tâches 2 à 12 ajoutent toutes une
  entrée en tête du Journal des MAJ : chaque mise en ligne aurait créé un
  conflit et relancé les ~100 contrôles de toutes les autres. Elles sont
  regroupées en une seule demande de fusion (lot), une fois chacune
  terminée ; les demandes individuelles sont fermées. La tâche 5 (Alertes,
  #628) était déjà en ligne. Ajout de la tâche 4b (onglets de la fiche et de
  l'opération non revus par la tâche 3-4). Défauts aussi présents sur
  ordinateur (Suggestions de matériaux ne défile pas, bas du Guide ouvrages
  coupé) ajoutés à la tâche 13.
- **12/12/2026** — Retours de François sur deux idées hors périmètre, à lui
  proposer plus tard : filtres sur la page Alertes ; afficheur de photos dans
  la page (Notes des ouvriers) au lieu d'un nouvel onglet.

- **12/12/2026** — Relevé terminé (tâche 1, `appli-mobile-bureau-releve.md`) :
  33 pages, 31 défilaient déjà, 3 bloquants (Suggestions de matériaux, Guide
  ouvrages, fiche d'un compte rendu dans Validation) — tous traités par le
  lot #638 —, 63 gênants. Méthode de vérification visuelle retenue : rendu
  de l'application avec un faux Supabase et des données fictives (annexe A
  du relevé), captures nommées `*-fictif.png`. Tâche 13 découpée en 13a–13e
  comme le relevé le propose ; ajout de la tâche 2b (fenêtres), la base
  commune n'ayant pas posé de règle générale pour les fenêtres.

- **12/12/2026** — Lot #638 (tâches 1 à 12) en ligne : 117 contrôles verts,
  déploiement Vercel « success » ; ouverture de l'application non vérifiable
  depuis la session (hôte non autorisé par le réseau). À l'intégration, deux
  corrections : (1) la fusion automatique avait mélangé les entrées du
  Journal des MAJ — reconstruit, une entrée par tâche ; (2) quatre contrôles
  existants (barre d'onglets et bandeau d'Opérations et de la fiche) exigeaient
  les branchements d'origine `setOngletFiche` / `setOnglet` : rétablis, le
  retour au début de l'onglet sur téléphone passant par un crochet dédié.
- **12/12/2026** — Vague 2 (2b, 4b, 13a à 13e) lancée en parallèle avec un
  « contrat » commun pour les fenêtres (classes `fenetre-mobile-fond` /
  `fenetre-mobile`, définies par 2b) ; pour éviter les conflits, les tâches ne
  touchent plus au Journal des MAJ et n'ouvrent pas de demande de fusion : le
  pilote regroupe tout en un lot. Correctif ajouté à 2b : la règle mobile des
  champs (vague 1) imposait un retrait gauche qui faisait passer le texte sous
  l'icône des listes déroulantes.
- **12/12/2026** — Constat hors projet : `verif-analyse-commande-session.mjs`
  échoue (9/10) sur `main`, déjà avant la vague 1 ; il n'est branché dans aucun
  workflow (liste des scripts non branchés du projet regroupement-verifications).
  Non modifié.
- **12/12/2026** — Lot 2 #642 (2b, 4b, 13a à 13e) en ligne : 32 contrôles
  verts, déploiement Vercel « success ». Le seuil téléphone du Planning
  commandes passe de 860 à 767 px, comme le reste de l'application. Projet
  terminé.

## Comptes rendus

### Lot #638 — tâches 1 à 12 (en ligne le 12/12/2026)

Relevé de départ, base commune (menu du bas, bouton « Mes tâches », champs et
boutons au doigt, défilement de toutes les pages), Opérations et fiche
chantier, Alertes (#628), Retours du terrain et Notes des ouvriers, Validation
et Heures, Bilan de semaine, Tableau de bord, Notes & To-do, Scanner, Planning
mensuel. 117 contrôles verts. Les 3 bloquants du relevé sont levés.

### Lot 2 #642 — tâches 2b, 4b, 13a à 13e (en ligne le 12/12/2026)

Fenêtres qui s'ouvrent depuis le bas de l'écran et tiennent dans le téléphone ;
tous les onglets de la fiche chantier et de l'opération ; Journal des MAJ,
Justificatifs, Inventaire, Suggestions de matériaux et Guide ouvrages (ces deux
derniers corrigés aussi sur ordinateur) ; Réglages ; Chiffrage et
bibliothèques ; Achats et finance ; Équipe, Qualité des comptes rendus,
Planning commandes, Phasage et Plans. 32 contrôles verts. Correction au
passage : le texte des listes déroulantes ne passe plus sous leur icône.

### Synthèse de fin de projet (tâche 14)

**Ce qui a changé.**
- Conducteurs de travaux : toutes les pages bureau se consultent et se
  remplissent sur téléphone — Opérations et fiche chantier (onglets toujours à
  portée de doigt, retour à la liste là où on l'avait laissée), Alertes,
  Retours du terrain, Notes des ouvriers, Validation fin de journée, Bilan de
  semaine, Planning mensuel, Notes & To-do, Scanner, Achats.
- Ouvriers : rien ne change pour eux directement (espace ouvrier hors
  périmètre) ; leurs notes, retours et heures sont plus faciles à traiter par
  le bureau depuis un téléphone.
- Direction : Tableau de bord, États financiers, Chiffrage, Réglages et
  Équipe utilisables sur téléphone ; les tableaux très larges défilent dans un
  cadre.
- Commun : les fenêtres s'ouvrent depuis le bas de l'écran et ne dépassent
  plus ; boutons et onglets à taille de doigt ; le bouton « Mes tâches » ne
  cache plus les boutons de la page.

**Chiffres avant / après** (relevé du 12/12/2026, mesures sur l'application
rendue avec des données fictives — aucune donnée réelle) : 33 pages
examinées ; défauts bloquants 3 → 0 ; pages qui défilent jusqu'en bas 31 → 33 ;
63 défauts gênants traités par les lots ; environ 70 fenêtres sans hauteur
maximale ramenées à la règle commune. Pas de chiffre financier touché.

**Points en suspens.**
- Idées de François à reprendre plus tard : filtres sur la page Alertes ;
  afficheur de photos dans la page Notes des ouvriers.
- Quelques fenêtres partagées non adaptées (clients ProGBat, « Marquer
  perdu » des composants commerciaux) ; seuils 768 / 640 px encore présents
  dans deux écrans (Opérations/fiche, Chemin de fer) ; tableaux larges (États
  financiers Achat, Tickets) qui défilent dans un cadre.
- Ouverture de l'application en ligne non vérifiable depuis la session.
- Hors projet : `verif-analyse-commande-session.mjs` échoue sur `main`.

**Entrées ajoutées au Journal des MAJ** (16) : Alertes ; Planning mensuel ;
Retours du terrain et Notes des ouvriers ; Tableau de bord ; Notes & To-do et
Scanner ; Bilan de semaine ; Opérations et fiche chantier ; Bureau sur
téléphone (menu du bas, « Mes tâches », champs) ; Validation et Heures ;
Fenêtres communes ; Journal des MAJ, Justificatifs, Inventaire, Suggestions,
Guide ouvrages ; Réglages ; Chiffrage et bibliothèques ; Achats et finance ;
Équipe, Qualité des comptes rendus, Planning commandes, Phasage et Plans ;
Fiche chantier et opération (tous les onglets).
