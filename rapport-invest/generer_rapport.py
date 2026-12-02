"""Génère le rapport PDF « Revue de la partie Invest » (charte Profero).

Un chapitre par page revue. Les visuels sont des exemples issus des tests,
avec des données fictives : chaque image le rappelle dans sa légende.

Usage : python3 rapport-invest/generer_rapport.py
"""
import sys
from pathlib import Path

from PIL import Image

ICI = Path(__file__).resolve().parent
SKILL = next(Path("/root/.claude/skills").rglob("profero-pdf/scripts"), None)
sys.path.insert(0, str(SKILL))
from profero_pdf import *  # noqa: E402,F401

CACHE = Path("/tmp/rapport-invest-images")
CACHE.mkdir(exist_ok=True)
MENTION = "Exemple issu des tests, données fictives"

PAGES = [
    ("01", "Tableau de bord", "Maquettes faites"),
    ("02", "Prospection", "Maquettes faites"),
    ("03", "CRM Clients", "Maquettes faites"),
    ("04", "Sourcing", "Maquettes faites"),
    ("05", "Biens", "Maquettes faites"),
    ("06", "Opportunités", "Page jugée réussie"),
    ("07", "Simulateur", "Pas de remarque"),
    ("08", "État des lieux", "Pas de remarque"),
    ("09", "Urbanisme", "Pas de remarque"),
    ("10", "Finance", "Pas de remarque"),
    ("11", "Suivi financier", "Pas de remarque"),
    ("12", "Admin", "Pas de remarque"),
]


def jpg(chemin, largeur=1600):
    """Copie allégée (JPEG) d'une capture, pour garder un PDF léger."""
    src = ICI / chemin
    out = CACHE / (src.parent.name + "-" + src.stem + ".jpg")
    im = Image.open(src).convert("RGB")
    if im.width > largeur:
        im = im.resize((largeur, round(im.height * largeur / im.width)), Image.LANCZOS)
    im.save(out, "JPEG", quality=84)
    return out.as_uri()


def visuel(chemin, legende, hauteur_max="190mm", largeur="100%"):
    return raw(
        f'<div style="border:1px solid #e4e8f2;border-radius:12px;padding:6px;background:#fff;'
        f'margin:6px 0 10px;page-break-inside:avoid;width:{largeur};box-sizing:border-box">'
        f'<img src="{jpg(chemin)}" style="width:100%;max-height:{hauteur_max};object-fit:contain;'
        f'object-position:top;border-radius:8px;display:block">'
        f'<div style="font-size:7.8pt;color:#5a6478;padding:5px 3px 1px">{e(legende)} — '
        f'<b>{MENTION}</b></div></div>')


def cote_a_cote(*blocs):
    cell = "".join(f'<td style="vertical-align:top;padding:0 5px;width:{100 // len(blocs)}%">{b}</td>' for b in blocs)
    return raw(f'<table style="width:100%;border-collapse:collapse;page-break-inside:avoid"><tr>{cell}</tr></table>')


def saut():
    return raw('<div style="page-break-before:always"></div>')


# ── Couverture ─────────────────────────────────────────────────────────────
def couverture():
    faites = sum(1 for p in PAGES if p[2] not in ("Pas de remarque",))
    body = hero(
        "Revue de la partie Invest",
        eyebrow="Rapport pour Matthieu",
        subtitle="Avis et propositions d'amélioration, page par page",
        pills=["Décembre 2026", f"{len(PAGES)} pages revues"],
        kpi=("Pages avec propositions", f"{faites - 1} / {len(PAGES)}", 100 * (faites - 1) / len(PAGES)),
    )
    body += section("Objet du rapport")
    body += callout(
        "Matthieu m'a demandé de parcourir la partie Invest de l'application et de donner mon avis. "
        "Pour chaque page : ce qui fonctionne, ce qui gêne, puis une ou deux propositions visuelles "
        "dans le style de l'application.")
    body += section("Comment lire les visuels")
    body += bullets([
        ("Les captures « aujourd'hui » viennent du vrai code de l'application",
         "Elles montrent l'écran tel qu'il s'affiche, rempli avec des clients, biens et prospects inventés."),
        ("Les propositions sont des maquettes",
         "Rien n'a été modifié dans l'application en service. Ce sont des images pour discuter."),
        ("Les noms et les chiffres sont fictifs",
         "Chaque image le rappelle dans sa légende. Ils ne disent rien de l'activité réelle."),
    ])
    body += section("Sommaire")
    body += table(["N°", "Page", "État de la revue"], [[n, p, s] for n, p, s in PAGES])
    return body


