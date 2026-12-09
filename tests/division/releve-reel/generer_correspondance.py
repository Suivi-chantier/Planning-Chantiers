"""Réponses du vrai Profero Plan sur le relevé iMapper RÉEL du dépôt
(scripts/fixtures/releve-imapper-reference.dxf), plan G2, avec une
correspondance de calques déclarant les contours de pièces comme ROOM.

Données réelles du dépôt (pas un plan de test). Utilisé par
scripts/verif-division-ecran-import.mjs (tâche 6).

    <venv>/bin/python tests/division/releve-reel/generer_correspondance.py /chemin/Planning-chantier
"""
import hashlib
import json
import sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
RACINE = ICI.parents[2]
profero = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(profero / "services" / "api"))

from app.importers.dxf import import_dxf  # noqa: E402

DXF = RACINE / "scripts" / "fixtures" / "releve-imapper-reference.dxf"
donnees = DXF.read_bytes()

CAS = [
    ("A-AREA", {"A-AREA": "ROOM"}),
    ("A-AREA-ONE-POLYLINE", {"A-AREA-ONE-POLYLINE": "ROOM"}),
    ("les-deux", {"A-AREA": "ROOM", "A-AREA-ONE-POLYLINE": "ROOM"}),
]
r9 = lambda v: None if v is None else (0.0 if round(v, 9) == 0 else round(v, 9))


def pieces(res):
    out = []
    for i, el in enumerate(res.elements, start=1):
        if el.element_type == "ROOM" and el.kind == "POLYGON":
            out.append({"id": f"obj-{i:04d}", "calque": el.layer, "classement": el.classification,
                        "surface_m2": r9(el.area_m2)})
    return out


sortie = {
    "description": "Profero Plan (moteur Python) sur le relevé iMapper réel du dépôt, plan G2, avec correspondance de calques.",
    "source": {"fichier": "scripts/fixtures/releve-imapper-reference.dxf", "sha256": hashlib.sha256(donnees).hexdigest()},
    "options": {"units": None, "plan_group": "G2"},
    "cas": [],
}
for nom, corr in CAS:
    res = import_dxf(donnees, units_override=None, layer_mapping=corr, plan_group="G2")
    p = pieces(res)
    rep = res.report
    sortie["cas"].append({
        "nom": nom, "correspondance": corr, "elements": len(res.elements),
        "pieces": p, "nb_pieces": len(p), "surface_totale_m2": r9(sum(x["surface_m2"] for x in p)),
        "elements_by_classification": rep.get("elements_by_classification"),
        "plan_groups": [{"label": g["label"], "rooms": g["rooms"], "rooms_area_m2": r9(g["rooms_area_m2"]),
                         "walls_proposed": g["walls_proposed"]} for g in rep.get("plan_groups", [])],
    })
(ICI / "correspondance-g2.json").write_text(json.dumps(sortie, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("\n".join(f"{c['nom']}: {c['nb_pieces']} pièces, {c['surface_totale_m2']} m²" for c in sortie["cas"]))
