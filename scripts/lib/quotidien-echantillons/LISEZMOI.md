exemple issu des tests, données fictives

Échantillons figés des réponses des sources du quotidien immobilier (tâche 15 du projet
portail-client-invest), utilisés par `scripts/verif-quotidien-collecte.mjs` : aucun appel réseau
dans les contrôles.

- `bofip.xml`, `insee.xml`, `service-public.html`, `anil.html` : **structure** relevée le
  11/12/2026 sur la vraie source (balises, attributs, format des dates), **contenu inventé**
  (titres, liens, identifiants fictifs).
- `legifrance.json`, `judilibre.json` : format **documenté** de l'API, NON
  vérifié sur la vraie source (clé d'accès nécessaire), contenu inventé.
- `legifrance-jo-20261214.json` : **ÉCHANTILLON RÉEL**, pas une donnée fictive — les 50 textes du
  Journal officiel ramenés par le premier passage réel de Légifrance (14/12/2026) : titres,
  natures, identifiants JORFTEXT et dates de publication tels qu'enregistrés en base (données
  publiques du JO). Les champs que la collecte n'enregistre pas (nombre total annoncé, autres
  métadonnées) sont omis. Sert à figer le filtre thématique immobilier : ce qu'il garde, ce
  qu'il écarte.
- `bce-mir-fr-20261214.csv` : **ÉCHANTILLON RÉEL**, pas une donnée fictive — réponse telle que
  reçue le 14/12/2026 du portail de données de la BCE (`data-api.ecb.europa.eu`, série
  `MIR.M.FR.B.A2C.A.R.A.2250.EUR.N`, 3 dernières observations, format `csvdata`) : taux moyen des
  nouveaux crédits à l'habitat aux particuliers en France, août 2026 : 3,2 ; septembre : 3,19 ;
  octobre : 3,23. Fichier gardé octet pour octet (fins de ligne CRLF, champ entre guillemets
  contenant des virgules).
