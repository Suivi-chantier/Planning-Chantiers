"""Modification locale de Profero Plan : règle de départage du générateur 3A (décision de François du 09/12/2026).

Pourquoi : dans Profero Plan, `search.solve` demande à CP-SAT jusqu'à 5 solutions par nombre de lots. Quand un
groupe de solutions à égalité d'objectif est coupé par cette limite, celles qui sont gardées dépendent de la
recherche interne de CP-SAT (graine, nombre de fils, ordre des candidats) : 13 lancements de référence sur 43
changeaient selon la graine (étude de la tâche 12, résumée dans tests/division/README.md). Un moteur réécrit
ne peut pas reproduire ce hasard.

Règle retenue (« meilleur score parmi les ex aequo ») :
- pour chaque nombre de lots, toutes les solutions strictement meilleures (objectif CP-SAT inchangé) sont
  gardées ; dans le groupe à égalité à la frontière, on garde celles que le classement final mettrait devant :
  sans point bloquant d'abord, puis score le plus haut, puis moins de réserves, puis empreinte croissante ;
- pour un même ensemble de lots, à égalité d'objectif entre plusieurs choix de pièces converties en
  circulation, on prend la plus petite liste triée.

Ce module est une COPIE modifiée de `app.generator.engine.run` et `app.generator.search.solve` (Profero Plan,
commit ca7fb8a) : il remplace ces deux fonctions EN MÉMOIRE au lancement du script de références. Le dépôt
Profero Plan n'est pas modifié. Tout le reste (préparation, candidats, construction et classement des
scénarios) est le code d'origine.
"""

from typing import Any

MENTION = "règle de départage (décision de François du 09/12/2026) : tests/division/departage_3a.py"


def solve_departage(inp, params, cands, auto, n, limit, conn_penalty, classer) -> tuple[list[dict[str, Any]], bool]:
    """Jusqu'à `limit` ensembles de lots distincts pour exactement n lots, groupes d'égalité départagés par `classer`."""
    from ortools.sat.python import cp_model

    if not cands or n > len(cands):
        return [], True

    def modele():
        m = cp_model.CpModel()
        y = [m.NewBoolVar(f"y{i}") for i in range(len(cands))]
        a = {r: m.NewBoolVar(f"a_{r[:8]}") for r in auto}
        by_room: dict[str, list[int]] = {}
        for i, c in enumerate(cands):
            for r in c.rooms:
                by_room.setdefault(r, []).append(i)
        for r in sorted(set(by_room) | set(a)):
            m.Add(sum(y[i] for i in by_room.get(r, [])) + (a.get(r, 0)) <= 1)
        serves: dict[str, list[int]] = {r: [] for r in a}
        for i, c in enumerate(cands):
            if not c.direct and not c.via_designated:
                vs = [a[r] for r in c.via_auto if r in a]
                m.Add(y[i] <= sum(vs))
            for r in c.via_auto:
                if r in serves:
                    serves[r].append(i)
        for r, ids in serves.items():
            m.Add(a[r] <= sum(y[i] for i in ids))
        m.Add(sum(y) == n)
        obj = sum([y[i] * (round(c.area * 100) - sum(conn_penalty.get(k, 500) for k in c.planned))
                   for i, c in enumerate(cands)] + [a[r] * -(300 + round(inp.rooms[r].area_m2 * 10)) for r in a])
        for cut in coupes:
            m.Add(sum(y[i] for i in cut) <= n - 1)
        return m, y, a, obj

    coupes: list[tuple[int, ...]] = []
    retenus: list[dict[str, Any]] = []
    exhaustive = True
    while len(retenus) < limit:
        m, y, a, obj = modele()
        m.Maximize(obj)
        s = cp_model.CpSolver()
        s.parameters.num_search_workers = 1
        s.parameters.random_seed = params.seed
        s.parameters.max_deterministic_time = params.time_limit_s
        st = s.Solve(m)
        if st == cp_model.INFEASIBLE:
            break
        if st != cp_model.OPTIMAL:
            exhaustive = False
            break
        v = round(s.ObjectiveValue())
        # toutes les solutions de même valeur (groupe d'égalité)
        m2, y2, a2, obj2 = modele()
        m2.Add(obj2 == v)
        cles = sorted(a2)

        class Cb(cp_model.CpSolverSolutionCallback):
            def __init__(self):
                super().__init__()
                self.groupe: dict[tuple[int, ...], list[str]] = {}

            def on_solution_callback(self):
                ys = tuple(i for i in range(len(y2)) if self.Value(y2[i]))
                As = [r for r in cles if self.Value(a2[r])]
                if ys not in self.groupe or As < self.groupe[ys]:
                    self.groupe[ys] = As
        s2 = cp_model.CpSolver()
        s2.parameters.enumerate_all_solutions = True
        s2.parameters.num_search_workers = 1
        cb = Cb()
        st2 = s2.Solve(m2, cb)
        if st2 != cp_model.OPTIMAL:
            exhaustive = False
        groupe = [{"units": [cands[i] for i in ys], "auto_common": As, "_ys": ys} for ys, As in cb.groupe.items()]
        reste = limit - len(retenus)
        if len(groupe) > reste:
            groupe = sorted(groupe, key=classer)[:reste]
        else:
            groupe = sorted(groupe, key=lambda g: g["_ys"])
        retenus += groupe
        coupes += list(cb.groupe)
        if st2 != cp_model.OPTIMAL:
            break
    return [{"units": g["units"], "auto_common": g["auto_common"]} for g in retenus], exhaustive


