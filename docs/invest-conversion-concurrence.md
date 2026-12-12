# Conversion prospect → client : reprise et conversions simultanées

Deux situations différentes, deux protections différentes.

| Situation | Protection | Où |
|---|---|---|
| Reprise après interruption (client créé, prospect non marqué) | Le code retrouve le client par `converted_client_id` ou `strategie_data.prospect_id` et le rattache | Interface (livré) |
| Double clic d'un même utilisateur | Verrou `conversionEnCours` | Interface (livré) |
| **Deux collaborateurs convertissent le même prospect en même temps** | **Rien aujourd'hui.** Les deux lisent « pas de client », les deux créent : deux fiches client, une seule reste liée au prospect | À garantir côté base |

## Ce qui se passe sans index
A et B cliquent à quelques secondes d'écart. Chacun lit : aucun client issu du prospect. Chacun insère. Le dernier à marquer le prospect gagne `converted_client_id` ; l'autre fiche est un orphelin (doublon) dans le CRM.

## Garantie côté base
`sql/202612_invest_clients_prospect_unique_BROUILLON.sql` : index unique partiel sur `strategie_data->>'prospect_id'`. Le second insert échoue (code 23505). Le code, dans cette PR, traite ce cas : il relit la fiche créée par l'autre collaborateur et la rattache, sans message d'erreur ni doublon.

## Contrôles avant de créer l'index (lecture seule)
1. Requête 3 de `sql/202612_invest_conversion_diagnostic_signatures.sql` : doit renvoyer 0 ligne. Sinon la création échoue ; traiter les doublons à la main d'abord.
2. Vérifier que l'index n'existe pas : `select indexname from pg_indexes where indexname = 'invest_clients_prospect_origine_uniq';`
3. Déployer **le code d'abord, l'index ensuite** : avec l'index seul, l'ancien code afficherait une erreur brute au second collaborateur.

## Limite restante
Le marquage du prospect et la création du client restent deux écritures. Une transaction serait possible via une fonction SQL (RPC) ; non faite, à décider si la reprise suffit.
