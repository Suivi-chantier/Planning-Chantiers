# Indicateurs de Prospection : « En retard » et « CA potentiel »

Proposition à valider. Aucun code modifié. Sources : `src/Invest/Prospection.jsx` (état du 01/12/2026).

## « En retard »
| Écran | Ligne | Règle actuelle |
|---|---|---|
| Bouton rapide « En retard » (`stats.relances`) | ~3407 | échéance < aujourd'hui **et** statut ∉ {perdu, converti} — **les « signé » sont comptés** |
| Liste filtrée par ce bouton | ~3544 | échéance < aujourd'hui **et** statut ∉ {perdu, converti, signe} |
| Analyse « Retards » | 1495 | échéance < aujourd'hui **et** actif (∉ perdu, converti, signe) |
| Planning « En retard » | ~3429 | idem actif |
| Score / pénalité (`isLate`) | 466 | échéance < aujourd'hui, **tous statuts** |
| Fiche Missions / CRM (`retardJours`) | crm/* | autre définition, sur les missions |

**Écart confirmé** : le chiffre du bouton peut dépasser le nombre de lignes affichées après clic (prospects « signé » comptés, puis exclus de la liste), et diffère de l'Analyse.

**Règle proposée** : en retard = prospect *actif* (∉ perdu, converti, signe) avec `date_prochaine_action` **strictement avant aujourd'hui**. Un prospect perdu ou signé n'est jamais en retard. Un prospect actif **sans échéance** n'est pas « en retard » mais « à planifier » : indicateur distinct, jamais mélangé à zéro retard.
Mise en œuvre : une seule fonction pure partagée (module `.mjs` + script `verif-*`), utilisée par le bouton, la liste, l'Analyse, le planning et — plus tard — « Mon travail ».

## « CA potentiel »
| Écran | Ligne | Règle actuelle |
|---|---|---|
| KPI haut de page (`stats.ca`) | 3408 | somme de **tous** les prospects, perdus, signés et convertis compris |
| Analyse « Potentiel » | 1501 | idem |
| Analyse « CA signé » | 1502 | signés/convertis, même champ |
| Barres par statut / par source | 1594-1595 | même champ, par groupe |
| Fiche prospect | 2365 | champ du prospect, 0 si vide |

Champ : `ca_potentiel_ht`, à défaut `honoraires_estimes_ht`, à défaut **0**.

**Écarts confirmés** :
1. Le « potentiel » inclut les prospects **perdus** : il est surévalué.
2. Il inclut aussi les signés, qui sont déjà comptés dans « CA signé » (le sous-titre affiche « Potentiel : X » à côté de « CA signé » : les deux se recoupent).
3. Une valeur non renseignée devient **0** : on ne distingue pas « 0 € » d'« inconnu ».

**Règle proposée** :
- CA potentiel = somme des prospects **actifs** ayant un montant renseigné (> 0). Perdus exclus. Signés/convertis comptés à part dans « CA signé », sans recouvrement.
- Afficher à côté : « N prospects actifs sans montant » (inconnu), et non un 0 silencieux.
- Montant « à confirmer » : pas de champ dédié aujourd'hui ; à décider si on en crée un (migration) ou si « sans montant » suffit.

## Décisions à prendre
1. Valider les deux règles ci-dessus.
2. « Prospect sans échéance » : compté dans « À traiter » ? (proposition : oui, séparé de « En retard »).
3. Un prospect « converti » reste-t-il hors CA potentiel ? (proposition : oui, il passe dans « CA signé » seulement une fois la signature explicite).
