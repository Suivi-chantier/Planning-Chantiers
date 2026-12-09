# Réponses de référence de l'assistant de Profero Plan (tâche 17), lancées une fois dans le dépôt
# Profero Plan (commit ca7fb8a) : cd services/api && PYTHONPATH=. python generer_references_assistant.py references-assistant.json
"""Réponses de référence de l'assistant Profero Plan (fonctions pures ou isolées) pour la tâche 17."""
import copy, json, sys
from types import SimpleNamespace
from pydantic import ValidationError
from app.assistant import service, tools as T
from app.assistant.tools import ToolCtx, ToolError

out = {}

# A. reduce_history
def txt(t): return {"type": "text", "text": t}
def tu(i, n, a=None): return {"type": "tool_use", "id": i, "name": n, "input": a or {}}
def tr(i, c, err=False): return {"type": "tool_result", "tool_use_id": i, "content": c, **({"is_error": True} if err else {})}
def tour(k, long=False, outils=True, reponse=True):
    q = {"role": "user", "content": [txt(f"[Contexte] question {k}" + (" x" * 600 if long else ""))]}
    ms = [q]
    if outils:
        ms.append({"role": "assistant", "content": [tu(f"t{k}", "get_project_context")]})
        ms.append({"role": "user", "content": [tr(f"t{k}", json.dumps({"data": {"k": k, "bourrage": "y" * 300}}))]})
    if reponse:
        ms.append({"role": "assistant", "content": [txt(f"Réponse {k}" + (" z" * 700 if long else ""))]})
    return ms
cas = []
cas.append(("vide", [], 3, 60000))
cas.append(("un_tour", tour(1), 3, 60000))
cas.append(("cinq_tours", sum([tour(k) for k in range(1, 6)], []), 3, 60000))
cas.append(("cinq_tours_longs", sum([tour(k, long=True) for k in range(1, 6)], []), 3, 60000))
cas.append(("budget_serre", sum([tour(k, long=True) for k in range(1, 7)], []), 2, 4000))
cas.append(("sans_reponse", sum([tour(k, reponse=(k != 2)) for k in range(1, 6)], []), 3, 60000))
cas.append(("un_complet", sum([tour(k) for k in range(1, 5)], []), 1, 60000))
cas.append(("tres_serre", sum([tour(k, long=True) for k in range(1, 5)], []), 1, 10))
out["reduction"] = [{"nom": n, "transcription": t, "tours_complets": f, "max_car": m,
                     "attendu": service.reduce_history(copy.deepcopy(t), f, m)} for n, t, f, m in cas]

# B. précontrôle
def pre(day, lim, rt, rc):
    try:
        service._precheck(SimpleNamespace(**day), lim, rt, rc); return None
    except Exception as e:
        return e.error.message
L = {"daily_calls": 300, "daily_tokens": 600000, "daily_cost": None}
pcs = [
    ({"calls": 0, "tokens": 0, "cost": 0.0}, L, 20000, 0.2),
    ({"calls": 299, "tokens": 0, "cost": 0.0}, L, 20000, 0.2),
    ({"calls": 300, "tokens": 0, "cost": 0.0}, L, 20000, 0.2),
    ({"calls": 10, "tokens": 580000, "cost": 0.0}, L, 20000, 0.2),
    ({"calls": 10, "tokens": 580001, "cost": 0.0}, L, 20000, 0.2),
    ({"calls": 10, "tokens": 0, "cost": 1.8}, {**L, "daily_cost": 2.0}, 20000, 0.2),
    ({"calls": 10, "tokens": 0, "cost": 1.81}, {**L, "daily_cost": 2.0}, 20000, 0.2),
    ({"calls": 10, "tokens": 0, "cost": 1.9}, {**L, "daily_cost": 2.0}, 20000, None),
    ({"calls": 10, "tokens": 0, "cost": 5.0}, {**L, "daily_cost": None}, 20000, 0.2),
    ({"calls": 0, "tokens": 0, "cost": 0.0}, {**L, "daily_calls": 0}, 20000, 0.2),
]
out["precontrole"] = [{"jour": d, "limites": l, "reserve_jetons": rt, "reserve_cout": rc, "attendu": pre(d, l, rt, rc)} for d, l, rt, rc in pcs]

# C. limites
cfg = service.settings()
def lim(row):
    s = SimpleNamespace(get=lambda m, pid: row)
    return service.limits(s, "p", cfg)
out["limites"] = [{"ligne": r and vars(r), "attendu": lim(r)} for r in [
    None, SimpleNamespace(daily_calls=None, daily_tokens=None, daily_cost=None),
    SimpleNamespace(daily_calls=50, daily_tokens=None, daily_cost=1.5), SimpleNamespace(daily_calls=0, daily_tokens=1000, daily_cost=0.0)]]

# D/E. propositions avec un faux contexte
class FauxS:
    def __init__(self, row): self.row = row; self.ajouts = []
    def scalars(self, q): return SimpleNamespace(first=lambda: self.row)
    def add(self, x): self.ajouts.append(x)
    def flush(self): pass
def ctx(row=None, ui=None): return ToolCtx(s=FauxS(row), project_id="p", conversation_id="c", ui=ui or {})
def regle(settings, reset=False, courant=None, version=0):
    row = SimpleNamespace(settings=courant, version=version) if courant is not None else None
    c = ctx(row)
    T._rules = lambda c_: (row.version, T.effective(row.settings)) if row else (0, T.effective({}))
    try:
        a = T.ProposeRules.model_validate({"settings": settings, "reset": reset, "rationale": "motif"})
    except ValidationError as e:
        return {"refus_arguments": True}
    try:
        r = T.propose_rule_settings(c, a)
        act = c.s.ajouts[0]
        return {"preview": r["preview"], "payload": act.payload, "base": act.base, "kind": act.kind}
    except ToolError as e:
        return {"erreur": e.message}
