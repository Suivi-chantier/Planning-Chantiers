#!/usr/bin/env python3
"""Réponses de référence de Profero Plan (projet « Division de bâtiments », tâche 1).

Fait tourner le VRAI moteur Python de Profero Plan sur ses fixtures DXF synthétiques et sur les cas
représentatifs de ses tests, et enregistre les réponses en JSON déterministe. Les modules JavaScript
réécrits (src/Division/) se compareront à ces fichiers (« mêmes résultats que Profero Plan »).

Usage (Python 3.12 avec les dépendances de Profero Plan, voir tests/division/README.md) :

    <venv>/bin/python tests/division/generer_references.py /chemin/vers/Planning-chantier

Le dépôt Profero Plan n'est jamais modifié (aucun fichier écrit, pas de __pycache__).
Sorties (écrasées à chaque exécution, contenu identique d'une exécution à l'autre) :
    tests/division/fixtures/*.dxf            copie des fixtures DXF de Profero Plan
    tests/division/references/<dxf>.json     une réponse de référence par DXF
    tests/division/references/communs/*.json référentiels et cas des tests (indépendants d'un DXF)

Règles de normalisation (documentées aussi dans le README) :
- flottants arrondis à DECIMALES (9) décimales, -0.0 écrit 0.0, NaN / ±infini écrits "NaN" / "Infinity" ;
- clés triées, ensembles écrits en listes triées, UTF-8, fin de ligne LF ;
- identifiants : l'application d'origine tire des UUID au hasard pour les objets importés et les contraintes
  créées. Ici : objets importés « obj-0001 »… dans l'ordre de l'import, contraintes créées « ctr-0001 »… dans
  l'ordre de création (compteur remis à zéro pour chaque plan). Les identifiants déjà déterministes du moteur
  (lots uuid5, empreintes sha, espaces 3B « sp-… ») sont conservés tels quels ;
- aucun horodatage, aucune durée ; le nom aléatoire du fichier temporaire d'import cité par certains messages
  d'erreur est remplacé par « <fichier temporaire>.dxf ».
"""

import argparse
import copy
import dataclasses
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True  # ne rien écrire dans le dépôt Profero Plan
os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")

DECIMALES = 9
FORMAT = "division-references/1"
NIVEAU_ID = "niveau-1"


# ---------------------------------------------------------------------------------------------- normalisation

