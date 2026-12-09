// GÉOMÉTRIE LOCALE PROVISOIRE du référentiel de règles (tâche 8 du projet « Division de bâtiments »).
//
// À REMPLACER par le module partagé de géométrie (tâche 2, src/Division/geometrie/) dès qu'il existe.
// Ces fonctions reproduisent, pour les seuls besoins du moteur de règles et des règles PRO, les
// opérations de Shapely/GEOS utilisées par Profero Plan : distance, intersection, contact (touches),
// contenance, enveloppe convexe, rectangle englobant minimal, point le plus proche, cercle approché.
// Suite : geomConstructions.mjs (enveloppes, cercles, rotations).
// Elles travaillent sur des géométries GeoJSON (Point, MultiPoint, LineString, Polygon, MultiPolygon),
// en mètres. Module pur, sans dépendance.

// ------------------------------------------------------------------ lecture des géométries

function fermer(ring) {
  const r = ring.map((p) => [p[0], p[1]]);
  const a = r[0];
  const b = r[r.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) r.push([a[0], a[1]]);
  return r;
}

/** Polygone GeoJSON à partir d'un anneau (fermé automatiquement, comme Polygon(...) de Shapely). */
export function polygone(ring) {
  return { type: "Polygon", coordinates: [fermer(ring)] };
}

/** Décompose une géométrie en points, lignes et polygones (anneaux fermés). */
export function parties(g) {
  const out = { pts: [], lignes: [], polys: [] };
  if (!g) return out;
  switch (g.type) {
    case "Point":
      out.pts.push(g.coordinates);
      break;
    case "MultiPoint":
      out.pts.push(...g.coordinates);
      break;
    case "LineString":
      out.lignes.push(g.coordinates);
      break;
    case "MultiLineString":
      out.lignes.push(...g.coordinates);
      break;
    case "Polygon":
      out.polys.push(g.coordinates.map(fermer));
      break;
    case "MultiPolygon":
      for (const p of g.coordinates) out.polys.push(p.map(fermer));
      break;
    case "GeometryCollection":
      for (const x of g.geometries) {
        const q = parties(x);
        out.pts.push(...q.pts);
        out.lignes.push(...q.lignes);
        out.polys.push(...q.polys);
      }
      break;
    default:
      throw new Error(`Géométrie non prise en charge : ${g.type}`);
  }
  return out;
}

// ------------------------------------------------------------------ mesures

/** Aire signée d'un anneau (formule de GEOS : décalage sur le premier x ; positive = sens horaire). */
export function aireSigneeAnneau(r) {
  const n = r.length;
  if (n < 3) return 0.0;
  let s = 0.0;
  const x0 = r[0][0];
  for (let i = 1; i < n - 1; i += 1) {
    const x = r[i][0] - x0;
    s += x * (r[i - 1][1] - r[i + 1][1]);
  }
  return s / 2.0;
}

export function aire(g) {
  let a = 0.0;
  for (const p of parties(g).polys) {
    a += Math.abs(aireSigneeAnneau(p[0]));
    for (const h of p.slice(1)) a -= Math.abs(aireSigneeAnneau(h));
  }
  return a;
}

function longueurLigne(l) {
  let s = 0.0;
  for (let i = 1; i < l.length; i += 1) {
    const dx = l[i][0] - l[i - 1][0];
    const dy = l[i][1] - l[i - 1][1];
    s += Math.sqrt(dx * dx + dy * dy);
  }
  return s;
}

/** Longueur (lignes) ou périmètre (polygones, trous compris). */
export function longueur(g) {
  const q = parties(g);
  let s = 0.0;
  for (const l of q.lignes) s += longueurLigne(l);
  for (const p of q.polys) for (const r of p) s += longueurLigne(r);
  return s;
}

