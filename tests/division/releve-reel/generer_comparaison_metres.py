"""Réponse du vrai Profero Plan (importers/survey_compare.compare) sur le relevé iMapper RÉEL du dépôt :
pièces du plan G2 (calque A-AREA déclaré comme pièce) comparées aux métrés des PDF iMapper de ce même
relevé (scripts/fixtures/releve-imapper-reference-pdf.json, textes anonymisés des PDF).

Données réelles du dépôt (pas un plan de test). Utilisé par scripts/verif-division-ecran-releve.mjs
(tâche 11b). Les pièces de référence sont relues ici en Python, indépendamment de l'écran (aire,
périmètre et murs « Mur … mm » de chaque PDF), comme t29_extract_pdf_reference.py le fait sur le PDF.

    <venv>/bin/python tests/division/releve-reel/generer_comparaison_metres.py /chemin/Planning-chantier
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
RACINE = ICI.parents[2]
profero = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(profero / "services" / "api"))

from app.importers.dxf import import_dxf  # noqa: E402
from app.importers.survey_compare import Measured, compare, measure, verdict  # noqa: E402

DXF = RACINE / "scripts" / "fixtures" / "releve-imapper-reference.dxf"
PDF = RACINE / "scripts" / "fixtures" / "releve-imapper-reference-pdf.json"
donnees = DXF.read_bytes()
res = import_dxf(donnees, units_override=None, layer_mapping={"A-AREA": "ROOM"}, plan_group="G2")
measured = []
for i, el in enumerate(res.elements, start=1):
    if el.element_type == "ROOM" and el.kind == "POLYGON":
        per, edges = measure(el.geometry["coordinates"][0])
        measured.append(Measured(f"obj-{i:04d}", el.properties.get("plan_group"), el.area_m2, per, edges))

reference = []
for p in json.loads(PDF.read_text(encoding="utf-8"))["pdfs"]:
    t1 = re.sub(r"\s+", " ", " ".join(m["str"] for m in p["page1"]))
    num = int(re.search(r"Pi[èe]ce\s*#\s*(\d+)", t1).group(1))
    aire = float(re.search(r"Aire\s*:\s*([\d.,]+)\s*m", t1).group(1).replace(",", "."))
    per = float(re.search(r"P[ée]rim[èe]tre\s*:\s*([\d\s.,]+?)\s*mm", t1).group(1).replace(" ", "").replace(",", "."))
    mots = [m["str"].strip() for m in p["page2"]]
    murs = [float(mots[k + 1][:-2].replace(" ", "")) for k in range(len(mots) - 1) if mots[k] == "Mur" and re.fullmatch(r"\d[\d ]*mm", mots[k + 1])]
    reference.append({"plan": "non indiqué", "room": num, "area_m2": aire, "perimeter_mm": per, "walls_mm": murs})
reference.sort(key=lambda r: (r["plan"], r["room"]))

out = compare(measured, reference)
ok, raisons = verdict(out, len(reference), 1)
sortie = {
    "description": "Profero Plan (survey_compare) : relevé iMapper réel du dépôt, plan G2 (A-AREA = pièce), comparé aux métrés de ses PDF.",
    "source": {"dxf_sha256": hashlib.sha256(donnees).hexdigest(), "pdf_sha256": hashlib.sha256(PDF.read_bytes()).hexdigest()},
    "mesurees": [m.__dict__ for m in measured], "reference": reference, "resultat": out, "verdict": [ok, raisons],
}
(ICI / "comparaison-metres-g2.json").write_text(json.dumps(sortie, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(out['rows'])} pièces associées, écart total {out['total']['diff_m2']:+.4f} m², verdict {ok} {raisons}")
