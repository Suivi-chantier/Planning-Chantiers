// Reconstruction géométrique à partir d'entités élémentaires (LINE, POINT, CIRCLE), pour les
// relevés (ex. iMapper) qui exportent leurs contours en segments isolés (module pur).
// Réécriture de `importers/reconstruct.py` de Profero Plan, sans règle propre à un fichier :
//
// 1. Marqueurs : une croix (2 segments courts, perpendiculaires, de même longueur, même milieu)
//    est un marqueur de point ; avec un cercle centré, une station. Agrégés par calque.
// 2. Contours : extrémités accrochées à 1 mm ; une composante dont tous les sommets sont de
//    degré 2 forme un cycle -> polygone. Une chaîne ouverte est SIGNALÉE, jamais fermée.
// 3. Murs par paires de lignes parallèles (reconstructionMurs.mjs) : PROPOSITIONS.
// 4. Plans : regroupement spatial des objets architecturaux (écart > 1 m).

import { ArbreSTR, boite, intersecte, intersection, aire, unionMultiple, polygoniser, lignesDe, polygonesDe, construirePolygone, pointInterieur } from "../geometrie/geometrie.mjs";
import { arrondiPair, dist, mediane, ordreEnsemblePython, compareListes, compareChaines } from "./python.mjs";

export const SNAP_TOLERANCE_M = 0.001;
export const DEGENERATE_M = 1e-6;
export const MARKER_MAX_M = 0.1;
export const MARKER_KEY_M = 1e-4;
export const PLAN_GAP_M = 1.0;

export const longueurLigne = (ln) => dist(ln.a, ln.b);

/** Clé de grille à 0,1 mm (round de Python, au pair). */
export const cle = (p) => `${arrondiPair(p[0] / MARKER_KEY_M)},${arrondiPair(p[1] / MARKER_KEY_M)}`;

/** Erreur de build_polygon au format ApiError de Profero Plan. */
export const erreurApi = (r) => ({ code: r.code, message: r.message, field: r.champ, recoverable: true, geometry_refs: null });

// ── marqueurs ───────────────────────────────────────────────────────────────────────────
/** Renvoie { objets, lignes, points, cercles, absorbes } (detect_markers). */
export function detecterMarqueurs(lignes, points, cercles) {
  const parMilieu = new Map();
  for (const ln of lignes) {
    const l = longueurLigne(ln);
    if (DEGENERATE_M < l && l <= MARKER_MAX_M) {
      const mid = [(ln.a[0] + ln.b[0]) / 2, (ln.a[1] + ln.b[1]) / 2];
      const k = JSON.stringify([ln.layer, cle(mid)]);
      if (!parMilieu.has(k)) parMilieu.set(k, { layer: ln.layer, groupe: [] });
      parMilieu.get(k).groupe.push(ln);
    }
  }
  const utilises = new Set();
  const centres = new Map();
  for (const { layer, groupe } of parMilieu.values()) {
    const libres = [...groupe];
    while (libres.length >= 2) {
      const l1 = libres.shift();
      const v1 = [l1.b[0] - l1.a[0], l1.b[1] - l1.a[1]];
      let trouve = null;
      for (const l2 of libres) {
        const v2 = [l2.b[0] - l2.a[0], l2.b[1] - l2.a[1]];
        const cos = Math.abs(v1[0] * v2[0] + v1[1] * v2[1]) / (longueurLigne(l1) * longueurLigne(l2));
        if (cos <= 0.02 && Math.abs(longueurLigne(l1) - longueurLigne(l2)) <= 1e-4) { trouve = l2; break; }
      }
      if (trouve === null) continue;
      libres.splice(libres.indexOf(trouve), 1);
      const mid = [(l1.a[0] + l1.b[0]) / 2, (l1.a[1] + l1.b[1]) / 2];
      if (!centres.has(layer)) centres.set(layer, []);
      centres.get(layer).push([mid, longueurLigne(l1)]);
      utilises.add(l1); utilises.add(trouve);
    }
  }
  const clesCentres = new Set();
  for (const [layer, cs] of centres) for (const [c] of cs) clesCentres.add(JSON.stringify([layer, cle(c)]));
  const ptsAbs = new Map(), cercAbs = new Map();
  const incr = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const resteP = [], resteC = [];
  for (const p of points) {
    if (clesCentres.has(JSON.stringify([p.layer, cle(p.p)]))) incr(ptsAbs, p.layer);
    else resteP.push(p);
  }
  for (const c of cercles) {
    if (clesCentres.has(JSON.stringify([c.layer, cle(c.c)]))) incr(cercAbs, c.layer);
    else resteC.push(c);
  }
  const objets = [];
  const absorbes = {};
  for (const layer of [...centres.keys()].sort(compareChaines)) {
    const cs = centres.get(layer);
    const role = cercAbs.get(layer) ? "SCAN_STATION" : "SURVEY_POINTS";
    const coords = cs.map(([c]) => [c[0], c[1]]).sort(compareListes);
    const comptes = { LINE: 2 * cs.length, POINT: ptsAbs.get(layer) || 0, CIRCLE: cercAbs.get(layer) || 0 };
    absorbes[layer] = comptes;
    objets.push({
      layer, role,
      geometry: { type: "MultiPoint", coordinates: coords },
      properties: {
        role, marker_count: cs.length, marker_size_m: mediane(cs.map(([, s]) => s)), absorbed_entities: { ...comptes },
        note: "Marqueurs de relevé reconnus par motif géométrique (croix) ; non architecturaux.",
      },
    });
  }
  return { objets, lignes: lignes.filter((ln) => !utilises.has(ln)), points: resteP, cercles: resteC, absorbes };
}

