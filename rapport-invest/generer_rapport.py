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
    ("02", "Prospection", "À revoir"),
    ("03", "CRM Clients", "À revoir"),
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


if __name__ == "__main__":
    corps = couverture() + tableau_de_bord()
    sortie = ICI / "Revue_partie_Invest.pdf"
    build_pdf(corps + footer("Document interne", "Profero — Invest"), str(sortie),
              title="Revue de la partie Invest")
    print(sortie, page_count(str(sortie)), "pages")