/** Centroïde (pondéré par l'aire, la longueur ou le nombre de points, comme GEOS). */
export function centroide(g) {
  const q = parties(g);
  if (q.polys.length) {
    let ax = 0, ay = 0, at = 0;
    for (const p of q.polys) {
      p.forEach((r, k) => {
        let a = 0, cx = 0, cy = 0;
        for (let i = 0; i < r.length - 1; i += 1) {
          const cr = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
          a += cr;
          cx += (r[i][0] + r[i + 1][0]) * cr;
          cy += (r[i][1] + r[i + 1][1]) * cr;
        }
        if (a === 0) return;
        const s = (k === 0 ? 1 : -1) * Math.sign(a); // aire de l'anneau ramenée au signe voulu
        ax += s * cx / 3;
        ay += s * cy / 3;
        at += s * a;
      });
    }
    return [ax / at, ay / at];
  }
  if (q.lignes.length) {
    let sx = 0, sy = 0, sl = 0;
    for (const l of q.lignes) {
      for (let i = 1; i < l.length; i += 1) {
        const dx = l[i][0] - l[i - 1][0];
        const dy = l[i][1] - l[i - 1][1];
        const len = Math.sqrt(dx * dx + dy * dy);
        sl += len;
        sx += len * (l[i][0] + l[i - 1][0]) / 2;
        sy += len * (l[i][1] + l[i - 1][1]) / 2;
      }
    }
    return sl > 0 ? [sx / sl, sy / sl] : [...q.lignes[0][0]];
  }
  let sx = 0, sy = 0;
  for (const p of q.pts) {
    sx += p[0];
    sy += p[1];
  }
  return [sx / q.pts.length, sy / q.pts.length];
}

export function bornes(g) {
  const q = parties(g);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const vu = (p) => {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  };
  q.pts.forEach(vu);
  q.lignes.forEach((l) => l.forEach(vu));
  q.polys.forEach((p) => p[0].forEach(vu));
  return [x0, y0, x1, y1];
}

// ------------------------------------------------------------------ prédicats élémentaires

export function orient(a, b, c) {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

function surSegment(p, a, b) {
  return orient(a, b, p) === 0
    && Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0])
    && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
}

export function segmentsSeCoupent(p1, p2, q1, q2) {
  const o1 = orient(p1, p2, q1);
  const o2 = orient(p1, p2, q2);
  const o3 = orient(q1, q2, p1);
  const o4 = orient(q1, q2, p2);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) return true;
  if (o1 === 0 && surSegment(q1, p1, p2)) return true;
  if (o2 === 0 && surSegment(q2, p1, p2)) return true;
  if (o3 === 0 && surSegment(p1, q1, q2)) return true;
  if (o4 === 0 && surSegment(p2, q1, q2)) return true;
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/** Position d'un point par rapport à un anneau : 1 dedans, 0 sur le bord, -1 dehors. */
function positionAnneau(p, r) {
  let dedans = false;
  for (let i = 0; i < r.length - 1; i += 1) {
    const a = r[i];
    const b = r[i + 1];
    if (surSegment(p, a, b)) return 0;
    if ((a[1] > p[1]) !== (b[1] > p[1])) {
      const x = a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (p[0] < x) dedans = !dedans;
    }
  }
  return dedans ? 1 : -1;
}

/** Position d'un point par rapport à un polygone (anneaux fermés) : 1 / 0 / -1. */
export function positionPoly(p, poly) {
  const s = positionAnneau(p, poly[0]);
  if (s <= 0) return s;
  for (const h of poly.slice(1)) {
    const t = positionAnneau(p, h);
    if (t === 0) return 0;
    if (t === 1) return -1;
  }
  return 1;
}

function segmentsDe(ligne) {
  const out = [];
  for (let i = 0; i < ligne.length - 1; i += 1) out.push([ligne[i], ligne[i + 1]]);
  return out;
}

function segmentsPoly(poly) {
  return poly.flatMap(segmentsDe);
}

// ------------------------------------------------------------------ distances (formules de GEOS)

export function distPoints(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return Math.sqrt(dx * dx + dy * dy);
}

export function distPointSegment(p, a, b) {
  if (a[0] === b[0] && a[1] === b[1]) return distPoints(p, a);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const r = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (r <= 0.0) return distPoints(p, a);
  if (r >= 1.0) return distPoints(p, b);
  const s = ((a[1] - p[1]) * dx - (a[0] - p[0]) * dy) / len2;
  return Math.abs(s) * Math.sqrt(len2);
}

function distSegments(a, b, c, d) {
  if (segmentsSeCoupent(a, b, c, d)) return 0.0;
  return Math.min(distPointSegment(a, c, d), distPointSegment(b, c, d),
    distPointSegment(c, a, b), distPointSegment(d, a, b));
}

/** Segments « de bord » d'une décomposition (lignes et anneaux) et points isolés. */
function bords(q) {
  return { segs: [...q.lignes.flatMap(segmentsDe), ...q.polys.flatMap(segmentsPoly)], pts: q.pts };
}