// ── contours ────────────────────────────────────────────────────────────────────────────
class Accrocheur {
  constructor(tol) { this.tol = tol; this.grille = new Map(); this.noeuds = []; this.accroches = 0; }
  noeud(p) {
    const gx = Math.floor(p[0] / this.tol), gy = Math.floor(p[1] / this.tol);
    let meilleur = null, bd = this.tol;
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        for (const n of this.grille.get(`${gx + dx},${gy + dy}`) || []) {
          const d = dist(this.noeuds[n], p);
          if (d <= bd) { meilleur = n; bd = d; }
        }
      }
    }
    if (meilleur !== null) {
      if (bd > 0) this.accroches += 1;
      return meilleur;
    }
    this.noeuds.push(p);
    const k = `${gx},${gy}`;
    if (!this.grille.has(k)) this.grille.set(k, []);
    this.grille.get(k).push(this.noeuds.length - 1);
    return this.noeuds.length - 1;
  }
}

/** Pour UN calque : cycles fermés -> polygones ; le reste est conservé tel quel. */
export function reconstruireContours(lignes, tol = SNAP_TOLERANCE_M) {
  const sn = new Accrocheur(tol);
  const aretes = [], degenerees = [];
  for (const ln of lignes) {
    if (longueurLigne(ln) <= DEGENERATE_M) { degenerees.push(ln); continue; }
    const u = sn.noeud(ln.a), v = sn.noeud(ln.b);
    if (u === v) { degenerees.push(ln); continue; }
    aretes.push([u, v, ln]);
  }
  const parent = sn.noeuds.map((_, i) => i);
  const racine = (x) => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const degre = new Map();
  for (const [u, v] of aretes) {
    degre.set(u, (degre.get(u) || 0) + 1);
    degre.set(v, (degre.get(v) || 0) + 1);
    parent[racine(u)] = racine(v);
  }
  const comps = new Map();
  for (const e of aretes) {
    const r = racine(e[0]);
    if (!comps.has(r)) comps.set(r, []);
    comps.get(r).push(e);
  }
  const polygones = [], gardees = [], incompletes = [], invalides = [];
  for (const comp of comps.values()) {
    const noeuds = ordreEnsemblePython(comp.flatMap(([u, v]) => [u, v]));
    const degs = noeuds.map((n) => degre.get(n) || 0);
    if (degs.every((d) => d === 2) && comp.length >= 3) {
      const adj = new Map();
      for (const [u, v, ln] of comp) {
        if (!adj.has(u)) adj.set(u, []);
        if (!adj.has(v)) adj.set(v, []);
        adj.get(u).push([v, ln]);
        adj.get(v).push([u, ln]);
      }
      const depart = comp[0][0];
      const anneau = [sn.noeuds[depart]], poignees = [];
      let cur = depart;
      const vus = new Set();
      for (;;) {
        const pas = (adj.get(cur) || []).find(([, ln]) => !vus.has(ln));
        if (!pas) break;
        vus.add(pas[1]);
        poignees.push(pas[1].handle);
        cur = pas[0];
        anneau.push(sn.noeuds[cur]);
        if (cur === depart) break;
      }
      const r = construirePolygone(anneau);
      if (r.ok) {
        polygones.push({
          ring: anneau, handles: poignees, segment_count: comp.length, props: comp[0][2].props,
          lines: comp.map(([u, v, ln]) => ({ a: sn.noeuds[u], b: sn.noeuds[v], layer: ln.layer, handle: ln.handle, props: ln.props })),
        });
      } else {
        invalides.push({ handles: poignees, error: erreurApi(r) });
        gardees.push(...comp.map(([, , ln]) => ln));
      }
    } else {
      for (const [u, v, ln] of comp) {
        const a = sn.noeuds[u], b = sn.noeuds[v];
        const meme = a[0] === ln.a[0] && a[1] === ln.a[1] && b[0] === ln.b[0] && b[1] === ln.b[1];
        gardees.push({ a, b, layer: ln.layer, handle: ln.handle, props: meme ? ln.props : { ...ln.props, snapped: true } });
      }
      if (degs.every((d) => d <= 2)) {
        const bouts = noeuds.filter((n) => degre.get(n) === 1).map((n) => sn.noeuds[n]);
        incompletes.push({
          open_ends_m: bouts.map((p) => [p[0], p[1]]),
          gap_m: bouts.length === 2 ? dist(bouts[0], bouts[1]) : null,
          segment_count: comp.length,
          handles: comp.map(([, , ln]) => ln.handle),
        });
      }
    }
  }
  return { polygones, gardees, degenerees, incompletes, invalides, accroches: sn.accroches };
}

