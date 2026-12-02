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
    ("04", "Sourcing", "À revoir"),
    ("05", "Biens", "À revoir"),
    ("06", "Opportunités", "À revoir"),
    ("07", "Simulateur", "À revoir"),
    ("08", "État des lieux", "À revoir"),
    ("09", "Urbanisme", "À revoir"),
    ("10", "Finance", "À revoir"),
    ("11", "Suivi financier", "À revoir"),
    ("12", "Admin", "À revoir"),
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
    faites = sum(1 for p in PAGES if p[2] != "À revoir")
    body = hero(
        "Revue de la partie Invest",
        eyebrow="Rapport pour Matthieu",
        subtitle="Avis et propositions d'amélioration, page par page",
        pills=["Décembre 2026", f"{len(PAGES)} pages à revoir"],
        kpi=("Pages revues", f"{faites} / {len(PAGES)}", 100 * faites / len(PAGES)),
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


if __name__ == "__main__":
    corps = couverture() + tableau_de_bord() + prospection() + crm_clients()
    sortie = ICI / "Revue_partie_Invest.pdf"
    build_pdf(corps + footer("Document interne", "Profero — Invest"), str(sortie),
              title="Revue de la partie Invest")
    print(sortie, page_count(str(sortie)), "pages")
