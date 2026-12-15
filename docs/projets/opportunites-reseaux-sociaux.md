# Projet : Opportunités — publication sur les réseaux sociaux

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».
Projet précédent (socle du module) : `docs/projets/opportunites-investisseurs.md`.

> **Statut : validé par Matthieu le 09/12/2026** (réponses aux 4 questions de
> l'audit, voir journal). Les sections « Objectif métier » à « Validation
> automatique » sont désormais les siennes : Claude ne les modifie plus.

---

## Audit du 09/12/2026 (Claude)

### Ce qui existe déjà (en ligne depuis le 01/12/2026)

| Brique | État | Utile pour les réseaux ? |
|---|---|---|
| Opportunité créée depuis un bien du stock, parcours en 6 étapes, checklist, validation admin/direction, version figée 30 jours | en ligne | oui : garantit qu'on ne publie qu'une version validée |
| Données publiques filtrées côté serveur (jamais adresse, vendeur, agence, prix négocié, notes) | en ligne | oui : socle de confidentialité à garder |
| Image de diffusion **1080 × 1350** (variante A Prestige) | en ligne | oui pour Instagram, Facebook, LinkedIn (fil) ; **non** pour les stories et les aperçus de lien |
| Texte de publication : **2 formats** (WhatsApp ; LinkedIn / e-mail) | en ligne | partiel : rien pour Instagram, Facebook, stories ; pas de hashtags ; pas d'accroche « 2 premières lignes » LinkedIn |
| Fiche commerciale, mémorandum PDF 4–6 pages | en ligne | oui en pièce jointe (LinkedIn document, e-mail), pas en publication |
| Page publique `/o/:jeton` + formulaire « Je suis intéressé » + aperçu de lien (WhatsApp, Facebook, LinkedIn, X) | en ligne | oui, c'est la cible des liens publiés |
| Registre des diffusions (canaux : WhatsApp, LinkedIn, e-mail, groupe, salon, autre) | en ligne | partiel : pas de Facebook, Instagram, TikTok ; saisie 100 % manuelle |
| Tableau de bord et analyses par canal | en ligne | partiel : un prospect arrivé par la page est noté « page », sans savoir de quel réseau il vient |

### Usage réel (requête sur la base du 09/12/2026, lecture seule)

- 2 opportunités au total : 1 archivée, 1 convertie ; aucune en commercialisation.
- 0 support généré, 0 diffusion déclarée, 0 page publique active, 0 demande reçue,
  0 intérêt enregistré.

**Lecture :** le module est complet sur le papier mais n'a jamais servi à publier.
Avant d'ajouter des fonctions, il faut que le chemin « bien validé → publication »
soit assez court pour être utilisé chaque semaine.

### Manques constatés pour publier sur les réseaux

1. **Formats d'image.** Un seul format (1080 × 1350). Manquent : story 1080 × 1920
   (Instagram, Facebook, statut WhatsApp), carré 1080 × 1080, paysage 1200 × 627
   (LinkedIn, Facebook, aperçu de lien) et **carrousel** (3 à 6 visuels : photo,
   chiffres clés, points forts, appel à l'action) — c'est le format qui
   fonctionne le mieux sur Instagram et LinkedIn pour de l'immobilier.
2. **Aperçu de lien.** L'aperçu WhatsApp / LinkedIn / Facebook montre la photo brute
   (`pagePublique.mjs`, `balisesOpenGraph`), pas un visuel aux couleurs Profero avec
   les chiffres. Aucun format 1200 × 630 n'existe pour cela.
3. **Textes par réseau.** Pas de version Instagram (pas de lien cliquable : « lien
   en bio » ou « écrivez-nous en message »), Facebook (groupes d'investisseurs),
   LinkedIn (accroche avant « voir plus », 3 à 5 hashtags), story (une phrase).
   Pas de bibliothèque de hashtags réglée par l'admin. Pas de contrôle de longueur
   par réseau (seul WhatsApp est contrôlé).
4. **Traçabilité de la source.** Le même lien sert partout : un investisseur qui
   remplit le formulaire est noté « page », sans savoir s'il vient de LinkedIn,
   d'un groupe Facebook ou d'Instagram. Impossible de savoir quel réseau rapporte.
5. **Canaux du registre.** Facebook, Instagram et TikTok n'existent pas comme canal
   (contrainte en base sur `invest_opportunite_diffusions.canal` et
   `invest_opportunite_interets.canal`) : une migration sera nécessaire.
6. **Geste de publication.** Il faut télécharger l'image, copier le texte, ouvrir
   le réseau, puis revenir déclarer la diffusion : 4 gestes, aucun lien entre eux.
   Pas de « kit de publication » en un téléchargement, pas de partage direct depuis
   le téléphone.
7. **Risque de confidentialité propre aux réseaux.** Une photo de façade ou de rue
   peut suffire à retrouver l'adresse, qui ne doit jamais être publique. Aucun
   point de checklist ne le vérifie aujourd'hui.

### Ce que nous recommandons de NE PAS faire maintenant

- **Publication automatique par les API LinkedIn / Meta.** Elle impose une
  validation des applications par LinkedIn et Meta (plusieurs semaines,
  conditions strictes), des jetons à renouveler, et elle ne fonctionne pas pour
  les groupes Facebook ni WhatsApp. Le gain est faible tant que le volume reste de
  quelques opportunités par mois. Proposé en dernière étape, optionnelle.

---

<!-- Sections de Matthieu : Claude ne les modifie jamais. -->

## Objectif métier

Une opportunité validée doit pouvoir être publiée sur LinkedIn, Facebook
(page et groupes), Instagram et WhatsApp en quelques minutes, avec des visuels
et des textes adaptés à chaque réseau, aux couleurs du Groupe Profero, sans
ressaisie. Chaque investisseur qui répond doit être rattaché au CRM avec le
réseau qui l'a amené, pour savoir quel canal rapporte des clients.

## Règles et invariants

- Toutes les règles du projet `opportunites-investisseurs.md` restent vraies :
  seule une version validée se publie ; données publiques par liste blanche côté
  serveur ; jamais d'adresse, vendeur, agence, prix négocié ni notes ; mention
  « estimations prévisionnelles non garanties » sur chaque visuel et chaque texte,
  sans possibilité de la retirer ; charte fixe (bleu nuit et or), réglée par
  l'admin seulement.
- Aucun chiffre recalculé pour les réseaux : les visuels et textes lisent les
  données publiques déjà figées dans la version validée.
- Une donnée « à confirmer » n'apparaît jamais comme un chiffre sur un réseau.
- Un support déjà publié n'est jamais modifié en silence.

## Hors périmètre

- Profero Rénovation, l'espace ouvrier, le portail client.
- TikTok (réponse de Matthieu du 09/12/2026).
- Rédaction assistée par IA des textes (reportée).
- Publicité payante (Meta Ads, LinkedIn Ads).
- Publication automatique par API (étape 5 optionnelle, sur décision séparée).

## Description des étapes

1. **Formats d'image** — story 1080 × 1920, carré 1080 × 1080, paysage
   1200 × 627, en plus du 1080 × 1350 ; le paysage devient l'image d'aperçu des
   liens (WhatsApp, LinkedIn, Facebook).
2. **Visuels de projection** (ajout du 09/12/2026, décision de Matthieu) —
   plan de répartition des lots aux couleurs Profero, tiré des lots de la
   version validée (« Plan indicatif, surfaces estimées ») ; import de rendus
   (architecte, home staging virtuel, croquis) ; puis, en essai, rendus générés
   par un service d'images à partir des photos intérieures (sans adresse).
   Tout visuel de projection porte, incrustée et non retirable, la mention
   « Visuel de projection, non contractuel » ; il n'est jamais confondu avec une
   photo réelle et chaque opportunité garde au moins une photo réelle.
3. **Carrousel** — 3 à 6 visuels enchaînés (photo et titre, chiffres clés,
   plan des lots, rendu après travaux, points forts, appel à l'action), en images et en
   PDF (document LinkedIn).
4. **Textes par réseau** — LinkedIn, Facebook, Instagram, story, WhatsApp ;
   liste fixe de hashtags réglée par l'admin (pas de hashtags libres par
   opportunité) ; longueur contrôlée par réseau.
5. **Kit de publication et suivi de la source** — un écran « Publier » par
   réseau (visuel + texte prêts, bouton copier, téléchargement du kit complet,
   partage direct depuis le téléphone) ; un lien par réseau pour savoir d'où
   vient chaque demande ; canaux Facebook et Instagram ajoutés ; diffusion
   déclarée en un clic ; analyses par réseau.
6. **(Optionnel, décision séparée)** Publication directe sur la page LinkedIn et
   la page Facebook / Instagram du groupe par leurs API.

## Validation automatique

- Règle par défaut de `CLAUDE.md`, avec les arrêts obligatoires.
- Arrêt en fin d'étape 1, d'étape 2 et d'étape 5 : démonstration à Matthieu sur une vraie
  opportunité validée.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Validation du projet par Matthieu (sections ci-dessus + 4 questions du journal) | en ligne (validé le 09/12/2026) | arrêt | réponses notées dans le journal | |
| 1 | Formats story, carré, paysage (modules purs + aperçu dans l'éditeur + PNG) | en ligne (09/12/2026 ; 63 contrôles verts ; déploiement Vercel terminé ; application ouverte sans erreur) | auto | PNG aux dimensions exactes ; mention prévisionnelle présente sur chaque format ; aucune clé interdite (contrôle `verif-invest-opportunites-formats`, données fictives) | #475 |
| 2 | Image paysage utilisée comme aperçu de lien (`og:image`) de la page publique | en ligne (09/12/2026 ; accord de Matthieu « OUI » ; 69 contrôles verts ; déploiement terminé ; jeton inconnu → 404 vérifié en production) | **arrêt (surface publique)** | l'aperçu ne contient que des données publiques ; page désactivée → 404 inchangé | #481 |
| 3 | Point de checklist « Aucune photo ne permet de retrouver l'adresse » (coché à la main) | en ligne (09/12/2026 ; 64 contrôles verts ; déploiement terminé ; application ouverte sans erreur) | auto | envoi en validation refusé tant qu'il n'est pas coché | #478 |
| 3b | Photos de l'opportunité : ajouter depuis l'ordinateur ou depuis Google Drive (fichier copié dans le dossier Photos du bien, puis sélectionnable) | en ligne (09/12/2026 ; 75 contrôles verts ; déploiement terminé ; application ouverte sans erreur) | auto | contrôle (données fictives) : seuls les images sont acceptées ; le fichier arrive dans `biens/{id}/photos/` ; aucune policy ni bucket modifié | #488 |
| 3c | Supports : référence du bien (Stock de biens, ex. PFI-0161) dans le bandeau ; carte Google de la ville sous le nom de la ville ; « Logements après travaux » au lieu de « Lots créés » ; mensualité sans « + » | en ligne (09/12/2026 ; 73 contrôles verts ; déploiement terminé ; application ouverte sans erreur) | auto | contrôle (données fictives) : référence du bien dans le bandeau de chaque support ; carte construite à partir de la ville seule (jamais latitude/longitude du bien) ; repli sans carte ; aucune donnée interdite #491 |
| 3d | Retour en arrière : « Annuler la réservation » (réservée → en commercialisation) et « Retirer de la commercialisation » (en commercialisation → validée), admin et direction, motif obligatoire, tracé dans le journal | en ligne (09/12/2026 ; 79 contrôles verts ; déploiement terminé ; application ouverte sans erreur) | auto | contrôle (données fictives) : seuls ces deux retours sont ouverts ; motif vide refusé ; commercial / conseiller refusés ; événement écrit avec le motif ; page publique hors commercialisation → 404 inchangé #500 |
| 3e | **Nouvelle version à la demande** : bouton « Préparer une nouvelle version » sur une opportunité validée ou en commercialisation, même sans changement du bien (admin/direction), pour ajouter des photos ou profiter des nouveaux supports | en ligne (09/12/2026 ; 80 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #501 | mise en ligne seule | bouton visible et actif sur OPP-2026-0003 ; version 1 inchangée ; nouvelle version en préparation, diffusion bloquée jusqu'à validation ; `verif-*` vert | |
| 3f | **Fiche commerciale mise en page A4** : tient sur une page quand c'est possible (resserrage raisonnable), sinon découpée proprement en autant de pages A4 que nécessaire, jamais un bloc coupé ; en-tête court, pied avec mention prévisionnelle et « page n / N » sur chaque page ; même mise en page à l'écran, à l'impression et dans le PDF | en ligne (10/12/2026 ; 81 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #507 | mise en ligne seule | contrôle (données fictives) : fiche courte → 1 page ; légèrement longue → 1 page resserrée ; longue → 2 pages sans bloc coupé, mention sur chaque page ; fichiers déjà générés inchangés ; `verif-*` vert | |
| 3g | **Carte : même clé Google que la carte du Stock de biens** (module partagé de clé, une seule source) | en ligne (10/12/2026 ; 83 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #511 | mise en ligne seule | carte du Stock inchangée ; fiche : clé du Stock utilisée ; `verif-*` vert | |
| 3h | **Carte du conseiller sur les supports** : coordonnées (et carte : photo, téléphone pro, WhatsApp, prise de rendez-vous) du conseiller du bien (`invest_biens.conseiller_profero`), figées à la validation ; à défaut, coordonnées générales des Réglages | en ligne (10/12/2026 ; 85 contrôles verts ; migration appliquée et vérifiée ; déploiement terminé ; application ouverte sans erreur) #515 | arrêt levé par Matthieu le 10/12 (surface publique + lecture des cartes par la direction) ; migration additive vérifiée | fiche OPP-2026-0003 avec la carte de Benjamin Suaudeau ; bien sans conseiller → coordonnées générales ; aucune donnée de carte lisible par un commercial hors de sa fiche validée | |
| 3i | **Correctifs fiche après démonstration v2** : encadré « Recevoir le dossier complet » coupé en bas quand la carte du conseiller y figure ; téléphone affiché au format 06 37 35 02 62 | en ligne (10/12/2026 ; 83 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #517 | mise en ligne seule | rendu de la vraie version 2 de OPP-2026-0003 : encadré entier, pagination juste ; `verif-*` vert | |
| 3j | **Formulaire « Je suis intéressé »** : nom, prénom, e-mail ET téléphone obligatoires (page et serveur) ; ville et secteur identiques affichés une seule fois | en ligne (10/12/2026 ; 84 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #520 | mise en ligne seule (demande explicite de Matthieu ; resserrement de la surface publique) | formulaire refusé sans l'un des 4 champs, côté page et côté serveur ; « Sablé-sur-sarthe » une seule fois ; `verif-*` vert | |
| 3k | **E-mails du formulaire** : confirmation au prospect (titre, référence, carte du conseiller, mention ; jamais l'adresse ; message du prospect non recopié ; une par adresse et opportunité sur 24 h) + demande complète au conseiller (adresse figée, uniquement @groupe-profero.com, réponse directe au prospect) en copie à contact@groupe-profero.com ; demande enregistrée d'abord, échec d'envoi visible dans « Demandes reçues » | en ligne (10/12/2026 ; 87 contrôles verts ; migration appliquée et vérifiée ; déploiement terminé ; application ouverte sans erreur) #521 — essai réel réussi le 10/12 (demande de 12 h 37, confirmation + demande envoyées, sans erreur ; base et Gmail concordent) | arrêt levé par Matthieu le 10/12 (demande explicite, domaine vérifié) ; migration additive vérifiée | demande test → 2 e-mails reçus ; échec simulé → visible ; `verif-*` vert | |
| 3l | **Choix des informations publiées par opportunité** (blocs activables, figés à la validation, mêmes partout) | en ligne (10/12/2026 ; 85 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #523 (tableau validé par Matthieu le 10/12 ; points d'attention, mention prévisionnelle, validité et « adresse communiquée aux investisseurs qualifiés » toujours affichés) | arrêt levé par Matthieu le 10/12 | blocs retirés absents de tous les supports et de la page publique (liste blanche serveur) ; blocs obligatoires non retirables ; versions validées inchangées ; `verif-*` vert | |
| — | **Démonstration fin d'étape 1** | faite (10/12/2026, version 2 de OPP-2026-0003 : fiche, page publique, formulaire ; restent l'essai réel des e-mails 3k et la vignette WhatsApp) | arrêt | | |
| P1 | Plan de répartition des lots (visuel aux couleurs Profero depuis les lots de la version validée, mention « Plan indicatif, surfaces estimées ») | en ligne (10/12/2026 ; 84 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #524 | auto | aucun lot inventé ; lot sans surface → « surface à confirmer » ; mention présente (données fictives) | |
| 3m | **Carte du conseiller flottante sur la page publique** : barre fixe en bas sur téléphone (photo + Appeler / WhatsApp / Rendez-vous), bulle sur ordinateur qui s'ouvre en carte complète ; logo + coordonnées générales si la carte n'est pas publiée ; apparaît après le premier écran, cachée pendant le formulaire | en ligne (10/12/2026 ; 84 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #525 | auto (mêmes données publiques figées, aucun champ nouveau) | aucune donnée non publiée affichée ; carte décochée → coordonnées générales ; rien ne masque le formulaire ; `verif-*` vert | |
| P2 | Import de rendus de projection : nature « projection » distincte des photos réelles, mention incrustée non retirable, checklist « au moins une photo réelle » | en ligne (10/12/2026 ; 88 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #527 | auto (arrêt si migration ou bucket touché) | un rendu ne peut pas être marqué photo réelle ; mention présente sur tous les supports qui l'utilisent | |
| P3 | Essai : rendu « après travaux » généré par un service d'images à partir d'une photo intérieure | en ligne (10/12/2026 ; 92 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #529 — essai réel réussi le 10/12 (après alimentation du prépaiement Gemini) | **arrêt (choix du service, clé, coût)** | mention incrustée ; aucune photo extérieure envoyée ; coût par image affiché | |
| P2b | **Visuel de projection autorisé en photo principale** (opportunité, supports, page publique, aperçu de lien), mention toujours incrustée et lisible ; checklist : au moins une photo réelle dans la sélection (plus « en photo principale ») ; message clair quand le crédit Gemini est épuisé | en ligne (10/12/2026 ; 92 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #543 | auto (règle de Matthieu inchangée : mention + au moins une photo réelle) | rendu en principale → mention visible sur chaque support et dans l'aperçu de lien ; sélection sans photo réelle → checklist bloquante ; `verif-*` vert | |
| P2c | **Aperçu de lien** : mention écrite « Visuel de projection non contractuel · » en tête de la description quand l'image d'aperçu est un rendu ; majuscules des villes composées (« Sablé-sur-Sarthe ») | en ligne (10/12/2026 ; 93 contrôles verts ; déploiement terminé ; application ouverte ; aperçu réel vérifié) #546 | arrêt levé par Matthieu le 10/12 (surface publique) | description préfixée seulement si rendu ; ville correctement capitalisée sur tous les supports ; `verif-*` vert | |
| — | **Démonstration fin d'étape 2** | faite (10/12/2026 : rendu IA généré et gardé, rendu en principale, version 4 validée, vignette WhatsApp) | arrêt | | |
| 4 | Carrousel 3 à 6 visuels (PNG) + PDF document LinkedIn | en ligne (10/12/2026 ; 94 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #550 | auto | nombre de visuels selon les données disponibles ; aucun visuel vide | |
| 5 | Textes par réseau + bibliothèque de hashtags dans les réglages admin + longueurs | en ligne (10/12/2026 ; 95 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #552 | auto | longueur sous la limite de chaque réseau ; mention présente ; aucun lien dans le texte Instagram | |
| 6 | Canaux Facebook et Instagram (migration : élargit deux contraintes) | en ligne (10/12/2026 ; 97 contrôles verts ; migration appliquée et vérifiée ; déploiement terminé ; application ouverte sans erreur) #554 | auto (migration additive vérifiée) | anciennes lignes intactes ; nouveaux canaux acceptés | |
| 7 | Lien par réseau (`/o/:jeton?c=linkedin`) et canal enregistré sur la demande reçue | en ligne (11/12/2026 ; 100 contrôles verts ; migration appliquée et vérifiée ; déploiement terminé ; application ouverte ; aperçu avec `?c=` vérifié) #557 | **arrêt (surface publique)** | une demande arrivée par le lien LinkedIn porte le canal LinkedIn ; canal inconnu → « page » | |
| 8 | Écran « Publier » : par réseau, visuel + texte + copier + kit à télécharger + partage depuis le téléphone + « J'ai publié » pré-rempli | en ligne (11/12/2026 ; 98 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #560 | auto | diffusion déclarée en un clic avec le bon support et le bon canal | |
| 9 | Analyses par réseau (demandes, intérêts, conversions) | en ligne (11/12/2026 ; 98 contrôles verts ; déploiement terminé ; application ouverte sans erreur) #563 | auto | la somme par réseau retrouve le total du tableau de bord | |
| 3n | **Mention « Visuel de projection » sans chevauchement** : jamais sur le logo Profero, la ville, le titre ou la référence, sur tous les supports (fiche, mémorandum, image 4 formats, carrousel, page publique) ; en plus, carte de la ville centrée sur la commune sur la page publique et bouton « Appeler » lisible sur téléphone | en ligne (#678) | auto | aucune intersection entre la mention et le logo / la ville / le titre (mesure des boîtes) ; `verif-*` vert | |
| 3o | **Page publique sans bande coupée** : sur la page publique, la bande « Visuel de projection, non contractuel » dessinée dans le fichier d'un visuel de projection n'est plus affichée (rognée à l'affichage) ; la mention de la page reste sur chaque visuel de projection ; le fichier, l'aperçu de lien et les supports gardent leur bande | en ligne (#682) | auto | sur la vraie page de Sablé (iPhone) plus aucun texte coupé sous la photo, mention de la page présente ; `verif-*` vert | |
| — | **Démonstration fin d'étape 4** | en attente de François (Matthieu) : publication réelle de OPP-2026-0003 depuis l'écran Publier | arrêt | | |

## Journal des décisions

- **09/12/2026** — Audit réalisé (voir section « Audit »). Questions posées à
  Matthieu, réponse attendue :
  1. Réseaux prioritaires : LinkedIn, Facebook (page + groupes), Instagram,
     WhatsApp — faut-il ajouter TikTok ?
  2. Publication manuelle assistée (kit + copier + partage téléphone) d'abord,
     API LinkedIn / Meta plus tard seulement si le volume le justifie : d'accord ?
  3. Photos de façade / de rue autorisées sur les réseaux, sous réserve d'un point
     de checklist « ne permet pas de retrouver l'adresse » ?
  4. Hashtags : liste fixe réglée par l'admin (ex. #investissementimmobilier
     #Angers #rendementlocatif), ou libres par opportunité ?
- **09/12/2026** — Réponses de Matthieu : (1) pas de TikTok ; (2) oui, publication
  manuelle assistée d'abord ; (3) oui, photos de façade / rue autorisées avec le
  point de checklist ; (4) liste fixe de hashtags réglée par l'admin. Projet
  validé ; sections de Matthieu mises au propre en conséquence (TikTok retiré,
  hashtags fixes). Démarrage de la tâche 1.
- **09/12/2026** — Proposition de Matthieu : « photos de synthèse ou plan fictif
  qui donnent envie ». Réponses de Matthieu : (1) oui à plan des lots + import
  de rendus maintenant, génération par IA en essai ensuite ; (2) oui à l'envoi
  des photos intérieures (sans adresse) à un service d'images payant ; (3) oui à
  la mention « Visuel de projection, non contractuel » incrustée et non
  retirable. Plan modifié : nouvelle étape 2 « Visuels de projection » (tâches
  P1 à P3) insérée avant le carrousel, qui reprendra plan et rendus. Raison :
  donner envie sans présenter une projection comme une photo réelle.
- **09/12/2026** — Tâche 1, choix du sous-agent acceptés : paysage plafonné à 3
  chiffres clés ; carré et paysage avec l'appel « Recevoir le dossier » en pied ;
  format choisi non mémorisé dans l'opportunité (registre seulement, variantes
  `A`, `A-story`, `A-carre`, `A-paysage`, sans migration). Compilation et rendu
  réel des polices non vérifiés en local : GitHub et la démonstration font foi.
- **09/12/2026** — Ordre modifié : la tâche 3 (point de checklist photos) passe
  avant la tâche 2 (aperçu de lien). Raison : la tâche 2 touche la page publique
  et impose un arrêt avant mise en ligne ; la tâche 3 peut partir seule.
- **09/12/2026** — Question de Matthieu : peut-on revenir en arrière quand une
  opportunité est commercialisée ou réservée ? « Si non il le faut. » Constat :
  non (`transitions.mjs` : marche avant seulement ; suspendre ramène au même
  statut ; archiver est définitif). Tâche 3d ajoutée. Choix de Claude, à
  confirmer à la démonstration : deux retours seulement, réservés à admin et
  direction (mêmes rôles que la validation), motif obligatoire, événement au
  journal. « Convertie » reste définitive (non demandé). Aucune migration : la
  base ne contrôle que la validation des versions. La page publique n'est
  servie qu'en commercialisation : un retrait la rend introuvable (404).
- **09/12/2026** — Retours de Matthieu sur la fiche commerciale OPP-2026-0003
  (bien PFI-0161, validée) : (1) ajouter une carte de la ville dans l'espace
  vide sous la localisation — choix de Matthieu : **vraie carte Google** (carte
  aux couleurs Profero proposée et écartée) ; (2) afficher dans le bandeau,
  après « Stratégie · Opportunité investisseur », la **référence du bien dans
  le Stock de biens** (`invest_biens.reference_interne`), pour la repérer lors
  d'un appel client : ajout de ce champ à la liste blanche des données
  publiques, **décision explicite de Matthieu** (la liste du 01/12/2026 ne le
  contenait pas) ; (3) « OUI » à « Logements après travaux » à la place de
  « Lots créés » (4 − 1 existant = 3 lisait comme une erreur face au titre
  « 4 lots ») ; (4) mensualité affichée sans « + ». Tâche 3c ajoutée. Carte :
  image Google Maps Static centrée sur le **nom de la ville** (jamais les
  coordonnées du bien, qui révéleraient l'adresse), clé Google Maps existante,
  attribution Google conservée, repli sans carte. Prérequis possible côté
  Matthieu : activer « Maps Static API » sur la clé.
- **09/12/2026** — Demande de Matthieu pendant la préparation de la
  démonstration (bien PFI-0161, simulation à 4 lots) : pouvoir choisir les
  photos de l'opportunité aussi depuis Google Drive ou l'ordinateur, pas
  seulement parmi les photos du bien. Tâche 3b ajoutée avant la démonstration.
  Choix : le fichier est copié dans le dossier Photos du bien (bucket
  `invest-documents`, déjà utilisé), il devient donc aussi visible dans les
  documents du bien, sans nouvelle table, bucket ni policy. Le Drive existant ne
  fait que des liens (`invest_drive_links`) : ici le fichier doit être
  téléchargé (droit `drive.readonly` déjà demandé) pour être figé dans la
  version validée.
- **09/12/2026** — Réponse de Matthieu à la tâche 2 (surface publique) :
  « OUI ». Mise en ligne (#481).
- **09/12/2026** — Après la fusion de #475, le renvoi forcé de la branche
  `claude/blissful-mendel-q8k2li` a été refusé par la configuration : travail
  poursuivi sur une nouvelle branche partie de `main`
  (`claude/opportunites-reseaux-179683027622615`), sans contournement.
- **09/12/2026** — Réponses de Matthieu sur le retour en arrière : réservé à
  admin et direction (déjà le cas : `ROLES_VALIDATION`, super_admin compris),
  pas de retour depuis « convertie » (déjà le cas). Aucune modification.
- **09/12/2026** — Démonstration, premier passage (captures de Matthieu) : la
  version 1 de OPP-2026-0003 a été validée à 16:33 UTC, avant la mise en ligne
  de 3c (fusion #491 à 17:52 UTC). Vérifié en base : ni `reference_bien` ni
  `regles_supports` figés. La fiche montre donc l'ancien rendu (« Lots créés 3 »,
  pas de référence, pas de carte) : c'est le comportement voulu (versions
  validées figées), pas un défaut. Une seule photo (façade), page publique
  désactivée, images non générées. Suite : préparer une version 2.
- **09/12/2026** — Manque découvert : « Préparer une nouvelle version » n'est
  proposé que si le bien a changé (`a_actualiser`). Matthieu ne peut donc pas
  préparer la version 2 pour ajouter ses photos. Ajout de la tâche 3e avant la
  démonstration (pas de changement d'objectif, ni de droits en base).
- **10/12/2026** — Matthieu : Maps Static API pas activée. Test de la clé
  `VITE_GOOGLE_MAPS_KEY` (AIzaSyDt…) : Google répond « enable Billing » sur son
  projet. Étapes données à Matthieu (facturation, Maps Static API + Embed API,
  restrictions). Ne pas générer fiche/images de la version 2 avant confirmation.
- **10/12/2026** — Demande de Matthieu : fiche commerciale toujours sur une page
  ou ajustée au nombre de pages nécessaire, format adapté. Constat : la fiche est
  un seul bloc découpé par tranches A4 fixes (blocs coupés possibles). Ajout de
  la tâche 3f.
- **10/12/2026** — Matthieu demande d'utiliser pour la carte de la fiche la même
  clé que la carte du Stock de biens. Test : cette clé (AIzaSyB9…) répond « API
  non activée » (facturation présente), contre « facturation absente » pour la
  clé Rénovation. Ajout de la tâche 3g ; Matthieu n'a plus qu'à activer Maps
  Static API sur le projet de cette clé.
- **10/12/2026** — Clé AIzaSyB9… introuvable dans le projet Google « Profero
  Invest App » (autre projet / compte). Matthieu a choisi l'option B : nouvelle
  clé dans « Profero Invest App » (compte complet, Maps Static + JavaScript API,
  restriction au domaine), posée sur Vercel en `VITE_GOOGLE_MAPS_API_KEY`
  (Production), redéployée. Vérifié : la variable est présente dans
  l'application en ligne (déploiement hhmvuhgkp). Le Stock de biens utilise
  désormais aussi cette clé (priorité 1 du module partagé).
- **10/12/2026** — Démonstration v2 (captures) : carte, PFI-0161, « Logements
  après travaux 4 », 1 page A4 resserrée 98 %, cuisine en principale, mention,
  aucune adresse : conformes. Coordonnées de contact vides (Réglages) →
  renseignées par Matthieu. Défaut mineur : logo Google sur « Map data ».
- **10/12/2026** — Idée de Matthieu : nom et coordonnées du conseiller du bien
  dans le Stock de biens, voire sa carte complète. Constats (base) :
  `invest_biens.conseiller_profero` est un texte libre (55 vides, « Tom
  Fourmond » 45, « Matthieu Fumoleau » 10, « Matthieu » 5, « Benjamin Suaudeau »
  3, « TOM » 1) ; PFI-0161 → Benjamin Suaudeau. Cartes conseiller
  (`invest_conseiller_cartes`, projet portail) : seule celle de Matthieu est
  remplie ; lecture réservée aux administrateurs (`is_admin`) ; le portail ne
  montre jamais l'e-mail. Tâche 3h ajoutée, en attente : (1) contenu public de
  la carte (photo, téléphone pro, WhatsApp, lien rendez-vous ; e-mail ?) ;
  (2) repli sur les coordonnées générales si pas de conseiller ou pas de
  carte ; (3) droits : coordonnées figées à la validation par admin/direction,
  lecture des cartes par la direction ? ; (4) accord de Tom et Benjamin pour
  leur photo sur des documents diffusés publiquement.
- **10/12/2026** — Réponses de Matthieu (3h) : (1) nom, photo, téléphone pro,
  WhatsApp, lien de rendez-vous ET e-mail ; (2) repli sur les coordonnées
  générales : oui ; (3) lecture des cartes par la direction : oui (commercial :
  carte visible seulement une fois la fiche validée) ; (4) accord de Tom et
  Benjamin : oui (leurs cartes restent à remplir). Tâche 3h lancée.
- **10/12/2026** — Matthieu : « passe à l'étape 2 ». Démonstration d'étape 1
  considérée faite (restent l'essai réel des e-mails et la vignette WhatsApp).
  P1 lancée. Constat (base) : les logements figés de OPP-2026-0003 v2 n'ont ni
  surface ni étage (type + loyer seulement) → plan schématique, surfaces « à
  confirmer ».
- **10/12/2026** — Essai réel des e-mails 3k réussi (demande de 11:37 UTC :
  `confirmation_envoyee_le` et `notification_envoyee_le` renseignés, aucune
  erreur ; Matthieu confirme la réception dans Gmail, prospect et
  contact@). Matthieu valide la carte du conseiller flottante (barre en bas sur
  téléphone, bulle sur ordinateur) → tâche 3m ajoutée, faite après P1.
- **10/12/2026** — P1 : le Simulateur ne transmet que type et loyer par
  logement → plan toujours schématique pour l'instant. Élargir aux surfaces et
  étages demanderait une décision (informations publiques) : non fait.

- **10/12/2026** — Découverte en P2 : 4 workflows du projet (3l
  `blocs-publies`, P1 `plan-lots`, 3m `conseiller-flottant`, P2 `projection`)
  étaient du YAML invalide (« : » dans un nom d'étape) → jamais lancés par
  GitHub, sans bloquer la fusion. Corrigés dans #527 ; les 4 passent. Ces
  tâches n'avaient été vérifiées que par les essais locaux des sous-agents.
  Deux autres workflows hors projet ont le même défaut
  (`verify-organisation-jour`, `verify-refonte-lot4`) : non touchés (le premier
  échoue déjà en local, 24/28), signalés à Matthieu.
- **10/12/2026** — Arrêt P3 (prévu au plan) : choix du service de rendu IA, de
  la clé et du coût par image.

- **10/12/2026** — Réponse de Matthieu (P3) : « Oui tu peux rester avec gemini
  pour l'essai ». Tarifs relevés le 10/12 sur la grille Google (à revérifier
  avant le premier essai) : modèle recommandé `gemini-nano-banana-3`, environ
  0,034 $ par image 1K, 0,05 $ en 2K ; pas d'offre gratuite pour les images.
  Clé : variable serveur `GEMINI_API_KEY` sur Vercel (jamais dans le code ni la
  conversation), à créer par Matthieu dans le projet « Profero Invest App ».
  P3 lancée.

- **10/12/2026** — Essai réel P3 : la route lit la clé, vérifie le rôle et
  joint Gemini ; premier refus « 402 prepayment credits depleted », puis
  Matthieu alimente le prépaiement → rendus générés et gardés sur
  OPP-2026-0003 (2 visuels « Projection » dans la sélection).
- **10/12/2026** — Matthieu : « fais en sorte que nous puissions intégrer les
  photos projection comme photo principale ». Compatible avec sa règle de
  l'étape 2 (mention incrustée non retirable, jamais confondu avec une photo
  réelle, au moins une photo réelle par opportunité) : le « jamais photo
  principale » de P2 était un choix de prudence de Claude, pas une règle du
  projet. Tâche P2b ajoutée ; la checklist garde « au moins une photo réelle »
  dans la sélection.

- **10/12/2026** — Démonstration P2b : version 4 de OPP-2026-0003 validée à
  20:27 UTC avec le rendu cuisine en principale (`projection: true`) + 5 photos
  réelles ; vignette WhatsApp conforme mais bandeau de mention illisible à
  cette taille, et « Sablé-sur-sarthe ». Matthieu : « oui fais les deux
  corrections » (mention écrite dans la description du lien ; majuscules des
  villes composées) → P2c. Démonstration d'étape 2 considérée faite après P2c.

- **10/12/2026** — Réponse de Matthieu (arrêt tâche 7) : « oui modifie la page
  publique ». Tâche 7 lancée (migration additive `canal` sur les demandes,
  appliquée après vérification).

- **11/12/2026** — Tâche 9 : un intérêt créé en « rapprochant » une demande
  reprendra la provenance de la demande (canal du lien) au lieu de « page »,
  pour que les analyses par réseau comptent les demandes à leur source. Choix
  de Claude dans le périmètre de la tâche 9 (aucune donnée existante réécrite).

- **15/12/2026** — Matthieu : « oui retire la bande coupée de la page
  publique ». Tâche 3o ajoutée. Le fichier image garde sa bande (une image
  téléchargée ou partagée doit porter la mention) ; seule la page publique la
  masque à l'affichage, puisqu'elle affiche déjà sa propre mention.

## Comptes rendus

### Tâche 1 — 09/12/2026 — en ligne (#475)

- **Ce qui change.** Dans « Préparer les supports », format « Image » : choix
  Portrait 1080 × 1350 (inchangé), Story 1080 × 1920, Carré 1080 × 1080, Paysage
  1200 × 627. Aperçu exact, PNG aux bonnes dimensions, format dans le nom du
  fichier et dans la variante du registre (`A-story`, `A-carre`, `A-paysage`).
  Mention prévisionnelle toujours présente, filigrane « BROUILLON » si non
  diffusable, chiffre « à confirmer » jamais affiché.
- **Vérifié (exemples issus des tests, données fictives).** 63 contrôles GitHub
  verts, dont le nouveau `verif-invest-opportunites-formats` (14 contrôles) ;
  portrait identique à l'ancien (empreinte du rendu). Conflit avec `main` sur
  `journalMaj.js` résolu en gardant les deux entrées du jour. Déploiement Vercel
  réussi ; page de connexion de l'application ouverte sans erreur.
- **Non vérifié.** Rendu final avec les vraies polices et une vraie photo : à la
  démonstration de fin d'étape 1. Aucun chiffre financier touché ; aucun SQL.

### Tâche 3 — 09/12/2026 — en ligne (#478)

- **Ce qui change.** Dixième point de checklist, coché à la main : « Aucune photo
  ne permet de retrouver l'adresse », avec une aide (numéro de rue, plaque,
  enseigne, vue identifiable). Envoi en validation et validation refusés tant
  qu'il n'est pas coché. Rappel « Adresse à vérifier sur les photos » à l'étape
  Photos du parcours. La case se décoche si une photo est ajoutée ou retirée
  après la coche (pas pour un simple changement d'ordre). Versions déjà validées
  non touchées : le point s'appliquera à leur prochaine version.
- **Stockage.** Dans la colonne JSON existante `invest_opportunite_versions.checklist`,
  comme la case « disponibilité » : aucune migration, aucun droit modifié.
- **Vérifié (exemples issus des tests, données fictives).** 64 contrôles GitHub
  verts, dont le nouveau `verif-invest-opportunites-photos-adresse` (9
  contrôles) ; contrôles existants passés de 9 à 10 points sans assertion
  affaiblie ; « à actualiser » non déclenché. Déploiement terminé, application
  ouverte sans erreur.
- **Point ouvert.** « Étape suivante » fait défiler jusqu'à la section Photos, pas
  jusqu'à la case (juste en dessous).

### Tâche 2 — 09/12/2026 — en ligne (#481)

- **Ce qui change.** L'aperçu d'un lien `/o/:jeton` partagé (WhatsApp, LinkedIn,
  Facebook) montre l'image paysage 1200 × 627 aux couleurs Profero si elle a été
  générée et figée pour la version en cours ; sinon la photo principale, comme
  avant. Dans la section « Page publique » : « Aperçu du lien : image paysage »
  ou « photo principale — générez l'image Paysage… » ; « état inconnu » en rouge
  si le registre est illisible.
- **Ce qui devient public (arrêt obligatoire).** Un seul fichier : le PNG paysage
  figé de la version en cours (titre, ville, 3 chiffres clés avec leur nature,
  photo principale, mention prévisionnelle, coordonnées commerciales). Servi par
  la fonction existante (`?jeton=…&image=apercu`) aux mêmes conditions que la
  page publique, plus : support `A-paysage`, diffusable, de la version en cours,
  fichier au chemin attendu, vrai PNG ≤ 15 Mo. Tout refus = même 404 ; chemin
  jamais lu dans la requête ; mêmes en-têtes (noindex, nosniff, no-referrer,
  cache 30 s). Aucune migration, policy, droit, `access.js` ni `vercel.json`
  modifié.
- **Vérifié (exemples issus des tests, données fictives).** Nouveau contrôle
  `verif-invest-opportunites-apercu-lien` 24/24 (19 cas de refus → 404
  identique) ; `page-publique` 28/28 inchangé. Contrôles GitHub : en cours.
- **Non vérifié.** Vrai robot d'aperçu et vraies données : aucune opportunité
  en commercialisation ni image générée en base aujourd'hui ; à la démonstration.
- **Réponse de Matthieu (09/12/2026) : « OUI ».** Fusion après deux conflits
  sur `journalMaj.js` (entrées du jour gardées, aucune entrée de `main` perdue)
  et une correction du contrôle 7c (il exigeait l'entrée en tête du journal ;
  il la cherche désormais où qu'elle soit, et échoue toujours si elle manque).
  69 contrôles verts ; déploiement terminé ; application ouverte sans erreur ;
  route d'image avec jeton inconnu → 404 en production.

### Arrêt — démonstration de fin d'étape 1 — 09/12/2026

- **Fait.** Tâches 1, 3 et 2 en ligne.
- **Bloque.** Aucune opportunité n'est en commercialisation en base (2 au
  total : 1 archivée, 1 convertie) : rien de réel à montrer tant qu'une
  opportunité n'est pas créée et validée.
- **Question à Matthieu.** « Sur quel bien du stock fait-on la démonstration ?
  (vous créez l'opportunité avec « Commercialiser ce bien », je vous guide) »

### Tâche 3b — 09/12/2026 — en ligne (#488)

- **Ce qui change.** Section Photos de l'opportunité : « Ajouter depuis
  l'ordinateur » (plusieurs images ; galerie ou appareil photo sur téléphone) et
  « Ajouter depuis Google Drive » (sélecteur limité aux images). Le fichier est
  déposé dans `invest-documents/biens/{id}/photos/`, donc visible aussi dans les
  documents du bien, puis ajouté à la sélection par le mécanisme existant.
  JPEG, PNG, WebP seulement (type et signature vérifiés), 20 Mo max, HEIC
  refusé avec un message. Boutons grisés si la sélection est verrouillée. La
  case « Aucune photo ne permet de retrouver l'adresse » se décoche.
- **Droits.** Policies existantes de `invest-documents` déjà suffisantes
  (vérifié en lecture seule) ; aucune migration, bucket, policy ni rôle touché.
  Drive : mêmes variables que les liens Drive du bien
  (`VITE_GOOGLE_DRIVE_API_KEY`, `VITE_GOOGLE_DRIVE_CLIENT_ID`, facultative
  `VITE_GOOGLE_DRIVE_APP_ID`), non vérifiées dans Vercel.
- **Vérifié (exemples issus des tests, données fictives).** Nouveau contrôle
  `verif-invest-opportunites-photos-import` 13/13. Deux conflits sur
  `journalMaj.js` résolus ; le contrôle `verify-division-contraintes` (autre
  projet) exige que son entrée soit en tête : la nôtre a été placée juste après,
  sans modifier son contrôle. 75 contrôles verts ; déploiement terminé ;
  application ouverte sans erreur.
- **Non vérifié.** Fenêtre Google Drive et dépôt depuis un téléphone en réel.

### Tâche 3c — 09/12/2026 — en ligne (#491)

- **Ce qui change (nouvelles versions seulement).** Bandeau « {Stratégie} ·
  Opportunité investisseur · {référence du bien} » (ex. PFI-0161) sur la fiche A,
  la fiche C (« Fiche d'analyse »), les 4 formats d'image, le mémorandum et la
  page publique ; carte Google Maps Static de la France avec repère or sur la
  ville (nom de ville seul, jamais coordonnées ni adresse) sur la fiche A, le
  mémorandum et la page publique ; « Logements après travaux » (= lots projetés
  du moteur) au lieu de « Lots créés » ; mensualité sans « + » (toutes versions,
  présentation seule).
- **Versions figées respectées.** Première livraison corrigée avant fusion : elle
  appliquait la référence et le nouveau libellé aux versions déjà validées lors
  d'une régénération. Désormais la validation fige `regles_supports: 2` et la
  référence du bien ; une version validée avant la tâche régénère exactement son
  contenu (« Lots créés », sans référence, sans carte dans l'éditeur).
- **Écart accepté.** La page publique d'une version validée avant la tâche
  afficherait la carte (aucune donnée ajoutée : elle vient du nom de ville figé).
  Vérifié en base le 09/12/2026 : aucune page publique active (OPP-2026-0001 à
  0003), donc aucun support diffusé ne change.
- **Liste blanche publique.** Un champ ajouté : `reference_bien`, décision de
  Matthieu.
- **Vérifié (exemples issus des tests, données fictives).** Nouveau contrôle
  `verif-invest-opportunites-supports-3c` 23/23 ; contrôles existants adaptés
  sans assertion affaiblie ; 73 contrôles GitHub verts ; déploiement terminé ;
  application ouverte sans erreur.
- **À faire par Matthieu (Google Cloud).** Activer « Maps Static API » sur la clé
  Google Maps ; restreindre la clé aux domaines de l'application (elle apparaît
  dans la page publique). Rendu réel de la carte non vu.

### Tâche 3d — 09/12/2026 — en ligne (#500)

- **Ce qui change.** Section « Statut et actions » : « Annuler la réservation »
  (réservée → en commercialisation) et « Retirer de la commercialisation » (en
  commercialisation → validée). Actifs pour admin, super admin et direction ;
  grisés pour commercial et conseiller, avec la raison. Motif obligatoire (5
  caractères minimum) ; événement `retour_arriere` au journal (ancien et nouveau
  statut, geste, motif, auteur). « Convertie » reste définitive.
- **Effets.** Page publique introuvable après un retrait (interrupteur et lien
  inchangés ; jusqu'à 30 s de cache) ; carte CRM sans l'opportunité ; diffusions
  et supports conservés ; rappel « Pensez à mettre à jour l'intérêt de X »
  après une annulation de réservation (rien n'était automatisé dans l'autre
  sens) ; tableau de bord sans double comptage.
- **Vérifié (exemples issus des tests, données fictives).** Nouveau contrôle
  `verif-invest-opportunites-retour-arriere` (11) ; `validation` étendu sans
  assertion retirée ; 79 contrôles GitHub verts ; déploiement terminé ;
  application ouverte sans erreur. Aucune migration.
- **Questions ouvertes à Matthieu.** Ouvrir aussi aux commerciaux ? Retour
  depuis « convertie » ?

### Tâche 3e — 09/12/2026 — en ligne (#501)

- **Ce qui change.** Bouton « Préparer une nouvelle version » dans « Statut et
  actions » (admin, super_admin, direction) quand l'opportunité est validée ou
  en commercialisation, même si le bien n'a pas changé. Confirmation ; si en
  commercialisation, avertissement et liste des intéressés actifs. La version
  validée reste figée ; l'opportunité repasse en préparation ; page publique
  (404 hors commercialisation) et diffusions bloquées jusqu'à la validation.
  Après validation : statut « validée », à repasser en commercialisation à la
  main. Cas « à actualiser » inchangé (ouvert à tous les rôles comme avant).
- **Vérifié.** `verif-invest-opportunites-nouvelle-version` (10, données
  fictives) + workflow ; 80 contrôles GitHub verts ; déploiement terminé ;
  application ouverte sans erreur. Aucune migration, aucun droit modifié.

### Tâche 3f — 10/12/2026 — en ligne (#507)

- **Ce qui change.** Module pur `paginationFiche.mjs` : 1 page si ça tient ;
  sinon resserrage (photo 330→250 px, galerie, espacements, puis échelle par pas
  de 1 %, plancher 85 %) ; sinon le moins de pages A4 possible, coupures entre
  blocs uniquement, titre jamais seul, pas de dernière page presque vide. Pages
  2+ : en-tête court (logo, titre, références). Chaque page : mention
  prévisionnelle + « Page n / N ». Même plan à l'écran, à l'impression et en PDF.
  Bloc plus haut qu'une page : seul sur sa page, réduit, message orange.
- **Vérifié.** `verif-invest-opportunites-fiche-pages` (18, données fictives)
  + workflow ; 81 contrôles verts ; déploiement terminé ; application ouverte.
  Rendu réel sur OPP-2026-0003 pas encore vu (attendu dans la démonstration).
- **Correction hors tâche.** `verif-division-assistant` échouait sur toutes les
  branches depuis le 10/12 : appels simulés datés du 09/12 en dur, la
  consommation du jour lue était vide. Fixture datée du jour réel, aucune
  assertion modifiée. Le test 16 de 3f reprend la vraie règle de
  `verif-division-contraintes` (aucune entrée d'une autre date avant l'entrée
  « contraintes ») au lieu d'un seuil de 1500 caractères.
- **Point ouvert.** Mémorandum : en essai local html2pdf, un mémorandum de 4
  pages sortait en 7 (pages blanches intercalées), probablement le même défaut
  de saut de page. À vérifier sur un vrai PDF figé avant d'ouvrir une tâche.

### Tâche 3g — 10/12/2026 — en ligne (#511)

- **Ce qui change.** `src/Invest/cleGoogleMaps.js`, seule source de la clé
  Google Invest (ordre : VITE_GOOGLE_MAPS_API_KEY, REACT_APP_GOOGLE_MAPS_API_KEY,
  clé écrite en dur du Stock de biens). Stock de biens inchangé ; carte de ville
  (fiche, mémorandum, PDF, page publique) sur cette clé, la clé Rénovation en
  dernier recours seulement. Rénovation inchangé.
- **Vérifié.** `verif-invest-opportunites-cle-carte` (8) + workflow ; 83
  contrôles verts ; déploiement terminé ; application ouverte. Test de la clé
  après mise en ligne : Google répond encore « API non activée » → en attente
  de Matthieu (activer Maps Static API sur le projet de la clé AIzaSyB9…).
- **À faire côté Google.** Restreindre la clé au domaine de l'application (elle
  figure dans les fichiers JavaScript publics, comme avant).

### Tâche 3h — 10/12/2026 — en ligne (#515)

- **Ce qui change.** Conseiller du bien rapproché par nom complet normalisé d'un
  seul collaborateur actif (jamais un prénom seul). Carte (photo, téléphone pro,
  WhatsApp, lien de rendez-vous) + e-mail figés à la validation dans
  `donnees_publiques.coordonnees` (`source` conseiller | general) ; repli sur les
  coordonnées générales. Rendus : fiche A/C, mémorandum, image (sobre), texte de
  publication, page publique (Appeler / WhatsApp / Prendre rendez-vous). Liste
  blanche publique étendue aux seuls champs de la carte, validés côté serveur.
  Carte Google de la ville : 400 px minimum (attribution entière, non vérifié
  sur rendu réel).
- **Migration** `invest_conseiller_cartes_lecture_direction` (additive) :
  relue, policy absente avant ; appliquée ; enregistrée (20261210092756) ;
  3 policies dont la RESTRICTIVE intacte ; application ouverte.
- **Vérifié.** `verif-invest-opportunites-carte-conseiller` (32, données
  fictives) ; 85 contrôles verts.
- **Points ouverts.** (a) La direction ne lit pas `utilisateurs`
  (`utilisateurs_select` : soi-même ou admin) : une validation par la direction
  d'un bien à conseiller nommé est refusée avec un message clair. Aucun
  utilisateur direction ni super_admin aujourd'hui → sans effet ; à décider si
  un tel compte est créé (arrêt : droits). (b) Cartes de Benjamin Suaudeau et
  Tom Fourmond à remplir par Matthieu.
- **10/12/2026** — Démonstration v2 (captures, version 2 validée 10:57, carte
  de Benjamin Suaudeau figée, `source` conseiller) : référence, carte et
  attribution Google entière, logements 4, photos : conformes. Défauts : encadré
  « Recevoir le dossier complet » coupé en bas (bordure et marge absentes) ;
  téléphone brut « 0637350262 ». Validité 7 jours (17/12) : vient de la durée
  réglée dans les Réglages. Tâche 3i ajoutée.
- **10/12/2026** — Démonstration page publique (captures) : bandeau, référence,
  chiffres, carte, photos, risques, carte de Benjamin (Appeler 06 37 35 02 62,
  WhatsApp, Prendre rendez-vous), mention et validité : conformes. Demande de
  test reçue en base (statut « nouvelle »). Défaut : « Sablé-sur-sarthe ·
  Sablé-sur-sarthe » (ville = secteur). Demande de Matthieu : e-mail et
  téléphone obligatoires en plus du nom et du prénom. Tâche 3j ajoutée.
  Vignette WhatsApp pas encore vue.
- **10/12/2026** — Deuxième demande de Matthieu (10:29 UTC) bien arrivée en
  base ; aucune alerte n'existe, elle attend dans « Demandes reçues ». La
  vignette envoyée était celle du lien wa.me de Benjamin, pas de la page :
  test à refaire avec « Copier le lien ». Demandes de Matthieu : (a) choisir
  par opportunité les informations publiées → tâche 3l, tableau proposé, en
  attente ; (b) e-mail de confirmation au prospect et demande reçue sur
  l'adresse @groupe-profero.com affichée → tâche 3k. Resend existe
  (`api/send-email.js`, `RESEND_FROM` côté Vercel, illisible ici ; repli
  `onboarding@resend.dev` qui n'envoie qu'au titulaire) : vérification du
  domaine demandée à Matthieu.
- **10/12/2026** — Réponses de Matthieu : domaine groupe-profero.com « Verified »
  dans Resend ; demande envoyée au conseiller ET en copie à
  contact@groupe-profero.com ; tableau 3l validé, points d'attention
  obligatoires. Tâche 3k lancée, 3l ensuite.

### Tâche 3i — 10/12/2026 — en ligne (#517)

- **Cause.** Page resserrée composée à 794/facteur px de large alors que les
  blocs étaient mesurés à 794 px : la carte de la ville (largeur 100 %, 4:3)
  devenait plus haute (+24 px) et `.flux` (overflow hidden) rognait le dernier
  bloc (encadré contact). Reproduit sur les vraies données de la version 2.
- **Correction.** Mesure après chargement des images, mesure par facteur
  essayé (`parFacteur`), contrôle de débordement du plan retenu (plan refait,
  sinon avertissement). Vraie fiche v2 : 1 page A4 à 88 %, encadré entier.
  Téléphone lisible partout (`telephoneLisible`), valeur stockée inchangée.
- **Vérifié.** `fiche-pages` 22, `carte-conseiller` 34 (données fictives) ;
  83 contrôles verts ; déploiement terminé ; application ouverte.

### Tâche 3j — 10/12/2026 — en ligne (#520)

- **Ce qui change.** Formulaire « Je suis intéressé » : nom, prénom, e-mail et
  téléphone obligatoires, même règle `validerDemande` sur la page et au serveur
  (400, champs en cause, rien d'écrit). Téléphone français à 10 chiffres
  (0…, +33…, 0033…) ou étranger « + » 8 à 15 chiffres. Ville = secteur affiché
  une fois (`lieuPublic.mjs`) : page publique, titre de l'aperçu de lien, texte
  de publication, localisation fiche/mémorandum.
- **Vérifié.** Formulaire 31, page publique 28 (données fictives) ; 84
  contrôles verts ; déploiement terminé ; application ouverte.

### Tâche 3k — 10/12/2026 — en ligne (#521)

- **Ce qui change.** Après l'enregistrement de la demande (inchangé), deux
  e-mails Resend côté serveur : confirmation au prospect (contenu fixe, carte du
  conseiller figée, jamais l'adresse du bien ni sa saisie ; seulement si
  `RESEND_FROM` est @groupe-profero.com ; une par adresse et opportunité sur
  24 h) et demande interne au conseiller (@groupe-profero.com uniquement) en
  copie à contact@groupe-profero.com, réponse directe au prospect. Suivi
  visible dans « Demandes reçues ».
- **Migration** `invest_opportunite_demandes_suivi_emails` (additive, 4
  colonnes nullable) : colonnes absentes avant, policies inchangées
  (`_membres` + RESTRICTIVE) ; appliquée ; enregistrée (20261210104904) ;
  4 colonnes présentes ; application ouverte.
- **Vérifié.** `emails-demande` 13 (données fictives, Resend simulé) ; 87
  contrôles verts. Non vérifié : envoi réel (dépend de `RESEND_FROM`/`RESEND_KEY`
  sur Vercel) → essai de Matthieu attendu.
- **Limite connue.** La phrase « Un e-mail de confirmation vous a été envoyé »
  n'apparaît pas pour un doublon : laisse deviner qu'une demande existe déjà.

### Tâche 3l — 10/12/2026 — en ligne (#523)

- **Ce qui change.** Section « Informations publiées » dans l'éditeur (plan de
  financement, logements, carte de la ville, points forts, « Le projet », carte
  du conseiller ; obligatoires grisés « toujours affiché »). Configuration dans
  `selection.presentation.informations`, figée à la validation ; un seul module
  (`informationsPubliees.mjs`) ; appliquée à tous les supports, à la page
  publique, à l'aperçu de lien et à l'e-mail de confirmation ; liste blanche
  serveur : bloc retiré non renvoyé. Versions validées avant : identiques.
  Points forts décochés → le contrôle « 3 à 6 points forts » ne s'applique plus.
- **Correction en cours de tâche (pilote).** Décocher la carte du conseiller ne
  change pas le destinataire de la demande interne : adresse figée dans
  `donnees.contact_interne` (jamais publique), lue côté serveur seulement pour
  l'envoi d'une demande.
- **Vérifié.** `blocs-publies` 15, `emails-demande` 14 (données fictives) ;
  85 contrôles verts ; déploiement terminé ; application ouverte.
- **En attente de Matthieu.** Essai réel des e-mails (aucune demande depuis la
  mise en ligne de 3k) ; vignette WhatsApp du vrai lien de la page.

### Tâche P1 — 10/12/2026 — en ligne (#524)

- **Ce qui change.** Bouton « Plan des lots » dans l'éditeur de supports :
  visuel portrait 1080×1350 ou carré 1080×1080, une tuile par logement publié
  (type, loyer estimé, surface si connue sinon « surface à confirmer »), total
  des loyers lu dans le calcul figé, mentions « Plan indicatif, surfaces
  estimées » et « Visuel de projection, non contractuel » incrustées. Non
  proposé si « Logements et loyers » est décoché ou sans logement. PNG
  enregistré au registre (variantes `plan-lots`, `plan-lots-carre`), sans
  migration. Pas encore repris dans la fiche, le mémorandum ni la page publique
  (prévu avec le carrousel, tâche 4).
- **Vérifié.** Rendu sur les vraies données de OPP-2026-0003 v2 : 4 tuiles
  (Studio 450, T2 550, T2 600, T2 520 €/mois), total 2 120 €/mois, aucune
  adresse. `plan-lots` 12 (données fictives). Première passe : 1 contrôle rouge
  (`formats`, test 12, qui lit l'appel d'origine de l'image de diffusion) →
  appel d'origine rétabli, test inchangé ; 84 contrôles verts ; déploiement
  terminé ; application ouverte.
- **Limite.** Le Simulateur ne transmet que type et loyer : plan toujours
  schématique tant que surfaces et étages ne sont pas publiés (décision à
  prendre plus tard). La génération du PNG dans le navigateur de l'application
  n'a pas été essayée en réel.

### Tâche 3m — 10/12/2026 — en ligne (#525)

- **Ce qui change.** Page publique : téléphone → barre fixe en bas (photo,
  nom, Appeler / WhatsApp / Rendez-vous selon les données), au-dessus de la
  barre d'actions existante ; ordinateur → bulle en bas à droite qui s'ouvre en
  carte complète (téléphone, e-mail, WhatsApp, rendez-vous, « Je suis
  intéressé »), clavier et Échap. Carte non publiée → logo + coordonnées
  générales. Apparaît après le premier écran ; cachée formulaire ouvert, encart
  « Cette opportunité vous intéresse ? » ou bloc conseiller à l'écran.
  Seulement `coordonnees` déjà publiques ; aucun champ serveur, migration ni
  droit modifié. Module pur `conseillerFlottant.mjs`.
- **Vérifié.** `conseiller-flottant` 14 ; scripts de la page publique adaptés
  (liste d'imports) ; captures téléphone et ordinateur (données fictives) ;
  84 contrôles verts ; déploiement terminé ; application ouverte.
- **Limites.** Sur téléphone, les deux barres occupent environ 135 px en bas
  d'écran ; entre 700 et 900 px de large la bulle peut frôler le bord du
  contenu. Essai sur la vraie page à faire par Matthieu.

### Tâche P2 — 10/12/2026 — en ligne (#527)

- **Ce qui change.** À l'import (ordinateur ou Google Drive), choix « Photo
  réelle » (défaut) ou « Visuel de projection » ; nature portée dans le JSON des
  photos (`nature: "projection"`, absence = réelle) ; rendus rangés dans
  `biens/{id}/projections/` du même bucket. Aucune migration, aucun bucket,
  aucune policy. Un rendu n'est jamais photo principale. Mention « Visuel de
  projection, non contractuel » incrustée et non retirable (fiche, mémorandum,
  page publique, image de diffusion par sécurité) et dessinée dans le fichier
  copié. Checklist : 11e point bloquant « Au moins une photo réelle, en photo
  principale ». Badge « Projection ». Donnée publique ajoutée : `projection:
  true` sur la photo.
- **Vérifié.** `projection` 11 (données fictives) ; checklist 10 → 11 dans
  `photos`, `photos-adresse`, `validation` ; 88 contrôles verts dont les 4
  workflows réparés ; déploiement terminé ; application ouverte.
- **Non vérifié en réel.** Dessin de la mention dans le fichier et import Drive
  d'un rendu sur l'application en ligne ; apparition du dossier « projections »
  dans l'écran Documents du bien.

### Arrêt — P3 (rendus IA) — 10/12/2026

- **Question.** Quel service pour l'essai de rendu « après travaux » à partir
  d'une photo intérieure ? Recommandation : Google (Gemini, génération d'image),
  sur le projet Google « Profero Invest App » qui a déjà une clé et une
  facturation ; coût de l'ordre de quelques centimes par image, à confirmer sur
  la grille Google avant le premier essai.
- **Ce qui sera fait.** Bouton réservé admin, photo intérieure uniquement
  (jamais façade), coût affiché, résultat enregistré automatiquement en
  « Visuel de projection » avec la mention.

### Tâche P3 — 10/12/2026 — en ligne (#529)

- **Ce qui change.** Section Photos : bouton « Générer un rendu après travaux
  (essai IA) » sur chaque photo réelle, admin / super_admin seulement ; case
  obligatoire « Photo intérieure, sans façade, sans personne ni plaque/adresse
  visible » ; 3 styles + consigne de 300 caractères ; coût estimé affiché avant
  l'envoi (≈ 0,034 $ par image 1K, relevé du 10/12) ; aperçu avant / après ;
  « Garder » → visuel de projection (dossier `projections/`, mention, jamais
  principale) avec une note `generation` jamais publiée.
- **Serveur.** Action `invest_rendu_apres_travaux` de `api/ai.js` (pas de
  nouvelle fonction Vercel) : jeton, compte actif, branche Invest, rôle
  admin/super_admin ; `GEMINI_API_KEY` serveur (absente → « Clé Gemini non
  configurée », aucun appel) ; coupe-circuit IA et 20 rendus / personne / 24 h ;
  journalisé dans `ia_jobs` sans l'image ; `maxDuration` 60 s ajouté pour
  `api/ai.js` (pilote). Format Gemini isolé dans `renduIaGemini.mjs`.
- **Vérifié.** `rendu-ia` 13 (données fictives, Supabase et Gemini simulés) ;
  92 contrôles verts ; déploiement terminé ; application ouverte. Aucune
  migration, policy ni rôle modifié.
- **Non vérifié.** Aucun appel réel à Gemini (pas de clé) : le premier essai
  peut demander d'ajuster `renduIaGemini.mjs`. « Garder » non essayé en ligne.

### Arrêt — démonstration de fin d'étape 2 — 10/12/2026

- **Attendu de Matthieu.** Poser `GEMINI_API_KEY` sur Vercel et redéployer ;
  puis sur OPP-2026-0003 : générer un rendu à partir d'une photo intérieure,
  le garder, importer un vrai rendu d'architecte, regarder plan des lots,
  fiche et page publique (carte flottante sur téléphone).

### Tâche P2b — 10/12/2026 — en ligne (#543)

- **Ce qui change.** Un visuel de projection peut être photo principale ; ordre
  choisi respecté partout (sélection, liste, supports, page publique, aperçu de
  lien) ; blocage « jamais seul » retiré de l'éditeur de supports. Mention
  lisible sur l'image de diffusion (4 formats), l'en-tête de la fiche (11 px),
  le mémorandum, le héros de la page publique et la vignette de liste.
  Checklist : « Au moins une photo réelle dans la sélection », bloquant.
  Message clair « Crédit Gemini épuisé » (402).
- **Défaut corrigé (depuis P2).** Un rendu choisi via « Choisir parmi les
  photos du bien » (dossier `projections/`) était enregistré comme photo
  réelle ; corrigé. Base vérifiée : aucune donnée mal classée.
- **Vérifié.** `projection` 11, `rendu-ia` 14 (données fictives) ; 92 contrôles
  verts ; aucune des 5 versions validées ne contient de rendu ; déploiement
  terminé ; application ouverte.
- **Limite.** WhatsApp / LinkedIn recadrent l'aperçu de lien : le bandeau en
  bas du fichier peut être rogné dans la vignette. À vérifier sur un vrai
  partage.

### Tâche P2c — 10/12/2026 — en ligne (#546)

- **Ce qui change.** Description de l'aperçu de lien préfixée « Visuel de
  projection non contractuel · » quand l'image d'aperçu est un rendu (mention
  jamais tronquée) ; majuscules des villes composées à l'affichage
  (`majusculesCommune`, `lieuPublic.mjs`) sur tous les supports, la page
  publique, l'aperçu et les e-mails. Aucune donnée réécrite, aucun champ public
  nouveau.
- **Vérifié.** `apercu-projection` 11 (données fictives). Premier passage : 1
  rouge (workflow sans `npm ci`) → corrigé ; 93 contrôles verts ; déploiement
  terminé ; application ouverte. Aperçu réel servi au robot WhatsApp pour
  OPP-2026-0003 : titre « Opportunité - Division 4 lots Sablé —
  Sablé-sur-Sarthe », description « Visuel de projection non contractuel ·
  Division 4 lots à moins de 250K€ - Refait à neuf --> 450€ cashflow ».
- **Choix.** Le secteur public (texte libre) garde l'écriture saisie ; seule la
  ville est mise en forme.

### Tâche 4 — 10/12/2026 — en ligne (#550)

- **Ce qui change.** Bouton « Carrousel » dans « Préparer les supports »
  (portrait ou carré) : couverture, chiffres clés (mêmes valeurs que l'image de
  diffusion), plan des lots (rendu P1), rendu après travaux (autre que la
  couverture), points forts, appel à l'action avec carte du conseiller ; chaque
  visuel seulement si ses données existent et si son bloc est publié ; < 3 →
  non proposé avec la raison ; ≤ 6. PNG par visuel + PDF une page par visuel.
  Registre sans migration : type `image` (variantes `carrousel-N`), PDF en type
  `fiche` (variante `carrousel-pdf`, affiché « Fiche (carrousel-pdf) »).
- **Vérifié.** Rendu sur les vraies données de OPP-2026-0003 v4 : 5 visuels
  (couverture = rendu cuisine avec mention ; chiffres 130 m², 4, 151 000 €,
  246 000 €, 25 440 €, 320 000 € ; plan 2 120 €/mois ; 6 points forts ; carte
  de Benjamin Suaudeau) ; pas de visuel « rendu après travaux » car le seul
  rendu sélectionné est déjà en couverture. `carrousel` 11 (données fictives) ;
  94 contrôles verts ; déploiement terminé ; application ouverte.
- **Limites.** 6 téléchargements PNG successifs (le navigateur peut demander
  l'autorisation) ; enregistrement au registre et dépôt des fichiers figés non
  essayés en ligne ; sur la couverture, la bande dessinée dans le fichier du
  rendu reste en partie visible sous le dégradé (mention lisible en haut).

### Tâche 5 — 10/12/2026 — en ligne (#552)

- **Ce qui change.** Textes par réseau (LinkedIn, Facebook, Instagram, Story,
  WhatsApp, E-mail) depuis les données publiques figées ; limites documentées
  (relevé du 10/12) ; mentions jamais raccourcies ; Instagram sans aucun lien ;
  compteur par réseau dans l'éditeur ; « Copier » → registre type `texte`,
  variante = réseau. Hashtags : liste fixe réglée par l'admin (« Réglages des
  modèles »), clé `opportunites_hashtags` de `planning_config` (aucune
  migration), ville en premier hashtag (désactivable), max 5 / 3 / 15
  (LinkedIn / Facebook / Instagram).
- **Correction pilote avant fusion.** Facebook retirait l'accroche avant les
  chiffres ; ordre changé (points forts, chiffres, stratégie, liens, hashtags,
  puis accroche). Texte Facebook de la v4 réelle : titre + accroche entière,
  mention projection, conseiller, adresse aux investisseurs qualifiés, 3
  hashtags, 487 caractères, sans chiffres.
- **Vérifié.** `textes-reseaux` 13 (données fictives) ; textes de la v4 réelle
  relus ; 95 contrôles verts ; déploiement terminé ; application ouverte.
- **Limites.** Écriture de la clé hashtags possible en base par tout
  collaborateur de bureau (comme les autres réglages des modèles) ; « Copier »
  et sauvegarde des hashtags non essayés en ligne. Dossier temporaire
  `.harness-t5/` laissé dans la copie de travail (suppression refusée par la
  configuration, non commité).

### Tâche 6 — 10/12/2026 — en ligne (#554)

- **Ce qui change.** Canaux Facebook et Instagram dans « J'ai diffusé »,
  « Ajouter un intéressé », l'historique CRM et les analyses (liste unique
  `registre.mjs`).
- **Migration** `invest_opportunites_canaux_reseaux` (enregistrée
  20261210215955) : élargit `invest_opportunite_diffusions_canal_check` et
  `invest_opportunite_interets_canal_check` (+ facebook, instagram ; pas de
  TikTok). Avant : 0 diffusion, 1 intérêt (canal `page`) ; essai en transaction
  annulée réussi ; après : définitions attendues, `convalidated` vrai, 1 intérêt
  intact. Aucune donnée supprimée ni réécrite (pas de sauvegarde nécessaire).
  Retour arrière : `sql/202612_invest_opportunites_canaux_reseaux_rollback.sql`.
- **Vérifié.** `canaux-reseaux` 7 (PGlite, données fictives) ; 97 contrôles
  verts ; déploiement terminé ; application ouverte.

### Arrêt — tâche 7 (surface publique) — 10/12/2026

- **Ce qui serait fait.** Lien de la page publique décliné par réseau
  (`/o/<jeton>?c=linkedin`, `facebook`, `instagram`, `whatsapp`, `email`) ;
  « Copier le lien » par réseau dans l'éditeur ; la page lit ce paramètre
  (liste fermée, valeur inconnue → « page ») et l'enregistre sur la demande
  « Je suis intéressé » (nouvelle colonne `canal` sur
  `invest_opportunite_demandes`, migration additive) ; visible dans « Demandes
  reçues ». Aucune donnée nouvelle publiée.
- **Question.** Accord pour modifier la page publique et sa route serveur ?

### Tâche 7 — 11/12/2026 — en ligne (#557)

- **Ce qui change.** « Copier le lien » par réseau (`?c=linkedin`, `facebook`,
  `instagram`, `whatsapp`, `email`) ; textes LinkedIn, Facebook, WhatsApp et
  e-mail avec « Voir l'opportunité : <lien du réseau> » quand la page est
  active (Instagram et story sans lien) ; la page publique lit `c` (liste
  fermée, inconnu → `page`) et l'envoie avec la demande ; serveur : canal
  revalidé et enregistré, « Provenance : … » dans l'e-mail interne (pas dans la
  confirmation) ; « Demandes reçues » affiche la provenance.
- **Correction pilote avant fusion.** Avec le lien, le texte Facebook de la v4
  réelle perdait l'accroche et les hashtags (cible 500) → cible portée à 600 ;
  texte v4 final 592 caractères, accroche et 3 hashtags gardés.
- **Migration** `invest_opportunite_demandes_canal` (enregistrée
  20261211065857), purement additive : colonne `canal` (défaut `page`) + check
  nommé. Avant : colonne et contrainte absentes, 3 demandes ; après : 3
  demandes à `page`, policies inchangées (`_membres` + RESTRICTIVE). Retour
  arrière : `sql/202612_invest_opportunite_demandes_canal_rollback.sql`.
- **Vérifié.** `lien-reseau` 14 (PGlite, données fictives) ; 100 contrôles
  verts ; déploiement terminé ; application ouverte ; aperçu de lien servi
  (HTTP 200) avec `?c=linkedin`.
- **À trancher en tâche 9.** « Rapprocher » une demande crée un intérêt au
  canal `page` : la provenance reste sur la demande, pas dans le CRM.

### Tâche 8 — 11/12/2026 — en ligne (#560)

- **Ce qui change.** Section « Publier sur les réseaux » dans le détail d'une
  opportunité (bouton « Publier » à côté de « Préparer les supports ») : onglet
  par réseau avec visuel conseillé (portrait, story, paysage ; carrousel en
  option), texte du réseau avec son lien, « Copier le texte », « Télécharger le
  kit », « Partager depuis le téléphone » (repli sans erreur), « J'ai publié »
  pré-rempli (canal existant, support, version ; story → Instagram, Facebook
  ou statut WhatsApp au choix). Version non diffusable → « Publication
  impossible pour l'instant » avec les raisons. Visible des mêmes personnes que
  « Diffusions ». Aucune migration ni droit modifié.
- **Vérifié.** `publier` 15 (données fictives) ; captures ordinateur et
  téléphone ; 98 contrôles verts ; déploiement terminé ; application ouverte.
- **Limites.** « J'ai publié » demande qu'un support du réseau ait été préparé
  (copie, kit ou partage) ; partage natif du téléphone non essayé ; le lien
  n'est mis que si la page est réellement visible (plus strict que l'éditeur).

### Tâche 9 — 11/12/2026 — en ligne (#563)

- **Ce qui change.** Analyses du tableau de bord : axe « Réseau / canal »
  (diffusions, demandes reçues, demandes par diffusion — « — » sans diffusion —,
  intéressés, convertis = statut « Converti », définition existante) ; nouveau
  chiffre « Demandes reçues » (dont ignorées) du même calcul ; note
  « Provenance suivie depuis le 11/12/2026 » ; un intérêt rapproché garde le
  canal de la demande. Aucune migration, aucune donnée réécrite.
- **Vérifié.** Calcul local sur données réelles (11/12) : 0 diffusion, 3
  demandes en « Page / direct » (dont 1 ignorée, toutes du 10/12, avant le
  suivi), 1 intéressé, 0 converti ; sommes par canal = totaux.
  `analyses-reseaux` 13 (données fictives) ; 98 contrôles verts ; déploiement
  terminé ; application ouverte.

- **15/12/2026** — Matthieu : la mention « Visuel de projection » en haut
  recouvre le logo Profero Invest & Rénovation. Tâche 3n ajoutée, avec deux
  défauts vus par Claude sur la page publique réelle sur téléphone : carte de
  la ville affichant l'Europe au lieu de la commune, bouton « Appeler · numéro »
  sur deux lignes. Carte de Tom Fourmond complète (vérifié en base).

### Tâche 3n — mention de projection sans chevauchement (15/12/2026, #678)

- **Fait.** La mention « Visuel de projection, non contractuel » ne se pose
  plus sur le bandeau du haut : elle se place en bas à droite de la photo,
  juste au-dessus du titre (fiche, mémorandum, image 4 formats, carrousel,
  page publique, écran de rendu IA). Carte de la page publique centrée sur la
  commune (zoom 12). Numéro de téléphone insécable sur le bouton « Appeler ».
- **Vérifié.** Nouveau contrôle `mention-projection` (11/11, mesure des
  boîtes) ; 18 contrôles verts ; fusionné, déploiement terminé, application
  ouverte. Page publique réelle de Sablé sur iPhone (390 px) : logo dégagé,
  aucun débordement horizontal, carte centrée sur Sablé-sur-Sarthe.
- **Reste visible.** La bande de mention dessinée dans le fichier image
  (tâche P2) apparaît coupée sous le dégradé de la page publique ; les
  supports imprimables gardent la carte en vue France (choix 3c) ; une fiche
  du Stock porte « TOM » comme conseiller (à compléter).

### Tâche 3o — page publique sans bande coupée (15/12/2026, #682)

- **Fait.** Sur la page publique, la bande dessinée dans le fichier d'un
  visuel de projection est rognée à l'affichage (photo principale et
  galerie), sans déformer la photo. La mention de la page reste sur chaque
  visuel de projection. Fichier, aperçu de lien et supports inchangés.
  Navigateur trop ancien ou image pas encore mesurée : image entière, comme
  avant, mention présente.
- **Vérifié.** Nouveau contrôle `bande-page-publique` (7/7, données
  fictives) ; 18 contrôles verts ; fusionné, déploiement terminé, application
  ouverte. Page réelle de Sablé sur iPhone (Chromium, 390 px) : plus aucun
  texte coupé sous la photo, mention présente, aucun débordement de page.
  Non essayé sur un vrai Safari.

## Synthèse de fin de projet — 11/12/2026

**Pour les conseillers (Invest).** Une opportunité se publie désormais sur
LinkedIn, Facebook, Instagram, en story, sur WhatsApp et par e-mail depuis un
seul écran « Publier » : visuel au bon format, texte adapté au réseau avec son
lien, kit à télécharger, partage depuis le téléphone et « J'ai publié »
pré-rempli. Supports nouveaux : formats story / carré / paysage, carrousel
(3 à 6 visuels + PDF LinkedIn), plan des lots, visuels de projection (import
ou rendu IA Gemini, toujours « non contractuel », possibles en photo
principale). Fiche A4 multi-pages, référence du bien, carte de la ville,
carte du conseiller sur tous les supports, choix des informations publiées,
nouvelle version à la demande, retour arrière (admin et direction).

**Pour les prospects.** Page publique avec la carte du conseiller qui suit la
navigation (barre sur téléphone, bulle sur ordinateur) ; formulaire « Je suis
intéressé » (4 champs obligatoires) ; e-mail de confirmation ; aperçu de lien
WhatsApp / LinkedIn avec la mention « non contractuel » écrite.

**Pour la direction.** Chaque demande porte son réseau d'origine (lien par
réseau) ; le conseiller et contact@groupe-profero.com reçoivent la demande par
e-mail ; analyses par réseau dans le tableau de bord ; hashtags réglés par
l'admin.

**Ouvriers et conducteurs.** Aucun changement (projet propre à Invest).

**Chiffres avant / après.** Aucun chiffre financier recalculé : tous les
supports lisent les valeurs figées de la version. Base : 3 migrations
additives ou d'élargissement (suivi des e-mails, canaux Facebook / Instagram,
provenance des demandes) + 1 policy de lecture des cartes conseiller pour la
direction ; aucune donnée supprimée ni réécrite.

**Points en suspens.**
- Démonstration de fin d'étape 4 : première vraie publication depuis l'écran
  « Publier » (partage natif du téléphone jamais essayé en réel).
- Carte du conseiller de Tom Fourmond à remplir.
- Aperçu de lien : la bande « non contractuel » de l'image peut être rognée par
  WhatsApp / LinkedIn (la mention écrite dans la description compense).
- Un compte direction ne peut pas lire `utilisateurs` (sans effet aujourd'hui).
- Mémorandum : pages blanches possibles en PDF (vu en essai local).
- Hors projet : workflows `verify-organisation-jour` et `verify-refonte-lot4`
  illisibles par GitHub (YAML invalide), le premier échoue aussi en local.
- Écriture de la clé hashtags possible en base par tout collaborateur de bureau
  (comme les autres réglages des modèles).

**Entrées ajoutées dans `src/Renovation/journalMaj.js`** (09-11/12/2026) :
photos depuis l'ordinateur ou Google Drive ; référence du bien, carte de la
ville, logements après travaux ; retour en arrière ; nouvelle version à la
demande ; fiche A4 ; même clé Google pour la carte ; carte du conseiller sur
les supports ; encadré contact et téléphone lisible ; formulaire à 4 champs ;
e-mails du formulaire ; informations publiées ; plan des lots ; carte du
conseiller flottante ; visuels de projection ; rendu IA ; projection en photo
principale ; mention dans l'aperçu de lien et villes composées ; carrousel ;
textes par réseau et hashtags ; canaux Facebook et Instagram ; lien par réseau ;
écran « Publier » ; analyses par réseau.