def norm(x: Any) -> Any:
    """Convertit n'importe quelle sortie du moteur en JSON stable."""
    if x is None or isinstance(x, (bool, str)):
        return x
    if isinstance(x, int):
        return x
    if isinstance(x, float):
        if math.isnan(x):
            return "NaN"
        if math.isinf(x):
            return "Infinity" if x > 0 else "-Infinity"
        r = round(x, DECIMALES)
        return 0.0 if r == 0 else r
    if hasattr(x, "model_dump"):
        return norm(x.model_dump())
    if dataclasses.is_dataclass(x) and not isinstance(x, type):
        return norm(dataclasses.asdict(x))
    if isinstance(x, dict):
        return {str(k): norm(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [norm(v) for v in x]
    if isinstance(x, (set, frozenset)):
        return sorted((norm(v) for v in x), key=lambda v: json.dumps(v, sort_keys=True, ensure_ascii=False))
    if hasattr(x, "__geo_interface__"):
        return norm(x.__geo_interface__)
    if hasattr(x, "item"):  # scalaire numpy
        return norm(x.item())
    raise TypeError(f"type non sérialisable : {type(x)!r}")


def texte_json(obj: Any) -> str:
    return json.dumps(norm(obj), sort_keys=True, ensure_ascii=False, indent=1, allow_nan=False) + "\n"


def cle(obj: Any) -> str:
    """Clé courte et stable d'un contenu (dédoublonnage des entrées partagées entre cas)."""
    return hashlib.sha256(json.dumps(norm(obj), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


class Depot:
    """Entrées volumineuses partagées entre cas (plans, états), stockées une fois et référencées par clé."""

    def __init__(self) -> None:
        self.items: dict[str, Any] = {}

    def __call__(self, obj: Any) -> str:
        k = cle(obj)
        self.items.setdefault(k, norm(obj))
        return k


# ---------------------------------------------------------------------------------------------- moteur

def charger_profero(repo: Path) -> dict[str, Any]:
    api = repo / "services" / "api"
    if not (api / "app").is_dir():
        sys.exit(f"Dépôt Profero Plan introuvable : {repo} (services/api/app absent)")
    sys.path.insert(0, str(repo / "tests" / "fixtures"))
    sys.path.insert(0, str(api))
    commit = subprocess.run(["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    sale = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--untracked-files=no"],
                          capture_output=True, text=True).stdout.strip()
    return {"commit": commit or None, "modifications_locales": bool(sale)}


class CompteurIds:
    """Remplace uuid.uuid4() de app.domain.plan_state : contraintes créées « ctr-0001 », « ctr-0002 »…"""

    def __init__(self) -> None:
        self.n = 0

    def uuid4(self) -> str:
        self.n += 1
        return f"ctr-{self.n:04d}"


def ids_contraintes_deterministes() -> CompteurIds:
    import app.domain.plan_state as ps
    c = CompteurIds()
    ps.uuid = c  # le module appelle uuid.uuid4() : seule cette fonction est remplacée
    return c


def erreur(e: Exception) -> dict[str, Any]:
    from app.domain.errors import DomainError
    from app.domain.plan_state import EditError
    from app.redistribution.ops import OpError
    if isinstance(e, DomainError):
        d = e.error.model_dump()
        # l'import écrit le DXF dans un fichier temporaire au nom aléatoire, cité par certains messages d'ezdxf
        d["message"] = re.sub(r"'[^']*tmp[^']*\.dxf'", "'<fichier temporaire>.dxf'", d["message"])
        return {"type": "DomainError", **d}
    if isinstance(e, EditError):
        return {"type": "EditError", "code": e.code, "message": e.message, "field": e.field, "refs": e.refs}
    if isinstance(e, OpError):
        return {"type": "OpError", "code": e.code, "message": e.message, "refs": e.refs,
                "details": getattr(e, "details", None)}
    if hasattr(e, "errors"):  # pydantic ValidationError
        return {"type": type(e).__name__, "messages": [x["msg"] for x in e.errors()]}
    return {"type": type(e).__name__, "message": str(e)}


# ---------------------------------------------------------------------------------------------- import DXF

def import_en_json(res) -> dict[str, Any]:
    elements = []
    for i, el in enumerate(res.elements, start=1):
        elements.append({"id": f"obj-{i:04d}", **dataclasses.asdict(el)})
    return {
        "unites_origine": res.units_original, "facteur_vers_m": res.scale_factor,
        "unites_confirmees": res.units_confirmed, "statut_lecture": res.parse_status,
        "transformation": {"type": "scale", "scale": res.scale_factor, "translate": [0.0, 0.0],
                           "note": "coord_m = coord_source * scale ; aucune translation ni rotation"},
        "calques": res.layers, "entites_ignorees": res.ignored_entities, "journal": res.import_log,
        "polylignes": [dataclasses.asdict(p) for p in res.polylines],
        "elements": elements, "rapport": res.report,
    }


def etat_depuis_import(res):
    """Plan de niveau tel que la base le recharge (aller-retour JSON), identifiants obj-0001…"""
    from app.domain.plan_state import PlanState
    st = PlanState()
    for i, el in enumerate(res.elements, start=1):
        d = json.loads(json.dumps(dataclasses.asdict(el)))
        st.objects[f"obj-{i:04d}"] = {
            "kind": d["kind"], "layer": d["layer"], "geometry": d["geometry"], "area_m2": d["area_m2"],
            "label_point": d["label_point"], "element_type": d["element_type"], "classification": d["classification"],
            "classification_source": d["classification_source"], "properties": d["properties"],
            "locked": False, "comment": None}
    return st


def etat_json(st) -> dict[str, Any]:
    return {"objects": st.objects, "constraints": st.constraints}


def niveau(version: int, ceiling: float | None = None):
    from app.generator.model import BuildingLevel
    return BuildingLevel(level_id=NIVEAU_ID, label="RDC", elevation_m=None, ceiling_height_m=ceiling,
                         plan_version=version, state_version=version)


def statut_apres_validation(st, version: int) -> dict[str, Any]:
    """Équivalent pur de persistence.validation.level_status après « Valider la géométrie » (échelle confirmée)."""
    from app.persistence.validation import geometry_blockers
    blockers, _ = geometry_blockers(st)
    ok = not blockers
    return {"plan_version": version, "state_version": version,
            "geometry": {"status": "VALIDATED" if ok else "REFUSED", "validated_version": version},
            "technical": {"status": "NONE", "validated_version": None},
            "available_for_generator": ok, "technically_validated": False}


def poids_par_defaut():
    from app.domain.tiers import default_config
    from app.generator.model import ScoreWeightsIn
    sw = default_config().score_weights
    return ScoreWeightsIn(quality=sw.quality, work_simplicity=sw.work_simplicity, area_efficiency=sw.area_efficiency,
                          technical_feasibility=sw.technical_feasibility, flexibility=sw.flexibility)


def controles_geometrie(st) -> dict[str, Any]:
    """Validation des contours (Shapely) et surfaces calculées par le moteur, pour chaque polygone."""
    from shapely.geometry import Polygon
    from shapely.validation import explain_validity

    from app.domain.errors import DomainError
    from app.geometry.polygons import build_polygon, floor_area_m2
    out = []
    for sid, o in sorted(st.objects.items()):
        g = o["geometry"]
        if o["kind"] == "POLYGON":
            ring = [tuple(c) for c in g["coordinates"][0]]
            try:
                p = build_polygon(ring)
                r = {"valide": True, "surface_m2": floor_area_m2(p)}
            except DomainError as e:
                r = {"valide": False, "erreur": erreur(e)}
            raw = Polygon(ring)
            r.update(shapely_is_valid=raw.is_valid, shapely_explication=explain_validity(raw),
                     surface_import_m2=o["area_m2"])
            out.append({"id": sid, "calque": o["layer"], "type": o["element_type"], **r})
        elif o["properties"].get("geometry_error"):
            out.append({"id": sid, "calque": o["layer"], "type": o["element_type"], "valide": False,
                        "erreur": o["properties"]["geometry_error"]})
    return {"polygones": out}


def analyse_plan(st, version: int, avec_3a: bool = True) -> dict[str, Any]:
    """Validation (blocages géométriques, revue), sortie paramétrique et générateur 3A par défaut."""
    from app.domain import parametric
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams
    from app.generator.preparation import prepare
    from app.persistence.validation import geometry_blockers, review
    blockers, details = geometry_blockers(st)
    status = statut_apres_validation(st, version)
    lv = niveau(version)
    out: dict[str, Any] = {
        "geometrie": controles_geometrie(st),
        "validation_geometrie": {"blocages": blockers, "details": details, "statut_niveau": status},
        "revue": review(st),
        "parametrique": parametric.build(st, {"id": NIVEAU_ID, "label": "RDC", "elevation_m": None,
                                              "floor_thickness_m": None, "ceiling_height_m": None, "z_order": 0,
                                              "plan_version": version}),
    }
    if avec_3a:
        params = GenerationParams(seed=1)
        tier = default_config().EQUILIBREE
        out["generateur_3a_par_defaut"] = {
            "entree": {"niveau": lv, "statut": status, "parametres": params, "gamme": "EQUILIBREE",
                       "poids": poids_par_defaut()},
            "preparation": {"level": lv.model_dump(), "status": status,
                            **prepare(st, lv, status, params, tier).report},
            "resultat": run(st, lv, status, params, tier, poids_par_defaut()),
        }
    return out


def survey_vide(version_level_id: str = NIVEAU_ID) -> dict[str, Any]:
    """Équivalent de survey.service.level_context pour un niveau sans fiche de relevé technique."""
    from app.survey.service import DEFAULT_ALIGNMENT
    return {"level_id": version_level_id, "level": {}, "building": {},
            "alignments": {version_level_id: {**DEFAULT_ALIGNMENT, "elevation_m": None}}}


def scenario_operations(st0, ops: list[dict[str, Any]], runs: list[tuple[str, dict[str, Any]]],
                        redecoupage: list[tuple[str, dict[str, Any]]]) -> dict[str, Any]:
    """Plan importé (v1) + opérations (v2) + générateurs 3A et 3B, comme le parcours de l'application."""
    from app.domain.plan_state import apply_operations, diff_states
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams
    from app.generator.preparation import prepare
    from app.prorules.evaluate import RuleContext, combine
    from app.prorules.evaluate import evaluate as pro_evaluate
    from app.prorules.registry import effective
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.evaluate import evaluate as evaluate3b
    from app.redistribution.generator import RedistributionParams, generate
    from app.usages.generator import arch_note
    ids_contraintes_deterministes()
    st, created = apply_operations(st0, ops, NIVEAU_ID)
    version = 2
    status = statut_apres_validation(st, version)
    lv = niveau(version)
    cfg = default_config()
    w = poids_par_defaut()
    out: dict[str, Any] = {"operations": ops, "contraintes_creees": created, "difference_v1_v2": diff_states(st0, st),
                           "etat_v2": etat_json(st), **{k: v for k, v in analyse_plan(st, version, False).items()},
                           "generateur_3a": [], "redecoupage_3b": []}
    resultats = {}
    for nom, p in runs:
        params = GenerationParams(**p)
        tier = getattr(cfg, params.tier)
        r = run(st, lv, status, params, tier, w)
        resultats[nom] = r
        out["generateur_3a"].append({
            "nom": nom, "entree": {"niveau": lv, "statut": status, "parametres": params, "poids": w},
            "preparation": {"level": lv.model_dump(), "status": status, **prepare(st, lv, status, params, tier).report},
            "resultat": r})
    for nom, spec in redecoupage:
        rp = RedistributionParams(generation=GenerationParams(**spec["generation"]))
        tier = getattr(cfg, rp.generation.tier)
        env = build_env(st, lv, status, rp.generation, tier)
        env.survey = survey_vide()
        units = circs = None
        if spec.get("depuis_scenario"):
            src_nom, rang = spec["depuis_scenario"]
            sc = next(s for s in resultats[src_nom].scenarios if s.rank == rang)
            units = [{"label": u.label, "rooms": [r.model_dump() for r in u.rooms]} for u in sc.units]
            circs = [c.model_dump() for c in sc.circulations]
        base = initial_state(env, units, circs, rp.partition_thickness_m)
        ev_base = evaluate3b(base, env, w)
        rules = effective({})
        pro_base = pro_evaluate(RuleContext(base, ev_base, env), rules)
        res = generate(base, env, rp, w)
        pro_variantes = []
        for v in res["variants"]:
            pv = pro_evaluate(RuleContext(v["state"], v["evaluation"], env), rules)
            pro_variantes.append({"rang": v["rank"], "resultats": pv,
                                  "synthese": {**combine(v["evaluation"]["status"], pv), "architecture": arch_note(pv)}})
        out["redecoupage_3b"].append({
            "nom": nom, "entree": {"niveau": lv, "statut": status, "parametres": rp, "poids": w,
                                   "depuis_scenario": spec.get("depuis_scenario"), "survey": env.survey},
            "etat_initial": base, "evaluation_initiale": ev_base,
            "regles_pro_etat_initial": {"resultats": pro_base, "synthese": {**combine(ev_base["status"], pro_base),
                                                                            "architecture": arch_note(pro_base)}},
            "resultat": res, "regles_pro_variantes": pro_variantes})
    return out


def cas_moteur_regles_imapper(st0) -> list[dict[str, Any]]:
    """Moteur de règles contextuel sur le plan G1 de la fixture iMapper (cas de tests/test_phase2.py et compléments)."""
    from app.constraints.rules import Action, evaluate
    from app.domain.plan_state import apply_operations
    from app.domain.tiers import default_config
    cfg = default_config()
    walls = sorted(k for k, o in st0.objects.items() if o["classification_source"] == "PARALLEL_LINES")
    rooms = sorted(k for k, o in st0.objects.items() if o["element_type"] == "ROOM" and o["kind"] == "POLYGON")
    w0, w1 = walls[0], walls[1]
    zone = {"type": "Polygon", "coordinates": [[[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]}
    part = {"action": "ADD_PARTITION", "geometry": {"type": "LineString", "coordinates": [[0.5, 2], [4, 2]]}}
    cas = [
        ("03 mur porteur confirmé : conserver / ouvrir, toutes gammes",
         [{"op": "confirm_elements", "stable_ids": [w0]}, {"op": "set_wall_structure", "wall_stable_id": w0, "status": "BEARING"}],
         [{"action": "KEEP_WALL", "target_stable_id": w0}, {"action": "OPEN_WALL", "target_stable_id": w0},
          {"action": "REMOVE_WALL", "target_stable_id": w0}]),
        ("03b nature inconnue : jamais une autorisation",
         [{"op": "confirm_elements", "stable_ids": [w1]}],
         [{"action": "OPEN_WALL", "target_stable_id": w1},
          {"action": "RELOCATE_WET_ROOM", "geometry": {"type": "Point", "coordinates": [2, 2]}}]),
        ("03c zone interdite : bloquant quelle que soit la gamme",
         [{"op": "add_constraint", "type": "FORBIDDEN_ZONE", "geometry": zone}], [part]),
        ("03d chute éloignée et pente inconnue",
         [{"op": "add_constraint", "type": "SOIL_STACK", "existence": "EXISTING",
           "geometry": {"type": "Point", "coordinates": [1, 1]}}],
         [{"action": "RELOCATE_WET_ROOM", "geometry": {"type": "Point", "coordinates": [7, 1]}},
          {"action": "NEW_DRAIN", "geometry": {"type": "Point", "coordinates": [7, 1]}}]),
        ("cloison non porteuse déclarée non modifiable",
         [{"op": "confirm_elements", "stable_ids": [w1]},
          {"op": "set_wall_structure", "wall_stable_id": w1, "status": "NON_BEARING", "modifiable": False}],
         [{"action": "REMOVE_WALL", "target_stable_id": w1}, {"action": "OPEN_WALL", "target_stable_id": w1}]),
        ("cloison non porteuse modifiable",
         [{"op": "confirm_elements", "stable_ids": [w1]},
          {"op": "set_wall_structure", "wall_stable_id": w1, "status": "NON_BEARING", "modifiable": True}],
         [{"action": "REMOVE_WALL", "target_stable_id": w1}]),
        ("baie en façade sur chaque mur proposé",
         [], [{"action": "NEW_FACADE_OPENING", "target_stable_id": w} for w in walls]),
        ("élément verrouillé",
         [{"op": "set_locked", "stable_id": w0, "locked": True}],
         [{"action": "OPEN_WALL", "target_stable_id": w0}, {"action": "KEEP_WALL", "target_stable_id": w0}]),
        ("usage habitable : hauteur inconnue puis connue",
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": rooms[1],
           "values": {"height_m": 2.5}}],
         [{"action": "USE_AS_HABITABLE", "target_stable_id": rooms[0]},
          {"action": "USE_AS_HABITABLE", "target_stable_id": rooms[1]}]),
        ("cloison dans / hors de l'enveloppe ; cible introuvable",
         [],
         [{"action": "ADD_PARTITION", "geometry": {"type": "LineString", "coordinates": [[1, 2], [4, 2]]}},
          {"action": "ADD_PARTITION", "geometry": {"type": "LineString", "coordinates": [[-5, 2], [-1, 2]]}},
          {"action": "OPEN_WALL", "target_stable_id": "inexistant"}]),
    ]
    out = []
    for nom, ops, actions in cas:
        ids_contraintes_deterministes()
        try:
            st, created = apply_operations(st0, ops, NIVEAU_ID)
        except Exception as e:  # noqa: BLE001
            out.append({"nom": nom, "operations": ops, "erreur_operations": erreur(e)})
            continue
        res = {}
        for tier in (None, "ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"):
            tp = getattr(cfg, tier) if tier else None
            res[tier or "SANS_GAMME"] = [evaluate(st, Action(action=a["action"], target_stable_id=a.get("target_stable_id"),
                                                             geometry=a.get("geometry")), tp) for a in actions]
        out.append({"nom": nom, "operations": ops, "contraintes_creees": created,
                    "contraintes_apres": st.constraints, "objets_modifies": {
                        k: st.objects[k] for k in sorted(st.objects) if st.objects[k] != st0.objects[k]},
                    "actions": actions, "resultats_par_gamme": res})
    return out


def reference_dxf(chemin: Path, profero: dict[str, Any]) -> dict[str, Any]:
    from app.domain.errors import DomainError
    from app.importers.dxf import import_dxf
    data = chemin.read_bytes()
    out: dict[str, Any] = {
        "format": FORMAT, "nature": "exemple issu des tests, données fictives (fixture DXF synthétique de Profero Plan)",
        "profero_plan": profero,
        "source": {"fichier": chemin.name, "sha256": hashlib.sha256(data).hexdigest(), "octets": len(data)},
        "identifiants": "objets importés obj-0001… dans l'ordre de l'import ; contraintes créées ctr-0001…",
    }
    try:
        res = import_dxf(data)
    except DomainError as e:
        out["import"] = {"erreur": erreur(e)}
        return out
    out["import"] = import_en_json(res)
    st = etat_depuis_import(res)
    out["plan_complet"] = analyse_plan(st, 1)
    groupes = [p["label"] for p in res.report["plan_groups"]]
    out["plans_detectes"] = groupes
    st_par_plan = {}
    if len(groupes) > 1:
        out["import_par_plan"] = {}
        for g in groupes:
            r = import_dxf(data, plan_group=g)
            st_par_plan[g] = etat_depuis_import(r)
            out["import_par_plan"][g] = {"import": import_en_json(r), **analyse_plan(st_par_plan[g], 1)}
        try:
            import_dxf(data, plan_group="G9")
        except DomainError as e:
            out["import_plan_inconnu"] = {"plan_group": "G9", "erreur": erreur(e)}

    nom = chemin.name
    rooms_by_layer = {o["layer"]: k for k, o in sorted(st.objects.items()) if o["element_type"] == "ROOM"}
    if nom == "enfilade_m.dxf":
        from build_fixtures import enfilade_operations
        p3 = {"n_units": 3, "comfort": {"T1": 14}, "seed": 1}
        runs = [(f"{t} n=3", {**p3, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")]
        runs.append(("EQUILIBREE exploration automatique", {"comfort": {"T1": 14}, "seed": 1}))
        runs.append(("EQUILIBREE n=4 (impossible)", {"n_units": 4, "comfort": {"T1": 14}, "seed": 1}))
        out["parcours_application"] = scenario_operations(
            st, enfilade_operations(rooms_by_layer), runs,
            [("depuis le scénario 1 (EQUILIBREE n=3)", {"generation": {**p3, "tier": "EQUILIBREE"},
                                                         "depuis_scenario": ("EQUILIBREE n=3", 1)})])
    elif nom == "plateau_m.dxf":
        from build_fixtures import plateau_operations
        rooms = {k.removeprefix("Piece__"): v for k, v in rooms_by_layer.items()}
        runs = [(t, {"seed": 1, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")]
        out["parcours_application"] = scenario_operations(
            st, plateau_operations(rooms), runs,
            [("depuis le scénario 1 (EQUILIBREE)", {"generation": {"seed": 1}, "depuis_scenario": ("EQUILIBREE", 1)}),
             ("sans scénario (pièces non affectées)", {"generation": {"seed": 1}})])
    elif nom == "imapper_like_cm.dxf":
        out["moteur_regles_plan_G1"] = cas_moteur_regles_imapper(st_par_plan["G1"])
    return out


# ---------------------------------------------------------------------------------------------- cas communs

def communs_referentiels() -> dict[str, dict[str, Any]]:
    from app.constraints.rules import RULESET_VERSION
    from app.domain.catalog import catalog_dict
    from app.domain.tiers import TIER_SCHEMA_VERSION, TierConfig, default_config
    from app.prorules.registry import PRO_RULESET_VERSION, USE_LABELS, effective
    from app.survey.catalog import SURVEY_VERSION
    from app.survey.catalog import catalog_dict as survey_catalog

    cfg = default_config()
    invalides = []
    d1 = cfg.model_dump()
    d1["ECONOMIQUE"]["max_structural_openings"] = 2  # plafond > 0 alors que l'option est interdite
    d2 = cfg.model_dump()
    d2["EQUILIBREE"]["max_drain_distance_m"] = 10.0  # Équilibrée plus permissive qu'Ambitieuse
    for nom, d in (("plafond sans autorisation", d1), ("gammes non monotones", d2)):
        try:
            TierConfig.model_validate(d)
            invalides.append({"nom": nom, "config": d, "erreur": None})
        except Exception as e:  # noqa: BLE001
            invalides.append({"nom": nom, "config": d, "erreur": erreur(e)})
    reglages_invalides = []
    for s in ({"PRO-002": {"params": {"max_distance_m": 99}}}, {"PRO-001": {"params": {"inconnu": 1}}}):
        try:
            effective(s)
            reglages_invalides.append({"reglages": s, "erreur": None})
        except Exception as e:  # noqa: BLE001
            reglages_invalides.append({"reglages": s, "erreur": erreur(e)})
    return {
        "catalogue-contraintes": {"catalogue": catalog_dict(), "version_regles_contextuelles": RULESET_VERSION},
        "gammes": {"schema_version": TIER_SCHEMA_VERSION, "par_defaut": cfg, "configurations_refusees": invalides},
        "releve-technique-catalogue": {"version": SURVEY_VERSION, "catalogue": survey_catalog()},
        "regles-pro-referentiel": {"version": PRO_RULESET_VERSION, "regles_par_defaut": effective({}),
                                   "usages": USE_LABELS, "reglages_refuses": reglages_invalides},
    }


def communs_geometrie(fixtures: Path) -> dict[str, Any]:
    from app.domain.errors import DomainError
    from app.geometry.polygons import build_polygon, floor_area_m2
    from app.importers.classify import classify_block, classify_layer
    from app.importers.dxf import import_dxf
    rect = [(0, 0), (10, 0), (10, 8), (0, 8), (0, 0)]
    cas_poly = [
        ("T01 rectangle 10 x 8", rect, []),
        ("T02 trou central", rect, [[(4, 3), (6, 3), (6, 5), (4, 5), (4, 3)]]),
        ("T04 contour ouvert", rect[:-1], []),
        ("T05 auto-intersection (nœud papillon)", [(0, 0), (10, 8), (10, 0), (0, 8), (0, 0)], []),
        ("trou hors contour", rect, [[(20, 20), (21, 20), (21, 21), (20, 21), (20, 20)]]),
        ("surface nulle (points alignés)", [(0, 0), (5, 0), (10, 0), (0, 0)], []),
        ("moins de 4 points", [(0, 0), (1, 0), (0, 0)], []),
    ]
    polys = []
    for nom, ext, holes in cas_poly:
        try:
            p = build_polygon(ext, holes)
            polys.append({"nom": nom, "contour": ext, "trous": holes, "valide": True, "surface_m2": floor_area_m2(p)})
        except DomainError as e:
            polys.append({"nom": nom, "contour": ext, "trous": holes, "valide": False, "erreur": erreur(e)})
    calques = [("MURS", None), ("A-WALL", None), ("Fenêtres", None), ("PORTEUR", None), ("MUR_PORTE", None),
               ("CALQUE_3", None), ("calque_3", {"CALQUE_3": "WALL"}), ("Piece__1", None),
               ("Floorplans_Walls_Plan_1", None), ("Pts_Scan_1", None), ("Mapper_Scan_1", None), ("BAIES", None)]
    blocs = ["PORTE_90", "FENETRE_120", "TABLE", "PIED", "DOOR-1"]
    rect_dxf = (fixtures / "rectangle_10x8_m.dxf").read_bytes()
    sans_unite = rect_dxf.replace(b"$INSUNITS\n 70\n6\n", b"$INSUNITS\n 70\n0\n", 1)
    assert sans_unite != rect_dxf
    entrees = [
        ("fichier vide", b"", {}),
        ("contenu illisible", "n'importe quoi\x00\xff".encode("latin-1"), {}),
        ("DXF tronqué", b"0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n", {}),
        ("en-tête DWG", b"AC1032\x00\x00\x00", {}),
        ("rectangle_10x8_m.dxf avec $INSUNITS = 0 (unité absente)", sans_unite, {}),
        ("même fichier, unité imposée « mm »", sans_unite, {"units_override": "mm"}),
        ("même fichier, unité imposée inconnue", sans_unite, {"units_override": "pouce"}),
        ("rectangle_10x8_m.dxf, correspondance de calques invalide", rect_dxf, {"layer_mapping": {"ENVELOPPE": "TOIT"}}),
        ("rectangle_10x8_m.dxf, correspondance explicite ENVELOPPE -> ROOM", rect_dxf,
         {"layer_mapping": {"ENVELOPPE": "ROOM"}}),
    ]
    imports = []
    for nom, data, kw in entrees:
        item = {"nom": nom, "options": kw, "sha256": hashlib.sha256(data).hexdigest(),
                "octets_si_court": data.decode("latin-1") if len(data) < 64 else None}
        try:
            item["resultat"] = import_en_json(import_dxf(data, **kw))
        except DomainError as e:
            item["erreur"] = erreur(e)
        imports.append(item)
    return {
        "polygones": polys,
        "classification_calques": [{"calque": c, "correspondance": m, "resultat": list(classify_layer(c, m))}
                                   for c, m in calques],
        "classification_blocs": [{"bloc": b, "resultat": list(classify_block(b))} for b in blocs],
        "imports_particuliers": imports,
    }


def communs_generateur_3a(depot: Depot) -> list[dict[str, Any]]:
    """Cas de services/api/tests/test_generator_engine.py (plans synthétiques en mémoire)."""
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams, ScoreWeightsIn
    from tests.gen_fixtures import PlanBuilder, enfilade, two_rooms
    from tests.test_generator_engine import LV, OK, _hall, _with_planned_door
    cfg = default_config()
    enf = {"comfort": {"T1": 14}}

    def complet():
        b = enfilade()
        b.c("stack", "SOIL_STACK", {"type": "Point", "coordinates": [6, 1.0]}, {"kind": "EU_EV", "diameter_mm": 100, "z_m": 0.0},
            category="NETWORK")
        x = 0.0
        for i, w in enumerate((3, 2, 3, 2, 3, 2), start=1):
            b.c(f"win{i}", "WINDOW", {"type": "LineString", "coordinates": [[x + 0.5, 6.7], [x + 1.5, 6.7]]}, category="ENVELOPE")
            x += w + 0.1
        for k, o in list(b.st.objects.items()):
            if o["element_type"] == "WALL":
                b.c(f"ws-{k}", "WALL_STRUCTURE", None, {"status": "NON_BEARING", "modifiable": True, "height_m": None},
                    target=k, category="STRUCTURE")
        return b

    def verrou_b():
        b = two_rooms()
        b.st.objects["B"]["locked"] = True
        return b

    def sans_r6():
        b = enfilade()
        del b.st.constraints["dC6"], b.st.constraints["d56"]
        return b

    def zone_interdite():
        b = enfilade()
        b.zone("zx", "FORBIDDEN_ZONE", 0.5, 2, 1.5, 3, category="GEOMETRY")
        return b

    def non_confirmes():
        b = PlanBuilder().room("A", 0, 0, 5, 8).room("B", 5.2, 0, 10.2, 8).entrance("eA", [2.5, -0.1])
        return b.door("p1", [4.8, 4], [5.4, 4], confirmation="PROPOSED").door("p2", [4.8, 5], [5.4, 5], existence="UNKNOWN")

    def decimales():
        b = PlanBuilder()
        for i in range(6):
            x0 = i * (20 / 3 + 1 / 30)
            b.room(f"P{i}", x0, 0, x0 + 20 / 3, 3.1).entrance(f"e{i}", [x0 + 1, -0.1])
        return b

    hsp2 = LV.model_copy(update={"ceiling_height_m": 2.0})
    hsp26 = LV.model_copy(update={"ceiling_height_m": 2.6})
    surf = ScoreWeightsIn(quality=0, work_simplicity=0, area_efficiency=100, technical_feasibility=0, flexibility=0)
    tout_ok = {"available_for_generator": True, "technically_validated": True}
    cas = [
        ("rectangle deux lots", two_rooms, {"n_units": 2}, {}),
        ("enfilade 3 lots", enfilade, {"n_units": 3, **enf}, {}),
        ("enfilade 3 lots, graine 7", enfilade, {"n_units": 3, "seed": 7, **enf}, {}),
        ("enfilade 4 lots impossibles", enfilade, {"n_units": 4, **enf}, {}),
        ("enfilade exploration automatique", enfilade, {**enf}, {}),
        ("jamais traverser un mur sans passage", two_rooms, {"n_units": 1}, {}),
        ("mur porteur, passage projeté, ECONOMIQUE", lambda: _with_planned_door("BEARING"), {"n_units": 1, "tier": "ECONOMIQUE"}, {}),
        ("mur porteur, passage projeté, AMBITIEUSE", lambda: _with_planned_door("BEARING"), {"n_units": 1, "tier": "AMBITIEUSE"}, {}),
        *[(f"cloison verrouillée, {t}", lambda: _with_planned_door("NON_BEARING", locked=True), {"n_units": 1, "tier": t}, {})
          for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")],
        ("cloison non porteuse, passage projeté", lambda: _with_planned_door("NON_BEARING"), {"n_units": 1}, {}),
        ("pièce verrouillée conservée", verrou_b, {"n_units": 1}, {}),
        ("passages non confirmés ignorés", non_confirmes, {"n_units": 1}, {}),
        ("pièces chevauchantes refusées",
         lambda: PlanBuilder().room("A", 0, 0, 5, 5).room("B", 4, 0, 9, 5).entrance("e", [1, -0.1]), {"n_units": 1}, {}),
        ("lot inaccessible (R6 sans liaison)", sans_r6, {"n_units": 3, **enf}, {}),
        ("circulation proposée automatiquement", _hall, {"n_units": 2}, {}),
        ("circulation automatique interdite", _hall, {"n_units": 2, "allow_auto_circulation": False}, {}),
        ("zone interdite respectée", zone_interdite, {"n_units": 2, **enf}, {}),
        ("confort abaissé, minimum légal présumé", enfilade, {"n_units": 3, "comfort": {"T1": 5, "principal_room_m2": 5}}, {}),
        ("volume légal présumé (HSP 2,0 m)", enfilade, {"n_units": 3, **enf}, {"niveau": hsp2}),
        ("typologies demandées T2", enfilade, {"n_units": 2, "typologies": ["T2"], **enf}, {}),
        ("données complètes, validation technique", complet, {"n_units": 3, **enf}, {"niveau": hsp26, "statut": tout_ok}),
        ("poids configurables (surface seule)", enfilade, {"n_units": 3, **enf}, {"poids": surf}),
        ("aucune entrée", lambda: PlanBuilder().room("A", 0, 0, 5, 8).room("B", 5.2, 0, 10.2, 8), {"n_units": 2}, {}),
        ("géométrie non validée", two_rooms, {"n_units": 2}, {"statut": {"available_for_generator": False}}),
        ("surfaces à décimales infinies", decimales, {"n_units": 6, "comfort": {"T1": 14}}, {}),
    ]
    out = []
    for nom, fab, p, extra in cas:
        b = fab()
        # Entrées arrondies comme les références (9 décimales) AVANT le calcul, pour que le moteur JavaScript
        # lise exactement les mêmes nombres que Python (ex. surface 9.999999999999998 enregistrée 10.0).
        b.st.objects = json.loads(json.dumps(norm(b.st.objects)))
        b.st.constraints = json.loads(json.dumps(norm(b.st.constraints)))
        params = GenerationParams(**p)
        lv = extra.get("niveau", LV)
        status = extra.get("statut", OK)
        w = extra.get("poids", ScoreWeightsIn())
        r = run(b.st, lv, status, params, getattr(cfg, params.tier), w)
        out.append({"nom": nom, "entree": {"plan": depot(etat_json(b.st)), "niveau": lv, "statut": status,
                                           "parametres": params, "poids": w}, "resultat": r})
    return out


def communs_redecoupage_3b(depot: Depot) -> list[dict[str, Any]]:
    """Cas de tests/test_redistribution_engine.py, test_redistribution_ops.py et test_redistribution_shapes.py."""
    from shapely.affinity import rotate
    from shapely.geometry import Polygon, box

    from app.domain.tiers import default_config
    from app.generator.model import GenerationParams
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.evaluate import evaluate
    from app.redistribution.generator import RedistributionParams, generate
    from app.redistribution.ops import OpContext, OpError, apply_op
    from app.redistribution.state import add_space, empty_state
    from tests.gen_fixtures import PlanBuilder
    from tests.test_redistribution_engine import LEVEL, OK, W, plateau
    cfg = default_config()
    out: list[dict[str, Any]] = []

    def env_de(b, tier="EQUILIBREE", level=LEVEL, status=OK, **gp):
        params = GenerationParams(**gp)
        e = build_env(b.st, level, status, params, getattr(cfg, tier))
        return e, {"plan": depot(etat_json(b.st)), "niveau": level, "statut": status, "parametres": params, "gamme": tier}

    def base_lots(env):
        st = initial_state(env)
        st["assignments"] = {"L1": "A", "L2": "B"}
        return st

    def sequence(nom, b, ops, tier="EQUILIBREE", lots=True, level=LEVEL, status=OK, **gp):
        env, entree = env_de(b, tier, level, status, **gp)
        st = base_lots(env) if lots else initial_state(env)
        etapes = []
        for op in ops:
            try:
                r = apply_op(st, op, env.op_context())
                st = r.state
                etapes.append({"operation": op, "accepte": True, "crees": r.created, "alertes": r.issues,
                               "etat": depot(st), "evaluation": evaluate(st, env, W)})
            except OpError as e:
                etapes.append({"operation": op, "accepte": False, "erreur": erreur(e)})
        ev0 = evaluate(base_lots(env) if lots else initial_state(env), env, W)
        out.append({"nom": nom, "type": "operations", "entree": {**entree, "affectations_initiales": lots},
                    "evaluation_initiale": ev0, "etapes": etapes})

    sequence("évaluation du plateau et découpe + porte", plateau(),
             [{"op": "split_space", "space_id": "L1", "line": [[0, 6.6], [7, 6.6]]},
              {"op": "add_door", "line": [[3.5, 6.4], [3.5, 6.8]]}])
    sequence("passage dans un mur inconnu refusé", plateau(), [{"op": "add_door", "line": [[6.8, 5], [7.3, 5]]}])
    sequence("passage dans un mur porteur, EQUILIBREE", plateau("BEARING"), [{"op": "add_door", "line": [[6.8, 5], [7.3, 5]]}])
    sequence("passage dans un mur porteur, AMBITIEUSE", plateau("BEARING"), [{"op": "add_door", "line": [[6.8, 5], [7.3, 5]]}],
             tier="AMBITIEUSE")
    for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"):
        sequence(f"fusion à travers un mur non porteur, {t}", plateau("NON_BEARING"),
                 [{"op": "merge_spaces", "space_ids": ["L1", "L2"]}], tier=t, lots=False)
    sequence("suppression d'un mur porteur, ECONOMIQUE", plateau("BEARING"), [{"op": "remove_wall", "wall_id": "W"}],
             tier="ECONOMIQUE", lots=False)
    sequence("circulation commune créée", plateau(),
             [{"op": "create_circulation", "polygon": [[0, 1.6], [1.2, 1.6], [1.2, 11.6], [0, 11.6], [0, 1.6]]}])
    sequence("scission en 4 parts égales", plateau(), [{"op": "split_even", "space_id": "L1", "parts": 4}])
    b_lock = plateau()
    b_lock.st.objects["L1"]["locked"] = True
    sequence("pièce verrouillée", b_lock, [{"op": "split_even", "space_id": "L1", "parts": 2}], n_min=1)
    b_pro = plateau()
    b_pro.st.objects["L1"]["classification"] = "PROPOSED"
    sequence("inconnues : jamais une autorisation", b_pro, [], level=LEVEL.model_copy(update={"ceiling_height_m": None}),
             status={"available_for_generator": True})
    sequence("seuils de confort élevés", plateau(), [], comfort={"T1": 80, "T2": 90, "T3": 100, "T4+": 120})
    sequence("couloir désigné affecté à un lot", plateau(), [{"op": "assign", "space_id": "C", "lot": "A"}])
    sequence("zone interdite affectée", plateau().zone("zf", "FORBIDDEN_ZONE", 7.1, 1.6, 14.1, 11.6, category="GEOMETRY"), [])

    # déplacement de cloison : identifiant de cloison déterministe (rid), connu après la découpe
    env, entree = env_de(plateau())
    st = apply_op(base_lots(env), {"op": "split_space", "space_id": "L1", "line": [[0, 6.6], [7, 6.6]]}, env.op_context()).state
    (pid,) = st["partitions"]
    sequence("découpe puis déplacement de la cloison de 1 m", plateau(),
             [{"op": "split_space", "space_id": "L1", "line": [[0, 6.6], [7, 6.6]]},
              {"op": "move_partition", "partition_id": pid, "offset_m": 1.0}])

    # générateur mode B
    small = (PlanBuilder().room("C", 0, 0, 6, 1.5).room("A", 0, 1.6, 3, 6.6).room("B", 3.1, 1.6, 6, 6.6)
             .entrance("e", [-0.1, 0.75]).door("d1", [1, 1.4], [1, 1.7]).door("d2", [5, 1.4], [5, 1.7])
             .zone("zc", "CORRIDOR", 0, 0, 6, 1.5))
    for nom, b, lots, gp in (("générateur B : plateau avec lots A / B", plateau(), True, {}),
                             ("générateur B : petites pièces, aucune variante", small, False, {}),
                             ("générateur B : pièce L1 verrouillée", b_lock, False, {"n_min": 1})):
        env, entree = env_de(b, **gp)
        base = base_lots(env) if lots else initial_state(env)
        rp = RedistributionParams()
        out.append({"nom": nom, "type": "generateur", "entree": {**entree, "redecoupage": rp, "etat": depot(base)},
                    "resultat": generate(base, env, rp, W)})

    # formes non rectangulaires (tests/test_redistribution_shapes.py), règles toujours « PASS » (simulées)
    def PASS(_):
        return {"verdict": "PASS", "blocking": [], "unknowns": [], "evaluations": []}
    formes = {"L": Polygon([(0, 0), (12, 0), (12, 5), (5, 5), (5, 12), (0, 12)]),
              "oblique": Polygon([(0, 0), (12, 0), (12, 7), (0, 5)]),
              "tourne": rotate(Polygon([(0, 0), (14, 0), (14, 7), (0, 7)]), 30, origin=(0, 0)),
              "rectangle": box(0, 0, 10, 6)}
    for nom, g in formes.items():
        for op in ([{"op": "split_even", "parts": 2}, {"op": "split_even", "parts": 3}] +
                   ([{"op": "split_space", "line": [[2, 8], [3, 8]]}] if nom == "L" else []) +
                   ([{"op": "split_space", "line": [[5, 1], [5, 2]]}] if nom == "rectangle" else [])):
            st0 = empty_state(0.07 if nom != "rectangle" else 0.1)
            sid = add_space(st0, g, "ROOM", ["R"], True)
            op = {**op, "space_id": sid} if op["op"] == "split_even" else op
            try:
                r = apply_op(st0, op, OpContext(rules=PASS))
                res = {"accepte": True, "crees": r.created, "alertes": r.issues, "etat": r.state}
            except OpError as e:
                res = {"accepte": False, "erreur": erreur(e)}
            detail = f" en {op['parts']} parts" if "parts" in op else f" selon {op['line']}"
            out.append({"nom": f"forme {nom} : {op['op']}{detail}", "type": "forme", "regles": "toujours PASS (simulées)",
                        "entree": {"etat": st0, "operation": op}, "resultat": res})
    return out


def communs_regles_pro(depot: Depot) -> list[dict[str, Any]]:
    """Cas de tests/test_prorules.py (lot A redécoupé : hall + E1..E4), avec le moteur 3B réel."""
    from shapely.affinity import rotate
    from shapely.geometry import Polygon, box

    from app.prorules.evaluate import RuleContext, combine, evaluate
    from app.prorules.registry import effective
    from app.redistribution.evaluate import evaluate as evaluate3b
    from app.redistribution.ops import apply_op
    from app.redistribution.state import add_space, empty_state
    from app.usages.generator import arch_note
    from tests.test_prorules import _win, layout
    from tests.test_redistribution_engine import W, base_with_lots, env_of, plateau
    out: list[dict[str, Any]] = []

    def plan_de(env):
        return {"plan": depot(etat_json(env.plan)), "niveau": env.level, "statut": env.status, "parametres": env.params,
                "gamme": env.tier.label, "survey": env.survey}

    def cas(nom, st, env, settings=None, others=(), ev=None):
        ev = ev if ev is not None else evaluate3b(st, env, W)
        res = evaluate(RuleContext(st, ev, env, list(others)), effective(settings or {}))
        out.append({"nom": nom, "entree": {**plan_de(env), "etat": depot(st), "reglages": settings or {},
                                           "autres_niveaux": [{"elevation_m": o["elevation_m"], "etat": depot(o["state"])}
                                                              for o in others],
                                           "evaluation_3b": depot(ev)},
                    "resultats": res, "synthese": {**combine(ev["status"], res), "architecture": arch_note(res)}})

    st, env, r = layout()
    cas("lot de référence", st, env)
    st2 = copy.deepcopy(st)
    st2["uses"]["L2"] = "WC"
    cas("PRO-001 WC dans l'autre lot", st2, env)
    st3 = copy.deepcopy(st)
    st3["uses"].update({r["E2"]: "BEDROOM", r["E3"]: "BATHROOM"})
    cas("PRO-001 cuisine et bains non adossées", st3, env)
    st4 = copy.deepcopy(st)
    st4["uses"][r["E1"]] = "WC"
    cas("PRO-001 deux pièces humides d'autre nature", st4, env)
    st5 = copy.deepcopy(st)
    st5["uses"] = {r["E1"]: "KITCHEN"}
    cas("PRO-001 données insuffisantes", st5, env)
    cas("PRO-001 paramètre min_shared_m = 6", st, env, {"PRO-001": {"params": {"min_shared_m": 6}}})

    stp = empty_state(0.07)
    a = add_space(stp, box(0, 0, 3, 3), "T", ["R"], True)
    b = add_space(stp, box(3.05, 3.05, 6, 6), "T", ["R"], True)
    stp["uses"] = {a: "KITCHEN", b: "BATHROOM"}
    stp["assignments"] = {a: "A", b: "A"}
    cas("contact par un point n'est pas une adjacence", stp, env_of(plateau()),
        {"PRO-002": {"enabled": False}, **{f"PRO-{n:03d}": {"enabled": False} for n in range(3, 11)}},
        ev={"surfaces": {}, "units": [], "links": [], "entrances": {}, "status": "CONDITIONNEL"})

    near = layout(plateau().c("eu", "SOIL_STACK", {"type": "Point", "coordinates": [6.5, 4]}, {"z_m": None}, category="NETWORK"))
    cas("PRO-002 chute proche", near[0], near[1])
    far = layout(plateau().c("eu", "SOIL_STACK", {"type": "Point", "coordinates": [13, 11]}, {}, category="NETWORK"))
    cas("PRO-002 chute éloignée", far[0], far[1])
    cas("PRO-002 chute éloignée, distance max 15 m", far[0], far[1], {"PRO-002": {"params": {"max_distance_m": 15}}})
    obs = layout(plateau("BEARING").c("eu", "SOIL_STACK", {"type": "Point", "coordinates": [8, 4]}, {}, category="NETWORK"))
    cas("PRO-002 chute derrière un mur porteur", obs[0], obs[1])

    stw, envw, rw = layout(_win(plateau(), "w1", 4, 11.65, 5.2, 11.65))
    only = copy.deepcopy(stw)
    only["uses"] = {rw["E4"]: "LIVING"}
    cas("PRO-003 séjour seul avec fenêtre", only, envw)
    cas("PRO-003 chambre sans fenêtre relevée", stw, envw)
    cas("PRO-003 relevé des fenêtres exhaustif", stw, envw, {"PRO-003": {"params": {"windows_survey_complete": 1}}})
    st_nd, env_nd, _ = layout(_win(plateau(), "w1", 4, 11.65, 5.2, 11.65, dims=False))
    cas("PRO-003 fenêtre sans dimensions", st_nd, env_nd)
    none = copy.deepcopy(stw)
    none["uses"] = {}
    cas("PRO-003 aucun usage", none, envw)

    cas("PRO-004 ratio cible 0,3 / max 0,5", st, env, {"PRO-004": {"params": {"target_ratio": 0.3, "max_ratio": 0.5}}})
    partial = copy.deepcopy(st)
    del partial["uses"]["L2"]
    cas("PRO-004 usages partiels", partial, env, {"PRO-004": {"params": {"target_ratio": 0.3, "max_ratio": 0.5}}})

    big = {"double_bed_w_m": 3, "double_bed_l_m": 3, "single_bed_w_m": 2, "single_bed_l_m": 3, "clearance_m": 1.2}
    cas("PRO-005 lits très grands", st, env, {"PRO-005": {"params": big}})
    nodoor = copy.deepcopy(st)
    nodoor["doors"] = {k: d for k, d in nodoor["doors"].items() if not (7 < d["line"][0][1] < 8)}
    cas("PRO-005 chambre sans porte", nodoor, env)

    shapes = {"rect": box(0, 0, 4, 3), "rot": rotate(box(0, 0, 4, 3), 33),
              "L": Polygon([(0, 0), (4, 0), (4, 2), (2, 2), (2, 4), (0, 4)]),
              "oblique": Polygon([(0, 0), (4, 0), (4, 3.5), (0, 2.5)]), "thin": box(0, 0, 10, 0.8)}
    env_p = env_of(plateau())
    for nom, g in shapes.items():
        s6 = empty_state(0.07)
        k = add_space(s6, g, "T", ["R"], True)
        s6["assignments"] = {k: "A"}
        cas(f"PRO-006 forme {nom}", s6, env_p, {f"PRO-{n:03d}": {"enabled": n == 6} for n in range(1, 11)},
            ev={"surfaces": {}, "units": [], "links": [], "status": "CONDITIONNEL"})

    amb = env_of(plateau("BEARING"), tier="AMBITIEUSE")
    s7 = apply_op(base_with_lots(amb), {"op": "add_door", "line": [[6.8, 5], [7.3, 5]]}, amb.op_context()).state
    cas("PRO-007 ouverture dans un mur porteur", s7, amb)
    cas("PRO-007 pénalité porteur 50", s7, amb, {"PRO-007": {"params": {"penalty_bearing_opening": 50}}})
    unknown = copy.deepcopy(st)
    unknown["removed_walls"] = ["W"]
    cas("PRO-007 mur inconnu supprimé", unknown, env)

    other = {"elevation_m": 3.0, "state": copy.deepcopy(st)}
    cas("PRO-008 autre niveau, alignement non confirmé", st, env, others=[other])
    ok = {"PRO-008": {"params": {"alignment_confirmed": 1}}}
    cas("PRO-008 alignement confirmé", st, env, ok, [other])
    moved = copy.deepcopy(st)
    moved["uses"] = {r["E4"]: "BATHROOM"}
    cas("PRO-008 pièces humides non superposées", st, env, ok, [{"elevation_m": 3.0, "state": moved}])

    bad, env2, r2 = layout(doors="bad")
    cas("PRO-009 mauvaise organisation", bad, env2)
    cas("PRO-009 pénalités nulles", bad, env2, {"PRO-009": {"params": {"penalty_wet": 0, "penalty_bedroom": 0}}})
    inc = copy.deepcopy(bad)
    del inc["uses"][r2["E1"]]
    cas("PRO-009 usage manquant", inc, env2)
    wet = copy.deepcopy(st)
    wet["uses"].update({r["hall"]: "BATHROOM", r["E2"]: "WC"})
    cas("PRO-009 entrée par une pièce humide", wet, env)

    st10, env10, _ = layout(comfort={"T1": 80, "T2": 100, "T3": 120, "T4+": 140})
    cas("PRO-010 seuils de confort élevés", st10, env10)
    nouse = copy.deepcopy(st)
    nouse["uses"] = {}
    cas("PRO-010 sans usages", nouse, env)

    cas("toutes règles désactivées", st, env, {f"PRO-{n:03d}": {"enabled": False} for n in range(1, 11)})
    broken = copy.deepcopy(st)
    broken["doors"] = {}
    cas("lot non relié : blocage technique", broken, env)
    cas("PRO-004 en catégorie BLOQUANTE", st, env, {"PRO-004": {"category": "BLOCKING"}})
    return out


def communs_usages(depot: Depot) -> list[dict[str, Any]]:
    """Cas de tests/test_usages.py : générateur d'affectations d'usages."""
    from app.prorules.registry import effective
    from app.redistribution.evaluate import evaluate as ev3
    from app.redistribution.ops import apply_op
    from app.usages.generator import UsageParams, generate_uses
    from tests.test_prorules import _win, layout
    from tests.test_redistribution_engine import W, plateau
    from tests.test_usages import _stack
    out = []

    def cas(nom, b, settings=None, prm=None, transforme=None):
        st, env, r = layout(b, uses=False)
        if transforme:
            st = transforme(st, env, r)
        ev = ev3(st, env, W)
        prm = prm or UsageParams()
        res = generate_uses(st, ev, env, effective(settings or {}), prm)
        out.append({"nom": nom, "pieces": r, "entree": {
            "plan": depot(etat_json(env.plan)), "niveau": env.level, "statut": env.status, "parametres": env.params,
            "gamme": env.tier.label, "survey": env.survey, "etat": depot(st), "evaluation_3b": depot(ev),
            "reglages": settings or {}, "parametres_usages": prm}, "resultat": res})

    sud = lambda: _stack(_win(plateau(), "w1", 4, 11.65, 5.2, 11.65), 2)  # noqa: E731
    cas("chute au sud", sud())
    cas("chute au nord", _stack(_win(plateau(), "w1", 4, 11.65, 5.2, 11.65), 11.2))
    cas("relevé des fenêtres exhaustif", sud(), {"PRO-003": {"params": {"windows_survey_complete": 1}}})
    cas("typologie T2 imposée au lot A", sud(), prm=UsageParams(lot_typologies={"A": "T2"}))

    def verrous(st, env, r):
        ctx = env.op_context()
        st = apply_op(st, {"op": "set_use", "space_id": r["E4"], "use": "KITCHEN"}, ctx).state
        st = apply_op(st, {"op": "lock_use", "space_id": r["E4"], "locked": True}, ctx).state
        return apply_op(st, {"op": "set_use", "space_id": r["E1"], "use": "BEDROOM", "status": "EXISTING_CONFIRMED"}, ctx).state
    cas("ni chute ni fenêtre", plateau())
    cas("usages verrouillé et confirmé conservés", plateau(), transforme=verrous)

    def sans_portes(st, env, r):
        st = copy.deepcopy(st)
        st["doors"] = {}
        return st
    cas("lot non relié : une affectation ne lève rien", sud(), transforme=sans_portes)
    return out


# ---------------------------------------------------------------------------------------------- écriture

def ecrire(chemin: Path, obj: Any) -> int:
    texte = texte_json(obj)
    chemin.parent.mkdir(parents=True, exist_ok=True)
    with open(chemin, "w", encoding="utf-8", newline="\n") as f:
        f.write(texte)
    return len(texte.encode())


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("profero", type=Path, help="chemin du dépôt Profero Plan (Planning-chantier)")
    ap.add_argument("--sortie", type=Path, default=Path(__file__).resolve().parent,
                    help="dossier tests/division (par défaut : celui du script)")
    args = ap.parse_args()
    repo = args.profero.resolve()
    profero = charger_profero(repo)
    import departage_3a  # modification locale du générateur 3A (décision de François du 09/12/2026)
    departage_3a.appliquer()
    sortie = args.sortie.resolve()
    fixtures_src = repo / "tests" / "fixtures"
    dxfs = sorted(fixtures_src.glob("*.dxf"))
    if not dxfs:
        sys.exit(f"Aucun DXF dans {fixtures_src}")

    import ezdxf
    import ortools
    import shapely
    environnement = {"python": sys.version.split()[0], "shapely": shapely.__version__, "geos": shapely.geos_version_string,
                     "ezdxf": ezdxf.__version__, "ortools": ortools.__version__}
    from app.constraints.rules import RULESET_VERSION
    from app.domain.catalog import CATALOG_VERSION
    from app.generator.model import GENERATOR_VERSION
    from app.importers.classify import CLASSIFIER_VERSION
    from app.prorules.registry import PRO_RULESET_VERSION
    from app.redistribution.generator import GENERATOR_B_VERSION
    from app.usages.generator import GENERATOR_VERSION as USAGES_VERSION
    profero["versions_moteur"] = {"classifieur": CLASSIFIER_VERSION, "catalogue": CATALOG_VERSION,
                                  "regles_contextuelles": RULESET_VERSION, "generateur_3a": GENERATOR_VERSION,
                                  "generateur_3b": GENERATOR_B_VERSION, "regles_pro": PRO_RULESET_VERSION,
                                  "usages": USAGES_VERSION}
    profero_3a = {**profero, "modifications_locales": departage_3a.MENTION}

    dossier_fx = sortie / "fixtures"
    dossier_ref = sortie / "references"
    dossier_com = dossier_ref / "communs"
    for d in (dossier_fx, dossier_ref, dossier_com):
        d.mkdir(parents=True, exist_ok=True)
    for old in list(dossier_fx.glob("*.dxf")) + list(dossier_ref.glob("*.json")) + list(dossier_com.glob("*.json")):
        old.unlink()  # régénération complète : aucun fichier obsolète ne subsiste

    tailles = {}
    for dxf in dxfs:
        shutil.copyfile(dxf, dossier_fx / dxf.name)
        tailles[f"{dxf.stem}.json"] = ecrire(dossier_ref / f"{dxf.stem}.json", reference_dxf(dxf, profero_3a))
        print(f"  {dxf.name} -> references/{dxf.stem}.json")

    entete = {"format": FORMAT, "nature": "exemple issu des tests, données fictives (cas des tests de Profero Plan)",
              "profero_plan": profero}
    for nom, contenu in communs_referentiels().items():
        tailles[f"communs/{nom}.json"] = ecrire(dossier_com / f"{nom}.json", {**entete, **contenu})
    tailles["communs/geometrie-import.json"] = ecrire(dossier_com / "geometrie-import.json",
                                                      {**entete, **communs_geometrie(fixtures_src)})
    for nom, fn in (("generateur-3a", communs_generateur_3a), ("redecoupage-3b", communs_redecoupage_3b),
                    ("regles-pro-cas", communs_regles_pro), ("usages", communs_usages)):
        depot = Depot()
        cas = fn(depot)
        ent = {**entete, "profero_plan": profero_3a} if nom == "generateur-3a" else entete
        tailles[f"communs/{nom}.json"] = ecrire(dossier_com / f"{nom}.json",
                                               {**ent, "cas": cas, "entrees_partagees": depot.items})
    tailles["communs/environnement.json"] = ecrire(dossier_com / "environnement.json", {
        **entete, "environnement": environnement, "decimales": DECIMALES,
        "fixtures": [{"fichier": d.name, "sha256": hashlib.sha256(d.read_bytes()).hexdigest()} for d in dxfs]})
    for k, v in sorted(tailles.items()):
        print(f"  {k:45s} {v / 1024:8.1f} Ko")


if __name__ == "__main__":
    main()