rcs = [
    ({"PRO-001": {"priority": 1}}, False, None, 0),
    ({"PRO-001": {"priority": 1}}, False, {"PRO-001": {"priority": 1}}, 3),
    ({"PRO-002": {"enabled": False, "params": {"max_distance_m": 5}}}, False, {"PRO-001": {"priority": 1}}, 2),
    ({"PRO-002": {"params": {"max_distance_m": 50}}}, False, None, 0),
    ({"PRO-099": {"enabled": False}}, False, None, 0),
    ({"PRO-003": {"category": "BLOCKING", "priority": 4}}, True, {"PRO-001": {"priority": 1}}, 5),
    ({}, True, {"PRO-001": {"priority": 1}}, 5),
    ({"PRO-001": {"params": {"inconnu": 1}}}, False, None, 0),
]
out["regles"] = [{"settings": s, "reset": r, "courant": c, "version": v, "attendu": regle(s, r, c, v)} for s, r, c, v in rcs]

T.scoped_get = lambda s, model, pid, lid, what: SimpleNamespace(id=lid, label="R+1") if lid == "n1" else (_ for _ in ()).throw(ToolError(f"{what} introuvable"))
def gen(args, ui):
    c = ctx(None, ui)
    try:
        a = T.ProposeGeneration.model_validate(args)
    except ValidationError:
        return {"refus_arguments": True}
    if a.kind != "grouping":
        return {"hors_perimetre": True}
    try:
        r = T.propose_generation(c, a)
        act = c.s.ajouts[0]
        return {"preview": r["preview"], "payload": act.payload, "base": act.base, "kind": act.kind}
    except ToolError as e:
        return {"erreur": e.message}
gcs = [
    ({"kind": "grouping", "typologies": ["T2"], "rationale": "Recherche orientée"}, {"level_id": "n1"}),
    ({"kind": "grouping", "n_units": 4}, {"level_id": "n1"}),
    ({"kind": "grouping", "level_id": "n1", "typologies": ["T1", "T3"], "n_units": 2}, {}),
    ({"kind": "grouping"}, {}),
    ({"kind": "grouping", "n_units": 0}, {"level_id": "n1"}),
    ({"kind": "grouping", "n_units": 31}, {"level_id": "n1"}),
    ({"kind": "grouping", "typologies": ["T5"]}, {"level_id": "n1"}),
    ({"kind": "grouping", "inconnu": 1}, {"level_id": "n1"}),
    ({"kind": "grouping", "rationale": "x" * 601}, {"level_id": "n1"}),
    ({"kind": "usages"}, {"level_id": "n1"}),
]
out["generation"] = [{"arguments": a, "ui": u, "attendu": gen(a, u)} for a, u in gcs]

# F. validation des arguments (acceptés / refusés)
vcs = [
    ("get_project_context", {}), ("get_project_context", {"x": 1}), ("get_constraints", {}), ("get_constraints", {"level_id": "n1"}),
    ("get_constraints", {"level_id": 3}), ("get_constraints", {"level": "n1"}), ("list_scenarios_and_variants", {"level_id": None}),
    ("get_variant", {"variant_id": "v1"}), ("get_variant", {"variant_id": ["v1"]}), ("get_rules", {}),
    ("get_missing_data", {"level_id": "n1", "variant_id": None}), ("get_survey", {}),
    ("propose_rule_settings", {"settings": {"PRO-001": {"priority": 11}}}), ("propose_rule_settings", {"settings": {"PRO-001": {"enabled": "oui"}}}),
    ("propose_rule_settings", {"settings": {"PRO-001": {"category": "AUTRE"}}}), ("propose_rule_settings", {"settings": {"PRO-001": {"params": {"min_shared_m": "1"}}}}),
    ("propose_rule_settings", {"reset": True}), ("propose_rule_settings", {"rationale": 5}),
    ("propose_generation", {}), ("propose_generation", {"kind": "grouping", "typologies": []}),
]
def valide(n, a):
    try:
        T.TOOLS[n].args.model_validate(a); return True
    except ValidationError:
        return False
out["arguments"] = [{"outil": n, "arguments": a, "accepte": valide(n, a)} for n, a in vcs]
out["outils_origine"] = {n: t.kind for n, t in T.TOOLS.items()}
out["limites_defaut"] = {"daily_calls_per_project": cfg.daily_calls_per_project, "daily_tokens_per_project": cfg.daily_tokens_per_project,
                         "daily_cost_per_project": cfg.daily_cost_per_project, "max_tool_rounds": cfg.max_tool_rounds,
                         "max_message_chars": cfg.max_message_chars, "max_turns_per_conversation": cfg.max_turns_per_conversation,
                         "history_full_turns": cfg.history_full_turns, "history_max_chars": cfg.history_max_chars,
                         "max_tool_result_chars": cfg.max_tool_result_chars}
from app.assistant.instructions import SYSTEM_VERSION, SYSTEM
out["systeme"] = {"version": SYSTEM_VERSION, "texte": SYSTEM}
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, indent=1, default=str)
print("ok", {k: len(v) if isinstance(v, list) else "-" for k, v in out.items()})
