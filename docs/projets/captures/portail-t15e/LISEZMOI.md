# Captures — marché immobilier et presse sur la page « Actualités immobilières » (14/12/2026)

Produites par `node scripts/apercu-actualites-marche.mjs` (vrai composant `ActualitesEcran.jsx`, état calculé
par le vrai `etatActualites()`), téléphone 390 px et ordinateur 1280 px.

- `actualites-marche-*.png` / `.html` : **titres de presse, noms des journaux et indicateurs INSEE = ÉCHANTILLONS
  RÉELS** reçus le 14/12/2026 (flux du Figaro Immobilier, du Monde Immobilier, de BFM Immo, du Journal de
  l'Agence, de 20 Minutes, recherches Google Actualités « immobilier Angers », « logement Angers »,
  « immobilier Pays de la Loire », séries INSEE), lus par le vrai module de collecte, filtre et doublons compris.
  **Le passage de collecte et les actualités officielles (« Exemple fictif : … ») sont un exemple issu des tests,
  données fictives.** Ce n'est pas un affichage de la base : rien n'est encore collecté pour la presse en
  production.
- **Les photos des journaux ne figurent pas dans les captures** : elles n'ont pas été chargées (engagement : aucune
  photo d'éditeur copiée chez Profero). Elles sont remplacées par le visuel neutre Profero, comme l'écran le fait
  quand une photo ne se charge pas. Dans l'application, la photo s'affiche, chargée depuis le site du journal,
  pour les titres dont le flux en fournit une (Figaro, Monde, BFM Immo, 20 Minutes ; pas le Journal de l'Agence ni
  Google Actualités).
- `etats-telephone.png` / `etats.html` : exemple issu des tests, données fictives — une série INSEE et un journal
  en panne, tous les journaux en panne, rien de nouveau cette semaine, pas encore collecté, lecture impossible.