export function distance(a, b) {
  if (intersecte(a, b)) return 0.0;
  const A = bords(parties(a));
  const B = bords(parties(b));
  let d = Infinity;
  for (const p of A.pts) {
    for (const r of B.pts) d = Math.min(d, distPoints(p, r));
    for (const [c, e] of B.segs) d = Math.min(d, distPointSegment(p, c, e));
  }
  for (const [c, e] of A.segs) {
    for (const r of B.pts) d = Math.min(d, distPointSegment(r, c, e));
    for (const [f, h] of B.segs) d = Math.min(d, distSegments(c, e, f, h));
  }
  return d;
}

// ------------------------------------------------------------------ intersection / contact

function intersecteParties(A, B) {
  for (const p of A.pts) {
    for (const r of B.pts) if (p[0] === r[0] && p[1] === r[1]) return true;
    for (const l of B.lignes) for (const [c, e] of segmentsDe(l)) if (surSegment(p, c, e)) return true;
    for (const P of B.polys) if (positionPoly(p, P) >= 0) return true;
  }
  for (const l of A.lignes) {
    for (const [c, e] of segmentsDe(l)) {
      for (const l2 of B.lignes) for (const [f, h] of segmentsDe(l2)) if (segmentsSeCoupent(c, e, f, h)) return true;
      for (const P of B.polys) for (const [f, h] of segmentsPoly(P)) if (segmentsSeCoupent(c, e, f, h)) return true;
    }
    for (const P of B.polys) if (positionPoly(l[0], P) >= 0) return true;
  }
  for (const P of A.polys) {
    for (const Q of B.polys) {
      for (const [c, e] of segmentsPoly(P)) for (const [f, h] of segmentsPoly(Q)) if (segmentsSeCoupent(c, e, f, h)) return true;
      if (positionPoly(P[0][0], Q) >= 0 || positionPoly(Q[0][0], P) >= 0) return true;
    }
  }
  return false;
}

export function intersecte(a, b) {
  const A = parties(a);
  const B = parties(b);
  return intersecteParties(A, B) || intersecteParties(B, A);
}

/** Paramètre d'intersection t (0..1) du segment [a, b] avec le segment [c, d], ou null. */
function paramIntersection(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1];
  const sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (den === 0) {
    // colinéaires : on renvoie les projections des extrémités de [c, d]
    if (orient(a, b, c) !== 0) return [];
    const l2 = rx * rx + ry * ry;
    if (l2 === 0) return [];
    return [c, d].map((p) => ((p[0] - a[0]) * rx + (p[1] - a[1]) * ry) / l2).filter((t) => t > 0 && t < 1);
  }
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? [t] : [];
}

/** Morceaux d'un segment découpé par les bords d'un polygone : [[t0, t1, position du milieu]]. */
export function morceaux(a, b, P) {
  const ts = [0, 1];
  for (const [c, d] of segmentsPoly(P)) ts.push(...paramIntersection(a, b, c, d));
  ts.sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i < ts.length - 1; i += 1) {
    if (ts[i + 1] - ts[i] <= 0) continue;
    const t = (ts[i] + ts[i + 1]) / 2;
    const m = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    out.push([ts[i], ts[i + 1], positionPoly(m, P)]);
  }
  return out;
}

function pointStrictementInterieur(P) {
  const r = P[0];
  const c = centroide({ type: "Polygon", coordinates: P });
  if (positionPoly(c, P) === 1) return c;
  for (let i = 1; i < r.length - 2; i += 1) {
    const m = [(r[0][0] + r[i][0] + r[i + 1][0]) / 3, (r[0][1] + r[i][1] + r[i + 1][1]) / 3];
    if (positionPoly(m, P) === 1) return m;
  }
  return null;
}

