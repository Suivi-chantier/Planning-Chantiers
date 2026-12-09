#!/usr/bin/env python3
"""Cas supplémentaires du générateur 3A (tâche 12) : plans en grille tirés au hasard (graine fixe), calculés par
le vrai Profero Plan AVEC la règle de départage décidée par François le 09/12/2026 (tests/division/departage_3a.py).

But : vérifier le solveur exact JavaScript bien au-delà des cas des tests (égalités nombreuses, circulations
converties, passages projetés, pièces conservées, gammes, nombre de lots exact ou exploration automatique).
Exemple issu des tests, données fictives (plans inventés).

    <venv>/bin/python tests/division/generateur/generer_cas_aleatoires.py /chemin/Planning-chantier
"""
import json
import random
import sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parent))
sys.dont_write_bytecode = True
import generer_references as gr  # noqa: E402

N_CAS = 120


def plan_aleatoire(rng):
    from tests.gen_fixtures import PlanBuilder
    b = PlanBuilder()
    cols, rows = rng.randint(2, 4), rng.randint(1, 3)
    ws = [rng.choice([3, 4, 5, 6]) for _ in range(cols)]
    hs = [rng.choice([3, 4, 5]) for _ in range(rows)]
    xs, x = [], 0.0
    for w in ws:
        xs.append((x, x + w))
        x += w + 0.2
    ys, y = [], 0.0
    for h in hs:
        ys.append((y, y + h))
        y += h + 0.2
    nom = lambda i, j: f"P{j}{i}"
    for j, (y0, y1) in enumerate(ys):
        for i, (x0, x1) in enumerate(xs):
            b.room(nom(i, j), x0, y0, x1, y1, confirmed=rng.random() > 0.1)
    k = 0

    def porte(a, bb, wall_rect):
        nonlocal k
        k += 1
        t = rng.random()
        if t < 0.75:
            b.door(f"d{k:02d}", a, bb)
        elif t < 0.93:
            st = rng.choice([None, "BEARING", "NON_BEARING"])
            b.wall(f"w{k:02d}", *wall_rect, status=st, locked=rng.random() < 0.15)
            b.door(f"d{k:02d}", a, bb, existence="PLANNED")
        else:
            b.door(f"d{k:02d}", a, bb, confirmation="PROPOSED")
    for j, (y0, y1) in enumerate(ys):
        for i, (x0, x1) in enumerate(xs):
            if i + 1 < len(xs) and rng.random() < 0.65:
                ym = (y0 + y1) / 2
                porte([x1 - 0.1, ym], [x1 + 0.3, ym], (x1, y0, x1 + 0.2, y1))
            if j + 1 < len(ys) and rng.random() < 0.5:
                xm = (x0 + x1) / 2
                porte([xm, y1 - 0.1], [xm, y1 + 0.3], (x0, y1, x1, y1 + 0.2))
            if j == 0 and rng.random() < 0.6:
                b.entrance(f"e{i}{j}", [(x0 + x1) / 2, -0.1])
    if rng.random() < 0.35:
        i, j = rng.randrange(cols), rng.randrange(rows)
        (x0, x1), (y0, y1) = xs[i], ys[j]
        b.zone("zc", rng.choice(["CORRIDOR", "LANDING"]), x0, y0, x1, y1)
    if rng.random() < 0.15:
        i, j = rng.randrange(cols), rng.randrange(rows)
        (x0, x1), (y0, y1) = xs[i], ys[j]
        b.zone("zf", "FORBIDDEN_ZONE", x0 + 0.5, y0 + 0.5, x0 + 1, y0 + 1, category="GEOMETRY")
    if rng.random() < 0.4:
        b.c("stack", "SOIL_STACK", {"type": "Point", "coordinates": [rng.uniform(0, x), 0.5]}, {"kind": "EU_EV", "z_m": None},
            category="NETWORK")
    if rng.random() < 0.4:
        for i, (x0, x1) in enumerate(xs):
            if rng.random() < 0.6:
                b.c(f"win{i}", "WINDOW", {"type": "LineString", "coordinates": [[x0 + 0.5, ys[-1][1] + 0.1], [x0 + 1.5, ys[-1][1] + 0.1]]},
                    category="ENVELOPE")
    rooms = sorted(b.st.objects[k2]["layer"][7:] for k2 in b.st.objects if b.st.objects[k2]["element_type"] == "ROOM")
    return b, rooms


def main():
    repo = Path(sys.argv[1]).resolve()
    profero = gr.charger_profero(repo)
    import departage_3a
    departage_3a.appliquer()
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams
    from tests.test_generator_engine import LV
    cfg = default_config()
    rng = random.Random(20261209)
    depot = gr.Depot()
    cas = []
    for n in range(N_CAS):
        b, rooms = plan_aleatoire(rng)
        b.st.objects = json.loads(json.dumps(gr.norm(b.st.objects)))
        b.st.constraints = json.loads(json.dumps(gr.norm(b.st.constraints)))
        p = {"tier": rng.choice(["ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"]), "comfort": {"T1": rng.choice([14, 18])},
             "allow_auto_circulation": rng.random() < 0.8, "max_scenarios": rng.randint(1, 5), "seed": rng.randint(0, 9)}
        if rng.random() < 0.6:
            p["n_units"] = rng.randint(1, 3)
        if rng.random() < 0.15:
            p["preserve"] = [rng.choice(rooms)]
        if rng.random() < 0.2:
            p["max_rooms_per_unit"] = rng.randint(1, 4)
        lv = LV.model_copy(update={"ceiling_height_m": rng.choice([None, 2.5, 2.0])})
        status = {"available_for_generator": True, "technically_validated": rng.random() < 0.3}
        params = GenerationParams(**p)
        w = gr.poids_par_defaut()
        r = run(b.st, lv, status, params, getattr(cfg, params.tier), w)
        cas.append({"nom": f"aléatoire {n + 1:03d}", "entree": {"plan": depot(gr.etat_json(b.st)), "niveau": lv, "statut": status,
                                                              "parametres": params, "poids": w}, "resultat": r})
    profero["modifications_locales"] = departage_3a.MENTION
    gr.ecrire(ICI / "cas-aleatoires.json", {
        "format": gr.FORMAT, "nature": "exemple issu des tests, données fictives (plans en grille tirés au hasard, graine 20261209)",
        "profero_plan": profero, "cas": cas, "entrees_partagees": depot.items})
    print(f"{len(cas)} cas ; statuts :", {s: sum(1 for c in cas if c['resultat'].status == s) for s in ("COMPLETED", "NO_SOLUTION", "REFUSED")})


if __name__ == "__main__":
    main()
