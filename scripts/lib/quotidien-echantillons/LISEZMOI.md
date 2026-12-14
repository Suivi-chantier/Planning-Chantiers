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
- `presse-figaro-immobilier-20261214.xml`, `presse-bfm-immo-20261214.xml`,
  `presse-journal-agence-20261214.xml`, `presse-20-minutes-20261214.xml` :
  **ÉCHANTILLONS RÉELS**, pas des données fictives — extraits des flux RSS reçus le 14/12/2026
  (décision de Matthieu du 14/12/2026 : titres de la presse immobilière). Titres, liens, dates et
  adresses des visuels tels que reçus ; **descriptions, légendes et crédits photo retirés** (aucun
  texte d'article au-delà du titre). Chaque fichier le rappelle en commentaire en tête.
  Les échantillons du Monde et de Google Actualités ont été retirés le 14/12/2026 (sources
  retirées par Matthieu pour leurs conditions d'utilisation).
- `insee-bdm-<idbank>-20261214.xml` : **ÉCHANTILLONS RÉELS** — réponses SDMX de la Banque de
  données macroéconomiques de l'INSEE du 14/12/2026, gardées telles quelles : IRL (001515333),
  prix des logements anciens France métropolitaine CVS (010567059) et province CVS (010567073),
  ICC (000008630), index BT01 (001710986, 13 mois), ILC (001532540).
- `bce-euribor-3m-20261214.csv` : **ÉCHANTILLON RÉEL**, pas une donnée fictive — réponse telle que
  reçue le 14/12/2026 du portail de données de la BCE (série `FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA`,
  « Euribor 3-month - Historical close, average of observations through period », 3 dernières
  observations, format `csvdata`) : septembre 2026 : 2,6350455 ; octobre : 2,6346818 ;
  novembre : 2,7874762. Fichier gardé octet pour octet (fins de ligne CRLF).
- `credit-logement-20261214.html` : **ÉCHANTILLON RÉEL**, pas une donnée fictive — page d'accueil de
  L'Observatoire Crédit Logement / CSA reçue le 14/12/2026 (`https://lobservatoire.creditlogement.fr/`,
  destination de `https://www.lobservatoirecreditlogement.fr/`), **réduite au bloc « Dernière
  publication mensuelle »** : mois (novembre 2026), taux moyen 3,66 % (+ 0,18 vs octobre), durée
  moyenne 256 mois (+ 4 mois), gardés tels quels ; le reste de la page, textes de commentaire
  compris, est retiré. Le fichier le rappelle en commentaire en tête.
- `service-public-20261214.html` : **ÉCHANTILLON RÉEL**, pas une donnée fictive — page « Actualités
  des particuliers » de service-public.fr reçue le 14/12/2026
  (`https://www.service-public.gouv.fr/particuliers/actualites`, HTTP 200), **réduite à ses 22 cartes
  d'actualité** (titre, lien, date, thème affiché sur la carte, fragments recopiés tels quels ; le reste
  de la page est retiré). Fige le filtre thématique immobilier appliqué à service-public.fr : 2 actualités
  gardées (« Loyers impayés et aides au logement : les règles vont évoluer », « Estimez la valeur de
  votre bien immobilier »), 20 écartées (transports, tabac, soldes, retraites, procurations…).