// ── plans ───────────────────────────────────────────────────────────────────────────────
function boiteGeometrie(g) {
  const xs = [], ys = [];
  const parcourir = (c) => {
    if (Array.isArray(c) && c.length === 2 && c.every((v) => typeof v === "number")) { xs.push(c[0]); ys.push(c[1]); }
    else if (Array.isArray(c)) for (const x of c) parcourir(x);
  };
  parcourir(g.coordinates);
  return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
}

/**
 * items : [{ geometry, role, layer }] -> { etiquettes, plans } (group_plans). Les objets
 * architecturaux forment les plans ; les marqueurs sont rattachés au plan qu'ils recouvrent
 * le plus, sinon laissés non rattachés.
 */
export function regrouperPlans(items) {
  const boites = items.map((it) => boiteGeometrie(it.geometry));
  const arch = items.map((_, i) => i).filter((i) => !["SURVEY_POINTS", "SCAN_STATION"].includes(items[i].role) && boites[i] !== null);
  const parent = new Map(arch.map((i) => [i, i]));
  const racine = (x) => {
    while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); }
    return x;
  };
  const g = PLAN_GAP_M / 2;
  const formes = arch.map((i) => boite(boites[i][0] - g, boites[i][1] - g, boites[i][2] + g, boites[i][3] + g));
  if (formes.length) {
    const arbre = new ArbreSTR(formes);
    formes.forEach((s, a) => {
      for (const b of arbre.requete(s)) if (b !== a && intersecte(s, formes[b])) parent.set(racine(arch[a]), racine(arch[b]));
    });
  }
  const comps = new Map();
  for (const i of arch) {
    const r = racine(i);
    if (!comps.has(r)) comps.set(r, []);
    comps.get(r).push(i);
  }
  const cleTri = (m) => [Math.min(...m.map((i) => boites[i][0])), Math.min(...m.map((i) => boites[i][1]))];
  const ordonnes = [...comps.values()].sort((u, v) => compareListes(cleTri(u), cleTri(v)));
  const etiquettes = items.map(() => null);
  const plans = [];
  ordonnes.forEach((membres, n) => {
    const label = `G${n + 1}`;
    const b = [Math.min(...membres.map((i) => boites[i][0])), Math.min(...membres.map((i) => boites[i][1])),
      Math.max(...membres.map((i) => boites[i][2])), Math.max(...membres.map((i) => boites[i][3]))];
    for (const i of membres) etiquettes[i] = label;
    plans.push({ label, bbox: b, layers: [...new Set(membres.map((i) => items[i].layer))].sort(compareChaines) });
  });
  const boitesPlans = plans.map((p) => boite(...p.bbox));
  items.forEach((it, i) => {
    if (etiquettes[i] !== null || boites[i] === null) return;
    const bx = boites[i];
    const mb = boite(bx[0] - 1e-6, bx[1] - 1e-6, bx[2] + 1e-6, bx[3] + 1e-6);
    let best = [0.0, null];
    boitesPlans.forEach((pb, k) => {
      const t = [aire(intersection(pb, mb)), plans[k].label];
      if (k === 0 || t[0] > best[0] || (t[0] === best[0] && t[1] > best[1])) best = t;
    });
    etiquettes[i] = best[0] > 0 ? best[1] : null;
  });
  return { etiquettes, plans };
}

/** Polygone validé : { geometry, surface, label } ou erreur (polygon_props). */
export function proprietesPolygone(anneau) {
  const r = construirePolygone(anneau);
  if (!r.ok) return { ok: false, erreur: erreurApi(r) };
  const rp = pointInterieur(r.polygone);
  return { ok: true, geometry: { type: "Polygon", coordinates: [r.polygone.coordinates[0].map((c) => [c[0], c[1]])] }, surface: r.surface_m2, label: [rp[0], rp[1]] };
}

/**
 * Contour extérieur formé par des segments (faces de murs) : plus grand polygone fermé
 * obtenu par polygonisation, SANS fermer de lacune ; null si aucun contour fermé.
 */
export function contourExterieur(segments) {
  const lignes = segments.filter((c) => c.length >= 2).map((c) => ({ type: "LineString", coordinates: c }));
  if (!lignes.length) return null;
  const faces = polygoniser(lignesDe(unionMultiple(lignes)));
  if (!faces.length) return null;
  const union = unionMultiple(faces);
  let meilleur = null, sMax = -Infinity;
  for (const p of polygonesDe(union)) {
    const ext = { type: "Polygon", coordinates: [p[0]] };
    const s = aire(ext);
    if (s > sMax) { sMax = s; meilleur = ext; }
  }
  return meilleur;
}
