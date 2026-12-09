#!/usr/bin/env python3
"""Cas « niveaux, mesure, validation de la géométrie, sortie paramétrique » de Profero Plan
(projet « Division de bâtiments », tâche 7).

Les réponses de référence de la tâche 1 couvrent les blocages de la géométrie et la sortie paramétrique
d'un niveau sans altitude ni hauteur ; elles ne couvrent pas la demande de validation elle-même (échelle
confirmée ou non, cote de contrôle à 1 %, conflit de version), l'historique des validations (statut
« à revalider » après une modification, retour à « validée » après annulation) ni la sortie paramétrique
d'un niveau dont l'altitude et la hauteur sous plafond sont saisies. Ce script fait tourner le VRAI
Profero Plan (couche base `persistence.plans`, `persistence.editing`, `persistence.validation` et la
route `parametric_model`) sur une base SQLite TEMPORAIRE créée par ses migrations, comme ses tests.

Plans utilisés :
- les 6 fixtures DXF synthétiques de Profero Plan (`tests/division/fixtures/`) : exemple issu des tests,
  données fictives ;
- le relevé iMapper RÉEL du dépôt (`scripts/fixtures/releve-imapper-reference.dxf`), plan G2, avec la
  correspondance « A-AREA = pièce » (même cas que la tâche 6).

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/niveaux/generer_cas_niveaux.py /chemin/vers/Planning-chantier

Sortie : tests/division/niveaux/cas-niveaux.json (identique d'une exécution à l'autre : identifiants
stables, aucune horloge écrite). Le dépôt Profero Plan n'est pas modifié.
"""

import json
import math
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
ICI = Path(__file__).resolve().parent
RACINE = ICI.parents[2]
sys.path.insert(0, str(ICI.parent))
sys.path.insert(0, str(ICI.parent / "etat"))

from generer_references import NIVEAU_ID, charger_profero, ecrire, norm  # noqa: E402
from generer_cas_etat import Banc, CompteurObjets, compteur_contraintes  # noqa: E402

FIXTURES = ICI.parent / "fixtures"
BASES = [
    # (nom, fichier, groupe de plan, correspondance)
    ("rectangle", FIXTURES / "rectangle_10x8_m.dxf", None, None),
    ("appartement", FIXTURES / "appartement_12x9_mm.dxf", None, None),
    ("enfilade", FIXTURES / "enfilade_m.dxf", None, None),
    ("plateau", FIXTURES / "plateau_m.dxf", None, None),
    ("annotations", FIXTURES / "annotations_mm.dxf", None, None),
    ("imapper_tous_plans", FIXTURES / "imapper_like_cm.dxf", None, None),
    ("imapper_G1", FIXTURES / "imapper_like_cm.dxf", "G1", None),
    ("releve_reel_G2_A-AREA", RACINE / "scripts" / "fixtures" / "releve-imapper-reference.dxf", "G2", {"A-AREA": "ROOM"}),
]
REEL = "releve_reel_G2_A-AREA"


def premier_cote(st) -> tuple[list[float], list[float]] | None:
    """Premier côté du premier contour fermé (ordre des identifiants) : la « cote de contrôle »."""
    for k in sorted(st.objects):
        o = st.objects[k]
        if o["kind"] == "POLYGON" and o["area_m2"]:
            a, b = o["geometry"]["coordinates"][0][0], o["geometry"]["coordinates"][0][1]
            return list(a), list(b)
    return None


def ligne_validation(v) -> dict[str, Any]:
    return {"type": v.kind, "version_plan": v.plan_version, "version_etat": v.state_version, "statut": v.status,
            "bloquants": v.blockers, "reserves": v.reserves, "details": v.details, "note": v.note}


def resume_parametrique(p: dict[str, Any]) -> dict[str, Any]:
    """Sortie paramétrique du relevé réel : complète sauf les géométries (lourdes), remplacées par leur taille."""
    q = json.loads(json.dumps(p))
    for w in q["walls"]:
        w["axis_m"] = len(w["axis_m"])
    for r in q["rooms"]:
        r["polygon_m"] = len(r["polygon_m"][0])
    for o in q["openings"]:
        o["geometry"] = o["geometry"]["type"]
    return q


