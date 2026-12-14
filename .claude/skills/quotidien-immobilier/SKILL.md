---
name: quotidien-immobilier
description: Ligne éditoriale et règles du quotidien immobilier Profero (actualité taux, banques, lois, fiscalité, jurisprudence, marché) publié dans le portail client et sur www.groupe-profero.com. À charger pour rédiger, coder (collecte, brouillons, validation, publication) ou relire un article du quotidien.
---

# Quotidien immobilier Profero

Une actualité immobilière courte, chaque jour ouvré, publiée dans le portail
client Invest et sur le site www.groupe-profero.com. Règles décidées par
Matthieu (projet `docs/projets/portail-client-invest.md`, tâches 15 à 17b).

## Ligne éditoriale

- **Pédagogique** : on explique, on ne suppose pas que le lecteur connaît le
  sujet. Pas de jargon sans explication.
- **Posture d'expert terrain** : Profero parle de ce qu'il voit en
  accompagnant des investisseurs, sobrement, sans effet d'annonce.
- **Orientée investisseur** : chaque article répond à « qu'est-ce que ça change
  pour quelqu'un qui investit dans l'immobilier ? ».
- **Même contenu pour tous** les clients ; pas de version personnalisée.
- Les mêmes articles validés sont publiés sur www.groupe-profero.com : écrire
  pour un lecteur qui ne connaît pas Profero.

## Rubriques

1. Taux (taux de crédit immobilier, taux directeurs)
2. Conditions bancaires (durées, apport, critères d'octroi)
3. Lois et réglementation
4. Fiscalité
5. Jurisprudence
6. Marché (prix, volumes, loyers)

## Rythme

- Du **lundi au vendredi**, brouillons **prêts à 7 h**.
- Le **lundi matin**, en plus, un **récapitulatif du week-end** (ce qui a été
  collecté samedi et dimanche).
- Pas de publication le week-end.

## Validation : rien n'est publié sans un humain

| Rubrique | Qui valide |
|----------|-----------|
| Taux, conditions bancaires, marché (actualité générale) | un conseiller |
| Lois et réglementation, fiscalité, jurisprudence | **Matthieu uniquement** |

- Un conseiller **ne peut pas** valider un article de loi, de fiscalité ou de
  jurisprudence : le contrôle doit être fait par l'application, pas seulement
  par l'écran.
- Un brouillon non validé n'apparaît nulle part (ni portail, ni site).
- Un article qui touche plusieurs rubriques suit la règle la plus stricte.

## Sources autorisées

Sources officielles, citées avec lien et date :

- Banque de France, statistiques publiées par la BCE sur data.ecb.europa.eu
  (taux des crédits immobiliers)
- Légifrance et Journal officiel (textes de loi, décrets)
- Judilibre (décisions de la Cour de cassation et des juridictions)
- BOFiP (doctrine fiscale)
- service-public.fr
- ANIL (information logement)
- INSEE (statistiques)

**La presse sert seulement de signal** : elle peut indiquer qu'un sujet existe,
on remonte alors à la source officielle. On ne recopie jamais un article de
presse, on ne le paraphrase pas de près, on ne cite pas un chiffre de presse
sans l'avoir retrouvé à la source.

**Titres de presse sur la page interne** (décision de Matthieu du 14/12/2026) : la
page « Actualités immobilières » des collaborateurs Invest montre les titres de la
presse immobilière nationale (Figaro Immobilier, BFM Immo, Journal de l'Agence,
20 Minutes) et les indicateurs INSEE du marché. Le Monde et Google Actualités sont
exclus : leurs flux sont réservés à un usage personnel, non professionnel. Pour la presse : titre, lien, nom
du journal, date et visuel **fourni par le flux** (chargé depuis l'adresse de
l'éditeur, jamais copié chez Profero, sinon visuel neutre Profero) — **aucun texte
d'article** (ni description ni résumé du flux). Jamais sur le site public ni le
portail client ; ces titres ne sont pas une source citable d'un article.

## Format d'un article

```
Titre — court, factuel, sans point d'exclamation
Chapô — 2 ou 3 phrases : le fait, daté
Corps — l'explication, en quelques paragraphes courts
Ce que ça change pour un investisseur — concret, prudent
Source — nom de la source, lien, date de publication de la source
Information générale, ne constitue pas un conseil personnalisé.
```

La mention finale est **obligatoire sur chaque article**, à l'écran comme sur
le site.

## Interdits

- **Aucun chiffre sans source datée.** Un taux, un prix, un plafond : la source
  et sa date sont affichées à côté.
- **Aucune donnée inventée**, ni par l'IA qui rédige les brouillons, ni dans un
  exemple. Un exemple tiré des tests porte la mention « exemple issu des tests,
  données fictives ».
- **Une source en échec reste visible** : si la collecte d'une source échoue,
  l'écran de validation l'affiche « source indisponible » ; jamais « pas
  d'actualité » ni une rubrique vide silencieuse.
- **Pas de promesse de rendement**, pas de conseil personnalisé (« vous devriez
  acheter… »), pas de recommandation d'un produit.
- Pas d'affirmation juridique ou fiscale précise (article de loi, date
  d'entrée en vigueur, seuil) qui ne soit pas lue dans la source citée. En cas
  de doute, on écrit moins et on renvoie à la source.

## Côté code

- Collecte, rédaction des brouillons, validation et publication sont séparées :
  le module qui met en forme un article est pur (`.mjs`, données en paramètre,
  pas d'horloge).
- Réutiliser l'existant : service d'IA `api/ai.js`, tâches planifiées
  `api/cron-dispatcher.js`.
- Une nouvelle table reçoit `profero_collaborateurs_seulement` ; l'ouverture
  au portail client se fait par une vue dédiée ne montrant que les articles
  validés.
- Pour l'affichage dans le portail : charte et vocabulaire de la skill
  `portail-client`.

## Relecture d'un article : liste de contrôle

- [ ] Rubrique et valideur correspondent au tableau ci-dessus.
- [ ] Chaque chiffre a sa source et sa date.
- [ ] Le lien de la source fonctionne et vient d'une source autorisée.
- [ ] Rien n'est recopié de la presse.
- [ ] « Ce que ça change pour un investisseur » est présent et prudent.
- [ ] Aucune promesse de rendement.
- [ ] Mention « Information générale, ne constitue pas un conseil
      personnalisé. » présente.