# ── 01 · Tableau de bord ───────────────────────────────────────────────────
def tableau_de_bord():
    d = "01-tableau-de-bord/"
    body = saut()
    body += hero(
        "Tableau de bord",
        eyebrow="Page 01",
        subtitle="La page d'accueil : ce qu'il faut traiter aujourd'hui",
        pills=["8 constats", "2 propositions"],
        kpi=("Propositions", "2", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "C'est la première page qu'on voit en ouvrant Invest. Elle rassemble les clients, biens, "
        "prospects et tâches d'équipe qui demandent une action, et permet de décider la suite "
        "pour chacun.")
    body += section("La page aujourd'hui")
    body += visuel(d + "actuel-light.png", "Tableau de bord actuel, sur ordinateur", hauteur_max="150mm")
    body += section("Ce qui gêne")
    body += bullets([
        ("Interface chargée et peu intuitive",
         "Beaucoup de boutons et de couleurs, peu de contraste entre les lignes : l'œil ne sait pas où aller."),
        ("Le même client apparaît deux fois",
         "Dans la liste centrale et dans le panneau « Dossiers Invest », avec la même alerte. "
         "La page promet pourtant « un dossier = une ligne, sans doublon »."),
        ("Tous les biens ont la même action",
         "« Prévoir l'action suivante sur le bien » : ce texte ne dit rien sur le bien concerné."),
        ("Trop de rouge",
         "Presque tout est classé « À décider » et en urgent. Quand tout est urgent, plus rien ne ressort."),
        ("Valider une décision demande beaucoup de saisie",
         "Cinq champs obligatoires, dont un commentaire, même pour une décision simple."),
        ("Sur téléphone, trop de boutons avant le contenu",
         "Huit boutons de vues et de filtres avant le premier dossier."),
        ("Des textes coupés",
         "Par exemple « balle Pr… » : l'information utile, qui a la main sur le dossier, disparaît."),
        ("Police « machine à écrire » dans les champs",
         "Différente du reste de l'écran, elle donne un aspect moins soigné."),
    ])
    body += cote_a_cote(
        visuel(d + "actuel-decider-light.png", "Volet « Décider » actuel", hauteur_max="95mm"),
        visuel(d + "actuel-mobile-light.png", "Version téléphone actuelle", hauteur_max="95mm"),
    )

    # Proposition 1
    body += saut()
    body += section("Proposition 1 — Invest épuré")
    body += callout(
        "On garde le style actuel d'Invest, mais on range la page : une liste en tableau, "
        "deux niveaux d'urgence seulement, et une validation en un clic.")
    body += visuel(d + "maquette1-bureau.png", "Proposition 1, sur ordinateur", hauteur_max="160mm")
    body += bullets([
        ("Des lignes bien distinctes",
         "Colonnes titrées (Dossier, Pourquoi, Prochaine action, Qui, Quand), une ligne sur deux teintée."),
        ("Deux niveaux d'urgence",
         "« En retard ou bloqué » en rouge, « Prévu aujourd'hui » en orange. Le reste de la semaine est replié."),
        ("Plus de doublon",
         "Le panneau de droite montre seulement qui a la main et à quelle étape sont les dossiers."),
        ("Une action précise par bien, et plus aucun texte coupé",
         "Par exemple « Envoyer l'offre au vendeur ». « La main : Banque » devient une petite étiquette."),
    ])
    body += cote_a_cote(
        visuel(d + "maquette1-traiter.png", "Proposition 1 : volet « Traiter »", hauteur_max="110mm"),
        visuel(d + "maquette1-telephone.png", "Proposition 1, sur téléphone", hauteur_max="110mm"),
    )
    body += bullets([
        ("Valider en un clic",
         "Six gros boutons (Fait, Relancé j'attends, Reporter…). La suite est pré-remplie, la note devient "
         "facultative, sauf pour « Abandonner »."),
        ("Sur téléphone, le premier dossier dès le premier écran",
         "Les filtres tiennent dans un seul bouton, les compteurs défilent sur une ligne."),
        ("La même police partout", "Les champs de saisie reprennent la police du reste de l'écran."),
    ])

    # Proposition 2
    body += saut()
    body += section("Proposition 2 — Inspirée de la Rénovation")
    body += callout(
        "On reprend la présentation du tableau de bord Rénovation : un bandeau d'accueil, des tuiles "
        "de chiffres, et des cartes colorées. Les corrections de la proposition 1 s'appliquent aussi.")
    body += visuel(d + "maquette2-bureau.png", "Proposition 2, sur ordinateur", hauteur_max="160mm")
    body += cote_a_cote(
        visuel(d + "maquette2-telephone.png", "Proposition 2, sur téléphone", hauteur_max="120mm"),
        bullets([
            ("Un bandeau « Bonjour Matthieu »", "La journée résumée en une phrase."),
            ("Quatre tuiles", "En retard, Aujourd'hui, Confié à l'équipe, Traité, comme en Rénovation."),
            ("Des cartes colorées par type", "Client en bleu, bien en vert, prospect en violet."),
            ("Des repères à droite et en bas",
             "Mes priorités, l'avancement par étape, la charge de chaque personne, les échéances de la semaine."),
        ]),
    )

    # Comparaison
    body += section("Comparaison et avis")
    body += table(
        ["", "Proposition 1 — Invest épuré", "Proposition 2 — Style Rénovation"],
        [
            ["Points forts", "Efficace sur une longue liste, tout tient à l'écran",
             "Plus agréable, cohérente avec la Rénovation"],
            ["Limites", "Plus austère", "Prend plus de place, plus de défilement"],
            ["Pour qui", "Usage quotidien intensif", "Vue d'ensemble, lecture rapide"],
        ],
    )
    body += callout(
        "Les deux propositions plaisent. Une version mixte est possible : le bandeau et les tuiles de la "
        "proposition 2 avec la liste en tableau de la proposition 1.")
    body += section("Ce qui change aussi le fonctionnement")
    body += bullets([
        ("Une action précise pour chaque bien",
         "La page doit proposer une action selon l'état du bien (offre à envoyer, analyse à lancer…)."),
        ("La validation en un clic",
         "Le commentaire ne serait plus obligatoire pour toutes les décisions."),
    ])
    return body


# ── 02 · Prospection ───────────────────────────────────────────────────────
def prospection():
    d = "02-prospection/"
    body = saut()
    body += hero(
        "Prospection",
        eyebrow="Page 02",
        subtitle="Le suivi des contacts entrants, du premier appel à la signature",
        pills=["9 constats", "2 propositions"],
        kpi=("Propositions", "2", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "Elle suit chaque prospect depuis son arrivée (site, recommandation, salon…) jusqu'à la "
        "signature ou l'abandon. Cinq vues sont proposées : Pipeline, Par conseiller, Liste, Planning "
        "des relances et Analyse.")
    body += section("La page aujourd'hui")
    body += visuel(d + "actuel-pipeline.png", "Vue Pipeline actuelle : les colonnes Proposition et Signé sont hors de l'écran, à droite", hauteur_max="120mm")
    body += cote_a_cote(
        visuel(d + "actuel-liste.png", "Vue Liste actuelle", hauteur_max="100mm"),
        visuel(d + "actuel-analyse.png", "Vue Analyse actuelle", hauteur_max="100mm"),
    )
    body += section("Ce qui gêne")
    body += bullets([
        ("Le Pipeline ne tient pas à l'écran",
         "Neuf colonnes : Proposition et Signé, les plus importantes, sont cachées à droite. "
         "Trois colonnes disent presque la même chose : Relance, Relance 1, Relance 2."),
        ("Beaucoup de place avant le contenu",
         "Quatre chiffres, la recherche, cinq filtres et cinq grands boutons de vues occupent la moitié de l'écran."),
        ("Un texte technique toujours affiché",
         "« Import accepté : CSV, JSON, TXT, VCF… » n'est utile qu'au moment d'importer."),
        ("Des chiffres qui ne se recoupent pas",
         "« 13 prospects actifs » en haut, « 16 prospects » dans Analyse ; « À traiter 6 » et « En retard 4 » "
         "sans explication de la différence."),
        ("Un score qui étonne",
         "Un prospect en simple RDV peut être « Chaud 91/100 » et un prospect avec proposition envoyée 74/100, "
         "sans que la carte explique pourquoi."),
        ("Une fiche prospect très longue",
         "Le score occupe tout le haut, la barre d'actions recouvre le contenu, les champs utilisent une police « machine à écrire »."),
        ("Le Planning coupe les noms et cache des cartes",
         "« Manon Fictif-P… » ; des prospects en retard ne sont visibles qu'en faisant défiler une petite colonne."),
        ("Sur téléphone, la page est cassée",
         "Les boutons du haut dépassent de l'écran et un grand cadre vide prend la place du contenu."),
        ("Les prospects vivent à deux endroits",
         "Certains sont saisis dans le CRM Clients et n'apparaissent pas ici, alors que le Tableau de bord mélange "
         "les deux. Il faut décider où un prospect se saisit."),
    ])
    body += cote_a_cote(
        visuel(d + "actuel-fiche.png", "Fiche prospect actuelle", hauteur_max="95mm"),
        visuel(d + "actuel-planning.png", "Vue Planning actuelle", hauteur_max="95mm"),
        visuel(d + "actuel-mobile.png", "Version téléphone actuelle", hauteur_max="95mm"),
    )

    body += saut()
    body += section("Proposition 1 — Invest épuré")
    body += callout(
        "Une page plus calme : un en-tête d'une ligne, quatre vues au lieu de cinq, et un Pipeline "
        "de six colonnes qui tient entièrement à l'écran.")
    body += visuel(d + "maquette1-bureau.png", "Proposition 1 : Pipeline sur ordinateur", hauteur_max="150mm")
    body += bullets([
        ("Six colonnes visibles d'un coup",
         "Nouveau, Contacté, À relancer, RDV, Proposition, Signé. Les relances successives deviennent une "
         "mention « 2e relance » sur la carte. Les prospects perdus sont repliés sous la liste."),
        ("Un en-tête réduit à l'essentiel",
         "Recherche, conseiller, « Nouveau prospect ». Importer et coller une liste passent dans le menu « … »."),
        ("Un chiffre, une explication",
         "« 13 prospects en cours · 96 000 € d'honoraires possibles », avec un rappel du mode de calcul. "
         "Les filtres « 4 en retard » et « 2 aujourd'hui » se recoupent avec le Planning."),
        ("Des cartes lisibles",
         "Nom complet, prochaine action, échéance en clair (« en retard de 5 j »), initiale du conseiller, "
         "température et score sur 100 (« Chaud · 74/100 »)."),
        ("« Par conseiller » devient un simple regroupement",
         "Une vue en moins, la même information."),
    ])
    body += saut()
    body += cote_a_cote(
        visuel(d + "maquette1-fiche.png", "Proposition 1 : fiche prospect", hauteur_max="110mm"),
        visuel(d + "maquette1-telephone.png", "Proposition 1, sur téléphone", hauteur_max="110mm"),
    )
    body += bullets([
        ("Une fiche centrée sur la prochaine action",
         "En haut : la prochaine action, qui la fait et quand, avec les boutons Appeler, Message, C'est fait, Reporter. "
         "Le score sur 100 est conservé et expliqué en une phrase. Coordonnées, historique et notes sont rangés en onglets."),
        ("Sur téléphone",
         "La page s'affiche correctement ; les colonnes du Pipeline défilent une par une avec le doigt."),
    ])

    body += saut()
    body += section("Proposition 2 — Style Rénovation, même contenu")
    body += callout(
        "La page garde exactement les mêmes informations qu'aujourd'hui : les quatre chiffres, la recherche, "
        "les filtres, les cinq vues et le Pipeline avec tous les prospects. Seule la présentation change, "
        "avec les éléments visuels du tableau de bord Rénovation.")
    body += visuel(d + "maquette2-bureau.png", "Proposition 2, sur ordinateur", hauteur_max="160mm")
    body += cote_a_cote(
        visuel(d + "maquette2-telephone.png", "Proposition 2, sur téléphone", hauteur_max="120mm"),
        bullets([
            ("Les quatre chiffres en tuiles Rénovation",
             "Prospects actifs, En relance, À traiter, CA potentiel, avec leur icône colorée."),
            ("Une seule barre d'outils",
             "Les cinq vues, la recherche, le conseiller et les filtres rapides sont regroupés dans un même bloc."),
            ("Des colonnes en blocs Rénovation",
             "Chaque étape a son titre en capitales, son icône et son nombre. Six colonnes tiennent à l'écran."),
            ("Des cartes colorées comme les cartes chantier",
             "Fond teinté selon l'étape, nom du conseiller en étiquette de couleur, relances, température et score sur 100."),
            ("La même fiche prospect que la proposition 1", "Prochaine action en haut, score expliqué."),
        ]),
    )
    body += section("Comparaison et avis")
    body += table(
        ["", "Proposition 1 — Invest épuré", "Proposition 2 — Style Rénovation"],
        [
            ["Style", "Sobre, proche de l'Invest actuel", "Couleurs et blocs de la Rénovation"],
            ["Points forts", "Plus dense, plus calme", "Étapes et conseillers repérables d'un coup d'œil"],
            ["Limites", "Moins de repères de couleur", "Plus chargée visuellement, cartes plus hautes"],
        ],
    )
    body += callout(
        "François préfère la proposition 1. Les deux gardent le score sur 100 et la même fiche prospect.")
    body += section("Ce qui change aussi le fonctionnement")
    body += bullets([
        ("Regrouper Relance, Relance 1 et Relance 2", "Une seule étape « À relancer », avec un compteur de relances."),
        ("Expliquer le score sur 100", "Le score est conservé ; une phrase dit pourquoi un prospect est chaud, tiède ou froid."),
        ("Décider où un prospect se saisit", "Dans Prospection uniquement, ou aussi dans le CRM Clients. Question à trancher avec Matthieu."),
    ])
    return body


# ── 03 · CRM Clients ───────────────────────────────────────────────────────
def crm_clients():
    d = "03-crm-clients/"
    body = saut()
    body += hero(
        "CRM Clients",
        eyebrow="Page 03",
        subtitle="Le portefeuille de clients, l'avancement des dossiers et les actions",
        pills=["11 constats", "2 propositions", "Notifications"],
        kpi=("Propositions", "2", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "Elle suit chaque client et son Dossier Invest : où en est le dossier dans les 11 étapes du parcours, "
        "qui a la main, quelle est la prochaine action. Trois vues : Synthèse, Avancement, Actions & planning. "
        "Un clic sur un client ouvre sa fiche (vue d'ensemble, missions, patrimoine, documents, activité).")
    body += section("La page aujourd'hui")
    body += visuel(d + "actuel-synthese.png", "Vue Synthèse actuelle (écran d'ouverture) : la dernière colonne est coupée à droite", hauteur_max="115mm")
    body += cote_a_cote(
        visuel(d + "actuel-avancement.png", "Vue Avancement actuelle : 9 étapes visibles sur 11", hauteur_max="95mm"),
        visuel(d + "actuel-planning.png", "Vue Actions & planning actuelle", hauteur_max="95mm"),
    )
    body += section("Ce qui gêne")
    body += bullets([
        ("La vue la plus utile n'est pas la première",
         "Le CRM s'ouvre sur Synthèse. Avancement est pourtant la vue qui dit le mieux où en est chaque dossier."),
        ("Les retards ne déclenchent aucune alerte dans l'application",
         "Les actions en retard ne sont signalées que par e-mail. La cloche Invest ne reçoit que les tâches confiées "
         "à la main ; en Rénovation, elle se remplit toute seule et prévient aussi sur le téléphone."),
        ("Peu de contraste entre les lignes",
         "Lignes fines, sans alternance de couleur, sur un fond crème presque identique."),
        ("Le tableau Synthèse ne tient pas à l'écran",
         "La colonne « Prochaine action » est coupée ; Objectif, Secteur et Dernier échange sont presque toujours vides."),
        ("Trop de filtres", "Huit listes déroulantes en Synthèse, sept en Avancement ; sur téléphone ils prennent tout l'écran."),
        ("Avancement ne montre que 9 étapes sur 11", "Acquisition et Suivi sont hors de l'écran."),
        ("Les prospects apparaissent aussi dans le CRM", "Même question que pour la page Prospection : où un prospect se saisit-il ?"),
        ("Le bouton « Ancienne vue CRM » est toujours là", "Reste de la transition vers le nouveau CRM."),
        ("Deux échelles d'étapes pour le même dossier",
         "Avancement place le dossier à « Financement » (8 sur 11) ; la fiche client affiche une autre frise en 7 étapes "
         "et le place à « Offre »."),
        ("Le budget est rangé à deux endroits",
         "La liste lit le budget de la fiche client, la mission lit celui du questionnaire du dossier : l'un peut être rempli "
         "et l'autre « à compléter ». La case « Capacité bancaire » est vide en permanence, quoi qu'on saisisse."),
        ("Documents : chaque statut est affiché deux fois", "Une étiquette « À demander » et une liste déroulante « À demander »."),
    ])
    body += cote_a_cote(
        visuel(d + "actuel-fiche.png", "Fiche client actuelle : frise en 7 étapes", hauteur_max="95mm"),
        visuel(d + "actuel-fiche-documents.png", "Onglet Documents actuel", hauteur_max="95mm"),
        visuel(d + "actuel-mobile.png", "Version téléphone actuelle", hauteur_max="95mm"),
    )

    body += saut()
    body += section("Proposition 1 — Invest épuré")
    body += callout(
        "Le CRM s'ouvre sur l'Avancement : une ligne par dossier, les 11 étapes visibles, et à droite la réponse "
        "à « où en est-on ? ». Les lignes sont nettement séparées.")
    body += visuel(d + "maquette1-bureau.png", "Proposition 1 : vue Avancement sur ordinateur", hauteur_max="150mm")
    body += bullets([
        ("Avancement en premier", "Puis « Liste des clients » et « Actions », avec le nombre d'actions en retard sur l'onglet."),
        ("Des lignes bien distinctes",
         "En-tête bleu nuit, une ligne sur deux teintée, un trait à gauche rouge (en retard ou bloqué) ou orange (aujourd'hui)."),
        ("Les 11 étapes à l'écran, reliées par un fil",
         "Vert : terminée ; bleu : en cours ; violet : en attente d'un tiers ; rouge : bloquée."),
        ("« Où en est-on » en trois lignes", "Étape et qui a la main, prochaine action, échéance en clair."),
        ("Un seul bouton « Filtres »", "Les huit listes déroulantes sont rangées derrière lui. « Ancienne vue CRM » disparaît."),
    ])
    body += saut()
    body += cote_a_cote(
        visuel(d + "maquette1-fiche.png", "Proposition 1 : fiche client", hauteur_max="105mm"),
        visuel(d + "maquette1-telephone.png", "Proposition 1, sur téléphone", hauteur_max="105mm"),
    )
    body += bullets([
        ("Une seule frise : les mêmes 11 étapes que la vue Avancement", "Le dossier est au même endroit partout."),
        ("Le budget a une seule source", "Il est repris de la fiche client et le dit. La capacité bancaire affiche son vrai état."),
        ("Documents : un seul statut par pièce", "Modifiable d'un clic, avec la date de la demande."),
        ("La prochaine action en évidence", "Avec les boutons « C'est fait » et « Reporter »."),
    ])
    body += section("Notifications Invest, sur le modèle de la Rénovation")
    body += cote_a_cote(
        visuel(d + "maquette1-cloche.png", "Proposition : cloche de notifications Invest", hauteur_max="95mm"),
        bullets([
            ("Une cloche qui se remplit toute seule",
             "Chaque matin et en cours de journée : actions en retard, dossiers bloqués, échéances du jour."),
            ("Les tâches confiées par un collègue", "Comme aujourd'hui, dans la même liste."),
            ("Classées par urgence", "En retard, Bloqué, Aujourd'hui, Confié par un collègue ; un clic ouvre le dossier."),
            ("Aussi sur le téléphone", "Avec des heures de silence (20 h à 7 h), comme en Rénovation."),
            ("Le destinataire reconnu par son compte", "Et non plus par un nom tapé à la main."),
        ]),
    )

    body += saut()
    body += section("Proposition 2 — Style Rénovation, même contenu")
    body += callout(
        "Le même contenu qu'aujourd'hui (six chiffres, trois vues, recherche et filtres), avec Avancement en premier, "
        "présenté avec les tuiles et les blocs du tableau de bord Rénovation.")
    body += visuel(d + "maquette2-bureau.png", "Proposition 2, sur ordinateur", hauteur_max="150mm")
    body += cote_a_cote(
        visuel(d + "maquette2-telephone.png", "Proposition 2, sur téléphone", hauteur_max="110mm"),
        bullets([
            ("Six tuiles Rénovation", "Clients, Actifs, En recherche, En attente, Dossiers terminés, Actions en retard."),
            ("Une barre d'outils unique", "Les trois vues, la recherche et les filtres principaux."),
            ("L'Avancement dans un bloc Rénovation", "Titre en capitales, légende, lignes teintées et trait de couleur à gauche."),
            ("Même fiche client et même cloche que la proposition 1", ""),
        ]),
    )
    body += section("Ce qui change aussi le fonctionnement")
    body += bullets([
        ("Créer des notifications automatiques Invest", "Retards, blocages, échéances du jour, avec envoi sur le téléphone."),
        ("Une seule frise d'étapes", "La fiche client doit lire les 11 étapes du dossier, comme la vue Avancement."),
        ("Une seule source pour le budget", "Et brancher la capacité bancaire sur la donnée réelle."),
        ("Retirer l'ancienne vue CRM", "Une fois la transition terminée."),
        ("Décider où un prospect se saisit", "Question commune avec la page Prospection."),
    ])
    return body


# ── 04 · Sourcing ──────────────────────────────────────────────────────────
def sourcing():
    d = "04-sourcing/"
    body = saut()
    body += hero(
        "Sourcing",
        eyebrow="Page 04",
        subtitle="Repérer les annonces, les noter et choisir celles qui deviennent un bien",
        pills=["10 constats", "2 propositions"],
        kpi=("Propositions", "2", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "Repérer des annonces sur Leboncoin et SeLoger, leur donner une note sur 100 et une catégorie (A+ à D), "
        "puis transformer les meilleures en fiche dans « Biens ». Cinq onglets : Vue d'ensemble, Opportunités, "
        "Recherches portails, Importer des annonces, Paramètres & logs.")
    body += section("La page aujourd'hui")
    body += visuel(d + "actuel-ensemble.png", "Vue d'ensemble actuelle", hauteur_max="115mm")
    body += cote_a_cote(
        visuel(d + "actuel-opportunites.png", "Onglet Opportunités actuel : une annonce par hauteur d'écran", hauteur_max="95mm"),
        visuel(d + "actuel-recherches.png", "Onglet Recherches portails actuel", hauteur_max="95mm"),
    )
    body += section("Ce qui gêne")
    body += bullets([
        ("La collecte n'est pas automatique, alors que la page le laisse croire",
         "Le bouton « Collecter » produit seulement des liens de recherche : il faut les ouvrir, repérer les annonces "
         "et coller leurs adresses à la main. Aucune collecte automatique n'existe côté serveur. À clarifier : "
         "choix volontaire ou étape restant à faire ?"),
        ("Des chiffres qui ne peuvent pas bouger",
         "« Baisses de prix » et « +45 jours » restent à 0 : sans collecte automatique, personne ne suit les annonces dans le temps."),
        ("Deux réglages toujours vides", "« Fréquence » et « Score alerte » affichent « — », même une fois saisis."),
        ("« Opportunités » désigne deux choses", "Un onglet du Sourcing et une page entière du menu (page 06)."),
        ("Beaucoup de texte d'explication permanent",
         "Grand bandeau d'introduction, encadré explicatif en haut de chaque onglet, gros boutons d'onglets sur deux lignes."),
        ("L'onglet Opportunités est très étiré",
         "Chaque annonce occupe une hauteur d'écran à cause d'un grand cadre photo vide ; les colonnes de droite sont coupées."),
        ("La Vue d'ensemble répète l'onglet Opportunités", "« Top opportunités » est la même liste, triée par score."),
        ("Le formulaire d'import affiche « score 0, catégorie D » avant toute saisie", "Un état vide s'affiche comme un résultat."),
        ("Sur téléphone, les chiffres sont illisibles", "Cinq cases écrasées côte à côte ; les onglets prennent tout l'écran."),
        ("Paramètres & logs", "Formulaire de critère long ; mots-clés en police « machine à écrire »."),
    ])
    body += cote_a_cote(
        visuel(d + "actuel-import.png", "Onglet Importer actuel", hauteur_max="95mm"),
        visuel(d + "actuel-parametres.png", "Onglet Paramètres & logs actuel", hauteur_max="95mm"),
        visuel(d + "actuel-mobile.png", "Version téléphone actuelle", hauteur_max="95mm"),
    )

    body += saut()
    body += section("Proposition 1 — Invest épuré")
    body += callout(
        "Une seule liste d'annonces, compacte et triée par note, et le mode de travail expliqué en quatre étapes "
        "à la place des longs textes.")
    body += visuel(d + "maquette1-bureau.png", "Proposition 1, sur ordinateur", hauteur_max="150mm")
    body += bullets([
        ("Le travail en quatre étapes, dit clairement",
         "Mes recherches, Ouvrir les portails, Coller les annonces, Qualifier. Plus de promesse de collecte automatique."),
        ("Une liste compacte et contrastée",
         "En-tête bleu nuit, une ligne sur deux teintée, un trait de couleur selon la catégorie, petite vignette photo."),
        ("Prix, surface et prix au m² côte à côte, catégorie et note ensemble", "Aucune colonne coupée."),
        ("Une action par ligne", "« Créer le bien » pour les A et A+, « Qualifier » pour les autres."),
        ("Trois onglets au lieu de cinq",
         "Annonces à qualifier, Mes recherches, Historique. La Vue d'ensemble disparaît : elle doublonnait la liste."),
    ])
    body += saut()
    body += cote_a_cote(
        visuel(d + "maquette1-ajout.png", "Proposition 1 : ajouter des annonces", hauteur_max="105mm"),
        visuel(d + "maquette1-telephone.png", "Proposition 1, sur téléphone", hauteur_max="105mm"),
    )
    body += bullets([
        ("Ajouter des annonces dans un volet", "Coller plusieurs liens d'un coup, ou saisir une annonce à la main."),
        ("Pas de note avant la saisie", "« La note s'affichera dès que le prix et la surface seront saisis » au lieu de « 0, catégorie D »."),
        ("Sur téléphone", "Les étapes s'empilent, la liste reste lisible."),
    ])

    body += saut()
    body += section("Proposition 2 — Style Rénovation, même contenu")
    body += callout(
        "Les cinq chiffres et les cinq onglets sont conservés, présentés avec les tuiles et les blocs de la Rénovation. "
        "Les chiffres qu'on ne peut pas calculer l'annoncent au lieu d'afficher 0.")
    body += visuel(d + "maquette2-bureau.png", "Proposition 2, sur ordinateur", hauteur_max="150mm")
    body += cote_a_cote(
        visuel(d + "maquette2-telephone.png", "Proposition 2, sur téléphone", hauteur_max="110mm"),
        bullets([
            ("Cinq tuiles Rénovation", "Baisses de prix et +45 jours affichent « Suivi non disponible » au lieu de 0."),
            ("Les cinq onglets en une barre", "Plus compacte que les gros boutons actuels."),
            ("Un bloc « Comment ça marche »", "Les quatre étapes, en couleurs."),
            ("Un bloc « Meilleures annonces »", "La liste compacte, avec recherche."),
        ]),
    )
    body += section("Ce qui change aussi le fonctionnement")
    body += bullets([
        ("Décider de la collecte automatique",
         "Soit la construire (et alors baisses de prix, ancienneté et alertes deviennent possibles), soit l'assumer manuelle "
         "et retirer les mentions qui la promettent."),
        ("Enregistrer la fréquence et le score d'alerte des recherches", "Aujourd'hui ils ne s'affichent jamais."),
        ("Renommer l'onglet « Opportunités »", "Par exemple « Annonces à qualifier », pour ne pas le confondre avec la page Opportunités."),
    ])
    return body


# ── 05 · Biens ─────────────────────────────────────────────────────────────
def biens():
    d = "05-biens/"
    body = saut()
    body += hero(
        "Biens",
        eyebrow="Page 05",
        subtitle="Le stock de biens repérés et la fiche de chaque bien",
        pills=["12 constats", "2 propositions"],
        kpi=("Propositions", "2", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "Elle rassemble les biens repérés (souvent venus du Sourcing) : carte, liste, comparateur. La fiche d'un bien "
        "réunit ses chiffres, la visite terrain, le simulateur, le dossier investisseur et les clients à qui le proposer.")
    body += section("La page aujourd'hui")
    body += visuel(d + "actuel-liste.png", "Liste actuelle : la carte occupe la moitié de l'écran (carte Google indisponible dans la copie de travail, normale en service)", hauteur_max="115mm")
    body += section("Ce qui gêne")
    body += bullets([
        ("Peu de contraste entre les lignes", "Comme sur les autres pages."),
        ("Dans la fiche, la carte du bien prend trop de place", "Toute la largeur, avant toute information utile."),
        ("Les actions rapides sont trop bas", "Troisième bloc de la colonne de droite ; elles devraient être en haut."),
        ("La carte occupe la moitié de l'écran avant la liste", "Il faut défiler pour voir le premier bien."),
        ("Un tableau à l'étroit", "Ville, agence et agent sur deux ou trois lignes ; en-têtes « Comparer » et « Date entrée » qui se chevauchent."),
        ("Chiffres en police « machine à écrire »", "Différente du reste de l'écran."),
        ("Les mêmes chiffres jusqu'à trois fois",
         "Prix et rendement dans « Synthèse rapide » puis « Fiche bien simplifiée » ; coût, rendement, cash-flow encore dans "
         "« Analyse rapide ». Contraire à la règle « un chiffre, un seul endroit »."),
        ("Trois verdicts pour un même bien", "« À compléter », « À challenger » et « Score 24/100, risque »."),
        ("Un score déroutant", "La barre « Rendement 62,4 % » est une note intermédiaire, alors que le bien rapporte 7,8 %."),
        ("Matching clients : tous les clients proposés", "Presque tous à 60 % « stratégie à compléter » : la liste ne trie pas."),
        ("Trop de boutons en haut de la fiche", "« Fiche client » en double, « Valider géoloc. » est un terme technique."),
        ("Sur téléphone, la page est cassée", "Carte et liste écrasées côte à côte, texte lettre par lettre, tableau coupé."),
    ])
    body += cote_a_cote(
        visuel(d + "actuel-fiche-complete.png", "Fiche d'un bien actuelle, en entier", hauteur_max="120mm"),
        visuel(d + "actuel-mobile.png", "Version téléphone actuelle", hauteur_max="120mm"),
    )

    body += saut()
    body += section("Proposition 1 — Invest épuré")
    body += callout("La liste d'abord, bien contrastée ; la carte passe dans un onglet à part.")
    body += visuel(d + "maquette1-bureau.png", "Proposition 1 : liste sur ordinateur", hauteur_max="140mm")
    body += bullets([
        ("Liste / Carte", "La carte ne repousse plus la liste : elle s'ouvre dans son onglet."),
        ("Un tableau lisible", "En-tête bleu nuit, une ligne sur deux teintée, trait de couleur selon le statut, ville, agence et agent sur une seule ligne."),
        ("Des chiffres colorés selon leur sens", "Rendement en vert ou orange, cash-flow négatif en rouge, relance en retard signalée."),
        ("Des filtres rapides", "Tous, À relancer, À analyser, Offres ; les autres filtres derrière un bouton."),
    ])
    body += saut()
    body += section("La fiche d'un bien (commune aux deux propositions)")
    body += visuel(d + "maquette1-fiche.png", "Fiche d'un bien proposée", hauteur_max="140mm")
    body += cote_a_cote(
        visuel(d + "maquette1-fiche-telephone.png", "Fiche d'un bien, sur téléphone", hauteur_max="110mm"),
        bullets([
            ("Les actions en haut", "Faire une offre, Visite terrain, Simulateur, Proposer à un client, Dossier investisseur, et la prochaine relance."),
            ("Chaque chiffre une seule fois", "Prix, travaux, coût total, rendement et cash-flow dans une seule rangée."),
            ("Un seul verdict, expliqué", "« À challenger · 24/100 » avec la raison ; les barres disent « note », plus de faux pourcentage."),
            ("Une carte réduite", "Petite vignette à droite, avec « Agrandir »."),
            ("Seulement les clients qui correspondent", "Budget compatible et stratégie renseignée ; les autres sont comptés à part."),
            ("Moins de boutons en haut", "Modifier, et le reste dans « … »."),
        ]),
    )
    body += saut()
    body += section("Proposition 2 — Style Rénovation, même contenu")
    body += callout("Carte, liste et comparateur conservés, avec des tuiles de chiffres et des blocs Rénovation ; la carte passe sous la liste.")
    body += visuel(d + "maquette2-bureau.png", "Proposition 2, sur ordinateur", hauteur_max="140mm")
    body += cote_a_cote(
        visuel(d + "maquette1-telephone.png", "Proposition 1, sur téléphone", hauteur_max="110mm"),
        visuel(d + "maquette2-telephone.png", "Proposition 2, sur téléphone", hauteur_max="110mm"),
    )
    body += bullets([
        ("Quatre tuiles", "Biens en stock, À relancer, Offres en cours, Rendement moyen."),
        ("La liste dans un bloc Rénovation", "Avec ses filtres ; la carte vient ensuite, plus petite."),
        ("Sur téléphone, chaque bien devient une carte", "Adresse et statut, coût et rendement, cash-flow et relance."),
    ])
    body += section("Ce qui change aussi le fonctionnement")
    body += bullets([
        ("Un seul verdict par bien", "Fusionner recommandation, décision rapide et score."),
        ("Renommer les barres du score", "« Note de rentabilité » plutôt qu'un pourcentage qui ressemble à un rendement."),
        ("Filtrer le matching clients", "Ne proposer que les clients dont le budget et la stratégie correspondent."),
    ])
    return body


# ── 06 · Opportunités ──────────────────────────────────────────────────────
def opportunites():
    d = "06-opportunites/"
    body = saut()
    body += hero(
        "Opportunités",
        eyebrow="Page 06",
        subtitle="Présenter un bien aux investisseurs et suivre les intéressés",
        pills=["Page jugée réussie", "Aucune proposition"],
        kpi=("Avis", "OK", None),
    )
    body += section("À quoi sert la page")
    body += callout(
        "Elle transforme un bien en opportunité à présenter aux investisseurs : chiffres validés, photos, textes, "
        "supports de diffusion, page publique, puis suivi des investisseurs intéressés. Deux onglets : la liste "
        "(cartes ou tableau) et un tableau de bord commercial.")
    body += section("Avis")
    body += callout("Page jugée réussie en l'état : pas de modification proposée.")
    body += visuel(d + "actuel-cartes.png", "Liste des opportunités", hauteur_max="120mm")
    body += cote_a_cote(
        visuel(d + "actuel-tableau-de-bord.png", "Tableau de bord commercial", hauteur_max="110mm"),
        visuel(d + "actuel-mobile.png", "Version téléphone", hauteur_max="110mm"),
    )
    return body


# ── Synthèse ───────────────────────────────────────────────────────────────
def synthese():
    body = saut()
    body += hero("Synthèse", eyebrow="Pour conclure", subtitle="Ce qui revient d'une page à l'autre",
                 pills=["5 pages avec propositions", "7 pages sans remarque"])
    body += section("Les constats qui reviennent")
    body += bullets([
        ("Peu de contraste entre les lignes", "Tableau de bord, CRM, Sourcing, Biens : lignes fines sans alternance de couleur sur fond crème."),
        ("Des écrans chargés", "Beaucoup de filtres, de boutons et de textes d'explication affichés en permanence avant le contenu."),
        ("Des informations répétées", "Un même client, un même chiffre ou un même verdict affiché à plusieurs endroits de la même page."),
        ("La police « machine à écrire »", "Utilisée dans les champs et certains chiffres, elle tranche avec le reste de l'écran."),
        ("Des vues téléphone à revoir", "Plusieurs pages débordent ou écrasent leur contenu sur téléphone."),
    ])
    body += section("Les changements de fonctionnement proposés")
    body += bullets([
        ("Notifications automatiques Invest", "Retards, blocages et échéances dans la cloche et sur le téléphone, comme en Rénovation (CRM)."),
        ("Validation des décisions en un clic", "Commentaire facultatif sauf pour abandonner (Tableau de bord)."),
        ("Une seule frise d'étapes et une seule source pour le budget", "La fiche client lit les mêmes 11 étapes que la vue Avancement (CRM)."),
        ("Un seul verdict par bien et un matching qui trie vraiment", "Biens."),
        ("Relances regroupées et score expliqué", "Prospection."),
    ])
    body += section("Questions pour Matthieu")
    body += bullets([
        ("Où un prospect doit-il être saisi ?", "Dans Prospection seulement, ou aussi dans le CRM Clients."),
        ("La collecte automatique des annonces est-elle voulue ?", "Aujourd'hui, le Sourcing produit seulement des liens de recherche à ouvrir à la main."),
    ])
    body += section("Pages sans remarque")
    body += callout("Opportunités est jugée réussie en l'état. Simulateur, État des lieux, Urbanisme, Finance, "
                    "Suivi financier et Admin : pas de remarque.")
    return body


if __name__ == "__main__":
    corps = couverture() + tableau_de_bord() + prospection() + crm_clients() + sourcing() + biens() + opportunites() + synthese()
    sortie = ICI / "Revue_partie_Invest.pdf"
    build_pdf(corps + footer("Document interne", "Profero — Invest"), str(sortie),
              title="Revue de la partie Invest")
    print(sortie, page_count(str(sortie)), "pages")