function interieursPartiesAB(A, B) {
  for (const p of A.pts) {
    for (const r of B.pts) if (p[0] === r[0] && p[1] === r[1]) return true;
    for (const l of B.lignes) {
      const ext = [l[0], l[l.length - 1]];
      const surBord = ext.some((e) => e[0] === p[0] && e[1] === p[1]);
      if (!surBord && segmentsDe(l).some(([c, e]) => surSegment(p, c, e))) return true;
    }
    for (const P of B.polys) if (positionPoly(p, P) === 1) return true;
  }
  for (const l of A.lignes) {
    for (const [a, b] of segmentsDe(l)) {
      for (const P of B.polys) if (morceaux(a, b, P).some((m) => m[2] === 1)) return true;
      for (const l2 of B.lignes) {
        for (const [c, d] of segmentsDe(l2)) {
          if (!segmentsSeCoupent(a, b, c, d)) continue;
          const ext = [l[0], l[l.length - 1], l2[0], l2[l2.length - 1]];
          const o = [orient(a, b, c), orient(a, b, d)];
          if (o[0] === 0 && o[1] === 0) return true; // recouvrement colinéaire
          const ts = paramIntersection(a, b, c, d);
          const pts = ts.map((t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
          if (pts.some((p) => !ext.some((e) => e[0] === p[0] && e[1] === p[1]))) return true;
        }
      }
    }
  }
  for (const P of A.polys) {
    for (const Q of B.polys) {
      for (const [a, b] of segmentsPoly(P)) if (morceaux(a, b, Q).some((m) => m[2] === 1)) return true;
      const ip = pointStrictementInterieur(P);
      if (ip && positionPoly(ip, Q) === 1) return true;
    }
  }
  return false;
}

/** Les intérieurs se rencontrent-ils (au sens DE-9IM) ? */
export function interieursSeRencontrent(a, b) {
  const A = parties(a);
  const B = parties(b);
  return interieursPartiesAB(A, B) || interieursPartiesAB(B, A);
}

/** touches() de Shapely : contact sans rencontre des intérieurs. */
export function seTouchent(a, b) {
  return intersecte(a, b) && !interieursSeRencontrent(a, b);
}

/** P.buffer(eps).contains(g) (P polygone, g point / ligne / polygone), à eps près. */
export function contientAvecTolerance(P, g, eps) {
  const polys = parties(P).polys;
  const ok = (p) => polys.some((Q) => positionPoly(p, Q) >= 0)
    || polys.some((Q) => segmentsPoly(Q).some(([c, d]) => distPointSegment(p, c, d) <= eps));
  const q = parties(g);
  const segs = [...q.lignes.flatMap(segmentsDe), ...q.polys.flatMap(segmentsPoly)];
  if (!q.pts.every(ok)) return false;
  for (const [a, b] of segs) {
    if (!ok(a) || !ok(b)) return false;
    for (const Q of polys) {
      for (const [t0, t1] of morceaux(a, b, Q)) {
        const t = (t0 + t1) / 2;
        if (!ok([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) return false;
      }
    }
  }
  return true;
}

/** Longueur de la partie d'une ligne située dans un polygone (bord compris). */
export function longueurDans(ligne, P) {
  let s = 0.0;
  for (const Q of parties(P).polys) {
    for (const [a, b] of segmentsDe(parties(ligne).lignes[0])) {
      const L = distPoints(a, b);
      for (const [t0, t1, pos] of morceaux(a, b, Q)) if (pos >= 0) s += (t1 - t0) * L;
    }
  }
  return s;
}

/** crosses() d'une ligne et d'un polygone : l'intérieur de la ligne entre dans le polygone et en sort. */
export function ligneTraversePolygone(ligne, P) {
  const Q = parties(P).polys;
  let dedans = false;
  let dehors = false;
  for (const [a, b] of segmentsDe(parties(ligne).lignes[0])) {
    for (const R of Q) {
      for (const m of morceaux(a, b, R)) {
        if (m[2] === 1) dedans = true;
        if (m[2] === -1) dehors = true;
      }
    }
  }
  return dedans && dehors;
}

// ------------------------------------------------------------------ points les plus proches

function pointLePlusProcheSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const f = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (f > 0 && f < 1) return [a[0] + f * dx, a[1] + f * dy];
  return distPoints(a, p) < distPoints(b, p) ? [a[0], a[1]] : [b[0], b[1]];
}

/** nearest_points(polygone, point) : [point du polygone, point]. */
export function pointsLesPlusProches(P, pt) {
  const polys = parties(P).polys;
  if (polys.some((Q) => positionPoly(pt, Q) >= 0)) return [[pt[0], pt[1]], [pt[0], pt[1]]];
  let best = Infinity;
  let res = null;
  for (const Q of polys) {
    for (const [a, b] of segmentsPoly(Q)) {
      const d = distPointSegment(pt, a, b);
      if (d < best) {
        best = d;
        res = pointLePlusProcheSegment(pt, a, b);
      }
    }
  }
  return [res, [pt[0], pt[1]]];
}
