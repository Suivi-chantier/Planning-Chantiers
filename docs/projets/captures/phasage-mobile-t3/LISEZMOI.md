# Phasage sur téléphone — tâche 3 : feuille « mise à jour rapide » d'une tâche (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement, code de la branche pour « après », code de
`main` avant la tâche pour « avant ») avec une base Supabase **simulée** (même recette que les
tâches 1 et 2 : annexe A de `docs/projets/appli-mobile-bureau-releve.md`). Chantier « FICTIF
Chantier 1 », ouvrage « FICTIF Alimentation PER », quatre tâches et quatre ouvriers inventés
(« Fictif Véronique », « Fictif Stéphane », « Fictif Ouvrier Trois », « Fictif Ouvrier Quatre »).
Aucune requête vers la vraie base.

Pour ces captures, la base simulée **accepte** la sauvegarde du phasage : chaque appel à la
sauvegarde (`conducteur_sauvegarder_phasage_v2`, la même que sur ordinateur) est noté, et les
ouvrages envoyés sont gardés dans le navigateur pour être relus après rechargement. C'est
pourquoi la pastille affiche « Sauvegardé » (à la tâche 2, elle affichait « Erreur »).

- **01** : téléphone 390 × 844 px — carte « FICTIF Raccordement nourrice » touchée : la feuille
  s'ouvre (avancement 25 %).
- **02** : même feuille après appui sur « 50 % » : le bouton 50 % est allumé, le chiffre en haut
  et la case « Autre » passent à 50.
- **03** : feuille fermée : la carte affiche « 50 % ».
- **04** : après rechargement complet de la page : la carte relit « 50 % ».
- **05** : « Modifier tout » ouvre la fenêtre complète existante (avancement 50).
- **06** : tâche suivie en quantités (« 12 / 40 m² · 30 % ») : lecture seule, sans boutons %.
  Ce suivi est **éteint** aujourd'hui dans toute l'application ; pour cette seule capture, le
  serveur de test l'a rallumé (simulation), afin de montrer que la feuille respecte ce cas.
- **07 / 08 / 09** : ordinateur 1 280 × 800 px avant / après — à l'ouverture (07), au survol
  d'une carte, panneau de saisie déplié (08), après un clic sur la carte, grande fenêtre ouverte
  (09). Images identiques pixel pour pixel (08 entièrement ; 07 et 09 à l'exception de
  l'indicateur « En ligne » en bas du menu, point vert animé de 8 × 8 px).
- **10** : écran court 390 × 560 px, feuille défilée jusqu'en bas : l'en-tête (nom, heures,
  bouton Fermer) reste visible.

## Écriture produite par l'appui sur « 50 % » (base simulée)

Un seul appel à la sauvegarde du phasage, `conducteur_sauvegarder_phasage_v2`, avec la tâche
« FICTIF Raccordement nourrice » à `avancement: 50` et le journal
`{ source: "phasage", dates: { t2: "2026-12-17" } }` (date « réalisé le » affichée dans la
feuille). C'est exactement ce que produit la saisie dans le panneau ordinateur, qui appelle la
même fonction. Cocher « Fictif Stéphane » sur « FICTIF Pose collecteur » envoie de même
`ouvriers: ["Fictif Stéphane"]`.

## Mesures dans la feuille (390 px, Playwright, facteur 1)

| Mesure | Résultat |
|---|---|
| Cibles tactiles (16 boutons et champs) | toutes ≥ 44 px (gros boutons 48 px, Fermer 44 × 44 px) |
| Textes sous 15 px | aucun |
| Empilement | feuille dans `body`, z-index 1000, au-dessus de la barre du bas et de « Mes tâches » |
| Panneau au survol (`.p2-tache-expand`) dans les cartes téléphone | 0 (4 sur ordinateur, inchangé) |
