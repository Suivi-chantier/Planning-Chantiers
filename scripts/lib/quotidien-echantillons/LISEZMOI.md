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
- `presse-figaro-immobilier-20261214.xml`, `presse-le-monde-immobilier-20261214.xml`,
  `presse-bfm-immo-20261214.xml`, `presse-journal-agence-20261214.xml`, `presse-20-minutes-20261214.xml` :
  **ÉCHANTILLONS RÉELS**, pas des données fictives — extraits des flux RSS reçus le 14/12/2026
  (décision de Matthieu du 14/12/2026 : titres de la presse immobilière). Titres, liens, dates et
  adresses des visuels tels que reçus ; **descriptions, légendes et crédits photo retirés** (aucun
  texte d'article au-delà du titre). Chaque fichier le rappelle en commentaire en tête.
- `google-immobilier-angers-20261214.xml`, `google-logement-angers-20261214.xml`,
  `google-immobilier-pays-de-la-loire-20261214.xml` : **ÉCHANTILLONS RÉELS** — réponses complètes
  de Google Actualités (recherches sur 7 jours) du 14/12/2026, descriptions retirées. Servent à
  figer le nettoyage des titres (« - Journal »), le filtre thématique (Miss France, grippe, EPR2,
  football… écartés) et les doublons entre recherches.
- `insee-bdm-<idbank>-20261214.xml` : **ÉCHANTILLONS RÉELS** — réponses SDMX de la Banque de
  données macroéconomiques de l'INSEE du 14/12/2026, gardées telles quelles : IRL (001515333),
  prix des logements anciens France métropolitaine CVS (010567059) et province CVS (010567073),
  ICC (000008630), index BT01 (001710986, 13 mois), ILC (001532540).
