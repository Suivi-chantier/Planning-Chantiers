exemple issu des tests, données fictives

Échantillons figés des réponses des sources du quotidien immobilier (tâche 15 du projet
portail-client-invest), utilisés par `scripts/verif-quotidien-collecte.mjs` : aucun appel réseau
dans les contrôles.

- `bofip.xml`, `insee.xml`, `service-public.html`, `anil.html` : **structure** relevée le
  11/12/2026 sur la vraie source (balises, attributs, format des dates), **contenu inventé**
  (titres, liens, identifiants fictifs).
- `webstat.json`, `legifrance.json`, `judilibre.json` : format **documenté** de l'API, NON
  vérifié sur la vraie source (clé d'accès nécessaire), contenu inventé.