def run_departage(st, level, status, params, tier, weights):
    """Copie de app.generator.engine.run : seul l'appel à solve change (départage par le classement final)."""
    from app.generator import engine as E
    from app.generator.model import GenerationRun
    from app.generator.preparation import prepare
    from app.generator.search import candidates

    inp = prepare(st, level, status, params, tier)
    if inp.report["blockers"]:
        return GenerationRun(params=params, level=level, status="REFUSED", exhaustive=True, scenarios=[],
                             diagnostics={"reasons": [b["message"] for b in inp.report["blockers"]]},
                             preparation=inp.report)
    cands, auto, diag, capped = candidates(inp, params)
    conn_penalty = {i: {"FAIL": 10**6, "CONDITIONAL": 1500, "UNKNOWN": 2000}.get(c.rule_verdict or "", 800)
                    for i, c in enumerate(inp.connections) if c.kind == "PLANNED"}

    def classer(sol):
        fp = E.fingerprint(sol["units"], sol["auto_common"])
        sc = E._build(inp, st, params, tier, weights, fp, sol)
        return (bool(sc.blocking), -sc.score.total, len(sc.reserves), fp)

    assignable = diag["assignable_rooms"]
    ns = [params.n_units] if params.n_units else list(range(params.n_min, min(params.n_max, max(assignable, 1)) + 1))
    exhaustive = not capped
    pool: dict[str, dict[str, Any]] = {}
    per_n: dict[int, int] = {}
    for n in ns:
        sols, ex = solve_departage(inp, params, cands, auto, n, params.max_scenarios, conn_penalty, classer)
        exhaustive &= ex
        per_n[n] = len(sols)
        for s in sols:
            pool.setdefault(E.fingerprint(s["units"], s["auto_common"]), s)

    built, rejected = [], []
    for fp, s in sorted(pool.items()):
        sc = E._build(inp, st, params, tier, weights, fp, s)
        (rejected if sc.blocking else built).append(sc)
    built.sort(key=lambda x: (-x.score.total, len(x.reserves), x.fingerprint))
    if not params.n_units:
        firsts = {}
        for sc in built:
            firsts.setdefault(sc.n_units, sc)
        lead = sorted(firsts.values(), key=lambda x: (-x.score.total, len(x.reserves), x.fingerprint))
        built = lead + [sc for sc in built if sc not in lead]
    built = built[: params.max_scenarios]
    for i, sc in enumerate(built, start=1):
        sc.rank, sc.label = i, f"Scénario {i}"

    diag.update(solutions_per_n=per_n, explored_n=ns, scenarios_found=len(pool),
                scenarios_rejected_blocking=[{"fingerprint": r.fingerprint, "blocking": [b.message for b in r.blocking]}
                                             for r in rejected])
    if not built:
        diag["reasons"] = E._why_none(inp, diag, params)
    return GenerationRun(params=params, level=level, status="COMPLETED" if built else "NO_SOLUTION",
                         exhaustive=exhaustive, scenarios=built, diagnostics=diag, preparation=inp.report)


def appliquer() -> None:
    """Remplace engine.run en mémoire (appelé après l'ajout de Profero Plan au chemin d'import)."""
    import app.generator.engine as engine
    engine.run = run_departage