def scenario(banc, nom, fichier, groupe, corr) -> dict[str, Any]:
    from sqlalchemy.orm import Session

    import app.api.editing as route
    import app.persistence.plans as plans
    from app.domain.errors import DomainError
    from app.persistence import editing, validation
    from app.persistence.models import Level

    data = fichier.read_bytes()
    compteur_contraintes()
    etapes: list[dict[str, Any]] = []
    with Session(banc.engine, expire_on_commit=False) as s:
        pid, lid = banc.niveau(s)
        plans.new_id = CompteurObjets()
        _src, _rec, pv1, _ = plans.import_source(s, pid, lid, "p.dxf", data, None, corr, groupe)
        st = editing.load_state(s, pv1)
        cote = premier_cote(st)
        horloge = [0]

        def valider(base, echelle, ref=None, note=None):
            e: dict[str, Any] = {"action": "valider_geometrie", "version_base": base, "echelle_confirmee": echelle,
                                 "reference": ref, "note": note}
            try:
                v = validation.validate_geometry(s, pid, lid, base, echelle, ref, note)
                horloge[0] += 1  # ordre des validations : created_at strictement croissant
                from datetime import UTC, datetime, timedelta
                v.created_at = datetime(2026, 1, 1, tzinfo=UTC) + timedelta(seconds=horloge[0])
                s.commit()
                e["validation"] = ligne_validation(v)
                if v.status == "REFUSED":  # la route répond VALIDATION_REFUSED (la ligne reste enregistrée)
                    try:
                        route._refused(v)
                    except DomainError as ex:
                        e["refus_api"] = ex.error.model_dump()
            except DomainError as ex:
                s.rollback()
                e["erreur"] = ex.error.model_dump()
            etapes.append(e)

        def statut(titre):
            etapes.append({"action": "statut", "titre": titre, "resultat": validation.level_status(s, pid, lid)})

        def modifier_niveau(**patch):
            lv = s.get(Level, lid)
            for k, v in patch.items():
                setattr(lv, k, v)
            s.commit()
            etapes.append({"action": "modifier_niveau", "valeurs": patch})

        def parametrique(titre):
            p = route.parametric_model(pid, lid, None, s)
            etapes.append({"action": "parametrique", "titre": titre,
                           "resultat": resume_parametrique(p) if nom == REEL else p})

        def revue():
            r = route.review(pid, lid, s)
            etapes.append({"action": "revue", "resultat": {k: v for k, v in r.items() if k != "status"}})

        def operation(base, ops):
            pv = editing.apply(s, pid, lid, base, ops)[0]
            etapes.append({"action": "operations", "version_base": base, "operations": ops,
                           "version": pv.version, "version_etat": pv.state_version})
            return pv

        def annuler(base):
            pv = editing.undo(s, pid, lid, base)
            etapes.append({"action": "annuler", "version_base": base, "version": pv.version, "version_etat": pv.state_version})

        statut("après import")
        revue()
        parametrique("niveau sans altitude ni hauteur")
        valider(1, False)
        statut("échelle non confirmée")
        valider(2, True)  # conflit : seule la v1 existe
        if cote:
            a, b = cote
            d = math.dist(a, b)
            valider(1, True, {"a": a, "b": b, "expected_m": d})
            valider(1, True, {"a": a, "b": b, "expected_m": d * 1.02})
            valider(1, True, {"a": a, "b": b, "expected_m": d * 1.009})
            valider(1, True, {"a": a, "b": b, "expected_m": round(d, 2) + 0.5})
        valider(1, True, None, "Échelle vérifiée sur place")
        statut("échelle confirmée")
        modifier_niveau(elevation_m=3.05, floor_thickness_m=0.2, ceiling_height_m=2.5)
        parametrique("altitude, plancher et hauteur saisis")
        modifier_niveau(elevation_m=0.0, floor_thickness_m=None, ceiling_height_m=2.7)
        parametrique("altitude 0, plancher inconnu")
        premier = sorted(st.objects)[0]
        operation(1, [{"op": "set_comment", "stable_id": premier, "comment": "vu sur place"}])
        statut("plan modifié après validation")
        annuler(2)
        statut("modification annulée")
        operation(3, [{"op": "set_comment", "stable_id": premier, "comment": "autre"}])
        statut("nouvelle modification")
        valider(4, True)
        statut("revalidée")
        piece = next((k for k in sorted(st.objects) if st.objects[k]["element_type"] == "ROOM"), None)
        if piece:
            operation(4, [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": piece,
                          "values": {"height_m": 2.4}}])
            parametrique("hauteur saisie sur une pièce")
            revue()
    return {"nom": nom, "fichier": str(fichier.relative_to(RACINE)), "groupe_plan": groupe, "correspondance": corr,
            "cote_controle": cote, "etapes": etapes}


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    with tempfile.TemporaryDirectory(prefix="division-niveaux-") as tmp:
        os.chdir(tmp)  # aucun fichier écrit dans le dépôt Profero Plan
        cas = []
        for i, (nom, fichier, groupe, corr) in enumerate(BASES):
            sous = Path(tmp) / f"cas-{i}"
            sous.mkdir()
            cas.append(scenario(Banc(sous), nom, fichier, groupe, corr))
        contenu = {
            "format": "division-niveaux/1",
            "nature": ("fixtures DXF synthétiques de Profero Plan (exemple issu des tests, données fictives) "
                       "et relevé iMapper réel du dépôt (plan G2, A-AREA = pièce)"),
            "profero_plan": profero,
            "niveau_id": NIVEAU_ID,
            "cas": norm(cas),
        }
    taille = ecrire(ICI / "cas-niveaux.json", contenu)
    n = sum(len(c["etapes"]) for c in contenu["cas"])
    print(f"  {len(contenu['cas'])} plans, {n} étapes -> cas-niveaux.json ({taille / 1024:.1f} Ko)")


if __name__ == "__main__":
    main()
